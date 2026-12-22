'use strict';

// Cronômetro de uso do Instagram no lugar do feed (rota "/") com a extensão real e o Instagram simulado.
// O estado diário fica em chrome.storage.local; os testes o gravam e leem pelo mundo isolado da extensão (CDP).
const { test, expect } = require('./fixtures.js');
const L = require('../../src/limites.js');
const { servirFeed } = require('./feed-simulador.js');
const path = require('node:path');
const fs = require('node:fs');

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

// Segundos mostrados no visor de sete segmentos (os quatro data-foco-digito formam MMSS).
async function segundosNoVisor(pagina) {
  const mmss = await pagina
    .locator(`${CRONOMETRO} [data-foco-digito]`)
    .evaluateAll((nos) => nos.map((n) => n.getAttribute('data-foco-digito')).join(''));
  if (!/^\d{4}$/.test(mmss)) return NaN;
  return Number(mmss.slice(0, 2)) * 60 + Number(mmss.slice(2));
}

// O cronômetro anda sozinho entre as gravações (e o limites.js também soma tempo na página de teste):
// o visor fica entre o valor gravado e alguns segundos depois.
async function esperarVisor(pagina, minimo, folga = 10) {
  await expect
    .poll(() => segundosNoVisor(pagina))
    .toBeGreaterThanOrEqual(minimo);
  expect(await segundosNoVisor(pagina)).toBeLessThanOrEqual(minimo + folga);
}

test.describe('Cronômetro de uso', () => {
  test('aparece em "/" com o tempo salvo no visor de sete segmentos', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await gravarEstado(pagina, { segundos: 725 });
    const cronometro = pagina.locator(CRONOMETRO);
    await expect(cronometro).toBeVisible();
    await expect(cronometro).toContainText('Instagram hoje');
    await expect(cronometro).toContainText('de 30:00');
    await expect(cronometro.locator('[data-foco-digito]')).toHaveCount(4);
    await esperarVisor(pagina, 725);
    await expect(cronometro).toHaveAttribute('aria-label', /^Instagram hoje: 12 min \d\d s de 30 min$/);
    // Fica fora da árvore do React e sem style inline.
    expect(await pagina.locator('#root').locator(CRONOMETRO).count()).toBe(0);
    expect(await cronometro.getAttribute('style')).toBeNull();
  });

  test('sem estado salvo começa perto de 00:00, e dia salvo antigo conta como 0', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await esperarVisor(pagina, 0);
    await gravarEstado(pagina, { data: '2020-01-01', segundos: 900 });
    await pagina.waitForTimeout(1200);
    expect(await segundosNoVisor(pagina)).toBeLessThan(30);
  });

  test('atualiza ao vivo quando o estado muda', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await gravarEstado(pagina, { segundos: 60 });
    await esperarVisor(pagina, 60);
    await gravarEstado(pagina, { segundos: 600 });
    await esperarVisor(pagina, 600);
  });

  test('conta segundo a segundo entre as gravações', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await gravarEstado(pagina, { segundos: 300 });
    await esperarVisor(pagina, 300);
    const antes = await segundosNoVisor(pagina);
    await expect.poll(() => segundosNoVisor(pagina), { timeout: 4000 }).toBe(antes + 1);
    await expect.poll(() => segundosNoVisor(pagina), { timeout: 4000 }).toBe(antes + 2);
  });

  test('some fora de "/" e volta ao retornar', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await gravarEstado(pagina, { segundos: 120 });
    await expect(pagina.locator(CRONOMETRO)).toBeVisible();

    await irPara(pagina, '/direct/inbox/');
    await expect(pagina.locator(CRONOMETRO)).toHaveCount(0);

    await irPara(pagina, '/');
    await esperarVisor(pagina, 120);

    await pagina.goBack();
    await expect(pagina.locator(CRONOMETRO)).toHaveCount(0);
  });

  test('no Explorar fica abaixo da caixa de pesquisa e sai da frente enquanto se pesquisa', async ({ contexto, registro }) => {
    await servirFeed(contexto, registro);
    const pagina = await contexto.newPage();
    await pagina.goto('https://www.instagram.com/explore/');
    await expect(pagina.locator(CRONOMETRO)).toBeVisible();
    const posicao = await pagina.evaluate((cron) => {
      const i = document.querySelector('main input').getBoundingClientRect();
      const c = document.querySelector(cron).getBoundingClientRect();
      return { abaixo: c.top - i.bottom, dx: Math.abs((c.left + c.right) / 2 - (i.left + i.right) / 2) };
    }, CRONOMETRO);
    expect(posicao.abaixo).toBeGreaterThanOrEqual(0);
    expect(posicao.dx).toBeLessThanOrEqual(8);

    await pagina.locator('main input').focus();
    await expect(pagina.locator(CRONOMETRO)).toBeHidden();
    await pagina.locator('main input').fill('conta');
    await pagina.locator('main input').blur();
    await expect(pagina.locator(CRONOMETRO)).toBeHidden();
    await pagina.locator('main input').fill('');
    await pagina.locator('main input').blur();
    await expect(pagina.locator(CRONOMETRO)).toBeVisible();
  });

  test('não aparece em outra rota aberta direto', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto('https://www.instagram.com/direct/inbox/');
    await expect(pagina.locator(CRONOMETRO)).toHaveCount(0);
  });
});

