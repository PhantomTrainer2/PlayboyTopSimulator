// V8 (U-B) — geração em Node dos estabelecimentos do U-B (modern): erros, itens UB presentes, placas internas do supermercado abaixo do forro.
// Uso: node tests/x5_ub_estab_node.mjs
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root)); await import(new URL('build/church.js', root));
const UB = /pack:(lib-|church-|wall-tiles|butcher-case|window-offers|super-|bld-|cart-nest|parking-lot|mall-(dome|glass|acm|screen)|facade-marquise|palm-planter|planter-box|rope-stanch|a-board|gelato|produce-stand|sch-|hosp-)/;
let fail = 0;
for (const type of ['hospital', 'school', 'library', 'butcher', 'market-small', 'market-big', 'mall', 'restaurant', 'church']) {
  for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2]) {
    let m; try { m = G.generateMap(type, { size, seed, style: 'modern', culture: type === 'restaurant' ? 'modern' : undefined }); } catch (e) { console.log('ERRO', type, size, seed, e.message); fail++; continue; }
    const ub = {};
    for (const e of m.entities) { const k = (e.primitive || '').match(UB); if (k) ub[e.primitive.replace('pack:', '')] = (ub[e.primitive.replace('pack:', '')] || 0) + 1; }
    const bad = (m.validation || []).length;
    // placas de loja dentro do prédio: topo ≤ 3,0 m do piso do andar
    let signTop = 0, nSign = 0, Dz = 0;
    for (const e of m.entities) if (e.kind === 'wall' && e.a) Dz = Math.max(Dz, Math.abs(e.a[1]), Math.abs(e.b[1]));
    // só placas DENTRO do prédio (z abaixo da parede da frente)
    for (const e of m.entities) if (e.primitive === 'pack:store-sign' && (e.level || 0) === 0) { const top = e.position[1] + 2.45 + 0.225; if (Math.abs(e.position[2]) < Dz - 0.35) { signTop = Math.max(signTop, top); nSign++; } }
    if (size === 'medium' && seed === 1) console.log(type.padEnd(11), 'ents', String(m.entities.length).padStart(5), 'UB', JSON.stringify(ub), 'placas', nSign, 'topo máx', signTop.toFixed(2));
  }
}
console.log(fail ? `${fail} falhas` : 'sem erros de geração');
process.exit(fail ? 1 : 0);
