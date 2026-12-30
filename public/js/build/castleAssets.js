// V5 (67) — pacote T2: objetos da CIDADE MEDIEVAL e do CASTELO. Registrados como "pack:<id>":
//   Muralhas e castelo: torre redonda (com ameias ou telhado cônico e bandeira), ameias (fileira de merlões sobre a
//   muralha), trono real no estrado, tapeçaria, estandarte de parede, cama real com dossel, boneco de treino, alvo
//   de arco e flecha, estábulo aberto.
//   Cidade e campo: tenda de feira listrada, chafariz de pedra, sebe, canteiro de flores, plantação (trigo, repolho,
//   milho), espantalho e meda de feno.
//   Fauna (objetos animados baratos — só a cabeça mexe, pastando/bicando; o resto é UMA malha): vaca, ovelha,
//   cervo, javali, coelho (pula de vez em quando) e galinha.
// Desempenho: geometria única com cor por vértice em cache por chave (kit3d.colored), materiais compartilhados (pedra e
// madeira texturizadas tingidas pela cor do vértice, ou só cor por vértice), nenhuma luz própria e nenhum objeto
// alocado por quadro nas animações.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import { registerFootprints } from '../engine/generators.js';
import { PI, mat, M, grp, colored, vcol, rng, part, basinSegments } from './kit3d.js';
import { buildCropField, buildHaystack } from './crops/field.js'; // V9 (4.3)
import { buildScarecrow } from './scarecrow.js'; // V9 (4.3)
import * as K from './plantKit.js'; // V9 (4.1)
import { addPlants, swayMat, bloom, cabbageHead } from './stallGoods3d.js'; // V9 (4.1)

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const texV = id => mat('castlev:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
const SM = (parent, key, fill, tex = 'stone') => M(parent, colored(key, fill), texV(tex));
const CM = (parent, key, fill, rough = 0.8, metal = 0) => M(parent, colored(key, fill), vcol(rough, metal));
const hex = c => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);

const STONE = '#b4ab9c', STONE2 = '#9c9384', STONE3 = '#857c6e';
const SLATE = '#3e4a5c', GOLD = '#d8a93c', WOOD = '#6b4426', WOOD2 = '#4e331d';

// ---------------------------------------------------------------- peças (dentro de um fill de colored())
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _eu = new THREE.Euler();
/** Geometria feita ao longo de +Y (centrada) colocada entre os pontos a e b. */
function along(add, g, color, a, b) {
  _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  _q.setFromUnitVectors(_up, _d); _eu.setFromQuaternion(_q);
  g.userData.temp = true;
  add(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, _eu.x, _eu.y, _eu.z);
}
const rod = (add, a, b, r, color, s = 6) => along(add, new THREE.CylinderGeometry(r, r, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), s), color, a, b);
/** Pano heráldico (retângulo com borda, faixa e emblema) virado para +Z, base em y0. */
function heraldry(k, w, h, y0, z, c1, c2, emblem = GOLD) {
  k.box(w, h, 0.03, c1, 0, y0, z);
  k.box(w * 0.92, 0.06, 0.032, c2, 0, y0 + h - 0.12, z);
  k.box(w * 0.92, 0.06, 0.032, c2, 0, y0 + 0.08, z);
  k.box(w * 0.18, h * 0.86, 0.034, c2, 0, y0 + h * 0.07, z);
  k.cyl(w * 0.22, w * 0.22, 0.04, emblem, 0, y0 + h * 0.55, z + 0.005, 6, PI / 2);
  k.box(w * 0.12, w * 0.3, 0.045, c1, 0, y0 + h * 0.55 - w * 0.15, z + 0.01);
}

// ======================== TORRE REDONDA
def('castle-tower', {
  label: 'Torre redonda', category: 'Castelo e muralhas', icon: '🏰', collider: 'box', surface: 'stone',
  defaults: { r: 2.4, h: 9, roof: 'merlons', color: '#7a1420' },
  build: p => {
    const r = Math.max(1.2, Math.min(5, +p.r || 2.4)), H = Math.max(4, Math.min(24, +p.h || 9));
    const cone = p.roof === 'cone', flag = hex(p.color) || '#7a1420';
    const g = grp();
    SM(g, `ctower:${r}:${H}:${cone}`, (add, k) => {
      k.cyl(r * 1.12, r * 1.2, 0.9, STONE3, 0, 0, 0, 18);                 // talude da base
      k.cyl(r, r * 1.04, H, STONE, 0, 0, 0, 18);                          // fuste
      k.cyl(r * 1.12, r, 0.45, STONE2, 0, H - 0.45, 0, 18);               // mísulas
      k.cyl(r * 1.12, r * 1.12, 0.3, STONE2, 0, H, 0, 18);                // parapeito (base)
      const n = Math.max(8, Math.round(r * 5));
      for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2; k.box(r * 0.42, 0.85, 0.42, STONE, Math.cos(a) * r * 1.02, H + 0.3, Math.sin(a) * r * 1.02, -a + PI / 2); }
      // seteiras e porta de serviço
      for (let j = 0; j < 4; j++) for (const y of [H * 0.35, H * 0.68]) { const a = j * PI / 2 + (y > H / 2 ? PI / 4 : 0); k.box(0.16, 0.95, 0.12, '#1d1915', Math.sin(a) * (r + 0.01), y, Math.cos(a) * (r + 0.01), a); }
      k.box(1.0, 1.9, 0.14, '#3a2a1a', 0, 0.2, r * 1.02);
    }, 'stone');
    CM(g, `ctowerT:${r}:${H}:${cone}:${flag}`, (add, k) => {
      if (cone) k.cone(r * 1.3, r * 1.9, SLATE, 0, H + 0.25, 0, 18);
      const top = cone ? H + 0.25 + r * 1.9 : H + 1.15;
      rod(add, [0, top - 0.3, 0], [0, top + 2.2, 0], 0.04, '#3a3a3a');
      k.box(1.2, 0.7, 0.02, flag, 0.62, top + 1.4, 0);
      k.box(0.5, 0.2, 0.025, GOLD, 0.7, top + 1.65, 0);
    }, 0.75);
    return g;
  },
});

// ======================== AMEIAS (sobre a muralha)
// P5 (5.5): `walk` liga a colisão do parapeito (segments); `gap` = [x0, x1] (x local) e `gapSide` (±1 = sinal do z local do lado de dentro da cidade)
// abrem uma passagem no parapeito interno (merlões e mísulas) e cortam a laje do mata-cães desse lado (onde a escada do adarve encosta);
// `caps` = [início, fim]: tampas transversais onde o lanço não termina em torre. Sem `gap` a malha e a chave de cache são as de sempre.
const BATT_SEGS = new WeakMap();
const battDims = p => ({ L: Math.max(1, Math.min(40, Math.round((+p.length || 8) * 2) / 2)), T: Math.max(0.3, Math.min(3, +p.thick || 1.6)) });
const battGap = p => (Array.isArray(p.gap) && p.gap.length === 2 && isFinite(+p.gap[0]) && isFinite(+p.gap[1]) ? [Math.min(+p.gap[0], +p.gap[1]), Math.max(+p.gap[0], +p.gap[1])] : null);
def('battlement', {
  label: 'Ameias', category: 'Castelo e muralhas', icon: '🧱', collider: 'none', surface: 'stone',
  defaults: { length: 8, thick: 1.6 },
  build: p => {
    const { L, T } = battDims(p), mach = p.mach ? 1 : 0;
    const gap = battGap(p), gs = (+p.gapSide) < 0 ? -1 : 1;
    const inGap = x => gap && x >= gap[0] - 0.3 && x <= gap[1] + 0.3;
    const g = grp();
    SM(g, `batt:${L}:${T}${mach ? ':m' : ''}${gap ? `:g${gap[0]},${gap[1]},${gs}` : ''}`, (add, k) => {
      k.box(L, 0.18, T + 0.1, STONE2, 0, 0, 0);
      const n = Math.max(1, Math.floor(L / 1.1));
      for (let i = 0; i < n; i++) { const x = -L / 2 + (i + 0.5) * (L / n); for (const s of [-1, 1]) { if (s === gs && inGap(x)) continue; k.box(0.62, 0.95, 0.4, STONE, x, 0.18, s * (T / 2 - 0.15)); } }
      // V8 (D3b): mata-cães (machicolations): laje projetada dos dois lados da muralha com mísulas por baixo (só com `mach`)
      if (mach) {
        if (!gap) k.box(L, 0.3, T + 1.1, STONE2, 0, -0.3, 0);
        else {
          // 3 caixas: fora do gap a largura inteira; dentro do gap só a parte de fora (T + 0,55, deslocada −gapSide·0,275)
          const g0 = Math.max(-L / 2, gap[0]), g1 = Math.min(L / 2, gap[1]);
          if (g0 + L / 2 > 0.01) k.box(g0 + L / 2, 0.3, T + 1.1, STONE2, (-L / 2 + g0) / 2, -0.3, 0);
          if (g1 > g0 + 0.01) k.box(g1 - g0, 0.3, T + 0.55, STONE2, (g0 + g1) / 2, -0.3, -gs * 0.275);
          if (L / 2 - g1 > 0.01) k.box(L / 2 - g1, 0.3, T + 1.1, STONE2, (g1 + L / 2) / 2, -0.3, 0);
        }
        for (let i = 0; i < n; i++) { const x = -L / 2 + (i + 0.5) * (L / n); for (const s of [-1, 1]) { if (s === gs && inGap(x)) continue; k.box(0.32, 0.7, 0.45, STONE, x, -1.0, s * (T / 2 + 0.2)); } }
      }
    }, 'stone');
    return g;
  },
  // P5 (5.5): colisão do parapeito para quem anda no adarve (só com `walk`). Cache por `root`: refeito só quando a matriz ou os parâmetros mudam.
  segments(e, root) {
    const p = e.params || {};
    if (!p.walk) return [];
    root.updateMatrixWorld(true);
    const m = root.matrixWorld.elements;
    const c = BATT_SEGS.get(root);
    if (c && c.p === p && c.m0 === m[0] && c.m2 === m[2] && c.m12 === m[12] && c.m13 === m[13] && c.m14 === m[14]) return c.segs;
    const { L, T } = battDims(p), Y = m[13], zl = T / 2 - 0.15, xe = L / 2 + 0.5;
    const gap = battGap(p), gs = (+p.gapSide) < 0 ? -1 : 1, caps = Array.isArray(p.caps) ? p.caps : [false, false];
    const P = (x, z) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]];
    const segs = [];
    const add = (x0, z0, x1, z1) => { if (Math.hypot(x1 - x0, z1 - z0) < 0.05) return; segs.push({ id: e.id, a: P(x0, z0), b: P(x1, z1), bottom: Y + 0.12, top: Y + 1.25, thickness: 0.4, move: true, vision: false, light: false, sound: false }); };
    for (const s of [-1, 1]) { if (gap && s === gs) { add(-xe, s * zl, gap[0], s * zl); add(gap[1], s * zl, xe, s * zl); } else add(-xe, s * zl, xe, s * zl); }
    if (caps[0]) add(-L / 2, -zl, -L / 2, zl);
    if (caps[1]) add(L / 2, -zl, L / 2, zl);
    BATT_SEGS.set(root, { p, m0: m[0], m2: m[2], m12: m[12], m13: m[13], m14: m[14], segs });
    return segs;
  },
});

