// V8 (D3b) — verificador em Node (sem navegador) da cidade medieval monumental: níveis (porto 0 m / cidade baixa / cidade alta / cidadela),
// praça de 40 × 50 m, larguras de rua, muralha de 11 m, sobreposição de pegadas (prédios × prédios/torres/peças), desvio do terreno sob cada peça,
// determinismo e tempo de geração. Uso: node x5_d3b_medcity_node.mjs [saida.json]   Env: SEEDS=1,2,3  SIZES=small,medium,large
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root)); await import(new URL('build/monsterCamp.js', root)); await import(new URL('build/medieval.js', root));
const { obbOverlap } = await import(new URL('build/validate.js', root));
const SEEDS = (process.env.SEEDS || '1,2,3').split(',').map(Number), SIZES = (process.env.SIZES || 'small,medium,large').split(',');

function sampler(m) {
  const t = m.entities.find(e => e.kind === 'terrain'), R = t.res, sz = t.size, step = sz / (R - 1), minX = t.center[0] - sz / 2, minZ = t.center[1] - sz / 2, mh = Number(t.maxHeight) || 3, hR = mh * 1.25, hO = -mh * 0.25 + 0.01, H = new Float32Array(R * R);
  for (const [key, tl] of Object.entries(t.tiles || {})) { const [ti, tj] = key.split('_').map(Number), hb = Buffer.from(tl.h, 'base64'); for (let jj = 0; jj < 32; jj++) for (let ii = 0; ii < 32; ii++) { const i = ti * 32 + ii, j = tj * 32 + jj; if (i < R && j < R) H[j * R + i] = hb[jj * 32 + ii] / 255 * hR + hO; } }
  return (x, z) => { const fx = (x - minX) / step, fz = (z - minZ) / step; if (fx < 0 || fz < 0 || fx > R - 1 || fz > R - 1) return 0; const i = Math.min(R - 2, Math.floor(fx)), j = Math.min(R - 2, Math.floor(fz)), tx = fx - i, tz = fz - j, a = H[j * R + i], b = H[j * R + i + 1], c = H[(j + 1) * R + i], d = H[(j + 1) * R + i + 1]; return a * (1 - tx) * (1 - tz) + b * tx * (1 - tz) + c * (1 - tx) * tz + d * tx * tz; };
}
// pegadas (largura × profundidade) das peças soltas que ocupam chão
const FOOT = { 'pack:city-crane': [3.6, 3.6], 'pack:city-campanile': [6.2, 6.2], 'pack:city-pillory': [3.2, 3.2], 'pack:city-tradehall': [24.6, 11.6] };
const prims = e => {
  const p = e.primitive || '';
  if (p === 'pack:city-rowhouse') return [+e.params.w, +e.params.d];
  if (p === 'pack:city-mansion' || p === 'pack:city-warehouse') return [(+e.params.w || 13) + 0.2, (+e.params.d || 10) + 0.2];
  if (p === 'pack:city-scaffold') return [8.4, 7.4];
  if (p === 'pack:city-tower' && !e.params?.stage) return [(+e.params.r || 3.4) * 2, (+e.params.r || 3.4) * 2];
  return FOOT[p] || null;
};

