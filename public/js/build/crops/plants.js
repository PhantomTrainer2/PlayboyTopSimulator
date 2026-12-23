// V9 (4.3, P3): geometria de UMA planta de cada cultura, em 3 níveis (0 perto, 1 médio, 2 longe), montada com superfícies próprias
// (folhas em faixa com vinco, caules em tubo de 3–5 lados, frutos torneados à mão): nenhuma esfera, cone, cilindro ou caixa do
// three. Atributos aSway/aCrop: ver build/crops/atlas.js. Origem no chão, +Y para cima; a fileira corre ao longo de X.
import { geo } from '../kit3d.js';
import { newOut, patch, toGeometry, rgb, prng } from '../plantKit.js';
import { atlasUV, TINT } from './atlas.js';

const PI = Math.PI, TAU = PI * 2;

/**
 * Culturas. row × step = fileira × passo (m); lod = distâncias de troca (perto→médio, médio→longe); h = altura de referência (m,
 * entra no balanço); regions = onde o gerador pode sortear (build/farmCrops.js).
 */
export const CROPS = {
  corn: { label: 'Milho', row: 0.90, step: 0.38, lod: [9, 28], h: 2.25, cls: 0, regions: ['europa', 'terror'] },
  wheat: { label: 'Trigo', row: 0.22, step: 0.50, lod: [7, 24], h: 0.95, cls: 1, regions: ['europa'] },
  cabbage: { label: 'Repolho', row: 0.70, step: 0.60, lod: [9, 26], h: 0.35, cls: 2, regions: ['europa', 'japao'] },
  pumpkin: { label: 'Abóbora', row: 1.60, step: 1.10, lod: [12, 34], h: 0.45, cls: 2, regions: ['europa', 'terror'] },
  carrot: { label: 'Cenoura', row: 0.35, step: 0.30, lod: [7, 24], h: 0.32, cls: 3, regions: ['europa'] },
  turnip: { label: 'Nabo', row: 0.40, step: 0.50, lod: [7, 24], h: 0.36, cls: 3, regions: ['europa'] },
  leek: { label: 'Alho-poró', row: 0.35, step: 0.40, lod: [7, 24], h: 0.46, cls: 3, regions: ['europa'] },
  negi: { label: 'Cebolinha negi', row: 0.35, step: 0.40, lod: [7, 24], h: 0.60, cls: 3, regions: ['japao'] },
  daikon: { label: 'Nabo daikon', row: 0.40, step: 0.50, lod: [7, 24], h: 0.34, cls: 3, regions: ['japao'] },
  hakusai: { label: 'Acelga hakusai', row: 0.70, step: 0.60, lod: [9, 26], h: 0.36, cls: 2, regions: ['japao'] },
  rice: { label: 'Arroz', row: 0.36, step: 0.30, lod: [7, 24], h: 0.55, cls: 1, regions: ['japao'] },
};
export const cropKind = k => (Object.prototype.hasOwnProperty.call(CROPS, k) ? k : 'wheat');
export const STAGES = ['broto', 'verde', 'maduro'];

// ---------------------------------------------------------------- cores e vetores
/** Cor do vértice para textura em tons de cinza (compensa o cinza do atlas). */
const ink = (c, k = 1) => { const v = rgb(c); return [v[0] * TINT * k, v[1] * TINT * k, v[2] * TINT * k]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]); return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 1, 0]; };
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const dirOf = (yaw, el) => [Math.cos(el) * Math.cos(yaw), Math.sin(el), Math.cos(el) * Math.sin(yaw)];

// ---------------------------------------------------------------- construtor
/** Acumulador de uma planta: `H` = altura de referência, `cls` = classe de balanço. */
function builder(H, cls, seed) {
  const out = newOut({ aSway: 4, aCrop: 3 });
  const B = { out, H, cls, R: prng(seed) };
  /** Pedaço de superfície com o balanço por ponto. S[i] = aSway do ponto i; grp = aCrop.z. */
  B.emit = (P, T, C, U, S, grp = 0, up = null, still = false) => {
    let n = 0;
    out.tag.aCrop = still ? [0, 0, 0] : [H, cls, grp];
    out.tag.aSway = () => S[n++];   // vertex() chama uma vez por ponto, na ordem de P
    patch(out, P, T, C, { up, uv: U });
  };
  B.sStem = y => clamp01(y / H);
  return B;
}

/**
 * Folha em faixa. at/yaw/el = inserção e direção; droop = quanto a ponta cai (rad); cols 2 (lisa), 3 (vinco) ou 5 (côncava);
 * prof = largura relativa (função de s ou lista por linha); sway = comprimento que balança como folha (0 = segue só o caule).
 */
function leaf(B, o) {
  const { at, yaw = 0, el = 0.8, len = 0.3, width = 0.06, droop = 0.9, segs = 4, cols = 2, fold = 0.35, cup = 0, wave = 0, waveN = 11, twist = 0, bend = 1.3, grp = 0, round = 0 } = o;
  const region = o.region || 'leafLong';
  const c0 = o.c0 || ink('#4f8a32'), c1 = o.c1 || c0, cm = o.cm || null, dark = o.dark ?? 0.35;
  const prof = Array.isArray(o.prof) ? (s => { const k = o.prof.length - 1, f = s * k, i = Math.min(k - 1, f | 0); return o.prof[i] + (o.prof[i + 1] - o.prof[i]) * (f - i); })
    : (o.prof || (s => (s < 0.3 ? 0.55 + 0.45 * (s / 0.3) : Math.pow(Math.max(0, Math.cos((s - 0.3) / 0.7 * PI / 2)), 0.7))));
  const spine = [at];
  let p = at;
  for (let i = 0; i < segs; i++) { p = add(p, dirOf(yaw, el - droop * Math.pow((i + 0.5) / segs, bend)), len / segs); spine.push(p); }
  const P = [], C = [], U = [], S = [], rows = [];
  const sIns = o.sStem ?? B.sStem(at[1]), phase = o.phase ?? B.R(), sw = o.sway ?? len;
  for (let i = 0; i <= segs; i++) {
    const s = i / segs, w = prof(s) * width / 2;
    const tg = norm(sub(spine[Math.min(segs, i + 1)], spine[Math.max(0, i - 1)]));
    let side = [-Math.sin(yaw), 0, Math.cos(yaw)];
    let nr = norm(cross(side, tg)); if (nr[1] < 0) nr = mul(nr, -1);
    if (twist) { const a = twist * s; side = norm(add(mul(side, Math.cos(a)), nr, Math.sin(a))); nr = norm(cross(side, tg)); if (nr[1] < 0) nr = mul(nr, -1); }
    const shadeK = 1 - dark * Math.max(0, 1 - s * 2);
    const base = mul(lerp(c0, c1, clamp01((s - 0.3) / 0.7)), shadeK);
    const put = u => {
      let q = add(spine[i], side, u * w);
      if (cols === 3) q = add(q, nr, (u === 0 ? -fold * w : 0));
      else if (cols > 3) q = add(q, nr, cup * u * u * w);
      if (wave) q = add(q, nr, wave * w * Math.sin(s * waveN + u * 2.3 + yaw * 3) * Math.abs(u));
      if (round && i === segs) q = add(q, tg, -round * len * u * u);   // ponta redonda: os cantos recuam
      P.push(q);
      C.push(cm && u === 0 ? mul(cm, shadeK) : cm && Math.abs(u) < 0.6 ? lerp(base, mul(cm, shadeK), 0.3) : base);
      U.push(atlasUV(region, 0.5 + u * 0.48, s));
      S.push([sIns, sw > 0 ? s : 0, phase, sw]);
      return P.length - 1;
    };
    if (w < 1e-5) rows.push([put(0)]);
    else rows.push(Array.from({ length: cols }, (_, j) => put(j / (cols - 1) * 2 - 1)));
  }
  const T = [];
  for (let i = 0; i < segs; i++) {
    const a = rows[i], b = rows[i + 1];
    if (a.length === 1 && b.length === 1) continue;
    if (a.length === 1) for (let j = 0; j + 1 < b.length; j++) T.push([a[0], b[j + 1], b[j]]);
    else if (b.length === 1) for (let j = 0; j + 1 < a.length; j++) T.push([a[j], a[j + 1], b[0]]);
    else for (let j = 0; j + 1 < a.length; j++) T.push([a[j], a[j + 1], b[j]], [a[j + 1], b[j + 1], b[j]]);
  }
  B.emit(P, T, C, U, S, grp, [0, 1, 0]);
  return { tip: spine[segs], spine };
}

