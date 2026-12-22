// Pacote J — app.classes: estado da classe no token, recursos, ajustes do mestre e o lançamento de
// habilidades/magias (alvos → custo → animação sincronizada → rolagens → dano/cura/condições/efeitos).
import * as THREE from 'three';
import { CLASSES, STYLES, classById, styleById, abilityById, abilityKey, abilityByKey, resourcesFor, resourceInfo, abilitiesFor } from './catalog.js';
import { timing } from './recipes.js';
import { pickTargets, isTargeting } from './targeting.js';
import { keyMod, profBonus, classDC, attackBonus, defenseOf, rollSave, applyCond, diceTotal, actorOfToken } from './rules.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const DEFAULT_DUR = { missiles: null, beam: 0.85 };
let _seq = 1;
const uid = p => p + Date.now().toString(36).slice(-5) + (_seq++).toString(36) + Math.random().toString(36).slice(2, 5);

export function createService(app, S) {
  const st = app.store;
  const cfg = { global: {}, ab: {}, cls: {} };
  const listeners = new Set();
  const emit = () => { for (const fn of listeners) { try { fn(); } catch { } } };
  const now = () => (app.socket?.serverNow ? app.socket.serverNow() : Date.now());
  const sceneId = () => st.viewSceneId;
  // escrita direta (sem entrar no desfazer): recursos e efeitos mudam o tempo todo
  const write = (id, changes) => app.socket.request('entity.update', { sceneId: sceneId(), id, changes });

  // ------------------------------------------------------------------ ajustes do mestre
  async function loadCfg() {
    try { const c = await app.socket.request('classes.cfg.get', {}); Object.assign(cfg, { global: c?.global || {}, ab: c?.ab || {}, cls: c?.cls || {} }); emit(); } catch { }
  }
  app.socket.on?.('classes.cfg', m => { Object.assign(cfg, { global: m.cfg?.global || {}, ab: m.cfg?.ab || {}, cls: m.cfg?.cls || {} }); emit(); });
  const setCfg = (changes, reset = false) => app.socket.request('classes.cfg.set', { changes, reset });

  /** Parâmetros efetivos de uma habilidade (padrões ← classe ← habilidade ← geral). */
  function params(ab) {
    const def = classById(ab.classId);
    const a = cfg.ab[abilityKey(ab)] || {}, c = cfg.cls[def?.id] || {}, g = cfg.global || {};
    const fx = ab.fx || {};
    return {
      anim: fx.anim, shape: fx.shape || null,
      color: a.color || c.color || fx.color || def?.color || '#b46bff',
      color2: a.color2 || c.color2 || fx.color2 || null,
      size: (a.size ?? fx.size ?? 1) * (c.size ?? 1) * (g.size ?? 1),
      area: a.area ?? ab.area ?? 3,
      targets: Math.max(1, Math.round(a.targets ?? ab.n ?? 1)),
      count: Math.max(1, Math.round(a.count ?? fx.count ?? 1)),
      particles: (a.particles ?? 1) * (c.particles ?? 1) * (g.particles ?? 1),
      duration: a.duration ?? fx.dur ?? DEFAULT_DUR[fx.anim] ?? null,
      effDur: a.effDur ?? ab.eff?.dur ?? ab.zone?.dur ?? ab.summon?.dur ?? ab.mark?.dur ?? null,
      dc: a.dc || null,
      emoji: a.emoji || ab.summon?.emoji || ab.eff?.emoji || fx.emoji || null,
      thrown: !!fx.thrown,
    };
  }

  // ------------------------------------------------------------------ estado da classe no token
  function makeState(def, level, prev = null) {
    const max = resourcesFor(def, level);
    const resources = {};
    for (const [k, m] of Object.entries(max)) {
      const old = prev?.id === def.id ? prev.resources?.[k] : null;
      resources[k] = { value: old ? Math.min(m, old.value) : m, max: m };
    }
    return {
      id: def.id, style: def.style, level,
      features: abilitiesFor(def, level).map(a => a.id),
      resources,
      active: prev?.id === def.id ? (prev.active || {}) : {},
      zones: prev?.id === def.id ? (prev.zones || []) : [],
      summons: prev?.id === def.id ? (prev.summons || []) : [],
      marks: prev?.id === def.id ? (prev.marks || []) : [],
    };
  }

  async function applyClass(tokenId, classId, level = 1, { actorId = null, sheetField = false } = {}) {
    const def = classById(classId);
    if (!def) throw new Error('Classe desconhecida');
    level = Math.max(1, Math.min(20, Math.round(level || 1)));
    const tok = tokenId ? st.entity(tokenId) : null;
    if (tok) await write(tok.id, { class: makeState(def, level, tok.class) });
    const aid = actorId || tok?.actorId;
    const actor = aid ? st.actor(aid) : null;
    if (actor && !actor.stub && st.ownsActor(actor)) {
      const ch = { vttClass: { id: def.id, style: def.style, level } };
      if (sheetField && typeof actor.data?.classe === 'string') ch['data.classe'] = def.name;
      await st.updateActor(actor.id, ch).catch(() => { });
    }
    emit();
  }
  async function removeClass(tokenId) { const tok = st.entity(tokenId); if (tok) await write(tokenId, { class: null }); if (tok?.actorId && st.ownsActor(st.actor(tok.actorId))) await st.updateActor(tok.actorId, { vttClass: null }).catch(() => { }); emit(); }
  async function setLevel(tokenId, level) {
    const tok = st.entity(tokenId);
    const def = classById(tok?.class?.id);
    if (!def) return;
    await applyClass(tokenId, def.id, level);
  }
  async function rest(tokenId, kind = 'longo') {
    const tok = st.entity(tokenId);
    const def = classById(tok?.class?.id);
    if (!def) return;
    const ch = {};
    for (const [k, r] of Object.entries(tok.class.resources || {})) {
      const info = resourceInfo(def, k);
      if (kind === 'longo' || info.reset === 'curto') ch[`class.resources.${k}.value`] = r.max;
    }
    if (Object.keys(ch).length) await write(tokenId, ch);
    app.postChat({ type: 'system', text: `${kind === 'longo' ? '🌙' : '☕'} **${tok.name || 'Token'}** fez um descanso ${kind} e recuperou ${kind === 'longo' ? 'todos os recursos' : 'os recursos de descanso curto'} de ${def.name}.` }).catch(() => { });
  }
  async function adjustResource(tokenId, key, delta) {
    const r = st.entity(tokenId)?.class?.resources?.[key];
    if (!r) return;
    await write(tokenId, { [`class.resources.${key}.value`]: Math.max(0, Math.min(r.max, r.value + delta)) });
  }

  /** Custo efetivo (espaço de magia mais baixo disponível ≥ nível da magia). → { key, n, label } | null */
  function costOf(tok, ab) {
    const def = classById(tok.class.id);
    const res = tok.class.resources || {};
    if (ab.slot > 0) {
      for (let l = ab.slot; l <= 9; l++) if (res['s' + l]?.value > 0) return { key: 's' + l, n: 1, label: `espaço ${l}º` };
      // bruxo e classes sem tabela de espaços usam o recurso de pacto
      if (res.pacto) return res.pacto.value > 0 ? { key: 'pacto', n: 1, label: 'Espaço de Pacto' } : { key: 'pacto', n: 1, label: 'Espaço de Pacto', missing: true };
      return { key: 's' + ab.slot, n: 1, label: `espaço ${ab.slot}º`, missing: true };
    }
    if (ab.cost && ab.cost.n > 0) {
      const info = resourceInfo(def, ab.cost.r);
      const have = res[ab.cost.r]?.value ?? 0;
      return { key: ab.cost.r, n: ab.cost.n, label: `${ab.cost.n} ${info.label}`, missing: have < ab.cost.n };
    }
    return null;
  }
  function canUse(tok, ab) {
    if (!tok?.class) return { ok: false, why: 'Sem classe' };
    if ((ab.lvl || 1) > (tok.class.level || 1)) return { ok: false, why: `Requer nível ${ab.lvl}` };
    const c = costOf(tok, ab);
    if (c?.missing && !st.isGM) return { ok: false, why: `Sem ${c.label}` };
    if (ab.needs && !tok.class.active?.[ab.needs]) return { ok: false, why: 'Requer o efeito ativo' };
    return { ok: true, cost: c };
  }

  // ------------------------------------------------------------------ efeitos persistentes
  function effectRecord(ab, P, extra = {}) {
    const e = ab.eff || {};
    const dur = P.effDur;
    const c = st.state?.combat;
    return {
      look: e.look || ab.zone?.look || ab.summon?.look || ab.mark?.look || 'ki', label: e.label || ab.name, icon: e.icon || ab.icon,
      since: now(), until: dur ? now() + dur * 1000 : null, color: P.color, color2: P.color2 || undefined, size: P.size, area: P.area, count: P.count,
      particles: P.particles, emoji: P.emoji || undefined, rounds: e.rounds || undefined, round0: c?.active && e.rounds ? c.round : undefined, ...extra,
    };
  }
  async function setEffect(casterId, targetId, key, value, abKey = null) {
    if (targetId === casterId || st.ownsEntity(st.entity(targetId))) {
      const tok = st.entity(targetId);
      const changes = tok?.class ? { [`class.active.${key}`]: value } : (value ? { class: { active: { [key]: value } } } : null);
      if (changes) return write(targetId, changes);
      return;
    }
    return app.socket.request('classes.effect', { sceneId: sceneId(), casterId, targetId, key, value, ab: abKey || undefined }); // V8 (2.1a): o servidor confere o alcance da habilidade
  }
  /** Encerra um efeito ativo (devolve expressão e visibilidade). */
  async function endEffect(tokenId, key) {
    const tok = st.entity(tokenId);
    const rec = tok?.class?.active?.[key];
    const ch = { [`class.active.${key}`]: null };
    if (rec?.expr) ch.expression = rec.prevExpr ?? null;
    try {
      if (st.ownsEntity(tok)) await write(tokenId, ch);
      else await app.socket.request('classes.effect', { sceneId: sceneId(), casterId: rec?.by || tokenId, targetId: tokenId, key, value: null });
    } catch (err) { console.warn('[classes] encerrar', err); }
    if (rec?.conceal) app.playFx({ type: 'class.fx', anim: 'teleport', shape: 'glitch', caster: tokenId, from: tok.position, h: tok.size?.[1] || 1.7, P: { color: rec.color || '#7efff5' }, seed: 1 });
  }
  async function removeListItem(tokenId, list, id) {
    const tok = st.entity(tokenId);
    const arr = (tok?.class?.[list] || []).filter(x => x.id !== id);
    await write(tokenId, { [`class.${list}`]: arr });
  }

  // limpeza do que expirou: o mestre anfitrião (ou o dono, se não houver mestre online) grava
  const gmOnline = () => Object.values(st.state?.users || {}).some(u => u.role === 'gm' && u.online);
  async function sweep() {
    if (!st.state || !st.scene) return;
    const t = now();
    const c = st.state.combat;
    for (const e of Object.values(st.scene.entities || {})) {
      if (e.kind !== 'token' || !e.class) continue;
      const mine = st.isAutomationHost || (!gmOnline() && st.ownsEntityStrict?.(e));
      if (!mine) continue;
      for (const [k, rec] of Object.entries(e.class.active || {})) {
        if (!rec) continue;
        const byTime = rec.until && rec.until < t;
        const byRound = rec.rounds && rec.round0 != null && c?.active && c.round >= rec.round0 + rec.rounds;
        if (byTime || byRound) await endEffect(e.id, k);
      }
      for (const list of ['zones', 'summons', 'marks']) {
        const arr = e.class[list] || [];
        const keep = arr.filter(x => !x.until || x.until > t);
        if (keep.length !== arr.length) await write(e.id, { [`class.${list}`]: keep }).catch(() => { });
      }
    }
  }
  setInterval(() => { sweep().catch(() => { }); }, 2500);

  // ------------------------------------------------------------------ geometria dos alvos
  const tokenPos = id => { const v = app.scenes.view(id); return v ? v.displayPos.toArray() : st.entity(id)?.position; };
  const tokensIn = (fn) => Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token' && app.scenes.view(e.id) && fn(tokenPos(e.id), e));
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const isAlly = (e, caster) => {
    if (e.id === caster.id) return true;
    const side = x => (x.disposition === 'hostile' ? 'h' : (x.ownerIds?.length || st.actor(x.actorId)?.ownerIds?.length || x.disposition === 'player' || x.disposition === 'friendly') ? 'p' : x.disposition || 'n');
    return side(e) === side(caster);
  };

  // ------------------------------------------------------------------ LANÇAR
  async function cast(tokenId, abilityRef, opts = {}) {
    const tok = st.entity(tokenId);
    if (!tok?.class?.id) { app.toast('Este token não tem classe. Escolha uma em "🎭 Classe".', 'error'); return null; }
    const def = classById(tok.class.id);
    const ab = typeof abilityRef === 'object' ? abilityRef : (abilityById(abilityRef, def.id) || abilityByKey(abilityRef));
    if (!ab || ab.classId !== def.id) { app.toast('Habilidade não pertence a esta classe.', 'error'); return null; }
    if (!st.isGM && !app.perms?.canControl?.(tok) && !st.ownsEntity(tok)) { app.toast('Você não controla este token.', 'error'); return null; }
    const dead = app.deadGate?.(tok, { weapon: true }); // V5 (37): morto não usa poderes/armas
    if (dead) { app.toast(dead, 'error'); return null; }
    const gate = app.combatGate?.(tokenId);
    if (gate && !gate.ok) { app.toast(gate.reason, 'error'); return null; }
    const can = canUse(tok, ab);
    if (!can.ok) { app.toast(`${ab.icon} ${ab.name}: ${can.why}.`, 'error'); return null; }
    if (isTargeting() && !opts.sel) return null;
    const P = params(ab);
    const level = tok.class.level || 1;
    const casterPos = tokenPos(tokenId);
    const tgt = ab.tgt || 'one';

    // ---------------- escolha de alvos
    let picks = [], point = null, dir = null;
    const perShot = !!ab.perShot;
    const maxDistinct = P.targets;
    const maxPicks = perShot ? Math.max(P.count, 1) : maxDistinct;
    if (tgt === 'one' || tgt === 'ally' || tgt === 'multi') {
      if (opts.targets?.length) picks = opts.targets.slice(0, maxPicks);
      else {
        const marked = (app.settings.classUseMarked !== false) ? (app.interaction.myTargets?.() || []).filter(id => id !== tokenId || tgt === 'ally') : [];
        const okMarked = marked.filter(id => flat(tokenPos(id), casterPos) <= (ab.range || 1.5) + 0.75).slice(0, maxDistinct); // V8 (2.1a): o mestre também respeita o alcance
        if (okMarked.length) picks = okMarked;
        else {
          const sel = await pickTargets(app, S, { casterId: tokenId, mode: 'tokens', maxPicks, maxDistinct, range: ab.range || 1.5, allowSelf: tgt === 'ally', title: `${ab.icon} ${ab.name} — escolha ${maxDistinct > 1 ? `até ${maxDistinct} alvos` : 'o alvo'}${perShot && maxPicks > 1 ? ` (${maxPicks} projéteis)` : ''}`, color: P.color });
          if (!sel) return null;
          picks = sel.picks;
        }
      }
      if (!picks.length) return null;
    } else if (tgt === 'point' || tgt === 'tp') {
      if (opts.point) point = opts.point;
      else {
        const sel = await pickTargets(app, S, { casterId: tokenId, mode: 'point', range: ab.range || 9, area: tgt === 'tp' ? 0.6 : P.area, title: `${ab.icon} ${ab.name} — escolha o ${tgt === 'tp' ? 'destino' : 'ponto'}`, color: P.color });
        if (!sel) return null;
        point = sel.point;
      }
    } else if (tgt === 'cone' || tgt === 'line') {
      if (opts.dir) dir = opts.dir;
      else if (opts.point) { const d = [opts.point[0] - casterPos[0], opts.point[2] - casterPos[2]]; const l = Math.hypot(...d) || 1; dir = [d[0] / l, d[1] / l]; }
      else {
        const sel = await pickTargets(app, S, { casterId: tokenId, mode: 'dir', shape: tgt === 'cone' ? 'cone' : 'line', area: P.area, title: `${ab.icon} ${ab.name} — escolha a direção`, color: P.color });
        if (!sel) return null;
        dir = sel.dir;
      }
    }

    // ---------------- V8 (2.1a): distância ANTES de custo e dados (vale também para opts.targets / opts.point e para o mestre)
    // Mesmos padrões do seletor (alvo: ab.range || 1,5 m; ponto: ab.range || 9 m) e a mesma folga de 0,75 m.
    let farMsg = null;
    if (tgt === 'one' || tgt === 'ally' || tgt === 'multi') {
      for (const id of picks) { if (id !== tokenId) farMsg ||= app.rangeGate(tokenId, id, ab.range || 1.5, { slack: 0.75 }) || app.losGate?.(tokenId, id, { ranged: (ab.range || 1.5) > 2.4 }); } // V9 (2.1g)
    } else if ((tgt === 'point' || tgt === 'tp') && point) farMsg = app.rangeGate(tokenId, point, ab.range || 9, { slack: 0.75 });
    if (farMsg) { app.toast(farMsg, 'error'); return null; }
    // V8 (2.1b): a habilidade gasta a ação (ou a ação bônus) do turno em combate tático; Reação e Livre não gastam
    const actKind = /b[oô]nus/i.test(ab.act || '') ? 'bonus' : /rea[cç][aã]o|livre/i.test(ab.act || '') ? null : 'action';
    if (actKind) {
      const spent = await app.combatSpend(tokenId, actKind);
      if (!spent.ok) { app.toast(spent.reason, 'error'); return null; }
    }

    // ---------------- alvos efetivos (únicos) e distribuição dos projéteis
    let targets = [...new Set(picks)];
    if (tgt === 'point' && !ab.zone?.at && (ab.dmg || ab.save || ab.cond || ab.heal)) {
      targets = tokensIn(p => flat(p, point) <= P.area).map(e => e.id).filter(id => id !== tokenId || ab.heal);
      if (ab.healArea) targets = targets.filter(id => isAlly(st.entity(id), tok) || id === tokenId);
    } else if (tgt === 'self-area') {
      targets = tokensIn((p, e) => e.id !== tokenId && flat(p, casterPos) <= P.area).map(e => e.id);
      // em volta de si: bênçãos/curas pegam só aliados (e o próprio); ataques (rugido, giro, PEM…) só quem não é aliado
      if (ab.allies) targets = [tokenId, ...targets.filter(id => isAlly(st.entity(id), tok))];
      else targets = targets.filter(id => !isAlly(st.entity(id), tok));
    } else if (tgt === 'cone' || tgt === 'line') {
      const half = Math.atan(0.5);
      targets = tokensIn((p, e) => {
        if (e.id === tokenId) return false;
        const dx = p[0] - casterPos[0], dz = p[2] - casterPos[2], along = dx * dir[0] + dz * dir[1];
        if (along <= 0 || along > P.area + 0.4) return false;
        const across = Math.abs(dx * -dir[1] + dz * dir[0]);
        return tgt === 'cone' ? Math.atan2(across, along) <= half + 0.08 : across <= 0.75 + 0.35;
      }).map(e => e.id);
    } else if (tgt === 'self') targets = ab.heal || ab.eff ? [tokenId] : [];
    if (ab.fx?.anim === 'scan') targets = tokensIn((p, e) => e.id !== tokenId && flat(p, casterPos) <= P.area).map(e => e.id);
    if (ab.fx?.anim === 'chain') targets = targets.slice(0, Math.max(P.targets, 1));
    const assign = [];
    const shots = ['missiles', 'bolt', 'beam', 'gunfire'].includes(P.anim) ? Math.max(1, P.count) : 0;
    for (let i = 0; i < shots; i++) assign.push(i < picks.length ? targets.indexOf(picks[i]) : (targets.length ? i % targets.length : -1));
    const shotsOn = targets.map((id, i) => assign.filter(k => k === i).length);

    // ---------------- custo
    const cost = can.cost;
    if (cost && !cost.missing) {
      const cur = st.entity(tokenId)?.class?.resources?.[cost.key];
      if (cur) await write(tokenId, { [`class.resources.${cost.key}.value`]: Math.max(0, cur.value - cost.n) }).catch(() => { });
    }

    // ---------------- extras: destino de teleporte/investida, detonação, torreta
    let dest = null, points = null, fromSummon = null;
    if (tgt === 'tp' && point) dest = point;
    if (ab.dash && targets[0]) {
      const tp = tokenPos(targets[0]);
      const dx = tp[0] - casterPos[0], dz = tp[2] - casterPos[2], d = Math.hypot(dx, dz);
      if (d > 1.2) dest = [tp[0] - dx / d * 0.9, tp[1], tp[2] - dz / d * 0.9];
    }
    if (ab.detonate) points = (tok.class.zones || []).filter(z => z.look === 'c4' || z.look === 'mine').map(z => z.pos);
    if (ab.fromSummon) {
      const ps = app.classes?.persist?.summonsOf?.(tokenId) || [];
      if (!ps.length) { app.toast('Nenhuma torreta em campo.', 'error'); return null; }
      fromSummon = ps[0].clone().setY(ps[0].y + 1.0).toArray();
    }
    if (ab.detonate && points?.length) {
      targets = tokensIn(p => points.some(q => flat(p, q) <= P.area)).map(e => e.id);
    }
    let summonPts = null;
    if (ab.summon) {
      const n = Math.max(1, Math.round(cfg.ab[abilityKey(ab)]?.count ?? ab.summon.n ?? 1));
      const base = ab.summon.around ? casterPos : (point || casterPos);
      summonPts = Array.from({ length: n }, (_, i) => {
        if (n === 1 && !ab.summon.around) return base.slice();
        const a = i / n * Math.PI * 2 + 0.4, r = ab.summon.around ? 1.4 : 1.1;
        return [base[0] + Math.cos(a) * r, base[1], base[2] + Math.sin(a) * r];
      });
    }

    // ---------------- animação sincronizada
    const h = tok.size?.[1] || 1.7;
    const aimAt = targets[0] && targets[0] !== tokenId ? tokenPos(targets[0]) : point || (dir ? [casterPos[0] + dir[0], casterPos[1], casterPos[2] + dir[1]] : null);
    const fx = {
      type: 'class.fx', anim: P.anim, shape: P.shape, ab: abilityKey(ab), caster: tokenId, from: casterPos, h, dt: ab.dt || null,
      targets: targets.map(id => ({ id, pos: tokenPos(id), h: st.entity(id)?.size?.[1] || 1.7 })), assign, point, dir, dest, points: points || summonPts,
      fromSummon, seed: (Math.random() * 1e9) | 0,
      P: { color: P.color, color2: P.color2, size: P.size, area: P.area, count: P.count, particles: P.particles, duration: P.duration, emoji: P.emoji, thrown: P.thrown },
    };
    if (fx.anim) app.playFx(fx);
    const T0 = performance.now();
    const tm = timing(fx);
    const waitUntil = async s => { const ms = s * 1000 - (performance.now() - T0); if (ms > 0) await sleep(ms); };
    // virar para o alvo + animação do corpo (uma escrita só)
    const look = {};
    if (aimAt && (aimAt[0] !== casterPos[0] || aimAt[2] !== casterPos[2])) look.facing = Math.atan2(aimAt[2] - casterPos[2], aimAt[0] - casterPos[0]);
    if (ab.castAnim) look.anim = { name: ab.castAnim, t: Date.now() };
    if (Object.keys(look).length) write(tokenId, look).catch(() => { });

    // ---------------- movimento (teleporte / investida)
    if (dest && (tgt === 'tp' || ab.dash)) {
      (async () => {
        await waitUntil(tgt === 'tp' ? (P.shape === 'grapple' || ab.fx?.shape === 'grapple' ? 0.75 : 0.33) : 0.12);
        await write(tokenId, { position: dest }).catch(err => app.toast(err.message, 'error'));
      })();
    }

    // ---------------- regras
    const dc = P.dc || classDC(app, tokenId, def, level);
    const vars = { nivel: level, mod: keyMod(app, tokenId, def.key, level), prof: profBonus(level), furia: tok.class.active?.rage ? 1 : 0, cd: dc };
    const lines = [];
    const actorId = tok.actorId && st.actor(tok.actorId) && !st.actor(tok.actorId).stub ? tok.actorId : null;
    const name = id => st.entity(id)?.name || 'alvo';
    const results = targets.map(() => ({ hit: true, crit: false, save: null }));
    let checkFail = false;

    if (ab.check) {
      const r = await app.rules?.check?.(tokenId, ab.check.key, { dc: ab.check.dc, label: ab.name, force: true });
      if (r && !r.skipped) { lines.push(`🎲 Teste: ${r.total} vs CD ${r.dc ?? ab.check.dc} — ${r.ok ? '✅ sucesso' : '❌ falha'}`); checkFail = !r.ok; }
    }
    // ataques
    if (ab.atk && !ab.autoHit && targets.length && (cfg.global.rollAttacks !== false)) {
      const bonus = attackBonus(app, tokenId, def, level, ab.atk);
      for (let i = 0; i < targets.length; i++) {
        if (targets[i] === tokenId) continue;
        const r = await app.rollFormula(`1d20 + ${bonus}`, { actorId, tokenId, flavor: `${ab.icon} ${ab.name} — ataque em ${name(targets[i])}`, silent: targets.length > 2 });
        const nat = r.terms?.[0]?.results?.find(x => x.kept !== false)?.value ?? null;
        const defv = defenseOf(app, targets[i]);
        const hit = nat === 20 || (nat !== 1 && (defv === null || r.total >= defv));
        results[i].hit = hit; results[i].crit = nat === 20;
        lines.push(`${hit ? (nat === 20 ? '💥' : '🎯') : '💨'} **${name(targets[i])}**: ${r.total}${defv !== null ? ` vs Defesa ${defv}` : ''} — ${nat === 20 ? 'CRÍTICO' : hit ? 'acertou' : nat === 1 ? 'falha crítica' : 'errou'}`);
      }
    }
    // resistências
    if (ab.save && targets.length) {
      for (let i = 0; i < targets.length; i++) {
        if (!results[i].hit) continue;
        if (ab.allies && isAlly(st.entity(targets[i]), tok)) { results[i].save = { ok: false, ally: true }; continue; }
        const s = await rollSave(app, targets[i], ab.save, dc);
        results[i].save = s;
        lines.push(`🛡 **${name(targets[i])}** — ${s.label}: ${s.total}${s.target ? '' : ` vs CD ${dc}`} → ${s.ok ? (ab.half ? 'metade' : 'resistiu') : 'falhou'}`);
      }
    }
    // dano
    let dmgRoll = null, critRoll = null;
    const dmgTargets = targets.filter((id, i) => id !== tokenId && results[i].hit && !(results[i].save?.ok && !ab.half && ab.dmg));
    if (ab.dmg && !checkFail && (dmgTargets.length || !targets.length)) {
      dmgRoll = await app.rollFormula(ab.dmg, { actorId, tokenId, vars, flavor: `${ab.icon} ${ab.name} — dano${perShot && shots > 1 ? ' (por projétil)' : ''}` }).catch(err => { app.toast(err.message, 'error'); return null; });
      if (dmgRoll && results.some(r => r.crit)) { const r2 = await app.rollFormula(ab.dmg, { actorId, vars, silent: true }).catch(() => null); critRoll = r2 ? diceTotal(r2) : 0; }
    }
    let healRoll = null;
    if (ab.heal && !checkFail) healRoll = await app.rollFormula(ab.heal, { actorId, tokenId, vars, flavor: `${ab.icon} ${ab.name} — cura` }).catch(err => { app.toast(err.message, 'error'); return null; });

    // ---------------- aplica no instante do impacto
    const autoApply = cfg.global.autoApply !== false;
    let drained = 0;
    const casterTok = st.entity(tokenId);
    const tasks = targets.map(async (id, i) => {
      await waitUntil(tm.per[i] ?? tm.main);
      const r = results[i];
      if (dmgRoll && id !== tokenId && r.hit) {
        let amount = dmgRoll.total * (perShot ? Math.max(1, shotsOn[i] || 0) : 1) + (r.crit ? (critRoll || 0) : 0);
        if (r.save?.ok) amount = ab.half ? Math.floor(amount / 2) : 0;
        if (amount > 0) {
          drained += amount;
          lines.push(`⚔️ **${name(id)}** sofre ${amount}${ab.dt ? ` (${ab.dt})` : ''}${perShot && shotsOn[i] > 1 ? ` — ${shotsOn[i]}×` : ''}`);
          if (autoApply) await dealDamage(casterTok, id, amount, ab).catch(err => app.toast(err.message, 'error'));
        }
      }
      if (healRoll && (ab.tgt !== 'one' || id === targets[0]) && (!ab.allies || isAlly(st.entity(id), tok) || id === tokenId)) {
        if (!ab.drain && (ab.heal && (ab.tgt === 'ally' || ab.tgt === 'self' || ab.healArea || ab.allies))) {
          lines.push(`💚 **${name(id)}** recupera ${healRoll.total}`);
          if (autoApply) await app.applyDamage(id, -healRoll.total).catch(err => app.toast(err.message, 'error'));
          if (ab.revive && st.entity(id)?.pose === 'dead') await app.actions?.revive?.(id)?.catch?.(() => { });
        }
      }
      if (ab.cond && !checkFail && r.hit && !(r.save?.ok) && !r.save?.ally && id !== tokenId) await applyCond(app, id, ab.cond, tokenId, abilityKey(ab)).catch(() => { });
      if (ab.pull && r.hit && id !== tokenId && (st.isGM || st.ownsEntity(st.entity(id)))) {
        const tp = tokenPos(id), dx = tp[0] - casterPos[0], dz = tp[2] - casterPos[2], d = Math.hypot(dx, dz);
        if (d > 1.6) write(id, { position: [casterPos[0] + dx / d * 1.2, tp[1], casterPos[2] + dz / d * 1.2] }).catch(() => { });
      }
      // efeito persistente em quem foi atingido/escolhido (bênção, escudo, inspiração)
      if (ab.eff && (ab.eff.on === 'target' || ab.eff.on === 'area') && (!ab.allies || isAlly(st.entity(id), tok))) {
        await setEffect(tokenId, id, ab.eff.key, effectRecord(ab, P, { by: tokenId }), abilityKey(ab)).catch(err => app.toast(err.message, 'error'));
      }
    });
    await Promise.all(tasks);
    if (ab.drain && drained > 0) {
      const back = Math.floor(drained * ab.drain);
      lines.push(`🩸 **${tok.name}** absorve ${back}`);
      if (autoApply) await app.applyDamage(tokenId, -back).catch(() => { });
    }
    // cura em si mesmo (habilidades "self")
    if (healRoll && ab.tgt === 'self' && !targets.length) { lines.push(`💚 **${tok.name}** recupera ${healRoll.total}`); if (autoApply) await app.applyDamage(tokenId, -healRoll.total).catch(() => { }); }

    // ---------------- estado persistente no lançador
    const ch = {};
    const cur = st.entity(tokenId)?.class || {};
    if (ab.eff && (!ab.eff.on || ab.eff.on === 'self') && !checkFail) {
      await waitUntil(tm.main);
      const rec = effectRecord(ab, P, { by: tokenId });
      if (ab.eff.expr) {
        const ok = ab.eff.expr === 'rage' ? (app.characters?.expressionParams?.('rage') ? 'rage' : 'angry') : ab.eff.expr;
        rec.expr = ok; rec.prevExpr = st.entity(tokenId)?.expression ?? null;
        ch.expression = ok;
      }
      if (ab.eff.conceal) rec.conceal = true; // o servidor esconde o token dos outros jogadores (visibilityHooks)
      ch[`class.active.${ab.eff.key}`] = rec;
    }
    if (ab.zone && !checkFail) {
      const at = ab.zone.at === 'self' ? casterPos : point;
      if (at) ch['class.zones'] = [...(cur.zones || []).filter(z => !z.until || z.until > now()), { id: uid('z'), ...effectRecord(ab, P), look: ab.zone.look, pos: at, r: ab.zone.look === 'c4' || ab.zone.look === 'mine' ? P.area : P.area }].slice(-24);
    }
    if (ab.summon && summonPts) ch['class.summons'] = [...(cur.summons || []).filter(z => !z.until || z.until > now()), ...summonPts.map(p => ({ id: uid('s'), ...effectRecord(ab, P), look: ab.summon.look, emoji: P.emoji || ab.summon.emoji, pos: p, fly: !!ab.summon.fly, size: (tok.size?.[1] || 1.7) * 0.7 * P.size }))].slice(-16);
    if (ab.mark && targets.length) ch['class.marks'] = [...(cur.marks || []).filter(z => !z.until || z.until > now()), ...targets.filter(id => id !== tokenId).map(id => ({ id: uid('m'), ...effectRecord(ab, P), look: ab.mark.look, targetId: id, label: ab.mark.label }))].slice(-16);
    if (ab.detonate) ch['class.zones'] = (cur.zones || []).filter(z => z.look !== 'c4' && z.look !== 'mine');
    if (ab.reload) { const r = cur.resources?.[ab.reload]; if (r) ch[`class.resources.${ab.reload}.value`] = r.max; }
    if (Object.keys(ch).length) await write(tokenId, ch).catch(err => app.toast(err.message, 'error'));
    if (ab.mark) lines.push(`🎯 Marca: ${ab.mark.label}`);
    if (ab.eff?.label && (!ab.eff.on || ab.eff.on === 'self') && !checkFail) lines.push(`✨ ${ab.eff.label}${P.effDur ? ` (${Math.round(P.effDur)} s)` : ''}`);
    if (ab.summon) lines.push(`🔮 ${summonPts?.length || 1}× ${ab.summon.label}`);

    // ---------------- cartão no chat
    const sp = app.speakerFor(actorId, tokenId);
    const desc = [ab.desc, lines.length ? '\n' + lines.join('\n') : ''].join('');
    app.postChat({ type: 'card', speaker: sp, card: { title: ab.name, icon: ab.icon, cost: cost ? cost.label : '', subtitle: `${def.icon} ${def.name} nv ${level} · ${ab.act || 'Ação'}${ab.range ? ` · ${ab.range} m` : ''}`, description: desc, color: P.color } }).catch(() => { });
    emit();
    return { fx, targets, lines };
  }

  async function dealDamage(attacker, targetId, amount, ab) {
    try {
      const am = await import('../engine/actionMode.js');
      if (typeof am.applyHit === 'function') {
        const v = app.scenes.view(targetId);
        await am.applyHit(app, attacker, { id: 'class-' + ab.id, name: ab.name, damageType: ab.dt || 'forca', kind: ab.atk === 'arma' ? 'melee' : 'magic' }, { kind: 'token', id: targetId, point: v ? v.displayPos.clone().setY(v.displayPos.y + 1.1) : null }, { amount });
        return;
      }
    } catch (err) { console.warn('[classes] applyHit', err); }
    await app.applyDamage(targetId, amount);
  }

  // ------------------------------------------------------------------ token herda a classe da ficha
  const pending = new Set();
  function inherit(e) {
    if (!e || e.kind !== 'token' || e.class || !e.actorId || pending.has(e.id)) return;
    const a = st.actor(e.actorId);
    const vc = a?.vttClass;
    if (!vc?.id || !classById(vc.id)) return;
    const owner = st.ownsEntityStrict?.(e) || (st.isAutomationHost && !(a.ownerIds || []).some(id => st.state.users[id]?.online));
    if (!owner) return;
    pending.add(e.id);
    setTimeout(() => { applyClass(e.id, vc.id, vc.level || 1).catch(() => { }).finally(() => pending.delete(e.id)); }, 300);
  }

  return {
    STYLES, CLASSES, classById, styleById, abilityById, abilityByKey, abilityKey, resourcesFor, resourceInfo, abilitiesFor,
    cfg, loadCfg, setCfg, params, onChange: fn => { listeners.add(fn); return () => listeners.delete(fn); }, emit,
    applyClass, removeClass, setLevel, rest, adjustResource, costOf, canUse, cast, endEffect, removeListItem, sweep, inherit,
    classOf: id => st.entity(id)?.class || null,
    /** Toca a animação de uma habilidade só neste cliente (pré-visualização do mestre). */
    preview(abKey, { at, targets } = {}) {
      const ab = abilityByKey(abKey);
      if (!ab) return;
      const P = params(ab);
      const c = at || app.cameras.target.toArray();
      const tg = targets || [{ id: null, pos: [c[0] + 4, c[1], c[2] + 1], h: 1.7 }, { id: null, pos: [c[0] + 3, c[1], c[2] - 2], h: 1.7 }].slice(0, Math.max(1, P.targets));
      const fx = { type: 'class.fx', anim: P.anim, shape: P.shape, ab: abKey, caster: null, from: c, h: 1.7, targets: tg, assign: Array.from({ length: Math.max(1, P.count) }, (_, i) => i % tg.length), point: [c[0] + 4, c[1], c[2]], dir: [1, 0], dest: ab.tgt === 'tp' || ab.dash ? [c[0] + 3, c[1], c[2]] : null, points: [[c[0] + 3, c[1], c[2] + 1], [c[0] + 4, c[1], c[2] - 1]], seed: 7, P: { ...P } };
      app.classes?.fxLocal?.(fx);
    },
  };
}
