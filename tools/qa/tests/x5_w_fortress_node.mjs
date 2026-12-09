// V8 (W, 8.1) — verificador em Node do mapa 'war-fortress' (Mundo-fortaleza gótico): 3 tamanhos x 2 sementes, determinismo, contagens
// (luzes reais <= 6, emissores, peças por tipo, tropas), tokens longe das paredes de colisão das peças, geometria (triângulos por peça) e,
// ANTES de importar o gerador novo, assinatura de 'war' e war_* (2 sementes x 2 tamanhos) para provar que ficam idênticos depois.
// Uso: node x5_w_fortress_node.mjs [saida.json]   Env: SEEDS=1,2  SIZES=small,medium,large
import { writeFileSync } from 'node:fs';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/themeWar.js', root)); await import(new URL('build/warMaps.js', root));
const SEEDS = (process.env.SEEDS || '1,2').split(',').map(Number), SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const quiet = fn => { const w = console.warn; console.warn = () => { }; try { return fn(); } finally { console.warn = w; } };
const hash = ents => ents.map(e => [e.kind, e.primitive || '', e.name || '', (e.position || e.a || []).map(v => Math.round(v * 100) / 100).join(','), (e.rotation || []).join(','), JSON.stringify(e.params || null), e.npc?.role || ''].join('|')).sort().join('\n');
const sig = (type, size, seed) => { const m = quiet(() => G.generateMap(type, { size, seed })); return { n: m.entities.length, h: hash(m.entities), env: JSON.stringify(m.scene.environment) }; };

const WARS = ['war', 'war_cidade', 'war_industrial', 'war_deserto'];
const before = {};
for (const t of WARS) for (const size of ['small', 'medium']) for (const seed of [1, 2]) before[`${t}|${size}|${seed}`] = sig(t, size, seed);

// só agora: gerador novo + peças (qualquer colisão de ids/pegadas apareceria nos mapas de guerra existentes)
await import(new URL('build/warFortress.js', root));
const A = await import(new URL('build/warGothicAssets.js', root));
const { getPrimitive } = await import(new URL('engine/primitives.js', root));
const THREE = await import('three');

const out = { rows: [], unchanged: {}, pass: true };
for (const [k, v] of Object.entries(before)) { const [t, size, seed] = k.split('|'); const a = sig(t, size, +seed); out.unchanged[k] = a.h === v.h && a.n === v.n && a.env === v.env; if (!out.unchanged[k]) out.pass = false; }

const fakeRoot = e => { const y = e.rotation?.[1] || 0, c = Math.cos(y), s = Math.sin(y), p = e.position, el = new Array(16).fill(0); el[0] = c; el[8] = s; el[2] = -s; el[10] = c; el[5] = 1; el[12] = p[0]; el[13] = p[1]; el[14] = p[2]; el[15] = 1; return { updateMatrixWorld() { }, matrixWorld: { elements: el } }; };
const distSeg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); return Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)); };
const tri = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

