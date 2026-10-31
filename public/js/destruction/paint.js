// Spray de tinta/sangue (pedido 63): ferramenta 🎨 do mestre que pinta paredes, chão e objetos com cor,
// força (opacidade/densidade) e tamanho — persistente e sincronizada (entidade 'paint' da cena, anel de
// pontos desenhado numa InstancedMesh só) — e o modo "tingir", que muda a cor do objeto inteiro.
import * as THREE from 'three';
import { h } from '../ui/dom.js';
import { moldMaterial } from './warm.js';

export const PAINT_MAX = 5000;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const ZAX = new THREE.Vector3(0, 0, 1);

let _dot = null;
/** Textura do borrifo: miolo cheio, borda com respingos (canal verde = alfa). */
function dotTexture() {
  if (_dot) return _dot;
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 50);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  let seed = 11; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) { const a = R() * 6.28, d = 30 + R() * 32; g.fillStyle = `rgba(255,255,255,${0.3 + R() * 0.6})`; g.beginPath(); g.arc(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 0.6 + R() * 2.2, 0, 6.283); g.fill(); }
  _dot = new THREE.CanvasTexture(c);
  return _dot;
}

function paintMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0, transparent: true, depthWrite: false, alphaMap: dotTexture(), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4, side: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlpha;\nvarying float vPA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPA = aAlpha;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPA;').replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vPA;\nif (diffuseColor.a < 0.01) discard;');
  };
  m.customProgramCacheKey = () => 'vtt-paint-1';
  m.forceSinglePass = true;
  return m;
}

/** Molde para a pré-compilação (mesmo programa da camada de pintura). */
export function warmPaint() {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('aAlpha', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
  const m = moldMaterial(paintMaterial(), { instanced: true, color: true });
  m.geometry = geo;
}

export class PaintView {
  constructor(ctx, e) {
    this.ctx = ctx;
    this.root = new THREE.Group();
    this.root.userData.entityId = e.id;
    this.root.userData.noPick = true;
    const geo = new THREE.PlaneGeometry(1, 1);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(PAINT_MAX), 1);
    geo.setAttribute('aAlpha', this.alpha);
    this.mesh = new THREE.InstancedMesh(geo, paintMaterial(), PAINT_MAX);
    this.mesh.setColorAt(0, _c.set(0xffffff));
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.castShadow = false;
    this.mesh.renderOrder = 3;
    this.mesh.userData.noPick = true; this.mesh.userData.noAO = true;
    this.mesh.count = 0;
    this.root.add(this.mesh);
    this.update(e);
  }
  get pickables() { return []; }
  _write(i, d) {
    if (!Array.isArray(d)) { this.mesh.setMatrixAt(i, ZERO); this.alpha.array[i] = 0; return; }
    const [x, y, z, nx, ny, nz, size, col, a] = d;
    _n.set(nx, ny, nz);
    if (_n.lengthSq() < 1e-6) _n.set(0, 1, 0);
    _n.normalize();
    _q.setFromUnitVectors(ZAX, _n);
    _q2.setFromAxisAngle(ZAX, (i * 2.399) % 6.283);
    _q.multiply(_q2);
    _p.set(x + _n.x * (0.004 + (i % 7) * 0.0004), y + _n.y * (0.004 + (i % 7) * 0.0004), z + _n.z * (0.004 + (i % 7) * 0.0004));
    _s.set(size, size, 1);
    this.mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    this.mesh.setColorAt(i, _c.setHex(col >>> 0));
    this.alpha.array[i] = a;
  }
  update(e, changes) {
    this.e = e;
    const dots = Array.isArray(e.dots) ? e.dots : [];
    const keys = changes ? Object.keys(changes) : null;
    const incremental = this._len !== undefined && !!keys?.length && keys.every(k => k === 'n' || /^dots\.\d+$/.test(k));
    if (incremental) {
      for (const k of keys) if (k !== 'n') { const i = +k.slice(5); if (i < PAINT_MAX) this._write(i, dots[i]); }
    } else {
      for (let i = 0; i < Math.min(PAINT_MAX, dots.length); i++) this._write(i, dots[i]);
      for (let i = dots.length; i < (this._len || 0); i++) this._write(i, null);
    }
    this._len = Math.min(PAINT_MAX, dots.length);
    this.mesh.count = this._len;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose?.(); this.root.removeFromParent(); }
}

