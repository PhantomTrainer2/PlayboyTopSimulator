// V7 (item 26, passo 1) / V9 (3.2e/f): grafo de ruas das cidades, para o trânsito (server/mods/cyberTraffic.js).
// Puro (o servidor importa): sem THREE, sem estado do mapa e sem aleatoriedade.
// Entrada: os trechos de rua que o gerador de cidade já calculou (city.js: { axis:'x'|'z', c, w, a, b, river? }).
// Saída (guardada em scene.traffic): { v: 2, nodes, edges, left? }
//   nodes = [x, z, grau, semáforo(0|1), fase(0|1), hx, hz]   hx = meia largura da rua do eixo Z que passa ali; hz = a do X
//   edges = [de, para, x0, z0, ux, uz, len, eixo(0 = x, 1 = z), avenida(0|1), largura]   (uma por faixa e sentido)
// Faixa à DIREITA do sentido, (-uz, ux); em Tóquio (`left`) à esquerda. Ruas de 10 m: uma faixa por sentido a 2,5 m do
// eixo; avenidas (> 12 m) duas (2,5 e 6 m); ruas estreitas podem ser mão única (hash das coordenadas, não gasta o
// sorteio do mapa). Só fica a maior parte fortemente conexa; se sobrar menos de 60% dos nós, tudo vira mão dupla.

const r2 = n => Math.round(n * 100) / 100;
const STUB = 16;              // ponta de rua mais curta que isto (toco sem saída depois do cruzamento) é cortada
const AVENUE_LANES = [2.5, 6];
export const CROSS_OUT = 2.7; // borda externa da faixa de pedestres, além da meia largura da rua cruzada
export const STOP_GAP = 0.4;

/** Comprimento e largura (m) de cada carro; conferido contra vehicles/cars.js (CAR_SPECS) no teste do grafo. */
export const CAR_DIMS = {
  sedan: [4.72, 1.84], hatch: [4.06, 1.77], sports: [4.45, 1.9], suv: [4.78, 1.94], pickup: [5.35, 1.92], van: [5.2, 1.98],
  police: [4.72, 1.84], taxi: [4.72, 1.84], motorcycle: [2.2, 0.8], bicycle: [1.8, 0.6], truck: [8.6, 2.6], cart: [5.6, 1.8], carriage: [7.2, 2.1],
  ship: [14, 4.5], skate: [0.9, 0.25], 'dump-truck': [8, 2.6], flatbed: [8, 2.5], firetruck: [8.6, 2.6],
};
/** Medidas de um veículo pela primitiva ('veh:sedan', 'mount:horse'…). */
export function dimsOf(primitive) {
  const p = String(primitive || '');
  if (p.startsWith('mount:')) return [2.4, 1.0];
  return CAR_DIMS[p.replace(/^veh:/, '')] || [4.72, 1.9];
}

/** Hash determinístico das coordenadas (0..1), para escolher mão única e fase do semáforo sem gastar o RNG do mapa. */
function hash01(a, b) {
  let h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return h - Math.floor(h);
}

/** Maior componente fortemente conexa (Tarjan sem recursão): conjunto de índices de nós. */
function largestScc(n, out) {
  const index = new Int32Array(n).fill(-1), low = new Int32Array(n), onStack = new Uint8Array(n), stack = [];
  let next = 0, best = [];
  for (let s = 0; s < n; s++) {
    if (index[s] >= 0 || !out[s].length) continue;
    const call = [[s, 0]];
    index[s] = low[s] = next++; stack.push(s); onStack[s] = 1;
    while (call.length) {
      const fr = call[call.length - 1], v = fr[0];
      if (fr[1] < out[v].length) {
        const w = out[v][fr[1]++];
        if (index[w] < 0) { index[w] = low[w] = next++; stack.push(w); onStack[w] = 1; call.push([w, 0]); }
        else if (onStack[w]) low[v] = Math.min(low[v], index[w]);
        continue;
      }
      call.pop();
      if (call.length) { const u = call[call.length - 1][0]; low[u] = Math.min(low[u], low[v]); }
      if (low[v] === index[v]) {
        const comp = [];
        for (;;) { const w = stack.pop(); onStack[w] = 0; comp.push(w); if (w === v) break; }
        if (comp.length > best.length) best = comp;
      }
    }
  }
  return new Set(best);
}

