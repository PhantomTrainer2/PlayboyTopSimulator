// V8 (D1, 5.1a) — TETOS REAIS e anti-burla das masmorras (utilidades comuns, só cliente: usa three).
//   - Primitiva 'dungeon-ceiling' ("Teto da masmorra"): lâminas de pedra voltadas PARA BAIXO (FrontSide): vistas de dentro
//     (3ª pessoa) e invisíveis de cima (câmera do tabuleiro) — o mapa continua legível e clicável. Uma malha só por peça.
//   - O teto fica rente ao topo das paredes (sem fresta): `actions/climb.js` (ceilingAt) já trata "teto/ceiling" como
//     sólido, então ninguém sobe por parede, caixote ou pilar para fora do mapa. Paredes ganham `climb:false`.
//     (collider 'none' de propósito: uma caixa do tamanho da sala fecharia as portas para quem ignora altura.)
//   - roofDungeon(saída do gerador, opções) acrescenta tetos aos pisos "Piso…" e sela as paredes; vale para QUALQUER
//     gerador de masmorra (nova, de enigmas, antiga, catacumbas).
//   - 'dungeon' (a masmorra antiga) é registrada de novo aqui com teto. generators.js não exporta genDungeon e
//     registerMapType não devolve o anterior, então o corpo foi COPIADO ao pé do arquivo (genDungeonLegacy), idêntico
//     ao original (mesma semente → mesmo mapa). As catacumbas (build/city.js) chamam generateMap('dungeon') e herdam o teto.
//   - V9 (5.10): mapas novos saem com pedra úmida ('stone-wet') e com corredores e salas preenchidos (fillDungeon), por
//     cima do mapa antigo (sorteio próprio `-f5-…`: a mesma semente continua dando as mesmas salas, portas e móveis).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { surfaceMaterial, surfaceInfo } from '../engine/proceduralTextures.js';
import { MAP_TYPES, registerMapType, Builder, Furnisher, bySize, clamp, makeRng, r3, linkFire, itemBox } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { geo as kgeo, mat as kmat } from './kit3d.js';
import { DUNGEON_SOLID } from './dungeonProps.js'; // V9 (5.10): peças do enchimento
import './caveDress.js'; // V9 (5.10): teto e formações da caverna (gancho no fim de genCave)

// ------------------------------------------------------------------ primitiva do teto
const ceilMat = (id, color) => kmat(`dceil:${id}:${color}`, () => surfaceMaterial(id, { repeat: [1, 1], color }));
/** Lâminas [dx, dz, w, d] voltadas para baixo, y = 0 (a entidade fica na altura do topo das paredes). */
function buildCeiling(p) {
  const rects = Array.isArray(p.rects) && p.rects.length ? p.rects : [[0, 0, Number(p.w) || 4, Number(p.d) || 4]];
  const id = p.material || 'stone';
  const sc = surfaceInfo(id)?.scale || 2;
  const g = kgeo(`dceil:${id}:${rects.map(r => r.join(',')).join(';')}`, () => {
    const pos = [], nor = [], uv = [];
    for (const [dx, dz, w, d] of rects) {
      const x0 = dx - w / 2, x1 = dx + w / 2, z0 = dz - d / 2, z1 = dz + d / 2;
      const A = [x0, 0, z0], B = [x1, 0, z0], C = [x0, 0, z1], D = [x1, 0, z1];
      for (const q of [A, B, C, B, D, C]) { pos.push(q[0], q[1], q[2]); nor.push(0, -1, 0); uv.push(q[0] / sc, q[2] / sc); }
    }
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return geom;
  });
  const m = new THREE.Mesh(g, ceilMat(id, p.color || '#7d7a74'));
  m.castShadow = false; // por dentro a luz já para no teto; a malha de sombras não precisa dele
  m.receiveShadow = true;
  return m;
}
registerPrimitive('dungeon-ceiling', { label: 'Teto da masmorra', category: 'Masmorra', icon: '🏚️', build: buildCeiling, defaults: { material: 'stone' }, collider: 'none', surface: 'stone', hidden: true });

// ------------------------------------------------------------------ tetos a partir dos pisos
const PI5 = Math.PI;
const TILE = 10; // m — o raio de busca de climb.js (12 m) alcança o centro de qualquer peça
/**
 * Um teto por piso "Piso…" (ladrilhado em peças de até TILE m): mesmo centro do piso, base na altura do topo das paredes.
 * o: { height | heightOf(piso) → altura do topo das paredes, y0 (base da masmorra), material, color, gid, name }
 */
