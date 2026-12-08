// V8 (U-B) — geração em Node: quantos props de teto / interior falso e tamanho dos params, por tamanho de cidade.
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/city.js', root));
const size = process.argv[2] || 'medium';
for (const seed of [1, 2, 3]) {
  const m = G.generateMap('city', { size, seed });
  const rt = m.entities.filter(e => e.primitive === 'pack:bld-rooftop'), fi = m.entities.filter(e => e.primitive === 'pack:bld-fakeint');
  const bytes = x => JSON.stringify(x.params).length;
  console.log(`seed ${seed} ents=${m.entities.length} rooftop=${rt.length} (${rt.reduce((a, e) => a + (e.params.items?.length || 0), 0)} itens, ${rt.reduce((a, e) => a + bytes(e), 0)}B) fakeint=${fi.length} (${fi.reduce((a, e) => a + e.params.cards.length, 0)} cartões, ${fi.reduce((a, e) => a + bytes(e), 0)}B)`);
}
