// Web Worker: lê a planta (PNG/JPG) e devolve paredes, portas, cômodos, água e grama (em pixels).
// Mensagem: { id, w, h, data (Uint8ClampedArray RGBA), ppm (px por metro; null = automático), opts: { threshold?, doors, colors, mode?, outside? } }
// Resposta: { id, ok, result: { w, h, ppm, ppmSrc, mode, grid, outside, threshold, walls:[{a,b,t}], doors:[{a,b}],
//            rooms:[{rects, area, color, cx, cy}], water:[rects], grass:[rects], wallMask, suggestPpm } } | { id, ok:false, error }
// V7: dois tipos de imagem (automático pela quantidade de "papel" claro):
//  - 'lines' (planta baixa: traços escuros no papel): limiar (Otsu) → tira texto/pontos (manchas pequenas) → FECHA
//    (paredes hachuradas/contornadas e janelas viram faixa cheia) → abre (some com traços finos: cotas, arcos, móveis);
//  - 'map' (battlemap colorida/texturizada): desfoque leve (some grade e textura) → fora do desenho pela paleta da
//    borda (fundo preto/pergaminho = vazio/rocha, inclusive pilares da mesma cor; grama = chão) + paredes desenhadas
//    (faixas escuras compridas; tapetes/móveis "gordos" não) → passagens < 0,5 m fecham, ilhas pequenas somem.
//  Escala automática: grade da imagem (1 quadrado = 1,5 m) → senão tamanho do desenho, refinado pela espessura das
//  paredes (uma vez só; antes o "sugerido" realimentava a si mesmo e chegava a 1750 px/m — mapa de 3 m).
//  Depois: paredes grossas/vazio viram uma faixa de 0,3 m colada no chão → esqueleto (Zhang-Suen) → polilinhas →
//  Ramer-Douglas-Peucker → segmentos (ortogonais "grudam" no eixo) → vãos colineares = portas → regiões fechadas =
//  cômodos (decompostos em retângulos) → cores = água/grama.

self.onmessage = ev => {
  const { id, w, h, data, ppm, opts = {} } = ev.data;
  try { self.postMessage({ id, ok: true, result: analyze(w, h, data, ppm, opts) }); }
  catch (err) { self.postMessage({ id, ok: false, error: String(err && err.stack || err) }); }
};

const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

