// V5 (pacote P) — objetos 3D: prateleiras com produtos-paródia (91), sorveteria (110), cafeteria (111) e os
// pratos/bebidas servidos nelas. Barato: os produtos de um móvel são UMA geometria fundida (cor por vértice + UV
// no atlas de rótulos, places/labels.js) com UM material compartilhado — a gôndola cheia de latas continua com
// 1 desenho, como a antiga de caixinhas coloridas. Tudo registrado como "pack:<id>" (registerPlaces).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive } from '../engine/primitives.js';
import { signFont } from '../engine/signFonts.js';
import { PI, geo, mat, std, glow, vcol, glass, box, cyl, sph, plane, M, grp, CM, colored, ctex, rng, openAnimator, part, liveEntity } from '../build/kit3d.js';
import { serve, addSteam, glassCup, cupGeo } from '../build/foodAssets.js';
import { PRODUCTS, SHAPES, groupProducts, flavorOf, FLAVORS } from './products.js';
import { labelAtlas, cellUV, cellOf } from './labels.js';

export const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
const FONT = '"Segoe UI", Arial, sans-serif';

// ------------------------------------------------------------------ geometria com rótulos (atlas)
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
let WHITE = null;
const whiteUV = () => (WHITE ||= (() => { const r = cellUV(0); return [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]; })());

/** Junta peças: plain (cor, UV na célula branca) ou com rótulo (UV na célula do atlas). */
class PB {
  constructor() { this.list = []; }
  _push(g0, color, x, y, z, rx, ry, rz, remap, drop = null) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone();
    g0.dispose();
    _m4.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
    g.applyMatrix4(_m4);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    _c.set(color || '#ffffff');
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const uv = g.attributes.uv;
    if (remap) remap(uv);
    else { const [wu, wv] = whiteUV(); for (let i = 0; i < n; i++) uv.setXY(i, wu, wv); }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
    // V6 (19): faces da caixa que nunca aparecem (fundo na prateleira, costas contra o fundo/divisória da gôndola)
    if (drop) {
      const keep = [0, 1, 2, 3, 4, 5].filter(f => !drop.includes(f));
      for (const k of Object.keys(g.attributes)) {
        const a = g.attributes[k], m = a.itemSize, out = new Float32Array(keep.length * 6 * m);
        keep.forEach((f, i) => out.set(a.array.subarray(f * 6 * m, (f + 1) * 6 * m), i * 6 * m));
        g.setAttribute(k, new THREE.BufferAttribute(out, m));
      }
    }
    g.clearGroups();
    this.list.push(g);
  }
  /** caixa com base em y0; cell = rótulo na frente e no verso (laterais/topo na faixa de cor do rótulo) */
  box(w, h, d, color, x, y0, z, ry = 0, cell = 0, rx = 0, drop = null) {
    const r = cell ? cellUV(cell) : null;
    this._push(new THREE.BoxGeometry(w, h, d), cell ? '#ffffff' : color, x, y0 + h / 2, z, rx, ry, 0, r ? uv => {
      const du = r[2] - r[0], dv = r[3] - r[1];
      for (let i = 0; i < uv.count; i++) {
        const f = Math.floor(i / 6), u = uv.getX(i), v = uv.getY(i);
        if (f === 4 || f === 5) uv.setXY(i, r[0] + u * du, r[1] + v * dv);
        else uv.setXY(i, r[0] + 0.006 * du + u * 0.02 * du, r[1] + (0.1 + v * 0.8) * dv);
      }
    } : null, drop);
  }
  cyl(rt, rb, h, color, x, y0, z, seg = 10, cell = 0, open = false) {
    const r = cell ? cellUV(cell) : null;
    this._push(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open || !!cell), cell ? '#ffffff' : color, x, y0 + h / 2, z, 0, 0, 0, r ? uv => {
      const du = r[2] - r[0], dv = r[3] - r[1];
      for (let i = 0; i < uv.count; i++) uv.setXY(i, r[0] + uv.getX(i) * du, r[1] + (0.04 + uv.getY(i) * 0.92) * dv);
    } : null);
  }
  disc(r, color, x, y, z, seg = 10) { this._push(new THREE.CircleGeometry(r, seg), color, x, y, z, -PI / 2, 0, 0, null); }
  sph(r, color, x, y, z, sx = 1, sy = sx, sz = sx, ws = 8, hs = 6) {
    const g = new THREE.SphereGeometry(r, ws, hs); g.scale(sx, sy, sz);
    this._push(g, color, x, y, z, 0, 0, 0, null);
  }
  /** Produto pela forma; retorna a largura ocupada (m). onShelf: em prateleira (sem o fundo e as costas da caixa). */
  product(pid, x, y0, z, ry = 0, s = 1, onShelf = false) {
    const p = PRODUCTS[pid];
    const sh = p && SHAPES[p.shape];
    if (!sh) return 0.08;
    const cell = cellOf(p.art);
    if (sh.box) {
      const [w, h, d] = sh.box;
      this.box(w * s, h * s, d * s, null, x, y0, z, ry, cell, 0, onShelf ? [3, 5] : null);
      if (sh.gable) this.box(w * s * 0.96, sh.gable * s, 0.01, '#f4f4f2', x, y0 + h * s, z, ry);
      return Math.abs(Math.cos(ry)) > 0.5 ? w * s : d * s;
    }
    const r = sh.r * s, h = sh.h * s, neck = (sh.neck || 0) * s, lid = (sh.lid || 0) * s;
    const body = neck ? h - neck : h - lid;
    const rb = r * (sh.taper || 1);
    this.cyl(r, rb, body, null, x, y0, z, 10, cell);
    if (neck) {
      const rn = Math.max(0.011, r * 0.36);
      this.cyl(rn, r, neck * 0.38, sh.glass, x, y0 + body, z, 8);
      this.cyl(rn, rn, neck * 0.44, sh.glass, x, y0 + body + neck * 0.38, z, 8, 0, true);
      this.cyl(rn * 1.18, rn * 1.18, neck * 0.18, sh.cap, x, y0 + h - neck * 0.18, z, 8);
    } else if (lid) this.cyl(r * 1.03, r * 1.03, lid, sh.top, x, y0 + body, z, 10);
    else this.disc(r, sh.top || '#c9ced6', x, y0 + body, z, 10);
    return 2 * r;
  }
  build() { const g = mergeGeometries(this.list, false); this.list.forEach(x => x.dispose()); this.list = []; g.computeBoundingSphere(); return g; }
}
/** Material único dos produtos (atlas × cor de vértice). */
export const productMat = () => mat('pp-prod', () => new THREE.MeshStandardMaterial({ map: labelAtlas(), vertexColors: true, roughness: 0.42, metalness: 0.08 }));
/** Malha de uma geometria do construtor (em cache pela chave). */
const PM = (parent, key, fill) => M(parent, geo('pp:' + key, () => { const pb = new PB(); fill(pb); return pb.build(); }), productMat());

