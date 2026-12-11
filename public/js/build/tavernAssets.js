// V8 (D2, 5.2a) — PEÇAS DA TAVERNA MEDIEVAL: casco (estrutura de madeira, quinas de pedra, chaminé), placa pendurada em correntes,
// balcão e prateleira de fundo com barris e torneiras de latão, lareira em arco com caldeirão e brasas, mesas carregadas
// (pratos, canecas com espuma, velas, pão, queijo, facas), lustre de roda de carroça e enfeites de parede (escudos, espadas,
// troféu, tapeçaria, cartazes de procurado, vassoura, alaúde, números dos quartos, cortina, lenha, lampiões).
// Tudo é geometria FUNDIDA com cor por vértice (kit3d.colored) em cache por tipo/variante: o material de cor por vértice e o de
// pedra do castelo ('castlev:stone') já existem no jogo, então nenhum programa de shader novo; chamas e brasas usam o mesmo
// material de cor por vértice com emissão fixa (outra malha, mesmo programa). Luz de verdade só nas entidades de luz do gerador.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import { colored, mat, vcol, rng, grp, M, part, ctex } from './kit3d.js';

const PI = Math.PI;
const tmp = g => { g.userData.temp = true; return g; };
const mixc = (a, b, t) => { const A = new THREE.Color(a), B = new THREE.Color(b); return '#' + A.lerp(B, t).getHexString(); };
const texV = id => mat('castlev:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
const WOOD = ['#7a5230', '#6b4426', '#8a6038', '#5e3c22'], DARK = '#3d2a18', OAK = '#4e331d', BRASS = '#c8a050', IRON = '#3a3d42', PEWTER = '#a9adb4';
const STONE = '#d2c8b6', STONE2 = '#b8ad98', STONE3 = '#a39a88', PLASTER = '#e8dcc0';
const FLAME = '#ffb347';
/** malha de chamas/brasas: mesmo material de cor por vértice, com emissão fixa (sem programa novo) */
const flameMat = () => vcol(0.6, 0, FLAME);

registerFootprints({
  'inn-table': [3.0, 1.0, 1, 'Mesa de taverna'], 'inn-table-round': [1.7, 1.7, 1, 'Mesa redonda de taverna'], 'inn-bar': [5.2, 1.3, 1, 'Balcão da taverna'],
  'inn-backbar': [5.0, 0.7, 1, 'Prateleira de fundo'], 'inn-fireplace': [2.9, 1.2, 1, 'Lareira em arco'], 'inn-chandelier': [1.8, 1.8, 0, 'Lustre de roda de carroça'],
  'inn-decor': [0.6, 0.3, 0, 'Enfeite de parede'], 'inn-sign': [1.6, 0.5, 0, 'Placa da taverna'], 'inn-shell': [1, 1, 0, 'Casco da taverna'],
});

// ---------------------------------------------------------------- peças pequenas (dentro de um fill de colored())
function mug(k, x, y, z, R, foam = true, col = null) {
  const c = col || ['#8a6a3a', '#7a5a2e', '#9a7a48', '#a9adb4'][Math.floor(R() * 4)];
  k.lathe([[0.001, 0], [0.05, 0], [0.056, 0.02], [0.058, 0.13], [0.052, 0.135], [0.046, 0.12], [0.001, 0.015]], c, x, y, z, 9);
  k.torus(0.034, 0.008, c, x + 0.06, y + 0.07, z, 0, 0, PI);
  if (foam) { k.cyl(0.05, 0.05, 0.022, '#f4ecd4', x, y + 0.118, z, 9); k.sph(0.03, '#f8f2e0', x + 0.012, y + 0.15, z - 0.008, 1, 0.55, 1, 6, 4); }
}
function plate(k, x, y, z, R, food = true) {
  k.cyl(0.13, 0.1, 0.02, PEWTER, x, y, z, 12);
  if (!food) return;
  const t = R();
  if (t < 0.4) { k.sph(0.07, '#b87a3a', x, y + 0.05, z, 1.2, 0.6, 1, 8, 5); }                                 // pão
  else if (t < 0.7) { k.box(0.1, 0.05, 0.08, '#e6c34e', x - 0.02, y + 0.02, z, 0.4); k.sph(0.035, '#a8483a', x + 0.06, y + 0.045, z + 0.02, 1, 1, 1, 6, 4); }   // queijo e salsicha
  else { k.sph(0.06, '#9a5a2a', x, y + 0.05, z, 1.2, 0.7, 1, 7, 5); k.cyl(0.012, 0.012, 0.1, '#e8dcc0', x + 0.07, y + 0.04, z, 5, 0, PI / 2); }          // assado e osso
}
function knife(k, x, y, z, ry) { k.box(0.012, 0.006, 0.17, PEWTER, x, y, z, ry); k.box(0.016, 0.014, 0.07, '#4a3220', x - Math.sin(ry) * 0.12, y, z - Math.cos(ry) * 0.12, ry); }
function candleHolder(k, fl, x, y, z, h = 0.14) { k.cyl(0.032, 0.036, 0.03, IRON, x, y, z, 7); k.cyl(0.016, 0.018, h, '#f0e6c8', x, y + 0.03, z, 6); fl.sph(0.014, '#ffd24a', x, y + 0.03 + h + 0.02, z, 1, 1.7, 1, 5, 4); }
function bottleV(k, x, y, z, col, s = 1) {
  k.lathe([[0.001, 0], [0.04 * s, 0], [0.045 * s, 0.025 * s], [0.045 * s, 0.12 * s], [0.027 * s, 0.17 * s], [0.018 * s, 0.2 * s], [0.02 * s, 0.23 * s], [0.001, 0.23 * s]], col, x, y, z, 8);
  k.cyl(0.017 * s, 0.017 * s, 0.03 * s, '#c8a878', x, y + 0.225 * s, z, 6);
}
function caskLying(k, x, y, z, r, len, col, tap = true) {
  // barril deitado ao longo de X: aduelas (lathe) + aros + torneira de latão na frente (+Z)
  const prof = [[0.001, -len / 2], [r * 0.88, -len / 2], [r, -len * 0.25], [r * 1.07, 0], [r, len * 0.25], [r * 0.88, len / 2], [0.001, len / 2]];
  k.add(tmp(new THREE.LatheGeometry(prof.map(([a, b]) => new THREE.Vector2(a, b)), 12)), col, x, y + r * 1.05, z, 0, 0, PI / 2);
  for (const t of [-0.36, -0.14, 0.14, 0.36]) k.add(tmp(new THREE.TorusGeometry(r * (1.04 + (1 - Math.abs(t) * 2) * 0.03), 0.014, 5, 14)), IRON, x + t * len, y + r * 1.05, z, 0, PI / 2, 0);
  k.cyl(0.07 * r / 0.3, 0.07 * r / 0.3, 0.012, '#5a3e20', x + len / 2, y + r * 1.05 - r * 0.05, z, 10, 0, PI / 2);
  if (tap) { k.cyl(0.022, 0.022, 0.15, BRASS, x - len * 0.1, y + r * 0.65, z + r * 1.0, 6, PI / 2); k.sph(0.04, BRASS, x - len * 0.1, y + r * 0.65, z + r * 1.0 + 0.14, 1, 1, 1, 6, 4); k.box(0.012, 0.09, 0.012, BRASS, x - len * 0.1, y + r * 0.65, z + r * 1.0 + 0.12, 0, 0, 0.4); }
}

/**
 * Corpo (cor por vértice) + chamas (a mesma cor por vértice com emissão fixa, malha à parte e só se houver chama).
 * fill(k, fl, add): k.* desenha no corpo, fl.* nas chamas. O preenchimento roda uma vez por malha (e uma de sondagem, sem custo de GPU).
 */
const NOP = () => { };
const deadKit = () => ({ box: NOP, cyl: NOP, sph: NOP, rod: NOP, lathe: NOP, torus: NOP, cone: NOP, add: NOP });
function build2(g, key, fill, opts = {}) {
  let used = false;
  const mark = () => { used = true; };
  fill(deadKit(), { box: mark, cyl: mark, sph: mark, rod: mark, lathe: mark, torus: mark, cone: mark, add: mark }, NOP);
  M(g, colored(key + ':b', (add, k) => { k.add = add; fill(k, deadKit(), add); }), opts.tex ? texV(opts.tex) : vcol(opts.rough ?? 0.85, opts.metal ?? 0));
  if (used) { const m = M(g, colored(key + ':f', (add, k) => { k.add = add; fill(deadKit(), k, add); }), flameMat()); m.castShadow = false; }
  return g;
}

// ---------------------------------------------------------------- mesa carregada
registerPrimitive('pack:inn-table', {
  label: 'Mesa de taverna (posta)', category: 'Medieval', icon: '🍖', collider: 'box', surface: 'wood', defaults: { seed: 1, food: true },
  build(p) {
    const seed = (p.seed | 0) || 1, food = p.food !== false, g = grp();
    build2(g, `inn-table:${seed}:${food ? 1 : 0}`, (k, fl) => {
      const R = rng(seed * 977 + 5);
      for (let i = 0; i < 3; i++) k.box(3.0, 0.045, 0.31, WOOD[(i + seed) % 4], 0, 0.745, -0.32 + i * 0.32);         // tábuas
      for (const x of [-1.15, 1.15]) { k.box(0.09, 0.75, 0.78, DARK, x, 0, 0); k.box(0.14, 0.06, 0.92, OAK, x, 0, 0); k.box(0.14, 0.06, 0.12, OAK, x, 0.7, -0.4); }
      k.box(2.3, 0.07, 0.07, OAK, 0, 0.28, 0);                                                                          // travessa
      if (!food) return;
      for (const sz of [-1, 1]) for (const x of [-1.05, -0.35, 0.35, 1.05]) {
        const px = x + (R() - 0.5) * 0.08, pz = sz * 0.28;
        plate(k, px, 0.79, pz, R, true);
        if (R() < 0.9) mug(k, px + 0.2 * (R() < 0.5 ? 1 : -1), 0.79, pz + sz * 0.1 * R(), R);
        if (R() < 0.5) knife(k, px - 0.16, 0.79, pz, R() * 0.4);
      }
      for (const x of [-0.55, 0.62]) candleHolder(k, fl, x, 0.79, (R() - 0.5) * 0.2, 0.13);
      k.sph(0.07, '#b87a3a', 0.1, 0.84, 0.05, 1.5, 0.8, 1, 8, 5); k.cyl(0.14, 0.14, 0.07, '#e6c34e', -0.2, 0.79, -0.05, 12); k.box(0.1, 0.07, 0.12, '#f2d968', -0.05, 0.79, 0.12, 0.4);   // pão, roda e cunha de queijo
      k.lathe([[0.001, 0], [0.06, 0], [0.075, 0.09], [0.04, 0.17], [0.05, 0.2], [0.001, 0.2]], '#8a6a4a', 0.95, 0.79, -0.06, 9);                                                             // jarra
    });
    return g;
  },
});
registerPrimitive('pack:inn-table-round', {
  label: 'Mesa redonda de taverna (posta)', category: 'Medieval', icon: '🍺', collider: 'box', surface: 'wood', defaults: { seed: 1 },
  build(p) {
    const seed = (p.seed | 0) || 1, g = grp();
    build2(g, `inn-round:${seed}`, (k, fl) => {
      const R = rng(seed * 421 + 9);
      k.cyl(0.74, 0.74, 0.05, WOOD[seed % 4], 0, 0.72, 0, 20); k.cyl(0.76, 0.76, 0.03, DARK, 0, 0.7, 0, 20);
      k.cyl(0.09, 0.14, 0.7, OAK, 0, 0, 0, 8); for (let i = 0; i < 3; i++) { const a = i / 3 * PI * 2; k.rod([0, 0.06, 0], [Math.cos(a) * 0.45, 0.02, Math.sin(a) * 0.45], 0.035, OAK); }
      for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + 0.4, r = 0.42; plate(k, Math.cos(a) * r, 0.77, Math.sin(a) * r, R, R() < 0.7); mug(k, Math.cos(a + 0.35) * (r - 0.05), 0.77, Math.sin(a + 0.35) * (r - 0.05), R); }
      candleHolder(k, fl, 0, 0.77, 0, 0.16); k.sph(0.07, '#b87a3a', 0.13, 0.82, -0.08, 1.4, 0.8, 1, 8, 5);
    });
    return g;
  },
});

