// V5 (66) — pacote T2: objetos dos acampamentos de monstros (goblins, orcs, kobolds, gnolls…). Registrados como
// "pack:<id>" (categoria "Acampamento de monstros"): paliçada de estacas pontiagudas, barricada de estacas (cavalo de
// frisa), tenda de peles, tenda do chefe, totem de crânios, torre de vigia de toras, monte de saque, espeto de assar,
// tambor de guerra e estandarte tosco da tribo.
// Desempenho: cada objeto é UMA geometria com cor por vértice (kit3d.colored, em cache pela chave) e materiais
// compartilhados — 100 estacas iguais = 1 geometria; nenhuma luz própria (o gerador cria as luzes como entidades).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import { registerFootprints } from '../engine/generators.js';
import { PI, mat, M, grp, colored, vcol, rng } from './kit3d.js';

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
/** Madeira/couro com textura procedural tingida pela cor do vértice (um material por textura, para todos). */
const texV = id => mat('campv:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
const SM = (parent, key, fill, tex = 'wood') => M(parent, colored(key, fill), texV(tex));
const CMv = (parent, key, fill, rough = 0.85) => M(parent, colored(key, fill), vcol(rough, 0));

const LOG = ['#5a4128', '#6b4e30', '#4e3822', '#614329', '#563c25'];
const TIP = '#a8895a';
const ROPE = '#8a7a55';
const HIDE = ['#8a6a48', '#9b7b55', '#6e5236', '#a88a64', '#7d6a55', '#5f4b39'];
const BONE = '#e2d6bc';

// ---------------------------------------------------------------- peças (dentro de um fill de colored())
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3(), _eu = new THREE.Euler();
/** Geometria feita ao longo de +Y (centrada) colocada entre os pontos a e b. */
function along(add, g, color, a, b) {
  _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  _q.setFromUnitVectors(_up, _d); _eu.setFromQuaternion(_q);
  g.userData.temp = true;
  add(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, _eu.x, _eu.y, _eu.z);
}
const len3 = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
/** Estaca: tora de a até b com ponta afiada (clara) além de b. */
function stake(add, a, b, r, color, tip = 0.32) {
  const L = len3(a, b);
  along(add, new THREE.CylinderGeometry(r * 0.96, r * 1.06, L, 7), color, a, b);
  const k = tip / L, t = [b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k, b[2] + (b[2] - a[2]) * k];
  along(add, new THREE.ConeGeometry(r * 0.96, tip, 7), TIP, b, t);
}
/** Crânio (humanoide ou de fera) virado para +Z local, centro em (x, y, z). */
function skull(add, k, x, y, z, s = 1, yaw = 0, beast = false) {
  const c = Math.cos(yaw), sn = Math.sin(yaw);
  const P = (lx, lz) => [x + lx * c + lz * sn, z - lx * sn + lz * c];
  k.sph(0.11 * s, BONE, x, y, z, 1, 0.92, beast ? 1.35 : 1.05, 9, 7);
  const [jx, jz] = P(0, 0.07 * s * (beast ? 1.6 : 1));
  k.box(0.12 * s, 0.05 * s, beast ? 0.16 * s : 0.09 * s, '#d4c7aa', jx, y - 0.1 * s, jz, yaw);
  for (const sx of [-1, 1]) { const [ex, ez] = P(sx * 0.042 * s, 0.085 * s); k.sph(0.028 * s, '#1a140e', ex, y + 0.01 * s, ez, 1, 1, 0.6, 6, 5); }
  if (beast) for (const sx of [-1, 1]) { const [hx, hz] = P(sx * 0.1 * s, -0.02 * s); along(add, new THREE.ConeGeometry(0.03 * s, 0.26 * s, 6), '#cfc2a2', [hx, y + 0.06 * s, hz], [hx + sx * 0.12 * s * c, y + 0.28 * s, hz - sx * 0.12 * s * sn]); }
}

// ======================== PALIÇADA DE ESTACAS
def('spike-palisade', {
  label: 'Paliçada de estacas', category: 'Acampamento de monstros', icon: '🪵', collider: 'box', surface: 'wood',
  defaults: { length: 3, height: 2.6, seed: 1, skulls: 0 },
  build: p => {
    const L = Math.max(1, Math.min(8, +p.length || 3)), H = Math.max(1.2, Math.min(5, +p.height || 2.6)), seed = (p.seed | 0) % 4, sk = Math.min(3, p.skulls | 0);
    const g = grp();
    SM(g, `pal:${L}:${H}:${seed}:${sk}`, (add, k) => {
      const R = rng(seed * 977 + 13);
      const n = Math.max(2, Math.round(L / 0.24));
      const tops = [];
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + (i + 0.5) * (L / n);
        const h = H * (0.86 + R() * 0.24);
        const lean = 0.1 + R() * 0.08; // inclinadas para fora (+Z)
        const top = [x + (R() - 0.5) * 0.06, h, lean * h];
        stake(add, [x, -0.15, -0.02], top, 0.1 + R() * 0.025, LOG[(i + seed) % LOG.length]);
        tops.push(top);
      }
      // travessas amarradas do lado de dentro (−Z)
      for (const y of [0.55, H * 0.62]) {
        const g2 = new THREE.CylinderGeometry(0.06, 0.06, L * 0.98, 6); g2.userData.temp = true;
        add(g2, '#4a3520', 0, y, -0.1 + y * 0.12, 0, 0, PI / 2);
        for (let i = 0; i < n; i += 2) { const x = -L / 2 + (i + 0.5) * (L / n); k.cyl(0.075, 0.075, 0.07, ROPE, x, y - 0.035, -0.08 + y * 0.12, 6); }
      }
      // crânios espetados em algumas pontas
      for (let s = 0; s < sk; s++) {
        const t = tops[Math.floor((s + 0.5) * tops.length / sk)];
        skull(add, k, t[0], t[1] - 0.05, t[2] - 0.02, 0.9, 0, s % 2 === 1);
      }
    });
    return g;
  },
});

