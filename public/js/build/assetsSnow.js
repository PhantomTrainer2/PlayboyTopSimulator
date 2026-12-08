// V8 (J-A, mapa 4) — neve do Japão feudal no inverno: capas de neve sobre telhados (de duas e quatro águas, espelhando engine/architecture.js
// buildRoof), torii e lanternas de pedra, e poças congeladas (gelo roughness 0.1). UM conjunto por região: todas as peças viram 2 malhas
// (neve e gelo) fundidas — sem 1 desenho por telhado. O pagode e o castelo têm a capa própria (param snow nas peças deles).
// pack:snow-set { items }: itens são arrays curtos:
//   ['r', x, y, z, ry, w, d, h, ov, hip]  telhado (mesmos parâmetros da entidade roof; hip 1 = quatro águas, 0 = duas águas)
//   ['t', x, y, z, ry, w, h]               torii (largura e altura como pack:torii)
//   ['l', x, y, z]                         lanterna de pedra (tōrō)
//   ['i', x, z, raio, semente]             poça congelada
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { mat } from './kit3d.js';
import { Buf, snowMat, smoothNoise } from './assetsPagoda.js';

const W = [1, 1, 1];
const iceMat = () => mat('jp-ice', () => new THREE.MeshStandardMaterial({ color: '#bcd9e9', roughness: 0.1, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));

/** Quadrilátero P0 P1 (beiral) → P3 P2 (cumeeira) em grade, elevado por `lift`; testa vertical no beiral. */
function snowFacet(buf, V, P0, P1, P2, P3, lift, skirt) {
  const len = Math.max(Math.hypot(P1[0] - P0[0], P1[2] - P0[2]), Math.hypot(P2[0] - P3[0], P2[2] - P3[2])), nu = Math.max(2, Math.min(12, Math.ceil(len / 0.8))), nv = 3;
  const Q = (u, v) => { const a = [P0[0] + (P1[0] - P0[0]) * u, P0[1] + (P1[1] - P0[1]) * u, P0[2] + (P1[2] - P0[2]) * u], b = [P3[0] + (P2[0] - P3[0]) * u, P3[1] + (P2[1] - P3[1]) * u, P3[2] + (P2[2] - P3[2]) * u]; return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, a[2] + (b[2] - a[2]) * v]; };
  const idx = [];
  for (let j = 0; j <= nv; j++) {
    const row = [];
    for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = Q(u, v), t = lift(p[0], p[2], v); row.push(V(p[0], p[1] + t, p[2], u * len / 1.5, v * 2, W)); }
    idx.push(row);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) buf.quad(idx[j][i], idx[j][i + 1], idx[j + 1][i + 1], idx[j + 1][i], [0, 1, 0]);
  if (!skirt) return;
  for (let i = 0; i < nu; i++) { // testa de neve pendurada no beiral
    const a = Q(i / nu, 0), b = Q((i + 1) / nu, 0), la = lift(a[0], a[2], 0), lb = lift(b[0], b[2], 0);
    const dx = P1[0] - P0[0], dz = P1[2] - P0[2], l = Math.hypot(dx, dz) || 1, out = [dz / l, 0, -dx / l];
    const q0 = V(a[0], a[1] + la, a[2], 0, 0, W), q1 = V(b[0], b[1] + lb, b[2], 0, 0, W), q2 = V(b[0], b[1] + lb - 0.13, b[2], 0, 0, W), q3 = V(a[0], a[1] + la - 0.13, a[2], 0, 0, W);
    buf.quad(q0, q1, q2, q3, out); buf.quad(q0, q1, q2, q3, [-out[0], 0, -out[2]]);
  }
}
const lumpy = (seed, k = 1) => (x, z, v) => (0.1 + 0.07 * smoothNoise(x * 1.3 + seed, z * 1.3) + 0.04 * (1 - v)) * k;

function roofSnow(buf, [x, y, z, ry, w0, d0, h0, ov0, hip]) {
  let w = Math.max(0.5, w0), d = Math.max(0.5, d0);
  const swap = d > w, ov = Math.max(0, ov0 ?? 0.4);
  if (swap) [w, d] = [d, w];
  const h = Math.max(0.1, h0 ?? Math.min(w, d) * 0.4), L = w / 2 + ov, H = d / 2 + ov, drop = h * ov / (d / 2), ye = -drop, rl = hip ? Math.max(0, (w - d) / 2) : L;
  const phi = ry + (swap ? Math.PI / 2 : 0), c = Math.cos(phi), s = Math.sin(phi);
  const V = (lx, ly, lz, u, v, col) => buf.v(x + lx * c + lz * s, y + ly, z - lx * s + lz * c, u, v, col);
  const seed = (x * 7 + z * 3) % 50, lf = lumpy(seed);
  // pontos de cada água em coordenadas locais (cumeeira ao longo de X); a elevação usa o ponto no mundo para o ruído ser contínuo
  const wl = (fx, fy, fz) => [fx, fy, fz];
  const lift = (lx, lz, v) => lf(x + lx * c + lz * s, z - lx * s + lz * c, v);
  snowFacet(buf, V, wl(-L, ye, H), wl(L, ye, H), wl(rl, h, 0), wl(-rl, h, 0), lift, true);
  snowFacet(buf, V, wl(L, ye, -H), wl(-L, ye, -H), wl(-rl, h, 0), wl(rl, h, 0), lift, true);
  if (hip) {
    snowFacet(buf, V, wl(-L, ye, -H), wl(-L, ye, H), wl(-rl, h, 0), wl(-rl, h, 0), lift, true);
    snowFacet(buf, V, wl(L, ye, H), wl(L, ye, -H), wl(rl, h, 0), wl(rl, h, 0), lift, true);
  }
}