/**
 * Tubo torneado ao longo de `pts` com raios `radii` (raio 0 = ponta fechada num vértice só). color = cor ou função (i, j).
 * radial(j) deforma a seção (gomos). map = [s0, s1, t0, t1] da região. sway 'stem' = segue o caule pela altura.
 */
function tube(B, o) {
  const { pts, radii, sides = 4, region = 'stalk', grp = 0 } = o;
  const color = typeof o.color === 'function' ? o.color : () => o.color;
  const tMap = o.tMap || ((i, n) => i / (n - 1));
  const P = [], C = [], U = [], S = [], rows = [], n = pts.length;
  let axisA = null;
  for (let i = 0; i < n; i++) {
    const t = norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    if (!axisA) axisA = norm(cross(t, Math.abs(t[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]));
    else axisA = norm(add(axisA, t, -(axisA[0] * t[0] + axisA[1] * t[1] + axisA[2] * t[2])));
    const bi = norm(cross(axisA, t));
    const put = (q, j) => {
      P.push(q); C.push(color(i, j));
      U.push(atlasUV(region, sides > 1 ? Math.abs((j / sides) * 2 - 1) : 0.5, tMap(i, n)));
      S.push([o.sStem ?? B.sStem(q[1]), 0, 0, 0]);
      return P.length - 1;
    };
    if (radii[i] < 1e-5) rows.push([put(pts[i], 0)]);
    else rows.push(Array.from({ length: sides }, (_, j) => {
      const a = j / sides * TAU, r = radii[i] * (o.radial ? o.radial(j, i) : 1);
      return put(add(add(pts[i], axisA, Math.cos(a) * r), bi, Math.sin(a) * r), j);
    }));
  }
  const T = [];
  for (let i = 0; i + 1 < n; i++) {
    const a = rows[i], b = rows[i + 1];
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      if (a.length === 1 && b.length === 1) break;
      if (a.length === 1) T.push([a[0], b[j], b[k]]);
      else if (b.length === 1) T.push([a[j], b[0], a[k]]);
      else T.push([a[j], b[j], a[k]], [a[k], b[j], b[k]]);
    }
  }
  B.emit(P, T, C, U, S, grp, null, o.still);
}

/** Triângulo solto (folíolos, aristas). */
function tri(B, a, b, c, ca, cb, cc, region, sway, grp = 0) {
  const s = sway || [a, b, c].map(p => [B.sStem(p[1]), 0, 0, 0]);
  B.emit([a, b, c], [[0, 1, 2]], [ca, cb, cc], [atlasUV(region, 0.2, 0.2), atlasUV(region, 0.8, 0.2), atlasUV(region, 0.5, 0.9)], s, grp, [0, 1, 0]);
}

/**
 * Folha recortada vista por cima (abóbora): leque a partir do centro com `n` pontos no contorno (5 lóbulos e o entalhe do
 * pecíolo). O centro fica um pouco abaixo (folha em concha).
 */
function lobed(B, { c, yaw, tilt, R, n, color, edge, phase }) {
  const f = dirOf(yaw, tilt), s = [-Math.sin(yaw), 0, Math.cos(yaw)], up = norm(cross(s, f));
  const sIns = B.sStem(c[1]);
  const P = [add(c, up, -R * 0.12)], C = [color], U = [atlasUV('leafPalm', 0.5, 0.3)], S = [[sIns, 0, phase, R]], T = [];
  for (let j = 0; j < n; j++) {
    const a = (j / n) * TAU + PI, notch = j === 0 ? 0.35 : 1;
    const lobe = 0.74 + 0.3 * Math.pow(Math.abs(Math.cos((a) * 2.5)), 0.7);
    const r = R * lobe * notch, x = Math.cos(a) * r, z = Math.sin(a) * r;
    P.push(add(add(add(c, f, x), s, z), up, R * (0.06 * Math.sin(j * 2.4) - 0.1 * Math.max(0, x / R))));
    C.push(mul(edge, 0.92 + 0.16 * ((j * 7) % 5) / 4));
    U.push(atlasUV('leafPalm', 0.5 + 0.44 * z / R, 0.34 + 0.55 * x / R));
    S.push([sIns, Math.hypot(x, z) / R, phase, R]);
    T.push([0, 1 + j, 1 + (j + 1) % n]);
  }
  B.emit(P, T, C, U, S, 0, up);
}

