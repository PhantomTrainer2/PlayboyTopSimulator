// Estabelecimentos com interiores ricos (estilo Dungeon Alchemist): hospital, escola, biblioteca, açougue,
// mercado pequeno e grande, shopping, restaurantes de várias culturas, lojas (roupas, armas, acessórios,
// cabeleireiro, armazém) — moderno ou medieval, aleatório pela semente. Dados puros (sem THREE).
// Registra tipos de mapa (registerMapType) e tipos de cômodo (registerRoomType) em engine/generators.js.
import {
  buildFromPlan, registerRoomType, registerMapType, defaultLights, makeRng, snapTo, clamp, r3, bySize,
  boundsOf, terrainEntity, Builder, Occupancy, FLOOR_H, PACK_FOOTPRINTS, pickCar,
} from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { shopData, SHOPS } from './catalog.js';

export const CULTURES = [
  { id: 'italian', label: 'Italiano 🇮🇹' }, { id: 'japanese', label: 'Japonês 🇯🇵' }, { id: 'chinese', label: 'Chinês 🇨🇳' },
  { id: 'mexican', label: 'Mexicano 🇲🇽' }, { id: 'brazilian', label: 'Brasileiro 🇧🇷' }, { id: 'arab', label: 'Árabe 🕌' },
  { id: 'modern', label: 'Contemporâneo' }, { id: 'medieval', label: 'Taverna medieval 🍺' },
];

// ------------------------------------------------------------------ utilidades de mobília
/** Iluminação de salões grandes: painéis no teto (moderno) ou lustres (medieval) + poucas luzes reais. */
function hallLights(ctx, maxLights = 3) {
  const { B, F, L, by, modern, circuit, rect: r } = ctx;
  const w = r.x1 - r.x0, d = r.z1 - r.z0;
  const nx = clamp(Math.round(w / 4.5), 1, 4), nz = clamp(Math.round(d / 4.5), 1, 3);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = r.x0 + (i + 0.5) * w / nx, z = r.z0 + (j + 0.5) * d / nz;
    if (modern) F.deco('ceiling-panel', x, z, w >= d ? 0 : Math.PI / 2, { circuit });
    else if ((i + j) % 2 === 0) F.deco('chandelier', x, z, 0, {});
  }
  const n = clamp(Math.ceil((w * d) / 45), 1, maxLights);
  const long = w >= d;
  for (let k = 0; k < n; k++) {
    const f = (k + 0.5) / n;
    const x = long ? r.x0 + w * f : (r.x0 + r.x1) / 2, z = long ? (r.z0 + r.z1) / 2 : r.z0 + d * f;
    B.light(x, by + 2.6, z, modern ? { kelvin: 4300, intensity: 4.5, distance: 10, level: L, name: 'Luz do salão', circuit } : { kelvin: 1900, intensity: 5, distance: 10, level: L, name: 'Lustre', animation: 'flicker' });
  }
}
/** NPC (vendedor, cabeleireiro, garçom…) virado para +Z local da sala. */
function npc(ctx, x, z, rot, name, role, shop = null) {
  const { B, L, by } = ctx;
  const [X, Z] = B.P(x, z);
  const dx = Math.sin(rot), dz = Math.cos(rot);
  const wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
  return B.push(createEntity('token', {
    name, position: [r3(X), r3(by + B.baseY + (L === 0 ? 0.02 : 0)), r3(Z)], facing: r3(Math.atan2(wz, wx)), disposition: 'neutral', level: L, groupId: B.groupId,
    npc: { role, seed: Math.floor(ctx.R.next() * 1e9) }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, ...(shop ? { shop } : {}),
  }));
}
/**
 * Balcão encostado numa parede com espaço para o atendente atrás (procura no fundo e depois nas laterais,
 * longe das portas). Retorna { c, nx, nz, rot } (posição do atendente) ou null.
 */
function placeCounter(ctx, counterId, opts = {}) {
  const { F, R } = ctx;
  const i = F.inner;
  const len = (PACK_FOOTPRINTS[counterId] || [2])[0];
  const gap = 1.35;
  const cand = [];
  for (let t = i.x0 + len / 2 + 0.2; t <= i.x1 - len / 2 - 0.2 + 1e-6; t += 0.5) cand.push({ x: t, z: i.z0 + gap, rot: 0, nx: t, nz: i.z0 + 0.5, behind: { x0: t - len / 2, x1: t + len / 2, z0: i.z0, z1: i.z0 + gap - 0.4 }, pri: Math.abs(t - (i.x0 + i.x1) / 2) });
  for (let t = i.z0 + len / 2 + 0.2; t <= i.z1 - len / 2 - 1.2 + 1e-6; t += 0.5) {
    cand.push({ x: i.x0 + gap, z: t, rot: Math.PI / 2, nx: i.x0 + 0.5, nz: t, behind: { x0: i.x0, x1: i.x0 + gap - 0.4, z0: t - len / 2, z1: t + len / 2 }, pri: 10 + Math.abs(t - i.z0) });
    cand.push({ x: i.x1 - gap, z: t, rot: -Math.PI / 2, nx: i.x1 - 0.5, nz: t, behind: { x0: i.x1 - gap + 0.4, x1: i.x1, z0: t - len / 2, z1: t + len / 2 }, pri: 10.2 + Math.abs(t - i.z0) });
  }
  cand.sort((a, b) => a.pri - b.pri + (R.next() - 0.5) * 0.4);
  for (const k of cand) {
    if (!F.fits(k.behind)) continue;
    const c = F.place(counterId, k.x, k.z, k.rot, opts);
    if (!c) continue;
    F.reserve(k.behind);
    return { c, nx: k.nx, nz: k.nz, rot: k.rot };
  }
  return null;
}
/** Balcão com vendedor atrás. */
function counterWithClerk(ctx, counterId, kind, { name = null, role = 'vendor', npcName = null, culture = null } = {}) {
  const { modern, R } = ctx;
  const shop = shopData(kind, modern ? 'modern' : 'medieval', { name, culture });
  const p = placeCounter(ctx, counterId, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: shop.name });
  if (!p) return null;
  npc(ctx, p.nx, p.nz, p.rot, npcName || `${SHOPS[kind]?.npc || 'Atendente'} ${R.pick(['Ana', 'Bia', 'Caio', 'Davi', 'Eva', 'Gil', 'Iara', 'Léo', 'Mara', 'Rui', 'Téo', 'Zeca'])}`, role, shop);
  return p.c;
}
const wallMany = (F, ids, n = 99) => { let k = 0; for (const id of ids) { if (k >= n) break; if (F.wallItem(id)) k++; } return k; };

