// Aba "📚 Livros" (V5, pedidos 68/90). Mestre: a coleção (criar livros e notas, editar, entregar, pôr no mapa,
// estantes da cena, aluguéis). Jogador: os livros e notas que tem (com os nomes que o mestre deu), os aluguéis
// com data de devolução e o catálogo que o mestre deixou à vista.
import { h, clear } from '../ui/dom.js';
import { STYLES, isBookItem, looksLikeBook, isShelf, styleOf } from './model.js';
import { openEditor, giveDialog, coverThumb, viewCenterPoint } from './editor.js';
import { openShelf } from './shelf.js';

export function renderBooksPanel(app, el) {
  const st = app.store, books = app.books;
  const search = h('input', { type: 'search', placeholder: '🔎 Procurar…' });
  search.addEventListener('keydown', ev => ev.stopPropagation());
  const list = h('div.bk-list');
  const gm = st.isGM;
  const toastErr = e => app.toast(e?.message || String(e), 'error');
  if (gm) {
    const noteSel = h('select', { title: 'Nova nota', onchange: ev => { if (ev.target.value) openEditor(app, null, { style: ev.target.value }); ev.target.value = ''; } },
      h('option', { value: '' }, '➕ Nova nota…'), STYLES.filter(s => s.kind === 'note').map(s => h('option', { value: s.id }, `${s.icon} ${s.label}`)));
    el.append(h('div.panel-toolbar', h('button.primary', { onclick: () => openEditor(app, null, { style: 'book' }) }, '➕ Livro'), noteSel, search));
  } else el.append(h('div.panel-toolbar', search));
  el.append(list);

  const draw = () => {
    clear(list);
    const q = search.value.trim().toLowerCase();
    const okq = s => !q || String(s || '').toLowerCase().includes(q);
    if (gm) drawGM(okq); else drawPlayer(okq);
  };

  function row(meta, extra = []) {
    return h('div.bk-item', coverThumb(meta, 34),
      h('div.bk-main', h('b', meta.name || meta.title), h('small', [meta.kind === 'book' ? `${meta.pages} pág.` : styleOf(meta.style).label, meta.author ? `por ${meta.author}` : '', gm && meta.label ? `(título: ${meta.title})` : ''].filter(Boolean).join(' · '))),
      h('div.bk-acts', ...extra));
  }

  function drawGM(okq) {
    const all = books.list().filter(b => okq(b.name) || okq(b.title) || okq(b.author)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    list.append(h('div.form-section', `📚 Coleção (${all.length})`));
    if (!all.length) list.append(h('div.empty', 'Nenhum livro ou nota ainda. Crie com ➕ acima.'));
    for (const b of all) {
      list.append(row(b, [
        b.catalog ? h('span', { title: 'No catálogo dos jogadores' }, '📖') : null,
        b.public ? h('span', { title: 'Qualquer um lê' }, '👁') : null,
        h('button.mini', { title: 'Ler / folhear', onclick: () => books.read(b.id) }, '📖'),
        h('button.mini', { title: 'Editar', onclick: async () => { try { openEditor(app, await books.get(b.id, { fresh: true })); } catch (e) { toastErr(e); } } }, '✏️'),
        h('button.mini', { title: 'Entregar a um token', onclick: () => giveDialog(app, b.id) }, '🎒'),
        h('button.mini', { title: 'Deixar no mapa (centro da tela)', onclick: () => books.spawn(b.id, viewCenterPoint(app)).then(() => app.toast('⬇️ No mapa.', 'ok')).catch(toastErr) }, '⬇️'),
      ]));
    }
    // estantes desta cena
    const shelves = Object.values(st.scene?.entities || {}).filter(isShelf);
    list.append(h('div.form-section', `🗄️ Estantes nesta cena (${shelves.length})`));
    if (!shelves.length) list.append(h('div.hint', 'Estantes geradas (casas, bibliotecas, lojas) aparecem aqui. Qualquer objeto vira estante pelo menu do botão direito.'));
    for (const e of shelves.slice(0, 40)) {
      const n = (e.inventory?.items || []).length;
      list.append(h('div.bk-line', h('span', `📚 ${e.inventory?.name || e.name || 'Estante'}`), h('span.hint', `${n} livro(s)`),
        h('button.mini', { onclick: () => { app.cameras?.focusOn?.(e.position); openShelf(app, e.id); } }, 'Abrir')));
    }
    // aluguéis (todos os tokens da cena)
    const rentals = [];
    for (const t of Object.values(st.scene?.entities || {})) for (const it of t.inventory?.items || []) if (it?.data?.rental) rentals.push({ t, it });
    list.append(h('div.form-section', `📅 Livros alugados (${rentals.length})`));
    for (const { t, it } of rentals) list.append(rentLine(t, it));
  }

  function rentLine(t, it) {
    const due = it.data.rental.due;
    const cal = app.calendar;
    const late = cal ? cal.today - due : 0;
    return h('div.bk-line' + (late > 0 ? '.late' : ''), h('span', `${it.icon || '📕'} ${it.name}`), h('span.hint', `${t.name || '?'} · até ${cal ? cal.format(due, { weekday: false }) : due}${late > 0 ? ` · ⚠️ ${late} dia(s) de atraso` : ''}`));
  }

  function drawPlayer(okq) {
    const mine = books.mine().filter(x => okq(x.item.name));
    list.append(h('div.form-section', `🎒 Comigo (${mine.length})`));
    if (!mine.length) list.append(h('div.empty', 'Você não tem livros nem notas. Pegue nas estantes ou receba do mestre.'));
    for (const { token, item } of mine) {
      const meta = isBookItem(item) ? books.meta.get(item.data.bookId) : null;
      const m = meta || { id: item.id, kind: looksLikeBook(item) && !/livro|grim|di[aá]rio|caderno/i.test(item.name) ? 'note' : 'book', style: 'book', name: item.name, pages: '?', coverColor: '#5a3a22' };
      list.append(row({ ...m, name: item.name }, [
        item.data?.rental ? h('span', { title: 'Alugado' }, '📅') : null,
        h('span.hint', token.name || ''),
        h('button.mini.primary', { onclick: () => books.readItem(item) }, '📖 Ler'),
      ]));
    }
    const rented = mine.filter(x => x.item.data?.rental);
    if (rented.length) { list.append(h('div.form-section', '📅 Aluguéis')); for (const { token, item } of rented) list.append(rentLine(token, item)); }
    const cat = books.list().filter(b => b.catalog && okq(b.name));
    if (cat.length) {
      list.append(h('div.form-section', `📖 Catálogo (${cat.length})`));
      for (const b of cat) list.append(row(b, [b.public || b.held ? h('button.mini', { onclick: () => books.read(b.id) }, '📖 Ler') : h('span.hint', b.held ? '' : 'nas estantes')]));
    }
  }

  search.addEventListener('input', draw);
  books.on('changed', draw);
  st.on('entity.updated', (sid, e, ch) => { if (el.isConnected && ch && Object.keys(ch).some(k => k.startsWith('inventory')) && (gm || st.ownsEntity(e) || isShelf(e))) schedule(); });
  app.calendar?.on?.('changed', () => { if (el.isConnected) schedule(); });
  let pend = false;
  const schedule = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; draw(); }); };
  draw();
}