// ---------------------------------------------------------------- milho
function corn(B, lod, look, stage) {
  const R = B.R, dry = look === 'seco', young = stage === 'broto', green = stage === 'verde';
  const k = young ? 0.42 : 1;
  const brk = dry ? -1 : 0;
  const stalk = dry ? ink('#9a8450') : ink('#6f9440'), node = dry ? ink('#6a5830') : ink('#5a7a34');
  const leafC = dry ? ink('#8a7446') : ink('#4f8a32'), leafT = dry ? ink('#b09a60') : ink('#6fa344'), rib = dry ? ink('#c2ac74') : ink('#a9c472');
  const yNode = [0, 0.22, 0.46, 0.74, 1.02, 1.35, 1.66, 1.98].map(y => y * k);
  // médio e longe não têm a nervura central clara: a cor da folha inteira puxa para a média da folha de perto
  const farC = lerp(leafC, rib, 0.45), farT = lerp(leafT, rib, 0.4);
  const axis = y => [Math.sin(y * 4.3) * 0.012, y, Math.cos(y * 3.1) * 0.01];
  const rad = y => (0.026 - 0.017 * (y / (1.98 * k))) * (young ? 0.6 : 1);
  if (lod < 2) {
    const ys = lod === 0 ? yNode : [0, 0.66 * k, 1.35 * k, 1.98 * k];
    for (let i = 0; i + 1 < ys.length; i++) tube(B, { pts: [axis(ys[i]), axis(ys[i + 1])], radii: [rad(ys[i]), rad(ys[i + 1])], sides: lod ? 3 : 4, color: j => (j ? stalk : node), grp: brk });
  } else {
    for (const yaw of [0.6, 2.2]) leaf(B, { at: [0, 0, 0], yaw, el: PI / 2, len: 1.9 * k, width: 0.05, droop: 0, segs: 1, prof: [1, 0.55], c0: stalk, c1: stalk, region: 'stalk', sway: 0, dark: 0, grp: brk });
  }
  // folhas em 2 fileiras opostas
  const ys = [0.22, 0.42, 0.63, 0.85, 1.07, 1.29, 1.52, 1.74];
  const pick = young ? [0, 1, 2, 3, 4] : lod === 2 ? [0, 2, 3, 4, 6, 7] : [0, 1, 2, 3, 4, 5, 6, 7];
  for (const i of pick) {
    const y = (young ? 0.1 + i * 0.34 : ys[i]) * k, yaw = (i % 2 ? PI : 0) + Math.sin(i * 2.7) * 0.32;
    const len = (0.72 + 0.18 * Math.sin((i / 7) * PI)) * (young ? 0.55 : 1) * (dry ? 0.9 : 1);
    const el = (i > 5 ? 1.28 : 0.92 + i * 0.05) - (dry ? 0.25 : 0);
    const droop = (i > 5 ? 1.7 : 2.3 - i * 0.04) + (dry ? 0.7 : 0);
    const width = (0.132 + 0.018 * Math.sin(i * 1.9)) * (young ? 0.75 : 1) * (dry ? 0.82 : 1);
    const common = { at: axis(y), yaw, el, len, droop, grp: brk, c0: leafC, c1: leafT, phase: (i * 0.37) % 1 };
    if (lod === 0) leaf(B, { ...common, width, segs: i < 5 ? 5 : 4, cols: 3, fold: 0.42, cm: rib, wave: dry ? 0.75 : 0.22, waveN: dry ? 23 : 13, twist: (R() - 0.5) * (dry ? 2.4 : 0.9), prof: dry ? [0.55, 0.95, 0.6, 0.78, 0.3, 0] : undefined });
    else if (lod === 1) leaf(B, { ...common, c0: farC, c1: farT, width: width * 1.15, segs: 3, cols: 2, twist: (R() - 0.5) * 0.9 });
    else leaf(B, { ...common, c0: farC, c1: farT, width: width * 1.5, segs: 2, cols: 2, droop: droop * 0.92 });
  }
  if (young) return;
  // espigas a 45% da altura: palha aberta mostrando os grãos, "cabelo" castanho
  const kern = dry ? ink('#c2952f') : green ? ink('#c9d27a') : ink('#f0c13a');
  const husk = dry ? ink('#a89058') : ink('#b9b56a'), huskG = dry ? husk : ink('#7f9e48'), silk = dry ? ink('#6a5030') : green ? ink('#d8d490') : ink('#8a5a2a');
  const ears = [[1.0, 0, 0, 1], [1.27, PI, 1, 0.82]];
  for (let e = 0; e < (lod === 2 ? 1 : 2); e++) {
    const [y, yaw, grp, sc] = ears[e];
    const base = add(axis(y), dirOf(yaw, 0), 0.02), ax = dirOf(yaw, 1.22);
    const at = t => add(base, ax, t * 0.25 * sc);
    if (lod === 0) {
      tube(B, { pts: [at(0.08), at(0.34), at(0.74), at(1.0)], radii: [0.026 * sc, 0.044 * sc, 0.035 * sc, 0], sides: e ? 4 : 5, region: 'kernels', color: (i) => (i === 3 ? mul(kern, 0.8) : kern), grp });
      // palha: uma por trás (encostada no caule), uma caindo aberta para fora, uma bainha embaixo
      leaf(B, { at: add(base, dirOf(yaw + PI, 0), 0.016 * sc), yaw, el: 1.3, len: 0.3 * sc, width: 0.085 * sc, droop: 0.15, segs: 3, cols: 2, prof: [0.6, 1, 0.75, 0], c0: huskG, c1: husk, region: 'husk', sway: 0, grp });
      leaf(B, { at: add(base, dirOf(yaw, 0), 0.028 * sc), yaw: yaw + (green ? 0.25 : 0.5), el: green ? 1.32 : 1.15, len: 0.27 * sc, width: 0.072 * sc, droop: green ? 0.2 : 2.3, segs: 3, cols: 2, prof: [0.8, 1, 0.65, 0], c0: huskG, c1: husk, region: 'husk', sway: 0, grp });
      if (!e) leaf(B, { at: base, yaw: yaw - (green ? 0.4 : 1.0), el: green ? 1.25 : 0.9, len: 0.2 * sc, width: 0.062, droop: green ? 0.2 : 1.7, segs: 3, cols: 2, prof: [0.8, 1, 0.6, 0], c0: huskG, c1: husk, region: 'husk', sway: 0, grp });
      for (let s = 0; s < (e ? 2 : 3); s++) leaf(B, { at: at(0.96), yaw: yaw + (s - 1) * 1.1, el: 1.0 - s * 0.15, len: 0.09 + 0.025 * s, width: 0.007, droop: 2.6, segs: 2, cols: 2, prof: [0.9, 0.7, 0], c0: silk, c1: silk, sway: 0, dark: 0, grp });
    } else if (lod === 1) {
      tube(B, { pts: [at(0), at(0.45), at(1.0)], radii: [0, 0.042 * sc, 0], sides: 4, region: 'kernels', color: i => (i === 1 ? kern : husk), grp });
      if (!e) leaf(B, { at: base, yaw: yaw + 0.3, el: 1.2, len: 0.24, width: 0.085, droop: 0.9, segs: 2, cols: 2, prof: [0.6, 1, 0], c0: huskG, c1: husk, region: 'husk', sway: 0, grp });
    } else {
      leaf(B, { at: base, yaw: yaw + PI / 2, el: 1.2, len: 0.26, width: 0.1, droop: 0, segs: 2, cols: 2, prof: [0.35, 1, 0], c0: husk, c1: kern, region: 'husk', sway: 0, dark: 0 });
    }
  }
  // pendão
  const top = axis(1.96), tas = dry ? ink('#a8926a') : green ? ink('#b8c470') : ink('#cdb068');
  const n = lod === 0 ? 7 : lod === 1 ? 4 : 2;
  for (let i = 0; i < n; i++) {
    const yaw = i * 2.4 + 0.3, main = i === 0;
    leaf(B, {
      at: top, yaw, el: main ? 1.5 : 0.75 + 0.5 * ((i * 3) % 4) / 3, len: main ? 0.36 : 0.22 + 0.08 * ((i * 5) % 3) / 2,
      width: lod === 0 ? 0.017 : lod === 1 ? 0.03 : 0.055, droop: main ? 0.2 : 0.8, segs: lod === 0 ? 2 : 1, cols: 2, prof: lod === 0 ? [0.55, 1, 0] : [1, 0], c0: tas, c1: tas, region: 'ear', sway: 0, dark: 0, grp: brk,
    });
  }
}

