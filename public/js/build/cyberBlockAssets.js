// V7 (U, 1-2): primitivas dos lotes e telhados do cyberpunk (contêiner, caixa d'água, chaminé, tubulação, guindaste,
// casa empilhada, lona, escombros, parede destruída, antena, parabólica, heliponto, escada de incêndio, horta).
// Só no navegador (usa three via kit3d). Carregado junto com build/assetsCyber.js (ui/generatorDialog.js).
// Desempenho: geometria por cor de vértice (kit3d.CM, uma malha por peça) e materiais compartilhados.
import { registerPrimitive } from '../engine/primitives.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PI, glow, M, grp, CM, box, cyl, sph, geo, mat, rng, std, part, finishStatic } from './kit3d.js';
import { leafStrip, stem, ovalLeaf, prng, shade } from './plantKit.js';
import { addPlants, swayMat, fitPlants } from './stallGoods3d.js';
import { GM } from './glowKit.js';
import { thickSheet, span } from './assetsCyber.js';

const def = (id, d) => registerPrimitive('pack:' + id, { category: 'Cyberpunk', collider: 'box', ...d, label: d.label, icon: d.icon });
const GLOW = (c, i = 2) => glow(c, i, '#111111');

// V9 (4.1): bandejas da horta — alfaces de folha ondulada (bandejas 0, 2 e 4) e manjericão (1 e 3)
function hydroCrops(out, sway) {
  const R = prng(97), y = 0.79;
  for (let i = 0; i < 5; i++) for (const sz of [-1, 1]) {
    const x = -1.2 + i * 0.6 + (R() - 0.5) * 0.04, z = sz * 0.19 + (R() - 0.5) * 0.04, from = out.pos.length / 3;
    if (i % 2 === 0) {
      const col = i === 2 ? '#8a9e3e' : '#7ab04a';
      for (let q = 0; q < 5; q++) leafStrip(out, { base: [x, y + 0.012, z], yaw: q * PI * 0.4 + R() * 0.6, el: 0.55 + R() * 0.35, len: 0.22 + R() * 0.04, width: 0.21, droop: 0.45, fold: 0.25, wave: 0.55, segs: 3, color: shade(col, 0.9 + R() * 0.2), vein: shade(col, 1.5), dark: 0.25 });
      for (let q = 0; q < 3; q++) leafStrip(out, { base: [x, y + 0.02, z], yaw: q * PI * 0.667 + 0.4, el: 1.25, len: 0.17, width: 0.15, droop: 0.2, fold: 0.4, wave: 0.5, segs: 3, color: shade(col, 1.3), dark: 0.15 });
    } else for (let q = 0; q < 3; q++) {
      const a = q * PI * 0.667 + R(), h = 0.15 + R() * 0.08, top = [x + Math.cos(a) * 0.075, y + h, z + Math.sin(a) * 0.075];
      stem(out, { pts: [[x, y, z], top], r0: 0.007, r1: 0.004, sides: 3, color: '#4f7a34' });
      for (let l = 0; l < 5; l++) {
        const t = l < 4 ? 0.35 + l * 0.18 : 1, g = a + l * 2.2;
        ovalLeaf(out, { base: [x + (top[0] - x) * t, y + h * t, z + (top[2] - z) * t], dir: [Math.cos(g), l < 4 ? 0.25 : 0.9, Math.sin(g)], len: 0.115 + R() * 0.02, width: 0.082, color: shade('#3c9a4a', 0.9 + R() * 0.45) });
      }
    }
    sway(from, y, 0.29);
  }
  fitPlants(out, 0, { y0: y, top: 1.076, x: [-1.45, 1.45], z: [-0.52, 0.52] });
}
def('cy-container', {
  label: 'Contêiner empilhado', icon: '📦', collider: 'box', defaults: { n: 1, c: '#8a2c22' },
  build: p => {
    const g = grp(); const n = Math.max(1, Math.min(3, (p.n | 0) || 1)); const c = p.c || '#8a2c22';
    CM(g, 'cycont' + n + c, (add, k) => {
      for (let i = 0; i < n; i++) {
        const y = i * 2.6;
        k.box(6, 2.5, 2.4, c, 0, y, 0);
        for (let x = -2.4; x <= 2.41; x += 1.2) k.box(0.1, 2.52, 2.46, '#2a2d33', x, y, 0);
        k.box(5.6, 0.12, 2.5, '#2a2d33', 0, y + 2.4, 0);
      }
    }, 0.6, 0.3);
    return g;
  },
});
def('cy-hydro', {
  label: 'Horta hidropônica', icon: '🌿', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'cyhydro', (add, k) => {
      k.box(3, 0.6, 1.2, '#1d1f24', 0, 0, 0); k.box(2.8, 0.1, 0.9, '#23262d', 0, 0.6, 0);
      for (let i = 0; i < 5; i++) { const x = -1.2 + i * 0.6; k.box(0.5, 0.09, 0.82, '#3a404a', x, 0.7, 0); k.box(0.44, 0.012, 0.76, '#14241c', x, 0.785, 0); }   // V9 (4.1): 5 bandejas
      addPlants(add, hydroCrops);
    }, 0.8, 0).material = swayMat(0.8, 0, 'under');
    M(g, box(2.8, 0.05, 0.12), GLOW('#2bffb8', 1.4), 0, 0.65, 0.5);
    M(g, box(2.8, 0.05, 0.12), GLOW('#2bffb8', 1.4), 0, 0.65, -0.5);
    return g;
  },
});
def('cy-tank', {
  label: 'Caixa d’água', icon: '🛢️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'cytank', (add, k) => {
      for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) k.box(0.15, 1.2, 0.15, '#3a3d44', x, 0, z);
      k.cyl(1.0, 1.0, 1.8, '#5b6676', 0, 1.2, 0, 16);
      k.cyl(0.02, 1.0, 0.4, '#4a5260', 0, 3.0, 0, 16);
    }, 0.7, 0.4);
    return g;
  },
});
def('cy-chimney', {
  label: 'Chaminé industrial', icon: '🏭', collider: 'box', defaults: { h: 16 },
  build: p => {
    const g = grp(); const h = Math.max(6, Math.min(26, +p.h || 16));
    CM(g, 'cychim' + h, (add, k) => {
      k.cyl(0.8, 1.0, h, '#4a4038', 0, 0, 0, 14);
      for (let y = 2; y < h; y += 4) k.cyl(0.85, 0.85, 0.35, '#c8402a', 0, y, 0, 14);
    }, 0.9, 0.2);
    M(g, sph(0.14), GLOW('#ff3b1f', 3), 0, h + 0.1, 0);
    return g;
  },
});
def('cy-pipes', {
  label: 'Tubulação', icon: '🔧', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'cypipes', (add, k) => {
      for (const y of [1.0, 2.0]) k.cyl(0.12, 0.12, 4, '#5a6068', 0, y, 0, 8, PI / 2, 0);
      for (const x of [-1.6, 0, 1.6]) { k.box(0.12, 2.0, 0.12, '#3a3d44', x, 0, 0); k.box(0.3, 0.12, 0.3, '#c8a02a', x, 1.0, 0); }
    }, 0.6, 0.6);
    return g;
  },
});
def('cy-crane', {
  label: 'Guindaste de doca', icon: '🏗️', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'cycrane', (add, k) => {
      k.box(3.6, 0.6, 3.6, '#4a4d55', 0, 0, 0);
      k.box(0.5, 13, 0.5, '#d9a21b', -0.6, 0.6, 0);
      k.box(9, 0.45, 0.6, '#d9a21b', 3.8, 12.4, 0);
      k.box(2.6, 0.9, 1.4, '#2a2d33', -2.2, 11.4, 0);
      k.box(0.12, 6, 0.12, '#222222', 6.2, 6.5, 0);
    }, 0.6, 0.5);
    M(g, sph(0.16), GLOW('#ff2020', 2.5), -0.6, 13.6, 0);
    return g;
  },
});
def('cy-shack', {
  label: 'Casa empilhada', icon: '🏚️', collider: 'box', defaults: { n: 2, c: '#7a6a58' },
  build: p => {
    const g = grp(); const n = Math.max(1, Math.min(3, (p.n | 0) || 2)); const c = p.c || '#7a6a58';
    CM(g, 'cyshack' + n + c, (add, k) => {
      for (let i = 0; i < n; i++) {
        const y = i * 2.7;
        k.box(3, 2.6, 3, c, 0, y, 0);
        k.box(3.2, 0.2, 3.2, '#3a3428', 0, y + 2.6, 0, 0, 0.12 * (i % 2 ? 1 : -1));
      }
      k.box(0.5, 0.4, 0.5, '#33302b', 0.9, n * 2.7, 0.9);
    }, 0.9, 0.05);
    for (let i = 0; i < n; i++) M(g, box(0.9, 0.8, 0.06), GLOW(i % 2 ? '#ffb347' : '#ff7ad0', 1.6), 0.6, i * 2.7 + 1.2, 1.51);
    return g;
  },
});
// V9 (F7): a "lona de barraca" (4 paus e uma tábua inclinada) virou tenda dobrável: armação metálica telescópica com
// tesouras, lona impermeável com barriga, remendos, tiras refletivas, barrado, cortina enrolada atrás e 2 lâmpadas de LED.
// Mesma área (x ±1,5; z ±0,99; topo 2,84), sem colisão, `params.c` = cor da lona. 2 desenhos: corpo + emissivo.
const LONA_RIBS = [-1.5, -0.5, 0.5, 1.5], LONA_Z = 0.9892;
const lonaY = (x, z) => 2.66 - 0.18 * (z / LONA_Z) - 0.075 * Math.abs(Math.sin(PI * (x + 1.5))) * (1 - 0.45 * (z / LONA_Z) ** 2) - 0.03 * Math.sin(PI * (z / LONA_Z + 1) / 2);
/** Cor mais escura (k < 1) ou mais clara (k > 1) em #rrggbb. */
const tone = (hex, k) => { const c = new THREE.Color(hex).getHex(); return '#' + [16, 8, 0].map(b => Math.min(255, Math.round(((c >> b) & 255) * k)).toString(16).padStart(2, '0')).join(''); };
/** Barrado de tecido ao longo de x local: faixa sem espessura (as duas faces), com pregas em z e borda de baixo ondulada.
 *  top(u) = altura da costura; v0..v1 = trecho da altura (0 = barra de baixo, 1 = costura). */
