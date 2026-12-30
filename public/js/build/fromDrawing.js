// V5 (pacote X, pedido 7) — gera o mapa a partir do DESENHO do mestre (prancheta 2D de ui/mapDraw.js, estilo Dungeon
// Alchemist). Dados puros (sem DOM/THREE), determinístico pela semente do desenho. Reaproveita as peças dos geradores:
//   - estradas: pintura do terreno (terra/pedra) + rua de asfalto/calçamento em trechos de piso; pontes automáticas
//     onde uma estrada cruza um rio;
//   - água: rio (água com caminho), lago/pântano (água redonda de margem orgânica, areia em volta), mar (retângulo
//     na borda com praia) — o recorte do chão e o corpo d'água são do pacote S;
//   - zonas: casas e estabelecimentos (build/city.js: mesmas construções, quintais e moradores/vendedores da vila e
//     da cidade), praça (arborizada ou da feira), floresta, campo, plantação, cemitério, acampamento (de viajantes ou
//     de monstros do pacote T2, se registrado), área de terror e catacumbas;
//   - cômodos desenhados: retângulos → construção com paredes (externas no contorno, internas entre cômodos), portas
//     automáticas entre vizinhos (árvore de portas: todo cômodo alcançável), porta de entrada virada para a estrada,
//     janelas, pisos, mobília e luz pelo tipo do cômodo (Furnisher/ROOM_TYPES); contorno retangular usa buildFromPlan
//     (energia, interruptores, ar-condicionado como nas casas geradas);
//   - pontos (NPC, monstro, baú, fogueira, poço, ponte…), relevo (elevar/rebaixar) e preenchimento automático com os
//     contadores do gerador para o que não foi desenhado.
// Ocupação numa grade de 1 m com somas acumuladas (teste de retângulo livre em O(1)) e campo "estrada mais próxima"
// (BFS) para virar a fachada para a rua — sem laços quadráticos: gerar o desenho custa o mesmo que o gerador da vila.
import {
  makeRng, r3, clamp, snapTo, Builder, Furnisher, furnishRoom, defaultLights, planDoors, sharedEdges, ROOM_TYPES, FOOT, FLOOR_H,
  terrainEntity, linkFire, pickCar, vehicleEntity, PACK_FOOTPRINTS as PACK, buildFromPlan, offsetEntities, itemBox,
} from '../engine/generators.js';
import { CITY_KINDS, autoCounts, makeItem, buildItem, populate, Folk, buildPark, cemetery, catacombs, macabre, villageYard, storefront, haunt, lake as cityLake, cityTree, cityItem, cityFloor, cityLight, fenceLine, stallGoods, KIDS } from './city.js';
import { ESTABLISHMENTS, generateEstablishment } from './establishments.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { monsterById, MONSTERS } from '../dnd/monsters.js';
import { monsterTokenFields } from '../dnd/build.js';
import {
  normalizeDrawing, emptyDrawing, ZONE_TYPES, COMMON_ROOMS, pointInPoly, polyArea, polyBox, polyCentroid, polyDist, polyLength, inEllipse, segHit, segDist,
} from './drawingData.js';
import { stallParamsAt } from '../places/stallGoods.js'; // V7 (W2c, 16): tipo de feirinha pela mercadoria/posição
import { pickCrops, cropProps } from './farmCrops.js'; // V9 (4.3)

export { MONSTERS };
const PI = Math.PI;
const DEG = PI / 180;
const SIZE_OF = S => (S <= 95 ? 'small' : S <= 150 ? 'medium' : 'large');

// ------------------------------------------------------------------ escolhas para a interface
const MED_LABEL = { restaurant: ['Taverna', '🍺'], hospital: ['Casa de cura', '🏥'], school: ['Escola do mosteiro', '🏫'], supermarket: ['Mercado coberto', '🏬'], market: ['Empório', '🛒'], mansion: ['Casarão', '🏰'] };
/** Estabelecimentos que uma zona pode receber: [id, rótulo] (tipos da cidade/vila + outros registrados). */
export function establishmentChoices(style = 'medieval') {
  const out = [];
  const covered = new Set();
  for (const [id, K] of Object.entries(CITY_KINDS)) {
    if (K.house || K.park) continue;
    if (K.modern && style !== 'modern') continue;
    if (K.est) covered.add(K.est);
    const [label, icon] = style !== 'modern' && MED_LABEL[id] ? MED_LABEL[id] : [K.label, K.icon];
    out.push([id, `${icon} ${label}`]);
  }
  for (const e of ESTABLISHMENTS) if (!covered.has(e.id) && !CITY_KINDS[e.id] && !out.some(o => o[0] === e.id)) out.push([e.id, `${e.icon || '🏪'} ${e.label}`]);
  return out;
}
/** Tipos de cômodo: comuns primeiro, depois os registrados pelos estabelecimentos. */
export function roomTypeChoices() {
  const out = COMMON_ROOMS.filter(k => ROOM_TYPES[k]).map(k => [k, ROOM_TYPES[k].label || k]);
  const rest = Object.entries(ROOM_TYPES).filter(([k, d]) => !COMMON_ROOMS.includes(k) && k !== 'stairhall' && d.label).map(([k, d]) => [k, d.label]);
  rest.sort((a, b) => a[1].localeCompare(b[1], 'pt'));
  return out.concat(rest);
}
/** Contadores do preenchimento automático: [id, rótulo, ícone, automático] para o estilo e o tamanho. */
export function autoCountChoices(style, size) {
  const type = style === 'modern' ? 'city' : 'village';
  const auto = autoCounts(type, SIZE_OF(size));
  return Object.keys(auto).filter(id => CITY_KINDS[id] && !(CITY_KINDS[id].modern && style !== 'modern')).map(id => {
    const [label, icon] = style !== 'modern' && MED_LABEL[id] ? MED_LABEL[id] : [CITY_KINDS[id].label, CITY_KINDS[id].icon];
    return [id, label, icon, auto[id]];
  });
}

// ------------------------------------------------------------------ grade de ocupação
const FREE = 0, ROAD = 1, WATER = 2, BUILT = 3, FEATURE = 4, RELIEF = 5, OLD = 6;
const PRIO = [0, 5, 6, 4, 2, 1, 3]; // prioridade de cada código (água > estrada > construção > antigo > área > relevo)
class Grid {
  constructor(minX, minZ, size, cell = 1) {
    this.minX = minX; this.minZ = minZ; this.cell = cell;
    this.n = Math.max(4, Math.ceil(size / cell));
    this.m = new Uint8Array(this.n * this.n);
    this.zone = new Uint16Array(this.n * this.n); // índice+1 da zona desenhada
    this.ver = 0; // muda a cada marcação (invalida as somas que dependem dos códigos)
    this._sats = new Map();
  }
  ci(x) { return Math.floor((x - this.minX) / this.cell); }
  cj(z) { return Math.floor((z - this.minZ) / this.cell); }
  cx(i) { return this.minX + (i + 0.5) * this.cell; }
  cz(j) { return this.minZ + (j + 0.5) * this.cell; }
  set(k, code) { if (PRIO[code] > PRIO[this.m[k]]) { this.m[k] = code; this.ver++; } }
  code(x, z) { const i = this.ci(x), j = this.cj(z); return i < 0 || j < 0 || i >= this.n || j >= this.n ? 255 : this.m[j * this.n + i]; }
  range(x0, x1, z0, z1) { return [Math.max(0, this.ci(x0)), Math.min(this.n - 1, this.ci(x1 - 1e-6)), Math.max(0, this.cj(z0)), Math.min(this.n - 1, this.cj(z1 - 1e-6))]; }
  markRect(r, code) { const [i0, i1, j0, j1] = this.range(r.x0, r.x1, r.z0, r.z1); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.set(j * this.n + i, code); }
  markStroke(line, rad, code) {
    const segs = line.length === 1 ? [[line[0], line[0]]] : line.slice(1).map((p, k) => [line[k], p]);
    for (const [a, b] of segs) {
      const [i0, i1, j0, j1] = this.range(Math.min(a[0], b[0]) - rad, Math.max(a[0], b[0]) + rad, Math.min(a[1], b[1]) - rad, Math.max(a[1], b[1]) + rad);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (segDist([this.cx(i), this.cz(j)], a, b) <= rad) this.set(j * this.n + i, code);
    }
  }
  /** Células com centro dentro do polígono → cb(k). */
  eachInPoly(poly, cb) {
    const b = polyBox(poly);
    const [, , j0, j1] = this.range(b.x0, b.x1, b.z0, b.z1);
    for (let j = j0; j <= j1; j++) {
      const z = this.cz(j), xs = [];
      for (let a = 0, c = poly.length - 1; a < poly.length; c = a++) {
        const [xa, za] = poly[a], [xc, zc] = poly[c];
        if ((za > z) !== (zc > z)) xs.push(xa + (z - za) * (xc - xa) / (zc - za));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - this.minX) / this.cell - 0.5)), i1 = Math.min(this.n - 1, Math.floor((xs[k + 1] - this.minX) / this.cell - 0.5));
        for (let i = i0; i <= i1; i++) cb(j * this.n + i);
      }
    }
  }
  markPoly(poly, code) { this.eachInPoly(poly, k => this.set(k, code)); }
  /** Soma acumulada das células que bloqueiam (pred(código, k)). stable = não depende dos códigos (só das zonas). */
  sat(pred, key, stable = false) {
    const c = key && this._sats.get(key);
    if (c && (c.stable || c.ver === this.ver)) return c.S;
    const n = this.n, S = new Int32Array((n + 1) * (n + 1));
    const m = this.m, W = n + 1;
    for (let j = 0; j < n; j++) {
      let row = 0;
      if (pred) for (let i = 0; i < n; i++) { const k = j * n + i; row += pred(m[k], k) ? 1 : 0; S[(j + 1) * W + i + 1] = S[j * W + i + 1] + row; }
      else for (let i = 0; i < n; i++) { row += m[j * n + i] !== FREE ? 1 : 0; S[(j + 1) * W + i + 1] = S[j * W + i + 1] + row; } // null = qualquer ocupação
    }
    if (key) this._sats.set(key, { S, stable, ver: this.ver });
    return S;
  }
  /** Quantas células marcadas encostam no retângulo (fora do mapa conta como bloqueado). */
  count(S, x0, x1, z0, z1) {
    const n = this.n;
    const i0 = this.ci(x0), i1 = this.ci(x1 - 1e-6), j0 = this.cj(z0), j1 = this.cj(z1 - 1e-6);
    if (i0 < 0 || j0 < 0 || i1 >= n || j1 >= n) return 1e9;
    const W = n + 1;
    return S[(j1 + 1) * W + i1 + 1] - S[j0 * W + i1 + 1] - S[(j1 + 1) * W + i0] + S[j0 * W + i0];
  }
  /** Campo "estrada mais próxima": para cada célula, o índice da célula de estrada mais próxima (BFS, aproximado). */
  roadField() {
    const n = this.n, src = new Int32Array(n * n).fill(-1), q = new Int32Array(n * n);
    let h = 0, t = 0;
    for (let k = 0; k < n * n; k++) if (this.m[k] === ROAD) { src[k] = k; q[t++] = k; }
    while (h < t) {
      const k = q[h++], i = k % n, j = (k / n) | 0, s = src[k];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ni = i + di, nj = j + dj;
        if ((!di && !dj) || ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
        const nk = nj * n + ni;
        if (src[nk] === -1) { src[nk] = s; q[t++] = nk; }
      }
    }
    this.road = t ? src : null;
    // distância (m) e giro da fachada (graus) de cada célula até a estrada mais próxima — consultas O(1)
    if (this.road) {
      this.rdist = new Float32Array(n * n); this.rrot = new Int16Array(n * n);
      for (let k = 0; k < n * n; k++) {
        const s = src[k], dx = this.cx(s % n) - this.cx(k % n), dz = this.cz((s / n) | 0) - this.cz((k / n) | 0);
        this.rdist[k] = Math.hypot(dx, dz); this.rrot[k] = rotToward(dx, dz + 1e-6);
      }
    }
    return this.road;
  }
  at(x, z) { return clamp(this.cj(z), 0, this.n - 1) * this.n + clamp(this.ci(x), 0, this.n - 1); }
  roadDist(x, z) { return this.road ? this.rdist[this.at(x, z)] : Infinity; }
  roadDir(x, z) {
    if (!this.road) return null;
    const i = clamp(this.ci(x), 0, this.n - 1), j = clamp(this.cj(z), 0, this.n - 1), s = this.road[j * this.n + i];
    return s < 0 ? null : [this.cx(s % this.n) - x, this.cz((s / this.n) | 0) - z];
  }
}
const BLOCK_BUILD = c => c === ROAD || c === WATER || c === BUILT || c === FEATURE || c === RELIEF || c === OLD;
const BLOCK_TREE = c => c === ROAD || c === WATER || c === BUILT || c === FEATURE || c === OLD;

/** Ângulo (graus, múltiplo de 90) que vira a frente (+Z local) para o vetor (vx, vz). */
const rotToward = (vx, vz) => ((Math.round(Math.atan2(vx, vz) / DEG / 90) * 90) % 360 + 360) % 360;
const SIDE_OF_ROT = { 0: 'S', 90: 'E', 180: 'N', 270: 'W' };

