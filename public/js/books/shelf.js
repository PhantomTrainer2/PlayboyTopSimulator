// Estante de livros (V5, pedido 68): lombadas dos livros que estão de verdade na estante (inventário do móvel),
// pegar, folhear, comprar, alugar (devolução no calendário), devolver e guardar. O mestre põe livros da coleção,
// cria um livro com páginas digitalizadas (PNG) direto na estante e define preço de venda / aluguel.
import { h, clear, openWindow, closeWindow, isWindowOpen, modal } from '../ui/dom.js';
import { isBookItem, looksLikeBook, bookName } from './model.js';
import { currencyFor, formatValue, parseValue, unitValue } from '../items/values.js';
import { uploadAsset } from './editor.js';
import { coverThumb } from './editor.js';

const pickFiles = (accept, multiple) => new Promise(res => {
  const inp = h('input', { type: 'file', accept, multiple, style: { display: 'none' } });
  inp.onchange = () => { res([...inp.files]); inp.remove(); };
  document.body.append(inp);
  inp.click();
});

export function openShelf(app, shelfId) {
  const st = app.store, inv = app.inventory, books = app.books;
  const wid = 'shelf-' + shelfId;
  if (isWindowOpen(wid)) closeWindow(wid);
  const body = h('div.bk-shelf');
  let sel = null;
  const cur = () => currencyFor(st.state.settings || {});
  const money = v => formatValue(v, cur());
  const toastErr = e => app.toast(e?.message || String(e), 'error');
  const w = openWindow(wid, { title: '📚 Estante', content: body, width: 560, height: 600, className: 'bk-win', onClose: () => { off1(); off2(); clearInterval(iv); } });

  const myTok = () => inv.actingToken(shelfId);
  const render = () => {
    const e = st.entity(shelfId);
    clear(body);
    if (!e) { body.append(h('div.empty', 'A estante não está nesta cena.')); return; }
    w.titleEl.textContent = `📚 ${e.inventory?.name || e.name || 'Estante'}`;
    const items = (e.inventory?.items || []).filter(Boolean);
    const acc = inv.accessInfo(shelfId);
    const tok = myTok();
    body.append(h('div.bk-row',
      h('span.hint', acc.ok ? `${items.length} livro(s)${tok ? ` · você: ${tok.name || 'personagem'}` : ''}` : `${acc.reason || 'Longe'} — dá para ver as lombadas, mas não pegar.`)));
    // lombadas
    const rack = h('div.bk-rack');
    if (!items.length) rack.append(h('div.empty', st.isGM ? 'Estante vazia — use “➕ Pôr livro” abaixo.' : 'Nenhum livro aqui.'));
    for (const it of items) {
      const meta = isBookItem(it) ? books.meta.get(it.data.bookId) : null;
      const color = meta?.coverColor || it.data?.color || '#6b4a2e';
      const tag = it.data?.sale > 0 ? '💰' : it.data?.rent ? '📅' : '';
      const spine = h('button.bk-spine' + (sel === it.id ? '.on' : ''), { title: [it.name, it.data?.sale > 0 ? 'à venda ' + money(it.data.sale) : '', it.data?.rent ? 'aluga ' + money(it.data.rent.price) : ''].filter(Boolean).join(' — '), style: { background: `linear-gradient(90deg, ${color}, ${color}cc 60%, ${color})`, height: `${88 + (it.name.length % 4) * 8}px` }, onclick: () => { sel = it.id; render(); } },
        h('span', it.name), tag ? h('i', tag) : null);
      rack.append(spine);
    }
    body.append(rack);
    // detalhe do selecionado
    const it = items.find(x => x.id === sel);
    if (it) body.append(detail(e, it, acc, tok));
    // meus alugados desta estante + guardar
    const mine = tok ? (tok.inventory?.items || []).filter(x => isBookItem(x) || looksLikeBook(x)) : [];
    const rented = mine.filter(x => x.data?.rental?.shelfId === shelfId);
    if (rented.length) {
      body.append(h('div.form-section', '📅 Seus aluguéis desta estante'));
      for (const r of rented) {
        const due = r.data.rental.due;
        const late = app.calendar ? app.calendar.today - due : 0;
        body.append(h('div.bk-line', h('span', `${r.icon || '📕'} ${r.name}`), h('span.hint', app.calendar ? `devolver até ${app.calendar.format(due, { weekday: false })}${late > 0 ? ` — ${late} dia(s) de atraso` : ''}` : ''),
          h('button.mini.primary', { disabled: !acc.ok, onclick: () => books.giveBack(shelfId, r.id, tok.id).then(x => app.toast(`↩️ Devolvido${x.late ? ` (${x.late} dia(s) de atraso${x.fee ? ', multa ' + money(x.fee) : x.owe ? ', ficou devendo ' + money(x.owe) : ''})` : ''}.`, 'ok')).catch(toastErr) }, '↩️ Devolver')));
      }
    }
    const stowable = mine.filter(x => !x.data?.rental);
    if (tok && stowable.length && acc.ok) {
      const s = h('select', stowable.map(x => h('option', { value: x.id }, `${x.icon || '📕'} ${x.name}`)));
      body.append(h('div.form-section', '📥 Guardar um livro seu aqui'), h('div.bk-row', s, h('button.mini', { onclick: () => inv.move(tok.id, shelfId, s.value, 1, { as: tok.id }).catch(toastErr) }, 'Guardar')));
    }
    if (st.isGM) body.append(gmTools(e));
  };

  function detail(e, it, acc, tok) {
    const meta = isBookItem(it) ? books.meta.get(it.data.bookId) : null;
    const box = h('div.bk-detail');
    const sale = it.data?.sale > 0 ? it.data.sale : 0, rent = it.data?.rent || null;
    box.append(h('div.bk-dhead', meta ? coverThumb(meta, 64) : h('span.bk-dicon', it.icon || '📕'),
      h('div', h('b', it.name), meta?.author ? h('div.hint', `por ${meta.author}`) : null, meta ? h('div.hint', `${meta.pages} página(s)`) : null,
        sale ? h('div', `💰 À venda: ${money(sale)}`) : null,
        rent ? h('div', `📅 Aluguel: ${money(rent.price)} por ${rent.days} dia(s)${rent.late ? ` · multa ${money(rent.late)}/dia de atraso` : ''}`) : null,
        !sale && !rent ? h('div.hint', 'Livre: pode pegar e ler.') : it.data?.preview ? h('div.hint', 'Dá para folhear aqui antes de levar.') : null)));
    const acts = h('div.inv-actions');
    const canPeek = st.isGM || (!sale && !rent) || it.data?.preview;
    if (canPeek && acc.ok) acts.append(h('button.mini', { onclick: () => books.readItem(it) }, '📖 Folhear'));
    if (tok && acc.ok) {
      if (!sale && !rent) acts.append(h('button.mini.primary', { onclick: () => inv.move(shelfId, tok.id, it.id, 1, { as: tok.id }).then(() => { sel = null; app.toast(`🎒 ${it.name} na mochila.`, 'ok'); }).catch(toastErr) }, '🎒 Pegar'));
      if (sale) acts.append(h('button.mini.primary', { onclick: () => books.buy(shelfId, it.id, tok.id).then(r => { sel = null; app.toast(`💰 Comprado por ${r.text}.`, 'ok'); }).catch(toastErr) }, `💰 Comprar (${money(sale)})`));
      if (rent) acts.append(h('button.mini.primary', { onclick: () => books.rent(shelfId, it.id, tok.id).then(r => { sel = null; app.toast(`📅 Alugado por ${r.text} — devolver até ${r.dueText}.`, 'ok', 6000); }).catch(toastErr) }, `📅 Alugar (${money(rent.price)} · ${rent.days} d)`));
    } else if (!tok && !st.isGM) acts.append(h('span.hint', 'Você precisa de um personagem perto da estante.'));
    if (st.isGM) {
      acts.append(h('button.mini', { onclick: () => offerDialog(e, it) }, '💲 Preço / aluguel…'));
      acts.append(h('button.mini.danger', { onclick: () => inv.remove(shelfId, it.id, 1).then(() => { sel = null; }).catch(toastErr) }, '🗑 Tirar'));
    }
    box.append(acts);
    return box;
  }

  async function offerDialog(e, it) {
    const sale = h('input', { type: 'text', value: it.data?.sale ? money(it.data.sale) : '', placeholder: 'vazio = não vende', style: { width: '120px' } });
    const rp = h('input', { type: 'text', value: it.data?.rent ? money(it.data.rent.price) : '', placeholder: 'vazio = não aluga', style: { width: '120px' } });
    const rd = h('input', { type: 'number', min: 1, max: 365, value: it.data?.rent?.days || 7, style: { width: '60px' } });
    const rl = h('input', { type: 'text', value: it.data?.rent?.late ? money(it.data.rent.late) : '', placeholder: 'sem multa', style: { width: '120px' } });
    const pv = h('input', { type: 'checkbox', checked: !!it.data?.preview });
    const sug = unitValue({ name: 'Livro', kind: 'generic' }, cur());
    for (const el of [sale, rp, rd, rl]) el.addEventListener('keydown', ev => ev.stopPropagation());
    const ok = await modal({
      title: `💲 ${it.name}`, width: 440,
      content: h('div.form',
        h('label.form-row', h('span.form-label', 'Venda'), sale),
        h('label.form-row', h('span.form-label', 'Aluguel'), rp, h('span', ' por '), rd, h('span', ' dias')),
        h('label.form-row', h('span.form-label', 'Multa por dia'), rl),
        h('label.check-row', pv, 'Dá para folhear na estante antes de comprar/alugar'),
        h('p.hint', `Valores na moeda da mesa (ex.: “25 po”, “R$ 60”). Referência de um livro: ${money(sug)}.`)),
      buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar', primary: true, value: true }],
    });
    if (!ok) return;
    const s = parseValue(sale.value, cur()), r = parseValue(rp.value, cur()), l = parseValue(rl.value, cur());
    books.shelfOffer(shelfId, it.id, { sale: s || null, rent: r != null && rp.value.trim() ? { price: r, days: Number(rd.value) || 7, late: l || 0 } : null, preview: pv.checked }).catch(toastErr);
  }

  function gmTools(e) {
    const box = h('details.inv-gm', { open: !(e.inventory?.items || []).length });
    box.append(h('summary', '🎲 Mestre: pôr livros nesta estante'));
    const list = books.list().sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    const s = h('select', list.map(b => h('option', { value: b.id }, `${b.kind === 'book' ? '📕' : '📜'} ${b.name}`)));
    const q = h('input', { type: 'number', min: 1, max: 20, value: 1, style: { width: '55px' } });
    const mode = h('select', h('option', { value: 'free' }, 'livre (pega e lê)'), h('option', { value: 'sale' }, 'à venda'), h('option', { value: 'rent' }, 'para alugar'), h('option', { value: 'both' }, 'venda e aluguel'));
    const price = h('input', { type: 'text', placeholder: 'preço (ex.: 25 po)', style: { width: '120px' } });
    price.addEventListener('keydown', ev => ev.stopPropagation());
    const opts = () => {
      const v = parseValue(price.value, cur()) || unitValue({ name: 'Livro', kind: 'generic' }, cur());
      const m = mode.value;
      return { sale: m === 'sale' || m === 'both' ? v : null, rent: m === 'rent' || m === 'both' ? { price: Math.max(1, Math.round(v * 0.1 * 100) / 100), days: 7, late: Math.max(1, Math.round(v * 0.02 * 100) / 100) } : null };
    };
    box.append(
      list.length ? h('div.bk-row', s, h('span', '×'), q, mode, price, h('button.mini.primary', { onclick: () => books.shelfStock(shelfId, s.value, { qty: Number(q.value) || 1, ...opts() }).catch(toastErr) }, '➕ Pôr livro')) : h('div.hint', 'Crie livros na aba 📚 Livros (ou importe páginas abaixo).'),
      h('div.bk-row', h('button.mini', { title: 'Escolha as imagens das páginas (em ordem de nome): vira um livro novo nesta estante', onclick: () => scansBook() }, '📷 Novo livro com páginas PNG…'),
        h('button.mini', { onclick: async () => { const v = await (await import('../ui/dom.js')).prompt('Nome da estante', e.inventory?.name || e.name || 'Estante'); if (v != null) inv.config(shelfId, { name: v }).catch(toastErr); } }, '✏️ Nome')),
      h('p.hint', 'Preço vazio usa a referência de um livro. Aluguel: 10% do preço por 7 dias, multa de 2%/dia (ajuste em 💲 em cada livro). A devolução vai para o calendário de quem alugou.'));
    return box;
  }

  async function scansBook() {
    const files = (await pickFiles('image/png,image/jpeg,image/webp', true)).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
    if (!files.length) return;
    const title = await (await import('../ui/dom.js')).prompt('Título do livro', files[0].name.replace(/[-_ ]*\d*\.[a-z]+$/i, '') || 'Livro');
    if (title == null) return;
    try {
      const pages = [];
      for (const [i, f] of files.entries()) { app.toast(`Enviando página ${i + 1}/${files.length}…`, 'info', 1200); pages.push({ text: '', img: (await uploadAsset(app, f)).url }); }
      const r = await books.save({ style: 'book', title: title || 'Livro', pages });
      await books.shelfStock(shelfId, r.id, { qty: 1 });
      app.toast(`📚 “${title}” (${pages.length} páginas) está na estante.`, 'ok');
    } catch (e) { toastErr(e); }
  }

  const off1 = st.on('entity.updated', (sid, e) => { if (sid === st.viewSceneId && (e.id === shelfId || (e.kind === 'token' && st.ownsEntity(e)))) schedule(); });
  const off2 = books.on('changed', () => schedule());
  let pend = false;
  const schedule = () => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; if (isWindowOpen(wid)) render(); }); };
  let lastAcc = null;
  const iv = setInterval(() => { const a = inv.accessInfo(shelfId).ok; if (a !== lastAcc) { lastAcc = a; schedule(); } }, 700);
  render();
  return w;
}
export { bookName };
