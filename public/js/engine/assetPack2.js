// Pacote de assets 2 (construções, lojas e estabelecimentos): energia (interruptor, quadro de disjuntores,
// luminária de teto), móveis com portas/gavetas animadas (guarda-roupas, geladeiras, armários, gavetas…),
// hospital, escola, biblioteca, açougue, mercado, shopping, lojas, cabeleireiro, restaurantes de várias
// culturas e objetos de terror. Registrados como "pack:<id>" (mesmo espaço do pacote 1; os móveis que abrem
// substituem as versões estáticas do pacote 1). Comidas: build/foodAssets.js.
// Barato: peças com cor por vértice fundidas (1 draw call), materiais compartilhados, sem luzes dentro
// dos objetos (o brilho é emissivo; a luz de verdade é entidade 'light' no orçamento da cena).
import * as THREE from 'three';
import { registerPrimitive } from './primitives.js';
import { surfaceMaterial } from './proceduralTextures.js';
import { PI, geo, mat, std, glow, vcol, glass, box, cyl, sph, plane, M, grp, colored, CM, ctex, rng, openAnimator, part, liveEntity, basinSegments } from '../build/kit3d.js';
import { FOOD_DEFS } from '../build/foodAssets.js';
import { signFont } from './signFonts.js';
import { GM } from '../build/glowKit.js'; // V8 (6.2/7): emissivo HDR (fonte do shopping)
import * as K from '../build/plantKit.js'; // V9 (4.1, P5a): cacto e bonsai de verdade
import { addPlants } from '../build/stallGoods3d.js'; // V9 (4.1): planta com cor por vértice dentro da malha da peça

const DEFS = {};
const def = (id, d) => { DEFS[id] = d; };
/** Madeira com textura procedural tingida pela cor do vértice. */
const woodV = () => mat('woodv', () => { const m = surfaceMaterial('wood', { repeat: [1, 1] }); m.vertexColors = true; return m; });
const WM = (parent, key, fill) => M(parent, colored(key, fill), woodV());
const PROD = ['#e63946', '#f1c453', '#2a9d8f', '#264653', '#e76f51', '#f4a261', '#8ecae6', '#219ebc', '#ffb703', '#fb8500', '#6a4c93', '#90be6d', '#ffffff', '#d62828', '#3a86ff', '#ff006e'];
const BOOKS = ['#7a1f24', '#2f5d8c', '#3d6b35', '#a67c2d', '#5a3a7a', '#2b2b2b', '#b8322a', '#c9b48a', '#1d3557', '#6b4423'];
const CLOTH = ['#1d3557', '#e63946', '#f1faee', '#2a9d8f', '#3a3f4b', '#e9c46a', '#6d597a', '#b56576', '#264653', '#8d99ae'];

// ------------------------------------------------------------------ móvel com portas/gavetas
/**
 * spec: { w,h,d, y0 (altura dos pés), t (espessura), body, inner, rough, wood (textura de madeira),
 *   doors: [{ x0,x1, y0,y1, hinge:'L'|'R', color, glass, handle }], drawers: [{ x0,x1, y0,y1, color, amount, fill(k,w,h,d) }],
 *   lid: { color, h } (tampa que abre para cima), shelves: [y], fill(add,k) conteúdo, top:{color, over}, plinth }
 */
function cabinet(key, spec, ctx) {
  const root = grp();
  const { w, h, d, y0 = 0.06, t = 0.025 } = spec;
  const body = spec.body, inner = spec.inner || body;
  const fill = (add, k) => {
    if (!spec.lid) k.box(w, t, d, body, 0, y0 + h - t, 0);
    k.box(w, t, d, body, 0, y0, 0);
    k.box(t, h, d, body, -w / 2 + t / 2, y0, 0);
    k.box(t, h, d, body, w / 2 - t / 2, y0, 0);
    k.box(w - 2 * t, h - (spec.lid ? t : 2 * t), t, inner, 0, y0 + t, -d / 2 + t / 2);
    for (const y of spec.shelves || []) k.box(w - 2 * t, 0.018, d - t - 0.04, inner, 0, y0 + y, -0.02);
    if (y0 > 0.01) { if (spec.legs) for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.04, y0, 0.04, spec.legs, sx * (w / 2 - 0.04), 0, sz * (d / 2 - 0.04)); else k.box(w - 0.04, y0, d - 0.06, spec.plinth || '#2a2622', 0, 0, -0.01); }
    if (spec.top) k.box(w + (spec.top.over ?? 0.02), spec.top.h ?? 0.035, d + (spec.top.over ?? 0.02), spec.top.color, 0, y0 + h, 0.005);
    spec.fill?.(add, k);
  };
  M(root, colored(key + ':body', fill), spec.wood ? woodV() : vcol(spec.rough ?? 0.55, spec.metal ?? 0));
  const doors = [], drawers = [];
  (spec.doors || []).forEach((dr, i) => {
    const piv = part(grp());
    const hx = dr.hinge === 'L' ? dr.x0 : dr.x1, dw = dr.x1 - dr.x0, sgn = dr.hinge === 'L' ? 1 : -1;
    piv.position.set(hx, 0, d / 2);
    const hy0 = y0 + dr.y0, hh = dr.y1 - dr.y0;
    if (dr.glass) {
      M(piv, colored(`${key}:df${i}`, (add, k) => { const f = 0.04; k.box(dw, f, 0.025, dr.color, sgn * dw / 2, hy0, 0.012); k.box(dw, f, 0.025, dr.color, sgn * dw / 2, hy0 + hh - f, 0.012); k.box(f, hh, 0.025, dr.color, sgn * f / 2, hy0, 0.012); k.box(f, hh, 0.025, dr.color, sgn * (dw - f / 2), hy0, 0.012); k.box(0.02, 0.35, 0.03, dr.handle || '#c9ced6', sgn * (dw - 0.07), hy0 + hh / 2 - 0.17, 0.04); }), vcol(0.35, 0.6));
      M(piv, plane(dw - 0.08, hh - 0.08), glass('#d8eef6', 0.2), sgn * dw / 2, hy0 + hh / 2, 0.012);
    } else {
      M(piv, colored(`${key}:d${i}`, (add, k) => {
        k.box(dw - 0.006, hh, 0.022, dr.color, sgn * dw / 2, hy0, 0.011);
        if (dr.panel) k.box(dw - 0.12, hh - 0.16, 0.012, dr.panel, sgn * dw / 2, hy0 + 0.08, 0.026);
        if (dr.mirror) k.box(dw - 0.1, hh - 0.2, 0.006, '#cfd6dc', sgn * dw / 2, hy0 + 0.1, 0.026);
        if (dr.vents) for (let v = 0; v < 4; v++) k.box(dw * 0.6, 0.012, 0.006, '#20262c', sgn * dw / 2, hy0 + hh - 0.25 - v * 0.04, 0.025);
        if (dr.handle) dr.knob ? k.sph(0.022, dr.handle, sgn * (dw - 0.06), hy0 + hh * (dr.hy ?? 0.5), 0.04) : k.box(0.018, Math.min(0.32, hh * 0.3), 0.025, dr.handle, sgn * (dw - 0.05), hy0 + hh * (dr.hy ?? 0.5) - Math.min(0.16, hh * 0.15), 0.04);
      }), spec.wood && !dr.color.startsWith?.('#e') ? woodV() : vcol(spec.rough ?? 0.5, spec.metal ?? 0));
    }
    root.add(piv);
    doors.push({ piv, sgn, max: dr.max ?? 1.75 });
  });
  (spec.drawers || []).forEach((dr, i) => {
    const g = part(grp());
    const dw = dr.x1 - dr.x0, dh = dr.y1 - dr.y0, dd = dr.depth ?? d - 0.06, cx = (dr.x0 + dr.x1) / 2;
    g.position.set(cx, y0 + dr.y0, 0);
    M(g, colored(`${key}:dw${i}`, (add, k) => {
      k.box(dw - 0.008, dh - 0.008, 0.022, dr.color, 0, 0.004, d / 2 - 0.011);
      if (dr.handle) k.box(dw * 0.35, 0.018, 0.025, dr.handle, 0, dh / 2 - 0.009, d / 2 + 0.01);
      const ib = dr.inner || inner, bw = dw - 0.06;
      k.box(bw, 0.012, dd, ib, 0, 0.02, d / 2 - dd / 2 - 0.02);
      k.box(0.012, dh * 0.7, dd, ib, -bw / 2, 0.02, d / 2 - dd / 2 - 0.02); k.box(0.012, dh * 0.7, dd, ib, bw / 2, 0.02, d / 2 - dd / 2 - 0.02);
      k.box(bw, dh * 0.7, 0.012, ib, 0, 0.02, d / 2 - dd - 0.02);
      dr.fill?.(k, bw, dh, dd, d / 2 - dd / 2 - 0.02);
    }), spec.wood ? woodV() : vcol(spec.rough ?? 0.5, spec.metal ?? 0));
    root.add(g);
    drawers.push({ g, dd: dd * (dr.amount ?? 0.7) });
  });
  let lid = null;
  if (spec.lid) {
    lid = part(grp());
    lid.position.set(spec.lid.axis === 'x' ? -w / 2 : 0, y0 + h, spec.lid.axis === 'x' ? 0 : -d / 2);
    M(lid, colored(key + ':lid', (add, k) => {
      const lh = spec.lid.h ?? 0.04;
      if (spec.lid.axis === 'x') { k.box(w + 0.02, lh, d + 0.02, spec.lid.color, w / 2, 0, 0); if (spec.lid.cross) { k.box(0.06, 0.012, d * 0.5, spec.lid.cross, w / 2, lh, -d * 0.1); k.box(w * 0.5, 0.012, 0.06, spec.lid.cross, w / 2, lh, -d * 0.2); } }
      else { k.box(w + 0.02, lh, d + 0.02, spec.lid.color, 0, 0, d / 2); if (spec.lid.handle) k.box(0.3, 0.03, 0.03, spec.lid.handle, 0, -0.01, d + 0.02); }
    }), spec.wood ? woodV() : vcol(spec.rough ?? 0.5, 0));
    root.add(lid);
  }
  root.userData.animated = true;
  const tick = openAnimator(ctx, k => {
    for (const dr of doors) dr.piv.rotation.y = -dr.sgn * dr.max * k;
    for (const dr of drawers) dr.g.position.z = dr.dd * k;
    if (lid) { if (spec.lid.axis === 'x') lid.rotation.z = k * 1.9; else lid.rotation.x = -k * 1.45; }
  });
  return { object: root, tick };
}

// roupas penduradas (cabide + peças)
function hangClothes(k, x0, x1, y, z, seed) {
  const r = rng(seed);
  k.rod([x0, y, z], [x1, y, z], 0.012, '#c9ced6');
  for (let x = x0 + 0.08; x < x1 - 0.06; x += 0.11 + r() * 0.05) {
    const c = CLOTH[Math.floor(r() * CLOTH.length)], len = 0.6 + r() * 0.45;
    k.box(0.04, len, 0.4, c, x, y - len - 0.02, z, 0, 0, (r() - 0.5) * 0.08);
    k.box(0.01, 0.05, 0.3, '#8a8f96', x, y - 0.06, z);
  }
}

// ======================== ENERGIA
def('light-switch', {
  label: 'Interruptor', category: 'Energia', icon: '🔌', collider: 'none',
  interact: { type: 'switch', state: 'on', circuit: null, sound: 'lever' },
  build: (p, ctx) => {
    const g = grp();
    M(g, box(0.085, 0.12, 0.012), std('#f2f0ea', 0.4), 0, 0, 0.006);
    const rock = part(grp()); rock.position.set(0, 0, 0.014); g.add(rock);
    M(rock, box(0.034, 0.055, 0.012), std('#e9e6dd', 0.35), 0, 0, 0.004);
    g.userData.animated = true;
    return { object: g, tick: openAnimator(ctx, k => { rock.rotation.x = (k * 2 - 1) * -0.28; }, 14) };
  },
});
def('breaker-panel', {
  label: 'Quadro de disjuntores', category: 'Energia', icon: '⚡', collider: 'none',
  interact: { type: 'breaker', state: 'on', circuits: {}, sound: 'lever', fuses: 2 },
  build: (p, ctx) => {
    const g = grp();
    CM(g, 'breaker2', (add, k) => {
      k.box(0.46, 0.62, 0.11, '#8d939b', 0, 0, 0.055);
      k.box(0.42, 0.58, 0.012, '#a3a9b1', 0, 0.02, 0.112);
      k.box(0.3, 0.06, 0.004, '#f2d13b', 0, 0.5, 0.12); // etiqueta "perigo"
      for (let r = 0; r < 2; r++) for (let c = 0; c < 6; c++) k.box(0.035, 0.07, 0.02, '#2a2c30', -0.13 + c * 0.05, 0.3 + r * 0.1, 0.125);
      k.box(0.06, 0.12, 0.05, '#1c1d20', 0.19, 0.25, 0.14);
      // soquetes dos 2 cilindros (embaixo)
      for (const x of [-0.12, 0.02]) { k.box(0.1, 0.03, 0.06, '#2a2c30', x, 0.05, 0.14); k.box(0.1, 0.03, 0.06, '#2a2c30', x, 0.25, 0.14); }
    }, 0.45, 0.6);
    const lever = part(grp()); lever.position.set(0.19, 0.31, 0.17); g.add(lever);
    M(lever, box(0.025, 0.11, 0.025), std('#c0392b', 0.5), 0, 0.05, 0);
    const on = M(g, sph(0.016, 8, 6), glow('#3dff7a', 3), -0.16, 0.56, 0.125);
    const off = M(g, sph(0.016, 8, 6), glow('#ff3b30', 3), -0.11, 0.56, 0.125);
    on.userData.part = off.userData.part = true;
    // cilindros de energia (aparecem quando estão no inventário do quadro)
    const fz = [-0.12, 0.02].map(x => {
      const c = part(grp()); c.position.set(x, 0.065, 0.14); g.add(c);
      M(c, cyl(0.032, 0.032, 0.17, 12), glass('#d8f6ff', 0.35), 0, 0.085, 0);
      M(c, cyl(0.016, 0.016, 0.15, 8), glow('#9dff6a', 2.4), 0, 0.085, 0);
      M(c, cyl(0.036, 0.036, 0.02, 12), std('#c9ced6', 0.3, 0.9), 0, 0.01, 0);
      M(c, cyl(0.036, 0.036, 0.02, 12), std('#c9ced6', 0.3, 0.9), 0, 0.165, 0);
      return c;
    });
    g.userData.animated = true;
    const anim = openAnimator(ctx, k => { lever.rotation.x = (k * 2 - 1) * -0.6; on.visible = k > 0.5; off.visible = k <= 0.5; }, 10);
    let invRef = null;
    return {
      object: g,
      tick: dt => {
        anim(dt);
        const e = liveEntity(ctx);
        const inv = e?.inventory?.items;
        if (inv === invRef && invRef !== null) return;
        invRef = inv || [];
        const n = (inv || []).reduce((s, it) => s + (it?.kind === 'fuse' ? (Number(it.qty) || 1) : 0), 0);
        fz.forEach((c, i) => { c.visible = i < n; });
      },
    };
  },
});
def('fuse-cylinder', {
  label: 'Cilindro de energia (fusível)', category: 'Energia', icon: '🔋', collider: 'none', holdable: true,
  interact: { type: 'pickup', state: 'idle', item: 'fuse' },
  build: () => {
    const g = grp();
    const c = part(grp()); c.position.y = 0.11; c.rotation.z = PI / 2; g.add(c);
    M(c, cyl(0.04, 0.04, 0.2, 14), glass('#d8f6ff', 0.35));
    M(c, cyl(0.02, 0.02, 0.18, 8), glow('#9dff6a', 3));
    for (const y of [-0.105, 0.105]) M(c, cyl(0.045, 0.045, 0.025, 14), std('#c9ced6', 0.3, 0.9), 0, y, 0);
    g.userData.animated = true;
    let t = 0;
    return { object: g, tick: dt => { t += dt; c.position.y = 0.11 + Math.sin(t * 2.2) * 0.012; c.rotation.y += dt * 0.6; } };
  },
});
def('generator', {
  label: 'Gerador a diesel', category: 'Energia', icon: '⛽', collider: 'box', surface: 'metal',
  interact: { type: 'generator', state: 'idle' },
  build: (p, ctx) => {
    const g = grp();
    const body = part(grp()); g.add(body);
    CM(body, 'generator', (add, k) => {
      k.box(1.5, 0.08, 0.9, '#2b2d31', 0, 0, 0); // base
      k.box(1.3, 0.62, 0.78, '#c8a21c', 0, 0.08, 0); // carcaça
      k.box(1.32, 0.05, 0.8, '#2b2d31', 0, 0.7, 0);
      for (let i = 0; i < 7; i++) k.box(0.02, 0.4, 0.6, '#1d1f22', 0.42 + i * 0.035, 0.17, 0); // grade do radiador
      k.box(0.3, 0.22, 0.04, '#1d1f22', -0.35, 0.36, 0.4); // painel
      k.cyl(0.05, 0.05, 0.5, '#3a3d42', -0.5, 0.7, -0.25, 10); // escapamento
      k.cyl(0.07, 0.06, 0.08, '#3a3d42', -0.5, 1.18, -0.25, 10);
      k.box(0.36, 0.2, 0.3, '#a6290f', -0.05, 0.75, 0.0); // tanque
      k.cyl(0.04, 0.04, 0.05, '#2b2d31', 0.05, 0.95, 0.06, 10);
      for (const x of [-0.6, 0.6]) for (const z of [-0.38, 0.38]) k.box(0.08, 0.06, 0.08, '#1d1f22', x, -0.04, z);
    }, 0.55, 0.4);
    M(body, box(0.05, 0.03, 0.01), glow('#3dff7a', 2.5), -0.42, 0.42, 0.425);
    M(body, box(0.05, 0.03, 0.01), glow('#ffb800', 2.2), -0.3, 0.42, 0.425);
    g.userData.animated = true;
    let t = 0;
    return {
      object: g,
      tick: dt => {
        const e = liveEntity(ctx);
        const run = e?.powered === true;
        t += dt;
        if (run) { body.position.set(Math.sin(t * 61) * 0.004, Math.abs(Math.sin(t * 47)) * 0.004, Math.cos(t * 53) * 0.003); }
        else if (body.position.lengthSq() > 0) body.position.set(0, 0, 0);
      },
    };
  },
});
def('ceiling-panel', {
  label: 'Luminária de teto (painel)', category: 'Energia', icon: '💡', collider: 'none',
  // só faces viradas para baixo: vista de cima (mesa tática) não enxerga a luminária
  build: () => { const g = grp(); M(g, plane(1.2, 0.6), std('#d8d8d6', 0.5), 0, 2.965, 0, PI / 2); M(g, plane(1.12, 0.52), glow('#f4f8ff', 2.2, '#dfe6ee'), 0, 2.955, 0, PI / 2); return g; },
});

