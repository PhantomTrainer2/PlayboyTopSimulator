// Componentes declarativos das fichas (usados por sheet.js).
// Cada construtor recebe (node, env) e retorna { el, update() }.
// env: { ctx, system, typeDef, editable, compact, actor, data (efetivo), derivedPaths, ui, ... helpers }

import { evaluate, averageOf, formulaHasDice, validateFormula, resolveRef } from '../shared/formula.js';
import { getPath, deepClone, uid, clamp } from '../core/util.js';
import { barVar } from './sheetTheme.js'; // V8 (1.1b): cores de HP/mana/fôlego vêm da paleta do jogador

const SVGNS = 'http://www.w3.org/2000/svg';

// ---------------------------------------------------------------------------
// Helpers de DOM
// ---------------------------------------------------------------------------

/** Cria elemento: h('div', {class:'x', onclick: fn, title:'t'}, 'texto', filho) */
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'style') el.style.cssText = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  appendChildren(el, children);
  return el;
}

function appendChildren(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

function svg(tag, attrs) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
  return el;
}

export function fmt(n) {
  if (n === null || n === undefined || n === '') return '';
  if (typeof n !== 'number') return String(n);
  if (!Number.isFinite(n)) return '0';
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

function toNum(v, def = 0) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : def;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : def;
}

function isEditingInside(el) {
  const a = document.activeElement;
  return !!(a && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}

/** Executa fn agora, ou depois que o foco sair de el (para não perder digitação). */
function whenNotEditing(el, fn) {
  if (!isEditingInside(el)) { fn(); return; }
  if (el._pendingFn) { el._pendingFn = fn; return; }
  el._pendingFn = fn;
  const handler = () => {
    setTimeout(() => {
      if (isEditingInside(el)) return;
      el.removeEventListener('focusout', handler);
      const f = el._pendingFn;
      el._pendingFn = null;
      if (f) f();
    }, 0);
  };
  el.addEventListener('focusout', handler);
}

function setInputValue(input, value) {
  if (document.activeElement === input) return;
  if (input.type === 'checkbox') input.checked = !!value;
  else {
    const s = value === undefined || value === null ? '' : (typeof value === 'number' ? fmt(value) : String(value));
    if (input.value !== s) input.value = s;
  }
}

function normalizeOptions(options) {
  return (options || []).map(o => (o && typeof o === 'object') ? { value: o.value, label: o.label ?? String(o.value) } : { value: o, label: String(o) });
}

function makeSelect(options, value, onchange, cls) {
  const opts = normalizeOptions(options);
  const sel = h('select', { class: cls || 'sh-input' });
  for (const o of opts) sel.append(h('option', { value: String(o.value) }, o.label));
  sel.value = String(value ?? '');
  sel.addEventListener('change', () => {
    const o = opts.find(x => String(x.value) === sel.value);
    onchange(o ? o.value : sel.value);
  });
  sel._opts = opts;
  return sel;
}

function numberInput(value, onchange, attrs = {}) {
  const inp = h('input', { type: 'number', class: 'sh-input sh-num', step: attrs.step ?? 'any', min: attrs.min, max: attrs.max, value: fmt(value) });
  inp.addEventListener('change', () => {
    const v = parseFloat(inp.value);
    if (Number.isFinite(v)) onchange(v);
    else inp.value = fmt(value);
  });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
  return inp;
}

function textInput(value, onchange, attrs = {}) {
  const inp = h('input', { type: 'text', class: 'sh-input', placeholder: attrs.placeholder, value: value ?? '' });
  inp.addEventListener('change', () => onchange(inp.value));
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
  return inp;
}

/** Mostra a fórmula com as @referências substituídas pelos valores atuais: "1d20 + @mod.for" → "1d20 + 3". */
export function displayFormula(formula, data, vars = {}) {
  return String(formula || '').replace(/@\{([^}]+)\}|@([\p{L}\p{N}_.]+)/gu, (m, a, b) => {
    const path = (a || b || '').replace(/\.+$/, '');
    const v = resolveRef(path, data, vars);
    return typeof v === 'number' ? fmt(v) : (v === undefined || v === null || typeof v === 'object' ? '0' : String(v));
  }).replace(/\+\s*-\s*/g, '- ');
}

function interpolate(template, vars) {
  return String(template || '').replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : `{${k}}`));
}

function applyCommon(node, el) {
  if (node.class) el.classList.add(...String(node.class).split(/\s+/).filter(Boolean));
  if (node.style) el.style.cssText += ';' + node.style;
  if (node.flex !== undefined) el.style.flex = String(node.flex);
  if (node.width) el.style.width = node.width;
  if (node.minWidth) el.style.minWidth = node.minWidth;
  if (node.maxHeight) { el.style.maxHeight = node.maxHeight; el.style.overflow = 'auto'; }
  if (node.id) el.dataset.cid = node.id;
}

// ---------------------------------------------------------------------------
// Registro de componentes
// ---------------------------------------------------------------------------

const REGISTRY = {};
export function registerComponent(type, builder) { REGISTRY[type] = builder; }
/** Lista os tipos de componentes registrados. */
export function componentTypes() { return Object.keys(REGISTRY); }
/** V7: construtor registrado de um tipo (para módulos que estendem um componente sem copiá-lo). */
export function getComponent(type) { return REGISTRY[type] || null; }

/** Constrói um componente (com suporte a "if" condicional). */
export function buildComponent(node, env) {
  if (!node || typeof node !== 'object') return { el: document.createComment('nulo'), update() {} };
  const builder = REGISTRY[node.type];
  if (!builder) {
    const el = h('div', { class: 'sh-unknown' }, `Componente desconhecido: ${node.type}`);
    return { el, update() {} };
  }
  let comp;
  try {
    comp = builder(node, env);
  } catch (e) {
    console.error('[ficha] erro ao construir componente', node.type, e);
    return { el: h('div', { class: 'sh-error' }, `Erro em ${node.type}: ${e.message}`), update() {} };
  }
  applyCommon(node, comp.el);
  if (node.if) {
    const inner = comp;
    return {
      el: inner.el,
      update() {
        let show = true;
        try { show = !!env.evalSafe(node.if, {}, 1); } catch { show = true; }
        inner.el.style.display = show ? '' : 'none';
        if (show) safeUpdate(inner, node);
      },
    };
  }
  return { el: comp.el, update: () => safeUpdate(comp, node) };
}

function safeUpdate(comp, node) {
  try { comp.update(); } catch (e) { console.error('[ficha] erro ao atualizar', node.type, e); }
}

