// V8 (D3a, 5.3 Vilas Medievais) — OBJETOS DA VILA: poço coberto (manivela, corda e balde), forja acesa com fole, kit do ferreiro (bigorna,
// cocho, armeiro, carvão), ponte de pedra em arco (chão andável + parapeitos), moinho de vento (velas giram), varal (balança), cercas de
// vime (wattle) e muros de pedra seca em polilinha, sulcos de carroça, poças refletivas, placas de ofício, lampiões, hortas, colmeias.
// Geometria FUNDIDA com cor por vértice (kit3d.colored, em cache pela chave); brasas/lanternas usam o material emissivo HDR do glowKit
// (mesmo programa para todas). Sem luzes aqui: o gerador põe as luzes de verdade (poucas) e os emissivos fazem o resto.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { colored, mat, vcol, rng, grp, M, part } from './kit3d.js';
import { GM } from './glowKit.js';
import { leafStrip, stem, patch, vec, grid, mossPatch, prng, shade } from './plantKit.js';
import { addPlants, swayMat, fitPlants, plume, cabbageHead } from './stallGoods3d.js';

const PI = Math.PI;
const tmp = g => { g.userData.temp = true; return g; };
const mixc = (a, b, t) => { const A = new THREE.Color(a), B = new THREE.Color(b); return '#' + A.lerp(B, t).getHexString(); };
const WOOD = ['#7a5230', '#6b4426', '#8a6038', '#5e3c22'], DARK = '#3d2a18', OAK = '#4e331d', IRON = '#3a3d42', STONE = ['#a89f8c', '#9a9282', '#b5ab97', '#8f887a', '#bdb3a0'];
const hashStr = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h >>> 0; };
const r2 = v => Math.round(v * 100) / 100;
const V = (g, key, fill, rough = 0.9, metal = 0) => M(g, colored(key, fill), vcol(rough, metal));
const NOSHADOW = m => { m.castShadow = false; return m; };
// V9 (4.1): objetos com planta usam o material que balança os vértices marcados (o resto fica parado). Todos os vv-prop e os
// postes do varal dividem o mesmo material: dentro do tower-decor eles continuam numa malha só.
const PV = (g, key, fill) => M(g, colored(key, fill), swayMat(0.9, 0, 'under'));

/** Segmentos de colisão de um polígono local (pts [x,z]) com o matrixWorld da raiz. */
function polySegs(e, root, pts, y0, y1) {
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.elements, sy = Math.hypot(m[4], m[5], m[6]) || 1;
  const W2 = (x, z) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]];
  const out = [];
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; out.push({ id: e.id, a: W2(a[0], a[1]), b: W2(b[0], b[1]), bottom: m[13] + y0 * sy, top: m[13] + y1 * sy, thickness: 0.1, move: true, vision: false, light: false, sound: false }); }
  return out;
}
/** Segmentos de colisão de uma polilinha (coords relativas à entidade; ys opcional) com espessura fina. */
function lineSegs(e, root, pts, ys, hgt) {
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.elements, sy = Math.hypot(m[4], m[5], m[6]) || 1;
  const W2 = (x, z) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]];
  const out = [];
  for (let i = 1; i < pts.length; i++) { const y = Math.min(ys?.[i - 1] ?? 0, ys?.[i] ?? 0); out.push({ id: e.id, a: W2(pts[i - 1][0], pts[i - 1][1]), b: W2(pts[i][0], pts[i][1]), bottom: m[13] + (y - 0.1) * sy, top: m[13] + (y + hgt) * sy, thickness: 0.12, move: true, vision: false, light: false, sound: false }); }
  return out;
}

// ---------------------------------------------------------------- poço coberto (manivela, corda e balde)
registerPrimitive('pack:vv-well', {
  label: 'Poço coberto (manivela e balde)', category: 'Medieval', icon: '⛲', collider: 'box', surface: 'stone', defaults: { v: 0 },
  build(p) {
    const v = (p.v | 0) % 2, g = grp();
    V(g, `vvwell:${v}`, (add, k) => {
      const R = rng(41 + v);
      // anel de pedra (blocos), água escura dentro, dois esteios, travessa com manivela, telhadinho de tábuas e corda
      for (let i = 0; i < 16; i++) { const a = i / 16 * PI * 2; for (let r = 0; r < 3; r++) k.box(0.5, 0.34, 0.34, mixc(STONE[(i + r) % 5], '#6a645a', R() * 0.25), Math.cos(a + r * 0.1) * 0.9, r * 0.33, Math.sin(a + r * 0.1) * 0.9, -a + r * 0.1); }
      k.cyl(0.78, 0.78, 0.04, '#0c1a1e', 0, 0.5, 0, 16);
      for (const s of [-1, 1]) { k.box(0.16, 2.2, 0.16, OAK, s * 0.95, 0.15, 0); k.rod([s * 0.95, 1.7, 0], [s * 0.5, 2.25, 0], 0.045, OAK, 4); }
      k.rod([-0.95, 1.55, 0], [1.1, 1.55, 0], 0.07, DARK, 6); k.box(0.1, 0.1, 0.5, DARK, 1.12, 1.55, 0.25); k.rod([1.1, 1.55, 0], [1.14, 1.55, 0.5], 0.035, IRON, 4);   // eixo e manivela
      k.cyl(0.14, 0.14, 0.5, WOOD[2], 0, 1.3, 0, 8, 0, PI / 2);                    // tambor com corda enrolada
      k.rod([0.0, 1.5, 0.12], [0.0, 0.75, 0.12], 0.014, '#b8a070', 4);               // corda
      k.cyl(0.14, 0.12, 0.2, WOOD[1], 0, 0.58, 0.12, 8); k.torus(0.14, 0.012, IRON, 0, 0.79, 0.12, PI / 2, 0); k.torus(0.13, 0.01, IRON, 0, 0.66, 0.12, PI / 2, 0);
      // telhado de duas águas com tábuas e cumeeira
      for (const sz of [-1, 1]) for (let i = 0; i < 6; i++) k.box(1.45, 0.05, 0.3, WOOD[(i + (sz > 0 ? 1 : 0)) % 4], 0, 2.05 + i * 0.1, sz * (0.62 - i * 0.09), 0, sz * 0.62);
      k.box(1.55, 0.09, 0.14, DARK, 0, 2.62, 0); k.box(0.12, 0.7, 0.12, OAK, 0, 2.0, 0);
      // balde no chão e pedras soltas
      k.cyl(0.14, 0.11, 0.2, WOOD[3], 1.25, 0, 0.9, 8); k.torus(0.14, 0.011, IRON, 1.25, 0.19, 0.9, PI / 2, 0);
      for (let i = 0; i < 5; i++) k.box(0.3 + R() * 0.2, 0.1, 0.25, STONE[i % 5], (R() - 0.5) * 2.6, 0, 1.25 + R() * 0.45, R() * 3);
    }, 0.9, 0);
    return g;
  },
});

