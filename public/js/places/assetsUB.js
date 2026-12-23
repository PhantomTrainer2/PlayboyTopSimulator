// V8 (U-B, 6.1 / 6.2) — objetos novos dos prédios modernos e estabelecimentos: marquise de fachada, balizadores, jardineiras,
// palmeiras em floreira, lousa de calçada, cordões, pórtico e fonte da biblioteca, contrafortes e portal da igreja, vitrine
// refrigerada do açougue, azulejos brilhantes (roughness 0,15), ofertas na vitrine, pórtico/doca/letreiro/carrinhos/estacionamento
// do supermercado, domo, pele de vidro, ACM e telões do shopping. Cada um = UMA malha fundida de cor por vértice (1 desenho) +, se tem
// luz própria, UMA malha emissiva HDR (build/glowKit.js). Registrados por mods/buildingsU.js; ocupação em UB_FOOTPRINTS
// (registerFootprints ao importar este arquivo: importado por build/establishments.js).
import * as THREE from 'three';
import { PI, grp, CM, M, mat, box, cyl, ctex, std, plane, basinSegments } from '../build/kit3d.js';
import { GM, glowPlane } from '../build/glowKit.js';
import { registerFootprints } from '../engine/generators.js';
import { leafStrip, twigCluster, patch, grid, prng, shade } from '../build/plantKit.js';
import { addPlants, swayMat, fitPlants, bloom } from '../build/stallGoods3d.js';

export const UB_DEFS = {};
const def = (id, d) => { UB_DEFS[id] = { category: 'Prédios', collider: 'none', defaults: {}, ...d }; };

const GRAN = '#8d8f93', GRAN_D = '#6f7378', STEEL = '#aab0b7', DARK = '#2b2f33', CONCRETE = '#c9c6bf';
const wm = (key, mk) => mat(key, mk);
/** Triângulo/polígono extrudado (frontões, arcos): shape 2D em (x, y), profundidade em z. */
const extr = (pts, depth) => { const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }); };

// ------------------------------------------------------------------ plantas (V9 4.1)
/** Jardineira: torrões, moitas de folhas largas, flores nas cores da peça e folhas caindo pela borda. */
function planterPlants(out, sway, w, d, flowers) {
  const R = prng(Math.round(w * 100) + 7), n = Math.max(2, Math.round(w / 0.4)), y = 0.54, green = ['#3f8a3f', '#2f6e35', '#4a9a48'];
  for (let i = 0; i < 14; i++) {
    const x = (R() - 0.5) * (w - 0.16), z = (R() - 0.5) * (d - 0.14), s = 0.018 + R() * 0.018;
    patch(out, [[x, y + s * 0.8, z], [x + s, y - 0.004, z + s * 0.3], [x - s * 0.6, y - 0.004, z + s], [x - s * 0.5, y - 0.004, z - s]], [[0, 2, 1], [0, 3, 2], [0, 1, 3]], shade('#4a3526', 0.8 + R() * 0.6), { up: [0, 1, 0] });
  }
  const from = out.pos.length / 3;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (i + 0.5) * w / n;
    for (let q = 0; q < 7; q++) leafStrip(out, { base: [x + (R() - 0.5) * 0.16, y - 0.01, (R() - 0.5) * d * 0.4], yaw: q * PI * 2 / 7 + R(), el: 0.85 + R() * 0.55, len: 0.33 + R() * 0.2, width: 0.13 + R() * 0.04, droop: 0.9 + R() * 0.6, segs: 3, color: shade(green[(i + q) % 3], 0.9 + R() * 0.2), dark: 0.3 });
    for (let q = 0; q < 3; q++) bloom(out, ['daisy', 'buttercup', 'cosmos'][(i + q) % 3], q === 1 ? '#ffd23f' : flowers, x + (q - 1) * 0.11 + (R() - 0.5) * 0.05, y, (R() - 0.5) * d * 0.5, R() * PI * 2, 1.05 + R() * 0.4, [(q - 1) * 0.03, (R() - 0.5) * 0.08], 2.1);
  }
  sway(from, y, 0.5);
  for (let i = 0; i < 8; i++) {
    const front = i % 2 ? 1 : -1, x = ((i + 0.5) / 8 - 0.5) * (w - 0.12);
    leafStrip(out, { base: [x, y + 0.01, front * (d / 2 - 0.02)], yaw: front * PI / 2 + (R() - 0.5) * 0.8, el: 0.65, len: 0.18 + R() * 0.12, width: 0.085, droop: 2.3, segs: 3, cols: 2, color: shade(green[i % 3], 1.1), dark: 0.1 });
  }
  fitPlants(out, 0, { y0: y, top: 1.084, x: [-(w / 2 + 0.045), w / 2 + 0.075], z: [-(d / 2 + 0.03), d / 2 + 0.055] });
}
/** Palmeira: tronco anelado levemente curvo e 11 folhas pinadas (raque curva + 14 pares de folíolos). */
function palmPlant(out, sway, H) {
  const R = prng(Math.round(H * 100) + 3), y0 = 0.55, top = H - 0.25, span = top - y0;
  // um gomo por cicatriz de folha: estreito embaixo, aberto e claro na beirada de cima
  for (let i = 0; i < 13; i++) {
    const ring = (t, k) => { const r = (0.145 - 0.05 * t) * k, cx = 0.18 * Math.pow(t, 1.6); return Array.from({ length: 8 }, (_, j) => { const g = -j / 8 * PI * 2; return [cx + Math.cos(g) * r, y0 + span * t, Math.sin(g) * r]; }); };
    grid(out, [ring(Math.max(0, i / 13 - 0.025), 0.9), ring((i + 1) / 13, 1.12)], [Array(8).fill(shade('#7a5a3a', 0.72)), Array(8).fill(shade('#7a5a3a', 1.12))], { closed: true });
  }
  patch(out, [[0.18, top + 0.02, 0], ...Array.from({ length: 8 }, (_, j) => [0.18 + Math.cos(j / 8 * PI * 2) * 0.106, top, Math.sin(j / 8 * PI * 2) * 0.106])], Array.from({ length: 8 }, (_, j) => [0, 1 + j, 1 + (j + 1) % 8]), shade('#7a5a3a', 0.8), { up: [0, 1, 0] });   // tampa do tronco
  sway(0, y0, span);
  const crown = [0.18, top, 0], from = out.pos.length / 3;
  for (let j = 0; j < 11; j++) {
    const yaw = j / 11 * PI * 2 + (R() - 0.5) * 0.3, len = 1.55 + R() * 0.25, el = [0.95, 0.6, 0.25][j % 3], droop = 1.35 + R() * 0.45;
    const c = Math.cos(yaw), s = Math.sin(yaw), side = [-s, 0, c], col = j % 2 ? '#2f8a3a' : '#3d9d45', pts = [crown];
    for (let i = 0; i < 6; i++) { const e = el - droop * Math.pow((i + 0.5) / 6, 1.3), q = pts[i]; pts.push([q[0] + Math.cos(e) * c * len / 6, q[1] + Math.sin(e) * len / 6, q[2] + Math.cos(e) * s * len / 6]); }
    const at = t => { const f = t * 6, i = Math.min(5, f | 0), u = f - i; return pts[i].map((v, k) => v + (pts[i + 1][k] - v) * u); };
    // raque em fita afilada
    const P = [], T = [];
    for (let i = 0; i < 6; i++) { const hw = 0.022 * (1 - i / 7), q = pts[i]; P.push([q[0] - side[0] * hw, q[1], q[2] - side[2] * hw], [q[0] + side[0] * hw, q[1], q[2] + side[2] * hw]); }
    P.push(pts[6]);
    for (let i = 0; i < 5; i++) T.push([i * 2, i * 2 + 1, i * 2 + 2], [i * 2 + 1, i * 2 + 3, i * 2 + 2]);
    T.push([10, 11, 12]);
    patch(out, P, T, shade('#6a8a34', 1), { both: true, up: [0, 1, 0] });
    for (let i = 0; i < 14; i++) {
      const t = 0.1 + 0.86 * i / 14, a = at(t), b = at(t + 0.07), l = 0.42 * Math.sin(PI * (0.14 + 0.72 * t)) + 0.05;
      for (const sd of [-1, 1]) {
        const tip = [a[0] + side[0] * sd * l * 0.78 + c * l * 0.5, a[1] - l * (0.2 + R() * 0.2), a[2] + side[2] * sd * l * 0.78 + s * l * 0.5];
        patch(out, [a, b, tip], [[0, 1, 2]], [shade(col, 0.68), shade(col, 0.9), shade(col, 1.2 + R() * 0.2)], { both: true, up: [0, 1, 0] });
      }
    }
  }
  // bainhas secas em volta do olho da palmeira
  for (let j = 0; j < 6; j++) leafStrip(out, { base: [crown[0], crown[1] - 0.12, 0], yaw: j * PI / 3, el: 1.15, len: 0.3, width: 0.11, droop: 0.6, segs: 2, color: '#5a4028', tip: '#8a7440', dark: 0.1 });
  // a copa anda junto com o alto do tronco; as pontas andam um pouco mais
  for (let i = from; i < out.pos.length / 3; i++) { out.uv[i * 2] = 1 + 0.22 * Math.min(1, Math.hypot(out.pos[i * 3] - crown[0], out.pos[i * 3 + 2]) / 1.5); out.uv[i * 2 + 1] = 100 + span; }
  fitPlants(out, 0, { y0, top: H + 0.025, x: [-1.14, 1.313], z: [-1.25, 1.384] });
}
/** Vaso da escada: arbusto de raminhos e folhas (sem bola). */
function vaseShrub(out, sway, x, z, side) {
  const y = 1.205;
  patch(out, [[x, y + 0.025, z], ...Array.from({ length: 8 }, (_, j) => [x + Math.cos(j / 8 * PI * 2) * 0.22, y, z + Math.sin(j / 8 * PI * 2) * 0.22])], Array.from({ length: 8 }, (_, j) => [0, 1 + (j + 1) % 8, 1 + j]), '#3a2a1e', { up: [0, 1, 0] });
  const from = out.pos.length / 3, colors = ['#3f7f3f', '#356b36', '#4f9048'];
  twigCluster(out, { at: [x, y + 0.02, z], r: 0.19, n: 5, leaves: 5, leafLen: 0.14, leafW: 0.095, colors, up: 0.35, seed: 11 + side });
  twigCluster(out, { at: [x, y + 0.09, z], r: 0.16, n: 4, leaves: 5, leafLen: 0.13, leafW: 0.09, colors, up: 0.9, seed: 23 + side });
  for (let q = 0; q < 6; q++) leafStrip(out, { base: [x, y + 0.03, z], yaw: q * PI / 3 + side, el: 0.75, len: 0.34, width: 0.13, droop: 1.7, segs: 3, cols: 2, color: colors[q % 3], dark: 0.2 });
  sway(from, y, 0.3);
  fitPlants(out, 0, { y0: y, top: 1.51, x: [-0.25, 0.25], z: [-0.25, 0.25], cx: x, cz: z });
}

