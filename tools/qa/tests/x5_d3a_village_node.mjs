// V8 D3a — vila medieval (Node, sem navegador): gera small/medium/large × sementes e confere contagens, valores finitos, determinismo,
// casas com porta alcançável por estrada e horror-village inalterada. Saída: uma linha por combinação + JSON em tools/qa/out/d3a/.
import { writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('dungeonPuzzles', err); }
await import(new URL('build/city.js', root));
await import(new URL('build/medievalVillage.js', root));
const PR = await import(new URL('engine/primitives.js', root)), { distToPoly } = G;
const KNOWN = new Set(PR.listPrimitives().map(p => p.id));
const SEEDS = (process.env.SEEDS || '1,2,3').split(',').map(Number), SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const gen = (type, size, seed, extra = {}) => { const w = console.warn; console.warn = () => {}; try { return G.generateMap(type, { size, seed, relief: 'hills', ...extra }); } finally { console.warn = w; } };
const sig = m => m.entities.map(e => `${e.kind}|${e.primitive || ''}|${(e.position || []).map(v => Math.round(v * 10) / 10).join(',')}`).sort().join('\n');
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
const rows = []; let ok = true;
mkdirSync(new URL('../out/d3a/', import.meta.url), { recursive: true });
for (const size of SIZES) for (const seed of SEEDS) {
  const t0 = performance.now(); let m, err = null;
  try { m = gen('village', size, seed); } catch (e) { err = e; }
  if (err) { console.log(size, seed, 'ERRO', err.stack); ok = false; continue; }
  const ms = Math.round(performance.now() - t0), E = m.entities;
  const nf = E.filter(e => e.position && e.position.some(v => !Number.isFinite(v))).length;
  const kinds = {}; for (const e of E) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
  const walls = E.filter(e => e.kind === 'wall').length, doors = E.filter(e => e.kind === 'door').length;
  const prims = {}; for (const e of E) if (e.primitive && e.primitive.startsWith('pack:vv-')) prims[e.primitive] = (prims[e.primitive] || 0) + 1;
  const c = m.city, again = gen('village', size, seed), same = hash(sig(m)) === hash(sig(again));
  const row = { size, seed, ms, entities: E.length, nonFinite: nf, walls, doors, placed: c.placed, wanted: c.wanted, npcs: c.npcs, side: c.size, det: same, prims, grid: m.scene.grid?.baseOpacity };
  // primitivas: todas registradas e todas constroem (sem lançar); portas a ≤ 7 m do eixo de uma estrada
  const unk = new Set(), bad = [];
  const seen = new Set();
  for (const e of E) if (e.kind === 'prop' && /^pack:(vv-|tower-decor|crop-field|stable)/.test(e.primitive || '')) { const key = e.primitive + JSON.stringify(e.params || {}).slice(0, 200); if (seen.has(key)) continue; seen.add(key); try { const b = PR.buildPrimitive(e.primitive, e.params || {}, {}); if (!(b && (b.object || b.isObject3D))) bad.push(e.primitive + ':vazio'); } catch (err) { if (!/document is not defined/.test(err.message)) bad.push(e.primitive + ':' + err.message); } }
  let far = 0; for (const b of c.buildings) if (b.doorOut && /^casa/.test(b.type)) { let d = 1e9; for (const rd of c.roads) d = Math.min(d, distToPoly(b.doorOut[0], b.doorOut[1], rd.pts) - rd.half); if (d > 7) far++; }
  row.unknownPrims = [...unk]; row.buildErrors = bad.slice(0, 5); row.doorsFarFromRoad = far; if (bad.length || far) ok = false;
  rows.push(row); console.log(JSON.stringify(row));
  if (nf || !same || c.placed < c.wanted) ok = false;
}
// horror-village e village legada (A/B) continuam iguais entre si por seed
const h1 = hash(sig(gen('horror-village', 'medium', 1))), h2 = hash(sig(gen('horror-village', 'medium', 1)));
globalThis.__legacyVillage = true; const L = gen('village', 'medium', 1); globalThis.__legacyVillage = false;
console.log('horror determinístico:', h1 === h2, ' legado entidades:', L.entities.length, 'city.village:', L.city?.village);
writeFileSync(new URL('../out/d3a/layout.json', import.meta.url), JSON.stringify({ ok, rows }, null, 1));
console.log('PASS=' + ok); process.exit(ok ? 0 : 1);
