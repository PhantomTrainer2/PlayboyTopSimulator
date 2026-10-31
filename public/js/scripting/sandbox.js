// Host do sandbox de automação: executa macros e scripts de eventos em Web Workers isolados,
// expõe uma API segura (vtt.*) e dispara eventos onTokenMove, onInteract, onDiceRoll, onAreaEnter...
import { Emitter } from '../core/events.js';
import { getPath, uid } from '../core/util.js';
import { createEntity, sceneDistance } from '../shared/entities.js';
import { evaluate } from '../shared/formula.js';

export const SCRIPT_EVENTS = [
  { id: 'onTokenMove', label: 'Token se moveu' },
  { id: 'onInteract', label: 'Interação (porta, baú, alavanca...)' },
  { id: 'onDiceRoll', label: 'Rolagem de dados' },
  { id: 'onAreaEnter', label: 'Token entrou numa zona' },
  { id: 'onAreaLeave', label: 'Token saiu de uma zona' },
  { id: 'onTurnStart', label: 'Início de turno (combate)' },
  { id: 'onRoundStart', label: 'Nova rodada (combate)' },
];

const RUN_TIMEOUT = 20000;

export class ScriptHost extends Emitter {
  constructor(app) {
    super();
    this.app = app;
    this.runs = new Map();
    this.zoneOccupancy = new Map(); // tokenId → Set(zoneId)
    this._bindEvents();
  }

  get store() { return this.app.store; }
  get scenes() { return this.app.scenes; }

  // ---------------------------------------------------------------- execução
  run(code, context = {}, { name = 'script', timeout = RUN_TIMEOUT } = {}) {
    return new Promise((resolve, reject) => {
      let worker;
      try { worker = new Worker('/js/scripting/worker.js'); }
      catch (e) { reject(new Error('Não foi possível iniciar o sandbox: ' + e.message)); return; }
      const runId = uid('run');
      const timer = setTimeout(() => finish(false, null, `Tempo limite excedido (${timeout / 1000}s) em "${name}"`), timeout);
      const finish = (ok, value, error) => {
        clearTimeout(timer);
        worker.terminate();
        this.runs.delete(runId);
        if (ok) resolve(value);
        else { this.app.toast?.(`⚠️ ${name}: ${error}`, 'error'); reject(new Error(error)); }
      };
      this.runs.set(runId, { worker, context, name });
      worker.onmessage = async ev => {
        const m = ev.data;
        if (m.type === 'call') {
          try {
            const value = await this._call(m.method, m.args || [], context);
            worker.postMessage({ type: 'result', id: m.id, ok: true, value: value === undefined ? null : JSON.parse(JSON.stringify(value)) });
          } catch (e) {
            worker.postMessage({ type: 'result', id: m.id, ok: false, error: e.message || String(e) });
          }
        } else if (m.type === 'log') {
          console.log(`[${name}]`, ...m.args);
        } else if (m.type === 'done') {
          finish(m.ok, m.value, m.error);
        }
      };
      worker.onerror = e => finish(false, null, e.message || 'Erro no script');
      worker.postMessage({ type: 'run', runId, code, context: this._serializeContext(context) });
    });
  }

  _serializeContext(c) {
    const out = { event: c.event || {}, args: c.args || {} };
    if (c.actorId) out.actor = this._actorInfo(c.actorId);
    if (c.tokenId) out.token = this._tokenInfo(c.tokenId);
    return JSON.parse(JSON.stringify(out));
  }

  /** Executa uma macro salva (botão da barra ou ficha). */
  runMacro(macro, extra = {}) {
    const sp = this.app.speaker();
    return this.run(macro.code, { actorId: extra.actorId || sp.actorId, tokenId: extra.tokenId || sp.tokenId, args: extra.args, event: { type: 'macro', macroId: macro.id } }, { name: macro.name });
  }

  // ---------------------------------------------------------------- utilidades da API
  _tokenInfo(id) {
    const e = this.store.entity(id);
    if (!e || e.kind !== 'token') return null;
    const v = this.scenes.view(id);
    return { id: e.id, name: e.name, actorId: e.actorId, position: v ? v.displayPos.toArray() : e.position, disposition: e.disposition, hidden: !!e.hidden, effects: this.scenes.getEffects(e).map(f => ({ conditionId: f.conditionId, rounds: f.rounds })), supernatural: !!e.supernatural };
  }
  _actorInfo(id) {
    const a = this.store.actor(id);
    if (!a || a.stub) return a ? { id: a.id, name: a.name, stub: true } : null;
    return { id: a.id, name: a.name, type: a.type, systemId: a.systemId, data: this.scenes.getActorData(a), effects: a.effects || [] };
  }
  _resolveActorId(ref) {
    if (!ref) return null;
    if (this.store.actor(ref)) return ref;
    const e = this.store.entity(ref);
    return e?.actorId || null;
  }
  _pos(at) {
    if (!at) return null;
    if (Array.isArray(at)) return at;
    const v = this.scenes.view(at);
    if (v) return (v.displayPos || v.root.position).toArray().map((n, i) => (i === 1 ? n + 1 : n));
    return null;
  }

