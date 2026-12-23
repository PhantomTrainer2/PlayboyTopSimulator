// V9 (3.1): reação dos NPCs a tapa, soco, empurrão, golpe e tiro. O SERVIDOR decide uma vez só (sorteio por perfil), guarda e encerra;
// o cliente de quem agrediu só calcula o caminho (ele tem os contornos dos objetos) e o servidor confere e publica.
//   npc.provoke { sceneId, id, by, kind: 'slap'|'punch'|'shove'|'hit', push? }  → { ok, k } (k = 'face' quando só reage no lugar)
//   → npc.react.ask { sceneId, id, by, n, k, mode: 'to'|'away'|'home', threat, max } para UM cliente  → npc.react.path { sceneId, id, n, pts: [[x,y,z]…] }
//   token.react = { k, n, by, pts, v, t0 } andando | { k, n, by } parado | null. Todos interpolam pelo relógio da sala (mods/npcReact.js).
// O mestre desliga em Ajustes (settings.npcReact = { on, damage, back }) ou por token (token.npcReact = 'off' ou uma das reações).
import { structureBetween } from '../../public/js/shared/reach.js';
import { walkRect, inRect } from '../../public/js/shared/mapEdge.js';
import { seatClash } from '../../public/js/shared/seats.js';
import { REACTIONS, isReactor, pickReaction } from '../../public/js/shared/npcProfiles.js';
import { BUILTIN_SYSTEMS } from '../rooms.js';

const V = { flee: 4.2, scared: 2, chase: 4, counter: 4, back: 1.35 };           // m/s
const MAXLEN = { flee: 24, scared: 9, chase: 34, counter: 34, back: 120 };      // m por trecho
const TICK = 250, ASK_MS = 2500, COOL = 1500, MAX_ACTIVE = 8, GM_HOLD = 10000;
const HOLD = { flee: 20000, scared: 8000, chase: 4000, counter: 3000 };         // parado antes de voltar
const CHASE_MS = 12000, TOUCH = 1.3, BLOWS = 3, BLOW_MS = 1600;
const KINDS = new Set(['slap', 'punch', 'shove', 'hit']);
const WALKERS = new Set(['waiter', 'barista']);
/** NPC desenhado longe de position (mods/npcWalkers.js; "andar sem rumo" em mods/horrorScenes.js): folga em metros. */
const drift = t => (WALKERS.has(t.npc?.role) ? 13 : t.hact?.k === 'wander' ? (Number(t.hact.w?.[2]) || 0) + 0.6 : 0);

