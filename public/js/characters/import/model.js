// Personagem a partir de PNG (pacote P): monta o "boneco" 3D a partir da imagem de frente + juntas.
//  1) segmentação: cada pixel vai para corpo (tronco+cabeça), braço esq./dir. ou perna esq./dir.
//     (crescimento geodésico a partir dos ossos, dentro da silhueta);
//  2) camadas: cada parte vira uma camada com as áreas escondidas atrás de outra parte preenchidas
//     (tronco atrás do braço, coxa atrás da mão, perna embaixo da saia) por "push-pull";
//  3) costas: geradas da frente (detalhes suavizados, rosto vira cabelo pela cor amostrada, cabelo comprido
//     cobre as costas) ou tiradas de uma imagem de costas enviada pelo jogador;
//  4) malha: cada parte é um cilindro generalizado em volta do seu eixo (seção superelíptica com largura
//     medida na imagem e profundidade proporcional), metade da frente com a textura da frente e metade de trás
//     com a das costas; pesos suaves por osso (dobras sem rasgar); pé é uma cunha para a frente; o que sobra
//     (espada, asa, rabo…) vira um "cartão" preso ao osso mais próximo.
// Tudo em arrays (roda no worker). Unidades do esqueleto: altura do corpo = 1; +x = esquerda do personagem.
import { clamp, lerp, smooth, rotZ, tr3, app3, sub3 } from './geom.js';

export const PARTS = ['body', 'armL', 'armR', 'legL', 'legR'];
export const BONES = ['pelvis', 'spine', 'chest', 'head', 'upperL', 'foreL', 'handL', 'upperR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
const B = Object.fromEntries(BONES.map((n, i) => [n, i]));

/** Parâmetros padrão do volume (o jogador ajusta no assistente). */
export const SHAPE_DEFAULTS = { torso: 0.62, head: 1.08, limbs: 1.0, nose: 0.35, keep: 1, boxy: 2.6 };

// ---------------------------------------------------------------- utilidades de imagem
function dist2Seg(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  let t = L > 0 ? ((px - a[0]) * dx + (py - a[1]) * dy) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = a[0] + dx * t - px, qy = a[1] + dy * t - py;
  return qx * qx + qy * qy;
}

/** Fila de prioridade mínima (chaves float, valores int). */
class Heap {
  constructor(n = 1024) { this.k = new Float64Array(n); this.v = new Int32Array(n); this.n = 0; }
  push(key, val) {
    if (this.n >= this.k.length) { const k = new Float64Array(this.k.length * 2); k.set(this.k); this.k = k; const v = new Int32Array(this.v.length * 2); v.set(this.v); this.v = v; }
    let i = this.n++;
    const K = this.k, V = this.v;
    while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= key) break; K[i] = K[p]; V[i] = V[p]; i = p; }
    K[i] = key; V[i] = val;
  }
  pop() {
    const K = this.k, V = this.v;
    const topK = K[0], topV = V[0];
    const n = --this.n;
    if (n > 0) {
      const key = K[n], val = V[n];
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && K[c + 1] < K[c]) c++;
        if (K[c] >= key) break;
        K[i] = K[c]; V[i] = V[c]; i = c;
      }
      K[i] = key; V[i] = val;
    }
    this.lastKey = topK;
    return topV;
  }
}

/** Distância (chanfro 3-4, em px) até o pixel mais próximo com sel[p]=1. */
function distanceTo(sel, w, h) {
  const INF = 1e9;
  const d = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) d[p] = sel[p] ? 0 : INF;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    let v = d[p];
    if (x > 0) v = Math.min(v, d[p - 1] + 1);
    if (y > 0) { v = Math.min(v, d[p - w] + 1); if (x > 0) v = Math.min(v, d[p - w - 1] + 1.414); if (x < w - 1) v = Math.min(v, d[p - w + 1] + 1.414); }
    d[p] = v;
  }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const p = y * w + x;
    let v = d[p];
    if (x < w - 1) v = Math.min(v, d[p + 1] + 1);
    if (y < h - 1) { v = Math.min(v, d[p + w] + 1); if (x < w - 1) v = Math.min(v, d[p + w + 1] + 1.414); if (x > 0) v = Math.min(v, d[p + w - 1] + 1.414); }
    d[p] = v;
  }
  return d;
}

/**
 * Preenche (push-pull) as cores dos pixels com known=0 a partir dos conhecidos.
 * rgb: Float32Array(3n) (sobrescrito), known: Uint8Array(n).
 */
function pushPull(rgb, known, w, h) {
  const levels = [];
  let W = w, H = h;
  let C = new Float32Array(rgb.length), Wt = new Float32Array(w * h);
  for (let p = 0; p < w * h; p++) if (known[p]) { Wt[p] = 1; C[p * 3] = rgb[p * 3]; C[p * 3 + 1] = rgb[p * 3 + 1]; C[p * 3 + 2] = rgb[p * 3 + 2]; }
  levels.push({ W, H, C, Wt });
  while (W > 1 || H > 1) {
    const W2 = Math.max(1, (W + 1) >> 1), H2 = Math.max(1, (H + 1) >> 1);
    const C2 = new Float32Array(W2 * H2 * 3), Wt2 = new Float32Array(W2 * H2);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x, wt = Wt[p];
      if (!wt) continue;
      const q = (y >> 1) * W2 + (x >> 1);
      Wt2[q] += wt; C2[q * 3] += C[p * 3]; C2[q * 3 + 1] += C[p * 3 + 1]; C2[q * 3 + 2] += C[p * 3 + 2];
    }
    // normaliza para média (peso limitado a 1)
    for (let q = 0; q < W2 * H2; q++) if (Wt2[q] > 0) { const s = 1 / Wt2[q]; C2[q * 3] *= s; C2[q * 3 + 1] *= s; C2[q * 3 + 2] *= s; Wt2[q] = Math.min(1, Wt2[q]); }
    W = W2; H = H2; C = C2; Wt = Wt2;
    levels.push({ W, H, C, Wt });
  }
  // desce: o desconhecido recebe a média do nível de cima (bilinear)
  for (let li = levels.length - 2; li >= 0; li--) {
    const L = levels[li], U = levels[li + 1];
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const p = y * L.W + x;
      const wt = L.Wt[p];
      if (wt >= 1) continue;
      const fx = clamp((x + 0.5) / 2 - 0.5, 0, U.W - 1), fy = clamp((y + 0.5) / 2 - 0.5, 0, U.H - 1);
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(U.W - 1, x0 + 1), y1 = Math.min(U.H - 1, y0 + 1);
      const tx = fx - x0, ty = fy - y0;
      for (let c = 0; c < 3; c++) {
        const v = (U.C[(y0 * U.W + x0) * 3 + c] * (1 - tx) + U.C[(y0 * U.W + x1) * 3 + c] * tx) * (1 - ty) + (U.C[(y1 * U.W + x0) * 3 + c] * (1 - tx) + U.C[(y1 * U.W + x1) * 3 + c] * tx) * ty;
        L.C[p * 3 + c] = L.C[p * 3 + c] * wt + v * (1 - wt);
      }
      L.Wt[p] = 1;
    }
  }
  const out = levels[0].C;
  for (let p = 0; p < w * h; p++) if (!known[p]) { rgb[p * 3] = out[p * 3]; rgb[p * 3 + 1] = out[p * 3 + 1]; rgb[p * 3 + 2] = out[p * 3 + 2]; }
}

/** Desfoque de caixa separável (rgb em Float32Array 3n, só onde mask=1; normalizado). */
function boxBlur(rgb, mask, w, h, r) {
  if (r < 1) return rgb.slice();
  const tmp = new Float32Array(rgb.length), wt = new Float32Array(w * h), out = new Float32Array(rgb.length), wt2 = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s0 = 0, s1 = 0, s2 = 0, sw = 0;
    const row = y * w;
    for (let x = -r; x < w + r; x++) {
      const xa = x + r, xr = x - r - 1;
      if (xa < w && xa >= 0 && mask[row + xa]) { const p = (row + xa) * 3; s0 += rgb[p]; s1 += rgb[p + 1]; s2 += rgb[p + 2]; sw++; }
      if (xr >= 0 && xr < w && mask[row + xr]) { const p = (row + xr) * 3; s0 -= rgb[p]; s1 -= rgb[p + 1]; s2 -= rgb[p + 2]; sw--; }
      if (x >= 0 && x < w) { const p = row + x; tmp[p * 3] = s0; tmp[p * 3 + 1] = s1; tmp[p * 3 + 2] = s2; wt[p] = sw; }
    }
  }
  for (let x = 0; x < w; x++) {
    let s0 = 0, s1 = 0, s2 = 0, sw = 0;
    for (let y = -r; y < h + r; y++) {
      const ya = y + r, yr = y - r - 1;
      if (ya < h && ya >= 0) { const p = ya * w + x; s0 += tmp[p * 3]; s1 += tmp[p * 3 + 1]; s2 += tmp[p * 3 + 2]; sw += wt[p]; }
      if (yr >= 0 && yr < h) { const p = yr * w + x; s0 -= tmp[p * 3]; s1 -= tmp[p * 3 + 1]; s2 -= tmp[p * 3 + 2]; sw -= wt[p]; }
      if (y >= 0 && y < h) { const p = y * w + x; if (sw > 0) { out[p * 3] = s0 / sw; out[p * 3 + 1] = s1 / sw; out[p * 3 + 2] = s2 / sw; } wt2[p] = sw; }
    }
  }
  return out;
}

/** Desfoque vertical (média móvel) de um rgb Float32Array(3n) já preenchido. */
function blurV(rgb, w, h, r) {
  const out = new Float32Array(rgb.length);
  for (let x = 0; x < w; x++) {
    let s0 = 0, s1 = 0, s2 = 0, n = 0;
    for (let y = -r; y < h + r; y++) {
      const ya = y + r, yr = y - r - 1;
      if (ya < h && ya >= 0) { const p = (ya * w + x) * 3; s0 += rgb[p]; s1 += rgb[p + 1]; s2 += rgb[p + 2]; n++; }
      if (yr >= 0 && yr < h) { const p = (yr * w + x) * 3; s0 -= rgb[p]; s1 -= rgb[p + 1]; s2 -= rgb[p + 2]; n--; }
      if (y >= 0 && y < h && n > 0) { const p = (y * w + x) * 3; out[p] = s0 / n; out[p + 1] = s1 / n; out[p + 2] = s2 / n; }
    }
  }
  return out;
}

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
function cd(a, b) { const rm = (a[0] + b[0]) / 510, dr = (a[0] - b[0]) / 255, dg = (a[1] - b[1]) / 255, db = (a[2] - b[2]) / 255; return Math.sqrt((2 + rm) * dr * dr + 4 * dg * dg + (3 - rm) * db * db) / 3; }