/** Hachura de traços paralelos que preenche um polígono no terreno (pintar/cortar/grama alta). */
function hatch(poly, layer, { radius = 2, mode = 'paint', step = null, strength = 1, axis = 'x', shrink = null } = {}) {
  const b = polyBox(poly), ops = [];
  const st = step || radius * 1.3, sh = shrink ?? radius * 0.55;
  const horiz = axis === 'x';
  for (let v = (horiz ? b.z0 : b.x0) + st / 2; v < (horiz ? b.z1 : b.x1); v += st) {
    const xs = [];
    for (let a = 0, c = poly.length - 1; a < poly.length; c = a++) {
      const [xa, za] = poly[a], [xc, zc] = poly[c];
      const pa = horiz ? za : xa, pc = horiz ? zc : xc, qa = horiz ? xa : za, qc = horiz ? xc : zc;
      if ((pa > v) !== (pc > v)) xs.push(qa + (v - pa) * (qc - qa) / (pc - pa));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      let a = xs[k] + sh, c = xs[k + 1] - sh;
      if (c < a) { const m = (xs[k] + xs[k + 1]) / 2; a = c = m; }
      const P = u => (horiz ? [r3(u), r3(v)] : [r3(v), r3(u)]);
      ops.push({ op: 'stroke', layer, mode, points: a === c ? [P(a)] : [P(a), P(c)], radius: r3(radius), strength });
    }
  }
  return ops;
}

/** Maior retângulo (alinhado) de células livres dentro do polígono (histograma). → { x0,x1,z0,z1 } ou null. */
function inscribedRect(G, poly, blocked = BLOCK_BUILD) {
  const b = polyBox(poly);
  const [i0, i1, j0, j1] = G.range(b.x0, b.x1, b.z0, b.z1);
  const w = i1 - i0 + 1;
  if (w <= 0 || j1 < j0) return null;
  const ok = new Uint8Array(w * (j1 - j0 + 1));
  G.eachInPoly(poly, k => { const i = k % G.n, j = (k / G.n) | 0; if (i >= i0 && i <= i1 && j >= j0 && j <= j1 && !blocked(G.m[k])) ok[(j - j0) * w + (i - i0)] = 1; });
  const hgt = new Int32Array(w);
  let best = null, bestA = 0;
  for (let j = j0; j <= j1; j++) {
    for (let i = 0; i < w; i++) hgt[i] = ok[(j - j0) * w + i] ? hgt[i] + 1 : 0;
    const st = [];
    for (let i = 0; i <= w; i++) {
      const hh = i < w ? hgt[i] : 0;
      let start = i;
      while (st.length && st[st.length - 1][1] >= hh) {
        const [si, sh] = st.pop();
        const a = sh * (i - si);
        if (a > bestA) { bestA = a; best = { i0: si, i1: i - 1, j1: j, j0: j - sh + 1 }; }
        start = si;
      }
      st.push([start, hh]);
    }
  }
  if (!best) return null;
  return { x0: G.cx(i0 + best.i0) - G.cell / 2, x1: G.cx(i0 + best.i1) + G.cell / 2, z0: G.cz(best.j0) - G.cell / 2, z1: G.cz(best.j1) + G.cell / 2 };
}

/** Espaçamento mínimo entre pontos (balde de 4 m). */
class Spacing {
  constructor() { this.m = new Map(); }
  key(x, z) { return `${Math.floor(x / 4)},${Math.floor(z / 4)}`; }
  ok(x, z, d) {
    const i = Math.floor(x / 4), j = Math.floor(z / 4);
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const [px, pz] of this.m.get(`${i + a},${j + c}`) || []) if (Math.hypot(px - x, pz - z) < d) return false;
    return true;
  }
  add(x, z) { const k = this.key(x, z); let l = this.m.get(k); if (!l) this.m.set(k, l = []); l.push([x, z]); }
}

// ------------------------------------------------------------------ construção desenhada (cômodos)
const ROOM_FLOOR = {
  living: ['parquet', 'planks'], kitchen: ['tiles', 'stone'], bathroom: ['tiles', 'stone'], bedroom: ['carpet', 'planks'], office: ['parquet', 'planks'],
  lobby: ['marble', 'stone'], apartment: ['parquet', 'planks'], storage: ['concrete', 'planks'], hall: ['parquet', 'planks'], tavern: ['planks', 'planks'], corridor: ['tiles', 'stone'],
};
const floorFor = (type, modern) => ROOM_TYPES[type]?.floor?.[modern ? 'modern' : 'medieval'] || ROOM_FLOOR[type]?.[modern ? 0 : 1] || (modern ? 'parquet' : 'planks');
function subtract(pieces, lo, hi) {
  const out = [];
  for (const [a, b] of pieces) {
    if (hi <= a + 1e-6 || lo >= b - 1e-6) { out.push([a, b]); continue; }
    if (lo - a > 0.05) out.push([a, lo]);
    if (b - hi > 0.05) out.push([hi, b]);
  }
  return out;
}
function mergeIv(list) {
  list.sort((p, q) => p[0] - q[0]);
  const out = [];
  for (const [a, b] of list) { const l = out[out.length - 1]; if (l && a <= l[1] + 0.01) l[1] = Math.max(l[1], b); else out.push([a, b]); }
  return out;
}
function sideOf(r, d) {
  if (d.axis === 'x') {
    if (d.t1 <= r.z0 + 0.01 || d.t0 >= r.z1 - 0.01) return null;
    if (Math.abs(d.c - r.x0) < 0.01) return 'left';
    if (Math.abs(d.c - r.x1) < 0.01) return 'right';
  } else {
    if (d.t1 <= r.x0 + 0.01 || d.t0 >= r.x1 - 0.01) return null;
    if (Math.abs(d.c - r.z0) < 0.01) return 'back';
    if (Math.abs(d.c - r.z1) < 0.01) return 'front';
  }
  return null;
}
/** Retângulos (cômodos) que cobrem uma grade de células (maiores primeiro) — telhado por ala. */
function wings(rects, cell = 0.75) {
  const b = rects.reduce((a, r) => ({ x0: Math.min(a.x0, r.x0), x1: Math.max(a.x1, r.x1), z0: Math.min(a.z0, r.z0), z1: Math.max(a.z1, r.z1) }), { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });
  const w = Math.round((b.x1 - b.x0) / cell), d = Math.round((b.z1 - b.z0) / cell);
  if (w <= 0 || d <= 0 || w * d > 40000) return [b];
  const m = new Uint8Array(w * d);
  for (const r of rects) for (let j = Math.round((r.z0 - b.z0) / cell); j < Math.round((r.z1 - b.z0) / cell); j++) for (let i = Math.round((r.x0 - b.x0) / cell); i < Math.round((r.x1 - b.x0) / cell); i++) if (i >= 0 && j >= 0 && i < w && j < d) m[j * w + i] = 1;
  const out = [];
  for (let guard = 0; guard < 12; guard++) {
    const hgt = new Int32Array(w);
    let best = null, bestA = 0;
    for (let j = 0; j < d; j++) {
      for (let i = 0; i < w; i++) hgt[i] = m[j * w + i] ? hgt[i] + 1 : 0;
      const st = [];
      for (let i = 0; i <= w; i++) {
        const hh = i < w ? hgt[i] : 0;
        let start = i;
        while (st.length && st[st.length - 1][1] >= hh) { const [si, sh] = st.pop(); const a = sh * (i - si); if (a > bestA) { bestA = a; best = { i0: si, i1: i - 1, j0: j - sh + 1, j1: j }; } start = si; }
        st.push([start, hh]);
      }
    }
    if (!best || bestA < 4) break;
    for (let j = best.j0; j <= best.j1; j++) for (let i = best.i0; i <= best.i1; i++) m[j * w + i] = 0;
    out.push({ x0: b.x0 + best.i0 * cell, x1: b.x0 + (best.i1 + 1) * cell, z0: b.z0 + best.j0 * cell, z1: b.z0 + (best.j1 + 1) * cell });
  }
  return out.length ? out : [b];
}

/**
 * Construção a partir de cômodos desenhados (mundo, retângulos encostados). o = { style, material, roof, seed, furnish,
 * lights, theme, face:[vx,vz] (para onde fica a estrada) } → { entities, groupId, rect, building, front, rooms, doors, rectangular }
 */