// ------------------------------------------------------------------ fachada / calçada
/** Marquise de concreto/aço sobre a entrada, com tirantes e faixa de LED na borda. Origem: parede (z = 0), y = chão. */
def('facade-marquise', {
  label: 'Marquise de fachada', icon: '⛱️', defaults: { w: 6, d: 2.4, h: 3.2, color: '#cfd3d8', led: '#fff2d0' },
  build: p => {
    const g = grp(), w = Math.max(2, +p.w || 6), d = Math.max(1, +p.d || 2.4), h = Math.max(2.4, +p.h || 3.2);
    CM(g, `ub-marq${w},${d},${h},${p.color}`, (add, k) => {
      k.box(w, 0.2, d, p.color, 0, h, d / 2);
      k.box(w + 0.1, 0.1, 0.12, DARK, 0, h - 0.1, d);        // viga de borda
      k.box(w, 0.3, 0.08, DARK, 0, h + 0.2, 0.04);          // fixação na parede
      for (const x of [-w / 2 + 0.35, w / 2 - 0.35]) { k.rod([x, h + 0.9, 0.04], [x, h + 0.2, d - 0.25], 0.025, STEEL); k.box(0.1, 0.1, 0.1, STEEL, x, h + 0.88, 0.06); }
    }, 0.5, 0.35);
    GM(g, `ub-marqled${w},${d},${h},${p.led}`, (add, k) => { k.box(w - 0.3, 0.04, 0.05, p.led, 0, h - 0.17, d - 0.02); }, 3.2);
    return g;
  },
});
/** Fileira de balizadores (bollards) de aço com faixa refletiva. Origem: primeiro balizador; alinhados em +x. */
def('bollard-row', {
  label: 'Balizadores', icon: '🚧', defaults: { n: 5, gap: 1.3 },
  build: p => {
    const g = grp(), n = Math.max(1, Math.min(14, +p.n || 5)), gap = +p.gap || 1.3;
    CM(g, `ub-boll${n},${gap}`, (add, k) => {
      for (let i = 0; i < n; i++) {
        const x = i * gap;
        k.cyl(0.085, 0.085, 0.95, '#9aa0a6', x, 0, 0, 12); k.sph(0.085, '#aab0b7', x, 0.95, 0, 1, 0.7, 1, 12, 6);
        k.cyl(0.09, 0.09, 0.14, '#f2c230', x, 0.62, 0, 12); k.cyl(0.14, 0.14, 0.04, '#5b6168', x, 0, 0, 12);
      }
    }, 0.45, 0.7);
    return g;
  },
});
/** Jardineira retangular com arbustos e flores. Origem: centro da base. */
def('planter-box', {
  label: 'Jardineira', icon: '🪴', collider: 'box', defaults: { w: 1.6, d: 0.55, color: '#5a3d2b', flowers: '#ff5d8f' },
  build: p => {
    const g = grp(), w = Math.max(0.6, +p.w || 1.6), d = Math.max(0.35, +p.d || 0.55);
    CM(g, `ub-plb${w},${d},${p.color},${p.flowers}`, (add, k) => {
      k.box(w, 0.5, d, p.color, 0, 0, 0); k.box(w + 0.06, 0.05, d + 0.06, '#3a2a1e', 0, 0.5, 0); k.box(w - 0.1, 0.04, d - 0.1, '#2e2118', 0, 0.5, 0);
      addPlants(add, (out, sway) => planterPlants(out, sway, w, d, p.flowers));
    }, 0.9).material = swayMat(0.9, 0, 'under');
    return g;
  },
});
/** Palmeira em floreira (shopping). Origem: centro da base. */
def('palm-planter', {
  label: 'Palmeira em floreira', icon: '🌴', collider: 'box', defaults: { h: 3.6, r: 0.7 },
  build: p => {
    const g = grp(), H = Math.max(2, +p.h || 3.6), r = Math.max(0.4, +p.r || 0.7);
    CM(g, `ub-palm${H},${r}`, (add, k) => {
      k.cyl(r, r * 0.92, 0.55, '#d9d6cf', 0, 0, 0, 20); k.cyl(r * 0.88, r * 0.88, 0.04, '#3a2a1e', 0, 0.55, 0, 20); k.cyl(r + 0.05, r + 0.05, 0.06, '#b9b5ac', 0, 0.5, 0, 20);
      addPlants(add, (out, sway) => palmPlant(out, sway, H));
    }, 0.85).material = swayMat(0.85, 0, 'pot');
    return g;
  },
});
/** Lousa de calçada (cavalete em A) com o prato do dia. Origem: centro da base. */
def('a-board', {
  label: 'Lousa de calçada', icon: '🪧', defaults: { text: 'PRATO DO DIA', sub: 'R$ 39,90' },
  build: p => {
    const g = grp(), t1 = String(p.text || 'PRATO DO DIA').slice(0, 16), t2 = String(p.sub || '').slice(0, 16);
    CM(g, 'ub-aboard', (add, k) => {
      k.box(0.07, 1.0, 0.05, '#4a3220', -0.3, 0, 0.1, 0, 0.18); k.box(0.07, 1.0, 0.05, '#4a3220', 0.3, 0, 0.1, 0, 0.18);
      k.box(0.07, 1.0, 0.05, '#4a3220', -0.3, 0, -0.1, 0, -0.18); k.box(0.07, 1.0, 0.05, '#4a3220', 0.3, 0, -0.1, 0, -0.18);
      k.box(0.7, 0.04, 0.04, '#4a3220', 0, 0.35, 0);
    }, 0.8);
    const tex = ctex(`ub-ab:${t1}:${t2}`, 256, 256, (c, w, h) => {
      c.fillStyle = '#23282b'; c.fillRect(0, 0, w, h); c.strokeStyle = '#d9c9a0'; c.lineWidth = 6; c.strokeRect(8, 8, w - 16, h - 16);
      c.fillStyle = '#f4efe0'; c.font = 'bold 38px sans-serif'; c.textAlign = 'center'; c.fillText(t1, w / 2, 100, w - 36);
      c.font = 'italic 34px serif'; c.fillStyle = '#ffd88a'; c.fillText(t2, w / 2, 160, w - 36); c.fillStyle = '#9fd3ff'; c.fillRect(60, 190, 136, 4);
    });
    for (const s of [-1, 1]) { const m = M(g, plane(0.62, 0.62), mat('ub-abm' + tex.uuid, () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })), 0, 0.62, s * 0.075); m.rotation.set(-s * 0.17, s < 0 ? PI : 0, 0); m.castShadow = false; }
    return g;
  },
});
/** Cordões de isolamento (postes cromados + corda) — área externa do restaurante. Origem: primeiro poste; segue em +x. */
def('rope-stanchions', {
  label: 'Cordões e postes', icon: '〰️', defaults: { n: 4, gap: 1.5, rope: '#7a1420' },
  build: p => {
    const g = grp(), n = Math.max(2, Math.min(10, +p.n || 4)), gap = +p.gap || 1.5;
    CM(g, `ub-rope${n},${gap},${p.rope}`, (add, k) => {
      for (let i = 0; i < n; i++) {
        const x = i * gap;
        k.cyl(0.18, 0.2, 0.04, '#c9ced6', x, 0, 0, 14); k.cyl(0.035, 0.035, 0.95, '#c9ced6', x, 0.04, 0, 8); k.sph(0.065, '#d8c27a', x, 1.0, 0, 1, 1, 1, 8, 6);
        if (i < n - 1) { const x2 = x + gap; for (let s = 0; s < 6; s++) { const t0 = s / 6, t1 = (s + 1) / 6, sag = t => -Math.sin(t * PI) * 0.16; k.rod([x + (x2 - x) * t0, 0.92 + sag(t0), 0], [x + (x2 - x) * t1, 0.92 + sag(t1), 0], 0.022, p.rope, 5); } }
      }
    }, 0.5, 0.6);
    return g;
  },
});

