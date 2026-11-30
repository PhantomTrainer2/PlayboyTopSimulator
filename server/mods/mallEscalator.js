// V7 (Z, item 33 bloco 2) — escada rolante do shopping CARREGA tokens (servidor).
// Escada = prop 'stairs' com nome "Escada rolante…" (ou `escalator: {dir}`), mesma geometria de levels.js (stairEnds).
// O tick (~15 Hz) só existe enquanto houver token na zona de alguma escada: nasce num evento (token criado/movido
// dentro da zona) e para quando nenhum token está mais na zona. Cena sem escada: nunca arma o tick.
//  - Entra: token vivo, livre (não travado, não derrubado, não em veículo/montaria/móvel, fora de combate), pés dentro da
//    zona no andar da rampa (y bate com a rampa ± 0,6 m) e pelo menos 1 m antes da saída.
//  - Anda: a posição na rampa avança 0,45 m/s no sentido do fluxo (dir 'up' = do térreo ao andar de cima). Se o jogador
//    anda, a posição dele é a base (token.move/ drag) e a esteira soma aos próprios passos. Enquanto ele arrasta o
//    token (drag recente) a esteira não grava nada; o quanto ela teria levado vai junto no token.move de soltar (sem
//    salto: o cliente só recebe a posição final).
//  - Altura: y = andar de baixo + (distância na rampa)·(altura/comprimento) + 0,055 (topo das pisadas visuais).
//  - Parede: a cada passo confere linha livre (reach.blocked); se bater, solta e não reentra por 1,5 s.
//  - Sai: ao chegar ao patamar de saída grava exatamente a ponta de cima/baixo (y do andar de destino) e solta.
//    Sai também se alguém tira o token da zona (soltou fora, mestre moveu): solta na hora, sem ganho pendente (W4).
//  - Não empurra token que o mestre (ou qualquer um) está arrastando; não mexe em token de mesa travado (locked).
//  - Dono: a esteira move qualquer token vivo na zona (é ambiente; ver agents.md, V7-Z): a regra de permissão vale para
//    o que o JOGADOR faz com o próprio token (playerMayChange), não para a esteira.
//  - escalator.stats (só mestre): { ticks, meanMs, maxMs, activeTimers } para o teste de custo.

import { reachBlocked } from '../../public/js/shared/reach.js';

export const SPEED = 0.45;     // m/s da esteira
export const TICK_MS = 66;     // ~15 Hz
export const DRAG_HOLD = 1000; // ms sem arrasto recente para o token voltar a ser da esteira (drag também chega por P2P em amostras de ~0,4 s)
const HOLD_MS = 1500;          // ms sem reentrar depois de sair ou bater
const CATCH = 0.5;             // m/s: ritmo em que o ganho da esteira no soltar (arrasto) é entregue ao token (sem salto)
const LAND = 0.55;             // patamar além das pontas (igual a stairEnds em levels.js)
const TREAD_Y = 0.055;         // altura do topo das pisadas visuais sobre a linha da rampa (public/js/mods/mallEscalator.js)
const TREAD_CLEAR = 1.0;       // m antes da saída em que ainda se pode entrar
const NOT_FREE_POSES = ['lie', 'sleep', 'dead', 'sit', 'carry', 'hidden'];
const SYS = { user: { id: 'escada', name: 'Escada rolante', role: 'gm' }, cid: 'server' };

const stats = { ticks: 0, sumMs: 0, maxMs: 0, timers: 0, writeMs: 0, writes: 0 };

const isEsc = e => e?.kind === 'prop' && (e.primitive === 'stairs' || !!e.stairs) && (!!e.escalator || /Escada rolante/.test(e.name || ''));

