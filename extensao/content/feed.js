// Content script isolado: bloqueia o feed inicial do Instagram (rota "/") sem tocar na coluna dos Stories.
// Esconde os artigos do feed, a lista que os contém e o carregador de lotes, para a página não pedir mais conteúdo.
// Marcas próprias: data-foco-inicio (no html), data-foco-fluxo (na lista), data-foco-carregador (no carregador)
// e data-foco-oculto (nos artigos e blocos que eram do feed quando a rota saiu de "/", enquanto ainda estão montados).
// Não insere nós no DOM do React, não lê texto nem dados da conta e não usa style inline.
(() => {
  const EVENTO_ROTA = 'foco-digital:rota';
  const ATR_INICIO = 'data-foco-inicio';
  const ATR_FLUXO = 'data-foco-fluxo';
  const ATR_CARREGADOR = 'data-foco-carregador';
  const ATR_OCULTO = 'data-foco-oculto';
  // Valor de data-foco-fluxo que liga o status ("Feed bloqueado..."): só na primeira lista.
  const VALOR_STATUS = 'status';
  // Interativos que precisam continuar visíveis (Stories, menu, campos). Antes do primeiro artigo, impedem marcar a lista.
  const SELETOR_PRESERVADO = 'a[href^="/stories/"], nav, input, textarea, select';
  const SELETOR_INTERATIVO = 'a, button, [role=button], [role=link]';
  let agendado = false;
  // Ocultos pela saída de "/": o React demora a desmontar o feed antigo, e ele não pode aparecer nesse intervalo.
  // Guarda-se também os filhos que o nó tinha, para saber se ele foi reaproveitado com outro conteúdo.
  const ocultos = new Set();
  const filhosIniciais = new WeakMap();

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

  // Artigo (ou ancestral dele) que ainda pertence ao feed bloqueado: oculto pelo CSS em "/" ou pela marca de saída.
  function artigoOculto(no) {
    const emInicio = document.documentElement.hasAttribute(ATR_INICIO);
    for (let a = no.parentElement; a; a = a.parentElement) {
      if (a.tagName !== 'ARTICLE') continue;
      if (a.hasAttribute(ATR_OCULTO)) return true;
      if (emInicio && a.closest('main') && !a.closest('[role=dialog]')) return true;
    }
    return false;
  }

  function pausar(video) {
    if (!video.paused) video.pause();
  }

  // Vídeo de artigo oculto não pode tocar (nem com som): pausa os que já tocam e, abaixo, os que começarem.
  function pausarVideosOcultos() {
    document.querySelectorAll('video, audio').forEach((video) => {
      if (!video.paused && artigoOculto(video)) pausar(video);
    });
  }

  // Ao sair de "/", o que era do feed continua oculto até sair do DOM (ou ser reaproveitado), por marca em cada nó.
  // O carregador não entra: é só um indicador de carregamento, sem conteúdo de conta.
  function congelar() {
    const nos = new Set(artigosDoFeed());
    document.querySelectorAll(`[${ATR_FLUXO}]`).forEach((lista) => {
      for (const filho of lista.children) nos.add(filho);
    });
    for (const no of nos) {
      filhosIniciais.set(no, [...no.children]);
      no.setAttribute(ATR_OCULTO, '');
      ocultos.add(no);
    }
    pausarVideosOcultos();
  }

  // Nó reaproveitado: nenhum dos filhos de antes continua nele (ou, se estava vazio, ganhou filhos).
  function reaproveitado(no) {
    const antes = filhosIniciais.get(no) || [];
    if (antes.length === 0) return no.firstElementChild !== null;
    return !antes.some((filho) => filho.parentElement === no);
  }

  // Fora de "/": solta o que saiu do DOM ou ganhou outro conteúdo; o resto continua oculto.
  function manter() {
    for (const no of ocultos) {
      if (!no.isConnected) {
        ocultos.delete(no);
      } else if (reaproveitado(no)) {
        no.removeAttribute(ATR_OCULTO);
        ocultos.delete(no);
      }
    }
  }

  // Em "/" o CSS do início já cobre tudo: as marcas de saída não são mais necessárias.
  function soltar() {
    for (const no of ocultos) no.removeAttribute(ATR_OCULTO);
    ocultos.clear();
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
    const html = document.documentElement;
    if (location.pathname !== '/') {
      // Primeiro oculta o que era do feed, depois desliga o bloqueio: sem quadro intermediário com o feed à mostra.
      if (html.hasAttribute(ATR_INICIO)) congelar();
      limpar();
      manter();
      return;
    }
    soltar();
    if (!html.hasAttribute(ATR_INICIO)) html.setAttribute(ATR_INICIO, '');
    reciclar();
    marcar();
    atualizarStatus();
    pausarVideosOcultos();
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
  // 'play' não borbulha: captura. Vídeo de artigo oculto que começa a tocar é pausado na hora.
  document.addEventListener(
    'play',
    (evento) => {
      const alvo = evento.target;
      if (alvo && alvo.nodeType === Node.ELEMENT_NODE && artigoOculto(alvo)) pausar(alvo);
    },
    true,
  );
  new MutationObserver(agendar).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [ATR_INICIO],
  });
  reavaliar();
})();
