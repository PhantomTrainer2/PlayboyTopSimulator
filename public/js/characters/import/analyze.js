// Personagem a partir de PNG (pacote P): leitura da imagem.
//  • fundo: detecta transparência; sem ela, remove o fundo por preenchimento a partir das bordas (cores do fundo
//    agrupadas, tolerância, gradientes suaves, buracos fechados) com borda suave e "descontaminação" da cor;
//  • silhueta: máscara, componentes, recorte;
//  • esqueleto: cabeça, pescoço, ombros, quadril, joelhos, tornozelos, cotovelos, punhos e mãos
//    (larguras por linha, rastreio das pernas de baixo para cima, região dos braços fora do tronco +
//    caminho geodésico até a mão). Tudo em arrays (roda no worker). Coordenadas em pixels da imagem.
import { clamp, lerp } from './geom.js';

/** img = { w, h, data: Uint8ClampedArray RGBA } */
export function cloneImg(img) { return { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) }; }

// ---------------------------------------------------------------- fundo
/** Fração de pixels transparentes (no todo e na borda). */
export function alphaStats(img) {
  const { w, h, data } = img;
  let tr = 0, bt = 0, bn = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 200) tr++;
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { bn++; if (data[(y * w + x) * 4 + 3] < 200) bt++; }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { bn++; if (data[(y * w + x) * 4 + 3] < 200) bt++; }
  return { transparent: tr / (w * h), border: bt / Math.max(1, bn) };
}
/** A imagem já vem recortada (fundo transparente)? */
export function hasCutout(img) { const s = alphaStats(img); return s.border > 0.6 && s.transparent > 0.08; }

// distância de cor "redmean" normalizada (0..~1)
function cdist(r1, g1, b1, r2, g2, b2) {
  const rm = (r1 + r2) / 510, dr = (r1 - r2) / 255, dg = (g1 - g2) / 255, db = (b1 - b2) / 255;
  return Math.sqrt((2 + rm) * dr * dr + 4 * dg * dg + (3 - rm) * db * db) / 3;
}

/** Cores dominantes da borda (até k grupos; k-médias simples). */
export function borderColors(img, k = 4) {
  const { w, h, data } = img;
  const pts = [];
  const step = Math.max(1, Math.floor((w + h) / 400));
  const push = (x, y) => { const i = (y * w + x) * 4; if (data[i + 3] > 128) pts.push([data[i], data[i + 1], data[i + 2]]); };
  for (let x = 0; x < w; x += step) { push(x, 0); push(x, 1); push(x, h - 1); push(x, h - 2); }
  for (let y = 0; y < h; y += step) { push(0, y); push(1, y); push(w - 1, y); push(w - 2, y); }
  if (!pts.length) return [];
  let C = [];
  for (let i = 0; i < k; i++) C.push(pts[Math.floor((i + 0.5) / k * pts.length)].slice());
  for (let it = 0; it < 8; it++) {
    const S = C.map(() => [0, 0, 0, 0]);
    for (const p of pts) {
      let bi = 0, bd = 1e9;
      for (let j = 0; j < C.length; j++) { const d = cdist(p[0], p[1], p[2], C[j][0], C[j][1], C[j][2]); if (d < bd) { bd = d; bi = j; } }
      const s = S[bi]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++;
    }
    C = S.filter(s => s[3] > 0).map(s => [s[0] / s[3], s[1] / s[3], s[2] / s[3], s[3]]);
  }
  // descarta grupos raros (o personagem encostando na borda)
  const tot = pts.length;
  const out = C.filter(c => c[3] / tot > 0.06).map(c => [c[0], c[1], c[2]]);
  // funde grupos muito parecidos
  const merged = [];
  for (const c of out) if (!merged.some(m => cdist(m[0], m[1], m[2], c[0], c[1], c[2]) < 0.04)) merged.push(c);
  return merged;
}

/**
 * Remove o fundo (devolve uma NOVA imagem com alfa). opts:
 *  tolerance 0..0.5 (padrão 0.12), holes (remove "ilhas" de fundo fechadas, padrão true), feather (borda suave, padrão true)
 */
