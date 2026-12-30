// V9 (F7) — spinner (carro voador) no servidor: confere o 'veh.sync' de quem não é mestre (borda, teto e velocidade), guarda
// a altura sobre o piso (só em memória) e desce o AV que ficou no ar sem piloto (morte, desconexão, troca de lugar ou
// destruído). O server/mods/vehicles.js chama `api.airDrop`; este arquivo não embrulha nada dele (carrega antes).
import { walkRect, clampToRect } from '../../public/js/shared/mapEdge.js';

const Y_MIN = -5, Y_MAX = 125;
const V_MAX = 45, SLACK = 3, GAP_MAX = 2.5; // m/s × tempo desde o último sync aceito (com teto) + folga
const AIRBORNE = 0.3;                       // m sobre o piso: daí para cima, sem piloto, ele desce
const FALL = 3, FALL_WRECK = 14, TICK = 200; // m/s, m/s, ms (5 Hz)
const r3 = n => Math.round(n * 1000) / 1000;

export function register(api) {
  const { broadcast, send, canSeeEntity, isGM, sendEntityUpdate, scheduleSave, handlers, entityChangeHooks, actorChangeHooks, isDeadToken } = api;
  const rooms = new WeakMap();   // room → Map(sid|vid → { sid, vid, at, ts, alt, gndY, drop: { last } | null })
  const falling = new Set();     // salas com algum AV descendo (o relógio só existe enquanto houver)
  const rects = new WeakMap();   // scene → { t, r }
  let timer = null;

  const isSpinner = e => e?.kind === 'prop' && /^veh:spinner/.test(e.primitive || '');
  const recs = room => { let m = rooms.get(room); if (!m) rooms.set(room, m = new Map()); return m; };
  const recOf = (room, sid, vid) => rooms.get(room)?.get(sid + '|' + vid) || null;
  const visibleTo = (room, sid, e, msg) => c => ((isGM(c) || sid === room.state.activeSceneId) && canSeeEntity(c, e) ? msg : null);
  const rectOf = scene => {
    let c = rects.get(scene);
    const now = Date.now();
    if (!c || now - c.t > 5000) rects.set(scene, c = { t: now, r: walkRect(scene, Object.values(scene.entities).filter(x => x.kind === 'terrain')) });
    return c.r;
  };
  const driverOf = (scene, vid) => Object.values(scene.entities).find(t => t.kind === 'token' && t.vehicleId === vid && (t.seat ?? 0) === 0) || null;
  const alive = (room, t) => !!t && !t.ko && !(isDeadToken ? isDeadToken(room, t) : t.pose === 'dead');
  /** Piloto vivo, sentado no banco 0, com o cliente que dirige ainda conectado. */
  const piloted = (room, scene, e) => {
    const cid = e.vehicle?.driverCid;
    return alive(room, driverOf(scene, e.id)) && !!cid && [...room.clients].some(c => c.cid === cid);
  };

  /** 'veh.sync' de jogador: false = recusado (responde 'veh.fix' com a posição do servidor). */
  function validate(client, room, sid, scene, e, msg) {
    if (isGM(client)) return true;
    const p = msg.p, o = e.position, rec = recOf(room, sid, e.id);
    const secs = rec ? Math.min(GAP_MAX, (Date.now() - rec.at) / 1000) : GAP_MAX;
    let ok = p[1] >= Y_MIN && p[1] <= Y_MAX && Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) <= V_MAX * secs + SLACK;
    if (ok) {
      const c = clampToRect(rectOf(scene), o, p, 0); // quem já está fora pode voltar, nunca se afastar
      ok = Math.hypot(c[0] - p[0], c[2] - p[2]) <= 0.5;
    }
    if (!ok) send(client, { t: 'veh.fix', sceneId: sid, id: e.id, p: o, r: e.rotation || [0, 0, 0] });
    return ok;
  }

  /** Depois de um sync aceito: guarda o relógio do motorista e a altura (e passa a vigiar a desconexão dele). */
  function note(client, room, sid, e, msg) {
    const map = recs(room), key = sid + '|' + e.id;
    let rec = map.get(key);
    if (!rec) map.set(key, rec = { sid, vid: e.id, alt: 0, gndY: e.position[1], drop: null });
    rec.at = Date.now();
    rec.ts = +msg.ts || 0;
    const alt = Number(msg.x?.alt);
    if (Number.isFinite(alt)) { rec.alt = Math.max(0, Math.min(200, alt)); rec.gndY = e.position[1] - rec.alt; }
    if (!client.airWatch && client.ws?.once) {
      client.airWatch = true;
      client.ws.once('close', () => later(room)); // o núcleo já tirou o cliente de room.clients quando isto roda
    }
  }

  /** Altura sobre o piso (0 = pousado ou desconhecida). */
  const altOf = (room, sid, e) => recOf(room, sid, e.id)?.alt || 0;
  const isFalling = (room, sid, vid) => !!recOf(room, sid, vid)?.drop;

  /** 'veh.sync' de um AV que está descendo sozinho: só vale o de um piloto vivo (que interrompe a queda). */
  function ignore(client, room, sid, scene, e) {
    const rec = recOf(room, sid, e.id);
    if (!rec) return false;
    evaluate(room, rec);
    if (rec.drop) return true;
    // morreu pilotando: o corpo continua no banco e o cliente dele segue simulando
    if (rec.alt > AIRBORNE && !e.vehicle?.traffic && !alive(room, driverOf(scene, e.id))) { evaluate(room, rec); return true; }
    return false;
  }

  /** Durante a queda, o 'claim' só é do dono do piloto vivo (ou do mestre, se o piloto não é de jogador). */
  function mayClaim(client, room, scene, e) {
    const d = driverOf(scene, e.id);
    if (!alive(room, d)) return false;
    const owners = [...(d.ownerIds || []), ...(room.state.actors[d.actorId]?.ownerIds || [])];
    if (owners.includes(client.user.id)) return true;
    return isGM(client) && !owners.some(u => room.state.users?.[u]?.role === 'player');
  }

  /** Decide se este AV deve estar descendo (liga ou desliga a queda). */
  function evaluate(room, rec) {
    const scene = room.state.scenes[rec.sid], e = scene?.entities[rec.vid];
    if (!e) { rooms.get(room)?.delete(rec.sid + '|' + rec.vid); return; }
    const wreck = !!e.vehicle?.wreck;
    // descida já iniciada só acaba no piso (senão ele parava flutuando nos últimos 30 cm)
    // AV do trânsito é do servidor (motorista NPC sem driverCid): não derrubar
    const need = rec.alt > (rec.drop ? 0 : AIRBORNE) && !e.vehicle?.traffic && (wreck || !piloted(room, scene, e));
    if (!need) { rec.drop = null; return; }
    if (rec.drop) return;
    rec.drop = { last: Date.now() };
    if (e.vehicle?.driverCid && (wreck || !piloted(room, scene, e))) {
      e.vehicle.driverCid = null; // sem gravar: a queda grava uma vez, no fim
      sendEntityUpdate(room, rec.sid, e, e, { 'vehicle.driverCid': null }, { by: null });
    }
    falling.add(room);
    if (!timer) { timer = setInterval(tick, TICK); timer.unref?.(); }
  }

  /** Reavalia os AVs vigiados da sala depois que a mudança em curso terminar de ser aplicada. */
  function later(room) {
    if (!rooms.get(room)?.size) return;
    setImmediate(() => { for (const rec of [...(rooms.get(room)?.values() || [])]) evaluate(room, rec); });
  }

  function step(room, rec, now) {
    evaluate(room, rec);
    if (!rec.drop) return;
    const scene = room.state.scenes[rec.sid], e = scene.entities[rec.vid];
    const dt = (now - rec.drop.last) / 1000;
    rec.drop.last = now;
    const y0 = e.position[1];
    const y = Math.max(rec.gndY, y0 - (e.vehicle?.wreck ? FALL_WRECK : FALL) * dt);
    const landed = y <= rec.gndY + 1e-3;
    e.position = [e.position[0], r3(y), e.position[2]];
    const r = e.rotation ? [0, e.rotation[1], 0] : [0, 0, 0];
    e.rotation = r;
    rec.alt = Math.max(0, y - rec.gndY);
    const riders = Object.values(scene.entities).filter(t => t.kind === 'token' && t.vehicleId === e.id);
    for (const t of riders) t.position = [t.position[0], r3(t.position[1] + (y - y0)), t.position[2]];
    // relógio: continua o do último motorista (o cliente guarda o desvio dele para interpolar)
    broadcast(room, null, visibleTo(room, rec.sid, e, { t: 'veh.sync', sceneId: rec.sid, id: e.id, p: e.position, r, s: 0, st: 0, rpm: 0.3, b: 0, f: e.vehicle?.fuel, x: { alt: r3(rec.alt), air: landed ? 0 : 1 }, ts: Math.round(rec.ts + (now - rec.at)), ...(landed ? { final: 1 } : {}) }));
    if (!landed) return;
    rec.drop = null;
    rec.alt = 0;
    scheduleSave(room);
    sendEntityUpdate(room, rec.sid, e, e, { position: e.position, rotation: r }, { by: null });
    for (const t of riders) sendEntityUpdate(room, rec.sid, t, t, { position: t.position }, { by: null });
  }

  function tick() {
    const now = Date.now();
    for (const room of [...falling]) {
      let any = false;
      for (const rec of [...(rooms.get(room)?.values() || [])]) {
        if (!rec.drop) continue;
        try { step(room, rec, now); } catch (err) { console.warn('[spinner] queda', err); rec.drop = null; }
        if (rec.drop) any = true;
      }
      if (!any) falling.delete(room);
    }
    if (!falling.size) { clearInterval(timer); timer = null; }
  }

  entityChangeHooks.push((client, room, sid, e, changes) => {
    if (!rooms.get(room)?.size || !changes) return;
    if (e?.kind === 'token') { if (['pose', 'dead', 'ko', 'vehicleId', 'seat'].some(k => k in changes)) later(room); return; }
    if (!isSpinner(e)) return;
    // o mestre arrastou o AV: a altura guardada não vale mais
    if ('position' in changes && client?.user?.id) { rooms.get(room).delete(sid + '|' + e.id); return; }
    if (Object.keys(changes).some(k => k === 'vehicle' || k.startsWith('vehicle.wreck'))) later(room);
  });
  actorChangeHooks.push(room => later(room));
  const origDelete = handlers['entity.delete'];
  if (origDelete) handlers['entity.delete'] = (client, room, msg) => { const out = origDelete(client, room, msg); later(room); return out; };

  api.airDrop = { validate, note, altOf, isFalling, ignore, mayClaim, check: later };
}
