'use strict';

// Limites diários (5 stories e 30 min) com a extensão real e o Instagram simulado.
// O estado fica em chrome.storage.local; os testes o gravam e leem pelo mundo isolado do content script
// (CDP), porque o page.clock do Playwright só mexe no mundo da página, não no do content script.
// Como o relógio do content script é o real, os testes de tempo gravam o estado perto do limite e esperam
// poucos segundos. Aba oculta e virada do dia são simuladas dentro desse mundo isolado.
const { test, expect } = require('./fixtures.js');
const L = require('../../src/limites.js');

const FEED = 'https://www.instagram.com/';
const DIRECT = 'https://www.instagram.com/direct/inbox/';
const AVISO = '#foco-digital-aviso';

test.afterEach(({ registro }) => {
  expect(registro.externas, 'requisições fora da simulação').toEqual([]);
});

// Roda `expressao` no mundo isolado da extensão nesta página e devolve o resultado.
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

const lerEstado = (pagina) =>
  noMundoDaExtensao(
    pagina,
    `chrome.storage.local.get('${L.CHAVE_ARMAZENAMENTO}').then((r) => r['${L.CHAVE_ARMAZENAMENTO}'] ?? null)`,
  );

// Como se a aba estivesse em segundo plano (o headless não oculta abas de verdade).
const ocultarAba = (pagina, oculta) =>
  noMundoDaExtensao(
    pagina,
    `(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${oculta ? 'hidden' : 'visible'}' });
      document.dispatchEvent(new Event('visibilitychange'));
      return true;
    })()`,
  );

// Adianta o relógio do content script em `ms` (a data local muda, o ritmo dos tiques não).
const adiantarRelogio = (pagina, ms) =>
  noMundoDaExtensao(
    pagina,
    `(() => {
      const Original = globalThis.__DateOriginal || Date;
      globalThis.__DateOriginal = Original;
      globalThis.Date = class extends Original {
        constructor(...args) { if (args.length === 0) super(Original.now() + ${ms}); else super(...args); }
        static now() { return Original.now() + ${ms}; }
      };
      return true;
    })()`,
  );

// Uma navegação de SPA como a do Instagram (pushState na página).
const irPara = (pagina, rota) => pagina.evaluate((r) => navegar(r), rota);

async function abrir(contexto, url = FEED) {
  const pagina = await contexto.newPage();
  await pagina.goto(url);
  return pagina;
}

