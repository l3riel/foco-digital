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
// A engrenagem (dentro do mesmo nó) abre o painel do limite diário: a regra fica no FocoLimites (diminuir
// vale na hora, aumentar só amanhã) e a escolha é gravada sob a mesma trava do limites.js.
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
  const TRAVA = 'foco-digital-limites'; // a mesma do limites.js
  const ID_PAINEL = `${ID}-painel`;
  // Sem a lógica de limite configurável no FocoLimites, o cronômetro fica só com o limite fixo, sem engrenagem.
  const CONFIGURAVEL = typeof L.escolherLimite === 'function';
  const SVG = 'http://www.w3.org/2000/svg';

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
  let configBruta; // CHAVE_CONFIG como está no armazenamento (normalizada a cada uso: o dia pode virar)
  let engrenagem = null;
  let painel = null;
  let opcoes = [];
  let mensagem = null;
  let amanha = null;
  let textoLimite = null;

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

  const configHoje = () => L.normalizarConfig(configBruta, L.dataLocal());
  const limiteHoje = () => (CONFIGURAVEL ? L.limiteSegundos(configHoje(), L.dataLocal()) : L.LIMITE_SEGUNDOS);

  // --- Painel do limite diário ---

  function criarBotao(classe) {
    const botao = criar('button', classe);
    botao.type = 'button';
    return botao;
  }

  function criarIcone() {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    const circulo = document.createElementNS(SVG, 'circle');
    circulo.setAttribute('cx', '12');
    circulo.setAttribute('cy', '12');
    circulo.setAttribute('r', '3');
    const dentes = document.createElementNS(SVG, 'path');
    dentes.setAttribute('d', 'M10.3 3h3.4l.5 2.4 1.6.9 2.3-.8 1.7 2.9-1.8 1.7v1.8l1.8 1.7-1.7 2.9-2.3-.8-1.6.9-.5 2.4h-3.4l-.5-2.4-1.6-.9-2.3.8-1.7-2.9 1.8-1.7v-1.8L4.2 8.4l1.7-2.9 2.3.8 1.6-.9z');
    svg.append(dentes, circulo);
    return svg;
  }

  function criarPainel() {
    engrenagem = criarBotao('engrenagem');
    engrenagem.setAttribute('aria-label', 'Ajustar limite diário');
    engrenagem.setAttribute('aria-haspopup', 'dialog');
    engrenagem.setAttribute('aria-expanded', 'false');
    engrenagem.setAttribute('aria-controls', ID_PAINEL);
    engrenagem.appendChild(criarIcone());
    engrenagem.addEventListener('click', () => (painel.hidden ? abrirPainel() : fecharPainel()));

    painel = criar('div', 'painel');
    painel.id = ID_PAINEL;
    painel.hidden = true;
    painel.setAttribute('role', 'dialog');
    painel.setAttribute('aria-label', 'Limite diário');
    const titulo = criar('p', 'titulo');
    titulo.textContent = 'Limite diário';
    const grupo = criar('div', 'opcoes');
    grupo.setAttribute('role', 'radiogroup');
    grupo.setAttribute('aria-label', 'Minutos por dia');
    opcoes = L.OPCOES_LIMITE_MINUTOS.map((minutos) => {
      const opcao = criarBotao('opcao');
      opcao.setAttribute('role', 'radio');
      opcao.setAttribute('data-foco-minutos', String(minutos));
      const valor = criar('span', 'valor');
      valor.textContent = `${minutos} min`;
      const quando = criar('span', 'quando');
      quando.textContent = 'amanhã';
      opcao.append(valor, quando);
      opcao.addEventListener('click', () => escolher(minutos));
      grupo.appendChild(opcao);
      return opcao;
    });
    grupo.addEventListener('keydown', navegarOpcoes);
    mensagem = criar('p', 'mensagem');
    mensagem.setAttribute('role', 'status');
    amanha = criar('p', 'amanha');
    painel.append(titulo, grupo, mensagem, amanha);
    raiz.append(engrenagem, painel);
  }

  // Atributos e textos só mudam quando o valor muda, para o leitor de tela não repetir o aviso a cada tique.
  function escrever(no, texto) {
    if (no.textContent !== texto) no.textContent = texto;
  }

  function desenharPainel() {
    if (!painel) return;
    const atual = limiteHoje() / 60;
    const pendente = configHoje().pendente;
    for (const opcao of opcoes) {
      const minutos = Number(opcao.getAttribute('data-foco-minutos'));
      opcao.setAttribute('aria-checked', String(minutos === atual));
      opcao.toggleAttribute('data-foco-amanha', minutos > atual);
      opcao.toggleAttribute('data-foco-pendente', Boolean(pendente) && pendente.minutos === minutos);
      // Só uma opção entra na ordem do Tab (a atual); as setas andam entre elas sem escolher.
      if (!opcao.contains(document.activeElement) && !painel.contains(document.activeElement)) {
        opcao.tabIndex = minutos === atual ? 0 : -1;
      }
    }
    escrever(amanha, pendente ? `Amanhã: ${pendente.minutos} min` : '');
  }

  function focarOpcao(opcao) {
    for (const outra of opcoes) outra.tabIndex = outra === opcao ? 0 : -1;
    opcao.focus({ preventScroll: true });
  }

  function navegarOpcoes(evento) {
    const passo = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[evento.key];
    const i = opcoes.indexOf(document.activeElement);
    if (!passo || i < 0) return;
    evento.preventDefault();
    evento.stopPropagation();
    focarOpcao(opcoes[(i + passo + opcoes.length) % opcoes.length]);
  }

  function abrirPainel() {
    escrever(mensagem, '');
    painel.hidden = false;
    engrenagem.setAttribute('aria-expanded', 'true');
    desenharPainel();
    focarOpcao(opcoes.find((o) => o.getAttribute('aria-checked') === 'true') || opcoes[0]);
  }

  function fecharPainel(devolverFoco = true) {
    if (!painel || painel.hidden) return;
    painel.hidden = true;
    engrenagem.setAttribute('aria-expanded', 'false');
    if (devolverFoco) engrenagem.focus({ preventScroll: true });
  }

  const painelAberto = () => Boolean(painel && !painel.hidden);
  const daEngrenagem = (no) => painel.contains(no) || engrenagem.contains(no);

  // Clique fora fecha; o foco só volta à engrenagem se o clique não o levou a outro lugar (ex.: a pesquisa).
  function aoClicarFora(evento) {
    if (!painelAberto() || daEngrenagem(evento.target)) return;
    const foco = document.activeElement;
    fecharPainel(!foco || foco === document.body || foco === document.documentElement || raiz.contains(foco));
  }

  function aoFocarFora(evento) {
    if (painelAberto() && !daEngrenagem(evento.target)) fecharPainel(false);
  }

  function aoTeclar(evento) {
    if (!painelAberto() || evento.key !== 'Escape') return;
    evento.preventDefault();
    evento.stopPropagation();
    fecharPainel();
  }

  async function escolher(minutos) {
    if (!contextoValido()) return encerrar();
    let efeito = 'invalido';
    try {
      await navigator.locks.request(TRAVA, async () => {
        const guardado = await chrome.storage.local.get(L.CHAVE_CONFIG);
        const dia = L.dataLocal();
        const escolha = L.escolherLimite(L.normalizarConfig(guardado[L.CHAVE_CONFIG], dia), minutos, dia);
        if (escolha.efeito !== 'invalido') await chrome.storage.local.set({ [L.CHAVE_CONFIG]: escolha.config });
        configBruta = escolha.config;
        efeito = escolha.efeito;
      });
    } catch {
      if (!contextoValido()) return encerrar();
    }
    if (!raiz) return;
    desenhar();
    const hoje = limiteHoje() / 60;
    let texto = `Limite de hoje: ${hoje} min.`;
    if (efeito === 'amanha') texto = `${minutos} min passa a valer amanhã. Hoje continua ${hoje} min.`;
    if (efeito === 'invalido') texto = 'Não foi possível salvar o limite.';
    escrever(mensagem, texto);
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
    textoLimite = criar('p', 'limite');
    textoLimite.textContent = `de ${L.formatarRelogio(limiteHoje())}`;
    raiz.append(rotulo, visor, textoLimite);
    if (CONFIGURAVEL) criarPainel();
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
    engrenagem = null;
    painel = null;
    opcoes = [];
    mensagem = null;
    amanha = null;
    textoLimite = null;
  }

  // Valor gravado mais o que passou desde então com a aba visível. Não volta para trás dentro do dia:
  // só recua se o gravado ficar bem abaixo do exibido (virada do dia ou estado zerado). Diferença pequena
  // anda um segundo por tique (sem saltar 2 s de uma vez quando a gravação chega); grande, salta direto.
  function calcular(tiqueou) {
    const adiantado = visivel() ? Math.min(Math.floor((Date.now() - salvoEm) / 1000), MAX_ADIANTADO) : 0;
    const limite = limiteHoje();
    const estimado = Math.min(limite, salvo + Math.max(0, adiantado));
    if (!raiz || !raiz.hasAttribute('data-foco-visivel') || salvo + MAX_ADIANTADO < exibido || estimado - exibido > MAX_ADIANTADO) {
      exibido = estimado;
    } else if (estimado > exibido && tiqueou) {
      exibido += 1;
    }
    exibido = Math.min(exibido, limite); // limite reduzido na hora
  }

  // Sem style inline: cada dígito recebe data-foco-digito e o CSS acende os segmentos.
  function desenhar(tiqueou = false) {
    if (!raiz) return;
    calcular(tiqueou);
    const relogio = L.formatarRelogio(exibido).replace(':', '');
    const ultimos = relogio.slice(-4);
    digitos.forEach((digito, i) => digito.setAttribute('data-foco-digito', ultimos[i]));
    raiz.setAttribute('aria-label', `Instagram hoje: ${L.formatarDuracao(exibido)} de ${L.formatarDuracao(limiteHoje())}`);
    escrever(textoLimite, `de ${L.formatarRelogio(limiteHoje())}`);
    raiz.toggleAttribute('data-foco-esgotado', exibido >= limiteHoje());
    desenharPainel();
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
      const chaves = CONFIGURAVEL ? [L.CHAVE_ARMAZENAMENTO, L.CHAVE_CONFIG] : [L.CHAVE_ARMAZENAMENTO];
      const lido = await chrome.storage.local.get(chaves);
      if (CONFIGURAVEL) configBruta = lido[L.CHAVE_CONFIG];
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
      if (encerrado || area !== 'local') return;
      if (CONFIGURAVEL && mudancas[L.CHAVE_CONFIG]) {
        configBruta = mudancas[L.CHAVE_CONFIG].newValue;
        desenhar();
      }
      if (mudancas[L.CHAVE_ARMAZENAMENTO]) aplicar(mudancas[L.CHAVE_ARMAZENAMENTO].newValue);
    });
  } catch {
    return;
  }
  window.addEventListener(EVENTO_ROTA, reavaliar);
  window.addEventListener('popstate', reavaliar);
  window.addEventListener('pageshow', reavaliar);
  document.addEventListener('visibilitychange', aoMudarVisibilidade);
  window.addEventListener('click', aoClicarFora, true);
  window.addEventListener('focusin', aoFocarFora, true);
  window.addEventListener('keydown', aoTeclar, true);
  reavaliar();
})();
