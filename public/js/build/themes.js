// Presets temáticos de mapa (pacote G, pedido 8) — dados puros (sem THREE): Japão feudal, Japão moderno
// (Tóquio) e cyberpunk. Cada um tem construções próprias e mobiliadas (casas com shoji/fusuma e tatame,
// dojo, santuário, konbini, izakaya, bar neon, clínica de ripperdoc, hotel-cápsula, fliperama) e objetos
// próprios (torii, pagode, lanternas, jardim zen, ponte arqueada, máquinas de bebidas, postes com fios,
// letreiros verticais, faixas, neon animado, hologramas, poças, arranha-céus de fundo).
// Luz pelo orçamento: poucas entidades 'light' (as mais relevantes), o resto é emissivo + bloom.
import {
  buildFromPlan, registerRoomType, registerMapType, makeRng, snapTo, clamp, r3, bySize, terrainEntity, Builder, Occupancy,
  FLOOR_H, PACK_FOOTPRINTS as PACK, ROOM_TYPES, bspRooms, generateHouse, distToPoly, circlePts, overlap, clearGrassUnder, pickCar,
} from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { shopData } from './catalog.js';
import './establishments.js'; // registra 'dining', 'pro-kitchen', 'stockroom', 'restroom'
import './themeFootprints.js';
import { stallParamsAt } from '../places/stallGoods.js'; // V7 (W2c, 16): feirinhas (tipo pela posição)

export const KANJI = ['ラーメン', '居酒屋', 'カラオケ', '薬局', 'ホテル', '寿司', '喫茶', 'ゲーム', '焼肉', 'コンビニ', 'パチンコ', '書店'];
const NEONS = ['#ff2fb0', '#00e5ff', '#b6ff00', '#ffd23f', '#9b5cff', '#ff4d4d', '#2bffb8'];
const CYBER_WORDS = ['NOODLES', 'BAR 2077', 'RIPPER', 'CAPSULAS', 'ARCADE', 'NEO-TOKYO', 'CLINICA', 'HOTEL', 'SAKE', 'DRONES', 'OPEN 24H', '電脳', 'ネオン'];
const it = (id, name, icon, price, cat, extra = {}) => ({ id, name, icon, price, cat, ...extra });

// ------------------------------------------------------------------ NPC (vendedor, atendente…) com era do criador
function npc(ctx, x, z, rot, name, role, shop = null, era = null) {
  const { B, L, by } = ctx;
  const [X, Z] = B.P(x, z);
  const dx = Math.sin(rot), dz = Math.cos(rot);
  const wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
  return B.push(createEntity('token', {
    name, position: [r3(X), r3((by || 0) + B.baseY + (L === 0 ? 0.02 : 0)), r3(Z)], facing: r3(Math.atan2(wz, wx)), disposition: 'neutral', level: L || 0, groupId: B.groupId,
    npc: { role, seed: Math.floor((ctx.R?.next?.() ?? Math.random()) * 1e9), ...(era ? { era } : {}) }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, ...(shop ? { shop } : {}),
  }));
}
const eraOf = ctx => (ctx.o?.theme === 'cyber' ? 'cyberpunk' : ctx.o?.theme === 'feudal' ? 'feudal' : 'moderno');
const wallMany = (F, ids, n = 99) => { let k = 0; for (const id of ids) { if (k >= n) break; if (F.wallItem(id)) k++; } return k; };
/** Balcão no fundo com atendente atrás (simples): retorna { c, nx, nz, rot }. */
function counterBack(ctx, id, opts = {}) {
  const { F } = ctx;
  const i = F.inner, len = (PACK[id] || [2])[0];
  for (const t of [(i.x0 + i.x1) / 2, i.x0 + len / 2 + 0.4, i.x1 - len / 2 - 0.4]) {
    const behind = { x0: t - len / 2, x1: t + len / 2, z0: i.z0, z1: i.z0 + 0.95 };
    if (!F.fits(behind)) continue;
    const c = F.place(id, t, i.z0 + 1.35, 0, opts);
    if (!c) continue;
    F.reserve(behind);
    return { c, nx: t, nz: i.z0 + 0.5, rot: 0 };
  }
  return null;
}
function warmLight(ctx, n = 1, o = {}) {
  const { B, L, by, rect: r } = ctx;
  const w = r.x1 - r.x0, d = r.z1 - r.z0, long = w >= d;
  for (let k = 0; k < n; k++) {
    const f = (k + 0.5) / n;
    const x = long ? r.x0 + w * f : (r.x0 + r.x1) / 2, z = long ? (r.z0 + r.z1) / 2 : r.z0 + d * f;
    B.light(x, by + (o.y ?? 2.3), z, { kelvin: o.kelvin ?? 2300, color: o.color, intensity: o.intensity ?? 2.6, distance: o.distance ?? 7, animation: o.animation ?? 'flicker', animStrength: 0.15, level: L, name: o.name || 'Luz', circuit: ctx.circuit });
  }
}
function panels(ctx, color = null) {
  const { F, rect: r, circuit } = ctx;
  const w = r.x1 - r.x0, d = r.z1 - r.z0;
  const nx = clamp(Math.round(w / 4), 1, 4), nz = clamp(Math.round(d / 4), 1, 3);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) F.deco('ceiling-panel', r.x0 + (i + 0.5) * w / nx, r.z0 + (j + 0.5) * d / nz, w >= d ? 0 : Math.PI / 2, { circuit });
  warmLight(ctx, w * d > 50 ? 2 : 1, { kelvin: color ? undefined : 4500, color, intensity: 3.6, distance: 9, animation: 'none', y: 2.6, name: 'Luz do teto' });
}

