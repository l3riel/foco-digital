const { test, expect } = require('@playwright/test');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const CHAVE = 'foco-digital:teste';
const RAIZ = path.resolve(__dirname, '..', '..');
// Quando o teste roda contra o pacote de release, PAINEL_PASTA aponta para release/painel.
const PASTA_PAINEL = path.join(RAIZ, process.env.PAINEL_PASTA || 'painel');
const PASTA_CAPTURAS = path.join(RAIZ, '.tmp', 'capturas');
const ENDERECO_INSTAGRAM = 'https://www.instagram.com/direct/inbox/';
const PAGINAS = ['/', '/instalar.html', '/ajustes.html'];
const NOME_USERSCRIPT = 'foco-digital.user.js';
const CAMINHO_USERSCRIPT = path.join(RAIZ, 'userscript', NOME_USERSCRIPT);
const SHA256_USERSCRIPT = '11e88d486a98770e02770748b7449f68cd3848fe85f98f59494c8332da4a6790';
const BYTES_USERSCRIPT = 8371;
const NOME_DIAGNOSTICO = 'foco-digital-diagnostico.user.js';
const SHA256_DIAGNOSTICO = 'ab6350e720939032e3e13de9970753f9927e7e85a7ecd59006b0d708f52d8d2d';
const BYTES_DIAGNOSTICO = 14380;
const URL_TN3155 = 'https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links';
const URL_USERSCRIPTS = 'https://github.com/quoid/userscripts#usage';


const sha256 = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

// Abre a página e bloqueia tudo que não for 127.0.0.1, registrando as tentativas.
async function abrirIsolado(page, caminho = '/') {
  const externos = [];
  await page.route('**/*', (rota) => {
    const url = new URL(rota.request().url());
    if (url.hostname === '127.0.0.1') return rota.continue();
    externos.push(url.href);
    return rota.abort();
  });
  await page.goto(caminho);
  return externos;
}

async function limparStorage(page) {
  await page.evaluate(() => {
    try { window.localStorage.clear(); } catch (e) { /* ignora */ }
  });
}

function lerFonteDoPainel() {
  return fs.readFileSync(path.join(PASTA_PAINEL, 'painel.js'), 'utf8');
}

