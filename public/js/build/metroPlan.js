// V9 (3.2): metrô do mapa gerado. Chamado por build/cityTransit.js; recebe o resultado do gerador ainda com `roadSegs`.
// V9 (3.2g): linha elevada em laço (ou vai e vem), tabuleiro em trechos, estações e passageiros. Ligada por
// padrão; com METRO.on = false (ou a opção `metro: false` da geração) o mapa sai igual ao de antes (só o cyberpunk
// ganha as estações de rua, de enfeite).
// Não consome o sorteio principal do mapa: usa makeRng(seed + '-metro').
import { stationsAfter } from './cyberBlocks.js';
import { createEntity } from '../shared/entities.js';
import { makeRng, r3, PACK_FOOTPRINTS } from '../engine/generators.js';
import { SPEC, buildPath, pathLength, pieceLength, poseAt, trainCount, ridePose, SEATS, linesOf } from '../shared/metroLine.js';

export const METRO = { on: true };

export function planMetro(res, o, { style }) {
  if ((o.metro ?? METRO.on) && buildMetro(res, o, style)) return;
  // W2-D: estações depois de todo o mapa (sorteio próprio: não muda o que já foi sorteado)
  if (style === 'cyber') res.entities.push(...stationsAfter(res.entities, res.roadSegs, o.seed, { small: 0, medium: 1, large: 2 }[o.size] ?? 1));
}

// ------------------------------------------------------------------ o que ocupa o espaço
const idOf = e => String(e.primitive || '').replace(/^pack:/, '');
const FLAT = /^(floor|cy-floors|cy-puddles|cy-blockfx|road-paint|crosswalk|jp-set|tower-decor|puddle|oil-stain|checker-floor|water:.*|terrain)$/;
const GONE = /^(monorail|cy-station|jp-viaduct|cy-walkway)$/; // o metrô de verdade substitui
const WIRES = /^(power-wires|neon-span|h3-wire)$/;
// altura (acima da posição) dos objetos altos; o que não está aqui conta como baixo (< 5,2 m)
const TALL = {
  'tokyo-tower': p => p.h || 128, 'jp-mirror-tower': p => p.h || 60, 'cyber-tower': p => p.h || 60, 'cy-mega': p => p.h || 60, megatower: p => p.h || 60,
  'castle-tower': p => p.h || 20, 'utility-pole': () => 9.1, 'bell-tower': p => p.h || 11, 'cy-crane': () => 14, 'cy-chimney': p => p.h || 16,
  'cy-antenna': p => p.h || 9, 'cy-shack': p => (p.n || 2) * 2.7 + 0.8, 'cy-container': p => (p.n || 1) * 2.6, 'cy-fire-escape': p => p.H || 12,
  'jp-yokocho': () => 7, pagoda: p => (p.floors || 5) * 2.8 + 2, 'h3-ferris': p => (p.r || 7) * 2 + 2, 'sch-clock-tower': () => 9, streetlight: () => 5.6,
};

/** Caixa no chão (orientada) de um objeto: { x, z, c, s, hw, hd }. */
function boxOf(e) {
  const p = e.params || {}, pk = PACK_FOOTPRINTS[idOf(e)], veh = String(e.primitive || '').startsWith('veh:');
  let w = +p.w || (idOf(e) === 'fence' && +p.length) || pk?.[0] || (veh ? 2.2 : 0.6), d = +p.d || +p.D || pk?.[1] || (veh ? 5 : 0.6);
  if (idOf(e) === 'planter-rim') { w = +p.w || 3; d = +p.d || 3; }
  if (idOf(e) === 'tree') { w = d = 1.6; }
  const ry = e.rotation?.[1] || 0;
  return { x: e.position[0], z: e.position[2], c: Math.cos(ry), s: Math.sin(ry), hw: w / 2, hd: d / 2 };
}
function boxDist(b, x, z) {
  const dx = x - b.x, dz = z - b.z, lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
  return Math.hypot(Math.max(0, Math.abs(lx) - b.hw), Math.max(0, Math.abs(lz) - b.hd));
}
function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
const rectDist = (r, x, z) => Math.hypot(Math.max(0, r.x0 - x, x - r.x1), Math.max(0, r.z0 - z, z - r.z1));
/** Grade de baldes: cada item entra nas células que a caixa dele cobre; `near` devolve os candidatos de um ponto. */
function grid(cell = 8) {
  const map = new Map(), K = (i, j) => i * 100000 + j, EMPTY = [];
  return {
    add(item, x0, z0, x1, z1) {
      for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
        const k = K(i, j);
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(item);
      }
    },
    near: (x, z) => map.get(K(Math.floor(x / cell), Math.floor(z / cell))) || EMPTY,
  };
}