// ---------------------------------------------------------------- trigo (touceira de colmos)
function wheat(B, lod, look, stage) {
  const R = B.R, young = stage === 'broto', green = stage === 'verde' && look !== 'seco';
  const foot = green ? ink('#5f7a30') : ink('#9a8a3e'), culm = green ? ink('#7ea33e') : ink('#c59a38'), ear = green ? ink('#9ab04a') : ink('#d9b24a'), dry = green ? ink('#6f9438') : ink('#b89c50');
  if (young) {
    for (let i = 0; i < (lod === 0 ? 14 : lod === 1 ? 7 : 3); i++) {
      const a = i * 2.4, r = 0.015 + 0.055 * ((i * 7) % 10) / 10;
      leaf(B, { at: [Math.cos(a) * r, 0, Math.sin(a) * r], yaw: a, el: 1.15 + R() * 0.35, len: 0.2 + R() * 0.14, width: lod === 2 ? 0.035 : 0.012, droop: 0.6 + R(), segs: lod === 0 ? 3 : 2, cols: 2, c0: ink('#5f8a2e'), c1: ink('#8fb84a') });
    }
    return;
  }
  if (lod === 2) {
    for (let i = 0; i < 4; i++) {
      const a = i * 2.2 + 0.4, at = [Math.cos(a) * 0.055, 0, Math.sin(a) * 0.055];
      const h = 0.86 + 0.09 * ((i * 3) % 4) / 3;
      const lean = 0.07 + 0.05 * (i % 2);
      // colmo que alarga na espiga e fecha em ponta
      const P = [], C = [], U = [], S = [], T = [[0, 1, 2], [1, 3, 2], [2, 3, 4]];
      const side = i % 2 ? [Math.cos(a), 0, Math.sin(a)] : [-Math.sin(a), 0, Math.cos(a)], d = [Math.cos(a) * lean, 0, Math.sin(a) * lean];
      for (const [t, w, c, s, u] of [[0, 0.015, culm, -1, 0.1], [0, 0.015, culm, 1, 0.9], [0.7, 0.05, ear, -1, 0.1], [0.7, 0.05, ear, 1, 0.9], [1, 0, mul(ear, 1.1), 0, 0.5]]) {
        const q = add(add(add(at, [0, h * t, 0]), d, t * t), side, s * w);
        P.push(q); C.push(c); U.push(atlasUV('white', u, t)); S.push([B.sStem(q[1]), 0, 0, 0]);
      }
      B.emit(P, T, C, U, S, 0, [Math.cos(a), 0.2, Math.sin(a)]);
    }
    return;
  }
  const nc = lod === 0 ? 7 : 6;
  for (let i = 0; i < nc; i++) {
    const a = i / nc * TAU + R() * 0.7, r = 0.012 + R() * 0.05;
    const at = [Math.cos(a) * r, 0, Math.sin(a) * r];
    const h = 0.68 + R() * 0.16;
    const c = leaf(B, { at, yaw: a, el: 1.5 - R() * 0.14, len: h, width: lod === 0 ? 0.0095 : 0.016, droop: 0.12, segs: lod === 0 ? 2 : 1, cols: 2, prof: [1, 0.8], c0: foot, c1: culm, region: 'stalk', sway: 0, dark: 0.3 });
    // espiga pendente: escamas em 2 fileiras (atlas) e aristas
    const e = leaf(B, {
      at: c.tip, yaw: a + (R() - 0.5), el: 1.42 - R() * 0.2, len: 0.14 + R() * 0.04, width: lod === 0 ? 0.043 : 0.052, droop: 1.2 + R() * 1.2,
      segs: lod === 0 ? 4 : 2, cols: 2, prof: lod === 0 ? [0.35, 0.9, 1, 0.75, 0] : [0.45, 1, 0], c0: ear, c1: mul(ear, 1.08), region: 'ear', sway: 0, dark: 0, twist: (R() - 0.5) * 2,
    });
    if (lod === 0) for (let j = 0; j < 2; j++) {
      const q = e.spine[1 + j], side = [-Math.sin(a), 0, Math.cos(a)];
      const tip = add(add(q, [0, 0.1 + 0.02 * j, 0]), side, (j ? -1 : 1) * 0.035);
      tri(B, add(q, side, -0.003), add(q, side, 0.003), tip, culm, culm, mul(ear, 1.15), 'white');
    }
  }
  for (let i = 0; i < (lod === 0 ? 4 : 3); i++) {
    const a = i * 1.9 + 0.8;
    leaf(B, { at: [Math.cos(a) * 0.02, 0.04 + i * 0.07, Math.sin(a) * 0.02], yaw: a, el: 1.0 + R() * 0.3, len: 0.34 + R() * 0.1, width: 0.023, droop: 1.9 + R(), segs: lod === 0 ? 3 : 2, cols: 2, c0: dry, c1: mul(dry, 1.15), twist: (R() - 0.5) * 2.5, sway: 0.25 });
  }
}