// ======================== TRONO REAL NO ESTRADO
def('royal-throne', {
  label: 'Trono real', category: 'Castelo e muralhas', icon: '👑', collider: 'box', surface: 'stone',
  defaults: { color: '#7a1420' },
  build: p => {
    const c = hex(p.color) || '#7a1420';
    const g = grp();
    SM(g, 'rthrone-dais', (add, k) => { k.box(2.5, 0.16, 2.0, STONE2, 0, 0, 0); k.box(2.1, 0.16, 1.6, STONE, 0, 0.16, -0.12); }, 'marble');
    CM(g, 'rthrone:' + c, (add, k) => {
      k.box(2.0, 0.012, 1.55, c, 0, 0.32, -0.1);                          // tapete do estrado
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.1, 0.42, 0.1, GOLD, sx * 0.42, 0.32, -0.3 + sz * 0.28);
      k.box(1.0, 0.12, 0.72, GOLD, 0, 0.74, -0.3);                        // assento
      k.box(0.9, 0.1, 0.64, c, 0, 0.86, -0.28);                           // almofada
      k.box(1.04, 1.75, 0.14, GOLD, 0, 0.74, -0.68);                      // encosto
      k.box(0.82, 1.45, 0.05, c, 0, 0.92, -0.6);
      for (const sx of [-1, 1]) { k.box(0.1, 0.32, 0.66, GOLD, sx * 0.5, 0.86, -0.3); k.sph(0.07, GOLD, sx * 0.5, 2.55, -0.68); }
      k.cyl(0.2, 0.2, 0.05, GOLD, 0, 2.15, -0.6, 12, PI / 2);             // brasão
      k.cone(0.12, 0.3, GOLD, 0, 2.48, -0.68, 6);
    }, 0.45, 0.55);
    return g;
  },
});

// ======================== TAPEÇARIA E ESTANDARTE DE PAREDE
def('tapestry', {
  label: 'Tapeçaria', category: 'Castelo e muralhas', icon: '🖼️', collider: 'none', surface: 'carpet',
  defaults: { color: '#2a3f7a', color2: '#d8a93c' },
  build: p => {
    const c1 = hex(p.color) || '#2a3f7a', c2 = hex(p.color2) || GOLD;
    const g = grp();
    CM(g, `tapes:${c1}:${c2}`, (add, k) => {
      rod(add, [-1.0, 2.62, 0.04], [1.0, 2.62, 0.04], 0.025, WOOD2);
      k.box(1.8, 2.0, 0.025, c1, 0, 0.6, 0.03);
      k.box(1.66, 1.86, 0.028, c2, 0, 0.67, 0.03); k.box(1.56, 1.76, 0.031, c1, 0, 0.72, 0.03);
      // cena bordada: árvore e dois leões estilizados
      k.box(0.12, 0.8, 0.034, '#5a3a20', 0, 0.9, 0.035); k.sph(0.38, '#3f6b2a', 0, 1.9, 0.04, 1, 0.8, 0.08, 10, 6);
      for (const s of [-1, 1]) { k.box(0.42, 0.28, 0.034, c2, s * 0.5, 1.1, 0.036); k.sph(0.12, c2, s * 0.62, 1.48, 0.04, 1, 1, 0.3, 8, 6); }
      for (let i = 0; i < 9; i++) k.box(0.04, 0.12, 0.03, c2, -0.8 + i * 0.2, 0.48, 0.03);
    }, 0.95);
    return g;
  },
});
def('castle-banner', {
  label: 'Estandarte do castelo', category: 'Castelo e muralhas', icon: '🚩', collider: 'none', surface: 'carpet',
  defaults: { color: '#7a1420' },
  build: p => {
    const c = hex(p.color) || '#7a1420';
    const g = grp();
    CM(g, 'cbanner:' + c, (add, k) => {
      rod(add, [-0.5, 2.75, 0.05], [0.5, 2.75, 0.05], 0.025, GOLD);
      heraldry(k, 0.8, 1.9, 0.82, 0.04, c, GOLD);
      // ponta em V
      const v = new THREE.ConeGeometry(0.4, 0.42, 3); v.rotateZ(PI); v.scale(1, 1, 0.08); v.userData.temp = true;
      add(v, c, 0, 0.62, 0.04);
    }, 0.9);
    return g;
  },
});

// ======================== CAMA REAL COM DOSSEL
def('royal-bed', {
  label: 'Cama real com dossel', category: 'Castelo e muralhas', icon: '🛏️', collider: 'box', surface: 'wood',
  defaults: { color: '#7a1420' },
  build: p => {
    const c = hex(p.color) || '#7a1420';
    const g = grp();
    CM(g, 'rbed:' + c, (add, k) => {
      k.box(1.9, 0.4, 2.2, WOOD2, 0, 0.05, 0);
      k.box(1.8, 0.2, 2.1, '#efe8da', 0, 0.45, 0);                        // colchão
      k.box(1.84, 0.08, 1.4, c, 0, 0.63, 0.35);                           // cobertor
      for (const sx of [-0.45, 0.45]) k.box(0.7, 0.16, 0.38, '#f6f2ea', sx, 0.63, -0.8);
      k.box(1.95, 1.1, 0.1, WOOD, 0, 0.45, -1.1);                         // cabeceira
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.1, 2.5, 0.1, WOOD2, sx * 0.93, 0, sz * 1.08);
      k.box(2.0, 0.12, 2.3, WOOD, 0, 2.5, 0);                             // dossel
      k.box(2.02, 0.35, 2.32, c, 0, 2.18, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.22, 1.9, 0.22, c, sx * 0.86, 0.32, sz * 0.98);   // cortinas presas
    }, 0.8);
    return g;
  },
});

// ======================== TREINO: BONECO E ALVO
def('training-dummy', {
  label: 'Boneco de treino', category: 'Castelo e muralhas', icon: '🥋', collider: 'box', surface: 'wood',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'tdummy', (add, k) => {
      for (const a of [0, PI / 2]) k.box(0.9, 0.08, 0.1, WOOD2, 0, 0, 0, a);
      k.cyl(0.06, 0.07, 1.9, WOOD, 0, 0, 0, 6);
      k.cyl(0.24, 0.22, 0.8, '#c8a858', 0, 0.75, 0, 9);                   // corpo de palha
      k.box(1.1, 0.1, 0.1, WOOD, 0, 1.38, 0);                             // braços
      k.sph(0.18, '#b89a68', 0, 1.78, 0, 1, 1.1, 1, 8, 6);                // cabeça de saco
      for (const y of [0.85, 1.15, 1.45]) k.cyl(0.25, 0.25, 0.04, '#7a5a3a', 0, y, 0, 9);
    }, 0.95);
    return g;
  },
});
def('archery-target', {
  label: 'Alvo de arco e flecha', category: 'Castelo e muralhas', icon: '🎯', collider: 'box', surface: 'wood',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'atarget', (add, k) => {
      rod(add, [-0.5, 0, -0.25], [-0.25, 1.6, 0.05], 0.035, WOOD); rod(add, [0.5, 0, -0.25], [0.25, 1.6, 0.05], 0.035, WOOD); rod(add, [0, 0, -0.65], [0, 1.5, -0.05], 0.035, WOOD);
      const rings = ['#e8dcc0', '#1d1d1d', '#2a5ab0', '#c0262b', '#e8c23a'];
      rings.forEach((c, i) => k.cyl(0.62 - i * 0.12, 0.62 - i * 0.12, 0.16 + i * 0.01, c, 0, 1.05, 0.02 + i * 0.005, 20, PI / 2 - 0.15));
      for (let i = 0; i < 3; i++) rod(add, [0.08 * i - 0.05, 1.08 + i * 0.07, 0.12], [0.1 * i - 0.05, 1.12 + i * 0.07, 0.62], 0.008, '#5a3a20', 4);
    }, 0.9);
    return g;
  },
});

// ======================== ESTÁBULO ABERTO
def('stable', {
  label: 'Estábulo', category: 'Castelo e muralhas', icon: '🐴', collider: 'none', surface: 'wood',
  defaults: { stalls: 3 },
  build: p => {
    const n = Math.max(2, Math.min(6, p.stalls | 0 || 3)), W = n * 2.7, D = 4;
    const g = grp();
    SM(g, 'stable:' + n, (add, k) => {
      k.box(W, 2.6, 0.18, WOOD, 0, 0, -D / 2);                            // fundo
      for (const s of [-1, 1]) k.box(0.18, 2.6, D, WOOD2, s * W / 2, 0, 0); // lados
      for (let i = 1; i < n; i++) k.box(0.1, 1.3, D * 0.7, WOOD2, -W / 2 + i * (W / n), 0, -D * 0.15); // baias
      for (let i = 0; i <= n; i++) k.box(0.16, 2.6, 0.16, WOOD2, -W / 2 + i * (W / n), 0, D / 2 - 0.1);  // postes
      const roof = new THREE.BoxGeometry(W + 0.6, 0.12, D + 1.0); roof.rotateX(0.22); roof.userData.temp = true;
      add(roof, '#7a6040', 0, 2.95, 0.1);
      for (let i = 0; i < n; i++) { const x = -W / 2 + (i + 0.5) * (W / n); k.box(0.9, 0.35, 0.4, WOOD2, x, 0, -D / 2 + 0.35); k.box(0.8, 0.1, 0.3, '#d8c070', x, 0.33, -D / 2 + 0.35); }
    }, 'wood');
    CM(g, 'stableHay:' + n, (add, k) => { for (let i = 0; i < n; i++) k.sph(0.5, '#d2b860', -W / 2 + (i + 0.3) * (W / n), 0.05, -D / 2 + 1.1, 1.2, 0.35, 1, 8, 5); }, 1);
    return g;
  },
});

/** V8-W2 C: mostruário da bancada da tenda (frente +Z, tampo em y 0.88). Tipos antigos (fruit, bread, cloth, pots) mantêm o visual. */
function tentStock(k, goods, c) {
  const pal = goods === 'cloth' ? ['#7a1420', '#2a3f7a', '#3f6b2a', '#d8a93c'] : goods === 'bread' ? ['#c08a48', '#a8743a', '#e8c890', '#d8b070'] : goods === 'pots' ? ['#a0522d', '#8a6a48', '#6e5236', '#c08050'] : ['#c0262b', '#e8a020', '#3f8a2a', '#e8d040'];
  if (goods === 'meat') {
    for (let i = 0; i < 3; i++) k.box(0.22, 0.5, 0.12, i % 2 ? '#9a2a22' : '#7e1f1a', -0.9 + i * 0.9, 1.5, 0.45);   // carcaças penduradas
    k.box(0.9, 0.12, 0.6, '#8a5a3a', 0.6, 0.94, 0.6);                                                          // tábua de corte
    k.box(0.04, 0.05, 0.36, '#c8c8c8', 0.6, 1.02, 0.66);                                                       // faca
    for (let i = 0; i < 3; i++) k.cyl(0.07, 0.07, 0.36, '#c05a4a', -1.0 + i * 0.4, 0.92, 0.2, 7);            // linguiças
    return;
  }
  if (goods === 'smith') {
    k.box(0.5, 0.3, 0.3, '#3a3a3a', -0.6, 0.97, 0.55); k.box(0.3, 0.12, 0.3, '#4a4a4a', -0.6, 1.14, 0.55);      // bigorna
    for (let i = 0; i < 4; i++) k.box(0.05, 0.5, 0.05, '#b8bcc4', -1.2 + i * 0.25, 1.1, 0.95);                // espadas na estante
    for (let i = 0; i < 3; i++) k.sph(0.14, '#9aa0aa', 0.5 + i * 0.3, 1.0, 0.6, 1, 0.8, 1, 8, 6);             // elmos
    return;
  }
  if (goods === 'apoth') {
    const jars = ['#3f8a2a', '#2a6fa8', '#c88a1a', '#7dc0a0', '#8a3a7a', '#3f8a2a'];
    for (let i = 0; i < 6; i++) k.cyl(0.09, 0.09, 0.22, jars[i], -1.1 + i * 0.44, 0.97, 0.6, 8);               // frascos
    k.lathe([[0, 0], [0.14, 0], [0.16, 0.08], [0.08, 0.14], [0, 0.14]], '#6a6a6a', 0.9, 0.88, 0.4, 9);          // pilão
    return;
  }
  if (goods === 'fish') {
    k.box(2.4, 0.06, 0.6, '#7fb8c8', 0, 0.9, 0.6);                                                       // gelo
    for (let i = 0; i < 4; i++) k.sph(0.13, pal[i % 4], -0.9 + i * 0.6, 0.98, 0.6, 1, 0.45, 2.2, 8, 6);       // peixes
    return;
  }
  if (goods === 'tavern') {
    for (let i = 0; i < 4; i++) k.lathe([[0, 0], [0.09, 0], [0.1, 0.16], [0.07, 0.2], [0, 0.2]], '#d8b060', -1.0 + i * 0.6, 0.88, 0.6, 9); // canecos
    k.cyl(0.28, 0.28, 0.5, '#7a5a34', -1.1, 0.0, -0.1, 10);                                                     // barril em pé
    return;
  }
  if (goods === 'cloth') { for (let i = 0; i < 6; i++) k.box(0.36, 0.12, 0.6, pal[i % 4], -1.1 + i * 0.44, 0.88, 0.6); return; }
  if (goods === 'pots') { for (let i = 0; i < 6; i++) k.lathe([[0, 0], [0.12, 0], [0.16, 0.12], [0.1, 0.24], [0.12, 0.28], [0, 0.28]], pal[i % 4], -1.1 + i * 0.44, 0.88, 0.6, 9); return; }
  for (let i = 0; i < 6; i++) {
    const x = -1.1 + i * 0.44;
    k.box(0.38, 0.1, 0.5, '#8a6a48', x, 0.88, 0.6);
    for (let j = 0; j < 3; j++) k.sph(0.07, pal[(i + j) % 4], x - 0.1 + j * 0.1, 1.03, 0.55 + (j % 2) * 0.1, 1, goods === 'bread' ? 0.7 : 1, goods === 'bread' ? 1.5 : 1, 7, 5);
  }
}

