// V7 (27) — tirar produtos das prateleiras dos mercados (gôndola, prateleira de parede, estante de bebidas, expositor
// refrigerado) para o inventário, com o nome, ícone, peso, preço e o formato 3D do produto (places/products.js).
//   shelf.take   { sceneId, shelfId, productId, qty?, tokenId }   jogador perto (≤ 2,8 m, sem parede no meio) / mestre
//   shelf.pay    { sceneId, tokenId }                           paga no caixa (loja a ≤ 5 m) os itens "não pagos"
//   shelf.unpaid { sceneId, tokenId, mode: 'return'|'steal' }   devolver (dono/mestre) · considerar furto (mestre)
//   shelf.refill { sceneId, shelfId } · shelf.config { sceneId, shelfId, free } (mestre)
// O item pego leva data.unpaid = id da prateleira (o mestre vê no chat, só ele e quem pegou): o mestre decide se vira
// furto ou se a pessoa paga no caixa. Prateleira "grátis" (mercado abandonado, mapa de terror) não marca nada.
// Estoque: SHELF_STOCK de cada produto por móvel (`e.shelf.taken[id]`), o mestre repõe.
import { shelfProductIds, shelfItem, SHELF_STOCK, PRODUCTS } from '../../public/js/places/products.js';
import { invOf, normItem } from '../../public/js/inventory/model.js';
import { currencyFor, unitValue, formatValue, payFromItems, moneyTotal } from '../../public/js/items/values.js';

