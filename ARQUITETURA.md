# Foco Digital: arquitetura e limites

## Objetivo

Usar o Instagram **web oficial** (instagram.com, login oficial) sem Reels, sem a grade do Explorar e sem o feed inicial, com pausa a cada 5 Stories seguidos e limite diário de tempo. No YouTube web, tirar os Shorts.

## Regras

- Não pedir credenciais, não ler cookies, não coletar histórico, não alterar a conta e não enviar dados para fora.
- Preservar o site oficial: nada de proxy, cliente alternativo ou mudança no login.
- Testes rodam em navegador isolado (Chromium do Playwright, perfil temporário), com o Instagram e o YouTube simulados.

## Por que uma extensão

| Camada | Pega | Não pega |
|---|---|---|
| Bloqueio de domínio (hosts/DNS) | o site inteiro, em qualquer navegador | não distingue caminho: Reels usa o mesmo domínio do resto |
| Extensão: regras `declarativeNetRequest` | carregamento direto de `/reels/` e `/reel/` (main_frame) | navegação interna da SPA, que não faz requisição de página |
| Extensão: content script | navegação interna (`pushState`/`popstate`), links do menu e feed | nada fora do navegador; não roda em janela anônima sem permissão |

Por isso a extensão usa as duas peças: DNR para a rota direta e content script para a navegação interna.

## Componentes (`extensao/`)

1. `manifest.json`: MV3, rulesets estáticos, `host_permissions` só para o Instagram e o YouTube (`www` e `m`), `"incognito": "spanning"`.
2. `rules/reels.json`: redireciona `main_frame` de Reels para `https://www.instagram.com/`. O Explorar não é redirecionado: o botão Pesquisa do menu leva a `/explore/`, onde fica a caixa de pesquisa.
3. `content/rota-pagina.js` (mundo MAIN, nos dois sites): intercepta `history.pushState`/`replaceState` e avisa por evento.
4. `content/instagram.js`: redireciona rotas internas bloqueadas para `/` e esconde só o próprio `a[href]` de Reels, nunca o contêiner. O link volta a aparecer se o React reaproveitar o nó com uma rota liberada. Ficam intactos `/direct/`, `/p/<id>/`, `/stories/<user>/`, `/<perfil>/`, `/explore/`, `/explore/search/` e `/explore/tags/...`.
5. `content/feed.js` e `feed.css`: em `/`, escondem os artigos, a lista e o carregador de lotes, para a página parar de pedir conteúdo. Ao sair de `/`, o feed antigo continua oculto até sair do DOM.
6. `src/limites.js` (lógica pura) e `content/limites.js` + `limites.css`: limite diário de aba visível (5, 10, 15, 20 ou 30 min, padrão 30) e pausa nos Stories: ao abrir o 6º Story diferente em sequência, um aviso com contagem de 40 s ("Continuar" só libera no fim; "Sair" vai para `/`). A chave do Story vem da URL (`usuario` no primeiro, sem ID; `usuario/ID` nos seguintes). A sequência (vistos, fim da espera, último story visto) fica em `chrome.storage.local` (chave `focoStoriesSequencia`), compartilhada entre abas e gravada sob a mesma trava: sair de `/stories/`, fechar, F5 ou outra aba não zeram; só 10 min sem stories zeram. Espera vencida fora dos stories libera o próximo story aberto (o 1º do novo lote). O content script avança uma cópia em memória para o aviso aparecer na hora, e o armazenamento confirma depois. O estado diário (data e segundos) fica em `chrome.storage.local`, gravado sob `navigator.locks`, e as outras abas reagem por `storage.onChanged`. O tempo esgotado tem prioridade sobre a pausa. O limite escolhido na engrenagem do cronômetro (`content/cronometro.js`) fica em `chrome.storage.local` (chave `focoConfig`: `{ minutos, pendente }`), gravado sob a mesma trava `foco-digital-limites`. Anti-burla: diminuir vale na hora; aumentar vira `pendente` com `aPartirDe` = amanhã e só é promovido na virada do dia; os segundos já usados nunca diminuem; config inválida volta a 30.
   - `content/explorar.js` e `explorar.css`: em `/explore/`, marcam o `html` com `data-foco-explorar` e escondem, por CSS (`:has`), o bloco que tem links de post (`/p/`, `/reel/`) e não tem a caixa de pesquisa: a grade e o carregador dela (sem carregador, a página para de pedir posts). A caixa e os resultados (contas) continuam à mostra.
   - `content/cronometro.js` + `cronometro.css`: em `/` e em `/explore/` (no Explorar, abaixo da caixa de pesquisa, e escondido enquanto ela está focada ou com texto). Em `/`, logo abaixo do status "Feed bloqueado" (CSS anchor positioning: `anchor-name` no status pelo `feed.css`; sem suporte, cai no centro da janela), mostra o tempo de hoje num visor "MM:SS" de sete segmentos feito só com CSS, montado em `document.documentElement` (fora do React). Lê `segundos` do armazenamento e avança sozinho segundo a segundo com a aba visível (até 6 s além do último valor gravado, que chega a cada 5 s). Usa o `FocoLimites` da entrada do `limites.js`, que vem antes no manifest: carregar `lib/limites.js` de novo repetiria os `const` globais.
7. `src/regras.js`: lógica pura das rotas, testável em Node.
8. YouTube, numa entrada própria do manifest (os scripts do Instagram não carregam lá):
   - `rules/youtube.json`: redireciona `main_frame` de `/shorts` e `/shorts/<id>` para o início, mantendo `www` ou `m`. A regex cobre a URL inteira porque o `regexSubstitution` troca só o trecho casado.
   - `src/youtube.js` (lógica pura, copiada para `lib/`) e `content/youtube.js`: na navegação interna (`yt-navigate-start`/`finish`, `pushState`, `popstate`), troca `/shorts/` por `/` e barra o clique em link de Short que tenha escapado do CSS.
   - `content/youtube.css`: esconde a entrada Shorts do menu (aberto e recolhido), as prateleiras de Shorts, Shorts soltos nas listas e na busca, e a aba Shorts dos canais. A aba do canal (`/@canal/shorts`) não é redirecionada, só escondida.

   Por que na mesma extensão: uma instalação só, e o YouTube reaproveita o DNR, o `rota-pagina.js`, o build, o zip e o simulador dos testes.

## Fora do alcance

- **App nativo do Instagram:** não há como alterar o app por aqui.
- **Janela anônima:** a extensão só roda nela se o usuário ligar "Permitir no modo anônimo".
- **Limites entre perfis:** cada perfil do Chrome tem o próprio contador.
- **Mudanças no HTML do Instagram ou do YouTube:** podem exigir ajuste nos seletores.
- **App do YouTube e YouTube na TV:** fora do navegador, os Shorts continuam.
