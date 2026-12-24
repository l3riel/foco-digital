'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../../src/limites.js');

const DIA = '2026-12-20';

test('constantes: 30 minutos por dia e pausa de 40 s a cada 5 stories seguidos', () => {
  assert.equal(L.LIMITE_SEGUNDOS, 1800);
  assert.equal(L.STORIES_SEGUIDOS, 5);
  assert.equal(L.ESPERA_STORIES_SEGUNDOS, 40);
  assert.equal(L.LIMITE_STORIES, undefined, 'não existe mais limite diário de stories');
});

test('dataLocal usa o relógio local, não UTC', () => {
  assert.equal(L.dataLocal(new Date(2026, 11, 20, 23, 59, 59)), '2026-12-20');
  assert.equal(L.dataLocal(new Date(2026, 0, 5, 0, 0, 0)), '2026-01-05');
});

test('chaveStory: primeira URL sem ID, URL com ID, destaques e fora de stories', () => {
  assert.equal(L.chaveStory('/stories/usuario/'), 'usuario');
  assert.equal(L.chaveStory('/stories/usuario'), 'usuario');
  assert.equal(L.chaveStory('/stories/usuario/123/'), 'usuario/123');
  assert.equal(L.chaveStory('https://www.instagram.com/stories/Usuario/123/?x=1'), 'usuario/123');
  assert.equal(L.chaveStory('/stories/highlights/17890/'), 'highlights/17890');
  for (const fora of ['/', '/stories/', '/stories', '/direct/inbox/', '/usuario/', '/explore/', 'https://exemplo.com/stories/a/1/']) {
    assert.equal(L.chaveStory(fora), null, fora);
  }
});

test('ehRotaStories cobre /stories/ e subrotas, e nada mais', () => {
  for (const url of ['/stories/', '/stories', '/stories/a/', '/stories/a/1/', '/stories/highlights/1/']) {
    assert.equal(L.ehRotaStories(url), true, url);
  }
  for (const url of ['/', '/storiesx/', '/usuario/stories/', '/direct/inbox/', 'https://exemplo.com/stories/']) {
    assert.equal(L.ehRotaStories(url), false, url);
  }
});

test('estadoNovo guarda só o dia e os segundos', () => {
  assert.deepEqual(L.estadoNovo(DIA), { data: DIA, segundos: 0 });
});

test('normalizarEstado mantém o estado íntegro do mesmo dia', () => {
  const guardado = { data: DIA, segundos: 12.5 };
  assert.deepEqual(L.normalizarEstado(guardado, DIA), guardado);
});

test('normalizarEstado migra o estado antigo (com stories) sem perder os segundos', () => {
  const antigo = { data: DIA, segundos: 321, stories: ['a', 'b/1'], storiesBloqueado: true };
  assert.deepEqual(L.normalizarEstado(antigo, DIA), { data: DIA, segundos: 321 });
  const lixo = { data: DIA, segundos: 7, stories: 'qualquer coisa', storiesBloqueado: 'sim' };
  assert.deepEqual(L.normalizarEstado(lixo, DIA), { data: DIA, segundos: 7 });
});

test('normalizarEstado vira estado novo na virada de data', () => {
  const ontem = { data: '2026-12-19', segundos: 30, stories: ['a'], storiesBloqueado: true };
  assert.deepEqual(L.normalizarEstado(ontem, DIA), L.estadoNovo(DIA));
});

test('normalizarEstado vira estado novo com estado inválido ou corrompido', () => {
  const base = { data: DIA, segundos: 1 };
  const invalidos = [
    undefined, null, 'texto', 7, [], {},
    { ...base, segundos: -1 },
    { ...base, segundos: NaN },
    { ...base, segundos: Infinity },
    { ...base, segundos: '10' },
    { ...base, data: 20261220 },
  ];
  for (const invalido of invalidos) {
    assert.deepEqual(L.normalizarEstado(invalido, DIA), L.estadoNovo(DIA), JSON.stringify(invalido));
  }
});

test('normalizarEstado não deixa os segundos passarem do limite', () => {
  const estado = L.normalizarEstado({ data: DIA, segundos: L.LIMITE_SEGUNDOS + 999 }, DIA);
  assert.equal(estado.segundos, L.LIMITE_SEGUNDOS);
});

const T0 = 1_000_000;
const MS = L.ESPERA_STORIES_SEGUNDOS * 1000;

// Abre os stories `chaves` em sequência a partir de uma sequência nova.
const verTodos = (chaves, agora = T0) => chaves.reduce((seq, chave) => L.registrarStory(seq, chave, agora), L.sequenciaNova());

