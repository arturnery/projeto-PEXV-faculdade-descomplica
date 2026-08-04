/**
 * Camada de interface. Toda a regra de negócio mora em sales.js; aqui só
 * lemos o formulário, chamamos o domínio e desenhamos o resultado.
 */

import { formatarCentavos, parseCentavos } from './money.js';
import {
  ROTULO_TIPO,
  calcularTotais,
  fiadosEmAberto,
  novaVenda,
  validarVenda,
} from './sales.js';
import {
  acharProduto,
  adicionarProduto,
  alterarPreco,
  lerCatalogo,
  ordenar,
  removerProduto,
  salvarCatalogo,
  validarProduto,
} from './catalog.js';
import {
  atualizarVenda,
  dataISO,
  formatarDataBR,
  lerDia,
  lerTodas,
  limparHistorico,
  listarDias,
  marcarExportado,
  migrarV1,
  precisaExportar,
  salvarDia,
} from './storage.js';
import { gerarCSV, gerarTextoHistoricoWhatsApp, gerarTextoWhatsApp } from './report.js';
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

/**
 * Redesenha o select de produtos a partir do catálogo salvo.
 *
 * Precisa rodar de novo sempre que o dono mexe no catálogo — a opção guarda
 * o id do produto, não a posição no array, porque a posição muda a cada
 * inclusão (a lista é reordenada por nome).
 */
function preencherProdutos() {
  const select = $('#produto');
  const escolhido = select.value;

  while (select.options.length > 1) select.remove(1);

  for (const produto of ordenar(lerCatalogo())) {
    select.append(
      el('option', {
        value: produto.id,
        text: `${produto.nome} — R$ ${formatarCentavos(produto.precoCentavos)}`,
      }),
    );
  }

  // Mantém a seleção se o produto ainda existir.
  select.value = [...select.options].some((opcao) => opcao.value === escolhido) ? escolhido : '';
}

function calcularValorSugerido() {
  const select = $('#produto');
  if (select.value === '') return;

  const produto = acharProduto(lerCatalogo(), select.value);
  if (!produto) return;

  const quantidade = Number.parseInt($('#quantidade').value, 10) || 1;

  $('#valor').value = formatarCentavos(produto.precoCentavos * quantidade);
  $('#produtoCustom').value = '';
}

/* ------------------------------------------------------------------ hoje */

