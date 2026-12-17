// V7 (desempenho, itens 4 e 5): grade espacial dos segmentos da cena (paredes, portas, janelas, objetos) no plano XZ.
// Antes, cada polígono de visão/luz, cada passo da colisão e cada teste de oclusão do som varria TODOS os segmentos da
// cena (uma cidade média tem ~5 mil) e lançava raios contra todos os próximos: com a névoa de guerra ligada, andar
// refazia o polígono de visão e o de TODAS as luzes (~250 numa cidade) a cada quadro — 10–20 FPS para quem andava e
// para o mestre na Visão do Grupo. Aqui: baldes por célula, consulta por retângulo e raios que andam célula a célula
// (DDA) e param na primeira parede. Mesmo resultado das funções de shared/geometry.js, só que local.
import { raySegment, segmentsIntersect } from './geometry.js';

const KEY = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);

export class SegGrid {
  /**
   * @param {Array} segs segmentos { a:[x,z], b:[x,z], bottom?, top?, thickness?, … }
   * @param {object} o { cell = 4 (m), filter = s => bool }
   */
  constructor(segs, { cell = 4, filter = null } = {}) {
    this.src = segs;
    this.cell = cell;
    const list = filter ? segs.filter(filter) : segs.slice();
    const n = list.length;
    this.segs = list;
    this.ax = new Float64Array(n); this.az = new Float64Array(n); this.bx = new Float64Array(n); this.bz = new Float64Array(n);
    this.bot = new Float32Array(n); this.top = new Float32Array(n);
    this.stamp = new Uint32Array(n);
    this.mark = 0;
    this.maxThick = 0;
    const cells = new Map();
    const inv = 1 / cell;
    for (let i = 0; i < n; i++) {
      const s = list[i];
      const ax = s.a[0], az = s.a[1], bx = s.b[0], bz = s.b[1];
      this.ax[i] = ax; this.az[i] = az; this.bx[i] = bx; this.bz[i] = bz;
      this.bot[i] = s.bottom ?? 0; this.top[i] = s.top ?? 99;
      if ((s.thickness || 0) > this.maxThick) this.maxThick = s.thickness;
      // retângulo do segmento com folga (o teste do raio aceita u um pouco fora de [0,1])
      const x0 = Math.floor((Math.min(ax, bx) - 1e-3) * inv), x1 = Math.floor((Math.max(ax, bx) + 1e-3) * inv);
      const z0 = Math.floor((Math.min(az, bz) - 1e-3) * inv), z1 = Math.floor((Math.max(az, bz) + 1e-3) * inv);
      for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) {
        const k = KEY(ix, iz);
        let c = cells.get(k);
        if (!c) cells.set(k, c = []);
        c.push(i);
      }
    }
    this.cells = cells;
  }

  _next() {
    if (++this.mark >= 0xffffffff) { this.stamp.fill(0); this.mark = 1; }
    return this.mark;
  }

  /** Índices dos segmentos cujas células tocam o retângulo [x0,x1]×[z0,z1] (sem repetir). out é reaproveitado. */
  query(x0, z0, x1, z1, out = []) {
    out.length = 0;
    const inv = 1 / this.cell, m = this._next(), st = this.stamp;
    const cx0 = Math.floor(Math.min(x0, x1) * inv), cx1 = Math.floor(Math.max(x0, x1) * inv);
    const cz0 = Math.floor(Math.min(z0, z1) * inv), cz1 = Math.floor(Math.max(z0, z1) * inv);
    // retângulo enorme (raio de visão gigante): mais barato varrer a lista
    if ((cx1 - cx0 + 1) * (cz1 - cz0 + 1) > this.cells.size * 2) {
      for (let i = 0; i < this.segs.length; i++) out.push(i);
      return out;
    }
    for (let ix = cx0; ix <= cx1; ix++) for (let iz = cz0; iz <= cz1; iz++) {
      const c = this.cells.get(KEY(ix, iz));
      if (!c) continue;
      for (let j = 0; j < c.length; j++) { const i = c[j]; if (st[i] !== m) { st[i] = m; out.push(i); } }
    }
    return out;
  }

  /** Segmentos (objetos) perto do retângulo — para as funções antigas (sweepCapsule, resolveCircle…). */
  near(x0, z0, x1, z1, pad = 0, out = []) {
    const idx = this.query(Math.min(x0, x1) - pad, Math.min(z0, z1) - pad, Math.max(x0, x1) + pad, Math.max(z0, z1) + pad, this._qi || (this._qi = []));
    // mesma ordem da lista original: o empurrão para fora das paredes (resolveCircle) depende da ordem nas quinas
    idx.sort((a, b) => a - b);
    out.length = 0;
    for (let j = 0; j < idx.length; j++) out.push(this.segs[idx[j]]);
    return out;
  }

  /**
   * Distância até a 1ª parede ao longo do raio (o + t·d), até `far`. yLo/yHi: só conta segmento com top ≥ yLo e
   * bottom ≤ yHi (paredes na altura dos olhos). Anda célula a célula e para na 1ª batida.
   */
  ray(ox, oz, dx, dz, far, yLo = -Infinity, yHi = Infinity) {
    const c = this.cell, inv = 1 / c, m = this._next(), st = this.stamp;
    const ax = this.ax, az = this.az, bx = this.bx, bz = this.bz, bot = this.bot, top = this.top;
    let ix = Math.floor(ox * inv), iz = Math.floor(oz * inv);
    const sx = dx > 0 ? 1 : dx < 0 ? -1 : 0, sz = dz > 0 ? 1 : dz < 0 ? -1 : 0;
    let tMaxX = sx > 0 ? ((ix + 1) * c - ox) / dx : sx < 0 ? (ix * c - ox) / dx : Infinity;
    let tMaxZ = sz > 0 ? ((iz + 1) * c - oz) / dz : sz < 0 ? (iz * c - oz) / dz : Infinity;
    const tDX = sx ? c / Math.abs(dx) : Infinity, tDZ = sz ? c / Math.abs(dz) : Infinity;
    let best = far;
    for (let guard = 0; guard < 4096; guard++) {
      const cl = this.cells.get(KEY(ix, iz));
      if (cl) for (let j = 0; j < cl.length; j++) {
        const i = cl[j];
        if (st[i] === m) continue;
        st[i] = m;
        if (top[i] < yLo || bot[i] > yHi) continue;
        const t = raySegment(ox, oz, dx, dz, ax[i], az[i], bx[i], bz[i]);
        if (t < best) best = t;
      }
      const tExit = tMaxX < tMaxZ ? tMaxX : tMaxZ;
      if (best <= tExit || tExit > far) break;
      if (tMaxX < tMaxZ) { tMaxX += tDX; ix += sx; } else { tMaxZ += tDZ; iz += sz; }
    }
    return best;
  }

  /**
   * V9 (1.1a): corrige a distância `len` da câmera ao ponto o (direção unitária d, 3D) para ela nunca ficar DENTRO da espessura de uma parede
   * (as faces viradas para fora somem e a parede some da tela). Cada segmento vira uma caixa com folga `pad`.
   * stop = true: para antes da 1ª parede, se sobrarem ao menos `min` m. Senão só sai da espessura: para o lado de cá se couber (≥ min), senão para o de lá.
   */
  camFix(ox, oy, oz, dx, dy, dz, len, pad = 0.15, min = 0.9, stop = false) {
    const far = len + 1.2, ex = ox + dx * far, ez = oz + dz * far, r = this.maxThick / 2 + pad; // + 1,2 m: ao sair para o lado de lá pode haver outra parede
    const idx = this.query(Math.min(ox, ex) - r, Math.min(oz, ez) - r, Math.max(ox, ex) + r, Math.max(oz, ez) + r, this._qk || (this._qk = []));
    const T = this._ct || (this._ct = []); // intervalos [entrada, saída] das caixas que o raio cruza (reaproveitado)
    T.length = 0;
    let first = len;
    for (let j = 0; j < idx.length; j++) {
      const i = idx[j], ax = this.ax[i], az = this.az[i];
      let ux = this.bx[i] - ax, uz = this.bz[i] - az;
      const L = Math.hypot(ux, uz);
      if (L < 1e-4) continue;
      ux /= L; uz /= L;
      const half = (this.segs[i].thickness || 0.06) / 2 + pad, rx = ox - ax, rz = oz - az;
      let t0 = -Infinity, t1 = Infinity;
      for (let k = 0; k < 3; k++) {
        const o = k === 0 ? rx * ux + rz * uz : k === 1 ? rz * ux - rx * uz : oy, d = k === 0 ? dx * ux + dz * uz : k === 1 ? dz * ux - dx * uz : dy;
        const lo = k === 0 ? -pad : k === 1 ? -half : this.bot[i] - pad, hi = k === 0 ? L + pad : k === 1 ? half : this.top[i] + pad;
        if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) t0 = Infinity; continue; }
        const a = (lo - o) / d, b = (hi - o) / d;
        if (Math.min(a, b) > t0) t0 = Math.min(a, b);
        if (Math.max(a, b) < t1) t1 = Math.max(a, b);
      }
      if (t0 >= t1 || t1 <= 0 || t0 >= far) continue;
      T.push(t0, t1);
      if (t0 > 0 && t0 < first) first = t0;
    }
    if (stop && first < len && first >= min) return first;
    let L = len;
    for (let it = 0; it < 6; it++) {
      let hit = -1;
      for (let j = 0; j < T.length; j += 2) if (L > T[j] + 1e-4 && L < T[j + 1] - 1e-4) { hit = j; break; }
      if (hit < 0) break;
      L = it < 2 && T[hit] >= min ? T[hit] : T[hit + 1];
    }
    return L;
  }

  /** Nº de segmentos com a flag `key` que cruzam a linha (oclusão do som), só olhando as células da linha. */
  countCrossings(ax0, az0, bx0, bz0, key = 'sound') {
    const idx = this.query(ax0, az0, bx0, bz0, this._qc || (this._qc = []));
    let n = 0;
    for (let j = 0; j < idx.length; j++) {
      const i = idx[j];
      if (key && !this.segs[i][key]) continue;
      if (segmentsIntersect(ax0, az0, bx0, bz0, this.ax[i], this.az[i], this.bx[i], this.bz[i])) n++;
    }
    return n;
  }

  /** Linha de visão livre entre dois pontos (segmentos com a flag `key`). */
  hasLineOfSight(ax0, az0, bx0, bz0, key = 'vision') {
    const idx = this.query(ax0, az0, bx0, bz0, this._qc || (this._qc = []));
    for (let j = 0; j < idx.length; j++) {
      const i = idx[j];
      if (key && !this.segs[i][key]) continue;
      if (segmentsIntersect(ax0, az0, bx0, bz0, this.ax[i], this.az[i], this.bx[i], this.bz[i])) return false;
    }
    return true;
  }
}

