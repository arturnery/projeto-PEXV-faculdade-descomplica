/**
 * Camada de interface. Toda a regra de negócio mora em sales.js; aqui só
 * lemos o formulário, chamamos o domínio e desenhamos o resultado.
 */

import { formatarCentavos, parseCentavos } from './money.js';
import {
  PRODUTOS,
  ROTULO_TIPO,
  calcularTotais,
  fiadosEmAberto,
  novaVenda,
  validarVenda,
} from './sales.js';
import {
  atualizarVenda,
  dataISO,
  formatarDataBR,
  lerDia,
  lerTodas,
  listarDias,
  migrarV1,
  salvarDia,
} from './storage.js';
import { gerarCSV, gerarTextoWhatsApp } from './report.js';
import { el } from './dom.js';

const $ = (seletor) => document.querySelector(seletor);

const estado = {
  aba: 'hoje',
  dia: dataISO(),
};

/* ---------------------------------------------------------------- avisos */

let timerAviso;

function avisar(mensagem, tipo = 'erro') {
  const caixa = $('#aviso');
  caixa.textContent = mensagem;
  caixa.className = `aviso aviso--${tipo}`;
  caixa.hidden = false;

  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => {
    caixa.hidden = true;
  }, 4000);
}

/* --------------------------------------------------------------- catálogo */

function preencherProdutos() {
  const select = $('#produto');

  PRODUTOS.forEach((produto, indice) => {
    select.append(
      el('option', {
        value: String(indice),
        text: `${produto.nome} — R$ ${formatarCentavos(produto.precoCentavos)}`,
      }),
    );
  });
}

function calcularValorSugerido() {
  const select = $('#produto');
  if (select.value === '') return;

  const produto = PRODUTOS[Number(select.value)];
  const quantidade = Number.parseInt($('#quantidade').value, 10) || 1;

  $('#valor').value = formatarCentavos(produto.precoCentavos * quantidade);
  $('#produtoCustom').value = '';
}

/* ------------------------------------------------------------------ hoje */

function registrarVenda(tipo) {
  const select = $('#produto');
  const custom = $('#produtoCustom').value.trim();

  const produto = select.value !== '' ? PRODUTOS[Number(select.value)].nome : custom;
  const quantidade = Number.parseInt($('#quantidade').value, 10) || 1;
  const valorCentavos = parseCentavos($('#valor').value);
  const cliente = $('#nomeCliente').value.trim();

  const erros = validarVenda({ produto, quantidade, valorCentavos, tipo, cliente });
  if (erros.length > 0) {
    avisar(erros[0]);
    return;
  }

  const vendas = lerDia(estado.dia);
  vendas.push(novaVenda({ produto, quantidade, valorCentavos, tipo, cliente }));
  salvarDia(estado.dia, vendas);

  $('#form-venda').reset();
  $('#quantidade').value = '1';
  avisar(`Venda de R$ ${formatarCentavos(valorCentavos)} registrada.`, 'ok');
  renderizar();
}

function removerVenda(id) {
  if (!confirm('Excluir esta venda?')) return;

  const vendas = lerDia(estado.dia).filter((venda) => venda.id !== id);
  salvarDia(estado.dia, vendas);
  renderizar();
}

function linhaDeVenda(venda) {
  const hora = new Date(venda.registradaEm).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const descricao = `${venda.quantidade}x ${venda.produto}`;
  const marcador = venda.cliente ? `${ROTULO_TIPO[venda.tipo]} · ${venda.cliente}` : ROTULO_TIPO[venda.tipo];

  return el('li', { class: 'item' }, [
    el('div', { class: 'item__info' }, [
      el('span', { class: 'item__produto', text: descricao }),
      el('span', { class: `etiqueta etiqueta--${venda.tipo.toLowerCase()}`, text: marcador }),
      el('span', { class: 'item__hora', text: hora }),
    ]),
    el('div', { class: 'item__acoes' }, [
      el('span', { class: 'item__valor', text: `R$ ${formatarCentavos(venda.valorCentavos)}` }),
      el('button', {
        class: 'botao-excluir',
        type: 'button',
        'aria-label': `Excluir venda de ${descricao}`,
        text: '✕',
        onclick: () => removerVenda(venda.id),
      }),
    ]),
  ]);
}