function skirtBand(u0, u1, n, top, v0, v1) {
  const P = [], at = (i, v) => { const u = u0 + (u1 - u0) * i / n, h = 0.15 + 0.07 * Math.abs(Math.sin(PI * i / 4)); return [u, top(u) - (1 - v) * h, (i % 2 ? 0.014 : -0.008) * (1 - v)]; };
  for (let i = 0; i < n; i++) { const a = at(i, v0), b = at(i + 1, v0), c = at(i + 1, v1), d = at(i, v1); P.push(...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals(); g.userData.temp = true;
  return g;
}
function lonaBody(c) {
  return (add, k) => {
    const STEEL = '#8d97a5', JOINT = '#2b313b', BAND = '#dfe8ee', Z = span(-LONA_Z, LONA_Z, 6);
    for (let i = 0; i < 3; i++) add(thickSheet(span(LONA_RIBS[i], LONA_RIBS[i + 1], 4), Z, lonaY, 0.025), i === 1 ? tone(c, 0.82) : c);
    for (const x of LONA_RIBS) add(thickSheet([Math.max(-1.5, x - 0.028), Math.min(1.5, x + 0.028)], Z, (u, z) => lonaY(x, z) + 0.004, 0.008), tone(c, 0.6));   // bainhas
    // remendos costurados
    for (const [x0, x1, z0, z1, cor] of [[-1.28, -0.82, -0.25, 0.22, '#54707c'], [0.72, 1.18, -0.72, -0.34, '#8f887a'], [-0.18, 0.3, 0.3, 0.66, tone(c, 0.55)]]) {
      add(thickSheet(span(x0, x1, 2), span(z0, z1, 2), (x, z) => lonaY(x, z) + 0.008, 0.01), cor);
      for (let t = 0; t <= 3; t++) for (const [x, z] of [[x0 + (x1 - x0) * t / 3, z0], [x0 + (x1 - x0) * t / 3, z1]]) k.box(0.03, 0.012, 0.012, '#1b1d22', x, lonaY(x, z) + 0.004, z);
    }
    for (const z of [-0.8, 0.8]) add(thickSheet(span(-1.5, 1.5, 9), [z - 0.035, z + 0.035], (x, u) => lonaY(x, u) + 0.009, 0.01), BAND);      // tiras refletivas
    // barrado ondulado nas 4 bordas, com faixa refletiva no meio
    for (const [v0, v1, cor] of [[0, 0.42, tone(c, 0.7)], [0.42, 0.56, BAND], [0.56, 1, tone(c, 0.88)]]) {
      for (const z of [-LONA_Z + 0.016, LONA_Z - 0.016]) add(skirtBand(-1.5, 1.5, 24, x => lonaY(x, z) - 0.015, v0, v1), cor, 0, 0, z);
      for (const x of [-1.486, 1.486]) add(skirtBand(-0.976, 0.976, 16, u => lonaY(x, -u) - 0.015, v0, v1), cor, x, 0, 0, 0, PI / 2);
    }
    // armação: 4 pernas telescópicas com sapata e saco de areia
    for (const x of [-1.42, 1.42]) for (const z of [-0.9, 0.9]) {
      const top = lonaY(x, z) - 0.03;
      k.box(0.16, 0.022, 0.14, JOINT, x, 0, z);
      k.cyl(0.028, 0.028, 1.32, STEEL, x, 0.02, z, 6); k.cyl(0.042, 0.042, top - 1.24, '#aeb7c4', x, 1.24, z, 6);
      k.cyl(0.055, 0.055, 0.09, JOINT, x, 1.22, z, 6); k.cyl(0.06, 0.06, 0.07, JOINT, x, top - 0.33, z, 6);
      k.sph(0.11, '#2f3833', x * 0.965, 0.066, z * 0.93, 1.15, 0.55, 0.85, 7, 4); k.box(0.05, 0.02, 0.21, '#e0a020', x * 0.965, 0.12, z * 0.93);   // saco de areia com cinta
    }
    // travessas do topo e tesouras (X) nas 4 faces
    const P = (x, z, d) => [x, lonaY(x, z) - d, z];
    for (const z of [-0.9, 0.9]) for (const [a, b] of [[-1.42, -0.47], [-0.47, 0.47], [0.47, 1.42]]) {
      k.rod(P(a, z, 0.09), P(b, z, 0.36), 0.014, STEEL, 4); k.rod(P(a, z, 0.36), P(b, z, 0.09), 0.014, STEEL, 4);
      k.sph(0.03, JOINT, (a + b) / 2, lonaY((a + b) / 2, z) - 0.225, z, 1, 1, 1, 6, 4);
    }
    for (const x of [-1.42, 1.42]) for (const [a, b] of [[-0.9, 0], [0, 0.9]]) { k.rod(P(x, a, 0.09), P(x, b, 0.36), 0.014, STEEL, 4); k.rod(P(x, a, 0.36), P(x, b, 0.09), 0.014, STEEL, 4); }
    for (const x of [-1.42, -0.47, 0.47, 1.42]) k.rod(P(x, -0.9, 0.06), P(x, 0.9, 0.06), 0.016, JOINT, 4);
    // cortina enrolada atrás, presa por 3 correias
    const yr = lonaY(0, -0.93) - 0.45;
    k.cyl(0.075, 0.075, 2.7, tone(c, 0.68), 0, yr - 1.35, -0.9, 8, 0, PI / 2);
    for (const x of [-0.95, 0, 0.95]) { k.cyl(0.085, 0.085, 0.07, JOINT, x, yr - 0.035, -0.9, 8, 0, PI / 2); k.rod([x, yr + 0.07, -0.9], [x, lonaY(x, -0.9) - 0.04, -0.9], 0.012, JOINT, 4); }
    // luminárias e fiação até a bateria no chão
    for (const x of [-0.6, 0.6]) {
      k.box(0.08, 0.05, 0.66, '#3a424e', x, 2.33, 0);
      for (const z of [-0.26, 0.26]) k.rod([x, 2.38, z], [x, lonaY(x, z) - 0.03, z], 0.006, JOINT, 3);
    }
    const cab = [[-0.6, 2.38, -0.3], [-1.0, 2.3, -0.88], [-1.38, 2.2, -0.93], [-1.36, 1.3, -0.95], [-1.34, 0.42, -0.93], [-1.14, 0.2, -0.82]];
    for (let i = 0; i + 1 < cab.length; i++) k.rod(cab[i], cab[i + 1], 0.012, '#0d0f13', 3);
    k.rod([-0.6, 2.38, -0.3], [0.6, 2.38, -0.3], 0.008, '#0d0f13', 3);
    k.box(0.3, 0.22, 0.2, '#38424f', -1.08, 0, -0.78); k.box(0.2, 0.025, 0.12, '#e0a020', -1.08, 0.22, -0.78);
  };
}
def('cy-lona', {
  label: 'Lona de barraca', icon: '⛺', collider: 'none', defaults: { c: '#d24a1e' },
  build: p => {
    const g = grp(); const c = /^#[0-9a-f]{6}$/i.test(p.c || '') ? p.c : '#d24a1e';
    CM(g, 'cylona2' + c, lonaBody(c), 0.62, 0.15);
    GM(g, 'cylona2g', (add, k) => {
      for (const x of [-0.6, 0.6]) k.box(0.05, 0.016, 0.6, '#dff6ff', x, 2.314, 0);
      k.box(0.02, 0.02, 0.008, '#46ff8a', -1.0, 0.13, -0.676);
    }, 2.6);
    return g;
  },
});
def('cy-rubble', {
  label: 'Escombros', icon: '🧱', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'cyrubble', (add, k) => {
      k.box(1.4, 0.7, 1.1, '#5a524a', -0.3, 0, 0.2, 0.4);
      k.box(1.0, 0.5, 0.9, '#6b625a', 0.6, 0, -0.4, -0.7);
      k.box(0.7, 0.4, 0.6, '#3e3a36', 0.1, 0.5, 0.1, 0.9);
      k.box(0.5, 0.3, 0.5, '#2c2a28', -0.7, 0, -0.6, 0.2);
    }, 1.0, 0);
    return g;
  },
});
def('cy-shell', {
  label: 'Parede destruída', icon: '🧱', collider: 'box', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'cyshell', (add, k) => {
      k.box(2.0, 2.8, 0.3, '#4e4840', 0, 0, 0);
      k.box(0.6, 1.0, 0.3, '#4e4840', -0.7, 2.8, 0, 0, 0, 0.2);
      k.box(0.5, 0.6, 0.3, '#4e4840', 0.6, 2.8, 0);
      k.box(0.6, 0.3, 0.3, '#2b2620', 0.1, 0.4, 0.2);
    }, 1.0, 0);
    return g;
  },
});
def('cy-antenna', {
  label: 'Antena com farol', icon: '📡', collider: 'none', defaults: { h: 8 },
  build: p => {
    const g = grp(); const h = Math.max(3, Math.min(14, +p.h || 8));
    CM(g, 'cyant' + h, (add, k) => { k.cyl(0.05, 0.12, h, '#8a909a', 0, 0, 0, 6); k.box(0.9, 0.04, 0.04, '#8a909a', 0, h * 0.7, 0); k.box(0.6, 0.04, 0.04, '#8a909a', 0, h * 0.45, 0); }, 0.5, 0.6);
    M(g, sph(0.13), GLOW('#ff2020', 3.5), 0, h + 0.1, 0);
    return g;
  },
});
def('cy-dish', {
  label: 'Parabólica', icon: '📡', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'cydish', (add, k) => { k.cyl(0.05, 0.05, 1.2, '#9aa0aa', 0, 0, 0, 6); k.cyl(0.75, 0.12, 0.35, '#d8dde3', 0, 1.2, 0, 14, PI / 3, 0); }, 0.4, 0.5);
    return g;
  },
});
def('cy-heli', {
  label: 'Heliponto', icon: '🚁', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'cyheli', (add, k) => { k.cyl(4.5, 4.5, 0.12, '#2a2d33', 0, 0, 0, 24); k.box(0.3, 0.02, 3, '#f2e9a0', -1.2, 0.12, 0); k.box(0.3, 0.02, 3, '#f2e9a0', 1.2, 0.12, 0); k.box(2.4, 0.02, 0.3, '#f2e9a0', 0, 0.12, 0); }, 0.7, 0);
    M(g, cyl(4.5, 4.5, 0.02, 24), GLOW('#ffd23f', 1.2), 0, 0.14, 0);
    return g;
  },
});
// V7 (Cyber 7, 3): escada de incêndio ANDÁVEL. Local: x ∈ [-2,5; 2,5], fachada em z = -0,75 e +z para fora (origem no
// centro da pegada). Patamares (k ≥ 1) em x = ±1,9, alternados; o lance k liga o patamar k ao k+1 por degraus de até 0,45 m.
// O lance 0 sai da calçada e NÃO tem corrimão (a entrada fica livre); os demais têm corrimão de colisão em z = 0,72.
// escapeLayout é puro (usado pelo desenho e pelos segmentos de colisão); H = altura do telhado acima da calçada.
const FE_RISE = 0.45, FE_FLOOR = 3.4;
export const FE_RAIL = 1.0; // corrimão de colisão (z local); os lances de fora ficam a ≥ 0,25 dele
// Cyber 8: z (local) dos lances e patamares intermediários. O patamar vai de z = 0 a 0,75 e tem um guarda-corpo baixo
// (colisão, z = 0, 1 m de altura) na borda da parede: sem ele o token pisa fora do patamar, cai no chão do prédio e fica
// preso junto à parede (foi a causa do bloqueio). Com o guarda, o centro do token fica em z ≥ 0,25 (FE_KERB).
export const FE_TREAD_Z_IN = 0.3, FE_TREAD_Z_OUT = 0.7, FE_LAND_Z0 = 0, FE_LAND_Z1 = 1.0, FE_KERB = 0.25; // faixas com 0,4 m de distância: lance de cima não deixa ver o de baixo
export function escapeLayout(H) {
  const Hh = Math.max(0.5, +H || 3.4);
  const K = Math.max(1, Math.ceil(Hh / FE_FLOOR - 1e-6));
  const ys = []; for (let k = 0; k <= K; k++) ys.push(Math.min(k * FE_FLOOR, Hh));
  const sideX = k => (k % 2 ? 1.9 : -1.9);
  const landings = [], treads = [], rails = [];
  for (let k = 1; k <= K; k++) {
    const x = sideX(k);
    landings.push({ x0: x - 0.6, x1: x + 0.6, y: ys[k] });
    rails.push({ x0: x - 0.6, x1: x + 0.6, y: ys[k] });
  }
  const flights = [];
  for (let k = 0; k < K; k++) {
    const xk = sideX(k), s = xk < 0 ? -1 : 1;
    const xs = xk - s * 0.6, xe = -xs;
    // lances alternados em faixas diferentes (sem sobrepor o degrau de baixo e o de cima). Folga da parede: a face
    // externa fica em z ≈ -0,6 (linha da parede em -0,75, 0,3 m de espessura); o centro do token tem que ficar a ≥
    // raio (0,37 = 0,25 + 0,12) + 0,25 m dela, ou seja z ≥ 0,02. Faixa de dentro em z = 0,3 (≥ guarda do patamar + raio
    // do corpo, 0,25); faixa de fora em z = 0,45 (≤ 0,47 do corrimão em z = 0,72, para o corrimão não empurrar o token).
    const Z = k % 2 ? FE_TREAD_Z_OUT : FE_TREAD_Z_IN;
    const dy = ys[k + 1] - ys[k], n = Math.max(1, Math.ceil(dy / FE_RISE - 1e-6));
    const ft = [];
    for (let i = 0; i < n; i++) {
      const x0 = xs + (xe - xs) * i / n, x1 = xs + (xe - xs) * (i + 1) / n, y = ys[k] + dy * (i + 1) / n;
      ft.push({ x0, x1, y, z: Z });
      if (k >= 1) rails.push({ x0, x1, y });
    }
    flights.push(ft); treads.push(...ft);
  }
  return { K, ys, landings, treads, rails, flights };
}
const feKey = L => 'cyfe2|' + L.ys.map(v => v.toFixed(2)).join(',');
/** Segmentos de colisão da escada (corrimãos): o desenho em local vira mundo com a rotação da entidade (como stairSegments). */
function feSegs(e) {
  const L = escapeLayout(e.params?.H); const p = e.position || [0, 0, 0]; const ry = e.rotation?.[1] || 0;
  const c = Math.cos(ry), s = Math.sin(ry), W = (x, z) => [p[0] + x * c + z * s, p[2] - x * s + z * c];
  const base = { id: e.id, move: true, vision: false, light: false, sound: false };
  const out = L.rails.map(r => ({ a: W(r.x0, FE_RAIL), b: W(r.x1, FE_RAIL), bottom: p[1] + r.y, top: p[1] + r.y + 1.0, ...base }));
  // guarda-corpo da borda dos patamares intermediários (não o do topo, que avança sobre o telhado)
  L.landings.slice(0, -1).forEach(l => out.push({ a: W(l.x0, FE_LAND_Z0), b: W(l.x1, FE_LAND_Z0), bottom: p[1] + l.y, top: p[1] + l.y + 1.0, ...base }));
  return out;
}
def('cy-fire-escape', {
  label: 'Escada de incêndio', icon: '🪜', collider: 'none', surface: 'metal', defaults: { H: 6 },
  build: p => {
    const L = escapeLayout(p.H); const g = grp();
    CM(g, feKey(L), (add, k) => {
      // Cyber 8: largura em módulo. Nos lances que descem em x (x1 < x0) a largura era negativa e o "+0,02" de sobreposição
      // virava um vão de 0,02 m entre degraus: o token caía no vão (x = 0,65 no lance de topo da escada de 18,75 m).
      for (const t of L.treads) k.box(Math.abs(t.x1 - t.x0) + 0.02, 0.12, 0.4, '#3a3d44', (t.x0 + t.x1) / 2, t.y - 0.12, t.z);
      for (let li = 0; li < L.landings.length; li++) {
        const l = L.landings[li], xc = (l.x0 + l.x1) / 2;
        // o patamar do topo avança 1,2 m sobre o telhado (o raio da engine não acerta a malha do telhado; esta laje é a superfície)
        if (li === L.landings.length - 1) k.box(1.2, 0.15, FE_LAND_Z1 + 1.5, '#4a4d55', xc, l.y - 0.12, (FE_LAND_Z1 - 1.5) / 2);
        else k.box(1.2, 0.12, FE_LAND_Z1 - FE_LAND_Z0, '#4a4d55', xc, l.y - 0.12, (FE_LAND_Z0 + FE_LAND_Z1) / 2);
        if (li < L.landings.length - 1) k.box(1.2, 1.0, 0.04, '#2b2e35', xc, l.y + 0.5, FE_LAND_Z0); // guarda-corpo da borda da parede
        for (const z of [FE_LAND_Z0 + 0.04, FE_LAND_Z1 - 0.1]) k.box(0.08, l.y, 0.08, '#2a2d33', xc + 0.5, 0, z);
      }
      for (const r of L.rails) k.box(Math.abs(r.x1 - r.x0), 1.0, 0.04, '#2b2e35', (r.x0 + r.x1) / 2, r.y, FE_RAIL);
    }, 0.8, 0.5);
    return g;
  },
  segments: (e) => feSegs(e),
});

