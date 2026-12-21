'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isShortsUrl, DESTINO_YOUTUBE } = require('../../src/youtube.js');

const SHORTS = [
  '/shorts',
  '/shorts/',
  '/shorts/abc123XYZ',
  '/shorts/abc123XYZ?feature=share',
  '/SHORTS/abc',
  'https://www.youtube.com/shorts/abc',
  'https://youtube.com/shorts/abc',
  'https://m.youtube.com/shorts/abc',
];

const NAO_SHORTS = [
  '/',
  '/watch?v=abc',
  '/results?search_query=shorts',
  '/@canal/shorts',
  '/@canal/videos',
  '/shortsqualquer',
  '/feed/subscriptions',
  'https://www.youtube.com/',
  'https://exemplo.com/shorts/abc',
  'https://www.instagram.com/shorts/abc',
];

test('reconhece URLs de Shorts, inclusive com query, maiúsculas e m.youtube.com', () => {
  for (const url of SHORTS) {
    assert.equal(isShortsUrl(url), true, `deveria ser Shorts: ${url}`);
  }
});

test('não confunde vídeos comuns, busca e aba de canal com Shorts', () => {
  for (const url of NAO_SHORTS) {
    assert.equal(isShortsUrl(url), false, `não deveria ser Shorts: ${url}`);
  }
});

test('URL inválida não é Shorts', () => {
  assert.equal(isShortsUrl('http://[::1'), false);
});

test('destino é a página inicial do YouTube', () => {
  assert.equal(DESTINO_YOUTUBE, 'https://www.youtube.com/');
});
