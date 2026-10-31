// app.books — cliente dos livros/notas/estantes (V5, pedidos 68/90). Toda escrita passa pelo servidor
// (server/mods/books.js), que confere mestre / quem tem o item / perto da estante.
import { Emitter } from '../core/events.js';
import { isBookItem, looksLikeBook, bookItem, isShelf, normBook } from './model.js';
import { openReader, blankBook } from './reader.js';

export class BooksClient extends Emitter {
  constructor(app, stage) {
    super();
    this.app = app;
    this.stage = stage;
    this.meta = new Map();   // id → meta (books.list)
    this.full = new Map();   // id → livro inteiro (books.read), invalidado por books.changed
    const s = app.socket;
    let timer = null;
    const reload = () => { clearTimeout(timer); timer = setTimeout(() => this.load(), 250); };
    s.on('books.changed', m => { this.full.delete(m.id); reload(); });
    s.on('books.overdue', m => {
      if (!app.store.isGM) return;
      for (const x of m.list || []) app.toast(`📚 Atrasado: “${x.name}” (${x.who} / ${x.user}) — ${x.late} dia(s).`, 'info', 7000);
    });
    s.on('welcome', () => this.load());
    // o que eu "tenho" muda quando o inventário muda
    app.store.on('entity.updated', (sid, e, ch) => { if (ch && Object.keys(ch).some(k => k.startsWith('inventory')) && e?.kind === 'token' && app.store.ownsEntity(e)) reload(); });
  }
  get st() { return this.app.store; }
  req(t, p = {}) { return this.app.socket.request(t, { sceneId: this.st.viewSceneId, ...p }); }

  async load() {
    try {
      const r = await this.app.socket.request('books.list', {});
      this.meta = new Map((r.books || []).map(b => [b.id, b]));
      this.emit('changed');
    } catch (e) { console.warn('[livros]', e?.message || e); }
  }
  list() { return [...this.meta.values()]; }

  /** Livro inteiro (o servidor confere se pode ler). */
  async get(id, { fresh = false } = {}) {
    if (!fresh && this.full.has(id)) return this.full.get(id);
    const r = await this.req('books.read', { id });
    this.full.set(id, r.book);
    return r.book;
  }
  /** Abre para ler (livro 3D / nota). */
  async read(id, opts = {}) {
    try {
      const b = await this.get(id, { fresh: !!opts.fresh });
      await openReader(this.app, this.stage, b, opts);
    } catch (e) { this.app.toast(e.message, 'error'); }
  }
  /** Lê o item (livro de verdade ou "genérico" em branco). */
  async readItem(item) {
    if (isBookItem(item)) return this.read(item.data.bookId);
    if (looksLikeBook(item)) {
      return openReader(this.app, this.stage, blankBook(item), { subtitle: this.st.isGM ? 'Item sem texto — use “📝 Escrever este livro” no inventário' : 'As páginas estão em branco (ou ilegíveis).' });
    }
  }

  // ---------------------------------------------------------------- mestre
  save(book) { return this.app.socket.request('books.save', { book }).then(r => { this.full.delete(r.id); return r; }); }
  remove(id) { return this.app.socket.request('books.delete', { id }); }
  give(id, tokenId, qty = 1) { return this.req('books.give', { id, tokenId, qty }); }
  spawn(id, position, extra = {}) { return this.req('books.spawn', { id, position, ...extra }); }
  /** Transforma um item "genérico" (Livro, Carta…) num livro/nota de verdade e troca o item. */
  async convertItem(ref, item, book) {
    const r = await this.save(book);
    const it = bookItem({ ...normBook(book), id: r.id });
    await this.app.inventory.edit(ref, item.id, { kind: it.kind, name: it.name, icon: it.icon, data: { ...(item.data || {}), ...it.data } });
    return r.id;
  }

  // ---------------------------------------------------------------- estantes
  isShelf(e) { return isShelf(e); }
  shelfMake(entityId) { return this.req('shelf.make', { entityId }); }
  shelfStock(shelfId, bookId, opts = {}) { return this.req('shelf.stock', { shelfId, bookId, ...opts }); }
  shelfOffer(shelfId, itemId, opts) { return this.req('shelf.offer', { shelfId, itemId, ...opts }); }
  buy(shelfId, itemId, tokenId) { return this.req('shelf.buy', { shelfId, itemId, tokenId }); }
  rent(shelfId, itemId, tokenId) { return this.req('shelf.rent', { shelfId, itemId, tokenId }); }
  giveBack(shelfId, itemId, tokenId) { return this.req('shelf.return', { shelfId, itemId, tokenId }); }

  /** Livros/notas que estão nos MEUS tokens (cena atual) — { tokenId, item }[] */
  mine() {
    const out = [];
    for (const t of this.st.myTokens()) for (const it of t.inventory?.items || []) if (isBookItem(it) || looksLikeBook(it)) out.push({ tokenId: t.id, token: t, item: it });
    if (this.st.isGM) for (const t of Object.values(this.st.scene?.entities || {})) if (t.kind === 'token' && !this.st.myTokens().includes(t)) for (const it of t.inventory?.items || []) if (isBookItem(it)) out.push({ tokenId: t.id, token: t, item: it, other: true });
    return out;
  }
}