// V7 (Cyber 7, 2): passarela elevada andável (tabuleiro a h = 5,4 m, acima dos carros). Local: tabuleiro em z ∈ [-D/2, D/2]
// (sobre a rua), escadas sólidas de 12 degraus de 0,45 m (ou seja, ≤ MANTLE) em cada ponta, sobre a calçada. Corrimão de
// colisão nos dois lados (tabuleiro e escadas). Sem luz real: o neon é um filete emissivo.
const WK = { n: 12, t: 0.4 };
export function walkwayParams(p) {
  const w = Math.max(1.6, Math.min(3, +p.w || 2)), h = Math.max(5.2, Math.min(9, +p.h || 5.4)), D = Math.max(6, Math.min(40, +p.D || 13));
  return { w, h, D, n: WK.n, t: WK.t, rise: h / WK.n, S: WK.n * WK.t };
}
function walkSegs(e) {
  const { w, h, D, S } = walkwayParams(e.params || {});
  const p = e.position || [0, 0, 0]; const ry = e.rotation?.[1] || 0;
  const c = Math.cos(ry), s = Math.sin(ry), W = (x, z) => [p[0] + x * c + z * s, p[2] - x * s + z * c];
  const base = { id: e.id, move: true, vision: false, light: false, sound: false };
  const out = [];
  for (const x of [-1, 1]) {
    const xr = x * (w / 2 - 0.03);
    out.push({ a: W(xr, -D / 2), b: W(xr, D / 2), bottom: p[1] + h, top: p[1] + h + 1.0, ...base });
    for (const sg of [-1, 1]) out.push({ a: W(xr, sg * D / 2), b: W(xr, sg * (D / 2 + S)), bottom: p[1], top: p[1] + h + 1.0, ...base });
  }
  return out;
}
def('cy-walkway', {
  label: 'Passarela elevada', icon: '🌉', collider: 'none', surface: 'metal', defaults: { w: 2, h: 5.4, D: 13 },
  build: p => {
    const { w, h, D, n, t, rise } = walkwayParams(p);
    const g = grp();
    CM(g, `cywalk|${w}|${h}|${D}`, (add, k) => {
      k.box(w, 0.25, D, '#3c4048', 0, h - 0.25, 0); // tabuleiro
      for (const sg of [-1, 1]) for (let i = 0; i < n - 1; i++) k.box(w, h - (i + 1) * rise, t, '#4a4d55', 0, 0, sg * (D / 2 + (i + 0.5) * t)); // escadas sólidas
      for (const x of [-1, 1]) k.box(0.05, 1.0, D, '#2b2e35', x * (w / 2 - 0.03), h, 0); // corrimão
    }, 0.7, 0.4);
    for (const x of [-1, 1]) M(g, box(0.06, 0.06, D), GLOW('#00e5ff', 1.6), x * (w / 2 - 0.03), h + 1.0, 0); // filete de neon
    return g;
  },
  segments: (e) => walkSegs(e),
});