  async _call(method, args, ctx) {
    const st = this.store;
    const app = this.app;
    switch (method) {
      case 'roll': {
        const [formula, opts = {}] = args;
        const actorId = this._resolveActorId(opts.actor) || ctx.actorId;
        const r = await app.rollFormula(formula, { actorId, flavor: opts.flavor, rollMode: opts.rollMode, vars: opts.vars, silent: opts.silent });
        return { total: r.total, formula: r.formula, breakdown: r.breakdown, isCrit: r.isCrit, isFumble: r.isFumble, terms: r.terms };
      }
      case 'chat': { const [text, opts = {}] = args; await app.postChat({ type: opts.emote ? 'emote' : 'text', text: String(text), whisper: opts.whisper, speaker: app.speakerFor(ctx.actorId, ctx.tokenId) }); return true; }
      case 'notify': app.toast(String(args[0] ?? ''), args[1] || 'info'); return true;
      case 'getActor': return this._actorInfo(this._resolveActorId(args[0]) || ctx.actorId);
      case 'getToken': return this._tokenInfo(args[0] || ctx.tokenId);
      case 'getTokens': return Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token').map(e => this._tokenInfo(e.id));
      case 'getEntity': { const e = st.entity(args[0]); return e ? JSON.parse(JSON.stringify(e)) : null; }
      case 'targets': return app.interaction.myTargets().map(id => this._tokenInfo(id)).filter(Boolean);
      case 'selected': return [...app.interaction.selected].map(id => this._tokenInfo(id)).filter(Boolean);
      case 'speaker': return { actor: this._actorInfo(ctx.actorId), token: this._tokenInfo(ctx.tokenId) };
      case 'setTargets': app.interaction.setTargets(args[0] || []); return true;
      case 'getScene': { const s = st.scene; return s ? { id: s.id, name: s.name, grid: s.grid, environment: s.environment, weather: s.weather } : null; }
      case 'updateActor': { const id = this._resolveActorId(args[0]); await st.updateActor(id, args[1] || {}); return true; }
      case 'updateToken': await st.updateEntity(args[0], args[1] || {}); return true;
      case 'moveToken': await st.moveToken(args[0], args[1]); return true;
      case 'damage':
      case 'heal': {
        const [ref, amount, resource] = args;
        const r = await app.applyDamage(ref, method === 'heal' ? -Math.abs(Number(amount) || 0) : Math.abs(Number(amount) || 0), resource);
        return r;
      }
      case 'spend': {
        const [resource, amount, ref] = args;
        return app.spendResource(this._resolveActorId(ref) || ctx.actorId, resource, Number(amount) || 0);
      }
      case 'applyCondition': { const [ref, conditionId, rounds] = args; await app.applyCondition(ref, conditionId, rounds); return true; }
      case 'removeCondition': { const [ref, conditionId] = args; await app.removeCondition(ref, conditionId); return true; }
      case 'playSound': { const [name, opts = {}] = args; app.playFx({ type: 'sound', name, position: this._pos(opts.at), volume: opts.volume }); return true; }
      case 'vfx': { const [type, opts = {}] = args; app.playFx({ type: 'vfx', vfx: type, position: this._pos(opts.at || ctx.tokenId), target: this._pos(opts.to), color: opts.color, scale: opts.scale, duration: opts.duration }); return true; }
      case 'playAnimation': await st.updateEntity(args[0], { anim: { name: args[1], t: Date.now() } }); return true;
      case 'setDoor': {
        const [id, state] = args;
        if (st.isGM) await st.updateEntity(id, { state });
        else await st.interact(id, 'toggle');
        return true;
      }
      case 'setLight': await st.updateEntity(args[0], args[1] || {}); return true;
      case 'interact': return st.interact(args[0], args[1] || 'toggle', args[2]);
      case 'createEntity': { const ent = createEntity(args[0], args[1] || {}); const r = await st.createEntity(ent); return r.ids[0]; }
      case 'deleteEntity': await st.deleteEntities([args[0]]); return true;
      case 'tokensInTemplate': {
        const v = this.scenes.view(args[0]);
        if (!v || !v.contains) return [];
        return app.interaction.tokensInTemplate(v).map(e => this._tokenInfo(e.id));
      }
      case 'tokensInArea': {
        const spec = args[0] || {};
        const center = this._pos(spec.at) || spec.position || [0, 0, 0];
        const radius = Number(spec.radius) || 3;
        return this.scenes.tokens().filter(v => v.displayPos.distanceTo({ x: center[0], y: v.displayPos.y, z: center[2] }) <= radius).map(v => this._tokenInfo(v.e.id));
      }
      case 'focusCamera': { const p = this._pos(args[0]); if (p) app.cameras.focusOn(p); return true; }
      case 'evaluate': {
        const a = this._actorInfo(this._resolveActorId(args[1]) || ctx.actorId);
        return evaluate(String(args[0]), a?.data || {}, args[2] || {});
      }
      case 'distance': {
        const a = this._pos(args[0]), b = this._pos(args[1]);
        if (!a || !b) return null;
        return sceneDistance(st.scene, a[0], a[2], b[0], b[2]);
      }
      // ---- busca por nome (scripts não precisam de IDs)
      case 'find': case 'findAll': {
        const [query, kind] = args;
        const q = String(query || '').toLowerCase();
        const list = Object.values(st.scene?.entities || {}).filter(e => (!kind || e.kind === kind) && (!q || e.id === query || (e.name || '').toLowerCase() === q || (e.name || '').toLowerCase().includes(q)));
        const info = e => ({ id: e.id, kind: e.kind, name: e.name, position: e.position || (e.a ? [e.a[0], 0, e.a[1]] : null), state: e.state ?? e.interact?.state ?? null, hidden: !!e.hidden });
        list.sort((a, b) => ((b.name || '').toLowerCase() === q) - ((a.name || '').toLowerCase() === q));
        return method === 'find' ? (list[0] ? info(list[0]) : null) : list.map(info);
      }
      // ---- ambiente da cena (mestre)
      case 'setWeather': {
        const [type = 'none', intensity = 0.6] = args;
        await st.updateScene(st.viewSceneId, { 'weather.type': type, 'weather.intensity': Number(intensity) });
        return true;
      }
      case 'setSky': {
        const { skyPresetChanges } = await import('../ui/panels/scenePanel.js');
        await st.updateScene(st.viewSceneId, skyPresetChanges(String(args[0] || 'auto'), st.scene));
        return true;
      }
      case 'setTime': await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ((Number(args[0]) % 24) + 24) % 24 }); return true;
      case 'setFilter': await st.updateScene(st.viewSceneId, { 'grade.filter': String(args[0] || 'none') }); return true;
      // ---- efeitos sincronizados para todos
      case 'impact': app.playFx({ type: 'impact', strength: Number(args[0]) || 1, ms: Number(args[1]) || 90 }); return true;
      case 'shake': app.playFx({ type: 'shake', amount: Number(args[0]) || 0.3, duration: Number(args[1]) || 0.6 }); return true;
      case 'floatText': { const [at, text, color] = args; const p = this._pos(at); if (p) app.playFx({ type: 'float', position: p, text: String(text), color: color || '#ffffff' }); return true; }
      case 'damageFx': {
        const [at, damageType = 'cortante', opts = {}] = args;
        const p = this._pos(at);
        if (!p) return false;
        if (app.fxHandlers.has('damage')) app.playFx({ type: 'damage', damageType, position: p, scale: opts.scale });
        else app.playFx({ type: 'vfx', vfx: { cortante: 'slash', concussao: 'smoke', perfurante: 'blood', fogo: 'fire', gelo: 'frost', eletrico: 'lightning', acido: 'poison', necrotico: 'darkness', radiante: 'sparkles' }[damageType] || 'blood', position: p });
        return true;
      }
      // ---- objetos
      case 'lights': {
        const [query, on] = args;
        const ids = query ? (Array.isArray(query) ? query : Object.values(st.scene?.entities || {}).filter(e => e.kind === 'light' && (e.id === query || (e.name || '').toLowerCase().includes(String(query).toLowerCase()))).map(e => e.id))
          : Object.values(st.scene?.entities || {}).filter(e => e.kind === 'light').map(e => e.id);
        for (const id of ids) await st.interact(id, on === undefined ? 'toggle' : on ? 'on' : 'off');
        return ids.length;
      }
      case 'wall': return st.interact(args[0], args[1] || 'toggle', args[2]);
      case 'giveItem': {
        const [ref, item = {}] = args;
        const id = this._resolveActorId(ref) || ctx.actorId;
        const a = st.actor(id);
        if (!a || a.stub) throw new Error('Ficha não encontrada');
        const { inventoryPath } = await import('../ui/chest.js');
        const path = inventoryPath(app, a);
        const cur = getPath(a.data || {}, path);
        const list = Array.isArray(cur) ? JSON.parse(JSON.stringify(cur)) : [];
        const qtd = Number(item.qtd ?? item.qty ?? 1) || 1;
        const same = list.find(x => x && x.name === item.name && typeof x.qtd === 'number');
        if (same) same.qtd += qtd; else list.push({ ...item, id: uid('i'), name: String(item.name || 'Item'), qtd });
        await st.updateActor(id, { ['data.' + path]: list });
        return true;
      }
      case 'spawnToken': {
        const [ref, at] = args;
        const id = this._resolveActorId(ref) || Object.values(st.state.actors).find(a => (a.name || '').toLowerCase() === String(ref).toLowerCase())?.id;
        if (!id) throw new Error('Ficha não encontrada: ' + ref);
        const before = new Set(Object.keys(st.scene?.entities || {}));
        await app.spawnActorToken(id, this._pos(at) || app.cameras.target.toArray());
        return Object.keys(st.scene?.entities || {}).find(k => !before.has(k)) || null;
      }
      case 'cinematic': app.cinematicOTS(args[0], !!args[1]); return true;
      case 'releaseCameras': if (st.isGM) await app.socket.request('director.play', { everyone: true, cmd: { type: 'release' } }); return true;
      case 'rollSave': {
        const [ref, kind = 'reflex', dc = 12] = args;
        const actorId = this._resolveActorId(ref) || ctx.actorId;
        const a = st.actor(actorId);
        if (!a || a.stub) throw new Error('Ficha não encontrada');
        const save = pickSystemSave(st.system(a.systemId), kind);
        if (!save) throw new Error('Este sistema não tem resistência "' + kind + '"');
        const r = await app.rollFormula(save.formula, { actorId, flavor: `${save.label} (CD ${dc})` });
        const under = save.target ? Number(evaluate(save.target, this.scenes.getActorData(a))) : null;
        return { total: r.total, success: under != null ? r.total <= under : r.total >= Number(dc), label: save.label };
      }
      default: throw new Error('Função desconhecida: vtt.' + method);
    }
  }

  // ---------------------------------------------------------------- eventos
  _scriptsFor(event, entityId = null) {
    if (!this.store.isAutomationHost) return [];
    return Object.values(this.store.state.scripts || {}).filter(s => s.enabled !== false && s.event === event && (!s.entityId || s.entityId === entityId));
  }

  fire(event, data, entityId = null) {
    for (const s of this._scriptsFor(event, entityId)) {
      this.run(s.code, { event: { type: event, ...data }, actorId: data.actorId, tokenId: data.tokenId }, { name: s.name }).catch(() => { });
    }
  }

  _bindEvents() {
    const st = this.store;
    st.on('entity.updated', (sid, e, changes, msg, before) => {
      if (sid !== st.viewSceneId || e.kind !== 'token' || !msg?.moved) return;
      const from = msg.from || before?.position;
      this.fire('onTokenMove', { tokenId: e.id, actorId: e.actorId, from, to: e.position, by: msg.by }, e.id);
      this._checkZones(e, from);
    });
    st.on('interact', m => {
      if (m.sceneId !== st.viewSceneId) return;
      const e = st.entity(m.entityId);
      this.fire('onInteract', { entityId: m.entityId, kind: e?.kind, action: m.action, result: m.result, by: m.by, state: e?.state ?? e?.interact?.state }, m.entityId);
    });
    st.on('chat.message', msg => {
      if (!msg.roll) return;
      this.fire('onDiceRoll', { formula: msg.roll.formula, total: msg.roll.total, isCrit: msg.roll.isCrit, isFumble: msg.roll.isFumble, flavor: msg.flavor, actorId: msg.speaker?.actorId, tokenId: msg.speaker?.tokenId, by: msg.userId });
    });
    st.on('combat', (c, prev, m) => {
      if (!m?.turnChanged || !c.active) return;
      const cur = c.combatants[c.turn];
      if (prev && c.round !== prev.round) this.fire('onRoundStart', { round: c.round });
      if (cur) this.fire('onTurnStart', { round: c.round, combatantId: cur.id, tokenId: cur.tokenId, actorId: cur.actorId }, cur.tokenId);
    });
  }

  /** Detecta entrada/saída de zonas e armadilhas (executa apenas no host de automação). */
  _checkZones(token, from) {
    const zones = this.scenes.viewsOf('zone');
    const prevSet = this.zoneOccupancy.get(token.id) || new Set();
    if (!this.zoneOccupancy.has(token.id) && from) {
      for (const z of zones) if (z.contains(from)) prevSet.add(z.e.id);
    }
    const now = new Set();
    for (const z of zones) if (z.contains(token.position)) now.add(z.e.id);
    this.zoneOccupancy.set(token.id, now);
    if (!this.store.isAutomationHost) return;
    for (const id of now) if (!prevSet.has(id)) {
      const z = this.scenes.view(id);
      this.fire('onAreaEnter', { zoneId: id, zoneName: z?.e.name, tokenId: token.id, actorId: token.actorId }, id);
      if (z?.e.trap?.enabled && z.e.trap.armed) this._triggerTrap(z.e, token);
    }
    for (const id of prevSet) if (!now.has(id)) {
      this.fire('onAreaLeave', { zoneId: id, tokenId: token.id, actorId: token.actorId }, id);
    }
  }

  async _triggerTrap(zone, token) {
    const t = zone.trap;
    const app = this.app;
    const pos = token.position;
    try {
      if (t.once) await this.store.updateEntity(zone.id, { 'trap.armed': false });
      if (t.sound) app.playFx({ type: 'sound', name: t.sound, position: pos });
      if (t.vfx) app.playFx({ type: 'vfx', vfx: t.vfx, position: [pos[0], pos[1] + 0.8, pos[2]] });
      let saved = false;
      const actorId = token.actorId;
      // resistência: fórmula própria ou a resistência equivalente do sistema da ficha (Reflexos/Fortitude/Vontade)
      let formula = t.saveFormula, rollUnder = null, label = '';
      const actor = this.store.actor(actorId);
      if (!formula && t.save && actor && !actor.stub) {
        const sys = this.store.system(actor.systemId);
        const save = pickSystemSave(sys, t.save);
        if (save) {
          formula = save.formula; label = save.label;
          if (save.target) { try { rollUnder = Number(evaluate(save.target, app.scenes.getActorData(actor))) || 0; } catch { rollUnder = null; } }
        }
      }
      if (formula && actorId) {
        const r = await app.rollFormula(formula, { actorId, flavor: `Teste de resistência${label ? ' (' + label + ')' : ''} — ${zone.name || 'Armadilha'}${rollUnder == null ? ` (CD ${t.dc})` : ` (≤ ${rollUnder})`}`, speakerTokenId: token.id });
        saved = rollUnder != null ? r.total <= rollUnder : r.total >= (Number(t.dc) || 0);
      }
      if (t.damage) {
        const r = await app.rollFormula(t.damage, { actorId, flavor: `Dano — ${zone.name || 'Armadilha'}${saved ? ' (metade)' : ''}`, rollMode: 'public' });
        const dmg = saved ? Math.floor(r.total / 2) : r.total;
        if (dmg > 0) await app.applyDamage(token.id, dmg);
      }
      if (t.condition && !saved) await app.applyCondition(token.id, t.condition, 3);
      await app.postChat({ type: 'system', text: `⚠️ ${token.name} ativou ${zone.name || 'uma armadilha'}!${t.message ? ' ' + t.message : ''}${saved ? ' (resistiu)' : ''}` });
    } catch (e) {
      console.warn('[armadilha]', e);
    }
  }
}

