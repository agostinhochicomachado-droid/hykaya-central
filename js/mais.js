'use strict';
// Menu Mais, Cópia e Actividade. Sem innerHTML.
const Mais = (() => {
  const { el, p, erroDe, botaoImportar } = Catalogo;
  const CHAVE = 'hykaya_ultima_copia';
  const ligacao = (texto, href) => el('a', { href }, el('span', { textContent: texto }), el('span', { textContent: '›' }));

  function menu() {
    app.append(p(sessao.user.email),
      el('div', { className: 'opcoes' },
        papeis.admin && ligacao('Obras', '#obras') || '',
        ligacao('Actividade', '#actividade'),
        ligacao(papeis.admin ? 'Cópia: exportar e importar' : 'Exportar cópia', '#copia'),
        el('button', { type: 'button', id: 'sair', textContent: 'Sair', onclick: sair })),
      el('p', { className: 'erro alerta', role: 'alert' }));
  }

  async function copia(corpo) {
    const c = await Dados.catalogo();
    let ultima = '';
    try { ultima = localStorage.getItem(CHAVE) || ''; } catch (e) { /* sem armazenamento */ }
    const data = el('h2', { textContent: ultima || 'Ainda não fizeste nenhuma' }), aviso = p('', 'alerta');
    const exportar = el('button', { type: 'button', className: 'pilula', textContent: 'Exportar cópia' });
    exportar.onclick = async () => {
      exportar.disabled = true; aviso.textContent = '';
      try {
        const agora = new Date();
        const url = URL.createObjectURL(new Blob([JSON.stringify(await Dados.exportar())], { type: 'application/json' }));
        el('a', { href: url, download: `hykaya_${agora.toISOString().slice(0, 10)}.json` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        data.textContent = agora.toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });
        try { localStorage.setItem(CHAVE, data.textContent); } catch (e) { /* só não fica a data */ }
      } catch (e) { aviso.textContent = erroDe(e); }
      exportar.disabled = false;
    };
    const lugar = el('span');
    corpo.replaceChildren(
      el('div', { className: 'cartao cofre' }, p('Última cópia neste telemóvel'), data,
        p(`${c.lojas.length} ${c.lojas.length === 1 ? 'loja' : 'lojas'} · ${c.materiais.length} ${c.materiais.length === 1 ? 'material' : 'materiais'}`)),
      p('A cópia leva lojas, materiais e preços. Não tem palavra-passe: guarda-a em lugar seguro.'),
      exportar, aviso, lugar);
    if (papeis.admin) {
      botaoImportar(lugar);
      lugar.nextSibling.querySelector('button').className = 'pilula clara';
    }
  }

  async function actividade(corpo) {
    const linhas = await Dados.actividade();
    const limpo = t => t.replace(/ ?[0-9a-f]{8}-[0-9a-f-]{27}/gi, '').replace(/(\d+) centavos/, (_, c) => (c / 100).toFixed(2).replace('.', ',') + ' MT');
    corpo.replaceChildren(...(linhas.length ? linhas.map(a => el('div', { className: 'cartao' }, el('b', { textContent: limpo(a.o_que) }),
      p(`${a.quem} · ${new Date(a.quando).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' })}`)))
      : [el('p', { className: 'vazio', textContent: 'Ainda não há actividade.' })]));
  }

  async function abrir(ecra) {
    marcarBarra('mais');
    const corpo = el('div', {}, p('A carregar…'));
    app.replaceChildren(el('header', {}, el('img', { src: 'assets/logo.png', alt: 'Hykaya' }),
      el('h1', { textContent: ecra === 'copia' ? 'Cópia' : 'Actividade' })), corpo);
    try { await (ecra === 'copia' ? copia : actividade)(corpo); }
    catch (e) { corpo.replaceChildren(p(erroDe(e), 'alerta')); }
  }

  return { menu, abrir };
})();