// ------------------------------------------------------------------ biblioteca
/** Pórtico neoclássico: colunatas, entablamento e frontão triangular com friso. Origem: parede (z = 0), centro; projeta-se +z. */
def('lib-portico', {
  label: 'Pórtico neoclássico', icon: '🏛️', defaults: { w: 9, h: 5.4, d: 2.8, cols: 6 },
  build: p => {
    const g = grp(), w = Math.max(5, +p.w || 9), h = Math.max(3.6, +p.h || 5.4), d = Math.max(1.8, +p.d || 2.8), n = Math.max(4, Math.min(10, (+p.cols || 6) | 0));
    CM(g, `ub-portico${w},${h},${d},${n}`, (add, k) => {
      const col = '#e9e5dc', col2 = '#d4cfc3', x0 = -w / 2 + 0.55;
      // degraus de base (largos e rasos — a porta da frente fica no nível do piso)
      for (let s = 0; s < 3; s++) k.box(w + 0.8 - s * 0.3, 0.025 + 0.004 * s, d - 0.25 * s, GRAN, 0, 0, (d + 0.4 - s * 0.25) / 2 - 0.05 + s * 0.02);
      for (let i = 0; i < n; i++) {
        const x = x0 + i * (w - 1.1) / (n - 1), z = d - 0.5;
        k.box(0.7, 0.18, 0.7, col2, x, 0.04, z); k.cyl(0.26, 0.31, h - 0.9, col, x, 0.22, z, 16); k.box(0.74, 0.16, 0.74, col2, x, h - 0.68, z);
        k.cyl(0.42, 0.28, 0.2, col, x, h - 0.52, z, 12);
        for (let f = 0; f < 5; f++) { const an = f / 5 * PI * 2; k.box(0.05, h - 1.2, 0.05, '#cfc9bd', x + Math.cos(an) * 0.255, 0.42, z + Math.sin(an) * 0.255); } // caneluras
      }
      k.box(w + 0.5, 0.34, d + 0.2, col, 0, h - 0.34, d / 2); // arquitrave/friso
      k.box(w + 0.7, 0.14, d + 0.3, col2, 0, h, d / 2);
      add(extr([[-w / 2 - 0.35, 0], [w / 2 + 0.35, 0], [0, 1.25]], d + 0.3), '#e4dfd4', 0, h + 0.14, -0.15, 0, 0, 0, 1, 1, 1); // frontão
      add(extr([[-w / 2 + 0.2, 0.1], [w / 2 - 0.2, 0.1], [0, 1.0]], d + 0.34), '#bdb6a6', 0, h + 0.2, -0.17, 0, 0, 0, 1, 1, 1);
      k.box(w - 0.4, 0.1, 0.06, '#b7ad98', 0, h - 0.48, d + 0.12); // friso
    }, 0.8);
    return g;
  },
});
/** Escadaria de granito: degraus largos e rasos ao longo da fachada + muretas laterais com vasos. Origem: parede, centro; projeta-se +z. */
def('lib-stairs', {
  label: 'Escadaria de granito', icon: '🪜', defaults: { w: 8, n: 5 },
  build: p => {
    const g = grp(), w = Math.max(3, +p.w || 8), n = Math.max(3, Math.min(8, (+p.n | 0) || 5));
    CM(g, `ub-stairs${w},${n}`, (add, k) => {
      for (let s = 0; s < n; s++) { const z = 1.8 - s * 0.36; k.box(w, 0.03 + 0.012 * (s + 1), 0.36, s % 2 ? GRAN : '#9a9ca0', 0, 0, z + 0.9); k.box(w, 0.012, 0.03, '#d7d9dc', 0, 0.035 + 0.012 * (s + 1), z + 0.74); }
      for (const sx of [-1, 1]) { k.box(0.5, 0.55, n * 0.36 + 0.5, GRAN_D, sx * (w / 2 + 0.25), 0, (n * 0.36 + 0.5) / 2 + 0.05); k.box(0.6, 0.1, n * 0.36 + 0.6, GRAN, sx * (w / 2 + 0.25), 0.55, (n * 0.36 + 0.5) / 2 + 0.05);
        k.lathe([[0, 0], [0.22, 0], [0.28, 0.2], [0.18, 0.4], [0.24, 0.55], [0, 0.55]], '#9b8f84', sx * (w / 2 + 0.25), 0.65, 0.5, 14);
        addPlants(add, (out, sway) => vaseShrub(out, sway, sx * (w / 2 + 0.25), 0.5, sx)); }
    }, 0.55, 0.05).material = swayMat(0.55, 0.05, 'under');
    return g;
  },
});
/** V8 (6.2/3, P6): pódio de granito sob a biblioteca (o prédio sobe até a altura do pódio; o patamar da frente leva à porta).
 *  Origem: centro do prédio, y = piso do térreo (o pódio desce `h` até o chão). Frente = +z; o patamar sai `dl` m da fachada. */
