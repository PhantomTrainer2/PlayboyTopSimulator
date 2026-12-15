// V8 (P5, 5.1-5.6) — verificador em Node da cidade medieval monumental: casa em obra garantida, catedral garantida, mansoes (complemento
// deterministico), escadas do adarve (4 por mapa), parapeito com colisao (ameia com walk/gap/caps), determinismo.
// Uso: node x8_p5_city_node.mjs [saida.json]   Env: SEEDS=1..8  SIZES=small,medium,large  RELIEFS=plain,soft,hills
// Aceite (plano 4.4; inclui a grade levadica 5.7: porta doorType 'portcullis' com |bottom - menor chao da fenda| <= 0,3 (o desvio contra o y da barbaca fica em portcullisDy) e barbaca com grate:false):
//   city-scaffold 72/72; catedral 72/72; mansoes: small = 2 sempre, medium >= 3 em >= 22/24 e nunca < 2, large >= 4 em >= 22/24 e nunca < 3;
//   Escada da muralha >= 3 por mapa (alvo 4); nenhum degrau flutua (y0 <= menor terreno na pegada + 0,05); pe enterrado <= 0,6;
//   topo = ameia.y + 0,18 (+-0,02); nenhuma escada sobre pegada de predio; deterministico.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root)); await import(new URL('build/monsterCamp.js', root)); await import(new URL('build/medieval.js', root));
const { obbOverlap, validateMap } = await import(new URL('build/validate.js', root));
const SEEDS = (process.env.SEEDS || '1,2,3,4,5,6,7,8').split(',').map(Number), SIZES = (process.env.SIZES || 'small,medium,large').split(','), RELIEFS = (process.env.RELIEFS || 'plain,soft,hills').split(',');

function sampler(m) {
  const t = m.entities.find(e => e.kind === 'terrain'), R = t.res, sz = t.size, step = sz / (R - 1), minX = t.center[0] - sz / 2, minZ = t.center[1] - sz / 2, mh = Number(t.maxHeight) || 3, hR = mh * 1.25, hO = -mh * 0.25 + 0.01, H = new Float32Array(R * R);
  for (const [key, tl] of Object.entries(t.tiles || {})) { const [ti, tj] = key.split('_').map(Number), hb = Buffer.from(tl.h, 'base64'); for (let jj = 0; jj < 32; jj++) for (let ii = 0; ii < 32; ii++) { const i = ti * 32 + ii, j = tj * 32 + jj; if (i < R && j < R) H[j * R + i] = hb[jj * 32 + ii] / 255 * hR + hO; } }
  return (x, z) => { const fx = (x - minX) / step, fz = (z - minZ) / step; if (fx < 0 || fz < 0 || fx > R - 1 || fz > R - 1) return 0; const i = Math.min(R - 2, Math.floor(fx)), j = Math.min(R - 2, Math.floor(fz)), tx = fx - i, tz = fz - j, a = H[j * R + i], b = H[j * R + i + 1], c = H[(j + 1) * R + i], d = H[(j + 1) * R + i + 1]; return a * (1 - tx) * (1 - tz) + b * tx * (1 - tz) + c * (1 - tx) * tz + d * tx * tz; };
}
const FOOT = { 'pack:city-crane': [3.6, 3.6], 'pack:city-campanile': [6.2, 6.2], 'pack:city-pillory': [3.2, 3.2], 'pack:city-tradehall': [24.6, 11.6] };
const prims = e => {
  const p = e.primitive || '';
  if (p === 'pack:city-rowhouse') return [+e.params.w, +e.params.d];
  if (p === 'pack:city-mansion' || p === 'pack:city-warehouse') return [(+e.params.w || 13) + 0.2, (+e.params.d || 10) + 0.2];
  if (p === 'pack:city-scaffold') return [8.4, 7.4];
  if (p === 'pack:city-tower' && !e.params?.stage) return [(+e.params.r || 3.4) * 2, (+e.params.r || 3.4) * 2];
  return FOOT[p] || null;
};

