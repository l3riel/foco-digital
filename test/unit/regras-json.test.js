'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const EXTENSAO = path.join(__dirname, '..', '..', 'extensao');
const TIPOS_RECURSO = new Set(['main_frame', 'sub_frame']);

function carregarRegras(arquivo) {
  return JSON.parse(fs.readFileSync(path.join(EXTENSAO, 'rules', arquivo), 'utf8'));
}

function validarEstrutura(regras, arquivo) {
  assert.ok(Array.isArray(regras) && regras.length > 0, `${arquivo}: deve ser array não vazio`);
  const ids = regras.map((r) => r.id);
  assert.ok(ids.every(Number.isInteger), `${arquivo}: ids devem ser inteiros`);
  assert.equal(new Set(ids).size, ids.length, `${arquivo}: ids duplicados`);
  for (const regra of regras) {
    const condicao = regra.condition;
    assert.ok(
      Boolean(condicao.urlFilter) !== Boolean(condicao.regexFilter),
      `${arquivo} regra ${regra.id}: use urlFilter OU regexFilter`,
    );
    for (const tipo of condicao.resourceTypes) {
      assert.ok(TIPOS_RECURSO.has(tipo), `${arquivo} regra ${regra.id}: tipo ${tipo} não previsto`);
    }
  }
}

test('reels.json é válido, com id único, redirecionando main_frame', () => {
  const regras = carregarRegras('reels.json');
  validarEstrutura(regras, 'reels.json');
  for (const regra of regras) {
    assert.equal(regra.action.type, 'redirect');
    assert.equal(regra.action.redirect.url, 'https://www.instagram.com/');
    assert.deepEqual(regra.condition.resourceTypes, ['main_frame']);
  }
});

test('regex de reels.json casa Reels e não casa o feed', () => {
  const [regra] = carregarRegras('reels.json');
  const regex = new RegExp(regra.condition.regexFilter, 'i');
  for (const url of [
    'https://www.instagram.com/reels/',
    'https://www.instagram.com/reel/ABC123/',
    'https://instagram.com/REELS/?x=1',
  ]) {
    assert.ok(regex.test(url), `deveria casar: ${url}`);
  }
  for (const url of ['https://www.instagram.com/', 'https://www.instagram.com/reelsx/']) {
    assert.ok(!regex.test(url), `não deveria casar: ${url}`);
  }
});

test('regra 2 de reels.json casa só a grade do Explorar', () => {
  const regra = carregarRegras('reels.json').find((r) => r.id === 2);
  assert.ok(regra, 'reels.json deve ter a regra id 2 (Explorar)');
  assert.equal(regra.priority, 1);
  const regex = new RegExp(regra.condition.regexFilter, 'i');
  for (const url of [
    'https://www.instagram.com/explore/',
    'https://instagram.com/explore',
    'https://www.instagram.com/EXPLORE/?x=1',
    'https://www.instagram.com/explore/#topo',
  ]) {
    assert.ok(regex.test(url), `deveria casar: ${url}`);
  }
  for (const url of [
    'https://www.instagram.com/',
    'https://www.instagram.com/explore/search/',
    'https://www.instagram.com/explore/tags/gatos/',
    'https://www.instagram.com/explorer',
    'https://www.instagram.com/explore_x/',
    'https://www.instagram.com/usuario/explore/',
    'https://www.instagram.com/stories/usuario/123/',
  ]) {
    assert.ok(!regex.test(url), `não deveria casar: ${url}`);
  }
});

test('youtube.json é válido e redireciona Shorts para o início, mantendo www ou m', () => {
  const regras = carregarRegras('youtube.json');
  validarEstrutura(regras, 'youtube.json');
  const [regra] = regras;
  assert.equal(regra.action.type, 'redirect');
  assert.deepEqual(regra.condition.resourceTypes, ['main_frame']);
  const idsInstagram = carregarRegras('reels.json').map((r) => r.id);
  assert.ok(!idsInstagram.includes(regra.id), 'id repetido entre reels.json e youtube.json');

  const regex = new RegExp(regra.condition.regexFilter, 'i');
  const substituicao = regra.action.redirect.regexSubstitution.replace('\\1', '$1');
  const casos = {
    'https://www.youtube.com/shorts/abc123': 'https://www.youtube.com/',
    'https://www.youtube.com/shorts/': 'https://www.youtube.com/',
    'https://www.youtube.com/shorts': 'https://www.youtube.com/',
    'https://youtube.com/shorts/abc?feature=share': 'https://youtube.com/',
    'https://m.youtube.com/SHORTS/abc': 'https://m.youtube.com/',
  };
  for (const [url, esperado] of Object.entries(casos)) {
    assert.ok(regex.test(url), `deveria casar: ${url}`);
    // O Chrome troca só o trecho casado e mantém o resto: a regex precisa cobrir a URL inteira.
    assert.equal(url.replace(regex, substituicao), esperado, `destino errado para ${url}`);
  }
  for (const url of [
    'https://www.youtube.com/',
    'https://www.youtube.com/watch?v=abc',
    'https://www.youtube.com/@canal/shorts',
    'https://www.youtube.com/shortsx',
    'https://www.youtube.com/results?search_query=shorts',
    'https://www.instagram.com/shorts/abc',
  ]) {
    assert.ok(!regex.test(url), `não deveria casar: ${url}`);
  }
});