function buildChildren(children, env, parentEl) {
  const comps = (children || []).map(c => buildComponent(c, env));
  comps.forEach(c => parentEl.append(c.el));
  return comps;
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

function containerBuilder(cls) {
  return (node, env) => {
    const el = h('div', { class: cls });
    if (node.gap !== undefined) el.style.gap = typeof node.gap === 'number' ? node.gap + 'px' : node.gap;
    if (node.align) el.style.alignItems = node.align;
    if (node.justify) el.style.justifyContent = node.justify;
    if (cls === 'sh-row' && node.wrap === false) el.style.flexWrap = 'nowrap';
    if (cls === 'sh-grid') {
      const cols = node.columns ?? 2;
      el.style.gridTemplateColumns = typeof cols === 'number' ? `repeat(${cols}, minmax(0, 1fr))` : cols;
    }
    const kids = buildChildren(node.children, env, el);
    return { el, update() { kids.forEach(k => k.update()); } };
  };
}
registerComponent('row', containerBuilder('sh-row'));
registerComponent('column', containerBuilder('sh-column'));
registerComponent('grid', containerBuilder('sh-grid'));

registerComponent('tabs', (node, env) => {
  const key = node.id || 'tabs' + (env.ui._tabsCounter = (env.ui._tabsCounter || 0) + 1);
  const el = h('div', { class: 'sh-tabs' });
  const bar = h('div', { class: 'sh-tabbar', role: 'tablist' });
  const body = h('div', { class: 'sh-tabbody' });
  el.append(bar, body);
  const tabs = (node.tabs || []).map((t, i) => {
    const btn = h('button', { class: 'sh-tab', type: 'button', role: 'tab' }, t.icon ? `${t.icon} ` : '', t.label || `Aba ${i + 1}`);
    const panel = h('div', { class: 'sh-tabpanel', role: 'tabpanel' });
    const kids = buildChildren(t.children, env, panel);
    bar.append(btn);
    body.append(panel);
    btn.addEventListener('click', () => { env.ui[key] = i; select(i); });
    return { btn, panel, kids, tabIf: t.if };
  });
  function select(i) {
    tabs.forEach((t, j) => {
      t.btn.classList.toggle('active', i === j);
      t.panel.style.display = i === j ? '' : 'none';
    });
    tabs[i]?.kids.forEach(k => k.update());
  }
  select(clamp(env.ui[key] || 0, 0, Math.max(0, tabs.length - 1)));
  return {
    el,
    update() {
      const cur = clamp(env.ui[key] || 0, 0, Math.max(0, tabs.length - 1));
      tabs.forEach((t, j) => {
        if (t.tabIf) t.btn.style.display = env.evalSafe(t.tabIf, {}, 1) ? '' : 'none';
        if (j === cur) t.kids.forEach(k => k.update());
      });
    },
  };
});

registerComponent('section', (node, env) => {
  const el = h('section', { class: 'sh-section' });
  const body = h('div', { class: 'sh-section-body' });
  if (node.title) {
    const title = h('h3', { class: 'sh-section-title' }, node.title);
    if (node.collapsible) {
      title.classList.add('collapsible');
      const k = 'sec:' + node.title;
      if (env.ui[k] === undefined) env.ui[k] = !!node.collapsed;
      const apply = () => { el.classList.toggle('collapsed', env.ui[k]); };
      title.addEventListener('click', () => { env.ui[k] = !env.ui[k]; apply(); });
      apply();
    }
    el.append(title);
  }
  el.append(body);
  const kids = buildChildren(node.children, env, body);
  return { el, update() { kids.forEach(k => k.update()); } };
});

registerComponent('divider', () => ({ el: h('hr', { class: 'sh-divider' }), update() {} }));

registerComponent('text', (node, env) => {
  const tag = node.variant === 'title' ? 'div' : 'div';
  const el = h(tag, { class: `sh-text sh-text-${node.variant || 'body'}` });
  return {
    el,
    update() {
      const raw = node.text ?? '';
      // interpolação {{formula}}
      el.textContent = String(raw).replace(/\{\{([^}]+)\}\}/g, (_, f) => {
        const f2 = f.trim();
        if (/^[\p{L}\p{N}_.]+$/u.test(f2) && !f2.startsWith('@')) {
          const v = getPath(env.data, f2);
          if (v !== undefined && typeof v !== 'object') return fmt(v);
        }
        const v = env.evalSafe(f2, {}, null);
        return v === null ? '?' : fmt(v);
      });
    },
  };
});

// ---------------------------------------------------------------------------
// Campos
// ---------------------------------------------------------------------------

registerComponent('field', (node, env) => {
  const kind = node.kind || 'text';
  const isDerived = node.path && env.derivedPaths.has(node.path);
  const readonly = !env.editable || node.readonly || !!node.formula || isDerived;
  const el = h('label', { class: `sh-field sh-field-${kind}${readonly ? ' readonly' : ''}` });
  if (node.label) el.append(h('span', { class: 'sh-label' }, node.label));
  let input, display;
  const currentValue = () => (node.formula ? env.evalSafe(node.formula, {}, 0) : getPath(env.data, node.path));
  const commit = v => env.change(node.path, v);

  if (readonly && kind !== 'checkbox' && kind !== 'textarea') {
    display = h('span', { class: 'sh-value' });
    el.append(display);
  } else if (kind === 'number') {
    input = numberInput(currentValue(), commit, node);
    el.append(input);
  } else if (kind === 'textarea') {
    input = h('textarea', { class: 'sh-input sh-textarea', rows: node.rows || 3, placeholder: node.placeholder });
    if (readonly) input.readOnly = true;
    input.addEventListener('change', () => commit(input.value));
    el.append(input);
  } else if (kind === 'select') {
    input = makeSelect(node.options, currentValue(), commit);
    el.append(input);
  } else if (kind === 'checkbox') {
    input = h('input', { type: 'checkbox', class: 'sh-check' });
    if (readonly) input.disabled = true;
    input.addEventListener('change', () => commit(input.checked));
    el.prepend(input);
  } else {
    input = textInput(currentValue(), commit, node);
    el.append(input);
  }
  if (node.suffix) el.append(h('span', { class: 'sh-suffix' }, node.suffix));
  if (node.roll || node.rollValue) {
    const btn = h('button', { class: 'sh-dice-btn', type: 'button', title: 'Rolar' }, '🎲');
    btn.addEventListener('click', e => {
      e.preventDefault();
      const cur = currentValue();
      // rollValue: o próprio valor do campo é uma fórmula (ex.: "3d10")
      const formula = node.rollValue ? String(cur || '') : node.roll;
      const opts = { flavor: node.rollFlavor || node.label, vars: { value: toNum(cur) } };
      if (node.target) opts.target = { value: env.evalSafe(node.target, opts.vars, 0), type: node.targetType || 'lte' };
      if (formula) env.roll(formula, opts);
    });
    el.append(btn);
  }
  return {
    el,
    update() {
      const v = currentValue();
      if (display) {
        if (kind === 'select') {
          const o = normalizeOptions(node.options).find(x => String(x.value) === String(v));
          display.textContent = o ? o.label : fmt(v);
        } else display.textContent = fmt(v);
      }
      if (input) setInputValue(input, v);
    },
  };
});