test.describe('estrutura e conteúdo', () => {
  test('as três páginas estão em português, com a mesma navegação e a página atual marcada', async ({ page }) => {
    const nomes = ['Início', 'Instalar', 'Ajustes'];
    for (const [i, caminho] of PAGINAS.entries()) {
      const externos = await abrirIsolado(page, caminho);
      await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
      await expect(page.locator('h1')).toHaveCount(1);
      const nav = page.getByRole('navigation', { name: 'Seções' });
      for (const nome of nomes) await expect(nav.getByRole('link', { name: nome })).toHaveCount(1);
      await expect(nav.locator('[aria-current="page"]')).toHaveText(nomes[i]);
      await expect(page.locator('iframe')).toHaveCount(0);
      await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', 'manifest.webmanifest');
      await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', 'apple-touch-icon.png');
      await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveCount(0);
      expect(externos).toEqual([]);
      await page.unroute('**/*');
    }
  });

  test('a página de erro existe e leva de volta ao início', async ({ request }) => {
    const resposta = await request.get('/404.html');
    expect(resposta.status()).toBe(200);
    const html = await resposta.text();
    expect(html).toContain('Página não encontrada');
    expect(html).toContain('Voltar ao início');
  });

  test('a página de erro numa URL aninhada carrega o CSS e volta para a raiz', async ({ page, request }) => {
    // Simula o not_found_handling do Worker: a 404.html servida num caminho qualquer.
    const html = await (await request.get('/404.html')).text();
    await page.route('**/teste/rota-inexistente', (rota) => rota.fulfill({ status: 404, contentType: 'text/html', body: html }));
    const css = page.waitForResponse((r) => r.url().endsWith('/painel.css'));
    await page.goto('/teste/rota-inexistente');
    expect((await css).status()).toBe(200);
    const voltar = page.getByRole('link', { name: 'Voltar ao início' });
    expect(await voltar.evaluate((a) => new URL(a.href).pathname)).toBe('/');
    const caminhos = await page.locator('.navegacao a').evaluateAll((as) => as.map((a) => new URL(a.href).pathname));
    expect(caminhos).toEqual(['/', '/instalar.html', '/ajustes.html']);
  });

  test('o manifesto abre no navegador, não como app da web', async ({ request }) => {
    const manifesto = await (await request.get('/manifest.webmanifest')).json();
    expect(manifesto.display).toBe('browser');
  });

  test('o único link para instagram.com é a entrada principal, na mesma aba', async ({ page }) => {
    for (const caminho of PAGINAS) {
      await abrirIsolado(page, caminho);
      const links = page.locator('[href*="instagram.com"]');
      if (caminho === '/') {
        await expect(links).toHaveCount(1);
        const entrada = page.getByRole('link', { name: 'Entrar no Instagram por aqui' });
        await expect(entrada).toHaveAttribute('href', ENDERECO_INSTAGRAM);
        expect(await entrada.getAttribute('target')).toBeNull();
        await expect(entrada).toBeVisible();
      } else {
        await expect(links).toHaveCount(0);
      }
      await page.unroute('**/*');
    }
  });

  test('links externos não enviam o endereço do painel (rel="noreferrer")', async ({ page }) => {
    let total = 0;
    for (const caminho of [...PAGINAS, '/404.html']) {
      await abrirIsolado(page, caminho);
      const rels = await page.locator('a[href^="http"]').evaluateAll((as) => as.map((a) => a.rel));
      total += rels.length;
      for (const rel of rels) expect(rel.split(/\s+/)).toContain('noreferrer');
      await page.unroute('**/*');
    }
    expect(total).toBeGreaterThan(0);
  });

  test('o código do painel não usa fetch, XHR, beacon, WebSocket nem iframe', async () => {
    const fonte = lerFonteDoPainel();
    expect(fonte).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|iframe/);
  });

  test('o início mostra o estado real, sem prometer bloqueio do app nem proteção ativa', async ({ page }) => {
    await abrirIsolado(page);
    const texto = await page.locator('main').innerText();
    expect(texto).toContain('Se abrir o app do Instagram, copie e cole no Safari.');
    expect(texto).toMatch(/Filtro 0\.1\.1\s*· em teste no iPhone/);
    expect(texto).toMatch(/Só Direct e Stories\s*· em breve/);
    expect(texto).toContain('Nada aqui bloqueia o app instalado.');
    for (const proibido of [/proteção ativa/i, /validado/i, /bloqueia o app do Instagram/i]) {
      expect(texto).not.toMatch(proibido);
    }
    await expect(page.locator('input[type="checkbox"], [role="switch"]')).toHaveCount(0);
  });

  test('só Instalar tem link de diagnóstico, e nenhuma página menciona o LEIA-ME', async ({ page }) => {
    for (const caminho of PAGINAS) {
      await abrirIsolado(page, caminho);
      expect(await page.locator('body').innerText()).not.toContain('LEIA-ME');
      const links = page.locator('a[href*="diagnostico"]');
      if (caminho === '/instalar.html') {
        await expect(links).toHaveCount(1);
        await expect(links).toHaveAttribute('href', NOME_DIAGNOSTICO);
      } else {
        await expect(links).toHaveCount(0);
      }
      await expect(page.locator('a[href*="diagnostico.html"]')).toHaveCount(0);
      await page.unroute('**/*');
    }
  });

  test('o protótipo diagnostico.html não é servido', async ({ request }) => {
    expect((await request.get('/diagnostico.html')).status()).toBe(404);
  });
});

test.describe('copiar endereço do Instagram', () => {
  async function stubClipboard(page, modo) {
    await page.addInitScript((modoAtual) => {
      window.__copiados = [];
      if (modoAtual === 'ausente') {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
        return;
      }
      const clipboard = {
        writeText(texto) {
          if (modoAtual === 'recusado') return Promise.reject(new Error('negado'));
          window.__copiados.push(texto);
          return Promise.resolve();
        }
      };
      Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => clipboard });
    }, modo);
  }

  test('copia o endereço e mostra confirmação, sem navegar nem abrir janela', async ({ page }) => {
    await stubClipboard(page, 'ok');
    const externos = await abrirIsolado(page);
    const popups = [];
    page.on('popup', (p) => popups.push(p));
    const urlAntes = page.url();

    await page.getByRole('button', { name: 'Copiar endereço' }).click();
    await expect(page.locator('[data-copia-status]')).toContainText('copiado');

    expect(await page.evaluate(() => window.__copiados)).toEqual([ENDERECO_INSTAGRAM]);
    expect(page.url()).toBe(urlAntes);
    expect(popups).toEqual([]);
    expect(externos).toEqual([]);
    await expect(page.locator('[data-copia-manual]')).toBeHidden();
  });

  for (const [nome, modo] of [['API de área de transferência recusada', 'recusado'], ['API de área de transferência ausente', 'ausente']]) {
    test(`${nome}: mostra campo somente leitura selecionado`, async ({ page }) => {
      await stubClipboard(page, modo);
      const externos = await abrirIsolado(page);
      const urlAntes = page.url();

      await page.getByRole('button', { name: 'Copiar endereço' }).click();
      await expect(page.locator('[data-copia-manual]')).toBeVisible();
      const campo = page.locator('[data-endereco]');
      await expect(campo).toHaveValue(ENDERECO_INSTAGRAM);
      await expect(campo).toHaveAttribute('readonly', '');
      await expect(campo).toBeFocused();
      const selecao = await campo.evaluate((el) => [el.selectionStart, el.selectionEnd]);
      expect(selecao).toEqual([0, ENDERECO_INSTAGRAM.length]);
      expect(page.url()).toBe(urlAntes);
      expect(externos).toEqual([]);
    });
  }
});