// ======================== BARRICADA DE ESTACAS (cavalo de frisa)
def('spike-barricade', {
  label: 'Barricada de estacas', category: 'Acampamento de monstros', icon: '⚔️', collider: 'box', surface: 'wood',
  defaults: { length: 2.8 },
  build: p => {
    const L = Math.max(1.4, Math.min(6, +p.length || 2.8));
    const g = grp();
    SM(g, `barr:${L}`, (add, k) => {
      const g2 = new THREE.CylinderGeometry(0.13, 0.13, L, 8); g2.userData.temp = true;
      add(g2, LOG[0], 0, 0.62, 0, 0, 0, PI / 2);
      const n = Math.max(2, Math.round(L / 0.55));
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + 0.25 + i * ((L - 0.5) / Math.max(1, n - 1));
        stake(add, [x, -0.05, -0.62], [x, 1.25, 0.62], 0.055, LOG[(i + 1) % LOG.length], 0.25);
        stake(add, [x, -0.05, 0.62], [x, 1.25, -0.62], 0.055, LOG[(i + 3) % LOG.length], 0.25);
      }
      for (const s of [-1, 1]) k.cyl(0.14, 0.14, 0.05, '#3a2a18', s * L / 2, 0.6, 0, 8, 0, PI / 2);
    });
    return g;
  },
});

