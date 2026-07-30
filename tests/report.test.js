import { describe, expect, it } from 'vitest';
import { gerarCSV, gerarTextoWhatsApp } from '../src/report.js';

const venda = (extras = {}) => ({
  id: 'x',
  produto: 'Arroz 5kg',
  quantidade: 2,
  valorCentavos: 4400,
  tipo: 'DINHEIRO',
  cliente: null,
  pagoEm: null,
  registradaEm: '2026-07-30T12:15:00.000Z',
  data: '2026-07-30',
  ...extras,
});

describe('gerarTextoWhatsApp', () => {
  it('abre com a data no formato que o dono lê', () => {
    expect(gerarTextoWhatsApp('2026-07-30', [])).toContain('30/07/2026');
  });

  it('mostra o total e a quebra por pagamento', () => {
    const texto = gerarTextoWhatsApp('2026-07-30', [
      venda({ valorCentavos: 1000, tipo: 'DINHEIRO' }),
      venda({ valorCentavos: 2550, tipo: 'CARTAO' }),
    ]);

    expect(texto).toContain('*TOTAL GERAL:* R$ 35,50');
    expect(texto).toContain('Dinheiro: R$ 10,00');
    expect(texto).toContain('Cartão: R$ 25,50');
  });

  it('avisa quando não houve venda em vez de mandar relatório vazio', () => {
    expect(gerarTextoWhatsApp('2026-07-30', [])).toContain('Nenhuma venda registrada.');
  });

  it('lista o fiado em aberto, que é o que o dono precisa cobrar', () => {
    const texto = gerarTextoWhatsApp('2026-07-30', [
      venda({ tipo: 'FIADO', cliente: 'Dona Maria', valorCentavos: 1550 }),
    ]);

    expect(texto).toContain('*FIADO EM ABERTO (hoje):*');
    expect(texto).toContain('Dona Maria: R$ 15,50');
  });

  it('não lista fiado já quitado', () => {
    const texto = gerarTextoWhatsApp('2026-07-30', [
      venda({ tipo: 'FIADO', cliente: 'Zé', pagoEm: '2026-07-30T18:00:00.000Z' }),
    ]);

    expect(texto).not.toContain('*FIADO EM ABERTO');
  });
});

describe('gerarCSV', () => {
  it('começa pelo cabeçalho', () => {
    expect(gerarCSV([]).split('\r\n')[0]).toBe(
      'Data;Hora;Produto;Quantidade;Valor;Pagamento;Cliente;Fiado pago em',
    );
  });

  it('usa ponto e vírgula, que é o que o Excel em português espera', () => {
    const linha = gerarCSV([venda()]).split('\r\n')[1];
    expect(linha).toContain('30/07/2026;');
    expect(linha).toContain(';44,00;');
  });

  it('escapa produto que contém ponto e vírgula', () => {
    const linha = gerarCSV([venda({ produto: 'Arroz; Feijão' })]).split('\r\n')[1];
    expect(linha).toContain('"Arroz; Feijão"');
  });

  it('escapa aspas dobrando, como manda o formato', () => {
    const linha = gerarCSV([venda({ produto: 'Refri 2L "gelado"' })]).split('\r\n')[1];
    expect(linha).toContain('"Refri 2L ""gelado"""');
  });

  it('não deixa quebra de linha estourar para a linha seguinte', () => {
    const csv = gerarCSV([venda({ produto: 'Arroz\nFeijão' })]);
    expect(csv.split('\r\n')).toHaveLength(2);
  });

  it('exporta uma linha por venda', () => {
    const csv = gerarCSV([venda(), venda(), venda()]);
    expect(csv.split('\r\n')).toHaveLength(4); // cabeçalho + 3
  });
});