// ---------------------------------------------------------------- V9 (4.1, P5a): plantas de verdade (build/plantKit.js)
/** Folha em losango (2 triângulos) saindo de `base` na direção `d`, com a face virada para o lado de `face`. */
function leaf2(out, base, d, len, wid, face, color, both = false) {
  const { add, norm, cross } = K.vec, sd = norm(cross(face, d)), mid = add(base, d, len * 0.5);
  return K.patch(out, [base, add(mid, sd, wid / 2), add(base, d, len), add(mid, sd, -wid / 2)], [[0, 1, 2], [0, 2, 3]], [K.shade(color, 0.72), color, K.shade(color, 1.2), color], { up: face, both });
}
/** Maço de ervas amarrado pelo cabo em (x, y0, z): pendurado (up = -1) ou em pé dentro de um barril (up = 1). */
function herbBunch(out, x, y0, z, color, len, seed, up = -1) {
  const R = K.prng(seed), { add, norm } = K.vec, n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i + R() * 0.7) / n * PI * 2, c = Math.cos(a), sn = Math.sin(a), spread = (up > 0 ? 0.075 : 0.055) * (0.45 + R() * 0.55), l = len * (0.76 + R() * 0.26);
    const P0 = [x, y0, z], end = [x + c * spread, y0 + up * l, z + sn * spread * 0.7];
    K.patch(out, [[x - 0.004, y0, z], [x + 0.004, y0, z], end], [[0, 1, 2]], K.shade(color, 0.6), { both: true, up: [c, 0, sn] });
    for (let k = 0; k < 5; k++) {
      const t = 0.3 + 0.68 * k / 4, q = add(P0, K.vec.sub(end, P0), t), t2 = a + (k % 2 ? 1.3 : -1.3) + (R() - 0.5);
      leaf2(out, q, norm([Math.cos(t2) * 0.55, up * (k === 4 ? 1.4 : 0.6), Math.sin(t2) * 0.45]), 0.055 + R() * 0.035, 0.026, [c, 0.25, sn], K.shade(color, 0.85 + R() * 0.45), true);
    }
  }
}
/** Raminhos soltos num cesto: folhas em ponta saindo do miolo. */
function herbHeap(out, x, y, z, r, colors, seed) {
  const R = K.prng(seed), { norm } = K.vec;
  for (let i = 0; i < 28; i++) {
    const a = i * 2.39996, d = r * 0.75 * Math.sqrt((i + 0.5) / 28), yaw = a + (R() - 0.5) * 2;
    leaf2(out, [x + Math.cos(a) * d, y + (1 - d / r) * r * 0.45 + R() * 0.035, z + Math.sin(a) * d], norm([Math.cos(yaw), 0.3 + R() * 0.8, Math.sin(yaw)]), r * (0.55 + R() * 0.35), r * 0.24, [0, 1, 0], K.shade(colors[i % colors.length], 0.8 + R() * 0.45), true);
  }
}
const HEDGE_GREEN = ['#2f5a2a', '#3a6b30', '#355f2c', '#44762f'];
/**
 * V9 (F4-P5c): buxo aparado. Miolo fechado quase preto-esverdeado, com manchas de folha na cor dos vértices, topo e quinas
 * ondulados e pontas arredondadas; folhas ovais (4 triângulos) deitadas em escamas sobre a própria superfície do miolo (o pé
 * fica 4 mm acima dele: nenhuma solta no ar). Até 1100 tri/m (1250 até 1,5 m). Miolo e folhas balançam pela mesma função da altura.
 */
function boxHedge(out, sway, L) {
  const R = K.prng(Math.round(L * 10) + 7), { add, sub, norm, cross } = K.vec;
  const sec = [[-0.28, 0], [-0.305, 0.35], [-0.31, 0.7], [-0.29, 0.92], [-0.232, 1.015], [-0.125, 1.065], [0, 1.078], [0.125, 1.065], [0.232, 1.015], [0.29, 0.92], [0.31, 0.7], [0.305, 0.35], [0.28, 0]];   // [z, y] do miolo
  const S = [0];
  for (let j = 1; j < sec.length; j++) S.push(S[j - 1] + Math.hypot(sec[j][0] - sec[j - 1][0], sec[j][1] - sec[j - 1][1]));
  const P = S[S.length - 1], mid = Math.max(1, Math.ceil((L - 0.14) / 0.24)), xs = [-L / 2 - 0.022];
  for (let i = 0; i <= mid; i++) xs.push(-L / 2 + 0.07 + (L - 0.14) * i / mid);
  xs.push(L / 2 + 0.022);
  const ph = [R() * 6.28, R() * 6.28, R() * 6.28], dark = ['#0b1709', '#102010', '#142610', '#1c3315', '#284520'];
  const rows = xs.map((x, i) => {
    const k = i === 0 || i === xs.length - 1 ? 0.84 : 1;   // último anel menor: a ponta arredonda
    return sec.map(([z, y]) => {
      const top = Math.max(0, Math.min(1, (y - 0.82) / 0.2)), side = Math.max(0, Math.min(1, (y - 0.4) / 0.4));
      const wy = 0.038 * Math.sin(x * 5.3 + ph[0]) + 0.024 * Math.sin(x * 11.9 + ph[1] + z * 9);
      const wz = 1 + side * (0.055 * Math.sin(x * 7.1 + ph[2] + (z < 0 ? 2 : 0)) + 0.025 * Math.sin(x * 15.3 + ph[0] + y * 8));
      return [x, y ? (y + top * wy) * (k < 1 && y > 0.7 ? 0.965 : 1) : 0, z * k * wz];
    });
  });
  const tone = y => K.shade(dark[(R() * dark.length) | 0], 0.55 + 0.45 * Math.min(1, y));
  K.grid(out, rows, rows.map(r => r.map(q => tone(q[1]))));
  const caps = [[0, -1], [xs.length - 1, 1]].map(([i, s]) => {
    const pts = [...rows[i], [s * (L / 2 + 0.048), 0.7, 0]], T = sec.map((_, j) => [sec.length, j, (j + 1) % sec.length]);
    K.patch(out, pts, T, pts.map(q => tone(q[1])), { up: [s, 0, 0] });
    return { s, pts, T };
  });
  /** ponto e normal da lateral/topo em (x, s = comprimento de arco no perfil), exatamente sobre os triângulos do miolo */
  const skin = (x, s) => {
    x = Math.max(xs[0], Math.min(xs[xs.length - 1], x)); s = Math.max(0, Math.min(P, s));
    let i = 0, j = 0;
    while (i < xs.length - 2 && x > xs[i + 1]) i++;
    while (j < S.length - 2 && s > S[j + 1]) j++;
    const fx = (x - xs[i]) / (xs[i + 1] - xs[i]), fs = (s - S[j]) / (S[j + 1] - S[j]);
    const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j], d = rows[i + 1][j + 1], low = fs + fx <= 1;
    return low ? { p: add(add(a, sub(b, a), fs), sub(c, a), fx), n: norm(cross(sub(b, a), sub(c, a))) }
      : { p: add(add(d, sub(c, d), 1 - fs), sub(b, d), 1 - fx), n: norm(cross(sub(d, b), sub(c, b))) };
  };
  /** o mesmo para as tampas, em (z, y); fora do contorno o ponto é puxado para dentro */
  const capSkin = ({ s, pts, T }, z, y) => {
    y = Math.max(0.005, y);
    for (let t = 0; t < 40; t++, z *= 0.95, y = 0.6 + (y - 0.6) * 0.95) for (const [i, j, k] of T) {
      const a = pts[i], b = pts[j], c = pts[k], den = (b[1] - c[1]) * (a[2] - c[2]) + (c[2] - b[2]) * (a[1] - c[1]);
      const u = ((b[1] - c[1]) * (z - c[2]) + (c[2] - b[2]) * (y - c[1])) / den, v = ((c[1] - a[1]) * (z - c[2]) + (a[2] - c[2]) * (y - c[1])) / den;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      let n = norm(cross(sub(b, a), sub(c, a)));
      if (n[0] * s < 0) n = [-n[0], -n[1], -n[2]];
      return { p: [u * a[0] + v * b[0] + (1 - u - v) * c[0], y, z], n };
    }
    return { p: pts[sec.length], n: [s, 0, 0] };
  };
  // área a cobrir e quantas folhas cabem no teto
  const capArea = 0.53, area = P * L + 2 * capArea;
  // as curtas (≤ 1,5 m) têm proporcionalmente mais ponta a cobrir: teto de 1250 tri/m
  const max = Math.floor(((L <= 1.5 ? 1240 : 1090) * L - out.idx.length / 3) / 4), cell = area / max, len = Math.sqrt(1.6 * cell / 0.43), wid = len * 0.74;
  /** folha oval dobrada sobre o miolo: `a` sob o pé, `m` sob a parte mais larga, `b` sob a ponta (que se levanta um pouco) */
  const leaf = (a, m, b) => {
    const N = m.n, base = add(a.p, a.n, 0.004), wide = add(m.p, N, 0.006 + R() * 0.012);
    let d = sub(wide, base);
    if (Math.hypot(...d) < 0.02) d = sub([0, 1, 0], add([0, 0, 0], N, N[1]));   // pé e meio presos na borda: aponta para cima
    d = norm(d);
    let tip = add(b.p, b.n, 0.012 + R() * 0.03);
    if (Math.hypot(...sub(tip, wide)) < len * 0.35) tip = add(add(wide, d, len * 0.5), N, 0.01);   // na borda a ponta passa um pouco, fechando a quina
    const w = norm(cross(N, sub(tip, base)));
    const c = K.shade(HEDGE_GREEN[(R() * 4) | 0], (0.72 + R() * 0.62) * (0.8 + 0.3 * Math.min(1, a.p[1])));
    // contorno oval de 6 pontos (4 triângulos); os pontos do contorno seguem os trechos pé-meio-ponta, por cima das curvas
    const on = (t, v) => add(t < 0.4 ? add(base, sub(wide, base), t / 0.4) : add(wide, sub(tip, wide), (t - 0.4) / 0.6), w, wid * v);
    const pts = [base, on(0.4, -0.46), on(0.4, 0.46), on(0.74, -0.39), on(0.74, 0.39), tip];
    for (const q of pts) q[1] = Math.max(0.004, q[1]);
    const ids = K.patch(out, pts, [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4]], [K.shade(c, 0.6), K.shade(c, 1.12), K.shade(c, 0.78), K.shade(c, 1.24), K.shade(c, 0.88), K.shade(c, 1.36)], { up: N });
    const soft = norm([N[0] * 0.8 + (R() - 0.5) * 0.3, N[1] * 0.8 + 0.4, N[2] * 0.8 + (R() - 0.5) * 0.3]);   // luz macia
    // vinco: cada metade vira um pouco para o seu lado, e a luz desenha a nervura do meio
    ids.forEach((id, i) => {
      const k = i === 0 || i === 5 ? 0 : i % 2 ? -0.5 : 0.5, n = norm(add(soft, w, k));
      out.nor[id * 3] = n[0]; out.nor[id * 3 + 1] = n[1]; out.nor[id * 3 + 2] = n[2];
    });
  };
  // laterais e topo: fileiras desencontradas (escamas); nos lados a folha aponta para cima, no alto para qualquer rumo
  const side = max - 2 * Math.round(max * capArea / area), nv = Math.max(1, Math.round(P / Math.sqrt(cell * (L <= 1.5 ? 1 : 1.15))));
  for (let r = 0, done = 0; r < nv; r++) {
    const nu = Math.floor((r + 1) * side / nv) - done, du = L / nu; done += nu;
    for (let i = 0; i < nu; i++) {
      const s = (r + 0.5 + (R() - 0.5) * 0.3) * P / nv;
      const jx = (R() - 0.5) * 0.3;
      let x = -L / 2 + ((i + (r % 2 ? 0.75 : 0.25) + jx) % nu) * du;
      const onTop = Math.abs(s - P / 2) < 0.2;
      let th = onTop ? R() * PI * 2 : (s < P / 2 ? 1 : -1) * PI / 2 + (R() - 0.5) * 1.3;
      // a primeira e a última de cada fileira montam na quina vertical, em pé: sem fenda entre a lateral e a ponta
      const edge = nu > 2 && (i === 0 ? -1 : i === nu - 1 ? 1 : 0);
      if (edge) { x = edge * (L / 2 - 0.035); if (!onTop) th = (s < P / 2 ? 1 : -1) * PI / 2 + (R() - 0.5) * 0.35; }
      else if (nu > 2) x = -L / 2 + 0.035 + (i + (r % 2 ? 0.2 : -0.2) + jx) * (L - 0.07) / (nu - 1);   // o miolo da fileira reparte o vão entre as duas quinas
      const k = len * (0.86 + R() * 0.3), dx = Math.cos(th) * k, ds = Math.sin(th) * k;
      leaf(skin(x - dx * 0.5, s - ds * 0.5), skin(x - dx * 0.12, s - ds * 0.12), skin(x + dx * 0.5, s + ds * 0.5));
    }
  }
  // pontas
  for (const cap of caps) {
    const n = Math.round(max * capArea / area), nr = Math.max(1, Math.round(1.07 / Math.sqrt(cell * 1.15)));
    for (let r = 0, done = 0; r < nr; r++) {
      const nc = Math.floor((r + 1) * n / nr) - done; done += nc;
      const y = (r + 0.5) / nr * 1.07, half = y > 0.95 ? 0.22 : 0.27;
      for (let i = 0; i < nc; i++) {
        const z = -half + ((i + (r % 2 ? 0.75 : 0.25) + (R() - 0.5) * 0.3) % nc) * 2 * half / nc, th = PI / 2 + (R() - 0.5) * 1.3;
        const k = len * (0.86 + R() * 0.3), dz = Math.cos(th) * k, dy = Math.sin(th) * k;
        leaf(capSkin(cap, z - dz * 0.5, y - dy * 0.5), capSkin(cap, z - dz * 0.12, y - dy * 0.12), capSkin(cap, z + dz * 0.5, y + dy * 0.5));
      }
    }
  }
  sway(0, 0.7, 0.4);   // só o alto mexe; miolo e folhas juntos, para o topo não descolar no vento
}
/** Canteiro: terra com torrões, 14 flores (bakeFlower) nas cores do canteiro e folhagem caindo pela beirada. */
function bedPlants(out, sway, seed) {
  const R = K.prng(seed * 97 + 5), NX = 9, NZ = 5, rows = [], cols = [];
  for (let j = 0; j < NZ; j++) {
    rows.push([]); cols.push([]);
    for (let i = 0; i < NX; i++) {
      const edge = i === 0 || j === 0 || i === NX - 1 || j === NZ - 1;
      rows[j].push([-0.93 + 1.86 * i / (NX - 1) + (edge ? 0 : (R() - 0.5) * 0.1), edge ? 0.222 : 0.232 + R() * 0.034, -0.43 + 0.86 * j / (NZ - 1) + (edge ? 0 : (R() - 0.5) * 0.09)]);
      cols[j].push(K.shade('#3a2a1c', edge ? 0.75 : 0.75 + R() * 0.65));
    }
  }
  K.grid(out, rows, cols, { up: [0, 1, 0] });
  for (let i = 0; i < 7; i++) K.clod(out, [-0.84 + R() * 1.68, 0.236, -0.36 + R() * 0.72], 0.022 + R() * 0.022, '#4a3524');
  const pal = [['#e63946', '#f4a261', '#e9c46a'], ['#c77dff', '#ffffff', '#ff8fab'], ['#ffd166', '#ef476f', '#ffffff'], ['#4cc9f0', '#f72585', '#ffd60a']][seed];
  const kinds = [['poppy', 'buttercup', 'daisy'], ['lavender', 'daisy', 'cosmos'], ['buttercup', 'poppy', 'daisy'], ['cosmos', 'poppy', 'daisy']][seed];
  const size = { poppy: 0.94, buttercup: 1.0, daisy: 1.0, cosmos: 1.0, lavender: 0.6 };
  let n = 0;
  for (const [count, z] of [[5, -0.23], [4, 0], [5, 0.23]]) for (let i = 0; i < count; i++, n++) {   // três fileiras desencontradas
    const k = (n + (n / 3 | 0)) % 3, x = (i - (count - 1) / 2) * 0.34 + (R() - 0.5) * 0.12, from = out.pos.length / 3;
    bloom(out, kinds[k], pal[k], x, 0.232, z + (R() - 0.5) * 0.08, R() * PI * 2, size[kinds[k]] * (0.8 + R() * 0.24), null, 1.8);
    sway(from, 0.232, 0.36);
    for (let j = 0; j < 4; j++) {   // roseta de folhas no pé de cada flor, cobrindo a terra
      const a = j * PI / 2 + n + R() * 0.8;
      leaf2(out, [x, 0.248 + R() * 0.012, z], K.vec.norm([Math.cos(a), 0.18 + R() * 0.45, Math.sin(a)]), 0.14 + R() * 0.05, 0.095, [0, 1, 0], K.shade('#3d7a2f', 0.7 + R() * 0.6));
    }
  }
  const { norm } = K.vec, green = () => K.shade('#3d7a2f', 0.75 + R() * 0.6);
  for (let i = 0; i < 12; i++) {   // tufos na beirada, caindo por cima da moldura
    const a = (i + R() * 0.6) / 12 * 5.2;
    const [x, z, yaw] = a < 1.8 ? [-0.9 + a, 0.42, PI / 2] : a < 2.6 ? [0.92, 0.4 - (a - 1.8), 0] : a < 4.4 ? [0.9 - (a - 2.6), -0.42, -PI / 2] : [-0.92, -0.4 + (a - 4.4), PI];
    for (let j = 0; j < 3; j++) {
      const w = yaw + (j - 1) * 0.85 + (R() - 0.5) * 0.4, c = Math.cos(w), sn = Math.sin(w), el = j === 1 ? -0.2 - R() * 0.25 : 0.2 + R() * 0.5;
      leaf2(out, [x, 0.255, z], norm([c, el, sn]), 0.12 + R() * 0.04, 0.08, [c * 0.3, 1, sn * 0.3], green(), true);
    }
  }
}