// ---------------------------------------------------------------- balcão
registerPrimitive('pack:inn-bar', {
  label: 'Balcão da taverna', category: 'Medieval', icon: '🍻', collider: 'box', surface: 'wood', defaults: { len: 5, seed: 1 },
  build(p) {
    const L = Math.max(2, Math.min(8, +p.len || 5)), seed = (p.seed | 0) || 1, g = grp();
    build2(g, `inn-bar:${L}:${seed}`, (k, fl) => {
      const R = rng(seed * 313 + 1), D = 0.55;
      // corpo: painéis verticais na frente (+Z), tampo grosso com borda, trilho de latão e pés
      k.box(L, 1.0, 0.95, OAK, 0, 0, -0.02);
      const n = Math.round(L / 0.5);
      for (let i = 0; i < n; i++) k.box(L / n - 0.03, 0.82, 0.03, WOOD[i % 4], -L / 2 + (i + 0.5) * L / n, 0.1, 0.475);
      for (let i = 0; i <= n; i += 1) k.box(0.06, 0.92, 0.05, DARK, -L / 2 + i * L / n, 0.06, 0.48);
      k.box(L + 0.12, 0.09, 1.2, '#6b4426', 0, 1.0, 0); k.box(L + 0.12, 0.03, 0.05, '#a87a3a', 0, 1.09, 0.6);
      k.rod([-L / 2 + 0.1, 0.25, 0.58], [L / 2 - 0.1, 0.25, 0.58], 0.028, BRASS, 8);
      for (const x of [-L / 2 + 0.2, L / 2 - 0.2, 0]) k.rod([x, 0.25, 0.58], [x, 0.05, 0.58], 0.02, BRASS, 6);
      // em cima: canecas, jarros, pratos de petisco, velas, 3 torneiras de latão e bandeja
      for (let i = 0; i < 9; i++) mug(k, -L / 2 + 0.5 + i * (L - 1) / 8 + (R() - 0.5) * 0.1, 1.09, 0.28 + R() * 0.15, R, R() < 0.75);
      for (let i = 0; i < 3; i++) { const x = -L * 0.25 + i * L * 0.25; k.cyl(0.04, 0.045, 0.2, BRASS, x, 1.09, -0.32, 8); k.cyl(0.02, 0.02, 0.12, BRASS, x, 1.27, -0.27, 6, PI / 2); k.sph(0.035, '#8a2a1a', x, 1.31, -0.34, 1, 1, 1, 6, 4); k.box(0.3, 0.015, 0.2, IRON, x, 1.09, -0.12); }
      plate(k, L * 0.38, 1.09, 0.05, R, true); plate(k, -L * 0.38, 1.09, 0.1, R, true); candleHolder(k, fl, L * 0.12, 1.09, 0.2, 0.15); candleHolder(k, fl, -L * 0.3, 1.09, 0.25, 0.12);
      k.box(0.34, 0.2, 0.26, '#5a3a1a', L * 0.45, 1.09, -0.2); k.box(0.1, 0.05, 0.02, BRASS, L * 0.45, 1.2, -0.06);                 // caixa de dinheiro
    });
    return g;
  },
});
registerPrimitive('pack:inn-backbar', {
  label: 'Prateleira de fundo (barris e garrafas)', category: 'Medieval', icon: '🍾', collider: 'box', surface: 'wood', defaults: { len: 5, seed: 1 },
  build(p) {
    const L = Math.max(2, Math.min(8, +p.len || 5)), seed = (p.seed | 0) || 1, g = grp();
    build2(g, `inn-backbar:${L}:${seed}`, (k, fl) => {
      const R = rng(seed * 733 + 3), cols = ['#2a4a2a', '#3a1a2a', '#4a2a10', '#2a3a4a', '#6a2a1a'];
      k.box(L, 0.95, 0.5, OAK, 0, 0, 0); k.box(L + 0.08, 0.07, 0.56, '#6b4426', 0, 0.95, 0);
      // barris deitados sobre cavaletes (esquerda) com torneiras de latão voltadas para o balcão (+Z)
      const nb = Math.max(2, Math.floor(L * 0.4 / 0.85));
      for (let i = 0; i < nb; i++) caskLying(k, -L / 2 + 0.75 + i * 0.9, 1.02, 0.02, 0.3, 0.8, WOOD[i % 4], true);
      for (let i = 0; i < nb - 1; i++) caskLying(k, -L / 2 + 1.2 + i * 0.9, 1.7, 0.0, 0.26, 0.7, WOOD[(i + 1) % 4], true);
      for (const x of [-L / 2 + 0.3, -L / 2 + 0.3 + nb * 0.9]) k.box(0.08, 1.45, 0.5, DARK, x, 1.02, 0);
      // prateleiras (direita): garrafas, canecas penduradas, pratos de estanho
      const x0 = -L / 2 + 0.3 + nb * 0.9 + 0.2, x1 = L / 2 - 0.15;
      for (const y of [1.45, 1.95]) { k.box(x1 - x0, 0.045, 0.3, WOOD[1], (x0 + x1) / 2, y, -0.1); }
      for (const y of [1.0, 1.5, 2.0]) for (let x = x0 + 0.12; x < x1 - 0.1; x += 0.19 + R() * 0.05) { if (y === 1.0) { if (R() < 0.6) bottleV(k, x, y + 0.03, -0.05, cols[Math.floor(R() * 5)], 1); } else bottleV(k, x, y - 0.01 + (y === 1.5 ? -0.0 : 0), -0.1, cols[Math.floor(R() * 5)], 0.95); }
      for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.36) { k.rod([x, 2.45, -0.2], [x, 2.3, -0.2], 0.008, IRON, 4); mug(k, x, 2.12, -0.2, R, false, PEWTER); }
      k.box(x1 - x0 + 0.1, 0.05, 0.34, DARK, (x0 + x1) / 2, 2.45, -0.1);
      for (let i = 0; i < 3; i++) k.cyl(0.14, 0.12, 0.02, PEWTER, x0 + 0.4 + i * 0.5, 1.5, -0.12 + 0.18, 12, PI / 2 - 0.5);
      candleHolder(k, fl, x1 - 0.3, 1.5, -0.1, 0.14);
    });
    return g;
  },
});