/** Cor dominante (média do maior grupo) numa lista de cores [r,g,b]. */
function dominant(cols) {
  if (!cols.length) return null;
  let C = [cols[0], cols[cols.length >> 1], cols[cols.length - 1]].map(c => c.slice());
  let groups = [];
  for (let it = 0; it < 6; it++) {
    groups = C.map(() => []);
    for (const c of cols) { let bi = 0, bd = 9; for (let j = 0; j < C.length; j++) { const d = cd(c, C[j]); if (d < bd) { bd = d; bi = j; } } groups[bi].push(c); }
    C = groups.map((g, j) => g.length ? [0, 1, 2].map(k => g.reduce((s, c) => s + c[k], 0) / g.length) : C[j]);
  }
  let bi = 0;
  for (let j = 1; j < groups.length; j++) if (groups[j].length > groups[bi].length) bi = j;
  return { color: C[bi], frac: groups[bi].length / cols.length };
}

// ---------------------------------------------------------------- polilinhas
function resample(pts, step) {
  const out = [];
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = acc[acc.length - 1];
  const n = Math.max(2, Math.ceil(L / step) + 1);
  let i = 1;
  for (let k = 0; k < n; k++) {
    const t = (k / (n - 1)) * L;
    while (i < acc.length - 1 && acc[i] < t) i++;
    const a = acc[i - 1], b = acc[i];
    const f = b > a ? (t - a) / (b - a) : 0;
    out.push({ x: lerp(pts[i - 1][0], pts[i][0], f), y: lerp(pts[i - 1][1], pts[i][1], f), u: t });
  }
  return { rows: out, len: L, acc };
}

// ---------------------------------------------------------------- montagem
/**
 * img: { w, h, data } (já na resolução de trabalho, fundo removido), J: juntas em px dessa imagem.
 * opts: { shape: {...SHAPE_DEFAULTS}, back: {w,h,data}|null (imagem de costas alinhada, já espelhada) }
 * Devolve { atlas: {w,h,data}, mesh, rig, layout, info }.
 */
