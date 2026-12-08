// V5 (62) — pacote T2: ENIGMAS das masmorras (servidor autoritativo). Definições em public/js/build/puzzleDefs.js.
//   - controlador = nota OCULTA (`puzzle`, só o mestre recebe); peças = props `interact.type 'puzzle'` com
//     `interact.puzzle` = id do controlador e `role` (lever, plate, statue, rune, scale, weight, mirror, source,
//     receiver, panel, plaque).
//   - jogador: só 'toggle' (E / clique) com um token SEU, vivo, perto da peça (placa de pressão: em cima dela);
//     a solução nunca sai do servidor/mestre. Placas de pressão também disparam quando um token PARA em cima
//     (token.move vindo de perto — teleporte de longe não conta).
//   - resolvido → efeitos (abrir/destrancar porta, acender luz, revelar baú, abrir parede, desarmar armadilha) com
//     desfazer guardado (puzzle.undo) para o reset do mestre; errado → volta ao começo e/ou a armadilha fere
//     (api.destruction.hurt → ficha pelo anfitrião).
// Mensagens (mestre): puzzle.edit { sceneId, id, changes } · puzzle.reset { sceneId, id } · puzzle.solve { sceneId, id }
// Para todos: { t: 'puzzle.fx', sceneId, kind: 'solved'|'fail'|'reset', pos, title } (som/efeito local).
// V8 (D1, 5.1a): encadeamento e condições — `puzzle.requires` (peças inertes até os enigmas pedidos estarem resolvidos; no tipo
//   'gate' são os operandos E/OU), `puzzle.timerSec` (conta a partir do 1º toque; estourou -> volta ao começo), peças 'decoy'
//   (isca: conta como erro) e pistas acumuladas (placas-fragmento reveladas por efeitos).
//   api.puzzles = { solve, resetCtrl, checkGates, runEffects, effectChanges, requiresMet, isCtrl, isPiece, ctrlsIn }.
import { traceBeam, sanitizeEdit, PUZZLE_KINDS, WIRES, symName } from '../../public/js/build/puzzleDefs.js';
import { allLiveRooms } from '../rooms.js';

const REACH = 2.7;        // m (centro da peça ↔ token)
const PLATE_R = 0.75;     // em cima da placa
const PAN = [-0.75, 0.93, 0];
const SLOTS = [[-0.13, -0.12], [0.13, -0.12], [-0.13, 0.13], [0.13, 0.13], [0, 0], [0, -0.26], [0, 0.26]];