// ---------------------------------------------------------------- forja acesa com fole
registerPrimitive('pack:vv-forge', {
  label: 'Forja do ferreiro (brasas, fole)', category: 'Medieval', icon: '🔥', collider: 'box', surface: 'stone', defaults: { v: 0 },
  build(p) {
    const g = grp();
    V(g, 'vvforge', (add, k) => {
      const R = rng(5);
      // bancada de pedra com leito de fogo, capela de ferro afunilando para a chaminé (parede de trás em z = −0.55), tuyère
      k.box(1.5, 0.95, 1.0, '#8a8272', -0.2, 0, 0.0);
      for (let i = 0; i < 9; i++) k.box(1.54, 0.1, 1.04, mixc('#8a8272', '#5e574c', R() * 0.5), -0.2, 0.05 + i * 0.1, 0);
      k.box(1.0, 0.1, 0.7, '#2b2825', -0.2, 0.95, 0.03); for (const s of [-1, 1]) k.box(0.08, 0.14, 0.7, '#4a4a50', -0.2 + s * 0.54, 0.95, 0.03);
      for (let i = 0; i < 14; i++) k.box(0.07 + R() * 0.05, 0.05, 0.07 + R() * 0.05, '#1c1a18', -0.55 + R() * 0.7, 1.0 + R() * 0.03, -0.18 + R() * 0.45, R() * 3);
      k.cyl(0.04, 0.05, 0.3, IRON, -0.2, 0.8, 0.46, 6, PI / 2);                    // bico do fole entrando na forja
      add(tmp(new THREE.CylinderGeometry(0.45, 0.85, 0.7, 4, 1, true)), '#3a3d42', -0.2, 1.55, -0.05, 0, PI / 4, 0);
      k.box(0.5, 1.0, 0.5, '#6a6258', -0.2, 1.88, -0.3);
      // fole: duas tábuas com couro em sanfona e cabo de madeira, ao lado da forja
      const bx = 1.05;
      k.box(0.7, 0.07, 0.5, WOOD[1], bx, 0.62, 0.15, 0.1); k.box(0.7, 0.07, 0.5, WOOD[1], bx, 0.98, 0.15, 0.1, 0, 0.07);
      for (let i = 0; i < 4; i++) k.box(0.62 - i * 0.02, 0.1, 0.44, mixc('#5a3a22', '#2a1a10', i % 2 ? 0.5 : 0.1), bx + 0.0, 0.68 + i * 0.075, 0.15, 0.1);
      k.rod([bx + 0.2, 0.9, 0.2], [bx + 0.55, 1.5, 0.55], 0.03, WOOD[0], 5); k.box(0.1, 0.1, 0.5, WOOD[0], bx + 0.62, 1.5, 0.55);
      k.box(0.14, 0.5, 0.14, DARK, bx - 0.1, 0, -0.1); k.box(0.14, 0.5, 0.14, DARK, bx + 0.3, 0, 0.4); k.rod([bx - 0.3, 0.62, 0.15], [-0.35, 0.8, 0.46], 0.025, IRON, 4);
    }, 0.92, 0);
    GM(g, 'vvforge-fire', (add, k) => {
      const R = rng(9);
      for (let i = 0; i < 10; i++) k.sph(0.05 + R() * 0.03, mixc('#ff6a1a', '#ffd070', R()), -0.55 + R() * 0.7, 1.04, -0.18 + R() * 0.45, 1, 0.6, 1, 5, 3);
    }, 3.2);
    return g;
  },
});

// ---------------------------------------------------------------- kit do ferreiro
// k: 'anvil' (bigorna sobre toco + martelo e tenaz), 'trough' (cocho de água), 'rack' (armeiro: espadas, machados e ferraduras), 'coal' (monte de carvão), 'quench' (barril de têmpera)
registerPrimitive('pack:vv-smith', {
  label: 'Peças do ferreiro', category: 'Medieval', icon: '⚒️', collider: 'box', surface: 'wood', defaults: { k: 'anvil' },
  build(p) {
    const kind = ['anvil', 'trough', 'rack', 'coal', 'quench'].includes(p.k) ? p.k : 'anvil', g = grp();
    V(g, `vvsm:${kind}`, (add, k) => {
      const R = rng(hashStr(kind));
      if (kind === 'anvil') {
        k.cyl(0.3, 0.34, 0.62, WOOD[2], 0, 0, 0, 10); for (let i = 0; i < 3; i++) k.torus(0.325 + i * 0.002, 0.012, IRON, 0, 0.1 + i * 0.22, 0, PI / 2);
        k.box(0.36, 0.14, 0.2, '#454850', 0, 0.62, 0); k.box(0.22, 0.14, 0.16, '#3a3d42', 0, 0.74, 0); k.box(0.78, 0.11, 0.2, '#4c5058', 0, 0.86, 0); k.cone(0.095, 0.3, '#4c5058', 0.5, 0.8, 0, 6, 0, -PI / 2 + 0.0);
            k.box(0.12, 0.03, 0.12, '#7a7f88', -0.15, 0.97, 0);
        k.rod([0.5, 0.62, 0.45], [0.7, 0.72, 0.55], 0.03, WOOD[0], 5); k.box(0.22, 0.1, 0.12, IRON, 0.75, 0.74, 0.55, 0.4);   // martelo caído no chão ao lado
        for (const s of [-1, 1]) k.rod([-0.6, 0.02, 0.5 + s * 0.04], [-0.92, 0.02, 0.5 + s * 0.12], 0.015, IRON, 4);          // tenaz
      } else if (kind === 'trough') {
        k.box(1.9, 0.6, 0.7, WOOD[1], 0, 0, 0); k.box(1.7, 0.04, 0.5, '#223a3e', 0, 0.56, 0); k.box(1.9, 0.07, 0.08, DARK, 0, 0.6, 0.3); k.box(1.9, 0.07, 0.08, DARK, 0, 0.6, -0.3);
        for (const s of [-1, 1]) { k.box(0.1, 0.62, 0.74, OAK, s * 0.85, 0, 0); } for (let i = 0; i < 4; i++) k.box(0.02, 0.5, 0.72, DARK, -0.7 + i * 0.47, 0.04, 0);
        k.rod([0.0, 0.64, 0.3], [0.0, 0.64, -0.3], 0.02, IRON, 4);
      } else if (kind === 'rack') {
        k.box(1.5, 0.1, 0.1, DARK, 0, 1.9, 0); k.box(1.5, 0.1, 0.1, DARK, 0, 1.05, 0); for (const s of [-1, 1]) k.box(0.1, 1.95, 0.1, DARK, s * 0.72, 0, 0);
        for (let i = 0; i < 4; i++) { const x = -0.5 + i * 0.33; if (i % 2) { k.box(0.06, 0.78, 0.015, '#9aa0aa', x, 1.1, 0.07); k.box(0.2, 0.04, 0.03, '#3a2a18', x, 1.88, 0.07); } else { k.box(0.045, 1.2, 0.015, '#9aa0aa', x, 0.75, 0.07); k.box(0.2, 0.04, 0.03, '#3a2a18', x, 0.72, 0.07); k.box(0.04, 0.12, 0.03, '#3a2a18', x, 0.62, 0.07); } }
        for (let i = 0; i < 7; i++) k.torus(0.07, 0.014, '#4a4a50', -0.6 + i * 0.2, 1.0, 0.07, 0, 0, PI * 1.6);       // ferraduras na barra de baixo
        k.rod([0.6, 1.85, 0.07], [0.45, 1.3, 0.07], 0.02, WOOD[0], 5); k.box(0.3, 0.2, 0.025, '#6a6e76', 0.6, 1.62, 0.07, 0.3);   // machado
      } else if (kind === 'coal') {
        for (let i = 0; i < 40; i++) { const a = R() * PI * 2, r = Math.sqrt(R()) * 0.55; k.box(0.08 + R() * 0.1, 0.06 + R() * 0.08, 0.08 + R() * 0.1, mixc('#18181a', '#34343a', R()), Math.cos(a) * r, (0.55 - r) * 0.5, Math.sin(a) * r, R() * 3, R() * 0.6); }
        k.box(0.6, 0.35, 0.4, WOOD[1], 0.8, 0, 0.1, 0.3); for (let i = 0; i < 4; i++) k.box(0.55, 0.03, 0.1, DARK, 0.8, 0.08 + i * 0.08, 0.3, 0.3);   // caixote de carvão
      } else {
        k.cyl(0.36, 0.34, 0.9, WOOD[1], 0, 0, 0, 12); for (const y of [0.1, 0.4, 0.75]) k.torus(0.37, 0.015, IRON, 0, y, 0, PI / 2); k.cyl(0.32, 0.32, 0.03, '#1b3236', 0, 0.86, 0, 12);
        k.rod([0.45, 0.1, 0.1], [0.45, 0.9, 0.1], 0.02, IRON, 4);
      }
    }, 0.9, 0);
    return g;
  },
});