def('lib-podium', {
  label: 'Pódio de granito', icon: '🏛️', defaults: { w: 15, d: 13.5, h: 0.9, dl: 3.0 },
  build: p => {
    const g = grp(), w = Math.max(6, +p.w || 15), d = Math.max(6, +p.d || 13.5), h = Math.max(0.3, Math.min(1.8, +p.h || 0.9)), dl = Math.max(1, +p.dl || 3);
    CM(g, `ub-podium${w},${d},${h},${dl}`, (add, k) => {
      const zc = (dl - 0.2) / 2, dd = d + 0.2 + dl;
      k.box(w + 0.4, h, dd, GRAN, 0, -h, zc);                                  // corpo
      k.box(w + 0.62, Math.min(0.28, h * 0.4), dd + 0.22, GRAN_D, 0, -h, zc + 0.11); // embasamento (rodapé mais escuro)
      k.box(w + 0.5, 0.07, dd + 0.1, '#b9bbbf', 0, -0.07, zc + 0.05);          // cimalha (borda clara no alto)
      // juntas de assentamento (frisos escuros) na face da frente, para não parecer um bloco liso
      for (let y = -h + 0.3; y < -0.12; y += 0.3) { k.box(w + 0.42, 0.012, 0.02, '#5d6166', 0, y, dl + d / 2 + 0.005); }
    }, 0.7);
    return g;
  },
});
/** V8 (6.2/3, P6): escadaria monumental de granito — `n` degraus (cada um `h / n` de altura), largura `w`, muretas laterais
 *  inclinadas com friso, pedestais com urnas no pé. Origem: centro da escada (z = 0 no meio dos degraus); o topo (patamar, y = 0)
 *  fica em z = −(n−1)·tread/2 e o chão (y = −h) em z = +(n−1)·tread/2 + tread; frente = +z. Os degraus são maciços até o chão
 *  (a malha é chão para os tokens, como as demais escadas). */
def('lib-grand-stairs', {
  label: 'Escadaria monumental de granito', icon: '🪜', defaults: { w: 11, n: 6, tread: 0.32, h: 0.9 },
  build: p => {
    const g = grp(), w = Math.max(3, Math.min(14, +p.w || 11)), n = Math.max(3, Math.min(12, (+p.n | 0) || 6)), t = Math.max(0.22, Math.min(0.6, +p.tread || 0.32)), H = Math.max(0.3, Math.min(1.8, +p.h || 0.9));
    const r = H / n, run = (n - 1) * t, zc = run / 2;
    CM(g, `ub-gstairs${w},${n},${t},${H}`, (add, k) => {
      for (let s = 0; s < n - 1; s++) {
        const top = -(s + 1) * r, z0 = s * t - zc;
        k.box(w, top + H, t, s % 2 ? GRAN : '#9a9ca0', 0, -H, z0 + t / 2);        // degrau maciço até o chão
        k.box(w + 0.04, 0.02, 0.05, '#d7d9dc', 0, top - 0.02, z0 + t - 0.02);       // quina clara
      }
      k.box(w + 0.5, 0.02, 0.45, '#9a9ca0', 0, -H, run / 2 + t / 2 + 0.2);           // soleira no chão
      const m = r / t, topY = z => 0.62 - m * (z + zc);                              // muretas: 0,62 m acima da linha dos degraus
      const za = -0.2 - zc, zb = run + 0.3 - zc;
      const cheek = pts => extr(pts, 0.56);
      const body = cheek([[za, -H], [zb, -H], [zb, topY(zb)], [za, topY(za)]]);
      const cap = cheek([[za - 0.03, topY(za)], [zb + 0.03, topY(zb)], [zb + 0.03, topY(zb) + 0.07], [za - 0.03, topY(za) + 0.07]]);
      for (const sx of [-1, 1]) {
        const x = sx * (w / 2 + 0.28);
        add(body, GRAN_D, x + 0.28, 0, 0, 0, -PI / 2, 0);
        add(cap, '#b9bbbf', x + 0.33, 0, 0, 0, -PI / 2, 0, 1, 1, 0.66 / 0.56); // friso um pouco mais largo que a mureta
        const pz = run + 0.05 - zc;                                                   // pedestal no pé da mureta
        k.box(0.62, 1.0, 0.62, GRAN, x, -H, pz); k.box(0.76, 0.09, 0.76, '#b9bbbf', x, -H + 1.0, pz); k.box(0.7, 0.14, 0.7, GRAN_D, x, -H, pz);
        k.lathe([[0, 0], [0.2, 0], [0.3, 0.2], [0.2, 0.45], [0.28, 0.6], [0.22, 0.7], [0, 0.7]], '#9b8f84', x, -H + 1.09, pz, 14);
        k.sph(0.09, '#6f7378', x, -H + 1.86, pz, 1, 1, 1, 8, 6);
      }
      body.dispose(); cap.dispose();
    }, 0.7);
    return g;
  },
});
/** Fonte com estátua: bacia circular, pedestal, figura em bronze e jatos. Origem: centro da base. */
def('lib-fountain', {
  label: 'Fonte com estátua', icon: '⛲', collider: 'box', defaults: { r: 1.6 },
  ownBox: true, segments: (e, root) => { const r = Math.max(1, +e.params?.r || 1.6); return basinSegments(e, root, { rimR: r + 0.05, rimTop: 0.5, rimT: 0.2, colR: 0.55, colTop: 2.1 }); }, // V9 (2.2b)
  build: p => {
    const g = grp(), r = Math.max(1, +p.r || 1.6);
    CM(g, `ub-fount${r}`, (add, k) => {
      k.lathe([[0, 0], [r, 0], [r + 0.08, 0.1], [r + 0.2, 0.45], [r - 0.05, 0.5], [r - 0.12, 0.3], [0, 0.28]], '#a8a49b', 0, 0, 0, 28);
      k.cyl(0.3, 0.42, 0.7, '#b7b1a5', 0, 0.28, 0, 14); k.cyl(0.55, 0.3, 0.12, '#b7b1a5', 0, 0.98, 0, 16);
      // estátua (leitor): corpo, cabeça, livro
      k.cyl(0.14, 0.2, 0.75, '#6e5a3c', 0, 1.1, 0, 10); k.sph(0.12, '#7a6642', 0, 1.95, 0, 1, 1.1, 1, 8, 6); k.box(0.28, 0.04, 0.2, '#4a3a22', 0, 1.62, 0.16, 0, -0.5);
      k.box(0.08, 0.5, 0.08, '#6e5a3c', 0.17, 1.35, 0.08, 0, -0.6);
    }, 0.55, 0.3);
    // espelho d'água translúcido e jato
    const w = M(g, cyl(r - 0.1, r - 0.1, 0.02, 28), mat('ub-water', () => new THREE.MeshStandardMaterial({ color: '#7fb6d4', roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.7 })), 0, 0.38, 0); w.castShadow = false;
    const j = M(g, cyl(0.02, 0.1, 0.55, 8), mat('ub-jet', () => new THREE.MeshStandardMaterial({ color: '#cfe9f5', transparent: true, opacity: 0.45, roughness: 0.1 })), 0, 0.72, 0.5); j.castShadow = false;
    return g;
  },
});
/** Abajur verde de leitura (luminária de banqueiro): base de latão + cúpula verde acesa. Origem: base; apoia no tampo (y do tampo). */
def('lib-lamp', {
  label: 'Abajur verde', icon: '💡', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'ub-liblamp', (add, k) => { k.cyl(0.1, 0.12, 0.03, '#b08a3a', 0, 0, 0, 12); k.cyl(0.015, 0.015, 0.3, '#b08a3a', 0, 0.03, 0, 6); k.box(0.07, 0.025, 0.04, '#b08a3a', 0, 0.3, 0); }, 0.35, 0.8);
    GM(g, 'ub-liblampg', (add, k) => { k.box(0.34, 0.07, 0.16, '#3fbf74', 0, 0.3, 0.02, 0, 0.12); k.box(0.34, 0.05, 0.02, '#ffd88a', 0, 0.28, 0.1); }, 1.8);
    return g;
  },
});
/** Carrinho de devolução de livros: dois andares de prateleira com livros, rodinhas e puxador. Origem: centro, no chão. */
def('lib-cart', {
  label: 'Carrinho de devolução', icon: '📚', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'ub-libcart', (add, k) => {
      for (const [x, z] of [[-0.4, -0.2], [0.4, -0.2], [-0.4, 0.2], [0.4, 0.2]]) { k.cyl(0.04, 0.04, 0.05, '#222', x, 0, z, 8); k.box(0.04, 0.78, 0.04, '#6a4a2a', x, 0.05, z); }
      for (const y of [0.18, 0.5]) k.box(0.95, 0.04, 0.5, '#8a5a2b', 0, y, 0);
      k.box(0.95, 0.04, 0.5, '#8a5a2b', 0, 0.83, 0); k.box(0.04, 0.2, 0.5, '#8a5a2b', -0.45, 0.83, 0); k.box(0.04, 0.2, 0.5, '#8a5a2b', 0.45, 0.83, 0);
      k.rod([0.48, 0.9, 0], [0.62, 1.0, 0], 0.02, STEEL); k.box(0.04, 0.04, 0.5, STEEL, 0.62, 1.0, 0);
      const cols = ['#8c3a2a', '#2f5d8c', '#3a7a4a', '#c9a227', '#6a3a7a', '#d8d0bf'];
      for (const [y, n] of [[0.22, 9], [0.54, 8], [0.87, 7]]) for (let i = 0; i < n; i++) k.box(0.07, 0.2 + (i % 3) * 0.02, 0.28, cols[(i * 5 + y * 10 | 0) % 6], -0.4 + i * (0.8 / n), y, 0.05 - (i % 2) * 0.04);
    }, 0.7);
    return g;
  },
});
/** Estante alta com iluminação quente de LED (2700 K) sob cada prateleira. Origem: encosto na parede, chão. */
def('lib-shelf-tall', {
  label: 'Estante alta iluminada', icon: '📚', collider: 'box', defaults: { w: 1.6 },
  build: p => {
    const g = grp(), w = Math.max(0.8, +p.w || 1.6);
    CM(g, `ub-shtall${w}`, (add, k) => {
      k.box(w, 2.7, 0.04, '#3a2a1e', 0, 0, -0.2); for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) k.box(0.04, 2.7, 0.42, '#4a3524', x, 0, 0);
      const cols = ['#8c3a2a', '#2f5d8c', '#3a7a4a', '#c9a227', '#6a3a7a', '#d8d0bf', '#b5651d'];
      for (let r = 0; r < 6; r++) {
        const y = 0.1 + r * 0.44; k.box(w - 0.04, 0.035, 0.4, '#4a3524', 0, y, 0);
        let x = -w / 2 + 0.07, i = 0;
        while (x < w / 2 - 0.1) { const bw = 0.035 + ((i * 7 + r * 3) % 5) * 0.012, bh = 0.26 + ((i * 3 + r) % 4) * 0.03; k.box(bw, bh, 0.26, cols[(i * 3 + r * 5) % 7], x + bw / 2, y + 0.035, -0.02); x += bw + 0.004; i++; }
      }
      k.box(w, 0.06, 0.45, '#4a3524', 0, 2.7, 0);
    }, 0.8);
    GM(g, `ub-shtallg${w}`, (add, k) => { for (let r = 0; r < 6; r++) k.box(w - 0.1, 0.012, 0.03, '#ffbd6e', 0, 0.1 + r * 0.44 - 0.012, 0.17); }, 2.2);
    return g;
  },
});