// ---------------------------------------------------------------- lareira em arco
registerPrimitive('pack:inn-fireplace', {
  label: 'Lareira em arco (caldeirão e brasas)', category: 'Medieval', icon: '🔥', collider: 'box', surface: 'stone', defaults: { w: 2.5, seed: 1 },
  build(p) {
    const W = Math.max(2, Math.min(3.4, +p.w || 2.5)), g = grp();
    // frente de pedra com abertura em arco (extrusão do perfil): lintel, pilares e quebra-corpo da chaminé
    M(g, colored(`inn-fp:${W}`, (add, k) => {
      const T = 0.55, hw = W / 2 + 0.3, ho = W / 2 - 0.25, hA = 1.55;
      const s = new THREE.Shape();
      s.moveTo(-hw, 0); s.lineTo(hw, 0); s.lineTo(hw, 2.75); s.lineTo(-hw, 2.75); s.lineTo(-hw, 0);
      const h = new THREE.Path();
      h.moveTo(-ho, 0); h.lineTo(-ho, hA); h.absarc(0, hA, ho, PI, 0, true); h.lineTo(ho, 0); h.lineTo(-ho, 0);
      s.holes.push(h);
      const eg = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false, curveSegments: 16 }); eg.translate(0, 0, -0.2); tmp(eg);
      add(eg, STONE, 0, 0, 0);
      // fundo escuro e piso da lareira, soleira
      k.box(2 * ho + 0.1, hA + ho, 0.12, '#2a2622', 0, 0, -0.55 + 0.1);
      k.box(W + 0.9, 0.16, 1.15, STONE2, 0, 0, 0.1); k.box(2 * ho, 0.1, 0.9, '#4a4640', 0, 0.16, -0.2);
      // cornija e chaminé afunilada até o teto
      k.box(W + 0.95, 0.14, 0.78, STONE2, 0, 2.7, 0.18);
      add(tmp(new THREE.CylinderGeometry(0.85, (W / 2 + 0.3) * 1.414, 3.6, 4, 1, false, PI / 4)), STONE, 0, 2.82 + 1.8, 0.1, 0, 0, 0, 1, 1, 0.35);
      for (let i = 0; i < 14; i++) { const a = (i / 14 - 0.5) * (2 * hw - 0.3); k.box(0.34, 0.24, 0.18, i % 2 ? STONE2 : STONE3, a, 2.5 + (i % 3) * 0.0, T + 0.0 + 0.0, 0); }
    }), texV('stone'));
    // lenha, cães de ferro, caldeirão em guindaste, brasas e labaredas (emissivas)
    build2(g, `inn-fp-in:${W}`, (k, fl) => {
      for (const x of [-0.7, 0.7]) { k.box(0.06, 0.4, 0.06, IRON, x, 0.26, 0.2); k.box(0.06, 0.06, 0.5, IRON, x, 0.26, 0); }
      for (let i = 0; i < 5; i++) k.cyl(0.07, 0.08, 1.05, i % 2 ? '#4a2e18' : '#5a3a20', 0, 0.3 + (i % 2) * 0.12, 0.0 + (i - 2) * 0.1 - 0.05, 7, PI / 2 * 0 + 0, PI / 2);
      k.rod([0.95, 0.2, -0.4], [0.95, 2.1, -0.4], 0.035, IRON); k.rod([0.95, 2.05, -0.4], [0.25, 2.05, -0.1], 0.03, IRON);
      k.rod([0.25, 2.05, -0.1], [0.25, 1.32, -0.1], 0.012, IRON, 4);
      k.lathe([[0.001, 0], [0.12, 0.01], [0.2, 0.1], [0.22, 0.25], [0.2, 0.28], [0.001, 0.26]], '#25272a', 0.25, 1.05, -0.1, 12); k.torus(0.2, 0.014, IRON, 0.25, 1.32, -0.1, PI / 2);
      for (let i = 0; i < 9; i++) { const a = i * 2.3; fl.sph(0.07 + (i % 3) * 0.02, i % 3 ? '#ff8a2a' : '#ffcf4a', Math.cos(a) * 0.45, 0.34 + (i % 4) * 0.07, -0.05 + Math.sin(a) * 0.12, 1, 0.8 + (i % 3) * 0.3, 1, 6, 4); }
      for (let i = 0; i < 4; i++) fl.cone(0.11, 0.42 - i * 0.04, i % 2 ? '#ff6a1a' : '#ffb02a', (i - 1.5) * 0.28, 0.46, -0.05 + (i % 2) * 0.06, 6);
    });
    return g;
  },
});