// ======================== MÓVEIS QUE ABREM
def('wardrobe-modern', {
  label: 'Guarda-roupa', category: 'Moderno', icon: '🚪', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'wardrobe', hideSpot: true, clothes: true },
  build: (p, ctx) => cabinet('wardrobe-modern', {
    w: 1.4, h: 2.05, d: 0.6, body: '#ece7de', inner: '#cfc6b6', rough: 0.45, shelves: [1.82],
    doors: [{ x0: -0.7, x1: 0, y0: 0, y1: 2.05, hinge: 'L', color: '#efeae1', handle: '#c9ced6', hy: 0.48 }, { x0: 0, x1: 0.7, y0: 0, y1: 2.05, hinge: 'R', color: '#efeae1', handle: '#c9ced6', hy: 0.48 }],
    fill: (add, k) => { hangClothes(k, -0.66, 0.66, 1.72, 0.0, 11); for (let i = 0; i < 3; i++) k.box(0.12, 0.08, 0.26, ['#2b2b2b', '#8b5a2b', '#f1faee'][i], -0.4 + i * 0.3, 0.09, 0.05); k.box(1.2, 0.12, 0.4, '#b9a88a', 0, 1.86, -0.05); },
  }, ctx),
});
def('wardrobe-old', {
  label: 'Armário antigo', category: 'Medieval', icon: '🚪', collider: 'box', surface: 'wood', interact: { type: 'storage', state: 'closed', items: [], furniture: 'wardrobe', hideSpot: true, clothes: true },
  build: (p, ctx) => cabinet('wardrobe-old', {
    w: 1.3, h: 1.95, d: 0.6, y0: 0.1, body: '#7d5a3c', inner: '#4a3220', wood: true, plinth: '#5a3d26', top: { color: '#6b4a2e', over: 0.1, h: 0.1 }, shelves: [1.7],
    doors: [{ x0: -0.65, x1: 0, y0: 0.02, y1: 1.93, hinge: 'L', color: '#8a6440', panel: '#9a7450', handle: '#d8a93c', knob: true }, { x0: 0, x1: 0.65, y0: 0.02, y1: 1.93, hinge: 'R', color: '#8a6440', panel: '#9a7450', handle: '#d8a93c', knob: true }],
    fill: (add, k) => { hangClothes(k, -0.6, 0.6, 1.6, 0, 23); k.box(0.5, 0.25, 0.35, '#6a4a2a', 0.25, 0.13, 0); },
  }, ctx),
});
def('closet', {
  label: 'Roupeiro (3 portas)', category: 'Moderno', icon: '🚪', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'wardrobe', hideSpot: true, clothes: true },
  build: (p, ctx) => cabinet('closet', {
    w: 1.8, h: 2.15, d: 0.65, body: '#5a4636', inner: '#3e3026', wood: true, shelves: [1.9, 0.5],
    doors: [{ x0: -0.9, x1: -0.3, y0: 0, y1: 2.15, hinge: 'L', color: '#6b5240', handle: '#1d1d1d' }, { x0: -0.3, x1: 0.3, y0: 0, y1: 2.15, hinge: 'L', color: '#6b5240', mirror: true, handle: '#1d1d1d' }, { x0: 0.3, x1: 0.9, y0: 0, y1: 2.15, hinge: 'R', color: '#6b5240', handle: '#1d1d1d' }],
    fill: (add, k) => { hangClothes(k, -0.85, 0.85, 1.8, 0, 31); for (let i = 0; i < 4; i++) k.box(0.3, 0.12, 0.35, CLOTH[i + 3], -0.6 + i * 0.4, 0.55, 0); },
  }, ctx),
});
def('locker', {
  label: 'Armário vestiário', category: 'Moderno', icon: '🔒', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'locker', hideSpot: true },
  build: (p, ctx) => cabinet('locker', {
    w: 1.2, h: 1.85, d: 0.5, y0: 0.04, body: '#4a6a8a', inner: '#2c3a48', rough: 0.45, metal: 0.55, shelves: [1.55],
    doors: [0, 1, 2].map(i => ({ x0: -0.6 + i * 0.4, x1: -0.2 + i * 0.4, y0: 0.01, y1: 1.83, hinge: 'L', color: '#5578a0', vents: true, handle: '#c9ced6', hy: 0.55 })),
    fill: (add, k) => { for (let i = 0; i < 3; i++) { k.box(0.006, 0.35, 0.36, '#0e1013', -0.4 + i * 0.4 + 0.19, 0.02, 0); k.box(0.22, 0.5, 0.06, CLOTH[i * 2], -0.4 + i * 0.4, 0.9, -0.12); k.box(0.24, 0.22, 0.2, ['#2b2b2b', '#7a1f24', '#3a5a40'][i], -0.4 + i * 0.4, 0.05, 0); } },
  }, ctx),
});
def('fridge', {
  label: 'Geladeira', category: 'Moderno', icon: '🧊', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'fridge' },
  build: (p, ctx) => {
    const r = cabinet('fridge', {
      w: 0.75, h: 1.8, d: 0.7, y0: 0.02, body: '#e9ecee', inner: '#f7f9fa', rough: 0.3, metal: 0.15, shelves: [0.45, 0.85, 1.25],
      doors: [{ x0: -0.375, x1: 0.375, y0: 0.0, y1: 1.22, hinge: 'R', color: '#eceff1', handle: '#a9b0b8', hy: 0.8 }, { x0: -0.375, x1: 0.375, y0: 1.24, y1: 1.8, hinge: 'R', color: '#eceff1', handle: '#a9b0b8', hy: 0.3 }],
      fill: (add, k) => {
        const rr = rng(5);
        for (const y of [0.47, 0.87]) for (let i = 0; i < 4; i++) { const c = PROD[Math.floor(rr() * PROD.length)]; rr() < 0.5 ? k.cyl(0.035, 0.035, 0.24, c, -0.25 + i * 0.16, y + 0.02, -0.05, 10) : k.box(0.12, 0.14, 0.12, c, -0.25 + i * 0.16, y + 0.02, -0.05); }
        k.sph(0.07, '#d62828', -0.1, 0.13, 0.0, 1, 0.8, 1); k.sph(0.06, '#90be6d', 0.12, 0.12, 0.05); k.sph(0.065, '#f4a261', 0.0, 0.12, -0.12);
        k.box(0.3, 0.1, 0.3, '#ffffff', 0, 1.27, -0.05); k.cyl(0.11, 0.11, 0.08, '#c9853b', 0.1, 1.3, 0.05, 16);
      },
    }, ctx);
    M(r.object, plane(0.6, 0.12), glow('#eef6ff', 1.2, '#ffffff'), 0, 1.52, -0.3); // luz interna (cai com o circuito)
    return r;
  },
});
def('display-fridge', {
  label: 'Expositor refrigerado', category: 'Mercado', icon: '🥤', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'fridge' },
  build: (p, ctx) => {
    const r = cabinet('display-fridge', {
      w: 1.4, h: 2.0, d: 0.75, y0: 0.08, body: '#2b2f36', inner: '#e8eef2', rough: 0.4, metal: 0.4, shelves: [0.45, 0.85, 1.25, 1.62],
      top: { color: '#d62828', h: 0.22, over: 0 },
      doors: [{ x0: -0.7, x1: 0, y0: 0, y1: 2.0, hinge: 'L', color: '#3a3f47', glass: true }, { x0: 0, x1: 0.7, y0: 0, y1: 2.0, hinge: 'R', color: '#3a3f47', glass: true }],
      fill: (add, k) => {
        const rr = rng(77);
        for (const y of [0.06, 0.47, 0.87, 1.27, 1.64]) for (let i = 0; i < 10; i++) { const c = PROD[Math.floor(rr() * PROD.length)]; const can = rr() < 0.5; can ? k.cyl(0.033, 0.033, 0.12, c, -0.58 + i * 0.13, y + 0.02, 0.05, 10) : k.cyl(0.032, 0.032, 0.26, c, -0.58 + i * 0.13, y + 0.02, 0.05, 10); }
      },
    }, ctx);
    M(r.object, plane(1.3, 0.05), glow('#f2fbff', 2, '#ffffff'), 0, 2.03, 0.1, PI / 2);
    return r;
  },
});
def('freezer-chest', {
  label: 'Freezer horizontal', category: 'Mercado', icon: '🧊', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'freezer' },
  build: (p, ctx) => cabinet('freezer-chest', {
    w: 1.6, h: 0.8, d: 0.8, y0: 0.05, body: '#f1f3f4', inner: '#dce8f0', rough: 0.35, lid: { color: '#e9ecef', handle: '#9aa0a8', h: 0.06 },
    fill: (add, k) => { const rr = rng(9); for (let i = 0; i < 18; i++) k.box(0.18, 0.08, 0.12, PROD[Math.floor(rr() * PROD.length)], -0.65 + (i % 6) * 0.26, 0.55 + Math.floor(i / 6) * 0.08, -0.25 + (i % 3) * 0.2); k.box(1.5, 0.05, 0.05, '#4a90d9', 0, 0.4, 0.4); },
  }, ctx),
});
def('nightstand', {
  label: 'Criado-mudo', category: 'Moderno', icon: '🗄️', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'drawer' },
  build: (p, ctx) => cabinet('nightstand', {
    w: 0.5, h: 0.52, d: 0.45, y0: 0.06, body: '#8a6a4a', inner: '#5a4030', wood: true, legs: '#3a2a1a', shelves: [0.2], top: { color: '#9a7a5a', over: 0.02 },
    drawers: [{ x0: -0.24, x1: 0.24, y0: 0.3, y1: 0.5, color: '#9a7a5a', handle: '#c9a227', fill: (k, w, h, d, cz) => { k.box(0.12, 0.03, 0.18, '#7a1f24', -0.08, 0.04, cz); k.box(0.06, 0.02, 0.1, '#e9c46a', 0.1, 0.04, cz); } }],
    fill: (add, k) => { k.box(0.16, 0.12, 0.22, BOOKS[1], -0.1, 0.27, 0); },
  }, ctx),
});
def('dresser', {
  label: 'Cômoda', category: 'Moderno', icon: '🗄️', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'drawer', clothes: true },
  build: (p, ctx) => cabinet('dresser', {
    w: 1.0, h: 0.86, d: 0.5, y0: 0.06, body: '#d9cdb8', inner: '#b9a888', legs: '#3a2a1a', rough: 0.45, top: { color: '#c9b9a0', over: 0.03 },
    drawers: [0, 1, 2].map(i => ({ x0: -0.48, x1: 0.48, y0: 0.04 + i * 0.27, y1: 0.29 + i * 0.27, color: '#e4d9c6', handle: '#8a8f96', amount: i === 2 ? 0.75 : i === 1 ? 0.35 : 0, fill: (k, w, h, d, cz) => { for (let c = 0; c < 4; c++) k.box(0.2, 0.06, 0.3, CLOTH[(c + i * 3) % CLOTH.length], -0.33 + c * 0.22, 0.03, cz); } })),
    fill: (add, k) => { k.cyl(0.06, 0.08, 0.04, '#c9ced6', 0.35, 0.92, 0, 12); k.box(0.2, 0.25, 0.02, '#2b2b2b', -0.3, 0.92, -0.18); },
  }, ctx),
});
def('chest-drawers-old', {
  label: 'Cômoda antiga', category: 'Medieval', icon: '🗄️', collider: 'box', surface: 'wood', interact: { type: 'storage', state: 'closed', items: [], furniture: 'drawer', clothes: true },
  build: (p, ctx) => cabinet('chest-drawers-old', {
    w: 1.1, h: 0.9, d: 0.5, y0: 0.08, body: '#6b4a2e', inner: '#4a3220', wood: true, plinth: '#4a3220', top: { color: '#5a3d26', over: 0.06, h: 0.05 },
    drawers: [0, 1, 2].map(i => ({ x0: -0.52, x1: 0.52, y0: 0.04 + i * 0.28, y1: 0.3 + i * 0.28, color: '#7d5a3c', handle: '#d8a93c', amount: i === 2 ? 0.8 : i === 1 ? 0.3 : 0, fill: (k, w, h, d, cz) => { for (let c = 0; c < 3; c++) k.box(0.28, 0.07, 0.3, ['#a68a5a', '#7a2a2a', '#e8e0cc'][c], -0.32 + c * 0.32, 0.03, cz); } })),
    fill: (add, k) => { k.cyl(0.05, 0.06, 0.04, '#d8a93c', 0.38, 0.98, 0, 12); k.cyl(0.012, 0.012, 0.12, '#f1e3b8', 0.38, 1.02, 0, 6); },
  }, ctx),
});
def('filing-cabinet', {
  label: 'Arquivo de aço', category: 'Moderno', icon: '🗃️', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'drawer' },
  build: (p, ctx) => cabinet('filing-cabinet', {
    w: 0.45, h: 1.3, d: 0.6, y0: 0.02, body: '#7b8088', inner: '#5b6068', rough: 0.45, metal: 0.6,
    drawers: [0, 1, 2, 3].map(i => ({ x0: -0.21, x1: 0.21, y0: 0.03 + i * 0.32, y1: 0.32 + i * 0.32, color: '#8a9098', handle: '#d0d4d9', amount: i === 3 ? 0.75 : 0, depth: 0.5, fill: (k, w, h, d, cz) => { for (let c = 0; c < 8; c++) k.box(0.32, 0.22, 0.008, c % 2 ? '#f3e7b3' : '#e9e2d0', 0, 0.03, cz - 0.2 + c * 0.05); } })),
  }, ctx),
});
def('kitchen-counter', {
  label: 'Balcão de cozinha', category: 'Moderno', icon: '🍽️', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'cabinet' },
  build: (p, ctx) => cabinet('kitchen-counter', {
    w: 1.2, h: 0.86, d: 0.62, y0: 0.08, body: '#f0ede6', inner: '#d9d4c8', rough: 0.4, plinth: '#2b2b2b', top: { color: '#3b3f45', over: 0.04, h: 0.04 }, shelves: [0.4],
    doors: [{ x0: -0.6, x1: 0, y0: 0.0, y1: 0.66, hinge: 'L', color: '#f4f1ea', handle: '#9aa0a8', hy: 0.85 }, { x0: 0, x1: 0.6, y0: 0.0, y1: 0.66, hinge: 'R', color: '#f4f1ea', handle: '#9aa0a8', hy: 0.85 }],
    drawers: [{ x0: -0.58, x1: 0.58, y0: 0.68, y1: 0.85, color: '#f4f1ea', handle: '#9aa0a8', amount: 0, fill: (k, w, h, d, cz) => { for (let c = 0; c < 5; c++) k.box(0.02, 0.01, 0.2, '#c9ced6', -0.2 + c * 0.1, 0.03, cz); } }],
    fill: (add, k) => { k.cyl(0.13, 0.12, 0.16, '#8a8f96', -0.25, 0.1, 0, 16); k.cyl(0.11, 0.1, 0.12, '#b8322a', 0.22, 0.1, 0, 16); k.box(0.3, 0.02, 0.2, '#c49a6a', 0.3, 0.95, 0); k.cyl(0.05, 0.05, 0.12, '#e9c46a', -0.35, 0.95, -0.1, 10); },
  }, ctx),
});
def('kitchen-cabinet', {
  label: 'Armário de cozinha (despensa)', category: 'Moderno', icon: '🥫', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'cabinet' },
  build: (p, ctx) => cabinet('kitchen-cabinet', {
    w: 0.8, h: 2.05, d: 0.58, y0: 0.06, body: '#f0ede6', inner: '#d9d4c8', rough: 0.4, plinth: '#2b2b2b', shelves: [0.45, 0.9, 1.35, 1.75],
    doors: [{ x0: -0.4, x1: 0, y0: 0, y1: 2.05, hinge: 'L', color: '#f4f1ea', handle: '#9aa0a8' }, { x0: 0, x1: 0.4, y0: 0, y1: 2.05, hinge: 'R', color: '#f4f1ea', handle: '#9aa0a8' }],
    fill: (add, k) => { const rr = rng(41); for (const y of [0.47, 0.92, 1.37, 1.77]) for (let i = 0; i < 4; i++) { const c = PROD[Math.floor(rr() * PROD.length)]; rr() < 0.5 ? k.cyl(0.04, 0.04, 0.12, c, -0.27 + i * 0.18, y + 0.02, 0, 10) : k.box(0.1, 0.22, 0.07, c, -0.27 + i * 0.18, y + 0.02, 0); } },
  }, ctx),
});
def('cupboard-old', {
  label: 'Guarda-louça', category: 'Medieval', icon: '🍽️', collider: 'box', surface: 'wood', interact: { type: 'storage', state: 'closed', items: [], furniture: 'cabinet' },
  build: (p, ctx) => {
    const r = cabinet('cupboard-old', {
      w: 1.2, h: 0.85, d: 0.5, y0: 0.08, body: '#6b4a2e', inner: '#4a3220', wood: true, plinth: '#4a3220', top: { color: '#5a3d26', over: 0.05, h: 0.05 }, shelves: [0.42],
      doors: [{ x0: -0.6, x1: 0, y0: 0.02, y1: 0.83, hinge: 'L', color: '#7d5a3c', panel: '#8a6440', handle: '#d8a93c', knob: true }, { x0: 0, x1: 0.6, y0: 0.02, y1: 0.83, hinge: 'R', color: '#7d5a3c', panel: '#8a6440', handle: '#d8a93c', knob: true }],
      fill: (add, k) => { k.cyl(0.12, 0.1, 0.18, '#8a8f96', -0.3, 0.12, 0, 12); k.cyl(0.1, 0.08, 0.2, '#b0603a', 0.25, 0.12, 0, 12); for (let i = 0; i < 4; i++) k.cyl(0.05, 0.05, 0.13, '#3a5a40', -0.4 + i * 0.25, 0.52, 0, 8); },
    }, ctx);
    // prateleiras de pratos em cima (fixas)
    WM(r.object, 'cupboard-old:hutch', (add, k) => {
      k.box(1.16, 0.9, 0.04, '#5a3d26', 0, 0.98, -0.18); k.box(0.04, 0.9, 0.3, '#6b4a2e', -0.58, 0.98, -0.05); k.box(0.04, 0.9, 0.3, '#6b4a2e', 0.58, 0.98, -0.05);
      for (const y of [1.3, 1.62, 1.86]) k.box(1.16, 0.03, 0.3, '#7d5a3c', 0, y, -0.05);
      for (const y of [1.33, 1.65]) for (let i = 0; i < 5; i++) add(new THREE.CylinderGeometry(0.11, 0.09, 0.015, 16), i % 2 ? '#e8e0cc' : '#d9c7a0', -0.44 + i * 0.22, y + 0.12, -0.12, PI / 2 - 0.25, 0, 0);
    });
    return r;
  },
});
def('medical-cabinet', {
  label: 'Armário de medicamentos', category: 'Hospital', icon: '💊', collider: 'box', interact: { type: 'storage', state: 'closed', items: [], furniture: 'cabinet' },
  build: (p, ctx) => cabinet('medical-cabinet', {
    w: 1.0, h: 1.9, d: 0.45, y0: 0.05, body: '#eef1f2', inner: '#dfe5e8', rough: 0.35, metal: 0.2, shelves: [0.45, 0.9, 1.25, 1.6],
    doors: [{ x0: -0.5, x1: 0, y0: 0.9, y1: 1.9, hinge: 'L', color: '#dfe5e8', glass: true }, { x0: 0, x1: 0.5, y0: 0.9, y1: 1.9, hinge: 'R', color: '#dfe5e8', glass: true }, { x0: -0.5, x1: 0, y0: 0, y1: 0.88, hinge: 'L', color: '#f4f6f7', handle: '#9aa0a8' }, { x0: 0, x1: 0.5, y0: 0, y1: 0.88, hinge: 'R', color: '#f4f6f7', handle: '#9aa0a8' }],
    fill: (add, k) => { const rr = rng(13); for (const y of [0.92, 1.27, 1.62]) for (let i = 0; i < 7; i++) { const c = ['#ffffff', '#f1c453', '#e63946', '#8ecae6', '#90be6d'][Math.floor(rr() * 5)]; k.cyl(0.03, 0.03, 0.08 + rr() * 0.08, c, -0.38 + i * 0.125, y + 0.02, 0, 8); } k.box(0.6, 0.12, 0.3, '#e63946', 0, 0.48, 0); },
  }, ctx),
});
// V8 (2.4a): recipientes OCOS — fundo rebaixado + 4 paredes com espessura (antes: caixa maciça / sem parede do pé).
// O conteúdo 3D (inventory.items) é montado dentro da região interna quando a tampa abre (inventory/contents.js).
/** Caixa oca: fundo + 4 paredes (t = espessura), forro de cor `inner` sobre o fundo. Topo aberto. */
function hollowBox(k, { w, d, h, t, floor, y0 = 0, wall, inner }) {
  k.box(w, floor, d, wall, 0, y0, 0);
  k.box(w, h - floor, t, wall, 0, y0 + floor, d / 2 - t / 2);
  k.box(w, h - floor, t, wall, 0, y0 + floor, -d / 2 + t / 2);
  k.box(t, h - floor, d - 2 * t, wall, -w / 2 + t / 2, y0 + floor, 0);
  k.box(t, h - floor, d - 2 * t, wall, w / 2 - t / 2, y0 + floor, 0);
  k.box(w - 2 * t, 0.008, d - 2 * t, inner, 0, y0 + floor, 0);
}
/**
 * Objeto que abre (tampa/portas) com conteúdo 3D: apply(k) move as peças (0..1); region = interior { x0,x1,z0,z1,y,h }.
 * O conteúdo só é carregado (módulo sob demanda) na 1ª vez que o recipiente abre.
 */
