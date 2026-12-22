// ==UserScript==
// @name         Foco Digital (Instagram) - diagnóstico
// @version      0.1.1-diag.3
// @description  Diagnóstico opt-in do Foco Digital: mostra um selo e registra o que acontece com Reels e Explorar. Não muda o bloqueio.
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

  // Diagnóstico opt-in: só entra no build foco-digital-diagnostico.user.js (scripts/build-userscript.js).
  // Ativo só com ?foco-diag=1 na URL, ou com a chave de sessão válida (até 60 s) de uma carga anterior com o parâmetro.
  // Sem isso: nenhum selo, nenhuma escrita, nenhum timer.
  // A chave guarda só {v, t, etapas}, com códigos fixos: nunca caminho, busca, host, contagem ou texto da página.
  // Não muda o bloqueio. O build insere diagMarcar() antes de cada location.replace do corpo.

  const DIAG_VERSAO = '0.1.1-diag.3';
  const DIAG_CHAVE = 'foco-digital:diag';
  const DIAG_PARAMETRO = 'foco-diag';
  const DIAG_VALIDADE_MS = 60000;
  const DIAG_PRAZO_MS = 1500;
  const DIAG_SELO_ID = 'foco-digital-diag';
  const DIAG_ROTULOS = {
    'executou-loading': 'executou (loading)',
    'executou-tardia': 'executou (tardia)',
    'rota-reels': 'rota: reels',
    'rota-explorar': 'rota: explorar',
    'rota-outra': 'rota: outra',
    'tentado-carga': 'tentado(carga)',
    'tentado-spa': 'tentado(spa)',
    'chegou-raiz': 'chegou à raiz',
    'chegou-outra': 'chegou a outra rota',
    'nao-mudou': 'ainda bloqueada após 1,5 s',
  };
  const DIAG_FINAIS = ['chegou-raiz', 'chegou-outra', 'nao-mudou'];

  let diagSessao = null;
  let diagTexto = '';
  let diagIntervalo = null;

  function diagLerChave() {
    try {
      const dado = JSON.parse(sessionStorage.getItem(DIAG_CHAVE) || 'null');
      if (!dado || dado.v !== 1 || typeof dado.t !== 'number' || !Array.isArray(dado.etapas)) return null;
      const idade = Date.now() - dado.t;
      if (idade < 0 || idade > DIAG_VALIDADE_MS) return null;
      return {
        t: dado.t,
        etapas: dado.etapas.filter((etapa) => Object.prototype.hasOwnProperty.call(DIAG_ROTULOS, etapa)),
      };
    } catch (erro) {
      return null;
    }
  }

  function diagGravar() {
    try {
      sessionStorage.setItem(DIAG_CHAVE, JSON.stringify({ v: 1, t: diagSessao.t, etapas: diagSessao.etapas }));
    } catch (erro) {
      // Armazenamento bloqueado: o selo segue na página, sem continuidade entre cargas.
    }
  }

  function diagApagar() {
    try {
      sessionStorage.removeItem(DIAG_CHAVE);
    } catch (erro) {
      // Nada a fazer: a chave expira sozinha em 60 s.
    }
  }

  // Só o código da rota, nunca o caminho.
  function diagCodigoRota() {
    if (FocoRegras.caminhoEhReels(location.pathname)) return 'rota-reels';
    if (FocoRegras.caminhoEhExplorar(location.pathname)) return 'rota-explorar';
    return 'rota-outra';
  }

  function diagComporTexto(etapas) {
    let texto = 'Foco Digital ' + DIAG_VERSAO;
    for (const etapa of etapas) {
      texto += (DIAG_FINAIS.includes(etapa) ? ' → ' : ' · ') + DIAG_ROTULOS[etapa];
    }
    return texto;
  }

  // Selo no <html> (não no body), re-anexado se a página o remover.
  function garantirSelo() {
    const raiz = document.documentElement;
    if (!raiz || !diagTexto) return;
    let selo = document.getElementById(DIAG_SELO_ID);
    if (!selo) {
      selo = document.createElement('div');
      selo.id = DIAG_SELO_ID;
      selo.setAttribute('style', 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;margin:0;padding:8px 12px;background:#111;color:#fff;font:14px/1.35 sans-serif;word-break:break-word');
      raiz.appendChild(selo);
    }
    if (selo.textContent !== diagTexto) selo.textContent = diagTexto;
  }

  function diagExpirar() {
    clearInterval(diagIntervalo);
    diagApagar();
    diagSessao = null;
    diagTexto = '';
    const selo = document.getElementById(DIAG_SELO_ID);
    if (selo) selo.remove();
  }

  function diagFinalizar(codigo) {
    diagSessao.etapas.push(codigo);
    diagTexto = diagComporTexto(diagSessao.etapas);
    diagApagar();
    diagSessao = null;
    garantirSelo();
  }

  // Chamada pelo corpo (só no build de diagnóstico), logo antes de cada location.replace.
  function diagMarcar(etapa) {
    if (!diagSessao) return;
    // Na navegação pela SPA a rota já mudou antes da tentativa: registra a rota atual (Reels ou Explorar).
    // A carga direta já registrou a rota na entrada, então não é repetida aqui (tentado-carga não passa por este ramo).
    if (etapa === 'tentado-spa') {
      const rota = diagCodigoRota();
      if (rota !== 'rota-outra') diagSessao.etapas.push(rota);
    }
    diagSessao.etapas.push(etapa);
    diagTexto = diagComporTexto(diagSessao.etapas);
    diagGravar();
    setTimeout(function () {
      if (diagSessao && (FocoRegras.isBloqueadaUrl(location.href) || FocoRegras.isExplorarUrl(location.href))) diagFinalizar('nao-mudou');
    }, DIAG_PRAZO_MS);
  }

  function diagIniciar() {
    const comParametro = new URLSearchParams(location.search).get(DIAG_PARAMETRO) === '1';
    const anterior = diagLerChave();
    if (!comParametro && !anterior) return;

    const base = comParametro ? null : anterior;
    const ultima = base && base.etapas.length ? base.etapas[base.etapas.length - 1] : null;
    diagSessao = base
      ? { t: base.t, etapas: base.etapas.slice() }
      : { t: Date.now(), etapas: [] };

    const rota = diagCodigoRota();
    diagSessao.etapas.push(document.readyState === 'loading' ? 'executou-loading' : 'executou-tardia', rota);
    diagTexto = diagComporTexto(diagSessao.etapas);
    diagGravar();

    diagIntervalo = setInterval(garantirSelo, 1000);
    setTimeout(diagExpirar, Math.max(0, diagSessao.t + DIAG_VALIDADE_MS - Date.now()));
    garantirSelo();
    document.addEventListener('DOMContentLoaded', garantirSelo);

    // Carga seguinte a um redirecionamento tentado, fora de rota bloqueada: o redirecionamento funcionou.
    // Só "raiz" quando o caminho é exatamente '/' (o destino do replace); qualquer outra rota diz só "outra".
    if (ultima && ultima.indexOf('tentado-') === 0 && rota === 'rota-outra') {
      diagFinalizar(location.pathname === '/' ? 'chegou-raiz' : 'chegou-outra');
    }
  }

  diagIniciar();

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
    diagMarcar('tentado-carga'); location.replace(FEED);
    return;
  }

  let redirecionando = false;
  function irParaFeed() {
    if (redirecionando) return;
    redirecionando = true;
    diagMarcar('tentado-spa'); location.replace(FEED);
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
