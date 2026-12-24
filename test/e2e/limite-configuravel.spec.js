'use strict';

// Limite diário configurável (engrenagem do cronômetro) com a extensão real e o Instagram simulado.
// A config e o estado ficam em chrome.storage.local; os testes leem e gravam pelo mundo isolado (CDP).
const { test, expect } = require('./fixtures.js');
const L = require('../../src/limites.js');
const { servirFeed } = require('./feed-simulador.js');

const FEED = 'https://www.instagram.com/';
const EXPLORAR = 'https://www.instagram.com/explore/';
const CRONOMETRO = '#foco-digital-cronometro';
const ENGRENAGEM = `${CRONOMETRO} .foco-digital-cronometro__engrenagem`;
const PAINEL = '#foco-digital-cronometro-painel';
const MENSAGEM = `${CRONOMETRO} .foco-digital-cronometro__mensagem`;
const AMANHA = `${CRONOMETRO} .foco-digital-cronometro__amanha`;
const LIMITE = `${CRONOMETRO} .foco-digital-cronometro__limite`;
const AVISO = '#foco-digital-aviso';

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

const gravar = (pagina, chave, valor) =>
  noMundoDaExtensao(pagina, `chrome.storage.local.set({ ${chave}: ${JSON.stringify(valor)} }).then(() => true)`);
const ler = (pagina, chave) =>
  noMundoDaExtensao(pagina, `chrome.storage.local.get('${chave}').then((r) => r['${chave}'] ?? null)`);
const gravarUso = (pagina, segundos) => gravar(pagina, L.CHAVE_ARMAZENAMENTO, { ...L.estadoNovo(), segundos });
const lerConfig = (pagina) => ler(pagina, L.CHAVE_CONFIG);

const adiantarRelogio = (pagina, ms) =>
  noMundoDaExtensao(
    pagina,
    `(() => {
      const Original = Date;
      globalThis.Date = class extends Original {
        constructor(...args) { if (args.length === 0) super(Original.now() + ${ms}); else super(...args); }
        static now() { return Original.now() + ${ms}; }
      };
      return true;
    })()`,
  );

const amanha = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return L.dataLocal(d);
};

const opcao = (pagina, minutos) => pagina.locator(`${PAINEL} [data-foco-minutos="${minutos}"]`);

async function abrir(contexto, url = FEED) {
  const pagina = await contexto.newPage();
  await pagina.goto(url);
  await expect(pagina.locator(`${CRONOMETRO}[data-foco-visivel]`)).toHaveCount(1);
  return pagina;
}

async function abrirPainel(pagina) {
  await pagina.locator(ENGRENAGEM).click();
  await expect(pagina.locator(PAINEL)).toBeVisible();
}

async function escolher(pagina, minutos) {
  if (!(await pagina.locator(PAINEL).isVisible())) await abrirPainel(pagina);
  await opcao(pagina, minutos).click();
}