function openable(ctx, root, apply, region, opts = {}) {
  root.userData.animated = true;
  let kk = 0, rig = null, loading = false;
  const anim = openAnimator(ctx, k => { kk = k; apply(k); }, opts.speed || 5);
  const tick = dt => {
    anim(dt);
    if (!rig) {
      if (loading || !(kk > 0.02 || liveEntity(ctx)?.interact?.state === 'open')) return;
      loading = true;
      import('../inventory/contents.js').then(m => { rig = m.createContents(ctx, root, region, opts); }).catch(err => console.warn('[conteúdo] módulo', err));
      return;
    }
    rig.tick(dt, kk);
  };
  return { object: root, tick, dispose: () => { rig?.dispose(); rig = null; } };
}
def('coffin', {
  label: 'Caixão', category: 'Terror', icon: '⚰️', collider: 'box', surface: 'wood', interact: { type: 'storage', state: 'closed', items: [], furniture: 'coffin', hideSpot: true },
  build: (p, ctx) => {
    const g = grp(), W = 0.75, D = 1.95, H = 0.5, T = 0.05, FL = 0.12, Y0 = 0.04;
    M(g, colored('coffin8:body', (add, k) => {
      k.box(W - 0.04, Y0, D - 0.06, '#2a1a10', 0, 0, 0);
      hollowBox(k, { w: W, d: D, h: H, t: T, floor: FL, y0: Y0, wall: '#3a2416', inner: '#7a1020' });
      k.box(W - 2 * T, 0.05, 0.28, '#8c1c2c', 0, Y0 + FL + 0.008, D / 2 - T - 0.18); // travesseiro
      k.box(0.05, 0.03, D + 0.02, '#c9a227', -W / 2 - 0.004, Y0 + 0.12, 0); k.box(0.05, 0.03, D + 0.02, '#c9a227', W / 2 + 0.004, Y0 + 0.12, 0); // frisos
    }), woodV());
    const lid = part(grp()); lid.position.set(-W / 2, Y0 + H, 0); g.add(lid);
    M(lid, colored('coffin8:lid', (add, k) => { k.box(W + 0.02, 0.05, D + 0.02, '#45291a', W / 2, 0, 0); k.box(0.06, 0.012, D * 0.5, '#c9a227', W / 2, 0.05, -D * 0.1); k.box(W * 0.5, 0.012, 0.06, '#c9a227', W / 2, 0.05, -D * 0.2); }), woodV());
    const region = { x0: -W / 2 + T + 0.02, x1: W / 2 - T - 0.02, z0: -D / 2 + T + 0.02, z1: D / 2 - T - 0.02, y: Y0 + FL + 0.06, h: 0.3 };
    return openable(ctx, g, k => { lid.rotation.z = k * 1.9; }, region, { max: 8 });
  },
});
// baú de tesouro/madeira: caixa oca com tampa de cúpula articulada (o baú antigo 'chest' do PropView continua como estava)
def('chest', {
  label: 'Baú (oco, mostra o conteúdo)', category: 'Masmorra', icon: '🧰', collider: 'box', surface: 'wood', interact: { type: 'storage', state: 'closed', items: [], furniture: 'chest' },
  build: (p, ctx) => {
    const g = grp(), W = 1.0, D = 0.6, H = 0.5, T = 0.05, FL = 0.14;
    M(g, colored('chest8:body', (add, k) => {
      hollowBox(k, { w: W, d: D, h: H, t: T, floor: FL, wall: '#6e4724', inner: '#3a2412' });
      for (const x of [-0.32, 0.32]) for (const s of [-1, 1]) k.box(0.05, H * 0.92, 0.012, '#9a8048', x, 0.02, s * (D / 2 + 0.006));
      for (const s of [-1, 1]) { k.box(W + 0.02, 0.03, T + 0.012, '#9a8048', 0, H - 0.03, s * (D / 2 - T / 2)); k.box(T + 0.012, 0.03, D - 2 * T, '#9a8048', s * (W / 2 - T / 2), H - 0.03, 0); }
      k.box(0.12, 0.14, 0.02, '#c9a24a', 0, H - 0.22, D / 2 + 0.01);
    }), vcol(0.6, 0.25));
    const lid = part(grp()); lid.position.set(0, H, -D / 2); g.add(lid);
    const dome = geo('chest8dome', () => { const c = new THREE.CylinderGeometry(D / 2, D / 2, W, 16, 1, false, 0, PI); c.rotateZ(PI / 2); return c; });
    M(lid, dome, std('#6e4724', 0.75), 0, 0, D / 2);
    M(lid, dome, std('#3a2412', 0.95, 0, { side: THREE.BackSide }), 0, 0, D / 2).scale.setScalar(0.99);
    for (const x of [-0.3, 0.3]) M(lid, geo('chest8band', () => new THREE.TorusGeometry(D / 2 + 0.006, 0.014, 6, 16, PI)), std('#9a8048', 0.4, 0.8), x, 0, D / 2, 0, PI / 2, 0).rotation.set(0, PI / 2, 0);
    const region = { x0: -W / 2 + T + 0.02, x1: W / 2 - T - 0.02, z0: -D / 2 + T + 0.02, z1: D / 2 - T - 0.02, y: FL + 0.01, h: 0.34 };
    return openable(ctx, g, k => { lid.rotation.x = -k * 1.9; }, region, { max: 12 });
  },
});

// ---- mais objetos que abrem (pacote G v4): todos guardam itens (inventory) e têm som/animação
const ST = (furniture, extra = {}) => ({ type: 'storage', state: 'closed', furniture, ...extra });
/** Peça que abre com dobradiça própria: tick gira/desloca conforme o estado aberto (0..1). */
function hinged(root, ctx, apply, speed = 5) { root.userData.animated = true; return { object: root, tick: openAnimator(ctx, apply, speed) }; }
const lathe2 = (key, pts, s = 20) => geo('l2' + key, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), s));
def('microwave', {
  label: 'Micro-ondas', category: 'Moderno', icon: '📟', collider: 'none', interact: ST('microwave'),
  build: (p, ctx) => {
    const r = cabinet('microwave2', {
      w: 0.5, h: 0.3, d: 0.38, y0: 0, body: '#2d2f33', inner: '#d9dcdf', rough: 0.4, metal: 0.4,
      doors: [{ x0: -0.25, x1: 0.12, y0: 0.005, y1: 0.295, hinge: 'L', color: '#1e2023', glass: true, max: 1.6 }],
      fill: (add, k) => { k.cyl(0.11, 0.11, 0.01, '#e9ecee', -0.065, 0.03, 0, 18); k.cyl(0.07, 0.06, 0.05, '#e9c46a', -0.065, 0.04, 0, 12); },
    }, ctx);
    M(r.object, box(0.1, 0.05, 0.01), glow('#40ff80', 2), 0.17, 0.22, 0.195);
    return r;
  },
});
def('washing-machine', {
  label: 'Máquina de lavar', category: 'Moderno', icon: '🧺', collider: 'box', interact: ST('washer'),
  build: (p, ctx) => {
    const g = grp();
    CM(g, 'washer2', (add, k) => { k.box(0.6, 0.85, 0.6, '#eef0f2', 0, 0, 0); k.box(0.55, 0.1, 0.01, '#c9ccd6', 0, 0.72, 0.3); k.cyl(0.19, 0.19, 0.02, '#20252a', 0, 0.42, 0.29, 20, PI / 2); k.cyl(0.15, 0.15, 0.3, '#b9c0c7', 0, 0.42, 0.14, 20, PI / 2); for (let i = 0; i < 3; i++) k.box(0.18, 0.06, 0.12, CLOTH[i], -0.05 + i * 0.05, 0.3 + i * 0.05, 0.12); }, 0.35, 0.2);
    const door = part(grp()); door.position.set(-0.2, 0.42, 0.31); g.add(door);
    M(door, geo('wdoor', () => { const t = new THREE.TorusGeometry(0.2, 0.03, 8, 24); t.translate(0.2, 0, 0); return t; }), std('#c9ced6', 0.25, 0.9));
    M(door, plane(0.34, 0.34), glass('#cfe6f0', 0.3), 0.2, 0, 0.005);
    return hinged(g, ctx, k => { door.rotation.y = -k * 1.7; });
  },
});
def('stove', {
  label: 'Fogão', category: 'Moderno', icon: '🍳', collider: 'box', interact: ST('oven'),
  build: (p, ctx) => {
    const g = grp();
    CM(g, 'stove2', (add, k) => {
      k.box(0.75, 0.88, 0.62, '#e9ecee', 0, 0, 0); k.box(0.75, 0.02, 0.62, '#1d1f22', 0, 0.88, 0);
      for (const x of [-0.18, 0.18]) for (const z of [-0.15, 0.15]) k.torus(0.07, 0.012, '#3a3d42', x, 0.9, z);
      for (let i = 0; i < 4; i++) k.cyl(0.025, 0.025, 0.03, '#1d1f22', -0.25 + i * 0.16, 0.78, 0.32, 10, PI / 2);
      k.box(0.62, 0.5, 0.02, '#2a2c30', 0, 0.12, 0.29);
      k.box(0.5, 0.02, 0.4, '#8a8f96', 0, 0.32, 0.05); k.cyl(0.13, 0.12, 0.06, '#b0603a', 0, 0.34, 0.05, 14);
    }, 0.3, 0.3);
    const door = part(grp()); door.position.set(0, 0.12, 0.31); g.add(door);
    M(door, box(0.66, 0.5, 0.03), std('#d9dcdf', 0.3, 0.3), 0, 0.25, 0.015);
    M(door, box(0.5, 0.3, 0.01), glass('#1b1f24', 0.6), 0, 0.27, 0.032);
    M(door, box(0.5, 0.03, 0.04), std('#c9ced6', 0.2, 0.9), 0, 0.45, 0.05);
    return hinged(g, ctx, k => { door.rotation.x = k * 1.45; });
  },
});
def('trash-can', {
  label: 'Lixeira', category: 'Moderno', icon: '🗑️', collider: 'box', interact: ST('bin'),
  build: (p, ctx) => {
    const g = grp();
    // casca oca (parede externa → borda → parede interna → fundo): dá para ver o lixo/itens lá dentro com a tampa aberta
    M(g, lathe2('trash8', [[0, 0], [0.24, 0], [0.28, 0.86], [0.30, 0.88], [0.30, 0.9], [0.265, 0.9], [0.25, 0.82], [0.22, 0.08], [0, 0.08]]), std('#2f5a3a', 0.45, 0.5));
    const lid = part(grp()); lid.position.set(0, 0.88, -0.29); g.add(lid);
    M(lid, lathe2('trashlid', [[0.3, 0], [0.31, 0.02], [0.2, 0.09], [0, 0.11]]), std('#2f5a3a', 0.45, 0.5, { side: THREE.DoubleSide }), 0, 0, 0.29);
    return openable(ctx, g, k => { lid.rotation.x = -k * 1.8; }, { x0: -0.14, x1: 0.14, z0: -0.14, z1: 0.14, y: 0.09, h: 0.7 }, { max: 6 });
  },
});
def('dumpster', {
  label: 'Caçamba de lixo', category: 'Moderno', icon: '🗑️', collider: 'box', surface: 'metal', interact: ST('bin', { hideSpot: true }),
  build: (p, ctx) => {
    const g = grp(), T = 0.06, FL = 0.3, Y0 = 0.15;
    CM(g, 'dumpster8', (add, k) => {
      hollowBox(k, { w: 1.9, d: 1.15, h: 1.05, t: T, floor: FL, y0: Y0, wall: '#2c5b3d', inner: '#1f2a22' });
      for (const y of [0.45, 0.9]) { k.box(1.94, 0.06, T + 0.02, '#244d33', 0, y, 1.15 / 2 - T / 2 + 0.01); k.box(1.94, 0.06, T + 0.02, '#244d33', 0, y, -1.15 / 2 + T / 2 - 0.01); }
      for (const x of [-0.8, 0.8]) for (const z of [-0.45, 0.45]) k.cyl(0.07, 0.07, 0.06, '#1a1a1a', x, 0.05, z, 12, PI / 2);
    }, 0.55, 0.5);
    const lids = [-0.48, 0.48].map(x => { const l = part(grp()); l.position.set(x, 1.22, -0.6); g.add(l); M(l, box(0.96, 0.04, 1.25), std('#1f3f2a', 0.6, 0.3), 0, 0, 0.62); return l; });
    return openable(ctx, g, k => { lids[0].rotation.x = -k * 1.9; lids[1].rotation.x = -k * 1.75; }, { x0: -0.85, x1: 0.85, z0: -0.5, z1: 0.5, y: Y0 + FL + 0.01, h: 0.6 }, { max: 10 });
  },
});
def('sarcophagus', {
  label: 'Sarcófago', category: 'Masmorra', icon: '⚰️', collider: 'box', surface: 'stone', interact: ST('coffin', { hideSpot: true }),
  build: (p, ctx) => {
    const g = grp(), W = 1.0, D = 2.2, H = 0.75, T = 0.12, FL = 0.34;
    CM(g, 'sarco8', (add, k) => {
      hollowBox(k, { w: W, d: D, h: H, t: T, floor: FL, wall: '#b6ae9e', inner: '#6e675a' });
      for (const x of [-0.5, 0.5]) k.box(0.02, 0.4, 1.8, '#9c958a', x * 1.02, 0.15, 0);
      k.box(W + 0.04, 0.05, D + 0.04, '#a39b8a', 0, 0, 0); // soco
    }, 0.9);
    // tampa que DESLIZA para o lado e levanta um pouco (sobra torta, como quem empurrou)
    const lid = part(grp()); lid.position.set(0, H, 0); g.add(lid);
    CM(lid, 'sarcolid8', (add, k) => { k.box(1.1, 0.12, 2.3, '#a8a08f', 0, 0, 0); k.box(0.5, 0.12, 1.5, '#d8cfb8', 0, 0.12, 0.0); k.sph(0.13, '#e8e0cc', 0, 0.2, -0.82, 1, 0.9, 1.1); }, 0.9);
    const region = { x0: -W / 2 + T + 0.02, x1: W / 2 - T - 0.02, z0: -D / 2 + T + 0.02, z1: D / 2 - T - 0.02, y: FL + 0.02, h: 0.36 };
    return openable(ctx, g, k => { lid.position.x = k * 0.85; lid.position.y = H + k * 0.06; lid.rotation.y = k * 0.14; }, region, { speed: 1.6, max: 10 });
  },
});
// sacola de lixo portátil (6 espaços): pega/guarda como objeto pequeno e leva os itens junto (hold/drop clonam a entidade)
def('trash-bag', {
  label: 'Sacola de lixo', category: 'Moderno', icon: '🛍️', collider: 'none', holdable: true, inventory: { slots: 6, items: [], name: 'Sacola de lixo', reach: 0.8 },
  build: () => {
    const g = grp();
    CM(g, 'tbag8', (add, k) => {
      k.sph(0.27, '#17181b', 0, 0.25, 0, 1, 0.92, 0.82); k.sph(0.15, '#1d1e22', 0.12, 0.38, 0.06, 1, 1, 1); k.sph(0.13, '#121316', -0.14, 0.34, -0.05, 1, 0.9, 1);
      k.cone(0.09, 0.16, '#17181b', 0, 0.5, 0, 8); k.cyl(0.025, 0.04, 0.06, '#17181b', 0, 0.62, 0, 7);
      k.box(0.02, 0.012, 0.07, '#e8e8ea', 0.1, 0.18, 0.24); // etiqueta
    }, 0.3, 0.1);
    return g;
  },
});
def('safe', {
  label: 'Cofre', category: 'Moderno', icon: '🔐', collider: 'box', surface: 'metal', interact: ST('safe'),
  build: (p, ctx) => cabinet('safe', {
    w: 0.7, h: 0.8, d: 0.65, y0: 0.03, t: 0.07, body: '#3a3f46', inner: '#5a2a2a', rough: 0.35, metal: 0.7, shelves: [0.38],
    doors: [{ x0: -0.35, x1: 0.35, y0: 0.01, y1: 0.79, hinge: 'L', color: '#454b53', handle: '#c9ced6', hy: 0.5, max: 1.6 }],
    fill: (add, k) => { for (let i = 0; i < 3; i++) k.box(0.18, 0.06, 0.08, '#e3b341', -0.18 + i * 0.2, 0.1, 0); for (let i = 0; i < 3; i++) k.box(0.15, 0.08, 0.07, '#6a994e', -0.15 + i * 0.16, 0.45, 0); k.cyl(0.07, 0.07, 0.03, '#c9ced6', 0.1, 0.5, 0.34, 16, PI / 2); },
  }, ctx),
});
def('tansu', {
  label: 'Tansu (cômoda japonesa)', category: 'Japão', icon: '🗄️', collider: 'box', surface: 'wood', interact: ST('drawer', { clothes: true }),
  build: (p, ctx) => cabinet('tansu', {
    w: 1.0, h: 1.0, d: 0.45, y0: 0.04, body: '#4a2e1c', inner: '#2e1c12', wood: true, plinth: '#2a1a10', top: { color: '#3a2416', over: 0.02, h: 0.03 },
    drawers: [0, 1, 2].map(i => ({ x0: -0.48, x1: 0.48, y0: 0.03 + i * 0.22, y1: 0.24 + i * 0.22, color: '#5a3824', handle: '#1d1d1d', amount: 0.6, fill: (k, w, h, d, cz) => { for (let c = 0; c < 3; c++) k.box(0.26, 0.05, 0.3, ['#7a1f24', '#1d3557', '#e9c46a'][c], -0.3 + c * 0.3, 0.03, cz); } })),
    doors: [{ x0: -0.48, x1: 0, y0: 0.69, y1: 0.97, hinge: 'L', color: '#5a3824', handle: '#1d1d1d', knob: true }, { x0: 0, x1: 0.48, y0: 0.69, y1: 0.97, hinge: 'R', color: '#5a3824', handle: '#1d1d1d', knob: true }],
    fill: (add, k) => { for (const x of [-0.49, 0.49]) for (const y of [0.15, 0.55, 0.85]) k.box(0.02, 0.08, 0.3, '#1d1d1d', x, y, 0); },
  }, ctx),
});
def('supply-crate', {
  label: 'Caixa de suprimentos', category: 'Moderno', icon: '📦', collider: 'box', interact: ST('crate'),
  build: (p, ctx) => cabinet('supply-crate', {
    w: 1.0, h: 0.55, d: 0.7, y0: 0.02, body: '#4b5b3a', inner: '#3a4530', rough: 0.7, lid: { color: '#55663f', handle: '#2b2b2b', h: 0.05 },
    fill: (add, k) => { k.box(0.3, 0.2, 0.25, '#c9b48a', -0.25, 0.06, 0); k.box(0.25, 0.15, 0.3, '#2b2b2b', 0.15, 0.06, 0.05); k.cyl(0.06, 0.06, 0.25, '#a6290f', 0.35, 0.06, -0.15, 10); },
  }, ctx),
});
def('tool-cabinet', {
  label: 'Armário de ferramentas', category: 'Moderno', icon: '🧰', collider: 'box', surface: 'metal', interact: ST('cabinet'),
  build: (p, ctx) => cabinet('tool-cabinet', {
    w: 0.9, h: 1.8, d: 0.5, y0: 0.04, body: '#9b2226', inner: '#3a3d42', rough: 0.4, metal: 0.5, shelves: [0.5, 1.0, 1.4],
    doors: [{ x0: -0.45, x1: 0, y0: 0, y1: 1.8, hinge: 'L', color: '#ae2012', vents: true, handle: '#c9ced6' }, { x0: 0, x1: 0.45, y0: 0, y1: 1.8, hinge: 'R', color: '#ae2012', vents: true, handle: '#c9ced6' }],
    fill: (add, k) => { k.box(0.5, 0.25, 0.3, '#2b2d31', 0, 0.06, 0); k.box(0.12, 0.3, 0.1, '#e9c46a', -0.25, 0.52, 0); k.cyl(0.04, 0.04, 0.3, '#8a8f96', 0.2, 0.52, 0, 8); k.box(0.6, 0.04, 0.02, '#c9ced6', 0, 1.2, -0.2); },
  }, ctx),
});