registerComponent('stat', (node, env) => {
  const isDerived = node.path && env.derivedPaths.has(node.path);
  const editable = env.editable && node.path && !node.formula && !isDerived && !node.readonly;
  const el = h('div', { class: 'sh-stat' + (node.roll ? ' rollable' : '') });
  const label = h('div', { class: 'sh-stat-label' }, node.label || '');
  const value = () => (node.formula ? env.evalSafe(node.formula, {}, 0) : getPath(env.data, node.path));
  let input, display;
  if (editable) {
    input = numberInput(value(), v => env.change(node.path, v));
    input.classList.add('sh-stat-input');
    el.append(input);
  } else {
    display = h('div', { class: 'sh-stat-value' });
    el.append(display);
  }
  el.append(label);
  if (node.roll) {
    const btn = h('button', { class: 'sh-dice-btn sh-stat-roll', type: 'button', title: 'Rolar' }, '🎲');
    btn.addEventListener('click', () => {
      const vars = { value: toNum(value()) };
      const opts = { flavor: node.rollFlavor || node.label, vars };
      if (node.target) opts.target = { value: env.evalSafe(node.target, vars, 0), type: node.targetType || 'lte' };
      env.roll(node.roll, opts);
    });
    el.append(btn);
    if (display) display.addEventListener('click', () => btn.click());
  }
  return {
    el,
    update() {
      const v = value();
      const s = (node.signed && toNum(v) >= 0 ? '+' : '') + fmt(v) + (node.suffix || '');
      if (display) display.textContent = s;
      if (input) setInputValue(input, v);
    },
  };
});

registerComponent('notes', (node, env) => {
  const el = h('div', { class: 'sh-notes' });
  if (node.label) el.append(h('div', { class: 'sh-label' }, node.label));
  const ta = h('textarea', { class: 'sh-input sh-textarea', rows: node.rows || 8, placeholder: node.placeholder || 'Anotações...' });
  if (!env.editable) ta.readOnly = true;
  ta.addEventListener('change', () => env.change(node.path, ta.value));
  el.append(ta);
  return { el, update() { setInputValue(ta, getPath(env.data, node.path) ?? ''); } };
});

registerComponent('rollButton', (node, env) => {
  const el = h('button', { class: 'sh-roll-button', type: 'button' }, node.icon ? `${node.icon} ` : '🎲 ', node.label || 'Rolar');
  // V8 (2.1a): `range`/`description` do botão (se o sistema declarar) alimentam o portão de distância das rolagens da ficha
  el.addEventListener('click', () => env.roll(node.formula, { flavor: node.flavor || node.label, vars: node.vars || {}, range: node.range, description: node.description }));
  return { el, update() {} };
});

// ---------------------------------------------------------------------------
// Recursos (barras)
// ---------------------------------------------------------------------------

function resourceInfo(env, path) {
  const r = getPath(env.data, path);
  if (r && typeof r === 'object') return { value: toNum(r.value), max: toNum(r.max), temp: toNum(r.temp) };
  return { value: toNum(r), max: 0, temp: 0 };
}

registerComponent('resource', (node, env) => {
  const maxDerived = env.derivedPaths.has(node.path + '.max') || env.derivedPaths.has(node.path);
  const el = h('div', { class: 'sh-resource' + (node.compact || env.compact ? ' compact' : '') });
  el.style.setProperty('--res-color', barVar(node.path, node.label, node.color || 'var(--accent, #c0392b)'));
  const label = h('span', { class: 'sh-res-label' }, node.label || node.path);
  const fill = h('div', { class: 'sh-res-fill' });
  const tempFill = h('div', { class: 'sh-res-temp' });
  const track = h('div', { class: 'sh-res-track' }, fill, tempFill);
  const nums = h('div', { class: 'sh-res-nums' });
  let valInput, valDisplay, maxInput, maxDisplay;
  const step = node.step || 1;
  const setValue = v => env.change(node.path + '.value', v);
  if (env.editable) {
    valInput = numberInput(0, setValue);
    valInput.classList.add('sh-res-value');
    const minus = h('button', { class: 'sh-res-btn', type: 'button', title: `-${step}` }, '−');
    const plus = h('button', { class: 'sh-res-btn', type: 'button', title: `+${step}` }, '+');
    minus.addEventListener('click', () => setValue(resourceInfo(env, node.path).value - step));
    plus.addEventListener('click', () => setValue(resourceInfo(env, node.path).value + step));
    if (!maxDerived && node.editableMax !== false) {
      maxInput = numberInput(0, v => env.change(node.path + '.max', v));
      maxInput.classList.add('sh-res-max');
    } else maxDisplay = h('span', { class: 'sh-res-max' });
    nums.append(minus, valInput, h('span', { class: 'sh-res-sep' }, '/'), maxInput || maxDisplay, plus);
  } else {
    valDisplay = h('span', { class: 'sh-res-value' });
    maxDisplay = h('span', { class: 'sh-res-max' });
    nums.append(valDisplay, h('span', { class: 'sh-res-sep' }, '/'), maxDisplay);
  }
  const head = h('div', { class: 'sh-res-head' }, label, nums);
  el.append(head, track);
  return {
    el,
    update() {
      const r = resourceInfo(env, node.path);
      const pct = r.max > 0 ? clamp(r.value / r.max, 0, 1) : (r.value > 0 ? 1 : 0);
      fill.style.width = (pct * 100).toFixed(1) + '%';
      const tpct = r.max > 0 ? clamp(r.temp / r.max, 0, 1 - pct) : 0;
      tempFill.style.left = (pct * 100).toFixed(1) + '%';
      tempFill.style.width = (tpct * 100).toFixed(1) + '%';
      el.classList.toggle('low', r.max > 0 && r.value / r.max <= 0.25);
      el.classList.toggle('empty', r.value <= 0);
      if (valInput) setInputValue(valInput, r.value);
      if (valDisplay) valDisplay.textContent = fmt(r.value);
      if (maxInput) setInputValue(maxInput, r.max);
      if (maxDisplay) maxDisplay.textContent = fmt(r.max);
    },
  };
});

registerComponent('bars', (node, env) => {
  const el = h('div', { class: 'sh-bars' });
  const list = node.bars === undefined || node.bars === true ? (env.system.tokenBars || []) : node.bars;
  const comps = list.map(b => buildComponent({ type: 'resource', compact: true, ...b }, env));
  comps.forEach(c => el.append(c.el));
  return { el, update() { comps.forEach(c => c.update()); } };
});

// ---------------------------------------------------------------------------
// Retrato
// ---------------------------------------------------------------------------

const PLACEHOLDER_SVG = `<svg viewBox="0 0 100 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs><radialGradient id="phg" cx="50%" cy="35%" r="65%"><stop offset="0" stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity=".05"/></radialGradient></defs><circle cx="50" cy="40" r="22" fill="url(#phg)"/><path d="M12 120c0-26 17-42 38-42s38 16 38 42z" fill="url(#phg)"/></svg>`;