/** Neve na viga curva do topo do torii (kasagi) e no shimaki. w, h = parâmetros do pack:torii. */
function toriiSnow(buf, [x, y, z, ry, w, h]) {
  const c = Math.cos(ry), s = Math.sin(ry), V = (lx, ly, lz, u, v, col) => buf.v(x + lx * c + lz * s, y + ly, z - lx * s + lz * c, u, v, col);
  const half = w / 2 + 0.55, n = 16, seed = (x * 5 + z) % 40;
  const strip = (y0, curve, zh, k) => {
    const rows = [];
    for (let i = 0; i <= n; i++) {
      const lx = -half + 2 * half * i / n, cv = curve ? Math.pow(Math.abs(lx) / (w / 2 + 0.6), 2) * 0.32 : 0, lump = 0.03 * smoothNoise(lx * 2.2 + seed, 0.5);
      const top = y0 + cv + 0.07 * k + lump;
      rows.push([V(lx, top - 0.06, -zh, i * 0.2, 0, W), V(lx, top + 0.04 * k, 0, i * 0.2, 0.5, W), V(lx, top - 0.06, zh, i * 0.2, 1, W)]);
    }
    for (let i = 0; i < n; i++) { buf.quad(rows[i][0], rows[i + 1][0], rows[i + 1][1], rows[i][1], [0, 1, 0]); buf.quad(rows[i][1], rows[i + 1][1], rows[i + 1][2], rows[i][2], [0, 1, 0]); }
  };
  strip(h - 0.05, true, 0.27, 1.4);       // kasagi (topo: h−0,16 + 0,22/2 ≈ h−0,05)
  strip(h - 0.29, false, 0.22, 1.0);      // shimaki
}

/** Capa cônica na tampa da lanterna de pedra (cone de raio 0,46 a 1,43 m). */
function lanternSnow(buf, [x, y, z]) {
  const n = 10, ring = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; ring.push(buf.v(x + Math.cos(a) * 0.42, y + 1.5, z + Math.sin(a) * 0.42, i * 0.1, 0, W)); }
  const top = buf.v(x, y + 1.78, z, 0.5, 1, W);
  for (let i = 0; i < n; i++) buf.tri(ring[i], ring[(i + 1) % n], top, [0, 1, 0]);
  const ring2 = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; ring2.push(buf.v(x + Math.cos(a) * 0.42, y + 1.42, z + Math.sin(a) * 0.42, i * 0.1, 0, W)); }
  for (let i = 0; i < n; i++) buf.quad(ring[i], ring[(i + 1) % n], ring2[(i + 1) % n], ring2[i], [Math.cos((i + 0.5) / n * Math.PI * 2), 0, Math.sin((i + 0.5) / n * Math.PI * 2)]);
}

/** Poça congelada: leque de 18 triângulos com borda irregular, quase rente ao chão. */
function iceBlob(buf, [x, z, r, sd]) {
  const n = 18, cen = buf.v(x, 0.04, z, 0.5, 0.5, W), ring = [];
  for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, k = 0.7 + 0.5 * smoothNoise(Math.cos(a) * 1.4 + sd, Math.sin(a) * 1.4 + sd * 0.3); ring.push(buf.v(x + Math.cos(a) * r * k * 1.25, 0.035, z + Math.sin(a) * r * k * 0.85, 0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5, W)); }
  for (let i = 0; i < n; i++) buf.tri(cen, ring[i], ring[(i + 1) % n], [0, 1, 0]);
}

registerPrimitive('pack:snow-set', {
  label: 'Neve (telhados, torii, lanternas) e gelo', category: 'Japão', icon: '❄️', collider: 'none', hidden: true, defaults: { items: [] },
  build: p => {
    const g = new THREE.Group(), snow = new Buf(), ice = new Buf();
    for (const it of (Array.isArray(p.items) ? p.items : [])) {
      switch (it[0]) {
        case 'r': roofSnow(snow, it.slice(1)); break;
        case 't': toriiSnow(snow, it.slice(1)); break;
        case 'l': lanternSnow(snow, it.slice(1)); break;
        case 'i': iceBlob(ice, it.slice(1)); break;
        default: break;
      }
    }
    if (snow.i.length) { const m = new THREE.Mesh(snow.geometry(), snowMat()); m.castShadow = false; m.receiveShadow = true; m.userData.noPick = true; g.add(m); }
    if (ice.i.length) { const m = new THREE.Mesh(ice.geometry(), iceMat()); m.castShadow = false; m.receiveShadow = true; m.renderOrder = 1; m.userData.noPick = true; g.add(m); }
    return { object: g, dispose: () => g.traverse(o => o.geometry?.dispose?.()) };
  },
});
