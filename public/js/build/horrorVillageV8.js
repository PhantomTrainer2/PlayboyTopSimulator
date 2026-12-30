// V8 (H2, 8.2.2) — VILA ASSOMBRADA (horror folclórico / gótico rural). Substitui o 'horror-village' (o gerador antigo, genVillageV5 com horror:true,
// continua no build/city.js: `globalThis.__legacyHorrorVillage = true` devolve a vila antiga sem recarregar). Mesmas opções do diálogo
// (formato, quantidades, tamanho, semente). Reaproveita o relevo da V7 (build/relief.js) e as casas da vila medieval (build/villageHouses.js)
// com a variação `decay` (madeira podre cinza-esverdeada, rugosidade 0,95, portas 'old' que aceitam olho mágico, janelas tapadas/quebradas).
//   - vilarejo decrépito ao longo de uma estrada LAMACENTA (terra larga e escura, sulcos, poças) que sobe uma COLINA até um casarão sombrio de 3 andares
//     OU uma igreja de madeira abandonada (pelo contador do diálogo ou pela semente); platô e cemitério com GRADES TORTAS e lápides musgosas;
//   - lua cheia GIGANTE #b8c9e6 (preset de céu 'fullmoon') e poças espelhadas; NEBLINA rasteira de 0,8–1,5 m (fog.height); chão molhado (wetGround);
//   - janelas distantes com brilho âmbar ou espectral #3a7d7c (pack:h3-gwin) que APAGAM quando um personagem chega perto (mods/horrorV8.js);
//   - árvores mortas retorcidas, espantalhos, poço lacrado com tábuas, corvos, lanternas balançando e portões que rangem;
//   - 1–3 portas fechadas com um monstro atrás, marcadas só para o mestre (nota oculta + `gmNote` na porta e no monstro), sem disparo automático.
import { registerMapType, MAP_TYPES, makeRng, r3, clamp, terrainEntity, distToPoly, generateHouse } from '../engine/generators.js';
import { makeRelief, reliefTiles, snapTokens, RELIEF_AMP } from './relief.js';
import { createEntity } from '../shared/entities.js';
import { genVillageV5, VILLAGE_LAYOUTS, VILLAGE_COUNTS, planCounts, autoCounts, makeItem, buildItem, cityTree, cityItem, cityLight, cityLib, Folk, populate, haunt, cemetery, catacombs, macabre } from './city.js';
import { horrorAfter } from './horrorCity.js';
import './church.js';
import { monsterSpawn } from '../horror/acts.js';
import { findRooms, decorate, applyDecor } from './horrorDecor.js';
import { SKY_PARAMS, SKY_PRESETS } from '../engine/sky.js';
import './castleAssets.js';
import './villageProps.js';
import './horrorProps3.js';
import './tavernAssets.js'; // V8: pack:inn-decor (lanterna de parede do portão)
import { buildVillageHouse, HOUSE_SCALES } from './villageHouses.js';
import { cropProps, cutUnder, findFieldSpot, obstaclesOf, lineBoxes, pathBoxes } from './farmCrops.js'; // V9 (4.3)

const PI = Math.PI, SIZE_I = { small: 0, medium: 1, large: 2 };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- céu: lua cheia gigante (preset novo, registrado nas duas listas do motor)
SKY_PARAMS.fullmoon ||= { coverage: 0.1, dark: 0.1, sun: 1, hemi: 1.05, shadow: 1, gray: 0, dim: 1, haze: 0, moonColor: [0.72, 0.79, 0.9], moonScale: 5.5, moonLight: 1.35, tint: [0.78, 0.86, 1.0], tintStrength: 0.12 };
if (!SKY_PRESETS.some(p => p.id === 'fullmoon')) SKY_PRESETS.push({ id: 'fullmoon', label: '🌕 Lua cheia gigante (#b8c9e6)', time: 23.5 });

const AUTO = (() => { const t = ['small', 'medium', 'large'].map(s => autoCounts('village', s)), o = {}; for (const k of Object.keys(t[0])) o[k] = t.map(x => x[k]); return o; })();

// ---------------------------------------------------------------- geometria 2D (caixas orientadas) — as mesmas contas do build/medievalVillage.js
const rad = deg => deg * PI / 180;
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
const nearestOn = (samples, x, z) => { let best = null, bd = 1e9; for (const { s } of samples) for (const q of s) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; best = q; } } return best; };