test.describe('Stories: 5 por dia', () => {
  test('5 stories passam e o 6º diferente é bloqueado com aviso', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    for (const rota of ['/stories/a/1/', '/stories/b/2/', '/stories/c/3/', '/stories/d/4/', '/stories/e/5/']) {
      await irPara(pagina, rota);
      await expect.poll(async () => (await lerEstado(pagina))?.stories.length).toBeGreaterThan(0);
      await expect(pagina.locator(AVISO)).toHaveCount(0);
    }
    expect((await lerEstado(pagina)).stories).toHaveLength(5);

    await irPara(pagina, '/stories/f/6/');
    const aviso = pagina.getByRole('alertdialog');
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText('Você já viu 5 stories hoje');
    await expect(aviso.getByRole('button', { name: 'Voltar ao início' })).toBeFocused();
    const estado = await lerEstado(pagina);
    expect(estado.stories).toHaveLength(5);
    expect(estado.storiesBloqueado).toBe(true);
  });

  test('story repetido não conta de novo', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    for (const rota of ['/stories/a/1/', '/stories/b/2/', '/stories/a/1/', '/stories/b/2/', '/stories/a/1/']) {
      await irPara(pagina, rota);
    }
    await expect.poll(async () => (await lerEstado(pagina))?.stories).toEqual(['a/1', 'b/2']);
    await expect(pagina.locator(AVISO)).toHaveCount(0);
  });

  test('a primeira URL sem ID conta como um story e o ID seguinte, como outro', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await irPara(pagina, '/stories/usuario/');
    await expect.poll(async () => (await lerEstado(pagina))?.stories).toEqual(['usuario']);
    await irPara(pagina, '/stories/usuario/777/');
    await expect.poll(async () => (await lerEstado(pagina))?.stories).toEqual(['usuario', 'usuario/777']);
    await irPara(pagina, '/stories/highlights/9/');
    await expect.poll(async () => (await lerEstado(pagina))?.stories).toEqual(['usuario', 'usuario/777', 'highlights/9']);
  });

  test('recarregar continua bloqueado; "Voltar ao início" leva ao feed e a rota de stories segue barrada', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await gravarEstado(pagina, { stories: ['a', 'b', 'c', 'd', 'e'], storiesBloqueado: true });
    await pagina.goto('https://www.instagram.com/stories/a/1/');
    await expect(pagina.getByRole('alertdialog')).toContainText('Você já viu 5 stories hoje');

    await pagina.reload();
    await expect(pagina.getByRole('alertdialog')).toContainText('Você já viu 5 stories hoje');

    await pagina.getByRole('button', { name: 'Voltar ao início' }).click();
    await expect(pagina).toHaveURL(FEED);
    await expect(pagina.locator(AVISO)).toHaveCount(0);

    await pagina.goto('https://www.instagram.com/stories/qualquer/');
    await expect(pagina.getByRole('alertdialog')).toBeVisible();
  });

  test('Direct abre normalmente com stories bloqueado', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await gravarEstado(pagina, { stories: ['a', 'b', 'c', 'd', 'e'], storiesBloqueado: true });
    await pagina.goto(DIRECT);
    await expect(pagina.locator('#rota')).toHaveText('Rota: /direct/inbox/');
    await pagina.waitForTimeout(1500);
    await expect(pagina.locator(AVISO)).toHaveCount(0);
  });

  test('o aviso some ao sair de /stories/ pela SPA e volta ao entrar de novo', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await gravarEstado(pagina, { stories: ['a', 'b', 'c', 'd', 'e'], storiesBloqueado: true });
    await irPara(pagina, '/stories/a/1/');
    await expect(pagina.getByRole('alertdialog')).toBeVisible();
    await irPara(pagina, '/direct/inbox/');
    await expect(pagina.locator(AVISO)).toHaveCount(0);
    await irPara(pagina, '/stories/z/9/');
    await expect(pagina.getByRole('alertdialog')).toBeVisible();
  });

  test('outra aba bloqueia sozinha quando a primeira atinge o limite', async ({ contexto }) => {
    const a = await abrir(contexto);
    const b = await abrir(contexto);
    await irPara(b, '/stories/a/1/');
    await expect(b.locator(AVISO)).toHaveCount(0);
    for (const rota of ['/stories/a/1/', '/stories/b/2/', '/stories/c/3/', '/stories/d/4/', '/stories/e/5/', '/stories/f/6/']) {
      await irPara(a, rota);
    }
    await expect(a.getByRole('alertdialog')).toBeVisible();
    await expect(b.getByRole('alertdialog')).toBeVisible();
  });
});

