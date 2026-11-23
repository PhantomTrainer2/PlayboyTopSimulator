// V7 (X2, X3): visão do motor. Câmera orbital presa ao vão do motor (capô aberto), painel com as peças (nome, estado,
// barra), destaque da peça ao passar o mouse sobre a peça 3D ou sobre a linha do painel, e ajustes do mestre.
// X3: jogador faz manutenção com minigame (maintGames.js) ou perícia (🎲); diagnóstico (códigos, km, previsão);
// mecânico NPC perto do carro (conserto pago); mestre liga/desliga minigames e ajusta dificuldade e tempo.
// Sair: Esc (fora de minigame) ou o botão ✕. API: app.vehicles.openEngine(vid), inspectEngine(vid), partAction(...).
import * as THREE from 'three';
import { PART_KINDS, partsOf, partsCfgOf, engineLabel, stateTone, MAINT, MAINT_ACTION_IDS, maintApplies, diagnose, MECH_SERVICE } from '../shared/vehicleParts.js';
import { anchorsOf } from './engine.js';
import { runMinigame } from './maintGames.js';

const ACTIONS = [
  ['inspect', '🔍', 'Inspecionar'], ['tighten', '🔩', 'Apertar'], ['clean', '🧽', 'Limpar'],
  ['refill', '🛢️', 'Completar nível'], ['repair', '🛠️', 'Reparar'], ['replace', '🔧', 'Trocar peça'],
];
const CFG = [['strength', 'Efeito das peças'], ['heat', 'Superaquecimento'], ['start', 'Falha de partida'], ['consume', 'Consumo']];
const TONE = { ok: '#3fae5a', warn: '#e0a526', bad: '#c8452f' };
const SEV = { alta: '#c8452f', media: '#e0a526', baixa: '#9aa0ab' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dist = (a, b) => (Array.isArray(a) && Array.isArray(b) ? Math.hypot(a[0] - b[0], a[2] - b[2]) : Infinity);

/** Instala a visão do motor no app (chamado por mods/vehicles.js). */
export function installEngineView(app, mgr) {
  let vid = null, saved = null, panel = null, hl = null, frame = null, onKey = null, onMove = null, busy = false;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), _v = new THREE.Vector3(), _h = new THREE.Vector3();
  const st = () => app.store;
  const rootEngMesh = () => (vid ? mgr.rt.get(vid)?.engMesh || null : null);
  const entityOf = id => st().entity(id);
  const rootOf = id => app.scenes.view(id)?.root || null;
  const sceneEnts = () => Object.values(st().state?.scenes?.[st().viewSceneId]?.entities || {});

  /** Centro do vão e posição da câmera (coordenadas do mundo, seguindo o carro). */
  const bayWorld = (root, bay, out, dz = 0, dy = 0) => root.localToWorld(_v.set(0, bay.yb + 0.12 + dy, bay.zc + dz));

  function highlight(kind) {
    if (!hl || !vid) return;
    const root = rootOf(vid), meta = mgr.metaOf(vid);
    const A = meta?.engineBay ? anchorsOf(meta.engineBay, meta.engineBay.engine) : null;
    const p = kind && A?.[kind];
    hl.visible = !!p;
    // V8 (w2E2): a malha do motor pode girar (lancha: acompanha o leme); a âncora gira junto
    if (p) { const m = rootEngMesh(); _h.set(p[0], p[1], p[2]); if (m?.rotation.y) _h.applyEuler(m.rotation); if (m) _h.add(m.position); hl.position.copy(_h); }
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
    // coordenadas da geometria do motor (antes da rotação da malha: as âncoras ficam nesse referencial)
    const lp = mesh.worldToLocal(hit.point.clone());
    const A = anchorsOf(meta.engineBay, meta.engineBay.engine);
    let best = null, bd = Infinity;
    for (const k of Object.keys(A)) { const q = A[k], d = (q[0] - lp.x) ** 2 + (q[1] - lp.y) ** 2 + (q[2] - lp.z) ** 2; if (d < bd) { bd = d; best = k; } }
    highlight(best);
  }

  /** Token do jogador perto do veículo (≤ 2,5 m): quem faz a manutenção. */
  function myNearToken() {
    const v = entityOf(vid);
    return (st().myTokens(st().viewSceneId) || []).find(t => dist(t.position, v?.position) <= 2.5) || null;
  }

  /** Botões de manutenção do jogador para uma peça (minigame 🎮 e perícia 🎲). */
  function playerBtns(p) {
    return MAINT_ACTION_IDS.filter(a => maintApplies(a, p)).map(a => {
      const m = MAINT[a];
      return `<button type="button" data-maint="${a}" data-part="${esc(p.id)}" title="${esc(m.label)} (minigame)">${m.icon}</button><button type="button" data-roll="${a}" data-part="${esc(p.id)}" title="${esc(m.label)} pela perícia da ficha">🎲</button>`;
    }).join('');
  }

  function rows(e, gm) {
    const parts = partsOf(e) || [];
    const groups = {};
    for (const p of parts) (groups[PART_KINDS[p.kind]?.group || 'Outros'] ||= []).push(p);
    return Object.entries(groups).map(([g, list]) => `<div class="eng-grp"><div class="eng-gt">${esc(g)}</div>${list.map(p => {
      const s = Math.round(p.state ?? 100), tone = stateTone(s);
      const lv = typeof p.level === 'number' ? ` · nível ${Math.round(p.level)}%` : '';
      const btns = gm ? ACTIONS.map(([a, ic, lb]) => `<button type="button" data-act="${a}" data-part="${esc(p.id)}" title="${lb}">${ic}</button>`).join('') : `<button type="button" data-act="inspect" data-part="${esc(p.id)}" title="Inspecionar">🔍</button>${playerBtns(p)}`;
      return `<div class="eng-row" data-kind="${esc(p.kind)}" data-part="${esc(p.id)}"><div class="eng-top"><span>${esc(PART_KINDS[p.kind]?.label || p.kind)}${p.kind === 'tire' ? ' (' + esc(p.id.replace('tire-', '')) + ')' : ''}</span><b style="color:${TONE[tone]}">${s}%${lv}</b></div><div class="eng-bar"><i style="width:${s}%;background:${TONE[tone]}"></i></div><div class="eng-btns">${btns}</div></div>`;
    }).join('')}</div>`).join('');
  }

  /** Diagnóstico em linguagem simples: códigos de falha, quilometragem e previsão de quebra. */
  function diagHtml(e) {
    const d = diagnose(partsOf(e) || [], e.vehicle?.odo || 0);
    const codes = d.codes.length
      ? d.codes.map(c => `<li><b style="color:${SEV[c.sev] || SEV.media}">${esc(c.code)}</b> ${esc(c.label)} <small>(${c.state}%)</small></li>`).join('')
      : '<li class="eng-ok">Nenhuma falha registrada.</li>';
    const pred = d.predict.slice(0, 3).map(p => `<li>${esc(PART_KINDS[p.kind]?.label || p.kind)}: troca em ~${p.km < 1 ? '< 1' : Math.round(p.km)} km</li>`).join('');
    return `<div class="eng-diag"><div class="eng-gt">Diagnóstico</div><div class="eng-odo">Quilometragem: <b>${d.odo} km</b></div><ul>${codes}</ul>${pred ? `<div class="eng-sub">Previsão de desgaste (até 35%)</div><ul>${pred}</ul>` : ''}</div>`;
  }

  /** Mecânicos NPC perto do carro (≤ 6 m) e a oficina em andamento. */
  function shopHtml(e, gm) {
    const job = e.vehicle?.service;
    const busyLine = job ? `<div class="eng-job">🧑‍🔧 Na oficina: ${esc(MECH_SERVICE[job.kind]?.label || job.kind)} — pronto em ~${Math.max(0, Math.ceil((job.until - Date.now()) / 60000))} min</div>` : '';
    const mech = sceneEnts().filter(t => t.kind === 'token' && t.npc?.role === 'mechanic' && dist(t.position, e.position) <= 6);
    if (!mech.length) return busyLine;
    const m = mech[0];
    const svc = Object.entries(MECH_SERVICE).map(([k, s]) => `<button type="button" data-hire="${k}" data-mech="${esc(m.id)}">${esc(s.label)} — ${gm ? 'grátis (mestre)' : s.price}</button>`).join('');
    return `${busyLine}<div class="eng-shop"><div class="eng-gt">🧑‍🔧 ${esc(m.name || 'Mecânico')}</div><div class="eng-hint">Chegue a 3 m do mecânico com um dos seus tokens.</div>${svc}</div>`;
  }

  function render() {
    const e = entityOf(vid); if (!e || !panel) return;
    const meta = mgr.metaOf(vid), gm = !!st().isGM, cfg = partsCfgOf(e);
    const cfgHtml = gm ? `<details class="eng-cfg"><summary>⚙️ Ajustes do mestre</summary>${CFG.map(([k, lb]) => `<label>${lb}: <input type="range" min="0" max="2" step="0.1" value="${cfg[k]}" data-cfg="${k}"> <span>${cfg[k].toFixed(1)}</span></label>`).join('')}
      <div class="eng-gt">Manutenção</div><label><input type="checkbox" data-mcfg="minigames" checked> Minigames ligados (desligado = só perícia)</label>
      <label>Dificuldade: <input type="range" min="0.5" max="2" step="0.1" value="1" data-mcfg="difficulty"> <span>1.0</span></label>
      <label>Tempo da oficina: <input type="range" min="0.01" max="1" step="0.01" value="1" data-mcfg="timeScale"> <span>1.00</span></label></details>` : '';
    const hint = gm ? 'Mestre: clique nas peças para trocar, apertar, limpar, completar ou reparar (direto).'
      : 'Passe o mouse sobre o motor ou sobre as peças. 🎮 faz o minigame; 🎲 rola a perícia da ficha. Capô aberto e token perto (até 2,5 m).';
    panel.innerHTML = `<div class="eng-head"><div><b>🔧 ${esc(e.name || 'Veículo')}</b><br><small>${esc(engineLabel(meta.engineBay.engine))}</small></div><button type="button" class="eng-x" data-close title="Sair (Esc)">✕</button></div>
      <div class="eng-hint">${hint}</div>
      <div class="eng-list">${rows(e, gm)}</div>${diagHtml(e)}${shopHtml(e, gm)}${cfgHtml}`;
    if (gm) loadMaintCfg();
  }

  /** Lê os ajustes de manutenção do servidor para os controles do mestre. */
  async function loadMaintCfg() {
    try {
      const c = await app.socket.request('veh.maint.cfg', {});
      const set = (k, v, fmt) => { const el = panel?.querySelector(`[data-mcfg="${k}"]`); if (!el) return; if (el.type === 'checkbox') el.checked = !!v; else { el.value = v; el.nextElementSibling.textContent = fmt(v); } };
      set('minigames', c.minigames, () => ''); set('difficulty', c.difficulty, v => Number(v).toFixed(1)); set('timeScale', c.timeScale, v => Number(v).toFixed(2));
    } catch { /* sem servidor de manutenção: segue com os padrões */ }
  }

  async function act(partId, action) {
    try {
      const r = await app.socket.request('veh.part.action', { sceneId: st().viewSceneId, vehicleId: vid, partId, action });
      app.toast?.(`🔧 ${action === 'inspect' ? 'Estado: ' + Math.round(r?.state ?? 0) + '%' : 'Feito'}`, 'info');
      return r;
    } catch (err) { app.toast?.(String(err?.message || err), 'error'); return null; }
  }

  /** Manutenção do jogador: pede o início ao servidor, roda o minigame (ou a perícia) e envia o resultado. */
  async function maint(partId, action, mode) {
    if (busy || !vid) return;
    const tok = myNearToken();
    if (!tok) return app.toast?.('Chegue perto do veículo (até 2,5 m) com um dos seus tokens.', 'error');
    busy = true;
    try {
      const r = await app.socket.request('veh.maint.start', { sceneId: st().viewSceneId, vehicleId: vid, partId, action, tokenId: tok.id, mode });
      if (r?.mode === 'roll') {
        app.toast?.(r.ok ? `🎲 Perícia: ${r.total} contra CD ${r.dc} — deu certo` : `🎲 Perícia: ${r.total} contra CD ${r.dc} — falhou`, r.ok ? 'info' : 'error');
      } else if (r?.mode === 'game') {
        const t0 = Date.now(); // a partir da resposta do start (o servidor conta a partir de antes disso)
        const score = await runMinigame(r.game, { dur: r.dur, difficulty: r.difficulty, label: r.label, part: r.part });
        // o servidor só aceita o resultado depois de 2,5 s do início (MIN_MS); um minigame rápido espera o resto
        const left = 2600 - (Date.now() - t0);
        if (left > 0) await new Promise(res => setTimeout(res, left));
        const d = await app.socket.request('veh.maint.done', { nonce: r.nonce, score });
        app.toast?.(d?.ok ? `🔧 Feito (qualidade ${d.q}%)` : '🔧 Não deu certo desta vez', d?.ok ? 'info' : 'error');
      }
    } catch (err) { app.toast?.(String(err?.message || err), 'error'); }
    finally { busy = false; setTimeout(render, 300); }
  }

  /** Contrata o mecânico NPC para um serviço (cobrado da ficha do token). */
  async function hire(service, mechId) {
    const tok = myNearToken();
    const m = sceneEnts().find(t => t.id === mechId);
    const near = (st().myTokens(st().viewSceneId) || []).find(t => dist(t.position, m?.position) <= 3);
    if (!near) return app.toast?.('Chegue a 3 m do mecânico com um dos seus tokens.', 'error');
    if (!tok && !st().isGM) return app.toast?.('O veículo precisa estar perto do mecânico (6 m).', 'error');
    try {
      const r = await app.socket.request('veh.maint.hire', { sceneId: st().viewSceneId, vehicleId: vid, tokenId: near.id, mechanicId: mechId, service });
      app.toast?.(`🧑‍🔧 Oficina: pronto em ~${Math.round((r.until - Date.now()) / 1000)} s${r.price ? ` (${r.price} cobrados)` : ''}`, 'info');
    } catch (err) { app.toast?.(String(err?.message || err), 'error'); }
    setTimeout(render, 300);
  }

  function bind() {
    panel.addEventListener('click', ev => {
      if (ev.target.closest('[data-close]')) return close();
      const h = ev.target.closest('[data-hire]');
      if (h) { ev.stopPropagation(); return hire(h.dataset.hire, h.dataset.mech); }
      const m = ev.target.closest('[data-maint]');
      if (m) { ev.stopPropagation(); return maint(m.dataset.part, m.dataset.maint, 'game'); }
      const rl = ev.target.closest('[data-roll]');
      if (rl) { ev.stopPropagation(); return maint(rl.dataset.part, rl.dataset.roll, 'roll'); }
      const b = ev.target.closest('[data-act]');
      if (b) { ev.stopPropagation(); act(b.dataset.part, b.dataset.act).then(() => setTimeout(render, 400)); }
    });
    panel.addEventListener('mouseover', ev => { const r = ev.target.closest('.eng-row'); if (r) highlight(r.dataset.kind); });
    panel.addEventListener('mouseleave', () => highlight(null));
    panel.addEventListener('input', ev => {
      const k = ev.target?.dataset?.cfg;
      if (k) {
        ev.target.nextElementSibling.textContent = Number(ev.target.value).toFixed(1);
        app.socket.request('veh.part.cfg', { sceneId: st().viewSceneId, id: vid, cfg: { [k]: Number(ev.target.value) } }).catch(err => app.toast?.(String(err?.message || err), 'error'));
        return;
      }
      const mk = ev.target?.dataset?.mcfg;
      if (!mk) return;
      const v = ev.target.type === 'checkbox' ? ev.target.checked : Number(ev.target.value);
      if (ev.target.nextElementSibling) ev.target.nextElementSibling.textContent = mk === 'timeScale' ? Number(v).toFixed(2) : Number(v).toFixed(1);
      app.socket.request('veh.maint.cfg', { cfg: { [mk]: v } }).catch(err => app.toast?.(String(err?.message || err), 'error'));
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
    // V8 (E): camZ = lado da câmera (lancha: atrás do espelho de popa; avião/caminhão: de frente)
    // V8 (w2E2): camX = lado (moto: de lado, a forquilha não tapa o motor de frente)
    const from = root.localToWorld(new THREE.Vector3(bay.camX ?? 0, bay.yb + 1.45, bay.zc + (bay.camZ ?? 1.1)));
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
.eng-btns button,.eng-shop button{background:#23262e;border:1px solid #3a3d48;border-radius:5px;color:#e8e8ea;padding:1px 6px;margin:0 3px 3px 0;cursor:pointer}
.eng-shop button{display:block;width:100%;text-align:left;padding:4px 6px}
.eng-cfg{margin-top:8px}.eng-cfg label{display:block;margin:4px 0;font-size:12px}.eng-cfg input[type=range]{width:140px;vertical-align:middle}
.eng-diag{margin-top:8px;font-size:12px}.eng-diag ul{margin:2px 0 4px 16px;padding:0}.eng-odo{color:#c9d1dc}.eng-sub{color:#9aa0ab;margin-top:4px}.eng-ok{color:#3fae5a;list-style:none}
.eng-job{margin-top:8px;padding:5px 6px;border-radius:6px;background:#2b3142;font-size:12px}.eng-shop{margin-top:8px;font-size:12px}`;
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
    // Esc sai da visão, mas não quando um minigame está aberto (ele trata o próprio Esc)
    onKey = ev => { if (ev.key === 'Escape' && vid && !document.querySelector('.mg-ov')) { ev.preventDefault(); close(); } };
    window.addEventListener('keydown', onKey, true);
    onMove = ev => pick(ev);
    cams.dom.addEventListener('pointermove', onMove);
    return true;
  }

  function close() {
    if (!vid) return;
    // V8 (E): capô 'hideOnly' (avião, caminhão, moto, lancha) volta a fechar ao sair: a carroceria e o motor de série voltam
    if (mgr.metaOf(vid)?.engineBay?.hideOnly && entityOf(vid)?.vehicle?.hood) st().interact(vid, 'hood').catch(() => {});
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
    /** Ação numa peça (veh.part.action): 'inspect' qualquer um perto; as de manutenção, mestre (direto). */
    partAction: (id, partId, action) => app.socket.request('veh.part.action', { sceneId: st().viewSceneId, vehicleId: id, partId, action }),
    /** Manutenção do jogador (minigame 'game' ou perícia 'roll'), na visão aberta. */
    maint: (partId, action, mode = 'game') => maint(partId, action, mode),
    get current() { return vid; },
  };
}
