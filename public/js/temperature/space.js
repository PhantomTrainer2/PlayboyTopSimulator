// V5 (pacote O) — espaço da temperatura (puro: servidor e cliente). Grade de "ar" por andar: células de 0,5 m e
// ARESTAS bloqueadas onde uma parede/porta fechada/janela fechada corta a linha entre os centros de duas células
// (vãos de porta continuam abertos mesmo estreitos). Com ela:
//   - cômodos = componentes conexos (fechado = não encosta na borda da grade, que fica bem fora das construções);
//   - campo de cada fonte (fogueira, lareira, ar-condicionado, aquecedor) = distância pelo caminho que contorna as
//     paredes (Dijkstra 8 vizinhos, sem cortar quina), limitada ao raio. Porta fechada = só aquele cômodo; aberta e
//     o raio passa do cômodo = vaza para o lado de lá.
// Telhados: props com `roof` + `footprint` (geradores) cobrem quem está dentro da projeção.
// Custo: grade refeita só quando a estrutura muda (assinatura barata), campos em cache por fonte.

const LEVEL_H = 3;
export const CELL = 0.5;
const MAX_CELLS = 1_400_000;

/** Andar pela altura (y dos pés). */
export const levelOfY = y => Math.max(0, Math.floor((Number(y) || 0) / LEVEL_H + 0.25));

const isStruct = e => e && (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window');
const stCode = s => (s === 'open' ? 1 : s === 'closed' ? 2 : s === 'locked' ? 3 : s === 'destroyed' ? 4 : s === 'broken' ? 5 : 0);

/** Recolhe o que importa da cena numa passada só. → { walls, doors, windows, roofs, sig, bbox } */
export function scanStructure(entities) {
  const walls = [], doors = [], windows = [], roofs = [];
  let h = 7, n = 0;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const mix = v => { h = (Math.imul(h, 31) + (Math.round(v * 100) | 0)) | 0; };
  for (const id in entities) {
    const e = entities[id];
    if (isStruct(e)) {
      if (!Array.isArray(e.a) || !Array.isArray(e.b)) continue;
      (e.kind === 'wall' ? walls : e.kind === 'door' ? doors : windows).push(e);
      n++;
      mix(e.a[0]); mix(e.a[1]); mix(e.b[0]); mix(e.b[1]); mix(e.bottom || 0); mix(stCode(e.state)); mix(e.open ? 1 : 0); mix(e.height ?? 3);
      x0 = Math.min(x0, e.a[0], e.b[0]); x1 = Math.max(x1, e.a[0], e.b[0]);
      z0 = Math.min(z0, e.a[1], e.b[1]); z1 = Math.max(z1, e.a[1], e.b[1]);
    } else if (e && e.kind === 'prop' && e.roof && e.footprint && !e.wreck) roofs.push(e);
  }
  return { walls, doors, windows, roofs, sig: `${n}:${h}`, bbox: n ? { x0, z0, x1, z1 } : null };
}

/** Coberto por telhado (pegada do gerador)? */
export function roofOver(roofs, x, y, z) {
  for (const r of roofs) {
    const f = r.footprint;
    if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ && y >= (f.bottom ?? 0) - 0.6 && y <= (f.top ?? 99) - 0.3) return true;
  }
  return false;
}