export function ceilingEntities(ents, o = {}) {
  const out = [];
  for (const e of ents) {
    if (e.kind !== 'prop' || e.primitive !== 'floor' || !/^Piso/.test(e.name || '')) continue;
    const w = Number(e.params?.w), d = Number(e.params?.d);
    if (!(w > 0 && d > 0)) continue;
    const ry = e.rotation?.[1] || 0;
    const quarter = Math.abs(Math.sin(2 * ry)) < 1e-3;
    const swap = quarter && Math.abs(Math.sin(ry)) > 0.5;
    const W = swap ? d : w, D = swap ? w : d;
    const H = (typeof o.heightOf === 'function' ? o.heightOf(e) : o.height) ?? 3.5;
    const y = r3((o.y0 ?? 0) + H);
    const base = { name: o.name || 'Teto da masmorra', primitive: 'dungeon-ceiling', collider: 'none', noCompanions: true, climb: false, level: 0, ...(o.gid ? { groupId: o.gid } : {}) };
    const pr = { material: o.material || 'stone', color: o.color || '#7d7a74' };
    if (!quarter) { out.push(createEntity('prop', { ...base, params: { ...pr, rects: [[0, 0, w, d]] }, position: [e.position[0], y, e.position[2]], rotation: [0, ry, 0] })); continue; }
    const nx = Math.max(1, Math.ceil(W / TILE)), nz = Math.max(1, Math.ceil(D / TILE));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const cx = e.position[0] - W / 2 + (i + 0.5) * W / nx, cz = e.position[2] - D / 2 + (j + 0.5) * D / nz;
      out.push(createEntity('prop', { ...base, params: { ...pr, rects: [[0, 0, r3(W / nx), r3(D / nz)]] }, position: [r3(cx), y, r3(cz)], rotation: [0, 0, 0] }));
    }
  }
  return out;
}
/** Paredes da masmorra não se escalam (climb:false); devolve quantas foram marcadas. */
export function sealWalls(ents) {
  let n = 0;
  for (const e of ents) if (e.kind === 'wall' && e.climb !== false) { e.climb = false; n++; }
  return n;
}
/** Teto + paredes seladas numa saída de gerador { entities, scene }; a cena também ganha climbDefault 0. */
export function roofDungeon(out, o = {}) {
  const ents = out.entities;
  const roofs = ceilingEntities(ents, o);
  ents.push(...roofs);
  const sealed = sealWalls(ents);
  out.scene ||= {};
  out.scene.climbDefault = 0;
  return { roofs: roofs.length, sealed };
}