/** Corta os tocos, fica com a maior parte conexa e renumera. null se sobrar menos de `min` dos nós. */
function finishGraph(nodes, raw, min) {
  let edges = raw;
  for (let guard = 0; guard < 8; guard++) {
    const near = nodes.map(() => new Set());
    for (const e of edges) { near[e.f].add(e.t); near[e.t].add(e.f); }
    const kept = edges.filter(e => !((near[e.f].size === 1 || near[e.t].size === 1) && e.len < STUB));
    if (kept.length === edges.length || !kept.length) break;
    edges = kept;
  }
  const out = nodes.map(() => []), used = new Set();
  for (const e of edges) { out[e.f].push(e.t); used.add(e.f); used.add(e.t); }
  const keep = largestScc(nodes.length, out);
  if (keep.size < min * used.size) return null;
  edges = edges.filter(e => keep.has(e.f) && keep.has(e.t));
  const remap = new Map(), outNodes = [], near = new Map(), deg = new Map();
  for (const e of edges) for (const [a, b] of [[e.f, e.t], [e.t, e.f]]) {
    if (!near.has(a)) near.set(a, new Set());
    near.get(a).add(b); deg.set(a, (deg.get(a) || 0) + 1);
  }
  nodes.forEach((n, i) => {
    if (!near.has(i)) return;
    remap.set(i, outNodes.length);
    // semáforo: cruzamento com 3 ou mais ruas (braços contados depois da poda)
    outNodes.push([r2(n.x), r2(n.z), deg.get(i), near.get(i).size >= 3 ? 1 : 0, n.phase ?? (hash01(n.x, n.z) < 0.5 ? 0 : 1), r2(n.hx), r2(n.hz)]);
  });
  return { nodes: outNodes, edges: edges.map(e => [remap.get(e.f), remap.get(e.t), r2(e.x0), r2(e.z0), r2(e.ux), r2(e.uz), r2(e.len), e.axis, e.av ? 1 : 0, r2(e.w)]) };
}

/** Acrescenta o sentido que falta nas mãos únicas (a mesma distância do eixo, do outro lado). */
function twoWay(nodes, edges, left) {
  const have = new Set(edges.map(e => e.f + '>' + e.t));
  const add = [];
  for (const e of edges) {
    if (have.has(e.t + '>' + e.f)) continue;
    const A = nodes[e.f], B = nodes[e.t];
    const o = (e.x0 - A.x) * -e.uz + (e.z0 - A.z) * e.ux; // distância com sinal à direita do sentido
    const ux = -e.ux, uz = -e.uz;
    const k = left ? -Math.abs(o) : Math.abs(o);
    add.push({ ...e, f: e.t, t: e.f, ux, uz, x0: B.x - uz * k, z0: B.z + ux * k });
  }
  return edges.concat(add);
}

