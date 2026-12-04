// Mini-toolkit de interface: criação de elementos, janelas flutuantes, toasts, menus e diálogos.
import { escapeHtml, getPath } from '../core/util.js';

/** h('div.classe#id', { onclick, style, ... }, ...filhos) */
export function h(sel, props = {}, ...children) {
  const m = /^([a-z0-9-]+)?((?:[.#][\w-]+)*)$/i.exec(sel) || [];
  const el = document.createElement(m[1] || 'div');
  for (const part of (m[2] || '').match(/[.#][\w-]+/g) || []) {
    if (part[0] === '.') el.classList.add(part.slice(1));
    else el.id = part.slice(1);
  }
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { children.unshift(props); props = {}; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'class') el.className += ' ' + v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------------------------------------------------------------- toasts
let toastBox = null;
export function toast(text, type = 'info', ms = 3500) {
  if (!toastBox) { toastBox = h('div.toasts'); document.body.appendChild(toastBox); }
  const t = h('div.toast.' + type, text);
  toastBox.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

// ---------------------------------------------------------------- janelas
let zTop = 100;
const windows = new Map();
// V5 (9): posição das janelas lembrada por id (ui/layout.js liga em app.settings): { get(id) → [x,y]|null, set(id, [x,y]) }
let winMemory = null;
export function setWindowMemory(m) { winMemory = m; }
const clampWin = (el, x, y) => [Math.max(-el.offsetWidth + 80, Math.min(innerWidth - 80, x)), Math.max(0, Math.min(innerHeight - 40, y))];
/** Volta todas as janelas abertas para a posição padrão (a memória é limpa por quem chama). */
export function resetWindowPositions() {
  for (const w of windows.values()) if (w.home) { w.el.style.left = w.home[0] + 'px'; w.el.style.top = w.home[1] + 'px'; }
}
export function openWindow(id, { title, content, width = 420, height = null, x = null, y = null, onClose, className = '', resizable = true } = {}) {
  if (windows.has(id)) {
    const w = windows.get(id);
    w.el.style.zIndex = ++zTop;
    if (content) { clear(w.body); append(w.body, [content]); }
    if (title) w.titleEl.textContent = title;
    w.el.classList.remove('min');
    return w;
  }
  const titleEl = h('span.win-title', title || '');
  const body = h('div.win-body');
  const btnMin = h('button.win-btn', { title: 'Minimizar', onclick: () => el.classList.toggle('min') }, '–');
  const btnClose = h('button.win-btn', { title: 'Fechar', onclick: () => closeWindow(id) }, '✕');
  const head = h('div.win-head', titleEl, h('div.win-actions', btnMin, btnClose));
  const el = h('div.window' + (className ? '.' + className.split(' ').join('.') : ''), head, body);
  el.style.width = width + 'px';
  if (height) el.style.height = height + 'px';
  const count = windows.size;
  const home = [x ?? Math.max(10, (innerWidth - width) / 2 + (count % 6) * 26 - 160), y ?? 70 + (count % 6) * 26];
  el.style.left = home[0] + 'px';
  el.style.top = home[1] + 'px';
  el.style.zIndex = ++zTop;
  if (resizable) el.classList.add('resizable');
  document.body.appendChild(el);
  if (content) append(body, [content]);
  // posição salva (o jogador arrastou esta janela antes)
  const saved = x == null && y == null ? winMemory?.get(id) : null;
  if (saved) {
    let [sx, sy] = clampWin(el, saved[0], saved[1]);
    // outra janela da mesma família já está ali (duas fichas): escadinha
    for (let k = 0; k < 6 && [...windows.values()].some(o => o.el.offsetLeft === Math.round(sx) && o.el.offsetTop === Math.round(sy)); k++) { sx += 26; sy += 26; }
    el.style.left = sx + 'px'; el.style.top = sy + 'px';
  }
  el.addEventListener('pointerdown', () => { el.style.zIndex = ++zTop; });
  // arrastar pela barra de título
  head.addEventListener('pointerdown', ev => {
    if (ev.target.closest('button')) return;
    const sx = ev.clientX, sy = ev.clientY, ox = el.offsetLeft, oy = el.offsetTop;
    head.setPointerCapture(ev.pointerId);
    let moved = false;
    const move = e => {
      const [nx, ny] = clampWin(el, ox + e.clientX - sx, oy + e.clientY - sy);
      el.style.left = nx + 'px';
      el.style.top = ny + 'px';
      moved = true;
    };
    const up = () => {
      head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up);
      if (moved) try { winMemory?.set(id, [el.offsetLeft, el.offsetTop]); } catch { }
    };
    head.addEventListener('pointermove', move);
    head.addEventListener('pointerup', up);
  });
  const w = { id, el, body, titleEl, onClose, home };
  windows.set(id, w);
  return w;
}
export function closeWindow(id) {
  const w = windows.get(id);
  if (!w) return;
  windows.delete(id);
  try { w.onClose?.(); } catch (e) { console.error(e); }
  w.el.remove();
}
export function isWindowOpen(id) { return windows.has(id); }
export function getWindow(id) { return windows.get(id); }

// ---------------------------------------------------------------- menu de contexto
let ctxMenu = null;
export function contextMenu(x, y, items) {
  closeContextMenu();
  ensureCtxStyle();
  const el = h('div.ctx-menu');
  const button = it => h('button.ctx-item' + (it.danger ? '.danger' : '') + (it.fav ? '.fav' : ''), {
    disabled: it.disabled,
    onclick: () => { closeContextMenu(); it.action?.(); },
  }, h('span.ctx-icon', it.icon || ''), it.label);
  // V7 (43): grupos (dropdowns) — { group: true, icon, label, items } abre/fecha no lugar; um aberto por vez
  const groups = [];
  const main = h('div.ctx-main');
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { main.appendChild(h('div.ctx-sep')); continue; }
    if (it.header) { main.appendChild(h('div.ctx-header', it.header)); continue; }
    if (it.group === true && Array.isArray(it.items)) {
      const sub = h('div.ctx-sub', { hidden: true }, it.items.filter(Boolean).map(s => (s === '-' ? h('div.ctx-sep') : button(s))));
      const caret = h('span.ctx-caret', '▸');
      const btn = h('button.ctx-item.ctx-group', { title: it.items.filter(s => s && s.label).map(s => s.label).join(' · ') }, h('span.ctx-icon', it.icon || ''), h('span.ctx-glabel', it.label), h('span.ctx-count', String(it.items.filter(s => s && s.label).length)), caret);
      const g = { sub, caret, btn };
      const toggle = (open = sub.hidden) => {
        for (const o of groups) if (o !== g && !o.sub.hidden) { o.sub.hidden = true; o.caret.textContent = '▸'; o.btn.classList.remove('open'); }
        sub.hidden = !open; caret.textContent = open ? '▾' : '▸'; btn.classList.toggle('open', open);
        placeInViewport(el, x, y);
      };
      // V8 (1.2b): grupos abrem SÓ por clique explícito (antes abriam sozinhos ao passar o mouse)
      btn.addEventListener('click', ev => { ev.stopPropagation(); toggle(); });
      groups.push(g);
      main.append(btn, sub);
      continue;
    }
    main.appendChild(button(it));
  }
  // busca rápida (menus grandes): filtra todos os itens, inclusive os de dentro dos grupos
  if (items.search) {
    const flat = [];
    for (const it of items) { if (!it || it === '-' || it.header) continue; if (it.group === true) flat.push(...it.items.filter(s => s && s.label)); else flat.push(it); }
    const results = h('div.ctx-results', { hidden: true });
    const input = h('input.ctx-search', { type: 'search', placeholder: '🔎 Buscar no menu…' });
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    input.addEventListener('input', () => {
      const q = norm(input.value.trim());
      results.textContent = '';
      main.hidden = !!q; results.hidden = !q;
      if (q) { const hit = flat.filter(it => norm(it.label).includes(q)); for (const it of hit) results.appendChild(button(it)); if (!hit.length) results.appendChild(h('div.ctx-header', 'Nada encontrado')); }
      placeInViewport(el, x, y);
    });
    input.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') { const b = results.querySelector('button'); if (b) b.click(); }
      if (ev.key === 'Escape') closeContextMenu();
      ev.stopPropagation();
    });
    el.append(input, results);
    setTimeout(() => input.focus({ preventScroll: true }), 30);
  }
  el.appendChild(main);
  document.body.appendChild(el);
  placeInViewport(el, x, y);
  ctxMenu = el;
  setTimeout(() => window.addEventListener('pointerdown', onOutside, true), 0);
  window.addEventListener('keydown', onCtxKey, true); // V8 (1.2b): ESC fecha o menu de qualquer lugar
}
function onCtxKey(e) { if (e.key === 'Escape' && ctxMenu) { e.stopPropagation(); e.preventDefault(); closeContextMenu(); } }
function ensureCtxStyle() {
  if (document.getElementById('ctx-groups-css')) return;
  const s = document.createElement('style');
  s.id = 'ctx-groups-css';
  s.textContent = `.ctx-group .ctx-glabel { flex: 1; }
.ctx-group .ctx-count { font-size: 11px; color: var(--text-dim); background: var(--panel-3); border-radius: 8px; padding: 0 6px; }
.ctx-group .ctx-caret { color: var(--text-dim); width: 12px; text-align: center; }
.ctx-group.open { background: var(--panel-3); }
.ctx-sub { margin: 2px 0 4px 14px; padding-left: 6px; border-left: 2px solid var(--border); }
.ctx-sub[hidden], .ctx-results[hidden], .ctx-main[hidden] { display: none; }
.ctx-item.fav .ctx-icon::after { content: '⭐'; font-size: 9px; margin-left: -4px; vertical-align: top; }
.ctx-search { width: calc(100% - 8px); margin: 2px 4px 6px; box-sizing: border-box; }`;
  document.head.appendChild(s);
}
/**
 * Mantém um menu flutuante inteiro dentro da janela: abre para cima/esquerda quando não cabe e,
 * se for mais alto que a tela, limita a altura e rola (nada fica fora do alcance do mouse).
 */
export function placeInViewport(el, x, y, margin = 6) {
  const vw = document.documentElement.clientWidth || innerWidth, vh = document.documentElement.clientHeight || innerHeight;
  const sc = parseFloat(getComputedStyle(el).scale) || 1; // V5 (9): menus com escala (ui/layout.js)
  el.style.maxHeight = (vh - margin * 2) / sc + 'px';
  el.style.overflowY = 'auto';
  const r = el.getBoundingClientRect();
  let left = x + r.width + margin > vw ? x - r.width : x;
  let top = y + r.height + margin > vh ? y - r.height : y;
  left = Math.max(margin, Math.min(left, vw - r.width - margin));
  top = Math.max(margin, Math.min(top, vh - r.height - margin));
  el.style.left = left + 'px';
  el.style.top = top + 'px';
}
function onOutside(e) { if (ctxMenu && !ctxMenu.contains(e.target)) closeContextMenu(); }
export function closeContextMenu() {
  if (ctxMenu) { ctxMenu.remove(); ctxMenu = null; }
  window.removeEventListener('pointerdown', onOutside, true);
  window.removeEventListener('keydown', onCtxKey, true);
}

// ---------------------------------------------------------------- diálogos
export function modal({ title, content, buttons = [{ label: 'OK', value: true, primary: true }], width = 420 }) {
  return new Promise(resolve => {
    const back = h('div.modal-back');
    const box = h('div.modal', { style: { width: width + 'px' } });
    const close = v => { back.remove(); resolve(v); };
    box.append(h('h3', title || ''), h('div.modal-body', content || ''), h('div.modal-actions', buttons.map(b => h('button' + (b.primary ? '.primary' : '') + (b.danger ? '.danger' : ''), { onclick: () => close(typeof b.value === 'function' ? b.value() : b.value) }, b.label))));
    back.appendChild(box);
    back.addEventListener('pointerdown', e => { if (e.target === back) close(null); });
    document.body.appendChild(back);
    setTimeout(() => box.querySelector('input,textarea,select')?.focus(), 30);
    box.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') { const p = buttons.find(b => b.primary); if (p) close(typeof p.value === 'function' ? p.value() : p.value); }
      if (e.key === 'Escape') close(null);
    });
  });
}
export async function prompt(title, value = '', { multiline = false, placeholder = '' } = {}) {
  const input = multiline ? h('textarea', { rows: 6, placeholder }) : h('input', { type: 'text', placeholder });
  input.value = value;
  const r = await modal({ title, content: input, buttons: [{ label: 'Cancelar', value: null }, { label: 'OK', primary: true, value: () => input.value }] });
  return r;
}
export function confirm(title, text = '') {
  return modal({ title, content: h('p', text), buttons: [{ label: 'Cancelar', value: false }, { label: 'Confirmar', primary: true, danger: true, value: true }] });
}

// ---------------------------------------------------------------- formulários declarativos
/**
 * Gera um formulário a partir de campos: { path, label, type, options, min, max, step, show(obj) }.
 * onChange(path, value) é chamado a cada alteração.
 */
export function buildForm(obj, fields, onChange, ctx = {}) {
  const root = h('div.form');
  const rows = [];
  for (const f of fields) {
    if (f.section) { root.appendChild(h('div.form-section', f.section)); continue; }
    if (f.type === 'custom') { const el = f.render(obj, onChange); if (el) { root.appendChild(el); rows.push({ row: el, f }); } continue; }
    const row = h('label.form-row' + (f.type === 'checkbox' ? '.check' : ''));
    const val = getPath(obj, f.path);
    let input;
    const emit = v => onChange(f.path, v);
    switch (f.type) {
      case 'checkbox':
        input = h('input', { type: 'checkbox', checked: !!val, onchange: e => emit(e.target.checked) });
        break;
      case 'select':
        input = h('select', { onchange: e => emit(coerce(e.target.value, f)) }, (typeof f.options === 'function' ? f.options(obj) : f.options).map(o => {
          const [v, l] = Array.isArray(o) ? o : [o.value ?? o.id ?? o, o.label ?? o];
          return h('option', { value: v, selected: String(v) === String(val ?? f.default ?? '') }, l);
        }));
        break;
      case 'range': {
        const out = h('span.range-val', fmt(val));
        input = h('div.range-wrap', h('input', { type: 'range', min: f.min ?? 0, max: f.max ?? 1, step: f.step ?? 0.01, value: val ?? 0, oninput: e => { out.textContent = fmt(Number(e.target.value)); emit(Number(e.target.value)); } }), out);
        break;
      }
      case 'color':
        input = h('input', { type: 'color', value: toHex(val), oninput: e => emit(e.target.value) });
        break;
      case 'number':
        input = h('input', { type: 'number', value: val ?? '', step: f.step ?? 'any', min: f.min, max: f.max, onchange: e => emit(e.target.value === '' ? null : Number(e.target.value)) });
        break;
      case 'textarea':
        input = h('textarea', { rows: f.rows || 4, value: val ?? '', placeholder: f.placeholder || '', onchange: e => emit(e.target.value) });
        input.value = val ?? '';
        break;
      case 'vec3': {
        const v = Array.isArray(val) ? val : [0, 0, 0];
        const ins = [0, 1, 2].map(i => h('input', { type: 'number', step: f.step ?? 0.1, value: round(v[i]), onchange: () => emit(ins.map(x => Number(x.value) || 0)) }));
        input = h('div.vec3', ins);
        break;
      }
      case 'vec2': {
        const v = Array.isArray(val) ? val : [0, 0];
        const ins = [0, 1].map(i => h('input', { type: 'number', step: f.step ?? 0.1, value: round(v[i]), onchange: () => emit(ins.map(x => Number(x.value) || 0)) }));
        input = h('div.vec3', ins);
        break;
      }
      case 'asset': {
        const txt = h('input', { type: 'text', value: val ?? '', placeholder: 'URL ou escolha na biblioteca', onchange: e => emit(e.target.value || null) });
        const btn = h('button.small', {
          type: 'button', onclick: async e => {
            e.preventDefault();
            const url = await ctx.pickAsset?.(f.assetType);
            if (url !== undefined && url !== null) { txt.value = url; emit(url); }
          },
        }, '📁');
        input = h('div.asset-input', txt, btn);
        break;
      }
      case 'button':
        input = h('button', { type: 'button', onclick: e => { e.preventDefault(); f.action?.(obj); } }, f.text || f.label);
        break;
      default:
        input = h('input', { type: 'text', value: val ?? '', placeholder: f.placeholder || '', onchange: e => emit(e.target.value) });
    }
    if (f.type === 'button') row.append(input);
    else if (f.type === 'checkbox') row.append(input, h('span', f.label));
    else row.append(h('span.form-label', f.label), input);
    if (f.hint) row.title = f.hint;
    rows.push({ row, f });
    root.appendChild(row);
  }
  const refreshVisibility = () => { for (const { row, f } of rows) if (f.show) row.style.display = f.show(obj) ? '' : 'none'; };
  refreshVisibility();
  root.refresh = refreshVisibility;
  return root;
}
function coerce(v, f) {
  if (f.numeric) return Number(v);
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}
function fmt(v) { return typeof v === 'number' ? (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2)) : ''; }
function round(n) { return Math.round((Number(n) || 0) * 1000) / 1000; }
function toHex(v) { return /^#[0-9a-f]{6}$/i.test(v || '') ? v : '#ffffff'; }

export function tabs(defs, active = 0, onChange) {
  const head = h('div.tabs-head');
  const body = h('div.tabs-body');
  const btns = defs.map((d, i) => h('button.tab' + (i === active ? '.active' : ''), { title: d.title || d.label, onclick: () => select(i) }, d.icon ? h('span.tab-icon', d.icon) : null, d.short === false ? null : h('span.tab-label', d.label)));
  head.append(...btns);
  const panes = defs.map((d, i) => { const p = h('div.tab-pane' + (i === active ? '.active' : '')); return p; });
  body.append(...panes);
  const rendered = new Set();
  function select(i) {
    btns.forEach((b, j) => b.classList.toggle('active', i === j));
    panes.forEach((p, j) => p.classList.toggle('active', i === j));
    if (!rendered.has(i) && defs[i].render) { rendered.add(i); defs[i].render(panes[i]); }
    defs[i].onShow?.(panes[i]);
    onChange?.(i);
  }
  const el = h('div.tabs', head, body);
  el.select = select;
  el.panes = panes;
  el.buttons = btns;
  select(active);
  return el;
}

export { escapeHtml };
