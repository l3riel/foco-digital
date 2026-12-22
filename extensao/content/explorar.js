// Content script isolado: libera a página do Explorar (/explore/), onde fica a pesquisa, sem a grade de posts.
// Só marca o html com data-foco-explorar nessa rota; o explorar.css esconde a grade e o carregador dela
// (carregador oculto = a página para de pedir mais posts). A caixa de pesquisa e os resultados ficam à mostra.
// Não insere nós no DOM do React, não lê texto nem dados da conta e não usa style inline.
(() => {
  const EVENTO_ROTA = 'foco-digital:rota';
  const ATR_EXPLORAR = 'data-foco-explorar';

  function reavaliar() {
    document.documentElement.toggleAttribute(ATR_EXPLORAR, FocoRegras.isExplorarUrl(location.href));
  }

  window.addEventListener(EVENTO_ROTA, reavaliar);
  window.addEventListener('popstate', reavaliar);
  window.addEventListener('pageshow', reavaliar);
  reavaliar();
})();