// V7 (Cyber 7, 1): bichos leves do beco (sem colisão). Gato de rua e rato, em tons escuros.
def('cy-cat', {
  label: 'Gato de rua', icon: '🐈', collider: 'none', defaults: { seed: 0 },
  build: p => {
    const g = grp(); const c = ['#2a2a2e', '#8a6a4a', '#d8d2c4'][(+p.seed | 0) % 3];
    CM(g, 'cycat' + ((+p.seed | 0) % 3), (add, k) => {
      k.box(0.16, 0.14, 0.36, c, 0, 0.08, 0);
      k.box(0.13, 0.13, 0.13, c, 0, 0.16, 0.24);
      k.box(0.04, 0.05, 0.04, c, -0.04, 0.28, 0.24); k.box(0.04, 0.05, 0.04, c, 0.04, 0.28, 0.24);
      k.box(0.03, 0.03, 0.3, c, 0, 0.12, -0.34);
    }, 0.9, 0);
    return g;
  },
});
def('cy-rat', {
  label: 'Rato', icon: '🐀', collider: 'none', defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'cyrat', (add, k) => {
      k.box(0.08, 0.07, 0.18, '#4a4540', 0, 0.02, 0);
      k.box(0.06, 0.06, 0.06, '#4a4540', 0, 0.04, 0.12);
      k.box(0.01, 0.01, 0.2, '#7a6a60', 0, 0.01, -0.2);
    }, 0.9, 0);
    return g;
  },
});

