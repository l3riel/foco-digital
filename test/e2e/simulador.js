'use strict';

// Simula instagram.com e youtube.com por interceptação de rota.
// Nenhuma requisição sai da máquina: o que não for simulado é abortado e registrado.

const PADRAO_INSTAGRAM = /^https:\/\/(www\.)?instagram\.com\//;
const PADRAO_YOUTUBE = /^https:\/\/(www\.|m\.)?youtube\.com\//;

// Página fake do Instagram: menu com links e navegação SPA via pushState.
function paginaInstagram(caminho) {
  return `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>Instagram simulado</title></head>
<body>
  <div role="list" aria-label="Stories">
    <a href="/stories/usuario/123/">Story usuario</a>
    <button type="button" data-nav="/stories/outra/456/" aria-label="Story de outra">Story de outra</button>
  </div>
  <nav>
    <a href="/">Início</a>
    <a href="/explore/">Explorar</a>
    <a href="/reels/">Reels</a>
    <a href="/direct/inbox/">Direct</a>
    <a href="/stories/navstory/1/">Story no menu</a>
    <a href="#" aria-label="Pesquisa">Pesquisa</a>
    <a href="/explore/search/">Pesquisar</a>
    <a href="/explore/" aria-label="Pesquisar e explorar">Buscar</a>
    <button type="button" data-nav="/reels/" id="btn-reels">Abrir Reels pela SPA</button>
    <button type="button" data-nav="/explore/" id="btn-explorar">Abrir Explorar pela SPA</button>
  </nav>
  <ul id="parecidos">
    <li><a href="/reelsx/">Reelsx</a></li>
    <li><a href="/usuario/reels/">Reels do usuário</a></li>
    <li><a href="/explorer/">Explorer</a></li>
    <li><a href="/explore_x/">Explore x</a></li>
    <li><a href="/explore/tags/gatos/">Tag gatos</a></li>
  </ul>
  <a id="reaproveitado" href="/reel/ABC/">Link reaproveitado</a>
  <button type="button" id="btn-reaproveitar">Reaproveitar link</button>
  <main id="rota">Rota: ${caminho}</main>
  <script>
    function renderizar() {
      document.getElementById('rota').textContent = 'Rota: ' + location.pathname;
    }
    function navegar(destino) {
      history.pushState({}, '', destino);
      renderizar();
    }
    document.addEventListener('click', (evento) => {
      const alvo = evento.target.closest('a[href], [data-nav]');
      if (!alvo) return;
      const destino = alvo.getAttribute('data-nav') || alvo.getAttribute('href');
      if (!destino || !destino.startsWith('/')) return;
      evento.preventDefault();
      navegar(destino);
    });
    document.getElementById('btn-reaproveitar').addEventListener('click', () => {
      document.getElementById('reaproveitado').setAttribute('href', '/stories/reuso/9/');
    });
    window.addEventListener('popstate', renderizar);
    renderizar();
  </script>
</body>
</html>`;
}

// Página fake do YouTube: os blocos de Shorts com as tags reais e navegação SPA via pushState,
// disparando yt-navigate-finish como o site faz.
function paginaYoutube(caminho) {
  return `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>YouTube simulado</title></head>
<body>
  <ytd-guide-renderer>
    <ytd-guide-entry-renderer id="guia-inicio"><a href="/" title="Início">Início</a></ytd-guide-entry-renderer>
    <ytd-guide-entry-renderer id="guia-shorts"><a title="Shorts">Shorts</a></ytd-guide-entry-renderer>
    <ytd-guide-entry-renderer id="guia-inscricoes"><a href="/feed/subscriptions" title="Inscrições">Inscrições</a></ytd-guide-entry-renderer>
  </ytd-guide-renderer>
  <ytd-mini-guide-entry-renderer id="mini-shorts" aria-label="Shorts"><a title="Shorts">Shorts</a></ytd-mini-guide-entry-renderer>
  <ytd-rich-grid-renderer>
    <ytd-rich-item-renderer id="video-comum"><a href="/watch?v=abc">Vídeo comum</a></ytd-rich-item-renderer>
    <ytd-rich-section-renderer id="secao-shorts">
      <ytd-rich-shelf-renderer is-shorts><a href="/shorts/s1">Short 1</a></ytd-rich-shelf-renderer>
    </ytd-rich-section-renderer>
    <ytd-rich-item-renderer id="short-solto"><a href="/shorts/s2">Short solto</a></ytd-rich-item-renderer>
  </ytd-rich-grid-renderer>
  <ytd-reel-shelf-renderer id="prateleira-busca"><a href="/shorts/s3">Short da busca</a></ytd-reel-shelf-renderer>
  <ytd-video-renderer id="resultado-comum"><a href="/watch?v=def">Resultado comum</a></ytd-video-renderer>
  <yt-tab-shape id="aba-videos" tab-title="Vídeos">Vídeos</yt-tab-shape>
  <yt-tab-shape id="aba-shorts" tab-title="Shorts">Shorts</yt-tab-shape>
  <a id="link-aba-canal" href="/@canal/shorts">Shorts do canal (aba)</a>
  <button type="button" data-nav="/shorts/spa1" id="btn-shorts">Abrir Short pela SPA</button>
  <button type="button" data-nav="/watch?v=xyz" id="btn-video">Abrir vídeo pela SPA</button>
  <main id="rota">Rota: ${caminho}</main>
  <script>
    function renderizar() {
      document.getElementById('rota').textContent = 'Rota: ' + location.pathname;
    }
    function navegar(destino) {
      history.pushState({}, '', destino);
      renderizar();
      document.dispatchEvent(new CustomEvent('yt-navigate-finish'));
    }
    document.addEventListener('click', (evento) => {
      const alvo = evento.target.closest('a[href], [data-nav]');
      if (!alvo) return;
      const destino = alvo.getAttribute('data-nav') || alvo.getAttribute('href');
      if (!destino || !destino.startsWith('/')) return;
      evento.preventDefault();
      navegar(destino);
    });
    window.addEventListener('popstate', renderizar);
    renderizar();
  </script>
</body>
</html>`;
}

function resposta(corpo) {
  return { status: 200, contentType: 'text/html; charset=utf-8', body: corpo };
}

// Registro do que foi servido, abortado e tentado: os testes consultam isso.
function criarRegistro() {
  return { servidas: [], externas: [] };
}

async function simularRede(contexto, registro) {
  // Registrado primeiro = prioridade mais baixa: vale só se nenhum padrão abaixo casar.
  await contexto.route('**/*', (rota) => {
    registro.externas.push(rota.request().url());
    return rota.abort('blockedbyclient');
  });

  await contexto.route(PADRAO_INSTAGRAM, (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    registro.servidas.push(caminho);
    return rota.fulfill(resposta(paginaInstagram(caminho)));
  });

  await contexto.route(PADRAO_YOUTUBE, (rota) => {
    const url = new URL(rota.request().url());
    registro.servidas.push(url.hostname + url.pathname);
    return rota.fulfill(resposta(paginaYoutube(url.pathname)));
  });
}

module.exports = { simularRede, criarRegistro };
