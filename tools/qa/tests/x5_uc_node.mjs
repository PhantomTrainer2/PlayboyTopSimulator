// V8 (U-C) — geração em Node dos 9 tipos do pacote U-C (mapas 🏠 em 3 tamanhos x sementes, e lotes da cidade com rotação/origem):
// erros, validação (m.validation), luzes pontuais por prédio (e se alguma projeta sombra), entidades dentro do lote, peças uc-* presentes.
// Uso: node tests/x5_uc_node.mjs
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('places/gen.js', root));
await import(new URL('places/foodTypes.js', root));
await import(new URL('build/store24.js', root));
await import(new URL('build/garage.js', root));
await import(new URL('build/cyberGarage.js', root));
const TYPES = ['store24', 'icecream', 'cafe', 'bakery', 'pizzeria', 'fastfood', 'nightclub', 'garage', 'cybergarage'];
const LOTS = ['store24', 'cafe', 'icecream', 'bakery', 'pizzeria', 'fastfood', 'nightclub', 'garage'];
let fail = 0;
const stat = ents => {
  const lights = ents.filter(e => e.kind === 'light'), uc = {};
  for (const e of ents) if (/^pack:uc-/.test(e.primitive || '')) uc[e.primitive.slice(8)] = (uc[e.primitive.slice(8)] || 0) + 1;
  return { n: ents.length, lights: lights.length, shadowLights: lights.filter(l => l.castShadow).length, uc };
};
console.log('== mapas 🏠 ==');
for (const type of TYPES) {
  for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2, 3]) {
    const opts = { size, seed, style: 'modern', ...(type === 'cybergarage' ? { layout: 'cyber' } : {}) };
    let m;
    try { m = G.generateMap(type, opts); } catch (e) { console.log('ERRO', type, size, seed, e.stack?.split('\n').slice(0, 3).join(' | ')); fail++; continue; }
    const st = stat(m.entities), bad = (m.validation || []).length;
    if (st.shadowLights) { console.log('FALHA luz com sombra', type, size, seed, st.shadowLights); fail++; }
    if (size === 'medium' && seed === 1) console.log(type.padEnd(11), 'ents', String(st.n).padStart(5), 'luzes', st.lights, 'validação', bad, 'uc', JSON.stringify(st.uc));
    if (bad) console.log('  validação:', type, size, seed, JSON.stringify((m.validation || []).slice(0, 3)).slice(0, 300));
  }
}
console.log('== lotes da cidade (rotação 37°, origem [100, 50]) ==');
for (const kind of LOTS) {
  for (const seed of [1, 2]) {
    const rot = 37, ox = 100, oz = 50, th = rot * Math.PI / 180;
    let r;
    try { r = G.EXTRA_BUILDINGS[kind]({ style: 'modern', seed, size: 'small', origin: [ox, oz], rotation: rot, baseY: 0, furnish: true, lights: true }); } catch (e) { console.log('ERRO lote', kind, seed, e.stack?.split('\n').slice(0, 3).join(' | ')); fail++; continue; }
    if (!r) { console.log('SEM LOTE', kind); fail++; continue; }
    const [W, D] = r.size, c = Math.cos(th), s = Math.sin(th);
    // inverso de Builder.P: x = (X-ox)c - (Z-oz)s ; z = (X-ox)s + (Z-oz)c  (rotation em graus no Builder)
    let out = 0, worst = '';
    for (const e of r.entities) {
      if (!e.position || ['wall', 'door', 'window'].includes(e.kind)) continue; // parede/porta/janela usam a/b
      const dx = e.position[0] - ox, dz = e.position[2] - oz;
      const rad = rot * Math.PI / 180, cc = Math.cos(rad), ss = Math.sin(rad);
      const lx = dx * cc - dz * ss, lz = dx * ss + dz * cc;
      const maxFront = D / 2 + (kind === 'nightclub' ? 3.6 : 3.2);
      if (Math.abs(lx) > W / 2 + 2.9 || lz > maxFront || lz < -D / 2 - 1.2) { out++; if (!worst) worst = `${e.primitive || e.kind} (${lx.toFixed(1)}, ${lz.toFixed(1)})`; }
    }
    const st = stat(r.entities);
    console.log(kind.padEnd(10), 'seed', seed, 'tam', W + 'x' + D, 'ents', st.n, 'luzes', st.lights, 'sombra', st.shadowLights, out ? `FORA do lote: ${out} (${worst})` : 'dentro do lote');
    if (st.shadowLights) fail++;
  }
}
console.log(fail ? `${fail} falhas` : 'sem erros de geração');
process.exit(fail ? 1 : 0);