test.describe('Tempo: 30 minutos por dia', () => {
  test('o tempo esgota e o aviso cobre a rota, sem botão, e vale em qualquer rota', async ({ contexto }) => {
    const pagina = await abrir(contexto, DIRECT);
    await gravarEstado(pagina, { segundos: L.LIMITE_SEGUNDOS - 3 });
    await pagina.reload();
    await expect(pagina.locator(AVISO)).toHaveCount(0);

    const aviso = pagina.getByRole('alertdialog');
    await expect(aviso).toBeVisible({ timeout: 12_000 });
    await expect(aviso).toContainText('Seu tempo de Instagram de hoje acabou');
    await expect(aviso.getByRole('button')).toHaveCount(0);
    expect((await lerEstado(pagina)).segundos).toBe(L.LIMITE_SEGUNDOS);

    await pagina.goto(FEED);
    await expect(pagina.getByRole('alertdialog')).toBeVisible();
    await pagina.goto('https://www.instagram.com/usuario/');
    await expect(pagina.getByRole('alertdialog')).toBeVisible();
    await pagina.goto('https://www.instagram.com/stories/a/1/');
    await expect(pagina.getByRole('alertdialog')).toContainText('Seu tempo de Instagram de hoje acabou');
  });

  test('o aviso cobre a tela, prende o foco e barra clique, teclado e rolagem', async ({ contexto }) => {
    const pagina = await abrir(contexto, DIRECT);
    await gravarEstado(pagina, { segundos: L.LIMITE_SEGUNDOS });
    await pagina.reload();
    await pagina.evaluate(() => {
      window.__eventos = { clique: 0, tecla: 0, roda: 0 };
      document.addEventListener('click', () => window.__eventos.clique++);
      document.addEventListener('keydown', () => window.__eventos.tecla++);
      document.addEventListener('wheel', () => window.__eventos.roda++);
    });
    const aviso = pagina.getByRole('alertdialog');
    await expect(aviso).toBeVisible();
    await expect(aviso).toBeFocused();

    const caixa = await pagina.locator(AVISO).boundingBox();
    const tela = pagina.viewportSize();
    expect(caixa.width).toBeGreaterThanOrEqual(tela.width);
    expect(caixa.height).toBeGreaterThanOrEqual(tela.height);

    await pagina.mouse.click(5, 5);
    await pagina.mouse.wheel(0, 400);
    await pagina.keyboard.press('Tab');
    await pagina.keyboard.press('ArrowRight');
    await pagina.keyboard.press('Enter');
    await pagina.evaluate(() => document.querySelector('nav a[href="/explore/"]').focus());
    await expect(aviso).toBeFocused();
    expect(await pagina.evaluate(() => window.__eventos)).toEqual({ clique: 0, tecla: 0, roda: 0 });
    await expect(pagina).toHaveURL(DIRECT);
  });

  test('o aviso pausa vídeo e áudio, inclusive os que começam depois', async ({ contexto }) => {
    const pagina = await abrir(contexto, DIRECT);
    // 1 s de silêncio em WAV (8 kHz, 8 bits, mono), só para o elemento poder tocar sem rede.
    const wav = (() => {
      const dados = Buffer.alloc(8000, 128);
      const h = Buffer.alloc(44);
      h.write('RIFF', 0); h.writeUInt32LE(36 + dados.length, 4); h.write('WAVEfmt ', 8);
      h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
      h.writeUInt32LE(8000, 24); h.writeUInt32LE(8000, 28); h.writeUInt16LE(1, 32); h.writeUInt16LE(8, 34);
      h.write('data', 36); h.writeUInt32LE(dados.length, 40);
      return `data:audio/wav;base64,${Buffer.concat([h, dados]).toString('base64')}`;
    })();
    await pagina.evaluate(async (src) => {
      for (const tag of ['video', 'audio']) {
        const m = document.createElement(tag);
        m.id = `m-${tag}`; m.src = src; m.loop = true; m.muted = true;
        document.body.append(m);
        await m.play();
      }
    }, wav);
    expect(await pagina.evaluate(() => [...document.querySelectorAll('video, audio')].map((m) => m.paused))).toEqual([false, false]);

    await gravarEstado(pagina, { segundos: L.LIMITE_SEGUNDOS });
    await expect(pagina.getByRole('alertdialog')).toBeVisible();
    await expect
      .poll(() => pagina.evaluate(() => [...document.querySelectorAll('video, audio')].map((m) => m.paused)))
      .toEqual([true, true]);

    await pagina.evaluate(() => document.querySelector('#m-audio').play().catch(() => {}));
    await pagina.evaluate(() => {
      const novo = document.createElement('video');
      novo.id = 'm-novo'; novo.src = document.querySelector('#m-audio').src; novo.muted = true;
      document.body.append(novo);
      return novo.play().catch(() => {});
    });
    await pagina.waitForTimeout(400);
    expect(await pagina.evaluate(() => [...document.querySelectorAll('video, audio')].map((m) => m.paused))).toEqual([true, true, true]);
  });

  test('o aviso volta se a página o remover', async ({ contexto }) => {
    const pagina = await abrir(contexto, DIRECT);
    await gravarEstado(pagina, { segundos: L.LIMITE_SEGUNDOS });
    await expect(pagina.getByRole('alertdialog')).toBeVisible();
    await pagina.evaluate(() => document.getElementById('foco-digital-aviso').remove());
    await expect(pagina.getByRole('alertdialog')).toBeVisible();
  });

  test('aba oculta não conta tempo', async ({ contexto }) => {
    const pagina = await abrir(contexto, DIRECT);
    await gravarEstado(pagina, { segundos: 10 });
    await pagina.reload();
    await ocultarAba(pagina, true);
    const antes = (await lerEstado(pagina)).segundos;
    await pagina.waitForTimeout(4500);
    const depois = (await lerEstado(pagina)).segundos;
    expect(depois - antes).toBeLessThan(1.5);
    await ocultarAba(pagina, false);
    await expect.poll(async () => (await lerEstado(pagina)).segundos, { timeout: 9000 }).toBeGreaterThan(depois + 1);
  });

  test('duas abas somam o tempo no mesmo contador', async ({ contexto }) => {
    const a = await abrir(contexto, DIRECT);
    const b = await abrir(contexto, DIRECT);
    await gravarEstado(a, { segundos: 0 });
    // A conta 3 s sozinha (B oculta), depois B conta 3 s sozinha (A oculta): o contador é um só.
    await ocultarAba(b, true);
    await a.waitForTimeout(3200);
    await ocultarAba(a, true);
    await ocultarAba(b, false);
    await b.waitForTimeout(3200);
    await ocultarAba(b, true);
    await expect.poll(async () => (await lerEstado(a)).segundos, { timeout: 5000 }).toBeGreaterThan(5.2);
    expect((await lerEstado(a)).segundos).toBeLessThan(8.5);
  });

  test('tempo esgotado em uma aba cobre a outra pelo storage.onChanged', async ({ contexto }) => {
    const a = await abrir(contexto, DIRECT);
    const b = await abrir(contexto, FEED);
    await expect(b.locator(AVISO)).toHaveCount(0);
    await gravarEstado(a, { segundos: L.LIMITE_SEGUNDOS });
    await expect(a.getByRole('alertdialog')).toBeVisible();
    await expect(b.getByRole('alertdialog')).toContainText('Seu tempo de Instagram de hoje acabou');
  });
});