function analyze(w, h, data, ppmIn, opts) {
  const N = w * h;
  const lum = new Uint8Array(N), sat = new Float32Array(N), transp = new Uint8Array(N);
  const R8 = new Uint8Array(N), G8 = new Uint8Array(N), B8 = new Uint8Array(N);
  const hist = new Uint32Array(256);
  let paper = 0, ink = 0, nTransp = 0;
  for (let i = 0; i < N; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], a = data[i * 4 + 3];
    const tr = a < 20;
    const R = tr ? 255 : r, G = tr ? 255 : g, Bv = tr ? 255 : b;
    R8[i] = R; G8[i] = G; B8[i] = Bv; if (tr) { transp[i] = 1; nTransp++; }
    const L = (R * 0.299 + G * 0.587 + Bv * 0.114) | 0;
    lum[i] = L; hist[L]++;
    const mx = Math.max(R, G, Bv), mn = Math.min(R, G, Bv);
    sat[i] = mx ? (mx - mn) / mx : 0;
    if (!tr && L > 165 && sat[i] < 0.18) paper++;
    else if (!tr && L < 95) ink++;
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
  // V7: tipo da imagem e escala
  const paperFrac = paper / Math.max(1, N - nTransp), inkFrac = ink / Math.max(1, N - nTransp);
  const mode = opts.mode === 'lines' || opts.mode === 'map' ? opts.mode : (paperFrac >= 0.45 && paperFrac + inkFrac >= 0.82 ? 'lines' : 'map');
  const grid = detectGrid(lum, w, h);
  // a grade desenhada sai da imagem antes das máscaras (linha de grade não é parede)
  if (grid && !grid.dots) removeGridLines([R8, G8, B8, lum], w, h, grid);
  let ppm = ppmIn > 0 ? ppmIn : 0, ppmSrc = ppm ? 'user' : '';
  if (!ppm && grid && !grid.dots) {
    // ladrilho fino demais (mapa com mais de 150 m): a grade é um múltiplo
    while (Math.max(w, h) / grid.period * 1.5 > 150) grid.period *= 2;
    ppm = grid.period / 1.5; ppmSrc = 'grid';
  }
  if (!ppm) { ppm = mode === 'lines' ? extentPpm(lum, sat, w, h, thr) : Math.max(w, h) / 36; ppmSrc = 'auto'; }
  ppm = clampN(ppm, 1.5, 400);
  const build = p => (mode === 'lines' ? linesMask(lum, sat, w, h, thr, p) : mapMask({ R8, G8, B8, lum, transp }, w, h, p, opts));
  let M = build(ppm);
  if (ppmSrc === 'auto') {
    // refinamento ÚNICO (limitado a 0,6–1,7×): paredes de planta ≈ 22 cm; battlemap: corredores ≈ 1,6 m (com vazio)
    // ou paredes desenhadas ≈ 35 cm
    let p2 = ppm;
    if (mode === 'map' && M.voidFrac > 0.12) { const cw = corridorWidth(M.mask, w, h); if (cw) p2 = cw / 1.6; }
    else { const t = ridgeThickness(M.mask, w, h, 0.4 * ppm); if (t) { const tm = t / ppm, want = mode === 'lines' ? 0.22 : 0.35; if (tm < want * 0.6 || tm > want * 1.6) p2 = t / want; } }
    p2 = clampN(p2, ppm * 0.6, ppm * 1.7);
    // o desenho inteiro entre 12 e 160 m
    p2 = clampN(p2, Math.max(w, h) / 160, Math.max(w, h) / 12);
    if (Math.abs(p2 - ppm) / ppm > 0.15) { ppm = p2; M = build(ppm); }
  }
  const solid = M.mask;
  // V7: "maciço" (rocha, vazio, hachura: onde cabe um disco de 0,6 m) vira parede pelo CONTORNO — laço fechado colado
  // na borda do chão, sem buracos; o esqueleto de uma área grande caía no meio dela e se partia em pedaços. O resto
  // (paredes finas desenhadas) continua pelo esqueleto.
  const rM = Math.max(2, 0.3 * ppm);
  const dS = distance(solid, w, h);
  const core = new Uint8Array(N);
  for (let i = 0; i < N; i++) core[i] = dS[i] > rM ? 1 : 0;
  const notCore = new Uint8Array(N);
  for (let i = 0; i < N; i++) notCore[i] = core[i] ? 0 : 1;
  const dC = distance(notCore, w, h);
  const massive = new Uint8Array(N), mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) { if (!solid[i]) continue; if (core[i] || dC[i] <= rM + 0.75) massive[i] = 1; else mask[i] = 1; }
  // lascas finas na borda do maciço não são parede
  removeComponents(mask, w, h, c => Math.max(c.x1 - c.x0, c.y1 - c.y0) < 0.6 * ppm);
  // distância até o fundo (espessura) e esqueleto
  const dist = distance(mask, w, h);
  const skel = thin(mask, w, h);
  const thick = [];
  for (let i = 0; i < N; i++) if (skel[i]) thick.push(dist[i]);
  thick.sort((a, b) => a - b);
  const medT = thick.length ? thick[thick.length >> 1] * 2 : 0.2 * ppm;
  // polilinhas do esqueleto
  const polys = trace(skel, w, h);
  const eps = Math.max(1.5, (mode === 'map' ? 0.12 : 0.08) * ppm);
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
  // contornos do maciço: parede de 0,3 m com a face na borda do chão (deslocada 0,15 m para dentro da rocha); as
  // pontas são compartilhadas entre segmentos vizinhos (o laço continua fechado depois de "grudar" no eixo)
  {
    const off = 0.15 * ppm, tW = 0.3 * ppm;
    for (const loop of contours(massive, w, h)) {
      if (loop.length < 4) continue;
      let area = 0; for (let k = 0; k < loop.length; k++) { const p = loop[k], q = loop[(k + 1) % loop.length]; area += p[0] * q[1] - q[0] * p[1]; }
      if (Math.abs(area) / 2 < 0.5 * ppm * ppm) continue; // pedrinha/mancha < 0,5 m² não vira parede
      // contorno de caverna: tolerância um pouco maior (menos segmentos = menos paredes na cena e menos objetos a desenhar)
      const simp = rdpClosed(loop, Math.max(eps, 0.2 * ppm));
      const n = simp.length; if (n < 3) continue;
      const nrm = [];
      for (let k = 0; k < n; k++) { const p = simp[k], q = simp[(k + 1) % n]; const d = norm([q[0] - p[0], q[1] - p[1]]); nrm.push([-d[1], d[0]]); } // maciço à direita
      const pts = simp.map((p, k) => {
        const n1 = nrm[(k - 1 + n) % n], n2 = nrm[k];
        const m = norm([n1[0] + n2[0], n1[1] + n2[1]]);
        const L = off / Math.max(0.5, m[0] * n2[0] + m[1] * n2[1]);
        return [p[0] + m[0] * L, p[1] + m[1] * L];
      });
      // trecho em cima da borda da imagem não vira parede (o chão que sai da imagem não ganha um muro em volta)
      const onB = (p, q) => (p[0] <= 0.5 && q[0] <= 0.5) || (p[1] <= 0.5 && q[1] <= 0.5) || (p[0] >= w - 0.5 && q[0] >= w - 0.5) || (p[1] >= h - 0.5 && q[1] >= h - 0.5);
      for (let k = 0; k < n; k++) if (!onB(simp[k], simp[(k + 1) % n])) segs.push({ a: pts[k], b: pts[(k + 1) % n], t: tW, c: true });
    }
  }
  segs = snapAxis(segs, 7);
  segs = snapEnds(segs, Math.max(2, 0.22 * ppm));
  segs = mergeCollinear(segs, Math.max(1.5, 0.08 * ppm));
  // portas: vãos entre pontas soltas colineares (0,6 a 1,9 m) ou ponta que para antes de outra parede.
  // V7: battlemap só pelo vão colinear (as outras regras ligavam paredes curvas através dos corredores) e nunca nas
  // paredes de contorno (laços fechados)
  const doors = [];
  if (opts.doors !== false) {
    const ends = [];
    const key = p => `${Math.round(p[0])},${Math.round(p[1])}`;
    const deg = new Map();
    for (const s of segs) for (const p of [s.a, s.b]) deg.set(key(p), (deg.get(key(p)) || 0) + 1);
    segs.forEach((s, si) => { if (s.c) return; for (const [p, q] of [[s.a, s.b], [s.b, s.a]]) if (deg.get(key(p)) === 1) ends.push({ p, dir: norm([p[0] - q[0], p[1] - q[1]]), si, used: false }); });
    const strict = mode === 'map';
    const dmin = 0.6 * ppm, dmax = 1.9 * ppm;
    const cand = [];
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
      const A = ends[i], Bq = ends[j];
      if (A.si === Bq.si) continue;
      const v = [Bq.p[0] - A.p[0], Bq.p[1] - A.p[1]], d = Math.hypot(v[0], v[1]);
      if (d < dmin || d > dmax) continue;
      const u = [v[0] / d, v[1] / d];
      const c1 = A.dir[0] * u[0] + A.dir[1] * u[1], c2 = -(Bq.dir[0] * u[0] + Bq.dir[1] * u[1]);
      if (c1 < (strict ? 0.985 : 0.93) || c2 < (strict ? 0.985 : 0.93)) continue; // as duas paredes apontam uma para a outra
      cand.push({ i, j, d });
    }
    cand.sort((p, q) => p.d - q.d);
    for (const c of cand) { const A = ends[c.i], Bq = ends[c.j]; if (A.used || Bq.used) continue; A.used = Bq.used = true; doors.push({ a: A.p, b: Bq.p, t: (segs[A.si].t + segs[Bq.si].t) / 2 }); }
    // ponta solta apontando para o vértice de outra parede (vão que termina num canto/junção)
    if (!strict) {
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
  }
  // cômodos: regiões livres fechadas (as portas fecham os vãos)
  const closed = solid.slice();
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
      sr += R8[p]; sg += G8[p]; sb += B8[p]; sx += x; sy += y;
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
  // cores: água (azul) e grama (verde). Planta: só fora das construções; battlemap: água em qualquer lugar
  const water = [], grass = [];
  if (opts.colors !== false) {
    const isOut = p => lab[p] >= 0 && comps[lab[p]].border;
    const wm = new Uint8Array(N), gm = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (mode === 'map') { if (M.water?.[i]) wm[i] = 1; continue; }
      if (!isOut(i) && !(lab[i] >= 0 && opts.colorsInside)) continue;
      const r = R8[i], g = G8[i], b = B8[i];
      if (b > r + 25 && b > g - 5 && sat[i] > 0.22) wm[i] = 1;
      else if (g > r + 15 && g > b + 8 && sat[i] > 0.2) gm[i] = 1;
    }
    water.push(...decomposeMask(wm, w, h, cell, 2 * ppm * ppm));
    if (mode !== 'map') grass.push(...decomposeMask(gm, w, h, cell, 2 * ppm * ppm));
  }
  return {
    w, h, ppm, ppmSrc, mode, paperFrac: +paperFrac.toFixed(3), grid, outside: M.outside || null, voidFrac: +(M.voidFrac || 0).toFixed(3),
    wallColor: M.wallColor || null, threshold: thr, walls: segs.map(s => ({ a: s.a, b: s.b, t: s.t })), doors, rooms, water, grass,
    wallMask: solid, suggestPpm: medT > 0 ? Math.round(medT / 0.2) : null, medThick: medT,
  };
}