// ---------------------------------------------------------------- ponte de pedra em arco (chão andável contínuo + parapeitos que bloqueiam)
// p: { len (ao longo de x), width (largura útil), rise (altura do arco no meio) }
const bridgeH = (x, L, rise, base) => base + rise * Math.max(0, 1 - Math.pow(2 * x / L, 2));
registerPrimitive('pack:vv-bridge', {
  label: 'Ponte de pedra em arco', category: 'Medieval', icon: '🌉', collider: 'none', surface: 'stone', defaults: { len: 13, width: 3.6, rise: 1.25 },
  build(p) {
    const L = Math.max(6, +p.len || 13), W = Math.max(2, +p.width || 3.6), rise = +p.rise || 1.25, base = 0.12, g = grp(), hw = W / 2;
    const key = `vvbr:${r2(L)}:${r2(W)}:${r2(rise)}`;
    V(g, key, (add, k) => {
      const R = rng(hashStr(key)), hw = W / 2, step = 0.5, a = L * 0.27, yb = x => (Math.abs(x) < a ? 0.18 + Math.sqrt(1 - (x / a) ** 2) * (rise + 0.2) : -0.5);
      // espandrel: fiadas de pedra de cada lado, do fundo do arco até a face do tabuleiro
      for (const s of [-1, 1]) for (let x = -L / 2 + step / 2; x < L / 2; x += step) {
        const top = bridgeH(x, L, rise, base) - 0.05, bot = yb(x);
        let y = bot; let r = 0;
        while (y < top - 0.02) { const hh = Math.min(0.3 + R() * 0.08, top - y); k.box(step * 0.98, hh, 0.5, mixc(STONE[Math.floor(R() * 5)], '#6a645a', R() * 0.2), x, y, s * (hw - 0.05), 0, 0, (R() - 0.5) * 0.015); y += hh + 0.01; r++; if (r > 10) break; }
      }
      // fundo do tabuleiro (soffit) entre as paredes e laje do piso de pedra
      for (let x = -L / 2 + step / 2; x < L / 2; x += step) {
        const top = bridgeH(x, L, rise, base), bot = Math.max(yb(x), top - 0.45);
        k.box(step * 1.02, Math.max(0.05, top - bot), W - 0.3, mixc('#7e776a', '#5a554c', R() * 0.3), x, bot, 0);
        k.box(step * 1.02, 0.08, W - 0.5, mixc('#9a9282', '#7a7264', R() * 0.4), x, top - 0.02, 0);
      }
      // aduelas (anel do arco) nas duas faces
      const nv = 15;
      for (const s of [-1, 1]) for (let i = 0; i <= nv; i++) { const th = i / nv * PI, x = Math.cos(th) * a, y = 0.18 + Math.sin(th) * (rise + 0.2); k.box(0.28, 0.46, 0.58, mixc('#cfc6b4', '#9a9282', R() * 0.3), x, y - 0.1, s * (hw - 0.05), 0, 0, th - PI / 2 + PI / 2 * 0); }
      // parapeitos de pedra com capa
      for (const s of [-1, 1]) for (let x = -L / 2 + 0.25; x < L / 2; x += 0.5) {
        const y = bridgeH(x, L, rise, base);
        k.box(0.5, 0.78, 0.4, mixc('#a89f8c', '#7a7264', R() * 0.3), x, y, s * (hw - 0.2));
        k.box(0.52, 0.1, 0.5, mixc('#bdb3a0', '#8f887a', R() * 0.3), x, y + 0.78, s * (hw - 0.2));
      }
      // pilares nas pontas
      for (const sx of [-1, 1]) for (const s of [-1, 1]) { const y = bridgeH(sx * (L / 2 - 0.2), L, rise, base); k.box(0.6, 1.1, 0.6, '#b5ab97', sx * (L / 2 - 0.2), y, s * (hw - 0.2)); k.box(0.7, 0.14, 0.7, '#cfc6b4', sx * (L / 2 - 0.2), y + 1.1, s * (hw - 0.2)); }
    }, 0.93, 0);
    // chão: faixa contínua invisível que segue o tabuleiro (raycast do visual desligado: só ela é chão)
    g.traverse(o => { if (o.isMesh) o.raycast = () => { }; });
    const n = Math.max(10, Math.ceil(L / 0.25)), wp = new Float32Array((n + 1) * 2 * 3), wi = [];
    for (let i = 0; i <= n; i++) { const x = -L / 2 + L * i / n, y = bridgeH(x, L, rise, base) + 0.04; wp.set([x, y, -hw + 0.4, x, y, hw - 0.4], i * 6); if (i < n) { const q = i * 2; wi.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } }
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(wp, 3)); wg.setIndex(wi); wg.computeVertexNormals(); wg.computeBoundingSphere();
    const walk = new THREE.Mesh(wg, mat('vvbridge-walk', () => { const m = new THREE.MeshBasicMaterial({ visible: false }); m.userData.surface = 'stone'; return m; }));
    walk.name = 'bridge-walk'; walk.castShadow = walk.receiveShadow = false; walk.userData.surface = 'stone'; walk.userData.noMerge = true;
    g.add(walk);
    return g;
  },
  segments(e, root) {
    const L = Math.max(6, +e.params?.len || 13), W = Math.max(2, +e.params?.width || 3.6), rise = +e.params?.rise || 1.25, base = 0.12, hw = W / 2 - 0.2;
    root.updateMatrixWorld(true);
    const m = root.matrixWorld.elements, sy = Math.hypot(m[4], m[5], m[6]) || 1, W2 = (x, z) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]];
    const out = [], n = Math.max(4, Math.round(L / 1.2));
    for (const z of [-hw, hw]) for (let i = 0; i < n; i++) {
      const x0 = -L / 2 + L * i / n, x1 = -L / 2 + L * (i + 1) / n, h0 = bridgeH(x0, L, rise, base), h1 = bridgeH(x1, L, rise, base);
      out.push({ id: e.id, a: W2(x0, z), b: W2(x1, z), bottom: m[13] + (Math.min(h0, h1) + 0.2) * sy, top: m[13] + (Math.max(h0, h1) + 0.8) * sy, thickness: 0.4, move: true, vision: false, light: false, sound: false });
    }
    return out;
  },
});
export const bridgeDeckY = bridgeH;

