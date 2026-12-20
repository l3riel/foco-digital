'use strict';

// Gera release/foco-digital-extensao.zip, o arquivo que vai para a página de Releases.
// O zip tem uma pasta só, pronta para "Carregar sem compactação".
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { construirExtensao, RAIZ } = require('./build-extensao.js');

const NOME = 'foco-digital-extensao';
const RELEASE = path.join(RAIZ, 'release');
const ZIP = path.join(RELEASE, `${NOME}.zip`);

construirExtensao({ saida: path.join(RELEASE, NOME) });
fs.rmSync(ZIP, { force: true });
// No Windows, o tar do sistema (bsdtar) grava zip; o do Git Bash não.
if (process.platform === 'win32') {
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  execFileSync(tar, ['-a', '-cf', ZIP, '-C', RELEASE, NOME]);
} else {
  execFileSync('zip', ['-qr', ZIP, NOME], { cwd: RELEASE });
}
console.log(`${path.relative(RAIZ, ZIP)} gerado (${fs.statSync(ZIP).size} bytes)`);