/** Segmentos que bloqueiam o ar num andar (paredes sem os vãos + portas/janelas fechadas). */
export function airSegments(S, level) {
  const y0 = level * LEVEL_H, ya = y0 + 0.3, yb = y0 + 1.9;
  const over = (b, t) => b < yb && t > ya;
  const out = [];
  // vãos por parede (portas/janelas encaixadas): índice espacial simples
  const ops = [...S.doors, ...S.windows];
  const CS = 4, grid = new Map();
  for (const o of ops) {
    const cx0 = Math.floor(Math.min(o.a[0], o.b[0]) / CS), cx1 = Math.floor(Math.max(o.a[0], o.b[0]) / CS);
    const cz0 = Math.floor(Math.min(o.a[1], o.b[1]) / CS), cz1 = Math.floor(Math.max(o.a[1], o.b[1]) / CS);
    for (let i = cx0; i <= cx1; i++) for (let j = cz0; j <= cz1; j++) { const k = i + ',' + j; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(o); }
  }
  for (const w of S.walls) {
    if (w.state === 'destroyed' || w.state === 'open') continue;
    const wb = w.bottom || 0, wt = wb + (w.height ?? 3);
    if (!over(wb, wt)) continue;
    const ax = w.a[0], az = w.a[1], len = Math.hypot(w.b[0] - ax, w.b[1] - az);
    if (len < 0.05) continue;
    const ux = (w.b[0] - ax) / len, uz = (w.b[1] - az) / len;
    const tol = Math.max(0.15, (w.thickness ?? 0.2) / 2 + 0.1);
    const cuts = [];
    const seen = new Set();
    const cx0 = Math.floor((Math.min(ax, w.b[0]) - tol) / CS), cx1 = Math.floor((Math.max(ax, w.b[0]) + tol) / CS);
    const cz0 = Math.floor((Math.min(az, w.b[1]) - tol) / CS), cz1 = Math.floor((Math.max(az, w.b[1]) + tol) / CS);
    for (let i = cx0; i <= cx1; i++) for (let j = cz0; j <= cz1; j++) for (const o of grid.get(i + ',' + j) || []) {
      if (seen.has(o)) continue;
      seen.add(o);
      const perp = p => (p[0] - ax) * -uz + (p[1] - az) * ux;
      if (Math.abs(perp(o.a)) > tol || Math.abs(perp(o.b)) > tol) continue;
      const eb = o.bottom || 0;
      const ob = o.kind === 'door' ? eb : eb + (o.sill ?? 0.9), ot = o.kind === 'door' ? eb + (o.height ?? 2.2) : eb + (o.sill ?? 0.9) + (o.height ?? 1.2);
      if (ob >= wt - 0.05 || ot <= wb + 0.05) continue; // vão de outro andar
      let t0 = (o.a[0] - ax) * ux + (o.a[1] - az) * uz, t1 = (o.b[0] - ax) * ux + (o.b[1] - az) * uz;
      if (t0 > t1) [t0, t1] = [t1, t0];
      t0 = Math.max(0, t0); t1 = Math.min(len, t1);
      if (t1 - t0 > 0.05) cuts.push([t0, t1]);
    }
    cuts.sort((p, q) => p[0] - q[0]);
    let cur = 0;
    const at = t => [ax + ux * t, az + uz * t];
    for (const [t0, t1] of cuts) { if (t0 - cur > 0.02) out.push([...at(cur), ...at(t0)]); cur = Math.max(cur, t1); }
    if (len - cur > 0.02) out.push([...at(cur), ...at(len)]);
  }
  for (const d of S.doors) {
    if (!(d.state === 'closed' || d.state === 'locked')) continue;
    const b = d.bottom || 0;
    if (!over(b, b + (d.height ?? 2.2))) continue;
    out.push([d.a[0], d.a[1], d.b[0], d.b[1]]);
  }
  for (const wn of S.windows) {
    if (wn.open || wn.state === 'open' || wn.state === 'broken' || wn.state === 'destroyed') continue;
    const b = (wn.bottom || 0) + (wn.sill ?? 0.9);
    if (!over(Math.min(b, ya + 0.1), b + (wn.height ?? 1.2))) continue;
    out.push([wn.a[0], wn.a[1], wn.b[0], wn.b[1]]);
  }
  return out;
}

