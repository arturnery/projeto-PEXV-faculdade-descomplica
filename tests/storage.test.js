import { describe, expect, it } from 'vitest';
import {
  atualizarVenda,
  chaveDoDia,
  dataISO,
  formatarDataBR,
  lerDia,
  lerTodas,
  limparHistorico,
  listarDias,
  marcarExportado,
  migrarV1,
  precisaExportar,
  salvarDia,
  ultimaExportacao,
} from '../src/storage.js';

/** localStorage falso: mesma interface, sem precisar de navegador. */
function criarStore(inicial = {}) {
  const dados = new Map(Object.entries(inicial));

  return {
    get length() {
      return dados.size;
    },
    key: (indice) => [...dados.keys()][indice] ?? null,
    getItem: (chave) => (dados.has(chave) ? dados.get(chave) : null),
    setItem: (chave, valor) => dados.set(chave, String(valor)),
    removeItem: (chave) => dados.delete(chave),
  };
}

describe('dataISO', () => {
  it('usa a data local, não a UTC', () => {
    /*
     * Às 22h no horário de Brasília já é o dia seguinte em UTC. Se o app
     * usasse toISOString(), a venda das 22h de 30/07 iria parar em 31/07.
     */
    const noiteDe30 = new Date(2026, 6, 30, 22, 30, 0);
    expect(dataISO(noiteDe30)).toBe('2026-07-30');
  });

  it('zera à esquerda dia e mês', () => {
    expect(dataISO(new Date(2026, 0, 5, 12, 0, 0))).toBe('2026-01-05');
  });
});

describe('formatarDataBR', () => {
  it('converte ISO para o formato lido no balcão', () => {
    expect(formatarDataBR('2026-07-30')).toBe('30/07/2026');
  });
});

describe('leitura e escrita do dia', () => {
  it('devolve lista vazia quando não há nada gravado', () => {
    expect(lerDia('2026-07-30', criarStore())).toEqual([]);
  });

  it('grava e lê de volta', () => {
    const store = criarStore();
    salvarDia('2026-07-30', [{ id: 'a', valorCentavos: 1000 }], store);

    expect(lerDia('2026-07-30', store)).toEqual([{ id: 'a', valorCentavos: 1000 }]);
  });

  it('não derruba o app quando o storage está corrompido', () => {
    // O dono precisa conseguir registrar a próxima venda de qualquer jeito.
    const store = criarStore({ [chaveDoDia('2026-07-30')]: '{isso não é json' });
    expect(lerDia('2026-07-30', store)).toEqual([]);
  });

  it('ignora conteúdo que não é lista', () => {
    const store = criarStore({ [chaveDoDia('2026-07-30')]: '{"total":10}' });
    expect(lerDia('2026-07-30', store)).toEqual([]);
  });
});

describe('listarDias', () => {
  it('ordena do mais recente para o mais antigo', () => {
    const store = criarStore();
    for (const dia of ['2026-07-05', '2026-12-01', '2026-07-28']) {
      salvarDia(dia, [], store);
    }

    expect(listarDias(store)).toEqual(['2026-12-01', '2026-07-28', '2026-07-05']);
  });

  it('não confunde chaves de outros apps no mesmo domínio', () => {
    const store = criarStore({ 'outro-app:config': '{}', 'vendas_01/01/2026': '[]' });
    salvarDia('2026-07-30', [], store);

    expect(listarDias(store)).toEqual(['2026-07-30']);
  });

  it('não trata o catálogo nem as exportações como dias de venda', () => {
    // As três chaves moram sob o mesmo prefixo; só as que têm cara de data
    // são dias. Sem isso, o catálogo apareceria como uma linha no histórico.
    const store = criarStore({
      'vendadodia:v2:catalogo': '[]',
      'vendadodia:v2:exportacoes': '{}',
    });
    salvarDia('2026-07-30', [], store);

    expect(listarDias(store)).toEqual(['2026-07-30']);
  });
});

