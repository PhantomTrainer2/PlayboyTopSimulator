// Pacote K — Regras: app.rules.skill / check / wants (contrato V4 §3.2).
// O teste rola de verdade com os dados 3D, aparece no chat como uma rolagem normal (com "Sucesso/Falha")
// e devolve o resultado para quem chamou decidir o que acontece — nada fica travado esperando.
import { rollFormula } from '../shared/formula.js';
import { uid, randomDie } from '../core/util.js';
import { h } from '../ui/dom.js';
import { ACTIONS, KEYS, rulesConfig } from './config.js';
import { resolveSkill } from './systems.js';

const DEDUPE_MS = 1500;
const COC_LEVELS = ['Falha', 'Sucesso', 'Sucesso difícil', 'Sucesso extremo', 'Sucesso crítico'];

/** CD (escala d20) → dificuldade do Chamado de Cthulhu: 1 normal, 2 difícil, 3 extrema. */
export function cocDifficulty(dc) { return dc >= 23 ? 3 : dc >= 18 ? 2 : 1; }

export function createRules(app) {
  const recent = new Map(); // "token|ação" → { promise, at, result }

  const cfg = () => rulesConfig(app);

  function wants(action) {
    const c = cfg();
    if (!c.on) return false;
    const a = c.actions[action];
    return a ? !!a.on : true; // ação desconhecida (pacote novo): segue a chave geral
  }

  function actorOf(tokenId) {
    const st = app.store;
    const tok = st.entity(tokenId);
    if (!tok || tok.kind !== 'token' || !tok.actorId) return { tok, actor: null };
    const actor = st.actor(tok.actorId);
    return { tok, actor: actor && !actor.stub ? actor : null };
  }

  /** { mod, value, label, kind, formula, … } | null — mod = bônus equivalente num d20. */
  function skill(tokenId, key) {
    const { actor } = actorOf(tokenId);
    if (!actor) return null;
    const r = resolveSkill(app, actor, key);
    if (!r) return null;
    return { mod: r.mod, value: r.value, label: r.label, kind: r.kind, formula: r.formula, target: r.target, dice: r.dice ?? null, key, systemId: r.systemId };
  }

  /** CD de uma disputa contra o valor passivo de outro token (10 + bônus). null se ele não tem ficha. */
  function passiveDc(tokenId, key) {
    const s = skill(tokenId, key);
    return s ? Math.max(5, Math.round(10 + s.mod)) : null;
  }

  async function check(tokenId, key, opts = {}) {
    const c = cfg();
    const action = opts.action || null;
    const ac = action ? c.actions[action] : null;
    const useKey = (ac && ac.key) || key || ACTIONS[action]?.key || 'athletics';
    const dc = Number.isFinite(+opts.dc) && opts.dc !== null && opts.dc !== '' ? +opts.dc : (ac?.dc ?? 12);
    const skip = reason => ({ ok: true, skipped: true, reason, total: null, natural: null, dc, key: useKey });
    const { tok, actor } = actorOf(tokenId);
    if (!tok) return skip('fora de cena');
    if (!opts.force && (action ? !wants(action) : !c.on)) return skip('teste desligado');
    if (!actor) return skip('sem ficha');
    const res = resolveSkill(app, actor, useKey);
    if (!res) return skip('perícia não encontrada');
    const dk = tokenId + '|' + (action || useKey);
    const prev = recent.get(dk);
    if (prev && (prev.promise || performance.now() - prev.at < DEDUPE_MS)) return prev.promise || prev.result;
    const entry = { promise: null, at: 0, result: null };
    recent.set(dk, entry);
    entry.promise = (async () => {
      try { return await runCheck(tok, actor, res, { ...opts, action, dc, key: useKey, mode: opts.mode || c.mode, who: opts.auto || app.store.isGM ? 'auto' : c.who }); }
      catch (err) { console.warn('[regras] teste falhou', err); return skip('erro: ' + (err?.message || err)); }
    })();
    const result = await entry.promise;
    entry.result = result; entry.at = performance.now(); entry.promise = null;
    return result;
  }

  async function runCheck(tok, actor, res, o) {
    const actLabel = o.action ? (ACTIONS[o.action]?.label || o.action) : null;
    const title = o.label || actLabel || KEYS[o.key] || o.key;
    const reqLevel = res.kind === 'percent' ? cocDifficulty(o.dc) : 0;
    const dcText = res.kind === 'percent' ? ['', 'normal', 'difícil', 'extrema'][reqLevel] : `CD ${o.dc}`;
    if (o.who === 'click') {
      const go = await askToRoll(tok, `${res.label}`, title, dcText);
      if (!go) return { ok: false, cancelled: true, skipped: false, total: null, natural: null, dc: o.dc, key: o.key, label: res.label };
    }
    const flavor = `🎲 ${title}: ${res.label} (${res.kind === 'percent' ? 'dificuldade ' + dcText : dcText})`;
    const r = await rollAndPost(tok, actor, res, { flavor, mode: o.mode, dc: o.dc, reqLevel, action: o.action, key: o.key });
    if (o.float !== false && cfg().showFloat) floatResult(tok, r.ok, r.crit, r.fumble, o.mode);
    return r;
  }

  // ---------------------------------------------------------------- rolagem (igual ao app.rollFormula, com o resultado do teste)
  async function rollAndPost(tok, actor, res, { flavor, mode, dc, reqLevel, action, key }) {
    const anims = [];
    const use3D = app.settings?.dice3d !== false && mode !== 'blind' && !!app.dice;
    const roller = async requests => {
      const flat = [];
      for (const r of requests) for (let i = 0; i < r.count; i++) flat.push({ sides: r.sides });
      let values;
      if (use3D && flat.length) {
        const sim = app.dice.simulate(flat);
        values = sim.values;
        if (sim.anim) anims.push(sim.anim);
      } else values = flat.map(f => randomDie(f.sides));
      const out = [];
      let k = 0;
      for (const r of requests) { out.push(values.slice(k, k + r.count)); k += r.count; }
      return out;
    };
    const result = await rollFormula(String(res.formula), res.data, { roller, vars: res.vars });
    result.id = uid('roll');
    result.flavor = flavor;
    const natural = naturalOf(result);
    let ok, crit = !!result.isCrit, fumble = !!result.isFumble, label;
    if (res.kind === 'percent') {
      const v = res.target;
      const t = result.total;
      let level;
      if (t === 1) level = 4;
      else if (t >= 100 || (v < 50 && t >= 96)) level = -1;
      else if (t <= Math.floor(v / 5)) level = 3;
      else if (t <= Math.floor(v / 2)) level = 2;
      else if (t <= v) level = 1;
      else level = 0;
      ok = level >= reqLevel;
      crit = level === 4; fumble = level === -1;
      label = `${ok ? '✅' : '❌'} ${level < 0 ? 'Desastre' : COC_LEVELS[level]}${reqLevel > 1 ? ` (precisava de ${COC_LEVELS[reqLevel].toLowerCase()})` : ''}`;
    } else {
      ok = result.total >= dc;
      label = `${ok ? '✅ Sucesso' : '❌ Falha'} (CD ${dc})${crit ? ' — 20 natural!' : fumble ? ' — 1 natural' : ''}`;
    }
    result.outcome = { label, success: ok };
    result.rules = { action: action || null, key, dc, ok, tokenId: tok.id };
    const theme = app.store.user?.diceTheme || 'classic';
    const playP = anims.length && app.playDiceAnim ? app.playDiceAnim(anims, theme) : null;
    if (playP && app.chat?.reveal) app.chat.reveal.set(result.id, playP);
    const speaker = app.speakerFor ? app.speakerFor(actor.id, tok.id) : { name: tok.name };
    let ack = null;
    try { ack = await app.postChat({ type: 'roll', roll: slim(result), flavor, speaker, rollMode: mode, anim: anims.length ? anims : null }); }
    catch (err) { console.warn('[regras] chat', err); }
    if (playP) {
      await Promise.race([playP, new Promise(r => setTimeout(r, 2600))]);
      app.chat?.reveal?.delete(result.id);
    }
    return { ok, skipped: false, total: result.total, natural, dc, key, label: res.label, crit, fumble, kind: res.kind, rollId: ack?.id || null, outcome: label };
  }

  function naturalOf(r) {
    for (const t of r.terms || []) {
      if (!t.results?.length || !(t.sides === 20 || t.sides === 100)) continue;
      const kept = t.results.find(d => d.kept !== false) || t.results[0];
      return kept.value;
    }
    return null;
  }

  function slim(r) {
    return {
      id: r.id, formula: r.formula, total: r.total, breakdown: r.breakdown, expanded: r.expanded, isCrit: r.isCrit, isFumble: r.isFumble, flavor: r.flavor, outcome: r.outcome, rules: r.rules,
      terms: (r.terms || []).filter(t => t.results?.length).map(t => ({ notation: t.notation, sides: t.sides, label: t.label, subtotal: t.subtotal, results: t.results.map(d => ({ value: d.value, kept: d.kept, exploded: d.exploded, crit: d.crit, fumble: d.fumble })) })),
    };
  }

  // ---------------------------------------------------------------- resultado sobre o token
  function floatResult(tok, ok, crit, fumble, mode) {
    const v = app.scenes?.view(tok.id);
    const p = v?.displayPos ? v.displayPos.toArray() : tok.position;
    if (!p) return;
    const fx = { type: 'float', position: [p[0], p[1] + (tok.size?.[1] ?? 1.6) + 0.55, p[2]], text: ok ? (crit ? '✨ Sucesso!' : '✔ Sucesso') : (fumble ? '💀 Falhou feio' : '✖ Falhou'), color: ok ? '#4dff88' : '#ff5d5d' };
    // oculta: só quem rolou vê o balão · às cegas: só o mestre sabe (quem rolou não vê nada)
    if (mode === 'public') app.playFx(fx);
    else if (mode === 'gm' || app.store.isGM) app._playFxLocal?.(fx, { local: true });
  }

  // ---------------------------------------------------------------- "o jogador clica para rolar"
  let tray = null;
  function askToRoll(tok, skillLabel, title, dcText) {
    if (!tray) { tray = h('div.rules-ask-tray'); document.body.append(tray); }
    return new Promise(resolve => {
      let done = false;
      const finish = v => { if (done) return; done = true; clearTimeout(timer); card.classList.add('out'); setTimeout(() => card.remove(), 220); resolve(v); };
      const card = h('div.rules-ask',
        h('div.rules-ask-title', `🎲 ${title}`),
        h('div.rules-ask-sub', `${tok.name || 'Token'} — ${skillLabel} (${dcText})`),
        h('div.rules-ask-btns',
          h('button.primary', { onclick: () => finish(true) }, '🎲 Rolar'),
          h('button', { onclick: () => finish(false) }, 'Desistir')),
      );
      const timer = setTimeout(() => finish(false), 25000);
      tray.append(card);
      setTimeout(() => card.querySelector('button.primary')?.focus(), 30);
    });
  }

  return { wants, skill, check, passiveDc, config: cfg, ACTIONS, KEYS };
}
