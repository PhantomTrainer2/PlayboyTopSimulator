// V5 pacote X — gerador a partir do desenho em Node (sem navegador): tempo × gerador da vila/cidade, entidades,
// construções nas zonas, cômodos → paredes/portas/mobília, água/estrada seguindo o desenho, validação (validateMap).
// node tools/qa/tests/v5x_node.mjs [medieval|modern] [sementes, ex. 1,2,3]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/city.js', root));
const X = await import(new URL('build/fromDrawing.js', root));
const D = await import(new URL('build/drawingData.js', root));
const { validateMap } = await import(new URL('build/validate.js', root));
const style = process.argv[2] || 'medieval';
const seeds = (process.argv[3] || '1,2,3').split(',').map(Number);

/** Desenho de teste (o mesmo do teste no navegador): estrada em curva, rio cruzando, lago, praça, 3 zonas de casa,
 *  1 loja, 1 floresta, construção de 3 cômodos (retângulo) e uma em L, pontos e relevo. */
export function sampleDrawing(style = 'medieval', seed = 1) {
  const d = D.emptyDrawing({ size: 120, style, seed });
  const curve = []; for (let k = 0; k <= 24; k++) { const x = -55 + k * (110 / 24); curve.push([x, Math.sin(x / 18) * 14]); }
  d.roads.push({ id: 'r1', kind: style === 'modern' ? 'street' : 'dirt', width: style === 'modern' ? 7 : 4, pts: D.cleanStroke(curve) });
  const river = []; for (let k = 0; k <= 20; k++) { const z = -58 + k * (116 / 20); river.push([28 + Math.sin(z / 15) * 6, z]); }
  d.waters.push({ id: 'w1', kind: 'river', width: 7, pts: D.cleanStroke(river) });
  d.waters.push({ id: 'w2', kind: 'lake', cx: -35, cz: -38, rx: 9, rz: 6, rot: 0.3 });
  const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  d.zones.push({ id: 'zp', type: 'plaza', pts: rect(-8, 8, 12, 24) });
  d.zones.push({ id: 'zh1', type: 'house', pts: rect(-50, 14, -28, 34) });
  d.zones.push({ id: 'zh2', type: 'house', pts: rect(-24, -30, -6, -10) });
  d.zones.push({ id: 'zh3', type: 'house', pts: [[0, -30], [18, -32], [20, -14], [2, -10]] });
  d.zones.push({ id: 'zs', type: 'shop', est: 'restaurant', pts: rect(-50, -14, -30, 4) });
  d.zones.push({ id: 'zf', type: 'forest', pts: [[38, -55], [58, -55], [58, 0], [42, -5]] });
  d.buildings.push({ id: 'b1', rooms: [{ x0: 39, z0: 20, x1: 46.5, z1: 26, type: 'living' }, { x0: 46.5, z0: 20, x1: 51, z1: 26, type: 'kitchen' }, { x0: 39, z0: 26, x1: 51, z1: 30.5, type: 'bedroom' }] });
  d.buildings.push({ id: 'b2', rooms: [{ x0: 38, z0: 38, x1: 46, z1: 44, type: 'hall' }, { x0: 46, z0: 38, x1: 52, z1: 44, type: 'kitchen' }, { x0: 38, z0: 44, x1: 43, z1: 52, type: 'bedroom' }] });
  d.points.push({ id: 'p1', type: 'campfire', x: -14, z: 40, rot: 0 }, { id: 'p2', type: 'monster', monster: 'goblin', x: 50, z: -20, rot: 90 }, { id: 'p3', type: 'chest', x: 52, z: -22, rot: 0 }, { id: 'p4', type: 'npc', x: 0, z: 5, rot: 0, name: 'Guarda' });
  d.relief.push({ id: 'h1', mode: 'raise', radius: 8, height: 2.5, pts: [[-45, 48]] });
  return d;
}

