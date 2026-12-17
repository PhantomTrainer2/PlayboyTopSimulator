// V5, pedido 9 — menus e HUDs móveis e escaláveis, para o mestre e os jogadores.
//  • Janelas (fichas, inventário, diário, celular, rádio, inspetor, janelas de módulos…): já se arrastam pelo título
//    (ui/dom.js); aqui a posição de cada uma fica salva por id (e pela "família": sheet-*, insp-*…).
//  • HUDs e barras fixas (HUD de combate, iniciativa, macros, classes, armas, rádio/celular, veículo, pesca…):
//    "🧩 Organizar a tela" mostra um quadro sobre cada uma; arrastar o quadro desloca a HUD (propriedade CSS
//    `translate`, que não briga com o `transform` de cada uma). A HUD de combate também tem a alça ✥ própria.
//  • Escalas (⚙️ Ajustes → Interface): janelas/menus (`scale`), texto dos painéis (`zoom` no conteúdo, que reflui)
//    e HUDs. Valores padrão = nenhuma regra CSS (nada muda para quem não mexe).
// Tudo em app.settings.ui = { scale, text, hud, win: { id: [x,y] }, off: { parte: [dx,dy] } } (salvo no navegador).
import { h, clear, setWindowMemory, resetWindowPositions, centerWindows } from './dom.js';

/** Partes da tela que podem ser movidas no modo "Organizar a tela". origin = ponto fixo ao mudar a escala. */
export const LAYOUT_PARTS = [
  { id: 'hud', sel: '.hud-box', label: 'HUD de combate', origin: '0 100%', scaleVar: 'calc(var(--hud-scale, 1) * var(--chud-scale, 1))' },
  { id: 'toolbar', sel: '.toolbar', label: 'Barra de ferramentas', origin: '0 0', scaleVar: 'var(--ui-scale, 1)' },
  { id: 'timeline', sel: '.timeline', label: 'Ordem de iniciativa', origin: '50% 0' },
  { id: 'hotbar', sel: '.hotbar', label: 'Macros (barra rápida)', origin: '50% 100%' },
  { id: 'classes', sel: '.cls-bar', label: 'Habilidades de classe', origin: '100% 50%' },
  { id: 'arms', sel: '.act-bar', label: 'Barra de armas', origin: '50% 100%' },
  { id: 'comms', sel: '.comms-dock', label: 'Rádio e celular', origin: '100% 100%' },
  { id: 'vehicle', sel: '.veh-hud', label: 'Painel do veículo', origin: '50% 100%' },
  { id: 'fishing', sel: '.wfish-hud', label: 'Pesca', origin: '50% 100%' },
  { id: 'flip', sel: '.rules-flip-btn', label: 'Virar a mesa', origin: '50% 50%' },
  { id: 'hudtoggle', sel: '.hud-toggle', label: 'Botão 🧾', origin: '100% 100%' },
  { id: 'toasts', sel: '.toasts', label: 'Avisos', origin: '50% 100%', scaleVar: 'var(--text-scale, 1)' },
];

const DEF = { scale: 1, text: 1, hud: 1 };
const MAX_WIN = 160;
const family = id => String(id).replace(/[-:][A-Za-z0-9_]{5,}$/, '');