registerComponent('portrait', (node, env) => {
  const layout = node.layout || 'stack'; // 'stack' (barras embaixo) | 'side' (barras ao lado)
  const el = h('div', { class: `sh-portrait sh-portrait-${layout}${node.size ? ' size-' + node.size : ''}` });
  const frame = h('div', { class: 'sh-portrait-frame' });
  const img = h('img', { class: 'sh-portrait-img', alt: '', draggable: 'false' });
  const ph = h('div', { class: 'sh-portrait-ph' });
  ph.innerHTML = PLACEHOLDER_SVG; // SVG estático
  frame.append(img, ph);
  const caption = node.showName ? h('div', { class: 'sh-portrait-name' }) : null;
  let toggle = null;
  if (env.ctx.portraitCanvas) {
    toggle = h('button', { class: 'sh-portrait-toggle', type: 'button', title: 'Alternar retrato 2D / 3D ao vivo' }, '3D');
    toggle.addEventListener('click', e => {
      e.stopPropagation();
      env.ui.portraitMode = env.ui.portraitMode === '3d' ? '2d' : '3d';
      applyMode();
    });
    frame.append(toggle);
  }
  if (env.editable && env.ctx.pickImage) {
    frame.classList.add('clickable');
    frame.title = 'Clique para trocar o retrato';
    frame.addEventListener('click', async () => {
      try {
        const url = await env.ctx.pickImage();
        if (url) env.changeRoot('img', url);
      } catch (e) { console.warn('[ficha] pickImage falhou', e); }
    });
  }
  const left = h('div', { class: 'sh-portrait-left' }, frame);
  if (caption) left.append(caption);
  el.append(left);
  let bars = null;
  if (node.bars) {
    bars = buildComponent({ type: 'bars', bars: node.bars }, env);
    el.append(bars.el);
  }
  function applyMode() {
    const canvas = env.ctx.portraitCanvas;
    const use3d = env.ui.portraitMode === '3d' && canvas;
    if (use3d) {
      if (canvas.parentNode !== frame) frame.insertBefore(canvas, toggle);
      canvas.classList.add('sh-portrait-canvas');
      img.style.display = 'none';
      ph.style.display = 'none';
    } else {
      if (canvas && canvas.parentNode === frame) canvas.remove();
      const src = env.actor?.img;
      img.style.display = src ? '' : 'none';
      ph.style.display = src ? 'none' : '';
    }
    if (toggle) toggle.textContent = use3d ? '2D' : '3D';
    frame.classList.toggle('live', !!use3d);
  }
  return {
    el,
    update() {
      const src = env.actor?.img || '';
      if (img.getAttribute('src') !== src) { if (src) img.setAttribute('src', src); else img.removeAttribute('src'); }
      if (caption) caption.textContent = env.actor?.name || '';
      applyMode();
      if (bars) bars.update();
    },
  };
});

registerComponent('header', (node, env) => {
  const el = h('div', { class: 'sh-header' });
  let portrait = null;
  if (node.portrait !== false) {
    portrait = buildComponent({ type: 'portrait', size: node.portraitSize || 'md', bars: node.bars }, env);
    el.append(portrait.el);
  }
  const main = h('div', { class: 'sh-header-main' });
  let nameInput, nameDisplay;
  if (env.editable) {
    nameInput = h('input', { type: 'text', class: 'sh-input sh-name', placeholder: 'Nome' });
    nameInput.addEventListener('change', () => env.changeRoot('name', nameInput.value.trim() || env.actor.name));
    nameInput.addEventListener('keydown', e => { if (e.key === 'Enter') nameInput.blur(); });
    main.append(nameInput);
  } else {
    nameDisplay = h('div', { class: 'sh-name' });
    main.append(nameDisplay);
  }
  const subtitle = node.subtitle ? h('div', { class: 'sh-subtitle' }) : null;
  if (subtitle) main.append(subtitle);
  const fieldsEl = h('div', { class: 'sh-header-fields' });
  main.append(fieldsEl);
  const kids = buildChildren(node.fields, env, fieldsEl);
  el.append(main);
  return {
    el,
    update() {
      if (nameInput) setInputValue(nameInput, env.actor?.name || '');
      if (nameDisplay) nameDisplay.textContent = env.actor?.name || '';
      if (subtitle) subtitle.textContent = String(node.subtitle).replace(/\{\{([^}]+)\}\}/g, (_, p) => fmt(getPath(env.data, p.trim()) ?? ''));
      if (portrait) portrait.update();
      kids.forEach(k => k.update());
    },
  };
});

// ---------------------------------------------------------------------------
// Radar / glifo de atributos
// ---------------------------------------------------------------------------

registerComponent('radar', (node, env) => {
  const attrs = node.attributes || [];
  const n = Math.max(3, attrs.length);
  const size = node.size || (env.compact ? 190 : 260);
  const el = h('div', { class: 'sh-radar' + (node.pentagram ? ' pentagram' : '') });
  el.style.setProperty('--radar-size', size + 'px');
  const R = size * 0.31;
  const c = size / 2;
  const svgEl = svg('svg', { viewBox: `0 0 ${size} ${size}`, class: 'sh-radar-svg', width: size, height: size });
  const angle = i => (-90 + (360 / n) * i) * Math.PI / 180;
  const pt = (i, r) => [c + Math.cos(angle(i)) * r, c + Math.sin(angle(i)) * r];
  const rings = Math.min(5, Math.max(2, Math.round(node.rings || node.max || 5)));
  for (let k = 1; k <= rings; k++) {
    const pts = attrs.map((_, i) => pt(i, R * k / rings).join(',')).join(' ');
    svgEl.append(svg('polygon', { points: pts, class: 'sh-radar-ring' + (k === rings ? ' outer' : '') }));
  }
  attrs.forEach((_, i) => {
    const [x, y] = pt(i, R);
    svgEl.append(svg('line', { x1: c, y1: c, x2: x, y2: y, class: 'sh-radar-axis' }));
  });
  if (node.pentagram && n === 5) {
    const order = [0, 2, 4, 1, 3, 0];
    const pts = order.map(i => pt(i, R).join(',')).join(' ');
    svgEl.append(svg('polyline', { points: pts, class: 'sh-radar-star' }));
    svgEl.append(svg('circle', { cx: c, cy: c, r: R * 1.04, class: 'sh-radar-circle' }));
  }
  const valuePoly = svg('polygon', { class: 'sh-radar-value' });
  svgEl.append(valuePoly);
  const dots = attrs.map(() => { const d = svg('circle', { r: 3.2, class: 'sh-radar-dot' }); svgEl.append(d); return d; });
  if (node.center) {
    const t = svg('text', { x: c, y: c + 5, 'text-anchor': 'middle', class: 'sh-radar-center' });
    t.textContent = node.center;
    svgEl.append(t);
  }
  el.append(svgEl);

  const nodeEls = attrs.map((a, i) => {
    const [x, y] = pt(i, R + size * 0.09);
    const btn = h('button', { class: 'sh-radar-node', type: 'button', title: `Testar ${a.label || a.key}` },
      h('span', { class: 'sh-radar-abbr' }, a.abbr || a.key),
      h('span', { class: 'sh-radar-num' }, '0'));
    const wrap = h('div', { class: 'sh-radar-node-wrap', style: { left: (x / size * 100) + '%', top: (y / size * 100) + '%' } }, btn);
    if (a.color) btn.style.setProperty('--node-color', a.color);
    btn.addEventListener('click', () => {
      const v = toNum(getPath(env.data, a.path));
      const formula = a.roll || node.roll || '1d20 + @value';
      env.roll(formula, { flavor: interpolate(node.flavor || 'Teste de {label}', { label: a.label || a.key }), vars: { value: v, attr: v } });
    });
    if (env.editable && !env.derivedPaths.has(a.path)) {
      const minus = h('button', { class: 'sh-radar-adj', type: 'button', title: '−1' }, '−');
      const plus = h('button', { class: 'sh-radar-adj', type: 'button', title: '+1' }, '+');
      minus.addEventListener('click', () => env.change(a.path, toNum(getPath(env.data, a.path)) - 1));
      plus.addEventListener('click', () => env.change(a.path, toNum(getPath(env.data, a.path)) + 1));
      wrap.append(h('div', { class: 'sh-radar-adjs' }, minus, plus));
    }
    el.append(wrap);
    return btn;
  });
  return {
    el,
    update() {
      const vals = attrs.map(a => toNum(getPath(env.data, a.path)));
      const max = Math.max(node.max || 5, ...vals, 1);
      const pts = vals.map((v, i) => pt(i, Math.max(0.06, clamp(v / max, 0, 1)) * R));
      valuePoly.setAttribute('points', pts.map(p => p.join(',')).join(' '));
      pts.forEach((p, i) => { dots[i].setAttribute('cx', p[0]); dots[i].setAttribute('cy', p[1]); });
      nodeEls.forEach((b, i) => { b.querySelector('.sh-radar-num').textContent = fmt(vals[i]); });
    },
  };
});

