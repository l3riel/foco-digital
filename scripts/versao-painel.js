// Dados de versão do userscript estável, lidos do próprio arquivo (cabeçalho @version, tamanho e SHA-256).
// Usado pelo servidor local e pelo empacotador para gerar versao.json e versao.js do painel.

const crypto = require('node:crypto');
const fs = require('node:fs');

function lerVersao(caminhoUserscript) {
  const conteudo = fs.readFileSync(caminhoUserscript);
  const cabecalho = /^\/\/\s*@version\s+(\S+)/m.exec(conteudo.toString('utf8'));
  if (!cabecalho) throw new Error(`sem @version em ${caminhoUserscript}`);
  return {
    arquivo: 'foco-digital.user.js',
    versao: cabecalho[1],
    bytes: conteudo.length,
    sha256: crypto.createHash('sha256').update(conteudo).digest('hex')
  };
}

// versao.js define uma global: o painel lê a versão sem fetch nem XHR.
function versaoComoJs(dados) {
  return `window.FOCO_VERSAO = ${JSON.stringify(dados)};\n`;
}

function versaoComoJson(dados) {
  return JSON.stringify(dados, null, 2) + '\n';
}

module.exports = { lerVersao, versaoComoJs, versaoComoJson };
