'use strict';
// Ecrãs e navegação. Nada de Supabase aqui: só através de Dados.
const app = document.getElementById('app');
const barra = document.getElementById('barra');
let sessao = null, acesso = false, papeis = {};

const ECRAS = {
  listas: ['Listas', 'Ainda não há listas.'],
  precos: ['Preços', 'Ainda não há preços para mostrar.'],
  lojas: ['Lojas', 'Ainda não há lojas.'],
  mais: ['Mais', '']
};
const logo = '<img class="logo" src="assets/logo.png" alt="Hykaya">';

function mensagem(e) {
  if (Dados.semRede(e)) return 'Sem ligação à internet. Verifica a rede e tenta de novo.';
  if (e?.code === 'invalid_credentials') return 'Email ou palavra-passe errados.';
  if (e?.code === 'email_not_confirmed') return 'Este email ainda não foi confirmado.';
  if (e?.status === 429) return 'Muitas tentativas. Espera um pouco.';
  return 'Não foi possível contactar o servidor. Tenta de novo.';
}

function escuro(entrar) {
  document.body.className = entrar ? 'escuro entrar' : 'escuro';
  barra.hidden = true;
}

function ecraEntrar(erro = '') {
  escuro(true);
  app.innerHTML = `${logo}
    <form class="fundo" novalidate>
      <label>Email<input id="email" type="email" autocomplete="username" autocapitalize="none" required></label>
      <label>Palavra-passe<input id="senha" type="password" autocomplete="current-password" required></label>
      <p class="erro" role="alert"></p>
      <button>Entrar</button>
    </form>`;
  const form = app.querySelector('form'), aviso = form.querySelector('.erro'), botao = form.querySelector('button');
  aviso.textContent = erro;
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const email = form.email.value.trim(), senha = form.senha.value;
    if (!email || !senha) { aviso.textContent = 'Escreve o email e a palavra-passe.'; return; }
    botao.disabled = true; aviso.textContent = '';
    try { await Dados.entrar(email, senha); }
    catch (e) { aviso.textContent = mensagem(e); botao.disabled = false; return; }
    arrancar();
  });
}

// "Sem acesso" e erros no arranque
function ecraAviso(titulo, texto, rotulo, accao) {
  escuro(false);
  app.innerHTML = `${logo}<div class="fundo"><h1></h1><p></p><p class="erro" role="alert"></p><button></button></div>`;
  app.querySelector('h1').textContent = titulo;
  app.querySelector('p').textContent = texto;
  const b = app.querySelector('button');
  b.textContent = rotulo;
  b.addEventListener('click', accao);
}

async function sair() {
  try { await Dados.sair(); }
  catch (e) { const p = app.querySelector('.erro'); if (p) p.textContent = 'Não foi possível sair. ' + mensagem(e); return; }
  sessao = null; acesso = false;
  history.replaceState(null, '', location.pathname);
  ecraEntrar();
}

function marcarBarra(separador) {
  document.body.className = '';
  barra.hidden = false;
  barra.querySelectorAll('a').forEach(a => a.toggleAttribute('aria-current', a.hash === '#' + separador));
}

function navegar() {
  if (!sessao || !acesso) return; // sem sessão ou sem papel, nenhum ecrã interno abre
  document.querySelector('dialog')?.remove();
  const [nome, id] = location.hash.slice(1).split('/');
  if (nome === 'loja' && id) return Catalogo.abrir('loja', id);
  if (['obras', 'nova', 'lista'].includes(nome)) return Listas.abrir(nome, id);
  const ecra = Object.hasOwn(ECRAS, nome) ? nome : 'listas';
  const [titulo, vazio] = ECRAS[ecra];
  marcarBarra(ecra);
  app.innerHTML = `<header><img src="assets/logo.png" alt="Hykaya"><h1>${titulo}</h1></header>` + (ecra === 'mais'
    ? '<p id="quem"></p><p class="erro" role="alert" style="color:#8B1E16"></p><button id="sair">Sair</button>'
    : `<p class="vazio">${vazio}</p>`);
  if (ecra === 'listas') Listas.abrir(ecra);
  if (ecra === 'lojas' || ecra === 'precos') Catalogo.abrir(ecra);
  if (ecra === 'mais') {
    if (papeis.admin) {
      Catalogo.botaoImportar(app.querySelector('#quem'));
      app.querySelector('#quem').after(Catalogo.el('p', {}, Catalogo.el('a', { className: 'mini', href: '#obras', textContent: 'Obras' })));
    }
    app.querySelector('#quem').textContent = sessao.user.email;
    app.querySelector('#sair').addEventListener('click', sair);
  }
}

async function arrancar() {
  if (!Dados.configurado()) {
    return ecraAviso('Falta a chave', 'Cola a chave publishable em js/config.js.', 'Recarregar', () => location.reload());
  }
  try {
    sessao = await Dados.sessao();
    if (!sessao) { acesso = false; return ecraEntrar(); }
    papeis = await Dados.papeis();
    acesso = papeis.admin || papeis.comprador;
    if (!acesso) return ecraAviso('Sem acesso', 'A tua conta ainda não tem permissão. Fala com o administrador.', 'Sair', sair);
    navegar();
  } catch (e) {
    acesso = false;
    ecraAviso('Não foi possível abrir', mensagem(e), 'Tentar de novo', arrancar);
  }
}

window.addEventListener('hashchange', navegar);
Dados.aoSair(() => { if (sessao) { sessao = null; acesso = false; ecraEntrar(); } });
arrancar();
