/**
 * Construção de elementos.
 *
 * Este módulo é pequeno de propósito: ele é a garantia de que nenhum dado
 * digitado pelo usuário chega ao innerHTML. A primeira versão montava a
 * lista de vendas concatenando strings de HTML, então cadastrar um produto
 * chamado `<img src=x onerror=...>` executava script ao renderizar.
 *
 * Aqui todo conteúdo vira nó de texto, e o navegador nunca interpreta o
 * que veio do formulário como marcação.
 */

export function el(tag, props = {}, filhos = []) {
  const node = document.createElement(tag);

  for (const [chave, valor] of Object.entries(props)) {
    if (valor === null || valor === undefined) continue;

    if (chave === 'class') node.className = valor;
    else if (chave === 'text') node.textContent = valor;
    else if (chave.startsWith('on')) node.addEventListener(chave.slice(2).toLowerCase(), valor);
    else node.setAttribute(chave, valor);
  }

  for (const filho of [].concat(filhos)) {
    if (filho === null || filho === undefined || filho === false) continue;
    node.append(filho); // strings entram como texto, nunca como HTML
  }

  return node;
}
