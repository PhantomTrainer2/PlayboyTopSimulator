// Pacote K — Regras (servidor): "mesa para o alto" (permissão do mestre, quem simula, gravação das posições
// finais e "voltar tudo ao lugar") e as ações novas que dependem de um teste: forçar fechadura e furtar.
// O teste em si é rolado no cliente (como toda rolagem do VTT) e fica no chat com roll.rules = { action, ok, tokenId };
// o servidor confere essa mensagem (do próprio usuário, recente, ainda não usada) antes de destrancar/furtar.
export function register(api) {
  const { handlers, broadcast, send, isGM, ownsEntity, applyEntityChanges, scheduleSave, newId, clone, postSystem } = api;

  // padrões iguais aos do cliente (public/js/rules/config.js)
  const DEFAULT_ON = { destroy: true, steal: true, hide: true, climb: true, jump: false, drive: false, pilot: false, lockpick: true, drink: false, grab: true, breakfree: true, swim: false, sneak: false, throw: false, repair: true, lift: true, push: true }; // V9 (2.3f): lift · V9 (F3P-1): push
  const FLIP_DEFAULTS = { allowed: false, radius: 8, tokens: true, knock: true, dice: true, power: 1, cooldown: 20 };
  const FLIP_KEYS = new Set(['position', 'rotation', 'facing', 'pose', 'furniture']);
  const MAX_UNDO = 10;

  const rulesOf = room => room.state.settings?.rules || {};
  const wants = (room, action) => { const r = rulesOf(room); if (r.on === false) return false; const a = r.actions?.[action]; return a?.on ?? DEFAULT_ON[action] ?? true; };
  const flipCfg = room => ({ ...FLIP_DEFAULTS, ...(rulesOf(room).flip || {}) });
  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const posOf = e => (e.a && e.b ? [(e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2] : Array.isArray(e.position) ? e.position : null);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const fin = v => typeof v === 'number' && Number.isFinite(v);
  const vec = (p, n = 3) => Array.isArray(p) && p.length === n && p.every(fin);
  const st = room => (room.__rules ||= { pending: new Map(), lastAt: {} });

  /** Confere o teste no chat: mensagem do usuário, desta ação e token, com sucesso, recente e não usada.
   *  V9 (F3P-6c): `minDc` = CD que o SERVIDOR calculou; rolagem feita contra uma CD menor é recusada (sem gastar). */
  function verifyRoll(client, room, rollId, action, tokenId, minDc = null) {
    const m = room.state.chat.find(x => x.id === rollId);
    const r = m?.roll?.rules;
    if (!m || !r || m.userId !== client.user.id) throw new Error('Teste não encontrado');
    if (r.action !== action || r.tokenId !== tokenId) throw new Error('Esse teste é de outra ação');
    if (r.used) throw new Error('Esse teste já foi usado');
    if (Date.now() - m.ts > 3 * 60 * 1000) throw new Error('O teste expirou — tente de novo');
    if (!r.ok) throw new Error('O teste falhou');
    if (minDc != null && !(Number(r.dc) >= minDc)) throw new Error('A dificuldade desse teste não confere — tente de novo.');
    r.used = true;
  }
  /** Token do usuário (ou do mestre). */
  function myToken(client, room, sc, id) {
    const t = sc.entities[id];
    if (!t || t.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, t)) throw new Error('Você não controla este token');
    return t;
  }
  const hasSheet = (room, t) => !!(t.actorId && room.state.actors[t.actorId]);
  function requireCheck(client, room, msg, action, tok, minDc = null) {
    if (isGM(client)) return;
    if (!wants(room, action) || (msg.skipped && !hasSheet(room, tok))) return;
    verifyRoll(client, room, msg.rollId, action, tok.id, minDc);
  }

  // ---------------------------------------------------------------- 🗝️ forçar fechadura
  handlers['rules.unlock'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = myToken(client, room, sc, msg.tokenId);
    const e = sc.entities[msg.entityId];
    if (!e) throw new Error('Objeto não encontrado');
    let changes = null;
    if (e.kind === 'door' && e.state === 'locked') changes = { state: 'closed' };
    else if (e.kind === 'prop' && e.interact?.locked) changes = { 'interact.locked': false };
    else if (e.inventory?.locked) changes = { 'inventory.locked': false };
    if (!changes) throw new Error('Não está trancado');
    const p = posOf(e);
    if (!isGM(client) && p && dist(tok.position, p) > 3.5) throw new Error('Chegue mais perto');
    requireCheck(client, room, msg, 'lockpick', tok);
    applyEntityChanges(client, room, msg.sceneId, e, changes);
    postSystem(room, `🔓 **${tok.name || 'Alguém'}** forçou a fechadura${e.name ? ` de ${e.name}` : ''}.`, client.user.id);
    return { ok: true };
  };

  // ---------------------------------------------------------------- 🫳 furtar o que está na mão
  handlers['rules.steal'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const thief = myToken(client, room, sc, msg.thiefId);
    const target = sc.entities[msg.targetId];
    if (!target || target.kind !== 'token' || target.id === thief.id) throw new Error('Alvo inválido');
    if (!target.held) throw new Error('Não tem nada na mão');
    if (thief.held) throw new Error('Suas mãos estão ocupadas');
    if (!isGM(client) && dist(thief.position, target.position) > 2.6) throw new Error('Chegue mais perto');
    requireCheck(client, room, msg, 'steal', thief);
    const item = clone(target.held);
    applyEntityChanges(client, room, msg.sceneId, target, { held: null });
    applyEntityChanges(client, room, msg.sceneId, thief, { held: item });
    // sucesso discreto: só o mestre e quem furtou ficam sabendo pelo chat
    const out = { id: newId('m'), ts: Date.now(), userId: client.user.id, type: 'text', text: `🫳 **${thief.name || 'Alguém'}** furtou ${item.name || 'um objeto'} de **${target.name || 'alguém'}** sem ser notado.`, speaker: { name: thief.name || client.user.name }, rollMode: 'gm' };
    room.state.chat.push(out);
    if (room.state.chat.length > 500) room.state.chat.splice(0, room.state.chat.length - 500);
    scheduleSave(room);
    broadcast(room, null, c => (isGM(c) || c.user.id === client.user.id ? { t: 'chat.message', message: out } : null));
    return { ok: true };
  };

  // ---------------------------------------------------------------- 🙃 mesa para o alto
  const clientByCid = (room, cid) => [...room.clients].find(c => c.cid === cid && c.user) || null;
  function hostClient(room) {
    let best = null;
    for (const c of room.clients) if (c.user && isGM(c) && !c.isStream && (!best || c.joinedAt < best.joinedAt)) best = c;
    return best;
  }

  handlers['rules.flip'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const gm = isGM(client);
    const cfg = flipCfg(room);
    const S = st(room);
    if (!gm) {
      if (!cfg.allowed) throw new Error('O mestre não liberou virar a mesa');
      if (msg.sceneId !== room.state.activeSceneId) throw new Error('Só na cena ativa');
      const last = S.lastAt[msg.sceneId] || 0;
      const wait = Math.max(0, Number(cfg.cooldown) || 0) * 1000 - (Date.now() - last);
      if (wait > 0) throw new Error(`Calma! Dá para virar de novo em ${Math.ceil(wait / 1000)} s.`);
    }
    for (const p of S.pending.values()) if (p.sceneId === msg.sceneId && Date.now() - p.at < 15000) throw new Error('A mesa já está no ar!');
    let tok = null;
    if (msg.tokenId) tok = myToken(client, room, sc, msg.tokenId);
    else if (!gm) throw new Error('Escolha o seu token');
    const origin = tok ? tok.position.slice() : vec(msg.origin) ? msg.origin.slice() : [0, 0, 0];
    const flipId = newId('flip');
    const host = hostClient(room);
    const sim = host || client;
    const pending = { flipId, sceneId: msg.sceneId, origin, at: Date.now(), by: client.user.id, requesterCid: client.cid, simCid: sim.cid, radius: Math.max(2, Math.min(30, Number(cfg.radius) || 8)) };
    S.pending.set(flipId, pending);
    S.lastAt[msg.sceneId] = Date.now();
    const run = { t: 'rules.flipRun', flipId, sceneId: msg.sceneId, origin, facing: fin(msg.facing) ? msg.facing : (tok?.facing || 0), tokenId: tok?.id || null, seed: Math.floor(Math.random() * 2 ** 31), cfg: { radius: pending.radius, tokens: cfg.tokens, knock: cfg.knock, dice: cfg.dice, power: cfg.power } };
    pending.run = run;
    send(sim, run);
    postSystem(room, `🙃 **${tok?.name || client.user.name}** virou a mesa! Tudo voou pelos ares.`, client.user.id);
    setTimeout(() => { if (S.pending.get(flipId) === pending) S.pending.delete(flipId); }, 30000);
    return { flipId };
  };

  /** O cliente escolhido não pode simular (está em outra cena): passa para quem pediu. */
  handlers['rules.flipDecline'] = (client, room, msg) => {
    const S = st(room);
    const p = S.pending.get(msg.flipId);
    if (!p || p.simCid !== client.cid) return { ok: false };
    const req = clientByCid(room, p.requesterCid);
    if (req && req.cid !== client.cid) { p.simCid = req.cid; p.at = Date.now(); send(req, p.run); return { ok: true, passed: true }; }
    S.pending.delete(msg.flipId);
    return { ok: false };
  };

  handlers['rules.flipCommit'] = (client, room, msg) => {
    const S = st(room);
    const p = S.pending.get(msg.flipId);
    if (!p || p.simCid !== client.cid) throw new Error('Virada desconhecida');
    S.pending.delete(msg.flipId);
    const sc = sceneOf(room, p.sceneId);
    const lim = p.radius + 15;
    const prev = {};
    const apply = [];
    for (const u of (Array.isArray(msg.updates) ? msg.updates : []).slice(0, 120)) {
      const e = sc.entities[u?.id];
      if (!e || (e.kind !== 'prop' && e.kind !== 'token') || !u.changes || typeof u.changes !== 'object') continue;
      const ch = {};
      for (const [k, v] of Object.entries(u.changes)) {
        if (!FLIP_KEYS.has(k)) continue;
        if (k === 'position') { if (!vec(v) || dist(v, p.origin) > lim || Math.abs(v[1] - p.origin[1]) > 12) continue; }
        else if (k === 'rotation') { if (!vec(v)) continue; }
        else if (k === 'facing') { if (!fin(v)) continue; }
        else if (k === 'pose') { if (v !== null && v !== 'lie') continue; }
        else if (k === 'furniture') { if (v !== null) continue; }
        ch[k] = v;
      }
      if (!Object.keys(ch).length) continue;
      const before = {};
      for (const k of Object.keys(ch)) before[k] = e[k] === undefined ? null : clone(e[k]);
      prev[e.id] = before;
      apply.push([e, ch]);
    }
    if (apply.length) {
      const stack = ((room.state.rulesFlips ||= {})[p.sceneId] ||= []);
      stack.push({ id: p.flipId, at: Date.now(), by: p.by, prev });
      if (stack.length > MAX_UNDO) stack.splice(0, stack.length - MAX_UNDO);
    }
    for (const [e, ch] of apply) applyEntityChanges(client, room, p.sceneId, e, ch);
    scheduleSave(room);
    return { n: apply.length };
  };

  handlers['rules.unflip'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre pode fazer isso');
    const sc = sceneOf(room, msg.sceneId);
    const stack = room.state.rulesFlips?.[msg.sceneId] || [];
    if (!stack.length) return { n: 0 };
    // da virada mais nova para a mais antiga: no fim vale o estado de antes da primeira
    const merged = {};
    for (let i = stack.length - 1; i >= 0; i--) for (const [id, ch] of Object.entries(stack[i].prev || {})) merged[id] = { ...(merged[id] || {}), ...ch };
    const ids = Object.keys(merged).filter(id => sc.entities[id]);
    broadcast(room, { t: 'fx', sceneId: msg.sceneId, fx: { type: 'rules.unflip', ids }, by: client.user.id });
    for (const id of ids) applyEntityChanges(client, room, msg.sceneId, sc.entities[id], merged[id]);
    delete room.state.rulesFlips[msg.sceneId];
    scheduleSave(room);
    postSystem(room, '↩ O mestre colocou tudo de volta no lugar.', client.user.id);
    return { n: ids.length };
  };

  handlers['rules.flipInfo'] = (client, room, msg) => ({ count: (room.state.rulesFlips?.[msg.sceneId] || []).length });

  // V8 (2.4d): outros módulos do servidor (server/mods/leaks.js) conferem testes de perícia pelo mesmo caminho
  api.rulesCheck = { requireCheck, verifyRoll, wants };
}
