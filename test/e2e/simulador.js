'use strict';

// Simula instagram.com por interceptação de rota.
// Nenhuma requisição sai da máquina: o que não for simulado é abortado e registrado.

const PADRAO_INSTAGRAM = /^https:\/\/(www\.)?instagram\.com\//;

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
}

module.exports = { simularRede, criarRegistro };