// ======================== HOSPITAL
def('iv-stand', {
  label: 'Suporte de soro', category: 'Hospital', icon: '💉', collider: 'none',
  build: () => { const g = grp(); CM(g, 'iv', (add, k) => { for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2; k.rod([0, 0.08, 0], [Math.cos(a) * 0.25, 0.04, Math.sin(a) * 0.25], 0.012, '#c9ced6'); k.sph(0.025, '#222', Math.cos(a) * 0.25, 0.025, Math.sin(a) * 0.25); } k.cyl(0.012, 0.012, 1.9, '#d0d4d9', 0, 0.05, 0, 8); k.rod([-0.12, 1.92, 0], [0.12, 1.92, 0], 0.008, '#d0d4d9'); k.rod([0.1, 1.55, 0.02], [0.05, 0.9, 0.18], 0.004, '#e8f4f8'); }, 0.3, 0.8); M(g, box(0.1, 0.16, 0.04), glass('#e8f6ff', 0.55), 0.1, 1.76, 0); return g; },
});
def('heart-monitor', {
  label: 'Monitor cardíaco', category: 'Hospital', icon: '📈', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'hmon', (add, k) => { k.box(0.45, 0.04, 0.4, '#d0d4d9', 0, 0.85, 0); k.cyl(0.02, 0.02, 0.8, '#c9ced6', 0, 0.05, 0, 8); for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + PI / 4; k.rod([0, 0.06, 0], [Math.cos(a) * 0.22, 0.03, Math.sin(a) * 0.22], 0.012, '#c9ced6'); } k.box(0.4, 0.3, 0.12, '#e8ecef', 0, 0.89, -0.05); }, 0.35, 0.4);
    const tex = ctex('ecg', 256, 192, (c, w, h) => { c.fillStyle = '#031208'; c.fillRect(0, 0, w, h); c.strokeStyle = '#38ff7a'; c.lineWidth = 3; c.beginPath(); for (let x = 0; x < w; x += 2) { const t = x % 80; const y = t > 30 && t < 36 ? (t < 33 ? 30 : 140) : t > 36 && t < 40 ? 100 : 80 + Math.sin(x * 0.2) * 3; x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); c.fillStyle = '#38ff7a'; c.font = 'bold 34px monospace'; c.fillText('72', 190, 40); c.fillStyle = '#4ac8ff'; c.font = '22px monospace'; c.fillText('SpO2 98', 10, 180); });
    M(g, plane(0.34, 0.24), mat('ecgm', () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.2, roughness: 0.4 })), 0, 1.04, 0.012);
    return g;
  },
});
def('privacy-curtain', {
  label: 'Cortina hospitalar', category: 'Hospital', icon: '🩺', collider: 'none',
  build: () => {
    const g = grp();
    CM(g, 'pcurt-frame', (add, k) => { for (const x of [-1, 1]) { k.cyl(0.015, 0.015, 2.2, '#c9ced6', x, 0, 0, 8); k.cyl(0.18, 0.18, 0.02, '#8a8f96', x, 0, 0, 12); } k.rod([-1, 2.2, 0], [1, 2.2, 0], 0.015, '#c9ced6'); }, 0.3, 0.8);
    const cg = geo('pcurt', () => { const gg = new THREE.PlaneGeometry(1.95, 1.75, 40, 1); const pa = gg.attributes.position; for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.sin(pa.getX(i) * 14) * 0.04); gg.computeVertexNormals(); return gg; });
    M(g, cg, std('#9fc8d8', 0.95, 0, { side: THREE.DoubleSide }), 0, 1.3, 0);
    return g;
  },
});
def('reception-desk', {
  label: 'Balcão de recepção', category: 'Hospital', icon: '🛎️', collider: 'box',
  build: () => { const g = grp(); CM(g, 'recdesk', (add, k) => { k.box(2.4, 1.05, 0.12, '#e9ecef', 0, 0, 0.39); k.box(2.5, 0.04, 0.32, '#4a6a8a', 0, 1.05, 0.32); k.box(2.4, 0.75, 0.05, '#dfe5e8', 0, 0, -0.42); k.box(2.4, 0.04, 0.8, '#b9c2c9', 0, 0.74, 0); k.box(0.04, 0.75, 0.8, '#dfe5e8', -1.18, 0, 0); k.box(0.04, 0.75, 0.8, '#dfe5e8', 1.18, 0, 0); k.box(1.4, 0.06, 0.02, '#4a90d9', 0, 0.62, 0.46); k.box(0.45, 0.3, 0.03, '#1d1f22', -0.5, 0.95, -0.15); k.box(0.12, 0.2, 0.08, '#2a2c30', -0.5, 0.78, -0.15); k.box(0.4, 0.02, 0.15, '#2b2b2b', -0.5, 0.78, 0.05); k.box(0.2, 0.2, 0.25, '#f1faee', 0.6, 0.78, -0.1); }, 0.45); M(g, plane(0.42, 0.26), glow('#8fc7ff', 1.0, '#203040'), -0.5, 1.1, -0.132); return g; },
});
def('waiting-chairs', {
  label: 'Cadeiras de espera', category: 'Hospital', icon: '💺', collider: 'box',
  build: () => { const g = grp(); CM(g, 'waitch', (add, k) => { k.box(1.9, 0.05, 0.08, '#4a4f56', 0, 0.38, 0); for (const x of [-0.8, 0.8]) { k.box(0.06, 0.38, 0.06, '#4a4f56', x, 0, 0.1); k.box(0.06, 0.38, 0.06, '#4a4f56', x, 0, -0.1); } for (let i = 0; i < 3; i++) { const x = -0.62 + i * 0.62; k.box(0.52, 0.06, 0.48, '#2f6d9c', x, 0.43, 0); k.box(0.52, 0.42, 0.05, '#2f6d9c', x, 0.5, -0.24, 0, -0.12); } }, 0.6); return g; },
});
def('operating-table', {
  label: 'Mesa cirúrgica', category: 'Hospital', icon: '🏥', collider: 'box',
  build: () => { const g = grp(); CM(g, 'optable', (add, k) => { k.box(0.6, 0.05, 0.5, '#8a9098', 0, 0, 0); k.cyl(0.09, 0.12, 0.75, '#c9ced6', 0, 0.05, 0, 14); k.box(0.62, 0.1, 1.95, '#3a5a6a', 0, 0.8, 0); k.box(0.66, 0.03, 1.98, '#b9c2c9', 0, 0.78, 0); k.box(0.5, 0.06, 0.3, '#3a5a6a', 0, 0.9, -0.82); k.box(0.4, 0.02, 1.5, '#9fc8d8', 0, 0.9, 0.15); }, 0.4, 0.3); return g; },
});
def('surgical-lamp', {
  label: 'Foco cirúrgico (teto)', category: 'Hospital', icon: '🔦', collider: 'none',
  build: () => { const g = grp(); CM(g, 'surglamp', (add, k) => { k.cyl(0.08, 0.08, 0.06, '#d0d4d9', 0, 2.94, 0, 12); k.rod([0, 2.95, 0], [0.3, 2.5, 0], 0.025, '#d0d4d9'); k.lathe([[0, 0], [0.35, 0.02], [0.38, 0.1], [0.3, 0.14], [0, 0.16]], '#e9ecef', 0.35, 2.3, 0, 20); }, 0.3, 0.4); for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; M(g, cyl(0.06, 0.06, 0.012, 12), glow('#f8fbff', 3, '#ffffff'), 0.35 + Math.cos(a) * 0.2, 2.3, Math.sin(a) * 0.2); } return g; },
});
def('xray-viewer', {
  label: 'Negatoscópio (raio-X)', category: 'Hospital', icon: '🩻', collider: 'none',
  build: () => { const g = grp(); M(g, box(0.92, 0.62, 0.06), std('#dfe5e8', 0.4, 0.2), 0, 1.5, 0.03); const tex = ctex('xray', 256, 176, (c, w, h) => { c.fillStyle = '#0b0f14'; c.fillRect(0, 0, w, h); const gr = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, 120); gr.addColorStop(0, 'rgba(160,190,210,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(235,245,255,.9)'; c.lineWidth = 6; c.beginPath(); c.moveTo(w / 2, 10); c.lineTo(w / 2, h - 10); c.stroke(); c.lineWidth = 4; for (let i = 0; i < 6; i++) { const y = 26 + i * 22; c.beginPath(); c.ellipse(w / 2, y, 70 - i * 3, 12, 0, 0, PI); c.stroke(); } }); M(g, plane(0.84, 0.54), mat('xraym', () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.6 })), 0, 1.5, 0.062); return g; },
});

// ======================== ESCOLA E BIBLIOTECA
def('school-desk', {
  label: 'Carteira escolar', category: 'Escola', icon: '🪑', collider: 'box',
  build: () => { const g = grp(); CM(g, 'sdesk', (add, k) => { k.box(0.62, 0.025, 0.42, '#c8a576', 0, 0.72, -0.08); k.box(0.58, 0.12, 0.38, '#4a6a8a', 0, 0.6, -0.08); for (const x of [-0.27, 0.27]) { k.box(0.025, 0.6, 0.025, '#3a3f45', x, 0, -0.25); k.box(0.025, 0.6, 0.025, '#3a3f45', x, 0, 0.09); } k.box(0.38, 0.025, 0.36, '#c8a576', 0, 0.43, 0.32); k.box(0.38, 0.28, 0.02, '#c8a576', 0, 0.55, 0.5); for (const x of [-0.16, 0.16]) for (const z of [0.17, 0.47]) k.box(0.022, 0.43, 0.022, '#3a3f45', x, 0, z); k.box(0.2, 0.012, 0.28, '#f1faee', -0.1, 0.745, -0.1); k.box(0.012, 0.012, 0.16, '#f1c453', 0.15, 0.75, -0.05); }, 0.6); return g; },
});
def('teacher-desk', {
  label: 'Mesa do professor', category: 'Escola', icon: '🍎', collider: 'box',
  build: () => { const g = grp(); WM(g, 'tdesk', (add, k) => { k.box(1.4, 0.04, 0.7, '#9a7450', 0, 0.74, 0); k.box(0.04, 0.74, 0.66, '#7d5a3c', -0.68, 0, 0); k.box(0.4, 0.74, 0.66, '#7d5a3c', 0.5, 0, 0); k.box(1.3, 0.5, 0.03, '#7d5a3c', 0, 0.24, -0.3); for (let i = 0; i < 3; i++) k.box(0.36, 0.2, 0.01, '#8a6440', 0.5, 0.05 + i * 0.23, 0.335); }); CM(g, 'tdesk-top', (add, k) => { k.sph(0.045, '#c1121f', -0.4, 0.82, 0.1); k.cyl(0.004, 0.004, 0.03, '#3a2a1a', -0.4, 0.86, 0.1); for (let i = 0; i < 3; i++) k.box(0.22, 0.04, 0.3, BOOKS[i], 0.3, 0.76 + i * 0.04, -0.1, 0.1 * i); k.box(0.3, 0.01, 0.22, '#f1faee', -0.05, 0.76, 0.05); }); return g; },
});
def('chalkboard', {
  label: 'Lousa', category: 'Escola', icon: '🧑‍🏫', collider: 'none', defaults: { text: 'Aula de hoje' },
  build: p => {
    const g = grp();
    CM(g, 'chalkframe', (add, k) => { k.box(3.0, 1.25, 0.05, '#6b4a2e', 0, 0.85, 0.025); k.box(3.0, 0.04, 0.12, '#6b4a2e', 0, 0.85, 0.07); k.box(0.1, 0.02, 0.02, '#ffffff', 0.6, 0.89, 0.09); k.box(0.12, 0.03, 0.04, '#3a2a1a', 1.0, 0.89, 0.09); });
    // V5 (53): texto editável pelo mestre — 1 linha = título + a lição padrão; várias linhas = só o texto dele
    const lines = String(p.text || 'Aula de hoje').replace(/\r/g, '').split('\n').map(l => l.slice(0, 40)).slice(0, 5);
    const text = lines.join('\n'), ff = signFont(p.font || '', '"Comic Sans MS", cursive'), color = p.color || '#f2f2e8';
    const key = `chalk:${text}:${p.font || ''}:${color}`;
    const tex = ctex(key, 768, 320, (c, w, h) => { c.fillStyle = '#1f3a2c'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.06)'; for (let i = 0; i < 60; i++) c.fillRect(Math.random() * w, Math.random() * h, 60, 3); c.fillStyle = color; c.font = `bold 44px ${ff}`; c.fillText(lines[0], 40, 70, w - 60);
      if (lines.length > 1) { c.font = `36px ${ff}`; lines.slice(1).forEach((l, i) => c.fillText(l, 50, 135 + i * 52, w - 80)); return; }
      c.font = `34px ${ff}`; c.fillText('a² + b² = c²', 60, 150); c.fillText('2x + 5 = 17  →  x = 6', 60, 210); c.strokeStyle = color; c.lineWidth = 3; c.beginPath(); c.arc(620, 190, 70, 0, PI * 2); c.moveTo(550, 190); c.lineTo(690, 190); c.stroke(); c.fillStyle = '#ffd166'; c.fillText('★ Prova sexta!', 420, 290); });
    M(g, plane(2.9, 1.15), mat('chalkm:' + key, () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 })), 0, 1.475, 0.052);
    return g;
  },
});
def('globe', { label: 'Globo terrestre', category: 'Escola', icon: '🌍', collider: 'none', build: () => { const g = grp(); CM(g, 'globebase', (add, k) => { k.cyl(0.1, 0.12, 0.03, '#6b4a2e', 0, 0, 0, 16); k.cyl(0.015, 0.015, 0.25, '#c9a227', 0, 0.03, 0, 8); k.torus(0.17, 0.008, '#c9a227', 0, 0.42, 0, 0, 0.4); }, 0.4, 0.6); const tex = ctex('globe', 256, 128, (c, w, h) => { c.fillStyle = '#2a6fb0'; c.fillRect(0, 0, w, h); c.fillStyle = '#6aa84f'; for (const [x, y, rx, ry] of [[60, 50, 30, 25], [70, 90, 15, 25], [130, 45, 28, 20], [140, 80, 15, 25], [200, 50, 30, 18], [210, 95, 15, 10]]) { c.beginPath(); c.ellipse(x, y, rx, ry, 0.3, 0, PI * 2); c.fill(); } }); M(g, sph(0.16, 24, 16), mat('globem', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 })), 0, 0.42, 0, 0, 0, 0.4); return g; } });
/** Livros coloridos numa prateleira (para as estantes). */
function bookRow(k, x0, x1, y, z, depth, seed, face = 1) {
  const r = rng(seed);
  let x = x0;
  while (x < x1 - 0.04) {
    const t = 0.025 + r() * 0.035, hh = 0.2 + r() * 0.1;
    if (x + t > x1) break;
    if (r() < 0.06) { x += 0.06; continue; }
    // V6 (19): livro em pé sem o fundo (na prateleira) e sem as costas (viradas para a divisória do meio da estante)
    const dd = depth * (0.75 + r() * 0.2), col = BOOKS[Math.floor(r() * BOOKS.length)], tilt = r() < 0.08 ? 0.2 : 0;
    k.box(t, hh, dd, col, x + t / 2, y, z, 0, 0, tilt, tilt ? null : [3, z > 0 ? 5 : 4]);
    x += t + 0.003;
  }
}
def('library-shelf', {
  label: 'Estante dupla (biblioteca)', category: 'Biblioteca', icon: '📚', collider: 'box', surface: 'wood',
  build: () => { const g = grp(); WM(g, 'libshelf', (add, k) => { k.box(2.0, 0.08, 0.6, '#5a3d26', 0, 0, 0); k.box(2.0, 0.04, 0.6, '#6b4a2e', 0, 2.1, 0); for (const x of [-0.98, 0, 0.98]) k.box(0.04, 2.1, 0.6, '#6b4a2e', x, 0, 0); k.box(1.96, 2.0, 0.02, '#4a3220', 0, 0.08, 0); for (const y of [0.45, 0.85, 1.25, 1.65]) k.box(1.96, 0.025, 0.58, '#7d5a3c', 0, y, 0); }); CM(g, 'libbooks', (add, k) => { let s = 1; for (const y of [0.08, 0.475, 0.875, 1.275, 1.675]) for (const [a, b] of [[-0.96, -0.02], [0.02, 0.96]]) for (const z of [-0.15, 0.15]) bookRow(k, a, b, y, z, 0.26, s++); }); return g; },
});
def('reading-table', {
  label: 'Mesa de leitura', category: 'Biblioteca', icon: '📖', collider: 'box',
  build: () => { const g = grp(); WM(g, 'readtable', (add, k) => { k.box(1.8, 0.05, 1.0, '#6b4a2e', 0, 0.74, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.07, 0.74, 0.07, '#5a3d26', sx * 0.82, 0, sz * 0.42); k.box(1.6, 0.06, 0.04, '#5a3d26', 0, 0.62, 0.42); }); CM(g, 'readtable-top', (add, k) => { for (const x of [-0.45, 0.45]) { k.cyl(0.06, 0.07, 0.02, '#c9a227', x, 0.79, -0.25, 12); k.cyl(0.008, 0.008, 0.3, '#c9a227', x, 0.81, -0.25, 6); } k.box(0.3, 0.03, 0.22, '#f1e9d2', -0.4, 0.79, 0.15, 0.2); k.box(0.24, 0.05, 0.32, BOOKS[0], 0.3, 0.79, 0.2, -0.3); }, 0.5, 0.3); for (const x of [-0.45, 0.45]) M(g, geo('greenshade', () => new THREE.CylinderGeometry(0.06, 0.12, 0.09, 14, 1, true)), std('#1f6b3a', 0.35, 0.3, { side: THREE.DoubleSide }), x, 1.12, -0.25); for (const x of [-0.45, 0.45]) M(g, sph(0.035, 8, 6), glow('#ffe2a8', 3, '#fff3d6'), x, 1.09, -0.25); return g; },
});
def('card-catalog', {
  label: 'Fichário', category: 'Biblioteca', icon: '🗂️', collider: 'box',
  build: () => { const g = grp(); WM(g, 'cardcat', (add, k) => { k.box(0.9, 1.0, 0.5, '#6b4a2e', 0, 0.1, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.05, 0.1, 0.05, '#4a3220', sx * 0.4, 0, sz * 0.2); for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) k.box(0.19, 0.14, 0.01, '#8a6440', -0.3 + c * 0.2, 0.15 + r * 0.155, 0.255); }); CM(g, 'cardcat-h', (add, k) => { for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) { k.box(0.06, 0.012, 0.015, '#c9a227', -0.3 + c * 0.2, 0.2 + r * 0.155, 0.27); k.box(0.07, 0.03, 0.003, '#f1e9d2', -0.3 + c * 0.2, 0.24 + r * 0.155, 0.262); } }, 0.4, 0.6); return g; },
});