// ---------------------------------------------------------------- lustre de roda de carroça
let _glowTex = null, _glowMat = null;
const glowSprite = () => {
  if (!_glowMat) {
    _glowTex = ctex('inn-glow', 64, 64, (c, w, h) => { const gr = c.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(255,200,110,0.9)'); gr.addColorStop(0.35, 'rgba(255,160,70,0.35)'); gr.addColorStop(1, 'rgba(255,140,50,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }, { srgb: true });
    _glowMat = mat('inn-glow-sprite', () => new THREE.SpriteMaterial({ map: _glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6, fog: false }));
  }
  return _glowMat;
};
registerPrimitive('pack:inn-chandelier', {
  label: 'Lustre de roda de carroça', category: 'Medieval', icon: '🕯️', collider: 'none', defaults: { drop: 1.4, candles: 8, seed: 1 },
  build(p) {
    const drop = Math.max(0.3, Math.min(4, +p.drop || 1.4)), n = Math.max(4, Math.min(10, p.candles | 0 || 8)), g = grp();
    build2(g, `inn-chand:${drop}:${n}`, (k, fl) => {
      const r = 0.78;
      k.torus(r, 0.035, '#4a3220', 0, 0, 0, PI / 2); k.torus(r - 0.07, 0.02, IRON, 0, 0.03, 0, PI / 2);
      for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; k.rod([0, 0, 0], [Math.cos(a) * r, 0, Math.sin(a) * r], 0.022, '#4a3220', 5); }
      k.cyl(0.09, 0.09, 0.14, IRON, 0, -0.07, 0, 8);
      for (let i = 0; i < n; i++) {
        const a = i / n * PI * 2 + 0.2, x = Math.cos(a) * r, z = Math.sin(a) * r;
        k.cyl(0.035, 0.04, 0.03, IRON, x, 0.03, z, 7); k.cyl(0.02, 0.022, 0.2, '#f0e6c8', x, 0.06, z, 6); k.sph(0.016, '#e8dcc0', x + 0.02, 0.2, z, 1, 1.6, 1, 4, 3);
        fl.sph(0.02, '#ffd24a', x, 0.29, z, 1, 1.8, 1, 5, 4);
      }
      for (let i = 0; i < 4; i++) { const a = i / 4 * PI * 2 + PI / 4; k.rod([Math.cos(a) * r, 0.02, Math.sin(a) * r], [0, drop * 0.45, 0], 0.012, IRON, 4); }
      k.rod([0, drop * 0.45, 0], [0, drop, 0], 0.014, IRON, 4); k.sph(0.05, IRON, 0, drop, 0, 1, 1, 1, 6, 4);
    });
    const sp = new THREE.Sprite(glowSprite()); sp.scale.set(2.6, 2.6, 1); sp.position.set(0, 0.28, 0); sp.userData.noPick = true; sp.raycast = () => { }; g.add(sp);
    g.userData.animated = true;
    const gm = glowSprite();
    // cintilar de vela: o material do brilho é compartilhado, então muda uma vez por quadro (sem alocação)
    return { object: g, tick: (dt, t) => { gm.opacity = 0.52 + Math.sin(t * 6.1) * 0.05 + Math.sin(t * 9.7 + 1.3) * 0.03; } };
  },
});

