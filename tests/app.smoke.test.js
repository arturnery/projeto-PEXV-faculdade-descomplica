// @vitest-environment jsdom

/*
 * Teste de fumaça: carrega o index.html de verdade, sobe o app.js em cima
 * dele e registra uma venda como o dono registraria.
 *
 * Os testes unitários cobrem as regras, mas não pegariam um id trocado
 * entre o HTML e o JS — o app abriria em branco e a suíte continuaria verde.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

// No ambiente jsdom, import.meta.url é uma URL http — daí resolver pela
// raiz do projeto em vez de pelo caminho do módulo.
const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

function preencher(campos) {
  for (const [id, valor] of Object.entries(campos)) {
    const campo = document.getElementById(id);
    campo.value = valor;
    campo.dispatchEvent(new window.Event('input', { bubbles: true }));
  }
}

const clicar = (seletor) => document.querySelector(seletor).click();
const texto = (seletor) => document.querySelector(seletor).textContent;

/** Escolhe no select a opção de um produto pelo nome, não pela posição. */
function escolherProduto(nome) {
  const opcao = [...document.querySelectorAll('#produto option')]
    .find((o) => o.textContent.startsWith(nome));

  const select = document.getElementById('produto');
  select.value = opcao.value;
  select.dispatchEvent(new window.Event('change'));
}

beforeAll(async () => {
  document.body.innerHTML = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)[1];
  localStorage.clear();
  await import('../src/app.js');
});

describe('o app sobe em cima do HTML publicado', () => {
  it('encontra todos os elementos que o JS procura', () => {
    // Se algum id do HTML não bater com o do app.js, isto quebra aqui.
    for (const id of [
      'aviso', 'data-hoje', 'total', 'total-dinheiro', 'total-cartao', 'total-fiado',
      'produto', 'produtoCustom', 'quantidade', 'valor', 'nomeCliente', 'form-venda',
      'lista', 'fiado-total', 'fiado-clientes', 'lista-fiado',
      'lista-historico', 'historico-acumulado', 'historico-dias',
      'btn-whatsapp', 'btn-limpar', 'btn-csv',
    ]) {
      expect(document.getElementById(id), `faltou #${id} no HTML`).not.toBeNull();
    }
  });

  it('preenche o catálogo de produtos no select', () => {
    const opcoes = [...document.querySelectorAll('#produto option')];

    expect(opcoes.length).toBe(9); // o placeholder + os 8 do catálogo padrão
    expect(opcoes.some((o) => o.textContent.startsWith('Arroz 5kg'))).toBe(true);
    // A opção guarda o id do produto, não a posição: a lista é reordenada
    // por nome a cada inclusão.
    expect(opcoes[1].value).not.toBe('0');
  });

  it('mostra a data de hoje já formatada', () => {
    expect(texto('#data-hoje')).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
  });

  it('começa zerado e com a lista vazia', () => {
    expect(texto('#total')).toBe('0,00');
    expect(texto('#lista')).toContain('Nenhuma venda registrada');
  });
});

describe('registrar uma venda', () => {
  it('calcula o valor sozinho ao escolher produto e quantidade', () => {
    escolherProduto('Arroz 5kg'); // R$ 22,00
    preencher({ quantidade: '2' });

    expect(document.getElementById('valor').value).toBe('44,00');
  });

  it('soma no total do dia e aparece na lista', () => {
    clicar('[data-pagamento="DINHEIRO"]');

    expect(texto('#total')).toBe('44,00');
    expect(texto('#total-dinheiro')).toBe('44,00');
    expect(texto('#lista')).toContain('2x Arroz 5kg');
  });

  it('limpa o formulário para a próxima venda', () => {
    expect(document.getElementById('valor').value).toBe('');
    expect(document.getElementById('quantidade').value).toBe('1');
  });

  it('recusa fiado sem o nome do cliente e não registra nada', () => {
    preencher({ produtoCustom: 'Pão francês', valor: '5,00' });
    clicar('[data-pagamento="FIADO"]');

    expect(texto('#aviso')).toContain('nome do cliente');
    expect(texto('#total')).toBe('44,00'); // continua só a venda anterior
  });

  it('aceita o fiado quando o cliente é informado', () => {
    preencher({ produtoCustom: 'Pão francês', valor: '5,00', nomeCliente: 'Dona Maria' });
    clicar('[data-pagamento="FIADO"]');

    expect(texto('#total')).toBe('49,00');
    expect(texto('#total-fiado')).toBe('5,00');
  });

  it('grava no localStorage em centavos, não em float', () => {
    // A chave do dia tem cara de data: o catálogo mora sob o mesmo prefixo.
    const chave = Object.keys(localStorage).find((k) => /^vendadodia:v2:\d{4}-\d{2}-\d{2}$/.test(k));
    const vendas = JSON.parse(localStorage.getItem(chave));

    expect(vendas).toHaveLength(2);
    expect(vendas.map((v) => v.valorCentavos)).toEqual([4400, 500]);
    expect(vendas.every((v) => Number.isInteger(v.valorCentavos))).toBe(true);
  });
});

