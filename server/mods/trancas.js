// V5 pacote J (item 116) — Portas trancadas, chaves e arrombamento (servidor autoritativo).
//
// Portas: entidade 'door' (state 'locked') e porta-objeto (prop com interact.type 'door', interact.locked).
// Campos que só o MESTRE muda (entity.update já é só do mestre para esses campos):
//   gmOnly        (door) / interact.gmOnly (porta-objeto) — "porta do mestre": jogador não abre, fecha, tranca,
//                 usa chave nem força a fechadura (o mestre e os vínculos de botão/alavanca continuam valendo)
//   indestructible / interact.indestructible — arrombar e armas não quebram a porta
//   maxHp, hp     / interact.maxHp, interact.hp — PV da porta (vazio = padrão do material, regras do pacote E)
//   noPick        / interact.noPick — a fechadura não pode ser forçada com gazua (teste "Forçar a fechadura")
// Chave = item do inventário { kind:'key', data:{ doorIds:[...] } } (data.doorId também vale). Quem tem a chave
// num token SEU perto da porta (≤ 3 m) destranca/tranca e abre direto a porta trancada.
// Ações novas no 'interact' (o token que age vai em value.tokenId — o guarda de "morto" do pacote B confere):
//   'key.unlock' | 'key.lock' | 'key.toggle'   — com a chave
//   'force'                                    — arrombar (chute): o servidor rola 1d6+2 de dano de impacto
// Handlers:  door.key.create { sceneId, doorIds[], name?, icon?, tokenId? | position? , hidden? }  (mestre)
//            door.keys       { sceneId, doorId } → onde estão as chaves desta porta (mestre)
// Carrega depois de destruction.js e shops.js (ordem alfabética), por isso encadeia os ganchos deles.
import * as R from '../../public/js/destruction/rules.js';

const REACH = 3;          // m do centro da porta até o token
const FORCE_CD = 1100;    // ms entre dois chutes do mesmo token
const PLAYER_DMG_MAX = 40; // teto de dano por golpe de jogador numa porta (armas do cliente)

