// V9 (2.3a/b/c/d): estado de MORTE decidido no servidor — só na PASSAGEM vivo → morto (nunca desfaz o que o mestre fizer depois):
//  · escalando → limpa `climbing` e libera, por 20 s, o ragdoll a descer mais de 4 m (o corpo vai ao chão via gore.ragdoll);
//  · montado em ANIMAL (mount:*) → desmonta: vehicleId/seat/mountId null, corpo a 0,9 m do lado do animal, deitado de costas;
//    carro/caminhão NÃO (V5 82: morre sentado no veículo);
//  · NPC (sem dono jogador) que morre pela FICHA (PV ≤ 0 ou condição de morte; ex.: morto por jogador) → grava pose 'dead'.
// Gatilhos: (1) a pose 'dead' sendo gravada (persistDeath do dono/mestre, glory, horror); (2) a ficha passando de viva a morta.
// Mestre que depois levanta, monta ou pendura o corpo de propósito NÃO é desfeito (não há gatilho).
export function register(api) {
  const { entityChangeHooks, actorChangeHooks, applyEntityChanges, roomOpenHooks, scheduleSave } = api;
  const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };
  const DEAD_IDS = new Set(['dead', 'morto', 'morta', 'morte', 'unconscious-dead']); // o mesmo de server/mods/actions.js:74
  const isMount = e => e?.kind === 'prop' && /^mount:/.test(e.primitive || '');
  const players = room => new Set(Object.values(room.state.users || {}).filter(u => u.role === 'player').map(u => u.id));
  const isNpc = (room, t) => {
    const pl = players(room), a = t.actorId && room.state.actors[t.actorId];
    return ![...(t.ownerIds || []), ...(a?.ownerIds || [])].some(u => pl.has(u));
  };
  /** Ficha morta: PV ≤ 0 (mesma regra de isDeadToken, handlers.js:255-261) ou condição de morte. */
  function sheetDead(a) {
    if (!a) return false;
    const hp = a.data?.pv ?? a.data?.hp ?? a.data?.vida;
    const cur = hp && typeof hp === 'object' ? hp.value ?? hp.atual ?? hp.current : null;
    if (typeof cur === 'number' && cur <= 0 && (hp.max ?? hp.maximo ?? 1) > 0) return true;
    return (a.effects || []).some(f => DEAD_IDS.has(String(f?.conditionId || '').toLowerCase()));
  }
  const drops = new Map(); // `${roomId}|${tokenId}` → { t, y }
  const beside = (m, seat) => {
    const yaw = m.rotation?.[1] || 0, s = (seat ?? 0) % 2 ? -0.9 : 0.9;
    return [+(m.position[0] + Math.cos(yaw) * s).toFixed(3), m.position[1], +(m.position[2] - Math.sin(yaw) * s).toFixed(3)];
  };
  function settle(room, sid, t, npcPose = false, keepPos = false) {
    if (!t || t.kind !== 'token' || t.glory || t.ko) return; // finalização em curso / desmaiado: caminho próprio (gore.js)
    const sc = room.state.scenes[sid]; if (!sc) return;
    const ch = {};
    if (t.climbing) { ch.climbing = null; drops.set(room.state.id + '|' + t.id, { t: Date.now(), y: t.position?.[1] ?? 0 }); }
    const m = t.vehicleId ? sc.entities[t.vehicleId] : null;
    if (isMount(m) || (t.mountId && !t.vehicleId)) {
      Object.assign(ch, { vehicleId: null, seat: null, mountId: null, board: null, deathStyle: { k: 'back', v: 0 } });
      if (m) ch.position = beside(m, t.seat);
      if (m && (t.seat ?? 0) === 0 && m.vehicle?.driverCid) applyEntityChanges(SYS, room, sid, m, { 'vehicle.driverCid': null });
    }
    // V9 (F3P-6a): morreu em movimento (rolando, correndo): vale a última posição VIVA aceita, não a de quando parou pela última vez
    // (sentado, escalando ou em pose social: a amostra é de antes disso e tiraria o corpo do lugar, como em livePos.flush)
    if (!keepPos && !ch.position && !t.vehicleId && !t.mountId && !t.furniture && !t.climbing && !t.social) {
      const s = api.livePosRaw?.(room, sid, t);
      if (s?.foot && Date.now() - s.t < 1500 && Math.hypot(s.p[0] - t.position[0], s.p[2] - t.position[2]) > 0.3) {
        ch.position = s.p.map(n => +n.toFixed(3));
        drops.set(room.state.id + '|' + t.id, { t: Date.now(), y: s.p[1] });
      }
    }
    if (npcPose && t.pose !== 'dead' && isNpc(room, t)) { ch.pose = 'dead'; ch.expression = null; }
    if (Object.keys(ch).length) applyEntityChanges(SYS, room, sid, t, ch);
  }
  // (1) a morte sendo gravada (idempotente: na 2ª passada não sobra nada a limpar)
  entityChangeHooks.push((client, room, sid, e, changes) => { if (e?.kind === 'token' && changes.pose === 'dead') settle(room, sid, e, false, Array.isArray(changes.position)); });
  // (2) a ficha passou de viva a morta (dano de jogador no NPC, condição de morte aplicada)
  actorChangeHooks.push((room, before, actor, changes) => {
    if (!Object.keys(changes || {}).some(k => k === 'data' || k.startsWith('data.') || k.startsWith('effects'))) return;
    if (sheetDead(before) || !sheetDead(actor)) return;
    for (const [sid, t] of api.invLink?.tokensOf?.(room, actor.id) || []) settle(room, sid, t, true);
  });
  // saves antigos: morto que ficou com `climbing` (montaria antiga não: pode ser corpo posto no cavalo pelo mestre)
  roomOpenHooks.push(room => {
    let n = 0;
    for (const sc of Object.values(room.state.scenes || {})) for (const t of Object.values(sc.entities || {}))
      if (t.kind === 'token' && t.climbing && (t.pose === 'dead' || (api.isDeadTok || api.isDeadToken)?.(room, t))) { delete t.climbing; n++; }
    if (n) scheduleSave(room);
  });
  api.deathState = {
    /** gore.ragdoll: morreu escalando há ≤ 20 s → aceita descer até 80 m (nunca subir mais de 0,3 m). */
    dropOk(room, t, p) { const d = drops.get(room.state.id + '|' + t.id); return !!d && Date.now() - d.t < 20000 && p[1] <= d.y + 0.3 && p[1] >= d.y - 80; },
  };
}