// ------------------------------------------------------------------ cômodos temáticos
const T = (type, def) => registerRoomType(type, def);
const registerRoomTypeHas = type => !!ROOM_TYPES[type];
const tatamiFloor = ctx => { const i = ctx.F.inner; ctx.F.deco('tatami', (i.x0 + i.x1) / 2, (i.z0 + i.z1) / 2, 0, { params: { w: r3(i.x1 - i.x0 - 0.1), d: r3(i.z1 - i.z0 - 0.1) } }); };
// V8 (feudal): a mesa baixa vai ao centro; se a porta (folga) ocupa o centro, procura o primeiro lugar livre (reserva a caixa)
const lowTableSpot = F => {
  const i = F.inner, cx = (i.x0 + i.x1) / 2, cz = (i.z0 + i.z1) / 2;
  if (F.fits({ x0: cx - 0.8, x1: cx + 0.8, z0: cz - 1.05, z1: cz + 1.05 })) return null; // centro livre: caminho de sempre (tableSet/centerSpot)
  for (let z = i.z0 + 1.05; z <= i.z1 - 1.05; z += 0.25) for (let x = i.x0 + 0.8; x <= i.x1 - 0.8; x += 0.25) {
    const box = { x0: x - 0.8, x1: x + 0.8, z0: z - 1.05, z1: z + 1.05 };
    if (F.fits(box)) return { x, z, rot: 0, box: F.reserve(box) };
  }
  return null;
};
T('washitsu', { label: 'Washitsu (sala de tatame)', hub: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, R } = ctx;
  tatamiFloor(ctx);
  const lowAt = lowTableSpot(F); // mesa de canto (centro bloqueado): 2 almofadas, para não inflar o mapa
  F.tableSet('low-table', 'floor-cushion', lowAt ? 2 : 4, lowAt, { tableTop: 0.37, food: R.chance(0.6) ? ['food-tea'] : [], seatParams: { color: R.pick(['#7a1f24', '#2f5d8c', '#3a5a40']) } });
  wallMany(F, R.shuffle(['tansu', 'byobu', 'andon', 'bonsai', R.chance(0.5) ? 'katana-rack' : 'komodaru']), 4);
  const s = F.wallSpot(1.0, 0.35, false, ['back', 'left', 'right']); if (s) F.deco('kamidana', s.x, s.z, s.rot, {});
}, lights: ctx => { ctx.F.deco('andon', ctx.F.inner.x0 + 0.4, ctx.F.inner.z0 + 0.4, 0, {}); warmLight(ctx, 1, { name: 'Andon', y: 1.2, intensity: 2.2 }); } });
T('jp-kitchen', { label: 'Cozinha (doma)', hub: true, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, B, room, L } = ctx;
  const k = F.wallItem('kamado');
  if (k) k.ents.push(B.emitter(k.x, room.y + 0.95, k.z, { effect: 'smoke', size: [0.4, 0.9, 0.4], intensity: 0.2, color: '#9a9a9a', level: L, name: 'Fumaça' }));
  wallMany(F, ['komodaru', 'cupboard-old', 'barrel-wine', 'sack', 'crate-wood'], 4);
  if (ctx.area > 12) F.centerItem('irori');
}, lights: ctx => warmLight(ctx, 1, { name: 'Lamparina', y: 2.0 }) });
T('jp-bedroom', { label: 'Quarto (tatame)', leaf: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, R } = ctx;
  tatamiFloor(ctx);
  const s = F.centerSpot(1.0, 2.0); if (s) F.place('futon', s.x, s.z, s.rot, { params: { color: R.pick(['#3a5a8c', '#7a1f24', '#2f4f3f']) }, force: true });
  wallMany(F, ['tansu', 'byobu', 'andon'], 3);
}, lights: ctx => warmLight(ctx, 1, { name: 'Andon', y: 1.0, intensity: 1.8 }) });
T('jp-storage', { label: 'Depósito (kura)', leaf: true, floor: { modern: 'concrete', medieval: 'planks' }, furnish(ctx) {
  wallMany(ctx.F, ['komodaru', 'crate-wood', 'sack', 'tansu', 'barrel-wine', 'crate-wood']);
}, lights: ctx => warmLight(ctx, 1, { name: 'Lamparina', intensity: 1.6, y: 2 }) });
T('dojo-hall', { label: 'Dojo', hub: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner;
  const s = F.wallSpot(1.0, 0.35, false, ['back']); if (s) F.deco('kamidana', s.x, s.z, s.rot, {});
  wallMany(F, ['katana-rack', 'katana-rack', 'taiko', 'weapon-rack', 'banner'], 5);
  F.grid('training-dummy', { x0: i.x0 + 1.5, x1: i.x1 - 1.5, z0: (i.z0 + i.z1) / 2 - 1, z1: (i.z0 + i.z1) / 2 + 1, gapX: 2.2, gapZ: 2, max: 3 });
  if (R.chance(0.7)) F.place('floor-cushion', (i.x0 + i.x1) / 2, i.z0 + 1.6, 0, {});
}, lights: ctx => warmLight(ctx, 2, { name: 'Lanterna do dojo', intensity: 3 }) });
T('shrine-hall', { label: 'Santuário (honden)', hub: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('altar', { sides: ['back'] });
  const s = F.wallSpot(1.0, 0.35, false, ['left', 'right']); if (s) F.deco('kamidana', s.x, s.z, s.rot, {});
  wallMany(F, ['taiko', 'andon', 'andon', 'komodaru', 'candles-ritual'], 4);
}, lights: ctx => warmLight(ctx, 1, { name: 'Velas do santuário', intensity: 2.4, kelvin: 1900 }) });
T('konbini', { label: 'Konbini (loja de conveniência)', hub: true, floor: { modern: 'tiles', medieval: 'planks' }, lights: ctx => panels(ctx), furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner;
  const shop = { kind: 'general', name: 'Konbini', style: 'modern', items: [it('onigiri', 'Onigiri', '🍙', 4, 'Comida', {}), it('bento', 'Bentô', '🍱', 12, 'Comida'), it('cha', 'Chá verde', '🍵', 3, 'Bebidas'), it('cafe', 'Café gelado', '☕', 4, 'Bebidas'), it('guarda', 'Guarda-chuva', '☂️', 8, 'Utilidades'), it('pilhas', 'Pilhas', '🔋', 5, 'Utilidades'), it('revista', 'Revista de mangá', '📚', 6, 'Revistas'), it('lanterna', 'Lanterna', '🔦', 15, 'Utilidades')] };
  const p = F.place('checkout-counter', i.x1 - 1.4, i.z1 - 2.2, Math.PI, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Caixa' });
  if (p) npc(ctx, i.x1 - 1.2, i.z1 - 3.2, Math.PI, 'Atendente ' + R.pick(['Yuki', 'Haruto', 'Aiko', 'Ren', 'Sora']), 'cashier', shop, eraOf(ctx));
  wallMany(F, ['display-fridge', 'display-fridge', 'display-fridge', 'vending-jp'], 4);
  F.grid('grocery-shelf', { x0: i.x0 + 1.0, x1: i.x1 - 2.8, z0: i.z0 + 1.6, z1: i.z1 - 1.6, rot: Math.PI / 2, gapX: 1.5, gapZ: 1.3, max: 6 });
  F.place('microwave', i.x1 - 2.0, i.z1 - 2.2, Math.PI, { y: 1.0, force: true });
} });
T('cyber-bar', { label: 'Bar neon', hub: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner;
  const shop = { kind: 'restaurant', name: 'Bar 2077', style: 'modern', items: [it('synth', 'Cerveja sintética', '🍺', 6, 'Bebidas', { spawn: 'food-beer' }), it('neon', 'Drinque Neon Rush', '🍸', 12, 'Bebidas', { spawn: 'food-wine' }), it('noodle', 'Lámen de soja', '🍜', 9, 'Comida', { spawn: 'food-ramen' }), it('agua', 'Água reciclada', '💧', 2, 'Bebidas', { spawn: 'food-water' })] };
  const p = counterBack(ctx, 'bar-counter', { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Balcão' });
  if (p) { npc(ctx, p.nx, p.nz, p.rot, 'Bartender ' + R.pick(['Jax', 'Nyx', 'Vex', 'Kiro', 'Mox']), 'waiter', shop, 'cyberpunk'); for (let k = -2; k <= 2; k++) F.place('stool', p.c.x + k * 0.6, p.c.z + 0.85, 0, {}); }
  wallMany(F, ['holo-jukebox', 'arcade-cabinet', 'arcade-cabinet', 'vending-jp'], 4);
  F.grid('restaurant-table', { x0: i.x0 + 1, x1: i.x1 - 1, z0: (i.z0 + i.z1) / 2 + 0.6, z1: i.z1 - 1.2, gapX: 1.8, gapZ: 1.6, max: 3 });
  const s = F.wallSpot(2.4, 0.1, false, ['left', 'right', 'back']); if (s) F.deco('neon-anim', s.x, s.z, s.rot, { params: { text: R.pick(['BAR', 'DRINKS', '酒場', 'OPEN']), color: R.pick(NEONS), mode: R.pick(['flicker', 'cycle']), w: 2.2, y: 2.2 } });
}, lights: ctx => { warmLight(ctx, 1, { color: '#ff2fb0', intensity: 3, distance: 8, animation: 'pulse', name: 'Neon do bar' }); } });
T('ripper', { label: 'Clínica do ripperdoc', hub: true, floor: { modern: 'tiles', medieval: 'stone' }, lights: ctx => panels(ctx, '#bff6ff'), furnish(ctx) {
  const { F, R } = ctx;
  const shop = { kind: 'general', name: 'Ripperdoc', style: 'modern', items: [it('olho', 'Olho cibernético', '👁️', 900, 'Implantes'), it('braco', 'Braço de titânio', '🦾', 2400, 'Implantes'), it('perna', 'Perna reforçada', '🦿', 1800, 'Implantes'), it('chip', 'Chip de reflexos', '💾', 1200, 'Implantes'), it('reparo', 'Injeção de reparo', '💉', 80, 'Remédios')] };
  const s = F.centerItem('ripper-chair'); if (s) F.deco('surgical-lamp', s.x, s.z, 0, {});
  wallMany(F, ['cyber-limbs', 'server-rack', 'medical-cabinet', 'heart-monitor', 'tool-cabinet'], 5);
  const d = F.wallItem('desk-office');
  if (d) { npc(ctx, d.x + Math.sin(d.rot) * 0.9, d.z + Math.cos(d.rot) * 0.9, d.rot + Math.PI, 'Ripperdoc ' + R.pick(['Viktor', 'Mama Wu', 'Dr. Okada', 'Lena']), 'vendor', shop, 'cyberpunk'); }
} });
T('capsules', { label: 'Hotel-cápsula', hub: true, floor: { modern: 'tiles', medieval: 'planks' }, lights: ctx => panels(ctx, '#d6c8ff'), furnish(ctx) {
  const { F } = ctx;
  const i = F.inner;
  F.grid('capsule-pod', { x0: i.x0 + 0.3, x1: i.x1 - 0.3, z0: i.z0 + 0.3, z1: i.z0 + 2.6, gapX: 0.25, gapZ: 1, max: 6 });
  wallMany(F, ['vending-jp', 'locker', 'locker', 'potted-plant'], 4);
} });
T('arcade', { label: 'Fliperama', hub: true, floor: { modern: 'carpet', medieval: 'planks' }, furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner;
  F.grid('arcade-cabinet', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: i.z0 + 0.6, z1: i.z1 - 2.4, rot: 0, gapX: 0.5, gapZ: 1.6, max: 10, o: { params: { color: R.pick(NEONS) } } });
  wallMany(F, ['vending-jp', 'holo-jukebox'], 2);
}, lights: ctx => warmLight(ctx, 1, { color: '#9b5cff', intensity: 3, distance: 9, animation: 'pulse', name: 'Neon do fliperama' }) });

