// Content script isolado do YouTube: tira os Shorts na navegação interna da SPA.
// A rota direta (carregamento inicial) é tratada pelo DNR em rules/youtube.json, e os blocos
// de Shorts somem por youtube.css. Aqui só se olha o endereço; o conteúdo da página não é lido.
(() => {
  const EVENTO_ROTA = 'foco-digital:rota';
  // Eventos da própria SPA do YouTube ao trocar de tela.
  const EVENTOS_YOUTUBE = ['yt-navigate-start', 'yt-navigate-finish'];
  let ultimaUrl = location.href;

  function tratarRota() {
    ultimaUrl = location.href;
    if (FocoYoutube.isShortsUrl(location.href)) {
      location.replace(new URL('/', location.href).href);
    }
  }

  // Clique num Short que tenha escapado do CSS: barra antes de a SPA trocar de tela.
  function barrarClique(evento) {
    const link = evento.target instanceof Element ? evento.target.closest('a[href]') : null;
    if (!link || !FocoYoutube.isShortsUrl(link.href)) return;
    evento.preventDefault();
    evento.stopImmediatePropagation();
  }

  // Reserva: se o patch do mundo MAIN e os eventos do YouTube falharem, a mudança de URL ainda é pega aqui.
  function observarMudancaDeUrl() {
    new MutationObserver(() => {
      if (location.href !== ultimaUrl) tratarRota();
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  window.addEventListener(EVENTO_ROTA, tratarRota);
  window.addEventListener('popstate', tratarRota);
  for (const evento of EVENTOS_YOUTUBE) document.addEventListener(evento, tratarRota);
  document.addEventListener('click', barrarClique, true);
  observarMudancaDeUrl();
  tratarRota();
})();
