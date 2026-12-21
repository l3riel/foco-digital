'use strict';

const { test, expect } = require('./fixtures.js');

const INICIO = 'https://www.youtube.com/';
const SHORTS_DIRETOS = ['/shorts/abc123', '/shorts/', '/shorts/abc?feature=share'];

// Nada pode sair para a rede real: o que não foi simulado é abortado e aparece aqui.
test.afterEach(({ registro }) => {
  expect(registro.externas, 'requisições fora da simulação').toEqual([]);
});

test.describe('Y1: rota direta de Shorts não abre', () => {
  for (const caminho of SHORTS_DIRETOS) {
    test(`${caminho} vai para o início e nunca é servido`, async ({ contexto, registro }) => {
      const pagina = await contexto.newPage();
      await pagina.goto(`https://www.youtube.com${caminho}`);
      await expect(pagina).toHaveURL(INICIO);
      expect(registro.servidas.filter((p) => /\/shorts(\/|$)/i.test(p))).toEqual([]);
    });
  }

  test('m.youtube.com/shorts/ volta ao início do próprio m.youtube.com', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto('https://m.youtube.com/shorts/abc');
    await expect(pagina).toHaveURL('https://m.youtube.com/');
  });

  test('vídeo comum e aba de canal continuam abrindo', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto('https://www.youtube.com/watch?v=abc');
    await expect(pagina).toHaveURL('https://www.youtube.com/watch?v=abc');
    await pagina.goto('https://www.youtube.com/@canal/videos');
    await expect(pagina.locator('#rota')).toHaveText('Rota: /@canal/videos');
  });
});

test.describe('Y2: blocos de Shorts somem, o resto fica', () => {
  test('menu, prateleiras, Shorts soltos e a aba do canal ficam ocultos', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(INICIO);
    for (const id of ['guia-shorts', 'mini-shorts', 'secao-shorts', 'short-solto', 'prateleira-busca', 'aba-shorts']) {
      await expect(pagina.locator(`#${id}`), `#${id} deveria sumir`).toBeHidden();
    }
    for (const id of ['guia-inicio', 'guia-inscricoes', 'video-comum', 'resultado-comum', 'aba-videos']) {
      await expect(pagina.locator(`#${id}`), `#${id} deveria aparecer`).toBeVisible();
    }
  });
});

test.describe('Y3: navegação interna para Shorts volta ao início', () => {
  test('clique na SPA para um Short cai no início', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(INICIO);
    await pagina.click('#btn-shorts');
    await expect(pagina).toHaveURL(INICIO);
    await expect(pagina.locator('#rota')).toHaveText('Rota: /');
  });

  test('clique na SPA para um vídeo comum abre normalmente', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(INICIO);
    await pagina.click('#btn-video');
    await expect(pagina).toHaveURL('https://www.youtube.com/watch?v=xyz');
  });
});

test.describe('Y4: Instagram não é afetado pelo YouTube', () => {
  test('/shorts/ no Instagram não é redirecionado pela regra do YouTube', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto('https://www.instagram.com/shorts/abc/');
    await expect(pagina.locator('#rota')).toHaveText('Rota: /shorts/abc/');
  });
});