// ---------------------------------------------------------------- objetinhos fundidos por célula de 28 m (poças, lápides, mato, corvos): sem tick, sem colisão
function fuseDecor(ents, decor, name = 'Detalhes da vila assombrada (poças, lápides, mato, corvos)') {
  const cells = new Map();
  for (const d of decor) { const key = `${Math.floor(d.x / 28)}|${Math.floor(d.z / 28)}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(d); }
  for (const list of cells.values()) {
    const cx = list.reduce((s, e) => s + e.x, 0) / list.length, cz = list.reduce((s, e) => s + e.z, 0) / list.length, cy = Math.min(...list.map(e => e.y));
    const items = list.map(e => ({ id: e.id, p: e.p || {}, x: r3(e.x - cx), y: r3(e.y - cy), z: r3(e.z - cz), r: r3(e.r || 0), s: null }));
    ents.push(createEntity('prop', { name, primitive: 'pack:tower-decor', params: { items }, position: [r3(cx), r3(cy), r3(cz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true }));
  }
}

// ---------------------------------------------------------------- gerador
const LORE = [
  ['Diário do coveiro', 'Dia 9. A névoa não sobe do rio: sai do chão, do cemitério. As luzes das janelas se apagam quando alguém chega perto — como se tivessem vergonha. Não olhe para a colina depois da meia-noite.'],
  ['Bilhete pregado na porta', 'NÃO ABRA. O que bate à noite tem a minha voz. Tranquei por fora. Quem ler isto, vá embora antes que a lua suba.'],
  ['Carta de um padre', 'Selei o poço com tábuas e sal, mas ouço a corda descendo sozinha. A igreja já não é minha. Os corvos sabem o que há lá embaixo.'],
  ['Página arrancada', 'A casa da colina nunca esteve vazia. Os donos só mudaram de lado do espelho. Se os portões rangem sem vento, é porque alguém passou por eles.'],
];

function genHauntedVillage(o, R0) {
  o = { ...o, horror: true, style: 'medieval' };
  const si = SIZE_I[o.size] ?? 1;
  o.bsize = si === 2 ? 'medium' : 'small';
  const seed = String(o.seed ?? 'vila-assombrada');
  const lr = makeRng(`formato-${seed}-vilaH`); for (let k = 0; k < 3; k++) lr.next();
  const layout = VILLAGE_LAYOUTS.some(l => l[0] === o.layout) ? o.layout : lr.pick(VILLAGE_LAYOUTS)[0];
  const counts = planCounts(o, AUTO);
  const nA = counts['house-small'], nB = counts['house-large'], nSmith = nA + nB > 0 ? (si === 2 ? 2 : 1) : 0;
  const amp = RELIEF_AMP[o.relief] ?? RELIEF_AMP.hills;
  // colina: mansão ou igreja (contadores do diálogo; sem preferência, a semente decide)
  const pickHill = makeRng(`${seed}-hv-colina`);
  const hillKind = (counts.mansion > 0 && !(counts.church > 0)) ? 'mansion' : (counts.church > 0 && !(counts.mansion > 0)) ? 'church' : pickHill.chance(0.5) ? 'mansion' : 'church';
  const base = [120, 152, 192][si];
  let W = null;
  for (let attempt = 0; attempt < 6 && !W; attempt++) {
    const r = layoutWorld(o, { si, size: base + attempt * 14, layout, amp, nA, nB, nSmith, hillKind, seed, attempt });
    if (r.ok || attempt === 5) W = r;
  }
  return furnishWorld(o, W, { si, layout, counts, amp, seed, hillKind });
}

// ---------------------------------------------------------------- fase 1: terreno, estradas, colina e lotes
function layoutWorld(o, P) {
  const { si, size, layout, amp, seed, attempt } = P, half = size / 2;
  const R = makeRng(`${seed}-hv-${attempt}`);
  const E = half - 4;
  // colina ao norte (z negativo): platô de Rt, encosta até Rh; mais alta que o relevo comum (a estrada SOBE até ela)
  const Rt = [14, 18, 22][si], Rh = [28, 36, 44][si], hillH = amp > 0 ? [6, 7, 8.5][si] : 4.5;
  const hill = { x: r3(R.range(-0.18, 0.18) * half), z: r3(-(half - Rt - 6)), Rt, Rh, y: hillH };
  const bump = (x, z) => hillH * (1 - sstep(Rt, Rh, Math.hypot(x - hill.x, z - hill.z)));
  const rel = makeRelief({ seed: `${seed}-relevo-h`, amp: amp > 0 ? amp : 0.01, macro: bump });
  // estrada principal: do sul, serpenteando pela vila, até a porta do casarão/igreja no topo da colina
  const wob = (a, k) => a * Math.sin(k * 1.3 + (R.next() * 6.28));
  const ctrl = [[r3(wob(3, 1)), E]];
  for (const t of [0.62, 0.3, 0.0, -0.3]) ctrl.push([r3(wob(5, t * 7) + hill.x * Math.max(0, -t) * 0.9), r3(E * t)]);
  let hillIt = null;
  if (P.hillKind === 'church') hillIt = makeItem('church', { ...o, style: 'medieval', bsize: 'small' }, makeRng(`${seed}-hv-church`), 0);
  const bw = P.hillKind === 'mansion' ? 16.5 : hillIt.W + (hillIt.extW || 0), bd = P.hillKind === 'mansion' ? 12 : hillIt.D;
  const bz = hill.z, doorZ = bz + bd / 2 + 1 + 3.5;     // diante da fachada (+z) do prédio
  ctrl.push([r3(hill.x + wob(1.5, 3)), r3(hill.z + Rh * 0.62)], [hill.x, r3(doorZ)]);
  const roads = [{ pts: smooth(ctrl, 5), half: 2.25, kind: 'main' }];
  // vielas: saem da estrada principal, curtas
  const nAlley = [3, 5, 8][si], main = resample(roads[0].pts, 2), made = [];
  for (let tries = 0; made.length < nAlley && tries < 80; tries++) {
    const i = R.int(5, main.length - 6), a = main[i], b = main[i + 1], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / tl, tz = (b[1] - a[1]) / tl;
    if (Math.hypot(a[0] - hill.x, a[1] - hill.z) < Rh + 4 || made.some(m => Math.hypot(m[0] - a[0], m[1] - a[1]) < 14) || Math.abs(a[1]) > E - 6) continue;
    const side = R.chance(0.5) ? 1 : -1, len = R.range(14, 24), nx = -tz * side, nz = tx * side, pts = [[a[0], a[1]]];
    for (let d = 3; d <= len; d += 3) { const x = a[0] + nx * d, z = a[1] + nz * d; if (Math.abs(x) > half - 7 || Math.abs(z) > half - 7 || Math.hypot(x - hill.x, z - hill.z) < Rh) break; pts.push([r3(x), r3(z)]); }
    if (pts.length < 3) continue;
    made.push(a); roads.push({ pts: smooth(pts, 3), half: 1.25, kind: 'alley' });
  }
  if (layout === 'ring') roads.push({ pts: Array.from({ length: 25 }, (_, k) => [r3(Math.cos(k / 24 * PI * 2) * 17), r3(Math.sin(k / 24 * PI * 2) * 17 + 4)]), half: 1.6, kind: 'ring' });
  for (const rd of roads) rel.addPath(rd.pts, rd.half + 0.3, 1.2);
  // plataformas: prédio da colina e cemitério ao lado (mesma altura do topo)
  const bext = { x0: -bw / 2, x1: bw / 2, z0: -bd / 2, z1: bd / 2 + 1 };
  const bbox = { x0: bext.x0 - 1.4, x1: bext.x1 + 1.4, z0: bext.z0 - 1.4, z1: bext.z1 + 1.4 };
  const topY = r3(rel.probe({ x0: hill.x - 8, x1: hill.x + 8, z0: bz - 6, z1: bz + 6 }).mean);
  rel.addPad({ x0: bbox.x0 + hill.x, x1: bbox.x1 + hill.x, z0: bbox.z0 + bz, z1: bbox.z1 + bz }, topY, 3, true, 0, { x0: bext.x0 + hill.x, x1: bext.x1 + hill.x, z0: bext.z0 + bz, z1: bext.z1 + bz });
  const cemSide = R.chance(0.5) ? 1 : -1, cw = [22, 25, 28][si], cd = [15, 17, 19][si];
  const cem = { x0: hill.x + (cemSide > 0 ? bw / 2 + 3 : -bw / 2 - 3 - cw), x1: hill.x + (cemSide > 0 ? bw / 2 + 3 + cw : -bw / 2 - 3), z0: bz - cd / 2 + 1, z1: bz + cd / 2 + 1 };
  rel.addPad(cem, topY, 4);
  const gY = (x, z) => rel.at(x, z);
  const roadSamples = roads.map(rd => ({ rd, s: resample(rd.pts, 1.6) }));
  const cands = [];
  for (const { rd, s } of roadSamples) {
    for (let i = 1; i < s.length - 1; i++) {
      const a = s[i - 1], b = s[i + 1], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / tl, tz = (b[1] - a[1]) / tl;
      if (Math.abs(s[i][0]) > half - 8 || Math.abs(s[i][1]) > half - 8) continue;
      for (const side of [1, -1]) cands.push({ x: s[i][0], z: s[i][1], nx: -tz * side, nz: tx * side, half: rd.half, dp: Math.hypot(s[i][0], s[i][1]) + R.range(0, 4), kind: rd.kind });
    }
  }
  cands.sort((a, b) => a.dp - b.dp);
  const used = [];
  const hillObb = obbOf(hill.x, bz, 0, bext, 1.2), cemObb = obbOf((cem.x0 + cem.x1) / 2, (cem.z0 + cem.z1) / 2, 0, { x0: -cw / 2, x1: cw / 2, z0: -cd / 2, z1: cd / 2 }, 1.2);
  used.push(hillObb, cemObb);
  const flatOk = (b, lim) => { let lo = 1e9, hi = -1e9; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const u = (i / 4 * 2 - 1) * b.hx, v = (j / 4 * 2 - 1) * b.hz, y = gY(b.x + u * b.ux + v * b.vx, b.z + u * b.uz + v * b.vz); if (y < lo) lo = y; if (y > hi) hi = y; } return hi - lo <= lim; };
  const fits = (b, o2 = {}) => {
    const rr = obbRadius(b);
    if (Math.abs(b.x) + rr > half - 5 || Math.abs(b.z) + rr > half - 5) return false;
    if (Math.hypot(b.x - hill.x, b.z - hill.z) < Rh + rr * 0.4) return false;
    for (const { rd, s } of roadSamples) for (let i = 0; i < s.length; i++) { const q = s[i]; if (Math.abs(q[0] - b.x) > rr + rd.half + 1 || Math.abs(q[1] - b.z) > rr + rd.half + 1) continue; if (distToObb(q[0], q[1], b) < rd.half + (o2.roadGap ?? 0.3)) return false; }
    for (const u of used) if (Math.abs(u.x - b.x) < rr + obbRadius(u) && Math.abs(u.z - b.z) < rr + obbRadius(u) && obbHit(b, u)) return false;
    return true;
  };
  const place = spec => {
    for (const c of cands) {
      if (spec.maxDp && c.dp > spec.maxDp) break;
      const dist = c.half + 0.8 + spec.ext.z1 + (spec.pad ?? 0.9), cx = c.x + c.nx * dist, cz = c.z + c.nz * dist, th = Math.atan2(-c.nx, -c.nz), b = obbOf(cx, cz, th, spec.ext, spec.pad ?? 0.9);
      if (!fits(b) || !flatOk(obbOf(cx, cz, th, spec.ext, 0), spec.flat ?? 1.5)) continue;
      return { cx, cz, th, cand: c, obb: b };
    }
    return null;
  };
  const placed = [];
  const claim = (pl, spec, extra) => {
    used.push(pl.obb);
    let yh = 0;
    const c = Math.cos(pl.th), s = Math.sin(pl.th), ox = pl.cx * c - pl.cz * s, oz = pl.cx * s + pl.cz * c;
    const inner = { x0: spec.ext.x0 + ox, x1: spec.ext.x1 + ox, z0: spec.ext.z0 + oz, z1: spec.ext.z1 + oz }, box = { x0: inner.x0 - 1.2, x1: inner.x1 + 1.2, z0: inner.z0 - 1.2, z1: inner.z1 + 1.2 };
    yh = r3(rel.probe(box, pl.th).mean);
    rel.addPad(box, yh, 2, true, pl.th, inner);
    const rec = { ...pl, spec, yh, ...extra }; placed.push(rec); return rec;
  };
  const mkSpec = (type, scaleIdx) => { const [w0, d0] = ({ A: [6, 8], B: [10, 8], C: [9, 7] })[type], sc = HOUSE_SCALES[scaleIdx], hw = w0 * sc / 2, hd = d0 * sc / 2; return { ext: type === 'A' ? { x0: -hw - 0.6, x1: hw + 0.6, z0: -hd - 0.6, z1: hd + 0.9 } : type === 'B' ? { x0: -hw - 0.5, x1: hw + 0.5, z0: -hd - 0.5, z1: hd + 1.5 } : { x0: -hw - 0.5, x1: hw + 0.5, z0: -hd - 0.5, z1: hd + 3.1 }, pad: 0.6, flat: 1.6, sb: 0.2 }; };
  const hRng = makeRng(`${seed}-hv-h${attempt}`);
  let fail = 0;
  // V8 (H2): a vila assombrada mantém a igreja da vila antiga (no povoado) além do prédio da colina (altar, bancos, cripta)
  let churchIt = null;
  if (P.hillKind === 'mansion') {
    churchIt = makeItem('church', { ...o, style: 'medieval', bsize: 'small' }, makeRng(`${seed}-hv-vchurch`), 0);
    const cW = churchIt.W + (churchIt.extW || 0), cD = churchIt.D, cspec = { ext: { x0: -cW / 2 - 1.5, x1: cW / 2 + 1.5, z0: -cD / 2 - 1.5, z1: cD / 2 + 2.5 }, pad: 0.8, flat: 2.6, sb: 0.2 };
    const cpl = place({ ...cspec, maxDp: half * 0.9 });
    if (cpl) claim(cpl, cspec, { kind: 'church', it: churchIt }); else fail++;
  }
  const types = [];
  for (let k = 0; k < P.nSmith; k++) types.push('C');
  for (let k = 0; k < P.nB; k++) types.push('B');
  for (let k = 0; k < P.nA; k++) types.push('A');
  for (const [idx, type] of types.entries()) {
    const sI = hRng.pick([0, 1, 2, 2, 3, 4]), mirror = hRng.chance(0.5), spec = mkSpec(type, sI);
    let pl = place(type === 'C' ? { ...spec, maxDp: half * 0.8 } : spec);
    if (!pl && type !== 'C') pl = place(mkSpec(type, 0));
    if (!pl) { fail++; continue; }
    claim(pl, spec, { kind: 'house', type, scaleIdx: sI, mirror, idx });
  }
  // V8 (H2): áreas das cenas macabras da vila antiga (catacumbas, círculo ritual, árvore dos enforcados, vala comum, forca): platô plano ao nível 0
  const findArea = (w, d) => {
    for (let t = 0; t < 600; t++) {
      const x = R.range(-half + w / 2 + 6, half - w / 2 - 6), z = R.range(-half + d / 2 + 6, half - d / 2 - 6), b = obbOf(x, z, 0, { x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2 }, 1.2);
      if (!fits(b, { roadGap: 2 })) continue;
      used.push(b); return { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
    }
    return null;
  };
  const areas = { catacomb: findArea(32, 32), macabre: [] };
  for (const kind of ['ritual', 'hanging', 'massgrave', 'gallows']) { const r = findArea(12, 12); if (r) areas.macabre.push({ kind, rect: r }); }
  for (const r of [areas.catacomb, ...areas.macabre.map(a => a.rect)]) if (r) rel.addPad(r, 0, 3, true);
  const areaFail = (areas.catacomb ? 0 : 1) + (4 - areas.macabre.length);
  return { ok: fail === 0 && areaFail === 0, fail, areas, size, half, roads, roadSamples, rel, gY, hill, hillH, topY, bz, bext, bw, bd, cem, cemSide, placed, used, hillIt, fits, flatOk, hillKind: P.hillKind };
}

// ---------------------------------------------------------------- fase 2: entidades
function furnishWorld(o, W, G) {
  const { si, layout, counts, amp, seed, hillKind } = G;
  const { size, half, roads, rel, gY, hill, topY, bz, bext, bw, bd, cem, cemSide, placed, used, hillIt } = W;
  const R = makeRng(`${seed}-hv-furnish`), RM = makeRng(`${seed}-hv-monstros`), RT = makeRng(`${seed}-hv-detalhes`);
  const ents = [], decor = [], ops = [{ op: 'fill', layer: 'grass' }];
  const terr = terrainEntity(size + 20, ops, { density: 6, height: 0.45, color: '#5b6b3a' });
  ents.push(terr);
  const dec = (id, x, z, rot, params, y = 0) => decor.push({ id, p: params, x, y: gY(x, z) + y, z, r: rot });
  const put = (id, x, z, rot, op = {}) => cityItem(ents, id, x, gY(x, z) + (op.y || 0), z, rot, op);
  const roadDist = (x, z) => { let d = 1e9; for (const rd of roads) d = Math.min(d, distToPoly(x, z, rd.pts) - rd.half); return d; };
  const blocked = (x, z, m = 1) => { for (const u of used) { if (Math.abs(u.x - x) > obbRadius(u) + m + 1) continue; if (distToObb(x, z, u) < m) return true; } return false; };
  const free = (x, z, m = 1, rm = 1.2) => !blocked(x, z, m) && roadDist(x, z) > rm && Math.abs(x) < half - 3 && Math.abs(z) < half - 3;
  const lights = { n: 0, max: 6 };
  const F = new Folk(o, R, ents), lb = [];   // lb: construções para o gancho de terror da vila antiga (haunt / populate / horrorAfter)
  const liftOne = (e, dy) => { if (e.position && !e.a) e.position[1] = r3(e.position[1] + dy); if (typeof e.bottom === 'number') e.bottom = r3(e.bottom + dy); if (e.footprint) e.footprint = { ...e.footprint, bottom: r3((e.footprint.bottom || 0) + dy), top: r3((e.footprint.top || 0) + dy) }; if (e.hact?.p) e.hact.p[1] = r3(e.hact.p[1] + dy); };
  const lift = (n0, dy) => { for (let i = n0; i < ents.length; i++) liftOne(ents[i], dy); };
  const aabb = b => { const ex = b.hx * Math.abs(b.ux) + b.hz * Math.abs(b.vx), ez = b.hx * Math.abs(b.uz) + b.hz * Math.abs(b.vz); return { x0: b.x - ex, x1: b.x + ex, z0: b.z - ez, z1: b.z + ez }; };
  const glow = [], monsterDoors = [], buildings = [], mdRefs = [];
  // ---- LAMA: estradas largas de terra pintadas por cima da grama, sulcos de carroça e poças espelhadas
  for (const rd of roads) ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: rd.pts.map(p => [r3(p[0]), r3(p[1])]), radius: rd.half + (rd.kind === 'main' ? 1.1 : 0.5), strength: 1 });
  for (const rd of roads.slice(0, 1)) {
    const s = resample(rd.pts, 2.5);
    for (let i = 0; i + 1 < s.length; i += 11) {
      const seg = s.slice(i, i + 12); if (seg.length < 3) continue;
      const o0 = seg[0], pts = seg.map(p => [r3(p[0] - o0[0]), r3(gY(p[0], p[1]) - gY(o0[0], o0[1])), r3(p[1] - o0[1])]);
      ents.push(createEntity('prop', { name: 'Sulcos de carroça na lama', primitive: 'pack:vv-ruts', params: { pts, gauge: 0.62 }, position: [r3(o0[0]), r3(gY(o0[0], o0[1])), r3(o0[1])], rotation: [0, 0, 0], collider: 'none', noCompanions: true, locked: true }));
    }
  }
  { const s = resample(roads[0].pts, 4), nP = [14, 22, 32][si];
    for (let i = 1; i < s.length - 1 && decor.filter(d => d.id === 'pack:vv-puddle').length < nP; i++) {
      if (!R.chance(0.55)) continue;
      const a = s[i - 1], b = s[i + 1], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, off = R.range(-1.6, 1.6), x = s[i][0] - (b[1] - a[1]) / tl * off, z = s[i][1] + (b[0] - a[0]) / tl * off;
      if (Math.abs(gY(x + 1, z) - gY(x - 1, z)) > 0.5 || Math.abs(gY(x, z + 1) - gY(x, z - 1)) > 0.5) continue;
      dec('pack:vv-puddle', x, z, R.range(0, 6.28), { r: R.range(1.1, 2.3), v: R.int(0, 9) }, 0.0);
    }
    for (const rd of roads.slice(1)) { const q = rd.pts[Math.floor(rd.pts.length / 2)]; dec('pack:vv-puddle', q[0], q[1], R.range(0, 6.28), { r: R.range(0.8, 1.5), v: R.int(0, 9) }); }
  }
  // ---- construções: casas apodrecidas
  const built = [];
  for (const rec of placed) {
    const deg = r3(rec.th * 180 / PI);
    if (rec.kind === 'church') {
      const res = buildItem(rec.it, { ...o, style: 'medieval' }, [r3(rec.cx), r3(rec.cz)], deg, rec.yh);
      if (res) {
        for (const e of res.entities) if (e.kind === 'wall') { e.material = 'wood'; e.color = '#58604f'; }
        ents.push(...res.entities); lb.push({ it: rec.it, res, rect: aabb(rec.obb), baseY: rec.yh, cx: rec.cx, cz: rec.cz });
        buildings.push({ kind: 'church', type: 'igreja-vila', title: res.title || 'Igreja da vila', groupId: res.groupId, x: r3(rec.cx), z: r3(rec.cz), door: null, doorOut: null });
      }
      continue;
    }
    const res = buildVillageHouse({ type: rec.type, seed: `${seed}-casa-${rec.idx}`, origin: [r3(rec.cx), r3(rec.cz)], rotation: deg, baseY: rec.yh, scale: rec.scaleIdx, mirror: rec.mirror, furnish: o.furnish !== false, lights: false, fire: false, smoke: false, decay: true });
    for (const e of res.entities) { if (e.interact?.type === 'shop') { delete e.interact; e.name = 'Balcão (abandonado)'; } }
    ents.push(...res.entities); built.push({ ...rec, res }); lb.push({ it: { kind: rec.type === 'A' ? 'house-small' : 'house-large' }, res, rect: aabb(rec.obb), baseY: rec.yh, cx: rec.cx, cz: rec.cz });
    const [ox, oz] = res.doorOut, best = nearestOn(W.roadSamples, ox, oz);
    if (best) ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(res.doorWorld[0]), r3(res.doorWorld[1])], [r3(ox), r3(oz)], [r3(best[0]), r3(best[1])]], radius: 0.9, strength: 1 });
    buildings.push({ kind: ({ A: 'house-small', B: 'house-large', C: 'smithy' })[rec.type], type: `casa-${rec.type}`, title: res.title, groupId: res.groupId, x: r3(rec.cx), z: r3(rec.cz), door: res.doorWorld.map(r3), doorOut: res.doorOut.map(r3) });
  }
  // ---- o prédio da colina: casarão sombrio ou igreja de madeira abandonada
  const hy = topY, hx = hill.x;
  let hillRes = null;
  if (hillKind === 'mansion') {
    const res = generateHouse({ style: 'medieval', material: 'wood', width: 16.5, depth: 12, floors: 3, roof: 'gable', origin: [r3(hx), r3(bz)], rotation: 0, baseY: hy, seed: `${seed}-solar`, furnish: o.furnish !== false, interiorWalls: true, power: false, powerOff: true, detail: o.furnish === false ? 'none' : 'full', doorType: 'old' });
    for (const e of res.entities) if (e.kind === 'wall' && e.material === 'wood') e.color = '#4f5547';
    ents.push(...res.entities); hillRes = { entities: res.entities, groupId: res.groupId, title: 'Casarão da colina' };
    buildings.push({ kind: 'mansion', type: 'solar', title: hillRes.title, groupId: res.groupId, x: hx, z: bz, door: null, doorOut: null });
  } else {
    const res = buildItem(hillIt, { ...o, style: 'medieval' }, [r3(hx), r3(bz)], 0, hy);
    if (res) {
      for (const e of res.entities) if (e.kind === 'wall') { e.material = 'wood'; e.color = '#58604f'; }
      for (const e of res.entities) if (e.kind === 'door' && /entrada|porta/i.test(e.name || '') && !e.doorType) e.doorType = 'old';
      ents.push(...res.entities); hillRes = { entities: res.entities, groupId: res.groupId, title: 'Igreja de madeira abandonada' };
      buildings.push({ kind: 'church', type: 'igreja-madeira', title: hillRes.title, groupId: res.groupId, x: hx, z: bz, door: null, doorOut: null });
    }
  }
  if (hillRes) {   // sujeira, destruição, monstro de vez em quando e escuridão nos cômodos do térreo e andares
    const rooms = findRooms(ents).filter(r => r.groupId === hillRes.groupId);
    applyDecor(ents, decorate(ents, rooms.filter(r => r.L === 0), { dirt: true, destruction: true, blood: false, monsters: true, monsterChance: 0.25, darker: true, intensity: 0.65, seed: `${seed}-hv-solar` }));
    applyDecor(ents, decorate(ents, rooms.filter(r => r.L > 0), { dirt: true, destruction: false, darker: true, intensity: 0.6, seed: `${seed}-hv-solar-up` }));
    for (const r of RT.shuffle(rooms.filter(q => q.area >= 9)).slice(0, 2)) { const [title, text] = LORE[RT.int(0, LORE.length - 1)], x = RT.range(r.x0 + 0.8, r.x1 - 0.8), z = RT.range(r.z0 + 0.8, r.z1 - 0.8); cityItem(ents, 'note-paper', x, r.y, z, RT.range(0, 6.28), { collider: 'none' }).level = r.L; ents.push(createEntity('note', { name: 'Bilhete', title, text, icon: '📃', position: [r3(x), r3(r.y), r3(z)], hidden: false, level: r.L })); }
  }
  // V7/V8: casas destruídas, sujas, com sangue e monstros (a mesma decoração de terror da vila antiga)
  haunt(ents, lb, o, R);
  // ---- grade ao redor do jardim da frente do prédio (grades de ferro tortas, com o portão que range na estrada)
  const frontZ = bz + bext.z1 + 1.2, gx0 = hx - bw / 2 - 3, gx1 = hx + bw / 2 + 3;
  const railing = (pts, hh = 1.6, name = 'Grade de ferro torta') => {
    const p0 = pts[0], ys = pts.map(p => r3(gY(p[0], p[1]) - gY(p0[0], p0[1])));
    ents.push(createEntity('prop', { name, primitive: 'pack:h3-railing', position: [r3(p0[0]), r3(gY(p0[0], p0[1])), r3(p0[1])], rotation: [0, 0, 0], params: { pts: pts.map(p => [r3(p[0] - p0[0]), r3(p[1] - p0[1])]), ys, hh, v: R.int(0, 3) }, collider: 'none', surface: 'metal', noCompanions: true }));
  };
  const gate = (x, z, rot, w, name = 'Portão que range') => ents.push(createEntity('prop', { name, primitive: 'pack:h3-gate', position: [r3(x), r3(gY(x, z)), r3(z)], rotation: [0, r3(rot), 0], params: { w, h: 1.8, v: R.int(0, 2) }, collider: 'none', surface: 'metal', noCompanions: true }));
  const gates = [];
  { const gw = 3.0, gcx = hx;
    railing([[gx0, frontZ], [gcx - gw / 2 - 0.2, frontZ]]); railing([[gcx + gw / 2 + 0.2, frontZ], [gx1, frontZ]]);
    railing([[gx0, frontZ], [gx0, bz - bd / 2 - 1]]); railing([[gx1, frontZ], [gx1, bz - bd / 2 - 1]]); railing([[gx0, bz - bd / 2 - 1], [gx1, bz - bd / 2 - 1]]);
    gate(gcx, frontZ, 0, gw, hillKind === 'mansion' ? 'Portão do casarão (range)' : 'Portão da igreja (range)'); gates.push([gcx, frontZ]); }
  // ---- cemitério: grades tortas em volta, portão voltado para o prédio, lápides musgosas tortas, covas, árvores mortas, coveiro
  const cx = (cem.x0 + cem.x1) / 2, cz = (cem.z0 + cem.z1) / 2, cwid = cem.x1 - cem.x0, cdep = cem.z1 - cem.z0, gatesideX = cemSide > 0 ? cem.x0 : cem.x1;
  { const farX = cemSide > 0 ? cem.x1 : cem.x0;
    railing([[gatesideX, cem.z0], [farX, cem.z0], [farX, cem.z1], [gatesideX, cem.z1]], 1.5, 'Grade do cemitério (torta)');
    const g1 = cz - 1.7, g2 = cz + 1.7;      // o lado voltado para o prédio (x = gatesideX) tem o portão no meio
    railing([[gatesideX, cem.z1], [gatesideX, g2]], 1.5, 'Grade do cemitério (torta)'); railing([[gatesideX, g1], [gatesideX, cem.z0]], 1.5, 'Grade do cemitério (torta)');
    gate(gatesideX, cz, -PI / 2, 2.8, 'Portão do cemitério (range)');
    gates.push([gatesideX, cz]); }
  // cemitério da vila antiga (mausoléu com sarcófago, fileiras de lápides e cruzes, covas, árvores mortas, velas, coveiro), levado para o platô da colina;
  // a grade de ferro dele sai (as grades tortas acima a substituem) e parte das lápides vira lápide musgosa torta (pack:h3-tomb)
  { const n0 = ents.length;
    cemetery(ents, ops, R, cem, o, F);
    lift(n0, topY);
    for (let i = ents.length - 1; i >= n0; i--) if (ents[i].primitive === 'fence') ents.splice(i, 1);
    const tombs = ents.slice(n0).filter(e => e.kind === 'prop' && /^pack:(tombstone|tombstone-cross)$/.test(e.primitive));
    let keep = ents.slice(n0).filter(e => /pack:(tombstone|cross-wood)/.test(e.primitive || '')).length;
    for (const e of tombs) if (keep > 13 && R.chance(0.3)) { e.primitive = 'pack:h3-tomb'; e.params = { v: R.int(0, 5) }; e.name = 'Lápide musgosa torta'; e.collider = 'none'; keep--; }
    for (const e of ents.slice(n0)) if (e.primitive === 'pack:grave-dirt' && R.chance(0.15)) dec('pack:h3-crow', e.position[0], e.position[2], R.range(0, 6.28), { v: R.int(0, 2) }, 0.2);
  }
  // as cenas macabras da vila antiga (nível 0, em platôs planos): catacumbas, círculo ritual, árvore dos enforcados, vala comum, forca
  const nM0 = ents.length;   // daqui em diante o conteúdo legado nasce com o chão em y = 0
  const special = [{ type: 'cemetery', rect: cem }];
  if (W.areas.catacomb) catacombs(ents, ops, R, W.areas.catacomb, o);
  for (const a of W.areas.macabre) { macabre(ents, ops, R, a.rect, a.kind, o, F); special.push({ type: a.kind, rect: { x0: a.rect.x0 + 2, x1: a.rect.x1 - 2, z0: a.rect.z0 + 2, z1: a.rect.z1 - 2 } }); }
  // ---- portão da vila na entrada sul, poço lacrado, lanternas balançando, espantalhos, árvores mortas, mato e corvos
  { const m = roads[0].pts, p = m[Math.min(2, m.length - 1)], q = m[Math.min(3, m.length - 1)], tl = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, px = -(q[1] - p[1]) / tl, pz = (q[0] - p[0]) / tl;
    gate(p[0], p[1], Math.atan2(-pz, px), 4.8, 'Portão da vila (range)'); gates.push([p[0], p[1]]); }
  { let placedWell = false;
    for (let t = 0; t < 200 && !placedWell; t++) { const s = resample(roads[0].pts, 3), q = s[R.int(Math.floor(s.length * (t < 100 ? 0.35 : 0.1)), Math.floor(s.length * (t < 100 ? 0.7 : 0.8)))], a = R.range(0, 6.28), d = R.range(t < 100 ? 4 : 3.2, t < 100 ? 6.5 : 9), x = q[0] + Math.cos(a) * d, z = q[1] + Math.sin(a) * d; if (!free(x, z, t < 100 ? 1.6 : 1.3, t < 100 ? 2.6 : 2.2)) continue; used.push(obbOf(x, z, 0, { x0: -1.2, x1: 1.2, z0: -1.2, z1: 1.2 }, 0)); ents.push(createEntity('prop', { name: 'Poço lacrado com tábuas', primitive: 'pack:h3-well', params: { v: R.int(0, 2) }, position: [r3(x), r3(gY(x, z)), r3(z)], rotation: [0, r3(R.range(0, 6.28)), 0], collider: 'box', surface: 'stone', noCompanions: true })); placedWell = true; } }
  { const nL = [8, 12, 16][si], s = resample(roads[0].pts, 15);
    let k = 0; for (let i = 2; i < s.length - 1 && k < nL; i++) {
      const a = s[i - 1], b = s[i + 1], tl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, side = i % 2 ? 1 : -1;
      const lx = s[i][0] - (b[1] - a[1]) / tl * side * 3.0, lz = s[i][1] + (b[0] - a[0]) / tl * side * 3.0;
      if (!free(lx, lz, 1, 0.2) || Math.hypot(lx - hx, lz - bz) < 20) continue;
      const lit = lights.n < 3 && Math.hypot(lx, lz) < half * 0.5;
      ents.push(createEntity('prop', { name: 'Lanterna balançando', primitive: 'pack:h3-lantern', params: { v: R.int(0, 2), h: r3(R.range(2.2, 3)), lit: 1 }, position: [r3(lx), r3(gY(lx, lz)), r3(lz)], rotation: [0, r3(Math.atan2((b[0] - a[0]) * side, (b[1] - a[1]) * side)), 0], collider: 'none', noCompanions: true }));
      if (lit && o.lights !== false) { lights.n++; cityLight(ents, lx + 0.6, gY(lx, lz) + 2.3, lz, { kelvin: 2000, intensity: 3.2, distance: 9, animation: 'flicker', animStrength: 0.6, name: 'Lanterna' }); }
      used.push(obbOf(lx, lz, 0, { x0: -0.4, x1: 0.4, z0: -0.4, z1: 0.4 }, 0)); k++;
    }
    // V8: a vela do portão do casarão/igreja (gates[0]: rot 0, pilar direito em x+1,66, face de fora em z+0,16) fica numa lanterna de parede
    // presa no pilar (antes era uma luz sem objeto); a luz nasce na chama da lanterna
    for (const gt of gates.slice(0, 1)) if (o.lights !== false && lights.n < lights.max) {
      const lx = gt[0] + 1.66, lz = gt[1] + 0.16, ly = gY(gt[0], gt[1]) + 1.9;
      ents.push(createEntity('prop', { name: 'Lanterna de parede do portão', primitive: 'pack:inn-decor', params: { kind: 'wall-lantern', seed: 1 }, position: [r3(lx), r3(ly), r3(lz)], rotation: [0, 0, 0], collider: 'none', noCompanions: true }));
      lights.n++; cityLight(ents, lx, ly - 0.2, lz + 0.42, { kelvin: 1900, intensity: 3, distance: 8, animation: 'flicker', animStrength: 0.7, name: 'Vela do portão' }); } }
  const FC = makeRng(`${seed}-culturas`); // V9 (4.3): sorteio próprio das plantações e dos espantalhos
  for (let k = 0, t = 0; k < [4, 6, 9][si] && t < 80; t++) { const q = R.pick(roads.slice(0, 1))?.pts[R.int(2, roads[0].pts.length - 3)], a = R.range(0, 6.28), x = q[0] + Math.cos(a) * R.range(3.5, 7), z = q[1] + Math.sin(a) * R.range(3.5, 7); if (!free(x, z, 1.2, 2.5)) continue; put('scarecrow', x, z, R.range(0, 6.28), { params: { seed: FC.int(0, 99999) } }); used.push(obbOf(x, z, 0, { x0: -0.6, x1: 0.6, z0: -0.6, z1: 0.6 }, 0)); R.range(0, 6.28); R.int(0, 2); k++; } // V9 (4.4): o corvo solto saiu (atravessava a cabeça; o espantalho tem os seus); os 2 sorteios ficam
  const nTrees = Math.round(size * size / 240), crowTrees = [];
  for (let k = 0, t = 0; k < nTrees && t < nTrees * 20; t++) {
    const x = R.range(-half + 2, half - 2), z = R.range(-half + 2, half - 2);
    if (!free(x, z, 1.6, 3.2) || (Math.hypot(x, z) < half * 0.2 && R.chance(0.6))) continue;
    const h = R.range(5, 9), n0 = ents.length; cityTree(ents, R, x, z, 'dead', 'autumn', { h }); ents[n0].position[1] = r3(gY(x, z));
    used.push(obbOf(x, z, 0, { x0: -1, x1: 1, z0: -1, z1: 1 }, 0)); if (R.chance(0.25)) crowTrees.push([x, z, h]); k++;
  }
  for (const [x, z, h] of crowTrees.slice(0, 6)) for (let i = 0; i < R.int(1, 2); i++) dec('pack:h3-crow', x + R.range(-0.6, 0.6), z + R.range(-0.6, 0.6), R.range(0, 6.28), { v: R.int(0, 2) }, h * R.range(0.55, 0.8));
  for (const b of built.slice(0, [5, 8, 12][si])) dec('pack:h3-crow', b.cx + R.range(-1, 1), b.cz + R.range(-0.5, 0.5), R.range(0, 6.28), { v: R.int(0, 2) }, b.res.height - 0.1);
  { const nT = Math.round(size * 1.6);
    for (let k = 0, t = 0; k < nT && t < nT * 8; t++) { const x = R.range(-half + 2, half - 2), z = R.range(-half + 2, half - 2); if (!free(x, z, 0.6, 1.3)) continue; dec('pack:h3-tuft', x, z, R.range(0, 6.28), { k: R.pick(['tuft', 'tuft', 'weed', 'weed', 'shrub', 'sapling']), v: R.int(0, 3) }); k++; } }
  // ---- janelas distantes com brilho: âmbar (60%) ou espectral #3a7d7c — apagam quando um personagem chega perto (mods/horrorV8.js)
  for (const b of built) {
    if (!RT.chance(0.8)) continue;
    const wins = b.res.entities.filter(e => e.kind === 'window' && e.state !== 'broken' && !e.barricade);
    for (const e of RT.shuffle(wins).slice(0, b.type === 'B' ? 3 : 2)) {
      const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2, dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], len = Math.hypot(dx, dz) || 1;
      let nx = -dz / len, nz = dx / len; if ((b.cx - mx) * nx + (b.cz - mz) * nz < 0) { nx = -nx; nz = -nz; }
      const spectral = RT.chance(0.4), w = r3(Math.max(0.4, len * 0.78)), h = r3(Math.max(0.4, (e.height ?? 1.2) * 0.78));
      const g = createEntity('prop', { name: spectral ? 'Brilho espectral na janela' : 'Luz âmbar na janela', primitive: 'pack:h3-gwin', params: { w, h, c: spectral ? '#3a7d7c' : '#ffb25a', i: spectral ? 4.5 : 3.0 }, position: [r3(mx + nx * 0.12), r3((e.bottom || 0) + (e.sill ?? 0.9) + (e.height ?? 1.2) * 0.11), r3(mz + nz * 0.12)], rotation: [0, r3(Math.atan2(-dz, dx)), 0], collider: 'none', noCompanions: true, locked: true });
      ents.push(g); glow.push({ id: g.id, x: g.position[0], z: g.position[2], spectral, groupId: b.res.groupId });
    }
  }
  // ---- portas com monstro atrás (só para o mestre): fechada, de tipo 'old' (olho mágico e batidas funcionam); nota oculta + gmNote
  { const cand = built.filter(b => b.type !== 'C' && b.res.doorWorld);
    for (const b of RM.shuffle(cand).slice(0, RM.int(1, Math.min(3, Math.max(1, cand.length))))) {
      const door = b.res.entities.find(e => e.kind === 'door' && /porta/i.test(e.name || ''));
      if (!door) continue;
      const [dx, dz] = b.res.doorWorld, [ox, oz] = b.res.doorOut, l = Math.hypot(dx - ox, dz - oz) || 1, ix = (dx - ox) / l, iz = (dz - oz) / l;
      const mx = dx + ix * 1.3, mz = dz + iz * 1.3, facing = Math.atan2(oz - mz, ox - mx);
      mdRefs.push({ door, name: door.name });
      door.state = 'closed'; door.gmNote = 'Há um monstro logo atrás desta porta (bata forte pelo menu do mestre).';
      const mon = monsterSpawn(mx, b.yh, mz, RM, { level: 0, groupId: b.res.groupId, facing, name: 'Monstro (atrás da porta)' });
      mon.gmNote = 'Monstro escondido atrás da porta fechada da casa — sem disparo automático.';
      ents.push(mon, createEntity('note', { name: 'Porta marcada', title: 'Porta com monstro atrás', text: 'Há um monstro logo atrás desta porta fechada (olho mágico mostra só o corredor). Use "Bater forte" no menu da porta para assustar os jogadores.', icon: '🚪', position: [r3((door.a[0] + door.b[0]) / 2), r3(b.yh), r3((door.a[1] + door.b[1]) / 2)], hidden: true, level: 0 }));
      monsterDoors.push({ groupId: b.res.groupId, x: r3(dx), z: r3(dz), type: b.type });
    }
  }
  // ---- moradores (dentro das casas), gente perturbada, cenas em loop, monstros, corpos e enforcados (gancho da vila antiga)
  F.phaseMax = null;
  for (const b of RM.shuffle(lb.slice())) populate(b.it, b.res, F, b.baseY);
  const hstat = horrorAfter({ ents, R, lib: cityLib, si, built: lb, special, o, era: F.era }, 'village');
  { // o conteúdo legado (cenas, monstros, corpos, covas) foi escrito para chão plano em y = 0: ajusta ao relevo as fichas/objetos/luzes ao ar livre que ficaram longe do chão (as catacumbas ficam no próprio platô)
    const roofs = ents.filter(e => e.roof && e.footprint && e.groupId), cat = W.areas.catacomb;
    for (let i = nM0; i < ents.length; i++) {
      const e = ents[i]; if (!e.position || e.a || !/^(token|prop|light|note)$/.test(e.kind)) continue;
      const [x, y, z] = e.position;
      if (y > 4.5 || roofs.some(r => x > r.footprint.minX - 0.3 && x < r.footprint.maxX + 0.3 && z > r.footprint.minZ - 0.3 && z < r.footprint.maxZ + 0.3)) continue;
      if (cat && x > cat.x0 - 1 && x < cat.x1 + 1 && z > cat.z0 - 1 && z < cat.z1 + 1) continue;
      const dy = gY(x, z); if (Math.abs(dy) > 0.15 && Math.abs(y - dy) > 0.6) liftOne(e, r3(dy));
    }
  }
  for (const m of mdRefs) { m.door.state = 'closed'; m.door.name = m.name; }   // horrorAfter tranca portas: as marcadas continuam fechadas (olho mágico/batida) e com o nome de antes
  ents.splice(0, ents.length, ...ents.filter(e => !(e.kind === 'note' && /Bilhete (colado )?na porta|Bilhete colado/.test(e.name + (e.title || '')) && mdRefs.some(m => Math.hypot(e.position[0] - (m.door.a[0] + m.door.b[0]) / 2, e.position[2] - (m.door.a[1] + m.door.b[1]) / 2) < 0.8))));
  { // moradores dentro de casas: os mais perto do centro vêm primeiro na lista (ordem estável nas mesmas posições): o nível de detalhe esconde o interior de casas longe da câmera inicial e quem pega "o primeiro morador" (teste v7q_horror) cai numa casa que já aparece
    const idx = [], toks = [];
    ents.forEach((e, i) => { if (e.kind === 'token' && e.npc && e.groupId) { idx.push(i); toks.push(e); } });
    toks.sort((p, q) => Math.hypot(p.position[0], p.position[2]) - Math.hypot(q.position[0], q.position[2]));
    idx.forEach((i, k) => { ents[i] = toks[k]; });
  }
  // ---- relevo gravado no terreno e fusão dos objetinhos
  { const T = reliefTiles(terr.size, terr.res, terr.center, gY); terr.maxHeight = T.maxHeight; terr.tiles = T.tiles; snapTokens(ents, T, gY); } // V9 (3.1)
  fuseDecor(ents, decor);
  // ---- V9 (4.3): milharais secos abandonados com o espantalho no meio — por último, só nos vazios (não consomem R)
  { const obstacles = [...obstaclesOf(ents), ...pathBoxes(ops), ...used];
    for (const rd of roads) obstacles.push(...lineBoxes(rd.pts, rd.half + 1.2));
    const crop = cropProps('corn', 'terror');
    for (let k = 0; k < [1, 2, 2][si]; k++) {
      const s = findFieldSpot(FC, { half, w: 14, d: 10, obstacles, height: gY, maxSlope: 1.6, accept: b => Math.hypot(b.x - hill.x, b.z - hill.z) > hill.Rh });
      if (!s) break;
      ents.push(createEntity('prop', { name: crop.name, primitive: 'pack:crop-field', params: { w: 14, d: 10, ...crop.params }, position: [s.x, r3(gY(s.x, s.z)), s.z], rotation: [0, s.a, 0], collider: 'none', surface: 'dirt', noCompanions: true }));
      put('scarecrow', s.x, s.z, FC.range(0, 6.28), { params: { seed: FC.int(0, 99999) } });
      ops.push(...cutUnder(s.x, s.z, s.a, 14, 10));
      obstacles.push(obbOf(s.x, s.z, s.a, { x0: -7, x1: 7, z0: -5, z1: 5 }, 1));
    }
  }
  // ---- tudo o que for chão: assenta objetos soltos sem y (árvores já assentadas; luzes de lanterna calculadas com gY)
  const B = size + 20;
  return {
    entities: ents,
    scene: {
      name: 'Vila assombrada',
      environment: { vista: 'forest', sky: true, skyPreset: 'fullmoon', timeOfDay: 23.5, ambient: 0.6, moonIntensity: 0.9, fog: { enabled: true, color: '#56666a', density: 0.26, height: 1.3, falloff: 0.28, noise: 0.8 } },
      vision: { fogOfWar: true, globalLight: false },
      weather: { type: 'groundfog', intensity: 0.9, wetGround: { enabled: true, startedAt: 1 }, layers: [] },
      background: { color: '#1b2022' },
      grid: { size: 1.5, unit: 'm', type: 'square', baseOpacity: 0 },
      bounds: { minX: -B / 2, minZ: -B / 2, size: B },
      mood: 'horror', grade: { filter: 'horror' },
    },
    city: {
      layout, counts, placed: lb.length, wanted: placed.length + W.fail, npcs: F.n, horror: hstat, macabre: special.map(q => q.type), size, village: 'haunted', hillKind, lights: lights.n,
      buildings, roads: roads.map(rd => ({ kind: rd.kind, half: rd.half, pts: rd.pts.map(p => [r3(p[0]), r3(p[1])]) })), hill: { x: hill.x, z: hill.z, y: topY, Rt: hill.Rt, Rh: hill.Rh, hillKind },
      cemetery: { x0: r3(cem.x0), x1: r3(cem.x1), z0: r3(cem.z0), z1: r3(cem.z1) }, gates, glow, monsterDoors,
    },
  };
}

// ---------------------------------------------------------------- registro (despachante: __legacyHorrorVillage = true volta à vila antiga, sem recarregar)
const prev = MAP_TYPES.find(t => t.id === 'horror-village');
registerMapType({ ...(prev || { id: 'horror-village', label: 'Vila assombrada', icon: '🏚️', cat: 'terror', layouts: VILLAGE_LAYOUTS, counts: VILLAGE_COUNTS }), desc: 'Vila decrépita ao longo de uma estrada lamacenta que sobe até um casarão sombrio ou uma igreja de madeira abandonada na colina, com cemitério de grades tortas e lápides musgosas, lua cheia gigante nas poças, neblina rasteira, janelas que apagam ao se aproximar, poço lacrado, corvos, lanternas balançando e portões rangendo — portas com monstro atrás marcadas para o mestre' },
  (o, R) => (globalThis.__legacyHorrorVillage ? genVillageV5({ ...o, horror: true }, R) : genHauntedVillage(o, R)));
export { genHauntedVillage };