// ------------------------------------------------------------------ V7: escala
/**
 * Grade desenhada na imagem (battlemap): perfil de "traço fino" por coluna/linha → período pelo pente (comb) com a
 * melhor fase. Pontos alinhados (grade de CAD) não contam como linha: `dots` = linhas pouco contínuas.
 * → { period, phaseX, phaseY, score, cont, dots } (px da análise) | null
 */
function detectGrid(lum, w, h) {
  if (w < 64 || h < 64) return null;
  // contagem de pixels de "traço fino" por coluna/linha (escuro ou claro entre os vizinhos a 2 ou 3 px, no mesmo
  // sentido — a linha de 1 px reduzida pode ficar espalhada em 2); contagem e não intensidade: paredes e bordas
  // fortes não dominam, a grade (linha longa) sim
  const px = new Float32Array(w), py = new Float32Array(h);
  const rx = new Uint8Array(w * h), ry = new Uint8Array(w * h);
  const t = 5;
  const thinL = (v, a2, b2, a3, b3) => (v < a2 - t && v < b2 - t) || (v > a2 + t && v > b2 + t) || (v < a3 - t && v < b3 - t) || (v > a3 + t && v > b3 + t);
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
    const i = y * w + x, v = lum[i];
    if (thinL(v, lum[i - 2], lum[i + 2], lum[i - 3], lum[i + 3])) { px[x]++; rx[i] = 1; }
    if (thinL(v, lum[i - 2 * w], lum[i + 2 * w], lum[i - 3 * w], lum[i + 3 * w])) { py[y]++; ry[i] = 1; }
  }
  const maxL = Math.floor(Math.min(w, h) / 4);
  const prep = (P, n) => {
    // tira a tendência (média móvel de 13) → autocorrelação normalizada
    const pre = new Float64Array(n + 1); for (let i = 0; i < n; i++) pre[i + 1] = pre[i] + P[i];
    const Q = new Float32Array(n); let e0 = 0;
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 6), b = Math.min(n, i + 7); Q[i] = P[i] - (pre[b] - pre[a]) / (b - a); e0 += Q[i] * Q[i]; }
    const AC = new Float32Array(maxL + 2);
    if (e0 > 1e-6) for (let L = 6; L <= maxL + 1; L++) { let s = 0; for (let i = 0; i + L < n; i++) s += Q[i] * Q[i + L]; AC[L] = s / e0 * n / (n - L); }
    return { Q, AC };
  };
  const X = prep(px, w), Y = prep(py, h);
  const AC = new Float32Array(maxL + 2);
  for (let L = 6; L <= maxL + 1; L++) AC[L] = (X.AC[L] + Y.AC[L]) / 2; // as duas direções juntas
  const peak = L => AC[L] >= AC[L - 1] && AC[L] >= AC[L + 1];
  let top = 0;
  for (let L = 7; L <= maxL; L++) if (AC[L] > top && peak(L)) top = AC[L];
  if (top < 0.18) return null;
  // textura fina periódica (blocos de JPEG, trama do papel, ladrilho miúdo) não é grade de mapa
  for (let L = 6; L <= 14; L++) if (peak(L) && AC[L] >= top * 0.6) return null;
  // candidatos: picos fortes da autocorrelação; ganha o MENOR com linhas quase tão contínuas quanto o melhor (o
  // ladrilho mais fino só cobre o piso; o dobro da grade é tão contínuo quanto ela)
  const refine = p0 => {
    let best = p0;
    for (let k = 2; k * best <= maxL; k++) {
      let bl = 0, bv = -1;
      for (let L = Math.floor(k * best) - 2; L <= Math.ceil(k * best) + 2; L++) if (L >= 6 && L <= maxL && AC[L] > bv) { bv = AC[L]; bl = L; }
      if (bv < top * 0.4) break;
      const y0 = AC[bl - 1] || 0, y1 = AC[bl], y2 = AC[bl + 1] || 0, den = y0 - 2 * y1 + y2;
      best = (bl + (den < 0 ? 0.5 * (y0 - y2) / den : 0)) / k;
    }
    return best;
  };
  const phaseOf = (Q, n, p) => { let bph = 0, bs = -1e9; for (let ph = 0; ph < p; ph += 0.5) { let s = 0, c = 0; for (let x = ph; x < n; x += p) { const xi = Math.round(x); if (xi >= n) break; s += Q[xi]; c++; } if (c && s / c > bs) { bs = s / c; bph = ph; } } return bph; };
  const contOf = (p, phX, phY) => {
    let on = 0, tot = 0;
    for (let x = phX; x < w - 1; x += p) { const xi = Math.round(x); if (xi < 1) continue; for (let y = 3; y < h - 3; y += 2) { tot++; if (rx[y * w + xi] || rx[y * w + xi - 1] || rx[y * w + xi + 1]) on++; } }
    for (let y = phY; y < h - 1; y += p) { const yi = Math.round(y); if (yi < 1) continue; for (let x = 3; x < w - 3; x += 2) { tot++; if (ry[yi * w + x] || ry[(yi - 1) * w + x] || ry[(yi + 1) * w + x]) on++; } }
    return tot ? on / tot : 0;
  };
  const cands = [];
  for (let L = 7; L <= maxL; L++) {
    if (!peak(L) || AC[L] < top * 0.5) continue;
    if (X.AC[L] < 0.1 || Y.AC[L] < 0.1) continue;
    const p = refine(L), phaseX = phaseOf(X.Q, w, p), phaseY = phaseOf(Y.Q, h, p);
    cands.push({ p, phaseX, phaseY, ac: AC[L], cont: contOf(p, phaseX, phaseY) });
  }
  if (!cands.length) return null;
  const maxC = Math.max(...cands.map(c => c.cont));
  const g = cands.find(c => c.cont >= maxC * 0.8);
  return { period: +g.p.toFixed(2), phaseX: +g.phaseX.toFixed(2), phaseY: +g.phaseY.toFixed(2), score: +g.ac.toFixed(2), cont: +g.cont.toFixed(2), dots: g.cont < 0.3 };
}
/** Apaga as linhas da grade (interpola entre os dois lados de cada linha) em todos os canais. */
function removeGridLines(chs, w, h, g) {
  const half = Math.max(1, Math.round(g.period * 0.035));
  for (let x0 = g.phaseX; x0 < w + g.period; x0 += g.period) {
    const xi = Math.round(x0), a = xi - half - 2, b = xi + half + 2;
    if (a < 0 || b >= w) continue;
    for (const ch of chs) for (let y = 0; y < h; y++) { const o = y * w, va = ch[o + a], vb = ch[o + b]; for (let x = xi - half - 1; x <= xi + half + 1; x++) ch[o + x] = va + (vb - va) * (x - a) / (b - a); }
  }
  for (let y0 = g.phaseY; y0 < h + g.period; y0 += g.period) {
    const yi = Math.round(y0), a = yi - half - 2, b = yi + half + 2;
    if (a < 0 || b >= h) continue;
    for (const ch of chs) for (let x = 0; x < w; x++) { const va = ch[a * w + x], vb = ch[b * w + x]; for (let y = yi - half - 1; y <= yi + half + 1; y++) ch[y * w + x] = va + (vb - va) * (y - a) / (b - a); }
  }
}
/** Planta sem grade: o desenho (manchas escuras grandes) ocupa ~18 m no lado maior. */
function extentPpm(lum, sat, w, h, thr) {
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = lum[i] < thr && sat[i] < 0.45 ? 1 : 0;
  const minExt = 0.04 * Math.max(w, h);
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  forComponents(m, w, h, c => { if (Math.max(c.x1 - c.x0, c.y1 - c.y0) >= minExt) { x0 = Math.min(x0, c.x0); y0 = Math.min(y0, c.y0); x1 = Math.max(x1, c.x1); y1 = Math.max(y1, c.y1); } });
  const L = x1 > x0 ? Math.max(x1 - x0, y1 - y0) : Math.max(w, h);
  return Math.max(2, L / 18);
}
/** Espessura típica (px) das faixas da máscara: mediana de 2×distância nos cumes (só faixas de até maxQ×2). */
function ridgeThickness(m, w, h, maxQ = Infinity) {
  const d = distance(m, w, h), v = [];
  for (let y = 1; y < h - 1; y += 1) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, q = d[i];
    if (q < 1 || q > maxQ || q < d[i - 1] || q < d[i + 1] || q < d[i - w] || q < d[i + w]) continue;
    v.push(q);
  }
  if (v.length < 20) return 0;
  v.sort((a, b) => a - b);
  return v[v.length >> 1] * 2;
}
/** Largura típica (px) das passagens do chão: 25% mais estreitos dos cumes do chão livre. */
function corridorWidth(solid, w, h) {
  const free = new Uint8Array(w * h);
  for (let i = 0; i < free.length; i++) free[i] = solid[i] ? 0 : 1;
  // o chão que encosta na borda da imagem não conta (lá fora)
  const d = distance(free, w, h), v = [];
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, q = d[i];
    if (q < 2 || q < d[i - 1] || q < d[i + 1] || q < d[i - w] || q < d[i + w]) continue;
    v.push(q);
  }
  if (v.length < 40) return 0;
  v.sort((a, b) => a - b);
  return v[(v.length * 0.25) | 0] * 2;
}