/** Constrói o grafo a partir dos trechos de rua. */
export function buildRoadGraph(segs, { left = false } = {}) {
  const roads = (segs || []).filter(s => s && !s.river && Number.isFinite(s.c) && Number.isFinite(s.a) && Number.isFinite(s.b));
  const xs = roads.filter(s => s.axis === 'x'), zs = roads.filter(s => s.axis === 'z');
  // nós: cruzamentos (x-trecho × z-trecho) e pontas de cada trecho
  const nodeAt = new Map(), nodes = [];
  const key = (x, z) => Math.round(x * 100) + ',' + Math.round(z * 100);
  const node = (x, z) => {
    const k = key(x, z);
    let i = nodeAt.get(k);
    if (i === undefined) { i = nodes.length; nodeAt.set(k, i); nodes.push({ x, z, hx: 0, hz: 0, i }); }
    return i;
  };
  for (const h of xs) for (const v of zs) {
    // h: z = h.c, x em [h.a, h.b]; v: x = v.c, z em [v.a, v.b]
    if (v.c >= h.a - 0.1 && v.c <= h.b + 0.1 && h.c >= v.a - 0.1 && h.c <= v.b + 0.1) node(v.c, h.c);
  }
  for (const h of xs) { node(h.a, h.c); node(h.b, h.c); }
  for (const v of zs) { node(v.c, v.a); node(v.c, v.b); }
  // nós sobre um trecho, em ordem ao longo dele
  const along = seg => {
    const isX = seg.axis === 'x';
    const pts = [];
    for (const n of nodes) {
      const onLine = isX ? Math.abs(n.z - seg.c) < 0.05 && n.x >= seg.a - 0.05 && n.x <= seg.b + 0.05 : Math.abs(n.x - seg.c) < 0.05 && n.z >= seg.a - 0.05 && n.z <= seg.b + 0.05;
      if (onLine) pts.push(n);
    }
    return pts.sort((p, q) => (isX ? p.x - q.x : p.z - q.z));
  };
  const raw = [];
  for (const seg of roads) {
    const pts = along(seg);
    const isX = seg.axis === 'x', w = seg.w || 10;
    for (const p of pts) { if (isX) p.hz = Math.max(p.hz, w / 2); else p.hx = Math.max(p.hx, w / 2); }
    if (pts.length < 2) continue;
    const avenue = w > 12;
    const offs = avenue ? AVENUE_LANES : [w / 4];
    const oneWay = !avenue && hash01(seg.c, seg.a) < 0.3;
    const oneWaySgn = hash01(seg.c * 3.1, seg.b) < 0.5 ? 1 : -1;
    for (let k = 0; k + 1 < pts.length; k++) {
      const p = pts[k], q = pts[k + 1];
      const len = isX ? q.x - p.x : q.z - p.z;
      if (len < 0.5) continue;
      for (const sgn of [1, -1]) {
        if (oneWay && sgn !== oneWaySgn) continue;
        const ux = isX ? sgn : 0, uz = isX ? 0 : sgn;
        const a = sgn > 0 ? p : q, b = sgn > 0 ? q : p;
        for (const o of offs) {
          const s = left ? -o : o;
          raw.push({ f: a.i, t: b.i, x0: a.x - uz * s, z0: a.z + ux * s, ux, uz, len, axis: isX ? 0 : 1, av: avenue, w });
        }
      }
    }
  }
  const g = finishGraph(nodes, raw, 0.6) || finishGraph(nodes, twoWay(nodes, raw, left), 0);
  return { v: 2, ...(left ? { left: 1 } : {}), nodes: g.nodes, edges: g.edges };
}

/** Nome antigo (V7): grafo de mão direita. */
export function buildCyberGraph(segs) { return buildRoadGraph(segs); }

/** Grafo salvo → v2. Um v2 é devolvido como veio; o v1 (só o cyberpunk) tinha as faixas do eixo X do lado errado. */
export function normalizeGraph(g) {
  if (!g?.nodes?.length || !g.edges?.length) return g || null;
  if (g.v === 2) return g;
  const nodes = g.nodes.map(n => ({ x: n[0], z: n[1], hx: 0, hz: 0, phase: n[4] ? 1 : 0 }));
  const raw = g.edges.map(e => {
    const [f, t, x0, z0, ux, uz, len, axis, av] = e, w = av ? 16 : 10;
    for (const i of [f, t]) { if (axis) nodes[i].hx = Math.max(nodes[i].hx, w / 2); else nodes[i].hz = Math.max(nodes[i].hz, w / 2); }
    return { f, t, x0, z0: axis ? z0 : 2 * nodes[f].z - z0, ux, uz, len, axis, av: !!av, w };
  });
  const out = finishGraph(nodes, raw, 0.6) || finishGraph(nodes, twoWay(nodes, raw, false), 0);
  return { ...g, v: 2, fly: 1, nodes: out.nodes, edges: out.edges };
}

