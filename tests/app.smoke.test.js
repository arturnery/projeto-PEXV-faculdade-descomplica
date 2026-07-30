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
    const opcoes = document.querySelectorAll('#produto option');
    expect(opcoes.length).toBeGreaterThan(1);
    expect(opcoes[1].textContent).toContain('Arroz 5kg');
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
    document.getElementById('produto').value = '0'; // Arroz 5kg, R$ 22,00
    document.getElementById('produto').dispatchEvent(new window.Event('change'));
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
    const chave = Object.keys(localStorage).find((k) => k.startsWith('vendadodia:v2:'));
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