/** Encontra a resistência do sistema equivalente a reflex/fort/will (cada sistema nomeia diferente). */
export function pickSystemSave(sys, kind) {
  const saves = sys?.saves || [];
  const ids = {
    reflex: ['reflexos', 'reflexo', 'reflex', 'des', 'dex', 'destreza', 'esquivar', 'agi'],
    fort: ['fortitude', 'fort', 'con', 'constituicao', 'vig'],
    will: ['vontade', 'will', 'sab', 'wis', 'pod', 'pre', 'int'],
  }[kind] || [kind];
  for (const id of ids) { const s = saves.find(x => x.id === id); if (s) return s; }
  return saves.find(x => x.id === kind) || null;
}

export const MACRO_EXAMPLES = [
  {
    name: 'Golpe crítico (impact frame)', icon: '💥', code: `// Ataque com "impact frame" (tela pisca em alto contraste), tremor e sangue no crítico
const [alvo] = await vtt.targets();
if (!alvo) return vtt.notify('Marque um alvo (T sobre o token).');
await vtt.playAnimation(token?.id, 'attack');
const ataque = await vtt.roll('1d20 + 6', { flavor: 'Golpe em ' + alvo.name });
if (ataque.isCrit || ataque.total >= 15) {
  await vtt.wait(250);
  await vtt.impact(ataque.isCrit ? 1 : 0.5);
  await vtt.damageFx(alvo.id, 'cortante');
  const dano = await vtt.roll(ataque.isCrit ? '2d10 + 4' : '1d10 + 4', { flavor: 'Dano cortante' });
  await vtt.damage(alvo.id, dano.total);
  await vtt.floatText(alvo.id, '-' + dano.total, '#ff4444');
} else {
  await vtt.floatText(alvo.id, 'Errou!', '#cccccc');
}`,
  },
  {
    name: 'Tempestade dramática', icon: '⛈️', code: `// Muda o céu para tempestade, liga a chuva forte e solta trovões
await vtt.setSky('storm');
await vtt.setWeather('rain', 1);
for (let i = 0; i < 3; i++) {
  await vtt.wait(1500 + Math.random() * 2500);
  await vtt.playSound('thunder');
  await vtt.shake(0.15, 0.8);
}
await vtt.chat('⛈️ O céu se fecha e a tempestade desaba!');`,
  },
  {
    name: 'Anoitecer (hora + céu)', icon: '🌇', code: `// Avança o relógio do pôr do sol até a noite
for (const h of [17.5, 18.2, 18.8, 19.5, 21]) {
  await vtt.setTime(h);
  await vtt.wait(1200);
}
await vtt.lights('tocha', true); // acende as luzes com "tocha" no nome`,
  },
  {
    name: 'Flashback (filme antigo)', icon: '🎞️', code: `// Filtro de filme antigo por 20 segundos e volta ao normal
await vtt.setFilter('oldfilm');
await vtt.chat('🎞️ *Anos atrás...*');
await vtt.wait(20000);
await vtt.setFilter('none');`,
  },
  {
    name: 'Terremoto', icon: '🌋', code: `// Tremor geral: câmera de todos treme e as paredes perto tremem/racham
await vtt.playSound('rubble');
await vtt.shake(0.6, 2.5);
const paredes = await vtt.findAll('', 'wall');
for (const p of paredes.slice(0, 30)) await vtt.wall(p.id, 'shake');
for (const t of await vtt.getTokens()) await vtt.rollSave(t.id, 'reflex', 12).catch(() => {});`,
  },
  {
    name: 'Abrir passagem secreta (pelo nome)', icon: '🚪', code: `// Desenhe uma parede e dê o nome "Passagem secreta" (Propriedades → Nome)
const p = await vtt.find('Passagem secreta', 'wall');
if (!p) return vtt.notify('Nenhuma parede chamada "Passagem secreta" nesta cena.');
await vtt.wall(p.id, 'toggle');
await vtt.chat('Um rangido de pedra ecoa... uma passagem se abre!');`,
  },
  {
    name: 'Apagar / acender todas as luzes', icon: '🌑', code: `// Alterna todas as luzes da cena (blecaute)
const n = await vtt.lights(null);
await vtt.chat(n ? '🌑 As luzes piscam e se apagam...' : 'Não há luzes na cena.');`,
  },
  {
    name: 'Dar item ao personagem', icon: '🎁', code: `// Coloca um item no inventário da ficha do token selecionado (ou do alvo)
const [alvo] = await vtt.targets();
const quem = alvo?.id || token?.id;
if (!quem) return vtt.notify('Selecione um token.');
await vtt.giveItem(quem, { name: 'Poção de cura', qtd: 2, icon: '🧪', description: 'Recupera 2d4+2 PV' });
await vtt.floatText(quem, '+2 🧪', '#7cff7c');`,
  },
  {
    name: 'Câmera cinematográfica no alvo (todos)', icon: '🎬', code: `// Leva a câmera de TODOS para as costas do alvo e libera depois de 6 s
const [alvo] = await vtt.targets();
if (!alvo) return vtt.notify('Marque um alvo.');
await vtt.cinematic(alvo.id, true);
await vtt.wait(6000);
await vtt.releaseCameras();`,
  },
  {
    name: 'Invocar criatura', icon: '🌀', code: `// Abre um portal no alvo/cursor e invoca a ficha "Lobo" (crie a ficha antes)
const [alvo] = await vtt.targets();
const onde = alvo ? alvo.position : (token?.position);
await vtt.vfx('portal', { at: onde, scale: 1.5 });
await vtt.playSound('magic', { at: onde });
await vtt.wait(1200);
const id = await vtt.spawnToken('Lobo', onde);
await vtt.chat(id ? 'Um lobo surge do portal!' : 'Crie uma ficha chamada "Lobo" primeiro.');`,
  },
  {
    name: 'Raio em cadeia', icon: '⚡', code: `// Salta entre todos os alvos marcados, dano cai pela metade a cada salto
const alvos = await vtt.targets();
if (!alvos.length) return vtt.notify('Marque um ou mais alvos.');
let dano = (await vtt.roll('6d6', { flavor: 'Raio em cadeia' })).total;
let de = token?.id;
for (const a of alvos) {
  await vtt.vfx('lightning', { at: de, to: a.id });
  await vtt.playSound('thunder', { at: a.id });
  await vtt.damageFx(a.id, 'eletrico');
  await vtt.damage(a.id, dano);
  dano = Math.floor(dano / 2);
  de = a.id;
  await vtt.wait(350);
}`,
  },
  {
    name: 'Teste de resistência em grupo', icon: '🛡️', code: `// Todos os tokens selecionados rolam Reflexos (ou o equivalente do sistema) contra CD 14
const sel = await vtt.selected();
if (!sel.length) return vtt.notify('Selecione os tokens (Shift+clique).');
for (const t of sel) {
  const r = await vtt.rollSave(t.id, 'reflex', 14).catch(e => null);
  if (r) await vtt.floatText(t.id, r.success ? 'Passou' : 'Falhou', r.success ? '#7cff7c' : '#ff6b6b');
}`,
  },
  {
    name: 'Descanso curto (cura o grupo)', icon: '🏕️', code: `// Cura 1d8 de todos os tokens aliados da cena
for (const t of await vtt.getTokens()) {
  if (t.disposition !== 'friendly') continue;
  const r = await vtt.roll('1d8', { flavor: 'Descanso — ' + t.name, silent: true });
  await vtt.heal(t.id, r.total);
  await vtt.vfx('heal', { at: t.id });
}
await vtt.chat('🏕️ O grupo descansa por uma hora.');`,
  },
  {
    name: 'Ataque com dano automático', icon: '⚔️', code: `// Rola ataque contra cada alvo e aplica dano em caso de acerto
const alvos = await vtt.targets();
if (!alvos.length) return vtt.notify('Selecione um alvo (tecla T sobre o token).');
for (const alvo of alvos) {
  const ataque = await vtt.roll('1d20 + 5', { flavor: 'Ataque contra ' + alvo.name });
  if (ataque.total >= 12 || ataque.isCrit) {
    const dano = await vtt.roll(ataque.isCrit ? '2d8 + 3' : '1d8 + 3', { flavor: 'Dano' });
    await vtt.vfx('slash', { at: alvo.id });
    await vtt.playSound('hit', { at: alvo.id });
    await vtt.damage(alvo.id, dano.total);
  } else {
    await vtt.chat(alvo.name + ' esquivou!');
  }
}`,
  },
  {
    name: 'Bola de fogo (área)', icon: '🔥', code: `// Projétil até o alvo, explosão, teste coletivo e dano
const [alvo] = await vtt.targets();
if (!alvo) return vtt.notify('Marque um alvo como centro da explosão.');
await vtt.vfx('projectile', { at: token?.id, to: alvo.id, color: '#ff7a1a' });
await vtt.wait(900);
await vtt.vfx('explosion', { at: alvo.id, scale: 2 });
await vtt.playSound('explosion', { at: alvo.id });
const atingidos = await vtt.tokensInArea({ at: alvo.id, radius: 6 });
const dano = await vtt.roll('8d6', { flavor: 'Bola de fogo' });
for (const t of atingidos) await vtt.damage(t.id, dano.total);`,
  },
  {
    name: 'Cura com brilho', icon: '💚', code: `const [alvo] = await vtt.targets();
const quem = alvo ? alvo.id : token?.id;
const cura = await vtt.roll('2d4 + 2', { flavor: 'Cura' });
await vtt.vfx('heal', { at: quem });
await vtt.playSound('heal', { at: quem });
await vtt.heal(quem, cura.total);`,
  },
  {
    name: 'Envenenar alvo (3 rodadas)', icon: '🧪', code: `for (const alvo of await vtt.targets()) {
  await vtt.applyCondition(alvo.id, 'envenenado', 3);
  await vtt.vfx('poison', { at: alvo.id });
}`,
  },
];