test.describe('Limite diário configurável', () => {
  for (const [nome, url] of [['"/"', FEED], ['/explore/', EXPLORAR]]) {
    test(`em ${nome}: a engrenagem abre o painel e diminuir para 5 vale na hora`, async ({ contexto, registro }) => {
      await servirFeed(contexto, registro);
      const pagina = await abrir(contexto, url);
      await expect(pagina.locator(LIMITE)).toHaveText('de 30:00');
      await expect(pagina.locator(ENGRENAGEM)).toHaveAttribute('aria-expanded', 'false');
      await expect(pagina.locator(PAINEL)).toBeHidden();

      await abrirPainel(pagina);
      await expect(pagina.locator(ENGRENAGEM)).toHaveAttribute('aria-expanded', 'true');
      await expect(pagina.getByRole('dialog', { name: 'Limite diário' })).toBeVisible();
      await expect(pagina.locator(`${PAINEL} [role="radio"]`)).toHaveCount(5);
      await expect(opcao(pagina, 30)).toHaveAttribute('aria-checked', 'true');
      await expect(opcao(pagina, 30)).toBeFocused();

      await opcao(pagina, 5).click();
      await expect(pagina.locator(LIMITE)).toHaveText('de 05:00');
      await expect(pagina.locator(MENSAGEM)).toHaveText('Limite de hoje: 5 min.');
      await expect(opcao(pagina, 5)).toHaveAttribute('aria-checked', 'true');
      await expect(pagina.locator(AVISO)).toHaveCount(0);
      expect(await lerConfig(pagina)).toEqual({ minutos: 5, pendente: null });
    });

    test(`em ${nome}: diminuir com o uso já acima cobre com o aviso na hora, sem perder os segundos`, async ({ contexto, registro }) => {
      await servirFeed(contexto, registro);
      const pagina = await abrir(contexto, url);
      await gravarUso(pagina, 600);
      await expect(pagina.locator(`${CRONOMETRO} [data-foco-digito="1"]`).first()).toBeAttached();
      await expect(pagina.locator(AVISO)).toHaveCount(0);
      await escolher(pagina, 5);
      await expect(pagina.getByRole('alertdialog', { name: 'Seu tempo de Instagram de hoje acabou' })).toBeVisible();
      await expect(pagina.locator(LIMITE)).toHaveText('de 05:00');
      await pagina.waitForTimeout(6500);
      expect((await ler(pagina, L.CHAVE_ARMAZENAMENTO)).segundos).toBeGreaterThanOrEqual(600);
    });
  }

  test('aumentar fica para amanhã: o limite de hoje não muda e o pendente é gravado', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await escolher(pagina, 10);
    await expect(pagina.locator(LIMITE)).toHaveText('de 10:00');
    await escolher(pagina, 20);
    await expect(pagina.locator(MENSAGEM)).toHaveText('20 min passa a valer amanhã. Hoje continua 10 min.');
    await expect(pagina.locator(AMANHA)).toHaveText('Amanhã: 20 min');
    await expect(pagina.locator(LIMITE)).toHaveText('de 10:00');
    await expect(opcao(pagina, 10)).toHaveAttribute('aria-checked', 'true');
    await expect(opcao(pagina, 20)).toHaveAttribute('data-foco-pendente', '');
    await expect(opcao(pagina, 20)).toHaveAttribute('data-foco-amanha', '');
    expect(await lerConfig(pagina)).toEqual({ minutos: 10, pendente: { minutos: 20, aPartirDe: amanha() } });

    // Escolher o valor de hoje cancela o aumento.
    await opcao(pagina, 10).click();
    await expect(pagina.locator(AMANHA)).toHaveText('');
    expect(await lerConfig(pagina)).toEqual({ minutos: 10, pendente: null });
  });

  test('no dia seguinte o aumento passa a valer e a config é promovida', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await escolher(pagina, 5);
    await escolher(pagina, 15);
    await expect(pagina.locator(AMANHA)).toHaveText('Amanhã: 15 min');
    await adiantarRelogio(pagina, 24 * 60 * 60 * 1000);
    await expect(pagina.locator(LIMITE)).toHaveText('de 15:00');
    await expect.poll(() => lerConfig(pagina)).toEqual({ minutos: 15, pendente: null });
  });

  test('setas andam sem escolher; Escape fecha e devolve o foco à engrenagem', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await abrirPainel(pagina);
    await pagina.keyboard.press('ArrowLeft');
    await expect(opcao(pagina, 20)).toBeFocused();
    await expect(opcao(pagina, 30)).toHaveAttribute('aria-checked', 'true');
    await pagina.keyboard.press('Escape');
    await expect(pagina.locator(PAINEL)).toBeHidden();
    await expect(pagina.locator(ENGRENAGEM)).toHaveAttribute('aria-expanded', 'false');
    await expect(pagina.locator(ENGRENAGEM)).toBeFocused();
    expect(await lerConfig(pagina)).toBeNull();
  });

  test('no Explorar a pesquisa continua funcionando com o painel aberto', async ({ contexto, registro }) => {
    await servirFeed(contexto, registro);
    const pagina = await abrir(contexto, EXPLORAR);
    await abrirPainel(pagina);
    const caixa = pagina.locator('main input');
    await caixa.click();
    await expect(caixa).toBeFocused();
    await expect(pagina.locator(PAINEL)).toBeHidden();
    await caixa.pressSequentially('conta');
    await expect(caixa).toHaveValue('conta');
    await expect(pagina.locator('main .resultados')).toBeVisible();
    await expect(pagina.locator(CRONOMETRO)).toBeHidden();
    await caixa.fill('');
    await caixa.blur();
    await expect(pagina.locator(CRONOMETRO)).toBeVisible();
    await expect(pagina.locator(PAINEL)).toBeHidden();
    await abrirPainel(pagina);
  });

  test('recarregar a página mantém o limite e o pendente', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await escolher(pagina, 10);
    await escolher(pagina, 30);
    await expect(pagina.locator(AMANHA)).toHaveText('Amanhã: 30 min');
    await pagina.reload();
    await expect(pagina.locator(LIMITE)).toHaveText('de 10:00');
    await abrirPainel(pagina);
    await expect(opcao(pagina, 10)).toHaveAttribute('aria-checked', 'true');
    await expect(pagina.locator(AMANHA)).toHaveText('Amanhã: 30 min');
    expect(await lerConfig(pagina)).toEqual({ minutos: 10, pendente: { minutos: 30, aPartirDe: amanha() } });
  });

  test('config corrompida no armazenamento vale 30 min', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await gravar(pagina, L.CHAVE_CONFIG, { minutos: 5 });
    await expect(pagina.locator(LIMITE)).toHaveText('de 05:00');
    await gravar(pagina, L.CHAVE_CONFIG, { minutos: 999, pendente: 'x' });
    await expect(pagina.locator(LIMITE)).toHaveText('de 30:00');
  });
});