export function register(api) {
  const { handlers, interactHooks, isGM, ownsEntity, newId, postSystem, permissionHooks } = api;
  const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' }, cid: 'server' };
  const r2 = n => Math.round(n * 100) / 100;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const isPropDoor = e => e?.kind === 'prop' && e.interact?.type === 'door';
  const isDoor = e => e?.kind === 'door' || isPropDoor(e);
  const F = (e, k) => (e.kind === 'door' ? e[k] : e.interact?.[k]);
  const gmOnly = e => !!F(e, 'gmOnly');
  const lockedOf = e => (e.kind === 'door' ? e.state === 'locked' : !!e.interact?.locked);
  const openOf = e => (e.kind === 'door' ? e.state === 'open' : e.interact?.state === 'open');
  const brokenOf = e => (e.kind === 'door' ? e.state === 'destroyed' : !!e.interact?.broken);
  const centerOf = e => R.centerOf(e);
  const keyIds = it => { const d = it?.data || it?.vttData || {}; return [d.doorId, ...(Array.isArray(d.doorIds) ? d.doorIds : [])].filter(x => typeof x === 'string' && x); };
  const opens = (it, d) => !!it && (it.kind === 'key' || it.vttKind === 'key') && keyIds(it).includes(d.id);
  const sceneOf = (room, sid) => { const sc = room.state.scenes[sid]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const doorName = d => (d.name && !/^porta/i.test(d.name) ? `a porta "${d.name}"` : 'a porta');

  /** Itens do inventário de uma entidade (pacote I; sem ele, entity.inventory). */
  const invItems = (room, sceneId, ent) => {
    try { const r = api.inventory?.get?.(room, sceneId, ent.id); if (r) return r.items || []; } catch { /* sem inventário */ }
    return Array.isArray(ent.inventory?.items) ? ent.inventory.items : [];
  };
  const near = (t, d) => { const c = centerOf(d); return Math.hypot(t.position[0] - c[0], t.position[2] - c[2]) <= REACH && Math.abs((t.position[1] || 0) - (c[1] || 0)) <= 2.6; };
  const dead = (room, t) => { try { return !!api.isDeadToken?.(room, t) || t.pose === 'dead'; } catch { return false; } };
  /** Tokens deste cliente que podem agir na porta (o indicado, ou todos os seus perto). */
  function actors(client, room, sceneId, d, tokenId) {
    const sc = sceneOf(room, sceneId);
    const list = tokenId ? [sc.entities[tokenId]] : Object.values(sc.entities).filter(t => t.kind === 'token' && ownsEntity(client, room, t));
    return list.filter(t => t && t.kind === 'token' && (isGM(client) || ownsEntity(client, room, t)) && !dead(room, t) && (isGM(client) || near(t, d)));
  }
  /** Token (deste cliente, perto) que leva uma chave desta porta → { t, key } ou null. */
  function keyHolder(client, room, sceneId, d, tokenId) {
    for (const t of actors(client, room, sceneId, d, tokenId)) {
      const key = invItems(room, sceneId, t).find(it => opens(it, d));
      if (key) return { t, key };
    }
    return null;
  }

  // ---------------------------------------------------------------- PV (mesmas regras do pacote E)
  // porta-objeto: o padrão de todo prop é interact.hp = maxHp = 10 → "sem PV definido" (mesma convenção do pacote E)
  const propDefault = d => { const it = d.interact || {}; return !(typeof it.maxHp === 'number' && it.maxHp > 0) || (it.maxHp === 10 && (it.hp ?? 10) === 10 && !it.hpSet); };
  const maxHpOf = d => (d.kind === 'door' ? R.doorMaxHp(d) : propDefault(d) ? R.doorMaxHp({ material: /metal|cell|gate|rollup/.test(d.interact?.doorType || '') ? 'metal' : 'wood' }) : d.interact.maxHp);
  const hpOf = d => { const max = maxHpOf(d); if (d.kind !== 'door' && propDefault(d)) return max; const v = d.kind === 'door' ? d.hp : d.interact?.hp; return typeof v === 'number' ? Math.min(max, v) : max; };
  const matOf = d => (d.kind === 'door' ? R.materialClass(d.material || (/metal|cell|gate|rollup/.test(d.doorType || '') ? 'metal' : 'wood')) : /metal|cell|gate|rollup/.test(d.interact?.doorType || '') ? 'metal' : 'wood');
  /** Mudanças de um golpe de `amount` (tipo) na porta. */
  function hitChanges(d, amount, type = 'impacto') {
    const max = maxHpOf(d);
    const hp = Math.max(0, hpOf(d) - amount * R.typeMul(matOf(d), type));
    if (d.kind === 'door') {
      const ch = { hp: r2(hp), maxHp: max };
      if (hp <= 0) ch.state = 'destroyed';
      return { ch, hp, max };
    }
    const ch = { 'interact.hp': r2(hp), 'interact.maxHp': max, 'interact.hpSet': true };
    if (hp <= 0) Object.assign(ch, { 'interact.broken': true, 'interact.state': 'open', 'interact.locked': false, collider: 'none' });
    return { ch, hp, max };
  }

  // ---------------------------------------------------------------- ações com chave e arrombamento
  const lastForce = new Map(); // sala|token → ms
  function doorAction(e, action, value, gm, ctx, prev) {
    const client = ctx?.client, room = ctx?.room, sid = ctx?.sceneId;
    const fromLink = !!(value && typeof value === 'object' && value.fromLink) || !!ctx?.linked;
    const tokenId = value && typeof value === 'object' && typeof value.tokenId === 'string' ? value.tokenId : null;
    const prop = e.kind === 'prop';
    // porta do mestre: jogador não abre/fecha/tranca (nem com chave); vínculos e mestre continuam
    if (!gm && !fromLink && gmOnly(e) && ['toggle', 'open', 'close', 'key.lock', 'key.unlock', 'key.toggle'].includes(action)) {
      return { changes: null, result: 'gmonly' };
    }
    // jogador causando dano (armas do cliente): teto por golpe; porta-objeto também leva dano
    if (action === 'damage') {
      if (!gm && value && typeof value === 'object' && !fromLink) value = { ...value, amount: clamp(Number(value.amount) || 1, 0, PLAYER_DMG_MAX) };
      else if (!gm && !fromLink && typeof value !== 'object') value = clamp(Number(value) || 1, 0, PLAYER_DMG_MAX);
      if (prop) {
        if (brokenOf(e)) return { changes: null, result: 'destroyed' };
        if (F(e, 'indestructible')) return { changes: null, result: 'indestructible' };
        const amount = Math.max(0, Number(typeof value === 'object' ? value?.amount : value) || 1);
        const type = (typeof value === 'object' && value?.type) || ctx?.damageType || 'impacto';
        const { ch, hp } = hitChanges(e, amount, type);
        return { changes: ch, result: hp <= 0 ? 'destroyed' : 'damaged' };
      }
      return prev ? (prev(e, action, value, gm, ctx) || { changes: null, result: 'damage' }) : null;
    }
    if (prop && gm && action === 'repair') return { changes: { 'interact.broken': null, 'interact.hp': null, 'interact.state': 'closed', collider: 'box' }, result: 'repair' };
    if (prop && gm && action === 'destroy') return { changes: { 'interact.broken': true, 'interact.hp': 0, 'interact.state': 'open', 'interact.locked': false, collider: 'none' }, result: 'destroy' };
    if (prop && brokenOf(e) && ['toggle', 'open', 'close', 'lock'].includes(action)) return { changes: null, result: 'destroyed' };
    if (!client || !room) return null;
    // abrir porta trancada: quem tem a chave destranca e abre de uma vez
    if (!gm && !fromLink && ['toggle', 'open'].includes(action) && lockedOf(e) && !brokenOf(e)) {
      const k = keyHolder(client, room, sid, e, tokenId);
      if (!k) return { changes: null, result: 'locked' };
      return { changes: prop ? { 'interact.locked': false, 'interact.state': 'open', collider: 'none' } : { state: 'open' }, result: 'key-open' };
    }
    if (action === 'key.unlock' || action === 'key.lock' || action === 'key.toggle') {
      if (brokenOf(e)) return { changes: null, result: 'destroyed' };
      if (!gm && !keyHolder(client, room, sid, e, tokenId)) throw new Error('🔑 Você não tem a chave desta porta (ou está longe dela)');
      const lock = action === 'key.lock' || (action === 'key.toggle' && !lockedOf(e));
      if (lock === lockedOf(e)) return { changes: null, result: lock ? 'locked' : 'unlocked' };
      if (prop) return { changes: lock ? { 'interact.locked': true, 'interact.state': 'closed', collider: 'box' } : { 'interact.locked': false }, result: lock ? 'key-lock' : 'key-unlock' };
      return { changes: { state: lock ? 'locked' : 'closed' }, result: lock ? 'key-lock' : 'key-unlock' };
    }
    if (action === 'force') {
      const t = actors(client, room, sid, e, tokenId)[0];
      if (!t && !gm) throw new Error('Chegue perto da porta com o seu personagem para arrombar');
      if (brokenOf(e)) return { changes: null, result: 'destroyed' };
      if (openOf(e)) return { changes: null, result: 'open' };
      const who = t?.name || client.user?.name || 'Alguém';
      const key = `${room.state.id}|${t?.id || client.user?.id}`;
      const now = Date.now();
      if (now - (lastForce.get(key) || 0) < FORCE_CD) throw new Error('Calma — recupere o fôlego antes do próximo chute');
      lastForce.set(key, now);
      if (lastForce.size > 500) lastForce.clear();
      if (F(e, 'indestructible')) {
        postSystem(room, `🦶 **${who}** tenta arrombar ${doorName(e)}, mas ela não cede (indestrutível).`, client.user.id);
        return { changes: null, result: 'indestructible' };
      }
      const d6 = 1 + Math.floor(Math.random() * 6);
      const amount = d6 + 2;
      const { ch, hp, max } = hitChanges(e, amount, 'impacto');
      postSystem(room, hp <= 0
        ? `💥 **${who}** chuta ${doorName(e)} (1d6+2 = ${amount}) — a porta se despedaça!`
        : `🦶 **${who}** chuta ${doorName(e)} (1d6+2 = ${amount}) — PV da porta ${Math.round(hp)}/${max}.`, client.user.id);
      return { changes: ch, result: hp <= 0 ? 'forced' : 'kicked' };
    }
    return null;
  }
  for (const key of ['kind:door', 'door']) {
    const prev = interactHooks[key];
    interactHooks[key] = (e, action, value, gm, ctx) => {
      if (isDoor(e)) {
        const r = doorAction(e, action, value, gm, ctx, prev);
        if (r) return r;
      }
      return prev ? prev(e, action, value, gm, ctx) : null;
    };
  }

  // ---------------------------------------------------------------- permissões
  // porta do mestre: jogador não muda o estado nem por entity.update (o núcleo já barra trancada/destruída)
  permissionHooks.push((client, room, e) => (e?.kind === 'door' && e.gmOnly && !isGM(client) ? false : undefined));
  // sensor automático e gazua não valem para a porta do mestre / fechadura "sem gazua"
  const wrap = (name, fn) => { const orig = handlers[name]; if (orig) handlers[name] = (client, room, msg) => fn(client, room, msg) ?? orig(client, room, msg); };
  wrap('door.auto', (client, room, msg) => { const d = room.state.scenes[msg.sceneId]?.entities[msg.id]; return d && isDoor(d) && gmOnly(d) && !isGM(client) ? { result: 'locked' } : undefined; });
  wrap('rules.unlock', (client, room, msg) => {
    const d = room.state.scenes[msg.sceneId]?.entities[msg.entityId];
    if (!d || !isDoor(d) || isGM(client)) return undefined;
    if (gmOnly(d)) throw new Error('🔒 Esta porta é do mestre — a fechadura não cede');
    if (F(d, 'noPick')) throw new Error('🔒 Esta fechadura não pode ser forçada — só com a chave');
    return undefined;
  });

  // ---------------------------------------------------------------- chaves (mestre)
  handlers['door.key.create'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre cria chaves');
    const sc = sceneOf(room, msg.sceneId);
    const ids = (Array.isArray(msg.doorIds) ? msg.doorIds : [msg.doorId]).filter(id => typeof id === 'string' && isDoor(sc.entities[id])).slice(0, 40);
    if (!ids.length) throw new Error('Escolha ao menos uma porta');
    const first = sc.entities[ids[0]];
    const label = String(msg.name || '').trim().slice(0, 60) || (ids.length > 1 ? `Chave (${ids.length} portas)` : `Chave — ${String(first.name || 'porta').slice(0, 40)}`);
    const icon = typeof msg.icon === 'string' && msg.icon.length <= 4 ? msg.icon : '🗝️';
    const item = { kind: 'key', name: label, icon, qty: 1, weight: 0.05, desc: `Abre ${ids.length > 1 ? ids.length + ' portas' : 'uma porta'} desta cena.`, data: { doorIds: ids } };
    if (msg.tokenId) {
      const t = sc.entities[msg.tokenId];
      if (!t || (t.kind !== 'token' && !t.inventory)) throw new Error('Destino não encontrado');
      if (api.inventory?.add) { const r = api.inventory.add(room, msg.sceneId, t.id, item, client); if (r && !r.placed) throw new Error('Inventário cheio'); }
      else api.applyEntityChanges(client, room, msg.sceneId, t, { inventory: { slots: t.inventory?.slots || 12, items: [...(t.inventory?.items || []), { id: newId('it'), ...item }] } });
      return { ok: true, where: 'token', name: label };
    }
    const p = Array.isArray(msg.position) && msg.position.length === 3 && msg.position.every(n => Number.isFinite(Number(n))) ? msg.position.map(Number) : centerOf(first).slice();
    const ent = {
      kind: 'prop', name: `${icon} ${label}`, primitive: 'key:drop', params: { color: typeof msg.color === 'string' ? msg.color.slice(0, 9) : '#c9a24a' },
      position: [r2(p[0]), r2(p[1]), r2(p[2])], rotation: [0, Math.random() * 6.28, 0], scale: [1, 1, 1], collider: 'none', hidden: !!msg.hidden,
      inventory: { slots: 4, items: [{ id: newId('it'), ...item }], dropped: true },
    };
    const res = handlers['entity.create'](client, room, { sceneId: msg.sceneId, entities: [ent] });
    return { ok: true, where: 'floor', name: label, id: res?.ids?.[0] || res?.entities?.[0]?.id || null };
  };

  handlers['door.keys'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const d = sc.entities[msg.doorId];
    if (!isDoor(d)) throw new Error('Porta não encontrada');
    const out = [];
    for (const e of Object.values(sc.entities)) {
      if (!e.inventory && e.kind !== 'token' && !Array.isArray(e.interact?.items)) continue;
      for (const it of invItems(room, msg.sceneId, e)) if (opens(it, d)) out.push({ holderId: e.id, holder: e.name || e.kind, kind: e.kind, dropped: !!e.inventory?.dropped, hidden: !!e.hidden, itemId: it.id, name: it.name, doors: keyIds(it).length });
    }
    // V7 (10): token com ficha espelha o inventário da ficha (server/mods/invlink.js) — não lista a mesma chave duas vezes
    const mirrored = new Set(Object.values(sc.entities).filter(e => e.kind === 'token' && e.actorId && e.invMirror === e.actorId).map(e => e.actorId));
    for (const a of Object.values(room.state.actors || {})) {
      if (mirrored.has(a.id)) continue;
      for (const it of Array.isArray(a.data?.inventario) ? a.data.inventario : []) if (opens(it, d)) out.push({ holderId: 'actor:' + a.id, holder: `Ficha de ${a.name}`, kind: 'actor', itemId: it.id, name: it.name, doors: keyIds(it).length });
    }
    return { keys: out.slice(0, 60) };
  };
}