/** Galeria de scripts de evento prontos (o editor de scripts lista todos). */
export const SCRIPT_GALLERY = [
  { event: 'onAreaEnter', name: 'Zona: emboscada (inimigos aparecem)', code: `// Ao entrar na zona, revela os tokens ocultos com "Emboscada" no nome
const inimigos = await vtt.findAll('Emboscada', 'token');
for (const i of inimigos) await vtt.updateToken(i.id, { hidden: false });
if (inimigos.length) { await vtt.impact(0.6); await vtt.chat('⚔️ Emboscada!'); }` },
  { event: 'onAreaEnter', name: 'Zona: mudar clima ao entrar na floresta', code: `// Zona chamada "Floresta": chuva fraca e filtro frio
await vtt.setWeather('rain', 0.4);
await vtt.setFilter('cold');` },
  { event: 'onAreaLeave', name: 'Zona: voltar ao normal ao sair', code: `await vtt.setWeather('none');
await vtt.setFilter('none');` },
  { event: 'onInteract', name: 'Alavanca abre a passagem secreta', code: `// Ligue este script à alavanca (campo "Objeto"). Parede chamada "Passagem secreta"
if (event.state === 'on' || event.state === 'off') {
  const p = await vtt.find('Passagem secreta', 'wall');
  if (p) await vtt.wall(p.id, event.state === 'on' ? 'open' : 'close');
}` },
  { event: 'onInteract', name: 'Baú amaldiçoado (dano ao abrir)', code: `// Ligue ao baú: quem abrir recebe dano necrótico
if (event.state === 'open') {
  const toks = await vtt.tokensInArea({ at: event.entityId, radius: 2.5 });
  for (const t of toks) { await vtt.damageFx(t.id, 'necrotico'); await vtt.damage(t.id, 4); }
  await vtt.chat('💀 Uma névoa negra sai do baú!');
}` },
  { event: 'onTokenMove', name: 'Placa de pressão (som ao pisar)', code: `// Toca um clique quando qualquer token termina o movimento perto da placa
const placa = await vtt.find('Placa de pressão');
if (placa && (await vtt.distance(event.tokenId, placa.position)) < 1.2) await vtt.playSound('trap', { at: placa.position });` },
  { event: 'onDiceRoll', name: 'Crítico com impact frame', code: `if (event.isCrit) { await vtt.impact(1); await vtt.vfx('sparkles', { at: event.tokenId }); }
if (event.isFumble) await vtt.playSound('glass');` },
  { event: 'onTurnStart', name: 'Sangramento no início do turno', code: `const a = await vtt.getActor(event.actorId);
if (a && a.effects.some(e => e.conditionId === 'sangrando')) { await vtt.damage(event.tokenId, 2); await vtt.damageFx(event.tokenId, 'perfurante'); }` },
  { event: 'onTurnStart', name: 'Câmera vai até quem joga', code: `await vtt.focusCamera(event.tokenId);` },
  { event: 'onRoundStart', name: 'Relógio: cada rodada = 6 segundos', code: `const s = await vtt.getScene();
await vtt.setTime((s.environment.timeOfDay || 12) + 6 / 3600);` },
];