// ------------------------------------------------------------------ construções
/** Entrada no maior cômodo encostado na fachada da frente. */
function frontEntrance(rooms, W, D, R, fw) {
  const z1 = D / 2, x0 = -W / 2;
  const fr = rooms.filter(r => Math.abs(r.z1 - z1) < 0.01).sort((p, q) => (q.x1 - q.x0) - (p.x1 - p.x0))[0] || { x0: -W / 2, x1: W / 2 };
  const lo = fr.x0 + 0.5 + fw / 2, hi = fr.x1 - 0.5 - fw / 2;
  const fx = hi > lo ? snapTo(R.range(lo, hi), 0.25) : (fr.x0 + fr.x1) / 2;
  return r3(clamp(fx, fr.x0 + fw / 2 + 0.2, fr.x1 - fw / 2 - 0.2) - x0);
}
function jpHouse(o, { origin, rotation, seed, W, D, program, kind = 'house' }) {
  const R = makeRng(seed);
  const region = { x0: -W / 2, x1: W / 2, z0: -D / 2, z1: D / 2 };
  const rooms = kind === 'dojo' ? [{ ...region, z0: -D / 2 + 3, type: 'dojo-hall' }, { ...region, z1: -D / 2 + 3, x1: 0, type: 'jp-storage' }, { ...region, z1: -D / 2 + 3, x0: 0, type: 'jp-kitchen' }]
    : kind === 'shrine' ? [{ ...region, type: 'shrine-hall' }]
      : bspRooms(region, clamp(Math.round((W * D) / 16), 2, 4), R, 3);
  if (kind === 'house') { const sorted = rooms.slice().sort((p, q) => (q.x1 - q.x0) * (q.z1 - q.z0) - (p.x1 - p.x0) * (p.z1 - p.z0)); sorted.forEach((r, k) => { r.type = (program || ['washitsu', 'jp-kitchen', 'jp-bedroom', 'jp-storage'])[k] || 'jp-bedroom'; }); }
  const fw = kind === 'house' ? 1.2 : 1.8;
  const plan = { W, D, prefix: kind === 'dojo' ? 'dojo-' : kind === 'shrine' ? 'santuario-' : 'casa-jp-', floors: [{ rooms }], entrance: { x: frontEntrance(rooms, W, D, R, fw), width: fw, doorType: kind === 'house' ? 'sliding' : 'shoji', name: kind === 'dojo' ? 'Entrada do dojo' : 'Porta de entrada' }, innerDoorType: 'fusuma', window: { width: 1.2, height: 1.0, sill: 0.9, spacing: 4.5 } };
  return buildFromPlan({ style: 'medieval', material: 'plaster', seed, origin, rotation, furnish: o.furnish !== false, roof: kind === 'shrine' ? 'gable' : 'hip', theme: 'feudal', doorType: 'shoji', power: false }, plan);
}
/** Prédio comercial/residencial moderno com tema (Tóquio/cyberpunk). */
function themedShop(o, { origin, rotation, seed, W, D, front, back = ['stockroom', 'restroom'], culture = null, title = null, theme = 'tokyo', entranceType = 'glass', material = null, baseY = 0 }) {
  const R = makeRng(seed);
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, zb = z0 + 3.75;
  const rooms = [{ x0, x1, z0: zb, z1, type: front }];
  back.forEach((t, k) => rooms.push({ x0: x0 + (k * W) / back.length, x1: k === back.length - 1 ? x1 : x0 + ((k + 1) * W) / back.length, z0, z1: zb, type: t }));
  const fw = entranceType === 'auto' ? 1.8 : entranceType === 'rollup' ? 2.4 : 1.4;
  return buildFromPlan({ style: 'modern', material: material || R.pick(['concrete', 'brick', 'plaster']), seed, origin, rotation, baseY, furnish: o.furnish !== false, roof: 'flat', theme: theme === 'cyber' ? 'cyber' : 'japan', power: true, doorType: theme === 'cyber' ? 'metal' : 'sliding' },
    { W, D, prefix: 'loja-', floors: [{ rooms }], culture, title, entrance: { x: W / 2, width: fw, doorType: entranceType, name: title ? `Entrada — ${title}` : 'Entrada' }, wideDoorType: 'glass' });
}
const footBox = (cx, cz, W, D, rot, pad = 1.2) => { const sw = rot % 180 === 0 ? W : D, sd = rot % 180 === 0 ? D : W; return { x0: cx - sw / 2 - pad, x1: cx + sw / 2 + pad, z0: cz - sd / 2 - pad, z1: cz + sd / 2 + pad }; };
/** Ponto na frente da fachada (lado +Z local girado). */
const frontOf = (cx, cz, D, rot, d = 1.2) => { const th = rot * Math.PI / 180; return [cx + Math.sin(th) * (D / 2 + d), cz + Math.cos(th) * (D / 2 + d)]; };

