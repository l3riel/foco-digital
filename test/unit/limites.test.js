'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../../src/limites.js');

const DIA = '2026-12-20';

test('constantes dos limites: 5 stories e 30 minutos', () => {
  assert.equal(L.LIMITE_STORIES, 5);
  assert.equal(L.LIMITE_SEGUNDOS, 1800);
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

test('estadoNovo guarda só o necessário', () => {
  assert.deepEqual(L.estadoNovo(DIA), { data: DIA, segundos: 0, stories: [], storiesBloqueado: false });
});

test('normalizarEstado mantém o estado íntegro do mesmo dia', () => {
  const guardado = { data: DIA, segundos: 12.5, stories: ['a', 'b/1'], storiesBloqueado: false };
  assert.deepEqual(L.normalizarEstado(guardado, DIA), guardado);
});

test('normalizarEstado vira estado novo na virada de data', () => {
  const ontem = { data: '2026-12-19', segundos: 30, stories: ['a', 'b', 'c', 'd', 'e'], storiesBloqueado: true };
  assert.deepEqual(L.normalizarEstado(ontem, DIA), L.estadoNovo(DIA));
});

test('normalizarEstado vira estado novo com estado inválido ou corrompido', () => {
  const base = { data: DIA, segundos: 1, stories: [], storiesBloqueado: false };
  const invalidos = [
    undefined, null, 'texto', 7, [], {},
    { ...base, segundos: -1 },
    { ...base, segundos: NaN },
    { ...base, segundos: Infinity },
    { ...base, segundos: '10' },
    { ...base, stories: 'a' },
    { ...base, stories: [1] },
    { ...base, stories: [''] },
    { ...base, stories: ['a', 'a'] },
    { ...base, stories: ['a', 'b', 'c', 'd', 'e', 'f'] },
    { ...base, storiesBloqueado: 'sim' },
    { ...base, data: 20261220 },
  ];
  for (const invalido of invalidos) {
    assert.deepEqual(L.normalizarEstado(invalido, DIA), L.estadoNovo(DIA), JSON.stringify(invalido));
  }
});

test('normalizarEstado não deixa os segundos passarem do limite', () => {
  const estado = L.normalizarEstado({ data: DIA, segundos: L.LIMITE_SEGUNDOS + 999, stories: [], storiesBloqueado: false }, DIA);
  assert.equal(estado.segundos, L.LIMITE_SEGUNDOS);
});

test('registrarStory: 5 diferentes passam e o 6º é barrado e bloqueia o dia', () => {
  let estado = L.estadoNovo(DIA);
  for (const chave of ['a', 'b', 'c', 'd', 'e']) {
    const r = L.registrarStory(estado, chave);
    assert.equal(r.permitido, true, chave);
    estado = r.estado;
  }
  assert.equal(estado.stories.length, 5);
  assert.equal(L.storiesBloqueado(estado), false);
  const sexto = L.registrarStory(estado, 'f');
  assert.equal(sexto.permitido, false);
  assert.equal(sexto.estado.storiesBloqueado, true);
  assert.deepEqual(sexto.estado.stories, estado.stories, 'o 6º não entra na lista');
  assert.equal(L.storiesBloqueado(sexto.estado), true);
});

test('registrarStory: repetido não conta de novo, nem com o limite cheio', () => {
  let estado = L.estadoNovo(DIA);
  for (const chave of ['a', 'a', 'b', 'a', 'b']) estado = L.registrarStory(estado, chave).estado;
  assert.deepEqual(estado.stories, ['a', 'b']);
  for (const chave of ['c', 'd', 'e']) estado = L.registrarStory(estado, chave).estado;
  const repetido = L.registrarStory(estado, 'c');
  assert.equal(repetido.permitido, true);
  assert.equal(repetido.estado.storiesBloqueado, false);
});

test('registrarStory: depois de bloqueado, nada passa até o dia seguinte', () => {
  let estado = L.estadoNovo(DIA);
  for (const chave of ['a', 'b', 'c', 'd', 'e', 'f']) estado = L.registrarStory(estado, chave).estado;
  assert.equal(L.registrarStory(estado, 'a').permitido, false);
  assert.deepEqual(L.normalizarEstado(estado, '2026-12-21'), L.estadoNovo('2026-12-21'));
});

test('registrarStory não altera o estado recebido', () => {
  const estado = L.estadoNovo(DIA);
  L.registrarStory(estado, 'a');
  assert.deepEqual(estado, L.estadoNovo(DIA));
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

test('bloqueioDaRota: tempo cobre qualquer rota; stories só /stories/', () => {
  const livre = L.estadoNovo(DIA);
  assert.equal(L.bloqueioDaRota(livre, '/stories/a/1/'), null);

  const semStories = { ...livre, storiesBloqueado: true };
  assert.equal(L.bloqueioDaRota(semStories, '/stories/a/'), 'stories');
  assert.equal(L.bloqueioDaRota(semStories, '/stories/highlights/1/'), 'stories');
  assert.equal(L.bloqueioDaRota(semStories, '/'), null);
  assert.equal(L.bloqueioDaRota(semStories, '/direct/inbox/'), null);

  const semTempo = { ...livre, segundos: L.LIMITE_SEGUNDOS };
  for (const rota of ['/', '/direct/inbox/', '/stories/a/1/', '/usuario/']) {
    assert.equal(L.bloqueioDaRota(semTempo, rota), 'tempo', rota);
  }
  assert.equal(L.bloqueioDaRota({ ...semTempo, storiesBloqueado: true }, '/stories/a/'), 'tempo');
});
