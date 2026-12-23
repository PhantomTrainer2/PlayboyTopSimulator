// V9 (3.2g) — metrô entrável, lado do servidor. A linha é uma entidade (`metro: { v, line, run }`) e o passageiro guarda
// `ride = { line, t, c, x, z, f, seat }` com coordenadas LOCAIS do vagão: a posição no mundo sai do relógio
// (public/js/shared/metroLine.js), a mesma conta no servidor e no cliente, sem mensagem por quadro.
//   metro.board { sceneId, id, line, train, car, x?, z? }   (`t` é o tipo da mensagem: não serve de campo)   metro.walk { sceneId, id, x, z, f, final }
//   metro.sit { sceneId, id, seat|null }              metro.leave { sceneId, id, position }
//   metro.ctl { sceneId, line, op: 'stop'|'go' } (mestre)   metro.stats (mestre)
// Só `ride` é o vínculo (o jogador não o escreve por entity.update). Carregado: o corpo leva uma cópia do `ride` de quem
// carrega. api.metroPos(room, sid, tok) é lida por mods/livePos.js.
import { allLiveRooms } from '../rooms.js';
import { SPEC, SEATS, isLine, trainAt, carPose, poseAt, toLocal, ridePose, nearestS, stoppedByGM, stopRun, goRun, innerFree, innerCrosses } from '../../public/js/shared/metroLine.js';

export const TICK_MS = 500;
const TOL_MS = 600;          // folga de rede/relógio na porta
const BOARD_STALE_MS = 1500; // movimento do mestre que já vinha a caminho quando embarcou
const WRITE_FAR = 6;         // posição gravada por outro código a mais disto do vagão = tiraram o token do trem
const LAG_MS = [0, -300, -600]; // tok.position no servidor tem até TICK_MS de atraso (≈5 m a 10 m/s)
const TOKENS_MS = 2000;      // de quanto em quanto tempo o relógio refaz a lista de tokens da cena
const SYS = { user: { id: null, name: 'Metrô', role: 'gm' }, cid: 'server' };
const r3 = n => Math.round(n * 1000) / 1000;
const finite = p => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every(n => typeof n === 'number' && Number.isFinite(n));

