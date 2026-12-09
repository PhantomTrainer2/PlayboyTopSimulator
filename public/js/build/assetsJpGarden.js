// V8 (J-A) — jardim e vila do Japão feudal: carpas (koi) nadando no lago (Meshes comuns com vcol) e brilho âmbar nas janelas de shoji.
//   pack:koi        { rx, rz, n, seed }         — carpas (Meshes com vcol, 4 padrões) em órbitas elípticas (posição calculada na CPU, sem alocar por quadro);
//                                                 posicione a entidade no centro do lago, na altura da água.
//   pack:shoji-glow { w: [[ax,az,bx,bz,y0,y1]…], color, intensity } — painéis âmbar (aditivos, o interior continua visível) + treliça
//                                                 escura de shoji em todas as janelas do mapa: 2 malhas, sem luz real.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive } from '../engine/primitives.js';
import { mat, rng, vcol, ctex, M, grp, plane, CM } from './kit3d.js';
import { mossRocks } from './assetsJpTerrain.js';

// ------------------------------------------------------------------ carpas
// V8 (J-A): Meshes comuns com o material vcol() do kit (vertexColors Standard, o MESMO programa de shader que o resto do mapa usa); a cor de cada
// carpa vem de 4 geometrias coloridas por vértice (uma por padrão), nada de InstancedMesh/ShaderMaterial (cada variante nova = vários programas).
const KOI_TINTS = [[1, 0.46, 0.12], [0.97, 0.95, 0.9], [0.95, 0.26, 0.13], [1, 0.72, 0.3]]; // laranja, branca, vermelha, amarelo-ouro
function koiGeo(tint) {
  const parts = [], col = (g, f) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const c = f(g.attributes.position.getX(i), g.attributes.position.getY(i)); a[i * 3] = c[0]; a[i * 3 + 1] = c[1]; a[i * 3 + 2] = c[2]; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const T = (c, k = 1) => [c[0] * tint[0] * k, c[1] * tint[1] * k, c[2] * tint[2] * k];
  const body = new THREE.SphereGeometry(1, 10, 7); body.scale(0.3, 0.085, 0.1);
  parts.push(col(body, (x, y) => (y > 0.03 && x > -0.12 && x < 0.1 ? [0.2, 0.17, 0.15] : y < -0.02 ? T([1, 0.96, 0.88]) : T([1, 1, 1]))));
  // barbatanas: dois triângulos com sentidos opostos (visíveis dos dois lados com o material de uma face só); normais calculadas
  const tri = (a, b, c) => { for (const q of [[a, b, c], [a, c, b]]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...q[0], ...q[1], ...q[2]], 3)); parts.push(col(g, () => T([1, 0.86, 0.7]))); } };
  tri([-0.26, 0, 0], [-0.52, 0.13, 0], [-0.52, -0.13, 0]);                 // cauda
  tri([-0.02, 0.07, 0], [-0.2, 0.17, 0], [-0.22, 0.06, 0]);                // nadadeira dorsal
  for (const s of [-1, 1]) tri([0.1, -0.03, s * 0.07], [-0.02, -0.07, s * 0.2], [-0.07, -0.03, s * 0.09]); // peitorais
  const flat = parts.map(g => { const n = g.index ? g.toNonIndexed() : g; if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); if (!n.attributes.normal) n.computeVertexNormals(); return n; });
  const merged = mergeGeometries(flat, false); flat.forEach(q => q.dispose());
  merged.userData.shared = true;
  return merged;
}
const _koiGeos = [];

registerPrimitive('pack:koi', {
  label: 'Carpas (koi)', category: 'Japão', icon: '🐟', collider: 'none', hidden: true, defaults: { rx: 1.8, rz: 3.4, n: 7, seed: 1 },
  build: p => {
    const n = Math.max(1, Math.min(16, Math.round(+p.n || 7))), rr = rng(((p.seed | 0) || 1) * 131 + 7), rx = +p.rx || 1.8, rz = +p.rz || 3.4;
    const fish = [], g = new THREE.Group(), material = vcol(0.42, 0.12);
    for (let i = 0; i < n; i++) {
      const k = Math.floor(rr() * KOI_TINTS.length) % KOI_TINTS.length;
      if (!_koiGeos[k]) _koiGeos[k] = koiGeo(KOI_TINTS[k]);
      const m = new THREE.Mesh(_koiGeos[k], material);
      m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false; m.raycast = () => { }; m.userData.noPick = true; m.userData.noAO = true;
      g.add(m);
      fish.push({ m, k: 0.45 + rr() * 0.55, w: (0.16 + rr() * 0.2) * (rr() < 0.5 ? -1 : 1), ph: rr() * 6.283, y: -0.2 - rr() * 0.14, s: 0.85 + rr() * 0.5, wob: rr() * 6.283 });
    }
    // posição por quadro na CPU, sem alocar (só escreve position/rotation/scale dos Meshes)
    const place = t => {
      for (let i = 0; i < n; i++) {
        const f = fish[i], a = f.ph + f.w * t, ca = Math.cos(a), sa = Math.sin(a);
        const vx = -rx * f.k * sa * f.w, vz = rz * f.k * ca * f.w;
        f.m.position.set(rx * f.k * ca, f.y + Math.sin(t * 0.7 + f.wob) * 0.03, rz * f.k * sa);
        f.m.rotation.set(Math.sin(t * 5 + f.wob) * 0.05, Math.atan2(-vz, vx) + Math.sin(t * 6 + f.wob) * 0.1, 0);
        f.m.scale.setScalar(f.s);
      }
    };
    place(0);
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => place(Number.isFinite(t) ? t : performance.now() / 1000) };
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
    if (lp.length) { // V8: treliça com cor por vértice (marrom escuro) e cópia espelhada (vértices próprios, triângulos invertidos) para valer dos dois lados com o vcol() de uma face só (programa já existente)
      const n = lp.length / 3, P2 = lp.concat(lp), I2 = li.slice();
      for (let i = 0; i < li.length; i += 3) I2.push(li[i] + n, li[i + 2] + n, li[i + 1] + n);
      const m = mk(P2, I2, vcol(0.9, 0), 1);
      m.geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 2 * 3 }, (_, i) => [0.24, 0.14, 0.07][i % 3]), 3));
      m.geometry.computeVertexNormals();
    }
    return { object: g, dispose: () => g.traverse(o => o.geometry?.dispose?.()) };
  },
});

