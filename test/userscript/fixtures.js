'use strict';

const path = require('node:path');
const { test: base, expect } = require('@playwright/test');
const { simularRede, criarRegistro } = require('../e2e/simulador.js');

// O arquivo gerado é o mesmo que vai para o Safari: nada de extensão, nada de build extra.
const USERSCRIPT = path.resolve(__dirname, '..', '..', 'userscript', 'foco-digital.user.js');
// Build de diagnóstico (opt-in): mesmo bloqueio, mais o selo e a trilha em sessionStorage.
const USERSCRIPT_DIAGNOSTICO = path.resolve(__dirname, '..', '..', 'userscript', 'foco-digital-diagnostico.user.js');

// Contexto comum do navegador do projeto (chromium ou webkit), com o userscript injetado no início.
const test = base.extend({
  registro: async ({}, use) => {
    await use(criarRegistro());
  },

  contexto: async ({ browser, registro }, use) => {
    const contexto = await browser.newContext();
    await contexto.addInitScript({ path: USERSCRIPT });
    await simularRede(contexto, registro);
    await use(contexto);
    await contexto.close();
  },

  contextoDiagnostico: async ({ browser, registro }, use) => {
    const contexto = await browser.newContext();
    await contexto.addInitScript({ path: USERSCRIPT_DIAGNOSTICO });
    await simularRede(contexto, registro);
    await use(contexto);
    await contexto.close();
  },
});

module.exports = { test, expect, USERSCRIPT, USERSCRIPT_DIAGNOSTICO };