// ---------------------------------------------------------------- placa pendurada em correntes
registerPrimitive('pack:inn-sign', {
  label: 'Placa de taverna (correntes)', category: 'Medieval', icon: '🍺', collider: 'none', defaults: { emblem: 'mug', color: '#7a1420' },
  build(p) {
    const boar = p.emblem === 'boar', col = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#7a1420', g = grp();
    // braço de ferro preso na parede (z = 0 na parede, avança para +Z), placa pendurada por 2 correntes
    build2(g, `inn-sign-arm:${boar ? 1 : 0}`, k => {
      k.box(0.12, 0.7, 0.1, '#3a2a18', 0, -0.25, -0.02); k.box(0.1, 0.1, 1.4, '#3a2a18', 0, 0.38, 0.65); k.rod([0, -0.1, 0.0], [0, 0.4, 1.05], 0.035, IRON); k.sph(0.08, IRON, 0, 0.4, 1.38, 1, 1, 1, 6, 4);
      for (let i = 0; i < 4; i++) k.torus(0.05, 0.012, IRON, 0, 0.38 - i * 0.1, 1.38 - 0.0, 0, 0, PI * 2);
    });
    const pivot = new THREE.Group(); pivot.position.set(0, 0.36, 0.7); g.add(pivot);
    const board = colored(`inn-sign-board:${boar ? 1 : 0}:${col}`, (add, k) => {
      for (const z of [-0.5, 0.5]) k.rod([0, 0, 0], [0, -0.45, z * 0.001 + 0.0], 0.0, IRON, 3);
      for (const x of [-0.5, 0.5]) { k.rod([0, 0, 0.0], [x, -0.55, 0], 0.01, IRON, 4); }
      k.box(1.15, 0.78, 0.07, '#6b4426', 0, -1.38, 0); k.box(1.05, 0.68, 0.075, col, 0, -1.33, 0); k.box(1.15, 0.05, 0.085, '#c9a227', 0, -0.62, 0); k.box(1.15, 0.05, 0.085, '#c9a227', 0, -1.38, 0); k.box(0.05, 0.78, 0.085, '#c9a227', -0.55, -1.38, 0); k.box(0.05, 0.78, 0.085, '#c9a227', 0.55, -1.38, 0);
      if (!boar) { k.lathe([[0.001, 0], [0.16, 0], [0.17, 0.3], [0.001, 0.3]], '#d8b060', 0, -1.55, 0.05, 10, 1.0); k.cyl(0.15, 0.15, 0.06, '#f4ecd4', 0, -1.27, 0.05, 10); k.torus(0.09, 0.025, '#d8b060', 0.2, -1.4, 0.06, 0, 0, PI); }
      else { k.sph(0.22, '#4a3a30', 0, -1.35, 0.06, 1.1, 0.9, 0.7, 9, 6); k.sph(0.1, '#6a5546', 0, -1.4, 0.14, 1, 0.8, 0.8, 8, 5); for (const s of [-1, 1]) { k.cone(0.03, 0.14, '#f2ecd8', s * 0.1, -1.42, 0.2, 5, -0.9); k.sph(0.025, '#e8dcc0', s * 0.13, -1.28, 0.1, 1, 1.3, 1, 4, 3); k.cone(0.05, 0.12, '#3a2c24', s * 0.17, -1.2, 0.04, 5); } }
    });
    const bm = M(pivot, board, vcol(0.8, 0), 0, 0, 0); part(bm); bm.userData.part = true; pivot.userData.part = true;
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { pivot.rotation.x = Math.sin(t * 0.9) * 0.03; pivot.rotation.z = Math.sin(t * 0.7 + 1) * 0.02; } };
  },
});

