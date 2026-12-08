// V8 (J-B) — mapa onsen em Node (sem navegador): small/medium/large × sementes, contagens, valores finitos, determinismo (sem ids) e o
// estabelecimento 'onsen' (feudal e moderno) intacto. Saída: uma linha por combinação.
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/themes.js', root));
await import(new URL('places/gen.js', root));
await import(new URL('places/onsenMap.js', root));
const E = await import(new URL('build/establishments.js', root));
const SEEDS = (process.env.SEEDS || '1,2').split(',').map(Number), SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const gen = (type, size, seed, extra = {}) => { const w = console.warn; console.warn = () => {}; try { return G.generateMap(type, { size, seed, ...extra }); } finally { console.warn = w; } };
const strip = m => JSON.stringify(m.entities.map(e => { const c = structuredClone(e); delete c.id; if (c.furniture) delete c.furniture.id; if (c.npc) delete c.npc.seed; return c; }));
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
let ok = true;
for (const size of SIZES) for (const seed of SEEDS) {
  let a, b, err = null;
  try { a = gen('onsen', size, seed); b = gen('onsen', size, seed); } catch (e) { err = e; }
  if (err) { console.log(size, seed, 'ERRO', err.stack); ok = false; continue; }
  const kinds = {}; for (const e of a.entities) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
  const prims = {}; for (const e of a.entities) if (e.primitive) prims[e.primitive] = (prims[e.primitive] || 0) + 1;
  const nf = a.entities.filter(e => e.position && e.position.some(v => !Number.isFinite(v))).length;
  const pools = a.entities.filter(e => e.primitive === 'pack:onsen-pool');
  const heat = pools.every(p => p.heat?.power), bathers = a.entities.filter(e => e.furniture?.id), linked = bathers.every(t => pools.some(p => p.id === t.furniture.id));
  const same = hash(strip(a)) === hash(strip(b)), lights = kinds.light || 0;
  const pass = nf === 0 && pools.length >= 5 && heat && linked && same && lights >= 4 && lights <= 8;
  if (!pass) ok = false;
  console.log(pass ? 'PASS' : 'FAIL', size, seed, JSON.stringify({ n: a.entities.length, kinds, pools: pools.length, bathers: bathers.length, lights, nf, same, trees: prims.tree || 0, groves: prims['pack:bamboo-grove'] || 0, fields: prims['pack:flower-field'] || 0, hash: hash(strip(a)) }));
}
for (const layout of ['feudal', 'modern']) {
  const t0 = performance.now(); let r, err = null;
  try { r = E.generateEstablishment('onsen', { size: 'medium', seed: 4, layout }); } catch (e) { err = e; }
  if (err) { console.log('FAIL estab', layout, err.stack); ok = false; continue; }
  const pools = r.entities.filter(e => e.primitive === 'pack:onsen-pool'), trees = r.entities.filter(e => e.primitive === 'tree').length, old = r.entities.filter(e => /^pack:(sakura|bamboo|rock-cluster)$/.test(e.primitive || '')).length;
  const pass = pools.length === 2 && trees > 0 && old === 0 && pools.every(p => p.heat);
  if (!pass) ok = false;
  console.log(pass ? 'PASS' : 'FAIL', 'estab onsen', layout, JSON.stringify({ n: r.entities.length, pools: pools.length, trees, oldPacks: old, variants: pools.map(p => p.params.variant), ms: Math.round(performance.now() - t0) }));
}
console.log(ok ? 'TUDO OK' : 'FALHOU'); process.exit(ok ? 0 : 1);