// ======================== TENDA DE PELES
/** Cone irregular de painéis de couro (cores diferentes) sem um painel (a entrada, em +Z). */
function hidePanels(R, r0, h, n, cols, gapPanel, y0 = 0) {
  const pos = [], col = [];
  const c = new THREE.Color();
  const apex = [0, y0 + h, 0];
  for (let i = 0; i < n; i++) {
    if (i === gapPanel) continue;
    const a0 = (i / n) * PI * 2 + PI / 2 - PI / n, a1 = ((i + 1) / n) * PI * 2 + PI / 2 - PI / n;
    const rr0 = r0 * (0.92 + R() * 0.16), rr1 = r0 * (0.92 + R() * 0.16);
    const p0 = [Math.cos(a0) * rr0, y0, Math.sin(a0) * rr0], p1 = [Math.cos(a1) * rr1, y0, Math.sin(a1) * rr1];
    c.set(cols[i % cols.length]);
    // triângulo virado para fora (ordem anti-horária vista de fora)
    pos.push(...p1, ...p0, ...apex);
    for (let v = 0; v < 3; v++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.computeVertexNormals();
  return g;
}
def('hide-tent', {
  label: 'Tenda de peles', category: 'Acampamento de monstros', icon: '⛺', collider: 'box', surface: 'carpet',
  defaults: { seed: 1, size: 1 },
  build: p => {
    const seed = (p.seed | 0) % 3, s = Math.max(0.7, Math.min(1.6, +p.size || 1));
    const g = grp();
    const key = `htent:${seed}:${s}`;
    M(g, hideGeo(key, seed, s), texV('plaster')); // couro: painéis com cor própria (cor por vértice)
    SM(g, key + ':poles', (add, k) => {
      const h = 2.5 * s;
      // varas cruzando no alto
      for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + 0.4; stake(add, [Math.cos(a) * 1.25 * s, 0, Math.sin(a) * 1.25 * s], [-Math.cos(a) * 0.12 * s, h + 0.35 * s, -Math.sin(a) * 0.12 * s], 0.035, LOG[i % LOG.length], 0.1); }
      // interior escuro (vê-se pela entrada)
      k.cone(1.15 * s, h * 0.92, '#1a120c', 0, 0, 0, 8);
      // estacas do chão e crânio na entrada
      for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; k.cyl(0.025, 0.02, 0.3, LOG[2], Math.cos(a) * 1.45 * s, 0, Math.sin(a) * 1.45 * s, 5); }
      stake(add, [0.62 * s, 0, 1.25 * s], [0.62 * s, 1.55 * s, 1.25 * s], 0.04, LOG[1], 0.12);
      skull(add, k, 0.62 * s, 1.45 * s, 1.3 * s, 0.75, 0, seed === 1);
    });
    return g;
  },
});
const _hideCache = new Map();
function hideGeo(key, seed, s) {
  let g = _hideCache.get(key);
  if (g) return g;
  const R = rng(seed * 331 + 7);
  const cols = HIDE.slice(seed % 3).concat(HIDE.slice(0, seed % 3));
  g = hidePanels(R, 1.35 * s, 2.5 * s, 9, cols, 2);
  g.userData.shared = true;
  _hideCache.set(key, g);
  return g;
}

// ======================== TENDA DO CHEFE (iurta de couro com chifres)
def('chief-tent', {
  label: 'Tenda do chefe', category: 'Acampamento de monstros', icon: '🛖', collider: 'box', surface: 'carpet',
  defaults: { color: '#7a1414' },
  build: p => {
    const col = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#7a1414';
    const g = grp();
    M(g, chiefGeo(), texV('plaster'));
    SM(g, 'ctent:' + col, (add, k) => {
      // aro de madeira, mastro central e chifres no topo
      k.torus(2.35, 0.06, LOG[0], 0, 1.62, 0);
      stake(add, [0, 0, 0], [0, 4.4, 0], 0.09, LOG[1], 0.3);
      for (const sx of [-1, 1]) along(add, new THREE.ConeGeometry(0.09, 0.9, 7), BONE, [sx * 0.12, 4.05, 0], [sx * 0.75, 4.55, 0]);
      skull(add, k, 0, 4.05, 0.1, 1.4, 0, true);
      // portal: dois postes com crânios e uma pele aberta em cima
      for (const sx of [-1, 1]) { stake(add, [sx * 0.75, 0, 2.45], [sx * 0.75, 2.5, 2.5], 0.07, LOG[2], 0.2); skull(add, k, sx * 0.75, 2.45, 2.55, 0.85); }
      k.box(1.7, 0.05, 0.6, '#5f4b39', 0, 2.05, 2.35, 0, 0.35);
      // faixas de pano da tribo
      for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2 + 0.3; if (Math.abs(Math.sin(a) - 1) < 0.25) continue; k.box(0.32, 0.9, 0.02, col, Math.cos(a) * 2.42, 0.62, Math.sin(a) * 2.42, -a + PI / 2); }
      k.cone(2.2, 2.9, '#160f0a', 0, 0, 0, 10); // interior escuro
    });
    return g;
  },
});
let _chief = null;
function chiefGeo() {
  if (_chief) return _chief;
  // parede cilíndrica (12 painéis, entrada em +Z) + telhado cônico (12 painéis)
  const pos = [], col = [], c = new THREE.Color();
  const n = 12, r = 2.4, h = 1.65, roofH = 2.0;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * PI * 2 + PI / 2 - PI / n, a1 = ((i + 1) / n) * PI * 2 + PI / 2 - PI / n;
    const p0 = [Math.cos(a0) * r, 0, Math.sin(a0) * r], p1 = [Math.cos(a1) * r, 0, Math.sin(a1) * r];
    const q0 = [p0[0], h, p0[2]], q1 = [p1[0], h, p1[2]];
    const apex = [0, h + roofH, 0];
    if (i !== 0) { // painel 0 = entrada
      c.set(HIDE[i % HIDE.length]);
      pos.push(...p1, ...p0, ...q0, ...p1, ...q0, ...q1);
      for (let v = 0; v < 6; v++) col.push(c.r, c.g, c.b);
    }
    c.set(HIDE[(i + 3) % HIDE.length]).multiplyScalar(0.85);
    const e0 = [p0[0] * 1.08, h - 0.1, p0[2] * 1.08], e1 = [p1[0] * 1.08, h - 0.1, p1[2] * 1.08];
    pos.push(...e1, ...e0, ...apex);
    for (let v = 0; v < 3; v++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.computeVertexNormals();
  g.userData.shared = true;
  _chief = g;
  return g;
}

// ======================== TOTEM DE CRÂNIOS
def('skull-totem', {
  label: 'Totem de crânios', category: 'Acampamento de monstros', icon: '💀', collider: 'box', surface: 'wood',
  defaults: { seed: 1 },
  build: p => {
    const seed = (p.seed | 0) % 3;
    const g = grp();
    SM(g, 'totem:' + seed, (add, k) => {
      const R = rng(seed * 71 + 3);
      stake(add, [0, -0.1, 0], [0.04, 3.0, 0.02], 0.08, LOG[seed], 0.25);
      const n = 3 + seed % 2;
      for (let i = 0; i < n; i++) skull(add, k, (R() - 0.5) * 0.06, 1.25 + i * 0.42, 0.06, 1.05 - i * 0.08, (R() - 0.5) * 0.4, i === n - 1);
      // chifres na travessa e tiras de pano/penas
      along(add, new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), LOG[3], [-0.55, 2.55, 0], [0.55, 2.62, 0]);
      for (const sx of [-1, 1]) {
        along(add, new THREE.ConeGeometry(0.05, 0.55, 6), BONE, [sx * 0.55, 2.6, 0], [sx * 0.75, 3.05, 0]);
        for (let j = 0; j < 3; j++) k.box(0.05, 0.42, 0.015, j % 2 ? '#7a1414' : '#3a2a1a', sx * (0.3 + j * 0.08), 2.12 - j * 0.04, 0.02);
      }
      k.cyl(0.35, 0.45, 0.25, '#4d4842', 0, -0.05, 0, 7); // pedras da base
    });
    return g;
  },
});

