'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test: base, chromium } = require('@playwright/test');
const { simularRede, criarRegistro } = require('./simulador.js');

const EXTENSAO = path.resolve(__dirname, '..', '..', 'extensao');

// Chromium do Playwright com a extensão desempacotada e perfil temporário.
// channel 'chromium' usa o modo headless novo, que aceita extensões.
async function abrirContexto(perfil) {
  return chromium.launchPersistentContext(perfil, {
    channel: 'chromium',
    headless: true,
    args: [`--disable-extensions-except=${EXTENSAO}`, `--load-extension=${EXTENSAO}`],
    ignoreDefaultArgs: ['--disable-extensions'],
  });
}

const test = base.extend({
  registro: async ({}, use) => {
    await use(criarRegistro());
  },

  contexto: async ({ registro }, use) => {
    const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'foco-digital-perfil-'));
    const contexto = await abrirContexto(perfil);
    await simularRede(contexto, registro);
    await use(contexto);
    await contexto.close();
    fs.rmSync(perfil, { recursive: true, force: true });
  },
});

module.exports = { test, expect: base.expect };
