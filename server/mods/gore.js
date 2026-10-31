// V5 (pacote R) — Morte e gore (servidor).
//  - 96: o mestre liga/desliga o desmembramento pelos JOGADORES (room.state.settings.gore.players) — 'gore.limb' de
//        jogador é recusado quando desligado (o mestre continua livre: menu "Desmembrar…" com atacante).
//  - 82: cenário da morte gravado pelo dono (token.deathStyle { k, v }), validado aqui.
//  - 83: 'gore.ragdoll' — quem matou simula o deslize e manda a posição final + rastro; o servidor confere (corpo
//        morto, ≤ 8 m), grava, e põe a poça que cresce (3 decalques com atraso) e escorre para o lado mais baixo.
//  - 117: GLORY KILL — 'gore.glory.start' (o golpe que zeraria o PV: o alvo fica de pé, token.glory), 'gore.glory.choose'
//        (glory | spare | faint) só de quem derrubou (ou do mestre); 'gore.glory.cancel'. Glory: o servidor escolhe a
//        coreografia pelo tamanho, avisa todos (fx 'gore.glory') e arranca os membros nos instantes certos; no fim, morto.
//        Poupar: PV = 1 e foge pelo caminho mandado pelo cliente (passos de 0,2 s). Desmaiar: PV = 0, deitado, sem sangue
//        (token.ko). Sem escolha no prazo: morte comum.
import { goreSettings, sizeClass, GLORY, gloryVariant } from '../../public/js/gore/config.js';
import { BUILTIN_SYSTEMS } from '../rooms.js';

