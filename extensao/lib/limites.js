'use strict';

// Lógica pura dos limites (tempo diário e pausa nos stories), sem DOM nem APIs de extensão.
// Roda no Node (testes) e como content script (copiado para extensao/lib/ por scripts/sincronizar-regras.js).

// Os limites ficam só aqui: o aviso, o content script e os testes leem estas constantes.
// O limite diário é configurável, mas nunca passa de LIMITE_SEGUNDOS (o máximo).
const LIMITE_SEGUNDOS = 30 * 60;
const OPCOES_LIMITE_MINUTOS = [5, 10, 15, 20, 30];
const LIMITE_PADRAO_MINUTOS = 30;
// Config: { minutos, pendente: null | { minutos, aPartirDe: 'AAAA-MM-DD' } }. Diminuir vale na hora; aumentar
// fica pendente até o dia seguinte, para não dar para destravar o dia de hoje.
const CHAVE_CONFIG = 'focoConfig';
// Pausa nos stories: ao tentar abrir o próximo depois de STORIES_SEGUIDOS diferentes em sequência,
// o aviso segura o usuário por ESPERA_STORIES_SEGUNDOS antes de liberar o "Continuar".
const STORIES_SEGUIDOS = 5;
const ESPERA_STORIES_SEGUNDOS = 40;
// A sequência de stories é compartilhada entre abas e entre fechamentos (chrome.storage.local, chave própria):
// fechar e reabrir o story, ou abrir outra aba, não zera a trava. Ela só zera depois de
// REINICIO_SEQUENCIA_MINUTOS sem abrir nenhum story.
const REINICIO_SEQUENCIA_MINUTOS = 10;
const CHAVE_SEQUENCIA = 'focoStoriesSequencia';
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

// Só o necessário: o dia e os segundos usados. Não há mais limite diário de stories.
function estadoNovo(dia = dataLocal()) {
  return { data: dia, segundos: 0 };
}

function estadoValido(estado, dia) {
  return (
    estado !== null &&
    typeof estado === 'object' &&
    estado.data === dia &&
    typeof estado.segundos === 'number' &&
    Number.isFinite(estado.segundos) &&
    estado.segundos >= 0
  );
}

// Estado do dia `dia`: o guardado, se for deste dia e íntegro; senão, um estado novo (virada de data ou corrompido).
// Estado antigo, gravado quando ainda havia limite de stories (campos `stories` e `storiesBloqueado`), migra
// sem perder os segundos: os campos extras são descartados.
function normalizarEstado(bruto, dia = dataLocal()) {
  if (!estadoValido(bruto, dia)) return estadoNovo(dia);
  return { data: bruto.data, segundos: Math.min(bruto.segundos, LIMITE_SEGUNDOS) };
}

// --- Configuração do limite diário ---

function diaSeguinte(dia) {
  const [ano, mes, numero] = dia.split('-').map(Number);
  // Meio-dia: o horário de verão não empurra a data; o Date resolve a virada de mês e de ano.
  return dataLocal(new Date(ano, mes - 1, numero + 1, 12));
}

// Config válida para o dia `dia`: valores fora das opções caem no padrão (ou descartam o pendente), e o aumento
// pendente cuja data chegou passa a valer.
function normalizarConfig(bruto, dia = dataLocal()) {
  const origem = bruto !== null && typeof bruto === 'object' ? bruto : {};
  const minutos = OPCOES_LIMITE_MINUTOS.includes(origem.minutos) ? origem.minutos : LIMITE_PADRAO_MINUTOS;
  const agendado = origem.pendente;
  if (
    !agendado ||
    !OPCOES_LIMITE_MINUTOS.includes(agendado.minutos) ||
    typeof agendado.aPartirDe !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(agendado.aPartirDe)
  ) {
    return { minutos, pendente: null };
  }
  if (agendado.aPartirDe <= dia) return { minutos: agendado.minutos, pendente: null };
  return { minutos, pendente: { minutos: agendado.minutos, aPartirDe: agendado.aPartirDe } };
}

// Limite que vale em `dia`, em segundos.
function limiteSegundos(config, dia = dataLocal()) {
  return normalizarConfig(config, dia).minutos * 60;
}

