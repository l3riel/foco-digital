'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isReelsUrl, isExplorarUrl, isBloqueadaUrl, DESTINO_FEED } = require('../../src/regras.js');

const REELS = [
  '/reels/',
  '/reels/ABC/',
  '/reel/ABC/',
  '/reels/?utm=1',
  '/REELS/',
  '/Reel/ABC',
  'https://www.instagram.com/reels/',
  'https://instagram.com/reel/XYZ123/?igsh=abc',
];

const NAO_REELS = [
  '/',
  '/direct/inbox/',
  '/explore/',
  '/p/ABC/',
  '/stories/usuario/123/',
  '/usuario/',
  '/usuario/reels/',
  '/reelsqualquer/',
  'https://www.instagram.com/',
  'https://exemplo.com/reels/',
];

test('reconhece URLs de Reels, inclusive com query e maiúsculas', () => {
  for (const url of REELS) {
    assert.equal(isReelsUrl(url), true, `deveria ser Reels: ${url}`);
  }
});

test('não confunde rotas comuns do Instagram com Reels', () => {
  for (const url of NAO_REELS) {
    assert.equal(isReelsUrl(url), false, `não deveria ser Reels: ${url}`);
  }
});

test('URL inválida não quebra e não é Reels', () => {
  assert.equal(isReelsUrl('http://['), false);
  assert.equal(isReelsUrl(undefined), false);
});

test('destino do redirecionamento é o feed', () => {
  assert.equal(DESTINO_FEED, 'https://www.instagram.com/');
  assert.equal(isReelsUrl(DESTINO_FEED), false);
});

const EXPLORAR = [
  '/explore',
  '/explore/',
  '/explore/?x=1',
  '/EXPLORE/',
  'https://www.instagram.com/explore/',
  'https://instagram.com/explore/?x=1#topo',
];

const EXPLORAR_LIBERADO = [
  '/explore/search/',
  '/explore/search/?q=gatos',
  '/explore/tags/gatos/',
  '/explore/locations/1/',
  '/explorer',
  '/explore_x',
  '/usuario/explore/',
  '/stories/usuario/123/',
  '/direct/inbox/',
  'https://exemplo.com/explore/',
];

test('reconhece a grade do Explorar, em caminho absoluto e relativo', () => {
  for (const url of EXPLORAR) {
    assert.equal(isExplorarUrl(url), true, `deveria ser Explorar: ${url}`);
    assert.equal(isBloqueadaUrl(url), true, `deveria ser bloqueada: ${url}`);
  }
});

test('subrotas do Explorar, parecidos e outros hosts não são bloqueados', () => {
  for (const url of EXPLORAR_LIBERADO) {
    assert.equal(isExplorarUrl(url), false, `não deveria ser Explorar: ${url}`);
    assert.equal(isBloqueadaUrl(url), false, `não deveria ser bloqueada: ${url}`);
  }
});

test('isBloqueadaUrl cobre Reels e Explorar, e mantém o feed liberado', () => {
  for (const url of REELS) {
    assert.equal(isBloqueadaUrl(url), true, `deveria ser bloqueada: ${url}`);
  }
  for (const url of NAO_REELS) {
    if (!EXPLORAR.includes(url)) {
      assert.equal(isBloqueadaUrl(url), false, `não deveria ser bloqueada: ${url}`);
    }
  }
  assert.equal(isBloqueadaUrl(DESTINO_FEED), false);
  assert.equal(isBloqueadaUrl('http://['), false);
  assert.equal(isExplorarUrl(undefined), false);
});