export function removeBackground(src, opts = {}) {
  const img = cloneImg(src);
  const { w, h, data } = img;
  const N = w * h;
  const bg = opts.colors?.length ? opts.colors : borderColors(src);
  if (!bg.length) return img;
  // tolerância automática: quanto as cores da borda variam em volta dos grupos (fundo liso → tolerância justa,
  // pele clara num fundo claro não some)
  const tol = Number.isFinite(opts.tolerance) ? opts.tolerance : autoTolerance(src, bg);
  img.tol = tol;
  // distância de cada pixel ao fundo mais próximo (0..255 para caber num Uint8)
  const dBg = new Float32Array(N);
  for (let p = 0, i = 0; p < N; p++, i += 4) {
    if (data[i + 3] < 16) { dBg[p] = 0; continue; }
    let best = 9;
    for (const c of bg) { const d = cdist(data[i], data[i + 1], data[i + 2], c[0], c[1], c[2]); if (d < best) best = d; }
    dBg[p] = best;
  }
  const isBg = new Uint8Array(N);
  const q = new Int32Array(N);
  let qh = 0, qt = 0;
  const seed = p => { if (!isBg[p] && dBg[p] < tol) { isBg[p] = 1; q[qt++] = p; } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  // preenchimento: aceita o vizinho perto do fundo, ou parecido com o atual (gradientes) sem se afastar demais
  while (qh < qt) {
    const p = q[qh++];
    const x = p % w, y = (p / w) | 0;
    const i = p * 4;
    for (let k = 0; k < 4; k++) {
      const nx = k === 0 ? x - 1 : k === 1 ? x + 1 : x, ny = k === 2 ? y - 1 : k === 3 ? y + 1 : y;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (isBg[n]) continue;
      const j = n * 4;
      let ok = dBg[n] < tol;
      if (!ok && dBg[n] < tol * 1.6 && dBg[n] <= dBg[p] + tol * 0.15) ok = cdist(data[i], data[i + 1], data[i + 2], data[j], data[j + 1], data[j + 2]) < tol * 0.25; // gradiente: só devagar e sem se afastar muito do fundo
      if (ok) { isBg[n] = 1; q[qt++] = n; }
    }
  }
  // ilhas de fundo fechadas (vão entre braço e corpo): bem parecidas com o fundo e de bom tamanho
  if (opts.holes !== false) {
    const seen = new Uint8Array(N);
    const minA = Math.max(10, N * 0.00004);
    for (let s = 0; s < N; s++) {
      if (seen[s] || isBg[s] || dBg[s] >= tol * 0.7) continue;
      let a = 0; qh = qt = 0; q[qt++] = s; seen[s] = 1;
      const comp = [];
      while (qh < qt) {
        const p = q[qh++]; comp.push(p); a++;
        const x = p % w, y = (p / w) | 0;
        for (let k = 0; k < 4; k++) {
          const nx = k === 0 ? x - 1 : k === 1 ? x + 1 : x, ny = k === 2 ? y - 1 : k === 3 ? y + 1 : y;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const n = ny * w + nx;
          if (seen[n] || isBg[n] || dBg[n] >= tol * 0.9) continue;
          seen[n] = 1; q[qt++] = n;
        }
      }
      // fundo de verdade é liso (pele/roupa clara têm sombreado): só remove manchas quase sem variação de cor
      if (a >= minA) {
        let s0 = 0, s1 = 0, s2 = 0, q0 = 0, q1 = 0, q2 = 0;
        for (const p of comp) { const i = p * 4; s0 += data[i]; s1 += data[i + 1]; s2 += data[i + 2]; q0 += data[i] * data[i]; q1 += data[i + 1] * data[i + 1]; q2 += data[i + 2] * data[i + 2]; }
        const sd = Math.sqrt(Math.max(0, q0 / a - (s0 / a) ** 2) + Math.max(0, q1 / a - (s1 / a) ** 2) + Math.max(0, q2 / a - (s2 / a) ** 2));
        let near = 9;
        for (const c of bg) near = Math.min(near, cdist(s0 / a, s1 / a, s2 / a, c[0], c[1], c[2]));
        if (sd < 7 && near < tol * 0.5) for (const p of comp) isBg[p] = 1;
      }
    }
  }
  // alfa + borda suave com descontaminação da cor do fundo
  for (let p = 0, i = 0; p < N; p++, i += 4) {
    if (isBg[p]) { data[i + 3] = 0; continue; }
    if (opts.feather === false) continue;
    const x = p % w, y = (p / w) | 0;
    const edge = (x > 0 && isBg[p - 1]) || (x < w - 1 && isBg[p + 1]) || (y > 0 && isBg[p - w]) || (y < h - 1 && isBg[p + w]);
    if (!edge) continue;
    const a = clamp((dBg[p] - tol * 0.6) / (tol * 2.2), 0.3, 1);
    if (a < 1) {
      let best = 9, c0 = bg[0];
      for (const c of bg) { const d = cdist(data[i], data[i + 1], data[i + 2], c[0], c[1], c[2]); if (d < best) { best = d; c0 = c; } }
      for (let k = 0; k < 3; k++) data[i + k] = clamp((data[i + k] - (1 - a) * c0[k]) / a, 0, 255);
      data[i + 3] = Math.round(data[i + 3] * a);
    }
  }
  removeSpecks(img, opts.minSpeck ?? 0.0012);
  return img;
}

/** Cor dominante (maior grupo de um k-médias com 3 grupos) de uma lista [r,g,b,…]. */
export function dominantColor(cols) {
  if (cols.length < 8) return null;
  let C = [cols[0], cols[cols.length >> 1], cols[cols.length - 1]].map(c => [c[0], c[1], c[2]]);
  let groups = [];
  for (let it = 0; it < 6; it++) {
    groups = C.map(() => []);
    for (const c of cols) { let bi = 0, bd = 9; for (let j = 0; j < C.length; j++) { const d = cdist(c[0], c[1], c[2], C[j][0], C[j][1], C[j][2]); if (d < bd) { bd = d; bi = j; } } groups[bi].push(c); }
    C = groups.map((g, j) => g.length ? [0, 1, 2].map(k => g.reduce((s, c) => s + c[k], 0) / g.length) : C[j]);
  }
  let bi = 0;
  for (let j = 1; j < groups.length; j++) if (groups[j].length > groups[bi].length) bi = j;
  return { color: C[bi], frac: groups[bi].length / cols.length };
}

/** Tolerância sugerida pelo ruído das cores da borda (percentil 95 da distância ao grupo mais próximo). */
export function autoTolerance(img, bg) {
  const { w, h, data } = img;
  const ds = [];
  const step = Math.max(1, Math.floor((w + h) / 600));
  const push = (x, y) => { const i = (y * w + x) * 4; if (data[i + 3] < 128) return; let b = 9; for (const c of bg) b = Math.min(b, cdist(data[i], data[i + 1], data[i + 2], c[0], c[1], c[2])); ds.push(b); };
  for (let x = 0; x < w; x += step) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y += step) { push(0, y); push(w - 1, y); }
  if (!ds.length) return 0.12;
  ds.sort((a, b) => a - b);
  // descarta os 8% mais distantes (personagem encostando na borda)
  const p = ds[Math.min(ds.length - 1, Math.floor(ds.length * 0.92))];
  return clamp(p * 2.5 + 0.045, 0.05, 0.2);
}

