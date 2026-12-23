// V6 (11) — guardar na mochila o que se pega do cenário, num passo só e com aviso claro.
//   inv.pickStow { sceneId, tokenId, propId, meta:{ name, icon, consumable, weight } }
//     pega o objeto do chão e põe DIRETO na mochila (inventário do token, pacote I). Tudo ou nada: se não couber
//     (espaço/peso) o objeto continua no chão e a resposta diz por quê. Saquinho largado (inventory.dropped) entra
//     item por item (o que não couber fica no saquinho).
// O servidor confere: dono do token (não travado, vivo), objeto pegável (não oculto/travado/noPickup, ninguém
// carregando, pequeno o bastante segundo o cliente), distância ≤ 3,2 m e parede no meio (guarda do server/mods/reach.js).
// O "guardar o que está na mão" continua sendo inv.stow (server/mods/inventory.js); aqui ele ganha o peso estimado.

import { hydrantFixed } from '../../public/js/firewater/model.js';

const REACH = 3.2;

export function register(api) {
  const { handlers, broadcast, isGM, ownsEntity, canSeeEntity, scheduleSave, clone, isDeadToken } = api;
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const str = (v, n, d = '') => (v == null ? d : String(v).slice(0, n));
  const weightOf = w => { const n = Number(w); return Number.isFinite(n) && n > 0 ? Math.round(Math.min(30, Math.max(0.05, n)) * 100) / 100 : 0; };
  const cleanCons = c => (c && typeof c === 'object' ? { kind: c.kind === 'drink' ? 'drink' : 'food', bites: Math.max(1, Math.min(12, Number(c.bites) || 2)), heal: c.heal ? String(c.heal).slice(0, 40) : null } : null);

  function deleteIn(room, sceneId, ids) {
    const sc = room.state.scenes[sceneId];
    const removed = ids.map(id => sc.entities[id]).filter(Boolean);
    for (const e of removed) delete sc.entities[e.id];
    scheduleSave(room);
    broadcast(room, null, c => {
      const vis = removed.filter(e => canSeeEntity(c, e) || isGM(c)).map(e => e.id);
      return vis.length ? { t: 'entity.deleted', sceneId, ids: vis } : null;
    });
  }
  /** Mensagem do inventário → aviso de mochila cheia. */
  const full = (err, inv) => {
    const m = String(err?.message || err || '');
    if (/espa[cç]o|slots/i.test(m)) return `🎒 Não cabe: a mochila está cheia (${inv.items.length}/${inv.slots} espaços). Largue ou use algo antes.`;
    if (/peso|pesado/i.test(m)) return `🎒 Não cabe: pesado demais para a mochila (limite ${inv.maxWeight} kg).`;
    return '🎒 Não deu para guardar: ' + m;
  };

  handlers['inv.pickStow'] = (client, room, msg) => {
    const I = api.inventory;
    if (!I) throw new Error('O inventário não está instalado');
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    const gm = isGM(client);
    if (!gm && (!ownsEntity(client, room, tok) || tok.locked)) throw new Error('Você não controla este token');
    if (!gm && isDeadToken?.(room, tok)) throw new Error('☠️ Morto não pega nada.');
    const p = sc.entities[msg.propId];
    if (!p || p.kind !== 'prop') throw new Error('Objeto não encontrado');
    if (!gm && (p.hidden || p.locked || p.noPickup || p.groupId || p.primitive === 'stairs')) throw new Error('Não dá para pegar isso');
    const it = p.interact?.type;
    if (!p.inventory?.dropped && it && !['none', 'destructible', 'custom'].includes(it)) throw new Error('Isso não vai na mochila');
    if (Object.values(sc.entities).some(t => t.kind === 'token' && t.carry?.id === p.id)) throw new Error('Alguém está carregando isso');
    if (!p.inventory?.dropped && p.inventory?.items?.length) throw new Error('🛍️ Esta sacola tem itens dentro — pegue-a nas mãos (E) em vez de guardá-la na mochila, ou esvazie-a antes.'); // V8 (2.4a)
    if (!gm && flat(tok.position, p.position) > REACH) throw new Error('Longe demais — chegue mais perto (até 3 m)');
    if (hydrantFixed(p)) throw new Error('💥 Está preso ao cano da rua — não dá para levar.'); // V9 (3.2d)
    if (!I.get(room, msg.sceneId, tok.id)) I.commit(room, msg.sceneId, tok.id, [], client); // token sem mochila ainda: cria vazia
    const bag = I.get(room, msg.sceneId, tok.id);
    // saquinho largado: item por item
    if (p.inventory?.dropped && Array.isArray(p.inventory.items)) {
      const left = [];
      let placed = 0, err = null;
      for (const x of p.inventory.items) {
        try {
          const r = I.add(room, msg.sceneId, tok.id, { ...clone(x), slot: undefined }, client);
          placed += r.placed || 0;
          if (r.left) left.push({ ...clone(x), qty: r.left });
        } catch (e) { err ||= e; left.push(clone(x)); }
      }
      if (!placed) throw new Error(full(err || 'Sem espaço', bag));
      if (left.length) I.commit(room, msg.sceneId, p.id, left, client);
      else deleteIn(room, msg.sceneId, [p.id]);
      return { ok: true, placed, left: left.length, bag: I.get(room, msg.sceneId, tok.id) && summary(room, msg.sceneId, tok.id) };
    }
    const meta = msg.meta && typeof msg.meta === 'object' ? msg.meta : {};
    const hyd = api.firewater?.hydrantSnap?.(p); // V9 (3.2d): hidrante instalado → na mochila vai solto e fica o cano
    const snap = clone(p);
    delete snap.id; delete snap.position;
    if (hyd) snap.hydrant = { is: true, loose: true };
    const comps = Object.values(sc.entities).filter(x => x.companionOf === p.id);
    const cons = cleanCons(meta.consumable);
    const item = {
      kind: cons ? (cons.kind === 'drink' ? 'drink' : 'food') : 'generic',
      name: str(meta.name || p.name, 80, 'Objeto'), icon: str(meta.icon, 16, '📦'), qty: 1,
      data: { prop: snap, ...(cons ? { consumable: cons } : {}), ...(comps.length ? { companions: comps.map(x => { const c = clone(x); delete c.id; c.offset = [x.position[0] - p.position[0], x.position[1] - p.position[1], x.position[2] - p.position[2]]; return c; }) } : {}) },
    };
    const w = weightOf(meta.weight);
    if (w) item.weight = w;
    let r;
    try { r = I.add(room, msg.sceneId, tok.id, item, client); } catch (e) { throw new Error(full(e, bag)); }
    if (!r?.placed) throw new Error(full('Sem espaço', bag));
    deleteIn(room, msg.sceneId, [p.id, ...comps.map(x => x.id)]);
    if (hyd) api.firewater.uninstall(room, msg.sceneId, hyd);
    return { ok: true, placed: 1, id: r.id, name: item.name, bag: summary(room, msg.sceneId, tok.id) };
  };

  /** { used, slots, weight, maxWeight } da mochila (para o aviso do cliente). */
  function summary(room, sceneId, id) {
    const b = api.inventory.get(room, sceneId, id);
    if (!b) return null;
    return { used: b.items.length, slots: b.slots, weight: Math.round(api.inventory.totalWeight(b.items) * 10) / 10, maxWeight: b.maxWeight || 0 };
  }

  // "Pegar" (actions.pickUp): o objeto na mão guarda o peso estimado pelo cliente (só o servidor usa, ao guardar)
  const origPick = handlers['actions.pickUp'];
  if (origPick) handlers['actions.pickUp'] = (client, room, msg) => {
    const r = origPick(client, room, msg);
    const t = room.state.scenes[msg.sceneId]?.entities?.[msg.tokenId];
    const w = weightOf(msg.meta?.weight);
    if (t?.held && !t.held.item && w) t.held.weight = w;
    return r;
  };

  // guardar o que está na mão (inv.stow): o objeto pego do chão leva o peso estimado; resposta com o resumo da mochila
  const origStow = handlers['inv.stow'];
  if (origStow) handlers['inv.stow'] = (client, room, msg) => {
    const t = room.state.scenes[msg.sceneId]?.entities?.[msg.tokenId];
    const bag = t && api.inventory?.get(room, msg.sceneId, t.id);
    if (t?.held && !t.held.item && !t.held.weight) { const w = weightOf(msg.weight); if (w) t.held.weight = w; }
    let r;
    try { r = origStow(client, room, msg); } catch (e) { throw new Error(bag ? full(e, bag) : e.message); }
    return { ...(r || {}), bag: t ? summary(room, msg.sceneId, t.id) : null };
  };
}
