import { describe, expect, it } from 'vitest';
import { formatarCentavos, parseCentavos, somarCentavos } from '../src/money.js';

describe('parseCentavos', () => {
  it('lê o formato que o dono digita, com vírgula', () => {
    expect(parseCentavos('12,50')).toBe(1250);
    expect(parseCentavos('0,05')).toBe(5);
    expect(parseCentavos('8,9')).toBe(890);
  });

  it('lê o formato com ponto, que é o que o input numérico devolve', () => {
    expect(parseCentavos('12.50')).toBe(1250);
    expect(parseCentavos('22')).toBe(2200);
  });

  it('entende ponto como separador de milhar quando há vírgula', () => {
    expect(parseCentavos('1.234,56')).toBe(123456);
    expect(parseCentavos('10.000,00')).toBe(1000000);
  });

  it('tolera R$ e espaços, porque o dono cola valor de outro lugar', () => {
    expect(parseCentavos('R$ 8,90')).toBe(890);
    expect(parseCentavos('  15,00  ')).toBe(1500);
  });

  it('devolve NaN para o que não é valor', () => {
    expect(parseCentavos('')).toBeNaN();
    expect(parseCentavos('abc')).toBeNaN();
    expect(parseCentavos('12,,5')).toBeNaN();
    expect(parseCentavos(null)).toBeNaN();
    expect(parseCentavos(undefined)).toBeNaN();
  });

  it('converte os floats da versão antiga, usados na migração', () => {
    expect(parseCentavos(22.0)).toBe(2200);
    expect(parseCentavos(9.5)).toBe(950);
    expect(parseCentavos(4.3)).toBe(430);
  });
});

describe('formatarCentavos', () => {
  it('formata no padrão brasileiro', () => {
    expect(formatarCentavos(0)).toBe('0,00');
    expect(formatarCentavos(5)).toBe('0,05');
    expect(formatarCentavos(1250)).toBe('12,50');
    expect(formatarCentavos(123456)).toBe('1.234,56');
    expect(formatarCentavos(100000000)).toBe('1.000.000,00');
  });

  it('preserva o sinal negativo', () => {
    expect(formatarCentavos(-1250)).toBe('-12,50');
  });

  it('não quebra com valor inválido', () => {
    expect(formatarCentavos(NaN)).toBe('0,00');
    expect(formatarCentavos(undefined)).toBe('0,00');
  });
});

describe('regressão: dinheiro não pode usar ponto flutuante', () => {
  /*
   * A v1 guardava reais como float e somava com reduce. Estes testes
   * fixam o comportamento que motivou a troca para inteiros de centavos.
   */

  it('soma 0,10 + 0,20 e dá exatamente 0,30', () => {
    // Em float, 0.1 + 0.2 === 0.30000000000000004
    const total = somarCentavos([parseCentavos('0,10'), parseCentavos('0,20')]);
    expect(total).toBe(30);
    expect(formatarCentavos(total)).toBe('0,30');
  });

  it('não acumula erro ao longo de um dia inteiro de vendas', () => {
    const vendas = Array.from({ length: 1000 }, () => parseCentavos('0,07'));
    expect(somarCentavos(vendas)).toBe(7000);
    expect(formatarCentavos(somarCentavos(vendas))).toBe('70,00');
  });

  it('faz ida e volta sem perder centavo', () => {
    for (const entrada of ['0,01', '9,99', '1.234,56', '87,35']) {
      expect(formatarCentavos(parseCentavos(entrada))).toBe(entrada);
    }
  });
});
