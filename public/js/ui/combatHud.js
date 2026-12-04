// V5, pedido 43 — HUD de combate (canto inferior esquerdo) ajustável e mais bonita/"slim".
//  • Compacta (padrão): retrato com anel da disposição, nome, barras finas (PV/PE/SAN… da HUD do sistema), até 4
//    números rápidos (CA, iniciativa… — clique rola quando o sistema define) e condições. Clique na barra edita o
//    valor; roda do mouse sobre a barra soma/subtrai 1. Brilho dourado quando é o turno do token.
//  • Completa: a HUD do sistema (ui/sheet.js renderHud), com partes que podem ser escondidas.
//  • Controles ao passar o mouse: ⤢ compacta/completa, ⚙ tamanho/transparência/partes, ✥ arrastar (ui/layout.js,
//    "lugar padrão" desfaz), ✕ esconder (o botão 🧾 mostra de novo).
// Preferências por navegador em app.settings.chud = { mode, size, opacity, parts: {...}, full: {...} }.
import { h, clear, placeInViewport } from './dom.js';
import { renderHud, computeDerived, getActorTypeDef } from './sheet.js';
import { getPath } from '../core/util.js';
import { applyPalette, onPaletteChange, barVar } from './sheetTheme.js'; // V8 (1.1b): paleta de cores do jogador

const SLIM_PARTS = [['portrait', 'Retrato'], ['bars', 'Barras (PV, PE…)'], ['stats', 'Números rápidos (CA, iniciativa…)'], ['conditions', 'Condições']];
const FULL_PARTS = [['title', 'Títulos'], ['portrait', 'Retrato'], ['attrs', 'Atributos'], ['skills', 'Perícias'], ['cards', 'Habilidades e itens'], ['conditions', 'Condições']];
const DISP = { hostile: '#e5484d', friendly: '#3ddc84', neutral: '#f5a524' };

export function installCombatHud(app) {
  injectStyle();
  const S = () => {
    const s = app.settings.chud ||= {};
    if (s.mode !== 'full') s.mode = 'slim';
    if (!(s.size > 0)) s.size = 1;
    if (!(s.opacity > 0)) s.opacity = 1;
    s.parts ||= {}; s.full ||= {};
    return s;
  };
  const save = () => app.saveSettings();
  const applyBox = box => {
    const s = S();
    box.style.setProperty('--chud-scale', s.size);
    box.style.setProperty('--chud-op', s.opacity);
    box.classList.toggle('chud-slim-mode', s.mode === 'slim');
    for (const [k] of FULL_PARTS) box.classList.toggle('chud-hide-' + k, s.mode === 'full' && s.full[k] === false);
  };

  app.hudRenderer = (box, ctx) => {
    const s = S();
    applyBox(box);
    const inner = s.mode === 'full' ? renderHud(box, ctx) : renderSlim(app, box, ctx, S);
    box.append(controls(app, box, S, save, applyBox));
    return inner;
  };
  app.combatHud = { settings: S, setMode: m => { S().mode = m === 'full' ? 'full' : 'slim'; save(); app._updateHud?.(true); } };
}

// ------------------------------------------------------------------ controles (aparecem ao passar o mouse)
function controls(app, box, S, save, applyBox) {
  const s = S();
  const btn = (icon, title, fn) => h('button.chud-btn', { title, onclick: ev => { ev.stopPropagation(); fn(ev); } }, icon);
  const grip = h('button.chud-btn.chud-grip', { title: 'Arrastar a HUD (⚙ → lugar padrão desfaz)' }, '✥');
  grip.addEventListener('pointerdown', ev => { if (ev.button === 0) app.layout?.dragPart('hud', ev); });
  return h('div.chud-ctl',
    btn(s.mode === 'slim' ? '⤢' : '⤡', s.mode === 'slim' ? 'HUD completa (atributos, habilidades…)' : 'HUD compacta', () => { S().mode = s.mode === 'slim' ? 'full' : 'slim'; save(); app._updateHud(true); }),
    btn('⚙', 'Ajustar: tamanho, transparência e partes visíveis', ev => openOptions(app, ev.currentTarget, box, S, save, applyBox)),
    grip,
    btn('✕', 'Esconder a HUD (o botão 🧾 mostra de novo)', () => { app.settings.hudHidden = true; save(); app._updateHud(); }));
}

let pop = null;
function closePop() { if (pop) { pop.remove(); pop = null; window.removeEventListener('pointerdown', outside, true); } }
function outside(e) { if (pop && !pop.contains(e.target)) closePop(); }

