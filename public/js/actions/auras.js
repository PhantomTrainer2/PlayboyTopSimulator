// Auras de NPC (lógica do pedido 36): o mestre define uma aura (Amedrontador, Forte, Fedorento, Amigável…)
// com raio (padrão 18 m) e, se quiser, uma aura diferente para cada jogador. Os tokens dos jogadores dentro
// do raio reagem sozinhos: view.expressionOverride (o boneco do pacote A desenha a expressão) e, nos
// tokens comuns, um balão de emoji. Tudo é calculado em cada cliente a partir do estado sincronizado.
import * as THREE from 'three';
import { h, openWindow, closeWindow } from '../ui/dom.js';
import { B, playerOwners } from './util.js';
import { showBubble } from './poses.js';

export const AURAS = [
  { id: 'amedrontador', label: 'Amedrontador', icon: '😨', expression: 'scared', color: '#8a4dff' },
  { id: 'forte', label: 'Forte (respeito)', icon: '😮', expression: 'surprised', color: '#ffb020' },
  { id: 'fedorento', label: 'Fedorento', icon: '🤢', expression: 'disgusted', color: '#7bbf3a' },
  { id: 'amigavel', label: 'Amigável', icon: '😌', expression: 'serene', color: '#4fd1c5' },
  { id: 'sedutor', label: 'Sedutor', icon: '😍', expression: 'flirty', color: '#ff5fa2' },
  { id: 'triste', label: 'Triste', icon: '😢', expression: 'sad', color: '#5b8def' },
  { id: 'raivoso', label: 'Raivoso (irritante)', icon: '😠', expression: 'angry', color: '#e53e3e' },
  { id: 'alegre', label: 'Alegre / engraçado', icon: '😄', expression: 'happy', color: '#f6d743' },
  { id: 'doloroso', label: 'Tóxico / doloroso', icon: '😣', expression: 'pain', color: '#b0603a' },
  { id: 'sonolento', label: 'Sonolento / hipnótico', icon: '😪', expression: 'sleep', color: '#9f7aea' },
];
export const auraById = id => AURAS.find(a => a.id === id) || null;
export const DEFAULT_RADIUS = 18;

export function setAura(app, tokenId, aura) {
  if (!app.store.isGM) { app.toast('Só o mestre define auras.', 'error'); return Promise.resolve(); }
  const ok = aura && (aura.preset || Object.values(aura.perUser || {}).some(Boolean));
  const val = ok ? { preset: aura.preset || '', radius: Math.max(1, Math.min(200, Number(aura.radius) || DEFAULT_RADIUS)), perUser: aura.perUser || {} } : null;
  return app.store.updateEntity(tokenId, { aura: val }).catch(err => app.toast(err.message, 'error'));
}

