'use strict';

// Gera as imagens do README (npm run imagens).
// Diagramas e antes/depois: SVG desenhado aqui. Avisos: captura da extensão real num Instagram simulado.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('@playwright/test');
const { STORIES_SEGUIDOS, ESPERA_STORIES_SEGUNDOS, CHAVE_SEQUENCIA, LIMITE_SEGUNDOS, CHAVE_ARMAZENAMENTO, dataLocal } = require('../../src/limites.js');

const PASTA = __dirname;
const EXTENSAO = path.resolve(__dirname, '..', '..', 'extensao');
const MINUTOS = LIMITE_SEGUNDOS / 60;

const COR = {
  papel: '#FBF8F3', tinta: '#16302F', suave: '#5B6E6C', linha: '#D9D2C5',
  marca: '#0E5C5A', claro: '#DCEBE8', ocre: '#C77F2B', ocreClaro: '#F6E7D2',
  barra: '#C2453F', barraClaro: '#F8DEDB', azul: '#4457B8', cinza: '#48565A',
};
const TIPOS = {
  site: { f: COR.cinza, t: '#fff', s: '#DCE3E4' },
  nosso: { f: COR.claro, t: COR.marca, s: '#2F6B68' },
  marca: { f: COR.marca, t: '#fff', s: '#CFE5E2' },
  dado: { f: COR.ocreClaro, t: '#8A5212', s: '#8A5212' },
  barra: { f: COR.barraClaro, t: '#9B2F2A', s: '#9B2F2A' },
  decisao: { f: '#fff', t: COR.tinta, s: COR.suave, b: COR.tinta },
};

