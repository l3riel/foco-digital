'use strict';

// Lógica pura dos limites diários (stories e tempo), sem DOM nem APIs de extensão.
// Roda no Node (testes) e como content script (copiado para extensao/lib/ por scripts/sincronizar-regras.js).

// Os dois limites ficam só aqui: o aviso, o content script e os testes leem estas constantes.
const LIMITE_STORIES = 5;
const LIMITE_SEGUNDOS = 30 * 60;
// Um tique nunca soma mais que isto: se o PC suspender, a diferença de relógio no retorno não vira tempo de uso.
const TETO_TIQUE_SEGUNDOS = 5;
const CHAVE_ARMAZENAMENTO = 'focoLimites';

// Nomes próprios: regras.js e limites.js são scripts clássicos no mesmo mundo isolado e dividem o escopo global.
const HOSTS_LIMITES = ['instagram.com', 'www.instagram.com'];

function doisDigitos(n) {
  return String(n).padStart(2, '0');
}

// Data local (não UTC) no formato AAAA-MM-DD: o dia vira à meia-noite do relógio do usuário.
function dataLocal(data = new Date()) {
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;
}

// Só o necessário: o dia, os segundos usados, as chaves dos stories vistos e se o 6º já foi barrado.
function estadoNovo(dia = dataLocal()) {
  return { data: dia, segundos: 0, stories: [], storiesBloqueado: false };
}

function estadoValido(estado, dia) {
  return (
    estado !== null &&
    typeof estado === 'object' &&
    estado.data === dia &&
    typeof estado.segundos === 'number' &&
    Number.isFinite(estado.segundos) &&
    estado.segundos >= 0 &&
    Array.isArray(estado.stories) &&
    estado.stories.length <= LIMITE_STORIES &&
    estado.stories.every((chave) => typeof chave === 'string' && chave !== '') &&
    new Set(estado.stories).size === estado.stories.length &&
    typeof estado.storiesBloqueado === 'boolean'
  );
}

// Estado do dia `dia`: o guardado, se for deste dia e íntegro; senão, um estado novo (virada de data ou corrompido).
function normalizarEstado(bruto, dia = dataLocal()) {
  if (!estadoValido(bruto, dia)) return estadoNovo(dia);
  return {
    data: bruto.data,
    segundos: Math.min(bruto.segundos, LIMITE_SEGUNDOS),
    stories: [...bruto.stories],
    storiesBloqueado: bruto.storiesBloqueado,
  };
}

function caminhoParaLimites(url) {
  let destino;
  try {
    destino = new URL(String(url), 'https://www.instagram.com/');
  } catch {
    return null;
  }
  return HOSTS_LIMITES.includes(destino.hostname.toLowerCase()) ? destino.pathname : null;
}

// Qualquer rota de stories: /stories/, /stories/usuario/, /stories/usuario/ID/, /stories/highlights/ID/.
function ehRotaStories(url) {
  const caminho = caminhoParaLimites(url);
  return caminho !== null && /^\/stories(\/|$)/i.test(caminho);
}

// Chave de um story pela URL; null fora de stories (e em /stories/ sem usuário).
// O primeiro story aberto de um usuário não tem ID na URL ("usuario"); os seguintes têm ("usuario/ID").
// Destaques entram como "highlights/ID". O ID não é minúsculo-normalizado; o usuário é.
function chaveStory(url) {
  const caminho = caminhoParaLimites(url);
  if (caminho === null) return null;
  const partes = caminho.split('/').filter(Boolean);
  if (partes.length < 2 || partes[0].toLowerCase() !== 'stories') return null;
  const dono = partes[1].toLowerCase();
  return partes[2] ? `${dono}/${partes[2]}` : dono;
}

// Registra a visualização. Devolve { estado, permitido }.
// Repetido não conta de novo; o 6º diferente não entra e marca o dia como bloqueado para stories.
function registrarStory(estado, chave) {
  if (estado.storiesBloqueado) return { estado, permitido: false };
  if (estado.stories.includes(chave)) return { estado, permitido: true };
  if (estado.stories.length >= LIMITE_STORIES) {
    return { estado: { ...estado, storiesBloqueado: true }, permitido: false };
  }
  return { estado: { ...estado, stories: [...estado.stories, chave] }, permitido: true };
}

// Soma segundos de uso, com teto por tique e sem passar do limite. Valor inválido ou negativo não soma.
function somarSegundos(estado, delta) {
  const valido = Number.isFinite(delta) && delta > 0 ? Math.min(delta, TETO_TIQUE_SEGUNDOS) : 0;
  return { ...estado, segundos: Math.min(LIMITE_SEGUNDOS, estado.segundos + valido) };
}

function tempoEsgotado(estado) {
  return estado.segundos >= LIMITE_SEGUNDOS;
}

function storiesBloqueado(estado) {
  return estado.storiesBloqueado === true;
}

// Qual aviso cobre esta rota agora: 'tempo' (qualquer rota), 'stories' (só /stories/) ou null.
function bloqueioDaRota(estado, url) {
  if (tempoEsgotado(estado)) return 'tempo';
  if (storiesBloqueado(estado) && ehRotaStories(url)) return 'stories';
  return null;
}

const API_LIMITES = {
  LIMITE_STORIES,
  LIMITE_SEGUNDOS,
  TETO_TIQUE_SEGUNDOS,
  CHAVE_ARMAZENAMENTO,
  dataLocal,
  estadoNovo,
  normalizarEstado,
  ehRotaStories,
  chaveStory,
  registrarStory,
  somarSegundos,
  tempoEsgotado,
  storiesBloqueado,
  bloqueioDaRota,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = API_LIMITES;
} else {
  globalThis.FocoLimites = API_LIMITES;
}