// ---------------------------------------------------------------- moinho de vento (torre de pedra, capa de madeira, 4 velas que giram devagar)
registerPrimitive('pack:vv-windmill', {
  label: 'Moinho de vento', category: 'Medieval', icon: '🌬️', collider: 'none', surface: 'stone', defaults: { v: 0 },
  build(p) {
    const g = grp();
    V(g, 'vvmill', (add, k) => {
      const R = rng(77);
      // torre troncocônica de pedra com fiadas, porta, janelinhas, cinta de madeira e capa cônica de tábuas
      for (let j = 0; j < 14; j++) { const y0 = j * 0.42, r0 = 2.45 - j * 0.045, r1 = 2.45 - (j + 1) * 0.045; add(tmp(new THREE.CylinderGeometry(r1, r0, 0.42, 14)), mixc(STONE[j % 5], '#6a645a', 0.1 + R() * 0.2), 0, y0 + 0.21, 0, 0, j * 0.2, 0); }
      for (const y of [0.12, 3.2, 5.8]) k.torus(2.5 - y * 0.045, 0.06, DARK, 0, y, 0, PI / 2);
      k.box(1.2, 2.1, 0.5, DARK, 0, 0, 2.38); k.box(1.0, 1.95, 0.3, WOOD[2], 0, 0, 2.5); k.box(1.5, 0.18, 0.55, '#8f887a', 0, 2.1, 2.4);
      for (const [a, y] of [[0.8, 2.4], [-0.7, 3.5], [2.4, 3.2], [-2.4, 4.2]]) { const r = 2.2 - y * 0.045; k.box(0.45, 0.7, 0.3, DARK, Math.sin(a) * r, y, Math.cos(a) * r, a); k.box(0.3, 0.55, 0.32, '#1c2630', Math.sin(a) * (r + 0.02), y + 0.07, Math.cos(a) * (r + 0.02), a); }
      add(tmp(new THREE.ConeGeometry(1.95, 1.7, 12)), '#5e3c22', 0, 6.6, 0, 0, 0, 0); k.cyl(2.0, 2.0, 0.35, DARK, 0, 5.8, 0, 14);
      for (let i = 0; i < 10; i++) k.box(0.1, 0.03, 1.7, mixc('#6b4426', '#3a2a1a', R() * 0.5), Math.sin(i / 10 * PI * 2) * 0.8, 6.6, Math.cos(i / 10 * PI * 2) * 0.8, i / 10 * PI * 2, 0, 0);
      k.cyl(0.07, 0.07, 1.4, DARK, 0, 7.2, 0, 6);
      // eixo das velas (hub) projetando-se na frente (+z)
      k.rod([0, 6.0, 1.0], [0, 6.0, 2.5], 0.12, '#2e2018', 8);
    }, 0.93, 0);
    const sails = new THREE.Group(); sails.position.set(0, 6.0, 2.55); part(sails); g.add(sails);
    const sm = M(sails, colored('vvmill-sails', (add, k) => {
      const R = rng(78);
      k.cyl(0.22, 0.22, 0.22, '#2e2018', 0, -0.11, 0, 10, PI / 2); k.sph(0.18, '#3a2a1a', 0, 0, 0.14, 1, 1, 1, 8, 5);
      for (let q = 0; q < 4; q++) {
        const a = q * PI / 2 + 0.2;                                // quatro braços com ripas e tela de lona
        add(tmp(new THREE.BoxGeometry(0.16, 5.0, 0.12)), '#4a3220', -Math.sin(a) * 2.5, Math.cos(a) * 2.5, 0, 0, 0, a);
        add(tmp(new THREE.BoxGeometry(0.95, 3.7, 0.03)), mixc('#d9ceb0', '#b8aa88', R() * 0.5), -Math.sin(a) * 2.9 + Math.cos(a) * 0.52, Math.cos(a) * 2.9 + Math.sin(a) * 0.52, 0.04, 0, 0, a);
        for (let i = 0; i < 7; i++) { const r = 1.1 + i * 0.5; add(tmp(new THREE.BoxGeometry(1.0, 0.045, 0.06)), '#4a3220', -Math.sin(a) * r + Math.cos(a) * 0.52, Math.cos(a) * r + Math.sin(a) * 0.52, 0.06, 0, 0, a); }
      }
    }), vcol(0.95, 0));
    part(sm);
    g.userData.animated = true;
    return { object: g, tick: (dt) => { sails.rotation.z += dt * 0.35; } };
  },
  segments(e, root) { const pts = []; for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2; pts.push([Math.cos(a) * 2.3, Math.sin(a) * 2.3]); } return polySegs(e, root, pts, 0, 7); },
});

// ---------------------------------------------------------------- polilinhas: cerca de vime (wattle) e muro de pedra seca
// p: { pts: [[x,z]…] relativos à entidade, ys: [y…] (relevo, relativo), hh (altura) }
function runBuild(p, kind) {
  const pts = (p.pts || []).map(q => [+q[0], +q[1]]), ys = p.ys || [], hh = +p.hh || (kind === 'wattle' ? 1.05 : 0.9), g = grp();
  if (pts.length < 2) return g;
  const key = `vvrun:${kind}:${hh}:${pts.map(q => r2(q[0]) + ',' + r2(q[1])).join(';')}:${ys.map(r2).join(',')}`;
  V(g, key, (add, k) => {
    const R = rng(hashStr(key)), moss = [];
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], ay = ys[i - 1] ?? 0, by = ys[i] ?? 0, len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(-(bz - az), bx - ax);
      const n = Math.max(2, Math.round(len / (kind === 'wattle' ? 0.32 : 0.55)));
      for (let q = 0; q < n; q++) {
        const t = (q + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ay + (by - ay) * t;
        if (kind === 'wattle') {
          // estacas verticais tortas e varas de salgueiro entrelaçadas (faixas alternadas à frente e atrás)
          k.box(0.05, hh * (0.9 + R() * 0.25), 0.05, WOOD[q % 4], x, y - 0.05, z, ang, (R() - 0.5) * 0.06, (R() - 0.5) * 0.06);
        } else {
          for (let r = 0; r < 3; r++) k.box(len / n * 1.05, hh / 3 + 0.02, 0.42 - r * 0.04, mixc(STONE[Math.floor(R() * 5)], '#6a645a', R() * 0.25), x + (R() - 0.5) * 0.04, y + r * hh / 3, z, ang);
          if (R() < 0.35) {
            const sl = Math.atan2(by - ay, len), ux = (bx - ax) / len, uz = (bz - az) / len;   // V9 (4.1): manta de musgo na capa
            moss.push({ at: [x, y + hh + 0.078, z], normal: [-Math.sin(sl) * ux, Math.cos(sl), -Math.sin(sl) * uz], color: ['#5f7a3a', '#6d8a45'][q % 2], seed: i * 101 + q });
          }
        }
      }
      if (kind === 'wattle') for (let r = 0; r < 5; r++) { const y0 = 0.12 + r * hh / 5.4, off = r % 2 ? 0.04 : -0.04; k.rod([ax, ay + y0, az - off * Math.cos(ang)], [bx, by + y0 + (R() - 0.5) * 0.04, bz - off * Math.cos(ang)], 0.022, mixc('#9a7a4a', '#6b4a28', R()), 4); }
      else k.box(len + 0.05, 0.08, 0.5, '#8f887a', (ax + bx) / 2, (ay + by) / 2 + hh, (az + bz) / 2, ang, 0, Math.atan2(by - ay, len));
    }
    for (let i = 0; i < pts.length; i++) if (kind === 'wattle') k.box(0.1, hh + 0.2, 0.1, DARK, pts[i][0], (ys[i] ?? 0) - 0.05, pts[i][1]);
    if (moss.length) addPlants(add, out => { for (const m of moss) mossPatch(out, { ...m, rx: 0.21, rz: 0.19, n: 6, h: 0.028, both: false }); });
  }, 0.95, 0);
  return g;
}
registerPrimitive('pack:vv-wattle', { label: 'Cerca de vime (wattle)', category: 'Medieval', icon: '🧺', collider: 'none', surface: 'wood', defaults: { pts: [[0, 0], [3, 0]], ys: [], hh: 1.05 }, hidden: true, build: p => runBuild(p, 'wattle'), segments: (e, root) => lineSegs(e, root, (e.params?.pts || []).map(q => [+q[0], +q[1]]), e.params?.ys, +e.params?.hh || 1.05) });
registerPrimitive('pack:vv-stonewall', { label: 'Muro de pedra seca', category: 'Medieval', icon: '🧱', collider: 'none', surface: 'stone', defaults: { pts: [[0, 0], [3, 0]], ys: [], hh: 0.9 }, hidden: true, build: p => runBuild(p, 'stone'), segments: (e, root) => lineSegs(e, root, (e.params?.pts || []).map(q => [+q[0], +q[1]]), e.params?.ys, +e.params?.hh || 0.9) });