export function buildDrawnBuilding(rooms, o = {}) {
  const modern = o.style === 'modern', style = modern ? 'modern' : 'medieval';
  const R = makeRng(`${o.seed}-casa-desenhada`);
  const rects = rooms.map(r => ({ x0: r3(r.x0), x1: r3(r.x1), z0: r3(r.z0), z1: r3(r.z1), type: ROOM_TYPES[r.type] ? r.type : 'living' }));
  const bb = rects.reduce((a, r) => ({ x0: Math.min(a.x0, r.x0), x1: Math.max(a.x1, r.x1), z0: Math.min(a.z0, r.z0), z1: Math.max(a.z1, r.z1) }), { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });
  const area = rects.reduce((s, r) => s + (r.x1 - r.x0) * (r.z1 - r.z0), 0);
  const material = o.material || (modern ? R.pick(['plaster', 'brick', 'concrete']) : R.pick(['wood', 'stone', 'brick', 'plaster']));
  const roof = o.roof || (modern ? 'flat' : 'gable');
  const face = o.face || [0, 1];
  const fw = modern ? 1.0 : 1.2;
  // ---- contorno retangular: mesma montagem das casas geradas (energia, interruptores, ar-condicionado)
  if (Math.abs(area - (bb.x1 - bb.x0) * (bb.z1 - bb.z0)) < 0.05) {
    const rot = rotToward(face[0], face[1]), th = rot * DEG, c = Math.cos(th), s = Math.sin(th);
    const cx = (bb.x0 + bb.x1) / 2, cz = (bb.z0 + bb.z1) / 2;
    const loc = (X, Z) => { const dx = X - cx, dz = Z - cz; return [r3(dx * c - dz * s), r3(dx * s + dz * c)]; };
    const local = rects.map(r => { const a = loc(r.x0, r.z0), b = loc(r.x1, r.z1); return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]), type: r.type }; });
    const W = r3(rot % 180 ? bb.z1 - bb.z0 : bb.x1 - bb.x0), D = r3(rot % 180 ? bb.x1 - bb.x0 : bb.z1 - bb.z0);
    const front = local.filter(r => Math.abs(r.z1 - D / 2) < 0.02).sort((p, q) => (q.x1 - q.x0) - (p.x1 - p.x0))[0] || local[0];
    const lo = front.x0 + 0.5 + fw / 2, hi = front.x1 - 0.5 - fw / 2;
    const fx = hi > lo ? snapTo(R.range(lo, hi), 0.25) : (front.x0 + front.x1) / 2;
    const res = buildFromPlan({ style, material, seed: o.seed, origin: [r3(cx), r3(cz)], rotation: rot, baseY: 0, furnish: o.furnish !== false, roof, power: modern, theme: o.theme || style, groupId: uid('desenho-') },
      { W, D, floors: [{ rooms: local }], entrance: { x: r3(clamp(fx, front.x0 + fw / 2 + 0.2, front.x1 - fw / 2 - 0.2) + W / 2), width: fw }, prefix: 'desenho-' });
    if (o.lights === false) res.entities = res.entities.filter(e => e.kind !== 'light');
    const fp = res.builder.P(0, D / 2 + 2);
    return { entities: res.entities, groupId: res.groupId, rect: bb, building: res, front: fp, rooms: res.rooms, doors: res.doors, rectangular: true, rot };
  }
  // ---- contorno qualquer (L, T, U…): paredes externas no contorno da união dos cômodos
  const groupId = uid('desenho-');
  const B = new Builder({ groupId, origin: [0, 0], rotation: 0, baseY: 0, theme: o.theme || style });
  const wallT = { wood: 0.25, stone: 0.4, brick: 0.3, metal: 0.15, concrete: 0.3, plaster: 0.25 }[material] ?? 0.25;
  const innerMat = modern ? 'plaster' : (material === 'stone' ? 'stone' : 'wood');
  const doorColor = modern ? '#e9e5dc' : '#6b4426', winColor = modern ? '#d8d8d8' : '#4a3424';
  const shared = sharedEdges(rects, 0.05);
  const ext = [];
  rects.forEach((r, ri) => {
    for (const s of [{ side: 'back', axis: 'z', c: r.z0, lo: r.x0, hi: r.x1, out: [0, -1] }, { side: 'front', axis: 'z', c: r.z1, lo: r.x0, hi: r.x1, out: [0, 1] },
      { side: 'left', axis: 'x', c: r.x0, lo: r.z0, hi: r.z1, out: [-1, 0] }, { side: 'right', axis: 'x', c: r.x1, lo: r.z0, hi: r.z1, out: [1, 0] }]) {
      let pieces = [[s.lo, s.hi]];
      for (const e of shared) if (e.axis === s.axis && Math.abs(e.c - s.c) < 0.01 && (e.i === ri || e.j === ri)) pieces = subtract(pieces, e.lo, e.hi);
      for (const [lo, hi] of pieces) if (hi - lo > 0.05) ext.push({ ri, ...s, lo, hi });
    }
  });
  // paredes externas (unidas por linha e lado)
  const lines = new Map();
  for (const e of ext) { const k = `${e.axis}${r3(e.c)}${e.out.join()}`; (lines.get(k) || lines.set(k, { e, iv: [] }).get(k)).iv.push([e.lo, e.hi]); }
  for (const { e, iv } of lines.values()) for (const [lo, hi] of mergeIv(iv)) B.wall(e.axis === 'x' ? [e.c, lo] : [lo, e.c], e.axis === 'x' ? [e.c, hi] : [hi, e.c], { thickness: wallT, material, level: 0, name: 'Parede externa' });
  // paredes internas
  const inner = new Map();
  for (const e of shared) { const k = `${e.axis}${r3(e.c)}`; (inner.get(k) || inner.set(k, { e, iv: [] }).get(k)).iv.push([e.lo, e.hi]); }
  for (const { e, iv } of inner.values()) for (const [lo, hi] of mergeIv(iv)) B.wall(e.axis === 'x' ? [e.c, lo] : [lo, e.c], e.axis === 'x' ? [e.c, hi] : [hi, e.c], { thickness: 0.12, material: innerMat, level: 0, name: 'Parede interna' });
  // árvore de portas entre cômodos vizinhos
  const hub = k => !!ROOM_TYPES[rects[k].type]?.hub;
  const leaf = k => !!ROOM_TYPES[rects[k].type]?.leaf;
  const areaOf = r => (r.x1 - r.x0) * (r.z1 - r.z0);
  let root = 0;
  rects.forEach((r, k) => { const sc = areaOf(r) + (hub(k) ? 1000 : 0); if (sc > areaOf(rects[root]) + (hub(root) ? 1000 : 0)) root = k; });
  const plan = planDoors(rects, root, makeRng(`${o.seed}-portas`), { pref: (a, b) => (hub(a) ? 3 : 0) + (hub(b) ? 1 : 0), leaf: k => leaf(k) && k !== root, dw: 0.9 });
  const doors = [];
  for (const d of plan.doors) {
    const ent = B.door(d.axis === 'x' ? [d.c, d.t0] : [d.t0, d.c], d.axis === 'x' ? [d.c, d.t1] : [d.t1, d.c], { level: 0, color: doorColor, height: 2.1, swing: R.chance(0.5) ? 1 : -1, name: 'Porta interna' });
    doors.push({ ...d, ent });
  }
  // porta de entrada: no cômodo principal, na fachada mais virada para a estrada (e uma para cada cômodo isolado)
  const fl = Math.hypot(face[0], face[1]) || 1, fdir = [face[0] / fl, face[1] / fl];
  const outer = [];
  const addEntrance = (k, name) => {
    const cand = ext.filter(e => e.ri === k && e.hi - e.lo >= fw + 1).sort((p, q) => (q.out[0] * fdir[0] + q.out[1] * fdir[1]) - (p.out[0] * fdir[0] + p.out[1] * fdir[1]) || (q.hi - q.lo) - (p.hi - p.lo));
    const e = cand[0];
    if (!e) return false;
    const lo = e.lo + 0.5 + fw / 2, hi = e.hi - 0.5 - fw / 2;
    const t = hi > lo ? clamp(snapTo((lo + hi) / 2 + R.range(-0.3, 0.3) * (hi - lo), 0.25), lo, hi) : (e.lo + e.hi) / 2;
    const d = { axis: e.axis, c: e.c, t0: r3(t - fw / 2), t1: r3(t + fw / 2), from: -1, to: k, ext: e };
    d.ent = B.door(e.axis === 'x' ? [e.c, d.t0] : [d.t0, e.c], e.axis === 'x' ? [e.c, d.t1] : [d.t1, e.c], { level: 0, color: doorColor, height: 2.2, swing: 1, name });
    outer.push(d);
    return true;
  };
  if (!addEntrance(root, 'Porta de entrada')) for (let k = 0; k < rects.length && !outer.length; k++) addEntrance(k, 'Porta de entrada');
  for (const k of plan.unreachable) addEntrance(k, 'Porta');
  // janelas (por cômodo, nas fachadas sem porta)
  const winW = modern ? 1.5 : 1.1, winH = modern ? 1.5 : 1.2, winSill = modern ? 0.8 : 0.9;
  const winByRoom = rects.map(() => []);
  rects.forEach((r, k) => {
    const td = ROOM_TYPES[r.type] || {};
    if (td.windows === false) return;
    const mine = ext.filter(e => e.ri === k).sort((p, q) => (q.hi - q.lo) - (p.hi - p.lo)).slice(0, td.smallWindow ? 1 : areaOf(r) >= 16 ? 2 : 1);
    for (const e of mine) {
      const small = !!td.smallWindow, ww = small ? 0.7 : winW;
      const lo = e.lo + 0.6, hi = e.hi - 0.6, len = hi - lo;
      if (len < ww + 0.2) continue;
      const n = clamp(Math.floor((len + 1.2) / 4), 1, 4);
      const avoid = outer.filter(d => d.axis === e.axis && Math.abs(d.c - e.c) < 0.01).map(d => [d.t0, d.t1]);
      for (let q = 0; q < n; q++) {
        const cc = lo + (q + 0.5) * (len / n), t0 = cc - ww / 2, t1 = cc + ww / 2;
        if (avoid.some(([a, b]) => t0 < b + 0.4 && t1 > a - 0.4)) continue;
        B.window(e.axis === 'x' ? [e.c, r3(t0)] : [r3(t0), e.c], e.axis === 'x' ? [e.c, r3(t1)] : [r3(t1), e.c], { level: 0, sill: small ? 1.5 : winSill, height: small ? 0.6 : winH, color: winColor, name: 'Janela' });
        winByRoom[k].push({ side: e.side, t0: r3(t0), t1: r3(t1) });
      }
    }
  });
  // pisos, mobília e luzes por cômodo
  const roomsMeta = [];
  rects.forEach((r, k) => {
    const fm = floorFor(r.type, modern);
    B.prop('floor', (r.x0 + r.x1) / 2, 0.02, (r.z0 + r.z1) / 2, 0, { name: 'Piso', collider: 'none', level: 0, surface: FOOT[fm] || 'wood', params: { w: r3(r.x1 - r.x0), d: r3(r.z1 - r.z0), thickness: 0.1, material: fm } });
    const openings = [];
    for (const d of [...doors, ...outer]) { const sd = sideOf(r, d); if (sd) openings.push({ side: sd, t0: d.t0, t1: d.t1, door: d, depth: 1.1 }); }
    const extSide = sd => ext.some(e => e.ri === k && e.side === sd);
    const insets = { back: extSide('back') ? wallT / 2 + 0.02 : 0.08, front: extSide('front') ? wallT / 2 + 0.02 : 0.08, left: extSide('left') ? wallT / 2 + 0.02 : 0.08, right: extSide('right') ? wallT / 2 + 0.02 : 0.08 };
    const room = { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y: 0.02, level: 0, insets, openings, windows: winByRoom[k], circuit: null, type: r.type };
    const td = ROOM_TYPES[r.type] || {};
    roomsMeta.push({ L: 0, type: r.type, label: td.label || r.type, x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, circuit: null });
    const F = new Furnisher(B, room, makeRng(`${o.seed}-${r.x0}-${r.z0}`));
    const ctx = { B, F, room, R: F.R, type: r.type, style, modern, detail: o.furnish === false ? 'none' : 'full', L: 0, by: 0, plan: { title: 'Construção' }, o: { theme: o.theme || null, seed: o.seed }, rect: r, circuit: null, area: areaOf(r) };
    if (o.furnish !== false) { try { furnishRoom(ctx); } catch (err) { console.warn('[desenho] mobília', r.type, err); } }
    if (o.lights !== false) { try { if (td.lights) td.lights(ctx); else defaultLights(ctx); } catch (err) { console.warn('[desenho] luz', err); } }
    if (o.furnish !== false) F.ensurePassable(openings.map(op => F.doorPoint(op, 0.5)));
  });
  // telhado por ala (retângulos que cobrem a planta)
  if (roof !== 'none') {
    const rmat = modern ? (roof === 'flat' ? 'concrete' : 'metal') : (material === 'wood' ? 'thatch' : 'roof-tiles');
    const ov = roof === 'flat' ? 0.1 : (modern ? 0.25 : 0.45);
    let top = 0;
    for (const w of wings(rects)) {
      const W = w.x1 - w.x0, D = w.z1 - w.z0;
      const rh = roof === 'flat' ? 0.75 : roof === 'shed' ? 1.2 : clamp(Math.min(W, D) * 0.38, 1.2, 3.6);
      top = Math.max(top, rh);
      B.prop('roof', (w.x0 + w.x1) / 2, FLOOR_H, (w.z0 + w.z1) / 2, 0, { name: 'Telhado', collider: 'none', level: 1, surface: 'tile', params: { w: r3(W + wallT), d: r3(D + wallT), height: r3(rh), style: roof, material: rmat, gableMaterial: material, overhang: ov }, extra: { roof: true, roofHidden: false } });
    }
    const pad = roof === 'flat' ? 0.1 : 0.5;
    const footprint = { minX: r3(bb.x0 - pad), maxX: r3(bb.x1 + pad), minZ: r3(bb.z0 - pad), maxZ: r3(bb.z1 + pad), bottom: 0, top: r3(FLOOR_H + top) };
    for (const e of B.ents) if (e.kind === 'prop' && e.roof) e.footprint = footprint;
  }
  if (o.lights === false) B.ents = B.ents.filter(e => e.kind !== 'light');
  const fd = outer[0];
  const front = fd ? [r3((fd.axis === 'x' ? fd.c : (fd.t0 + fd.t1) / 2) + fd.ext.out[0] * 2), r3((fd.axis === 'z' ? fd.c : (fd.t0 + fd.t1) / 2) + fd.ext.out[1] * 2)] : null;
  return { entities: B.ents, groupId, rect: bb, building: { rooms: roomsMeta, builder: B, groupId }, front, rooms: roomsMeta, doors: [...doors, ...outer], rectangular: false, unreachable: plan.unreachable };
}

/** Separa cômodos em construções conexas (encostados por ≥ 0,5 m) e descarta sobreposições. */
function splitBuildings(rooms) {
  const keep = [];
  for (const r of rooms) {
    if (keep.some(q => r.x0 < q.x1 - 0.05 && r.x1 > q.x0 + 0.05 && r.z0 < q.z1 - 0.05 && r.z1 > q.z0 + 0.05)) continue; // sobreposto: fica o primeiro
    keep.push(r);
  }
  const par = keep.map((_, i) => i);
  const find = i => (par[i] === i ? i : (par[i] = find(par[i])));
  for (const e of sharedEdges(keep, 0.5)) par[find(e.i)] = find(e.j);
  const groups = new Map();
  keep.forEach((r, i) => { const k = find(i); (groups.get(k) || groups.set(k, []).get(k)).push(r); });
  return { groups: [...groups.values()], dropped: rooms.length - keep.length };
}

// ------------------------------------------------------------------ obstáculos de uma cena existente
/** Retângulos ocupados por entidades da cena (para "Desenhar sobre o mapa atual"). */
export function sceneObstacles(ents) {
  const out = [];
  for (const e of ents) {
    if (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') { if (!e.a || !e.b) continue; const t = (e.thickness || 0.2) / 2 + 0.3; out.push({ x0: Math.min(e.a[0], e.b[0]) - t, x1: Math.max(e.a[0], e.b[0]) + t, z0: Math.min(e.a[1], e.b[1]) - t, z1: Math.max(e.a[1], e.b[1]) + t }); continue; }
    if (e.kind === 'water') {
      if (Array.isArray(e.path)) continue; // rio vira elemento detectado
      const s = e.size || [3, 3], p = e.position || [0, 0, 0], r = Math.max(s[0], s[1]) / 2 + 1;
      if (!e.infinite) out.push({ x0: p[0] - r, x1: p[0] + r, z0: p[2] - r, z1: p[2] + r });
      continue;
    }
    if (!e.position || e.kind === 'terrain' || e.kind === 'light' || e.kind === 'sound' || e.kind === 'note' || e.kind === 'reverb') continue;
    const [x, , z] = e.position;
    if (e.kind === 'prop' && e.primitive === 'floor') { const w = e.params?.w || 1, d = e.params?.d || 1, ry = e.rotation?.[1] || 0, c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)); const hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2; out.push({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd }); continue; }
    if (e.kind === 'prop' && e.roof) continue;
    const id = String(e.primitive || '');
    const key = id.startsWith('pack:') ? id.slice(5) : id;
    if (PACK[key]) { out.push(itemBox(key, x, z, e.rotation?.[1] || 0, 0.2)); continue; }
    out.push({ x0: x - 0.6, x1: x + 0.6, z0: z - 0.6, z1: z + 0.6 });
  }
  return out;
}

// ------------------------------------------------------------------ gerador
/**
 * Gera o mapa do desenho. o = { seed?, skipScene (não gera os elementos vindos da cena), obstacles:[rects] }
 * → { entities, scene, report }
 */