/** Grade de ar de um andar. area = { x0, z0, x1, z1 } (m). */
export class AirGrid {
  constructor(segs, area) {
    let c = CELL;
    const W = area.x1 - area.x0, D = area.z1 - area.z0;
    while ((W / c) * (D / c) > MAX_CELLS) c *= 1.25;
    this.c = c;
    this.x0 = area.x0 + 0.0137; this.z0 = area.z0 + 0.0219; // fora do alinhamento exato com paredes "redondas"
    this.nx = Math.max(2, Math.ceil(W / c)); this.nz = Math.max(2, Math.ceil(D / c));
    const N = this.nx * this.nz;
    this.hb = new Uint8Array(N); // aresta (i,j)–(i+1,j) bloqueada
    this.vb = new Uint8Array(N); // aresta (i,j)–(i,j+1) bloqueada
    for (const s of segs) this._mark(s);
    this.labels = null; this.comps = null;
  }
  _mark([ax, az, bx, bz]) {
    // estende 6 cm nas pontas: quinas sem fresta
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-4) return;
    const ex = (bx - ax) / L * 0.06, ez = (bz - az) / L * 0.06;
    ax -= ex; az -= ez; bx += ex; bz += ez;
    const { c, x0, z0, nx, nz, hb, vb } = this;
    // arestas horizontais: linha z = centro da fileira j
    if (Math.abs(bz - az) > 1e-9) {
      const ja = Math.ceil((Math.min(az, bz) - z0) / c - 0.5), jb = Math.floor((Math.max(az, bz) - z0) / c - 0.5);
      for (let j = Math.max(0, ja); j <= Math.min(nz - 1, jb); j++) {
        const zc = z0 + (j + 0.5) * c;
        const x = ax + (zc - az) * (bx - ax) / (bz - az);
        const i = Math.floor((x - x0) / c - 0.5);
        if (i >= 0 && i < nx - 1) hb[j * nx + i] = 1;
      }
    }
    if (Math.abs(bx - ax) > 1e-9) {
      const ia = Math.ceil((Math.min(ax, bx) - x0) / c - 0.5), ib = Math.floor((Math.max(ax, bx) - x0) / c - 0.5);
      for (let i = Math.max(0, ia); i <= Math.min(nx - 1, ib); i++) {
        const xc = x0 + (i + 0.5) * c;
        const z = az + (xc - ax) * (bz - az) / (bx - ax);
        const j = Math.floor((z - z0) / c - 0.5);
        if (j >= 0 && j < nz - 1) vb[j * nx + i] = 1;
      }
    }
  }
  cellOf(x, z) {
    const i = Math.floor((x - this.x0) / this.c), j = Math.floor((z - this.z0) / this.c);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return -1;
    return j * this.nx + i;
  }
  /** Pode passar da célula k para o vizinho (di,dj ∈ {−1,0,1}, ortogonal)? */
  open(k, di, dj) {
    const nx = this.nx, i = k % nx, j = (k - i) / nx;
    if (di === 1) return i < nx - 1 && !this.hb[k];
    if (di === -1) return i > 0 && !this.hb[k - 1];
    if (dj === 1) return j < this.nz - 1 && !this.vb[k];
    return j > 0 && !this.vb[k - nx];
  }
  /** Componentes conexos (cômodos). comps[label] = { area (m²), border (encosta na borda = ao ar livre) } */
  label() {
    if (this.labels) return this.labels;
    const { nx, nz } = this, N = nx * nz;
    const lab = new Int32Array(N).fill(-1);
    const comps = [];
    const q = new Int32Array(N);
    for (let s = 0; s < N; s++) {
      if (lab[s] >= 0) continue;
      const id = comps.length;
      let head = 0, tail = 0, n = 0, border = false;
      q[tail++] = s; lab[s] = id;
      while (head < tail) {
        const k = q[head++]; n++;
        const i = k % nx, j = (k - i) / nx;
        if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1) border = true;
        if (i < nx - 1 && !this.hb[k] && lab[k + 1] < 0) { lab[k + 1] = id; q[tail++] = k + 1; }
        if (i > 0 && !this.hb[k - 1] && lab[k - 1] < 0) { lab[k - 1] = id; q[tail++] = k - 1; }
        if (j < nz - 1 && !this.vb[k] && lab[k + nx] < 0) { lab[k + nx] = id; q[tail++] = k + nx; }
        if (j > 0 && !this.vb[k - nx] && lab[k - nx] < 0) { lab[k - nx] = id; q[tail++] = k - nx; }
      }
      comps.push({ area: n * this.c * this.c, border });
    }
    this.labels = lab; this.comps = comps;
    return lab;
  }
  /** Cômodo do ponto: { id, area, closed } (closed = cercado por paredes/portas fechadas). */
  roomAt(x, z) {
    const k = this.cellOf(x, z);
    if (k < 0) return { id: -1, area: Infinity, closed: false };
    const lab = this.label();
    const c = this.comps[lab[k]];
    return { id: lab[k], area: c.area, closed: !c.border && c.area < 6000 };
  }
  /**
   * Campo de distância a partir de (x,z) pelo caminho que contorna paredes, até R metros.
   * → { i0, j0, w, h, d: Float32Array } (Infinity = não alcança)
   */
  field(x, z, R) {
    const c = this.c, nx = this.nx, nz = this.nz;
    const k0 = this.cellOf(x, z);
    const r = Math.ceil(R / c) + 1;
    const ci = Math.floor((x - this.x0) / c), cj = Math.floor((z - this.z0) / c);
    const i0 = Math.max(0, ci - r), j0 = Math.max(0, cj - r), i1 = Math.min(nx - 1, ci + r), j1 = Math.min(nz - 1, cj + r);
    const w = i1 - i0 + 1, h = j1 - j0 + 1;
    const d = new Float32Array(Math.max(1, w * h)).fill(Infinity);
    const out = { i0, j0, w, h, d, c };
    if (k0 < 0 || w <= 0 || h <= 0) return out;
    // Dijkstra com fila binária tipada (sem alocar por passo)
    const cap = w * h * 4 + 16;
    const hk = new Int32Array(cap), hd = new Float32Array(cap);
    let hn = 0;
    const push = (k, dist) => {
      if (hn >= cap) return;
      let n = hn++;
      while (n > 0) { const p = (n - 1) >> 1; if (hd[p] <= dist) break; hk[n] = hk[p]; hd[n] = hd[p]; n = p; }
      hk[n] = k; hd[n] = dist;
    };
    let popK = 0, popD = 0;
    const pop = () => {
      popK = hk[0]; popD = hd[0];
      const lk = hk[--hn], ld = hd[hn];
      let n = 0;
      for (;;) {
        const a = 2 * n + 1, b = a + 1;
        let m = -1, md = ld;
        if (a < hn && hd[a] < md) { m = a; md = hd[a]; }
        if (b < hn && hd[b] < md) { m = b; md = hd[b]; }
        if (m < 0) break;
        hk[n] = hk[m]; hd[n] = hd[m]; n = m;
      }
      hk[n] = lk; hd[n] = ld;
    };
    const loc = k => { const i = k % nx, j = (k - i) / nx; return (j - j0) * w + (i - i0); };
    // distância do ponto ao centro da célula inicial
    const sx = this.x0 + ((k0 % nx) + 0.5) * c, sz = this.z0 + (((k0 - (k0 % nx)) / nx) + 0.5) * c;
    const d0 = Math.hypot(sx - x, sz - z);
    d[loc(k0)] = d0;
    push(k0, d0);
    const RD = Math.SQRT2 * c;
    while (hn > 0) {
      pop();
      const k = popK, dist = popD;
      if (dist > d[loc(k)] + 1e-4 || dist > R) continue;
      const step = (nk, cost) => {
        const ni = nk % nx, nj = (nk - ni) / nx;
        if (ni < i0 || ni > i1 || nj < j0 || nj > j1) return;
        const L = loc(nk), nd = dist + cost;
        if (nd < d[L]) { d[L] = nd; push(nk, nd); }
      };
      const oE = this.open(k, 1, 0), oW = this.open(k, -1, 0), oN = this.open(k, 0, 1), oS = this.open(k, 0, -1);
      if (oE) step(k + 1, c);
      if (oW) step(k - 1, c);
      if (oN) step(k + nx, c);
      if (oS) step(k - nx, c);
      // diagonais: só se os dois caminhos em L estão livres (não corta quina de parede)
      if (oE && oN && this.open(k + 1, 0, 1) && this.open(k + nx, 1, 0)) step(k + nx + 1, RD);
      if (oW && oN && this.open(k - 1, 0, 1) && this.open(k + nx, -1, 0)) step(k + nx - 1, RD);
      if (oE && oS && this.open(k + 1, 0, -1) && this.open(k - nx, 1, 0)) step(k - nx + 1, RD);
      if (oW && oS && this.open(k - 1, 0, -1) && this.open(k - nx, -1, 0)) step(k - nx - 1, RD);
    }
    return out;
  }
  /** Raio pela grade (DDA): distância até a 1ª aresta bloqueada ou Infinity até maxD. */
  rayHit(x, z, dx, dz, maxD) {
    const c = this.c;
    let k = this.cellOf(x, z);
    if (k < 0) return Infinity;
    const nx = this.nx;
    let i = k % nx, j = (k - i) / nx;
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const fx = (x - this.x0) / c, fz = (z - this.z0) / c;
    const tdx = Math.abs(dx) > 1e-9 ? c / Math.abs(dx) : Infinity, tdz = Math.abs(dz) > 1e-9 ? c / Math.abs(dz) : Infinity;
    let tx = Math.abs(dx) > 1e-9 ? ((sx > 0 ? Math.floor(fx) + 1 - fx : fx - Math.floor(fx)) * c) / Math.abs(dx) : Infinity;
    let tz = Math.abs(dz) > 1e-9 ? ((sz > 0 ? Math.floor(fz) + 1 - fz : fz - Math.floor(fz)) * c) / Math.abs(dz) : Infinity;
    for (let n = 0; n < 4000; n++) {
      if (tx < tz) {
        if (tx > maxD) return Infinity;
        if (!this.open(k, sx, 0)) return tx;
        k += sx; i += sx; tx += tdx;
      } else {
        if (tz > maxD) return Infinity;
        if (!this.open(k, 0, sz)) return tz;
        k += sz * nx; j += sz; tz += tdz;
      }
      if (i <= 0 || j <= 0 || i >= nx - 1 || j >= this.nz - 1) return Infinity;
    }
    return Infinity;
  }
  /** Quanto o ponto está cercado de paredes (0..1): fechado = 1; senão a fração de 8 raios que batem em parede. */
  enclosure(x, z, reach = 30) {
    const r = this.roomAt(x, z);
    if (r.closed) return 1;
    let hits = 0;
    for (let a = 0; a < 8; a++) {
      const ang = a * Math.PI / 4 + 0.19;
      if (this.rayHit(x, z, Math.cos(ang), Math.sin(ang), reach) < reach) hits++;
    }
    return hits / 8 * 0.8;
  }
  /** Distância no campo para o ponto (x,z) (+ o pedaço até o centro da célula). */
  fieldAt(F, x, z) {
    const c = this.c;
    const i = Math.floor((x - this.x0) / c) - F.i0, j = Math.floor((z - this.z0) / c) - F.j0;
    if (i < 0 || j < 0 || i >= F.w || j >= F.h) return Infinity;
    return F.d[j * F.w + i];
  }
}

/** Área da grade: estrutura + pontos de interesse com margem, encaixada em múltiplos de 16 m (estável). */
export function gridArea(bbox, points, margin = 24) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  if (bbox) { x0 = bbox.x0; z0 = bbox.z0; x1 = bbox.x1; z1 = bbox.z1; }
  for (const p of points) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  if (!Number.isFinite(x0)) return null;
  const S = 16;
  return { x0: Math.floor((x0 - margin) / S) * S, z0: Math.floor((z0 - margin) / S) * S, x1: Math.ceil((x1 + margin) / S) * S, z1: Math.ceil((z1 + margin) / S) * S };
}