describe('controle de exportação', () => {
  const venda = (registradaEm) => ({ id: registradaEm, valorCentavos: 100, tipo: 'DINHEIRO', registradaEm });

  it('cobra a exportação quando o dia tem venda e nunca foi enviado', () => {
    const store = criarStore();
    expect(precisaExportar('2026-07-30', [venda('2026-07-30T09:00:00.000Z')], store)).toBe(true);
  });

  it('não cobra nada quando não houve venda', () => {
    expect(precisaExportar('2026-07-30', [], criarStore())).toBe(false);
  });

  it('para de cobrar depois do envio', () => {
    const store = criarStore();
    const vendas = [venda('2026-07-30T09:00:00.000Z')];

    marcarExportado('2026-07-30', store, new Date('2026-07-30T10:00:00.000Z'));

    expect(precisaExportar('2026-07-30', vendas, store)).toBe(false);
    expect(ultimaExportacao('2026-07-30', store)).toBe('2026-07-30T10:00:00.000Z');
  });

  it('volta a cobrar se o dono vendeu mais depois de exportar', () => {
    // O resumo enviado às 10h não fecha mais com o caixa se houve venda às 15h.
    const store = criarStore();
    marcarExportado('2026-07-30', store, new Date('2026-07-30T10:00:00.000Z'));

    const vendas = [venda('2026-07-30T09:00:00.000Z'), venda('2026-07-30T15:00:00.000Z')];

    expect(precisaExportar('2026-07-30', vendas, store)).toBe(true);
  });

  it('controla cada dia separadamente', () => {
    const store = criarStore();
    marcarExportado('2026-07-29', store, new Date('2026-07-29T20:00:00.000Z'));

    expect(precisaExportar('2026-07-30', [venda('2026-07-30T09:00:00.000Z')], store)).toBe(true);
  });
});

describe('limparHistorico', () => {
  const hoje = '2026-07-30';

  const dinheiro = (id) => ({ id, tipo: 'DINHEIRO', valorCentavos: 1000, pagoEm: null, registradaEm: `${id}T09:00:00.000Z` });
  const fiado = (id, pagoEm = null) => ({ id, tipo: 'FIADO', valorCentavos: 500, cliente: 'Dona Maria', pagoEm, registradaEm: `2026-07-01T09:00:00.000Z` });

  it('apaga os dias anteriores', () => {
    const store = criarStore();
    salvarDia('2026-07-28', [dinheiro('2026-07-28')], store);
    salvarDia('2026-07-29', [dinheiro('2026-07-29')], store);

    const resultado = limparHistorico(hoje, store);

    expect(resultado).toMatchObject({ diasApagados: 2, vendasApagadas: 2, fiadosPreservados: 0 });
    expect(listarDias(store)).toEqual([]);
  });

  it('nunca toca no dia de hoje, que ainda está em andamento', () => {
    const store = criarStore();
    salvarDia(hoje, [dinheiro('a')], store);
    salvarDia('2026-07-29', [dinheiro('b')], store);

    limparHistorico(hoje, store);

    expect(listarDias(store)).toEqual([hoje]);
    expect(lerDia(hoje, store)).toHaveLength(1);
  });

  it('preserva o fiado que ainda não foi pago', () => {
    // Fiado em aberto não é histórico: é dívida viva. Apagar faria o dono
    // perder o registro de quem ainda deve.
    const store = criarStore();
    salvarDia('2026-07-01', [dinheiro('x'), fiado('devendo')], store);

    const resultado = limparHistorico(hoje, store);

    expect(resultado).toMatchObject({ vendasApagadas: 1, fiadosPreservados: 1, diasApagados: 0 });

    const restante = lerDia('2026-07-01', store);
    expect(restante).toHaveLength(1);
    expect(restante[0].id).toBe('devendo');
  });

  it('apaga o fiado que já foi quitado', () => {
    const store = criarStore();
    salvarDia('2026-07-01', [fiado('quitado', '2026-07-10T12:00:00.000Z')], store);

    limparHistorico(hoje, store);

    expect(listarDias(store)).toEqual([]);
  });

  it('remove a chave do dia quando não sobra nada nele', () => {
    const store = criarStore();
    salvarDia('2026-07-01', [dinheiro('x')], store);

    limparHistorico(hoje, store);

    expect(store.getItem(chaveDoDia('2026-07-01'))).toBeNull();
  });

  it('não faz nada quando só existe o dia de hoje', () => {
    const store = criarStore();
    salvarDia(hoje, [dinheiro('a')], store);

    expect(limparHistorico(hoje, store)).toMatchObject({ diasApagados: 0, vendasApagadas: 0 });
  });
});

