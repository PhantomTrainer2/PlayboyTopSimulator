// V8 (1.1b) — paleta de cores das fichas (editor + presets + persistência).
// Uma paleta é um conjunto de cores escolhido pelo jogador (guardado no navegador dele) que vale para TODAS as fichas
// e para o HUD de combate. Sem paleta = padrão legível (ardósia grafite, texto claro, rótulos dourados — sheets.css).
// A paleta vira variáveis CSS (--sh-*) inline na raiz de cada ficha + a classe `sh-custom`, que faz os temas por
// sistema (D&D, Cthulhu, Tormenta, Ordem) obedecerem a paleta em vez de cores fixas.
//   getPalette() → { preset, colors } | null · setPalette(p|null) · applyPalette(el) · onPaletteChange(fn) → off
//   barVar(path, label, fallback) → valor CSS para --res-color (usa --sh-bar-hp/-mana/-stam quando o recurso combina)
//   contrast(a, b) → razão WCAG · openPaletteEditor(app)

import { h, openWindow, closeWindow, isWindowOpen } from './dom.js';

const KEY = 'vtt:sheetPalette';
const EVT = 'vtt:sheetpalette';

export const FIELDS = [
  { id: 'bg', label: 'Fundo da ficha' },
  { id: 'panel', label: 'Menus e cartões' },
  { id: 'text', label: 'Texto principal' },
  { id: 'label', label: 'Rótulos e títulos' },
  { id: 'hp', label: 'Barra de vida (HP)' },
  { id: 'mana', label: 'Barra de mana' },
  { id: 'stamina', label: 'Barra de fôlego/stamina' },
  { id: 'border', label: 'Bordas' },
  { id: 'accent', label: 'Destaques' },
];

/** Padrão legível: é o que o CSS já traz (sem paleta ativa). Serve de base do editor e do "Restaurar Padrão". */
export const DEFAULT_COLORS = { bg: '#1e222a', panel: '#272c37', text: '#f0ede6', label: '#e5c07b', hp: '#ef5350', mana: '#4fa3ff', stamina: '#5fd38d', border: '#444c5e', accent: '#e5c07b' };

export const PRESETS = [
  { id: 'default', name: 'Padrão (alto contraste)', colors: DEFAULT_COLORS },
  { id: 'parchment', name: 'Pergaminho Clássico', colors: { bg: '#f2e8d0', panel: '#faf4e4', text: '#2a1c12', label: '#8e1b1b', hp: '#b3261e', mana: '#2f5fa8', stamina: '#3a7d44', border: '#b79c6b', accent: '#8e1b1b' } },
  { id: 'grimoire', name: 'Grimório Noturno', colors: { bg: '#15132a', panel: '#1f1c3d', text: '#ece8ff', label: '#c9a7ff', hp: '#ff5c7a', mana: '#5aa2ff', stamina: '#52d6a0', border: '#4a4482', accent: '#b18cff' } },
  { id: 'obsidian', name: 'Obsidiana & Ouro', colors: { bg: '#0d0d10', panel: '#18181d', text: '#f3ead2', label: '#d4af37', hp: '#e5483b', mana: '#4a8fe0', stamina: '#3fb67a', border: '#5a4a1c', accent: '#d4af37' } },
  { id: 'neon', name: 'Cyberpunk Neon', colors: { bg: '#0a0a16', panel: '#13132b', text: '#e6f7ff', label: '#00f0ff', hp: '#ff2b6a', mana: '#00d9ff', stamina: '#b6ff3b', border: '#4a2f8a', accent: '#ff2bd6' } },
  { id: 'contrast', name: 'Alto Contraste', colors: { bg: '#000000', panel: '#101010', text: '#ffffff', label: '#ffe14d', hp: '#ff5252', mana: '#52c7ff', stamina: '#62ff80', border: '#ffffff', accent: '#ffe14d' } },
];

const HEX = /^#[0-9a-fA-F]{6}$/;