export function installLayout(app) {
  const S = () => {
    const u = app.settings.ui ||= {};
    u.win ||= {}; u.off ||= {};
    for (const k of Object.keys(DEF)) if (!(u[k] > 0)) u[k] = DEF[k];
    return u;
  };
  const save = () => app.saveSettings();
  const dyn = document.createElement('style');
  dyn.id = 'ui-layout-dyn';
  document.head.append(dyn);
  injectStyle();

  // ------------------------------------------------------------ CSS conforme as escolhas
  function apply() {
    const u = S();
    const root = document.documentElement.style;
    root.setProperty('--ui-scale', u.scale);
    root.setProperty('--text-scale', u.text);
    root.setProperty('--hud-scale', u.hud);
    const css = [];
    if (u.scale !== 1) css.push(`.window, .ctx-menu { scale: ${u.scale}; transform-origin: 0 0; }`,
      `.window { max-width: calc((100vw - 20px) / ${u.scale}); max-height: calc((100vh - 20px) / ${u.scale}); }`,
      `.modal { scale: ${u.scale}; }`);
    if (u.text !== 1) css.push(`.sidebar .tabs-body, .win-body, .modal-body { zoom: ${u.text}; }`);
    for (const p of LAYOUT_PARTS) {
      const o = u.off[p.id];
      const sv = p.scaleVar || 'var(--hud-scale, 1)';
      const scaled = p.id === 'hud' || (p.id === 'toolbar' ? u.scale !== 1 : p.id === 'toasts' ? u.text !== 1 : u.hud !== 1);
      const rules = [];
      if (o && (o[0] || o[1])) rules.push(`translate: ${Math.round(o[0])}px ${Math.round(o[1])}px;`);
      if (scaled) rules.push(`scale: ${sv}; transform-origin: ${p.origin};`);
      if (rules.length) css.push(`${p.sel} { ${rules.join(' ')} }`);
    }
    dyn.textContent = css.join('\n');
  }

  // ------------------------------------------------------------ memória das janelas
  setWindowMemory({
    get: id => { const u = S(); return u.win[id] || u.win['~' + family(id)] || null; },
    set: (id, pos) => {
      const u = S();
      for (const k of [id, '~' + family(id)]) { delete u.win[k]; u.win[k] = pos.map(Math.round); }
      const keys = Object.keys(u.win);
      for (let i = 0; i < keys.length - MAX_WIN; i++) delete u.win[keys[i]];
      save();
    },
  });

  // ------------------------------------------------------------ arrastar uma parte (modo organizar ou alça ✥)
  function dragPart(id, ev, onMove = null) {
    const u = S();
    const start = (u.off[id] || [0, 0]).slice();
    const sx = ev.clientX, sy = ev.clientY;
    const tgt = ev.currentTarget || ev.target;
    try { tgt.setPointerCapture?.(ev.pointerId); } catch { }
    ev.preventDefault?.();
    const move = e => {
      const x = Math.max(4, Math.min(innerWidth - 4, e.clientX)), y = Math.max(4, Math.min(innerHeight - 4, e.clientY));
      u.off[id] = [start[0] + x - sx, start[1] + y - sy];
      apply();
      onMove?.();
    };
    const up = () => { tgt.removeEventListener('pointermove', move); tgt.removeEventListener('pointerup', up); tgt.removeEventListener('pointercancel', up); save(); };
    tgt.addEventListener('pointermove', move);
    tgt.addEventListener('pointerup', up);
    tgt.addEventListener('pointercancel', up);
  }

  // ------------------------------------------------------------ modo "Organizar a tela"
  let edit = null;
  function startEdit() {
    if (edit) return;
    const root = h('div.ul-edit');
    const boxes = h('div.ul-boxes');
    const bar = h('div.ul-bar',
      h('b', '🧩 Organizar a tela'),
      h('span', 'Arraste os quadros para mover as HUDs. Janelas: arraste pelo título.'),
      h('button.mini', { title: 'Volta todas as HUDs e janelas para o lugar padrão', onclick: () => { resetPositions(); place(); } }, '↺ Lugar padrão'),
      h('button.mini', { title: 'Traz a ficha para o centro da tela', onclick: () => centerSheet() }, '⌖ Centralizar Ficha'),
      h('button.mini.primary', { onclick: () => stopEdit() }, '✓ Concluir'));
    root.append(boxes, bar);
    document.body.append(root);
    const place = () => {
      clear(boxes);
      for (const p of LAYOUT_PARTS) {
        const el = document.querySelector(p.sel);
        if (!el || !el.getClientRects().length) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) continue;
        const b = h('div.ul-box', { title: p.label, style: { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' } }, h('span.ul-label', p.label));
        b.addEventListener('pointerdown', ev => { if (ev.button !== 0) return; dragPart(p.id, ev, () => { const q = el.getBoundingClientRect(); Object.assign(b.style, { left: q.left + 'px', top: q.top + 'px' }); }); });
        b.addEventListener('dblclick', () => { delete S().off[p.id]; apply(); save(); setTimeout(place, 30); });
        boxes.append(b);
      }
    };
    place();
    const timer = setInterval(() => { if (!boxes.querySelector('.ul-box:active')) place(); }, 1200);
    const key = ev => { if (ev.key === 'Escape') stopEdit(); };
    window.addEventListener('keydown', key);
    edit = { root, timer, key };
    app.toast('🧩 Arraste os quadros. Duplo clique num quadro volta aquela HUD ao lugar. Esc conclui.', 'info', 5000);
  }
  function stopEdit() {
    if (!edit) return;
    clearInterval(edit.timer);
    window.removeEventListener('keydown', edit.key);
    edit.root.remove();
    edit = null;
    save();
  }

  function resetPositions() {
    const u = S();
    u.off = {}; u.win = {};
    resetWindowPositions();
    apply(); save();
  }
  // V9 (1.5a): HUD movida (offset salvo) nunca fica fora da tela depois de redimensionar o navegador / mudar a escala
  function clampParts() {
    const u = S();
    const vw = innerWidth, vh = innerHeight;
    let changed = false;
    for (const p of LAYOUT_PARTS) {
      const o = u.off[p.id];
      if (!o || !(o[0] || o[1])) continue;
      const el = document.querySelector(p.sel);
      if (!el || !el.getClientRects().length) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const mw = Math.min(r.width, 64), mh = Math.min(r.height, 48);
      let dx = 0, dy = 0;
      if (r.right < mw) dx = mw - r.right; else if (r.left > vw - mw) dx = vw - mw - r.left;
      if (r.bottom < mh) dy = mh - r.bottom; else if (r.top > vh - mh) dy = vh - mh - r.top;
      if (dx || dy) { u.off[p.id] = [o[0] + dx, o[1] + dy]; changed = true; }
    }
    if (changed) { apply(); save(); }
  }
  let clampQueued = false;
  const queueClamp = () => { if (clampQueued) return; clampQueued = true; requestAnimationFrame(() => { clampQueued = false; clampParts(); }); };
  /** V9 (1.5a): "Centralizar Ficha" — centraliza as fichas abertas (e a lembrada); sem ficha aberta, abre a do personagem que você controla. */
  function centerSheet() {
    let n = centerWindows('sheet-');
    if (!n) {
      const st = app.store;
      const tok = app.cameras?.followTarget?.e?.actorId ? app.cameras.followTarget.e : st.myTokens?.().find(t => t.actorId);
      const actorId = tok?.actorId || Object.values(st.state?.actors || {}).find(a => !a.stub && st.ownsActor?.(a))?.id;
      if (!actorId) { app.toast('Nenhuma ficha para centralizar.', 'info'); return 0; }
      app.openSheet(actorId);
      n = centerWindows('sheet-');
    }
    if (n) app.toast('📄 Ficha centralizada na tela.', 'ok', 2000);
    return n;
  }
  function resetSizes() { Object.assign(S(), DEF); apply(); save(); }
  function setScale(key, v) { S()[key] = Math.max(0.5, Math.min(2, +v || 1)); apply(); save(); }

  apply();
  const api = app.layout = { apply, startEdit, stopEdit, resetPositions, resetSizes, setScale, dragPart, centerSheet, centerWindows: p => centerWindows(p), get settings() { return S(); }, parts: LAYOUT_PARTS };
  window.addEventListener('resize', () => { apply(); queueClamp(); });
  setTimeout(queueClamp, 1500); // HUD salva em outra tela/resolução

  // ------------------------------------------------------------ ⚙️ Ajustes → Interface
  app.settingsSections.push({
    title: '🖥️ Interface: posição e tamanho dos menus',
    render(el) {
      const u = S();
      const slider = (key, label, min, max, hint) => {
        const out = h('span.range-val', Math.round(u[key] * 100) + '%');
        return h('label.form-row', { title: hint }, h('span.form-label', label), h('div.range-wrap',
          h('input', { type: 'range', min, max, step: 0.05, value: u[key], oninput: e => { out.textContent = Math.round(e.target.value * 100) + '%'; setScale(key, e.target.value); } }), out));
      };
      el.append(
        slider('scale', 'Janelas e menus', 0.7, 1.6, 'Fichas, inventário, diário, celular, inspetor, menus de contexto e diálogos'),
        slider('text', 'Texto dos painéis', 0.8, 1.6, 'Letras do painel da direita (chat, abas) e do conteúdo das janelas'),
        slider('hud', 'HUDs', 0.6, 1.6, 'HUD de combate, iniciativa, macros, habilidades, armas, veículo…'),
        h('div.panel-toolbar',
          h('button', { onclick: () => api.startEdit() }, '🧩 Organizar a tela'),
          h('button', { title: 'Volta HUDs e janelas para o lugar de sempre', onclick: () => { resetPositions(); app.toast('↺ Menus e HUDs de volta ao lugar padrão.', 'ok'); } }, '↺ Lugar padrão'),
          h('button', { title: 'Traz a ficha para o centro da tela (use se ela ficou fora da tela)', onclick: () => centerSheet() }, '⌖ Centralizar Ficha'),
          h('button', { onclick: () => { resetSizes(); for (const [i, k] of ['scale', 'text', 'hud'].entries()) { const r = el.querySelectorAll('input[type=range]')[i]; if (r) { r.value = 1; r.nextSibling.textContent = '100%'; } } } }, '↺ Tamanhos padrão')),
        h('div.hint', 'Janelas se movem arrastando o título e a posição fica salva neste navegador. "Organizar a tela" move as HUDs (duplo clique num quadro volta só aquela).'),
      );
    },
  });
  app.keys?.register?.('ui.layout', { label: 'Organizar a tela (mover HUDs)', keys: [], group: 'Interface' });
  app.keys?.on?.('ui.layout', () => { edit ? stopEdit() : startEdit(); return true; });
  // V9 (1.5a): acesso sempre visível — botão na barra de cima (funciona com a ficha perdida fora da tela)
  let topBtn = null;
  const mountTop = () => {
    if (topBtn?.isConnected) return true;
    const bar = app.topbar;
    if (!bar || !bar.children.length) return false;
    topBtn = h('button.top-btn.center-sheet-btn', { title: 'Centralizar Ficha — traz a ficha para o centro da tela (se não houver ficha aberta, abre a do seu personagem)', onclick: () => centerSheet() }, '📄⌖');
    const anchor = [...bar.children].find(b => /Esconder interface/.test(b.title || ''));
    if (anchor) bar.insertBefore(topBtn, anchor); else bar.append(topBtn);
    return true;
  };
  { let n = 0; const t = setInterval(() => { if (mountTop() || ++n > 100) clearInterval(t); }, 100); }
  app.store?.on?.('load', () => { if (!topBtn?.isConnected) { let n = 0; const t = setInterval(() => { if (mountTop() || ++n > 100) clearInterval(t); }, 100); } });
  app.keys?.register?.('ui.centerSheet', { label: 'Centralizar Ficha', keys: [], group: 'Interface' }); // V9 (1.5a): sem tecla padrão (escolha em Ajustes → Atalhos)
  app.keys?.on?.('ui.centerSheet', () => { centerSheet(); return true; });
  return api;
}

function injectStyle() {
  if (document.getElementById('ui-layout-style')) return;
  const s = document.createElement('style');
  s.id = 'ui-layout-style';
  s.textContent = `
.ul-edit { position: fixed; inset: 0; z-index: 20000; pointer-events: none; }
.ul-boxes { position: absolute; inset: 0; }
.ul-box { position: fixed; pointer-events: auto; cursor: move; border: 2px dashed #ffd23f; border-radius: 10px; background: rgba(255, 210, 63, .12); box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0); }
.ul-box:hover { background: rgba(255, 210, 63, .22); }
.ul-label { position: absolute; left: 4px; top: -22px; white-space: nowrap; font: 600 11px Inter, system-ui, sans-serif; color: #111; background: #ffd23f; padding: 2px 7px; border-radius: 6px; }
.ul-bar { position: fixed; top: 52px; left: 50%; transform: translateX(-50%); pointer-events: auto; display: flex; gap: 10px; align-items: center; padding: 8px 14px; background: rgba(14, 15, 20, .94); border: 1px solid #ffd23f; border-radius: 12px; box-shadow: var(--shadow); font-size: 13px; max-width: calc(100vw - 30px); flex-wrap: wrap; }
`;
  document.head.append(s);
}
