'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const RAIZ = path.join(__dirname, '..', '..');
const EXTENSAO = path.join(RAIZ, 'extensao');
const manifest = JSON.parse(fs.readFileSync(path.join(EXTENSAO, 'manifest.json'), 'utf8'));

const PERMISSOES_PROIBIDAS = [
  'cookies', 'history', 'tabs', 'webRequest', 'webRequestBlocking', 'activeTab', 'scripting',
  'nativeMessaging', 'identity', 'clipboardRead', 'clipboardWrite',
];

test('manifest é MV3 com incognito spanning', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.incognito, 'spanning');
});

// declarativeNetRequest redireciona Reels e Explorar; storage guarda, por perfil do Chrome, só o contador
// diário dos limites (data e segundos de uso). Qualquer outra permissão é nova superfície.
test('permissões mínimas: exatamente declarativeNetRequest e storage', () => {
  assert.deepEqual([...manifest.permissions].sort(), ['declarativeNetRequest', 'storage']);
  for (const permissao of PERMISSOES_PROIBIDAS) {
    assert.ok(!manifest.permissions.includes(permissao), `permissão proibida: ${permissao}`);
  }
});

test('host_permissions limitado ao instagram.com e ao youtube.com', () => {
  assert.deepEqual(manifest.host_permissions, [
    'https://www.instagram.com/*',
    'https://www.youtube.com/*',
    'https://m.youtube.com/*',
  ]);
});

test('todos os arquivos referenciados pelo manifest existem', () => {
  const referencias = [
    ...manifest.declarative_net_request.rule_resources.map((r) => r.path),
    ...manifest.content_scripts.flatMap((c) => c.js),
  ];
  for (const arquivo of referencias) {
    assert.ok(fs.existsSync(path.join(EXTENSAO, arquivo)), `arquivo ausente: ${arquivo}`);
  }
});

test('regras.js dentro da extensão é cópia idêntica de src/regras.js', () => {
  const origem = fs.readFileSync(path.join(RAIZ, 'src', 'regras.js'), 'utf8');
  const copia = fs.readFileSync(path.join(EXTENSAO, 'lib', 'regras.js'), 'utf8');
  assert.equal(copia, origem, 'rode `npm run sincronizar`');
});

test('content/limites.js entra num content script isolado em document_start', () => {
  const entrada = manifest.content_scripts.find((c) => c.js.includes('content/limites.js'));
  assert.ok(entrada, 'falta content script do limites.js');
  assert.deepEqual(entrada.js, ['lib/limites.js', 'content/limites.js']);
  assert.deepEqual(entrada.css, ['content/limites.css']);
  assert.equal(entrada.run_at, 'document_start');
  assert.equal(entrada.world, undefined, 'limites.js deve rodar no mundo isolado');
  assert.deepEqual(entrada.matches, ['https://www.instagram.com/*']);
});

test('limites.js não faz rede, não lê texto da página nem usa innerHTML', () => {
  const codigo = fs.readFileSync(path.join(EXTENSAO, 'content', 'limites.js'), 'utf8');
  const proibidos = /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|innerText|innerHTML|localStorage/;
  assert.doesNotMatch(codigo, proibidos);
});

test('limites.js dentro da extensão é cópia idêntica de src/limites.js', () => {
  const origem = fs.readFileSync(path.join(RAIZ, 'src', 'limites.js'), 'utf8');
  const copia = fs.readFileSync(path.join(EXTENSAO, 'lib', 'limites.js'), 'utf8');
  assert.equal(copia, origem, 'rode `npm run sincronizar`');
});

// regras.js e limites.js são scripts clássicos no mesmo mundo isolado: um const repetido derruba o segundo.
test('lib/regras.js e lib/limites.js carregam juntos no mesmo escopo global', () => {
  const vm = require('node:vm');
  const contexto = vm.createContext({ URL, globalThis: null });
  contexto.globalThis = contexto;
  for (const arquivo of ['regras.js', 'limites.js']) {
    const codigo = fs.readFileSync(path.join(EXTENSAO, 'lib', arquivo), 'utf8');
    vm.runInContext(codigo, contexto, { filename: arquivo });
  }
  assert.equal(typeof contexto.FocoRegras.isBloqueadaUrl, 'function');
  assert.equal(contexto.FocoLimites.STORIES_SEGUIDOS, 5);
});