/** Cor da pele numa amostra do rosto: grupos de cor (k-médias) com preferência por tons quentes e não muito escuros. */
export function skinColor(cols) {
  if (cols.length < 8) return null;
  let C = [0.15, 0.5, 0.85].map(f => { const c = cols[Math.floor(f * (cols.length - 1))]; return [c[0], c[1], c[2]]; });
  let groups = [];
  for (let it = 0; it < 8; it++) {
    groups = C.map(() => []);
    for (const c of cols) { let bi = 0, bd = 9; for (let j = 0; j < C.length; j++) { const d = cdist(c[0], c[1], c[2], C[j][0], C[j][1], C[j][2]); if (d < bd) { bd = d; bi = j; } } groups[bi].push(c); }
    C = groups.map((g, j) => g.length ? [0, 1, 2].map(k => g.reduce((s, c) => s + c[k], 0) / g.length) : C[j]);
  }
  let best = null, bs = 0;
  for (let j = 0; j < C.length; j++) {
    const n = groups[j].length / cols.length;
    if (n < 0.15) continue;
    const [r, g, b] = C[j];
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const sc = n * (r >= g && g >= b * 0.95 ? 1.7 : 1) * (lum > 0.14 ? 1 : 0.35);
    if (sc > bs) { bs = sc; best = C[j]; }
  }
  return best;
}

/** Varinha mágica: deixa transparente a região parecida (conectada) a partir de (x, y). */
export function wandErase(img, x0, y0, tol = 0.1) {
  const { w, h, data } = img;
  x0 = Math.round(x0); y0 = Math.round(y0);
  if (x0 < 0 || y0 < 0 || x0 >= w || y0 >= h) return 0;
  const i0 = (y0 * w + x0) * 4;
  const r = data[i0], g = data[i0 + 1], b = data[i0 + 2];
  const seen = new Uint8Array(w * h);
  const q = new Int32Array(w * h);
  let qh = 0, qt = 0, n = 0;
  q[qt++] = y0 * w + x0; seen[y0 * w + x0] = 1;
  while (qh < qt) {
    const p = q[qh++];
    const i = p * 4;
    data[i + 3] = 0; n++;
    const x = p % w, y = (p / w) | 0;
    for (let k = 0; k < 4; k++) {
      const nx = k === 0 ? x - 1 : k === 1 ? x + 1 : x, ny = k === 2 ? y - 1 : k === 3 ? y + 1 : y;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const m = ny * w + nx;
      if (seen[m]) continue;
      seen[m] = 1;
      const j = m * 4;
      if (data[j + 3] < 8 || cdist(r, g, b, data[j], data[j + 1], data[j + 2]) < tol) q[qt++] = m;
    }
  }
  return n;
}

/** Remove pedacinhos soltos menores que frac × (maior pedaço). */
export function removeSpecks(img, frac = 0.0012) {
  const { w, h, data } = img;
  const N = w * h;
  const lab = new Int32Array(N).fill(-1);
  const q = new Int32Array(N);
  const sizes = [];
  for (let s = 0; s < N; s++) {
    if (lab[s] >= 0 || data[s * 4 + 3] < 96) continue;
    const id = sizes.length;
    let qh = 0, qt = 0; q[qt++] = s; lab[s] = id;
    while (qh < qt) {
      const p = q[qh++];
      const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const n = ny * w + nx;
        if (lab[n] >= 0 || data[n * 4 + 3] < 96) continue;
        lab[n] = id; q[qt++] = n;
      }
    }
    sizes.push(qt);
  }
  if (!sizes.length) return;
  const big = Math.max(...sizes);
  const keep = sizes.map(s => s >= big * frac);
  for (let p = 0; p < N; p++) {
    const l = lab[p];
    if (l >= 0 && !keep[l]) data[p * 4 + 3] = 0;
    else if (l < 0 && data[p * 4 + 3] > 0) {
      // semitransparente solto (névoa de recorte): some se não encosta em pixel firme
      const x = p % w, y = (p / w) | 0;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < w && ny < h && lab[ny * w + nx] >= 0 && keep[lab[ny * w + nx]]) { near = true; break; } }
      if (!near) data[p * 4 + 3] = 0;
    }
  }
}

/** Caixa do conteúdo (alfa ≥ th). */
export function contentBox(img, th = 24) {
  const { w, h, data } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] >= th) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// ---------------------------------------------------------------- esqueleto
/** Máscara reduzida (altura do conteúdo ~target px) para a leitura do esqueleto. */
function smallMask(img, target = 400) {
  const box = contentBox(img, 110);
  if (!box) return null;
  const f = Math.max(1, box.h / target);
  const W = Math.ceil(img.w / f), H = Math.ceil(img.h / f);
  const m = new Uint8Array(W * H);
  const { data, w } = img;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // maioria de 4 amostras dentro do bloco
    let c = 0;
    for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
      const sx = Math.min(img.w - 1, Math.floor((x + ox) * f)), sy = Math.min(img.h - 1, Math.floor((y + oy) * f));
      if (data[(sy * w + sx) * 4 + 3] >= 110) c++;
    }
    m[y * W + x] = c >= 2 ? 1 : 0;
  }
  return { m, W, H, f };
}

function rowRuns(m, W, H) {
  const runs = new Array(H);
  for (let y = 0; y < H; y++) {
    const r = [];
    let x = 0;
    while (x < W) {
      while (x < W && !m[y * W + x]) x++;
      if (x >= W) break;
      const a = x;
      while (x < W && m[y * W + x]) x++;
      const b = x - 1;
      // junta vãos de 1 px
      if (r.length && a - r[r.length - 1][1] <= 2) r[r.length - 1][1] = b; else r.push([a, b]);
    }
    runs[y] = r;
  }
  return runs;
}
const runNear = (runs, y, x) => {
  const r = runs[y];
  if (!r || !r.length) return null;
  let best = null, bd = 1e9;
  for (const s of r) { const d = x < s[0] ? s[0] - x : x > s[1] ? x - s[1] : 0; if (d < bd) { bd = d; best = s; } }
  return best;
};