/**
 * Polígono de visibilidade (mesmo formato de `visibilityPolygon` de shared/geometry.js: [x0,z0,x1,z1,…] em ordem
 * angular; com cone, começa na origem) usando a grade. opts: { dir, angle, yLo, yHi }.
 */
export function visibilityPolygonGrid(ox, oz, grid, radius, opts = {}) {
  const yLo = opts.yLo ?? -Infinity, yHi = opts.yHi ?? Infinity;
  const r = radius + 0.5, r2 = r * r;
  const cone = opts.angle && opts.angle < Math.PI * 2 - 1e-3;
  const dirA = cone ? Math.atan2(opts.dir[1], opts.dir[0]) : 0;
  const half = cone ? opts.angle / 2 : Math.PI;
  const ringSteps = Math.max(24, Math.min(96, Math.round(radius * 3)));
  // ângulos: anel + as pontas (±0,0001) dos segmentos ao alcance e na altura certa
  const idx = grid.query(ox - r, oz - r, ox + r, oz + r, grid._qv || (grid._qv = []));
  let ang = grid._ang;
  const need = ringSteps + idx.length * 6 + 2;
  if (!ang || ang.length < need) ang = grid._ang = new Float64Array(Math.max(need, (ang?.length || 0) * 2));
  let n = 0;
  for (let i = 0; i < ringSteps; i++) ang[n++] = -Math.PI + (i / ringSteps) * Math.PI * 2;
  const AX = grid.ax, AZ = grid.az, BX = grid.bx, BZ = grid.bz, bot = grid.bot, top = grid.top;
  for (let j = 0; j < idx.length; j++) {
    const i = idx[j];
    if (top[i] < yLo || bot[i] > yHi) continue;
    // distância da origem ao segmento (como a versão antiga: só os que tocam o raio + 0,5)
    const ax = AX[i], az = AZ[i], sx = BX[i] - ax, sz = BZ[i] - az;
    const l2 = sx * sx + sz * sz;
    let t = l2 > 0 ? ((ox - ax) * sx + (oz - az) * sz) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = ax + sx * t - ox, cz = az + sz * t - oz;
    if (cx * cx + cz * cz > r2) continue;
    const a1 = Math.atan2(az - oz, ax - ox), a2 = Math.atan2(BZ[i] - oz, BX[i] - ox);
    ang[n++] = a1 - 0.0001; ang[n++] = a1; ang[n++] = a1 + 0.0001;
    ang[n++] = a2 - 0.0001; ang[n++] = a2; ang[n++] = a2 + 0.0001;
  }
  if (cone) { ang[n++] = dirA - half; ang[n++] = dirA + half; }
  // chave de ordenação: o ângulo (círculo) ou o ângulo relativo ao eixo do cone
  if (cone) {
    let m = 0;
    for (let k = 0; k < n; k++) {
      let rel = ang[k] - dirA;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      if (rel < -half - 1e-6 || rel > half + 1e-6) continue;
      ang[m++] = rel;
    }
    n = m;
  }
  const keys = ang.subarray(0, n).sort();
  const out = [];
  if (cone) out.push(ox, oz);
  let prev = NaN;
  for (let k = 0; k < n; k++) {
    const key = keys[k];
    if (key === prev) continue; // pontas compartilhadas por paredes vizinhas: um raio só
    prev = key;
    const a = cone ? dirA + key : key;
    const dx = Math.cos(a), dz = Math.sin(a);
    const best = grid.ray(ox, oz, dx, dz, radius, yLo, yHi);
    out.push(ox + dx * best, oz + dz * best);
  }
  return out;
}

/** Caixa [minX, minZ, maxX, maxZ] de um polígono plano (teste rápido antes do pointInPolygon). */
export function polyBox(poly) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    const x = poly[i], z = poly[i + 1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  return [x0, z0, x1, z1];
}