// ---------------------------------------------------------------- contraste (WCAG)
function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a, b) {
  if (!HEX.test(a) || !HEX.test(b)) return 21;
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// ---------------------------------------------------------------- persistência
let cache;
function read() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!p || typeof p !== 'object' || !p.colors) return null;
    const colors = {};
    for (const f of FIELDS) colors[f.id] = HEX.test(p.colors[f.id]) ? p.colors[f.id] : DEFAULT_COLORS[f.id];
    return { preset: typeof p.preset === 'string' ? p.preset : 'custom', colors };
  } catch { return null; }
}
/** Paleta ativa ({ preset, colors }) ou null (= padrão do CSS). */
export function getPalette() {
  if (cache === undefined) cache = read();
  return cache;
}
let hostApp = null;
/** Guarda a paleta (null = restaurar o padrão), avisa as fichas abertas e espelha em app.settings. */
export function setPalette(p) {
  cache = p && p.preset !== 'default' ? { preset: p.preset || 'custom', colors: { ...DEFAULT_COLORS, ...p.colors } } : null;
  try { if (cache) localStorage.setItem(KEY, JSON.stringify(cache)); else localStorage.removeItem(KEY); } catch { }
  if (hostApp?.settings) { if (cache) hostApp.settings.sheetPalette = cache; else delete hostApp.settings.sheetPalette; try { hostApp.saveSettings?.(); } catch { } }
  try { window.dispatchEvent(new CustomEvent(EVT)); } catch { }
}
export function initPalette(app) { hostApp = app; }
export function onPaletteChange(fn) {
  window.addEventListener(EVT, fn);
  return () => window.removeEventListener(EVT, fn);
}

// ---------------------------------------------------------------- aplicação na raiz da ficha
const VARS = ['--sh-danger', '--sh-ok', '--sh-bg', '--sh-panel', '--sh-panel-2', '--sh-text', '--sh-dim', '--sh-label', '--sh-name', '--sh-border', '--sh-accent', '--sh-input-bg', '--sh-bar-hp', '--sh-bar-mana', '--sh-bar-stam'];
/** Liga/desliga a paleta no elemento raiz (.sheet ou .hud). */
export function applyPalette(el, palette = getPalette(), { glass = false } = {}) {
  if (!el) return;
  const s = el.style;
  if (!palette) {
    for (const v of VARS) s.removeProperty(v);
    s.removeProperty('background');
    s.removeProperty('color');
    el.classList.remove('sh-custom');
    return;
  }
  const c = palette.colors;
  // HUD compacta (.chud, vidro escuro com textos próprios): só as cores das barras e o destaque — fundo e texto ficam como são
  if (glass) {
    s.setProperty('--sh-accent', c.accent);
    s.setProperty('--sh-bar-hp', c.hp);
    s.setProperty('--sh-bar-mana', c.mana);
    s.setProperty('--sh-bar-stam', c.stamina);
    return;
  }
  const hud = el.classList.contains('hud');
  s.setProperty('--sh-bg', c.bg);
  s.setProperty('--sh-panel', c.panel);
  s.setProperty('--sh-panel-2', `color-mix(in srgb, ${c.panel} 86%, ${c.text})`);
  s.setProperty('--sh-text', c.text);
  s.setProperty('--sh-dim', `color-mix(in srgb, ${c.text} 76%, ${c.bg})`);
  s.setProperty('--sh-label', c.label);
  s.setProperty('--sh-name', c.label);
  s.setProperty('--sh-border', c.border);
  s.setProperty('--sh-accent', c.accent);
  s.setProperty('--sh-input-bg', `color-mix(in srgb, ${c.bg} 55%, ${c.panel})`);
  // vermelho de alerta legível sobre o fundo escolhido (claro → vinho; escuro → coral)
  s.setProperty('--sh-danger', lum(c.bg) > 0.35 ? '#a31f17' : '#ff7b7b');
  s.setProperty('--sh-ok', lum(c.bg) > 0.35 ? '#1f6b3a' : '#5fd38d');
  s.setProperty('--sh-bar-hp', c.hp);
  s.setProperty('--sh-bar-mana', c.mana);
  s.setProperty('--sh-bar-stam', c.stamina);
  // fundo sólido (os temas por sistema usam gradientes fixos)
  s.setProperty('background', hud ? `color-mix(in srgb, ${c.bg} 92%, transparent)` : c.bg);
  s.setProperty('color', c.text);
  el.classList.add('sh-custom');
}

