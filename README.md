# Foco Digital

Extensão Chrome/Edge (Manifest V3) para usar o Instagram web oficial (`instagram.com`) sem as partes feitas para prender a atenção:

1. tira os **Reels** e a grade **Explorar**: os links somem do menu, e as rotas `/reels/`, `/reel/` e `/explore/` voltam para o início;
2. bloqueia o **feed inicial** (`/`): os posts e o carregamento de mais lotes somem, e a página mostra um aviso discreto.

Stories, Direct, pesquisa, perfil e login continuam funcionando. É um protótipo.

Também há uma versão para o Safari do iPhone, como userscript (`userscript/LEIA-ME.md`), e um painel web estático que ajuda a instalá-la (`painel/`).

A arquitetura e os limites estão em `ARQUITETURA.md`.

## Requisitos

- Node.js 20 ou superior e npm.
- Chromium do Playwright, para os testes de ponta a ponta.

## Instalação e testes

```powershell
npm install
npx playwright install chromium
npm test
npm run test:e2e
```

- `npm test` roda os testes unitários (`node --test`). O `pretest` copia `src/regras.js` para `extensao/lib/regras.js` antes.
- `npm run test:e2e` roda o Playwright com perfil temporário e a extensão de `extensao/`. O `instagram.com` é **simulado** por interceptação de rota, sem acesso à rede real.
- `npm run test:tudo` roda os dois em sequência.
- `npm run test:anonimo` testa janela normal e anônima, com "Permitir no modo anônimo" desligado e ligado. A extensão só vale na anônima com a permissão ligada.

## Carregar no Chrome ou Edge

1. Rode `npm run build:extensao`, que gera `dist/extensao`.
2. Abra `chrome://extensions` (ou `edge://extensions`) e ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta `dist/extensao`.
4. Para valer também na janela anônima, abra **Detalhes** e ligue **Permitir no modo anônimo**.

Depois de gerar um build novo, clique em recarregar (↻) no cartão da extensão. Para remover, use a mesma página.

## Conferir no Instagram real

1. O menu lateral não mostra "Reels" nem "Explorar".
2. Digitar `instagram.com/reels/` ou `instagram.com/explore/` na barra leva ao início.
3. No início, os posts não aparecem, e a faixa de Stories continua visível.
4. Direct, perfil e pesquisa funcionam. Limite conhecido: um link de pesquisa que aponte para `/explore/` leva ao início.

## Estrutura

```
extensao/                 extensão versionada
  manifest.json           MV3, DNR, content scripts, "incognito": "spanning"
  rules/reels.json        redirect de main_frame para Reels e Explorar
  content/rota-pagina.js  mundo MAIN: avisa a troca de rota (pushState/replaceState)
  content/instagram.js    trata a rota interna e esconde links de Reels e Explorar
  content/feed.js, .css   bloqueio do feed inicial
  lib/regras.js           cópia gerada de src/regras.js (não editar)
src/regras.js             lógica pura de "esta URL é bloqueada?"
scripts/                  sincronização, builds e empacotamento
test/                     testes unitários, e2e, do userscript e do painel
userscript/               versão para o Safari do iPhone
painel/                   painel web estático (npm run painel; testes: npm run test:painel)
```

Edite `src/regras.js`, não `extensao/lib/regras.js`. A cópia é sobrescrita a cada `npm test`.

## Permissões da extensão

Só as necessárias: `declarativeNetRequest` e `host_permissions` para `https://www.instagram.com/*`. Não há `cookies`, `history`, `tabs`, `webRequest` nem envio de dados para fora. Um teste unitário trava essa lista.
