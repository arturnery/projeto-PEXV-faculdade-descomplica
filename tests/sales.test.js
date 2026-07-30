import { describe, expect, it } from 'vitest';
import {
  calcularTotais,
  fiadosEmAberto,
  novaVenda,
  validarVenda,
} from '../src/sales.js';

const venda = (extras = {}) =>
  novaVenda({
    produto: 'Arroz 5kg',
    quantidade: 1,
    valorCentavos: 2200,
    tipo: 'DINHEIRO',
    ...extras,
  });

describe('validarVenda', () => {
  const base = { produto: 'Arroz', quantidade: 1, valorCentavos: 2200, tipo: 'DINHEIRO', cliente: '' };

  it('aceita uma venda completa', () => {
    expect(validarVenda(base)).toEqual([]);
  });

  it('exige produto', () => {
    expect(validarVenda({ ...base, produto: '   ' })).toContain('Informe o produto.');
  });

  it('exige quantidade inteira e positiva', () => {
    expect(validarVenda({ ...base, quantidade: 0 })).not.toEqual([]);
    expect(validarVenda({ ...base, quantidade: 1.5 })).not.toEqual([]);
  });

  it('rejeita valor zero ou negativo', () => {
    expect(validarVenda({ ...base, valorCentavos: 0 })).not.toEqual([]);
    expect(validarVenda({ ...base, valorCentavos: -100 })).not.toEqual([]);
  });

  it('rejeita valor não inteiro, que indicaria float escapando', () => {
    expect(validarVenda({ ...base, valorCentavos: 22.5 })).not.toEqual([]);
  });

  it('exige nome do cliente no fiado', () => {
    const erros = validarVenda({ ...base, tipo: 'FIADO', cliente: '' });
    expect(erros).toContain('Venda no fiado exige o nome do cliente.');

    expect(validarVenda({ ...base, tipo: 'FIADO', cliente: 'Dona Maria' })).toEqual([]);
  });

  it('não exige cliente fora do fiado', () => {
    expect(validarVenda({ ...base, tipo: 'CARTAO', cliente: '' })).toEqual([]);
  });
});

describe('novaVenda', () => {
  it('normaliza os campos e dá um id próprio', () => {
    const registro = venda({ produto: '  Café 500g  ', cliente: '  Zé  ' });

    expect(registro.produto).toBe('Café 500g');
    expect(registro.cliente).toBe('Zé');
    expect(registro.pagoEm).toBeNull();
    expect(registro.id).toBeTruthy();
  });

  it('gera ids distintos, para poder excluir sem depender do índice', () => {
    const ids = new Set(Array.from({ length: 50 }, () => venda().id));
    expect(ids.size).toBe(50);
  });
});

describe('calcularTotais', () => {
  it('devolve zeros sem vendas', () => {
    expect(calcularTotais([])).toEqual({ total: 0, DINHEIRO: 0, CARTAO: 0, FIADO: 0 });
  });

  it('separa por forma de pagamento', () => {
    const totais = calcularTotais([
      venda({ valorCentavos: 1000, tipo: 'DINHEIRO' }),
      venda({ valorCentavos: 2550, tipo: 'CARTAO' }),
      venda({ valorCentavos: 700, tipo: 'FIADO', cliente: 'Zé' }),
      venda({ valorCentavos: 500, tipo: 'DINHEIRO' }),
    ]);

    expect(totais).toEqual({ total: 4750, DINHEIRO: 1500, CARTAO: 2550, FIADO: 700 });
  });

  it('ignora registro corrompido em vez de zerar o dia inteiro', () => {
    const totais = calcularTotais([
      venda({ valorCentavos: 1000 }),
      { valorCentavos: undefined, tipo: 'DINHEIRO' },
    ]);

    expect(totais.total).toBe(1000);
  });
});

describe('fiadosEmAberto', () => {
  it('não devolve nada quando não há fiado', () => {
    expect(fiadosEmAberto([venda({ tipo: 'DINHEIRO' })])).toEqual([]);
  });

  it('agrupa por cliente e soma o que cada um deve', () => {
    const aberto = fiadosEmAberto([
      venda({ tipo: 'FIADO', cliente: 'Dona Maria', valorCentavos: 1000 }),
      venda({ tipo: 'FIADO', cliente: 'Dona Maria', valorCentavos: 550 }),
      venda({ tipo: 'FIADO', cliente: 'Seu Zé', valorCentavos: 300 }),
      venda({ tipo: 'DINHEIRO', valorCentavos: 9999 }),
    ]);

    expect(aberto).toHaveLength(2);
    expect(aberto[0]).toMatchObject({ cliente: 'Dona Maria', totalCentavos: 1550 });
    expect(aberto[1]).toMatchObject({ cliente: 'Seu Zé', totalCentavos: 300 });
  });

  it('ordena por quem deve mais, que é por onde o dono cobra', () => {
    const aberto = fiadosEmAberto([
      venda({ tipo: 'FIADO', cliente: 'Pequeno', valorCentavos: 100 }),
      venda({ tipo: 'FIADO', cliente: 'Grande', valorCentavos: 9000 }),
      venda({ tipo: 'FIADO', cliente: 'Médio', valorCentavos: 500 }),
    ]);

    expect(aberto.map((r) => r.cliente)).toEqual(['Grande', 'Médio', 'Pequeno']);
  });

  it('esquece o que já foi quitado', () => {
    const aberto = fiadosEmAberto([
      venda({ tipo: 'FIADO', cliente: 'Dona Maria', valorCentavos: 1000 }),
      { ...venda({ tipo: 'FIADO', cliente: 'Dona Maria', valorCentavos: 500 }), pagoEm: '2026-07-30T10:00:00.000Z' },
    ]);

    expect(aberto[0].totalCentavos).toBe(1000);
    expect(aberto[0].itens).toHaveLength(1);
  });

  it('marca desde quando a dívida está aberta', () => {
    const antiga = { ...venda({ tipo: 'FIADO', cliente: 'Zé' }), registradaEm: '2026-07-01T09:00:00.000Z' };
    const nova = { ...venda({ tipo: 'FIADO', cliente: 'Zé' }), registradaEm: '2026-07-28T09:00:00.000Z' };

    expect(fiadosEmAberto([nova, antiga])[0].desde).toBe('2026-07-01T09:00:00.000Z');
  });

  it('não perde a dívida de quem foi registrado sem nome', () => {
    const aberto = fiadosEmAberto([{ ...venda({ tipo: 'FIADO' }), cliente: null, valorCentavos: 800 }]);

    expect(aberto[0]).toMatchObject({ cliente: 'Sem nome', totalCentavos: 800 });
  });
});