test.describe('instalar: Userscripts e download', () => {
  test('o roteiro do Userscripts está na página, com as referências', async ({ page }) => {
    await abrirIsolado(page, '/instalar.html');
    const texto = await page.locator('main').innerText();
    expect(texto).toContain('Ajustes > Apps > Safari > Extensões');
    expect(texto).toContain('só para o Instagram');
    expect(texto).toContain('Todos os sites');
    expect(texto).toContain('www.instagram.com/reels/');
    expect(texto).toContain('www.instagram.com/explore/');
    expect(texto).toContain('Reels incorporados no feed e no perfil');
    expect(texto).toContain('Abrir como App da Web');
    await expect(page.locator('a[href="https://apps.apple.com/app/userscripts/id1463298887"]')).toHaveCount(1);
    await expect(page.locator(`a[href="${URL_TN3155}"]`)).toHaveCount(1);
    await expect(page.locator(`a[href="${URL_USERSCRIPTS}"]`)).toHaveCount(1);
  });

  test('o link de download tem o nome certo e mostra versão, tamanho e hash do build', async ({ page }) => {
    await abrirIsolado(page, '/instalar.html');
    await expect(page.locator('a[download]')).toHaveCount(2);
    const link = page.locator(`a[download="${NOME_USERSCRIPT}"]`);
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute('download', NOME_USERSCRIPT);
    await expect(link).toHaveAttribute('href', NOME_USERSCRIPT);
    const ficha = page.locator('.passos .ficha');
    await expect(ficha).toContainText('0.1.1');
    await expect(ficha).toContainText(String(BYTES_USERSCRIPT));
    await expect(ficha).toContainText(SHA256_USERSCRIPT.slice(0, 12));
  });

  test('o arquivo servido é idêntico ao userscript original (tamanho e SHA-256)', async ({ page, request }) => {
    await abrirIsolado(page, '/instalar.html');
    const href = await page.locator(`a[download="${NOME_USERSCRIPT}"]`).getAttribute('href');
    const resposta = await request.get(new URL(href, page.url()).href);
    expect(resposta.status()).toBe(200);
    const corpo = await resposta.body();
    expect(corpo.length).toBe(BYTES_USERSCRIPT);
    expect(sha256(corpo)).toBe(SHA256_USERSCRIPT);
  });

  test('o diagnóstico opcional fica fora do Início, com nome, versão e texto honesto', async ({ page }) => {
    await abrirIsolado(page, '/instalar.html');
    const secao = page.locator('[data-diagnostico]');
    await expect(secao.locator('h2')).toHaveText('Diagnóstico do Safari (opcional)');
    const link = secao.locator('a[download]');
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute('download', NOME_DIAGNOSTICO);
    await expect(link).toHaveAttribute('href', NOME_DIAGNOSTICO);
    const ficha = secao.locator('.ficha');
    await expect(ficha).toContainText('0.1.1-diag.3');
    await expect(ficha).toContainText(String(BYTES_DIAGNOSTICO));
    await expect(ficha).toContainText(SHA256_DIAGNOSTICO.slice(0, 12));
    const texto = await secao.innerText();
    expect(texto).toContain('Não envia nada');
    expect(texto).toContain('não confirma que a proteção funciona');
    expect(texto).toContain('não conserta nada no iPhone');
    // O download estável vem antes do diagnóstico.
    const ordem = await page.locator('a[download]').evaluateAll((els) => els.map((e) => e.getAttribute('download')));
    expect(ordem).toEqual([NOME_USERSCRIPT, NOME_DIAGNOSTICO]);
    await page.unroute('**/*');
    await abrirIsolado(page, '/');
    await expect(page.locator('a[download], [data-diagnostico]')).toHaveCount(0);
  });

  test('o diagnóstico servido é idêntico ao build 0.1.1-diag.3 (tamanho e SHA-256)', async ({ request }) => {
    const resposta = await request.get('/' + NOME_DIAGNOSTICO);
    expect(resposta.status()).toBe(200);
    const corpo = await resposta.body();
    expect(corpo.length).toBe(BYTES_DIAGNOSTICO);
    expect(sha256(corpo)).toBe(SHA256_DIAGNOSTICO);
    expect(corpo.toString('utf8')).toContain('@version      0.1.1-diag.3');
  });

  test('versao.json descreve o mesmo arquivo servido', async ({ request }) => {
    const versao = await (await request.get('/versao.json')).json();
    expect(versao).toMatchObject({ arquivo: NOME_USERSCRIPT, versao: '0.1.1', bytes: BYTES_USERSCRIPT, sha256: SHA256_USERSCRIPT });
  });
});