// ======================== AÇOUGUE E MERCADO
const MEAT = ['#b0303a', '#c94b4b', '#a3243b', '#d66a6a', '#8f1d2c'];
def('meat-counter', {
  label: 'Balcão de carnes', category: 'Açougue', icon: '🥩', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'meatcounter', (add, k) => {
      k.box(2.0, 0.8, 0.85, '#e9ecef', 0, 0, 0); k.box(2.0, 0.1, 0.05, '#b8322a', 0, 0.62, 0.43); k.box(2.0, 0.03, 0.6, '#f8f9fa', 0, 0.8, 0.05);
      const r = rng(3);
      for (let i = 0; i < 6; i++) {
        const x = -0.8 + i * 0.32;
        k.box(0.28, 0.02, 0.45, '#ffffff', x, 0.83, 0.05);
        for (let j = 0; j < 3; j++) { const c = MEAT[Math.floor(r() * MEAT.length)]; k.sph(0.07, c, x + (r() - 0.5) * 0.12, 0.87, -0.1 + j * 0.15, 1.3, 0.35, 0.9); k.sph(0.03, '#f6e3d0', x + (r() - 0.5) * 0.1, 0.89, -0.1 + j * 0.15, 1.5, 0.3, 0.6); }
        if (i % 2) k.cone(0.012, 0.08, '#2a9d8f', x + 0.1, 0.84, 0.25, 4);
      }
      k.box(2.0, 0.04, 0.2, '#c9ced6', 0, 1.23, -0.32);
    }, 0.45);
    M(g, geo('meatglass', () => { const s = new THREE.PlaneGeometry(2.0, 0.5); s.rotateX(-0.6); return s; }), glass('#dff2fa', 0.18), 0, 1.03, 0.25);
    M(g, plane(1.9, 0.04), glow('#fff6e6', 2, '#ffffff'), 0, 1.22, -0.25, PI / 2);
    return g;
  },
});
def('meat-hooks', {
  label: 'Ganchos com carcaças', category: 'Açougue', icon: '🍖', collider: 'box',
  build: () => { const g = grp(); CM(g, 'meathooks', (add, k) => { for (const x of [-0.8, 0.8]) k.cyl(0.03, 0.03, 2.4, '#8a8f96', x, 0, 0, 8); k.rod([-0.8, 2.35, 0], [0.8, 2.35, 0], 0.025, '#8a8f96'); const r = rng(8); for (let i = 0; i < 3; i++) { const x = -0.5 + i * 0.5; k.rod([x, 2.35, 0], [x, 2.1, 0], 0.008, '#c9ced6'); k.torus(0.03, 0.006, '#c9ced6', x, 2.08, 0, 0, 0, PI); k.sph(0.18, MEAT[i], x, 1.6, 0, 0.9, 2.4, 0.6, 12, 10); k.sph(0.13, '#f1dfcf', x + 0.04, 1.55, 0.06, 0.7, 1.9, 0.4); for (let j = 0; j < 4; j++) k.box(0.3, 0.02, 0.04, '#f6ece2', x, 1.25 + j * 0.15, 0.08, 0, 0, (r() - 0.5) * 0.2); } }, 0.6, 0.1); return g; },
});
def('butcher-block', {
  label: 'Cepo de açougueiro', category: 'Açougue', icon: '🔪', collider: 'box',
  build: () => { const g = grp(); WM(g, 'bblock', (add, k) => { k.box(0.85, 0.35, 0.55, '#a8784a', 0, 0.55, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.09, 0.55, 0.09, '#7d5a3c', sx * 0.35, 0, sz * 0.2); }); CM(g, 'bblock-top', (add, k) => { k.box(0.32, 0.005, 0.12, '#c9ced6', 0.1, 0.92, 0, 0.3); k.box(0.12, 0.03, 0.03, '#2a1a10', 0.3, 0.92, 0.06, 0.3); k.sph(0.09, '#b0303a', -0.2, 0.94, 0, 1.4, 0.45, 1); k.sph(0.05, '#f1dfcf', -0.16, 0.95, 0.04, 1, 0.4, 0.6); k.box(0.4, 0.003, 0.4, '#7a0f1a', -0.1, 0.902, -0.05); }, 0.35, 0.4); return g; },
});
def('grocery-shelf', {
  label: 'Gôndola de mercado', category: 'Mercado', icon: '🛒', collider: 'box',
  build: () => {
    const g = grp();
    CM(g, 'gondola', (add, k) => {
      k.box(2.0, 0.12, 0.9, '#d0d4d9', 0, 0, 0); k.box(2.0, 1.8, 0.04, '#e9ecef', 0, 0.12, 0); k.box(2.0, 0.06, 0.92, '#e63946', 0, 1.88, 0);
      for (const y of [0.15, 0.55, 0.95, 1.35]) for (const s of [-1, 1]) { k.box(2.0, 0.025, 0.4, '#c9ced6', 0, y, s * 0.22); k.box(2.0, 0.05, 0.01, '#f1faee', 0, y - 0.03, s * 0.42); }
      const r = rng(19);
      for (const y of [0.175, 0.575, 0.975, 1.375]) for (const s of [-1, 1]) {
        let x = -0.95;
        const kind = Math.floor(r() * 3), c0 = Math.floor(r() * PROD.length);
        while (x < 0.9) {
          const c = PROD[(c0 + Math.floor(r() * 3)) % PROD.length];
          if (kind === 0) { k.box(0.1, 0.24, 0.16, c, x + 0.05, y, s * 0.22); k.box(0.1, 0.06, 0.161, '#ffffff', x + 0.05, y + 0.14, s * 0.22); x += 0.115; }
          else if (kind === 1) { k.cyl(0.035, 0.035, 0.12, c, x + 0.04, y, s * 0.15, 10); k.cyl(0.035, 0.035, 0.12, c, x + 0.04, y, s * 0.3, 10); x += 0.085; }
          else { k.cyl(0.04, 0.045, 0.22, c, x + 0.045, y, s * 0.22, 10); k.cyl(0.015, 0.02, 0.06, '#f1faee', x + 0.045, y + 0.22, s * 0.22, 8); x += 0.1; }
        }
      }
    }, 0.55);
    return g;
  },
});
def('produce-stand', {
  label: 'Banca de hortifrúti', category: 'Mercado', icon: '🍎', collider: 'box',
  build: () => { const g = grp(); WM(g, 'produce-wood', (add, k) => { k.box(1.6, 0.6, 1.0, '#7d5a3c', 0, 0, 0); for (let i = 0; i < 3; i++) k.box(0.48, 0.12, 0.85, '#a8784a', -0.53 + i * 0.53, 0.62, 0.05, 0, -0.18); }); CM(g, 'produce-fruit', (add, k) => { const fr = [['#d62828', 0.05], ['#f77f00', 0.055], ['#90be6d', 0.05], ['#ffd60a', 0.045], ['#6a040f', 0.04], ['#2d6a4f', 0.06]]; const r = rng(4); for (let i = 0; i < 3; i++) { const [c, rad] = fr[(i * 2 + 1) % fr.length]; for (let a = 0; a < 6; a++) for (let b = 0; b < 4; b++) k.sph(rad, c, -0.73 + i * 0.53 + a * 0.075 + (r() - 0.5) * 0.02, 0.76 + b * 0.025 + (r() < 0.3 ? 0.04 : 0), -0.25 + b * 0.17 + (r() - 0.5) * 0.03, 1, 0.95, 1, 8, 6); } }, 0.45); return g; },
});
def('checkout-counter', {
  label: 'Caixa (checkout)', category: 'Mercado', icon: '💳', collider: 'box', interact: { type: 'shop', state: 'closed', shop: { kind: 'market' } },
  build: () => { const g = grp(); CM(g, 'checkout', (add, k) => { k.box(1.8, 0.85, 0.8, '#3a3f47', 0, 0, 0); k.box(1.2, 0.03, 0.5, '#1a1a1a', -0.3, 0.85, 0.05); k.box(0.05, 0.08, 0.5, '#c9ced6', -0.9, 0.85, 0.05); k.box(0.3, 0.12, 0.3, '#2a2c30', 0.6, 0.85, -0.15); k.box(0.28, 0.2, 0.03, '#1d1f22', 0.6, 1.1, -0.2, 0, -0.3); k.box(0.12, 0.03, 0.2, '#c9ced6', 0.4, 0.87, 0.2); k.cyl(0.02, 0.02, 0.9, '#c9ced6', 0.85, 0.85, -0.35, 8); k.box(0.2, 0.15, 0.03, '#e63946', 0.85, 1.75, -0.35); }, 0.5); M(g, plane(0.24, 0.16), glow('#7fd0ff', 1.2, '#102030'), 0.6, 1.2, -0.18, -0.3); return g; },
});
def('shopping-cart', {
  label: 'Carrinho de compras', category: 'Mercado', icon: '🛒', collider: 'none',
  build: () => { const g = grp(); CM(g, 'cart', (add, k) => { const c = '#c9ced6'; for (const z of [-0.35, 0.35]) for (const x of [-0.25, 0.25]) { k.sph(0.04, '#222', x, 0.04, z); k.rod([x, 0.06, z], [x, 0.35, z * 0.9], 0.01, c); } for (let i = 0; i <= 6; i++) { const z = -0.4 + i * 0.13; k.rod([-0.28, 0.4, z], [-0.3, 0.85, z * 1.05], 0.006, c); k.rod([0.28, 0.4, z], [0.3, 0.85, z * 1.05], 0.006, c); } for (const y of [0.4, 0.62, 0.85]) { k.rod([-0.3, y, -0.42], [0.3, y, -0.42], 0.007, c); k.rod([-0.3, y, 0.42], [0.3, y, 0.42], 0.007, c); k.rod([-0.3, y, -0.42], [-0.3, y, 0.42], 0.007, c); k.rod([0.3, y, -0.42], [0.3, y, 0.42], 0.007, c); } k.rod([-0.3, 1.0, 0.55], [0.3, 1.0, 0.55], 0.015, '#e63946'); k.rod([-0.3, 0.85, 0.42], [-0.3, 1.0, 0.55], 0.008, c); k.rod([0.3, 0.85, 0.42], [0.3, 1.0, 0.55], 0.008, c); }, 0.35, 0.8); return g; },
});

