// Editor de livros e notas do mestre (V5, pedido 90): tipo de papel, capa e contracapa (PNG), nº de páginas,
// texto de cada página, páginas digitalizadas, prévia 2D da página e prévia 3D (livro que folheia / nota).
import * as THREE from 'three';
import { h, clear, openWindow, closeWindow, modal, confirm } from '../ui/dom.js';
import { STYLES, styleOf, PAPERS, MAX_PAGES, MAX_TEXT, normBook, styleDefaults, bookName } from './model.js';
import { drawPage, pageSize, loadImage, drawCover } from './paper.js';
import { openReader } from './reader.js';
import { SIGN_FONTS } from '../engine/signFonts.js';

const FONT_OPTS = SIGN_FONTS.filter(f => ['serif', 'hand', 'medieval', 'mono', 'sans', 'condensed'].includes(f.id));

/** Envia um arquivo para a mesa (pasta "Livros" da Biblioteca). */
export async function uploadAsset(app, file, folder = 'Livros') {
  const res = await fetch(`/api/rooms/${app.store.state.id}/assets?name=${encodeURIComponent(file.name)}&folder=${encodeURIComponent(folder)}`, { method: 'POST', headers: { 'x-session': app.session }, body: file });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || res.statusText);
  return j;
}
const pickFiles = (accept = 'image/*', multiple = false) => new Promise(res => {
  const inp = h('input', { type: 'file', accept, multiple, style: { display: 'none' } });
  inp.onchange = () => { res([...inp.files]); inp.remove(); };
  document.body.append(inp);
  inp.click();
});
const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true });

/** Ponto do chão no centro da tela (onde o mestre está olhando). */
export function viewCenterPoint(app) {
  try {
    const g = app.scenes.groundPoint(new THREE.Vector2(0, 0));
    if (g?.point) return g.point.toArray().map(n => Math.round(n * 1000) / 1000);
  } catch { }
  const t = app.interaction?.selectedEntities?.()[0];
  return t ? [t.position[0] + 0.8, t.position[1], t.position[2]] : [0, 0, 0];
}