// V7 (U-bairros, rodada 3): piso de quadra composto. r = [x, z, largura, profundidade] (x/z a partir do centro da
// entidade), uma cor (c) e a espessura (t). Topo em y = 0. Uma malha só, cor por vértice (CM), sem colisão.
// V7 (Z, desempenho): formato com cor e altura por retângulo. params.cs = paleta; r = [x, z, largura, profundidade, y(topo), ci]
// (x/z a partir da origem da entidade, y absoluto do topo, ci = índice em cs). Usado pelo pós-passo de pisos soltos
// (build/themeCity.js, mergeLooseFloors): uma malha por célula de 60 m e superfície. Sem cs, vale o formato antigo acima.
def('cy-floors', {
  label: 'Piso de quadra (faixas)', icon: '⬛', collider: 'none', defaults: { r: [], c: '#33353a', t: 0.06 },
  build: p => {
    const g = grp(); const t = Math.max(0.02, +p.t || 0.06);
    if (Array.isArray(p.cs)) {
      const r = Array.isArray(p.r) ? p.r : [], cs = p.cs;
      // V8 (J-C, A5): p.rough = rugosidade do piso (asfalto molhado do cyberpunk ~0,2; com o remendo de chuva vai a ~0,1); sem o parâmetro, 0,9 como antes
      const ro = Number.isFinite(+p.rough) && p.rough !== null && p.rough !== '' ? Math.min(1, Math.max(0.04, +p.rough)) : 0.9;
      CM(g, 'cyflm' + t + '|' + cs.join(',') + '|' + r.join(','), (add, k) => { for (let i = 0; i + 5 < r.length; i += 6) k.box(+r[i + 2], t, +r[i + 3], cs[r[i + 5]] || '#33353a', +r[i], +r[i + 4] - t, +r[i + 1]); }, ro, 0);
      return g;
    }
    const r = Array.isArray(p.r) ? p.r : []; const c = p.c || '#33353a';
    CM(g, 'cyfl' + c + '|' + t + '|' + r.join(','), (add, k) => { for (let i = 0; i + 3 < r.length; i += 4) k.box(+r[i + 2], t, +r[i + 3], c, +r[i], -t, +r[i + 1]); }, 0.9, 0);
    return g;
  },
});