test('script de navegação de página roda no mundo MAIN', () => {
  const doMundoMain = manifest.content_scripts.find((c) => c.world === 'MAIN');
  assert.ok(doMundoMain, 'falta content script com world MAIN');
  assert.deepEqual(doMundoMain.js, ['content/rota-pagina.js']);
});

test('todos os css referenciados pelo manifest existem', () => {
  const css = manifest.content_scripts.flatMap((c) => c.css || []);
  assert.ok(css.length > 0, 'nenhum css declarado');
  for (const arquivo of css) {
    assert.ok(fs.existsSync(path.join(EXTENSAO, arquivo)), `css ausente: ${arquivo}`);
  }
});

test('feed.js, explorar.js e seus css entram no content script do instagram.js, isolados e em document_start', () => {
  const entrada = manifest.content_scripts.find((c) => c.js.includes('content/instagram.js'));
  assert.ok(entrada, 'falta content script do instagram.js');
  assert.ok(entrada.js.includes('content/feed.js'), 'feed.js fora da entrada do instagram.js');
  assert.ok(entrada.js.includes('content/explorar.js'), 'explorar.js fora da entrada do instagram.js');
  assert.deepEqual(entrada.css, ['content/feed.css', 'content/explorar.css']);
  assert.equal(entrada.run_at, 'document_start');
  assert.equal(entrada.world, undefined, 'feed.js deve rodar no mundo isolado');
});

test('versão da extensão é 0.6.0 e a descrição cita o feed, os Shorts e os limites', () => {
  assert.equal(manifest.version, '0.6.0');
  assert.match(manifest.description, /Shorts/);
  assert.match(manifest.description, /feed/);
  assert.match(manifest.description, /stories/);
  assert.match(manifest.description, /30 min/);
  assert.ok(manifest.description.length <= 132, 'a Chrome Web Store limita a descrição a 132 caracteres');
});

test('feed.js não faz rede, não lê texto nem dados da conta e não usa style inline', () => {
  const codigo = fs.readFileSync(path.join(EXTENSAO, 'content', 'feed.js'), 'utf8');
  const proibidos = /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|innerText|textContent|innerHTML|localStorage|\.style\b/;
  assert.doesNotMatch(codigo, proibidos);
});

test('youtube.js e youtube.css entram num content script isolado só do YouTube', () => {
  const entrada = manifest.content_scripts.find((c) => c.js.includes('content/youtube.js'));
  assert.ok(entrada, 'falta content script do youtube.js');
  assert.deepEqual(entrada.js, ['lib/youtube.js', 'content/youtube.js']);
  assert.deepEqual(entrada.css, ['content/youtube.css']);
  assert.deepEqual(entrada.matches, ['https://www.youtube.com/*', 'https://m.youtube.com/*']);
  assert.equal(entrada.run_at, 'document_start');
  assert.equal(entrada.world, undefined, 'youtube.js deve rodar no mundo isolado');
});

test('scripts do Instagram não carregam no YouTube', () => {
  for (const entrada of manifest.content_scripts) {
    if (entrada.world === 'MAIN' || entrada.js.includes('content/youtube.js')) continue;
    assert.deepEqual(entrada.matches, ['https://www.instagram.com/*'], `${entrada.js.join(', ')} vaza para outro site`);
  }
});

test('rota-pagina.js (mundo MAIN) roda no Instagram e no YouTube', () => {
  const doMundoMain = manifest.content_scripts.find((c) => c.world === 'MAIN');
  assert.deepEqual(doMundoMain.matches, [
    'https://www.instagram.com/*',
    'https://www.youtube.com/*',
    'https://m.youtube.com/*',
  ]);
});

test('youtube.js dentro da extensão é cópia idêntica de src/youtube.js', () => {
  const origem = fs.readFileSync(path.join(RAIZ, 'src', 'youtube.js'), 'utf8');
  const copia = fs.readFileSync(path.join(EXTENSAO, 'lib', 'youtube.js'), 'utf8');
  assert.equal(copia, origem, 'rode `npm run sincronizar`');
});

