// V8 (J-A) — jardim e vila do Japão feudal: carpas (koi) nadando no lago e brilho âmbar nas janelas de shoji.
//   pack:koi        { rx, rz, n, seed }         — InstancedMesh de carpas em órbitas elípticas (posição calculada na CPU, sem alocar por quadro);
//                                                 posicione a entidade no centro do lago, na altura da água.
//   pack:shoji-glow { w: [[ax,az,bx,bz,y0,y1]…], color, intensity } — painéis âmbar (aditivos, o interior continua visível) + treliça
//                                                 escura de shoji em todas as janelas do mapa: 2 malhas, sem luz real.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive } from '../engine/primitives.js';
import { mat, rng } from './kit3d.js';

// ------------------------------------------------------------------ carpas
const KOI = ['#ff6a1a', '#f5f1e6', '#e53b1f', '#ffb347', '#f5f1e6', '#d9d2c0', '#ff8a3c', '#fff3dc'];
function koiGeo() {
  const parts = [], col = (g, f) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const c = f(g.attributes.position.getX(i), g.attributes.position.getY(i)); a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const body = new THREE.SphereGeometry(1, 10, 7); body.scale(0.3, 0.085, 0.1);
  parts.push(col(body, (x, y) => (y > 0.03 && x > -0.12 && x < 0.1 ? [0.2, 0.17, 0.15] : y < -0.02 ? [1, 0.96, 0.88] : [1, 1, 1])));
  const tri = (a, b, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); return col(g, () => [1, 0.86, 0.7]); };
  parts.push(tri([-0.26, 0, 0], [-0.52, 0.13, 0], [-0.52, -0.13, 0]));                 // cauda
  parts.push(tri([-0.02, 0.07, 0], [-0.2, 0.17, 0], [-0.22, 0.06, 0]));                // nadadeira dorsal
  for (const s of [-1, 1]) parts.push(tri([0.1, -0.03, s * 0.07], [-0.02, -0.07, s * 0.2], [-0.07, -0.03, s * 0.09])); // peitorais
  const flat = parts.map(g => { const n = g.index ? g.toNonIndexed() : g; if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); if (!n.attributes.normal) n.computeVertexNormals(); return n; });
  const merged = mergeGeometries(flat, false); flat.forEach(q => q.dispose());
  return merged;
}
const koiMat = () => mat('jp-koi', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12, side: THREE.DoubleSide }));
let _koiGeo = null;

