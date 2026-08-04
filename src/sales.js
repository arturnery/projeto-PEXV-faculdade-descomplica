/**
 * Regras de negócio da venda. Este módulo não toca no DOM nem no
 * localStorage de propósito: é o que os testes conseguem exercitar
 * sem navegador.
 */

import { gerarId } from './id.js';

export const TIPOS = Object.freeze(['DINHEIRO', 'CARTAO', 'FIADO']);

export const ROTULO_TIPO = Object.freeze({
  DINHEIRO: 'Dinheiro',
  CARTAO: 'Cartão',
  FIADO: 'Fiado',
});

/** Devolve a lista de erros de uma venda. Lista vazia significa que pode registrar. */
export function validarVenda({ produto, quantidade, valorCentavos, tipo, cliente }) {
  const erros = [];

  if (!produto || !String(produto).trim()) {
    erros.push('Informe o produto.');
  }
  if (!Number.isInteger(quantidade) || quantidade < 1) {
    erros.push('A quantidade precisa ser pelo menos 1.');
  }
  if (!Number.isInteger(valorCentavos) || valorCentavos <= 0) {
    erros.push('Informe um valor maior que zero.');
  }
  if (!TIPOS.includes(tipo)) {
    erros.push('Forma de pagamento inválida.');
  }
  if (tipo === 'FIADO' && (!cliente || !String(cliente).trim())) {
    erros.push('Venda no fiado exige o nome do cliente.');
  }

  return erros;
}

/**
 * Monta o registro de venda já normalizado. Presume que validarVenda passou.
 *
 * O produto entra como texto, não como referência ao catálogo: a venda é um
 * fato consumado, e corrigir o preço do arroz hoje não pode reescrever o
 * que foi vendido semana passada.
 */
export function novaVenda({ produto, quantidade, valorCentavos, tipo, cliente = null, em = new Date() }) {
  return {
    id: gerarId(),
    produto: String(produto).trim(),
    quantidade,
    valorCentavos,
    tipo,
    cliente: cliente ? String(cliente).trim() : null,
    pagoEm: null,
    registradaEm: em.toISOString(),
  };
}

/** Totais do dia, em centavos, quebrados por forma de pagamento. */
export function calcularTotais(vendas) {
  const totais = { total: 0, DINHEIRO: 0, CARTAO: 0, FIADO: 0 };

  for (const venda of vendas) {
    const valor = venda.valorCentavos;
    if (!Number.isFinite(valor)) continue;

    totais.total += valor;
    if (TIPOS.includes(venda.tipo)) {
      totais[venda.tipo] += valor;
    }
  }

  return totais;
}

/**
 * Agrupa por cliente o fiado que ainda não foi quitado.
 *
 * Essa é a pergunta que o dono da mercearia faz de verdade — "quem me deve
 * e desde quando" — e que a primeira versão não respondia: ela registrava
 * o nome do cliente e depois só somava tudo num total diário.
 */
export function fiadosEmAberto(vendas) {
  const porCliente = new Map();

  for (const venda of vendas) {
    if (venda.tipo !== 'FIADO' || venda.pagoEm) continue;

    const cliente = (venda.cliente || 'Sem nome').trim();
    if (!porCliente.has(cliente)) {
      porCliente.set(cliente, { cliente, totalCentavos: 0, itens: [] });
    }

    const registro = porCliente.get(cliente);
    registro.totalCentavos += venda.valorCentavos;
    registro.itens.push(venda);
  }

  for (const registro of porCliente.values()) {
    registro.itens.sort((a, b) => a.registradaEm.localeCompare(b.registradaEm));
    registro.desde = registro.itens[0]?.registradaEm ?? null;
  }

  // Quem deve mais aparece primeiro: é por onde o dono começa a cobrar.
  return [...porCliente.values()].sort((a, b) => b.totalCentavos - a.totalCentavos);
}
