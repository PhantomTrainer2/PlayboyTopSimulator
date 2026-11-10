// V7: recorte "inteligente" do fundo para o personagem a partir de imagem (estilo GrabCut): modelos de cor do
// personagem e do fundo (misturas de 5 gaussianas) + corte mínimo num grafo de pixels (Boykov–Kolmogorov), 4
// rodadas numa cópia reduzida (~320 px) e a borda afinada na resolução cheia. Usado quando o preenchimento a partir
// das bordas falha: fundo de foto/degradê com manchas (comia o personagem inteiro), fundo cheio de desenho (sobrava
// quase tudo) e imagem com "moldura" transparente (oval/vinheta) que ainda tem o fundo da foto dentro.
// Sem dependências: roda no worker (engine.js → cutoutAndDetect) e na thread principal.

const INF = 1e9;

// ---------------------------------------------------------------- corte mínimo (BK) numa grade 4-vizinhos
/**
 * tw[p]: capacidade terminal líquida (>0 = ligado à fonte/personagem, <0 = ao sorvedouro/fundo).
 * nw[p*4+k]: capacidade da aresta p → vizinho k (0 esq, 1 dir, 2 cima, 3 baixo). Ambos são alterados.
 * Devolve Uint8Array: 1 = lado da fonte (personagem).
 */
