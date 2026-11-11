// V7 (U, 1-2): primitivas dos lotes e telhados do cyberpunk (contêiner, caixa d'água, chaminé, tubulação, guindaste,
// casa empilhada, lona, escombros, parede destruída, antena, parabólica, heliponto, escada de incêndio, horta).
// Só no navegador (usa three via kit3d). Carregado junto com build/assetsCyber.js (ui/generatorDialog.js).
// Desempenho: geometria por cor de vértice (kit3d.CM, uma malha por peça) e materiais compartilhados.
import { registerPrimitive } from '../engine/primitives.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PI, glow, M, grp, CM, box, cyl, sph, geo, mat, rng } from './kit3d.js';

const def = (id, d) => registerPrimitive('pack:' + id, { category: 'Cyberpunk', collider: 'box', ...d, label: d.label, icon: d.icon });
const GLOW = (c, i = 2) => glow(c, i, '#111111');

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
    CM(g, 'cyhydro', (add, k) => { k.box(3, 0.6, 1.2, '#1d1f24', 0, 0, 0); k.box(2.8, 0.1, 0.9, '#23262d', 0, 0.6, 0); for (let x = -1.2; x <= 1.21; x += 0.6) k.sph(0.22, '#3c9a4a', x, 0.9, 0, 1, 0.8, 1, 8, 6); }, 0.8, 0);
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
def('cy-lona', {
  label: 'Lona de barraca', icon: '⛺', collider: 'none', defaults: { c: '#d24a1e' },
  build: p => {
    const g = grp(); const c = p.c || '#d24a1e';
    CM(g, 'cylona' + c, (add, k) => {
      for (const [x, z] of [[-1.4, -0.9], [1.4, -0.9], [-1.4, 0.9], [1.4, 0.9]]) k.box(0.08, 2.6, 0.08, '#4a4d55', x, 0, z);
      k.box(3.0, 0.06, 2.0, c, 0, 2.6, 0, 0, 0.18);
    }, 0.95, 0);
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
def('cy-fire-escape', {
  label: 'Escada de incêndio', icon: '🪜', collider: 'none', defaults: { h: 6 },
  build: p => {
    const g = grp(); const h = Math.max(3, Math.min(24, +p.h || 6)); const n = Math.max(1, Math.floor(h / 3));
    CM(g, 'cyfire' + n, (add, k) => {
      for (let i = 0; i < n; i++) { const y = i * 3; k.box(1.6, 0.08, 1.0, '#3a3d44', 0, y, 0.5); k.box(1.6, 0.9, 0.04, '#3a3d44', 0, y, 1.0); k.box(0.04, 0.9, 0.04, '#2a2d33', -0.8, y, 0.5); k.box(0.04, 0.9, 0.04, '#2a2d33', 0.8, y, 0.5); }
      k.box(0.08, h, 0.08, '#2a2d33', 0.7, 0, 0.1);
    }, 0.8, 0.5);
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
      CM(g, 'cyflm' + t + '|' + cs.join(',') + '|' + r.join(','), (add, k) => { for (let i = 0; i + 5 < r.length; i += 6) k.box(+r[i + 2], t, +r[i + 3], cs[r[i + 5]] || '#33353a', +r[i], +r[i + 4] - t, +r[i + 1]); }, 0.9, 0);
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
    const m = mat('cpuddle', () => new THREE.MeshStandardMaterial({ color: '#0a0d14', roughness: 0.04, metalness: 0.85, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 }));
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

export const CY_BLOCK_PRIMS = ['cy-container', 'cy-hydro', 'cy-tank', 'cy-chimney', 'cy-pipes', 'cy-crane', 'cy-shack', 'cy-lona', 'cy-rubble', 'cy-shell', 'cy-antenna', 'cy-dish', 'cy-heli', 'cy-fire-escape', 'cy-floors'];