// ---------------------------------------------------------------------------
// Atributos em caixas (estilo D&D / CoC)
// ---------------------------------------------------------------------------

registerComponent('attributeBoxes', (node, env) => {
  const el = h('div', { class: 'sh-attrboxes' });
  const boxes = (node.attributes || []).map(a => {
    const box = h('div', { class: 'sh-attrbox', title: node.roll ? `Rolar ${a.label || a.key}` : (a.label || '') });
    const label = h('div', { class: 'sh-attr-label' }, env.compact ? (a.abbr || a.key) : (a.label || a.key));
    const big = h('div', { class: 'sh-attr-big' });
    let input, small;
    const derived = env.derivedPaths.has(a.path);
    if (env.editable && !derived) {
      input = numberInput(0, v => env.change(a.path, v));
      input.classList.add('sh-attr-score');
      input.addEventListener('click', e => e.stopPropagation());
    } else small = h('div', { class: 'sh-attr-score' });
    const sec = h('div', { class: 'sh-attr-sec' });
    box.append(label, big, input || small, sec);
    if (node.roll) {
      box.classList.add('rollable');
      big.addEventListener('click', () => doRoll());
      label.addEventListener('click', () => doRoll());
      const btn = h('button', { class: 'sh-dice-btn sh-attr-roll', type: 'button', title: 'Rolar' }, '🎲');
      btn.addEventListener('click', e => { e.stopPropagation(); doRoll(); });
      box.append(btn);
    }
    function vars() {
      const value = toNum(getPath(env.data, a.path));
      const mod = node.mod ? env.evalSafe(node.mod, { value }, 0) : value;
      return { value, mod };
    }
    function doRoll() {
      const v = vars();
      const opts = { flavor: interpolate(node.flavor || 'Teste de {label}', { label: a.label || a.key }), vars: v };
      if (node.target) opts.target = { value: env.evalSafe(node.target, v, 0), type: node.targetType || 'lte' };
      env.roll(a.roll || node.roll, opts);
    }
    return {
      box,
      update() {
        const v = vars();
        if (node.mod) {
          big.textContent = (node.signed !== false && v.mod >= 0 ? '+' : '') + fmt(v.mod);
          if (input) setInputValue(input, v.value);
          if (small) small.textContent = fmt(v.value);
        } else {
          big.textContent = (node.signed && v.value >= 0 ? '+' : '') + fmt(v.value);
          if (input) { setInputValue(input, v.value); input.classList.add('as-big'); big.style.display = 'none'; }
          if (small) small.style.display = 'none';
        }
        sec.textContent = (node.secondary || []).map(s => `${s.label ? s.label + ' ' : ''}${fmt(env.evalSafe(s.formula, v, 0))}`).join(' · ');
      },
    };
  });
  boxes.forEach(b => el.append(b.box));
  return { el, update() { boxes.forEach(b => b.update()); } };
});

// ---------------------------------------------------------------------------
// Perícias
// ---------------------------------------------------------------------------

registerComponent('skills', (node, env) => {
  const el = h('div', { class: 'sh-skills' + (env.compact ? ' compact' : '') + (node.display === 'percentile' ? ' percentile' : '') });
  if (node.title) el.append(h('div', { class: 'sh-label sh-skills-title' }, node.title));
  let filter = '';
  if (node.search !== false && (node.list || []).length > 10 && !env.compact) {
    const search = h('input', { type: 'search', class: 'sh-input sh-skill-search', placeholder: 'Filtrar perícias...' });
    search.addEventListener('input', () => { filter = search.value.trim().toLowerCase(); rows.forEach(r => r.applyFilter()); });
    el.append(search);
  }
  const columns = node.columns || [];
  const table = h('div', { class: 'sh-skill-table' });
  el.append(table);
  const attrPath = node.attrPath || 'atributos';
  const rows = (node.list || []).map(sk => {
    const row = h('div', { class: 'sh-skill-row' });
    const rollBtn = h('button', { class: 'sh-dice-btn', type: 'button', title: `Rolar ${sk.label}` }, '🎲');
    const name = h('span', { class: 'sh-skill-name' }, sk.label || sk.key);
    if (sk.attr && node.showAttr !== false) name.append(h('small', { class: 'sh-skill-attr' }, ` ${sk.attr}`));
    const total = h('span', { class: 'sh-skill-total' });
    row.append(rollBtn, name);
    const entryPath = `${node.path}.${sk.key}`;
    const colEls = env.compact ? [] : columns.map(col => {
      const getVal = () => vars()[col.key];
      let input;
      if (!env.editable) {
        const span = h('span', { class: 'sh-skill-col' });
        return { el: span, update() {
          const v = getVal();
          if (col.kind === 'checkbox') span.textContent = v ? '●' : '○';
          else if (col.kind === 'select') { const o = normalizeOptions(col.options).find(x => String(x.value) === String(v)); span.textContent = o ? o.label : fmt(v); }
          else span.textContent = fmt(v);
        } };
      }
      if (col.kind === 'select') input = makeSelect(col.options, getVal(), v => env.change(`${entryPath}.${col.key}`, v), 'sh-input sh-skill-col');
      else if (col.kind === 'checkbox') {
        input = h('input', { type: 'checkbox', class: 'sh-check sh-skill-col', title: col.label || '' });
        input.addEventListener('change', () => env.change(`${entryPath}.${col.key}`, input.checked));
      } else {
        input = numberInput(getVal(), v => env.change(`${entryPath}.${col.key}`, v));
        input.classList.add('sh-skill-col');
      }
      if (col.width) input.style.width = col.width;
      input.title = col.label || '';
      return { el: input, update() { setInputValue(input, getVal()); } };
    });
    colEls.forEach(c => row.append(c.el));
    row.append(total);
    function vars() {
      const entry = getPath(env.data, entryPath) || {};
      const defaults = sk.defaults || {};
      const out = { ...defaults, ...(typeof entry === 'object' ? entry : { value: entry }) };
      for (const col of columns) if (out[col.key] === undefined) out[col.key] = col.default ?? (col.kind === 'checkbox' ? false : 0);
      out.attr = sk.attr ? toNum(getPath(env.data, `${attrPath}.${sk.attr}`)) : 0;
      // booleanos → números
      for (const k of Object.keys(out)) if (typeof out[k] === 'boolean') out[k] = out[k] ? 1 : 0;
      out.total = node.total ? env.evalSafe(node.total, out, 0) : toNum(out.value);
      out.value = out.total;
      return out;
    }
    function doRoll() {
      const v = vars();
      const opts = { flavor: interpolate(node.flavor || '{label}', { label: sk.label || sk.key }), vars: v };
      if (node.target) opts.target = { value: env.evalSafe(node.target, v, 0), type: node.targetType || 'lte' };
      env.roll(sk.roll || node.roll || '1d20 + @total', opts);
    }
    rollBtn.addEventListener('click', doRoll);
    name.addEventListener('click', doRoll);
    return {
      row,
      applyFilter() { row.style.display = !filter || (sk.label || sk.key).toLowerCase().includes(filter) ? '' : 'none'; },
      update() {
        const v = vars();
        if (node.display === 'percentile') {
          total.textContent = '';
          total.append(h('b', null, fmt(v.total)), h('small', null, ` ${fmt(Math.floor(v.total / 2))} · ${fmt(Math.floor(v.total / 5))}`));
        } else {
          total.textContent = (node.signed !== false && v.total >= 0 ? '+' : '') + fmt(v.total);
        }
        row.classList.toggle('trained', node.trainedIf ? !!env.evalSafe(node.trainedIf, v, 0) : false);
        colEls.forEach(c => c.update());
      },
    };
  });
  rows.forEach(r => table.append(r.row));
  return { el, update() { rows.forEach(r => r.update()); } };
});

