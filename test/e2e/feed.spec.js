'use strict';

const { test, expect } = require('./fixtures.js');
const { servirFeed } = require('./feed-simulador.js');

const BASE = 'https://www.instagram.com';
const STATUS = '[data-foco-fluxo="status"]';

// Nada pode sair para a rede real: o que não foi simulado é abortado e aparece aqui.
test.afterEach(({ registro }) => {
  expect(registro.externas, 'requisições fora da simulação').toEqual([]);
});

// Feed simulado em todas as páginas de instagram.com (as rotas abaixo dependem dele).
test.beforeEach(async ({ contexto, registro }) => {
  await servirFeed(contexto, registro);
});

async function abrir(contexto, caminho) {
  const pagina = await contexto.newPage();
  await pagina.goto(`${BASE}${caminho}`);
  return pagina;
}

// Rola até o fim várias vezes, como o usuário faria tentando chegar a mais conteúdo.
async function rolar(pagina, vezes) {
  for (let i = 0; i < vezes; i++) {
    await pagina.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await pagina.waitForTimeout(150);
  }
}

// Quantos elementos (html incluído) carregam marcas do feed.js.
function marcas(pagina) {
  return pagina.evaluate(
    () => document.querySelectorAll('[data-foco-inicio],[data-foco-fluxo],[data-foco-carregador]').length,
  );
}

function lotes(pagina) {
  return pagina.evaluate(() => window.sim.lotes);
}

test.describe('Feed inicial bloqueado em /', () => {
  test('abrir e recarregar /: artigos e sugestões ficam ocultos', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.locator('.sugestoes')).toBeHidden();

    await pagina.reload();
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.locator('.sugestoes')).toBeHidden();
  });

  test('rolar várias vezes não cria rolagem e não pede novos lotes', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.waitForTimeout(300);
    const antes = await lotes(pagina);

    await rolar(pagina, 6);

    const depois = await lotes(pagina);
    const altura = await pagina.evaluate(() => ({
      rolagem: document.documentElement.scrollHeight,
      janela: window.innerHeight,
    }));
    expect(depois).toBe(antes);
    expect(altura.rolagem).toBeLessThanOrEqual(altura.janela + 200);
  });

  test('status aparece uma vez, na primeira lista, com o texto e a exibição esperados', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await expect(pagina.locator(STATUS)).toHaveCount(1);
    const pseudo = await pagina.evaluate(() => {
      const estilo = getComputedStyle(document.querySelector('[data-foco-fluxo="status"]'), '::before');
      return { conteudo: estilo.content, exibicao: estilo.display };
    });
    expect(pseudo.conteudo).toContain('Feed bloqueado pelo Foco Digital');
    expect(pseudo.exibicao).toBe('block');
  });

  test('com duas listas, o status fica só na primeira', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => {
      // O bloco novo entra depois da faixa, então é o primeiro da ordem do documento (índice 0).
      window.sim.criarFluxo(false, false);
      window.sim.inserirLote(3, 0);
    });
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.locator('[data-foco-fluxo]')).toHaveCount(2);
    await expect(pagina.locator(STATUS)).toHaveCount(1);
  });
});

test.describe('Hidratação tardia', () => {
  test('artigos inseridos em lote depois ficam ocultos', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/?vazio=1');
    await expect(pagina.locator('main article')).toHaveCount(0);

    await pagina.evaluate(() => window.sim.inserirLote(5));

    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.locator(STATUS)).toHaveCount(1);
  });

  test('lista criada antes da faixa de Stories é ocultada, e os Stories continuam visíveis', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/?vazio=1');
    await pagina.evaluate(() => {
      window.sim.criarFluxo(true);
      window.sim.inserirLote(4);
    });
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.getByRole('list', { name: 'Stories' })).toBeVisible();
    await expect(pagina.getByRole('link', { name: 'Story usuario' })).toBeVisible();
    await expect(pagina.getByRole('button', { name: 'Story de outra' })).toBeVisible();
  });

  test('carregador inserido depois da lista fica oculto', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/?vazio=1');
    await pagina.evaluate(() => {
      window.sim.removerCarregador();
      window.sim.inserirLote(5);
    });
    await pagina.evaluate(() => window.sim.inserirCarregador());

    await expect(pagina.locator('[data-foco-carregador]')).toHaveCount(1);
    await expect(pagina.getByRole('progressbar')).toBeHidden();
  });
});

