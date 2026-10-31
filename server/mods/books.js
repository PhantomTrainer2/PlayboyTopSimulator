// Livros, notas e estantes (V5, pedidos 90 e 68). Modelo em public/js/books/model.js.
// Só o MESTRE cria/edita/apaga livros e notas, entrega e põe no mapa. Quem tem o item (inventário próprio, ficha
// ou um contêiner que alcança, como a estante ou o papel largado no chão) lê; livros "públicos" qualquer um lê.
//
// Mensagens:
//   books.list                                   → { books: [meta] } (mestre: todos; jogador: os que tem + catálogo)
//   books.read { id, sceneId }                    → livro inteiro (se pode ler)
//   books.save { book } · books.delete { id }     → mestre
//   books.give { id, sceneId, tokenId, qty? }     → mestre: põe no inventário do token
//   books.spawn { id, sceneId, position, level? } → mestre: deixa no mapa (o papel/livro no chão, com o item dentro)
//   shelf.make { sceneId, entityId }              → mestre: transforma o objeto em estante de livros
//   shelf.stock { sceneId, shelfId, bookId, qty?, sale?, rent?, preview? } → mestre: põe exemplares na estante
//   shelf.offer { sceneId, shelfId, itemId, sale?, rent?, preview? }        → mestre: preço de venda / aluguel
//   shelf.buy | shelf.rent { sceneId, shelfId, itemId, tokenId }            → jogador perto da estante, paga
//   shelf.return { sceneId, shelfId, itemId, tokenId }                       → devolve o alugado (multa por atraso)
//   servidor → books.changed { id } · books.overdue { list } (mestres)
// Item à venda/aluguel na estante não sai pelo inventário comum (guarda em messageGuards).
import { normBook, bookItem, bookName, isShelf, styleOf } from '../../public/js/books/model.js';
import { invOf, REACH } from '../../public/js/inventory/model.js';
import { currencyFor, formatValue } from '../../public/js/items/values.js';
import { MONEY } from '../../public/js/build/catalog.js';

const MAX_BOOKS = 2000;
const META = new Map(); // bookId → { style, cover, coverColor, name } (aparência do livro largado no chão)