// ------------------------------------------------------------------ V7: máscaras de parede
/** Planta: traços escuros → paredes (texto/pontos fora, faixas hachuradas fechadas, traços finos fora). */
function linesMask(lum, sat, w, h, thr, ppm) {
  const N = w * h;
  let m = new Uint8Array(N);
  for (let i = 0; i < N; i++) m[i] = lum[i] < thr && sat[i] < 0.45 ? 1 : 0;
  // texto, pontos da grade, símbolos pequenos: manchas soltas pequenas
  removeComponents(m, w, h, c => Math.max(c.x1 - c.x0, c.y1 - c.y0) < Math.max(3, 0.35 * ppm));
  // fecha: duas linhas de contorno (e a hachura/janela entre elas) viram uma faixa cheia
  const rc = Math.max(1, Math.round(0.12 * ppm));
  m = erode(dilate(m, w, h, rc), w, h, rc, true);
  // abre (raio ~4 cm): some com traços finos isolados
  const ro = Math.max(1, Math.round(0.04 * ppm));
  m = dilate(erode(m, w, h, ro), w, h, ro);
  const minLen = 0.8 * ppm, minArea = Math.max(10, (0.3 * ppm) ** 2);
  removeComponents(m, w, h, c => c.n < minArea || Math.max(c.x1 - c.x0, c.y1 - c.y0) < minLen);
  return { mask: m, voidFrac: 0 };
}
function boxBlur(src, w, h, r) {
  const N = w * h, tmp = new Float32Array(N), out = new Float32Array(N);
  const pre = new Float64Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w; pre[0] = 0;
    for (let x = 0; x < w; x++) pre[x + 1] = pre[x] + src[o + x];
    for (let x = 0; x < w; x++) { const a = Math.max(0, x - r), b = Math.min(w, x + r + 1); tmp[o + x] = (pre[b] - pre[a]) / (b - a); }
  }
  for (let x = 0; x < w; x++) {
    pre[0] = 0;
    for (let y = 0; y < h; y++) pre[y + 1] = pre[y] + tmp[y * w + x];
    for (let y = 0; y < h; y++) { const a = Math.max(0, y - r), b = Math.min(h, y + r + 1); out[y * w + x] = (pre[b] - pre[a]) / (b - a); }
  }
  return out;
}
/** k-médias simples (RGB) com sementes fixas: → [{ c:[r,g,b], share, rms }] */
function kmeans(pts, k, iters = 12) {
  const n = pts.length / 3; if (!n) return [];
  const C = [];
  // k-means++ determinístico: a 1ª é a média, as outras o ponto mais longe das já escolhidas
  let mr = 0, mg = 0, mb = 0; for (let i = 0; i < n; i++) { mr += pts[i * 3]; mg += pts[i * 3 + 1]; mb += pts[i * 3 + 2]; }
  C.push([mr / n, mg / n, mb / n]);
  const dmin = new Float32Array(n).fill(1e9);
  while (C.length < k) {
    const c = C[C.length - 1]; let far = -1, fd = -1;
    for (let i = 0; i < n; i++) { const d = (pts[i * 3] - c[0]) ** 2 + (pts[i * 3 + 1] - c[1]) ** 2 + (pts[i * 3 + 2] - c[2]) ** 2; if (d < dmin[i]) dmin[i] = d; if (dmin[i] > fd) { fd = dmin[i]; far = i; } }
    if (fd < 25) break;
    C.push([pts[far * 3], pts[far * 3 + 1], pts[far * 3 + 2]]);
  }
  const lab = new Uint8Array(n);
  for (let it = 0; it < iters; it++) {
    const acc = C.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      let bi = 0, bd = 1e12;
      for (let j = 0; j < C.length; j++) { const d = (pts[i * 3] - C[j][0]) ** 2 + (pts[i * 3 + 1] - C[j][1]) ** 2 + (pts[i * 3 + 2] - C[j][2]) ** 2; if (d < bd) { bd = d; bi = j; } }
      lab[i] = bi; const a = acc[bi]; a[0] += pts[i * 3]; a[1] += pts[i * 3 + 1]; a[2] += pts[i * 3 + 2]; a[3]++;
    }
    C.forEach((c, j) => { const a = acc[j]; if (a[3]) { c[0] = a[0] / a[3]; c[1] = a[1] / a[3]; c[2] = a[2] / a[3]; } });
  }
  const st = C.map(() => ({ n: 0, e: 0 }));
  for (let i = 0; i < n; i++) { const c = C[lab[i]]; st[lab[i]].n++; st[lab[i]].e += (pts[i * 3] - c[0]) ** 2 + (pts[i * 3 + 1] - c[1]) ** 2 + (pts[i * 3 + 2] - c[2]) ** 2; }
  return C.map((c, j) => ({ c, share: st[j].n / n, rms: st[j].n ? Math.sqrt(st[j].e / st[j].n) : 0 }));
}
/** Battlemap: vazio (paleta da borda, se não for terreno) + paredes desenhadas (faixas escuras compridas). */
function mapMask(img, w, h, ppm, opts) {
  const { R8, G8, B8, lum, transp } = img;
  const N = w * h;
  const rb = Math.max(1, Math.round(0.06 * ppm));
  const Rb = boxBlur(R8, w, h, rb), Gb = boxBlur(G8, w, h, rb), Bb = boxBlur(B8, w, h, rb), Lb = boxBlur(lum, w, h, rb);
  const Lbg = boxBlur(lum, w, h, Math.max(3, Math.round(0.9 * ppm)));
  const satB = i => { const mx = Math.max(Rb[i], Gb[i], Bb[i]), mn = Math.min(Rb[i], Gb[i], Bb[i]); return mx ? (mx - mn) / mx : 0; };
  // água (azul) — chão (vira água), nunca parede
  const water = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (Bb[i] > Rb[i] + 25 && Bb[i] > Gb[i] - 5 && satB(i) > 0.22) water[i] = 1;
  // paleta da borda (anel de 2% em volta)
  const bw = Math.max(2, Math.round(0.02 * Math.max(w, h)));
  const ring = []; let ringT = 0, ringN = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    if (x >= bw && x < w - bw && y >= bw && y < h - bw) continue;
    const i = y * w + x; ringN++;
    if (transp[i]) { ringT++; continue; }
    if (water[i]) continue;
    ring.push(Rb[i], Gb[i], Bb[i]);
  }
  const pal = kmeans(ring, 3).filter(p => p.share >= 0.12).map(p => ({ ...p, tol: clampN(p.rms * 2.2, 22, 48) }));
  pal.sort((a, b) => b.share - a.share);
  const dom = pal[0];
  const isGreen = p => p && p.c[1] > p.c[0] + 10 && p.c[1] > p.c[2] + 5 && (Math.max(...p.c) - Math.min(...p.c)) / Math.max(1, Math.max(...p.c)) > 0.18;
  let outside = opts.outside === 'wall' || opts.outside === 'floor' ? opts.outside : (ringT / Math.max(1, ringN) > 0.4 ? 'wall' : isGreen(dom) ? 'floor' : 'wall');
  const voidM = new Uint8Array(N);
  let nVoid = 0;
  if (outside === 'wall') {
    for (let i = 0; i < N; i++) {
      if (water[i]) continue;
      let v = transp[i] === 1;
      if (!v) for (const p of pal) { if ((Rb[i] - p.c[0]) ** 2 + (Gb[i] - p.c[1]) ** 2 + (Bb[i] - p.c[2]) ** 2 < p.tol * p.tol) { v = true; break; } }
      if (v) { voidM[i] = 1; nVoid++; }
    }
    // manchas pequenas da cor do fundo no meio do chão (sujeira, sombra) não são rocha
    const minA = 0.5 * ppm * ppm;
    removeComponents(voidM, w, h, c => !c.border && c.n < minA);
  }
  // paredes desenhadas: faixas mais escuras que a vizinhança (ou quase pretas), pouco saturadas
  let dk = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (voidM[i] || water[i]) continue;
    const L = Lb[i];
    if (L < 45 || (L < 112 && L < 0.76 * Lbg[i] && satB(i) < 0.6)) dk[i] = 1;
  }
  const ro = Math.max(1, Math.round(0.05 * ppm));
  dk = dilate(erode(dk, w, h, ro), w, h, ro);
  dk = erode(dilate(dk, w, h, ro), w, h, ro, true);
  {
    // fora: manchas curtas (< 1 m) e "gordas" (tapete, mesa escura, buraco): mais de 30% com distância > 35 cm
    const dd = distance(dk, w, h), fat = 0.35 * ppm, minLen = 1.0 * ppm;
    removeComponents(dk, w, h, c => Math.max(c.x1 - c.x0, c.y1 - c.y0) < minLen || (c.fat || 0) > c.n * 0.3, (c, p) => { if (dd[p] > fat) c.fat = (c.fat || 0) + 1; });
  }
  let solid = new Uint8Array(N);
  let wr = 0, wg = 0, wbb = 0, wn = 0;
  for (let i = 0; i < N; i++) { if (voidM[i] || dk[i]) solid[i] = 1; if (dk[i]) { wr += R8[i]; wg += G8[i]; wbb += B8[i]; wn++; } }
  // chão: passagens com menos de 0,5 m fecham; ilhas de chão pequenas (texto, legenda) viram rocha
  const ow = Math.max(1, Math.round(0.25 * ppm));
  let free = new Uint8Array(N);
  for (let i = 0; i < N; i++) free[i] = solid[i] ? 0 : 1;
  free = dilate(erode(free, w, h, ow), w, h, ow);
  removeComponents(free, w, h, c => c.n < 1.0 * ppm * ppm);
  for (let i = 0; i < N; i++) solid[i] = free[i] ? 0 : 1;
  // a água continua chão mesmo que a abertura a tenha engolido
  for (let i = 0; i < N; i++) if (water[i] && !voidM[i] && !dk[i]) solid[i] = 0;
  return { mask: solid, water, voidFrac: nVoid / N, outside, palette: pal.map(p => p.c.map(v => v | 0)), wallColor: wn ? [wr / wn | 0, wg / wn | 0, wbb / wn | 0] : null };
}
/** Percorre os componentes (4-vizinhos) de uma máscara: cb({ n, x0, y0, x1, y1, border, pix }) */
function forComponents(m, w, h, cb, perPixel) {
  const N = w * h, seen = new Uint8Array(N), stack = new Int32Array(N);
  for (let s = 0; s < N; s++) {
    if (!m[s] || seen[s]) continue;
    let sp = 0;
    const c = { n: 0, x0: w, y0: h, x1: 0, y1: 0, border: false, pix: [] };
    stack[sp++] = s; seen[s] = 1;
    while (sp) {
      const p = stack[--sp]; c.n++; c.pix.push(p);
      const x = p % w, y = (p / w) | 0;
      if (perPixel) perPixel(c, p);
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) c.border = true;
      if (x > 0 && m[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < w - 1 && m[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && m[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[sp++] = p - w; }
      if (y < h - 1 && m[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[sp++] = p + w; }
    }
    cb(c);
  }
}
/**
 * Contornos da máscara (fora da imagem conta como 1, então o chão que sai da imagem fecha na borda): laços de cantos
 * de pixel (seguimento de "rachaduras" entre pixel 1 e 0), com o lado 1 sempre à DIREITA (y para baixo). Só os
 * cantos onde a direção muda.
 */
function contours(m, w, h) {
  const W1 = w + 1;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 1 : m[y * w + x];
  // arestas dirigidas saindo de cada canto (no máximo 2): fim e direção (0 →, 1 ↓, 2 ←, 3 ↑)
  const outA = new Int32Array(W1 * (h + 1)).fill(-1), outB = new Int32Array(W1 * (h + 1)).fill(-1);
  const dirA = new Int8Array(W1 * (h + 1)), dirB = new Int8Array(W1 * (h + 1));
  const add = (x0, y0, x1, y1, d) => { const c = y0 * W1 + x0, e = y1 * W1 + x1; if (outA[c] < 0) { outA[c] = e; dirA[c] = d; } else { outB[c] = e; dirB[c] = d; } };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = m[y * w + x];
    // aresta de cima: pixel de baixo (x,y) e de cima (x,y-1); lado 1 à direita
    const up = at(x, y - 1);
    if (v && !up) add(x, y, x + 1, y, 0); else if (!v && up) add(x + 1, y, x, y, 2);
    const lf = at(x - 1, y);
    if (v && !lf) add(x, y + 1, x, y, 3); else if (!v && lf) add(x, y, x, y + 1, 1);
    if (y === h - 1 && !v) add(x, y + 1, x + 1, y + 1, 0); // de baixo: fora = 1 (abaixo), chão em cima
    if (x === w - 1 && !v) add(x + 1, y + 1, x + 1, y, 3);   // da direita: fora = 1
  }
  const loops = [];
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  for (let s = 0; s < outA.length; s++) {
    while (outA[s] >= 0 || outB[s] >= 0) {
      const pts = [];
      let c = s, prevD = -1;
      for (let guard = 0; guard < 4e6; guard++) {
        // escolhe a aresta: com duas, prefere virar à direita (1 fica conectado só pelos lados)
        let e, d;
        if (outA[c] >= 0 && outB[c] >= 0 && prevD >= 0) {
          const right = (prevD + 1) & 3;
          if (dirB[c] === right) { e = outB[c]; d = dirB[c]; outB[c] = -1; } else { e = outA[c]; d = dirA[c]; outA[c] = outB[c]; dirA[c] = dirB[c]; outB[c] = -1; }
        } else if (outA[c] >= 0) { e = outA[c]; d = dirA[c]; outA[c] = outB[c]; dirA[c] = dirB[c]; outB[c] = -1; }
        else if (outB[c] >= 0) { e = outB[c]; d = dirB[c]; outB[c] = -1; }
        else break;
        if (d !== prevD) pts.push([c % W1, (c / W1) | 0]);
        prevD = d; c = e;
        if (c === s) break;
      }
      if (pts.length >= 3) loops.push(pts);
    }
  }
  void DX; void DY;
  return loops;
}
/** RDP de laço fechado: corta no ponto mais longe do primeiro e simplifica as duas metades. */
function rdpClosed(pts, eps) {
  if (pts.length < 4) return pts;
  let far = 0, fd = -1;
  for (let k = 1; k < pts.length; k++) { const d = Math.hypot(pts[k][0] - pts[0][0], pts[k][1] - pts[0][1]); if (d > fd) { fd = d; far = k; } }
  const a = rdp(pts.slice(0, far + 1), eps), b = rdp([...pts.slice(far), pts[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}
/** Apaga (zera) os componentes em que drop(c) for verdadeiro. */
function removeComponents(m, w, h, drop, perPixel) {
  forComponents(m, w, h, c => { if (drop(c)) for (const p of c.pix) m[p] = 0; }, perPixel);
}

// ------------------------------------------------------------------ morfologia
function erode(m, w, h, r, edgeOn = false) {
  // mínimo separável: fica 1 só se a janela [−r, r] inteira for 1 (somas prefixadas). V7: edgeOn = fora da imagem
  // conta como 1 (o "fechar" não come as paredes encostadas na borda)
  const hz = new Uint8Array(m.length), o = new Uint8Array(m.length);
  const pre = new Int32Array(Math.max(w, h) + 1);
  for (let y = 0; y < h; y++) {
    pre[0] = 0; for (let x = 0; x < w; x++) pre[x + 1] = pre[x] + m[y * w + x];
    for (let x = 0; x < w; x++) {
      let x0 = x - r, x1 = x + r;
      if (x0 < 0 || x1 >= w) { if (!edgeOn) continue; x0 = Math.max(0, x0); x1 = Math.min(w - 1, x1); }
      hz[y * w + x] = pre[x1 + 1] - pre[x0] === x1 - x0 + 1 ? 1 : 0;
    }
  }
  for (let x = 0; x < w; x++) {
    pre[0] = 0; for (let y = 0; y < h; y++) pre[y + 1] = pre[y] + hz[y * w + x];
    for (let y = 0; y < h; y++) {
      let y0 = y - r, y1 = y + r;
      if (y0 < 0 || y1 >= h) { if (!edgeOn) continue; y0 = Math.max(0, y0); y1 = Math.min(h - 1, y1); }
      o[y * w + x] = pre[y1 + 1] - pre[y0] === y1 - y0 + 1 ? 1 : 0;
    }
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
    let s = { a: segs[i].a.slice(), b: segs[i].b.slice(), t: segs[i].t, c: !!segs[i].c };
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
        s = { a: [s.a[0] + u[0] * n0, s.a[1] + u[1] * n0], b: [s.a[0] + u[0] * n1, s.a[1] + u[1] * n1], t: (s.t + q.t) / 2, c: s.c && !!q.c };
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