test.describe('O que não é o feed continua visível', () => {
  test('Stories: faixa e links/botões visíveis em /', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await expect(pagina.getByRole('list', { name: 'Stories' })).toBeVisible();
    await expect(pagina.getByRole('link', { name: 'Story usuario' })).toBeVisible();
    await expect(pagina.getByRole('button', { name: 'Story de outra' })).toBeVisible();
  });

  test('Direct: link e imagens em /direct/inbox/ visíveis, sem marcas', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/direct/inbox/');
    await expect(pagina.getByRole('link', { name: 'Conversa 1' })).toBeVisible();
    await expect(pagina.locator('.msg img').first()).toBeVisible();
    expect(await marcas(pagina)).toBe(0);
  });

  test('Direct com artigo em /direct/inbox/?article=1 fica visível', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/direct/inbox/?article=1');
    await expect(pagina.locator('main article:visible')).toHaveCount(1);
    expect(await marcas(pagina)).toBe(0);
  });

  test('pesquisa aberta em / (painel fora de main) mostra imagens e avatares', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => window.sim.abrirPesquisa('lateral'));
    await expect(pagina.locator('#lateral img').first()).toBeVisible();
    await expect(pagina.getByRole('link', { name: /conta1/ })).toBeVisible();
    await expect(pagina.locator(STATUS)).toHaveCount(1);
  });

  test('pesquisa dentro de main, fora de artigos, em / fica visível', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => window.sim.abrirPesquisa('coluna'));
    await expect(pagina.locator('.resultados img').first()).toBeVisible();
    await expect(pagina.locator('.resultados a').first()).toBeVisible();
  });

  test('/explore/search/ com resultados e imagens visível', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/explore/search/');
    await expect(pagina.locator('.resultados img').first()).toBeVisible();
    expect(await marcas(pagina)).toBe(0);
  });

  test('/explore/ mostra a caixa de pesquisa e esconde a grade e o carregador dela', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/explore/');
    await expect(pagina.locator('.explorar input')).toBeVisible();
    await expect(pagina.locator('.grade a').first()).toBeAttached();
    await expect(pagina.locator('.bloco-grade')).toBeHidden();
    await expect(pagina.locator('.carregador-grade')).toBeHidden();
    expect(await marcas(pagina)).toBe(0);
  });

  test('/explore/: ao pesquisar, os resultados (contas) aparecem; ao limpar, a grade segue oculta', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/explore/');
    await pagina.locator('.explorar input').fill('conta');
    await expect(pagina.locator('.resultados a').first()).toBeVisible();
    await expect(pagina.locator('.resultados img').first()).toBeVisible();
    await pagina.locator('.explorar input').fill('');
    await expect(pagina.locator('.bloco-grade')).toBeHidden();
  });

  test('/explore/ pela SPA vindo de "/" também esconde a grade; ao sair, a marca some', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    const ir = (destino) =>
      pagina.evaluate((d) => {
        const link = document.createElement('a');
        link.href = d;
        document.body.append(link);
        link.click();
        link.remove();
      }, destino);
    await ir('/explore/');
    await expect(pagina.locator('.explorar input')).toBeVisible();
    await expect(pagina.locator('.bloco-grade')).toBeHidden();
    await ir('/usuario/x/');
    await expect(pagina.locator('.perfil img').first()).toBeVisible();
    await expect(pagina.locator('html[data-foco-explorar]')).toHaveCount(0);
  });

  test('perfil /usuario/x/ com avatares visível, sem marcas', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/usuario/x/');
    await expect(pagina.locator('.perfil img').first()).toBeVisible();
    expect(await marcas(pagina)).toBe(0);
  });

  test('/p/ABC/ com artigo visível', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/p/ABC/');
    await expect(pagina.locator('main article:visible')).toHaveCount(1);
    expect(await marcas(pagina)).toBe(0);
  });

  test('login em / (sem artigo): formulário visível, sem status nem marca', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/?login=1');
    await expect(pagina.locator('form.login input').first()).toBeVisible();
    await expect(pagina.locator(STATUS)).toHaveCount(0);
    expect(await marcas(pagina)).toBe(1);
  });

  test('modal [role=dialog] com artigo em / fica visível, e o feed continua oculto', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => window.sim.abrirModal());
    await expect(pagina.locator('#modal article')).toBeVisible();
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
  });

  test('input antes do primeiro artigo: lista não marcada, input visível, artigos e carregador ocultos', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => window.sim.inserirNaLista('input'));
    await pagina.waitForTimeout(300);
    const antes = await lotes(pagina);
    await rolar(pagina, 6);
    await expect(pagina.getByRole('textbox', { name: 'Pesquisar' })).toBeVisible();
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.locator('[data-foco-fluxo]')).toHaveCount(0);
    await expect(pagina.locator('[data-foco-carregador]')).toHaveCount(1);
    await expect(pagina.getByRole('progressbar')).toBeHidden();
    expect(await lotes(pagina)).toBe(antes);
  });
});

