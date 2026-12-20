'use strict';

// Servidor HTTPS local que faz o papel de instagram.com.
// Só responde a 127.0.0.1. O Chromium de teste manda os nomes para cá com
// --host-resolver-rules, e qualquer outro nome não resolve (MAP * ~NOTFOUND).
// O registro de acessos é a prova: se um pedido não chega aqui, foi bloqueado antes da rede.
const https = require('node:https');
const { gerarCertificado } = require('./certificado.js');

const HOSTS_TESTE = [
  'www.instagram.com',
  'instagram.com',
];

const CONTEUDO = {
  'www.instagram.com': 'Feed simulado',
  'instagram.com': 'Feed simulado',
};

async function iniciarServidor() {
  const acessos = [];
  const { key, cert } = gerarCertificado([...HOSTS_TESTE, '127.0.0.1']);
  const servidor = https.createServer({ key, cert }, (req, res) => {
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    acessos.push({ host, caminho: req.url.split('?')[0] });
    const corpo = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">` +
      `<title>${CONTEUDO[host] || 'Desconhecido'}</title></head>` +
      `<body><h1>${CONTEUDO[host] || 'Desconhecido'}</h1></body></html>`;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(corpo);
  });
  await new Promise((resolver) => servidor.listen(0, '127.0.0.1', resolver));
  const { port } = servidor.address();
  return {
    porta: port,
    acessos,
    // Regra do Chromium: cada nome de teste aponta para o servidor; o resto não resolve.
    regrasDeResolucao() {
      const mapas = HOSTS_TESTE.map((h) => `MAP ${h} 127.0.0.1:${port}`);
      mapas.push('MAP * ~NOTFOUND');
      return `--host-resolver-rules=${mapas.join(',')}`;
    },
    // Pedidos que chegaram ao servidor para um host e caminho (sem query).
    chegou(host, caminho) {
      return acessos.some((a) => a.host === host && a.caminho === caminho);
    },
    fechar() {
      return new Promise((resolver) => servidor.close(resolver));
    },
  };
}

module.exports = { iniciarServidor, HOSTS_TESTE };