export function register(api) {
  const { handlers: H, isGM, ownsEntity, applyEntityChanges, sendActorChange, scheduleSave, clone, broadcast, postSystem } = api;
  const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' } };
  const fx = (room, sid, f) => broadcast(room, { t: 'fx', sceneId: sid, fx: f, by: 'sistema' });
  const r3 = n => Math.round(Number(n) * 1000) / 1000;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num3 = p => Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(Number(n)));
  const sceneOf = (room, sid) => room.state.scenes[sid] || null;
  const tokenIn = (room, sid, id) => { const t = sceneOf(room, sid)?.entities[id]; return t && t.kind === 'token' ? t : null; };
  const deadTok = (room, t) => t.pose === 'dead' || !!api.isDeadTok?.(room, t) || !!api.isDeadToken?.(room, t);
  const timers = new Map(); // `${roomId}|${tokenId}` → timeout do prazo de escolha

  // ------------------------------------------------------------ 82: cenário da morte (o dono grava junto com a pose)
  if (!api.PLAYER_TOKEN_KEYS.includes('deathStyle')) api.PLAYER_TOKEN_KEYS.push('deathStyle');
  const STYLES = new Set(['back', 'prone', 'sit', 'bed', 'drive', 'seat', 'water']);
  api.permissionHooks.push((client, room, e, changes) => {
    if (e?.kind !== 'token' || !('deathStyle' in changes)) return undefined;
    const d = changes.deathStyle;
    if (d === null) return undefined;
    if (!d || typeof d !== 'object' || !STYLES.has(d.k)) return false;
    changes.deathStyle = { k: d.k, v: d.v ? 1 : 0 };
    return undefined;
  });

  // ------------------------------------------------------------ 96: jogadores desmembrando (opção do mestre)
  const origLimb = H['gore.limb'];
  if (origLimb) {
    H['gore.limb'] = (client, room, msg) => {
      if (!isGM(client) && goreSettings(room.state.settings).players === false) throw new Error('🚫 O mestre desligou o desmembramento pelos jogadores.');
      return origLimb(client, room, msg);
    };
  }
  const sever = (room, sid, tid, limb, from, power = 1.4) => {
    try { return H['gore.limb']?.(SYS, room, { sceneId: sid, tokenId: tid, limbs: [limb], from: from || null, force: true, power }); } catch (err) { console.warn('[gore] membro', err.message); return null; }
  };

  // ------------------------------------------------------------ PV (ficha ou token sem ficha)
  function setHp(room, sid, t, value) {
    const actor = t.actorId && room.state.actors[t.actorId];
    if (actor && !actor.stub) {
      const sys = room.state.systems?.[actor.systemId] || BUILTIN_SYSTEMS[actor.systemId] || null;
      const res = sys?.damageResource || 'pv';
      if (!/^[\w.]+$/.test(res)) return;
      const before = clone(actor);
      actor.data ||= {};
      const parts = res.split('.');
      let o = actor.data;
      for (const k of parts) { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
      o.value = value;
      scheduleSave(room);
      sendActorChange(room, before, actor, { [`data.${res}.value`]: value });
      return;
    }
    const h0 = t.stats?.hp || { value: 10, max: 10 };
    applyEntityChanges(SYS, room, sid, t, { 'stats.hp': { value, max: h0.max ?? 10 } });
  }

  // ------------------------------------------------------------ 83: ragdoll (posição final + rastro + poça)
  const ragAt = new Map();
  H['gore.ragdoll'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const t = tokenIn(room, sid, msg.tokenId);
    if (!t) throw new Error('Token não encontrado');
    if (!deadTok(room, t)) return { ok: false, alive: true };
    const key = room.state.id + '|' + t.id, now = Date.now();
    if (now - (ragAt.get(key) || 0) < 2500) return { ok: false, dup: true };
    ragAt.set(key, now);
    if (!num3(msg.position)) throw new Error('Posição inválida');
    const p = msg.position.map(Number);
    const d = Math.hypot(p[0] - t.position[0], p[2] - t.position[2]);
    if (d > 8 || Math.abs(p[1] - t.position[1]) > 4) throw new Error('Longe demais');
    const ch = { position: p.map(r3) };
    if (Number.isFinite(Number(msg.facing))) ch.facing = r3(msg.facing);
    applyEntityChanges(SYS, room, sid, t, ch);
    // sangue: rastro do deslize, poça crescendo (3 camadas com atraso) e escorrendo para o lado mais baixo
    const D = api.destruction;
    if (!D || t.bleeds === false) return { ok: true };
    const cf = D.cfgOf(room, sid);
    const lv = Number(cf.gore?.level ?? 1);
    if (!cf.blood?.on || !(lv > 0)) return { ok: true };
    const items = [];
    const BLOOD = new Set([0, 1, 3, 8]);
    for (const q of (Array.isArray(msg.trail) ? msg.trail : []).slice(0, 24)) {
      if (!Array.isArray(q) || q.length < 6 || !q.slice(0, 5).every(n => Number.isFinite(Number(n)))) continue;
      if (Math.hypot(q[0] - t.position[0], q[2] - t.position[2]) > 10 || !BLOOD.has(q[5] | 0)) continue;
      items.push(D.decal(q[0], q[1] + 0.012, q[2], clamp(q[3] * (0.8 + 0.25 * lv), 0.1, 1.4), q[5] | 0, now, 0, q[4]));
    }
    const h = Number(t.size?.[1]) || 1.7;
    const base = (0.55 + h * 0.22) * (0.75 + 0.25 * lv);
    for (const [dt, k] of [[0, 0.75], [2600, 1.05], [6500, 1.35]]) items.push(D.decal(p[0] + (Math.random() - 0.5) * 0.2, p[1] + 0.011, p[2] + (Math.random() - 0.5) * 0.2, base * k, 2, now + dt));
    if (Array.isArray(msg.flow) && msg.flow.length === 2 && msg.flow.every(Number.isFinite)) {
      const fl = Math.hypot(msg.flow[0], msg.flow[1]) || 1, fx0 = msg.flow[0] / fl, fz0 = msg.flow[1] / fl;
      [0.7, 1.2, 1.7, 2.2].forEach((dd, i) => items.push(D.decal(p[0] + fx0 * dd * base, p[1] + 0.012, p[2] + fz0 * dd * base, 0.45 + i * 0.06, 8, now + 3000 + i * 2200, 0, Math.atan2(fz0, fx0))));
    }
    D.addDecals(room, sid, items);
    fx(room, sid, { type: 'gore.pool', p: [r3(p[0]), r3(p[1]), r3(p[2])], id: t.id });
    return { ok: true, n: items.length };
  };

  // ------------------------------------------------------------ 117: GLORY KILL / Poupar / Desmaiar
  const keyOf = (room, id) => room.state.id + '|' + id;
  function clearTimer(room, id) { const k = keyOf(room, id); clearTimeout(timers.get(k)); timers.delete(k); }

  H['gore.glory.start'] = (client, room, msg) => {
    const cfg = goreSettings(room.state.settings);
    if (!cfg.glory) return { ok: false, off: true };
    const sid = msg.sceneId;
    const t = tokenIn(room, sid, msg.targetId), a = tokenIn(room, sid, msg.attackerId);
    if (!t || !a || t.id === a.id) throw new Error('Alvo inválido');
    const gm = isGM(client);
    if (!gm && !ownsEntity(client, room, a)) throw new Error('Você não controla este token');
    if (gm && cfg.gloryWho !== 'all') return { ok: false, who: true };
    if (t.glory || deadTok(room, t)) return { ok: false, dead: true };
    if (Math.hypot(a.position[0] - t.position[0], a.position[2] - t.position[2]) > 80) throw new Error('Longe demais');
    const now = Date.now(), T = clamp(Number(cfg.gloryTimeout) || 20, 5, 120) * 1000;
    applyEntityChanges(SYS, room, sid, t, { glory: { by: a.id, uid: client.user.id, t: now, exp: now + T, phase: 'choose' } });
    clearTimer(room, t.id);
    timers.set(keyOf(room, t.id), setTimeout(() => expire(room, sid, t.id), T + 400));
    const actor = t.actorId && room.state.actors[t.actorId];
    return { ok: true, exp: now + T, size: sizeClass(t, actor) };
  };

  /** Prazo acabou sem escolha: morte comum. */
  function expire(room, sid, id) {
    timers.delete(keyOf(room, id));
    const t = tokenIn(room, sid, id);
    if (!t?.glory || t.glory.phase !== 'choose') return;
    applyEntityChanges(SYS, room, sid, t, { glory: null, pose: 'dead' });
    fx(room, sid, { type: 'gore.glory', choice: 'timeout', v: id, a: t.glory?.by || null });
  }

  H['gore.glory.cancel'] = (client, room, msg) => {
    const t = tokenIn(room, msg.sceneId, msg.targetId);
    if (!t?.glory || t.glory.phase !== 'choose') return { ok: false };
    if (!isGM(client) && t.glory.uid !== client.user.id) throw new Error('Sem permissão');
    clearTimer(room, t.id);
    applyEntityChanges(SYS, room, msg.sceneId, t, { glory: null });
    return { ok: true };
  };

  H['gore.glory.choose'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const t = tokenIn(room, sid, msg.targetId);
    const g = t?.glory;
    if (!g || g.phase !== 'choose') throw new Error('Não há nada a escolher (o prazo pode ter acabado).');
    if (!isGM(client) && g.uid !== client.user.id) throw new Error('Só quem derrubou o alvo escolhe.');
    clearTimer(room, t.id);
    const sc = sceneOf(room, sid);
    const a = sc.entities[g.by] || null;
    const now = Date.now();
    const an = a?.name || 'Alguém', tn = t.name || 'o alvo';
    const choice = ['glory', 'spare', 'faint'].includes(msg.choice) ? msg.choice : 'glory';
    if (choice === 'spare') {
      setHp(room, sid, t, 1);
      // caminho da fuga (cliente calcula com as paredes): passos ≤ 2,5 m, total ≤ 14 m; senão linha reta para longe
      let path = [];
      if (Array.isArray(msg.path)) {
        let prev = t.position, tot = 0;
        for (const q of msg.path.slice(0, 10)) {
          if (!num3(q)) break;
          const dd = Math.hypot(q[0] - prev[0], q[2] - prev[2]);
          if (dd > 2.6 || (tot += dd) > 14 || Math.abs(q[1] - prev[1]) > 2) break;
          path.push(q.map(r3)); prev = q;
        }
      }
      if (!path.length && a) {
        const dx = t.position[0] - a.position[0], dz = t.position[2] - a.position[2], dl = Math.hypot(dx, dz) || 1;
        for (let i = 1; i <= 5; i++) path.push([r3(t.position[0] + dx / dl * i * 1.2), t.position[1], r3(t.position[2] + dz / dl * i * 1.2)]);
      }
      const last = path[path.length - 1];
      const face = last ? Math.atan2(last[2] - t.position[2], last[0] - t.position[0]) : t.facing || 0;
      applyEntityChanges(SYS, room, sid, t, { glory: null, ko: null, pose: null, facing: r3(face) });
      fx(room, sid, { type: 'gore.glory', choice: 'spare', v: t.id, a: g.by });
      path.forEach((q, i) => setTimeout(() => { const x = tokenIn(room, sid, t.id); if (x && !x.glory && x.pose !== 'dead') applyEntityChanges(SYS, room, sid, x, { position: q }); }, 650 + i * 260));
      postSystem(room, `🏳️ **${an}** poupou **${tn}**, que foge com 1 PV.`, client.user.id);
      return { ok: true, choice };
    }
    if (choice === 'faint') {
      setHp(room, sid, t, 0);
      applyEntityChanges(SYS, room, sid, t, { glory: null, ko: true, pose: 'lie', furniture: null, anim: { name: 'lie', t: now } });
      fx(room, sid, { type: 'gore.glory', choice: 'faint', v: t.id, a: g.by });
      postSystem(room, `💤 **${an}** nocauteia **${tn}**, que desmaia (sem sangue).`, client.user.id);
      return { ok: true, choice };
    }
    // GLORY KILL: coreografia pelo tamanho
    const actor = t.actorId && room.state.actors[t.actorId];
    const size = sizeClass(t, actor);
    const list = GLORY[size] || GLORY.medium;
    const v = gloryVariant(size, msg.variant) || list[Math.floor(Math.random() * list.length)];
    const seed = Math.floor(Math.random() * 1e6);
    applyEntityChanges(SYS, room, sid, t, { glory: { ...g, phase: 'kill', v: v.id, t0: now, size } });
    fx(room, sid, { type: 'gore.glory', choice: 'glory', a: g.by, v: t.id, size, variant: v.id, seed, uid: g.uid, cam: !!goreSettings(room.state.settings).gloryCam });
    const from = a ? a.position.slice() : null;
    for (const s of v.steps) if (s.limb) setTimeout(() => { const x = tokenIn(room, sid, t.id); if (x?.glory?.phase === 'kill') sever(room, sid, t.id, s.limb, from, 1.5); }, Math.round(s.t * 1000) + 60);
    const land = num3(msg.land) && Math.hypot(msg.land[0] - t.position[0], msg.land[2] - t.position[2]) <= 7 ? msg.land.map(r3) : null;
    const aEnd = a && num3(msg.aEnd) && Math.hypot(msg.aEnd[0] - a.position[0], msg.aEnd[2] - a.position[2]) <= 9 ? msg.aEnd.map(r3) : null;
    setTimeout(() => {
      const x = tokenIn(room, sid, t.id);
      if (!x || x.glory?.phase !== 'kill') return;
      const ch = { glory: null, pose: 'dead', deathStyle: { k: 'back', v: 1 } };
      if (land) ch.position = land;
      applyEntityChanges(SYS, room, sid, x, ch);
      const ax = a && tokenIn(room, sid, a.id);
      if (ax && aEnd) applyEntityChanges(SYS, room, sid, ax, { position: aEnd });
    }, Math.round(v.dur * 1000));
    postSystem(room, `💀 **GLORY KILL** — **${an}** executa **${tn}** (${v.label}).`, client.user.id);
    return { ok: true, choice, size, variant: v.id, dur: v.dur };
  };

  // mestre: acordar um desmaiado (PV 1, levanta)
  H['gore.wake'] = (client, room, msg) => {
    api.requireGM(client);
    const t = tokenIn(room, msg.sceneId, msg.tokenId);
    if (!t) throw new Error('Token não encontrado');
    setHp(room, msg.sceneId, t, Math.max(1, Number(msg.hp) || 1));
    applyEntityChanges(SYS, room, msg.sceneId, t, { ko: null, pose: null, glory: null });
    return { ok: true };
  };
}