// ---------------------------------------------------------------- sulcos de carroça (duas fitas escuras ao longo da estrada, seguindo o relevo)
// p: { pts: [[x, y, z]…] relativos à entidade (o eixo da estrada), gauge }
const rutMat = () => mat('vvrut', () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); return m; });
registerPrimitive('pack:vv-ruts', {
  label: 'Sulcos de carroça', category: 'Medieval', icon: '🛤️', collider: 'none', hidden: true, defaults: { pts: [], gauge: 0.62 },
  build(p) {
    const pts = (p.pts || []).map(q => q.map(Number)), gauge = +p.gauge || 0.62, g = grp();
    if (pts.length < 2) return g;
    const key = `vvruts:${gauge}:${pts.map(q => q.map(r2).join(',')).join(';')}`;
    const geo = colored(key, (add) => {
      const R = rng(hashStr(key));
      for (const side of [-1, 1]) {
        const pos = [], cols = [], idx = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
          const w = 0.1 + R() * 0.05, c = side * gauge, y = pts[i][1] + 0.02;
          pos.push(pts[i][0] + nx * (c - w), y, pts[i][2] + nz * (c - w), pts[i][0] + nx * (c + w), y, pts[i][2] + nz * (c + w));
          const sh = 0.2 + R() * 0.12; cols.push(sh, sh * 0.8, sh * 0.6, sh, sh * 0.8, sh * 0.6);
          if (i) { const q = (i - 1) * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
        }
        const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); gg.setIndex(idx); gg.computeVertexNormals();
        const ng = gg.toNonIndexed(); const n = ng.attributes.position.count, arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { const c = cols.slice(((idx[i] ?? 0) * 3), ((idx[i] ?? 0) * 3) + 3); arr[i * 3] = c[0]; arr[i * 3 + 1] = c[1]; arr[i * 3 + 2] = c[2]; }
        ng.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        ng.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
        ng.userData.temp = true;
        add(ng, '#ffffff');
      }
    });
    const m = new THREE.Mesh(geo, rutMat()); m.receiveShadow = true; m.castShadow = false; g.add(m);
    return g;
  },
});

