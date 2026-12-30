// V8 (D3a, 5.3 "Vilas Medievais" + A6) — VILA MEDIEVAL IMERSIVA E ARTESANAL (substitui o tipo de mapa 'village' via registerMapType; a vila
// assombrada 'horror-village' continua no genVillageV5 do build/city.js, intacta). Mesmas opções do diálogo (formato, quantidades, tamanho, semente).
//   - Terreno ondulado (relevo da V7) com uma COLINA (capela ou torre redonda do D2 no topo, caminho até lá);
//   - RIACHO sinuoso com margens de terra/pedra, vegetação ribeirinha densa e PONTE de pedra em arco na estrada principal;
//   - PRAÇA CENTRAL de 25 × 25 m em paralelepípedo com poço coberto (manivela, corda, balde) e 3–4 barracas abastecidas;
//   - estrada principal sinuosa (4,5 m) com vielas (2,5 m); zoneamento: comércio e ferreiro perto da praça, casas de artesão e de camponês
//     coladas umas nas outras (cada uma com horta, cerca de vime ou muro de pedra, quintal), periferia agrícola (trigo, moinho, estábulo, feno);
//   - vida e atmosfera: sulcos de carroça, poças refletivas, postes com lampiões, placas de ofício, bebedouro, carroças, lenha, varais que
//     balançam, fumaça de chaminé, poeira dourada no ar, vegetação de estilo irlandês e luz Golden Hour (sol a 24°, 3200 K) com céu frio #6e8bb5.
// A6: o mapa liga `grid.baseOpacity = 0`: a grade branca some fora do modo construção/combate (mods/smartGrid.js lê a chave).
// Segurança: `globalThis.__legacyVillage = true` devolve o gerador antigo (teste A/B sem recarregar). Casas: build/villageHouses.js.
import { registerMapType, MAP_TYPES, makeRng, r3, clamp, terrainEntity, distToPoly, circlePts, vehicleEntity } from '../engine/generators.js';
import { makeRelief, reliefTiles, snapTokens, RELIEF_AMP } from './relief.js';
import { createEntity } from '../shared/entities.js';
import {
  genVillageV5, VILLAGE_LAYOUTS, VILLAGE_COUNTS, CITY_KINDS, planCounts, autoCounts, makeItem, buildItem, populate, Folk, buildPark,
  cityTree, cityItem, cityLight, stallGoods,
} from './city.js';
import { buildTower } from './towers.js';
import { stallParamsAt } from '../places/stallGoods.js';
import './castleAssets.js';
import './villageProps.js';
import { buildVillageHouse, HOUSE_SCALES } from './villageHouses.js';
import { pickCrops, cropProps, cutUnder, findFieldSpot, obstaclesOf, pathBoxes, trimFields } from './farmCrops.js'; // V9 (4.3)

const PI = Math.PI, SIZE_I = { small: 0, medium: 1, large: 2 };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const AUTO = (() => { const t = ['small', 'medium', 'large'].map(s => autoCounts('village', s)), o = {}; for (const k of Object.keys(t[0])) o[k] = t.map(x => x[k]); return o; })();
const SKIP_KINDS = new Set(['park', 'house-small', 'house-large']);   // casas e igreja têm tratamento próprio; praças (park) viram o gramado extra

// ---------------------------------------------------------------- geometria 2D (caixas orientadas)
const rad = deg => deg * PI / 180;
/** Caixa orientada de um retângulo local (ext) de uma construção em (cx,cz) com yaw th (rad, convenção do Builder), mais folga pad. */
function obbOf(cx, cz, th, ext, pad = 0) {
  const c = Math.cos(th), s = Math.sin(th), lx = (ext.x0 + ext.x1) / 2, lz = (ext.z0 + ext.z1) / 2;
  return { x: cx + lx * c + lz * s, z: cz - lx * s + lz * c, hx: (ext.x1 - ext.x0) / 2 + pad, hz: (ext.z1 - ext.z0) / 2 + pad, ux: c, uz: -s, vx: s, vz: c };
}
function obbHit(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const ax of [[a.ux, a.uz], [a.vx, a.vz], [b.ux, b.uz], [b.vx, b.vz]]) {
    const ra = a.hx * Math.abs(ax[0] * a.ux + ax[1] * a.uz) + a.hz * Math.abs(ax[0] * a.vx + ax[1] * a.vz);
    const rb = b.hx * Math.abs(ax[0] * b.ux + ax[1] * b.uz) + b.hz * Math.abs(ax[0] * b.vx + ax[1] * b.vz);
    if (Math.abs(dx * ax[0] + dz * ax[1]) > ra + rb) return false;
  }
  return true;
}
function distToObb(px, pz, b) {
  const dx = px - b.x, dz = pz - b.z, u = dx * b.ux + dz * b.uz, v = dx * b.vx + dz * b.vz;
  return Math.hypot(Math.max(Math.abs(u) - b.hx, 0), Math.max(Math.abs(v) - b.hz, 0));
}
const obbRadius = b => Math.hypot(b.hx, b.hz);
function resample(pts, step) {
  const out = [pts[0].slice()];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], len = Math.hypot(bx - ax, bz - az);
    let d = step - carry;
    while (d <= len) { const t = d / len; out.push([ax + (bx - ax) * t, az + (bz - az) * t]); d += step; }
    carry = len - (d - step);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(out[out.length - 1][0] - last[0], out[out.length - 1][1] - last[1]) > step * 0.3) out.push(last.slice());
  return out;
}
/** Catmull-Rom por pontos de controle → polilinha suave. */
function smooth(ctrl, per = 6) {
  const out = [];
  const P = i => ctrl[Math.max(0, Math.min(ctrl.length - 1, i))];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(a => 0.5 * ((2 * p1[a]) + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3)));
    }
  }
  out.push(ctrl[ctrl.length - 1].slice());
  return out.map(p => [r3(p[0]), r3(p[1])]);
}
function segIntersect(p1, p2, p3, p4) {
  const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
  if (Math.abs(d) < 1e-9) return null;
  const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d, u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, x: p1[0] + (p2[0] - p1[0]) * t, z: p1[1] + (p2[1] - p1[1]) * t };
}

// ---------------------------------------------------------------- rede de estradas e riacho
const PLAZA_H = 12.5;   // meia-largura da praça (25 × 25 m)
function makeNet(layout, half, R, si) {
  const E = half - 4;
  const wob = (a1, a2) => { const l1 = R.range(22, 34), l2 = R.range(11, 16), p1 = R.range(0, 6.28), p2 = R.range(0, 6.28); const f = t => a1 * Math.sin(t / l1 + p1) + a2 * Math.sin(t / l2 + p2); const f0 = f(0); return t => f(t) - f0 * Math.max(0, 1 - Math.abs(t) / 18); };
  const roads = [];
  const wz = wob(R.range(3.5, 5.5), R.range(1, 2));
  const mainPts = []; for (let x = -E; x <= E + 0.01; x += 4) mainPts.push([r3(x), r3(wz(x))]);
  roads.push({ pts: smooth(mainPts, 4), half: 2.25, kind: 'main' });
  let wall = false;
  if (layout === 'ring') {
    roads.push({ pts: circlePts(0, 0, 19, 32).map(p => [p[0], p[1] + wz(p[0]) * 0.0]), half: 1.9, kind: 'ring' });
    const wx = wob(R.range(3, 5), R.range(0.8, 1.6)), ns = []; for (let z = -E; z <= E + 0.01; z += 4) ns.push([r3(wx(z)), r3(z)]);
    roads.push({ pts: smooth(ns, 4), half: 2.0, kind: 'cross' });
  } else if (layout === 'scattered') {
    for (let k = 0; k < 4; k++) { const a = R.range(0.5, 1.2) + k * PI / 2 + R.range(-0.15, 0.15), pts = [[0, 0]]; const wv = R.range(-3, 3); for (let r = 6; r <= E * 1.3; r += 6) pts.push([r3(Math.cos(a) * r - Math.sin(a) * Math.sin(r / 14) * wv), r3(Math.sin(a) * r + Math.cos(a) * Math.sin(r / 14) * wv)]); roads.push({ pts: smooth(pts.filter(p => Math.abs(p[0]) < E + 1 && Math.abs(p[1]) < E + 1), 3), half: 2.0, kind: 'cross' }); }
  } else if (layout !== 'linear') {
    const wx = wob(R.range(3, 5), R.range(0.8, 1.6)), ns = []; for (let z = -E; z <= E + 0.01; z += 4) ns.push([r3(wx(z)), r3(z)]);
    roads.push({ pts: smooth(ns, 4), half: 2.0, kind: 'cross' });
    if (layout === 'walled') wall = true;
  }
  // riacho: corta o mapa de norte a sul de um lado, serpenteando (nunca passa pela praça)
  const sx = R.chance(0.5) ? 1 : -1, Xs = clamp(layout === 'river' ? half * 0.4 : half * 0.58, 28, half - 14);
  const A1 = R.range(4.5, 6.5), A2 = R.range(1.4, 2.4), l1 = R.range(17, 24), l2 = R.range(8, 11), p1 = R.range(0, 6.28), p2 = R.range(0, 6.28);
  const ctrl = []; for (let z = -half - 8; z <= half + 8.01; z += 5) ctrl.push([r3(sx * Xs + A1 * Math.sin(z / l1 + p1) + A2 * Math.sin(z / l2 + p2)), r3(z)]);
  const stream = smooth(ctrl, 4);
  return { roads, stream, sx, Xs, wall, wz };
}

