'use strict';

// Simulador do feed do Instagram (rota "/") para os testes do feed.js. Só HTML e script locais: nada busca rede.
// A árvore reproduz a medida no DOM real:
//   main > div > div(coluna) > [faixa de Stories, div(flex) > div(--x-width) > [div > LISTA, CARREGADOR]]
// Query da página (lida no carregamento): ?vazio (sem artigos iniciais), ?login (formulário, sem artigo),
// ?article (em /direct/ aparece um artigo). Os testes mudam a estrutura com o objeto window.sim.

const PADRAO_INSTAGRAM = /^https:\/\/(www\.)?instagram\.com\//;

// Corpo do script da página. Fica como função para ser serializada no HTML: não usar nada de Node aqui.
function scriptPagina() {
  const $ = (id) => document.getElementById(id);
  const busca = location.search;
  const IMAGEM = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
  // atraso: ms que a "SPA" espera para desmontar o conteúdo antigo depois do pushState/popstate (0 = na hora).
  const sim = { lotes: 0, atraso: 0 };
  window.sim = sim;

  function artigo(n) {
    const a = document.createElement('article');
    a.setAttribute('data-n', String(n));
    a.style.height = '800px';
    a.innerHTML = '<header><span>usuario' + n + '</span></header>' +
      '<div class="foto" style="height:700px;background:#8ab"></div><footer><span>Curtir</span></footer>';
    return a;
  }

  function artigos(n) {
    const itens = [];
    for (let i = 0; i < n; i++) itens.push(artigo(i + 1));
    return itens;
  }

  function mensagens() {
    const d = document.createElement('div');
    d.className = 'mensagens';
    d.innerHTML = '<div class="msg"><img src="' + IMAGEM + '" width="48" height="48" alt="">' +
      '<a href="/direct/t/1/">Conversa 1</a></div>' +
      '<div class="msg"><img src="' + IMAGEM + '" width="48" height="48" alt=""><a href="/direct/t/2/">Conversa 2</a></div>';
    return d;
  }

  function perfil() {
    const d = document.createElement('div');
    d.className = 'perfil';
    d.innerHTML = '<img src="' + IMAGEM + '" width="96" height="96" alt=""><h1>Perfil simulado</h1>' +
      '<div class="grade"><img src="' + IMAGEM + '" width="120" height="120" alt=""></div>';
    return d;
  }

  function resultadosPesquisa() {
    const d = document.createElement('div');
    d.className = 'resultados';
    let html = '';
    for (let i = 1; i <= 6; i++) {
      html += '<a href="/usuario/conta' + i + '/"><img src="' + IMAGEM + '" width="48" height="48" alt="">' +
        '<span>conta' + i + '</span></a>';
    }
    d.innerHTML = html;
    return d;
  }

  // Página do Explorar, como medida no DOM real: div > [div(pesquisa) > input, div, div(bloco) > [div(grade), carregador]].
  // Com texto na caixa, a grade sai e os resultados (contas) entram no lugar, como no site.
  function explorar() {
    const d = document.createElement('div');
    d.className = 'explorar';
    let grade = '';
    for (let i = 1; i <= 9; i++) {
      grade += '<a href="/p/E' + i + '/"><img src="' + IMAGEM + '" width="120" height="120" alt=""></a>';
    }
    d.innerHTML = '<div class="pesquisa"><div><input placeholder="Pesquisar" aria-label="Entrada da pesquisa"></div></div>' +
      '<div></div><div class="bloco-grade"><div class="grade">' + grade + '</div>' +
      '<div class="carregador-grade"><div role="progressbar"></div></div></div>';
    const bloco = d.querySelector('.bloco-grade');
    d.querySelector('input').addEventListener('input', (evento) => {
      const atual = d.querySelector('.bloco-grade, .resultados');
      atual.replaceWith(evento.target.value ? resultadosPesquisa() : bloco);
    });
    return d;
  }

  function formulario() {
    const f = document.createElement('form');
    f.className = 'login';
    f.innerHTML = '<input name="usuario" aria-label="Usuário"><input name="senha" type="password" aria-label="Senha">' +
      '<button type="button">Entrar</button>';
    return f;
  }

  function sugestoes() {
    const d = document.createElement('div');
    d.className = 'sugestoes';
    d.textContent = 'Sugestões para você';
    return d;
  }

  function modoFeed() {
    return location.pathname === '/' && !busca.includes('login');
  }

  // Carregador: ao aparecer na tela, pede um lote de 5 artigos (só no feed).
  const io = new IntersectionObserver((entradas) => {
    if (entradas.some((e) => e.isIntersecting) && modoFeed()) {
      sim.lotes += 1;
      sim.inserirLote(5);
    }
  });

  function observarCarregador() {
    const c = $('carregador');
    if (c) io.observe(c);
  }

  function renderizar(inicial) {
    const p = location.pathname;
    $('rota').textContent = 'Rota: ' + p;
    let itens;
    if (p === '/' && busca.includes('login')) {
      itens = [formulario()];
    } else if (p === '/') {
      itens = inicial && busca.includes('vazio') ? [] : artigos(3).concat([sugestoes()]);
    } else if (p.startsWith('/direct/')) {
      itens = [mensagens()];
      if (busca.includes('article')) itens.push(artigo(9));
    } else if (p === '/explore/' || p === '/explore') {
      itens = [explorar()];
    } else if (p.startsWith('/explore/search')) {
      itens = [resultadosPesquisa()];
    } else if (p.startsWith('/usuario/')) {
      itens = [perfil()];
    } else if (p.startsWith('/p/')) {
      itens = [artigo(1)];
    } else {
      itens = [];
    }
    $('lista').replaceChildren(...itens);
  }

  // Lote do carregador: vai para a lista de índice dado (0 = a primeira, na ordem do documento).
  sim.inserirLote = (n, indice = 0) => {
    const listas = document.querySelectorAll('.lista');
    if (listas[indice]) listas[indice].append(...artigos(n));
  };

  // Inserção em massa: tudo de uma vez, medido em ms.
  sim.inserirMassa = (n) => {
    const t0 = performance.now();
    const fragmento = document.createDocumentFragment();
    for (let i = 0; i < n; i++) fragmento.appendChild(artigo(i + 1));
    $('lista').appendChild(fragmento);
    return performance.now() - t0;
  };

  // Troca o conteúdo do MESMO nó da lista (sem artigo), como a SPA faz ao reaproveitar o elemento.
  sim.reaproveitarLista = (tipo) => {
    $('lista').replaceChildren(tipo === 'perfil' ? perfil() : mensagens());
  };

  // Cria um bloco da lista (flex > x > [bloco > lista, carregador]) antes ou depois da faixa de Stories.
  // substituir = true troca o bloco atual (com ids); false acrescenta outro bloco, sem ids, para ter duas listas.
  sim.criarFluxo = (antesDaFaixa, substituir = true) => {
    const antigo = $('fluxo');
    if (substituir && antigo) antigo.remove();
    const id = (nome) => (substituir ? ' id="' + nome + '"' : '');
    const fluxo = document.createElement('div');
    fluxo.className = 'fluxo';
    if (substituir) fluxo.id = 'fluxo';
    fluxo.setAttribute('style', 'display:flex;flex-direction:column');
    fluxo.innerHTML = '<div' + id('xw') + ' class="xw" style="--x-width:614px">' +
      '<div' + id('bloco') + '><div' + id('lista') + ' class="lista" style="display:flex;flex-direction:column;padding-top:12px;' +
      'padding-bottom:12px;position:relative"></div></div>' +
      '<div' + id('carregador') + ' class="carregador"><div role="progressbar" aria-label="Carregando"></div></div></div>';
    const faixa = $('faixa');
    if (antesDaFaixa) faixa.before(fluxo);
    else faixa.after(fluxo);
    observarCarregador();
  };

  sim.inserirCarregador = () => {
    if ($('carregador')) return;
    const c = document.createElement('div');
    c.id = 'carregador';
    c.innerHTML = '<div role="progressbar" aria-label="Carregando"></div>';
    $('bloco').after(c);
    observarCarregador();
  };

  sim.removerCarregador = () => {
    const c = $('carregador');
    if (c) {
      io.unobserve(c);
      c.remove();
    }
  };

  // Carregador que ganhou conteúdo interativo e perdeu a barra.
  sim.carregadorComLink = () => {
    const c = $('carregador');
    c.replaceChildren();
    const a = document.createElement('a');
    a.href = '/direct/inbox/';
    a.textContent = 'Mensagens';
    c.append(a);
  };

  sim.inserirNaLista = (tipo) => {
    const lista = $('lista');
    const el = document.createElement(tipo);
    if (tipo === 'input') el.setAttribute('aria-label', 'Pesquisar');
    lista.prepend(el);
  };

  // Bloco HTML (sugestão, enquete) entre dois artigos: depois do primeiro artigo da lista.
  sim.inserirEntreArtigos = (html) => {
    const bloco = document.createElement('div');
    bloco.className = 'sugestao';
    bloco.innerHTML = html;
    $('lista').querySelector('article').after(bloco);
  };

  // Bloco HTML antes do primeiro artigo da lista (como a faixa de Stories ou um campo no topo).
  sim.inserirAntesDosArtigos = (html) => {
    const bloco = document.createElement('div');
    bloco.className = 'topo';
    bloco.innerHTML = html;
    $('lista').prepend(bloco);
  };

  // Painel de pesquisa com imagens/avatares: 'lateral' fica fora de main; 'coluna' fica dentro de main, fora de artigos.
  sim.abrirPesquisa = (onde) => {
    const painel = resultadosPesquisa();
    if (onde === 'coluna') $('faixa').before(painel);
    else $('lateral').append(painel);
  };

  // Modal: diálogo no body, com artigo dentro.
  sim.abrirModal = () => {
    const d = document.createElement('div');
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-modal', 'true');
    d.id = 'modal';
    d.append(artigo(77));
    document.body.append(d);
  };

  // Troca o conteúdo da rota atual, na hora ou depois de sim.atraso ms (feed antigo ainda montado nesse intervalo).
  function renderizarComAtraso() {
    if (sim.atraso > 0) setTimeout(() => renderizar(false), sim.atraso);
    else renderizar(false);
  }

  // Muda o primeiro artigo da lista para outro conteúdo SEM trocar o nó (o React reaproveitando o elemento).
  sim.reaproveitarArtigo = () => {
    const a = $('lista').querySelector('article');
    const novo = artigo(55);
    a.setAttribute('data-n', '55');
    a.replaceChildren(...novo.childNodes);
  };

  // Post aberto em modal por cima do feed: a URL vira /p/ID/, o feed continua montado e o diálogo entra no body.
  sim.abrirPostModal = () => {
    history.pushState({}, '', '/p/MODAL/');
    sim.abrirModal();
  };

  sim.fecharModal = () => {
    const m = $('modal');
    if (m) m.remove();
    history.back();
  };

  // Vídeo mudo e reproduzível sem arquivo nem rede (canvas -> MediaStream).
  sim.criarVideo = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    canvas.getContext('2d').fillRect(0, 0, 16, 16);
    const v = document.createElement('video');
    v.muted = true;
    v.srcObject = canvas.captureStream(5);
    return v;
  };

  document.addEventListener('click', (evento) => {
    const alvo = evento.target.closest('a[href], [data-nav]');
    if (!alvo) return;
    const destino = alvo.getAttribute('data-nav') || alvo.getAttribute('href');
    if (!destino || !destino.startsWith('/')) return;
    evento.preventDefault();
    history.pushState({}, '', destino);
    renderizarComAtraso();
  });

  window.addEventListener('popstate', renderizarComAtraso);

  renderizar(true);
  observarCarregador();
}