// ======================== SHOPPING, LOJAS E CABELEIREIRO
def('mall-fountain', {
  label: 'Fonte', category: 'Shopping', icon: '⛲', collider: 'box',
  ownBox: true, segments: (e, root) => basinSegments(e, root, { rimR: 1.425, rimTop: 0.45, colR: 0.62, colTop: 2.13 }), // V9 (2.2b)
  build: () => { const g = grp(); CM(g, 'fountain', (add, k) => { k.lathe([[0, 0], [1.5, 0], [1.5, 0.45], [1.35, 0.45], [1.35, 0.1], [0, 0.1]], '#d9d4c8', 0, 0, 0, 32); k.cyl(0.18, 0.25, 0.9, '#d9d4c8', 0, 0.1, 0, 16); k.lathe([[0, 0], [0.6, 0.05], [0.62, 0.15], [0.55, 0.15], [0, 0.08]], '#d9d4c8', 0, 1.0, 0, 24); k.cyl(0.05, 0.08, 0.35, '#d9d4c8', 0, 1.15, 0, 10); }, 0.6); M(g, cyl(1.34, 1.34, 0.02, 32), mat('fountainwater', () => new THREE.MeshStandardMaterial({ color: '#2f8fb0', roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.8, emissive: new THREE.Color('#0a3550'), emissiveIntensity: 0.6 })), 0, 0.36, 0); M(g, cyl(0.54, 0.54, 0.02, 24), mat('fountainwater'), 0, 1.13, 0); M(g, geo('jet', () => new THREE.ConeGeometry(0.12, 0.6, 10, 1, true)), mat('jetm', () => new THREE.MeshStandardMaterial({ color: '#cfefff', transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false })), 0, 1.75, 0, PI);
    // V8 (6.2/7, P7): luz própria — refletores submersos na bacia (anel de lâmpadas ciano sob a água) e na taça de cima + gota brilhante no jato (emissivo HDR do glowKit: 1 malha, sem programa novo; a luz de verdade é a entidade 'Luz da fonte' que o shopping cria)
    GM(g, 'fountain-glow', (add, k) => { for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; k.sph(0.075, '#7fe8ff', Math.cos(a) * 1.27, 0.27, Math.sin(a) * 1.27, 1, 0.55, 1, 8, 6); } for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; k.sph(0.05, '#9ff0ff', Math.cos(a) * 0.46, 1.1, Math.sin(a) * 0.46, 1, 0.55, 1, 8, 6); } k.sph(0.07, '#d8f8ff', 0, 2.06, 0, 1, 1, 1, 8, 6); }, 5);
    return g; },
});
def('kiosk', {
  label: 'Quiosque', category: 'Shopping', icon: '🏪', collider: 'box', interact: { type: 'shop', state: 'closed', shop: { kind: 'snacks' } },
  build: () => { const g = grp(); CM(g, 'kiosk', (add, k) => { k.box(2.0, 1.0, 1.2, '#f4a261', 0, 0, 0); k.box(2.1, 0.05, 1.3, '#3a3f47', 0, 1.0, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(0.03, 0.03, 1.3, '#c9ced6', sx * 0.95, 1.05, sz * 0.55, 8); k.box(2.3, 0.1, 1.5, '#e63946', 0, 2.35, 0); k.box(2.0, 0.3, 0.05, '#ffffff', 0, 2.0, 0.65); for (let i = 0; i < 6; i++) k.cyl(0.04, 0.04, 0.16, PROD[i], -0.6 + i * 0.24, 1.05, 0.3, 10); }, 0.55); const tex = ctex('kiosksign', 256, 48, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); c.fillStyle = '#e63946'; c.font = 'bold 34px sans-serif'; c.textAlign = 'center'; c.fillText('LANCHES', w / 2, 36); }); M(g, plane(1.9, 0.28), mat('kiosksignm', () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.6 })), 0, 2.15, 0.68); return g; },
});
def('store-sign', {
  label: 'Letreiro de loja', category: 'Shopping', icon: '🪧', collider: 'none', defaults: { text: 'LOJA', color: '#e63946', bg: '#1d1f22' },
  build: p => {
    const g = grp();
    const text = String(p.text || 'LOJA').slice(0, 24), color = p.color || '#e63946', bg = p.bg || '#1d1f22', font = p.font || '';
    M(g, box(2.0, 0.45, 0.08), std(bg, 0.5, 0.3), 0, 2.45, 0.04);
    const tex = ctex(`sign:${text}:${color}:${bg}:${font}`, 512, 112, (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = color; c.font = `bold ${text.length > 12 ? 52 : 72}px ${signFont(font, 'sans-serif')}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = color; c.shadowBlur = 18; c.fillText(text, w / 2, h / 2 + 4, w - 16); });
    M(g, plane(1.94, 0.42), mat(`signm:${text}:${color}:${bg}:${font}`, () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 1.1, roughness: 0.5 })), 0, 2.45, 0.082);
    return g;
  },
});
def('clothes-rack', {
  label: 'Arara de roupas', category: 'Lojas', icon: '👕', collider: 'box',
  build: () => { const g = grp(); CM(g, 'crack', (add, k) => { for (const x of [-0.65, 0.65]) { k.cyl(0.015, 0.015, 1.5, '#c9ced6', x, 0.04, 0, 8); k.box(0.04, 0.03, 0.55, '#8a8f96', x, 0.02, 0); } k.rod([-0.65, 1.52, 0], [0.65, 1.52, 0], 0.014, '#c9ced6'); const r = rng(55); for (let x = -0.58; x < 0.6; x += 0.07) { const c = CLOTH[Math.floor(r() * CLOTH.length)], len = 0.55 + r() * 0.35; k.box(0.025, len, 0.42, c, x, 1.48 - len, 0); k.box(0.012, 0.04, 0.32, '#8a8f96', x, 1.46, 0); } }, 0.85, 0.05); return g; },
});
def('shoe-shelf', {
  label: 'Prateleira de sapatos', category: 'Lojas', icon: '👟', collider: 'box',
  build: () => { const g = grp(); WM(g, 'shoeshelf', (add, k) => { k.box(1.2, 1.8, 0.03, '#d9cdb8', 0, 0, -0.18); for (const x of [-0.59, 0.59]) k.box(0.03, 1.8, 0.4, '#d9cdb8', x, 0, 0); for (const y of [0.05, 0.42, 0.79, 1.16, 1.53]) k.box(1.16, 0.025, 0.38, '#e8dcc6', 0, y, 0, 0, 0.1); }); CM(g, 'shoes', (add, k) => { const r = rng(6); for (const y of [0.08, 0.45, 0.82, 1.19, 1.56]) for (let i = 0; i < 3; i++) { const c = ['#1d1d1d', '#ffffff', '#b8322a', '#8b5a2b', '#1d3557', '#e9c46a'][Math.floor(r() * 6)]; for (const dx of [-0.05, 0.05]) { k.box(0.08, 0.06, 0.24, c, -0.38 + i * 0.38 + dx, y, 0.02); k.box(0.07, 0.06, 0.08, c, -0.38 + i * 0.38 + dx, y + 0.05, -0.06); } } }, 0.6); return g; },
});
def('fitting-room', {
  label: 'Provador', category: 'Lojas', icon: '🚪', collider: 'box',
  build: () => { const g = grp(); CM(g, 'fitroom', (add, k) => { k.box(1.2, 2.2, 0.05, '#f1ece2', 0, 0, -0.58); k.box(0.05, 2.2, 1.2, '#f1ece2', -0.58, 0, 0); k.box(0.05, 2.2, 1.2, '#f1ece2', 0.58, 0, 0); k.rod([-0.58, 2.1, 0.58], [0.58, 2.1, 0.58], 0.015, '#c9a227'); k.box(0.4, 0.04, 0.3, '#8a6440', 0, 0.45, -0.4); k.box(0.5, 1.2, 0.01, '#cfd6dc', 0, 0.7, -0.55); }, 0.6); const cg = geo('fitcurt', () => { const gg = new THREE.PlaneGeometry(0.9, 1.9, 24, 1); const pa = gg.attributes.position; for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.sin(pa.getX(i) * 22) * 0.035); gg.computeVertexNormals(); return gg; }); M(g, cg, std('#7a1f24', 0.95, 0, { side: THREE.DoubleSide }), 0.12, 1.12, 0.58); return g; },
});
def('jewelry-case', {
  label: 'Vitrine de joias', category: 'Lojas', icon: '💍', collider: 'box', interact: { type: 'shop', state: 'closed', shop: { kind: 'accessories' } },
  build: () => { const g = grp(); CM(g, 'jewel', (add, k) => { k.box(1.6, 0.85, 0.7, '#1d1f22', 0, 0, 0); k.box(1.5, 0.02, 0.6, '#2b1b3a', 0, 0.86, 0); const r = rng(12); for (let i = 0; i < 9; i++) { const x = -0.6 + (i % 5) * 0.3, z = i < 5 ? -0.12 : 0.15; k.box(0.12, 0.06, 0.1, '#f1ece2', x, 0.87, z); r() < 0.5 ? k.torus(0.025, 0.006, '#d8a93c', x, 0.95, z, 0) : k.sph(0.02, ['#e63946', '#3a86ff', '#90be6d', '#ffffff'][i % 4], x, 0.95, z); } for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.02, 0.3, 0.02, '#c9a227', sx * 0.79, 0.85, sz * 0.34); }, 0.3, 0.6); M(g, box(1.58, 0.3, 0.68), glass('#e8f4ff', 0.15), 0, 1.0, 0); M(g, plane(1.5, 0.03), glow('#fff4d8', 2.5, '#ffffff'), 0, 1.14, -0.3, PI / 2); return g; },
});
def('weapon-display', {
  label: 'Vitrine de armas', category: 'Lojas', icon: '🔫', collider: 'box', interact: { type: 'shop', state: 'closed', shop: { kind: 'weapons' } },
  build: () => { const g = grp(); CM(g, 'wdisp', (add, k) => { k.box(1.6, 0.85, 0.7, '#2b2f36', 0, 0, 0); k.box(1.5, 0.02, 0.6, '#3a5a40', 0, 0.86, 0); for (let i = 0; i < 3; i++) { const x = -0.5 + i * 0.5; k.box(0.22, 0.03, 0.05, '#1a1a1a', x, 0.88, -0.1); k.box(0.05, 0.1, 0.03, '#1a1a1a', x - 0.06, 0.86, -0.06, 0, 0.3); k.box(0.28, 0.008, 0.035, '#c9ced6', x, 0.88, 0.15); k.box(0.08, 0.02, 0.03, '#3a2a1a', x - 0.17, 0.88, 0.15); } }, 0.4, 0.6); M(g, box(1.58, 0.3, 0.68), glass('#e8f4ff', 0.15), 0, 1.0, 0); return g; },
});
def('shop-counter', {
  label: 'Balcão da loja (vendedor)', category: 'Lojas', icon: '🛍️', collider: 'box', interact: { type: 'shop', state: 'closed', shop: { kind: 'general' } },
  build: () => { const g = grp(); WM(g, 'shopcounter', (add, k) => { k.box(1.8, 0.95, 0.75, '#8a6440', 0, 0, 0); k.box(1.9, 0.05, 0.82, '#5a3d26', 0, 0.95, 0); for (let i = 0; i < 4; i++) k.box(0.36, 0.7, 0.01, '#9a7450', -0.66 + i * 0.44, 0.12, 0.376); }); CM(g, 'shopcounter-top', (add, k) => { k.box(0.32, 0.15, 0.28, '#2b2f36', 0.55, 1.0, -0.1); k.box(0.3, 0.06, 0.2, '#1d1f22', 0.55, 1.15, -0.18, 0, -0.5); k.sph(0.045, '#c9a227', -0.6, 1.02, 0.15, 1, 0.6, 1); k.cyl(0.008, 0.008, 0.03, '#c9a227', -0.6, 1.05, 0.15, 6); k.box(0.25, 0.004, 0.18, '#f1e9d2', -0.1, 1.0, 0.1, 0.2); }, 0.4, 0.4); return g; },
});
def('barber-chair', {
  label: 'Cadeira de barbeiro', category: 'Cabeleireiro', icon: '💈', collider: 'box', interact: { type: 'shop', state: 'closed', shop: { kind: 'barber' } },
  build: () => { const g = grp(); CM(g, 'barberchair', (add, k) => { k.cyl(0.3, 0.32, 0.06, '#c9ced6', 0, 0, 0, 20); k.cyl(0.07, 0.09, 0.38, '#c9ced6', 0, 0.06, 0, 12); k.box(0.62, 0.14, 0.6, '#8c1c2c', 0, 0.44, 0.02); k.box(0.62, 0.7, 0.14, '#8c1c2c', 0, 0.5, -0.27, 0, -0.18); k.box(0.28, 0.16, 0.1, '#8c1c2c', 0, 1.23, -0.38, 0, -0.2); for (const x of [-0.33, 0.33]) { k.box(0.08, 0.05, 0.5, '#2a2a2a', x, 0.7, 0.02); k.box(0.04, 0.2, 0.04, '#c9ced6', x, 0.5, 0.2); } k.box(0.4, 0.04, 0.2, '#c9ced6', 0, 0.2, 0.42, 0, 0.5); }, 0.35, 0.25); return g; },
});
def('barber-station', {
  label: 'Bancada com espelho', category: 'Cabeleireiro', icon: '🪞', collider: 'box',
  build: () => { const g = grp(); CM(g, 'barberst', (add, k) => { k.box(1.2, 0.85, 0.4, '#2b2f36', 0, 0, 0); k.box(1.24, 0.04, 0.44, '#e9ecef', 0, 0.85, 0); k.box(1.1, 1.0, 0.04, '#c9a227', 0, 1.05, -0.18); const r = rng(21); for (let i = 0; i < 6; i++) k.cyl(0.03, 0.03, 0.12 + r() * 0.1, PROD[i + 4], -0.45 + i * 0.18, 0.89, -0.05, 10); k.box(0.2, 0.02, 0.06, '#1d1d1d', 0.3, 0.9, 0.12); k.box(0.12, 0.05, 0.08, '#e63946', -0.25, 0.89, 0.12); }, 0.4, 0.3); M(g, plane(1.0, 0.9), mat('mirror', () => new THREE.MeshStandardMaterial({ color: '#dfe7ee', roughness: 0.04, metalness: 1 })), 0, 1.55, -0.155); return g; },
});
def('hair-wash', {
  label: 'Lavatório de cabelo', category: 'Cabeleireiro', icon: '🚿', collider: 'box',
  build: () => { const g = grp(); CM(g, 'hairwash', (add, k) => { k.box(0.6, 0.85, 0.4, '#1d1f22', 0, 0, -0.4); k.lathe([[0, 0], [0.25, 0.02], [0.28, 0.16], [0.24, 0.16], [0, 0.04]], '#f5f5f2', 0, 0.85, -0.42, 18); k.cyl(0.01, 0.01, 0.2, '#c9ced6', 0, 1.0, -0.6, 6); k.box(0.6, 0.12, 0.6, '#1d1f22', 0, 0.42, 0.15); k.box(0.6, 0.5, 0.1, '#1d1f22', 0, 0.5, -0.12, 0, 0.5); for (const x of [-0.25, 0.25]) k.box(0.06, 0.42, 0.06, '#c9ced6', x, 0, 0.35); }, 0.3, 0.2); return g; },
});
def('barber-pole', {
  label: 'Poste de barbearia', category: 'Cabeleireiro', icon: '💈', collider: 'none',
  build: () => { const g = grp(); const tex = ctex('barberpole', 64, 256, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); for (let i = -4; i < 12; i++) { c.fillStyle = i % 2 ? '#d62828' : '#1d3557'; c.beginPath(); c.moveTo(0, i * 32); c.lineTo(w, i * 32 + 48); c.lineTo(w, i * 32 + 64); c.lineTo(0, i * 32 + 16); c.fill(); } }, { repeat: [1, 1] }); const m = mat('barberpolem', () => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.35, roughness: 0.3 })); const pole = M(g, cyl(0.07, 0.07, 0.6, 16), m, 0, 1.9, 0.12); pole.userData.part = true; CM(g, 'barberpole-caps', (add, k) => { k.sph(0.08, '#c9ced6', 0, 2.22, 0.12); k.cyl(0.08, 0.08, 0.04, '#c9ced6', 0, 1.58, 0.12, 16); k.box(0.04, 0.04, 0.12, '#c9ced6', 0, 1.9, 0.06); }, 0.3, 0.8); g.userData.animated = true; return { object: g, tick: dt => { pole.rotation.y += dt * 1.5; } }; },
});

// ======================== RESTAURANTES
const CLOTHS = { italian: 'checker', mexican: 'stripes', brazilian: '#2a9d4b', chinese: '#b3141f', modern: '#f4f1ea', arab: '#6a1b3a', japanese: '#3a2a1a', medieval: '#c9b48a' };
const clothTex = style => ctex('cloth:' + style, 128, 128, (c, w, h) => {
  if (style === 'checker') { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { c.fillStyle = (i + j) % 2 ? '#c1121f' : '#f8f4ec'; c.fillRect(i * 16, j * 16, 16, 16); } }
  else { const cols = ['#e63946', '#f1c453', '#2a9d8f', '#f77f00', '#6a4c93', '#ff006e', '#90be6d']; for (let i = 0; i < 16; i++) { c.fillStyle = cols[i % cols.length]; c.fillRect(0, i * 8, w, 8); } }
});
def('restaurant-table', {
  label: 'Mesa de restaurante', category: 'Restaurante', icon: '🍽️', collider: 'box', defaults: { style: 'modern' },
  build: p => {
    const g = grp(); const st = p.style || 'modern'; const cl = CLOTHS[st] || '#f4f1ea';
    WM(g, 'rtable', (add, k) => { k.box(1.2, 0.04, 0.8, '#6b4a2e', 0, 0.72, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.05, 0.72, 0.05, '#5a3d26', sx * 0.54, 0, sz * 0.34); });
    const clothM = cl.startsWith('#') ? std(cl, 0.95) : mat('clothm:' + cl, () => new THREE.MeshStandardMaterial({ map: clothTex(cl), roughness: 0.95 }));
    M(g, geo('tcloth', () => { const gg = new THREE.BoxGeometry(1.26, 0.2, 0.86, 1, 1, 1); gg.translate(0, -0.08, 0); return gg; }), clothM, 0, 0.77, 0);
    // V6 (2): set:false = mesa sem a louça/vela de enfeite (o gerador serve pratos de verdade no centro — antes a vela
    // atravessava a pizza e os pratos se sobrepunham)
    if (p.set !== false) {
      CM(g, 'rtable-set', (add, k) => { for (const z of [-0.25, 0.25]) for (const x of [-0.3, 0.3]) { k.cyl(0.13, 0.11, 0.015, '#f8f8f4', x, 0.79, z, 20); k.box(0.015, 0.004, 0.16, '#c9ced6', x + 0.17, 0.79, z); k.cyl(0.03, 0.025, 0.12, '#eaf6fb', x - 0.12, 0.79, z * 0.6, 10); } k.cyl(0.03, 0.03, 0.1, '#f1e9d2', 0, 0.79, 0, 10); k.cyl(0.008, 0.008, 0.03, '#2a1a10', 0, 0.89, 0, 6); }, 0.35);
      M(g, sph(0.02, 6, 6), glow('#ffb347', 3, '#ffe0a0'), 0, 0.92, 0);
    }
    return g;
  },
});
def('round-table', {
  label: 'Mesa redonda (giratória)', category: 'Restaurante', icon: '🥢', collider: 'box', defaults: { style: 'chinese' },
  build: p => { const g = grp(); const cl = CLOTHS[p.style] || '#b3141f'; WM(g, 'roundt', (add, k) => { k.cyl(0.8, 0.8, 0.04, '#5a3d26', 0, 0.72, 0, 32); k.cyl(0.1, 0.12, 0.72, '#4a3220', 0, 0, 0, 12); k.cyl(0.4, 0.45, 0.03, '#4a3220', 0, 0, 0, 20); }); M(g, cyl(0.82, 0.86, 0.14, 32, true), std(cl, 0.95, 0, { side: THREE.DoubleSide }), 0, 0.69, 0); M(g, cyl(0.82, 0.82, 0.01, 32), std(cl, 0.95), 0, 0.765, 0); const set = p.set !== false; CM(g, 'roundt-set' + (set ? '' : '-sem'), (add, k) => { k.cyl(0.38, 0.38, 0.02, '#3a2416', 0, 0.77, 0, 28); for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; k.cyl(0.11, 0.09, 0.015, '#f8f8f4', Math.cos(a) * 0.62, 0.77, Math.sin(a) * 0.62, 16); k.rod([Math.cos(a) * 0.6 + 0.12, 0.79, Math.sin(a) * 0.6], [Math.cos(a) * 0.6 + 0.14, 0.79, Math.sin(a) * 0.6 + 0.2], 0.004, '#c9a227'); } if (set) for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.lathe([[0, 0], [0.08, 0.01], [0.1, 0.06], [0.0, 0.05]], ['#f8f8f4', '#2a6fb0', '#f8f8f4'][i], Math.cos(a) * 0.2, 0.79, Math.sin(a) * 0.2, 14); k.sph(0.07, ['#e76f51', '#90be6d', '#f4a261'][i], Math.cos(a) * 0.2, 0.84, Math.sin(a) * 0.2, 1, 0.4, 1); } }, 0.4); return g; }, // V6 (2): set:false = sem as 3 tigelas de enfeite no giratório (o gerador serve pratos de verdade ali)
});
def('low-table', {
  label: 'Mesa baixa', category: 'Restaurante', icon: '🫖', collider: 'box', defaults: { style: 'japanese' },
  build: p => { const g = grp(); const arab = p.style === 'arab'; WM(g, 'lowt' + (arab ? 'a' : 'j'), (add, k) => { if (arab) { k.cyl(0.55, 0.55, 0.03, '#c9a227', 0, 0.38, 0, 24); k.cyl(0.4, 0.4, 0.36, '#6b4a2e', 0, 0, 0, 8); } else { k.box(1.4, 0.05, 0.9, '#3a2416', 0, 0.33, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.08, 0.33, 0.08, '#2a1a10', sx * 0.62, 0, sz * 0.38); } }); if (p.set !== false) CM(g, 'lowt-set' + (arab ? 'a' : 'j'), (add, k) => { if (arab) { k.lathe([[0, 0], [0.07, 0.02], [0.08, 0.1], [0.04, 0.16], [0.05, 0.2], [0, 0.22]], '#c9a227', 0, 0.41, 0, 14); for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + 0.4; k.cyl(0.025, 0.02, 0.06, '#d8f0e8', Math.cos(a) * 0.25, 0.41, Math.sin(a) * 0.25, 8); } k.cyl(0.15, 0.13, 0.02, '#e9c46a', 0.25, 0.41, -0.25, 16); } else { for (const x of [-0.4, 0.4]) { k.box(0.3, 0.015, 0.2, '#1d1d1d', x, 0.385, 0); k.box(0.012, 0.012, 0.2, '#c9a227', x + 0.2, 0.4, 0); k.cyl(0.04, 0.035, 0.06, '#f1ece2', x, 0.385, 0.25, 10); } k.cyl(0.06, 0.05, 0.12, '#3a5a40', 0, 0.385, -0.25, 12); } }, 0.45); return g; },
});
def('floor-cushion', { label: 'Almofada de chão', category: 'Restaurante', icon: '🟥', collider: 'none', defaults: { color: '#7a1f24' }, build: p => { const g = grp(); M(g, geo('cushion', () => { const gg = new THREE.SphereGeometry(0.28, 16, 8); gg.scale(1, 0.22, 1); gg.translate(0, 0.06, 0); return gg; }), std(p.color || '#7a1f24', 0.9), 0, 0, 0); M(g, sph(0.03, 8, 6), std('#c9a227', 0.4, 0.8), 0, 0.12, 0); return g; } });
def('paper-lantern', { label: 'Lanterna de papel', category: 'Restaurante', icon: '🏮', collider: 'none', defaults: { color: '#d62828' }, build: p => { const g = grp(); const c = p.color || '#d62828'; M(g, cyl(0.004, 0.004, 0.4, 4), std('#1d1d1d', 0.6), 0, 2.75, 0); M(g, geo('lanternbody', () => { const gg = new THREE.SphereGeometry(0.22, 18, 12); gg.scale(1, 1.25, 1); return gg; }), glow(c, 1.4, c), 0, 2.32, 0); CM(g, 'lanterncaps', (add, k) => { k.cyl(0.09, 0.09, 0.05, '#1d1d1d', 0, 2.56, 0, 12); k.cyl(0.09, 0.09, 0.05, '#1d1d1d', 0, 2.03, 0, 12); k.cyl(0.006, 0.006, 0.15, '#f1c453', 0, 1.88, 0, 4); }, 0.6); return g; } });
def('sushi-bar', {
  label: 'Balcão de sushi', category: 'Restaurante', icon: '🍣', collider: 'box',
  build: () => { const g = grp(); WM(g, 'sushibar', (add, k) => { k.box(3.0, 1.0, 0.9, '#c8a576', 0, 0, 0); k.box(3.1, 0.06, 1.0, '#e8d5b0', 0, 1.0, 0); for (let i = 0; i < 6; i++) k.box(0.48, 0.85, 0.01, '#a8784a', -1.25 + i * 0.5, 0.08, 0.455); }); CM(g, 'sushibar-fish', (add, k) => { k.box(2.6, 0.02, 0.3, '#f1faee', 0, 1.06, -0.25); const fish = ['#ff7f50', '#e63946', '#f4a261', '#ffffff', '#ff9f80']; for (let i = 0; i < 10; i++) { k.box(0.18, 0.05, 0.12, fish[i % fish.length], -1.2 + i * 0.27, 1.08, -0.25); k.box(0.18, 0.004, 0.04, '#ffffff', -1.2 + i * 0.27, 1.13, -0.25); } for (let i = 0; i < 4; i++) { k.box(0.25, 0.02, 0.18, '#1d1d1d', -1.0 + i * 0.7, 1.06, 0.25); for (let j = 0; j < 3; j++) { k.cyl(0.03, 0.03, 0.035, '#1b2a1b', -1.06 + i * 0.7 + j * 0.06, 1.08, 0.25, 10); k.cyl(0.024, 0.024, 0.037, '#f8f8f0', -1.06 + i * 0.7 + j * 0.06, 1.08, 0.25, 10); k.sph(0.012, '#ff7f50', -1.06 + i * 0.7 + j * 0.06, 1.12, 0.25); } } }, 0.4); M(g, box(2.7, 0.22, 0.34), glass('#eaf6ff', 0.16), 0, 1.18, -0.25); return g; },
});
def('pizza-oven', {
  label: 'Forno de pizza a lenha', category: 'Restaurante', icon: '🍕', collider: 'box',
  build: () => { const g = grp(); const brick = mat('brickv', () => { const m = surfaceMaterial('brick', { repeat: [1, 1] }); m.vertexColors = true; return m; }); M(g, colored('pizzaoven', (add, k) => { k.box(1.6, 0.9, 1.4, '#b5634a', 0, 0, 0); add(new THREE.SphereGeometry(0.75, 20, 12, 0, PI * 2, 0, PI / 2), '#c4704f', 0, 0.9, -0.05); k.cyl(0.14, 0.16, 0.9, '#8a4a36', 0, 1.4, -0.35, 12); k.box(0.7, 0.45, 0.2, '#9a5a40', 0, 0.9, 0.62); }), brick); CM(g, 'pizzaoven-mouth', (add, k) => { k.box(0.5, 0.32, 0.06, '#1a0d08', 0, 0.94, 0.7); k.box(0.12, 0.02, 0.9, '#6b4a2e', 0.55, 0.9, 0.3); for (let i = 0; i < 5; i++) k.cyl(0.04, 0.04, 0.4, '#5a3d26', -0.6 + i * 0.09, 0.05, 0.75, 8, 0, PI / 2); }, 0.8); M(g, plane(0.42, 0.24), glow('#ff6a1a', 2.5, '#300a02'), 0, 1.06, 0.735); return g; },
});
def('wine-rack', {
  label: 'Adega de vinhos', category: 'Restaurante', icon: '🍷', collider: 'box',
  build: () => { const g = grp(); WM(g, 'winerack', (add, k) => { k.box(1.2, 2.0, 0.04, '#4a3220', 0, 0, -0.18); for (const x of [-0.58, 0.58]) k.box(0.04, 2.0, 0.4, '#5a3d26', x, 0, 0); for (let i = 0; i <= 6; i++) k.box(1.16, 0.025, 0.4, '#6b4a2e', 0, 0.05 + i * 0.3, 0); }); CM(g, 'winebottles', (add, k) => { const c = ['#2a0a12', '#1b3a1b', '#3a0a1a', '#0e2a1a']; for (let r = 0; r < 6; r++) for (let i = 0; i < 6; i++) { const x = -0.45 + i * 0.18, y = 0.18 + r * 0.3; k.cyl(0.035, 0.035, 0.28, c[(r + i) % 4], x, y, 0, 10, PI / 2); k.cyl(0.036, 0.036, 0.04, '#c9a227', x, y, 0.16, 10, PI / 2); } }, 0.2, 0.2); return g; },
});
def('churrasqueira', {
  label: 'Churrasqueira', category: 'Restaurante', icon: '🔥', collider: 'box',
  build: () => { const g = grp(); M(g, colored('churras', (add, k) => { k.box(1.8, 0.85, 0.8, '#b5634a', 0, 0, 0); k.box(1.8, 0.9, 0.1, '#a85a40', 0, 0.85, -0.35); k.box(0.1, 0.5, 0.8, '#a85a40', -0.85, 0.85, 0); k.box(0.1, 0.5, 0.8, '#a85a40', 0.85, 0.85, 0); k.box(0.7, 0.7, 0.6, '#9a5a40', 0, 1.75, -0.15); }), mat('brickv', () => { const m = surfaceMaterial('brick', { repeat: [1, 1] }); m.vertexColors = true; return m; })); CM(g, 'churras-grill', (add, k) => { k.box(1.6, 0.02, 0.6, '#1d1d1d', 0, 0.86, 0); for (let i = 0; i < 6; i++) { const x = -0.6 + i * 0.24; k.rod([x, 1.25, -0.3], [x, 1.25, 0.45], 0.008, '#c9ced6'); for (let j = 0; j < 4; j++) k.sph(0.045, j % 2 ? '#7a2e1a' : '#9a3a22', x, 1.25, -0.2 + j * 0.13, 1, 1, 1.2); k.box(0.03, 0.06, 0.1, '#3a2a1a', x, 1.22, 0.5); } }, 0.5, 0.2); M(g, plane(1.5, 0.55), glow('#ff4d00', 2.2, '#2a0500'), 0, 0.875, 0, -PI / 2); return g; },
});
def('buffet-counter', {
  label: 'Buffet (comida a quilo)', category: 'Restaurante', icon: '🥘', collider: 'box',
  build: () => { const g = grp(); CM(g, 'buffet', (add, k) => { k.box(2.6, 0.85, 0.9, '#d0d4d9', 0, 0, 0); k.box(2.65, 0.03, 0.95, '#8a8f96', 0, 0.85, 0); k.box(2.6, 0.04, 0.25, '#c9ced6', 0, 0.75, 0.55); const foods = ['#f5f0e1', '#5a2e1a', '#e9c46a', '#90be6d', '#e76f51', '#3a2a20', '#f4a261', '#2d6a4f']; for (let i = 0; i < 8; i++) { const x = -1.1 + (i % 4) * 0.73, z = i < 4 ? -0.18 : 0.2; k.box(0.6, 0.08, 0.32, '#c9ced6', x, 0.82, z); k.box(0.56, 0.03, 0.28, foods[i], x, 0.88, z); } }, 0.4, 0.4); M(g, geo('sneeze', () => { const s = new THREE.PlaneGeometry(2.6, 0.45); s.rotateX(-0.9); return s; }), glass('#eaf6ff', 0.16), 0, 1.25, 0.05); return g; },
});
def('hookah', { label: 'Narguilé', category: 'Restaurante', icon: '💨', collider: 'none', build: () => { const g = grp(); CM(g, 'hookah', (add, k) => { k.lathe([[0, 0], [0.13, 0.02], [0.16, 0.12], [0.12, 0.22], [0.04, 0.26], [0, 0.26]], '#1f6b6b', 0, 0, 0, 16); k.cyl(0.015, 0.02, 0.45, '#c9a227', 0, 0.26, 0, 8); k.lathe([[0, 0], [0.07, 0.0], [0.09, 0.05], [0.04, 0.08], [0, 0.08]], '#b8322a', 0, 0.71, 0, 12); k.lathe([[0, 0], [0.11, 0.0], [0.12, 0.02], [0, 0.02]], '#c9a227', 0, 0.6, 0, 14); k.rod([0.05, 0.4, 0], [0.3, 0.1, 0.1], 0.012, '#3a2a1a'); k.rod([0.3, 0.1, 0.1], [0.45, 0.02, 0.3], 0.012, '#3a2a1a'); }, 0.25, 0.4); return g; } });
def('papel-picado', { label: 'Bandeirinhas (papel picado)', category: 'Restaurante', icon: '🎏', collider: 'none', build: () => { const g = grp(); const cols = ['#e63946', '#f1c453', '#2a9d8f', '#ff006e', '#3a86ff', '#90be6d', '#f77f00']; M(g, colored('picado', (add, k) => { k.rod([-1.25, 2.65, 0], [1.25, 2.65, 0], 0.004, '#f1faee'); for (let i = 0; i < 12; i++) { const x = -1.15 + i * 0.21; const sag = -0.12 * Math.sin(((i + 0.5) / 12) * PI); add(new THREE.PlaneGeometry(0.17, 0.24), cols[i % cols.length], x, 2.52 + sag, 0); } }), mat('picadom', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }))); return g; } });
/** V9 (4.1): cacto de costelas com um braço, espinhos e flor, saindo da terra do vaso (y = 0,26). */
function potCactus(out) {
  const green = '#3f7d3a', ridge = '#5f9c4a', spine = { every: 1, len: 0.016, color: '#e8dcb0' };
  K.ribbed(out, { pts: [[0, 0.255, 0], [0.006, 0.6, 0], [0, 0.95, 0]], r: 0.074, r1: 0.064, ribs: 9, depth: 0.2, segs: 2, color: green, ridge, spines: spine });
  K.ribbed(out, { pts: [[0.04, 0.52, 0], [0.115, 0.53, 0], [0.135, 0.62, 0], [0.135, 0.76, 0]], r: 0.042, r1: 0.038, ribs: 7, depth: 0.2, segs: 1, color: green, ridge, spines: { ...spine, every: 2 } });
  for (let i = 0; i < 6; i++) K.leafStrip(out, { base: [0, 1.0, 0], yaw: i / 6 * PI * 2, el: 0.7, len: 0.062, width: 0.034, droop: 0.2, segs: 2, color: '#ff006e', tip: '#ff8ac0', dark: 0.1 });
}
/** V9 (4.1): bonsai — tronco em S com os galhos e 4 almofadas de raminhos (duas folhinhas viradas para fora cada). */
function bonsaiTree(out) {
  const R = K.prng(12), bark = '#5a3d26';
  const trunk = [[0, 0.825, 0], [0.062, 0.9, 0.012], [0.004, 0.975, 0.022], [0.045, 1.05, 0.004], [0.03, 1.12, 0]];
  K.stem(out, { pts: trunk, r0: 0.026, r1: 0.008, sides: 5, smooth: 10, flare: 0.8, color: bark });
  // [centro, raios, cor]
  const pads = [[[-0.108, 1.1, 0], [0.098, 0.046, 0.082], '#2d6a4f'], [[0.15, 1.07, 0], [0.09, 0.044, 0.076], '#40916c'], [[0.03, 1.152, 0], [0.095, 0.042, 0.078], '#2d6a4f'], [[-0.04, 0.99, 0.045], [0.07, 0.03, 0.056], '#347a58']];
  const from = [trunk[2], trunk[2], trunk[3], trunk[1]];
  pads.forEach(([c, e, color], p) => {
    const under = [c[0], c[1] - e[1] * 0.5, c[2]];
    if (p !== 2) K.stem(out, { pts: K.curve([from[p], [(from[p][0] + under[0]) / 2, Math.max(from[p][1], under[1]) - 0.012, (from[p][2] + under[2]) / 2], under], 4), r0: 0.011, r1: 0.005, sides: 3, color: bark });
    const N = p === 3 ? 30 : 38;
    for (let i = 0; i < N; i++) {
      const y = 1 - 1.45 * (i + 0.5) / N, q = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + p, ca = Math.cos(a), sa = Math.sin(a), k = 0.86 + R() * 0.24;
      const base = [c[0] + ca * q * e[0] * k, c[1] + y * e[1] * k, c[2] + sa * q * e[2] * k];
      const n = K.vec.norm([ca * q / e[0], Math.max(y, 0) / e[1] + 3, sa * q / e[2]]);
      const t = K.vec.norm(K.vec.cross(n, [Math.cos(a * 3.1), 0.2, Math.sin(a * 3.1)]));
      for (const s of [-1, 1]) K.ovalLeaf(out, { base, dir: K.vec.add([t[0] * s, t[1] * s, t[2] * s], [ca * 0.6, 0.15, sa * 0.6]), up: n, len: 0.034 + R() * 0.012, width: 0.022, color: K.shade(color, 0.85 + R() * 0.45 + Math.max(0, y) * 0.35), both: false });
    }
  });
}
def('cactus-pot', { label: 'Cacto em vaso', category: 'Restaurante', icon: '🌵', collider: 'none', build: () => { const g = grp(); CM(g, 'cactuspot', (add, k) => { k.lathe([[0, 0], [0.16, 0], [0.2, 0.25], [0.18, 0.27], [0.165, 0.27], [0.16, 0.24], [0, 0.24]], '#c1532c', 0, 0, 0, 14); addPlants(add, out => { K.soilTop(out, { at: [0, 0.243, 0], r: 0.163, h: 0.024, n: 9, clods: 5, seed: 7 }); potCactus(out); }); }, 0.7); return g; } });
def('bonsai', { label: 'Bonsai', category: 'Restaurante', icon: '🌳', collider: 'none', build: () => { const g = grp(); CM(g, 'bonsai', (add, k) => { k.box(0.4, 0.08, 0.25, '#2b2b2b', 0, 0.75, 0); k.box(0.36, 0.75, 0.2, '#3a2416', 0, 0, 0); addPlants(add, bonsaiTree); }, 0.8); return g; } });
def('noren', { label: 'Noren (cortina da porta)', category: 'Restaurante', icon: '🎌', collider: 'none', build: () => { const g = grp(); M(g, cyl(0.015, 0.015, 1.25, 8), std('#3a2416', 0.6), 0, 2.15, 0.05, 0, 0, PI / 2); const tex = ctex('noren', 256, 160, (c, w, h) => { c.fillStyle = '#1d3557'; c.fillRect(0, 0, w, h); c.fillStyle = '#f1faee'; c.beginPath(); c.arc(w / 2, 70, 34, 0, PI * 2); c.fill(); c.fillStyle = '#1d3557'; c.font = 'bold 40px serif'; c.textAlign = 'center'; c.fillText('食', w / 2, 84); c.fillStyle = '#0e1a2b'; for (let i = 1; i < 4; i++) c.fillRect(i * w / 4 - 2, 40, 4, h); }); M(g, plane(1.2, 0.75), mat('norenm', () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide })), 0, 1.75, 0.06); return g; } });
def('bar-counter', {
  label: 'Balcão do bar', category: 'Restaurante', icon: '🍸', collider: 'box',
  build: () => { const g = grp(); WM(g, 'barcounter', (add, k) => { k.box(2.4, 1.05, 0.65, '#3a2416', 0, 0, 0); k.box(2.5, 0.05, 0.75, '#5a3d26', 0, 1.05, 0.03); }); CM(g, 'barcounter-top', (add, k) => { k.box(2.4, 0.04, 0.04, '#c9a227', 0, 0.2, 0.35); for (let i = 0; i < 5; i++) { k.cyl(0.035, 0.03, 0.1, '#eaf6fb', -0.9 + i * 0.4, 1.1, -0.1, 10); } k.box(0.3, 0.2, 0.25, '#2b2f36', 0.9, 1.1, -0.15); }, 0.3, 0.5); return g; },
});
def('commercial-stove', {
  label: 'Fogão industrial', category: 'Restaurante', icon: '🍳', collider: 'box',
  build: () => { const g = grp(); CM(g, 'cstove', (add, k) => { k.box(1.4, 0.85, 0.8, '#b9bec5', 0, 0, 0); k.box(1.4, 0.03, 0.8, '#2b2b2b', 0, 0.85, 0); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) k.torus(0.1, 0.012, '#1d1d1d', -0.45 + i * 0.45, 0.89, -0.18 + j * 0.36); k.cyl(0.18, 0.16, 0.24, '#8a8f96', -0.45, 0.9, -0.18, 16); k.cyl(0.17, 0.17, 0.02, '#c84a28', -0.45, 1.1, -0.18, 16); k.cyl(0.16, 0.16, 0.06, '#2b2b2b', 0.45, 0.9, 0.18, 16); k.rod([0.6, 0.94, 0.18], [0.85, 0.94, 0.25], 0.015, '#2b2b2b'); for (let i = 0; i < 6; i++) k.cyl(0.025, 0.025, 0.03, '#1d1d1d', -0.6 + i * 0.24, 0.6, 0.41, 8, PI / 2); k.box(1.3, 0.5, 0.02, '#8a8f96', 0, 0.08, 0.4); }, 0.35, 0.7); M(g, geo('stoveflames', () => { const gg = new THREE.TorusGeometry(0.085, 0.012, 4, 16); gg.rotateX(PI / 2); return gg; }), glow('#3a8bff', 3, '#0a1a40'), 0.45, 0.885, -0.18); return g; },
});
def('prep-table', {
  label: 'Bancada inox', category: 'Restaurante', icon: '🔪', collider: 'box',
  build: () => { const g = grp(); CM(g, 'preptable', (add, k) => { k.box(1.6, 0.04, 0.7, '#c9ced6', 0, 0.88, 0); k.box(1.5, 0.03, 0.6, '#b9bec5', 0, 0.25, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.04, 0.88, 0.04, '#b9bec5', sx * 0.75, 0, sz * 0.31); k.box(0.45, 0.03, 0.3, '#e8d5b0', -0.3, 0.92, 0); k.sph(0.05, '#d62828', -0.35, 0.97, 0.05); k.sph(0.045, '#f77f00', -0.2, 0.96, -0.05, 1.6, 0.6, 0.6); k.sph(0.05, '#90be6d', 0.3, 0.97, 0.1); k.box(0.25, 0.008, 0.05, '#e9ecef', -0.3, 0.955, 0.1, 0.4); for (let i = 0; i < 3; i++) k.cyl(0.13, 0.11, 0.08, '#8a8f96', -0.4 + i * 0.4, 0.28, 0, 14); }, 0.3, 0.7); return g; },
});
def('commercial-sink', { label: 'Pia inox', category: 'Restaurante', icon: '🚰', collider: 'box', build: () => { const g = grp(); CM(g, 'csink', (add, k) => { k.box(1.2, 0.85, 0.6, '#b9bec5', 0, 0, 0); k.box(0.5, 0.02, 0.45, '#5b6068', -0.28, 0.85, 0); k.box(0.5, 0.02, 0.45, '#5b6068', 0.28, 0.85, 0); k.box(1.2, 0.3, 0.04, '#c9ced6', 0, 0.85, -0.28); k.rod([0, 0.95, -0.25], [0, 1.25, -0.15], 0.015, '#e6e9ee'); k.rod([0, 1.25, -0.15], [0, 1.15, 0.05], 0.015, '#e6e9ee'); }, 0.25, 0.85); return g; } });
const MENU = { italian: ['Trattoria', ['Margherita  32', 'Carbonara  38', 'Lasanha  42', 'Tiramisù  18']], mexican: ['Cantina', ['Tacos  24', 'Burrito  29', 'Nachos  22', 'Churros  15']], brazilian: ['Restaurante', ['Feijoada  39', 'Picanha  59', 'Moqueca  48', 'Brigadeiro  6']], chinese: ['餐厅 Restaurante', ['Yakisoba  31', 'Dim sum  27', 'Pato laqueado  65', 'Rolinho  12']], japanese: ['寿司 Sushi-ya', ['Combo sushi  55', 'Lámen  36', 'Temaki  22', 'Mochi  12']], arab: ['مطعم Restaurante', ['Kebab  34', 'Homus  19', 'Kibe  9', 'Baklava  14']], medieval: ['Taverna', ['Ensopado  5 po', 'Pão  1 pc', 'Cerveja  2 pp', 'Leitão  20 po']], modern: ['Cardápio', ['Hambúrguer  29', 'Salada  24', 'Fritas  15', 'Refrigerante  7']] };
def('menu-board', { label: 'Cardápio de parede', category: 'Restaurante', icon: '📋', collider: 'none', defaults: { style: 'modern' }, build: p => { const st = MENU[p.style] ? p.style : 'modern'; const [title0, lines0] = MENU[st];
  // V5 (53): título, itens (um por linha), fonte e cor editáveis pelo mestre; vazio = cardápio do estilo
  const title = String(p.title || title0).slice(0, 24), lines = p.text ? String(p.text).replace(/\r/g, '').split('\n').filter(l => l.trim()).map(l => l.slice(0, 26)).slice(0, 4) : lines0, ff = signFont(p.font || '', 'serif'), tc = p.color || '#f1c453';
  const key = p.title || p.text || p.font || p.color ? `menu:${st}:${title}:${lines.join('|')}:${p.font || ''}:${tc}` : 'menu:' + st;
  const g = grp(); M(g, box(1.2, 0.8, 0.04), std('#3a2416', 0.7), 0, 1.75, 0.02); const tex = ctex(key, 384, 256, (c, w, h) => { c.fillStyle = '#1b1b1b'; c.fillRect(0, 0, w, h); c.fillStyle = tc; c.font = `bold 34px ${ff}`; c.textAlign = 'center'; c.fillText(title, w / 2, 44, w - 20); c.textAlign = 'left'; c.fillStyle = '#f1faee'; c.font = `26px ${ff}`; lines.forEach((l, i) => c.fillText('• ' + l, 24, 100 + i * 40, w - 40)); }); M(g, plane(1.12, 0.72), mat(key.replace('menu:', 'menum:'), () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 })), 0, 1.75, 0.042); return g; } });
def('neon-sign', { label: 'Letreiro neon', category: 'Restaurante', icon: '✨', collider: 'none', defaults: { text: 'ABERTO', color: '#ff2fb0' }, build: p => { const g = grp(); const text = String(p.text || 'ABERTO').slice(0, 16), color = p.color || '#ff2fb0', font = p.font || ''; const tex = ctex(`neon:${text}:${color}:${font}`, 512, 128, (c, w, h) => { c.clearRect(0, 0, w, h); c.font = `bold ${text.length > 9 ? 56 : 76}px ${signFont(font, 'sans-serif')}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = color; c.shadowBlur = 24; c.strokeStyle = color; c.lineWidth = 6; c.strokeText(text, w / 2, h / 2, w - 20); c.fillStyle = '#ffffff'; c.shadowBlur = 8; c.fillText(text, w / 2, h / 2, w - 20); }); M(g, plane(1.4, 0.35), mat(`neonm:${text}:${color}:${font}`,() => new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 2, transparent: true, depthWrite: false, roughness: 0.5 })), 0, 2.2, 0.03); return g; } });

