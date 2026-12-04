// app.inventory (pacote I) — API do inventário no cliente (CONTRACTS_V4 §3.1). Toda escrita passa pelo
// servidor (mensagens inv.*), que valida dono / mestre / vinculado / perto ≤ 2 m.
import { KINDS, invOf, isContainer, isLockedEntity, trunkName, normItem, canStack, totalWeight, itemWeight, slotMap, tagsOf, durabilityHint, chargeNow, REACH, DEFAULT_SLOTS, MAX_SLOTS, fromSheet } from './model.js';

export function createInventoryApi(app) {
  const st = app.store;
  const kinds = new Map(); // kind → { label, icon, use(ctx), useLabel(item, ctx), details(ctx) }
  const req = (t, p = {}) => app.socket.request(t, { sceneId: st.viewSceneId, ...p });
  const predOf = p => (typeof p === 'function' ? p : typeof p === 'string' ? (it => it.kind === p) : p && typeof p === 'object' ? (it => Object.entries(p).every(([k, v]) => (k in it ? it[k] : it.data?.[k]) === v)) : () => true);

  /** Caminho do inventário da ficha (componente "items" do sistema). */
  function sheetPath(actor) {
    const sys = st.system(actor?.systemId);
    let found = null;
    const walk = n => {
      if (found || !n || typeof n !== 'object') return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (n.type === 'items' && typeof n.path === 'string') { found = n.path; return; }
      for (const v of Object.values(n)) walk(v);
    };
    walk(sys?.sheet || sys);
    return found || 'inventario';
  }

  /** Inventário normalizado: id de entidade ou 'actor:<id>' (inventário da ficha). */
  function get(ref) {
    if (typeof ref === 'string' && ref.startsWith('actor:')) {
      const a = st.actor(ref.slice(6));
      if (!a || a.stub) return null;
      let cur = a.data;
      for (const p of sheetPath(a).split('.')) cur = cur?.[p];
      const items = (Array.isArray(cur) ? cur : []).filter(x => x && x.name).map(x => fromSheet(x));
      return { slots: 999, items, locked: false, linkedUsers: [], maxWeight: 0, reach: null, name: `Ficha de ${a.name}`, legacy: false, sheet: true };
    }
    return invOf(st.entity(ref));
  }

  const distXZ = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const myTokens = () => Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token' && st.ownsEntity(e));

  /** Token que age: o pedido, o seguido em 3ª pessoa, o selecionado (meu) ou o meu mais perto do alvo. */
  function actingToken(targetId = null, as = null) {
    if (as) { const t = st.entity(as); if (t?.kind === 'token') return t; }
    const f = app.cameras?.followTarget?.e;
    if (f?.kind === 'token' && st.ownsEntity(f) && f.id !== targetId) return f;
    const sel = app.interaction?.selectedEntities?.().find(e => e.kind === 'token' && st.ownsEntity(e) && e.id !== targetId);
    if (sel) return sel;
    const target = targetId && st.entity(targetId);
    const mine = (st.isGM ? myTokens().filter(t => st.ownsEntityStrict(t)) : myTokens()).filter(t => t.id !== targetId);
    if (target && mine.length) return mine.slice().sort((a, b) => distXZ(a.position, target.position) - distXZ(b.position, target.position))[0];
    return mine[0] || null;
  }

  function nearOK(e, tok) {
    if (!e || !tok) return false;
    const inv = invOf(e) || {};
    const reach = REACH + (inv.reach ?? (e.kind === 'token' ? 0.3 : 0.6));
    const p = app.scenes?.view(tok.id)?.displayPos;
    const tp = p ? [p.x, p.y, p.z] : tok.position;
    return distXZ(tp, e.position) <= reach && Math.abs((tp[1] || 0) - (e.position[1] || 0)) <= 2.6;
  }
  function hasKeyFor(e) {
    for (const t of myTokens()) for (const it of [...(invOf(t)?.items || []), ...(t.held?.item ? [t.held.item] : [])]) { // V8 (2.4c): chave na mão
      if (it.kind === 'key' && (it.data?.containerId === e.id || it.data?.vehicleId === e.id || it.data?.master)) return true;
    }
    return false;
  }
  const isLocked = (e, inv) => isLockedEntity(e, inv);

  /** { ok, reason } — espelho da regra do servidor (dono, mestre, vinculado, perto ≤ 2 m, trancado). */
  function accessInfo(ref, tokenId = null) {
    if (st.isGM) return { ok: true };
    if (typeof ref === 'string' && ref.startsWith('actor:')) return st.ownsActor(st.actor(ref.slice(6))) ? { ok: true } : { ok: false, reason: 'Essa ficha não é sua' };
    const e = st.entity(ref);
    if (!e) return { ok: false, reason: 'Objeto não encontrado' };
    const inv = invOf(e);
    if (!inv) return { ok: false, reason: 'Isso não guarda itens' };
    const uid = st.user.id;
    const tok = actingToken(e.id, tokenId);
    // vinculado: vê de longe, mexe só a até 2 m ou de dentro do veículo (mesma regra do servidor)
    if ((inv.linkedUsers || []).includes(uid)) {
      return nearOK(e, tok) || myTokens().some(t => t.vehicleId === e.id) ? { ok: true, linked: true } : { ok: false, linked: true, far: true, reason: '🔗 Vinculado a você — chegue a até 2 m para pegar, guardar ou usar' };
    }
    if (e.kind === 'token') {
      if (st.ownsEntity(e)) return { ok: true, own: true };
      if ((e.pose === 'dead' || e.pose === 'sleep') && nearOK(e, tok)) return { ok: true, loot: true };
      return { ok: false, reason: 'Esse inventário não é seu' };
    }
    if ((e.ownerIds || []).includes(uid)) return { ok: true, own: true };
    if (isLocked(e, inv) && !hasKeyFor(e)) return { ok: false, reason: '🔒 Está trancado', locked: true };
    if (nearOK(e, tok)) {
      const wall = app.reach?.check(e, tok?.id); // V6 (20): do outro lado da parede/porta fechada não alcança
      return wall ? { ok: false, reason: wall, wall: true } : { ok: true };
    }
    return { ok: false, reason: 'Longe demais — chegue a até 2 m', far: true };
  }

  const api = {
    KINDS, kinds,
    // modelo (puro) — útil para outros pacotes
    invOf, isContainer, isLockedEntity, trunkName, normItem, canStack, totalWeight, itemWeight, slotMap, tagsOf, durabilityHint, chargeNow, REACH, DEFAULT_SLOTS, MAX_SLOTS, sheetPath,
    get,
    /** V8 (2.4c): alvos para soltar um item sobre um objeto do mapa — fn(item, entity|null, ctx) → true se tratou (antes do ramo de contêiner). */
    // (a lista vive em app.inventoryDropTargets: os mods que carregam antes de mods/inventory.js já podem registrar)
    dropTargets: (app.inventoryDropTargets ||= []),
    items: ref => get(ref)?.items || [],
    has: (ref, pred) => (get(ref)?.items || []).some(predOf(pred)),
    count: (ref, pred) => (get(ref)?.items || []).filter(predOf(pred)).reduce((s, x) => s + (x.qty || 1), 0),
    find: (ref, pred) => (get(ref)?.items || []).find(predOf(pred)) || null,
    canAccess: (ref, tokenId) => accessInfo(ref, tokenId).ok,
    accessInfo,
    actingToken,
    /** Abre a janela do inventário (contêiner + a minha mochila ao lado). */
    open: (ref, opts = {}) => app.inventoryUI?.open(ref, opts),
    close: ref => app.inventoryUI?.close(ref),
    // escrita (servidor valida)
    add: (ref, item, opts = {}) => req('inv.add', { entityId: ref, item, toSlot: opts.toSlot }),
    remove: (ref, itemId, qty) => req('inv.remove', { entityId: ref, itemId, qty }),
    move: (fromRef, toRef, itemId, qty, opts = {}) => req('inv.move', { from: fromRef, to: toRef, itemId, qty, toSlot: opts.toSlot, as: opts.as || actingToken(typeof toRef === 'string' && !toRef.startsWith('actor:') && st.entity(toRef)?.kind !== 'token' ? toRef : fromRef)?.id || null, quiet: opts.quiet }),
    drop: (ref, itemId, qty, position, opts = {}) => req('inv.drop', { entityId: ref, itemId, qty, position, as: opts.as }),
    edit: (ref, itemId, changes) => req('inv.edit', { entityId: ref, itemId, changes }),
    link: (ref, userIds) => req('inv.link', { entityId: ref, userIds }),
    setSlots: (ref, slots) => req('inv.setSlots', { entityId: ref, slots }),
    config: (ref, cfg) => req('inv.config', { entityId: ref, ...cfg }),
    create: (ref, slots = DEFAULT_SLOTS) => req('inv.create', { entityId: ref, slots }),
    steal: (tokenId, targetId, itemId, ok) => req('inv.steal', { tokenId, targetId, itemId, ok }),
    hold: (tokenId, itemId) => req('inv.hold', { tokenId, itemId }),
    stow: tokenId => req('inv.stow', { tokenId }),
    /** Usa um item: o tipo registrado decide (animação/som local) e chama o servidor (ctx.server()). */
    async use(ref, itemId, opts = {}) {
      const item = (get(ref)?.items || []).find(x => x.id === itemId);
      if (!item) throw new Error('O item já não está aí');
      const by = opts.by || (st.entity(ref)?.kind === 'token' ? ref : actingToken(ref)?.id) || null;
      const def = kinds.get(item.kind);
      const ctx = { app, inv: api, ref, entityId: ref, item, by, token: by ? st.entity(by) : null, args: opts.args || {}, server: (args = {}) => req('inv.use', { entityId: ref, itemId, by, args: { ...(opts.args || {}), ...args } }) };
      if (def?.use) return def.use(ctx);
      return ctx.server();
    },
    /** registerKind('fish', { label, icon, use(ctx), useLabel(item, ctx), details(ctx) → elemento }) */
    registerKind(kind, def = {}) {
      const prev = kinds.get(kind) || {};
      kinds.set(kind, { ...prev, ...def });
      if (!KINDS[kind]) KINDS[kind] = { label: def.label || kind, icon: def.icon || '📦', stack: def.stack !== false };
      return kind;
    },
    labelOf: kind => kinds.get(kind)?.label || KINDS[kind]?.label || kind,
    iconOf: kind => kinds.get(kind)?.icon || KINDS[kind]?.icon || '📦',
    /** Painel embutível (aba de inventário do jogador, pacote H): { update(), destroy() } */
    renderPanel: (el, opts = {}) => app.inventoryUI?.renderPanel(el, opts),
  };
  return api;
}
