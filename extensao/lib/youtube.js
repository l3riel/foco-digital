'use strict';

// Lógica pura do YouTube, sem acesso ao DOM nem a APIs de extensão.
// Roda no Node (testes) e como content script (copiado para extensao/lib/ por scripts/sincronizar-regras.js).
// Fica separada de regras.js porque só carrega nas páginas do YouTube.

const HOSTS_YOUTUBE = ['youtube.com', 'www.youtube.com', 'm.youtube.com'];
const BASE_YOUTUBE = 'https://www.youtube.com/';
const DESTINO_YOUTUBE = BASE_YOUTUBE;

// Aceita /shorts, /shorts/ e /shorts/ID (sem diferenciar maiúsculas).
// "/shortsqualquer" e "/@canal/shorts" (aba do canal) não são o player de Shorts.
function caminhoEhShorts(caminho) {
  return /^\/shorts(\/|$)/i.test(caminho);
}

// Devolve o caminho se a URL for do youtube.com (absoluta ou relativa); senão, null.
function caminhoDoYoutube(url) {
  let destino;
  try {
    destino = new URL(String(url), BASE_YOUTUBE);
  } catch {
    return null;
  }
  if (!HOSTS_YOUTUBE.includes(destino.hostname.toLowerCase())) {
    return null;
  }
  return destino.pathname;
}

function isShortsUrl(url) {
  const caminho = caminhoDoYoutube(url);
  return caminho !== null && caminhoEhShorts(caminho);
}

const API_YOUTUBE = {
  isShortsUrl,
  caminhoEhShorts,
  DESTINO_YOUTUBE,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = API_YOUTUBE;
} else {
  globalThis.FocoYoutube = API_YOUTUBE;
}