const inRect = (x, z, r, m = 0) => x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;
if (process.argv[1] && process.argv[1].endsWith('v5x_node.mjs')) {
  let allOk = true;
  for (const seed of seeds) {
    const d = sampleDrawing(style, seed);
    const t0 = performance.now();
    const m = X.generateFromDrawing(d);
    const ms = Math.round(performance.now() - t0);
    const t1 = performance.now();
    const ref = G.generateMap(style === 'modern' ? 'city' : 'village', { size: 'medium', seed });
    const refMs = Math.round(performance.now() - t1);
    const kinds = {}; for (const e of m.entities) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
    let v = null; try { v = validateMap(m.entities); } catch (err) { v = { errors: [String(err)] }; }
    // construções nas zonas
    const ents = m.entities;
    const byGroup = new Map(); for (const e of ents) if (e.groupId && e.kind === 'wall') { const b = byGroup.get(e.groupId) || { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }; for (const p of [e.a, e.b]) { b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]); b.z0 = Math.min(b.z0, p[1]); b.z1 = Math.max(b.z1, p[1]); } byGroup.set(e.groupId, b); }
    const zoneChk = m.report.zones.filter(z => z.type === 'house' || z.type === 'shop').map(z => {
      const poly = d.zones.find(q => q.id === z.id).pts;
      const ins = z.groups.map(g => { const b = byGroup.get(g); if (!b) return false; const c = [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]; return D.pointInPoly(c[0], c[1], poly); });
      return { id: z.id, placed: z.placed, wanted: z.wanted, inside: ins.filter(Boolean).length };
    });
    // estrada pintada segue o desenho: o traço do terreno tem os mesmos pontos
    const terr = ents.find(e => e.kind === 'terrain');
    const roadOp = terr.ops.find(op => op.mode === 'paint' && (op.layer === 'dirt' || op.layer === 'stone') && op.points.length === d.roads[0].pts.length);
    const river = ents.find(e => e.kind === 'water' && e.path);
    const lake = ents.find(e => e.kind === 'water' && e.round);
    const riverOk = river && d.waters[0].pts.every((p, i) => Math.hypot(p[0] - river.path[i][0], p[1] - river.path[i][1]) < 0.02);
    const lakeOk = lake && Math.hypot(lake.position[0] + 35, lake.position[2] + 38) < 0.01 && Math.abs(lake.size[0] - 18) < 0.01;
    // cômodos → paredes, portas, mobília
    const bchk = m.report.buildings.map(b => {
      const g = ents.filter(e => e.groupId === b.groupId);
      const rooms = d.buildings.find(q => q.id === b.id).rooms;
      const furnPerRoom = rooms.map(r => g.filter(e => e.kind === 'prop' && String(e.primitive).startsWith('pack:') && inRect(e.position[0], e.position[2], r, -0.05)).length);
      const inner = g.filter(e => e.kind === 'door' && e.name === 'Porta interna').length;
      return { id: b.id, rect: b.rectangular, walls: b.walls, doors: b.doors, inner, windows: b.windows, furn: furnPerRoom, roofs: g.filter(e => e.roof).length, unreachable: b.unreachable };
    });
    const bridges = ents.filter(e => e.primitive === 'water:bridge').length;
    const ok = m.report.zones.every(z => z.placed > 0) && zoneChk.every(z => z.inside === z.placed) && !!roadOp && riverOk && lakeOk && bchk.every(b => b.inner >= 2 && b.furn.every(n => n > 0) && b.roofs > 0) && bridges >= 1 && !v.errors.length;
    allOk &&= ok;
    console.log(`${style} s${seed} desenho ${ms} ms × ${style === 'modern' ? 'cidade' : 'vila'} média ${refMs} ms · n=${ents.length} (ref ${ref.entities.length}) ${JSON.stringify(kinds)}`);
    console.log('   zonas', JSON.stringify(zoneChk), 'auto', JSON.stringify(m.report.auto), 'npcs', m.report.npcs, 'árvores', m.report.trees, 'pontes', bridges);
    console.log('   cômodos', JSON.stringify(bchk), 'estrada', !!roadOp, 'rio', riverOk, 'lago', lakeOk, 'avisos', JSON.stringify(m.report.warnings));
    console.log('   validação', v.errors.length, v.errors.slice(0, 4).map(e => (typeof e === 'string' ? e : JSON.stringify(e)).slice(0, 200)), ok ? 'OK' : 'FALHOU');
  }
  // todos os tipos de zona, mar, pântano, todos os pontos, rua de cidade, terror e noite — sem erro e tudo colocado
  for (const [st2, horror] of [['medieval', true], ['modern', false]]) {
    const d = D.emptyDrawing({ size: 200, style: st2, seed: 9 });
    d.horror = horror; d.night = !horror;
    const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    d.roads.push({ kind: 'street', width: 8, pts: [[-95, 0], [0, 2], [95, 0]] }, { kind: 'stone', width: 4, pts: [[0, -95], [0, 95]] });
    d.waters.push({ kind: 'sea', x0: 60, z0: -100, x1: 100, z1: 100 }, { kind: 'swamp', cx: -70, cz: 70, rx: 10, rz: 7, rot: 0 }, { kind: 'river', width: 6, pts: [[-100, -60], [-40, -50], [20, -70], [58, -60]] });
    const types = ['field', 'farm', 'cemetery', 'camp', 'horror', 'dungeon', 'plaza', 'forest'];
    types.forEach((t, i) => { const x = -90 + (i % 4) * 36, z = i < 4 ? 8 : 36; d.zones.push({ type: t, pts: rect(x, z, x + 32, z + 26), ...(t === 'plaza' ? { variant: 'park' } : {}), ...(t === 'field' ? { variant: 'pasture' } : {}) }); });
    d.zones.push({ type: 'shop', est: st2 === 'modern' ? 'mall' : 'church', pts: rect(-90, -40, -40, -8) });
    d.zones.push({ type: 'house', house: 'mansion', count: 1, pts: rect(-30, -40, 0, -10) });
    Object.keys(D.POINT_TYPES).forEach((t, i) => d.points.push({ type: t, x: 10 + i * 3, z: -20, rot: i * 30, ...(t === 'monster' ? { monster: 'zumbi' } : {}) }));
    d.points.push({ type: 'bridge', x: -40, z: -50, rot: 0 });
    d.buildings.push({ rooms: [{ x0: 20, z0: 60, x1: 26, z1: 66, type: 'tavern' }, { x0: 26, z0: 60, x1: 30.5, z1: 63, type: 'storage' }, { x0: 20, z0: 66, x1: 24.5, z1: 72, type: 'bedroom' }], style: 'medieval', roof: 'hip' });
    d.relief.push({ mode: 'lower', radius: 6, height: 1.5, pts: [[-60, 80], [-40, 85]] });
    const t0 = performance.now();
    let m, err = null; try { m = X.generateFromDrawing(d); } catch (e) { err = e; }
    if (err) { console.log('todos', st2, 'ERRO', err.stack); allOk = false; continue; }
    const v = validateMap(m.entities);
    const placed = m.report.zones.map(z => `${z.type}:${z.placed}/${z.wanted}`).join(' ');
    const good = m.report.zones.every(z => z.placed > 0) && m.report.points === Object.keys(D.POINT_TYPES).length + 1 && m.report.buildings[0]?.rectangular === false && m.report.seas === 1 && m.report.lakes === 1;
    allOk &&= good;
    console.log(`todos ${st2}${horror ? ' terror' : ''} ${Math.round(performance.now() - t0)} ms n=${m.entities.length} ${placed} pontos ${m.report.points} pontes ${m.report.bridges} avisos ${JSON.stringify(m.report.warnings)} validação ${v.errors.length} ${good ? "OK" : "FALHOU"}`, v.errors.slice(0, 6).map(e => (typeof e === "string" ? e : JSON.stringify(e)).slice(0, 220)));
  }
  console.log(allOk ? 'pass' : 'FAIL');
}
