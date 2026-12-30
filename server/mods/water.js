// Pacote D — Água v2 e pesca (servidor).
//  - Token: campo `fishing` ({ state, at, t, w, p } | null) que o DONO pode alterar (linha/boia vistas por todos).
//  - Pesca autoritativa: o peixe é sorteado AQUI na fisgada (water.fish.bite) e só entra no inventário ao
//    terminar o minigame (water.fish.land), com tempo mínimo e prazo; peixe = item `ingredient` (pacote I).
//  - Vara de pesca: item `fishing_rod` (data.tool = 'fishing_rod'); o mestre dá (water.rod.give) ou o jogador
//    pega a vara do chão/catálogo (water.rod.take, a até 2,5 m).
// Mensagens: water.fish.bite { sceneId, tokenId, waterId } → { power, speed, hint }
//            (V9: a melhor isca da mochila é gasta, 1 por mordida → a resposta traz { bait: { name, left } })
//            water.fish.land { sceneId, tokenId } → { catch, item, placed }
//            water.fish.lost { sceneId, tokenId } · water.rod.give { sceneId, tokenId } · water.rod.take { sceneId, tokenId, propId }
import { rollFish, catchItem, kindOfWater, bestBait, ROD_ITEM, RARITY, fmtKg } from '../../public/js/water/fishData.js';

const STATES = new Set(['cast', 'wait', 'bite', 'reel']);
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

