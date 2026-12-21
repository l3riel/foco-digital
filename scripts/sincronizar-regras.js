'use strict';

// Copia os módulos de src/ (regras.js, limites.js, youtube.js) para extensao/lib/. A extensão não pode importar módulos
// fora da sua pasta, então a cópia é o que o Chrome/Edge carrega. Não editar as cópias à mão.
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.resolve(__dirname, '..');
// Módulos de lógica pura: cada um de src/ vai para extensao/lib/ com o mesmo nome.
const MODULOS = ['regras.js', 'limites.js', 'youtube.js'];

for (const modulo of MODULOS) {
  const origem = path.join(raiz, 'src', modulo);
  const destino = path.join(raiz, 'extensao', 'lib', modulo);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.copyFileSync(origem, destino);
  console.log(`sincronizado: ${path.relative(raiz, destino)}`);
}
