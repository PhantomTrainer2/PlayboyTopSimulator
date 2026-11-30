// W5 item 3: quadras escuras no topo do mapa cyberpunk? Conta entidades (total, fachadas, luzes) por faixa de z e x (Node, sem navegador).
// node tools/qa/tests/w5_cyber_bordas_node.mjs [size] [seed]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/city.js', root));
await import(new URL('build/themes.js', root));
await import(new URL('build/themeCity.js', root));
const size = process.argv[2] || 'medium', seed = +(process.argv[3] || 1);
const m = G.generateMap('cyberpunk', { size, seed, night: true });
const B = m.scene.bounds;
console.log('bounds', B, 'n', m.entities.length, 'city', JSON.stringify({ ...m.city, buildings: undefined, lots: undefined }).slice(0, 400));
const band = 30, nb = Math.ceil(B.size / band);
const kinds = ['all', 'light', 'facade', 'tower', 'sign'];
for (const axis of [2, 0]) {
  const rows = Array.from({ length: nb }, () => ({ all: 0, light: 0, facade: 0, tower: 0, sign: 0, glow: 0 }));
  for (const e of m.entities) {
    if (!e.position) continue;
    const v = e.position[axis] - (axis === 2 ? B.minZ : B.minX); const k = Math.floor(v / band); if (k < 0 || k >= nb) continue;
    const r = rows[k]; r.all++;
    if (e.kind === 'light') r.light++;
    if (e.primitive === 'pack:cyber-facade') r.facade++;
    if (e.primitive === 'pack:cyber-tower') r.tower++;
    if (/neon|sign|letreiro|holo/i.test((e.primitive || '') + (e.name || ''))) r.sign++;
  }
  console.log(axis === 2 ? 'faixas de z (norte = menor z, primeira linha)' : 'faixas de x');
  rows.forEach((r, k) => console.log(String(Math.round((axis === 2 ? B.minZ : B.minX) + k * band)).padStart(5), JSON.stringify(r)));
}