// ---------------------------------------------------------------------------
// Listas (cards / itens)
// ---------------------------------------------------------------------------

/** Altera um campo de um item de lista (escreve o array inteiro se a ficha ainda não o tiver). */
function changeListItem(env, path, index, field, value) {
  const raw = getPath(env.actor?.data, path);
  if (Array.isArray(raw) && raw[index]) {
    env.change(`${path}.${index}.${field}`, value);
  } else {
    const list = deepClone(getPath(env.data, path) || []);
    if (!list[index]) return;
    if (value === null || value === undefined) delete list[index][field];
    else list[index][field] = value;
    env.change(path, list);
  }
}

function listOf(env, path) {
  const l = getPath(env.data, path);
  return Array.isArray(l) ? l : [];
}

const AREA_LABELS = { sphere: 'esfera', cone: 'cone', cylinder: 'cilindro', line: 'linha', cube: 'cubo' };

registerComponent('cards', (node, env) => {
  const el = h('div', { class: 'sh-cards' + (node.compact || env.compact ? ' compact' : '') });
  if (node.title) el.append(h('div', { class: 'sh-label sh-cards-title' }, node.title));
  const listEl = h('div', { class: 'sh-card-list' });
  el.append(listEl);
  const elements = node.elements || {};
  let addBtn = null;
  if (env.editable && !env.compact) {
    addBtn = h('button', { class: 'sh-add-btn', type: 'button' }, '+ ', node.addLabel || 'Adicionar');
    addBtn.addEventListener('click', () => {
      const list = deepClone(listOf(env, node.path));
      const item = { ...deepClone(node.defaults || { name: 'Nova habilidade' }), id: uid('it') };
      list.push(item);
      env.ui['edit:' + node.path] = item.id;
      env.change(node.path, list);
    });
    el.append(addBtn);
  }
  let lastSig = null;

  function renderCard(item, index) {
    const elInfo = elements[item.element] || {};
    const color = item.color || elInfo.color || null;
    const card = h('div', { class: 'sh-card', dataset: { element: item.element || '' } });
    if (color) card.style.setProperty('--el-color', color);
    const icon = h('span', { class: 'sh-card-icon' }, item.icon || elInfo.icon || '✦');
    const title = h('span', { class: 'sh-card-title' }, item.name || 'Sem nome');
    const head = h('div', { class: 'sh-card-head' }, icon, title);
    if (item.cost !== undefined && item.cost !== null && item.cost !== '') {
      head.append(h('span', { class: 'sh-card-cost' }, `${item.cost} ${item.costLabel || node.costLabel || (item.costResource || '').toUpperCase()}`.trim()));
    }
    card.append(head);
    // linha de meta
    const meta = [];
    if (item.formula) {
      const isTest = !item.damage && !item.heal && /(^|[^\d])1?d20|d100|d%/i.test(item.formula);
      const prefix = item.damage ? 'Dano' : item.heal ? 'Cura' : isTest ? 'Teste' : 'Efeito';
      let s = `${prefix}: ${displayFormula(item.formula, env.data)}`;
      if (formulaHasDice(item.formula) && !isTest) {
        const avg = averageOf(item.formula, env.data);
        if (avg !== null) s += ` (${fmt(Math.floor(avg))})`;
      }
      meta.push(s);
    }
    if (item.element && node.showElement !== false) meta.push(item.element);
    if (item.area && item.area.shape) {
      const sz = toNum(item.area.size);
      const dist = sz >= 1000 ? `${fmt(sz / 1000)}km` : `${fmt(sz)}m`;
      meta.push(`Área: ${AREA_LABELS[item.area.shape] || item.area.shape} ${dist}${item.area.angle ? ` ${item.area.angle}°` : ''}`);
    }
    if (item.condition && item.condition.id) {
      const cd = (env.system.conditions || []).find(c => c.id === item.condition.id);
      meta.push(`${cd?.icon || ''} ${cd?.label || item.condition.id}${item.condition.rounds ? ` (${item.condition.rounds} rod.)` : ''}`.trim());
    }
    if (item.save && item.save.id) {
      const sv = (env.system.saves || []).find(s => s.id === item.save.id);
      meta.push(`${sv?.label || item.save.id}${item.save.dc ? ` DT ${item.save.dc}` : ''}`);
    }
    if (meta.length) card.append(h('div', { class: 'sh-card-meta' }, meta.join(' · ')));
    if (item.description) {
      const desc = h('div', { class: 'sh-card-desc' }, item.description);
      desc.addEventListener('click', () => desc.classList.toggle('expanded'));
      card.append(desc);
    }
    const foot = h('div', { class: 'sh-card-foot' });
    const actionLabel = item.actionLabel || (item.area && item.area.shape ? 'Marcar' : (item.formula ? 'Rolar' : 'Ativar'));
    const act = h('button', { class: 'sh-card-action', type: 'button' }, `[${actionLabel}]`);
    act.addEventListener('click', () => {
      if (env.ctx.useItem) env.ctx.useItem(deepClone(item), `data.${node.path}.${index}`);
      else if (item.formula) env.roll(item.formula, { flavor: item.name });
    });
    if (env.editable && !env.compact) {
      const tools = h('span', { class: 'sh-card-tools' });
      const edit = h('button', { class: 'sh-icon-btn', type: 'button', title: 'Editar' }, '✎');
      const del = h('button', { class: 'sh-icon-btn', type: 'button', title: 'Excluir' }, '✕');
      edit.addEventListener('click', () => {
        const k = 'edit:' + node.path;
        env.ui[k] = env.ui[k] === item.id ? null : item.id;
        lastSig = null;
        rebuild();
      });
      del.addEventListener('click', () => {
        if (typeof confirm === 'function' && !confirm(`Excluir "${item.name}"?`)) return;
        const list = deepClone(listOf(env, node.path));
        list.splice(index, 1);
        env.change(node.path, list);
      });
      tools.append(edit, del);
      foot.append(tools);
    }
    foot.append(act);
    card.append(foot);
    if (env.editable && env.ui['edit:' + node.path] === item.id && item.id) card.append(cardEditor(item, index));
    return card;
  }

  function cardEditor(item, index) {
    const set = (field, value) => changeListItem(env, node.path, index, field, value);
    const ed = h('div', { class: 'sh-card-editor' });
    const row = (label, input) => h('label', { class: 'sh-ed-row' }, h('span', null, label), input);
    ed.append(row('Nome', textInput(item.name, v => set('name', v))));
    ed.append(row('Ícone', textInput(item.icon || '', v => set('icon', v || null), { placeholder: 'emoji' })));
    const costRow = h('div', { class: 'sh-ed-inline' });
    costRow.append(row('Custo', numberInput(item.cost ?? 0, v => set('cost', v))));
    const resOpts = [{ value: '', label: '—' }, ...(env.system.resources || []).map(r => ({ value: r.path, label: r.label }))];
    costRow.append(row('Recurso', makeSelect(resOpts, item.costResource || '', v => set('costResource', v || null))));
    ed.append(costRow);
    const elemKeys = Object.keys(elements);
    if (elemKeys.length) ed.append(row('Elemento', makeSelect([{ value: '', label: '—' }, ...elemKeys], item.element || '', v => set('element', v || null))));
    else ed.append(row('Elemento/Escola', textInput(item.element || '', v => set('element', v || null))));
    const desc = h('textarea', { class: 'sh-input sh-textarea', rows: 3 });
    desc.value = item.description || '';
    desc.addEventListener('change', () => set('description', desc.value));
    ed.append(row('Descrição', desc));
    const fInput = textInput(item.formula || '', v => {
      const err = v ? validateFormula(v) : null;
      fErr.textContent = err || '';
      if (!err) set('formula', v || null);
    }, { placeholder: 'ex.: 8d8 + @atributos.PRE' });
    const fErr = h('div', { class: 'sh-ed-error' });
    ed.append(row('Fórmula', h('div', null, fInput, fErr)));
    const flags = h('div', { class: 'sh-ed-inline' });
    const dmg = h('input', { type: 'checkbox', class: 'sh-check', checked: !!item.damage });
    dmg.addEventListener('change', () => set('damage', dmg.checked || null));
    const heal = h('input', { type: 'checkbox', class: 'sh-check', checked: !!item.heal });
    heal.addEventListener('change', () => set('heal', heal.checked || null));
    flags.append(h('label', { class: 'sh-ed-check' }, dmg, ' Causa dano'), h('label', { class: 'sh-ed-check' }, heal, ' Cura'));
    ed.append(flags);
    ed.append(row('Rótulo do botão', textInput(item.actionLabel || '', v => set('actionLabel', v || null), { placeholder: 'Rolar / Ativar / Marcar' })));
    // área
    const area = item.area || {};
    const areaRow = h('div', { class: 'sh-ed-inline' });
    areaRow.append(row('Área', makeSelect([{ value: '', label: 'Nenhuma' }, ...Object.entries(AREA_LABELS).map(([value, label]) => ({ value, label }))], area.shape || '', v => {
      set('area', v ? { shape: v, size: area.size || 6, angle: area.angle || (v === 'cone' ? 60 : undefined) } : null);
    })));
    if (area.shape) {
      areaRow.append(row('Tamanho (m)', numberInput(area.size ?? 6, v => set('area', { ...area, size: v }))));
      if (area.shape === 'cone') areaRow.append(row('Ângulo', numberInput(area.angle ?? 60, v => set('area', { ...area, angle: v }))));
    }
    ed.append(areaRow);
    // condição
    const cond = item.condition || {};
    const condRow = h('div', { class: 'sh-ed-inline' });
    condRow.append(row('Condição', makeSelect([{ value: '', label: 'Nenhuma' }, ...(env.system.conditions || []).map(c => ({ value: c.id, label: `${c.icon || ''} ${c.label}` }))], cond.id || '', v => {
      set('condition', v ? { id: v, rounds: cond.rounds || null } : null);
    })));
    if (cond.id) condRow.append(row('Rodadas', numberInput(cond.rounds ?? 0, v => set('condition', { ...cond, rounds: v || null }))));
    ed.append(condRow);
    // resistência
    const save = item.save || {};
    const saveRow = h('div', { class: 'sh-ed-inline' });
    saveRow.append(row('Resistência', makeSelect([{ value: '', label: 'Nenhuma' }, ...(env.system.saves || []).map(s => ({ value: s.id, label: s.label }))], save.id || '', v => {
      set('save', v ? { id: v, dc: save.dc || 10 } : null);
    })));
    if (save.id) saveRow.append(row('DT', numberInput(save.dc ?? 10, v => set('save', { ...save, dc: v }))));
    ed.append(saveRow);
    const close = h('button', { class: 'sh-add-btn', type: 'button' }, 'Concluir');
    close.addEventListener('click', () => { env.ui['edit:' + node.path] = null; lastSig = null; rebuild(); });
    ed.append(close);
    return ed;
  }

  function rebuild() {
    const list = listOf(env, node.path);
    const sig = JSON.stringify([list, env.ui['edit:' + node.path] || null, env.editable]);
    if (sig === lastSig) return;
    whenNotEditing(listEl, () => {
      const list2 = listOf(env, node.path);
      lastSig = JSON.stringify([list2, env.ui['edit:' + node.path] || null, env.editable]);
      listEl.textContent = '';
      if (!list2.length) listEl.append(h('div', { class: 'sh-empty' }, node.emptyText || 'Nenhum item.'));
      list2.forEach((item, i) => listEl.append(renderCard(item || {}, i)));
    });
  }
  return { el, update: rebuild };
});

