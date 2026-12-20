(function () {
  'use strict';

  // Nada aqui conversa com a rede. A versão vem de versao.js (gerado no empacotamento)
  // e o resto fica só no armazenamento local deste navegador.

  var PREFIXO = 'foco-digital:';
  var ENDERECO_INSTAGRAM = 'https://www.instagram.com/direct/inbox/';
  // Versão do script: só o que o build gravou. Sem build, diz isso em vez de inventar.

  function configurarVersao() {
    var dados = window.FOCO_VERSAO;
    var valido = dados && typeof dados === 'object' && /^[0-9][0-9.]*$/.test(String(dados.versao || ''));
    var campos = {
      versao: valido ? dados.versao : '',
      bytes: valido && dados.bytes ? String(dados.bytes) + ' bytes' : '',
      sha: valido && dados.sha256 ? String(dados.sha256) : '',
      'sha-curto': valido && dados.sha256 ? String(dados.sha256).slice(0, 12) : ''
    };
    Object.keys(campos).forEach(function (nome) {
      document.querySelectorAll('[data-versao-campo="' + nome + '"]').forEach(function (el) {
        el.textContent = campos[nome] || el.getAttribute('data-sem-versao') || 'indisponível';
      });
    });
  }

  // Copiar só escreve na área de transferência. Não navega, não abre o app nem outra janela.

  function configurarCopia() {
    var botao = document.querySelector('[data-copiar-instagram]');
    if (!botao) return;
    var status = document.querySelector('[data-copia-status]');
    var manual = document.querySelector('[data-copia-manual]');
    var campo = document.querySelector('[data-endereco]');

    function mostrarManual() {
      status.textContent = 'Não foi possível copiar sozinho. Use o campo abaixo: o endereço já está selecionado.';
      manual.hidden = false;
      campo.focus();
      campo.select();
    }

    botao.addEventListener('click', function () {
      manual.hidden = true;
      var clipboard = window.navigator && window.navigator.clipboard;
      if (!clipboard || typeof clipboard.writeText !== 'function') {
        mostrarManual();
        return;
      }
      try {
        clipboard.writeText(ENDERECO_INSTAGRAM).then(function () {
          status.textContent = 'Endereço copiado. No Safari, cole na barra de endereço e toque em Ir.';
        }, mostrarManual);
      } catch (erro) {
        mostrarManual();
      }
    });
  }

  // Ajustes: apagar tudo o que este site guardou neste navegador.

  function chavesDoSite() {
    var chaves = [];
    for (var i = 0; i < window.localStorage.length; i += 1) {
      var chave = window.localStorage.key(i);
      if (chave && chave.indexOf(PREFIXO) === 0) chaves.push(chave);
    }
    return chaves;
  }

  function configurarApagarDados() {
    var area = document.querySelector('[data-apagar-dados]');
    if (!area) return;
    var pedir = area.querySelector('[data-apagar-pedir]');
    var confirmacao = area.querySelector('[data-apagar-confirmacao]');
    var mensagem = area.querySelector('[data-apagar-mensagem]');

    pedir.addEventListener('click', function () {
      confirmacao.hidden = false;
      mensagem.textContent = '';
      confirmacao.querySelector('[data-apagar-sim]').focus();
    });

    confirmacao.querySelector('[data-apagar-nao]').addEventListener('click', function () {
      confirmacao.hidden = true;
      pedir.focus();
    });

    confirmacao.querySelector('[data-apagar-sim]').addEventListener('click', function () {
      try {
        chavesDoSite().forEach(function (chave) { window.localStorage.removeItem(chave); });
        mensagem.textContent = 'Pronto. Os dados deste site foram apagados deste navegador.';
      } catch (erro) {
        mensagem.textContent = 'Não foi possível apagar neste navegador.';
      }
      confirmacao.hidden = true;
      pedir.focus();
    });
  }

  configurarVersao();
  configurarCopia();
  configurarApagarDados();
})();
