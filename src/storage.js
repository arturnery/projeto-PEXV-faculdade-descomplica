/**
 * Persistência em localStorage.
 *
 * Todas as funções recebem o `store` por parâmetro em vez de usar
 * `localStorage` direto: é o que permite testar migração e leitura sem
 * navegador, passando um objeto falso com a mesma interface.
 */

import { parseCentavos } from './money.js';

const PREFIXO = 'vendadodia:v2:';
const MARCA_MIGRACAO = 'vendadodia:migracao-v1-concluida';

/**
 * Data local no formato AAAA-MM-DD.
 *
 * Não dá para usar toISOString().slice(0, 10) aqui: ele converte para UTC
 * e, no horário de Brasília, viraria o dia às 21h — jogando as vendas da
 * noite para a data seguinte.
 */
export function dataISO(momento = new Date()) {
  const ano = momento.getFullYear();
  const mes = String(momento.getMonth() + 1).padStart(2, '0');
  const dia = String(momento.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/** Converte AAAA-MM-DD para DD/MM/AAAA, para exibição. */
export function formatarDataBR(iso) {
  const [ano, mes, dia] = iso.split('-');
  return `${dia}/${mes}/${ano}`;
}

export function chaveDoDia(iso) {
  return PREFIXO + iso;
}

export function lerDia(iso, store = localStorage) {
  try {
    const bruto = store.getItem(chaveDoDia(iso));
    if (!bruto) return [];
    const dados = JSON.parse(bruto);
    return Array.isArray(dados) ? dados : [];
  } catch {
    // Storage corrompido não pode derrubar o app inteiro: o dono precisa
    // conseguir registrar a venda seguinte de qualquer jeito.
    return [];
  }
}

export function salvarDia(iso, vendas, store = localStorage) {
  store.setItem(chaveDoDia(iso), JSON.stringify(vendas));
}

/** Todas as datas com venda registrada, da mais recente para a mais antiga. */
export function listarDias(store = localStorage) {
  const dias = [];

  for (let i = 0; i < store.length; i += 1) {
    const chave = store.key(i);
    if (chave && chave.startsWith(PREFIXO)) {
      dias.push(chave.slice(PREFIXO.length));
    }
  }

  // AAAA-MM-DD ordena corretamente como texto — foi por isso que trocamos
  // o formato antigo DD/MM/AAAA, que ordenava pelo dia do mês.
  return dias.sort().reverse();
}

/** Achata todas as vendas de todos os dias, com a data anexada em cada uma. */
export function lerTodas(store = localStorage) {
  return listarDias(store).flatMap((iso) =>
    lerDia(iso, store).map((venda) => ({ ...venda, data: iso })),
  );
}

/** Atualiza uma venda específica pelo id, procurando em todos os dias. */
export function atualizarVenda(id, alterar, store = localStorage) {
  for (const iso of listarDias(store)) {
    const vendas = lerDia(iso, store);
    const indice = vendas.findIndex((venda) => venda.id === id);
    if (indice === -1) continue;

    vendas[indice] = alterar({ ...vendas[indice] });
    salvarDia(iso, vendas, store);
    return true;
  }
  return false;
}

/**
 * Migra os dados da primeira versão, que gravava em "vendas_DD/MM/AAAA"
 * com os valores em reais como float.
 *
 * As chaves antigas são deixadas no lugar de propósito: é o histórico real
 * de uma mercearia que já está usando o app, e apagar seria irreversível.
 */
export function migrarV1(store = localStorage) {
  if (store.getItem(MARCA_MIGRACAO)) {
    return { migrados: 0, jaExecutada: true };
  }

  const chavesAntigas = [];
  for (let i = 0; i < store.length; i += 1) {
    const chave = store.key(i);
    if (chave && chave.startsWith('vendas_')) chavesAntigas.push(chave);
  }

  let migrados = 0;

  for (const chave of chavesAntigas) {
    const [dia, mes, ano] = chave.slice('vendas_'.length).split('/');
    if (!dia || !mes || !ano) continue;

    const iso = `${ano}-${mes.padStart(2, '0')}-${dia.padStart(2, '0')}`;
    if (store.getItem(chaveDoDia(iso))) continue; // já migrado antes

    let antigas;
    try {
      antigas = JSON.parse(store.getItem(chave));
    } catch {
      continue;
    }
    if (!Array.isArray(antigas)) continue;

    const convertidas = antigas.map((venda, indice) => ({
      id: `v1-${iso}-${indice}`,
      produto: String(venda.produto ?? 'Sem descrição').trim(),
      quantidade: Number.isInteger(venda.quantidade) ? venda.quantidade : 1,
      valorCentavos: parseCentavos(venda.valor) || 0,
      // A v1 gravava "CARTÃO" com acento; o acento em chave de objeto só
      // rende bug de codificação mais para a frente.
      tipo: venda.tipo === 'CARTÃO' ? 'CARTAO' : venda.tipo,
      cliente: venda.nomeCliente ?? null,
      pagoEm: null,
      registradaEm: `${iso}T${venda.hora ?? '00:00'}:00`,
    }));

    salvarDia(iso, convertidas, store);
    migrados += convertidas.length;
  }

  store.setItem(MARCA_MIGRACAO, new Date().toISOString());
  return { migrados, jaExecutada: false };
}
