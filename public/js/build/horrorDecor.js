// Decoração macabra de cômodos (pacote G, pedido 61) — dados puros (sem THREE/DOM): funciona na geração
// (lista de entidades antes de criar) e na cena pronta (botão do mestre: cômodo ou cenário inteiro).
//   findRooms(ents) → cômodos a partir dos pisos (prop 'floor') das construções
//   decorate(ents, rooms, opts) → { create: Entity[], update: [{ id, changes, ref }] }
//     opts = { dirt, destruction, blood, monsters, darker, intensity: 0..1, seed, style }
//     - sujeira: paredes sujas (infiltração, mofo, rachaduras), manchas no chão, teias, entulho e lixo
//     - destruição: paredes rachadas, janelas quebradas, portas arrombadas, móveis quebrados, escombros
//     - sangue: mãos e arrastos nas paredes, poças, respingos, rastro com pegadas, vísceras e corpos
//     - monstros: V7 (pacote T, item 3) — em vez das esculturas 3D paradas (e da "massa de carne" que pulsava): monstro
//       ALEATÓRIO do criador de terror (token com ficha, sorteado pelo cliente — hxSpawn), às vezes devorando um corpo
//       (cena em loop), ou um enforcado de verdade (token com física, pendurado no teto)
//     - mais sombrio: luzes do cômodo mais fracas, piscando e avermelhadas
//   applyDecor(ents, result) aplica a decoração numa lista (gerador).
import { createEntity } from '../shared/entities.js';
import { corpseToken, hangedToken, monsterSpawn, sceneTokens } from '../horror/acts.js';
import { PACK_FOOTPRINTS as PACK, registerFootprints } from '../engine/generators.js';
export const MONSTERS = ['monster-crawler', 'monster-tall', 'monster-flesh', 'monster-hanged', 'monster-dog', 'monster-wrapped'];
// V9 (3.3): os que são monstro de verdade viram o token de terror equivalente (preset de horror/spec.js): anda, ataca, tem
// ficha. Enforcado e vulto enfaixado não andam: continuam cenário. Props já salvos com estes ids seguem abrindo.
export const MONSTER_TOKEN = { 'monster-crawler': 'rastejante', 'monster-tall': 'sem_rosto', 'monster-flesh': 'massa', 'monster-dog': 'cao' };

registerFootprints({
  'grime-wall': [2, 0.03, 0, 'Sujeira na parede', 'none'], 'blood-smear': [1.6, 0.03, 0, 'Sangue na parede', 'none'], 'floor-stain': [1.6, 1.6, 0, 'Mancha no chão', 'none'],
  cobweb: [0.7, 0.7, 0, 'Teia de aranha', 'none'], 'gore-pile': [0.7, 0.6, 0, 'Vísceras', 'none'], corpse: [0.8, 1.6, 0, 'Cadáver', 'none'], 'body-part': [0.25, 0.6, 0, 'Membro decepado', 'none'],
  'flesh-growth': [1.6, 0.25, 0, 'Carne na parede', 'none'], flies: [0.8, 0.8, 0, 'Moscas', 'none'],
  'monster-crawler': [1.1, 1.5, 0, 'Monstro: rastejante'], 'monster-tall': [0.8, 0.5, 1, 'Monstro: alto sem rosto'], 'monster-flesh': [1.4, 1.4, 0, 'Monstro: massa de carne'],
  'monster-hanged': [0.6, 0.6, 0, 'Enforcado', 'none'], 'monster-dog': [0.45, 1.3, 0, 'Monstro: cão esfolado'], 'monster-wrapped': [0.7, 0.7, 0, 'Vulto enfaixado'],
});

