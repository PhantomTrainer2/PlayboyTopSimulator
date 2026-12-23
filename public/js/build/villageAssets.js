// V8 (D3a, 5.3 Vilas Medievais) — PEÇAS DAS CASAS DA VILA: casco de fora (frame de madeira, cruzes de Santo André, postigos,
// floreiras, alpendre), kit de telhado (palha grossa com musgo, cumeeira, águas-furtadas, chaminé torta) e as medidas compartilhadas
// com build/villageHouses.js. Tudo é geometria FUNDIDA com cor por vértice (kit3d.colored) em cache pela chave (tipo/medidas/espelho/
// variante): o material de cor por vértice e o de pedra do castelo ('castlev:stone') já existem, então nenhum programa de shader novo.
// Referencial local da casa: x = largura da fachada, z = profundidade, frente (porta) = +z, origem no centro da pegada, y = 0 no chão.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { colored, vcol, rng, grp, M } from './kit3d.js';
import { leafStrip, stem, curve, ovalLeaf, mossPatch, prng, shade } from './plantKit.js';
import { addPlants, swayMat, bloom } from './stallGoods3d.js';

const PI = Math.PI;
const tmp = g => { g.userData.temp = true; return g; };
const mixc = (a, b, t) => { const A = new THREE.Color(a), B = new THREE.Color(b); return '#' + A.lerp(B, t).getHexString(); };
export const OAKS = ['#3b2a1a', '#4a3322', '#2f2418'];
const STONES = ['#a89f8c', '#9a9282', '#b5ab97', '#8f887a'];
const SHUT = [['#3f6b4a', '#a83a2a'], ['#2f4f7a', '#8a6a2a'], ['#7a2a2a', '#3f6b4a'], ['#5a4a7a', '#c8a050']];
const BLOOM = ['#e8d84a', '#d84a6a', '#f2f0e8', '#a05ad8', '#f09040'];

// ---------------------------------------------------------------- medidas e aberturas (compartilhadas com villageHouses.js)
/** Dimensões base da fachada (x) × profundidade (z), em metros, por arquétipo: A camponês, B artesão, C ferreiro. */
export const HOUSE_DIMS = { A: [6, 8], B: [10, 8], C: [9, 7] };
/** Escala permitida (85–115%) em 5 degraus: poucas geometrias distintas em cache. */
export const HOUSE_SCALES = [0.85, 0.92, 1, 1.08, 1.15];
export const FLOOR_Y = 3.0;             // altura do 2º andar (o motor usa 3 m por nível)
const JET = 0.575;                       // eixo da parede de cima do artesão avança isto além do eixo da parede de baixo (face a +0,5 m)

/**
 * Medidas derivadas de um arquétipo: espessuras, alturas, telhado, chaminé e a lista de aberturas.
 * Aberturas: { f:'f|b|l|r' (frente/fundos/esquerda/direita), u (posição ao longo da parede), lv, wd, h, sill }.
 */
export function houseLayout(t, w, d) {
  const hw = w / 2, hd = d / 2;
  if (t === 'A') {
    return {
      t, w, d, hw, hd, thick: 0.4, wallH: 2.5, floors: 1, topY: 2.5, roofH: r2(w * 0.46), ov: 0.5, roofMat: 'thatch',
      door: { f: 'f', u: -0.18 * w, wd: 1.0, h: 2.05 },
      windows: [{ f: 'f', u: 0.24 * w, lv: 0, wd: 0.9, h: 1.0, sill: 1.0 }, { f: 'l', u: 0.1 * d, lv: 0, wd: 0.8, h: 0.9, sill: 1.05 }, { f: 'r', u: -0.2 * d, lv: 0, wd: 0.8, h: 0.9, sill: 1.05 }, { f: 'b', u: -0.2 * w, lv: 0, wd: 0.8, h: 0.9, sill: 1.05 }],
      chim: { x: 0.24 * w, z: -hd + 0.55, w: 1.3, d: 0.9 },
    };
  }
  if (t === 'B') {
    return {
      t, w, d, hw, hd, thick: 0.45, wallH: 3.0, upT: 0.3, upH: 2.6, floors: 2, topY: FLOOR_Y + 2.6, jet: JET, roofH: r2(d * 0.4), ov: 0.45, roofMat: 'roof-tiles',
      door: { f: 'f', u: -0.08 * w, wd: 1.1, h: 2.2 },
      windows: [
        { f: 'f', u: -0.34 * w, lv: 0, wd: 1.6, h: 1.25, sill: 0.85 }, { f: 'f', u: 0.3 * w, lv: 0, wd: 1.6, h: 1.25, sill: 0.85 },
        { f: 'l', u: 0.12 * d, lv: 0, wd: 0.9, h: 1.2, sill: 1.0 }, { f: 'r', u: 0.12 * d, lv: 0, wd: 0.9, h: 1.2, sill: 1.0 },
        { f: 'b', u: -0.27 * w, lv: 0, wd: 0.9, h: 1.2, sill: 1.0 }, { f: 'b', u: 0.27 * w, lv: 0, wd: 0.9, h: 1.2, sill: 1.0 },
        ...[-0.38, -0.13, 0.13, 0.38].map(k => ({ f: 'f', u: k * w, lv: 1, wd: 1.0, h: 1.2, sill: 0.9 })),
        { f: 'l', u: -0.2 * d, lv: 1, wd: 0.9, h: 1.1, sill: 0.95 }, { f: 'r', u: -0.2 * d, lv: 1, wd: 0.9, h: 1.1, sill: 0.95 },
        { f: 'b', u: -0.27 * w, lv: 1, wd: 0.9, h: 1.1, sill: 0.95 }, { f: 'b', u: 0.27 * w, lv: 1, wd: 0.9, h: 1.1, sill: 0.95 },
      ],
      chim: { x: -hw + 1.0, z: -hd + 1.0, w: 1.2, d: 1.1 },
    };
  }
  // C: ferreiro 9 × 7 + alpendre de 2,6 m na frente
  return {
    t, w, d, hw, hd, thick: 0.5, wallH: 3.0, floors: 1, topY: 3.0, roofH: r2(d * 0.34), ov: 0.45, roofMat: 'roof-tiles', porch: 2.6,
    door: { f: 'f', u: -0.12 * w, wd: 1.4, h: 2.3 },
    windows: [{ f: 'f', u: 0.3 * w, lv: 0, wd: 1.5, h: 1.0, sill: 1.0 }, { f: 'l', u: 0.0, lv: 0, wd: 0.9, h: 1.1, sill: 1.1 }, { f: 'b', u: -0.25 * w, lv: 0, wd: 0.9, h: 1.0, sill: 1.1 }],
    chim: { x: 0.26 * w, z: -hd + 0.6, w: 1.5, d: 1.0 },
  };
}
const r2 = v => Math.round(v * 100) / 100;

