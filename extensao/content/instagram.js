// Content script isolado: trata Reels na navegação interna da SPA e esconde só os links para eles.
// O Explorar abre (é onde fica a pesquisa): a grade dele é escondida pelo explorar.css.
// A rota direta (carregamento inicial) é tratada pelo DNR em rules/reels.json.
(() => {
  const EVENTO_ROTA = 'foco-digital:rota';
  const ATRIBUTO_ESCONDIDO = 'data-foco-escondido';
  let ultimaUrl = location.href;

  function tratarRota() {
    ultimaUrl = location.href;
    if (FocoRegras.isBloqueadaUrl(location.href)) {
      location.replace(FocoRegras.DESTINO_FEED);
    }
  }

  function ehStories(href) {
    try {
      return new URL(href, location.href).pathname.startsWith('/stories/');
    } catch {
      return false;
    }
  }

  // Esconde só o próprio link quando o destino é Reels.
  function deveEsconder(link) {
    const href = link.getAttribute('href');
    return Boolean(href) && !ehStories(href) && FocoRegras.isBloqueadaUrl(href);
  }

  // Reavalia um link: esconde se o destino está bloqueado, e reexibe se ele voltou a ser permitido
  // (o Instagram reaproveita o mesmo elemento e troca o href). Mudar o estilo não dispara o observer de href.
  function atualizarLink(link) {
    if (deveEsconder(link)) {
      link.style.setProperty('display', 'none', 'important');
      link.setAttribute(ATRIBUTO_ESCONDIDO, '1');
    } else if (link.hasAttribute(ATRIBUTO_ESCONDIDO)) {
      link.style.removeProperty('display');
      link.removeAttribute(ATRIBUTO_ESCONDIDO);
    }
  }

  function atualizarLinksEm(no) {
    if (no.nodeType !== Node.ELEMENT_NODE) return;
    if (no.matches('a[href]')) atualizarLink(no);
    no.querySelectorAll('a[href]').forEach(atualizarLink);
  }

  // Reserva: se o patch do mundo MAIN não rodar, a mudança de URL ainda é pega aqui.
  function observarMudancaDeUrl() {
    new MutationObserver(() => {
      if (location.href !== ultimaUrl) tratarRota();
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  function observarLinks() {
    new MutationObserver((mutacoes) => {
      for (const mutacao of mutacoes) {
        mutacao.addedNodes.forEach(atualizarLinksEm);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  // Troca de href em link já existente (elemento reaproveitado pela SPA).
  function observarHrefs() {
    new MutationObserver((mutacoes) => {
      for (const mutacao of mutacoes) {
        if (mutacao.target.nodeType === Node.ELEMENT_NODE && mutacao.target.matches('a[href]')) {
          atualizarLink(mutacao.target);
        }
      }
    }).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['href'],
      subtree: true,
    });
  }

  window.addEventListener(EVENTO_ROTA, tratarRota);
  window.addEventListener('popstate', tratarRota);
  observarMudancaDeUrl();
  observarLinks();
  observarHrefs();
  tratarRota();
  document.addEventListener('DOMContentLoaded', () => atualizarLinksEm(document.documentElement));
})();