// ------------------------------------------------------------------ geometria das faixas e das curvas
const YAW_RATE = 1.745;                        // rad/s: no máximo 10° por passo de 0,1 s
const TURN_SPEED = { S: 12, N: 3.5, F: 5, U: 2.5 }; // N = curva fechada (lado da mão), F = aberta, U = retorno
const LEG = 3.8, SAMPLES = 12;

/** Grafo v2 → estrutura de consulta (faixas, saídas, curvas em cache). */
export function roadNet(g) {
  const nodes = g.nodes;
  const edges = g.edges.map((e, i) => {
    const [f, t, x0, z0, ux, uz, len, axis, av, w] = e;
    const A = nodes[f];
    return { i, f, t, x0, z0, ux, uz, len, axis, av: !!av, w, o: (x0 - A[0]) * -uz + (z0 - A[1]) * ux };
  });
  const out = nodes.map(() => []);
  for (const e of edges) out[e.f].push(e.i);
  return { nodes, edges, out, left: !!g.left, moves: [], curves: new Map() };
}
/** Meia largura da rua cruzada no fim (ou no começo) da faixa. */
export const crossHalf = (net, e, atStart = false) => { const E = net.edges[e], n = net.nodes[atStart ? E.f : E.t]; return (E.axis ? n[6] : n[5]) || 0; };
/** Posição (ao longo da faixa) do centro de um carro parado antes da faixa de pedestres. */
export const stopS = (net, e, L) => net.edges[e].len - (crossHalf(net, e) + CROSS_OUT + STOP_GAP + L / 2);

function turnOf(net, e, n) {
  const a = net.edges[e], b = net.edges[n];
  const dot = a.ux * b.ux + a.uz * b.uz;
  if (dot > 0.5) return 'S';
  if (dot < -0.5) return 'U';
  const right = -a.uz * b.ux + a.ux * b.uz > 0;
  return right !== net.left ? 'N' : 'F';
}
/** Saídas permitidas ao fim da faixa `e`: [{ n, kind }]. Avenida: a de dentro segue ou vira para o lado oposto; a de
 *  fora segue ou vira para o lado da mão. Retorno só quando não há outra saída. */
export function movements(net, e) {
  if (net.moves[e]) return net.moves[e];
  const E = net.edges[e], inner = Math.abs(E.o) < 4;
  const all = net.out[E.t].map(n => ({ n, kind: turnOf(net, e, n) }));
  const fit = m => {
    const T = net.edges[m.n];
    if (E.av && !(m.kind === 'S' || m.kind === (inner ? 'F' : 'N'))) return false;
    if (!T.av) return true;
    const tInner = Math.abs(T.o) < 4;
    return m.kind === 'N' ? !tInner : m.kind === 'F' ? tInner : !E.av || tInner === inner;
  };
  let list = all.filter(m => m.kind !== 'U' && fit(m));
  if (!list.length) list = all.filter(m => m.kind !== 'U');
  if (!list.length) { list = all.filter(m => Math.abs(Math.abs(net.edges[m.n].o) - Math.abs(E.o)) < 0.1); if (!list.length) list = all; }
  return (net.moves[e] = list);
}

const bez = (p, t, k) => { const u = 1 - t; return u * u * u * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t * t * t * p[3][k]; };
const dbez = (p, t, k) => { const u = 1 - t; return 3 * (u * u * (p[1][k] - p[0][k]) + 2 * u * t * (p[2][k] - p[1][k]) + t * t * (p[3][k] - p[2][k])); };
const ddbez = (p, t, k) => 6 * ((1 - t) * (p[2][k] - 2 * p[1][k] + p[0][k]) + t * (p[3][k] - 2 * p[2][k] + p[1][k]));

/** Passagem da faixa `e` para a faixa `n`: { kind, rin, rout, len, vmax, ... }. Seguir reto na mesma linha não tem
 *  curva (len 0). rin = quanto antes do nó a curva começa; rout = quanto depois do nó ela termina. */