// ---------------------------------------------------------------- repolho e hakusai
/** Folha que envolve a cabeça: grade em volta do eixo. rs/ys = raio e altura por linha. */
function wrap(B, { az, spread, rs, ys, m, c0, c1, cm, region }) {
  const P = [], C = [], U = [], S = [], T = [], n = rs.length;
  for (let i = 0; i < n; i++) for (let j = 0; j <= m; j++) {
    const u = j / m * 2 - 1, t = i / (n - 1);
    const a = az + u * spread * (1 - 0.25 * t);
    const rip = 1 + 0.05 * Math.sin(u * 7 + i * 2.1 + az * 3) * Math.abs(u);
    const r = rs[i] * rip;
    // borda de cima arredondada e um pouco aberta
    P.push([Math.cos(a) * r, ys[i] - (i === n - 1 ? 0.035 * u * u : 0) + 0.008 * Math.sin(u * 5 + az) * t, Math.sin(a) * r]);
    const base = lerp(c0, c1, t);
    C.push(mul(cm && u === 0 ? cm : base, i === 0 ? 0.68 : i === n - 1 && Math.abs(u) > 0.9 ? 1.12 : 1));
    U.push(atlasUV(region, 0.5 + u * 0.48, t * 0.9));
    S.push([B.sStem(ys[i]) * 0.4, t, az % 1, 0.08]);
  }
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < m; j++) {
    const a = i * (m + 1) + j, b = a + 1, c = a + m + 1, d = c + 1;
    T.push([a, c, b], [b, c, d]);
  }
  B.emit(P, T, C, U, S, 0, [Math.cos(az), 0.35, Math.sin(az)]);
}
/** Cabeça fechada: anéis irregulares (perfil torneado à mão, nunca esfera) e um vértice no alto. rows = [[raio, altura]]. */
function head(B, { sides, rows, c0, c1, region, seed = 0 }) {
  const P = [], C = [], U = [], S = [], T = [], n = rows.length;
  rows.forEach(([r, y], i) => {
    const t = i / (n - 1), count = r < 1e-5 ? 1 : sides;
    for (let j = 0; j < count; j++) {
      const a = j / sides * TAU + i * 0.22 + seed, k = 1 + 0.09 * Math.sin(a * 3 + i * 1.7) + 0.05 * Math.sin(a * 5 - i);
      P.push(r < 1e-5 ? [0.006, y, 0.004] : [Math.cos(a) * r * k, y + 0.006 * Math.sin(a * 2 + i), Math.sin(a) * r * k]);
      C.push(mul(lerp(c0, c1, t), (i === 0 ? 0.62 : 1) * ((j + i) % 3 === 0 ? 1.1 : 0.95)));
      U.push(atlasUV(region, Math.abs(j / sides * 2 - 1) * 0.9 + 0.05, t * 0.85 + 0.05));
      S.push([B.sStem(y) * 0.4, 0, 0, 0]);
    }
  });
  let at = 0;
  for (let i = 0; i + 1 < n; i++) {
    const lower = at, upper = at + sides, top = rows[i + 1][0] < 1e-5;
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      if (top) T.push([lower + j, upper, lower + k]);
      else T.push([lower + j, upper + j, lower + k], [lower + k, upper + j, upper + k]);
    }
    at += sides;
  }
  B.emit(P, T, C, U, S);
}
/** Miolo visto de longe: cúpula fechada de 8 triângulos (anel de 8 pontos em ziguezague e um no alto). */
function dome(B, r, y0, y1, c0, c1) {
  const P = [], C = [], U = [], S = [], T = [];
  for (let k = 0; k < 8; k++) {
    const a = k / 8 * TAU + 0.5, hi = k % 2, rk = r * (hi ? 1.1 : 0.92);
    P.push([Math.cos(a) * rk, hi ? y0 + (y1 - y0) * 0.45 : y0, Math.sin(a) * rk]); C.push(hi ? lerp(c0, c1, 0.6) : c0);
    T.push([k, 8, (k + 1) % 8]);
  }
  P.push([0, y1, 0]); C.push(c1);
  for (let i = 0; i < 9; i++) { U.push(atlasUV('leafBroad', 0.2 + (i % 3) * 0.3, 0.2 + (i % 4) * 0.2)); S.push([0.2, 0, 0, 0]); }
  B.emit(P, T, C, U, S, 0, [0, 1, 0]);
}

function cabbage(B, lod, look, stage) {
  const R = B.R, young = stage === 'broto', sc = young ? 0.5 : 1;
  const outC = ink('#5f8f5a'), inC = ink('#86ad78'), rib = ink('#cfe2ba'), heart = ink('#c3d79a');
  const nl = young || lod === 0 ? 5 : 4;
  for (let i = 0; i < nl; i++) {
    const yaw = i / nl * TAU + R() * 0.4;
    const com = { at: [Math.cos(yaw) * 0.035, 0.015 + 0.005 * i, Math.sin(yaw) * 0.035], yaw, c0: inC, c1: outC, cm: rib, region: 'leafBroad', sStem: 0.05, sway: 0.1, phase: i / nl };
    if (lod === 0) leaf(B, { ...com, el: 0.2 + R() * 0.3, len: (0.26 + R() * 0.035) * sc, width: (0.27 + R() * 0.03) * sc, droop: -0.6 - R() * 0.35, segs: 3, cols: 5, cup: 0.4, wave: 0.22, waveN: 12, prof: [0.24, 0.88, 1, 0.66], round: 0.24, bend: 1 });
    else if (lod === 1) leaf(B, { ...com, el: 0.32, len: 0.28 * sc, width: 0.29 * sc, droop: -0.7, segs: 2, cols: 3, fold: 0.5, prof: [0.3, 1, 0.5], round: 0.2 });
    else leaf(B, { ...com, el: 0.34, len: 0.28 * sc, width: 0.33 * sc, droop: -0.5, segs: 1, cols: 2, prof: [0.9, 0.6] });
  }
  if (young) return;
  const k = stage === 'verde' ? 0.78 : 1;
  if (lod === 2) { dome(B, 0.122 * k, 0.035, 0.225 * k, inC, heart); return; }
  if (lod === 1) { head(B, { sides: 6, rows: [[0.085 * k, 0.03], [0.128 * k, 0.085 * k], [0.094 * k, 0.175 * k], [0, 0.22 * k]], c0: inC, c1: heart, region: 'leafBroad' }); return; }
  head(B, { sides: 6, rows: [[0.07 * k, 0.025], [0.116 * k, 0.075 * k], [0.112 * k, 0.14 * k], [0.07 * k, 0.195 * k], [0, 0.222 * k]], c0: inC, c1: heart, region: 'leafBroad' });
  for (let i = 0; i < 3; i++) wrap(B, {
    az: i * TAU / 3 + 0.5, spread: 1.0, m: 3,
    rs: [0.1 * k, 0.134 * k, (0.09 - 0.012 * i) * k], ys: [0.03, (0.1 + 0.008 * i) * k, (0.2 - 0.012 * i) * k], c0: inC, c1: heart, region: 'leafBroad',
  });
}