test.describe('Virada do dia', () => {
  test('estado de ontem não bloqueia nada', async ({ contexto }) => {
    const pagina = await abrir(contexto, DIRECT);
    await gravarEstado(pagina, { data: '2000-01-01', segundos: 30, stories: ['a', 'b', 'c', 'd', 'e'], storiesBloqueado: true });
    await pagina.goto('https://www.instagram.com/stories/a/1/');
    await pagina.waitForTimeout(1500);
    await expect(pagina.locator(AVISO)).toHaveCount(0);
    await expect.poll(async () => (await lerEstado(pagina)).data).toBe(L.dataLocal());
    expect((await lerEstado(pagina)).stories).toEqual(['a/1']);
  });

  test('a virada do dia com a aba aberta libera o tempo sozinha', async ({ contexto }) => {
    const pagina = await abrir(contexto, DIRECT);
    await gravarEstado(pagina, { segundos: L.LIMITE_SEGUNDOS });
    await expect(pagina.getByRole('alertdialog')).toBeVisible();
    await adiantarRelogio(pagina, 24 * 3600 * 1000);
    await expect(pagina.locator(AVISO)).toHaveCount(0, { timeout: 6000 });
    await expect(pagina.locator('html')).not.toHaveAttribute('data-foco-aviso', /.+/);
  });

  test('a virada do dia libera stories bloqueado', async ({ contexto }) => {
    const pagina = await abrir(contexto);
    await gravarEstado(pagina, { stories: ['a', 'b', 'c', 'd', 'e'], storiesBloqueado: true });
    await irPara(pagina, '/stories/a/1/');
    await expect(pagina.getByRole('alertdialog')).toBeVisible();
    await adiantarRelogio(pagina, 24 * 3600 * 1000);
    await expect(pagina.locator(AVISO)).toHaveCount(0, { timeout: 6000 });
  });
});

test.describe('Falhas', () => {
  test('armazenamento que falha não gera erro nem derruba a página, e o limite segue na memória', async ({ contexto }) => {
    const pagina = await contexto.newPage();
    const erros = [];
    pagina.on('pageerror', (e) => erros.push(e.message));
    await pagina.goto(DIRECT);
    // Primeira gravação feita = script iniciado. Antes disso, as rotas ainda não são contadas.
    await expect.poll(async () => Boolean(await lerEstado(pagina))).toBe(true);
    await noMundoDaExtensao(
      pagina,
      `(() => {
        const falha = () => Promise.reject(new Error('armazenamento indisponível'));
        chrome.storage.local.get = falha;
        chrome.storage.local.set = falha;
        return true;
      })()`,
    );
    for (const rota of ['/stories/a/1/', '/stories/b/2/', '/stories/c/3/', '/stories/d/4/', '/stories/e/5/', '/stories/f/6/']) {
      await irPara(pagina, rota);
    }
    await expect(pagina.getByRole('alertdialog')).toContainText('Você já viu 5 stories hoje');
    await pagina.waitForTimeout(2500);
    expect(erros).toEqual([]);
  });
});