// ======================== TORRE DE VIGIA (toras)
def('watchtower-log', {
  label: 'Torre de vigia de toras', category: 'Acampamento de monstros', icon: '🗼', collider: 'box', surface: 'wood',
  defaults: { height: 4.5 },
  build: p => {
    const H = Math.max(3, Math.min(8, +p.height || 4.5));
    const g = grp();
    SM(g, 'wtower:' + H, (add, k) => {
      const b = 1.35, t = 1.1;
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) stake(add, [sx * b, -0.1, sz * b], [sx * t, H + 1.0, sz * t], 0.13, LOG[(sx + sz + 4) % LOG.length], 0.2);
      // contraventamento em X nos 4 lados
      for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
        const at = (u, sgn) => sgn * (b + (t - b) * u); // perna inclinada: recua com a altura
        const y0 = 0.3, y1 = H - 0.2;
        const P0 = [at(y0 / H, ax), y0, at(y0 / H, az)], P1 = [at(y1 / H, bx), y1, at(y1 / H, bz)];
        const Q0 = [at(y0 / H, bx), y0, at(y0 / H, bz)], Q1 = [at(y1 / H, ax), y1, at(y1 / H, az)];
        along(add, new THREE.CylinderGeometry(0.05, 0.05, len3(P0, P1), 5), LOG[4], P0, P1);
        along(add, new THREE.CylinderGeometry(0.05, 0.05, len3(Q0, Q1), 5), LOG[2], Q0, Q1);
      }
      // plataforma de tábuas e parapeito de estacas
      k.box(2.7, 0.14, 2.7, '#6b4e30', 0, H, 0);
      for (let i = 0; i < 10; i++) {
        const u = -1.25 + i * 0.278;
        for (const [x, z] of [[u, -1.3], [u, 1.3], [-1.3, u], [1.3, u]]) { if (z === 1.3 && Math.abs(x) < 0.35) continue; stake(add, [x, H + 0.1, z], [x * 1.04, H + 1.05, z * 1.04], 0.045, LOG[i % 5], 0.14); }
      }
      // telhado de couro em pirâmide
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) along(add, new THREE.CylinderGeometry(0.05, 0.05, 1.6, 5), LOG[1], [sx * 1.15, H + 0.1, sz * 1.15], [sx * 1.1, H + 1.7, sz * 1.1]);
      const roof = new THREE.ConeGeometry(2.05, 1.05, 4, 1); roof.rotateY(PI / 4); roof.userData.temp = true;
      add(roof, '#7d6a55', 0, H + 2.2, 0);
      skull(add, k, 0, H + 2.85, 0, 1.1, 0, true);
      // escada de mão na frente (+Z)
      for (const sx of [-1, 1]) along(add, new THREE.CylinderGeometry(0.04, 0.04, H + 0.6, 5), LOG[3], [sx * 0.28, 0, b + 0.45], [sx * 0.28, H + 0.6, t + 0.2]);
      for (let i = 1; i < Math.floor(H / 0.35); i++) { const y = i * 0.35, z = b + 0.45 - (b + 0.25 - t) * (y / H); k.box(0.62, 0.05, 0.05, LOG[1], 0, y, z); }
    });
    return g;
  },
});