function hakusai(B, lod, look, stage) {
  const R = B.R, young = stage === 'broto', sc = young ? 0.5 : 1;
  const leafC = ink('#4f8a38'), inC = ink('#a9c77c'), white = ink('#f3f3e2'), top = ink('#c4da8e');
  const nl = young ? 6 : 4;
  for (let i = 0; i < nl; i++) {
    const yaw = i / nl * TAU + 0.7 + R() * 0.4;
    const com = { at: [Math.cos(yaw) * 0.05, 0.02, Math.sin(yaw) * 0.05], yaw, c0: leafC, c1: leafC, cm: white, region: 'leafCrisp', sStem: 0.08, sway: 0.12, phase: i / nl };
    if (lod === 0) leaf(B, { ...com, el: (young ? 1.0 : 0.55) + R() * 0.3, len: (0.27 + R() * 0.05) * sc, width: 0.22 * sc, droop: -0.2 + R() * 0.3, segs: 3, cols: 5, cup: 0.4, wave: 0.42, waveN: 19, prof: [0.3, 0.78, 1, 0.55], round: 0.2 });
    else if (lod === 1) leaf(B, { ...com, el: 0.75, len: 0.28 * sc, width: 0.23 * sc, droop: 0.05, segs: 2, cols: 3, fold: 0.5, prof: [0.45, 1, 0.3] });
    else leaf(B, { ...com, el: 0.65, len: 0.28 * sc, width: 0.26 * sc, droop: 0, segs: 1, cols: 2, prof: [0.8, 0.5] });
  }
  if (young) return;
  const k = stage === 'verde' ? 0.8 : 1;
  if (lod === 2) { dome(B, 0.105 * k, 0.05, 0.34 * k, white, top); return; }
  if (lod === 1) { head(B, { sides: 6, rows: [[0.075 * k, 0.03], [0.115 * k, 0.13 * k], [0.092 * k, 0.27 * k], [0, 0.35 * k]], c0: white, c1: top, region: 'leafCrisp' }); return; }
  head(B, { sides: 7, rows: [[0.062 * k, 0.02], [0.1 * k, 0.09 * k], [0.104 * k, 0.2 * k], [0.072 * k, 0.29 * k], [0, 0.345 * k]], c0: white, c1: top, region: 'leafCrisp' });
  for (let i = 0; i < 3; i++) wrap(B, {
    az: i * TAU / 3 + 0.4, spread: 0.95, m: 3,
    rs: [0.092 * k, 0.122 * k, (0.088 - 0.01 * i) * k], ys: [0.025, (0.16 + 0.015 * i) * k, (0.33 - 0.02 * i) * k], c0: white, c1: inC, cm: white, region: 'leafCrisp',
  });
}

// ---------------------------------------------------------------- abóbora
function fruit(B, { c, R, sides, lats, c0, groove, grp, tilt = 0 }) {
  const pts = [], radii = [], n = lats.length;
  for (const [r, y] of lats) { pts.push([c[0] + tilt * y * R, c[1] + y * R, c[2]]); radii.push(r * R); }
  tube(B, {
    pts, radii, sides, region: 'skin', grp, still: true,
    radial: sides > 12 ? (j => (j % 2 ? 0.86 : 1)) : null,
    color: (i, j) => mul(j % 2 ? groove : c0, i === 0 ? 0.55 : i === 1 ? 0.82 : i === n - 1 ? 0.6 : 1.05),
  });
}

function pumpkin(B, lod, look, stage) {
  const R = B.R, young = stage === 'broto', green = stage === 'verde';
  const vineC = ink('#5c7430'), leafC = ink('#3f6a2c'), leafE = ink('#4c7a35'), peti = ink('#6d8a3c');
  const vine = t => [-0.56 + t * 1.12, 0.028 + 0.012 * Math.sin(t * 9), 0.1 * Math.sin(t * 6.3) - 0.02];
  if (lod < 2) {
    const n = lod === 0 ? 8 : 4;
    tube(B, { pts: Array.from({ length: n + 1 }, (_, i) => vine(i / n)), radii: Array.from({ length: n + 1 }, (_, i) => 0.017 - 0.009 * i / n), sides: 3, color: vineC, still: true });
  }
  if (lod === 0) for (const [t, s] of [[0.12, -1], [0.93, 1]]) {   // gavinhas
    let q = vine(t);
    const P = [], C = [], U = [], S = [], T = [];
    for (let i = 0; i <= 3; i++) {
      const a = i * 1.9, w = 0.006 * (1 - i / 3.3);
      for (const e of [-1, 1]) { P.push([q[0] + e * w, q[1], q[2]]); C.push(peti); U.push(atlasUV('white', 0.5, 0.5)); S.push([0, 0, 0, 0]); }
      q = [q[0] + Math.cos(a) * 0.04, q[1] + 0.025 + Math.sin(a) * 0.035, q[2] + s * 0.035];
      if (i) { const b = i * 2; T.push([b - 2, b - 1, b], [b - 1, b + 1, b]); }
    }
    B.emit(P, T, C, U, S, 0, [0, 1, 0]);
  }
  const nl = young ? 5 : lod === 2 ? 6 : 8;
  const spots = [[0.02, 2.6, 0.30, 0.15], [0.16, -1.3, 0.20, 0.17], [0.3, 1.9, 0.34, 0.16], [0.44, -1.9, 0.30, 0.18], [0.58, 1.3, 0.22, 0.17], [0.72, -0.9, 0.36, 0.15], [0.86, 2.0, 0.18, 0.16], [1.0, 0.3, 0.26, 0.13]];
  for (let i = 0; i < nl; i++) {
    const [t, yaw0, h0, r0] = spots[i % 8];
    const yaw = yaw0 + (R() - 0.5) * 0.6, h = h0 * (young ? 0.5 : 1), v = vine(t);
    const c = [v[0] + Math.cos(yaw) * 0.14, h, v[2] + Math.sin(yaw) * 0.18];
    if (lod === 0) tube(B, { pts: [v, c], radii: [0.011, 0.007], sides: 3, color: peti });
    lobed(B, { c, yaw, tilt: -0.12 - R() * 0.25, R: r0 * (young ? 0.7 : 1) * (lod === 2 ? 1.75 : 1.05), n: lod === 0 ? 15 : lod === 1 ? 7 : 3, color: leafE, edge: leafC, phase: i / 8 });
  }
  if (young) return;
  const main = green ? ink('#6f8a2c') : ink('#e07b1f'), groove = green ? ink('#4f6a22') : ink('#c8601a'), stemC = ink('#6f7a3a');
  const fruits = [[[0.12, 0, 0.24], green ? 0.14 : 0.18, 0], [[-0.3, 0, -0.22], green ? 0.09 : 0.125, 2]];
  fruits.forEach(([pos, r, grp], f) => {
    const c = [pos[0], r * 0.56, pos[2]];
    const lats = lod === 0 ? (f === 0 ? [[0, -0.52], [0.8, -0.5], [1, 0], [0.74, 0.5], [0, 0.36]] : [[0, -0.52], [0.92, -0.3], [0.82, 0.4], [0, 0.36]])
      : lod === 1 ? [[0, -0.52], [0.96, -0.24], [0.86, 0.42], [0, 0.4]] : [[0, -0.52], [1, 0], [0, 0.55]];
    fruit(B, { c, R: r, sides: lod === 0 ? 20 : lod === 1 ? (f ? 6 : 10) : (f ? 5 : 6), lats, c0: main, groove, grp });
    if (lod === 2) return;
    const top = [c[0], c[1] + r * 0.34, c[2]];
    if (lod === 0) tube(B, { pts: [top, add(top, [0.012, 0.06, 0]), add(top, [0.055, 0.085, 0.012])], radii: [0.028, 0.017, 0.013], sides: 3, color: stemC, grp, still: true });
    else tri(B, add(top, [-0.02, 0, 0]), add(top, [0.02, 0, 0]), add(top, [0.045, 0.08, 0]), stemC, stemC, stemC, 'white', [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], grp);
  });
  if (lod === 0) {   // flor amarela de 5 pétalas
    const at = [-0.08, 0.16, 0.19], yel = ink('#f2c41c');
    tube(B, { pts: [vine(0.4), at], radii: [0.008, 0.006], sides: 3, color: peti });
    const P = [add(at, [0, -0.015, 0])], C = [ink('#e08a10')], U = [atlasUV('white', 0.5, 0.5)], S = [[0.3, 0, 0, 0]], T = [];
    for (let j = 0; j < 10; j++) {
      const a = j / 10 * TAU, r = j % 2 ? 0.032 : 0.085;
      P.push(add(at, [Math.cos(a) * r, j % 2 ? 0.012 : 0.045, Math.sin(a) * r])); C.push(yel); U.push(atlasUV('husk', 0.5 + Math.cos(a) * 0.4, 0.5 + Math.sin(a) * 0.4)); S.push([0.35, 0, 0, 0]);
      T.push([0, 1 + j, 1 + (j + 1) % 10]);
    }
    B.emit(P, T, C, U, S, 0, [0, 1, 0]);
  }
}

