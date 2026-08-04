/**
 * Identificadores locais.
 *
 * Vendas e produtos precisam de um id estável para poder ser editados e
 * excluídos sem depender da posição no array — a v1 apagava por índice,
 * sobre uma lista que era renderizada invertida.
 */

export function gerarId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Navegador antigo sem crypto.randomUUID: o par tempo + aleatório basta
  // para um app de um aparelho só.
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
