'use strict';

// Gera dist/extensao/: a cópia de extensao/ que o Chrome carrega.
// Uso:
//   node scripts/build-extensao.js                 (grava em dist/extensao)
//   node scripts/build-extensao.js --saida <pasta> (grava em outra pasta; só dentro de release/ ou .tmp/)
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..');
const EXTENSAO = path.join(RAIZ, 'extensao');
const DIST = path.join(RAIZ, 'dist', 'extensao');
// Pastas onde --saida pode escrever. A raiz de cada uma nunca é alvo (ela é apagada antes de copiar).
const PASTAS_SAIDA = [path.join(RAIZ, 'release'), path.join(RAIZ, '.tmp')];

// Confere o caminho de --saida antes de qualquer escrita. Devolve o caminho absoluto.
function validarSaida(valor) {
  if (!valor || valor.startsWith('--')) throw new Error('Informe a pasta depois de --saida.');
  const alvo = path.resolve(RAIZ, valor);
  const dentro = PASTAS_SAIDA.some((pasta) => {
    const relativo = path.relative(pasta, alvo);
    return relativo !== '' && !path.isAbsolute(relativo) && relativo.split(path.sep)[0] !== '..';
  });
  if (!dentro) {
    throw new Error(
      `--saida precisa ser uma pasta dentro de release/ ou .tmp/ do projeto, e não a própria pasta (recebido: ${alvo}).`,
    );
  }
  return alvo;
}

// Copia a extensão para `saida`, apagando antes o que houver lá.
function construirExtensao({ origem = EXTENSAO, saida = DIST } = {}) {
  fs.rmSync(saida, { recursive: true, force: true });
  fs.cpSync(origem, saida, {
    recursive: true,
    filter: (src) => path.basename(src) !== '_metadata',
  });
}

function main(argv) {
  // --saida é validado antes de qualquer escrita.
  const j = argv.indexOf('--saida');
  const saida = j >= 0 ? validarSaida(argv[j + 1]) : DIST;
  construirExtensao({ saida });
  // Mostra a pasta real do build (dist/extensao por padrão, ou a de --saida).
  const rotulo = path.relative(RAIZ, saida).split(path.sep).join('/');
  console.log(`${rotulo} gerado (${saida})`);
}

module.exports = { construirExtensao, validarSaida, EXTENSAO, DIST, RAIZ };

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (erro) {
    console.error(`erro: ${erro.message}`);
    process.exitCode = 1;
  }
}
