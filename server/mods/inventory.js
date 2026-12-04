// Pacote I — Inventário (servidor autoritativo).
// Qualquer entidade pode ter `inventory: { slots, items: Item[], locked?, linkedUsers?, maxWeight?, reach?, name? }`
// (token = inventário pessoal; prop = baú, armário, geladeira, porta-malas, caçamba…). O baú/móvel da V3
// (`interact.items`) é migrado na primeira operação. `actor:<id>` = inventário da FICHA (componente "items").
//
// Mensagens (todas com { sceneId }):
//   inv.move   { from, to, itemId, qty?, toSlot?, as? }   mover/empilhar/dividir/reordenar (as = token que age)
//   inv.add    { entityId, item }                          mestre; jogador só no próprio token e tipos naturais
//   inv.remove { entityId, itemId, qty? }                  mestre; jogador no próprio inventário
//   inv.use    { entityId, itemId, by?, args? }            → api.itemHooks[kind](ctx)
//   inv.drop   { entityId, itemId, qty?, position, as? }   larga no chão (saco com o item dentro)
//   inv.edit   { entityId, itemId, changes }               mestre: edita um item
//   inv.link   { entityId, userIds }                       mestre: usuários vinculados (acesso de qualquer lugar)
//   inv.setSlots { entityId, slots }  · inv.config { entityId, slots?, locked?, maxWeight?, reach?, name? } (mestre)
//   inv.create { entityId, slots? }                        mestre: transforma o objeto em contêiner
//   inv.steal  { tokenId, targetId, itemId?, ok? }          furto (perto ≤ 2 m; teste de Ladinagem/Furtividade)
// Regras de acesso (canAccess): mestre; dono do token/objeto; vinculado pelo mestre; perto ≤ 2 m (+ reach) de um
// token seu — exceto se trancado (precisa de chave `kind:'key'` com data.containerId/vehicleId = id do objeto).
// Para outros módulos do servidor: api.inventory = { get, add, remove, count, has, find, take, commit, access }
// e api.itemHooks[kind] = ctx => resultado (ver server/mods/items.js).
import { invOf, isLockedEntity, normItem, placeItem, slotMap, canStack, totalWeight, itemWeight, toSheet, fromSheet, MAX_SLOTS, DEFAULT_SLOTS, REACH, MAX_QTY, KINDS } from '../../public/js/inventory/model.js';