/**
 * Lê o esqueleto. Devolve { joints: { nome: [x, y] } (px da imagem), info: { headFrac, skirt, legsTogether,
 * confidence: { armL, armR, legs, head }, bodyH } } ou null se não houver silhueta.
 */
export function detectSkeleton(img) {
  const S = smallMask(img);
  if (!S) return null;
  const { m, W, H, f } = S;
  const runs = rowRuns(m, W, H);
  let yT = -1, yB = -1;
  for (let y = 0; y < H; y++) if (runs[y].length) { if (yT < 0) yT = y; yB = y; }
  if (yT < 0 || yB - yT < 20) return null;
  const Hb = yB - yT + 1;
  const Y = fr => Math.round(yT + fr * Hb);
  // eixo: centro do pedaço mais largo das linhas do tronco
  const cs = [];
  for (let y = Y(0.18); y <= Y(0.5); y++) { let best = null; for (const s of runs[y]) if (!best || s[1] - s[0] > best[1] - best[0]) best = s; if (best) cs.push((best[0] + best[1]) / 2); }
  cs.sort((a, b) => a - b);
  let ax = cs.length ? cs[cs.length >> 1] : W / 2;
  const conf = { head: 1, armL: 1, armR: 1, legs: 1 };

  // ---- cabeça e pescoço: largura do pedaço central por linha
  const wAt = new Float32Array(H);
  const cAt = new Float32Array(H);
  let cx = ax;
  // topo da cabeça: centro do pedaço perto do eixo nas primeiras linhas
  for (let y = yT; y <= Math.min(yB, Y(0.55)); y++) {
    const r = runNear(runs, y, cx);
    if (!r) { wAt[y] = 0; cAt[y] = cx; continue; }
    wAt[y] = r[1] - r[0] + 1; cAt[y] = (r[0] + r[1]) / 2;
    if (y < Y(0.3)) cx = lerp(cx, cAt[y], 0.3);
  }
  const ws = new Float32Array(H);
  for (let y = yT; y <= Math.min(yB, Y(0.55)); y++) { let s = 0, n = 0; for (let k = -2; k <= 2; k++) { const yy = y + k; if (yy >= yT && yy <= Y(0.55)) { s += wAt[yy]; n++; } } ws[y] = s / n; }
  let neckY = -1, bestScore = 0;
  for (let y = Y(0.06); y <= Y(0.4); y++) {
    let above = 0, below = 0;
    for (let k = yT; k < y; k++) above = Math.max(above, ws[k]);
    for (let k = y + 1; k <= Math.min(yB, y + Math.round(0.15 * Hb)); k++) below = Math.max(below, ws[k]);
    const wn = Math.max(1, ws[y]);
    if (above < wn * 1.15 || below < wn * 1.45) continue;
    const sc = Math.min(above / wn, below / wn * 0.8) - (y - yT) / Hb * 0.6; // prefere o primeiro estreitamento
    if (sc > bestScore) { bestScore = sc; neckY = y; }
  }
  if (neckY < 0) { neckY = Y(0.135); conf.head = 0.3; }
  const headH = neckY - yT;
  const headFrac = headH / Hb;
  const headCx = (() => { let s = 0, n = 0; for (let y = yT; y < neckY; y++) if (wAt[y]) { s += cAt[y]; n++; } return n ? s / n : ax; })();
  // o eixo do tronco começa no pescoço
  ax = lerp(ax, cAt[neckY] || ax, 0.35);

  // ---- ombros
  const unit = Hb; // tudo proporcional à altura
  const armT = clamp(0.055 * unit * Math.pow(0.135 / clamp(headFrac, 0.09, 0.4), 0.25), 0.03 * unit, 0.08 * unit);
  const shY = Math.round(neckY + clamp(0.3 * headH, 0.02 * unit, 0.06 * unit));
  let shHalf;
  {
    const r = runNear(runs, Math.min(yB, shY + Math.round(0.015 * unit)), ax);
    const half = r ? Math.max(ax - r[0], r[1] - ax) : 0.12 * unit;
    shHalf = half > 0.3 * unit ? null : half - armT * 0.45; // muito largo: braços abertos (T)
    if (shHalf == null) {
      const r2 = runNear(runs, Math.min(yB, shY + Math.round(0.08 * unit)), ax);
      shHalf = r2 && (r2[1] - r2[0]) < 0.5 * unit ? (r2[1] - r2[0]) / 2 - armT * 0.15 : 0.1 * unit;
    }
    shHalf = clamp(shHalf, 0.045 * unit, 0.15 * unit);
  }

  // ---- pernas: rastreio de baixo para cima
  const feetY = yB - Math.max(1, Math.round(0.012 * unit));
  let legs = null, legsTogether = false;
  {
    const cand = (runs[feetY] || []).filter(s => Math.abs((s[0] + s[1]) / 2 - ax) < 0.3 * unit).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, 2);
    if (cand.length === 2) legs = cand.sort((a, b) => a[0] - b[0]).map(s => ({ iv: s.slice(), track: new Map() }));
    else if (cand.length === 1) { legsTogether = true; const s = cand[0]; const mid = (s[0] + s[1]) / 2; legs = [{ iv: [s[0], Math.floor(mid)], track: new Map() }, { iv: [Math.ceil(mid), s[1]], track: new Map() }]; }
  }
  let crotchY = -1;
  if (legs && !legsTogether) {
    for (let y = feetY; y >= Y(0.25); y--) {
      const rs = runs[y];
      const hit = legs.map(L => rs.filter(s => s[1] >= L.iv[0] - 2 && s[0] <= L.iv[1] + 2));
      if (!hit[0].length || !hit[1].length) { crotchY = y + 1; break; }
      const a = hit[0].reduce((p, s) => (s[1] - s[0] > p[1] - p[0] ? s : p)), b = hit[1].reduce((p, s) => (s[1] - s[0] > p[1] - p[0] ? s : p));
      if (a === b) { crotchY = y + 1; break; }
      const wa = legs[0].iv[1] - legs[0].iv[0], wb = legs[1].iv[1] - legs[1].iv[0];
      if (a[1] - a[0] > Math.max(6, wa * 2.4) || b[1] - b[0] > Math.max(6, wb * 2.4)) { crotchY = y + 1; break; }
      legs[0].iv = a.slice(); legs[1].iv = b.slice();
      legs[0].track.set(y, a.slice()); legs[1].track.set(y, b.slice());
    }
    if (crotchY < 0) crotchY = Y(0.25);
  }
  const expCrotch = clamp(0.47 - 1.1 * (headFrac - 0.135), 0.22, 0.52);
  let skirt = false;
  let hipY;
  if (!legs || legsTogether) { hipY = Math.round(yB - (expCrotch + 0.035) * unit); conf.legs = 0.4; }
  else {
    const hc = (yB - crotchY) / unit;
    if (hc < expCrotch * 0.6) { skirt = true; hipY = Math.round(yB - (expCrotch + 0.035) * unit); conf.legs = 0.6; }
    else {
      hipY = Math.round(crotchY - clamp(0.035 * unit, 2, 0.06 * unit));
      // coxas encostadas: o vão entre as pernas começa baixo — o quadril não fica abaixo do esperado pelas proporções
      const anat = Math.round(yB - (expCrotch + 0.035) * unit);
      if (hipY > anat + 0.03 * unit) { hipY = Math.round(anat + 0.03 * unit); conf.legs = Math.min(conf.legs, 0.7); }
    }
  }
  hipY = clamp(hipY, shY + Math.round(0.15 * unit), yB - Math.round(0.2 * unit));
  const legCenter = (L, y) => {
    if (!L) return null;
    const t = L.track.get(y);
    if (t) return (t[0] + t[1]) / 2;
    return null;
  };
  const legPts = [];
  for (let i = 0; i < 2; i++) {
    const L = legs?.[i];
    const side = i === 0 ? -1 : 1; // 0 = esquerda da imagem = direita do personagem
    // tornozelo: linha mais estreita perto do pé
    let ankY = yB - Math.round(0.045 * unit), ankX = null;
    if (L && L.track.size) {
      let bw = 1e9;
      for (let y = yB - Math.round(0.1 * unit); y <= yB - Math.round(0.028 * unit); y++) {
        const t = L.track.get(y);
        if (!t) continue;
        const wv = t[1] - t[0] + (yB - y) / unit * 8; // leve preferência por baixo
        if (wv < bw) { bw = wv; ankY = y; ankX = (t[0] + t[1]) / 2; }
      }
    }
    let hipX = legCenter(L, Math.min(yB, (skirt ? -1 : crotchY) + Math.round(0.03 * unit)));
    if (hipX == null || skirt || legsTogether) hipX = ax + side * 0.045 * unit;
    hipX = ax + side * clamp(Math.abs(hipX - ax), 0.025 * unit, 0.09 * unit);
    if (ankX == null) ankX = L ? (L.iv[0] + L.iv[1]) / 2 : ax + side * 0.05 * unit;
    const kneeY = Math.round(hipY + 0.505 * (ankY - hipY));
    let kneeX = legCenter(L, kneeY);
    if (kneeX == null) kneeX = lerp(hipX, ankX, 0.5);
    legPts.push({ hip: [hipX, hipY], knee: [kneeX, kneeY], ankle: [ankX, ankY] });
  }

  // ---- cor da pele (miolo do rosto) → mãos à mostra são manchas dessa cor dos lados do corpo
  const shoulder = s => [ax + s * shHalf, shY + armT * 0.35];
  const colAt = (x, y) => { const sx = Math.min(img.w - 1, Math.floor((x + 0.5) * f)), sy = Math.min(img.h - 1, Math.floor((y + 0.5) * f)); const i = (sy * img.w + sx) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2], img.data[i + 3]]; };
  let skin = null;
  {
    let hw = 0; for (let y = yT; y < neckY; y++) hw = Math.max(hw, wAt[y]);
    const cols = [];
    // rosto: miolo da cabeça (sem as laterais, onde ficam tranças/cabelo) entre o meio da cabeça e o pescoço
    // (chapéu alto/cabelo volumoso ficam em cima)
    const fy0 = Math.max(yT + headH * 0.3, neckY - 0.085 * unit), fy1 = neckY - Math.max(1, 0.012 * unit);
    for (let y = Math.round(fy0); y < fy1; y++) for (let x = Math.round(headCx - hw * 0.16); x <= headCx + hw * 0.16; x++) {
      if (x < 0 || x >= W || !m[y * W + x]) continue;
      const c = colAt(x, y); if (c[3] > 200) cols.push(c);
    }
    // 1º: pele = maior grupo de cor entre os pixels de tom quente (pele humana) no miolo da cabeça, do meio da
    // cabeça até o pescoço — funciona com chapéu alto e tranças; 2º: grupos de cor da janela do rosto (fantasia)
    const warm = c => { const l = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; return c[3] > 200 && c[0] >= c[1] && c[1] >= c[2] * 0.85 && c[0] - c[2] > 18 && l > 0.1 && l < 0.97; };
    const wc = [];
    for (let y = Math.round(yT + headH * 0.25); y <= Math.min(H - 1, neckY + 0.01 * unit); y++) for (let x = Math.max(0, Math.round(headCx - hw * 0.3)); x <= Math.min(W - 1, headCx + hw * 0.3); x++) {
      if (!m[y * W + x]) continue;
      const c = colAt(x, y);
      if (warm(c)) wc.push(c);
    }
    const dom = wc.length >= Math.max(12, (0.02 * unit) ** 2) ? dominantColor(wc) : null;
    skin = dom && dom.frac > 0.3 ? dom.color : skinColor(cols);
  }
  const handBlobs = {};
  // pele: cor parecida E mesma "direção" de cor (crominância) — sombra da pele entra, pano cinza não
  const skinSum = skin ? skin[0] + skin[1] + skin[2] + 1 : 1;
  const skinLum = skin ? 0.299 * skin[0] + 0.587 * skin[1] + 0.114 * skin[2] + 1 : 1;
  const skinLike = c => {
    if (cdist(c[0], c[1], c[2], skin[0], skin[1], skin[2]) > 0.17) return false;
    const sum = c[0] + c[1] + c[2] + 1;
    const dr = c[0] / sum - skin[0] / skinSum, dg = c[1] / sum - skin[1] / skinSum;
    if (Math.hypot(dr, dg) > 0.035) return false;
    const l = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] + 1) / skinLum;
    return l > 0.55 && l < 1.6;
  };
  if (skin) {
    const yMin = Math.max(yT, Math.round(shY - 0.3 * unit)), yMax = Math.min(yB - Math.round(0.1 * unit), Math.round(shY + 0.62 * unit));
    const sk = new Uint8Array(W * H);
    for (let y = yMin; y <= yMax; y++) for (const r of runs[y]) for (let x = r[0]; x <= r[1]; x++) { const c = colAt(x, y); if (c[3] > 160 && skinLike(c)) sk[y * W + x] = 1; }
    const seen = new Uint8Array(W * H);
    const blobs = [];
    for (let s0 = 0; s0 < W * H; s0++) {
      if (!sk[s0] || seen[s0]) continue;
      const st = [s0]; seen[s0] = 1;
      const px = [];
      while (st.length) {
        const p = st.pop(); px.push(p);
        const x = p % W, y = (p / W) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = ny * W + nx; if (sk[n] && !seen[n]) { seen[n] = 1; st.push(n); } }
      }
      let cx0 = 0, cy0 = 0, dsum = 0;
      for (const p of px) { const x = p % W, y = (p / W) | 0; cx0 += x; cy0 += y; const c = colAt(x, y); dsum += cdist(c[0], c[1], c[2], skin[0], skin[1], skin[2]); }
      blobs.push({ px, n: px.length, cx: cx0 / px.length, cy: cy0 / px.length, md: dsum / px.length });
    }
    const minA = Math.max(6, (0.018 * unit) ** 2), maxA = (0.13 * unit) ** 2;
    for (const s of [1, -1]) {
      // junta os pedaços do mesmo lado que estão perto (mão com sombra/dedos vira vários pedaços)
      const side = blobs.filter(b => b.n >= 3 && (b.cx - ax) * s > 0.03 * unit).sort((a, b) => b.n - a.n);
      const groups = [];
      for (const b of side) {
        const g = groups.find(G => Math.hypot(G.cx - b.cx, G.cy - b.cy) < 0.05 * unit);
        if (g) { const n = g.n + b.n; g.cx = (g.cx * g.n + b.cx * b.n) / n; g.cy = (g.cy * g.n + b.cy * b.n) / n; g.md = (g.md * g.n + b.md * b.n) / n; g.n = n; g.px.push(...b.px); }
        else groups.push({ cx: b.cx, cy: b.cy, md: b.md, n: b.n, px: b.px.slice() });
      }
      // mão pendurada fica perto do quadril; bem abaixo dele é pano/perna; erguida (pose T) fica bem para fora.
      // Preferência: tamanho e cor parecida com a do rosto
      const cand = groups.filter(b => b.n >= minA && b.n <= maxA && (b.cy > shY + 0.12 * unit || (b.cx - ax) * s > shHalf + 0.12 * unit) && b.cy < hipY + 0.2 * unit)
        .sort((a, b) => Math.sqrt(b.n) * (1 - b.md / 0.2) - Math.sqrt(a.n) * (1 - a.md / 0.2));
      if (!cand.length) continue;
      handBlobs[s > 0 ? 'L' : 'R'] = cand[0];
    }
  }

  // ---- braços: região de cada lado fora do tronco e das pernas, ligada ao ombro; mão = ponto mais distante
  const hipHalf = Math.max(Math.abs(legPts[0].hip[0] - ax), Math.abs(legPts[1].hip[0] - ax)) + armT * 0.75;
  const torsoHalf = y => {
    if (y <= shY) return shHalf * 0.55;
    if (y <= hipY) return lerp(shHalf - armT * 0.25, Math.min(shHalf * 0.95, hipHalf), clamp((y - shY) / Math.max(1, hipY - shY), 0, 1));
    return hipHalf;
  };
  const inLegRun = (y, x) => { if (!legs || legsTogether || y < crotchY) return false; for (const L of legs) { const t = L.track.get(y); if (t && x >= t[0] - 1 && x <= t[1] + 1) return true; } return false; };
  const arms = {};
  // borda de fora do braço numa linha perpendicular (cotovelo dentro da manga, braço colado ou dobrado)
  const outerOn = (P0, dx, dy, s) => {
    // dx,dy: direção "para fora" (lado s)
    let lastIn = -1, segStart = -1, best = null;
    for (let k = -Math.round(armT * 1.5); k < 0.3 * unit; k++) {
      const x = Math.round(P0[0] + dx * k), y = Math.round(P0[1] + dy * k);
      const inside = x >= 0 && y >= 0 && x < W && y < H && m[y * W + x];
      if (inside) { if (segStart < 0) segStart = k; lastIn = k; }
      else if (segStart >= 0) { best = [segStart, lastIn]; segStart = -1; }
    }
    if (segStart >= 0) best = [segStart, lastIn];
    if (!best) return P0;
    const len = best[1] - best[0];
    const k = best[1] - Math.min(armT * 0.55, len / 2);
    return [P0[0] + dx * k, P0[1] + dy * k];
  };
  for (const s of [1, -1]) {
    const key = s > 0 ? 'L' : 'R';
    const Sx = shoulder(s);
    const hb = handBlobs[key];
    if (hb) {
      // mão à mostra: ponta = pixel da mancha mais longe do ombro; punho um palmo para dentro
      let T = null, td = -1;
      for (const p of hb.px) { const x = p % W + 0.5, y = ((p / W) | 0) + 0.5; const d = Math.hypot(x - Sx[0], y - Sx[1]); if (d > td) { td = d; T = [x, y]; } }
      const prop = clamp(Math.pow(0.135 / clamp(headFrac, 0.09, 0.4), 0.5), 0.6, 1.1);
      const handLen = clamp(0.095 * unit * prop, armT * 0.6, td * 0.3);
      const ux = (Sx[0] - T[0]) / td, uy = (Sx[1] - T[1]) / td;
      const Wr = [T[0] + ux * handLen, T[1] + uy * handLen];
      const mid = [lerp(Sx[0], Wr[0], 0.5), lerp(Sx[1], Wr[1], 0.5)];
      // perpendicular à corda, apontando para fora
      let px = -uy, py = ux; if (px * s < 0) { px = -px; py = -py; }
      const E = outerOn(mid, px, py, s);
      arms[key] = { S: Sx, E, W: Wr, T, len: td };
      continue;
    }
    const N = W * H;
    const reg = new Uint8Array(N);
    const y0 = Math.max(yT, Math.round(shY - 0.45 * unit)), y1 = Math.min(yB - Math.round(0.08 * unit), Math.round(shY + 0.52 * unit));
    for (let y = y0; y <= y1; y++) for (const r of runs[y]) for (let x = r[0]; x <= r[1]; x++) {
      const dx = (x - ax) * s;
      if (dx <= torsoHalf(y)) continue;
      if (y < neckY && dx < (shHalf + armT)) continue; // não confunde com a cabeça/cabelo
      if (inLegRun(y, x)) continue;
      reg[y * W + x] = 1;
    }
    // semente: pixels da região perto do ombro
    const dist = new Float32Array(N).fill(-1);
    const par = new Int32Array(N).fill(-1);
    const q = [];
    const rad = Math.max(3, armT * 1.4);
    for (let y = Math.max(0, Math.round(Sx[1] - rad)); y <= Math.min(H - 1, Math.round(Sx[1] + rad)); y++)
      for (let x = Math.max(0, Math.round(Sx[0] - rad)); x <= Math.min(W - 1, Math.round(Sx[0] + rad * 1.5)); x++) {
        if (!reg[y * W + x]) continue;
        if (Math.hypot(x - Sx[0], y - Sx[1]) > rad * 1.6) continue;
        dist[y * W + x] = 0; q.push(y * W + x);
      }
    // BFS 8-vizinhos (geodésico aproximado)
    let far = -1, farD = 0, area = 0;
    for (let qi = 0; qi < q.length; qi++) {
      const p = q[qi]; area++;
      const x = p % W, y = (p / W) | 0;
      if (dist[p] > farD) { farD = dist[p]; far = p; }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        if (!reg[n] || dist[n] >= 0) continue;
        dist[n] = dist[p] + (dx && dy ? 1.414 : 1); par[n] = p; q.push(n);
      }
    }
    const minLen = 0.16 * unit;
    if (far < 0 || farD < minLen || area < armT * armT * 2) { arms[key] = null; conf['arm' + key] = 0.2; continue; }
    // caminho da mão até o ombro, recentrado pelo corte transversal
    const path = [];
    for (let p = far; p >= 0; p = par[p]) path.push([p % W, (p / W) | 0]);
    path.reverse(); // ombro → mão
    const cen = [];
    const step = Math.max(2, Math.round(armT * 0.35));
    for (let i = 0; i < path.length; i += step) {
      const a = path[Math.max(0, i - step * 2)], b = path[Math.min(path.length - 1, i + step * 2)];
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      const nx = -dy, ny = dx;
      const P = path[i];
      const ext = sgn => { let k = 0; for (; k < armT * 2.2; k++) { const x = Math.round(P[0] + nx * k * sgn), y = Math.round(P[1] + ny * k * sgn); if (x < 0 || y < 0 || x >= W || y >= H || !m[y * W + x]) break; } return k; };
      let e1 = ext(1), e2 = ext(-1);
      // colado ao tronco: usa só a borda de fora
      const lim = armT * 1.1;
      if (e1 + e2 > lim * 1.6) { const outward = (nx * s > 0) ? 1 : -1; if (outward > 0) e2 = Math.min(e2, Math.max(0, lim - e1)); else e1 = Math.min(e1, Math.max(0, lim - e2)); }
      cen.push([P[0] + nx * (e1 - e2) / 2, P[1] + ny * (e1 - e2) / 2]);
    }
    cen.push(path[path.length - 1].slice());
    // suaviza
    const sm = cen.map((p, i) => { if (i === 0 || i === cen.length - 1) return p; const a = cen[i - 1], b = cen[i + 1]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
    const chain = [Sx, ...sm];
    // comprimento e pontos por fração
    const acc = [0];
    for (let i = 1; i < chain.length; i++) acc.push(acc[i - 1] + Math.hypot(chain[i][0] - chain[i - 1][0], chain[i][1] - chain[i - 1][1]));
    const Ltot = acc[acc.length - 1];
    const at = u => { const t = u * Ltot; let i = 1; while (i < acc.length - 1 && acc[i] < t) i++; const k = (t - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1]); return [lerp(chain[i - 1][0], chain[i][0], k), lerp(chain[i - 1][1], chain[i][1], k)]; };
    const T = chain[chain.length - 1];
    // cotovelo: maior desvio da corda (braço dobrado) ou 41% do comprimento
    let E = at(0.41), dev = 0;
    {
      const ax0 = Sx[0], ay0 = Sx[1], bx = T[0] - ax0, by = T[1] - ay0, bl = Math.hypot(bx, by) || 1;
      for (let i = 1; i < chain.length - 1; i++) {
        const u = acc[i] / Ltot;
        if (u < 0.25 || u > 0.65) continue;
        const d = Math.abs((chain[i][0] - ax0) * by - (chain[i][1] - ay0) * bx) / bl;
        if (d > dev) { dev = d; if (d > 0.07 * Ltot) E = chain[i].slice(); }
      }
    }
    const Wr = at(0.77);
    arms[key] = { S: Sx, E, W: Wr, T, len: Ltot };
    // sem mão à mostra (cor de pele) a ponta veio só da silhueta: pede conferência
    conf['arm' + key] = Ltot > 0.62 * unit ? 0.4 : 0.6;
  }
  // braço não achado: espelha o outro ou usa proporções (pendurado ao lado do corpo)
  const hang = s => {
    const Sx = shoulder(s);
    const u = unit * clamp(Math.pow(0.135 / clamp(headFrac, 0.09, 0.4), 0.5), 0.6, 1.1);
    return { S: Sx, E: [Sx[0] + s * 0.025 * u, Sx[1] + 0.18 * u], W: [Sx[0] + s * 0.035 * u, Sx[1] + 0.33 * u], T: [Sx[0] + s * 0.04 * u, Sx[1] + 0.42 * u] };
  };
  const mirror = (A, s) => { const S2 = shoulder(s); const d = p => [S2[0] - (p[0] - A.S[0]), S2[1] + (p[1] - A.S[1])]; return { S: S2, E: d(A.E), W: d(A.W), T: d(A.T) }; };
  if (!arms.L && !arms.R) { arms.L = hang(1); arms.R = hang(-1); }
  else if (!arms.L) arms.L = mirror(arms.R, 1);
  else if (!arms.R) arms.R = mirror(arms.L, -1);

  // ---- pontos na escala da imagem
  const P = p => [(p[0] + 0.5) * f, (p[1] + 0.5) * f];
  const hipR = legPts[0].hip, hipL = legPts[1].hip; // perna da esquerda da imagem = direita do personagem
  const joints = {
    headTop: P([headCx, yT]),
    neck: P([cAt[neckY] || ax, neckY]),
    shoulderL: P(arms.L.S), shoulderR: P(arms.R.S),
    elbowL: P(arms.L.E), elbowR: P(arms.R.E),
    wristL: P(arms.L.W), wristR: P(arms.R.W),
    handL: P(arms.L.T), handR: P(arms.R.T),
    pelvis: P([(hipL[0] + hipR[0]) / 2, hipY]),
    hipL: P(hipL), hipR: P(hipR),
    kneeL: P(legPts[1].knee), kneeR: P(legPts[0].knee),
    ankleL: P(legPts[1].ankle), ankleR: P(legPts[0].ankle),
  };
  return { joints, info: { skin: skin ? skin.map(v => Math.round(v)) : null, hands: Object.keys(handBlobs), headFrac, skirt, hem: skirt ? crotchY * f : null, legsTogether, confidence: conf, bodyH: Hb * f, top: yT * f, bottom: (yB + 1) * f, axis: (ax + 0.5) * f } };
}

