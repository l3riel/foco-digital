// Content script isolado: cronômetro de uso do Instagram no lugar do feed bloqueado (rota "/") e da grade
// do Explorar (/explore/, abaixo da caixa de pesquisa; o cronometro.css o esconde enquanto a pesquisa está em uso).
// FocoLimites vem do lib/limites.js carregado pela entrada do limites.js (mesmo mundo isolado, que vem antes
// no manifest): carregá-lo de novo aqui repetiria os `const` globais e derrubaria o script.
// Lê o estado diário que o limites.js grava em chrome.storage.local (campo `segundos`) e mostra o tempo
// de hoje como um relógio "MM:SS" de sete segmentos. O limites.js só grava a cada 5 s; entre uma gravação e
// outra o cronômetro avança sozinho, segundo a segundo, enquanto a aba está visível (até MAX_ADIANTADO).
// Só aparece (com um esmaecer curto) depois da primeira leitura e de o status "Feed bloqueado" existir, para
// não surgir no centro da tela e pular para baixo do status nem mostrar 00:00 antes do valor real. Sem status
// em ESPERA_STATUS_MS, aparece no lugar de reserva. Fora de "/" e de /explore/ o cronômetro some. Monta o próprio nó em document.documentElement (fora da árvore do React),
// sem style inline, sem rede e sem ler texto nem dados da conta.
(() => {
  const L = globalThis.FocoLimites;
  if (!L) return;

  const EVENTO_ROTA = 'foco-digital:rota';
  const ID = 'foco-digital-cronometro';
  const INTERVALO_MS = 1000;
  // Quanto o cronômetro pode andar além do último valor gravado: um pouco mais que o intervalo de gravação.
  const MAX_ADIANTADO = 6;
  const SEGMENTOS = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const ESPERA_STATUS_MS = 3000;
  // O que o cronômetro espera para aparecer: o status do feed ou, no Explorar, a caixa de pesquisa.
  const SELETOR_STATUS = '[data-foco-fluxo="status"], html[data-foco-explorar] main input';

  let raiz = null;
  let digitos = [];
  let salvo = 0; // segundos gravados pelo limites.js
  let salvoEm = Date.now(); // quando o valor gravado mudou (ou a aba voltou a ficar visível)
  let exibido = 0;
  let intervalo = null;
  let encerrado = false;
  let lido = false; // a primeira leitura do armazenamento já chegou
  let montadoEm = 0;
  let observador = null;
  let rota = ''; // rota em que o cronômetro foi montado

  // Depois de a extensão ser recarregada, a aba antiga perde o acesso a chrome.*.
  function contextoValido() {
    try {
      return Boolean(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  // Início ou Explorar (mesma regra do lib/regras.js, que não carrega neste content script).
  const emInicio = () => location.pathname === '/' || /^\/explore\/?$/i.test(location.pathname);
  const visivel = () => document.visibilityState === 'visible';

  function criar(tag, classe) {
    const no = document.createElement(tag);
    no.className = `foco-digital-cronometro__${classe}`;
    return no;
  }

  function criarDigito() {
    const digito = criar('span', 'digito');
    for (const letra of SEGMENTOS) {
      digito.appendChild(criar('i', `seg foco-digital-cronometro__seg--${letra}`));
    }
    return digito;
  }

  function montar() {
    if (raiz && raiz.isConnected) return;
    raiz = document.createElement('div');
    raiz.id = ID;
    raiz.setAttribute('role', 'timer');
    const rotulo = criar('p', 'rotulo');
    rotulo.textContent = 'Instagram hoje';
    const visor = criar('div', 'visor');
    visor.setAttribute('aria-hidden', 'true');
    digitos = [criarDigito(), criarDigito(), criarDigito(), criarDigito()];
    visor.append(digitos[0], digitos[1], criar('span', 'dois-pontos'), digitos[2], digitos[3]);
    const limite = criar('p', 'limite');
    limite.textContent = `de ${L.formatarRelogio(L.LIMITE_SEGUNDOS)}`;
    raiz.append(rotulo, visor, limite);
    document.documentElement.appendChild(raiz);
    montadoEm = Date.now();
    rota = location.pathname;
    vigiarStatus();
  }

  // O status nasce quando o feed.js marca a lista: observa só esse atributo, até o cronômetro aparecer.
  function vigiarStatus() {
    if (observador) return;
    observador = new MutationObserver(revelar);
    observador.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-foco-fluxo', 'data-foco-explorar'] });
  }

  function pararDeVigiar() {
    if (observador) observador.disconnect();
    observador = null;
  }

  function revelar() {
    if (!raiz || raiz.hasAttribute('data-foco-visivel') || !lido) return;
    if (!document.querySelector(SELETOR_STATUS) && Date.now() - montadoEm < ESPERA_STATUS_MS) return;
    pararDeVigiar();
    raiz.setAttribute('data-foco-visivel', '');
  }

  function desmontar() {
    pararDeVigiar();
    if (raiz) raiz.remove();
    raiz = null;
    digitos = [];
  }

  // Valor gravado mais o que passou desde então com a aba visível. Não volta para trás dentro do dia:
  // só recua se o gravado ficar bem abaixo do exibido (virada do dia ou estado zerado). Diferença pequena
  // anda um segundo por tique (sem saltar 2 s de uma vez quando a gravação chega); grande, salta direto.
  function calcular(tiqueou) {
    const adiantado = visivel() ? Math.min(Math.floor((Date.now() - salvoEm) / 1000), MAX_ADIANTADO) : 0;
    const estimado = Math.min(L.LIMITE_SEGUNDOS, salvo + Math.max(0, adiantado));
    if (!raiz || !raiz.hasAttribute('data-foco-visivel') || salvo + MAX_ADIANTADO < exibido || estimado - exibido > MAX_ADIANTADO) {
      exibido = estimado;
    } else if (estimado > exibido && tiqueou) {
      exibido += 1;
    }
  }

  // Sem style inline: cada dígito recebe data-foco-digito e o CSS acende os segmentos.
  function desenhar(tiqueou = false) {
    if (!raiz) return;
    calcular(tiqueou);
    const relogio = L.formatarRelogio(exibido).replace(':', '');
    const ultimos = relogio.slice(-4);
    digitos.forEach((digito, i) => digito.setAttribute('data-foco-digito', ultimos[i]));
    raiz.setAttribute('aria-label', `Instagram hoje: ${L.formatarDuracao(exibido)} de ${L.formatarDuracao(L.LIMITE_SEGUNDOS)}`);
    raiz.toggleAttribute('data-foco-esgotado', exibido >= L.LIMITE_SEGUNDOS);
    revelar();
  }

  function aplicar(bruto) {
    const novo = L.normalizarEstado(bruto, L.dataLocal()).segundos;
    if (novo !== salvo) {
      salvo = novo;
      salvoEm = Date.now();
    }
    lido = true;
    desenhar();
  }

  async function ler() {
    if (!contextoValido()) return encerrar();
    try {
      const lido = await chrome.storage.local.get(L.CHAVE_ARMAZENAMENTO);
      aplicar(lido[L.CHAVE_ARMAZENAMENTO]);
    } catch {
      if (!contextoValido()) return encerrar();
      lido = true; // sem leitura, mostra o que tiver em vez de ficar invisível
      revelar();
    }
  }

  function encerrar() {
    encerrado = true;
    if (intervalo !== null) clearInterval(intervalo);
    intervalo = null;
    desmontar();
  }

  // O tique redesenha (o segundo avança) e relê o armazenamento: cobre a virada do dia e qualquer mudança
  // que o onChanged não tenha avisado.
  function tique() {
    if (encerrado) return;
    if (!emInicio()) return reavaliar();
    desenhar(true);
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
    // Troca entre início e Explorar: remonta, para esperar a âncora da nova página em vez de pular até ela.
    if (raiz && rota !== location.pathname) desmontar();
    // O corpo ainda pode não existir em document_start: documentElement já basta.
    montar();
    desenhar();
    if (intervalo === null) {
      ler();
      intervalo = setInterval(tique, INTERVALO_MS);
    }
  }

  // Aba escondida não conta tempo: ao voltar, o adiantamento recomeça do zero a partir do valor gravado.
  function aoMudarVisibilidade() {
    if (encerrado) return;
    if (visivel()) salvoEm = Date.now();
    desenhar();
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
  document.addEventListener('visibilitychange', aoMudarVisibilidade);
  reavaliar();
})();