function registrarVenda(tipo) {
  const select = $('#produto');
  const custom = $('#produtoCustom').value.trim();

  const doCatalogo = select.value !== '' ? acharProduto(lerCatalogo(), select.value) : null;
  const produto = doCatalogo ? doCatalogo.nome : custom;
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

/* -------------------------------------------------------------- produtos */

function salvarNovoPreco(produto, entrada) {
  const precoCentavos = parseCentavos(entrada.value);
  const catalogo = lerCatalogo();

  const erros = validarProduto({ nome: produto.nome, precoCentavos }, catalogo, produto.id);
  if (erros.length > 0) {
    avisar(erros[0]);
    entrada.value = formatarCentavos(produto.precoCentavos); // devolve o valor anterior
    return;
  }

  if (precoCentavos === produto.precoCentavos) return;

  salvarCatalogo(alterarPreco(catalogo, produto.id, precoCentavos));
  preencherProdutos();
  avisar(`${produto.nome} agora custa R$ ${formatarCentavos(precoCentavos)}.`, 'ok');
  renderizarProdutos();
}

function excluirProduto(produto) {
  if (!confirm(`Tirar "${produto.nome}" do catálogo?\n\nAs vendas já registradas não são afetadas.`)) {
    return;
  }

  salvarCatalogo(removerProduto(lerCatalogo(), produto.id));
  preencherProdutos();
  avisar(`${produto.nome} saiu do catálogo.`, 'ok');
  renderizarProdutos();
}

function linhaDeProduto(produto) {
  const entrada = el('input', {
    type: 'text',
    inputmode: 'decimal',
    class: 'produto__preco',
    value: formatarCentavos(produto.precoCentavos),
    'aria-label': `Preço de ${produto.nome}`,
  });

  entrada.addEventListener('change', () => salvarNovoPreco(produto, entrada));

  return el('li', { class: 'produto' }, [
    el('span', { class: 'produto__nome', text: produto.nome }),
    el('div', { class: 'produto__acoes' }, [
      el('span', { class: 'produto__moeda', text: 'R$' }),
      entrada,
      el('button', {
        class: 'botao-excluir',
        type: 'button',
        text: '✕',
        'aria-label': `Remover ${produto.nome} do catálogo`,
        onclick: () => excluirProduto(produto),
      }),
    ]),
  ]);
}

function cadastrarProduto() {
  const nome = $('#novoProdutoNome').value.trim();
  const precoCentavos = parseCentavos($('#novoProdutoPreco').value);
  const catalogo = lerCatalogo();

  const erros = validarProduto({ nome, precoCentavos }, catalogo);
  if (erros.length > 0) {
    avisar(erros[0]);
    return;
  }

  salvarCatalogo(adicionarProduto(catalogo, { nome, precoCentavos }));
  $('#form-produto').reset();
  preencherProdutos();
  avisar(`${nome} adicionado ao catálogo.`, 'ok');
  renderizarProdutos();
}

function renderizarProdutos() {
  const catalogo = ordenar(lerCatalogo());
  const lista = $('#lista-produtos');

  $('#produtos-total').textContent = String(catalogo.length);
  lista.replaceChildren();

  if (catalogo.length === 0) {
    lista.append(el('li', { class: 'vazio', text: 'Nenhum produto no catálogo. Cadastre acima.' }));
    return;
  }

  for (const produto of catalogo) {
    lista.append(linhaDeProduto(produto));
  }
}

/* -------------------------------------------------------------- lembrete */

/**
 * Lembretes que dependem do estado real, não um aviso fixo no rodapé.
 *
 * O aparelho é o único lugar onde os dados existem, então o WhatsApp faz o
 * papel de arquivo. O lembrete só aparece quando há algo de fato pendente:
 * um rodapé que avisa sempre a mesma coisa vira parte do cenário e para de
 * ser lido.
 */
function atualizarLembrete() {
  const caixa = $('#lembrete');
  const vendasHoje = lerDia(estado.dia);
  const anteriores = listarDias().filter((iso) => iso < estado.dia);

  const mensagens = [];

  if (precisaExportar(estado.dia, vendasHoje)) {
    mensagens.push('Antes de encerrar o dia, envie o resumo no WhatsApp.');
  }
  if (anteriores.length > 0) {
    mensagens.push(
      `Você tem ${anteriores.length} dia(s) anterior(es) guardado(s) aqui. `
        + 'Envie o histórico no WhatsApp e limpe o aparelho.',
    );
  }

  caixa.textContent = mensagens.join(' ');
  caixa.hidden = mensagens.length === 0;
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

function abrirWhatsApp(texto) {
  window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener');
}

function enviarWhatsApp() {
  const vendas = lerDia(estado.dia);
  if (vendas.length === 0) {
    avisar('Não há vendas de hoje para enviar.');
    return;
  }

  abrirWhatsApp(gerarTextoWhatsApp(estado.dia, vendas));
  marcarExportado(estado.dia);
  renderizar();
}

/**
 * Envia o histórico e, na volta, oferece limpar o aparelho.
 *
 * A pergunta vem depois de abrir o WhatsApp de propósito: no celular o app
 * vai para segundo plano e o dono só encontra o diálogo quando volta — que
 * é exatamente o momento em que ele sabe se a mensagem foi mesmo enviada.
 */
function enviarHistoricoWhatsApp() {
  const vendas = lerTodas();
  if (vendas.length === 0) {
    avisar('Não há histórico para enviar.');
    return;
  }

  abrirWhatsApp(gerarTextoHistoricoWhatsApp(vendas));

  const anteriores = listarDias().filter((iso) => iso < estado.dia);
  if (anteriores.length === 0) {
    avisar('Histórico enviado.', 'ok');
    return;
  }

  const emAberto = fiadosEmAberto(vendas).length;
  const aviso = emAberto > 0
    ? `\n\nO fiado em aberto de ${emAberto} cliente(s) será MANTIDO.`
    : '';

  const confirmou = confirm(
    'Histórico enviado para o WhatsApp.\n\n'
      + `Apagar deste aparelho os ${anteriores.length} dia(s) anteriores?`
      + aviso
      + '\n\nAs vendas de hoje não são apagadas.'
      + '\n\nSó confirme se a mensagem foi realmente enviada — não há como desfazer.',
  );

  if (!confirmou) {
    avisar('Histórico enviado. Nada foi apagado.', 'ok');
    return;
  }

  const { diasApagados, vendasApagadas, fiadosPreservados } = limparHistorico(estado.dia);

  const resumo = fiadosPreservados > 0
    ? `${vendasApagadas} venda(s) de ${diasApagados} dia(s) apagada(s). ${fiadosPreservados} fiado(s) em aberto mantido(s).`
    : `${vendasApagadas} venda(s) de ${diasApagados} dia(s) apagada(s).`;

  avisar(resumo, 'ok');
  renderizar();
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
  else if (estado.aba === 'produtos') renderizarProdutos();
  else renderizarHistorico();

  // O lembrete vale para o app inteiro, não para uma aba.
  atualizarLembrete();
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
  $('#form-produto').addEventListener('submit', (evento) => {
    evento.preventDefault();
    cadastrarProduto();
  });

  for (const botao of document.querySelectorAll('[data-pagamento]')) {
    botao.addEventListener('click', () => registrarVenda(botao.dataset.pagamento));
  }
  for (const botao of document.querySelectorAll('[data-aba]')) {
    botao.addEventListener('click', () => trocarAba(botao.dataset.aba));
  }

  $('#btn-whatsapp').addEventListener('click', enviarWhatsApp);
  $('#btn-limpar').addEventListener('click', limparDia);
  $('#btn-csv').addEventListener('click', exportarCSV);
  $('#btn-historico-whatsapp').addEventListener('click', enviarHistoricoWhatsApp);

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