// ------------------------------------------------------------------ masmorra antiga (cópia do corpo de generators.js)
function genDungeonLegacy(o, R) {
  const N = bySize(o, [22, 30, 38]);
  const cs = 1.5;
  const grid = new Int16Array(N * N); // 0 vazio, 1 sala, 2 corredor
  const roomOf = new Int16Array(N * N).fill(-1);
  const rooms = [];
  const at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : grid[j * N + i]);
  // BSP
  const leaves = [];
  const split = (x, y, w, h, depth) => {
    const can = depth < 6 && (w >= 14 || h >= 14) && R.chance(depth < 2 ? 1 : 0.8);
    if (!can) { leaves.push({ x, y, w, h }); return { leaf: leaves[leaves.length - 1] }; }
    const vert = w > h ? true : h > w ? false : R.chance(0.5);
    const total = vert ? w : h;
    const cut = R.int(7, total - 7);
    const a = vert ? split(x, y, cut, h, depth + 1) : split(x, y, w, cut, depth + 1);
    const b = vert ? split(x + cut, y, w - cut, h, depth + 1) : split(x, y + cut, w, h - cut, depth + 1);
    return { a, b };
  };
  const tree = split(1, 1, N - 2, N - 2, 0);
  for (const lf of leaves) {
    const w = R.int(4, Math.max(4, lf.w - 2)), h = R.int(4, Math.max(4, lf.h - 2));
    const x = lf.x + R.int(1, Math.max(1, lf.w - w - 1)), y = lf.y + R.int(1, Math.max(1, lf.h - h - 1));
    const id = rooms.length;
    const room = { id, x, y, w: Math.min(w, lf.w - 1), h: Math.min(h, lf.h - 1) };
    rooms.push(room);
    lf.room = room;
    for (let j = room.y; j < room.y + room.h; j++) for (let i = room.x; i < room.x + room.w; i++) { grid[j * N + i] = 1; roomOf[j * N + i] = id; }
  }
  const anyRoom = node => (node.leaf ? node.leaf.room : R.chance(0.5) ? anyRoom(node.a) || anyRoom(node.b) : anyRoom(node.b) || anyRoom(node.a));
  const carve = (i, j) => { if (i > 0 && j > 0 && i < N - 1 && j < N - 1 && grid[j * N + i] === 0) grid[j * N + i] = 2; };
  const connect = node => {
    if (node.leaf) return;
    connect(node.a); connect(node.b);
    const ra = anyRoom(node.a), rb = anyRoom(node.b);
    if (!ra || !rb) return;
    let [ax, ay] = [ra.x + Math.floor(ra.w / 2), ra.y + Math.floor(ra.h / 2)];
    const [bx, by] = [rb.x + Math.floor(rb.w / 2), rb.y + Math.floor(rb.h / 2)];
    const horizFirst = R.chance(0.5);
    const stepX = () => { while (ax !== bx) { ax += Math.sign(bx - ax); carve(ax, ay); } };
    const stepY = () => { while (ay !== by) { ay += Math.sign(by - ay); carve(ax, ay); } };
    if (horizFirst) { stepX(); stepY(); } else { stepY(); stepX(); }
  };
  connect(tree);
  // corredores sem saída (pontas que não levam a lugar nenhum): poda iterativa
  for (let pass = 0; pass < 200; pass++) {
    let pruned = 0;
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      if (at(i, j) !== 2) continue;
      const nb = [at(i + 1, j), at(i - 1, j), at(i, j + 1), at(i, j - 1)].filter(v => v > 0).length;
      if (nb <= 1) { grid[j * N + i] = 0; pruned++; }
    }
    if (!pruned) break;
  }
  const W = (i) => (i - N / 2) * cs; // coordenada de mundo da borda da célula i
  const B = new Builder({ groupId: uid('masmorra-') });
  // paredes: arestas entre piso e vazio, fundidas em linhas
  const wallMat = o.material || 'stone';
  const segs = [];
  for (let j = 0; j <= N; j++) {
    let run = null;
    for (let i = 0; i <= N; i++) {
      const up = i < N ? at(i, j - 1) : 0, down = i < N ? at(i, j) : 0;
      const edge = i < N && ((up > 0) !== (down > 0));
      const inward = edge ? (down > 0 ? 1 : -1) : 0;
      if (run && (!edge || inward !== run.n)) { segs.push({ a: [W(run.i0), W(j)], b: [W(i), W(j)], n: [0, run.n], axis: 'z' }); run = null; }
      if (edge && !run) run = { i0: i, n: inward };
    }
  }
  for (let i = 0; i <= N; i++) {
    let run = null;
    for (let j = 0; j <= N; j++) {
      const l = j < N ? at(i - 1, j) : 0, r = j < N ? at(i, j) : 0;
      const edge = j < N && ((l > 0) !== (r > 0));
      const inward = edge ? (r > 0 ? 1 : -1) : 0;
      if (run && (!edge || inward !== run.n)) { segs.push({ a: [W(i), W(run.j0)], b: [W(i), W(j)], n: [run.n, 0], axis: 'x' }); run = null; }
      if (edge && !run) run = { j0: j, n: inward };
    }
  }
  for (const s of segs) B.wall(s.a, s.b, { height: 3.5, thickness: 0.3, material: wallMat, name: 'Parede da masmorra' });
  // portas: corredor de largura 1 entrando perpendicular numa sala (uma por aresta)
  const doors = [];
  const openingsByRoom = new Map();
  const doorKeys = new Set();
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (at(i, j) !== 2) continue;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (at(i + di, j + dj) !== 1) continue;
      const rid = roomOf[(j + dj) * N + (i + di)];
      let a, b, side;
      if (di === 1) { a = [W(i + 1), W(j)]; b = [W(i + 1), W(j + 1)]; side = 'left'; }
      else if (di === -1) { a = [W(i), W(j)]; b = [W(i), W(j + 1)]; side = 'right'; }
      else if (dj === 1) { a = [W(i), W(j + 1)]; b = [W(i + 1), W(j + 1)]; side = 'back'; }
      else { a = [W(i), W(j)]; b = [W(i + 1), W(j)]; side = 'front'; }
      const list = openingsByRoom.get(rid) || [];
      const t0 = side === 'left' || side === 'right' ? Math.min(a[1], b[1]) : Math.min(a[0], b[0]);
      list.push({ side, t0, t1: t0 + cs });
      openingsByRoom.set(rid, list);
      const perp = di !== 0 ? [at(i, j - 1), at(i, j + 1)] : [at(i - 1, j), at(i + 1, j)];
      const k = `${a}|${b}`;
      if (perp[0] === 0 && perp[1] === 0 && !doorKeys.has(k) && R.chance(0.65)) { doorKeys.add(k); doors.push({ a, b, locked: R.chance(0.15) }); }
    }
  }
  for (const d of doors) B.door(d.a, d.b, { height: 2.4, color: '#4a3320', state: d.locked ? 'locked' : 'closed', name: d.locked ? 'Porta trancada' : 'Porta' });
  // pisos: salas + corredores (retângulos gulosos)
  for (const r of rooms) {
    B.prop('floor', (W(r.x) + W(r.x + r.w)) / 2, 0.02, (W(r.y) + W(r.y + r.h)) / 2, 0, { name: 'Piso', collider: 'none', surface: 'stone', params: { w: r.w * cs, d: r.h * cs, thickness: 0.1, material: R.chance(0.5) ? 'cobblestone' : 'stone' } });
  }
  const seen = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    if (at(i, j) !== 2 || seen[j * N + i]) continue;
    let w = 0; while (i + w < N && at(i + w, j) === 2 && !seen[j * N + i + w]) w++;
    let h = 1;
    outer: while (j + h < N) { for (let k = 0; k < w; k++) if (at(i + k, j + h) !== 2 || seen[(j + h) * N + i + k]) break outer; h++; }
    for (let jj = j; jj < j + h; jj++) for (let ii = i; ii < i + w; ii++) seen[jj * N + ii] = 1;
    B.prop('floor', (W(i) + W(i + w)) / 2, 0.02, (W(j) + W(j + h)) / 2, 0, { name: 'Piso do corredor', collider: 'none', surface: 'stone', params: { w: w * cs, d: h * cs, thickness: 0.1, material: 'stone' } });
  }
  const plan = { N, cs, grid, rooms: [], traps: [] }; // V9 (5.10): o que o enchimento precisa saber
  // conteúdo das salas
  const kinds = ['storage', 'library', 'crypt', 'barracks', 'altar', 'prison', 'treasure'];
  const dl = R.shuffle(kinds);
  rooms.forEach((r, idx) => {
    const openings = openingsByRoom.get(r.id) || [];
    const room = { x0: W(r.x), x1: W(r.x + r.w), z0: W(r.y), z1: W(r.y + r.h), y: 0.02, level: 0, insets: { back: 0.17, front: 0.17, left: 0.17, right: 0.17 }, openings, windows: [] };
    const F = new Furnisher(B, room, makeRng(`${o.seed}-sala-${idx}`));
    const type = idx === 0 ? 'start' : dl[(idx - 1) % dl.length];
    const cx = (room.x0 + room.x1) / 2, cz = (room.z0 + room.z1) / 2;
    // tochas nas paredes
    if (o.lights !== false) {
      const nT = clamp(Math.round((r.w + r.h) / 6), 1, 3);
      for (let k = 0; k < nT; k++) {
        const s = F.wallSpot(0.3, 0.2, false);
        if (!s) break;
        B.item('torch-wall', s.x - Math.sin(s.rot) * 0.08, 0, s.z - Math.cos(s.rot) * 0.08, s.rot, {}); // V6 (16): origem no chão
        const ix = s.x + Math.sin(s.rot) * 0.45, iz = s.z + Math.cos(s.rot) * 0.45;
        B.light(ix, 2.0, iz, { kelvin: 1900, intensity: 4, distance: 8, animation: 'flicker', castShadow: k === 0, name: 'Tocha' });
      }
    }
    if (idx === 0) B.push(createEntity('note', { name: 'Entrada', title: 'Entrada da masmorra', text: 'O ar é frio e úmido. Ecos distantes ecoam pelos corredores.', icon: '🚩', position: [r3(cx), 0, r3(cz)], hidden: true, groupId: B.groupId }));
    if (o.furnish !== false) {
      const put = (id) => F.wallItem(id);
      switch (type) {
        case 'start': put('barrel-wine'); put('crate-wood'); break;
        case 'storage': for (const id of ['crate-wood', 'crate-wood', 'barrel-wine', 'sack', 'barrel-wine', 'crate-wood']) put(id); break;
        case 'library': put('bookshelf-old'); put('bookshelf-old'); put('bookshelf-old'); F.tableSet('table-long', 'stool', 2); put('candelabra'); break;
        case 'crypt': { const s = F.centerItem('sarcophagus'); put('skull-pile'); put('candelabra'); if (s) B.light(s.x, 1.2, s.z, { color: '#7fa8ff', intensity: 1.5, distance: 5, animation: 'pulse', name: 'Brilho' }); break; }
        case 'barracks': put('weapon-rack'); put('bed-medieval'); put('bed-medieval'); put('chair-wood'); put('chest-drawers-old'); break;
        case 'altar': {
          F.centerItem('ritual-circle');
          const s = put('altar');
          for (let k = 0; k < (s ? 2 : 1); k++) {
            const b = F.wallItem('brazier');
            if (b && o.lights !== false) { const lt = B.light(b.x, 1.2, b.z, { kelvin: 1700, intensity: 4, distance: 7, animation: 'flicker', name: 'Braseiro' }); const em = B.emitter(b.x, 0.95, b.z, { size: [0.4, 0.6, 0.4], intensity: 0.55 }); linkFire(b.ents[0], lt, em); }
          }
          break;
        }
        case 'prison': put('cage'); put('prison-bars'); put('skull-pile'); put('sack'); break;
        case 'treasure': {
          F.centerItem('treasure-pile');
          const s = F.wallSpot(1.0, 0.6, false);
          if (s) B.prop('chest', s.x, 0.02, s.z, s.rot, { name: 'Baú do tesouro', extra: { interact: { type: 'chest', state: 'closed', items: [{ id: uid('it'), name: 'Moedas de ouro', icon: '🪙', qty: R.int(20, 200), description: '' }, { id: uid('it'), name: 'Poção', icon: '🧪', qty: 1, description: 'Um líquido brilhante.' }] } } });
          put('pillar-broken');
          break;
        }
        default: break;
      }
      if (r.w * r.h >= 50 && R.chance(0.6)) {
        for (const [fx, fz] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
          const x = room.x0 + (room.x1 - room.x0) * fx, z = room.z0 + (room.z1 - room.z0) * fz;
          F.place(R.chance(0.8) ? 'pillar-stone' : 'pillar-broken', x, z, 0, { pad: 0.1 });
        }
      }
      if (R.chance(0.35)) { const s = F.wallSpot(1.0, 0.6, false); if (s) B.prop('chest', s.x, 0.02, s.z, s.rot, { name: 'Baú', extra: { interact: { type: 'chest', state: 'closed', items: [] } } }); }
      F.ensurePassable(openings.map(op => F.doorPoint(op)));
    }
    plan.rooms.push({ room, F, type, idx, openings }); // V9 (5.10)
  });
  // armadilhas nos corredores
  if (o.traps !== false) {
    const cells = [];
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) if (at(i, j) === 2 && [at(i + 1, j), at(i - 1, j), at(i, j + 1), at(i, j - 1)].every(v => v !== 1)) cells.push([i, j]);
    const traps = [
      { name: 'Placa de pressão', damage: '2d6', vfx: 'explosion', sound: 'trap', message: 'Espinhos saltam do chão!' },
      { name: 'Dardos envenenados', damage: '1d4', vfx: 'poison', sound: 'trap', condition: 'envenenado', message: 'Dardos disparam das paredes!' },
      { name: 'Jato de fogo', damage: '3d6', vfx: 'fire', sound: 'explosion', message: 'Chamas irrompem das frestas!' },
    ];
    for (const [i, j] of R.shuffle(cells).slice(0, bySize(o, [1, 2, 3]))) {
      const t = R.pick(traps);
      plan.traps.push([i, j]); // V9 (5.10)
      B.push(createEntity('zone', { name: t.name, position: [r3(W(i) + cs / 2), 0, r3(W(j) + cs / 2)], size: [cs, 2, cs], hidden: true, groupId: B.groupId, trap: { enabled: true, armed: true, once: true, damage: t.damage, saveFormula: '', dc: 12, sound: t.sound, vfx: t.vfx, condition: t.condition || '', message: t.message } }));
    }
  }
  const half = (N * cs) / 2;
  B.push(createEntity('reverb', { name: 'Eco da masmorra', position: [0, 0, 0], size: [N * cs, 4, N * cs], preset: 'hall', wet: 0.5, groupId: B.groupId }));
  return {
    plan: { ...plan, B }, // V9 (5.10): retirado por genDungeonRoofed
    entities: B.ents,
    scene: {
      name: 'Masmorra',
      environment: { sky: false, skyPreset: 'night', timeOfDay: 22, ambient: 0.55, fog: { enabled: true, color: '#1d2026', density: 0.012, height: 1.6, falloff: 0.6, noise: 0.5 } },
      vision: { fogOfWar: true, globalLight: false },
      weather: { type: 'dust', intensity: 0.25 },
      background: { color: '#232427' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 5, minZ: -half - 5, size: N * cs + 10 },
    },
  };
}