// ======================== MONTE DE SAQUE
def('loot-pile', {
  label: 'Monte de saque', category: 'Acampamento de monstros', icon: '💰', collider: 'box', surface: 'wood',
  defaults: { seed: 1 },
  build: p => {
    const seed = (p.seed | 0) % 3;
    const g = grp();
    CMv(g, 'loot:' + seed, (add, k) => {
      const R = rng(seed * 53 + 11);
      k.sph(0.62, '#7a6a3a', 0, 0.05, 0, 1.1, 0.42, 1);           // monte
      for (let i = 0; i < 26; i++) { const a = R() * PI * 2, r = R() * 0.55; k.cyl(0.05, 0.05, 0.015, '#d8a93c', Math.cos(a) * r, 0.18 + (0.55 - r) * 0.35, Math.sin(a) * r, 8, (R() - 0.5), (R() - 0.5)); }
      for (let i = 0; i < 3; i++) { const a = i * 2.1 + seed; k.sph(0.22, '#8a7a50', Math.cos(a) * 0.62, 0.2, Math.sin(a) * 0.62, 1, 1.2, 1); k.cyl(0.05, 0.08, 0.1, ROPE, Math.cos(a) * 0.62, 0.42, Math.sin(a) * 0.62, 6); }
      // baú, escudo, espadas espetadas e taças
      k.box(0.6, 0.36, 0.4, '#5a3a20', -0.45, 0, -0.45, 0.5); k.box(0.62, 0.05, 0.42, '#c9a227', -0.45, 0.36, -0.45, 0.5);
      k.cyl(0.32, 0.32, 0.04, '#7a1414', 0.5, 0.3, -0.35, 14, 1.2, 0.2); k.cyl(0.08, 0.08, 0.05, '#c9a227', 0.53, 0.33, -0.33, 10, 1.2, 0.2);
      for (let i = 0; i < 3; i++) { const x = -0.2 + i * 0.22, z = 0.1 - i * 0.12; along(add, new THREE.BoxGeometry(0.05, 0.75, 0.012), '#b8bcc2', [x, 0.25, z], [x + 0.08, 1.0, z + 0.04]); k.box(0.2, 0.03, 0.04, '#3a2a1a', x + 0.06, 0.78, z + 0.03); }
      for (const [x, z] of [[0.25, 0.4], [-0.1, 0.5]]) k.lathe([[0, 0], [0.05, 0], [0.02, 0.06], [0.02, 0.1], [0.06, 0.18], [0, 0.18]], '#d8a93c', x, 0.32, z, 10);
    });
    return g;
  },
});

// ======================== ESPETO DE ASSAR (sobre a fogueira)
def('spit-roast', {
  label: 'Espeto de assar', category: 'Acampamento de monstros', icon: '🍖', collider: 'none', surface: 'wood',
  defaults: {},
  build: () => {
    const g = grp();
    SM(g, 'spit', (add, k) => {
      for (const sx of [-1, 1]) {
        along(add, new THREE.CylinderGeometry(0.05, 0.06, 1.25, 6), LOG[1], [sx * 1.1, 0, -0.12], [sx * 1.0, 1.2, 0]);
        along(add, new THREE.CylinderGeometry(0.05, 0.06, 1.25, 6), LOG[3], [sx * 1.1, 0, 0.12], [sx * 1.0, 1.2, 0]);
      }
      const rod = new THREE.CylinderGeometry(0.025, 0.025, 2.4, 6); rod.userData.temp = true;
      add(rod, '#3a3a3a', 0, 1.12, 0, 0, 0, PI / 2);
      k.box(0.05, 0.3, 0.05, '#3a3a3a', 1.2, 0.98, 0);
      // carcaça assada (javali)
      k.sph(0.34, '#6a3418', 0, 1.0, 0, 1.6, 0.85, 0.95, 10, 8);
      k.sph(0.18, '#5a2a12', 0.6, 1.02, 0, 1.2, 0.9, 0.9, 8, 6);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) along(add, new THREE.CylinderGeometry(0.05, 0.035, 0.34, 6), '#5e2e14', [sx * 0.28, 0.85, sz * 0.14], [sx * 0.42, 0.65, sz * 0.16]);
    });
    return g;
  },
});

