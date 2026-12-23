// V9 (3.1): rota de NPC em volta de objetos e paredes. Puro (cliente, servidor e Node), sem alocar por quadro: é chamado
// UMA vez por decisão (garçom que vai sair, NPC que reagiu), nunca a cada quadro.
//   findRoute(grid, from, to, o)  → { pts: [[x, z]…], len, reached } | null     A* numa janela local de células
//   fleeRoute(grid, from, threat, o) → idem: o ponto alcançável mais longe da ameaça
//   along(R, s, out) → posição e rumo a s metros do começo          freeLen(grid, pts, o) → metros ainda livres
//   reachOf(grid, R, s, o, skip) → { lo, hi } até onde dá para andar  stepAlong(w, want, dt, vmax) → um quadro, sem salto
// grid = SegGrid só com o que bloqueia o passo (filtro s.move). o = { r, y, h, cell, half, goalR, startR, maxNodes, max }.
import { sweepCircle } from './geometry.js';

const SQ2 = Math.SQRT2;

function field(grid, cx, cz, H, o, ends = []) {
  const r = o.r ?? 0.25, y = o.y ?? 0, h = o.h ?? 1.7, cell = o.cell ?? 0.25;
  const x0 = cx - H, z0 = cz - H, n = Math.ceil(2 * H / cell) + 1, B = new Uint8Array(n * n);
  const segs = grid.near(cx - H, cz - H, cx + H, cz + H, r + 0.5, []).filter(s => s.move && !(s.top !== undefined && (s.top <= y + 0.05 || (s.bottom ?? 0) >= y + h)));
  for (const s of segs) {
    const R = (s.thickness || 0) / 2 + r + 0.02, ax = s.a[0], az = s.a[1], dx = s.b[0] - ax, dz = s.b[1] - az, l2 = dx * dx + dz * dz || 1e-9;
    const i0 = Math.max(0, Math.floor((Math.min(ax, s.b[0]) - R - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, s.b[0]) + R - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(az, s.b[1]) - R - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((Math.max(az, s.b[1]) + R - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ex = x0 + i * cell - ax, ez = z0 + j * cell - az, t = Math.min(1, Math.max(0, (ex * dx + ez * dz) / l2)), a = ex - dx * t, b = ez - dz * t;
      if (a * a + b * b < R * R) B[j * n + i] = 1;
    }
  }
  fillLoops(B, n, x0, z0, cell, segs, ends);
  const idx = p => { const i = Math.round((p[0] - x0) / cell), j = Math.round((p[1] - z0) / cell); return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i; };
  const nearFree = (k, R) => {
    if (k < 0 || !B[k]) return k;
    const ci = k % n, cj = (k / n) | 0, q = Math.ceil(R / cell); let b = -1, bd = q * q + 0.01;
    for (let j = -q; j <= q; j++) for (let i = -q; i <= q; i++) { const a = ci + i, c = cj + j, d = i * i + j * j; if (a >= 0 && c >= 0 && a < n && c < n && !B[c * n + a] && d < bd) { bd = d; b = c * n + a; } }
    return b;
  };
  return { B, n, x0, z0, cell, segs, r, y, h, idx, nearFree, at: k => [x0 + (k % n) * cell, z0 + ((k / n) | 0) * cell] };
}

/** V9 (3.1): miolo de móvel grande não é chão. Preenche os contornos fechados (mesmo id, sem espessura); sem isso o
 *  destino caía num bolso isolado dentro da mesa. Não preenche contorno cortado pela janela nem o que contém origem E destino. */
function fillLoops(B, n, x0, z0, cell, segs, ends) {
  const loops = new Map();
  for (const s of segs) if (!s.thickness && s.id) (loops.get(s.id) || loops.set(s.id, []).get(s.id)).push(s);
  for (const l of loops.values()) {
    if (l.length < 3) continue;
    const seen = new Map();
    for (const s of l) for (const p of [s.a, s.b]) { const k = p[0].toFixed(3) + ',' + p[1].toFixed(3); seen.set(k, (seen.get(k) || 0) + 1); }
    if ([...seen.values()].some(v => v % 2)) continue;
    const inside = (x, z) => { let odd = false; for (const s of l) if ((s.a[1] > z) !== (s.b[1] > z) && x < s.a[0] + (z - s.a[1]) / (s.b[1] - s.a[1]) * (s.b[0] - s.a[0])) odd = !odd; return odd; };
    if (ends.length > 1 && ends.every(p => inside(p[0], p[1]))) continue;
    const xs = l.map(s => s.a[0]), zs = l.map(s => s.a[1]);
    const i0 = Math.max(0, Math.ceil((Math.min(...xs) - x0) / cell)), i1 = Math.min(n - 1, Math.floor((Math.max(...xs) - x0) / cell));
    const j0 = Math.max(0, Math.ceil((Math.min(...zs) - z0) / cell)), j1 = Math.min(n - 1, Math.floor((Math.max(...zs) - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!B[j * n + i] && inside(x0 + i * cell, z0 + j * cell)) B[j * n + i] = 1;
  }
}

/** Busca: h(k) = estimativa (0 = inundação), done(k, g) = para aqui. Devolve { par, g, end, seen }. */
function search(F, S, hf, stop, maxG, maxNodes, extra = null) {
  const { B, n } = F, g = new Float32Array(n * n).fill(1e9), par = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n), heap = [], hv = [], seen = [];
  const push = (k, f) => { let i = heap.length; heap.push(k); hv.push(f); while (i) { const p = (i - 1) >> 1; if (hv[p] <= f) break; heap[i] = heap[p]; hv[i] = hv[p]; i = p; } heap[i] = k; hv[i] = f; };
  const pop = () => { const k = heap[0], lk = heap.pop(), lf = hv.pop(), m = heap.length; if (m) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && hv[c + 1] < hv[c]) c++; if (hv[c] >= lf) break; heap[i] = heap[c]; hv[i] = hv[c]; i = c; } heap[i] = lk; hv[i] = lf; } return k; };
  g[S] = 0; push(S, hf(S)); let end = -1;
  while (heap.length && seen.length < maxNodes) {
    const k = pop(); if (done[k]) continue; done[k] = 1; seen.push(k);
    if (stop(k)) { end = k; break; }
    const ci = k % n, cj = (k / n) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const a = ci + di, c = cj + dj; if (a < 0 || c < 0 || a >= n || c >= n) continue;
      const q = c * n + a; if (B[q] || done[q] || (di && dj && (B[cj * n + a] || B[c * n + ci]))) continue; // sem cortar quina
      const ng = g[k] + (di && dj ? SQ2 : 1) + (extra ? extra(q) : 0); if (ng < g[q] && ng <= maxG) { g[q] = ng; par[q] = k; push(q, ng + hf(q)); }
    }
  }
  return { par, g, end, seen };
}

