// Todo o acesso ao Supabase está neste ficheiro.
const Dados = (() => {
  let sb = null;
  const configurado = () => CONFIG.chave.startsWith('sb_publishable_');
  if (configurado()) sb = supabase.createClient(CONFIG.url, CONFIG.chave);

  const semRede = e => !navigator.onLine || e?.name === 'AuthRetryableFetchError' || /fetch|network|load failed/i.test(e?.message || '');

  const UNIDADES = ['un','saco','kg','m','m²','m³','l','lata','barra','chapa','rolo','caixa'];
  const sim = r => { if (r.error) throw r.error; return r.data; };
  // lê a tabela toda, em blocos de 1000 (limite do Supabase)
  async function todos(tabela) {
    const linhas = [];
    for (let i = 0; ; i += 1000) {
      const bloco = sim(await sb.from(tabela).select('*').order('criado_em').order('id').range(i, i + 999));
      linhas.push(...bloco);
      if (bloco.length < 1000) return linhas;
    }
  }
  const limpo = s => String(s ?? '').trim().replace(/\s+/g, ' ');
  // "Cola Bond 1 L" e "cola bond 1l" são o mesmo nome
  const chaveNome = s => limpo(s).toLowerCase().replace(/(\d)\s+(?=(ml|l|kg|g|mm|cm|m)\b)/g, '$1');
  const chave = (nome, unidade) => chaveNome(nome) + '|' + unidade;

  async function garantirMaterial(nome, unidade, lista, extra = {}, desarquivar = false) {
    let m = lista.find(x => chave(x.nome, x.unidade) === chave(nome, unidade));
    if (!m) {
      m = sim(await sb.from('materiais').insert({ nome: limpo(nome), unidade, ...extra }).select().single());
      lista.push(m);
    } else if (m.arquivado && desarquivar) {
      sim(await sb.from('materiais').update({ arquivado: false }).eq('id', m.id));
      m.arquivado = false;
    }
    return m;
  }

  async function catalogo() {
    const [l, m, p] = await Promise.all(['lojas', 'materiais', 'precos'].map(todos));
    const lojas = l.filter(x => !x.arquivado), materiais = m.filter(x => !x.arquivado);
    const vivos = new Set([...lojas, ...materiais].map(x => x.id));
    return { lojas, materiais, precos: p.filter(x => !x.arquivado && vivos.has(x.loja_id) && vivos.has(x.material_id)) };
  }

  // Importa a cópia JSON do HTML antigo (versão 3). Preços já vêm em centavos.
  async function importar(copia) {
    if (!copia || copia.versao !== 3 || !Array.isArray(copia.lojas) || !Array.isArray(copia.itens))
      throw new Error('COPIA');
    const [lojas, materiais, precos] = await Promise.all(['lojas', 'materiais', 'precos'].map(todos));
    const idLoja = new Map(), ignorados = [];
    for (const a of copia.lojas) {
      if (!a.id || !limpo(a.nome)) continue;
      let n = lojas.find(x => x.id_antigo === a.id)
        || lojas.find(x => !x.id_antigo && chaveNome(x.nome) === chaveNome(a.nome));
      if (!n) {
        n = sim(await sb.from('lojas').insert({ nome: limpo(a.nome), zona: a.zona || null, descricao: a.desc || null,
          maps: a.maps || null, tel: a.tel || null, id_antigo: a.id }).select().single());
        lojas.push(n);
      } else if (!n.id_antigo) {
        sim(await sb.from('lojas').update({ id_antigo: a.id }).eq('id', n.id));
        n.id_antigo = a.id;
      }
      idLoja.set(a.id, n.id);
    }
    const unidadeDe = x => /cola\s*bond\s*1\s*l\b/i.test(x.nome) ? 'un' : UNIDADES.includes(x.unid) ? x.unid : 'un';
    const data = x => String(x.hist?.at(-1)?.d || '');
    // o mais recente primeiro: se a loja tiver o material repetido, fica esse preço
    for (const a of [...copia.itens].sort((x, y) => data(y).localeCompare(data(x)))) {
      const loja = idLoja.get(a.lojaId);
      if (!loja || !limpo(a.nome) || !Number.isInteger(a.preco) || a.preco <= 0) { ignorados.push(a.nome || '?'); continue; }
      if (precos.some(p => p.id_antigo === a.id)) continue; // já importado
      const m = await garantirMaterial(a.nome, unidadeDe(a), materiais, materiais.some(x => x.id_antigo === a.id) ? {} : { id_antigo: a.id });
      // se o preço já existe, não se toca (pode ser mais recente que a cópia)
      if (precos.some(p => p.material_id === m.id && p.loja_id === loja)) continue;
      precos.push(sim(await sb.from('precos').insert({ material_id: m.id, loja_id: loja, preco: a.preco,
        esgotado: !!a.esgotado, id_antigo: a.id }).select().single()));
    }
    const dosItens = new Set(copia.itens.filter(a => limpo(a.nome)).map(a => chave(a.nome, unidadeDe(a))));
    for (const c of copia.cat || []) {
      if (!limpo(c.nome)) continue;
      const k = chave(c.nome, unidadeDe(c)), id_antigo = 'cat:' + k;
      if (dosItens.has(k) || materiais.some(m => m.id_antigo === id_antigo)) continue;
      const m = await garantirMaterial(c.nome, unidadeDe(c), materiais, { id_antigo });
      if (!m.id_antigo) {
        sim(await sb.from('materiais').update({ id_antigo }).eq('id', m.id));
        m.id_antigo = id_antigo;
      }
    }
    const fim = await catalogo();
    return { lojas: fim.lojas.length, materiais: fim.materiais.length, precos: fim.precos.length, ignorados };
  }

  /* ===== Obras e listas ===== */
  async function quadro() {
    const [listas, obras, perfis, papeis, itens] = await Promise.all(['listas', 'obras', 'perfis', 'papeis', 'itens_lista'].map(todos));
    const compradores = perfis.filter(f => !f.arquivado && papeis.some(p => p.perfil_id === f.id && p.papel === 'comprador' && !p.arquivado));
    return { listas: listas.filter(l => !l.arquivado), obras, perfis, compradores, itens: itens.filter(i => !i.arquivado) };
  }
  const materiaisTodos = () => todos('materiais');
  // inserir com id gerado no telemóvel: repetir o envio não cria segunda linha
  async function inserirUmaVez(tabela, linha) {
    const r = await sb.from(tabela).insert(linha);
    if (r.error && !(r.error.code === '23505' && /_pkey/.test(r.error.message))) throw r.error;
  }
  // Pode ser chamada várias vezes com o mesmo rascunho, mesmo depois de falhar a meio.
  async function gravarRascunho(r, enviar) {
    const campos = { obra_id: r.obra_id, nome: r.nome || null, comprador_id: r.comprador_id || null };
    let l = sim(await sb.from('listas').select('estado').eq('id', r.id).maybeSingle());
    if (l && l.estado !== 'rascunho') return; // já tinha sido enviada: não se mexe
    if (l) sim(await sb.from('listas').update(campos).eq('id', r.id));
    else await inserirUmaVez('listas', { id: r.id, ...campos });
    const antes = sim(await sb.from('itens_lista').select('id,quantidade').eq('lista_id', r.id).eq('arquivado', false));
    const materiais = await materiaisTodos();
    for (const i of r.itens) {
      const velho = antes.find(x => x.id === i.id);
      if (!velho) {
        const m = await garantirMaterial(i.nome, i.unidade, materiais, {}, true);
        await inserirUmaVez('itens_lista', { id: i.id, lista_id: r.id, material_id: m.id, quantidade: i.quantidade });
      } else if (Number(velho.quantidade) !== i.quantidade) {
        sim(await sb.from('itens_lista').update({ quantidade: i.quantidade }).eq('id', i.id));
      }
    }
    for (const x of antes.filter(x => !r.itens.some(i => i.id === x.id)))
      sim(await sb.from('itens_lista').update({ arquivado: true }).eq('id', x.id));
    if (enviar) sim(await sb.rpc('enviar_lista', { p_lista: r.id }));
  }

  return {
    UNIDADES, catalogo, importar, quadro, gravarRascunho, chave,
    materiais: materiaisTodos,
    // cópia no mesmo formato que "Importar cópia" lê (versão 3, preços em centavos)
    async exportar() {
      const [c, h] = await Promise.all([catalogo(), todos('historico_precos')]);
      const com = new Set(c.precos.map(x => x.material_id));
      return { versao: 3,
        lojas: c.lojas.map(l => ({ id: l.id_antigo || l.id, uuid: l.id, nome: l.nome, zona: l.zona, tel: l.tel, desc: l.descricao, maps: l.maps })),
        itens: c.precos.map(x => {
          const m = c.materiais.find(y => y.id === x.material_id), l = c.lojas.find(y => y.id === x.loja_id);
          return { id: x.id_antigo || x.id, lojaId: l.id_antigo || l.id, nome: m.nome, unid: m.unidade, preco: x.preco, esgotado: x.esgotado,
            hist: h.filter(y => y.material_id === m.id && y.loja_id === l.id).map(y => ({ d: y.data.slice(0, 10), p: y.preco })) };
        }),
        cat: c.materiais.filter(m => !com.has(m.id)).map(m => ({ nome: m.nome, unid: m.unidade })) };
    },
    async actividade() {
      const [a, perfis] = await Promise.all([todos('actividade'), todos('perfis')]);
      return a.slice(-100).reverse().map(x => ({ quando: x.quando, o_que: x.o_que, quem: perfis.find(f => f.id === x.quem)?.nome || '' }));
    },
    async guardarObra(id, campos) {
      sim(await (id ? sb.from('obras').update(campos).eq('id', id) : sb.from('obras').insert(campos)));
    },
    async juntarItem(id, lista_id, nome, unidade, quantidade) {
      const m = await garantirMaterial(nome, unidade, await materiaisTodos(), {}, true);
      await inserirUmaVez('itens_lista', { id, lista_id, material_id: m.id, quantidade });
    },
    async mudarItem(id, campos) { sim(await sb.from('itens_lista').update(campos).eq('id', id)); },
    async cancelarLista(id) { sim(await sb.from('listas').update({ estado: 'cancelada' }).eq('id', id)); },
    async guardarLoja(id, campos) {
      return sim(await (id ? sb.from('lojas').update(campos).eq('id', id) : sb.from('lojas').insert(campos)).select().single());
    },
    // material novo numa loja (ou o mesmo material que já existe noutra)
    async novoPreco(loja_id, nome, unidade, preco) {
      const m = await garantirMaterial(nome, unidade, await todos('materiais'), {}, true);
      sim(await sb.from('precos').upsert({ material_id: m.id, loja_id, preco, esgotado: false, arquivado: false, actualizado_em: new Date().toISOString() },
        { onConflict: 'material_id,loja_id' }));
    },
    // nome e unidade pertencem ao material: mudam em todas as lojas
    async editar(p, m, nome, unidade, preco) {
      if (limpo(nome) !== m.nome || unidade !== m.unidade)
        sim(await sb.from('materiais').update({ nome: limpo(nome), unidade }).eq('id', m.id));
      sim(await sb.from('precos').update({ preco, actualizado_em: new Date().toISOString() }).eq('id', p.id));
    },
    async esgotar(id, esgotado) { sim(await sb.from('precos').update({ esgotado }).eq('id', id)); },
    async arquivar(tabela, id) { sim(await sb.from(tabela).update({ arquivado: true }).eq('id', id)); },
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
    async papeis() {
      const [admin, comprador] = await Promise.all(['admin', 'comprador'].map(async p_papel =>
        sim(await sb.rpc('tem_papel', { p_papel })) === true));
      return { admin, comprador };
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
