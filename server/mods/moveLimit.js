// V7 (12/13) — velocidade e permissão de movimento dos tokens dos JOGADORES (o mestre continua livre e instantâneo).
//   - 12: o jogador arrasta o próprio token no máximo na velocidade de corrida da 3ª pessoa (5,76 m/s; o cliente
//     faz o token correr atrás do mouse — public/js/mods/dragLimit.js). O SERVIDOR confere tudo o que move um token
//     de jogador (drag, token.move, entity.update com posição) com um "balde" de distância: enche na velocidade
//     permitida (× 1,6 de folga para rede/atalhos) até um teto (≈ 6 s de corrida, cobre "andar até o objeto",
//     escada e janela). O que passar disso é LIMITADO (a posição para no máximo permitido na direção pedida).
//     Mestre: settings.moveLimit = { speed (m/s), off } por mesa e `token.dragSpeed` (m/s; 0 = sem limite) por token.
//   - 13: carregar/agarrar (actions.carry) um personagem que não é seu só se ele estiver caído (morto, desmaiado,
//     dormindo, caído de bêbado) ou se o mestre liberar (settings.moveLimit.carryOthers). O resto das rotas de
//     movimento já exige ser dono do token (playerMayChange/ownsEntity no núcleo) — conferido em tests/v7r_move.mjs.
export const RUN_SPEED = 5.76;

