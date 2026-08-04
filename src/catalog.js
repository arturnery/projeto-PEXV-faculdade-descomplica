/**
 * Catálogo de produtos da mercearia.
 *
 * Até a v2.0 os produtos eram uma constante no código: mudar o preço do
 * arroz exigia editar o fonte e publicar de novo — ou seja, dependia de
 * mim. Agora o catálogo mora no armazenamento local e o próprio dono
 * cadastra produto e corrige preço pela interface.
 *
 * Importante: a venda guarda o **nome e o valor no momento em que foi
 * feita**, nunca uma referência ao produto. Corrigir o preço do arroz hoje
 * não pode reescrever o que foi vendido semana passada.
 */

import { gerarId } from './id.js';

const CHAVE = 'vendadodia:v2:catalogo';

/** Catálogo inicial, usado só na primeira abertura do app. */
export const CATALOGO_PADRAO = Object.freeze([
  { nome: 'Arroz 5kg', precoCentavos: 2200 },
  { nome: 'Feijão 1kg', precoCentavos: 950 },
  { nome: 'Óleo 900ml', precoCentavos: 890 },
  { nome: 'Açúcar 1kg', precoCentavos: 550 },
  { nome: 'Café 500g', precoCentavos: 1550 },
  { nome: 'Sabão em pó', precoCentavos: 700 },
  { nome: 'Leite 1L', precoCentavos: 520 },
  { nome: 'Macarrão 500g', precoCentavos: 430 },
]);

/**
 * Normaliza o nome para comparar duplicados: "Feijão" e "feijao" são o
 * mesmo produto para quem está atrás do balcão.
 */
function chaveDeNome(nome) {
  return String(nome)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function ehProdutoValido(produto) {
  return (
    produto
    && typeof produto.nome === 'string'
    && produto.nome.trim() !== ''
    && Number.isInteger(produto.precoCentavos)
    && produto.precoCentavos > 0
  );
}

export function salvarCatalogo(catalogo, store = localStorage) {
  store.setItem(CHAVE, JSON.stringify(catalogo));
}

/**
 * Lê o catálogo, semeando o padrão na primeira abertura.
 *
 * Um catálogo salvo vazio é respeitado: se o dono apagou tudo de propósito,
 * ressuscitar os produtos padrão seria desfazer o trabalho dele.
 */
export function lerCatalogo(store = localStorage) {
  let bruto;
  try {
    bruto = store.getItem(CHAVE);
  } catch {
    bruto = null;
  }

  if (bruto === null || bruto === undefined) {
    const semente = CATALOGO_PADRAO.map((produto) => ({ id: gerarId(), ...produto }));
    salvarCatalogo(semente, store);
    return semente;
  }

  try {
    const dados = JSON.parse(bruto);
    if (!Array.isArray(dados)) return [];
    return dados.filter(ehProdutoValido).map((produto) => ({ id: produto.id ?? gerarId(), ...produto }));
  } catch {
    return [];
  }
}

/** Erros de um produto que o dono está cadastrando ou editando. */
export function validarProduto({ nome, precoCentavos }, catalogo = [], idEmEdicao = null) {
  const erros = [];
  const limpo = String(nome ?? '').trim();

  if (limpo === '') {
    erros.push('Informe o nome do produto.');
  } else if (limpo.length > 60) {
    erros.push('O nome do produto é longo demais.');
  } else {
    const duplicado = catalogo.some(
      (produto) => produto.id !== idEmEdicao && chaveDeNome(produto.nome) === chaveDeNome(limpo),
    );
    if (duplicado) erros.push(`Já existe um produto chamado "${limpo}".`);
  }

  if (!Number.isInteger(precoCentavos) || precoCentavos <= 0) {
    erros.push('Informe um preço maior que zero.');
  }

  return erros;
}

/** Devolve um catálogo novo com o produto acrescentado, ordenado por nome. */
export function adicionarProduto(catalogo, { nome, precoCentavos }) {
  const produto = { id: gerarId(), nome: String(nome).trim(), precoCentavos };
  return ordenar([...catalogo, produto]);
}

export function alterarPreco(catalogo, id, precoCentavos) {
  return catalogo.map((produto) => (produto.id === id ? { ...produto, precoCentavos } : produto));
}

export function removerProduto(catalogo, id) {
  return catalogo.filter((produto) => produto.id !== id);
}

/** Ordem alfabética, que é como o dono procura no select. */
export function ordenar(catalogo) {
  return [...catalogo].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export function acharProduto(catalogo, id) {
  return catalogo.find((produto) => produto.id === id) ?? null;
}