export function register(api) {
  const { handlers, broadcast, send, isGM, ownsEntity, ownsActor, applyEntityChanges, sendActorChange, scheduleSave, newId, clone, canSeeEntity, createEntity, postSystem, messageGuards } = api;
  const SYS = { user: { id: null, name: 'Sistema', role: 'gm' }, cid: 'server' };
  const I = () => api.inventory;
  const B = room => {
    if (!room.state.books || typeof room.state.books !== 'object') room.state.books = {};
    return room.state.books;
  };
  const remember = b => META.set(b.id, { style: b.style, cover: b.cover || null, coverColor: b.coverColor, name: bookName(b) });
  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const bookOf = (room, id) => { const b = B(room)[id]; if (!b) throw new Error('Livro não encontrado'); return b; };
  const matchItem = id => it => it && (it.data?.bookId === id || it.vttData?.bookId === id);
  const cur = room => currencyFor(room.state.settings || {});
  const money = (room, v) => formatValue(v, cur(room));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  // ---------------------------------------------------------------- o livro largado no chão parece livro/papel
  // (books.js carrega antes de inventory.js e itemlib.js: eles pegam este createEntity ao registrar)
  const baseCreate = api.createEntity;
  api.createEntity = (kind, data) => {
    const it = kind === 'prop' && data?.inventory?.dropped && data.primitive === 'pack:sack' && data.inventory.items?.length === 1 ? data.inventory.items[0] : null;
    if (it && (it.kind === 'book' || it.kind === 'note') && it.data?.bookId) {
      const m = META.get(it.data.bookId) || {};
      data = { ...data, primitive: 'vtt:book', scale: [1, 1, 1], params: { style: it.data.style || m.style || 'book', cover: m.cover || null, color: m.coverColor || null, title: String(m.name || it.name || '').slice(0, 60) } };
    }
    return baseCreate(kind, data);
  };

  // ---------------------------------------------------------------- quem tem / quem lê
  /** Ids dos livros que o cliente tem (tokens dele em qualquer cena e fichas dele). */
  function heldBy(client, room) {
    const out = new Set();
    const add = items => { for (const it of items || []) { const id = it?.data?.bookId || it?.vttData?.bookId; if (id) out.add(id); } };
    for (const sc of Object.values(room.state.scenes)) {
      for (const e of Object.values(sc.entities)) if (e.kind === 'token' && ownsEntity(client, room, e)) add(invOf(e)?.items);
    }
    for (const a of Object.values(room.state.actors)) {
      if (!(a.ownerIds || []).includes(client.user.id)) continue;
      try { add(I()?.get(room, null, 'actor:' + a.id)?.items); } catch { }
    }
    return out;
  }
  /** Pode ler? (mestre, público, tem, ou está num contêiner que alcança — estante/papel no chão). */
  function canRead(client, room, id, sceneId) {
    if (isGM(client)) return true;
    const b = B(room)[id];
    if (!b) return false;
    if (b.public) return true;
    if (heldBy(client, room).has(id)) return true;
    const sc = sceneId && room.state.scenes[sceneId];
    if (!sc) return false;
    for (const e of Object.values(sc.entities)) {
      if (e.kind !== 'prop' || !Array.isArray(e.inventory?.items)) continue;
      const it = e.inventory.items.find(matchItem(id));
      if (!it) continue;
      if ((it.data?.sale > 0 || it.data?.rent) && !it.data?.preview) continue; // à venda: compre/alugue antes
      try { I().access(client, room, sceneId, e.id); return true; } catch { }
    }
    return false;
  }
  const metaOf = (b, gm, held) => {
    const m = { id: b.id, kind: b.kind, style: b.style, name: bookName(b), author: b.author, cover: b.cover || null, coverColor: b.coverColor, pages: b.pages.length, catalog: !!b.catalog, public: !!b.public, held: !!held, updatedAt: b.updatedAt };
    if (gm) Object.assign(m, { title: b.title, label: b.label, back: b.back || null });
    return m;
  };

  handlers['books.list'] = (client, room) => {
    const gm = isGM(client);
    const held = gm ? new Set() : heldBy(client, room);
    const out = [];
    for (const b of Object.values(B(room))) {
      remember(b);
      if (gm || held.has(b.id) || b.catalog || b.public) out.push(metaOf(b, gm, held.has(b.id)));
    }
    return { books: out };
  };

  handlers['books.read'] = (client, room, msg) => {
    const b = B(room)[msg.id];
    if (!b) throw new Error('Este livro não existe mais');
    if (!canRead(client, room, b.id, msg.sceneId)) throw new Error('Você não tem este livro — pegue-o (ou compre/alugue) para ler');
    remember(b);
    if (isGM(client)) return { book: b };
    const { createdBy, catalog, label, ...rest } = b;
    return { book: { ...rest, title: bookName(b) } };
  };

  // ---------------------------------------------------------------- mestre: criar/editar/apagar
  function syncNames(room, b) {
    const name = bookName(b);
    for (const [sid, sc] of Object.entries(room.state.scenes)) {
      for (const e of Object.values(sc.entities)) {
        const items = e.inventory?.items;
        if (!Array.isArray(items) || !items.some(it => it?.data?.bookId === b.id && (it.name !== name || it.data.style !== b.style || (b.kind === 'book' && it.data.color !== b.coverColor)))) continue;
        applyEntityChanges(SYS, room, sid, e, { 'inventory.items': items.map(it => (it?.data?.bookId === b.id ? { ...it, name, data: { ...it.data, style: b.style, ...(b.kind === 'book' ? { color: b.coverColor } : {}) } } : it)) });
        if (e.inventory.dropped && e.primitive === 'vtt:book') applyEntityChanges(SYS, room, sid, e, { name: `${styleOf(b.style).icon} ${name}`, 'params.title': name.slice(0, 60), 'params.cover': b.cover || null, 'params.color': b.coverColor || null, 'params.style': b.style });
      }
    }
  }
  handlers['books.save'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre cria e edita livros e notas');
    const all = B(room);
    const d = msg.book || {};
    let b = d.id ? all[d.id] : null;
    if (d.id && !b) throw new Error('Livro não encontrado');
    if (!b) {
      if (Object.keys(all).length >= MAX_BOOKS) throw new Error('Livros demais nesta mesa');
      b = { id: newId('bk'), ...normBook(d), createdBy: client.user.id, createdAt: Date.now(), updatedAt: Date.now(), rev: 1 };
      all[b.id] = b;
    } else {
      const before = bookName(b) + '|' + b.style + '|' + (b.cover || '') + '|' + b.coverColor;
      Object.assign(b, normBook(d, b), { updatedAt: Date.now(), rev: (b.rev || 1) + 1 });
      if (before !== bookName(b) + '|' + b.style + '|' + (b.cover || '') + '|' + b.coverColor) syncNames(room, b);
    }
    remember(b);
    scheduleSave(room);
    broadcast(room, { t: 'books.changed', id: b.id });
    return { id: b.id, rev: b.rev };
  };
  handlers['books.delete'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre apaga livros');
    if (!B(room)[msg.id]) return { ok: true };
    delete B(room)[msg.id];
    scheduleSave(room);
    broadcast(room, { t: 'books.changed', id: msg.id, removed: true });
    return { ok: true };
  };

  handlers['books.give'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre entrega livros e notas');
    const b = bookOf(room, msg.id);
    const sc = sceneOf(room, msg.sceneId);
    const t = sc.entities[msg.tokenId];
    if (!t || !(t.kind === 'token' || t.inventory)) throw new Error('Escolha um token (ou contêiner)');
    const qty = Math.max(1, Math.min(20, Math.round(Number(msg.qty) || 1)));
    for (let i = 0; i < qty; i++) I().add(room, msg.sceneId, t.id, bookItem(b), SYS);
    return { ok: true };
  };
  handlers['books.spawn'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre põe livros no mapa');
    const b = bookOf(room, msg.id);
    const sc = sceneOf(room, msg.sceneId);
    const p = Array.isArray(msg.position) && msg.position.length === 3 && msg.position.every(n => Number.isFinite(Number(n))) ? msg.position.map(Number) : null;
    if (!p) throw new Error('Onde deixar?');
    remember(b);
    const e = api.createEntity('prop', {
      name: `${styleOf(b.style).icon} ${bookName(b)}`, primitive: 'pack:sack', position: p, rotation: [0, Math.random() * 6.28, 0], scale: [0.5, 0.5, 0.5], collider: 'none',
      ...(Number.isFinite(msg.level) ? { level: msg.level } : {}), ...(msg.hidden ? { hidden: true } : {}),
      inventory: { slots: 4, items: [{ ...bookItem(b), id: newId('it') }], dropped: true },
    });
    e.id = newId('e');
    sc.entities[e.id] = e;
    scheduleSave(room);
    broadcast(room, null, cl => ((isGM(cl) || msg.sceneId === room.state.activeSceneId) && canSeeEntity(cl, e) ? { t: 'entity.created', sceneId: msg.sceneId, entity: e, by: client.user.id } : null));
    return { ok: true, entityId: e.id };
  };

  // ---------------------------------------------------------------- estantes
  const shelfOf = (room, sceneId, id) => {
    const e = sceneOf(room, sceneId).entities[id];
    if (!e || !isShelf(e)) throw new Error('Estante não encontrada');
    return e;
  };
  /** Garante o inventário da estante (marcado shelf: true, 60 espaços). */
  function ensureShelfInv(room, sceneId, e) {
    if (e.inventory?.shelf) return;
    const items = invOf(e)?.items || [];
    applyEntityChanges(SYS, room, sceneId, e, { inventory: { ...(e.inventory || {}), slots: Math.max(60, items.length), items, shelf: true, name: e.inventory?.name || e.name || 'Estante' } });
  }
  const priceArg = v => (v == null || v === '' ? null : Math.max(0, Math.min(1e9, Math.round(Number(v) * 100) / 100)) || null);
  function rentArg(r) {
    if (!r || typeof r !== 'object') return null;
    const price = Math.max(0, Math.min(1e9, Number(r.price) || 0));
    const days = Math.max(1, Math.min(365, Math.round(Number(r.days) || 7)));
    const late = Math.max(0, Math.min(1e9, Number(r.late) || 0));
    return { price, days, late };
  }

  handlers['shelf.make'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const e = sceneOf(room, msg.sceneId).entities[msg.entityId];
    if (!e || e.kind !== 'prop') throw new Error('Objeto não encontrado');
    if (!isShelf(e)) applyEntityChanges(SYS, room, msg.sceneId, e, { bookshelf: true });
    ensureShelfInv(room, msg.sceneId, e);
    return { ok: true };
  };
  handlers['shelf.stock'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre põe livros na estante');
    const e = shelfOf(room, msg.sceneId, msg.shelfId);
    const b = bookOf(room, msg.bookId);
    ensureShelfInv(room, msg.sceneId, e);
    const qty = Math.max(1, Math.min(20, Math.round(Number(msg.qty) || 1)));
    const base = bookItem(b);
    const sale = priceArg(msg.sale), rent = rentArg(msg.rent);
    base.data = { ...base.data, ...(sale ? { sale } : {}), ...(rent ? { rent } : {}), ...(msg.preview ? { preview: true } : {}) };
    for (let i = 0; i < qty; i++) I().add(room, msg.sceneId, e.id, base, SYS);
    return { ok: true };
  };
  handlers['shelf.offer'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre define preços');
    const e = shelfOf(room, msg.sceneId, msg.shelfId);
    const items = (invOf(e)?.items || []).map(x => ({ ...x }));
    const it = items.find(x => x.id === msg.itemId);
    if (!it) throw new Error('Livro não está na estante');
    const d = { ...(it.data || {}) };
    if ('sale' in msg) { const s = priceArg(msg.sale); if (s) d.sale = s; else delete d.sale; }
    if ('rent' in msg) { const r = rentArg(msg.rent); if (r) d.rent = r; else delete d.rent; }
    if ('preview' in msg) { if (msg.preview) d.preview = true; else delete d.preview; }
    it.data = d;
    I().commit(room, msg.sceneId, e.id, items, SYS);
    return { ok: true };
  };

  /** Token do jogador, perto da estante (mesma regra do inventário: 2 m, trancada precisa de chave). */
  function buyer(client, room, msg) {
    const sc = sceneOf(room, msg.sceneId);
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Escolha o seu personagem');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este token');
    if (!isGM(client) && api.isDeadToken?.(room, tok)) throw new Error('Personagem morto não negocia');
    const shelf = shelfOf(room, msg.sceneId, msg.shelfId);
    if (!isGM(client)) I().access(client, room, msg.sceneId, shelf.id, tok.id);
    return { sc, tok, shelf };
  }
  /** Cobra `canon` (pc ≈ R$ 1) da carteira do token: moedas da ficha (D&D/T20/campo) ou dinheiro no inventário. */
  function charge(room, sceneId, tok, canon) {
    if (!(canon > 0)) return 0;
    const actor = tok.actorId ? room.state.actors[tok.actorId] : null;
    const sys = actor?.systemId || room.state.settings?.defaultSystem;
    if (actor && MONEY[sys]?.coins && api.shops?.walletOf) {
      const w = api.shops.walletOf(room, actor, null);
      if (w) {
        const before = clone(actor);
        if (!w.pay(canon / 100)) throw new Error(`Dinheiro insuficiente (custa ${money(room, canon)}; você tem ${money(room, w.total() * 100)}).`);
        scheduleSave(room);
        const ch = {};
        for (const p of w.paths) ch['data.' + p] = p.split('.').reduce((o, k) => o?.[k], actor.data);
        if (w.paths.length) sendActorChange(room, before, actor, ch);
        return canon;
      }
    }
    const w = api.economy?.tokenWallet?.(room, sceneId, tok);
    if (!w) throw new Error('Sem carteira para pagar');
    if (w.total() + 1e-6 < canon) throw new Error(`Dinheiro insuficiente (custa ${money(room, canon)}; você tem ${money(room, w.total())}).`);
    if (w.pay) { if (!w.pay(canon)) throw new Error('Dinheiro insuficiente'); } else w.add(-canon);
    return canon;
  }
  /** Tira 1 exemplar da estante e põe no token (confere o espaço antes de cobrar). */
  function transfer(room, sceneId, from, to, itemId, mutate, pay) {
    const src = (invOf(from)?.items || []).find(x => x.id === itemId);
    if (!src) throw new Error('O livro já não está aí');
    const { slot, id, ...rest } = src;
    const next = mutate({ ...rest, qty: 1, data: { ...(rest.data || {}) } });
    I().put(SYS, room, I().resolve(room, sceneId, to.id), next, { commit: false, allowPartial: false });
    const paid = pay ? pay(src) : 0;
    I().remove(room, sceneId, from.id, itemId, 1, SYS);
    const placed = I().add(room, sceneId, to.id, next, SYS);
    return { item: next, paid, id: placed?.id || null };
  }

  handlers['shelf.buy'] = (client, room, msg) => {
    const { tok, shelf } = buyer(client, room, msg);
    const src = (invOf(shelf)?.items || []).find(x => x.id === msg.itemId);
    if (!src) throw new Error('O livro já não está aí');
    if (!(src.data?.sale > 0)) throw new Error('Este livro não está à venda');
    const r = transfer(room, msg.sceneId, shelf, tok, msg.itemId, it => { delete it.data.sale; delete it.data.rent; delete it.data.preview; return it; }, s => charge(room, msg.sceneId, tok, s.data.sale));
    postSystem(room, `📚 ${tok.name || 'Alguém'} comprou ${r.item.icon || '📕'} ${r.item.name} por ${money(room, r.paid)} (${shelf.inventory?.name || shelf.name || 'estante'}).`, client.user.id);
    return { ok: true, paid: r.paid, text: money(room, r.paid) };
  };

  handlers['shelf.rent'] = (client, room, msg) => {
    const { tok, shelf } = buyer(client, room, msg);
    const src = (invOf(shelf)?.items || []).find(x => x.id === msg.itemId);
    if (!src) throw new Error('O livro já não está aí');
    const rent = src.data?.rent;
    if (!rent) throw new Error('Este livro não é para alugar');
    const cal = api.calendar;
    const today = cal ? cal.today(room) : 0;
    const due = today + (rent.days || 7);
    const userId = client.user.id;
    const r = transfer(room, msg.sceneId, shelf, tok, msg.itemId, it => {
      const keep = { sale: it.data.sale ?? null, rent, preview: !!it.data.preview };
      delete it.data.sale; delete it.data.rent; delete it.data.preview;
      it.data.rental = { shelfId: shelf.id, sceneId: msg.sceneId, due, since: today, userId, keep };
      return it;
    }, () => charge(room, msg.sceneId, tok, rent.price));
    // devolução no calendário (privado de quem alugou; o mestre também vê)
    let evId = null;
    if (cal) {
      const ev = cal.add(room, { title: `↩️ Devolver “${r.item.name}”`, desc: `Alugado por ${tok.name || 'você'} em ${shelf.inventory?.name || shelf.name || 'uma estante'}${rent.late ? ` — multa de ${money(room, rent.late)} por dia de atraso` : ''}.`, day: due, scope: 'private', kind: 'rental', color: '#ffb43b', ref: r.item.data.bookId }, userId);
      evId = ev.id;
      // grava o id do evento no item alugado (para apagar na devolução)
      const items = (invOf(tok)?.items || []).map(x => ({ ...x }));
      const mine = items.find(x => x.id === r.id && x.data?.rental);
      if (mine) { mine.data = { ...mine.data, rental: { ...mine.data.rental, eventId: evId } }; I().commit(room, msg.sceneId, tok.id, items, SYS); }
    }
    const dueText = cal ? cal.format(room, due, { weekday: true }) : `daqui a ${rent.days} dias`;
    postSystem(room, `📚 ${tok.name || 'Alguém'} alugou ${r.item.icon || '📕'} ${r.item.name} por ${money(room, r.paid)} — devolver até ${dueText}.`, client.user.id);
    return { ok: true, paid: r.paid, text: money(room, r.paid), due, dueText, eventId: evId };
  };

  handlers['shelf.return'] = (client, room, msg) => {
    const { tok, shelf } = buyer(client, room, msg);
    const it = (invOf(tok)?.items || []).find(x => x.id === msg.itemId);
    if (!it?.data?.rental) throw new Error('Este livro não é alugado');
    if (it.data.rental.shelfId !== shelf.id) throw new Error('Este livro é de outra estante');
    const cal = api.calendar;
    const late = cal ? Math.max(0, cal.today(room) - it.data.rental.due) : 0;
    const keep = it.data.rental.keep || {};
    const fee = late > 0 ? (Number(keep.rent?.late) || 0) * late : 0;
    let paidFee = 0, owe = 0;
    if (fee > 0) { try { paidFee = charge(room, msg.sceneId, tok, fee); } catch { owe = fee; } }
    const evId = it.data.rental.eventId;
    transfer(room, msg.sceneId, tok, shelf, it.id, x => {
      delete x.data.rental;
      if (keep.sale) x.data.sale = keep.sale;
      if (keep.rent) x.data.rent = keep.rent;
      if (keep.preview) x.data.preview = true;
      return x;
    });
    if (evId && cal) cal.remove(room, evId);
    postSystem(room, `📚 ${tok.name || 'Alguém'} devolveu ${it.icon || '📕'} ${it.name}${late ? ` com ${late} dia(s) de atraso${paidFee ? ` (multa de ${money(room, paidFee)})` : owe ? ` — ficou devendo ${money(room, owe)}` : ''}` : ''}.`, client.user.id);
    return { ok: true, late, fee: paidFee, owe };
  };

  // ---------------------------------------------------------------- guardas: venda/aluguel não sai "de graça"
  const findIn = (room, sceneId, ref, itemId) => {
    const e = room.state.scenes[sceneId]?.entities[ref];
    return { e, it: e && Array.isArray(e.inventory?.items) ? e.inventory.items.find(x => x.id === itemId) : null };
  };
  messageGuards.push((client, room, msg) => {
    if (!room || isGM(client)) return true;
    const t = msg?.t;
    if (t === 'inv.move' || t === 'inv.drop') {
      const { e, it } = findIn(room, msg.sceneId, t === 'inv.move' ? msg.from : msg.entityId, msg.itemId);
      if (e && isShelf(e) && it && (it.data?.sale > 0 || it.data?.rent)) throw new Error('📚 Este livro está à venda/aluguel — use a estante (💰 Comprar / 📅 Alugar)');
      if (t === 'inv.move' && it?.data?.rental) {
        const to = room.state.scenes[msg.sceneId]?.entities[msg.to];
        if (to && isShelf(to)) throw new Error('📚 Livro alugado — use “↩️ Devolver” na estante');
      }
    }
    if (t === 'npc.sell') {
      const { it } = findIn(room, msg.sceneId, msg.from || msg.tokenId, msg.itemId);
      if (it?.data?.rental) throw new Error('📚 Livro alugado não pode ser vendido — devolva à estante');
    }
    return true;
  });

  // ---------------------------------------------------------------- atrasos: aviso aos mestres quando o dia vira
  const hookDay = () => {
    if (!api.calendar?.onDay || api.calendar._booksHooked) return;
    api.calendar._booksHooked = true;
    api.calendar.onDay.push((room, today, prev) => {
      if (today <= prev) return;
      const list = [];
      for (const sc of Object.values(room.state.scenes)) {
        for (const e of Object.values(sc.entities)) {
          for (const it of e.inventory?.items || []) {
            const r = it?.data?.rental;
            if (r && r.due < today && r.due >= prev) list.push({ name: it.name, who: e.name || '?', user: room.state.users[r.userId]?.name || '?', due: r.due, late: today - r.due });
          }
        }
      }
      if (list.length) broadcast(room, null, c => (isGM(c) ? { t: 'books.overdue', list } : null));
    });
  };
  // o calendário (calendar.js) carrega depois deste arquivo: liga o aviso no 1º uso (ou logo após a carga)
  setTimeout(hookDay, 3000);
  for (const k of ['books.list', 'shelf.rent']) { const h = handlers[k]; handlers[k] = (c, r, m) => { hookDay(); return h(c, r, m); }; }
}
