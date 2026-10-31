// V5 (pacote N) — necessidades e condições (servidor): fome, sede, cansaço e estômago (itens 25 e 87) numa base
// genérica de barras (public/js/needs/registry.js — outros pacotes registram novas com registerNeed) e os ESTADOS com
// animação que só o mestre aplica (item 112: resfriado, com frio, com calor, sangrando, mancando…).
//
// Simulação aqui (1×/s): o relógio é o tempo de JOGO = dia do calendário × 24 + hora da cena ativa. Quando o relógio
// anda (hora correndo, mestre adiantando a hora, virada da meia-noite), cada token rastreado anda as taxas por hora.
// Mudar a data no calendário (◀ dia ▶, definir data) não conta como tempo passado; voltar a hora também não.
//   token.needs  = { hunger, thirst, fatigue, stomach, … } 0..100   — só o servidor e o mestre escrevem
//   token.states = { [id]: { s, hot?, cold?, t } }                  — só o mestre (needs.state)
//   token.rest   = { k: 'short'|'long', h0, done? }                 — descanso em andamento (pela pose: dormir/sentar/deitar)
//   token.needsOn / token.needsOff                                  — o mestre liga/desliga a simulação deste token
//
// Mensagens:
//   needs.cfg   { changes }                                  mestre: configuração da mesa (settings.needs)
//   needs.set   { sceneId, tokenIds, values?, add?, on? }    mestre: valores (ex.: cansaço imediato), liga/desliga por token
//   needs.state { sceneId, tokenIds, id, s|null, hot?, cold?, clear? }   mestre: aplica/ajusta/remove estado
//   needs.rest  { sceneId, tokenId, kind: 'long'|'short'|'stop', now? }  dono: dormir/descansar/acordar · mestre: now = já
//   needs.advance { hours }                                  mestre: passa o tempo (adianta a hora da cena ativa)
//   servidor → { t:'needs.warn', tokenId, need, label, text } (dono e mestre) · fx 'needs.bubble' (todos)
// Comer e beber (itens, ficha, mão, água, árvore, prato do mapa) passam por api.needs.consume: estômago cheio recusa.
import { needList, needDef, needsCfg, needOn, needValue, tracked, activeThresholds, levelOf, CFG_DEFAULT } from '../../public/js/needs/registry.js';
import { stateDef, allStates, cleanStateDef, STATE_DEFS } from '../../public/js/needs/states.js';
import { itemNutrition, propNutrition, heldNutrition, sheetItemNutrition, scaleNutrition, defaultNutrition, nutritionText } from '../../public/js/needs/nutrition.js';
import { restPlan } from '../../public/js/needs/rest.js';
import { classById, resourceInfo } from '../../public/js/classes/catalog.js';
import { allLiveRooms, BUILTIN_SYSTEMS } from '../rooms.js';

const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };
const r1 = n => Math.round(n * 10) / 10;
const r2 = n => Math.round(n * 100) / 100;
const clampN = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const RESTING = new Set(['sit', 'sit_floor', 'lie']);
const GUARDED_KEYS = ['needs', 'states', 'rest', 'needsOn', 'needsOff'];
const TOL = 4; // folga do estômago (um gole a mais passa)