export function minCutGrid(w, h, tw, nw) {
  const N = w * h;
  const tree = new Uint8Array(N);          // 0 livre, 1 fonte, 2 sorvedouro
  const par = new Int8Array(N).fill(-1);   // direção de p para o pai (0..3), 4 = terminal, -1 = nenhum
  const ts = new Int32Array(N), dist = new Int32Array(N);
  const REV = [1, 0, 3, 2];
  const nb = (p, k) => (k === 0 ? (p % w ? p - 1 : -1) : k === 1 ? ((p + 1) % w ? p + 1 : -1) : k === 2 ? (p >= w ? p - w : -1) : (p + w < N ? p + w : -1));
  // fila de ativos (circular, com marca)
  const Q = new Int32Array(N + 1); let qh = 0, qt = 0; const inQ = new Uint8Array(N);
  const push = p => { if (inQ[p]) return; inQ[p] = 1; Q[qt] = p; qt = (qt + 1) % (N + 1); };
  const pop = () => { if (qh === qt) return -1; const p = Q[qh]; qh = (qh + 1) % (N + 1); inQ[p] = 0; return p; };
  for (let p = 0; p < N; p++) {
    if (tw[p] > 0) { tree[p] = 1; par[p] = 4; dist[p] = 1; push(p); }
    else if (tw[p] < 0) { tree[p] = 2; par[p] = 4; dist[p] = 1; push(p); }
  }
  let TIME = 0;
  const orphans = [];
  const originDist = q => {
    let j = q, d = 0;
    for (;;) {
      if (ts[j] === TIME) { d += dist[j]; break; }
      const pj = par[j];
      if (pj === 4) { ts[j] = TIME; dist[j] = 1; d += 1; break; }
      if (pj < 0) return INF;
      d++; j = nb(j, pj);
    }
    let j2 = q, d2 = d;
    while (ts[j2] !== TIME) { ts[j2] = TIME; dist[j2] = d2; d2--; j2 = nb(j2, par[j2]); }
    return d;
  };
  let cur = -1;
  for (let guard = 0; guard < 50 * N; guard++) {
    // 1) crescer até achar um caminho
    if (cur < 0 || tree[cur] === 0) { cur = pop(); if (cur < 0) break; if (tree[cur] === 0) { cur = -1; continue; } }
    const p = cur;
    let pS = -1, pT = -1, kk = -1;
    for (let k = 0; k < 4; k++) {
      const q = nb(p, k); if (q < 0) continue;
      if (tree[p] === 1) {
        if (nw[p * 4 + k] <= 0) continue;
        if (tree[q] === 0) { tree[q] = 1; par[q] = REV[k]; ts[q] = ts[p]; dist[q] = dist[p] + 1; push(q); }
        else if (tree[q] === 2) { pS = p; pT = q; kk = k; break; }
        else if (ts[q] <= ts[p] && dist[q] > dist[p]) { par[q] = REV[k]; ts[q] = ts[p]; dist[q] = dist[p] + 1; }
      } else {
        if (nw[q * 4 + REV[k]] <= 0) continue;
        if (tree[q] === 0) { tree[q] = 2; par[q] = REV[k]; ts[q] = ts[p]; dist[q] = dist[p] + 1; push(q); }
        else if (tree[q] === 1) { pS = q; pT = p; kk = REV[k]; break; }
        else if (ts[q] <= ts[p] && dist[q] > dist[p]) { par[q] = REV[k]; ts[q] = ts[p]; dist[q] = dist[p] + 1; }
      }
    }
    if (pS < 0) { cur = -1; continue; }
    // 2) aumentar o fluxo pelo gargalo
    TIME++;
    let f = nw[pS * 4 + kk];
    for (let x = pS; ; ) { const d = par[x]; if (d === 4) { f = Math.min(f, tw[x]); break; } const pa = nb(x, d); f = Math.min(f, nw[pa * 4 + REV[d]]); x = pa; }
    for (let x = pT; ; ) { const d = par[x]; if (d === 4) { f = Math.min(f, -tw[x]); break; } f = Math.min(f, nw[x * 4 + d]); x = nb(x, d); }
    nw[pS * 4 + kk] -= f; nw[pT * 4 + REV[kk]] += f;
    for (let x = pS; ; ) {
      const d = par[x];
      if (d === 4) { tw[x] -= f; if (tw[x] <= 1e-9) { tw[x] = 0; par[x] = -1; orphans.push(x); } break; }
      const pa = nb(x, d);
      nw[pa * 4 + REV[d]] -= f; nw[x * 4 + d] += f;
      if (nw[pa * 4 + REV[d]] <= 1e-9) { par[x] = -1; orphans.push(x); }
      x = pa;
    }
    for (let x = pT; ; ) {
      const d = par[x];
      if (d === 4) { tw[x] += f; if (tw[x] >= -1e-9) { tw[x] = 0; par[x] = -1; orphans.push(x); } break; }
      const pa = nb(x, d);
      nw[x * 4 + d] -= f; nw[pa * 4 + REV[d]] += f;
      if (nw[x * 4 + d] <= 1e-9) { par[x] = -1; orphans.push(x); }
      x = pa;
    }
    // 3) adotar os órfãos
    while (orphans.length) {
      const x = orphans.pop();
      const t = tree[x];
      let best = -1, bd = INF;
      for (let k = 0; k < 4; k++) {
        const q = nb(x, k); if (q < 0 || tree[q] !== t) continue;
        if (t === 1 ? nw[q * 4 + REV[k]] <= 0 : nw[x * 4 + k] <= 0) continue;
        const d = originDist(q);
        if (d < bd) { bd = d; best = k; }
      }
      if (best >= 0) { par[x] = best; ts[x] = TIME; dist[x] = bd + 1; continue; }
      for (let k = 0; k < 4; k++) {
        const q = nb(x, k); if (q < 0 || tree[q] !== t) continue;
        if (t === 1 ? nw[q * 4 + REV[k]] > 0 : nw[x * 4 + k] > 0) push(q);
        const pq = par[q];
        if (pq >= 0 && pq < 4 && nb(q, pq) === x) { par[q] = -1; orphans.push(q); }
      }
      tree[x] = 0;
    }
  }
  const out = new Uint8Array(N);
  for (let p = 0; p < N; p++) out[p] = tree[p] === 1 ? 1 : 0;
  return out;
}

