'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { construir, SAIDA } = require('../../scripts/build-userscript.js');

const commitado = () => fs.readFileSync(SAIDA, 'utf8').replace(/\r\n/g, '\n');

test('userscript commitado é igual ao build atual', () => {
  assert.equal(
    commitado(),
    construir(),
    'userscript/foco-digital.user.js desatualizado: rode npm run build:userscript',
  );
});

test('cabeçalho tem as chaves exigidas pelo quoid/userscripts', () => {
  const cabecalho = commitado().split('// ==/UserScript==')[0];
  assert.match(cabecalho, /^\/\/ ==UserScript==/);
  assert.match(cabecalho, /\/\/ @name\s+Foco Digital \(Instagram\)/);
  assert.match(cabecalho, /\/\/ @version\s+0\.1\.1/);
  assert.match(cabecalho, /\/\/ @match\s+https:\/\/www\.instagram\.com\/\*/);
  assert.match(cabecalho, /\/\/ @run-at\s+document-start/);
  assert.match(cabecalho, /\/\/ @inject-into\s+content/);
  assert.match(cabecalho, /\/\/ @noframes/);
  assert.match(cabecalho, /\/\/ @grant\s+none/);
});

test('userscript não tem dependências, rede nem patch de history', () => {
  const codigo = commitado();
  assert.doesNotMatch(codigo, /@require|@connect|@include/);
  assert.doesNotMatch(codigo, /\bfetch\(|XMLHttpRequest|GM_|GM\./);
  assert.doesNotMatch(codigo, /history\.pushState\s*=|history\.replaceState\s*=/);
});

test('userscript é um script de sintaxe válida', () => {
  // new Function só compila; não executa o código.
  assert.doesNotThrow(() => new Function(commitado()));
});