export const SCRIPT_EXAMPLES = {
  onAreaEnter: `// event: { zoneId, zoneName, tokenId, actorId }
await vtt.chat('Uma brisa gelada percorre a sala quando alguém entra em ' + event.zoneName + '...');
await vtt.playSound('magic', { at: event.tokenId });`,
  onInteract: `// event: { entityId, kind, action, result, state, by }
if (event.kind === 'prop' && event.state === 'on') {
  // alavanca ligada: abre a porta secreta (troque pelo id da porta)
  // await vtt.setDoor('ID_DA_PORTA', 'open');
  await vtt.chat('Um mecanismo range nas paredes...');
}`,
  onTokenMove: `// event: { tokenId, from, to }
// exemplo: luz que acende quando alguém passa
`,
  onDiceRoll: `// event: { formula, total, isCrit, isFumble, flavor, actorId }
if (event.isCrit) await vtt.vfx('sparkles', { at: event.tokenId });
if (event.isFumble) await vtt.playSound('glass');`,
  onTurnStart: `// event: { round, tokenId, actorId }
const a = await vtt.getActor(event.actorId);
// dano contínuo por sangramento
if (a && a.effects.some(e => e.conditionId === 'sangrando')) await vtt.damage(event.tokenId, 2);`,
  onRoundStart: `// event: { round }
await vtt.chat('🔔 Rodada ' + event.round);`,
};

export { getPath };
