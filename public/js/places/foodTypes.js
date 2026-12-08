// V7 (pacote W1d) — tipos novos de comida: padaria, pizzaria e lanchonete (fast food). Cada um tem salão próprio
// (tipo de cômodo), fachada (build/facades.js), funcionários de uniforme (padeiro de gorro, pizzaiolo de gorro de
// cozinheiro, caixa de boné, cozinheiro da chapa com avental), clientes sentados comendo e lendo o cardápio, fila no
// balcão da lanchonete, cardápio próprio (products.js) e lotes na cidade (EXTRA_BUILDINGS). Mapas: pequeno/médio/grande.
import { registerRoomType, registerFootprints, makeRng, bySize, Builder, buildFromPlan, EXTRA_BUILDINGS } from '../engine/generators.js';
import { assemble, registerEstablishment } from '../build/establishments.js';
import { applyFacade } from '../build/facades.js';
import { bakeryMenu, pizzaMenu, fastfoodMenu } from './products.js';
import { counterAt, npc, bistroTables, seatDiners, warm, fwd, side, NAMES } from './gen.js';
import { serviceMedia } from '../characters/serviceOutfits.js'; // V7 (W1d): corpo também para quem está na fila
import '../build/store24.js'; // V8 (U-C, 8): loja 24h (🏠 'store24' e EXTRA_BUILDINGS.store24; U-A liga na cidade)
import './assetsUC.js'; // V8 (U-C): peças novas e ocupação (uc-*)
import { decorBakery, decorPizzeria, decorDiner, bakeryChimneyAt, roofAvoid } from './ucDecor.js';

registerFootprints({
  'brick-oven': [1.5, 1.0, 0, 'Forno de tijolo'], 'grill-plate': [1.8, 0.7, 0, 'Chapa de grelhados'],
});

/** Nomes, cômodo e cor do letreiro de cada tipo (paródias). */
const KINDS = {
  bakery: { front: 'bakery-floor', names: ['Pão Quente da Esquina', 'Panificadora Trigo de Ouro', 'Padaria Pão & Bolo', 'Forno e Fogão'], sign: '#ffe9b8' },
  pizzeria: { front: 'pizza-floor', names: ['Pizzaria Forno de Lenha', 'Pizza do Seu Joca', 'Bella Brasa'], sign: '#ffd23f' },
  fastfood: { front: 'fastfood-floor', names: ['Lanche Rápido Hiper', 'Burguer Feliz Demais', 'Chapa do Bairro'], sign: '#ffd23f' },
};
const pick = (R, list) => R.pick(list);
const r1 = v => Math.round(v * 10) / 10;
const foodLights = ctx => warm(ctx, 2, { kelvin: 3000, intensity: 3.5, distance: 8 });
// V8 (U-C): luz própria de cada tipo — padaria dourada 2700 K, pizzaria quente (o forno 1900 K é à parte)
const bakeryLights = ctx => warm(ctx, 2, { kelvin: 2700, intensity: 4.6, distance: 8, name: 'Luz dourada da padaria' });
const pizzaLights = ctx => warm(ctx, 2, { kelvin: 2400, intensity: 4.2, distance: 8, name: 'Luz da cantina' });
const DECOR = { bakery: decorBakery, pizzeria: decorPizzeria, fastfood: decorDiner };
const diningRect = F => ({ x0: F.inner.x0 + 0.4, x1: F.inner.x1 - 0.4, z0: F.inner.z0 + 0.6, z1: F.inner.z1 - 0.9 });