registerPrimitive('pack:koi', {
  label: 'Carpas (koi)', category: 'Japão', icon: '🐟', collider: 'none', hidden: true, defaults: { rx: 1.8, rz: 3.4, n: 7, seed: 1 },
  build: p => {
    const n = Math.max(1, Math.min(16, Math.round(+p.n || 7))), rr = rng(((p.seed | 0) || 1) * 131 + 7), rx = +p.rx || 1.8, rz = +p.rz || 3.4;
    const fish = [];
    for (let i = 0; i < n; i++) fish.push({ k: 0.45 + rr() * 0.55, w: (0.16 + rr() * 0.2) * (rr() < 0.5 ? -1 : 1), ph: rr() * 6.283, y: -0.2 - rr() * 0.14, s: 0.85 + rr() * 0.5, wob: rr() * 6.283 });
    if (!_koiGeo) { _koiGeo = koiGeo(); _koiGeo.userData.shared = true; }
    const im = new THREE.InstancedMesh(_koiGeo, koiMat(), n);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; im.raycast = () => { };
    im.userData.noPick = true;
    fish.forEach((f, i) => im.setColorAt(i, new THREE.Color(KOI[Math.floor(rr() * KOI.length) % KOI.length])));
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    const d = new THREE.Object3D();
    const place = t => {
      for (let i = 0; i < n; i++) {
        const f = fish[i], a = f.ph + f.w * t, ca = Math.cos(a), sa = Math.sin(a), x = rx * f.k * ca, z = rz * f.k * sa;
        const vx = -rx * f.k * sa * f.w, vz = rz * f.k * ca * f.w;
        d.position.set(x, f.y + Math.sin(t * 0.7 + f.wob) * 0.03, z);
        d.rotation.set(Math.sin(t * 5 + f.wob) * 0.05, Math.atan2(-vz, vx) + Math.sin(t * 6 + f.wob) * 0.1, 0);
        d.scale.setScalar(f.s);
        d.updateMatrix(); im.setMatrixAt(i, d.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
    };
    place(0);
    const g = new THREE.Group(); g.add(im); g.userData.animated = true;
    return { object: g, tick: (dt, t) => place(Number.isFinite(t) ? t : performance.now() / 1000), dispose: () => im.dispose() };
  },
});

// ------------------------------------------------------------------ shoji âmbar
registerPrimitive('pack:shoji-glow', {
  label: 'Brilho âmbar das janelas (shoji)', category: 'Japão', icon: '🏮', collider: 'none', hidden: true, defaults: { w: [], color: '#ffb25a', intensity: 0.55 },
  build: p => {
    const list = Array.isArray(p.w) ? p.w : [], gp = [], gi = [], lp = [], li = [];
    const quad = (P, I, a, b, c, d) => { const n = P.length / 3; P.push(...a, ...b, ...c, ...d); I.push(n, n + 1, n + 2, n, n + 2, n + 3); };
    for (const [ax, az, bx, bz, y0, y1] of list) {
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, tx = dx / L, tz = dz / L, nx = tz, nz = -tx, m = 0.05, h = y1 - y0;
      const A = [ax + tx * m, az + tz * m], B = [bx - tx * m, bz - tz * m], ya = y0 + m, yb = y1 - m;
      for (const o of [-0.05, 0.05]) quad(gp, gi, [A[0] + nx * o, ya, A[1] + nz * o], [B[0] + nx * o, ya, B[1] + nz * o], [B[0] + nx * o, yb, B[1] + nz * o], [A[0] + nx * o, yb, A[1] + nz * o]);
      // treliça (kōshi): moldura + 3 montantes + 2 travessas, tudo no plano da parede
      const bar = (u0, v0, u1, v1) => { const p0 = [ax + tx * L * u0, az + tz * L * u0], p1 = [ax + tx * L * u1, az + tz * L * u1]; quad(lp, li, [p0[0], y0 + h * v0, p0[1]], [p1[0], y0 + h * v0, p1[1]], [p1[0], y0 + h * v1, p1[1]], [p0[0], y0 + h * v1, p0[1]]); };
      const e = 0.03 / L, eh = 0.03 / h;
      bar(0, 0, 1, eh); bar(0, 1 - eh, 1, 1); bar(0, 0, e, 1); bar(1 - e, 0, 1, 1);
      for (const u of [0.25, 0.5, 0.75]) bar(u - e / 2, 0, u + e / 2, 1);
      for (const v of [0.34, 0.67]) bar(0, v - eh / 2, 1, v + eh / 2);
    }
    const g = new THREE.Group();
    const mk = (P, I, material, order) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); geo.computeBoundingSphere(); const m = new THREE.Mesh(geo, material); m.castShadow = false; m.receiveShadow = false; m.renderOrder = order; m.raycast = () => { }; m.userData.noPick = true; m.userData.noAO = true; g.add(m); return m; };
    const col = new THREE.Color(p.color || '#ffb25a');
    if (gp.length) mk(gp, gi, mat(`jp-shoji-g${col.getHexString()}|${p.intensity}`, () => new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: Math.min(1, Number(p.intensity) || 0.55), blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })), 2);
    if (lp.length) mk(lp, li, mat('jp-shoji-l', () => new THREE.MeshBasicMaterial({ color: '#3d2412', side: THREE.DoubleSide })), 1);
    return { object: g, dispose: () => g.traverse(o => o.geometry?.dispose?.()) };
  },
});