/** Abre o editor (book = dados completos ou null para novo; style para novo). */
export function openEditor(app, book = null, { style = 'book' } = {}) {
  const books = app.books;
  const isNew = !book?.id;
  let d = book ? JSON.parse(JSON.stringify(book)) : { style, ...styleDefaults(style), title: '', pages: style === 'book' ? Array.from({ length: 6 }, () => ({ text: '' })) : [{ text: '' }] };
  let cur = 0;
  const wid = 'book-edit-' + (book?.id || 'new' + Date.now());
  const body = h('div.bk-edit');
  const w = openWindow(wid, { title: isNew ? '📚 Novo livro / nota' : `✏️ ${bookName(book)}`, content: body, width: 760, height: 680, className: 'bk-win' });
  const status = h('span.hint');
  const preview = h('canvas.bk-prev');
  const fitWarn = h('div.bk-warn');
  const set = (k, v) => { d[k] = v; drawPreview(); };

  const field = (label, input, hint) => h('label.form-row', h('span.form-label', label), input, hint ? h('span.hint', hint) : null);
  const stop = el => { el.addEventListener('keydown', ev => ev.stopPropagation()); return el; };

  function imgPicker(label, key) {
    const thumb = h('div.bk-thumb');
    const show = () => { clear(thumb); if (d[key]) thumb.append(h('img', { src: d[key], alt: '' })); else thumb.append(h('span.hint', '— gerada —')); };
    show();
    return field(label, h('div.bk-row', thumb,
      h('button.mini', { onclick: async () => { const [f] = await pickFiles('image/png,image/jpeg,image/webp'); if (!f) return; try { status.textContent = 'Enviando…'; const a = await uploadAsset(app, f); d[key] = a.url; show(); drawPreview(); status.textContent = ''; } catch (e) { status.textContent = ''; app.toast(e.message, 'error'); } } }, '📁 Importar PNG'),
      h('button.mini', { onclick: async () => { const u = await app.pickAsset?.('image'); if (u && /^\/assets\//.test(u)) { d[key] = u; show(); drawPreview(); } else if (u) app.toast('Use uma imagem enviada para a mesa (Biblioteca).', 'info'); } }, '🗂️ Biblioteca'),
      h('button.mini', { title: 'Tirar a imagem (capa gerada)', onclick: () => { d[key] = null; show(); drawPreview(); } }, '✖')));
  }

  const render = () => {
    clear(body);
    const s = styleOf(d.style);
    const book = s.kind === 'book';
    const title = stop(h('input', { type: 'text', value: d.title || '', maxlength: 120, placeholder: book ? 'Título do livro' : 'Título (aparece no inventário)', oninput: ev => set('title', ev.target.value) }));
    const styleSel = h('select', { onchange: ev => {
      const ns = ev.target.value;
      const wasBook = styleOf(d.style).kind === 'book';
      d = { ...d, style: ns, ...styleDefaults(ns), title: d.title, author: d.author, label: d.label, cover: d.cover, back: d.back, catalog: d.catalog, public: d.public };
      if ((styleOf(ns).kind === 'book') !== wasBook) d.pages = styleOf(ns).kind === 'book' ? (d.pages.length >= 2 ? d.pages : [...d.pages, ...Array.from({ length: 5 }, () => ({ text: '' }))]) : d.pages.slice(0, 2);
      cur = 0; render();
    } }, STYLES.map(x => h('option', { value: x.id, selected: x.id === d.style }, `${x.icon} ${x.label}`)));
    const left = h('div.bk-col',
      field('Tipo', styleSel),
      field('Título', title),
      book ? field('Autor', stop(h('input', { type: 'text', value: d.author || '', maxlength: 80, oninput: ev => set('author', ev.target.value) }))) : null,
      field('Nome no inventário', stop(h('input', { type: 'text', value: d.label || '', maxlength: 80, placeholder: '= título', oninput: ev => { d.label = ev.target.value; } })), 'o que os jogadores veem na mochila e na aba 📚 (ex.: “Livro de capa preta”)'),
      field('Papel', h('select', { onchange: ev => set('paper', ev.target.value) }, PAPERS.map(([v, l]) => h('option', { value: v, selected: v === d.paper }, l)))),
      field('Letra', h('select', { onchange: ev => set('font', ev.target.value) }, FONT_OPTS.map(f => h('option', { value: f.id, selected: f.id === d.font }, f.label)))),
      field('Tinta', h('input', { type: 'color', value: d.ink || '#2a1d12', oninput: ev => set('ink', ev.target.value) })),
      field('Tamanho da letra', h('input', { type: 'range', min: 0.6, max: 2, step: 0.05, value: d.size || 1, oninput: ev => set('size', Number(ev.target.value)) })),
      d.style === 'letter-medieval' ? field('Lacre', h('input', { type: 'color', value: d.seal || '#9a1b1b', oninput: ev => set('seal', ev.target.value) })) : null,
      book ? field('Cor da capa', h('input', { type: 'color', value: d.coverColor || '#6b1d24', oninput: ev => set('coverColor', ev.target.value) })) : null,
      book ? imgPicker('Capa', 'cover') : null,
      book ? imgPicker('Contracapa', 'back') : null,
      field('Peso (kg)', h('input', { type: 'number', min: 0, max: 50, step: 0.01, value: d.weight ?? (book ? 1 : 0.01), style: { width: '80px' }, onchange: ev => { d.weight = Number(ev.target.value); } })),
      h('label.check-row', h('input', { type: 'checkbox', checked: !!d.catalog, onchange: ev => { d.catalog = ev.target.checked; } }), 'Aparece no catálogo da aba 📚 Livros (todos veem o nome)'),
      h('label.check-row', h('input', { type: 'checkbox', checked: !!d.public, onchange: ev => { d.public = ev.target.checked; } }), 'Qualquer um lê, mesmo sem ter o item'),
    );
    // páginas
    const right = h('div.bk-col');
    if (book) {
      const count = h('input', { type: 'number', min: 1, max: MAX_PAGES, value: d.pages.length, style: { width: '70px' }, onchange: ev => {
        const n = Math.max(1, Math.min(MAX_PAGES, Math.round(Number(ev.target.value) || 1)));
        if (n < d.pages.length && d.pages.slice(n).some(p => p.text?.trim() || p.img) && !window.confirm(`Apagar as páginas ${n + 1}–${d.pages.length}?`)) { ev.target.value = d.pages.length; return; }
        d.pages = n > d.pages.length ? [...d.pages, ...Array.from({ length: n - d.pages.length }, () => ({ text: '' }))] : d.pages.slice(0, n);
        cur = Math.min(cur, n - 1); render();
      } });
      right.append(h('div.bk-row', h('b', 'Páginas: '), count,
        h('button.mini', { title: 'Importar várias imagens (páginas digitalizadas, em ordem de nome) a partir desta página', onclick: () => importScans() }, '📷 Importar páginas (PNG)')));
    }
    const nav = h('div.bk-row',
      h('button.mini', { disabled: cur <= 0, onclick: () => { cur--; render(); } }, '◀'),
      h('b', book ? `Página ${cur + 1} de ${d.pages.length}` : (cur === 0 ? 'Frente' : 'Verso')),
      h('button.mini', { disabled: book ? cur >= d.pages.length - 1 : cur >= 1, onclick: () => { if (!book && d.pages.length < 2) d.pages.push({ text: '' }); cur++; render(); } }, '▶'),
      book ? h('button.mini', { title: 'Inserir página depois desta', disabled: d.pages.length >= MAX_PAGES, onclick: () => { d.pages.splice(cur + 1, 0, { text: '' }); cur++; render(); } }, '＋') : null,
      book && d.pages.length > 1 ? h('button.mini', { title: 'Apagar esta página', onclick: () => { d.pages.splice(cur, 1); cur = Math.min(cur, d.pages.length - 1); render(); } }, '🗑') : null);
    const page = d.pages[cur] || (d.pages[cur] = { text: '' });
    const ta = stop(h('textarea.bk-text', { maxlength: MAX_TEXT, rows: 12, placeholder: 'Texto da página. "# " no começo da linha = título; "## " = subtítulo; "---" = linha.', oninput: ev => { page.text = ev.target.value; drawPreview(); } }));
    ta.value = page.text || '';
    const imgRow = h('div.bk-row', h('span.hint', page.img ? '🖼️ imagem nesta página' : 'sem imagem'),
      h('button.mini', { onclick: async () => { const [f] = await pickFiles('image/png,image/jpeg,image/webp'); if (!f) return; try { status.textContent = 'Enviando…'; page.img = (await uploadAsset(app, f)).url; status.textContent = ''; render(); } catch (e) { status.textContent = ''; app.toast(e.message, 'error'); } } }, '📷 Imagem da página'),
      page.img ? h('button.mini', { onclick: () => { delete page.img; render(); } }, '✖ Tirar imagem') : null);
    right.append(nav, ta, imgRow, fitWarn, h('div.bk-prevwrap', preview));
    body.append(h('div.bk-cols', left, right),
      h('div.form-actions', status,
        h('button', { title: 'Ver em 3D como os jogadores (sem salvar)', onclick: () => openReader(app, books.stage, { ...normBook(d), id: d.id || 'preview' }, { subtitle: 'Prévia (só você)' }) }, '👁 Prévia 3D'),
        !isNew ? h('button', { onclick: () => giveDialog(app, d.id) }, '🎒 Entregar…') : null,
        !isNew ? h('button', { title: 'Deixa no chão, no centro da sua tela', onclick: () => books.spawn(d.id, viewCenterPoint(app)).then(() => app.toast('⬇️ Deixado no mapa.', 'ok')).catch(e => app.toast(e.message, 'error')) }, '⬇️ Pôr no mapa') : null,
        !isNew ? h('button.danger', { onclick: async () => { if (await confirm('Apagar?', `“${bookName(d)}” some da coleção; os itens que já estão com alguém ficam ilegíveis.`)) { await books.remove(d.id).catch(e => app.toast(e.message, 'error')); closeWindow(wid); } } }, '🗑') : null,
        h('button.primary', { onclick: () => save() }, '💾 Salvar')));
    drawPreview();
  };

  async function importScans() {
    const files = (await pickFiles('image/png,image/jpeg,image/webp', true)).sort(byName);
    if (!files.length) return;
    try {
      let i = cur;
      for (const [k, f] of files.entries()) {
        status.textContent = `Enviando ${k + 1}/${files.length}…`;
        const a = await uploadAsset(app, f);
        if (i >= d.pages.length) { if (d.pages.length >= MAX_PAGES) break; d.pages.push({ text: '' }); }
        d.pages[i] = { ...(d.pages[i] || {}), img: a.url };
        i++;
      }
      status.textContent = `✔ ${files.length} página(s) importada(s)`;
      render();
    } catch (e) { status.textContent = ''; app.toast(e.message, 'error'); }
  }

  let drawToken = 0;
  async function drawPreview() {
    const s = styleOf(d.style);
    const { w: pw, h: ph } = pageSize(d.style, 360);
    preview.width = pw; preview.height = ph;
    const page = d.pages[cur] || { text: '' };
    const tok = ++drawToken;
    const img = page.img ? await loadImage(page.img) : null;
    if (tok !== drawToken) return;
    const fits = drawPage(preview, { ...d, id: d.id || 'novo' }, page, { index: cur, side: s.kind === 'book' ? (cur % 2 ? -1 : 1) : 0, total: s.kind === 'book' ? d.pages.length : 0, img });
    fitWarn.textContent = fits ? '' : '⚠️ O texto passou do tamanho da página — o resto não aparece. Continue na próxima página (ou diminua a letra).';
  }

  async function save() {
    status.textContent = 'Salvando…';
    try {
      const r = await books.save({ ...d, id: d.id });
      d.id = r.id;
      status.textContent = '✔ Salvo';
      if (isNew) { w.titleEl.textContent = `✏️ ${bookName(d)}`; render(); }
      setTimeout(() => { if (status.isConnected) status.textContent = ''; }, 1500);
    } catch (e) { status.textContent = ''; app.toast(e.message, 'error'); }
  }
  render();
  return w;
}

/** Entregar a um token da cena (selecionado primeiro). */
export async function giveDialog(app, bookId) {
  const st = app.store;
  const sel = app.interaction.selectedEntities().filter(e => e.kind === 'token');
  const toks = [...sel, ...Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token' && !sel.includes(e))];
  if (!toks.length) return app.toast('Nenhum token nesta cena.', 'info');
  const owner = t => { const ids = [...(t.ownerIds || []), ...(st.actor(t.actorId)?.ownerIds || [])]; const u = ids.map(id => st.state.users[id]).find(u => u && u.role !== 'gm'); return u ? ` (${u.name})` : ''; };
  const s = h('select', toks.map(t => h('option', { value: t.id }, `${t.name || 'Token'}${owner(t)}`)));
  const q = h('input', { type: 'number', min: 1, max: 20, value: 1, style: { width: '60px' } });
  const ok = await modal({ title: '🎒 Entregar a…', content: h('div.form', h('label.form-row', h('span.form-label', 'Token'), s), h('label.form-row', h('span.form-label', 'Cópias'), q)), buttons: [{ label: 'Cancelar', value: false }, { label: 'Entregar', primary: true, value: true }] });
  if (!ok) return;
  try { await app.books.give(bookId, s.value, Number(q.value) || 1); app.toast('🎒 Entregue.', 'ok'); } catch (e) { app.toast(e.message, 'error'); }
}

/** Capa pequena (canvas) para listas. */
export function coverThumb(meta, w = 54) {
  const c = h('canvas.bk-cover');
  const { h: ph } = pageSize('book', w);
  c.width = w; c.height = ph;
  const fake = { id: meta.id, title: meta.name || meta.title, author: meta.author, coverColor: meta.coverColor, font: 'serif' };
  if (meta.kind === 'note') {
    const s = styleOf(meta.style);
    c.height = Math.round(w * s.h / s.w);
    drawPage(c, { ...fake, style: meta.style, paper: meta.style === 'scroll' || meta.style === 'letter-medieval' ? 'aged' : 'white' }, { text: '' }, {});
    return c;
  }
  drawCover(c, fake, 'front', null);
  if (meta.cover) loadImage(meta.cover).then(img => { if (img) drawCover(c, fake, 'front', img); });
  return c;
}