export function curveFor(net, e, n) {
  const key = e * 100000 + n;
  let c = net.curves.get(key);
  if (c) return c;
  const E = net.edges[e], N = net.edges[n];
  const kind = turnOf(net, e, n);
  const ax = E.x0 + E.ux * E.len, az = E.z0 + E.uz * E.len; // fim da faixa e, no nó
  const bx = N.x0, bz = N.z0;
  const shift = (bx - ax) * -E.uz + (bz - az) * E.ux;
  if (kind === 'S' && Math.abs(shift) < 0.1) { c = { e, n, kind, rin: 0, rout: 0, len: 0, vmax: TURN_SPEED.S }; net.curves.set(key, c); return c; }
  let rin, rout, legIn = 0, legOut = 0;
  if (kind === 'S') { rin = Math.min(7, E.len / 2); rout = Math.min(7, N.len / 2); }
  else if (kind === 'U') { rin = Math.min(Math.max(3, Math.abs(shift) / 2 + 0.5), E.len / 2); rout = Math.min(rin, N.len / 2); }
  else {
    // os eixos das duas faixas se encontram em C = fim(e) + dir(e)·tC = começo(n) + dir(n)·uC
    const tC = (bx - ax) * E.ux + (bz - az) * E.uz, uC = (ax - bx) * N.ux + (az - bz) * N.uz;
    const leg = Math.max(LEG, kind === 'F' ? crossHalf(net, e) + tC : 0, tC + 0.5, 0.5 - uC);
    rin = Math.max(0, Math.min(leg - tC, E.len / 2));
    rout = Math.max(0, Math.min(uC + leg, N.len / 2));
    legIn = rin + tC; legOut = rout - uC;
  }
  const p0 = [ax - E.ux * rin, az - E.uz * rin], p3 = [bx + N.ux * rout, bz + N.uz * rout];
  let h1, h2;
  if (kind === 'U') h1 = h2 = Math.max(1, (2 / 3) * Math.abs(shift));
  else if (kind !== 'S' && legIn > 0.5 && legOut > 0.5) { h1 = (2 / 3) * legIn; h2 = (2 / 3) * legOut; }
  else h1 = h2 = 0.4 * Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
  const p = [p0, [p0[0] + E.ux * h1, p0[1] + E.uz * h1], [p3[0] - N.ux * h2, p3[1] - N.uz * h2], p3];
  const pts = new Float64Array(SAMPLES * 2), cum = new Float64Array(SAMPLES);
  for (let i = 0; i < SAMPLES; i++) {
    const t = i / (SAMPLES - 1);
    pts[i * 2] = bez(p, t, 0); pts[i * 2 + 1] = bez(p, t, 1);
    if (i) cum[i] = cum[i - 1] + Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
  }
  let kmax = 1e-6;
  for (let i = 0; i <= 48; i++) {
    const t = i / 48, dx = dbez(p, t, 0), dz = dbez(p, t, 1), v = Math.hypot(dx, dz);
    if (v > 1e-6) kmax = Math.max(kmax, Math.abs(dx * ddbez(p, t, 1) - dz * ddbez(p, t, 0)) / (v * v * v));
  }
  c = { e, n, kind, rin, rout, len: cum[SAMPLES - 1], vmax: Math.min(TURN_SPEED[kind], YAW_RATE / kmax), p, pts, cum };
  net.curves.set(key, c);
  return c;
}
/** Ponto e direção a `u` metros do começo da curva (em `out` = { x, z, ux, uz }). */
export function curveAt(c, u, out) {
  const { pts, cum, p } = c;
  let k = 0;
  while (k < SAMPLES - 2 && cum[k + 1] < u) k++;
  const f = Math.max(0, Math.min(1, (u - cum[k]) / (cum[k + 1] - cum[k] || 1)));
  out.x = pts[k * 2] + (pts[k * 2 + 2] - pts[k * 2]) * f;
  out.z = pts[k * 2 + 1] + (pts[k * 2 + 3] - pts[k * 2 + 1]) * f;
  const t = (k + f) / (SAMPLES - 1);
  const dx = dbez(p, t, 0), dz = dbez(p, t, 1), d = Math.hypot(dx, dz) || 1;
  out.ux = dx / d; out.uz = dz / d;
  return out;
}

