// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { el } from '../src/dom.js';

describe('el', () => {
  it('monta o elemento com classe, texto e atributos', () => {
    const node = el('button', { class: 'botao', text: 'Salvar', type: 'button' });

    expect(node.tagName).toBe('BUTTON');
    expect(node.className).toBe('botao');
    expect(node.textContent).toBe('Salvar');
    expect(node.getAttribute('type')).toBe('button');
  });

  it('liga o handler sem usar atributo onclick no HTML', () => {
    let cliques = 0;
    const node = el('button', { onclick: () => { cliques += 1; } });

    node.dispatchEvent(new window.Event('click'));
    expect(cliques).toBe(1);
    expect(node.getAttribute('onclick')).toBeNull();
  });

  it('ignora props nulas em vez de escrever "null" na tela', () => {
    const node = el('span', { text: null, title: undefined });

    expect(node.textContent).toBe('');
    expect(node.hasAttribute('title')).toBe(false);
  });
});

describe('regressão: XSS na lista de vendas', () => {
  /*
   * A v1 montava a lista concatenando o nome do produto direto numa string
   * atribuída a innerHTML. Como o nome vem de um campo de texto livre,
   * cadastrar um produto com uma tag executava script ao renderizar.
   */

  const ATAQUES = [
    '<img src=x onerror="window.__invadido = true">',
    '<script>window.__invadido = true</script>',
    '"><svg onload="window.__invadido = true">',
  ];

  it.each(ATAQUES)('trata %s como texto, não como marcação', (payload) => {
    delete window.__invadido;

    const node = el('div', { text: payload });
    document.body.append(node);

    expect(window.__invadido).toBeUndefined();
    expect(node.querySelector('img, script, svg')).toBeNull();
    expect(node.textContent).toBe(payload);

    node.remove();
  });

  it.each(ATAQUES)('trata %s como texto também quando vem como filho', (payload) => {
    delete window.__invadido;

    const node = el('li', {}, [el('span', { text: payload }), payload]);
    document.body.append(node);

    expect(window.__invadido).toBeUndefined();
    expect(node.querySelector('img, script, svg')).toBeNull();

    node.remove();
  });

  it('não deixa o nome do cliente virar atributo executável', () => {
    const node = el('span', { 'aria-label': 'Excluir venda de <img src=x onerror=alert(1)>' });

    expect(node.querySelector('img')).toBeNull();
    expect(node.getAttribute('aria-label')).toContain('<img');
  });
});