// ------------------------------------------------------------------ igreja
/** Contraforte de pedra escalonado (3 degraus) com capa inclinada. Origem: face da parede (z = 0), projeta-se +z. */
def('church-buttress', {
  label: 'Contraforte', icon: '🧱', defaults: { h: 4.6, color: '#b8b1a4' },
  build: p => {
    const g = grp(), h = Math.max(2.5, +p.h || 4.6);
    CM(g, `ub-butt${h},${p.color}`, (add, k) => {
      k.box(0.9, h * 0.5, 0.62, p.color, 0, 0, 0.31); k.box(0.78, h * 0.28, 0.44, p.color, 0, h * 0.5, 0.22); k.box(0.66, h * 0.17, 0.26, p.color, 0, h * 0.78, 0.13);
      add(extr([[-0.33, 0], [0.33, 0], [0.33, 0.12], [-0.33, 0.12]], 0.28), '#9a948a', 0, h * 0.95, 0, 0, 0, 0, 1, 1, 1);
      k.box(0.96, 0.08, 0.66, '#9a948a', 0, h * 0.5, 0.31); k.box(0.84, 0.08, 0.48, '#9a948a', 0, h * 0.78, 0.22);
    }, 0.9);
    return g;
  },
});
/** Portal em arco ogival em volta da porta: aduelas de pedra, tímpano e colunelas. Origem: parede, centro da porta; projeta-se +z. */
def('church-portal', {
  label: 'Portal em arco', icon: '⛪', defaults: { w: 2.4, h: 3.6, color: '#c9c2b4' },
  build: p => {
    const g = grp(), w = Math.max(1.6, +p.w || 2.4), h = Math.max(2.6, +p.h || 3.6);
    CM(g, `ub-portal${w},${h},${p.color}`, (add, k) => {
      const t = 0.34, iw = w / 2, rise = Math.max(0.8, h - 2.0), N = 10;
      // arco ogival (dois arcos de circunferência que se encontram no alto): metade esquerda; a direita é o espelho
      const arc = (hw, yy, rs) => Array.from({ length: N + 1 }, (_, i) => { const ph = PI - (i / N) * (PI / 3); return [hw + 2 * hw * Math.cos(ph), yy + 2 * hw * Math.sin(ph) * (rs / (1.732 * hw))]; });
      const outer = arc(iw + t, 2.0, rise + t * 0.6), inner = arc(iw, 2.0, rise).reverse();
      add(extr([...outer, ...inner], 0.5), p.color, 0, 0, 0, 0, 0, 0, 1, 1, 1);
      add(extr([...outer, ...inner], 0.5), p.color, 0, 0, 0.5, 0, PI, 0, 1, 1, 1);
      for (const s of [-1, 1]) { k.box(t, 2.0, 0.5, p.color, s * (iw + t / 2), 0, 0.25); for (const j of [0.3, 0.6, 0.9]) k.cyl(0.07, 0.07, 1.8, '#d8d2c4', s * (iw - 0.04 + j * 0.0), 0.1, 0.52 + j * 0.0, 8); }
      k.box(w + 2 * t + 0.3, 0.14, 0.62, '#a39b8e', 0, 2.0 - 0.02, 0.3); // imposta
      k.box(0.16, 0.16, 0.16, '#a39b8e', 0, h + t * 0.6 + 0.05, 0.25); k.box(0.08, 0.5, 0.08, '#d8a93c', 0, h + t * 0.6 + 0.2, 0.25); k.box(0.32, 0.08, 0.08, '#d8a93c', 0, h + t * 0.6 + 0.48, 0.25); // cruzeta no topo
    }, 0.9);
    return g;
  },
});