export function register(api) {
  const { handlers, isGM, ownsEntity, canSeeEntity, send, applyEntityChanges, entityChangeHooks, isDeadToken, combatMoveCheck, refKeys } = api;
  refKeys.push('ride.line'); // cena duplicada/importada: o passageiro aponta para a linha da cópia

  const cache = new WeakMap();   // cena → ids das linhas
  const tokens = new WeakMap();  // cena → { at, ids } dos tokens (o relógio não varre o mapa inteiro a cada passo)
  const rooms = new WeakMap();   // sala → { walk, boarded, swept, hit }
  const stats = { ticks: 0, sumMs: 0, maxMs: 0, riders: 0, lines: 0, hits: 0 };
  const mem = room => {
    let m = rooms.get(room);
    if (!m) rooms.set(room, (m = { walk: new Map(), boarded: new Map(), swept: new Map(), hit: new Map() }));
    return m;
  };
  const linesIn = sc => {
    let ids = cache.get(sc);
    if (ids && !ids.every(id => isLine(sc.entities[id]))) ids = null;
    if (!ids) cache.set(sc, (ids = Object.keys(sc.entities).filter(id => isLine(sc.entities[id]))));
    return ids;
  };
  const tokensIn = (sc, now) => {
    let c = tokens.get(sc);
    if (!c || now - c.at >= TOKENS_MS) tokens.set(sc, (c = { at: now, ids: Object.keys(sc.entities).filter(id => sc.entities[id].kind === 'token') }));
    return c.ids;
  };
  const lineOf = (sc, id) => (typeof id === 'string' && isLine(sc?.entities?.[id]) ? sc.entities[id] : null);
  const validRide = (line, r) => Number.isInteger(r?.t) && r.t >= 0 && r.t < (line.trains || 1) && Number.isInteger(r.c) && r.c >= 0 && r.c < (line.cars || SPEC.CARS) && Number.isFinite(r.x) && Number.isFinite(r.z);
  const down = (room, tok) => !!(api.isDeadTok || isDeadToken)?.(room, tok) || !!api.isDownTok?.(room, tok);
  const carriedBy = (sc, id) => Object.values(sc.entities).find(t => t.kind === 'token' && t.carry?.id === id) || null;
  const bodyOf = (sc, tok) => (tok.carry?.id && sc.entities[tok.carry.id]?.kind === 'token' ? sc.entities[tok.carry.id] : null);
  const standing = tok => (tok.pose === 'sit' ? { pose: null } : {});

  /** Posição no mundo de quem está no trem: { x, y, z, facing } ou null. */
  function worldOf(sc, ride, now = Date.now()) {
    const e = lineOf(sc, ride?.line);
    if (!e || !validRide(e.metro.line, ride)) return null;
    const w = ridePose(e.metro.line, e.metro.run, ride, now, {});
    w.x = r3(w.x); w.z = r3(w.z); w.facing = r3(w.facing);
    return w;
  }
  api.metroPos = (room, sid, tok) => {
    const w = tok?.ride ? worldOf(room.state.scenes[sid], tok.ride) : null;
    return w ? [w.x, w.y, w.z] : null;
  };

  /** Trem t com a porta aberta agora (com a folga de rede) ou null. */
  function openTrain(line, run, t, now) {
    for (const dt of [0, -TOL_MS, TOL_MS]) {
      const T = trainAt(line, run, t, now + dt, {});
      if (T.dwell && T.doors >= 0.6) return T;
    }
    return null;
  }

  // ---------------------------------------------------------------- entrar e sair do vínculo
  /** Grava o `ride` (e o do corpo carregado). */
  function attach(client, room, sid, sc, tok, ride) {
    const w = worldOf(sc, ride);
    if (!w) return false;
    mem(room).boarded.set(tok.id, { t: Date.now(), x: w.x, z: w.z });
    for (const [t, r] of [[tok, ride], [bodyOf(sc, tok), { ...ride, seat: null }]]) {
      if (t) applyEntityChanges(client, room, sid, t, { ride: r, position: [w.x, w.y, w.z], facing: w.facing });
    }
    return true;
  }
  /** Solta do trem; `position` opcional (senão fica onde o vagão está agora). O corpo carregado sai junto (gancho abaixo). */
  function detach(client, room, sid, sc, tok, position = null) {
    if (!tok.ride) return;
    const w = position ? null : worldOf(sc, tok.ride);
    const m = mem(room);
    m.walk.delete(tok.id);
    m.hit.set(tok.id, Date.now()); // acabou de sair do trem: não é atropelado por ele (o mestre pode estar arrastando)
    applyEntityChanges(client, room, sid, tok, { ride: null, ...standing(tok), ...(position ? { position: position.slice() } : w ? { position: [w.x, w.y, w.z] } : {}) });
  }

  /** Ponto da rua embaixo da linha, 1,2 m ao lado do eixo (no eixo ficam os pilares), do lado `side` (+1/−1). */
  function streetPoint(line, x, z, side = 1) {
    const P = poseAt(line, nearestS(line, x, z, true).s, {});
    return [r3(P.x - P.dz * 1.2 * side), 0.06, r3(P.z + P.dx * 1.2 * side)];
  }
  /** Desce na rua quem está numa dessas linhas: ela vai sumir de baixo dos pés. */
  function unload(client, room, sid, sc, lines, skip = null, side = 1) {
    for (const t of Object.values(sc.entities)) {
      if (t.kind !== 'token' || skip?.has(t.id) || !lines.includes(t.ride?.line)) continue;
      const w = worldOf(sc, t.ride), line = sc.entities[t.ride.line].metro.line;
      detach(client, room, sid, sc, t, streetPoint(line, w?.x ?? t.position[0], w?.z ?? t.position[2], side));
    }
  }

  // ---------------------------------------------------------------- pedidos
  function mine(client, room, msg) {
    const sc = room.state.scenes[msg?.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    if (!isGM(client) && msg.sceneId !== room.state.activeSceneId) throw new Error('Essa cena não está ativa');
    const tok = sc.entities[msg.id];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Esse token não é seu');
    return { sid: msg.sceneId, sc, tok };
  }
  function riding(client, room, msg) {
    const q = mine(client, room, msg), e = lineOf(q.sc, q.tok.ride?.line);
    if (!q.tok.ride || !e || !validRide(e.metro.line, q.tok.ride)) throw new Error('Esse token não está no trem');
    if (!isGM(client) && down(room, q.tok)) throw new Error('Você não consegue se mexer agora');
    if (!isGM(client) && carriedBy(q.sc, q.tok.id)) throw new Error('Você está sendo carregado(a)');
    return { ...q, ride: q.tok.ride, line: e.metro.line, run: e.metro.run, lineEnt: e };
  }
  function combat(client, room, tok, from = null, to = null) {
    const err = combatMoveCheck(client, room, tok.id, from, to, !!to);
    if (err) throw new Error(err);
  }

  handlers['metro.board'] = (client, room, msg) => {
    const { sid, sc, tok } = mine(client, room, msg);
    if (tok.ride) throw new Error('Você já está no trem');
    if (!isGM(client) && tok.locked) throw new Error('Esse token está travado');
    if (down(room, tok)) throw new Error('Você não consegue embarcar assim');
    if (tok.vehicleId || tok.mountId || tok.furniture?.id || tok.climbing || carriedBy(sc, tok.id)) throw new Error('Você está ocupado demais para isso');
    const e = lineOf(sc, msg.line);
    if (!e) throw new Error('Linha do metrô não encontrada');
    if (e.metro.closed) throw new Error('Linha fora de serviço');
    const { line, run } = e.metro, t = msg.train, c = msg.car;
    if (!validRide(line, { t, c, x: 0, z: 0 })) throw new Error('Vagão inválido');
    const T = openTrain(line, run, t, Date.now());
    if (!T) throw new Error('As portas estão fechadas');
    const P = carPose(line, T.s, c, {}), at = api.livePos?.(room, sid, tok) || tok.position, l = toLocal(P, at[0], at[2], {});
    if (!SPEC.DOOR_X.some(x => Math.hypot(l.x - x, l.z - T.side * SPEC.CAR_W / 2) <= 2.5)) throw new Error('Chegue mais perto da porta');
    if (Math.abs((at[1] || 0) - line.floor) > 1.2) throw new Error('Suba até a plataforma');
    combat(client, room, tok);
    let x = msg.x, z = msg.z;
    if (!(Number.isFinite(x) && Number.isFinite(z) && innerFree(x, z, 0.15, T.side) && SPEC.DOOR_X.some(d => Math.hypot(x - d, z - T.side * SPEC.IN_Z) <= 1.8))) {
      x = SPEC.DOOR_X.reduce((a, b) => (Math.abs(l.x - b) < Math.abs(l.x - a) ? b : a));
      z = T.side * 0.9;
    }
    // entra olhando para dentro
    attach(client, room, sid, sc, tok, { line: e.id, t, c, x: r3(x), z: r3(z), f: r3(-T.side * Math.PI / 2), seat: null });
    return { ok: true, ride: tok.ride };
  };

  handlers['metro.walk'] = (client, room, msg) => {
    const { sid, sc, tok, ride, line, run } = riding(client, room, msg);
    const now = Date.now(), m = mem(room), x = msg.x, z = msg.z;
    const refuse = reason => {
      send(client, { t: 'metro.walk', sceneId: sid, id: tok.id, x: ride.x, z: ride.z, f: ride.f, correction: true });
      return { ok: false, reason, x: ride.x, z: ride.z };
    };
    if (!Number.isFinite(x) || !Number.isFinite(z)) return refuse('posição inválida');
    const T = openTrain(line, run, ride.t, now), side = T ? T.side : 0;
    if (!innerFree(x, z, 0.15, side)) return refuse('parede');
    // sentado: levanta para o corredor antes de conferir o passo (o banco está entre o lugar e o corredor)
    const from = ride.seat != null ? { x: ride.x, z: Math.sign(ride.z || 1) * 0.5 } : ride;
    if (innerCrosses(from.x, from.z, x, z, side)) return refuse('parede');
    const prev = m.walk.get(tok.id), dt = prev ? Math.min(1, (now - prev) / 1000) : 1, d = Math.hypot(x - from.x, z - from.z);
    if (d > 8 * dt + 0.6) return refuse('rápido demais');
    const err = d > 0 ? combatMoveCheck(client, room, tok.id, [from.x, 0, from.z], [x, 0, z], true) : null;
    if (err) return refuse(err);
    m.walk.set(tok.id, now);
    const f = Number.isFinite(msg.f) ? r3(msg.f) : ride.f;
    const next = { ...ride, x: r3(x), z: r3(z), f, seat: null };
    const stood = ride.seat != null && tok.pose === 'sit';
    const body = bodyOf(sc, tok);
    if (msg.final || stood) applyEntityChanges(client, room, sid, tok, { ride: next, ...(stood ? { pose: null } : {}) });
    else tok.ride = next; // em andamento: só na memória (o `final` grava)
    if (body?.ride) {
      if (msg.final) applyEntityChanges(client, room, sid, body, { ride: { ...next } });
      else body.ride = { ...next };
    }
    const active = sid === room.state.activeSceneId;
    api.broadcast(room, null, c => (c !== client && (isGM(c) || active) && canSeeEntity(c, tok) ? { t: 'metro.walk', sceneId: sid, id: tok.id, x: next.x, z: next.z, f } : null));
    return { ok: true };
  };

  handlers['metro.sit'] = (client, room, msg) => {
    const { sid, sc, tok, ride } = riding(client, room, msg);
    if (msg.seat == null) {
      applyEntityChanges(client, room, sid, tok, { ride: { ...ride, seat: null, z: ride.seat != null ? r3(Math.sign(ride.z || 1) * 0.5) : ride.z }, ...standing(tok) });
      return { ok: true };
    }
    const S = SEATS[msg.seat];
    if (!Number.isInteger(msg.seat) || !S) throw new Error('Lugar inválido');
    if (tok.carry?.id) throw new Error('Solte quem você carrega antes de sentar');
    if (Object.values(sc.entities).some(t => t.kind === 'token' && t.id !== tok.id && t.ride && t.ride.line === ride.line && t.ride.t === ride.t && t.ride.c === ride.c && t.ride.seat === msg.seat)) throw new Error('Lugar ocupado');
    if (!isGM(client) && Math.hypot(S.x - ride.x, S.z - ride.z) > 1.2) throw new Error('Chegue mais perto do banco');
    applyEntityChanges(client, room, sid, tok, { ride: { ...ride, x: S.x, z: S.z, f: r3(S.f), seat: msg.seat }, pose: 'sit' });
    return { ok: true };
  };

  handlers['metro.leave'] = (client, room, msg) => {
    const { sid, sc, tok, ride, line, run } = riding(client, room, msg);
    const now = Date.now(), T = openTrain(line, run, ride.t, now);
    if (!T && !stoppedByGM(run)) throw new Error('As portas estão fechadas');
    const pos = msg.position;
    if (!finite(pos)) throw new Error('Posição inválida');
    const P = carPose(line, (T || trainAt(line, run, ride.t, now, {})).s, ride.c, {}), l = toLocal(P, pos[0], pos[2], {});
    const sides = T ? [T.side] : [-1, 1];
    if (!sides.some(side => l.z * side >= SPEC.CAR_W / 2 && SPEC.DOOR_X.some(x => Math.hypot(l.x - x, l.z - side * SPEC.CAR_W / 2) <= 1.5))) throw new Error('Desembarque pela porta, do lado da plataforma');
    combat(client, room, tok);
    // fora de estação (linha parada no meio do caminho ou lado sem plataforma) não há como sair do tabuleiro, que fica
    // 0,73 m abaixo do vagão e sem acesso à plataforma: desce na rua
    const S0 = T || trainAt(line, run, ride.t, now, {}), side = l.z >= 0 ? 1 : -1, platform = S0.dwell && side === S0.side;
    const to = platform ? [r3(pos[0]), line.floor, r3(pos[2])] : streetPoint(line, pos[0], pos[2], side);
    detach(client, room, sid, sc, tok, to);
    return { ok: true, position: to, street: !platform };
  };

  handlers['metro.ctl'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const e = lineOf(room.state.scenes[msg?.sceneId], msg.line);
    if (!e) throw new Error('Linha do metrô não encontrada');
    // desligar/ligar a linha é separado de parar/seguir: `run` guarda o relógio congelado e é refeito a cada vez
    if (msg.op === 'close' || msg.op === 'open') {
      const closed = msg.op === 'close';
      if (closed) unload(client, room, msg.sceneId, room.state.scenes[msg.sceneId], [e.id]); // antes: ainda há vagão para achar o ponto
      applyEntityChanges(client, room, msg.sceneId, e, { 'metro.closed': closed });
      return { ok: true, closed };
    }
    if (msg.op !== 'stop' && msg.op !== 'go') throw new Error('Operação inválida');
    const run = (msg.op === 'stop' ? stopRun : goRun)(e.metro.run || { on: true, t0: 0, off: 0 }, Date.now());
    applyEntityChanges(client, room, msg.sceneId, e, { 'metro.run': run });
    return { ok: true, run };
  };

  /** Relógio da sala para o cliente desenhar o trem (o desvio do welcome carrega o tempo de rede e de leitura). */
  handlers['metro.clock'] = () => ({ now: Date.now() });

  handlers['metro.stats'] = (client) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    return { ticks: stats.ticks, avgMs: stats.ticks ? stats.sumMs / stats.ticks : 0, maxMs: stats.maxMs, riders: stats.riders, lines: stats.lines, hits: stats.hits };
  };

  // ---------------------------------------------------------------- quem mais escreve no token
  const wrap = (name, fn) => { const orig = handlers[name]; if (orig) handlers[name] = (client, room, msg) => fn(orig, client, room, msg); };
  /** Movimento do mestre que já vinha a caminho quando o token embarcou (perto do ponto de embarque). */
  const stale = (room, tok, pos) => {
    const b = mem(room).boarded.get(tok.id);
    return !!b && Date.now() - b.t < BOARD_STALE_MS && finite(pos) && Math.hypot(pos[0] - b.x, pos[2] - b.z) <= 4;
  };
  /** Token realmente no trem? `ride` de uma linha que não existe mais é limpo aqui (senão o jogador ficaria congelado). */
  const aboard = (client, room, sid, sc, tok) => {
    if (tok?.kind !== 'token' || !tok.ride) return false;
    if (worldOf(sc, tok.ride)) return true;
    detach(client, room, sid, sc, tok);
    return false;
  };
  // do jogador: ignorados (quem anda no trem usa metro.walk); do mestre: tiram do trem e movem
  for (const name of ['token.move', 'drag']) {
    wrap(name, (orig, client, room, msg) => {
      const sc = room.state.scenes[msg?.sceneId], tok = sc?.entities[msg?.id];
      if (!aboard(client, room, msg?.sceneId, sc, tok)) return orig(client, room, msg);
      if (!isGM(client) || msg.audit || msg.foot || stale(room, tok, msg.position)) return { ignored: 'ride' };
      detach(client, room, msg.sceneId, sc, tok);
      return orig(client, room, msg);
    });
  }
  // o jogador a bordo não se "pendura" em nada de fora do trem (seria sair com a porta fechada)
  const OUTSIDE = ['vehicleId', 'mountId', 'furniture', 'climbing'];
  wrap('entity.update', (orig, client, room, msg) => {
    const sc = room.state.scenes[msg?.sceneId];
    if (sc) for (const u of (msg.updates || [{ id: msg.id, changes: msg.changes }])) {
      const tok = sc.entities[u?.id], ch = u?.changes;
      if (!ch || typeof ch !== 'object' || !aboard(client, room, msg.sceneId, sc, tok)) continue;
      if (!isGM(client)) {
        if ('position' in ch) { delete ch.position; delete ch.facing; }
        for (const k of OUTSIDE) if (ch[k]) delete ch[k];
        continue;
      }
      if (!('position' in ch)) continue;
      const w = worldOf(sc, tok.ride);
      if ('ride' in ch || !finite(ch.position) || stale(room, tok, ch.position) || (w && Math.hypot(ch.position[0] - w.x, ch.position[2] - w.z) <= 1.5)) continue;
      ch.ride = null;
    }
    return orig(client, room, msg);
  });
  api.messageGuards.push((client, room, msg) => {
    if (msg?.t !== 'interact' || !room || isGM(client) || (msg.action !== 'enter' && msg.action !== 'seat')) return undefined;
    if (room.state.scenes[msg.sceneId]?.entities[msg.value?.tokenId]?.ride) throw new Error('Saia do trem primeiro');
    return undefined;
  });
  // carregar não atravessa porta fechada (senão alguém tiraria ou poria gente no trem em movimento)
  api.messageGuards.push((client, room, msg) => {
    if (msg?.t !== 'actions.carry' || !room || isGM(client)) return undefined;
    const sc = room.state.scenes[msg.sceneId] || room.state.scenes[room.state.activeSceneId];
    const c = sc?.entities[msg.carrierId], t = sc?.entities[msg.targetId];
    if (!c || t?.kind !== 'token' || (!c.ride && !t.ride)) return undefined;
    const a = c.ride, b = t.ride;
    if (a && b) {
      if (a.line !== b.line || a.t !== b.t || a.c !== b.c) throw new Error('Vocês estão em vagões diferentes');
      return undefined;
    }
    const r = a || b, e = lineOf(sc, r.line);
    if (e && validRide(e.metro.line, r) && !openTrain(e.metro.line, e.metro.run, r.t, Date.now())) throw new Error('As portas estão fechadas');
    return undefined;
  });
  // o arremesso do corpo chega segundos depois, calculado onde o token estava: com o trem andando, posição e sangue ficariam no ar
  wrap('gore.ragdoll', (orig, client, room, msg) => (room.state.scenes[msg?.sceneId]?.entities[msg?.tokenId]?.ride ? { ok: false, riding: true } : orig(client, room, msg)));
  wrap('entity.create', (orig, client, room, msg) => {
    const r = orig(client, room, msg), sc = room.state.scenes[msg.sceneId];
    if (sc) tokens.delete(sc);
    if ((msg.entities || [msg.entity]).some(e => e?.metro)) cache.delete(sc);
    return r;
  });
  wrap('entity.delete', (orig, client, room, msg) => {
    const sc = room.state.scenes[msg?.sceneId];
    const gone = sc && isGM(client) ? new Set(msg.ids || [msg.id]) : null;
    const lines = gone ? linesIn(sc).filter(id => gone.has(id)) : [];
    // linha apagada: quem estava nela desce no ponto da rua mais próximo, no chão (senão ficaria no ar)
    if (lines.length) unload(client, room, msg.sceneId, sc, lines, gone, 0); // 0 = no próprio eixo (a linha deixa de existir)
    const r = orig(client, room, msg);
    if (lines.length) cache.delete(sc);
    return r;
  });

  entityChangeHooks.push((client, room, sid, e, changes) => {
    if (!changes) return;
    const sc = room.state.scenes[sid];
    if (e.metro && Object.keys(changes).some(k => k === 'metro' || k.startsWith('metro.'))) cache.delete(sc);
    if (e.kind !== 'token' || !sc) return;
    if ('ride' in changes && !e.ride) {
      // saiu do trem por qualquer caminho (desembarque, mestre, teleporte…): o corpo que ele carrega sai junto
      const body = bodyOf(sc, e);
      if (body?.ride) detach(client, room, sid, sc, body, 'position' in changes ? e.position : null);
    }
    if ('carry' in changes) {
      // pegou alguém: o corpo entra (ou sai) do trem junto com quem carrega
      const body = bodyOf(sc, e);
      if (body && e.ride) applyEntityChanges(client, room, sid, body, { ride: { ...e.ride, seat: null } });
      else if (body?.ride) detach(client, room, sid, sc, body, e.position);
    }
    if (!e.ride || 'ride' in changes) return;
    // veículo, montaria, móvel, escalada ou posição longe do vagão (teleporte, ejeção…): saiu do trem
    if (changes.vehicleId || changes.mountId || changes.furniture || changes.climbing) { detach(client, room, sid, sc, e, e.position); return; }
    if ('position' in changes && finite(e.position)) {
      const now = Date.now();
      const far = LAG_MS.every(dt => { const w = worldOf(sc, e.ride, now + dt); return !!w && Math.hypot(e.position[0] - w.x, e.position[2] - w.z) > WRITE_FAR; });
      if (far) detach(client, room, sid, sc, e, e.position);
    }
  });

  /** Atropelado que terminou no tabuleiro não tem por onde sair (0,73 m abaixo do trem, sem acesso à plataforma): vai para a rua. */
  function offDeck(room, sid, tokId, lineId) {
    const sc = room.state.scenes[sid], t = sc?.entities[tokId], e = lineOf(sc, lineId);
    if (!t || !e || t.ride || t.position[1] < 3) return;
    const line = e.metro.line, n = nearestS(line, t.position[0], t.position[2]);
    const platform = n.d >= SPEC.PLAT_EDGE && line.st.some(q => { const d = Math.abs(n.s - q.s); return Math.min(d, line.loop ? line.len - d : d) <= SPEC.PLAT_LEN / 2; });
    if (n.d > SPEC.DECK_HALF || platform) return;
    const P = poseAt(line, n.s, {}), side = -(t.position[0] - P.x) * P.dz + (t.position[2] - P.z) * P.dx < 0 ? -1 : 1;
    applyEntityChanges(SYS, room, sid, t, { position: streetPoint(line, t.position[0], t.position[2], side) });
  }

  // ---------------------------------------------------------------- relógio
  function knock(room, sid, m, tok, lineId, P, T, line, now) {
    if (now - (m.hit.get(tok.id) || 0) < 4000 || tok.pose === 'dead') return;
    const host = [...room.clients].find(c => c.user && c.cid === room.hostCid);
    if (!host) return; // sem mestre conectado não há quem simule o arremesso nem aplique o dano
    m.hit.set(tok.id, now);
    stats.hits++;
    const amount = Math.round(T.v * 1.5);
    // mesmo caminho do trânsito: dano pelo mestre (destr.hurt) e arremesso (mods/vehicles.js)
    send(host, { t: 'destr.hurt', sceneId: sid, list: [{ id: tok.id, amount, type: 'contundente', by: lineId }], from: null });
    api.runoverThrow?.(room, sid, tok, { dx: P.dx * T.dir, dz: P.dz * T.dir, impact: T.v, uid: host.user.id, from: [r3(P.x), line.floor, r3(P.z)], vid: lineId });
    setTimeout(() => offDeck(room, sid, tok.id, lineId), 4500).unref?.(); // depois do arremesso (o ragdoll acaba em ≤ 3,6 s)
  }

  function tick(room, now) {
    const sid = room.state.activeSceneId, sc = room.state.scenes[sid];
    if (!sc) return 0;
    const ids = linesIn(sc);
    if (!ids.length) return 0;
    const m = mem(room), trains = [], byId = new Map();
    for (const id of ids) {
      const { line, run, closed } = sc.entities[id].metro;
      byId.set(id, line);
      if (closed) continue; // linha desligada: sem embarque na porta que fecha e sem atropelamento
      for (let i = 0; i < (line.trains || 1); i++) {
        const T = trainAt(line, run, i, now, {}), cars = [];
        for (let c = 0; c < (line.cars || SPEC.CARS); c++) cars.push(carPose(line, T.s, c, {}));
        // portas acabaram de fechar (o trem ainda está parado): quem ficou dentro vai junto, uma vez por parada
        let shut = false;
        if (T.dwell && T.tau >= SPEC.DOOR_CLOSED) {
          const key = `${T.lap}:${T.station}`;
          shut = m.swept.get(`${id}:${i}`) !== key;
          m.swept.set(`${id}:${i}`, key);
        }
        trains.push({ id, line, run, i, T, cars, shut, moving: !stoppedByGM(run) && T.v > 0.5 });
      }
    }
    const active = trains.filter(q => q.shut || q.moving), board = [], hits = [], lost = [];
    let riders = 0;
    const l = {};
    for (const id of tokensIn(sc, now)) {
      const e = sc.entities[id];
      if (e?.kind !== 'token') continue;
      if (e.ride) {
        const w = worldOf(sc, e.ride, now);
        if (!w) lost.push(e);
        else { e.position = [w.x, w.y, w.z]; riders++; } // só na memória: dano, visão e salvamento
        continue;
      }
      if (!active.length || e.vehicleId || e.mountId || !finite(e.position)) continue;
      const at = api.livePos?.(room, sid, e) || e.position;
      for (const q of active) {
        if (Math.abs(at[1] - q.line.floor) > (q.shut ? 0.8 : 1.5)) continue;
        for (let c = 0; c < q.cars.length; c++) {
          toLocal(q.cars[c], at[0], at[2], l);
          if (q.shut && Math.abs(l.x) <= SPEC.CAR_LEN / 2 && Math.abs(l.z) < SPEC.CAR_W / 2 && !e.furniture?.id && !e.climbing) board.push({ e, q, c, x: l.x, z: l.z });
          else if (q.moving && Math.abs(l.z) < SPEC.CAR_W / 2 && l.x * q.T.dir >= -SPEC.CAR_LEN / 2 && l.x * q.T.dir <= SPEC.CAR_LEN / 2 + 1.6) hits.push({ e, q, c });
        }
      }
    }
    for (const e of lost) detach(SYS, room, sid, sc, e, [e.position[0], 0.06, e.position[2]]);
    for (const b of board) {
      if (b.e.ride || carriedBy(sc, b.e.id)) continue;
      const cl = (v, m2) => r3(Math.max(-m2, Math.min(m2, v)));
      attach(SYS, room, sid, sc, b.e, { line: b.q.id, t: b.q.i, c: b.c, x: cl(b.x, SPEC.IN_X - 0.2), z: cl(b.z, SPEC.IN_Z - 0.2), f: 0, seat: null });
    }
    for (const h of hits) if (!h.e.ride) knock(room, sid, m, h.e, h.q.id, h.q.cars[h.c], h.q.T, h.q.line, now);
    stats.riders = riders;
    stats.lines = byId.size;
    return 1;
  }

  const timer = setInterval(() => {
    const now = Date.now();
    for (const room of allLiveRooms()) {
      if (!room.clients.size) continue;
      const t0 = performance.now();
      try {
        if (!tick(room, now)) continue;
        const ms = performance.now() - t0;
        stats.ticks++; stats.sumMs += ms; if (ms > stats.maxMs) stats.maxMs = ms;
      } catch (err) { console.warn('[metrô]', err?.message || err); }
    }
  }, TICK_MS);
  timer.unref?.();
  api.metro = { tick, stats };
}
