'use strict';

// Prova do modo anônimo com o Chromium do Playwright e perfil temporário.
// Quatro cenários: janela normal ou anônima × "Permitir no modo anônimo" desligado ou ligado.
// Esperado: a janela normal sempre aplica as regras; a anônima só com a permissão ligada.
// Prova: /reels/ redirecionado = o servidor nunca recebe /reels/. O feed carrega sempre.
const { test, expect, chromium } = require('@playwright/test');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { iniciarServidor } = require('./anonimo/servidor.js');

const EXTENSAO = path.resolve(__dirname, '..', '..', 'extensao');
const REELS = 'https://www.instagram.com/reels/';
const FEED = 'https://www.instagram.com/';

async function abrirNavegador(servidor) {
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'foco-anonimo-'));
  const ctx = await chromium.launchPersistentContext(perfil, {
    channel: 'chromium',
    headless: true,
    ignoreHTTPSErrors: true, // certificado de teste autoassinado (loopback)
    args: [
      `--disable-extensions-except=${EXTENSAO}`,
      `--load-extension=${EXTENSAO}`,
      servidor.regrasDeResolucao(),
    ],
    ignoreDefaultArgs: ['--disable-extensions'],
  });
  return {
    ctx,
    fechar: async () => {
      await ctx.close();
      fs.rmSync(perfil, { recursive: true, force: true });
    },
  };
}

// Lê o id da extensão carregada na página chrome://extensions (só há uma).
async function idDaExtensao(p) {
  await p.goto('chrome://extensions/');
  const item = p.locator('extensions-item').first();
  await item.waitFor({ timeout: 15000 });
  const id = await item.getAttribute('id');
  expect(id).toMatch(/^[a-p]{32}$/);
  return id;
}

// Liga ou desliga "Permitir no modo anônimo" pela página de detalhes da extensão.
async function definirPermissaoAnonima(p, id, ligar) {
  await p.goto(`chrome://extensions/?id=${id}`);
  const alternar = p.locator('extensions-toggle-row#allow-incognito cr-toggle#crToggle');
  await alternar.waitFor({ timeout: 15000 });
  if ((await alternar.evaluate((el) => el.checked)) !== ligar) {
    await alternar.click();
  }
  await expect.poll(() => alternar.evaluate((el) => el.checked), { timeout: 5000 }).toBe(ligar);
  // Com --load-extension, trocar a permissão desabilita a extensão nesta sessão de teste
  // (observado: enableToggle fica false). Reabilita pela própria página e espera as regras.
  await p.waitForTimeout(1000);
  // Sem "Modo do desenvolvedor" ligado, o switch de ativação fica desabilitado.
  await p.goto('chrome://extensions/');
  const modoDev = p.getByRole('switch', { name: 'Modo do desenvolvedor' });
  await modoDev.waitFor({ timeout: 15000 });
  if ((await modoDev.getAttribute('aria-checked')) !== 'true') {
    await modoDev.click();
  }
  const habilitar = p.locator('extensions-item cr-toggle#enableToggle').first();
  await habilitar.waitFor({ timeout: 15000 });
  if ((await habilitar.evaluate((el) => el.checked)) !== true) {
    await habilitar.click();
  }
  await expect.poll(() => habilitar.evaluate((el) => el.checked), { timeout: 5000 }).toBe(true);
  await p.waitForTimeout(2000);
}

// Cria uma janela anônima nova (contexto próprio via CDP) e devolve a página do Playwright.
async function abrirJanelaAnonima(ctx, cdp, browserContextId) {
  const { targetId } = await cdp.send('Target.createTarget', {
    url: 'about:blank',
    browserContextId,
    newWindow: true,
  });
  let pagina = null;
  await expect.poll(async () => {
    for (const candidata of ctx.pages()) {
      const sessao = await ctx.newCDPSession(candidata);
      const { targetInfo } = await sessao.send('Target.getTargetInfo');
      if (targetInfo.targetId === targetId) {
        pagina = candidata;
        return true;
      }
    }
    return false;
  }, { timeout: 10000 }).toBe(true);
  return pagina;
}

// Visita uma URL em aba nova (normal ou anônima) e devolve o resultado. A aba é fechada depois.
async function visitar(ctx, janela, url) {
  const pagina = janela.anonima
    ? await abrirJanelaAnonima(ctx, janela.cdp, janela.browserContextId)
    : await ctx.newPage();
  let resultado;
  try {
    await pagina.goto(url, { waitUntil: 'load', timeout: 15000 });
    resultado = { ok: true, url: pagina.url(), erro: null };
  } catch (e) {
    resultado = { ok: false, url: pagina.url(), erro: e.message.split('\n')[0] };
  }
  await pagina.close();
  return resultado;
}

async function rodarCenario({ anonima, permitir }) {
  const servidor = await iniciarServidor();
  const navegador = await abrirNavegador(servidor);
  try {
    const { ctx } = navegador;
    const p = ctx.pages()[0] || (await ctx.newPage());
    const id = await idDaExtensao(p);
    await definirPermissaoAnonima(p, id, permitir);

    const janela = { anonima, cdp: null, browserContextId: null };
    if (anonima) {
      janela.cdp = await ctx.browser().newBrowserCDPSession();
      ({ browserContextId: janela.browserContextId } = await janela.cdp.send(
        'Target.createBrowserContext',
        {},
      ));
    }

    // Com a permissão ligada ou em janela normal, as regras valem. Caso contrário, não.
    const aplica = !anonima || permitir;

    const reels = await visitar(ctx, janela, REELS);
    const reelsRedirecionado = reels.url === FEED;
    expect(reelsRedirecionado, `/reels/ redirecionado? url=${reels.url}`).toBe(aplica);
    expect(servidor.chegou('www.instagram.com', '/reels/')).toBe(!aplica);
    expect(reels.ok).toBe(true);

    const feed = await visitar(ctx, janela, FEED);
    expect(feed.ok, `feed carregou? erro=${feed.erro}`).toBe(true);
    expect(servidor.chegou('www.instagram.com', '/')).toBe(true);

    if (janela.cdp) await janela.cdp.detach();
    return { aplica, reelsRedirecionado };
  } finally {
    await navegador.fechar();
    await servidor.fechar();
  }
}

test.describe('modo anônimo: permissão da extensão', () => {
  test('janela normal, permissão desligada: regras valem', async () => {
    const r = await rodarCenario({ anonima: false, permitir: false });
    expect(r.aplica).toBe(true);
  });

  test('janela normal, permissão ligada: regras valem', async () => {
    const r = await rodarCenario({ anonima: false, permitir: true });
    expect(r.aplica).toBe(true);
  });

  test('janela anônima, permissão desligada: regras não valem', async () => {
    const r = await rodarCenario({ anonima: true, permitir: false });
    expect(r.aplica).toBe(false);
  });

  test('janela anônima, permissão ligada: regras valem', async () => {
    const r = await rodarCenario({ anonima: true, permitir: true });
    expect(r.aplica).toBe(true);
  });
});