function openOptions(app, anchor, box, S, save, applyBox) {
  if (pop) return closePop();
  const s = S();
  const range = (label, key, min, max, after) => {
    const out = h('span.range-val', Math.round(s[key] * 100) + '%');
    return h('label.form-row', h('span.form-label', label), h('div.range-wrap',
      h('input', { type: 'range', min, max, step: 0.05, value: s[key], oninput: e => { s[key] = +e.target.value; out.textContent = Math.round(s[key] * 100) + '%'; applyBox(box); after?.(); save(); } }), out));
  };
  const parts = s.mode === 'full' ? FULL_PARTS : SLIM_PARTS;
  const bag = s.mode === 'full' ? s.full : s.parts;
  pop = h('div.chud-pop',
    h('div.chud-pop-title', s.mode === 'full' ? 'HUD completa' : 'HUD compacta'),
    range('Tamanho', 'size', 0.6, 1.5),
    range('Opacidade (sem o mouse)', 'opacity', 0.35, 1),
    h('div.form-section', 'Mostrar'),
    ...parts.map(([k, label]) => h('label.check-row', h('input', { type: 'checkbox', checked: bag[k] !== false, onchange: e => { bag[k] = e.target.checked; save(); if (s.mode === 'full') applyBox(box); else app._updateHud(true); } }), label)),
    h('div.panel-toolbar',
      h('button.mini', { onclick: () => { delete app.settings.ui?.off?.hud; app.layout?.apply(); save(); } }, '↺ Lugar padrão'),
      h('button.mini', { onclick: () => { Object.assign(s, { size: 1, opacity: 1, parts: {}, full: {} }); save(); closePop(); app._updateHud(true); } }, '↺ Tudo padrão')),
  );
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  placeInViewport(pop, r.left, r.top - pop.offsetHeight - 6);
  setTimeout(() => window.addEventListener('pointerdown', outside, true), 0);
}

// ------------------------------------------------------------------ HUD compacta
/** Barras e números que a HUD do sistema mostra (portrait.bars, bars, resource, stat), sem repetir caminho. */
function hudSpec(actor, system) {
  const td = getActorTypeDef(actor, system);
  const bars = [], stats = [], seen = new Set();
  const addBar = b => { if (b?.path && !seen.has(b.path)) { seen.add(b.path); bars.push(b); } };
  const tokenBars = system?.tokenBars || td.tokenBars || [];
  const walk = n => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'portrait' && n.bars) (Array.isArray(n.bars) ? n.bars : tokenBars).forEach(addBar);
    if (n.type === 'bars') (Array.isArray(n.bars) ? n.bars : tokenBars).forEach(addBar);
    if (n.type === 'resource') addBar(n);
    if (n.type === 'stat' && n.path && stats.length < 4) stats.push(n);
    for (const k of ['children', 'tabs', 'items', 'columns']) if (n[k]) walk(n[k]);
  };
  walk(td.hud || []);
  if (!bars.length) tokenBars.forEach(addBar);
  return { bars: bars.slice(0, 4), stats };
}

function resInfo(data, path) {
  const r = getPath(data, path);
  if (r && typeof r === 'object') return { value: Number(r.value ?? r.atual ?? r.current) || 0, max: Number(r.max ?? r.maximo) || 0, obj: true };
  return { value: Number(r) || 0, max: 0, obj: false };
}

