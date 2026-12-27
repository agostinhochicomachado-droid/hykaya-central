// Todo o acesso ao Supabase está neste ficheiro.
const Dados = (() => {
  let sb = null;
  const configurado = () => CONFIG.chave.startsWith('sb_publishable_');
  if (configurado()) sb = supabase.createClient(CONFIG.url, CONFIG.chave);

  const semRede = e => !navigator.onLine || e?.name === 'AuthRetryableFetchError' || /fetch|network|load failed/i.test(e?.message || '');

  return {
    configurado, semRede,
    async sessao() {
      const { data, error } = await sb.auth.getSession();
      if (error && semRede(error)) throw error;
      return data.session;
    },
    async entrar(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    // admin ou comprador têm acesso; colaborador e utilizadores sem papel não
    async temAcesso() {
      for (const p_papel of ['admin', 'comprador']) {
        const { data, error } = await sb.rpc('tem_papel', { p_papel });
        if (error) throw error;
        if (data === true) return true;
      }
      return false;
    },
    async sair() {
      const { error } = await sb.auth.signOut({ scope: 'local' });
      if (error) throw error;
    },
    aoSair(fn) {
      sb?.auth.onAuthStateChange(evento => { if (evento === 'SIGNED_OUT') setTimeout(fn, 0); });
    }
  };
})();