// ------------------------------------------------------------------ JAPÃO FEUDAL
function genFeudal(o, R) {
  const size = bySize(o, [64, 84, 104]), half = size / 2;
  const mainX = 0;
  const path = Array.from({ length: 9 }, (_, k) => [r3(mainX + Math.sin(k * 0.8) * 2), r3(-half + 4 + (k / 8) * (size - 8))]);
  const crossZ = r3(half * 0.15);
  const cross = [[-half + 4, crossZ], [-half * 0.3, crossZ + 1.5], [half * 0.3, crossZ - 1.5], [half - 4, crossZ]];
  const shrineZ = -half + 11;
  const ops = [{ op: 'fill', layer: 'grass' }, { op: 'stroke', layer: 'dirt', mode: 'paint', points: path, radius: 1.8, strength: 1 }, { op: 'stroke', layer: 'dirt', mode: 'paint', points: cross, radius: 1.4, strength: 1 },
    { op: 'stroke', layer: 'sand', mode: 'paint', points: circlePts(0, shrineZ + 1, 7, 14), radius: 3, strength: 1 }];
  const ents = [terrainEntity(size, ops, { density: 5, height: 0.3 })];
  const B = new Builder({ groupId: null, theme: 'feudal' });
  B.ents = ents;
  const occ = new Occupancy();
  const pathDist = (x, z) => Math.min(distToPoly(x, z, path), distToPoly(x, z, cross));
  const placed = [];
  const reserve = box => { placed.push(box); occ.add(box); clearGrassUnder(ents[0], box); };
  // santuário + pagode + jardim zen
  const shrine = jpHouse(o, { origin: [0, shrineZ], rotation: 0, seed: `${o.seed}-santuario`, W: 7.5, D: 6, kind: 'shrine' });
  ents.push(...shrine.entities); reserve(footBox(0, shrineZ, 7.5, 6, 0, 1.5));
  const pag = [-10.5, shrineZ - 1]; if (occ.take('pagoda', pag[0], pag[1], 0, 0.8)) B.item('pagoda', pag[0], 0, pag[1], 0, {});
  const zg = [11, shrineZ]; if (occ.take('zen-garden', zg[0], zg[1], 0, 0.3)) B.item('zen-garden', zg[0], 0, zg[1], 0, { params: { w: 6, d: 4 } });
  // caminho de torii com lanternas de pedra (2 luzes reais, perto do santuário)
  for (let k = 0; k < bySize(o, [2, 3, 4]); k++) {
    const z = shrineZ + 7 + k * 6;
    B.item('torii', 0, 0, z, 0, { collider: 'markers' });
    occ.add({ x0: -2.6, x1: 2.6, z0: z - 0.5, z1: z + 0.5 });
    for (const s of [-1, 1]) if (occ.take('stone-lantern', s * 3.4, z + 2.4, 0, 0.1)) { B.item('stone-lantern', s * 3.4, 0, z + 2.4, 0, {}); if (k === 0 && o.lights !== false) B.light(s * 3.4, 1.3, z + 2.4, { kelvin: 2000, intensity: 2.2, distance: 6, animation: 'flicker', animStrength: 0.3, name: 'Lanterna de pedra' }); }
  }
  // lago de carpas com ponte arqueada no caminho transversal
  const pond = [r3(half * 0.48), crossZ];
  ents.push(createEntity('water', { name: 'Lago de carpas', position: [pond[0], 0.05, pond[1]], size: [4.8, 9], shallowColor: '#3f8f7a', deepColor: '#0d2f2a', waveHeight: 0.02, waveSpeed: 0.35 }));
  occ.add({ x0: pond[0] - 3.4, x1: pond[0] + 3.4, z0: pond[1] - 4.7, z1: pond[1] + 4.7 });
  B.item('arched-bridge', pond[0], 0, pond[1], 0, { collider: 'markers', params: { l: 6.4 } });
  for (const dz of [-3.2, 3.4]) if (occ.take('stone-lantern', pond[0] - 3.4, pond[1] + dz, 0, 0.1)) B.item('stone-lantern', pond[0] - 3.4, 0, pond[1] + dz, 0, {});
  // dojo (oeste do caminho transversal)
  const dojo = [-half * 0.5, crossZ - 9];
  const dj = jpHouse(o, { origin: dojo, rotation: 0, seed: `${o.seed}-dojo`, W: 12, D: 10.5, kind: 'dojo' });
  ents.push(...dj.entities); reserve(footBox(dojo[0], dojo[1], 12, 10.5, 0, 1.5));
  // casas (machiya) ao longo do caminho principal (sul)
  let made = 0, tries = 0;
  const nH = bySize(o, [3, 5, 7]);
  while (made < nH && tries++ < 300) {
    const z = R.range(crossZ + 6, half - 7), side = R.chance(0.5) ? 1 : -1;
    const W = snapTo(R.range(7.5, 10.5)), D = snapTo(R.range(6, 7.5));
    const cx = mainX + side * (2.6 + D / 2 + 1.4), cz = z;
    const rot = side > 0 ? 270 : 90; // frente para o caminho
    const box = footBox(cx, cz, W, D, rot, 1.4);
    if (Math.abs(cx) + (box.x1 - box.x0) / 2 > half - 2 || Math.abs(cz) + (box.z1 - box.z0) / 2 > half - 2) continue;
    if (placed.some(p => overlap(box, p)) || !occ.free(box)) continue;
    const h = jpHouse(o, { origin: [r3(cx), r3(cz)], rotation: rot, seed: `${o.seed}-casa-${made}`, W, D });
    ents.push(...h.entities); reserve(box);
    // lanterna chōchin na fachada
    const [fx, fz] = frontOf(cx, cz, D, rot, 0.4);
    B.item('chochin', fx, 0, fz, 0, { params: { text: R.pick(['祭', '宿', '茶', '酒']), y: 2.4 } });
    made++;
  }
  // barraca do mercador (com vendedor) na praça do santuário
  const shop = shopData('general', 'medieval', { name: 'Barraca do mercador' });
  const st = [6.5, shrineZ + 9];
  if (occ.take('market-stall', st[0], st[1], 0, 0.5)) {
    B.item('market-stall', st[0], 0, st[1], Math.PI, { params: stallParamsAt(st[0], st[1], 'medieval'), extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Barraca do mercador' });
    npc({ B, L: 0, by: 0, R }, st[0], st[1] - 1.1, Math.PI, 'Mercador ' + R.pick(['Tanaka', 'Hiro', 'Kenji', 'Emi']), 'vendor', shop, 'feudal');
    B.item('komodaru', st[0] + 2, 0, st[1], 0, {}); occ.take('komodaru', st[0] + 2, st[1], 0, 0.1);
  }
  // cerejeiras e bambuzais
  for (let k = 0, t = 0; k < bySize(o, [12, 20, 28]) && t < 600; t++) {
    const x = R.range(-half + 3, half - 3), z = R.range(-half + 3, half - 3);
    if (pathDist(x, z) < 3.2) continue;
    const id = R.chance(0.65) ? 'sakura' : 'bamboo';
    if (!occ.take(id, x, z, 0, id === 'sakura' ? 1.4 : 0.6)) continue;
    B.item(id, x, 0, z, R.range(0, 6.28), { collider: id === 'sakura' ? 'markers' : 'none', params: { seed: R.int(1, 99) } });
    k++;
  }
  B.note(0, half - 3, { name: 'Entrada', title: 'Vila de ' + R.pick(['Kiyomizu', 'Hanamura', 'Takeshima', 'Kurokawa']), text: 'Pétalas de cerejeira caem sobre o caminho de terra. Ao norte, os torii levam ao santuário.', icon: '⛩️', hidden: false });
  return {
    entities: ents,
    scene: {
      name: 'Japão feudal',
      environment: { vista: 'mountains', sky: true, skyPreset: 'afternoon', timeOfDay: 17.6, ambient: 0.95, fog: { enabled: true, color: '#e9cbb5', density: 0.007, height: 3, falloff: 0.4, noise: 0.5 } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.5, layers: [{ type: 'leaves', intensity: 0.35 }] },
      background: { color: '#4a6b34' }, grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 5, minZ: -half - 5, size: size + 10 },
    },
  };
}

// ------------------------------------------------------------------ JAPÃO MODERNO (TÓQUIO)
function genTokyo(o, R) {
  const nbx = bySize(o, [2, 2, 3]), nbz = bySize(o, [1, 2, 2]);
  const block = 24, road = 7;
  const totX = nbx * block + (nbx + 1) * road, totZ = nbz * block + (nbz + 1) * road;
  const hx = totX / 2, hz = totZ / 2;
  const night = o.night ?? R.chance(0.6);
  const B = new Builder({ groupId: null, theme: 'japan' });
  const occ = new Occupancy();
  const lineX = k => -hx + k * (block + road) + road / 2, lineZ = k => -hz + k * (block + road) + road / 2;
  for (let k = 0; k <= nbz; k++) B.prop('floor', 0, 0.02, lineZ(k), 0, { name: 'Rua', collider: 'none', surface: 'stone', params: { w: totX, d: road, thickness: 0.1, material: 'asphalt' } });
  for (let k = 0; k <= nbx; k++) B.prop('floor', lineX(k), 0.025, 0, 0, { name: 'Rua', collider: 'none', surface: 'stone', params: { w: road, d: totZ, thickness: 0.1, material: 'asphalt' } });
  // faixas de pedestres nos cruzamentos
  for (let i = 0; i <= nbx; i++) for (let j = 0; j < nbz; j++) B.item('crosswalk', lineX(i), 0.035, lineZ(j) + road / 2 + 1.6, Math.PI / 2, { params: { w: 2.2, d: road - 0.6 } });
  const kinds = R.shuffle(['konbini', 'izakaya', 'apartment', 'apartment', 'ramen', 'shrine', 'apartment', 'konbini', 'izakaya']);
  let bi = 0;
  for (let bj = 0; bj < nbz; bj++) for (let bk = 0; bk < nbx; bk++) {
    const cx = -hx + road + bk * (block + road) + block / 2, cz = -hz + road + bj * (block + road) + block / 2;
    B.prop('floor', cx, 0.1, cz, 0, { name: 'Calçada', collider: 'none', surface: 'stone', params: { w: block, d: block, thickness: 0.1, material: 'concrete' } });
    // dois lotes por quadra, frente para a rua de baixo (+Z)
    for (const lx of [-block / 4, block / 4]) {
      const kind = bi === 0 ? 'konbini' : kinds[bi % kinds.length];
      const W = snapTo(R.range(9, 10.5)), D = kind === 'apartment' ? 10.5 : snapTo(R.range(10.5, 12));
      const ox = cx + lx, oz = cz + block / 2 - D / 2 - 2.2;
      const seed = `${o.seed}-tq-${bi}`;
      if (kind === 'shrine') {
        // pequeno santuário de bairro
        B.item('torii', ox, 0.1, oz + 3, 0, { collider: 'markers', params: { w: 3, h: 3.4 } });
        for (const s of [-1, 1]) B.item('stone-lantern', ox + s * 2.4, 0.1, oz + 1.5, 0, {});
        B.item('altar', ox, 0.1, oz - 2.5, 0, {}); B.item('sakura', ox - 3, 0.1, oz - 1, 0, { collider: 'markers', params: { seed: bi } });
        occ.add({ x0: ox - 4.5, x1: ox + 4.5, z0: oz - 4, z1: oz + 4 });
      } else {
        let res;
        if (kind === 'apartment') res = generateHouse({ style: 'modern', material: R.pick(['concrete', 'plaster', 'brick']), width: W, depth: D, floors: o.size === 'large' ? R.int(2, 3) : 2, roof: 'flat', origin: [r3(ox), r3(oz)], rotation: 0, seed, baseY: 0.1, theme: 'japan', doorType: 'sliding', furnish: o.furnish !== false, detail: 'light' });
        else if (kind === 'konbini') res = themedShop(o, { origin: [r3(ox), r3(oz)], rotation: 0, seed, W: 10.5, D: 10.5, front: 'konbini', title: R.pick(['Lawson-ya', 'FamiMart', '7-Eleven Shibuya']), entranceType: 'auto', baseY: 0.1 });
        else res = themedShop(o, { origin: [r3(ox), r3(oz)], rotation: 0, seed, W, D, front: 'dining', back: ['pro-kitchen', 'restroom'], culture: 'japanese', title: kind === 'ramen' ? R.pick(['Ramen Ichiban', 'Menya Tokyo']) : R.pick(['Izakaya Tanuki', 'Izakaya Kaze']), entranceType: 'sliding', baseY: 0.1 });
        B.ents.push(...res.entities);
        const bw = res.size?.[0] || W, bd = res.size?.[1] || D;
        occ.add({ x0: ox - bw / 2 - 0.3, x1: ox + bw / 2 + 0.3, z0: oz - bd / 2 - 0.3, z1: oz + bd / 2 + 0.3 });
        occ.add({ x0: ox - 1.6, x1: ox + 1.6, z0: oz + bd / 2, z1: oz + bd / 2 + 2 }); // frente da porta
        // letreiro vertical e ar-condicionado na fachada
        B.item('jp-sign', ox + bw / 2 - 0.4, 0.1, oz + bd / 2 + 0.35, 0, { params: { text: kind === 'konbini' ? 'コンビニ' : kind === 'ramen' ? 'ラーメン' : kind === 'izakaya' ? '居酒屋' : R.pick(KANJI), color: R.pick(['#ff3b30', '#0a84ff', '#ff9f0a', '#30d158']), y: 3.2 } });
        B.item('ac-unit', ox - bw / 2 - 0.2, 2.6, oz, Math.PI / 2 * -1, { collider: 'none' });
        if (kind === 'izakaya') for (const s of [-1, 1]) B.item('chochin', ox + s * 1.3, 0.1, oz + bd / 2 + 0.3, 0, { params: { text: '酒', y: 2.5 } });
      }
      // máquinas de bebidas na calçada (lojas)
      const vx = ox + (lx < 0 ? -1 : 1) * 3.6, vz = cz + block / 2 - 0.9;
      if (occ.take('vending-jp', vx, vz, Math.PI, 0.1)) B.item('vending-jp', vx, 0.1, vz, Math.PI, { name: 'Máquina de bebidas', extra: { interact: { type: 'shop', state: 'closed', shop: { kind: 'general', name: 'Máquina de bebidas', style: 'modern', items: [it('cha', 'Chá verde', '🍵', 2, 'Bebidas'), it('cafe', 'Café em lata', '☕', 2, 'Bebidas'), it('ramune', 'Ramune', '🥤', 2, 'Bebidas'), it('agua', 'Água', '💧', 1, 'Bebidas')] } } }, params: { color: R.pick(['#e8edf2', '#d62828', '#1d3557']) } });
      bi++;
    }
  }
  // postes com fios ao longo das ruas horizontais (fios ligando os postes)
  for (let j = 0; j <= nbz; j++) {
    const z = j < nbz ? lineZ(j) + road / 2 + 0.45 : lineZ(j) - road / 2 - 0.45;
    const xs = []; for (let x = -hx + 3; x < hx - 2; x += 11) xs.push(x);
    const ok = xs.filter(x => occ.take('utility-pole', x, z, 0, 0.1));
    for (const x of ok) B.item('utility-pole', x, 0.1, z, 0, {});
    for (let i = 0; i + 1 < ok.length; i++) { const L = ok[i + 1] - ok[i]; B.item('power-wires', ok[i], 0.1, z, Math.PI / 2, { params: { l: r3(L), sag: 0.7, n: 3, y: 8.4 } }); }
  }
  // carrinho de lámen + vendedor, caixa de correio, bicicletas, carros, sacos de lixo
  const ypos = [lineX(1) + road / 2 + 2.2, lineZ(0) + road / 2 + 2.6];
  if (occ.take('ramen-yatai', ypos[0], ypos[1], 0, 0.6)) {
    const shop = shopData('restaurant', 'modern', { culture: 'japanese', name: 'Yatai do Sr. Goro' });
    B.item('ramen-yatai', ypos[0], 0.1, ypos[1], 0, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Carrinho de lámen' });
    npc({ B, L: 0, by: 0.08, R }, ypos[0], ypos[1] - 1.1, 0, 'Sr. Goro', 'vendor', shop, 'moderno');
    for (const dx of [-0.6, 0, 0.6]) if (occ.take('stool', ypos[0] + dx, ypos[1] + 1.1, 0, 0)) B.item('stool', ypos[0] + dx, 0.1, ypos[1] + 1.1, 0, {});
  }
  for (let k = 0; k < bySize(o, [4, 7, 10]); k++) {
    const id = R.pick(['bicycle', 'trash-bags', 'mailbox-jp', 'bicycle', 'potted-plant']);
    const x = R.range(-hx + 4, hx - 4), z = lineZ(R.int(0, nbz)) + road / 2 + R.range(0.6, 1.4);
    const rot = id === 'bicycle' ? Math.PI / 2 : R.range(0, 6.28);
    if (id === 'bicycle') { if (occ.take('veh:bicycle', x, z, rot, 0.15)) B.vehicle('bicycle', x, 0.1, z, rot, { color: R.pick(['#1f7a46', '#c8202a', '#2a4f8a', '#e8e8e4', '#202020']) }); continue; }
    if (occ.take(id, x, z, rot, 0.15)) B.item(id, x, 0.1, z, rot, {});
  }
  for (let k = 0; k <= nbz; k++) for (let m = 0; m < nbx; m++) {
    const x = -hx + road + m * (block + road) + R.range(3, block - 3), z = lineZ(k) + road / 2 - 1.2;
    if (R.chance(0.6) && occ.take('veh:sedan', x, z, Math.PI / 2, 0.3)) { const v = pickCar(R); B.vehicle(v.kind, x, 0.02, z, Math.PI / 2, { color: v.color }); }
  }
  if (night && o.lights !== false) for (let i = 0; i <= nbx; i++) for (let j = 0; j <= nbz; j++) {
    const x = lineX(i) + road / 2 + 0.6, z = lineZ(j) + road / 2 + 0.6;
    if (!occ.take('streetlight', x, z, 0, 0.3)) continue;
    B.item('streetlight', x, 0.1, z, Math.PI * 1.25, {});
    if ((i + j) % 2 === 0) B.light(x - 0.8, 5.4, z - 0.8, { kelvin: 4200, intensity: 6, distance: 13, name: 'Poste' });
  }
  B.note(0, hz - 2, { name: 'Entrada', title: R.pick(['Shimokitazawa', 'Kōenji', 'Yanaka', 'Sangenjaya']), text: 'Ruas estreitas, fios cruzando o céu e o zumbido das máquinas de bebidas.', icon: '🗼', hidden: false });
  return {
    entities: B.ents,
    scene: {
      name: 'Tóquio',
      environment: { vista: 'skyline', sky: true, skyPreset: night ? 'night' : 'afternoon', timeOfDay: night ? 21.5 : 15.5, ambient: night ? 0.75 : 1, fog: { enabled: night, color: '#2c3446', density: 0.008, height: 4, falloff: 0.3, noise: 0.4 } },
      vision: { fogOfWar: true, globalLight: !night },
      weather: { type: night && R.chance(0.4) ? 'rain' : 'none', intensity: 0.4 },
      background: { color: '#2e3034' }, grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -Math.max(hx, hz) - 5, minZ: -Math.max(hx, hz) - 5, size: Math.max(totX, totZ) + 10 },
    },
  };
}

// ------------------------------------------------------------------ CYBERPUNK
function genCyber(o, R) {
  const nb = bySize(o, [2, 3, 4]);
  const lotW = 12, lotD = 12, avenue = 11;
  const len = nb * (lotW + 2) + 6;
  const hz = len / 2;
  const B = new Builder({ groupId: null, theme: 'cyber' });
  const occ = new Occupancy();
  // avenida molhada (asfalto escuro) + calçadas
  B.prop('floor', 0, 0.02, 0, 0, { name: 'Avenida', collider: 'none', surface: 'stone', params: { w: avenue, d: len + 30, thickness: 0.1, material: 'asphalt', color: '#3a3c48' } });
  for (const s of [-1, 1]) B.prop('floor', s * (avenue / 2 + lotD + 1.5), 0.08, 0, 0, { name: 'Calçada', collider: 'none', surface: 'stone', params: { w: lotD * 2 + 3, d: len + 30, thickness: 0.1, material: 'concrete', color: '#5a5c66' } });
  const types = R.shuffle(['cyber-bar', 'ripper', 'capsules', 'arcade', 'dining', 'cyber-bar', 'ripper', 'capsules', ...(registerRoomTypeHas('club-floor') ? ['club-floor'] : [])]); // V5 (pacote P): boate
  let bi = 0;
  const lightSpots = [];
  for (const s of [-1, 1]) for (let k = 0; k < nb; k++) {
    const front = types[bi % types.length];
    const cx = s * (avenue / 2 + 1.8 + lotD / 2), cz = -hz + 3 + lotW / 2 + k * (lotW + 2);
    const rot = s > 0 ? 270 : 90; // fachada para a avenida
    const title = { 'cyber-bar': R.pick(['Bar Afterlife', 'Neon Coffin', 'Bar 2077']), ripper: R.pick(['Clínica Ripper', 'Cromo & Carne']), capsules: 'Hotel-Cápsula Sono', arcade: 'Fliperama Pixel', dining: 'Noodles 24h', 'club-floor': R.pick(['Neon Pulse', 'Club Sintético', 'Vórtex 2088']) }[front];
    const res = themedShop(o, { origin: [r3(cx), r3(cz)], rotation: rot, seed: `${o.seed}-cy-${bi}`, W: lotW - 0.5, D: lotD - 0.5, front, back: front === 'dining' ? ['pro-kitchen', 'restroom'] : ['stockroom', 'restroom'], culture: front === 'dining' ? 'japanese' : null, title, theme: 'cyber', entranceType: R.pick(['rollup', 'auto', 'metal']), material: R.pick(['concrete', 'metal']), baseY: 0.08 });
    for (const e of res.entities) if (e.kind === 'wall' && /externa/.test(e.name || '')) e.color = R.pick(['#5a5f6e', '#4a4f5c', '#6a5f78']);
    B.ents.push(...res.entities);
    occ.add({ x0: cx - lotD / 2 - 0.3, x1: cx + lotD / 2 + 0.3, z0: cz - lotW / 2 - 0.3, z1: cz + lotW / 2 + 0.3 });
    const fx = cx - s * (lotD / 2 + 1.2);
    occ.add({ x0: fx - 1.4, x1: fx + 1.4, z0: cz - 1.8, z1: cz + 1.8 });
    // letreiros neon animados na fachada (acima da porta e na quina)
    const fz = cx - s * (lotD / 2 - 0.25 + 0.02);
    const signRot = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    B.item('neon-anim', fz - s * 0.32, 0.08, cz, signRot, { params: { text: (title || R.pick(CYBER_WORDS)).toUpperCase().slice(0, 14), color: R.pick(NEONS), mode: R.pick(['flicker', 'scroll', 'cycle']), w: 3.2, y: 3.4 } });
    B.item('neon-anim', fz - s * 0.32, 0.08, cz + R.pick([-1, 1]) * 4, signRot, { params: { text: R.pick(CYBER_WORDS), color: R.pick(NEONS), mode: R.pick(['flicker', 'cycle']), w: 2.2, y: 2.6 + R.range(0, 1.2) } });
    B.item('ac-unit', fz - s * 0.25, 3.0, cz + R.range(-4, 4), signRot, { collider: 'none' });
    lightSpots.push([fx + s * 0.4, cz]);
    bi++;
  }
  // arranha-céus de fundo (fora da área de jogo): o "skyline"
  const ring = Math.max(hz, avenue / 2 + lotD * 2) + 34;
  for (let k = 0, t = 0; k < bySize(o, [8, 11, 14]) && t < 200; t++) {
    const a = R.range(0, Math.PI * 2), rr = ring + R.range(0, 12);
    const x = Math.cos(a) * rr * 0.8, z = Math.sin(a) * rr;
    if (!occ.take('megatower', x, z, 0, 2.5)) continue;
    B.item('megatower', x, 0, z, 0, { params: { w: r3(R.range(10, 14)), d: r3(R.range(10, 14)), h: r3(R.range(45, 110)), v: R.int(0, 3), neon: R.pick(NEONS) } });
    k++;
  }
  // rua: hologramas, drones, vapor, barracas, poças, lixo, máquinas
  for (let k = 0; k < bySize(o, [2, 3, 4]); k++) { const z = -hz + 6 + k * (len - 12) / Math.max(1, bySize(o, [2, 3, 4]) - 1); const x = R.pick([-1, 1]) * (avenue / 2 - 1.1); if (occ.take('hologram', x, z, 0, 0.4)) B.item('hologram', x, 0.02, z, 0, { params: { kind: R.int(0, 2), h: r3(R.range(2.2, 3.4)) } }); }
  for (let k = 0; k < bySize(o, [2, 3, 4]); k++) B.item('drone', R.range(-3, 3), 0.02, R.range(-hz + 4, hz - 4), 0, { params: { y: r3(R.range(4, 7)) } });
  for (let k = 0; k < bySize(o, [3, 4, 6]); k++) {
    const x = R.range(-avenue / 2 + 1.5, avenue / 2 - 1.5), z = R.range(-hz + 3, hz - 3);
    if (!occ.take('steam-vent', x, z, 0, 0.2)) continue;
    B.item('steam-vent', x, 0.02, z, 0, {});
    B.emitter(x, 0.05, z, { effect: 'smoke', size: [0.6, 2.2, 0.6], intensity: 0.35, color: '#b8b8c8', name: 'Vapor' });
  }
  for (let k = 0; k < bySize(o, [2, 3, 4]); k++) {
    const s = R.pick([-1, 1]), x = s * (avenue / 2 + 1.0), z = R.range(-hz + 4, hz - 4);
    if (!occ.take('street-stall', x, z, Math.PI / 2, 0.5)) continue;
    const shop = { kind: 'restaurant', name: 'Barraca de rua', style: 'modern', items: [it('esp', 'Espetinho sintético', '🍢', 4, 'Comida', { spawn: 'food-churrasco' }), it('nood', 'Noodles', '🍜', 6, 'Comida', { spawn: 'food-ramen' }), it('ener', 'Energético', '⚡', 3, 'Bebidas', { spawn: 'food-water' })] };
    B.item('street-stall', x, 0.08, z, s > 0 ? -Math.PI / 2 : Math.PI / 2, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Barraca de rua', params: { color: R.pick(NEONS) } });
    npc({ B, L: 0, by: 0.06, R }, x + s * 1.0, z, s > 0 ? -Math.PI / 2 : Math.PI / 2, 'Vendedor(a) ' + R.pick(['Zed', 'Mei', 'Rook', 'Ivy', 'Taro']), 'vendor', shop, 'cyberpunk');
  }
  for (let k = 0; k < bySize(o, [8, 12, 16]); k++) { const x = R.range(-avenue / 2 + 0.8, avenue / 2 - 0.8), z = R.range(-hz, hz); B.item('puddle', x, 0.02, z, R.range(0, 6.28), { params: { s: r3(R.range(1.2, 3.2)) } }); }
  for (let k = 0; k < bySize(o, [5, 8, 10]); k++) {
    const id = R.pick(['trash-bags', 'dumpster', 'vending-jp', 'trash-bags', 'plastic-crate']);
    const s = R.pick([-1, 1]), x = s * (avenue / 2 + R.range(0.6, 1.4)), z = R.range(-hz + 2, hz - 2), rot = s > 0 ? -Math.PI / 2 : Math.PI / 2;
    if (occ.take(id, x, z, rot, 0.15)) B.item(id, x, 0.08, z, rot, id === 'vending-jp' ? { params: { color: R.pick(['#15161c', '#2b1d3a']) } } : {});
  }
  // fios atravessando a avenida
  for (let k = 0; k < nb; k++) { const z = -hz + 6 + k * (lotW + 2); B.item('power-wires', -avenue / 2 - 1.6, 0.02, z, Math.PI / 2, { params: { l: avenue + 3.2, sag: 1.2, n: 4, y: r3(R.range(6, 8)), color: '#0a0a0a' } }); }
  // luzes coloridas da rua (poucas: orçamento)
  if (o.lights !== false) lightSpots.slice(0, bySize(o, [4, 6, 8])).forEach(([x, z], k) => B.light(x, 3.2, z, { color: NEONS[k % NEONS.length], intensity: 6, distance: 13, name: 'Neon da rua', animation: k % 3 === 0 ? 'flicker' : 'none', animStrength: 0.25 }));
  B.note(0, hz - 1, { name: 'Entrada', title: R.pick(['Distrito 9', 'Kabukichō 2088', 'Setor Néon', 'Baixa Night City']), text: 'Chuva ácida, neon refletindo nas poças e drones vigiando de cima.', icon: '🌃', hidden: false });
  return {
    entities: B.ents,
    scene: {
      name: 'Cyberpunk',
      environment: { vista: 'skyline', sky: true, skyPreset: 'night', timeOfDay: 23, ambient: 0.65, fog: { enabled: true, color: '#2a1838', density: 0.018, height: 6, falloff: 0.25, noise: 0.6 } },
      vision: { fogOfWar: true, globalLight: false },
      weather: { type: 'rain', intensity: 0.65, wetGround: 1 },
      background: { color: '#14121a' }, grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -hz - 10, minZ: -hz - 10, size: len + 20 },
    },
  };
}

registerMapType({ id: 'japan-feudal', label: 'Japão feudal', icon: '⛩️', desc: 'Vila com casas de shoji e tatame, dojo, santuário com torii e pagode, jardim zen, lago com ponte arqueada e cerejeiras', cat: 'tema', era: 'feudal' }, genFeudal);
registerMapType({ id: 'japan-modern', label: 'Tóquio', icon: '🗼', desc: 'Ruas estreitas com konbini, izakaya, lámen, máquinas de bebidas, letreiros verticais, postes e fios', cat: 'tema', era: 'moderno' }, genTokyo);
registerMapType({ id: 'cyberpunk', label: 'Cyberpunk', icon: '🌃', desc: 'Avenida molhada com neon animado, hologramas, drones, arranha-céus, bar, ripperdoc, hotel-cápsula e fliperama', cat: 'tema', era: 'cyberpunk' }, genCyber);
export { genFeudal, genTokyo, genCyber };
// V6 (25): peças reaproveitadas pelos mapas temáticos no padrão das cidades/vilas (build/themeCity.js, que registra os
// mesmos ids de mapa por cima destes)
export { jpHouse, themedShop, npc as themeNpc, NEONS, CYBER_WORDS, it as shopItem, counterBack, warmLight, wallMany, panels, eraOf };