// Posição: logo abaixo do status "Feed bloqueado", centralizado na coluna do feed, em vários tamanhos.
// Com FOCO_CAPTURAS=<pasta> também salva uma captura de cada tamanho.
test.describe('Posição do cronômetro', () => {
  const STATUS = '[data-foco-fluxo="status"]';
  const TAMANHOS = [
    { nome: '1920', largura: 1920, altura: 911 },
    { nome: '1366', largura: 1366, altura: 768 },
    { nome: '1024', largura: 1024, altura: 768 },
    { nome: '390', largura: 390, altura: 800 },
  ];

  test('entra já no lugar, depois do status, e conta sem pular segundos', async ({ contexto, registro }) => {
    await servirFeed(contexto, registro);
    const pagina = await contexto.newPage();
    // Grava, a cada quadro desde o início da página, quando o cronômetro fica visível e o que o visor mostra.
    await pagina.addInitScript(() => {
      const quadros = [];
      window.__cron = quadros;
      const passo = () => {
        const c = document.getElementById('foco-digital-cronometro');
        if (c) {
          const visivel = c.hasAttribute('data-foco-visivel');
          const r = c.getBoundingClientRect();
          const mmss = [...c.querySelectorAll('[data-foco-digito]')].map((n) => n.getAttribute('data-foco-digito')).join('');
          quadros.push({
            visivel,
            status: Boolean(document.querySelector('[data-foco-fluxo="status"]')),
            top: Math.round(r.top),
            left: Math.round(r.left),
            s: /^\d{4}$/.test(mmss) ? Number(mmss.slice(0, 2)) * 60 + Number(mmss.slice(2)) : null,
          });
        }
        requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
    });
    await pagina.goto(FEED);
    await gravarEstado(pagina, { segundos: 400 });
    await expect(pagina.locator(`${CRONOMETRO}[data-foco-visivel]`)).toHaveCount(1);
    await pagina.waitForTimeout(6000);
    const quadros = (await pagina.evaluate(() => window.__cron)).filter((q) => q.visivel);
    expect(quadros.length).toBeGreaterThan(0);
    // Só aparece com o status no lugar e não se move depois de aparecer.
    expect(quadros.every((q) => q.status)).toBe(true);
    expect(new Set(quadros.map((q) => `${q.left},${q.top}`)).size).toBe(1);
    // Depois de chegar ao valor gravado, avança de 1 em 1.
    const valores = quadros.map((q) => q.s).filter((v) => v !== null && v >= 400);
    for (let i = 1; i < valores.length; i += 1) {
      expect(valores[i] - valores[i - 1]).toBeGreaterThanOrEqual(0);
      expect(valores[i] - valores[i - 1]).toBeLessThanOrEqual(1);
    }
  });

  for (const t of TAMANHOS) {
    test(`fica abaixo do status, centrado na coluna do feed (${t.nome}px)`, async ({ contexto, registro }) => {
      await servirFeed(contexto, registro);
      const pagina = await contexto.newPage();
      await pagina.setViewportSize({ width: t.largura, height: t.altura });
      await pagina.goto(FEED);
      await expect(pagina.locator(STATUS)).toHaveCount(1);
      await expect(pagina.locator(CRONOMETRO)).toBeVisible();

      const medir = () =>
        pagina.evaluate(
          ([sel, cron]) => {
            const r = (e) => e.getBoundingClientRect();
            const s = r(document.querySelector(sel));
            const c = r(document.querySelector(cron));
            const links = [...document.querySelectorAll('a[href*="/stories/"], [data-nav*="/stories/"]')].map(r);
            const lateral = document.querySelector('#sugestoes-lateral');
            const l = lateral && getComputedStyle(lateral).display !== 'none' ? r(lateral) : null;
            const cruza = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
            return {
              dx: Math.abs((c.left + c.right) / 2 - (s.left + s.right) / 2),
              abaixo: c.top - s.bottom,
              noStories: links.some((x) => cruza(c, x)),
              naLateral: l ? cruza(c, l) : false,
              dentroDaJanela: c.left >= 0 && c.right <= innerWidth && c.bottom <= innerHeight,
            };
          },
          [STATUS, CRONOMETRO],
        );

      const m = await medir();
      expect(m.dx).toBeLessThanOrEqual(8);
      expect(m.abaixo).toBeGreaterThanOrEqual(0);
      expect(m.noStories).toBe(false);
      expect(m.naLateral).toBe(false);
      expect(m.dentroDaJanela).toBe(true);

      // Acompanha o layout num resize.
      await pagina.setViewportSize({ width: t.largura - 100, height: t.altura });
      await expect.poll(async () => (await medir()).dx).toBeLessThanOrEqual(8);
      await pagina.setViewportSize({ width: t.largura, height: t.altura });

      const pasta = process.env.FOCO_CAPTURAS;
      if (pasta) {
        fs.mkdirSync(pasta, { recursive: true });
        await pagina.screenshot({ path: path.join(pasta, `cron-${t.nome}.png`) });
      }
    });
  }
});
