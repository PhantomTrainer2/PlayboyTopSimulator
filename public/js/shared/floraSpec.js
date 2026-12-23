// V9 (4.2): contrato das zonas de cor e das misturas de flores (entidade 'terrain': grass.zones.<id> e grass.flowerMix).
// Puro (sem three nem DOM): usado pelo terreno (engine/floraZones.js), pelo anel da flora, pelo painel e pelos testes em Node.
//
//   zona = { o, n, off, s: 'all'|'circle'|'rect'|'poly'|'stroke', p: [[x,z]…] (mundo), r, w, d, a (graus), f (borda suave, m),
//            c1, c2, m (quanto da 2ª cor), sc (tamanho da mancha, m), k (força da cor), fl: FlowerMix|null }
//   FlowerMix = { mode: 'auto'|'none'|'mono'|'mix'|'species', sp: [ids], cols: ['#rrggbb'], dens (por m²), spread }
//
// Campo inválido é descartado sem erro (vale o padrão); zona sem forma utilizável vira null.

/** Modelos de cor do painel (c1 = cor principal, c2 = manchas). */
export const FLORA_PRESETS = [
  { id: 'irlandes', label: 'Verde-irlandês', c1: '#3f8f2e', c2: '#5fae3a' },
  { id: 'pradaria', label: 'Pradaria dourada', c1: '#b9963a', c2: '#8f8a35' },
  { id: 'outono', label: 'Outono', c1: '#a5662a', c2: '#7d7a2c' },
  { id: 'sombria', label: 'Relva sombria', c1: '#2c4030', c2: '#3a4a2a' },
  { id: 'primavera', label: 'Primavera', c1: '#6fbf3c', c2: '#9ad04a' },
  { id: 'savana', label: 'Savana seca', c1: '#b5a35a', c2: '#93863f' },
  { id: 'musgo', label: 'Musgo úmido', c1: '#4f7a2e', c2: '#35602c' },
  { id: 'geada', label: 'Geada', c1: '#6f9a8a', c2: '#9fb8a8' },
  { id: 'queimada', label: 'Terra queimada', c1: '#5a4a34', c2: '#6e6038' },
  { id: 'encantada', label: 'Encantada', c1: '#6a5aa8', c2: '#4a7a9a' },
];

export const ZONE_SHAPES = ['all', 'circle', 'rect', 'poly', 'stroke'];
export const MIX_MODES = ['auto', 'none', 'mono', 'mix', 'species'];
export const MIX_SPREADS = ['even', 'carpet', 'bands'];
export const MAX_ZONES = 24;
const MAX_POLY = 64, MAX_STROKE = 200, HUGE = 1e4;   // HUGE: "mapa inteiro" ao dividir (o terreno vai até 4096 m)

const num = (v, def, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def);
const hex = (v, def) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : def);
const r2 = v => Math.round(v * 100) / 100;
const list = (v, ok, max) => (Array.isArray(v) ? [...new Set(v.filter(ok))].slice(0, max) : []);
const point = q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]);

export function normMix(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return null;
  return {
    mode: MIX_MODES.includes(m.mode) ? m.mode : 'auto',
    sp: list(m.sp, s => typeof s === 'string' && /^[a-z][\w-]{0,31}$/i.test(s), 24),   // o catálogo é do anel: ids desconhecidos ele ignora
    cols: list(m.cols, c => hex(c, null) !== null, 12).map(c => c.toLowerCase()),
    dens: num(m.dens, 1.5, 0, 6),
    spread: MIX_SPREADS.includes(m.spread) ? m.spread : 'even',
  };
}

export function normZone(z) {
  if (!z || typeof z !== 'object' || Array.isArray(z) || !ZONE_SHAPES.includes(z.s)) return null;
  const s = z.s;
  let p = Array.isArray(z.p) ? z.p.filter(point).map(q => [r2(q[0]), r2(q[1])]) : [];
  if (s === 'all') p = [];
  else if (s === 'circle' || s === 'rect') p = p.slice(0, 1);
  else p = p.slice(0, s === 'poly' ? MAX_POLY : MAX_STROKE);
  if (s !== 'all' && p.length < (s === 'poly' ? 3 : 1)) return null;
  const c1 = hex(z.c1, '#4c7a31');
  return {
    o: num(z.o, 0, -1e6, 1e6),
    n: typeof z.n === 'string' ? z.n.slice(0, 40) : 'Zona',
    off: !!z.off,
    s, p,
    r: num(z.r, 6, 0.25, 500),
    w: num(z.w, 20, 0.5, 2000),
    d: num(z.d, 12, 0.5, 2000),
    a: num(z.a, 0, -3600, 3600) % 360,
    f: num(z.f, 3, 0, 20),
    c1,
    c2: hex(z.c2, c1),
    m: num(z.m, 0.35, 0, 1),
    sc: num(z.sc, 9, 0.5, 100),
    k: num(z.k, 1, 0, 1),
    fl: normMix(z.fl),
  };
}

/** Distância AO QUADRADO ponto–segmento (a raiz sai uma vez só por zona: a textura chama isto milhões de vezes). */
function segDist2(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
  let t = l > 1e-12 ? ((x - ax) * dx + (z - az) * dz) / l : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const u = x - ax - dx * t, v = z - az - dz * t;
  return u * u + v * v;
}

