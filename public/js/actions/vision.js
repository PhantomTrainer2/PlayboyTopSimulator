// Visão do token pelo menu do mestre (V5, pedido 26): sliders com efeito em tempo real enquanto arrasta.
// O valor muda na hora no espelho local (a névoa recalcula pela chave de visão das fontes) e vai ao servidor
// no máximo ~8×/s (o último valor sempre chega). Opcional: "ver pelos olhos" põe a névoa do mestre em
// "visão do selecionado" com esses tokens enquanto a janela está aberta e devolve o modo anterior ao fechar.
import { h, openWindow, closeWindow, isWindowOpen } from '../ui/dom.js';
import { setPath } from '../core/util.js';

const MODES = [['normal', 'Comum'], ['darkvision', 'Visão no escuro'], ['thermal', 'Térmica'], ['supernatural', 'Detecção sobrenatural']];
const SLIDERS = [
  ['range', 'Alcance', 0.5, 120, 0.5, 40],
  ['darkRange', 'Visão no escuro', 0, 60, 0.5, 0],
  ['thermalRange', 'Alcance térmico', 0, 60, 0.5, 0],
  ['detectRange', 'Detecção', 0, 60, 0.5, 0],
];

/** Rótulo curto da visão de um token (para o item do menu). */
export function visionLabel(e) {
  const v = e?.vision || {};
  if (v.enabled === false) return 'sem visão';
  const m = MODES.find(x => x[0] === (v.mode || 'normal'))?.[1] || 'Comum';
  return `${Math.round((v.range ?? 40) * 10) / 10} m · ${m.toLowerCase()}`;
}

export function visionDialog(app, ids) {
  const st = app.store;
  const toks = [].concat(ids).map(id => st.entity(id)).filter(e => e?.kind === 'token');
  if (!toks.length || !st.isGM) return;
  const t0 = toks[0];
  const wid = 'vision-' + t0.id;
  if (isWindowOpen(wid)) closeWindow(wid);
  const V = app.vision;
  const prev = V ? { mode: V.mode, sel: V.selectedIds } : null;
  let preview = false;
  const setPreview = on => {
    if (!V) return;
    preview = on;
    if (on) { V.mode = 'selected'; V.selectedIds = toks.map(e => e.id); }
    else if (prev) { V.mode = prev.mode; V.selectedIds = app.interaction.selectedEntities().filter(e => e.kind === 'token').map(e => e.id); }
    V.dirty = true;
    try { V._loadExplored?.(); } catch { }
    const sel = document.querySelector('.fow-mode');
    if (sel) sel.value = V.mode;
  };
  // envio ao servidor: fora do desfazer, limitado durante o arrasto
  const pending = {};
  let last = 0, timer = null;
  const send = () => {
    clearTimeout(timer); timer = null; last = performance.now();
    const ch = { ...pending };
    for (const k of Object.keys(pending)) delete pending[k];
    if (!Object.keys(ch).length) return;
    app.socket.request('entity.update', { sceneId: st.viewSceneId, updates: toks.map(e => ({ id: e.id, changes: { ...ch } })) }).catch(err => app.toast(err.message, 'error'));
  };
  const queue = () => { if (performance.now() - last > 120) send(); else if (!timer) timer = setTimeout(send, 130); };
  const apply = (key, value) => {
    for (const e of toks) { const live = st.entity(e.id); if (live) { live.vision ||= {}; setPath(live, 'vision.' + key, value); } }
    pending['vision.' + key] = value;
    if (V) V.dirty = true;
    queue();
  };
  const v0 = t0.vision || {};
  const fmt = n => `${Math.round(n * 10) / 10} m`;
  const row = (label, input, out) => h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '6px 0' } }, h('span', { style: { flex: '0 0 130px' } }, label), input, out || null);
  const rows = SLIDERS.map(([k, label, min, max, step, def]) => {
    const val = v0[k] ?? def;
    const out = h('span.hint', { style: { minWidth: '56px', textAlign: 'right' } }, fmt(val));
    const input = h('input', { type: 'range', min, max, step, value: val, style: { flex: 1 }, oninput: ev => { const n = +ev.target.value; out.textContent = fmt(n); apply(k, n); } });
    return row(label, input, out);
  });
  const en = h('input', { type: 'checkbox', checked: v0.enabled !== false, onchange: ev => apply('enabled', ev.target.checked) });
  const mode = h('select', { onchange: ev => apply('mode', ev.target.value) }, MODES.map(([v, l]) => h('option', { value: v, selected: (v0.mode || 'normal') === v }, l)));
  const pv = h('input', { type: 'checkbox', checked: !!V, disabled: !V, onchange: ev => setPreview(ev.target.checked) });
  openWindow(wid, {
    title: `👁️ Visão — ${toks.length > 1 ? toks.length + ' tokens' : t0.name || 'token'}`, width: 440,
    onClose: () => { clearTimeout(timer); send(); if (preview) setPreview(false); },
    content: h('div',
      h('div.hint', 'Arraste: a névoa de guerra muda na hora. Com "ver pelos olhos", você enxerga como esse(s) token(s) enquanto ajusta.'),
      row('Possui visão', en), row('Modo', mode), ...rows,
      h('label.check-row', { style: { marginTop: '6px' } }, pv, ' 👁 Ver pelos olhos do token enquanto ajusto'),
      h('div', { style: { display: 'flex', justifyContent: 'flex-end', marginTop: '10px' } }, h('button', { onclick: () => closeWindow(wid) }, 'Fechar'))),
  });
  if (V) setPreview(true);
}