// ---------------------------------------------------------------- gerador
function genMedievalVillage(o, R0) {
  o = { ...o };
  const si = SIZE_I[o.size] ?? 1;
  o.style = 'medieval'; o.bsize = si === 2 ? 'medium' : 'small';
  const lr = makeRng(`formato-${o.seed}-vila`); for (let k = 0; k < 3; k++) lr.next();
  const layout = VILLAGE_LAYOUTS.some(l => l[0] === o.layout) ? o.layout : lr.pick(VILLAGE_LAYOUTS)[0];
  const counts = planCounts(o, AUTO);
  const nA = counts['house-small'], nB = counts['house-large'], nSmith = nA + nB > 0 ? (si === 2 ? 2 : 1) : 0;
  const amp = RELIEF_AMP[o.relief] ?? RELIEF_AMP.hills;
  const hillBuilding = counts.church > 0 ? 'church' : 'tower';
  const seed = String(o.seed ?? 'vila');

  // ---- itens de estabelecimento (do city.js: reais, com interior), e os artesãos/camponeses da vila
  const estItems = [];
  { const R = makeRng(`${seed}-vv-est`); for (const [kind, n0] of Object.entries(counts)) if (!SKIP_KINDS.has(kind)) { const n = kind === 'church' && hillBuilding === 'church' ? n0 - 1 : n0; for (let k = 0; k < n; k++) estItems.push(makeItem(kind, o, R, k + (kind === 'church' ? 1 : 0))); } }
  const sizeDims = it => [it.W + (it.extW || 0), it.D];
  estItems.sort((a, b) => sizeDims(b)[0] * sizeDims(b)[1] - sizeDims(a)[0] * sizeDims(a)[1]);

  let size = [84, 110, 146][si];
  const area = estItems.reduce((s, it) => s + (sizeDims(it)[0] + 4) * (sizeDims(it)[1] + 4), 0) + nA * 80 + nB * 130 + nSmith * 110 + counts.park * 400 + 900;
  size = Math.max(size, Math.ceil(Math.sqrt(area / 0.34) / 10) * 10);

  let W = null;
  for (let attempt = 0; attempt < 14 && !W; attempt++) { // V8: 14 tentativas (eram 8): em formato apertado (linear médio) a casa de cura só coube na 9ª+
    const r = layoutWorld(o, { si, size: size + attempt * 14, layout, counts, amp, nA, nB, nSmith, estItems, hillBuilding, seed, attempt });
    if (r.ok || attempt === 13) W = r;
  }
  return furnishWorld(o, W, { si, layout, counts, amp, seed });
}