// ---------------------------------------------------------------- poça refletiva (disco achatado e quase espelhado)
const puddleMat = () => mat('vvpuddle', () => new THREE.MeshStandardMaterial({ color: '#1d2a30', roughness: 0.04, metalness: 0.15, envMapIntensity: 2.2, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
registerPrimitive('pack:vv-puddle', {
  label: 'Poça d\'água', category: 'Medieval', icon: '💧', collider: 'none', hidden: true, defaults: { r: 0.9, v: 0 },
  build(p) {
    const r = Math.max(0.3, Math.min(2.4, +p.r || 0.9)), g = grp(), R = rng((p.v | 0) * 17 + 3);
    const sh = new THREE.Shape(); const n = 14;
    for (let i = 0; i < n; i++) { const a = i / n * PI * 2, rr = r * (0.8 + R() * 0.3) * (1 + 0.35 * Math.cos(a)); const x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.7; if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y); }
    const geo = new THREE.ShapeGeometry(sh); geo.rotateX(-PI / 2); geo.userData.shared = false;
    const m = new THREE.Mesh(geo, puddleMat()); m.receiveShadow = true; m.castShadow = false; m.position.y = 0.03; g.add(m);
    return g;
  },
});

// ---------------------------------------------------------------- horta (V9 4.1): repolho, cenoura, alho-poró e abóbora de verdade
function pumpkin(out, x, y, z, r, seed) {
  const R = prng(seed), turn = R() * PI, col = R() < 0.5 ? '#e07b1f' : '#c8601a';
  const prof = [[0.02, 0.4], [0.2, 0.92], [0.6, 1.0], [0.9, 0.66], [0.86, 0.1]];   // [altura, raio]: achatada, com covinha no alto
  grid(out, prof.map(([h, k]) => Array.from({ length: 10 }, (_, j) => { const g = turn - j / 10 * PI * 2, rr = r * k * (j % 2 ? 0.8 : 1); return [x + Math.cos(g) * rr, y + h * r * 1.35, z + Math.sin(g) * rr]; })),
    prof.map(([h]) => Array.from({ length: 10 }, (_, j) => shade(col, (j % 2 ? 0.72 : 1.06) * (0.8 + 0.25 * h)))), { closed: true });
  const top = y + r * 1.16;
  stem(out, { pts: [[x, top, z], [x + 0.008, top + 0.04, z], [x + 0.035, top + 0.062, z + 0.012]], r0: 0.018, r1: 0.009, sides: 4, color: '#6f7a3a' });
}
/** folha de abóbora: larga, com cinco lóbulos */
const lobed = s => s <= 0 ? 0.15 : s >= 1 ? 0.2 : (0.62 + 0.38 * Math.abs(Math.sin(s * PI * 2.5))) * Math.sin(Math.min(1, s * 1.15) * PI * 0.8 + 0.3);
/** Canteiro 2,2 × 1,3 m: quatro fileiras sobre a terra (y = 0,28), na ordem sorteada pela variante. */
function vegBed(out, sway, v, R) {
  for (let r = 0; r < 4; r++) {
    const z = -0.42 + r * 0.28, type = (r + v) % 4, from = out.pos.length / 3, jit = () => (R() - 0.5) * 0.05;
    if (type === 0) for (let i = 0; i < 4; i++) cabbageHead(out, [-0.8 + i * 0.53 + jit(), 0.28, z + jit()], 0.122 + R() * 0.012, i * 13 + r + v * 71);
    else if (type === 1) for (let i = 0; i < 5; i++) {
      const x = -0.9 + i * 0.45 + jit(), zz = z + jit();
      stem(out, { pts: [[x, 0.27, zz], [x, 0.317, zz]], r0: 0.03, r1: 0.024, sides: 5, color: '#e8772a', cap: true });
      for (let q = 0; q < 4; q++) plume(out, [x, 0.31, zz], q * 1.57 + R(), 1.0 + R() * 0.4, 0.24 + R() * 0.06, 0.9, q % 2 ? '#4d8f3a' : '#5aa044', 3, false);
    } else if (type === 2) for (let i = 0; i < 5; i++) {
      const x = -0.9 + i * 0.45 + jit(), zz = z + jit(), yaw = R() * PI;
      stem(out, { pts: [[x, 0.27, zz], [x, 0.37, zz]], r0: 0.026, r1: 0.019, sides: 4, color: '#eef0e0', tip: '#b8c8a0' });
      for (let q = 0; q < 5; q++) leafStrip(out, { base: [x, 0.33 + q * 0.008, zz], yaw: yaw + (q % 2) * PI + (R() - 0.5) * 0.35, el: 1.42 - (q >> 1) * 0.17, len: 0.26 + R() * 0.07, width: 0.042, droop: 0.35 + (q >> 1) * 0.35, segs: 3, cols: 2, color: q % 2 ? '#4f7f6a' : '#5f8f76', dark: 0.2 });
    } else {
      for (const [x, rr] of [[-0.55, 0.12], [0.35, 0.095]]) pumpkin(out, x + jit(), 0.275, z + jit(), rr, r * 7 + v * 11 + Math.round(x * 10) + 40);
      stem(out, { pts: [[-0.98, 0.29, z], [-0.55, 0.3, z + 0.05], [-0.1, 0.295, z - 0.04], [0.35, 0.3, z + 0.04], [0.95, 0.29, z - 0.02]], r0: 0.012, r1: 0.006, sides: 3, color: '#5f7a34' });
      for (let i = 0; i < 5; i++) {
        const x = -0.88 + i * 0.42 + jit(), yaw = (i % 2 ? 1 : -1) * (PI / 2) + (R() - 0.5) * 1.4;
        leafStrip(out, { base: [x, 0.35 + R() * 0.05, z], yaw, el: 0.35 + R() * 0.3, len: 0.14 + R() * 0.03, width: 0.17, droop: 0.7, fold: 0.18, segs: 5, color: i % 2 ? '#4c7a35' : '#5a8a3e', dark: 0.25, profile: lobed, both: false });
      }
    }
    sway(from, 0.28, 0.32);
  }
  fitPlants(out, 0, { y0: 0.28, top: 0.583, x: [-1.12, 1.12], z: [-0.66, 0.66] });
}

// ---------------------------------------------------------------- V9 (F4-P5c): samambaia e junco de verdade (plantKit)
const FERN_BOX = [[-0.88, 0.89, -0.86, 0.75], [-0.93, 0.94, -0.67, 0.94], [-0.74, 0.89, -0.835, 0.88], [-0.9, 0.93, -0.95, 0.81]];   // caixa de antes (x0, x1, z0, z1), por variante
/**
 * Fronde de samambaia: pecíolo curto e 13 pares de folíolos pontudos, inclinados para a ponta, encostados um no outro ao longo
 * da raque (a própria linha onde os dois lados se encontram). Contorno em lança: maiores a um terço, miúdos na ponta. 112 tri.
 */
function fernFrond(out, yaw, el, len, droop, color) {
  const { add, sub, norm } = vec, pairs = 13, side = [-Math.sin(yaw), 0, Math.cos(yaw)];
  const pt = s => {   // raque arqueada: a elevação cai ao longo do comprimento
    let p = [Math.cos(yaw) * 0.008, 0.02, Math.sin(yaw) * 0.008];
    for (let i = 0; i < 8; i++) { const e = el - droop * Math.pow(s * (i + 0.5) / 8, 1.4); p = add(p, [Math.cos(e) * Math.cos(yaw), Math.sin(e), Math.cos(e) * Math.sin(yaw)], len * s / 8); }
    return p;
  };
  stem(out, { pts: [pt(0), pt(0.16)], r0: len * 0.012, r1: len * 0.008, sides: 3, color: shade(color, 0.65) });
  for (let k = 0; k < pairs; k++) {
    const s = 0.14 + 0.82 * k / pairs, a = pt(s), b = pt(s + 0.82 / pairs), t = norm(sub(b, a)), ds = Math.hypot(...sub(b, a));
    const size = len * 0.21 * (s < 0.36 ? 0.7 + (s - 0.14) * 1.36 : 1 - (s - 0.36) * 1.2);
    for (const sd of [-1, 1]) {
      const d = norm([side[0] * sd + t[0] * 0.4, t[1] * 0.4 - 0.16, side[2] * sd + t[2] * 0.4]);
      const P = [a, add(add(a, d, size * 0.55), t, ds * 0.14), add(add(a, d, size), t, ds * 0.66), b];
      patch(out, P, [[0, 1, 2], [0, 2, 3]], [shade(color, 0.66), color, shade(color, 1.3), shade(color, 0.8)], { both: true, up: [0, 1, 0] });
    }
  }
  const end = pt(0.96), far = pt(1.06), w = len * 0.022;
  patch(out, [add(end, side, -w), add(end, side, w), far], [[0, 1, 2]], shade(color, 1.25), { both: true, up: [0, 1, 0] });
}
/** Samambaia: frondes arqueadas saindo do mesmo pé (as de fora deitam, uma em cada três fica em pé no miolo). */
function fernTuft(out, v, R) {
  const n = 9 + v;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2 + R() * 0.4, inner = i % 3 === 2;
    const len = inner ? 0.62 + R() * 0.16 : 0.98 + R() * 0.3;
    fernFrond(out, a, inner ? 1.3 + R() * 0.15 : 0.95 + R() * 0.3, len, inner ? 1.35 : 1.6 + R() * 0.3, shade(i % 2 ? '#3f7a3a' : '#4d8a42', 0.9 + R() * 0.25));
  }
  fitPlants(out, 0, { y0: 0.02, top: 0.66 });
  // lados: cada um vai exatamente à medida de antes (o fitPlants só encolhe, e nem toda variante tem fronde para aquele lado)
  const [x0, x1, z0, z1] = FERN_BOX[v];
  for (const [j, lo, hi] of [[0, x0, x1], [2, z0, z1]]) {
    let min = -1e-3, max = 1e-3;
    for (let i = j; i < out.pos.length; i += 3) { min = Math.min(min, out.pos[i]); max = Math.max(max, out.pos[i]); }
    for (let i = j; i < out.pos.length; i += 3) out.pos[i] *= out.pos[i] < 0 ? lo / min : hi / max;
  }
}
const REED_BOX = [[1.04, 1.56, 1.09], [1.15, 1.66, 1.09], [1.15, 1.63, 0.89], [1.05, 1.68, 0.99]];   // medidas de antes, por variante
/** Junco da margem: lâminas em faixa e 8 taboas (haste, espiga aveludada de perfil irregular e ponta fina). ≈ 700 tri. */
function reedTuft(out, v, R) {
  for (let i = 0; i < 22; i++) {
    const a = i * 2.39996 + R() * 0.5, d = 0.3 * Math.sqrt((i + 0.5) / 22);
    leafStrip(out, {
      base: [Math.cos(a) * d, 0, Math.sin(a) * d], yaw: a + (R() - 0.5) * 1.2, el: 1.22 + R() * 0.3, len: 0.8 + R() * 0.75, width: 0.044 + R() * 0.024,
      droop: 0.25 + R() * (i % 4 ? 0.5 : 1.3), fold: 0.3, segs: 3, cols: 2, twist: (R() - 0.5) * 1.6, color: i % 3 ? '#5f7f3a' : '#7d9446',
      tip: i % 5 ? undefined : '#b0a25c', dark: 0.3, profile: s => s >= 1 ? 0 : s <= 0 ? 0.75 : 1 - s * s * 0.7,
    });
  }
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * PI * 2 + R() * 0.7, d = 0.05 + R() * 0.2, lean = 0.06 + R() * 0.2, h = 0.95 + R() * 0.38;
    const x = Math.cos(a) * d, z = Math.sin(a) * d, tx = x + Math.cos(a) * lean, tz = z + Math.sin(a) * lean;
    stem(out, { pts: [[x, 0, z], [x + Math.cos(a) * lean * 0.38, h * 0.52, z + Math.sin(a) * lean * 0.38], [tx, h, tz]], r0: 0.012, r1: 0.008, sides: 3, color: '#6a7a38', tip: '#8a8a48' });
    const sl = 0.16 + R() * 0.06, sr = 0.026 + R() * 0.008, ux = Math.cos(a) * lean * 0.45, uz = Math.sin(a) * lean * 0.45, rows = [], cols = [];
    // perfil torneado: gargalo, ombro, barriga irregular e fecho. O anel gira de +x para -z: a face sai para fora (ver grid)
    for (const [t, k, shk] of [[0, 0.3, 0.75], [0.1, 0.94, 0.85], [0.52, 1.08, 1], [0.9, 0.9, 1.15], [1, 0.26, 1.3]]) {
      rows.push(Array.from({ length: 5 }, (_, j) => { const q = j / 5 * PI * 2, rr = sr * k * (0.86 + R() * 0.28); return [tx + ux * t * sl + Math.cos(q) * rr, h + sl * t, tz + uz * t * sl - Math.sin(q) * rr]; }));
      cols.push(Array.from({ length: 5 }, () => shade('#7a5030', shk * (0.8 + R() * 0.4))));
    }
    grid(out, rows, cols, { closed: true });
    const top = [tx + ux * sl, h + sl, tz + uz * sl];
    stem(out, { pts: [top, [top[0] + ux * 0.12, top[1] + 0.09 + R() * 0.05, top[2] + uz * 0.12]], r0: 0.008, r1: 0.001, sides: 3, color: '#9a8a50' });
  }
  const [w, h, dp] = REED_BOX[v];
  fitPlants(out, 0, { y0: 0, top: h - 0.004, x: [-w / 2, w / 2], z: [-dp / 2, dp / 2] });
}