export function auraDialog(app, tokenId) {
  const st = app.store;
  const e = st.entity(tokenId);
  if (!e || !st.isGM) return;
  const cur = e.aura || {};
  const o = { preset: cur.preset || '', radius: cur.radius ?? DEFAULT_RADIUS, perUser: { ...(cur.perUser || {}) } };
  const opt = (sel, list) => list.map(([v, l]) => h('option', { value: v, selected: v === sel }, l));
  const auraOpts = AURAS.map(a => [a.id, `${a.icon} ${a.label}`]);
  const players = Object.values(st.state.users || {}).filter(u => u.role === 'player');
  const wid = 'act-aura-' + tokenId;
  const row = (label, el) => h('div.form-row', { style: { display: 'flex', alignItems: 'center', gap: '8px', margin: '6px 0' } }, h('span.form-label', { style: { flex: '0 0 130px' } }, label), el);
  const preset = h('select', { onchange: ev => { o.preset = ev.target.value; } }, opt(o.preset, [['', '— nenhuma —'], ...auraOpts]));
  const radius = h('input', { type: 'number', min: 1, max: 200, step: 1, value: o.radius, style: { width: '80px' }, oninput: ev => { o.radius = Number(ev.target.value) || DEFAULT_RADIUS; } });
  const perRows = players.map(u => row(`👤 ${u.name}`, h('select', { onchange: ev => { if (ev.target.value) o.perUser[u.id] = ev.target.value; else delete o.perUser[u.id]; } },
    opt(o.perUser[u.id] || '', [['', '(igual para todos)'], ['none', '🚫 Nenhuma para este jogador'], ...auraOpts]))));
  const content = h('div',
    h('div', { style: { opacity: 0.8, fontSize: '12px', marginBottom: '6px' } }, 'Os tokens dos jogadores dentro do raio mudam de expressão sozinhos (boneco) ou mostram um balão de emoji. A aura pode ser diferente para cada jogador.'),
    row('Aura', preset),
    row('Raio (m)', radius),
    players.length ? h('div.form-section', { style: { marginTop: '10px', fontWeight: 600 } }, 'Por jogador') : null,
    ...perRows,
    h('div', { style: { display: 'flex', gap: '6px', justifyContent: 'flex-end', marginTop: '12px' } },
      h('button', { onclick: () => { setAura(app, tokenId, null); closeWindow(wid); } }, 'Remover aura'),
      h('button.primary', { onclick: () => { setAura(app, tokenId, o); closeWindow(wid); } }, '✨ Salvar')));
  openWindow(wid, { title: `✨ Aura — ${e.name || 'NPC'}`, width: 400, content });
}

export function installAuras(app) {
  let acc = 0;
  let ring = null;
  app.frameHooks.push(dt => {
    const st = app.store;
    if (!st.state) return;
    // anel do raio para o mestre (token com aura selecionado)
    if (st.isGM) {
      const sel = app.interaction.selected.size === 1 ? app.scenes.view([...app.interaction.selected][0]) : null;
      const a = sel?.e?.kind === 'token' ? sel.e.aura : null;
      if (a) {
        if (!ring) {
          ring = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false, toneMapped: false }));
          ring.userData.noPick = true; ring.renderOrder = 4;
          app.engine.scene.add(ring);
        }
        ring.visible = true;
        ring.position.set(sel.displayPos.x, sel.displayPos.y + 0.06, sel.displayPos.z);
        ring.scale.setScalar(a.radius ?? DEFAULT_RADIUS);
        ring.material.color.set(auraById(a.preset)?.color || '#ffffff');
      } else if (ring) ring.visible = false;
    }
    acc += dt;
    if (acc < 0.25) return;
    acc = 0;
    const views = app.scenes.tokens();
    const sources = views.filter(v => v.e.aura && v.root.visible && !app.scenes.isDead(v.e));
    const now = performance.now() / 1000;
    for (const T of views) {
      const P = T.act;
      if (!P) continue;
      let best = null;
      if (sources.length && !app.scenes.isDead(T.e)) {
        const owners = playerOwners(app, T.e);
        if (owners.length) {
          for (const A of sources) {
            if (A === T) continue;
            const au = A.e.aura;
            const r = au.radius ?? DEFAULT_RADIUS;
            const d = Math.hypot(A.displayPos.x - T.displayPos.x, A.displayPos.z - T.displayPos.z);
            if (d > r || Math.abs(A.displayPos.y - T.displayPos.y) > 8) continue;
            let pid = au.preset;
            for (const u of owners) { const ov = au.perUser?.[u]; if (ov) { pid = ov; break; } }
            const def = pid && pid !== 'none' ? auraById(pid) : null;
            if (!def) continue;
            const score = 1 - d / r;
            if (!best || score > best.score) best = { def, score, src: A.e.id };
          }
        }
      }
      const key = best ? best.def.id + ':' + best.src : '';
      if (key !== (P.auraKey || '')) {
        P.auraKey = key;
        P.auraExpr = best?.def.expression || null;
        if (best && !T.custom && T.root.visible) { showBubble(T, best.def.icon, 4); P.auraBubbleAt = now; }
      } else if (best && !T.custom && now - (P.auraBubbleAt || 0) > 25) { showBubble(T, best.def.icon, 3); P.auraBubbleAt = now; }
    }
  });
  void B;
}