test.describe('Preservados dentro da lista', () => {
  test('sugestão com link de Stories e input entre artigos: continua oculta, lotes estáveis e sem rolagem', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => window.sim.inserirEntreArtigos(
      '<a href="/stories/sugerido/1/">Story sugerido</a><input aria-label="Enquete">',
    ));
    await pagina.waitForTimeout(300);
    const antes = await lotes(pagina);

    await rolar(pagina, 6);

    expect(await lotes(pagina)).toBe(antes);
    const altura = await pagina.evaluate(() => ({
      rolagem: document.documentElement.scrollHeight,
      janela: window.innerHeight,
    }));
    expect(altura.rolagem).toBeLessThanOrEqual(altura.janela + 200);
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.getByRole('link', { name: 'Story sugerido' })).toBeHidden();
    await expect(pagina.getByRole('textbox', { name: 'Enquete' })).toBeHidden();
    await expect(pagina.locator('[data-foco-fluxo="status"]')).toHaveCount(1);
  });

  test('Stories e campo antes do primeiro artigo: visíveis, artigos e carregador ocultos, lotes estáveis', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => window.sim.inserirAntesDosArtigos(
      '<a href="/stories/topo/1/">Story no topo</a><input aria-label="Campo no topo">',
    ));
    await pagina.waitForTimeout(300);
    const antes = await lotes(pagina);

    await rolar(pagina, 6);

    expect(await lotes(pagina)).toBe(antes);
    await expect(pagina.getByRole('link', { name: 'Story no topo' })).toBeVisible();
    await expect(pagina.getByRole('textbox', { name: 'Campo no topo' })).toBeVisible();
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.locator('[data-foco-fluxo]')).toHaveCount(0);
    await expect(pagina.locator('[data-foco-carregador]')).toHaveCount(1);
    await expect(pagina.getByRole('progressbar')).toBeHidden();
  });
});

test.describe('Rota: marcas só em /', () => {
  test('SPA: / → /direct/inbox/ → / e voltar/avançar', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');

    await pagina.click('nav a[href="/direct/inbox/"]');
    await expect(pagina.locator('#rota')).toHaveText('Rota: /direct/inbox/');
    expect(await marcas(pagina)).toBe(0);

    await pagina.click('nav a[href="/"]');
    await expect(pagina.locator('#rota')).toHaveText('Rota: /');
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.locator(STATUS)).toHaveCount(1);

    await pagina.goBack();
    await expect(pagina.locator('#rota')).toHaveText('Rota: /direct/inbox/');
    expect(await marcas(pagina)).toBe(0);

    await pagina.goForward();
    await expect(pagina.locator('#rota')).toHaveText('Rota: /');
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
  });

  for (const caminho of ['/direct/inbox/', '/usuario/x/', '/p/ABC/', '/explore/search/', '/stories/usuario/123/']) {
    test(`${caminho} não tem atributos próprios do feed`, async ({ contexto }) => {
      const pagina = await abrir(contexto, caminho);
      expect(await marcas(pagina)).toBe(0);
    });
  }

  test('se algo remover data-foco-inicio do html, ele é reposto', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => document.documentElement.removeAttribute('data-foco-inicio'));
    await expect
      .poll(() => pagina.evaluate(() => document.documentElement.hasAttribute('data-foco-inicio')))
      .toBe(true);
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
  });
});

