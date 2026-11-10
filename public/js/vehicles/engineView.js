// V7 (X2): visão do motor. Câmera orbital presa ao vão do motor (capô aberto), painel com as peças (nome, estado,
// barra), destaque da peça ao passar o mouse sobre a peça 3D ou sobre a linha do painel, e ajustes do mestre.
// Sair: Esc ou o botão ✕. API: app.vehicles.openEngine(vid), inspectEngine(vid), partAction(vid, partId, action).
import * as THREE from 'three';
import { PART_KINDS, partsOf, partsCfgOf, engineLabel, stateTone } from '../shared/vehicleParts.js';
import { anchorsOf } from './engine.js';

const ACTIONS = [
  ['inspect', '🔍', 'Inspecionar'], ['tighten', '🔩', 'Apertar'], ['clean', '🧽', 'Limpar'],
  ['refill', '🛢️', 'Completar nível'], ['repair', '🛠️', 'Reparar'], ['replace', '🔧', 'Trocar peça'],
];
const CFG = [['strength', 'Efeito das peças'], ['heat', 'Superaquecimento'], ['start', 'Falha de partida'], ['consume', 'Consumo']];
const TONE = { ok: '#3fae5a', warn: '#e0a526', bad: '#c8452f' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Instala a visão do motor no app (chamado por mods/vehicles.js). */
export function installEngineView(app, mgr) {
  let vid = null, saved = null, panel = null, hl = null, frame = null, onKey = null, onMove = null;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), _v = new THREE.Vector3();
  const st = () => app.store;
  const entityOf = id => st().entity(id);
  const rootOf = id => app.scenes.view(id)?.root || null;

  /** Centro do vão e posição da câmera (coordenadas do mundo, seguindo o carro). */
  const bayWorld = (root, bay, out, dz = 0, dy = 0) => root.localToWorld(_v.set(0, bay.yb + 0.12 + dy, bay.zc + dz));

  function highlight(kind) {
    if (!hl || !vid) return;
    const root = rootOf(vid), meta = mgr.metaOf(vid);
    const A = meta?.engineBay ? anchorsOf(meta.engineBay, meta.engineBay.engine) : null;
    const p = kind && A?.[kind];
    hl.visible = !!p;
    if (p) hl.position.set(p[0], p[1], p[2]);
    if (root && hl.parent !== root) root.add(hl);
    panel?.querySelectorAll('[data-kind]').forEach(r => r.classList.toggle('on', r.dataset.kind === kind));
  }

  /** Peça sob o cursor: a âncora mais perto do ponto atingido na malha do motor. */
  function pick(ev) {
    const rt = mgr.rt.get(vid), mesh = rt?.engMesh, root = rootOf(vid), cams = app.cameras, meta = mgr.metaOf(vid);
    if (!mesh || !root || !meta?.engineBay || !mesh.visible) return highlight(null);
    const r = cams.dom.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cams.camera);
    const hit = ray.intersectObject(mesh, false)[0];
    if (!hit) return highlight(null);
    const lp = root.worldToLocal(hit.point.clone());
    const A = anchorsOf(meta.engineBay, meta.engineBay.engine);
    let best = null, bd = Infinity;
    for (const k of Object.keys(A)) { const q = A[k], d = (q[0] - lp.x) ** 2 + (q[1] - lp.y) ** 2 + (q[2] - lp.z) ** 2; if (d < bd) { bd = d; best = k; } }
    highlight(best);
  }

  function rows(e) {
    const parts = partsOf(e) || [];
    const groups = {};
    for (const p of parts) (groups[PART_KINDS[p.kind]?.group || 'Outros'] ||= []).push(p);
    const gm = !!st().isGM;
    return Object.entries(groups).map(([g, list]) => `<div class="eng-grp"><div class="eng-gt">${esc(g)}</div>${list.map(p => {
      const s = Math.round(p.state ?? 100), tone = stateTone(s);
      const lv = typeof p.level === 'number' ? ` · nível ${Math.round(p.level)}%` : '';
      const btns = (gm ? ACTIONS : ACTIONS.slice(0, 1)).map(([a, ic, lb]) => `<button type="button" data-act="${a}" data-part="${esc(p.id)}" title="${lb}">${ic}</button>`).join('');
      return `<div class="eng-row" data-kind="${esc(p.kind)}" data-part="${esc(p.id)}"><div class="eng-top"><span>${esc(PART_KINDS[p.kind]?.label || p.kind)}${p.kind === 'tire' ? ' (' + esc(p.id.replace('tire-', '')) + ')' : ''}</span><b style="color:${TONE[tone]}">${s}%${lv}</b></div><div class="eng-bar"><i style="width:${s}%;background:${TONE[tone]}"></i></div><div class="eng-btns">${btns}</div></div>`;
    }).join('')}</div>`).join('');
  }

  function render() {
    const e = entityOf(vid); if (!e || !panel) return;
    const meta = mgr.metaOf(vid), gm = !!st().isGM, cfg = partsCfgOf(e);
    const cfgHtml = gm ? `<details class="eng-cfg"><summary>⚙️ Ajustes do mestre</summary>${CFG.map(([k, lb]) => `<label>${lb}: <input type="range" min="0" max="2" step="0.1" value="${cfg[k]}" data-cfg="${k}"> <span>${cfg[k].toFixed(1)}</span></label>`).join('')}</details>` : '';
    panel.innerHTML = `<div class="eng-head"><div><b>🔧 ${esc(e.name || 'Veículo')}</b><br><small>${esc(engineLabel(meta.engineBay.engine))}</small></div><button type="button" class="eng-x" data-close title="Sair (Esc)">✕</button></div>
      <div class="eng-hint">${gm ? 'Mestre: clique nas peças para trocar, apertar, limpar, completar ou reparar.' : 'Passe o mouse sobre o motor ou sobre as peças. Manutenção com minigame em breve.'}</div>
      <div class="eng-list">${rows(e)}</div>${cfgHtml}`;
  }

  async function act(partId, action) {
    try {
      const r = await app.socket.request('veh.part.action', { sceneId: st().viewSceneId, vehicleId: vid, partId, action });
      app.toast?.(`🔧 ${action === 'inspect' ? 'Estado: ' + Math.round(r?.state ?? 0) + '%' : 'Feito'}`, 'info');
      return r;
    } catch (err) { app.toast?.(String(err?.message || err), 'error'); return null; }
  }

  function bind() {
    panel.addEventListener('click', ev => {
      if (ev.target.closest('[data-close]')) return close();
      const b = ev.target.closest('[data-act]');
      if (b) { ev.stopPropagation(); act(b.dataset.part, b.dataset.act).then(() => setTimeout(render, 400)); }
    });
    panel.addEventListener('mouseover', ev => { const r = ev.target.closest('.eng-row'); if (r) highlight(r.dataset.kind); });
    panel.addEventListener('mouseleave', () => highlight(null));
    panel.addEventListener('input', ev => {
      const k = ev.target?.dataset?.cfg; if (!k) return;
      ev.target.nextElementSibling.textContent = Number(ev.target.value).toFixed(1);
      app.socket.request('veh.part.cfg', { sceneId: st().viewSceneId, id: vid, cfg: { [k]: Number(ev.target.value) } }).catch(err => app.toast?.(String(err?.message || err), 'error'));
    });
  }

  function open(id) {
    const e = entityOf(id), meta = mgr.metaOf(id), root = rootOf(id);
    if (!e || !meta?.engineBay || !root) { app.toast?.('Este veículo não tem motor visível.', 'error'); return false; }
    if (!e.vehicle?.hood) { app.toast?.('Abra o capô primeiro.', 'error'); return false; }
    if (vid) close();
    vid = id;
    const cams = app.cameras, c = cams.controls;
    saved = { mode: cams.mode, minD: c.minDistance, maxD: c.maxDistance, pan: c.enablePan };
    cams.setMode('orbit');
    c.minDistance = 0.9; c.maxDistance = 4.5; c.enablePan = false;
    const bay = meta.engineBay;
    const tgt = bayWorld(root, bay, null);
    // de cima e um pouco à frente: o capô aberto sobe para a frente e taparia um ângulo baixo
    const from = root.localToWorld(new THREE.Vector3(0, bay.yb + 1.45, bay.zc + 1.1));
    cams.flyTo(from, tgt, 0.9);
    panel = document.createElement('div');
    panel.className = 'eng-panel';
    panel.innerHTML = '';
    const css = document.getElementById('eng-css') || Object.assign(document.head.appendChild(document.createElement('style')), { id: 'eng-css' });
    css.textContent = `.eng-panel{position:fixed;top:72px;right:16px;width:300px;max-height:72vh;overflow:auto;z-index:50;background:rgba(18,19,24,.94);color:#e8e8ea;border:1px solid #3a3d48;border-radius:10px;padding:10px;font:13px/1.35 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.45)}
.eng-head{display:flex;justify-content:space-between;gap:8px;align-items:flex-start;margin-bottom:6px}.eng-x{background:none;border:0;color:#bbb;font-size:16px;cursor:pointer}
.eng-hint{font-size:11.5px;color:#9aa0ab;margin:4px 0 8px}.eng-gt{font-weight:600;margin:8px 0 3px;color:#c9b27a}
.eng-row{padding:5px 6px;border-radius:6px;margin-bottom:3px}.eng-row.on{background:#2b3142;outline:1px solid #ffd34d}
.eng-top{display:flex;justify-content:space-between;gap:6px}.eng-bar{height:5px;background:#2c2f38;border-radius:3px;overflow:hidden;margin:3px 0}.eng-bar i{display:block;height:100%}
.eng-btns button{background:#23262e;border:1px solid #3a3d48;border-radius:5px;color:#e8e8ea;padding:1px 6px;margin-right:3px;cursor:pointer}
.eng-cfg{margin-top:8px}.eng-cfg label{display:block;margin:4px 0;font-size:12px}.eng-cfg input{width:140px;vertical-align:middle}`;
    document.body.appendChild(panel);
    bind();
    render();
    // destaque 3D (esfera amarela sem profundidade, para ler através do capô) — aquece o material uma vez
    if (!hl) {
      hl = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffd34d', transparent: true, opacity: 0.6, depthTest: false }));
      hl.renderOrder = 10; hl.visible = false;
      app.scenes.warmObject?.(hl)?.catch?.(() => {});
    }
    root.add(hl); hl.visible = false;
    // câmera presa ao vão: o alvo acompanha o carro enquanto a visão estiver aberta
    frame = () => {
      if (!vid) return;
      const r = rootOf(vid); if (!r || cams.flight) return;
      c.target.copy(bayWorld(r, mgr.metaOf(vid).engineBay, null));
    };
    app.frameHooks.push(frame);
    onKey = ev => { if (ev.key === 'Escape' && vid) { ev.preventDefault(); close(); } };
    window.addEventListener('keydown', onKey, true);
    onMove = ev => pick(ev);
    cams.dom.addEventListener('pointermove', onMove);
    return true;
  }

  function close() {
    if (!vid) return;
    const cams = app.cameras, c = cams.controls;
    if (saved) { c.minDistance = saved.minD; c.maxDistance = saved.maxD; c.enablePan = saved.pan; cams.setMode(saved.mode === 'follow' || saved.mode === 'free' ? 'orbit' : saved.mode || 'orbit'); }
    const i = app.frameHooks.indexOf(frame); if (i >= 0) app.frameHooks.splice(i, 1);
    window.removeEventListener('keydown', onKey, true);
    cams.dom.removeEventListener('pointermove', onMove);
    hl?.removeFromParent?.();
    panel?.remove(); panel = null;
    vid = null; saved = null; frame = null;
  }

  /** Abre o motor pela interação 'inspect' (capô sobe no servidor) e entra na visão quando o capô estiver aberto. */
  async function inspect(id, tokenId = null) {
    try {
      const r = await st().interact(id, 'inspect', tokenId ? { tokenId } : {});
      if (r?.result === 'noengine') { app.toast?.('Este veículo não tem motor visível.', 'error'); return false; }
    } catch (err) { app.toast?.(String(err?.message || err), 'error'); return false; }
    for (let i = 0; i < 40 && !entityOf(id)?.vehicle?.hood; i++) await new Promise(r => setTimeout(r, 100));
    return open(id);
  }

  return {
    open, close, inspect,
    /** Ação numa peça (veh.part.action): 'inspect' qualquer um perto; as de manutenção, mestre (minigame no X3). */
    partAction: (id, partId, action) => app.socket.request('veh.part.action', { sceneId: st().viewSceneId, vehicleId: id, partId, action }),
    get current() { return vid; },
  };
}
