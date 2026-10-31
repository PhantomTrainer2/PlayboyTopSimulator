// Modo perseguição: o cenário (estrada, floresta, deserto, cidade, mar) rola para sempre sob um
// "palco" fixo; veículos, montarias e tokens correndo ficam no lugar animando (rodas giram,
// galope, corrida), com linhas de velocidade, poeira/borrifo e balanço de câmera.
// Estado sincronizado na cena: scene.chase = { on, speed, biome, center:[x,z], dir, t0, off0, sway, runners }.
import * as THREE from 'three';
import { mergeStatic } from '../engine/optimize.js';
import { geo, mat, ctex, P, box, cyl, cone, sph, rbox, PI } from './kit.js';
import { h, clear } from '../ui/dom.js';

export const BIOMES = {
  road: { label: 'Estrada', road: 14, dust: '#9a9288', ground: '#4c7a31' },
  forest: { label: 'Floresta', road: 8, dust: '#7a6448', ground: '#3d5a24' },
  desert: { label: 'Deserto', road: 12, dust: '#d2b483', ground: '#d8bd8a' },
  city: { label: 'Cidade', road: 16, dust: '#8a8a8a', ground: '#77746f' },
  sea: { label: 'Mar', road: 0, dust: '#e6f2f8', ground: '#1f5f86', water: true },
};
const LEN = 240, CH = 40, NCH = LEN / CH, WIDTH = 120;