// ---------------------------------------------------------------- fase 1: terreno, estradas, riacho, colina e lotes
function layoutWorld(o, P) {
  const { si, size, layout, amp, seed, attempt } = P, half = size / 2;
  const R = makeRng(`${seed}-vv-${attempt}`);
  const net = makeNet(layout, half, R, si);
  const rel = amp > 0 ? makeRelief({ seed: `${seed}-relevo`, amp }) : null;
  const SW = 5.4;                                                              // largura do riacho
  const roads = net.roads;
  // colina (lado oposto ao riacho) — capela ou torre redonda no topo
  const hillDims = P.hillBuilding === 'church' ? { Rt: 17, Rh: 30 } : { Rt: 10, Rh: 22 };
  const hillY = amp >= 3 ? 3.2 : amp > 0 ? 2.2 : 0;
  const hill = { x: r3(-net.sx * Math.min(half - hillDims.Rt - 4, half * 0.5)), z: r3((R.chance(0.5) ? 1 : -1) * R.range(0.34, 0.46) * half), ...hillDims, y: hillY };
  const bump = (x, z) => (hillY > 0 ? hillY * (1 - sstep(hill.Rt, hill.Rh, Math.hypot(x - hill.x, z - hill.z))) : 0);
  // caminho até a colina: da estrada principal mais próxima, sinuoso
  { const main = roads[0].pts; let best = main[0], bd = 1e9; for (const p of main) { const d = Math.hypot(p[0] - hill.x, p[1] - hill.z); if (d < bd) { bd = d; best = p; } }
    const ctrl = [best], steps = 4; for (let k = 1; k < steps; k++) { const t = k / steps; ctrl.push([r3(best[0] + (hill.x - best[0]) * t + R.range(-3, 3)), r3(best[1] + (hill.z - best[1]) * t + R.range(-3, 3))]); } ctrl.push([hill.x, hill.z]);
    roads.push({ pts: smooth(ctrl, 5), half: 1.6, kind: 'hill' }); }
  // vielas saindo da estrada principal (e da transversal), param antes do riacho, da praça e da colina
  const streamD = (x, z) => distToPoly(x, z, net.stream);
  const inPlaza = (x, z, m = 0) => Math.abs(x) < PLAZA_H + m && Math.abs(z) < PLAZA_H + m;
  const nAlley = [4, 6, 9][si];
  for (const base of [roads[0], ...roads.filter(r => r.kind === 'cross' || r.kind === 'ring').slice(0, 1)]) {
    const s = resample(base.pts, 2); const made = [];
    for (let k = 0, tries = 0; made.length < (base === roads[0] ? nAlley : Math.ceil(nAlley / 2)) && tries < 60; tries++) {
      const i = R.int(6, s.length - 7), a = s[i], b = s[i + 1], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / tl, tz = (b[1] - a[1]) / tl;
      if (inPlaza(a[0], a[1], 6) || made.some(m => Math.hypot(m[0] - a[0], m[1] - a[1]) < 15) || streamD(a[0], a[1]) < 14) continue;
      const side = R.chance(0.5) ? 1 : -1, len = R.range(14, 24), nx = -tz * side, nz = tx * side, pts = [[a[0], a[1]]];
      const wv = R.range(-0.25, 0.25);
      for (let d = 3; d <= len; d += 3) { const x = a[0] + nx * d + tx * Math.sin(d / 5) * wv * d, z = a[1] + nz * d + tz * Math.sin(d / 5) * wv * d; if (Math.abs(x) > half - 6 || Math.abs(z) > half - 6 || streamD(x, z) < SW / 2 + 9 || inPlaza(x, z, 3) || Math.hypot(x - hill.x, z - hill.z) < hill.Rh) break; pts.push([r3(x), r3(z)]); }
      if (pts.length < 3) continue;
      made.push(a); k++;
      roads.push({ pts: smooth(pts, 3), half: 1.25, kind: 'alley' });
    }
  }
  if (rel) {
    for (const rd of roads) rel.addPath(rd.pts, rd.half + 0.3, 1.2);
    rel.addPath(net.stream, SW / 2 + 2.2, 4, 0);
    const pl = { x0: -PLAZA_H - 1.5, x1: PLAZA_H + 1.5, z0: -PLAZA_H - 1.5, z1: PLAZA_H + 1.5 };
    rel.addPad(pl, rel.probe(pl).mean, 6);
  }
  const gY = (x, z) => (rel ? rel.at(x, z) + bump(x, z) : 0);
  // pontas de amostra das estradas (para folga) e candidatos de frente de lote
  const roadSamples = roads.map(rd => ({ rd, s: resample(rd.pts, 1.6) }));
  const cands = [];
  for (const { rd, s } of roadSamples) {
    if (rd.kind === 'hill') continue;
    for (let i = 1; i < s.length - 1; i++) {
      const a = s[i - 1], b = s[i + 1], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / tl, tz = (b[1] - a[1]) / tl;
      if (Math.abs(s[i][0]) > half - 8 || Math.abs(s[i][1]) > half - 8) continue;
      for (const side of [1, -1]) cands.push({ x: s[i][0], z: s[i][1], nx: -tz * side, nz: tx * side, half: rd.half, dp: Math.hypot(s[i][0], s[i][1]) + R.range(0, 4), kind: rd.kind });
    }
  }
  cands.sort((a, b) => a.dp - b.dp);
  const used = [];                // caixas orientadas ocupadas (construções, jardins, campos…)
  const plazaBox = { x: 0, z: 0, hx: PLAZA_H + 1.5, hz: PLAZA_H + 1.5, ux: 1, uz: 0, vx: 0, vz: 1 };
  const bridgeAt = (() => {       // cruzamento da estrada principal com o riacho
    const m = roads[0].pts;
    for (let i = 1; i < m.length; i++) for (let j = 1; j < net.stream.length; j++) { const h = segIntersect(m[i - 1], m[i], net.stream[j - 1], net.stream[j]); if (h) { const ang = Math.atan2(m[i][1] - m[i - 1][1], m[i][0] - m[i - 1][0]), ang2 = Math.atan2(net.stream[j][1] - net.stream[j - 1][1], net.stream[j][0] - net.stream[j - 1][0]); return { x: h.x, z: h.z, ang, sinX: Math.max(0.45, Math.abs(Math.sin(ang - ang2))) }; } }
    return null;
  })();
  const bridgeObb = bridgeAt ? { x: bridgeAt.x, z: bridgeAt.z, hx: 8.5, hz: 8.5, ux: 1, uz: 0, vx: 0, vz: 1 } : null;
  const flatOk = (b, lim) => {
    if (!rel) return true;
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const u = (i / 4 * 2 - 1) * b.hx, v = (j / 4 * 2 - 1) * b.hz, y = gY(b.x + u * b.ux + v * b.vx, b.z + u * b.uz + v * b.vz); if (y < lo) lo = y; if (y > hi) hi = y; }
    return hi - lo <= lim;
  };
  /** Cabe? caixa b (com folga) fora da praça, do riacho, das estradas (exceto a margem permitida), da colina e das outras caixas. */
  const fits = (b, o2 = {}) => {
    const rr = obbRadius(b);
    if (Math.abs(b.x) + rr > half - 5 || Math.abs(b.z) + rr > half - 5) return false;
    if (obbHit(b, plazaBox)) return false;
    if (Math.hypot(b.x - hill.x, b.z - hill.z) < hill.Rh + rr * 0.5 && !o2.hill) return false;
    if (bridgeObb && obbHit(b, bridgeObb)) return false;
    for (let i = 0; i < net.stream.length; i += 1) { const q = net.stream[i]; if (Math.abs(q[0] - b.x) > rr + SW / 2 + 5 || Math.abs(q[1] - b.z) > rr + SW / 2 + 5) continue; if (distToObb(q[0], q[1], b) < SW / 2 + (o2.streamGap ?? 3)) return false; }
    for (const { rd, s } of roadSamples) {
      if (rd.kind === 'hill' && o2.hill) continue;
      for (let i = 0; i < s.length; i++) { const q = s[i]; if (Math.abs(q[0] - b.x) > rr + rd.half + 1 || Math.abs(q[1] - b.z) > rr + rd.half + 1) continue; if (distToObb(q[0], q[1], b) < rd.half + (o2.roadGap ?? 0.3)) return false; }
    }
    for (const u of used) if (Math.abs(u.x - b.x) < rr + obbRadius(u) && Math.abs(u.z - b.z) < rr + obbRadius(u) && obbHit(b, u)) return false;
    return true;
  };
  const sbMin = 0.5;
  const placed = [];
  /** Põe uma construção na primeira frente de lote livre (dos mais centrais para fora). spec: { ext, pad, flat, key, tag } → { cx, cz, th (rad), cand } */
  const place = (spec) => {
    for (const c of cands) {
      if (spec.maxDp && c.dp > spec.maxDp) break;
      if (spec.kinds && !spec.kinds.includes(c.kind)) continue;
      const sb = sbMin + (spec.sb ?? 0.3), dist = c.half + sb + spec.ext.z1 + (spec.pad ?? 0.9);
      const cx = c.x + c.nx * dist, cz = c.z + c.nz * dist, th = Math.atan2(-c.nx, -c.nz);        // frente (+z local) para a estrada
      const b = obbOf(cx, cz, th, spec.ext, spec.pad ?? 0.9);
      if (!fits(b)) continue;
      if (!flatOk(obbOf(cx, cz, th, spec.ext, 0), spec.flat ?? 1.5)) continue;
      return { cx, cz, th, cand: c, obb: b };
    }
    return null;
  };
  const claim = (pl, spec, extra = {}) => {
    used.push(pl.obb);
    let yh = 0;
    if (rel) {
      const c = Math.cos(pl.th), s = Math.sin(pl.th), ox = pl.cx * c - pl.cz * s, oz = pl.cx * s + pl.cz * c;
      const inner = { x0: spec.ext.x0 + ox, x1: spec.ext.x1 + ox, z0: spec.ext.z0 + oz, z1: spec.ext.z1 + oz };
      const box = { x0: inner.x0 - 1.2, x1: inner.x1 + 1.2, z0: inner.z0 - 1.2, z1: inner.z1 + 1.2 };
      yh = r3(rel.probe(box, pl.th).mean);
      rel.addPad(box, yh, 2, true, pl.th, inner);
    }
    const rec = { ...pl, spec, yh, ...extra };
    placed.push(rec);
    return rec;
  };
  let fail = 0;
  // 1) colina: capela ou torre redonda no topo, de frente para a vila
  let hillRec = null;
  {
    const toPlaza = Math.atan2(-hill.x, -hill.z), thD = Math.round(toPlaza * 180 / PI / 15) * 15;
    if (P.hillBuilding === 'church') {
      const it = makeItem('church', o, makeRng(`${seed}-vv-church`), 0), ext = { x0: -(it.W + (it.extW || 0)) / 2, x1: (it.W + (it.extW || 0)) / 2, z0: -it.D / 2, z1: it.D / 2 + 1 };
      const pl = { cx: hill.x, cz: hill.z, th: rad(thD), obb: obbOf(hill.x, hill.z, rad(thD), ext, 1) };
      hillRec = claim(pl, { ext }, { kind: 'church', it, hill: true });
    } else {
      const ext = { x0: -5, x1: 5, z0: -5, z1: 6 };
      const pl = { cx: hill.x, cz: hill.z, th: rad(thD), obb: obbOf(hill.x, hill.z, rad(thD), ext, 1) };
      hillRec = claim(pl, { ext }, { kind: 'tower', hill: true });
    }
    hillRec.baseY = rel ? r3(hillRec.yh + hillY) : 0;
  }
  // 2) estabelecimentos (grandes primeiro, o mais perto da praça possível)
  for (const it of P.estItems) {
    const [w, d] = [it.W + (it.extW || 0), it.D], ext = { x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2 + 0.7 };
    const spec = { ext, pad: 1.2, flat: 2.0, sb: 0.5 };
    const pl = place(spec);
    if (!pl) { fail++; continue; }
    claim(pl, spec, { kind: 'est', it });
  }
  // 3) ferreiro(s), casas de artesão, casas de camponês — frente de lote do centro para a periferia
  const mkSpec = (type, scaleIdx) => { const [w0, d0] = ({ A: [6, 8], B: [10, 8], C: [9, 7] })[type], sc = HOUSE_SCALES[scaleIdx], hw = w0 * sc / 2, hd = d0 * sc / 2; return { ext: type === 'A' ? { x0: -hw - 0.6, x1: hw + 0.6, z0: -hd - 0.6, z1: hd + 0.9 } : type === 'B' ? { x0: -hw - 0.5, x1: hw + 0.5, z0: -hd - 0.5, z1: hd + 1.5 } : { x0: -hw - 0.5, x1: hw + 0.5, z0: -hd - 0.5, z1: hd + 3.1 }, pad: 0.6, flat: 1.4, sb: 0.2 }; };
  const hRng = makeRng(`${seed}-vv-h${attempt}`);
  const houses = [];
  for (let k = 0; k < P.nSmith; k++) houses.push('C');
  for (let k = 0; k < P.nB; k++) houses.push('B');
  for (let k = 0; k < P.nA; k++) houses.push('A');
  const A_MAX = si === 2 ? 11 : 8;
  for (const [idx, type] of houses.entries()) {
    const sI = hRng.pick([0, 1, 2, 2, 3, 4]), mirror = hRng.chance(0.5), spec = mkSpec(type, sI);
    let pl = place(type === 'C' ? { ...spec, maxDp: half * 0.75 } : spec);
    if (!pl && type !== 'C') pl = place({ ...mkSpec(type, 0) });
    if (!pl) { fail++; continue; }
    // quintal (jardim) atrás da casa, se couber: reserva a faixa de 3 m
    const rec = claim(pl, spec, { kind: 'house', type, scaleIdx: sI, mirror, idx });
    const hw = type === 'A' ? 3 * HOUSE_SCALES[sI] : type === 'B' ? 5 * HOUSE_SCALES[sI] : 4.5 * HOUSE_SCALES[sI], hd = type === 'A' ? 4 * HOUSE_SCALES[sI] : type === 'B' ? 4 * HOUSE_SCALES[sI] : 3.5 * HOUSE_SCALES[sI];
    const gext = { x0: -hw - 0.3, x1: hw + 0.3, z0: -hd - 3.4, z1: -hd - 0.2 };
    const gb = obbOf(pl.cx, pl.cz, pl.th, gext, 0.1);
    if (type !== 'C' && fits(gb, { roadGap: 0.6, streamGap: 2 }) && flatOk(obbOf(pl.cx, pl.cz, pl.th, gext, 0), 1.2)) { used.push(gb); rec.garden = { ext: gext, hw, hd }; }
  }
  void A_MAX;
  return { ok: fail === 0, fail, size, half, net, roads, roadSamples, rel, gY, bump, hill, hillY, SW, placed, used, bridgeAt, cands, estItems: P.estItems, layout, fits, flatOk, plazaBox, hillRec };
}

