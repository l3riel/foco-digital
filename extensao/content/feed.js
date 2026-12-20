// Content script isolado: bloqueia o feed inicial do Instagram (rota "/") sem tocar na coluna dos Stories.
// Esconde os artigos do feed, a lista que os contém e o carregador de lotes, para a página não pedir mais conteúdo.
// Marcas próprias: data-foco-inicio (no html), data-foco-fluxo (na lista) e data-foco-carregador (no carregador).
// Não insere nós no DOM do React, não lê texto nem dados da conta e não usa style inline.
(() => {
  const EVENTO_ROTA = 'foco-digital:rota';
  const ATR_INICIO = 'data-foco-inicio';
  const ATR_FLUXO = 'data-foco-fluxo';
  const ATR_CARREGADOR = 'data-foco-carregador';
  // Valor de data-foco-fluxo que liga o status ("Feed bloqueado..."): só na primeira lista.
  const VALOR_STATUS = 'status';
  // Interativos que precisam continuar visíveis (Stories, menu, campos). Antes do primeiro artigo, impedem marcar a lista.
  const SELETOR_PRESERVADO = 'a[href^="/stories/"], nav, input, textarea, select';
  const SELETOR_INTERATIVO = 'a, button, [role=button], [role=link]';
  let agendado = false;

  function dentroDeArtigo(no, raiz) {
    for (let ancestral = no.parentElement; ancestral && ancestral !== raiz; ancestral = ancestral.parentElement) {
      if (ancestral.tagName === 'ARTICLE') return true;
    }
    return false;
  }

  // Preservado ANTES do primeiro artigo da lista (ex.: faixa de Stories ou campo no topo): a lista não é marcada.
  // Preservado depois de um artigo (sugestão, enquete) não conta: a lista inteira fica oculta como o resto do feed.
  function preservadoAntesDoArtigo(lista) {
    const primeiro = lista.querySelector('article');
    if (!primeiro) return false;
    return [...lista.querySelectorAll(SELETOR_PRESERVADO)].some(
      (no) =>
        !dentroDeArtigo(no, lista) &&
        !no.contains(primeiro) &&
        (no.compareDocumentPosition(primeiro) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    );
  }

  // Artigos do feed: dentro de main, fora de diálogo, e só o mais externo quando um está dentro de outro.
  function artigosDoFeed() {
    return [...document.querySelectorAll('main article')].filter((artigo) => {
      if (artigo.closest('[role=dialog]')) return false;
      const pai = artigo.parentElement;
      return !(pai && pai.closest('article'));
    });
  }

  function ehCarregador(no) {
    if (!no || no.nodeType !== Node.ELEMENT_NODE) return false;
    const temBarra = no.matches('[role=progressbar]') || no.querySelector('[role=progressbar]') !== null;
    return temBarra && !no.matches(SELETOR_INTERATIVO) && !no.querySelector(`article, ${SELETOR_INTERATIVO}`);
  }

  // Carregador = irmão posterior do pai da lista, dentro de main. Nunca sobe além disso.
  function carregadorDaLista(lista) {
    const bloco = lista.parentElement;
    if (!bloco || bloco.tagName === 'MAIN') return null;
    const irmao = bloco.nextElementSibling;
    return irmao && irmao.closest('main') && ehCarregador(irmao) ? irmao : null;
  }

  function limpar() {
    document.documentElement.removeAttribute(ATR_INICIO);
    document.querySelectorAll(`[${ATR_FLUXO}], [${ATR_CARREGADOR}]`).forEach((no) => {
      no.removeAttribute(ATR_FLUXO);
      no.removeAttribute(ATR_CARREGADOR);
    });
  }

  // Desmarca o que deixou de qualificar. Lista vazia continua marcada (o Instagram pode estar hidratando).
  // O carregador continua marcado enquanto o bloco dele ainda tem artigo, mesmo com a lista sem marca.
  function reciclar() {
    for (const lista of document.querySelectorAll(`[${ATR_FLUXO}]`)) {
      if (lista.children.length > 0 && (!lista.querySelector('article') || preservadoAntesDoArtigo(lista))) {
        lista.removeAttribute(ATR_FLUXO);
      }
    }
    for (const carregador of document.querySelectorAll(`[${ATR_CARREGADOR}]`)) {
      const bloco = carregador.previousElementSibling;
      if (!bloco || !bloco.querySelector('article') || !ehCarregador(carregador)) {
        carregador.removeAttribute(ATR_CARREGADOR);
      }
    }
  }

  function marcar() {
    const vistas = new Set();
    for (const artigo of artigosDoFeed()) {
      const lista = artigo.parentElement;
      if (!lista || lista.tagName === 'MAIN' || vistas.has(lista)) continue;
      vistas.add(lista);
      if (!preservadoAntesDoArtigo(lista) && !lista.hasAttribute(ATR_FLUXO)) {
        lista.setAttribute(ATR_FLUXO, '');
      }
      const carregador = carregadorDaLista(lista);
      if (carregador && !carregador.hasAttribute(ATR_CARREGADOR)) carregador.setAttribute(ATR_CARREGADOR, '');
    }
  }

  // Só a primeira lista marcada (em ordem de documento) mostra o status.
  function atualizarStatus() {
    document.querySelectorAll(`[${ATR_FLUXO}]`).forEach((lista, i) => {
      const valor = i === 0 ? VALOR_STATUS : '';
      if (lista.getAttribute(ATR_FLUXO) !== valor) lista.setAttribute(ATR_FLUXO, valor);
    });
  }

  function reavaliar() {
    if (location.pathname !== '/') {
      limpar();
      return;
    }
    const html = document.documentElement;
    if (!html.hasAttribute(ATR_INICIO)) html.setAttribute(ATR_INICIO, '');
    reciclar();
    marcar();
    atualizarStatus();
  }

  // Mutações em rajada viram uma reavaliação só, no fim da tarefa atual.
  function agendar() {
    if (agendado) return;
    agendado = true;
    queueMicrotask(() => {
      agendado = false;
      reavaliar();
    });
  }

  window.addEventListener(EVENTO_ROTA, reavaliar);
  window.addEventListener('popstate', reavaliar);
  window.addEventListener('pageshow', reavaliar);
  new MutationObserver(agendar).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [ATR_INICIO],
  });
  reavaliar();
})();
