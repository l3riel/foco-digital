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