/** Posição, normal e tangente de uma abertura no referencial local (com espelho m). z da parede de cima do B avança pelo balanço. */
export function openingPose(L, o, mirror) {
  const mx = mirror ? -1 : 1, up = L.t === 'B' && o.lv === 1;
  const zf = up ? L.hd + L.jet : L.hd, xl = L.hw, zb = L.hd;
  let x, z, nx, nz, tx, tz;
  if (o.f === 'f') { x = o.u; z = zf; nx = 0; nz = 1; tx = 1; tz = 0; }
  else if (o.f === 'b') { x = o.u; z = -zb; nx = 0; nz = -1; tx = 1; tz = 0; }
  else if (o.f === 'l') { x = -xl; z = o.u; nx = -1; nz = 0; tx = 0; tz = 1; }
  else { x = xl; z = o.u; nx = 1; nz = 0; tx = 0; tz = 1; }
  return { x: x * mx, z, nx: nx * mx, nz, tx: tx * mx, tz };
}

const hashStr = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h >>> 0; };
const V = (g, key, fill, rough = 0.9, metal = 0) => M(g, colored(key, fill), vcol(rough, metal));

// ---------------------------------------------------------------- peças reutilizáveis
/** Postigos abertos (duas folhas) numa abertura. pose = openingPose. */
function shutters(k, pose, o, T, y0, pal, R) {
  const lw = o.wd / 2 - 0.02;
  for (const s of [-1, 1]) {
    const phi = 0.9 + (R() - 0.5) * 0.5;                      // abertura de cada folha (assimetria feita à mão)
    const hx = pose.x + pose.tx * s * (o.wd / 2 + 0.02) + pose.nx * (T / 2 + 0.03), hz = pose.z + pose.tz * s * (o.wd / 2 + 0.02) + pose.nz * (T / 2 + 0.03);
    const dx = pose.tx * s * Math.cos(phi) + pose.nx * Math.sin(phi), dz = pose.tz * s * Math.cos(phi) + pose.nz * Math.sin(phi);
    const col = pal[0];
    k.box(lw, o.h, 0.04, col, hx + dx * lw / 2, y0, hz + dz * lw / 2, Math.atan2(-dz, dx));
    k.box(lw * 0.9, 0.05, 0.05, mixc(col, '#000000', 0.3), hx + dx * lw / 2, y0 + o.h * 0.25, hz + dz * lw / 2 + 0.0, Math.atan2(-dz, dx));
    k.box(lw * 0.9, 0.05, 0.05, mixc(col, '#000000', 0.3), hx + dx * lw / 2, y0 + o.h * 0.72, hz + dz * lw / 2 + 0.0, Math.atan2(-dz, dx));
  }
}
/** Moldura de pedra/madeira da janela (verga e peitoril). */
function frame(k, pose, o, T, y0, col) {
  const ang = Math.atan2(-pose.tz, pose.tx);
  const ox = pose.nx * (T / 2 + 0.03), oz = pose.nz * (T / 2 + 0.03);
  k.box(o.wd + 0.2, 0.1, 0.12, col, pose.x + ox, y0 + o.h, pose.z + oz, ang);
  k.box(o.wd + 0.24, 0.07, 0.16, col, pose.x + ox, y0 - 0.07, pose.z + oz, ang);
  for (const s of [-1, 1]) k.box(0.07, o.h, 0.1, col, pose.x + pose.tx * s * (o.wd / 2 + 0.03) + ox, y0, pose.z + pose.tz * s * (o.wd / 2 + 0.03) + oz, ang);
}
/** Floreira sob a janela (caixa e terra). As plantas saem juntas depois (windowPlants): aqui só se anota onde ficam. */
function flowerBox(k, pose, o, T, y0, R, v, beds) {
  const ang = Math.atan2(-pose.tz, pose.tx), off = T / 2 + 0.17;
  const cx = pose.x + pose.nx * off, cz = pose.z + pose.nz * off, y = y0 - 0.2;
  k.box(o.wd * 0.95, 0.2, 0.26, '#6b4426', cx, y, cz, ang); k.box(o.wd * 0.9, 0.04, 0.2, '#3a2a18', cx, y + 0.2, cz, ang);
  const n = Math.round(o.wd * 7);
  for (let i = 0; i < n * 5; i++) R();   // V9: os mesmos sorteios de antes (postigos e chaminé não mudam)
  const vine = R() < 0.7;
  beds.push({ cx, cz, y: y + 0.22, tx: pose.tx, tz: pose.tz, nx: pose.nx, nz: pose.nz, wd: o.wd, vine, v, seed: Math.round((cx + 20) * 97) + Math.round(y * 31) + v });
}
/** V9 (4.1): flores de verdade na floreira, folhagem, folhas caindo pela frente e (às vezes) um ramo pendente em cada ponta. */
function windowPlants(out, sway, b) {
  const R = prng(b.seed), front = Math.atan2(b.nz, b.nx), green = ['#4f7a38', '#5f8f42', '#3f6a30'];
  const at = (u, w, h) => [b.cx + b.tx * u + b.nx * w, b.y + h, b.cz + b.tz * u + b.nz * w];
  const from = out.pos.length / 3;
  for (let i = 0; i < 18; i++) leafStrip(out, { base: at((i / 17 - 0.5) * b.wd * 0.84, (R() - 0.5) * 0.12, -0.01), yaw: front + (R() - 0.5) * 4, el: 0.55 + R() * 0.75, len: 0.16 + R() * 0.09, width: 0.1, droop: 1, segs: 3, cols: 2, color: green[i % 3], dark: 0.2 });
  for (let i = 0; i < 9; i++) {
    const p = at(((i + 0.5) / 9 - 0.5) * b.wd * 0.84 + (R() - 0.5) * 0.05, (R() - 0.5) * 0.09, -0.02);
    bloom(out, ['daisy', 'poppy', 'buttercup'][(i + b.v) % 3], BLOOM[(i + b.v) % BLOOM.length], p[0], p[1], p[2], R() * PI * 2, 0.5 + R() * 0.3, [b.nx * 0.05, b.nz * 0.05], 2.9);
  }
  sway(from, b.y, 0.26);
  for (let i = 0; i < 6; i++) leafStrip(out, { base: at(((i + 0.5) / 6 - 0.5) * b.wd * 0.86, 0.11, -0.005), yaw: front + (R() - 0.5) * 1.1, el: 0.55, len: 0.17 + R() * 0.12, width: 0.08, droop: 2.3, segs: 4, cols: 2, color: green[(i + 1) % 3], dark: 0.1 });
  if (!b.vine) return;
  for (const s of [-1, 1]) {
    const u = s * b.wd * 0.43, pts = curve([at(u, 0.09, 0), at(u + s * 0.03, 0.17, -0.06), at(u + s * 0.05, 0.16, -0.2 - R() * 0.1)], 4);
    stem(out, { pts, r0: 0.008, r1: 0.003, sides: 3, color: '#4f6a30' });
    for (let i = 1; i < pts.length; i++) ovalLeaf(out, { base: pts[i], dir: [b.tx * (i % 2 ? 1 : -1) + b.nx * 0.5, -0.4, b.tz * (i % 2 ? 1 : -1) + b.nz * 0.5], up: [b.nx, 0.4, b.nz], len: 0.06, width: 0.038, color: shade(green[i % 3], 1.1) });
  }
}
/** Fiadas de pedra irregulares na base de uma parede reta de a→b (em planta), altura h. */
function footing(k, a, b, hgt, thick, R, skip = null) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(L / 0.55)), ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    if (skip && skip(x, z)) continue;
    const h = hgt * (0.7 + R() * 0.5);
    k.box(L / n * 0.96, h, thick + 0.1 + R() * 0.04, STONES[Math.floor(R() * 4)], x, 0, z, ang);
  }
}
/** Tábuas de madeira vertical/viga entre dois pontos de largura/altura dadas (haste quadrada). */
function beam(k, a, b, th, col) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = (b[2] ?? 0) - (a[2] ?? 0), L = Math.hypot(dx, dy, dz);
  k.rod(a, b, th / 2, col, 4);
  return L;
}

