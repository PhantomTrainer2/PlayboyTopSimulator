// V7 (Y3, item 17): TORRES ENTRÁVEIS COM CONTEÚDO. Substituem as torres redondas vazias (castle-tower) das muralhas,
// dos portões e do castelo: prédio de 7–9 m de lado, 3–4 andares, porta de madeira (ou trancada), escada interna
// (buildFromPlan + stairCore: andável pelo sistema de andares), janelas, telhado de quatro águas vermelho
// (não some com alguém em cima: V7-Q item 6), parede de pedra clara.
// Três variantes, um cômodo por andar (poucos cômodos = poucos móveis e luzes):
//   vigia   — guarita (térreo), armaria, sala do mapa, posto de vigia (topo: bacia de fogo, guarda com ficha)
//   mago    — laboratório (caldeirão, globo, mesa), biblioteca, quarto do mago, topo com baú
//   prisao  — cela com grades e correntes (térreo, prisioneiro com ficha, porta trancada), depósito, dormitório, topo
// Baús com itens. Desempenho: uma luz real por andar; móveis do pacote; nada de shader novo.
import { registerRoomType, buildFromPlan, stairCore, FLOOR_H, r3, terrainEntity, addTrees, linkFire } from '../engine/generators.js';
import { registerEstablishment } from './establishments.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { registerPrimitive, buildPrimitive } from '../engine/primitives.js';
import * as THREE from 'three';
import './castleAssets.js';
import { buildRoundTower } from './roundTower.js';   // V8 (D2, 5.2b): torre redonda real (shape 'round', o padrão)
import './assetsHorror.js';

const PI = Math.PI;
const T = (type, d) => registerRoomType(type, d);
const banner = ctx => ctx.o?.banner || '#7a1420';
// loot:false corta baús (e fogo do saque); chests:true devolve só os baús (torres pequenas da muralha, W3).
const chest = (ctx, spot, name, items) => (ctx.o?.loot === false && !ctx.o?.chests) ? null : ctx.B.prop('chest', spot.x, ctx.room.y, spot.z, spot.rot, { name, level: ctx.room.level, extra: { interact: { type: 'chest', state: 'closed', items: items.map(([n, icon, qty, d]) => ({ id: uid('it'), name: n, icon, qty, description: d })) } } });
/** Uma luz real por andar (as outras luzes da torre são fogo e tochas). */
const towerLight = ctx => { const { B, room, F } = ctx; const i = F.inner; B.light((i.x0 + i.x1) / 2, room.y + 2.5, (i.z0 + i.z1) / 2, { kelvin: 1900, intensity: 4.5, distance: 9, animation: 'flicker', level: room.level, name: 'Luz da torre' }); };
const fireplace = ctx => { const { F, B, room } = ctx; const s = F.wallItem('fireplace', {}); if (!s) return; const fx = Math.sin(s.rot), fz = Math.cos(s.rot); const lt = B.light(s.x + fx * 0.55, room.y + 0.6, s.z + fz * 0.55, { kelvin: 1900, intensity: 5, distance: 9, animation: 'flicker', level: room.level, name: 'Lareira da torre' }); const em = B.emitter(s.x, room.y + 0.16, s.z, { size: [0.5, 0.75, 0.5], intensity: 0.75, level: room.level, name: 'Fogo da lareira' }); s.ents.push(lt, em); linkFire(s.ents[0], lt, em); };
/** Pessoa com ficha dentro da torre (quem gera decide a roupa; sem `people` não nasce ninguém). */
const person = (ctx, x, z, o) => (ctx.o?.people ? ctx.o.people(x, ctx.room.y, z, { level: ctx.room.level, ...o }) : null);