/** Cantos do retângulo (mundo). Mesmo giro de rotation.y do three: x' = c·lx + s·lz, z' = −s·lx + c·lz. */
function rectCorners(z) {
  const [cx, cz] = z.p[0], a = z.a * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), hw = z.w / 2, hd = z.d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => [cx + c * x + s * y, cz - s * x + c * y]);
}

/** Distância com sinal (m) da borda da zona JÁ NORMALIZADA: negativa dentro. */
export function zoneSDF(z, x, zz) {
  const p = z.p;
  if (z.s === 'all') return -1e9;
  if (z.s === 'circle') return Math.hypot(x - p[0][0], zz - p[0][1]) - z.r;
  if (z.s === 'rect') {
    const a = z.a * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), dx = x - p[0][0], dz = zz - p[0][1];
    const qx = Math.abs(c * dx - s * dz) - z.w / 2, qz = Math.abs(s * dx + c * dz) - z.d / 2;
    return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
  }
  if (z.s === 'stroke') {
    let best = p.length === 1 ? (x - p[0][0]) ** 2 + (zz - p[0][1]) ** 2 : Infinity;
    for (let i = 1; i < p.length; i++) { const d = segDist2(x, zz, p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]); if (d < best) best = d; }
    return Math.sqrt(best) - z.r;
  }
  let best = Infinity, inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const ax = p[j][0], az = p[j][1], bx = p[i][0], bz = p[i][1];
    const d = segDist2(x, zz, ax, az, bx, bz);
    if (d < best) best = d;
    if ((bz > zz) !== (az > zz) && x < bx + (ax - bx) * (zz - bz) / (az - bz)) inside = !inside;
  }
  return inside ? -Math.sqrt(best) : Math.sqrt(best);
}

/** Caixa [x0, z0, x1, z1] da forma (sem a borda suave); 'all' = infinita; null se a zona não vale. */
export function zoneRect(z) {
  if (!z || !ZONE_SHAPES.includes(z.s)) return null;
  if (z.s === 'all') return [-Infinity, -Infinity, Infinity, Infinity];
  const pts = z.s === 'rect' ? rectCorners(z) : z.p;
  const e = z.s === 'circle' || z.s === 'stroke' ? z.r : 0;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < z0) z0 = y; if (y > z1) z1 = y; }
  return [x0 - e, z0 - e, x1 + e, z1 + e];
}

/** Recorta o polígono pelo semiplano sign·lado ≥ 0 (Sutherland–Hodgman). */
function clip(poly, side, sign) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = side(a) * sign, db = side(b) * sign;
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  // cantos repetidos (linha passando num vértice) e arredondamento para 2 casas
  const res = [];
  for (const q of out) { const v = [r2(q[0]), r2(q[1])], u = res[res.length - 1]; if (!u || u[0] !== v[0] || u[1] !== v[1]) res.push(v); }
  if (res.length > 1 && res[0][0] === res[res.length - 1][0] && res[0][1] === res[res.length - 1][1]) res.pop();
  return res;
}
const polyArea = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };

/**
 * Divide a zona pela reta que passa em A e B ([x, z]) → [z1, z2] (lado esquerdo e direito de A→B), com as mesmas cores.
 * Forma cheia (mapa/círculo/retângulo/contorno) vira contorno; o pincel é cortado no 1º cruzamento (a união fica igual).
 * A reta não divide → [zona, null].
 */
export function splitZone(z, A, B) {
  const n = normZone(z);
  if (!n || !point(A) || !point(B)) return [n, null];
  const dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz);
  if (L < 1e-6) return [n, null];
  const side = q => (dx * (q[1] - A[1]) - dz * (q[0] - A[0])) / L;
  const two = (a, b) => [{ ...n, ...a }, { ...n, ...b, n: (n.n + ' 2').slice(0, 40) }];
  if (n.s === 'stroke') {
    for (let i = 1; i < n.p.length; i++) {
      const da = side(n.p[i - 1]), db = side(n.p[i]);
      if (!((da > 0 && db <= 0) || (da < 0 && db >= 0))) continue;
      const t = da / (da - db), a = n.p[i - 1], b = n.p[i], cut = [r2(a[0] + (b[0] - a[0]) * t), r2(a[1] + (b[1] - a[1]) * t)];
      const h = [...n.p.slice(0, i), cut], q = [cut, ...n.p.slice(i)];
      return da > 0 ? two({ p: h }, { p: q }) : two({ p: q }, { p: h });
    }
    return [n, null];
  }
  let poly;
  if (n.s === 'all') poly = [[-HUGE, -HUGE], [HUGE, -HUGE], [HUGE, HUGE], [-HUGE, HUGE]];
  else if (n.s === 'rect') poly = rectCorners(n);
  else if (n.s === 'circle') poly = Array.from({ length: 48 }, (_, i) => { const a = i / 48 * Math.PI * 2; return [n.p[0][0] + Math.cos(a) * n.r, n.p[0][1] + Math.sin(a) * n.r]; });
  else poly = n.p;
  const left = clip(poly, side, 1), right = clip(poly, side, -1);
  if (left.length < 3 || right.length < 3 || polyArea(left) < 0.01 || polyArea(right) < 0.01) return [n, null];
  return two({ s: 'poly', p: left.slice(0, MAX_POLY) }, { s: 'poly', p: right.slice(0, MAX_POLY) });
}