test.describe('layout', () => {
  for (const [nome, largura, altura] of [['telefone 390', 390, 844], ['desktop 1440', 1440, 900]]) {
    test(`sem rolagem horizontal em ${nome}, em todas as páginas`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      for (const caminho of PAGINAS) {
        await abrirIsolado(page, caminho);
        const medidas = await page.evaluate(() => ({
          rolagem: document.documentElement.scrollWidth,
          janela: document.documentElement.clientWidth
        }));
        expect(medidas.rolagem, caminho).toBeLessThanOrEqual(medidas.janela);
        await page.unroute('**/*');
      }
    });
  }

  test('alvos de toque têm pelo menos 44px de altura em 390px', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let medidos = 0;
    for (const caminho of PAGINAS) {
      await abrirIsolado(page, caminho);
      const alvos = page.locator('main button, main .botao, main .opcoes label, .navegacao a, .atalhos a');
      const total = await alvos.count();
      for (let i = 0; i < total; i += 1) {
        const alvo = alvos.nth(i);
        if (!(await alvo.isVisible())) continue;
        const caixa = await alvo.boundingBox();
        if (!caixa || caixa.width < 2) continue;
        expect(caixa.height, `${caminho} alvo ${i}`).toBeGreaterThanOrEqual(44);
        medidos += 1;
      }
      await page.unroute('**/*');
    }
    expect(medidos).toBeGreaterThan(15);
  });

  test('em 390px, o controle focado por Tab não fica atrás da barra fixa', async ({ page, browserName }) => {
    // O WebKit do Playwright não move o foco por Tab para botões (padrão do macOS).
    test.skip(browserName === 'webkit', 'Tab não percorre botões no WebKit de teste');
    await page.setViewportSize({ width: 390, height: 844 });
    await abrirIsolado(page, '/instalar.html');
    const barra = await page.locator('.navegacao').boundingBox();
    expect(barra.height).toBeLessThanOrEqual(72);
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press('Tab');
      const caixa = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el.closest('.navegacao') || el === document.body) return null;
        const r = el.getBoundingClientRect();
        return { topo: r.top, base: r.bottom };
      });
      if (caixa) expect(caixa.base).toBeLessThanOrEqual(barra.y + 1);
    }
  });

  test('modo escuro tem fundo escuro', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await abrirIsolado(page);
    const fundo = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const [r, g, b] = fundo.match(/\d+/g).map(Number);
    expect((r + g + b) / 3).toBeLessThan(80);
  });
});

test.describe('ajustes', () => {
  test('mostra versão, tamanho e SHA-256 completo do build', async ({ page }) => {
    await abrirIsolado(page, '/ajustes.html');
    const dados = page.locator('.dados');
    await expect(dados).toContainText('0.1.1');
    await expect(dados).toContainText(String(BYTES_USERSCRIPT));
    await expect(dados).toContainText(SHA256_USERSCRIPT);
  });

  test('apagar dados locais pede confirmação e remove só as chaves do Foco Digital', async ({ page }) => {
    await abrirIsolado(page, '/ajustes.html');
    await page.evaluate((c) => {
      localStorage.setItem(c, '1');
      localStorage.setItem('outra-coisa', '1');
    }, CHAVE);

    await page.getByRole('button', { name: 'Apagar dados locais' }).click();
    await page.getByRole('button', { name: 'Cancelar' }).click();
    expect(await page.evaluate((c) => localStorage.getItem(c), CHAVE)).not.toBeNull();

    await page.getByRole('button', { name: 'Apagar dados locais' }).click();
    await page.getByRole('button', { name: 'Sim, apagar' }).click();
    await expect(page.locator('[data-apagar-mensagem]')).not.toBeEmpty();
    const restante = await page.evaluate(() => Object.keys(localStorage).sort());
    expect(restante).toEqual(['outra-coisa']);
  });
});

test.describe('capturas', () => {
  test('gera capturas do início em 390 e 1440, claro e escuro', async ({ page }) => {
    fs.mkdirSync(PASTA_CAPTURAS, { recursive: true });
    for (const tema of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: tema, reducedMotion: 'reduce' });
      for (const [largura, altura] of [[390, 844], [1440, 900]]) {
        await page.setViewportSize({ width: largura, height: altura });
        await abrirIsolado(page);
        const nome = `inicio-${largura}-${tema === 'light' ? 'claro' : 'escuro'}.png`;
        await page.screenshot({ path: path.join(PASTA_CAPTURAS, nome), fullPage: true });
        await page.unroute('**/*');
      }
    }
  });
});