test.describe('Reciclagem de nós', () => {
  test('mesma LISTA com mensagens: visível em /direct/ e de volta em / com a mesma estrutura', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => {
      window.__lista = document.getElementById('lista');
      window.__estiloLista = window.__lista.getAttribute('style');
    });

    await pagina.click('nav a[href="/direct/inbox/"]');
    await expect(pagina.getByRole('link', { name: 'Conversa 1' })).toBeVisible();
    const aposDirect = await pagina.evaluate(() => ({
      mesmoNo: window.__lista === document.getElementById('lista'),
      marcada: document.getElementById('lista').hasAttribute('data-foco-fluxo'),
      estiloIgual: document.getElementById('lista').getAttribute('style') === window.__estiloLista,
    }));
    expect(aposDirect).toEqual({ mesmoNo: true, marcada: false, estiloIgual: true });

    await pagina.click('nav a[href="/"]');
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.locator(STATUS)).toHaveCount(1);
    expect(await pagina.evaluate(() => window.__lista === document.getElementById('lista'))).toBe(true);
  });

  test('mesma LISTA com perfil (sem artigo) em /usuario/ fica visível', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.click('nav a[href="/usuario/"]');
    await expect(pagina.locator('.perfil img').first()).toBeVisible();
    expect(await marcas(pagina)).toBe(0);
  });

  test('a LISTA reaproveitada ainda em / com mensagens ou perfil fica visível', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => window.sim.reaproveitarLista('mensagens'));
    await expect(pagina.getByRole('link', { name: 'Conversa 1' })).toBeVisible();
    await expect(pagina.locator('[data-foco-fluxo]')).toHaveCount(0);

    await pagina.evaluate(() => window.sim.reaproveitarLista('perfil'));
    await expect(pagina.locator('.perfil img').first()).toBeVisible();
    await expect(pagina.locator('[data-foco-fluxo]')).toHaveCount(0);
  });

  test('o mesmo nó CARREGADOR fica visível fora de / e volta a ocultar em /', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await expect(pagina.getByRole('progressbar')).toBeHidden();
    await pagina.evaluate(() => {
      window.__carregador = document.getElementById('carregador');
    });

    await pagina.click('nav a[href="/direct/inbox/"]');
    await expect(pagina.getByRole('progressbar')).toBeVisible();
    expect(await pagina.evaluate(() => window.__carregador === document.getElementById('carregador'))).toBe(true);

    await pagina.click('nav a[href="/"]');
    await expect(pagina.getByRole('progressbar')).toBeHidden();
  });

  test('CARREGADOR que ganhou link deixa de ser marcado e o link aparece', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await pagina.evaluate(() => window.sim.carregadorComLink());
    await expect(pagina.getByRole('link', { name: 'Mensagens' })).toBeVisible();
    await expect(pagina.locator('[data-foco-carregador]')).toHaveCount(0);
  });
});

// Saída de "/" pela SPA: o React demora para desmontar o feed antigo, que não pode aparecer nesse intervalo.
// Os artigos do feed ganham data-antigo no teste, para separá-los dos artigos da página de destino (também data-n=1).
function etiquetarFeedAntigo(pagina) {
  return pagina.evaluate(() => document.querySelectorAll('main article').forEach((a) => a.setAttribute('data-antigo', '')));
}

function iniciarAmostragem(pagina) {
  return pagina.evaluate(() => {
    window.__amostras = [];
    window.__amostrando = true;
    const amostrar = () => {
      const visiveis = [...document.querySelectorAll('article[data-antigo]')].filter((a) => a.checkVisibility()).length;
      window.__amostras.push({ rota: location.pathname, visiveis });
      if (window.__amostrando) requestAnimationFrame(amostrar);
    };
    requestAnimationFrame(amostrar);
  });
}

async function pararAmostragem(pagina) {
  return pagina.evaluate(() => {
    window.__amostrando = false;
    return window.__amostras;
  });
}

function visiveisAntigos(amostras) {
  return amostras.filter((a) => a.visiveis > 0);
}

function ocultos(pagina) {
  return pagina.evaluate(() => document.querySelectorAll('[data-foco-oculto]').length);
}