const caixa = (x, y, w, tipo, titulo, sub, h = 76) => {
  const c = TIPOS[tipo];
  return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${c.f}" ${c.b ? `stroke="${c.b}" stroke-width="2" stroke-dasharray="7 5"` : ''}/>
  <text x="${x + w / 2}" y="${y + h / 2 - 4}" text-anchor="middle" font-size="19" font-weight="700" fill="${c.t}">${titulo}</text>
  <text x="${x + w / 2}" y="${y + h / 2 + 20}" text-anchor="middle" font-size="15" fill="${c.s}">${sub}</text></g>`;
};
// pontos: [[x, y], ...]. O rótulo fica em [x, y], sobre a linha.
const seta = (pontos, cor, rotulo, em) => {
  const id = cor.slice(1);
  let s = `<polyline points="${pontos.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${cor}" stroke-width="2.5" stroke-dasharray="8 5" marker-end="url(#p${id})"/>`;
  if (rotulo) {
    const w = rotulo.length * 8.2 + 26;
    s += `<rect x="${em[0] - w / 2}" y="${em[1] - 14}" width="${w}" height="28" rx="14" fill="${cor}"/><text x="${em[0]}" y="${em[1] + 5}" text-anchor="middle" font-size="14.5" font-weight="700" fill="#fff">${rotulo}</text>`;
  }
  return s;
};
const grupo = (x, y, w, h, nome) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="none" stroke="${COR.linha}" stroke-width="2" stroke-dasharray="7 6"/><text x="${x + 20}" y="${y + 30}" font-size="14" font-weight="700" letter-spacing="1.4" fill="#8A6A3C">${nome}</text>`;
const nota = (x, y, t) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="15" fill="${COR.suave}">${t}</text>`;
const folha = (w, h, titulo, sub, corpo) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="'Segoe UI', system-ui, sans-serif">
<defs>${[COR.marca, COR.azul, COR.barra, COR.ocre].map((c) => `<marker id="p${c.slice(1)}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="${c}"/></marker>`).join('')}</defs>
<rect width="${w}" height="${h}" fill="${COR.papel}"/>
<text x="40" y="58" font-size="32" font-weight="800" fill="${COR.tinta}">${titulo}</text>
<text x="40" y="90" font-size="18" fill="${COR.suave}">${sub}</text>${corpo}</svg>`;

function visaoGeral() {
  const { marca, azul, barra, ocre } = COR;
  return folha(1400, 700, 'Foco Digital', 'O que acontece entre você abrir o Instagram e a página aparecer.', [
    grupo(30, 120, 300, 540, 'INSTAGRAM WEB'),
    grupo(400, 120, 630, 540, 'EXTENSÃO, NO SEU CHROME'),
    grupo(1100, 120, 270, 540, 'O QUE VOCÊ VÊ'),
    caixa(60, 175, 240, 'site', 'Abrir um endereço', '/reels/, /explore/'),
    caixa(60, 345, 240, 'site', 'Clicar dentro do site', 'a página não recarrega'),
    caixa(60, 540, 240, 'site', 'Aba visível', 'o relógio corre'),
    caixa(430, 175, 250, 'marca', 'Regras de rede', 'rules/reels.json'),
    caixa(430, 345, 250, 'nosso', 'Aviso de rota', 'rota-pagina.js'),
    caixa(760, 260, 240, 'nosso', 'Reels e Explorar', 'instagram.js'),
    caixa(760, 385, 240, 'nosso', 'Feed inicial', 'feed.js'),
    caixa(760, 510, 240, 'nosso', 'Limites do dia', 'limites.js'),
    caixa(430, 540, 250, 'dado', 'Contador do dia', 'só neste Chrome'),
    caixa(1125, 175, 220, 'barra', 'Volta ao início', 'Reels e Explorar'),
    caixa(1125, 385, 220, 'barra', 'Feed vazio', 'Stories e Direct ficam'),
    caixa(1125, 510, 220, 'barra', 'Aviso na tela', `pausa em ${STORIES_SEGUIDOS} stories ou ${MINUTOS} min`),
    seta([[300, 213], [427, 213]], marca, 'endereço', [364, 213]),
    seta([[680, 213], [1122, 213]], barra, 'redireciona', [880, 213]),
    seta([[300, 383], [427, 383]], azul, 'rota nova', [364, 383]),
    seta([[680, 383], [720, 383], [720, 298], [757, 298]], azul),
    seta([[680, 383], [720, 383], [720, 423], [757, 423]], azul),
    seta([[720, 423], [720, 535], [757, 535]], azul),
    seta([[1000, 298], [1060, 298], [1060, 235], [1122, 235]], barra),
    seta([[1000, 423], [1122, 423]], barra),
    seta([[1000, 548], [1122, 548]], barra),
    seta([[300, 578], [427, 578]], ocre, 'segundos', [364, 578]),
    seta([[757, 565], [683, 565]], ocre),
    seta([[683, 565], [757, 565]], ocre),
    nota(555, 640, 'data, segundos e stories do dia'),
  ].join(''));
}

function fluxo(nome, titulo, sub, passos) {
  const [a, b, c, sim, nao, dado] = passos;
  return folha(1400, 470, titulo, sub, [
    caixa(40, 190, 250, 'site', ...a), caixa(390, 190, 260, 'nosso', ...b), caixa(750, 190, 260, 'decisao', ...c),
    caixa(1120, 130, 240, 'marca', ...sim), caixa(1120, 270, 240, 'barra', ...nao), caixa(390, 350, 260, 'dado', ...dado),
    seta([[290, 228], [387, 228]], COR.azul), seta([[650, 228], [747, 228]], COR.azul),
    seta([[1010, 215], [1065, 215], [1065, 168], [1117, 168]], COR.marca, 'sim', [1065, 190]),
    seta([[1010, 241], [1065, 241], [1065, 308], [1117, 308]], COR.barra, 'não', [1065, 276]),
    seta([[520, 266], [520, 347]], COR.ocre, 'grava', [520, 306]),
    nota(1240, 385, 'volta à meia-noite'),
  ].join(''));
}

function antesDepois() {
  const tela = (x, rotulo, cor, dentro) => `<g transform="translate(${x} 130)">
    <rect width="640" height="430" rx="16" fill="#fff" stroke="${COR.linha}" stroke-width="2"/><path d="M0 44h640" stroke="${COR.linha}" stroke-width="2"/>
    ${[0, 1, 2].map((i) => `<circle cx="${24 + i * 18}" cy="22" r="5" fill="${COR.linha}"/>`).join('')}
    <rect x="90" y="12" width="300" height="20" rx="10" fill="#F1ECE3"/><text x="106" y="27" font-size="12.5" fill="${COR.suave}">instagram.com</text>
    <rect x="520" y="9" width="100" height="26" rx="13" fill="${cor}"/><text x="570" y="27" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">${rotulo}</text>${dentro}</g>`;
  const menu = (itens) => itens.map(([n, some], i) => `<g opacity="${some ? 1 : 0.9}"><circle cx="34" cy="${84 + i * 42}" r="9" fill="${some ? COR.barra : '#C9D3D2'}"/><text x="54" y="${89 + i * 42}" font-size="15" font-weight="${some ? 700 : 400}" fill="${some ? COR.barra : COR.tinta}">${n}</text></g>`).join('');
  const stories = [0, 1, 2, 3, 4].map((i) => `<circle cx="${222 + i * 62}" cy="92" r="23" fill="#EAF1F0" stroke="${COR.ocre}" stroke-width="3"/>`).join('');
  const post = (y, h) => `<rect x="196" y="${y}" width="290" height="${h}" rx="10" fill="#F4E3E1"/><circle cx="218" cy="${y + 22}" r="10" fill="#E2B5B1"/><rect x="236" y="${y + 16}" width="90" height="11" rx="5" fill="#E2B5B1"/><rect x="196" y="${y + 44}" width="290" height="${h - 44}" fill="#E9C7C4"/>`;
  return folha(1400, 600, 'Antes e depois', 'Ilustração da página inicial do Instagram no computador.', [
    tela(40, 'Antes', COR.barra, menu([['Início'], ['Reels', 1], ['Explorar', 1], ['Mensagens'], ['Pesquisa'], ['Perfil']]) + stories + post(136, 190) + post(338, 90) + `<path d="M512 150v250m-9-12 9 12 9-12" fill="none" stroke="${COR.barra}" stroke-width="3"/><text x="530" y="280" font-size="15" font-weight="700" fill="${COR.barra}">sem fim</text>`),
    tela(720, 'Depois', COR.marca, menu([['Início'], ['Mensagens'], ['Pesquisa'], ['Perfil']]) + stories + `<text x="341" y="190" text-anchor="middle" font-size="15" fill="${COR.suave}">Feed bloqueado pelo Foco Digital</text>`),
  ].join(''));
}