export function register(api) {
  const { handlers, interactHooks, isGM, ownsEntity, applyEntityChanges, broadcast, postSystem, permissionHooks, actionChanges, newId } = api;
  const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' }, cid: 'server' };
  const r3 = n => Math.round(n * 1000) / 1000;
  const sceneOf = (room, sid) => { const sc = room.state.scenes[sid]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const isPiece = e => e?.kind === 'prop' && e.interact?.type === 'puzzle';
  const isCtrl = e => e?.kind === 'note' && e.puzzle && typeof e.puzzle === 'object';
  const ctrlOf = (sc, e) => { const c = sc.entities[e?.interact?.puzzle]; return isCtrl(c) ? c : null; };
  const piecesOf = (sc, c, role = null) => (Array.isArray(c.puzzle.pieces) ? c.puzzle.pieces : []).map(id => sc.entities[id]).filter(p => isPiece(p) && (!role || p.interact.role === role)).sort((a, b) => (a.interact.idx ?? 99) - (b.interact.idx ?? 99));
  const set = (client, room, sid, e, ch) => applyEntityChanges(client || SYS, room, sid, e, ch);
  const ctrlsIn = sc => Object.values(sc.entities).filter(isCtrl);
  /** operandos (controladores) de `requires` que existem na cena */
  const reqCtrls = (sc, P) => (Array.isArray(P.requires) ? P.requires : []).map(i => sc.entities[i]).filter(isCtrl);
  const requiresMet = (sc, P) => { const l = reqCtrls(sc, P); return l.length === 0 || l.every(c => c.puzzle.solved); };
  const gateOk = (sc, g) => { const l = reqCtrls(sc, g.puzzle); if (!l.length) return false; return g.puzzle.mode === 'or' ? l.some(c => c.puzzle.solved) : l.every(c => c.puzzle.solved); };
  const dead = (room, t) => { try { return !!api.isDeadToken?.(room, t) || t.pose === 'dead'; } catch { return false; } };
  const fx = (room, sid, kind, pos, title = '') => broadcast(room, { t: 'puzzle.fx', sceneId: sid, kind, pos, title });

  /** Token do cliente (vivo) perto da peça; o indicado em value.tokenId tem preferência. */
  function actor(client, room, sid, e, tokenId, reach = REACH) {
    const sc = sceneOf(room, sid);
    const list = tokenId && sc.entities[tokenId] ? [sc.entities[tokenId]] : Object.values(sc.entities).filter(t => t.kind === 'token' && ownsEntity(client, room, t));
    let best = null, bd = Infinity;
    for (const t of list) {
      if (t?.kind !== 'token' || !ownsEntity(client, room, t) || dead(room, t)) continue;
      const d = Math.hypot(t.position[0] - e.position[0], t.position[2] - e.position[2]);
      if (d <= reach && Math.abs((t.position[1] || 0) - (e.position[1] || 0)) <= 2.6 && d < bd) { bd = d; best = t; }
    }
    return best;
  }
  /** Dano "NdM+K" rolado no servidor. */
  function roll(f) {
    const m = /^(\d{1,2})d(\d{1,3})([+-]\d{1,3})?$/i.exec(String(f || '').replace(/\s+/g, ''));
    if (!m) { const n = Number(f); return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0; }
    let s = Number(m[3] || 0);
    for (let i = 0; i < Math.min(20, +m[1]); i++) s += 1 + Math.floor(Math.random() * Math.max(1, +m[2]));
    return Math.max(0, s);
  }
  const title = c => c.puzzle.title || PUZZLE_KINDS[c.puzzle.kind]?.label || 'Enigma';

  // ---------------------------------------------------------------- efeitos (resolvido) e desfazer (reset)
  const get = (o, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);
  function effectChanges(t, action, ctx) {
    if (t.kind === 'door') {
      if (action === 'open') return t.state === 'open' ? null : { state: 'open' };
      if (action === 'unlock') return t.state === 'locked' ? { state: 'closed' } : null;
      if (action === 'toggle') return { state: t.state === 'open' ? 'closed' : 'open' };
      if (action === 'hide' || action === 'reveal') return { hidden: action === 'hide' };
      return null;
    }
    if (t.kind === 'light' || t.kind === 'emitter') {
      if (action === 'on' || action === 'open') return { off: false };
      if (action === 'off') return { off: true };
      if (action === 'toggle') return { off: !t.off };
      if (action === 'hide' || action === 'reveal') return { hidden: action === 'hide' };
      return null;
    }
    if (t.kind === 'zone') {
      if (action === 'disarm' || action === 'off') return { 'trap.armed': false };
      if (action === 'on') return { 'trap.armed': true };
      return null;
    }
    if (action === 'reveal') return { hidden: false };
    if (action === 'hide') return { hidden: true };
    if (t.kind === 'wall' && (action === 'open' || action === 'toggle')) return { state: t.state === 'open' && action === 'toggle' ? 'intact' : 'open' };
    if (t.kind === 'prop' && t.interact?.type === 'chest' && action === 'open') return { 'interact.state': 'open', 'interact.locked': false };
    try { const r = actionChanges(t, action === 'disarm' ? 'off' : action, { fromLink: true }, true, ctx); return r?.changes || null; } catch { return null; }
  }
  function applyEffects(client, room, sid, c) { return runEffects(client, room, sid, c.puzzle.effects || [], c.id); }
  /** aplica uma lista { targetId, action } e devolve o desfazer [{ id, changes }] (enigmas, gatilhos e testes do construtor) */
  function runEffects(client, room, sid, effects, by = null) {
    const sc = sceneOf(room, sid);
    const undo = [];
    for (const f of effects || []) {
      const t = sc.entities[f.targetId];
      if (!t) continue;
      const ch = effectChanges(t, f.action, { client: client || SYS, room, sceneId: sid, linked: true });
      if (!ch) continue;
      const prev = {};
      for (const k of Object.keys(ch)) { const v = get(t, k); prev[k] = v === undefined ? null : JSON.parse(JSON.stringify(v)); }
      undo.push({ id: t.id, changes: prev });
      set(client, room, sid, t, ch);
      broadcast(room, null, cl => (api.canSeeEntity(cl, t) || isGM(cl) ? { t: 'interact', sceneId: sid, entityId: t.id, action: f.action, result: f.action, by: client?.user?.id || 'sistema', linked: by } : null));
      // alavanca/botão/baú com vínculos da V4 (circuitos): o enigma dispara a corrente deles também
      if (t.kind === 'prop' && t.interact?.links?.length && api.runLinks) {
        const s2 = t.interact.state;
        try { api.runLinks(client || SYS, room, sid, t, s2 === 'on' ? 'on' : s2 === 'off' ? 'off' : s2 === 'open' ? 'open' : s2 === 'closed' ? 'close' : 'press'); } catch (err) { console.warn('[enigmas] vínculos', err); }
      }
    }
    return undo;
  }

  function solve(client, room, sid, c, who = null) {
    if (c.puzzle.solved) return;
    const sc = sceneOf(room, sid);
    const undo = applyEffects(client, room, sid, c);
    for (const p of piecesOf(sc, c, 'rune')) set(client, room, sid, p, { 'interact.lit': true });
    if (c.puzzle.kind === 'traps') for (const p of piecesOf(sc, c, 'panel')) set(client, room, sid, p, { 'interact.state': 'disarmed' });
    set(client, room, sid, c, { 'puzzle.solved': true, 'puzzle.solvedAt': Date.now(), 'puzzle.solvedBy': who || client?.user?.name || null, 'puzzle.undo': [...(c.puzzle.undo || []), ...undo], 'puzzle.timerEnd': null });
    postSystem(room, `🧩 **${title(c)}** — ${c.puzzle.kind === 'gate' ? 'condição cumprida' : 'enigma resolvido'}${who ? ` por ${who}` : ''}! Ouve-se um mecanismo destravando…`, client?.user?.id || null);
    const pl = sc.entities[c.puzzle.plaque];
    fx(room, sid, 'solved', (pl || c).position, title(c));
    checkGates(client, room, sid);
  }

  // ---------------------------------------------------------------- condições compostas (E / OU) e cascata
  let inGates = false;
  /** Resolve as condições cujos operandos estão cumpridos; desfaz as resolvidas cujos operandos deixaram de estar. */
  function checkGates(client, room, sid) {
    if (inGates) return;
    inGates = true;
    try {
      const sc = sceneOf(room, sid);
      for (let round = 0; round < 6; round++) {
        let changed = false;
        for (const g of ctrlsIn(sc)) {
          if (g.puzzle.kind !== 'gate') continue;
          const ok = gateOk(sc, g);
          if (ok && !g.puzzle.solved) { inGates = false; try { solve(client, room, sid, g, 'a condição'); } finally { inGates = true; } changed = true; }
          else if (!ok && g.puzzle.solved) { resetCtrl(client, room, sid, sc, g, { quiet: true }); changed = true; }
        }
        if (!changed) break;
      }
    } finally { inGates = false; }
  }

  // ---------------------------------------------------------------- tempo (começa no 1º toque; estourou -> volta ao começo)
  const timed = new Map(); // sala|cena -> Set(ids dos controladores com contagem)
  function startTimer(client, room, sid, c) {
    const T = Number(c.puzzle.timerSec) | 0;
    if (T <= 0 || c.puzzle.solved || c.puzzle.timerEnd) return;
    set(client, room, sid, c, { 'puzzle.timerEnd': Date.now() + T * 1000 });
    const k = idxKey(room, sid); let l = timed.get(k); if (!l) { l = new Set(); timed.set(k, l); } l.add(c.id);
    postSystem(room, `⏳ **${title(c)}** — o mecanismo começou a contar: ${T} s!`, client?.user?.id || null);
  }
  function tickTimers(room) {
    const now = Date.now();
    for (const [sid, sc] of Object.entries(room.state.scenes || {})) {
      const k = idxKey(room, sid);
      let l = timed.get(k);
      if (!l) { l = new Set(ctrlsIn(sc).filter(c => c.puzzle.timerEnd).map(c => c.id)); timed.set(k, l); if (timed.size > 200) timed.clear(); }
      for (const id of [...l]) {
        const c = sc.entities[id];
        if (!isCtrl(c) || !c.puzzle.timerEnd || c.puzzle.solved) { l.delete(id); continue; }
        if (now < c.puzzle.timerEnd) continue;
        l.delete(id);
        resetCtrl(SYS, room, sid, sc, c, { quiet: true });
        postSystem(room, `⏳ **${title(c)}** — o tempo acabou! O mecanismo volta ao começo.`, null);
        fx(room, sid, 'fail', c.position, title(c));
      }
    }
  }
  const timerHandle = setInterval(() => { for (const room of allLiveRooms()) { if (!room.clients?.size) continue; try { tickTimers(room); } catch (err) { console.warn('[enigmas] tempo', err?.message || err); } } }, 1000);
  timerHandle.unref?.();

  function fail(client, room, sid, c, e, t, text) {
    const n = (c.puzzle.attempts | 0) + 1;
    set(client, room, sid, c, { 'puzzle.attempts': n, 'puzzle.progress': 0 });
    let extra = '';
    if (c.puzzle.onFail === 'trap' && c.puzzle.failDamage && t) {
      const amount = roll(c.puzzle.failDamage);
      if (amount > 0) {
        try { api.destruction?.hurt?.(room, sid, [{ id: t.id, amount, type: 'perfurante' }], e.position); } catch (err) { console.warn('[enigmas] dano', err); }
        extra = ` A armadilha fere ${t.name || 'o intruso'} (${c.puzzle.failDamage} = ${amount}).`;
      }
    }
    postSystem(room, `⚙️ ${text}${extra}`, client?.user?.id || null);
    fx(room, sid, 'fail', e.position, title(c));
  }

  // ---------------------------------------------------------------- feixe de luz (espelhos)
  function beamUpdate(client, room, sid, c) {
    const sc = sceneOf(room, sid);
    const g = c.puzzle.grid;
    if (!g) return false;
    const mirrors = new Map();
    for (const m of piecesOf(sc, c, 'mirror')) if (Array.isArray(m.interact.cell)) mirrors.set(m.interact.cell.join(','), (m.interact.dir | 0) ? 1 : 0);
    const r = traceBeam(g, mirrors);
    const src = sc.entities[c.puzzle.source], rcv = sc.entities[c.puzzle.receiver];
    const pts = r.points.map(p => p.map(r3));
    if (src && JSON.stringify(src.interact.beam) !== JSON.stringify(pts)) set(client, room, sid, src, { 'interact.beam': pts });
    if (rcv && (rcv.interact.state === 'lit') !== r.hit) set(client, room, sid, rcv, { 'interact.state': r.hit ? 'lit' : 'dark' });
    return r.hit;
  }

  // ---------------------------------------------------------------- balança
  function scaleOf(sc, c) { const s = sc.entities[c.puzzle.scale]; return s && isPiece(s) ? s : piecesOf(sc, c, 'scale')[0] || null; }
  function slotPos(s, k) {
    const [lx, lz] = SLOTS[k % SLOTS.length];
    const x = PAN[0] + lx, z = PAN[2] + lz, ry = s.rotation?.[1] || 0, cs = Math.cos(ry), sn = Math.sin(ry);
    return [r3(s.position[0] + x * cs + z * sn), r3((s.position[1] || 0) + PAN[1]), r3(s.position[2] - x * sn + z * cs)];
  }
  function scaleLoad(sc, c) { return piecesOf(sc, c, 'weight').filter(w => w.interact.state === 'scale').reduce((a, w) => a + (Number(w.interact.kg) || 0), 0); }

  // ---------------------------------------------------------------- peças (E / clique)
  function pieceAction(e, action, value, gm, ctx) {
    const { client, room, sceneId: sid } = ctx;
    const it = e.interact;
    const role = it.role;
    if (role === 'plaque') return { changes: null, result: 'read' };
    if (role === 'source' || role === 'receiver') return { changes: null, result: 'nothing' };
    const fromLink = !!(value && typeof value === 'object' && value.fromLink) || !!ctx.linked;
    if (action !== 'toggle' && !(gm || fromLink)) return { changes: null, result: 'nothing' };
    const tokenId = value && typeof value === 'object' && typeof value.tokenId === 'string' ? value.tokenId : null;
    const t = gm || fromLink ? null : actor(client, room, sid, e, tokenId, role === 'plate' ? PLATE_R + 0.35 : REACH);
    if (!gm && !fromLink && !t) throw new Error(role === 'plate' ? 'Fique em cima da placa com o seu personagem' : 'Chegue perto do mecanismo com o seu personagem');
    const sc = sceneOf(room, sid);
    const c = ctrlOf(sc, e);
    // peça solta (sem controlador): só se mexe
    if (!c) {
      if (role === 'lever') { set(client, room, sid, e, { 'interact.state': it.state === 'on' ? 'off' : 'on' }); return { changes: null, result: 'ok' }; }
      if (role === 'statue' || role === 'mirror') { const d = role === 'statue' ? ((it.dir | 0) + 1) % 8 : (it.dir | 0) ? 0 : 1; set(client, room, sid, e, { 'interact.dir': d, 'interact.state': String(d) }); return { changes: null, result: 'ok' }; }
      if (role === 'rune') { const v = ((it.val | 0) + 1) % 8; set(client, room, sid, e, { 'interact.val': v, 'interact.state': String(v) }); return { changes: null, result: 'ok' }; }
      return { changes: null, result: 'nothing' };
    }
    const P = c.puzzle;
    if (P.solved && P.locked !== false && !gm) return { changes: null, result: 'solved' };
    if (!gm && !fromLink && !requiresMet(sc, P)) return { changes: null, result: 'inert' };
    const who = t?.name || client?.user?.name || null;
    if (role === 'decoy') { // isca: parece parte do enigma e conta como erro
      set(client, room, sid, e, { 'interact.state': 'on' });
      fail(client, room, sid, c, e, t, `**${title(c)}**: era uma isca! O mecanismo estala e tudo volta ao começo.`);
      set(client, room, sid, e, { 'interact.state': 'off' });
      return { changes: null, result: 'wrong' };
    }
    if (P.timerSec > 0 && !P.solved && !P.timerEnd && role !== 'plaque') startTimer(client, room, sid, c);
    switch (P.kind) {
      case 'levers': case 'plates': {
        const on = role === 'lever' ? 'on' : 'down', off = role === 'lever' ? 'off' : 'up';
        if (P.kind === 'levers' && P.mode === 'pattern') {
          set(client, room, sid, e, { 'interact.state': it.state === 'on' ? 'off' : 'on' });
          const ls = piecesOf(sc, c, 'lever');
          if (ls.every((l, i) => (l.interact.state === 'on' ? 1 : 0) === (P.solution[i] | 0))) solve(client, room, sid, c, who);
          return { changes: null, result: 'ok' };
        }
        if (it.state === on) return { changes: null, result: 'already' };
        const need = P.solution[P.progress | 0];
        if ((it.idx | 0) === need) {
          set(client, room, sid, e, { 'interact.state': on });
          const prog = (P.progress | 0) + 1;
          set(client, room, sid, c, { 'puzzle.progress': prog });
          if (prog >= P.solution.length) solve(client, room, sid, c, who);
          return { changes: null, result: 'ok' };
        }
        for (const q of piecesOf(sc, c, role)) if (q.interact.state !== off) set(client, room, sid, q, { 'interact.state': off });
        fail(client, room, sid, c, e, t, role === 'lever' ? `**${title(c)}**: ordem errada — as alavancas voltam com um estalo.` : `**${title(c)}**: placa errada (${symName(it.sym)}) — clic! As placas sobem de novo.`);
        return { changes: null, result: 'wrong' };
      }
      case 'statues': case 'runes': {
        if (role === 'statue') { const d = ((it.dir | 0) + 1) % 8; set(client, room, sid, e, { 'interact.dir': d, 'interact.state': String(d) }); }
        else if (role === 'rune') { const v = ((it.val | 0) + 1) % 8; set(client, room, sid, e, { 'interact.val': v, 'interact.state': String(v) }); }
        else return { changes: null, result: 'nothing' };
        const list = piecesOf(sc, c, role);
        const key = role === 'statue' ? 'dir' : 'val';
        if (list.length && list.every((q, i) => (q.interact[key] | 0) === (P.solution[i] | 0))) solve(client, room, sid, c, who);
        return { changes: null, result: 'ok' };
      }
      case 'scale': {
        if (role === 'scale') return { changes: null, result: 'scale' };
        if (role !== 'weight') return { changes: null, result: 'nothing' };
        const s = scaleOf(sc, c);
        if (!s) return { changes: null, result: 'nothing' };
        if (it.state === 'scale') {
          const home = Array.isArray(it.home) ? it.home : e.position;
          set(client, room, sid, e, { position: home.map(r3), 'interact.state': 'shelf', 'interact.slot': null });
        } else {
          const used = new Set(piecesOf(sc, c, 'weight').filter(w => w.interact.state === 'scale').map(w => w.interact.slot));
          let k = 0; while (used.has(k) && k < SLOTS.length) k++;
          if (!Array.isArray(it.home)) set(client, room, sid, e, { 'interact.home': e.position.slice() });
          set(client, room, sid, e, { position: slotPos(s, k), 'interact.state': 'scale', 'interact.slot': k });
        }
        const load = scaleLoad(sc, c);
        set(client, room, sid, s, { 'interact.load': load, 'interact.state': String(load) });
        if (load === Number(P.target)) solve(client, room, sid, c, who);
        return { changes: null, result: 'ok' };
      }
      case 'mirrors': {
        if (role !== 'mirror') return { changes: null, result: 'nothing' };
        const d = (it.dir | 0) ? 0 : 1;
        set(client, room, sid, e, { 'interact.dir': d, 'interact.state': String(d) });
        if (beamUpdate(client, room, sid, c)) solve(client, room, sid, c, who);
        return { changes: null, result: 'ok' };
      }
      case 'traps': {
        if (role !== 'panel') return { changes: null, result: 'nothing' };
        const wire = value && typeof value === 'object' ? Number(value.wire) : NaN;
        const n = Math.max(2, it.wires | 0 || P.wires | 0 || 3);
        if (!Number.isInteger(wire) || wire < 0 || wire >= n) return { changes: null, result: 'choose' };
        const cut = Array.isArray(it.cut) ? it.cut : [];
        if (cut.includes(wire)) return { changes: null, result: 'already' };
        set(client, room, sid, e, { 'interact.cut': [...cut, wire] });
        if (wire === (P.solution?.[0] | 0)) { solve(client, room, sid, c, who); return { changes: null, result: 'ok' }; }
        fail(client, room, sid, c, e, t, `**${title(c)}**: ${who || 'Alguém'} cortou o fio ${WIRES[wire]?.[1] || ''} — 💥 a armadilha dispara!`);
        return { changes: null, result: 'wrong' };
      }
      default: return { changes: null, result: 'nothing' };
    }
  }
  const prevHook = interactHooks.puzzle;
  interactHooks.puzzle = (e, action, value, gm, ctx) => {
    if (!isPiece(e) || !ctx?.room) return prevHook ? prevHook(e, action, value, gm, ctx) : null;
    return pieceAction(e, action, value, gm, ctx);
  };

  // ---------------------------------------------------------------- placas de pressão: token que PARA em cima
  const plateIdx = new Map(); // sala|cena → [ids das placas]
  const idxKey = (room, sid) => `${room.state.id || room.id}|${sid}`;
  function platesIn(room, sid) {
    const k = idxKey(room, sid);
    let l = plateIdx.get(k);
    if (!l) { l = Object.values(room.state.scenes[sid]?.entities || {}).filter(e => isPiece(e) && e.interact.role === 'plate').map(e => e.id); plateIdx.set(k, l); if (plateIdx.size > 200) plateIdx.clear(); }
    return l;
  }
  const dirty = (room, sid) => plateIdx.delete(idxKey(room, sid));
  for (const h of ['entity.create', 'entity.delete', 'scene.delete']) {
    const orig = handlers[h];
    if (orig) handlers[h] = (client, room, msg) => { const r = orig(client, room, msg); try { dirty(room, msg.sceneId); } catch { /* ignora */ } return r; };
  }
  const origMove = handlers['token.move'];
  if (origMove) handlers['token.move'] = (client, room, msg) => {
    const sc = room.state.scenes[msg?.sceneId];
    const before = sc?.entities[msg.id]?.position?.slice();
    const r = origMove(client, room, msg);
    try {
      const t = sc?.entities[msg.id];
      if (!t || t.kind !== 'token' || !Array.isArray(t.position)) return r;
      const ids = platesIn(room, msg.sceneId);
      if (!ids.length) return r;
      for (const id of ids) {
        const p = sc.entities[id];
        if (!p) { dirty(room, msg.sceneId); continue; }
        const d = Math.hypot(t.position[0] - p.position[0], t.position[2] - p.position[2]);
        if (d > PLATE_R || Math.abs((t.position[1] || 0) - (p.position[1] || 0)) > 0.6) continue;
        // veio andando de perto (teleporte de longe não pisa na placa); o mestre pode pôr qualquer token
        if (!isGM(client) && before && Math.hypot(before[0] - t.position[0], before[2] - t.position[2]) > 8) continue;
        if (dead(room, t) || p.interact.state === 'down') continue;
        try {
          const res = pieceAction(p, 'toggle', { tokenId: t.id }, false, { client, room, sceneId: msg.sceneId, viaMove: true });
          broadcast(room, null, cl => (api.canSeeEntity(cl, p) || isGM(cl) ? { t: 'interact', sceneId: msg.sceneId, entityId: p.id, action: 'toggle', result: res?.result, by: client.user.id } : null));
        } catch { /* longe/sem permissão: ignora */ }
        break;
      }
    } catch (err) { console.warn('[enigmas] placa', err); }
    return r;
  };

  // ---------------------------------------------------------------- mestre: editar, resetar, resolver
  const ctrlFor = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const c = sc.entities[msg.id];
    if (!isCtrl(c)) throw new Error('Enigma não encontrado');
    return { sc, c };
  };
  handlers['puzzle.edit'] = (client, room, msg) => {
    const { sc, c } = ctrlFor(client, room, msg);
    const P = c.puzzle;
    const main = P.kind === 'levers' ? 'lever' : P.kind === 'plates' ? 'plate' : P.kind === 'statues' ? 'statue' : P.kind === 'runes' ? 'rune' : P.kind === 'mirrors' ? 'mirror' : null;
    const panel = piecesOf(sc, c, 'panel')[0];
    const counts = { main: main ? piecesOf(sc, c, main).length : 0, wires: panel?.interact?.wires || P.wires || 3, start: P.kind === 'mirrors' ? piecesOf(sc, c, 'mirror').length : undefined };
    const ch = sanitizeEdit(P, msg.changes || {}, counts);
    if (ch.effects) ch.effects = ch.effects.filter(f => sc.entities[f.targetId] && f.targetId !== c.id);
    if (ch.requires) {
      // só controladores desta cena, sem a si mesmo e sem ciclo (A pede B que pede A travaria os dois para sempre)
      if (ch.requires.some(i => !isCtrl(sc.entities[i]))) throw new Error('Pré-requisito não é um enigma desta cena');
      if (ch.requires.includes(c.id)) throw new Error('Um enigma não pode pedir a si mesmo');
      const seen = new Set();
      const reaches = id => { if (id === c.id) return true; if (seen.has(id)) return false; seen.add(id); return (sc.entities[id]?.puzzle?.requires || []).some(reaches); };
      if (ch.requires.some(reaches)) throw new Error('Ciclo de pré-requisitos');
    }
    if (ch.fragments) { // pistas acumuladas: cada texto vai para a placa-fragmento correspondente
      const ids = Array.isArray(P.fragmentIds) ? P.fragmentIds : [];
      ch.fragments.forEach((txt, i) => { const pl = sc.entities[ids[i]]; if (pl && isPiece(pl)) set(client, room, msg.sceneId, pl, { 'interact.text': txt }); });
    }
    const out = {};
    for (const [k, v] of Object.entries(ch)) out['puzzle.' + k] = v;
    if (ch.solution || ch.mode) out['puzzle.progress'] = 0;
    if (ch.timerSec === 0) out['puzzle.timerEnd'] = null;
    if (!Object.keys(out).length) return { ok: true };
    set(client, room, msg.sceneId, c, out);
    if (ch.requires || ch.mode) checkGates(client, room, msg.sceneId);
    if (ch.hint !== undefined && !(P.fragmentIds?.length)) { const pl = sc.entities[P.plaque]; if (pl && isPiece(pl)) set(client, room, msg.sceneId, pl, { 'interact.text': ch.hint }); }
    if (ch.target !== undefined && P.kind === 'scale') { const s = scaleOf(sc, c); if (s) set(client, room, msg.sceneId, s, { 'interact.target': ch.target, 'params.target': ch.target }); }
    // levers/plates: solução nova começa do zero
    if ((ch.solution || ch.mode) && (P.kind === 'levers' || P.kind === 'plates') && !P.solved) for (const q of piecesOf(sc, c)) if (['lever', 'plate'].includes(q.interact.role) && ['on', 'down'].includes(q.interact.state)) set(client, room, msg.sceneId, q, { 'interact.state': q.interact.role === 'lever' ? 'off' : 'up' });
    return { ok: true, changes: ch };
  };
  handlers['puzzle.solve'] = (client, room, msg) => {
    const { c } = ctrlFor(client, room, msg);
    solve(client, room, msg.sceneId, c, 'o mestre');
    return { ok: true };
  };
  /** Desfaz os efeitos e devolve as peças ao começo. quiet = sem mensagem de "volta ao começo" (tempo / cascata). */
  function resetCtrl(client, room, sid, sc, c, o = {}) {
    const P = c.puzzle;
    // desfaz os efeitos (ordem inversa)
    for (const u of [...(P.undo || [])].reverse()) { const t = sc.entities[u.id]; if (t && u.changes && typeof u.changes === 'object') set(client, room, sid, t, u.changes); }
    const start = Array.isArray(P.start) ? P.start : [];
    for (const p of piecesOf(sc, c)) {
      const it = p.interact, i = it.idx | 0;
      if (it.role === 'lever' && it.state !== 'off') set(client, room, sid, p, { 'interact.state': 'off' });
      else if (it.role === 'plate' && it.state !== 'up') set(client, room, sid, p, { 'interact.state': 'up' });
      else if (it.role === 'statue') { const d = start[i] ?? 0; set(client, room, sid, p, { 'interact.dir': d, 'interact.state': String(d) }); }
      else if (it.role === 'rune') { const v = start[i] ?? 0; set(client, room, sid, p, { 'interact.val': v, 'interact.state': String(v), 'interact.lit': false }); }
      else if (it.role === 'mirror') { const d = start[i] ?? 0; set(client, room, sid, p, { 'interact.dir': d, 'interact.state': String(d) }); }
      else if (it.role === 'weight' && it.state === 'scale' && Array.isArray(it.home)) set(client, room, sid, p, { position: it.home, 'interact.state': 'shelf', 'interact.slot': null });
      else if (it.role === 'scale') set(client, room, sid, p, { 'interact.load': 0, 'interact.state': '0' });
      else if (it.role === 'panel') set(client, room, sid, p, { 'interact.cut': [], 'interact.state': 'armed' });
      else if (it.role === 'decoy' && it.state !== 'off') set(client, room, sid, p, { 'interact.state': 'off' });
    }
    if (P.kind === 'mirrors') beamUpdate(client, room, sid, c);
    if (P.kind === 'traps') for (const z of P.zones || []) { const t = sc.entities[z]; if (t?.kind === 'zone' && t.trap && !t.trap.armed) set(client, room, sid, t, { 'trap.armed': true }); }
    if (P.kind === 'keys') resetKeys(client, room, sid, sc, c);
    set(client, room, sid, c, { 'puzzle.solved': false, 'puzzle.progress': 0, 'puzzle.undo': [], 'puzzle.solvedBy': null, 'puzzle.timerEnd': null });
    if (!o.quiet) postSystem(room, `🧩 **${title(c)}** — o mecanismo volta ao começo.`, client?.user?.id || null);
    fx(room, sid, 'reset', (sc.entities[P.plaque] || c).position, title(c));
    // cascata: condições (E/OU) que dependiam deste enigma deixam de valer
    checkGates(client, room, sid);
  }
  handlers['puzzle.reset'] = (client, room, msg) => {
    const { sc, c } = ctrlFor(client, room, msg);
    resetCtrl(client, room, msg.sceneId, sc, c);
    return { ok: true };
  };
  /** Portas trancadas de novo; chaves tiradas de quem pegou e devolvidas aos lugares. */
  function resetKeys(client, room, sid, sc, c) {
    const P = c.puzzle;
    for (const d of P.doors || []) { const t = sc.entities[d]; if (t?.kind === 'door' && t.state !== 'locked') set(client, room, sid, t, { state: 'locked' }); }
    for (const k of P.keys || []) {
      const itemId = k.item?.id;
      const match = it => it && (it.id === itemId || (it.kind === 'key' && JSON.stringify(it.data?.doorIds || []) === JSON.stringify(k.doorIds || [])));
      let present = false;
      for (const e of Object.values(sc.entities)) {
        const items = e.inventory?.items;
        if (!Array.isArray(items) || !items.some(match)) continue;
        const home = e.primitive === 'key:drop' || e.id === k.crate;
        if (home && !present) { present = true; continue; }
        if (e.primitive === 'key:drop') { handlers['entity.delete'](client, room, { sceneId: sid, ids: [e.id] }); continue; }
        try { if (api.inventory?.remove) { for (let g = 0; g < 10 && api.inventory.remove(room, sid, e.id, match, 1); g++); } else set(client, room, sid, e, { inventory: { ...e.inventory, items: items.filter(x => !match(x)) } }); } catch (err) { console.warn('[enigmas] chave', err); }
      }
      if (present) continue;
      const crate = k.crate && sc.entities[k.crate];
      if (crate?.inventory) { set(client, room, sid, crate, { inventory: { ...crate.inventory, items: [...(crate.inventory.items || []), { ...k.item, id: newId('it') }] } }); continue; }
      handlers['entity.create'](client, room, { sceneId: sid, entities: [{ kind: 'prop', name: `🗝️ ${k.item?.name || 'Chave'}`, primitive: 'key:drop', params: { color: '#c9a24a' }, position: k.home, rotation: [0, Math.random() * 6.28, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, inventory: { slots: 4, items: [{ ...k.item, id: newId('it') }], dropped: true } }] });
    }
  }

  api.puzzles = { solve, resetCtrl, checkGates, runEffects, effectChanges, requiresMet, isCtrl, isPiece, ctrlsIn };

  // ---------------------------------------------------------------- permissões: jogador nunca muda peça nem controlador
  permissionHooks.push((client, room, e) => ((isPiece(e) || isCtrl(e)) && !isGM(client) ? false : undefined));
}
