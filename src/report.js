/**
 * Saídas do app: o relatório de WhatsApp que o dono já usava e a
 * exportação em CSV.
 *
 * O CSV existe porque a v1 só tinha o localStorage como armazenamento e o
 * próprio README avisava, em negrito, que limpar o navegador apagava tudo.
 * Um "backup" que não pode ser reimportado não é backup.
 */

import { formatarCentavos } from './money.js';
import { calcularTotais, fiadosEmAberto, ROTULO_TIPO } from './sales.js';
import { formatarDataBR } from './storage.js';

function horaDe(venda) {
  const data = new Date(venda.registradaEm);
  if (Number.isNaN(data.getTime())) return '--:--';
  return data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/** Relatório do dia em texto, com a formatação em negrito do WhatsApp. */
export function gerarTextoWhatsApp(iso, vendas) {
  const totais = calcularTotais(vendas);
  const linhas = [
    `*VENDAS DO DIA - ${formatarDataBR(iso)}*`,
    '',
    `*TOTAL GERAL:* R$ ${formatarCentavos(totais.total)}`,
    '--------------------------------',
    `Dinheiro: R$ ${formatarCentavos(totais.DINHEIRO)}`,
    `Cartão: R$ ${formatarCentavos(totais.CARTAO)}`,
    `Fiado: R$ ${formatarCentavos(totais.FIADO)}`,
    '',
  ];

  if (vendas.length === 0) {
    linhas.push('Nenhuma venda registrada.');
  } else {
    linhas.push('*DETALHES DAS VENDAS:*');
    for (const venda of [...vendas].reverse()) {
      const cliente = venda.cliente ? ` - ${venda.cliente}` : '';
      linhas.push(
        `${horaDe(venda)} • ${venda.quantidade}x ${venda.produto} • ` +
          `R$ ${formatarCentavos(venda.valorCentavos)} (${ROTULO_TIPO[venda.tipo] ?? venda.tipo}${cliente})`,
      );
    }
  }

  const emAberto = fiadosEmAberto(vendas);
  if (emAberto.length > 0) {
    linhas.push('', '*FIADO EM ABERTO (hoje):*');
    for (const registro of emAberto) {
      linhas.push(`${registro.cliente}: R$ ${formatarCentavos(registro.totalCentavos)}`);
    }
  }

  linhas.push('', '*Relatório gerado pelo Venda do Dia.*');
  return linhas.join('\n');
}

/**
 * Resumo de todos os dias, para o dono arquivar no WhatsApp antes de
 * limpar o aparelho.
 *
 * É deliberadamente um resumo por dia, e não venda a venda: um mês de
 * mercearia viraria uma mensagem que o WhatsApp trunca. O detalhe item a
 * item continua saindo pelo CSV.
 */
export function gerarTextoHistoricoWhatsApp(vendas) {
  const porDia = new Map();

  for (const venda of vendas) {
    const dia = venda.data ?? venda.registradaEm.slice(0, 10);
    if (!porDia.has(dia)) porDia.set(dia, []);
    porDia.get(dia).push(venda);
  }

  const dias = [...porDia.keys()].sort().reverse();
  const totalGeral = calcularTotais(vendas);

  const linhas = ['*HISTÓRICO DE VENDAS*'];

  if (dias.length === 0) {
    linhas.push('', 'Nenhuma venda registrada.');
    return linhas.join('\n');
  }

  linhas.push(
    `Período: ${formatarDataBR(dias.at(-1))} a ${formatarDataBR(dias[0])}`,
    `${dias.length} dia(s) com movimento`,
    '',
    `*TOTAL DO PERÍODO:* R$ ${formatarCentavos(totalGeral.total)}`,
    '--------------------------------',
    `Dinheiro: R$ ${formatarCentavos(totalGeral.DINHEIRO)}`,
    `Cartão: R$ ${formatarCentavos(totalGeral.CARTAO)}`,
    `Fiado: R$ ${formatarCentavos(totalGeral.FIADO)}`,
    '',
    '*POR DIA:*',
  );

  for (const dia of dias) {
    const totais = calcularTotais(porDia.get(dia));
    linhas.push(`${formatarDataBR(dia)}: R$ ${formatarCentavos(totais.total)}`);
  }

  const emAberto = fiadosEmAberto(vendas);
  if (emAberto.length > 0) {
    const totalFiado = emAberto.reduce((soma, registro) => soma + registro.totalCentavos, 0);
    linhas.push('', `*FIADO EM ABERTO — R$ ${formatarCentavos(totalFiado)}:*`);
    for (const registro of emAberto) {
      linhas.push(`${registro.cliente}: R$ ${formatarCentavos(registro.totalCentavos)}`);
    }
  }

  linhas.push('', '*Relatório gerado pelo Venda do Dia.*');
  return linhas.join('\n');
}

/** Escapa um campo para CSV, no formato que o Excel brasileiro entende. */
function campoCSV(valor) {
  const texto = String(valor ?? '');
  if (/[";\n\r]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }
  return texto;
}

/**
 * CSV de todas as vendas. Usa ponto e vírgula porque o Excel em português
 * abre vírgula como separador decimal e embaralharia as colunas.
 */
export function gerarCSV(vendas) {
  const cabecalho = ['Data', 'Hora', 'Produto', 'Quantidade', 'Valor', 'Pagamento', 'Cliente', 'Fiado pago em'];

  const linhas = vendas.map((venda) => [
    formatarDataBR(venda.data ?? venda.registradaEm.slice(0, 10)),
    horaDe(venda),
    venda.produto,
    venda.quantidade,
    formatarCentavos(venda.valorCentavos),
    ROTULO_TIPO[venda.tipo] ?? venda.tipo,
    venda.cliente ?? '',
    venda.pagoEm ? formatarDataBR(venda.pagoEm.slice(0, 10)) : '',
  ]);

  return [cabecalho, ...linhas]
    .map((linha) => linha.map(campoCSV).join(';'))
    .join('\r\n');
}
