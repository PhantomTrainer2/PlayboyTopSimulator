// V6 (27/28) — áreas do mestre (entidade `gmarea`, public/js/shared/gmAreas.js). O servidor decide tudo:
//   🚧 área travada (one way): entrar é livre; token de jogador que está dentro não sai — token.move, entity.update
//      (posição: pulo, escalada, janela, carregar…) e drag para fora são recusados; não entra em veículo/montaria
//      lá dentro. O mestre move livre, desliga a área ou libera um token (`free`).
//   🌀 área de teleporte (ATP1, ATP2… room.state.gmAreaSeq — nunca reaproveita número): token que ENTRA é levado ao
//      destino (`dest` = id de qualquer ATP de qualquer cena; nada é linkado à força). Na mesma cena reposiciona;
//      em outra cena move o token (e, conforme `cross`, os personagens de todos os jogadores) e troca a cena da mesa.
//      Sem ping-pong: chegando numa ATP com destino, só dispara de novo depois de sair e entrar outra vez.
// Os jogadores só recebem as áreas travadas (para a colisão no cliente); as ATPs ficam só com o mestre.
// Posição "ao vivo" dos tokens que andam em 3ª pessoa (o token.move só vai quando o jogador para): o cliente manda
// `gmarea.at { sceneId, id, p }` (só em cenas com áreas — scene.gmAreasN).
import { areaContains, arrivalPoint, isPlayerToken, lockingArea, atpLabel } from '../../public/js/shared/gmAreas.js';

const LOCK_MSG = '🚧 Área travada pelo mestre — não dá para sair daqui.';
const r3 = n => Math.round(n * 1000) / 1000;

