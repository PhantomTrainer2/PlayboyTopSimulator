// Web Worker: lê a planta (PNG/JPG) e devolve paredes, portas, cômodos, água e grama (em pixels).
// Mensagem: { id, w, h, data (Uint8ClampedArray RGBA), ppm (px por metro), opts: { threshold?, doors, colors } }
// Resposta: { id, ok, result: { w, h, ppm, threshold, walls:[{a,b,t}], doors:[{a,b}], rooms:[{rects, area, color, cx, cy}],
//            water:[rects], grass:[rects], wallMask (Uint8Array, para a prévia), suggestPpm } } | { id, ok:false, error }
// Etapas: luminância → limiar (Otsu) → máscara de paredes (escuro e pouco saturado) → abertura morfológica
// (some com linhas finas: cotas, arcos de porta, contornos de móveis) → remove manchas pequenas (texto) →
// esqueleto (Zhang-Suen) → polilinhas → Ramer-Douglas-Peucker → segmentos (ortogonais "grudam" no eixo) →
// vãos colineares = portas → regiões fechadas = cômodos (decompostos em retângulos) → cores fora = água/grama.

self.onmessage = ev => {
  const { id, w, h, data, ppm, opts = {} } = ev.data;
  try { self.postMessage({ id, ok: true, result: analyze(w, h, data, ppm, opts) }); }
  catch (err) { self.postMessage({ id, ok: false, error: String(err && err.stack || err) }); }
};