// V7 (Z, desempenho): poças de uma célula de 60 m numa malha só (mesmo material e forma de 'puddle' em assetsCyber.js).
// r = [x, z, s, rot] a partir da origem da entidade (y = 0.084 fixo: 0,07 da rua + 0,014 da poça). Sem colisão.
def('cy-puddles', {
  label: 'Poças (célula)', icon: '💧', collider: 'none', surface: 'water', defaults: { r: [] },
  build: p => {
    const g = grp(); const r = Array.isArray(p.r) ? p.r : [];
    const pg = geo('cpuddleg', () => { const sh = new THREE.Shape(); const rr0 = rng(3); for (let i = 0; i <= 14; i++) { const a = (i / 14) * PI * 2, rr = 0.5 * (0.7 + rr0() * 0.35); i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } const sg = new THREE.ShapeGeometry(sh); sg.rotateX(-PI / 2); return sg; });
    // V8 (Cyber 9, item 4): a poça "reflete" o neon com brilho emissivo tingido (sem luz real e sem malha nova)
    const m = mat('cpuddle', () => new THREE.MeshStandardMaterial({ color: '#0a0d14', roughness: 0.04, metalness: 0.85, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2, emissive: globalThis.__cyNoRefl ? '#000000' : '#2a0a33', emissiveIntensity: 1 }));
    const parts = [], q = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), mtx = new THREE.Matrix4(), E = new THREE.Euler();
    for (let i = 0; i + 3 < r.length; i += 4) {
      const s = +r[i + 2] || 2;
      E.set(0, +r[i + 3] || 0, 0); q.setFromEuler(E); v.set(+r[i], 0.084, +r[i + 1]); s3.set(s, 1, s * 0.7);
      parts.push(pg.clone().applyMatrix4(mtx.compose(v, q, s3)));
    }
    if (parts.length) { const mesh = new THREE.Mesh(mergeGeometries(parts, false), m); mesh.castShadow = false; mesh.receiveShadow = false; g.add(mesh); parts.forEach(x => x.dispose()); }
    return g;
  },
});