// ---------------------------------------------------------------- fase 2: entidades
function furnishWorld(o, W, G) {
  const { si, layout, counts, amp, seed } = G;
  const { size, half, net, roads, rel, gY, bump, hill, hillY, SW, placed, used, bridgeAt, hillRec } = W;
  const R = makeRng(`${seed}-vv-furnish`);
  let reliefT = null; // V9 (3.1)
  const ents = [];
  const ops = [{ op: 'fill', layer: 'grass' }];
  const terr = terrainEntity(size + 20, ops, { density: 5.5, height: 0.38 });
  ents.push(terr);
  const F = new Folk(o, R, ents);
  const decor = [];                         // objetinhos fundidos por célula (pack:vv-prop e companhia)
  const gate = [];                          // faixas de poeira e lama pintadas depois
  const put = (id, x, z, rot, op = {}) => cityItem(ents, id, x, gY(x, z) + (op.y || 0), z, rot, op);
  const dec = (prim, x, z, rot, params, y = 0) => decor.push({ id: prim, p: params, x, y: gY(x, z) + y, z, r: rot });
  const roadDist = (x, z) => { let d = 1e9; for (const rd of roads) d = Math.min(d, distToPoly(x, z, rd.pts) - rd.half); return d; };
  const streamDist = (x, z) => distToPoly(x, z, net.stream) - SW / 2;
  const blocked = (x, z, m = 1) => {
    if (Math.abs(x) < PLAZA_H + m && Math.abs(z) < PLAZA_H + m) return true;
    for (const u of used) { if (Math.abs(u.x - x) > obbRadius(u) + m + 1) continue; if (distToObb(x, z, u) < m) return true; }
    if (bridgeAt && Math.hypot(x - bridgeAt.x, z - bridgeAt.z) < 9) return true;
    return false;
  };
  const free = (x, z, m = 1, rm = 1.2) => !blocked(x, z, m) && roadDist(x, z) > rm && streamDist(x, z) > 0.4 && Math.hypot(x - hill.x, z - hill.z) > (hillRec?.kind === 'church' ? 17 : 10) && Math.abs(x) < half - 3 && Math.abs(z) < half - 3;
  // ---- estradas, praça, riacho no terreno
  for (const rd of roads) ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: rd.pts.map(p => [r3(p[0]), r3(p[1])]), radius: rd.half, strength: 1 });
  ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[-PLAZA_H - 1, 0], [PLAZA_H + 1, 0]], radius: PLAZA_H + 2.5, strength: 1 });
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [[-PLAZA_H + 2, 0], [PLAZA_H - 2, 0]], radius: PLAZA_H - 1.2, strength: 1 });
  const yPl = gY(0, 0);
  ents.push(createEntity('prop', { name: 'Praça de paralelepípedo', primitive: 'floor', params: { w: 25, d: 25, thickness: 0.06, material: 'cobblestone' }, position: [0, r3(yPl + 0.04), 0], rotation: [0, 0, 0], collider: 'none', surface: 'stone', noCompanions: true, locked: true }));
  // ---- riacho
  ents.push(createEntity('water', { name: 'Riacho', position: [0, 0.15, 0], size: [0, 0], path: net.stream, width: SW, depth: 1.4, flowSpeed: 0.75, waterKind: 'river', shallowColor: '#4a9a8e', deepColor: '#0f3536', floorColor: '#6f6448', waveHeight: 0.03, waveSpeed: 1, foam: true, opacity: 0.9, fish: 0 }));
  ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: net.stream, radius: SW / 2 + 3.2, strength: 1 });
  ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: net.stream, radius: SW / 2 + 1.5, strength: 1 });
  for (let i = 0; i + 6 < net.stream.length; i += 6) if (R.chance(0.45)) ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: net.stream.slice(i, i + 7), radius: SW / 2 + 0.9, strength: 1 });
  ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: net.stream, radius: SW / 2 + 0.8, strength: 1 });
  // ---- ponte de pedra em arco
  if (bridgeAt) {
    const L = clamp(Math.round((SW + 7) / bridgeAt.sinX + 1), 12, 18);
    ents.push(createEntity('prop', { name: 'Ponte de pedra em arco', primitive: 'pack:vv-bridge', position: [r3(bridgeAt.x), r3(gY(bridgeAt.x, bridgeAt.z)), r3(bridgeAt.z)], rotation: [0, r3(Math.atan2(-Math.sin(bridgeAt.ang), Math.cos(bridgeAt.ang))), 0], params: { len: L, width: 4.1, rise: 1.25 }, collider: 'none', surface: 'stone', locked: true, noCompanions: true }));
  }
  // ---- poeira dourada no ar (Golden Hour): emissores 'dust' na praça e ao longo da estrada principal (weather.layers fica vazio: nada herdado vaza entre mapas)
  { const spots = [[0, 0, 26, 24]]; for (const q of resample(roads[0].pts, 24)) if (Math.hypot(q[0], q[1]) > 20 && Math.hypot(q[0], q[1]) < half * 0.8 && spots.length < 6) spots.push([q[0], q[1], 14, 14]);
    for (const [x, z, w, d] of spots) ents.push(createEntity('emitter', { name: 'Poeira dourada', effect: 'dust', position: [r3(x), r3(gY(x, z) + 1.2), r3(z)], size: [w, 4, d], intensity: 0.45, color: '#ffd98a' })); }
  // ---- construções
  const built = [];
  const F0 = F;
  const hillY0 = hillRec?.baseY ?? 0;
  void hillY0;
  for (const rec of placed) {
    const th = rec.th, deg = r3(th * 180 / PI), yh = rec.kind === 'tower' || rec.kind === 'church' ? (rec.baseY ?? 0) : rec.yh;
    if (rec.kind === 'est') {
      const res = buildItem(rec.it, o, [r3(rec.cx), r3(rec.cz)], deg, yh);
      if (!res) continue;
      ents.push(...res.entities); built.push({ ...rec, res, baseY: yh, it: rec.it });
    } else if (rec.kind === 'church') {
      const it = rec.it, res = buildItem(it, o, [r3(rec.cx), r3(rec.cz)], deg, yh);
      if (res) { ents.push(...res.entities); built.push({ ...rec, res, baseY: yh }); }
    } else if (rec.kind === 'tower') {
      const t = buildTower({ kind: R.pick(['vigia', 'vigia', 'mago']), size: 'medium', seed: `${seed}-torre`, origin: [r3(rec.cx), r3(rec.cz)], facing: deg, baseY: yh, furnish: true, locked: false, people: (x, y, z, op = {}) => F.add(x, y - 0.02, z, { ...op, force: !!op.force }) });
      ents.push(...t.ents);
      built.push({ ...rec, res: { entities: t.ents, groupId: t.groupId, title: 'Torre de vigia' }, baseY: yh, tower: t });
    } else {
      const res = buildVillageHouse({ type: rec.type, seed: `${seed}-casa-${rec.idx}`, origin: [r3(rec.cx), r3(rec.cz)], rotation: deg, baseY: yh, scale: rec.scaleIdx, mirror: rec.mirror, furnish: o.furnish !== false, lights: o.lights !== false, fire: rec.type === 'C' || rec.idx % 3 === 0 || Math.hypot(rec.cx, rec.cz) < half * 0.45, smoke: Math.hypot(rec.cx, rec.cz) < half * 0.62 || rec.type === 'C' });
      ents.push(...res.entities); built.push({ ...rec, res, baseY: yh });
      // caminho de terra da porta até a estrada
      const [ox, oz] = res.doorOut;
      let best = null, bd = 1e9; for (const { s } of W.roadSamples) for (const q of s) { const d = Math.hypot(q[0] - ox, q[1] - oz); if (d < bd) { bd = d; best = q; } }
      if (best) ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(res.doorWorld[0]), r3(res.doorWorld[1])], [r3(ox), r3(oz)], [r3(best[0]), r3(best[1])]], radius: 0.9, strength: 1 });
    }
  }
  // ---- gente: feirantes/vendedores das casas, moradores
  const nearHouse = (x, z) => built.find(b => b.kind === 'house');
  void nearHouse;
  F.phaseMax = Math.round(F.max * 0.3);
  // ---- praça: poço coberto, barracas abastecidas, postes, bancos, carroça, bebedouro
  const [px, pz] = [0, 0];
  const wellRot = R.range(0, PI);
  ents.push(createEntity('prop', { name: 'Poço coberto', primitive: 'pack:vv-well', params: { v: R.int(0, 1) }, position: [px, r3(gY(px, pz)), pz], rotation: [0, r3(wellRot), 0], collider: 'box', surface: 'stone', noCompanions: true }));
  const stalls = si === 0 ? 3 : 4, goodsList = [['Frutas e verduras', '🍎'], ['Pães e queijos', '🧀'], ['Tecidos', '🧵'], ['Ferramentas', '🔨'], ['Ervas e poções', '🌿'], ['Peixe fresco', '🐟']];
  const SG = R.shuffle(goodsList);
  const mainDir = (() => { const m = roads[0].pts; let b = 1; for (let i = 1; i < m.length; i++) if (Math.abs(m[i][0]) < Math.abs(m[b][0])) b = i; return Math.atan2(m[b][1] - m[b - 1][1], m[b][0] - m[b - 1][0]); })();
  void mainDir;
  const stallSpots = [[-7.5, -7.8], [7.6, -7.2], [-7.4, 8.0], [7.8, 7.9]];
  const fairClutter = { 'Frutas e verduras': ['crates', 'baskets'], 'Pães e queijos': ['sacks', 'baskets'], 'Tecidos': ['cloth', 'crates'], 'Ferramentas': ['weapons', 'barrels'], 'Ervas e poções': ['baskets', 'barrels'], 'Peixe fresco': ['fish', 'barrels'] };
  const fair = [];
  for (let k = 0; k < stalls; k++) {
    const [x, z] = stallSpots[k], goods = SG[k % SG.length], fx0 = -x, fz0 = -z, l = Math.hypot(fx0, fz0), fx = fx0 / l, fz = fz0 / l, rot = Math.atan2(fx, fz);
    const shop = { kind: 'general', name: `Barraca de ${goods[0].toLowerCase()}`, style: 'medieval', items: stallGoods(goods[0]) };
    const st = put('market-stall', x, z, rot, { name: `Barraca: ${goods[0]}`, params: stallParamsAt(x, z, 'medieval', goods[0]), extra: { interact: { type: 'shop', state: 'closed', shop } } });
    const v = F.add(x - fx * 1.3, gY(x, z), z - fz * 1.3, { role: 'vendor', name: `${F.first(R.chance(0.5))} (feirante)`, show: true, facing: Math.atan2(fz, fx), force: true, extra: { shop: st.interact?.shop } });
    const c = R.chance(0.75) ? F.add(x + fx * 1.4, gY(x, z), z + fz * 1.4, { role: 'customer', name: `${F.first(R.chance(0.5))} (freguês)` }) : null;
    if (v && c) F.talk([v, c]);
    fair.push(st);
    const kinds = fairClutter[goods[0]] || ['crates', 'barrels'], sx = Math.cos(rot), sz = -Math.sin(rot);
    put('market-clutter', x - fx * 2.4, z - fz * 2.4, rot, { name: 'Mercadoria da feira', params: { kind: kinds[0], seed: k % 4 } });
    put('market-clutter', x + sx * 2.1 - fx * 0.3, z + sz * 2.1 - fz * 0.3, rot, { name: 'Mercadoria da feira', params: { kind: kinds[1], seed: (k + 1) % 4 } });
  }
  // postes com lampião nos cantos e junto à estrada; só alguns acendem de verdade
  const lampSpots = [[-11.5, -11.5], [11.5, -11.5], [-11.5, 11.5], [11.5, 11.5]];
  for (const m of roads.slice(0, 2)) { const s = resample(m.pts, 16); for (let i = 1; i < s.length - 1; i++) { const q = s[i]; if (Math.abs(q[0]) < PLAZA_H + 3 && Math.abs(q[1]) < PLAZA_H + 3) continue; const a = s[i - 1], b = s[i + 1], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const side = i % 2 ? 1 : -1; const lx = q[0] - (b[1] - a[1]) / tl * side * (m.half + 0.9), lz = q[1] + (b[0] - a[0]) / tl * side * (m.half + 0.9); if (free(lx, lz, 1.2, 0.2) && Math.hypot(lx, lz) < half * 0.8) lampSpots.push([lx, lz]); } }
  let nLights = 0;
  lampSpots.forEach(([x, z], i) => {
    dec('pack:vv-prop', x, z, 0, { k: 'lamp' });
    if (o.lights !== false && nLights < 9 && (i < 4 || Math.hypot(x, z) < half * 0.5)) { nLights++; cityLight(ents, x + 0.42, gY(x, z) + 2.1, z, { kelvin: 2400, intensity: 5, distance: 11, name: 'Lampião' }); }
  });
  put('bench-wood', -4.5, -10.2, 0, { name: 'Banco da praça' }); put('bench-wood', 4.5, 10.2, PI, { name: 'Banco da praça' });
  dec('pack:vv-prop', 9.8, 1.5, -PI / 2, { k: 'horsetrough' });
  for (const [x, z, r] of [[-2.8, 3.2, 0.3], [2.4, -3.0, 1.1]]) put('barrel-wine', x, z, r, {});
  ents.push(vehicleEntity('cart', [r3(-9.5), r3(gY(-9.5, 5)), 5], 0.4, {}));
  // aldeões na praça
  for (let k = 0; k < [3, 4, 6][si] && !F.full; k++) { const a = R.range(0, PI * 2), r = R.range(2.5, 6); const x = Math.cos(a) * r, z = Math.sin(a) * r; F.talk([F.add(x - 0.5, gY(x - 0.5, z), z, { role: 'villager' }), F.add(x + 0.5, gY(x + 0.5, z), z, { role: 'villager' }), R.chance(0.3) ? F.add(x, gY(x, z + 0.9), z + 0.9, { role: 'villager' }) : null]); }
  // ---- quintais, hortas, cercas de vime e muros, varais
  let lines = 0;
  for (const b of built) {
    if (b.kind !== 'house') continue;
    const res = b.res, th = b.th;
    const toW = (lx, lz) => res.builder.P(lx, lz);
    if (b.garden) {
      const g = b.garden, hw = g.hw, hd = g.hd, zb = -hd - 3.2, zf = -hd - 0.2;
      // cerca de vime (A) ou muro de pedra seca (B) em U atrás da casa
      const pts = [[-hw - 0.3, zf], [-hw - 0.3, zb], [hw + 0.3, zb], [hw + 0.3, zf]].map(([x, z]) => toW(x, z));
      const kind = b.type === 'A' ? 'pack:vv-wattle' : 'pack:vv-stonewall', hh = b.type === 'A' ? 1.05 : 0.95;
      const ys = pts.map(([x, z]) => gY(x, z) - gY(pts[0][0], pts[0][1]));
      ents.push(createEntity('prop', { name: b.type === 'A' ? 'Cerca de vime (wattle)' : 'Muro de pedra seca', primitive: kind, position: [r3(pts[0][0]), r3(gY(pts[0][0], pts[0][1])), r3(pts[0][1])], rotation: [0, 0, 0], params: { pts: pts.map(p => [r3(p[0] - pts[0][0]), r3(p[1] - pts[0][1])]), ys: ys.map(r3), hh }, collider: 'none', surface: b.type === 'A' ? 'wood' : 'stone', noCompanions: true }));
      // horta e objetos do quintal (poucas peças, variadas por casa)
      const nv = b.type === 'A' ? 2 : 1;
      for (let k = 0; k < nv; k++) { const lx = (k - (nv - 1) / 2) * 2.6 + R.range(-0.2, 0.2), lz = -hd - 1.3; const [wx, wz2] = toW(lx, lz); dec('pack:vv-prop', wx, wz2, th + (R.chance(0.5) ? 0 : PI), { k: 'veg', v: R.int(0, 3) }); }
      const extra = R.pick(['beehive', 'firewood', 'coop', 'rainbarrel', 'ladder', 'clothesline']);
      const [ex, ez] = toW(hw - 0.9, -hd - 2.6);
      if (extra === 'clothesline') { if (lines < 4) { lines++; const [cx2, cz2] = toW(0, -hd - 2.7); dec('pack:vv-clothesline', cx2, cz2, th + 0 + PI / 2 * 0, { len: Math.min(5, hw * 1.7), v: R.int(0, 3) }); } else dec('pack:vv-prop', ex, ez, th, { k: 'firewood', v: R.int(0, 3) }); }
      else if (extra === 'rainbarrel') put('barrel-wine', ex, ez, 0, { name: 'Barril de chuva' });
      else dec('pack:vv-prop', ex, ez, th + R.range(-0.4, 0.4), { k: extra, v: R.int(0, 3) });
    }
    // à frente: lenha na parede, barril/caixote ao lado da porta (A: sempre uma peça), banco (B)
    const hw2 = b.type === 'A' ? 3 : b.type === 'B' ? 5 : 4.5, dsc = HOUSE_SCALES[b.scaleIdx];
    const side = b.mirror ? -1 : 1;
    if (b.type === 'A' && R.chance(0.8)) { const [x, z] = toW(side * (hw2 * dsc - 0.4), 4 * dsc + 0.6); put(R.pick(['barrel-wine', 'crate-wood', 'hay-bale']), x, z, th, {}); }
    if (b.type === 'B') { const [x, z] = toW(side * (-hw2 * dsc + 1.2), 4 * dsc + 0.9); put('barrel-wine', x, z, th, {}); }
  }
  // ---- sulcos de carroça (por trechos da estrada principal e da transversal) e poças
  for (const rd of roads.slice(0, 2)) {
    const s = resample(rd.pts, 2.5);
    for (let i = 0; i + 1 < s.length; i += 11) {
      const seg = s.slice(i, i + 12); if (seg.length < 3) continue;
      const o0 = seg[0], pts = seg.map(p => [r3(p[0] - o0[0]), r3(gY(p[0], p[1]) - gY(o0[0], o0[1])), r3(p[1] - o0[1])]);
      ents.push(createEntity('prop', { name: 'Sulcos de carroça', primitive: 'pack:vv-ruts', params: { pts, gauge: 0.62 }, position: [r3(o0[0]), r3(gY(o0[0], o0[1])), r3(o0[1])], rotation: [0, 0, 0], collider: 'none', noCompanions: true, locked: true }));
    }
  }
  { const s = resample(roads[0].pts, 5);
    for (let i = 2; i < s.length - 2 && decor.filter(d => d.id === 'pack:vv-puddle').length < [8, 12, 16][si]; i++) {
      if (!R.chance(0.4) || Math.abs(s[i][0]) < PLAZA_H) continue;
      const a = s[i - 1], b = s[i + 1], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, off = R.range(-1.4, 1.4), x = s[i][0] - (b[1] - a[1]) / tl * off, z = s[i][1] + (b[0] - a[0]) / tl * off;
      if (Math.abs(gY(x + 1, z) - gY(x - 1, z)) > 0.35 || Math.abs(gY(x, z + 1) - gY(x, z - 1)) > 0.35) continue;
      dec('pack:vv-puddle', x, z, R.range(0, 6.28), { r: R.range(0.7, 1.5), v: R.int(0, 9) }, 0.0);
    }
    for (let k = 0; k < 3; k++) dec('pack:vv-puddle', R.range(-8, 8), R.range(-8, 8), R.range(0, 6.28), { r: R.range(0.6, 1.2), v: k }, 0.0);
  }
  // ---- sítio da periferia: campos de trigo, moinho de vento, estábulo, feno, espantalhos
  const farFree = (x, z, rx, rz, a = 0) => { const b = obbOf(x, z, a, { x0: -rx, x1: rx, z0: -rz, z1: rz }, 1.2); return b; };
  const site = (rx, rz, tries = 140, minR = half * 0.46, flat = 1.5) => {
    for (let t = 0; t < tries; t++) {
      const x = R.range(-half + rx + 6, half - rx - 6), z = R.range(-half + rz + 6, half - rz - 6);
      if (Math.hypot(x, z) < minR) continue;
      const a = R.pick([0, PI / 2]) + R.range(-0.2, 0.2), b = farFree(x, z, rx, rz, a);
      if (!W.fits(b, { roadGap: 1.2, streamGap: 3 })) continue;
      if (!W.flatOk(farFree(x, z, rx, rz, a), flat)) continue;
      used.push(b);
      if (rel) { const c = Math.cos(a), s = Math.sin(a), ox = x * c - z * s, oz = x * s + z * c, box = { x0: ox - rx, x1: ox + rx, z0: oz - rz, z1: oz + rz }; rel.addPad(box, r3(rel.probe(box, a).mean), 3, false, a); }
      return { x, z, a };
    }
    return null;
  };
  const fields = [];
  for (let k = 0; k < [2, 4, 6][si]; k++) {
    const w = R.pick([14, 18, 20]), d = R.pick([10, 12, 14]), s = site(w / 2, d / 2, 160, half * 0.42);
    if (!s) continue;
    fields.push({ ...s, w, d });
  }
  // V9 (4.3): culturas com sorteio próprio (o resto da vila sai igual); com 2+ campos, pelo menos um é milharal
  const FC = makeRng(`${seed}-culturas`);
  { const crops = pickCrops(FC, 'europa', fields.length);
    if (fields.length >= 2 && !crops.includes('corn')) crops[FC.int(0, fields.length - 1)] = 'corn';
    fields.forEach((f, i) => { f.kind = crops[i]; }); }
  const mill = site(3.2, 3.2, 200, half * 0.5, 1.2);
  const stable = site(6, 5, 200, half * 0.4, 1.0);
  // ---- terreno com relevo (agora que todos os platôs foram registrados)
  if (rel) {
    const T = reliefTiles(terr.size, terr.res, terr.center, gY);
    terr.maxHeight = T.maxHeight; terr.tiles = T.tiles; reliefT = T;
  }
  for (const f of fields) {
    const y = gY(f.x, f.z);
    const crop = cropProps(f.kind);
    ents.push(createEntity('prop', { name: crop.name, primitive: 'pack:crop-field', params: { w: Math.min(24, f.w), d: Math.min(24, f.d), ...crop.params }, position: [r3(f.x), r3(y), r3(f.z)], rotation: [0, r3(f.a), 0], collider: 'none', surface: 'dirt', noCompanions: true }));
    ops.push(...cutUnder(f.x, f.z, f.a, f.w, f.d)); // V9 (4.3): sem grama por dentro da plantação
    const [rx2, rz2] = [Math.cos(f.a), -Math.sin(f.a)];
    put('scarecrow', f.x + rx2 * 2, f.z + rz2 * 2, f.a, {});
    // cerca de vime baixa em duas faces do campo
    const hxw = f.w / 2 + 0.5, hzw = f.d / 2 + 0.5, c = Math.cos(f.a), s = Math.sin(f.a), tw = (lx, lz) => [f.x + lx * c + lz * s, f.z - lx * s + lz * c];
    const pts = [tw(-hxw, hzw), tw(hxw, hzw), tw(hxw, -hzw)];
    ents.push(createEntity('prop', { name: 'Cerca de vime (wattle)', primitive: 'pack:vv-wattle', position: [r3(pts[0][0]), r3(gY(pts[0][0], pts[0][1])), r3(pts[0][1])], rotation: [0, 0, 0], params: { pts: pts.map(p => [r3(p[0] - pts[0][0]), r3(p[1] - pts[0][1])]), ys: pts.map(p => r3(gY(p[0], p[1]) - gY(pts[0][0], pts[0][1]))), hh: 0.95 }, collider: 'none', surface: 'wood', noCompanions: true }));
    if (R.chance(0.6)) put('haystack', ...tw(hxw + 2.4, -hzw + 1) , R.range(0, 6), {});
  }
  if (mill) {
    ents.push(createEntity('prop', { name: 'Moinho de vento', primitive: 'pack:vv-windmill', params: {}, position: [r3(mill.x), r3(gY(mill.x, mill.z)), r3(mill.z)], rotation: [0, r3(R.range(0, 6.28)), 0], collider: 'none', surface: 'stone', noCompanions: true }));
    put('hay-bale', mill.x + 4.2, mill.z + 1, 0.2, {}); put('sack', mill.x - 3.2, mill.z + 2.9, 0.5, {}); put('sack', mill.x - 3.6, mill.z + 2.3, 1.1, {});
    const best = nearestRoad(W.roadSamples, mill.x, mill.z); if (best) ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(mill.x), r3(mill.z)], [r3(best[0]), r3(best[1])]], radius: 1.1, strength: 1 });
  }
  if (stable) {
    const y = gY(stable.x, stable.z), c = Math.cos(stable.a), s = Math.sin(stable.a), tw = (lx, lz) => [stable.x + lx * c + lz * s, stable.z - lx * s + lz * c];
    ents.push(createEntity('prop', { name: 'Estábulo', primitive: 'pack:stable', params: { stalls: 2 }, position: [r3(stable.x), r3(y), r3(stable.z)], rotation: [0, r3(stable.a), 0], collider: 'none', surface: 'wood', noCompanions: true }));
    const pad = [tw(-5.5, -2.2), tw(-5.5, 5.2), tw(5.5, 5.2), tw(5.5, -2.2)];
    ents.push(createEntity('prop', { name: 'Cerca de vime (wattle)', primitive: 'pack:vv-wattle', position: [r3(pad[0][0]), r3(gY(pad[0][0], pad[0][1])), r3(pad[0][1])], rotation: [0, 0, 0], params: { pts: pad.map(p => [r3(p[0] - pad[0][0]), r3(p[1] - pad[0][1])]), ys: pad.map(p => r3(gY(p[0], p[1]) - gY(pad[0][0], pad[0][1]))), hh: 1.1 }, collider: 'none', surface: 'wood', noCompanions: true }));
    const [hx2, hz2] = tw(0, 3.6); dec('pack:vv-prop', hx2, hz2, stable.a, { k: 'horsetrough' });
    for (let k = 0; k < 2; k++) put('cow', ...tw(-3 + k * 4, 2.8), R.range(0, 6.28), {});
    for (let k = 0; k < 2; k++) put('sheep', ...tw(-1 + k * 3, 4.6), R.range(0, 6.28), {});
    put('hay-bale', ...tw(4.2, -1.2), 0.3, {}); put('haystack', ...tw(-6.8, -3), 0, {});
    const best = nearestRoad(W.roadSamples, stable.x, stable.z); if (best) ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(stable.x), r3(stable.z)], [r3(best[0]), r3(best[1])]], radius: 1.3, strength: 1 });
  }
  // ---- muro (formato murado) com portões nas estradas
  if (net.wall) {
    const Wl = half - 3, gateAt = (x, z) => roads.some(rd => rd.kind !== 'hill' && distToPoly(x, z, rd.pts) < 3.4);
    const sides = [[[-Wl, -Wl], [Wl, -Wl]], [[Wl, -Wl], [Wl, Wl]], [[Wl, Wl], [-Wl, Wl]], [[-Wl, Wl], [-Wl, -Wl]]];
    for (const [a, b] of sides) {
      const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2); let run = [];
      const flush = () => { if (run.length > 1) { const p0 = run[0]; ents.push(createEntity('prop', { name: 'Muro da vila', primitive: 'pack:vv-stonewall', position: [r3(p0[0]), r3(gY(p0[0], p0[1])), r3(p0[1])], rotation: [0, 0, 0], params: { pts: run.map(p => [r3(p[0] - p0[0]), r3(p[1] - p0[1])]), ys: run.map(p => r3(gY(p[0], p[1]) - gY(p0[0], p0[1]))), hh: 2.2 }, collider: 'none', surface: 'stone', noCompanions: true })); } run = []; };
      for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n; if (gateAt(x, z) || streamDist(x, z) < 1.5) { flush(); continue; } run.push([x, z]); }
      flush();
    }
  }
  // ---- vegetação: ribeirinha densa e estilo irlandês (samambaias, arbustos, juncos, salgueiros, pedras com musgo), árvores esparsas
  const seasonV = o.season || 'summer';
  const tr = (x, z, sp, h) => { const n0 = ents.length; cityTree(ents, R, x, z, sp, seasonV, { h }); ents[n0].position[1] = r3(gY(x, z)); };
  const nStream = Math.round(net.stream.length * [1.0, 1.4, 1.8][si]);
  for (let k = 0, t = 0; k < nStream && t < nStream * 12; t++) {
    const i = R.int(1, net.stream.length - 2), q = net.stream[i], a = net.stream[i - 1], b = net.stream[i + 1], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const side = R.chance(0.5) ? 1 : -1, off = SW / 2 + R.range(0.3, 8.5), x = q[0] - (b[1] - a[1]) / tl * side * off, z = q[1] + (b[0] - a[0]) / tl * side * off;
    if (!free(x, z, 1.4, 1.6) || Math.abs(x) > half - 3 || Math.abs(z) > half - 3) continue;
    const near = off < SW / 2 + 1.4, r = R.next();
    if (near) { if (r < 0.7) dec('pack:vv-prop', x, z, R.range(0, 6.28), { k: 'reeds', v: R.int(0, 3) }); else put('rock-cluster', x, z, R.range(0, 6.28), {}); }
    else if (r < 0.13) tr(x, z, R.pick(['willow', 'willow', 'oak', 'birch']), R.range(6, 9));
    else if (r < 0.5) put('bush', x, z, R.range(0, 6.28), {});
    else if (r < 0.8) dec('pack:vv-prop', x, z, R.range(0, 6.28), { k: 'fern', v: R.int(0, 3) });
    else put(R.pick(['rock', 'rock-cluster', 'flowers', 'log']), x, z, R.range(0, 6.28), {});
    used.push(obbOf(x, z, 0, { x0: -0.5, x1: 0.5, z0: -0.5, z1: 0.5 }, 0));
    k++;
  }
  const nTrees = Math.round(size * size / 230);
  for (let k = 0, t = 0; k < nTrees && t < nTrees * 20; t++) {
    const x = R.range(-half + 2, half - 2), z = R.range(-half + 2, half - 2);
    if (!free(x, z, 1.8, 3.4) || streamDist(x, z) < 3) continue;
    const near = Math.hypot(x, z) < half * 0.3;
    if (near && R.chance(0.7)) continue;                       // poucas árvores perto da praça (o resto é construção)
    tr(x, z, R.pick(['oak', 'oak', 'birch', 'willow', 'pine']), R.range(5, 9));
    used.push(obbOf(x, z, 0, { x0: -1, x1: 1, z0: -1, z1: 1 }, 0));
    k++;
  }
  // samambaias e arbustos em torno de muros/cercas e na periferia (estilo irlandês)
  for (let k = 0, t = 0; k < Math.round(size * 0.9) && t < size * 12; t++) {
    const x = R.range(-half + 2, half - 2), z = R.range(-half + 2, half - 2);
    if (!free(x, z, 0.8, 1.6) || streamDist(x, z) < 1) continue;
    const id = R.pick(['fern', 'fern', 'fern', 'bush', 'flowers', 'rock', 'mushroom']); if (id === 'fern') dec('pack:vv-prop', x, z, R.range(0, 6.28), { k: 'fern', v: R.int(0, 3) }); else put(id, x, z, R.range(0, 6.28), {});
    k++;
  }
  // ---- aldeões nas estradas, famílias nas casas, vendedores
  F.phaseMax = null;
  for (let k = 0; k < [2, 4, 6][si] && !F.full; k++) {
    const rd = R.pick(roads.slice(0, 2)), q = rd.pts[R.int(2, rd.pts.length - 3)], x = q[0] + R.range(-1, 1), z = q[1] + R.range(-1, 1);
    if (blocked(x, z, 0.5)) continue;
    F.talk([F.add(x - 0.5, gY(x - 0.5, z), z, { role: 'villager' }), F.add(x + 0.5, gY(x + 0.5, z), z, { role: 'villager' }), R.chance(0.3) ? F.add(x, gY(x, z + 0.9), z + 0.9, { role: 'villager' }) : null]);
  }
  for (const b of R.shuffle(built)) {
    if (b.kind === 'house') {
      const res = b.res;
      if (res.vendor) { const v = res.vendor; F.add(v.pos[0], v.pos[1] - 0.02, v.pos[2], { role: v.role, name: `${F.first(v.role !== 'herbalist')} (${v.name.toLowerCase()})`, show: true, facing: v.facing, force: true, groupId: res.groupId, extra: { shop: v.shop } }); }
      if (b.type !== 'C') populate({ kind: b.type === 'A' ? 'house-small' : 'house-large' }, { entities: res.entities, groupId: res.groupId, building: res.building }, F, b.baseY);
    } else if (b.kind === 'est') populate(b.it, b.res, F, b.baseY);
    else if (b.kind === 'church') populate(b.it, b.res, F, b.baseY);
  }
  // ---- objetos pequenos fundidos por célula (uma entidade por ~28 m: poucas malhas, com sombra e sem colisão de bagatela)
  fuseDecor(ents, decor, gY);
  // ---- praças extras (contador "Praças"): gramado com árvores e bancos
  for (let k = 0; k < counts.park; k++) {
    const s = site(11, 9, 120, half * 0.25, 1.5);
    if (!s) break;
    const n0 = ents.length;
    buildPark({ x0: s.x - 11, x1: s.x + 11, z0: s.z - 9, z1: s.z + 9 }, ents, ops, R, F, { medieval: true, lights: o.lights, season: o.season, lake: false });
    for (let i = n0; i < ents.length; i++) { const e = ents[i]; if (e.position && e.kind !== 'light') e.position[1] = r3(e.position[1] + gY(e.position[0], e.position[2])); else if (e.position) e.position[1] = r3(e.position[1] + gY(e.position[0], e.position[2])); }
  }
  // V9 (4.3): vila sem nenhum campo (o sorteio de lugar não achou): no fim, com o sorteio próprio, um campo menor num vazio
  if (!ents.some(e => e.primitive === 'pack:crop-field')) {
    const obstacles = [...obstaclesOf(ents), ...pathBoxes(ops)];
    for (const [w, d] of [[10, 8], [8, 6], [6, 5]]) {
      const s = findFieldSpot(FC, { half, w, d, obstacles, height: gY, accept: b => W.fits(b, { roadGap: 1.2, streamGap: 3 }) });
      if (!s) continue;
      const crop = cropProps(pickCrops(FC, 'europa', 1)[0]);
      ents.push(createEntity('prop', { name: crop.name, primitive: 'pack:crop-field', params: { w, d, ...crop.params }, position: [s.x, r3(gY(s.x, s.z)), s.z], rotation: [0, s.a, 0], collider: 'none', surface: 'dirt', noCompanions: true }));
      put('scarecrow', s.x + Math.cos(s.a) * 2, s.z - Math.sin(s.a) * 2, s.a, {});
      ops.push(...cutUnder(s.x, s.z, s.a, w, d));
      break;
    }
  }
  trimFields(ents, ops, { roads, height: gY }); // V9 (4.3): nenhum campo sobre estrada, caminho, água ou casa
  if (reliefT) snapTokens(ents, reliefT, gY); // V9 (3.1): gente apoiada no terreno desenhado
  const B = size + 20;
  return {
    entities: ents,
    scene: {
      name: 'Vila',
      // Golden Hour: sol a 24° (elevação máxima 24° ao meio-dia), 3200 K, céu frio #6e8bb5
      environment: { vista: 'hills', sky: true, skyPreset: 'day', timeOfDay: 12, sunElevationMax: 24, sunKelvin: 3200, skyColor: '#6e8bb5', ambient: 1, sunIntensity: 2.6, fog: { enabled: true, color: '#bfc7d0', density: 0.0035, height: 3, falloff: 0.5, noise: 0.3 } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.5, layers: [] },
      background: { color: '#4a6b34' },
      grid: { size: 1.5, unit: 'm', type: 'square', baseOpacity: 0 },
      bounds: { minX: -B / 2, minZ: -B / 2, size: B },
    },
    city: { layout, counts, placed: built.length, wanted: placed.length + W.fail, npcs: F.n, size, village: 'medieval', // V8: 'kind' segue as contagens do diálogo (casa A = house-small, casa B = house-large; o ferreiro C é extra: 'smithy'); 'type' guarda casa-A/B/C
      buildings: built.map(b => ({ kind: b.kind === 'house' ? ({ A: 'house-small', B: 'house-large', C: 'smithy' })[b.type] : b.kind === 'est' ? b.it.kind : b.kind, type: b.kind === 'house' ? `casa-${b.type}` : null, title: b.res?.title || null, groupId: b.res?.groupId || null, x: r3(b.cx), z: r3(b.cz), road: b.cand?.kind || null, door: b.res?.doorWorld ? b.res.doorWorld.map(r3) : null, doorOut: b.res?.doorOut ? b.res.doorOut.map(r3) : null })),
      // V8: estradas (polilinhas) para testes e ferramentas (não vai para a cena)
      roads: roads.map(rd => ({ kind: rd.kind, half: rd.half, pts: rd.pts.map(p => [r3(p[0]), r3(p[1])]) })), stream: net.stream, bridge: bridgeAt ? { x: r3(bridgeAt.x), z: r3(bridgeAt.z) } : null, hill: { x: hill.x, z: hill.z, y: hillY } },
  };
}