export function register(api, { rnd = Math.random, now = Date.now, timers = true } = {}) {
  const { handlers, broadcast, send, isGM, ownsEntity, applyEntityChanges, sendActorChange, canSeeEntity, entityChangeHooks, roomOpenHooks, clone, scheduleSave, postSystem } = api;
  const SYS = { user: { id: null, name: 'Sistema', role: 'gm' }, cid: 'server' };
  const r3 = n => Math.round(n * 1000) / 1000, flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const num3 = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
  const live = new Map();    // `${sala}|${cena}|${token}` → reação
  const cool = new Map(), gmHeld = new Map();
  let timer = null, seq = 0;
  const keyOf = (room, sid, id) => `${room.state.id}|${sid}|${id}`;
  const cfg = room => ({ on: true, damage: true, back: true, ...(room.state.settings?.npcReact || {}) });
  const posOf = (room, sid, t) => api.livePos?.(room, sid, t) || t.position;       // livePos: plano F3B, P0
  const playerOwned = (room, t) => [...(t.ownerIds || []), ...(room.state.actors[t.actorId]?.ownerIds || [])].some(u => room.state.users[u]?.role === 'player');
  const carried = (sc, id) => Object.values(sc.entities).some(t => t.kind === 'token' && t.carry?.id === id);

  /** 'no' = não reage; 'face' = só no lugar (balão); 'move' = tudo. */
  function able(room, sid, t) {
    const sc = room.state.scenes[sid], c = cfg(room);
    if (!c.on || !isReactor(t) || t.npcReact === 'off' || t.hidden || playerOwned(room, t)) return 'no';
    if (api.isDeadTok?.(room, t) || t.pose === 'dead' || t.glory || t.ko) return 'no';
    if (api.isDownTok?.(room, t) || ['lie', 'sleep', 'swim'].includes(t.pose) || t.vehicleId || t.mountId || t.climbing || t.ride || t.locked || (Number(t.drunk) || 0) >= 0.95) return 'face';
    if (room.state.combat?.active || sid !== room.state.activeSceneId || now() - (gmHeld.get(keyOf(room, sid, t.id)) || -1e9) < GM_HOLD || carried(sc, t.id)) return 'face';
    return 'move';
  }
  const fxTo = (room, sid, t, fx) => broadcast(room, null, c => (canSeeEntity(c, t) && (isGM(c) || sid === room.state.activeSceneId) ? { t: 'fx', sceneId: sid, by: null, fx } : null));
  const bubble = (room, sid, t, icon, dur = 2.5) => fxTo(room, sid, t, { type: 'act.bubble', id: t.id, icon, dur });

  /** Quem calcula o caminho: o cliente dono de quem agrediu; senão o mestre mais antigo; senão qualquer jogador. */
  function executor(room, by, first = null) {
    const cs = [...room.clients].filter(c => c.user && !c.isStream);
    if (first && cs.includes(first)) return first;
    return (by && cs.find(c => !isGM(c) && ownsEntity(c, room, by))) || cs.filter(isGM).sort((a, b) => a.joinedAt - b.joinedAt)[0] || cs[0] || null;
  }
  const tokOf = R => R.room.state.scenes[R.sid]?.entities[R.id];
  const byOf = R => (R.by ? R.room.state.scenes[R.sid]?.entities[R.by] : null);
  const threatOf = R => { const b = byOf(R); return b ? posOf(R.room, R.sid, b) : R.from; };
  function run() { if (!timers || timer) return; timer = setInterval(tick, TICK); timer.unref?.(); }

  function ask(R, mode, max) {
    const threat = mode === 'home' ? R.home.position : threatOf(R), ex = executor(R.room, byOf(R), R.exec);
    if (!ex || !threat) return false;
    R.exec = ex; R.n = ++seq; R.askAt = now(); R.goal = threat.slice();
    send(ex, { t: 'npc.react.ask', sceneId: R.sid, id: R.id, by: R.by, n: R.n, k: R.k, mode, threat, max });
    return true;
  }
  const askFor = R => (R.k === 'flee' ? ask(R, 'away', 16) : R.k === 'scared' ? ask(R, 'away', 5) : ask(R, 'to', 30));

  const add = (L, p) => { if (!L.length || flat(L.at(-1), p) > 0.05) L.push(p.slice()); };
  /** Fecha o trecho em curso (até o ponto q, ou até agora). O rastro só guarda o que foi ANDADO: é por ele que o NPC volta para casa. */
  function settle(R, q = null) {
    const P = R.pts; let go = R.v * (now() - R.t0) / 1000, d = 0, i = 1;
    if (q) { let b = 1e9, s = 0; for (let j = 1; j < P.length; j++) { const a = P[j - 1], l = flat(a, P[j]), k = l ? Math.min(1, Math.max(0, ((q[0] - a[0]) * (P[j][0] - a[0]) + (q[2] - a[2]) * (P[j][2] - a[2])) / (l * l))) : 0, e = Math.hypot(a[0] + (P[j][0] - a[0]) * k - q[0], a[2] + (P[j][2] - a[2]) * k - q[2]); if (e < b - 1e-6) { b = e; go = s + l * k; } s += l; } }
    const p = q || posAt(R); while (i < P.length && d + flat(P[i - 1], P[i]) <= go) { d += flat(P[i - 1], P[i]); i++; }
    if (R.moving === 'back') { R.trail = []; R.drift = false; for (const v of P.slice(i).reverse()) add(R.trail, v); } else for (const v of P.slice(0, i)) add(R.trail, v); // na volta: o que FALTAVA dela
    add(R.trail, p); R.pts = null; return p.slice();
  }
  /** Empurrão: até 1,5 m, no mesmo piso, sem atravessar parede. */
  const pushOk = (sc, a, p) => num3(p) && flat(p, a) <= 1.5 && Math.abs(p[1] - a[1]) < 0.5 && !structureBetween(Object.values(sc.entities).filter(e => e.a && e.b), [a[0], a[1] + 0.9, a[2]], [p[0], p[1] + 0.9, p[2]]);

  function start(room, sid, t, { by = null, from = null, client = null, allow = null, push = null, stay = false } = {}) {
    const a = able(room, sid, t), key = keyOf(room, sid, t.id), old = live.get(key);
    if (a === 'no') return null;
    if (now() - (cool.get(key) || -1e9) < COOL) return old?.k || 'face';
    cool.set(key, now()); if (cool.size > 400) for (const [k, v] of cool) if (now() - v > 60000) cool.delete(k);
    const forced = REACTIONS[t.npcReact] ? t.npcReact : null;
    const k = forced || pickReaction(t.npc?.role, rnd, allow);
    if (!k) return null;
    if (a === 'face' || (!old && [...live.values()].filter(R => R.room === room).length >= MAX_ACTIVE)) { bubble(room, sid, t, k === 'chase' || k === 'counter' ? '😠' : '😨'); return 'face'; }
    const R = { room, sid, id: t.id, k, by: by?.id || null, from: from || (by ? posOf(room, sid, by).slice() : t.position.slice()), exec: client, state: 'ask', t: now(), legs: 0, blows: 0, blowAt: 0, pts: null, stay: stay || !!old?.stay, drift: !!old?.drift,
      // a casa é de ANTES do empurrão: quem estava sentado volta para a cadeira
      home: old?.home || { position: t.position.slice(), facing: t.facing ?? 0, pose: t.pose ?? null, furniture: t.furniture ?? null }, trail: old?.trail || [t.position.slice()] };
    if (push && pushOk(room.state.scenes[sid], old?.pts ? posAt(old) : t.position, push)) {
      if (old?.pts) { settle(old); R.trail = old.trail; R.drift = old.drift; }
      const p = push.map(r3); add(R.trail, p);
      applyEntityChanges(SYS, room, sid, t, { position: p, ...(t.react ? { react: null } : {}), ...(t.pose ? { pose: null } : {}), ...(t.furniture ? { furniture: null } : {}) });
    } else if (old?.pts) Object.assign(R, { state: 'move', pts: old.pts, v: old.v, t0: old.t0, len: old.len, moving: old.moving }); // segue o trecho antigo até o caminho novo chegar
    live.set(key, R); run();
    if (!askFor(R)) { live.delete(key); bubble(room, sid, t, '😨'); return 'face'; }
    return k;
  }

  /** Caminho pedido ao cliente: medidas, borda do mapa e nenhuma parede/porta/janela fechada no meio. */
  function validPath(R, t, pts, k) {
    const sc = R.room.state.scenes[R.sid];
    if (!Array.isArray(pts) || pts.length < 2 || pts.length > 64 || !pts.every(num3)) return false;
    const gap = flat(pts[0], t.position);
    if (gap > (R.legs || R.pts ? 2.5 : Math.max(1.2, drift(t))) || Math.abs(pts[0][1] - t.position[1]) > 1) return false;
    const all = Object.values(sc.entities), rect = walkRect(sc, all.filter(e => e.kind === 'terrain')), st = all.filter(e => e.kind === 'wall' || e.kind === 'door' || e.kind === 'window');
    const hit = (a, b) => structureBetween(st, [a[0], a[1] + 0.9, a[2]], [b[0], b[1] + 0.9, b[2]]);
    if (gap > 0.05 && (R.legs || !drift(t)) && hit(t.position, pts[0])) return false;
    let len = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], l = flat(a, b); len += l;
      if (l > 40 || Math.abs(b[1] - a[1]) > 0.45 + l || !inRect(rect, b[0], b[2]) || hit(a, b)) return false;
    }
    return len >= 0.2 && len <= MAXLEN[k] ? len : false;
  }
  function walk(R, t, pts, len, k = R.k) {
    pts = pts.map(p => p.map(r3)); if (R.pts) settle(R, pts[0]);
    if (k !== 'back' && !R.legs && flat(pts[0], t.position) > 1.2) { R.drift = true; R.trail = []; } // estava desenhado longe do lugar: a volta pede caminho
    if (k !== 'back') add(R.trail, pts[0]);
    Object.assign(R, { state: 'move', pts, len, v: V[k], t0: now(), n: R.n || ++seq, moving: k }); R.legs++;
    const ch = { react: { k, n: R.n, by: R.by, pts, v: R.v, t0: R.t0 }, position: pts[0].slice() };
    if (t.pose) ch.pose = null; if (t.furniture) ch.furniture = null; if (t.social) ch.social = null; if (t.concealed) ch.concealed = null;
    applyEntityChanges(SYS, R.room, R.sid, t, ch);
    if (k !== 'back' && R.legs === 1) bubble(R.room, R.sid, t, { flee: '😱', scared: '😨', chase: '🤬', counter: '😡' }[k], 3);
  }
  function posAt(R) {
    let d = R.v * (now() - R.t0) / 1000; const P = R.pts;
    for (let i = 1; i < P.length; i++) { const l = flat(P[i - 1], P[i]); if (d <= l && l > 0) { const k = d / l; return P[i - 1].map((v, j) => r3(v + (P[i][j] - v) * k)); } d -= l; }
    return P.at(-1).slice();
  }
  function stand(R, t, extra = {}) {                                               // para onde está e olha para a ameaça
    const p = R.pts ? settle(R) : t.position.slice(), th = threatOf(R); R.state = 'hold'; R.holdAt = now();
    applyEntityChanges(SYS, R.room, R.sid, t, { react: { k: R.k, n: R.n, by: R.by }, position: p, ...(th ? { facing: r3(Math.atan2(th[2] - p[2], th[0] - p[0])) } : {}), ...extra });
  }
  /** Acaba: grava a posição e solta o NPC. keep = quem mexeu já gravou a posição (mestre). */
  function finish(R, { keep = false, home = false } = {}) {
    live.delete(keyOf(R.room, R.sid, R.id)); const t = tokOf(R); if (!t) return;
    const ch = { react: null }; if (!keep) ch.position = R.pts ? posAt(R) : t.position.slice();
    if (home) {
      const sc = R.room.state.scenes[R.sid], h = R.home, f = h.furniture; ch.position = h.position.slice(); ch.facing = h.facing;
      const free = !f?.id || (sc.entities[f.id] && !Object.values(sc.entities).some(o => o.id !== t.id && seatClash({ position: h.position, furniture: f }, o)));
      if (f && free) { ch.furniture = f; ch.pose = h.pose; } else if (!f && h.pose) ch.pose = h.pose;
    }
    applyEntityChanges(SYS, R.room, R.sid, t, ch);
  }
  function goHome(R, t) {
    if (R.stay || !cfg(R.room).back) return finish(R, { home: flat(t.position, R.home.position) < 0.3 });
    const pts = [t.position.slice()]; for (let i = R.trail.length - 1; i >= 0; i--) add(pts, R.trail[i]);
    if (R.drift || pts.length > 64) { if (ask(R, 'home', 30)) R.state = 'home'; else finish(R); return; }
    const len = pts.length > 1 ? validPath({ ...R, legs: 1 }, t, pts, 'back') : 0;
    if (!len) return finish(R, { home: flat(t.position, R.home.position) < 0.3 });
    R.n = ++seq; walk(R, t, pts, len, 'back');
  }

  /** Soco do NPC: 1d3 na ficha (ou no PV do token). Nunca derruba: para em 1 PV; quem mata é o mestre. */
  function blow(R, t, foe) {
    R.blows++; R.blowAt = now();
    fxTo(R.room, R.sid, t, { type: 'act.strike', a: t.id, t: foe.id, kind: 'punch' });
    const room = R.room, dmg = 1 + Math.floor(rnd() * 3), actor = foe.actorId && room.state.actors[foe.actorId]; let took = 0;
    if (actor && !actor.stub) {
      const sys = room.state.systems?.[actor.systemId] || BUILTIN_SYSTEMS[actor.systemId], res = sys?.damageResource || 'pv';
      const o = res.split('.').reduce((v, k) => (v == null ? v : v[k]), actor.data), cur = Number(o?.value);
      if (/^[\w.]+$/.test(res) && Number.isFinite(cur) && cur > 1) { const next = Math.max(1, cur - dmg), before = clone(actor); took = cur - next; o.value = next; scheduleSave(room); sendActorChange(room, before, actor, { [`data.${res}.value`]: next }); }
    } else { const h = foe.stats?.hp, cur = Number(h?.value); if (cur > 1) { const next = Math.max(1, cur - dmg); took = cur - next; applyEntityChanges(SYS, room, R.sid, foe, { 'stats.hp': { ...h, value: next } }); } }
    postSystem?.(room, `👊 **${t.name || 'NPC'}** revidou em **${foe.name || 'alguém'}**${took ? ` (${took} de dano)` : ''}.`);
  }

  function step(R) {
    const t = tokOf(R); if (!t) return live.delete(keyOf(R.room, R.sid, R.id));
    if (able(R.room, R.sid, t) !== 'move') return finish(R);
    const T = now(), foe = byOf(R), th = threatOf(R);
    if (R.state === 'home') { if (T - R.askAt > ASK_MS) finish(R); return; }
    if (R.state === 'ask') { if (T - R.askAt > ASK_MS) { if (R.trail.length > 1) { stand(R, t); return bubble(R.room, R.sid, t, '😨'); } live.delete(keyOf(R.room, R.sid, R.id)); if (t.react) applyEntityChanges(SYS, R.room, R.sid, t, { react: null }); bubble(R.room, R.sid, t, '😨'); } return; }
    if (R.state === 'move') t.position = posAt(R);                                 // sem aviso: os clientes calculam a mesma conta
    if (R.moving === 'back' && R.state === 'move') { if (R.v * (T - R.t0) / 1000 >= R.len) finish(R, { home: true }); return; }
    const arrived = R.state === 'move' && R.v * (T - R.t0) / 1000 >= R.len, d = th ? flat(th, t.position) : 99;
    if (R.k === 'chase' || R.k === 'counter') {
      const over = T - R.t > CHASE_MS || !foe || (api.isDeadTok?.(R.room, foe)) || api.isDownTok?.(R.room, foe) || foe.vehicleId || foe.hidden || flat(t.position, R.home.position) > 30 || R.blows >= BLOWS;
      if (over) { if (R.state === 'move') stand(R, t); else if (T - R.holdAt > HOLD[R.k]) goHome(R, t); return; }
      if (d <= TOUCH && Math.abs(th[1] - t.position[1]) < 1.2) {
        if (R.state === 'move') stand(R, t);
        if (R.k === 'counter' && cfg(R.room).damage && T - R.blowAt >= BLOW_MS) blow(R, t, foe);
        return;
      }
      if (T - R.askAt > 700 && (arrived || R.state === 'hold' || flat(th, R.goal) > 1.5)) askFor(R); // segue andando enquanto espera o caminho novo
      if (arrived) stand(R, t);
      return;
    }
    if (arrived) stand(R, t);
    if (R.state !== 'hold') return;
    const near = R.k === 'flee' ? 9 : 3;
    if (d < near && R.legs < (R.k === 'flee' ? 3 : 5) && T - R.askAt > 700) return void askFor(R);
    if ((T - R.holdAt > HOLD[R.k] && d > near) || T - R.holdAt > 60000) goHome(R, t); // agressor plantado ao lado: volta assim mesmo, o posto não fica vazio
  }
  function tick() {
    for (const R of [...live.values()]) { try { step(R); } catch (err) { console.warn('[npcReact]', err); live.delete(keyOf(R.room, R.sid, R.id)); } }
    if (!live.size && timer) { clearInterval(timer); timer = null; }
  }

  handlers['npc.provoke'] = (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId], t = sc?.entities[msg.id], by = sc?.entities[msg.by];
    if (t?.kind !== 'token' || by?.kind !== 'token' || t === by || !KINDS.has(msg.kind)) throw new Error('Pedido inválido');
    if (!isGM(client) && (!ownsEntity(client, room, by) || msg.sceneId !== room.state.activeSceneId || !canSeeEntity(client, t))) throw new Error('Você não controla este token');
    if (api.isDeadTok?.(room, by)) return { ok: false };
    const a = posOf(room, msg.sceneId, by), d = flat(a, t.position), slack = drift(t);
    if (d > (msg.kind === 'hit' ? 90 : 4) + slack) return { ok: false, reason: 'longe' };
    const k = start(room, msg.sceneId, t, { by, client, push: msg.kind === 'shove' && d < 2.6 ? msg.push : null });
    return { ok: !!k, k };
  };
  handlers['npc.react.path'] = (client, room, msg) => {
    const R = live.get(keyOf(room, msg.sceneId, msg.id)); if (!R || R.exec !== client || R.n !== msg.n || !R.askAt) return { ok: false };
    const t = tokOf(R); if (!t || able(room, R.sid, t) !== 'move') { finish(R); return { ok: false }; }
    if (R.state === 'home') {                                                       // volta de quem estava desenhado longe do lugar (garçom)
      const pts = Array.isArray(msg.pts) && msg.pts.length < 64 && msg.pts.every(num3) && flat(msg.pts.at(-1), R.home.position) < 1.3 ? [...msg.pts, R.home.position.slice()] : null, l = pts && validPath(R, t, pts, 'back');
      if (l) walk(R, t, pts, l, 'back'); else finish(R); return { ok: !!l };
    }
    const len = msg.pts ? validPath(R, t, msg.pts, R.k) : false;
    if (len) { walk(R, t, msg.pts, len); return { ok: true }; }
    if (R.state === 'ask') { if (drift(t) && !R.legs) live.delete(keyOf(room, R.sid, R.id)); else stand(R, t); bubble(room, R.sid, t, R.k === 'chase' || R.k === 'counter' ? '😠' : '😨'); }  // sem saída: encolhe e encara
    return { ok: false };
  };
  handlers['npc.react.stop'] = (client, room, msg) => { if (!isGM(client)) throw new Error('Apenas o mestre'); const R = live.get(keyOf(room, msg.sceneId, msg.id)); if (R) finish(R); return { ok: !!R }; };

  /** Outros módulos (3.2): { k: 'roubado'|'batida'|'explosao', by (id), from [x,y,z] } → o NPC só se afasta */
  api.npcReact = (room, sid, id, { k, by = null, from = null } = {}) => {
    const sc = room.state.scenes[sid], t = sc?.entities[id]; if (!t) return null;
    // fuga simples também no roubo: perseguir quem já entrou no carro parava o motorista no mesmo lugar
    return start(room, sid, t, { by: by ? sc.entities[by] : null, from, allow: ['flee', 'scared'], stay: k === 'roubado' || k === 'batida' }); // motorista a pé: o lugar onde desceu é o meio da rua, não volta para lá
  };
  api.npcReact.active = (room, sid, id) => live.has(keyOf(room, sid, id));

  // o mestre (ou qualquer outra regra) mexeu no NPC: a mão dele manda
  const taken = (client, room, sid, t) => { if (client === SYS || t?.kind !== 'token') return; const key = keyOf(room, sid, t.id); if (room.clients.has(client) && isGM(client) && isReactor(t)) { gmHeld.set(key, now()); if (gmHeld.size > 400) gmHeld.clear(); } const R = live.get(key); if (R) finish(R, { keep: true }); };
  entityChangeHooks.push((client, room, sid, e, ch) => { if (ch && 'position' in ch) taken(client, room, sid, e); });
  const drag = handlers.drag; if (drag) handlers.drag = (client, room, msg) => { const t = room.state.scenes[msg?.sceneId]?.entities[msg?.id]; if (isReactor(t) && isGM(client)) taken(client, room, msg.sceneId, t); return drag(client, room, msg); };
  roomOpenHooks.push(room => { for (const sc of Object.values(room.state.scenes || {})) for (const t of Object.values(sc.entities || {})) if (t.react) delete t.react; });
  return { tick, live, start, able }; // para o teste em Node
}
