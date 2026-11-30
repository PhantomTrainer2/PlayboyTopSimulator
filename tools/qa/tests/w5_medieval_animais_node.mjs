// W5 — animais (cervo, vaca, ovelha, javali, coelho, galinha) nao podem sobrepor decoracao/colisores (validateMap) em Node.
// node tools/qa/tests/w5_medieval_animais_node.mjs [sizes=medium,large] [seeds=1-10]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
const V = await import(new URL('build/validate.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/city.js', root));
await import(new URL('build/themes.js', root));
for (const t of ['medieval', 'themeCity', 'themeFeudal', 'themeWar']) { try { await import(new URL(`build/${t}.js`, root)); } catch (e) { console.warn('skip', t, e.message); } }
const sizes = (process.argv[2] || 'small,medium,large').split(',');
const types = (process.argv[3] || 'medieval-city,village,japan-feudal').split(',');
const ANIMAL = /Cervo|Vaca|Ovelha|Javali|Coelho|Galinha|Cavalo|Lobo|Urso/i;
const res = []; let bad = 0;
for (const type of types) for (const size of sizes) for (let seed = (+process.env.MINSEED || 1); seed <= (+process.env.MAXSEED || 10); seed++) {
  let m; try { m = G.generateMap(type, { size, seed }); } catch (e) { res.push({ type, size, seed, err: e.message }); continue; }
  const v = V.validateMap(m.entities);
  const all = v.errors.filter(e => /sobreposi/.test(e));
  const an = all.filter(e => ANIMAL.test(e));
  if (an.length) bad += an.length;
  res.push({ type, size, seed, n: m.entities.length, overlaps: all.length, animalOverlaps: an.length, ex: (an.length ? an : all).slice(0, 3) });
}
const fails = res.filter(r => r.animalOverlaps || r.overlaps || r.err);
console.log(JSON.stringify({ total: res.length, animalOverlaps: bad, withOverlaps: fails.length, fails }, null, 1));
process.exit(bad ? 1 : 0);