// ------------------------------------------------------------------ V9 (5.10): pedra úmida e fim dos vazios
const WET = 'stone-wet';
/** Paredes e pisos de pedra viram pedra úmida (tijolo e rocha bruta escolhidos pelo mestre ficam). */
function wetStone(ents) {
  for (const e of ents) {
    if (e.kind === 'wall' && e.material === 'stone') e.material = WET;
    else if (e.kind === 'prop' && e.primitive === 'floor' && (e.params?.material === 'stone' || e.params?.material === 'cobblestone')) e.params = { ...e.params, material: WET };
  }
}
/** Meias-medidas no chão (largura, profundidade) reservadas por peça solta; teto e parede não usam. */
const FOOT5 = {
  'pack:dng-straw': [0.9, 0.6], 'pack:dng-bowls': [0.35, 0.3], 'pack:dng-bucket': [0.25, 0.25], 'pack:dng-skeleton': [0.85, 0.4],
  'pack:dng-rubble': [0.55, 0.55], 'pack:sack': [0.33, 0.3], 'pack:skull-pile': [0.45, 0.45], 'pack:dng-barrel-broken': [0.55, 0.55],
  'pack:dng-crate-moldy': [0.5, 0.5], 'pack:dng-pillar': [0.75, 0.75], 'pack:dng-cage-hang': [0.65, 0.65], 'pack:dng-bars': [0.55, 0.15],
  'pack:candelabra': [0.3, 0.22], 'pack:brazier': [0.38, 0.38],
};
const ITEM5 = {
  root: ['pack:dng-root', R => ({ y: 3.48, params: { len: r3(R.range(1.0, 1.7)), seed: R.int(1, 9) } })],
  chain: ['pack:dng-chain', R => ({ y: 3.46, params: { len: r3(R.range(0.9, 1.4)), hook: R.chance(0.6) } })],
  shackles: ['pack:dng-shackles', () => ({ y: 0, params: {} })],
  straw: ['pack:dng-straw', R => ({ y: 0.02, params: { seed: R.int(1, 6), w: 1.8, d: 1.2 } })],
  bowls: ['pack:dng-bowls', () => ({ y: 0.02, params: {} })],
  bucket: ['pack:dng-bucket', R => ({ y: 0.02, params: { tipped: R.chance(0.35) } })],
  bones: ['pack:dng-skeleton', () => ({ y: 0.03, params: { pose: 'lie' } })],
  rubble: ['pack:dng-rubble', R => ({ y: 0.02, params: { r: 0.45, seed: R.int(1, 8), mat: WET } })],
  sack: ['pack:sack', () => ({ y: -0.1, params: {} })],
  skulls: ['pack:skull-pile', () => ({ y: 0.02, params: {} })],
  barrel: ['pack:dng-barrel-broken', () => ({ y: 0.02, params: {} })],
  crate: ['pack:dng-crate-moldy', () => ({ y: 0.02, params: {} })],
  pillar: ['pack:dng-pillar', R => ({ y: 0.02, params: { h: 3.4, broken: true, seed: R.int(1, 6), mat: WET } })],
  cage: ['pack:dng-cage-hang', () => ({ y: 0, params: { ch: 3.46 } })],
  bars: ['pack:dng-bars', () => ({ y: 0.02, params: { w: 1.0, h: 2.2 } })],
  candles: ['pack:candelabra', () => ({ y: 0.02, params: {} })],
};
// tipo de sala → tema do enchimento: sólidos [peça, máximo] primeiro (encostados na parede) e miúdos em rodízio
const PRISON = { solid: [['cage', 1], ['bars', 2]], small: ['shackles', 'straw', 'bones', 'bowls', 'chain', 'bucket', 'shackles', 'straw'] };
const STORE = { solid: [['crate', 3], ['barrel', 3]], small: ['sack', 'bucket', 'sack', 'rubble', 'straw', 'bowls'] };
const SHRINE = { solid: [['candles', 2], ['skulls', 1]], small: ['bones', 'bowls', 'rubble', 'chain', 'root', 'shackles'] };
const PLAIN = { solid: [['pillar', 1]], small: ['rubble', 'bones', 'root', 'bucket', 'chain', 'bowls'], brazier: true };
const THEME5 = { prison: PRISON, storage: STORE, altar: SHRINE, crypt: SHRINE, start: PLAIN, library: PLAIN, treasure: PLAIN, barracks: PLAIN };
const NOT_OBJECT = /^(floor|dungeon-ceiling|pack:torch-wall|pack:dng-fill)$/;