// ---------------------------------------------------------------- casco da casa (fora)
// p: { t:'A'|'B1'|'B2'|'C', w, d, m (espelho 0/1), v (variante de cor 0..2) }.  B1 = térreo de pedra, B2 = andar de cima enxaimel (nível 1).
registerPrimitive('pack:vv-shell', {
  label: 'Casco de casa de vila', category: 'Medieval', icon: '🏠', collider: 'none', surface: 'wood', hidden: true, defaults: { t: 'A', w: 6, d: 8, m: 0, v: 0 },
  build(p) {
    const t = ['A', 'B1', 'B2', 'C'].includes(p.t) ? p.t : 'A', w = +p.w || 6, d = +p.d || 8, mir = p.m ? 1 : 0, v = (p.v | 0) % 3;
    const L = houseLayout(t[0], w, d), g = grp(), hw = L.hw, hd = L.hd, mx = mir ? -1 : 1, oak = OAKS[v], pal = SHUT[v % SHUT.length];
    const key = `vvsh:${t}:${r2(w)}:${r2(d)}:${mir}:${v}`;
    const shell = V(g, key, (add, k) => {
      const R = rng(hashStr(key)), beds = [];
      const wins = L.windows.filter(o => (t === 'B2' ? o.lv === 1 : t === 'B1' ? o.lv === 0 : true));
      if (t === 'A') {
        // pedras de fundação irregulares, quatro cantos de madeira tortos, viga de topo e remendos onde o reboco caiu (palha de salgueiro)
        const T = L.thick, H = L.wallH, dx = L.door.u * mx;
        const dskip = (x, z) => z > hd - 0.3 && Math.abs(x - dx) < L.door.wd / 2 + 0.2;
        footing(k, [-hw, hd], [hw, hd], 0.4, T, R, dskip); footing(k, [-hw, -hd], [hw, -hd], 0.4, T, R); footing(k, [-hw, -hd], [-hw, hd], 0.4, T, R); footing(k, [hw, -hd], [hw, hd], 0.4, T, R);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(0.2, H + 0.1, 0.2, oak, sx * (hw + 0.02), 0, sz * (hd + 0.02), 0, (R() - 0.5) * 0.03, (R() - 0.5) * 0.03);
        k.box(w + 0.4, 0.16, 0.22, oak, 0, H - 0.08, hd + 0.01, (R() - 0.5) * 0.01); k.box(w + 0.4, 0.16, 0.22, oak, 0, H - 0.08, -hd - 0.01);
        k.box(0.22, 0.16, d + 0.4, oak, -hw - 0.01, H - 0.08, 0); k.box(0.22, 0.16, d + 0.4, oak, hw + 0.01, H - 0.08, 0);
        // remendos de trama de vime à mostra onde o reboco caiu: painel escuro + varas horizontais (eixo da parede em ry)
        for (const [fx, fz, fa] of [[-0.62 * hw, hd + 0.22, 0], [0.5 * hw, -hd - 0.22, PI], [-hw - 0.22, 0.3 * hd, PI / 2], [hw + 0.22, -0.4 * hd, PI / 2]]) {
          const px = mir ? -fx : fx, c = Math.cos(fa), s = Math.sin(fa);
          k.box(0.95, 0.75, 0.03, '#5a4630', px, 0.5, fz, fa);
          for (let i = 0; i < 6; i++) { const y = 0.58 + i * 0.1 + (R() - 0.5) * 0.02; k.rod([px - c * 0.45, y, fz + s * 0.45 + 0.02], [px + c * 0.45, y, fz - s * 0.45 + 0.02], 0.012, '#8a6a3a', 4); }
        }
        // moldura da porta e degrau de pedra
        const ddx = dx, jx = L.door.wd / 2 + 0.07;
        for (const s of [-1, 1]) k.box(0.14, L.door.h + 0.1, 0.2, oak, ddx + s * jx, 0, hd + 0.02, 0, 0, (R() - 0.5) * 0.02);
        k.box(L.door.wd + 0.36, 0.14, 0.24, oak, ddx, L.door.h + 0.03, hd + 0.02); k.box(L.door.wd + 0.5, 0.18, 0.55, STONES[1], ddx, 0, hd + 0.4, 0);
        // postigos nas janelas
        for (const o of wins) { const pose = openingPose(L, o, mir); shutters(k, pose, o, T, o.sill, pal, R); frame(k, pose, o, T, o.sill, oak); }
        // peito da chaminé por dentro (do chão ao topo da parede): pedra escura, boca da lareira
        const c = L.chim, cx = c.x * mx;
        k.box(c.w, H + 0.1, c.d, '#8a8272', cx, 0, c.z); k.box(c.w + 0.2, 0.15, c.d + 0.1, '#6a6258', cx, 1.45, c.z + 0.05);
        for (let j = 0; j < 8; j++) k.box(c.w + 0.04, 0.24, c.d + 0.04, mixc('#8a8272', '#5e574c', R() * 0.5), cx, 0.1 + j * 0.3, c.z + (R() - 0.5) * 0.02);
      } else if (t === 'B1') {
        const T = L.thick, H = L.wallH;
        // cunhais de pedra alternados nas quinas e verga/peitoril das janelas; soco; consoles curvos sob o balanço
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 7; i++) { const lg = i % 2 ? 0.7 : 0.45; k.box(lg, 0.4, 0.5, mixc('#cfc6b4', '#8f887a', R() * 0.3), sx * (hw + 0.02 + (i % 2 ? 0.0 : 0.03)) + sx * (i % 2 ? 0 : -0.1), i * 0.42, sz * (hd + 0.02), 0); }
        k.box(w + 0.7, 0.35, d + 0.7, '#a39a88', 0, 0, 0, 0, 0, 0, [2, 3]);
        const dx = L.door.u * mx;
        for (const o of wins) { const pose = openingPose(L, o, mir); frame(k, pose, o, T, o.sill, '#cfc6b4'); if (o.f !== 'f') shutters(k, pose, o, T, o.sill, pal, R); }
        // moldura de loja: pilares e verga de madeira ao redor da porta e vitrines; ombreira de pedra
        for (const s of [-1, 1]) k.box(0.2, L.door.h + 0.15, 0.3, oak, dx + s * (L.door.wd / 2 + 0.1), 0, hd + 0.02);
        k.box(L.door.wd + 0.6, 0.2, 0.32, oak, dx, L.door.h + 0.05, hd + 0.02); k.box(L.door.wd + 0.8, 0.18, 0.6, STONES[2], dx, 0, hd + 0.4);
        for (const o of wins.filter(q => q.f === 'f')) { const px = o.u * mx; k.box(o.wd + 0.3, 0.16, 0.3, oak, px, o.sill + o.h + 0.02, hd + 0.04); k.box(o.wd + 0.2, 0.09, 0.42, oak, px, o.sill - 0.02, hd + 0.12); }   // vitrine: verga e balcão de madeira projetado
        // consoles (mãos-francesas) sob a viga do balanço
        const nb = Math.round(w / 1.25);
        for (let i = 0; i <= nb; i++) { const x = -hw + i * w / nb; k.box(0.2, 0.28, L.jet + 0.12, oak, x, FLOOR_Y - 0.32, hd + (L.jet - 0.1) / 2); k.rod([x, FLOOR_Y - 0.3, hd + L.jet - 0.05], [x, FLOOR_Y - 0.95, hd + 0.2], 0.055, oak, 5); }
        k.box(w + 0.2, 0.28, 0.3, oak, 0, FLOOR_Y - 0.14, hd + L.jet - 0.05);          // viga do balanço
        // braço de ferro da placa de ofício na quina da frente
        const sx = (hw - 0.2) * mx; k.box(0.1, 0.5, 0.1, '#2a2622', sx, 2.4, hd + 0.34); k.rod([sx, 2.62, hd + 0.3], [sx, 2.62, hd + 1.35], 0.03, '#2a2622', 5); k.rod([sx, 2.3, hd + 0.3], [sx, 2.6, hd + 1.0], 0.025, '#2a2622', 4);
        // peito da chaminé (térreo)
        const c = L.chim, cx = c.x * mx; k.box(c.w, FLOOR_Y, c.d, '#8a8272', cx, 0, c.z);
        for (let j = 0; j < 9; j++) k.box(c.w + 0.04, 0.26, c.d + 0.04, mixc('#8a8272', '#5e574c', R() * 0.5), cx, 0.1 + j * 0.33, c.z);
      } else if (t === 'B2') {
        // andar de cima: enxaimel com montantes, travessas, cruzes de Santo André em cada painel, floreiras, postigos e janelas emolduradas
        const zf = hd + L.jet + L.upT / 2 + 0.04, h0 = FLOOR_Y, hU = L.upH, hh = hU - 0.05;
        const ow = hw + L.upT / 2 + 0.04, zb = -hd - L.upT / 2 - 0.04, zfl = hd + L.jet;
        const nP = Math.max(3, Math.round(w / 2));
        k.box(w + 0.5, 0.17, 0.12, oak, 0, h0, zf); k.box(w + 0.5, 0.17, 0.12, oak, 0, h0 + hU - 0.18, zf); k.box(w + 0.5, 0.13, 0.1, oak, 0, h0 + hU * 0.5 + 0.05, zf);
        for (let i = 0; i <= nP; i++) {
          const x = -w / 2 + i * w / nP; k.box(0.16, hU, 0.12, oak, x, h0, zf);
          if (i < nP) {
            const xm = x + w / nP / 2, hl = w / nP / 2 - 0.12, hv = hU * 0.5 - 0.2, ctr = i % 2 === 0;
            const hasWin = wins.some(o => o.f === 'f' && Math.abs(o.u * mx - xm) < w / nP * 0.5 && o.lv === 1);
            if (!hasWin || R() < 0.5) {
              k.rod([xm - hl, h0 + 0.2, zf + 0.01], [xm + hl, h0 + hU * 0.5 - 0.08, zf + 0.01], 0.045, oak, 4); k.rod([xm + hl, h0 + 0.2, zf + 0.01], [xm - hl, h0 + hU * 0.5 - 0.08, zf + 0.01], 0.045, oak, 4);
              k.rod([xm - hl, h0 + hU * 0.5 + 0.12, zf + 0.01], [xm + hl, h0 + hU - 0.22, zf + 0.01], 0.045, oak, 4); k.rod([xm + hl, h0 + hU * 0.5 + 0.12, zf + 0.01], [xm - hl, h0 + hU - 0.22, zf + 0.01], 0.045, oak, 4);
            } else if (ctr) { k.rod([xm - hl, h0 + hU - 0.4, zf + 0.01], [xm, h0 + hU - 0.1, zf + 0.01], 0.04, oak, 4); k.rod([xm + hl, h0 + hU - 0.4, zf + 0.01], [xm, h0 + hU - 0.1, zf + 0.01], 0.04, oak, 4); }
          }
        }
        // laterais e fundos: travessas e montantes com uma cruz grande
        for (const s of [-1, 1]) {
          const x = s * ow, Ln = d + L.jet + 0.2, zc = (L.jet - 0.0) / 2, n = Math.max(3, Math.round(Ln / 2));
          k.box(0.12, 0.17, Ln, oak, x, h0, zc); k.box(0.12, 0.17, Ln, oak, x, h0 + hU - 0.18, zc);
          for (let i = 0; i <= n; i++) k.box(0.12, hU, 0.16, oak, x, h0, zc - Ln / 2 + i * Ln / n);
          const q = Math.round(n / 2); void q;
          k.rod([x, h0 + 0.2, zc - 0.9], [x, h0 + hU - 0.25, zc + 0.9], 0.04, oak, 4); k.rod([x, h0 + 0.2, zc + 0.9], [x, h0 + hU - 0.25, zc - 0.9], 0.04, oak, 4);
        }
        k.box(w + 0.5, 0.17, 0.1, oak, 0, h0, zb); k.box(w + 0.5, 0.17, 0.1, oak, 0, h0 + hU - 0.18, zb);
        for (let i = 0; i <= nP; i++) k.box(0.14, hU, 0.1, oak, -w / 2 + i * w / nP, h0, zb);
        for (const o of wins) {
          const pose = openingPose(L, o, mir), Tw = L.upT, y0 = FLOOR_Y + o.sill;
          frame(k, pose, o, Tw, y0, oak);
          shutters(k, pose, o, Tw, y0, pal, R);
          if (o.f === 'f') flowerBox(k, pose, o, Tw, y0, R, v, beds);
        }
        if (beds.length) addPlants(add, (out, sway) => { for (const b of beds) windowPlants(out, sway, b); });
        // empena: as pontas das vigas do piso do balanço aparecem sob a viga
        void zfl;
        // peito da chaminé (andar de cima)
        const c = L.chim, cx = c.x * mx; k.box(c.w, hU, c.d, '#8a8272', cx, FLOOR_Y, c.z);
      } else {
        // C: ferreiro — soco e quinas de pedra, alpendre com pilares e viga, ferraduras nos pilares, placa de bigorna, peito da forja
        const T = L.thick, por = L.porch, dx = L.door.u * mx;
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 7; i++) { const lg = i % 2 ? 0.75 : 0.5; k.box(lg, 0.42, 0.55, mixc('#bdb3a0', '#8f887a', R() * 0.35), sx * (hw + 0.02) + sx * (i % 2 ? 0 : -0.1), i * 0.43, sz * (hd + 0.02)); }
        k.box(w + 0.7, 0.3, d + 0.7, '#a39a88', 0, 0, 0, 0, 0, 0, [2, 3]);
        for (const o of wins) { const pose = openingPose(L, o, mir); frame(k, pose, o, T, o.sill, '#cfc6b4'); }
        for (const s of [-1, 1]) k.box(0.18, L.door.h + 0.1, 0.34, oak, dx + s * (L.door.wd / 2 + 0.09), 0, hd + 0.02);
        k.box(L.door.wd + 0.5, 0.2, 0.34, oak, dx, L.door.h + 0.02, hd + 0.02);
        const py = 2.2, nx = [-hw + 0.3, -hw / 3, hw / 3, hw - 0.3].map(x => x), pz = hd + por - 0.25;
        for (const x0 of nx) { const x = x0; k.cyl(0.14, 0.16, py, oak, x, 0, pz, 7); k.box(0.34, 0.12, 0.34, STONES[1], x, 0, pz); k.rod([x, py - 0.1, pz], [x, py - 0.75, pz - 0.7], 0.05, oak, 4); k.rod([x, py - 0.1, pz], [x + (x < 0 ? 0.7 : -0.7), py - 0.75, pz], 0.05, oak, 4); }
        k.box(w + 0.3, 0.26, 0.26, oak, 0, py - 0.05, pz); k.box(0.22, 0.26, por + 0.1, oak, -hw + 0.3, py - 0.05, hd + por / 2 - 0.1); k.box(0.22, 0.26, por + 0.1, oak, hw - 0.3, py - 0.05, hd + por / 2 - 0.1);
        for (let i = 0; i < 9; i++) k.box(0.1, 0.12, por, oak, -hw + 0.4 + i * (w - 0.8) / 8, py + 0.12, hd + por / 2 - 0.15);
        // ferraduras e ferramentas penduradas nos pilares
        for (const x of [nx[1], nx[2]]) for (let i = 0; i < 3; i++) k.torus(0.1, 0.017, '#4a4a50', x, 1.6 - i * 0.18, pz + 0.17, 0, 0, PI * 1.6);
        // placa de ofício (bigorna num escudo) pendurada no pilar da esquerda
        k.rod([nx[0], py - 0.3, pz + 0.05], [nx[0], py - 0.3, pz + 0.85], 0.03, '#2a2622', 5); k.box(0.7, 0.5, 0.05, '#4a3220', nx[0], py - 1.0, pz + 0.85);
        // peito da forja (até o topo da parede)
        const c = L.chim, cx = c.x * mx; k.box(c.w, L.wallH, c.d, '#7a7266', cx, 0, c.z);
        for (let j = 0; j < 9; j++) k.box(c.w + 0.05, 0.27, c.d + 0.05, mixc('#7a7266', '#4e4840', R() * 0.55), cx, 0.1 + j * 0.34, c.z);
      }
    }, 0.92, 0);
    if (t === 'B2') shell.material = swayMat(0.92, 0, 'flower');   // V9 (4.1): só as flores balançam (vértices marcados)
    return g;
  },
});