export function buildModel(img, J, opts = {}) {
  const shape = { ...SHAPE_DEFAULTS, ...(opts.shape || {}) };
  const { w, h, data } = img;
  const N = w * h;
  // ---- base: sola, altura e eixo
  let soleY = 0;
  for (let y = h - 1; y >= 0 && !soleY; y--) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] >= 100) { soleY = y + 1; break; }
  const topY = J.headTop[1];
  const Hpx = Math.max(10, soleY - topY);
  const ax = J.pelvis[0];
  const toR = p => [(p[0] - ax) / Hpx, (soleY - p[1]) / Hpx, 0];
  const px = v => v * Hpx; // unidades → px
  // juntas derivadas
  const t = clamp(((J.shoulderL[1] + J.shoulderR[1]) / 2 - J.pelvis[1]) / Math.min(-1, J.neck[1] - J.pelvis[1]), 0.5, 0.95);
  const chest = [lerp(J.pelvis[0], J.neck[0], t), lerp(J.pelvis[1], J.neck[1], t)];
  const mid = [(chest[0] + J.pelvis[0]) / 2, (chest[1] + J.pelvis[1]) / 2];
  // meia-espessura do braço medida na silhueta: do osso até a borda de FORA (vale mesmo com o braço colado)
  const armHalfCache = {};
  const armHalf = s => {
    if (armHalfCache[s] != null) return armHalfCache[s];
    const S = J['shoulder' + s], E = J['elbow' + s], Wr = J['wrist' + s];
    const ds = [];
    for (const [a, b, t] of [[S, E, 0.4], [S, E, 0.7], [E, Wr, 0.3], [E, Wr, 0.6]]) {
      const px0 = lerp(a[0], b[0], t), py0 = lerp(a[1], b[1], t);
      let nx = -(b[1] - a[1]), ny = b[0] - a[0];
      const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      if ((px0 + nx - J.pelvis[0]) * (px0 - J.pelvis[0]) < 0 || Math.abs(px0 + nx - J.pelvis[0]) < Math.abs(px0 - J.pelvis[0])) { nx = -nx; ny = -ny; }
      let k = 0;
      for (; k < Hpx * 0.15; k++) { const x = Math.round(px0 + nx * k), y = Math.round(py0 + ny * k); if (x < 0 || y < 0 || x >= w || y >= h || data[(y * w + x) * 4 + 3] < 60) break; }
      ds.push(k);
    }
    ds.sort((a, b) => a - b);
    const fallback = Math.hypot(E[0] - S[0], E[1] - S[1]) * 0.2;
    const v = ds.length ? (ds[1] + ds[2]) / 2 : fallback;
    return (armHalfCache[s] = clamp(v || fallback, 2, Hpx * 0.06));
  };
  const legHalf = s => { const H0 = J['hip' + s], K = J['knee' + s]; return clamp(Math.hypot(K[0] - H0[0], K[1] - H0[1]) * 0.24, 2, Hpx * 0.08); };
  // sola de cada pé (pixel mais baixo perto do tornozelo)
  const soleOf = s => {
    const A = J['ankle' + s];
    let best = A[1];
    const r = legHalf(s) * 2.5;
    for (let y = Math.floor(A[1]); y < h; y++) for (let x = Math.max(0, Math.floor(A[0] - r)); x <= Math.min(w - 1, Math.ceil(A[0] + r)); x++) if (data[(y * w + x) * 4 + 3] >= 100) best = Math.max(best, y + 1);
    return best;
  };
  const soles = { L: soleOf('L'), R: soleOf('R') };
  // saia/vestido/manto longo: a barra (px). Acima dela o pano é do corpo e acompanha as duas coxas.
  const hemY = Number.isFinite(opts.hemY) && opts.hemY > J.pelvis[1] + Hpx * 0.04 ? Math.min(opts.hemY, Math.max(soles.L, soles.R) - Hpx * 0.02) : null;

  // ---- 1) segmentação (em grade reduzida)
  const f = Math.max(1, Math.round(Hpx / 450));
  const sw = Math.ceil(w / f), sh = Math.ceil(h / f);
  const sm = new Uint8Array(sw * sh);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const X = Math.min(w - 1, x * f + (f >> 1)), Y = Math.min(h - 1, y * f + (f >> 1)); sm[y * sw + x] = data[(Y * w + X) * 4 + 3] >= 40 ? 1 : 0; }
  // cor média de cada célula (bordas de cor freiam o crescimento: mão × calça, manga × luva)
  const scol = new Float32Array(sw * sh * 3);
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let yy = y * f; yy < Math.min(h, y * f + f); yy++) for (let xx = x * f; xx < Math.min(w, x * f + f); xx++) { const i = (yy * w + xx) * 4; if (data[i + 3] < 40) continue; r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
    if (n) { const q = (y * sw + x) * 3; scol[q] = r / n; scol[q + 1] = g / n; scol[q + 2] = b / n; }
  }
  const edgeK = 5;
  const lab = new Int8Array(sw * sh).fill(-1);
  const cost = new Float64Array(sw * sh).fill(1e9);
  const done = new Uint8Array(sw * sh);
  const heap = new Heap(sw * sh);
  const speed = [1.4, 1.0, 1.0, 0.9, 0.9];
  const seedLine = (a, b, l) => {
    const ax0 = a[0] / f, ay0 = a[1] / f, bx = b[0] / f, by = b[1] / f;
    const n = Math.max(2, Math.ceil(Math.hypot(bx - ax0, by - ay0) * 2));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(lerp(ax0, bx, i / n)), y = Math.round(lerp(ay0, by, i / n));
      if (x < 0 || y < 0 || x >= sw || y >= sh) continue;
      const p = y * sw + x;
      if (!sm[p] || cost[p] === 0) continue;
      cost[p] = 0; lab[p] = l; heap.push(0, p * 8 + l);
    }
  };
  const along = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
  // corpo: coluna, cabeça, linha dos ombros (recuada) e do quadril, e um miolo (polígono) do tronco
  seedLine(J.headTop, J.neck, 0); seedLine(J.neck, J.pelvis, 0);
  const shIn = s => { const S = J['shoulder' + s]; const k = armHalf(s) * 1.25 / Math.max(1, Math.hypot(S[0] - chest[0], S[1] - chest[1])); return along(S, chest, clamp(k, 0, 0.8)); };
  seedLine(shIn('L'), shIn('R'), 0); seedLine(J.hipL, J.hipR, 0);
  {
    const poly = [shIn('L'), J.hipL, J.hipR, shIn('R')].map(p => [p[0] / f, p[1] / f]);
    const ys = poly.map(p => p[1]);
    for (let y = Math.max(0, Math.floor(Math.min(...ys))); y <= Math.min(sh - 1, Math.ceil(Math.max(...ys))); y++) {
      const xs = [];
      for (let i = 0; i < 4; i++) { const a = poly[i], b = poly[(i + 1) % 4]; if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      for (let x = Math.max(0, Math.ceil(xs[0])); x <= Math.min(sw - 1, Math.floor(xs[xs.length - 1])); x++) { const p = y * sw + x; if (sm[p] && cost[p] > 0) { cost[p] = 0; lab[p] = 0; heap.push(0, p * 8); } }
    }
  }
  // membros: a partir de um pedaço do osso (o começo fica dentro do tronco)
  for (const [s, l] of [['L', 1], ['R', 2]]) { const S = J['shoulder' + s], E = J['elbow' + s]; seedLine(along(S, E, 0.35), E, l); seedLine(E, J['wrist' + s], l); seedLine(J['wrist' + s], J['hand' + s], l); }
  // pernas: só abaixo da barra quando há saia (o pano fica com o corpo)
  const clipSeg = (a, b, l) => {
    if (hemY == null) return seedLine(a, b, l);
    const y0 = hemY + 2;
    if (a[1] < y0 && b[1] < y0) return;
    if (a[1] < y0) a = along(a, b, (y0 - a[1]) / Math.max(1e-6, b[1] - a[1]));
    if (b[1] < y0) b = along(b, a, (y0 - b[1]) / Math.max(1e-6, a[1] - b[1]));
    seedLine(a, b, l);
  };
  for (const [s, l] of [['L', 3], ['R', 4]]) { const H0 = J['hip' + s], K = J['knee' + s], A = J['ankle' + s]; clipSeg(along(H0, K, 0.15), K, l); clipSeg(K, A, l); clipSeg(A, [A[0], soles[s] - 1], l); }
  if (hemY != null) seedLine(J.pelvis, [J.pelvis[0], hemY - 2], 0);
  const hemSmall = hemY != null ? (hemY - 2) / f : -1;
  // membros não crescem longe dos próprios ossos (manga larga sim; o pano do manto embaixo, não)
  const limbSegs = [null,
    [[J.shoulderL, J.elbowL], [J.elbowL, J.wristL], [J.wristL, J.handL]],
    [[J.shoulderR, J.elbowR], [J.elbowR, J.wristR], [J.wristR, J.handR]],
    [[J.hipL, J.kneeL], [J.kneeL, J.ankleL], [J.ankleL, [J.ankleL[0], soles.L]]],
    [[J.hipR, J.kneeR], [J.kneeR, J.ankleR], [J.ankleR, [J.ankleR[0], soles.R]]]].map(segs => segs && segs.map(([a, b]) => [[a[0] / f, a[1] / f], [b[0] / f, b[1] / f]]));
  const limbR2 = [0, Math.max(2.8 * armHalf('L'), 0.08 * Hpx), Math.max(2.8 * armHalf('R'), 0.08 * Hpx), Math.max(2.6 * legHalf('L'), 0.09 * Hpx), Math.max(2.6 * legHalf('R'), 0.09 * Hpx)].map(r => (r / f) ** 2);
  // calça: o corpo vai até onde começa o vão entre as pernas (coxas encostadas: o vão começa mais baixo)
  let gapY = Math.max(J.hipL[1], J.hipR[1]);
  {
    const gx = Math.round((J.hipL[0] + J.hipR[0]) / 2);
    for (let y = Math.round(gapY); y < Math.min(h, (J.kneeL[1] + J.kneeR[1]) / 2); y++) { if (data[(y * w + gx) * 4 + 3] < 60) { gapY = y; break; } gapY = y; }
  }
  gapY = Math.min(gapY, Math.max(J.hipL[1], J.hipR[1]) + Hpx * 0.12);
  const bodyMaxY = hemY != null ? 1e9 : Math.max(Math.max(J.hipL[1], J.hipR[1]) + Hpx * 0.05, gapY - Hpx * 0.01) / f;
  // braço não passa da ponta dos dedos (na direção punho → ponta): o pano embaixo da mão é do corpo
  const tipStop = [null, 'L', 'R'].map(s => {
    if (!s) return null;
    const Wr = J['wrist' + s], T = J['hand' + s];
    const dx = T[0] - Wr[0], dy = T[1] - Wr[1], l = Math.hypot(dx, dy) || 1;
    return { tx: T[0] / f, ty: T[1] / f, dx: dx / l, dy: dy / l, m: armHalf(s) * 0.35 / f };
  });
  const handLen = s => Math.hypot(J['hand' + s][0] - J['wrist' + s][0], J['hand' + s][1] - J['wrist' + s][1]);
  const handR2 = [0, (Math.max(0.7 * handLen('L'), 0.6 * armHalf('L')) / f) ** 2, (Math.max(0.7 * handLen('R'), 0.6 * armHalf('R')) / f) ** 2];
  const nearLimb = (l, x, y) => {
    const t = tipStop[l];
    if (t && (x - t.tx) * t.dx + (y - t.ty) * t.dy > t.m) return false;
    const segs = limbSegs[l];
    if (l <= 2) {
      // braço: depois do punho (na direção do antebraço) só vale o raio da mão
      const [E, Wr] = segs[1];
      const ex = Wr[0] - E[0], ey = Wr[1] - E[1];
      const beyond = ((x - Wr[0]) * ex + (y - Wr[1]) * ey) > 0;
      if (dist2Seg(x, y, segs[0][0], segs[0][1]) <= limbR2[l]) return true;
      if (!beyond && dist2Seg(x, y, E, Wr) <= limbR2[l]) return true;
      return dist2Seg(x, y, segs[2][0], segs[2][1]) <= handR2[l];
    }
    for (const [a, b] of segs) if (dist2Seg(x, y, a, b) <= limbR2[l]) return true;
    return false;
  };
  // Dijkstra multi-fonte (cada rótulo cresce com sua velocidade)
  while (heap.n) {
    const v = heap.pop();
    const c = heap.lastKey;
    const p = v >> 3, l = v & 7;
    if (done[p] || c > cost[p] || lab[p] !== l) continue;
    done[p] = 1;
    const x = p % sw, y = (p / sw) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= sw || ny >= sh) continue;
      const q = ny * sw + nx;
      if (!sm[q] || done[q]) continue;
      if (l >= 3 && ny < hemSmall) continue;
      if (l > 0 && !nearLimb(l, nx, ny)) continue;
      if (l === 0 && ny > bodyMaxY) continue; // calça: o corpo para logo abaixo do gancho
      const pc = p * 3, qc = q * 3;
      const rm = (scol[pc] + scol[qc]) / 510, dr = (scol[pc] - scol[qc]) / 255, dg = (scol[pc + 1] - scol[qc + 1]) / 255, db = (scol[pc + 2] - scol[qc + 2]) / 255;
      const ce = Math.sqrt((2 + rm) * dr * dr + 4 * dg * dg + (3 - rm) * db * db) / 3;
      const nc = c + (dx && dy ? 1.4142 : 1) * speed[l] * (1 + edgeK * ce);
      if (nc < cost[q]) { cost[q] = nc; lab[q] = l; heap.push(nc, q * 8 + l); }
    }
  }
  // pixels soltos (ilhas): rótulo pelo osso mais próximo
  const bonesOf = [
    [[J.headTop, J.neck], [J.neck, J.pelvis], [J.hipL, J.hipR]],
    [[J.shoulderL, J.elbowL], [J.elbowL, J.wristL], [J.wristL, J.handL]],
    [[J.shoulderR, J.elbowR], [J.elbowR, J.wristR], [J.wristR, J.handR]],
    [[J.hipL, J.kneeL], [J.kneeL, J.ankleL]],
    [[J.hipR, J.kneeR], [J.kneeR, J.ankleR]],
  ];
  const nearestPart = (X, Y) => { let bl = 0, bd = 1e18; for (let l = 0; l < 5; l++) for (const [a, b] of bonesOf[l]) { const d = dist2Seg(X, Y, a, b) * speed[l] * speed[l]; if (d < bd) { bd = d; bl = l; } } return bl; };
  // rótulo em resolução cheia
  const L = new Int8Array(N).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    if (data[p * 4 + 3] < 8) continue;
    const sx = Math.min(sw - 1, (x / f) | 0), sy = Math.min(sh - 1, (y / f) | 0);
    let l = lab[sy * sw + sx];
    if (l < 0) for (let r = 1; r <= 2 && l < 0; r++) for (let dy = -r; dy <= r && l < 0; dy++) for (let dx = -r; dx <= r; dx++) { const qx = sx + dx, qy = sy + dy; if (qx >= 0 && qy >= 0 && qx < sw && qy < sh && lab[qy * sw + qx] >= 0) { l = lab[qy * sw + qx]; break; } }
    if (l < 0) l = nearestPart(x + 0.5, y + 0.5);
    L[p] = l;
  }
  // V6 (8): o braço "pega emprestado" o pano do lado de dentro (calça/quadril visível entre o punho e o corpo).
  // De frente não faz diferença, mas no ¾ esse pedaço virava uma faixa de calça no meio do braço. Pixel do braço
  // longe do eixo, do lado de DENTRO e com cor diferente da manga no eixo volta para o corpo/perna mais perto.
  for (const [s, l] of [['L', 1], ['R', 2]]) {
    const segs = [[J['shoulder' + s], J['elbow' + s]], [J['elbow' + s], J['wrist' + s]], [J['wrist' + s], J['hand' + s]]];
    const lim = armHalf(s) * 1.15, limH = armHalf(s) * 1.4;
    const colAt = (X, Y) => {
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = Math.round(X) + dx, y = Math.round(Y) + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const i = (y * w + x) * 4; if (data[i + 3] < 100) continue;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
      }
      return n ? [r / n, g / n, b / n] : null;
    };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (L[p] !== l) continue;
      const X = x + 0.5, Y = y + 0.5;
      let bd = 1e18, bi = 0;
      for (let i = 0; i < 3; i++) { const d = dist2Seg(X, Y, segs[i][0], segs[i][1]); if (d < bd) { bd = d; bi = i; } }
      const L0 = bi === 2 ? limH : lim;
      if (bd <= L0 * L0) continue;
      const [a, b] = segs[bi];
      const dx = b[0] - a[0], dy = b[1] - a[1], ll = dx * dx + dy * dy;
      const t = ll > 0 ? clamp(((X - a[0]) * dx + (Y - a[1]) * dy) / ll, 0, 1) : 0;
      const qx = a[0] + dx * t, qy = a[1] + dy * t;
      if (Math.abs(X - J.pelvis[0]) >= Math.abs(qx - J.pelvis[0])) continue; // lado de fora (manga larga): fica
      // perto da mão a cor não decide (pele escura × calça preta): longe o bastante do eixo da mão já basta
      const farHand = bi === 2 && bd > (armHalf(s) * 1.7) ** 2;
      const ac = farHand ? null : colAt(qx, qy);
      if (!farHand && (!ac || cd([data[p * 4], data[p * 4 + 1], data[p * 4 + 2]], ac) < 0.12)) continue;
      let nl = 0, nd = 1e18;
      for (const k of [0, 3, 4]) for (const [sa, sb] of bonesOf[k]) { const d = dist2Seg(X, Y, sa, sb) * speed[k] * speed[k]; if (d < nd) { nd = d; nl = k; } }
      L[p] = nl;
    }
  }
  // correções do jogador (pincel de partes): [{ part, r, pts:[[x,y]…] }] em px desta imagem
  for (const st of opts.strokes || []) {
    const li = PARTS.indexOf(st.part);
    if (li < 0 || !st.pts?.length) continue;
    const r = Math.max(1, st.r), r2 = r * r;
    for (let i = 0; i < st.pts.length; i++) {
      const a = st.pts[i], b = st.pts[Math.min(st.pts.length - 1, i + 1)];
      for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1]) - r)); y <= Math.min(h - 1, Math.ceil(Math.max(a[1], b[1]) + r)); y++)
        for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0]) - r)); x <= Math.min(w - 1, Math.ceil(Math.max(a[0], b[0]) + r)); x++) {
          const p = y * w + x;
          if (L[p] < 0) continue;
          if (dist2Seg(x + 0.5, y + 0.5, a, b) <= r2) L[p] = li;
        }
    }
  }

  // ---- 2) camadas (frente) com as partes escondidas preenchidas
  // quem está na frente na imagem: braços > corpo (pelve/saia) > pernas
  const front = { body: [1, 2], armL: [], armR: [], legL: hemY != null ? [1, 2] : [0, 1, 2], legR: hemY != null ? [1, 2] : [0, 1, 2] };
  const extR = { body: Math.max(armHalf('L'), armHalf('R')) * 1.1, armL: 0, armR: 0, legL: Math.max(legHalf('L'), legHalf('R')) * 1.2, legR: Math.max(legHalf('L'), legHalf('R')) * 1.2 };
  const layers = {};
  for (let li = 0; li < 5; li++) {
    const name = PARTS[li];
    const own = new Uint8Array(N);
    for (let p = 0; p < N; p++) if (L[p] === li) own[p] = 1;
    let inc = own;
    if (extR[name] > 0) {
      const d = distanceTo(own, w, h);
      inc = new Uint8Array(N);
      const fr = front[name];
      // só dentro da largura que a própria parte tem naquela linha (+ folga): nada de "inventar" coxa/tronco
      // no lugar de uma mão pendurada ao lado
      const m = extR[name] * 0.2;
      for (let y = 0; y < h; y++) {
        let a = -1, b = -1;
        for (let x = 0; x < w; x++) if (own[y * w + x]) { if (a < 0) a = x; b = x; }
        for (let x = 0; x < w; x++) {
          const p = y * w + x;
          if (own[p]) { inc[p] = 1; continue; }
          const l = L[p];
          if (l < 0 || !fr.includes(l) || d[p] > extR[name]) continue;
          if (a >= 0 && (x < a - m || x > b + m)) continue;
          inc[p] = 2;
        }
      }
    }
    // caixa
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inc[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) { layers[name] = null; continue; }
    const pad = 3;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
    const lw = x1 - x0 + 1, lh = y1 - y0 + 1;
    const rgb = new Float32Array(lw * lh * 3), known = new Uint8Array(lw * lh), alpha = new Uint8Array(lw * lh), sel = new Uint8Array(lw * lh);
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
      const p = (y + y0) * w + (x + x0), q = y * lw + x;
      const v = inc[p];
      if (!v) continue;
      sel[q] = 1;
      if (v === 1) { rgb[q * 3] = data[p * 4]; rgb[q * 3 + 1] = data[p * 4 + 1]; rgb[q * 3 + 2] = data[p * 4 + 2]; known[q] = data[p * 4 + 3] > 60 ? 1 : 0; alpha[q] = data[p * 4 + 3]; }
      else alpha[q] = 255;
    }
    pushPull(rgb, known, lw, lh);
    layers[name] = { x0, y0, w: lw, h: lh, rgb, alpha, sel, own: (() => { const o = new Uint8Array(lw * lh); for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) o[y * lw + x] = inc[(y + y0) * w + x + x0] === 1 ? 1 : 0; return o; })() };
  }
  if (!layers.body) throw new Error('Não achei o corpo na imagem');

  // ---- 3) costas
  const backs = {};
  const headInfo = { hair: null, skin: null, bald: false };
  {
    // amostras de cor: pele (miolo do rosto) e cabelo (alto da cabeça)
    const Lb = layers.body;
    const headW = (() => { let mx = 0; for (let y = Math.floor(topY); y < J.neck[1]; y++) { let a = -1, b = -1; for (let x = Lb.x0; x < Lb.x0 + Lb.w; x++) if (L[y * w + x] === 0 && data[(y * w + x) * 4 + 3] > 100) { if (a < 0) a = x; b = x; } if (a >= 0) mx = Math.max(mx, b - a); } return mx || Hpx * 0.1; })();
    const hc = [lerp(J.headTop[0], J.neck[0], 0.5), lerp(J.headTop[1], J.neck[1], 0.5)];
    const headH = Math.max(4, J.neck[1] - topY);
    const sample = (y0f, y1f, wf) => {
      const out = [];
      for (let y = Math.round(topY + headH * y0f); y < topY + headH * y1f; y++) for (let x = Math.round(hc[0] - headW * wf / 2); x <= hc[0] + headW * wf / 2; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const p = y * w + x;
        if (L[p] !== 0 || data[p * 4 + 3] < 200) continue;
        out.push([data[p * 4], data[p * 4 + 1], data[p * 4 + 2]]);
      }
      return out;
    };
    const skin = dominant(sample(0.45, 0.85, 0.5));
    const hair = dominant(sample(0.0, 0.2, 0.6));
    headInfo.skin = skin?.color || null;
    headInfo.hair = hair?.color || null;
    headInfo.bald = !hair || !skin || cd(hair.color, skin.color) < 0.1;
    headInfo.headW = headW;
    // largura do rosto (pele) na altura dos olhos/bochechas: a profundidade da cabeça sai daqui, não do cabelo
    if (skin) {
      let best = 0;
      for (let y = Math.round(topY + headH * 0.4); y < topY + headH * 0.7; y++) {
        let a = -1, b = -1;
        for (let x = Math.round(hc[0] - headW); x <= hc[0] + headW; x++) {
          if (x < 0 || y < 0 || x >= w || y >= h) continue;
          const p = y * w + x;
          if (L[p] !== 0 || data[p * 4 + 3] < 160) continue;
          if (cd([data[p * 4], data[p * 4 + 1], data[p * 4 + 2]], skin.color) < 0.15) { if (a < 0) a = x; b = x; }
        }
        if (a >= 0) best = Math.max(best, b - a + 1);
      }
      if (best > headW * 0.3) headInfo.faceW = best;
    }
  }
  for (const name of PARTS) {
    const Lr = layers[name];
    if (!Lr) continue;
    const { w: lw, h: lh, x0, y0 } = Lr;
    let rgb;
    if (opts.back) {
      // imagem de costas enviada: pega os pixels dela na mesma região (o resto é preenchido)
      const bk = opts.back;
      rgb = new Float32Array(lw * lh * 3);
      const known = new Uint8Array(lw * lh);
      for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
        const X = x + x0, Y = y + y0, q = y * lw + x;
        if (X >= bk.w || Y >= bk.h) continue;
        const i = (Y * bk.w + X) * 4;
        if (bk.data[i + 3] > 100 && Lr.sel[q]) { rgb[q * 3] = bk.data[i]; rgb[q * 3 + 1] = bk.data[i + 1]; rgb[q * 3 + 2] = bk.data[i + 2]; known[q] = 1; }
      }
      // sem nada da imagem de costas aqui: usa a frente suavizada
      let any = 0; for (let q = 0; q < lw * lh; q++) any += known[q];
      if (any < 20) rgb = null; else pushPull(rgb, known, lw, lh);
    }
    if (!rgb) {
      const r = Math.max(2, Math.round(Hpx * 0.012));
      const blur = boxBlur(Lr.rgb, Lr.sel, lw, lh, r);
      rgb = new Float32Array(lw * lh * 3);
      for (let q = 0; q < lw * lh; q++) for (let c = 0; c < 3; c++) rgb[q * 3 + c] = lerp(Lr.rgb[q * 3 + c], blur[q * 3 + c], 0.7) * 0.95;
      if (name === 'body' && headInfo.hair && headInfo.skin) {
        // rosto → cabelo (por cor da pele); cabelo comprido cobre as costas
        const hairC = headInfo.bald ? headInfo.skin.map(v => v * 0.9) : headInfo.hair;
        const neckY = J.neck[1];
        const chinY = neckY - (neckY - topY) * 0.04;
        const rnd = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };
        for (let y = 0; y < lh; y++) {
          const Y = y + y0;
          if (Y > chinY) break;
          // oval do rosto nesta linha: do primeiro ao último pixel cor-de-pele (olhos, sobrancelhas e boca
          // ficam dentro e também viram cabelo)
          let fa = -1, fb = -1;
          for (let x = 0; x < lw; x++) { const q = y * lw + x; if (Lr.sel[q] && cd([Lr.rgb[q * 3], Lr.rgb[q * 3 + 1], Lr.rgb[q * 3 + 2]], headInfo.skin) < 0.16) { if (fa < 0) fa = x; fb = x; } }
          for (let x = 0; x < lw; x++) {
            const q = y * lw + x;
            if (!Lr.sel[q]) continue;
            const c = [Lr.rgb[q * 3], Lr.rgb[q * 3 + 1], Lr.rgb[q * 3 + 2]];
            const dSkin = cd(c, headInfo.skin);
            const inOval = fa >= 0 && fb - fa > 2 && x >= fa && x <= fb;
            const k = Math.max(smooth(0.24, 0.1, dSkin), inOval ? 1 : 0); // quanto é rosto
            if (k <= 0) continue;
            // mechas: variação vertical de brilho
            const streak = (rnd(Math.floor((x + x0) / 3), 0) - 0.5) * 0.18 + (rnd(x + x0, Y) - 0.5) * 0.06;
            const shade = 0.92 + streak - smooth(chinY - (chinY - topY) * 0.25, chinY, Y) * 0.12;
            for (let ch = 0; ch < 3; ch++) rgb[q * 3 + ch] = lerp(rgb[q * 3 + ch], hairC[ch] * shade, k);
          }
        }
        if (!headInfo.bald) {
          // cabelo comprido: pixels cor-de-cabelo ao lado do pescoço, abaixo do queixo
          const nx = J.neck[0];
          let bottom = -1, half = 0;
          for (let y = Math.max(0, Math.round(chinY - y0)); y < lh; y++) {
            const Y = y + y0;
            if (Y > J.pelvis[1]) break;
            let cnt = 0, ext = 0;
            for (let x = 0; x < lw; x++) {
              const q = y * lw + x;
              if (!Lr.own[q]) continue;
              const c = [Lr.rgb[q * 3], Lr.rgb[q * 3 + 1], Lr.rgb[q * 3 + 2]];
              if (cd(c, headInfo.hair) < 0.09) { cnt++; ext = Math.max(ext, Math.abs(x + x0 - nx)); }
            }
            if (cnt >= Math.max(3, headInfo.headW * 0.12)) { bottom = Y; half = Math.max(half, ext); } else if (bottom > 0 && Y - bottom > Hpx * 0.02) break;
          }
          if (bottom > chinY + Hpx * 0.02) {
            half = Math.min(half, headInfo.headW * 0.75);
            for (let y = Math.max(0, Math.round(chinY - y0)); y < lh; y++) {
              const Y = y + y0;
              if (Y > bottom) break;
              const end = smooth(bottom, bottom - Hpx * 0.03, Y);
              for (let x = 0; x < lw; x++) {
                const q = y * lw + x;
                if (!Lr.sel[q]) continue;
                const dx = Math.abs(x + x0 - nx) / Math.max(1, half);
                const k = smooth(1.05, 0.85, dx) * (0.35 + 0.65 * end);
                if (k <= 0) continue;
                const streak = (rnd(Math.floor((x + x0) / 3), 1) - 0.5) * 0.2;
                for (let ch = 0; ch < 3; ch++) rgb[q * 3 + ch] = lerp(rgb[q * 3 + ch], headInfo.hair[ch] * (0.9 + streak), k);
              }
            }
          }
        }
      }
    }
    // costas geradas: decote/peito à mostra na frente (pele abaixo da linha dos ombros, no meio do tronco)
    // é coberto pela roupa das costas (preenchido com a roupa em volta)
    if (!opts.back && name === 'body' && headInfo.skin) {
      const shLine = (J.shoulderL[1] + J.shoulderR[1]) / 2;
      const shY = J.neck[1] + (shLine - J.neck[1]) * 0.3;
      const nape = (headInfo.headW || Hpx * 0.1) * 0.22; // meia-largura da nuca (fica pele)
      const half = Math.abs(J.shoulderL[0] - J.shoulderR[0]) * 0.5;
      const keep = new Uint8Array(Lr.w * Lr.h).fill(1);
      let n = 0;
      for (let y = 0; y < Lr.h; y++) {
        const Y = y + Lr.y0;
        if (Y < shY || Y > J.pelvis[1]) continue;
        for (let x = 0; x < Lr.w; x++) {
          const q = y * Lr.w + x;
          const dxn = Math.abs(x + Lr.x0 - J.neck[0]);
          if (!Lr.own[q] || dxn > half || (Y < shLine && dxn < nape)) continue;
          if (cd([Lr.rgb[q * 3], Lr.rgb[q * 3 + 1], Lr.rgb[q * 3 + 2]], headInfo.skin) < 0.14) { keep[q] = 0; n++; }
        }
      }
      // só se for um pedaço (decote); torso nu inteiro fica pele mesmo
      let skinTotal = 0, area = 0;
      for (let q = 0; q < Lr.w * Lr.h; q++) if (Lr.own[q]) { area++; if (!keep[q]) skinTotal++; }
      if (n > 0 && skinTotal < area * 0.18) pushPull(rgb, keep, Lr.w, Lr.h);
    }
    // fora da silhueta: cores puxadas de dentro (sem preto vazando nos filtros/laterais)
    pushPull(rgb, Lr.sel, Lr.w, Lr.h);
    backs[name] = rgb;
  }
  // laterais: a frente sem o contorno (borda recolhida para dentro) e borrada na vertical — é o que aparece
  // esticado quando a superfície vira de lado (perfil/¾), sem as listras do contorno
  const sides = {};
  for (const name of PARTS) {
    const Lr = layers[name];
    if (!Lr) continue;
    const { w: lw, h: lh } = Lr;
    const inner = new Uint8Array(lw * lh);
    for (let q = 0; q < lw * lh; q++) inner[q] = Lr.alpha[q] > 60 ? 1 : 0;
    const d = distanceTo(inner.map(v => 1 - v), lw, lh);
    const inset = Math.max(1.5, Hpx * 0.0025);
    const known = new Uint8Array(lw * lh);
    for (let q = 0; q < lw * lh; q++) known[q] = inner[q] && d[q] > inset ? 1 : 0;
    const rgb = Lr.rgb.slice();
    pushPull(rgb, known, lw, lh);
    const all = new Uint8Array(lw * lh).fill(1);
    sides[name] = blurV(boxBlur(rgb, all, lw, lh, 1), lw, lh, Math.max(2, Math.round(Hpx * 0.008)));
    // alfa da lateral: o recorte "engordado" — a borda esticada de perfil fica sólida (sem listras vazadas)
    // e cheio entre o primeiro e o último pixel de cada linha (vãos entre mecha de cabelo e rosto, entre braço e
    // manga não viram buracos esticados no perfil)
    const sa = new Uint8Array(lw * lh);
    for (let y = 0; y < lh; y++) {
      let a = -1, b = -1;
      for (let x = 0; x < lw; x++) if (Lr.alpha[y * lw + x] > 60) { if (a < 0) a = x; b = x; }
      if (a < 0) continue;
      for (let x = Math.max(0, a - 2); x <= Math.min(lw - 1, b + 2); x++) sa[y * lw + x] = 255;
    }
    sides[name].alpha = sa;
  }

  const sidesB = {};
  for (const name of PARTS) { const Lr = layers[name]; if (Lr) sidesB[name] = blurV(backs[name], Lr.w, Lr.h, Math.max(2, Math.round(Hpx * 0.006))); }

  // ---- 4) atlas (frente, costas e laterais de cada parte)
  const rects = [];
  for (const name of PARTS) if (layers[name]) for (const side of ['front', 'back', 'side', 'sideB']) rects.push({ name, side, w: layers[name].w, h: layers[name].h });
  const prof = opts.profile || null;
  let profY0 = 0;
  if (prof) {
    let a = -1, b = -1;
    for (let y = 0; y < prof.h; y++) { let any = false; for (let x = 0; x < prof.w; x++) if (prof.data[(y * prof.w + x) * 4 + 3] > 8) { any = true; break; } if (any) { if (a < 0) a = y; b = y; } }
    if (a >= 0) { profY0 = a; rects.push({ name: 'profile', side: 'profile', w: prof.w, h: b - a + 1 }); }
  }
  const maxW = Math.max(...rects.map(r => r.w));
  let AW = 512;
  while (AW < maxW + 4) AW *= 2;
  const area = rects.reduce((s, r) => s + (r.w + 2) * (r.h + 2), 0);
  while (AW < 4096 && area / AW > AW * 1.2) AW *= 2;
  rects.sort((a, b) => b.h - a.h);
  let cx = 0, cy = 0, shelf = 0;
  for (const r of rects) {
    if (cx + r.w + 2 > AW) { cx = 0; cy += shelf + 2; shelf = 0; }
    r.x = cx + 1; r.y = cy + 1;
    cx += r.w + 2; shelf = Math.max(shelf, r.h);
  }
  const AH = (() => { let v = 64; while (v < cy + shelf + 2) v *= 2; return v; })();
  const atlas = { w: AW, h: AH, data: new Uint8ClampedArray(AW * AH * 4) };
  const rectOf = {};
  for (const r of rects) {
    rectOf[r.name + ':' + r.side] = r;
    if (r.side === 'profile') {
      for (let y = 0; y < r.h; y++) atlas.data.set(prof.data.subarray(((y + profY0) * prof.w) * 4, ((y + profY0) * prof.w + prof.w) * 4), ((r.y + y) * AW + r.x) * 4);
      continue;
    }
    const Lr = layers[r.name];
    const src = r.side === 'front' ? Lr.rgb : r.side === 'back' ? backs[r.name] : r.side === 'side' ? sides[r.name] : sidesB[r.name];
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      const q = y * r.w + x, o = ((r.y + y) * AW + r.x + x) * 4;
      atlas.data[o] = src[q * 3]; atlas.data[o + 1] = src[q * 3 + 1]; atlas.data[o + 2] = src[q * 3 + 2];
      atlas.data[o + 3] = r.side === 'side' || r.side === 'sideB' ? sides[r.name].alpha[q] : Lr.alpha[q];
    }
  }

  // ---- 5) esqueleto de repouso (unidades)
  const R = k => toR(J[k]);
  const restPos = {
    pelvis: toR(J.pelvis), spine: toR(mid), chest: toR(chest), head: R('neck'),
    upperL: R('shoulderL'), foreL: R('elbowL'), handL: R('wristL'), upperR: R('shoulderR'), foreR: R('elbowR'), handR: R('wristR'),
    thighL: R('hipL'), shinL: R('kneeL'), footL: R('ankleL'), thighR: R('hipR'), shinR: R('kneeR'), footR: R('ankleR'),
  };
  const angDown = (a, b) => { const A = toR(a), Bp = toR(b); return Math.atan2(Bp[0] - A[0], -(Bp[1] - A[1])); };
  const angUp = (a, b) => { const A = toR(a), Bp = toR(b); return Math.atan2(-(Bp[0] - A[0]), Bp[1] - A[1]); };
  const ang = {
    spine: angUp(J.pelvis, J.neck), head: angUp(J.neck, J.headTop),
    upperL: angDown(J.shoulderL, J.elbowL), foreL: angDown(J.elbowL, J.wristL), handL: angDown(J.wristL, J.handL),
    upperR: angDown(J.shoulderR, J.elbowR), foreR: angDown(J.elbowR, J.wristR), handR: angDown(J.wristR, J.handR),
    thighL: angDown(J.hipL, J.kneeL), shinL: angDown(J.kneeL, J.ankleL), thighR: angDown(J.hipR, J.kneeR), shinR: angDown(J.kneeR, J.ankleR),
  };
  const restAng = {
    pelvis: ang.spine, spine: ang.spine, chest: ang.spine, head: ang.head,
    upperL: ang.upperL, foreL: ang.foreL, handL: ang.handL, upperR: ang.upperR, foreR: ang.foreR, handR: ang.handR,
    thighL: ang.thighL, shinL: ang.shinL, footL: ang.shinL, thighR: ang.thighR, shinR: ang.shinR, footR: ang.shinR,
  };
  const dist = (a, b) => Math.hypot(J[a][0] - J[b][0], J[a][1] - J[b][1]) / Hpx;
  const lens = {
    upperL: dist('shoulderL', 'elbowL'), foreL: dist('elbowL', 'wristL'), handL: dist('wristL', 'handL'),
    upperR: dist('shoulderR', 'elbowR'), foreR: dist('elbowR', 'wristR'), handR: dist('wristR', 'handR'),
    thighL: dist('hipL', 'kneeL'), shinL: dist('kneeL', 'ankleL'), thighR: dist('hipR', 'kneeR'), shinR: dist('kneeR', 'ankleR'),
  };
  const footL = 0.15 * Math.pow(clamp((lens.thighL + lens.shinL + lens.thighR + lens.shinR) / 2 / 0.48, 0.5, 1.3), 0.6);
  const rig = {
    restPos, restAng, lens, footL, headTop: toR(J.headTop),
    ankleH: { L: (soles.L - J.ankleL[1]) / Hpx, R: (soles.R - J.ankleR[1]) / Hpx },
    keep: clamp(shape.keep, 0, 1),
    // vieses: ângulo da imagem menos o ângulo da pose de repouso das animações
    bias: {
      spine: ang.spine, head: ang.head - ang.spine,
      upperL: ang.upperL - ang.spine - 0.16, foreL: ang.foreL - ang.upperL, handL: ang.handL - ang.foreL,
      upperR: ang.upperR - ang.spine + 0.16, foreR: ang.foreR - ang.upperR, handR: ang.handR - ang.foreR,
      thighL: ang.thighL - ang.spine - 0.03, shinL: ang.shinL - ang.thighL,
      thighR: ang.thighR - ang.spine + 0.03, shinR: ang.shinR - ang.thighR,
    },
  };
  // braços muito abertos (pose em T): não leva a abertura inteira para todas as animações
  for (const k of ['upperL', 'upperR']) { const b = rig.bias[k]; if (Math.abs(b) > 0.5) rig.bias[k] = Math.sign(b) * (0.5 + (Math.abs(b) - 0.5) * 0.35); }
  for (const k of ['thighL', 'thighR']) rig.bias[k] = clamp(rig.bias[k], -0.35, 0.35);

  // ---- 6) malha
  const mesh = { pos: [], uv: [], uv2: [], uv3: [], nrm: [], sw: [], pw: [], b0: [], b1: [], wt: [], idx: [] };
  const finPairs = []; // V6 (8): [ponta da aba, vértice da borda própria] × n
  const bodyRows = []; // perfil de profundidade do tronco (para braços na frente dele)
  const restFrame = BONES.map(n => rotZ(restAng[n] || 0));
  const restFrameT = restFrame.map(tr3);
  const P0 = BONES.map(n => restPos[n]);
  // vértice: posição de repouso Q (unidades), uv da frente/costas, 2 ossos + peso
  // + uv2 (camada lateral), normal de repouso e peso "lateral" (|sen ψ|) para trocar pela textura lateral
  const rp = rectOf['profile:profile'];
  // perfil: projeção de lado (ao longo de X) da posição de repouso — o mesmo ponto do corpo nas duas laterais
  const uv3Of = Q => {
    if (!rp) return [0.5 / AW, 0.5 / AH]; // texel transparente
    const x = clamp(prof.cx - Q[2] * Hpx, 0, rp.w - 1), y = clamp(soleY - Q[1] * Hpx - profY0, 0, rp.h - 1);
    return [(rp.x + x) / AW, (rp.y + y) / AH];
  };
  let pwNext = 0;
  const addVert = (Q, u, v, b0, b1, wt, u2 = u, v2 = v, nrm = [0, 0, 1], sw = 0, noProfile = false) => {
    const i = mesh.pos.length / 3;
    mesh.pos.push(Q[0], Q[1], Q[2]); mesh.uv.push(u, v); mesh.b0.push(b0); mesh.b1.push(b1); mesh.wt.push(wt);
    mesh.uv2.push(u2, v2); mesh.nrm.push(nrm[0], nrm[1], nrm[2]); mesh.sw.push(sw);
    const t3 = noProfile ? [0.5 / AW, 0.5 / AH] : uv3Of(Q);
    mesh.uv3.push(t3[0], t3[1]);
    mesh.pw.push(noProfile || !rp ? 0 : pwNext);
    return i;
  };
  const NF = 12; // colunas por meia-volta
  const pexp = 2 / Math.max(2, shape.boxy);
  const sgnPow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  /**
   * Cilindro de uma parte: rows = [{ x, y (px), nx, ny (normal px), aL, aR (px), zc, bF, bB (unid.), b0, b1, wt, foot? }]
   */
  const ranges = [];
  const addTube = (partName, rows) => {
    const i0 = mesh.idx.length;
    addTubeInner(partName, rows);
    ranges.push({ part: partName, start: i0, count: mesh.idx.length - i0 });
  };
  const addTubeInner = (partName, rows) => {
    const Lr = layers[partName];
    const rf = rectOf[partName + ':front'], rb = rectOf[partName + ':back'], rsF = rectOf[partName + ':side'], rsB = rectOf[partName + ':sideB'];
    for (const side of ['front', 'back']) {
      const rect = side === 'front' ? rf : rb;
      const base = mesh.pos.length / 3;
      for (const r of rows) {
        for (let c = 0; c <= NF; c++) {
          let psi = -Math.PI / 2 + (c / NF) * Math.PI; // -90°..90°
          const ex = r.foot || r.isHead ? 1 : pexp;
          let lat, zz;
          if (r.fin) {
            // V6 (8): o volume usa a largura PRÓPRIA da parte (foL/foR); a área preenchida atrás de um braço/mão
            // (aL/aR além dela) vira uma aba fina no plano do eixo. Antes o tronco/perna engordava até lá com volume
            // cheio e "engolia" o braço colado: no ¾ apareciam bloco de calça/jaqueta e mão solta.
            const half = NF / 2, k = c - half;
            if (Math.abs(k) >= half) { psi = Math.sign(k) * Math.PI / 2; lat = Math.sign(k) * (k < 0 ? r.aL : r.aR); zz = 0; }
            else { psi = k / (half - 1) * Math.PI / 2; lat = (k < 0 ? r.foL : r.foR) * sgnPow(Math.sin(psi), ex); zz = sgnPow(Math.cos(psi), r.foot ? 0.6 : ex); }
          } else {
            const s0 = Math.sin(psi);
            lat = (s0 < 0 ? r.aL : r.aR) * sgnPow(s0, ex);
            zz = sgnPow(Math.cos(psi), r.foot ? 0.6 : ex);
          }
          const sn = Math.sin(psi);
          const ix = r.x + r.nx * lat, iy = r.y + r.ny * lat;
          let z;
          if (side === 'front') z = r.zc + r.bF * zz + (r.nose ? r.nose * Math.exp(-((psi / 0.32) ** 2)) : 0);
          else z = r.zc - r.bB * zz;
          const Q = [(ix - ax) / Hpx, (soleY - iy) / Hpx, z];
          const u = (rect.x + (ix - Lr.x0)) / AW, v = (rect.y + (iy - Lr.y0)) / AH;
          // a lateral pega a cor ~30% para dentro da borda (roupa, não o contorno/brilho de borda)
          const sw0 = smooth(0.45, 0.93, Math.abs(sn));
          const lat2 = lat * (1 - 0.3 * sw0);
          const ix2 = r.x + r.nx * lat2, iy2 = r.y + r.ny * lat2;
          const rs = side === 'front' ? rsF : rsB;
          const u2 = (rs.x + (ix2 - Lr.x0)) / AW, v2 = (rs.y + (iy2 - Lr.y0)) / AH;
          // normal aproximada (lado da seção + frente/trás), em unidades do esqueleto
          // direção lateral deste lado da seção (para onde este lado 'olha'): decide quando a câmera o vê de lado
          const sg = sn >= 0 ? 1 : -1;
          const nl = [r.nx * sg, -r.ny * sg, 0];
          const nn = Math.hypot(nl[0], nl[1], nl[2]) || 1;
          let { b0, b1, wt } = r;
          if (r.skirt != null) {
            // saia: cada metade acompanha a coxa do seu lado, mais perto da barra
            const k = r.skirt * 0.8 * Math.pow(Math.min(1, Math.abs(sn) * 1.25), 0.8);
            b0 = B.pelvis; b1 = sn >= 0 ? B.thighL : B.thighR; wt = 1 - k;
          }
          pwNext = smooth(0.72, 0.97, Math.abs(sn));
          const vi = addVert(Q, u, v, b0, b1, wt, u2, v2, [nl[0] / nn, nl[1] / nn, nl[2] / nn], !prof && (r.foot || r.isHead) ? sw0 * 0.5 : sw0);
          // V6 (8): ponta da aba → vértice da borda própria (o motor recolhe a aba nas vistas ¾/perfil)
          if (r.fin && (c === 0 || c === NF)) finPairs.push(vi, c === 0 ? vi + 1 : vi - 1);
        }
      }
      const cols = NF + 1;
      for (let i = 0; i < rows.length - 1; i++) for (let c = 0; c < NF; c++) {
        const a = base + i * cols + c, b = a + 1, d = a + cols, e = d + 1;
        pushTri(a, d, b, side, rows[i], rows[i + 1]);
        pushTri(b, d, e, side, rows[i], rows[i + 1]);
      }
    }
  };
  // orienta cada triângulo para fora (normal × deslocamento do centro da seção)
  const pushTri = (a, b, c, side) => {
    const P = mesh.pos;
    const ax0 = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax0, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az;
    const vx = P[c * 3] - ax0, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
    const nz = ux * vy - uy * vx;
    const want = side === 'front' ? 1 : -1;
    // superfície vista de frente (z) decide; triângulos de perfil usam o lado (x)
    let flip = false;
    if (Math.abs(nz) > 1e-12) flip = nz * want < 0;
    else { const nx = uy * vz - uz * vy; flip = nx * ((P[a * 3] + P[b * 3] + P[c * 3]) / 3) < 0; }
    if (flip) mesh.idx.push(a, c, b); else mesh.idx.push(a, b, c);
  };

  // linhas ao longo de uma polilinha (px) com normal suavizada e larguras medidas na camada
  const rowsAlong = (partName, pts, step, maxA, fn, maxGap = Infinity) => {
    const Lr = layers[partName];
    const { rows, len } = resample(pts, step);
    // direções suavizadas
    const n = rows.length;
    for (let i = 0; i < n; i++) {
      const win = Math.max(1, Math.round(n * 0.04));
      const a = rows[Math.max(0, i - win)], b = rows[Math.min(n - 1, i + win)];
      let dx = b.x - a.x, dy = b.y - a.y;
      const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      rows[i].nx = dy; rows[i].ny = -dx; // normal "para +x" quando a linha desce
      rows[i].t = len > 0 ? rows[i].u / len : 0;
    }
    // larguras: pixel mais distante da camada sobre a normal (aceita vãos — nos membros só vãos pequenos, V6 (8):
    // um pedaço solto do mesmo rótulo longe do osso esticava o tubo do braço numa "placa" vista no ¾)
    for (const r of rows) {
      for (const sgn of [-1, 1]) {
        let far = 0, farOwn = 0;
        for (let k = 1; k <= maxA; k += 0.75) {
          if (k - far > maxGap) break;
          const X = Math.round(r.x + r.nx * k * sgn - Lr.x0), Y = Math.round(r.y + r.ny * k * sgn - Lr.y0);
          if (X < 0 || Y < 0 || X >= Lr.w || Y >= Lr.h) continue;
          const q = Y * Lr.w + X;
          if (Lr.alpha[q] > 10) far = k;
          if (Lr.own[q] && Lr.alpha[q] > 60) farOwn = k;
        }
        if (sgn < 0) { r.aL = far; r.aLo = farOwn; } else { r.aR = far; r.aRo = farOwn; }
      }
    }
    // dilata/suaviza as larguras (sem dentes) + margem
    for (const key of ['aL', 'aR']) {
      const src = rows.map(r => r[key]);
      for (let i = 0; i < n; i++) { let m = 0; for (let k = -2; k <= 2; k++) { const j = i + k; if (j >= 0 && j < n) m = Math.max(m, src[j]); } rows[i][key] = m + 1.5; }
    }
    for (const r of rows) fn(r);
    return rows;
  };
  const W2 = (b0, b1, k) => ({ b0: B[b0], b1: B[b1], wt: 1 - clamp(k, 0, 1) }); // wt = peso do b0
  const stepPx = Math.max(1.5, Hpx * 0.009);

  // corpo: do alto (acima do topo da cabeça) até embaixo do quadril (saia)
  {
    const Lr = layers.body;
    const up = [J.headTop[0] - J.neck[0], J.headTop[1] - J.neck[1]];
    const ul = Math.hypot(up[0], up[1]) || 1;
    // V6 (8): a ponta acima da cabeça segue o eixo pescoço→topo com o comprimento limitado pela camada. Antes só o
    // y era limitado (o x andava 25% da altura): o 1º trecho ficava quase deitado e as linhas do alto da cabeça
    // giravam — topo em "taça" no perfil e placa de cabelo solta no ¾.
    const upY = Math.max(0.35, -up[1] / ul);
    const extTop = clamp((J.headTop[1] - (Lr.y0 - 2)) / upY, 1.5 / upY, Hpx * 0.25);
    const top = [J.headTop[0] + up[0] / ul * extTop, Math.min(J.headTop[1] - 1, J.headTop[1] + up[1] / ul * extTop)];
    let lowY = J.pelvis[1];
    for (let y = Lr.h - 1; y >= 0; y--) { let any = false; for (let x = 0; x < Lr.w; x++) if (Lr.alpha[y * Lr.w + x] > 10) { any = true; break; } if (any) { lowY = y + Lr.y0 + 1; break; } }
    const dn = [J.pelvis[0] - chest[0], J.pelvis[1] - chest[1]];
    const dl = Math.hypot(dn[0], dn[1]) || 1;
    const below = Math.max(Hpx * 0.02, lowY - J.pelvis[1] + 2);
    const bottom = [J.pelvis[0] + dn[0] / dl * below, J.pelvis[1] + dn[1] / dl * below];
    const pts = [top, J.headTop, J.neck, chest, mid, J.pelvis, bottom];
    // posições (arco) das juntas
    const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const uNeck = acc[2], uChest = acc[3], uMid = acc[4], uPel = acc[5];
    const headH = uNeck - acc[1];
    const nb = Math.max(2, headH * 0.18);
    const extB = extR.body;
    // extensão do perfil (frente/costas) por linha da imagem, suavizada
    let profExt = null;
    if (prof) {
      const raw = new Array(h).fill(null);
      for (let y = 0; y < Math.min(h, prof.h); y++) {
        // trecho contínuo que contém o centro (ou o mais perto dele): arco/aljava soltos atrás não contam
        const row = y * prof.w, cxi = Math.round(prof.cx);
        const on = x => x >= 0 && x < prof.w && prof.data[(row + x) * 4 + 3] > 100;
        let c0 = -1;
        for (let d = 0; d < prof.w; d++) { if (on(cxi - d)) { c0 = cxi - d; break; } if (on(cxi + d)) { c0 = cxi + d; break; } }
        if (c0 < 0 || Math.abs(c0 - cxi) > Hpx * 0.08) continue;
        let a = c0, b = c0;
        while (on(a - 1) || on(a - 2)) a--;
        while (on(b + 1) || on(b + 2)) b++;
        raw[y] = [(prof.cx - a) / Hpx, (b - prof.cx) / Hpx];
      }
      profExt = raw.map((v, y) => { const L = []; for (let k = -4; k <= 4; k++) { const q = raw[y + k]; if (q) L.push(q); } if (L.length < 3) return null; const m = i => L.map(q => q[i]).sort((p, q) => p - q)[L.length >> 1]; return [m(0), m(1)]; });
    }
    const rows = rowsAlong('body', pts, stepPx, Hpx * 0.45, r => {
      const u = r.u;
      // largura do tubo: a do próprio tronco + metade da área preenchida embaixo dos braços (não vira aba no ¾)
      if (r.aLo > 0) r.aL = Math.min(r.aL, r.aLo + extB * 0.5 + 1.5);
      if (r.aRo > 0) r.aR = Math.min(r.aR, r.aRo + extB * 0.5 + 1.5);
      let wsel;
      if (u < uNeck - nb) wsel = W2('head', 'chest', 0);
      else if (u < uNeck + nb) wsel = W2('head', 'chest', (u - (uNeck - nb)) / (2 * nb));
      else if (u < uChest) wsel = W2('chest', 'spine', 0);
      else if (u < uMid) wsel = W2('chest', 'spine', (u - uChest) / (uMid - uChest));
      else if (u < uPel) wsel = W2('spine', 'pelvis', (u - uMid) / (uPel - uMid));
      else wsel = W2('pelvis', 'spine', 0);
      Object.assign(r, wsel);
      // V6 (8): volume pela largura própria (a área preenchida atrás dos braços vira aba fina — ver addTubeInner)
      r.fin = true;
      r.foL = r.aLo > 0 ? Math.min(r.aL, r.aLo + 1.5) : r.aL;
      r.foR = r.aRo > 0 ? Math.min(r.aR, r.aRo + 1.5) : r.aR;
      const a = (r.foL + r.foR) / 2 / Hpx;
      const isHead = u < uNeck;
      r.isHead = isHead;
      const inNeck = u >= uNeck - nb * 0.5 && u < uNeck + (uChest - uNeck) * 0.45;
      const ratio = isHead ? shape.head : inNeck ? 0.95 : u > uPel ? (hemY != null ? 0.8 : 0.55 * shape.torso / 0.62) : shape.torso;
      let b = a * ratio;
      if (isHead) {
        b = headInfo.faceW ? headInfo.faceW / 2 / Hpx * 1.3 * (shape.head / 1.08) : Math.min(b, headInfo.headW / Hpx * 0.6);
        // V6 (8): profundidade limitada pela altura da cabeça — pele e cabelo de cores parecidas mediam o "rosto"
        // com o cabelo junto e a cabeça ficava 2× mais funda que alta (taça no perfil, placa no ¾)
        b = Math.min(b, headH / Hpx * 0.45 * (shape.head / 1.08));
        // perfil arredondado: crânio (alto) e queixo mais rasos que o meio da cabeça
        const k = (u - acc[1]) / Math.max(1, headH);
        const pk = 0.3 + 0.7 * Math.sqrt(Math.max(0, 1 - ((k - 0.42) / 0.62) ** 2));
        // V6 (8): fatia estreita (alto da cabeça, acima do topo) é rasa como numa esfera — fecha o topo do tubo
        const wr = clamp((r.foL + r.foR) / 2 / Math.max(1, (headInfo.headW || Hpx * 0.1) / 2) * 1.15, 0.15, 1);
        b *= Math.min(pk, wr);
      }
      else if (inNeck) b = Math.min(b, Math.max(clamp(headH / Hpx * 0.32, 0.03, 0.06), a * shape.torso)); // V6 (8): pescoço com cabelo/ombro não vira "gola" funda
      else b = Math.min(b, 0.13);
      r.bF = b; r.bB = b * (isHead ? 1.1 : 0.92); r.zc = isHead ? -b * 0.08 : 0;
      // saia/vestido: abaixo do quadril, o pano se reparte entre as coxas até a barra
      if (hemY != null && u > uPel) r.skirt = clamp((r.y - J.pelvis[1]) / Math.max(1, hemY - J.pelvis[1]), 0, 1);
      // nariz (só perfil): no meio do rosto
      if (isHead && shape.nose > 0) { const k = (u - acc[1]) / Math.max(1, headH); r.nose = Math.max(0, Math.sin(clamp((k - 0.42) / 0.3, 0, 1) * Math.PI)) * b * 0.22 * shape.nose; }
      const pe = profExt?.[Math.round(r.y)];
      if (pe) { r.bF = clamp(pe[0] * 0.95, r.bF * 0.4, r.bF * 2.6); r.bB = clamp(pe[1] * 0.95, r.bB * 0.4, r.bB * 2.6); r.zc = 0; r.nose = 0; }
      bodyRows.push({ y: r.y, x: r.x, aL: r.aL, aR: r.aR, aLo: r.aLo, aRo: r.aRo, bF: r.bF, bB: r.bB, nx: r.nx, ny: r.ny, zc: r.zc, isHead: r.isHead });
    });
    addTube('body', rows);
  }
  // profundidade da frente do tronco num ponto (px) — braço passando na frente do corpo
  const bodyFrontZ = (X, Y) => {
    let best = null, bd = 1e9;
    for (const r of bodyRows) { const d = Math.abs(r.y - Y); if (d < bd) { bd = d; best = r; } }
    if (!best || bd > stepPx * 2) return null;
    const off = X - best.x;
    // só os pixels do PRÓPRIO tronco (não a área preenchida embaixo dos braços)
    const a = off < 0 ? best.aLo : best.aRo;
    if (!a || Math.abs(off) >= a * 0.8) return null;
    const s = Math.abs(off) / a;
    return best.bF * Math.pow(Math.max(0, 1 - Math.pow(s, 2 / pexp)), pexp / 2);
  };
  // braços
  for (const s of ['L', 'R']) {
    if (!layers['arm' + s]) continue;
    const S = J['shoulder' + s], E = J['elbow' + s], Wr = J['wrist' + s], T = J['hand' + s];
    const dir = [E[0] - S[0], E[1] - S[1]]; const dl = Math.hypot(dir[0], dir[1]) || 1;
    const capLen = armHalf(s) * 1.3;
    const cap = [S[0] - dir[0] / dl * capLen, S[1] - dir[1] / dl * capLen];
    const td = [T[0] - Wr[0], T[1] - Wr[1]]; const tl = Math.hypot(td[0], td[1]) || 1;
    const tip = [T[0] + td[0] / tl * armHalf(s) * 1.2, T[1] + td[1] / tl * armHalf(s) * 1.2];
    const pts = [cap, S, E, Wr, T, tip];
    const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const uS = acc[1], uE = acc[2], uW = acc[3];
    const eb = armHalf(s) * 0.9, wb = armHalf(s) * 0.6;
    const ah = armHalf(s) / Hpx;
    const rows = rowsAlong('arm' + s, pts, stepPx * 0.8, Hpx * 0.16, r => {
      const u = r.u;
      let ws;
      const softS = (uE - uS) * 0.22;
      if (u < uS) ws = W2('upper' + s, 'chest', 0.5 * (1 - u / uS) + 0.3);
      else if (u < uS + softS) ws = W2('upper' + s, 'chest', 0.3 * (1 - (u - uS) / softS)); // ombro macio
      else if (u < uE - eb) ws = W2('upper' + s, 'fore' + s, 0);
      else if (u < uE + eb) ws = W2('upper' + s, 'fore' + s, (u - (uE - eb)) / (2 * eb));
      else if (u < uW - wb) ws = W2('fore' + s, 'hand' + s, 0);
      else if (u < uW + wb) ws = W2('fore' + s, 'hand' + s, (u - (uW - wb)) / (2 * wb));
      else ws = W2('hand' + s, 'fore' + s, 0);
      Object.assign(r, ws);
      const a = Math.min((r.aL + r.aR) / 2 / Hpx, ah * 2.2);
      r.bF = r.bB = a * shape.limbs;
      // na frente do tronco (mão na barriga, braços cruzados): vem para a frente
      const zf = bodyFrontZ(r.x, r.y);
      r.zc = zf != null && u > uS ? zf + r.bB * 0.7 : 0;
    }, Math.max(3, armHalf(s) * 0.9));
    // suaviza zc
    for (let k = 0; k < 3; k++) for (let i = 1; i < rows.length - 1; i++) rows[i].zc = (rows[i - 1].zc + 2 * rows[i].zc + rows[i + 1].zc) / 4;
    addTube('arm' + s, rows);
  }
  // pernas (com o pé em cunha para a frente)
  for (const s of ['L', 'R']) {
    if (!layers['leg' + s]) continue;
    const H0 = J['hip' + s], K = J['knee' + s], A = J['ankle' + s];
    const dir = [K[0] - H0[0], K[1] - H0[1]]; const dl = Math.hypot(dir[0], dir[1]) || 1;
    const capLen = legHalf(s) * 1.4;
    const cap = [H0[0] - dir[0] / dl * capLen, H0[1] - dir[1] / dl * capLen];
    const sole = [A[0], soles[s] + 1];
    const pts = [cap, H0, K, A, sole];
    const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const uH = acc[1], uK = acc[2], uA = acc[3], uSole = acc[4];
    const kb = legHalf(s) * 0.9, abl = legHalf(s) * 0.5;
    const lh2 = legHalf(s) / Hpx;
    const footLen = rig.footL;
    const extL = extR['leg' + s];
    const rows = rowsAlong('leg' + s, pts, stepPx * 0.85, Hpx * 0.2, r => {
      const u = r.u;
      if (r.aLo > 0) r.aL = Math.min(r.aL, r.aLo + extL * 0.4 + 1.5); else r.aL = Math.min(r.aL, legHalf(s) * 1.2);
      if (r.aRo > 0) r.aR = Math.min(r.aR, r.aRo + extL * 0.4 + 1.5); else r.aR = Math.min(r.aR, legHalf(s) * 1.2);
      let ws;
      const softH = (uK - uH) * 0.35;
      if (u < uH) ws = W2('thigh' + s, 'pelvis', 0.6);
      else if (u < uH + softH) ws = W2('thigh' + s, 'pelvis', 0.6 * (1 - (u - uH) / softH)); // quadril macio
      else if (u < uK - kb) ws = W2('thigh' + s, 'shin' + s, 0);
      else if (u < uK + kb) ws = W2('thigh' + s, 'shin' + s, (u - (uK - kb)) / (2 * kb));
      else if (u < uA - abl) ws = W2('shin' + s, 'foot' + s, 0);
      else if (u < uA + abl * 0.5) ws = W2('shin' + s, 'foot' + s, (u - (uA - abl)) / (1.5 * abl));
      else ws = W2('foot' + s, 'shin' + s, 0);
      Object.assign(r, ws);
      // V6 (8): coxa atrás da mão pendurada vira aba fina (sem engolir a mão no ¾)
      r.fin = true;
      r.foL = r.aLo > 0 ? Math.min(r.aL, r.aLo + 1.5) : r.aL;
      r.foR = r.aRo > 0 ? Math.min(r.aR, r.aRo + 1.5) : r.aR;
      const a = Math.min((r.foL + r.foR) / 2 / Hpx, lh2 * 2.4);
      r.bF = r.bB = a * shape.limbs * 1.05;
      r.zc = 0;
      if (u < uH) {
        // tampa acima do quadril: fica DENTRO da pelve (estreita e rasa), só para não abrir buraco ao dobrar
        const k = u / Math.max(1, uH);
        r.aL = Math.min(r.aL, legHalf(s) * (0.8 + 0.3 * k)); r.aR = Math.min(r.aR, legHalf(s) * (0.8 + 0.3 * k));
        r.bF = r.bB = Math.min(r.bF, lh2 * 0.75);
      }
      if (u > uA) {
        // pé: a frente da imagem vira o peito do pé descendo até a ponta; o calcanhar fica atrás
        const k = clamp((u - uA) / Math.max(1, uSole - uA), 0, 1);
        r.foot = true;
        r.bF = lerp(r.bF, footLen * 0.85, Math.pow(k, 0.7));
        r.bB = lerp(r.bB, footLen * 0.22, k);
      }
      r.foL = Math.min(r.foL, r.aL); r.foR = Math.min(r.foR, r.aR);
    }, Math.max(3, legHalf(s) * 0.8));
    addTube('leg' + s, rows);
  }

  // ---- 7) sobras (arma na mão, asa, rabo…): cartões presos ao osso mais próximo
  const cover = new Uint8Array(N);
  {
    // rasteriza os triângulos da frente em repouso
    const P = mesh.pos;
    const tri = (i0, i1, i2) => {
      const xs = [i0, i1, i2].map(i => ax + P[i * 3] * Hpx), ys = [i0, i1, i2].map(i => soleY - P[i * 3 + 1] * Hpx);
      const minX = Math.max(0, Math.floor(Math.min(...xs)) - 1), maxX = Math.min(w - 1, Math.ceil(Math.max(...xs)) + 1);
      const minY = Math.max(0, Math.floor(Math.min(...ys)) - 1), maxY = Math.min(h - 1, Math.ceil(Math.max(...ys)) + 1);
      const d = (xs[1] - xs[0]) * (ys[2] - ys[0]) - (xs[2] - xs[0]) * (ys[1] - ys[0]);
      if (Math.abs(d) < 1e-9) return;
      for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
        const qx = x + 0.5, qy = y + 0.5;
        const l1 = ((xs[1] - qx) * (ys[2] - qy) - (xs[2] - qx) * (ys[1] - qy)) / d;
        const l2 = ((xs[2] - qx) * (ys[0] - qy) - (xs[0] - qx) * (ys[2] - qy)) / d;
        const l3 = 1 - l1 - l2;
        if (l1 >= -0.08 && l2 >= -0.08 && l3 >= -0.08) cover[y * w + x] = 1;
      }
    };
    const I = mesh.idx;
    for (let k = 0; k < I.length; k += 3) {
      // só os triângulos da frente (z ≥ centro) cobrem a imagem
      if (P[I[k] * 3 + 2] + P[I[k + 1] * 3 + 2] + P[I[k + 2] * 3 + 2] < -1e-6) continue;
      tri(I[k], I[k + 1], I[k + 2]);
    }
  }
  const cards = [];
  {
    const seen = new Uint8Array(N);
    const q = new Int32Array(N);
    for (let s0 = 0; s0 < N; s0++) {
      if (seen[s0] || cover[s0] || L[s0] < 0 || data[s0 * 4 + 3] < 60) continue;
      let qh = 0, qt = 0; q[qt++] = s0; seen[s0] = 1;
      let x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0;
      const part = L[s0];
      while (qh < qt) {
        const p = q[qh++];
        const x = p % w, y = (p / w) | 0;
        sx += x; sy += y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let k = 0; k < 4; k++) {
          const nx = k === 0 ? x - 1 : k === 1 ? x + 1 : x, ny = k === 2 ? y - 1 : k === 3 ? y + 1 : y;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const n = ny * w + nx;
          if (seen[n] || cover[n] || L[n] !== part || data[n * 4 + 3] < 60) continue;
          seen[n] = 1; q[qt++] = n;
        }
      }
      if (qt < Math.max(24, Hpx * Hpx * 0.00015)) continue;
      cards.push({ part: PARTS[part], x0: x0 - 2, y0: y0 - 2, x1: x1 + 3, y1: y1 + 3, cx: sx / qt, cy: sy / qt, n: qt });
    }
  }
  const boneJoint = { body: [['head', J.neck], ['chest', chest], ['pelvis', J.pelvis]], armL: [['upperL', J.shoulderL], ['foreL', J.elbowL], ['handL', J.wristL]], armR: [['upperR', J.shoulderR], ['foreR', J.elbowR], ['handR', J.wristR]], legL: [['thighL', J.hipL], ['shinL', J.kneeL], ['footL', J.ankleL]], legR: [['thighR', J.hipR], ['shinR', J.kneeR], ['footR', J.ankleR]] };
  const boneSegs = {
    head: [J.neck, J.headTop], chest: [chest, J.neck], pelvis: [J.pelvis, mid],
    upperL: [J.shoulderL, J.elbowL], foreL: [J.elbowL, J.wristL], handL: [J.wristL, J.handL], upperR: [J.shoulderR, J.elbowR], foreR: [J.elbowR, J.wristR], handR: [J.wristR, J.handR],
    thighL: [J.hipL, J.kneeL], shinL: [J.kneeL, J.ankleL], footL: [J.ankleL, [J.ankleL[0], soles.L]], thighR: [J.hipR, J.kneeR], shinR: [J.kneeR, J.ankleR], footR: [J.ankleR, [J.ankleR[0], soles.R]],
  };
  for (const c of cards.slice(0, 12)) {
    // osso: o segmento da parte mais perto da massa do cartão
    let bone = boneJoint[c.part][0][0], bd = 1e18;
    for (const [bn] of boneJoint[c.part]) { const [a, b] = boneSegs[bn]; const d = dist2Seg(c.cx, c.cy, a, b); if (d < bd) { bd = d; bone = bn; } }
    // cartão: grade 4×4 (frente e verso) na posição da imagem, com a textura da camada da parte (frente/costas)
    const Lr = layers[c.part];
    const rf = rectOf[c.part + ':front'], rb = rectOf[c.part + ':back'];
    const zc = (() => { const z = bodyFrontZ(c.cx, c.cy); return c.part !== 'body' && z != null ? z + 0.01 : 0; })();
    const ci0 = mesh.idx.length;
    for (const side of ['front', 'back']) {
      const rect = side === 'front' ? rf : rb;
      const base = mesh.pos.length / 3;
      const G = 4;
      for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
        const ix = clamp(lerp(c.x0, c.x1, i / G), Lr.x0, Lr.x0 + Lr.w), iy = clamp(lerp(c.y0, c.y1, j / G), Lr.y0, Lr.y0 + Lr.h);
        const cu = (rect.x + (ix - Lr.x0)) / AW, cv = (rect.y + (iy - Lr.y0)) / AH;
        addVert([(ix - ax) / Hpx, (soleY - iy) / Hpx, zc + (side === 'front' ? 0.002 : -0.002)], cu, cv, B[bone], B[bone], 1, cu, cv, [0, 0, side === 'front' ? 1 : -1], 0, true);
      }
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        const a = base + j * (G + 1) + i, b = a + 1, d = a + G + 1, e = d + 1;
        // frente: CCW visto de +z (imagem: y para baixo → inverte)
        if (side === 'front') mesh.idx.push(a, d, b, b, d, e); else mesh.idx.push(a, b, d, b, e, d);
      }
    }
    ranges.push({ part: c.part, start: ci0, count: mesh.idx.length - ci0, card: true });
  }

  // ---- empacota
  const nv = mesh.pos.length / 3;
  const out = {
    pos: new Float32Array(mesh.pos), uv: new Float32Array(mesh.uv),
    b0: new Uint8Array(mesh.b0), b1: new Uint8Array(mesh.b1), wt: new Float32Array(mesh.wt),
    idx: nv > 65535 ? new Uint32Array(mesh.idx) : new Uint16Array(mesh.idx),
    uv2: new Float32Array(mesh.uv2), uv3: new Float32Array(mesh.uv3), sw: new Float32Array(mesh.sw), pw: new Float32Array(mesh.pw), nl: new Float32Array(nv * 3), hasProfile: !!rp,
    ranges, fin: finPairs.length ? new Int32Array(finPairs) : null,
  };
  // coordenadas locais de cada vértice nos dois ossos (para o skinning)
  out.l0 = new Float32Array(nv * 3); out.l1 = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    const Q = [out.pos[i * 3], out.pos[i * 3 + 1], out.pos[i * 3 + 2]];
    const a = app3(restFrameT[out.b0[i]], sub3(Q, P0[out.b0[i]]));
    const b = app3(restFrameT[out.b1[i]], sub3(Q, P0[out.b1[i]]));
    out.l0.set(a, i * 3); out.l1.set(b, i * 3);
    out.nl.set(app3(restFrameT[out.b0[i]], [mesh.nrm[i * 3], mesh.nrm[i * 3 + 1], mesh.nrm[i * 3 + 2]]), i * 3);
  }
  // largura máxima (para o quadro): maior |x| em repouso
  let maxX = 0, maxY = 0;
  for (let i = 0; i < nv; i++) { maxX = Math.max(maxX, Math.abs(out.pos[i * 3])); maxY = Math.max(maxY, out.pos[i * 3 + 1]); }
  return {
    atlas, mesh: out, rig,
    info: { Hpx, soleY, ax, cards: cards.length, verts: nv, tris: out.idx.length / 3, maxX, maxY, hair: headInfo.hair, skin: headInfo.skin, bald: headInfo.bald },
    labels: { L, w, h },
    debugRows: opts.debug ? bodyRows : undefined,
  };
}
