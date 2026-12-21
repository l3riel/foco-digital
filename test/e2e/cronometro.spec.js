'use strict';

// Cronômetro de uso do Instagram no lugar do feed (rota "/") com a extensão real e o Instagram simulado.
// O estado diário fica em chrome.storage.local; os testes o gravam e leem pelo mundo isolado da extensão (CDP).
const { test, expect } = require('./fixtures.js');
const L = require('../../src/limites.js');

const FEED = 'https://www.instagram.com/';
const CRONOMETRO = '#foco-digital-cronometro';

test.afterEach(({ registro }) => {
  expect(registro.externas, 'requisições fora da simulação').toEqual([]);
});

async function noMundoDaExtensao(pagina, expressao) {
  const cdp = await pagina.context().newCDPSession(pagina);
  try {
    const contextos = [];
    cdp.on('Runtime.executionContextCreated', (e) => contextos.push(e.context));
    await cdp.send('Runtime.enable');
    const alvo = contextos.find((c) => c.origin.startsWith('chrome-extension://') && c.auxData.type === 'isolated');
    if (!alvo) throw new Error('mundo isolado da extensão não encontrado');
    const r = await cdp.send('Runtime.evaluate', {
      contextId: alvo.id,
      expression: expressao,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result.value;
  } finally {
    await cdp.detach();
  }
}

const gravarEstado = (pagina, parcial) =>
  noMundoDaExtensao(
    pagina,
    `chrome.storage.local.set({ ${L.CHAVE_ARMAZENAMENTO}: ${JSON.stringify({ ...L.estadoNovo(), ...parcial })} }).then(() => true)`,
  );

const irPara = (pagina, rota) => pagina.evaluate((r) => navegar(r), rota);

test.describe('Cronômetro de uso', () => {
  test('aparece em "/" com o tempo salvo e a barra de progresso', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await gravarEstado(pagina, { segundos: 725 });
    const cronometro = pagina.locator(CRONOMETRO);
    await expect(cronometro).toBeVisible();
    await expect(cronometro).toContainText('Instagram hoje: 12 min 05 s de 30 min');
    await expect(cronometro.locator('[data-foco-progresso]')).toHaveAttribute('data-foco-progresso', '40');
    // Fica fora da árvore do React e sem style inline.
    expect(await pagina.locator('#root').locator(CRONOMETRO).count()).toBe(0);
    expect(await cronometro.getAttribute('style')).toBeNull();
  });

  test('sem estado salvo mostra 0 s, e dia salvo antigo conta como 0', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await expect(pagina.locator(CRONOMETRO)).toContainText('Instagram hoje: 0 s de 30 min');
    await gravarEstado(pagina, { data: '2020-01-01', segundos: 900 });
    await expect(pagina.locator(CRONOMETRO)).toContainText('Instagram hoje: 0 s de 30 min');
  });

  test('atualiza ao vivo quando o estado muda', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await gravarEstado(pagina, { segundos: 60 });
    await expect(pagina.locator(CRONOMETRO)).toContainText('de 30 min');
    await expect(pagina.locator(CRONOMETRO)).toContainText('Instagram hoje: 1 min de');
    await gravarEstado(pagina, { segundos: 600 });
    await expect(pagina.locator(CRONOMETRO)).toContainText('Instagram hoje: 10 min de');
  });

  test('some fora de "/" e volta ao retornar', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await gravarEstado(pagina, { segundos: 120 });
    await expect(pagina.locator(CRONOMETRO)).toBeVisible();

    await irPara(pagina, '/direct/inbox/');
    await expect(pagina.locator(CRONOMETRO)).toHaveCount(0);

    await irPara(pagina, '/');
    await expect(pagina.locator(CRONOMETRO)).toContainText('Instagram hoje: 2 min de');

    await pagina.goBack();
    await expect(pagina.locator(CRONOMETRO)).toHaveCount(0);
  });

  test('não aparece em outra rota aberta direto', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto('https://www.instagram.com/direct/inbox/');
    await expect(pagina.locator(CRONOMETRO)).toHaveCount(0);
  });
});
