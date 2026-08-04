import { describe, expect, it } from 'vitest';
import {
  CATALOGO_PADRAO,
  acharProduto,
  adicionarProduto,
  alterarPreco,
  lerCatalogo,
  ordenar,
  removerProduto,
  salvarCatalogo,
  validarProduto,
} from '../src/catalog.js';

function criarStore(inicial = {}) {
  const dados = new Map(Object.entries(inicial));
  return {
    get length() {
      return dados.size;
    },
    key: (i) => [...dados.keys()][i] ?? null,
    getItem: (k) => (dados.has(k) ? dados.get(k) : null),
    setItem: (k, v) => dados.set(k, String(v)),
    removeItem: (k) => dados.delete(k),
  };
}

const catalogo = () => [
  { id: 'a', nome: 'Arroz 5kg', precoCentavos: 2200 },
  { id: 'b', nome: 'Feijão 1kg', precoCentavos: 950 },
];

describe('lerCatalogo', () => {
  it('semeia o catálogo padrão na primeira abertura', () => {
    const store = criarStore();
    const lido = lerCatalogo(store);

    expect(lido).toHaveLength(CATALOGO_PADRAO.length);
    expect(lido.every((produto) => produto.id)).toBe(true);
  });

  it('persiste a semente, para o id do produto não mudar a cada leitura', () => {
    // O select guarda o id na opção; se ele mudasse a cada render, escolher
    // um produto deixaria de funcionar.
    const store = criarStore();
    const primeira = lerCatalogo(store);
    const segunda = lerCatalogo(store);

    expect(segunda.map((p) => p.id)).toEqual(primeira.map((p) => p.id));
  });

  it('respeita um catálogo salvo vazio em vez de ressuscitar o padrão', () => {
    // Se o dono apagou todos os produtos de propósito, trazê-los de volta
    // seria desfazer o trabalho dele.
    const store = criarStore();
    salvarCatalogo([], store);

    expect(lerCatalogo(store)).toEqual([]);
  });

  it('descarta produto corrompido sem perder o resto do catálogo', () => {
    const store = criarStore();
    salvarCatalogo(
      [...catalogo(), { id: 'x', nome: '', precoCentavos: 0 }, { id: 'y', nome: 'Sem preço' }],
      store,
    );

    expect(lerCatalogo(store)).toHaveLength(2);
  });

  it('não quebra com storage corrompido', () => {
    const store = criarStore({ 'vendadodia:v2:catalogo': '{quebrado' });
    expect(lerCatalogo(store)).toEqual([]);
  });
});

describe('validarProduto', () => {
  it('aceita um produto novo', () => {
    expect(validarProduto({ nome: 'Farinha 1kg', precoCentavos: 600 }, catalogo())).toEqual([]);
  });

  it('exige nome', () => {
    expect(validarProduto({ nome: '  ', precoCentavos: 600 }, [])).toContain('Informe o nome do produto.');
  });

  it('exige preço maior que zero', () => {
    expect(validarProduto({ nome: 'Farinha', precoCentavos: 0 }, [])).not.toEqual([]);
    expect(validarProduto({ nome: 'Farinha', precoCentavos: -100 }, [])).not.toEqual([]);
    expect(validarProduto({ nome: 'Farinha', precoCentavos: NaN }, [])).not.toEqual([]);
  });

  it('rejeita nome duplicado', () => {
    expect(validarProduto({ nome: 'Arroz 5kg', precoCentavos: 100 }, catalogo())).not.toEqual([]);
  });

  it('trata acento e caixa como o mesmo produto', () => {
    // Quem está atrás do balcão não vai lembrar se cadastrou com acento.
    expect(validarProduto({ nome: 'feijao 1kg', precoCentavos: 100 }, catalogo())).not.toEqual([]);
    expect(validarProduto({ nome: 'FEIJÃO 1KG', precoCentavos: 100 }, catalogo())).not.toEqual([]);
  });

  it('não acusa duplicado do próprio produto ao editar', () => {
    expect(validarProduto({ nome: 'Arroz 5kg', precoCentavos: 2500 }, catalogo(), 'a')).toEqual([]);
  });
});

describe('operações no catálogo', () => {
  it('adiciona já em ordem alfabética', () => {
    const novo = adicionarProduto(catalogo(), { nome: 'Bolacha', precoCentavos: 400 });
    expect(novo.map((p) => p.nome)).toEqual(['Arroz 5kg', 'Bolacha', 'Feijão 1kg']);
  });

  it('dá id próprio ao produto novo', () => {
    const novo = adicionarProduto(catalogo(), { nome: 'Bolacha', precoCentavos: 400 });
    const bolacha = novo.find((p) => p.nome === 'Bolacha');

    expect(bolacha.id).toBeTruthy();
    expect(novo.filter((p) => p.id === bolacha.id)).toHaveLength(1);
  });

  it('altera só o preço do produto escolhido', () => {
    const novo = alterarPreco(catalogo(), 'a', 2500);

    expect(acharProduto(novo, 'a').precoCentavos).toBe(2500);
    expect(acharProduto(novo, 'b').precoCentavos).toBe(950);
  });

  it('não muta o catálogo original ao alterar', () => {
    const original = catalogo();
    alterarPreco(original, 'a', 9999);

    expect(original[0].precoCentavos).toBe(2200);
  });

  it('remove pelo id', () => {
    expect(removerProduto(catalogo(), 'a').map((p) => p.nome)).toEqual(['Feijão 1kg']);
  });

  it('ordena com as regras do português', () => {
    const bagunçado = [
      { id: '1', nome: 'Óleo', precoCentavos: 100 },
      { id: '2', nome: 'Açúcar', precoCentavos: 100 },
      { id: '3', nome: 'Arroz', precoCentavos: 100 },
    ];

    expect(ordenar(bagunçado).map((p) => p.nome)).toEqual(['Açúcar', 'Arroz', 'Óleo']);
  });
});