// ---------------------------------------------------------------- objetinhos da vila (uma primitiva, vários tipos)
// k: firewood, sign:smith|baker|tailor|cobbler|potter (placa pendurada num braço de ferro), lamp (poste com lampião), horsetrough, veg, beehive, coop, ladder, bench
const SIGNS = new Set(['smith', 'baker', 'tailor', 'cobbler', 'potter', 'herbs']);
registerPrimitive('pack:vv-prop', {
  label: 'Objeto de vila', category: 'Medieval', icon: '🏘️', collider: 'box', surface: 'wood', hidden: true, defaults: { k: 'firewood', s: 'smith', v: 0 },
  build(p) {
    const kind = String(p.k || 'firewood'), sg = SIGNS.has(p.s) ? p.s : 'smith', v = (p.v | 0) % 4, g = grp();
    const key = `vvp:${kind}:${kind === 'sign' ? sg : ''}:${v}`;
    PV(g, key, (add, k) => {
      const R = rng(hashStr(key));
      switch (kind) {
        case 'firewood': {
          // pilha de lenha com cobertura de tábuas e dois esteios
          for (let r = 0; r < 4; r++) for (let i = 0; i < 7 - r; i++) add(tmp(new THREE.CylinderGeometry(0.075, 0.075, 0.95, 7)), i % 2 ? '#7a5030' : '#6a4426', (i - (6 - r) / 2) * 0.17, 0.09 + r * 0.15, 0, PI / 2, 0, 0);
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.07, 0.95, 0.07, DARK, sx * 0.6, 0, sz * 0.5);
          k.box(1.4, 0.04, 1.2, WOOD[v], 0, 0.95, 0, 0, 0, 0.04); break;
        }
        case 'sign': {
          // braço de ferro e placa de ofício pendurada por duas argolas (anexa à parede em z = 0 e avança para +z)
          k.box(0.1, 0.6, 0.1, '#2a2622', 0, -0.3, 0); k.rod([0, -0.04, 0.02], [0, -0.04, 1.0], 0.03, '#2a2622', 5); k.rod([0, -0.5, 0.02], [0, -0.1, 0.7], 0.025, '#2a2622', 4);
          k.rod([0, -0.07, 0.65], [0, -0.3, 0.65], 0.01, IRON, 3); k.rod([0, -0.07, 0.95], [0, -0.3, 0.95], 0.01, IRON, 3);
          const pc = { smith: '#3a3d46', baker: '#c8903a', tailor: '#7a2030', cobbler: '#5a3a22', potter: '#a0522d', herbs: '#3f6b3a' }[sg];
          k.box(0.05, 0.62, 0.62, '#4a3220', 0, -0.95, 0.8); k.box(0.06, 0.54, 0.54, pc, 0, -0.91, 0.8);
          const E = '#e8dcc0';
          if (sg === 'smith') { k.box(0.08, 0.12, 0.34, '#1a1a1e', 0, -0.95, 0.8); k.box(0.08, 0.06, 0.18, '#1a1a1e', 0, -0.86, 0.8); k.box(0.08, 0.1, 0.12, '#1a1a1e', 0, -1.05, 0.8); }
          else if (sg === 'baker') { k.box(0.08, 0.14, 0.36, E, 0, -0.9, 0.8, 0); k.sph(0.09, '#e0b060', 0.04, -0.86, 0.7, 0.8, 1, 1.2, 6, 4); k.sph(0.09, '#e0b060', 0.04, -0.86, 0.9, 0.8, 1, 1.2, 6, 4); }
          else if (sg === 'tailor') { k.box(0.08, 0.08, 0.4, E, 0, -0.9, 0.8, 0, 0, 0.5); k.box(0.08, 0.08, 0.4, E, 0, -0.9, 0.8, 0, 0, -0.5); }
          else if (sg === 'cobbler') { k.box(0.08, 0.24, 0.1, '#1a120c', 0, -0.88, 0.7); k.box(0.08, 0.08, 0.3, '#1a120c', 0, -1.0, 0.8); }
          else if (sg === 'potter') { k.lathe([[0.001, 0], [0.12, 0.02], [0.16, 0.14], [0.08, 0.3], [0.001, 0.3]], '#e8c898', 0.04, -1.08, 0.8, 8); }
          else { k.sph(0.12, E, 0.04, -0.92, 0.8, 0.6, 1.4, 1, 6, 4); }
          break;
        }
        case 'lamp': {
          // poste de madeira com lampião de ferro e vidro âmbar (a luz é emissiva; luz de verdade só em alguns)
          k.cyl(0.1, 0.13, 2.7, WOOD[2], 0, 0, 0, 8); k.box(0.32, 0.18, 0.32, STONE[1], 0, 0, 0, 0, 0, 0, [3]); k.rod([0, 2.6, 0], [0.42, 2.62, 0], 0.03, IRON, 5); k.rod([0, 2.3, 0], [0.34, 2.56, 0], 0.02, IRON, 4);
          k.box(0.2, 0.03, 0.2, IRON, 0.42, 2.12, 0); k.cone(0.15, 0.14, IRON, 0.42, 2.45, 0, 4); for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.014, 0.3, 0.014, IRON, 0.42 + sx * 0.09, 2.15, sz * 0.09);
          break;
        }
        case 'horsetrough': {
          k.box(2.2, 0.62, 0.75, WOOD[1], 0, 0, 0); k.box(2.0, 0.04, 0.55, '#223a3e', 0, 0.58, 0); for (const s of [-1, 1]) k.box(0.12, 0.66, 0.8, OAK, s * 1.0, 0, 0);
          for (const s of [-1, 1]) k.box(0.08, 0.5, 0.08, DARK, s * 0.6, 0, 0.42); k.rod([-0.8, 0.9, -0.5], [0.8, 0.9, -0.5], 0.04, DARK, 5); for (const s of [-1, 1]) k.rod([s * 0.8, 0, -0.5], [s * 0.8, 0.92, -0.5], 0.05, DARK, 5);
          break;
        }
        case 'veg': {
          // horta: canteiro de ripas com fileiras (repolho, cenoura, alho-poró, abóbora) — cor da variante
          k.box(2.2, 0.28, 1.3, '#4a3420', 0, 0, 0); k.box(2.3, 0.08, 0.08, WOOD[1], 0, 0.26, 0.64); k.box(2.3, 0.08, 0.08, WOOD[1], 0, 0.26, -0.64); k.box(0.08, 0.08, 1.3, WOOD[1], 1.13, 0.26, 0); k.box(0.08, 0.08, 1.3, WOOD[1], -1.13, 0.26, 0);
          addPlants(add, (out, sway) => vegBed(out, sway, v, R));
          break;
        }
        case 'beehive': {
          for (const sx of [-0.55, 0, 0.55]) { k.box(0.5, 0.06, 0.5, WOOD[1], sx, 0.5, 0); for (const px of [-0.2, 0.2]) for (const pz of [-0.2, 0.2]) k.box(0.05, 0.5, 0.05, DARK, sx + px, 0, pz); k.lathe([[0.001, 0], [0.22, 0], [0.24, 0.12], [0.18, 0.28], [0.08, 0.38], [0.001, 0.4]], '#d8b860', sx, 0.56, 0, 10); k.box(0.1, 0.05, 0.02, '#2a1a10', sx, 0.62, 0.2); }
          break;
        }
        case 'coop': {
          k.box(1.5, 0.7, 1.0, WOOD[v % 4], 0, 0.4, 0); for (const s of [-1, 1]) k.box(0.08, 0.4, 0.08, DARK, s * 0.6, 0, 0.35); for (const sz of [-1, 1]) k.box(1.7, 0.05, 0.65, '#5a3a22', 0, 1.1 + (sz > 0 ? 0.0 : 0.0), sz * 0.3, 0, sz * 0.5 * 0); k.box(1.7, 0.05, 1.15, '#5a3a22', 0, 1.1, 0, 0, 0, 0.0);
          k.box(0.35, 0.4, 0.04, '#2a1a10', 0.2, 0.55, 0.52); k.box(0.7, 0.04, 0.5, WOOD[1], 0.2, 0.28, 0.78, 0, 0, -0.3);
          break;
        }
        case 'ladder': {
          for (const s of [-1, 1]) k.rod([s * 0.22, 0, 0.1], [s * 0.2, 2.7, -0.05], 0.035, WOOD[2], 5); for (let i = 0; i < 9; i++) k.box(0.42, 0.04, 0.05, WOOD[1], 0, 0.25 + i * 0.28, 0.1 - i * 0.017);
          break;
        }
        case 'reeds': {
          // V9 (F4-P5c): tufo de juncos/taboas da margem do riacho; balança no vento como as outras plantas
          addPlants(add, (out, sway) => { reedTuft(out, v, R); sway(0, 0, REED_BOX[v][1]); });
          break;
        }
        case 'fern': {
          // V9 (F4-P5c): samambaia com frondes do plantKit (raque arqueada e folíolos); balança no vento
          addPlants(add, (out, sway) => { fernTuft(out, v, R); sway(0, 0.02, 0.63); });
          break;
        }
        default: k.box(1.4, 0.1, 0.4, WOOD[v % 4], 0, 0.45, 0); for (const s of [-1, 1]) k.box(0.1, 0.45, 0.36, DARK, s * 0.55, 0, 0);
      }
    }, 0.9, 0);
    if (kind === 'lamp') GM(g, 'vvlamp-glass', (add, k) => { k.box(0.13, 0.24, 0.13, '#ffc070', 0.42, 2.14, 0); }, 3.4);
    return g;
  },
});