/**
 * Passagem do mapa inteiro (grade de 0,25 m, corpo de raio 0,45): um sólido novo só entra se não isolar nenhum canto.
 * Vale o que o teste por sala não vê: salas coladas umas nas outras, curvas de corredor e móveis antigos.
 */
function navGrid(ents, half, from) {
  const C = 0.25, BODY = 0.45, n = Math.round(2 * half / C) + 1, blocked = new Uint8Array(n * n);
  const cells = (x, z, hw, hd, rot) => { // células a menos de BODY do retângulo girado
    const c = Math.cos(rot), s = Math.sin(rot), r = Math.hypot(hw, hd) + BODY, out = [];
    for (let k = Math.max(0, Math.floor((z - r + half) / C)); k <= Math.min(n - 1, Math.ceil((z + r + half) / C)); k++) for (let j = Math.max(0, Math.floor((x - r + half) / C)); j <= Math.min(n - 1, Math.ceil((x + r + half) / C)); j++) {
      const dx = -half + j * C - x, dz = -half + k * C - z;
      if (Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - hw), Math.max(0, Math.abs(dx * s + dz * c) - hd)) < BODY - 1e-6) out.push(k * n + j);
    }
    return out;
  };
  for (const e of ents) {
    if (e.kind === 'wall') { const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1]; for (const q of cells((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, Math.hypot(dx, dz) / 2, (e.thickness ?? 0.2) / 2, Math.atan2(-dz, dx))) blocked[q] = 1; }
    else if (e.kind === 'prop' && e.collider === 'box' && e.primitive !== 'floor') { // a peça de verdade é um pouco maior que a pegada: folga de 15 cm
      const b = itemBox(e.primitive.replace(/^pack:/, ''), e.position[0], e.position[2], e.rotation?.[1] || 0, 0.15);
      for (const q of cells((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2, (b.z1 - b.z0) / 2, 0)) blocked[q] = 1;
    }
  }
  let start = -1;
  for (let rad = 0; rad < 6 && start < 0; rad += C) for (let a = 0; a < 6.28 && start < 0; a += 0.4) {
    const j = Math.round((from[0] + Math.cos(a) * rad + half) / C), k = Math.round((from[1] + Math.sin(a) * rad + half) / C);
    if (j >= 0 && k >= 0 && j < n && k < n && !blocked[k * n + j]) start = k * n + j;
  }
  const flood = () => {
    const seen = new Uint8Array(n * n), st = start < 0 || blocked[start] ? [] : [start];
    let count = st.length;
    if (count) seen[start] = 1;
    while (st.length) {
      const c = st.pop(), j = c % n;
      for (const q of [j > 0 ? c - 1 : -1, j < n - 1 ? c + 1 : -1, c - n, c + n]) if (q >= 0 && q < n * n && !seen[q] && !blocked[q]) { seen[q] = 1; count++; st.push(q); }
    }
    return { seen, count };
  };
  let now = flood();
  return {
    tryBlock(x, z, hw, hd, rot) {
      const add = cells(x, z, hw, hd, rot).filter(q => !blocked[q]);
      for (const q of add) blocked[q] = 1;
      const next = flood(), lost = now.count - next.count - add.filter(q => now.seen[q]).length;
      if (lost > 12) { for (const q of add) blocked[q] = 0; return false; } // > 0,75 m² isolado
      now = next;
      return true;
    },
  };
}