// W4 (estabelecimentos): peças pequenas de feira (tudo dentro de um fill de colored(): UMA malha por tenda/monte).
const WOODC = '#7a5230', HOOP = '#3a3a3a', WICKER = '#b88a50';
const mrow = (n, x0, x1, f) => { for (let i = 0; i < n; i++) f(n === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * i / (n - 1), i); };
const mcrate = (k, x, y, z, w = 0.5, h = 0.3, d = 0.4, ry = 0, c = WOODC) => { k.box(w, h, d, c, x, y, z, ry); k.box(w - 0.06, 0.02, d - 0.06, '#4a3018', x, y + h, z, ry); };
const mheap = (k, x, y, z, r, n, cols, sy = 1) => { for (let i = 0; i < n; i++) { const a = i * 2.4; k.sph(r, cols[i % cols.length], x + Math.cos(a) * r * 0.9 * (i % 3 ? 1 : 0.4), y + r * sy * (0.6 + (i % 3) * 0.55), z + Math.sin(a) * r * 0.9 * (i % 3 ? 1 : 0.4), 1, sy, 1, 7, 5); } };
const mbasket = (k, x, y, z, r, h, cols, n = 6) => { k.cyl(r, r * 0.78, h, WICKER, x, y, z, 9); k.cyl(r * 1.02, r * 1.02, 0.03, '#8a6430', x, y + h - 0.03, z, 9); mheap(k, x, y + h, z, r * 0.36, n, cols); };
const mbarrel = (k, x, y, z, r = 0.3, h = 0.7, c = '#7a5a34') => { k.cyl(r, r, h, c, x, y, z, 10); for (const t of [0.18, 0.78]) k.cyl(r * 1.04, r * 1.04, 0.04, HOOP, x, y + h * t - 0.02, z, 10); k.cyl(r * 0.92, r * 0.92, 0.02, '#5a3e20', x, y + h, z, 10); };
const msack = (k, x, y, z, c, s = 1, ry = 0) => { k.sph(0.21 * s, c, x, y + 0.17 * s, z, 1, 0.95, 0.8, 8, 6); k.cyl(0.07 * s, 0.1 * s, 0.1 * s, c, x, y + 0.3 * s, z, 6); };
const mrope = (k, x, y0, y1, z) => k.box(0.012, y1 - y0, 0.012, '#8a7048', x, y0, z);
const TAVERN_PAL = ['#3f6b2a', '#6a3a1a', '#d8b060', '#8a3a7a'];

/** W4 (estabelecimentos): mercadoria em 3 níveis (prateleira de fundo, degrau na bancada, barra de pendurar) + itens no chão em
 *  frente, coerentes com o tipo da tenda. Frente +Z; tampo da bancada em y 0.88; vendedor em z ≈ -0.2; freguês em z ≈ 1.75. */