describe('lerTodas', () => {
  it('junta os dias e carimba a data em cada venda', () => {
    const store = criarStore();
    salvarDia('2026-07-29', [{ id: 'a', valorCentavos: 100 }], store);
    salvarDia('2026-07-30', [{ id: 'b', valorCentavos: 200 }], store);

    const todas = lerTodas(store);
    expect(todas).toHaveLength(2);
    expect(todas.find((v) => v.id === 'a').data).toBe('2026-07-29');
    expect(todas.find((v) => v.id === 'b').data).toBe('2026-07-30');
  });
});

describe('atualizarVenda', () => {
  it('encontra a venda em qualquer dia e aplica a alteração', () => {
    const store = criarStore();
    salvarDia('2026-07-01', [{ id: 'antiga', pagoEm: null }], store);
    salvarDia('2026-07-30', [{ id: 'nova', pagoEm: null }], store);

    const achou = atualizarVenda('antiga', (v) => ({ ...v, pagoEm: '2026-07-30' }), store);

    expect(achou).toBe(true);
    expect(lerDia('2026-07-01', store)[0].pagoEm).toBe('2026-07-30');
    expect(lerDia('2026-07-30', store)[0].pagoEm).toBeNull();
  });

  it('devolve false quando o id não existe', () => {
    const store = criarStore();
    salvarDia('2026-07-30', [{ id: 'a' }], store);

    expect(atualizarVenda('inexistente', (v) => v, store)).toBe(false);
  });
});

describe('migração da versão 1', () => {
  const v1 = {
    'vendas_30/07/2026': JSON.stringify([
      { produto: 'Arroz 5kg', quantidade: 2, valor: 44.0, tipo: 'DINHEIRO', nomeCliente: null, hora: '09:15' },
      { produto: 'Café 500g', quantidade: 1, valor: 15.5, tipo: 'CARTÃO', nomeCliente: null, hora: '10:02' },
      { produto: 'Leite 1L', quantidade: 3, valor: 15.6, tipo: 'FIADO', nomeCliente: 'Dona Maria', hora: '11:40' },
    ]),
  };

  it('converte os valores de reais em float para centavos inteiros', () => {
    const store = criarStore({ ...v1 });
    const resultado = migrarV1(store);

    expect(resultado.migrados).toBe(3);

    const vendas = lerDia('2026-07-30', store);
    expect(vendas.map((v) => v.valorCentavos)).toEqual([4400, 1550, 1560]);
  });

  it('converte a chave DD/MM/AAAA para AAAA-MM-DD, que ordena certo', () => {
    const store = criarStore({ 'vendas_05/01/2026': '[]' });
    migrarV1(store);

    expect(listarDias(store)).toEqual(['2026-01-05']);
  });

  it('tira o acento de CARTÃO, que só rende bug de codificação', () => {
    const store = criarStore({ ...v1 });
    migrarV1(store);

    expect(lerDia('2026-07-30', store)[1].tipo).toBe('CARTAO');
  });

  it('preserva o nome do cliente no fiado', () => {
    const store = criarStore({ ...v1 });
    migrarV1(store);

    expect(lerDia('2026-07-30', store)[2].cliente).toBe('Dona Maria');
  });

  it('não apaga os dados antigos, que são o histórico real da mercearia', () => {
    const store = criarStore({ ...v1 });
    migrarV1(store);

    expect(store.getItem('vendas_30/07/2026')).not.toBeNull();
  });

  it('roda uma vez só, mesmo abrindo o app várias vezes', () => {
    const store = criarStore({ ...v1 });

    expect(migrarV1(store).migrados).toBe(3);
    expect(migrarV1(store)).toEqual({ migrados: 0, jaExecutada: true });
  });

  it('pula chave antiga corrompida em vez de abortar a migração inteira', () => {
    const store = criarStore({ ...v1, 'vendas_29/07/2026': 'lixo' });

    expect(migrarV1(store).migrados).toBe(3);
    expect(listarDias(store)).toEqual(['2026-07-30']);
  });
});