// ---------------------------------------------------------------- kit do telhado: sobre o telhado do motor (palha/telha), com tudo que fica acima dos beirais
// p: { t:'A'|'B'|'C', w, d (pegada do telhado), h, ov, m, v, cx, cz (deslocamento do eixo), chim:[x,z,w,d] (local) }. Para a palha (A):
// borda grossa (30–40 cm) nos beirais, cumeeira em rolo com cruzetas, faixas de camadas e manchas de musgo. B: cumeeira de telha e 2 águas-furtadas.
registerPrimitive('pack:vv-roofkit', {
  label: 'Detalhes do telhado de casa de vila', category: 'Medieval', icon: '🏠', collider: 'none', surface: 'tile', hidden: true, defaults: { t: 'A', w: 6.4, d: 8.4, h: 2.9, ov: 0.5, m: 0, v: 0 },
  build(p) {
    const t = ['A', 'B', 'C'].includes(p.t) ? p.t : 'A', mir = p.m ? 1 : 0, v = (p.v | 0) % 3, g = grp();
    let w = Math.max(1, +p.w || 6), d = Math.max(1, +p.d || 8);
    const swap = d > w; if (swap) [w, d] = [d, w];
    const h = +p.h || 2.5, ov = +p.ov || 0.5, cm = Array.isArray(p.chim) ? p.chim.map(Number) : null;
    const key = `vvrk:${t}:${r2(w)}:${r2(d)}:${r2(h)}:${r2(ov)}:${swap ? 1 : 0}:${mir}:${v}:${cm ? cm.map(r2).join(',') : ''}`;
    const inner = new THREE.Group(); g.add(inner); if (swap) inner.rotation.y = PI / 2;
    const L = w / 2 + ov, H = d / 2 + ov, drop = h * ov / (d / 2), ye = -drop, sl = Math.atan2(h, d / 2), sLen = Math.hypot(d / 2, h) + ov / Math.cos(sl);
    // posição na água: u ao longo da encosta (0 = beiral, sLen = cumeeira) e n = afastamento normal; sgn = +1 água +z, −1 água −z
    const onSlope = (sgn, u, n) => [sgn * (H - Math.cos(sl) * u + Math.sin(sl) * n), ye + Math.sin(sl) * u + Math.cos(sl) * n];   // → [z, y]
    const surfY = zc => h * (1 - Math.min(1, Math.abs(zc) / (d / 2)));
    V(inner, key, (add, k) => {
      const R = rng(hashStr(key));
      if (t === 'A') {
        const cols = ['#c9a85a', '#b8964a', '#d6b866', '#a88444'], moss = [];
        for (const sgn of [-1, 1]) {
          // borda grossa do beiral (rolo de palha) e franja irregular
          const [zb, yb] = onSlope(sgn, 0.12, 0.12);
          const ex = L * 2;
          add(tmp(new THREE.BoxGeometry(ex, 0.34, 0.34)), cols[1], 0, yb, zb, sgn * -sl, 0, 0);
          for (let i = 0; i < Math.round(ex / 0.3); i++) { const x = -L + (i + 0.5) * ex / Math.round(ex / 0.3) + (R() - 0.5) * 0.1; const [z2, y2] = onSlope(sgn, -0.12 - R() * 0.1, 0.05); k.box(0.14, 0.2 + R() * 0.16, 0.08, cols[Math.floor(R() * 4)], x, y2 - 0.1, z2, 0, sgn * -sl, 0); }
          // faixas de camadas (feixes) ao longo da água
          const nb = Math.max(3, Math.round(sLen / 0.46));
          for (let j = 1; j <= nb; j++) {
            const u = 0.34 + j * (sLen - 0.45) / nb, [z, y] = onSlope(sgn, u, 0.04 + R() * 0.03);
            add(tmp(new THREE.BoxGeometry(ex - 0.2 - R() * 0.4, 0.07, 0.17)), cols[(j + (sgn > 0 ? 1 : 0)) % 4], (R() - 0.5) * 0.3, y, z, sgn * -sl, 0, 0);
          }
          // manchas de musgo (elipsoides achatados)
          for (let i = 0; i < 6 + v; i++) {
            const u = 0.5 + R() * (sLen - 1.0), x = (R() - 0.5) * (ex - 1.2), [z, y] = onSlope(sgn, u, 0.11), rx = 0.34 + R() * 0.3, rz = rx * (0.7 + R() * 0.5);
            moss.push({ at: [x, y, z], normal: [0, Math.cos(sl), sgn * Math.sin(sl)], rx, rz, color: ['#5f7a3a', '#6d8a45', '#4d6a30'][i % 3], seed: i * 31 + v * 7 + (sgn > 0 ? 3 : 1) });
          }
        }
        addPlants(add, out => { for (const m of moss) mossPatch(out, { ...m, n: 12, h: 0.055, both: false }); });
        // cumeeira em rolo grosso + cruzetas nas pontas
        add(tmp(new THREE.CylinderGeometry(0.24, 0.24, L * 2 + 0.3, 9)), cols[0], 0, h + 0.1, 0, 0, 0, PI / 2);
        for (const s of [-1, 1]) { const x = s * (L + 0.1); k.rod([x, h + 0.0, -0.25], [x + s * 0.06, h + 0.78, 0.15], 0.03, '#6a4a28', 4); k.rod([x, h + 0.0, 0.25], [x + s * 0.06, h + 0.78, -0.15], 0.03, '#6a4a28', 4); }
        for (let i = 0; i < 8; i++) { const x = -L + (i + 0.5) * L * 2 / 8; k.box(0.1, 0.16, 0.5, cols[i % 4], x, h + 0.28, 0); }
      } else {
        // telha: capa da cumeeira (rolo vermelho-escuro) e fiada de beiral
        add(tmp(new THREE.CylinderGeometry(0.15, 0.15, L * 2 + 0.2, 8)), '#8a3a24', 0, h + 0.1, 0, 0, 0, PI / 2);
        for (const sgn of [-1, 1]) { const [zb, yb] = onSlope(sgn, 0.08, 0.06); add(tmp(new THREE.BoxGeometry(L * 2, 0.1, 0.2)), '#a04a2c', 0, yb, zb, sgn * -sl, 0, 0); }
        for (const s of [-1, 1]) { const x = s * (L + 0.02); k.box(0.12, 0.3, 0.3, '#7a3220', x, h - 0.05, 0); }
        if (t === 'B') {
          // duas águas-furtadas na água da frente (+z)
          for (const dxc of [-0.26 * w * (mir ? -1 : 1), 0.26 * w * (mir ? -1 : 1)]) {
            const zf = d * 0.3, bw = 1.5, bd = 1.35, bh = 1.45, y0 = surfY(zf) - 0.15, zc = zf - bd / 2;
            k.box(bw, bh + 0.15, bd, '#d8c9a0', dxc, y0, zc + 0.0);
            for (const s of [-1, 1]) k.box(0.1, bh + 0.15, 0.12, OAKS[v], dxc + s * (bw / 2 - 0.02), y0, zf + 0.02);
            k.box(bw + 0.1, 0.1, 0.14, OAKS[v], dxc, y0 + bh + 0.08, zf + 0.02); k.box(bw - 0.4, 0.1, 0.12, OAKS[v], dxc, y0 + 0.28, zf + 0.04);
            k.box(0.1, bh - 0.35, 0.1, OAKS[v], dxc, y0 + 0.36, zf + 0.04);
            k.box(bw - 0.4, bh - 0.55, 0.03, '#1d2a35', dxc, y0 + 0.38, zf + 0.02);            // vidro escuro
            k.box(0.05, bh - 0.55, 0.05, OAKS[v], dxc, y0 + 0.38, zf + 0.06); k.box(bw - 0.4, 0.05, 0.05, OAKS[v], dxc, y0 + 0.38 + (bh - 0.55) * 0.5, zf + 0.06);
            const rh = 0.85, rs = Math.atan2(rh, bw / 2 + 0.15), rl = Math.hypot(bw / 2 + 0.15, rh);
            for (const s of [-1, 1]) add(tmp(new THREE.BoxGeometry(rl + 0.05, 0.08, bd + 0.35)), '#a04a2c', dxc + s * (bw / 4 + 0.07), y0 + bh + 0.08 + rh / 2, zc - 0.0 + 0.1, 0, 0, -s * rs);
            add(tmp(new THREE.CylinderGeometry(0.06, 0.06, bd + 0.4, 6)), '#8a3a24', dxc, y0 + bh + 0.08 + rh + 0.03, zc + 0.1, PI / 2, 0, 0);
            const tri = tmp(new THREE.BufferGeometry()); tri.setAttribute('position', new THREE.Float32BufferAttribute([-bw / 2 - 0.05, 0, 0, bw / 2 + 0.05, 0, 0, 0, rh, 0], 3)); tri.computeVertexNormals(); add(tri, '#d8c9a0', dxc, y0 + bh + 0.1, zf + 0.0);
          }
        }
      }
      // chaminé: do beiral à altura da cumeeira + 0,9 m (torta e rústica no A; reta de pedra com capa no B/C)
      if (cm) {
        const mx = mir ? 1 : 1, [xl, zl, cw, cd] = cm;
        const xc = swap ? -zl : xl * mx, zc = swap ? xl * mx : zl;     // local da casa → quadro de construção (cumeeira ao longo de x)
        const wc = swap ? cd : cw, dc = swap ? cw : cd;
        const baseY = surfY(zc) * 0.0 - 0.3, topY = surfY(zc) + 1.15;
        const crook = t === 'A', n = Math.max(3, Math.round((topY - baseY) / 0.42));
        let off = 0;
        for (let j = 0; j < n; j++) {
          const y = baseY + j * (topY - baseY) / n, hh = (topY - baseY) / n, tw = crook ? 1 - j * 0.015 : 1;
          if (crook) off += (R() - 0.5) * 0.04 + 0.006;
          k.box(wc * tw, hh + 0.02, dc * tw, mixc('#8a8272', '#5e574c', R() * 0.55), xc + off, y, zc, (R() - 0.5) * (crook ? 0.06 : 0.0));
        }
        const ty = topY + (crook ? 0 : 0.0);
        k.box(wc + 0.22, 0.14, dc + 0.22, '#6a6258', xc + off, ty - 0.02, zc);
        for (const s of [-1, 1]) { k.box(wc * 0.3, 0.1, dc * 0.3, '#2b2825', xc + off + s * wc * 0.22, ty + 0.12, zc); }
        k.box(wc + 0.34, 0.1, dc + 0.34, '#5a554c', xc + off, ty + 0.12, zc);
        for (const s of [-1, 1]) k.cyl(0.1, 0.12, 0.34, '#9a5a3a', xc + off + s * wc * 0.22, ty + 0.14, zc, 7);
      }
    }, 0.95, 0);
    return g;
  },
});

registerFootprints({
  'vv-shell': [1, 1, 0, 'Casco de casa de vila', 'none'], 'vv-roofkit': [1, 1, 0, 'Detalhes do telhado', 'none'],
});