// ------------------------------------------------------------------ açougue / mercadinho / restaurante
/** Painel de azulejos brancos brilhantes (roughness 0,15) para parede. Origem: encosto na parede, centro da base; w × h. */
def('wall-tiles', {
  label: 'Azulejos brilhantes', icon: '⬜', defaults: { w: 3, h: 1.6, color: '#f4f6f6', accent: '#c0352d' },
  build: p => {
    const g = grp(), w = Math.max(0.6, +p.w || 3), h = Math.max(0.6, +p.h || 1.6);
    const tex = ctex(`ub-tiles${p.color}${p.accent}`, 256, 256, (c, tw, th) => {
      c.fillStyle = p.color; c.fillRect(0, 0, tw, th); c.strokeStyle = 'rgba(120,130,135,0.55)'; c.lineWidth = 3;
      for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * tw / 8, 0); c.lineTo(i * tw / 8, th); c.stroke(); c.beginPath(); c.moveTo(0, i * th / 8); c.lineTo(tw, i * th / 8); c.stroke(); }
      for (let i = 0; i < 8; i++) { const gr = c.createLinearGradient(i * 32, 0, i * 32 + 32, 32); gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(i * 32 + 2, (i % 8) * 32 + 2, 28, 28); }
    });
    const m = M(g, box(w, h, 0.025), mat(`ub-tilem${w},${h},${p.color}`, () => { const t = tex.clone(); t.repeat.set(w, h); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.15, metalness: 0.05 }); }), 0, h / 2, 0.0125);
    m.castShadow = false;
    CM(g, `ub-tilef${w},${p.accent}`, (add, k) => { k.box(w, 0.06, 0.04, p.accent, 0, h - 0.03, 0.03); k.box(w, 0.05, 0.04, p.accent, 0, 0, 0.03); }, 0.4);
    return g;
  },
});
/** Vitrine refrigerada do açougue: caixa inox, vidro curvo e faixa de luz rosada sobre os cortes. Origem: centro, no chão; frente em +z. */
def('butcher-case', {
  label: 'Vitrine refrigerada de carnes', icon: '🥩', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'ub-bcase', (add, k) => {
      k.box(1.9, 0.78, 0.86, '#c7ccd2', 0, 0, 0); k.box(1.92, 0.05, 0.88, '#e9edf0', 0, 0.78, 0); k.box(1.9, 0.1, 0.9, '#8a9098', 0, 0, 0);
      k.box(1.84, 0.1, 0.8, '#f1ecec', 0, 0.8, 0); // bandeja
      const cuts = ['#b3262e', '#d9506a', '#8f1d28', '#c43e52', '#e8a0a8', '#7a1520'];
      for (let i = 0; i < 8; i++) { k.box(0.17, 0.07, 0.3, cuts[i % 6], -0.74 + i * 0.21, 0.88, 0.12 - (i % 2) * 0.12); k.box(0.17, 0.05, 0.12, '#f4e4d8', -0.74 + i * 0.21, 0.93, 0.18); }
      for (const x of [-0.93, 0.93]) k.box(0.04, 0.55, 0.8, '#aab0b7', x, 0.8, 0);
      k.box(1.9, 0.04, 0.8, '#aab0b7', 0, 1.34, 0);
    }, 0.35, 0.5);
    GM(g, 'ub-bcaseg', (add, k) => { k.box(1.8, 0.03, 0.12, '#ff9fb4', 0, 1.3, 0.3); k.box(1.8, 0.03, 0.12, '#ff9fb4', 0, 1.3, -0.1); }, 2.6);
    M(g, box(1.84, 0.5, 0.03), mat('ub-bglass', () => new THREE.MeshStandardMaterial({ color: '#cfeaf2', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.22, depthWrite: false })), 0, 1.08, 0.42).castShadow = false;
    return g;
  },
});
/** Ofertas coladas na vitrine: cartazes coloridos com preço (2 × 3). Origem: centro da vitrine; frente em +z. */
def('window-offers', {
  label: 'Ofertas na vitrine', icon: '🏷️', defaults: { w: 1.4, h: 1.0, y: 1.5 },
  build: p => {
    const g = grp(), w = Math.max(0.6, +p.w || 1.4), h = Math.max(0.5, +p.h || 1.0);
    const tex = ctex('ub-offers', 256, 192, (c, tw, th) => {
      const labels = [['LEITE', '4,99', '#ffe14a'], ['PÃO', '0,79', '#ff6b4a'], ['OFERTA', '-30%', '#3ad15a'], ['CERVEJA', '3,49', '#4ac3ff'], ['ARROZ', '19,90', '#ffb347'], ['FRUTAS', '5,99', '#ff7ac8']];
      c.clearRect(0, 0, tw, th);
      labels.forEach(([t, pr, col], i) => { const x = (i % 3) * 85 + 4, y = Math.floor(i / 3) * 94 + 4; c.fillStyle = col; c.fillRect(x, y, 78, 86); c.fillStyle = '#111'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.fillText(t, x + 39, y + 22); c.font = 'bold 26px sans-serif'; c.fillStyle = '#c1121f'; c.fillText(pr, x + 39, y + 62, 72); });
    });
    const m = M(g, plane(w, h), mat('ub-offm', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, transparent: true, side: THREE.DoubleSide })), 0, +p.y || 1.5, 0.02); m.castShadow = false;
    return g;
  },
});