function tentTiers(k, goods, add) {
  // estrutura comum: prateleira de fundo (2 tábuas), degrau do 2º nível sobre a bancada e barra de pendurar na frente
  k.box(2.7, 0.04, 0.3, WOOD2, 0, 0.95, -1.05); k.box(2.7, 0.04, 0.3, WOOD2, 0, 1.5, -1.05);
  for (const s of [-1, 1]) k.box(0.05, 1.6, 0.3, WOOD2, s * 1.35, 0, -1.05);
  k.box(2.6, 0.28, 0.26, WOOD2, 0, 0.88, 0.3);
  k.box(2.9, 0.04, 0.04, WOOD2, 0, 1.95, 1.18);
  const S1 = 0.99, S2 = 1.54, T2 = 1.16, HZ = 1.18;   // níveis: prateleira baixa, alta, degrau; z da barra
  const L = -1.3, Rr = 1.3, GZ = 1.6;                  // x do chão à esquerda/direita; z do chão (fora do colisor, freguês fica em x≈0)
  if (goods === 'fruit') {
    mrow(4, -1.0, 1.0, x => { mcrate(k, x, S1, -1.05, 0.4, 0.14, 0.26); mheap(k, x, S1 + 0.14, -1.05, 0.07, 5, ['#c0262b', '#6fa04a', '#e8a020']); });
    mrow(5, -1.1, 1.1, (x, i) => k.cyl(0.08, 0.08, 0.2, ['#8a3a7a', '#c88a1a', '#a02a2a'][i % 3], x, S2 + 0.04, -1.05, 8));
    mrow(5, -1.0, 1.0, (x, i) => {   // V9 (4.1): as verdes viram repolhos (roseta); as laranja continuam frutas
      if (i === 0 || i === 3) k.sph(0.13, '#e0801a', x, T2 + 0.12, 0.3, 1, 0.9, 1, 8, 6);
      else addPlants(add, out => cabbageHead(out, [x, T2, 0.3], 0.12, i + 3, [null, '#6fa04a', '#8fae48', null, '#7fa850'][i]));
    });
    mrow(6, -1.2, 1.2, (x, i) => { mrope(k, x, 1.55, 1.95, HZ); mheap(k, x, 1.5, HZ, 0.05, 3, i % 2 ? ['#d8c8a0'] : ['#8a3a7a'], 1); });
    mcrate(k, L, 0, GZ, 0.55, 0.32, 0.45, 0.2); mheap(k, L, 0.32, GZ, 0.1, 7, ['#c0262b', '#d85a20']);
    mbasket(k, L + 0.62, 0, GZ + 0.15, 0.22, 0.28, ['#e0801a', '#e8a020']); mbasket(k, Rr, 0, GZ, 0.25, 0.3, ['#6fa04a', '#7ab04a', '#c8d040']); mcrate(k, Rr + 0.45, 0, GZ + 0.35, 0.4, 0.22, 0.34, -0.3);
    return;
  }
  if (goods === 'bread') {
    mrow(5, -1.1, 1.1, x => k.sph(0.13, '#c08a48', x, S1 + 0.1, -1.05, 1.4, 0.7, 1, 8, 6));
    mrow(4, -0.9, 0.9, (x, i) => { k.cyl(0.2, 0.2, 0.1, i % 2 ? '#e8c860' : '#f0d878', x, S2 + 0.04, -1.05, 12); k.cyl(0.2, 0.2, 0.1, '#e8c860', x, S2 + 0.14, -1.05, 12); });
    mrow(6, -1.1, 1.1, (x, i) => k.box(0.1, 0.07, 0.42, ['#c08a48', '#d8a860'][i % 2], x, T2, 0.3 + (i % 2) * 0.03, 0.15 * (i % 3 - 1)));
    mrow(4, -0.9, 0.9, (x, i) => { mrope(k, x, 1.6, 1.95, HZ); k.box(0.08, 0.34, 0.08, '#c8923e', x, 1.28, HZ); });
    msack(k, L, 0, GZ, '#e8e0d0'); msack(k, L + 0.4, 0, GZ + 0.1, '#d8d0c0', 0.9); msack(k, L + 0.2, 0.3, GZ, '#e8e0d0', 0.85);
    mbasket(k, L + 0.55, 0, GZ + 0.55, 0.23, 0.26, ['#c08a48', '#d8a860', '#a8743a'], 8);
    mbarrel(k, Rr, 0, GZ, 0.26, 0.6, '#8a6a44'); k.cyl(0.22, 0.22, 0.1, '#e8c860', Rr, 0.6, GZ, 12); k.cyl(0.22, 0.22, 0.1, '#f0d878', Rr, 0.7, GZ, 12);
    mbasket(k, Rr + 0.5, 0, GZ + 0.4, 0.2, 0.22, ['#d8a860', '#c08a48'], 7);
    return;
  }
  if (goods === 'cloth') {
    const pal = ['#7a1420', '#2a3f7a', '#3f6b2a', '#d8a93c', '#6b1f5a', '#e8e0d0'];
    mrow(4, -1.0, 1.0, (x, i) => { for (let j = 0; j < 4; j++) k.box(0.4, 0.06, 0.26, pal[(i + j) % 6], x, S1 + j * 0.06, -1.05); });
    mrow(6, -1.15, 1.15, (x, i) => k.cyl(0.07, 0.07, 0.42, pal[i], x, S2 + 0.04, -1.05, 8));
    mrow(5, -1.0, 1.0, (x, i) => k.cyl(0.07, 0.07, 0.5, pal[(i + 2) % 6], x, T2 + 0.07, 0.3, 8, 0, PI / 2));
    mrow(6, -1.2, 1.2, (x, i) => { k.box(0.34, 0.75, 0.02, pal[(i * 2) % 6], x, 1.18, HZ); k.box(0.34, 0.06, 0.022, pal[(i * 2 + 3) % 6], x, 1.18, HZ); });
    mbarrel(k, L, 0, GZ, 0.28, 0.6); mrow(4, L - 0.12, L + 0.12, (x, i) => k.cyl(0.05, 0.05, 0.5, pal[i], x, 0.6, GZ + (i % 2 ? 0.08 : -0.08), 7));
    mcrate(k, L + 0.65, 0, GZ + 0.2, 0.5, 0.3, 0.4); for (let j = 0; j < 4; j++) k.box(0.44, 0.07, 0.34, pal[(j + 1) % 6], L + 0.65, 0.3 + j * 0.07, GZ + 0.2);
    for (let j = 0; j < 5; j++) k.box(0.5, 0.07, 0.36, pal[(j + 3) % 6], Rr, j * 0.07, GZ); mcrate(k, Rr + 0.55, 0, GZ + 0.25, 0.4, 0.34, 0.4, 0.4); k.sph(0.14, '#d8c090', Rr + 0.55, 0.45, GZ + 0.25, 1, 0.8, 1, 7, 5);
    return;
  }
  if (goods === 'pots') {
    const pal = ['#a0522d', '#8a6a48', '#6e5236', '#c08050'];
    mrow(5, -1.1, 1.1, (x, i) => k.lathe([[0, 0], [0.12, 0], [0.16, 0.12], [0.1, 0.24], [0.12, 0.28], [0, 0.28]], pal[i % 4], x, S1, -1.05, 9));
    mrow(6, -1.15, 1.15, (x, i) => k.lathe([[0, 0], [0.07, 0], [0.1, 0.07], [0.12, 0.14], [0, 0.14]], pal[(i + 1) % 4], x, S2, -1.05, 8));
    mrow(4, -0.9, 0.9, (x, i) => { for (let j = 0; j < 3; j++) k.lathe([[0, 0], [0.12, 0], [0.16, 0.04], [0, 0.04]], pal[(i + j) % 4], x, T2 + j * 0.04, 0.3, 9); });
    mrow(5, -1.0, 1.0, (x, i) => { mrope(k, x, 1.62, 1.95, HZ); k.lathe([[0, 0], [0.08, 0], [0.1, 0.1], [0.06, 0.16], [0, 0.16]], pal[i % 4], x, 1.5, HZ, 8); });
    for (const [x, z, s] of [[L, GZ, 1], [L + 0.55, GZ + 0.1, 0.75]]) k.lathe([[0, 0], [0.18, 0], [0.3, 0.2], [0.28, 0.5], [0.16, 0.66], [0.2, 0.74], [0, 0.74]], pal[(x > L ? 0 : 3)], x, 0, z, 10, s);
    for (let j = 0; j < 3; j++) k.lathe([[0, 0], [0.16, 0], [0.22, 0.1], [0.18, 0.18], [0, 0.18]], pal[j], Rr, j * 0.17, GZ, 10);
    for (let j = 0; j < 2; j++) k.lathe([[0, 0], [0.12, 0], [0.18, 0.12], [0.1, 0.26], [0, 0.26]], pal[j + 1], Rr + 0.5, 0, GZ + 0.15 + j * 0.3, 9);
    return;
  }
  if (goods === 'apoth') {
    const jars = ['#3f8a2a', '#2a6fa8', '#c88a1a', '#7dc0a0', '#8a3a7a', '#a02a2a'];
    mrow(6, -1.15, 1.15, (x, i) => { k.cyl(0.07, 0.08, 0.2, jars[i], x, S1, -1.05, 8); k.sph(0.045, '#c8b890', x, S1 + 0.22, -1.05, 1, 1, 1, 6, 4); });
    mrow(5, -1.1, 1.1, (x, i) => k.cyl(0.1, 0.1, 0.26, jars[(i + 2) % 6], x, S2, -1.05, 9));
    mrow(7, -1.1, 1.1, (x, i) => k.cyl(0.04, 0.05, 0.2, jars[(i + 1) % 6], x, T2, 0.3, 7));
    const herbs = ['#4f8a3a', '#7a6aa8', '#8aa850'];   // V9 (4.1): maços de raminhos
    mrow(6, -1.2, 1.2, (x, i) => { mrope(k, x, 1.62, 1.95, HZ); addPlants(add, out => herbBunch(out, x, 1.62, HZ, herbs[i % 3], 0.3, i + 1)); });
    mbarrel(k, L, 0, GZ, 0.24, 0.5, '#6a5a3a'); mrow(3, L - 0.1, L + 0.1, (x, i) => addPlants(add, out => herbBunch(out, x, 0.5, GZ, herbs[i], 0.3, i + 11, 1)));
    mcrate(k, L + 0.6, 0, GZ + 0.15, 0.45, 0.28, 0.36); mrow(3, L + 0.48, L + 0.72, (x, i) => k.cyl(0.07, 0.08, 0.2, jars[i], x, 0.28, GZ + 0.15, 8));
    k.lathe([[0, 0], [0.2, 0], [0.3, 0.2], [0.26, 0.42], [0.14, 0.52], [0, 0.52]], '#5a8a6a', Rr, 0, GZ, 10); mbasket(k, Rr + 0.5, 0, GZ + 0.2, 0.2, 0.22, herbs, 0); k.cyl(0.18, 0.18, 0.006, '#5a4020', Rr + 0.5, 0.218, GZ + 0.2, 9); addPlants(add, out => herbHeap(out, Rr + 0.5, 0.21, GZ + 0.2, 0.2, herbs, 31));
    return;
  }
  if (goods === 'fish') {
    const pal = ['#8a9aa8', '#b8c0c8', '#c0782a', '#7a8a98'];
    mrow(3, -0.9, 0.9, (x, i) => { k.box(0.7, 0.07, 0.26, '#8a6a48', x, S1, -1.05); k.box(0.66, 0.02, 0.22, '#9fd0dc', x, S1 + 0.07, -1.05); mrow(3, x - 0.22, x + 0.22, (xx, j) => k.sph(0.07, pal[(i + j) % 4], xx, S1 + 0.12, -1.05, 1, 0.45, 2.2, 7, 5)); });
    mrow(5, -1.1, 1.1, (x, i) => k.sph(0.09, pal[i % 4], x, S2 + 0.08, -1.05, 1, 0.5, 2.0, 7, 5));
    mrow(5, -1.0, 1.0, (x, i) => { k.box(0.4, 0.04, 0.2, '#9fd0dc', x, T2, 0.3); k.sph(0.07, pal[i % 4], x, T2 + 0.07, 0.3, 1, 0.45, 2.2, 7, 5); });
    mrow(5, -1.1, 1.1, (x, i) => { mrope(k, x, 1.55, 1.95, HZ); k.sph(0.06, '#a8845a', x, 1.42, HZ, 0.45, 2.4, 0.6, 7, 5); });
    for (const [x, z] of [[L, GZ], [L + 0.6, GZ + 0.2]]) { k.cyl(0.26, 0.2, 0.3, '#6a5a44', x, 0, z, 10); k.cyl(0.22, 0.22, 0.02, '#9fd0dc', x, 0.3, z, 10); mheap(k, x, 0.31, z, 0.07, 4, pal, 0.5); }
    k.sph(0.34, '#5a6a50', Rr, 0.12, GZ, 1.3, 0.35, 1, 8, 5); mbarrel(k, Rr + 0.55, 0, GZ + 0.15, 0.2, 0.4, '#6a5a44'); mcrate(k, Rr - 0.1, 0, GZ + 0.55, 0.45, 0.2, 0.32, 0.3); mheap(k, Rr - 0.1, 0.2, GZ + 0.55, 0.06, 4, pal, 0.5);
    return;
  }
  if (goods === 'meat') {
    mrow(4, -1.0, 1.0, (x, i) => k.box(0.32, 0.1, 0.2, i % 2 ? '#9a2a22' : '#c05a4a', x, S1, -1.05, 0.2 * (i % 3 - 1)));
    mrow(4, -1.0, 1.0, (x, i) => { k.cyl(0.1, 0.1, 0.12, '#e8d8a0', x, S2, -1.05, 10); k.cyl(0.07, 0.07, 0.16, '#d8c080', x + 0.2 - (i % 2) * 0.05, S2, -1.05, 8); });
    mrow(5, -1.0, 1.0, (x, i) => k.cyl(0.05, 0.05, 0.26, '#b0463a', x, T2 + 0.05, 0.3 + (i % 2) * 0.04, 8, 0, PI / 2));
    mrow(4, -1.0, 1.0, (x, i) => { mrope(k, x, 1.5, 1.95, HZ); k.sph(0.13, i % 2 ? '#8a3a2a' : '#a8483a', x, 1.4, HZ, 0.9, 1.3, 0.9, 8, 6); });
    k.cyl(0.22, 0.25, 0.5, '#8a6a48', L, 0, GZ, 9); k.box(0.04, 0.05, 0.36, '#c8c8c8', L, 0.52, GZ); k.box(0.1, 0.12, 0.05, '#4a3018', L - 0.05, 0.52, GZ);
    mbarrel(k, L + 0.6, 0, GZ + 0.15, 0.24, 0.55, '#6a4a2e'); mcrate(k, Rr, 0, GZ, 0.5, 0.3, 0.4, 0.1); mrow(3, Rr - 0.15, Rr + 0.15, (x, i) => k.box(0.2, 0.08, 0.14, '#9a2a22', x, 0.3 + (i % 2) * 0.08, GZ));
    k.cyl(0.18, 0.15, 0.3, '#7a7a7a', Rr + 0.55, 0, GZ + 0.2, 9);
    return;
  }
  if (goods === 'smith') {
    mrow(4, -1.0, 1.0, x => { k.sph(0.12, '#9aa0aa', x, S1 + 0.09, -1.05, 1, 0.8, 1, 8, 6); k.box(0.04, 0.1, 0.02, '#6a6a6a', x, S1 + 0.1, -0.94); });
    mrow(6, -1.15, 1.15, (x, i) => i % 2 ? k.torus(0.05, 0.012, '#8a8e96', x, S2 + 0.07, -1.05, 0) : k.box(0.03, 0.26, 0.015, '#b8bcc4', x, S2, -1.05, 0, 0, 0.1));
    mrow(5, -1.0, 1.0, (x, i) => { k.box(0.04, 0.2, 0.04, '#6a4a2a', x, T2, 0.3, 0, 0, PI / 2); k.box(0.1, 0.07, 0.06, '#4a4a52', x + 0.08, T2 + 0.06, 0.3); });
    mrow(3, -0.9, 0.9, (x, i) => { mrope(k, x, 1.78, 1.95, HZ); k.cyl(0.26, 0.26, 0.035, ['#7a1420', '#2a3f7a', '#3f6b2a'][i], x, 1.5, HZ, 14, PI / 2); k.sph(0.07, '#b8bcc4', x, 1.76, HZ + 0.03, 1, 1, 0.6, 7, 5); });
    mbarrel(k, L, 0, GZ, 0.25, 0.6, '#5a4a3a'); mrow(5, L - 0.12, L + 0.12, (x, i) => k.rod([x, 0.55, GZ + (i - 2) * 0.03], [x + (i - 2) * 0.05, 1.15 + (i % 2) * 0.15, GZ + (i - 2) * 0.05], 0.018, i % 2 ? '#b8bcc4' : '#8a6a3a'));
    k.box(0.5, 0.3, 0.3, '#3a3a3a', L + 0.65, 0.22, GZ + 0.25, 0.3); k.box(0.7, 0.22, 0.4, '#5a4a3a', L + 0.65, 0, GZ + 0.25, 0.3);
    for (let j = 0; j < 4; j++) k.cyl(0.3 - j * 0.015, 0.3 - j * 0.015, 0.035, ['#7a1420', '#2a3f7a', '#d8a93c', '#3f6b2a'][j], Rr, j * 0.04, GZ, 14);
    mcrate(k, Rr + 0.55, 0, GZ + 0.2, 0.45, 0.3, 0.4, 0.2); mrow(3, Rr + 0.42, Rr + 0.68, x => k.sph(0.11, '#9aa0aa', x, 0.38, GZ + 0.2, 1, 0.8, 1, 7, 5));
    return;
  }
  if (goods === 'tavern') {
    mrow(6, -1.15, 1.15, (x, i) => { k.cyl(0.05, 0.06, 0.22, TAVERN_PAL[i % 2], x, S1, -1.05, 7); k.cyl(0.02, 0.025, 0.08, TAVERN_PAL[i % 2], x, S1 + 0.22, -1.05, 6); });
    mrow(5, -1.0, 1.0, x => k.lathe([[0, 0], [0.09, 0], [0.1, 0.16], [0.07, 0.2], [0, 0.2]], '#d8b060', x, S2, -1.05, 9));
    mrow(4, -0.9, 0.9, (x, i) => { k.cyl(0.1, 0.1, 0.16, '#6a4a2e', x, T2, 0.3, 9); k.box(0.1, 0.02, 0.12, '#d8d0b8', x, T2 + 0.16, 0.3); });
    mrow(5, -1.0, 1.0, (x, i) => { mrope(k, x, 1.6, 1.95, HZ); k.lathe([[0, 0], [0.07, 0], [0.08, 0.13], [0.06, 0.16], [0, 0.16]], '#c8a050', x, 1.44, HZ, 8); });
    mbarrel(k, L, 0, GZ, 0.3, 0.75, '#7a5a34'); k.cyl(0.03, 0.03, 0.1, '#c8a050', L, 0.4, GZ + 0.3, 6, PI / 2);
    for (const [x, z] of [[L + 0.7, GZ + 0.1], [Rr + 0.55, GZ + 0.35]]) { k.cyl(0.18, 0.18, 0.4, WOOD, x, 0, z, 8); k.cyl(0.2, 0.2, 0.04, '#8a6a48', x, 0.4, z, 8); }
    mbarrel(k, Rr, 0, GZ, 0.27, 0.65, '#6a4a2e'); k.cyl(0.2, 0.2, 0.45, '#7a5a34', Rr - 0.1, 0, GZ + 0.62, 9, 0, PI / 2);
    return;
  }
}

