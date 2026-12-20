'use strict';

// Gera um certificado TLS autoassinado (ECDSA P-256) só para o servidor de teste local.
// Sem openssl e sem dependência nova: a estrutura DER é montada aqui mesmo.
// O certificado nunca sai da pasta temporária do teste e não é commitado.
const crypto = require('node:crypto');

function comprimento(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  for (let v = n; v > 0; v >>= 8) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

const tlv = (tag, conteudo) => Buffer.concat([Buffer.from([tag]), comprimento(conteudo.length), conteudo]);
const seq = (...partes) => tlv(0x30, Buffer.concat(partes));
const conjunto = (...partes) => tlv(0x31, Buffer.concat(partes));
const contexto = (numero, conteudo) => tlv(0xa0 | numero, conteudo);
const octeto = (conteudo) => tlv(0x04, conteudo);
const bits = (conteudo) => tlv(0x03, Buffer.concat([Buffer.from([0]), conteudo]));
const texto = (s) => tlv(0x0c, Buffer.from(s, 'utf8'));
const inteiro = (bytes) => {
  const b = Buffer.from(bytes);
  return tlv(0x02, b[0] & 0x80 ? Buffer.concat([Buffer.from([0]), b]) : b);
};

function oid(valor) {
  const [primeiro, segundo, ...resto] = valor.split('.').map(Number);
  const bytes = [40 * primeiro + segundo];
  for (const v of resto) {
    const grupo = [v & 0x7f];
    for (let n = v >> 7; n > 0; n >>= 7) grupo.unshift((n & 0x7f) | 0x80);
    bytes.push(...grupo);
  }
  return tlv(0x06, Buffer.from(bytes));
}

function tempo(data) {
  const p = (n) => String(n).padStart(2, '0');
  const s = `${data.getUTCFullYear()}${p(data.getUTCMonth() + 1)}${p(data.getUTCDate())}` +
    `${p(data.getUTCHours())}${p(data.getUTCMinutes())}${p(data.getUTCSeconds())}Z`;
  return tlv(0x18, Buffer.from(s, 'ascii'));
}

const OID_ECDSA_SHA256 = '1.2.840.10045.4.3.2';

function gerarCertificado(nomes) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const nome = seq(conjunto(seq(oid('2.5.4.3'), texto('foco-digital-teste'))));
  const agora = Date.now();
  const extensoes = [
    seq(oid('2.5.29.19'), octeto(seq())),
    seq(
      oid('2.5.29.17'),
      octeto(seq(...nomes.map((n) => (
        /^\d+\.\d+\.\d+\.\d+$/.test(n)
          ? tlv(0x87, Buffer.from(n.split('.').map(Number)))
          : tlv(0x82, Buffer.from(n, 'ascii'))
      )))),
    ),
  ];
  const tbs = seq(
    contexto(0, inteiro([2])),
    inteiro(crypto.randomBytes(8)),
    seq(oid(OID_ECDSA_SHA256)),
    nome,
    seq(tempo(new Date(agora - 3600_000)), tempo(new Date(agora + 30 * 86400_000))),
    nome,
    publicKey.export({ type: 'spki', format: 'der' }),
    contexto(3, seq(...extensoes)),
  );
  const assinatura = crypto.sign('sha256', tbs, privateKey);
  const der = seq(tbs, seq(oid(OID_ECDSA_SHA256)), bits(assinatura));
  const base64 = der.toString('base64').match(/.{1,64}/g).join('\n');
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    cert: `-----BEGIN CERTIFICATE-----\n${base64}\n-----END CERTIFICATE-----\n`,
  };
}

module.exports = { gerarCertificado };
