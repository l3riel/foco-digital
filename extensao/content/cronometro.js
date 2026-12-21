// Content script isolado: cronômetro de uso do Instagram no lugar do feed bloqueado (rota "/").
// FocoLimites vem do lib/limites.js carregado pela entrada do limites.js (mesmo mundo isolado, que vem antes
// no manifest): carregá-lo de novo aqui repetiria os `const` globais e derrubaria o script.
// Lê só o estado diário que o limites.js grava em chrome.storage.local (campo `segundos`) e mostra
// "Instagram hoje: 12 min 05 s de 30 min" com uma barra de progresso. Fora de "/" o cronômetro some.
// Monta o próprio nó em document.documentElement (fora da árvore do React), sem style inline,
// sem rede e sem ler texto nem dados da conta.
(() => {
  const L = globalThis.FocoLimites;
  if (!L) return;

  const EVENTO_ROTA = 'foco-digital:rota';
  const ID = 'foco-digital-cronometro';
  const INTERVALO_MS = 1000;

  let raiz = null;
  let texto = null;
  let barra = null;
  let segundos = 0;
  let intervalo = null;
  let encerrado = false;

  // Depois de a extensão ser recarregada, a aba antiga perde o acesso a chrome.*.
  function contextoValido() {
    try {
      return Boolean(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  const emInicio = () => location.pathname === '/';

  function montar() {
    if (raiz && raiz.isConnected) return;
    raiz = document.createElement('div');
    raiz.id = ID;
    raiz.setAttribute('role', 'status');
    texto = document.createElement('p');
    texto.className = 'foco-digital-cronometro__texto';
    const trilho = document.createElement('div');
    trilho.className = 'foco-digital-cronometro__trilho';
    barra = document.createElement('div');
    barra.className = 'foco-digital-cronometro__barra';
    trilho.appendChild(barra);
    raiz.append(texto, trilho);
    document.documentElement.appendChild(raiz);
  }

  function desmontar() {
    if (raiz) raiz.remove();
    raiz = null;
    texto = null;
    barra = null;
  }

  // Sem style inline: a largura da barra vai num atributo de 0 a 100 (de 5 em 5), que o CSS traduz.
  function desenhar() {
    if (!raiz) return;
    const usado = Math.min(segundos, L.LIMITE_SEGUNDOS);
    const passo = Math.round(((usado / L.LIMITE_SEGUNDOS) * 100) / 5) * 5;
    const novoTexto = `Instagram hoje: ${L.formatarDuracao(usado)} de ${L.formatarDuracao(L.LIMITE_SEGUNDOS)}`;
    if (texto.textContent !== novoTexto) texto.textContent = novoTexto;
    barra.setAttribute('data-foco-progresso', String(passo));
  }

  function aplicar(bruto) {
    segundos = L.normalizarEstado(bruto, L.dataLocal()).segundos;
    desenhar();
  }

  async function ler() {
    if (!contextoValido()) return encerrar();
    try {
      const lido = await chrome.storage.local.get(L.CHAVE_ARMAZENAMENTO);
      aplicar(lido[L.CHAVE_ARMAZENAMENTO]);
    } catch {
      if (!contextoValido()) encerrar();
    }
  }

  function encerrar() {
    encerrado = true;
    if (intervalo !== null) clearInterval(intervalo);
    intervalo = null;
    desmontar();
  }

  // O tique relê o armazenamento: cobre a virada do dia e qualquer mudança que o onChanged não tenha avisado.
  function tique() {
    if (encerrado) return;
    if (!emInicio()) return reavaliar();
    ler();
  }

  function reavaliar() {
    if (encerrado) return;
    if (!emInicio()) {
      desmontar();
      if (intervalo !== null) clearInterval(intervalo);
      intervalo = null;
      return;
    }
    // O corpo ainda pode não existir em document_start: documentElement já basta.
    montar();
    desenhar();
    if (intervalo === null) {
      ler();
      intervalo = setInterval(tique, INTERVALO_MS);
    }
  }

  try {
    chrome.storage.onChanged.addListener((mudancas, area) => {
      if (encerrado || area !== 'local' || !mudancas[L.CHAVE_ARMAZENAMENTO]) return;
      aplicar(mudancas[L.CHAVE_ARMAZENAMENTO].newValue);
    });
  } catch {
    return;
  }
  window.addEventListener(EVENTO_ROTA, reavaliar);
  window.addEventListener('popstate', reavaliar);
  window.addEventListener('pageshow', reavaliar);
  reavaliar();
})();
