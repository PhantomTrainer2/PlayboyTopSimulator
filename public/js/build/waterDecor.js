// Água no gerador (pedido 15): o diálogo chama app.water.decorateMap(map, { kind, seed }) do pacote D quando
// existir; sem ele, esta versão simples (dados puros) acrescenta rio, lago, mar, piscinas ou ilha sem cobrir
// as construções (desvia de paredes e objetos com colisão).
import { createEntity } from '../shared/entities.js';
import { makeRng, PACK_FOOTPRINTS as PACK, boundsOf, r3 } from '../engine/generators.js';

export const WATER_KINDS = [['none', 'Nenhuma'], ['river', 'Rio'], ['lake', 'Lago'], ['sea', 'Mar'], ['pool', 'Piscinas'], ['island', 'Ilha (mar em volta)']];

function obstacles(ents) {
  const boxes = [];
  for (const e of ents) {
    if (e.kind === 'wall') { boxes.push({ x0: Math.min(e.a[0], e.b[0]) - 1.2, x1: Math.max(e.a[0], e.b[0]) + 1.2, z0: Math.min(e.a[1], e.b[1]) - 1.2, z1: Math.max(e.a[1], e.b[1]) + 1.2 }); continue; }
    if (e.kind === 'water') { const s = e.size || [3, 3]; boxes.push({ x0: e.position[0] - s[0] / 2, x1: e.position[0] + s[0] / 2, z0: e.position[2] - s[1] / 2, z1: e.position[2] + s[1] / 2 }); continue; }
    if (e.kind !== 'prop' || e.primitive === 'floor' && !e.groupId || e.roof) continue;
    if (e.primitive === 'floor') { const p = e.params || {}; boxes.push({ x0: e.position[0] - (p.w || 1) / 2, x1: e.position[0] + (p.w || 1) / 2, z0: e.position[2] - (p.d || 1) / 2, z1: e.position[2] + (p.d || 1) / 2 }); continue; }
    if (e.collider === 'none' && !/tree|pack:(sakura|bamboo)/.test(e.primitive || '')) continue;
    const m = PACK[String(e.primitive || '').replace(/^pack:/, '')] || [1.2, 1.2];
    const r = Math.max(m[0], m[1]) / 2 + 0.4;
    boxes.push({ x0: e.position[0] - r, x1: e.position[0] + r, z0: e.position[2] - r, z1: e.position[2] + r });
  }
  return boxes;
}
const hits = (b, boxes) => boxes.some(q => b.x0 < q.x1 && b.x1 > q.x0 && b.z0 < q.z1 && b.z1 > q.z0);