// ------------------------------------------------------------------ jardim de pedras (karesansui)
// V8 (J-A): cascalho RASTELADO. Uma textura de canvas só (cacheada por proporção) com as linhas do ancinho e anéis concêntricos em volta de 3 pedras
// (a posição delas é normalizada, então vale para qualquer tamanho), num plano com MeshStandard de mapa simples (o mesmo programa do zen-garden
// antigo), borda de pedra em vertex-color e 3 pedras musgosas (vcol). Nenhum programa de shader novo.
const KARE_ROCKS = [[0.27, 0.42, 0.62], [0.35, 0.6, 0.34], [0.74, 0.58, 0.48]]; // [u, v, tamanho em metros]
function rakeTex(aspect) {
  const W = 1024, H = Math.round(W / aspect);
  return ctex(`karesansui${aspect.toFixed(2)}`, W, H, (c, w, h) => {
    const r = rng(41);
    const speck = () => { for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${150 + r() * 80},${146 + r() * 80},${136 + r() * 80},.55)`; c.fillRect(r() * w, r() * h, 2, 2); } };
    c.fillStyle = '#d3cdbf'; c.fillRect(0, 0, w, h); speck();
    // linhas retas do ancinho (sulco escuro + crista clara logo abaixo)
    const groove = (path) => { c.strokeStyle = 'rgba(96,90,78,.62)'; c.lineWidth = 3.4; path(0); c.stroke(); c.strokeStyle = 'rgba(240,236,224,.55)'; c.lineWidth = 2.2; path(4.2); c.stroke(); };
    for (let y = 10; y < h; y += 15) groove(o => { c.beginPath(); c.moveTo(0, y + o); c.lineTo(w, y + o); });
    // anéis em volta de cada pedra: limpa o disco e desenha círculos concêntricos (elipse corrigida pela proporção do canvas)
    const pxPerM = w / 6.4;
    for (const [u, v, s] of KARE_ROCKS) {
      const cx = u * w, cy = v * h, R0 = s * pxPerM * 0.8, Rmax = R0 + 6 * 15;
      c.save(); c.beginPath(); c.arc(cx, cy, Rmax + 6, 0, 6.2832); c.clip();
      c.fillStyle = '#d3cdbf'; c.fillRect(cx - Rmax - 8, cy - Rmax - 8, 2 * Rmax + 16, 2 * Rmax + 16); speck();
      for (let rr = R0 + 6; rr <= Rmax; rr += 15) groove(o => { c.beginPath(); c.arc(cx, cy, rr + o, 0, 6.2832); });
      c.fillStyle = 'rgba(70,84,50,.5)'; c.beginPath(); c.arc(cx, cy, R0 * 0.75, 0, 6.2832); c.fill();
      c.restore();
    }
  }, { srgb: true });
}
registerPrimitive('pack:karesansui', {
  label: 'Jardim de pedras (karesansui)', category: 'Japão', icon: '🪨', collider: 'none', surface: 'gravel', defaults: { w: 6.4, d: 4.4 },
  build: p => {
    const g = grp(), w = Math.max(2, Math.min(14, +p.w || 6.4)), d = Math.max(2, Math.min(10, +p.d || 4.4)), aspect = Math.round(w / d * 20) / 20;
    const m = mat(`kare-gravel${aspect.toFixed(2)}`, () => new THREE.MeshStandardMaterial({ map: rakeTex(aspect), roughness: 1 }));
    M(g, plane(w, d), m, 0, 0.03, 0, -Math.PI / 2).receiveShadow = true;
    CM(g, `kareedge${w}|${d}`, (add, k) => { k.box(w + 0.3, 0.09, 0.14, '#5a5650', 0, 0, -d / 2 - 0.07); k.box(w + 0.3, 0.09, 0.14, '#5a5650', 0, 0, d / 2 + 0.07); k.box(0.14, 0.09, d, '#5a5650', -w / 2 - 0.07, 0, 0); k.box(0.14, 0.09, d, '#5a5650', w / 2 + 0.07, 0, 0); }, 0.9);
    g.add(mossRocks(KARE_ROCKS.map(([u, v, s]) => [(u - 0.5) * w, (v - 0.5) * d, s]), ((p.seed | 0) || 5)));
    return g;
  },
});
