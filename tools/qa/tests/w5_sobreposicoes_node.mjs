// W5 — sobreposicoes antigas do validateMap: war (Barricada de estacas x Fogueira de campo) e graveyard (Grade x Caixao).
// war e graveyard, pequeno/medio/grande, sementes 1-10 -> 0 sobreposicoes. Node puro.
// node tools/qa/tests/w5_sobreposicoes_node.mjs [sizes=small,medium,large] [types=war,graveyard]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
const V = await import(new URL('build/validate.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/city.js', root));
await import(new URL('build/themes.js', root));
for (const t of ['medieval', 'themeCity', 'themeFeudal', 'themeWar']) { try { await import(new URL(`build/${t}.js`, root)); } catch (e) { console.warn('skip', t, e.message); } }
const sizes = (process.argv[2] || 'small,medium,large').split(',');
const types = (process.argv[3] || 'war,graveyard').split(',');
const res = []; let bad = 0;
for (const type of types) for (const size of sizes) for (let seed = (+process.env.MINSEED || 1); seed <= (+process.env.MAXSEED || 10); seed++) {
  let m; try { m = G.generateMap(type, { size, seed }); } catch (e) { res.push({ type, size, seed, err: e.message }); bad++; continue; }
  const v = V.validateMap(m.entities);
  const all = v.errors.filter(e => /sobreposi/.test(e));
  bad += all.length;
  if (all.length) res.push({ type, size, seed, n: m.entities.length, overlaps: all.length, ex: all.slice(0, 3) });
}
console.log(JSON.stringify({ combos: types.length * sizes.length * 10, overlaps: bad, fails: res }, null, 1));
process.exit(bad ? 1 : 0);
