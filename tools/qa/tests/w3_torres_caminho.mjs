// V8 W3 (diagnóstico torres): Node, sem navegador. Para cada torre de muralha (grupo 'torre-...' com porta
// 'Porta da torre' e escada), mede a distância de cada baú ao caminho entrada -> hall -> pé da escada -> topo.
// Env: SEED (padrão 3), SIZE (padrão medium).
import { mkdirSync } from 'node:fs';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch (err) { }
await import(new URL('build/city.js', root));
await import(new URL('build/medieval.js', root));
const SEED = Number(process.env.SEED || 3), SIZE = process.env.SIZE || 'medium';
const m = G.generateMap('medieval-city', { size: SIZE, seed: SEED });
const ents = m.entities;
const doors = ents.filter(e => e.kind === 'door' && /^Porta da (torre|prisão)$/.test(e.name || ''));
// distância ponto-segmento no plano XZ
const dSeg = (p, a, b) => { const vx = b[0] - a[0], vz = b[1] - a[1], L2 = vx * vx + vz * vz || 1; let t = ((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vz); };
const rows = [];
for (const d of doors) {
  const same = ents.filter(e => e.groupId === d.groupId);
  const roof = same.find(e => e.roof && e.footprint); if (!roof) continue;
  const f = roof.footprint, C = [(f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2];
  const a = d.a, b = d.b, M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  let nx = -(b[1] - a[1]), nz = (b[0] - a[0]); const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
  if (nx * (M[0] - C[0]) + nz * (M[1] - C[1]) < 0) { nx = -nx; nz = -nz; }
  const S = [M[0] + nx * 2.5, M[1] + nz * 2.5], inside = [M[0] - nx * 1.2, M[1] - nz * 1.2];
  const stairs = same.filter(e => e.stairs).sort((x, y) => x.stairs.fromLevel - y.stairs.fromLevel);
  const segs = [['entrada', [S, M]], ['entrada2', [M, inside]]];
  let cur = inside;
  stairs.forEach((s, i) => { const bt = s.stairs.bottom, tp = s.stairs.top; segs.push(['hall' + i, [cur, [bt[0], bt[2]]]]); segs.push(['subida' + i, [[bt[0], bt[2]], [tp[0], tp[2]]]]); cur = [tp[0], tp[2]]; });
  const chests = same.filter(e => e.interact?.type === 'chest');
  for (const c of chests) {
    const p = [c.position[0], c.position[2]];
    let best = null;
    for (const [nm, s] of segs) { const dd = dSeg(p, s[0], s[1]); if (!best || dd < best.d) best = { seg: nm, d: +dd.toFixed(2) }; }
    rows.push({ torre: d.groupId, chest: c.name, x: +p[0].toFixed(2), z: +p[1].toFixed(2), level: c.level ?? 0, perto: best.seg, dist: best.d, pisoEscadas: stairs.length, footprint: [+f.minX.toFixed(2), +f.maxX.toFixed(2), +f.minZ.toFixed(2), +f.maxZ.toFixed(2)] });
  }
}
console.log(`semente ${SEED}: torres com porta ${doors.length}, baús em torres ${rows.length}`);
const near = rows.filter(r => r.dist < 1.0);
console.log(`baús a menos de 1,0 m do caminho: ${near.length}`);
for (const r of rows.sort((a, b) => a.dist - b.dist).slice(0, 25)) console.log(JSON.stringify(r));
