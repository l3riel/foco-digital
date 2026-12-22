// ==UserScript==
// @name         Foco Digital (Instagram)
// @version      0.1.1
// @description  Esconde Reels e Explorar no Instagram (Safari iOS). Pesquisa e Stories continuam.
// @match        https://www.instagram.com/*
// @run-at       document-start
// @inject-into  content
// @noframes
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const FocoRegras = (function () {
    const module = { exports: {} };
    'use strict';

    // Lógica pura, sem acesso ao DOM nem a APIs de extensão.
    // Roda no Node (testes) e como content script (copiado para extensao/lib/ por scripts/sincronizar-regras.js).

    const HOSTS_INSTAGRAM = ['instagram.com', 'www.instagram.com'];
    const BASE_INSTAGRAM = 'https://www.instagram.com/';
    const DESTINO_FEED = BASE_INSTAGRAM;

    // Aceita /reel, /reels, /reel/ABC, /reels/ABC/ (sem diferenciar maiúsculas).
    // "/reelsqualquer" e "/usuario/reels/" não são Reels.
    function caminhoEhReels(caminho) {
      return /^\/reels?(\/|$)/i.test(caminho);
    }

    // Página do Explorar (/explore e /explore/), onde fica a pesquisa: abre, mas a grade de posts fica oculta
    // (content/explorar.js). Subrotas (/explore/search/, /explore/tags/...), "/explorer" e "/usuario/explore/" não contam.
    function caminhoEhExplorar(caminho) {
      return /^\/explore\/?$/i.test(caminho);
    }

    // Devolve o caminho se a URL for do instagram.com (absoluta ou relativa); senão, null.
    function caminhoDoInstagram(url) {
      let destino;
      try {
        destino = new URL(String(url), BASE_INSTAGRAM);
      } catch {
        return null;
      }
      if (!HOSTS_INSTAGRAM.includes(destino.hostname.toLowerCase())) {
        return null;
      }
      return destino.pathname;
    }

    function isReelsUrl(url) {
      const caminho = caminhoDoInstagram(url);
      return caminho !== null && caminhoEhReels(caminho);
    }

    function isExplorarUrl(url) {
      const caminho = caminhoDoInstagram(url);
      return caminho !== null && caminhoEhExplorar(caminho);
    }

    // Rotas que a extensão não deixa abrir: só Reels. O Explorar abre para a pesquisa funcionar.
    function isBloqueadaUrl(url) {
      return isReelsUrl(url);
    }

    const API = {
      isReelsUrl,
      isExplorarUrl,
      isBloqueadaUrl,
      caminhoEhReels,
      caminhoEhExplorar,
      DESTINO_FEED,
    };

    if (typeof module !== 'undefined' && module.exports) {
      module.exports = API;
    } else {
      globalThis.FocoRegras = API;
    }
    return module.exports;
  })();

  // Corpo do userscript. Não editar o .user.js à mão: ele é gerado por scripts/build-userscript.js
  // a partir de src/regras.js + este arquivo + o cabeçalho de metadados.
  // Roda no mundo de conteúdo com document-start. Só usa DOM e location: não altera history.pushState,
  // não faz rede e não depende de CSP.

  const FEED = FocoRegras.DESTINO_FEED;

  // No userscript o Explorar continua bloqueado como antes: a extensão libera a página para a pesquisa e
  // esconde a grade com CSS (content/explorar.css), o que aqui não existe.
  function rotaBloqueada(url) {
    return FocoRegras.isBloqueadaUrl(url) || FocoRegras.isExplorarUrl(url);
  }
  const ATRIBUTO_ESCONDIDO = 'data-foco-escondido';
  const ATRIBUTO_BUSCA = 'data-foco-pesquisa';
  const ESTILO_ID = 'foco-digital-estilo';
  const INTERVALO_MS = 500;
  // Rótulo de pesquisa: o link continua visível mesmo que aponte para /explore/.
  const PADRAO_PESQUISA = /pesquisa|pesquisar|buscar|search/;

  // 1) Rota direta: carregamento inicial numa rota bloqueada volta ao feed.
  if (rotaBloqueada(location.href)) {
    location.replace(FEED);
    return;
  }

  let redirecionando = false;
  function irParaFeed() {
    if (redirecionando) return;
    redirecionando = true;
    location.replace(FEED);
  }

  // 2) Guard de URL: pega a navegação interna da SPA (popstate, mudanças no DOM e reserva por intervalo).
  function verificarRota() {
    if (rotaBloqueada(location.href)) irParaFeed();
  }

  function normalizarRotulo(texto) {
    return String(texto || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  }

  function pareceBusca(link) {
    const rotulo = [
      link.getAttribute('aria-label'),
      link.getAttribute('title'),
      link.textContent,
    ].join(' ');
    return PADRAO_PESQUISA.test(normalizarRotulo(rotulo));
  }

  // Link de pesquisa que aponta para /explore/ (não Reels): não é bloqueado nem escondido.
  function ehBuscaParaExplorar(link, href) {
    return FocoRegras.isExplorarUrl(href) && !FocoRegras.isReelsUrl(href) && pareceBusca(link);
  }

  function ehStories(href) {
    try {
      return new URL(href, location.href).pathname.startsWith('/stories/');
    } catch {
      return false;
    }
  }

  // 3) Guard de clique (fase de captura): impede o clique em link bloqueado antes da SPA reagir.
  window.addEventListener('click', (evento) => {
    const alvo = evento.target instanceof Element ? evento.target.closest('a[href]') : null;
    if (!alvo) return;
    const href = alvo.getAttribute('href');
    if (!rotaBloqueada(href) || ehBuscaParaExplorar(alvo, href)) return;
    evento.preventDefault();
    evento.stopImmediatePropagation();
  }, true);

  window.addEventListener('popstate', verificarRota);
  // Observa o próprio document: em document-start o <html> ainda pode não existir.
  new MutationObserver(verificarRota).observe(document, { childList: true, subtree: true });
  setInterval(verificarRota, INTERVALO_MS);

  // 4) Esconder: CSS injetado no início (sem piscar) + JS que reavalia cada link.
  // Os seletores são por href: quando a SPA reaproveita o elemento e troca o href, o link volta sozinho.
  // Nunca se esconde ancestral nem qualquer coisa de /stories/.
  const SEM_BUSCA = ':not([aria-label*="esquis" i]):not([aria-label*="usca" i])'
    + ':not([aria-label*="earch" i]):not([' + ATRIBUTO_BUSCA + '])';
  const ALVOS_CSS = [
    'a[href="/reels/"]', 'a[href^="/reels/"]', 'a[href="/reels"]',
    'a[href="/reel/"]', 'a[href^="/reel/"]', 'a[href="/reel"]',
    'a[href="https://www.instagram.com/reels/"]', 'a[href^="https://www.instagram.com/reels/"]',
    'a[href="https://www.instagram.com/reel/"]', 'a[href^="https://www.instagram.com/reel/"]',
    'a[href="/explore/"]', 'a[href="/explore"]', 'a[href^="/explore/?"]',
    'a[href="https://www.instagram.com/explore/"]', 'a[href="https://www.instagram.com/explore"]',
  ];
  const CSS = ALVOS_CSS.map((alvo) => alvo + SEM_BUSCA).join(',\n') + ' { display: none !important; }';

  // Em document-start ainda pode não haver <head>/<html>: nesse caso espera a próxima mutação.
  function instalarEstilo() {
    if (document.getElementById(ESTILO_ID)) return;
    const pai = document.head || document.documentElement;
    if (!pai) return;
    const estilo = document.createElement('style');
    estilo.id = ESTILO_ID;
    estilo.textContent = CSS;
    pai.appendChild(estilo);
  }

  function atualizarLink(link) {
    const href = link.getAttribute('href');
    if (!href) return;
    const busca = ehBuscaParaExplorar(link, href);
    if (busca) link.setAttribute(ATRIBUTO_BUSCA, '1');
    else link.removeAttribute(ATRIBUTO_BUSCA);

    const esconder = rotaBloqueada(href) && !busca && !ehStories(href);
    if (esconder) {
      link.style.setProperty('display', 'none', 'important');
      link.setAttribute(ATRIBUTO_ESCONDIDO, '1');
    } else if (link.hasAttribute(ATRIBUTO_ESCONDIDO)) {
      link.style.removeProperty('display');
      link.removeAttribute(ATRIBUTO_ESCONDIDO);
    }
  }

  function atualizarLinksEm(no) {
    if (!(no instanceof Element)) return;
    if (no.matches('a[href]')) atualizarLink(no);
    no.querySelectorAll('a[href]').forEach(atualizarLink);
  }

  function atualizarTodos() {
    document.querySelectorAll('a[href]').forEach(atualizarLink);
  }

  new MutationObserver((mutacoes) => {
    instalarEstilo();
    for (const mutacao of mutacoes) {
      mutacao.addedNodes.forEach(atualizarLinksEm);
    }
  }).observe(document, { childList: true, subtree: true });

  // Troca de href em link já existente (o Instagram reaproveita o elemento).
  new MutationObserver((mutacoes) => {
    for (const mutacao of mutacoes) {
      if (mutacao.target instanceof Element && mutacao.target.matches('a[href]')) {
        atualizarLink(mutacao.target);
      }
    }
  }).observe(document, { attributes: true, attributeFilter: ['href'], subtree: true });

  instalarEstilo();
  atualizarTodos();
  verificarRota();
  document.addEventListener('DOMContentLoaded', atualizarTodos);
})();
