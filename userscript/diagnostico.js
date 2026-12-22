// Diagnóstico opt-in: só entra no build foco-digital-diagnostico.user.js (scripts/build-userscript.js).
// Ativo só com ?foco-diag=1 na URL, ou com a chave de sessão válida (até 60 s) de uma carga anterior com o parâmetro.
// Sem isso: nenhum selo, nenhuma escrita, nenhum timer.
// A chave guarda só {v, t, etapas}, com códigos fixos: nunca caminho, busca, host, contagem ou texto da página.
// Não muda o bloqueio. O build insere diagMarcar() antes de cada location.replace do corpo.

const DIAG_VERSAO = '0.1.1-diag.3';
const DIAG_CHAVE = 'foco-digital:diag';
const DIAG_PARAMETRO = 'foco-diag';
const DIAG_VALIDADE_MS = 60000;
const DIAG_PRAZO_MS = 1500;
const DIAG_SELO_ID = 'foco-digital-diag';
const DIAG_ROTULOS = {
  'executou-loading': 'executou (loading)',
  'executou-tardia': 'executou (tardia)',
  'rota-reels': 'rota: reels',
  'rota-explorar': 'rota: explorar',
  'rota-outra': 'rota: outra',
  'tentado-carga': 'tentado(carga)',
  'tentado-spa': 'tentado(spa)',
  'chegou-raiz': 'chegou à raiz',
  'chegou-outra': 'chegou a outra rota',
  'nao-mudou': 'ainda bloqueada após 1,5 s',
};
const DIAG_FINAIS = ['chegou-raiz', 'chegou-outra', 'nao-mudou'];

let diagSessao = null;
let diagTexto = '';
let diagIntervalo = null;

function diagLerChave() {
  try {
    const dado = JSON.parse(sessionStorage.getItem(DIAG_CHAVE) || 'null');
    if (!dado || dado.v !== 1 || typeof dado.t !== 'number' || !Array.isArray(dado.etapas)) return null;
    const idade = Date.now() - dado.t;
    if (idade < 0 || idade > DIAG_VALIDADE_MS) return null;
    return {
      t: dado.t,
      etapas: dado.etapas.filter((etapa) => Object.prototype.hasOwnProperty.call(DIAG_ROTULOS, etapa)),
    };
  } catch (erro) {
    return null;
  }
}

function diagGravar() {
  try {
    sessionStorage.setItem(DIAG_CHAVE, JSON.stringify({ v: 1, t: diagSessao.t, etapas: diagSessao.etapas }));
  } catch (erro) {
    // Armazenamento bloqueado: o selo segue na página, sem continuidade entre cargas.
  }
}

function diagApagar() {
  try {
    sessionStorage.removeItem(DIAG_CHAVE);
  } catch (erro) {
    // Nada a fazer: a chave expira sozinha em 60 s.
  }
}

// Só o código da rota, nunca o caminho.
function diagCodigoRota() {
  if (FocoRegras.caminhoEhReels(location.pathname)) return 'rota-reels';
  if (FocoRegras.caminhoEhExplorar(location.pathname)) return 'rota-explorar';
  return 'rota-outra';
}

function diagComporTexto(etapas) {
  let texto = 'Foco Digital ' + DIAG_VERSAO;
  for (const etapa of etapas) {
    texto += (DIAG_FINAIS.includes(etapa) ? ' → ' : ' · ') + DIAG_ROTULOS[etapa];
  }
  return texto;
}

// Selo no <html> (não no body), re-anexado se a página o remover.
function garantirSelo() {
  const raiz = document.documentElement;
  if (!raiz || !diagTexto) return;
  let selo = document.getElementById(DIAG_SELO_ID);
  if (!selo) {
    selo = document.createElement('div');
    selo.id = DIAG_SELO_ID;
    selo.setAttribute('style', 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;margin:0;padding:8px 12px;background:#111;color:#fff;font:14px/1.35 sans-serif;word-break:break-word');
    raiz.appendChild(selo);
  }
  if (selo.textContent !== diagTexto) selo.textContent = diagTexto;
}

function diagExpirar() {
  clearInterval(diagIntervalo);
  diagApagar();
  diagSessao = null;
  diagTexto = '';
  const selo = document.getElementById(DIAG_SELO_ID);
  if (selo) selo.remove();
}

function diagFinalizar(codigo) {
  diagSessao.etapas.push(codigo);
  diagTexto = diagComporTexto(diagSessao.etapas);
  diagApagar();
  diagSessao = null;
  garantirSelo();
}

// Chamada pelo corpo (só no build de diagnóstico), logo antes de cada location.replace.
function diagMarcar(etapa) {
  if (!diagSessao) return;
  // Na navegação pela SPA a rota já mudou antes da tentativa: registra a rota atual (Reels ou Explorar).
  // A carga direta já registrou a rota na entrada, então não é repetida aqui (tentado-carga não passa por este ramo).
  if (etapa === 'tentado-spa') {
    const rota = diagCodigoRota();
    if (rota !== 'rota-outra') diagSessao.etapas.push(rota);
  }
  diagSessao.etapas.push(etapa);
  diagTexto = diagComporTexto(diagSessao.etapas);
  diagGravar();
  setTimeout(function () {
    if (diagSessao && (FocoRegras.isBloqueadaUrl(location.href) || FocoRegras.isExplorarUrl(location.href))) diagFinalizar('nao-mudou');
  }, DIAG_PRAZO_MS);
}

function diagIniciar() {
  const comParametro = new URLSearchParams(location.search).get(DIAG_PARAMETRO) === '1';
  const anterior = diagLerChave();
  if (!comParametro && !anterior) return;

  const base = comParametro ? null : anterior;
  const ultima = base && base.etapas.length ? base.etapas[base.etapas.length - 1] : null;
  diagSessao = base
    ? { t: base.t, etapas: base.etapas.slice() }
    : { t: Date.now(), etapas: [] };

  const rota = diagCodigoRota();
  diagSessao.etapas.push(document.readyState === 'loading' ? 'executou-loading' : 'executou-tardia', rota);
  diagTexto = diagComporTexto(diagSessao.etapas);
  diagGravar();

  diagIntervalo = setInterval(garantirSelo, 1000);
  setTimeout(diagExpirar, Math.max(0, diagSessao.t + DIAG_VALIDADE_MS - Date.now()));
  garantirSelo();
  document.addEventListener('DOMContentLoaded', garantirSelo);

  // Carga seguinte a um redirecionamento tentado, fora de rota bloqueada: o redirecionamento funcionou.
  // Só "raiz" quando o caminho é exatamente '/' (o destino do replace); qualquer outra rota diz só "outra".
  if (ultima && ultima.indexOf('tentado-') === 0 && rota === 'rota-outra') {
    diagFinalizar(location.pathname === '/' ? 'chegou-raiz' : 'chegou-outra');
  }
}

diagIniciar();