// ---------------------------------------------------------------- cor das barras por tipo de recurso
const KIND_RX = [
  ['stam', /stamina|f[oô]lego|folego|vigor|energia|cansa[cç]o|fadiga/i],
  ['mana', /mana|\bpm\b|\bmp\b|\bpe\b|pontos? de (magia|esfor[cç]o|energia)|esp[ií]rito|san\b|sanidade|foco|ki\b|qi\b|psi/i],
  ['hp', /\bpv\b|\bhp\b|vida|sa[uú]de|vitalidade|health|ferida|integridade/i],
];
/** 'hp' | 'mana' | 'stam' | null — pelo caminho/rótulo do recurso. */
export function barKind(path, label = '') {
  const s = `${path || ''} ${label || ''}`;
  for (const [k, rx] of KIND_RX) if (rx.test(s)) return k;
  return null;
}
/** Valor de CSS para --res-color: a cor da paleta (hp/mana/stamina) com a cor original do sistema de reserva. */
export function barVar(path, label, fallback) {
  const k = barKind(path, label);
  const def = { hp: DEFAULT_COLORS.hp, mana: DEFAULT_COLORS.mana, stam: DEFAULT_COLORS.stamina }[k];
  if (!k) return fallback;
  return `var(--sh-bar-${k}, ${def})`;
}

