#!/usr/bin/env node
// Monta o pacote de release do painel em release/painel/ (só os arquivos necessários)
// e grava o manifesto em release/painel-manifesto.json, fora do pacote.
// O userscript é copiado de userscript/ (fonte única) e confere com o tamanho e o SHA-256 esperados.
// O diagnóstico opcional do Safari (0.1.1-diag.3) vem de painel/downloads/, uma cópia byte a byte
// do build do bot (commit 73003fe). Fica fora de userscript/ para não mexer na pasta do bot;
// o .gitattributes de lá impede conversão de fim de linha. Também confere tamanho e SHA-256.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { lerVersao, versaoComoJs, versaoComoJson } = require('./versao-painel');

const RAIZ = path.resolve(__dirname, '..');
const PASTA_PAINEL = path.join(RAIZ, 'painel');
const PASTA_PACOTE = path.join(RAIZ, 'release', 'painel');
const MANIFESTO = path.join(RAIZ, 'release', 'painel-manifesto.json');
const USERSCRIPT = 'foco-digital.user.js';
const ORIGEM_USERSCRIPT = path.join(RAIZ, 'userscript', USERSCRIPT);
const BYTES_USERSCRIPT = 8371;
const SHA256_USERSCRIPT = '11e88d486a98770e02770748b7449f68cd3848fe85f98f59494c8332da4a6790';
const DIAGNOSTICO = 'foco-digital-diagnostico.user.js';
const ORIGEM_DIAGNOSTICO = path.join(PASTA_PAINEL, 'downloads', DIAGNOSTICO);
const BYTES_DIAGNOSTICO = 14380;
const SHA256_DIAGNOSTICO = 'ab6350e720939032e3e13de9970753f9927e7e85a7ecd59006b0d708f52d8d2d';

const ARQUIVOS = [
  { nome: 'index.html', origem: path.join(PASTA_PAINEL, 'index.html') },
  { nome: 'instalar.html', origem: path.join(PASTA_PAINEL, 'instalar.html') },
  { nome: 'ajustes.html', origem: path.join(PASTA_PAINEL, 'ajustes.html') },
  { nome: '404.html', origem: path.join(PASTA_PAINEL, '404.html') },
  { nome: 'painel.css', origem: path.join(PASTA_PAINEL, 'painel.css') },
  { nome: 'painel.js', origem: path.join(PASTA_PAINEL, 'painel.js') },
  { nome: 'manifest.webmanifest', origem: path.join(PASTA_PAINEL, 'manifest.webmanifest') },
  { nome: 'icone.svg', origem: path.join(PASTA_PAINEL, 'icone.svg') },
  { nome: 'apple-touch-icon.png', origem: path.join(PASTA_PAINEL, 'apple-touch-icon.png') },
  { nome: 'icone-192.png', origem: path.join(PASTA_PAINEL, 'icone-192.png') },
  { nome: 'icone-512.png', origem: path.join(PASTA_PAINEL, 'icone-512.png') },
  { nome: USERSCRIPT, origem: ORIGEM_USERSCRIPT },
  { nome: DIAGNOSTICO, origem: ORIGEM_DIAGNOSTICO }
];

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function git(args) {
  return execFileSync('git', args, { cwd: RAIZ, encoding: 'utf8' }).trim();
}

function conferir(buffer, bytes, hash, rotulo) {
  if (buffer.length !== bytes || sha256(buffer) !== hash) {
    throw new Error(`${rotulo} não confere: ${buffer.length} bytes, sha256 ${sha256(buffer)}`);
  }
}

function main() {
  conferir(fs.readFileSync(ORIGEM_USERSCRIPT), BYTES_USERSCRIPT, SHA256_USERSCRIPT, 'userscript original');
  conferir(fs.readFileSync(ORIGEM_DIAGNOSTICO), BYTES_DIAGNOSTICO, SHA256_DIAGNOSTICO, 'diagnóstico original');

  fs.rmSync(PASTA_PACOTE, { recursive: true, force: true });
  fs.mkdirSync(PASTA_PACOTE, { recursive: true });

  const arquivos = ARQUIVOS.map(({ nome, origem }) => {
    const conteudo = fs.readFileSync(origem);
    fs.writeFileSync(path.join(PASTA_PACOTE, nome), conteudo);
    return { name: nome, bytes: conteudo.length, sha256: sha256(conteudo) };
  });

  conferir(fs.readFileSync(path.join(PASTA_PACOTE, USERSCRIPT)), BYTES_USERSCRIPT, SHA256_USERSCRIPT, 'userscript copiado para o pacote');
  conferir(fs.readFileSync(path.join(PASTA_PACOTE, DIAGNOSTICO)), BYTES_DIAGNOSTICO, SHA256_DIAGNOSTICO, 'diagnóstico copiado para o pacote');

  // versao.json e versao.js saem do userscript copiado, então batem com o download.
  const versao = lerVersao(path.join(PASTA_PACOTE, USERSCRIPT));
  for (const [nome, conteudo] of [['versao.json', versaoComoJson(versao)], ['versao.js', versaoComoJs(versao)]]) {
    const buffer = Buffer.from(conteudo);
    fs.writeFileSync(path.join(PASTA_PACOTE, nome), buffer);
    arquivos.push({ name: nome, bytes: buffer.length, sha256: sha256(buffer) });
  }

  const noPacote = fs.readdirSync(PASTA_PACOTE).sort();
  const esperado = ARQUIVOS.map((a) => a.nome).concat(['versao.json', 'versao.js']).sort();
  if (JSON.stringify(noPacote) !== JSON.stringify(esperado)) {
    throw new Error(`pacote com arquivos inesperados: ${noPacote.join(', ')}`);
  }

  const status = git(['status', '--porcelain', '--', 'painel', 'scripts', 'test', 'userscript']);
  const manifesto = {
    package: 'painel',
    commit: git(['rev-parse', 'HEAD']),
    arvoreLimpaNasPastasDoPacote: status === '',
    geradoEm: new Date().toISOString(),
    userscript: versao,
    arquivos
  };
  fs.writeFileSync(MANIFESTO, JSON.stringify(manifesto, null, 2) + '\n');

  for (const a of arquivos) {
    console.log(`${a.name}  ${a.bytes} bytes  ${a.sha256}`);
  }
  console.log(`Manifesto: ${MANIFESTO}`);
}

main();