function survey(res) {
  const high = grid(), low = grid(), PAD = 4;
  const put = (g, it, x0, z0, x1, z1) => g.add(it, x0 - PAD, z0 - PAD, x1 + PAD, z1 + PAD);
  const putBox = (g, b) => { const r = Math.hypot(b.hw, b.hd); put(g, { box: b }, b.x - r, b.z - r, b.x + r, b.z + r); };
  const putSeg = (g, a, b, pad) => put(g, { a, b, pad }, Math.min(a[0], b[0]) - pad, Math.min(a[1], b[1]) - pad, Math.max(a[0], b[0]) + pad, Math.max(a[1], b[1]) + pad);
  for (const e of res.entities) {
    if (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') {
      if (!e.a || !e.b) continue;
      const bottom = e.bottom || 0, top = bottom + (e.height ?? 3);
      if (top >= SPEC.VOL_Y0 && bottom < SPEC.VOL_Y1) putSeg(high, e.a, e.b, (e.thickness || 0.2) / 2);
      if (bottom < 2) putSeg(low, e.a, e.b, e.kind === 'door' ? 1.2 : (e.thickness || 0.2) / 2);
      continue;
    }
    if ((e.kind !== 'prop' && e.kind !== 'model') || !Array.isArray(e.position)) continue;
    const id = idOf(e), y = e.position[1] || 0;
    if (FLAT.test(id) || GONE.test(id) || WIRES.test(id)) continue;
    if (id === 'street-corner') { // o objeto fica no meio do cruzamento: o que ocupa a calçada são os postes dele
      for (const s of e.params?.sig || []) { const b = { x: e.position[0] + s[0], z: e.position[2] + s[1], c: 1, s: 0, hw: 0.25, hd: 0.25 }; putBox(low, b); }
      continue;
    }
    const tall = TALL[id]?.(e.params || {});
    if (tall != null && y + tall >= SPEC.VOL_Y0 && y < SPEC.VOL_Y1) putBox(high, boxOf(e));
    if (y < 2) putBox(low, boxOf(e));
  }
  for (const b of res.city?.buildings || []) {
    const r = b.rect;
    if (!r) continue;
    put(low, { rect: r }, r.x0, r.z0, r.x1, r.z1);
    if ((b.floors ?? 3) >= 2) put(high, { rect: r }, r.x0, r.z0, r.x1, r.z1);
  }
  const hit = (g, x, z, pad) => {
    for (const it of g.near(x, z)) {
      if (it.box ? boxDist(it.box, x, z) < pad : it.rect ? rectDist(it.rect, x, z) < pad : segDist(x, z, it.a, it.b) < pad + it.pad) return true;
    }
    return false;
  };
  return { high: (x, z, pad) => hit(high, x, z, pad), low: (x, z, pad) => hit(low, x, z, pad) };
}