export function generateFromDrawing(drawing, o = {}) {
  const d = normalizeDrawing(drawing);
  const seed = o.seed ?? d.seed;
  const R = makeRng(`desenho-${seed}`);
  const S = d.size, [CX, CZ] = d.center, half = S / 2;
  const modern = d.style === 'modern', medieval = !modern, horror = !!d.horror;
  const sizeId = SIZE_OF(S);
  const night = horror || !!d.night;
  const O = {
    size: sizeId, seed, style: modern ? 'modern' : 'medieval', bsize: sizeId === 'large' ? 'medium' : 'small', furnish: d.auto.furnish, lights: d.auto.lights,
    horror, night, season: o.season, npcs: d.auto.npcs ? undefined : false, maxNpcs: d.auto.npcs ? undefined : 0, theme: undefined, powerOff: false,
  };
  const live = e => !(o.skipScene && e.src === 'scene');
  const report = { roads: 0, rivers: 0, lakes: 0, seas: 0, bridges: 0, zones: [], buildings: [], points: 0, relief: 0, auto: { wanted: 0, placed: 0, kinds: {} }, trees: 0, warnings: [] };
  const G = new Grid(CX - half, CZ - half, S, 1);
  const ents = [];
  const ops = [{ op: 'fill', layer: 'grass' }];
  const F = new Folk(O, R, ents);
  const built = []; // { it, res, rect, rot, side, zoneId, auto }
  const used = []; // retângulos usados (quintais da vila)
  // ---------------------------------------------------------------- obstáculos da cena atual
  for (const r of o.obstacles || []) G.markRect(r, OLD);
  // ---------------------------------------------------------------- relevo
  let maxUp = 0, maxDown = 0;
  for (const h of d.relief) { if (h.mode === 'raise') maxUp = Math.max(maxUp, h.height); else maxDown = Math.max(maxDown, h.height); }
  const mh = clamp(Math.ceil(Math.max(3, maxUp + 0.5, maxDown * 4 + 0.5)), 3, 40);
  const hRange = mh * 1.25;
  for (const h of d.relief) {
    if (h.radius) G.markStroke(h.pts, h.radius * 0.8, RELIEF);
    if (!live(h)) continue;
    report.relief++;
    const line = polyLength(h.pts) < h.radius * 0.5;
    // por passada: um toque = 0,012·faixa no centro; um traço ≈ 3,3 toques sobrepostos
    const per = 0.012 * hRange * (line ? 2 : 3.3);
    const passes = clamp(Math.round(h.height / per), 1, 120);
    const pts = [];
    if (line) for (let k = 0; k <= passes; k++) pts.push(h.pts[0]);
    else for (let k = 0; k < passes; k++) pts.push(...(k % 2 ? h.pts.slice().reverse() : h.pts));
    ops.push({ op: 'stroke', layer: 'grass', mode: h.mode, points: pts.map(p => p.map(r3)), radius: r3(h.radius), strength: 1 });
  }
  // ---------------------------------------------------------------- água
  const rivers = d.waters.filter(w => w.kind === 'river');
  const shallow = horror ? '#3d4a2a' : '#4a9a8e', deep = horror ? '#0e140a' : '#0f3536';
  for (const w of rivers) {
    G.markStroke(w.pts, w.width / 2 + 1.5, WATER);
    if (!live(w)) continue;
    report.rivers++;
    ents.push(createEntity('water', { name: 'Rio', position: [0, 0.15, 0], size: [0, 0], path: w.pts.map(p => p.map(r3)), width: r3(w.width), depth: r3(clamp(w.width * 0.3, 1.2, 3)), flowSpeed: 0.7, waterKind: 'river', shallowColor: shallow, deepColor: deep, floorColor: '#6f6448', waveHeight: 0.03, waveSpeed: 1, foam: true, opacity: 0.9 }));
    ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: w.pts.map(p => p.map(r3)), radius: r3(w.width / 2 + 2), strength: 1 });
    ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: w.pts.map(p => p.map(r3)), radius: r3(w.width / 2 + 1.2), strength: 1 });
  }
  for (const w of d.waters.filter(q => q.kind === 'lake' || q.kind === 'swamp')) {
    const r = Math.max(w.rx, w.rz) + 1.5;
    const b = polyBox([[w.cx - r, w.cz - r], [w.cx + r, w.cz + r]]);
    const [i0, i1, j0, j1] = G.range(b.x0, b.x1, b.z0, b.z1);
    const grow = { ...w, rx: w.rx + 1.5, rz: w.rz + 1.5 };
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (inEllipse(G.cx(i), G.cz(j), grow)) G.set(j * G.n + i, WATER);
    if (!live(w)) continue;
    report.lakes++;
    const before = ents.length;
    cityLake(ents, ops, R, w.cx, w.cz, w.rx * 2, w.rz * 2, { rot: -w.rot, bridge: false, horror, name: w.kind === 'swamp' ? 'Pântano' : 'Lago', kind: w.kind === 'swamp' ? 'swamp' : 'lake' });
    const wat = ents.slice(before).find(e => e.kind === 'water');
    if (wat && w.kind === 'swamp') Object.assign(wat, { shallowColor: '#4b5a2c', deepColor: '#1f2610', floorColor: '#3d3522', opacity: 0.95, depth: 1.2, waveHeight: 0.01, foam: false });
    if (w.kind === 'swamp') {
      const boxes = [];
      for (let k = 0; k < Math.round((w.rx + w.rz) * 0.8); k++) {
        const a = R.range(0, PI * 2), u = Math.cos(a) * (w.rx + 0.8), v = Math.sin(a) * (w.rz + 0.8), c = Math.cos(w.rot), s = Math.sin(w.rot);
        const id = R.pick(['bush', 'mushroom', 'log', 'stump']), x = w.cx + u * c - v * s, z = w.cz + u * s + v * c, rr = R.range(0, 6.28), bx = itemBox(id, x, z, rr, 0.15);
        if (boxes.some(q => bx.x0 < q.x1 && bx.x1 > q.x0 && bx.z0 < q.z1 && bx.z1 > q.z0)) continue;
        boxes.push(bx); cityItem(ents, id, x, 0, z, rr, {});
      }
    }
  }
  for (const w of d.waters.filter(q => q.kind === 'sea')) {
    G.markRect({ x0: w.x0 - 3, x1: w.x1 + 3, z0: w.z0 - 3, z1: w.z1 + 3 }, WATER);
    if (!live(w)) continue;
    report.seas++;
    // passa da borda do mapa: o mar continua além do terreno
    const ex = 40, e = 3;
    const r = { x0: w.x0 <= CX - half + e ? w.x0 - ex : w.x0, x1: w.x1 >= CX + half - e ? w.x1 + ex : w.x1, z0: w.z0 <= CZ - half + e ? w.z0 - ex : w.z0, z1: w.z1 >= CZ + half - e ? w.z1 + ex : w.z1 };
    ents.push(createEntity('water', { name: 'Mar', position: [r3((r.x0 + r.x1) / 2), 0.15, r3((r.z0 + r.z1) / 2)], rotation: [0, 0, 0], size: [r3(r.x1 - r.x0), r3(r.z1 - r.z0)], depth: 4, waterKind: 'sea', shallowColor: horror ? '#3d4a3a' : '#3fb4c8', deepColor: horror ? '#0a1414' : '#06324f', floorColor: '#c9b47c', waveHeight: 0.12, waveSpeed: 0.8, foam: true, opacity: 0.88 }));
    // praia nos lados que ficam dentro do mapa
    const beach = [];
    if (r.x0 === w.x0) beach.push([[w.x0, w.z0], [w.x0, w.z1]]);
    if (r.x1 === w.x1) beach.push([[w.x1, w.z0], [w.x1, w.z1]]);
    if (r.z0 === w.z0) beach.push([[w.x0, w.z0], [w.x1, w.z0]]);
    if (r.z1 === w.z1) beach.push([[w.x0, w.z1], [w.x1, w.z1]]);
    for (const l of beach) { ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: l.map(p => p.map(r3)), radius: 4.5, strength: 1 }); ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: l.map(p => p.map(r3)), radius: 3.5, strength: 1 }); }
  }
  // ---------------------------------------------------------------- estradas (+ pontes onde cruzam rios)
  const streetMat = modern ? 'asphalt' : 'cobblestone';
  const riverNear = (x, z, m = 1.5) => rivers.some(w => polyDist([x, z], w.pts) < w.width / 2 + m);
  for (const rd of d.roads) {
    G.markStroke(rd.pts, rd.width / 2 + 0.8, ROAD);
    if (!live(rd)) continue;
    report.roads++;
    const layer = rd.kind === 'dirt' ? 'dirt' : 'stone';
    ops.push({ op: 'stroke', layer, mode: 'paint', points: rd.pts.map(p => p.map(r3)), radius: r3(rd.width / 2), strength: 1 });
    if (rd.kind !== 'dirt') ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: rd.pts.map(p => p.map(r3)), radius: r3(rd.width / 2 - 0.3), strength: 1 });
    if (rd.kind === 'street') {
      // rua: trechos de piso (asfalto/calçamento) ao longo do traço, interrompidos sobre os rios (a ponte cobre)
      let alt = 0;
      for (let k = 1; k < rd.pts.length; k++) {
        const [ax, az] = rd.pts[k - 1], [bx, bz] = rd.pts[k];
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 0.05) continue;
        const n = Math.max(1, Math.ceil(L / 4));
        let run = null;
        const flush = (t0, t1) => {
          const ext = Math.min(rd.width * 0.25, 1.2);
          const u0 = Math.max(0, t0 * L - (t0 === 0 ? ext : 0)), u1 = Math.min(L, t1 * L) + (t1 >= 1 ? ext : 0);
          const ux = (bx - ax) / L, uz = (bz - az) / L, m = (u0 + u1) / 2;
          cityFloor(ents, modern ? 'Rua' : 'Rua calçada', ax + ux * m, 0.03 + (alt++ % 2) * 0.004, az + uz * m, u1 - u0, rd.width, streetMat, { t: 0.05, rot: r3(Math.atan2(-uz, ux)), surface: 'stone' });
        };
        for (let q = 0; q < n; q++) {
          const t0 = q / n, t1 = (q + 1) / n, mx = ax + (bx - ax) * (t0 + t1) / 2, mz = az + (bz - az) * (t0 + t1) / 2;
          if (riverNear(mx, mz)) { if (run) { flush(run, t0); run = null; } continue; }
          if (run === null) run = t0;
        }
        if (run !== null) flush(run, 1);
      }
      // postes ao longo da rua
      if (modern) {
        const len = polyLength(rd.pts);
        for (let s = 8, side = 1; s < len - 4; s += 26, side = -side) {
          const p = pointAt(rd.pts, s);
          const x = p[0] + p[3] * side * (rd.width / 2 + 0.9), z = p[1] - p[2] * side * (rd.width / 2 + 0.9);
          if (riverNear(x, z, 2)) continue;
          cityItem(ents, 'streetlight', x, 0, z, 0, {});
          G.markRect({ x0: x - 0.7, x1: x + 0.7, z0: z - 0.7, z1: z + 0.7 }, ROAD);
          if (night && d.auto.lights) cityLight(ents, x, 5.3, z, { name: 'Poste' });
        }
      }
    }
  }
  // pontes automáticas: estrada × rio
  const bridges = [];
  for (const rd of d.roads) for (const w of rivers) {
    if (!live(rd) && !live(w)) continue;
    for (let i = 1; i < rd.pts.length; i++) for (let j = 1; j < w.pts.length; j++) {
      const hit = segHit(rd.pts[i - 1], rd.pts[i], w.pts[j - 1], w.pts[j]);
      if (!hit || bridges.some(b => Math.hypot(b[0] - hit[0], b[1] - hit[1]) < 6)) continue;
      const dx = rd.pts[i][0] - rd.pts[i - 1][0], dz = rd.pts[i][1] - rd.pts[i - 1][1];
      // comprimento: largura do rio medida ao longo da estrada (ângulo entre os dois)
      const wx = w.pts[j][0] - w.pts[j - 1][0], wz = w.pts[j][1] - w.pts[j - 1][1];
      const sin = Math.abs(dx * wz - dz * wx) / ((Math.hypot(dx, dz) * Math.hypot(wx, wz)) || 1);
      const len = clamp(w.width / Math.max(0.35, sin) + 6, 8, 60);
      bridges.push(hit);
      ents.push(createEntity('prop', { name: 'Ponte', primitive: 'water:bridge', position: [r3(hit[0]), 0, r3(hit[1])], rotation: [0, r3(Math.atan2(-dz, dx)), 0], params: { length: r3(len), width: r3(clamp(rd.width, 2.4, 9)), pier: false, rails: true }, collider: 'none', surface: 'wood', locked: true, noCompanions: true }));
      report.bridges++;
    }
  }
  // ---------------------------------------------------------------- zonas: máscara e reservas
  d.zones.forEach((z, zi) => G.eachInPoly(z.pts, k => { if (!G.zone[k]) G.zone[k] = zi + 1; }));
  for (const z of d.zones) if (!live(z)) G.markPoly(z.pts, OLD);
  // ---------------------------------------------------------------- construções desenhadas (cômodos)
  for (const b of d.buildings) {
    const all = b.rooms;
    const box = all.reduce((a, r) => ({ x0: Math.min(a.x0, r.x0), x1: Math.max(a.x1, r.x1), z0: Math.min(a.z0, r.z0), z1: Math.max(a.z1, r.z1) }), { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });
    G.markRect({ x0: box.x0 - 1, x1: box.x1 + 1, z0: box.z0 - 1, z1: box.z1 + 1 }, BUILT);
  }
  G.roadField();
  for (const b of d.buildings) {
    if (!live(b)) continue;
    const { groups, dropped } = splitBuildings(b.rooms);
    if (dropped) report.warnings.push(`${dropped} cômodo(s) sobreposto(s) ignorado(s)`);
    groups.forEach((rooms, gi) => {
      const box = rooms.reduce((a, r) => ({ x0: Math.min(a.x0, r.x0), x1: Math.max(a.x1, r.x1), z0: Math.min(a.z0, r.z0), z1: Math.max(a.z1, r.z1) }), { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity });
      const cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2;
      const face = G.roadDir(cx, cz) || [CX - cx, CZ - cz + 1e-3];
      const res = buildDrawnBuilding(rooms, { style: b.style || O.style, material: b.material, roof: b.roof, seed: `${seed}-${b.id}-${gi}`, furnish: O.furnish, lights: O.lights, face, theme: horror ? 'horror' : undefined });
      ents.push(...res.entities);
      const residential = rooms.some(r => /living|bedroom|kitchen|hall|apartment/.test(r.type));
      const it = { kind: (box.x1 - box.x0) * (box.z1 - box.z0) > 80 ? 'house-large' : 'house-small', W: box.x1 - box.x0, D: box.z1 - box.z0, seed: `${seed}-${b.id}` };
      built.push({ it, res, rect: box, rot: res.rot ?? 0, side: null, drawn: b.id, residential });
      used.push(box);
      report.buildings.push({ id: b.id, groupId: res.groupId, rooms: rooms.length, rectangular: res.rectangular, walls: res.entities.filter(e => e.kind === 'wall').length, doors: res.entities.filter(e => e.kind === 'door').length, windows: res.entities.filter(e => e.kind === 'window').length, furniture: res.entities.filter(e => e.kind === 'prop' && String(e.primitive).startsWith('pack:')).length, box, unreachable: res.unreachable?.length || 0 });
    });
  }
  // ---------------------------------------------------------------- colocação de construções (zonas e automático)
  const blockedS = () => G.sat(null, 'build'); // BLOCK_BUILD = qualquer código ocupado
  const counter = {};
  const nextK = kind => (counter[kind] = (counter[kind] || 0) + 1);
  /** Melhor lugar para um retângulo W×D (frente para a estrada). inside(rect) → bool. Lembra o que não coube (mesma
   *  ocupação: nada maior cabe) para não varrer de novo. Desempate: encosta no canto inicial da área (fileiras). */
  const failed = new Map();
  function findSpot(W, D, { box, inside, step = 1, gap = 1.6, setback = 2, centroid, near = null }) {
    const memo = failed.get(inside) || [];
    if (memo.some(f => f.ver === G.ver && Math.min(W, D) >= Math.min(f.W, f.D) && Math.max(W, D) >= Math.max(f.W, f.D) && gap >= f.gap)) return null;
    const Sb = blockedS();
    let best = null, bestS = Infinity;
    const hasRoad = !!G.road;
    for (let z = box.z0; z <= box.z1; z += step) for (let x = box.x0; x <= box.x1; x += step) {
      const k = G.at(x, z);
      if (near && G.rdist[k] > near) continue;
      if (BLOCK_BUILD(G.m[k])) continue; // centro ocupado: nenhuma rotação cabe
      const main = hasRoad ? G.rrot[k] : rotToward(centroid[0] - x, centroid[1] - z + 1e-3);
      for (const [rot, pen] of [[main, 0], [(main + 90) % 360, 4], [(main + 270) % 360, 4], [(main + 180) % 360, 8]]) {
        const ww = rot % 180 ? D : W, dd = rot % 180 ? W : D;
        const x0 = x - ww / 2, x1 = x + ww / 2, z0 = z - dd / 2, z1 = z + dd / 2;
        if (G.count(Sb, x0 - gap, x1 + gap, z0 - gap, z1 + gap) > 0) continue;
        const rect = { x0, x1, z0, z1 };
        if (!inside(rect)) continue;
        let s = pen + R.next() * 0.25 + 0.04 * ((x - box.x0) + (z - box.z0));
        if (hasRoad) { const dr = G.roadDist(x + Math.sin(rot * DEG) * D / 2, z + Math.cos(rot * DEG) * D / 2); s += Math.abs(dr - setback) + (dr > 30 ? 15 : 0); }
        else s += Math.hypot(x - centroid[0], z - centroid[1]) * 0.4;
        if (s < bestS) { bestS = s; best = { cx: r3(x), cz: r3(z), rot, rect }; }
        break; // a melhor rotação que cabe neste ponto
      }
    }
    if (!best) { memo.push({ W, D, gap, ver: G.ver }); failed.set(inside, memo); }
    return best;
  }
  /** Constrói o item já posicionado e registra (grade, quintal, NPCs depois). */
  function place(it, spot, extra = {}) {
    const res = buildItem(it, O, [spot.cx, spot.cz], spot.rot, 0);
    if (!res) return null;
    ents.push(...res.entities);
    G.markRect({ x0: spot.rect.x0 - 1, x1: spot.rect.x1 + 1, z0: spot.rect.z0 - 1, z1: spot.rect.z1 + 1 }, BUILT);
    const p = { it, res, rect: spot.rect, rot: spot.rot, side: SIDE_OF_ROT[spot.rot], cx: spot.cx, cz: spot.cz, ...extra };
    built.push(p);
    used.push(spot.rect);
    return p;
  }
  /** Estabelecimento genérico registrado (sem os dados de cidade): gera, mede, posiciona. */
  function placeGeneric(id, area, label) {
    let probe;
    try { probe = generateEstablishment(id, { seed: `${seed}-${id}-${nextK(id)}`, size: sizeId === 'large' ? 'medium' : sizeId, style: O.style }); } catch (err) { report.warnings.push(`${label}: ${err.message}`); return null; }
    const sz = probe.building?.size || probe.size || (() => { const b = polyBox(probe.entities.filter(e => e.position).map(e => [e.position[0], e.position[2]])); return [b.x1 - b.x0, b.z1 - b.z0]; })();
    const spot = findSpot(sz[0] + 1, sz[1] + 1, area);
    if (!spot) return null;
    let res;
    try { res = generateEstablishment(id, { seed: probe._seed || `${seed}-${id}-${counter[id]}`, size: sizeId === 'large' ? 'medium' : sizeId, style: O.style, place: { origin: [spot.cx, spot.cz], rotation: spot.rot, baseY: 0 } }); } catch (err) { report.warnings.push(`${label}: ${err.message}`); return null; }
    if (!res.front) { offsetEntities(res.entities, spot.cx, spot.cz); res.entities = res.entities.filter(e => e.kind !== 'terrain'); }
    ents.push(...res.entities);
    G.markRect({ x0: spot.rect.x0 - 1, x1: spot.rect.x1 + 1, z0: spot.rect.z0 - 1, z1: spot.rect.z1 + 1 }, BUILT);
    return { res, rect: spot.rect, generic: true };
  }
  // dentro da zona (tol = quanto o retângulo pode passar do contorno desenhado)
  const zoneInside = (zi, tol = 0.5) => { const S2 = G.sat((c, k) => G.zone[k] !== zi + 1, 'zone' + zi, true); return rect => G.count(S2, rect.x0 + tol, rect.x1 - tol, rect.z0 + tol, rect.z1 - tol) === 0; };
  const drawn = {}; // quantas de cada tipo foram desenhadas (contam no automático)
  const houseKind = (z, area, k) => {
    const want = z.house && z.house !== 'auto' ? z.house : null;
    if (want && CITY_KINDS[want] && !(CITY_KINDS[want].modern && !modern)) return want;
    return area < 160 || R.chance(0.7) ? 'house-small' : 'house-large';
  };
  const order = { shop: 0, house: 1, dungeon: 2, cemetery: 3, plaza: 4, camp: 5, horror: 6, farm: 7, field: 8, forest: 9 };
  const zoneList = d.zones.map((z, zi) => ({ z, zi })).filter(({ z }) => live(z)).sort((a, b) => order[a.z.type] - order[b.z.type]);
  for (const { z, zi } of zoneList) {
    const area = polyArea(z.pts), box = polyBox(z.pts), cen = polyCentroid(z.pts);
    const zr = { id: z.id, type: z.type, wanted: 0, placed: 0, groups: [], fill: z.type === 'house' && z.count == null };
    report.zones.push(zr);
    const inside = zoneInside(zi);
    const step = clamp(Math.sqrt(area) / 45, 0.75, 2);
    if (z.type === 'house') {
      const max = z.count ?? clamp(Math.floor(area / 110), 1, 40);
      zr.wanted = max;
      for (let k = 0; k < max; k++) {
        let kind = houseKind(z, area, k);
        let it = makeItem(kind, O, R, nextK(kind));
        let spot = findSpot(it.W + (it.extW || 0), it.D, { box, inside, step, gap: 1.6, setback: 2.2, centroid: cen });
        if (!spot && kind !== 'house-small') { kind = 'house-small'; it = makeItem(kind, O, R, nextK(kind)); spot = findSpot(it.W, it.D, { box, inside, step, gap: 1.4, setback: 2.2, centroid: cen }); }
        if (!spot) break;
        const p = place(it, spot, { zoneId: z.id });
        if (p) { zr.placed++; zr.groups.push(p.res.groupId); drawn[kind] = (drawn[kind] || 0) + 1; }
      }
      if (zr.placed < zr.wanted && z.count != null) report.warnings.push(`Casas: ${zr.placed}/${zr.wanted} couberam na zona`);
    } else if (z.type === 'shop') {
      const kind = z.est || 'shop';
      const n = z.count ?? 1;
      zr.wanted = n;
      for (let k = 0; k < n; k++) {
        if (CITY_KINDS[kind] && !CITY_KINDS[kind].house) {
          // o maior que couber; aperta a folga e aceita passar um pouco do contorno antes de desistir
          let done = null;
          const loose = zoneInside(zi, 2);
          for (const [bs, gap, ins] of [['large', 1.2, inside], ['medium', 1.2, inside], ['small', 1.2, inside], ['small', 0.4, inside], ['small', 0.4, loose]]) {
            const it = makeItem(kind, { ...O, bsize: bs }, R, nextK(kind));
            const spot = findSpot(it.W + (it.extW || 0), it.D, { box: { x0: box.x0 - 2, x1: box.x1 + 2, z0: box.z0 - 2, z1: box.z1 + 2 }, inside: ins, step, gap, setback: 1.2, centroid: cen });
            if (spot) { done = place(it, spot, { zoneId: z.id }); break; }
          }
          if (!done) { report.warnings.push(`${CITY_KINDS[kind].label}: não coube na zona desenhada`); break; }
          zr.placed++; zr.groups.push(done.res.groupId); drawn[kind] = (drawn[kind] || 0) + 1;
        } else {
          const g = placeGeneric(kind, { box, inside, step, gap: 1.2, setback: 1.2, centroid: cen }, kind);
          if (!g) { report.warnings.push(`${kind}: não coube na zona desenhada`); break; }
          zr.placed++; if (g.res.groupId || g.res.building?.groupId) zr.groups.push(g.res.groupId || g.res.building.groupId);
        }
      }
    } else {
      const rect = inscribedRect(G, z.pts);
      const w = rect ? rect.x1 - rect.x0 : 0, dd = rect ? rect.z1 - rect.z0 : 0;
      zr.wanted = 1;
      if (z.type === 'plaza') {
        const variant = z.variant && z.variant !== 'auto' ? z.variant : (medieval ? 'market' : 'park');
        if (variant === 'park' && rect && w >= 10 && dd >= 10) { buildPark(rect, ents, ops, R, F, { medieval, lights: O.lights, horror, season: o.season, lake: !horror, night }); zr.placed++; }
        else { marketPlaza(ents, ops, R, F, z.pts, cen, { medieval, horror, lights: O.lights, night }); zr.placed++; }
        G.markPoly(z.pts, FEATURE);
        drawn.park = (drawn.park || 0) + 1;
      } else if (z.type === 'cemetery') {
        if (rect && w >= 14 && dd >= 16) cemetery(ents, ops, R, rect, O, F);
        else smallGraveyard(ents, ops, R, z.pts, rect || { x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1 }, F);
        zr.placed++;
        G.markPoly(z.pts, FEATURE);
      } else if (z.type === 'dungeon') {
        if (rect && w >= 14 && dd >= 14) { catacombs(ents, ops, R, rect, O); zr.placed++; G.markPoly(z.pts, FEATURE); }
        else report.warnings.push('Masmorra: desenhe uma área de pelo menos 14×14 m');
      } else if (z.type === 'horror') {
        if (rect && w >= 8 && dd >= 8) {
          const kind = z.variant && z.variant !== 'auto' ? z.variant : R.pick(['ritual', 'hanging', 'massgrave', 'gallows']);
          macabre(ents, ops, R, rect, kind, O, F); zr.placed++; G.markPoly(z.pts, FEATURE);
        } else report.warnings.push('Área de terror: desenhe pelo menos 8×8 m');
      } else if (z.type === 'camp') {
        let ok = false;
        if (z.variant === 'monster' && ESTABLISHMENTS.some(e => e.id === 'monster-camp')) {
          const g = placeGeneric('monster-camp', { box, inside, step, gap: 0.5, setback: 3, centroid: cen }, 'Acampamento de monstros');
          if (g) { ok = true; zr.groups.push(g.res.groupId || g.res.camp?.groupId); ops.push(...hatch(z.pts, 'dirt', { radius: 2.2, strength: 0.7 })); }
        }
        if (!ok) travelCamp(ents, ops, R, F, z.pts, rect, cen, O);
        zr.placed++;
        G.markPoly(z.pts, FEATURE);
      } else if (z.type === 'farm') {
        farm(ents, ops, R, F, z.pts, box, O, G, zi);
        zr.placed++;
        G.markPoly(z.pts, FEATURE);
      } else if (z.type === 'field') {
        field(ents, ops, R, z.pts, box, z.variant, O, G);
        zr.placed++;
      } else if (z.type === 'forest') {
        const n = forest(ents, ops, R, z.pts, box, z.variant, O, G, horror);
        zr.placed = n ? 1 : 0;
        report.trees += n;
      }
    }
  }
  // ---------------------------------------------------------------- pontos
  for (const p of d.points) {
    if (!live(p)) { G.markRect({ x0: p.x - 1, x1: p.x + 1, z0: p.z - 1, z1: p.z + 1 }, OLD); continue; }
    const made = pointEntity(p, { ents, R, F, O, rivers, modern, horror, night });
    if (made) report.points++;
    if (p.type !== 'npc' && p.type !== 'monster') G.markRect({ x0: p.x - 1.2, x1: p.x + 1.2, z0: p.z - 1.2, z1: p.z + 1.2 }, FEATURE);
  }
  // ---------------------------------------------------------------- automático: o que não foi desenhado
  if (d.auto.fill) {
    const type = modern ? 'city' : 'village';
    const counts = autoCounts(type, sizeId);
    for (const [k, v] of Object.entries(d.auto.counts || {})) if (k in counts) counts[k] = v;
    if (horror) { counts.church = Math.max(1, counts.church || 0); }
    const items = [];
    for (const [kind, n] of Object.entries(counts)) {
      if (kind === 'park' || !CITY_KINDS[kind] || (CITY_KINDS[kind].modern && !modern)) continue;
      const rest = Math.max(0, n - (drawn[kind] || 0));
      for (let k = 0; k < rest; k++) items.push(makeItem(kind, O, R, nextK(kind)));
    }
    items.sort((a, b) => (b.W + (b.extW || 0)) * b.D - (a.W + (a.extW || 0)) * a.D);
    report.auto.wanted = items.length;
    const Sz = G.sat((c, k) => G.zone[k] !== 0, 'zones', true);
    const free = rect => G.count(Sz, rect.x0 - 1, rect.x1 + 1, rect.z0 - 1, rect.z1 + 1) === 0;
    const mapBox = { x0: CX - half + 4, x1: CX + half - 4, z0: CZ - half + 4, z1: CZ + half - 4 };
    const hasRoad = !!G.road;
    for (const it of items) {
      const K = CITY_KINDS[it.kind];
      const W = it.W + (it.extW || 0), D = it.D;
      const spot = findSpot(W, D, { box: mapBox, inside: free, step: S > 220 ? 2.5 : S > 120 ? 2 : 1.5, gap: K.house ? 2 : 1.4, setback: K.house ? 2.5 : 1.5, centroid: [CX, CZ], near: hasRoad ? Math.max(W, D) / 2 + 6 : null });
      if (!spot) continue;
      const p = place(it, spot, { auto: true });
      if (p) { report.auto.placed++; report.auto.kinds[it.kind] = (report.auto.kinds[it.kind] || 0) + 1; }
    }
    // praças que faltam
    const parks = Math.max(0, (counts.park || 0) - (drawn.park || 0));
    for (let k = 0; k < parks; k++) {
      const spot = findSpot(22, 18, { box: mapBox, inside: free, step: 2, gap: 2, setback: 1.5, centroid: [CX, CZ] });
      if (!spot) break;
      buildPark(spot.rect, ents, ops, R, F, { medieval, lights: O.lights, horror, season: o.season, lake: !horror, night });
      G.markRect(spot.rect, FEATURE);
      report.auto.kinds.park = (report.auto.kinds.park || 0) + 1;
    }
  }
  // quintais (vila) e fachadas (cidade) das construções das zonas/automáticas
  for (const p of built) {
    if (p.drawn || !p.side) continue;
    const K = CITY_KINDS[p.it.kind];
    if (K?.house && medieval) villageYard(ents, p, O, R, used);
    else if (K && !K.house && (K.est || K.custom)) storefront(ents, p, O, R);
  }
  // ---------------------------------------------------------------- árvores soltas (fora das zonas)
  const perTree = { none: 0, few: 900, normal: 420, many: 190 }[d.auto.trees] || 0;
  if (perTree) {
    const want = Math.min(700, Math.round(S * S / perTree));
    const sp = new Spacing();
    const species = horror ? ['dead', 'dead', 'pine'] : modern ? ['oak', 'birch', 'pine'] : ['oak', 'birch', 'oak', 'pine'];
    let n = 0;
    for (let t = 0; n < want && t < want * 12; t++) {
      const x = CX + R.range(-half + 2, half - 2), z = CZ + R.range(-half + 2, half - 2);
      const i = G.ci(x), j = G.cj(z);
      if (i < 0 || j < 0 || i >= G.n || j >= G.n) continue;
      const k = j * G.n + i;
      if (G.zone[k] || BLOCK_TREE(G.m[k]) || G.roadDist(x, z) < 3.5 || !sp.ok(x, z, 3.2)) continue;
      if (G.count(G.sat(c => BLOCK_TREE(c), 'tree'), x - 1.5, x + 1.5, z - 1.5, z + 1.5) > 0) continue;
      sp.add(x, z);
      cityTree(ents, R, x, z, R.pick(species), horror ? 'autumn' : o.season);
      n++;
    }
    report.trees += n;
  }
  // ---------------------------------------------------------------- gente
  if (d.auto.npcs) {
    if (G.road && !horror) for (let k = 0; k < [2, 3, 5][['small', 'medium', 'large'].indexOf(sizeId)] && !F.full; k++) {
      const rd = R.pick(d.roads.filter(live)); if (!rd) break;
      const q = pointAt(rd.pts, R.range(0.2, 0.8) * polyLength(rd.pts));
      const x = q[0] + R.range(-0.8, 0.8), z = q[1] + R.range(-0.8, 0.8);
      const role = modern ? 'citizen' : 'villager';
      F.talk([F.add(x - 0.5, 0, z, { role }), F.add(x + 0.5, 0, z, { role }), R.chance(0.3) ? F.add(x, 0, z + 0.9, { role }) : null]);
    }
    for (const p of R.shuffle(built)) {
      if (p.drawn && !p.residential) continue;
      try { populate(p.it, p.res, F, 0); } catch (err) { console.warn('[desenho] NPCs', err); }
    }
  }
  if (horror && built.length) { try { haunt(ents, built, O, R); } catch (err) { console.warn('[desenho] terror', err); } }
  // ---------------------------------------------------------------- terreno e cena
  const terr = terrainEntity(S + 10, ops, { density: horror ? 6 : modern ? 4 : 5, height: horror ? 0.45 : 0.35, ...(horror ? { color: '#5b6b3a' } : {}) });
  terr.center = [r3(CX), r3(CZ)];
  terr.maxHeight = mh;
  ents.unshift(terr);
  const B = S + 10;
  const scene = {
    name: d.name || 'Mapa desenhado',
    environment: horror
      ? { sky: true, skyPreset: 'night', timeOfDay: 23.5, ambient: 0.65, fog: { enabled: true, color: '#5c6470', density: 0.03, height: 2.2, falloff: 0.7, noise: 0.8 } }
      : night ? { sky: true, skyPreset: 'night', timeOfDay: 21.5, ambient: 0.9, fog: { enabled: false } }
        : { sky: true, skyPreset: 'day', timeOfDay: 11, ambient: 1, fog: { enabled: false } },
    vision: { fogOfWar: true, globalLight: !night },
    weather: horror ? { type: 'groundfog', intensity: 0.65, layers: [] } : { type: 'none', intensity: 0.5, layers: [] },
    background: { color: horror ? '#22251f' : '#4a6b34' },
    grid: { size: 1.5, unit: 'm', type: 'square' },
    bounds: { minX: r3(CX - B / 2), minZ: r3(CZ - B / 2), size: B },
    ...(horror ? { mood: 'horror', grade: { filter: 'horror' } } : {}),
  };
  report.npcs = F.n;
  report.entities = ents.length;
  return { entities: ents, scene, report, drawing: d };
}