// ---------------------------------------------------------------- ferramenta 🎨 (mestre)
export function installPaint(app) {
  const st = app.store;
  const opt = { mode: 'spray', color: '#c0121a', strength: 0.6, size: 0.25 };
  try { Object.assign(opt, JSON.parse(localStorage.getItem('vtt:destr-spray') || '{}')); } catch { /* ignora */ }
  const save = () => { try { localStorage.setItem('vtt:destr-spray', JSON.stringify(opt)); } catch { /* ignora */ } };
  const rc = new THREE.Raycaster();
  let down = false, queue = [], lastT = 0, flushT = null;

  function hitAt(ndc) {
    rc.setFromCamera(ndc, app.engine.camera);
    const objs = [...app.scenes.surfaces(), ...app.scenes.viewsOf('wall').map(v => v.root), ...app.scenes.viewsOf('door').map(v => v.root), ...app.scenes.viewsOf('prop').filter(v => v.content && v.root.visible).map(v => v.content)];
    const hits = rc.intersectObjects(objs, true);
    for (const hh of hits) {
      if (!hh.face) continue;
      if (hh.object !== app.scenes.ground && !app.scenes.isVisibleObject(hh.object)) continue;
      const n = hh.face.normal.clone().transformDirection(hh.object.matrixWorld).normalize();
      if (n.dot(rc.ray.direction) > 0) n.negate();
      let o = hh.object, id = null;
      while (o && !id) { id = o.userData?.entityId; o = o.parent; }
      return { point: hh.point.clone(), normal: n, id };
    }
    const g = app.scenes.groundPoint(ndc);
    return g ? { point: g.point.clone(), normal: g.normal.clone(), id: null } : null;
  }

  function sprayAt(hit) {
    const k = Math.max(0.05, Math.min(1, opt.strength)), S = Math.max(0.03, Math.min(1.5, opt.size));
    const n = hit.normal;
    const t1 = new THREE.Vector3().crossVectors(n, Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
    const t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
    const col = parseInt(String(opt.color || '#c0121a').slice(1), 16) || 0xc0121a;
    const count = 2 + Math.round(k * 6);
    for (let i = 0; i < count; i++) {
      const r = S * 0.5 * Math.sqrt(-2 * Math.log(Math.max(1e-4, Math.random()))) * 0.45; // gaussiano
      const a = Math.random() * 6.283;
      const p = hit.point.clone().addScaledVector(t1, Math.cos(a) * r).addScaledVector(t2, Math.sin(a) * r);
      const fall = Math.max(0.15, 1 - r / (S * 0.9));
      queue.push([+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3), +n.x.toFixed(3), +n.y.toFixed(3), +n.z.toFixed(3), +(S * (0.35 + Math.random() * 0.4)).toFixed(3), col, +Math.min(1, (0.1 + 0.5 * k) * fall).toFixed(2)]);
    }
    // tinta forte escorre na parede
    if (k > 0.75 && Math.abs(n.y) < 0.5 && Math.random() < 0.15) {
      for (let j = 1; j <= 5; j++) queue.push([+hit.point.x.toFixed(3), +(hit.point.y - j * S * 0.18).toFixed(3), +hit.point.z.toFixed(3), +n.x.toFixed(3), +n.y.toFixed(3), +n.z.toFixed(3), +(S * 0.12).toFixed(3), col, +(0.7 - j * 0.1).toFixed(2)]);
    }
    if (!flushT) flushT = setTimeout(flush, 120);
  }
  function flush() {
    flushT = null;
    if (!queue.length) return;
    const dots = queue.splice(0, 60);
    app.socket.request('paint.add', { sceneId: st.viewSceneId, dots }).catch(err => app.toast(err.message, 'error'));
    if (queue.length) flushT = setTimeout(flush, 120);
  }
  async function tint(hit) {
    if (!hit?.id) return app.toast('Clique num objeto, parede ou porta para tingir.', 'info');
    const e = st.entity(hit.id);
    if (!e) return;
    if (e.kind === 'prop') await st.updateEntity(e.id, { tint: { color: opt.color, k: +Math.max(0.05, Math.min(1, opt.strength)).toFixed(2) } }).catch(err => app.toast(err.message, 'error'));
    else if (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') await st.updateEntity(e.id, { color: opt.color }).catch(err => app.toast(err.message, 'error'));
  }
  async function writeHere(hit) {
    if (!hit) return;
    await app.bloodText?.place(hit.point, hit.normal);
  }

  const tool = {
    id: 'destr-spray', icon: '🎨', label: 'Spray de tinta / sangue', gm: true, cursor: 'crosshair',
    onPointerDown(ev, ndc) {
      if (ev.button !== 0) return;
      const hit = hitAt(ndc);
      if (opt.mode === 'tint') return tint(hit);
      if (opt.mode === 'text') return writeHere(hit);
      down = true;
      if (hit) sprayAt(hit);
      app.audio?.playOneShot('whoosh', { position: hit?.point.toArray(), volume: 0.15 });
    },
    onPointerMove(ev, ndc) {
      if (!down || opt.mode !== 'spray') return;
      const t = performance.now();
      if (t - lastT < 33) return;
      lastT = t;
      const hit = hitAt(ndc);
      if (hit) sprayAt(hit);
    },
    onPointerUp() { down = false; if (queue.length) flush(); app.cameras.controls.enabled = true; },
    onDeactivate() { down = false; },
    renderOptions(el) {
      const row = (label, input) => h('label.form-row', h('span.form-label', label), input);
      const val = h('span.range-val', '');
      const vs = h('span.range-val', '');
      const upd = () => { val.textContent = Math.round(opt.strength * 100) + '%'; vs.textContent = opt.size.toFixed(2) + ' m'; save(); };
      el.append(
        h('div.form-section', '🎨 Spray'),
        row('Modo', h('select', { onchange: e => { opt.mode = e.target.value; save(); } }, [['spray', '🎨 Borrifar (pinta onde passar)'], ['tint', '🪣 Tingir o objeto inteiro'], ['text', '✍️ Escrever com sangue (clique)']].map(([v, l]) => h('option', { value: v, selected: opt.mode === v }, l)))),
        row('Cor', h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
          h('input', { type: 'color', value: opt.color, oninput: e => { opt.color = e.target.value; save(); } }),
          ...[['#8a0710', 'Sangue'], ['#3d0a08', 'Sangue seco'], ['#111111', 'Preto'], ['#f2f2f2', 'Branco'], ['#e0201a', 'Vermelho'], ['#2a6ad8', 'Azul'], ['#2fa84f', 'Verde'], ['#f2c21b', 'Amarelo']].map(([c, t]) => h('button.small', { title: t, style: { background: c, width: '20px', height: '20px', padding: 0 }, onclick: e => { e.preventDefault(); opt.color = c; e.target.parentNode.querySelector('input').value = c; save(); } })))),
        row('Força do spray', h('div.range-wrap', h('input', { type: 'range', min: 0.05, max: 1, step: 0.05, value: opt.strength, oninput: e => { opt.strength = +e.target.value; upd(); } }), val)),
        row('Tamanho', h('div.range-wrap', h('input', { type: 'range', min: 0.04, max: 1.2, step: 0.02, value: opt.size, oninput: e => { opt.size = +e.target.value; upd(); } }), vs)),
        h('div.hint', 'Arraste para borrifar em paredes, chão e objetos. "Tingir" muda a cor do objeto clicado (força = quanto tinge). Limpar: aba 💥 → Limpar pintura.'),
      );
      upd();
    },
  };
  app.interaction.registerTool(tool);

  // ------------------------------------------------------------ tingir objetos (prop.tint = { color, k })
  const tracked = new Map(); // id → { content, mats }
  const restore = rec => { for (const x of rec.mats || []) { if (x.mesh.material === x.m) x.mesh.material = x.orig; x.m.dispose(); } rec.mats = null; rec.content = null; };
  function applyTint(v, rec) {
    const e = v.e, content = v.content;
    if (!content) return;
    if (rec.content !== content || rec.key !== JSON.stringify(e.tint)) {
      if (rec.mats) restore(rec);
      rec.content = content; rec.key = JSON.stringify(e.tint); rec.mats = [];
      const col = new THREE.Color(e.tint.color || '#ffffff'), k = Math.max(0, Math.min(1, e.tint.k ?? 0.6));
      content.traverse(o => {
        if (!o.isMesh || !o.material || Array.isArray(o.material) || o.material.userData?.destrClone) return;
        const orig = o.material, m = orig.clone();
        m.onBeforeCompile = orig.onBeforeCompile; m.customProgramCacheKey = orig.customProgramCacheKey; // mesmo programa
        m.userData = { ...orig.userData, shared: false, tintClone: true };
        if (m.color) m.color.lerp(col, k);
        rec.mats.push({ mesh: o, orig, m });
        o.material = m;
      });
    }
  }
  let tt = 0;
  app.frameHooks.push(dt => {
    if ((tt += dt) < 0.5 || !st.scene) return;
    tt = 0;
    const seen = new Set();
    for (const v of app.scenes.viewsOf('prop')) {
      if (!v.e.tint) continue;
      seen.add(v.e.id);
      let rec = tracked.get(v.e.id);
      if (!rec) tracked.set(v.e.id, rec = {});
      applyTint(v, rec);
    }
    for (const [id, rec] of tracked) if (!seen.has(id)) { const v = app.scenes.view(id); if (v && rec.mats) restore(rec); tracked.delete(id); }
  });
  return { tool, opt };
}