registerComponent('items', (node, env) => {
  const el = h('div', { class: 'sh-items' });
  if (node.title) el.append(h('div', { class: 'sh-label sh-items-title' }, node.title));
  const columns = node.columns || [{ key: 'name', label: 'Item', kind: 'text' }, { key: 'qtd', label: 'Qtd', kind: 'number', width: '56px' }];
  const table = h('table', { class: 'sh-items-table' });
  const thead = h('thead', null, h('tr', null, h('th', null, ''), columns.map(c => h('th', { style: c.width ? `width:${c.width}` : '' }, c.label || c.key)), h('th', null, '')));
  const tbody = h('tbody');
  table.append(thead, tbody);
  el.append(table);
  const totalEl = node.total ? h('div', { class: 'sh-items-total' }) : null;
  if (totalEl) el.append(totalEl);
  if (env.editable) {
    const add = h('button', { class: 'sh-add-btn', type: 'button' }, '+ ', node.addLabel || 'Adicionar item');
    add.addEventListener('click', () => {
      const list = deepClone(listOf(env, node.path));
      list.push({ ...deepClone(node.defaults || { name: 'Novo item', qtd: 1 }), id: uid('it') });
      env.change(node.path, list);
    });
    el.append(add);
  }
  let lastSig = null;
  function rebuild() {
    const list = listOf(env, node.path);
    const sig = JSON.stringify([list, env.editable]);
    if (sig === lastSig) return;
    whenNotEditing(tbody, () => {
      const l = listOf(env, node.path);
      lastSig = JSON.stringify([l, env.editable]);
      tbody.textContent = '';
      l.forEach((item, i) => {
        const tr = h('tr');
        const useTd = h('td', { class: 'sh-item-use' });
        if (item.formula || node.usable) {
          const b = h('button', { class: 'sh-dice-btn', type: 'button', title: item.formula ? `Usar (${item.formula})` : 'Usar' }, '🎲');
          b.addEventListener('click', () => {
            if (env.ctx.useItem) env.ctx.useItem(deepClone(item), `data.${node.path}.${i}`);
            else if (item.formula) env.roll(item.formula, { flavor: item.name });
          });
          useTd.append(b);
        }
        tr.append(useTd);
        for (const c of columns) {
          const td = h('td');
          const v = item[c.key];
          if (env.editable) {
            let inp;
            if (c.kind === 'number') inp = numberInput(v ?? 0, nv => changeListItem(env, node.path, i, c.key, nv));
            else if (c.kind === 'checkbox') {
              inp = h('input', { type: 'checkbox', class: 'sh-check', checked: !!v });
              inp.addEventListener('change', () => changeListItem(env, node.path, i, c.key, inp.checked));
            } else if (c.kind === 'select') inp = makeSelect(c.options, v, nv => changeListItem(env, node.path, i, c.key, nv));
            else if (c.kind === 'formula') {
              inp = textInput(v || '', nv => { if (!nv || !validateFormula(nv)) changeListItem(env, node.path, i, c.key, nv || null); else inp.classList.add('invalid'); }, { placeholder: '1d6+2' });
            } else inp = textInput(v || '', nv => changeListItem(env, node.path, i, c.key, nv));
            td.append(inp);
          } else td.textContent = c.kind === 'checkbox' ? (v ? '✓' : '') : fmt(v ?? '');
          tr.append(td);
        }
        const delTd = h('td', { class: 'sh-item-del' });
        if (env.editable) {
          const del = h('button', { class: 'sh-icon-btn', type: 'button', title: 'Remover' }, '✕');
          del.addEventListener('click', () => {
            const list2 = deepClone(listOf(env, node.path));
            list2.splice(i, 1);
            env.change(node.path, list2);
          });
          delTd.append(del);
        }
        tr.append(delTd);
        tbody.append(tr);
      });
      if (!l.length) tbody.append(h('tr', null, h('td', { colspan: columns.length + 2, class: 'sh-empty' }, node.emptyText || 'Vazio.')));
      if (totalEl) {
        const t = l.reduce((s, it) => s + toNum(it[node.total.key]) * (node.total.multiplyBy ? toNum(it[node.total.multiplyBy], 1) : 1), 0);
        totalEl.textContent = `${node.total.label || 'Total'}: ${fmt(t)}${node.total.max ? ' / ' + fmt(env.evalSafe(node.total.max, {}, 0)) : ''}`;
      }
    });
  }
  return { el, update: rebuild };
});