/**
 * Corredores (um arranjo a cada 4–6 m, alternando lados) e salas (14–18 objetos por 100 m²) preenchidos com peças
 * fundidas por célula do mapa. Sorteios próprios; nada em porta ou armadilha; sólidos só onde sobra passagem.
 */
function fillDungeon(ents, plan, o) {
  const { N, cs, grid, B } = plan;
  const at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? 0 : grid[j * N + i]);
  const W = i => (i - N / 2) * cs;
  const items = []; // { id, x, y, z, rot, params, solid }
  const add = (kind, x, z, rot, R, over = null) => {
    const [id, make] = ITEM5[kind], it = { id, x, z, rot, ...make(R) };
    if (over) it.params = { ...it.params, ...over };
    it.solid = DUNGEON_SOLID[id] || null;
    items.push(it);
    return it;
  };

  const entry = plan.rooms[0].room;
  const nav = navGrid(B.ents, (N * cs) / 2, [(entry.x0 + entry.x1) / 2, (entry.z0 + entry.z1) / 2]);
  const fits = (id, x, z, rot) => { const q = DUNGEON_SOLID[id]; return !q || nav.tryBlock(x, z, q[0], q[1], rot); };

  // ------------------------------------------------ corredores
  const R = makeRng(`${o.seed}-f5-corredor`);
  const trap = new Set(plan.traps.map(([i, j]) => j * N + i));
  const cells = [];
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) if (at(i, j) === 2 && !trap.has(j * N + i)) cells.push([i, j]);
  const spots = [];
  const near = (i, j, d) => spots.some(([a, b]) => Math.hypot(a - i, b - j) * cs < d);
  for (const [i, j] of R.shuffle(cells)) if (!near(i, j, 4.4)) spots.push([i, j]);
  // todo trecho de piso de corredor com mais de 4 m² ganha pelo menos um arranjo
  for (const e of ents) {
    if (e.kind !== 'prop' || e.name !== 'Piso do corredor' || e.params.w * e.params.d <= 4) continue;
    const inside = ([i, j]) => Math.abs(W(i) + cs / 2 - e.position[0]) < e.params.w / 2 && Math.abs(W(j) + cs / 2 - e.position[2]) < e.params.d / 2;
    if (spots.some(inside)) continue;
    const c = cells.filter(inside);
    if (c.length) spots.push(c[R.int(0, c.length - 1)]);
  }
  const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  const LOOSE = ['root', 'chain', 'rubble', 'bones', 'bucket', 'drip', 'rubble', 'root'], WIDE = ['barrel', 'crate'];
  let drips = bySize(o, [1, 2, 3]), bag = [], turn = 0;
  for (const [i, j] of spots) {
    const x = W(i) + cs / 2, z = W(j) + cs / 2;
    const walls = SIDES.filter(([a, b]) => at(i + a, j + b) === 0);
    const [nx, nz] = walls.length ? walls[turn % walls.length] : [0, 0];
    turn++;
    const along = nx ? PI5 / 2 : 0, door = SIDES.some(([a, b]) => at(i + a, j + b) === 1);
    // sólido só em trecho largo de verdade (bloco 2 × 3 de corredor): numa curva a célula "de trás" é o próprio caminho
    const wide = (nx || nz) && !door && [-1, 0, 1].every(k => at(i + nz * k, j + nx * k) === 2 && at(i - nx + nz * k, j - nz + nx * k) === 2);
    if (!bag.length) bag = R.shuffle(LOOSE);
    let kind = wide && R.chance(0.55) ? WIDE[R.int(0, WIDE.length - 1)] : bag.pop();
    if (kind === 'drip' && drips <= 0) kind = 'rubble';
    if (!walls.length && kind !== 'root' && kind !== 'chain') kind = 'rubble';
    if (door && kind === 'bones') kind = 'chain';
    const to = d => [x + nx * d, z + nz * d]; // em direção à parede (face a 0,60 m do centro da célula)
    if (kind === 'drip') { const [px, pz] = to(0.2); B.item('dng-drip', px, 0, pz, 0, { params: { y: 3.45, every: r3(R.range(3, 6)) } }); drips--; }
    else if (kind === 'root' || kind === 'chain') { const [px, pz] = to(0.25); add(kind, px, pz, R.range(0, 6.28), R); }
    else if (kind === 'barrel' || kind === 'crate') { const [px, pz] = to(0.6 - (kind === 'barrel' ? 0.37 : 0.5)), rot = kind === 'crate' ? along : R.range(0, 6.28); add(fits(ITEM5[kind][0], px, pz, rot) ? kind : 'rubble', px, pz, rot, R); }
    else if (kind === 'bones') { const [px, pz] = to(0.22); add('bones', px, pz, along + (R.chance(0.5) ? PI5 : 0), R); }
    else if (kind === 'rubble') { const [px, pz] = to(walls.length ? 0.3 : 0); add('rubble', px, pz, along + (R.chance(0.5) ? PI5 : 0), R, { r: 0.3 }); }
    else { const [px, pz] = to(0.34); add(kind, px, pz, R.range(0, 6.28), R); }
    // vestuário do chão e da parede desse ponto (musgo, laje, ralo, teia, poça) — vai fundido junto
    const t = nx ? [0, 1] : [1, 0], L = R.range(0.55, 0.72), off = 0.6;
    const dress = { seed: R.int(1, 9999), mat: WET, moss: [], flags: [], drains: [], webs: [], puddles: [] };
    if (walls.length) {
      dress.moss.push([r3(nx * off - t[0] * L), r3(nz * off - t[1] * L), r3(nx * off + t[0] * L), r3(nz * off + t[1] * L), -nx, -nz]);
      const s = R.chance(0.5) ? 1 : -1, ry = nx ? (nx > 0 ? PI5 : 0) : (nz > 0 ? PI5 / 2 : -PI5 / 2);
      if (R.chance(0.6)) dress.webs.push([r3(nx * 0.58 + t[0] * s * 0.5), 3.44, r3(nz * 0.58 + t[1] * s * 0.5), r3(ry), r3(R.range(0.35, 0.55))]);
      if (R.chance(0.3)) dress.drains.push([r3(-nx * 0.3 - t[0] * 0.7), r3(-nz * 0.3 - t[1] * 0.7), r3(-nx * 0.3 + t[0] * 0.7), r3(-nz * 0.3 + t[1] * 0.7)]);
    }
    if (R.chance(0.55)) dress.flags.push([-0.55, -0.55, 0.55, 0.55]);
    if (R.chance(0.45)) dress.puddles.push([r3(R.range(-0.2, 0.2)), r3(R.range(-0.2, 0.2)), r3(R.range(0.22, 0.38))]);
    items.push({ id: 'dng-dressing', x, y: 0, z, rot: 0, params: dress, solid: null });
  }

  // ------------------------------------------------ salas
  let braziers = 1; // um só por mapa: cada braseiro é uma entidade própria (6 malhas)
  for (const { room, F, type, idx, openings } of plan.rooms) {
    const theme = THEME5[type] || PLAIN, R5 = makeRng(`${o.seed}-f5-sala-${idx}`);
    F.R = R5; // o sorteio antigo da sala já terminou
    const area = (room.x1 - room.x0) * (room.z1 - room.z0);
    const inside = e => e.kind === 'prop' && !NOT_OBJECT.test(e.primitive) && e.position[0] > room.x0 && e.position[0] < room.x1 && e.position[2] > room.z0 && e.position[2] < room.z1;
    const have = B.ents.filter(inside);
    let need = Math.ceil(area * 0.155) - have.length;
    if (need <= 0) continue;
    const points = openings.map(op => F.doorPoint(op));
    // os baús foram postos fora da lista de móveis da sala: entram na conta da passagem
    for (const e of have) if (e.primitive === 'chest') F.items.push({ id: 'chest', box: itemBox('chest', e.position[0], e.position[2], e.rotation[1]), ents: [], blocking: true });
    const radius = F.passable(points, 0.45) ? 0.45 : 0.3;
    const boxAt = (x, z, hw, hd, rot) => { const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)), ex = hw * c + hd * s, ez = hw * s + hd * c; return { x0: x - ex, x1: x + ex, z0: z - ez, z1: z + ez }; };
    const solid = kind => { // encostado na parede e só se as portas continuarem ligadas
      const id = ITEM5[kind][0], [hw, hd] = FOOT5[id], s = F.wallSpot(hw * 2, hd * 2);
      if (!s) return false;
      const rec = { id, box: s.box, ents: [], blocking: true };
      F.items.push(rec);
      if (!F.passable(points, radius) || !fits(id, s.x, s.z, s.rot)) { F.items.pop(); F.placed.pop(); return false; }
      add(kind, s.x, s.z, s.rot, R5);
      return true;
    };
    const small = kind => {
      const id = ITEM5[kind][0];
      if (kind === 'root' || kind === 'chain') { add(kind, R5.range(F.inner.x0 + 0.5, F.inner.x1 - 0.5), R5.range(F.inner.z0 + 0.5, F.inner.z1 - 0.5), R5.range(0, 6.28), R5); return true; }
      if (kind === 'shackles') {
        const s = F.wallSpot(1.0, 0.22);
        if (!s) return false;
        add(kind, s.x - Math.sin(s.rot) * 0.11, s.z - Math.cos(s.rot) * 0.11, s.rot, R5); // origem na face da parede
        return true;
      }
      const [hw, hd] = FOOT5[id];
      if (R5.chance(0.5)) { const s = F.wallSpot(hw * 2, hd * 2); if (s) { add(kind, s.x, s.z, s.rot, R5); return true; } }
      for (let k = 0; k < 12; k++) {
        const rot = R5.range(0, 6.28), x = R5.range(F.inner.x0, F.inner.x1), z = R5.range(F.inner.z0, F.inner.z1), box = boxAt(x, z, hw, hd, rot);
        if (!F.fits(box)) continue;
        F.reserve(box);
        add(kind, x, z, rot, R5);
        return true;
      }
      return false;
    };
    if (theme.brazier && braziers > 0 && need > 0) {
      const [hw, hd] = FOOT5['pack:brazier'], s = F.wallSpot(hw * 2, hd * 2);
      if (s) {
        const rec = { id: 'brazier', box: s.box, ents: [], blocking: true };
        F.items.push(rec);
        // braseiro novo: só a brasa emissiva (sem luz real nem chama: o orçamento de luzes não muda)
        if (F.passable(points, radius) && fits('pack:brazier', s.x, s.z, s.rot)) { B.item('brazier', s.x, 0.02, s.z, s.rot, { extra: { castShadow: false } }); braziers--; need--; }
        else { F.items.pop(); F.placed.pop(); }
      }
    }
    for (const [kind, max] of theme.solid) for (let k = 0, n = Math.min(max, Math.max(1, Math.round(area / 40))); k < n && need > 0; k++) if (solid(kind)) need--;
    for (let k = 0, fails = 0; need > 0 && fails < 24; k++) {
      let kind = theme.small[k % theme.small.length];
      if (fails > 12) kind = k % 2 ? 'chain' : 'root'; // sala cheia no chão: sobra o teto
      if (small(kind)) need--; else fails++;
    }
  }

  // ------------------------------------------------ uma peça fundida por célula do mapa
  const nx = 2, nz = 2, half = (N * cs) / 2, cw = (N * cs) / nx, cd = (N * cs) / nz;
  const buckets = new Map();
  for (const it of items) {
    const k = `${clamp(Math.floor((it.x + half) / cw), 0, nx - 1)},${clamp(Math.floor((it.z + half) / cd), 0, nz - 1)}`;
    (buckets.get(k) || buckets.set(k, []).get(k)).push(it);
  }
  for (const [k, list] of buckets) {
    const [bi, bj] = k.split(',').map(Number), cx = r3(-half + (bi + 0.5) * cw), cz = r3(-half + (bj + 0.5) * cd);
    B.prop('pack:dng-fill', cx, 0, cz, 0, {
      name: 'Enchimento da masmorra', collider: 'none', surface: 'stone',
      params: {
        items: list.map(t => [t.id, r3(t.x - cx), r3(t.y), r3(t.z - cz), r3(t.rot), t.params]),
        solid: list.filter(t => t.solid).map(t => [r3(t.x - cx), r3(t.z - cz), t.solid[0], t.solid[1], r3(t.rot), t.solid[2]]),
      },
      extra: { castShadow: false, climb: false, liftable: false, indestructible: true },
    });
  }
  return { items: items.length };
}

/** Masmorra antiga + teto (paredes de 3,5 m, teto rente ao topo) + paredes seladas. */
function genDungeonRoofed(o, R) {
  const out = genDungeonLegacy(o, R);
  const plan = out.plan; delete out.plan;
  wetStone(out.entities); // V9 (5.10)
  if (o.furnish !== false) { fillDungeon(plan.B.ents, plan, o); out.entities = plan.B.ents; }
  roofDungeon(out, { height: 3.5, material: WET, color: o.material === 'brick' ? '#8a6a5a' : o.material === 'rock' ? '#6f6c67' : '#7d7a74' });
  return out;
}
const oldDef = MAP_TYPES.find(t => t.id === 'dungeon');
registerMapType({ id: 'dungeon', label: 'Masmorra', icon: '🗝️', desc: 'Salas e corredores de pedra com teto, tochas, baús, armadilhas', cat: 'mapa', ...(oldDef || {}) }, genDungeonRoofed);
export { genDungeonLegacy, genDungeonRoofed };
