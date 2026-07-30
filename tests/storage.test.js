import { describe, expect, it } from 'vitest';
import {
  atualizarVenda,
  chaveDoDia,
  dataISO,
  formatarDataBR,
  lerDia,
  lerTodas,
  listarDias,
  migrarV1,
  salvarDia,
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