function paginaFeed() {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Instagram simulado (feed)</title>
<style>
  body { margin: 0; font: 14px sans-serif; }
  nav { display: flex; gap: 8px; padding: 8px; }
  .raiz { display: flex; justify-content: center; }
  .coluna { width: 614px; flex: none; }
  .lateral-sugestoes { width: 320px; flex: none; margin-left: 64px; padding: 16px; }
  .menu-lateral { width: 72px; flex: none; }
  @media (max-width: 1100px) { .lateral-sugestoes { display: none; } }
  @media (max-width: 700px) { .coluna { width: 100%; } .menu-lateral { display: none; } }
  .foto { background: #8ab; }
  .msg { display: flex; gap: 8px; padding: 8px; }
  .resultados { display: flex; flex-wrap: wrap; gap: 8px; padding: 8px; }
  .perfil { padding: 8px; }
  .sugestoes { padding: 16px; }
  [role=progressbar] { display: block; height: 24px; }
</style>
</head>
<body>
<nav>
  <a href="/">Início</a>
  <a href="/explore/">Explorar</a>
  <a href="/reels/">Reels</a>
  <a href="/direct/inbox/">Direct</a>
  <a href="/usuario/">Perfil</a>
  <a href="/explore/search/">Pesquisar</a>
  <a href="/stories/navstory/1/">Story no menu</a>
</nav>
<main role="main">
  <div class="raiz">
    <div class="menu-lateral">Menu</div>
    <div class="coluna" id="coluna">
      <div id="faixa" role="presentation" style="height:124px">
        <div role="list" aria-label="Stories">
          <a href="/stories/usuario/123/" aria-label="Story usuario">Story usuario</a>
          <button type="button" data-nav="/stories/outra/456/" aria-label="Story de outra">Story de outra</button>
        </div>
      </div>
      <div id="fluxo" class="fluxo" style="display:flex;flex-direction:column">
        <div id="xw" class="xw" style="--x-width:614px">
          <div id="bloco">
            <div id="lista" class="lista" style="display:flex;flex-direction:column;padding-top:12px;padding-bottom:12px;position:relative"></div>
          </div>
          <div id="carregador"><div role="progressbar" aria-label="Carregando"></div></div>
        </div>
      </div>
    </div>
    <div class="lateral-sugestoes" id="sugestoes-lateral">Sugestões para você</div>
  </div>
</main>
<aside id="lateral"></aside>
<p id="rota"></p>
<script>(${scriptPagina.toString()})();</script>
</body>
</html>`;
}

// Serve qualquer página de instagram.com com o feed simulado. Registrado depois do simulador comum,
// então tem prioridade sobre a rota genérica dele (o Playwright casa a última rota registrada primeiro).
async function servirFeed(contexto, registro) {
  await contexto.route(PADRAO_INSTAGRAM, (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    registro.servidas.push(caminho);
    return rota.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: paginaFeed() });
  });
}

module.exports = { servirFeed, paginaFeed };