// ======================== TAMBOR DE GUERRA
def('war-drum', {
  label: 'Tambor de guerra', category: 'Acampamento de monstros', icon: '🥁', collider: 'box', surface: 'wood',
  defaults: {},
  build: () => {
    const g = grp();
    SM(g, 'wdrum', (add, k) => {
      k.cyl(0.48, 0.42, 0.85, '#5a3a20', 0, 0, 0, 14);
      k.cyl(0.5, 0.5, 0.04, '#c8b08a', 0, 0.85, 0, 14);
      for (let i = 0; i < 10; i++) { const a0 = i / 10 * PI * 2, a1 = (i + 0.5) / 10 * PI * 2; along(add, new THREE.CylinderGeometry(0.012, 0.012, 0.9, 4), ROPE, [Math.cos(a0) * 0.46, 0.05, Math.sin(a0) * 0.46], [Math.cos(a1) * 0.5, 0.84, Math.sin(a1) * 0.5]); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(0.035, 0.035, 0.2, LOG[2], sx * 0.3, -0.15, sz * 0.3, 5);
      for (const sx of [-1, 1]) along(add, new THREE.CylinderGeometry(0.025, 0.02, 0.5, 5), BONE, [sx * 0.15, 0.9, 0.3], [sx * 0.25, 1.05, 0.72]);
      skull(add, k, 0, 0.55, 0.47, 0.8);
    });
    return g;
  },
});

// ======================== ESTANDARTE DA TRIBO
def('tribe-banner', {
  label: 'Estandarte da tribo', category: 'Acampamento de monstros', icon: '🚩', collider: 'none', surface: 'wood',
  defaults: { color: '#7a1414' },
  build: p => {
    const col = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#7a1414';
    const g = grp();
    CMv(g, 'tbanner:' + col, (add, k) => {
      stake(add, [0, -0.1, 0], [0, 3.4, 0], 0.05, LOG[0], 0.2);
      along(add, new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5), LOG[2], [-0.55, 3.15, 0.04], [0.55, 3.15, 0.04]);
      // pano rasgado: tiras de comprimentos diferentes
      for (let i = 0; i < 5; i++) { const h = 1.25 + ((i * 37) % 5) * 0.12; k.box(0.2, h, 0.015, col, -0.42 + i * 0.21, 3.12 - h, 0.06); }
      // marca da tribo (crânio branco pintado)
      k.cyl(0.2, 0.2, 0.02, '#e8e0cc', 0, 2.55, 0.08, 14, PI / 2);
      for (const sx of [-1, 1]) k.cyl(0.05, 0.05, 0.022, '#141414', sx * 0.07, 2.58, 0.085, 8, PI / 2);
      k.box(0.12, 0.05, 0.022, '#141414', 0, 2.44, 0.09);
      skull(add, k, 0, 3.35, 0.02, 0.8, 0, true);
    });
    return g;
  },
});

for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
registerFootprints({
  'spike-palisade': [2.6, 0.5, 1, 'Paliçada de estacas'], 'spike-barricade': [2.8, 1.3, 0, 'Barricada de estacas'],
  'hide-tent': [2.9, 2.9, 1, 'Tenda de peles'], 'chief-tent': [5.0, 5.0, 1, 'Tenda do chefe'], 'skull-totem': [0.9, 0.9, 1, 'Totem de crânios'],
  'watchtower-log': [3.0, 3.6, 1, 'Torre de vigia'], 'loot-pile': [1.6, 1.6, 0, 'Monte de saque'], 'spit-roast': [2.4, 0.6, 0, 'Espeto de assar', 'none'],
  'war-drum': [1.0, 1.0, 0, 'Tambor de guerra'], 'tribe-banner': [1.1, 0.3, 0, 'Estandarte da tribo', 'none'],
});
export const CAMP_ASSET_IDS = Object.keys(DEFS);
