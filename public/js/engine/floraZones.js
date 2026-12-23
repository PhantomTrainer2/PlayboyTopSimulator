// V9 (4.2): zonas de cor da grama. A lista (grass.zones) é assada numa textura pequena (rgb sRGB = cor, a = peso) lida no
// VÉRTICE pelo terreno e pela flora: trocar cor não refaz a grama e peso 0 = pixel de sempre. As flores de cada zona são
// consultadas direto na lista (flowerAt), sem depender da textura, que é assada aos poucos (step).
import * as THREE from 'three';
import { fbm2, sstep, hash3 } from '../build/floraArchetypes.js';
import { normZone, zoneSDF, zoneRect, MAX_ZONES } from '../shared/floraSpec.js';

const MAX_SIDE = 512, TEXEL = 0.5;       // m por texel (até 256 m de lado; acima, texel maior)
const EDGE_NOISE = 0.3, EDGE_FREQ = 0.37; // borda irregular: ±0,15·f
const COLOR_KEYS = ['s', 'p', 'r', 'w', 'd', 'a', 'f', 'o', 'off', 'c1', 'c2', 'm', 'sc', 'k'];
const SHAPE_KEYS = ['s', 'p', 'r', 'w', 'd', 'a', 'f', 'o', 'off', 'fl'];
const sig = (z, keys) => (z ? JSON.stringify(keys.map(k => z[k])) : '');
const rgb8 = hex => { const n = parseInt(String(hex).slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const coverage = (d, f) => (f > 0 ? 1 - sstep(-f / 2, f / 2, d) : (d < 0 ? 1 : 0));

export class ZoneMap {
  /** view = TerrainView (size, minX, minZ, tMin, tSize: o mesmo espaço de textura do splat). */
  constructor(view) {
    this.view = view;
    const n = this.n = Math.max(1, Math.min(MAX_SIDE, Math.ceil(view.size / TEXEL)));
    this.cell = view.tSize / n;
    this.data = new Uint8Array(n * n * 4);
    const t = this.tex = new THREE.DataTexture(this.data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = false;
    this._full = true;   // envio inteiro pendente
    t.onUpdate = () => { t.userData.vttReady = true; this._full = false; };
    t.needsUpdate = true;
    this._json = new Map();   // id → cópia em texto (o store altera o objeto da entidade no lugar)
    this._zone = new Map();   // id → zona normalizada
    this.zones = [];          // ativas, de cima para baixo: { z, bx0, bz0, bx1, bz1, c1, c2 }
    this.jobs = [];           // retângulos de texels a assar
    this.base = rgb8('#4c7a31');
    this.hasFlowers = false;
  }

  /** Há texels por assar. */
  get pending() { return this.jobs.length > 0; }

  /**
   * Nova lista (grass.zones) e cor global. Devolve { cor: há textura a assar, flor: [[x0,z0,x1,z1]…] onde a flora deve
   * ser refeita (mudou forma, ordem, visibilidade ou flores) }. Só cor ou nome não devolve retângulos.
   */
  set(zones, baseHex) {
    if (/^#[0-9a-f]{6}$/i.test(baseHex || '')) this.base = rgb8(baseHex); // só o reserva longe das zonas (não aparece): sem reassar
    const flor = [], color = [], seen = new Set();
    let changed = false;
    const apply = (id, nw) => {
      const old = this._zone.get(id) || null;
      if (nw) this._zone.set(id, nw); else this._zone.delete(id);
      changed = true;
      const a = old && !old.off ? old : null, b = nw && !nw.off ? nw : null;
      if (sig(old, COLOR_KEYS) !== sig(nw, COLOR_KEYS)) { if (a) color.push(a); if (b) color.push(b); }
      if (sig(old, SHAPE_KEYS) !== sig(nw, SHAPE_KEYS)) { if (a) flor.push(a); if (b) flor.push(b); }
    };
    for (const [id, raw] of Object.entries(zones || {})) {
      if (raw === null || raw === undefined) continue;
      seen.add(id);
      const json = JSON.stringify(raw);
      if (this._json.get(id) === json) continue;
      this._json.set(id, json);
      apply(id, normZone(JSON.parse(json)));
    }
    for (const id of [...this._json.keys()]) if (!seen.has(id)) { this._json.delete(id); apply(id, null); }
    if (!changed) return { cor: false, flor: [] };
    const ids = [...this._zone.keys()].sort((a, b) => this._zone.get(a).o - this._zone.get(b).o || (a < b ? -1 : 1)).slice(0, MAX_ZONES);
    this.zones = ids.reverse().map(id => this._zone.get(id)).filter(z => !z.off).map(z => {
      const r = zoneRect(z), m = this._margin(z);
      return { z, bx0: r[0] - m, bz0: r[1] - m, bx1: r[2] + m, bz1: r[3] + m, c1: rgb8(z.c1), c2: rgb8(z.c2) };
    });
    this.hasFlowers = this.zones.some(q => q.z.fl && q.z.fl.mode !== 'auto');
    for (const z of color) this._queue(z);
    return { cor: color.length > 0, flor: flor.map(z => this._world(z)).filter(Boolean) };
  }

  /** Alcance além da forma: meia borda + ruído (0,65·f) + os texels vizinhos que a interpolação lê. */
  _margin(z) { return z.f * 0.72 + 3 * this.cell; }

  /** Retângulo (mundo) da zona com a margem, cortado no terreno. */
  _world(z) {
    const v = this.view, r = zoneRect(z), m = this._margin(z);
    const x0 = Math.max(v.minX, r[0] - m), z0 = Math.max(v.minZ, r[1] - m), x1 = Math.min(v.minX + v.size, r[2] + m), z1 = Math.min(v.minZ + v.size, r[3] + m);
    return x1 >= x0 && z1 >= z0 ? [x0, z0, x1, z1] : null;
  }

  _queue(z) {
    const t = this.view.tMin, c = this.cell, n = this.n, r = zoneRect(z), m = this._margin(z);
    const i0 = Math.max(0, Math.floor((r[0] - m - t.x) / c - 0.5)), i1 = Math.min(n - 1, Math.ceil((r[2] + m - t.x) / c - 0.5));
    const j0 = Math.max(0, Math.floor((r[1] - m - t.y) / c - 0.5)), j1 = Math.min(n - 1, Math.ceil((r[3] + m - t.y) / c - 0.5));
    if (i1 < i0 || j1 < j0) return;
    this.jobs = this.jobs.filter(q => !(q.i0 >= i0 && q.i1 <= i1 && q.j0 >= j0 && q.j1 <= j1)); // o novo cobre: refaz uma vez só
    this.jobs.push({ i0, i1, j0, j1, i: i0, j: j0 });
  }

  /** Assa texels por até `ms` milissegundos; devolve true se ainda falta. */
  step(ms) {
    if (!this.jobs.length) return false;
    const t0 = performance.now(), n = this.n, rows = [];
    let area = 0, last = t0, stop = false;
    while (!stop && this.jobs.length) {
      const q = this.jobs[0], from = q.i, j = q.j;
      let i = from;
      while (!stop && i <= q.i1) {
        const end = Math.min(q.i1 + 1, i + 8);
        while (i < end) this._texel(i++, j);
        const now = performance.now();
        stop = now - t0 + (now - last) >= ms * 0.9; // para antes de estourar: o próximo pedaço deve custar como o último (10% para o envio)
        last = now;
      }
      rows.push(j, from, i - from); area += i - from;
      if (i > q.i1) { q.i = q.i0; if (++q.j > q.j1) this.jobs.shift(); } else q.i = i;
    }
    const tex = this.tex;
    if (!this._full && tex.userData.vttReady && area < n * n * 0.25) {
      for (let k = 0; k < rows.length; k += 3) tex.addUpdateRange((rows[k] * n + rows[k + 1]) * 4, rows[k + 2] * 4); // uma faixa por linha
    } else { tex.clearUpdateRanges(); this._full = true; }
    tex.needsUpdate = true;
    return this.jobs.length > 0;
  }

  /** Cor da zona no ponto (0..255): c1 com manchas de c2. */
  _color(q, x, z, out) {
    const t = q.z.m > 0 ? q.z.m * sstep(0.35, 0.65, fbm2(x / q.z.sc, z / q.z.sc, 5)) : 0;
    for (let k = 0; k < 3; k++) out[k] = q.c1[k] + (q.c2[k] - q.c1[k]) * t;
    return out;
  }

  /** Mistura "por cima" (de cima para baixo, com saída antecipada), rgb não pré-multiplicado. */
  _texel(i, j) {
    const c = this.cell, x = this.view.tMin.x + (i + 0.5) * c, z = this.view.tMin.y + (j + 0.5) * c;
    const col = this._c ||= [0, 0, 0];
    let a = 0, r = 0, g = 0, b = 0, noise = null, near = null, nd = Infinity;
    for (const q of this.zones) {
      if (x < q.bx0 || x > q.bx1 || z < q.bz0 || z > q.bz1) continue;
      if (noise === null) noise = fbm2(x * EDGE_FREQ, z * EDGE_FREQ, 71) - 0.5;
      const f = q.z.f, d = zoneSDF(q.z, x, z) + noise * f * EDGE_NOISE, w = q.z.k * coverage(d, f);
      if (w > 0.002) {
        this._color(q, x, z, col);
        const add = w * (1 - a);
        r += col[0] * add; g += col[1] * add; b += col[2] * add; a += add;
        if (a > 0.996) break;
      } else if (a === 0 && d - f / 2 < nd && d - f / 2 <= 3 * c + 0.06 * f) { nd = d - f / 2; near = q; }
    }
    // peso 0 também leva cor (da zona vizinha, senão a base): sem isso a interpolação criaria um contorno escuro
    if (a > 0) { col[0] = r / a; col[1] = g / a; col[2] = b / a; }
    else if (near) this._color(near, x, z, col);
    else { col[0] = this.base[0]; col[1] = this.base[1]; col[2] = this.base[2]; }
    const o = (j * this.n + i) * 4, D = this.data;
    D[o] = Math.round(col[0]); D[o + 1] = Math.round(col[1]); D[o + 2] = Math.round(col[2]); D[o + 3] = Math.round(Math.min(1, a) * 255);
  }

  /**
   * FlowerMix da zona dominante no ponto, ou null (vale a regra do mapa). Dominante = a de cima que cobre o ponto
   * (cobertura geométrica, sem a força da cor; na borda suave o sorteio é por hash da posição).
   */
  flowerAt(x, z) {
    if (!this.hasFlowers) return null;
    let noise = null, h = 0;
    for (const q of this.zones) {
      if (x < q.bx0 || x > q.bx1 || z < q.bz0 || z > q.bz1) continue;
      if (noise === null) { noise = fbm2(x * EDGE_FREQ, z * EDGE_FREQ, 71) - 0.5; h = hash3(Math.floor(x * 4), Math.floor(z * 4), 93); }
      const f = q.z.f, cov = coverage(zoneSDF(q.z, x, z) + noise * f * EDGE_NOISE, f);
      if (cov > h) return q.z.fl && q.z.fl.mode !== 'auto' ? q.z.fl : null;
    }
    return null;
  }

  dispose() { this.jobs = []; this.tex.dispose(); }
}
