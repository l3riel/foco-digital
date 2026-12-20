'use strict';

const { defineConfig } = require('@playwright/test');

// Testes do userscript: sem extensão, só o arquivo gerado injetado por addInitScript.
// WebKit só entra se o navegador já estiver no cache do Playwright (ver LEIA-ME); nada é baixado aqui.
module.exports = defineConfig({
  testDir: 'test/userscript',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  outputDir: '.tmp/resultados-userscript',
  use: { trace: 'off' },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