export function register(api) {
  const { handlers, broadcast, send, isGM, ownsEntity, applyEntityChanges, sendActorChange, scheduleSave, clone, newId, messageGuards } = api;

  // ---------------------------------------------------------------- utilidades
  const sysOf = (room, a) => room.state.systems?.[a?.systemId] || BUILTIN_SYSTEMS[a?.systemId] || room.state.systems?.[room.state.settings?.defaultSystem] || BUILTIN_SYSTEMS[room.state.settings?.defaultSystem] || null;
  const cfgOf = room => needsCfg(room.state.settings);
  const sceneIdOf = (room, e) => Object.keys(room.state.scenes).find(k => room.state.scenes[k].entities?.[e.id] === e) || room.state.activeSceneId;
  const isDead = (room, t) => (api.isDeadTok ? api.isDeadTok(room, t) : api.isDeadToken(room, t));
  function playerOwners(room, t) {
    const ids = [...(t.ownerIds || []), ...(room.state.actors[t.actorId]?.ownerIds || [])];
    return [...new Set(ids)].filter(u => room.state.users[u]?.role === 'player');
  }
  const hasPlayer = (room, t) => playerOwners(room, t).length > 0;
  function emote(room, tok, text) {
    const out = { id: newId('m'), ts: Date.now(), userId: null, type: 'emote', text: String(text).slice(0, 500), speaker: { name: tok?.name || 'Alguém', tokenId: tok?.id, actorId: tok?.actorId || null }, rollMode: 'public' };
    room.state.chat.push(out);
    if (room.state.chat.length > 500) room.state.chat.splice(0, room.state.chat.length - 500);
    broadcast(room, { t: 'chat.message', message: out });
  }
  const fx = (room, sceneId, data) => broadcast(room, { t: 'fx', sceneId, fx: data, by: null });
  /** Aviso só para os donos do token e o mestre. */
  function warn(room, tok, payload) {
    const owners = new Set(playerOwners(room, tok));
    for (const c of room.clients || []) {
      if (!c.user || c.isStream) continue;
      if (isGM(c) || owners.has(c.user.id)) send(c, { t: 'needs.warn', tokenId: tok.id, name: tok.name || 'Token', ...payload });
    }
  }
  const sceneOf = (room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    return sc;
  };
  const tokensOf = (sc, msg) => [...new Set((Array.isArray(msg.tokenIds) ? msg.tokenIds : [msg.tokenId]).filter(x => typeof x === 'string'))].slice(0, 80).map(id => sc.entities[id]).filter(t => t?.kind === 'token');

  // ---------------------------------------------------------------- relógio de jogo
  /** Horas absolutas de jogo: dia do calendário × 24 + hora da cena ativa. */
  function clockOf(room) {
    const sid = room.state.activeSceneId;
    const tod = Number(room.state.scenes?.[sid]?.environment?.timeOfDay);
    if (!Number.isFinite(tod)) return null;
    const day = Number(api.calendar?.today?.(room)) || 0;
    return { h: day * 24 + tod, sceneId: sid };
  }
  const lastClock = new WeakMap(); // room → { h, sceneId }
  // mudar a data pelo calendário (◀ dia ▶, definir data) não é "tempo passado": desloca a base
  api.calendar?.onDay?.push((room, today, prev, reason) => {
    if (reason === 'midnight') return;
    const p = lastClock.get(room);
    if (p) p.h += (today - prev) * 24;
  });

  // ---------------------------------------------------------------- estado em memória
  const exact = new Map();   // tokenId → { valores exatos, _w: últimos gravados }
  const hpAcc = new Map();   // tokenId → PV a perder acumulados (fração)
  const condKey = new Map(); // tokenId → chave das condições aplicadas (evita regravar)
  const condCheck = new Map(); // tokenId → último instante em que conferiu os efeitos
  const stateAcc = new Map();  // "tokenId|estado" → { v: intensidade exata, w: gravada }

  function exactOf(tok) {
    let ex = exact.get(tok.id);
    if (!ex) { ex = { _w: {} }; exact.set(tok.id, ex); }
    for (const d of needList()) {
      const w = tok.needs?.[d.id];
      if (!(d.id in ex)) { ex[d.id] = needValue(tok, d.id); ex._w[d.id] = Number.isFinite(w) ? w : undefined; }
      else if (Number.isFinite(w) && w !== ex._w[d.id]) { ex[d.id] = w; ex._w[d.id] = w; } // alguém (mestre) mudou direto
    }
    return ex;
  }

  /** Muda valores (delta ou absoluto) e grava. Devolve { [id]: valor }. Avisos de limiar no caminho. */
  function setValues(room, sceneId, tok, { values = null, add = null, quiet = false, by = SYS } = {}) {
    const ex = exactOf(tok);
    const ch = {};
    const out = {};
    for (const d of needList()) {
      let v = ex[d.id];
      if (values && values[d.id] != null && Number.isFinite(Number(values[d.id]))) v = Number(values[d.id]);
      if (add && add[d.id] != null && Number.isFinite(Number(add[d.id]))) v += Number(add[d.id]);
      v = Math.min(d.max, Math.max(d.min, v));
      const before = Number.isFinite(tok.needs?.[d.id]) ? tok.needs[d.id] : needValue(tok, d.id);
      ex[d.id] = v;
      out[d.id] = r1(v);
      if (!tok.needs || !Number.isFinite(tok.needs[d.id]) || r1(v) !== tok.needs[d.id]) { ch[`needs.${d.id}`] = r1(v); ex._w[d.id] = r1(v); }
      if (!quiet) levelNotice(room, sceneId, tok, d, before, v);
    }
    if (Object.keys(ch).length) {
      if (!tok.needs || typeof tok.needs !== 'object') { const full = {}; for (const d of needList()) full[d.id] = r1(ex[d.id]); applyEntityChanges(by, room, sceneId, tok, { needs: full }); for (const d of needList()) ex._w[d.id] = full[d.id]; }
      else applyEntityChanges(by, room, sceneId, tok, ch);
    }
    return out;
  }

  /** Passou de um limiar para cima: avisa o dono (e balão para todos). */
  function levelNotice(room, sceneId, tok, d, before, after) {
    const cfg = cfgOf(room);
    if (!needOn(cfg, d.id)) return;
    const a = levelOf(d, before), b = levelOf(d, after);
    if (b <= a) return;
    const t = activeThresholds(d, after)[b - 1];
    if (!t) return;
    if (cfg.warn && t.warn) warn(room, tok, { need: d.id, label: t.label, icon: t.icon, text: `${tok.name || 'Token'} ${t.warn}.` });
    if (t.bubble || t.icon) fx(room, sceneId, { type: 'needs.bubble', id: tok.id, emoji: t.bubble || t.icon });
  }

  // ---------------------------------------------------------------- vida (PV)
  function changeHp(room, sceneId, tok, delta) {
    if (api.items?.changeHp) return api.items.changeHp(SYS, room, sceneId, tok, delta);
    const hp = tok.stats?.hp || { value: 10, max: 10 };
    const v = Math.max(-99, Math.min(hp.max ?? 9999, (hp.value ?? 10) + delta));
    applyEntityChanges(SYS, room, sceneId, tok, { 'stats.hp': { value: v, max: hp.max ?? 10 } });
    return v - (hp.value ?? 10);
  }

  // ---------------------------------------------------------------- condições do sistema nos limiares/estados
  function desiredConds(room, tok, cfg, sysId) {
    const out = new Map();
    if (!cfg.conds) return out;
    const want = (cond, label) => { const id = cond?.[sysId]; if (id && !out.has(id)) out.set(id, label); };
    // simulado ou com barras dadas pelo mestre (cansaço imediato num NPC): os limiares valem
    if (cfg.on && tok.needsOff !== true && (tok.needs || tracked(cfg, tok, hasPlayer(room, tok)))) {
      for (const d of needList()) {
        if (!needOn(cfg, d.id)) continue;
        for (const t of activeThresholds(d, needValue(tok, d.id))) if (t.cond) want(t.cond, t.label);
      }
    }
    for (const id of Object.keys(tok.states || {})) { const s = stateDef(cfg, id); if (s?.cond) want(s.cond, s.label); }
    return out;
  }
  function syncConds(room, sceneId, tok, cfg, force = false) {
    const a = tok.actorId ? room.state.actors[tok.actorId] : null;
    const sys = sysOf(room, a);
    const sysId = sys?.id || a?.systemId || room.state.settings?.defaultSystem || 'generic';
    const want = desiredConds(room, tok, cfg, sysId);
    const key = [...want.keys()].sort().join(',');
    const now = Date.now();
    if (!force && condKey.get(tok.id) === key && now - (condCheck.get(tok.id) || 0) < 10000) return;
    condKey.set(tok.id, key); condCheck.set(tok.id, now);
    const list = (a ? a.effects : tok.effects) || [];
    const mine = list.filter(f => f?.source === 'needs');
    const have = new Set(mine.map(f => f.conditionId));
    if (have.size === want.size && [...want.keys()].every(id => have.has(id))) return;
    const conds = sys?.conditions || [];
    const keep = list.filter(f => f?.source !== 'needs');
    for (const [id, why] of want) {
      if (keep.some(f => f.conditionId === id)) continue; // o mestre já aplicou à mão: não duplica
      const c = conds.find(x => x.id === id);
      if (!c) continue;
      keep.push({ id: newId('fx'), conditionId: id, label: c.label, icon: c.icon, rounds: null, source: 'needs', origin: why });
    }
    if (a) {
      const before = clone(a);
      a.effects = keep;
      scheduleSave(room);
      sendActorChange(room, before, a, { effects: keep });
    } else applyEntityChanges(SYS, room, sceneId, tok, { effects: keep });
  }

  // ---------------------------------------------------------------- descanso
  const restKindOf = tok => (tok.vehicleId || tok.mountId ? '' : tok.pose === 'sleep' ? 'long' : RESTING.has(tok.pose) ? 'short' : '');

  /** Aplica os benefícios do descanso (regras do sistema). instant = sem o tempo passar (mestre): o cansaço baixa aqui. */
  function applyRest(room, sceneId, tok, kind, { instant = false, by = SYS } = {}) {
    const cfg = cfgOf(room);
    const sc = room.state.scenes[sceneId];
    const notes = [];
    const comfy = !!(tok.furniture?.id && sc?.entities?.[tok.furniture.id]);
    const mult = clampN(cfg.rest?.mult, 0.1, 5, 1);
    const a = tok.actorId ? room.state.actors[tok.actorId] : null;
    if (a) {
      const plan = restPlan(a, sysOf(room, a), kind, { comfy, mult, shortH: cfg.shortH });
      if (Object.keys(plan.changes).length) {
        const before = clone(a);
        for (const [p, v] of Object.entries(plan.changes)) { const ks = p.split('.'); let o = a; for (const k of ks.slice(0, -1)) o = (o[k] ||= {}); o[ks[ks.length - 1]] = v; }
        scheduleSave(room);
        sendActorChange(room, before, a, plan.changes);
      }
      notes.push(...plan.notes);
    } else if (tok.stats?.hp) {
      const hp = tok.stats.hp;
      const max = Number(hp.max) || 10, cur = Number(hp.value) || 0;
      const next = kind === 'long' ? max : Math.min(max, cur + Math.ceil(max / 4));
      if (next > cur) { applyEntityChanges(by, room, sceneId, tok, { 'stats.hp': { value: next, max } }); notes.push(`+${next - cur} PV`); }
    }
    // recursos de classe do token (espaços, fúria, ki…)
    const cls = tok.class?.resources && classById(tok.class.id);
    if (cls) {
      const ch = {};
      for (const [k, r] of Object.entries(tok.class.resources)) {
        if (!r || typeof r !== 'object' || !(r.max > 0) || r.value >= r.max) continue;
        const info = resourceInfo(cls, k);
        if (kind === 'long' || info.reset === 'curto') ch[`class.resources.${k}.value`] = r.max;
      }
      if (Object.keys(ch).length) { applyEntityChanges(by, room, sceneId, tok, ch); notes.push(`recursos de ${cls.name} recuperados`); }
    }
    // estados que melhoram com descanso
    const sch = {};
    for (const [id, inst] of Object.entries(tok.states || {})) {
      const d = stateDef(cfg, id);
      const k = (d?.rest || 0) * (kind === 'long' ? 1 : 0.5);
      if (!k) continue;
      const s = r2((Number(inst?.s) || 1) - k);
      if (s <= 0.05) { sch[`states.${id}`] = null; notes.push(`${d.icon} ${d.label} passou`); }
      else sch[`states.${id}.s`] = s;
    }
    if (Object.keys(sch).length) applyEntityChanges(by, room, sceneId, tok, sch);
    if (instant && needOn(cfg, 'fatigue')) {
      const f = needValue(tok, 'fatigue');
      setValues(room, sceneId, tok, { values: { fatigue: kind === 'long' ? 0 : Math.max(0, f - 25) }, quiet: true, by });
    }
    emote(room, tok, `${kind === 'long' ? '🌙' : '☕'} completou um descanso ${kind === 'long' ? 'longo' : 'curto'}${notes.length ? ': ' + notes.join(' · ') : '.'}`);
    fx(room, sceneId, { type: 'needs.bubble', id: tok.id, emoji: kind === 'long' ? '🌙' : '☕' });
    return notes;
  }

  // ---------------------------------------------------------------- simulação
  function processToken(room, sceneId, sc, tok, cfg, dH, clk, track) {
    const dead = isDead(room, tok);
    const ch = {};
    // descanso (pela pose)
    if (track && !dead && clk) {
      const rk = restKindOf(tok);
      const cur = tok.rest && typeof tok.rest === 'object' ? tok.rest : null;
      if (rk !== (cur?.k || '')) {
        if (cur && !cur.done && clk.h - cur.h0 >= cfg.shortH) applyRest(room, sceneId, tok, 'short');
        ch.rest = rk ? { k: rk, h0: Math.round(clk.h * 1000) / 1000 } : null;
      } else if (cur) {
        const el = clk.h - cur.h0;
        if (cur.k === 'long' && el >= cfg.longH && cur.done !== 'long') { applyRest(room, sceneId, tok, 'long'); ch['rest.done'] = 'long'; }
        else if (cur.k === 'short' && el >= cfg.shortH && !cur.done) { applyRest(room, sceneId, tok, 'short'); ch['rest.done'] = 'short'; }
      }
    } else if (tok.rest && (!track || dead)) ch.rest = null;
    // necessidades
    if (track && !dead && dH > 0) {
      const ex = exactOf(tok);
      const resting = restKindOf(tok);
      const wch = {};
      let hp = 0;
      for (const d of needList()) {
        if (!needOn(cfg, d.id)) continue;
        const before = ex[d.id];
        let nv;
        if (typeof d.tick === 'function') { try { nv = d.tick({ value: before, hours: dH, tok, room, scene: sc, cfg, resting }); } catch (err) { console.warn('[necessidades] tick', d.id, err.message); } }
        if (!Number.isFinite(nv)) {
          const mul = resting === 'long' ? d.sleepMul : resting === 'short' ? d.restMul : 1;
          nv = before + d.rate * mul * cfg.speed * (cfg.needs[d.id]?.rate ?? 1) * dH;
        }
        const v = Math.min(d.max, Math.max(d.min, nv));
        ex[d.id] = v;
        const w = tok.needs?.[d.id];
        if (!Number.isFinite(w) || Math.abs(v - w) >= 0.5 || levelOf(d, v) !== levelOf(d, w) || ((v === d.min || v === d.max) && v !== w)) { wch[`needs.${d.id}`] = r1(v); ex._w[d.id] = r1(v); }
        levelNotice(room, sceneId, tok, d, Number.isFinite(w) ? w : before, v);
        for (const t of activeThresholds(d, v)) if (t.hpPerHour) hp += t.hpPerHour * dH;
      }
      if (Object.keys(wch).length) {
        if (!tok.needs || typeof tok.needs !== 'object') { const full = {}; for (const d of needList()) full[d.id] = r1(ex[d.id]); ch.needs = full; }
        else Object.assign(ch, wch);
      }
      if (hp > 0) hpAcc.set(tok.id, (hpAcc.get(tok.id) || 0) + hp);
    } else if (track && !dead && !tok.needs) {
      // token novo: já nasce com as barras (valores iniciais)
      const ex = exactOf(tok);
      const full = {};
      for (const d of needList()) { full[d.id] = r1(ex[d.id]); ex._w[d.id] = full[d.id]; }
      ch.needs = full;
    }
    // estados: passam com o tempo e alguns tiram PV
    if (!dead && dH > 0 && tok.states && typeof tok.states === 'object') {
      for (const [id, inst] of Object.entries(tok.states)) {
        const d = stateDef(cfg, id);
        if (!d) continue;
        const s0 = clampN(inst?.s, 0, 1, 1);
        if (d.hpPerHour) hpAcc.set(tok.id, (hpAcc.get(tok.id) || 0) + d.hpPerHour * dH * (0.5 + s0 * 0.5));
        if (d.decay > 0) {
          // valor exato em memória (o gravado só muda de 0,02 em 0,02)
          const key = tok.id + '|' + id;
          const m = stateAcc.get(key);
          const base = m && Math.abs(m.w - s0) < 1e-6 ? m.v : s0;
          const s = base - d.decay * dH;
          if (s <= 0.05) { ch[`states.${id}`] = null; stateAcc.delete(key); emote(room, tok, `${d.icon} melhorou: ${d.label.toLowerCase()} passou.`); }
          else if (Math.abs(r2(s) - s0) >= 0.02) { ch[`states.${id}.s`] = r2(s); stateAcc.set(key, { v: s, w: r2(s) }); }
          else stateAcc.set(key, { v: s, w: s0 });
        }
      }
    }
    // perda de PV (inanição, desidratação, sangramento)
    const acc = hpAcc.get(tok.id) || 0;
    if (acc >= 1 && !dead) {
      const n = Math.floor(acc);
      hpAcc.set(tok.id, acc - n);
      changeHp(room, sceneId, tok, -n);
      fx(room, sceneId, { type: 'needs.bubble', id: tok.id, emoji: '💔', text: '-' + n });
    }
    if (Object.keys(ch).length) applyEntityChanges(SYS, room, sceneId, tok, ch);
    if (cfg.conds) syncConds(room, sceneId, tok, cfg);
  }

  function tickRoom(room) {
    const cfg = cfgOf(room);
    const clk = clockOf(room);
    const prev = lastClock.get(room);
    let dH = 0;
    if (clk && prev && prev.sceneId === clk.sceneId) {
      dH = clk.h - prev.h;
      if (!(dH > 0)) dH = 0;
      if (dH > cfg.maxJump) dH = cfg.maxJump;
    }
    lastClock.set(room, clk ? { h: clk.h, sceneId: clk.sceneId } : null);
    for (const [sceneId, sc] of Object.entries(room.state.scenes || {})) {
      for (const tok of Object.values(sc.entities || {})) {
        if (tok.kind !== 'token') continue;
        const track = tracked(cfg, tok, hasPlayer(room, tok));
        // sem simulação, sem estados, sem descanso e sem condições nossas para tirar: nada a fazer
        if (!track && !tok.states && !tok.rest && !condKey.get(tok.id)) continue;
        try { processToken(room, sceneId, sc, tok, cfg, dH, clk, track); } catch (err) { console.warn('[necessidades]', err); }
      }
    }
  }
  const timer = setInterval(() => {
    for (const room of allLiveRooms()) {
      if (!room.clients?.size) continue;
      try { tickRoom(room); } catch (err) { console.warn('[necessidades] relógio', err); }
    }
  }, 1000);
  timer.unref?.();

  // ---------------------------------------------------------------- comer e beber (limite do estômago)
  /** Pode consumir? (estômago) → null ou mensagem de recusa. */
  function blockOf(room, tok, n) {
    const cfg = cfgOf(room);
    if (!tok || !n || !cfg.on || !needOn(cfg, 'stomach') || !tracked(cfg, tok, hasPlayer(room, tok))) return null;
    const st = needValue(tok, 'stomach');
    if (n.stomach > 0 && st + n.stomach > 100 + TOL) return st >= 97 ? '🫃 Estômago cheio — não cabe mais nada agora (espere digerir).' : `🫃 Não cabe tudo isso agora (estômago ${Math.round(st)}% — isto ocupa ${Math.round(n.stomach)}%).`;
    return null;
  }
  /** Aplica o que foi comido/bebido. Devolve o texto do efeito (ou ''). */
  function consume(room, sceneId, tok, n, { label = '', by = SYS } = {}) {
    if (!tok || !n) return '';
    const cfg = cfgOf(room);
    const parts = [];
    // simulado ou com barras dadas pelo mestre (cansaço imediato num NPC): os limiares valem
    if (cfg.on && tok.needsOff !== true && (tok.needs || tracked(cfg, tok, hasPlayer(room, tok)))) {
      const add = {};
      if (needOn(cfg, 'hunger') && n.hunger) add.hunger = -n.hunger;
      if (needOn(cfg, 'thirst') && n.thirst) add.thirst = -n.thirst;
      if (needOn(cfg, 'fatigue') && n.fatigue) add.fatigue = -n.fatigue;
      if (needOn(cfg, 'stomach') && n.stomach) add.stomach = n.stomach;
      if (Object.keys(add).length) setValues(room, sceneId, tok, { add, by });
    }
    // quente/gelado aliviam estados (resfriado, frio, calor…) — o mestre decide por estado (e por token)
    if (n.temp && tok.states && typeof tok.states === 'object') {
      const sch = {};
      for (const [id, inst] of Object.entries(tok.states)) {
        const d = stateDef(cfg, id);
        if (!d) continue;
        const own = n.temp === 'hot' ? inst?.hot : inst?.cold;
        const k = own != null ? Number(own) : n.temp === 'hot' ? (d.cureHot || 0) : (d.cureCold || 0);
        if (!(k > 0)) continue;
        const s = r2(clampN(inst?.s, 0, 1, 1) - k);
        if (s <= 0.05) { sch[`states.${id}`] = null; parts.push(`${d.icon} ${d.label.toLowerCase()} passou`); }
        else { sch[`states.${id}.s`] = s; parts.push(`${d.icon} ${d.label.toLowerCase()} melhorou (${Math.round(s * 100)}%)`); }
      }
      if (Object.keys(sch).length) applyEntityChanges(by, room, sceneId, tok, sch);
    }
    // V5 (pacote O): outros módulos reagem ao consumo (resistência térmica de quentes/gelados…)
    for (const fn of consumeHooks) {
      try { const t = fn(room, sceneId, tok, n, { by, label }); if (t) parts.push(t); } catch (err) { console.warn('[necessidades] consumo', err.message); }
    }
    return parts.join(' · ');
  }
  const consumeHooks = [];
  const refuse = (room, tok, n) => { const why = blockOf(room, tok, n); if (why) { fx(room, sceneIdOf(room, tok), { type: 'needs.bubble', id: tok.id, emoji: '🫃' }); throw new Error(why); } };

  // itens do inventário (inv.use → api.itemHooks)
  const hooks = (api.itemHooks ||= {});
  for (const kind of ['food', 'fruit', 'drink', 'potion', 'ingredient']) {
    const orig = hooks[kind];
    if (typeof orig !== 'function') continue;
    hooks[kind] = ctx => {
      const tok = ctx.token;
      const n = itemNutrition(ctx.item);
      if (tok && kind !== 'potion' && ctx.args?.action !== 'fill') refuse(ctx.room, tok, n); // poção (cura) não é barrada pelo estômago
      const r = orig(ctx);
      if (tok) { const txt = consume(ctx.room, ctx.sceneId, tok, n, { label: ctx.item?.name, by: ctx.client || SYS }); if (txt) emote(ctx.room, tok, txt); }
      return r;
    };
  }

  /** Envolve um handler (agora, ou quando o módulo dele registrar — os módulos carregam em ordem alfabética). */
  function wrapHandler(name, wrap) {
    if (typeof handlers[name] === 'function') { handlers[name] = wrap(handlers[name]); return; }
    let inner;
    Object.defineProperty(handlers, name, { configurable: true, enumerable: true, get: () => inner, set: fn => { inner = typeof fn === 'function' ? wrap(fn) : fn; } });
  }

  // itens da ficha (pacote B: actions.useItem)
  wrapHandler('actions.useItem', orig => (client, room, msg) => {
    const actor = room.state.actors[msg.actorId];
    const sc = room.state.scenes[msg.sceneId];
    const tok = actor && sc && (sc.entities[msg.tokenId]?.actorId === actor.id ? sc.entities[msg.tokenId] : Object.values(sc.entities).find(t => t.kind === 'token' && t.actorId === actor.id));
    let n = null;
    if (tok && typeof msg.path === 'string') {
      const arr = msg.path.split('.').reduce((o, k) => o?.[k], actor.data);
      const it = Array.isArray(arr) ? arr.find(x => x && x.id === msg.itemId) : null;
      if (it) n = sheetItemNutrition(it);
      if (n) refuse(room, tok, n);
    }
    const r = orig(client, room, msg);
    if (tok && n) { const txt = consume(room, msg.sceneId, tok, n, { by: client }); if (txt) emote(room, tok, txt); }
    return r;
  });
  // água do rio/lago (um gole)
  wrapHandler('actions.drinkWater', orig => (client, room, msg) => {
    const tok = room.state.scenes[msg.sceneId]?.entities[msg.tokenId];
    const n = defaultNutrition('water', 'água');
    n.thirst = 15; n.stomach = 6;
    if (tok) refuse(room, tok, n);
    const r = orig(client, room, msg);
    if (tok && r?.ok !== false) consume(room, msg.sceneId, tok, n, { by: client });
    return r;
  });
  // fruta direto do pé
  wrapHandler('nature.tree', orig => (client, room, msg) => {
    if (msg.action !== 'eat') return orig(client, room, msg);
    const tok = room.state.scenes[msg.sceneId]?.entities[msg.tokenId];
    const n = defaultNutrition('fruit', 'fruta');
    if (tok) refuse(room, tok, n);
    const r = orig(client, room, msg);
    if (tok) consume(room, msg.sceneId, tok, n, { by: client });
    return r;
  });
  // prato do mapa (porção) — usado quando o pacote de ações não pega o prato na mão
  wrapHandler('food.consume', orig => (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    const e = sc?.entities[msg.entityId];
    const tok = e && actingToken(client, room, sc, e.position);
    const n = e ? scaleNutrition(propNutrition(e), Math.max(1, Math.round(Number(msg.amount) || 1))) : null;
    if (tok && n) refuse(room, tok, n);
    const r = orig(client, room, msg);
    if (tok && n) { const txt = consume(room, msg.sceneId, tok, n, { by: client }); if (txt) emote(room, tok, txt); }
    return r;
  });
  /** Token do jogador mais perto de um ponto (quem come o prato). */
  function actingToken(client, room, sc, pos) {
    let best = null, bd = 6;
    for (const t of Object.values(sc.entities)) {
      if (t.kind !== 'token' || !(isGM(client) || ownsEntity(client, room, t))) continue;
      const d = Math.hypot(t.position[0] - pos[0], t.position[2] - pos[2]);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  // ---------------------------------------------------------------- guardas: mordidas na mão e chaves protegidas
  messageGuards.push((client, room, msg) => {
    if (!room) return;
    if (msg.t === 'entity.update') {
      const sc = room.state.scenes[msg.sceneId];
      if (!sc) return;
      const list = msg.updates || [{ id: msg.id, changes: msg.changes }];
      const gm = isGM(client);
      for (const u of list) {
        const c = u?.changes;
        if (!c || typeof c !== 'object') continue;
        const tok = sc.entities[u.id];
        if (tok?.kind !== 'token') continue;
        if (!gm && Object.keys(c).some(k => GUARDED_KEYS.includes(k.split('.')[0]))) throw new Error('🔒 Só o mestre muda necessidades, estados e descanso.');
        // uma mordida/gole do que está na mão (pacote B: held.left diminui)
        if ('held.left' in c && tok.held && (gm || ownsEntity(client, room, tok))) {
          const prev = Number(tok.held.left ?? 1), next = Number(c['held.left']);
          if (!Number.isFinite(next)) continue;
          if (next > prev + 1e-6 && !gm) throw new Error('Não dá para "desfazer" uma mordida.');
          const frac = Math.max(0, prev - next);
          if (frac > 0 && tok.held.consumable) {
            const n = scaleNutrition(heldNutrition(tok.held), frac);
            refuse(room, tok, n);
            const txt = consume(room, msg.sceneId, tok, n, { by: client });
            if (txt) emote(room, tok, txt);
          }
        }
      }
      return;
    }
    // última mordida/gole: actions.drop com consumed
    if (msg.t === 'actions.drop' && msg.discard && msg.consumed) {
      const tok = room.state.scenes[msg.sceneId]?.entities[msg.tokenId];
      if (!tok?.held?.consumable || !(isGM(client) || ownsEntity(client, room, tok))) return;
      const n = scaleNutrition(heldNutrition(tok.held), Math.max(0, Math.min(1, Number(tok.held.left ?? 1))));
      refuse(room, tok, n);
      const txt = consume(room, msg.sceneId, tok, n, { by: client });
      if (txt) emote(room, tok, txt);
    }
  });

  // ---------------------------------------------------------------- mestre: configuração
  handlers['needs.cfg'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre configura as necessidades');
    const cur = room.state.settings.needs && typeof room.state.settings.needs === 'object' ? room.state.settings.needs : {};
    const ch = msg.changes && typeof msg.changes === 'object' ? msg.changes : {};
    const next = { ...cur };
    for (const k of Object.keys(CFG_DEFAULT)) if (k in ch) next[k] = typeof CFG_DEFAULT[k] === 'boolean' ? !!ch[k] : Number(ch[k]);
    if (ch.needs && typeof ch.needs === 'object') {
      next.needs = { ...(cur.needs || {}) };
      for (const [id, v] of Object.entries(ch.needs)) {
        if (!needDef(id) || !v || typeof v !== 'object') continue;
        const o = { ...(next.needs[id] || {}) };
        if ('on' in v) o.on = !!v.on;
        if ('rate' in v) o.rate = clampN(v.rate, -50, 50, 1);
        next.needs[id] = o;
      }
    }
    if (ch.states && typeof ch.states === 'object') {
      next.states = { ...(cur.states || {}) };
      for (const [id, v] of Object.entries(ch.states)) {
        if (!/^[\w-]{1,32}$/.test(id)) continue;
        if (v === null) delete next.states[id];
        else if (typeof v === 'object') next.states[id] = { ...(next.states[id] || {}), ...cleanStateDef(v) };
      }
    }
    if (ch.custom && typeof ch.custom === 'object') {
      next.custom = { ...(cur.custom || {}) };
      for (const [id, v] of Object.entries(ch.custom)) {
        if (!/^[\w-]{1,32}$/.test(id) || STATE_DEFS.some(s => s.id === id)) continue;
        if (v === null) delete next.custom[id];
        else if (typeof v === 'object' && Object.keys(next.custom).length < 60) next.custom[id] = { id, ...cleanStateDef(v, { full: true }) };
      }
    }
    if (ch.rest && typeof ch.rest === 'object') next.rest = { ...(cur.rest || {}), ...('mult' in ch.rest ? { mult: clampN(ch.rest.mult, 0.1, 5, 1) } : {}) };
    room.state.settings.needs = next;
    scheduleSave(room);
    broadcast(room, { t: 'room.updated', name: room.state.name, settings: room.state.settings });
    return { ok: true, cfg: next };
  };

  // mestre: valores das barras (cansaço imediato, encher/zerar), liga/desliga por token
  handlers['needs.set'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre muda as necessidades');
    const sc = sceneOf(room, msg);
    const out = {};
    for (const tok of tokensOf(sc, msg)) {
      if (msg.on !== undefined) applyEntityChanges(client, room, msg.sceneId, tok, msg.on === null ? { needsOn: null, needsOff: null } : msg.on ? { needsOn: true, needsOff: null } : { needsOff: true, needsOn: null });
      if (msg.values || msg.add) {
        const values = {}, add = {};
        for (const d of needList()) {
          if (msg.values?.[d.id] != null) values[d.id] = clampN(msg.values[d.id], d.min, d.max, d.start);
          if (msg.add?.[d.id] != null) add[d.id] = clampN(msg.add[d.id], -200, 200, 0);
        }
        out[tok.id] = setValues(room, msg.sceneId, tok, { values, add, quiet: !!msg.quiet, by: client });
      }
      condKey.delete(tok.id);
      syncConds(room, msg.sceneId, tok, cfgOf(room), true);
    }
    return { ok: true, values: out };
  };

  // mestre: estados com animação
  handlers['needs.state'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre aplica estados');
    const sc = sceneOf(room, msg);
    const cfg = cfgOf(room);
    const toks = tokensOf(sc, msg);
    if (msg.clear) {
      for (const tok of toks) if (tok.states) applyEntityChanges(client, room, msg.sceneId, tok, { states: null });
    } else {
      const id = String(msg.id || '');
      const def = stateDef(cfg, id);
      if (!def) throw new Error('Estado desconhecido');
      for (const tok of toks) {
        const cur = tok.states?.[id];
        if (msg.s === null || msg.remove) { if (cur) applyEntityChanges(client, room, msg.sceneId, tok, { [`states.${id}`]: null }); continue; }
        const inst = { s: r2(clampN(msg.s ?? cur?.s, 0.05, 1, 1)), t: cur?.t || Date.now() };
        const hot = 'hot' in msg ? msg.hot : cur?.hot, cold = 'cold' in msg ? msg.cold : cur?.cold;
        if (hot !== null && hot !== undefined) inst.hot = r2(clampN(hot, 0, 1, 0));
        if (cold !== null && cold !== undefined) inst.cold = r2(clampN(cold, 0, 1, 0));
        const ch = tok.states && typeof tok.states === 'object' ? { [`states.${id}`]: inst } : { states: { [id]: inst } };
        applyEntityChanges(client, room, msg.sceneId, tok, ch);
        if (!cur && !msg.quiet) { emote(room, tok, `${def.icon} ${def.say || 'está ' + def.label.toLowerCase()}.`); fx(room, msg.sceneId, { type: 'needs.bubble', id: tok.id, emoji: def.icon }); }
      }
    }
    for (const tok of toks) { condKey.delete(tok.id); syncConds(room, msg.sceneId, tok, cfg, true); }
    return { ok: true };
  };

  // dormir / descansar / acordar (dono ou mestre); descanso imediato (mestre)
  handlers['needs.rest'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    const gm = isGM(client);
    if (!gm && (!ownsEntity(client, room, tok) || tok.locked)) throw new Error('Você não controla este token');
    if (isDead(room, tok)) throw new Error('☠️ Personagem morto não descansa.');
    const kind = msg.kind === 'long' ? 'long' : msg.kind === 'short' ? 'short' : 'stop';
    if (msg.now) {
      if (!gm) throw new Error('Só o mestre aplica um descanso na hora (o jogador dorme e espera o tempo passar)');
      if (kind === 'stop') throw new Error('Escolha o descanso');
      const notes = applyRest(room, msg.sceneId, tok, kind, { instant: true, by: client });
      return { ok: true, notes };
    }
    if (kind === 'stop') {
      if (tok.pose === 'sleep' || RESTING.has(tok.pose)) applyEntityChanges(client, room, msg.sceneId, tok, { pose: null, furniture: null });
      return { ok: true };
    }
    if (tok.vehicleId || tok.mountId) throw new Error('Saia do veículo para descansar');
    if ((Number(tok.drunk) || 0) >= 0.95 && kind === 'short') throw new Error('🥴 Caído de bêbado…');
    const ch = {};
    if (kind === 'long' && tok.pose !== 'sleep') ch.pose = 'sleep';
    if (kind === 'short' && !RESTING.has(tok.pose)) ch.pose = 'sit_floor';
    if (tok.social) ch.social = null;
    if (Object.keys(ch).length) applyEntityChanges(client, room, msg.sceneId, tok, ch);
    emote(room, tok, kind === 'long' ? '💤 foi dormir.' : '☕ parou para descansar.');
    return { ok: true };
  };

  // mestre: passar o tempo (adianta a hora da cena ativa; a meia-noite vira o dia do calendário)
  handlers['needs.advance'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre passa o tempo');
    const hours = clampN(msg.hours, 0.05, 72, 1);
    const sid = room.state.activeSceneId;
    const sc = room.state.scenes[sid];
    if (!sc) throw new Error('Sem cena ativa');
    let left = hours;
    // em passos de até 10 h: cada passo é um scene.update (o calendário vira o dia quando passa da meia-noite)
    while (left > 1e-6) {
      const step = Math.min(10, left);
      left -= step;
      const tod = Number(sc.environment?.timeOfDay ?? 12) || 0;
      const next = Math.round(((tod + step) % 24) * 1000) / 1000;
      handlers['scene.update'](client, room, { id: sid, changes: { 'environment.timeOfDay': next } });
      tickRoom(room); // conta este passo antes do próximo
    }
    return { ok: true, hours };
  };

  // ---------------------------------------------------------------- API para outros módulos (pacotes O, Q…)
  api.needs = {
    cfg: cfgOf, clock: clockOf, list: needList, def: needDef, states: room => allStates(cfgOf(room)),
    /** Valor atual. */ get: (tok, id) => needValue(tok, id),
    /** Soma/define valores e grava (com avisos). */ set: (room, sceneId, tok, opts) => setValues(room, sceneId, tok, opts),
    /** Recusa (throw) se o estômago não comporta; senão aplica fome/sede/cansaço/estômago/temperatura. */
    consume: (room, sceneId, tok, nutri, opts = {}) => { if (opts.check !== false) refuse(room, tok, nutri); return consume(room, sceneId, tok, nutri, opts); },
    canConsume: (room, tok, nutri) => blockOf(room, tok, nutri),
    rest: (room, sceneId, tok, kind, opts) => applyRest(room, sceneId, tok, kind, opts),
    /** Aplica/remove estado (servidor). s = null remove. */
    state: (room, sceneId, tok, id, s = 1) => applyEntityChanges(SYS, room, sceneId, tok, s == null ? { [`states.${id}`]: null } : (tok.states ? { [`states.${id}`]: { ...(tok.states[id] || {}), s: r2(clampN(s, 0.05, 1, 1)), t: tok.states[id]?.t || Date.now() } } : { states: { [id]: { s: r2(clampN(s, 0.05, 1, 1)), t: Date.now() } } })),
    nutrition: { itemNutrition, propNutrition, heldNutrition, defaultNutrition, nutritionText },
    tick: tickRoom,
    /** V5 (O): fn(room, sceneId, tok, nutri, { by, label }) → texto extra (ou '') a cada consumo. */
    onConsume: consumeHooks,
  };
}