// ---------------------------------------------------------------- enfeites de parede (frente +Z; as costas encostam na parede em z = 0)
const DIGITS = { 1: ['r1', 'r2'], 2: ['t', 'r1', 'm', 'l2', 'b'], 3: ['t', 'r1', 'm', 'r2', 'b'], 4: ['l1', 'm', 'r1', 'r2'] };
registerPrimitive('pack:inn-decor', {
  label: 'Enfeite de taverna', category: 'Medieval', icon: '🛡️', collider: 'none', defaults: { kind: 'shield', n: 1, color: '#7a1420', seed: 1 },
  build(p) {
    const kind = p.kind || 'shield', n = p.n | 0 || 1, col = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : '#7a1420', seed = (p.seed | 0) || 1, g = grp();
    build2(g, `inn-decor:${kind}:${n}:${col}:${seed}`, (k, fl, add) => {
      const R = rng(seed * 59 + 7);
      switch (kind) {
        case 'shield': {
          k.cyl(0.4, 0.4, 0.05, '#6b4426', 0, 0.0, 0, 16, PI / 2, 0); // base (lado)
          add(tmp(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 18)), '#6b4426', 0, 0, 0.04, PI / 2, 0, 0);
          add(tmp(new THREE.CylinderGeometry(0.33, 0.33, 0.055, 18)), col, 0, 0, 0.045, PI / 2, 0, 0);
          k.box(0.1, 0.62, 0.065, '#e8e0cc', 0, -0.31, 0.04); k.box(0.62, 0.1, 0.065, '#e8e0cc', 0, -0.05, 0.04);
          k.sph(0.07, '#9aa0aa', 0, 0, 0.09, 1, 1, 0.5, 8, 5); add(tmp(new THREE.TorusGeometry(0.4, 0.018, 5, 18)), '#5a5d62', 0, 0, 0.065, 0, 0, 0);
          break;
        }
        case 'swords': {
          for (const s of [-1, 1]) {
            add(tmp(new THREE.BoxGeometry(0.06, 1.15, 0.018)), '#b9bec6', 0, 0, 0.04, 0, 0, s * 0.62);
            add(tmp(new THREE.BoxGeometry(0.3, 0.05, 0.04)), '#8a6a2c', s * -0.19, -0.3, 0.05, 0, 0, s * 0.62);
            add(tmp(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 6)), '#4a3220', s * -0.27, -0.43, 0.05, 0, 0, s * 0.62);
          }
          k.cyl(0.07, 0.07, 0.05, '#8a6a2c', 0, 0.0, 0.07, 10, PI / 2, 0);
          break;
        }
        case 'trophy': {
          // cabeça de javali montada em placa de carvalho
          k.box(0.8, 0.8, 0.06, '#5e3c22', 0, -0.4, 0); k.box(0.7, 0.7, 0.04, '#7a5230', 0, -0.35, 0.05);
          k.sph(0.24, '#4a3a30', 0, -0.05, 0.28, 1.05, 0.95, 1.2, 9, 7); k.sph(0.12, '#6a5546', 0, -0.13, 0.5, 1.1, 0.8, 1.2, 8, 6); k.sph(0.025, '#0a0a0a', -0.06, -0.12, 0.62, 1, 1, 1, 4, 3); k.sph(0.025, '#0a0a0a', 0.06, -0.12, 0.62, 1, 1, 1, 4, 3);
          for (const s of [-1, 1]) { k.cone(0.035, 0.16, '#f2ecd8', s * 0.1, -0.2, 0.56, 5, -0.3, s * 0.7); k.cone(0.07, 0.15, '#3a2c24', s * 0.2, 0.12, 0.28, 5); k.sph(0.03, '#0a0a0a', s * 0.12, 0.03, 0.46, 1, 1, 1, 4, 3); }
          break;
        }
        case 'tapestry': {
          const w = 1.2, h = 1.9;
          k.box(w + 0.16, 0.07, 0.07, '#4a3220', 0, h + 0.0, 0.02); for (const s of [-1, 1]) k.cyl(0.04, 0.04, 0.12, '#c9a227', s * (w / 2 + 0.1), h - 0.02, 0.02, 6, 0, PI / 2);
          k.box(w, h, 0.03, col, 0, 0, 0.0); k.box(w * 0.9, 0.08, 0.035, '#d8a93c', 0, h - 0.18, 0.0); k.box(w * 0.9, 0.08, 0.035, '#d8a93c', 0, 0.12, 0.0); k.box(0.1, h * 0.7, 0.035, '#d8a93c', 0, 0.3, 0.0);
          k.box(w * 0.5, 0.1, 0.04, '#d8a93c', 0, h * 0.55, 0.0); add(tmp(new THREE.ConeGeometry(0.28, 0.5, 4)), '#d8a93c', 0, h * 0.4, 0.02, 0, PI / 4, PI);
          for (let i = 0; i < 9; i++) k.box(w / 9 - 0.01, 0.12, 0.03, i % 2 ? '#d8a93c' : col, -w / 2 + (i + 0.5) * w / 9, -0.1, 0.0);
          break;
        }
        case 'poster': {
          for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.42, y = (i % 2) * 0.1, rz = (R() - 0.5) * 0.12; k.box(0.34, 0.46, 0.012, '#e6d8b0', x, y, 0.0, 0, 0, rz); k.box(0.3, 0.07, 0.014, '#8a1a1a', x, y + 0.34, 0.0, 0, 0, rz); k.box(0.16, 0.16, 0.014, '#3a2a1a', x, y + 0.12, 0.0, 0, 0, rz); for (let j = 0; j < 3; j++) k.box(0.22, 0.015, 0.014, '#4a3a28', x, y + 0.08 - j * 0.04, 0.0, 0, 0, rz); k.sph(0.012, '#8a8a8a', x, y + 0.45, 0.012, 1, 1, 1, 4, 3); }
          break;
        }
        case 'broom': {
          k.rod([0, 0, 0.06], [0.1, 1.5, 0.1], 0.018, '#6a4a2a', 6); add(tmp(new THREE.ConeGeometry(0.1, 0.34, 8)), '#c9a64a', -0.02, 0.17, 0.05, 0, 0, 0.07, 1, 1, 1); k.torus(0.04, 0.01, '#4a3220', -0.02, 0.28, 0.05, PI / 2);
          break;
        }
        case 'lute': {
          // alaúde pendurado: corpo ovalado, braço, cravelhas e boca
          add(tmp(new THREE.SphereGeometry(0.22, 10, 8)), '#b88a4a', 0, 0.0, 0.14, 0, 0, 0.15, 1, 1.25, 0.55);
          k.cyl(0.07, 0.07, 0.02, '#2a1a0a', 0.0, 0.0, 0.265, 8, PI / 2, 0); k.box(0.07, 0.62, 0.04, '#5a3a1a', 0, 0.2, 0.12, 0, 0, 0.15); k.box(0.1, 0.16, 0.05, '#4a3220', -0.1, 0.83, 0.12, 0, 0, 0.5);
          for (let i = 0; i < 3; i++) { k.cyl(0.012, 0.012, 0.06, '#e8dcc0', -0.03 + i * 0.03, 0.86 - i * 0.0, 0.17, 5, PI / 2, 0); } k.rod([0.02, 0.05, 0.27], [-0.13, 0.9, 0.16], 0.004, '#d8d0b8', 3);
          break;
        }
        case 'plaque': {
          k.box(0.34, 0.46, 0.05, '#5e3c22', 0, -0.23, 0); k.box(0.3, 0.42, 0.055, '#7a5230', 0, -0.21, 0);
          const seg = { t: [0, 0.14, 0.16, 0.03], m: [0, -0.02, 0.16, 0.03], b: [0, -0.18, 0.16, 0.03], l1: [-0.08, 0.06, 0.03, 0.16], l2: [-0.08, -0.1, 0.03, 0.16], r1: [0.08, 0.06, 0.03, 0.16], r2: [0.08, -0.1, 0.03, 0.16] };
          for (const s of DIGITS[n] || DIGITS[1]) { const [x, y, w, h] = seg[s]; k.box(w, h, 0.02, '#e6c34e', x, y - 0.12 + 0.0, 0.056); }
          break;
        }
        case 'curtain': {
          // cortina do vão de serviço: varão, pano em dobras (faixas) presas dos dois lados
          k.rod([-0.62, 0, 0.0], [0.62, 0, 0.0], 0.022, '#3a2a18', 6);
          for (let i = 0; i < 12; i++) { const x = -0.58 + i * 0.1; k.box(0.09, 0.9 + (i % 3) * 0.04, 0.025, i % 2 ? col : mixc(col, '#000', 0.2), x, -0.9 - (i % 3) * 0.04, 0.03 * ((i % 2) ? 1 : -1) * 0.5); }
          break;
        }
        case 'firewood': {
          for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - r; i++) { const x = (i - (5 - r) / 2) * 0.17, y = 0.09 + r * 0.16; add(tmp(new THREE.CylinderGeometry(0.075, 0.075, 0.9, 7)), i % 2 ? '#7a5030' : '#6a4426', x, y, 0.0, PI / 2, 0, 0); k.cyl(0.062, 0.062, 0.01, '#d8b88a', x, y, 0.45, 7, PI / 2); }
          k.box(0.06, 0.75, 0.06, DARK, -0.55, 0, 0.5); k.box(0.06, 0.75, 0.06, DARK, 0.55, 0, 0.5); k.box(0.06, 0.75, 0.06, DARK, -0.55, 0, -0.5); k.box(0.06, 0.75, 0.06, DARK, 0.55, 0, -0.5);
          break;
        }
        case 'lantern': {
          k.box(0.14, 0.02, 0.14, IRON, 0, 0, 0); k.box(0.14, 0.02, 0.14, IRON, 0, 0.3, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.015, 0.3, 0.015, IRON, sx * 0.065, 0, sz * 0.065);
          k.cone(0.12, 0.12, IRON, 0, 0.32, 0, 4); k.torus(0.04, 0.008, IRON, 0, 0.5, 0, 0); fl.sph(0.05, '#ffd24a', 0, 0.12, 0, 1, 1.4, 1, 6, 4); k.cyl(0.035, 0.035, 0.08, '#f0e6c8', 0, 0.02, 0, 6);
          break;
        }
        case 'wall-lantern': { // V8: lanterna de parede — chapa na parede (z=0), braço de ferro para fora e a lanterna pendurada (chama em y≈-0,23, z=0,3)
          const ox = 0, oy = -0.35, oz = 0.3;
          k.box(0.1, 0.22, 0.03, IRON, 0, 0.14, 0.015); k.rod([0, 0.25, 0.02], [0, 0.25, oz + 0.02], 0.014, IRON, 5); k.rod([0, 0.25, oz], [0, 0.17, oz], 0.006, IRON, 4);
          k.box(0.14, 0.02, 0.14, IRON, ox, oy, oz); k.box(0.14, 0.02, 0.14, IRON, ox, oy + 0.3, oz); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.015, 0.3, 0.015, IRON, ox + sx * 0.065, oy, oz + sz * 0.065);
          k.cone(0.12, 0.12, IRON, ox, oy + 0.32, oz, 4); k.torus(0.04, 0.008, IRON, ox, oy + 0.5, oz, 0); fl.sph(0.05, '#ffd24a', ox, oy + 0.12, oz, 1, 1.4, 1, 6, 4); k.cyl(0.035, 0.035, 0.08, '#f0e6c8', ox, oy + 0.02, oz, 6);
          break;
        }
        case 'sconce': {
          k.box(0.06, 0.2, 0.04, IRON, 0, -0.1, 0.0); k.rod([0, -0.1, 0.02], [0, -0.1, 0.22], 0.015, IRON, 5); k.cyl(0.04, 0.05, 0.03, IRON, 0, -0.1, 0.22, 7); k.cyl(0.018, 0.02, 0.15, '#f0e6c8', 0, -0.07, 0.22, 6); fl.sph(0.017, '#ffd24a', 0, 0.12, 0.22, 1, 1.8, 1, 5, 4);
          break;
        }
        case 'mugrack': {
          k.box(1.0, 0.04, 0.1, '#4a3220', 0, 0, 0.04);
          for (let i = 0; i < 6; i++) { const x = -0.42 + i * 0.17; k.rod([x, 0.0, 0.08], [x, -0.07, 0.08], 0.007, IRON, 4); mug(k, x, -0.2, 0.08, R, false, ['#8a6a3a', '#a9adb4'][i % 2]); }
          break;
        }
        default: k.sph(0.1, col, 0, 0, 0, 1, 1, 1, 6, 4);
      }
    });
    return g;
  },
});