// ---------------------------------------------------------------- mistura de gaussianas (RGB)
function fitGMM(R, G, B, idx, K = 5) {
  const n = idx.length;
  if (n < K * 4) return null;
  // k-médias (sementes: as mais distantes) só numa amostra
  const step = Math.max(1, Math.floor(n / 6000));
  const S = []; for (let i = 0; i < n; i += step) S.push(idx[i]);
  const C = [[R[S[0]], G[S[0]], B[S[0]]]];
  const dm = new Float32Array(S.length).fill(1e12);
  while (C.length < K) {
    const c = C[C.length - 1]; let far = 0, fd = -1;
    for (let i = 0; i < S.length; i++) { const p = S[i]; const d = (R[p] - c[0]) ** 2 + (G[p] - c[1]) ** 2 + (B[p] - c[2]) ** 2; if (d < dm[i]) dm[i] = d; if (dm[i] > fd) { fd = dm[i]; far = i; } }
    C.push([R[S[far]], G[S[far]], B[S[far]]]);
  }
  const lab = new Uint8Array(n);
  for (let it = 0; it < 6; it++) {
    const acc = C.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const p = idx[i]; let bi = 0, bd = 1e12;
      for (let k = 0; k < K; k++) { const d = (R[p] - C[k][0]) ** 2 + (G[p] - C[k][1]) ** 2 + (B[p] - C[k][2]) ** 2; if (d < bd) { bd = d; bi = k; } }
      lab[i] = bi; const a = acc[bi]; a[0] += R[p]; a[1] += G[p]; a[2] += B[p]; a[3]++;
    }
    for (let k = 0; k < K; k++) if (acc[k][3]) C[k] = [acc[k][0] / acc[k][3], acc[k][1] / acc[k][3], acc[k][2] / acc[k][3]];
  }
  return paramsOf(R, G, B, idx, lab, K);
}
function paramsOf(R, G, B, idx, lab, K) {
  const n = idx.length;
  const s = Array.from({ length: K }, () => new Float64Array(10)); // n, Σx(3), Σxx(6)
  for (let i = 0; i < n; i++) {
    const p = idx[i], a = s[lab[i]], r = R[p], g = G[p], b = B[p];
    a[0]++; a[1] += r; a[2] += g; a[3] += b; a[4] += r * r; a[5] += r * g; a[6] += r * b; a[7] += g * g; a[8] += g * b; a[9] += b * b;
  }
  const comps = [];
  for (let k = 0; k < K; k++) {
    const a = s[k]; if (a[0] < 3) continue;
    const m = [a[1] / a[0], a[2] / a[0], a[3] / a[0]];
    const reg = 12; // regularização (cor lisa não vira "pico" infinito)
    const c = [a[4] / a[0] - m[0] * m[0] + reg, a[5] / a[0] - m[0] * m[1], a[6] / a[0] - m[0] * m[2], a[7] / a[0] - m[1] * m[1] + reg, a[8] / a[0] - m[1] * m[2], a[9] / a[0] - m[2] * m[2] + reg];
    // inversa 3×3 simétrica
    const [xx, xy, xz, yy, yz, zz] = c;
    const det = xx * (yy * zz - yz * yz) - xy * (xy * zz - yz * xz) + xz * (xy * yz - yy * xz);
    if (!(det > 1e-6)) continue;
    const inv = [(yy * zz - yz * yz) / det, (xz * yz - xy * zz) / det, (xy * yz - xz * yy) / det, (xx * zz - xz * xz) / det, (xy * xz - xx * yz) / det, (xx * yy - xy * xy) / det];
    comps.push({ w: a[0] / n, m, inv, lc: Math.log(a[0] / n) - 0.5 * Math.log(det) - 2.7568 });
  }
  return comps.length ? comps : null;
}
/** −log da verossimilhança e a componente mais provável. */
function nll(g, r, gg, b) {
  let best = -1e30, sum = 0, bk = 0;
  const v = [];
  for (let k = 0; k < g.length; k++) {
    const c = g[k], dx = r - c.m[0], dy = gg - c.m[1], dz = b - c.m[2], I = c.inv;
    const q = dx * (I[0] * dx + I[1] * dy + I[2] * dz) + dy * (I[1] * dx + I[3] * dy + I[4] * dz) + dz * (I[2] * dx + I[4] * dy + I[5] * dz);
    const l = c.lc - 0.5 * q; v.push(l);
    if (l > best) { best = l; bk = k; }
  }
  for (const l of v) sum += Math.exp(l - best);
  return { d: -(best + Math.log(sum)), k: bk };
}
function refit(R, G, B, idx, g) {
  const lab = new Uint8Array(idx.length);
  for (let i = 0; i < idx.length; i++) { const p = idx[i]; lab[i] = nll(g, R[p], G[p], B[p]).k; }
  return paramsOf(R, G, B, idx, lab, g.length) || g;
}