// ------------------------------------------------------------------ tipos de cômodo
const T = (type, def) => registerRoomType(type, def);
T('reception', { label: 'Recepção', hub: true, floor: { modern: 'marble', medieval: 'stone' }, lights: hallLights, furnish(ctx) {
  const { F, modern } = ctx;
  if (modern) { F.wallItem('reception-desk', { sides: ['back'] }); wallMany(F, ['waiting-chairs', 'waiting-chairs', 'potted-plant', 'vending-machine', 'potted-plant']); }
  else { F.wallItem('table-long', { sides: ['back'] }); wallMany(F, ['bench-wood', 'bench-wood', 'candelabra', 'shelf-potions']); }
} });
T('ward', { label: 'Enfermaria', leaf: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  for (let k = 0; k < 4; k++) {
    const s = F.wallItem(modern ? 'hospital-bed' : 'bed-medieval', { sides: ['back', 'front'] });
    if (!s) break;
    if (modern) { const off = (k % 2 ? -1 : 1) * 0.75; F.place('iv-stand', s.x + off * Math.cos(s.rot), s.z - off * Math.sin(s.rot), 0, {}); }
  }
  if (modern) wallMany(F, ['heart-monitor', 'medical-cabinet', 'privacy-curtain']); else wallMany(F, ['shelf-potions', 'cauldron', 'candelabra']);
} });
T('surgery', { label: 'Centro cirúrgico', leaf: true, windows: false, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  if (modern) { const s = F.centerItem('operating-table'); if (s) F.deco('surgical-lamp', s.x, s.z, 0, {}); wallMany(F, ['heart-monitor', 'medical-cabinet', 'prep-table', 'iv-stand', 'commercial-sink']); }
  else { F.centerItem('torture-table'); wallMany(F, ['shelf-potions', 'brazier', 'crate-wood']); }
} });
T('doctor', { label: 'Consultório', leaf: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  if (modern) { wallMany(F, ['desk-office', 'stretcher', 'medical-cabinet', 'potted-plant']); const s = F.wallSpot(0.9, 0.08, false, ['left', 'right', 'back']); if (s) F.deco('xray-viewer', s.x, s.z, s.rot, {}); }
  else wallMany(F, ['table-long', 'bookshelf-old', 'shelf-potions', 'chair-wood']);
} });
T('pharmacy', { label: 'Farmácia', floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  counterWithClerk(ctx, 'shop-counter', 'pharmacy', { role: 'pharmacist' });
  wallMany(ctx.F, ctx.modern ? ['medical-cabinet', 'medical-cabinet', 'display-fridge'] : ['shelf-potions', 'shelf-potions', 'cauldron']);
} });
T('restroom', { label: 'Banheiro', leaf: true, smallWindow: true, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  if (modern) wallMany(F, ['toilet', 'toilet', 'sink-bathroom', 'sink-bathroom', 'toilet']); else wallMany(F, ['barrel-wine', 'sack']);
} });
T('classroom', { label: 'Sala de aula', leaf: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern, R } = ctx;
  const i = F.inner;
  // V5 (31): a lousa fica na parede de FRENTE para os alunos — nunca atrás das carteiras.
  // Escolhe a parede da lousa (de preferência a menor, para a sala ficar "funda"; o fundo −Z primeiro) e
  // monta tudo no referencial dela: professor perto da lousa, carteiras olhando para ela.
  // (a carteira escolar tem o assento em +Z local e a mesa em −Z: o aluno olha para −Z, ou seja, a
  //  carteira com a MESMA rotação da lousa encara a lousa)
  const w = i.x1 - i.x0, d = i.z1 - i.z0;
  const order = ['back', 'front', 'left', 'right'].sort((a, b) => {
    const depth = s => (s === 'back' || s === 'front' ? d : w);
    return depth(b) - depth(a) || (a === 'back' ? -1 : b === 'back' ? 1 : 0);
  });
  const s = F.wallSpot(3.0, 0.1, false, order) || F.wallSpot(2.0, 0.1, false, order);
  if (!s) return; // sem parede livre para a lousa: sala sem carteiras (melhor vazia do que de costas)
  F.deco(modern ? 'chalkboard' : 'banner', s.x, s.z, s.rot, { params: modern ? { text: R.pick(['Aula de hoje', 'História', 'Matemática', 'Ciências', 'Geografia']) } : { color: '#2f5d8c' } });
  // eixo "para dentro da sala" a partir da lousa (frente da lousa = +Z local girado)
  const fx = Math.round(Math.sin(s.rot)), fz = Math.round(Math.cos(s.rot));
  const along = s.side === 'back' || s.side === 'front';
  const depth = along ? d : w, span = along ? w : d;
  // u = distância da parede da lousa, v = posição ao longo dela → retângulo no plano da sala
  const rectAt = (u0, u1, v0, v1) => {
    if (s.side === 'back') return { x0: i.x0 + v0, x1: i.x0 + v1, z0: i.z0 + u0, z1: i.z0 + u1 };
    if (s.side === 'front') return { x0: i.x0 + v0, x1: i.x0 + v1, z0: i.z1 - u1, z1: i.z1 - u0 };
    if (s.side === 'left') return { x0: i.x0 + u0, x1: i.x0 + u1, z0: i.z0 + v0, z1: i.z0 + v1 };
    return { x0: i.x1 - u1, x1: i.x1 - u0, z0: i.z0 + v0, z1: i.z0 + v1 };
  };
  const tx = s.x + fx * 1.15, tz = s.z + fz * 1.15;
  F.place(modern ? 'teacher-desk' : 'table-long', tx, tz, s.rot + Math.PI, { pad: 0.2 });
  const g = rectAt(2.4, depth - 0.9, 0.5, span - 0.5);
  F.grid(modern ? 'school-desk' : 'stool', { ...g, rot: s.rot, gapX: 0.6, gapZ: 0.5, max: 20 });
  wallMany(F, modern ? ['bookshelf-modern', 'globe', 'potted-plant'] : ['bookshelf-old', 'candelabra'], 2);
} });
T('teachers', { label: 'Sala dos professores', leaf: true, floor: { modern: 'carpet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  F.tableSet(modern ? 'dining-table' : 'table-long', modern ? 'chair-modern' : 'bench-wood', 4, null, { food: ['food-coffee', 'food-cake'] });
  wallMany(F, modern ? ['bookshelf-modern', 'filing-cabinet', 'locker', 'fridge'] : ['bookshelf-old', 'cupboard-old']);
} });
T('school-hall', { label: 'Pátio / corredor', hub: true, bare: true, floor: { modern: 'tiles', medieval: 'stone' }, lights: hallLights, furnish(ctx) {
  const { F, modern } = ctx;
  wallMany(F, modern ? ['locker', 'locker', 'locker', 'trash-can', 'potted-plant', 'vending-machine'] : ['bench-wood', 'banner', 'weapon-rack'], 5);
} });
T('library-hall', { label: 'Biblioteca', hub: true, floor: { modern: 'carpet', medieval: 'planks' }, lights: hallLights, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  const mid = (i.x0 + i.x1) / 2;
  // fileiras de estantes no fundo, mesas de leitura na frente
  const shelfZ1 = i.z0 + (i.z1 - i.z0) * 0.55;
  F.grid('library-shelf', { x0: i.x0 + 0.6, x1: i.x1 - 0.6, z0: i.z0 + 0.6, z1: shelfZ1, rot: 0, gapX: 1.0, gapZ: 1.3, max: 10 });
  F.grid('reading-table', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: shelfZ1 + 0.8, z1: i.z1 - 1.4, rot: 0, gapX: 1.6, gapZ: 1.5, max: 4 });
  F.place(modern ? 'card-catalog' : 'chest-drawers-old', mid + 2.5, i.z1 - 0.6, Math.PI, {});
  wallMany(F, modern ? ['armchair', 'armchair', 'potted-plant', 'globe'] : ['armchair', 'candelabra', 'bookshelf-old'], 3);
} });
T('archive', { label: 'Arquivo', leaf: true, windows: false, floor: { modern: 'concrete', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  wallMany(F, modern ? ['filing-cabinet', 'filing-cabinet', 'bookshelf-modern', 'bookshelf-modern', 'filing-cabinet', 'plastic-crate'] : ['bookshelf-old', 'bookshelf-old', 'crate-wood', 'chest-drawers-old']);
} });
T('librarian', { label: 'Balcão da bibliotecária', leaf: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  wallMany(F, modern ? ['desk-office', 'bookshelf-modern', 'filing-cabinet'] : ['table-long', 'bookshelf-old', 'candelabra']);
} });
T('butcher-shop', { label: 'Açougue', hub: true, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  counterWithClerk(ctx, modern ? 'meat-counter' : 'butcher-block', 'butcher', { role: 'butcher' });
  wallMany(F, modern ? ['display-fridge', 'freezer-chest', 'potted-plant'] : ['barrel-wine', 'sack', 'crate-wood']);
} });
T('cold-room', { label: 'Câmara fria', leaf: true, windows: false, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  F.grid('meat-hooks', { x0: i.x0 + 0.5, x1: i.x1 - 0.5, z0: i.z0 + 0.6, z1: i.z1 - 1.2, rot: 0, gapX: 0.8, gapZ: 1.2, max: 4 });
  wallMany(F, modern ? ['freezer-chest', 'plastic-crate'] : ['barrel-wine', 'crate-wood'], 2);
} });
T('butcher-prep', { label: 'Preparo', leaf: true, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  wallMany(ctx.F, ctx.modern ? ['butcher-block', 'prep-table', 'commercial-sink', 'fridge'] : ['butcher-block', 'table-long', 'barrel-wine']);
} });
T('market-floor', { label: 'Salão de vendas', hub: true, floor: { modern: 'tiles', medieval: 'cobblestone' }, lights: c => hallLights(c, 4), furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  // caixas perto da entrada (frente), gôndolas em corredores, expositores no fundo
  const nCheck = clamp(Math.floor((i.x1 - i.x0) / 4.5), 1, 4);
  for (let k = 0; k < nCheck; k++) {
    const x = i.x0 + (k + 0.5) * (i.x1 - i.x0) / nCheck;
    if (k === 0 && modern) {
      const shop = shopData('market', 'modern');
      if (F.place('checkout-counter', x, i.z1 - 2.2, Math.PI, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Caixa' })) npc(ctx, x + 0.3, i.z1 - 3.1, Math.PI, 'Caixa ' + ctx.R.pick(['Lu', 'Dani', 'Beto', 'Rô']), 'cashier', shop);
    } else if (k === 0) {
      const shop = shopData('market', 'medieval', { name: 'Banca do mercador' });
      if (F.place('market-stall', x, i.z1 - 2.4, Math.PI, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Banca do mercador' })) npc(ctx, x, i.z1 - 3.6, Math.PI, 'Mercador ' + ctx.R.pick(['Odo', 'Bertha', 'Ulric', 'Mirela']), 'vendor', shop);
    } else F.place(modern ? 'checkout-counter' : 'market-stall', x, i.z1 - 2.2, Math.PI, {});
  }
  wallMany(F, modern ? ['display-fridge', 'display-fridge', 'display-fridge', 'freezer-chest'] : ['barrel-wine', 'crate-wood', 'sack', 'hay-bale'], modern ? 4 : 3);
  F.grid(modern ? 'grocery-shelf' : 'market-stall', { x0: i.x0 + 1.2, x1: i.x1 - 1.2, z0: i.z0 + 1.6, z1: i.z1 - 3.6, rot: Math.PI / 2, gapX: 1.6, gapZ: 1.4, max: modern ? 36 : 18 });
  if (modern) F.grid('produce-stand', { x0: i.x0 + 0.8, x1: i.x0 + 4, z0: i.z1 - 3.4, z1: i.z1 - 2.6, rot: 0, gapX: 0.6, gapZ: 1, max: 2 });
  if (modern) for (let k = 0; k < 2; k++) F.place('shopping-cart', i.x1 - 0.6 - k * 0.5, i.z1 - 0.8, 0, {});
} });
T('stockroom', { label: 'Estoque', leaf: true, windows: false, floor: { modern: 'concrete', medieval: 'planks' }, furnish(ctx) {
  wallMany(ctx.F, ctx.modern ? ['plastic-crate', 'plastic-crate', 'kitchen-cabinet', 'freezer-chest', 'filing-cabinet', 'plastic-crate'] : ['crate-wood', 'crate-wood', 'barrel-wine', 'sack', 'keg']);
} });
T('mall-hall', { label: 'Corredor do shopping', hub: true, floor: { modern: 'marble', medieval: 'cobblestone' }, lights: c => hallLights(c, 4), furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner, cx = (i.x0 + i.x1) / 2, cz = (i.z0 + i.z1) / 2;
  // fonte e quiosque no eixo do corredor, onde não há porta de loja; bancos e plantas entre eles
  const zs = [];
  for (let z = i.z0 + 2; z <= i.z1 - 2; z += 0.5) zs.push(z);
  const byCenter = zs.sort((a, b) => Math.abs(a - cz) - Math.abs(b - cz));
  let f = null; for (const z of byCenter) if ((f = F.place('mall-fountain', cx, z, 0, { pad: 0.05 }))) break;
  for (const z of byCenter.filter(z => !f || Math.abs(z - f.z) > 3.5)) if (F.place('kiosk', cx, z, R.chance(0.5) ? 0 : Math.PI, { pad: 0.3, extra: { interact: { type: 'shop', state: 'closed', shop: shopData('snacks', 'modern', { name: 'Quiosque' }) } } })) break;
  for (const z of byCenter.slice(0, 40)) { if (F.items.length > 14) break; if (R.chance(0.35)) F.place(R.chance(0.5) ? 'bench-park' : 'potted-plant', cx + R.pick([-2, 2]), z, Math.PI / 2, { pad: 0.15 }); }
} });
T('food-court', { label: 'Praça de alimentação', hub: true, floor: { modern: 'tiles', medieval: 'planks' }, lights: c => hallLights(c, 3), furnish(ctx) {
  const { F } = ctx;
  const i = F.inner;
  const nx = Math.max(1, Math.floor((i.x1 - i.x0 - 1) / 3.2)), nz = Math.max(1, Math.floor((i.z1 - i.z0 - 1.6) / 2.6));
  let served = 0;
  for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
    const x = i.x0 + 0.5 + (a + 0.5) * (i.x1 - i.x0 - 1) / nx, z = i.z0 + 0.8 + (b + 0.5) * (i.z1 - i.z0 - 1.6) / nz;
    const box = { x0: x - 1.15, x1: x + 1.15, z0: z - 1.0, z1: z + 1.0 };
    if (!F.fits(box)) continue;
    F.reserve(box);
    F.tableSet('restaurant-table', 'chair-modern', 4, { x, z, rot: 0, rot90: false }, { tableParams: { style: 'modern' }, food: served++ < 2 ? [ctx.R.pick(['food-burger', 'food-pizza', 'food-coffee'])] : [] });
  }
  wallMany(F, ['potted-plant', 'trash-can', 'vending-machine', 'potted-plant'], 4);
} });
T('store-clothes', { label: 'Loja de roupas', vitrine: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  counterWithClerk(ctx, 'shop-counter', 'clothes', { role: 'vendor' });
  wallMany(F, modern ? ['fitting-room', 'shoe-shelf', 'clothes-rack', 'potted-plant'] : ['wardrobe-old', 'chest-drawers-old', 'mannequin']);
  const i = F.inner; F.grid(modern ? 'clothes-rack' : 'mannequin', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: i.z0 + 2.6, z1: i.z1 - 1.4, rot: 0, gapX: 1.2, gapZ: 1.3, max: 4 });
  F.wallItem('mannequin');
} });
T('store-weapons', { label: 'Loja de armas', vitrine: true, floor: { modern: 'concrete', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  counterWithClerk(ctx, modern ? 'weapon-display' : 'shop-counter', 'weapons', { role: 'gunsmith' });
  wallMany(F, modern ? ['weapon-rack', 'locker', 'weapon-rack', 'filing-cabinet'] : ['weapon-rack', 'armor-stand', 'weapon-rack', 'anvil', 'armor-stand']);
} });
T('store-accessories', { label: 'Joalheria', vitrine: true, floor: { modern: 'marble', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  counterWithClerk(ctx, 'jewelry-case', 'accessories', { role: 'jeweler' });
  const i = F.inner; F.grid('jewelry-case', { x0: i.x0 + 1, x1: i.x1 - 1, z0: i.z0 + 2.8, z1: i.z1 - 1.5, rot: 0, gapX: 1.4, gapZ: 1.3, max: 2 });
  wallMany(F, modern ? ['potted-plant', 'mannequin'] : ['candelabra', 'chest-drawers-old']);
} });
T('store-barber', { label: 'Cabeleireiro', vitrine: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F, modern, R } = ctx;
  const style = modern ? 'modern' : 'medieval';
  const shop = shopData('barber', style, { name: R.pick(['Barbearia do Zé', 'Salão Glamour', 'Corte & Cia', 'Navalha de Ouro']) });
  let placed = 0;
  for (let k = 0; k < 3; k++) {
    const s = F.wallItem('barber-station', { sides: ['back'] });
    if (!s) break;
    const cz = s.z + 1.0;
    const chair = F.place('barber-chair', s.x, cz, Math.PI, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Cadeira de barbeiro' });
    if (chair && placed === 0) { npc(ctx, s.x + 0.7, cz, -Math.PI / 2, `Cabeleireiro(a) ${R.pick(['Jô', 'Kiko', 'Lia', 'Nando', 'Pri', 'Tati'])}`, 'barber', shop); F.reserve({ x0: s.x + 0.4, x1: s.x + 1.0, z0: cz - 0.3, z1: cz + 0.3 }); }
    if (chair) placed++;
  }
  wallMany(F, modern ? ['hair-wash', 'waiting-chairs', 'potted-plant'] : ['bench-wood', 'barrel-wine'], 2);
  const s = F.wallSpot(0.3, 0.2, false, ['front', 'left', 'right']); if (s) F.deco('barber-pole', s.x, s.z, s.rot, {});
} });
T('store-general', { label: 'Armazém', vitrine: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  counterWithClerk(ctx, 'shop-counter', 'general', { role: 'vendor' });
  wallMany(F, modern ? ['bookshelf-modern', 'grocery-shelf', 'bookshelf-modern', 'plastic-crate'] : ['bookshelf-old', 'crate-wood', 'barrel-wine', 'sack', 'shelf-potions']);
} });
const DECOR = {
  italian: { table: 'restaurant-table', seat: 'chair-wood', wall: ['wine-rack', 'potted-plant', 'wine-rack'], counter: 'bar-counter', kitchen: ['pizza-oven', 'commercial-stove', 'prep-table', 'commercial-sink', 'fridge'], floor: 'tiles', light: 'chandelier' },
  japanese: { table: 'low-table', seat: 'floor-cushion', wall: ['bonsai', 'bonsai', 'paper-lantern'], counter: 'sushi-bar', kitchen: ['commercial-stove', 'prep-table', 'commercial-sink', 'fridge'], floor: 'parquet', light: 'paper-lantern', lanternColor: '#f3ead8' },
  chinese: { table: 'round-table', seat: 'chair-wood', wall: ['potted-plant', 'paper-lantern', 'bonsai'], counter: 'bar-counter', kitchen: ['commercial-stove', 'commercial-stove', 'prep-table', 'commercial-sink'], floor: 'tiles', light: 'paper-lantern', lanternColor: '#d62828' },
  mexican: { table: 'restaurant-table', seat: 'chair-wood', wall: ['cactus-pot', 'cactus-pot', 'potted-plant'], counter: 'bar-counter', kitchen: ['commercial-stove', 'prep-table', 'commercial-sink', 'fridge'], floor: 'tiles', light: 'papel-picado' },
  brazilian: { table: 'restaurant-table', seat: 'chair-modern', wall: ['potted-plant', 'potted-plant'], counter: 'buffet-counter', kitchen: ['churrasqueira', 'commercial-stove', 'prep-table', 'commercial-sink'], floor: 'tiles', light: 'ceiling-lamp' },
  arab: { table: 'low-table', seat: 'floor-cushion', wall: ['hookah', 'pottery', 'hookah'], counter: 'bar-counter', kitchen: ['commercial-stove', 'prep-table', 'commercial-sink', 'fridge'], floor: 'carpet', light: 'paper-lantern', lanternColor: '#e9a23b' },
  modern: { table: 'restaurant-table', seat: 'chair-modern', wall: ['potted-plant', 'potted-plant'], counter: 'bar-counter', kitchen: ['commercial-stove', 'prep-table', 'commercial-sink', 'fridge'], floor: 'parquet', light: 'ceiling-lamp' },
  medieval: { table: 'table-long', seat: 'bench-wood', wall: ['barrel-wine', 'keg', 'banner'], counter: 'tavern-bar', kitchen: ['cauldron', 'cupboard-old', 'table-long', 'barrel-wine'], floor: 'planks', light: 'chandelier' },
};
const DISHES = { italian: ['food-pizza', 'food-pasta', 'food-wine'], japanese: ['food-sushi', 'food-ramen', 'food-tea'], chinese: ['food-dumplings', 'food-soup', 'food-tea'], mexican: ['food-tacos', 'food-beer'], brazilian: ['food-feijoada', 'food-churrasco', 'food-coffee'], arab: ['food-kebab', 'food-tea'], modern: ['food-steak', 'food-burger', 'food-water'], medieval: ['food-roast-chicken', 'food-stew', 'food-beer', 'food-bread', 'food-feast'] };
T('dining', { label: 'Salão do restaurante', hub: true, lights: hallLights, furnish(ctx) {
  const { F, plan, R, B, L, by } = ctx;
  const cul = plan.culture || 'modern';
  const D = DECOR[cul];
  const i = F.inner;
  const shop = shopData('restaurant', ctx.modern ? 'modern' : 'medieval', { culture: cul, name: plan.title });
  // balcão / bar no fundo com o atendente (vende o cardápio)
  const pc = placeCounter(ctx, D.counter, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: cul === 'brazilian' ? 'Buffet' : 'Balcão' });
  const c = pc?.c || null;
  if (pc) npc(ctx, pc.nx, pc.nz, pc.rot, `${cul === 'medieval' ? 'Taverneiro(a)' : 'Garçom/garçonete'} ${R.pick(['Bento', 'Carla', 'Dino', 'Elisa', 'Fábio', 'Gina', 'Hugo', 'Ivo'])}`, 'waiter', shop);
  const zc = pc && pc.rot === 0 ? pc.c.z : i.z0 + 0.2;
  // mesas com assentos (e alguns pratos servidos, com vapor)
  const tm = D.table === 'round-table' ? 2.4 : D.table === 'low-table' ? 2.2 : D.table === 'table-long' ? 3.2 : 2.0;
  const zs = c ? zc + 1.4 : i.z0 + 0.8;
  const spots = [];
  const nx = Math.max(1, Math.floor((i.x1 - i.x0 - 0.6) / tm)), nz = Math.max(1, Math.floor((i.z1 - 1.3 - zs) / (D.table === 'table-long' ? 2.4 : 2.2)));
  for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) spots.push([i.x0 + 0.3 + (a + 0.5) * (i.x1 - i.x0 - 0.6) / nx, zs + (b + 0.5) * (i.z1 - 1.3 - zs) / nz]);
  let served = 0;
  for (const [x, z] of spots.slice(0, 8)) {
    const dishes = served < 3 && R.chance(0.7) ? [R.pick(DISHES[cul]), R.pick(DISHES[cul])].filter((v, k, arr) => arr.indexOf(v) === k) : [];
    const tp = { style: cul };
    const m = { round: D.table === 'round-table', low: D.table === 'low-table' };
    const w = m.round ? 1.6 : m.low ? 1.4 : D.table === 'table-long' ? 2.4 : 1.2, d = m.round ? 1.6 : m.low ? 0.9 : D.table === 'table-long' ? 1.0 : 0.8;
    const box = { x0: x - w / 2 - 0.55, x1: x + w / 2 + 0.55, z0: z - d / 2 - 0.6, z1: z + d / 2 + 0.6 };
    if (!F.fits(box)) continue;
    F.reserve(box);
    const r = F.tableSet(D.table, D.seat, m.round ? 4 : 4, { x, z, rot: 0, rot90: false }, { tableParams: tp, seatParams: D.seat === 'floor-cushion' ? { color: R.pick(['#7a1f24', '#2f5d8c', '#c9a227', '#3a5a40']) } : undefined, food: dishes, tableTop: m.low ? 0.37 : 0.76 });
    if (r && dishes.length) served++;
  }
  wallMany(F, D.wall, 3);
  const s = F.wallSpot(1.2, 0.05, false, ['left', 'right']);
  if (s) F.deco('menu-board', s.x, s.z, s.rot, { params: { style: cul } });
  if (cul === 'japanese') { const n = F.wallSpot(1.2, 0.05, false, ['front']); if (n) F.deco('noren', n.x, n.z, n.rot, {}); }
  if (cul === 'mexican') for (const z of [i.z0 + 3, (i.z0 + i.z1) / 2, i.z1 - 2]) F.deco('papel-picado', (i.x0 + i.x1) / 2, z, 0, {});
  if (D.light === 'paper-lantern') for (const [x, z] of spots.slice(0, 6)) F.deco('paper-lantern', x, z, 0, { params: { color: D.lanternColor } });
  if (ctx.modern && cul !== 'medieval') { const ns = F.wallSpot(1.4, 0.06, false, ['front']); if (ns) F.deco('neon-sign', ns.x, ns.z, ns.rot, { params: { text: plan.title?.slice(0, 14) || 'ABERTO', color: { italian: '#3ad15a', japanese: '#ff4d6d', chinese: '#ffcc33', mexican: '#ff2fb0', brazilian: '#33dd66', arab: '#ffb347', modern: '#4cc9f0' }[cul] } }); }
} });
T('pro-kitchen', { label: 'Cozinha', leaf: true, smallWindow: true, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, plan, B, room, L } = ctx;
  const D = DECOR[plan.culture || 'modern'];
  for (const id of D.kitchen) {
    const s = F.wallItem(id);
    if (s && (id === 'pizza-oven' || id === 'churrasqueira' || id === 'cauldron')) s.ents.push(B.emitter(s.x, room.y + (id === 'cauldron' ? 0.6 : 0.95), s.z, { effect: 'smoke', size: [0.4, 0.9, 0.4], intensity: 0.25, color: '#9a9a9a', level: L, name: 'Fumaça' }));
  }
} });

