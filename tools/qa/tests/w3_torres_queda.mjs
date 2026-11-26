// V8 W3 (diagnóstico torres, Node): para a torre k (ordem das portas, como no C5), lista as entidades perto do
// caminho entrada -> hall -> pé da escada (raio 1,2 m), com tipo, nome, nível, y e footprint. Mostra o que
// fica no caminho e onde não há piso/escada registrados. Env: SEED (3), SIZE (medium), K (0).
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch (err) { }
await import(new URL('build/city.js', root));
await import(new URL('build/medieval.js', root));
const SEED = Number(process.env.SEED || 3), SIZE = process.env.SIZE || 'medium', K = Number(process.env.K || 0);
const m = G.generateMap('medieval-city', { size: SIZE, seed: SEED });
const ents = m.entities;
const doors = ents.filter(e => e.kind === 'door' && /^Porta da (torre|prisão)$/.test(e.name || ''));
const d = doors[K]; const same = ents.filter(e => e.groupId === d.groupId);
const roof = same.find(e => e.roof && e.footprint); const f = roof.footprint, C = [(f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2];
const a = d.a, b = d.b, M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
let nx = -(b[1] - a[1]), nz = (b[0] - a[0]); const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
if (nx * (M[0] - C[0]) + nz * (M[1] - C[1]) < 0) { nx = -nx; nz = -nz; }
const S = [M[0] + nx * 2.5, M[1] + nz * 2.5], inside = [M[0] - nx * 1.2, M[1] - nz * 1.2];
const stairs = same.filter(e => e.stairs).sort((x, y) => x.stairs.fromLevel - y.stairs.fromLevel);
console.log('torre', d.groupId, 'footprint', JSON.stringify([f.minX, f.maxX, f.minZ, f.maxZ].map(v => +v.toFixed(2))));
console.log('S', S.map(v => +v.toFixed(2)), 'M', M.map(v => +v.toFixed(2)), 'inside', inside.map(v => +v.toFixed(2)));
for (const s of stairs) console.log('escada fromLevel', s.stairs.fromLevel, 'bottom', s.stairs.bottom.map(v => +v.toFixed(2)), 'top', s.stairs.top.map(v => +v.toFixed(2)), 'name', s.name);
const dSeg = (p, a2, b2) => { const vx = b2[0] - a2[0], vz = b2[1] - a2[1], L2 = vx * vx + vz * vz || 1; let t = ((p[0] - a2[0]) * vx + (p[1] - a2[1]) * vz) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a2[0] - t * vx, p[1] - a2[1] - t * vz); };
const path = [[S, M], [M, inside]]; let cur = inside;
for (const s of stairs) { path.push([cur, [s.stairs.bottom[0], s.stairs.bottom[2]]]); cur = [s.stairs.top[0], s.stairs.top[2]]; }
const near = ents.filter(e => e !== d && e.position && e.groupId !== d.groupId || (e.groupId === d.groupId && e.position))
  .filter(e => e.position && path.some(([p, q]) => dSeg([e.position[0], e.position[2]], p, q) < 1.2));
const rows = near.map(e => ({ kind: e.kind, prim: e.primitive, name: e.name, lvl: e.level ?? 0, pos: e.position.map(v => +v.toFixed(2)), grp: e.groupId === d.groupId ? 'mesma' : 'outra', fp: e.footprint ? [e.footprint.minX, e.footprint.maxX, e.footprint.minZ, e.footprint.maxZ].map(v => +v.toFixed(2)) : null, interact: e.interact?.type || null, floorish: /Piso|Escada|piso|floor/i.test(e.name || e.kind || '') }));
for (const r of rows) console.log(JSON.stringify(r));
// inventário do grupo (kind|primitive|nome|nível) e chão: groupId muda a cada geração, por isso usa o grupo do K
const inv = {}; for (const e of same) { const k = `${e.kind}|${e.primitive || ''}|${e.name || ''}|L${e.level ?? 0}`; inv[k] = (inv[k] || 0) + 1; }
console.log('inventario grupo', JSON.stringify(inv, null, 1));
for (const e of same.filter(e => e.interact?.type === 'chest')) console.log('baú', e.name, 'pos', e.position.map(v => +v.toFixed(2)));
for (const e of same.filter(e => e.primitive === 'floor' || /Piso|Escada|piso/.test(e.name || ''))) console.log('chao', JSON.stringify({ n: e.name, lvl: e.level, pos: e.position?.map(v => +v.toFixed(2)), rot: e.rotation, params: e.params, keys: Object.keys(e).join(',') }));