const hash = s => { let h = 2166136261; for (const ch of String(s || '')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
/** Preenche uma prateleira (x0..x1) com "frentes" de produtos do grupo; side ±1 = lado da gôndola. */
function fillRow(pb, R, list, x0, x1, y0, zFront, side, maxH = 0.38) {
  list = (list || []).filter(p => { const sh = SHAPES[p?.shape]; return sh && (sh.box ? sh.box[1] : sh.h) <= maxH; });
  if (!list.length) return;
  let x = x0;
  let k = Math.floor(R() * list.length);
  while (x < x1 - 0.04) {
    const p = list[k++ % list.length];
    const sh = SHAPES[p.shape];
    const d = sh.box ? sh.box[2] : sh.r * 2, w = sh.box ? sh.box[0] : sh.r * 2;
    const facings = 1 + Math.floor(R() * (w > 0.15 ? 2 : 4));
    for (let f = 0; f < facings && x + w < x1; f++) {
      const z = zFront - side * (d / 2 + 0.008);
      pb.product(p.id, x + w / 2, y0, z, (side > 0 ? 0 : PI) + (R() - 0.5) * 0.12, 1, true);
      x += w + 0.008;
    }
    x += 0.012;
  }
}
const SETS = [['drinks', 'drinks', 'snacks', 'pantry'], ['pantry', 'pantry', 'snacks', 'drinks'], ['beer', 'spirits', 'drinks', 'snacks'], ['hygiene', 'hygiene', 'meds', 'pantry'], ['snacks', 'snacks', 'pantry', 'drinks'], ['drinks', 'beer', 'hygiene', 'snacks']];

// ------------------------------------------------------------------ gôndola (substitui a antiga de caixinhas lisas)
def('grocery-shelf', {
  label: 'Gôndola de mercado', category: 'Mercado', icon: '🛒', collider: 'box', defaults: { v: -1, group: '' },
  build: (p, ctx) => {
    const g = grp();
    const v = +p.v >= 0 ? (+p.v | 0) % 6 : hash(ctx?.entity?.id || 'x') % 6;
    const group = p.group || '';
    CM(g, 'pp-gondola', (add, k) => {
      k.box(2.0, 0.12, 0.9, '#d0d4d9', 0, 0, 0); k.box(2.0, 1.8, 0.04, '#e9ecef', 0, 0.12, 0); k.box(2.0, 0.22, 0.92, '#e63946', 0, 1.88, 0);
      for (const x of [-1, 1]) k.box(0.04, 1.9, 0.9, '#c9ced6', x * 0.98, 0.1, 0);
      for (const y of [0.15, 0.55, 0.95, 1.35]) for (const s of [-1, 1]) {
        k.box(1.94, 0.025, 0.4, '#c9ced6', 0, y, s * 0.22); k.box(1.94, 0.045, 0.01, '#f1faee', 0, y - 0.03, s * 0.425);
        for (let i = 0; i < 5; i++) k.box(0.07, 0.03, 0.012, '#ffd60a', -0.8 + i * 0.4, y - 0.025, s * 0.432);
      }
    }, 0.55);
    // V7 (W1e, perf): os produtos da gôndola não projetam sombra (o corpo projeta): a passagem de sombra desenhava
    // milhares de triângulos de latinhas que não aparecem na tela. A pickagem não usa a malha (é a janela da prateleira).
    const pm = PM(g, `gond:${v}:${group}`, pb => {
      const R = rng(1000 + v * 17 + hash(group));
      [0.175, 0.575, 0.975, 1.375].forEach((y, lv) => {
        for (const s of [-1, 1]) {
          const grpName = group || SETS[(v + (s > 0 ? 0 : 3)) % SETS.length][lv];
          fillRow(pb, R, groupProducts(grpName), -0.95, 0.95, y, s * 0.42, s, 0.37);
        }
      });
    });
    pm.castShadow = false;
    return g;
  },
});
// prateleira de parede (uma face): armazém, farmácia, conveniência, cafeteria (grupo pelo parâmetro)
def('product-shelf', {
  label: 'Prateleira de produtos', category: 'Mercado', icon: '🥫', collider: 'box', defaults: { group: 'pantry', color: '#8a6440' },
  build: (p, ctx) => {
    const g = grp(); const group = p.group || 'pantry', c = p.color || '#8a6440';
    CM(g, 'pp-wshelf' + c, (add, k) => {
      k.box(1.2, 1.9, 0.03, c, 0, 0, -0.185); for (const x of [-1, 1]) k.box(0.03, 1.9, 0.4, c, x * 0.585, 0, 0);
      for (const y of [0.08, 0.5, 0.92, 1.34]) { k.box(1.14, 0.025, 0.37, c, 0, y, 0); k.box(1.14, 0.04, 0.008, '#f1faee', 0, y - 0.02, 0.19); }
      k.box(1.2, 0.04, 0.4, c, 0, 1.86, 0);
    }, 0.6);
    const v = hash(ctx?.entity?.id || 'y') % 4;
    PM(g, `wshelf:${group}:${v}`, pb => { const R = rng(77 + v * 13 + hash(group)); for (const y of [0.105, 0.525, 0.945, 1.365]) fillRow(pb, R, groupProducts(group), -0.56, 0.56, y, 0.185, 1, 0.38); });
    return g;
  },
});
// expositor refrigerado com portas de vidro (substitui o antigo): bebidas geladas de verdade (latas, garrafas, energéticos)
def('display-fridge', {
  label: 'Expositor refrigerado', category: 'Mercado', icon: '🥤', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'fridge' },
  build: (p, ctx) => {
    const g = grp();
    CM(g, 'pp-cooler', (add, k) => {
      k.box(1.4, 0.08, 0.75, '#1d2026', 0, 0, 0); k.box(1.4, 0.04, 0.75, '#2b2f36', 0, 2.04, 0); k.box(1.4, 0.24, 0.77, '#d62828', 0, 2.08, 0.0);
      for (const x of [-1, 1]) k.box(0.05, 2.0, 0.75, '#2b2f36', x * 0.675, 0.06, 0);
      k.box(1.3, 1.98, 0.03, '#e8eef2', 0, 0.06, -0.36);
      for (const y of [0.1, 0.5, 0.9, 1.3, 1.67]) k.box(1.3, 0.02, 0.62, '#c9d3da', 0, y, -0.02);
      k.box(0.03, 1.96, 0.04, '#3a3f47', 0, 0.06, 0.36);
    }, 0.4, 0.3);
    const R = rng(55 + (hash(ctx?.entity?.id || 'z') % 3));
    PM(g, 'cooler:' + (hash(ctx?.entity?.id || 'z') % 3), pb => {
      const lists = [groupProducts('drinks'), groupProducts('beer'), groupProducts('drinks'), [PRODUCTS['agua-500'], PRODUCTS['delvale'], PRODUCTS['parmalada']], groupProducts('drinks').filter(x => x.shape === 'can' || x.shape === 'tallcan')];
      [0.12, 0.52, 0.92, 1.32, 1.69].forEach((y, i) => fillRow(pb, R, lists[i], -0.63, 0.63, y, 0.3, 1, i === 4 ? 0.3 : 0.37));
    });
    M(g, plane(1.28, 0.05), glow('#f2fbff', 2, '#ffffff'), 0, 2.02, 0.05, PI / 2).castShadow = false;
    const doors = [];
    for (const [x0, sgn] of [[-0.675, 1], [0.675, -1]]) {
      const piv = part(grp()); piv.position.set(x0, 0, 0.375); g.add(piv);
      M(piv, colored('pp-coolerdoor' + sgn, (a, k) => { const w = 0.66, f = 0.035; k.box(w, f, 0.03, '#3a3f47', sgn * w / 2, 0.07, 0); k.box(w, f, 0.03, '#3a3f47', sgn * w / 2, 2.0, 0); k.box(f, 1.96, 0.03, '#3a3f47', sgn * f / 2, 0.07, 0); k.box(f, 1.96, 0.03, '#3a3f47', sgn * (w - f / 2), 0.07, 0); k.box(0.025, 0.5, 0.04, '#c9ced6', sgn * (w - 0.08), 0.85, 0.03); }), vcol(0.35, 0.6));
      M(piv, plane(0.6, 1.9), glass('#d8eef6', 0.18), sgn * 0.33, 1.04, 0.002);
      doors.push([piv, sgn]);
    }
    g.userData.animated = true;
    return { object: g, tick: openAnimator(ctx, k => { for (const [d, s] of doors) d.rotation.y = s * k * 1.7; }) };
  },
});
// adega/bar: espelho, prateleiras de destilados e vinhos com fita de LED
def('bottle-wall', {
  label: 'Estante de bebidas (bar)', category: 'Restaurante', icon: '🍾', collider: 'box', defaults: { led: '#9b5cff' },
  build: p => {
    const g = grp(); const led = p.led || '#9b5cff';
    CM(g, 'pp-bwall', (add, k) => {
      k.box(2.4, 2.3, 0.05, '#2a1a12', 0, 0, -0.15); for (const x of [-1, 1]) k.box(0.05, 2.3, 0.35, '#3a2416', x * 1.175, 0, 0);
      for (const y of [0.0, 0.9, 1.35, 1.8]) k.box(2.3, 0.03, 0.33, '#3a2416', 0, y, 0);
      k.box(2.4, 0.9, 0.35, '#2b1a10', 0, 0, 0.0);
    }, 0.5);
    M(g, plane(2.3, 1.3), std('#9aa6b2', 0.08, 0.95), 0, 1.58, -0.12).castShadow = false;
    PM(g, 'bwall', pb => { const R = rng(9); const sp = groupProducts('spirits'); for (const y of [0.93, 1.38, 1.83]) fillRow(pb, R, sp, -1.12, 1.12, y, 0.14, 1, 0.42); });
    for (const y of [0.88, 1.33, 1.78]) M(g, box(2.28, 0.012, 0.012), glow(led, 3), 0, y, 0.16).castShadow = false;
    return g;
  },
});
// produto avulso (bancada, mesa, caixa): pode ser pego, examinado e consumido pelo nome
def('product', {
  label: 'Produto (paródia)', category: 'Mercado', icon: '🥫', collider: 'none', holdable: true, defaults: { id: 'koka-lata' },
  build: p => { const g = grp(); const id = PRODUCTS[p.id] ? p.id : 'koka-lata'; PM(g, 'one:' + id, pb => pb.product(id, 0, 0, 0, 0)); return g; },
});

// ------------------------------------------------------------------ sorveteria (110)
const PASTEL = ['#f8c8dc', '#bde0fe', '#cdeac0', '#fff1b6', '#e2c8f8'];
/** Balcão refrigerado de sorvetes: vidro curvo, cubas com os sabores (montinhos com pá), casquinhas por cima. */
def('gelato-case', {
  label: 'Balcão de sorvetes (cubas)', category: 'Sorveteria', icon: '🍨', collider: 'box', defaults: { color: '#f8c8dc' },
  interact: { type: 'shop', state: 'closed', shop: { kind: 'icecream' } },
  build: p => {
    const g = grp(); const c = p.color || '#f8c8dc';
    CM(g, 'pp-gelato2' + c, (add, k) => {
      k.box(1.9, 0.82, 0.9, '#f4f1ea', 0, 0, 0); for (let i = 0; i < 6; i++) k.box(0.3, 0.78, 0.01, i % 2 ? c : '#ffffff', -0.78 + i * 0.312, 0.02, 0.455);
      k.box(1.8, 0.02, 0.62, '#9fb0ba', 0, 0.8, -0.03);
      k.box(1.94, 0.1, 0.06, '#d8d2c4', 0, 0.82, 0.43); k.box(1.94, 0.12, 0.2, '#d8d2c4', 0, 0.82, -0.37); for (const s of [-1, 1]) k.box(0.06, 0.1, 0.9, '#d8d2c4', s * 0.94, 0.82, 0);
      // cubas (2 fileiras × 6) com o sorvete em montinho e a pazinha
      for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) {
        const f = FLAVORS[(r * 6 + i) % FLAVORS.length], x = -0.72 + i * 0.29, z = -0.15 + r * 0.27;
        k.box(0.27, 0.1, 0.24, '#c3cbd2', x, 0.8, z);
        k.sph(0.115, f[2], x, 0.9, z, 1.1, 0.45, 0.95, 12, 8); k.sph(0.055, f[3], x + 0.04, 0.94, z - 0.03, 1, 0.55, 1, 8, 6); k.sph(0.04, f[2], x - 0.05, 0.95, z + 0.04, 1, 0.6, 1, 8, 6);
        k.box(0.025, 0.012, 0.17, '#c9ced6', x - 0.07, 0.96, z + 0.02, 0.3, -0.5);
        k.box(0.2, 0.035, 0.004, '#ffffff', x, 0.885, z + 0.123);
      }
      for (const s of [-1, 1]) k.box(0.04, 0.45, 0.04, '#c9ced6', s * 0.93, 0.92, -0.38);
      k.box(1.9, 0.04, 0.12, '#c9ced6', 0, 1.35, -0.38);
      // casquinhas e copinhos em cima
      for (let i = 0; i < 6; i++) k.cone(0.03, 0.12, '#d9a066', -0.85 + i * 0.07, 1.39, -0.38, 10, PI);
      for (let i = 0; i < 4; i++) k.cyl(0.035, 0.028, 0.06, ['#ff8fb8', '#ffffff', '#bde0fe', '#cdeac0'][i], 0.55 + i * 0.09, 1.39, -0.38, 12);
    }, 0.45);
    // vidro curvo da frente (quarto de cilindro, do aro da frente até o topo)
    M(g, geo('pp-gelatoglass2', () => { const s = new THREE.CylinderGeometry(0.44, 0.44, 1.86, 20, 1, true, 0, PI / 2); s.rotateZ(PI / 2); return s; }), glass('#e0f4ff', 0.16), 0, 0.92, -0.02).castShadow = false;
    M(g, box(1.8, 0.01, 0.02), glow('#e9fbff', 2.2), 0, 1.345, -0.33).castShadow = false;
    return g;
  },
});
/** Letreiro de sorveteria: casquinha gigante 3D + placa com o nome (editável pelo mestre). */
def('icecream-sign', {
  label: 'Letreiro de sorveteria', category: 'Sorveteria', icon: '🍦', collider: 'none', defaults: { text: 'SORVETES', color: '#ff4f8b', font: '', y: 2.3 },
  build: p => {
    const g = grp(); const text = String(p.text || 'SORVETES').slice(0, 20), color = p.color || '#ff4f8b', font = p.font || '', y = +p.y || 2.3;
    const tex = ctex(`pp-icesign:${text}:${color}:${font}`, 512, 128, (c, w, h) => { c.fillStyle = '#fff8f0'; c.fillRect(0, 0, w, h); c.fillStyle = color; c.fillRect(0, h - 14, w, 14); c.font = `bold 64px ${signFont(font, '"Segoe Script", "Comic Sans MS", cursive')}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 - 6, w - 30); });
    M(g, box(1.6, 0.42, 0.05), std('#ffffff', 0.5), 0, y, 0.025);
    M(g, plane(1.56, 0.39), mat('pp-icesignm:' + text + color + font, () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.55, roughness: 0.6 })), 0, y, 0.052).castShadow = false;
    CM(g, 'pp-giantcone', (add, k) => { k.cone(0.16, 0.5, '#d9a066', 0, -0.5, 0, 14, PI); k.sph(0.18, '#f48fb1', 0, 0.06, 0, 1, 0.85, 1, 14, 10); k.sph(0.15, '#6d4026', 0.02, 0.27, 0, 1, 0.85, 1, 12, 8); k.sph(0.04, '#d62828', 0.02, 0.43, 0, 1, 1, 1, 8, 6); }, 0.4, 0, 1.0, y + 0.05, 0.2);
    return g;
  },
});
/** Bancada de coberturas: potes de vidro com granulado, confetes, castanhas, caldas. */
def('topping-bar', {
  label: 'Bancada de coberturas', category: 'Sorveteria', icon: '🍫', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'pp-topping', (add, k) => {
      k.box(1.2, 0.9, 0.55, '#ffffff', 0, 0, 0); k.box(1.24, 0.04, 0.6, '#f8c8dc', 0, 0.9, 0);
      const C = ['#5a2a10', '#ff4f8b', '#f2c230', '#8a5a32', '#3a86ff', '#e63946', '#fbfaf5', '#2a9d8f'];
      for (let i = 0; i < 8; i++) { const x = -0.48 + (i % 4) * 0.32, z = -0.12 + Math.floor(i / 4) * 0.24; k.cyl(0.07, 0.07, 0.07, C[i], x, 0.94, z, 12); for (let j = 0; j < 5; j++) k.sph(0.012, i % 2 ? '#ffffff' : C[(i + 3) % 8], x + Math.cos(j * 1.3) * 0.04, 1.015, z + Math.sin(j * 1.3) * 0.04); }
      for (let i = 0; i < 3; i++) { k.cyl(0.035, 0.04, 0.2, ['#5a2a10', '#c8102e', '#d9a066'][i], 0.42 + i * 0.0, 0.94, -0.2 + i * 0.12, 10); k.cyl(0.012, 0.02, 0.06, '#f4f4f2', 0.42, 1.14, -0.2 + i * 0.12, 6); }
    }, 0.35);
    M(g, geo('pp-toppingglass', () => new THREE.BoxGeometry(1.0, 0.12, 0.5)), glass('#eaf6ff', 0.14), -0.08, 0.99, 0).castShadow = false;
    return g;
  },
});
/** Mesinha bistrô (redonda, tampo colorido). */
def('bistro-table', {
  label: 'Mesinha bistrô', category: 'Sorveteria', icon: '☕', collider: 'box', surface: 'wood', defaults: { color: '#f8c8dc' },
  build: p => { const g = grp(); const c = p.color || '#f8c8dc'; CM(g, 'pp-bistro' + c, (add, k) => { k.cyl(0.36, 0.36, 0.03, c, 0, 0.72, 0, 20); k.cyl(0.37, 0.37, 0.012, '#ffffff', 0, 0.714, 0, 20); k.cyl(0.025, 0.03, 0.7, '#3a3f47', 0, 0.02, 0, 8); k.cyl(0.22, 0.24, 0.025, '#3a3f47', 0, 0, 0, 16); }, 0.35, 0.3); return g; },
});
/** Cadeirinha de sorveteria/café (encosto de arame). */
def('bistro-chair', {
  label: 'Cadeira bistrô', category: 'Sorveteria', icon: '🪑', collider: 'none', defaults: { color: '#f8c8dc' },
  build: p => { const g = grp(); const c = p.color || '#f8c8dc'; CM(g, 'pp-bchair' + c, (add, k) => { k.cyl(0.21, 0.21, 0.04, c, 0, 0.45, 0, 16); for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) k.rod([x * 0.9, 0.45, z * 0.9], [x * 1.25, 0, z * 1.25], 0.012, '#3a3f47'); k.torus(0.19, 0.012, '#3a3f47', 0, 0.8, -0.16, 0, 0, PI); k.rod([-0.19, 0.47, -0.16], [-0.19, 0.8, -0.16], 0.012, '#3a3f47'); k.rod([0.19, 0.47, -0.16], [0.19, 0.8, -0.16], 0.012, '#3a3f47'); for (let i = 0; i < 4; i++) k.rod([-0.12 + i * 0.08, 0.5, -0.17], [-0.12 + i * 0.08, 0.95, -0.17], 0.006, '#3a3f47'); }, 0.4, 0.4); return g; },
});
/** Carrinho de sorvete (picolés), para shoppings e praças. */
def('icecream-cart', {
  label: 'Carrinho de sorvete', category: 'Sorveteria', icon: '🛒', collider: 'box', interact: { type: 'shop', state: 'closed', shop: { kind: 'icecream' } },
  build: () => {
    const g = grp();
    CM(g, 'pp-icecart', (add, k) => {
      k.box(1.2, 0.7, 0.65, '#ffffff', 0, 0.25, 0); k.box(1.2, 0.12, 0.66, '#3a86ff', 0, 0.55, 0); k.box(1.24, 0.05, 0.7, '#d0d4d9', 0, 0.95, 0);
      for (const x of [-0.45, 0.45]) { k.cyl(0.18, 0.18, 0.05, '#2b2b2b', x, 0.18, 0.34, 16, PI / 2); k.cyl(0.05, 0.05, 0.06, '#c9ced6', x, 0.18, 0.37, 8, PI / 2); }
      k.rod([0.6, 0.6, -0.2], [0.85, 0.85, -0.2], 0.018, '#c9ced6'); k.rod([0.6, 0.6, 0.2], [0.85, 0.85, 0.2], 0.018, '#c9ced6'); k.rod([0.85, 0.85, -0.22], [0.85, 0.85, 0.22], 0.02, '#2b2b2b');
      k.cyl(0.02, 0.02, 1.2, '#c9ced6', -0.5, 0.95, 0, 8); k.cone(0.7, 0.3, '#ff4f8b', -0.5, 2.0, 0, 16);
      for (let i = 0; i < 8; i++) k.box(0.02, 0.32, 0.01, '#ffffff', -0.5 + Math.cos(i * PI / 4) * 0.35, 2.0, Math.sin(i * PI / 4) * 0.35, i * PI / 4, 0.75);
      for (let i = 0; i < 4; i++) { k.box(0.06, 0.09, 0.02, FLAVORS[i][2], -0.2 + i * 0.13, 0.98, 0.1); k.box(0.008, 0.06, 0.008, '#d9a066', -0.2 + i * 0.13, 0.92, 0.1); }
    }, 0.45);
    return g;
  },
});

// ------------------------------------------------------------------ cafeteria (111)
/** Máquina de espresso profissional: 2 grupos, porta-filtros, vaporizador, manômetros, xícaras em cima. */
def('espresso-machine', {
  label: 'Máquina de espresso', category: 'Cafeteria', icon: '☕', collider: 'none', defaults: { color: '#c9ced6' },
  build: (p) => {
    const g = grp(); const c = p.color || '#c9ced6';
    CM(g, 'pp-espresso' + c, (add, k) => {
      k.box(0.78, 0.42, 0.5, c, 0, 0.05, 0); k.box(0.8, 0.05, 0.52, '#2b2b2b', 0, 0.47, 0); k.box(0.7, 0.05, 0.3, '#3a3f47', 0, 0, 0.06);
      for (let i = 0; i < 8; i++) k.box(0.04, 0.008, 0.26, '#1d1d1d', -0.3 + i * 0.085, 0.052, 0.06);
      for (const x of [-0.18, 0.18]) {
        k.cyl(0.055, 0.06, 0.08, '#8a8f96', x, 0.3, 0.27, 14); k.cyl(0.045, 0.045, 0.03, '#2b2b2b', x, 0.26, 0.27, 12);
        k.rod([x, 0.27, 0.29], [x, 0.27, 0.48], 0.012, '#1d1d1d'); k.box(0.025, 0.018, 0.08, '#1d1d1d', x, 0.26, 0.48);
        k.cyl(0.032, 0.025, 0.045, '#f4f4f2', x, 0.055, 0.25, 12);
      }
      k.rod([0.36, 0.38, 0.2], [0.42, 0.12, 0.3], 0.008, '#c9ced6'); k.rod([-0.36, 0.38, 0.2], [-0.4, 0.14, 0.28], 0.008, '#c9ced6');
      for (const x of [-0.08, 0.08]) { k.cyl(0.04, 0.04, 0.012, '#ffffff', x, 0.44, 0.255, 14, PI / 2); k.box(0.004, 0.025, 0.004, '#c8102e', x, 0.44, 0.262); }
      for (let i = 0; i < 6; i++) { k.cyl(0.032, 0.026, 0.05, '#f4f4f2', -0.28 + (i % 3) * 0.08, 0.52, -0.08 + Math.floor(i / 3) * 0.1, 12); }
      k.box(0.8, 0.012, 0.012, '#c9a227', 0, 0.38, 0.252);
    }, 0.25, 0.7);
    const st = addSteam(g, 6, 0.02, 0.0); st.position.set(0.42, 0.12, 0.3); st.scale.setScalar(0.8);
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { st.material.uniforms.uTime.value = t; } };
  },
});
def('coffee-grinder', {
  label: 'Moedor de café', category: 'Cafeteria', icon: '🫘', collider: 'none',
  build: () => {
    const g = grp();
    CM(g, 'pp-grinder', (add, k) => { k.box(0.18, 0.28, 0.24, '#1d1d1d', 0, 0, 0); k.cyl(0.07, 0.04, 0.08, '#2b2b2b', 0, 0.28, 0, 12); k.box(0.12, 0.05, 0.06, '#c9ced6', 0, 0.1, 0.13); for (let i = 0; i < 18; i++) k.sph(0.012, i % 2 ? '#4a2a14' : '#3a1d0e', Math.cos(i) * 0.05, 0.4 + (i % 5) * 0.02, Math.sin(i * 1.7) * 0.05, 1.2, 0.8, 1); }, 0.4, 0.4);
    M(g, cupGeo('pp-hopper', [[0.04, 0], [0.1, 0.2], [0.105, 0.2], [0.045, 0]]), glass('#f2e6d0', 0.3), 0, 0.36, 0);
    return g;
  },
});
/** Vitrine de doces: bolos, croissants, donuts e cookies em 3 andares com LED. */
def('pastry-case', {
  label: 'Vitrine de doces', category: 'Cafeteria', icon: '🥐', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'pp-pastry', (add, k) => {
      k.box(1.2, 0.9, 0.6, '#3a2416', 0, 0, 0); k.box(1.24, 0.04, 0.64, '#d8d2c4', 0, 0.9, 0); k.box(1.16, 0.02, 0.5, '#e8e4dc', 0, 1.2, -0.02); k.box(1.24, 0.03, 0.64, '#2b2b2b', 0, 1.52, 0);
      for (const x of [-0.6, 0.6]) k.box(0.02, 0.6, 0.6, '#c9a227', x, 0.92, 0);
      const r = rng(5);
      for (let i = 0; i < 4; i++) { const x = -0.42 + i * 0.28; k.cyl(0.1, 0.1, 0.01, '#f8f7f2', x, 0.94, 0, 16); if (i % 2) { k.cyl(0.09, 0.09, 0.08, ['#6d4026', '#f6e7b8', '#f48fb1', '#e8a043'][i], x, 0.95, 0, 16); k.cyl(0.092, 0.092, 0.012, '#fbfaf5', x, 1.03, 0, 16); k.sph(0.015, '#d62828', x, 1.05, 0); } else for (let j = 0; j < 3; j++) k.torus(0.03, 0.014, ['#e8a043', '#f48fb1', '#6d4026'][j], x - 0.05 + j * 0.05, 0.965, 0.02 * (j - 1), PI / 2); }
      for (let i = 0; i < 6; i++) { const x = -0.48 + i * 0.19; k.sph(0.05, '#d9902a', x, 1.25, -0.02 + (r() - 0.5) * 0.06, 1.6, 0.6, 0.8, 10, 6); }
      for (let i = 0; i < 8; i++) k.cyl(0.035, 0.035, 0.012, i % 2 ? '#8a5a32' : '#c48a4a', -0.45 + i * 0.13, 1.22, 0.14, 12);
    }, 0.5);
    M(g, geo('pp-pastryglass', () => new THREE.BoxGeometry(1.18, 0.58, 0.58)), glass('#e8f6ff', 0.14), 0, 1.22, 0).castShadow = false;
    M(g, box(1.1, 0.01, 0.02), glow('#fff4dd', 2), 0, 1.5, 0.22).castShadow = false;
    return g;
  },
});
/** Balcão da cafeteria (madeira com tampo de mármore, caixa registradora, pote de gorjetas e copos). */
def('cafe-counter', {
  label: 'Balcão da cafeteria', category: 'Cafeteria', icon: '🧾', collider: 'box', surface: 'wood', interact: { type: 'shop', state: 'closed', shop: { kind: 'cafe' } },
  build: () => {
    const g = grp();
    CM(g, 'pp-cafecounter', (add, k) => {
      k.box(2.4, 1.0, 0.7, '#5a3a24', 0, 0, 0); for (let i = 0; i < 10; i++) k.box(0.2, 0.92, 0.02, i % 2 ? '#6b4a2e' : '#5e3e26', -1.08 + i * 0.24, 0.04, 0.355);
      k.box(2.46, 0.05, 0.76, '#eae6df', 0, 1.0, 0); k.box(2.46, 0.008, 0.76, '#cfc8bd', 0, 1.0, 0.0);
      k.box(0.32, 0.14, 0.26, '#2b2b2b', -0.9, 1.05, -0.08); k.box(0.26, 0.18, 0.03, '#1d1f22', -0.9, 1.2, -0.17, 0, -0.35);
      k.cyl(0.06, 0.06, 0.12, '#dfeaf0', 0.95, 1.05, 0.12, 12); k.box(0.12, 0.05, 0.002, '#ffd400', 0.95, 1.1, 0.181);
      for (let i = 0; i < 3; i++) k.cyl(0.042, 0.034, 0.12, '#f4f4f2', 0.55 + i * 0.1, 1.05, -0.18, 12); // V6 (19): eram 4 xícaras no MESMO lugar (×0) em cada ponto
      for (let i = 0; i < 6; i++) k.cyl(0.045, 0.034, 0.03, i % 2 ? '#e8e2d2' : '#ffffff', 0.25, 1.05 + i * 0.03, -0.22, 12);
    }, 0.45);
    M(g, plane(0.22, 0.14), glow('#7fd0ff', 1.1, '#102030'), -0.9, 1.22, -0.155, -0.35).castShadow = false;
    return g;
  },
});
def('coffee-sacks', {
  label: 'Sacas de café', category: 'Cafeteria', icon: '🫘', collider: 'box',
  build: () => {
    const g = grp();
    const tex = ctex('pp-sack', 256, 256, (c, w, h) => { c.fillStyle = '#b8955f'; c.fillRect(0, 0, w, h); for (let i = 0; i < 3000; i++) { c.fillStyle = Math.random() < 0.5 ? 'rgba(90,60,20,.25)' : 'rgba(255,240,200,.15)'; c.fillRect(Math.random() * w, Math.random() * h, 2, 1); } c.fillStyle = '#3a1d0e'; c.font = 'bold 34px Georgia, serif'; c.textAlign = 'center'; c.fillText('CAFÉ', w / 2, 110); c.font = 'bold 22px Georgia, serif'; c.fillText('FAZENDA BOA VISTA', w / 2, 146); c.fillText('★ 60 kg ★', w / 2, 180); });
    const m = mat('pp-sackm', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
    const sg = geo('pp-sackg', () => { const s = new THREE.SphereGeometry(0.3, 14, 10); s.scale(1, 1.1, 0.7); const pa = s.attributes.position; for (let i = 0; i < pa.count; i++) { if (pa.getY(i) < -0.15) pa.setY(i, -0.15 - (pa.getY(i) + 0.15) * 0.15); } s.computeVertexNormals(); s.translate(0, 0.17, 0); return s; });
    M(g, sg, m, -0.25, 0, 0, 0, 0.3); M(g, sg, m, 0.3, 0, 0.05, 0, -0.2); M(g, sg, m, 0.02, 0.42, 0.02, 0.2, 0.1, 0, 0.9);
    CM(g, 'pp-beans', (add, k) => { const r = rng(4); for (let i = 0; i < 30; i++) k.sph(0.011, '#3a1d0e', (r() - 0.5) * 0.5, 0.012, 0.35 + r() * 0.15, 1.2, 0.7, 1, 6, 4); }, 0.5); // V6 (19): grão de 1 cm com 144 triângulos → 36
    return g;
  },
});
/** Luminária pendente (cúpula de metal com lâmpada aparente) — decorativa; a luz de verdade é do gerador. */
def('pendant-lamp', {
  label: 'Luminária pendente', category: 'Cafeteria', icon: '💡', collider: 'none', defaults: { color: '#1d1d1d', y: 2.95 },
  build: p => { const g = grp(); const c = p.color || '#1d1d1d', y = +p.y || 2.95; CM(g, 'pp-pendant2' + c, (add, k) => { k.cyl(0.004, 0.004, 0.62, '#1d1d1d', 0, y - 0.62, 0, 4); k.lathe([[0.02, 0], [0.08, -0.04], [0.16, -0.18], [0.155, -0.185], [0.075, -0.045], [0.015, -0.005]], c, 0, y - 0.62, 0, 16); }, 0.5, 0.5); M(g, sph(0.05, 10, 8), glow('#ffd59a', 4, '#ffffff'), 0, y - 0.77, 0).castShadow = false; return g; },
});

// ------------------------------------------------------------------ pratos servidos (casquinha, taça, cafés…)
const FOODS = {};
const food = (id, label, icon, portions, drink, build, extra = {}) => { FOODS[id] = { label, icon, portions, drink, ...extra, build }; };
const FOODM = () => vcol(0.5, 0, '#100604');
const nameOf = ctx => liveEntity(ctx)?.name || ctx?.entity?.name || '';
const scoops = (g, key, f, list) => list.map(([x, y, z, r], i) => M(g, colored(`${key}:${f[0]}:${i}`, (a, k) => { k.sph(r, f[2], x, y, z, 1, 0.9, 1, 12, 9); k.sph(r * 0.35, f[3], x + r * 0.4, y + r * 0.45, z + r * 0.2, 1, 0.6, 1, 6, 5); }), FOODM()));
food('food-icecream-cone', 'Casquinha de sorvete', '🍦', 3, false, (p, ctx) => {
  const g = grp(); const f = flavorOf(nameOf(ctx));
  CM(g, 'pp-cone', (a, k) => { k.cone(0.035, 0.13, '#d9a066', 0, 0, 0, 12, PI); for (let i = 0; i < 4; i++) k.torus(0.03 - i * 0.006, 0.002, '#b8823e', 0, 0.12 - i * 0.025, 0, PI / 2); }, 0.7);
  const parts = scoops(g, 'cone', f, [[0, 0.145, 0, 0.042], [0, 0.205, 0, 0.038], [0.0, 0.25, 0, 0.022]]);
  return serve(g, ctx, { parts });
}, { holdable: true });
food('food-icecream-cup', 'Copinho de sorvete', '🍨', 4, false, (p, ctx) => {
  const g = grp(); const f = flavorOf(nameOf(ctx));
  M(g, cupGeo('pp-icecup', [[0, 0], [0.035, 0], [0.048, 0.06], [0.05, 0.062], [0.046, 0.062], [0.032, 0.004], [0, 0.004]]), std('#ff8fb8', 0.5));
  const parts = scoops(g, 'cup', f, [[-0.015, 0.07, 0, 0.033], [0.02, 0.075, 0.01, 0.03], [0, 0.1, -0.005, 0.028]]);
  CM(g, 'pp-spoon', (a, k) => k.box(0.008, 0.002, 0.09, '#ff4f8b', 0.03, 0.11, 0.0, 0.2, 0.9), 0.4);
  return serve(g, ctx, { parts });
}, { holdable: true });
food('food-sundae', 'Taça de sorvete (sundae)', '🍨', 5, false, (p, ctx) => {
  const g = grp(); const f = flavorOf(nameOf(ctx) || 'chocolate'); const banana = /banana/i.test(nameOf(ctx));
  glassCup(g, 'pp-sundaeglass', [[0, 0], [0.045, 0.002], [0.045, 0.008], [0.008, 0.012], [0.007, 0.06], [0.055, 0.08], [0.07, 0.13], [0.066, 0.13], [0.05, 0.085], [0, 0.07]]);
  const parts = [
    ...scoops(g, 'sund', FLAVORS[2], [[-0.025, 0.12, 0, 0.035]]), ...scoops(g, 'sund2', f, [[0.025, 0.12, 0, 0.035]]), ...scoops(g, 'sund3', FLAVORS[0], [[0, 0.15, 0.01, 0.033]]),
    M(g, colored('pp-sundtop' + banana, (a, k) => { k.sph(0.03, '#fbfaf5', 0, 0.185, 0.01, 1, 0.8, 1); k.sph(0.014, '#c8102e', 0, 0.215, 0.01); k.cyl(0.002, 0.001, 0.03, '#5a8a3a', 0.005, 0.225, 0.01, 4); for (let i = 0; i < 6; i++) k.box(0.05, 0.004, 0.012, '#4a2410', Math.cos(i) * 0.03, 0.16 - i * 0.008, Math.sin(i) * 0.03, i); if (banana) k.sph(0.022, '#f6e27a', 0.05, 0.13, 0, 2.4, 0.7, 0.8); k.box(0.012, 0.07, 0.03, '#e8b46a', -0.04, 0.17, 0, 0, 0, 0.4); }), FOODM()),
  ];
  return serve(g, ctx, { parts });
}, { holdable: true });
food('food-milkshake', 'Milkshake', '🥤', 3, true, (p, ctx) => {
  const g = grp(); const f = flavorOf(nameOf(ctx) || 'morango');
  glassCup(g, 'pp-shakeglass', [[0, 0], [0.04, 0], [0.042, 0.004], [0.034, 0.02], [0.045, 0.2], [0.042, 0.2], [0.03, 0.022], [0, 0.012]]);
  const liquid = M(g, colored('pp-shakeliq' + f[0], (a, k) => k.cyl(0.04, 0.03, 0.17, f[2], 0, 0.02, 0, 14)), FOODM());
  CM(g, 'pp-shaketop' + f[0], (a, k) => { k.sph(0.04, '#fbfaf5', 0, 0.21, 0, 1, 0.7, 1); k.sph(0.012, '#c8102e', 0, 0.24, 0); k.rod([0.01, 0.15, 0], [0.03, 0.3, 0.01], 0.005, '#ff4f8b'); }, 0.4).userData.part = true;
  return serve(g, ctx, { liquid });
}, { holdable: true });
food('food-acai-bowl', 'Açaí na tigela', '🫐', 5, false, (p, ctx) => {
  const g = grp();
  M(g, cupGeo('pp-acaibowl', [[0, 0], [0.05, 0], [0.075, 0.05], [0.078, 0.052], [0.072, 0.052], [0.046, 0.006], [0, 0.006]]), std('#f4f1ea', 0.3));
  const parts = [0, 1, 2, 3].map(i => M(g, colored('pp-acai' + i, (a, k) => { const ang = i * PI / 2; k.sph(0.035, '#4a1a5e', Math.cos(ang) * 0.03, 0.045, Math.sin(ang) * 0.03, 1.2, 0.5, 1.2); if (i === 0) for (let j = 0; j < 8; j++) k.sph(0.008, '#d9a066', 0.02 + j * 0.006, 0.065, -0.02 + (j % 3) * 0.01); if (i === 1) for (let j = 0; j < 3; j++) k.cyl(0.012, 0.012, 0.004, '#f6e27a', -0.03 + j * 0.012, 0.064, 0.02, 10); if (i === 2) k.sph(0.012, '#e63946', -0.02, 0.066, -0.02); }), FOODM()));
  return serve(g, ctx, { parts });
}, { holdable: true });
food('food-popsicle', 'Picolé', '🍡', 2, false, (p, ctx) => {
  const g = grp(); const f = flavorOf(nameOf(ctx) || 'limão');
  CM(g, 'pp-stick', (a, k) => k.box(0.012, 0.08, 0.004, '#e0c08a', 0, 0, 0), 0.8);
  const parts = [0, 1].map(i => M(g, colored(`pp-pop${f[0]}${i}`, (a, k) => k.box(0.045, 0.05, 0.022, f[2], 0, 0.06 + i * 0.05, 0)), FOODM()));
  return serve(g, ctx, { parts });
}, { holdable: true });
food('food-coffee-espresso', 'Café espresso', '☕', 1, true, (p, ctx) => {
  const g = grp(); M(g, cupGeo('pp-espsaucer', [[0, 0], [0.05, 0.003], [0.058, 0.01], [0, 0.007]]), std('#f8f7f2', 0.15));
  M(g, cupGeo('pp-espcup', [[0, 0.007], [0.022, 0.007], [0.03, 0.05], [0.032, 0.052], [0.028, 0.052], [0.02, 0.012], [0, 0.012]]), std('#f8f7f2', 0.15));
  const liquid = M(g, colored('pp-espliq', (a, k) => { k.cyl(0.027, 0.02, 0.035, '#2a1408', 0, 0.012, 0, 14); k.cyl(0.0275, 0.0275, 0.002, '#b8823e', 0, 0.047, 0, 14); }), vcol(0.15, 0, '#0a0402'));
  return serve(g, ctx, { steam: [4, 0.018, 0.05], liquid });
}, { holdable: true });
food('food-coffee-cappuccino', 'Cappuccino', '☕', 2, true, (p, ctx) => {
  const g = grp(); M(g, cupGeo('saucer', [[0, 0], [0.07, 0.004], [0.08, 0.012], [0, 0.008]]), std('#f8f7f2', 0.15));
  M(g, cupGeo('pp-capcup', [[0, 0.008], [0.03, 0.008], [0.05, 0.07], [0.053, 0.072], [0.048, 0.072], [0.028, 0.016], [0, 0.016]]), std('#3a6b8a', 0.25));
  M(g, geo('cuphandle', () => new THREE.TorusGeometry(0.018, 0.005, 6, 12, PI)), std('#3a6b8a', 0.25), 0.055, 0.045, 0, 0, 0, -PI / 2);
  const art = ctex('pp-latteart', 128, 128, (c, w, h) => { c.fillStyle = '#c08a54'; c.fillRect(0, 0, w, h); c.fillStyle = '#f6ead8'; c.beginPath(); c.arc(w / 2 - 14, h / 2 - 8, 20, 0, PI * 2); c.arc(w / 2 + 14, h / 2 - 8, 20, 0, PI * 2); c.fill(); c.beginPath(); c.moveTo(w / 2 - 33, h / 2); c.lineTo(w / 2, h / 2 + 34); c.lineTo(w / 2 + 33, h / 2); c.fill(); });
  const liquid = grp(); g.add(liquid); M(liquid, cyl(0.045, 0.034, 0.05, 16), std('#5a2e14', 0.2), 0, 0.041, 0); M(liquid, geo('pp-foamdisc', () => new THREE.CircleGeometry(0.046, 20).rotateX(-PI / 2)), mat('pp-foamm', () => new THREE.MeshStandardMaterial({ map: art, roughness: 0.6 })), 0, 0.067, 0);
  liquid.userData.part = true;
  return serve(g, ctx, { steam: [5, 0.025, 0.07], liquid });
}, { holdable: true });
food('food-coffee-latte', 'Café latte', '🥛', 3, true, (p, ctx) => {
  const g = grp(); glassCup(g, 'pp-latteglass', [[0, 0], [0.035, 0], [0.04, 0.14], [0.037, 0.14], [0.032, 0.008], [0, 0.008]]);
  const liquid = M(g, colored('pp-latteliq', (a, k) => { k.cyl(0.033, 0.031, 0.05, '#e9dcc4', 0, 0.008, 0, 14); k.cyl(0.035, 0.033, 0.04, '#9a6a3a', 0, 0.058, 0, 14); k.cyl(0.036, 0.035, 0.03, '#f6efe4', 0, 0.098, 0, 14); }), FOODM());
  return serve(g, ctx, { steam: [4, 0.02, 0.13], liquid });
}, { holdable: true });
food('food-coffee-cocoa', 'Chocolate quente', '🍫', 2, true, (p, ctx) => {
  const g = grp(); M(g, cupGeo('pp-mug', [[0, 0], [0.04, 0], [0.042, 0.1], [0.038, 0.1], [0.036, 0.008], [0, 0.008]]), std('#c8102e', 0.3));
  M(g, geo('pp-mughandle', () => new THREE.TorusGeometry(0.025, 0.007, 6, 12, PI)), std('#c8102e', 0.3), 0.045, 0.05, 0, 0, 0, -PI / 2);
  const liquid = M(g, colored('pp-cocoa', (a, k) => { k.cyl(0.037, 0.035, 0.085, '#5a2a10', 0, 0.008, 0, 14); for (let i = 0; i < 5; i++) k.box(0.014, 0.012, 0.014, '#fbfaf5', Math.cos(i * 1.3) * 0.018, 0.095, Math.sin(i * 1.3) * 0.018, i); }), FOODM());
  return serve(g, ctx, { steam: [5, 0.025, 0.1], liquid });
}, { holdable: true });
food('food-coffee-iced', 'Café gelado', '🧋', 3, true, (p, ctx) => {
  const g = grp(); const milk = /leite/i.test(nameOf(ctx));
  M(g, cupGeo('pp-icedcup', [[0, 0], [0.032, 0], [0.042, 0.16], [0.044, 0.162], [0.04, 0.162], [0.03, 0.004], [0, 0.004]]), mat('pp-icedcupm', () => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.15, transparent: true, opacity: 0.35, depthWrite: false })));
  const liquid = M(g, colored('pp-icedliq' + milk, (a, k) => { k.cyl(0.039, 0.03, 0.14, milk ? '#d8b88e' : '#8a5a32', 0, 0.006, 0, 14); for (let i = 0; i < 4; i++) k.box(0.02, 0.02, 0.02, '#dff3ff', Math.cos(i * 1.6) * 0.016, 0.12 + i * 0.008, Math.sin(i * 1.6) * 0.016, i); }), FOODM());
  CM(g, 'pp-icedlid', (a, k) => { k.sph(0.042, '#fbfaf5', 0, 0.163, 0, 1, 0.35, 1); k.rod([0.01, 0.12, 0], [0.02, 0.27, 0.005], 0.004, '#2a9d8f'); }, 0.4).userData.part = true;
  return serve(g, ctx, { liquid });
}, { holdable: true });
food('food-croissant', 'Salgado/doce da cafeteria', '🥐', 3, false, (p, ctx) => {
  const g = grp(); const n = nameOf(ctx);
  M(g, cupGeo('pp-dessplate', [[0, 0], [0.08, 0.003], [0.095, 0.014], [0, 0.008]]), std('#f8f7f2', 0.15));
  const kind = /p[aã]o de queijo/i.test(n) ? 'pq' : /cookie/i.test(n) ? 'ck' : 'cr';
  // V7 (36): o croissant era um builder quebrado (um dos 4 pedaços ficava vazio e o merge da geometria falhava —
  // o prop caía no cubo magenta de fallback). Agora é um meio-crescente de 5 gomos, low poly, em 1 malha.
  const cr = (a, k) => {
    // arco de 7 gomos (centro mais grosso, pontas finas e levantadas) — lê-se como meia-lua
    for (let s = 0; s < 7; s++) {
      const t = -1 + s / 3, th = t * 1.25;
      const x = Math.sin(th) * 0.06, z = (0.03 - Math.cos(th) * 0.03) * 1.3;
      const y = 0.016 + (1 - Math.abs(t)) * 0.012;
      const r = 0.02 + (1 - Math.abs(t)) * 0.008;
      k.sph(r, s % 2 ? '#d9902a' : '#c97f1f', x, y, z, 1.15, 0.8, 1.0, 8, 6);
    }
    k.sph(0.012, '#f0b25a', 0, 0.03, 0.0, 2.6, 0.7, 0.9, 6, 5);
  };
  const parts = [0, 1, 2, 3].map(i => M(g, colored(`pp-dess${kind}${i}`, (a, k) => {
    if (kind === 'pq') k.sph(0.022, '#e8b64a', -0.03 + (i % 2) * 0.05, 0.03, -0.02 + Math.floor(i / 2) * 0.04, 1, 0.85, 1);
    else if (kind === 'ck') { k.cyl(0.03, 0.03, 0.01, '#c48a4a', -0.02 + (i % 2) * 0.04, 0.012 + Math.floor(i / 2) * 0.012, 0, 12); k.sph(0.006, '#3a1d0e', -0.02 + (i % 2) * 0.04, 0.024 + Math.floor(i / 2) * 0.012, 0.01); }
    else if (i === 0) cr(a, k);
    else k.sph(0.014, '#d9902a', -0.02 + i * 0.012, 0.03, 0.04, 1, 0.7, 1, 6, 4);
  }), FOODM()));
  return serve(g, ctx, { parts });
}, { holdable: true });
food('food-cocktail', 'Drinque', '🍹', 3, true, (p, ctx) => {
  const g = grp(); const n = nameOf(ctx);
  const col = /gin|neon/i.test(n) ? '#7fe8ff' : /caipir|lim/i.test(n) ? '#d6f5a0' : /j[aä]g|dose|shot/i.test(n) ? '#3a1d0e' : /energ|synth|red boi/i.test(n) ? '#e8ff6a' : '#ff6fa8';
  glassCup(g, 'pp-cocktailglass', [[0, 0], [0.035, 0.002], [0.035, 0.008], [0.006, 0.012], [0.005, 0.07], [0.05, 0.13], [0.047, 0.13], [0, 0.075]]);
  const liquid = M(g, colored('pp-cockliq' + col, (a, k) => k.cone(0.045, 0.05, col, 0, 0.075, 0, 14, PI)), mat('pp-cockliqm', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, emissive: new THREE.Color('#202020'), transparent: true, opacity: 0.85, depthWrite: false })));
  CM(g, 'pp-cocktop', (a, k) => { k.cyl(0.012, 0.012, 0.004, '#f6e27a', 0.03, 0.125, 0, 10, PI / 2); k.rod([0, 0.1, 0], [0.03, 0.2, 0.01], 0.003, '#c9a227'); k.cone(0.04, 0.025, '#ff4f8b', 0.03, 0.2, 0.01, 8); }, 0.5).userData.part = true;
  return serve(g, ctx, { liquid });
}, { holdable: true });
export const FOOD_IDS = Object.keys(FOODS);
export { FOODS };

/** Registra tudo como primitiva "pack:<id>" (chamado no install do mod — depois do pacote de assets do núcleo). */
export function registerPlaces(extraDefs = {}) {
  for (const [id, d] of [...Object.entries(DEFS), ...Object.entries(extraDefs)]) {
    const build = d.build;
    registerPrimitive('pack:' + id, { ...d, build(params, ctx) { const res = build({ ...(d.defaults || {}), ...(params || {}) }, ctx || {}); const obj = res?.isObject3D ? res : res?.object; if (obj) obj.traverse(o => { if (o.isMesh) o.userData.packId = id; }); return res; } });
  }
  for (const [id, f] of Object.entries(FOODS)) {
    registerPrimitive('pack:' + id, {
      label: f.label, category: 'Comida', icon: f.icon, collider: 'none', holdable: f.holdable !== false,
      consumable: { kind: f.drink ? 'drink' : 'food', bites: f.portions || 3, heal: f.drink ? 0 : 1 },
      build(params, ctx) { const res = f.build(params || {}, ctx || {}); const obj = res?.isObject3D ? res : res?.object; if (obj) obj.traverse(o => { if (o.isMesh) o.userData.packId = id; }); return res; },
    });
  }
}
