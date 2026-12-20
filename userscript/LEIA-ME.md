# Foco Digital no Safari do iPhone (userscript)

Esta versão roda no Safari do iPhone como **userscript** pelo app gratuito [Userscripts](https://github.com/quoid/userscripts) (quoid/userscripts). Não precisa de Mac, de conta paga, de assinatura nem de certificado: o arquivo é um texto comum que o app lê.

O que ela faz no `www.instagram.com`: esconde os links **Reels** e **Explorar** do menu e bloqueia as rotas `/reels/`, `/reel/` e a grade `/explore/` (volta para o feed). **Pesquisa** (`/explore/search/`, subrotas e o link de busca), **Stories** e o resto ficam como estão.

Ela não substitui a extensão do Chrome (`extensao/`), que continua igual.

---

## 1. Arquivo

- Arquivo gerado: `userscript/foco-digital.user.js`. Não edite à mão: ele sai de `npm run build:userscript`.
- Versão atual: **0.1.1** (campo `@version` do cabeçalho).

## 2. Instalar no iPhone

1. Instale o **Userscripts** pela App Store (gratuito, de quoid/userscripts).
2. Abra o app Userscripts e escolha a pasta de scripts. Na versão 1.5.0 ela já vem definida por padrão; em versões antigas procure "Set Userscripts Directory" e escolha uma pasta do app **Arquivos**, por exemplo `Meu iPhone/Userscripts`. *Conferir no aparelho: os nomes mudam entre versões.*
3. Leve o arquivo `foco-digital.user.js` para o iPhone por uma destas formas: AirDrop a partir do Mac, iCloud Drive, ou enviar por e-mail para você mesmo e salvar em **Arquivos**.
4. Coloque o arquivo na pasta de scripts escolhida no passo 2. O app deve listar "Foco Digital (Instagram)".

## 3. Ativar a extensão no Safari

1. Vá em **Ajustes > Apps > Safari > Extensões** e ative **Userscripts**. *O caminho varia de acordo com a versão do iOS: conferir no aparelho.*
2. Se preferir, toque no botão **AA** na barra de endereço do Safari, em **Gerenciar Extensões** (menu da página), e ative lá.
3. Permissão de site: deixe a permissão **só para `www.instagram.com`**, com **Permitir neste site**. *Observação: o README do Userscripts recomenda "Sempre permitir" para "Todos os sites". Este projeto pede o contrário, de propósito: só o Instagram.*
4. Abra `https://www.instagram.com/` e confira: o menu não tem Reels nem Explorar; a pesquisa e os Stories aparecem.

Guias oficiais da Apple usados como referência para as configurações de extensões do Safari (os caminhos exatos mudam entre versões do iOS):
- https://support.apple.com/pt-br/guide/iphone/-iphab0432bf6/ios
- https://support.apple.com/pt-br/guide/iphone/-iphb01fc3c85/ios

Documentação do Userscripts (sintaxe do cabeçalho de metadados): https://github.com/quoid/userscripts

## 4. Navegação privada

No iOS, cada extensão do Safari tem uma chave própria para a navegação privada, desligada por padrão. Em **Ajustes > Apps > Safari > Extensões > Userscripts**, ative **Permitir na Navegação Privada** se a opção aparecer. Mantenha a permissão de site só para `www.instagram.com` também lá. *Conferir no aparelho: o nome da chave e se o Userscripts roda em abas privadas.* Se a opção não existir, o Instagram aberto numa aba privada fica sem o filtro.

## 5. Limites conhecidos

- **Pisca antes de esconder:** o CSS é injetado no início da página, mas um link pode aparecer por um instante antes do script rodar.
- **Não bloqueia a rede:** a rota bloqueada (por exemplo `/reels/`) chega a ser pedida e, em seguida, a página é trocada pelo feed. A extensão do Chrome bloqueia o pedido; este userscript não consegue.
- **Reels dentro do feed e do perfil não somem:** vídeos de Reels que aparecem em posts do feed ou do perfil não são removidos.
- **Seletores podem quebrar:** o Instagram muda o HTML com frequência. Se algo voltar a aparecer, a regra por `href` pode precisar de ajuste.
- **Desliga se a extensão ou a permissão cair:** se o Userscripts for desativado, ou se a permissão do site for removida, nada é aplicado.
- **Só Safari do iPhone (e o app Userscripts):** não vale para outros navegadores nem para o Chrome do PC.
- **Link de busca para `/explore/`:** um link de pesquisa que aponta para a grade `/explore/` pode levar ao feed. Pesquisa de verdade (`/explore/search/`) funciona.

## 6. Roteiro de validação no iPhone real

Faça isto no aparelho depois de instalar. Não usamos conta real nem celular de terceiros nos testes automáticos.

1. Abra `https://www.instagram.com/` logado: o menu **não** mostra Reels nem Explorar.
2. Digite `https://www.instagram.com/reels/` na barra: deve cair no feed.
3. Digite `https://www.instagram.com/explore/` na barra: deve cair no feed.
4. Digite `https://www.instagram.com/reel/x/` na barra: deve cair no feed.
5. Toque na lupa (painel de pesquisa) e abra `/explore/search/`: ambos devem abrir e funcionar. Abra também uma hashtag (`/explore/tags/...`): deve continuar nela.
6. Toque num Story da faixa do topo: deve abrir normalmente.
7. Toque num link interno que leve a Reels (por exemplo, o ícone de Reels de um post, se aparecer): deve voltar ao feed, talvez depois de um instante.
8. Abra o Direct (`/direct/inbox/`) e o seu perfil: devem abrir normalmente.
9. Repita os passos 1 a 6 numa aba privada, se você ativou a navegação privada (seção 4).
10. Desative a permissão do site (ou o Userscripts): o menu volta a mostrar Reels e Explorar. Reative depois.

Anote só o resultado de cada passo (ok ou falhou), sem prints de conteúdo pessoal.

*Não execute isto contra contas de terceiros nem fora do seu uso pessoal.*

## 7. Como o código é verificado

- `npm run build:userscript` gera o arquivo a partir de `src/regras.js` + `userscript/corpo.js` + cabeçalho com a versão do `package.json`.
- `npm test` inclui um teste que compara o arquivo commitado com um build novo: se alguém mudar `corpo.js` sem regenerar, o teste falha.
- `npm run test:userscript` roda o Playwright com o arquivo gerado injetado no navegador, sem extensão, com a rede simulada (nada sai para a internet). Roda em Chromium e, se o WebKit já estiver no cache local, em WebKit.

## Resultados

Último registro (30/11/2026), no PC de desenvolvimento:

| Item | Valor |
|---|---|
| Node.js | v24.19.0 |
| Playwright | 1.65.1 |
| Chromium | 159.0.8154.6 |
| WebKit | 27.2 (`webkit-2388` já estava no cache local; nada foi baixado) |
| Teste no iPhone real | **não feito** |

Contagens:

| Suíte | Resultado |
|---|---|
| `npm test` (unitários, incluindo 4 do userscript) | 31 passaram, 0 falharam |
| `npm run test:e2e` (extensão, Chromium) | 38 passaram, 0 falharam |
| `npm run test:anonimo` | 4 passaram, 0 falharam |
| `npm run test:userscript` — Chromium | 23 passaram, 0 falharam |
| `npm run test:userscript` — WebKit | 23 passaram, 0 falharam |

Os testes de WebKit rodam no motor do Safari, mas não substituem o teste no iPhone real (seção 6).