// ------------------------------------------------------------------ plantas
/** Frente (salão) + fundos divididos em n cômodos. */
function frontBack(W, D, backD, backTypes, frontType, R) {
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const zb = z0 + backD;
  const rooms = [{ x0, x1, z0: zb, z1, type: frontType }];
  const n = backTypes.length;
  let x = x0;
  const widths = backTypes.map(() => W / n);
  backTypes.forEach((t, k) => { const w = snapTo(widths[k], 0.75); const xe = k === n - 1 ? x1 : x + w; rooms.push({ x0: x, x1: xe, z0, z1: zb, type: t }); x = xe; });
  return rooms;
}
/** Recepção na frente + corredor central + salas dos dois lados. */
function corridorPlan(W, D, { lobbyD = 5, corrW = 3, left = [], right = [], lobby = 'reception', corridor = 'corridor', back = null }) {
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const zl = z1 - lobbyD;
  const rooms = [{ x0, x1, z0: zl, z1, type: lobby }];
  const cx0 = -corrW / 2, cx1 = corrW / 2;
  const zc0 = back ? z0 + back.d : z0;
  rooms.push({ x0: cx0, x1: cx1, z0: zc0, z1: zl, type: corridor });
  const side = (list, xa, xb) => {
    const n = list.length;
    const len = zl - z0;
    let z = z0;
    list.forEach((t, k) => { const ze = k === n - 1 ? zl : snapTo(z + len / n, 0.75); rooms.push({ x0: xa, x1: xb, z0: z, z1: ze, type: typeof t === 'string' ? t : t.type, ...(typeof t === 'object' ? t : {}) }); z = ze; });
  };
  side(left, x0, cx0);
  side(right, cx1, x1);
  if (back) rooms.push({ x0: cx0, x1: cx1, z0, z1: zc0, type: back.type });
  return { rooms, open: [[0, 1]] };
}