/** Duas caixas no chão (centro, direção, meio comprimento, meia largura) se sobrepõem? (eixos separadores) */
export function boxesOverlap(ax, az, aux, auz, ahl, ahw, bx, bz, bux, buz, bhl, bhw) {
  const dx = bx - ax, dz = bz - az;
  const c = Math.abs(aux * bux + auz * buz), s = Math.abs(aux * buz - auz * bux);
  return Math.abs(dx * aux + dz * auz) <= ahl + bhl * c + bhw * s
    && Math.abs(dz * aux - dx * auz) <= ahw + bhl * s + bhw * c
    && Math.abs(dx * bux + dz * buz) <= bhl + ahl * c + ahw * s
    && Math.abs(dz * bux - dx * buz) <= bhw + ahl * s + ahw * c;
}
/** Um veículo parado em (x, z), virado para (fx, fz), invade o corredor da faixa? Mesma regra no gerador e nos testes. */
export function inLane(E, x, z, fx, fz, L, W, half = 1.15) {
  const rx = x - E.x0, rz = z - E.z0;
  const lon = rx * E.ux + rz * E.uz, lat = rz * E.ux - rx * E.uz;
  const c = Math.abs(E.ux * fx + E.uz * fz), s = Math.abs(E.ux * fz - E.uz * fx);
  const extLon = (c * L + s * W) / 2, extLat = (s * L + c * W) / 2;
  return lon > -extLon && lon < E.len + extLon && Math.abs(lat) - extLat < half;
}
/** O veículo parado invade alguma faixa ou alguma curva de cruzamento? */
export function blocksTraffic(net, x, z, fx, fz, L, W) {
  const q = { x: 0, z: 0, ux: 0, uz: 0 };
  for (const E of net.edges) {
    if (inLane(E, x, z, fx, fz, L, W)) return true;
    if (Math.hypot(E.x0 + E.ux * E.len - x, E.z0 + E.uz * E.len - z) > 16 + L / 2) continue;
    for (const m of movements(net, E.i)) {
      const c = curveFor(net, E.i, m.n);
      if (!c.len) continue; // seguir reto já foi visto pelas faixas
      for (let u = 0; u <= c.len; u += 0.7) {
        curveAt(c, u, q);
        if (boxesOverlap(q.x, q.z, q.ux, q.uz, 2.9, 1.15, x, z, fx, fz, L / 2, W / 2)) return true;
      }
    }
  }
  return false;
}

// V9 (W3, pedestres): anéis das calçadas, para os pedestres visuais do cliente (public/js/mods/cyberPedestrians.js).
// Entrada: as quadras do mapa (city.js: { x0, x1, z0, z1 }, já sem as quadras 'gone'). Saída: um retângulo
// [x0, z0, x1, z1] por quadra, inset de 1,5 m da borda da quadra (dentro da calçada de 3 m, longe da pista e dos
// postes das esquinas). Quadra sem trecho útil (lados < 1 m depois do inset) não tem anel. Puro: sem aleatoriedade.
export const WALK_INSET = 1.5;
export function buildCyberWalks(blocks) {
  const out = [];
  for (const b of blocks || []) {
    if (!b || ![b.x0, b.x1, b.z0, b.z1].every(Number.isFinite)) continue;
    const x0 = b.x0 + WALK_INSET, x1 = b.x1 - WALK_INSET, z0 = b.z0 + WALK_INSET, z1 = b.z1 - WALK_INSET;
    if (x1 - x0 < 1 || z1 - z0 < 1) continue;
    out.push([r2(x0), r2(z0), r2(x1), r2(z1)]);
  }
  return out;
}
