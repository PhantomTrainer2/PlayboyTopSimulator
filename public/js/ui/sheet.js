// Renderizador de fichas de personagem multi-sistema (declarativo) + HUD de combate.
//
// API:
//   renderSheet(container, ctx) → { element, update(actor, system?), destroy() }
//   renderHud(container, ctx)   → { element, update(actor, system?), destroy() }
//   computeDerived(actor, system) → dados efetivos (data + padrões + derivados + modificadores de condições)
//   getActorTypeDef(actor, system), getBars(actor, system, eff?)
//
// ctx = { actor, system, editable, onChange(changes), roll(formula, {flavor, vars, target?}),
//         useItem(item, path), pickImage?() → Promise<url|null>, portraitCanvas?, conditions? }

import { evaluate, evaluateDetailed } from '../shared/formula.js';
import { deepClone, deepMerge, getPath, setPath } from '../core/util.js';
import { buildComponent, h } from './sheetComponents.js';
import { applyPalette, onPaletteChange } from './sheetTheme.js'; // V8 (1.1b): paleta de cores do jogador

export { buildComponent, registerComponent, componentTypes } from './sheetComponents.js';

const _warned = new Set();
function warnOnce(key, ...args) {
  if (_warned.has(key)) return;
  _warned.add(key);
  console.warn(...args);
}

/** Definição do tipo de ator (agente, ameaça, personagem...) com fallback. */
export function getActorTypeDef(actor, system) {
  const types = system?.actorTypes || {};
  const key = actor?.type && types[actor.type] ? actor.type : (system?.defaultActorType && types[system.defaultActorType] ? system.defaultActorType : Object.keys(types)[0]);
  return key ? { key, ...types[key] } : { key: 'default', label: 'Personagem', data: {}, derived: {}, layout: [], hud: [] };
}

/** Dados efetivos da ficha: padrões do tipo + dados do ator + derivados + modificadores de condições. */
export function computeDerived(actor, system) {
  const typeDef = getActorTypeDef(actor, system);
  const data = deepMerge(deepClone(typeDef.data || {}), deepClone(actor?.data || {}));
  const derived = Object.entries(typeDef.derived || {});
  for (let pass = 0; pass < 6 && derived.length; pass++) {
    let changed = false;
    for (const [path, formula] of derived) {
      let v;
      try {
        v = evaluate(formula, data);
      } catch (e) {
        warnOnce(`${system?.id}:${typeDef.key}:${path}`, `[ficha] derivado "${path}" inválido em ${system?.id}: ${e.message}`);
        continue;
      }
      if (getPath(data, path) !== v) { setPath(data, path, v); changed = true; }
    }
    if (!changed) break;
  }
  // modificadores de condições ativas: condition.changes = { 'caminho': numero | 'formula' }
  const conds = system?.conditions || [];
  for (const ef of actor?.effects || []) {
    const c = conds.find(x => x.id === ef.conditionId);
    // efeitos com mudanças próprias (poções, magias de bônus) também alteram a ficha; expirados não contam
    if (ef.expiresAt && ef.expiresAt < Date.now()) continue;
    const changes = c?.changes || ef.changes;
    if (!changes) continue;
    for (const [path, delta] of Object.entries(changes)) {
      let d = 0;
      try { d = typeof delta === 'number' ? delta : evaluate(delta, data); } catch { d = 0; }
      const cur = getPath(data, path);
      const base = typeof cur === 'number' ? cur : Number(cur) || 0;
      setPath(data, path, base + d);
    }
  }
  return data;
}

/**
 * Barras para tokens/HUD: [{ path, label, color, value, max }].
 * Usa actorTypes[tipo].tokenBars se existir, senão system.tokenBars; ignora barras que o tipo não possui.
 */
export function getBars(actor, system, eff) {
  const data = eff || computeDerived(actor, system);
  const typeDef = getActorTypeDef(actor, system);
  const defs = Array.isArray(typeDef.tokenBars) ? typeDef.tokenBars : (system?.tokenBars || []);
  const out = [];
  for (const b of defs) {
    const r = getPath(data, b.path);
    if (r === undefined || r === null) continue;
    const value = typeof r === 'object' ? Number(r.value) || 0 : Number(r) || 0;
    const max = typeof r === 'object' ? Number(r.max) || 0 : 0;
    out.push({ ...b, value, max });
  }
  return out;
}

/** Recurso {value,max} de um caminho (ou null se o ator não o possui). */
export function getResource(actor, system, path, eff) {
  const data = eff || computeDerived(actor, system);
  const r = getPath(data, path);
  if (!r || typeof r !== 'object') return null;
  return { value: Number(r.value) || 0, max: Number(r.max) || 0 };
}

function injectSystemCss(system) {
  if (typeof document === 'undefined' || !system?.css) return;
  const id = `sheet-css-${system.id}`;
  let style = document.getElementById(id);
  if (!style) {
    style = document.createElement('style');
    style.id = id;
    document.head.append(style);
  }
  if (style.textContent !== system.css) style.textContent = system.css;
}