// ---------------------------------------------------------------- varal que balança (dois postes, corda e panos)
registerPrimitive('pack:vv-clothesline', {
  label: 'Varal', category: 'Medieval', icon: '🧺', collider: 'none', hidden: true, defaults: { len: 4, v: 0 },
  build(p) {
    const Ln = Math.max(2, Math.min(7, +p.len || 4)), v = (p.v | 0) % 4, g = grp();
    PV(g, `vvcl:${Ln}`, (add, k) => { for (const s of [-1, 1]) { k.box(0.1, 2.4, 0.1, WOOD[1], s * Ln / 2, 0, 0); k.rod([s * Ln / 2, 2.3, 0], [s * Ln / 2 - s * 0.35, 1.95, 0], 0.03, WOOD[1], 4); } k.rod([-Ln / 2, 2.2, 0], [Ln / 2, 2.1, 0], 0.012, '#c8b890', 4); });
    const cloths = [], R = rng(v * 13 + 5), pal = ['#e8e0cc', '#a83a2a', '#3f6b8a', '#c8a050', '#e8e0cc', '#6a8a4a'];
    const n = Math.max(3, Math.round(Ln * 1.1));
    for (let i = 0; i < n; i++) {
      const pv = new THREE.Group(); pv.position.set(-Ln / 2 + (i + 0.5) * Ln / n, 2.15 - 0.05 * (i / n), 0); part(pv); g.add(pv);
      const hh = 0.55 + R() * 0.4, ww = 0.4 + R() * 0.4;
      const m = M(pv, colored(`vvcl-cloth:${i}:${v}`, (add, k) => k.box(ww, hh, 0.02, pal[(i + v) % pal.length], 0, -hh, 0)), vcol(0.95, 0)); part(m); m.castShadow = true;
      cloths.push(pv);
    }
    g.userData.animated = true;
    return { object: g, tick: (dt, t) => { for (let i = 0; i < cloths.length; i++) { cloths[i].rotation.x = Math.sin(t * 1.4 + i * 1.7) * 0.12; cloths[i].rotation.z = Math.sin(t * 0.9 + i) * 0.04; } } };
  },
});

registerFootprints({
  'vv-well': [2.4, 2.4, 1, 'Poço coberto'], 'vv-forge': [2.6, 1.6, 1, 'Forja do ferreiro'], 'vv-smith': [1.4, 1.0, 1, 'Peças do ferreiro'], 'vv-bridge': [13, 3.6, 0, 'Ponte de pedra em arco', 'none'],
  'vv-windmill': [5, 5, 0, 'Moinho de vento', 'none'], 'vv-wattle': [3, 0.3, 0, 'Cerca de vime', 'none'], 'vv-stonewall': [3, 0.5, 0, 'Muro de pedra seca', 'none'], 'vv-ruts': [1, 1, 0, 'Sulcos de carroça', 'none'],
  'vv-puddle': [1.5, 1.0, 0, 'Poça', 'none'], 'vv-prop': [1.2, 0.8, 1, 'Objeto de vila'], 'vv-clothesline': [4, 0.3, 0, 'Varal', 'none'],
});
