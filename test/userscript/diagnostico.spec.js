'use strict';

const fs = require('node:fs');
const { test, expect, USERSCRIPT, USERSCRIPT_DIAGNOSTICO } = require('./fixtures.js');

const FEED = 'https://www.instagram.com/';
const CHAVE = 'foco-digital:diag';
const VERSAO = '0.1.1-diag.3';
const ETAPAS_PERMITIDAS = [
  'executou-loading', 'executou-tardia', 'rota-reels', 'rota-explorar', 'rota-outra',
  'tentado-carga', 'tentado-spa', 'chegou-raiz', 'chegou-outra', 'nao-mudou',
];

// Mesmo controle do userscript.spec.js: nada pode sair para a rede real.
test.afterEach(({ registro }) => {
  expect(registro.externas, 'requisições fora da simulação').toEqual([]);
});

const chaveBruta = (pagina) =>
  pagina.evaluate((chave) => sessionStorage.getItem(chave), CHAVE);

const chaveLida = async (pagina) => {
  const bruta = await chaveBruta(pagina);
  return bruta === null ? null : JSON.parse(bruta);
};

const selo = (pagina) => pagina.locator('#foco-digital-diag');

test.describe('sem o parâmetro e sem chave: nada acontece', () => {
  test('nenhum selo, nenhuma escrita na sessão', async ({ contextoDiagnostico }) => {
    const pagina = await contextoDiagnostico.newPage();
    await pagina.goto(FEED);
    await expect(selo(pagina)).toHaveCount(0);
    expect(await chaveBruta(pagina)).toBeNull();
  });

  test('build normal ignora o parâmetro: sem selo e sem chave', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    await pagina.goto(`${FEED}?foco-diag=1`);
    await expect(selo(pagina)).toHaveCount(0);
    expect(await chaveBruta(pagina)).toBeNull();
  });
});

test.describe('controle com ?foco-diag=1 na raiz', () => {
  test('mostra o selo com a versão e registra só códigos fixos', async ({ contextoDiagnostico }) => {
    const pagina = await contextoDiagnostico.newPage();
    await pagina.goto(`${FEED}?foco-diag=1`);
    await expect(selo(pagina)).toContainText(VERSAO);
    await expect(selo(pagina)).toContainText('rota: outra');
    await expect(pagina).toHaveURL(`${FEED}?foco-diag=1`);
    const dado = await chaveLida(pagina);
    expect(Object.keys(dado).sort()).toEqual(['etapas', 't', 'v']);
    expect(dado.v).toBe(1);
    expect(typeof dado.t).toBe('number');
    expect(dado.etapas.every((etapa) => ETAPAS_PERMITIDAS.includes(etapa))).toBe(true);
    expect(dado.etapas).toEqual(['executou-loading', 'rota-outra']);
  });

  test('o selo não mostra caminho, busca nem host', async ({ contextoDiagnostico }) => {
    const pagina = await contextoDiagnostico.newPage();
    await pagina.goto(`${FEED}?foco-diag=1`);
    await expect(selo(pagina)).toBeVisible();
    const texto = await selo(pagina).innerText();
    expect(texto).not.toMatch(/instagram|foco-diag|\/|\?/);
  });

  test('selo cabe em 390 px de largura', async ({ contextoDiagnostico }) => {
    const pagina = await contextoDiagnostico.newPage();
    await pagina.setViewportSize({ width: 390, height: 844 });
    await pagina.goto(`${FEED}?foco-diag=1`);
    const caixa = await selo(pagina).boundingBox();
    expect(caixa.x).toBeGreaterThanOrEqual(0);
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(390);
  });
});

test.describe('redirecionamento com a trilha completa', () => {
  for (const [caminho, rotulo] of [['/reels/', 'rota: reels'], ['/explore/', 'rota: explorar']]) {
    test(`${caminho}?foco-diag=1 volta ao feed e fecha em chegou à raiz`, async ({ contextoDiagnostico }) => {
      const pagina = await contextoDiagnostico.newPage();
      await pagina.goto(`https://www.instagram.com${caminho}?foco-diag=1`);
      await expect(pagina).toHaveURL(FEED);
      await expect(selo(pagina)).toContainText(rotulo);
      await expect(selo(pagina)).toContainText('tentado(carga)');
      await expect(selo(pagina)).toContainText('→ chegou à raiz');
      // Resultado final: a chave é apagada.
      expect(await chaveBruta(pagina)).toBeNull();
    });
  }

  test('tentativa pela SPA (tentado-spa) também fecha em chegou à raiz', async ({ contextoDiagnostico }) => {
    const pagina = await contextoDiagnostico.newPage();
    await pagina.goto(`${FEED}?foco-diag=1`);
    await pagina.locator('#btn-reels').click({ noWaitAfter: true });
    await expect(pagina).toHaveURL(FEED);
    await expect(selo(pagina)).toContainText('tentado(spa)');
    await expect(selo(pagina)).toContainText('→ chegou à raiz');
    expect(await chaveBruta(pagina)).toBeNull();
  });
});

test.describe('tentativa pela SPA registra a rota atual', () => {
  for (const [caminho, rotulo] of [['/reels/', 'rota: reels'], ['/explore/', 'rota: explorar']]) {
    test(`pushState para ${caminho} grava "${rotulo}" antes de "tentado(spa)"`, async ({ contextoDiagnostico }) => {
      const pagina = await contextoDiagnostico.newPage();
      await pagina.goto(`${FEED}?foco-diag=1`);
      await pagina.evaluate((destino) => history.pushState({}, '', destino), caminho);
      await expect(selo(pagina)).toContainText('tentado(spa)');
      await expect(selo(pagina)).toContainText('→ chegou à raiz');
      const texto = await selo(pagina).innerText();
      expect(texto.indexOf(rotulo)).toBeGreaterThanOrEqual(0);
      expect(texto.indexOf(rotulo)).toBeLessThan(texto.indexOf('tentado(spa)'));
      expect(await chaveBruta(pagina)).toBeNull();
    });
  }
});