async function salvarSvg(pagina, nome, svg) {
  const [, w, h] = svg.match(/width="(\d+)" height="(\d+)"/);
  await pagina.setViewportSize({ width: Number(w), height: Number(h) });
  await pagina.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
  await pagina.screenshot({ path: path.join(PASTA, `${nome}.png`) });
}

// Os avisos vêm da extensão de verdade. O estado do dia é gravado antes, pelo mundo isolado dela.
async function capturarAvisos() {
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'foco-imagens-'));
  const ctx = await chromium.launchPersistentContext(perfil, {
    channel: 'chromium', headless: true, viewport: { width: 900, height: 520 }, colorScheme: 'dark', deviceScaleFactor: 2,
    args: [`--disable-extensions-except=${EXTENSAO}`, `--load-extension=${EXTENSAO}`], ignoreDefaultArgs: ['--disable-extensions'],
  });
  try {
    await ctx.route('**/*', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Instagram simulado</title><body></body>' }));
    const pagina = await ctx.newPage();
    const cdp = await ctx.newCDPSession(pagina);
    const mundos = [];
    cdp.on('Runtime.executionContextCreated', (e) => mundos.push(e.context));
    cdp.on('Runtime.executionContextsCleared', () => { mundos.length = 0; });
    await cdp.send('Runtime.enable');
    const casos = [
      ['aviso-stories', '/stories/exemplo/6/', { segundos: 60 }, true],
      ['aviso-tempo', '/direct/inbox/', { segundos: LIMITE_SEGUNDOS }, false],
    ];
    for (const [nome, rota, parcial, comEspera] of casos) {
      await pagina.goto('https://www.instagram.com/usuario/');
      const mundo = mundos.find((m) => m.origin.startsWith('chrome-extension://'));
      const estado = { [CHAVE_ARMAZENAMENTO]: { data: dataLocal(), ...parcial } };
      await cdp.send('Runtime.evaluate', { contextId: mundo.id, awaitPromise: true, expression: `chrome.storage.local.set(${JSON.stringify(estado)})` });
      // A espera dos stories mora em chrome.storage.local: simula 5 stories vistos e 28 s de espera já corridos.
      const sequencia = comEspera
        ? { vistos: ['a/1', 'b/2', 'c/3', 'd/4', 'e/5'], fimEspera: Date.now() + (ESPERA_STORIES_SEGUNDOS - 12) * 1000, pendente: 'f/6', isenta: null, ultimoVisto: Date.now() }
        : null;
      const gravacao = sequencia ? `chrome.storage.local.set(${JSON.stringify({ [CHAVE_SEQUENCIA]: sequencia })})` : `chrome.storage.local.remove('${CHAVE_SEQUENCIA}')`;
      await cdp.send('Runtime.evaluate', { contextId: mundo.id, awaitPromise: true, expression: gravacao });
      await pagina.goto(`https://www.instagram.com${rota}`);
      await pagina.getByRole('alertdialog').waitFor();
      await pagina.screenshot({ path: path.join(PASTA, `${nome}.png`) });
    }
  } finally {
    await ctx.close();
    fs.rmSync(perfil, { recursive: true, force: true });
  }
}

async function main() {
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage({ deviceScaleFactor: 2 });
  await salvarSvg(pagina, 'visao-geral', visaoGeral());
  await salvarSvg(pagina, 'antes-depois', antesDepois());
  await salvarSvg(pagina, 'fluxo-stories', fluxo('stories', 'Pausa nos stories', `A cada ${STORIES_SEGUIDOS} stories seguidos, ${ESPERA_STORIES_SEGUNDOS} s de espera. Rever o mesmo não conta.`, [
    ['Abrir um story', 'a URL muda a cada um'], ['Identifica o story', 'pela URL, sem ler nada'], ['Já viu ' + STORIES_SEGUIDOS + ' seguidos', 'sem sair dos stories?'],
    ['Story abre', 'e entra na sequência'], ['Aviso na tela', `espera de ${ESPERA_STORIES_SEGUNDOS} s ou Sair`], ['Sequência da aba', 'sobrevive ao F5']]));
  await salvarSvg(pagina, 'fluxo-tempo', fluxo('tempo', 'Limite de tempo', `${MINUTOS} minutos por dia, somando todas as abas visíveis.`, [
    ['Instagram aberto', 'em aba visível'], ['Soma o tempo', 'aba escondida não conta'], ['Ainda tem tempo', `nos ${MINUTOS} minutos?`],
    ['Segue normal', 'nada aparece'], ['Aviso na tela', 'site todo bloqueado'], ['Segundos do dia', 'somados entre abas']]));
  await navegador.close();
  await capturarAvisos();
  console.log('imagens geradas em docs/imagens');
}

main().catch((erro) => {
  console.error(erro);
  process.exitCode = 1;
});