describe('a aba de fiado responde quem está devendo', () => {
  it('mostra o cliente e o valor em aberto', () => {
    clicar('[data-aba="fiado"]');

    expect(texto('#fiado-total')).toBe('5,00');
    expect(texto('#fiado-clientes')).toBe('1');
    expect(texto('#lista-fiado')).toContain('Dona Maria');
  });
});

describe('a aba de histórico acumula os dias', () => {
  it('conta o dia de hoje e soma o acumulado', () => {
    clicar('[data-aba="historico"]');

    expect(texto('#historico-dias')).toBe('1');
    expect(texto('#historico-acumulado')).toBe('49,00');
  });
});

describe('aba de produtos: o dono edita o próprio catálogo', () => {
  const nomesNoSelect = () =>
    [...document.querySelectorAll('#produto option')].map((o) => o.textContent);

  it('lista o catálogo com a contagem', () => {
    clicar('[data-aba="produtos"]');

    expect(texto('#produtos-total')).toBe('8');
    expect(texto('#lista-produtos')).toContain('Arroz 5kg');
  });

  it('cadastra um produto novo e ele aparece no select de venda', () => {
    preencher({ novoProdutoNome: 'Farinha 1kg', novoProdutoPreco: '6,50' });
    clicar('#btn-add-produto');

    expect(texto('#produtos-total')).toBe('9');
    expect(nomesNoSelect().some((n) => n.startsWith('Farinha 1kg — R$ 6,50'))).toBe(true);
  });

  it('recusa produto repetido, mesmo escrito sem acento', () => {
    preencher({ novoProdutoNome: 'feijao 1kg', novoProdutoPreco: '9,90' });
    clicar('#btn-add-produto');

    expect(texto('#aviso')).toContain('Já existe um produto');
    expect(texto('#produtos-total')).toBe('9');
  });

  it('recusa produto sem preço', () => {
    preencher({ novoProdutoNome: 'Vinagre', novoProdutoPreco: '' });
    clicar('#btn-add-produto');

    expect(texto('#aviso')).toContain('preço');
    expect(texto('#produtos-total')).toBe('9');
  });

  it('altera o preço digitando no campo da linha', () => {
    const linha = [...document.querySelectorAll('.produto')]
      .find((li) => li.textContent.startsWith('Arroz 5kg'));
    const campo = linha.querySelector('.produto__preco');

    expect(campo.value).toBe('22,00');
    campo.value = '25,90';
    campo.dispatchEvent(new window.Event('change'));

    expect(nomesNoSelect().some((n) => n.startsWith('Arroz 5kg — R$ 25,90'))).toBe(true);
  });

  it('o preço novo vale para a próxima venda', () => {
    clicar('[data-aba="hoje"]');
    escolherProduto('Arroz 5kg');
    preencher({ quantidade: '1' });

    expect(document.getElementById('valor').value).toBe('25,90');
  });

  it('mas não reescreve o que já foi vendido', () => {
    // A venda é um fato consumado: o arroz saiu a 22,00 naquele momento.
    const chave = Object.keys(localStorage).find((k) => /^vendadodia:v2:\d{4}-\d{2}-\d{2}$/.test(k));
    const primeira = JSON.parse(localStorage.getItem(chave))[0];

    expect(primeira.valorCentavos).toBe(4400);
  });

  it('remove produto do catálogo e do select', () => {
    clicar('[data-aba="produtos"]');
    window.confirm = () => true;

    const linha = [...document.querySelectorAll('.produto')]
      .find((li) => li.textContent.startsWith('Farinha 1kg'));
    linha.querySelector('.botao-excluir').click();

    expect(texto('#produtos-total')).toBe('8');
    expect(nomesNoSelect().some((n) => n.startsWith('Farinha 1kg'))).toBe(false);
  });
});