const STYLE = o => (o.style === 'medieval' ? 'medieval' : 'modern');
const matOf = (o, R) => o.material || (STYLE(o) === 'medieval' ? R.pick(['stone', 'wood', 'brick']) : R.pick(['brick', 'concrete', 'plaster']));

/** Monta a construção e o entorno (calçada/pátio), devolve { entities, scene }. (V5: exportado para build/places) */
export function assemble(o, R, plan, { title, night = false, outside = 'street' } = {}) {
  const style = STYLE(o);
  // V5 (T1, 57/58): o.place = { origin, rotation, baseY, theme } → só a construção, já no lugar (cidades/vilas geradas)
  if (o.place) return assemblePlaced(o, R, plan, title, style);
  const res = buildFromPlan({ style, material: matOf(o, R), seed: o.seed, furnish: o.furnish !== false, roof: style === 'modern' ? 'flat' : 'gable', origin: [0, 0], rotation: 0, power: o.power !== false, powerOff: !!o.powerOff }, { ...plan, prefix: 'estab-' });
  const ents = res.entities;
  const [W, D] = res.size;
  const B = new Builder({ groupId: res.groupId });
  B.ents = ents;
  const big = Math.max(W, D) + 12;
  if (style === 'modern') {
    B.prop('floor', 0, 0.006, D / 2 + 3, 0, { name: 'Calçada', collider: 'none', surface: 'stone', params: { w: W + 8, d: 6, thickness: 0.05, material: 'concrete' } });
    B.prop('floor', 0, 0.004, D / 2 + 9, 0, { name: 'Rua', collider: 'none', surface: 'stone', params: { w: big + 10, d: 6, thickness: 0.05, material: 'asphalt' } });
    const occ = new Occupancy();
    occ.add({ x0: -1.6, x1: 1.6, z0: D / 2, z1: D / 2 + 2.5 });
    for (const [id, x] of [['streetlight', -W / 2 - 1], ['streetlight', W / 2 + 1], ['trash-can', 2.6], ['bench-park', -3.5]]) if (occ.take(id, x, D / 2 + 4.8, 0, 0.2)) B.item(id, x, 0.006, D / 2 + 4.8, id === 'bench-park' ? Math.PI : 0, {});
    // V5 (56): carro estacionado na rua (de verdade: dá para dirigir e abastecer)
    if (o.vehicles !== false && R.chance(0.75)) { const v = pickCar(R); const x = R.pick([-1, 1]) * R.range(2, Math.max(2.5, W / 2)); B.vehicle(v.kind, x, 0.03, D / 2 + 7.4, R.chance(0.5) ? Math.PI / 2 : -Math.PI / 2, { color: v.color }); }
    B.item('store-sign', 0, 0.3, D / 2 + 0.17, 0, { collider: 'none', params: { text: (plan.title || title).toUpperCase().slice(0, 18), color: plan.signColor || '#ffd166', bg: '#1d1f22' } });
    if (o.lights !== false && night) for (const x of [-W / 2 - 1, W / 2 + 1]) B.light(x - 0.8, 5.4, D / 2 + 4, { kelvin: 3000, intensity: 6, distance: 13, name: 'Poste' });
  } else {
    B.prop('floor', 0, 0.006, 0, 0, { name: 'Pátio', collider: 'none', surface: 'stone', params: { w: big, d: big, thickness: 0.05, material: 'cobblestone' } });
    B.item('banner', 1.6, 0, D / 2 + 0.2, 0, { collider: 'none', params: { color: plan.signColor || '#7a1420' } });
    if (o.lights !== false) for (const sx of [-1, 1]) { B.item('torch-wall', sx * 1.7, 1.8, D / 2 + 0.15, 0, {}); B.light(sx * 1.7, 2.0, D / 2 + 0.6, { kelvin: 1900, intensity: 4, distance: 8, animation: 'flicker', name: 'Tocha da entrada' }); }
  }
  B.note(0, D / 2 + 1.5, { name: 'Entrada', title: plan.title || title, text: `${plan.title || title} — gerado com a semente ${o.seed}.`, icon: '🚩' });
  return {
    entities: ents,
    scene: {
      name: plan.title || title,
      environment: style === 'modern' ? { sky: true, skyPreset: night ? 'night' : 'afternoon', timeOfDay: night ? 21 : 15, ambient: 1, fog: { enabled: false } } : { sky: true, skyPreset: night ? 'night' : 'day', timeOfDay: night ? 20 : 11, ambient: 1, fog: { enabled: false } },
      vision: { fogOfWar: true, globalLight: !night },
      weather: { type: 'none', intensity: 0.5 },
      background: { color: style === 'modern' ? '#2e3034' : '#4a5a3a' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: boundsOf(ents, 8),
    },
    building: res,
  };
}

/** Construção no lugar (sem rua/calçada próprias): fachada com letreiro (moderno) ou estandarte e tochas (medieval). */
function assemblePlaced(o, R, plan, title, style) {
  const pl = o.place;
  const at = { origin: pl.origin || [0, 0], rotation: pl.rotation || 0, baseY: pl.baseY || 0 };
  const res = buildFromPlan({ style, material: matOf(o, R), seed: o.seed, furnish: o.furnish !== false, roof: style === 'modern' ? 'flat' : 'gable', ...at, power: o.power !== false, powerOff: !!o.powerOff, ...(pl.theme ? { theme: pl.theme } : {}) }, { ...plan, prefix: 'estab-' });
  const [W, D] = res.size;
  const B = new Builder({ groupId: res.groupId, ...at });
  B.ents = res.entities;
  const name = plan.title || title;
  if (style === 'modern') B.item('store-sign', 0, 0.3, D / 2 + 0.17, 0, { collider: 'none', params: { text: String(name).toUpperCase().slice(0, 18), color: plan.signColor || '#ffd166', bg: '#1d1f22' } });
  else {
    B.item('banner', 1.6, 0, D / 2 + 0.2, 0, { collider: 'none', params: { color: plan.signColor || '#7a1420' } });
    if (o.lights !== false && pl.torches !== false) for (const sx of [-1, 1]) { B.item('torch-wall', sx * 1.7, 1.8, D / 2 + 0.15, 0, {}); B.light(sx * 1.7, 2.0, D / 2 + 0.6, { kelvin: 1900, intensity: 4, distance: 8, animation: 'flicker', name: 'Tocha da entrada' }); }
  }
  const [fx, fz] = B.P(0, D / 2 + 2);
  return { entities: B.ents, size: [W, D], groupId: res.groupId, title: name, front: [r3(fx), r3(fz)], building: res };
}

// ------------------------------------------------------------------ estabelecimentos
const SZ = (o, a) => bySize(o, a);
const pickTitle = (R, list) => R.pick(list);

function genHospital(o, R) {
  const W = SZ(o, [19.5, 24, 28.5]), D = SZ(o, [15, 18, 21]);
  const left = SZ(o, [['ward', 'doctor'], ['ward', 'ward', 'doctor'], ['ward', 'ward', 'ward', 'doctor']]);
  const right = SZ(o, [['surgery', 'pharmacy'], ['surgery', 'pharmacy', 'restroom'], ['surgery', 'surgery', 'pharmacy', 'restroom']]);
  const p = corridorPlan(W, D, { lobbyD: 5.25, corrW: 3, left, right, lobby: 'reception', corridor: 'corridor' });
  const title = STYLE(o) === 'medieval' ? pickTitle(R, ['Casa de Cura', 'Hospício de São Lázaro', 'Templo da Cura']) : pickTitle(R, ['Hospital Santa Clara', 'Hospital Municipal', 'Pronto-Socorro Central']);
  return assemble(o, R, { W, D, floors: [{ rooms: p.rooms, open: p.open }], entrance: { x: W / 2, width: 1.8, name: 'Entrada do hospital' }, title, signColor: '#e63946' }, { title });
}
function genSchool(o, R) {
  const W = SZ(o, [21, 24, 30]), D = SZ(o, [16.5, 19.5, 22.5]);
  const n = SZ(o, [2, 3, 4]);
  const left = [...Array(n).fill('classroom')], right = [...Array(n - 1).fill('classroom'), 'teachers', 'restroom'];
  const p = corridorPlan(W, D, { lobbyD: 4.5, corrW: 3, left, right, lobby: 'school-hall', corridor: 'school-hall' });
  const title = STYLE(o) === 'medieval' ? pickTitle(R, ['Academia Arcana', 'Escola do Mosteiro']) : pickTitle(R, ['Escola Estadual Machado de Assis', 'Colégio Esperança', 'Escola Municipal Monteiro Lobato']);
  return assemble(o, R, { W, D, floors: [{ rooms: p.rooms, open: p.open }], entrance: { x: W / 2, width: 1.8, name: 'Portão da escola' }, title, signColor: '#4cc9f0' }, { title });
}
function genLibrary(o, R) {
  const W = SZ(o, [15, 19.5, 24]), D = SZ(o, [13.5, 16.5, 19.5]);
  const rooms = frontBack(W, D, 4.5, SZ(o, [['archive', 'restroom'], ['archive', 'librarian', 'restroom'], ['archive', 'archive', 'librarian', 'restroom']]), 'library-hall', R);
  const title = STYLE(o) === 'medieval' ? pickTitle(R, ['Grande Biblioteca', 'Arquivo do Reino', 'Biblioteca do Mago']) : pickTitle(R, ['Biblioteca Pública', 'Biblioteca Mário de Andrade', 'Biblioteca Central']);
  return assemble(o, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.6 }, title, signColor: '#c9a227' }, { title });
}
function genButcher(o, R) {
  const W = SZ(o, [9, 10.5, 13.5]), D = SZ(o, [9, 10.5, 12]);
  const rooms = frontBack(W, D, 4, ['cold-room', 'butcher-prep'], 'butcher-shop', R);
  const title = STYLE(o) === 'medieval' ? 'Açougue do Mestre Bruno' : pickTitle(R, ['Açougue Boi Gordo', 'Casa de Carnes Ouro', 'Açougue Central']);
  return assemble(o, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.4 }, title, signColor: '#e63946' }, { title });
}
function genMarket(o, R, big) {
  const W = big ? SZ(o, [24, 27, 33]) : SZ(o, [12, 13.5, 15]), D = big ? SZ(o, [19.5, 22.5, 25.5]) : SZ(o, [10.5, 12, 13.5]);
  const rooms = frontBack(W, D, big ? 5 : 3.75, big ? ['stockroom', 'butcher-prep', 'stockroom', 'restroom'] : ['stockroom', 'restroom'], 'market-floor', R);
  const title = STYLE(o) === 'medieval' ? (big ? 'Mercado Coberto' : 'Empório do Vilarejo') : (big ? pickTitle(R, ['Hipermercado Preço Bom', 'Supermercado Economia']) : pickTitle(R, ['Mercadinho da Esquina', 'Minimercado São Jorge']));
  return assemble(o, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: big ? 2.4 : 1.6 }, title, signColor: '#90be6d' }, { title });
}
/** Lojas que o shopping sorteia (V5, pacote P: + sorveteria e cafeteria). o.mustStores entram primeiro. */
export const MALL_STORES = ['store-clothes', 'store-weapons', 'store-accessories', 'store-barber', 'store-general', 'market-floor'];
function genMall(o, R) {
  const W = SZ(o, [27, 30, 33]), D = SZ(o, [22.5, 27, 30]);
  const must = (o.mustStores || []).filter(t => MALL_STORES.includes(t));
  const stores = [...must, ...R.shuffle(MALL_STORES.filter(t => !must.includes(t)))];
  const n = SZ(o, [2, 3, 3]);
  const p = corridorPlan(W, D, { lobbyD: 6, corrW: 6, left: stores.slice(0, n), right: stores.slice(n, n * 2), lobby: 'food-court', corridor: 'mall-hall' });
  const title = pickTitle(R, ['Shopping Center Aurora', 'Shopping Vila Nova', 'Mega Mall']);
  return assemble({ ...o, style: 'modern' }, R, { W, D, floors: [{ rooms: p.rooms, open: p.open, doorWidth: (a, b) => ((a.vitrine && b.type === 'mall-hall') || (b.vitrine && a.type === 'mall-hall') ? 1.6 : null) }], entrance: { x: W / 2, width: 2.4, name: 'Entrada do shopping' }, title, signColor: '#ff006e', window: { spacing: 5 } }, { title });
}
function genRestaurant(o, R) {
  const cul = o.culture || R.pick(['italian', 'japanese', 'chinese', 'mexican', 'brazilian', 'arab']);
  const medieval = cul === 'medieval' || o.style === 'medieval';
  const W = SZ(o, [12, 13.5, 16.5]), D = SZ(o, [10.5, 12, 13.5]);
  const rooms = frontBack(W, D, 4, ['pro-kitchen', 'stockroom', 'restroom'], 'dining', R);
  const names = { italian: ['Trattoria Bella Napoli', 'Cantina Toscana'], japanese: ['Sushi Sakura', 'Restaurante Hanami'], chinese: ['Dragão Dourado', 'Palácio de Jade'], mexican: ['Cantina El Sombrero', 'Taquería La Catrina'], brazilian: ['Churrascaria Gaúcha', 'Sabor da Bahia'], arab: ['Restaurante Sahara', 'Casa Árabe Aladim'], modern: ['Bistrô Central', 'Grill & Co.'], medieval: ['Taverna do Javali', 'Estalagem do Dragão Bêbado'] };
  const c = medieval ? 'medieval' : cul;
  const title = R.pick(names[c] || names.modern);
  for (const r of rooms) if (r.type === 'dining') r.floor = DECOR[c].floor;
  return assemble({ ...o, style: medieval ? 'medieval' : 'modern' }, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.4 }, title, culture: c, signColor: { italian: '#3ad15a', japanese: '#ff4d6d', chinese: '#ffcc33', mexican: '#ff2fb0', brazilian: '#33dd66', arab: '#ffb347' }[c] || '#ffd166' }, { title, night: R.chance(0.5) });
}
function genShop(o, R) {
  const kind = o.shopKind || R.pick(['clothes', 'weapons', 'accessories', 'barber', 'general']);
  const W = SZ(o, [9, 10.5, 12]), D = SZ(o, [9, 10.5, 12]);
  const front = { clothes: 'store-clothes', weapons: 'store-weapons', accessories: 'store-accessories', barber: 'store-barber', general: 'store-general' }[kind] || 'store-general';
  const rooms = frontBack(W, D, 3.75, ['stockroom', 'restroom'], front, R);
  const title = STYLE(o) === 'medieval'
    ? { clothes: 'Alfaiataria Fio de Ouro', weapons: 'Ferraria do Anão', accessories: 'Ourivesaria Real', barber: 'Barbeiro do Burgo', general: 'Armazém do Viajante' }[kind]
    : { clothes: 'Boutique Estilo', weapons: 'Armas & Munições Falcão', accessories: 'Joalheria Brilhante', barber: 'Barbearia Navalha', general: 'Armazém Tudo Tem' }[kind];
  return assemble(o, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.4 }, title, signColor: { clothes: '#ff006e', weapons: '#e63946', accessories: '#c9a227', barber: '#3a86ff', general: '#90be6d' }[kind] }, { title });
}

