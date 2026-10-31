// V5 — pacote I: examinar objetos (89), notas e livros do mestre (90) e estantes de livros (68).
//   app.examine = { entity(e), item(it), close(), stage }   — palco 3D local (books/stage.js)
//   app.books   = BooksClient (books/client.js)               — coleção, ler, entregar, estantes, compra/aluguel
// Aba "📚 Livros" (todos; o mestre cria/edita), tipos de item 'book'/'note' (📖 Ler), "🔍 Examinar" no menu dos
// objetos e nos itens com forma 3D, estantes reconhecidas pelo tipo do objeto (geradores) ou marcadas pelo mestre.
import { Stage } from '../books/stage.js';
import { BooksClient } from '../books/client.js';
import { renderBooksPanel } from '../books/panel.js';
import { openShelf } from '../books/shelf.js';
import { openEditor } from '../books/editor.js';
import { examineEntity, examineItem, itemShape } from '../books/examine.js';
import { buildMapBook } from '../books/book3d.js';
import { ensureBooksStyle } from '../books/style.js';
import { isBookItem, looksLikeBook, isShelf, styleOf } from '../books/model.js';
import { registerPrimitive } from '../engine/primitives.js';
import { h } from '../ui/dom.js';

export function install(app) {
  ensureBooksStyle();
  const st = app.store;
  const toastErr = e => app.toast(e?.message || String(e), 'error');
  const stage = new Stage(app);
  const books = app.books = new BooksClient(app, stage);
  app.examine = {
    stage,
    entity: e => examineEntity(app, stage, e).catch(toastErr),
    item: it => examineItem(app, stage, it).catch(toastErr),
    close: () => stage.close(),
    get isOpen() { return stage.isOpen; },
  };
  st.on('load', () => books.load());
  if (st.state) books.load();

  // livro/papel largado no chão (o servidor troca o saquinho por esta forma — server/mods/books.js)
  registerPrimitive('vtt:book', { label: 'Livro / papel', category: 'Livros', icon: '📕', hidden: true, collider: 'none', build: p => buildMapBook(p) });

  // ---------------------------------------------------------------- aba
  app.extraPanels.push({ id: 'books', icon: '📚', label: 'Livros', player: true, render: el => renderBooksPanel(app, el) });

  // ---------------------------------------------------------------- inventário (instalado depois: mods em ordem alfabética)
  let inv = null;
  const hookInventory = () => {
    if (inv || !app.inventory) return;
    inv = app.inventory;
    for (const kind of ['book', 'note']) {
      inv.registerKind(kind, {
        label: kind === 'book' ? 'Livro' : 'Nota / carta', icon: kind === 'book' ? '📕' : '📜', stack: false,
        useLabel: () => '📖 Ler',
        use: async ctx => { await books.readItem(ctx.item); return { ok: true }; },
        details: ctx => {
          const it = ctx.item;
          const m = isBookItem(it) ? books.meta.get(it.data.bookId) : null;
          const lines = [];
          if (m?.kind === 'book') lines.push(`${m.pages} página(s)${m.author ? ' · por ' + m.author : ''}`);
          else if (it.data?.style) lines.push(styleOf(it.data.style).label);
          const r = it.data?.rental;
          if (r && app.calendar) { const late = app.calendar.today - r.due; lines.push(`📅 Alugado — devolver até ${app.calendar.format(r.due, { weekday: false })}${late > 0 ? ` (⚠️ ${late} dia(s) de atraso)` : ''}`); }
          if (it.data?.sale > 0 || it.data?.rent) lines.push('À venda/aluguel — use a estante');
          return lines.length ? h('div.hint', lines.join(' · ')) : null;
        },
      });
    }
    (inv.detailExtras ||= []).push(ctx => {
      const it = ctx.item;
      const out = [];
      if (!isBookItem(it) && itemShape(app, it)) out.push(h('button.mini', { title: 'Ver o objeto em 3D, girando (só na sua tela)', onclick: () => app.examine.item(it) }, '🔍 Examinar'));
      if (looksLikeBook(it)) {
        out.push(h('button.mini', { onclick: () => books.readItem(it) }, '📖 Ler'));
        if (st.isGM && typeof ctx.ref === 'string' && !ctx.ref.startsWith('actor:')) {
          out.push(h('button.mini', {
            title: 'Cria um livro/nota de verdade com este nome e troca o item (depois escreva as páginas)',
            onclick: async () => {
              try {
                const note = /pergaminho|carta|bilhete|jornal|relat|documento/i.test(it.name);
                const style = note ? (/pergaminho/i.test(it.name) ? 'scroll' : /carta/i.test(it.name) ? 'letter-medieval' : 'crumpled') : 'book';
                const id = await books.convertItem(ctx.ref, it, { style, title: it.name, pages: note ? [{ text: '' }] : Array.from({ length: 6 }, () => ({ text: '' })) });
                openEditor(app, await books.get(id, { fresh: true }));
              } catch (e) { toastErr(e); }
            },
          }, '📝 Escrever este livro'));
        }
      }
      return out.length ? h('div.inv-actions', ...out) : null;
    });
    // "aba" de livros dentro da janela do inventário: os livros/notas daquele inventário, com os nomes
    (inv.windowExtras ||= []).push(ref => {
      if (typeof ref !== 'string' || ref.startsWith('actor:')) return null;
      const list = (inv.get(ref)?.items || []).filter(x => isBookItem(x) || looksLikeBook(x));
      if (!list.length) return null;
      const det = h('details.inv-books', { open: true }, h('summary', `📚 Livros e notas (${list.length})`));
      for (const it of list) det.append(h('div.bk-line', h('span', `${it.icon || '📕'} ${it.name}`), it.data?.rental ? h('span.hint', '📅 alugado') : null, h('button.mini', { onclick: () => books.readItem(it) }, '📖 Ler')));
      return det;
    });
  };
  st.on('load', hookInventory);
  queueMicrotask(hookInventory);

  // ---------------------------------------------------------------- mapa
  const droppedBook = e => (e?.kind === 'prop' && e.inventory?.dropped && e.inventory.items?.length === 1 && (isBookItem(e.inventory.items[0]) || looksLikeBook(e.inventory.items[0])) ? e.inventory.items[0] : null);
  const readDropped = (e, it) => { const acc = inv?.accessInfo(e.id); if (acc && !acc.ok) return app.toast(acc.reason || 'Longe demais', 'info'); books.readItem(it); };
  app.defaultActions.unshift(e => {
    if (isShelf(e)) return () => openShelf(app, e.id);
    const it = droppedBook(e);
    return it ? () => readDropped(e, it) : null;
  });
  app.interactLabelProviders?.unshift(e => (isShelf(e) ? `Ver a estante${e.inventory?.items?.length ? ` (${e.inventory.items.length} livros)` : ''}` : droppedBook(e) ? `Ler “${droppedBook(e).name}”` : null));
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e) return null;
    const out = [];
    const it = droppedBook(e);
    if (it) out.push({ icon: '📖', label: `Ler “${it.name}”`, action: () => readDropped(e, it) });
    if (isShelf(e)) out.push({ icon: '📚', label: `Estante de livros${e.inventory?.items?.length ? ` (${e.inventory.items.length})` : ''}…`, action: () => openShelf(app, e.id) });
    else if (st.isGM && e.kind === 'prop') out.push({ icon: '📚', label: 'Tornar estante de livros', action: () => books.shelfMake(e.id).then(() => openShelf(app, e.id)).catch(toastErr) });
    if (e.kind === 'prop' && (st.isGM || !e.hidden) && !String(e.primitive || '').startsWith('arch:')) out.push({ icon: '🔍', label: 'Examinar (ver em 3D)', action: () => app.examine.entity(e) });
    return out;
  });
}
