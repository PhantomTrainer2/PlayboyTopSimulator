// W5 (cyber, periferia): brilhos por quadra da borda (docks/industrial/favela/ruins), em Node. Compara COM e SEM o brilho novo
// (flag globalThis.__cyNoEdgeGlow) e confere: minimo por quadra >= 6, entidades finais (+<=5%), determinismo e que o RESTO do mapa nao muda.
// node tools/qa/tests/w5_cyber_periferia_node.mjs [sizes=small,medium,large] [seeds=1,2,3]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/city.js', root));
await import(new URL('build/themes.js', root));
await import(new URL('build/themeCity.js', root));
const sizes = (process.argv[2] || 'small,medium,large').split(','), seeds = (process.argv[3] || '1,2,3').split(',').map(Number);
const EDGE = ['docks', 'industrial', 'favela', 'ruins'];
const GL = /cy-hydro|cy-chimney|cy-crane|cy-antenna|cy-heli|cy-shack|campfire|neon-anim|cyber-facade/;
const gen = (size, seed, off) => { globalThis.__cyNoEdgeGlow = off; const m = G.generateMap('cyberpunk', { size, seed, night: true }); delete globalThis.__cyNoEdgeGlow; return m; };
// recontagem independente: itens do pack cy-blockfx + pecas de brilho dentro do retangulo da quadra
const count = (m, box) => {
  const [x0, z0, x1, z1] = box, inb = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1; let c = 0;
  for (const e of m.entities) {
    if (e.primitive === 'pack:cy-blockfx') { const it = e.params.items; for (let i = 0; i < it.length; i += 8) if (inb(it[i], it[i + 2])) c++; }
    else if (e.position && GL.test(e.primitive || '') && inb(e.position[0], e.position[2])) c++;
  }
  return c;
};
// ids/groupId sao sorteados a cada geracao (uid): fora da comparacao
const NOID = (k, v) => (k === 'id' || k === 'groupId' ? undefined : v);
const J = (list) => JSON.stringify(list, NOID).replace(/"[a-z0-9]{16,20}"/g, '"#"').replace(/m[a-z0-9]{14,17}/g, '#'); // ids sorteados (uid) tambem aparecem em links/social/circuitos
const strip = m => J(m.entities.filter(e => e.primitive !== 'pack:cy-blockfx' && !/neon-anim/.test(e.primitive || '')));
let bad = 0; const rows = [];
for (const size of sizes) for (const seed of seeds) {
  const A = gen(size, seed, true), Bm = gen(size, seed, false), B2 = gen(size, seed, false);
  const edge = (m) => m.city.lots.filter(l => EDGE.includes(l.region));
  const ea = edge(A), eb = edge(Bm);
  const ca = ea.map(l => count(A, l.box)), cb = eb.map(l => count(Bm, l.box));
  const fx = m => m.entities.filter(e => e.primitive === 'pack:cy-blockfx').reduce((s, e) => s + e.params.items.length / 8, 0);
  const row = {
    size, seed, quadras: eb.length, minAntes: Math.min(...ca), mediaAntes: +(ca.reduce((a, b) => a + b, 0) / ca.length).toFixed(1), minDepois: Math.min(...cb), mediaDepois: +(cb.reduce((a, b) => a + b, 0) / cb.length).toFixed(1),
    minRelatorio: Math.min(...eb.map(l => l.glow)), ents: [A.entities.length, Bm.entities.length], pct: +((Bm.entities.length / A.entities.length - 1) * 100).toFixed(2),
    fxItems: [fx(A), fx(Bm)], restoIgual: strip(A) === strip(Bm), deterministico: J(Bm.entities) === J(B2.entities),
  };
  if (row.minDepois < 6 || row.pct > 5 || !row.restoIgual || !row.deterministico) bad++;
  rows.push(row);
}
for (const r of rows) console.log(JSON.stringify(r));
console.log(bad ? 'FALHOU ' + bad : 'OK');
process.exit(bad ? 1 : 0);
