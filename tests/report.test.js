import { describe, expect, it } from 'vitest';
import { gerarCSV, gerarTextoHistoricoWhatsApp, gerarTextoWhatsApp } from '../src/report.js';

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

describe('gerarTextoHistoricoWhatsApp', () => {
  const dias = [
    venda({ data: '2026-07-28', valorCentavos: 1000, tipo: 'DINHEIRO' }),
    venda({ data: '2026-07-28', valorCentavos: 2000, tipo: 'CARTAO' }),
    venda({ data: '2026-07-30', valorCentavos: 500, tipo: 'FIADO', cliente: 'Dona Maria' }),
  ];

  it('mostra o período coberto, do mais antigo ao mais recente', () => {
    const texto = gerarTextoHistoricoWhatsApp(dias);

    expect(texto).toContain('Período: 28/07/2026 a 30/07/2026');
    expect(texto).toContain('2 dia(s) com movimento');
  });

  it('soma o período inteiro e quebra por pagamento', () => {
    const texto = gerarTextoHistoricoWhatsApp(dias);

    expect(texto).toContain('*TOTAL DO PERÍODO:* R$ 35,00');
    expect(texto).toContain('Dinheiro: R$ 10,00');
    expect(texto).toContain('Cartão: R$ 20,00');
  });

  it('resume dia a dia, do mais recente para o mais antigo', () => {
    const linhas = gerarTextoHistoricoWhatsApp(dias).split('\n');
    const inicio = linhas.indexOf('*POR DIA:*');

    expect(linhas[inicio + 1]).toBe('30/07/2026: R$ 5,00');
    expect(linhas[inicio + 2]).toBe('28/07/2026: R$ 30,00');
  });

  it('fecha com o fiado em aberto, que é o que não pode se perder na limpeza', () => {
    const texto = gerarTextoHistoricoWhatsApp(dias);

    expect(texto).toContain('*FIADO EM ABERTO — R$ 5,00:*');
    expect(texto).toContain('Dona Maria: R$ 5,00');
  });

  it('não lista fiado já quitado', () => {
    const texto = gerarTextoHistoricoWhatsApp([
      venda({ tipo: 'FIADO', cliente: 'Zé', pagoEm: '2026-07-30T18:00:00.000Z' }),
    ]);

    expect(texto).not.toContain('FIADO EM ABERTO');
  });

  it('não quebra com histórico vazio', () => {
    expect(gerarTextoHistoricoWhatsApp([])).toContain('Nenhuma venda registrada.');
  });

  it('resume por dia em vez de listar venda a venda', () => {
    // Um mês de mercearia venda a venda viraria uma mensagem que o WhatsApp
    // trunca; o detalhe item a item continua saindo pelo CSV.
    const muitas = Array.from({ length: 200 }, () => venda({ data: '2026-07-28' }));
    const linhas = gerarTextoHistoricoWhatsApp(muitas).split('\n');

    expect(linhas.length).toBeLessThan(20);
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