test.describe('Tentativas de burlar o limite', () => {
  test('outra aba, troca de aba e recarga não mudam o limite; diminuir vale nas duas', async ({ contexto }) => {
    const a = await abrir(contexto);
    await escolher(a, 10);
    await escolher(a, 30);
    const b = await abrir(contexto);
    await expect(b.locator(LIMITE)).toHaveText('de 10:00');
    await a.bringToFront();
    await expect(a.locator(LIMITE)).toHaveText('de 10:00');
    await a.reload();
    await b.reload();
    await expect(a.locator(LIMITE)).toHaveText('de 10:00');
    await expect(b.locator(LIMITE)).toHaveText('de 10:00');
    await b.bringToFront();
    await escolher(b, 5);
    await expect(a.locator(LIMITE)).toHaveText('de 05:00');
    expect(await lerConfig(a)).toEqual({ minutos: 5, pendente: null });
  });

  test('com o tempo esgotado a engrenagem fica inacessível e um aumento não desbloqueia', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await escolher(pagina, 5);
    await pagina.keyboard.press('Escape');
    const engrenagem = await pagina.locator(ENGRENAGEM).boundingBox();
    await gravarUso(pagina, 300);
    await expect(pagina.locator(AVISO)).toBeVisible();

    await pagina.mouse.click(engrenagem.x + engrenagem.width / 2, engrenagem.y + engrenagem.height / 2);
    await pagina.locator(ENGRENAGEM).evaluate((n) => n.click());
    await pagina.keyboard.press('Enter');
    await expect(pagina.locator(PAINEL)).toBeHidden();

    // Mesmo que o aumento seja gravado (por outra aba, por exemplo), hoje segue bloqueado.
    const config = L.escolherLimite({ minutos: 5, pendente: null }, 30).config;
    await gravar(pagina, L.CHAVE_CONFIG, config);
    await pagina.waitForTimeout(1500);
    await expect(pagina.locator(AVISO)).toBeVisible();
    await pagina.reload();
    await expect(pagina.locator(AVISO)).toBeVisible();
    await expect(pagina.locator(LIMITE)).toHaveText('de 05:00');
  });

  test('painel aberto quando o tempo acaba: o clique programático numa opção não aumenta o de hoje', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await escolher(pagina, 5);
    await gravarUso(pagina, 300);
    await expect(pagina.locator(AVISO)).toBeVisible();
    await expect(pagina.locator(PAINEL)).toBeHidden();
    await opcao(pagina, 30).evaluate((n) => n.click());
    await pagina.waitForTimeout(1500);
    await expect(pagina.locator(AVISO)).toBeVisible();
    await expect(pagina.locator(LIMITE)).toHaveText('de 05:00');
    expect((await lerConfig(pagina)).minutos).toBe(5);
  });
});