/** Padaria: balcão com padeiro, vitrine de pães e bolos, forno de pão, cardápio e mesinhas com clientes. */
function furnishBakery(ctx) {
  const { F, R } = ctx;
  const name = ctx.plan?.shopName || ctx.plan?.title || 'Padaria';
  const shop = { kind: 'bakery', name, style: 'modern', items: bakeryMenu() };
  const p = counterAt(ctx, 'cafe-counter', { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Balcão da padaria' });
  if (p) {
    npc(ctx, p.nx, p.nz, p.rot, `Padeiro ${pick(R, NAMES)}`, 'baker', shop);
    const [sx, sz] = side(p.rot);
    F.place('pastry-case', p.c.x + sx * 1.9, p.c.z + sz * 1.9, p.rot, { pad: 0.02 }) || F.place('pastry-case', p.c.x - sx * 1.9, p.c.z - sz * 1.9, p.rot, { pad: 0.02 });
    F.deco('menu-board', p.wall[0], p.wall[1], p.rot, { params: { title: 'Padaria', text: 'Pão cabeção  R$ 2\nPão de leite  R$ 1\nBolo de fubá  R$ 10\nCafé com leite  R$ 6', color: '#ffe9b8' } });
  }
  F.wallItem('brick-oven', { sides: ['left', 'right', 'front'] });
  // V8 (U-C, 13): cestos de vime transbordando pães e baguetes (luz dourada), parede de baguetes, sacos de farinha
  F.wallItem('uc-bread-display', { sides: ['left', 'right'] }); if (ctx.area > 50) F.wallItem('uc-bread-display', { sides: ['left', 'right'] });
  F.wallItem('uc-baguette-wall', { sides: ['left', 'right', 'front'] });
  F.wallItem('uc-flour-sacks', { sides: ['left', 'right', 'back'] });
  F.wallItem('product-shelf', { sides: ['left', 'right'], params: { group: 'snacks', color: '#8e5a2b' } });
  const tabs = bistroTables(ctx, diningRect(F), { max: ctx.area > 60 ? 10 : 6, color: '#8e5a2b', chair: '#f4e7c8', food: ['food-bread', 'food-cake', 'food-croissant', 'food-coffee-latte'] });
  seatDiners(ctx, tabs, { max: ctx.area > 60 ? 8 : 4 }); // W4: ~65% das cadeiras (antes 3)
  F.wallItem('potted-plant');
}

/** Pizzaria: forno de lenha no fundo com pizzaiolo, balcão do caixa, cardápio e mesas vermelhas com pizza. */
function furnishPizza(ctx) {
  const { F, R } = ctx;
  const name = ctx.plan?.shopName || ctx.plan?.title || 'Pizzaria';
  const shop = { kind: 'pizzeria', name, style: 'modern', items: pizzaMenu() };
  const p = counterAt(ctx, 'cafe-counter', { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Balcão da pizzaria' });
  if (p) {
    npc(ctx, p.nx, p.nz, p.rot, `Atendente ${pick(R, NAMES)}`, 'cashier', shop);
    F.deco('menu-board', p.wall[0], p.wall[1], p.rot, { params: { title: 'Pizzas', text: 'Marguerita  R$ 42\nCalabresa  R$ 46\nQuatro queijos  R$ 49\nVinho da casa  R$ 18', color: '#ffd23f' } });
  }
  // V8 (U-C, 14): forno a lenha abobadado visível, brilhando a 1900 K (emissivo + 1 luz de brasa), lenha empilhada ao lado
  const oven = F.wallItem('uc-wood-oven', { sides: ['back', 'left', 'right'] }) || F.wallItem('brick-oven', { sides: ['back', 'left', 'right'] });
  if (oven) {
    const [fx, fz] = fwd(oven.rot), [sx, sz] = side(oven.rot);
    npc(ctx, oven.x + fx * 1.2, oven.z + fz * 1.2, oven.rot + Math.PI, `Pizzaiolo ${pick(R, NAMES)}`, 'cook');
    if (oven.rec?.id === 'uc-wood-oven') {
      F.place('uc-firewood', oven.x + sx * 1.5, oven.z + sz * 1.5, oven.rot, { pad: 0.02 }) || F.place('uc-firewood', oven.x - sx * 1.5, oven.z - sz * 1.5, oven.rot, { pad: 0.02 });
      ctx.B.light(oven.x + fx * 0.6, ctx.by + 1.05, oven.z + fz * 0.6, { kelvin: 1900, intensity: 3.4, distance: 6.5, animation: 'flicker', animStrength: 0.3, animSpeed: 1.6, level: ctx.L, circuit: ctx.circuit, name: 'Brasa do forno a lenha' });
    }
  }
  const i = F.inner;
  for (const f of [0.35, 0.7]) F.deco('uc-string-lights', (i.x0 + i.x1) / 2, i.z0 + (i.z1 - i.z0) * f, 0, { y: 2.85, params: { l: r1(i.x1 - i.x0 - 0.8), sag: 0.3 } }); // string lights
  const tabs = bistroTables(ctx, diningRect(F), { max: ctx.area > 60 ? 10 : 6, chair: '#f1efe9', table: 'uc-checker-table', tableParams: { c1: '#c01f26' }, tableTop: 0.76, food: ['food-pizza', 'food-wine', 'food-pizza', 'food-beer'] });
  seatDiners(ctx, tabs, { max: ctx.area > 60 ? 10 : 5 }); // W4: ~65% das cadeiras (antes 5)
  F.wallItem('potted-plant');
}

/** Lanchonete: caixa com fila em frente ao balcão, cozinha aberta com chapa, mesas fixas vermelhas e brancas. */
function furnishFast(ctx) {
  const { F, R } = ctx;
  const name = ctx.plan?.shopName || ctx.plan?.title || 'Lanchonete';
  const shop = { kind: 'fastfood', name, style: 'modern', items: fastfoodMenu() };
  const p = counterAt(ctx, 'cafe-counter', { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Caixa da lanchonete' });
  if (p) {
    npc(ctx, p.nx, p.nz, p.rot, `Caixa ${pick(R, NAMES)}`, 'cashier', shop);
    // V8 (U-C, 15): cardápio de caixa de luz (emissivo) e banquetas giratórias cromadas em frente ao balcão
    F.deco('uc-diner-menu', p.wall[0], p.wall[1], p.rot, { y: 1.5, params: { title: 'COMBOS', lines: 'X-Tudo  R$ 29\nBatatudo  R$ 34\nNuggets  R$ 22\nMilkshake  R$ 15' } });
    { const [sx, sz] = side(p.rot), [fx, fz] = fwd(p.rot); for (const k of [-1.5, -0.5, 0.5, 1.5]) F.deco('uc-diner-stool', p.c.x + sx * k * 0.6 + fx * 0.78, p.c.z + sz * k * 0.6 + fz * 0.78, 0, {}); }
    // fila: até 3 clientes em pé à frente do balcão (de frente para o caixa); a faixa fica reservada para não cair mesa em cima
    const [fx, fz] = fwd(p.rot);
    const a = { x: p.c.x + fx * 0.9, z: p.c.z + fz * 0.9 }, b = { x: p.c.x + fx * 3.2, z: p.c.z + fz * 3.2 };
    F.reserve({ x0: Math.min(a.x, b.x) - 0.45, x1: Math.max(a.x, b.x) + 0.45, z0: Math.min(a.z, b.z) - 0.45, z1: Math.max(a.z, b.z) + 0.45 });
    for (let k = 0; k < 3; k++) {
      if (!R.chance(k === 0 ? 0.9 : 0.6)) continue;
      const d = 1.3 + k * 0.8;
      const nm = `Cliente ${pick(R, NAMES)}`, seed = Math.floor(R.next() * 1e9);
      npc(ctx, p.c.x + fx * d, p.c.z + fz * d, p.rot + Math.PI, nm, 'customer', null, { media: serviceMedia('customer', seed, nm, { force: true }) });
    }
  }
  const grill = F.wallItem('grill-plate', { sides: ['left', 'right', 'back'] });
  if (grill) { const [gx, gz] = fwd(grill.rot); npc(ctx, grill.x + gx * 1.0, grill.z + gz * 1.0, grill.rot + Math.PI, `Chapeiro ${pick(R, NAMES)}`, 'cook'); }
  F.wallItem('uc-booth', { sides: ['left', 'right'] }); F.wallItem('uc-booth', { sides: ['left', 'right'] }); // booths vermelhos
  const nn = F.wallSpot(1.4, 0.06, false, ['left', 'right', 'back']);
  if (nn) F.deco('neon-sign', nn.x, nn.z, nn.rot, { y: 0.9, params: { text: 'DINER', color: '#ff2f4a' } });
  const nm = F.wallSpot(1.4, 0.06, false, ['left', 'right', 'back']);
  if (nm) F.deco('neon-sign', nm.x, nm.z, nm.rot, { y: 0.9, params: { text: 'BURGERS', color: '#2de2ff' } });
  const tabs = bistroTables(ctx, diningRect(F), { max: ctx.area > 60 ? 10 : 6, color: '#c0352d', chair: '#f4f1ea', food: ['food-burger', 'food-steak', 'food-milkshake', 'food-burger'] });
  seatDiners(ctx, tabs, { max: ctx.area > 60 ? 8 : 4 }); // W4: ~65% das cadeiras (antes 4)
}

const T = (type, def) => registerRoomType(type, def);
T('bakery-floor', { label: 'Padaria', hub: true, vitrine: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish: furnishBakery, lights: bakeryLights });
T('pizza-floor', { label: 'Pizzaria', hub: true, vitrine: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish: furnishPizza, lights: pizzaLights });
T('fastfood-floor', { label: 'Lanchonete', hub: true, vitrine: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish: furnishFast, lights: foodLights });

/** Mapa inteiro (pequeno/médio/grande): sala da frente com a identidade do tipo, depósito e banheiro. */
/** V8 (U-C): campos de plano por tipo — padaria: tijolo aparente por dentro e chaminé sem equipamento do teto em cima. */
const planExtras = (kind, W, D) => (kind === 'bakery' ? { innerMat: 'brick', rooftop: { avoid: [roofAvoid(...bakeryChimneyAt(W, D), 0.9, 0.9)] } } : {});
function genFoodKind(kind) {
  return (o, R) => {
    const K = KINDS[kind];
    const W = bySize(o, [11, 13.5, 16]), D = bySize(o, [13, 15, 18]);
    const title = pick(R, K.names);
    const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, zb = z0 + 3.75;
    const rooms = [{ x0, x1, z0: zb, z1, type: K.front, storefront: true }, { x0, x1: 0, z0, z1: zb, type: 'stockroom' }, { x0: 0, x1, z0, z1: zb, type: 'restroom' }];
    return assemble({ ...o, style: 'modern' }, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.4 }, title, shopName: title, facade: kind, signColor: K.sign, decorate: DECOR[kind](title), ...planExtras(kind, W, D) }, { title });
  };
}
registerEstablishment({ id: 'bakery', label: 'Padaria', icon: '🥖', desc: 'Vitrine de pães e bolos, forno de tijolo, balcão com padeiro de gorro, mesinhas com cafés', fn: genFoodKind('bakery'), modernOnly: true });
registerEstablishment({ id: 'pizzeria', label: 'Pizzaria', icon: '🍕', desc: 'Forno de lenha com pizzaiolo, caixa, cardápio e mesas vermelhas', fn: genFoodKind('pizzeria'), modernOnly: true });
registerEstablishment({ id: 'fastfood', label: 'Lanchonete', icon: '🍔', desc: 'Balcão com fila, cozinha aberta com chapa de grelhados e mesas fixas', fn: genFoodKind('fastfood'), modernOnly: true });

/** Lote de cidade (fachada de 10,5 × 9 m, como a cafeteria de rua). */
function buildFoodFront(kind, o = {}) {
  const K = KINDS[kind], R = makeRng(`${kind}-${o.seed ?? 1}`);
  const W = 10.5, D = 9;
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, zb = z0 + 3;
  const title = pick(R, K.names);
  const rooms = [{ x0, x1, z0: zb, z1, type: K.front }, { x0, x1: 0, z0, z1: zb, type: 'stockroom' }, { x0: 0, x1, z0, z1: zb, type: 'restroom' }];
  const res = buildFromPlan({ style: 'modern', material: R.pick(['brick', 'plaster', 'concrete']), seed: `${o.seed ?? 1}-${kind}`, furnish: o.furnish !== false, roof: 'flat', origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0, power: true },
    { W, D, prefix: 'loja-', floors: [{ rooms: rooms.map(r => (r.type === K.front ? { ...r, storefront: true } : r)) }], entrance: { x: W / 2, width: 1.4, name: 'Entrada — ' + title }, title, shopName: title, ...planExtras(kind, W, D) });
  const B = new Builder({ groupId: res.groupId, origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0 });
  B.ents = res.entities;
  applyFacade(B, kind, { W, D, text: title });
  DECOR[kind](title)(B, { W, D, o: { place: true }, R }); // V8 (U-C): fachada própria de cada tipo
  const [fx, fz] = B.P(0, z1 + 3);
  return { entities: B.ents, size: [W, D], groupId: res.groupId, title, front: [fx, fz], building: res };
}
EXTRA_BUILDINGS.bakery = o => buildFoodFront('bakery', o);
EXTRA_BUILDINGS.pizzeria = o => buildFoodFront('pizzeria', o);
EXTRA_BUILDINGS.fastfood = o => buildFoodFront('fastfood', o);