/** Nomes das juntas editáveis (rótulos pt-BR) — L = esquerda DO PERSONAGEM (direita na imagem). */
export const JOINTS = [
  ['headTop', 'Topo da cabeça'], ['neck', 'Pescoço'],
  ['shoulderL', 'Ombro esq.'], ['shoulderR', 'Ombro dir.'], ['elbowL', 'Cotovelo esq.'], ['elbowR', 'Cotovelo dir.'],
  ['wristL', 'Punho esq.'], ['wristR', 'Punho dir.'], ['handL', 'Ponta da mão esq.'], ['handR', 'Ponta da mão dir.'],
  ['pelvis', 'Quadril (centro)'], ['hipL', 'Quadril esq.'], ['hipR', 'Quadril dir.'],
  ['kneeL', 'Joelho esq.'], ['kneeR', 'Joelho dir.'], ['ankleL', 'Tornozelo esq.'], ['ankleR', 'Tornozelo dir.'],
];
export const BONES = [
  ['headTop', 'neck'], ['neck', 'pelvis'], ['neck', 'shoulderL'], ['neck', 'shoulderR'],
  ['shoulderL', 'elbowL'], ['elbowL', 'wristL'], ['wristL', 'handL'], ['shoulderR', 'elbowR'], ['elbowR', 'wristR'], ['wristR', 'handR'],
  ['pelvis', 'hipL'], ['pelvis', 'hipR'], ['hipL', 'kneeL'], ['kneeL', 'ankleL'], ['hipR', 'kneeR'], ['kneeR', 'ankleR'],
];