export async function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, permissionHooks, PLAYER_TOKEN_KEYS, broadcast, canSeeEntity, scheduleSave, newId, createEntity, postSystem } = api;
  if (!PLAYER_TOKEN_KEYS.includes('fishing')) PLAYER_TOKEN_KEYS.push('fishing');
  // a vara como tipo de item conhecido do inventário (sem isso o modelo do pacote I a trata como "generic")
  try {
    const model = await import('../../public/js/inventory/model.js');
    model.KINDS.fishing_rod ||= { label: 'Vara de pesca', icon: '🎣', stack: false };
  } catch { /* sem pacote de inventário */ }

  // campo `fishing`: só formatos válidos e pequenos
  permissionHooks.push((client, room, e, changes) => {
    if (e?.kind !== 'token' || !changes) return undefined;
    for (const k of Object.keys(changes)) {
      if (!k.startsWith('fishing.')) continue;
      if (k !== 'fishing.p' || !e.fishing || !Number.isFinite(Number(changes[k]))) return false;
      changes[k] = Math.max(0, Math.min(1, Number(changes[k])));
    }
    if (!('fishing' in changes)) return undefined;
    const f = changes.fishing;
    if (f === null || f === undefined) { changes.fishing = null; return undefined; }
    if (typeof f !== 'object' || !STATES.has(f.state)) return false;
    const at = Array.isArray(f.at) && f.at.length === 3 && f.at.every(v => Number.isFinite(Number(v))) ? f.at.map(v => Math.round(Number(v) * 100) / 100) : null;
    if (!at) return false;
    if (Math.hypot(at[0] - e.position[0], at[2] - e.position[2]) > 25) return false;
    changes.fishing = { state: f.state, at, t: num(f.t, Date.now()), w: String(f.w || '').slice(0, 40), p: Math.max(0, Math.min(1, num(f.p, 0))) };
    return undefined;
  });

  const pending = new Map(); // room|token → { c, at, sceneId }
  const keyOf = (room, id) => `${room.id || ''}|${id}`;
  const sceneOf = (room, sid) => room.state.scenes[sid || room.state.activeSceneId];
  function tokenFor(client, room, msg) {
    const sc = sceneOf(room, msg.sceneId);
    const tok = sc?.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Personagem não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Esse personagem não é seu');
    return { sc, tok, sceneId: msg.sceneId || room.state.activeSceneId };
  }
  const invAdd = (room, sceneId, id, item) => {
    if (!api.inventory?.add) return { placed: 0, left: item.qty || 1, none: true };
    try { return api.inventory.add(room, sceneId, id, item); } catch (err) { return { placed: 0, left: item.qty || 1, error: err.message }; }
  };
  function createIn(room, sceneId, raw, client) {
    const sc = room.state.scenes[sceneId];
    const e = createEntity(raw.kind, raw);
    e.id = newId('e');
    sc.entities[e.id] = e;
    if (e.kind === 'token') api.invLink?.markTokens(room); // V7 Z: índice de tokens por personagem (invlink.js)
    scheduleSave(room);
    broadcast(room, null, c => ((isGM(c) || sceneId === room.state.activeSceneId) && canSeeEntity(c, e) ? { t: 'entity.created', sceneId, entity: e, by: client.user.id } : null));
    return e;
  }

  handlers['water.fish.bite'] = (client, room, msg) => {
    const { sc, tok, sceneId } = tokenFor(client, room, msg);
    const w = sc.entities[msg.waterId];
    if (!w || w.kind !== 'water') throw new Error('Não há água aqui');
    const kind = kindOfWater(w);
    const env = sc.environment || {};
    const weather = sc.weather || {};
    const rain = weather.type === 'rain' ? num(weather.intensity, 0.5) : Math.max(0, ...(weather.layers || []).filter(l => l.type === 'rain').map(l => num(l.intensity, 0.5)));
    // V9: isca (melhor da mochila); só é gasta depois que algo mordeu
    const bait = bestBait(api.inventory?.get?.(room, sceneId, tok.id)?.items);
    const c = rollFish(kind, Math.random, { hour: num(env.timeOfDay, 12), rain, depth: num(w.depth, 1) || (w.infinite ? 12 : 1), bait: num(bait?.data.bait, 0) });
    if (!c) throw new Error('Nada morde aqui');
    let used = null;
    if (bait && api.inventory.remove(room, sceneId, tok.id, bait.id, 1)) used = { name: bait.name, left: api.inventory.count(room, sceneId, tok.id, x => x.data?.tool === 'bait' && x.name === bait.name) };
    pending.set(keyOf(room, tok.id), { c, at: Date.now(), sceneId });
    const hint = c.power > 0.85 ? 'enorme' : c.power > 0.6 ? 'grande' : c.power > 0.3 ? 'médio' : 'pequeno';
    return { power: c.power, speed: c.speed, hint, junk: c.junk && c.power < 0.3, ...(used ? { bait: used } : {}) };
  };

  handlers['water.fish.lost'] = (client, room, msg) => {
    const { tok } = tokenFor(client, room, msg);
    pending.delete(keyOf(room, tok.id));
    return { ok: true };
  };

  handlers['water.fish.land'] = (client, room, msg) => {
    const { tok, sceneId } = tokenFor(client, room, msg);
    const k = keyOf(room, tok.id);
    const p = pending.get(k);
    if (!p) throw new Error('Nenhum peixe na linha');
    const age = Date.now() - p.at;
    if (age < 1500) throw new Error('Rápido demais');
    pending.delete(k);
    if (age > 180000) throw new Error('O peixe escapou');
    const item = catchItem(p.c);
    let r = invAdd(room, sceneId, tok.id, item);
    let dropped = null;
    if (!r || (r.placed || 0) < 1) {
      // mochila cheia ou sem inventário: o peixe fica no chão ao lado
      const a = Math.random() * Math.PI * 2;
      dropped = createIn(room, sceneId, {
        kind: 'prop', name: `${p.c.name} (${fmtKg(p.c.kg)})`, primitive: 'water:fish', collider: 'none',
        position: [Math.round((tok.position[0] + Math.cos(a) * 0.7) * 100) / 100, tok.position[1], Math.round((tok.position[2] + Math.sin(a) * 0.7) * 100) / 100],
        rotation: [0, a, 0], params: { fish: p.c.id, kg: p.c.kg, junk: p.c.junk },
        consumable: p.c.junk ? null : { kind: 'food', bites: 3, heal: p.c.kg > 3 ? '2d4' : '1d4' },
        item,
      }, client);
    }
    const R = RARITY[p.c.rarity] || RARITY.comum;
    const who = tok.name || 'Alguém';
    const txt = p.c.junk
      ? `🎣 ${who} puxou da água: ${p.c.icon} ${p.c.name}${p.c.rarity !== 'comum' ? ` (${R.label.toLowerCase()})` : ''}.`
      : `🎣 ${who} pescou ${p.c.icon} ${p.c.name} de ${fmtKg(p.c.kg)} — ${R.label}!`;
    try { postSystem(room, txt, client.user.id); } catch { }
    return { catch: p.c, item, placed: !dropped, droppedId: dropped?.id || null };
  };

  handlers['water.rod.give'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const { tok, sceneId } = tokenFor(client, room, msg);
    const r = invAdd(room, sceneId, tok.id, { ...ROD_ITEM });
    if (r?.none) throw new Error('O inventário (pacote I) não está instalado');
    if (!r || (r.placed || 0) < 1) throw new Error('Inventário cheio');
    return { ok: true };
  };

  handlers['water.rod.take'] = (client, room, msg) => {
    const { sc, tok, sceneId } = tokenFor(client, room, msg);
    const prop = sc.entities[msg.propId];
    if (!prop || prop.kind !== 'prop' || prop.primitive !== 'water:fishing-rod') throw new Error('Isso não é uma vara de pesca');
    if (!isGM(client) && Math.hypot(prop.position[0] - tok.position[0], prop.position[2] - tok.position[2]) > 2.5) throw new Error('Chegue mais perto (até 2,5 m)');
    const r = invAdd(room, sceneId, tok.id, { ...ROD_ITEM });
    if (r?.none) throw new Error('O inventário (pacote I) não está instalado');
    if (!r || (r.placed || 0) < 1) throw new Error('Inventário cheio');
    delete sc.entities[prop.id];
    scheduleSave(room);
    broadcast(room, null, c => (canSeeEntity(c, prop) || isGM(c) ? { t: 'entity.deleted', sceneId, ids: [prop.id] } : null));
    return { ok: true };
  };
}