/** Caminho de células → polilinha com o maior trecho reto livre a cada passo. null se algum trecho encostar em algo. */
function pull(F, par, end, from, reached) {
  const raw = []; for (let k = end; k >= 0; k = par[k]) raw.push(F.at(k)); raw.reverse();
  const free = (a, b) => !sweepCircle(a[0], a[1], b[0], b[1], F.r, F.segs, F.y, F.y + F.h).blocked;
  const pts = [[from[0], from[1]]], first = raw[0], off = Math.hypot(first[0] - from[0], first[1] - from[1]);
  if (off > F.cell) pts.push(first); else raw[0] = pts[0]; // saiu de dentro de um móvel (cadeira, balcão): 1º trecho até a célula livre
  let c = 0; while (c < raw.length - 1) { let e = raw.length - 1; while (e > c + 1 && !free(raw[c], raw[e])) e--; if (e === c + 1 && c && !free(raw[c], raw[e])) return null; pts.push(raw[e]); c = e; }
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { pts, len, reached };
}

export function findRoute(grid, from, to, o = {}) {
  const span = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1])) / 2, H = Math.max(5, span + 4); if (H > (o.half ?? 14)) return null;
  const F = field(grid, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, H, o, [from, to]), { n } = F;
  const S = F.nearFree(F.idx(from), o.startR ?? 0.9), G = F.nearFree(F.idx(to), o.goalR ?? 0.75); if (S < 0 || G < 0) return null;
  const gi = G % n, gj = (G / n) | 0, hf = k => { const a = Math.abs(k % n - gi), b = Math.abs(((k / n) | 0) - gj); return Math.max(a, b) + (SQ2 - 1) * Math.min(a, b); };
  const R = search(F, S, hf, k => k === G, 1e8, o.maxNodes ?? 6000); if (R.end < 0) return null;
  return pull(F, R.par, R.end, from, true);
}

export function fleeRoute(grid, from, threat, o = {}) {
  const max = o.max ?? 12, cell = o.cell ?? (max > 12 ? 0.45 : 0.35), F = field(grid, from[0], from[1], max + 1, { ...o, cell });
  const S = F.nearFree(F.idx(from), o.startR ?? 0.9); if (S < 0) return null;
  const dT = k => { const p = F.at(k); return Math.hypot(p[0] - threat[0], p[1] - threat[1]); };
  const d0 = dT(S) - 0.1, R = search(F, S, () => 0, () => false, max / cell, o.maxNodes ?? 6000, k => { const d = dT(k); return d < 1.6 && d < d0 ? 6 : 0; }); // não passa rente à ameaça
  let best = S, bs = -1e9; for (const k of R.seen) { const s = dT(k) - R.g[k] * cell * 0.15; if (s > bs) { bs = s; best = k; } }
  const out = best === S ? null : pull(F, R.par, best, from, false);
  return out && out.len >= (o.min ?? 1.5) ? out : null;
}