// ------------------------------------------------------------------ ruas
/** Trechos colineares que se tocam viram um só: { axis, c, a, b, w, name, river }. */
function mergeRoads(segs) {
  const by = new Map();
  for (const s of segs || []) {
    if (!s || !(s.b - s.a > 0)) continue;
    const k = `${s.axis}|${r3(s.c)}|${s.river ? 1 : 0}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(s);
  }
  const out = [];
  for (const list of by.values()) {
    list.sort((p, q) => p.a - q.a);
    let cur = null;
    for (const s of list) {
      if (cur && s.a <= cur.b + 1) { cur.b = Math.max(cur.b, s.b); cur.w = Math.min(cur.w, s.w); cur.name ||= s.name; }
      else out.push((cur = { axis: s.axis, c: s.c, a: s.a, b: s.b, w: s.w, name: s.name || null, river: !!s.river }));
    }
  }
  return out;
}

/** Laços retangulares (lados ≥ 45 m), do mais longo para o mais curto. */
function rects(roads) {
  const H = roads.filter(r => r.axis === 'x' && !r.river), V = roads.filter(r => r.axis === 'z' && !r.river), out = [];
  const covers = (r, p, q) => r.a <= p + 1 && r.b >= q - 1;
  for (let i = 0; i < H.length; i++) for (let j = 0; j < H.length; j++) {
    const h0 = H[i], h1 = H[j];
    if (h1.c - h0.c < 45) continue;
    for (const v0 of V) for (const v1 of V) {
      if (v1.c - v0.c < 45 || !covers(h0, v0.c, v1.c) || !covers(h1, v0.c, v1.c) || !covers(v0, h0.c, h1.c) || !covers(v1, h0.c, h1.c)) continue;
      out.push({ x0: v0.c, x1: v1.c, z0: h0.c, z1: h1.c, roads: [h0, v1, h1, v0], size: (v1.c - v0.c) + (h1.c - h0.c) });
    }
  }
  return out.sort((p, q) => q.size - p.size || p.z0 - q.z0 || p.x0 - q.x0);
}

/** O volume do trem (meia largura do tabuleiro) está livre ao longo do traçado inteiro? */
function clearPath(line, occ) {
  const p = {};
  for (let s = 0; s <= line.len; s += 0.5) {
    poseAt(line, s, p);
    for (const lat of [-SPEC.DECK_HALF, -0.95, 0, 0.95, SPEC.DECK_HALF]) if (occ.high(p.x - p.dz * lat, p.z + p.dx * lat, 0.05)) return false;
  }
  return true;
}

// ------------------------------------------------------------------ estações
const HALF = SPEC.PLAT_LEN / 2;
const STAIR = { n: 24, tread: 0.4, w: 1.6, top: HALF - 0.8, foot: 1.2 };

/**
 * Cabe uma estação com centro na distância s, plataforma no lado `side`, escada descendo no sentido `dir`?
 * Devolve a geometria em coordenadas locais (x ao longo de s crescente, z lateral) ou null.
 */
function stationAt(line, roads, occ, s, side, dir) {
  const P = poseAt(line, s, {});
  if (P.curve) return null;
  const axis = Math.abs(P.dx) > Math.abs(P.dz) ? 'x' : 'z';
  const road = roads.find(r => r.axis === axis && Math.abs(r.c - (axis === 'x' ? P.z : P.x)) < 0.6);
  if (!road) return null;
  const world = (lx, lat) => [P.x + P.dx * lx - P.dz * side * lat, P.z + P.dz * lx + P.dx * side * lat];
  const outer = SPEC.PLAT_EDGE + SPEC.PLAT_W;
  const lat = Math.max(outer + STAIR.w / 2, road.w / 2 + 0.2 + STAIR.w / 2);
  // plataforma e cobertura: nada alto dentro
  for (let lx = -HALF; lx <= HALF + 1e-6; lx += 0.5) for (let l = SPEC.PLAT_EDGE; l <= outer + 1e-6; l += 0.8) { const [x, z] = world(lx, l); if (occ.high(x, z, 0.1)) return null; }
  // escada na calçada: do pé (com folga) ao patamar de cima
  const x0 = dir * STAIR.top, x1 = x0 - dir * STAIR.n * STAIR.tread, end = x1 - dir * STAIR.foot, top = dir * HALF;
  const lo = Math.min(end, top), hi = Math.max(end, top);
  for (let lx = lo; lx <= hi + 1e-6; lx += 0.4) for (let l = lat - STAIR.w / 2; l <= lat + STAIR.w / 2 + 1e-6; l += 0.4) {
    const [x, z] = world(lx, l);
    if (occ.low(x, z, 0.15) || occ.high(x, z, 0.1)) return null;
    for (const r of roads) if (Math.abs((r.axis === 'x' ? z : x) - r.c) < r.w / 2 && (r.axis === 'x' ? x : z) > r.a - 0.5 && (r.axis === 'x' ? x : z) < r.b + 0.5) return null;
  }
  const z = side * lat, near = lat - STAIR.w / 2;
  return {
    s: r3(s), side, road, x: P.x, z: P.z, yaw: Math.atan2(-P.dz, P.dx),
    stair: { x0: r3(x0), x1: r3(x1), z: r3(z), w: STAIR.w, n: STAIR.n, rise: r3(SPEC.FLOOR / STAIR.n), tread: STAIR.tread },
    walk: near > outer + 0.05 ? { x0: r3(Math.min(x0, top)), x1: r3(Math.max(x0, top)), z0: r3(side * outer), z1: r3(side * near) } : null,
  };
}

/** A melhor estação de um trecho reto [from, to] (mais perto do meio; lado de fora primeiro), longe das `others`. */
function bestOn(line, roads, occ, from, to, others, minGap, outside) {
  const lo = from + HALF + 1, hi = to - HALF - 1, mid = (from + to) / 2;
  if (hi < lo) return null;
  const list = [];
  for (let s = lo; s <= hi + 1e-6; s += 1) list.push(s);
  list.sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
  for (const s of list) {
    if (others.some(q => { const d = Math.abs(q.s - s); return (line.loop ? Math.min(d, line.len - d) : d) < minGap; })) continue;
    for (const side of [outside, -outside]) for (const dir of [1, -1]) {
      const st = stationAt(line, roads, occ, s, side, dir);
      if (st) return st;
    }
  }
  return null;
}

/** Trechos retos do traçado: [s inicial, s final]. */
function straights(path) {
  const out = [];
  let at = 0;
  for (const p of path) { const L = pieceLength(p); if (p[0] === 'l') out.push([at, at + L]); at += L; }
  return out;
}

const MAX_ST = { small: 4, medium: 5, large: 6 };
function loopLine(roads, occ, style, size, rng) {
  for (const rect of rects(roads)) {
    const R = rect.roads.some(r => r.w < 9) ? SPEC.R_TIGHT : SPEC.R;
    const turn = rng.chance(0.5) ? 1 : -1;
    const path = buildPath(rect, R, turn);
    const line = { style, h: SPEC.H, floor: SPEC.FLOOR, loop: true, R, path, len: r3(pathLength(path)), cars: SPEC.CARS };
    if (!clearPath(line, occ)) continue;
    // lado de fora do laço, no referencial de s crescente
    const A = poseAt(line, 1, {}), out = (-A.dz * (A.x - (rect.x0 + rect.x1) / 2) + A.dx * (A.z - (rect.z0 + rect.z1) / 2)) >= 0 ? 1 : -1;
    const sides = straights(path).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
    const st = [];
    for (const [a, b] of sides) { const s = bestOn(line, roads, occ, a, b, st, 60, out); if (s) st.push(s); }
    if (st.length < 3) continue;
    // lados compridos ganham outra(s), até o teto do tamanho
    const max = MAX_ST[size] ?? MAX_ST.medium;
    for (let pass = 0; pass < 3 && st.length < max; pass++) for (const [a, b] of sides) {
      if (st.length >= max) break;
      const s = bestOn(line, roads, occ, a, b, st, Math.max(60, Math.min(160, line.len / (max + 2))), out);
      if (s) st.push(s);
    }
    return { line, st };
  }
  return null;
}

/** Sem laço: vai e vem na rua mais longa com 2 ou mais estações. */
function shuttleLine(roads, occ, style, size) {
  const long = roads.filter(r => !r.river && r.b - r.a >= 2 * SPEC.PLAT_LEN + 62).sort((p, q) => (q.b - q.a) - (p.b - p.a));
  for (const r of long) {
    const path = [r.axis === 'x' ? ['l', r3(r.a + 1), r.c, r3(r.b - 1), r.c] : ['l', r.c, r3(r.a + 1), r.c, r3(r.b - 1)]];
    const line = { style, h: SPEC.H, floor: SPEC.FLOOR, loop: false, R: SPEC.R, path, len: r3(pathLength(path)), cars: SPEC.CARS };
    if (!clearPath(line, occ)) continue;
    const st = [], max = MAX_ST[size] ?? MAX_ST.medium;
    const a = bestOn(line, roads, occ, 0, line.len / 3, st, 60, 1);
    if (a) st.push(a);
    const b = bestOn(line, roads, occ, line.len * 2 / 3, line.len, st, 60, 1);
    if (b) st.push(b);
    if (st.length < 2) continue;
    for (let k = 2; k < max; k++) { const s = bestOn(line, roads, occ, 0, line.len, st, Math.max(60, line.len / max), 1); if (!s) break; st.push(s); }
    return { line, st };
  }
  return null;
}

// ------------------------------------------------------------------ peças
const piece = (name, primitive, params, position, rotation, extra = {}) =>
  createEntity('prop', { name, primitive, params, position, rotation, scale: [1, 1, 1], collider: 'none', noCompanions: true, surface: 'concrete', ...extra });
// `roof`: o seletor de andar e o botão de telhados do mestre escondem (engine/levels.js), sem código novo
const ROOF = level => ({ level, roof: true, roofHidden: false });

/** Trecho [s0, s1] de uma peça do traçado, em coordenadas relativas a (ox, oz). */
function sliceOf(p, u0, u1, ox, oz) {
  if (p[0] === 'l') {
    const L = pieceLength(p), dx = (p[3] - p[1]) / L, dz = (p[4] - p[2]) / L;
    return ['l', r3(p[1] + dx * u0 - ox), r3(p[2] + dz * u0 - oz), r3(p[1] + dx * u1 - ox), r3(p[2] + dz * u1 - oz)];
  }
  const dir = p[5] >= p[4] ? 1 : -1;
  return ['a', r3(p[1] - ox), r3(p[2] - oz), p[3], p[4] + dir * u0 / p[3], p[4] + dir * u1 / p[3]];
}

/** Pilares no eixo a cada 12 m, fora de cruzamento, faixa, rio e objetos: lista de s. */
function pillars(line, roads, occ) {
  const out = [], p = {};
  for (let s = 6; s < line.len - 1; s += 12) {
    for (const d of [0, 1.5, -1.5, 3, -3, 4.5, -4.5]) {
      poseAt(line, s + d, p);
      if (p.curve) continue;
      const along = Math.abs(p.dx) > Math.abs(p.dz) ? 'x' : 'z', u = along === 'x' ? p.x : p.z;
      // rua transversal (com a faixa de pedestres, ~3 m de cada lado) ou rio
      const crossing = roads.some(r => {
        if (r.axis === along) return false;
        const c = along === 'x' ? p.z : p.x;
        return c > r.a - 1 && c < r.b + 1 && Math.abs(u - r.c) < r.w / 2 + 3.6;
      }) || roads.some(r => r.river && Math.abs((r.axis === 'x' ? p.z : p.x) - r.c) < r.w / 2 + 1 && (r.axis === 'x' ? p.x : p.z) > r.a && (r.axis === 'x' ? p.x : p.z) < r.b);
      if (crossing || occ.low(p.x, p.z, 0.8)) continue;
      out.push(s + d);
      break;
    }
  }
  return out;
}

function decks(line, pil) {
  const out = [], at = [];
  let acc = 0;
  for (const p of line.path) { at.push(acc); acc += pieceLength(p); }
  line.path.forEach((p, i) => {
    const L = pieceLength(p), n = Math.max(1, Math.ceil(L / 36 - 1e-9));
    for (let k = 0; k < n; k++) {
      const u0 = L * k / n, u1 = L * (k + 1) / n, m = poseAt(line, at[i] + (u0 + u1) / 2, {}), ox = r3(m.x), oz = r3(m.z);
      const own = pil.filter(s => s >= at[i] + u0 && s < at[i] + u1).map(s => { const q = poseAt(line, s, {}); return [r3(q.x - ox), r3(q.z - oz), r3(Math.atan2(-q.dz, q.dx))]; });
      out.push(piece('Viaduto do metrô', 'pack:metro-deck', { style: line.style, path: [sliceOf(p, u0, u1, ox, oz)], pillars: own, y: line.floor, h: line.h, w: SPEC.DECK_HALF * 2 }, [ox, 0, oz], [0, 0, 0], ROOF(2)));
    }
  });
  return out;
}

/** Portas das duas composições paradas no centro da estação (x local dos vãos da plataforma). */
const GATES = Array.from({ length: SPEC.CARS }, (_, c) => SPEC.DOOR_X.map(x => r3((c - (SPEC.CARS - 1) / 2) * SPEC.CAR_PITCH + x))).flat();

function stations(line, st) {
  const out = [], used = new Map();
  st.forEach((q, i) => {
    let name = q.road.name ? `Estação ${q.road.name}` : `Estação ${i + 1}`;
    const n = (used.get(name) || 0) + 1;
    used.set(name, n);
    if (n > 1) name += ' ' + 'I'.repeat(n);
    line.st[i].name = name;
    const pos = [r3(q.x), 0, r3(q.z)], rot = [0, r3(q.yaw), 0];
    out.push(piece(name, 'pack:metro-station', {
      style: line.style, name, st: i, side: q.side, floor: line.floor, len: SPEC.PLAT_LEN, w: SPEC.PLAT_W, edge: SPEC.PLAT_EDGE,
      stair: q.stair, walk: q.walk, doors: GATES.slice(), doorW: SPEC.DOOR_W,
    }, pos, rot, { level: 0 }));
    out.push(piece(name + ' (cobertura)', 'pack:metro-cover', { style: line.style, side: q.side, floor: line.floor, len: SPEC.PLAT_LEN, w: SPEC.PLAT_W, edge: SPEC.PLAT_EDGE, h: 3.2 }, pos.slice(), rot.slice(), ROOF(3)));
  });
  return out;
}

function commuter(rng, era, name, position, facing, extra) {
  return createEntity('token', {
    name, position, facing: r3(facing), disposition: 'neutral', level: 2, showName: false,
    npc: { role: 'commuter', seed: Math.floor(rng.next() * 1e9), era }, vision: { enabled: false, range: 10, mode: 'normal' }, ...extra,
  });
}

/** Até 2 esperando por estação e 2 sentados por trem. */
function people(rng, era, line, lineId, run, st) {
  const out = [];
  st.forEach((q, i) => {
    const P = poseAt(line, q.s, {}), n = rng.int(0, 2);
    for (let k = 0; k < n; k++) {
      const lx = (k ? 1 : -1) * rng.range(1, 6), lz = q.side * (SPEC.PLAT_EDGE + rng.range(1.2, 2.4));
      out.push(commuter(rng, era, 'Passageiro', [r3(P.x + P.dx * lx - P.dz * lz), line.floor, r3(P.z + P.dz * lx + P.dx * lz)], Math.atan2(-q.side * P.dx, q.side * P.dz), {}));
    }
  });
  for (let t = 0; t < line.trains; t++) {
    const taken = new Set();
    for (let k = 0; k < 2; k++) {
      let seat = rng.int(0, SEATS.length - 1);
      if (taken.has(seat)) seat = (seat + 1) % SEATS.length;
      taken.add(seat);
      const S = SEATS[seat], ride = { line: lineId, t, c: k % line.cars, x: S.x, z: S.z, f: r3(S.f), seat };
      const w = ridePose(line, run, ride, 0);
      out.push(commuter(rng, era, 'Passageiro', [r3(w.x), line.floor, r3(w.z)], w.facing, { ride, pose: 'sit' }));
    }
  }
  return out;
}

/** Tira o que o volume novo cruza. */
function clearVolume(res, line) {
  const walks = res.entities.filter(e => idOf(e) === 'cy-walkway').map(e => ({ box: boxOf(e), h: e.params?.h ?? 5.4 }));
  const axis = grid();
  const p = {};
  for (let s = 0; s <= line.len; s += 0.5) { poseAt(line, s, p); const q = [p.x, p.z]; axis.add(q, q[0] - 4, q[1] - 4, q[0] + 4, q[1] + 4); }
  const nearAxis = (x, z, r) => axis.near(x, z).some(q => Math.hypot(q[0] - x, q[1] - z) < r);
  res.entities = res.entities.filter(e => {
    if (!Array.isArray(e.position)) return true;
    const id = idOf(e), [x, y, z] = e.position;
    if (e.kind === 'prop' && GONE.test(id)) return false;
    // quem estava em cima de uma passarela retirada
    if (walks.some(w => y > w.h - 0.6 && y < w.h + 1.4 && boxDist(w.box, x, z) < 0.1)) return false;
    if (e.kind !== 'prop') return true;
    if (id === 'tree') return !nearAxis(x, z, 2.6);
    if (!WIRES.test(id)) return true;
    const P = e.params || {}, h = y + (+P.y || 0) || y;
    if (h < SPEC.VOL_Y0 || h > 11) return true;
    const ry = e.rotation?.[1] || 0, L = +P.l || +P.len || 12;
    // o fio corre do ponto até `l` em +z local; o letreiro suspenso é centrado e corre em x local
    const dir = id === 'neon-span' ? [Math.cos(ry), -Math.sin(ry)] : [Math.sin(ry), Math.cos(ry)], from = id === 'neon-span' ? -L / 2 : 0;
    for (let u = 0; u <= L; u += 0.5) if (nearAxis(x + dir[0] * (from + u), z + dir[1] * (from + u), SPEC.DECK_HALF + 0.3)) return false;
    return true;
  });
}

function buildMetro(res, o, style) {
  const roads = mergeRoads(res.roadSegs);
  if (!roads.length || linesOf(res.entities).length) return false;
  const rng = makeRng(o.seed + '-metro'), occ = survey(res);
  const found = loopLine(roads, occ, style, o.size, rng) || shuttleLine(roads, occ, style, o.size);
  if (!found) return false;
  const { line } = found, st = found.st.sort((a, b) => a.s - b.s);
  line.st = st.map(q => ({ s: q.s, side: q.side, name: '' }));
  const stationEnts = stations(line, st); // dá o nome das paradas antes de contar os trens
  line.trains = trainCount(line);
  clearVolume(res, line);
  const after = survey(res), pil = pillars(line, roads, after);
  const id = 'tv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10), run = { on: true, t0: 0, off: 0 };
  const entry = piece('Linha do metrô', 'pack:metro-line', {}, [0, 0, 0], [0, 0, 0], { metro: { v: 1, line, run } });
  entry.id = id;
  const ghost = style === 'fantasma' || !!o.horror;
  // ordem (cityTransit.js): a linha vem antes de quem a refere
  res.entities.push(entry, ...decks(line, pil), ...stationEnts, ...(ghost ? [] : people(rng, style === 'cyber' ? 'cyberpunk' : 'moderno', line, id, run, st)));
  // pilar no meio da rua: o trânsito não ultrapassa pelo centro (server/mods/cyberTraffic.js)
  if (pil.length && res.scene.traffic) res.scene.traffic.mid = true;
  return true;
}