// ------------------------------------------------------------------ supermercado
/** Pórtico de vidro e aço sobre a entrada (cobertura transparente com pilares) — as portas automáticas ficam na parede. Origem: parede, centro. */
def('super-portico', {
  label: 'Pórtico de vidro', icon: '🚪', defaults: { w: 7, d: 3.2, h: 3.8 },
  build: p => {
    const g = grp(), w = Math.max(3, +p.w || 7), d = Math.max(1.5, +p.d || 3.2), h = Math.max(2.8, +p.h || 3.8);
    CM(g, `ub-sport${w},${d},${h}`, (add, k) => {
      for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) { k.box(0.16, h, 0.16, '#6b7179', x, 0, d - 0.1); k.box(0.2, 0.2, 0.2, '#4a4f55', x, 0, d - 0.1); }
      k.box(w, 0.16, 0.16, '#4a4f55', 0, h, d - 0.1); k.box(w, 0.1, 0.12, '#4a4f55', 0, h, 0.06);
      for (let i = 0; i <= 6; i++) k.box(0.05, 0.08, d, '#4a4f55', -w / 2 + i * w / 6, h + 0.02, d / 2);
      k.box(w, 0.4, 0.06, '#2b3a55', 0, h + 0.1, d - 0.02); // testeira
    }, 0.4, 0.6);
    const gl = M(g, box(w - 0.1, 0.05, d - 0.1), mat('ub-sglass', () => new THREE.MeshStandardMaterial({ color: '#b9d8e8', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.35, depthWrite: false })), 0, h + 0.06, d / 2); gl.castShadow = false;
    GM(g, `ub-sportg${w},${h}`, (add, k) => { k.box(w - 0.3, 0.04, 0.05, '#bfe6ff', 0, h - 0.1, d - 0.12); }, 3);
    return g;
  },
});
/** Doca de carga: plataforma elevada com 2 portas de enrolar, para-choques e rampa. Origem: parede lateral; projeta-se +z (girar). */
def('super-dock', {
  label: 'Doca de carga', icon: '🚛', defaults: { w: 8 },
  build: p => {
    const g = grp(), w = Math.max(4, +p.w || 8);
    CM(g, `ub-dock${w}`, (add, k) => {
      k.box(w, 1.1, 0.9, CONCRETE, 0, 0, 0.45); k.box(w, 0.06, 0.95, '#9d9a92', 0, 1.1, 0.47);
      for (let i = 0; i < 2; i++) { const x = (i - 0.5) * w * 0.5; k.box(2.8, 2.9, 0.08, '#8e949b', x, 1.15, 0.04); for (let s = 0; s < 14; s++) k.box(2.7, 0.025, 0.02, '#6f757c', x, 1.25 + s * 0.2, 0.1); k.box(0.1, 3.0, 0.14, '#f2c230', x - 1.45, 1.1, 0.07); k.box(0.1, 3.0, 0.14, '#f2c230', x + 1.45, 1.1, 0.07); k.box(2.8, 0.2, 0.2, '#f2c230', x, 4.1, 0.1); }
      for (let i = 0; i < 4; i++) k.box(0.4, 0.3, 0.14, '#1d1f22', -w / 2 + 0.8 + i * (w - 1.6) / 3, 0.35, 0.97); // para-choques
      add(extr([[0, 0], [2.4, 0], [0, 1.1]], 1.0), '#a9a59c', w / 2 + 0.2, 0, 0.1, 0, -PI / 2, 0, 1, 1, 1);
      k.box(w + 0.4, 0.08, 1.2, '#5b6168', 0, 4.2, 0.55); // marquise de proteção
    }, 0.85);
    return g;
  },
});
/** Letreiro grande de cobertura: caixa luminosa com texto emissivo (HDR) e moldura. Origem: centro da base (no teto), frente +z. */
def('bld-bigsign', {
  label: 'Letreiro grande', icon: '🪧', defaults: { text: 'SUPERMERCADO', w: 9, h: 1.7, bg: '#0b3d91', color: '#ffd23f', y: 0 },
  build: p => {
    const g = grp(), w = Math.max(2, +p.w || 9), h = Math.max(0.6, +p.h || 1.7), text = String(p.text || 'LOJA').slice(0, 22);
    CM(g, `ub-bsign${w},${h}`, (add, k) => { k.box(w + 0.2, h + 0.2, 0.34, '#1d1f22', 0, 0.4, 0); for (const x of [-w / 2 + 0.5, w / 2 - 0.5]) k.box(0.18, 0.5, 0.18, '#5b6168', x, 0, -0.04); }, 0.6, 0.4);
    const tex = ctex(`ub-bs:${text}:${p.color}:${p.bg}`, 1024, Math.round(1024 * h / w), (c, tw, th) => {
      c.fillStyle = p.bg; c.fillRect(0, 0, tw, th); c.fillStyle = p.color; c.textAlign = 'center'; c.textBaseline = 'middle';
      let fs = Math.round(th * 0.62); do { c.font = `bold ${fs}px sans-serif`; fs -= 6; } while (c.measureText(text).width > tw * 0.92 && fs > 20);
      c.shadowColor = p.color; c.shadowBlur = 16; c.fillText(text, tw / 2, th / 2 + 4);
    });
    glowPlane(g, w, h, tex, 2.7, 0, 0.5 + h / 2 - 0.1, 0.18);
    return g;
  },
});
/** Fila de carrinhos aninhados (6). Origem: ponta de trás, no chão; cresce em +z. */
def('cart-nest', {
  label: 'Carrinhos aninhados', icon: '🛒', collider: 'box', defaults: { n: 6 },
  build: p => {
    const g = grp(), n = Math.max(2, Math.min(10, +p.n || 6));
    CM(g, `ub-cartn${n}`, (add, k) => {
      for (let i = 0; i < n; i++) {
        const z = i * 0.27, y = 0.02 + i * 0.012;
        k.box(0.55, 0.03, 0.9, '#9aa0a6', 0, y + 0.18, z); k.box(0.55, 0.02, 0.9, '#c9ced6', 0, y + 0.55, z);
        for (const x of [-0.27, 0.27]) { k.box(0.02, 0.38, 0.9, '#aab0b7', x, y + 0.2, z); }
        k.box(0.5, 0.025, 0.025, '#d62828', 0, y + 0.9, z - 0.38); // puxador
      }
      for (const [x, z] of [[-0.25, 0.1], [0.25, 0.1], [-0.25, n * 0.27 + 0.2], [0.25, n * 0.27 + 0.2]]) k.cyl(0.04, 0.04, 0.04, '#222', x, 0, z, 8);
      k.box(0.6, 0.05, 0.06, '#d62828', 0, 0.1, n * 0.27 + 0.45); k.box(0.05, 0.95, 0.05, '#aab0b7', -0.26, 0.05, n * 0.27 + 0.35); k.box(0.05, 0.95, 0.05, '#aab0b7', 0.26, 0.05, n * 0.27 + 0.35);
    }, 0.4, 0.7);
    return g;
  },
});
/** Estacionamento demarcado: asfalto com vagas pintadas, setas, vagas PCD e calços. Origem: centro, topo do piso em y = 0. */
def('parking-lot', {
  label: 'Estacionamento demarcado', icon: '🅿️', defaults: { w: 12, d: 18, bays: 4 },
  build: p => {
    const g = grp(), w = Math.max(6, +p.w || 12), d = Math.max(8, +p.d || 18), bays = Math.max(2, Math.min(8, (+p.bays | 0) || 4));
    M(g, box(w, 0.04, d), std('#3d4044', 0.95), 0, -0.02, 0).castShadow = false;
    CM(g, `ub-lot${w},${d},${bays}`, (add, k) => {
      const bw = 2.6, rows = Math.max(1, Math.floor((d - 2) / bw)), xs = [-w / 2 + 2.6, w / 2 - 2.6];
      for (const sx of [-1, 1]) for (let r = 0; r <= rows; r++) { k.box(w * 0.4, 0.006, 0.1, '#e8e8e8', sx * (w / 2 - w * 0.2 - 0.3), 0, -d / 2 + 1 + r * bw); }
      for (const sx of [-1, 1]) for (let r = 0; r < rows; r++) { k.box(0.5, 0.05, 0.14, '#6b6e72', sx * (w / 2 - 0.7), 0, -d / 2 + 1 + (r + 0.5) * bw); }
      k.box(0.2, 0.006, d - 1.4, '#f2c230', 0, 0, 0); // eixo
      k.box(1.0, 0.007, 0.14, '#e8e8e8', 0, 0, -d / 2 + 2.5); k.box(0.14, 0.007, 1.0, '#e8e8e8', 0.4, 0, -d / 2 + 2.5); // seta simples
      k.box(1.1, 0.008, 1.7, '#2a6fc2', -w / 2 + 1.6, 0, d / 2 - 1.8); k.box(0.12, 0.009, 0.8, '#e8e8e8', -w / 2 + 1.6, 0, d / 2 - 1.8); k.box(0.7, 0.009, 0.12, '#e8e8e8', -w / 2 + 1.6, 0, d / 2 - 1.8); // vaga PCD
    }, 0.95);
    return g;
  },
});