// ======================== TENDA DE FEIRA LISTRADA
def('market-tent', {
  label: 'Tenda de feira', category: 'Cidade medieval', icon: '⛺', collider: 'box', surface: 'wood',
  defaults: { color: '#b3201f', goods: 'fruit' },
  build: p => {
    const c = hex(p.color) || '#b3201f', goods = p.goods || 'fruit', tiers = !!p.tiers; // W4: tiers só nos geradores novos (tendas salvas e de guerra não mudam)
    const g = grp();
    CM(g, `mtent:${c}:${goods}:${tiers ? 1 : 0}`, (add, k) => {
      const W = 3.0, D = 2.4, H = 2.2;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.08, H, 0.08, WOOD2, sx * W / 2, 0, sz * D / 2);
      // telhado de duas águas listrado
      const n = 8;
      // V8 (D2, 5.2c): nas tendas novas (tiers) o pano é desbotado (listras lavadas) e a barra da frente é recortada em dentes
      const fc = tiers ? (() => { const a = new THREE.Color(c).lerp(new THREE.Color('#cdbf9c'), 0.28), b = new THREE.Color('#e8dcc0'); return ['#' + a.getHexString(), '#' + b.getHexString()]; })() : [c, '#f2ead8'];
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + (i + 0.5) * (W / n);
        for (const s of [-1, 1]) { const pl = new THREE.BoxGeometry(W / n, 0.03, D / 2 + 0.3); pl.rotateX(s * 0.42); pl.userData.temp = true; add(pl, i % 2 ? fc[1] : fc[0], x, H + 0.32, s * (D / 4 + 0.05)); }
      }
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + (i + 0.5) * (W / n), col = i % 2 ? fc[0] : fc[1];
        k.box(W / n, tiers ? 0.12 : 0.25, 0.02, i % 2 ? fc[0] : fc[1], x, tiers ? H - 0.12 : H - 0.25, D / 2 + 0.15);   // franja
        if (tiers) k.cone(W / n * 0.36, 0.14, col, x, H - 0.26, D / 2 + 0.15, 4, PI, 0);
      }
      // bancada com mercadorias (frente +Z)
      k.box(W - 0.3, 0.08, 0.8, WOOD, 0, 0.8, 0.6); k.box(W - 0.3, 0.8, 0.06, WOOD2, 0, 0, 0.98);
      tentStock(k, goods, c);   // V8-W2 C: mostruário por tipo de loja (açougue, ferraria, boticário, taverna...)
      if (tiers) tentTiers(k, goods, add);   // W4 (estabelecimentos): 2º e 3º níveis, itens pendurados e itens no chão em frente (params.tiers)
      k.box(0.5, 0.45, 0.4, WOOD, -1.1, 0, -0.6); k.box(0.5, 0.45, 0.4, WOOD2, 0.9, 0, -0.75);   // caixotes atrás
    }, 0.85);
    return g;
  },
});

// ======================== CHAFARIZ DE PEDRA
def('garden-fountain', {
  label: 'Chafariz de pedra', category: 'Cidade medieval', icon: '⛲', collider: 'box', surface: 'stone',
  ownBox: true, segments: (e, root) => basinSegments(e, root, { rimR: 1.41, rimTop: 0.6, rimT: 0.18, colR: 0.65, colTop: 2.52, n: 8 }), // V9 (2.2b)
  defaults: {},
  build: () => {
    const g = grp();
    SM(g, 'gfount', (add, k) => {
      k.cyl(1.5, 1.6, 0.6, STONE2, 0, 0, 0, 8);
      k.cyl(1.32, 1.32, 0.05, '#3f7f9a', 0, 0.5, 0, 8);
      k.cyl(0.22, 0.28, 1.3, STONE, 0, 0.5, 0, 10);
      k.cyl(0.65, 0.3, 0.25, STONE, 0, 1.6, 0, 12);
      k.cyl(0.55, 0.55, 0.03, '#4a90aa', 0, 1.78, 0, 12);
      k.cyl(0.08, 0.12, 0.5, STONE2, 0, 1.8, 0, 8); k.sph(0.14, STONE, 0, 2.38, 0);
    }, 'marble');
    CM(g, 'gfountW', (add, k) => { for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; rod(add, [Math.cos(a) * 0.5, 1.78, Math.sin(a) * 0.5], [Math.cos(a) * 0.95, 0.56, Math.sin(a) * 0.95], 0.02, '#a8d8ea', 4); } }, 0.1, 0.2);
    return g;
  },
});

// ======================== SEBE, CANTEIRO DE FLORES
def('hedge', {
  label: 'Sebe', category: 'Cidade medieval', icon: '🌳', collider: 'box', surface: 'grass',
  defaults: { length: 4 },
  build: p => {
    const L = Math.max(1, Math.min(20, Math.round((+p.length || 4) * 2) / 2));
    const g = grp();
    M(g, colored('hedge:' + L, add => addPlants(add, (out, sway) => boxHedge(out, sway, L))), swayMat(0.95, 0, 'under'));   // V9 (4.1)
    return g;
  },
});
def('flower-bed', {
  label: 'Canteiro de flores', category: 'Cidade medieval', icon: '🌷', collider: 'none', surface: 'grass',
  defaults: { seed: 1 },
  build: p => {
    const seed = (p.seed | 0) % 4;
    const g = grp();
    M(g, colored('fbed:' + seed, (add, k) => {   // V9 (4.1): a moldura continua; terra, flores e folhagem vêm do kit
      k.box(2.0, 0.22, 1.0, '#6b4e30', 0, 0, 0);
      addPlants(add, (out, sway) => bedPlants(out, sway, seed));
    }), swayMat(0.9, 0, 'flower'));
    return g;
  },
});

// ======================== PLANTAÇÃO, ESPANTALHO, MEDA DE FENO
// V9 (4.3): plantas de verdade, uma a uma (build/crops) e espantalho com pano, palha e corvos (build/scarecrow.js).
def('crop-field', {
  label: 'Plantação', category: 'Cidade medieval', icon: '🌾', collider: 'none', surface: 'dirt',
  defaults: { w: 10, d: 8, kind: 'wheat' },
  build: (p, ctx) => buildCropField(p, ctx),
});
def('scarecrow', {
  label: 'Espantalho', category: 'Cidade medieval', icon: '🎃', collider: 'none', surface: 'wood',
  defaults: {},
  build: (p, ctx) => buildScarecrow(p, ctx),
});
def('haystack', {
  label: 'Meda de feno', category: 'Cidade medieval', icon: '🌾', collider: 'box', surface: 'grass',
  defaults: {},
  build: (p, ctx) => buildHaystack(p, ctx),
});