function renderizarHoje() {
  const vendas = lerDia(estado.dia);
  const totais = calcularTotais(vendas);

  $('#total').textContent = formatarCentavos(totais.total);
  $('#total-dinheiro').textContent = formatarCentavos(totais.DINHEIRO);
  $('#total-cartao').textContent = formatarCentavos(totais.CARTAO);
  $('#total-fiado').textContent = formatarCentavos(totais.FIADO);
  $('#data-hoje').textContent = formatarDataBR(estado.dia);

  const lista = $('#lista');
  lista.replaceChildren();

  if (vendas.length === 0) {
    lista.append(el('li', { class: 'vazio', text: 'Nenhuma venda registrada ainda.' }));
    return;
  }

  // Mais recente primeiro: é a venda que o dono pode precisar corrigir.
  for (const venda of [...vendas].reverse()) {
    lista.append(linhaDeVenda(venda));
  }
}

/* ----------------------------------------------------------------- fiado */

function quitarVenda(id) {
  atualizarVenda(id, (venda) => ({ ...venda, pagoEm: new Date().toISOString() }));
  renderizar();
}

function quitarCliente(registro) {
  const valor = formatarCentavos(registro.totalCentavos);
  if (!confirm(`Marcar como pago tudo que ${registro.cliente} deve (R$ ${valor})?`)) return;

  for (const venda of registro.itens) {
    atualizarVenda(venda.id, (item) => ({ ...item, pagoEm: new Date().toISOString() }));
  }
  avisar(`Fiado de ${registro.cliente} quitado.`, 'ok');
  renderizar();
}

function cartaoDeFiado(registro) {
  const detalhes = registro.itens.map((venda) =>
    el('li', { class: 'fiado__item' }, [
      el('span', { text: `${formatarDataBR(venda.data)} · ${venda.quantidade}x ${venda.produto}` }),
      el('span', { class: 'fiado__item-valor' }, [
        `R$ ${formatarCentavos(venda.valorCentavos)}`,
        el('button', {
          class: 'botao-quitar-item',
          type: 'button',
          text: 'pago',
          onclick: () => quitarVenda(venda.id),
        }),
      ]),
    ]),
  );

  return el('article', { class: 'fiado' }, [
    el('header', { class: 'fiado__topo' }, [
      el('div', {}, [
        el('h3', { class: 'fiado__cliente', text: registro.cliente }),
        el('p', {
          class: 'fiado__desde',
          text: `Em aberto desde ${formatarDataBR(registro.desde.slice(0, 10))}`,
        }),
      ]),
      el('strong', { class: 'fiado__total', text: `R$ ${formatarCentavos(registro.totalCentavos)}` }),
    ]),
    el('ul', { class: 'fiado__itens' }, detalhes),
    el('button', {
      class: 'botao botao--quitar',
      type: 'button',
      text: 'Quitar tudo',
      onclick: () => quitarCliente(registro),
    }),
  ]);
}

function renderizarFiado() {
  const emAberto = fiadosEmAberto(lerTodas());
  const total = emAberto.reduce((soma, registro) => soma + registro.totalCentavos, 0);

  $('#fiado-total').textContent = formatarCentavos(total);
  $('#fiado-clientes').textContent = String(emAberto.length);

  const container = $('#lista-fiado');
  container.replaceChildren();

  if (emAberto.length === 0) {
    container.append(el('p', { class: 'vazio', text: 'Ninguém está devendo. Caderno limpo.' }));
    return;
  }

  for (const registro of emAberto) {
    container.append(cartaoDeFiado(registro));
  }
}

/* ------------------------------------------------------------- histórico */

function renderizarHistorico() {
  const dias = listarDias();
  const container = $('#lista-historico');
  container.replaceChildren();

  if (dias.length === 0) {
    container.append(el('p', { class: 'vazio', text: 'Nenhum dia registrado ainda.' }));
    return;
  }

  let acumulado = 0;

  for (const iso of dias) {
    const totais = calcularTotais(lerDia(iso));
    acumulado += totais.total;

    container.append(
      el('div', { class: 'dia' }, [
        el('div', {}, [
          el('strong', { text: formatarDataBR(iso) }),
          el('p', {
            class: 'dia__quebra',
            text:
              `Dinheiro R$ ${formatarCentavos(totais.DINHEIRO)} · ` +
              `Cartão R$ ${formatarCentavos(totais.CARTAO)} · ` +
              `Fiado R$ ${formatarCentavos(totais.FIADO)}`,
          }),
        ]),
        el('span', { class: 'dia__total', text: `R$ ${formatarCentavos(totais.total)}` }),
      ]),
    );
  }

  $('#historico-acumulado').textContent = formatarCentavos(acumulado);
  $('#historico-dias').textContent = String(dias.length);
}