// ---------------------------------------------------------------- recorte
/**
 * img {w,h,data RGBA}; opts: { bgSeed(x,y,i) → true se o pixel da borda/moldura é fundo certo, maxSide, iters }
 * Devolve uma NOVA imagem com o fundo transparente (+ .gc = { fg: fração, ms }).
 */
export function grabCut(img, opts = {}) {
  const t0 = Date.now();
  const { w: W, h: H, data } = img;
  const sc = Math.min(1, (opts.maxSide || 320) / Math.max(W, H));
  const w = Math.max(16, Math.round(W * sc)), h = Math.max(16, Math.round(H * sc));
  const N = w * h;
  // reduz (média da área)
  const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N), A = new Float32Array(N);
  {
    const cnt = new Float32Array(N);
    for (let y = 0; y < H; y++) {
      const sy = Math.min(h - 1, Math.floor(y * sc));
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, p = sy * w + Math.min(w - 1, Math.floor(x * sc));
        R[p] += data[i]; G[p] += data[i + 1]; B[p] += data[i + 2]; A[p] += data[i + 3]; cnt[p]++;
      }
    }
    for (let p = 0; p < N; p++) { const c = cnt[p] || 1; R[p] /= c; G[p] /= c; B[p] /= c; A[p] /= c; }
  }
  // fundo certo: transparente, ou faixa da borda (e da moldura transparente) com cor de fundo
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.02));
  const hard = new Uint8Array(N); // 1 = fundo certo
  const transp = p => A[p] < 40;
  {
    // distância (em passos) até a borda/transparente, só até "band"
    const d = new Int16Array(N).fill(32767);
    const q = new Int32Array(N); let qh = 0, qt = 0;
    for (let p = 0; p < N; p++) {
      const x = p % w, y = (p / w) | 0;
      if (transp(p)) { hard[p] = 1; continue; }
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || transp(p - 1) || transp(p + 1) || (p >= w && transp(p - w)) || (p + w < N && transp(p + w))) { d[p] = 0; q[qt++] = p; }
    }
    while (qh < qt) {
      const p = q[qh++]; if (d[p] >= band) continue;
      const x = p % w;
      for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) { if (n < 0 || n >= N || transp(n) || d[n] <= d[p] + 1) continue; d[n] = d[p] + 1; q[qt++] = n; }
    }
    for (let p = 0; p < N; p++) if (!hard[p] && d[p] < band && (!opts.bgSeed || opts.bgSeed(R[p], G[p], B[p]))) hard[p] = 2;
  }
  // rótulo inicial: tudo que não é fundo certo começa como personagem, menos o que parece muito com a faixa (fundo
  // provável) — e o meio da imagem sempre como personagem
  let lab = new Uint8Array(N);
  const bgIdx = [], fgIdx = [];
  for (let p = 0; p < N; p++) (hard[p] ? bgIdx : fgIdx).push(p);
  let gB = fitGMM(R, G, B, bgIdx), gF = fitGMM(R, G, B, fgIdx);
  if (!gB || !gF) return null;
  for (let p = 0; p < N; p++) lab[p] = hard[p] ? 0 : 1;
  // β e pesos entre vizinhos (bordas fortes = corte barato)
  let s2 = 0, ns = 0;
  for (let p = 0; p < N; p++) { const x = p % w; if (x < w - 1) { s2 += (R[p] - R[p + 1]) ** 2 + (G[p] - G[p + 1]) ** 2 + (B[p] - B[p + 1]) ** 2; ns++; } if (p + w < N) { s2 += (R[p] - R[p + w]) ** 2 + (G[p] - G[p + w]) ** 2 + (B[p] - B[p + w]) ** 2; ns++; } }
  const beta = 1 / (2 * Math.max(1, s2 / ns)), gamma = 50;
  const NW = new Float32Array(N * 4);
  for (let p = 0; p < N; p++) {
    const x = p % w;
    if (x < w - 1) { const v = gamma * Math.exp(-beta * ((R[p] - R[p + 1]) ** 2 + (G[p] - G[p + 1]) ** 2 + (B[p] - B[p + 1]) ** 2)); NW[p * 4 + 1] = v; NW[(p + 1) * 4 + 0] = v; }
    if (p + w < N) { const v = gamma * Math.exp(-beta * ((R[p] - R[p + w]) ** 2 + (G[p] - G[p + w]) ** 2 + (B[p] - B[p + w]) ** 2)); NW[p * 4 + 3] = v; NW[(p + w) * 4 + 2] = v; }
  }
  const iters = opts.iters || 4;
  const tw = new Float32Array(N);
  for (let it = 0; it < iters; it++) {
    for (let p = 0; p < N; p++) {
      if (hard[p]) { tw[p] = -INF; continue; }
      const dF = nll(gF, R[p], G[p], B[p]).d, dB = nll(gB, R[p], G[p], B[p]).d;
      tw[p] = dB - dF; // fonte = D_fundo, sorvedouro = D_personagem
    }
    lab = minCutGrid(w, h, tw, NW.slice());
    const f = [], b = [];
    for (let p = 0; p < N; p++) (lab[p] ? f : b).push(p);
    if (f.length < 20) break;
    gF = refit(R, G, B, f, gF); gB = refit(R, G, B, b, gB);
  }
  // fica com o maior pedaço (e os grandes perto dele); fecha buracos pequenos
  keepMain(lab, w, h);
  // volta para a resolução cheia: perto da troca de rótulo decide pela cor (mesmos modelos), longe copia
  const out = { w: W, h: H, data: new Uint8ClampedArray(data) };
  const od = out.data;
  const big = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = Math.min(h - 1, Math.floor(y * sc));
    for (let x = 0; x < W; x++) {
      const sx = Math.min(w - 1, Math.floor(x * sc)), p = sy * w + sx;
      let v = lab[p];
      const mixed = (sx > 0 && lab[p - 1] !== v) || (sx < w - 1 && lab[p + 1] !== v) || (sy > 0 && lab[p - w] !== v) || (sy < h - 1 && lab[p + w] !== v);
      const i = (y * W + x) * 4;
      if (mixed && od[i + 3] > 40) v = nll(gF, od[i], od[i + 1], od[i + 2]).d < nll(gB, od[i], od[i + 1], od[i + 2]).d ? 1 : 0;
      big[y * W + x] = v;
    }
  }
  // borda: 1 px de transição suave
  let nf = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, i = p * 4;
    if (!big[p]) { od[i + 3] = 0; continue; }
    nf++;
    const e = (x > 0 && !big[p - 1]) || (x < W - 1 && !big[p + 1]) || (y > 0 && !big[p - W]) || (y < H - 1 && !big[p + W]);
    if (e) od[i + 3] = Math.round(od[i + 3] * 0.6);
  }
  out.gc = { fg: nf / (W * H), ms: Date.now() - t0, small: [w, h] };
  return out;
}