// ------------------------------------------------------------------ cômodos (um por andar)
T('tower-guard', { label: 'Guarita', windows: true, floor: { medieval: 'stone', modern: 'concrete' }, lights: towerLight, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('weapon-rack', {}); F.wallItem('armor-stand', {});
  F.tableSet('table-long', 'stool', 2, null, { food: ['food-bread', 'food-beer'] });
  F.centerItem('rug');
  const s = F.wallSpot(1.0, 0.6, false); if (s) chest(ctx, s, 'Baú da guarita', [['Cordas', '🪢', 2, 'Corda de cânhamo.'], ['Tocha', '🔥', 4, 'Para a parede.'], ['Pão', '🍞', 3, '']]);
} });
T('tower-prison', { label: 'Prisão da torre', windows: false, floor: { medieval: 'stone', modern: 'concrete' }, lights: towerLight, furnish(ctx) {
  const { F, B, room } = ctx, i = F.inner, zb = i.z0 + 2.4, mid = (i.x0 + i.x1) / 2;
  // grades de parede a parede; a porta da cela fica no meio
  for (let x = i.x0 + 0.45; x < i.x1 - 0.4; x += 0.9) if (Math.abs(x - mid) > 0.6) B.item('prison-bars', x, room.y, zb, 0, { level: room.level, name: 'Grade da cela' });
  F.place('hay-bale', i.x0 + 1.0, i.z0 + 0.9, 0.4, { pad: 0.1 });
  F.wallItem('chains-hanging', { sides: ['left', 'right'] });
  if (!person(ctx, mid, zb - 1.1, { role: 'prisoner', name: 'Prisioneiro', facing: 0 })) F.deco('bones', i.x0 + 0.8, i.z1 - 0.8, 0, {});
  F.place('bench-wood', i.x1 - 0.9, i.z1 - 0.9, PI / 2, { pad: 0.1 });
  // W3: baú do carcereiro, do lado de fora das grades (parede da frente, longe da cela)
  const s = F.wallSpot(1.0, 0.6, false, ['front']); if (s) chest(ctx, s, 'Baú do carcereiro', [['Pão de cevada', '🍞', 3, ''], ['Moedas de cobre', '🪙', 12, 'Dinheiro do carcereiro.'], ['Algemas de reserva', '⛓️', 1, 'Ferro velho.']]);
} });
T('tower-armory', { label: 'Armaria da torre', windows: true, floor: { medieval: 'planks', modern: 'concrete' }, lights: towerLight, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('weapon-rack', {}); F.wallItem('weapon-rack', {}); F.wallItem('armor-stand', {}); F.wallItem('armor-stand', {});
  F.wallItem('crate-wood', {}); F.centerItem('rug');
  const s = F.wallSpot(1.0, 0.6, false); if (s) chest(ctx, s, 'Baú de armas', [['Espada curta', '🗡️', 1, 'Aço bem afiado.'], ['Escudo de madeira', '🛡️', 1, ''], ['Flechas', '🏹', 20, 'Aljava cheia.']]);
} });
T('tower-map', { label: 'Sala do mapa', windows: true, floor: { medieval: 'planks', modern: 'parquet' }, lights: towerLight, furnish(ctx) {
  const { F } = ctx;
  F.tableSet('table-long', 'chair-wood', 4, null, { food: ['food-wine'] });
  F.wallItem('tapestry', { params: { color: banner(ctx) } }); F.wallItem('candelabra', {}); F.wallItem('bookshelf-old', {});
  fireplace(ctx);
} });
T('tower-lab', { label: 'Laboratório do mago', windows: true, floor: { medieval: 'stone', modern: 'concrete' }, lights: towerLight, furnish(ctx) {
  const { F, B, room } = ctx, i = F.inner;
  const cz = F.place('cauldron', i.x0 + 1.2, i.z0 + 1.2, 0, { pad: 0.1 });
  if (cz && ctx.o?.loot !== false) cz.ents.push(B.emitter(cz.x, room.y + 0.9, cz.z, { size: [0.4, 0.5, 0.4], intensity: 0.45, color: '#7dff9a', level: room.level, name: 'Vapor do caldeirão' }));
  F.wallItem('bookshelf-old', {}); F.wallItem('bookshelf-old', {}); F.wallItem('candelabra', {});
  F.tableSet('table-long', 'stool', 2, null, { food: [] });
  F.deco('globe', i.x1 - 0.8, i.z1 - 0.8, 0, {});
  const s = F.wallSpot(1.0, 0.6, false); if (s) chest(ctx, s, 'Baú do mago', [['Poção de cura', '🧪', 2, 'Cura 2d4 + 2 PV.'], ['Pergaminho', '📜', 1, 'Escrita antiga.'], ['Tinta', '🖋️', 1, '']]);
} });
T('tower-library', { label: 'Biblioteca da torre', windows: true, floor: { medieval: 'planks', modern: 'parquet' }, lights: towerLight, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('library-shelf', {}); F.wallItem('library-shelf', {}); F.wallItem('bookshelf-old', {});
  F.place('reading-table', F.cx, F.cz, 0, { pad: 0.2 }); F.place('chair-wood', F.cx, F.cz + 0.9, PI, { pad: 0.05 });
} });
T('tower-dorm', { label: 'Dormitório da torre', leaf: true, windows: true, floor: { medieval: 'planks', modern: 'parquet' }, lights: towerLight, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('bed-medieval', {}); F.wallItem('chest-drawers-old', {}); F.wallItem('wardrobe-old', {});
  F.centerItem('rug'); fireplace(ctx);
  const s = F.wallSpot(1.0, 0.6, false); if (s) chest(ctx, s, 'Baú do dormitório', [['Roupa de lã', '🧥', 2, ''], ['Moedas de prata', '🪙', 35, 'Economias do guarda.']]);
} });
T('tower-lookout', { label: 'Posto de vigia (topo)', windows: true, floor: { medieval: 'stone', modern: 'concrete' }, lights: towerLight, furnish(ctx) {
  const { F, B, room } = ctx, i = F.inner;
  const br = F.place('brazier', i.x0 + 1.0, i.z0 + 1.0, 0, { pad: 0.1 });
  // (torres pequenas: só a luz da bacia, sem a chama de partículas — custo de desenho)
  if (br) { const lt = B.light(br.x, room.y + 1.3, br.z, { kelvin: 1800, intensity: 3.5, distance: 8, animation: 'flicker', level: room.level, name: 'Bacia de sinal' }); if (ctx.o?.loot === false) br.ents.push(lt); else { const em = B.emitter(br.x, room.y + 0.95, br.z, { size: [0.4, 0.6, 0.4], intensity: 0.55, level: room.level, name: 'Fogo do sinal' }); br.ents.push(lt, em); linkFire(br.ents[0], lt, em); } }
  F.place('bench-wood', i.x1 - 1.0, i.z1 - 1.0, -PI / 4, { pad: 0.1 });
  F.wallItem('banner', { params: { color: banner(ctx) } });
  if (!person(ctx, F.cx, F.cz + 0.6, { role: 'guard', dress: 'guard', name: 'Vigia da torre', facing: PI, force: true })) F.deco('stool', F.cx, F.cz, 0, {});
} });
T('tower-store', { label: 'Depósito da torre', windows: false, floor: { medieval: 'stone', modern: 'concrete' }, lights: towerLight, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('barrel-wine', {}); F.wallItem('barrel-wine', {}); F.wallItem('shelf-potions', {});
  F.wallItem('sack', {}); F.wallItem('crate-wood', {}); F.centerItem('crate-wood');
  const s = F.wallSpot(1.0, 0.6, false); if (s) chest(ctx, s, 'Baú de mantimentos', [['Carne seca', '🥩', 4, ''], ['Vinho', '🍷', 2, '']]);
} });

