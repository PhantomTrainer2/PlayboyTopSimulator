// V5 (pacote O) — TEMPERATURA no servidor (itens 108, 92, 94, 95, 107, 109).
//
// A cada 2 s, para cada token rastreado pelas necessidades (pacote N: jogador, ou NPC com "NPCs também"):
//   temperatura do ar ao ar livre (clima/estação/hora da cena, chuva/neve/vento) → ambiente do lugar (telhado do
//   gerador, cercado de paredes — grade de ar em temperature/space.js) → fontes (fogueiras/lareiras acesas, objetos
//   pegando fogo, ar-condicionado e aquecedor ligados, fonte de calor marcada pelo mestre) pela distância que contorna
//   paredes e portas → roupas vestidas (inventário + roupa do boneco), resistência de quentes/gelados, molhado →
//   alvos das barras 'cold'/'heat' (registradas em temperature/model.js). As barras andam até o alvo em tempo REAL
//   (constante "tau" da mesa) e também com o relógio de JOGO (tick do registro do N). Perto de fogo o frio some mais
//   rápido ("melt" da fonte). Estados "com frio"/"com calor" do N entram/saem sozinhos (auto) pela barra.
//
// Mensagens:
//   temp.cfg    { changes }                                        mestre: settings.temperature (roupas, fontes, ritmo…)
//   temp.device { sceneId, id, tokenId?, on?, set?, mode?, cfg? }  ligar/desligar/ajustar aparelho (jogador: perto e
//               sem exigir controle, ou com controle remoto a ≤ 15 m em linha de visão) · cfg = só o mestre (raio…)
//   temp.wear   { sceneId, tokenId, itemId, on }                   dono: vestir/tirar roupa do inventário
//   temp.token  { sceneId, tokenIds, thermal?, buff?, clearBuff? } mestre: ajuste por token, dar/tirar resistência
//   temp.info   { sceneId, tokenId }                               dono/mestre: de onde vem a temperatura sentida
// interact 'climate' (E / duplo clique) = ligar/desligar com as mesmas regras.
import { needDef, needOn, tracked, registerNeed, levelOf, activeThresholds } from '../../public/js/needs/registry.js';
import {
  tempCfg, TEMP_DEFAULT, cleanClothRule, SOURCE_TYPES, DEVICE_SET, outdoorParts, ambientAt, insideCode, falloff,
  barTargets, buffOf, itemWarmth, isClothing, dollWarmth, sumWarmth,
} from '../../public/js/temperature/model.js';
import { scanStructure, airSegments, AirGrid, gridArea, levelOfY, roofOver } from '../../public/js/temperature/space.js';
import { allLiveRooms } from '../rooms.js';

const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };
const TICK_MS = 2000;
const r1 = n => Math.round(n * 10) / 10;
const r2 = n => Math.round(n * 100) / 100;
const clampN = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const GUARDED = ['thermo', 'tbuff', 'worn', 'thermal', 'heat'];
const FIRE_PRIMS = new Set(['fireplace', 'fireplace-modern', 'bonfire', 'campfire', 'brazier', 'fire-pit']);
const FRONT_OFF = { fireplace: 0.55, 'fireplace-modern': 0.45, 'ac-split': 0.5, 'ac-window': 0.45, 'heater-oil': 0.3, 'heater-panel': 0.35, 'heater-gas': 0.35 };
const REMOTE_RANGE = 15, NEAR = 2.6;
const BAR_STATE = [['cold', 'frio'], ['heat', 'calor']];
const COLD_RISE = 2; // V6: multiplicador da velocidade com que a barra de frio sobe