test('sequência: 5 diferentes passam sem aviso e o 6º abre a espera de 40 s', () => {
  const cinco = verTodos(['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(cinco.vistos, ['a', 'b', 'c', 'd', 'e']);
  assert.equal(L.storiesEmEspera(cinco), false);
  const sexto = L.registrarStory(cinco, 'f', T0);
  assert.equal(L.storiesEmEspera(sexto), true);
  assert.equal(sexto.fimEspera, T0 + MS);
  assert.equal(sexto.pendente, 'f');
  assert.deepEqual(sexto.vistos, ['a', 'b', 'c', 'd', 'e'], 'o 6º ainda não entrou na contagem');
});

test('sequência: repetido não conta, nem com 5 já vistos', () => {
  let seq = L.sequenciaNova();
  for (const chave of ['a', 'a', 'b', 'a', 'b']) seq = L.registrarStory(seq, chave, T0);
  assert.deepEqual(seq.vistos, ['a', 'b']);
  for (const chave of ['c', 'd', 'e']) seq = L.registrarStory(seq, chave, T0);
  const repetido = L.registrarStory(seq, 'b', T0);
  assert.equal(L.storiesEmEspera(repetido), false);
});

test('sequência: com o aviso aberto nada muda até o "Continuar"', () => {
  const espera = L.registrarStory(verTodos(['a', 'b', 'c', 'd', 'e']), 'f', T0);
  assert.equal(L.registrarStory(espera, 'g', T0 + 5000), espera);
  assert.equal(L.registrarStory(espera, 'a', T0 + 5000), espera);
});

test('esperaRestante conta de 40 a 0 e arredonda para cima', () => {
  const espera = L.registrarStory(verTodos(['a', 'b', 'c', 'd', 'e']), 'f', T0);
  assert.equal(L.esperaRestante(espera, T0), 40);
  assert.equal(L.esperaRestante(espera, T0 + 500), 40);
  assert.equal(L.esperaRestante(espera, T0 + 1000), 39);
  assert.equal(L.esperaRestante(espera, T0 + MS - 1), 1);
  assert.equal(L.esperaRestante(espera, T0 + MS), 0);
  assert.equal(L.esperaRestante(espera, T0 + MS * 9), 0);
  assert.equal(L.esperaRestante(L.sequenciaNova(), T0), 0);
});

test('liberarStories: antes dos 40 s não libera; depois o liberado abre o novo lote de 5', () => {
  const espera = L.registrarStory(verTodos(['a', 'b', 'c', 'd', 'e']), 'f', T0);
  assert.equal(L.liberarStories(espera, T0 + MS - 1000), espera);
  const livre = L.liberarStories(espera, T0 + MS);
  assert.equal(L.storiesEmEspera(livre), false);
  assert.deepEqual(livre.vistos, ['f']);
  assert.equal(L.registrarStory(livre, 'f', T0 + MS), livre, 'o 6º, já liberado, não conta de novo');
  // o liberado e mais 4 completam o lote; o seguinte abre outro aviso
  let seq = livre;
  for (const chave of ['g', 'h', 'i', 'j']) seq = L.registrarStory(seq, chave, T0 + MS);
  assert.equal(L.storiesEmEspera(seq), false);
  assert.equal(L.storiesEmEspera(L.registrarStory(seq, 'k', T0 + MS)), true);
  const nova = L.sequenciaNova();
  assert.equal(L.liberarStories(nova, T0), nova, 'sem aviso, não há o que liberar');
});

test('avancarSequencia: sair das rotas de stories NÃO zera; /stories/ sem usuário não muda nada', () => {
  let seq = L.avancarSequencia(L.sequenciaNova(), '/stories/a/1/', T0);
  seq = L.avancarSequencia(seq, '/stories/b/2/', T0);
  assert.deepEqual(seq.vistos, ['a/1', 'b/2']);
  assert.equal(L.avancarSequencia(seq, '/stories/', T0), seq);
  assert.equal(L.avancarSequencia(seq, '/direct/inbox/', T0 + 1000), seq);
  assert.equal(L.avancarSequencia(seq, '/', T0 + 1000), seq);
  // fechar e reabrir (volta para "/" no meio) segue contando até o aviso
  seq = L.avancarSequencia(seq, '/', T0 + 1000);
  seq = L.avancarSequencia(seq, '/stories/c/3/', T0 + 2000);
  seq = L.avancarSequencia(seq, '/stories/d/4/', T0 + 2500);
  seq = L.avancarSequencia(seq, '/', T0 + 3000);
  seq = L.avancarSequencia(seq, '/stories/e/5/', T0 + 3500);
  assert.equal(L.storiesEmEspera(seq), false);
  seq = L.avancarSequencia(seq, '/stories/f/6/', T0 + 4000);
  assert.equal(L.storiesEmEspera(seq), true);
});

test('avancarSequencia: a espera aberta sobrevive a sair e reabrir, com o tempo restante', () => {
  let seq = L.sequenciaNova();
  for (const rota of ['/stories/a/1/', '/stories/b/2/', '/stories/c/3/', '/stories/d/4/', '/stories/e/5/', '/stories/f/6/']) seq = L.avancarSequencia(seq, rota, T0);
  assert.equal(L.storiesEmEspera(seq), true);
  assert.equal(L.avancarSequencia(seq, '/', T0 + 5000), seq);
  const volta = L.avancarSequencia(seq, '/stories/g/7/', T0 + 12_000);
  assert.equal(volta.fimEspera, T0 + MS, 'o fim da espera não reinicia');
  assert.equal(volta.pendente, 'f/6');
  assert.equal(L.esperaRestante(volta, T0 + 12_000), 28);
  assert.deepEqual(volta.vistos, ['a/1', 'b/2', 'c/3', 'd/4', 'e/5']);
});

test('avancarSequencia: espera que terminou fora libera direto e o story aberto é o 1º do novo lote', () => {
  let seq = L.sequenciaNova();
  for (const rota of ['/stories/a/1/', '/stories/b/2/', '/stories/c/3/', '/stories/d/4/', '/stories/e/5/', '/stories/f/6/']) seq = L.avancarSequencia(seq, rota, T0);
  seq = L.avancarSequencia(seq, '/stories/x/9/', T0 + MS + 1000);
  assert.equal(L.storiesEmEspera(seq), false);
  assert.deepEqual(seq.vistos, ['x/9']);
  for (const chave of ['v', 'w', 'y', 'z']) seq = L.registrarStory(seq, chave, T0 + MS + 2000);
  assert.equal(L.storiesEmEspera(seq), false);
  assert.equal(L.storiesEmEspera(L.registrarStory(seq, 'u', T0 + MS + 2000)), true);
});

test('avancarSequencia: voltar para a aba que já mostrava o aviso (abrindo=false) não libera sozinho', () => {
  let seq = L.sequenciaNova();
  for (const rota of ['/stories/a/1/', '/stories/b/2/', '/stories/c/3/', '/stories/d/4/', '/stories/e/5/', '/stories/f/6/']) seq = L.avancarSequencia(seq, rota, T0);
  const volta = L.avancarSequencia(seq, '/stories/f/6/', T0 + MS + 1000, false);
  assert.equal(L.storiesEmEspera(volta), true);
  assert.equal(L.esperaRestante(volta, T0 + MS + 1000), 0);
});

test('REINICIO_SEQUENCIA_MINUTOS é 10 e a sequência zera depois disso sem abrir story', () => {
  assert.equal(L.REINICIO_SEQUENCIA_MINUTOS, 10);
  const janela = L.REINICIO_SEQUENCIA_MINUTOS * 60 * 1000;
  let seq = L.sequenciaNova();
  for (const rota of ['/stories/a/1/', '/stories/b/2/', '/stories/c/3/', '/stories/d/4/', '/stories/e/5/']) seq = L.avancarSequencia(seq, rota, T0);
  assert.equal(L.sequenciaExpirou(seq, T0 + janela), false, 'exatamente 10 min ainda vale');
  assert.equal(L.sequenciaExpirou(seq, T0 + janela + 1), true);
  // dentro da janela: o 6º abre o aviso
  assert.equal(L.storiesEmEspera(L.avancarSequencia(seq, '/stories/f/6/', T0 + janela)), true);
  // fora da janela: recomeça, o story aberto é o 1º
  const nova = L.avancarSequencia(seq, '/stories/f/6/', T0 + janela + 1);
  assert.equal(L.storiesEmEspera(nova), false);
  assert.deepEqual(nova.vistos, ['f/6']);
  // abrir um story renova a janela
  let seq2 = L.avancarSequencia(seq, '/stories/f/6/', T0 + janela - 1);
  assert.equal(L.sequenciaExpirou(seq2, T0 + janela - 1 + janela), false);
});

test('normalizarSequencia zera a sequência parada há mais de 10 min e limita o último story a agora', () => {
  const janela = L.REINICIO_SEQUENCIA_MINUTOS * 60 * 1000;
  const seq = verTodos(['a', 'b', 'c', 'd', 'e']);
  const guardada = JSON.parse(JSON.stringify(seq));
  assert.deepEqual(L.normalizarSequencia(guardada, T0 + janela), seq);
  assert.deepEqual(L.normalizarSequencia(guardada, T0 + janela + 1), L.sequenciaNova());
  const futuro = L.normalizarSequencia({ ...guardada, ultimoVisto: T0 + 99 * janela }, T0);
  assert.equal(futuro.ultimoVisto, T0, 'relógio para trás não alonga a janela');
});

test('registrarStory e avancarSequencia não alteram a sequência recebida', () => {
  const seq = L.sequenciaNova();
  L.registrarStory(seq, 'a', T0);
  L.avancarSequencia(seq, '/stories/a/1/', T0);
  assert.deepEqual(seq, L.sequenciaNova());
});

test('normalizarSequencia aceita a íntegra e descarta lixo', () => {
  const espera = L.registrarStory(verTodos(['a', 'b', 'c', 'd', 'e']), 'f', T0);
  assert.deepEqual(L.normalizarSequencia(JSON.parse(JSON.stringify(espera)), T0), espera);
  for (const lixo of [undefined, null, 'x', 5, [], {}, { vistos: 'a' }]) {
    assert.deepEqual(L.normalizarSequencia(lixo, T0), L.sequenciaNova(), JSON.stringify(lixo));
  }
  const suja = L.normalizarSequencia({ vistos: ['a', 'a', 1, '', 'b', 'c', 'd', 'e', 'f', 'g'], fimEspera: 'x', pendente: 3 }, T0);
  assert.deepEqual(suja, L.sequenciaNova(), 'sem o instante do último story, não dá para confiar nela');
  const limpa = L.normalizarSequencia({ vistos: ['a', 'a', 1, '', 'b', 'c', 'd', 'e', 'f', 'g'], fimEspera: 'x', pendente: 3, ultimoVisto: T0 }, T0);
  assert.deepEqual(limpa, { vistos: ['a', 'b', 'c', 'd', 'e'], fimEspera: null, pendente: null, isenta: null, ultimoVisto: T0 });
});

test('normalizarSequencia não deixa a espera passar de 40 s a partir de agora', () => {
  const seq = L.normalizarSequencia({ vistos: ['a', 'b', 'c', 'd', 'e'], fimEspera: T0 + 10 * MS, pendente: 'f', ultimoVisto: T0 }, T0);
  assert.equal(seq.fimEspera, T0 + MS);
});

test('somarSegundos soma, respeita o teto por tique e o limite', () => {
  let estado = L.estadoNovo(DIA);
  estado = L.somarSegundos(estado, 1.5);
  assert.equal(estado.segundos, 1.5);
  estado = L.somarSegundos(estado, 3600); // PC suspenso: só o teto de um tique
  assert.equal(estado.segundos, 1.5 + L.TETO_TIQUE_SEGUNDOS);
  for (let i = 0; i < L.LIMITE_SEGUNDOS / L.TETO_TIQUE_SEGUNDOS; i++) estado = L.somarSegundos(estado, L.TETO_TIQUE_SEGUNDOS);
  assert.equal(estado.segundos, L.LIMITE_SEGUNDOS);
});

test('somarSegundos ignora valores inválidos ou negativos', () => {
  const estado = L.somarSegundos(L.estadoNovo(DIA), 4);
  for (const delta of [-5, 0, NaN, Infinity, undefined, null, '3']) {
    assert.equal(L.somarSegundos(estado, delta).segundos, 4, String(delta));
  }
});

test('tempoEsgotado só no limite', () => {
  assert.equal(L.tempoEsgotado({ ...L.estadoNovo(DIA), segundos: L.LIMITE_SEGUNDOS - 0.1 }), false);
  assert.equal(L.tempoEsgotado({ ...L.estadoNovo(DIA), segundos: L.LIMITE_SEGUNDOS }), true);
});

test('bloqueioDaRota: tempo cobre qualquer rota e tem prioridade; stories só /stories/', () => {
  const livre = L.estadoNovo(DIA);
  const seqLivre = L.sequenciaNova();
  assert.equal(L.bloqueioDaRota(livre, '/stories/a/1/', seqLivre), null);
  assert.equal(L.bloqueioDaRota(livre, '/stories/a/1/'), null);

  const espera = L.registrarStory(verTodos(['a', 'b', 'c', 'd', 'e']), 'f', T0);
  assert.equal(L.bloqueioDaRota(livre, '/stories/a/', espera), 'stories');
  assert.equal(L.bloqueioDaRota(livre, '/stories/highlights/1/', espera), 'stories');
  assert.equal(L.bloqueioDaRota(livre, '/', espera), null);
  assert.equal(L.bloqueioDaRota(livre, '/direct/inbox/', espera), null);

  const semTempo = { ...livre, segundos: L.LIMITE_SEGUNDOS };
  for (const rota of ['/', '/direct/inbox/', '/stories/a/1/', '/usuario/']) {
    assert.equal(L.bloqueioDaRota(semTempo, rota, seqLivre), 'tempo', rota);
  }
  assert.equal(L.bloqueioDaRota(semTempo, '/stories/a/', espera), 'tempo', 'o tempo vence o aviso de stories');
});

test('formatarDuracao mostra segundos, minutos e segundos com dois dígitos', () => {
  assert.equal(L.formatarDuracao(0), '0 s');
  assert.equal(L.formatarDuracao(5), '5 s');
  assert.equal(L.formatarDuracao(60), '1 min');
  assert.equal(L.formatarDuracao(725), '12 min 05 s');
  assert.equal(L.formatarDuracao(L.LIMITE_SEGUNDOS), '30 min');
  assert.equal(L.formatarDuracao(61.9), '1 min 01 s');
  for (const ruim of [-3, NaN, Infinity, undefined, null, '7']) {
    assert.equal(L.formatarDuracao(ruim), '0 s', String(ruim));
  }
});

test('formatarRelogio mostra MM:SS com dois dígitos', () => {
  assert.equal(L.formatarRelogio(0), '00:00');
  assert.equal(L.formatarRelogio(9), '00:09');
  assert.equal(L.formatarRelogio(725.8), '12:05');
  assert.equal(L.formatarRelogio(1800), '30:00');
  for (const ruim of [-3, NaN, Infinity, undefined, null, '7']) {
    assert.equal(L.formatarRelogio(ruim), '00:00', String(ruim));
  }
});

// --- Limite diário configurável ---

const cfg = (minutos, pendente = null) => ({ minutos, pendente });

test('limite configurável: opções 5, 10, 15, 20 e 30, padrão e máximo de 30', () => {
  assert.deepEqual(L.OPCOES_LIMITE_MINUTOS, [5, 10, 15, 20, 30]);
  assert.equal(L.LIMITE_PADRAO_MINUTOS, 30);
  assert.equal(Math.max(...L.OPCOES_LIMITE_MINUTOS) * 60, L.LIMITE_SEGUNDOS);
  assert.equal(L.CHAVE_CONFIG, 'focoConfig');
});

test('normalizarConfig mantém a config válida', () => {
  for (const minutos of L.OPCOES_LIMITE_MINUTOS) assert.deepEqual(L.normalizarConfig(cfg(minutos), DIA), cfg(minutos));
  const comPendente = cfg(10, { minutos: 20, aPartirDe: '2026-12-21' });
  assert.deepEqual(L.normalizarConfig(comPendente, DIA), comPendente);
});

test('normalizarConfig corrompida ou fora das opções cai em 30', () => {
  const ruins = [undefined, null, 'x', 5, [], {}, { minutos: '10' }, { minutos: 0 }, { minutos: -5 },
    { minutos: 7 }, { minutos: 60 }, { minutos: NaN }, { minutos: Infinity }];
  for (const ruim of ruins) assert.deepEqual(L.normalizarConfig(ruim, DIA), cfg(30), JSON.stringify(ruim));
});

test('normalizarConfig descarta pendente corrompido e mantém o limite', () => {
  const ruins = ['x', 1, {}, { minutos: 7, aPartirDe: '2026-12-21' }, { minutos: '20', aPartirDe: '2026-12-21' },
    { minutos: 20 }, { minutos: 20, aPartirDe: 20261221 }, { minutos: 20, aPartirDe: 'amanhã' }, { minutos: 20, aPartirDe: '' }];
  for (const pendente of ruins) {
    assert.deepEqual(L.normalizarConfig(cfg(10, pendente), DIA), cfg(10), JSON.stringify(pendente));
  }
});

test('normalizarConfig promove o pendente no dia certo (ou depois), nunca antes', () => {
  const agendada = cfg(10, { minutos: 30, aPartirDe: '2026-12-21' });
  assert.deepEqual(L.normalizarConfig(agendada, DIA), agendada);
  assert.deepEqual(L.normalizarConfig(agendada, '2026-12-21'), cfg(30));
  assert.deepEqual(L.normalizarConfig(agendada, '2027-01-05'), cfg(30));
});

test('limiteSegundos: limite de hoje em segundos, com o pendente só na data dele', () => {
  const agendada = cfg(5, { minutos: 15, aPartirDe: '2026-12-21' });
  assert.equal(L.limiteSegundos(agendada, DIA), 300);
  assert.equal(L.limiteSegundos(agendada, '2026-12-21'), 900);
  assert.equal(L.limiteSegundos(null, DIA), L.LIMITE_SEGUNDOS);
});

test('escolherLimite: diminuir vale agora, aumentar só amanhã, repetir é igual', () => {
  assert.deepEqual(L.escolherLimite(cfg(30), 5, DIA), { config: cfg(5), efeito: 'agora' });
  assert.deepEqual(L.escolherLimite(cfg(5), 20, DIA), {
    config: cfg(5, { minutos: 20, aPartirDe: '2026-12-21' }),
    efeito: 'amanha',
  });
  assert.deepEqual(L.escolherLimite(cfg(15), 15, DIA), { config: cfg(15), efeito: 'igual' });
});

test('escolherLimite: valor fora das opções é inválido e não mexe na config', () => {
  const agendada = cfg(10, { minutos: 20, aPartirDe: '2026-12-21' });
  for (const ruim of [0, 7, 31, 60, -5, '5', null, undefined, NaN]) {
    assert.deepEqual(L.escolherLimite(agendada, ruim, DIA), { config: agendada, efeito: 'invalido' }, String(ruim));
  }
});

test('escolherLimite: escolher o atual ou diminuir cancela o pendente; outro aumento o substitui', () => {
  const agendada = cfg(10, { minutos: 30, aPartirDe: '2026-12-21' });
  assert.deepEqual(L.escolherLimite(agendada, 10, DIA), { config: cfg(10), efeito: 'igual' });
  assert.deepEqual(L.escolherLimite(agendada, 5, DIA), { config: cfg(5), efeito: 'agora' });
  assert.deepEqual(L.escolherLimite(agendada, 15, DIA).config, cfg(10, { minutos: 15, aPartirDe: '2026-12-21' }));
});

test('escolherLimite: insistir no aumento no mesmo dia não o antecipa', () => {
  let config = cfg(5);
  for (const minutos of [30, 30, 20, 30]) config = L.escolherLimite(config, minutos, DIA).config;
  assert.equal(L.limiteSegundos(config, DIA), 300);
});

test('escolherLimite: depois da promoção, compara com o valor já promovido', () => {
  const agendada = cfg(10, { minutos: 30, aPartirDe: '2026-12-21' });
  assert.deepEqual(L.escolherLimite(agendada, 20, '2026-12-21'), { config: cfg(20), efeito: 'agora' });
});

test('escolherLimite: "amanhã" atravessa a virada de mês e de ano', () => {
  const casos = [['2026-11-30', '2026-12-01'], ['2026-12-31', '2027-01-01'], ['2027-02-28', '2027-03-01'], ['2028-02-28', '2028-02-29']];
  for (const [hoje, amanha] of casos) {
    const { config } = L.escolherLimite(cfg(5), 10, hoje);
    assert.equal(config.pendente.aPartirDe, amanha, hoje);
    assert.equal(L.limiteSegundos(config, hoje), 300);
    assert.equal(L.limiteSegundos(config, amanha), 600);
  }
});

test('limite reduzido abaixo do já usado: esgota na hora e não apaga os segundos', () => {
  const estado = { data: DIA, segundos: 900 };
  assert.equal(L.tempoEsgotado(estado, 1800), false);
  assert.equal(L.tempoEsgotado(estado, 300), true);
  assert.equal(L.bloqueioDaRota(estado, '/direct/inbox/', L.sequenciaNova(), 300), 'tempo');
  assert.equal(L.somarSegundos(estado, 5, 300).segundos, 900);
  assert.equal(L.somarSegundos(estado, -5, 300).segundos, 900);
  assert.equal(L.normalizarEstado(estado, DIA).segundos, 900);
});

test('somarSegundos para no limite escolhido', () => {
  const estado = { data: DIA, segundos: 298 };
  assert.equal(L.somarSegundos(estado, 5, 300).segundos, 300);
});
