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
import { PI, mat, M, grp, colored, vcol, rng, part } from './kit3d.js';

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
def('battlement', {
  label: 'Ameias', category: 'Castelo e muralhas', icon: '🧱', collider: 'none', surface: 'stone',
  defaults: { length: 8, thick: 1.6 },
  build: p => {
    const L = Math.max(1, Math.min(40, Math.round((+p.length || 8) * 2) / 2)), T = Math.max(0.3, Math.min(3, +p.thick || 1.6));
    const g = grp();
    SM(g, `batt:${L}:${T}`, (add, k) => {
      k.box(L, 0.18, T + 0.1, STONE2, 0, 0, 0);
      const n = Math.max(1, Math.floor(L / 1.1));
      for (let i = 0; i < n; i++) { const x = -L / 2 + (i + 0.5) * (L / n); for (const s of [-1, 1]) k.box(0.62, 0.95, 0.4, STONE, x, 0.18, s * (T / 2 - 0.15)); }
    }, 'stone');
    return g;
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

// ======================== TENDA DE FEIRA LISTRADA
def('market-tent', {
  label: 'Tenda de feira', category: 'Cidade medieval', icon: '⛺', collider: 'box', surface: 'wood',
  defaults: { color: '#b3201f', goods: 'fruit' },
  build: p => {
    const c = hex(p.color) || '#b3201f', goods = p.goods || 'fruit';
    const g = grp();
    CM(g, `mtent:${c}:${goods}`, (add, k) => {
      const W = 3.0, D = 2.4, H = 2.2;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.08, H, 0.08, WOOD2, sx * W / 2, 0, sz * D / 2);
      // telhado de duas águas listrado
      const n = 8;
      for (let i = 0; i < n; i++) {
        const x = -W / 2 + (i + 0.5) * (W / n);
        for (const s of [-1, 1]) { const pl = new THREE.BoxGeometry(W / n, 0.03, D / 2 + 0.3); pl.rotateX(s * 0.42); pl.userData.temp = true; add(pl, i % 2 ? '#f2ead8' : c, x, H + 0.32, s * (D / 4 + 0.05)); }
      }
      for (let i = 0; i < n; i++) k.box(W / n, 0.25, 0.02, i % 2 ? c : '#f2ead8', -W / 2 + (i + 0.5) * (W / n), H - 0.25, D / 2 + 0.15);   // franja
      // bancada com mercadorias (frente +Z)
      k.box(W - 0.3, 0.08, 0.8, WOOD, 0, 0.8, 0.6); k.box(W - 0.3, 0.8, 0.06, WOOD2, 0, 0, 0.98);
      tentStock(k, goods, c);   // V8-W2 C: mostruário por tipo de loja (açougue, ferraria, boticário, taverna...)
      k.box(0.5, 0.45, 0.4, WOOD, -1.1, 0, -0.6); k.box(0.5, 0.45, 0.4, WOOD2, 0.9, 0, -0.75);   // caixotes atrás
    }, 0.85);
    return g;
  },
});

// ======================== CHAFARIZ DE PEDRA
def('garden-fountain', {
  label: 'Chafariz de pedra', category: 'Cidade medieval', icon: '⛲', collider: 'box', surface: 'stone',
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
    CM(g, 'hedge:' + L, (add, k) => {
      k.box(L, 1.0, 0.7, '#2f5a2a', 0, 0, 0);
      const n = Math.max(2, Math.round(L / 0.6));
      for (let i = 0; i < n; i++) k.sph(0.36, i % 2 ? '#3a6b30' : '#355f2c', -L / 2 + (i + 0.5) * (L / n), 0.98, 0, 1, 0.55, 1, 7, 5);
    }, 0.95);
    return g;
  },
});
def('flower-bed', {
  label: 'Canteiro de flores', category: 'Cidade medieval', icon: '🌷', collider: 'none', surface: 'grass',
  defaults: { seed: 1 },
  build: p => {
    const seed = (p.seed | 0) % 4;
    const g = grp();
    CM(g, 'fbed:' + seed, (add, k) => {
      const R = rng(seed * 97 + 5);
      k.box(2.0, 0.22, 1.0, '#6b4e30', 0, 0, 0); k.box(1.86, 0.03, 0.86, '#3a2a1c', 0, 0.2, 0);
      const pal = [['#e63946', '#f4a261', '#e9c46a'], ['#c77dff', '#ffffff', '#ff8fab'], ['#ffd166', '#ef476f', '#ffffff'], ['#4cc9f0', '#f72585', '#ffd60a']][seed];
      for (let i = 0; i < 34; i++) { const x = -0.85 + R() * 1.7, z = -0.38 + R() * 0.76, h = 0.15 + R() * 0.22; k.box(0.02, h, 0.02, '#3f7a2a', x, 0.22, z); k.sph(0.05, pal[i % 3], x, 0.24 + h, z, 1, 0.7, 1, 6, 4); }
    }, 0.9);
    return g;
  },
});

// ======================== PLANTAÇÃO, ESPANTALHO, MEDA DE FENO
def('crop-field', {
  label: 'Plantação', category: 'Cidade medieval', icon: '🌾', collider: 'none', surface: 'dirt',
  defaults: { w: 10, d: 8, kind: 'wheat' },
  build: p => {
    const W = Math.max(2, Math.min(24, Math.round(+p.w || 10))), D = Math.max(2, Math.min(24, Math.round(+p.d || 8)));
    const kind = ['wheat', 'cabbage', 'corn'].includes(p.kind) ? p.kind : 'wheat';
    const g = grp();
    CM(g, `crop:${W}:${D}:${kind}`, (add, k) => {
      const R = rng(W * 31 + D * 7 + kind.length);
      k.box(W, 0.06, D, '#5a4028', 0, 0, 0);
      const rowGap = kind === 'cabbage' ? 0.7 : kind === 'wheat' ? 0.5 : 0.6, step = kind === 'cabbage' ? 0.6 : kind === 'corn' ? 0.55 : 0.34;
      for (let z = -D / 2 + rowGap / 2; z < D / 2; z += rowGap) {
        k.box(W - 0.2, 0.08, 0.22, '#4a3420', 0, 0.04, z);
        for (let x = -W / 2 + step / 2; x < W / 2; x += step) {
          const jx = x + (R() - 0.5) * 0.08;
          if (kind === 'wheat') { const h = 0.75 + R() * 0.3; k.box(0.14, h, 0.14, R() < 0.5 ? '#d8b850' : '#c8a640', jx, 0.06, z + (R() - 0.5) * 0.12, R() * 0.8); }
          else if (kind === 'cabbage') k.sph(0.2, R() < 0.5 ? '#6fa04a' : '#5c8c3c', jx, 0.2, z, 1, 0.8, 1, 5, 3);
          else { const h = 1.5 + R() * 0.4; k.box(0.06, h, 0.06, '#6f9a3a', jx, 0.06, z); k.box(0.4, 0.04, 0.08, '#7aa84a', jx, 0.06 + h * 0.5, z, R() * 3); k.box(0.08, 0.22, 0.08, '#e8c840', jx + 0.05, 0.06 + h * 0.62, z); }
        }
      }
    }, 0.95);
    return g;
  },
});
def('scarecrow', {
  label: 'Espantalho', category: 'Cidade medieval', icon: '🎃', collider: 'none', surface: 'wood',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'scarecrow', (add, k) => {
      k.cyl(0.05, 0.06, 2.0, WOOD2, 0, 0, 0, 6); k.box(1.4, 0.07, 0.07, WOOD2, 0, 1.45, 0);
      k.box(0.55, 0.6, 0.3, '#6a3a3a', 0, 1.05, 0); for (const s of [-1, 1]) k.box(0.5, 0.18, 0.18, '#6a3a3a', s * 0.4, 1.38, 0);
      k.sph(0.18, '#d8c090', 0, 1.82, 0, 1, 1.05, 1, 8, 6); k.cone(0.34, 0.3, '#b89a50', 0, 1.9, 0, 10); k.cyl(0.36, 0.36, 0.03, '#b89a50', 0, 1.9, 0, 10);
      for (const s of [-1, 1]) k.box(0.08, 0.12, 0.05, '#d8b850', s * 0.68, 1.36, 0.05);
    }, 0.95);
    return g;
  },
});
def('haystack', {
  label: 'Meda de feno', category: 'Cidade medieval', icon: '🌾', collider: 'box', surface: 'grass',
  defaults: {},
  build: () => {
    const g = grp();
    CM(g, 'haystack', (add, k) => { k.lathe([[0, 0], [1.0, 0], [1.05, 0.5], [0.85, 1.2], [0.45, 1.75], [0, 1.95]], '#d2b860', 0, 0, 0, 12); rod(add, [0, 1.6, 0], [0, 2.3, 0], 0.03, WOOD2); }, 1);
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
  'market-tent': [3.1, 2.6, 1, 'Tenda de feira'], 'garden-fountain': [3.2, 3.2, 0, 'Chafariz de pedra'], hedge: [4, 0.8, 0, 'Sebe'],
  'flower-bed': [2.0, 1.0, 0, 'Canteiro de flores', 'none'], 'crop-field': [10, 8, 0, 'Plantação', 'none'], scarecrow: [1.4, 0.4, 0, 'Espantalho', 'none'],
  haystack: [2.1, 2.1, 0, 'Meda de feno'], cow: [0.9, 2.0, 0, 'Vaca'], sheep: [0.65, 1.1, 0, 'Ovelha'], deer: [0.65, 1.5, 0, 'Cervo'],
  boar: [0.65, 1.3, 0, 'Javali'], rabbit: [0.3, 0.45, 0, 'Coelho', 'none'], chicken: [0.3, 0.4, 0, 'Galinha', 'none'],
});
export const CASTLE_ASSET_IDS = Object.keys(DEFS);
export const FAUNA_IDS = ['cow', 'sheep', 'deer', 'boar', 'rabbit', 'chicken'];