export function register(api) {
  const { handlers, isGM, ownsEntity, isDeadToken } = api;
  const cfg = room => room.state.settings?.moveLimit || {};
  const dist = (a, b) => Math.hypot((a[0] || 0) - (b[0] || 0), (a[2] || 0) - (b[2] || 0));
  const r3 = n => Math.round(n * 1000) / 1000;
  const EXEMPT_KEYS = ['social', 'furniture', 'vehicleId', 'seat', 'mountId', 'climbing', 'carry'];
  /** m/s do jogador neste token (0 = sem limite). */
  function limitOf(room, tok) {
    const c = cfg(room);
    if (c.off) return 0;
    const own = tok.dragSpeed;
    const v = Number(own != null && own !== '' ? own : (c.speed ?? RUN_SPEED));
    return Number.isFinite(v) && v > 0 ? Math.max(0.5, Math.min(60, v)) : 0;
  }
  const buckets = new WeakMap(); // room → Map(tokenId → { p, ep, t, budget })
  const stats = new WeakMap();   // room → { clamped }
  /** Limita a posição pedida pelo jogador (devolve a posição aceita). */
  function clamp(client, room, tok, pos, changes = null) {
    if (isGM(client) || !tok || tok.kind !== 'token' || !Array.isArray(pos) || pos.length < 3 || !pos.every(n => Number.isFinite(Number(n)))) return pos;
    if (tok.vehicleId || tok.mountId || tok.climbing) return pos;
    if (changes && EXEMPT_KEYS.some(k => k in changes)) return pos;
    const lim = limitOf(room, tok);
    if (!lim) return pos;
    let m = buckets.get(room);
    if (!m) buckets.set(room, (m = new Map()));
    const now = Date.now();
    const rate = lim * 1.6, cap = Math.max(12, lim * 6);
    let b = m.get(tok.id);
    // o servidor (ATP, veículo, golpe, mestre) mexeu no token desde a última vez: recomeça dali, balde cheio
    if (!b || dist(b.ep, tok.position) > 0.05) b = { p: tok.position.slice(), ep: tok.position.slice(), t: now, budget: cap };
    b.budget = Math.min(cap, b.budget + rate * (now - b.t) / 1000);
    b.t = now;
    const p = pos.map(Number);
    const d = dist(b.p, p);
    let out = p;
    if (d > b.budget + 1e-6) {
      const k = Math.max(0, b.budget) / d;
      out = [r3(b.p[0] + (p[0] - b.p[0]) * k), r3(b.p[1] ?? p[1]), r3(b.p[2] + (p[2] - b.p[2]) * k)];
      b.budget = 0;
      const s = stats.get(room) || { clamped: 0 };
      s.clamped++;
      stats.set(room, s);
    } else b.budget -= d;
    b.p = out.slice();
    m.set(tok.id, b);
    return out;
  }
  /** Depois de gravar: a posição oficial agora é esta (não confundir com "o servidor mexeu"). */
  function committed(room, tok) {
    const b = buckets.get(room)?.get(tok?.id);
    if (b && tok?.position) { b.ep = tok.position.slice(); b.p = tok.position.slice(); }
  }

  const sceneOf = (room, id) => room.state.scenes[id] || null;
  const wrap = (name, fn) => { const orig = handlers[name]; if (orig) handlers[name] = (client, room, msg) => fn(orig, client, room, msg); };

  wrap('drag', (orig, client, room, msg) => {
    const tok = sceneOf(room, msg?.sceneId)?.entities[msg?.id];
    if (tok?.kind === 'token' && !isGM(client) && ownsEntity(client, room, tok)) msg.position = clamp(client, room, tok, msg.position);
    if (msg?.audit) return; // amostra do caminho enviada pelo P2P: só conferência, não repassa
    return orig(client, room, msg);
  });
  wrap('token.move', (orig, client, room, msg) => {
    const tok = sceneOf(room, msg?.sceneId)?.entities[msg?.id];
    const mine = tok?.kind === 'token' && !isGM(client);
    if (mine) msg.position = clamp(client, room, tok, msg.position);
    const r = orig(client, room, msg);
    if (mine) committed(room, tok);
    return r;
  });
  wrap('entity.update', (orig, client, room, msg) => {
    const sc = sceneOf(room, msg?.sceneId);
    const list = !isGM(client) && sc ? (msg.updates || [{ id: msg.id, changes: msg.changes }]) : [];
    const touched = [];
    for (const u of list) {
      const tok = sc.entities[u?.id];
      if (tok?.kind !== 'token' || !u.changes || !Array.isArray(u.changes.position)) continue;
      u.changes.position = clamp(client, room, tok, u.changes.position, u.changes);
      touched.push(tok);
    }
    const r = orig(client, room, msg);
    for (const t of touched) committed(room, t);
    return r;
  });

  // 13: carregar/agarrar alguém que não é seu
  wrap('actions.carry', (orig, client, room, msg) => {
    if (!isGM(client)) {
      const t = sceneOf(room, msg?.sceneId)?.entities[msg?.targetId];
      if (t?.kind === 'token' && !ownsEntity(client, room, t) && !cfg(room).carryOthers) {
        const down = (api.isDeadTok || isDeadToken)?.(room, t) || ['dead', 'sleep'].includes(t.pose) || !!t.ko || (Number(t.drunk) || 0) >= 0.95;
        if (!down) throw new Error('🚫 Você só carrega quem é seu ou está caído (morto, desmaiado, dormindo) — o mestre pode liberar em ⚙️ Ajustes.');
      }
    }
    return orig(client, room, msg);
  });

  // mestre: velocidade de arrasto de um token (m/s; null = padrão da mesa; 0 = sem limite)
  handlers['move.tokenSpeed'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const ids = (Array.isArray(msg.ids) ? msg.ids : [msg.id]).filter(id => sc?.entities[id]?.kind === 'token').slice(0, 200);
    const v = msg.speed == null || msg.speed === '' ? null : Math.max(0, Math.min(60, Number(msg.speed) || 0));
    for (const id of ids) api.applyEntityChanges(client, room, msg.sceneId, sc.entities[id], { dragSpeed: v });
    return { ok: true, n: ids.length };
  };
  handlers['move.stats'] = (client, room) => { if (!isGM(client)) throw new Error('Apenas o mestre'); return { clamped: stats.get(room)?.clamped || 0 }; };
  api.moveLimit = { limitOf, clamp, RUN_SPEED };
}
