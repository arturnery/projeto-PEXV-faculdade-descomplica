/**
 * Dinheiro é sempre representado internamente como um inteiro de centavos.
 *
 * A versão anterior guardava reais em ponto flutuante e somava com reduce.
 * Em JavaScript 0.1 + 0.2 dá 0.30000000000000004, e num app cuja única
 * função é fechar o caixa do dia esse erro se acumula a cada venda até o
 * total da tela não bater mais com o dinheiro na gaveta.
 */

/**
 * Converte o que o usuário digitou em centavos.
 * Aceita "12,50", "12.50", "1.234,56" e "R$ 8,90". Devolve NaN se não der.
 */
export function parseCentavos(entrada) {
  if (typeof entrada === 'number') {
    // Caminho usado só pela migração dos dados antigos, que já eram float.
    if (!Number.isFinite(entrada)) return NaN;
    return parseCentavos(entrada.toFixed(2));
  }
  if (typeof entrada !== 'string') return NaN;

  let texto = entrada.trim().replace(/\s/g, '').replace(/^R\$/i, '');
  if (texto === '') return NaN;

  const negativo = texto.startsWith('-');
  if (negativo) texto = texto.slice(1);

  // "1.234,56" é o padrão que o dono digita; "1234.56" é o que o
  // <input type="number"> devolve. Se tem vírgula, ela é o decimal e os
  // pontos são separadores de milhar.
  if (texto.includes(',')) {
    texto = texto.replace(/\./g, '').replace(',', '.');
  }
  if (!/^\d+(\.\d*)?$/.test(texto)) return NaN;

  // Somamos as partes como inteiros em vez de multiplicar por 100:
  // Math.round(1.005 * 100) devolve 100, porque 1.005 não é exato em binário.
  const [inteiro, decimal = ''] = texto.split('.');
  const centavos = Number(inteiro) * 100 + Number((decimal + '00').slice(0, 2));

  return negativo ? -centavos : centavos;
}

/** Formata centavos no padrão brasileiro, sem o prefixo R$: 123456 -> "1.234,56". */
export function formatarCentavos(centavos) {
  if (!Number.isFinite(centavos)) return '0,00';

  const absoluto = Math.abs(Math.trunc(centavos));
  const reais = Math.trunc(absoluto / 100);
  const resto = absoluto % 100;

  const reaisFormatados = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sinal = centavos < 0 ? '-' : '';

  return `${sinal}${reaisFormatados},${String(resto).padStart(2, '0')}`;
}

/** Soma uma lista de valores em centavos. Inteiros, então sem erro de arredondamento. */
export function somarCentavos(valores) {
  return valores.reduce((soma, valor) => soma + (Number.isFinite(valor) ? valor : 0), 0);
}