// ======================== TERROR
def('broken-furniture', { label: 'Móveis quebrados', category: 'Terror', icon: '🪑', collider: 'box', build: () => { const g = grp(); WM(g, 'brokenf', (add, k) => { k.box(1.2, 0.05, 0.7, '#5a3d26', 0.05, 0.35, 0, 0.2, 0, 0.45); k.box(0.06, 0.7, 0.06, '#4a3220', -0.5, 0, -0.3); k.box(0.06, 0.4, 0.06, '#4a3220', 0.45, 0, 0.25, 0, 0.6, 0.9); k.box(0.45, 0.04, 0.45, '#6b4a2e', -0.3, 0.02, 0.25, 0.7); k.box(0.04, 0.5, 0.04, '#4a3220', 0.2, 0.02, -0.2, 0, 1.2, 1.4); for (let i = 0; i < 5; i++) k.box(0.3, 0.02, 0.05, '#7d5a3c', -0.4 + i * 0.2, 0.01, 0.4 - i * 0.15, i); }); return g; } });
def('debris', { label: 'Escombros', category: 'Terror', icon: '🧱', collider: 'none', build: () => { const g = grp(); CM(g, 'debris', (add, k) => { const r = rng(17); for (let i = 0; i < 16; i++) { const s = 0.06 + r() * 0.16; k.box(s * 1.4, s, s * 1.1, ['#8a8580', '#a39c92', '#6e6862', '#b5634a'][Math.floor(r() * 4)], (r() - 0.5) * 1.4, 0, (r() - 0.5) * 1.4, r() * 6, r() * 0.4, r() * 0.4); } for (let i = 0; i < 4; i++) k.box(0.9, 0.03, 0.1, '#5a3d26', (r() - 0.5) * 0.8, 0.05, (r() - 0.5) * 0.8, r() * 6, 0, (r() - 0.5) * 0.3); k.box(1.4, 0.004, 1.3, '#9a9590', 0, 0, 0); }, 0.95); return g; } });
def('hanging-body', { label: 'Corpo pendurado', category: 'Terror', icon: '🪢', collider: 'none', build: () => { const g = grp(); CM(g, 'hangbody', (add, k) => { k.cyl(0.012, 0.012, 0.8, '#a68a5a', 0, 2.2, 0, 6); k.sph(0.13, '#cfc6b0', 0, 2.05, 0, 0.9, 1.1, 0.9); k.sph(0.2, '#d8d0bc', 0, 1.55, 0, 0.9, 1.9, 0.7, 12, 10); k.sph(0.14, '#d0c8b4', 0, 0.95, 0, 0.8, 2.2, 0.7); for (let i = 0; i < 6; i++) k.torus(0.16, 0.01, '#8a7a5a', 0, 1.2 + i * 0.15, 0, PI / 2); k.sph(0.08, '#7a0f1a', 0.05, 1.45, 0.12, 1, 1.4, 0.3); }, 0.95); return g; } });
const SCARY = ['SAIA', 'ELE ESTÁ AQUI', 'NÃO OLHE', 'SOCORRO', 'FUJA', '7 7 7', 'ELA VÊ VOCÊ'];
def('wall-writing', { label: 'Escrita de sangue', category: 'Terror', icon: '🩸', collider: 'none', defaults: { text: 'SAIA' }, build: p => { const g = grp(); const text = String(p.text || 'SAIA').slice(0, 16), font = p.font || '', bc = p.color || '#6e0a10'; const tex = ctex(`blood:${text}:${font}:${bc}`, 512, 192, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = bc; c.font = `bold ${text.length > 8 ? 54 : 92}px ${signFont(font, '"Brush Script MT", cursive')}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2 - 10, w - 20); for (let i = 0; i < 14; i++) { const x = 60 + Math.random() * (w - 120), y = h / 2 + 10; c.fillRect(x, y, 3 + Math.random() * 3, 20 + Math.random() * 60); } }); M(g, plane(2.0, 0.75), mat('bloodm:' + text, () => new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 })), 0, 1.5, 0.02); return g; } });
def('creepy-doll', { label: 'Boneca macabra', category: 'Terror', icon: '🎎', collider: 'none', holdable: true, build: () => { const g = grp(); CM(g, 'cdoll', (add, k) => { k.sph(0.08, '#f2e6dc', 0, 0.28, 0); k.sph(0.09, '#2a1a10', 0, 0.31, -0.02, 1.05, 1, 1); k.sph(0.018, '#111', -0.03, 0.29, 0.07); k.sph(0.018, '#111', 0.03, 0.29, 0.07); k.cone(0.12, 0.2, '#7a1f24', 0, 0.0, 0, 12); k.box(0.12, 0.03, 0.06, '#f2e6dc', -0.06, 0.02, 0.1, 0.3); k.box(0.12, 0.03, 0.06, '#f2e6dc', 0.06, 0.02, 0.1, -0.3); k.box(0.02, 0.06, 0.004, '#5a0a10', 0.02, 0.22, 0.075); }, 0.6); return g; } });
def('note-paper', { label: 'Bilhete', category: 'Terror', icon: '📃', collider: 'none', holdable: true, build: () => { const g = grp(); M(g, geo('paper', () => { const gg = new THREE.PlaneGeometry(0.21, 0.29, 4, 4); const pa = gg.attributes.position; for (let i = 0; i < pa.count; i++) pa.setZ(i, Math.sin(pa.getX(i) * 20) * 0.006); gg.rotateX(-PI / 2); gg.translate(0, 0.006, 0); return gg; }), mat('paperm', () => new THREE.MeshStandardMaterial({ map: ctex('paper', 128, 176, (c, w, h) => { c.fillStyle = '#efe6cf'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(40,30,20,.75)'; c.lineWidth = 2; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(12, 24 + i * 16); for (let x = 12; x < w - 12; x += 6) c.lineTo(x, 24 + i * 16 + Math.sin(x * 0.5 + i) * 2); c.stroke(); } c.fillStyle = 'rgba(110,10,16,.7)'; c.beginPath(); c.arc(w - 30, h - 30, 12, 0, PI * 2); c.fill(); }), roughness: 0.95, side: THREE.DoubleSide })), 0, 0, 0, 0, 0.3); return g; } });
def('key-item', { label: 'Chave', category: 'Terror', icon: '🗝️', collider: 'none', holdable: true, build: () => { const g = grp(); CM(g, 'keyitem', (add, k) => { k.torus(0.035, 0.009, '#d8a93c', 0, 0.012, 0, PI / 2); k.box(0.11, 0.012, 0.014, '#d8a93c', 0.08, 0.006, 0); k.box(0.012, 0.012, 0.03, '#d8a93c', 0.12, 0.006, 0.02); k.box(0.012, 0.012, 0.022, '#d8a93c', 0.095, 0.006, 0.016); }, 0.25, 1); M(g, sph(0.012, 6, 4), glow('#ffd76a', 2.5), 0.0, 0.03, 0); return g; } });
def('boarded-window', { label: 'Janela tapada (tábuas)', category: 'Terror', icon: '🪵', collider: 'none', build: () => { const g = grp(); WM(g, 'boards', (add, k) => { const r = rng(3); for (let i = 0; i < 4; i++) k.box(1.5, 0.16, 0.03, ['#6b4a2e', '#5a3d26', '#7d5a3c'][i % 3], 0, 1.0 + i * 0.32, 0.04, 0, 0, (r() - 0.5) * 0.35); }); return g; } });

// ======================== V8 (2.4a/2.4b): modelos pequenos de itens (ocultos da biblioteca) — inventory/itemModels.js
const ITEM = { category: 'Itens', hidden: true, collider: 'none', holdable: true };
def('item-coins', { ...ITEM, label: 'Moedas', icon: '🪙', defaults: { color: '#e0b040' }, build: p => {
  const g = grp(); const c = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#e0b040';
  CM(g, 'icoins' + c, (add, k) => { const r = rng(5); const L = [[7, 0.062, 0], [4, 0.032, 0.009], [1, 0, 0.018]]; for (const [n, rad, y] of L) for (let i = 0; i < n; i++) { const a = (i / n) * PI * 2 + r(); k.cyl(0.036, 0.036, 0.008, c, Math.cos(a) * rad, y, Math.sin(a) * rad, 10, (r() - 0.5) * 0.25, (r() - 0.5) * 0.25); } }, 0.3, 0.9);
  return g; } });
def('item-gold-bar', { ...ITEM, label: 'Barra de ouro', icon: '🥇', build: () => { const g = grp(); CM(g, 'igbar', (add, k) => { k.box(0.2, 0.05, 0.09, '#e0b040', 0, 0, 0); k.box(0.16, 0.025, 0.06, '#f0c860', 0, 0.05, 0); }, 0.25, 1); return g; } });
def('item-cash', { ...ITEM, label: 'Maço de dinheiro', icon: '💵', build: () => { const g = grp(); CM(g, 'icash', (add, k) => { k.box(0.16, 0.03, 0.07, '#5d8a54', 0, 0, 0); k.box(0.16, 0.03, 0.07, '#6f9b62', 0.01, 0.03, 0.005, 0.1); k.box(0.02, 0.065, 0.072, '#d8d0b0', 0, 0, 0); }, 0.8); return g; } });
def('item-bone', { ...ITEM, label: 'Osso', icon: '🦴', build: () => { const g = grp(); CM(g, 'ibone', (add, k) => { add(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), '#e3dccb', 0, 0.014, 0, 0, 0, PI / 2); for (const x of [-0.15, 0.15]) for (const z of [-0.012, 0.012]) k.sph(0.022, '#e3dccb', x, 0.016, z); }, 0.7); return g; } });
def('item-skull', { ...ITEM, label: 'Crânio', icon: '💀', build: () => { const g = grp(); CM(g, 'iskull', (add, k) => { k.sph(0.07, '#e8e0cc', 0, 0.075, 0, 1, 0.95, 1.1); k.box(0.06, 0.03, 0.05, '#e3dccb', 0, 0.0, 0.045); for (const s of [-1, 1]) k.sph(0.016, '#1a1612', s * 0.03, 0.085, 0.058); }, 0.7); return g; } });
def('item-gem', { ...ITEM, label: 'Gema', icon: '💎', defaults: { color: '#bfe8ff' }, build: p => { const g = grp(); const c = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#bfe8ff'; M(g, geo('igemoct', () => new THREE.OctahedronGeometry(0.05, 0)), std(c, 0.12, 0.3), 0, 0.05, 0, 0, 0.4, 0); return g; } });
def('item-ring', { ...ITEM, label: 'Anel', icon: '💍', build: () => { const g = grp(); CM(g, 'iring', (add, k) => { k.torus(0.022, 0.006, '#e0b040', 0, 0.022, 0, 0, 0); k.sph(0.011, '#d62839', 0, 0.047, 0); }, 0.25, 1); return g; } });
def('item-amulet', { ...ITEM, label: 'Amuleto', icon: '📿', build: () => { const g = grp(); CM(g, 'iamulet', (add, k) => { k.torus(0.07, 0.004, '#c9a24a', 0, 0.004, 0, PI / 2); k.sph(0.025, '#2b8a6a', 0, 0.026, 0.075, 1, 0.5, 1); k.torus(0.03, 0.005, '#c9a24a', 0, 0.01, 0.075, PI / 2); }, 0.3, 0.9); return g; } });
def('item-chalice', { ...ITEM, label: 'Cálice', icon: '🏆', build: () => { const g = grp(); CM(g, 'ichal', (add, k) => { k.lathe([[0, 0], [0.05, 0], [0.015, 0.03], [0.015, 0.08], [0.055, 0.11], [0.06, 0.17], [0.05, 0.17], [0.045, 0.12], [0, 0.11]], '#e0b040', 0, 0, 0, 14); }, 0.25, 1); return g; } });
def('item-crown', { ...ITEM, label: 'Coroa', icon: '👑', build: () => { const g = grp(); CM(g, 'icrown', (add, k) => { k.torus(0.07, 0.012, '#e0b040', 0, 0.015, 0, PI / 2); for (let i = 0; i < 6; i++) { const a = (i / 6) * PI * 2; k.cone(0.015, 0.05, '#e0b040', Math.cos(a) * 0.07, 0.015, Math.sin(a) * 0.07, 6); } }, 0.25, 1); return g; } });
def('item-book', { ...ITEM, label: 'Livro', icon: '📕', build: () => { const g = grp(); CM(g, 'ibook', (add, k) => { k.box(0.15, 0.04, 0.2, '#7a1f24', 0, 0, 0); k.box(0.14, 0.032, 0.19, '#efe6cf', 0.005, 0.004, 0.005); k.box(0.012, 0.042, 0.2, '#5a1519', -0.07, 0, 0); }, 0.85); return g; } });
def('item-scroll', { ...ITEM, label: 'Pergaminho', icon: '📜', build: () => { const g = grp(); CM(g, 'iscroll', (add, k) => { add(new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8), '#e8dcc0', 0, 0.02, 0, 0, 0, PI / 2); for (const x of [-0.11, 0.11]) add(new THREE.CylinderGeometry(0.024, 0.024, 0.012, 8), '#7a4a2a', x, 0.02, 0, 0, 0, PI / 2); }, 0.9); return g; } });
def('item-potion', { ...ITEM, label: 'Frasco', icon: '🧪', defaults: { color: '#7a3fd0' }, build: p => { const g = grp(); const c = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#7a3fd0'; CM(g, 'ipot' + c, (add, k) => { k.lathe([[0, 0], [0.04, 0], [0.045, 0.06], [0.02, 0.09], [0.018, 0.13], [0, 0.13]], c, 0, 0, 0, 10); k.cyl(0.02, 0.02, 0.03, '#8a5a30', 0, 0.13, 0, 8); }, 0.2); return g; } });
def('item-blade', { ...ITEM, label: 'Lâmina', icon: '🗡️', build: () => { const g = grp(); CM(g, 'iblade', (add, k) => { k.box(0.42, 0.012, 0.05, '#c9ced6', 0.27, 0.0, 0); k.box(0.02, 0.02, 0.15, '#b08d3c', 0.05, 0, 0); add(new THREE.CylinderGeometry(0.014, 0.014, 0.13, 8), '#3a2a1c', -0.02, 0.014, 0, 0, 0, PI / 2); k.sph(0.02, '#b08d3c', -0.09, 0.016, 0); }, 0.35, 0.8); return g; } });
def('item-gun', { ...ITEM, label: 'Arma de fogo', icon: '🔫', build: () => { const g = grp(); CM(g, 'igun', (add, k) => { k.box(0.17, 0.03, 0.026, '#2c2c30', 0.02, 0.05, 0); k.box(0.07, 0.03, 0.022, '#222226', 0.14, 0.055, 0); k.box(0.035, 0.07, 0.026, '#3a2a1c', -0.04, 0, 0, 0, 0, 0.25); k.box(0.05, 0.012, 0.02, '#222226', 0.01, 0.04, 0); }, 0.4, 0.6); return g; } });
def('item-planks', { ...ITEM, label: 'Tábuas de madeira', icon: '🪵', build: () => { const g = grp(); CM(g, 'iplanks', (add, k) => { for (let i = 0; i < 3; i++) k.box(0.55, 0.022, 0.1, ['#8a6038', '#7a5430', '#966a3e'][i], 0, i * 0.023, (i - 1) * 0.015, (i - 1) * 0.08); }, 0.85); return g; } });

// ------------------------------------------------------------------ registro
export const PACK2_IDS = Object.keys(DEFS);
/** Chamado por engine/assetPack.js depois do registro do pacote 1 (os móveis que abrem substituem os antigos). */
export function registerPack2() {
  for (const [id, d] of [...Object.entries(DEFS), ...Object.entries(FOOD_DEFS)]) {
    const build = d.build;
    registerPrimitive('pack:' + id, {
      ...d,
      build(params, ctx) {
        const res = build({ ...(d.defaults || {}), ...(params || {}) }, ctx || {});
        const obj = res?.isObject3D ? res : res?.object;
        if (obj) obj.traverse(o => { if (o.isMesh) o.userData.packId = id; });
        return res;
      },
    });
  }
}
export { liveEntity };