/** Ponto a distância s ao longo da polilinha → [x, z, tx, tz] (tangente unitária). */
function pointAt(line, s) {
  if (line.length === 1) return [line[0][0], line[0][1], 1, 0];
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i];
    const L = Math.hypot(bx - ax, bz - az);
    if (s <= L || i === line.length - 1) { const t = L ? clamp(s / L, 0, 1) : 0; return [ax + (bx - ax) * t, az + (bz - az) * t, L ? (bx - ax) / L : 1, L ? (bz - az) / L : 0]; }
    s -= L;
  }
  return [line[0][0], line[0][1], 1, 0];
}

// ------------------------------------------------------------------ conteúdo das zonas
/** Praça da feira: calçamento, poço/chafariz, barracas com feirantes e fregueses, bancos. */
function marketPlaza(ents, ops, R, F, poly, cen, o) {
  ops.push(...hatch(poly, 'stone', { radius: 2.2 }));
  ops.push(...hatch(poly, 'grass', { radius: 2.2, mode: 'cut' }));
  const [px, pz] = cen;
  cityItem(ents, o.medieval ? 'well' : 'mall-fountain', px, 0, pz, 0, { name: o.medieval ? 'Poço' : 'Chafariz' });
  const b = polyBox(poly);
  const rr = clamp(Math.min(b.x1 - b.x0, b.z1 - b.z0) / 2 - 3, 4, 12);
  const n = o.horror ? 2 : clamp(Math.round(rr * 2 * PI / 6), 2, 8);
  for (let k = 0; k < n; k++) {
    const a = k / n * PI * 2 + 0.6, x = px + Math.cos(a) * rr, z = pz + Math.sin(a) * rr, rot = -a - PI / 2;
    if (!pointInPoly(x, z, poly)) continue;
    const goods = R.pick([['Frutas e verduras', '🍎'], ['Pães e queijos', '🧀'], ['Tecidos', '🧵'], ['Ferramentas', '🔨'], ['Ervas e poções', '🌿'], ['Peixe fresco', '🐟']]);
    const st = cityItem(ents, 'market-stall', x, 0, z, rot, { name: `Barraca: ${goods[0]}`, params: stallParamsAt(x, z, o.medieval ? 'medieval' : 'modern', goods[0]), extra: o.horror ? {} : { interact: { type: 'shop', state: 'closed', shop: { kind: 'general', name: `Barraca de ${goods[0].toLowerCase()}`, style: o.medieval ? 'medieval' : 'modern', items: stallGoods(goods[0]) } } } });
    if (o.horror) continue;
    const fx = Math.sin(rot), fz = Math.cos(rot);
    const v = F.add(x - fx * 1.3, 0, z - fz * 1.3, { role: 'vendor', name: `${F.first(R.chance(0.5))} (feirante)`, show: true, facing: Math.atan2(fz, fx), extra: { shop: st.interact?.shop } });
    const c = R.chance(0.7) ? F.add(x + fx * 1.4, 0, z + fz * 1.4, { role: 'customer', name: `${F.first(R.chance(0.5))} (freguês)` }) : null;
    if (v && c) F.talk([v, c]);
  }
  for (let k = 0; k < 2; k++) { const a = R.range(0, PI * 2), x = px + Math.cos(a) * rr * 0.5, z = pz + Math.sin(a) * rr * 0.5; if (pointInPoly(x, z, poly)) cityItem(ents, o.medieval ? 'bench-wood' : 'bench-park', x, 0, z, Math.atan2(-Math.cos(a), -Math.sin(a)), {}); } // V8 (1.6h): frente (+Z) para o centro da praça (antes ficava de lado)
  if (o.lights !== false && (o.night || o.horror)) cityLight(ents, px + 1.5, 2.2, pz + 1.5, o.medieval ? { kelvin: 1900, intensity: 4, distance: 12, animation: 'flicker', name: 'Lampião' } : { name: 'Poste da praça' });
}
/** Cemitério pequeno (área menor que o mausoléu): cerca, fileiras de lápides, árvore morta. */
function smallGraveyard(ents, ops, R, poly, rect, F) {
  const cx = (rect.x0 + rect.x1) / 2;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; fenceLine(ents, a[0], a[1], b[0], b[1], 'iron', 1.5, (x, z) => i === 0 && Math.hypot(x - (a[0] + b[0]) / 2, z - (a[1] + b[1]) / 2) < 1.6); }
  for (let x = rect.x0 + 1.4; x < rect.x1 - 1; x += 2.1) for (let z = rect.z0 + 1.6; z < rect.z1 - 1; z += 2.6) {
    if (!pointInPoly(x, z, poly) || !R.chance(0.8)) continue;
    cityItem(ents, R.pick(['tombstone', 'tombstone', 'tombstone-cross', 'cross-wood']), x, 0, z, PI + R.range(-0.15, 0.15), {});
  }
  ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(cx), r3(rect.z0 + 0.5)], [r3(cx), r3(rect.z1 - 0.5)]], radius: 0.9, strength: 1 });
  cityTree(ents, R, rect.x1 - 1, rect.z0 + 1, 'dead', 'autumn', { h: 5 });
}
/** Acampamento de viajantes: fogueira com luz, barracas em roda, troncos, carroça. */
function travelCamp(ents, ops, R, F, poly, rect, cen, o) {
  const [cx, cz] = rect ? [(rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2] : cen;
  const rr = rect ? clamp(Math.min(rect.x1 - rect.x0, rect.z1 - rect.z0) / 2 - 2.2, 3.5, 8) : 5;
  ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(cx), r3(cz)]], radius: r3(rr * 0.75), strength: 1 });
  ops.push({ op: 'stroke', layer: 'grass', mode: 'cut', points: [[r3(cx), r3(cz)]], radius: r3(rr * 0.6), strength: 1 });
  const B = new Builder({ groupId: uid('acampamento-') });
  B.ents = ents;
  const fire = B.item('campfire', cx, 0, cz, 0, {});
  if (o.lights !== false) { const lt = B.light(cx, 0.8, cz, { kelvin: 1800, intensity: 6, distance: 11, animation: 'flicker', castShadow: true, name: 'Fogueira' }); const em = B.emitter(cx, 0.1, cz, { size: [0.8, 1.0, 0.8], intensity: 0.7, name: 'Fogo' }); linkFire(fire, lt, em); } else linkFire(fire);
  const nT = clamp(Math.round(rr), 3, 6);
  const sitters = [];
  for (let k = 0; k < nT; k++) {
    const a = (k / nT) * PI * 2 + R.range(-0.2, 0.2), x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
    if (!pointInPoly(x, z, poly)) continue;
    B.item('tent', x, 0, z, Math.atan2(-Math.cos(a), -Math.sin(a)), {});
    const id = R.pick(['crate-wood', 'sack', 'barrel-wine']); B.item(id, cx + Math.cos(a + 0.42) * (rr - 0.6), 0, cz + Math.sin(a + 0.42) * (rr - 0.6), R.range(0, 6.28), {});
  }
  for (let k = 0; k < 3; k++) { const a = (k / 3) * PI * 2 + 0.4; B.item('log', cx + Math.cos(a) * 2.3, 0, cz + Math.sin(a) * 2.3, -a, { name: 'Tronco (banco)' }); }
  for (let k = 0; k < 2; k++) { const a = k * PI + 1.2; const t = F.add(cx + Math.cos(a) * 1.6, 0, cz + Math.sin(a) * 1.6, { role: 'traveler', name: `${F.first(R.chance(0.5))} (viajante)` }); if (t) sitters.push(t); }
  F.talk(sitters);
  if (o.furnish !== false) B.item('food-stew', cx + 1.2, 0.02, cz + 1.1, 0, {});
}
/** Plantação: sulcos de terra, a lavoura de verdade (V9: pack:crop-field), cerca no contorno, feno e um lavrador. */
function farm(ents, ops, R, F, poly, box, o, G, zi) {
  const along = box.x1 - box.x0 >= box.z1 - box.z0 ? 'x' : 'z';
  ops.push(...hatch(poly, 'dirt', { radius: 0.55, step: 1.6, axis: along, shrink: 1 }));
  ops.push(...hatch(poly, 'grass', { radius: 1.2, step: 1.7, axis: along, mode: 'cut', shrink: 0.4 })); // V9 (4.3): sem grama dentro da lavoura
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const gate = i === 0 ? (x, z) => Math.hypot(x - (a[0] + b[0]) / 2, z - (a[1] + b[1]) / 2) < 2 : null;
    fenceLine(ents, a[0], a[1], b[0], b[1], o.style === 'modern' ? 'picket' : 'wood', 1.0, gate);
  }
  const cen = polyCentroid(poly);
  for (let k = 0; k < 2; k++) { const x = cen[0] + (k ? 2.2 : -2.2), z = cen[1] + 2.5; if (pointInPoly(x, z, poly) && polyDist([x, z], [...poly, poly[0]]) > 2) cityItem(ents, 'hay-bale', x, 0, z, 0, {}); }
  F.add(cen[0], 0, cen[1], { role: o.style === 'modern' ? 'farmer' : 'villager', name: `${F.first(R.chance(0.5))} (lavrador)` });
  plantFarm(ents, poly, box, along, cen, o, G, zi);
}
/** Recorte do polígono por um retângulo (Sutherland–Hodgman). */
function clipRect(poly, r) {
  let out = poly;
  for (const [axis, lim, sign] of [[0, r.x0, 1], [0, r.x1, -1], [1, r.z0, 1], [1, r.z1, -1]]) {
    const src = out; out = [];
    for (let i = 0; i < src.length; i++) {
      const a = src[i], b = src[(i + 1) % src.length], ina = (a[axis] - lim) * sign >= 0, inb = (b[axis] - lim) * sign >= 0;
      if (ina) out.push(a);
      if (ina !== inb) { const t = (lim - a[axis]) / (b[axis] - a[axis]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    if (out.length < 3) return [];
  }
  return out;
}
/**
 * V9 (4.3): a área desenhada vira ladrilhos de crop-field de até 24 × 24 m, recortados pelo contorno (poly), com uma cultura
 * só (sorteio próprio pela semente + índice da área) e um espantalho se couber (≥ 120 m²). Em cada quadro de até 24 m
 * entram os maiores retângulos (lados inteiros, mínimo 4 m, no máximo 4) sem estrada, água ou construção na grade de G.
 */
function plantFarm(ents, poly, box, along, cen, o, G, zi) {
  const FC = makeRng(`${o.seed}-culturas-${zi}`), region = o.horror ? 'terror' : 'europa';
  const crop = cropProps(pickCrops(FC, region, 1)[0], region), yaw = along === 'x' ? 0 : r3(PI / 2);
  const tiles = [];
  // lado inteiro e centrado (a cerca fica fora da lavoura): [começo, fim] dos quadros num eixo
  const cuts = (a, b) => {
    const len = Math.max(2, Math.floor(b - a - 1.2)), start = (a + b - len) / 2, n = Math.ceil(len / 24);
    return Array.from({ length: n }, (_, i) => [start + Math.round(len * i / n), start + Math.round(len * (i + 1) / n)]);
  };
  for (const [x0, x1] of cuts(box.x0, box.x1)) for (const [z0, z1] of cuts(box.z0, box.z1)) {
    const nx = Math.round(x1 - x0), nz = Math.round(z1 - z0), min = Math.min(4, nx, nz);
    const blocked = new Uint8Array(nx * nz), inside = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      for (const u of [0.02, 0.5, 0.98]) for (const v of [0.02, 0.5, 0.98]) { const c = G.code(x0 + i + u, z0 + j + v); if (c === ROAD || c === WATER || c === BUILT || c === FEATURE || c === OLD) blocked[j * nx + i] = 1; }
      if (pointInPoly(x0 + i + 0.5, z0 + j + 0.5, poly)) inside[j * nx + i] = 1;
    }
    for (let k = 0; k < 4; k++) {
      const W = nx + 1, B = new Int32Array(W * (nz + 1)), I = new Int32Array(W * (nz + 1));
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const q = (j + 1) * W + i + 1;
        B[q] = blocked[j * nx + i] + B[q - 1] + B[q - W] - B[q - W - 1];
        I[q] = (blocked[j * nx + i] ? 0 : inside[j * nx + i]) + I[q - 1] + I[q - W] - I[q - W - 1];
      }
      const sum = (S, i0, i1, j0, j1) => S[j1 * W + i1] - S[j0 * W + i1] - S[j1 * W + i0] + S[j0 * W + i0];
      let best = null;
      for (let i0 = 0; i0 < nx; i0++) for (let i1 = i0 + min; i1 <= nx; i1++) for (let j0 = 0; j0 < nz; j0++) for (let j1 = j0 + min; j1 <= nz; j1++) {
        if (sum(B, i0, i1, j0, j1)) continue;
        const n = sum(I, i0, i1, j0, j1), a = (i1 - i0) * (j1 - j0); // mais chão da área; no empate, o menor retângulo
        if (n >= 8 && (!best || n > best.n || (n === best.n && a < best.a))) best = { i0, i1, j0, j1, n, a };
      }
      if (!best) break;
      for (let j = best.j0; j < best.j1; j++) for (let i = best.i0; i < best.i1; i++) blocked[j * nx + i] = 1;
      const rect = { x0: x0 + best.i0, x1: x0 + best.i1, z0: z0 + best.j0, z1: z0 + best.j1 }, piece = clipRect(poly, rect);
      if (piece.length >= 3) tiles.push({ piece, box: rect });
    }
  }
  const placed = [];
  for (const { piece, box: b } of tiles) {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    // local do campo: deitado (x) = mundo relativo; em pé (giro de 90°) = as fileiras acompanham o z
    const local = piece.map(([x, z]) => (along === 'x' ? [r3(x - cx), r3(z - cz)] : [r3(cz - z), r3(x - cx)]));
    const w = Math.round(along === 'x' ? b.x1 - b.x0 : b.z1 - b.z0), d = Math.round(along === 'x' ? b.z1 - b.z0 : b.x1 - b.x0);
    cityItem(ents, 'crop-field', r3(cx), 0, r3(cz), yaw, { name: crop.name, collider: 'none', params: { w, d, ...crop.params, poly: local } });
    placed.push(piece);
  }
  if (placed.length && polyArea(poly) >= 120) {
    const spots = [[cen[0], cen[1] - 2.5], [cen[0] - 2.5, cen[1]], [cen[0] + 2.5, cen[1]]];
    for (let x = box.x0 + 2; x < box.x1 - 2; x += 2) for (let z = box.z0 + 2; z < box.z1 - 2; z += 2) spots.push([x, z]);
    // longe do lavrador (no centro) e dos dois fardos de feno
    const clear = (x, z) => Math.hypot(x - cen[0], z - cen[1]) > 1.5 && Math.hypot(x - cen[0] - 2.2, z - cen[1] - 2.5) > 1.5 && Math.hypot(x - cen[0] + 2.2, z - cen[1] - 2.5) > 1.5;
    const s = spots.find(([x, z]) => clear(x, z) && placed.some(p => pointInPoly(x, z, p) && polyDist([x, z], [...p, p[0]]) > 0.8));
    const [x, z] = s || [(placed[0][0][0] + placed[0][1][0] + placed[0][2][0]) / 3, (placed[0][0][1] + placed[0][1][1] + placed[0][2][1]) / 3];
    cityItem(ents, 'scarecrow', r3(x), 0, r3(z), r3(FC.range(0, 6.28)), { params: { seed: FC.int(0, 99999) } });
  }
}
/** Campo: grama alta, flores e pedras (pasto: feno e cerca). */
function field(ents, ops, R, poly, box, variant, o, G) {
  ops.push(...hatch(poly, 'grass', { radius: 2.4, mode: 'tall', strength: 1 }));
  const area = polyArea(poly), n = clamp(Math.round(area / 45), 2, 80);
  const ids = variant === 'pasture' ? ['hay-bale', 'rock', 'bush'] : ['flowers', 'flowers', 'bush', 'rock', 'flowers'];
  for (let k = 0, t = 0; k < n && t < n * 10; t++) {
    const x = R.range(box.x0, box.x1), z = R.range(box.z0, box.z1);
    if (!pointInPoly(x, z, poly) || BLOCK_TREE(G.code(x, z)) || polyDist([x, z], [...poly, poly[0]]) < 1.8) continue;
    cityItem(ents, R.pick(ids), x, 0, z, R.range(0, 6.28), {});
    k++;
  }
  if (variant === 'pasture') for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; fenceLine(ents, a[0], a[1], b[0], b[1], 'wood', 1.0, i === 0 ? (x, z) => Math.hypot(x - (a[0] + b[0]) / 2, z - (a[1] + b[1]) / 2) < 2 : null); }
}
/** Floresta: árvores (densidade pela variante) e vegetação baixa dentro do polígono. → nº de árvores */
function forest(ents, ops, R, poly, box, variant, o, G, horror) {
  const per = { sparse: 45, dense: 13, dead: 30 }[variant] || 22;
  const area = polyArea(poly), want = clamp(Math.round(area / per), 1, 900);
  const species = variant === 'dead' || horror ? ['dead', 'dead', 'pine'] : ['oak', 'pine', 'pine', 'birch'];
  const sp = new Spacing(), Sb = G.sat(c => BLOCK_TREE(c), 'tree');
  let n = 0;
  for (let t = 0; n < want && t < want * 14; t++) {
    const x = R.range(box.x0, box.x1), z = R.range(box.z0, box.z1);
    if (!pointInPoly(x, z, poly) || !sp.ok(x, z, variant === 'dense' ? 2.6 : 3.2)) continue;
    if (G.count(Sb, x - 1.2, x + 1.2, z - 1.2, z + 1.2) > 0) continue;
    sp.add(x, z);
    cityTree(ents, R, x, z, R.pick(species), variant === 'dead' || horror ? 'autumn' : o.season);
    n++;
  }
  const low = Math.round(n * 0.55), lowIds = ['bush', 'bush', 'rock', 'flowers', 'stump', 'log', 'mushroom', 'rock-cluster'];
  for (let k = 0, t = 0; k < low && t < low * 10; t++) {
    const x = R.range(box.x0, box.x1), z = R.range(box.z0, box.z1);
    if (!pointInPoly(x, z, poly) || !sp.ok(x, z, 1.3) || G.count(Sb, x - 0.8, x + 0.8, z - 0.8, z + 0.8) > 0) continue;
    sp.add(x, z);
    cityItem(ents, R.pick(lowIds), x, 0, z, R.range(0, 6.28), {});
    k++;
  }
  ops.push(...hatch(poly, 'grass', { radius: 3, mode: 'tall', strength: 0.6 }));
  G.markPoly(poly, FEATURE);
  return n;
}
/** Marcador desenhado → entidade(s). */
function pointEntity(p, { ents, R, F, O, rivers, modern, horror, night }) {
  const x = p.x, z = p.z, rot = (p.rot || 0) * DEG;
  const facing = Math.atan2(Math.cos(rot), Math.sin(rot)); // token: ângulo (x→z) da frente (sen θ, cos θ)
  switch (p.type) {
    case 'npc': return F.add(x, 0, z, { role: modern ? 'citizen' : 'villager', name: p.name || undefined, facing, force: true, show: !!p.name });
    case 'monster': {
      const m = monsterById(p.monster || 'goblin') || monsterById('goblin');
      if (!m) return null;
      const t = createEntity('token', { ...monsterTokenFields(m, { position: [r3(x), 0, r3(z)], name: p.name || m.name }), facing: r3(facing), level: 0, showName: !!p.name });
      ents.push(t);
      return t;
    }
    case 'chest': {
      const it = (name, icon, qty, description = '') => ({ id: uid('it'), name, icon, qty, description });
      const e = createEntity('prop', { name: p.name || 'Baú', primitive: 'chest', position: [r3(x), 0.02, r3(z)], rotation: [0, r3(rot), 0], collider: 'box', noCompanions: true, interact: { type: 'chest', state: 'closed', items: [it('Moedas de ouro', '🪙', R.int(10, 120)), ...(R.chance(0.6) ? [it('Poção', '🧪', 1, 'Um líquido brilhante.')] : [])] } });
      ents.push(e);
      return e;
    }
    case 'campfire': {
      const B = new Builder({ groupId: uid('fogueira-') }); B.ents = ents;
      const fire = B.item('campfire', x, 0, z, rot, {});
      if (O.lights !== false) { const lt = B.light(x, 0.8, z, { kelvin: 1800, intensity: 6, distance: 11, animation: 'flicker', castShadow: true, name: 'Fogueira' }); const em = B.emitter(x, 0.1, z, { size: [0.8, 1.0, 0.8], intensity: 0.7, name: 'Fogo' }); linkFire(fire, lt, em); } else linkFire(fire);
      return fire;
    }
    case 'well': return cityItem(ents, 'well', x, 0, z, rot, { name: p.name || 'Poço' });
    case 'bridge': {
      // atravessa o rio mais próximo (perpendicular à correnteza); longe de rio, usa o giro do marcador
      let best = null;
      for (const w of rivers) for (let i = 1; i < w.pts.length; i++) { const dd = segDist([x, z], w.pts[i - 1], w.pts[i]); if (!best || dd < best.d) best = { d: dd, w, a: w.pts[i - 1], b: w.pts[i] }; }
      let ry = rot, len = 10, width = 3.4;
      if (best && best.d < best.w.width + 6) { const tx = best.b[0] - best.a[0], tz = best.b[1] - best.a[1]; ry = Math.atan2(-tx, -tz); len = best.w.width + 6; width = 3.4; }
      const e = createEntity('prop', { name: 'Ponte', primitive: 'water:bridge', position: [r3(x), 0, r3(z)], rotation: [0, r3(ry), 0], params: { length: r3(len), width, pier: false, rails: true }, collider: 'none', surface: 'wood', locked: true, noCompanions: true });
      ents.push(e);
      return e;
    }
    case 'tree': cityTree(ents, R, x, z, horror ? 'dead' : R.pick(['oak', 'pine', 'birch']), horror ? 'autumn' : O.season); return true;
    case 'lamp': {
      if (modern) { cityItem(ents, 'streetlight', x, 0, z, rot, {}); if (O.lights !== false) cityLight(ents, x + Math.cos(rot) * 1.05, 5.3, z - Math.sin(rot) * 1.05, { name: 'Poste' }); }
      // V6 (16): era a tocha de PAREDE solta no ar (a 3,2 m) → poste com lampião; luz no lampião (braço de 0,42 m)
      else { cityItem(ents, 'lantern-post', x, 0, z, rot, { name: 'Lampião' }); if (O.lights !== false) cityLight(ents, x + Math.cos(rot) * 0.42, 2.1, z - Math.sin(rot) * 0.42, { kelvin: 1900, intensity: 4, distance: 10, animation: 'flicker', name: 'Lampião' }); }
      return true;
    }
    case 'cart': {
      if (modern) { const v = pickCar(R); ents.push(vehicleEntity(v.kind, [r3(x), 0.02, r3(z)], r3(rot), v.color ? { color: v.color } : {})); }
      else ents.push(vehicleEntity(R.chance(0.25) ? 'carriage' : 'cart', [r3(x), 0, r3(z)], r3(rot), {}));
      return true;
    }
    case 'tent': return cityItem(ents, 'tent', x, 0, z, rot, {});
    case 'statue': return cityItem(ents, 'statue', x, 0, z, rot, { name: p.name || 'Estátua' });
    case 'fountain': return cityItem(ents, 'mall-fountain', x, 0, z, rot, { name: p.name || 'Chafariz' });
    case 'boulder': return cityItem(ents, 'boulder', x, 0, z, rot, {});
    case 'stall': {
      const goods = R.pick([['Frutas e verduras', '🍎'], ['Pães e queijos', '🧀'], ['Tecidos', '🧵'], ['Ferramentas', '🔨']]);
      const st = cityItem(ents, 'market-stall', x, 0, z, rot, { name: `Barraca: ${goods[0]}`, params: stallParamsAt(x, z, modern ? 'modern' : 'medieval', goods[0]), extra: { interact: { type: 'shop', state: 'closed', shop: { kind: 'general', name: `Barraca de ${goods[0].toLowerCase()}`, style: modern ? 'modern' : 'medieval', items: stallGoods(goods[0]) } } } });
      const fx = Math.sin(rot), fz = Math.cos(rot);
      F.add(x - fx * 1.3, 0, z - fz * 1.3, { role: 'vendor', name: `${F.first(R.chance(0.5))} (feirante)`, show: true, facing: Math.atan2(fz, fx), extra: { shop: st.interact?.shop }, force: true });
      return st;
    }
  }
  return null;
}