function renderSlim(app, box, ctx, S) {
  const st = app.store;
  const parts = S().parts;
  const show = k => parts[k] !== false;
  let actor = ctx.actor, system = ctx.system;
  const root = h('div.chud');
  box.append(root);
  const offs = [];
  applyPalette(root, undefined, { glass: true }); // V8 (1.1b)
  offs.push(onPaletteChange(() => applyPalette(root, undefined, { glass: true })));

  const draw = () => {
    clear(root);
    const data = computeDerived(actor, system);
    const spec = hudSpec(actor, system);
    const tok = ctx.tokenId ? st.entity(ctx.tokenId) : Object.values(st.scene?.entities || {}).find(e => e.kind === 'token' && e.actorId === actor.id);
    const ring = DISP[tok?.disposition] || 'var(--accent)';
    const c = st.state?.combat;
    const cur = c?.active ? c.combatants?.[c.turn] : null;
    root.classList.toggle('myturn', !!cur && ((tok && cur.tokenId === tok.id) || cur.actorId === actor.id));
    // retrato
    if (show('portrait')) {
      const img = actor.img || (tok?.media?.type === 'image' ? tok.media.url : null);
      const pic = h('div.chud-pic', { title: 'Abrir ficha', onclick: () => app.openSheet(actor.id) },
        img ? h('img', { src: img, alt: '' }) : h('span', (actor.name || '?').trim()[0]?.toUpperCase() || '?'));
      pic.style.setProperty('--ring', ring); // variável CSS: Object.assign(style) não define '--x'
      root.append(pic);
    }
    const main = h('div.chud-main');
    // nome + números rápidos
    const top = h('div.chud-top', h('span.chud-name', { title: actor.name }, tok?.name || actor.name || ''));
    if (show('stats')) for (const n of spec.stats) {
      const r = resInfo(data, n.path);
      const v = r.value;
      const txt = (n.signed && v >= 0 ? '+' : '') + v + (n.suffix || '');
      const chip = h('span.chud-chip' + (n.roll ? '.roll' : ''), { title: n.roll ? `Rolar ${n.rollFlavor || n.label}` : n.label }, h('small', n.label), txt);
      if (n.roll) chip.addEventListener('click', () => ctx.roll?.(n.roll, { flavor: n.rollFlavor || n.label, vars: { value: v } }));
      top.append(chip);
    }
    main.append(top);
    // barras
    if (show('bars') && spec.bars.length) {
      const list = h('div.chud-bars');
      for (const b of spec.bars) {
        const r = resInfo(data, b.path);
        const pct = r.max > 0 ? Math.max(0, Math.min(1, r.value / r.max)) : (r.value > 0 ? 1 : 0);
        const val = h('span.chud-val', r.max ? `${r.value}/${r.max}` : String(r.value));
        const bar = h('div.chud-bar' + (r.max > 0 && pct <= 0.25 ? '.low' : ''), { title: ctx.editable ? `${b.label || b.path}: clique para editar · roda do mouse ±1` : (b.label || b.path) },
          h('div.chud-fill', { style: { width: (pct * 100).toFixed(1) + '%' } }), h('span.chud-lbl', b.label || b.path), val);
        bar.style.setProperty('--c', barVar(b.path, b.label, b.color || '#c0392b')); // V8 (1.1b)
        if (ctx.editable && r.obj) {
          const setV = v => ctx.onChange({ [`data.${b.path}.value`]: v });
          bar.addEventListener('click', () => {
            if (bar.querySelector('input')) return;
            const inp = h('input.chud-edit', { type: 'number', value: r.value });
            val.replaceWith(inp); inp.focus(); inp.select();
            const done = ok => { if (ok && inp.value !== '') setV(Number(inp.value)); else inp.replaceWith(val); };
            inp.addEventListener('keydown', e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); e.stopPropagation(); });
            inp.addEventListener('blur', () => done(true));
          });
          bar.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); setV(resInfo(computeDerived(actor, system), b.path).value + (e.deltaY < 0 ? 1 : -1)); }, { passive: false });
        }
        list.append(bar);
      }
      main.append(list);
    }
    // condições
    if (show('conditions')) {
      const conds = system?.conditions || [];
      const fx = (actor.effects || []).filter(f => !(f.expiresAt && f.expiresAt < Date.now()));
      if (fx.length) main.append(h('div.chud-cond', fx.slice(0, 10).map(f => h('span', { title: `${f.label || f.conditionId}${f.rounds != null ? ` (${f.rounds} rod.)` : ''}` }, f.icon || conds.find(x => x.id === f.conditionId)?.icon || '❗', f.rounds != null ? h('sub', f.rounds) : null))));
    }
    // V8 (1.1c): condições só do mestre
    if (ctx.editable && st.isGM) main.append(h('button.chud-cond-btn', { title: 'Condições…', onclick: () => app.conditionsDialog(ctx.tokenId || actor.id) }, '✚'));
    root.append(main);
  };
  draw();
  offs.push(st.on('combat', () => draw()));
  // token da ficha criado/alterado (disposição, nome, retrato): redesenha sem pressa
  let t = null;
  const soon = e => { if (e?.kind === 'token' && e.actorId === actor.id) { clearTimeout(t); t = setTimeout(draw, 150); } };
  offs.push(app.scenes.on('entity.added', soon), app.scenes.on('entity.changed', soon), () => clearTimeout(t));
  return {
    get element() { return root; },
    update(a, sys) { if (a) actor = a; if (sys) system = sys; draw(); },
    destroy() { offs.forEach(o => o?.()); root.remove(); closePop(); },
  };
}