const MOD_MED = [['modern', 'Moderno'], ['medieval', 'Medieval']];
const EST = [
  { id: 'hospital', label: 'Hospital', icon: '🏥', desc: 'Recepção, enfermarias, cirurgia, consultório e farmácia', fn: genHospital },
  { id: 'school', label: 'Escola', icon: '🏫', desc: 'Salas de aula com lousa e carteiras, sala dos professores, armários', fn: genSchool },
  { id: 'library', label: 'Biblioteca', icon: '📚', desc: 'Estantes em fileiras, mesas de leitura com abajur, arquivo', fn: genLibrary },
  { id: 'butcher', label: 'Açougue', icon: '🥩', desc: 'Balcão de carnes, câmara fria com ganchos, sala de preparo', fn: genButcher },
  { id: 'market-small', label: 'Mercadinho', icon: '🛒', desc: 'Gôndolas, geladeiras, caixa com atendente', fn: (o, R) => genMarket(o, R, false) },
  { id: 'market-big', label: 'Supermercado', icon: '🏬', desc: 'Muitos corredores, hortifrúti, caixas, estoque', fn: (o, R) => genMarket(o, R, true) },
  { id: 'mall', label: 'Shopping', icon: '🛍️', desc: 'Corredor com fonte e quiosque, lojas com vitrine, praça de alimentação', fn: genMall, modernOnly: true },
  { id: 'restaurant', label: 'Restaurante', icon: '🍽️', desc: 'Italiano, japonês, chinês, mexicano, brasileiro, árabe ou taverna', fn: genRestaurant, culture: true },
  { id: 'shop', label: 'Loja', icon: '🏪', desc: 'Roupas, armas, joias, cabeleireiro ou armazém — com vendedor', fn: genShop, shop: true },
];
for (const d of EST) registerMapType({ id: d.id, label: d.label, icon: d.icon, desc: d.desc, cat: 'estab', styles: d.modernOnly ? null : MOD_MED, culture: !!d.culture, shop: !!d.shop }, d.fn);