// Aplica a escolha do usuário. Escolher o valor atual ou um menor cancela o aumento pendente.
function escolherLimite(config, minutos, dia = dataLocal()) {
  const atual = normalizarConfig(config, dia);
  if (!OPCOES_LIMITE_MINUTOS.includes(minutos)) return { config: atual, efeito: 'invalido' };
  if (minutos > atual.minutos) {
    const pendente = { minutos, aPartirDe: diaSeguinte(dia) };
    return { config: { minutos: atual.minutos, pendente }, efeito: 'amanha' };
  }
  return { config: { minutos, pendente: null }, efeito: minutos < atual.minutos ? 'agora' : 'igual' };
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

// --- Sequência de stories (compartilhada entre abas, fora do estado diário) ---
// { vistos: chaves diferentes vistas em sequência, fimEspera: instante (ms) em que o "Continuar" libera
//   ou null sem aviso, pendente: o story que disparou o aviso, isenta: o story liberado, que não conta no próximo lote,
//   ultimoVisto: instante (ms) do último story aberto, para o reinício por inatividade }.

function sequenciaNova() {
  return { vistos: [], fimEspera: null, pendente: null, isenta: null, ultimoVisto: null };
}

const chaveOuNula = (v) => (typeof v === 'string' && v !== '' ? v : null);

// Passaram REINICIO_SEQUENCIA_MINUTOS desde o último story aberto? Sem registro de quando foi, também vale.
function sequenciaExpirou(seq, agora = Date.now()) {
  if (seq.ultimoVisto === null) return seq.vistos.length > 0 || seq.fimEspera !== null;
  return agora - seq.ultimoVisto > REINICIO_SEQUENCIA_MINUTOS * 60 * 1000;
}

// Sequência guardada, se íntegra e ainda dentro da janela de reinício; senão, uma nova. `agora` (ms) limita o
// fim da espera a ESPERA_STORIES_SEGUNDOS à frente e o último story a agora: relógio mexido para trás não alonga
// nem a espera nem a janela.
function normalizarSequencia(bruto, agora = Date.now()) {
  if (bruto === null || typeof bruto !== 'object' || !Array.isArray(bruto.vistos)) return sequenciaNova();
  const vistos = [...new Set(bruto.vistos.filter((c) => chaveOuNula(c) !== null))].slice(0, STORIES_SEGUIDOS);
  let fimEspera = null;
  if (typeof bruto.fimEspera === 'number' && Number.isFinite(bruto.fimEspera)) {
    fimEspera = Math.min(bruto.fimEspera, agora + ESPERA_STORIES_SEGUNDOS * 1000);
  }
  let ultimoVisto = null;
  if (typeof bruto.ultimoVisto === 'number' && Number.isFinite(bruto.ultimoVisto)) {
    ultimoVisto = Math.min(bruto.ultimoVisto, agora);
  }
  const seq = { vistos, fimEspera, pendente: chaveOuNula(bruto.pendente), isenta: chaveOuNula(bruto.isenta), ultimoVisto };
  return sequenciaExpirou(seq, agora) ? sequenciaNova() : seq;
}

// Registra o story aberto. Repetido ou isento não conta; com aviso aberto nada muda.
// Ao tentar o (STORIES_SEGUIDOS + 1)º diferente, abre a espera.
function registrarStory(seq, chave, agora = Date.now()) {
  if (seq.fimEspera !== null || chave === seq.isenta || seq.vistos.includes(chave)) return seq;
  if (seq.vistos.length >= STORIES_SEGUIDOS) {
    return { ...seq, fimEspera: agora + ESPERA_STORIES_SEGUNDOS * 1000, pendente: chave, ultimoVisto: agora };
  }
  return { ...seq, vistos: [...seq.vistos, chave], ultimoVisto: agora };
}

// Segundos inteiros que faltam para liberar o "Continuar"; 0 quando já liberou ou não há espera.
function esperaRestante(seq, agora = Date.now()) {
  if (seq.fimEspera === null) return 0;
  return Math.max(0, Math.ceil((seq.fimEspera - agora) / 1000));
}

function storiesEmEspera(seq) {
  return seq.fimEspera !== null;
}

// Aplica a rota atual à sequência. Sair de /stories/ não zera nada (o Instagram real volta para "/" ao fechar
// o story): só o tempo parado zera, depois de REINICIO_SEQUENCIA_MINUTOS. /stories/ sem usuário não muda nada.
// `abrindo` é true quando o usuário acabou de abrir o story (navegação ou carga da página): se a espera já
// terminou enquanto ele estava fora, abrir libera direto, como o "Continuar", e o story aberto é o 1º do novo
// lote. Com false (só voltou para a aba que já mostrava o aviso), a liberação continua sendo o botão.
function avancarSequencia(seq, url, agora = Date.now(), abrindo = true) {
  const chave = chaveStory(url);
  if (chave === null) return seq;
  const base = sequenciaExpirou(seq, agora) ? sequenciaNova() : seq;
  if (abrindo && storiesEmEspera(base) && esperaRestante(base, agora) === 0) {
    return { vistos: [chave], fimEspera: null, pendente: null, isenta: null, ultimoVisto: agora };
  }
  const nova = registrarStory(base, chave, agora);
  return nova.ultimoVisto === agora ? nova : { ...nova, ultimoVisto: agora };
}

// "Continuar": só vale depois da espera. O story liberado é o primeiro do novo lote, então o próximo aviso
// vem de novo depois de STORIES_SEGUIDOS (o liberado e mais quatro).
function liberarStories(seq, agora = Date.now()) {
  if (seq.fimEspera === null || esperaRestante(seq, agora) > 0) return seq;
  return { vistos: seq.pendente === null ? [] : [seq.pendente], fimEspera: null, pendente: null, isenta: null, ultimoVisto: agora };
}

// Soma segundos de uso, com teto por tique e sem passar do limite. Valor inválido ou negativo não soma.
// Quem já passou de um limite reduzido hoje mantém o que usou: a soma nunca diminui os segundos.
function somarSegundos(estado, delta, limite = LIMITE_SEGUNDOS) {
  const valido = Number.isFinite(delta) && delta > 0 ? Math.min(delta, TETO_TIQUE_SEGUNDOS) : 0;
  return { ...estado, segundos: Math.max(estado.segundos, Math.min(limite, estado.segundos + valido)) };
}

function tempoEsgotado(estado, limite = LIMITE_SEGUNDOS) {
  return estado.segundos >= limite;
}

// Qual aviso cobre esta rota agora: 'tempo' (qualquer rota, tem prioridade), 'stories' (só /stories/) ou null.
function bloqueioDaRota(estado, url, seq = sequenciaNova(), limite = LIMITE_SEGUNDOS) {
  if (tempoEsgotado(estado, limite)) return 'tempo';
  if (storiesEmEspera(seq) && ehRotaStories(url)) return 'stories';
  return null;
}

// Duração legível: "5 s", "12 min 05 s", "30 min". Valor inválido ou negativo vira 0.
function formatarDuracao(segundos) {
  const total = Number.isFinite(segundos) && segundos > 0 ? Math.floor(segundos) : 0;
  const minutos = Math.floor(total / 60);
  const resto = total % 60;
  if (minutos === 0) return `${resto} s`;
  if (resto === 0) return `${minutos} min`;
  return `${minutos} min ${doisDigitos(resto)} s`;
}

// Relógio "MM:SS" (minutos com dois dígitos ou mais) para o cronômetro de sete segmentos.
function formatarRelogio(segundos) {
  const total = Number.isFinite(segundos) && segundos > 0 ? Math.floor(segundos) : 0;
  return `${doisDigitos(Math.floor(total / 60))}:${doisDigitos(total % 60)}`;
}

const API_LIMITES = {
  LIMITE_SEGUNDOS,
  OPCOES_LIMITE_MINUTOS,
  LIMITE_PADRAO_MINUTOS,
  CHAVE_CONFIG,
  normalizarConfig,
  limiteSegundos,
  escolherLimite,
  STORIES_SEGUIDOS,
  ESPERA_STORIES_SEGUNDOS,
  REINICIO_SEQUENCIA_MINUTOS,
  CHAVE_SEQUENCIA,
  TETO_TIQUE_SEGUNDOS,
  CHAVE_ARMAZENAMENTO,
  dataLocal,
  estadoNovo,
  normalizarEstado,
  ehRotaStories,
  chaveStory,
  sequenciaNova,
  sequenciaExpirou,
  normalizarSequencia,
  registrarStory,
  avancarSequencia,
  esperaRestante,
  storiesEmEspera,
  liberarStories,
  somarSegundos,
  tempoEsgotado,
  bloqueioDaRota,
  formatarDuracao,
  formatarRelogio,
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = API_LIMITES;
} else {
  globalThis.FocoLimites = API_LIMITES;
}