function rng(seed) { let a = seed >>> 0 || 1; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function groundTex(biome) {
  return ctex('chase-ground-' + biome, 256, 256, (g, w, h2) => {
    const B = BIOMES[biome];
    g.fillStyle = B.ground; g.fillRect(0, 0, w, h2);
    const r = rng(7);
    if (biome === 'sea') {
      for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(255,255,255,${0.15 + r() * 0.25})`; g.lineWidth = 1 + r() * 2; const x = r() * w, y = r() * h2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 8, y - 4, x + 18, y); g.stroke(); }
      return;
    }
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${0.05 + r() * 0.07})`; g.fillRect(r() * w, r() * h2, 1 + r() * 3, 1 + r() * 3); }
  }, { repeat: [1, 1] });
}
/** Faixa da estrada (pista + acostamento), 512 px na largura da faixa. */
function roadTex(biome) {
  return ctex('chase-road-' + biome, 512, 512, (g, w, h2) => {
    const B = BIOMES[biome];
    const r = rng(11);
    const margin = biome === 'city' ? 0.18 : 0.08;
    const rx0 = w * margin, rx1 = w * (1 - margin), cx = w / 2;
    g.fillStyle = biome === 'city' ? '#9d9a94' : B.ground; g.fillRect(0, 0, w, h2);
    if (biome === 'city') { g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < h2; y += 32) { g.fillRect(0, y, rx0, 2); g.fillRect(rx1, y, w - rx1, 2); } }
    else { g.fillStyle = 'rgba(120,110,95,0.6)'; g.fillRect(rx0 - 14, 0, 14, h2); g.fillRect(rx1, 0, 14, h2); }
    const roadC = { road: '#36373a', forest: '#6e5a40', desert: '#b89a6a', city: '#3a3b3e' }[biome] || '#444';
    g.fillStyle = roadC; g.fillRect(rx0, 0, rx1 - rx0, h2);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${r() > 0.6 ? '255,255,255' : '0,0,0'},${0.05 + r() * 0.08})`; g.fillRect(rx0 + r() * (rx1 - rx0), r() * h2, 2, 2); }
    if (biome === 'road' || biome === 'city') {
      g.fillStyle = '#efefe8'; g.fillRect(rx0 + 8, 0, 6, h2); g.fillRect(rx1 - 14, 0, 6, h2);
      g.fillStyle = '#f2c21b'; g.fillRect(cx - 9, 0, 6, h2); g.fillRect(cx + 3, 0, 6, h2);
      g.fillStyle = '#efefe8'; for (const f of [0.25, 0.75]) { const lx = rx0 + (rx1 - rx0) * f; for (let y = 0; y < h2; y += 128) g.fillRect(lx - 3, y, 6, 64); }
    } else {
      g.strokeStyle = 'rgba(40,25,10,0.35)'; g.lineWidth = 14;
      for (const f of [0.3, 0.7]) { const lx = rx0 + (rx1 - rx0) * f; g.beginPath(); g.moveTo(lx, 0); g.lineTo(lx, h2); g.stroke(); }
    }
  }, { repeat: [1, 1] });
}

/** Um pedaço (CH metros) de cenário lateral do bioma. */
function buildChunk(biome, seed) {
  const g = new THREE.Group();
  const B = BIOMES[biome];
  const r = rng(seed * 977 + biome.length * 13);
  const side = () => (r() > 0.5 ? 1 : -1);
  const xOut = (min, max) => side() * (B.road / 2 + min + r() * (max - min));
  const trunk = mat('ch-trunk', () => new THREE.MeshStandardMaterial({ color: '#5a3d26', roughness: 0.9 }));
  const leaf = mat('ch-leaf' + biome, () => new THREE.MeshStandardMaterial({ color: biome === 'forest' ? '#2f5a26' : '#3f6e2e', roughness: 0.85 }));
  const rock = mat('ch-rock' + biome, () => new THREE.MeshStandardMaterial({ color: biome === 'desert' ? '#b07a4e' : '#7d7a74', roughness: 0.95, flatShading: true }));
  const tree = (x, z, s) => { P(g, cyl(0.15 * s, 0.22 * s, 2.4 * s, 6), trunk, x, 1.2 * s, z); P(g, cone(1.5 * s, 3.6 * s, 7), leaf, x, 3.6 * s, z); P(g, cone(1.1 * s, 2.6 * s, 7), leaf, x, 5.0 * s, z); };
  const rockAt = (x, z, s) => P(g, geo('ch-rockg', () => new THREE.IcosahedronGeometry(1, 0)), rock, x, s * 0.4, z, r() * 3, r() * 3, 0, s, s * 0.7, s * 1.1);
  if (biome === 'road') {
    for (let i = 0; i < 9; i++) tree(xOut(5, 40), (r() - 0.5) * CH, 0.8 + r() * 0.8);
    for (let i = 0; i < 3; i++) rockAt(xOut(3, 30), (r() - 0.5) * CH, 0.5 + r());
    for (const s of [1, -1]) { P(g, box(0.08, 0.3, CH), mat('ch-rail', () => new THREE.MeshStandardMaterial({ color: '#b9bec5', metalness: 0.8, roughness: 0.35 })), s * (B.road / 2 + 1.2), 0.55, 0); for (let z = -CH / 2; z < CH / 2; z += 4) P(g, box(0.1, 0.6, 0.1), trunk, s * (B.road / 2 + 1.25), 0.3, z); }
    P(g, cyl(0.12, 0.15, 8, 6), trunk, -(B.road / 2 + 3), 4, 0);
    P(g, box(1.6, 0.1, 0.1), trunk, -(B.road / 2 + 3), 7.6, 0);
    P(g, geo('ch-hill', () => new THREE.SphereGeometry(1, 10, 6, 0, PI * 2, 0, PI / 2)), leaf, side() * (60 + r() * 30), 0, (r() - 0.5) * CH, 0, 0, 0, 25 + r() * 20, 8 + r() * 10, 18);
  } else if (biome === 'forest') {
    for (let i = 0; i < 26; i++) tree(xOut(1.5, 35), (r() - 0.5) * CH, 0.9 + r() * 1.1);
    for (let i = 0; i < 10; i++) P(g, sph(1, 7, 5), leaf, xOut(1, 20), 0.4, (r() - 0.5) * CH, 0, 0, 0, 0.8 + r(), 0.6, 0.8 + r());
    for (let i = 0; i < 4; i++) rockAt(xOut(1, 20), (r() - 0.5) * CH, 0.4 + r() * 0.8);
  } else if (biome === 'desert') {
    const cac = mat('ch-cactus', () => new THREE.MeshStandardMaterial({ color: '#4f7a3a', roughness: 0.8 }));
    for (let i = 0; i < 6; i++) { const x = xOut(4, 40), z = (r() - 0.5) * CH, s = 0.8 + r() * 0.8; P(g, cyl(0.25 * s, 0.3 * s, 3 * s, 8), cac, x, 1.5 * s, z); P(g, cyl(0.16 * s, 0.16 * s, 1.2 * s, 8), cac, x + 0.5 * s, 1.8 * s, z); P(g, cyl(0.16 * s, 0.16 * s, 0.6 * s, 8), cac, x + 0.36 * s, 1.25 * s, z, 0, 0, PI / 2); }
    for (let i = 0; i < 6; i++) rockAt(xOut(3, 45), (r() - 0.5) * CH, 0.5 + r() * 1.5);
    P(g, box(30 + r() * 20, 14 + r() * 12, 24), rock, side() * (70 + r() * 20), 7, (r() - 0.5) * CH);
  } else if (biome === 'city') {
    const wtex = ctex('ch-win', 128, 256, (c, w, h2) => { c.fillStyle = '#2b2e35'; c.fillRect(0, 0, w, h2); for (let y = 8; y < h2; y += 24) for (let x = 8; x < w; x += 24) { c.fillStyle = Math.random() > 0.45 ? '#ffd98a' : '#1a1c22'; c.fillRect(x, y, 14, 14); } }, { repeat: [2, 3] });
    const bm = mat('ch-bld', () => new THREE.MeshStandardMaterial({ map: wtex, emissive: '#ffffff', emissiveMap: wtex, emissiveIntensity: 0.55, roughness: 0.7 }));
    const walk = mat('ch-walk', () => new THREE.MeshStandardMaterial({ color: '#a8a49c', roughness: 0.9 }));
    for (const s of [1, -1]) {
      P(g, box(5, 0.18, CH), walk, s * (B.road / 2 + 2.5), 0.09, 0);
      let z = -CH / 2;
      while (z < CH / 2) { const w = 8 + r() * 10, hh = 10 + r() * 35; P(g, box(14, hh, w - 0.8), bm, s * (B.road / 2 + 12), hh / 2, z + w / 2); z += w; }
      for (let zz = -CH / 2 + 5; zz < CH / 2; zz += 20) { P(g, cyl(0.08, 0.1, 6, 6), mat('ch-pole', () => new THREE.MeshStandardMaterial({ color: '#3a3c40', metalness: 0.6, roughness: 0.4 })), s * (B.road / 2 + 0.6), 3, zz); P(g, box(0.5, 0.15, 0.3), mat('ch-lamp', () => new THREE.MeshStandardMaterial({ color: '#fff3c4', emissive: '#ffd27a', emissiveIntensity: 3 })), s * (B.road / 2 + 0.2), 6, zz); }
    }
  } else if (biome === 'sea') {
    for (let i = 0; i < 2; i++) P(g, geo('ch-island', () => new THREE.SphereGeometry(1, 12, 6, 0, PI * 2, 0, PI / 2)), mat('ch-isl', () => new THREE.MeshStandardMaterial({ color: '#c8b07a', roughness: 0.95 })), side() * (40 + r() * 40), -0.2, (r() - 0.5) * CH, 0, 0, 0, 12 + r() * 12, 3 + r() * 5, 10 + r() * 8);
    for (let i = 0; i < 3; i++) rockAt(xOut(12, 50), (r() - 0.5) * CH, 0.8 + r() * 1.5);
    const buoy = mat('ch-buoy', () => new THREE.MeshStandardMaterial({ color: '#e0401c', roughness: 0.5 }));
    P(g, cyl(0.3, 0.5, 1.2, 10), buoy, xOut(8, 14), 0.4, (r() - 0.5) * CH);
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = o.position.y > 0.5; o.receiveShadow = true; } });
  mergeStatic(g);
  return g;
}

export function installChase(app, mgr) {
  const st = app.store;
  const root = new THREE.Group(); root.name = 'chase'; root.visible = false; root.userData.noAO = false;
  app.engine.scene.add(root);
  let built = null;
  const tmp = new THREE.Vector3();
  const S = () => st.scene?.chase || null;
  const serverNow = () => app.socket.serverNow?.() ?? Date.now();
  const offsetNow = c => (c.off0 || 0) + (c.on ? (c.speed || 0) * (serverNow() - (c.t0 || serverNow())) / 1000 : 0);
  const local = p => { const c = S(); const d = c.dir || 0; const dx = p.x - (c.center?.[0] || 0), dz = p.z - (c.center?.[1] || 0); return [dx * Math.cos(d) - dz * Math.sin(d), dx * Math.sin(d) + dz * Math.cos(d)]; };
  const inStage = p => { const c = S(); if (!c?.on) return false; const [x, z] = local(p); return Math.abs(x) < WIDTH / 2 && Math.abs(z) < LEN / 2 && p.y < 30; };

  function build(biome) {
    if (built) { root.remove(built.group); }
    const group = new THREE.Group();
    const B = BIOMES[biome];
    const tex = groundTex(biome).clone(); tex.needsUpdate = true; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(WIDTH / 12, LEN / 12);
    const gm = new THREE.MeshStandardMaterial({ map: tex, roughness: B.water ? 0.12 : 0.95, metalness: B.water ? 0.25 : 0 });
    const ground = new THREE.Mesh(geo('chase-plane', () => { const p = new THREE.PlaneGeometry(WIDTH, LEN); p.rotateX(-PI / 2); return p; }), gm);
    ground.position.y = B.water ? 0.02 : 0.01; ground.receiveShadow = true;
    group.add(ground);
    let road = null, rtex = null;
    if (B.road) {
      const rw = B.road / (1 - 2 * (biome === 'city' ? 0.18 : 0.08));
      rtex = roadTex(biome).clone(); rtex.needsUpdate = true; rtex.wrapS = rtex.wrapT = THREE.RepeatWrapping; rtex.repeat.set(1, LEN / 24); rtex.anisotropy = 8;
      road = new THREE.Mesh(geo('chase-road' + rw, () => { const p = new THREE.PlaneGeometry(rw, LEN); p.rotateX(-PI / 2); return p; }), new THREE.MeshStandardMaterial({ map: rtex, roughness: 0.85 }));
      road.position.y = 0.016; road.receiveShadow = true;
      group.add(road);
    }
    const chunks = [];
    for (let i = 0; i < NCH; i++) { const c = buildChunk(biome, i + 1); group.add(c); chunks.push(c); }
    // linhas de velocidade
    const N = 70;
    const lines = new THREE.InstancedMesh(geo('chase-line', () => { const p = new THREE.PlaneGeometry(0.035, 3.2); p.rotateX(-PI / 2); return p; }), mat('chase-line', () => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })), N);
    lines.frustumCulled = false; lines.userData.noDepth = true;
    const lp = new Float32Array(N * 3); const r = rng(3);
    for (let i = 0; i < N; i++) { lp[i * 3] = (r() - 0.5) * 26; lp[i * 3 + 1] = 0.3 + r() * 6; lp[i * 3 + 2] = (r() - 0.5) * 80; }
    group.add(lines);
    root.add(group);
    built = { biome, group, ground, tex, rtex, chunks, lines, lp, N };
  }

  const m4 = new THREE.Matrix4();
  let dustT = 0;
  app.engine.onUpdate((dt, t) => {
    const c = S();
    if (!c?.on) { if (root.visible) root.visible = false; return; }
    const biome = BIOMES[c.biome] ? c.biome : 'road';
    if (!built || built.biome !== biome) build(biome);
    root.visible = true;
    root.position.set(c.center?.[0] || 0, 0, c.center?.[1] || 0);
    root.rotation.y = c.dir || 0;
    const off = offsetNow(c);
    built.tex.offset.y = (off / 12) % 1;
    if (built.rtex) built.rtex.offset.y = (off / 24) % 1;
    built.chunks.forEach((ch, i) => { let z = ((i * CH - off) % LEN + LEN) % LEN - LEN / 2 + CH / 2; ch.position.z = z; });
    // linhas de velocidade em volta da câmera (coordenadas do palco)
    const sp = c.speed || 0;
    const cam = app.engine.camera.position;
    const [cx, cz] = local(cam);
    const show = sp > 9;
    built.lines.visible = show;
    if (show) {
      built.lines.material.opacity = Math.min(0.45, (sp - 9) * 0.02);
      const lp = built.lp;
      for (let i = 0; i < built.N; i++) {
        lp[i * 3 + 2] -= sp * 1.7 * dt;
        if (lp[i * 3 + 2] < -40) { lp[i * 3 + 2] += 80; lp[i * 3] = (Math.random() - 0.5) * 26; }
        m4.makeTranslation(cx + lp[i * 3], lp[i * 3 + 1], cz + lp[i * 3 + 2]);
        built.lines.setMatrixAt(i, m4);
      }
      built.lines.instanceMatrix.needsUpdate = true;
    }
    // poeira / borrifo atrás dos veículos e montarias no palco
    dustT -= dt;
    if (dustT <= 0 && sp > 4) {
      dustT = 0.3;
      for (const id of mgr.ids) {
        const v = app.scenes.view(id);
        if (!v?.content || !inStage(v.root.position) || v.root.position.distanceTo(cam) > 60) continue;
        const meta = v.content.userData.veh?.meta;
        const L = (meta?.size?.[2] || 4) / 2;
        tmp.set(Math.sin(v.root.rotation.y), 0, Math.cos(v.root.rotation.y)).multiplyScalar(-L).add(v.root.position);
        if (Math.random() < 0.4) app.vfx.spawn('smoke', { position: [tmp.x + (Math.random() - 0.5), tmp.y + 0.05, tmp.z], duration: 0.25, scale: 0.18 + Math.min(0.25, sp * 0.004), color: BIOMES[biome].dust });
      }
    }
  }, 9);

  // ganchos no gerenciador: rodas/galope, corrida dos tokens, balanço de câmera, água do mar
  mgr.chaseSpin = (e, view) => { const c = S(); return c?.on && inStage(view.root.position) ? (c.speed || 0) : 0; };
  mgr.chaseAnim = (view) => { const c = S(); return c?.on && c.runners !== false && (c.speed || 0) > 2 && !view.e.vehicleId && !app.scenes.isDead(view.e) && inStage(view.displayPos) ? 'run' : null; };
  mgr.cameraSway = () => {
    const c = S();
    if (!c?.on || c.sway === false) return null;
    const a = Math.min(0.09, (c.speed || 0) * 0.0025), t = app.engine.elapsed;
    return tmp.set(Math.sin(t * 1.7) * a, Math.sin(t * 2.3 + 1) * a * 0.6, Math.sin(t * 1.1) * a * 0.4);
  };
  app.engine.onUpdate(() => {
    // balanço também em 3ª pessoa correndo a pé
    const c = S();
    if (!c?.on || c.sway === false || app.cameras.mode !== 'follow' || mgr.myDriving()) return;
    const s = mgr.cameraSway();
    if (s) app.engine.camera.position.add(s);
  }, 13);
  const waterAt = (x, z) => { const c = S(); if (!c?.on || c.biome !== 'sea') return null; return inStage(tmp.set(x, 0, z)) ? 0.02 : null; };

  async function update(changes) {
    const sc = st.scene;
    if (!sc) return;
    const c = { ...(sc.chase || {}) };
    const off = offsetNow({ ...c, on: !!c.on });
    const next = { biome: 'road', speed: 22, sway: true, runners: true, center: [0, 0], dir: 0, ...c, ...changes };
    next.off0 = off; next.t0 = serverNow();
    await st.updateScene(sc.id, { chase: next });
  }
  const api = {
    state: S,
    start: (opts = {}) => update({ on: true, ...opts }),
    stop: () => update({ on: false }),
    set: opts => update(opts),
    centerOnCamera: () => { const t = app.cameras.target; const cam = app.engine.camera; const d = Math.atan2(t.x - cam.position.x, t.z - cam.position.z); return update({ center: [Math.round(t.x * 10) / 10, Math.round(t.z * 10) / 10], dir: Math.round(d * 100) / 100 }); },
    inStage, waterAt,
  };

  // ---------------------------------------------------------------- painel do mestre
  let panelEl = null;
  st.on('scene.updated', () => { if (panelEl?.isConnected) drawPanel(); });
  app.extraPanels.push({ icon: '🏁', label: 'Perseguição', gm: true, render(el) { panelEl = el; drawPanel(); } });
  function drawPanel() {
      const el = panelEl, draw = drawPanel;
      {
        clear(el);
        const c = S() || {};
        el.append(h('div.panel-title', '🏁 Cena de perseguição'));
        el.append(h('p.hint', 'O cenário rola para sempre sob um palco fixo. Coloque veículos, montarias e personagens no palco (centro e direção abaixo): eles ficam no lugar animando — rodas girando, galope, corrida — enquanto o mundo passa.'));
        const biome = h('select', Object.entries(BIOMES).map(([k, b]) => h('option', { value: k, selected: (c.biome || 'road') === k }, b.label)));
        biome.onchange = () => update({ biome: biome.value });
        el.append(h('div.form-row', h('span.form-label', 'Cenário'), biome));
        const kmh = Math.round((c.speed ?? 22) * 3.6);
        const lbl = h('span', `${kmh} km/h`);
        const sp = h('input', { type: 'range', min: 0, max: 220, step: 5, value: kmh });
        sp.oninput = () => { lbl.textContent = `${sp.value} km/h`; };
        sp.onchange = () => update({ speed: +sp.value / 3.6 });
        el.append(h('div.form-row', h('span.form-label', 'Velocidade'), sp, lbl));
        const cb = (k, label) => { const i = h('input', { type: 'checkbox', checked: c[k] !== false }); i.onchange = () => update({ [k]: i.checked }); return h('label.form-row', h('span.form-label', label), i); };
        el.append(cb('sway', 'Balanço de câmera'), cb('runners', 'Personagens no palco correm'));
        el.append(h('div.form-actions',
          h('button.primary', { onclick: () => (c.on ? api.stop() : api.start()).then(draw) }, c.on ? '⏹ Parar' : '▶ Iniciar'),
          h('button', { onclick: () => api.centerOnCamera().then(draw), title: 'Centro no alvo da câmera; direção = para onde a câmera olha' }, '🎯 Palco aqui (direção da câmera)')));
        el.append(h('div.form-section', 'Colocar no palco'));
        const spawn = (prim, lane, z = 0) => {
          const cc = S() || {};
          const d = cc.dir || 0, cx = cc.center?.[0] || 0, cz = cc.center?.[1] || 0;
          const x = cx + lane * Math.cos(d) + z * Math.sin(d), zz = cz - lane * Math.sin(d) + z * Math.cos(d);
          import('../ui/objectCatalog.js').then(m => st.createEntities(m.primitiveEntities(prim, [x, 0, zz], { rotY: d }))).catch(err => app.toast(err.message, 'error'));
        };
        let k = 0;
        const lanes = [-3.5, 3.5, -7, 7, 0, -10, 10];
        el.append(h('div.chip-row', [['veh:sedan', '🚗 Carro'], ['veh:police', '🚓 Viatura'], ['veh:motorcycle', '🏍️ Moto'], ['mount:horse', '🐎 Cavalo'], ['veh:carriage', '🐎 Carruagem'], ['veh:speedboat', '🚤 Lancha']].map(([p, l]) => h('button.chip', { onclick: () => spawn(p, lanes[k++ % lanes.length], (k % 3 - 1) * 6) }, l))));
      }
  }
  return api;
}