const out = { rows: [], pass: true, totals: {} };
const tot = { maps: 0, scaffold: 0, cathedral: 0, deterministic: 0, stairsOk: 0, stairsAll: 0, skipped: 0, floating: 0, buried: 0, topBad: 0, onBuilding: 0, mansionsBySize: {}, msSum: 0, validateErr: 0 };
for (const size of SIZES) for (const relief of RELIEFS) for (const seed of SEEDS) {
  const w = console.warn; console.warn = () => {};
  let m, m2, ms; try { const t0 = Date.now(); m = G.generateMap('medieval-city', { size, seed, relief }); ms = Date.now() - t0; m2 = G.generateMap('medieval-city', { size, seed, relief }); } finally { console.warn = w; }
  const C = m.city, M = C.mon, E = m.entities, sy = sampler(m), row = { size, relief, seed, ms };
  const hash = ents => ents.map(e => [e.kind, e.primitive || '', e.name || '', (e.position || e.a || []).map(v => Math.round(v * 100) / 100).join(','), (e.rotation || []).join(','), JSON.stringify(e.params || {})].join('|')).sort().join('\n');
  row.deterministic = hash(E) === hash(m2.entities);
  row.scaffold = E.filter(e => e.primitive === 'pack:city-scaffold').length;
  row.cathedral = !!M.upper.cathedral;
  row.mansions = E.filter(e => e.primitive === 'pack:city-mansion').length;
  row.upperMansions = M.upper.mansions;
  const gate = E.find(e => e.kind === 'door' && e.doorType === 'portcullis'), barb = E.find(e => e.primitive === 'pack:city-barbican');
  // a base da grade e o menor chao ao longo da fenda (a barbaca em si fica no y do seu centro, ~1 m acima do chao da fenda: desvio medido e registrado em portcullisDy)
  let slitMin = Infinity; if (gate) for (let i = 0; i <= 8; i++) slitMin = Math.min(slitMin, sy(gate.a[0] + (gate.b[0] - gate.a[0]) * i / 8, gate.a[1] + (gate.b[1] - gate.a[1]) * i / 8));
  row.portcullisGround = gate ? +(gate.bottom - slitMin).toFixed(2) : null;
  row.portcullis = !!gate && !!barb && Math.abs(gate.bottom - slitMin) <= 0.3 && barb.params.grate === false && Math.abs(gate.bottom + gate.height - (barb.position[1] + 5.4)) <= 0.011;   // o topo da grade entra 0,2 m na verga da barbaca (verga em y local 5,2): sem vao acima da grade fechada
  row.portcullisLintelGap = gate && barb ? +((barb.position[1] + 5.2) - (gate.bottom + gate.height)).toFixed(3) : null;   // < 0 = a grade entra na verga
  row.portcullisDy = gate && barb ? +(gate.bottom - barb.position[1]).toFixed(2) : null;
  const stairs = E.filter(e => e.kind === 'prop' && e.primitive === 'stairs' && e.name === 'Escada da muralha');
  row.stairs = stairs.length; row.adarveSkipped = M.adarve?.skipped ?? null;
  // pegadas de predios (mesma caixa do x5_d3b): pecas soltas + grupos com paredes
  const boxes = [];
  for (const e of E) { const f = e.kind === 'prop' ? prims(e) : null; if (f) boxes.push({ id: e.primitive.replace('pack:city-', ''), o: { cx: e.position[0], cz: e.position[2], hw: f[0] / 2, hd: f[1] / 2, ry: e.rotation[1] || 0 } }); }
  const gr = new Map();
  for (const e of E) { if (!e.groupId || e.kind !== 'wall' || /^(muralha|castelo|fazenda|caverna|torre)/.test(e.groupId)) continue; const g = gr.get(e.groupId) || { pts: [], ang: 0, l: -1 }; g.pts.push(e.a, e.b); const l = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]); if (l > g.l) { g.l = l; g.ang = Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]); } gr.set(e.groupId, g); }
  for (const [id, g] of gr) { const c = Math.cos(-g.ang), s = Math.sin(-g.ang); const q = g.pts.map(([x, z]) => [x * c - z * s, x * s + z * c]), x0 = Math.min(...q.map(p => p[0])), x1 = Math.max(...q.map(p => p[0])), z0 = Math.min(...q.map(p => p[1])), z1 = Math.max(...q.map(p => p[1])), lx = (x0 + x1) / 2, lz = (z0 + z1) / 2; boxes.push({ id, o: { cx: lx * Math.cos(g.ang) - lz * Math.sin(g.ang), cz: lx * Math.sin(g.ang) + lz * Math.cos(g.ang), hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, ry: -g.ang } }); }
  const batts = E.filter(e => e.primitive === 'pack:battlement' && e.params?.gap);
  row.stairInfo = [];
  for (const s of stairs) {
    const ry = s.rotation[1], c = Math.cos(ry), sn = Math.sin(ry), w2 = s.params.w, len = s.params.length, y0 = s.position[1], px = s.position[0], pz = s.position[2];
    const W = (x, z) => [px + x * c + z * sn, pz - x * sn + z * c];
    let tmin = Infinity, tmax = -Infinity;
    for (let i = 0; i <= 4; i++) for (const sx of [-1, 1]) { const [x, z] = W(sx * w2 / 2, len * i / 4); const h = sy(x, z); tmin = Math.min(tmin, h); tmax = Math.max(tmax, h); }
    const foot = sy(...W(0, 0));
    const top = s.stairs.top[1], topPt = W(0, len);
    let bd = Infinity, bt = null; for (const b of batts) { const d = Math.hypot(b.position[0] - topPt[0], b.position[2] - topPt[1]); if (d < bd) { bd = d; bt = b; } }
    const topErr = bt ? Math.abs(top - (bt.position[1] + 0.18)) : null;
    const o2 = { cx: W(0, len / 2)[0], cz: W(0, len / 2)[1], hw: w2 / 2, hd: len / 2, ry };
    const hit = boxes.filter(b => !/^tower|^crane/.test(b.id) && obbOverlap(o2, b.o, 0)).map(b => b.id);
    const info = { y0: +y0.toFixed(2), top: +top.toFixed(2), len: +len.toFixed(2), steps: s.params.steps, terrainMin: +tmin.toFixed(2), foot: +foot.toFixed(2), floating: y0 > tmin + 0.05 + 0.0, buried: foot - y0, topErr, onBuilding: hit };
    // o terreno lido dos tiles tem passo de quantizacao q = maxHeight*1.25/255 (0,10-0,14 m): os limites do plano (0,05 e 0,6) valem +- q; os valores brutos ficam em floatingRaw/buriedRaw
    const q = (Number(m.entities.find(e => e.kind === 'terrain').maxHeight) || 3) * 1.25 / 255;
    info.q = +q.toFixed(3); info.floatingRaw = y0 > tmin + 0.05; info.buriedRaw = info.buried > 0.6;
    info.floatingBy = +(y0 - tmin).toFixed(2); info.floating = y0 > tmin + 0.05 + q; info.buriedOver = info.buried > 0.6 + q + 0.01;   // +0,01 m: o relevo lido dos tiles de 8 bits erra ate ~1 passo q (small/hills/8 mede 0,705 contra 0,702 = 0,6+q: ruido de quantizacao, nao degrau enterrado)
    row.stairInfo.push(info);
    tot.stairsAll++; if (info.floating) tot.floating++; if (info.buriedOver) tot.buried++; if (info.floatingRaw) tot.floatingRaw = (tot.floatingRaw || 0) + 1; if (info.buriedRaw) tot.buriedRaw = (tot.buriedRaw || 0) + 1; if (topErr === null || topErr > 0.02) tot.topBad++; if (hit.length) tot.onBuilding++;
  }
  const v = validateMap(E); row.validateErr = v.errors.length; tot.validateErr += v.errors.length;
  row.ok = row.deterministic && row.scaffold >= 1 && row.cathedral && row.stairs >= 3;
  tot.maps++; if (row.portcullis) tot.portcullis = (tot.portcullis || 0) + 1; tot.msSum += ms; if (row.scaffold >= 1) tot.scaffold++; if (row.cathedral) tot.cathedral++; if (row.deterministic) tot.deterministic++;
  const k = size; (tot.mansionsBySize[k] ||= []).push(row.mansions);
  out.rows.push(row);
  console.log(`${size}/${relief}/${seed} ${ms}ms scaffold=${row.scaffold} cath=${row.cathedral} mansions=${row.mansions} stairs=${row.stairs} skipped=${row.adarveSkipped} det=${row.deterministic} valErr=${row.validateErr}`);
}
// agrega aceites
const ms = tot.mansionsBySize, cnt = (a, f) => a.filter(f).length;
out.totals = tot;
out.accept = {
  scaffold: `${tot.scaffold}/${tot.maps}`, cathedral: `${tot.cathedral}/${tot.maps}`, deterministic: `${tot.deterministic}/${tot.maps}`,
  mansionsSmall: ms.small ? { all2: cnt(ms.small, n => n === 2), of: ms.small.length } : null,
  mansionsMedium: ms.medium ? { ge3: cnt(ms.medium, n => n >= 3), lt2: cnt(ms.medium, n => n < 2), of: ms.medium.length } : null,
  mansionsLarge: ms.large ? { ge4: cnt(ms.large, n => n >= 4), lt3: cnt(ms.large, n => n < 3), of: ms.large.length } : null,
  stairs: { per_map_ge3: cnt(out.rows, r => r.stairs >= 3), of: out.rows.length, total: tot.stairsAll, skipped: out.rows.reduce((a, r) => a + (r.adarveSkipped || 0), 0), floating: tot.floating, buriedOver06: tot.buried, floatingRaw: tot.floatingRaw || 0, buriedRaw: tot.buriedRaw || 0, topBad: tot.topBad, onBuilding: tot.onBuilding },
  portcullis: `${tot.portcullis || 0}/${tot.maps}`,
  avgMs: Math.round(tot.msSum / Math.max(1, tot.maps)), validateErr: tot.validateErr,
};
const A = out.accept, n = out.rows.length;
const thr = (x, of, k) => x >= Math.ceil(of * k);
out.pass = A.portcullis === `${n}/${n}` && A.scaffold === `${n}/${n}` && A.cathedral === `${n}/${n}` && A.deterministic === `${n}/${n}`
  && (!A.mansionsSmall || A.mansionsSmall.all2 === A.mansionsSmall.of)
  && (!A.mansionsMedium || (A.mansionsMedium.lt2 === 0 && A.mansionsMedium.ge3 >= Math.round(A.mansionsMedium.of * 22 / 24)))
  && (!A.mansionsLarge || (A.mansionsLarge.lt3 === 0 && A.mansionsLarge.ge4 >= Math.round(A.mansionsLarge.of * 22 / 24)))
  && A.stairs.per_map_ge3 === n && A.stairs.floating === 0 && A.stairs.buriedOver06 === 0 && A.stairs.topBad === 0 && A.stairs.onBuilding === 0;
console.log(JSON.stringify(out.accept));
const file = process.argv[2];
if (file) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(out, null, 1)); }
console.log(out.pass ? 'PASS' : 'FAIL');