/** Acrescenta água ao resultado de generateMap (muta map.entities). */
export function decorateWaterFallback(map, { kind = 'none', seed = 1 } = {}) {
  if (!kind || kind === 'none') return map;
  const R = makeRng(`agua-${seed}-${kind}`);
  const ents = map.entities;
  const b = map.scene?.bounds || boundsOf(ents, 6);
  const minX = b.minX, minZ = b.minZ, S = b.size, maxX = minX + S, maxZ = minZ + S;
  const boxes = obstacles(ents);
  const add = (name, x, z, w, d, extra = {}) => ents.push(createEntity('water', { name, position: [r3(x), 0.05, r3(z)], size: [r3(w), r3(d)], shallowColor: '#3a9bb0', deepColor: '#0b3346', waveHeight: 0.05, waveSpeed: 0.6, ...extra }));
  const spot = (w, d, tries = 400, margin = 2) => {
    for (let k = 0; k < tries; k++) {
      const x = R.range(minX + w / 2 + margin, maxX - w / 2 - margin), z = R.range(minZ + d / 2 + margin, maxZ - d / 2 - margin);
      if (!hits({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 }, boxes)) return [x, z];
    }
    return null;
  };
  if (kind === 'lake') {
    for (const [w, d] of [[14, 10], [11, 8], [8, 6], [6, 5]]) { const s = spot(w, d); if (s) { add('Lago', s[0], s[1], w, d, { depth: 2.5, shallowColor: '#3f8f7a', deepColor: '#0d2f2a', waveHeight: 0.03, waveSpeed: 0.4 }); break; } }
  } else if (kind === 'pool') {
    let n = 0;
    for (let k = 0; k < 3 && n < 2; k++) {
      const s = spot(8, 5);
      if (!s) break;
      add('Piscina', s[0], s[1], 6, 3.2, { depth: 1.6, shallowColor: '#5fd6ea', deepColor: '#1b7fb0', waveHeight: 0.01, waveSpeed: 0.8 });
      ents.push(createEntity('prop', { name: 'Borda da piscina', primitive: 'floor', position: [r3(s[0]), 0.004, r3(s[1])], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', surface: 'stone', params: { w: 7.6, d: 4.8, thickness: 0.04, material: 'tiles' }, noCompanions: true }));
      boxes.push({ x0: s[0] - 4.5, x1: s[0] + 4.5, z0: s[1] - 3, z1: s[1] + 3 });
      n++;
    }
  } else if (kind === 'river') {
    // faixa horizontal (ou vertical) que não cruza construções
    const width = 5;
    let best = null;
    for (const axis of ['x', 'z']) for (let k = 0; k <= 40; k++) {
      const c = (axis === 'x' ? minZ : minX) + 4 + (k / 40) * (S - 8);
      const band = axis === 'x' ? { x0: minX, x1: maxX, z0: c - width / 2 - 1, z1: c + width / 2 + 1 } : { x0: c - width / 2 - 1, x1: c + width / 2 + 1, z0: minZ, z1: maxZ };
      const n = boxes.filter(q => band.x0 < q.x1 && band.x1 > q.x0 && band.z0 < q.z1 && band.z1 > q.z0).length;
      if (!best || n < best.n) best = { n, axis, c };
    }
    const pts = [];
    for (let i = 0; i <= 8; i++) { const t = minX + (i / 8) * S; const w = best.n === 0 ? R.range(-0.8, 0.8) : 0; pts.push(best.axis === 'x' ? [r3(t), r3(best.c + w)] : [r3(best.c + w), r3(minZ + (i / 8) * S)]); }
    add('Rio', best.axis === 'x' ? (minX + maxX) / 2 : best.c, best.axis === 'x' ? best.c : (minZ + maxZ) / 2, best.axis === 'x' ? S : width, best.axis === 'x' ? width : S, { path: pts, width, depth: 2, flowSpeed: 0.6, flowAngle: best.axis === 'x' ? 0 : Math.PI / 2, shallowColor: '#4c8f8a', deepColor: '#12363a' });
  } else if (kind === 'sea') {
    const side = R.pick(['s', 'n', 'e', 'w']);
    const D = 60;
    const pos = { s: [(minX + maxX) / 2, maxZ + D / 2], n: [(minX + maxX) / 2, minZ - D / 2], e: [maxX + D / 2, (minZ + maxZ) / 2], w: [minX - D / 2, (minZ + maxZ) / 2] }[side];
    const size = side === 's' || side === 'n' ? [S + 2 * D, D] : [D, S + 2 * D];
    add('Mar', pos[0], pos[1], size[0], size[1], { depth: 8, waveHeight: 0.25, waveSpeed: 0.9, shallowColor: '#2f8fb0', deepColor: '#06283d' });
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
    const bp = { s: [cx, maxZ - 3, S, 6], n: [cx, minZ + 3, S, 6], e: [maxX - 3, cz, 6, S], w: [minX + 3, cz, 6, S] }[side];
    ents.push(createEntity('prop', { name: 'Praia', primitive: 'floor', position: [r3(bp[0]), 0.004, r3(bp[1])], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', surface: 'sand', params: { w: bp[2], d: bp[3], thickness: 0.04, material: 'sand' }, noCompanions: true }));
  } else if (kind === 'island') {
    const D = 80;
    add('Mar', (minX + maxX) / 2, minZ - D / 2, S + 2 * D, D, { depth: 10, waveHeight: 0.3, waveSpeed: 0.9 });
    add('Mar', (minX + maxX) / 2, maxZ + D / 2, S + 2 * D, D, { depth: 10, waveHeight: 0.3, waveSpeed: 0.9 });
    add('Mar', minX - D / 2, (minZ + maxZ) / 2, D, S, { depth: 10, waveHeight: 0.3, waveSpeed: 0.9 });
    add('Mar', maxX + D / 2, (minZ + maxZ) / 2, D, S, { depth: 10, waveHeight: 0.3, waveSpeed: 0.9 });
  }
  return map;
}
