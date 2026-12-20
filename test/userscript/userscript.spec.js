'use strict';

const { test, expect } = require('./fixtures.js');

const FEED = 'https://www.instagram.com/';
const ROTAS_REELS = ['/reels/', '/reels/?utm=1', '/reel/ABC123/'];
const ROTAS_EXPLORAR = ['/explore/', '/explore/?a=1'];
const ROTAS_LIBERADAS = ['/explore/search/', '/explore/search/?q=gatos', '/explore/tags/gatos/'];
const PARECIDAS = ['/reelsx/', '/usuario/reels/', '/explorer/', '/explore_x/'];

// Nada pode sair para a rede real: o que não foi simulado é abortado e aparece aqui.
test.afterEach(({ registro }) => {
  expect(registro.externas, 'requisições fora da simulação').toEqual([]);
});

const ehRotaBloqueada = (p) => /^\/reels?(\/|$)/i.test(p) || /^\/explore\/?$/i.test(p);

// Limite: o userscript não bloqueia a rede (não há DNR). A rota bloqueada chega a ser pedida
// e a página é trocada pelo feed. Por isso aqui se checa a troca, não a ausência do pedido.
test.describe('rota direta bloqueada volta ao feed', () => {
  for (const caminho of [...ROTAS_REELS, ...ROTAS_EXPLORAR]) {
    test(`${caminho} vai para o feed`, async ({ contexto }) => {
      const pagina = await contexto.newPage();
      await pagina.goto(`https://www.instagram.com${caminho}`);
      await expect(pagina).toHaveURL(FEED);
    });
  }
});

test.describe('subrotas do Explorar e parecidas continuam abertas', () => {
  for (const caminho of [...ROTAS_LIBERADAS, ...PARECIDAS]) {
    test(`${caminho} abre e permanece`, async ({ contexto }) => {
      const pagina = await contexto.newPage();
      await pagina.goto(`https://www.instagram.com${caminho}`);
      await expect(pagina.locator('#rota')).toContainText(`Rota: ${new URL(`https://x.test${caminho}`).pathname}`);
      await expect(pagina).toHaveURL(`https://www.instagram.com${caminho}`);
    });
  }
});

test.describe('menu: links de Reels e Explorar somem; o resto fica', () => {
  test('Reels e Explorar do menu ficam escondidos', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await expect(pagina.locator('nav a[href="/reels/"]')).toBeHidden();
    await expect(pagina.locator('nav a[href="/explore/"]:not([aria-label])')).toBeHidden();
  });

  test('pesquisa, Stories, Direct e parecidas continuam visíveis', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await expect(pagina.locator('nav a[href="/explore/search/"]')).toBeVisible();
    await expect(pagina.locator('a[aria-label="Pesquisar e explorar"]')).toBeVisible();
    await expect(pagina.locator('nav a[href="/direct/inbox/"]')).toBeVisible();
    await expect(pagina.locator('a[href="/stories/usuario/123/"]')).toBeVisible();
    await expect(pagina.locator('nav a[href="/stories/navstory/1/"]')).toBeVisible();
    await expect(pagina.locator('#parecidos a[href="/explore/tags/gatos/"]')).toBeVisible();
    for (const caminho of PARECIDAS) {
      await expect(pagina.locator(`#parecidos a[href="${caminho}"]`)).toBeVisible();
    }
  });
});

test.describe('clique em link bloqueado não navega', () => {
  test('clique (mesmo escondido) no Reels do menu não abre /reels/', async ({ contexto, registro }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.evaluate(() => document.querySelector('nav a[href="/reels/"]').click());
    await expect(pagina).toHaveURL(FEED);
    expect(registro.servidas.filter(ehRotaBloqueada)).toEqual([]);
  });
});

test.describe('navegação interna da SPA para rota bloqueada volta ao feed', () => {
  test('botão SPA para Reels (sem link) volta ao feed pelo DOM', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.locator('#btn-reels').click();
    await expect(pagina).toHaveURL(FEED);
  });

  test('botão SPA para Explorar (sem link) volta ao feed pelo DOM', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.locator('#btn-explorar').click();
    await expect(pagina).toHaveURL(FEED);
  });

  test('history.pushState nativo para /reels/ volta ao feed', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.evaluate(() => history.pushState({}, '', '/reels/'));
    await expect(pagina).toHaveURL(FEED);
  });

  test('history.pushState nativo para /explore/ volta ao feed', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.evaluate(() => history.pushState({}, '', '/explore/'));
    await expect(pagina).toHaveURL(FEED);
  });
});

test.describe('links de pesquisa e Stories', () => {
  test('link de pesquisa /explore/search/ abre normalmente', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.locator('nav a[href="/explore/search/"]').click();
    await expect(pagina).toHaveURL('https://www.instagram.com/explore/search/');
  });

  test('link de pesquisa com rótulo "Pesquisar" para /explore/ é liberado no clique, mas o guard de rota leva ao feed (limite conhecido)', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.locator('a[aria-label="Pesquisar e explorar"]').click();
    await expect(pagina).toHaveURL(FEED);
  });

  test('story abre normalmente', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.locator('a[href="/stories/usuario/123/"]').click();
    await expect(pagina).toHaveURL('https://www.instagram.com/stories/usuario/123/');
  });
});

test.describe('link bloqueado reaproveitado pela SPA', () => {
  test('link de Reel some; ao trocar o href para Stories, volta a aparecer', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    const link = pagina.locator('#reaproveitado');
    await expect(link).toBeHidden();
    await pagina.locator('#btn-reaproveitar').click();
    await expect(link).toHaveAttribute('href', '/stories/reuso/9/');
    await expect(link).toBeVisible();
  });
});