// ---------------------------------------------------------------- raízes: cenoura, nabo, daikon
function carrot(B, lod, look, stage) {
  const R = B.R, sc = stage === 'broto' ? 0.55 : 1;
  const green = ink('#4d8f3a'), tip = ink('#72ad4a'), orange = ink('#e8772a');
  const nl = 6;
  for (let i = 0; i < nl; i++) {
    const yaw = i / nl * TAU + R() * 0.6, el = 1.32 - R() * 0.42, len = (0.28 + R() * 0.07) * sc, droop = 0.6 + R() * 0.6;
    const at0 = [Math.cos(yaw) * 0.01, 0.01, Math.sin(yaw) * 0.01];
    const side = [-Math.sin(yaw), 0, Math.cos(yaw)];
    // o mesmo arco da folha (2 trechos), para os três níveis caírem no mesmo lugar
    const m1 = add(at0, dirOf(yaw, el - droop * Math.pow(0.25, 1.3)), len / 2), m2 = add(m1, dirOf(yaw, el - droop * Math.pow(0.75, 1.3)), len / 2);
    const at = s => (s < 0.5 ? add(at0, sub(m1, at0), s * 2) : add(m1, sub(m2, m1), s * 2 - 1));
    const sw = q => q.map(s => [0.05, s, i / nl, len]);
    const tg = norm(sub(m2, at0));
    if (lod === 2) {   // longe: a fronde inteira é uma cunha fina aberta na ponta
      tri(B, at0, add(add(m2, side, 0.04 * sc), tg, 0.04), add(at(0.62), side, -0.045 * sc), green, tip, green, 'white', sw([0, 1, 0.6]));
      continue;
    }
    if (lod === 0) leaf(B, { at: at0, yaw, el, len, droop, c0: green, c1: tip, sStem: 0.05, phase: i / nl, dark: 0.25, width: 0.012, segs: 2, cols: 2, prof: [1, 0.6, 0] });
    else tri(B, add(at0, side, -0.007), add(at0, side, 0.007), m2, green, green, tip, 'white', sw([0, 0, 1]));
    const n = lod === 0 ? 7 : 3;
    for (let k = 0; k < n; k++) {   // folíolos recortados (folha plumosa)
      const last = k === n - 1;
      const s = last ? 0.96 : lod === 0 ? 0.36 + (k >> 1) * 0.2 : 0.48 + k * 0.2, sd = last ? 0 : k % 2 ? 1 : -1;
      const q = at(s), l = (0.13 - 0.055 * s) * sc * (lod === 0 ? 1 : 1.5) + 0.012;
      const out = norm(add(add(mul(side, sd * 0.85), tg, 0.75), [0, 1, 0], 0.12));
      const end = add(q, out, l), wid = norm(cross(out, [0, 1, 0]));
      const mid = add(q, out, l * 0.55);
      tri(B, add(q, tg, -0.012), add(mid, wid, (lod === 0 ? 0.036 : 0.062) * sc), end, green, tip, tip, 'white', sw([s, s, Math.min(1, s + 0.2)]));
    }
  }
  if (stage === 'broto') return;
  // ombro laranja 2 cm fora da terra
  if (lod) {
    tri(B, [-0.026, 0.005, 0], [0.026, 0.005, 0], [0, 0.038, 0.01], orange, orange, orange, 'root', [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
    tri(B, [0, 0.005, -0.026], [0, 0.005, 0.026], [0.01, 0.038, 0], orange, orange, orange, 'root', [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  } else tube(B, { pts: [[0, -0.02, 0], [0, 0.016, 0], [0, 0.03, 0]], radii: [0.027, 0.022, 0], sides: 4, region: 'root', color: orange, still: true });
}

const LOBES = [0.1, 0.5, 0.3, 0.8, 0.52, 1.0, 0];
function turnip(B, lod, look, stage, daikon) {
  const R = B.R, sc = stage === 'broto' ? 0.55 : 1;
  const leafC = daikon ? ink('#4f8a38') : ink('#5c9440'), tip = daikon ? ink('#679f46') : ink('#74ab52'), rib = ink(daikon ? '#c2d896' : '#cfe0b0');
  const nl = lod === 0 ? 7 : lod === 1 ? 5 : 3;
  for (let i = 0; i < nl; i++) {
    const yaw = i / nl * TAU + R() * 0.55;
    const com = {
      at: [Math.cos(yaw) * 0.018, daikon ? 0.05 : 0.035, Math.sin(yaw) * 0.018], yaw, c0: leafC, c1: tip, cm: rib, region: 'leafLobed', sStem: 0.1, phase: i / nl,
      el: daikon ? 0.55 + R() * 0.55 : 1.12 + R() * 0.32, len: (daikon ? 0.36 + R() * 0.1 : 0.3 + R() * 0.08) * sc, droop: daikon ? 0.8 + R() * 0.6 : 0.45 + R() * 0.5,
      width: (daikon ? 0.105 : 0.115) * sc,
    };
    if (lod === 0) leaf(B, { ...com, segs: 6, cols: 2, prof: LOBES, wave: 0.25, twist: (R() - 0.5) * 0.8 });
    else if (lod === 1) leaf(B, { ...com, segs: 3, cols: 2, width: com.width * 1.15, prof: [0.1, 0.65, 1, 0] });
    else leaf(B, { ...com, segs: 2, cols: 2, width: com.width * 1.7, prof: [0.25, 1, 0] });
  }
  if (stage === 'broto') return;
  const white = ink(daikon ? '#f4f2ea' : '#f0e6ea'), topC = ink(daikon ? '#b9cf8e' : '#8a3f7a');
  if (lod === 0) tube(B, daikon ? { pts: [[0, -0.02, 0], [0.004, 0.05, 0], [0.006, 0.07, 0]], radii: [0.04, 0.03, 0], sides: 5, region: 'root', color: i => (i ? (i === 1 ? white : topC) : mul(white, 0.8)), still: true }
    : { pts: [[0, -0.02, 0], [0, 0.028, 0], [0, 0.052, 0]], radii: [0.052, 0.047, 0], sides: 5, region: 'root', color: i => (i === 0 ? mul(white, 0.85) : i === 1 ? lerp(white, topC, 0.45) : topC), still: true });
  else if (lod === 1) tube(B, { pts: [[0, -0.02, 0], [0, daikon ? 0.04 : 0.025, 0], [0, daikon ? 0.072 : 0.052, 0]], radii: [0, daikon ? 0.038 : 0.05, 0], sides: 4, region: 'root', color: i => (i === 1 ? white : topC), still: true });
  else tri(B, [-0.05, 0.005, 0.02], [0.05, 0.005, 0.02], [0, daikon ? 0.07 : 0.055, 0], white, white, topC, 'root', [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
}

// ---------------------------------------------------------------- alho-poró / negi
function leek(B, lod, look, stage, negi) {
  const R = B.R, sc = stage === 'broto' ? 0.55 : 1;
  const blue = ink(negi ? '#4f8056' : '#4f7f6a'), tip = ink(negi ? '#74a060' : '#74a288'), white = ink('#eef0e0'), rib = ink('#9fc4ac');
  const neck = (negi ? 0.17 : 0.1) * sc;
  if (lod < 2) tube(B, { pts: [[0, -0.02, 0], [0, neck, 0]], radii: [negi ? 0.017 : 0.027, negi ? 0.015 : 0.02], sides: 3, region: 'root', color: i => (i ? lerp(white, blue, 0.35) : white) });
  else tri(B, [-0.02, 0, 0], [0.02, 0, 0], [0, neck * 1.6, 0], white, white, blue, 'white');
  const fan = negi ? [1.5, 1.36, 1.44, 1.18, 1.26, 1.48] : [1.46, 1.16, 1.24, 0.9, 1.0, 1.36];
  const nl = lod === 0 ? 6 : lod === 1 ? 5 : 2;
  for (let i = 0; i < nl; i++) {
    const yaw = (i % 2 ? PI : 0) + (R() - 0.5) * 0.3;
    const len = ((negi ? 0.46 : 0.36) + R() * 0.09) * sc;
    const com = { at: [Math.cos(yaw) * 0.006, neck * (0.7 + 0.05 * i), 0], yaw, el: fan[i], len, c0: blue, c1: tip, cm: rib, sStem: 0.2, phase: i / 6, droop: negi ? 0.15 + R() * 0.3 : 0.5 + R() * 0.9 };
    if (lod === 0) leaf(B, { ...com, width: negi ? 0.03 : 0.064, segs: i < 4 ? 3 : 2, cols: 3, fold: 0.85, prof: i < 4 ? [0.7, 1, 0.7, 0] : [0.7, 1, 0] });
    else leaf(B, { ...com, width: (negi ? 0.038 : 0.07) * (lod === 2 ? 1.9 : 1), segs: 2, cols: 2, prof: [0.8, 1, 0] });
  }
}

// ---------------------------------------------------------------- arroz
function rice(B, lod, look, stage) {
  const R = B.R, ripe = stage === 'maduro', sc = stage === 'broto' ? 0.55 : 1;
  const c0 = ripe ? ink('#8a8a34') : ink('#6fa53c'), c1 = ripe ? ink('#bfa83e') : ink('#8dbb4a'), gold = ink('#cda83e');
  const nl = lod === 0 ? (ripe ? 9 : 12) : lod === 1 ? (ripe ? 7 : 10) : ripe ? 2 : 3;
  for (let i = 0; i < nl; i++) {
    const yaw = i / nl * TAU + R() * 0.5, r = 0.008 + R() * 0.022;
    leaf(B, {
      at: [Math.cos(yaw) * r, 0, Math.sin(yaw) * r], yaw, el: 1.12 + R() * 0.36, len: (0.44 + R() * 0.16) * sc, width: lod === 2 ? 0.088 : lod === 1 ? 0.027 : 0.019, droop: 0.5 + R() * 1.3,
      segs: lod === 0 ? 4 : 2, cols: 2, c0, c1, dark: 0.3, twist: (R() - 0.5) * 1.4, sStem: 0.05, phase: i / nl,
    });
  }
  if (!ripe) return;
  const np = lod === 0 ? 4 : lod === 1 ? 3 : 1;
  for (let i = 0; i < np; i++) {
    const yaw = i / np * TAU + 0.8 + R() * 0.5;
    leaf(B, {
      at: [Math.cos(yaw) * 0.015, 0, Math.sin(yaw) * 0.015], yaw, el: 1.46, len: 0.56 + R() * 0.08, width: lod === 2 ? 0.075 : 0.042, droop: 2.3 + R() * 0.5, bend: 3.2,
      segs: lod === 0 ? 3 : 2, cols: 2, prof: lod === 0 ? [0.1, 0.14, 1, 0] : [0.12, 1, 0], c0: ink('#8a8a34'), c1: gold, region: 'ear', sway: 0, dark: 0,
    });
  }
}

const MAKE = {
  corn, wheat, cabbage, pumpkin, carrot, hakusai, rice,
  turnip: (B, l, k, s) => turnip(B, l, k, s, false), daikon: (B, l, k, s) => turnip(B, l, k, s, true),
  leek: (B, l, k, s) => leek(B, l, k, s, false), negi: (B, l, k, s) => leek(B, l, k, s, true),
};

/** Geometria (em cache) de uma planta: kind, lod 0..2, look 'normal'|'seco', stage 'broto'|'verde'|'maduro'. */
/** Ganho de cor (linear) do nível longe: poucas faces grandes pegam a luz de outro jeito e escureciam em relação ao médio. */
const FAR_GAIN = { carrot: 1.28, wheat: 1.8, cabbage: 1.55, leek: 1.35, negi: 1.42, hakusai: 1.7 };
export function plantGeometry(kind, lod = 0, look = 'normal', stage = 'maduro') {
  const k = cropKind(kind), c = CROPS[k];
  const l = Math.max(0, Math.min(2, lod | 0)), lk = k === 'corn' && look === 'seco' ? 'seco' : 'normal', st = STAGES.includes(stage) ? stage : 'maduro';
  return geo(`crop:${k}:${l}:${lk}:${st}`, () => {
    // a mesma semente nos 3 níveis: as folhas caem nos mesmos lugares na troca de detalhe
    const B = builder(c.h * (st === 'broto' && k === 'corn' ? 0.42 : 1), c.cls, 1000 + Object.keys(CROPS).indexOf(k) * 97);
    MAKE[k](B, l, lk, st);
    const g = toGeometry(B.out, { indexed: true });
    if (l === 2 && FAR_GAIN[k]) { const col = g.attributes.color.array; for (let i = 0; i < col.length; i++) col[i] *= FAR_GAIN[k]; }
    g.boundingSphere.radius += 0.5; // o balanço e o pisoteio são no shader
    return g;
  });
}
export const triCount = g => (g.index ? g.index.count : g.attributes.position.count) / 3;
