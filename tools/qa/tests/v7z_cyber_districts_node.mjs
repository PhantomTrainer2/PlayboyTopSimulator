// V7 (Z, item 2 bairros): verificação em Node dos distritos do cyberpunk (sem navegador, sem pixel).
// Determinística, por entidade:
//  A) (informativo) torres altas (>= 110 m) só aparecem em quadras vazias; pode faltar no centro, então não entra no pass.
//  B) cada prédio tem uma só cor de parede externa (groupId).
//  C) as paletas dos bairros são disjuntas e pelo menos 4 bairros aparecem no mapa.
//  D) o bairro corporativo fica mais perto do centro que os bairros de borda (docas, industrial, favela, ruínas).
// node tools/qa/tests/v7z_cyber_districts_node.mjs [semente] [tamanho]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/city.js', root));
await import(new URL('build/themes.js', root));
const TC = await import(new URL('build/themeCity.js', root));
const seed = +(process.argv[2] || 4), size = process.argv[3] || 'large';
globalThis.__cyNoMerge = false;
const m = G.generateMap('cyberpunk', { size, seed, night: true });
const E = m.entities;
const dist = e => Math.hypot(e.position[0], e.position[2]);
const towers = E.filter(e => e.kind === 'prop' && e.primitive === 'pack:cyber-tower' && e.name === 'Arranha-céu' && e.position);
const hi = towers.filter(t => t.params.h >= 110), lo = towers.filter(t => t.params.h <= 40);
const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
const A = { hi: hi.length, lo: lo.length, hiAvgDist: +avg(hi.map(dist)).toFixed(1), loAvgDist: +avg(lo.map(dist)).toFixed(1) };
// prédios: uma parede externa por groupId
const walls = E.filter(e => e.kind === 'wall' && /externa/.test(e.name || '') && e.groupId);
const byG = new Map();
for (const w of walls) { if (!byG.has(w.groupId)) byG.set(w.groupId, { cols: new Set(), x: 0, z: 0, n: 0 }); const b = byG.get(w.groupId); b.cols.add(w.color || ''); b.x += (w.a[0] + w.b[0]) / 2; b.z += (w.a[1] + w.b[1]) / 2; b.n++; }
const multi = [...byG.values()].filter(b => b.cols.size > 1).length;
const B = multi === 0 && byG.size >= 10;
// C: paletas disjuntas e quantas aparecem
const owner = new Map(); let overlapCols = 0;
for (const [name, P] of Object.entries(TC.CY_DISTRICT)) for (const c of P.wall) { if (owner.has(c)) overlapCols++; owner.set(c, name); }
const used = {}; const dOf = {};
for (const b of byG.values()) { const c = [...b.cols][0]; const pal = owner.get(c) || '?'; used[pal] = (used[pal] || 0) + 1; const mx = b.x / b.n, mz = b.z / b.n; (dOf[pal] ||= []).push(Math.hypot(mx, mz)); }
const C = overlapCols === 0 && Object.keys(used).filter(k => k !== '?').length >= 4 && !used['?'];
// D: corporativo mais perto do centro que as bordas
const dm = k => avg(dOf[k] || []);
const edge = [...(dOf.docks || []), ...(dOf.industrial || []), ...(dOf.favela || []), ...(dOf.ruins || [])];
const D = !!dOf.corp && edge.length > 0 && dm('corp') < avg(edge);
const out = { seed, size, n: E.length, towers: towers.length, A, buildings: byG.size, multiColorBuildings: multi, paletteUse: used, corpAvgDist: +dm('corp').toFixed(1), edgeAvgDist: +avg(edge).toFixed(1), checks: { B, C, D } };
out.pass = B && C && D;
console.log(JSON.stringify(out, null, 1));