export function register(api) {
  const { handlers, isGM, ownsEntity, ownsActor, applyEntityChanges, sendActorChange, scheduleSave, newId, clone, broadcast, canSeeEntity, postSystem, createEntity } = api;
  const itemHooks = (api.itemHooks ||= {});
  // tipos que o JOGADOR pode criar no próprio inventário — V5 (39): ninguém além do mestre cria itens do nada
  // (colheita e pesca já põem o item pelo servidor, api.inventory.add); um módulo pode liberar um tipo aqui
  const playerAddKinds = (api.playerAddKinds ||= new Set());
  const idFn = () => newId('it');

  // ---------------------------------------------------------------- utilidades
  const sceneOf = (room, sceneId) => {
    const sc = room.state.scenes[sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    return sc;
  };
  const distXZ = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  function sheetPath(room, actor, path) {
    if (typeof path === 'string' && /^[\w.]+$/.test(path)) return path;
    const sys = room.state.systems?.[actor.systemId];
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
  function sheetArray(actor, path) {
    const parts = String(path || 'inventario').split('.');
    if (parts.some(p => !/^\w+$/.test(p))) throw new Error('Caminho de inventário inválido');
    actor.data ||= {};
    let cur = actor.data;
    for (let i = 0; i < parts.length - 1; i++) cur = (cur[parts[i]] ||= {});
    const last = parts[parts.length - 1];
    if (!Array.isArray(cur[last])) cur[last] = [];
    return { arr: cur[last], dataPath: 'data.' + parts.join('.') };
  }

  /** ref = id da entidade | 'actor:<id>' → contêiner resolvido. */
  function resolve(room, sceneId, ref, path) {
    if (typeof ref !== 'string' || !ref) throw new Error('Inventário inválido');
    if (ref.startsWith('actor:')) {
      const actor = room.state.actors[ref.slice(6)];
      if (!actor) throw new Error('Ficha não encontrada');
      return { type: 'actor', actor, ref, path: sheetPath(room, actor, path) };
    }
    const sc = sceneOf(room, sceneId);
    const e = sc.entities[ref];
    if (!e) throw new Error('Objeto não encontrado');
    return { type: 'entity', e, sc, ref, sceneId };
  }

  /** Itens + limites do contêiner (cópia normalizada). */
  function read(c) {
    if (c.type === 'actor') {
      const { arr } = sheetArray(c.actor, c.path);
      return { slots: 999, items: arr.filter(x => x && x.name).map(x => fromSheet(x)), maxWeight: 0, locked: false, linkedUsers: [] };
    }
    const inv = invOf(c.e);
    if (!inv) return { slots: 0, items: [], maxWeight: 0, locked: false, linkedUsers: [], none: true };
    return inv;
  }

  /** Grava a nova lista de itens de uma entidade (migra o baú/móvel da V3). */
  function writeEntity(client, room, c, items, extra = {}) {
    const e = c.e;
    const clean = items.map(it => normItem(it, idFn));
    let changes;
    if (!e.inventory) {
      const inv = invOf(e);
      changes = { inventory: { slots: Math.max(inv?.slots || DEFAULT_SLOTS, clean.length), items: clean, ...(inv?.reach != null ? { reach: inv.reach } : {}), ...(inv?.name ? { name: inv.name } : {}), ...extra } };
      if (Array.isArray(e.interact?.items)) changes['interact.items'] = null;
    } else {
      changes = { 'inventory.items': clean };
      for (const [k, v] of Object.entries(extra)) changes['inventory.' + k] = v;
    }
    applyEntityChanges(client || { user: { id: null } }, room, c.sceneId, e, changes);
  }

  // ---------------------------------------------------------------- acesso
  function tokensOf(client, room, sc) {
    return Object.values(sc.entities).filter(t => t.kind === 'token' && ownsEntity(client, room, t));
  }
  function nearTokens(client, room, c, asId) {
    const e = c.e, sc = c.sc;
    const inv = invOf(e) || {};
    const reach = REACH + (inv.reach ?? (e.kind === 'token' ? 0.3 : 0.6)) + 0.3; // tolerância: tamanho do objeto + rede
    const cands = asId && sc.entities[asId] ? [sc.entities[asId]] : tokensOf(client, room, sc);
    const near = cands.filter(t => t && t.kind === 'token' && t.id !== e.id && ownsEntity(client, room, t)
      && distXZ(t.position, e.position) <= reach && Math.abs((t.position[1] || 0) - (e.position[1] || 0)) <= 2.6);
    // V6 (20): perto, mas do outro lado de uma parede/porta fechada, não alcança (aviso próprio em access)
    if (!api.reach || isGM(client) || !near.length) return near;
    const ok = near.filter(t => !api.reach.blocked(room, c.sceneId, t, e));
    if (!ok.length) c._wallMsg = api.reach.message(api.reach.blocked(room, c.sceneId, near[0], e));
    return ok;
  }
  function hasKeyFor(room, sc, client, e) {
    for (const t of tokensOf(client, room, sc)) {
      for (const it of [...(invOf(t)?.items || []), ...(t.held?.item ? [t.held.item] : [])]) { // V8 (2.4c): a chave na mão também vale
        if (it.kind !== 'key') continue;
        const d = it.data || {};
        if (d.containerId === e.id || d.vehicleId === e.id || (d.master && it.kind === 'key')) return true;
      }
    }
    return false;
  }
  const isLocked = (e, inv) => isLockedEntity(e, inv);

  /** Lança erro (pt-BR) se o cliente não pode mexer neste contêiner. */
  function access(client, room, c, asId = null, mode = 'take') {
    if (isGM(client)) return true;
    if (c.type === 'actor') {
      if (!ownsActor(client, c.actor)) throw new Error('Essa ficha não é sua');
      return true;
    }
    const e = c.e;
    if (e.hidden) throw new Error('Objeto não encontrado');
    const inv = invOf(e);
    if (!inv) throw new Error('Isso não guarda itens');
    const uid = client.user.id;
    // vinculado pelo mestre: VÊ de qualquer distância, mas pega/guarda/usa só a até 2 m (ou dentro do veículo)
    if ((inv.linkedUsers || []).includes(uid)) {
      if (nearTokens(client, room, c, asId).length || tokensOf(client, room, c.sc).some(t => t.vehicleId === e.id)) return true;
      throw new Error('🔗 Vinculado a você — chegue a até 2 m para pegar, guardar ou usar');
    }
    if (e.kind === 'token') {
      if (ownsEntity(client, room, e)) return true;
      if ((e.pose === 'dead' || e.pose === 'sleep') && nearTokens(client, room, c, asId).length) return true; // saquear
      if (mode === 'put' && nearTokens(client, room, c, asId).length) return true; // dar um item a alguém perto
      throw new Error('Esse inventário não é seu');
    }
    if ((e.ownerIds || []).includes(uid)) return true;
    if (isLocked(e, inv) && !hasKeyFor(room, c.sc, client, e)) throw new Error('🔒 Está trancado');
    if (nearTokens(client, room, c, asId).length) return true;
    throw new Error(c._wallMsg || 'Longe demais — chegue a até 2 m');
  }
  /** Só leitura/escrita do PRÓPRIO inventário (remover, adicionar natural). */
  function ownsContainer(client, room, c) {
    if (isGM(client)) return true;
    if (c.type === 'actor') return ownsActor(client, c.actor);
    return c.e.kind === 'token' && ownsEntity(client, room, c.e);
  }

  // ---------------------------------------------------------------- operações básicas (sem permissão)
  /** Tira qty de itemId do contêiner. Retorna o item retirado (com qty) ou lança erro. */
  function take(client, room, c, itemId, qty = null, { commit = true } = {}) {
    if (c.type === 'actor') {
      const before = clone(c.actor);
      const { arr: real, dataPath } = sheetArray(c.actor, c.path);
      const arr = commit ? real : real.map(x => ({ ...x }));
      const i = arr.findIndex(x => x && x.id === itemId);
      if (i < 0) throw new Error('O item já não está aí');
      const have = Math.max(1, Number(arr[i].qtd ?? arr[i].qty ?? 1) || 1);
      const n = Math.max(1, Math.min(have, Math.round(Number(qty) || have)));
      const out = { ...fromSheet(arr[i]), qty: n };
      if (have > n) arr[i].qtd = have - n; else arr.splice(i, 1);
      if (commit) { scheduleSave(room); sendActorChange(room, before, c.actor, { [dataPath]: arr }); }
      return out;
    }
    const inv = read(c);
    const items = inv.items.map(x => ({ ...x }));
    const i = items.findIndex(x => x.id === itemId);
    if (i < 0) throw new Error('O item já não está aí');
    const have = items[i].qty || 1;
    const n = Math.max(1, Math.min(have, Math.round(Number(qty) || have)));
    const out = { ...items[i], qty: n };
    if (have > n) items[i].qty = have - n; else items.splice(i, 1);
    if (commit) writeEntity(client, room, c, items);
    c._items = items;
    return out;
  }

  /** Põe um item no contêiner. Retorna { placed, left, id }. Lança erro se nada couber. */
  function put(client, room, c, item, { toSlot = null, allowPartial = true, items: base = null, commit = true } = {}) {
    const it = normItem(item, idFn);
    if (c.type === 'actor') {
      if (!commit) return { placed: it.qty, left: 0, id: null };
      const before = clone(c.actor);
      const { arr, dataPath } = sheetArray(c.actor, c.path);
      const same = KINDS[it.kind]?.stack && arr.find(x => x && x.name === it.name && (x.vttKind || 'generic') === it.kind && JSON.stringify(x.vttData || {}) === JSON.stringify(it.data || {}) && typeof x.qtd === 'number');
      let id;
      if (same) { same.qtd = Math.min(MAX_QTY, same.qtd + it.qty); id = same.id; }
      else { id = newId('i'); arr.push(toSheet(it, id)); }
      if (commit) { scheduleSave(room); sendActorChange(room, before, c.actor, { [dataPath]: arr }); }
      return { placed: it.qty, left: 0, id };
    }
    const inv = read(c);
    if (inv.none) {
      if (!isGM(client) && client?.user?.id) throw new Error('Isso não guarda itens');
    }
    const cur = base || inv.items;
    const slots = inv.none ? DEFAULT_SLOTS : inv.slots;
    if (inv.maxWeight > 0) {
      const free = inv.maxWeight - totalWeight(cur);
      const w = Number(it.weight) || 0;
      if (w > 0) {
        const fit = Math.floor((free + 1e-6) / w);
        if (fit <= 0) throw new Error('Pesado demais — não cabe mais peso aí');
        if (fit < it.qty) { if (!allowPartial) throw new Error('Pesado demais'); it.qty = fit; }
      }
    }
    const r = placeItem(cur, it, { slots, toSlot, idFn });
    if (!r.placed) throw new Error('Sem espaço — todos os slots estão ocupados');
    if (r.left && !allowPartial) throw new Error('Não cabe tudo');
    if (commit) writeEntity(client, room, c, r.items, inv.none ? { slots } : {});
    c._items = r.items;
    return { placed: r.placed, left: r.left, id: r.id };
  }

  // equipamento ligado a um item (lanterna/óculos): ao tirar o item do token, desequipa
  function unequipIfGear(client, room, c, itemId, movedItem) {
    if (c.type !== 'entity' || c.e.kind !== 'token' || !(c.e.gear || c.e.equipped)) return movedItem;
    const ch = {};
    for (const slot of ['flashlight', 'nvg']) {
      const g = c.e.gear?.[slot];
      if (g?.itemId === itemId) {
        const now = Date.now();
        const life = Math.max(0.1, Number(g.life) || 60) * 60000;
        const battery = g.on && g.onAt ? Math.max(0, (g.battery ?? 0) - (now - g.onAt) / life) : (g.battery ?? 0);
        movedItem = { ...movedItem, data: { ...(movedItem.data || {}), battery: Math.round(battery * 1000) / 1000, ...(slot === 'flashlight' ? { color: g.color, durability: g.durability, range: g.range } : {}) } };
        ch['gear.' + slot] = null;
        if (g.on && g.restore && typeof g.restore === 'object') for (const [k, v] of Object.entries(g.restore)) if (/^[\w.]+$/.test(k)) ch[k] = v;
      }
    }
    // V7 (10): arma empunhada é um estado do item — saiu a última cópia dela do inventário, guarda a arma
    const wid = movedItem?.kind === 'weapon' ? movedItem.data?.weaponId : null;
    const eq = c.e.equipped?.weaponId;
    if (wid && eq && String(eq).replace(/^tpl:/, '') === String(wid).replace(/^tpl:/, '') && !(c._items || invOf(c.e)?.items || []).some(x => x.kind === 'weapon' && String(x.data?.weaponId || '').replace(/^tpl:/, '') === String(wid).replace(/^tpl:/, ''))) ch.equipped = null;
    if (Object.keys(ch).length) applyEntityChanges(client, room, c.sceneId, c.e, ch);
    return movedItem;
  }

  // ---------------------------------------------------------------- handlers
  const rate = new Map(); // cid → [timestamps] (adições de jogadores)
  const limited = (client, n = 30) => {
    const now = Date.now();
    const list = (rate.get(client.cid) || []).filter(t => now - t < 60000);
    list.push(now);
    rate.set(client.cid, list);
    return list.length > n;
  };

  const label = c => (c.type === 'actor' ? `ficha de ${c.actor.name}` : (c.e.inventory?.name || c.e.name || 'um contêiner'));

  // ---- V8 (1.3d): dar um item a OUTRO jogador exige o aceite dele (nada de empurrar item na mochila alheia)
  const offers = new Map(); // id → { id, roomId, client, msg, fromUid, itemId, toId, at, … }
  const OFFER_TTL = 5 * 60 * 1000;
  /** Jogadores (não-mestres) que são donos deste token, menos quem está mandando. */
  function foreignOwners(room, e, client) {
    const ids = new Set([...(e.ownerIds || []), ...(e.actorId ? room.state.actors[e.actorId]?.ownerIds || [] : [])]);
    return [...ids].filter(id => id !== client.user.id && room.state.users?.[id]?.role === 'player');
  }
  function offerMove(client, room, msg, from, to, owners) {
    const src = read(from).items.find(x => x.id === msg.itemId);
    if (!src) throw new Error('O item já não está aí');
    const qty = Math.max(1, Math.min(src.qty || 1, Math.round(Number(msg.qty) || src.qty || 1)));
    const online = [...room.clients].filter(c => !c.isStream && owners.includes(c.user?.id));
    if (!online.length) throw new Error(`${to.e.name || 'O personagem'} está com o jogador offline — não dá para entregar itens agora.`);
    const now = Date.now();
    for (const [k, o] of offers) if (now - o.at > OFFER_TTL || (o.roomId === room.state.id && o.fromUid === client.user.id && o.itemId === msg.itemId && o.toId === to.e.id)) offers.delete(k);
    if ([...offers.values()].filter(o => o.roomId === room.state.id && o.fromUid === client.user.id).length >= 6) throw new Error('Você já tem ofertas demais aguardando resposta.');
    const fromName = (from.type === 'entity' && from.e.kind === 'token' ? from.e.name : null) || client.user.name;
    const o = { id: newId('of'), at: now, roomId: room.state.id, client, fromUid: client.user.id, itemId: msg.itemId, toId: to.e.id, owners, fromName, toName: to.e.name || 'um personagem', name: src.name, icon: src.icon || '', qty,
      msg: { sceneId: msg.sceneId, from: msg.from, fromPath: msg.fromPath, to: msg.to, toPath: msg.toPath, itemId: msg.itemId, qty, toSlot: msg.toSlot, as: msg.as, quiet: true } };
    offers.set(o.id, o);
    for (const c of online) api.send?.(c, { t: 'inv.offer', offer: { id: o.id, fromName, toName: o.toName, name: o.name, icon: o.icon, qty } });
    return { ok: true, pending: true, moved: 0, left: 0, offerId: o.id };
  }
  const moveImpl = (client, room, msg, offered = false) => {
    const from = resolve(room, msg.sceneId, msg.from, msg.fromPath);
    const to = resolve(room, msg.sceneId, msg.to, msg.toPath);
    access(client, room, from, msg.as);
    access(client, room, to, msg.as, from.type === 'entity' && to.type === 'entity' && from.e === to.e ? 'take' : 'put');
    if (!offered && !isGM(client) && to.type === 'entity' && to.e.kind === 'token' && !(from.type === 'entity' && from.e === to.e) && !ownsEntity(client, room, to.e)) {
      const owners = foreignOwners(room, to.e, client);
      if (owners.length) return offerMove(client, room, msg, from, to, owners);
    }
    const toSlot = Number.isInteger(msg.toSlot) && msg.toSlot >= 0 && msg.toSlot < MAX_SLOTS ? msg.toSlot : null;
    // mesmo contêiner: reordenar / dividir / juntar pilhas
    if (from.type === 'entity' && to.type === 'entity' && from.e === to.e) {
      if (toSlot == null) return { ok: true };
      const inv = read(from);
      const items = inv.items.map(x => ({ ...x }));
      const at = slotMap(items, inv.slots);
      const cur = items.find(x => x.id === msg.itemId);
      if (!cur) throw new Error('O item já não está aí');
      const curSlot = at.indexOf(at.find(x => x && x.id === cur.id));
      const occ = at[toSlot] ? items.find(x => x.id === at[toSlot].id) : null;
      const qty = Math.max(1, Math.min(cur.qty, Math.round(Number(msg.qty) || cur.qty)));
      if (occ === cur || toSlot >= inv.slots) return { ok: true };
      if (occ && canStack(occ, cur)) {
        occ.qty = Math.min(MAX_QTY, occ.qty + qty);
        if (qty >= cur.qty) items.splice(items.indexOf(cur), 1); else cur.qty -= qty;
      } else if (!occ && qty < cur.qty) {
        cur.qty -= qty;
        items.push({ ...cur, id: idFn(), qty, slot: toSlot });
      } else {
        // fixa a posição de todos (os sem slot passam a ter) e troca
        at.forEach((x, i) => { if (x) { const it = items.find(y => y.id === x.id); if (it) it.slot = i; } });
        if (occ) occ.slot = curSlot;
        cur.slot = toSlot;
      }
      writeEntity(client, room, from, items);
      return { ok: true };
    }
    if (from.type === 'actor' && to.type === 'actor' && from.actor === to.actor) return { ok: true };
    // contêineres diferentes: 1) quanto cabe no destino (sem gravar)  2) tira da origem  3) põe no destino
    const src = read(from).items.find(x => x.id === msg.itemId);
    if (!src) throw new Error('O item já não está aí');
    const want = Math.max(1, Math.min(src.qty || 1, Math.round(Number(msg.qty) || src.qty || 1)));
    const placed = to.type === 'actor' ? want : put(client, room, to, { ...src, qty: want }, { toSlot, commit: false }).placed;
    let moved = take(client, room, from, msg.itemId, placed);
    if (from.type === 'entity') {
      moved = unequipIfGear(client, room, from, msg.itemId, moved);
      if (from.e.inventory?.dropped && !(from.e.inventory.items || []).length) deleteEntity(room, from.sceneId, from.e.id);
    }
    put(client, room, to, moved, { toSlot });
    // registro no chat quando alguém pega de um contêiner que não é seu
    const fromOther = from.type === 'entity' && from.e.kind !== 'token' && !from.e.inventory?.dropped && to.type === 'entity' && to.e.kind === 'token';
    if (fromOther && !msg.quiet) postSystem(room, `🎒 ${to.e.name || 'Alguém'} pegou ${placed > 1 ? placed + '× ' : ''}${moved.icon || ''} ${moved.name} (${label(from)}).`, client.user.id);
    return { ok: true, moved: placed, left: want - placed };
  };
  handlers['inv.move'] = (client, room, msg) => moveImpl(client, room, msg, false);

  // o destinatário responde à oferta: { offerId, accept }
  handlers['inv.accept'] = (client, room, msg) => {
    const o = offers.get(msg.offerId);
    if (!o || o.roomId !== room.state.id) throw new Error('A oferta já foi resolvida');
    if (!o.owners.includes(client.user.id)) throw new Error('Esta oferta não é para você');
    offers.delete(o.id);
    const tell = (ok, note) => {
      if ([...room.clients].includes(o.client)) api.send?.(o.client, { t: 'inv.offerResult', accepted: ok, name: o.name, toName: o.toName, note: note || null });
      for (const c of room.clients) if (c !== client && o.owners.includes(c.user?.id)) api.send?.(c, { t: 'inv.offerClosed', id: o.id });
    };
    if (!msg.accept) { tell(false); return { ok: true, accepted: false }; }
    if (Date.now() - o.at > OFFER_TTL) { tell(false, 'A oferta expirou.'); throw new Error('A oferta expirou'); }
    if (![...room.clients].includes(o.client)) throw new Error('Quem ofereceu saiu da mesa');
    try {
      const r = moveImpl(o.client, room, o.msg, true);
      tell(true);
      postSystem(room, `🎁 ${o.fromName} deu ${o.qty > 1 ? o.qty + '× ' : ''}${o.icon} ${o.name} para ${o.toName}.`, o.fromUid);
      return { ok: true, accepted: true, moved: r.moved };
    } catch (err) { tell(false, err.message); throw err; }
  };

  handlers['inv.add'] = (client, room, msg) => {
    const c = resolve(room, msg.sceneId, msg.entityId, msg.path);
    const item = normItem(msg.item, idFn);
    if (!isGM(client)) {
      if (!ownsContainer(client, room, c)) throw new Error('Apenas o mestre pode criar itens aqui');
      if (!playerAddKinds.has(item.kind)) throw new Error('Apenas o mestre pode criar este tipo de item');
      if (item.qty > 20 || limited(client)) throw new Error('Calma — itens demais de uma vez');
    }
    const r = put(client, room, c, item, { toSlot: Number.isInteger(msg.toSlot) ? msg.toSlot : null, allowPartial: true });
    if (r.left && isGM(client) && c.type === 'entity' && msg.grow !== false) {
      // mestre: cresce os slots para caber
      const inv = read(c);
      const slots = Math.min(MAX_SLOTS, inv.slots + 1);
      if (slots > inv.slots) { applyEntityChanges(client, room, c.sceneId, c.e, { 'inventory.slots': slots }); put(client, room, c, { ...item, qty: r.left }); return { ok: true, id: r.id, left: 0 }; }
    }
    return { ok: true, id: r.id, left: r.left };
  };

  handlers['inv.remove'] = (client, room, msg) => {
    const c = resolve(room, msg.sceneId, msg.entityId, msg.path);
    if (!ownsContainer(client, room, c)) throw new Error('Sem permissão para descartar daqui');
    let it = take(client, room, c, msg.itemId, msg.qty);
    it = unequipIfGear(client, room, c, msg.itemId, it);
    return { ok: true, removed: it.qty };
  };

  handlers['inv.edit'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre pode editar itens');
    const c = resolve(room, msg.sceneId, msg.entityId);
    if (c.type !== 'entity') throw new Error('Edite itens da ficha pela própria ficha');
    const inv = read(c);
    const items = inv.items.map(x => ({ ...x }));
    const i = items.findIndex(x => x.id === msg.itemId);
    if (i < 0) throw new Error('Item não encontrado');
    const ch = msg.changes || {};
    const next = { ...items[i] };
    for (const k of ['kind', 'name', 'icon', 'qty', 'weight', 'desc']) if (k in ch) next[k] = ch[k];
    if ('data' in ch) next.data = ch.data;
    if (ch.weight === null || ch.weight === '') delete next.weight;
    items[i] = normItem(next, idFn);
    writeEntity(client, room, c, items);
    return { ok: true };
  };

  handlers['inv.use'] = (client, room, msg) => {
    const c = resolve(room, msg.sceneId, msg.entityId, msg.path);
    access(client, room, c, msg.by);
    const inv = read(c);
    const item = inv.items.find(x => x.id === msg.itemId);
    if (!item) throw new Error('O item já não está aí');
    const hook = itemHooks[item.kind];
    if (!hook) throw new Error('Este item não tem um uso automático');
    const sc = room.state.scenes[msg.sceneId];
    let token = msg.by ? sc?.entities[msg.by] : null;
    if (!token && c.type === 'entity' && c.e.kind === 'token') token = c.e;
    if (token && (token.kind !== 'token' || (!isGM(client) && !ownsEntity(client, room, token)))) throw new Error('Você não controla este token');
    const ctx = {
      client, room, sceneId: msg.sceneId, container: c, entity: c.e || null, actorOf: t => (t?.actorId ? room.state.actors[t.actorId] : null),
      token, item, args: msg.args || {}, gm: isGM(client), api, inventory: api.inventory,
      consume: (n = 1) => take(client, room, c, item.id, n),
      giveBack: it => put(client, room, c, it),
      updateItem: data => { const items = read(c).items.map(x => (x.id === item.id ? normItem({ ...x, data: { ...(x.data || {}), ...data } }, idFn) : x)); if (c.type === 'entity') writeEntity(client, room, c, items); },
      say: text => postSystem(room, text, client.user.id),
    };
    const r = hook(ctx);
    return r ?? { ok: true };
  };

  handlers['inv.drop'] = (client, room, msg) => {
    const c = resolve(room, msg.sceneId, msg.entityId, msg.path);
    access(client, room, c, msg.as);
    const p = Array.isArray(msg.position) && msg.position.length === 3 && msg.position.every(n => Number.isFinite(Number(n))) ? msg.position.map(Number) : null;
    const sc = sceneOf(room, msg.sceneId);
    const near = c.type === 'entity' ? (c.e.kind === 'token' ? c.e : nearTokens(client, room, c, msg.as)[0]) : tokensOf(client, room, sc)[0];
    if (!p && !near) throw new Error('Onde largar?');
    const pos = p || near.position.slice();
    if (!isGM(client) && near && distXZ(near.position, pos) > 3.5) throw new Error('Longe demais');
    // V8 (2.4b): já existe um saquinho largado a ≤ 0,4 m → junta nele (uma entidade só; a vista vira pilha quando há mais de 1 item)
    const pile = Object.values(sc.entities).find(x => x.kind === 'prop' && x.primitive === 'pack:sack' && x.inventory?.dropped && !x.hidden && x.id !== c.e?.id
      && distXZ(x.position, pos) <= 0.4 && Math.abs((x.position[1] || 0) - (pos[1] || 0)) <= 0.7 && (x.inventory.items || []).length < 12);
    if (pile) {
      const pc = { type: 'entity', e: pile, sc, sceneId: msg.sceneId, ref: pile.id };
      try {
        const src = read(c).items.find(x => x.id === msg.itemId);
        if (!src) throw new Error('O item já não está aí');
        const want = Math.max(1, Math.min(src.qty || 1, Math.round(Number(msg.qty) || src.qty || 1)));
        const pinv = read(pc);
        if (pinv.slots <= pinv.items.length) applyEntityChanges(client, room, msg.sceneId, pile, { 'inventory.slots': Math.min(MAX_SLOTS, pinv.items.length + 2) });
        put(client, room, pc, { ...src, qty: want, slot: undefined }, { commit: false }); // sonda: cabe? (lança se não)
        let moved = take(client, room, c, msg.itemId, msg.qty);
        moved = unequipIfGear(client, room, c, msg.itemId, moved);
        const { slot: _s, ...mrest } = moved;
        put(client, room, pc, mrest);
        const nItems = read(pc).items.length;
        applyEntityChanges(client, room, msg.sceneId, pile, { name: nItems > 1 ? `🎒 Itens largados (${nItems})` : `${mrest.icon || ''} ${mrest.name}`.trim() });
        return { ok: true, id: pile.id, merged: true };
      } catch (err) { if (/já não está/.test(err.message)) throw err; /* sem espaço na pilha: cai no saquinho novo */ }
    }
    let it = take(client, room, c, msg.itemId, msg.qty);
    it = unequipIfGear(client, room, c, msg.itemId, it);
    const { slot, ...rest } = it;
    const e = createEntity('prop', {
      name: `${it.icon || ''} ${it.name}`.trim(), primitive: 'pack:sack', position: pos, rotation: [0, Math.random() * 6.28, 0], scale: [0.5, 0.5, 0.5], collider: 'none',
      inventory: { slots: 4, items: [{ ...rest, id: idFn() }], dropped: true },
    });
    e.id = newId('e');
    sc.entities[e.id] = e;
    scheduleSave(room);
    broadcast(room, null, cl => ((isGM(cl) || msg.sceneId === room.state.activeSceneId) && canSeeEntity(cl, e) ? { t: 'entity.created', sceneId: msg.sceneId, entity: e, by: client.user.id } : null));
    return { ok: true, id: e.id };
  };

  function deleteEntity(room, sceneId, id) {
    const sc = room.state.scenes[sceneId];
    const e = sc?.entities[id];
    if (!e) return;
    delete sc.entities[id];
    scheduleSave(room);
    broadcast(room, null, cl => (canSeeEntity(cl, e) ? { t: 'entity.deleted', sceneId, ids: [id] } : null));
  }

  handlers['inv.link'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre pode vincular');
    const c = resolve(room, msg.sceneId, msg.entityId);
    if (c.type !== 'entity') throw new Error('Inválido');
    const ids = (Array.isArray(msg.userIds) ? msg.userIds : []).filter(u => typeof u === 'string' && room.state.users[u]).slice(0, 40);
    if (!c.e.inventory) writeEntity(client, room, c, read(c).items, { linkedUsers: ids });
    else applyEntityChanges(client, room, c.sceneId, c.e, { 'inventory.linkedUsers': ids });
    return { ok: true };
  };

  function config(client, room, msg, allowed) {
    if (!isGM(client)) throw new Error('Apenas o mestre pode configurar o inventário');
    const c = resolve(room, msg.sceneId, msg.entityId);
    if (c.type !== 'entity') throw new Error('Inválido');
    const inv = read(c);
    const ch = {};
    if (allowed.includes('slots') && msg.slots != null) {
      const s = Math.round(Number(msg.slots));
      if (!Number.isFinite(s) || s < 1 || s > MAX_SLOTS) throw new Error(`Slots: de 1 a ${MAX_SLOTS}`);
      if (s < inv.items.length) throw new Error(`Há ${inv.items.length} pilhas aí — esvazie antes de reduzir para ${s}`);
      ch.slots = s;
    }
    if (allowed.includes('locked') && msg.locked != null) ch.locked = !!msg.locked;
    if (allowed.includes('maxWeight') && msg.maxWeight != null) ch.maxWeight = Math.max(0, Math.min(100000, Number(msg.maxWeight) || 0));
    if (allowed.includes('reach') && msg.reach != null) ch.reach = Math.max(0, Math.min(20, Number(msg.reach) || 0));
    if (allowed.includes('name') && msg.name != null) ch.name = String(msg.name).slice(0, 60) || null;
    if (!c.e.inventory) { writeEntity(client, room, c, inv.items, ch); return { ok: true }; }
    const changes = {};
    for (const [k, v] of Object.entries(ch)) changes['inventory.' + k] = v;
    // itens com slot além do novo limite voltam para o fluxo
    if (ch.slots) changes['inventory.items'] = inv.items.map(x => (Number.isInteger(x.slot) && x.slot >= ch.slots ? (({ slot, ...r }) => r)(x) : x));
    if (Object.keys(changes).length) applyEntityChanges(client, room, c.sceneId, c.e, changes);
    return { ok: true };
  }
  handlers['inv.setSlots'] = (client, room, msg) => config(client, room, msg, ['slots']);
  handlers['inv.config'] = (client, room, msg) => config(client, room, msg, ['slots', 'locked', 'maxWeight', 'reach', 'name']);
  handlers['inv.create'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const c = resolve(room, msg.sceneId, msg.entityId);
    if (c.type !== 'entity') throw new Error('Inválido');
    if (c.e.inventory) return { ok: true };
    const s = Math.max(1, Math.min(MAX_SLOTS, Math.round(Number(msg.slots) || DEFAULT_SLOTS)));
    writeEntity(client, room, c, read(c).items, { slots: Math.max(s, read(c).items.length) });
    return { ok: true };
  };

  // furto: perto do alvo (≤ 2 m); o teste (K) vem do cliente ou o servidor rola uma disputa simples
  handlers['inv.steal'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const me = sc.entities[msg.tokenId], tg = sc.entities[msg.targetId];
    if (!me || me.kind !== 'token' || (!isGM(client) && !ownsEntity(client, room, me))) throw new Error('Você não controla este token');
    if (!tg || tg.kind !== 'token' || tg.id === me.id) throw new Error('Alvo inválido');
    if (!isGM(client) && distXZ(me.position, tg.position) > REACH + 0.5) throw new Error('Longe demais — chegue a até 2 m');
    const items = invOf(tg)?.items || [];
    if (!items.length) throw new Error(`${tg.name || 'Ele(a)'} não tem nada no inventário`);
    const pick = items.find(x => x.id === msg.itemId) || items[Math.floor(Math.random() * items.length)];
    let ok, text;
    if (typeof msg.ok === 'boolean') { ok = msg.ok; text = ok ? 'passou no teste' : 'falhou no teste'; }
    else {
      const a = 1 + Math.floor(Math.random() * 20), b = 1 + Math.floor(Math.random() * 20) + 2;
      ok = a > b; text = `${a} × ${b}`;
    }
    if (!ok) {
      postSystem(room, `🫳 ${me.name || 'Alguém'} tentou furtar ${tg.name || 'alguém'} e foi notado(a)! (${text})`, client.user.id);
      return { ok: false };
    }
    const from = { type: 'entity', e: tg, sc, sceneId: msg.sceneId, ref: tg.id };
    const to = { type: 'entity', e: me, sc, sceneId: msg.sceneId, ref: me.id };
    let it = take(client, room, from, pick.id, 1, { commit: false });
    put(client, room, to, it, { commit: false }); // valida espaço antes de gravar
    take(client, room, from, pick.id, 1);
    it = unequipIfGear(client, room, from, pick.id, it);
    put(client, room, to, it);
    const out = { id: newId('m'), ts: Date.now(), userId: client.user.id, type: 'system', text: `🫳 ${me.name || 'Alguém'} furtou ${it.icon || ''} ${it.name} de ${tg.name || 'alguém'} (${text}) — só você e o mestre veem.`, speaker: { name: '⚙️' }, rollMode: 'self', whisper: [client.user.id] };
    room.state.chat.push(out);
    broadcast(room, null, cl => (isGM(cl) || cl.user.id === client.user.id ? { t: 'chat.message', message: out } : null));
    return { ok: true, item: it.name };
  };

  // ---------------------------------------------------------------- na mão (token.held do pacote B)
  const controlTok = (client, room, sc, id) => {
    const t = sc.entities[id];
    if (!t || t.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && (!ownsEntity(client, room, t) || t.locked)) throw new Error('Você não controla este token');
    return t;
  };
  handlers['inv.hold'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const t = controlTok(client, room, sc, msg.tokenId);
    if (t.held) throw new Error('Mãos ocupadas — guarde o que está segurando');
    const c = { type: 'entity', e: t, sc, sceneId: msg.sceneId, ref: t.id };
    let it = take(client, room, c, msg.itemId, 1);
    it = unequipIfGear(client, room, c, msg.itemId, it);
    const { slot, ...item } = it;
    const held = { name: it.name, icon: it.icon || '📦', entity: it.data?.prop || null, left: it.data?.left ?? 1, item };
    const cons = it.data?.consumable || (['food', 'fruit'].includes(it.kind) ? { kind: 'food', bites: 2 } : it.kind === 'drink' ? { kind: 'drink', bites: 3 } : null);
    if (cons) held.consumable = { kind: cons.kind === 'drink' ? 'drink' : 'food', bites: Math.max(1, Math.min(12, Number(cons.bites) || 2)), heal: cons.heal ? String(cons.heal).slice(0, 40) : (it.data?.heal ? String(it.data.heal).slice(0, 40) : null) };
    applyEntityChanges(client, room, msg.sceneId, t, { held });
    return { ok: true };
  };
  handlers['inv.stow'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const t = controlTok(client, room, sc, msg.tokenId);
    const held = t.held;
    if (!held) throw new Error('Nada na mão');
    // V8 (2.4a): sacola/objeto com itens dentro não cabe na mochila (os dados aninhados se perderiam) — solte ou esvazie antes
    if (held.entity?.inventory?.items?.length) throw new Error('🛍️ Esta sacola tem itens dentro — largue-a (ou esvazie) em vez de guardá-la na mochila.');
    const c = { type: 'entity', e: t, sc, sceneId: msg.sceneId, ref: t.id };
    const base = held.item ? { ...held.item, qty: 1 } : { name: held.name, icon: held.icon, qty: 1, ...(held.weight > 0 ? { weight: held.weight } : {}) /* V6 (11): peso estimado (mods/stow.js) */, data: { ...(held.entity ? { prop: held.entity } : {}), ...(held.consumable ? { consumable: held.consumable } : {}) } };
    if (held.left != null && held.left < 1) base.data = { ...(base.data || {}), left: held.left };
    if (!invOf(t)) applyEntityChanges(client, room, msg.sceneId, t, { inventory: { slots: DEFAULT_SLOTS, items: [] } });
    put(client, room, c, base);
    const ch = { held: null };
    if (held.lightFromItem) ch.light = null;
    applyEntityChanges(client, room, msg.sceneId, t, ch);
    return { ok: true };
  };

  // ---------------------------------------------------------------- API para outros módulos do servidor
  const ctxFor = (room, sceneId, id) => { try { return resolve(room, sceneId, id); } catch { return null; } };
  const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };
  api.inventory = {
    /** inventário normalizado (ou null) de uma entidade / 'actor:<id>' */
    get: (room, sceneId, id) => { const c = ctxFor(room, sceneId, id); return c ? read(c) : null; },
    /** adiciona sem checar permissão (servidor) → { placed, left, id } */
    add: (room, sceneId, id, item, client = SYS) => { const c = resolve(room, sceneId, id); return put(client, room, c, item); },
    /** remove qty de um item (id ou predicado) → item removido ou null */
    remove: (room, sceneId, id, itemIdOrPred, qty = 1, client = SYS) => {
      const c = resolve(room, sceneId, id);
      const items = read(c).items;
      const it = typeof itemIdOrPred === 'function' ? items.find(itemIdOrPred) : items.find(x => x.id === itemIdOrPred);
      if (!it) return null;
      let out = take(client, room, c, it.id, qty);
      out = unequipIfGear(client, room, c, it.id, out);
      return out;
    },
    count: (room, sceneId, id, pred = () => true) => (api.inventory.get(room, sceneId, id)?.items || []).filter(pred).reduce((s, x) => s + (x.qty || 1), 0),
    has: (room, sceneId, id, pred) => (api.inventory.get(room, sceneId, id)?.items || []).some(pred),
    find: (room, sceneId, id, pred) => (api.inventory.get(room, sceneId, id)?.items || []).find(pred) || null,
    /** grava uma lista inteira (cuidado: sobrescreve) */
    commit: (room, sceneId, id, items, client = SYS) => { const c = resolve(room, sceneId, id); if (c.type !== 'entity') throw new Error('Só entidades'); writeEntity(client, room, c, items); },
    /** lança erro se o cliente não pode acessar (mesma regra das mensagens inv.*) */
    access: (client, room, sceneId, id, asId) => access(client, room, resolve(room, sceneId, id), asId),
    resolve, read, take, put, unequipIfGear, normItem, totalWeight, itemWeight,
  };
}