function injectStyle() {
  if (document.getElementById('chud-style')) return;
  const s = document.createElement('style');
  s.id = 'chud-style';
  s.textContent = `
.hud-box { opacity: var(--chud-op, 1); transition: opacity .2s; }
.hud-box:hover, .hud-box:focus-within { opacity: 1; }
.hud-box.chud-slim-mode { width: auto; max-width: min(440px, calc(100% - var(--side-w) - 150px)); }
.chud-ctl { position: absolute; top: -13px; right: 8px; display: flex; gap: 3px; opacity: 0; transition: opacity .15s; z-index: 2; }
.hud-box:hover .chud-ctl { opacity: 1; }
.chud-btn { padding: 0 6px; height: 22px; min-width: 24px; font-size: 12px; line-height: 20px; border-radius: 7px; background: rgba(20, 22, 28, .95); border: 1px solid var(--border); }
.chud-grip { cursor: grab; }
.chud-grip:active { cursor: grabbing; }
.chud { display: flex; gap: 10px; align-items: center; padding: 8px 12px 8px 8px; min-width: 260px; border-radius: 16px;
  background: linear-gradient(135deg, rgba(22, 24, 32, .86), rgba(12, 13, 18, .78)); border: 1px solid rgba(255, 255, 255, .09);
  -webkit-backdrop-filter: blur(10px) saturate(1.2); backdrop-filter: blur(10px) saturate(1.2); box-shadow: 0 8px 28px rgba(0, 0, 0, .45); font-size: 12px; }
.chud.myturn { border-color: rgba(245, 165, 36, .8); box-shadow: 0 0 0 1px rgba(245, 165, 36, .45), 0 0 22px rgba(245, 165, 36, .35), 0 8px 28px rgba(0, 0, 0, .45); }
.chud-pic { flex: none; width: 52px; height: 52px; border-radius: 50%; overflow: hidden; cursor: pointer; display: flex; align-items: center; justify-content: center;
  background: var(--panel-3); box-shadow: 0 0 0 2px var(--ring), 0 0 12px color-mix(in srgb, var(--ring) 45%, transparent); font: 800 22px Inter, system-ui, sans-serif; }
.chud-pic img { width: 100%; height: 100%; object-fit: cover; }
.chud-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; position: relative; }
.chud-top { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.chud-name { font-weight: 700; font-size: 13px; letter-spacing: .02em; margin-right: auto; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chud-chip { display: inline-flex; gap: 4px; align-items: baseline; padding: 1px 7px; border-radius: 999px; background: rgba(255, 255, 255, .07); font-weight: 700; font-size: 12px; }
.chud-chip small { font-weight: 500; color: var(--text-dim); font-size: 10px; }
.chud-chip.roll { cursor: pointer; }
.chud-chip.roll:hover { background: rgba(124, 92, 255, .35); }
.chud-bars { display: flex; flex-direction: column; gap: 3px; }
.chud-bar { position: relative; height: 15px; border-radius: 8px; background: rgba(255, 255, 255, .07); overflow: hidden; cursor: default; }
.chud-bar .chud-fill { position: absolute; inset: 0 auto 0 0; border-radius: 8px; background: linear-gradient(90deg, color-mix(in srgb, var(--c) 70%, #000), var(--c)); box-shadow: 0 0 10px color-mix(in srgb, var(--c) 40%, transparent); transition: width .35s ease; }
.chud-bar.low .chud-fill { animation: chud-low 1s ease-in-out infinite alternate; }
@keyframes chud-low { to { filter: brightness(1.5); } }
.chud-lbl, .chud-val { position: relative; font-size: 10.5px; font-weight: 700; line-height: 15px; text-shadow: 0 1px 2px rgba(0, 0, 0, .9); padding: 0 7px; }
.chud-val { position: absolute; right: 0; top: 0; }
.chud-edit { position: absolute; right: 2px; top: 1px; width: 56px; height: 13px; font-size: 10px; padding: 0 4px; border-radius: 6px; border: 0; background: #000; color: #fff; }
.chud-cond { display: flex; flex-wrap: wrap; gap: 3px; font-size: 14px; }
.chud-cond sub { font-size: 9px; color: var(--text-dim); }
.chud-cond-btn { position: absolute; right: -4px; bottom: -4px; padding: 0 5px; height: 18px; font-size: 11px; line-height: 16px; border-radius: 6px; background: transparent; border-color: transparent; opacity: .5; }
.chud-cond-btn:hover { opacity: 1; }
.chud-pop { position: fixed; z-index: 9999; width: 260px; padding: 10px 12px; background: var(--panel-solid); border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--shadow); font-size: 12px; }
.chud-pop-title { font-weight: 700; margin-bottom: 4px; }
.hud-box.chud-hide-title .sh-text-title, .hud-box.chud-hide-title .sh-text-label { display: none; }
.hud-box.chud-hide-portrait .sh-portrait { display: none; }
.hud-box.chud-hide-attrs .sh-radar, .hud-box.chud-hide-attrs .sh-attrboxes, .hud-box.chud-hide-attrs .sh-stat { display: none; }
.hud-box.chud-hide-skills .sh-skills { display: none; }
.hud-box.chud-hide-cards .sh-cards, .hud-box.chud-hide-cards .sh-items { display: none; }
.hud-box.chud-hide-conditions .sh-conditions { display: none; }
`;
  document.head.append(s);
}
