'use strict';

// Copia src/regras.js para extensao/lib/regras.js. A extensão não pode importar módulos
// fora da sua pasta, então a cópia é o que o Chrome/Edge carrega. Não editar a cópia à mão.
const fs = require('node:fs');
const path = require('node:path');

const raiz = path.resolve(__dirname, '..');
const origem = path.join(raiz, 'src', 'regras.js');
const destino = path.join(raiz, 'extensao', 'lib', 'regras.js');

fs.mkdirSync(path.dirname(destino), { recursive: true });
fs.copyFileSync(origem, destino);
console.log(`sincronizado: ${path.relative(raiz, destino)}`);