// ---------------------------------------------------------------- casco: estrutura de madeira, quinas, chaminé
registerPrimitive('pack:inn-shell', {
  label: 'Casco da taverna (madeiramento, quinas, chaminé)', category: 'Medieval', icon: '🏠', collider: 'none', surface: 'wood', defaults: { W: 14, D: 18, yBase: 3.0, yTop: 5.6, over: 0.4, chimZ: 5.5 },
  build(p) {
    const W = +p.W || 14, D = +p.D || 18, y0 = +p.yBase || 3.0, y1 = +p.yTop || 5.6, ov = +p.over || 0.4, cz = +p.chimZ || 5.5, g = grp();
    const hw = W / 2, hd = D / 2, ow = hw + ov + 0.3, od = hd + ov + 0.3;      // plano externo do andar de cima (face + meia espessura)
    // pedra: quinas (cunhais alternados), soco e chaminé grande
    M(g, colored(`inn-shell-st:${W}:${D}:${cz}`, (add, k) => {
      const R = rng(11);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 9; i++) { const long = i % 2 ? 0.62 : 0.4; k.box(long, 0.36, 0.4, mixc(STONE, '#a39a88', R() * 0.3), sx * (hw + 0.25) + (i % 2 ? sx * 0.11 : 0), i * 0.36, sz * (hd + 0.25) + (i % 2 ? 0 : sz * 0.11)); }
      k.box(W + 0.7, 0.45, D + 0.7, STONE3, 0, 0, 0, 0, 0, 0, [2, 3]);   // soco (só as faces laterais)
      // chaminé: corpo da lareira (lado de fora, +X), estreitando acima do telhado
      const x0 = hw + 0.25;
      k.box(1.6, 5.6, 3.1, STONE, x0 + 0.55, 0, cz); k.box(1.3, 3.6, 2.5, STONE, x0 + 0.5, 5.6, cz, 0, 0, 0);
      k.box(1.9, 0.18, 3.4, STONE2, x0 + 0.55, 5.55, cz); k.box(1.2, 0.22, 2.4, STONE2, x0 + 0.5, 9.2, cz); k.box(1.0, 0.3, 2.0, STONE3, x0 + 0.5, 9.4, cz);
      for (const dz of [-0.5, 0.5]) { k.box(0.5, 0.9, 0.5, '#6a6258', x0 + 0.5, 9.7, cz + dz); k.box(0.62, 0.08, 0.62, STONE2, x0 + 0.5, 10.55, cz + dz); k.box(0.34, 0.1, 0.34, '#1a1816', x0 + 0.5, 10.6, cz + dz); }
      for (let i = 0; i < 8; i++) k.box(1.7, 0.1, 3.2, STONE2, x0 + 0.55, 0.9 + i * 0.7, cz, 0, 0, 0, [2, 3]);
      // chaminé: fiadas de pedra salientes
      for (let j = 0; j < 12; j++) k.box(0.2, 0.34, 3.14 - (j % 3) * 0.1, mixc(STONE, '#8a8272', (j % 4) * 0.12), x0 + 1.36, 0.3 + j * 0.46, cz);
    }), texV('stone'));
    // madeira: vigas do andar de cima (frente/fundos/lados), consoles sob o balanço, caibros de empena, vigas e pontaletes internos
    M(g, colored(`inn-shell-wd:${W}:${D}:${y0}:${y1}`, (add, k) => {
      const faces = [{ z: od, ry: 0, L: W + 2 * ov, ax: 'x', s: 1 }, { z: -od, ry: PI, L: W + 2 * ov, ax: 'x', s: -1 }];
      for (const f of faces) {
        k.box(f.L + 0.14, 0.2, 0.16, '#2e2018', 0, y0 - 0.05, f.z * 1.0 + f.s * 0.0); k.box(f.L + 0.14, 0.18, 0.16, '#2e2018', 0, y1 - 0.18, f.z); k.box(f.L + 0.14, 0.14, 0.14, '#2e2018', 0, (y0 + y1) / 2 + 0.2, f.z);
        const n = Math.round(f.L / 1.9);
        for (let i = 0; i <= n; i++) { const x = -f.L / 2 + i * f.L / n; k.box(0.16, y1 - y0, 0.14, '#2e2018', x, y0, f.z); if (i < n) { const xm = x + f.L / n / 2; k.rod([x + 0.12, y0 + 0.2, f.z + f.s * 0.04], [xm - 0.1, y1 - 0.4, f.z + f.s * 0.04], 0.05, '#2e2018', 5); k.rod([x + f.L / n - 0.12, y0 + 0.2, f.z + f.s * 0.04], [xm + 0.1, y1 - 0.4, f.z + f.s * 0.04], 0.05, '#2e2018', 5); } }
      }
      for (const s of [-1, 1]) {
        const x = s * ow, L = D + 2 * ov, n = Math.round(L / 2.2);
        k.box(0.16, 0.2, L + 0.14, '#2e2018', x, y0 - 0.05, 0); k.box(0.16, 0.18, L + 0.14, '#2e2018', x, y1 - 0.18, 0); k.box(0.14, 0.14, L + 0.14, '#2e2018', x, (y0 + y1) / 2 + 0.2, 0);
        for (let i = 0; i <= n; i++) { const z = -L / 2 + i * L / n; k.box(0.14, y1 - y0, 0.16, '#2e2018', x, y0, z); if (i < n) { const zm = z + L / n / 2; k.rod([x + s * 0.04, y0 + 0.2, z + 0.12], [x + s * 0.04, y1 - 0.4, zm - 0.1], 0.05, '#2e2018', 5); k.rod([x + s * 0.04, y0 + 0.2, z + L / n - 0.12], [x + s * 0.04, y1 - 0.4, zm + 0.1], 0.05, '#2e2018', 5); } }
      }
      // pontas das vigas do piso (balanço) e consoles de canto
      for (let i = 0; i <= 14; i++) { const x = -hw + i * W / 14; for (const s of [-1, 1]) k.box(0.2, 0.22, ov + 0.28, '#3a281a', x, y0 - 0.3, s * (hd + (ov + 0.28) / 2 - 0.02)); }
      for (let i = 0; i <= 18; i++) { const z = -hd + i * D / 18; for (const s of [-1, 1]) k.box(ov + 0.28, 0.22, 0.2, '#3a281a', s * (hw + (ov + 0.28) / 2 - 0.02), y0 - 0.3, z); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.box(0.24, 0.3, 0.24, '#2e2018', sx * ow, y0 - 0.5, sz * od); k.rod([sx * ow, y0 - 0.1, sz * od], [sx * (hw + 0.1), y0 - 0.9, sz * (hd + 0.1)], 0.07, '#2e2018', 5); }
      // vigas de amarração e pontaletes dentro do salão (acima do mezanino) ao longo de X
      for (const z of [-hd + 6.4, 1.4, 5.2, 8.0]) { k.box(W - 0.2, 0.26, 0.24, '#2e2018', 0, y1 - 0.26, z); for (const x of [-hw / 2 - 0.4, hw / 2 + 0.4]) k.rod([x, y1 - 0.26, z], [x * 0.5, y1 + 1.5, z], 0.08, '#2e2018', 5); }
    }), vcol(0.9, 0));
    return g;
  },
});