// ------------------------------------------------------------------ shopping
/** Domo de vidro (cúpula skylight) sobre o átrio: anel de concreto, nervuras de aço, vidro translúcido e luz do alto. Origem: centro, no teto. */
def('mall-dome', {
  label: 'Cúpula skylight', icon: '🔮', defaults: { r: 5, h: 2.6 },
  build: p => {
    const g = grp(), r = Math.max(2, +p.r || 5), h = Math.max(1, +p.h || 2.6);
    CM(g, `ub-dome${r},${h}`, (add, k) => {
      k.cyl(r + 0.25, r + 0.3, 0.45, '#b9bec4', 0, 0, 0, 40); k.cyl(r + 0.05, r + 0.05, 0.1, '#4a4f55', 0, 0.45, 0, 40);
      for (let i = 0; i < 12; i++) { const an = i / 12 * PI * 2; let px = Math.cos(an) * r, pz = Math.sin(an) * r, py = 0.5; for (let s = 1; s <= 6; s++) { const t = s / 6, ang = t * PI / 2, qx = Math.cos(an) * r * Math.cos(ang), qz = Math.sin(an) * r * Math.cos(ang), qy = 0.5 + Math.sin(ang) * h; k.rod([px, py, pz], [qx, qy, qz], 0.045, '#4a4f55', 5); px = qx; pz = qz; py = qy; } }
      for (const t of [0.35, 0.7]) { const ang = t * PI / 2, rr = r * Math.cos(ang), yy = 0.5 + Math.sin(ang) * h; k.torus(rr, 0.03, '#4a4f55', 0, yy, 0, PI / 2); }
    }, 0.5, 0.6);
    const dm = M(g, new THREE.SphereGeometry(r, 32, 12, 0, PI * 2, 0, PI / 2).scale(1, h / r, 1), mat('ub-domeg', () => new THREE.MeshStandardMaterial({ color: '#a9d2e6', roughness: 0.06, metalness: 0.25, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })), 0, 0.5, 0); dm.castShadow = false;
    return g;
  },
});
/** Pele de vidro curva: faixa de painéis em arco com montantes de aço (fachada de entrada do shopping). Origem: parede, centro; o arco bojudo se projeta +z. */
def('mall-glass-skin', {
  label: 'Pele de vidro curva', icon: '🪟', defaults: { w: 12, h: 7, bulge: 1.8 },
  build: p => {
    const g = grp(), w = Math.max(4, +p.w || 12), h = Math.max(3, +p.h || 7), bu = Math.max(0.6, +p.bulge || 1.8);
    const R = (w * w / 4 + bu * bu) / (2 * bu), th = Math.asin(w / 2 / R), N = 14;
    CM(g, `ub-skin${w},${h},${bu}`, (add, k) => {
      for (let i = 0; i <= N; i++) { const u = -th + 2 * th * i / N, x = Math.sin(u) * R, z = (Math.cos(u) - Math.cos(th)) * R; k.box(0.07, h, 0.07, '#a3a8ae', x, 0, z); }
      for (const y of [0, 1.1, 3.3, h * 0.66, h - 0.1]) for (let i = 0; i < N; i++) { const u0 = -th + 2 * th * i / N, u1 = -th + 2 * th * (i + 1) / N; k.rod([Math.sin(u0) * R, y, (Math.cos(u0) - Math.cos(th)) * R], [Math.sin(u1) * R, y, (Math.cos(u1) - Math.cos(th)) * R], 0.04, '#a3a8ae', 5); }
    }, 0.3, 0.8);
    const geoSkin = new THREE.CylinderGeometry(R, R, h - 0.1, 28, 1, true, -th, 2 * th);
    const gm = M(g, geoSkin, mat('ub-skinglass', () => new THREE.MeshStandardMaterial({ color: '#9fc9dc', roughness: 0.06, metalness: 0.3, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide })), 0, h / 2, -R * Math.cos(th)); // o arco passa por z = 0 nas pontas e bojudo em +z
    gm.castShadow = false;
    return g;
  },
});
/** Faixa de ACM escovado (painéis de alumínio composto) para fachada: painéis com juntas e reflexo metálico. Origem: parede, centro da base. */
def('mall-acm', {
  label: 'Painéis de ACM escovado', icon: '🔳', defaults: { w: 12, h: 1.6 },
  build: p => {
    const g = grp(), w = Math.max(2, +p.w || 12), h = Math.max(0.5, +p.h || 1.6);
    const tex = ctex('ub-acm', 256, 256, (c, tw, th) => {
      c.fillStyle = '#b9bec4'; c.fillRect(0, 0, tw, th);
      for (let i = 0; i < 160; i++) { c.fillStyle = `rgba(${i % 2 ? 255 : 120},${i % 2 ? 255 : 125},${i % 2 ? 255 : 130},0.06)`; c.fillRect(0, (i * 1.6) % th, tw, 1); }
      c.fillStyle = 'rgba(40,44,50,0.7)'; c.fillRect(tw - 3, 0, 3, th); c.fillRect(0, th - 3, tw, 3);
    });
    const m = M(g, box(w, h, 0.08), mat(`ub-acmm${w},${h}`, () => { const t = tex.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / 1.2, h / 1.2); t.needsUpdate = true; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.32, metalness: 0.85 }); }), 0, h / 2, 0.04);
    m.castShadow = false;
    return g;
  },
});
/** Telão digital emissivo (publicidade): quadro preto, tela HDR com campanhas coloridas. Origem: centro da base, na parede. */
def('mall-screen', {
  label: 'Telão digital', icon: '📺', defaults: { w: 5, h: 2.8, variant: 0 },
  build: p => {
    const g = grp(), w = Math.max(1, +p.w || 5), h = Math.max(0.8, +p.h || 2.8), v = (+p.variant | 0) % 3;
    CM(g, `ub-screen${w},${h}`, (add, k) => { k.box(w + 0.16, h + 0.16, 0.14, '#101214', 0, 0, 0.07); }, 0.4, 0.3);
    const tex = ctex(`ub-scr${v}`, 512, 288, (c, tw, th) => {
      const gr = c.createLinearGradient(0, 0, tw, th);
      const pal = [['#ff006e', '#3a0ca3'], ['#00b4d8', '#023e8a'], ['#ffb703', '#d00000']][v]; gr.addColorStop(0, pal[0]); gr.addColorStop(1, pal[1]);
      c.fillStyle = gr; c.fillRect(0, 0, tw, th);
      c.fillStyle = 'rgba(255,255,255,0.9)'; c.font = 'bold 64px sans-serif'; c.textAlign = 'center'; c.fillText(['SALE', 'NOVA COLEÇÃO', 'CINEMA'][v], tw / 2, th * 0.45, tw - 40);
      c.font = 'bold 32px sans-serif'; c.fillText(['ATÉ 70% OFF', 'VERÃO 2026', 'ESTREIA HOJE'][v], tw / 2, th * 0.7, tw - 40);
      c.fillStyle = 'rgba(255,255,255,0.18)'; for (let i = 0; i < 6; i++) c.fillRect(i * 90 + 10, th - 34, 70, 14);
    });
    glowPlane(g, w, h, tex, 2.4, 0, h / 2, 0.15);
    return g;
  },
});

registerFootprints({
  'facade-marquise': [6, 2.4, 3.4, 'Marquise', 'none'], 'bollard-row': [1.3, 0.2, 0.95, 'Balizadores', 'none'], 'planter-box': [1.6, 0.55, 1.1, 'Jardineira', 'box'],
  'palm-planter': [1.5, 1.5, 3.6, 'Palmeira em floreira', 'box'], 'a-board': [0.7, 0.4, 1.0, 'Lousa de calçada', 'none'], 'rope-stanchions': [4.5, 0.4, 1.0, 'Cordões', 'none'],
  'lib-portico': [9, 2.8, 5.4, 'Pórtico', 'none'], 'lib-stairs': [8, 2.4, 0.3, 'Escadaria de granito', 'none'], 'lib-fountain': [3.6, 3.6, 2.1, 'Fonte com estátua', 'box'], 'lib-podium': [16, 17, 0.9, 'Pódio de granito', 'none'], 'lib-grand-stairs': [12.2, 2.4, 1.9, 'Escadaria monumental de granito', 'none'],
  'lib-lamp': [0.34, 0.2, 0.34, 'Abajur verde', 'none'], 'lib-cart': [1.0, 0.55, 1.0, 'Carrinho de devolução', 'box'], 'lib-shelf-tall': [1.6, 0.45, 2.7, 'Estante alta', 'box'],
  'church-buttress': [0.9, 0.62, 4.6, 'Contraforte', 'none'], 'church-portal': [3.2, 0.6, 3.6, 'Portal em arco', 'none'],
  'wall-tiles': [3, 0.05, 1.6, 'Azulejos', 'none'], 'butcher-case': [1.92, 0.92, 1.4, 'Vitrine refrigerada de carnes', 'box'], 'window-offers': [1.4, 0.04, 1.0, 'Ofertas', 'none'],
  'super-portico': [7, 3.2, 3.8, 'Pórtico de vidro', 'none'], 'super-dock': [8, 1.0, 1.1, 'Doca de carga', 'none'], 'bld-bigsign': [9, 0.4, 2.2, 'Letreiro grande', 'none'],
  'cart-nest': [0.6, 2.0, 1.0, 'Carrinhos aninhados', 'box'], 'parking-lot': [12, 18, 0, 'Estacionamento', 'none'],
  'mall-dome': [10, 10, 2.6, 'Cúpula skylight', 'none'], 'mall-glass-skin': [12, 1.8, 7, 'Pele de vidro', 'none'], 'mall-acm': [12, 0.1, 1.6, 'ACM escovado', 'none'], 'mall-screen': [5, 0.3, 2.8, 'Telão digital', 'none'],
});