// ======================== W4 (estabelecimentos): MERCADORIAS SOLTAS DA FEIRA (uma malha por peça; sem luz, sem animação)
// params.kind: barrels | crates | sacks | barrow | cages | bales | baskets | weapons | cloth | pots | fish | handcart; params.seed 0-3 muda cores e posições.
// Centradas na origem, frente +Z, cabem em ~1,3 × 1,0 m (handcart 1,2 × 2,0 m).
const CLUTTER = {
  barrels: (k, r) => {
    mbarrel(k, -0.32, 0, 0, 0.3, 0.72, r() < 0.5 ? '#7a5a34' : '#6a4a2e'); mbarrel(k, 0.32, 0, -0.05, 0.3, 0.7, '#8a6a44');
    mbarrel(k, 0, 0, 0.5, 0.24, 0.5, '#5a4a3a'); k.cyl(0.26, 0.26, 0.6, '#6a4a2e', 0.05, 0.72, -0.15, 10, 0, PI / 2); k.cyl(0.03, 0.03, 0.1, '#c8a050', 0.05, 0.3, 0.55, 6, PI / 2);
  },
  crates: (k, r) => {
    mcrate(k, -0.35, 0, 0, 0.7, 0.4, 0.55); mcrate(k, 0.38, 0, 0.05, 0.7, 0.4, 0.55, 0.1); mcrate(k, 0, 0.4, 0, 0.7, 0.4, 0.55, -0.12 + r() * 0.2);
    mheap(k, 0, 0.8, 0, 0.1, 8, r() < 0.5 ? ['#c0262b', '#e8a020', '#6fa04a'] : ['#6fa04a', '#7ab04a', '#c8d040']); mcrate(k, 0.1, 0, 0.65, 0.5, 0.26, 0.4, 0.3); mheap(k, 0.1, 0.26, 0.65, 0.08, 5, ['#e0801a', '#d85a20']);
  },
  sacks: (k, r) => {
    const cs = ['#e0d8c4', '#cbb890', '#d8c8a0', '#bfae88'];
    mrow(3, -0.5, 0.5, (x, i) => msack(k, x, 0, 0, cs[(i + (r() * 4 | 0)) % 4], 1.05)); mrow(2, -0.28, 0.28, (x, i) => msack(k, x, 0.32, 0, cs[(i + 1) % 4], 1));
    msack(k, 0, 0.62, -0.02, cs[2], 0.95); msack(k, -0.4, 0, 0.45, cs[1], 1); msack(k, 0.12, 0, 0.5, cs[0], 0.9, 0.5);
  },
  barrow: (k, r) => {
    k.box(0.7, 0.05, 0.9, '#6a5236', 0, 0.38, 0.15, 0); for (const s of [-1, 1]) { k.box(0.05, 0.28, 0.9, '#7a5a3a', s * 0.35, 0.4, 0.15); }
    k.box(0.7, 0.28, 0.05, '#7a5a3a', 0, 0.4, 0.6); k.box(0.7, 0.2, 0.05, '#6a5236', 0, 0.4, -0.3);
    k.cyl(0.2, 0.2, 0.06, '#3a2a1a', 0, 0.2, 0.7, 12, 0, PI / 2); for (const s of [-1, 1]) { k.rod([s * 0.3, 0.38, -0.25], [s * 0.4, 0.74, -0.85], 0.025, '#7a5a3a'); k.rod([s * 0.3, 0.38, -0.2], [s * 0.3, 0.0, -0.22], 0.022, '#5a4028'); }
    if (r() < 0.5) mheap(k, 0, 0.43, 0.15, 0.13, 9, ['#c0262b', '#6fa04a', '#e8a020']); else { k.sph(0.38, '#d2b860', 0, 0.55, 0.12, 1, 0.55, 1.2, 8, 5); }
    mbasket(k, -0.7, 0, 0.3, 0.2, 0.22, ['#6fa04a', '#c8d040'], 6);
  },
  cages: (k, r) => {
    const cage = (y, c) => { k.box(0.9, 0.04, 0.6, '#7a5a3a', 0, y, 0); k.box(0.9, 0.04, 0.6, '#7a5a3a', 0, y + 0.46, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.04, 0.46, 0.04, '#6a4a2a', sx * 0.43, y, sz * 0.28); mrow(7, -0.36, 0.36, x => k.box(0.014, 0.42, 0.014, '#a89870', x, y + 0.04, 0.29)); mrow(2, -0.2, 0.2, (x, i) => { k.sph(0.12, c[i % c.length], x, y + 0.2, -0.02, 0.85, 0.9, 1.2, 8, 6); k.sph(0.05, c[i % c.length], x, y + 0.34, 0.1, 1, 1, 1, 6, 4); k.box(0.015, 0.04, 0.05, '#d01818', x, y + 0.4, 0.1); }); };
    cage(0.04, ['#f2ece0', '#c8863a']); cage(0.5, r() < 0.5 ? ['#c8863a', '#f2ece0'] : ['#3a2a20', '#d8d0c0']);
    k.box(0.5, 0.18, 0.4, '#8a6a44', 0.8, 0, 0.1); mheap(k, 0.8, 0.18, 0.1, 0.05, 6, ['#f2ece0', '#d8c8a0']); // caixa de ovos
  },
  bales: (k, r) => {
    for (const [x, y, z, ry] of [[-0.45, 0, 0, 0], [0.5, 0, 0.05, 0.12], [0.02, 0.5, 0, 0.7 + r() * 0.3]]) { k.box(1.0, 0.5, 0.55, '#d2b860', x, y, z, ry); for (const s of [-0.28, 0.28]) k.box(0.025, 0.52, 0.57, '#6a5a3a', x + Math.cos(ry) * s, y, z - Math.sin(ry) * s, ry); }
    k.sph(0.3, '#c8aa52', -0.2, 0.08, 0.6, 1.4, 0.35, 1, 7, 5);
  },
  baskets: (k, r) => {
    mbasket(k, -0.45, 0, -0.1, 0.28, 0.3, ['#c0262b', '#e8a020', '#6fa04a'], 9); mbasket(k, 0.2, 0, -0.18, 0.24, 0.26, ['#e0801a', '#d85a20'], 8);
    mbasket(k, 0.55, 0, 0.3, 0.2, 0.22, ['#f2ece0', '#d8c8a0'], 7); mbasket(k, -0.2, 0, 0.42, 0.23, 0.28, ['#8a3a7a', '#a8483a'], 8); mbasket(k, 0.05, 0, 0.02, 0.15, 0.4, ['#6fa04a'], 4);
  },
  weapons: (k, r) => {
    mbarrel(k, -0.3, 0, 0, 0.3, 0.7, '#5a4a3a'); for (let i = 0; i < 6; i++) { const a = i * 1.05; k.rod([-0.3 + Math.cos(a) * 0.1, 0.6, Math.sin(a) * 0.1], [-0.3 + Math.cos(a) * 0.2, 1.3 + (i % 3) * 0.15, Math.sin(a) * 0.15], 0.018, i % 2 ? '#b8bcc4' : '#8a6a3a'); if (i % 2 === 0) k.cone(0.03, 0.12, '#b8bcc4', -0.3 + Math.cos(a) * 0.2, 1.3 + (i % 3) * 0.15, Math.sin(a) * 0.15, 4); }
    for (let j = 0; j < 4; j++) k.cyl(0.3 - j * 0.015, 0.3 - j * 0.015, 0.035, ['#7a1420', '#2a3f7a', '#d8a93c', '#3f6b2a'][(j + (r() * 4 | 0)) % 4], 0.45, j * 0.04, 0.3, 14);
    mcrate(k, 0.45, 0, -0.25, 0.55, 0.32, 0.45, 0.2); mrow(3, 0.32, 0.58, (x, i) => k.sph(0.11, '#9aa0aa', x, 0.42, -0.25, 1, 0.8, 1, 7, 5));
    k.rod([0.75, 0.0, 0.55], [0.72, 1.2, 0.5], 0.03, '#6a4a2a'); k.cyl(0.24, 0.24, 0.03, '#2a3f7a', 0.74, 0.5, 0.36, 12, PI / 2);
  },
  cloth: (k, r) => {
    const pal = ['#7a1420', '#2a3f7a', '#3f6b2a', '#d8a93c', '#6b1f5a', '#e8e0d0'];
    for (const s of [-1, 1]) k.box(0.07, 1.7, 0.07, WOOD2, s * 0.62, 0, 0); k.box(1.3, 0.06, 0.06, WOOD2, 0, 1.62, 0);
    mrow(4, -0.46, 0.46, (x, i) => { const c = pal[(i * 2 + (r() * 3 | 0)) % 6]; k.box(0.3, 1.0, 0.02, c, x, 0.62, 0.03 * (i % 2)); k.box(0.3, 0.07, 0.024, pal[(i * 2 + 3) % 6], x, 0.72, 0.03 * (i % 2)); });
    mcrate(k, 0, 0, 0.5, 0.6, 0.3, 0.4); for (let j = 0; j < 4; j++) k.box(0.52, 0.07, 0.34, pal[(j + 1) % 6], 0, 0.3 + j * 0.07, 0.5);
  },
  pots: (k, r) => {
    const pal = ['#a0522d', '#8a6a48', '#6e5236', '#c08050'];
    for (const [x, z, s, c] of [[-0.4, 0, 1.0, 0], [0.1, -0.1, 1.25, 2], [0.5, 0.1, 0.8, 3]]) k.lathe([[0, 0], [0.18, 0], [0.3, 0.2], [0.28, 0.5], [0.16, 0.66], [0.2, 0.74], [0, 0.74]], pal[(c + (r() * 4 | 0)) % 4], x, 0, z, 10, s);
    for (let j = 0; j < 4; j++) k.lathe([[0, 0], [0.16, 0], [0.22, 0.1], [0.18, 0.18], [0, 0.18]], pal[j], -0.1, j * 0.17, 0.55, 10);
    for (let j = 0; j < 2; j++) k.lathe([[0, 0], [0.12, 0], [0.18, 0.12], [0.1, 0.26], [0, 0.26]], pal[j + 1], 0.45, 0, 0.55 + j * 0.28, 9);
  },
  fish: (k, r) => {
    const pal = ['#8a9aa8', '#b8c0c8', '#c0782a', '#7a8a98'];
    for (const [x, z] of [[-0.35, 0], [0.35, 0.05]]) { k.cyl(0.32, 0.26, 0.34, '#6a5a44', x, 0, z, 10); k.cyl(0.28, 0.28, 0.02, '#9fd0dc', x, 0.34, z, 10); mheap(k, x, 0.35, z, 0.08, 5, pal, 0.5); }
    k.sph(0.38, '#5a6a50', 0, 0.12, 0.6, 1.3, 0.35, 1, 8, 5);
    for (const s of [-1, 1]) k.box(0.05, 1.3, 0.05, WOOD2, s * 0.6, 0, -0.45); k.box(1.2, 0.04, 0.04, WOOD2, 0, 1.25, -0.45); mrow(6, -0.5, 0.5, x => { mrope(k, x, 1.0, 1.25, -0.45); k.sph(0.06, '#a8845a', x, 0.9, -0.45, 0.45, 2.4, 0.6, 7, 5); });
  },
  handcart: (k, r) => {
    k.box(1.0, 0.08, 1.5, '#6a5236', 0, 0.55, -0.1); for (const s of [-1, 1]) { k.box(0.06, 0.35, 1.5, '#7a5a3a', s * 0.5, 0.6, -0.1); k.cyl(0.38, 0.38, 0.07, '#4a3420', s * 0.58, 0.0, 0.1, 14, 0, PI / 2); k.rod([s * 0.4, 0.62, 0.65], [s * 0.35, 0.7, 1.35], 0.03, '#7a5a3a'); }
    k.box(1.0, 0.35, 0.06, '#7a5a3a', 0, 0.6, -0.85); k.box(1.0, 0.3, 0.06, '#7a5a3a', 0, 0.6, 0.65);
    mcrate(k, -0.25, 0.63, -0.4, 0.5, 0.3, 0.45); mcrate(k, 0.25, 0.63, -0.35, 0.5, 0.3, 0.45, 0.2); msack(k, 0, 0.63, 0.25, '#e0d8c4'); msack(k, -0.28, 0.63, 0.3, '#cbb890', 0.95); mheap(k, 0.28, 0.63, 0.3, 0.1, 5, ['#c0262b', '#6fa04a']);
    mheap(k, 0, 0.93, -0.38, 0.1, 5, r() < 0.5 ? ['#e0801a', '#e8a020'] : ['#6fa04a', '#c8d040']);
  },
};
def('market-clutter', {
  label: 'Mercadorias soltas da feira', category: 'Cidade medieval', icon: '📦', collider: 'box', surface: 'wood',
  defaults: { kind: 'crates', seed: 0 },
  build: p => {
    const kind = CLUTTER[p.kind] ? p.kind : 'crates', seed = Math.max(0, Math.min(3, p.seed | 0));
    const g = grp();
    CM(g, `mclutter:${kind}:${seed}`, (add, k) => CLUTTER[kind](k, rng(1000 + seed * 17 + kind.length * 31)), 0.85);
    return g;
  },
});