export function register(api) {
  const { handlers, broadcast, send, isGM, ownsEntity, applyEntityChanges, newId, messageGuards, interactHooks, scheduleSave } = api;

  const cfgOf = room => tempCfg(room.state.settings);
  const isDead = (room, t) => (api.isDeadTok ? api.isDeadTok(room, t) : api.isDeadToken?.(room, t));
  const playerOwners = (room, t) => [...new Set([...(t.ownerIds || []), ...(room.state.actors[t.actorId]?.ownerIds || [])])].filter(u => room.state.users[u]?.role === 'player');
  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const fx = (room, sceneId, data) => broadcast(room, { t: 'fx', sceneId, fx: data, by: null });
  function emote(room, tok, text) {
    const out = { id: newId('m'), ts: Date.now(), userId: null, type: 'emote', text: String(text).slice(0, 300), speaker: { name: tok?.name || 'Alguém', tokenId: tok?.id, actorId: tok?.actorId || null }, rollMode: 'public' };
    room.state.chat.push(out);
    if (room.state.chat.length > 500) room.state.chat.splice(0, room.state.chat.length - 500);
    broadcast(room, { t: 'chat.message', message: out });
  }
  function warn(room, tok, payload) {
    const owners = new Set(playerOwners(room, tok));
    for (const c of room.clients || []) {
      if (!c.user || c.isStream) continue;
      if (isGM(c) || owners.has(c.user.id)) send(c, { t: 'needs.warn', tokenId: tok.id, name: tok.name || 'Token', ...payload });
    }
  }

  // ---------------------------------------------------------------- mundo por cena (estrutura, grades, campos)
  const worlds = new WeakMap(); // room → Map(sceneId → W)
  function worldOf(room, sceneId, sc) {
    let m = worlds.get(room);
    if (!m) worlds.set(room, m = new Map());
    const S = scanStructure(sc.entities || {});
    let W = m.get(sceneId);
    if (!W || W.sig !== S.sig) { W = { sig: S.sig, grids: new Map(), fields: new Map() }; m.set(sceneId, W); }
    W.S = S;
    W.reverbs = [];
    W.sources = collectSources(room, sc, W.reverbs);
    return W;
  }
  /** Grade de ar do andar (área estável: estrutura + pontos com margem, em múltiplos de 16 m). */
  function gridOf(W, level, points) {
    if (!W.S.bbox) return null; // sem paredes: campo aberto
    const area = gridArea(W.S.bbox, points, 24);
    const key = `${area.x0},${area.z0},${area.x1},${area.z1}`;
    let g = W.grids.get(level);
    if (!g || g.key !== key) {
      // ponto fora da área atual mas dentro de uma área maior já pronta? reaproveita se cobre
      if (g && points.every(p => p[0] > g.area.x0 + 4 && p[0] < g.area.x1 - 4 && p[1] > g.area.z0 + 4 && p[1] < g.area.z1 - 4) && (g.area.x1 - g.area.x0) * (g.area.z1 - g.area.z0) <= (area.x1 - area.x0) * (area.z1 - area.z0) * 2) return g.grid;
      const grid = new AirGrid(airSegments(W.S, level), area);
      g = { key, area, grid };
      W.grids.set(level, g);
      for (const [k, f] of W.fields) if (f.grid !== grid && f.level === level) W.fields.delete(k);
    }
    return g.grid;
  }
  function fieldOf(W, grid, s) {
    const key = `${s.level}|${s.id}|${s.sx.toFixed(2)}|${s.sz.toFixed(2)}|${s.R}`;
    let f = W.fields.get(key);
    if (!f || f.grid !== grid) { f = { grid, level: s.level, F: grid.field(s.sx, s.sz, s.R + 1) }; W.fields.set(key, f); }
    return f.F;
  }

  /** Fontes de calor/frio da cena agora. */
  function collectSources(room, sc, reverbs) {
    const cfg = cfgOf(room);
    const out = [];
    const T = cfg.sources;
    for (const id in sc.entities) {
      const e = sc.entities[id];
      if (e?.kind === 'reverb' && e.preset !== 'forest' && Array.isArray(e.size) && Array.isArray(e.position)) { reverbs.push(e); continue; }
      if (!e || !Array.isArray(e.position)) {
        if (e && (e.kind === 'wall' || e.kind === 'door') && e.burn && Array.isArray(e.a)) {
          const d = T.burning;
          out.push(src(e, 'fire', (e.a[0] + e.b[0]) / 2, (e.bottom || 0), (e.a[1] + e.b[1]) / 2, 0, d.radius, d.power, d.melt));
        }
        continue;
      }
      const p = e.position;
      const own = e.heat && typeof e.heat === 'object' ? e.heat : null;
      if (own?.off) continue;
      if (e.kind === 'prop') {
        if (e.wreck || e.interact?.state === 'destroyed') continue;
        const prim = String(e.primitive || '').replace(/^pack:/, '');
        const it = e.interact || {};
        if (it.type === 'climate') {
          if (it.state !== 'on' || e.powered === false) continue;
          const dev = it.device === 'heater' ? 'heater' : 'ac';
          const d = T[dev];
          const mode = dev === 'heater' ? 'heat' : (['cool', 'heat', 'fan'].includes(it.mode) ? it.mode : 'cool');
          const s = src(e, dev, p[0], p[1], p[2], FRONT_OFF[prim] ?? 0.4, clampN(it.radius, 0.5, 30, d.radius), clampN(it.power, 1, 40, d.power), d.melt);
          s.mode = mode; s.set = clampN(it.set, DEVICE_SET.min, DEVICE_SET.max, DEVICE_SET[dev]);
          out.push(s);
          continue;
        }
        const fireLike = it.type === 'fire' || (FIRE_PRIMS.has(prim) && !it.type);
        if (fireLike && (it.state ?? 'on') !== 'off') {
          const d = T[prim] || T.fire;
          out.push(src(e, 'fire', p[0], p[1], p[2], FRONT_OFF[prim] ?? 0, clampN(own?.radius, 0.5, 30, d.radius), clampN(own?.power, -40, 60, d.power), clampN(own?.melt, 0.2, 20, d.melt)));
          continue;
        }
        if (e.burn) { const d = T.burning; out.push(src(e, 'fire', p[0], p[1], p[2], 0, d.radius, d.power, d.melt)); continue; }
        if (own && Number(own.power)) out.push(src(e, Number(own.power) < 0 ? 'cold' : 'fire', p[0], p[1], p[2], 0, clampN(own.radius, 0.5, 30, 4), clampN(own.power, -40, 60, 8), clampN(own.melt, 0.2, 20, 2)));
      } else if (e.kind === 'emitter' && e.effect === 'fire' && !e.companionOf && !e.off) {
        const d = T.emitter;
        out.push(src(e, 'fire', p[0], p[1], p[2], 0, d.radius * Math.max(0.6, Math.min(2.5, (e.size?.[0] || 1))), d.power * Math.max(0.4, Math.min(1.5, e.intensity ?? 0.6) / 0.6), d.melt));
      }
    }
    return out;
  }
  function src(e, kind, x, y, z, off, R, power, melt) {
    const ry = e.rotation?.[1] || 0;
    const fx = Math.sin(ry), fz = Math.cos(ry); // frente = +Z local
    return { id: e.id, kind, x, y, z, sx: x + fx * off, sz: z + fz * off, off, R, power, melt, level: levelOfY(y), name: e.name || '' };
  }

  // ---------------------------------------------------------------- temperatura sentida
  const lastInfo = new Map(); // tokenId → detalhamento (temp.info, testes)
  /** Calcula tudo para um token. world/parts podem vir prontos (tick). */
  function feltOf(room, sceneId, sc, tok, W = null, parts = null, points = null) {
    const cfg = cfgOf(room);
    W ||= worldOf(room, sceneId, sc);
    parts ||= outdoorParts(sc);
    const [x, y, z] = tok.position;
    const lvl = levelOfY(y);
    const grid = gridOf(W, lvl, points || [[x, z]]);
    let covered = roofOver(W.S.roofs, x, y, z);
    let encl = grid ? grid.enclosure(x, z) : 0;
    for (const r of W.reverbs) { // sala de reverb (caverna, banheiro…) conta como dentro
      if (Math.abs(x - r.position[0]) <= r.size[0] / 2 && Math.abs(z - r.position[2]) <= r.size[2] / 2 && Math.abs(y - r.position[1]) <= r.size[1] / 2 + 1) { covered = true; encl = Math.max(encl, 0.9); }
    }
    const A0 = ambientAt(parts, covered, encl);
    let fire = 0, cool = 0, warm = 0, fan = 0, melt = 1, meltCool = 1;
    const used = [];
    for (const s of W.sources) {
      if (s.level !== lvl || Math.abs(s.x - x) > s.R + 1 || Math.abs(s.z - z) > s.R + 1) continue;
      const d = grid ? grid.fieldAt(fieldOf(W, grid, s), x, z) + s.off : Math.hypot(s.sx - x, s.sz - z) + s.off;
      const w = falloff(d, s.R);
      if (w <= 0) continue;
      let eff = 0;
      if (s.kind === 'ac' || s.kind === 'heater') {
        if (s.mode === 'fan') { eff = -2 * w; fan = Math.min(fan, eff); }
        else if (s.mode === 'heat') { eff = Math.max(0, Math.min(s.power, s.set - A0)) * w; warm = Math.max(warm, eff); }
        else { eff = Math.min(0, Math.max(-s.power, s.set - A0)) * w; cool = Math.min(cool, eff); }
      } else { eff = s.power * w; fire += eff; }
      if (eff > 0) melt = Math.max(melt, 1 + (s.melt - 1) * w);
      if (eff < 0) meltCool = Math.max(meltCool, 1 + (Math.max(1, s.melt) - 1) * w);
      used.push({ id: s.id, kind: s.kind, name: s.name, d: r1(d), w: r2(w), eff: r1(eff) });
    }
    const A = A0 + fire + cool + warm;
    // roupas: inventário vestido + boneco
    const list = [];
    if (Array.isArray(tok.worn) && tok.worn.length) {
      const items = api.inventory?.get(room, sceneId, tok.id)?.items || [];
      for (const it of items) if (tok.worn.includes(it.id)) { const w = itemWarmth(cfg, it); if (w) list.push({ name: it.name, cold: w.cold, heat: w.heat, src: 'item' }); }
    }
    if (cfg.doll && tok.media?.type === 'doll') for (const d of dollWarmth(cfg, tok.media.recipe)) list.push({ name: d.label + ` (${d.id})`, cold: d.cold, heat: d.heat, src: 'doll' });
    const cloth = sumWarmth(list);
    const buff = buffOf(tok);
    const th = tok.thermal || {};
    const thC = clampN(th.cold, -40, 40, 0), thH = clampN(th.heat, -40, 40, 0);
    const wet = Math.max(0, Math.min(1, Number(tok.wet) || 0)) + Math.max(0, Math.min(1, Number(tok.snowy) || 0)) * 0.4;
    const Fc = A + fan + cloth.cold + buff.cold + thC - wet * cfg.wetChill;
    const Fh = A + fan * 1.5 - cloth.heat - buff.heat - thH - wet * cfg.wetChill * 0.5;
    const tg = th.immune ? { cold: 0, heat: 0 } : barTargets(cfg, Fc, Fh);
    const felt = A < (cfg.comfortLo + cfg.comfortHi) / 2 ? Fc : Fh;
    const icon = cool < -0.5 ? '❄️' : warm > 0.5 ? '♨️' : fire > 0.5 ? '🔥' : fire < -0.5 ? '🧊' : '';
    const info = {
      out: r1(parts.air + parts.wx + parts.wind), air: r1(parts.air), wx: r1(parts.wx), wind: r1(parts.wind), covered, encl: r2(encl), inside: insideCode(covered, encl),
      ambient: r1(A0), local: r1(A), fire: r1(fire), cool: r1(cool), warm: r1(warm), fan: r1(fan), sources: used,
      clothes: list, cloth: { cold: r1(cloth.cold), heat: r1(cloth.heat) }, buff, thermal: { cold: thC, heat: thH, immune: !!th.immune }, wet: r2(wet),
      Fc: r1(Fc), Fh: r1(Fh), felt: r1(felt), target: { cold: r1(tg.cold), heat: r1(tg.heat) }, melt: r2(melt), meltCool: r2(meltCool), icon, level: lvl, at: Date.now(),
    };
    lastInfo.set(tok.id, info);
    return info;
  }

  // ---------------------------------------------------------------- simulação (tempo real) + tick do N (tempo de jogo)
  const ex = new Map();  // tokenId → { v: {cold, heat}, w: {cold, heat}, t }
  const exOf = (tok, now) => { let o = ex.get(tok.id); if (!o) { o = { v: {}, w: {}, t: now }; ex.set(tok.id, o); } return o; };

  function writeBars(room, sceneId, tok, o, ncfg, next) {
    const ch = {};
    for (const [id] of BAR_STATE) {
      if (!needOn(ncfg, id) || next[id] == null) continue;
      const stored = tok.needs?.[id];
      if (!Number.isFinite(stored)) continue;
      const v = next[id], def = needDef(id);
      const lvA = levelOf(def, stored), lvB = levelOf(def, v);
      if (Math.abs(r1(v) - stored) >= 0.5 || lvA !== lvB || (v === 0 && stored !== 0) || (v >= 99.95 && stored < 100)) {
        ch[`needs.${id}`] = r1(v); o.w[id] = r1(v);
        if (lvB > lvA) {
          const t = activeThresholds(def, v)[lvB - 1];
          if (t && api.needs?.cfg(room)?.warn && t.warn) warn(room, tok, { need: id, label: t.label, icon: t.icon, text: `${tok.name || 'Token'} ${t.warn}.` });
          if (t && (t.bubble || t.icon)) fx(room, sceneId, { type: 'needs.bubble', id: tok.id, emoji: t.bubble || t.icon });
        }
      }
    }
    return ch;
  }

  function autoStates(cfg, tok, o, ch) {
    for (const [need, sid] of BAR_STATE) {
      const cur = tok.states?.[sid];
      if (cur && !cur.auto) continue; // estado posto pelo mestre: não mexe
      const v = o.v[need];
      let want = null;
      if (cfg.autoStates && Number.isFinite(v)) {
        if (v >= 25) want = Math.max(0.2, Math.min(1, 0.2 + (v - 25) / 60 * 0.8));
        else if (cur && v >= 18) want = cur.s;
      }
      if (want == null) { if (cur) ch[`states.${sid}`] = null; continue; }
      if (!cur || Math.abs((Number(cur.s) || 0) - want) >= 0.08) {
        const inst = { s: r2(want), t: cur?.t || Date.now(), auto: 1 };
        if (tok.states && typeof tok.states === 'object' && !ch.states) ch[`states.${sid}`] = inst;
        else { ch.states = { ...(ch.states || tok.states || {}), [sid]: inst }; }
      }
    }
  }

  const targets = new Map(); // tokenId → { cold, heat, melt, meltCool, tauH, at }
  function tickRoom(room) {
    const cfg = cfgOf(room);
    const ncfg = api.needs?.cfg(room);
    const active = !!(cfg.on && ncfg?.on && (needOn(ncfg, 'cold') || needOn(ncfg, 'heat')));
    const now = Date.now();
    for (const [sceneId, sc] of Object.entries(room.state.scenes || {})) {
      const toks = [];
      for (const id in sc.entities) {
        const tok = sc.entities[id];
        if (tok?.kind !== 'token') continue;
        const tr = active && tracked(ncfg, tok, playerOwners(room, tok).length > 0) && !isDead(room, tok);
        if (tr && Array.isArray(tok.position)) toks.push(tok);
        else if (tok.thermo || tok.states?.frio?.auto || tok.states?.calor?.auto) {
          // saiu da simulação: limpa o que é nosso
          const ch = {};
          if (tok.thermo) ch.thermo = null;
          for (const [, sid] of BAR_STATE) if (tok.states?.[sid]?.auto) ch[`states.${sid}`] = null;
          try { applyEntityChanges(SYS, room, sceneId, tok, ch); } catch { }
        }
      }
      if (!toks.length) continue;
      const W = worldOf(room, sceneId, sc);
      const parts = outdoorParts(sc);
      const points = toks.map(t => [t.position[0], t.position[2]]);
      for (const tok of toks) {
        try {
          const info = feltOf(room, sceneId, sc, tok, W, parts, points);
          const tg = info.target;
          targets.set(tok.id, { cold: tg.cold, heat: tg.heat, melt: info.melt, meltCool: info.meltCool, tauH: cfg.tauH, at: now });
          const o = exOf(tok, now);
          const dt = Math.min(10, Math.max(0, (now - o.t) / 1000));
          o.t = now;
          const next = {};
          for (const [id] of BAR_STATE) {
            if (!needOn(ncfg, id)) continue;
            const stored = tok.needs?.[id];
            if (!Number.isFinite(stored)) continue;
            if (o.w[id] !== stored) { o.v[id] = stored; o.w[id] = stored; } // mudou por fora (mestre, relógio de jogo)
            let v = o.v[id];
            const target = tg[id];
            // V6: o frio SOBE 2× mais rápido que o tau da mesa (pedido: "frio está subindo extremamente devagar")
            const tau = target < v ? cfg.tau / (id === 'cold' ? info.melt : info.meltCool) : cfg.tau / (id === 'cold' ? COLD_RISE : 1);
            v += (target - v) * (1 - Math.exp(-dt / tau));
            if (Math.abs(target - v) < 0.05) v = target;
            o.v[id] = Math.max(0, Math.min(100, v));
            next[id] = o.v[id];
          }
          const ch = writeBars(room, sceneId, tok, o, ncfg, next);
          autoStates(cfg, tok, o, ch);
          // temperatura para a HUD (inteiros: só grava quando muda)
          const th = { a: Math.round(info.local), f: Math.round(info.felt), i: info.inside, s: info.icon };
          const cur = tok.thermo;
          if (!cur || cur.a !== th.a || cur.f !== th.f || cur.i !== th.i || (cur.s || '') !== th.s) ch.thermo = th;
          // resistência vencida sai
          if (tok.tbuff && typeof tok.tbuff === 'object') for (const k of ['cold', 'heat']) if (tok.tbuff[k] && !(Number(tok.tbuff[k].u) > now)) ch[`tbuff.${k}`] = null;
          if (Object.keys(ch).length) applyEntityChanges(SYS, room, sceneId, tok, ch);
        } catch (err) { console.warn('[temperatura]', err); }
      }
    }
  }
  const timer = setInterval(() => {
    for (const room of allLiveRooms()) {
      if (!room.clients?.size) continue;
      try { tickRoom(room); } catch (err) { console.warn('[temperatura] relógio', err); }
    }
    // limpeza
    const old = Date.now() - 120000;
    for (const [id, o] of ex) if (o.t < old) ex.delete(id);
    for (const [id, t] of targets) if (t.at < old) targets.delete(id);
    for (const [id, t] of lastInfo) if (t.at < old) lastInfo.delete(id);
  }, TICK_MS);
  timer.unref?.();

  // relógio de JOGO (pacote N): quando o tempo da cena anda, as barras também seguem o alvo
  for (const [id] of BAR_STATE) {
    const d = needDef(id);
    if (!d) continue;
    registerNeed({
      ...d,
      tick: ({ value, hours, tok }) => {
        const t = targets.get(tok.id);
        if (!t || Date.now() - t.at > 30000) return undefined;
        const target = t[id];
        const k = target < value ? (id === 'cold' ? t.melt : t.meltCool) : (id === 'cold' ? COLD_RISE : 1);
        return value + (target - value) * (1 - Math.exp(-hours * k / t.tauH));
      },
    });
  }

  // ---------------------------------------------------------------- consumíveis quentes/gelados (pacote N → aqui)
  api.needs?.onConsume?.push((room, sceneId, tok, n) => {
    const cfg = cfgOf(room);
    if (!cfg.on || !tok || (n?.temp !== 'hot' && n?.temp !== 'cold') || !(n.tres > 0) || !(n.tmin > 0)) return '';
    const kind = n.temp === 'hot' ? 'cold' : 'heat'; // quente protege do frio; gelado, do calor
    const now = Date.now();
    const cur = tok.tbuff?.[kind];
    const live = cur && Number(cur.u) > now;
    const full = n.tmin / Math.max(0.05, n.tk ?? 1);
    // mordidas/goles somam até ~1,5× a duração cheia; nunca encurta o que já estava valendo
    const u = Math.round(Math.max(live ? Number(cur.u) : 0, Math.min(now + full * 60000 * 1.5, (live ? Number(cur.u) : now) + n.tmin * 60000)));
    const v = r1(Math.max(live ? Number(cur.v) || 0 : 0, n.tres));
    const ch = tok.tbuff && typeof tok.tbuff === 'object' ? { [`tbuff.${kind}`]: { v, u } } : { tbuff: { [kind]: { v, u } } };
    // alívio na hora: quente baixa o frio, gelado baixa o calor
    const bar = kind;
    const stored = tok.needs?.[bar];
    if (Number.isFinite(stored) && stored > 0) {
      const nv = r1(Math.max(0, stored - n.tres * 2 * Math.min(1, n.tk ?? 1)));
      ch[`needs.${bar}`] = nv;
      const o = ex.get(tok.id);
      if (o) { o.v[bar] = nv; o.w[bar] = nv; }
    }
    applyEntityChanges(SYS, room, sceneId, tok, ch);
    const mins = Math.max(1, Math.round((u - now) / 60000));
    return `${kind === 'heat' ? '🧊' : '♨️'} resistência ao ${kind === 'heat' ? 'calor' : 'frio'} +${Math.round(v)} °C (${mins} min)`;
  });

  // ---------------------------------------------------------------- aparelhos (ar-condicionado / aquecedor)
  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]) + Math.max(0, Math.abs(a[1] - b[1]) - 2);
  function remoteFor(room, sceneId, tok, dev) {
    const items = [...(api.inventory?.get(room, sceneId, tok.id)?.items || [])];
    if (tok.held?.item) items.push(tok.held.item);
    const idsOf = it => { const d = it?.data?.deviceIds; return Array.isArray(d) ? d : typeof d === 'string' ? d.split(/[\s,;]+/).filter(Boolean) : []; };
    return items.find(it => it?.kind === 'remote' && (!idsOf(it).length || idsOf(it).includes(dev.id))) || null;
  }
  /** Linha de visão do controle (infravermelho) entre o token e a frente do aparelho. */
  function sightTo(room, sceneId, sc, tok, dev) {
    const W = worldOf(room, sceneId, sc);
    const lvl = levelOfY(tok.position[1]);
    if (levelOfY(dev.position[1]) !== lvl && Math.abs(dev.position[1] - tok.position[1]) > 3) return false;
    const grid = gridOf(W, lvl, [[tok.position[0], tok.position[2]], [dev.position[0], dev.position[2]]]);
    if (!grid) return true;
    const ry = dev.rotation?.[1] || 0;
    const tx = dev.position[0] + Math.sin(ry) * 0.5, tz = dev.position[2] + Math.cos(ry) * 0.5;
    const dx = tx - tok.position[0], dz = tz - tok.position[2], L = Math.hypot(dx, dz);
    if (L < 0.6) return true;
    return !(grid.rayHit(tok.position[0], tok.position[2], dx / L, dz / L, L) < L - 0.3);
  }
  /** Jogador pode mexer no aparelho com este token? → 'near' | 'remote' | lança erro com o motivo. */
  function canOperate(client, room, sceneId, sc, tok, dev) {
    if (!tok || tok.kind !== 'token') throw new Error('Escolha um personagem');
    if (!ownsEntity(client, room, tok)) throw new Error('Você não controla este personagem');
    if (isDead(room, tok)) throw new Error('☠️ Personagem morto não mexe em nada.');
    const d = dist3(tok.position, dev.position);
    const rem = remoteFor(room, sceneId, tok, dev);
    if (rem && d <= REMOTE_RANGE && sightTo(room, sceneId, sc, tok, dev)) return 'remote';
    if (d <= NEAR && !dev.interact?.remote) return 'near';
    if (dev.interact?.remote) throw new Error(rem ? '🎛️ Aponte o controle para o aparelho (até 15 m, sem parede no caminho).' : '🎛️ Este aparelho só funciona com o controle remoto.');
    throw new Error(rem ? '🎛️ Longe demais ou sem linha de visão para o controle.' : 'Chegue perto do aparelho para mexer nele.');
  }
  const deviceOf = (sc, id) => { const e = sc.entities[id]; if (!e || e.kind !== 'prop' || e.interact?.type !== 'climate') throw new Error('Aparelho não encontrado'); return e; };
  /** Token do jogador que age (o informado ou o mais perto do aparelho). */
  function actingToken(client, room, sc, dev, tokenId) {
    if (tokenId) return sc.entities[tokenId] || null;
    let best = null, bd = Infinity;
    for (const id in sc.entities) {
      const t = sc.entities[id];
      if (t?.kind !== 'token' || !ownsEntity(client, room, t) || isDead(room, t)) continue;
      const d = dist3(t.position, dev.position);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }

  handlers['temp.device'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const dev = deviceOf(sc, msg.id);
    const gm = isGM(client);
    let how = 'gm';
    if (!gm) {
      if (dev.hidden) throw new Error('Aparelho não encontrado');
      if (msg.cfg) throw new Error('Só o mestre configura o aparelho (raio, potência, controle).');
      how = canOperate(client, room, msg.sceneId, sc, actingToken(client, room, sc, dev, msg.tokenId), dev);
    }
    const it = dev.interact || {};
    const heater = it.device === 'heater';
    const ch = {};
    // V9 (1.5d): sem energia no quadro/disjuntor/gerador o aparelho não liga (o servidor decide; o controle remoto também passa por aqui)
    if (msg.on && it.state !== 'on' && api.climatePowered && !api.climatePowered(sc, dev)) throw new Error(`⚡ Sem energia: ${heater ? 'o aquecedor' : 'o ar-condicionado'} não liga. Religue o disjuntor, o quadro ou o gerador.`);
    if ('on' in msg) ch['interact.state'] = msg.on ? 'on' : 'off';
    if (msg.set != null) ch['interact.set'] = Math.round(clampN(msg.set, DEVICE_SET.min, DEVICE_SET.max, DEVICE_SET[heater ? 'heater' : 'ac']) * 2) / 2;
    if (msg.mode && !heater) { if (!['cool', 'heat', 'fan'].includes(msg.mode)) throw new Error('Modo inválido'); ch['interact.mode'] = msg.mode; }
    if (gm && msg.cfg && typeof msg.cfg === 'object') {
      const c = msg.cfg;
      if ('radius' in c) ch['interact.radius'] = c.radius == null ? null : clampN(c.radius, 0.5, 30, 6);
      if ('power' in c) ch['interact.power'] = c.power == null ? null : clampN(c.power, 1, 40, 12);
      if ('remote' in c) ch['interact.remote'] = !!c.remote;
      if ('set' in c) ch['interact.set'] = clampN(c.set, DEVICE_SET.min, DEVICE_SET.max, 20);
    }
    if (!Object.keys(ch).length) return { ok: true, how };
    applyEntityChanges(client, room, msg.sceneId, dev, ch);
    if (how === 'remote') fx(room, msg.sceneId, { type: 'temp.remote', id: dev.id, by: client.user?.id });
    return { ok: true, how, state: dev.interact?.state };
  };

  // E / duplo clique / interact
  interactHooks.climate = (e, action, value, gm, ctx) => {
    if (!['toggle', 'on', 'off'].includes(action)) return null;
    const room = ctx?.room, sc = room?.state.scenes[ctx.sceneId];
    if (!gm && room && sc) canOperate(ctx.client, room, ctx.sceneId, sc, actingToken(ctx.client, room, sc, e, null), e);
    const on = action === 'on' ? true : action === 'off' ? false : e.interact?.state !== 'on';
    if ((e.interact?.state === 'on') === on) return { changes: null, result: on ? 'on' : 'off' };
    // V9 (1.5d): ligar sem energia é recusado (mensagem em pt-BR; o cliente mostra como aviso)
    if (on && room && sc && api.climatePowered && !api.climatePowered(sc, e)) throw new Error(`⚡ Sem energia: ${e.interact?.device === 'heater' ? 'o aquecedor' : 'o ar-condicionado'} não liga. Religue o disjuntor, o quadro ou o gerador.`);
    return { changes: { 'interact.state': on ? 'on' : 'off' }, result: on ? 'on' : 'off' };
  };

  // ---------------------------------------------------------------- roupas (vestir/tirar)
  handlers['temp.wear'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este personagem');
    if (!isGM(client) && isDead(room, tok)) throw new Error('☠️ Personagem morto não troca de roupa.');
    const items = api.inventory?.get(room, msg.sceneId, tok.id)?.items || [];
    const it = items.find(x => x.id === msg.itemId);
    if (!it) throw new Error('O item não está na mochila deste personagem');
    const cfg = cfgOf(room);
    if (msg.on && !isClothing(cfg, it) && !isGM(client)) throw new Error('Isto não é uma roupa');
    let worn = (Array.isArray(tok.worn) ? tok.worn : []).filter(id => items.some(x => x.id === id));
    const had = worn.includes(it.id);
    if (msg.on && !had) { if (worn.length >= 16) throw new Error('Roupas demais ao mesmo tempo'); worn = [...worn, it.id]; }
    if (!msg.on) worn = worn.filter(id => id !== it.id);
    applyEntityChanges(client, room, msg.sceneId, tok, { worn: worn.length ? worn : null });
    if (!!msg.on !== had) emote(room, tok, msg.on ? `🧥 vestiu ${it.name}.` : `👕 tirou ${it.name}.`);
    return { ok: true, worn };
  };

  // ---------------------------------------------------------------- mestre: ajuste por token e resistência
  handlers['temp.token'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const ids = [...new Set((Array.isArray(msg.tokenIds) ? msg.tokenIds : [msg.tokenId]).filter(x => typeof x === 'string'))].slice(0, 80);
    for (const id of ids) {
      const tok = sc.entities[id];
      if (tok?.kind !== 'token') continue;
      const ch = {};
      if ('thermal' in msg) {
        const t = msg.thermal;
        ch.thermal = t && typeof t === 'object' && (Number(t.cold) || Number(t.heat) || t.immune) ? { cold: clampN(t.cold, -40, 40, 0), heat: clampN(t.heat, -40, 40, 0), immune: !!t.immune } : null;
      }
      if (msg.clearBuff) ch.tbuff = null;
      if (msg.buff && typeof msg.buff === 'object') {
        const nb = { ...(tok.tbuff || {}) };
        for (const k of ['cold', 'heat']) {
          const b = msg.buff[k];
          if (b === null) delete nb[k];
          else if (b && typeof b === 'object') nb[k] = { v: clampN(b.v, 0, 40, 5), u: Date.now() + Math.round(clampN(b.min, 0.1, 600, 5) * 60000) };
        }
        ch.tbuff = Object.keys(nb).length ? nb : null;
      }
      if (Object.keys(ch).length) applyEntityChanges(client, room, msg.sceneId, tok, ch);
    }
    return { ok: true };
  };

  handlers['temp.info'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este personagem');
    const info = feltOf(room, msg.sceneId, sc, tok);
    if (!isGM(client)) info.sources = info.sources.map(s => ({ kind: s.kind, d: s.d, eff: s.eff, name: sc.entities[s.id]?.hidden ? '' : s.name }));
    return { ok: true, info, values: { cold: tok.needs?.cold ?? 0, heat: tok.needs?.heat ?? 0 } };
  };

  // ---------------------------------------------------------------- mestre: configuração da mesa
  handlers['temp.cfg'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre configura a temperatura');
    const cur = room.state.settings.temperature && typeof room.state.settings.temperature === 'object' ? room.state.settings.temperature : {};
    const ch = msg.changes && typeof msg.changes === 'object' ? msg.changes : {};
    const next = { ...cur };
    for (const k of Object.keys(TEMP_DEFAULT)) if (k in ch) next[k] = typeof TEMP_DEFAULT[k] === 'boolean' ? !!ch[k] : clampN(ch[k], -100, 10000, TEMP_DEFAULT[k]);
    if ('clothes' in ch) next.clothes = Array.isArray(ch.clothes) ? ch.clothes.slice(0, 80).map(cleanClothRule).filter(Boolean) : undefined;
    if (ch.sources && typeof ch.sources === 'object') {
      next.sources = { ...(cur.sources || {}) };
      for (const [id, v] of Object.entries(ch.sources)) {
        if (!SOURCE_TYPES[id]) continue;
        if (v === null) { delete next.sources[id]; continue; }
        if (typeof v !== 'object') continue;
        const o = { ...(next.sources[id] || {}) };
        if ('power' in v) o.power = clampN(v.power, -40, 60, SOURCE_TYPES[id].power);
        if ('radius' in v) o.radius = clampN(v.radius, 0.5, 30, SOURCE_TYPES[id].radius);
        if ('melt' in v) o.melt = clampN(v.melt, 0.2, 20, SOURCE_TYPES[id].melt);
        next.sources[id] = o;
      }
    }
    if (next.clothes === undefined) delete next.clothes;
    room.state.settings.temperature = next;
    scheduleSave(room);
    broadcast(room, { t: 'room.updated', name: room.state.name, settings: room.state.settings });
    return { ok: true, cfg: next };
  };

  // ---------------------------------------------------------------- guardas: jogador não escreve temperatura
  messageGuards.push((client, room, msg) => {
    if (!room || msg.t !== 'entity.update' || isGM(client)) return;
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) return;
    const list = msg.updates || [{ id: msg.id, changes: msg.changes }];
    for (const u of list) {
      const c = u?.changes;
      if (!c || typeof c !== 'object') continue;
      const e = sc.entities[u.id];
      if (!e) continue;
      const keys = Object.keys(c).map(k => k.split('.')[0]);
      if (keys.some(k => GUARDED.includes(k))) throw new Error('🔒 Só o mestre muda temperatura, roupas vestidas e resistências.');
      if (e.kind === 'prop' && e.interact?.type === 'climate' && keys.includes('interact')) throw new Error('🔒 Use o aparelho (ou o controle remoto) para mudar a temperatura.');
    }
  });

  // ---------------------------------------------------------------- API para outros módulos e testes
  api.temperature = {
    cfg: cfgOf, feltOf: (room, sceneId, tok) => feltOf(room, sceneId, sceneOf(room, sceneId), tok), info: id => lastInfo.get(id) || null,
    tick: tickRoom, world: (room, sceneId) => worldOf(room, sceneId, sceneOf(room, sceneId)),
  };
}
