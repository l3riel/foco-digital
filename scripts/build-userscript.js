'use strict';

// Gera userscript/foco-digital.user.js (para o quoid/userscripts no Safari iOS).
// Junta: cabeçalho de metadados (versão vinda do package.json) + src/regras.js dentro de uma IIFE
// + userscript/corpo.js. Sem dependências externas, sem @require e sem rede.
// Uso: node scripts/build-userscript.js

const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..');
const SAIDA = path.join(RAIZ, 'userscript', 'foco-digital.user.js');
const SAIDA_DIAGNOSTICO = path.join(RAIZ, 'userscript', 'foco-digital-diagnostico.user.js');
const CORPO = path.join(RAIZ, 'userscript', 'corpo.js');
const DIAGNOSTICO = path.join(RAIZ, 'userscript', 'diagnostico.js');
// Versão do build de diagnóstico: separada da versão do pacote para não confundir com a release normal.
const VERSAO_DIAGNOSTICO = '0.1.1-diag.3';
const REGRAS = path.join(RAIZ, 'src', 'regras.js');
const PACOTE = path.join(RAIZ, 'package.json');

// Normaliza quebras de linha: o build tem que ser igual no Windows e no Linux.
function lerTexto(arquivo) {
  return fs.readFileSync(arquivo, 'utf8').replace(/\r\n/g, '\n');
}

function recuar(texto, espacos = 2) {
  const margem = ' '.repeat(espacos);
  return texto
    .replace(/\n+$/, '')
    .split('\n')
    .map((linha) => (linha ? margem + linha : linha))
    .join('\n');
}

function cabecalho(versao, { diagnostico = false } = {}) {
  const nome = diagnostico ? 'Foco Digital (Instagram) - diagnóstico' : 'Foco Digital (Instagram)';
  const descricao = diagnostico
    ? '// @description  Diagnóstico opt-in do Foco Digital: mostra um selo e registra o que acontece com Reels e Explorar. Não muda o bloqueio.'
    : '// @description  Esconde Reels e Explorar no Instagram (Safari iOS). Pesquisa e Stories continuam.';
  return [
    '// ==UserScript==',
    `// @name         ${nome}`,
    `// @version      ${versao}`,
    descricao,
    '// @match        https://www.instagram.com/*',
    '// @run-at       document-start',
    '// @inject-into  content',
    '// @noframes',
    '// @grant        none',
    '// ==/UserScript==',
    '',
  ].join('\n');
}

// `module` local faz o src/regras.js usar o ramo module.exports e não poluir o escopo global.
// Com `diagnostico`, o módulo de diagnóstico entra antes do corpo e só nesse build.
function gerarUserscript({ versao, regras, corpo, diagnostico }) {
  const partes = [
    cabecalho(versao, { diagnostico: Boolean(diagnostico) }),
    '(function () {',
    "  'use strict';",
    '',
    '  const FocoRegras = (function () {',
    '    const module = { exports: {} };',
    recuar(regras, 4),
    '    return module.exports;',
    '  })();',
    '',
  ];
  if (diagnostico) partes.push(recuar(diagnostico), '');
  partes.push(recuar(corpo), '})();', '');
  return partes.join('\n');
}

function construir() {
  const versao = JSON.parse(lerTexto(PACOTE)).version;
  return gerarUserscript({
    versao,
    regras: lerTexto(REGRAS),
    corpo: lerTexto(CORPO),
  });
}

// Gancho do diagnóstico: marca a tentativa logo antes de cada location.replace(FEED) do corpo.
// Só o build de diagnóstico passa por aqui; o build normal usa o corpo intacto.
const CHAMADA_REPLACE = 'location.replace(FEED);';
const ETAPAS_REPLACE = ['tentado-carga', 'tentado-spa'];

function ganchoDiagnostico(corpo) {
  const partes = corpo.split(CHAMADA_REPLACE);
  if (partes.length - 1 !== ETAPAS_REPLACE.length) {
    throw new Error(`o corpo deve ter ${ETAPAS_REPLACE.length} chamadas de ${CHAMADA_REPLACE}, encontrei ${partes.length - 1}`);
  }
  let saida = partes[0];
  ETAPAS_REPLACE.forEach((etapa, i) => {
    saida += `diagMarcar('${etapa}'); ${CHAMADA_REPLACE}${partes[i + 1]}`;
  });
  return saida;
}

function construirDiagnostico() {
  return gerarUserscript({
    versao: VERSAO_DIAGNOSTICO,
    regras: lerTexto(REGRAS),
    corpo: ganchoDiagnostico(lerTexto(CORPO)),
    diagnostico: lerTexto(DIAGNOSTICO),
  });
}

module.exports = {
  construir,
  construirDiagnostico,
  gerarUserscript,
  SAIDA,
  SAIDA_DIAGNOSTICO,
  VERSAO_DIAGNOSTICO,
};

if (require.main === module) {
  try {
    fs.writeFileSync(SAIDA, construir());
    fs.writeFileSync(SAIDA_DIAGNOSTICO, construirDiagnostico());
    console.log(`userscript gerado: ${SAIDA}`);
    console.log(`userscript de diagnóstico gerado: ${SAIDA_DIAGNOSTICO}`);
  } catch (erro) {
    console.error(`erro: ${erro.message}`);
    process.exitCode = 1;
  }
}