describe('lembrete de exportar', () => {
  it('cobra o envio enquanto o dia não foi exportado', () => {
    clicar('[data-aba="hoje"]');

    expect(document.getElementById('lembrete').hidden).toBe(false);
    expect(texto('#lembrete')).toContain('envie o resumo no WhatsApp');
  });

  it('para de cobrar depois que o resumo é enviado', () => {
    window.open = () => null;
    clicar('#btn-whatsapp');

    expect(texto('#lembrete')).not.toContain('envie o resumo no WhatsApp');
  });

  it('volta a cobrar quando entra venda nova depois do envio', () => {
    preencher({ produtoCustom: 'Bolacha', valor: '3,00' });
    clicar('[data-pagamento="DINHEIRO"]');

    expect(texto('#lembrete')).toContain('envie o resumo no WhatsApp');
  });
});

describe('exportar histórico e limpar o aparelho', () => {
  const ONTEM = '2026-01-02';

  function semearOntem() {
    localStorage.setItem(`vendadodia:v2:${ONTEM}`, JSON.stringify([
      { id: 'v-ontem', produto: 'Arroz', quantidade: 1, valorCentavos: 2200, tipo: 'DINHEIRO', cliente: null, pagoEm: null, registradaEm: `${ONTEM}T09:00:00.000Z` },
      { id: 'f-ontem', produto: 'Leite', quantidade: 1, valorCentavos: 500, tipo: 'FIADO', cliente: 'Seu Zé', pagoEm: null, registradaEm: `${ONTEM}T10:00:00.000Z` },
    ]));
  }

  it('avisa que há dias anteriores guardados', () => {
    semearOntem();
    clicar('[data-aba="historico"]');

    expect(texto('#lembrete')).toContain('dia(s) anterior(es) guardado(s)');
  });

  it('monta a mensagem com o total do período e o fiado em aberto', () => {
    let enviado = '';
    window.open = (url) => { enviado = decodeURIComponent(url); return null; };
    window.confirm = () => false;

    clicar('#btn-historico-whatsapp');

    expect(enviado).toContain('HISTÓRICO DE VENDAS');
    expect(enviado).toContain('02/01/2026');
    expect(enviado).toContain('FIADO EM ABERTO');
    expect(enviado).toContain('Seu Zé');
  });

  it('não apaga nada se o dono recusar', () => {
    expect(localStorage.getItem(`vendadodia:v2:${ONTEM}`)).not.toBeNull();
  });

  it('apaga os dias anteriores quando confirmado, preservando o fiado em aberto', () => {
    window.open = () => null;
    window.confirm = () => true;

    clicar('#btn-historico-whatsapp');

    const restante = JSON.parse(localStorage.getItem(`vendadodia:v2:${ONTEM}`));
    expect(restante).toHaveLength(1);
    expect(restante[0].id).toBe('f-ontem'); // o fiado do Seu Zé continua devido
  });

  it('mantém as vendas de hoje intactas', () => {
    const chaveHoje = Object.keys(localStorage)
      .find((k) => /^vendadodia:v2:\d{4}-\d{2}-\d{2}$/.test(k) && !k.endsWith(ONTEM));

    expect(JSON.parse(localStorage.getItem(chaveHoje)).length).toBeGreaterThan(0);
  });

  it('e o Seu Zé continua aparecendo na aba de fiado', () => {
    clicar('[data-aba="fiado"]');

    // Dona Maria (5,00 de hoje) + Seu Zé (5,00 de ontem, sobrevivente da limpeza).
    expect(texto('#lista-fiado')).toContain('Seu Zé');
    expect(texto('#lista-fiado')).toContain('Dona Maria');
    expect(texto('#fiado-clientes')).toBe('2');
    expect(texto('#fiado-total')).toBe('10,00');
  });
});

describe('regressão: XSS no nome do produto', () => {
  it('não executa script vindo do campo de produto', () => {
    clicar('[data-aba="hoje"]');
    delete window.__invadido;

    preencher({
      produtoCustom: '<img src=x onerror="window.__invadido = true">',
      valor: '1,00',
    });
    clicar('[data-pagamento="DINHEIRO"]');

    expect(window.__invadido).toBeUndefined();
    expect(document.querySelector('#lista img')).toBeNull();
    expect(texto('#lista')).toContain('<img src=x');
  });
});