export function register(api) {
  const { handlers, broadcast, send, isGM, ownsEntity, canSeeEntity, applyEntityChanges, sendEntityUpdate, applyChanges, scheduleSave, clone, newId, visibilityHooks, messageGuards, postSystem } = api;
  const SYS_GM = { user: { id: null, name: 'Área de teleporte', role: 'gm' }, cid: 'server' };

  // jogador não recebe as ATPs (destino é segredo do mestre); áreas travadas vão (colisão no cliente, não aparecem)
  visibilityHooks.push((client, e) => (e?.kind === 'gmarea' && e.mode !== 'lock' ? false : undefined));

  // ---------------------------------------------------------------- índice das áreas por cena
  const cacheOf = room => (room._gmAreas ||= new Map());
  function areasOf(room, sid) {
    const C = cacheOf(room);
    let l = C.get(sid);
    if (!l) { l = Object.values(room.state.scenes[sid]?.entities || {}).filter(e => e.kind === 'gmarea'); C.set(sid, l); }
    return l;
  }
  const dirty = (room, sid) => { if (sid) cacheOf(room).delete(sid); else cacheOf(room).clear(); };
  /** ATP pelo id em qualquer cena → { sceneId, e } */
  function findArea(room, id) {
    if (!id) return null;
    for (const [sid, sc] of Object.entries(room.state.scenes)) { const e = sc.entities?.[id]; if (e?.kind === 'gmarea') return { sceneId: sid, e }; }
    return null;
  }
  /** Contador de áreas ligadas na cena (os clientes só mandam a posição ao vivo quando há alguma). */
  function syncCount(room, sid) {
    const sc = room.state.scenes[sid];
    if (!sc) return;
    const n = areasOf(room, sid).filter(e => e.on !== false).length;
    if ((sc.gmAreasN || 0) === n) return;
    sc.gmAreasN = n;
    scheduleSave(room);
    broadcast(room, null, c => (isGM(c) || sid === room.state.activeSceneId ? { t: 'scene.updated', id: sid, changes: { gmAreasN: n } } : null));
  }
  const playerTok = (room, t) => isPlayerToken(t, room.state.users, room.state.actors);

  // ---------------------------------------------------------------- área travada
  const lockMap = room => (room.gmLock ||= new Map()); // token → área em que foi visto dentro (posição ao vivo)
  function confined(room, sid, tok) {
    if (!tok || tok.kind !== 'token' || !playerTok(room, tok)) return null;
    const list = areasOf(room, sid);
    if (!list.length) return null;
    const a = lockingArea(list, tok);
    if (a) return a;
    const seen = lockMap(room).get(tok.id);
    const e = seen && room.state.scenes[sid]?.entities?.[seen];
    return e?.kind === 'gmarea' && e.mode === 'lock' && e.on !== false && !(e.free || []).includes(tok.id) ? e : null;
  }
  /** Depois de qualquer mudança de posição aceita: lembra (ou esquece) a área travada em que o token está. */
  function noteLock(room, sid, tok) {
    const a = lockingArea(areasOf(room, sid), tok);
    if (a && playerTok(room, tok)) lockMap(room).set(tok.id, a.id); else lockMap(room).delete(tok.id);
  }
  /** Recusa posição fora da área travada (silent → devolve false, para o arrasto ao vivo). */
  function lockCheck(room, sid, id, pos, silent = false) {
    const tok = room.state.scenes[sid]?.entities?.[id];
    if (!tok || !Array.isArray(pos) || pos.length < 3) return undefined;
    const a = confined(room, sid, tok);
    if (!a || areaContains(a, pos)) return undefined;
    if (silent) return false;
    throw new Error(LOCK_MSG);
  }

  // ---------------------------------------------------------------- teleporte
  const tpMap = room => (room.gmTp ||= new Map()); // token → { arrivedIn, at, pos }
  function insideCount(room, sid, area, except) {
    let n = 0;
    for (const t of Object.values(room.state.scenes[sid]?.entities || {})) if (t.kind === 'token' && t.id !== except && areaContains(area, t.position)) n++;
    return n;
  }
  const CLEAR = ['furniture', 'climbing', 'vehicleId', 'seat', 'mountId', 'carry', 'ride'];

  function moveInScene(room, sid, tok, pos, area) {
    const before = clone(tok);
    const changes = { position: pos };
    for (const k of CLEAR) if (tok[k]) changes[k] = null;
    if (tok.pose === 'sit' || tok.pose === 'lie' || tok.pose === 'sleep' || tok.pose === 'hidden') changes.pose = null;
    applyChanges(tok, changes);
    scheduleSave(room);
    sendEntityUpdate(room, sid, before, tok, changes, { by: 'atp', tp: area.id, moved: true });
  }
  function moveToScene(room, fromSid, toSid, tok, pos) {
    const from = room.state.scenes[fromSid], to = room.state.scenes[toSid];
    // quem carregava este token solta
    for (const t of Object.values(from.entities)) if (t.kind === 'token' && t.carry?.id === tok.id) applyEntityChanges(SYS_GM, room, fromSid, t, { carry: null });
    delete from.entities[tok.id];
    broadcast(room, null, c => (isGM(c) || fromSid === room.state.activeSceneId ? { t: 'entity.deleted', sceneId: fromSid, ids: [tok.id] } : null));
    for (const k of CLEAR) if (tok[k] != null) tok[k] = null;
    if (['sit', 'lie', 'sleep', 'hidden'].includes(tok.pose)) tok.pose = null;
    tok.position = pos;
    if (to.entities[tok.id]) tok.id = newId('e');
    to.entities[tok.id] = tok;
    scheduleSave(room);
    broadcast(room, null, c => ((isGM(c) || toSid === room.state.activeSceneId) && canSeeEntity(c, tok) ? { t: 'entity.created', sceneId: toSid, entity: tok, by: 'atp' } : null));
    lockMap(room).delete(tok.id);
    return tok;
  }
  /** Avisa os donos (câmera segue o token) e os mestres. */
  function notify(room, toSid, toks, area, dest, fromSid) {
    const ids = toks.map(t => t.id);
    for (const c of room.clients || []) {
      if (!c.user) continue;
      const mine = toks.filter(t => ownsEntity(c, room, t)).map(t => t.id);
      if (mine.length) send(c, { t: 'gmarea.arrived', sceneId: toSid, tokenIds: mine, from: area.id, to: dest.id, cross: toSid !== fromSid });
      else if (isGM(c)) send(c, { t: 'gmarea.used', sceneId: toSid, tokenIds: ids, names: toks.map(t => t.name || 'Token'), from: atpLabel(area), to: atpLabel(dest), cross: toSid !== fromSid, sceneName: room.state.scenes[toSid]?.name || '' });
    }
  }

  function doTeleport(room, sid, tok, area, dest) {
    const now = Date.now();
    const tp = tpMap(room);
    if (dest.sceneId === sid) {
      const pos = arrivalPoint(dest.e, insideCount(room, sid, dest.e, tok.id)).map(r3);
      moveInScene(room, sid, tok, pos, area);
      tp.set(tok.id, { arrivedIn: dest.e.id, at: now, pos });
      noteLock(room, sid, tok);
      notify(room, sid, [tok], area, dest.e, sid);
      return;
    }
    let list = [tok];
    if (area.cross === 'party') {
      for (const t of Object.values(room.state.scenes[sid].entities)) {
        if (t === tok || t.kind !== 'token' || !playerTok(room, t) || t.vehicleId || t.mountId || api.isDeadToken?.(room, t)) continue;
        list.push(t);
      }
    }
    const base = insideCount(room, dest.sceneId, dest.e, null);
    const moved = list.map((t, i) => {
      const pos = arrivalPoint(dest.e, base + i).map(r3);
      const m = moveToScene(room, sid, dest.sceneId, t, pos);
      tp.set(m.id, { arrivedIn: dest.e.id, at: now, pos });
      return m;
    });
    if (area.cross !== 'token' && room.state.activeSceneId !== dest.sceneId) {
      try { handlers['scene.activate'](SYS_GM, room, { id: dest.sceneId }); } catch (err) { console.warn('[áreas] troca de cena', err.message); }
    }
    notify(room, dest.sceneId, moved, area, dest.e, sid);
  }

  /** Entrou numa ATP? (p = posição nova). Devolve true se teleportou. */
  function teleportCheck(client, room, sid, tok, p) {
    if (!tok || tok.kind !== 'token' || !Array.isArray(p)) return false;
    const areas = areasOf(room, sid).filter(e => e.mode === 'teleport' && e.on !== false);
    const tp = tpMap(room);
    const st = tp.get(tok.id);
    if (!areas.length) { if (st) tp.delete(tok.id); return false; }
    const inside = areas.filter(a => areaContains(a, p));
    if (st && !inside.some(a => a.id === st.arrivedIn)) tp.delete(tok.id); // saiu da área de chegada: rearma
    const armed = tp.get(tok.id);
    for (const a of inside) {
      if (armed?.arrivedIn === a.id || !a.dest) continue;
      if (a.who !== 'all' && (!playerTok(room, tok) || isGM(client))) continue; // padrão: só jogador andando com o próprio token
      if (tok.vehicleId || tok.mountId || api.isDeadToken?.(room, tok)) continue;
      const dest = findArea(room, a.dest);
      if (!dest || dest.e.id === a.id || dest.e.mode !== 'teleport') continue;
      doTeleport(room, sid, tok, a, dest);
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- guardas (antes dos handlers)
  messageGuards.push((client, room, msg) => {
    if (!room) return;
    const gm = isGM(client);
    const sid = msg.sceneId;
    switch (msg.t) {
      case 'entity.create': {
        if (!gm) return;
        // ATP nova: número global da mesa (nunca reaproveitado) e nome padrão
        for (const raw of msg.entities || [msg.entity]) {
          if (raw?.kind !== 'gmarea') continue;
          if (raw.mode === 'teleport') {
            raw.num = (room.state.gmAreaSeq = (room.state.gmAreaSeq || 0) + 1);
            if (!raw.name || /^ATP\d*$/.test(raw.name) || raw.name === 'Área travada') raw.name = `ATP${raw.num}`;
          } else raw.num = null;
          if (raw.dest && !findArea(room, raw.dest)) raw.dest = null;
        }
        return;
      }
      case 'entity.update': {
        const list = msg.updates || [{ id: msg.id, changes: msg.changes }];
        for (const u of list) {
          const e = room.state.scenes[sid]?.entities?.[u?.id];
          if (!e || !u.changes) continue;
          if (gm && e.kind === 'gmarea' && u.changes.mode === 'teleport' && !e.num) {
            u.changes.num = (room.state.gmAreaSeq = (room.state.gmAreaSeq || 0) + 1);
            if (!e.name || e.name === 'Área travada') u.changes.name = `ATP${u.changes.num}`;
          }
          if (gm || e.kind !== 'token' || !('position' in u.changes)) continue;
          lockCheck(room, sid, u.id, u.changes.position);
          const st = tpMap(room).get(u.id);
          if (st && Date.now() - st.at < 1500 && Array.isArray(u.changes.position) && Math.hypot(u.changes.position[0] - st.pos[0], u.changes.position[2] - st.pos[2]) > 4) return false; // posição velha (antes do teleporte)
        }
        return;
      }
      case 'token.move': {
        if (gm) return;
        const r = lockCheck(room, sid, msg.id, msg.position);
        if (r === false) return false;
        const st = tpMap(room).get(msg.id);
        if (st && Date.now() - st.at < 1500 && Array.isArray(msg.position) && Math.hypot(msg.position[0] - st.pos[0], msg.position[2] - st.pos[2]) > 4) return false;
        return;
      }
      case 'drag': if (!gm) return lockCheck(room, sid, msg.id, msg.position, true); return;
      case 'interact': {
        // preso numa área travada não entra em veículo/montaria (sairia andando com ele)
        if (gm || !['enter', 'seat', 'mount', 'ride'].includes(msg.action) || typeof msg.value?.tokenId !== 'string') return;
        const tok = room.state.scenes[sid]?.entities?.[msg.value.tokenId];
        if (confined(room, sid, tok)) throw new Error('🚧 Área travada pelo mestre — não dá para usar veículos ou montarias aqui.');
        return;
      }
      case 'veh.sync': {
        if (gm || !msg.riders || typeof msg.riders !== 'object') return;
        for (const [tid, pos] of Object.entries(msg.riders)) if (lockCheck(room, sid, tid, pos, true) === false) return false;
        return;
      }
    }
  });

  // ---------------------------------------------------------------- depois dos handlers: contador, trava, teleporte
  const wrap = (name, after) => {
    const orig = handlers[name];
    if (!orig) return;
    handlers[name] = (client, room, msg) => {
      const pre = after.pre ? after.pre(room, msg) : null;
      const r = orig(client, room, msg);
      try { after(client, room, msg, pre, r); } catch (err) { console.warn('[áreas]', err.message); }
      return r;
    };
  };
  const touchesArea = (room, msg) => (msg.entities || [msg.entity]).some(e => e?.kind === 'gmarea');
  wrap('entity.create', (client, room, msg) => { if (touchesArea(room, msg)) { dirty(room, msg.sceneId); syncCount(room, msg.sceneId); } });
  const delAfter = (client, room, msg, pre) => { if (pre) { dirty(room, msg.sceneId); syncCount(room, msg.sceneId); } };
  delAfter.pre = (room, msg) => (msg.ids || [msg.id]).some(id => room.state.scenes[msg.sceneId]?.entities?.[id]?.kind === 'gmarea');
  wrap('entity.delete', delAfter);
  // cena nova/duplicada com ATPs: número novo para cada uma (nunca repete o de outra ATP)
  for (const h of ['scene.delete', 'scene.duplicate', 'scene.create']) wrap(h, (client, room, msg, pre, r) => {
    dirty(room, null);
    const sid = r?.id || r?.scene?.id;
    const sc = sid && room.state.scenes[sid];
    if (!sc) return;
    for (const e of Object.values(sc.entities || {})) {
      if (e.kind !== 'gmarea' || e.mode !== 'teleport') continue;
      const old = atpLabel(e);
      const num = (room.state.gmAreaSeq = (room.state.gmAreaSeq || 0) + 1);
      applyEntityChanges(SYS_GM, room, sid, e, { num, ...(!e.name || e.name === old ? { name: `ATP${num}` } : {}) });
    }
    syncCount(room, sid);
  });
  wrap('entity.update', (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) return;
    let areas = false;
    for (const u of msg.updates || [{ id: msg.id, changes: msg.changes }]) {
      const e = sc.entities[u?.id];
      if (!e) continue;
      if (e.kind === 'gmarea') { areas = true; if (u.changes && ('on' in u.changes || 'free' in u.changes)) for (const [tid, aid] of lockMap(room)) if (aid === e.id && (e.on === false || (e.free || []).includes(tid))) lockMap(room).delete(tid); }
      if (e.kind === 'token' && u.changes && 'position' in u.changes) { noteLock(room, msg.sceneId, e); teleportCheck(client, room, msg.sceneId, e, e.position); }
    }
    if (areas) syncCount(room, msg.sceneId);
  });
  wrap('token.move', (client, room, msg) => {
    const e = room.state.scenes[msg.sceneId]?.entities?.[msg.id];
    if (e?.kind !== 'token') return;
    noteLock(room, msg.sceneId, e);
    teleportCheck(client, room, msg.sceneId, e, e.position);
  });

  // posição ao vivo (3ª pessoa andando sem parar): marca "dentro da área travada" e dispara a ATP
  handlers['gmarea.at'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const tok = room.state.scenes[sid]?.entities?.[msg.id];
    const p = msg.p;
    if (!tok || tok.kind !== 'token' || !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite)) return { ok: false };
    if (!isGM(client) && !ownsEntity(client, room, tok)) return { ok: false };
    if (Math.hypot(p[0] - tok.position[0], p[2] - tok.position[2]) > 60) return { ok: false };
    const lock = lockingArea(areasOf(room, sid), tok, p);
    if (lock && playerTok(room, tok)) lockMap(room).set(tok.id, lock.id);
    return { ok: true, tp: teleportCheck(client, room, sid, tok, p) };
  };

  api.gmAreas = { areasOf, findArea, confined, teleportCheck };
}