const r3 = n => Math.round(n * 1000) / 1000;
function rngOf(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0 || 1;
  const next = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, range: (x, y) => x + (y - x) * next(), pick: arr => arr[Math.floor(next() * arr.length)], chance: p => next() < p, int: (x, y) => x + Math.floor(next() * (y - x + 1)) };
}
const levelOf = e => (typeof e.level === 'number' ? e.level : Math.max(0, Math.floor((((e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') ? e.bottom : e.position?.[1]) || 0) + 0.6) / 3));
const OUTDOOR = /rua|calçada|pátio|terreno|faixa|praça|estrada|quintal|jardim/i;

/** Cômodos (AABB no mundo) a partir dos pisos das construções. */
export function findRooms(ents) {
  const out = [];
  for (const e of ents) {
    if (e.kind !== 'prop' || e.primitive !== 'floor' || !e.params) continue;
    const w = +e.params.w || 0, d = +e.params.d || 0;
    if (w * d < 2 || w * d > 260 || OUTDOOR.test(e.name || '')) continue;
    const ry = e.rotation?.[1] || 0, c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
    const hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2;
    out.push({ id: e.id || null, slab: e, x0: e.position[0] - hw, x1: e.position[0] + hw, z0: e.position[2] - hd, z1: e.position[2] + hd, y: e.position[1] || 0, L: levelOf(e), groupId: e.groupId || null, area: w * d, corridor: /corredor/i.test(e.name || '') });
  }
  return out;
}
/** Cômodo que contém o ponto (x, z) no andar L (o menor, se houver vários). */
export function roomAt(rooms, x, z, L = null) {
  return rooms.filter(r => x >= r.x0 - 0.05 && x <= r.x1 + 0.05 && z >= r.z0 - 0.05 && z <= r.z1 + 0.05 && (L == null || r.L === L)).sort((a, b) => a.area - b.area)[0] || null;
}

/** Paredes nas bordas do cômodo com os trechos livres (sem portas/janelas). */
function roomWalls(room, ents) {
  const sides = [];
  const lw = ents.filter(e => e.kind === 'wall' && e.state !== 'destroyed' && e.render !== false && levelOf(e) === room.L);
  const ops = ents.filter(e => (e.kind === 'door' || e.kind === 'window') && levelOf(e) === room.L);
  const test = [
    { side: 'back', axis: 'z', c: room.z0, lo: room.x0, hi: room.x1, n: [0, 1], rot: 0 },
    { side: 'front', axis: 'z', c: room.z1, lo: room.x0, hi: room.x1, n: [0, -1], rot: Math.PI },
    { side: 'left', axis: 'x', c: room.x0, lo: room.z0, hi: room.z1, n: [1, 0], rot: Math.PI / 2 },
    { side: 'right', axis: 'x', c: room.x1, lo: room.z0, hi: room.z1, n: [-1, 0], rot: -Math.PI / 2 },
  ];
  for (const S of test) {
    for (const w of lw) {
      const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
      const along = S.axis === 'z' ? Math.abs(dz) < 0.02 && Math.abs(dx) > 0.3 : Math.abs(dx) < 0.02 && Math.abs(dz) > 0.3;
      if (!along) continue;
      const wc = S.axis === 'z' ? w.a[1] : w.a[0];
      const t = w.thickness || 0.2;
      if (Math.abs(wc - S.c) > t / 2 + 0.25) continue;
      const w0 = S.axis === 'z' ? Math.min(w.a[0], w.b[0]) : Math.min(w.a[1], w.b[1]), w1 = S.axis === 'z' ? Math.max(w.a[0], w.b[0]) : Math.max(w.a[1], w.b[1]);
      const lo = Math.max(S.lo + 0.15, w0), hi = Math.min(S.hi - 0.15, w1);
      if (hi - lo < 0.6) continue;
      // trechos livres (sem aberturas)
      let free = [[lo, hi]];
      for (const o of ops) {
        const oc = S.axis === 'z' ? (o.a[1] + o.b[1]) / 2 : (o.a[0] + o.b[0]) / 2;
        if (Math.abs(oc - wc) > 0.35) continue;
        const o0 = S.axis === 'z' ? Math.min(o.a[0], o.b[0]) : Math.min(o.a[1], o.b[1]), o1 = S.axis === 'z' ? Math.max(o.a[0], o.b[0]) : Math.max(o.a[1], o.b[1]);
        const next = [];
        for (const [a, b] of free) { if (o1 + 0.15 <= a || o0 - 0.15 >= b) next.push([a, b]); else { if (o0 - 0.15 - a > 0.5) next.push([a, o0 - 0.15]); if (b - (o1 + 0.15) > 0.5) next.push([o1 + 0.15, b]); } }
        free = next;
      }
      sides.push({ ...S, wall: w, face: wc + (S.n[0] + S.n[1]) * (t / 2 + 0.012), free, height: w.height || 3 });
    }
  }
  return sides;
}

/** Caixas ocupadas por objetos com colisão dentro do cômodo (para não pôr monstro dentro de móvel). */
function occupied(room, ents) {
  const boxes = [];
  for (const e of ents) {
    if (e.kind !== 'prop' || e.collider === 'none' || e.primitive === 'floor' || e.roof) continue;
    const p = e.position;
    if (p[0] < room.x0 - 1 || p[0] > room.x1 + 1 || p[2] < room.z0 - 1 || p[2] > room.z1 + 1 || levelOf(e) !== room.L) continue;
    const m = PACK[String(e.primitive || '').replace(/^pack:/, '')] || [0.9, 0.9];
    const ry = e.rotation?.[1] || 0, c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
    const hw = (m[0] * c + m[1] * s) / 2, hd = (m[0] * s + m[1] * c) / 2;
    boxes.push({ x0: p[0] - hw, x1: p[0] + hw, z0: p[2] - hd, z1: p[2] + hd });
  }
  for (const d of ents) if (d.kind === 'door' && levelOf(d) === room.L) { const mx = (d.a[0] + d.b[0]) / 2, mz = (d.a[1] + d.b[1]) / 2; boxes.push({ x0: mx - 1, x1: mx + 1, z0: mz - 1, z1: mz + 1 }); }
  return boxes;
}
function freeSpot(room, boxes, R, w, d, margin = 0.45) {
  for (let k = 0; k < 40; k++) {
    const x = R.range(room.x0 + margin + w / 2, room.x1 - margin - w / 2), z = R.range(room.z0 + margin + d / 2, room.z1 - margin - d / 2);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const b = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
    if (boxes.some(q => b.x0 < q.x1 && b.x1 > q.x0 && b.z0 < q.z1 && b.z1 > q.z0)) continue;
    boxes.push(b);
    return [x, z];
  }
  return null;
}

/** Decoração dos cômodos → { create, update }. */
export function decorate(ents, rooms, opts = {}) {
  const I = Math.max(0.1, Math.min(1, opts.intensity ?? 0.7));
  const R = rngOf(opts.seed ?? Math.random());
  const create = [], update = [], touched = new Set();
  const prop = (room, id, x, z, rot = 0, o = {}) => {
    const m = PACK[id] || [1, 1, 0, id];
    // dois objetos iguais no mesmo ponto contam como duplicados: afasta um pouco
    for (let k = 0; k < 4 && create.some(c => c.primitive === 'pack:' + id && Math.hypot(c.position[0] - x, c.position[2] - z) < 0.1); k++) { x += 0.15; z += 0.1; }
    const e = createEntity('prop', {
      name: o.name || m[3] || id, primitive: 'pack:' + id, params: o.params || {}, position: [r3(x), r3(room.y + (o.y || 0)), r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1],
      collider: o.collider || m[4] || 'none', level: room.L, noCompanions: true, horrorDecor: true, ...(room.groupId ? { groupId: room.groupId } : {}), ...(o.extra || {}),
    });
    create.push(e);
    return e;
  };
  const upd = (e, changes) => {
    const key = e.id || e;
    if (touched.has(key)) return;
    touched.add(key);
    update.push({ id: e.id || null, ref: e, changes });
  };
  const rot0 = () => R.range(0, Math.PI * 2);
  /** V7 (T): token (corpo, monstro, cena) no cômodo — entra em `create` como os objetos. */
  const token = (room, e) => { if (room.groupId && !e.groupId) e.groupId = room.groupId; create.push(e); return e; };
  for (const room of rooms) {
    const walls = roomWalls(room, ents);
    const boxes = occupied(room, ents);
    const inner = () => [R.range(room.x0 + 0.5, room.x1 - 0.5), R.range(room.z0 + 0.5, room.z1 - 0.5)];
    const onWalls = (id, step, chance, params = () => ({}), maxN = 99) => {
      let n = 0;
      for (const s of walls) for (const [a, b] of s.free) {
        for (let t = a + Math.min(step, b - a) / 2; t < b && n < maxN; t += step) {
          if (!R.chance(chance)) continue;
          const width = Math.min(step - 0.1, b - a - 0.05);
          if (width < 0.7) continue;
          const x = s.axis === 'z' ? t : s.face, z = s.axis === 'z' ? s.face : t;
          prop(room, id, x, z, s.rot, { params: { ...params(), w: r3(width), h: r3(Math.min(2.6, s.height - 0.15)) } });
          n++;
        }
      }
      return n;
    };
    // ---- sujeira
    if (opts.dirt) {
      onWalls('grime-wall', 2.1, 0.45 + I * 0.5, () => ({ v: R.int(0, 3) }));
      for (let k = 0; k < Math.round(1 + I * 2 * Math.min(2, room.area / 12)); k++) { const [x, z] = inner(); prop(room, 'floor-stain', x, z, rot0(), { params: { v: R.int(0, 1), s: r3(R.range(1.1, 2.2)) } }); }
      // teias nos cantos do teto (onde duas paredes se encontram)
      const has = side => walls.some(w => w.side === side);
      for (const [sx, sz, a, b] of [['left', 'back', room.x0, room.z0], ['right', 'back', room.x1, room.z0], ['left', 'front', room.x0, room.z1], ['right', 'front', room.x1, room.z1]]) {
        if (!has(sx) || !has(sz) || !R.chance(0.35 + I * 0.4)) continue;
        const bx = sx === 'left' ? 1 : -1, bz = sz === 'back' ? 1 : -1;
        const h = (walls.find(w => w.side === sx)?.height || 3) - 0.08;
        prop(room, 'cobweb', a + bx * 0.38, b + bz * 0.38, Math.atan2(bx, bz), { params: { y: r3(h) } });
      }
      if (!room.corridor && R.chance(0.3 + I * 0.4)) { const s = freeSpot(room, boxes, R, 1.2, 1.2); if (s) prop(room, R.pick(['debris', 'sack', 'plastic-crate']), s[0], s[1], rot0(), { collider: 'none' }); }
    }
    // ---- destruição
    if (opts.destruction) {
      for (const s of walls) if (R.chance(0.25 + I * 0.35) && (s.wall.state || 'intact') === 'intact') upd(s.wall, { state: 'damaged', hp: Math.round((s.wall.maxHp || 40) * 0.5) });
      for (const e of ents) {
        if (e.kind === 'window' && levelOf(e) === room.L && inRoomEdge(room, e) && R.chance(0.3 + I * 0.4) && e.state !== 'broken') upd(e, { state: 'broken' });
        if (e.kind === 'door' && levelOf(e) === room.L && inRoomEdge(room, e) && e.state !== 'locked' && R.chance(0.08 + I * 0.15)) upd(e, { state: R.chance(0.5) ? 'destroyed' : 'open' });
      }
      for (let k = 0; k < Math.round(1 + I * 2); k++) { const s = freeSpot(room, boxes, R, 1.4, 1.0); if (s) prop(room, R.chance(0.5) ? 'broken-furniture' : 'debris', s[0], s[1], rot0(), { collider: 'none' }); }
    }
    // ---- sangue
    if (opts.blood) {
      onWalls('blood-smear', 2.4, 0.18 + I * 0.4, () => ({ v: R.int(0, 3) }), Math.round(1 + I * 3));
      for (let k = 0; k < Math.round(1 + I * 2); k++) { const [x, z] = inner(); prop(room, R.pick(['floor-stain', 'blood-pool', 'blood-splatter']), x, z, rot0(), { params: { v: R.int(2, 3), s: r3(R.range(1.2, 2.4)) } }); }
      if (!room.corridor && R.chance(0.25 + I * 0.45)) {
        const s = freeSpot(room, boxes, R, 1.0, 1.7);
        if (s) {
          const id = R.pick(['corpse', 'gore-pile', 'body-part', 'corpse']);
          // V7 (T, 3): o cadáver é um token de verdade (ragdoll, sangue, às vezes decapitado); o objeto 3D fica para vísceras/membros
          if (id === 'corpse' && opts.tokens !== false) token(room, corpseToken(s[0], room.y, s[1], R, { level: room.L, groupId: room.groupId }));
          else prop(room, id, s[0], s[1], rot0(), { params: { v: R.int(0, 2) } });
          prop(room, 'flies', s[0], s[1], 0);
          if (id === 'corpse') prop(room, 'blood-pool', s[0] + R.range(-0.3, 0.3), s[1] + R.range(-0.3, 0.3), rot0(), { params: { v: 3, s: r3(R.range(1.4, 2.2)) } });
        }
      }
      // V7 (T, 3): a "carne crescendo" que enchia e esvaziava deu lugar a um arrasto de sangue grande (ninguém tinha medo dela)
      if (R.chance(0.15 + I * 0.25)) { const s = walls.filter(w => w.free.length)[0]; if (s) { const [a, b] = s.free[0]; const t = (a + b) / 2; prop(room, 'blood-smear', s.axis === 'z' ? t : s.face, s.axis === 'z' ? s.face : t, s.rot, { params: { v: R.int(0, 3), w: r3(Math.min(2.2, b - a - 0.1)), h: 2.3 } }); } }
    }
    // ---- monstros
    if (opts.monsters && !room.corridor && room.area >= 6 && Math.min(room.x1 - room.x0, room.z1 - room.z0) >= 3 && R.chance(opts.monsterChance ?? (0.35 + I * 0.5))) {
      // V7 (T, 3): monstro aleatório de verdade (token), às vezes devorando alguém; ou um enforcado no teto
      const cx = (room.x0 + room.x1) / 2, cz = (room.z0 + room.z1) / 2;
      const kind = opts.tokens === false ? 'prop' : R.chance(0.4) ? 'feed' : R.chance(0.7) ? 'monster' : 'hanged';
      const s = freeSpot(room, boxes, R, kind === 'feed' ? 2.2 : 1.4, kind === 'feed' ? 2.2 : 1.4, 0.6);
      if (s) {
        const face = Math.atan2(cz - s[1], cx - s[0]) + R.range(-0.4, 0.4);
        if (kind === 'feed') for (const e of sceneTokens('feed', s[0], room.y, s[1], face, R, { level: room.L, groupId: room.groupId })) token(room, e);
        else if (kind === 'monster') token(room, monsterSpawn(s[0], room.y, s[1], R, { level: room.L, groupId: room.groupId, facing: face }));
        else if (kind === 'hanged') token(room, hangedToken(s[0], room.y, s[1], room.y + Math.min(2.95, (walls[0]?.height || 3) - 0.05), R, { level: room.L, groupId: room.groupId }));
        else {
          const id = R.pick(MONSTERS), preset = MONSTER_TOKEN[id]; // V9 (3.3)
          if (preset) token(room, monsterSpawn(s[0], room.y, s[1], R, { level: room.L, groupId: room.groupId, facing: face, preset }));
          else prop(room, id, s[0], s[1], Math.atan2(cx - s[0], cz - s[1]), { collider: id === 'monster-hanged' ? 'none' : 'box', extra: { monster: true } });
        }
        if (opts.blood || R.chance(0.5)) prop(room, 'floor-stain', s[0], s[1], rot0(), { params: { v: 3, s: 2.2 } });
        if (kind === 'feed') prop(room, 'blood-pool', s[0] + Math.cos(face) * 0.6, s[1] + Math.sin(face) * 0.6, rot0(), { params: { v: 3, s: 2 } });
      }
    }
    // ---- mais sombrio
    if (opts.darker) {
      for (const e of ents) {
        if (e.kind !== 'light' || levelOf(e) !== room.L || e.keepLit) continue;
        const p = e.position;
        if (p[0] < room.x0 || p[0] > room.x1 || p[2] < room.z0 || p[2] > room.z1) continue;
        const ch = { intensity: r3(Math.max(1.2, (e.intensity || 3) * (0.8 - I * 0.2))) };
        if (R.chance(0.45 + I * 0.4)) { ch.animation = R.chance(0.75) ? 'flicker' : 'strobe'; ch.animStrength = 0.85; ch.animSpeed = r3(R.range(0.6, 1.6)); }
        if (R.chance(0.3 + I * 0.3)) { ch.useKelvin = false; ch.color = R.pick(['#ff6a4a', '#ff9a6a', '#c8f0ff', '#ff4030']); }
        upd(e, ch);
      }
    }
  }
  return { create, update };
}
function inRoomEdge(room, e) {
  const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
  return mx >= room.x0 - 0.3 && mx <= room.x1 + 0.3 && mz >= room.z0 - 0.3 && mz <= room.z1 + 0.3;
}

/** Aplica o resultado numa lista de entidades (gerador): cria e altera no lugar. */
export function applyDecor(ents, res) {
  for (const u of res.update) Object.assign(u.ref, u.changes);
  ents.push(...res.create);
  return ents;
}

/** Ajustes de cena para "mais sombrio" (filtro de terror, névoa, ambiente baixo). */
export const DARK_SCENE = { 'grade.filter': 'horror', mood: 'horror', 'environment.ambient': 0.55, 'environment.fog.enabled': true, 'environment.fog.density': 0.025, 'environment.fog.color': '#2e3036' };
