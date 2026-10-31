// V5 pacote T1 — geração em Node (sem navegador): tempo, entidades, construções pedidas × colocadas, NPCs, validação.
// node tools/qa/tests/v5t_node.mjs [tipo] [tamanho] [sementes, ex. 1,2,3] [layout]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/city.js', root));
const { validateMap } = await import(new URL('build/validate.js', root));
const type = process.argv[2] || 'city', size = process.argv[3] || 'large';
const seeds = (process.argv[4] || '1,2,3').split(',').map(Number);
const layout = process.argv[5] || undefined;
for (const seed of seeds) {
  const t0 = performance.now();
  const m = G.generateMap(type, { size, seed, layout, night: false });
  const ms = Math.round(performance.now() - t0);
  const kinds = {};
  for (const e of m.entities) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
  let v = null; try { const t1 = performance.now(); v = validateMap(m.entities); v.ms = Math.round(performance.now() - t1); } catch (err) { v = { errors: [String(err)] }; }
  const props = m.entities.filter(e => e.kind === 'prop');
  const veh = props.filter(e => String(e.primitive).startsWith('veh:')).length;
  const talk = m.entities.filter(e => e.social?.k === 'talk').length, sit = m.entities.filter(e => e.kind === 'token' && e.pose === 'sit').length;
  console.log(`${type} ${size} s${seed} ${ms}ms n=${m.entities.length} ${JSON.stringify(kinds)} veh=${veh} talk=${talk} sit=${sit} bounds=${m.scene.bounds.size}`);
  console.log('   ', JSON.stringify(m.city || {}), 'valid:', v.errors.length, v.errors.slice(0, 3).map(e => (typeof e === 'string' ? e : JSON.stringify(e)).slice(0, 160)), v.ms + 'ms');
}
