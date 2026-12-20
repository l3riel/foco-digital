// Configuração dos testes do pacote de release (release/painel/), servido localmente em 127.0.0.1.
// Roda a mesma suíte do painel, sem a captura de tela (que é só do código-fonte).
const { defineConfig } = require('@playwright/test');

const PORTA_PACOTE = 4182;

module.exports = defineConfig({
  testDir: 'test/painel',
  grepInvert: /capturas/,
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
  outputDir: '.tmp/resultados-pacote',
  use: {
    trace: 'off',
    baseURL: `http://127.0.0.1:${PORTA_PACOTE}/`
  },
  webServer: {
    command: 'node scripts/servir-painel.js',
    url: `http://127.0.0.1:${PORTA_PACOTE}/`,
    env: { PORTA: String(PORTA_PACOTE), PAINEL_PASTA: 'release/painel' },
    reuseExistingServer: false,
    timeout: 20_000
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } }
  ]
});