// ---------------------------------------------------------------------------
// Condições
// ---------------------------------------------------------------------------

registerComponent('conditions', (node, env) => {
  const el = h('div', { class: 'sh-conditions' + (env.compact ? ' compact' : '') });
  if (node.label !== false && !env.compact) el.append(h('div', { class: 'sh-label' }, node.label || 'Condições'));
  const list = h('div', { class: 'sh-cond-list' });
  el.append(list);
  const conds = env.ctx.conditions || env.system.conditions || [];
  let addSel = null;
  // V8 (1.1c): condições são só do mestre e das regras — o jogador vê, mas não adiciona nem remove (o servidor também recusa)
  const canEditConds = !!env.editable && !!(env.ctx.gm ?? window.vtt?.store?.isGM);
  if (canEditConds && !env.compact) {
    addSel = h('select', { class: 'sh-input sh-cond-add' });
    addSel.append(h('option', { value: '' }, '+ Adicionar condição'));
    conds.forEach(c => addSel.append(h('option', { value: c.id }, `${c.icon || ''} ${c.label}`)));
    addSel.addEventListener('change', () => {
      const c = conds.find(x => x.id === addSel.value);
      addSel.value = '';
      if (!c) return;
      const effects = deepClone(env.actor?.effects || []);
      effects.push({ id: uid('ef'), conditionId: c.id, label: c.label, icon: c.icon || '', rounds: null, origin: null });
      env.changeRoot('effects', effects);
    });
    el.append(addSel);
  }
  let lastSig = null;
  return {
    el,
    update() {
      const effects = env.actor?.effects || [];
      const sig = JSON.stringify(effects);
      if (sig === lastSig) return;
      lastSig = sig;
      list.textContent = '';
      if (!effects.length && !env.compact) list.append(h('span', { class: 'sh-empty' }, 'Nenhuma condição ativa.'));
      effects.forEach(ef => {
        const c = conds.find(x => x.id === ef.conditionId) || {};
        const chip = h('span', { class: 'sh-cond-chip', title: c.description || ef.label || '' });
        if (c.color) chip.style.setProperty('--cond-color', c.color);
        chip.append(h('span', { class: 'sh-cond-icon' }, ef.icon || c.icon || '•'), ' ', ef.label || c.label || ef.conditionId);
        if (ef.rounds !== null && ef.rounds !== undefined) chip.append(h('span', { class: 'sh-cond-rounds' }, `${ef.rounds}r`));
        if (canEditConds) {
          const x = h('button', { class: 'sh-cond-remove', type: 'button', title: 'Remover' }, '✕');
          x.addEventListener('click', () => env.changeRoot('effects', (env.actor?.effects || []).filter(e => e.id !== ef.id)));
          chip.append(x);
        }
        list.append(chip);
      });
    },
  };
});