test.describe('Saída de / com o feed antigo ainda montado', () => {
  test('/ → /direct/inbox/ com desmontagem atrasada: nenhum quadro mostra o feed antigo', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await etiquetarFeedAntigo(pagina);
    await pagina.evaluate(() => { window.sim.atraso = 500; });
    await iniciarAmostragem(pagina);

    await pagina.click('nav a[href="/direct/inbox/"]');
    await pagina.waitForURL('**/direct/inbox/');
    expect(await pagina.locator('article[data-antigo]').count(), 'feed antigo ainda montado').toBe(3);
    await expect(pagina.getByRole('link', { name: 'Conversa 1' })).toBeVisible();

    const amostras = await pararAmostragem(pagina);
    expect(amostras.filter((a) => a.rota === '/direct/inbox/').length).toBeGreaterThan(10);
    expect(visiveisAntigos(amostras)).toEqual([]);
    expect(await pagina.locator('article[data-antigo]').count()).toBe(0);
    expect(await ocultos(pagina)).toBe(0);
    expect(await marcas(pagina)).toBe(0);
  });

  test('post em /p/ID/ aberto em modal: o feed ao fundo continua oculto e o modal visível', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await etiquetarFeedAntigo(pagina);
    await iniciarAmostragem(pagina);

    await pagina.evaluate(() => window.sim.abrirPostModal());
    await expect(pagina.locator('#modal article')).toBeVisible();
    await pagina.waitForTimeout(300);

    expect(new URL(pagina.url()).pathname).toBe('/p/MODAL/');
    expect(await pagina.locator('article[data-antigo]').count()).toBe(3);
    expect(visiveisAntigos(await pararAmostragem(pagina))).toEqual([]);
    await expect(pagina.locator('main article:visible')).toHaveCount(0);

    // Fechar o modal volta a "/" e o bloqueio normal assume (marcas próprias do estado de saída somem).
    await pagina.evaluate(() => window.sim.fecharModal());
    await expect(pagina.locator('#rota')).toHaveText('Rota: /');
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.locator(STATUS)).toHaveCount(1);
    expect(await ocultos(pagina)).toBe(0);
  });

  test('/p/ID/ como página: o artigo novo aparece mesmo com o feed antigo ainda montado', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await etiquetarFeedAntigo(pagina);
    await pagina.evaluate(() => { window.sim.atraso = 400; });
    await iniciarAmostragem(pagina);

    await pagina.evaluate(() => document.querySelector('nav a[href="/explore/"]').setAttribute('href', '/p/ABC/'));
    await pagina.click('nav a[href="/p/ABC/"]');
    await expect(pagina.locator('main article:visible')).toHaveCount(1);
    await expect(pagina.locator('main article:visible')).not.toHaveAttribute('data-antigo', /.*/);
    expect(visiveisAntigos(await pararAmostragem(pagina))).toEqual([]);
  });

  test('nó de artigo reaproveitado com outro conteúdo em /p/ID/ fica visível; os demais seguem ocultos', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await etiquetarFeedAntigo(pagina);
    await pagina.evaluate(() => {
      window.sim.atraso = 60000;
      document.querySelector('nav a[href="/explore/"]').setAttribute('href', '/p/ABC/');
    });
    await pagina.click('nav a[href="/p/ABC/"]');
    await expect(pagina.locator('main article:visible')).toHaveCount(0);

    await pagina.evaluate(() => window.sim.reaproveitarArtigo());
    await expect(pagina.locator('main article:visible')).toHaveCount(1);
    await expect(pagina.locator('main article[data-antigo]').first()).toBeVisible();
    await expect(pagina.locator('main article[data-n="55"]')).toBeVisible();
    await expect(pagina.locator('main article[data-antigo]:visible')).toHaveCount(1);
  });

  test('voltar para / durante a transição e cliques rápidos: feed oculto o tempo todo', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    await etiquetarFeedAntigo(pagina);
    await pagina.evaluate(() => { window.sim.atraso = 300; });
    await iniciarAmostragem(pagina);

    for (const alvo of ['/direct/inbox/', '/', '/direct/inbox/', '/']) {
      await pagina.click(`nav a[href="${alvo}"]`);
    }
    await pagina.waitForTimeout(700);
    await expect(pagina.locator('#rota')).toHaveText('Rota: /');
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    await expect(pagina.locator(STATUS)).toHaveCount(1);
    expect(await ocultos(pagina)).toBe(0);
    expect(visiveisAntigos(await pararAmostragem(pagina))).toEqual([]);
  });

  test('popstate saindo de /: feed antigo não aparece durante a desmontagem atrasada', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/direct/inbox/');
    await pagina.click('nav a[href="/"]');
    await expect(pagina.locator('#rota')).toHaveText('Rota: /');
    await etiquetarFeedAntigo(pagina);
    await pagina.evaluate(() => { window.sim.atraso = 500; });
    await iniciarAmostragem(pagina);

    await pagina.goBack();
    await expect(pagina.locator('#rota')).toHaveText('Rota: /direct/inbox/');
    await expect(pagina.getByRole('link', { name: 'Conversa 1' })).toBeVisible();
    expect(visiveisAntigos(await pararAmostragem(pagina))).toEqual([]);
  });

  test('vídeo de artigo oculto não toca: play() é pausado', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/');
    const pausado = await pagina.evaluate(async () => {
      const v = window.sim.criarVideo();
      document.querySelector('main article').append(v);
      try { await v.play(); } catch (erro) { /* a pausa vem do content script */ }
      await new Promise((resolver) => setTimeout(resolver, 150));
      return v.paused;
    });
    expect(pausado).toBe(true);
  });
});

test.describe('Carga', () => {
  test('inserção de 500 artigos de uma vez não trava e fica oculta', async ({ contexto }) => {
    const pagina = await abrir(contexto, '/?vazio=1');
    const ms = await pagina.evaluate(async () => {
      const t0 = performance.now();
      window.sim.inserirMassa(500);
      await new Promise((resolver) => setTimeout(resolver, 0));
      return performance.now() - t0;
    });
    expect(ms).toBeLessThan(3000);
    await expect(pagina.locator('main article:visible')).toHaveCount(0);
    expect(await pagina.evaluate(() => 1 + 1)).toBe(2);
  });
});