function analyze(w, h, data, ppm, opts) {
  const N = w * h;
  const lum = new Uint8Array(N), sat = new Float32Array(N);
  const hist = new Uint32Array(256);
  for (let i = 0; i < N; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], a = data[i * 4 + 3];
    const R = a < 20 ? 255 : r, G = a < 20 ? 255 : g, Bv = a < 20 ? 255 : b;
    const L = (R * 0.299 + G * 0.587 + Bv * 0.114) | 0;
    lum[i] = L; hist[L]++;
    const mx = Math.max(R, G, Bv), mn = Math.min(R, G, Bv);
    sat[i] = mx ? (mx - mn) / mx : 0;
  }
  // limiar de Otsu (bimodal: linhas escuras × papel claro)
  let thr = opts.threshold;
  if (!thr) {
    let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0, wB = 0, best = 0; thr = 100;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = N - wB; if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sum - sumB) / wF;
      const v = wB * wF * (mB - mF) * (mB - mF);
      if (v > best) { best = v; thr = t; }
    }
    thr = Math.max(40, Math.min(165, thr));
  }
  let mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) mask[i] = lum[i] < thr && sat[i] < 0.45 ? 1 : 0;
  // abertura morfológica (raio ~4 cm): remove traços finos
  const rOpen = Math.max(1, Math.round(0.04 * ppm));
  mask = dilate(erode(mask, w, h, rOpen), w, h, rOpen);
  // manchas pequenas (texto, ícones): componentes com área e extensão pequenas
  const minLen = 0.6 * ppm, minArea = Math.max(10, (0.25 * ppm) ** 2);
  {
    const lab = new Int32Array(N).fill(-1);
    const stack = new Int32Array(N);
    for (let s = 0; s < N; s++) {
      if (!mask[s] || lab[s] >= 0) continue;
      let sp = 0, n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      stack[sp++] = s; lab[s] = s;
      const comp = [];
      while (sp) {
        const p = stack[--sp]; comp.push(p); n++;
        const x = p % w, y = (p / w) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && mask[p - 1] && lab[p - 1] < 0) { lab[p - 1] = s; stack[sp++] = p - 1; }
        if (x < w - 1 && mask[p + 1] && lab[p + 1] < 0) { lab[p + 1] = s; stack[sp++] = p + 1; }
        if (y > 0 && mask[p - w] && lab[p - w] < 0) { lab[p - w] = s; stack[sp++] = p - w; }
        if (y < h - 1 && mask[p + w] && lab[p + w] < 0) { lab[p + w] = s; stack[sp++] = p + w; }
      }
      if (n < minArea || Math.max(x1 - x0, y1 - y0) < minLen) for (const p of comp) mask[p] = 0;
    }
  }
  // distância até o fundo (espessura) e esqueleto
  const dist = distance(mask, w, h);
  const skel = thin(mask, w, h);
  const thick = [];
  for (let i = 0; i < N; i++) if (skel[i]) thick.push(dist[i]);
  thick.sort((a, b) => a - b);
  const medT = thick.length ? thick[thick.length >> 1] * 2 : 0.2 * ppm;
  // polilinhas do esqueleto
  const polys = trace(skel, w, h);
  const eps = Math.max(1.5, 0.08 * ppm);
  let segs = [];
  for (const pl of polys) {
    const simp = rdp(pl, eps);
    for (let k = 1; k < simp.length; k++) {
      const a = simp[k - 1], b = simp[k];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.18 * ppm) continue;
      // espessura média ao longo do segmento
      let ts = 0, tn = 0;
      for (let s = 0; s <= 6; s++) { const x = Math.round(a[0] + (b[0] - a[0]) * s / 6), y = Math.round(a[1] + (b[1] - a[1]) * s / 6); if (x >= 0 && y >= 0 && x < w && y < h && dist[y * w + x]) { ts += dist[y * w + x]; tn++; } }
      segs.push({ a: [a[0], a[1]], b: [b[0], b[1]], t: tn ? (2 * ts) / tn : medT });
    }
  }
  segs = snapAxis(segs, 7);
  segs = snapEnds(segs, Math.max(2, 0.22 * ppm));
  segs = mergeCollinear(segs, Math.max(1.5, 0.08 * ppm));
  // portas: vãos entre pontas soltas colineares (0,6 a 1,9 m) ou ponta que para antes de outra parede
  const doors = [];
  if (opts.doors !== false) {
    const ends = [];
    const key = p => `${Math.round(p[0])},${Math.round(p[1])}`;
    const deg = new Map();
    for (const s of segs) for (const p of [s.a, s.b]) deg.set(key(p), (deg.get(key(p)) || 0) + 1);
    segs.forEach((s, si) => { for (const [p, q] of [[s.a, s.b], [s.b, s.a]]) if (deg.get(key(p)) === 1) ends.push({ p, dir: norm([p[0] - q[0], p[1] - q[1]]), si, used: false }); });
    const dmin = 0.6 * ppm, dmax = 1.9 * ppm;
    const cand = [];
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      const A = ends[i], Bq = ends[j];
      if (A.si === Bq.si) continue;
      const v = [Bq.p[0] - A.p[0], Bq.p[1] - A.p[1]], d = Math.hypot(v[0], v[1]);
      if (d < dmin || d > dmax) continue;
      const u = [v[0] / d, v[1] / d];
      const c1 = A.dir[0] * u[0] + A.dir[1] * u[1], c2 = -(Bq.dir[0] * u[0] + Bq.dir[1] * u[1]);
      if (c1 < 0.93 || c2 < 0.93) continue; // as duas paredes apontam uma para a outra
      cand.push({ i, j, d });
    }
    cand.sort((p, q) => p.d - q.d);
    for (const c of cand) { const A = ends[c.i], Bq = ends[c.j]; if (A.used || Bq.used) continue; A.used = Bq.used = true; doors.push({ a: A.p, b: Bq.p, t: (segs[A.si].t + segs[Bq.si].t) / 2 }); }
    // ponta solta apontando para o vértice de outra parede (vão que termina num canto/junção)
    const verts = [];
    segs.forEach((s, si) => { verts.push({ p: s.a, si }, { p: s.b, si }); });
    for (const E of ends) {
      if (E.used) continue;
      let best = null;
      for (const V of verts) {
        if (V.si === E.si) continue;
        const v = [V.p[0] - E.p[0], V.p[1] - E.p[1]], d = Math.hypot(v[0], v[1]);
        if (d < dmin || d > dmax) continue;
        if ((v[0] * E.dir[0] + v[1] * E.dir[1]) / d < 0.96) continue;
        if (!best || d < best.d) best = { d, p: V.p };
      }
      if (best) { E.used = true; doors.push({ a: E.p, b: best.p, t: segs[E.si].t }); }
    }
    // ponta solta que para antes de uma parede perpendicular (vão em "T")
    for (const E of ends) {
      if (E.used) continue;
      let best = null;
      for (const s of segs) {
        if (s === segs[E.si]) continue;
        const hit = rayHit(E.p, E.dir, s);
        if (hit && hit.t >= dmin && hit.t <= dmax * 0.85 && (!best || hit.t < best.t)) best = hit;
      }
      if (best) { E.used = true; doors.push({ a: E.p, b: best.p, t: segs[E.si].t }); }
    }
  }
  // cômodos: regiões livres fechadas (as portas fecham os vãos)
  const closed = mask.slice();
  for (const s of segs) rasterLine(closed, w, h, s.a, s.b, Math.max(1, s.t / 2));
  for (const d of doors) rasterLine(closed, w, h, d.a, d.b, Math.max(1.5, (d.t || medT) / 2));
  const lab = new Int32Array(N).fill(-1);
  const comps = [];
  const stack = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (closed[s] || lab[s] >= 0) continue;
    const id = comps.length;
    let sp = 0, n = 0, border = false, sr = 0, sg = 0, sb = 0, sx = 0, sy = 0;
    stack[sp++] = s; lab[s] = id;
    while (sp) {
      const p = stack[--sp]; n++;
      const x = p % w, y = (p / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      sr += data[p * 4]; sg += data[p * 4 + 1]; sb += data[p * 4 + 2]; sx += x; sy += y;
      if (x > 0 && !closed[p - 1] && lab[p - 1] < 0) { lab[p - 1] = id; stack[sp++] = p - 1; }
      if (x < w - 1 && !closed[p + 1] && lab[p + 1] < 0) { lab[p + 1] = id; stack[sp++] = p + 1; }
      if (y > 0 && !closed[p - w] && lab[p - w] < 0) { lab[p - w] = id; stack[sp++] = p - w; }
      if (y < h - 1 && !closed[p + w] && lab[p + w] < 0) { lab[p + w] = id; stack[sp++] = p + w; }
    }
    comps.push({ n, border, color: [sr / n | 0, sg / n | 0, sb / n | 0], cx: sx / n, cy: sy / n });
  }
  const rooms = [];
  const cell = Math.max(2, Math.round(0.5 * ppm));
  comps.forEach((c, id) => {
    if (c.border || c.n < 1.5 * ppm * ppm) return;
    const rects = decompose(lab, id, w, h, cell);
    if (rects.length) rooms.push({ rects, area: c.n / (ppm * ppm), color: c.color, cx: c.cx, cy: c.cy });
  });
  // cores fora das construções: água (azul) e grama (verde)
  const water = [], grass = [];
  if (opts.colors !== false) {
    const isOut = p => lab[p] >= 0 && comps[lab[p]].border;
    const wm = new Uint8Array(N), gm = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (!isOut(i) && !(lab[i] >= 0 && opts.colorsInside)) continue;
      const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2];
      if (b > r + 25 && b > g - 5 && sat[i] > 0.22) wm[i] = 1;
      else if (g > r + 15 && g > b + 8 && sat[i] > 0.2) gm[i] = 1;
    }
    water.push(...decomposeMask(wm, w, h, cell, 2 * ppm * ppm));
    grass.push(...decomposeMask(gm, w, h, cell, 2 * ppm * ppm));
  }
  return { w, h, ppm, threshold: thr, walls: segs.map(s => ({ a: s.a, b: s.b, t: s.t })), doors, rooms, water, grass, wallMask: mask, suggestPpm: medT > 0 ? Math.round(medT / 0.2) : null, medThick: medT };
}

