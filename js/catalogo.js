'use strict';
// Ecrãs de Lojas, Loja aberta, Preços e importação.
// Texto do utilizador entra só por textContent/value (função el), nunca por innerHTML.
const Catalogo = (() => {
  let dados, pedido = 0;

  function el(tag, props = {}, ...filhos) {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...filhos.filter(Boolean));
    return n;
  }
  const botao = (texto, accao) => el('button', { type: 'button', className: 'mini', textContent: texto, onclick: accao });
  const p = (texto, className = 'fraco') => el('p', { className, textContent: texto });
  const simples = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const mt = c => (c / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '\u00a0') + '\u00a0MT';
  // "1.250" são mil duzentos e cinquenta; "1.250,50" também se aceita
  const centavos = s => Math.round(Number(s.replace(/\s/g, '').replace(/(?<=[1-9]\d*)\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) * 100);
  const dia = d => new Date(d).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const antigo = d => Date.now() - new Date(d) > 30 * 864e5;

  const erroDe = e => e?.code === '23505' ? 'Já existe um registo com esse nome e unidade.'
    : e?.code === 'P0001' ? e.message // mensagem escrita no SQL
    : e?.code === '42501' ? 'Não tens permissão para isto.'
    : e?.message === 'COPIA' ? 'Este ficheiro não é uma cópia do programa antigo (versão 3).'
    : mensagem(e);

  // corre uma alteração e volta a desenhar o ecrã
  async function fazer(accao) {
    try { await accao(); navegar(); }
    catch (e) { alert(erroDe(e)); }
  }
  const arquivar = (pergunta, tabela, id, depois) => {
    if (confirm(pergunta)) fazer(async () => { await Dados.arquivar(tabela, id); depois?.(); });
  };

  // campos: [nome, rótulo, valor, opções da lista]
  function formulario(titulo, campos, guardar) {
    const aviso = p('', 'alerta'), ok = el('button', { textContent: 'Guardar' });
    const entradas = {};
    const linhas = campos.map(([nome, rotulo, valor, opcoes]) => {
      entradas[nome] = opcoes ? el('select', {}, ...opcoes.map(o => el('option', { textContent: o }))) : el('input');
      entradas[nome].value = valor ?? (opcoes ? opcoes[0] : '');
      if (nome === 'preco') entradas[nome].inputMode = 'decimal';
      return el('label', { textContent: rotulo }, entradas[nome]);
    });
    const form = el('form', {}, el('h2', { textContent: titulo }), ...linhas, aviso, ok,
      el('div', { className: 'linha' }, botao('Cancelar', () => d.remove())));
    const d = el('dialog', {}, form);
    form.onsubmit = async ev => {
      ev.preventDefault(); ok.disabled = true; aviso.textContent = '';
      try {
        const v = Object.fromEntries(Object.entries(entradas).map(([k, e]) => [k, e.value.trim()]));
        const falta = await guardar(v);
        if (falta) aviso.textContent = falta; else { d.remove(); navegar(); }
      } catch (e) { aviso.textContent = erroDe(e); }
      ok.disabled = false;
    };
    document.body.append(d);
    d.showModal();
  }

  function formLoja(l = {}) {
    formulario(l.id ? 'Editar loja' : 'Nova loja', [['nome', 'Nome', l.nome], ['zona', 'Zona', l.zona], ['tel', 'Contacto', l.tel],
      ['descricao', 'Descrição', l.descricao], ['maps', 'Link do mapa (https://)', l.maps]], async v => {
      if (!v.nome) return 'Escreve o nome da loja.';
      await Dados.guardarLoja(l.id, v);
    });
  }

  function formMaterial(loja, preco, m) {
    formulario(preco ? 'Editar material (nome e unidade mudam em todas as lojas)' : 'Novo material',
      [['nome', 'Material', m?.nome], ['unidade', 'Unidade', m?.unidade, Dados.UNIDADES],
       ['preco', 'Preço MT', preco ? String(preco.preco / 100).replace('.', ',') : '']], async v => {
      const c = centavos(v.preco);
      if (!v.nome || !(c > 0)) return 'Escreve o nome e um preço acima de zero.';
      if (preco) await Dados.editar(preco, m, v.nome, v.unidade, c);
      else await Dados.novoPreco(loja.id, v.nome, v.unidade, c);
    });
  }

  // caixa de pesquisa + resultados (só os resultados são redesenhados)
  function pesquisa(rotulo, itens, textoDe, cartao, vazio) {
    const lugar = el('div');
    const caixa = el('input', { type: 'search', placeholder: rotulo, ariaLabel: rotulo });
    caixa.oninput = () => {
      const q = simples(caixa.value);
      const achados = itens.filter(i => simples(textoDe(i)).includes(q));
      lugar.replaceChildren(...(achados.length ? achados.map(cartao) : [el('p', { className: 'vazio', textContent: itens.length ? 'Nada encontrado.' : vazio })]));
    };
    caixa.oninput();
    return [caixa, lugar];
  }

  function ecraLojas() {
    return [...pesquisa('Procurar loja ou zona', [...dados.lojas].sort((a, b) => a.nome.localeCompare(b.nome)),
      l => l.nome + ' ' + (l.zona || ''), l => {
        const n = dados.precos.filter(x => x.loja_id === l.id).length;
        return el('a', { className: 'cartao', href: '#loja/' + l.id, style: 'display:block;color:inherit;text-decoration:none' },
          el('h2', { textContent: l.nome + ' ›' }), p(`${l.zona || ''} · ${n} ${n === 1 ? 'material' : 'materiais'}`));
      }, 'Ainda não há lojas.'), el('div', { className: 'linha' }, botao('Nova loja +', () => formLoja()))];
  }

  function ecraLoja(l) {
    const material = id => dados.materiais.find(m => m.id === id);
    const itens = dados.precos.filter(x => x.loja_id === l.id).map(x => ({ x, m: material(x.material_id) }))
      .sort((a, b) => a.m.nome.localeCompare(b.m.nome));
    return [
      p([l.zona, l.descricao].filter(Boolean).join(' · ')),
      el('div', { className: 'linha' },
        l.tel && el('a', { className: 'mini', textContent: 'Ligar', href: 'tel:' + l.tel.replace(/[^\d+]/g, '') }),
        /^https:\/\//i.test(l.maps || '') && el('a', { className: 'mini', textContent: 'Mapa', href: l.maps, target: '_blank', rel: 'noopener' }),
        botao('Editar loja', () => formLoja(l)),
        botao('Arquivar loja', () => arquivar('Arquivar esta loja?', 'lojas', l.id, () => history.replaceState(null, '', '#lojas')))),
      el('div', { className: 'linha' }, botao('Novo material +', () => formMaterial(l))),
      ...pesquisa('Procurar material', itens, i => i.m.nome, ({ x, m }) =>
        el('div', { className: 'cartao' + (x.esgotado ? ' esgotado' : '') },
          el('h2', { textContent: m.nome }),
          el('span', { className: 'preco', textContent: `${mt(x.preco)} / ${m.unidade}` }),
          p(dia(x.actualizado_em) + (x.esgotado ? ' · Esgotado' : '')),
          antigo(x.actualizado_em) && p('Preço antigo, confirma', 'alerta'),
          el('div', { className: 'linha' }, botao('Editar', () => formMaterial(l, x, m)),
            botao(x.esgotado ? 'Já há' : 'Esgotado', () => fazer(() => Dados.esgotar(x.id, !x.esgotado))),
            botao('Arquivar', () => arquivar('Arquivar este material nesta loja?', 'precos', x.id)))), 'Ainda não há materiais nesta loja.')
    ];
  }

  function ecraPrecos() {
    return pesquisa('Procurar material', [...dados.materiais].sort((a, b) => a.nome.localeCompare(b.nome)), m => m.nome, m => {
      const todos = dados.precos.filter(x => x.material_id === m.id);
      const ha = todos.filter(x => !x.esgotado).sort((a, b) => a.preco - b.preco);
      return el('div', { className: 'cartao' }, el('h2', { textContent: `${m.nome} (${m.unidade})` }),
        ...ha.slice(0, 2).map((x, i) => el('div', {},
          el('div', { className: 'linha' }, el('span', { textContent: `${i + 1}.ª ${dados.lojas.find(l => l.id === x.loja_id).nome}` }),
            el('span', { className: 'preco', style: 'flex:0', textContent: mt(x.preco) })),
          p(dia(x.actualizado_em)), antigo(x.actualizado_em) && p('Preço antigo, confirma', 'alerta'))),
        !todos.length ? p('Ainda sem loja. Regista-o dentro de uma loja.')
          : !ha.length ? p('Esgotado em todas as lojas.')
          : ha.length === 1 && p('Só há uma loja com este material.'));
    }, 'Ainda não há preços para mostrar.');
  }

  async function abrir(ecra, id) {
    const meu = ++pedido, hash = location.hash;
    marcarBarra(ecra === 'precos' ? 'precos' : 'lojas');
    const titulo = el('h1', { textContent: ecra === 'precos' ? 'Preços' : 'Lojas' });
    const corpo = el('div', {}, p('A carregar…'));
    app.replaceChildren(el('header', {}, el('img', { src: 'assets/logo.png', alt: 'Hykaya' }), titulo), corpo);
    try {
      const novos = await Dados.catalogo();
      if (meu !== pedido || hash !== location.hash) return; // já mudou de ecrã
      dados = novos;
      const l = ecra === 'loja' && dados.lojas.find(x => x.id === id);
      if (ecra === 'loja' && !l) { location.hash = 'lojas'; return; }
      if (l) titulo.textContent = l.nome;
      corpo.replaceChildren(...(ecra === 'precos' ? ecraPrecos() : l ? ecraLoja(l) : ecraLojas()).filter(Boolean));
    } catch (e) {
      if (meu === pedido) corpo.replaceChildren(p(erroDe(e), 'alerta'), botao('Tentar de novo', navegar));
    }
  }

  function botaoImportar(depoisDe) {
    const estado = p('');
    const ficheiro = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
    const b = botao('Importar cópia', () => ficheiro.click());
    ficheiro.onchange = async () => {
      const f = ficheiro.files[0];
      if (!f) return;
      b.disabled = true; estado.textContent = 'A importar… não feches a página.';
      try {
        const r = await Dados.importar(JSON.parse(await f.text()));
        estado.textContent = `Importado. Na base: ${r.lojas} lojas, ${r.materiais} materiais e ${r.precos} preços.`
          + (r.ignorados.length ? ` Ignorados: ${r.ignorados.join(', ')}.` : '');
      } catch (e) {
        estado.textContent = e instanceof SyntaxError ? 'O ficheiro não é um JSON válido.' : erroDe(e) + ' Podes importar de novo: não duplica.';
      }
      b.disabled = false; ficheiro.value = '';
    };
    depoisDe.after(el('div', {}, b, ficheiro, estado));
  }

  return { abrir, botaoImportar, el, botao, p, formulario, erroDe };
})();
