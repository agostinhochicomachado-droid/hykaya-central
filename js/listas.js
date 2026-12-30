'use strict';
// Ecrãs de Obras, Listas, Nova lista (rascunho) e Lista aberta. Sem innerHTML.
const Listas = (() => {
  const { el, botao, p, formulario, erroDe } = Catalogo;
  const ESTADOS = { rascunho: 'Rascunho', enviada: 'Enviada', em_compra: 'Em compra', comprada: 'Comprada', concluida: 'Concluída', cancelada: 'Cancelada' };
  const ITEM = { por_comprar: '', comprado: 'Comprado', entregue: 'Entregue', nao_encontrado: 'Não encontrado', cancelado: 'Cancelado' };
  let pedido = 0, aba = 'abertas', nova = null; // "nova" guarda o rascunho ainda não gravado

  const qtd = n => String(Number(n)).replace('.', ',');
  // quantidade: vírgula decimal, até 3 casas. Não usar a função dos preços.
  function lerQuantidade(texto) {
    const t = texto.trim();
    if (/\.\d{3}$/.test(t)) return { erro: 'Escreve 1250 ou 1,25' };
    const n = /^\d{1,9}([.,]\d{1,3})?$/.test(t) ? Number(t.replace(',', '.')) : 0;
    return n > 0 ? { n } : { erro: 'Quantidade acima de zero, até 3 casas decimais.' };
  }
  const nomeDe = (linhas, id) => linhas.find(x => x.id === id)?.nome || '';
  const pilula = (texto, accao, clara) => el('button', { type: 'button', className: 'pilula' + (clara ? ' clara' : ''), textContent: texto, onclick: accao });
  const campo = (rotulo, controlo) => el('label', { textContent: rotulo }, controlo);
  const escolha = (opcoes, valor) => el('select', {}, el('option', { value: '', textContent: 'Escolher…' }),
    ...opcoes.map(o => el('option', { value: o.id, textContent: o.nome, selected: o.id === valor })));

  // campos para escolher um material existente ou escrever um novo
  function camposMaterial(materiais) {
    const activos = materiais.filter(m => !m.arquivado);
    const sugestoes = el('datalist', { id: 'materiais' }, ...activos.map(m => el('option', { value: m.nome, label: m.unidade })));
    const nome = el('input', { placeholder: 'Procurar ou escrever um novo' });
    nome.setAttribute('list', 'materiais');
    const unidade = el('select', {}, ...Dados.UNIDADES.map(u => el('option', { textContent: u })));
    const quantidade = el('input', { inputMode: 'decimal' });
    nome.onchange = () => {
      const iguais = activos.filter(m => Dados.chave(m.nome, '') === Dados.chave(nome.value, ''));
      if (iguais.length) unidade.value = iguais[0].unidade;
    };
    const nos = [campo('Material', nome), sugestoes, campo('Unidade', unidade), campo('Quantidade', quantidade)];
    const ler = existentes => {
      if (!nome.value.trim()) return { erro: 'Escreve o nome do material.' };
      const q = lerQuantidade(quantidade.value);
      if (q.erro) return q;
      const k = Dados.chave(nome.value, unidade.value);
      if (existentes.some(i => Dados.chave(i.nome, i.unidade) === k)) return { erro: 'Esse material já está na lista.' };
      return { item: { id: crypto.randomUUID(), nome: nome.value.trim(), unidade: unidade.value, quantidade: q.n } };
    };
    const pendente = () => nome.value.trim() !== '';
    return { nos, ler, pendente, limpar: () => { nome.value = quantidade.value = ''; nome.focus(); } };
  }

  async function cancelar(id) {
    if (!confirm('Cancelar esta lista?')) return;
    try { await Dados.cancelarLista(id); if (nova?.id === id) nova = null; navegar(); }
    catch (e) { alert(erroDe(e)); }
  }

  function ecraObras(d) {
    const form = (o = {}) => formulario(o.id ? 'Editar obra' : 'Nova obra', [['nome', 'Nome', o.nome], ['local', 'Local', o.local]], async v => {
      if (!v.nome) return 'Escreve o nome da obra.';
      await Dados.guardarObra(o.id, v);
    });
    const obras = d.obras.filter(o => !o.arquivado).sort((a, b) => a.nome.localeCompare(b.nome));
    return [pilula('Nova obra +', () => form()),
      ...(obras.length ? obras.map(o => el('div', { className: 'cartao' }, el('h2', { textContent: o.nome }), p(o.local || ''),
        el('div', { className: 'linha' }, botao('Editar', () => form(o)), botao('Arquivar', async () => {
          if (!confirm('Arquivar esta obra?')) return;
          try { await Dados.guardarObra(o.id, { arquivado: true }); navegar(); } catch (e) { alert(erroDe(e)); }
        })))) : [el('p', { className: 'vazio', textContent: 'Ainda não há obras.' })])];
  }

  function ecraListas(d) {
    const lugar = el('div'), abas = el('div', { className: 'abas' });
    const desenhar = () => {
      abas.replaceChildren(...[['abertas', 'Por comprar'], ['fechadas', 'Arquivadas']].map(([k, t]) => {
        const b = el('button', { type: 'button', textContent: t, onclick: () => { aba = k; desenhar(); } });
        b.setAttribute('aria-pressed', aba === k);
        return b;
      }));
      const listas = d.listas.filter(l => (papeis.admin || l.estado !== 'rascunho')
        && ['concluida', 'cancelada'].includes(l.estado) === (aba === 'fechadas')).reverse();
      lugar.replaceChildren(...(listas.length ? listas.map(l => {
        const n = d.itens.filter(i => i.lista_id === l.id && i.estado !== 'cancelado').length;
        const minhaNova = l.estado === 'enviada' && l.comprador_id === sessao.user.id;
        return el('div', { className: 'ficha' },
          el('div', { className: 'topo' }, el('span', { textContent: nomeDe(d.obras, l.obra_id) || 'Sem obra' }),
            minhaNova ? el('span', { className: 'etiqueta', textContent: 'Lista nova' }) : el('span', { textContent: `${n} ${n === 1 ? 'material' : 'materiais'}` })),
          el('div', {}, el('span', {}, el('b', { textContent: ESTADOS[l.estado] }),
            el('small', { textContent: [l.nome, l.comprador_id && 'Comprador: ' + nomeDe(d.perfis, l.comprador_id)].filter(Boolean).join(' · ') })),
            el('a', { className: 'mini', href: '#lista/' + l.id, textContent: l.estado === 'rascunho' ? 'Editar' : 'Ver lista' })));
      }) : [el('p', { className: 'vazio', textContent: 'Ainda não há listas.' })]));
    };
    desenhar();
    return [abas, lugar, papeis.admin && el('a', { className: 'pilula', href: '#nova', textContent: 'Nova lista' })];
  }

  // Nova lista e edição de um rascunho
  function ecraRascunho(d, materiais, r, gravada) {
    const obras = d.obras.filter(o => !o.arquivado || o.id === r.obra_id);
    const obra = escolha(obras, r.obra_id), comprador = escolha(d.compradores, r.comprador_id);
    const nome = el('input', { value: r.nome || '', placeholder: 'Opcional' });
    obra.onchange = () => { r.obra_id = obra.value; };
    comprador.onchange = () => { r.comprador_id = comprador.value; };
    nome.oninput = () => { r.nome = nome.value.trim(); };

    const lista = el('div'), aviso = p('', 'alerta'), m = camposMaterial(materiais);
    const desenhar = () => lista.replaceChildren(...r.itens.map(i => {
      // o que foi escrito fica no campo, mesmo inválido; o erro fica guardado no item
      const q = el('input', { value: i.texto ?? qtd(i.quantidade), inputMode: 'decimal', ariaLabel: 'Quantidade de ' + i.nome });
      q.oninput = () => {
        const v = lerQuantidade(q.value);
        i.texto = q.value;
        i.erro = v.erro;
        if (v.n) i.quantidade = v.n;
      };
      const marcar = () => { q.style.borderColor = i.erro ? '#8B1E16' : ''; };
      q.onchange = marcar;
      marcar();
      return el('div', { className: 'cartao' }, el('h2', { textContent: i.nome }), el('div', { className: 'linha' }, q,
        el('span', { textContent: i.unidade }), botao('Remover', () => { r.itens = r.itens.filter(x => x !== i); desenhar(); })));
    }));
    desenhar();

    const juntar = pilula('⊕ Juntar material', () => {
      const v = m.ler(r.itens);
      aviso.textContent = v.erro || '';
      if (v.item) { r.itens.push(v.item); desenhar(); m.limpar(); }
    });
    const caixa = el('fieldset', { style: 'border:0;padding:0;margin:0;min-width:0' });
    const gravar = async enviar => {
      if (!r.obra_id) return void (estado.textContent = 'Escolhe a obra.');
      if (enviar && (!r.comprador_id || !r.itens.length)) return void (estado.textContent = 'Para enviar, escolhe o comprador e junta pelo menos um material.');
      const mau = r.itens.find(i => i.erro);
      if (mau) return void (estado.textContent = `${mau.nome}: ${mau.erro}`);
      if (m.pendente()) return void (estado.textContent = 'Toca em Juntar material ou limpa o campo');
      caixa.disabled = true; estado.textContent = 'A gravar…';
      try {
        await Dados.gravarRascunho(r, enviar);
        if (nova === r) nova = null;
        const destino = '#' + (enviar ? 'lista/' + r.id : 'listas');
        if (location.hash === destino) navegar(); // o hash não muda: redesenhar à mão
        else location.hash = destino;
      } catch (e) {
        caixa.disabled = false;
        estado.textContent = erroDe(e) + ' Podes tentar de novo: não se cria outra lista.';
      }
    };
    const estado = p('', 'alerta');
    caixa.append(
      el('div', { className: 'cartao campos' }, campo('Obra', obra), campo('Nome da lista', nome), campo('Comprador', comprador)),
      el('h2', { textContent: 'Materiais' }), lista,
      el('div', { className: 'cartao campos' }, ...m.nos, aviso, juntar),
      estado, el('div', { className: 'linha' }, pilula('Guardar rascunho', () => gravar(false), true), pilula('Enviar', () => gravar(true))),
      gravada ? botao('Cancelar lista', () => cancelar(r.id))
        : botao('Descartar', () => { if (confirm('Descartar o que escreveste?')) { nova = null; location.hash = 'listas'; } }));
    return [!d.obras.some(o => !o.arquivado) && p('Primeiro cria uma obra em Mais → Obras.', 'alerta'), caixa];
  }

  function ecraAberta(d, materiais, l) {
    const itens = d.itens.filter(i => i.lista_id === l.id).map(i => {
      const m = materiais.find(x => x.id === i.material_id);
      return { ...i, nome: m?.nome || '?', unidade: m?.unidade || '' };
    });
    const pode = papeis.admin && !['concluida', 'cancelada'].includes(l.estado);
    const activos = () => itens.filter(i => i.estado !== 'cancelado');

    const mudar = i => formulario('Quantidade de ' + i.nome, [['q', 'Quantidade (' + i.unidade + ')', qtd(i.quantidade)]], async v => {
      const q = lerQuantidade(v.q);
      if (q.erro) return q.erro;
      await Dados.mudarItem(i.id, { quantidade: q.n });
    });
    const remover = async i => {
      if (!confirm('Remover este material da lista?')) return;
      try { await Dados.mudarItem(i.id, l.estado === 'rascunho' ? { arquivado: true } : { estado: 'cancelado' }); navegar(); }
      catch (e) { alert(erroDe(e)); }
    };
    function juntar() {
      const m = camposMaterial(materiais), aviso = p('', 'alerta');
      let item; // o mesmo id em cada nova tentativa
      const ok = el('button', { textContent: 'Juntar' });
      const dialogo = el('dialog', {});
      const form = el('form', { className: 'campos' }, el('h2', { textContent: 'Juntar material' }), ...m.nos, aviso, ok,
        botao('Cancelar', () => dialogo.remove()));
      form.onsubmit = async ev => {
        ev.preventDefault();
        const v = m.ler(activos());
        if (v.erro) return void (aviso.textContent = v.erro);
        item = { ...v.item, id: item?.id || v.item.id };
        ok.disabled = true; aviso.textContent = '';
        try { await Dados.juntarItem(item.id, l.id, item.nome, item.unidade, item.quantidade); dialogo.remove(); navegar(); }
        catch (e) { aviso.textContent = erroDe(e); ok.disabled = false; }
      };
      dialogo.append(form);
      document.body.append(dialogo);
      dialogo.showModal();
    }

    return [
      el('div', { className: 'cartao' }, el('h2', { textContent: nomeDe(d.obras, l.obra_id) || 'Sem obra' }),
        p(l.nome || ''), p('Comprador: ' + (nomeDe(d.perfis, l.comprador_id) || '—')), el('b', { textContent: ESTADOS[l.estado] })),
      ...itens.map(i => el('div', { className: 'cartao' + (i.estado === 'cancelado' ? ' riscado' : '') },
        el('h2', { textContent: i.nome }), p(`${qtd(i.quantidade)} ${i.unidade}`),
        i.novo === true && el('span', { className: 'etiqueta', textContent: 'Novo' }),
        ITEM[i.estado] && p(ITEM[i.estado]),
        pode && i.estado !== 'cancelado' && el('div', { className: 'linha' }, botao('Quantidade', () => mudar(i)), botao('Remover', () => remover(i))))),
      pode && pilula('⊕ Juntar material', juntar),
      pode && pilula('Cancelar lista', () => cancelar(l.id), true)
    ];
  }

  async function abrir(ecra, id) {
    const meu = ++pedido, hash = location.hash;
    marcarBarra(ecra === 'obras' ? 'mais' : 'listas');
    const titulo = el('h1', { textContent: { listas: 'Listas', obras: 'Obras', nova: 'Nova lista', lista: 'Lista' }[ecra] });
    const corpo = el('div', {}, p('A carregar…'));
    app.replaceChildren(el('header', {}, el('img', { src: 'assets/logo.png', alt: 'Hykaya' }), titulo), corpo);
    if ((ecra === 'obras' || ecra === 'nova') && !papeis.admin) { location.hash = 'listas'; return; }
    try {
      const d = await Dados.quadro();
      const materiais = ecra === 'nova' || ecra === 'lista' ? await Dados.materiais() : [];
      if (meu !== pedido || hash !== location.hash) return;
      let nos;
      if (ecra === 'obras') nos = ecraObras(d);
      else if (ecra === 'listas') nos = ecraListas(d);
      else if (ecra === 'nova') {
        if (!nova || nova.de !== sessao.user.id) nova = { id: crypto.randomUUID(), de: sessao.user.id, obra_id: '', comprador_id: '', nome: '', itens: [] };
        nos = ecraRascunho(d, materiais, nova, d.listas.some(l => l.id === nova.id));
      } else {
        const l = d.listas.find(x => x.id === id);
        if (!l || (l.estado === 'rascunho' && !papeis.admin)) { location.hash = 'listas'; return; }
        if (l.estado === 'rascunho') {
          if (nova?.id === l.id) nova = null;
          titulo.textContent = 'Rascunho';
          const itens = d.itens.filter(i => i.lista_id === l.id && i.estado !== 'cancelado').map(i => {
            const m = materiais.find(x => x.id === i.material_id);
            return { id: i.id, nome: m.nome, unidade: m.unidade, quantidade: Number(i.quantidade) };
          });
          nos = ecraRascunho(d, materiais, { id: l.id, obra_id: l.obra_id, comprador_id: l.comprador_id, nome: l.nome, itens }, true);
        } else nos = ecraAberta(d, materiais, l);
      }
      corpo.replaceChildren(...nos.filter(Boolean));
    } catch (e) {
      if (meu === pedido) corpo.replaceChildren(p(erroDe(e), 'alerta'), botao('Tentar de novo', navegar));
    }
  }

  return { abrir };
})();