/** Mantém o maior componente (e os ≥ 12% dele) e fecha buracos fechados pequenos (< 1,5% do personagem). */
function keepMain(lab, w, h) {
  const N = w * h, comp = new Int32Array(N).fill(-1), q = new Int32Array(N), sizes = [];
  for (let s = 0; s < N; s++) {
    if (!lab[s] || comp[s] >= 0) continue;
    const id = sizes.length; let qh = 0, qt = 0; q[qt++] = s; comp[s] = id;
    while (qh < qt) { const p = q[qh++], x = p % w; for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) { if (n < 0 || n >= N || !lab[n] || comp[n] >= 0) continue; comp[n] = id; q[qt++] = n; } }
    sizes.push(qt);
  }
  if (!sizes.length) return;
  const big = Math.max(...sizes);
  for (let p = 0; p < N; p++) if (lab[p] && sizes[comp[p]] < big * 0.12) lab[p] = 0;
  // buracos: fundo que não encosta na borda
  const seen = new Uint8Array(N);
  for (let s = 0; s < N; s++) {
    if (lab[s] || seen[s]) continue;
    let qh = 0, qt = 0, border = false; q[qt++] = s; seen[s] = 1;
    while (qh < qt) { const p = q[qh++], x = p % w, y = (p / w) | 0; if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true; for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) { if (n < 0 || n >= N || lab[n] || seen[n]) continue; seen[n] = 1; q[qt++] = n; } }
    if (!border && qt < big * 0.015) for (let k = 0; k < qt; k++) lab[q[k]] = 1;
  }
}
