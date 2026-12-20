'use strict';

const { test, expect } = require('./fixtures.js');

const FEED = 'https://www.instagram.com/';

// Nada pode sair para a rede real: o que não foi simulado é abortado e aparece aqui.
test.afterEach(({ registro }) => {
  expect(registro.externas, 'requisições fora da simulação').toEqual([]);
});

test.describe('Stories preservados na faixa e no menu', () => {
  test('faixa de Stories e seus links/botões ficam visíveis', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    const faixa = pagina.getByRole('list', { name: 'Stories' });
    await expect(faixa).toBeVisible();
    await expect(faixa.getByRole('link', { name: 'Story usuario' })).toBeVisible();
    await expect(faixa.getByRole('button', { name: 'Story de outra' })).toBeVisible();
  });

  test('clicar em Story da faixa chega a /stories/usuario/123/ e permanece', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.getByRole('list', { name: 'Stories' }).getByRole('link', { name: 'Story usuario' }).click();
    await expect(pagina).toHaveURL('https://www.instagram.com/stories/usuario/123/');
    await expect(pagina.locator('#rota')).toHaveText('Rota: /stories/usuario/123/');
  });

  test('botão de Story da faixa navega pela SPA e permanece em /stories/', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await pagina.getByRole('button', { name: 'Story de outra' }).click();
    await expect(pagina).toHaveURL('https://www.instagram.com/stories/outra/456/');
    await expect(pagina.locator('#rota')).toHaveText('Rota: /stories/outra/456/');
  });

  test('Story no menu fica visível enquanto Explorar e Reels do menu ficam escondidos', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await expect(pagina.getByRole('link', { name: 'Story no menu' })).toBeVisible();
    await expect(pagina.locator('nav a[href="/reels/"]')).toBeHidden();
    await expect(pagina.locator('nav a[href="/explore/"]:not([aria-label])')).toBeHidden();
  });

  test('rota direta de Stories abre e permanece', async ({ contexto, registro }) => {
    const pagina = await contexto.newPage();
    await pagina.goto('https://www.instagram.com/stories/usuario/123/');
    await expect(pagina).toHaveURL('https://www.instagram.com/stories/usuario/123/');
    expect(registro.servidas).toContain('/stories/usuario/123/');
  });
});

test.describe('Explorar: pesquisa e subrotas liberadas', () => {
  test('/explore/search/ abre e permanece', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto('https://www.instagram.com/explore/search/');
    await expect(pagina).toHaveURL('https://www.instagram.com/explore/search/');
    await expect(pagina.locator('#rota')).toHaveText('Rota: /explore/search/');
  });

  test('/explore/tags/gatos/ abre e permanece', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto('https://www.instagram.com/explore/tags/gatos/');
    await expect(pagina).toHaveURL('https://www.instagram.com/explore/tags/gatos/');
    await expect(pagina.locator('#rota')).toHaveText('Rota: /explore/tags/gatos/');
  });

  test('link de busca que aponta para /explore/ continua visível (limite documentado)', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(FEED);
    await expect(pagina.getByRole('link', { name: 'Pesquisar e explorar' })).toBeVisible();
  });
});