test('content/youtube.js não faz rede, não lê texto da página nem usa innerHTML', () => {
  const codigo = fs.readFileSync(path.join(EXTENSAO, 'content', 'youtube.js'), 'utf8');
  const proibidos = /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|innerText|textContent|innerHTML|localStorage/;
  assert.doesNotMatch(codigo, proibidos);
});

// --- Build: --saida ---

const { validarSaida, RAIZ: RAIZ_PROJETO } = require('../../scripts/build-extensao.js');
const SCRIPT_BUILD = path.join(RAIZ, 'scripts', 'build-extensao.js');

test('--saida aceita pastas dentro de release/ ou .tmp/', () => {
  assert.equal(validarSaida('release/teste'), path.join(RAIZ_PROJETO, 'release', 'teste'));
  assert.equal(validarSaida('.tmp/a/b'), path.join(RAIZ_PROJETO, '.tmp', 'a', 'b'));
});

test('--saida recusa dist/, a raiz do projeto, a raiz de release/ e .tmp/, e pastas fora do projeto', () => {
  const recusados = [
    'dist', 'dist/extensao', '.', 'release', 'release/', '.tmp', '.tmp/', '.tmp/..',
    'release/../extensao', '../outra', 'releasex/a', '.tmpx/a', os.tmpdir(),
  ];
  for (const valor of recusados) {
    assert.throws(() => validarSaida(valor), /release\/ ou .tmp\//, `aceitou indevidamente: ${valor}`);
  }
});

test('--saida sem valor, ou seguido de outra opção, é recusado', () => {
  assert.throws(() => validarSaida(undefined), /Informe a pasta/);
  assert.throws(() => validarSaida('--outra'), /Informe a pasta/);
});

test('CLI com --saida fora de release/ e .tmp/ falha e não cria nada', () => {
  const destino = path.join(os.tmpdir(), `foco-teste-saida-${process.pid}`);
  const r = spawnSync(process.execPath, [SCRIPT_BUILD, '--saida', destino], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /release\/ ou .tmp\//);
  assert.equal(fs.existsSync(destino), false);
});

test('CLI com --saida dentro de .tmp/ grava a extensão só lá', () => {
  const relativo = path.join('.tmp', `teste-saida-${process.pid}`);
  const destino = path.join(RAIZ, relativo);
  try {
    const r = spawnSync(process.execPath, [SCRIPT_BUILD, '--saida', relativo], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    // A mensagem mostra a pasta real do build, não dist/extensao.
    const saida = r.stdout + r.stderr;
    assert.match(saida, new RegExp(`\\.tmp/teste-saida-${process.pid} gerado`));
    assert.doesNotMatch(saida, /dist\/extensao/);
    assert.ok(fs.existsSync(path.join(destino, 'manifest.json')), 'manifest não copiado');
    assert.ok(fs.existsSync(path.join(destino, 'content', 'feed.js')), 'feed.js não copiado');
    assert.equal(fs.existsSync(path.join(destino, '_metadata')), false);
  } finally {
    fs.rmSync(destino, { recursive: true, force: true });
  }
});

test('cronometro.js e cronometro.css entram num content script isolado do Instagram, depois do limites.js', () => {
  const indice = manifest.content_scripts.findIndex((c) => c.js.includes('content/cronometro.js'));
  const indiceLimites = manifest.content_scripts.findIndex((c) => c.js.includes('content/limites.js'));
  assert.ok(indice >= 0, 'falta content script do cronometro.js');
  assert.ok(indice > indiceLimites, 'o cronometro.js precisa vir depois do lib/limites.js que ele usa');
  const entrada = manifest.content_scripts[indice];
  assert.deepEqual(entrada.css, ['content/cronometro.css']);
  assert.equal(entrada.run_at, 'document_start');
  assert.equal(entrada.world, undefined, 'cronometro.js deve rodar no mundo isolado');
  assert.deepEqual(entrada.matches, ['https://www.instagram.com/*']);
});

test('cronometro.js não faz rede, não lê texto da página, não usa innerHTML nem style inline', () => {
  const codigo = fs.readFileSync(path.join(EXTENSAO, 'content', 'cronometro.js'), 'utf8');
  const proibidos = /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|innerText|innerHTML|localStorage|sessionStorage|\.style\b|setAttribute\('style'/;
  assert.doesNotMatch(codigo, proibidos);
});
