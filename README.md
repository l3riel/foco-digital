# Foco Digital

<p align="center"><img alt="Chrome e Edge" src="https://img.shields.io/badge/Chrome_e_Edge-Manifest_V3-0E5C5A?style=flat-square&labelColor=16302F&logo=googlechrome&logoColor=white"> <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-sem_dependências-C77F2B?style=flat-square&labelColor=16302F&logo=javascript&logoColor=white"> <img alt="Testes com Playwright" src="https://img.shields.io/badge/testes-Playwright-4457B8?style=flat-square&labelColor=16302F"> <img alt="Dados enviados: nenhum" src="https://img.shields.io/badge/dados_enviados-nenhum-2F8A5B?style=flat-square&labelColor=16302F"></p>

Extensão para usar o Instagram e o YouTube no computador sem cair no scroll infinito. No Instagram, ela tira os Reels, a grade do Explorar e o feed, faz uma pausa a cada 5 stories seguidos e limita o tempo de uso, mostrando um cronômetro no lugar do feed. No YouTube, tira os Shorts. Mensagens, pesquisa, perfis e vídeos comuns continuam como sempre.

**[⬇ Baixar a extensão](https://github.com/l3riel/foco-digital/releases/latest/download/foco-digital-extensao.zip)** e seguir os [4 passos da instalação](#instalar).

![Antes e depois: a página inicial do Instagram com e sem o Foco Digital](docs/imagens/antes-depois.png)

| | |
|---|---|
| **Reels** | somem do menu, e os endereços levam de volta ao início |
| **Explorar** | a pesquisa funciona (contas, hashtags, lugares), mas a grade de posts não aparece; no lugar, o cronômetro |
| **Feed inicial** | os posts não aparecem e a página para de carregar mais; no lugar, um cronômetro mostra quanto você já usou hoje |
| **Stories** | a cada 5 seguidos, um aviso pergunta se você quer continuar e só libera depois de 40 s (ou você sai) |
| **Tempo** | 30 minutos por dia (ou 5, 10, 15, 20, na engrenagem do cronômetro), somando as abas visíveis |
| **YouTube Shorts** | somem do menu, do início, da busca e dos canais, e `/shorts/` leva de volta ao início |
| **Seus dados** | nada sai do navegador, e a extensão não lê mensagens nem senha |

## Instalar

Funciona no Chrome e no Edge, no computador. A extensão não está na Chrome Web Store, então a instalação é manual:

1. [Baixe o arquivo](https://github.com/l3riel/foco-digital/releases/latest/download/foco-digital-extensao.zip) e extraia o zip numa pasta que você não vá apagar.
2. Abra `chrome://extensions` (no Edge, `edge://extensions`) e ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta `foco-digital-extensao`.
4. Recarregue as abas do Instagram e do YouTube que já estavam abertas.

Para valer também na janela anônima, abra **Detalhes** na extensão e ligue **Permitir no modo anônimo**.

**Atualizar:** baixe o zip novo, substitua os arquivos na mesma pasta e clique em recarregar (↻) em `chrome://extensions`. **Remover:** use o botão **Remover** na mesma página.

No iPhone, há uma versão para o Safari que bloqueia Reels e Explorar: [userscript/LEIA-ME.md](userscript/LEIA-ME.md).

## Avisos

<p align="center"><img src="docs/imagens/aviso-stories.png" alt="Aviso: Você já viu 5 stories seguidos, com a contagem de 40 s e os botões Sair e Continuar" width="49%"> <img src="docs/imagens/aviso-tempo.png" alt="Aviso: Seu tempo de Instagram de hoje acabou" width="49%"></p>

Ao tentar abrir o 6º story seguido, o aviso aparece: **Sair** volta ao início na hora, e **Continuar** só libera depois de 40 s. A conta recomeça a cada 5 stories e vale para todas as abas: fechar e reabrir os stories, abrir outra aba ou recarregar não zera nem pula a espera. Ela só zera depois de 10 minutos sem abrir nenhum story. Se você esperou os 40 s fora dos stories, o próximo abre direto. Quando o tempo acaba, o Instagram inteiro fica bloqueado, inclusive as mensagens. O tempo volta à meia-noite, no horário do seu computador.

## Como funciona

### Visão geral

![Arquitetura do Foco Digital](docs/imagens/visao-geral.png)

O Instagram troca de tela sem recarregar a página, então um bloqueio só de endereços não basta. A extensão usa duas peças: **regras de rede**, que redirecionam quem abre `/reels/` direto, e **scripts na página**, que percebem a troca de tela por dentro do site.

### 1. Stories

<p align="center"><img src="docs/imagens/fluxo-stories.png" alt="Fluxo da pausa nos stories" width="860"></p>

### 2. Tempo

<p align="center"><img src="docs/imagens/fluxo-tempo.png" alt="Fluxo do limite de tempo" width="860"></p>

Os componentes e as decisões de cada parte estão em [ARQUITETURA.md](ARQUITETURA.md).

## Mudar os limites

O limite de tempo se escolhe na engrenagem ao lado do cronômetro: 5, 10, 15, 20 ou 30 minutos. Para não virar desculpa, diminuir vale na hora, mas aumentar só vale a partir do dia seguinte. Com o tempo de hoje esgotado, aumentar não libera nada.

Os outros números ficam no começo de `lib/limites.js`, na pasta da extensão:

```js
const STORIES_SEGUIDOS = 5;
const ESPERA_STORIES_SEGUNDOS = 40;
const REINICIO_SEQUENCIA_MINUTOS = 10;
const LIMITE_SEGUNDOS = 30 * 60; // teto da engrenagem
```

Salve e clique em recarregar (↻) em `chrome://extensions`. Se for mexer no código do projeto, edite `src/limites.js`: a cópia em `extensao/lib/` é gerada.

## Privacidade

| Permissão | Para quê |
|---|---|
| `declarativeNetRequest` | redirecionar Reels e Shorts |
| `storage` | guardar a contagem do dia: data e segundos usados (a sequência de stories fica só na aba) |
| acesso a `www.instagram.com` | esconder o feed e mostrar os avisos |
| acesso a `www.youtube.com` e `m.youtube.com` | esconder os Shorts; nada é contado nem guardado |

A contagem fica no seu navegador. A extensão não usa cookies nem histórico e não faz nenhuma requisição. Um teste automático trava essa lista de permissões.

## Limitações

- Vale só no navegador. O aplicativo do celular não é afetado.
- Cada perfil do Chrome tem a própria contagem.
- Quem quiser burlar consegue: basta desativar a extensão. Ela ajuda a criar o hábito, não é uma trava.
- O primeiro story de alguém pode contar duas vezes na sequência se você avançar e voltar, porque o Instagram muda o endereço dele.
- O cronômetro avança sozinho entre as gravações do tempo (a cada 5 s) e se acerta na gravação seguinte.
- Se o Instagram ou o YouTube mudarem o site, algum bloqueio pode precisar de ajuste.
- No YouTube não há limite de tempo: só os Shorts somem.

## Desenvolvimento

Requisitos: Node.js 20 ou superior.

```bash
npm install
npx playwright install chromium
npm test                  # testes unitários
npm run test:e2e          # extensão real num Instagram e YouTube simulados, sem rede
npm run build:extensao    # gera dist/extensao, para carregar no Chrome
npm run pacote:extensao   # gera o zip da página de Releases
npm run imagens           # refaz as imagens deste README
```

```
extensao/      a extensão: manifest, regras de rede e scripts da página
src/           lógica pura das rotas e dos limites, copiada para extensao/lib/
test/          testes unitários, da extensão, do userscript e do painel
userscript/    versão para o Safari do iPhone
painel/        site que ajuda a instalar no iPhone (foco-digital.l3rieldev.workers.dev)
docs/imagens/  imagens deste README e o código que as gera
```

Projeto independente, sem ligação com o Instagram ou a Meta.