function nearestRoad(samples, x, z) { let best = null, bd = 1e9; for (const { s } of samples) for (const q of s) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; best = q; } } return best; }

/** Junta os objetinhos (pack:vv-*) em células de ~28 m: uma entidade fundida (pack:tower-decor) por célula. */
function fuseDecor(ents, decor, gY) {
  const cells = new Map();
  for (const d of decor) { const key = `${Math.floor(d.x / 28)}|${Math.floor(d.z / 28)}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(d); }
  for (const list of cells.values()) {
    const cx = list.reduce((s, e) => s + e.x, 0) / list.length, cz = list.reduce((s, e) => s + e.z, 0) / list.length, cy = Math.min(...list.map(e => e.y));
    const items = list.map(e => ({ id: e.id, p: e.p || {}, x: r3(e.x - cx), y: r3(e.y - cy), z: r3(e.z - cz), r: r3(e.r || 0), s: null }));
    ents.push(createEntity('prop', { name: 'Objetos da vila (lenha, hortas, postes, poças, varais)', primitive: 'pack:tower-decor', params: { items }, position: [r3(cx), r3(cy), r3(cz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true }));
  }
  void gY;
}

// ---------------------------------------------------------------- registro (despachante: __legacyVillage = true volta ao gerador antigo, sem recarregar)
const prev = MAP_TYPES.find(t => t.id === 'village');
registerMapType({ ...(prev || { id: 'village', label: 'Vila', icon: '🏘️', cat: 'mapa', layouts: VILLAGE_LAYOUTS, counts: VILLAGE_COUNTS }), desc: 'Vila medieval imersiva: colina com capela ou torre redonda, riacho sinuoso com ponte de pedra em arco, praça de 25 × 25 m com poço coberto e barracas, casas de camponês, artesão e ferreiro coladas umas nas outras com hortas e cercas, moinho, estábulo e campos de trigo — luz Golden Hour' },
  (o, R) => (globalThis.__legacyVillage ? genVillageV5(o, R) : genMedievalVillage(o, R)));
export { genMedievalVillage };
