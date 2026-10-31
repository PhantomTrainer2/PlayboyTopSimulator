// V5 pacote T2 — geração em Node (sem navegador): tempo, entidades por tipo, monstros/NPCs, validação.
// node tools/qa/tests/v5t2_node.mjs [tipo] [tamanho] [sementes, ex. 1,2,3] [layout]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('dungeonPuzzles', err); }
try { await import(new URL('build/medieval.js', root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('medieval', err); }
const { validateMap } = await import(new URL('build/validate.js', root));
const type = process.argv[2] || 'monster-camp', size = process.argv[3] || 'medium';
const seeds = (process.argv[4] || '1,2,3').split(',').map(Number);
const layout = process.argv[5] || undefined;
for (const seed of seeds) {
  const t0 = performance.now();
  const m = G.generateMap(type, { size, seed, layout });
  const ms = Math.round(performance.now() - t0);
  const kinds = {};
  for (const e of m.entities) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
  const prims = {};
  for (const e of m.entities) if (e.kind === 'prop') prims[e.primitive] = (prims[e.primitive] || 0) + 1;
  const mons = {};
  for (const e of m.entities) if (e.monster) mons[e.monster.id] = (mons[e.monster.id] || 0) + 1;
  let v = null; try { const t1 = performance.now(); v = validateMap(m.entities); v.ms = Math.round(performance.now() - t1); } catch (err) { v = { errors: [String(err)] }; }
  console.log(`${type} ${size} s${seed} ${ms}ms n=${m.entities.length} ${JSON.stringify(kinds)} bounds=${m.scene.bounds.size}`);
  console.log('   monstros', JSON.stringify(mons), 'npcs', m.entities.filter(e => e.npc).length, 'armas', m.entities.filter(e => e.inventory?.items?.some(i => i.data?.dnd)).length);
  if (process.env.PRIMS) console.log('   ', JSON.stringify(prims));
  if (m.puzzles) console.log('   enigmas', JSON.stringify(m.puzzles));
  if (m.city) console.log('   cidade', JSON.stringify(m.city));
  console.log('    valid:', v.errors.length, v.errors.slice(0, 4).map(e => (typeof e === 'string' ? e : JSON.stringify(e)).slice(0, 180)), v.ms + 'ms');
}