// ------------------------------------------------------------------ variantes e tamanhos
/** Variante → andares de baixo para cima (o último é sempre o topo). */
export const TOWER_KINDS = {
  vigia: { label: 'Torre de vigia', floors: ['tower-guard', 'tower-armory', 'tower-map', 'tower-lookout'] },
  mago: { label: 'Torre de mago', floors: ['tower-lab', 'tower-library', 'tower-dorm', 'tower-lookout'] },
  prisao: { label: 'Torre de prisão', floors: ['tower-prison', 'tower-store', 'tower-dorm', 'tower-lookout'] },
};
const SIDE = { small: 7, medium: 8, large: 9 };
const TOWER_MAX_FLOORS = 2;
const FLOORS = { small: 3, medium: 4, large: 4 };
export const pickKind = R => R.pick(Object.keys(TOWER_KINDS));

/**
 * Torre pronta, já no lugar. o = { kind, size ('small'|'medium'|'large' ou lado em m), floors (3|4), seed, origin:[x,z],
 *   facing (graus; a porta fica no lado +Z girado por este ângulo), banner, groupId, furnish, locked (porta trancada), people, loot, chests (true: baús mesmo com loot false) }
 * → { ents, W, D, H, floors, door, groupId, kind }
 */
export function buildTower(o = {}) {
  // V8 (D2, 5.2b): por padrão a torre é REDONDA (casco 3D, escada em caracol, parapeito); shape:'square' mantém a antiga (mapas salvos já têm as entidades)
  if ((o.shape ?? globalThis.__towerShape ?? 'round') === 'round') return buildRoundTower(o, { TOWER_KINDS, fuseDecor, maxFloors: TOWER_MAX_FLOORS });
  const kind = TOWER_KINDS[o.kind] ? o.kind : 'vigia';
  const seed = String(o.seed ?? 'torre');
  const W = typeof o.size === 'number' ? o.size : (SIDE[o.size] ?? 8), D = W;
  // V8-W2 C2: no máximo 2 andares (térreo + posto de vigia). Com 3 ou mais, o 2º lance da escada não sobe no motor
  // (ver tools/qa/v7/w2_C2.md, rodada 5); o único lance que sobe de fato é o de 2 andares.
  const nF = Math.min(o.floors ?? FLOORS[o.size] ?? 4, TOWER_MAX_FLOORS);
  const list = TOWER_KINDS[kind].floors;
  const types = nF >= list.length ? list : [list[0], ...list.slice(1, nF - 1), list[list.length - 1]];
  const floors = types.length;
  const core = stairCore(floors, D);
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, rx0 = x0 + core.hallW;
  const plan = { W, D, floors: types.map(t => ({ rooms: [{ x0: rx0, x1, z0, z1, type: t }] })), core, prefix: 'torre-', entrance: { width: 1.2, name: 'Porta da torre' }, window: { width: 0.9, height: 1.4, sill: 1.0, spacing: 3.2 }, wallT: 0.45 };
  const groupId = o.groupId || uid('torre-');
  const origin = o.origin || [0, 0];
  const bo = { style: 'medieval', material: 'plaster', seed: `${seed}-torre`, origin, rotation: o.facing ?? 0, baseY: o.baseY || 0, furnish: o.furnish !== false, roof: 'hip', power: false, theme: 'medieval', banner: o.banner || '#7a1420', groupId, people: o.people || null, loot: o.loot, chests: o.chests };
  const res = buildFromPlan(bo, plan);
  // porta da entrada: a porta do térreo que fica na parede externa (a mais longe do centro)
  let door = null;
  for (const e of res.entities) {
    if (e.kind !== 'door' || (e.level ?? 0) !== 0) continue;
    const mx = ((e.a?.[0] ?? 0) + (e.b?.[0] ?? 0)) / 2 - origin[0], mz = ((e.a?.[1] ?? 0) + (e.b?.[1] ?? 0)) / 2 - origin[1];
    if (Math.hypot(mx, mz) > W / 2 - 0.2) { door = e; break; }
  }
  if (door && o.locked) { door.state = 'locked'; door.name = 'Porta da prisão'; }
  // V7-Y (4, desempenho): buildFromPlan põe uma 'Luz do corredor' por andar com escada; a torre já tem a luz da sala de
  // cada andar. Sem a do corredor: 316 → 188 luzes reais só nas torres (de 555 na cidade média).
  const ents = fuseDecor(res.entities.filter(e => !(e.kind === 'light' && e.name === 'Luz do corredor')), groupId);
  return { ents, W, D, H: floors * FLOOR_H + 3, floors, door, groupId, kind };
}

