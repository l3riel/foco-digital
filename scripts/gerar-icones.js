#!/usr/bin/env node
// Gera os PNGs do ícone (apple-touch-icon e ícones do manifesto) a partir de painel/icone.svg.
// Usa o Chromium do Playwright, que já é dependência de desenvolvimento. Uso: npm run icones.

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const PASTA = path.resolve(__dirname, '..', 'painel');
const SVG = fs.readFileSync(path.join(PASTA, 'icone.svg'), 'utf8');
const SAIDAS = [
  { nome: 'apple-touch-icon.png', lado: 180 },
  { nome: 'icone-192.png', lado: 192 },
  { nome: 'icone-512.png', lado: 512 }
];

async function main() {
  const navegador = await chromium.launch();
  try {
    for (const { nome, lado } of SAIDAS) {
      const pagina = await navegador.newPage({ viewport: { width: lado, height: lado }, deviceScaleFactor: 1 });
      const svg = SVG.replace('<svg ', `<svg width="${lado}" height="${lado}" `);
      await pagina.setContent(`<!doctype html><style>html,body{margin:0}svg{display:block}</style>${svg}`);
      await pagina.screenshot({ path: path.join(PASTA, nome), clip: { x: 0, y: 0, width: lado, height: lado } });
      await pagina.close();
      console.log(`${nome}  ${lado}x${lado}`);
    }
  } finally {
    await navegador.close();
  }
}

main().catch((erro) => {
  console.error(erro);
  process.exit(1);
});
