// Content script isolado: limite diário de tempo e pausa nos stories do Instagram web.
// A lógica pura está em lib/limites.js (FocoLimites). Aqui ficam o armazenamento, o relógio e o aviso.
// O estado diário (data e segundos de uso) mora em chrome.storage.local, por perfil do Chrome.
// A sequência de stories e o fim da espera moram em chave própria do chrome.storage.local, compartilhada entre
// abas e entre fechamentos do story: fechar e reabrir, F5 ou outra aba não zeram a trava nem pulam a espera.
// O limite diário escolhido pelo usuário também tem chave própria; a regra de quando vale está na lógica pura.
// Não lê textos nem dados da conta, não usa rede e só olha a URL e se a aba está visível.
(() => {
  const L = globalThis.FocoLimites;
  if (!L) return;

  const EVENTO_ROTA = 'foco-digital:rota';
  const TRAVA = 'foco-digital-limites';
  const ID_AVISO = 'foco-digital-aviso';
  const ATRIBUTO_AVISO = 'data-foco-aviso';
  const URL_SAIDA = 'https://www.instagram.com/';
  const INTERVALO_MS = 1000;
  const INTERVALO_GRAVACAO_MS = 5000;
  const ESPERA_FALHA_MS = 10000;

  // Eventos que não chegam à página com o aviso aberto.
  const EVENTOS_TECLADO = ['keydown', 'keyup', 'keypress', 'beforeinput'];
  const EVENTOS_PONTEIRO = [
    'click', 'dblclick', 'auxclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup',
    'contextmenu', 'wheel', 'touchstart', 'touchmove', 'touchend',
  ];

  let estado = L.estadoNovo();
  let sequencia = L.sequenciaNova(); // stories seguidos e fim da espera (espelho do armazenamento)
  let config = L.normalizarConfig(null); // limite diário escolhido (espelho do armazenamento)
  let pendente = 0; // segundos contados nesta aba e ainda não gravados
  let ultimoRelogio = null; // Date.now() do último tique enquanto a aba esteve visível
  let proximaGravacao = 0;
  let gravando = false;
  let intervalo = null;
  let encerrado = false;
  let carregado = false;
  let ultimaUrl = location.href;

  let aviso = null;
  let botao = null; // botão "Sair" do aviso de stories
  let botaoContinuar = null;
  let rotuloEspera = null;
  let tipoAberto = null;
  let refocando = false;

  const visivel = () => document.visibilityState === 'visible';

  // Depois de a extensão ser recarregada, a aba antiga perde o acesso a chrome.*.
  function contextoValido() {
    try {
      return Boolean(chrome.runtime && chrome.runtime.id);
    } catch {
      return false;
    }
  }

  // Limite que vale hoje (um aumento agendado só conta a partir da data dele).
  const limite = () => L.limiteSegundos(config, L.dataLocal());

  // Segundos de uso contando o que esta aba ainda não gravou.
  function estadoEfetivo() {
    return { ...estado, segundos: Math.min(L.LIMITE_SEGUNDOS, estado.segundos + pendente) };
  }

  // --- Armazenamento ---

  // Leitura-modificação-escrita sob navigator.locks: duas abas nunca sobrescrevem uma à outra.
  // `alterar` recebe o estado do dia e devolve { estado, resultado }.
  async function atualizarArmazenado(alterar) {
    const tarefa = async () => {
      const lido = await chrome.storage.local.get(L.CHAVE_ARMAZENAMENTO);
      const atual = L.normalizarEstado(lido[L.CHAVE_ARMAZENAMENTO], L.dataLocal());
      const saida = alterar(atual);
      await chrome.storage.local.set({ [L.CHAVE_ARMAZENAMENTO]: saida.estado });
      return saida;
    };
    if (navigator.locks && navigator.locks.request) return navigator.locks.request(TRAVA, tarefa);
    return tarefa();
  }

  // Mesma trava, para a sequência de stories (chave própria). `alterar` recebe a sequência já normalizada
  // (com o reinício por inatividade aplicado) e devolve a nova. Só grava se mudou.
  async function atualizarSequenciaArmazenada(alterar) {
    const tarefa = async () => {
      const lido = await chrome.storage.local.get(L.CHAVE_SEQUENCIA);
      const atual = L.normalizarSequencia(lido[L.CHAVE_SEQUENCIA], Date.now());
      const nova = alterar(atual);
      if (JSON.stringify(nova) !== JSON.stringify(lido[L.CHAVE_SEQUENCIA])) {
        await chrome.storage.local.set({ [L.CHAVE_SEQUENCIA]: nova });
      }
      return { estado: nova };
    };
    if (navigator.locks && navigator.locks.request) return navigator.locks.request(TRAVA, tarefa);
    return tarefa();
  }

  // O aumento agendado chegou na data: grava a config já promovida, sob a mesma trava, relendo para não
  // sobrescrever uma escolha feita nesse meio tempo.
  async function promoverConfigArmazenada() {
    const tarefa = async () => {
      const lido = await chrome.storage.local.get(L.CHAVE_CONFIG);
      const bruto = lido[L.CHAVE_CONFIG];
      const nova = L.normalizarConfig(bruto, L.dataLocal());
      if (promoveu(bruto, nova)) await chrome.storage.local.set({ [L.CHAVE_CONFIG]: nova });
      return nova;
    };
    if (navigator.locks && navigator.locks.request) return navigator.locks.request(TRAVA, tarefa);
    return tarefa();
  }

  const promoveu = (bruto, nova) => Boolean(bruto && bruto.pendente) && nova.pendente === null
    && bruto.pendente.aPartirDe <= L.dataLocal();

  // Nunca lança: falha de armazenamento devolve null; contexto invalidado desliga o script.
  async function tentar(alterar, daSequencia = false) {
    if (!contextoValido()) {
      encerrar();
      return null;
    }
    try {
      return await (daSequencia ? atualizarSequenciaArmazenada(alterar) : atualizarArmazenado(alterar));
    } catch {
      if (!contextoValido()) encerrar();
      return null;
    }
  }

  async function lerArmazenado() {
    if (!contextoValido()) {
      encerrar();
      return;
    }
    try {
      const lido = await chrome.storage.local.get([L.CHAVE_ARMAZENAMENTO, L.CHAVE_SEQUENCIA, L.CHAVE_CONFIG]);
      estado = L.normalizarEstado(lido[L.CHAVE_ARMAZENAMENTO], L.dataLocal());
      sequencia = L.normalizarSequencia(lido[L.CHAVE_SEQUENCIA], Date.now());
      config = L.normalizarConfig(lido[L.CHAVE_CONFIG], L.dataLocal());
      if (promoveu(lido[L.CHAVE_CONFIG], config)) config = await promoverConfigArmazenada();
    } catch {
      if (!contextoValido()) encerrar();
    }
  }

  async function gravar() {
    proximaGravacao = Date.now() + INTERVALO_GRAVACAO_MS;
    if (gravando || pendente <= 0) return;
    const soma = pendente;
    pendente = 0;
    gravando = true;
    const resultado = await tentar((atual) => {
      let novo = atual;
      for (let resto = soma; resto > 0; resto -= L.TETO_TIQUE_SEGUNDOS) {
        novo = L.somarSegundos(novo, Math.min(resto, L.TETO_TIQUE_SEGUNDOS), limite());
      }
      return { estado: novo };
    });
    gravando = false;
    if (resultado) {
      estado = resultado.estado;
    } else if (!encerrado) {
      pendente += soma; // tenta de novo mais tarde, sem insistir em laço
      proximaGravacao = Date.now() + ESPERA_FALHA_MS;
    }
    reavaliar();
  }

  // --- Relógio ---

  function acumular(agora) {
    if (ultimoRelogio !== null && !L.tempoEsgotado(estadoEfetivo(), limite())) {
      const delta = (agora - ultimoRelogio) / 1000;
      // Teto por tique: suspensão do PC ou aba congelada não viram tempo de uso.
      if (Number.isFinite(delta) && delta > 0) pendente += Math.min(delta, L.TETO_TIQUE_SEGUNDOS);
    }
    ultimoRelogio = agora;
  }

  async function virouODia() {
    estado = L.estadoNovo();
    pendente = 0;
    await lerArmazenado();
    reavaliar();
    tratarRota(false);
  }

  function tique() {
    if (encerrado) return;
    try {
      if (!contextoValido()) return encerrar();
      const agora = Date.now();
      if (L.dataLocal(new Date(agora)) !== estado.data) virouODia();
      if (visivel()) acumular(agora);
      if (location.href !== ultimaUrl) tratarRota(true); // reserva dos eventos de rota
      if (pendente > 0 && (agora >= proximaGravacao || L.tempoEsgotado(estadoEfetivo(), limite()))) gravar();
      reavaliar();
    } catch {
      if (!contextoValido()) encerrar();
    }
  }

  function iniciarRelogio() {
    if (encerrado || intervalo !== null || !visivel()) return;
    ultimoRelogio = Date.now();
    intervalo = setInterval(tique, INTERVALO_MS);
  }

  function pararRelogio() {
    if (intervalo !== null) clearInterval(intervalo);
    intervalo = null;
    ultimoRelogio = null;
  }

  function aoMudarVisibilidade() {
    if (encerrado) return;
    if (visivel()) {
      iniciarRelogio();
      tratarRota(false);
    } else {
      if (intervalo !== null) acumular(Date.now());
      pararRelogio();
      gravar(); // salva ao ocultar a aba
    }
  }

  // --- Rotas e stories ---

  // A sequência vale desde o começo, mesmo antes de lerArmazenado terminar, para nenhum story aberto nesse
  // intervalo escapar: o espelho em memória avança na hora (o aviso não demora) e o armazenamento, que é
  // compartilhado entre abas, confirma depois. Se o armazenamento falhar, vale o espelho. `abrindo` é false só
  // quando o usuário voltou para uma aba que já estava na rota (não liberou a espera abrindo um story).
  function tratarRota(abrindo = true) {
    ultimaUrl = location.href;
    if (encerrado) return;
    if (visivel() && L.chaveStory(location.href) !== null) {
      const url = location.href;
      sequencia = L.avancarSequencia(sequencia, url, Date.now(), abrindo);
      confirmarSequencia(url, abrindo);
    }
    if (carregado) reavaliar();
  }

  async function confirmarSequencia(url, abrindo) {
    const resultado = await tentar((atual) => L.avancarSequencia(atual, url, Date.now(), abrindo), true);
    if (resultado && !encerrado) {
      sequencia = resultado.estado;
      if (carregado) reavaliar();
    }
  }

  async function continuarStories() {
    const nova = L.liberarStories(sequencia, Date.now());
    if (nova === sequencia) return; // ainda dentro da espera
    sequencia = nova;
    reavaliar();
    const resultado = await tentar((atual) => L.liberarStories(atual, Date.now()), true);
    if (resultado && !encerrado) {
      sequencia = resultado.estado;
      reavaliar();
    }
  }

  // --- Aviso ---

  function criarAviso(tipo) {
    const texto = tipo === 'tempo'
      ? ['Seu tempo de Instagram de hoje acabou', 'O Instagram volta a abrir amanhã.']
      : [`Você já viu ${L.STORIES_SEGUIDOS} stories seguidos`, 'Tem certeza que quer continuar?'];

    const raiz = document.createElement('div');
    raiz.id = ID_AVISO;
    raiz.className = 'foco-digital-aviso';
    raiz.setAttribute('role', 'alertdialog');
    raiz.setAttribute('aria-modal', 'true');
    raiz.setAttribute('aria-labelledby', `${ID_AVISO}-titulo`);
    raiz.setAttribute('aria-describedby', `${ID_AVISO}-texto`);
    raiz.tabIndex = -1;

    const caixa = document.createElement('div');
    caixa.className = 'foco-digital-aviso__caixa';
    const titulo = document.createElement('h2');
    titulo.id = `${ID_AVISO}-titulo`;
    titulo.className = 'foco-digital-aviso__titulo';
    titulo.textContent = texto[0];
    const descricao = document.createElement('p');
    descricao.id = `${ID_AVISO}-texto`;
    descricao.className = 'foco-digital-aviso__texto';
    descricao.textContent = texto[1];
    caixa.append(titulo, descricao);

    botao = null;
    botaoContinuar = null;
    rotuloEspera = null;
    if (tipo === 'stories') {
      rotuloEspera = document.createElement('p');
      rotuloEspera.className = 'foco-digital-aviso__espera';
      rotuloEspera.setAttribute('role', 'timer');

      const botoes = document.createElement('div');
      botoes.className = 'foco-digital-aviso__botoes';
      botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'foco-digital-aviso__botao';
      botao.textContent = 'Sair';
      botao.addEventListener('click', (evento) => {
        evento.stopPropagation();
        location.assign(URL_SAIDA);
      });
      botaoContinuar = document.createElement('button');
      botaoContinuar.type = 'button';
      botaoContinuar.className = 'foco-digital-aviso__botao foco-digital-aviso__botao--secundario';
      botaoContinuar.textContent = 'Continuar';
      botaoContinuar.disabled = true;
      botaoContinuar.addEventListener('click', (evento) => {
        evento.stopPropagation();
        continuarStories();
      });
      botoes.append(botao, botaoContinuar);
      caixa.append(rotuloEspera, botoes);
      atualizarEspera();
    }
    raiz.append(caixa);

    // Eventos de dentro do aviso não sobem para a página.
    for (const nome of [...EVENTOS_PONTEIRO, 'focusin']) {
      raiz.addEventListener(nome, (evento) => evento.stopPropagation());
    }
    return raiz;
  }

  // Contagem regressiva visível; o "Continuar" só habilita quando ela chega a zero.
  function atualizarEspera() {
    if (!rotuloEspera || !botaoContinuar) return;
    const restante = L.esperaRestante(sequencia, Date.now());
    const texto = restante > 0 ? `Aguarde ${restante} s para continuar` : 'Você já pode continuar';
    if (rotuloEspera.textContent !== texto) rotuloEspera.textContent = texto;
    const habilitar = restante === 0;
    if (botaoContinuar.disabled === habilitar) botaoContinuar.disabled = !habilitar;
  }

  function focarAviso() {
    if (!aviso || refocando) return;
    refocando = true;
    try {
      (botao || aviso).focus({ preventScroll: true });
    } finally {
      refocando = false;
    }
  }

  // Tab e Shift+Tab giram só entre os botões habilitados do aviso (o "Continuar" entra quando libera).
  function girarFoco(inverso) {
    const alvos = [botao, botaoContinuar].filter((b) => b && !b.disabled);
    if (alvos.length < 2) return focarAviso();
    const i = alvos.indexOf(document.activeElement);
    const proximo = alvos[(i + (inverso ? alvos.length - 1 : 1) + (i < 0 ? 1 : 0)) % alvos.length];
    refocando = true;
    try {
      proximo.focus({ preventScroll: true });
    } finally {
      refocando = false;
    }
  }

  function pausarMidia() {
    document.querySelectorAll('video, audio').forEach((midia) => {
      if (!midia.paused) midia.pause();
    });
  }

  // Tudo que chega à janela com o aviso aberto: o que vem de fora do aviso morre aqui.
  function barrar(evento) {
    if (!aviso) return;
    const dentro = aviso.contains(evento.target);
    if (EVENTOS_TECLADO.includes(evento.type)) {
      evento.stopImmediatePropagation();
      if (evento.key === 'Tab') {
        evento.preventDefault();
        if (evento.type === 'keydown') girarFoco(evento.shiftKey); // foco preso: só os botões do aviso são focáveis
      } else if (!(dentro && (evento.key === 'Enter' || evento.key === ' '))) {
        evento.preventDefault();
      }
      return;
    }
    if (evento.type === 'wheel' || evento.type === 'touchmove') evento.preventDefault();
    if (!dentro) {
      evento.preventDefault();
      evento.stopImmediatePropagation();
    }
  }

  function aoFocar(evento) {
    if (aviso && !aviso.contains(evento.target)) focarAviso();
  }

  function aoComecarMidia(evento) {
    if (aviso && evento.target instanceof HTMLMediaElement) evento.target.pause();
  }

  function ligarBarreiras() {
    for (const nome of [...EVENTOS_TECLADO, ...EVENTOS_PONTEIRO]) {
      window.addEventListener(nome, barrar, { capture: true, passive: false });
    }
    window.addEventListener('focusin', aoFocar, true);
    window.addEventListener('play', aoComecarMidia, true);
    window.addEventListener('playing', aoComecarMidia, true);
  }

  function desligarBarreiras() {
    for (const nome of [...EVENTOS_TECLADO, ...EVENTOS_PONTEIRO]) {
      window.removeEventListener(nome, barrar, { capture: true });
    }
    window.removeEventListener('focusin', aoFocar, true);
    window.removeEventListener('play', aoComecarMidia, true);
    window.removeEventListener('playing', aoComecarMidia, true);
  }

  function abrirAviso(tipo) {
    const raiz = document.documentElement;
    if (!raiz) return;
    if (!aviso || tipo !== tipoAberto) {
      const jaAberto = aviso !== null;
      if (jaAberto) aviso.remove();
      aviso = criarAviso(tipo);
      tipoAberto = tipo;
      if (!jaAberto) ligarBarreiras();
    }
    // Se a página removeu o aviso, ele volta.
    if (!aviso.isConnected) raiz.append(aviso);
    if (raiz.getAttribute(ATRIBUTO_AVISO) !== tipo) raiz.setAttribute(ATRIBUTO_AVISO, tipo);
    pausarMidia();
    if (!aviso.contains(document.activeElement)) focarAviso();
  }

  function fecharAviso() {
    if (!aviso) return;
    desligarBarreiras();
    aviso.remove();
    aviso = null;
    botao = null;
    botaoContinuar = null;
    rotuloEspera = null;
    tipoAberto = null;
    document.documentElement.removeAttribute(ATRIBUTO_AVISO);
  }

  function reavaliar() {
    if (encerrado) return;
    const tipo = L.bloqueioDaRota(estadoEfetivo(), location.href, sequencia, limite());
    if (tipo) abrirAviso(tipo);
    else fecharAviso();
    atualizarEspera();
  }

  // Aviso fora da árvore do React, mas a página ainda pode mexer em <html>: o observador o recoloca.
  function vigiarAviso() {
    new MutationObserver(() => {
      if (aviso && !aviso.isConnected && !encerrado) reavaliar();
    }).observe(document.documentElement, { childList: true });
  }

  // --- Ciclo de vida ---

  function encerrar() {
    if (encerrado) return;
    encerrado = true;
    pararRelogio();
    fecharAviso(); // sem a extensão não há como saber o estado: libera em vez de prender o usuário
  }

  function aoMudarArmazenamento(mudancas, area) {
    if (encerrado || area !== 'local') return;
    if (mudancas[L.CHAVE_ARMAZENAMENTO]) {
      estado = L.normalizarEstado(mudancas[L.CHAVE_ARMAZENAMENTO].newValue, L.dataLocal());
    }
    if (mudancas[L.CHAVE_SEQUENCIA]) {
      sequencia = L.normalizarSequencia(mudancas[L.CHAVE_SEQUENCIA].newValue, Date.now());
    }
    if (mudancas[L.CHAVE_CONFIG]) {
      config = L.normalizarConfig(mudancas[L.CHAVE_CONFIG].newValue, L.dataLocal());
    }
    reavaliar();
  }

  async function iniciar() {
    const aoMudarRota = () => tratarRota(true);
    window.addEventListener(EVENTO_ROTA, aoMudarRota);
    window.addEventListener('popstate', aoMudarRota);
    document.addEventListener('visibilitychange', aoMudarVisibilidade);
    window.addEventListener('pagehide', () => {
      if (intervalo !== null) acumular(Date.now());
      gravar();
    });
    try {
      chrome.storage.onChanged.addListener(aoMudarArmazenamento);
    } catch {
      return encerrar();
    }
    if (document.documentElement) vigiarAviso();
    await lerArmazenado();
    carregado = true;
    tratarRota(true);
    iniciarRelogio();
  }

  iniciar().catch(() => encerrar());
})();