export const CY_BLOCK_PRIMS = ['cy-container', 'cy-hydro', 'cy-tank', 'cy-chimney', 'cy-pipes', 'cy-crane', 'cy-shack', 'cy-lona', 'cy-rubble', 'cy-shell', 'cy-antenna', 'cy-dish', 'cy-heli', 'cy-fire-escape', 'cy-floors', 'cy-walkway', 'cy-cat', 'cy-rat'];

// W2-D (metrô): estação elevada de 4 m de plataforma, sobre a rua, com escadas sólidas nas duas pontas (mesma convenção
// de colisão da passarela: tabuleiro andável, escadas e guarda-corpos com segmentos) e um trem que atravessa por cima,
// animado no cliente (uma malha de carro + um filete; sem luz real). Trem e estação são um Group por estação.
const ST = { w: 4, h: 5.4, n: 12, t: 0.4 };
export function stationParams(p) {
  const h = Math.max(5.2, Math.min(9, +p.h || ST.h)), D = Math.max(10, Math.min(40, +p.D || 16));
  return { w: ST.w, h, D, n: ST.n, t: ST.t, rise: h / ST.n, S: ST.n * ST.t };
}
function stationSegs(e) {
  const { w, h, D, S } = stationParams(e.params || {});
  const p = e.position || [0, 0, 0]; const ry = e.rotation?.[1] || 0;
  const c = Math.cos(ry), s = Math.sin(ry), W = (x, z) => [p[0] + x * c + z * s, p[2] - x * s + z * c];
  const base = { id: e.id, move: true, vision: false, light: false, sound: false };
  const out = [];
  for (const x of [-1, 1]) {
    const xr = x * (w / 2 - 0.03);
    out.push({ a: W(xr, -D / 2), b: W(xr, D / 2), bottom: p[1] + h, top: p[1] + h + 1.0, ...base });
    for (const sg of [-1, 1]) out.push({ a: W(xr, sg * D / 2), b: W(xr, sg * (D / 2 + S)), bottom: p[1], top: p[1] + h + 1.0, ...base });
  }
  return out;
}
def('cy-station', {
  label: 'Estação do metrô elevado', icon: '🚇', collider: 'none', surface: 'metal', defaults: { h: 5.4, D: 16 },
  build: p => {
    const { w, h, D, n, t, rise } = stationParams(p);
    const g = grp();
    CM(g, `cystn|${w}|${h}|${D}`, (add, k) => {
      k.box(w, 0.25, D, '#3c4048', 0, h - 0.25, 0); // plataforma
      for (const sg of [-1, 1]) for (let i = 0; i < n - 1; i++) k.box(w, h - (i + 1) * rise, t, '#4a4d55', 0, 0, sg * (D / 2 + (i + 0.5) * t)); // escadas
      for (const x of [-1, 1]) k.box(0.05, 1.0, D, '#2b2e35', x * (w / 2 - 0.03), h, 0); // guarda-corpo
      for (const x of [-1, 1]) for (const z of [-D / 2 + 1, D / 2 - 1]) k.box(0.3, h, 0.3, '#20242e', x * (w / 2 - 0.2), h / 2, z); // pilares
      k.box(0.3, 0.3, D, '#2b2e35', 0, h + 1.3, 0); // viga do trilho elevado
    }, 0.7, 0.4);
    for (const x of [-1, 1]) M(g, box(0.06, 0.06, D), GLOW('#00e5ff', 1.6), x * 0.9, h + 1.3, 0); // trilho com filete de neon
    const L = D + 6, cols = ['#ff2fb0', '#ffd23f'];
    const tr = part(grp()); g.add(tr);
    const body = M(tr, box(2.6, 1.4, 5.6), std('#3b4352', 0.5, 0.4), 0, h + 2.2, 0);
    const win = M(tr, box(2.62, 0.5, 5.2), glow(cols[0], 2.2), 0, h + 2.4, 0);
    body.castShadow = false; win.castShadow = false;
    g.userData.animated = true;
    let t0 = Math.random() * L;
    const wrap = v => ((v % L) + L) % L - L / 2;
    return { object: g, tick: dt => { t0 += dt * 4; tr.position.z = wrap(t0); } };
  },
  segments: (e) => stationSegs(e),
});
// W2-C: letreiros e painéis emissivos de cada região (sem luz real), fundidos por região num só objeto (genCyberV6)
def('cy-blockfx', {
  label: 'Letreiros de região (emissivos)', icon: '💡', collider: 'none', defaults: { items: [], cs: [] },
  build: p => {
    const g = grp(); const it = p.items || [], cs = p.cs || [];
    // V8 (Cyber 9, item 4): kind 1 = holograma plano (um material transparente compartilhado, azul-claro);
    // kind 2 = faixa de LED (mesma cor de letreiro, rente ao lote). Ambos sem luz real.
    for (let i = 0; i + 8 <= it.length; i += 8) {
      const [x, y, z, w, h, rot, ci, kind] = it.slice(i, i + 8);
      const holo = kind === 1;
      // W5 (periferia): kind 3 = lâmpada/brasa/poste (caixa w × h × w), 4 = faixa deitada no piso (w × h no plano), 5 = tubo (w × 0,1 × 0,1).
      // Mesmo material emissivo dos letreiros (GLOW da cor, 1,8): nenhum material novo, e a fusão por material mantém os draw calls.
      if (kind >= 3) {
        const gm = GLOW(cs[ci] || '#ff2fb0', 1.8);
        if (kind === 3) M(g, box(w, h, w), gm, x, y, z, 0, rot, 0);
        else if (kind === 4) M(g, box(w, 0.04, h), gm, x, y, z, 0, rot, 0);
        else M(g, box(w, 0.1, 0.1), gm, x, y, z, 0, rot, 0);
        continue;
      }
      const material = holo
        ? mat('cy-holo', () => new THREE.MeshStandardMaterial({ color: '#7fe9ff', emissive: '#7fe9ff', emissiveIntensity: 1.2, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }))
        : GLOW(cs[ci] || '#ff2fb0', 1.8);
      M(g, geo(`cyfx|${w.toFixed(2)}|${h.toFixed(2)}`, () => new THREE.PlaneGeometry(w, h)), material, x, y, z, 0, rot, 0);
    }
    return { object: finishStatic(g) };
  },
});