function geom(e) {
  const p = e.position || [0, 0, 0], ry = e.rotation?.[1] || 0, sc = e.scale || [1, 1, 1];
  const len = (e.params?.length ?? 4.5) * Math.abs(sc[2] ?? 1);
  const hgt = (e.params?.height ?? 3) * Math.abs(sc[1] ?? 1);
  return {
    id: e.id, p, c: Math.cos(ry), s: Math.sin(ry),
    w: (e.params?.w ?? 1.2) * Math.abs(sc[0] ?? 1), len, hgt, tan: hgt / len,
    flow: (e.escalator?.dir ?? e.dir) === 'down' ? -1 : 1,
  };
}
const toLocal = (g, x, z) => { const dx = x - g.p[0], dz = z - g.p[2]; return [dx * g.c - dz * g.s, dx * g.s + dz * g.c]; };
const toWorld = (g, lx, lz) => [+(g.p[0] + lx * g.c + lz * g.s).toFixed(3), +(g.p[2] - lx * g.s + lz * g.c).toFixed(3)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** Altura da linha da rampa (sem o topo das pisadas) em lz. */
const floorY = (g, lz) => g.p[1] + clamp(lz, 0, g.len) * g.tan;
/** Altura do pé na rampa: +TREAD_Y no lance; nos patamares esse ajuste desce linear até o piso (sem degrau). */
const rideY = (g, lz) => {
  if (lz < 0) return g.p[1] + TREAD_Y * Math.max(0, 1 + lz / LAND);
  if (lz > g.len) return g.p[1] + g.hgt + TREAD_Y * Math.max(0, 1 - (lz - g.len) / LAND);
  return floorY(g, lz) + TREAD_Y;
};
/** Paredes/portas/janelas perto da escada (caixa da rampa + 2 m): só elas entram no teste de linha livre. */
const nearStructs = (g, structs) => {
  const xs = [], zs = [];
  for (const lx of [-g.w / 2 - 2, g.w / 2 + 2]) for (const lz of [-LAND - 2, g.len + LAND + 2]) { const [x, z] = toWorld(g, lx, lz); xs.push(x); zs.push(z); }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  return structs.filter(e => !e.a || !e.b || (Math.max(e.a[0], e.b[0]) >= x0 && Math.min(e.a[0], e.b[0]) <= x1 && Math.max(e.a[1], e.b[1]) >= z0 && Math.min(e.a[1], e.b[1]) <= z1));
};
const facingOf = g => Math.atan2(g.flow * g.c, g.flow * g.s);
const inBox = (g, lx, lz) => Math.abs(lx) <= g.w / 2 + 0.1 && lz >= -LAND && lz <= g.len + LAND;
const exitLz = g => (g.flow > 0 ? g.len + LAND : -LAND);
const exitY = g => g.p[1] + (g.flow > 0 ? g.hgt : 0);

export function register(api) {
  const { handlers, isGM, isDeadToken, applyEntityChanges, entityChangeHooks, messageGuards, sendEntityUpdate, scheduleSave } = api;
  const rooms = new WeakMap(); // room -> { sceneId, timer, last, carried: Map, holds: Map, accum: Map, drags: Map }
  const st = room => {
    let R = rooms.get(room);
    if (!R) rooms.set(room, R = { sceneId: null, timer: null, last: 0, carried: new Map(), holds: new Map(), accum: new Map(), drags: new Map(), quiet: new Map() });
    return R;
  };
  // lista de tokens por cena, em cache de 1 s (o tick não varre a cena inteira a cada quadro)
  const tokCache = new WeakMap();
  const tokensOf = sc => {
    const ents = sc?.entities;
    if (!ents) return [];
    // V7 Z: índice exato de tokens da sala (invlink.js) quando existe; o cache de 1 s fica como reserva
    const indexed = api.invLink?.tokensIn?.(ents);
    if (indexed) return indexed;
    const now = Date.now(), c = tokCache.get(ents);
    if (c && now - c.at < 1000) return c.list;
    const list = Object.values(ents).filter(t => t.kind === 'token');
    tokCache.set(ents, { at: now, list });
    return list;
  };
  // lista de escadas por cena, em cache (2 s, e zerada quando uma escada muda ou é criada/apagada)
  const escCache = new WeakMap();
  const escalatorsOf = sc => {
    const ents = sc?.entities;
    if (!ents) return [];
    const now = Date.now(), c = escCache.get(ents);
    if (c && now - c.at < 2000) return c.list;
    const list = Object.values(ents).filter(isEsc).map(geom);
    // centro e raio da zona (só para descartar tokens longe antes das checagens caras, ver tick)
    for (const g of list) { const [cx, cz] = toWorld(g, 0, g.len / 2); g.cx = cx; g.cz = cz; g.reach = g.len / 2 + LAND + g.w / 2 + 1.0; }
    if (list.length) {
      const structs = Object.values(ents).filter(e => e.kind === 'wall' || e.kind === 'door' || e.kind === 'window');
      for (const g of list) g.near = nearStructs(g, structs);
    }
    escCache.set(ents, { at: now, list });
    return list;
  };

  /** Token livre para a esteira agora (sem olhar a zona). */
  function free(room, t) {
    if (!t || t.kind !== 'token' || t.locked) return false;
    if (isDeadToken(room, t) || NOT_FREE_POSES.includes(t.pose) || t.fall) return false;
    if (t.vehicleId || t.mountId || t.furniture?.id || t.carry?.id || t.climbing) return false;
    const c = room.state.combat;
    if (c?.active && (c.combatants || []).some(x => x.tokenId === t.id)) return false;
    return true;
  }

  /** Entrada: token na zona, no andar da rampa, com espaço antes da saída. Devolve { g, lx, lz } ou null. */
  function entryOf(escs, t) {
    if (!Array.isArray(t.position)) return null;
    for (const g of escs) {
      const [lx, lz] = toLocal(g, t.position[0], t.position[2]);
      if (!inBox(g, lx, lz)) continue;
      const okSide = g.flow > 0 ? lz <= g.len - TREAD_CLEAR : lz >= TREAD_CLEAR;
      if (!okSide) continue;
      if (Math.abs((t.position[1] || 0) - floorY(g, lz)) > 0.6) continue;
      return { g, lx, lz };
    }
    return null;
  }

  function maybeArm(room, sceneId, t) {
    const sc = room.state.scenes[sceneId];
    if (!sc || !free(room, t)) return;
    const escs = escalatorsOf(sc);
    if (!escs.length || !entryOf(escs, t)) return;
    // V8 (causa da descida que não entrava): a lista de tokens tem cache de 1 s. Um token criado dentro desse prazo não
    // aparecia no tick; o tick via "nenhum vivo" e parava (stop), sem novo evento para armar de novo. Zera o cache aqui.
    tokCache.delete(sc.entities);
    arm(room, sceneId);
  }

  function arm(room, sceneId) {
    const R = st(room);
    R.sceneId = sceneId;
    if (R.timer) return;
    R.last = Date.now();
    R.timer = setInterval(() => tickSafe(room), TICK_MS);
    R.timer.unref?.();
    stats.timers++;
  }

  function stop(R) {
    if (R.timer) { clearInterval(R.timer); R.timer = null; stats.timers--; }
    R.carried.clear(); R.accum.clear();
  }

  /** Grava a posição da esteira: sem clonar a ficha e sem os ganchos de alteração (são caros e não importam para posição);
   *  o que muda é o mesmo que applyEntityChanges faz: salva a mesa e difunde a atualização a quem vê o token. */
  function write(room, R, t, position, facing) {
    const w0 = performance.now();
    const before = { ...t };
    Object.assign(t, { position, facing });
    scheduleSave(room);
    sendEntityUpdate(room, R.sceneId, before, t, { position, facing }, { by: SYS.user.id });
    stats.writeMs += performance.now() - w0; stats.writes++;
  }

  function release(R, id, now, hold = HOLD_MS, why = '?') {
    (R.why ||= {})[id] = why + '@' + now;
    R.carried.delete(id);
    if (hold) R.holds.set(id, now + hold);
  }

  function tickSafe(room) {
    try { tick(room); } catch (err) { console.warn('[escada rolante]', err?.message || err); }
  }

  function tick(room) {
    const t0 = performance.now();
    const R = st(room);
    const sc = room.state.scenes[R.sceneId];
    const escs = escalatorsOf(sc);
    if (!escs.length) { stop(R); return; }
    const now = Date.now();
    const dt = clamp((now - R.last) / 1000, 0, 0.25);
    R.last = now;
    const byId = new Map(escs.map(g => [g.id, g]));
    let live = 0;
    for (const t of tokensOf(sc)) {
      if (sc.entities[t.id] !== t) continue; // apagado desde a última lista
      let cr = R.carried.get(t.id);
      if (!cr) {
        // V7 (Z, custo): token longe de todas as escadas não passa das checagens (a cena do shopping tem dezenas de NPCs)
        if (!Array.isArray(t.position) || !escs.some(g => Math.abs(t.position[0] - g.cx) <= g.reach && Math.abs(t.position[2] - g.cz) <= g.reach)) continue;
        if ((R.holds.get(t.id) || 0) > now || !free(room, t)) continue;
        const d = R.drags.get(t.id);
        if (d && now - d.t < DRAG_HOLD) continue; // arrastando: entra depois de soltar
        const en = entryOf(escs, t);
        if (!en) continue;
        cr = { escId: en.g.id, lz: en.lz, lx: en.lx, last: null };
        R.carried.set(t.id, cr);
      }
      const g = byId.get(cr.escId);
      if (!g || !free(room, t)) { release(R, t.id, now, 0, !g ? 'nog' : 'notfree'); continue; }
      live++;
      step(room, R, t, cr, g, now, dt);
    }
    for (const id of [...R.carried.keys()]) if (!sc.entities[id]) R.carried.delete(id);
    const ms = performance.now() - t0;
    stats.ticks++; stats.sumMs += ms; stats.maxMs = Math.max(stats.maxMs, ms);
    if (!live) stop(R);
  }

  function step(room, R, t, cr, g, now, dt) {
    const d = R.drags.get(t.id);
    if (d && now - d.t < DRAG_HOLD) {
      // o jogador anda com o próprio token: a esteira só anota o quanto levaria (entregue no token.move)
      const [lx, lz] = toLocal(g, d.x, d.z);
      if (inBox(g, lx, lz)) R.accum.set(t.id, (R.accum.get(t.id) || 0) + g.flow * SPEED * dt);
      cr.last = null; // a próxima posição gravada vem da posição que o jogador deixou
      return;
    }
    const cur = t.position;
    if (!cr.last || Math.hypot(cur[0] - cr.last[0], cur[2] - cr.last[2]) > 0.005) {
      const [lx, lz] = toLocal(g, cur[0], cur[2]);
      if (!inBox(g, lx, lz)) { release(R, t.id, now, 0, 'left'); return; } // W4 (item 33) S1: tiraram o token da escada: solta já, sem ganho pendente
      cr.lx = lx; cr.lz = lz;
      cr.last = cur.slice(); // W4 (item 33) S2: tick ímpar (sem gravação) não relê a mesma base
    }
    cr.lz += g.flow * SPEED * dt;
    if (cr.pend) { // ganho pendente do arrasto: entregue aos poucos, no mesmo sentido do fluxo
      const k = Math.sign(cr.pend) * Math.min(Math.abs(cr.pend), CATCH * dt);
      cr.lz += k; cr.pend -= k;
      if (Math.abs(cr.pend) < 1e-4) cr.pend = 0;
    }
    const ex = exitLz(g);
    const reached = g.flow > 0 ? cr.lz >= ex : cr.lz <= ex;
    if (reached) {
      const [x, z] = toWorld(g, cr.lx, ex);
      const pos = [x, +exitY(g).toFixed(3), z];
      if (!blockedAt(g, t, pos)) write(room, R, t, pos, facingOf(g));
      release(R, t.id, now, HOLD_MS, 'exit');
      return;
    }
    // V7 (Z, custo): a posição interna anda a cada tick, mas a gravação (difusão) sai a cada 2 ticks (~133 ms). Com
    // 0,45 m/s o passo é de 6 cm; o cliente interpola. Chegando à saída, grava na hora.
    cr.n = (cr.n || 0) + 1;
    const [x, z] = toWorld(g, cr.lx, cr.lz);
    const pos = [x, +rideY(g, cr.lz).toFixed(3), z];
    if (cr.n % 2 === 1) return;
    if (blockedAt(g, t, pos)) { release(R, t.id, now, HOLD_MS, 'wall' + JSON.stringify(pos)); return; }
    write(room, R, t, pos, facingOf(g));
    cr.last = pos.slice();
  }

  /** Linha livre (mão do token → ponto novo) contra as paredes/portas/janelas perto da escada. */
  function blockedAt(g, t, pos) {
    const dd = Math.hypot(pos[0] - t.position[0], pos[2] - t.position[2]);
    if (dd < 0.01) return false;
    return !!reachBlocked(g.near || [], t, { id: t.id, kind: 'token', position: pos });
  }

  // ---- ganchos: arrastar (registrar), mover/criar (armar), entregar ao soltar (somar o que a esteira levou)
  // arrasto: guarda de mensagem (vê TODAS as mensagens, inclusive as amostras P2P 'audit' que o moveLimit descarta)
  messageGuards.push((client, room, msg) => {
    if (msg?.t !== 'drag' || !msg.id || !Array.isArray(msg.position)) return;
    const R = st(room);
    if ((R.quiet.get(msg.id) || 0) > Date.now()) return; // arrasto atrasado (throttle) logo depois de soltar: não conta
    R.drags.set(msg.id, { t: Date.now(), x: Number(msg.position[0]), z: Number(msg.position[2]) });
  });
  const prevMove = handlers['token.move'];
  handlers['token.move'] = (client, room, msg) => {
    const R = rooms.get(room);
    const acc = R?.accum.get(msg?.id);
    if (R && R.drags.has(msg?.id)) { R.drags.delete(msg.id); R.quiet.set(msg.id, Date.now() + 400); } // soltou: a esteira volta já neste quadro
    if (acc && Array.isArray(msg.position)) {
      R.accum.delete(msg.id);
      // V8 (salto no commit): o ganho não é somado de uma vez à posição do soltar (isso teletransportava o token em
      // até 0,9 m). Fica pendente no próprio estado da esteira e é entregue a CATCH m/s, em cima do ritmo normal.
      const cr = R.carried.get(msg.id);
      if (cr) cr.pend = (cr.pend || 0) + acc;
      R.lastGain = { id: msg.id, acc: +acc.toFixed(4), t: Date.now() };
    }
    return prevMove(client, room, msg);
  };
  const prevCreate = handlers['entity.create'];
  handlers['entity.create'] = (client, room, msg) => {
    const out = prevCreate(client, room, msg);
    const sc = room.state.scenes[msg?.sceneId];
    for (const id of out?.ids || []) { const t = sc?.entities[id]; if (isEsc(t)) escCache.delete(sc.entities); }
    for (const id of out?.ids || []) { const t = sc?.entities[id]; if (t?.kind === 'token') maybeArm(room, msg.sceneId, t); }
    return out;
  };
  entityChangeHooks.push((client, room, sceneId, e, changes) => {
    if (client === SYS || e?.kind !== 'token' || !changes || !('position' in changes)) return;
    maybeArm(room, sceneId, e);
  });
  // mudança da própria escada (direção, mover o prop): a zona mudou — o tick reavalia a cada passo
  entityChangeHooks.push((client, room, sceneId, e) => {
    if (client === SYS || !isEsc(e)) return;
    const sc = room.state.scenes[sceneId];
    escCache.delete(sc?.entities);
    for (const t of Object.values(sc?.entities || {})) if (t.kind === 'token' && free(room, t)) maybeArm(room, sceneId, t);
  });

  handlers['escalator.stats'] = (client, room) => {
    if (!isGM(client)) throw new Error('Só o mestre');
    const R = rooms.get(room);
    const dbg = R ? { why: R.why || {}, carried: Object.fromEntries([...R.carried].map(([k, v]) => [k, { escId: v.escId, lz: v.lz, pend: v.pend || 0 }])), accum: Object.fromEntries(R.accum), drags: [...R.drags.keys()], armed: !!R.timer, lastGain: R.lastGain || null } : null;
    return { ...stats, meanMs: stats.ticks ? +(stats.sumMs / stats.ticks).toFixed(4) : 0, maxMs: +stats.maxMs.toFixed(4), dbg };
  };
}
