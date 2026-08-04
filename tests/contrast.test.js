import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Contraste dos botões, lido do CSS de verdade.
 *
 * Este arquivo existe por causa de dois defeitos reais, os dois só no modo
 * escuro: `--cinza-700` (token de texto, que inverte) usado como fundo do
 * botão de fechar o dia dava 1,48:1, e o vermelho escuro do "✕" de excluir
 * sobre painel escuro dava 2,26:1.
 *
 * Passaram despercebidos porque a suíte testava lógica, e o defeito era de
 * cor. Testar o CSS direto é o que fecha essa lacuna sem precisar de
 * navegador nem de inspeção visual.
 */

const css = readFileSync(resolve(process.cwd(), 'css/style.css'), 'utf8');
const CORTE_ESCURO = css.indexOf('prefers-color-scheme: dark');

/** Luminância relativa, conforme a WCAG 2.1. */
function luminancia(hex) {
  const canais = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = canais.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(corA, corB) {
  const [claro, escuro] = [luminancia(corA), luminancia(corB)].sort((x, y) => y - x);
  return (claro + 0.05) / (escuro + 0.05);
}

function tokensDoBloco(trecho) {
  const tokens = {};
  for (const [, nome, valor] of trecho.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    if (!(nome in tokens)) tokens[nome] = valor;
  }
  return tokens;
}

/**
 * Tokens vigentes em cada modo.
 *
 * O bloco escuro só redefine parte da paleta, então ele é sobreposto ao
 * :root — é assim que a cascata do CSS resolve, e o teste precisa imitar.
 */
function tokensDe(modo) {
  const claros = tokensDoBloco(css.slice(0, CORTE_ESCURO));
  if (modo === 'claro') return claros;
  return { ...claros, ...tokensDoBloco(css.slice(CORTE_ESCURO)) };
}

/** Resolve var(--x) ou uma cor literal para hexadecimal. */
function resolver(valor, tokens) {
  const referencia = valor.match(/var\((--[\w-]+)\)/);
  return referencia ? tokens[referencia[1]] : valor.trim();
}

function fundoDe(regra) {
  const bloco = css.match(new RegExp(`\\${regra}\\s*\\{[^}]*\\}`));
  const fundo = bloco?.[0].match(/background:\s*([^;]+);/);
  return fundo?.[1] ?? null;
}

/** [seletor, cor do texto naquele botão] */
const BOTOES = [
  ['.botao', '#ffffff'],
  ['.botao--neutro', '#ffffff'],
  ['.botao--dinheiro', '#ffffff'],
  ['.botao--cartao', '#ffffff'],
  ['.botao--fiado', '#ffffff'],
  ['.botao--perigo', '#ffffff'],
  ['.botao--zap', '#ffffff'],
  ['.botao-excluir', 'var(--perigo-texto)'],
];

describe.each(['claro', 'escuro'])('contraste no modo %s', (modo) => {
  const tokens = tokensDe(modo);

  it.each(BOTOES)('%s atinge 4.5:1, o mínimo da WCAG AA', (seletor, corTexto) => {
    const declaracao = fundoDe(seletor);
    expect(declaracao, `não achei a regra de ${seletor}`).not.toBeNull();

    const fundo = resolver(declaracao, tokens);
    const texto = resolver(corTexto, tokens);

    expect(fundo, `${seletor}: fundo não resolveu`).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(texto, `${seletor}: texto não resolveu`).toMatch(/^#[0-9a-fA-F]{6}$/);

    expect(contraste(texto, fundo)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('tokens de cor', () => {
  it('nenhum botão usa a escala --cinza-* como fundo', () => {
    // A escala --cinza-* inverte entre os modos. Fundo de botão precisa de
    // token próprio, que não vira claro quando o tema escurece.
    const comFundoDaEscala = (css.match(/\.botao[\w-]*\s*\{[^}]*\}/g) ?? [])
      .filter((regra) => /background:\s*var\(--cinza-[\d]+\)/.test(regra))
      .filter((regra) => !regra.startsWith('.botao-excluir')); // fundo claro + texto vermelho, coberto acima

    expect(comFundoDaEscala).toEqual([]);
  });

  it('--botao-neutro continua escuro no modo escuro', () => {
    expect(luminancia(tokensDe('escuro')['--botao-neutro'])).toBeLessThan(0.25);
  });

  it('--perigo-texto clareia no modo escuro', () => {
    const claro = luminancia(tokensDe('claro')['--perigo-texto']);
    const escuro = luminancia(tokensDe('escuro')['--perigo-texto']);

    expect(escuro).toBeGreaterThan(claro);
  });
});
