// Roda no mundo MAIN para ver pushState/replaceState da própria página.
// O content script isolado não enxerga essas chamadas, então avisa por evento.
(() => {
  const EVENTO_ROTA = 'foco-digital:rota';

  function avisarRota(original) {
    return function (...args) {
      const resultado = Reflect.apply(original, this, args);
      window.dispatchEvent(new Event(EVENTO_ROTA));
      return resultado;
    };
  }

  history.pushState = avisarRota(history.pushState);
  history.replaceState = avisarRota(history.replaceState);
})();