export function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, broadcast, newId, scheduleSave } = api;
  const SYS = { user: { id: null, name: 'Sistema', role: 'gm' }, cid: 'server' };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const cur = room => currencyFor(room.state.settings || {});
  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  function tokenOf(client, room, sc, id) {
    const t = sc.entities[id];
    if (!t || t.kind !== 'token') throw new Error('Escolha o seu personagem');
    if (!isGM(client) && !ownsEntity(client, room, t)) throw new Error('Você não controla este token');
    if (!isGM(client) && api.isDeadToken?.(room, t)) throw new Error('Personagem morto não pega nada');
    return t;
  }
  /** Mensagem só para o mestre e quem fez. */
  function whisper(room, client, text) {
    const out = { id: newId('m'), ts: Date.now(), userId: client.user.id, type: 'system', text, speaker: { name: '🛒' }, rollMode: 'self', whisper: [client.user.id] };
    room.state.chat.push(out);
    scheduleSave(room);
    broadcast(room, null, cl => (isGM(cl) || cl.user.id === client.user.id ? { t: 'chat.message', message: out } : null));
  }
  const items = (room, tok) => api.invLink?.itemsOfTok ? api.invLink.itemsOfTok(room, tok) : (invOf(tok)?.items || []);
  const commit = (room, sid, tok, list) => (api.invLink?.commitTok ? api.invLink.commitTok(room, sid, tok, list) : api.inventory.commit(room, sid, tok.id, list.map(x => normItem(x, () => newId('it')))));
  const unpaidOf = list => list.filter(it => it?.data?.unpaid);
  const priceOf = (room, it) => unitValue({ ...it, data: { ...(it.data || {}), unpaid: undefined } }, cur(room)) * (it.qty || 1);

  handlers['shelf.take'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const shelf = sc.entities[msg.shelfId];
    if (!shelf || shelf.kind !== 'prop' || (!isGM(client) && shelf.hidden)) throw new Error('Prateleira não encontrada');
    const ids = shelfProductIds(shelf);
    if (!ids.length) throw new Error('Isso não tem produtos');
    if (!ids.includes(msg.productId) || !PRODUCTS[msg.productId]) throw new Error('Esse produto não está nesta prateleira');
    const tok = tokenOf(client, room, sc, msg.tokenId);
    if (!isGM(client)) {
      if (dist(tok.position, shelf.position) > 2.8 || Math.abs((tok.position[1] || 0) - (shelf.position[1] || 0)) > 2.4) throw new Error('Chegue mais perto da prateleira');
      const wall = api.reach?.blocked?.(room, msg.sceneId, tok, shelf);
      if (wall) throw new Error(api.reach.message?.(wall) || 'Tem uma parede no caminho');
    }
    const taken = Number(shelf.shelf?.taken?.[msg.productId]) || 0;
    const stock = Number(shelf.shelf?.stock) > 0 ? Number(shelf.shelf.stock) : SHELF_STOCK;
    const left = Math.max(0, stock - taken);
    if (!left) throw new Error('Acabou esse produto nesta prateleira');
    const qty = Math.max(1, Math.min(left, 10, Math.round(Number(msg.qty) || 1)));
    const free = !!shelf.shelf?.free || !!room.state.settings?.shelves?.free;
    const it = shelfItem(msg.productId, qty, free ? null : shelf.id);
    const r = api.inventory.add(room, msg.sceneId, tok.id, it, client);
    const got = r?.placed ?? qty;
    if (!got) throw new Error('Não coube na mochila');
    applyEntityChanges(SYS, room, msg.sceneId, shelf, { [`shelf.taken.${msg.productId}`]: taken + got });
    const p = PRODUCTS[msg.productId];
    const price = unitValue(it, cur(room)) * got;
    whisper(room, client, `🛒 ${tok.name || 'Alguém'} pegou ${got > 1 ? got + '× ' : ''}${p.icon} ${p.full} da prateleira${free ? ' (grátis)' : ` — ainda não pago (${formatValue(price, cur(room))})`}.`);
    return { ok: true, qty: got, name: p.full, unpaid: !free, price, text: formatValue(price, cur(room)) };
  };

  /** Loja/caixa perto (prop de loja ou NPC vendedor). */
  function shopNear(sc, tok, max = 5) {
    let best = null;
    for (const e of Object.values(sc.entities)) {
      const isShop = (e.kind === 'prop' && e.interact?.type === 'shop') || (e.kind === 'token' && e.shop);
      if (!isShop || e.hidden) continue;
      const d = dist(e.position, tok.position);
      if (d <= max && (!best || d < best.d)) best = { e, d };
    }
    return best?.e || null;
  }
  handlers['shelf.pay'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = tokenOf(client, room, sc, msg.tokenId);
    const list = items(room, tok);
    const due = unpaidOf(list);
    if (!due.length) throw new Error('Nada para pagar');
    const shop = shopNear(sc, tok, isGM(client) ? 1e9 : 5);
    if (!shop && !isGM(client)) throw new Error('Vá até o caixa (ou um vendedor) para pagar');
    const total = Math.round(due.reduce((s, it) => s + priceOf(room, it), 0));
    const next = payFromItems(list, total, cur(room));
    if (!next) throw new Error(`Dinheiro insuficiente: a cesta custa ${formatValue(total, cur(room))} e você tem ${formatValue(moneyTotal(list), cur(room))}.`);
    commit(room, msg.sceneId, tok, next.map(it => (it?.data?.unpaid ? { ...it, data: (({ unpaid, ...d }) => d)(it.data) } : it)));
    if (shop) { try { api.economy?.credit?.(room, msg.sceneId, shop, total); } catch { } }
    api.postSystem?.(room, `🧾 ${tok.name || 'Alguém'} pagou ${formatValue(total, cur(room))} no caixa${shop ? ` (${shop.interact?.shop?.name || shop.shop?.name || shop.name || 'loja'})` : ''}.`, client.user.id);
    return { ok: true, total, text: formatValue(total, cur(room)), n: due.length };
  };

  handlers['shelf.unpaid'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = tokenOf(client, room, sc, msg.tokenId);
    const list = items(room, tok);
    const due = unpaidOf(list);
    if (!due.length) throw new Error('Nada sem pagar');
    if (msg.mode === 'steal') {
      if (!isGM(client)) throw new Error('Só o mestre decide se foi furto');
      commit(room, msg.sceneId, tok, list.map(it => (it?.data?.unpaid ? { ...it, data: (({ unpaid, ...d }) => d)(it.data) } : it)));
      whisper(room, client, `🫳 Furto: ${tok.name || 'Alguém'} saiu com ${due.map(it => `${it.qty > 1 ? it.qty + '× ' : ''}${it.name}`).join(', ')} sem pagar.`);
      return { ok: true, n: due.length };
    }
    // devolver: volta para a prateleira de onde saiu (estoque)
    for (const it of due) {
      const sh = sc.entities[it.data.unpaid];
      const pid = String(it.data.preset || '').replace(/^pp-/, '');
      if (sh?.shelf?.taken?.[pid] != null) applyEntityChanges(SYS, room, msg.sceneId, sh, { [`shelf.taken.${pid}`]: Math.max(0, (Number(sh.shelf.taken[pid]) || 0) - (it.qty || 1)) });
    }
    commit(room, msg.sceneId, tok, list.filter(it => !it?.data?.unpaid));
    return { ok: true, n: due.length };
  };

  handlers['shelf.refill'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const ids = (Array.isArray(msg.shelfIds) ? msg.shelfIds : [msg.shelfId]).filter(id => sc.entities[id] && shelfProductIds(sc.entities[id]).length).slice(0, 500);
    for (const id of ids) applyEntityChanges(client, room, msg.sceneId, sc.entities[id], { 'shelf.taken': {} });
    return { ok: true, n: ids.length };
  };
  handlers['shelf.config'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const e = sc.entities[msg.shelfId];
    if (!e || !shelfProductIds(e).length) throw new Error('Prateleira não encontrada');
    const ch = {};
    if (msg.free != null) ch['shelf.free'] = !!msg.free;
    if (msg.stock != null) ch['shelf.stock'] = Math.max(1, Math.min(999, Math.round(Number(msg.stock) || SHELF_STOCK)));
    applyEntityChanges(client, room, msg.sceneId, e, ch);
    return { ok: true };
  };
}
