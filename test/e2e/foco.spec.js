'use strict';

const { test, expect } = require('./fixtures.js');

const FEED = 'https://www.instagram.com/';
const ROTAS_COMUNS = ['/', '/direct/inbox/', '/p/ABC/', '/stories/usuario/123/', '/usuario/'];
const ROTAS_REELS = ['/reels/', '/reels/?utm=1', '/reel/ABC123/'];
const ROTAS_EXPLORAR = ['/explore/', '/explore/?a=1'];
// Subrotas do Explorar (pesquisa e tags) continuam abertas.
const ROTAS_EXPLORAR_LIBERADAS = ['/explore/search/', '/explore/search/?q=gatos', '/explore/tags/gatos/'];

// Nada pode sair para a rede real: o que não foi simulado é abortado e aparece aqui.
test.afterEach(({ registro }) => {
  expect(registro.externas, 'requisições fora da simulação').toEqual([]);
});

test.describe('A1: rota direta de Reels não abre', () => {
  for (const caminho of ROTAS_REELS) {
    test(`${caminho} vai para o feed e nunca é servido`, async ({ contexto, registro }) => {
      const pagina = await contexto.newPage();
      await pagina.goto(`https://www.instagram.com${caminho}`);
      await expect(pagina).toHaveURL(FEED);
      expect(registro.servidas.filter((p) => /^\/reels?(\/|$)/i.test(p))).toEqual([]);
    });
  }
});

test.describe('A1b: rota direta da grade do Explorar não abre', () => {
  for (const caminho of ROTAS_EXPLORAR) {
    test(`${caminho} vai para o feed e nunca é servido`, async ({ contexto, registro }) => {
      const pagina = await contexto.newPage();
      await pagina.goto(`https://www.instagram.com${caminho}`);
      await expect(pagina).toHaveURL(FEED);
      expect(registro.servidas.filter((p) => /^\/explore\/?$/i.test(p))).toEqual([]);
    });
  }

  for (const caminho of ROTAS_EXPLORAR_LIBERADAS) {
    test(`${caminho} abre e permanece (pesquisa e tags)`, async ({ contexto }) => {
      const pagina = await contexto.newPage();
      await pagina.goto(`https://www.instagram.com${caminho}`);
      await expect(pagina).toHaveURL(`https://www.instagram.com${caminho}`);
      await expect(pagina.locator('#rota')).toHaveText(`Rota: ${caminho.split('?')[0]}`);
    });
  }
});

test.describe('A2: navegação interna para Reels volta ao feed', () => {
  test('clique na SPA para Reels cai no feed, e voltar/avançar funcionam', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto('https://www.instagram.com/direct/inbox/');
    await pagina.click('#btn-reels');

    await expect(pagina).toHaveURL(FEED);
    await expect(pagina.locator('#rota')).toHaveText('Rota: /');

    await pagina.goBack();
    await expect(pagina).toHaveURL('https://www.instagram.com/direct/inbox/');
    await expect(pagina.locator('#rota')).toHaveText('Rota: /direct/inbox/');

    await pagina.goForward();
    await expect(pagina).toHaveURL(FEED);
  });
});

test.describe('A3: rotas não-Reels preservadas e links de Reels/Explorar escondidos', () => {
  for (const caminho of ROTAS_COMUNS) {
    test(`${caminho} abre sem redirecionamento`, async ({ contexto }) => {
      const pagina = await contexto.newPage();
      await pagina.goto(`https://www.instagram.com${caminho}`);
      await expect(pagina).toHaveURL(`https://www.instagram.com${caminho}`);
      await expect(pagina.locator('#rota')).toHaveText(`Rota: ${caminho}`);
    });
  }

  test('navegação SPA para Explorar (#btn-explorar) cai no feed', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.click('#btn-explorar');
    await expect(pagina).toHaveURL(FEED);
    await expect(pagina.locator('#rota')).toHaveText('Rota: /');
  });

  test('link de Reels e Explorar do menu ficam escondidos; links de busca continuam visíveis', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await expect(pagina.locator('a[href="/reels/"]')).toHaveCount(1);
    await expect(pagina.locator('a[href="/reels/"]')).toBeHidden();
    await expect(pagina.locator('nav a[href="/explore/"]:not([aria-label])')).toHaveCount(1);
    await expect(pagina.locator('nav a[href="/explore/"]:not([aria-label])')).toBeHidden();
    await expect(pagina.getByRole('link', { name: 'Pesquisar', exact: true })).toBeVisible();
    await expect(pagina.getByRole('link', { name: 'Pesquisa', exact: true })).toBeVisible();
    await expect(pagina.getByRole('link', { name: 'Pesquisar e explorar' })).toBeVisible();
    await expect(pagina.getByRole('link', { name: 'Direct', exact: true })).toBeVisible();
  });

  test('links parecidos com Reels e Explorar continuam visíveis', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    for (const href of ['/reelsx/', '/usuario/reels/', '/explorer/', '/explore_x/', '/explore/tags/gatos/']) {
      await expect(pagina.locator(`a[href="${href}"]`)).toBeVisible();
    }
  });

  test('link reaproveitado reaparece quando a SPA troca o href para Stories', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await expect(pagina.locator('#reaproveitado')).toBeHidden();
    await pagina.click('#btn-reaproveitar');
    await expect(pagina.locator('#reaproveitado')).toHaveAttribute('href', '/stories/reuso/9/');
    await expect(pagina.locator('#reaproveitado')).toBeVisible();
  });

  test('link de Reels inserido depois do carregamento também fica escondido', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.evaluate(() => {
      const link = document.createElement('a');
      link.href = '/reel/XYZ789/';
      link.textContent = 'Reel novo';
      document.querySelector('nav').appendChild(link);
    });
    await expect(pagina.locator('a[href="/reel/XYZ789/"]')).toBeHidden();
  });
});