// ======================== FAUNA (cabeça animada)
/**
 * Animal: corpo numa malha só + cabeça (peça animada) que abaixa para pastar/bicar de tempos em tempos.
 * body(k), head(k) (cabeça com o pivô na origem, focinho para +Z), pivot = [y, z] do pescoço, kind = ritmo.
 */
function animal(id, label, icon, { body, head, pivot, graze = 0.85, period = 7, hop = false, collider = 'box', scale = 1 }) {
  def(id, {
    label, category: 'Animais', icon, collider, surface: 'grass', defaults: { seed: 1 },
    build: p => {
      const g = grp();
      const root = hop ? part(grp()) : g;
      if (hop) g.add(root);
      CM(root, 'fauna:' + id, (add, k) => body(k, add), 0.9);
      const hd = part(grp());
      hd.position.set(0, pivot[0], pivot[1]);
      CM(hd, 'faunaH:' + id, (add, k) => head(k, add), 0.85);
      root.add(hd);
      if (scale !== 1) g.scale.setScalar(scale);
      g.userData.animated = true;
      const ph = ((p.seed | 0) * 1.618) % period;
      const tick = (dt, t) => {
        const u = ((t + ph) % period) / period;
        // pasta (abaixa a cabeça) em ~45% do ciclo, com mastigação; ergue e olha em volta no resto
        const down = u < 0.45 ? Math.min(1, u / 0.06, (0.45 - u) / 0.06) : 0;
        hd.rotation.x = down * graze + (down > 0.9 ? Math.sin(t * 9 + ph) * 0.04 : 0);
        hd.rotation.y = down > 0 ? 0 : Math.sin((u - 0.45) * PI * 3.6) * 0.45;
        if (hop) { const h = u > 0.55 && u < 0.75 ? Math.sin(((u - 0.55) / 0.2) * PI * 2) : 0; root.position.y = h > 0 ? h * 0.12 : 0; }
      };
      return { object: g, tick };
    },
  });
}
const legs = (k, xs, zs, top, r, c) => { for (const x of xs) for (const z of zs) k.cyl(r, r * 0.8, top, c, x, 0, z, 6); };
animal('cow', 'Vaca', '🐄', {
  pivot: [1.3, 0.75], graze: 0.95, period: 9,
  body: k => {
    legs(k, [-0.22, 0.22], [-0.55, 0.55], 0.78, 0.07, '#ece6da');
    k.sph(0.42, '#f2eee6', 0, 1.1, 0, 0.9, 0.85, 1.75, 10, 8);
    for (const [x, y, z, s] of [[0.3, 1.2, 0.2, 0.22], [-0.33, 1.05, -0.35, 0.25], [0.1, 1.38, -0.5, 0.2], [-0.25, 1.3, 0.45, 0.16]]) k.sph(s, '#2a2420', x, y, z, 0.6, 0.9, 1, 7, 5);
    k.sph(0.16, '#e8b0a8', 0, 0.72, -0.25, 1, 0.6, 1, 6, 4);
    k.cyl(0.025, 0.02, 0.7, '#ece6da', 0, 0.55, -0.82, 4); k.sph(0.06, '#2a2420', 0, 0.55, -0.82);
  },
  head: k => {
    k.box(0.32, 0.36, 0.5, '#f2eee6', 0, -0.3, 0.18, 0, 0.5);
    k.box(0.3, 0.2, 0.18, '#e8b0a8', 0, -0.42, 0.45, 0, 0.5);
    for (const s of [-1, 1]) { k.cone(0.035, 0.18, '#e8e0c8', s * 0.15, -0.05, 0.08, 6, 0, s * 1.2); k.box(0.14, 0.06, 0.08, '#2a2420', s * 0.22, -0.12, 0.1); k.sph(0.03, '#111111', s * 0.13, -0.18, 0.3); }
  },
});
animal('sheep', 'Ovelha', '🐑', {
  pivot: [0.75, 0.45], graze: 1.0, period: 6,
  body: k => {
    legs(k, [-0.12, 0.12], [-0.28, 0.28], 0.45, 0.035, '#2a2420');
    for (const [x, y, z, s] of [[0, 0.68, 0, 0.32], [0.12, 0.7, 0.2, 0.24], [-0.12, 0.7, 0.2, 0.24], [0.12, 0.7, -0.2, 0.24], [-0.12, 0.7, -0.2, 0.24], [0, 0.85, 0, 0.22], [0, 0.66, -0.32, 0.2]]) k.sph(s, '#efe9dc', x, y, z, 1, 0.9, 1, 8, 6);
  },
  head: k => { k.sph(0.12, '#2a2420', 0, -0.08, 0.14, 0.8, 1, 1.4, 8, 6); k.sph(0.13, '#efe9dc', 0, 0.02, 0.06, 1, 0.8, 1, 7, 5); for (const s of [-1, 1]) k.box(0.12, 0.04, 0.06, '#2a2420', s * 0.12, -0.04, 0.08); },
});
animal('deer', 'Cervo', '🦌', {
  pivot: [1.25, 0.55], graze: 1.25, period: 8,
  body: k => {
    legs(k, [-0.12, 0.12], [-0.45, 0.42], 0.85, 0.035, '#7a5232');
    k.sph(0.3, '#9a6a3e', 0, 1.02, 0, 0.8, 0.8, 1.65, 9, 7);
    k.sph(0.12, '#f4efe6', 0, 1.0, -0.5, 1, 1, 0.6, 6, 4);
  },
  head: (k, add) => {
    rod(add, [0, -0.05, -0.05], [0, 0.38, 0.12], 0.08, '#9a6a3e');
    k.box(0.16, 0.16, 0.34, '#9a6a3e', 0, 0.3, 0.26); k.sph(0.04, '#1a1410', 0, 0.36, 0.44);
    for (const s of [-1, 1]) {
      k.box(0.06, 0.14, 0.03, '#8a5a32', s * 0.11, 0.46, 0.16, 0, 0, s * 0.6);
      rod(add, [s * 0.05, 0.44, 0.18], [s * 0.22, 0.85, 0.08], 0.018, '#d8c8a8', 4); rod(add, [s * 0.14, 0.64, 0.13], [s * 0.3, 0.72, 0.24], 0.014, '#d8c8a8', 4); rod(add, [s * 0.18, 0.76, 0.1], [s * 0.12, 0.92, 0.22], 0.012, '#d8c8a8', 4);
    }
  },
});
animal('boar', 'Javali', '🐗', {
  pivot: [0.6, 0.55], graze: 0.6, period: 5,
  body: k => {
    legs(k, [-0.14, 0.14], [-0.35, 0.35], 0.4, 0.05, '#2a2018');
    k.sph(0.32, '#4a3a2c', 0, 0.62, 0, 0.85, 0.95, 1.5, 9, 7);
    for (let i = 0; i < 6; i++) k.box(0.05, 0.1, 0.12, '#2a2018', 0, 0.92, -0.35 + i * 0.13);
  },
  head: k => {
    k.box(0.3, 0.3, 0.38, '#3e3024', 0, -0.05, 0.12, 0, 0.3); k.cyl(0.08, 0.1, 0.12, '#2a2018', 0, -0.18, 0.34, 8, PI / 2);
    for (const s of [-1, 1]) { k.cone(0.025, 0.14, '#efe6d0', s * 0.1, -0.2, 0.28, 5, -0.6, s * 0.5); k.box(0.08, 0.1, 0.03, '#3e3024', s * 0.1, 0.12, 0.02, 0, 0, s * 0.4); }
  },
});
animal('rabbit', 'Coelho', '🐇', {
  pivot: [0.2, 0.12], graze: 0.5, period: 4, hop: true, collider: 'none',
  body: k => { k.sph(0.12, '#a89078', 0, 0.12, 0, 0.9, 0.85, 1.25, 8, 6); k.sph(0.05, '#f4efe6', 0, 0.14, -0.15); },
  head: k => { k.sph(0.07, '#a89078', 0, 0.02, 0.05, 1, 1, 1.2, 7, 5); for (const s of [-1, 1]) k.box(0.025, 0.14, 0.04, '#a89078', s * 0.03, 0.08, 0.02, 0, -0.2, s * 0.15); k.sph(0.012, '#111111', 0.035, 0.04, 0.1); },
});
animal('chicken', 'Galinha', '🐔', {
  pivot: [0.3, 0.12], graze: 1.1, period: 3, collider: 'none',
  body: k => { k.cyl(0.008, 0.008, 0.12, '#e0a020', -0.04, 0, 0, 4); k.cyl(0.008, 0.008, 0.12, '#e0a020', 0.04, 0, 0, 4); k.sph(0.12, '#f2ece0', 0, 0.22, 0, 0.85, 0.9, 1.25, 8, 6); k.box(0.12, 0.14, 0.06, '#e8e0d0', 0, 0.22, -0.16, 0, -0.5); },
  head: k => { k.sph(0.06, '#f2ece0', 0, 0.05, 0.04); k.cone(0.02, 0.06, '#e0a020', 0, 0.03, 0.12, 5, PI / 2); k.box(0.015, 0.05, 0.06, '#d01818', 0, 0.1, 0.04); },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
registerFootprints({
  'castle-tower': [4.8, 4.8, 1, 'Torre redonda'], battlement: [8, 1.6, 0, 'Ameias', 'none'], 'royal-throne': [2.5, 2.0, 0, 'Trono real'],
  tapestry: [1.9, 0.08, 0, 'Tapeçaria', 'none'], 'castle-banner': [0.9, 0.08, 0, 'Estandarte do castelo', 'none'], 'royal-bed': [2.0, 2.35, 0, 'Cama real com dossel'],
  'training-dummy': [0.9, 0.9, 0, 'Boneco de treino'], 'archery-target': [1.3, 0.9, 0, 'Alvo de arco e flecha'], stable: [8.2, 4.4, 1, 'Estábulo', 'none'],
  'market-tent': [3.1, 2.6, 1, 'Tenda de feira'], 'market-clutter': [1.4, 1.1, 0, 'Mercadorias da feira'], 'garden-fountain': [3.2, 3.2, 0, 'Chafariz de pedra'], hedge: [4, 0.8, 0, 'Sebe'],
  'flower-bed': [2.0, 1.0, 0, 'Canteiro de flores', 'none'], 'crop-field': [10, 8, 0, 'Plantação', 'none'], scarecrow: [1.4, 0.4, 0, 'Espantalho', 'none'],
  haystack: [2.1, 2.1, 0, 'Meda de feno'], cow: [0.9, 2.0, 0, 'Vaca'], sheep: [0.65, 1.1, 0, 'Ovelha'], deer: [0.65, 1.5, 0, 'Cervo'],
  boar: [0.65, 1.3, 0, 'Javali'], rabbit: [0.3, 0.45, 0, 'Coelho', 'none'], chicken: [0.3, 0.4, 0, 'Galinha', 'none'],
});
export const CASTLE_ASSET_IDS = Object.keys(DEFS);
export const FAUNA_IDS = ['cow', 'sheep', 'deer', 'boar', 'rabbit', 'chicken'];