// V8-W2 C2: MOBÍLIA FUNDIDA. Cada andar da torre tem UMA entidade de mobília estática (pack:tower-decor) em vez de uma
// por móvel: a primitiva monta os móveis e o propView funde o conjunto por material (mergeStatic). Ficam de fora, como
// entidades próprias, o que é interativo (baú, armário com estoque, comida, circuito), o que emite luz/fogo e o que
// não é 'pack:' (grades, escadas, portas). Sem colisão na mobília fundida (cadeiras e bancos não travam a passagem).
// Móvel que abre (armário, estante, barril) também vira decoração fundida: o estoque de torre é só visual; o que se
// saqueia são os baús (entidades próprias). Pisos (prop 'floor', sem colisão, com superfície) também se fundem.
const fusable = e => e.kind === 'prop' && typeof e.primitive === 'string' && !/^pack:round-tower/.test(e.primitive) && !e.stairs && (e.primitive === 'floor' || e.primitive.startsWith('pack:')) && (!e.interact || e.interact.type === 'none' || e.interact.type === 'storage') && !e.food && !e.circuit;
export function fuseDecor(ents, groupId) {
  const byKey = new Map(), keep = [];
  for (const e of ents) {
    if (!fusable(e)) { keep.push(e); continue; }
    const lv = e.level ?? 0;
    const floor = e.primitive === 'floor';
    // um grupo por andar e tipo (pisos por superfície): o cityLod esconde por andar, então um grupo não pode misturar andares
    const key = `${lv}|${floor ? 'floor|' + (e.surface || '') : 'decor'}`;
    if (!byKey.has(key)) byKey.set(key, { lv, floor, surface: e.surface, list: [] });
    byKey.get(key).list.push(e);
  }
  for (const { lv, floor, surface, list } of byKey.values()) {
    if (list.length < 3) { keep.push(...list); continue; }
    const cx = list.reduce((s, e) => s + e.position[0], 0) / list.length, cz = list.reduce((s, e) => s + e.position[2], 0) / list.length;
    const cy = Math.min(...list.map(e => e.position[1]));
    const items = list.map(e => ({ id: e.primitive, p: e.params || {}, x: +(e.position[0] - cx).toFixed(3), y: +(e.position[1] - cy).toFixed(3), z: +(e.position[2] - cz).toFixed(3), r: +(e.rotation?.[1] || 0).toFixed(4), s: e.scale && (e.scale[0] !== 1 || e.scale[1] !== 1 || e.scale[2] !== 1) ? e.scale : null }));
    const over = { name: floor ? 'Pisos da torre' : 'Mobília da torre', primitive: 'pack:tower-decor', params: { items }, position: [+cx.toFixed(3), +cy.toFixed(3), +cz.toFixed(3)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', level: lv, groupId, noCompanions: true };
    if (floor && surface) over.surface = surface;
    keep.push(createEntity('prop', over));
  }
  return keep;
}
registerPrimitive('pack:tower-decor', {
  label: 'Mobília da torre', category: 'Torres', icon: '🪑', hidden: true, collider: 'none',
  build(p) {
    const g = new THREE.Group(), ticks = [];
    for (const it of p.items || []) {
      const b = buildPrimitive(it.id, it.p || {}, {});
      if (!b?.object) continue;
      const o = b.object;
      o.position.set(it.x, it.y, it.z); o.rotation.set(0, it.r || 0, 0);
      if (it.s) o.scale.set(it.s[0], it.s[1], it.s[2]);
      g.add(o);
      if (b.tick) ticks.push(b.tick);
    }
    return ticks.length ? { object: g, tick: (dt, t) => { for (const k of ticks) k(dt, t); } } : g;
  },
});

// ------------------------------------------------------------------ gerador avulso (🏠 e mapa isolado)
/** Pessoa com ficha para a torre avulsa (a roupa sai do pipeline de NPCs, como nas outras construções). */
function looseNpc(ents, R) {
  return (x, y, z, o = {}) => {
    const fem = R.chance(0.5);
    const npc = { role: o.role || 'citizen', seed: Math.floor(R.next() * 1e9), era: 'medieval', base: fem ? 'fem' : 'masc' };
    const e = createEntity('token', { name: o.name || (fem ? 'Moradora' : 'Morador'), position: [r3(x), r3(y + 0.02), r3(z)], facing: r3(o.facing ?? 0), disposition: 'neutral', level: o.level ?? 0, npc, showName: false, vision: { enabled: false, range: 10, mode: 'normal' } });
    ents.push(e);
    return e;
  };
}
function genTower(o, R) {
  const site = o.site || o.traps === undefined;
  const kind = TOWER_KINDS[o.layout] ? o.layout : pickKind(R);
  const ents = [];
  const t = buildTower({ kind, size: o.size || 'medium', seed: o.seed, origin: [0, 0], facing: 0, furnish: o.furnish !== false, locked: kind === 'prisao', people: looseNpc(ents, R), shape: o.shape, roof: o.roof, floors: o.floors });
  ents.push(...t.ents);
  const half = Math.max(t.W, t.D) / 2;
  if (site) return { entities: ents, scene: { name: TOWER_KINDS[kind].label, bounds: { minX: -half - 6, minZ: -half - 6, size: half * 2 + 12 } }, building: { size: [t.W, t.D], floors: t.floors, groupId: t.groupId } };
  // mapa isolado: gramado, caminho até a porta (frente = +Z) e árvores em volta
  const size = Math.ceil(half * 2 + 40), hb = size / 2;
  const path = [[0, half + 0.5], [R.range(-1, 1), half + 6], [R.range(-2, 2), hb - 2]].map(([x, z]) => [r3(x), r3(z)]);
  const ops = [{ op: 'fill', layer: 'grass' }, { op: 'stroke', layer: 'dirt', mode: 'paint', points: path, radius: 1.3, strength: 1 }];
  const all = [terrainEntity(size, ops, { density: 6 }), ...ents];
  addTrees(all, R, { count: o.size === 'large' ? 40 : o.size === 'small' ? 18 : 28, half: hb, minR: half + 5, avoid: (x, z) => Math.abs(x) < 3 && z > 0, species: ['oak', 'pine', 'birch'], season: o.season, undergrowth: 0.4 });
  return {
    entities: all,
    scene: { name: TOWER_KINDS[kind].label, environment: { vista: 'hills', sky: true, skyPreset: 'afternoon', timeOfDay: 16, ambient: 1, fog: { enabled: true, color: '#9aa39a', density: 0.004, height: 2.5, falloff: 0.5, noise: 0.4 } }, background: { color: '#7d9a6a' }, grid: { size: 1.5, unit: 'm', type: 'square' }, bounds: { minX: -hb, minZ: -hb, size } },
    building: { size: [t.W, t.D], floors: t.floors, groupId: t.groupId },
  };
}
registerEstablishment({
  id: 'tower', label: 'Torre medieval', icon: '🗼', cat: 'mapa', styles: null,
  layouts: Object.entries(TOWER_KINDS).map(([id, k]) => [id, k.label]),
  desc: 'Torre de pedra entrável de 3 a 4 andares (porta de madeira, escada interna, posto de vigia com telhado vermelho): guarita com armaria e sala do mapa, laboratório de mago com caldeirão e biblioteca, ou prisão com cela, correntes e prisioneiro. Baús com itens. Também na ferramenta 🏠 para pôr dentro de outros mapas',
  fn: genTower,
});
export { genTower };