function exportarCSV() {
  const vendas = lerTodas();
  if (vendas.length === 0) {
    avisar('Não há vendas para exportar.');
    return;
  }

  // O BOM faz o Excel abrir o arquivo em UTF-8; sem ele, "Feijão" chega
  // como "FeijÃ£o" na planilha do dono.
  const blob = new Blob(['\uFEFF', gerarCSV(vendas)], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = el('a', { href: url, download: `venda-do-dia-${dataISO()}.csv` });
  document.body.append(link);
  link.click();
  link.remove();
  // Revogar na hora cancela o download em alguns navegadores móveis.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);

  avisar(`${vendas.length} vendas exportadas.`, 'ok');
}

/* ---------------------------------------------------------------- rodapé */

function enviarWhatsApp() {
  const texto = gerarTextoWhatsApp(estado.dia, lerDia(estado.dia));
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
}

function limparDia() {
  if (!confirm('Isso apaga TODAS as vendas de hoje. Continuar?')) return;

  salvarDia(estado.dia, []);
  avisar('Vendas de hoje apagadas.', 'ok');
  renderizar();
}

/* ------------------------------------------------------------------ abas */

function trocarAba(aba) {
  estado.aba = aba;

  for (const botao of document.querySelectorAll('[data-aba]')) {
    const ativa = botao.dataset.aba === aba;
    botao.classList.toggle('aba--ativa', ativa);
    botao.setAttribute('aria-selected', String(ativa));
  }

  for (const painel of document.querySelectorAll('[data-painel]')) {
    painel.hidden = painel.dataset.painel !== aba;
  }

  renderizar();
}

function renderizar() {
  if (estado.aba === 'hoje') renderizarHoje();
  else if (estado.aba === 'fiado') renderizarFiado();
  else renderizarHistorico();
}

/* ------------------------------------------------------------ inicialização */

/**
 * A v1 calculava a data uma única vez, no carregamento. Se o dono deixasse
 * a aba aberta no celular, depois da meia-noite as vendas do dia novo
 * continuavam sendo gravadas na chave do dia anterior.
 */
function vigiarViradaDoDia() {
  const verificar = () => {
    const agora = dataISO();
    if (agora !== estado.dia) {
      estado.dia = agora;
      avisar('Novo dia começou. As vendas agora contam para hoje.', 'ok');
      renderizar();
    }
  };

  setInterval(verificar, 30_000);
  // No celular o timer congela com a tela desligada, então revalidamos
  // sempre que o app volta para o primeiro plano.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) verificar();
  });
}

function iniciar() {
  const { migrados } = migrarV1();

  preencherProdutos();

  $('#produto').addEventListener('change', calcularValorSugerido);
  $('#quantidade').addEventListener('input', calcularValorSugerido);
  $('#produtoCustom').addEventListener('input', () => {
    $('#produto').value = '';
  });

  $('#form-venda').addEventListener('submit', (evento) => evento.preventDefault());

  for (const botao of document.querySelectorAll('[data-pagamento]')) {
    botao.addEventListener('click', () => registrarVenda(botao.dataset.pagamento));
  }
  for (const botao of document.querySelectorAll('[data-aba]')) {
    botao.addEventListener('click', () => trocarAba(botao.dataset.aba));
  }

  $('#btn-whatsapp').addEventListener('click', enviarWhatsApp);
  $('#btn-limpar').addEventListener('click', limparDia);
  $('#btn-csv').addEventListener('click', exportarCSV);

  vigiarViradaDoDia();
  trocarAba('hoje');

  if (migrados > 0) {
    avisar(`${migrados} vendas da versão anterior foram importadas.`, 'ok');
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Sem service worker o app continua funcionando, só perde o offline.
    });
  }
}

iniciar();
