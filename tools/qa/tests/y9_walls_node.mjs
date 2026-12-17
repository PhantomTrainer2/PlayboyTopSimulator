// V9 (1.1a) — análise estática (Node, sem navegador): em cada mapa gerado, quantas paredes que estão no CONTORNO da construção
// (pele externa) o cityLod trata como "interior" por causa do nome, e quantas construções ficam sem índice. Não depende de câmera.
// Uso: node tools/qa/tests/y9_walls_node.mjs   (MAPS=village,city… SIZE=medium SEED=1)
import { writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
for (const f of ['build/establishments.js', 'build/church.js', 'places/gen.js', 'build/dungeonPuzzles.js', 'build/dungeonShell.js', 'build/dungeonModular.js', 'build/city.js', 'build/medievalVillage.js', 'build/medieval.js', 'build/themes.js', 'build/themeCity.js', 'build/themeFeudal.js', 'build/themeWar.js', 'build/warFortress.js', 'build/warMaps.js', 'places/onsenMap.js', 'build/tavern.js', 'build/horror.js', 'build/horrorPsycho.js', 'build/ghostCity.js', 'build/horrorVillageV8.js', 'build/monsterCamp.js']) {
  try { await import(new URL(f, root)); } catch (err) { console.warn('[sem]', f, String(err.message).slice(0, 120)); }
}
const MAPS = (process.env.MAPS || 'village,city,medieval-city,hospital,mall,dungeon,dungeon-modular,japan-feudal,cyberpunk,japan-modern,onsen,war,war-fortress,puzzle-dungeon,church,school,tavern,horror,horror-village,horror-city').split(',');
const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 1);
const distSeg = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)); return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]); };
/** O ponto vê o infinito em alguma direção, sem cruzar outra parede do mesmo grupo e mesmo andar? (pele externa de verdade, mesmo em planta em L) */
export function outerFaces(wall, walls) {
  const mx = (wall.a[0] + wall.b[0]) / 2, mz = (wall.a[1] + wall.b[1]) / 2, dx = wall.b[0] - wall.a[0], dz = wall.b[1] - wall.a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
  for (const s of [1, -1]) {
    let free = 0;
    for (const off of [-0.6, -0.25, 0, 0.25, 0.6]) {
      const d = [nx * s + dx / l * off, nz * s + dz / l * off];
      let hit = false;
      for (const w of walls) {
        if (w === wall) continue;
        const ex = w.b[0] - w.a[0], ez = w.b[1] - w.a[1], den = d[0] * ez - d[1] * ex;
        if (Math.abs(den) < 1e-9) continue;
        const qx = w.a[0] - mx, qz = w.a[1] - mz, t = (qx * ez - qz * ex) / den, u = (qx * d[1] - qz * d[0]) / den;
        if (t > 0.05 && u >= -0.001 && u <= 1.001) { hit = true; break; }
      }
      if (!hit) free++;
    }
    if (free >= 3) return true;
  }
  return false;
}
const rows = [];
for (const type of MAPS) {
  let m; const w0 = console.warn; console.warn = () => { };
  try { m = G.generateMap(type, { size: SIZE, seed: SEED, ...(type === 'hospital' || type === 'mall' ? { style: 'modern' } : {}) }); } catch (err) { console.warn = w0; console.log(type, 'ERRO', String(err.message).slice(0, 160)); continue; }
  console.warn = w0;
  const E = m.entities, roofs = new Map();
  for (const e of E) if (e.groupId && e.roof && e.footprint) roofs.set(e.groupId, e);
  const walls = E.filter(e => e.kind === 'wall' && e.render !== false);
  const inG = walls.filter(e => e.groupId && roofs.has(e.groupId));
  const bad = [], names = {}, byG = new Map();
  for (const e of inG) { const k = e.groupId + '|' + Math.round((e.bottom || 0) * 2); if (!byG.has(k)) byG.set(k, []); byG.get(k).push(e); }
  for (const e of inG) {
    if (e.name === 'Parede externa') continue;
    if (outerFaces(e, byG.get(e.groupId + '|' + Math.round((e.bottom || 0) * 2)))) { bad.push(e); const n = `${e.name || '(sem nome)'}`; names[n] = (names[n] || 0) + 1; }
  }
  const row = { type, ents: E.length, walls: walls.length, inGroups: inG.length, named: inG.filter(e => e.name === 'Parede externa').length, outerAsInner: bad.length, groupsHit: new Set(bad.map(e => e.groupId)).size, groups: roofs.size, names };
  rows.push(row); console.log(JSON.stringify(row));
}
mkdirSync(new URL('../out/y9/', import.meta.url), { recursive: true });
writeFileSync(new URL('../out/y9/walls_node.json', import.meta.url), JSON.stringify(rows, null, 1));