// ---------------------------------------------------------------- editor
const EDITOR_ID = 'sheet-palette';
/** Janela "🎨 Cores das fichas": presets, uma cor por campo, restaurar padrão. Vale para todas as fichas. */
export function openPaletteEditor(app) {
  if (isWindowOpen(EDITOR_ID)) closeWindow(EDITOR_ID);
  const state = { preset: getPalette()?.preset || 'default', colors: { ...DEFAULT_COLORS, ...(getPalette()?.colors || {}) } };
  const box = h('div.sheet-pal');
  const presetRow = h('div.sheet-pal-presets');
  const fieldsBox = h('div.sheet-pal-fields');
  const preview = h('div.sheet-pal-preview');
  const warn = h('div.sheet-pal-warn');
  const commit = () => setPalette({ preset: state.preset, colors: state.colors });

  const draw = () => {
    presetRow.textContent = '';
    for (const p of PRESETS) {
      const b = h('button.sheet-pal-preset' + (state.preset === p.id ? '.on' : ''), { type: 'button', title: p.name, onclick: () => { state.preset = p.id; state.colors = { ...p.colors }; commit(); draw(); } },
        h('span.sheet-pal-sw', { style: { background: p.colors.bg, color: p.colors.text, borderColor: p.colors.border } }, h('b', { style: { color: p.colors.label } }, 'Aa'), h('i', { style: { background: p.colors.hp } }), h('i', { style: { background: p.colors.mana } }), h('i', { style: { background: p.colors.stamina } })),
        h('span', p.name));
      presetRow.append(b);
    }
    fieldsBox.textContent = '';
    for (const f of FIELDS) {
      const inp = h('input', { type: 'color', value: state.colors[f.id] });
      inp.addEventListener('input', () => { state.colors[f.id] = inp.value; state.preset = 'custom'; commit(); paint(); presetRow.querySelectorAll('.on').forEach(x => x.classList.remove('on')); });
      fieldsBox.append(h('label.sheet-pal-field', inp, h('span', f.label)));
    }
    paint();
  };
  const paint = () => {
    const c = state.colors;
    preview.style.background = c.bg; preview.style.color = c.text; preview.style.borderColor = c.border;
    preview.textContent = '';
    preview.append(
      h('div.sheet-pal-card', { style: { background: c.panel, borderColor: c.border } },
        h('b', { style: { color: c.label } }, 'NOME DO PERSONAGEM'),
        h('span', ' — texto principal de exemplo, 1d20+5'),
        h('div.sheet-pal-bars', ...[['PV', c.hp, 0.8], ['PM', c.mana, 0.55], ['FÔLEGO', c.stamina, 0.7]].map(([n, col, w]) => h('div', h('small', { style: { color: c.label } }, n), h('div.sheet-pal-track', { style: { borderColor: c.border } }, h('div', { style: { width: w * 100 + '%', background: col } })))))));
    const r1 = contrast(c.text, c.bg), r2 = contrast(c.text, c.panel), r3 = contrast(c.label, c.panel), r4 = contrast(c.label, c.bg);
    const low = [];
    if (Math.min(r1, r2) < 4.5) low.push('texto principal');
    if (Math.min(r3, r4) < 4.5) low.push('rótulos');
    warn.textContent = low.length ? `⚠️ Pouco contraste em: ${low.join(' e ')} (mínimo recomendado 4,5:1). Texto/fundo: ${Math.min(r1, r2).toFixed(1)}:1.` : `✅ Boa leitura — texto ${Math.min(r1, r2).toFixed(1)}:1, rótulos ${Math.min(r3, r4).toFixed(1)}:1.`;
    warn.classList.toggle('bad', low.length > 0);
  };
  box.append(
    h('div.hint', 'Escolha um tema pronto ou ajuste cada cor. A mudança vale na hora para todas as fichas abertas e fica salva neste navegador.'),
    presetRow, fieldsBox, preview, warn,
    h('div.panel-toolbar', h('button', { type: 'button', onclick: () => { state.preset = 'default'; state.colors = { ...DEFAULT_COLORS }; setPalette(null); draw(); } }, '↩ Restaurar Padrão')));
  draw();
  ensureStyle();
  openWindow(EDITOR_ID, { title: '🎨 Cores das fichas', content: box, width: 460 });
}

function ensureStyle() {
  if (document.getElementById('sheet-pal-css')) return;
  const s = document.createElement('style');
  s.id = 'sheet-pal-css';
  s.textContent = `
.sheet-pal { display: flex; flex-direction: column; gap: 10px; padding: 4px 2px; }
.sheet-pal-presets { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.sheet-pal-preset { display: flex; flex-direction: column; align-items: stretch; gap: 4px; padding: 5px; font-size: 11px; text-align: center; }
.sheet-pal-preset.on { border-color: var(--accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent); }
.sheet-pal-sw { display: flex; align-items: center; gap: 3px; padding: 5px 6px; border: 1px solid; border-radius: 6px; }
.sheet-pal-sw i { flex: 1; height: 6px; border-radius: 3px; display: block; }
.sheet-pal-sw b { margin-right: 3px; }
.sheet-pal-fields { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 12px; }
.sheet-pal-field { display: flex; align-items: center; gap: 8px; font-size: 12px; }
.sheet-pal-field input[type=color] { width: 40px; height: 26px; flex: none; }
.sheet-pal-preview { border: 1px solid; border-radius: 8px; padding: 10px; }
.sheet-pal-card { border: 1px solid; border-radius: 6px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.sheet-pal-bars { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.sheet-pal-bars small { font-size: 10px; font-weight: 700; }
.sheet-pal-track { height: 8px; border: 1px solid; border-radius: 4px; overflow: hidden; background: rgba(0,0,0,.35); }
.sheet-pal-track > div { height: 100%; }
.sheet-pal-warn { font-size: 12px; color: var(--ok, #3ddc84); }
.sheet-pal-warn.bad { color: var(--warn, #f5a524); }`;
  document.head.append(s);
}