// ------------------------------------------------------------------ morfologia
function erode(m, w, h, r) {
  // mínimo separável: fica 1 só se a janela [−r, r] inteira for 1 (somas prefixadas)
  const hz = new Uint8Array(m.length), o = new Uint8Array(m.length);
  const pre = new Int32Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) {
    pre[0] = 0; for (let x = 0; x < w; x++) pre[x + 1] = pre[x] + m[y * w + x];
    for (let x = 0; x < w; x++) { const x0 = x - r, x1 = x + r; if (x0 < 0 || x1 >= w) continue; hz[y * w + x] = pre[x1 + 1] - pre[x0] === 2 * r + 1 ? 1 : 0; }
  }
  for (let x = 0; x < w; x++) {
    pre[0] = 0; for (let y = 0; y < h; y++) pre[y + 1] = pre[y] + hz[y * w + x];
    for (let y = 0; y < h; y++) { const y0 = y - r, y1 = y + r; if (y0 < 0 || y1 >= h) continue; o[y * w + x] = pre[y1 + 1] - pre[y0] === 2 * r + 1 ? 1 : 0; }
  }
  return o;
}
function dilate(m, w, h, r) {
  const hz = new Uint8Array(m.length), o = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (m[y * w + x]) last = x; if (x - last <= r) hz[y * w + x] = 1; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (m[y * w + x]) last = x; if (last - x <= r) hz[y * w + x] = 1; } }
  for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (hz[y * w + x]) last = y; if (y - last <= r) o[y * w + x] = 1; } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (hz[y * w + x]) last = y; if (last - y <= r) o[y * w + x] = 1; } }
  return o;
}
/** Distância chanfrada (3-4) até o fundo, em pixels. */
function distance(m, w, h) {
  const INF = 1e6, d = new Float32Array(m.length);
  for (let i = 0; i < m.length; i++) d[i] = m[i] ? INF : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!d[i]) continue; let v = d[i]; if (x > 0) v = Math.min(v, d[i - 1] + 3); if (y > 0) { v = Math.min(v, d[i - w] + 3); if (x > 0) v = Math.min(v, d[i - w - 1] + 4); if (x < w - 1) v = Math.min(v, d[i - w + 1] + 4); } d[i] = v; }
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (!d[i]) continue; let v = d[i]; if (x < w - 1) v = Math.min(v, d[i + 1] + 3); if (y < h - 1) { v = Math.min(v, d[i + w] + 3); if (x < w - 1) v = Math.min(v, d[i + w + 1] + 4); if (x > 0) v = Math.min(v, d[i + w - 1] + 4); } d[i] = v; }
  for (let i = 0; i < d.length; i++) d[i] /= 3;
  return d;
}
/** Afinamento de Zhang-Suen. */
function thin(m, w, h) {
  const s = m.slice();
  const del = [];
  let changed = true, guard = 0;
  while (changed && guard++ < 80) {
    changed = false;
    for (const step of [0, 1]) {
      del.length = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!s[i]) continue;
        const p2 = s[i - w], p3 = s[i - w + 1], p4 = s[i + 1], p5 = s[i + w + 1], p6 = s[i + w], p7 = s[i + w - 1], p8 = s[i - 1], p9 = s[i - w - 1];
        const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
        if (B < 2 || B > 6) continue;
        const A = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
        if (A !== 1) continue;
        if (step === 0 ? (p2 * p4 * p6 || p4 * p6 * p8) : (p2 * p4 * p8 || p2 * p6 * p8)) continue;
        del.push(i);
      }
      if (del.length) { changed = true; for (const i of del) s[i] = 0; }
    }
  }
  return s;
}
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
/** Esqueleto → polilinhas (entre pontas/junções; laços fechados também). */
function trace(s, w, h) {
  const deg = new Uint8Array(s.length);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!s[i]) continue; let n = 0; for (const [dx, dy] of NB) if (s[i + dy * w + dx]) n++; deg[i] = n; }
  const visited = new Set(); // arestas "i-j"
  const ek = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  const out = [];
  const walk = (start, next) => {
    const pts = [[start % w, (start / w) | 0]];
    let prev = start, cur = next;
    visited.add(ek(prev, cur));
    for (let guard = 0; guard < 100000; guard++) {
      pts.push([cur % w, (cur / w) | 0]);
      if (deg[cur] !== 2) break;
      let nx = -1;
      for (const [dx, dy] of NB) { const j = cur + dy * w + dx; if (s[j] && j !== prev && !visited.has(ek(cur, j))) { nx = j; break; } }
      if (nx < 0) break;
      visited.add(ek(cur, nx));
      prev = cur; cur = nx;
      if (cur === start) { pts.push([cur % w, (cur / w) | 0]); break; }
    }
    return pts;
  };
  for (let i = 0; i < s.length; i++) {
    if (!s[i] || deg[i] === 2 || !deg[i]) continue;
    const x = i % w;
    for (const [dx, dy] of NB) { const j = i + dy * w + dx; if (x + dx < 0 || x + dx >= w) continue; if (s[j] && !visited.has(ek(i, j))) out.push(walk(i, j)); }
  }
  // laços sem pontas
  for (let i = 0; i < s.length; i++) {
    if (!s[i] || deg[i] !== 2) continue;
    for (const [dx, dy] of NB) { const j = i + dy * w + dx; if (s[j] && !visited.has(ek(i, j))) { out.push(walk(i, j)); break; } }
  }
  return out.filter(p => p.length >= 2);
}
function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const a = pts[0], b = pts[pts.length - 1];
  let idx = -1, dmax = 0;
  for (let k = 1; k < pts.length - 1; k++) { const d = segDist(pts[k], a, b); if (d > dmax) { dmax = d; idx = k; } }
  if (dmax > eps) return [...rdp(pts.slice(0, idx + 1), eps).slice(0, -1), ...rdp(pts.slice(idx), eps)];
  return [a, b];
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-9;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}
const norm = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
/** Segmentos quase horizontais/verticais ficam exatos (média da coordenada). */
function snapAxis(segs, deg) {
  const tol = Math.tan(deg * Math.PI / 180);
  for (const s of segs) {
    const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
    if (Math.abs(dy) <= Math.abs(dx) * tol) { const y = (s.a[1] + s.b[1]) / 2; s.a[1] = s.b[1] = y; }
    else if (Math.abs(dx) <= Math.abs(dy) * tol) { const x = (s.a[0] + s.b[0]) / 2; s.a[0] = s.b[0] = x; }
  }
  return segs;
}
/** Pontas próximas viram o mesmo ponto (cantos fechados). */
function snapEnds(segs, r) {
  const pts = [];
  for (const s of segs) pts.push(s.a, s.b);
  const groups = [];
  for (const p of pts) {
    let g = groups.find(g => Math.hypot(g.x - p[0], g.y - p[1]) <= r);
    if (!g) groups.push(g = { x: p[0], y: p[1], n: 0, list: [] });
    g.list.push(p); g.n++;
    g.x = g.list.reduce((s, q) => s + q[0], 0) / g.n; g.y = g.list.reduce((s, q) => s + q[1], 0) / g.n;
  }
  for (const g of groups) {
    // mantém ortogonalidade: se a maioria dos segmentos é axial, usa a coordenada mais comum
    for (const p of g.list) { p[0] = g.x; p[1] = g.y; }
  }
  snapAxis(segs, 3);
  return segs.filter(s => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > r * 0.8);
}
/** Junta segmentos colineares que se sobrepõem ou se tocam. */
function mergeCollinear(segs, tol) {
  const out = [];
  const used = new Array(segs.length).fill(false);
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    let s = { a: segs[i].a.slice(), b: segs[i].b.slice(), t: segs[i].t };
    let grew = true;
    while (grew) {
      grew = false;
      const u = norm([s.b[0] - s.a[0], s.b[1] - s.a[1]]);
      for (let j = 0; j < segs.length; j++) {
        if (used[j] || j === i) continue;
        const q = segs[j];
        const v = norm([q.b[0] - q.a[0], q.b[1] - q.a[1]]);
        if (Math.abs(u[0] * v[1] - u[1] * v[0]) > 0.04) continue;
        if (segDistLine(q.a, s) > tol || segDistLine(q.b, s) > tol) continue;
        const proj = p => (p[0] - s.a[0]) * u[0] + (p[1] - s.a[1]) * u[1];
        const L = proj(s.b), qa = proj(q.a), qb = proj(q.b);
        const lo = Math.min(qa, qb), hi = Math.max(qa, qb);
        if (hi < -tol * 2 || lo > L + tol * 2) continue;
        const n0 = Math.min(0, lo), n1 = Math.max(L, hi);
        s = { a: [s.a[0] + u[0] * n0, s.a[1] + u[1] * n0], b: [s.a[0] + u[0] * n1, s.a[1] + u[1] * n1], t: (s.t + q.t) / 2 };
        used[j] = true; grew = true;
      }
    }
    used[i] = true;
    out.push(s);
  }
  return out;
}
function segDistLine(p, s) { const u = norm([s.b[0] - s.a[0], s.b[1] - s.a[1]]); return Math.abs((p[0] - s.a[0]) * -u[1] + (p[1] - s.a[1]) * u[0]); }
function rayHit(p, dir, s) {
  const ex = s.b[0] - s.a[0], ey = s.b[1] - s.a[1];
  const den = dir[0] * ey - dir[1] * ex;
  if (Math.abs(den) < 0.3) return null; // quase paralelo
  const t = ((s.a[0] - p[0]) * ey - (s.a[1] - p[1]) * ex) / den;
  const u = ((s.a[0] - p[0]) * dir[1] - (s.a[1] - p[1]) * dir[0]) / den;
  if (t <= 0 || u < 0.02 || u > 0.98) return null;
  return { t, p: [p[0] + dir[0] * t, p[1] + dir[1] * t] };
}
function rasterLine(m, w, h, a, b, r) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len));
  const R = Math.ceil(r);
  for (let k = 0; k <= n; k++) {
    const x = a[0] + (b[0] - a[0]) * k / n, y = a[1] + (b[1] - a[1]) * k / n;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { if (dx * dx + dy * dy > r * r + 0.5) continue; const xx = Math.round(x + dx), yy = Math.round(y + dy); if (xx >= 0 && yy >= 0 && xx < w && yy < h) m[yy * w + xx] = 1; }
  }
}
/** Região rotulada → retângulos (grade de 'cell' px, guloso pelo maior). */
function decompose(lab, id, w, h, cell) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  const g = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    let n = 0, t = 0;
    for (let y = gy * cell; y < Math.min(h, (gy + 1) * cell); y += 1) for (let x = gx * cell; x < Math.min(w, (gx + 1) * cell); x += 1) { t++; if (lab[y * w + x] === id) n++; }
    g[gy * gw + gx] = n > t * 0.5 ? 1 : 0;
  }
  return greedyRects(g, gw, gh, cell, w, h);
}
function decomposeMask(m, w, h, cell, minArea) {
  const gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  const g = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    let n = 0, t = 0;
    for (let y = gy * cell; y < Math.min(h, (gy + 1) * cell); y++) for (let x = gx * cell; x < Math.min(w, (gx + 1) * cell); x++) { t++; if (m[y * w + x]) n++; }
    g[gy * gw + gx] = n > t * 0.5 ? 1 : 0;
  }
  return greedyRects(g, gw, gh, cell, w, h).filter(r => (r[2] - r[0]) * (r[3] - r[1]) >= minArea);
}
function greedyRects(g, gw, gh, cell, w, h) {
  const out = [];
  for (let guard = 0; guard < 400; guard++) {
    // maior retângulo de 1s (histograma por linha)
    const hgt = new Int32Array(gw);
    let best = null;
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) hgt[x] = g[y * gw + x] ? hgt[x] + 1 : 0;
      const st = [];
      for (let x = 0; x <= gw; x++) {
        const cur = x < gw ? hgt[x] : 0;
        let start = x;
        while (st.length && st[st.length - 1][1] >= cur) {
          const [sx, sh] = st.pop();
          const area = sh * (x - sx);
          if (sh > 0 && (!best || area > best.area)) best = { area, x0: sx, x1: x, y0: y - sh + 1, y1: y + 1 };
          start = sx;
        }
        st.push([start, cur]);
      }
    }
    if (!best || best.area < 2) break;
    for (let y = best.y0; y < best.y1; y++) for (let x = best.x0; x < best.x1; x++) g[y * gw + x] = 0;
    out.push([best.x0 * cell, best.y0 * cell, Math.min(w, best.x1 * cell), Math.min(h, best.y1 * cell)]);
  }
  return out;
}