function createEnv(ctx, compact) {
  const env = {
    ctx,
    compact,
    ui: {},
    system: ctx.system || {},
    typeDef: null,
    actor: ctx.actor,
    data: {},
    derivedPaths: new Set(),
    get editable() { return !!ctx.editable; },
    change(path, value) {
      if (!ctx.editable || !ctx.onChange || !path) return;
      ctx.onChange({ [`data.${path}`]: value === undefined ? null : value });
    },
    changeRoot(path, value) {
      if (!ctx.editable || !ctx.onChange) return;
      ctx.onChange({ [path]: value === undefined ? null : value });
    },
    roll(formula, opts = {}) {
      if (!formula) return;
      if (ctx.roll) return ctx.roll(formula, { ...opts, actorId: env.actor?.id });
      console.warn('[ficha] ctx.roll não definido', formula);
    },
    /** Avalia fórmula sem dados (dados → média) com fallback em erro. */
    evalSafe(formula, vars = {}, fallback = 0) {
      if (formula === undefined || formula === null || formula === '') return fallback;
      try {
        const r = evaluateDetailed(formula, env.data, vars, { dice: 'average' });
        return r.value;
      } catch (e) {
        warnOnce(`eval:${formula}`, `[ficha] fórmula inválida "${formula}": ${e.message}`);
        return fallback;
      }
    },
  };
  return env;
}

function mount(container, ctx, compact) {
  const env = createEnv(ctx, compact);
  let root = null;
  let comps = [];
  let builtKey = null;

  function build() {
    const sys = env.system;
    env.typeDef = getActorTypeDef(env.actor, sys);
    env.derivedPaths = new Set(Object.keys(env.typeDef.derived || {}));
    env.data = computeDerived(env.actor, sys);
    injectSystemCss(sys);
    const theme = sys.theme || 'generic';
    const cls = compact ? 'hud sheet-hud' : 'sheet';
    const el = h('div', {
      class: `${cls} theme-${theme} sys-${sys.id || 'custom'} type-${env.typeDef.key}${ctx.editable ? ' editable' : ' readonly'}`,
      dataset: { actorId: env.actor?.id || '' },
    });
    applyPalette(el); // V8 (1.1b)
    // V8 (1.1c): ficha travada pelo mestre — aviso na ficha (o jogador não edita; o mestre vê o estado)
    if (!compact && env.actor?.sheetLocked) {
      el.classList.add('sh-locked');
      el.append(h('div', { class: 'sh-lock-banner' + (ctx.gm ? ' gm' : '') }, ctx.gm ? '🔒 Ficha travada para os jogadores (só o mestre edita).' : '🔒 O mestre travou esta ficha — somente leitura. Peça a ele para liberar a edição.'));
    }
    let layout = compact ? env.typeDef.hud : env.typeDef.layout;
    if (!Array.isArray(layout) || !layout.length) {
      layout = compact
        ? [{ type: 'row', children: [{ type: 'portrait', bars: true, layout: 'side', showName: true, size: 'sm' }, { type: 'conditions' }] }]
        : [{ type: 'header', fields: [] }, { type: 'bars' }, { type: 'conditions' }, { type: 'text', variant: 'hint', text: 'Este tipo de ficha não define um layout.' }];
    }
    comps = layout.map(n => buildComponent(n, env));
    comps.forEach(c => el.append(c.el));
    if (root) root.replaceWith(el); else container.append(el);
    root = el;
    builtKey = `${sys.id}|${env.typeDef.key}|${!!ctx.editable}|${sys.version || ''}|${!!env.actor?.sheetLocked}`;
    comps.forEach(c => c.update());
  }

  build();
  const offPalette = onPaletteChange(() => applyPalette(root)); // V8 (1.1b): vale na hora nas fichas abertas

  return {
    get element() { return root; },
    /** Atualiza com o ator (e opcionalmente o sistema) mais recente. */
    update(actor, system) {
      if (actor) { env.actor = actor; ctx.actor = actor; }
      let systemChanged = false;
      if (system && system !== env.system) {
        systemChanged = JSON.stringify(system) !== JSON.stringify(env.system);
        env.system = system; ctx.system = system;
      }
      const td = getActorTypeDef(env.actor, env.system);
      const key = `${env.system.id}|${td.key}|${!!ctx.editable}|${env.system.version || ''}|${!!env.actor?.sheetLocked}`;
      if (key !== builtKey || systemChanged) { build(); return; }
      env.data = computeDerived(env.actor, env.system);
      comps.forEach(c => c.update());
    },
    /** Liga/desliga edição (reconstrói). */
    setEditable(v) { ctx.editable = !!v; build(); },
    destroy() {
      offPalette();
      if (ctx.portraitCanvas && root && root.contains(ctx.portraitCanvas)) ctx.portraitCanvas.remove();
      root?.remove();
      root = null;
      comps = [];
    },
  };
}

/** Ficha completa. */
export function renderSheet(container, ctx) {
  return mount(container, ctx, false);
}

/** HUD de combate compacto (overlay). */
export function renderHud(container, ctx) {
  return mount(container, ctx, true);
}

/** Cria dados iniciais para um novo ator de um sistema/tipo. */
export function createActorData(system, type) {
  const typeDef = getActorTypeDef({ type }, system);
  return { type: typeDef.key, data: deepClone(typeDef.data || {}) };
}
