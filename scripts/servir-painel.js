#!/usr/bin/env node
// Servidor local de preview do painel (painel/). Escuta só em 127.0.0.1.
// Uso: npm run painel (porta 4173) ou PORTA=4180 npm run painel.
// PAINEL_PASTA troca a pasta servida (usado pelo pacote de release, release/painel/).
// Sem arquivo próprio, /foco-digital.user.js vem de userscript/ (fonte única),
// /foco-digital-diagnostico.user.js vem de painel/downloads/,
// e /versao.json e /versao.js são gerados na hora a partir dele.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { lerVersao, versaoComoJs, versaoComoJson } = require('./versao-painel');

const RAIZ = process.env.PAINEL_PASTA
  ? path.resolve(__dirname, '..', process.env.PAINEL_PASTA)
  : path.resolve(__dirname, '..', 'painel');
const ORIGENS_USERSCRIPT = {
  'foco-digital.user.js': path.resolve(__dirname, '..', 'userscript', 'foco-digital.user.js'),
  'foco-digital-diagnostico.user.js': path.resolve(__dirname, '..', 'painel', 'downloads', 'foco-digital-diagnostico.user.js')
};
const HOST = '127.0.0.1';
const PORTA = Number.parseInt(process.env.PORTA || '4173', 10);

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

const VERSAO_GERADA = {
  'versao.json': { tipo: '.json', gerar: versaoComoJson },
  'versao.js': { tipo: '.js', gerar: versaoComoJs }
};

function relativoDa(urlPedida) {
  const semQuery = decodeURIComponent(new URL(urlPedida, 'http://localhost').pathname);
  return semQuery === '/' ? 'index.html' : semQuery.replace(/^\/+/, '');
}

function resolverArquivo(urlPedida) {
  const relativo = relativoDa(urlPedida);
  const alvo = path.resolve(RAIZ, relativo);
  // Impede sair da pasta painel/ (ex.: ../package.json).
  if (alvo !== RAIZ && !alvo.startsWith(RAIZ + path.sep)) return null;
  if (Object.prototype.hasOwnProperty.call(ORIGENS_USERSCRIPT, relativo) && !fs.existsSync(alvo)) {
    return ORIGENS_USERSCRIPT[relativo];
  }
  return alvo;
}

const servidor = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Método não permitido');
    return;
  }

  let relativo = '';
  try {
    relativo = relativoDa(req.url);
  } catch (erro) {
    relativo = '';
  }
  const gerada = Object.prototype.hasOwnProperty.call(VERSAO_GERADA, relativo) ? VERSAO_GERADA[relativo] : null;
  if (gerada && !fs.existsSync(path.join(RAIZ, relativo))) {
    const corpo = Buffer.from(gerada.gerar(lerVersao(ORIGENS_USERSCRIPT['foco-digital.user.js'])));
    res.writeHead(200, {
      'Content-Type': TIPOS[gerada.tipo],
      'Content-Length': corpo.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(req.method === 'HEAD' ? undefined : corpo);
    return;
  }

  let arquivo;
  try {
    arquivo = resolverArquivo(req.url);
  } catch (erro) {
    arquivo = null;
  }

  if (!arquivo) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Requisição inválida');
    return;
  }

  fs.stat(arquivo, (erroStat, info) => {
    if (erroStat || !info.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Não encontrado');
      return;
    }
    const tipo = TIPOS[path.extname(arquivo).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': tipo,
      'Content-Length': info.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(arquivo).pipe(res);
  });
});

servidor.listen(PORTA, HOST, () => {
  console.log(`Painel em http://${HOST}:${PORTA}/ (Ctrl+C para parar)`);
});

function encerrar() {
  servidor.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}

process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