const out = { rows: [], pass: true };
for (const size of SIZES) for (const seed of SEEDS) {
  const w = console.warn; console.warn = () => {};
  const t0 = Date.now(); let m, m2; try { m = G.generateMap('medieval-city', { size, seed, relief: 'hills' }); const ms = Date.now() - t0; m.ms = ms; m2 = G.generateMap('medieval-city', { size, seed, relief: 'hills' }); } finally { console.warn = w; }
  const C = m.city, M = C.mon, sy = sampler(m), E = m.entities, row = { size, seed, ms: m.ms, n: E.length };
  const hash = ents => ents.map(e => [e.kind, e.primitive || '', e.name || '', (e.position || e.a || []).map(v => Math.round(v * 100) / 100).join(','), (e.rotation || []).join(',')].join('|')).sort().join('\n');
  row.deterministic = hash(E) === hash(m2.entities);
  // níveis: cidadela (pátio), cidade baixa (praça), porto, terraço da cidade alta (catedral)
  row.levels = { want: M.levels, citadel: +sy(0, C.castle.half - 8).toFixed(2), plaza: +sy(M.plaza.x, M.plaza.z).toFixed(2), port: +sy(M.port.front - 6, 6).toFixed(2), upper: M.upper.cathedral ? +sy(M.upper.cathedral.x, M.upper.cathedral.z).toFixed(2) : null };
  row.plaza = { w: M.plaza.w, d: M.plaza.d };
  row.wallH = M.wallH; row.walls = E.filter(e => e.kind === 'wall' && e.name === 'Muralha da cidade').map(e => e.height);
  row.avenue = C.mon && E.filter(e => e.kind === 'terrain').length;
  // pegadas e sobreposição: peças soltas + construções com paredes (caixa dos pontos de parede de cada grupo)
  const boxes = [];
  for (const e of E) {
    const f = e.kind === 'prop' ? prims(e) : null;
    if (f) boxes.push({ id: e.primitive.replace('pack:city-', '') + '@' + e.position.slice(0, 3).map(v => Math.round(v)).join(','), o: { cx: e.position[0], cz: e.position[2], hw: f[0] / 2, hd: f[1] / 2, ry: e.rotation[1] || 0 }, y: e.position[1], prim: true });
  }
  const gr = new Map();
  for (const e of E) { if (!e.groupId || e.kind !== 'wall' || /^(muralha|castelo|fazenda|caverna|torre)/.test(e.groupId)) continue; const g = gr.get(e.groupId) || { pts: [], ang: 0, l: -1 }; g.pts.push(e.a, e.b); const l = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]); if (l > g.l) { g.l = l; g.ang = Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]); } gr.set(e.groupId, g); }
  for (const [id, g] of gr) { const c = Math.cos(-g.ang), s = Math.sin(-g.ang); const q = g.pts.map(([x, z]) => [x * c - z * s, x * s + z * c]), x0 = Math.min(...q.map(p => p[0])), x1 = Math.max(...q.map(p => p[0])), z0 = Math.min(...q.map(p => p[1])), z1 = Math.max(...q.map(p => p[1])), lx = (x0 + x1) / 2, lz = (z0 + z1) / 2; boxes.push({ id, o: { cx: lx * Math.cos(g.ang) - lz * Math.sin(g.ang), cz: lx * Math.sin(g.ang) + lz * Math.cos(g.ang), hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, ry: -g.ang }, group: true }); }
  const ov = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const A = boxes[i], B = boxes[j]; if (Math.hypot(A.o.cx - B.o.cx, A.o.cz - B.o.cz) > 45) continue; if (obbOverlap(A.o, B.o, 0)) ov.push([A.id, B.id]); }
  row.overlaps = ov.length; row.overlapList = ov.slice(0, 6);
  // desvio do terreno sob cada peça solta (5×5 na pegada reduzida): |terreno − base da peça|; torres maciças repousam no ponto mais baixo (desvio aceito)
  let worst = 0, worstId = null, n = 0;
  for (const b of boxes) {
    if (!b.prim || /^tower/.test(b.id) || /^(crane)/.test(b.id)) continue;
    const c = Math.cos(b.o.ry), s = Math.sin(b.o.ry); let dmax = 0;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const lx = (i / 2 - 1) * (b.o.hw - 0.3), lz = (j / 2 - 1) * (b.o.hd - 0.3), X = b.o.cx + lx * c + lz * s, Z = b.o.cz - lx * s + lz * c; dmax = Math.max(dmax, Math.abs(sy(X, Z) - b.y)); }
    n++; if (dmax > worst) { worst = dmax; worstId = b.id; }
  }
  row.terrainDev = { pieces: n, worst: +worst.toFixed(2), worstId };
  // muralha 11 m, torres 16 m, talude e ameias com mata-cães
  const cnt = {}; for (const e of E) if (e.primitive?.startsWith('pack:city-')) cnt[e.primitive.slice(10)] = (cnt[e.primitive.slice(10)] || 0) + 1;
  row.city = cnt;
  row.gate = !!E.find(e => e.kind === 'prop' && e.primitive === 'medieval:drawbridge');
  row.ok = row.deterministic && row.overlaps === 0 && row.walls.every(h => h === 11) && Math.abs(row.levels.plaza - M.levels.lower) < 3.5 && Math.abs(row.levels.citadel - M.levels.citadel) < 1.2 && Math.abs(row.levels.port - M.levels.port) < 1.2 && row.plaza.w >= 34 && row.gate;
  if (!row.ok) out.pass = false;
  out.rows.push(row);
  console.log(`${size}-${seed} ${row.ms} ms n=${row.n} det=${row.deterministic} overlaps=${row.overlaps} walls=${[...new Set(row.walls)]} citadel=${row.levels.citadel} plaza=${row.levels.plaza} port=${row.levels.port} upper=${row.levels.upper} dev=${row.terrainDev.worst} ${row.ok ? 'OK' : 'FALHA'}`);
}
const file = process.argv[2];
if (file) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify(out, null, 1)); }
console.log(out.pass ? 'PASS' : 'FAIL');