/** Posição a s metros do começo: out = { x, z, heading (atan2(dz, dx) = facing do token), i, k, end }. */
export function along(R, s, out = {}) {
  const P = R.pts; let d = Math.max(0, s);
  for (let i = 1; i < P.length; i++) {
    const ax = P[i - 1][0], az = P[i - 1][1], dx = P[i][0] - ax, dz = P[i][1] - az, l = Math.hypot(dx, dz);
    if (d <= l || i === P.length - 1) { const k = l ? Math.min(1, d / l) : 1; out.x = ax + dx * k; out.z = az + dz * k; out.heading = Math.atan2(dz, dx); out.i = i; out.k = k; out.end = i === P.length - 1 && d >= l; return out; }
    d -= l;
  }
  out.x = P[0][0]; out.z = P[0][1]; out.heading = 0; out.i = 0; out.k = 1; out.end = true; return out;
}

/** Quantos metros do caminho seguem livres (objeto ou carro movido depois do cálculo); Infinity = todo. skip = nº do 1º trecho a conferir. */
export function freeLen(grid, pts, o = {}, skip = 1) {
  const r = o.r ?? 0.25, y = o.y ?? 0, h = o.h ?? 1.7, list = o.list || []; let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (i >= skip) {
      const S = grid.near(a[0], a[1], b[0], b[1], r + 0.5, list), hit = k => sweepCircle(a[0], a[1], a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, r - 0.02, S, y, y + h).blocked;
      if (hit(1)) { let lo = 0, hi = 1; while ((hi - lo) * l > 0.02) { const k = (lo + hi) / 2; if (hit(k)) hi = k; else lo = k; } return d + lo * l; } // sweepCircle desliza: o ponto do toque sai por bisseção
    }
    d += l;
  }
  return Infinity;
}

const cut = (P, a, b) => { // pedaço da polilinha entre a e b metros
  const out = []; let d = 0; const at = (i, s) => { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]), k = l ? (s - d) / l : 0; return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * k, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * k]; };
  for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]), e = d + l; if (e > a && !out.length) out.push(at(i, a)); if (out.length) { if (e >= b - 1e-6) { out.push(at(i, Math.min(b, e))); return out; } out.push([P[i][0], P[i][1]]); } d = e; }
  return out;
};
/** Quem está a s metros do começo pode ir de lo a hi sem encostar em nada (caixa posta na frente OU atrás). skip = metros do começo que não contam (saída do balcão). */
export function reachOf(grid, R, s, o = {}, skip = 0, out = {}) {
  const a = Math.max(s, skip), f = a < R.len - 1e-3 ? freeLen(grid, cut(R.pts, a, R.len), o) : Infinity, b = s > skip + 1e-3 ? freeLen(grid, cut(R.pts, skip, s).reverse(), o) : Infinity;
  out.hi = f === Infinity ? R.len : Math.max(s, a + f - 0.05); out.lo = b === Infinity ? 0 : Math.min(s, s - b + 0.05); return out;
}
/** Um quadro: leva w.s até `want` sem sair de [w.lo, w.hi] nem passar de vmax; w.m soma os metros andados (fase da passada). Devolve o avanço com sinal. */
export function stepAlong(w, want, dt, vmax) {
  const d = Math.max(-vmax * dt, Math.min(vmax * dt, Math.min(w.hi, Math.max(w.lo, want)) - w.s)); w.s += d; w.m += Math.abs(d); return d;
}

/** SegGrid da física do cliente (engine/physics.js near) com a assinatura da grade. */
export const gridOf = physics => ({ near: (x0, z0, x1, z1, pad = 0, out = []) => physics.near((x0 + x1) / 2, (z0 + z1) / 2, Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) / 2 + pad, out) });

/** Ida de `len` metros a v m/s, com rampa de `a` s para sair e parar: { T: duração, at: t → metros }. */
export function trip(len, v, a = 0.35) {
  a = Math.min(a, len / v); const T = len / v + a;
  return { T, at: t => (t <= 0 ? 0 : t >= T ? len : t < a ? v * t * t / (2 * a) : t < T - a ? v * (t - a / 2) : len - v * (T - t) * (T - t) / (2 * a)) };
}