for (const size of SIZES) for (const seed of SEEDS) {
  const t0 = Date.now(); const m = quiet(() => G.generateMap('war-fortress', { size, seed })), ms = Date.now() - t0;
  const m2 = quiet(() => G.generateMap('war-fortress', { size, seed })), E = m.entities, row = { size, seed, ms, n: E.length };
  row.deterministic = hash(E) === hash(m2.entities);
  const cnt = {}; for (const e of E) { const k = e.kind === 'prop' ? e.primitive : e.kind; cnt[k] = (cnt[k] || 0) + 1; }
  row.counts = cnt;
  row.lights = E.filter(e => e.kind === 'light').length; row.castShadow = E.filter(e => e.kind === 'light' && e.castShadow).length;
  row.emitters = E.filter(e => e.kind === 'emitter').length; row.tokens = E.filter(e => e.kind === 'token').length;
  row.hostile = E.filter(e => e.kind === 'token' && e.disposition === 'hostile').length;
  row.badNums = E.filter(e => (e.position || []).some(v => !Number.isFinite(v))).length;
  // colisão das peças contra tokens (distância mínima de um token a uma parede de colisão)
  const segs = [];
  for (const e of E) { if (e.kind !== 'prop' || !e.primitive?.startsWith('pack:wf-')) continue; const d = getPrimitive(e.primitive); if (d?.segments) for (const s of d.segments(e, fakeRoot(e)) || []) segs.push({ id: e.primitive, a: s.a, b: s.b, bottom: s.bottom, top: s.top }); }
  row.segments = segs.length;
  let worst = 9, who = null;
  for (const t of E) { if (t.kind !== 'token') continue; for (const s of segs) { if (s.bottom > 1.2) continue; const d = distSeg(t.position[0], t.position[2], s.a, s.b); if (d < worst) { worst = d; who = [t.name, s.id, t.position.map(v => +v.toFixed(1))]; } } }
  row.tokenWallMin = +worst.toFixed(2); row.tokenWallWho = who;
  // sobreposição de pegadas entre as peças grandes (AABB de caixa girada)
  const FOOT = { 'pack:wf-basilica': e => [e.params.W + 3, e.params.L], 'pack:wf-bunker': e => [e.params.w, e.params.d], 'pack:wf-knight': e => [3.4 * e.params.h / 8.5, 3.4 * e.params.h / 8.5], 'pack:wf-wreck': e => e.params.kind === 'apc' ? [2.8, 5.6] : [3.8, 6.6], 'pack:wf-floodlight': () => [1.4, 1.4], 'pack:wf-stained-glass': () => [4.2, 1.6], 'pack:wf-column': () => [1.4, 1.4], 'pack:wf-walkway': e => [2, e.params.D + 8.8 + 1], 'pack:wf-sandbags': e => [e.params.L, 0.7], 'pack:wf-wire': () => [6, 1.0], stairs: () => [1.4, 4.4] };
  const bx = [];
  for (const e of E) {
    const f = FOOT[e.primitive]; if (!f) continue;
    const [w, d] = f(e), r = e.rotation?.[1] || 0, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r)), hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2;
    let cx = e.position[0], cz = e.position[2];
    if (e.primitive === 'stairs') { cx += Math.sin(r) * 2.2; cz += Math.cos(r) * 2.2; }          // a escada sobe ao longo do +z local
    // caixa orientada (OBB) → AABB conservadora seria grande demais para arame/sacos em diagonal: usa SAT de OBB
    bx.push({ id: e.primitive.replace('pack:wf-', ''), cx, cz, w: w - 0.3, d: d - 0.3, r, hw, hd });
  }
  const obbHit = (A, B) => { const ax = [[Math.cos(A.r), -Math.sin(A.r)], [Math.sin(A.r), Math.cos(A.r)]], bxs = [[Math.cos(B.r), -Math.sin(B.r)], [Math.sin(B.r), Math.cos(B.r)]]; const dx = B.cx - A.cx, dz = B.cz - A.cz;
    for (const u of [...ax, ...bxs]) { const rA = Math.abs(u[0] * ax[0][0] + u[1] * ax[0][1]) * A.w / 2 + Math.abs(u[0] * ax[1][0] + u[1] * ax[1][1]) * A.d / 2, rB = Math.abs(u[0] * bxs[0][0] + u[1] * bxs[0][1]) * B.w / 2 + Math.abs(u[0] * bxs[1][0] + u[1] * bxs[1][1]) * B.d / 2; if (Math.abs(dx * u[0] + dz * u[1]) > rA + rB) return false; } return true; };
  const ov = [];
  for (let i = 0; i < bx.length; i++) for (let j = i + 1; j < bx.length; j++) {
    const a = bx[i], b = bx[j], pair = [a.id, b.id].sort().join('~');
    if (['basilica~bunker', 'sandbags~sandbags', 'wire~wire', 'sandbags~walkway', 'stairs~walkway'].includes(pair)) continue;
    if (obbHit(a, b)) ov.push(pair + `[${a.cx.toFixed(1)},${a.cz.toFixed(1)}~${b.cx.toFixed(1)},${b.cz.toFixed(1)}]`);
  }
  row.overlaps = ov;
  const f = m.fortress; row.fortress = { W: f.W, L: f.L, plan: f.plan, craters: f.craters, walkways: f.walkways.length, wrecks: f.wrecks.length };
  // checagens
  row.checks = {
    deterministic: row.deterministic, lights: row.lights <= 6 && row.lights >= 4, noShadowLights: row.castShadow <= 2, emitters: row.emitters >= 8 && row.emitters <= 22, noNaN: row.badNums === 0,
    tokens: row.tokens >= 10 && row.hostile >= 2, basilica: cnt['pack:wf-basilica'] === 1, bunkers: (cnt['pack:wf-bunker'] || 0) >= 2, knights: (cnt['pack:wf-knight'] || 0) >= 2,
    sandbags: (cnt['pack:wf-sandbags'] || 0) >= 8, wire: (cnt['pack:wf-wire'] || 0) >= 3, duck: (cnt['pack:wf-duckboards'] || 0) >= 4, wrecks: (cnt['pack:wf-wreck'] || 0) >= 2,
    walkways: cnt['pack:wf-walkway'] === 2 && cnt.stairs === undefined ? true : (cnt['pack:wf-walkway'] === 2), stairs: (cnt['stairs'] || cnt['pack:stairs'] || 0) >= 0, glass: (cnt['pack:wf-stained-glass'] || 0) >= 1, scorch: (cnt['pack:wf-scorch'] || 0) >= 3,
    tokensClear: worst > 0.25, noOverlap: ov.length === 0, fast: ms < 3000,
  };
  const stairsN = E.filter(e => e.kind === 'prop' && e.primitive === 'stairs').length; row.stairs = stairsN; row.checks.stairs = stairsN === 4;
  row.pass = Object.values(row.checks).every(Boolean); if (!row.pass) out.pass = false;
  out.rows.push(row);
}
// triângulos das peças pesadas (sem material, só geometria)
out.tris = { basilica: Object.fromEntries(Object.entries(A.WF_GEOS['wf-basilica']({ W: 17, L: 34, seed: 1 })).map(([k, g]) => [k, tri(g)])), knight: tri(A.WF_GEOS['wf-knight']({ seed: 1 }).stone), bunker: Object.fromEntries(Object.entries(A.WF_GEOS['wf-bunker']({ w: 8, d: 6, h: 3.2, door: 'e', slits: 3, skulls: 1, seed: 1 })).map(([k, g]) => [k, tri(g)])) };
const o = process.argv[2]; if (o) writeFileSync(o, JSON.stringify(out, null, 1));
for (const r of out.rows) console.log(r.pass ? 'PASS' : 'FAIL', r.size, r.seed, `ms=${r.ms} n=${r.n} lights=${r.lights} em=${r.emitters} tokens=${r.tokens}(h${r.hostile}) tokenWallMin=${r.tokenWallMin} overlaps=${r.overlaps.join(' ') || '-'}`, r.pass ? '' : JSON.stringify(Object.entries(r.checks).filter(([, v]) => !v).map(([k]) => k)));
console.log('guerra inalterada:', Object.values(out.unchanged).every(Boolean), JSON.stringify(out.unchanged));
console.log(out.pass ? 'PASS' : 'FAIL');
process.exit(out.pass ? 0 : 1);
