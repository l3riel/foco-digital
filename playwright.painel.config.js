// Configuração própria dos testes do painel (painel/). Não mistura com e2e nem userscript.
const { defineConfig } = require('@playwright/test');

const PORTA_TESTE = 4181;

module.exports = defineConfig({
  testDir: 'test/painel',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  outputDir: '.tmp/resultados-painel',
  use: {
    trace: 'off',
    baseURL: `http://127.0.0.1:${PORTA_TESTE}/`
  },
  webServer: {
    command: 'node scripts/servir-painel.js',
    url: `http://127.0.0.1:${PORTA_TESTE}/`,
    env: { PORTA: String(PORTA_TESTE) },
    reuseExistingServer: false,
    timeout: 20_000
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } }
  ]
});