/** Gera só a construção (para a ferramenta 🏠 posicionar no mapa atual). */
export function generateEstablishment(type, opts = {}) {
  const d = EST.find(x => x.id === type);
  if (!d) throw new Error('Estabelecimento desconhecido: ' + type);
  const o = { size: 'medium', seed: 1, furnish: true, lights: true, ...opts };
  return d.fn(o, makeRng(`${type}-${o.seed}`));
}
export const ESTABLISHMENTS = EST.map(({ fn, ...rest }) => rest);
/** V5 (pacote P): outros arquivos acrescentam estabelecimentos (tipo de mapa + ferramenta 🏠). */
export function registerEstablishment(d) {
  if (EST.some(x => x.id === d.id)) return;
  EST.push(d);
  const { fn, ...rest } = d;
  if (!d.noTool) ESTABLISHMENTS.push(rest); // noTool: mapa inteiro (com terreno), fora da ferramenta 🏠
  registerMapType({ id: d.id, label: d.label, icon: d.icon, desc: d.desc, cat: d.cat || 'estab', styles: d.styles === undefined ? (d.modernOnly ? null : MOD_MED) : d.styles, culture: !!d.culture, shop: !!d.shop, ...(d.layouts ? { layouts: d.layouts } : {}), ...(d.era ? { era: d.era } : {}) }, fn);
}
export { FLOOR_H };