// ------------------------------------------------------------------ "Desenhar sobre o mapa atual": detecção
/**
 * Lê uma cena gerada e devolve um desenho com o que dá para reconhecer (estradas pintadas no terreno e ruas de asfalto,
 * rios/lagos/mar, construções como zonas de casa/estabelecimento, florestas pelos aglomerados de árvores, relevo).
 * Tudo vem marcado src:'scene' (já existe; não é gerado de novo sobre o mapa).
 */
export function drawingFromScene(entities, { name = null } = {}) {
  const ents = entities || [];
  const terr = ents.find(e => e.kind === 'terrain');
  let center = [0, 0], size = 120;
  if (terr) { center = [r3(terr.center?.[0] || 0), r3(terr.center?.[1] || 0)]; size = terr.size || 120; }
  else {
    const ps = ents.flatMap(e => (e.position ? [[e.position[0], e.position[2]]] : e.a ? [e.a, e.b] : []));
    if (ps.length) { const b = polyBox(ps); center = [r3((b.x0 + b.x1) / 2), r3((b.z0 + b.z1) / 2)]; size = Math.max(b.x1 - b.x0, b.z1 - b.z0) + 20; }
  }
  const modern = ents.some(e => e.kind === 'prop' && e.primitive === 'floor' && e.params?.material === 'asphalt') || ents.some(e => /^veh:(sedan|hatch|suv|police|taxi|pickup|van)/.test(e.primitive || ''));
  const d = emptyDrawing({ name: name || 'Mapa atual', size: clamp(Math.round(size), 30, 600), center, style: modern ? 'modern' : 'medieval', fill: false, trees: 'none' });
  const S = { src: 'scene' };
  // estradas: traços de terra/pedra compridos (não fechados) e ruas de asfalto
  for (const op of terr?.ops || []) {
    if (op.op !== 'stroke' || op.mode !== 'paint' || !(op.layer === 'dirt' || op.layer === 'stone') || !Array.isArray(op.points) || op.points.length < 2) continue;
    if (!(op.radius >= 0.8 && op.radius <= 5)) continue;
    const L = polyLength(op.points), a = op.points[0], b = op.points[op.points.length - 1];
    if (L < 12 || Math.hypot(a[0] - b[0], a[1] - b[1]) < 2) continue;
    d.roads.push({ id: `rs${d.roads.length}`, kind: op.layer, width: r3(op.radius * 2), pts: op.points.map(p => p.map(r3)), ...S });
  }
  for (const e of ents) {
    if (e.kind !== 'prop' || e.primitive !== 'floor' || !/^Rua/.test(e.name || '') || e.params?.material !== 'asphalt' && e.params?.material !== 'cobblestone') continue;
    const w = e.params.w || 1, dd = e.params.d || 1, ry = e.rotation?.[1] || 0, p = e.position;
    const long = Math.max(w, dd), wid = Math.min(w, dd);
    const ux = w >= dd ? Math.cos(ry) : Math.sin(ry), uz = w >= dd ? -Math.sin(ry) : Math.cos(ry);
    d.roads.push({ id: `rs${d.roads.length}`, kind: 'street', width: r3(wid), pts: [[r3(p[0] - ux * long / 2), r3(p[2] - uz * long / 2)], [r3(p[0] + ux * long / 2), r3(p[2] + uz * long / 2)]], ...S });
  }
  // água
  for (const e of ents) {
    if (e.kind !== 'water' || e.infinite) continue;
    const p = e.position || [0, 0, 0];
    if (Array.isArray(e.path) && e.path.length >= 2) d.waters.push({ id: `ws${d.waters.length}`, kind: 'river', width: r3(e.width || 6), pts: e.path.map(([x, z]) => [r3(x + p[0]), r3(z + p[2])]), ...S });
    else if (e.round || e.waterKind === 'lake' || e.waterKind === 'swamp') d.waters.push({ id: `ws${d.waters.length}`, kind: e.waterKind === 'swamp' ? 'swamp' : 'lake', cx: r3(p[0]), cz: r3(p[2]), rx: r3((e.size?.[0] || 6) / 2), rz: r3((e.size?.[1] || 4) / 2), rot: r3(-(e.rotation?.[1] || 0)), ...S });
    else if (e.waterKind === 'sea') { const w = (e.size?.[0] || 10) / 2, h = (e.size?.[1] || 10) / 2; d.waters.push({ id: `ws${d.waters.length}`, kind: 'sea', x0: r3(p[0] - w), x1: r3(p[0] + w), z0: r3(p[2] - h), z1: r3(p[2] + h), ...S }); }
  }
  // construções (paredes agrupadas por groupId) → zonas
  const groups = new Map();
  for (const e of ents) if (e.kind === 'wall' && e.groupId && e.a && e.b && (e.level ?? 0) === 0) { let g = groups.get(e.groupId); if (!g) groups.set(e.groupId, g = { b: { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }, shop: false }); for (const q of [e.a, e.b]) { g.b.x0 = Math.min(g.b.x0, q[0]); g.b.x1 = Math.max(g.b.x1, q[0]); g.b.z0 = Math.min(g.b.z0, q[1]); g.b.z1 = Math.max(g.b.z1, q[1]); } }
  for (const e of ents) if (e.groupId && groups.has(e.groupId) && (e.interact?.type === 'shop' || e.shop || /store-sign|shop-counter|tavern-bar|reception-desk|checkout/.test(e.primitive || ''))) groups.get(e.groupId).shop = true;
  for (const [gid, g] of groups) {
    const b = g.b;
    if (!(b.x1 - b.x0 > 2 && b.z1 - b.z0 > 2)) continue;
    d.zones.push({ id: `zs${d.zones.length}`, type: g.shop ? 'shop' : 'house', pts: [[r3(b.x0), r3(b.z0)], [r3(b.x1), r3(b.z0)], [r3(b.x1), r3(b.z1)], [r3(b.x0), r3(b.z1)]], count: 1, ...(g.shop ? { est: 'shop' } : {}), group: gid, ...S });
  }
  // florestas: aglomerados de árvores (células de 8 m com 2+ árvores, ligadas) → contorno convexo
  const trees = ents.filter(e => e.kind === 'prop' && /^tree/.test(e.primitive || '') && e.position);
  if (trees.length >= 8) {
    const C = 8, cells = new Map();
    for (const t of trees) { const k = `${Math.floor(t.position[0] / C)},${Math.floor(t.position[2] / C)}`; (cells.get(k) || cells.set(k, []).get(k)).push([t.position[0], t.position[2]]); }
    const seen = new Set();
    for (const [k, list] of cells) {
      if (seen.has(k) || list.length < 2) continue;
      const comp = [], stack = [k];
      seen.add(k);
      while (stack.length) {
        const c = stack.pop(); comp.push(...cells.get(c));
        const [i, j] = c.split(',').map(Number);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = `${i + a},${j + b}`; if (!seen.has(n) && (cells.get(n)?.length || 0) >= 2) { seen.add(n); stack.push(n); } }
      }
      if (comp.length < 8) continue;
      const hull = convexHull(comp);
      if (hull.length >= 3 && polyArea(hull) > 80) d.zones.push({ id: `zs${d.zones.length}`, type: 'forest', pts: hull.map(p => p.map(r3)), ...S });
    }
  }
  // relevo (traços de elevar/rebaixar do terreno)
  for (const op of terr?.ops || []) if (op.op === 'stroke' && (op.mode === 'raise' || op.mode === 'lower') && op.points?.length) d.relief.push({ id: `hs${d.relief.length}`, mode: op.mode, radius: r3(op.radius || 4), height: 1, pts: op.points.slice(0, 40).map(p => p.map(r3)), ...S });
  return normalizeDrawing(d);
}
function convexHull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