test.describe('chegada: raiz ou outra rota, sem caminho', () => {
  test('tentado-carga seguido de outra rota diz "chegou a outra rota", nunca "raiz"', async ({ contextoDiagnostico }) => {
    const pagina = await contextoDiagnostico.newPage();
    await pagina.goto(FEED);
    const semeada = JSON.stringify({ v: 1, t: Date.now(), etapas: ['executou-loading', 'rota-reels', 'tentado-carga'] });
    await pagina.evaluate(([chave, valor]) => sessionStorage.setItem(chave, valor), [CHAVE, semeada]);
    await pagina.goto('https://www.instagram.com/accounts/login/');
    await expect(selo(pagina)).toContainText('→ chegou a outra rota');
    const texto = await selo(pagina).innerText();
    expect(texto).not.toContain('raiz');
    expect(texto).not.toMatch(/\/|login|accounts/);
    // Resultado final: a chave é apagada, sem caminho gravado em nenhum momento.
    expect(await chaveBruta(pagina)).toBeNull();
  });
});

test.describe('redirecionamento que não acontece', () => {
  test('nao-mudou 1500 ms depois, ainda em rota bloqueada, e apaga a chave', async ({ contextoDiagnostico }) => {
    const pagina = await contextoDiagnostico.newPage();
    await pagina.goto(`${FEED}?foco-diag=1`);
    // 204 cancela o location.replace. Na SPA a página já está montada e continua como está, em /reels/.
    // (Numa carga direta a cancelada deixa o documento vazio, sem <html> para o selo.)
    await pagina.route(FEED, (rota) => rota.fulfill({ status: 204, body: '' }));
    await pagina.locator('#btn-reels').click({ noWaitAfter: true });
    await expect(selo(pagina)).toContainText('tentado(spa)');
    await expect(selo(pagina)).toContainText('ainda bloqueada após 1,5 s', { timeout: 10000 });
    await expect(pagina).toHaveURL(/\/reels\//);
    expect(await chaveBruta(pagina)).toBeNull();
  });
});

test.describe('chave de sessão: validade e expiração', () => {
  test('chave com mais de 60 s é ignorada na carga seguinte', async ({ contextoDiagnostico }) => {
    const pagina = await contextoDiagnostico.newPage();
    await pagina.goto(FEED);
    const antiga = JSON.stringify({ v: 1, t: Date.now() - 61000, etapas: ['tentado-carga'] });
    await pagina.evaluate(([chave, valor]) => sessionStorage.setItem(chave, valor), [CHAVE, antiga]);
    await pagina.reload();
    await expect(selo(pagina)).toHaveCount(0);
    // Inativo: não apaga nem escreve.
    expect(await chaveBruta(pagina)).toBe(antiga);
  });

  test('chave válida sem parâmetro continua a trilha (sem chegar ao feed de novo)', async ({ contextoDiagnostico }) => {
    const pagina = await contextoDiagnostico.newPage();
    await pagina.goto(`${FEED}?foco-diag=1`);
    await pagina.goto('https://www.instagram.com/explore/');
    await expect(pagina).toHaveURL(FEED);
    await expect(selo(pagina)).toContainText('rota: explorar');
  });

  test('sem resultado final, a chave expira em 60 s e o selo sai', async ({ contextoDiagnostico }) => {
    // Espera real: o clock do Playwright não controla o timer do userscript (o script entra antes do relógio falso).
    test.setTimeout(90000);
    const pagina = await contextoDiagnostico.newPage();
    await pagina.goto(`${FEED}?foco-diag=1`);
    await expect(selo(pagina)).toContainText(VERSAO);
    await expect(selo(pagina)).toHaveCount(0, { timeout: 70000 });
    expect(await chaveBruta(pagina)).toBeNull();
  });
});

test.describe('build de diagnóstico: o bloqueio continua igual', () => {
  for (const caminho of ['/reels/', '/reels/?utm=1', '/explore/', '/explore/?a=1']) {
    test(`${caminho} volta ao feed`, async ({ contextoDiagnostico }) => {
      const pagina = await contextoDiagnostico.newPage();
      await pagina.goto(`https://www.instagram.com${caminho}`);
      await expect(pagina).toHaveURL(FEED);
    });
  }

  for (const caminho of ['/explore/search/', '/explore/tags/gatos/', '/explorer/']) {
    test(`${caminho} abre e permanece, sem selo de bloqueio`, async ({ contextoDiagnostico }) => {
      const pagina = await contextoDiagnostico.newPage();
      await pagina.goto(`https://www.instagram.com${caminho}`);
      await expect(pagina).toHaveURL(`https://www.instagram.com${caminho}`);
      await expect(pagina.locator('#rota')).toContainText('Rota:');
      await expect(selo(pagina)).toHaveCount(0);
    });
  }
});

test.describe('gancho do build', () => {
  test('só o build de diagnóstico tem as marcações de tentativa', () => {
    const diagnostico = fs.readFileSync(USERSCRIPT_DIAGNOSTICO, 'utf8');
    const normal = fs.readFileSync(USERSCRIPT, 'utf8');
    expect(diagnostico).toContain("diagMarcar('tentado-carga'); location.replace(FEED);");
    expect(diagnostico).toContain("diagMarcar('tentado-spa'); location.replace(FEED);");
    expect(normal).not.toContain('diagMarcar');
    expect(normal).not.toContain('foco-digital-diag');
  });
});
