// V5 (pacote P) — geradores: sorveteria (110) e cafeteria (111) como loja de rua e loja de shopping, boate moderna
// e cyberpunk (102) com o show de luzes (103) e NPCs dançando, e fonte termal japonesa (88). Dados puros (sem THREE):
// tipos de cômodo (registerRoomType), tipos de mapa / ferramenta 🏠 (registerEstablishment), construções extras para
// a cidade (EXTRA_BUILDINGS.nightclub/cafe/icecream) e lojas do shopping (MALL_STORES). Os produtos-paródia (91)
// entram nas lojas existentes (farmácia, armazém, mercado) e no conteúdo dos móveis (places/products.js).
import {
  registerRoomType, makeRng, snapTo, clamp, r3, bySize, Builder, buildFromPlan, PACK_FOOTPRINTS as PACK, registerFootprints,
  EXTRA_BUILDINGS, FOOD, POWERED, terrainEntity, Occupancy, generateMap, ROOM_TYPES, circlePts,
} from '../engine/generators.js';
import { assemble, MALL_STORES, registerEstablishment, spreadGrid, spreadPick } from '../build/establishments.js';
import '../build/themes.js'; // konbini/cyberpunk registrados antes (prateleiras de produtos e boate no cyberpunk)
import '../build/garage.js'; // V7 (X3, 42): oficina mecânica (🏠 'garage')
import '../build/cyberGarage.js'; // V7 (X3, 42): garagem cyberpunk (🏠 'cybergarage')
import { SHOPS } from '../build/catalog.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { iceCreamMenu, cafeMenu, clubBarMenu, onsenMenu, shopProducts, PRODUCT_LIST } from './products.js';
import { serviceMedia } from '../characters/serviceOutfits.js'; // V7 (34): baristas e clientes vestidos
import { applyFacade } from '../build/facades.js'; // V7 (35): identidade de fachada
import { seatsOf, SEAT_H } from './onsenData.js';
import { DEFAULT_CLUB } from './showCfg.js';
import './assetsUC.js'; // V8 (U-C): peças novas (ids uc-*) e suas áreas de ocupação
import { KEL } from './assetsUC.js';
import './assetsOnsen.js'; // V8 (J-B): rochas facetadas, bica, pavilhão, terraços... (medidas de ocupação)
import { decorIceCream, decorCafe, decorClub } from './ucDecor.js'; // V8 (U-C): fachadas da sorveteria, cafeteria e boate

// ------------------------------------------------------------------ tamanhos (gerador + validação)
registerFootprints({
  'product-shelf': [1.2, 0.4, 1, 'Prateleira de produtos'], 'bottle-wall': [2.4, 0.36, 1, 'Estante de bebidas'], product: [0.12, 0.12, 0, 'Produto', 'none'],
  'gelato-case': [1.94, 0.95, 0, 'Balcão de sorvetes'], 'icecream-sign': [1.6, 0.06, 0, 'Letreiro de sorveteria', 'none'], 'topping-bar': [1.24, 0.6, 0, 'Bancada de coberturas'],
  'bistro-table': [0.75, 0.75, 0, 'Mesinha bistrô'], 'bistro-chair': [0.45, 0.45, 0, 'Cadeira bistrô', 'none'], 'icecream-cart': [1.4, 0.75, 0, 'Carrinho de sorvete'],
  'espresso-machine': [0.8, 0.52, 0, 'Máquina de espresso', 'none'], 'coffee-grinder': [0.22, 0.26, 0, 'Moedor de café', 'none'], 'pastry-case': [1.24, 0.64, 0, 'Vitrine de doces'],
  'cafe-counter': [2.46, 0.76, 0, 'Balcão da cafeteria'], 'coffee-sacks': [1.1, 0.8, 0, 'Sacas de café'], 'pendant-lamp': [0.35, 0.35, 0, 'Luminária pendente', 'none'],
  'dance-floor': [6, 5, 0, 'Pista de dança', 'none'], 'dj-booth': [2.3, 0.9, 0, 'Cabine do DJ'], 'club-speaker': [0.72, 0.62, 1, 'Caixa de som'],
  'moving-head': [0.35, 0.35, 0, 'Moving head', 'none'], 'laser-fx': [0.3, 0.25, 0, 'Laser', 'none'], 'mirror-ball': [0.5, 0.5, 0, 'Globo espelhado', 'none'],
  'strobe-light': [0.4, 0.2, 0, 'Estrobo', 'none'], 'led-bar': [4, 0.05, 0, 'Fita de LED', 'none'], truss: [6, 0.3, 0, 'Treliça de luzes', 'none'], 'velvet-rope': [2, 0.3, 0, 'Corda VIP', 'none'],
  'onsen-pool': [4.4, 3.4, 0, 'Fonte termal'], 'bamboo-fence': [4, 0.12, 1, 'Cerca de bambu'], 'wash-station': [0.9, 0.62, 0, 'Estação de banho'], 'basket-shelf': [1.4, 0.42, 1, 'Prateleira de cestos'],
  'onsen-sign': [1.3, 0.1, 0, 'Noren do onsen', 'none'],
});
for (const id of ['gelato-case', 'espresso-machine', 'pastry-case', 'cafe-counter']) POWERED.add(id);
/** Comidas servidas (mods/food.js lê FOOD pelo id; porções/bebida/vapor). */
export const PLACE_FOODS = {
  'food-icecream-cone': { label: 'Casquinha de sorvete', portions: 3 }, 'food-icecream-cup': { label: 'Copinho de sorvete', portions: 4 }, 'food-sundae': { label: 'Taça de sorvete', portions: 5 },
  'food-milkshake': { label: 'Milkshake', portions: 3, drink: true }, 'food-acai-bowl': { label: 'Açaí na tigela', portions: 5 }, 'food-popsicle': { label: 'Picolé', portions: 2 },
  'food-coffee-espresso': { label: 'Café espresso', portions: 1, drink: true, steam: true }, 'food-coffee-cappuccino': { label: 'Cappuccino', portions: 2, drink: true, steam: true },
  'food-coffee-latte': { label: 'Café latte', portions: 3, drink: true, steam: true }, 'food-coffee-cocoa': { label: 'Chocolate quente', portions: 2, drink: true, steam: true },
  'food-coffee-iced': { label: 'Café gelado', portions: 3, drink: true }, 'food-croissant': { label: 'Croissant', portions: 3 }, 'food-cocktail': { label: 'Drinque', portions: 3, drink: true, alcohol: true },
};
for (const [id, f] of Object.entries(PLACE_FOODS)) { FOOD[id] ||= f; PACK[id] ||= [0.2, 0.2, 0, f.label, 'none']; }
registerFootprints({ 'fog-low': [1, 1, 0, 'Neblina baixa', 'none'], 'dj-stage-big': [10, 2.6, 0, 'Palco do DJ (grande)'], 'speaker-stack': [1.3, 1.1, 1, 'Pilha de caixas de som'], 'bottle-shelf-big': [3.6, 0.4, 1, 'Prateleira de garrafas (bar grande)'], 'led-screen': [4, 0.1, 0, 'Telão de LED', 'none'] }); // V7 (W2e)
registerFootprints({ 'gelato-freezer': [1.6, 0.8, 0, 'Freezer de sorvetes'], 'diner-jukebox': [0.62, 0.42, 1, 'Jukebox'] }); // V7 (37)

// ------------------------------------------------------------------ produtos-paródia nas lojas que já existem (91)
const addItems = (list, items) => { for (const x of items) if (!list.some(y => y.id === x.id)) list.push(x); };
addItems(SHOPS.market.modern, shopProducts(['koka-2l', 'guarana-2l', 'brahmosa-lata', 'heinekao', 'dorinhos', 'orelo', 'miojinho', 'tiojoca', 'pilantra', 'nescacau', 'parmalada', 'omo', 'colgato']));
addItems(SHOPS.pharmacy.modern, shopProducts(['dorflexo', 'neosaudina', 'tylenou', 'engove', 'benegripe', 'vique', 'enho', 'pombo', 'rexonha', 'pumpers']));
addItems(SHOPS.snacks.modern, shopProducts(['koka-lata', 'fantasma-lata', 'redboi', 'kitkot', 'chitos'], 1.4));
addItems(SHOPS.general.modern, shopProducts(['raide', 'ipe', 'bombrilho', 'pilantra', 'johnny', 'smirnova', 'pinga52']));
// prateleiras com produtos nas lojas que já existiam (farmácia, armazém, konbini): o furnish original roda antes
const wrapFurnish = (type, extra) => { const prev = ROOM_TYPES[type]?.furnish; if (!prev || prev.__pp) return; const fn = ctx => { prev(ctx); try { extra(ctx); } catch (err) { console.warn('[places] ' + type, err); } }; fn.__pp = true; registerRoomType(type, { furnish: fn }); };
wrapFurnish('pharmacy', ctx => { if (!ctx.modern) return; ctx.F.wallItem('product-shelf', { params: { group: 'meds', color: '#eef1f3' } }); ctx.F.wallItem('product-shelf', { params: { group: 'hygiene', color: '#eef1f3' } }); });
wrapFurnish('store-general', ctx => { if (!ctx.modern) return; ctx.F.wallItem('product-shelf', { params: { group: 'pantry' } }); ctx.F.wallItem('product-shelf', { params: { group: 'hygiene' } }); });
wrapFurnish('konbini', ctx => { ctx.F.wallItem('product-shelf', { params: { group: 'japan', color: '#e8e8e8' } }); });
SHOPS.icecream = { label: 'Sorveteria', icon: '🍦', npc: 'Sorveteiro(a)', modern: iceCreamMenu() };
SHOPS.cafe = { label: 'Cafeteria', icon: '☕', npc: 'Barista', modern: cafeMenu() };

// ------------------------------------------------------------------ utilidades
const NAMES = ['Ana', 'Bia', 'Caio', 'Davi', 'Eva', 'Gil', 'Iara', 'Léo', 'Mara', 'Rui', 'Téo', 'Zeca', 'Lu', 'Nina', 'Otto', 'Paula'];
function npc(ctx, x, z, rot, name, role, shop = null, extra = {}) {
  const { B, L, by } = ctx;
  const [X, Z] = B.P(x, z);
  const dx = Math.sin(rot), dz = Math.cos(rot);
  const wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
  const era = ctx.o?.theme === 'cyber' || ctx.plan?.cyber ? 'cyberpunk' : null;
  // V7 (34): baristas e garçons de uniforme (só em salões modernos; o resto segue o gerador de NPCs)
  const npcSeed = Math.floor(ctx.R.next() * 1e9), sm = ctx.modern !== false && !era ? serviceMedia(role, npcSeed, name) : null;
  return B.push(createEntity('token', {
    name, position: [r3(X), r3((by || 0) + B.baseY + (L === 0 ? 0.02 : 0)), r3(Z)], facing: r3(Math.atan2(wz, wx)), disposition: 'neutral', level: L || 0, groupId: B.groupId,
    npc: { role, seed: npcSeed, ...(era ? { era } : {}) }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, ...(shop ? { shop } : {}), ...(sm ? { media: sm } : {}), ...extra,
  }));
}
const fwd = rot => [Math.sin(rot), Math.cos(rot)];   // frente (+Z local) do objeto girado, no plano do cômodo
const side = rot => [Math.cos(rot), -Math.sin(rot)]; // eixo X local do objeto girado
/**
 * Balcão encostado numa parede com espaço para o atendente atrás. sides = paredes preferidas.
 * Retorna { c (registro), nx, nz (atendente), rot, wall:[x,z] (ponto da parede atrás) } ou null.
 */
function counterAt(ctx, id, opts = {}, sides = ['back', 'left', 'right']) {
  const { F, R } = ctx;
  const i = F.inner;
  const len = (PACK[id] || [2])[0], gap = opts.gap ?? 1.35;
  const cand = [];
  for (const s of sides) {
    if (s === 'back') for (let t = i.x0 + len / 2 + 0.2; t <= i.x1 - len / 2 - 0.2 + 1e-6; t += 0.5) cand.push({ x: t, z: i.z0 + gap, rot: 0, nx: t, nz: i.z0 + 0.55, wall: [t, i.z0 + 0.02], behind: { x0: t - len / 2, x1: t + len / 2, z0: i.z0, z1: i.z0 + gap - 0.4 }, pri: Math.abs(t - (i.x0 + i.x1) / 2) });
    if (s === 'left') for (let t = i.z0 + len / 2 + 0.2; t <= i.z1 - len / 2 - 1.2 + 1e-6; t += 0.5) cand.push({ x: i.x0 + gap, z: t, rot: Math.PI / 2, nx: i.x0 + 0.55, nz: t, wall: [i.x0 + 0.02, t], behind: { x0: i.x0, x1: i.x0 + gap - 0.4, z0: t - len / 2, z1: t + len / 2 }, pri: 10 + Math.abs(t - (i.z0 + i.z1) / 2) });
    if (s === 'right') for (let t = i.z0 + len / 2 + 0.2; t <= i.z1 - len / 2 - 1.2 + 1e-6; t += 0.5) cand.push({ x: i.x1 - gap, z: t, rot: -Math.PI / 2, nx: i.x1 - 0.55, nz: t, wall: [i.x1 - 0.02, t], behind: { x0: i.x1 - gap + 0.4, x1: i.x1, z0: t - len / 2, z1: t + len / 2 }, pri: 10.2 + Math.abs(t - (i.z0 + i.z1) / 2) });
  }
  cand.sort((a, b) => a.pri - b.pri + (R.next() - 0.5) * 0.4);
  for (const k of cand) {
    if (!F.fits(k.behind)) continue;
    const c = F.place(id, k.x, k.z, k.rot, opts);
    if (!c) continue;
    F.reserve(k.behind);
    return { c, nx: k.nx, nz: k.nz, rot: k.rot, wall: k.wall, side: k.rot === 0 ? 'back' : k.rot > 0 ? 'left' : 'right' };
  }
  return null;
}
/**
 * Mesinhas com cadeiras no espaço livre (retângulo r = área dos corpos), até max.
 * W4 (estabelecimentos): antes a grade era preenchida coluna a coluna até `max` (cafeteria 15 × 14 m: 10 mesas só nas 2 colunas da
 * esquerda) e a caixa 1,2 × 1,9 m deixava as mesas coladas na fileira (corredor 0). Agora o corpo real (mesa + 2 cadeiras: 0,8 × 1,96 m,
 * ou girado 90°) é espalhado pelo retângulo inteiro com corredor ≥ 1,2 m e os `max` lugares são escolhidos bem distribuídos.
 */
function bistroTables(ctx, r, { max = 6, color = '#f8c8dc', chair = '#f8c8dc', food = [], table = 'bistro-table', tableParams = null, tableTop = 0.75 } = {}) {
  const { F } = ctx;
  const g0 = spreadGrid(r, 0.8, 1.96, 1.2), g90 = spreadGrid(r, 1.96, 0.8, 1.2);
  const use90 = g90.nx * g90.nz > g0.nx * g0.nz;
  const g = use90 ? g90 : g0, bw = use90 ? 1.96 : 0.8, bd = use90 ? 0.8 : 1.96, rot = use90 ? Math.PI / 2 : 0;
  const cells = [];
  for (const z of g.zs) for (const x of g.xs) { const box = { x0: x - bw / 2, x1: x + bw / 2, z0: z - bd / 2, z1: z + bd / 2 }; if (F.fits(box)) cells.push({ x, z, box }); }
  let n = 0;
  const placed = []; // V7 (36/37): mesas colocadas
  for (const { x, z, box } of spreadPick(cells, max)) {
    F.reserve(box);
    const tr = F.tableSet(table, 'bistro-chair', 2, { x, z, rot, rot90: use90 }, { tableParams: tableParams || { color }, seatParams: { color: chair }, food: n < food.length ? [food[n]] : [], tableTop }); // V8 (U-C): mesa própria (toalha xadrez da pizzaria)
    if (tr) { n++; placed.push({ x, z, rot, seats: (tr.ents || []).filter(en => /bistro-chair/.test(en?.primitive || '')) }); }
  }
  return placed;
}
/**
 * V7 (36/37): clientes sentados nas mesinhas (de frente para a mesa), até `max` pessoas.
 * W4 (estabelecimentos): cada cadeira tem chance `fill` (~65%) de estar ocupada (antes: 1 cliente por mesa, 60%).
 */
function seatDiners(ctx, tables, { max = 4, off = 0.725, fill = 0.65 } = {}) {
  const { R } = ctx;
  let n = 0;
  for (const t of tables) for (const side of [1, -1]) {
    if (n >= max) return n;
    if (!R.chance(fill)) continue;
    const x = t.x + Math.sin(t.rot) * off * side, z = t.z + Math.cos(t.rot) * off * side;
    const face = t.rot + (side > 0 ? Math.PI : 0);
    // a cadeira de verdade (a do lado escolhido): o cliente fica ligado a ela (furniture.id), como ao sentar
    const seat = (t.seats || [])[side > 0 ? 0 : 1];
    if (!seat) continue;
    seat.id ||= uid('seat');
    const name = `Cliente ${R.pick(NAMES)}`, seed = Math.floor(R.next() * 1e9);
    npc(ctx, x, z, face, name, 'customer', null, { pose: 'sit', furniture: { id: seat.id, kind: 'chair' }, media: serviceMedia('customer', seed, name, { force: true }) });
    n++;
  }
  return n;
}
function warm(ctx, n = 1, o = {}) {
  const { B, L, by, rect: r, circuit } = ctx;
  const w = r.x1 - r.x0, d = r.z1 - r.z0, long = w >= d;
  const out = [];
  for (let k = 0; k < n; k++) {
    const f = (k + 0.5) / n;
    const x = long ? r.x0 + w * f : (r.x0 + r.x1) / 2, z = long ? (r.z0 + r.z1) / 2 : r.z0 + d * f;
    out.push(B.light(x, by + (o.y ?? 2.55), z, { kelvin: o.kelvin ?? 3000, color: o.color, intensity: o.intensity ?? 4, distance: o.distance ?? 9, level: L, name: o.name || 'Luz', circuit, animation: o.animation, animSpeed: o.animSpeed, animStrength: o.animStrength }));
  }
  return out;
}
const T = (type, def) => registerRoomType(type, def);
const pickName = (R, list) => R.pick(list);

// ------------------------------------------------------------------ sorveteria (110)
const PASTELS = [['#f8c8dc', '#ff4f8b'], ['#bde0fe', '#3a86ff'], ['#cdeac0', '#2a9d8f'], ['#fff1b6', '#f4a261'], ['#e2c8f8', '#9b5cff']];
function furnishIceCream(ctx) {
  const { F, R } = ctx;
  const i = F.inner;
  const [pastel, strong] = R.pick(PASTELS);
  const name = ctx.plan?.shopName || ctx.plan?.title || pickName(R, ['Sorveteria Polo Norte', 'Gelateria Bella', 'Sorvetes da Praça', 'Pinguim Gelado']);
  const shop = { kind: 'icecream', name, style: 'modern', items: iceCreamMenu() };
  const p = counterAt(ctx, 'gelato-case', { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Balcão de sorvetes', params: { color: pastel } });
  if (p) {
    npc(ctx, p.nx, p.nz, p.rot, `Sorveteiro(a) ${R.pick(NAMES)}`, 'vendor', shop);
    F.deco('icecream-sign', p.wall[0], p.wall[1], p.rot, { params: { text: name.toUpperCase().slice(0, 18), color: strong, y: 2.35 } });
    const [sx, sz] = side(p.rot);
    F.place('topping-bar', p.c.x + sx * 1.65, p.c.z + sz * 1.65, p.rot, { pad: 0.05 }) || F.place('topping-bar', p.c.x - sx * 1.65, p.c.z - sz * 1.65, p.rot, { pad: 0.05 });
  }
  if (R.chance(0.7)) F.wallItem('freezer-chest', { sides: ['left', 'right', 'front'] });
  // V7 (37): freezers com caixas (potes) de sabores — mais de um, nas paredes
  // V7 (W1d): mais cubas e cores — até 6 freezers (salão grande), cada um com a cor de um sabor da paleta
  for (let k = 0; k < (ctx.area > 40 ? 6 : 3); k++) F.wallItem('gelato-freezer', { sides: ['left', 'right', 'front'], params: { color: k % 2 ? '#f4f1ea' : PASTELS[k % PASTELS.length][0] } });
  // sofás vermelhos de sorveteria americana (cantos)
  if (ctx.area > 30) for (let k = 0; k < 2; k++) F.wallItem('sofa', { sides: ['left', 'right'], params: { color: '#c8102e' } });
  // V7 (37): jukebox de sorveteria americana (cabine vermelha, luzes de neon)
  F.wallItem('diner-jukebox', { sides: ['left', 'right', 'front'], params: { color: '#c8102e' } });
  F.wallItem('uc-scoop-vitrine', { sides: ['left', 'right', 'front'] }); // V8 (U-C, 11): vitrine colorida de bolas
  // V7 (W1c): piso xadrez (plano por cima do azulejo), letreiro de neon em inglês
  F.deco('checker-floor', (i.x0 + i.x1) / 2, (i.z0 + i.z1) / 2, 0, { y: 0.006, params: { w: i.x1 - i.x0, d: i.z1 - i.z0 } });
  const nn = F.wallSpot(1.4, 0.06, false, ['back', 'left', 'right']);
  if (nn) F.deco('neon-sign', nn.x, nn.z, nn.rot, { params: { text: 'ICE CREAM', color: strong } });
  const m = F.wallSpot(1.2, 0.05, false, ['left', 'right']);
  if (m) F.deco('menu-board', m.x, m.z, m.rot, { params: { title: 'Sorvetes', text: 'Casquinha  R$ 9\nCopinho  R$ 11\nSundae  R$ 18\nMilkshake  R$ 16', color: strong } });
  const z0 = p ? (p.rot === 0 ? p.c.z + 1.0 : i.z0 + 0.6) : i.z0 + 0.6;
  const tabs = bistroTables(ctx, { x0: i.x0 + 0.4, x1: i.x1 - 0.4, z0, z1: i.z1 - 0.9 }, { max: ctx.area > 60 ? 14 : 8, color: pastel, chair: R.chance(0.5) ? pastel : '#ffffff', food: ['food-icecream-cup', 'food-icecream-cone', 'food-icecream-cup', 'food-icecream-cone'] });
  seatDiners(ctx, tabs, { max: ctx.area > 60 ? 12 : 5 }); // W4: ~65% das cadeiras (antes 5/3)
  F.wallItem('potted-plant'); if (ctx.area > 30) F.wallItem('trash-can');
}
function iceCreamLights(ctx) {
  const { F, rect: r } = ctx;
  const i = F.inner, w = i.x1 - i.x0, d = i.z1 - i.z0;
  const nx = clamp(Math.round(w / 2.5), 1, 4), nz = clamp(Math.round(d / 2.5), 1, 3);
  for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) F.deco('pendant-lamp', i.x0 + (a + 0.5) * w / nx, i.z0 + (b + 0.5) * d / nz, 0, { params: { color: R2(a + b) } });
  warm(ctx, (r.x1 - r.x0) * (r.z1 - r.z0) > 45 ? 2 : 1, { kelvin: 3600, intensity: 4.5, name: 'Luz da sorveteria' });
}
const R2 = k => ['#ff4f8b', '#3a86ff', '#2a9d8f', '#f4a261'][k % 4];
T('icecream-floor', { label: 'Sorveteria', hub: true, vitrine: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish: furnishIceCream, lights: iceCreamLights });
T('store-icecream', { label: 'Sorveteria (shopping)', vitrine: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish: furnishIceCream, lights: iceCreamLights });

// ------------------------------------------------------------------ cafeteria (111)
function furnishCafe(ctx) {
  const { F, R } = ctx;
  const i = F.inner;
  const name = ctx.plan?.shopName || ctx.plan?.title || pickName(R, ['Café Grão Nobre', 'Cafeteria Aroma', 'Coffee & Prosa', 'Café do Largo']);
  const shop = { kind: 'cafe', name, style: 'modern', items: cafeMenu() };
  const p = counterAt(ctx, 'cafe-counter', { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Balcão da cafeteria' });
  if (p) {
    npc(ctx, p.nx, p.nz, p.rot, `Barista ${R.pick(NAMES)}`, 'barista', shop);
    // V7 (36): segunda barista do outro lado do balcão (balcão maior, mais atendentes)
    { const [bx, bz] = side(p.rot); npc(ctx, p.nx + bx * 0.9, p.nz + bz * 0.9, p.rot, `Barista ${R.pick(NAMES)}`, 'barista', null); }
    // V7 (W1c): balcão maior — segundo módulo colado ao primeiro (se couber) e terceira barista na ponta
    { const [bx, bz] = side(p.rot);
      for (const sg of [1, -1]) { // do lado que couber (o outro lado pode ter a vitrine de doces)
        if (!F.place('cafe-counter', p.c.x + sg * bx * 2.46, p.c.z + sg * bz * 2.46, p.rot, { pad: 0.05 })) continue;
        npc(ctx, p.nx + sg * bx * 3.36, p.nz + sg * bz * 3.36, p.rot, `Barista ${R.pick(NAMES)}`, 'barista', null); break;
      } }
    const [sx, sz] = side(p.rot), [fx, fz] = fwd(p.rot);
    F.place('uc-espresso', p.c.x - sx * 0.25 - fx * 0.05, p.c.z - sz * 0.25 - fz * 0.05, p.rot, { y: 1.025, force: true, noBlock: true, name: 'Máquina de espresso' }); // V8 (U-C, 12): cromada, com vapor sutil
    F.place('coffee-grinder', p.c.x + sx * 0.42 + fx * 0.14, p.c.z + sz * 0.42 + fz * 0.14, p.rot, { y: 1.025, force: true, noBlock: true });
    F.deco('menu-board', p.wall[0], p.wall[1], p.rot, { params: { title: 'Cafés', text: 'Espresso  R$ 6\nCappuccino  R$ 11\nLatte  R$ 12\nChocolate  R$ 12', color: '#e8c66a' } });
    F.place('pastry-case', p.c.x + sx * 1.9, p.c.z + sz * 1.9, p.rot, { pad: 0.02 }) || F.place('pastry-case', p.c.x - sx * 1.9, p.c.z - sz * 1.9, p.rot, { pad: 0.02 });
  }
  F.wallItem('product-shelf', { sides: ['left', 'right'], params: { group: 'coffee', color: '#5a3a24' } });
  F.wallItem('coffee-sacks', { sides: ['left', 'right', 'front'] });
  // cantinho do sofá (salas maiores)
  if (ctx.area > 34) {
    const s = F.wallItem('sofa', { sides: ['front', 'left', 'right'], params: { color: '#6b3a2a' } });
    if (s) { const [fx, fz] = fwd(s.rot); F.place('coffee-table', s.x + fx * 1.0, s.z + fz * 1.0, s.rot, { pad: 0.05 }); const [sx, sz] = side(s.rot); F.place('armchair', s.x + sx * 1.6 + fx * 0.9, s.z + sz * 1.6 + fz * 0.9, s.rot - Math.PI / 2, { pad: 0.02 }); }
  }
  const z0 = p ? (p.rot === 0 ? p.c.z + 1.0 : i.z0 + 0.6) : i.z0 + 0.6;
  const tabs = bistroTables(ctx, { x0: i.x0 + 0.4, x1: i.x1 - 0.4, z0, z1: i.z1 - 0.9 }, { max: ctx.area > 60 ? 14 : 8, color: '#6b4a2e', chair: '#2b2b2b', food: ['food-coffee-cappuccino', 'food-croissant', 'food-coffee-latte', 'food-croissant', 'food-coffee-latte', 'food-coffee-cappuccino'] });
  seatDiners(ctx, tabs, { max: ctx.area > 60 ? 12 : 5 }); // W4: ~65% das cadeiras (antes 5/3)
  F.wallItem('potted-plant');
}
function cafeLights(ctx) {
  const { F, rect: r } = ctx;
  const i = F.inner, w = i.x1 - i.x0, d = i.z1 - i.z0;
  const nx = clamp(Math.round(w / 2.2), 1, 5), nz = clamp(Math.round(d / 2.6), 1, 3);
  // V8 (U-C, 12): fileiras de pendentes de filamento (lâmpadas 2400 K emissivas); a luz pontual também é 2400 K
  for (let b = 0; b < nz; b++) F.deco('uc-filament-pendants', (i.x0 + i.x1) / 2, i.z0 + (b + 0.5) * d / nz, 0, { params: { n: clamp(nx, 2, 5), gap: r3(Math.min(1.6, w / (nx + 0.5))), drop: 0.8 + (b % 2) * 0.2, color: KEL.k2400 } });
  warm(ctx, (r.x1 - r.x0) * (r.z1 - r.z0) > 45 ? 2 : 1, { kelvin: 2400, intensity: 5.4, name: 'Luz da cafeteria' });
}
T('cafe-floor', { label: 'Cafeteria', hub: true, vitrine: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish: furnishCafe, lights: cafeLights });
T('store-cafe', { label: 'Cafeteria (shopping)', vitrine: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish: furnishCafe, lights: cafeLights });
MALL_STORES.push('store-icecream', 'store-cafe');

// ------------------------------------------------------------------ boate (102/103)
const DANCES = ['club', 'club', 'disco', 'groove', 'samba', 'robot'];
const NEONS = ['#ff2fb0', '#00e5ff', '#b6ff00', '#9b5cff', '#ffd23f'];
function furnishClub(ctx) {
  const { F, R } = ctx;
  const i = F.inner, w = i.x1 - i.x0, d = i.z1 - i.z0;
  const cyber = ctx.o?.theme === 'cyber' || !!ctx.plan?.cyber;
  const title = ctx.plan?.clubName || ctx.plan?.title || 'Boate';
  // DJ no fundo (de frente para a pista), caixas de som dos lados, neon em cima
  let djAt = null;
  for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2]) if ((djAt = F.place('dj-booth', (i.x0 + i.x1) / 2 + off, i.z0 + 0.47, 0, { pad: 0.02 }))) break;
  const dj = djAt ? { ...djAt, ents: djAt.ents } : (F.wallItem('dj-booth', { sides: ['back'] }) || F.wallItem('dj-booth', { sides: ['left', 'right', 'front'] }));
  let fcx = (i.x0 + i.x1) / 2, fcz = (i.z0 + i.z1) / 2, fw = clamp(w - 4.2, 2.5, 8), fd = clamp(d - 4.4, 2.5, 7);
  if (dj) {
    const [sx, sz] = side(dj.rot), [fx, fz] = fwd(dj.rot);
    for (const s of [-1, 1]) F.place('club-speaker', dj.x + sx * s * 1.65, dj.z + sz * s * 1.65, dj.rot, { pad: 0.02 });
    F.deco('neon-anim', dj.x - fx * 0.3, dj.z - fz * 0.3, dj.rot, { params: { text: title.toUpperCase().slice(0, 14), color: R.pick(NEONS), mode: R.pick(['cycle', 'flicker']), w: 2.6, y: 2.45 } });
    for (const s of [-1, 1]) F.deco('laser-fx', dj.x + sx * s * 1.1 - fx * 0.1, dj.z + sz * s * 1.1 - fz * 0.1, dj.rot, { params: { y: 2.9 } });
    const along = Math.abs(sx) > 0.5; // DJ na parede de trás/frente → a pista se estende em z
    if (along) { fd = clamp(d - 1.4 - 2.6, 2.5, 7); fcz = dj.z + fz * (0.75 + fd / 2 + 0.45); fcx = clamp(dj.x, i.x0 + fw / 2 + 0.3, i.x1 - fw / 2 - 0.3); } else { fw = clamp(w - 1.4 - 2.6, 2.5, 8); fcx = dj.x + fx * (0.75 + fw / 2 + 0.45); }
  }
  // pista (reserva o chão; tamanho cabe no que sobrou)
  let floor = null;
  for (let k = 0; k < 6 && !floor; k++) {
    const box = { x0: fcx - fw / 2, x1: fcx + fw / 2, z0: fcz - fd / 2, z1: fcz + fd / 2 };
    if (F.fits(box)) { F.reserve(box); floor = { ...box }; } else { fw = Math.max(2, fw - 0.6); fd = Math.max(2, fd - 0.5); }
  }
  if (floor) {
    F.deco('dance-floor', fcx, fcz, 0, { params: { w: r3(fw), d: r3(fd) }, name: 'Pista de dança' });
    // treliças com moving heads e estrobos; globo no meio
    for (const s of [-1, 1]) {
      const tz = fcz + s * fd * 0.3;
      F.deco('truss', fcx, tz, 0, { params: { l: r3(fw), y: 2.88 } });
      for (const xs of [-0.33, 0.33]) F.deco('moving-head', fcx + xs * fw, tz, 0, { params: { y: 2.66 } });
      F.deco('strobe-light', fcx + s * fw * 0.48, tz, 0, { params: { y: 2.66 } });
    }
    F.deco('mirror-ball', fcx, fcz, 0, { params: { y: 2.62, r: r3(clamp(Math.max(fw, fd) * 0.75, 3, 7)) } });
  }
  // fitas de LED nas paredes laterais
  for (const [x, rot] of [[i.x0 + 0.03, Math.PI / 2], [i.x1 - 0.03, -Math.PI / 2]]) F.deco('led-bar', x, (i.z0 + i.z1) / 2, rot, { params: { l: r3(d - 0.6), y: 2.92 } });
  // V8 (U-C, 16): painéis acústicos pretos (com fio de neon roxo) nas paredes laterais
  for (const [x, rot] of [[i.x0 + 0.04, Math.PI / 2], [i.x1 - 0.04, -Math.PI / 2]]) F.deco('uc-acoustic-panels', x, (i.z0 + i.z1) / 2, rot, { y: 0.9, params: { w: r3(Math.max(2, d - 1.4)), h: 1.4 } });
  // bar com bartender e estante de bebidas
  const barShop = { kind: 'restaurant', name: 'Bar — ' + title, style: 'modern', items: clubBarMenu(cyber) };
  const bar = counterAt(ctx, 'bar-counter', { extra: { interact: { type: 'shop', state: 'closed', shop: barShop } }, name: 'Bar' }, ['left', 'right']);
  if (bar) {
    F.place('bottle-wall', bar.wall[0] + fwd(bar.rot)[0] * 0.2, bar.wall[1] + fwd(bar.rot)[1] * 0.2, bar.rot, { force: true, params: { led: R.pick(NEONS) } });
    npc(ctx, bar.nx + fwd(bar.rot)[0] * 0.15, bar.nz + fwd(bar.rot)[1] * 0.15, bar.rot, `Bartender ${R.pick(NAMES)}`, 'waiter', barShop);
    const [sx, sz] = side(bar.rot), [fx, fz] = fwd(bar.rot);
    for (let k = -1.5; k <= 1.5; k++) F.place('stool', bar.c.x + sx * k * 0.6 + fx * 0.75, bar.c.z + sz * k * 0.6 + fz * 0.75, bar.rot, {});
  }
  // área VIP: sofás na parede do outro lado, mesinha com espumante e a corda
  const vipSide = bar?.side === 'left' ? ['right'] : bar?.side === 'right' ? ['left'] : ['left', 'right'];
  const sofa = F.wallItem('sofa', { sides: vipSide, params: { color: cyber ? '#2b1d3a' : '#5a0b1a' } });
  if (sofa) {
    const [fx, fz] = fwd(sofa.rot), [sx, sz] = side(sofa.rot);
    const t = F.place('coffee-table', sofa.x + fx * 1.0, sofa.z + fz * 1.0, sofa.rot, { pad: 0.02 });
    if (t) for (const k of [-0.25, 0.25]) F.deco('food-wine', t.x + sx * k, t.z + sz * k, 0, { y: 0.45 });
    F.wallItem('sofa', { sides: vipSide, params: { color: cyber ? '#2b1d3a' : '#5a0b1a' } });
    F.deco('velvet-rope', sofa.x + fx * 1.9, sofa.z + fz * 1.9, sofa.rot, { params: { l: 2.6 } });
  }
  // gente dançando na pista (dança do pacote K pelo estado `social`)
  if (floor && ctx.o?.npcs !== false) {
    const n = clamp(Math.round((fw * fd) / 4), 3, 9);
    for (let k = 0; k < n; k++) {
      const x = floor.x0 + 0.5 + R.next() * (fw - 1), z = floor.z0 + 0.5 + R.next() * (fd - 1);
      const face = dj ? Math.atan2(dj.x - x, dj.z - z) : R.range(0, 6.28);
      const e = npc(ctx, x, z, face, `${R.pick(['Dançarino(a)', 'Clubber', 'Frequentador(a)'])} ${R.pick(NAMES)}`, 'dancer');
      e.social = { k: 'dance', s: R.pick(DANCES), t: 0, p: e.position.slice() };
    }
  }
  ensureMin(ctx);
}
function ensureMin(ctx) { if (ctx.F.items.length < 3) ctx.F.wallItem('potted-plant'); }
function clubLights(ctx) {
  const { B, L, by, rect: r, circuit } = ctx;
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, w = r.x1 - r.x0, d = r.z1 - r.z0, long = w >= d;
  const off = (long ? w : d) * 0.25;
  const a = B.light(long ? cx - off : cx, by + 2.5, long ? cz : cz - off, { color: '#ff2fb0', intensity: 6, distance: 12, level: L, name: 'Luz do show', circuit }); a.show = 'stage';
  const b = B.light(long ? cx + off : cx, by + 2.5, long ? cz : cz + off, { color: '#00e5ff', intensity: 6, distance: 12, level: L, name: 'Luz do show', circuit }); b.show = 'stage';
  const c = B.light(cx, by + 2.7, r.z1 - 1.2, { kelvin: 3200, intensity: 3.5, distance: 10, level: L, name: 'Luz da casa', circuit }); c.show = 'house';
}
T('club-floor', { label: 'Pista da boate', hub: true, windows: false, floor: { modern: 'concrete', medieval: 'planks' }, furnish: furnishClub, lights: clubLights });
T('club-lobby', { label: 'Entrada da boate', hub: true, windows: false, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F, R } = ctx;
  const shop = { kind: 'general', name: 'Bilheteria', style: 'modern', items: [{ id: 'entrada', name: 'Entrada (pista)', icon: '🎟️', price: 40, cat: 'Entrada' }, { id: 'vip', name: 'Pulseira VIP', icon: '💎', price: 150, cat: 'Entrada' }, { id: 'chapelaria', name: 'Chapelaria', icon: '🧥', price: 10, cat: 'Serviços' }] };
  const p = counterAt(ctx, 'reception-desk', { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Bilheteria', gap: 1.4 }, ['left', 'right', 'back']);
  if (p) npc(ctx, p.nx, p.nz, p.rot, `Bilheteiro(a) ${R.pick(NAMES)}`, 'cashier', shop);
  F.wallItem('clothes-rack', { sides: ['left', 'right'] });
  F.wallItem('potted-plant');
  F.deco('mirror-ball', F.cx, F.cz, 0, { params: { y: 2.55, r: 3 } }); // V8 (U-C, 16): globo espelhado no hall
  // seguranças perto da porta de dentro
  const ops = ctx.room.openings || [];
  const inner = ops.find(o => o.side === 'back') || ops[0];
  const i = F.inner;
  if (inner) {
    const t = (inner.t0 + inner.t1) / 2;
    for (const s of [-1, 1]) npc(ctx, t + s * 1.15, i.z0 + 0.55, Math.PI, `Segurança ${R.pick(['Brutus', 'Tanque', 'Rocha', 'Muralha', 'Gigante', 'Touro'])}`, 'guard');
  }
}, lights: ctx => warm(ctx, 1, { color: '#9b5cff', intensity: 3, distance: 8, name: 'Neon da entrada' }) });

/** Boate completa (dados). o: { seed, size, style/theme ('cyber'), origin, rotation, baseY, furnish, lights }. */
export function buildClub(o = {}) {
  const R = makeRng(`boate-${o.seed ?? 1}`);
  const cyber = o.theme === 'cyber' || o.layout === 'cyber';
  const so = { size: o.size || 'medium' };
  const W = bySize(so, [13.5, 16.5, 19.5]), D = bySize(so, [15, 18, 21]);
  const lobbyD = 3, backD = 3.5;
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const back = ['restroom', 'stockroom', 'restroom'];
  const rooms = [{ x0, x1, z0: z1 - lobbyD, z1, type: 'club-lobby' }, { x0, x1, z0: z0 + backD, z1: z1 - lobbyD, type: 'club-floor' }];
  back.forEach((t, k) => rooms.push({ x0: k === 0 ? x0 : r3(x0 + (k * W) / 3), x1: k === 2 ? x1 : r3(x0 + ((k + 1) * W) / 3), z0, z1: z0 + backD, type: t, label: t === 'restroom' ? (k === 0 ? 'Banheiro masculino' : 'Banheiro feminino') : undefined }));
  const title = cyber ? R.pick(['Neon Pulse', 'Club Sintético', 'Vórtex 2088', 'Cromo Club']) : R.pick(['Boate Fênix', 'Club Eclipse', 'Discoteca Galáxia', 'Vibe Club', 'Boate Pulsar']);
  const cd = decorClub({ W, D, floors: 1, doorW: 1.8, lane: -6.2 }); // V8 (U-C, 16): concreto preto fosco, neon, fila com cordas e holofotes
  const res = buildFromPlan({ style: 'modern', material: o.material || (cyber ? R.pick(['concrete', 'metal']) : 'concrete'), seed: `${o.seed ?? 1}-boate`, furnish: o.furnish !== false, roof: 'flat', origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0, power: true, theme: cyber ? 'cyber' : 'modern', doorType: cyber ? 'metal' : null },
    { W, D, prefix: 'boate-', floors: [{ rooms, doorWidth: (a, b) => ((a.type === 'club-lobby' && b.type === 'club-floor') || (b.type === 'club-lobby' && a.type === 'club-floor') ? 1.6 : null) }], entrance: { x: W / 2, width: 1.8, name: 'Entrada da boate', doorType: cyber ? 'metal' : 'double' }, title, clubName: title, cyber, rooftop: { avoid: cd.avoid } });
  const B = new Builder({ groupId: res.groupId, origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0 });
  B.ents = res.entities;
  // fachada: neon grande, fita de LED e corda da fila
  B.item('neon-anim', 0, 0, z1 + 0.28, 0, { collider: 'none', name: 'Letreiro da boate', params: { text: title.toUpperCase().slice(0, 14), color: R.pick(NEONS), mode: R.pick(['cycle', 'flicker', 'scroll']), w: 3.6, y: 3.6 } });
  cd.decorate(B);
  const [fx, fz] = B.P(0, z1 + 3);
  return { entities: B.ents, size: [W, D], groupId: res.groupId, title, front: [fx, fz], building: res };
}
// V8 (W2 D6): a boate da cidade usa o gerador do clube grande (salão, mezanino com camarotes e escadas) no lote fixo
// da cidade (13,5 × 15 m no pequeno). buildClub (sem mezanino) segue para quem o chamar diretamente.
const CITY_CLUB_LOT = { small: [13.5, 15], medium: [16.5, 18], large: [19.5, 21] };
EXTRA_BUILDINGS.nightclub = o => buildBigClub({ ...o, lot: CITY_CLUB_LOT[o.size] || CITY_CLUB_LOT.small, theme: o.theme === 'cyber' ? 'cyber' : 'modern' });

// ------------------------------------------------------------------ boate grande (V7 W2e, item 38)
// Mapa da boate (ferramenta 🏠 e tipo de mapa): salão amplo com pista central, palco do DJ (mesa, toca-discos,
// caixas empilhadas, telão), bares dos dois lados, VIP na frente, banheiros e depósito atrás, área de fumantes e fila.
// O lote da cidade continua usando buildClub (tamanho fixo, dentro de EXTRA_DIMS). Pequena 30×24, média 45×34,
// grande 60×45 m. Só a sala do salão tem as 3 luzes do show (clubLights); o resto é emissivo ou material do show.
const BIG_CLUB = { W: [30, 45, 60], D: [24, 34, 45], lobbyD: [4, 5, 6], backD: [4, 4.5, 5], restW: [6, 7, 8], dancers: [16, 26, 36], mezD: [5, 6, 7], camW: [4.5, 5, 5.5] };
// V7 (W2i, 38): mezanino — 2º andar só nas laterais do fundo do salão (camarotes), com uma escada em cada lado.
// O centro (palco do DJ, telão, treliças) fica sem laje: a altura é o telhado do 2º andar (6 m).
const MEZ_STAIR_LEN = 5; // comprimento da escada (3 m de altura); a rampa sai da pista e sobe para −Z até o camarote
const DJS = ['Nico', 'Lua', 'Kairo', 'Mia', 'Bento', 'Sol', 'Rafa', 'Vera'];
function furnishHall(ctx) {
  const { F, R } = ctx;
  const i = F.inner, w = i.x1 - i.x0, d = i.z1 - i.z0, cx = (i.x0 + i.x1) / 2;
  const cyber = ctx.o?.theme === 'cyber' || !!ctx.plan?.cyber;
  const title = ctx.plan?.clubName || ctx.plan?.title || 'Boate';
  const dancers = ctx.plan?.dancers ?? 16;
  const stageZ = i.z0 + 1.32; // palco encostado na parede (a caixa de 2,6 m começa em z0)
  // V7 (W2i, 38): as duas escadas do mezanino ficam livres (mais 0,8 m de folga em cada ponta), antes de bares e pista
  const mz = ctx.plan?.mezz;
  if (mz) for (const [xa, xb] of [[mz.x1 - 1.9, mz.x1 - 0.1], [mz.x0 + 0.1, mz.x0 + 1.9]]) F.reserve({ x0: xa, x1: xb, z0: mz.zm1 - 0.8, z1: mz.zm1 + mz.stair + 0.8 });
  // palco do DJ no fundo, centralizado; o DJ fica atrás da mesa, de frente para a pista (rot 0 = +Z)
  // o palco procura o lugar livre mais perto do centro (uma porta de banheiro/depósito pode estar na parede)
  let stage = null;
  for (const off of [0, 3, -3, 6, -6, 1.5, -1.5, 9, -9]) if ((stage = F.place('dj-stage-big', cx + off, stageZ, 0, { params: { w: 10 } }))) break;
  const cxs = stage ? stage.x : cx; // eixo da pista, das treliças e do DJ: acompanha o palco
  if (stage) {
    const dj = npc(ctx, cxs, i.z0 + 0.95, 0, `DJ ${R.pick(DJS)}`, 'dj');
    dj.position[1] = 0.37; // em cima do palco (0,35 m)
    for (const s of [-1, 1]) F.deco('led-screen', cxs + s * 7.2, i.z0 + 0.08, 0, { y: 1.6, params: { w: 4, h: 2.4 } });
    for (const s of [-1, 1]) F.place('speaker-stack', cxs + s * 5.9, i.z0 + 0.75, 0, { pad: 0.02 });
    for (const s of [-1, 1]) F.deco('laser-fx', cxs + s * 4.4, i.z0 + 0.9, 0, { params: { y: 2.9 } });
  }
  // pista: retângulo central na frente do palco; o resto do salão fica para bares, VIP e passagem
  const top = i.z0 + 3.0, bottom = i.z1 - 3.4;
  const fw = clamp(w - 9.6, 6, 22), fd = clamp(bottom - top, 4, 16), fcz = (top + bottom) / 2;
  const box = { x0: cxs - fw / 2, x1: cxs + fw / 2, z0: fcz - fd / 2, z1: fcz + fd / 2 };
  const floor = F.fits(box) ? F.reserve(box) : null;
  if (floor) {
    F.deco('dance-floor', cxs, fcz, 0, { params: { w: r3(fw), d: r3(fd) }, name: 'Pista de dança' });
    for (const s of [-1, 1]) {
      const tz = fcz + s * fd * 0.3;
      F.deco('truss', cxs, tz, 0, { params: { l: r3(fw), y: 2.88 } });
      for (const xs of [-0.4, -0.14, 0.14, 0.4]) F.deco('moving-head', cxs + xs * fw, tz, 0, { params: { y: 2.66 } });
      F.deco('strobe-light', cxs + s * fw * 0.47, tz, 0, { params: { y: 2.66 } });
    }
    F.deco('mirror-ball', cxs, fcz, 0, { params: { y: 2.62, r: r3(clamp(Math.max(fw, fd) * 0.6, 3, 7)) } });
    // V7 (W2e): neblina baixa sobre a pista (opacidade pelo show)
    F.deco('fog-low', cxs, fcz, 0, { params: { w: r3(fw + 2), d: r3(fd + 2) } });
    // caixas de som grandes nos cantos da pista
    for (const [x, z] of [[floor.x0 - 0.9, floor.z0 - 0.4], [floor.x1 + 0.9, floor.z0 - 0.4], [floor.x0 - 0.9, floor.z1 + 0.4], [floor.x1 + 0.9, floor.z1 + 0.4]]) F.place('speaker-stack', x, z, 0, { pad: 0.02 });
    // gente dançando: uma pessoa por célula da grade (sem sobreposição); quais células é sorteado
    const cell = 1.7, nx = Math.max(1, Math.floor((fw - 0.8) / cell)), nz = Math.max(1, Math.floor((fd - 0.8) / cell));
    const cells = [];
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) cells.push([a, b]);
    R.shuffle(cells);
    if (ctx.o?.npcs !== false) for (const [a, b] of cells.slice(0, Math.min(dancers, cells.length))) {
      const x = floor.x0 + 0.4 + a * cell + cell / 2 + R.range(-0.25, 0.25), z = floor.z0 + 0.4 + b * cell + cell / 2 + R.range(-0.25, 0.25);
      const e = npc(ctx, x, z, Math.atan2(cxs - x, stageZ - z), `${R.pick(['Dançarino(a)', 'Clubber', 'Frequentador(a)'])} ${R.pick(NAMES)}`, 'dancer');
      e.social = { k: 'dance', s: R.pick(DANCES), t: 0, p: e.position.slice() };
    }
  }
  // bares nas duas paredes laterais: prateleira de garrafas, baristas e banquetas
  for (const wl of [['left'], ['right']]) {
    const bar = counterAt(ctx, 'bar-counter', { extra: { interact: { type: 'shop', state: 'closed', shop: { kind: 'restaurant', name: 'Bar — ' + title, style: 'modern', items: clubBarMenu(cyber) } } }, name: 'Bar' }, wl);
    if (!bar) continue;
    const [fx, fz] = fwd(bar.rot), [sx, sz] = side(bar.rot);
    F.place('bottle-shelf-big', bar.wall[0] + fx * 0.2, bar.wall[1] + fz * 0.2, bar.rot, { force: true, params: { l: 3.6 } });
    npc(ctx, bar.nx + fx * 0.15, bar.nz + fz * 0.15, bar.rot, `Barista ${R.pick(NAMES)}`, 'barista', { kind: 'restaurant', name: 'Bar — ' + title, style: 'modern', items: clubBarMenu(cyber) });
    for (let k = -2.5; k <= 2.5; k += 1) F.place('stool', bar.c.x + sx * k * 0.6 + fx * 0.75, bar.c.z + sz * k * 0.6 + fz * 0.75, bar.rot, {});
  }
  // VIP na frente (dos dois lados da porta do salão): sofá, mesinha com espumante, corda e garçom
  for (let s = 0; s < 2; s++) {
    const sofa = F.wallItem('sofa', { sides: ['front'], params: { color: cyber ? '#2b1d3a' : '#5a0b1a' } });
    if (!sofa) continue;
    const [fx, fz] = fwd(sofa.rot), [sx, sz] = side(sofa.rot);
    const t = F.place('coffee-table', sofa.x + fx * 1.0, sofa.z + fz * 1.0, sofa.rot, { pad: 0.02 });
    if (t) for (const k of [-0.25, 0.25]) F.deco('food-wine', t.x + sx * k, t.z + sz * k, 0, { y: 0.45 });
    F.deco('velvet-rope', sofa.x + fx * 2.0 + sx * 1.2, sofa.z + fz * 2.0 + sz * 1.2, sofa.rot, { params: { l: 2.4 } });
    npc(ctx, sofa.x + sx * 1.5 + fx * 1.2, sofa.z + sz * 1.5 + fz * 1.2, sofa.rot + Math.PI, `Garçom ${R.pick(NAMES)}`, 'waiter');
  }
  // seguranças perto da porta do salão (a da bilheteria tem os seus, no lobby)
  for (const s of [-1, 1]) npc(ctx, cx + s * 2.1, i.z1 - 0.7, Math.PI, `Segurança ${R.pick(['Brutus', 'Tanque', 'Rocha', 'Muralha', 'Gigante'])}`, 'guard');
  // V8 (U-C, 16): painéis acústicos pretos nas paredes laterais do salão
  for (const [x, rot] of [[i.x0 + 0.04, Math.PI / 2], [i.x1 - 0.04, -Math.PI / 2]]) F.deco('uc-acoustic-panels', x, (i.z0 + i.z1) / 2, rot, { y: 0.9, params: { w: r3(Math.max(2, d - 1.6)), h: 1.4 } });
  ensureMin(ctx);
}

/** Boate grande (mapa e ferramenta 🏠). Mesmo formato de retorno que buildClub. */
export function buildBigClub(o = {}) {
  const R = makeRng(`boate-big-${o.seed ?? 1}`);
  const cyber = o.theme === 'cyber' || o.layout === 'cyber';
  const so = { size: o.size || 'medium' };
  // V8 (W2 D6): lote fixo (o da cidade, ex.: [13.5, 15]): mesmo salão, mezanino e escadas do clube grande, em proporção menor
  const L = o.lot || null;
  const W = L ? L[0] : bySize(so, BIG_CLUB.W), D = L ? L[1] : bySize(so, BIG_CLUB.D);
  const lobbyD = L ? 3 : bySize(so, BIG_CLUB.lobbyD), backD = L ? 3 : bySize(so, BIG_CLUB.backD), restW = L ? W / 3 : bySize(so, BIG_CLUB.restW);
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const rooms = [{ x0, x1, z0: z1 - lobbyD, z1, type: 'club-lobby' }, { x0, x1, z0: z0 + backD, z1: z1 - lobbyD, type: 'club-hall' }];
  // atrás: banheiro masculino, feminino e depósito (o resto da largura)
  const xm = x0 + restW, xf = xm + restW;
  rooms.push({ x0, x1: xm, z0, z1: z0 + backD, type: 'restroom', label: 'Banheiro masculino' });
  rooms.push({ x0: xm, x1: xf, z0, z1: z0 + backD, type: 'restroom', label: 'Banheiro feminino' });
  rooms.push({ x0: xf, x1, z0, z1: z0 + backD, type: 'stockroom', label: 'Depósito' });
  const title = cyber ? R.pick(['Neon Pulse', 'Club Sintético', 'Vórtex 2088', 'Cromo Club']) : R.pick(['Boate Fênix', 'Club Eclipse', 'Discoteca Galáxia', 'Vibe Club', 'Boate Pulsar']);
  const dancers = L ? 10 : bySize(so, BIG_CLUB.dancers);
  // V7 (W2i, 38): 2º andar só sobre as laterais do fundo do salão (camarotes); o resto do 2º andar é vazio (sem laje)
  const mezD = L ? 4 : bySize(so, BIG_CLUB.mezD), camW = L ? 3.5 : bySize(so, BIG_CLUB.camW);
  const zh0 = z0 + backD, zm1 = zh0 + mezD;
  const upRooms = [
    { x0, x1: x0 + camW, z0: zh0, z1: zm1, type: 'club-camarote', label: 'Camarote esquerdo' },
    { x0: x1 - camW, x1, z0: zh0, z1: zm1, type: 'club-camarote', label: 'Camarote direito' },
    { x0: x0 + camW, x1: x1 - camW, z0: zh0, z1: zm1, type: 'club-void' },
    { x0, x1, z0, z1: zh0, type: 'club-void' },
    { x0, x1, z0: zm1, z1, type: 'club-void' },
  ];
  // sem paredes internas no 2º andar (é tudo aberto para o salão); as grades ficam por conta própria
  const upOpen = [[0, 2], [1, 2], [0, 3], [1, 3], [0, 4], [1, 4], [2, 3], [2, 4]];
  const mezz = { x0, x1, zm1, stair: MEZ_STAIR_LEN, camW };
  const cd = decorClub({ W, D, floors: 2, doorW: 2.2, lane: L ? -6.8 : -12.8 }); // V8 (U-C, 16)
  const res = buildFromPlan({ style: 'modern', material: o.material || (cyber ? R.pick(['concrete', 'metal']) : 'concrete'), seed: `${o.seed ?? 1}-boate-big`, furnish: o.furnish !== false, roof: 'flat', origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0, power: true, theme: cyber ? 'cyber' : 'modern', doorType: cyber ? 'metal' : null },
    { W, D, prefix: 'boate-', floors: [{ rooms, doorWidth: (a, b) => ((a.type === 'club-lobby' && b.type === 'club-hall') || (b.type === 'club-lobby' && a.type === 'club-hall') ? 2.4 : null) }, { rooms: upRooms, open: upOpen }], entrance: { x: W / 2, width: 2.2, name: 'Entrada da boate', doorType: cyber ? 'metal' : 'double' }, title, clubName: title, cyber, dancers, mezz, rooftop: { avoid: cd.avoid } });
  const B = new Builder({ groupId: res.groupId, origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0 });
  B.ents = res.entities;
  // V7 (W2i, 38): escadas andáveis (mesmo contrato da escada rolante do shopping) e grades dos camarotes
  for (const cx of [x1 - 1.0, x0 + 1.0]) {
    const zStart = zm1 + MEZ_STAIR_LEN;
    B.prop('stairs', cx, 0.02, zStart, Math.PI, {
      name: 'Escada do mezanino', collider: 'box', level: 0, surface: 'stone',
      params: { w: 1.2, length: MEZ_STAIR_LEN, height: 3, steps: 14, material: 'concrete', rail: true },
      extra: { stairs: { fromLevel: 0, toLevel: 1, bottom: B.V(cx, 0.02, zStart + 0.55), top: B.V(cx, 3, zm1 - 0.55) } },
    });
  }
  const grade = (x, z, rot, length) => B.prop('fence', x, 3, z, rot, { name: 'Grade do camarote', level: 1, surface: 'wood', params: { length: r3(length), height: 1.0, style: 'iron' } });
  // frente de cada camarote (com vão de 1,7 m no pouso da escada) e as laterais/fundo que dão para o salão
  grade((x0 + camW + x0 + 1.7) / 2, zm1 + 0.05, 0, camW - 1.7); // esquerdo: vão à esquerda (pouso da escada)
  grade((x1 - camW + x1 - 1.7) / 2, zm1 + 0.05, 0, camW - 1.7);
  grade(x0 + camW, (zh0 + zm1) / 2, Math.PI / 2, mezD);
  grade(x1 - camW, (zh0 + zm1) / 2, Math.PI / 2, mezD);
  grade((x0 + x0 + camW) / 2, zh0 + 0.05, 0, camW);
  grade((x1 - camW + x1) / 2, zh0 + 0.05, 0, camW);
  // fachada: toldo e letreiro do tipo, neon grande, fita de LED e cordas da fila
  applyFacade(B, 'nightclub', { W, D, text: title });
  B.item('neon-anim', 0, 0, z1 + 0.28, 0, { collider: 'none', name: 'Letreiro da boate', params: { text: title.toUpperCase().slice(0, 14), color: R.pick(NEONS), mode: R.pick(['cycle', 'flicker', 'scroll']), w: 4.6, y: 3.6 } });
  cd.decorate(B);
  // fila na calçada (clientes parados, de frente para a porta)
  for (let k = 0; k < 7; k++) B.push(createEntity('token', { name: `Cliente ${R.pick(NAMES)}`, position: B.V(L ? -1 - k * 0.9 : -5.5 - k * 1.1, 0.02, z1 + 2.2 + (k % 2) * 0.5), facing: B.R(Math.PI), groupId: res.groupId, disposition: 'neutral', level: 0, npc: { role: 'customer', seed: Math.floor(R.next() * 1e9) }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' } }));
  // área de fumantes do lado de fora: banco e vasos (decoração)
  if (!L) { // no lote da cidade não há espaço ao lado (fica na calçada da rua)
    B.item('bench-wood', W / 2 + 3.2, 0, z1 + 3.0, Math.PI / 2, { name: 'Banco (fumantes)' });
    for (const x of [W / 2 + 2.4, W / 2 + 4.2]) B.item('potted-plant', x, 0, z1 + 5.2, 0, {});
  }
  const [fx, fz] = B.P(0, z1 + 3);
  return { entities: B.ents, size: [W, D], groupId: res.groupId, title, front: [fx, fz], building: res };
}
T('club-hall', { label: 'Salão da boate (grande)', hub: true, windows: false, floor: { modern: 'concrete', medieval: 'planks' }, furnish: furnishHall, lights: clubLights });
// V7 (W2i, 38): camarote do mezanino (sofá e mesa com espumante, dois convidados) e vazio do 2º andar (sem laje, sem luz real)
T('club-camarote', { label: 'Camarote (mezanino)', hub: false, windows: false, floor: { modern: 'concrete', medieval: 'planks' }, lights: () => {}, furnish(ctx) {
  const { F, R } = ctx;
  // V8 (W2 D6): o patamar da escada (ponta de cima) fica livre: sem ele o andar do camarote não tem acesso (validateMap)
  const mz = ctx.plan?.mezz;
  if (mz && ctx.rect) { const sx = ctx.rect.x0 <= mz.x0 + 0.01 ? mz.x0 + 1.0 : mz.x1 - 1.0; F.reserve({ x0: sx - 0.9, x1: sx + 0.9, z0: mz.zm1 - 1.4, z1: mz.zm1 + 0.1 }); }
  const i = F.inner, cx = (i.x0 + i.x1) / 2, zf = i.z1; // a grade fica em zf; o sofá de costas para a grade, virado para o salão (rot 0 = +Z)
  // V7 (fechamento): o sofá às vezes não cabe na posição ideal (o camarote saía com 1 convidado, não 2): tenta outras
  // distâncias da grade e, por último, põe à força (o sofá entra no cômodo, que é do mezanino)
  let sofa = null;
  for (const dz of [1.0, 0.8, 1.2, 0.6]) if ((sofa = F.place('sofa', cx, zf - dz, 0, { pad: 0.02 }))) break;
  if (!sofa) sofa = F.place('sofa', cx, zf - 1.0, 0, { pad: 0.02, force: true });
  const t = F.place('coffee-table', cx, zf - 2.3, 0, { pad: 0.02 });
  if (t) for (const k of [-0.25, 0.25]) F.deco('food-wine', t.x + k, t.z, 0, { y: 0.45 });
  if (sofa) npc(ctx, cx - 1.1, zf - 0.6, 0, `Convidado ${R.pick(NAMES)}`, 'vip');
  npc(ctx, cx + 1.1, zf - 0.6, 0, `Convidado ${R.pick(NAMES)}`, 'vip');
} });
T('club-void', { label: 'Vazio do salão (2º andar)', noFloor: true, leaf: true, windows: false, lights: () => {}, furnish() {} });

/** Loja de rua pequena (sorveteria/cafeteria) para a cidade. */
function buildShopfront(kind, o = {}) {
  const R = makeRng(`${kind}-${o.seed ?? 1}`);
  const W = 10.5, D = 9;
  const front = kind === 'cafe' ? 'cafe-floor' : 'icecream-floor';
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, zb = z0 + 3;
  const title = kind === 'cafe' ? R.pick(['Café Grão Nobre', 'Cafeteria Aroma', 'Coffee & Prosa']) : R.pick(['Sorveteria Polo Norte', 'Gelateria Bella', 'Pinguim Gelado']);
  const rooms = [{ x0, x1, z0: zb, z1, type: front }, { x0, x1: 0, z0, z1: zb, type: 'stockroom' }, { x0: 0, x1, z0, z1: zb, type: 'restroom' }];
  const res = buildFromPlan({ style: 'modern', material: R.pick(['brick', 'plaster', 'concrete']), seed: `${o.seed ?? 1}-${kind}`, furnish: o.furnish !== false, roof: 'flat', origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0, power: true },
    { W, D, prefix: 'loja-', floors: [{ rooms: rooms.map(r => (r.type === front ? { ...r, storefront: true } : r)) }], entrance: { x: W / 2, width: 1.4, name: 'Entrada — ' + title }, title, shopName: title, ...(kind === 'cafe' ? { innerMat: 'brick' } : {}) }); // V8 (U-C, 12): tijolo exposto também nas paredes de dentro da cafeteria
  const B = new Builder({ groupId: res.groupId, origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0 });
  B.ents = res.entities;
  // V7 (35): fachada do tipo (toldo, letreiro e marco) — a cidade não passa por assemble
  if (!applyFacade(B, kind, { W, D, text: title })) B.item('store-sign', 0, 0.3, z1 + 0.17, 0, { collider: 'none', params: { text: title.toUpperCase().slice(0, 18), color: kind === 'cafe' ? '#e8c66a' : '#ff4f8b', bg: kind === 'cafe' ? '#2a1a12' : '#fff8f0' } });
  if (kind === 'cafe') for (const s of [-1, 1]) { B.item('bistro-table', s * 3, 0, z1 + 1.4, 0, { params: { color: '#6b4a2e' } }); B.item('bistro-chair', s * 3 + 0.5, 0, z1 + 1.4, -Math.PI / 2, { params: { color: '#2b2b2b' } }); }
  else B.item('icecream-cart', 3.2, 0, z1 + 1.6, 0, { extra: { interact: { type: 'shop', state: 'closed', shop: { kind: 'icecream', name: 'Carrinho de picolé', style: 'modern', items: iceCreamMenu().filter(x => /Picol/.test(x.name)) } } }, name: 'Carrinho de sorvete' });
  (kind === 'cafe' ? decorCafe(title) : decorIceCream(title))(B, { W, D, o: { place: true }, R }); // V8 (U-C, 11/12): toldo ondulado/janela de atendimento/guarda-sóis; toldo minimalista e ferro preto
  const [fx, fz] = B.P(0, z1 + 3);
  return { entities: B.ents, size: [W, D], groupId: res.groupId, title, front: [fx, fz], building: res };
}
EXTRA_BUILDINGS.cafe = o => buildShopfront('cafe', o);
EXTRA_BUILDINGS.icecream = o => buildShopfront('icecream', o);

// ------------------------------------------------------------------ mapas (estabelecimentos) e ferramenta 🏠
const SHOP_LAYOUTS = [['street', 'Loja de rua'], ['mall', 'Loja de shopping']];
function genShopKind(kind) {
  return (o, R) => {
    if (o.layout === 'mall') return generateMap('mall', { ...o, mustStores: [kind === 'cafe' ? 'store-cafe' : 'store-icecream'] });
    // V7 (36/37): cafeteria e sorveteria de rua maiores (balcão, mesas, freezers e sofás)
    const W = bySize(o, [13, 15.5, 18]), D = bySize(o, [15, 18, 21]);
    const front = kind === 'cafe' ? 'cafe-floor' : 'icecream-floor';
    const title = kind === 'cafe' ? R.pick(['Café Grão Nobre', 'Cafeteria Aroma', 'Coffee & Prosa', 'Café do Largo']) : R.pick(['Sorveteria Polo Norte', 'Gelateria Bella', 'Sorvetes da Praça', 'Pinguim Gelado']);
    const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, zb = z0 + 3.75;
    const rooms = [{ x0, x1, z0: zb, z1, type: front, storefront: true }, { x0, x1: 0, z0, z1: zb, type: 'stockroom' }, { x0: 0, x1, z0, z1: zb, type: 'restroom' }];
    return assemble({ ...o, style: 'modern' }, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.4 }, title, shopName: title, facade: kind, signColor: kind === 'cafe' ? '#e8c66a' : '#ff4f8b', decorate: kind === 'cafe' ? decorCafe(title) : decorIceCream(title), ...(kind === 'cafe' ? { innerMat: 'brick' } : {}) }, { title });
  };
}
function genClub(o, R) {
  const cyber = o.layout === 'cyber';
  const c = buildBigClub({ ...o, theme: cyber ? 'cyber' : 'modern', origin: [0, 0], rotation: 0, baseY: 0 }); // V7 (W2e, 38): mapa com o salão grande (a cidade usa buildClub)
  const B = new Builder({ groupId: c.groupId });
  B.ents = c.entities;
  const [W, D] = c.size, big = Math.max(W, D) + 12;
  B.prop('floor', 0, 0.006, D / 2 + 3, 0, { name: 'Calçada', collider: 'none', surface: 'stone', params: { w: W + 8, d: 6, thickness: 0.05, material: 'concrete', ...(cyber ? { color: '#5a5c66' } : {}) } });
  B.prop('floor', 0, 0.004, D / 2 + 9, 0, { name: 'Rua', collider: 'none', surface: 'stone', params: { w: big + 10, d: 6, thickness: 0.05, material: 'asphalt', ...(cyber ? { color: '#3a3c48' } : {}) } });
  for (const x of [-W / 2 - 1, W / 2 + 1]) { B.item('streetlight', x, 0.006, D / 2 + 4.8, 0, {}); }
  if (o.lights !== false) B.light(0, 4.2, D / 2 + 3.5, { color: cyber ? '#ff2fb0' : '#ffb347', intensity: 5, distance: 12, name: 'Luz da fachada' });
  if (cyber) for (let k = 0; k < 6; k++) B.item('puddle', R.range(-W / 2, W / 2), 0.02, D / 2 + R.range(2, 10), R.range(0, 6.28), { params: { s: r3(R.range(1.2, 2.8)) } });
  B.note(0, D / 2 + 1.5, { name: 'Entrada', title: c.title, text: `${c.title} — boate gerada com a semente ${o.seed}. Mestre: botão direito na pista, no DJ ou numa luz → "🪩 Show de luzes…".`, icon: '🪩' });
  return {
    entities: B.ents,
    scene: {
      name: c.title,
      environment: cyber ? { sky: true, skyPreset: 'night', timeOfDay: 23, ambient: 0.6, fog: { enabled: true, color: '#2a1838', density: 0.014, height: 6, falloff: 0.25, noise: 0.6 } } : { sky: true, skyPreset: 'night', timeOfDay: 23.5, ambient: 0.7, fog: { enabled: false } },
      vision: { fogOfWar: true, globalLight: false },
      weather: cyber ? { type: 'rain', intensity: 0.5, wetGround: 1 } : { type: 'none', intensity: 0.5 },
      background: { color: cyber ? '#14121a' : '#1e1f24' }, grid: { size: 1.5, unit: 'm', type: 'square' },
      club: { ...DEFAULT_CLUB },
      bounds: { minX: -big / 2 - 4, minZ: -big / 2 - 4, size: big + 14 },
    },
    building: c.building, // ferramenta 🏠 (tamanho/andares/grupo)
  };
}

// ------------------------------------------------------------------ fonte termal (88)
T('onsen-lobby', { label: 'Recepção do onsen', hub: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, R } = ctx;
  const shop = { kind: 'general', name: 'Recepção do onsen', style: 'modern', items: onsenMenu() };
  const p = counterAt(ctx, 'shop-counter', { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Recepção' }, ['left', 'right']);
  if (p) npc(ctx, p.nx, p.nz, p.rot, `Atendente ${R.pick(['Yumi', 'Kenta', 'Hana', 'Daichi', 'Sakura'])}`, 'cashier', shop, ctx.o?.feudalOnsen ? { npc: { role: 'cashier', seed: Math.floor(R.next() * 1e9), era: 'feudal' } } : {});
  F.wallItem(ctx.o?.feudalOnsen ? 'komodaru' : 'vending-jp', { sides: ['left', 'right', 'front'] });
  F.wallItem('bench-wood', { sides: ['front', 'left', 'right'] });
  F.wallItem('bonsai');
}, lights: ctx => warm(ctx, 1, { kelvin: 2400, intensity: 3.2, name: 'Lanterna da recepção' }) });
T('onsen-changing', { label: 'Vestiário', leaf: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('basket-shelf'); F.wallItem('basket-shelf');
  F.wallItem('wash-station', { sides: ['back'] }); F.wallItem('wash-station', { sides: ['back'] });
  F.wallItem('bench-wood'); F.wallItem('locker');
}, lights: ctx => warm(ctx, 1, { kelvin: 2600, intensity: 3, name: 'Luz do vestiário' }) });

/** V8 (J-B): árvores do onsen = a árvore orgânica de engine/nature.js (primitiva 'tree'), com a paleta japonesa. */
const ONSEN_TREES = {
  sakura: { season: 'spring', h: [4.4, 6.6], name: 'Cerejeira (sakura)' },
  momiji: { season: 'autumn', h: [4.2, 6], name: 'Bordo (momiji)' },
  matsu: { season: 'summer', h: [5, 7], name: 'Pinheiro japonês (matsu)' },
};
function genOnsen(o, R) {
  const feudal = (o.layout || 'feudal') !== 'modern';
  const size = bySize(o, [40, 46, 54]), half = size / 2;
  const W = 13.5, D = 9;
  const bz = half * 0.42; // centro do prédio (a frente dá para o caminho, +Z)
  const ops = [{ op: 'fill', layer: 'grass' }, { op: 'stroke', layer: feudal ? 'dirt' : 'stone', mode: 'paint', points: [[0, half - 2], [0, bz + D / 2 + 1]], radius: 1.5, strength: 1 }];
  const ents = [terrainEntity(size, ops, { density: 5, height: 0.3 })];
  const B = new Builder({ groupId: null, theme: feudal ? 'feudal' : 'japan' });
  B.ents = ents;
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, zb = z0 + 4.5;
  const rooms = [{ x0, x1, z0: zb, z1, type: 'onsen-lobby' }, { x0, x1: 0, z0, z1: zb, type: 'onsen-changing', label: 'Vestiário masculino' }, { x0: 0, x1, z0, z1: zb, type: 'onsen-changing', label: 'Vestiário feminino' }];
  const extraDoors = [{ axis: 'z', c: z0, t0: -3.6, t1: -2.6, name: 'Saída para a fonte (masc.)' }, { axis: 'z', c: z0, t0: 2.6, t1: 3.6, name: 'Saída para a fonte (fem.)' }];
  const res = buildFromPlan({ style: feudal ? 'medieval' : 'modern', material: feudal ? 'wood' : 'plaster', seed: `${o.seed}-onsen`, furnish: o.furnish !== false, roof: feudal ? 'hip' : 'flat', origin: [0, bz], rotation: 0, theme: feudal ? 'feudal' : 'japan', doorType: 'sliding', power: !feudal, feudalOnsen: feudal },
    { W, D, prefix: 'onsen-', floors: [{ rooms, extraDoors }], entrance: { x: W / 2, width: 1.6, doorType: feudal ? 'shoji' : 'sliding', name: 'Entrada do onsen' }, innerDoorType: feudal ? 'fusuma' : 'sliding', window: { width: 1.2, height: 1.0, sill: 0.9, spacing: 4.5 }, title: 'Onsen' });
  ents.push(...res.entities);
  const name = R.pick(['Onsen Yukemuri', 'Termas Kawaguchi', 'Onsen da Montanha', 'Sentō Sakura-yu']);
  B.item('onsen-sign', 0, 0, bz + z1 + 0.12, 0, { name: 'Noren do onsen', params: { text: 'ゆ', color: feudal ? '#1d3557' : '#7a1f24' } });
  // pátio dos banhos ao ar livre (rotenburo) atrás do prédio, cercado de bambu e dividido em masculino/feminino
  const yz1 = bz + z0 - 0.4, yz0 = yz1 - bySize(o, [9, 10.5, 12]), yw = W + 3;
  B.prop('floor', 0, 0.01, (yz0 + yz1) / 2, 0, { name: 'Pátio de pedra', collider: 'none', surface: 'stone', params: { w: yw, d: r3(yz1 - yz0), thickness: 0.05, material: 'stone' } });
  const fence = (ax, az, bx, bz2) => { const l = Math.hypot(bx - ax, bz2 - az); B.item('bamboo-fence', (ax + bx) / 2, 0, (az + bz2) / 2, Math.atan2(-(bz2 - az), bx - ax), { name: 'Cerca de bambu', params: { l: r3(l), h: 2.1 } }); };
  fence(-yw / 2, yz0, yw / 2, yz0); fence(-yw / 2, yz0, -yw / 2, yz1); fence(yw / 2, yz0, yw / 2, yz1); fence(0, yz0, 0, yz1 - 1.2);
  const pools = [];
  for (const s of [-1, 1]) {
    const px = s * yw / 4, pz = (yz0 + yz1) / 2 - 0.4, pw = r3(Math.min(yw / 2 - 1.6, 5)), pd = r3(Math.min(yz1 - yz0 - 3, 4));
    const pool = B.item('onsen-pool', px, 0.02, pz, 0, { name: s < 0 ? 'Fonte termal (masculina)' : 'Fonte termal (feminina)', params: { w: pw, d: pd, variant: s < 0 ? 'milky' : 'emerald' } });
    pool.id ||= uid('e');
    pool.heat = { power: 14, radius: r3(Math.max(pw, pd) / 2 + 0.6), melt: 1.5 }; // água quente: fonte de calor do pacote O
    pools.push({ pool, px, pz, pw, pd });
    B.item('noren', s * 3.1, 0, bz + z0 - 0.08, Math.PI, { collider: 'none', name: s < 0 ? 'Noren 男湯' : 'Noren 女湯' });
    for (const [lx, lz] of [[px - s * (pw / 2 + 0.9), pz + pd / 2 + 0.6], [px + s * (pw / 2 + 0.5), pz - pd / 2 - 0.6]]) B.item('stone-lantern', lx, 0.02, lz, 0, {});
    B.item('volcanic-rock', px + s * (pw / 2 + 0.2), 0.02, pz - pd / 2 - 0.4, R.range(0, 6.28), { collider: 'none', params: { seed: R.int(1, 99), n: 6, r: 0.6 } }); // V8 (J-B): rochas vulcânicas facetadas (antes rock-cluster)
    B.item('bench-wood', px, 0.02, yz1 - 0.6, Math.PI, {});
    if (o.lights !== false) B.light(px - s * (pw / 2 + 0.9), 1.3, pz + pd / 2 + 0.6, { kelvin: 2000, intensity: 2.6, distance: 8, animation: 'flicker', animStrength: 0.25, name: 'Lanterna de pedra' });
  }
  // árvores (cerejeiras/bordos) fora da cerca e bambuzal
  const occ = new Occupancy();
  occ.add({ x0: -W / 2 - 1, x1: W / 2 + 1, z0: bz - D / 2 - 1, z1: bz + D / 2 + 1 }); occ.add({ x0: -yw / 2 - 1, x1: yw / 2 + 1, z0: yz0 - 1, z1: yz1 + 1 }); occ.add({ x0: -2, x1: 2, z0: bz + D / 2, z1: half });
  for (let k = 0, t = 0; k < bySize(o, [8, 12, 16]) && t < 300; t++) {
    const x = R.range(-half + 3, half - 3), z = R.range(-half + 3, half - 3), tree = R.chance(0.6);
    if (!occ.take(tree ? 'sakura' : 'bamboo', x, z, 0, tree ? 1.4 : 0.6)) continue;
    if (tree) { // V8 (J-B): árvore orgânica (o mesmo gerador da vila medieval), não mais a pack:sakura estática
      const sp = R.pick(['sakura', 'sakura', 'sakura', 'momiji', 'matsu']), jt = ONSEN_TREES[sp];
      B.prop('tree', x, 0, z, R.range(0, 6.28), { name: jt.name, collider: 'markers', surface: 'grass', params: { species: sp, season: jt.season, height: r3(R.range(jt.h[0], jt.h[1])), seed: R.int(1, 99999), wind: 0.6 } });
    } else B.item('bamboo-grove', x, 0, z, R.range(0, 6.28), { name: 'Bambuzal', collider: 'none', params: { w: 2.4, d: 2.4, h: r3(R.range(5.4, 7)), seed: R.int(1, 99) } }); // V8 (J-B): bambuzal que balança
    k++;
  }
  // banhistas relaxando (NPCs sentados na água)
  if (o.npcs !== false) {
    let made = 0;
    for (const { pool, px, pz } of pools) {
      const seats = seatsOf(pool);
      const n = Math.min(seats.length, R.int(1, 3));
      for (let k = 0; k < n; k++) {
        const sl = (k * 3) % seats.length, s = seats[sl];
        const [X, Z] = B.P(px + s.seat[0], pz + s.seat[1]);
        const [OX, OZ] = B.P(px + s.out[0], pz + s.out[1]);
        B.push(createEntity('token', {
          name: `Banhista ${R.pick(['Takeshi', 'Mei', 'Haruki', 'Aoi', 'Sora', 'Ren', 'Yuki'])}`, position: [r3(X), 0.02, r3(Z)], facing: r3(Math.atan2(pz - s.seat[1] - pz, px - s.seat[0] - px)),
          disposition: 'neutral', level: 0, npc: { role: 'bather', seed: Math.floor(R.next() * 1e9), era: feudal ? 'feudal' : null }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' },
          pose: 'sit', expression: 'serene', furniture: { id: pool.id, slot: sl, mode: 'sit', h: SEAT_H, recline: 0.18, stand: [r3(OX), 0.02, r3(OZ)] },
        }));
        made++;
      }
    }
  }
  B.note(0, half - 3, { name: 'Entrada', title: name, text: 'Vapor subindo das pedras, cheiro de enxofre e o barulho da água quente. Clique na fonte → "♨️ Entrar na fonte termal".', icon: '♨️', hidden: false });
  return {
    entities: B.ents,
    scene: {
      name,
      environment: { sky: true, skyPreset: 'afternoon', timeOfDay: 18.2, ambient: 0.9, fog: { enabled: true, color: '#d9cfc4', density: 0.012, height: 3, falloff: 0.4, noise: 0.5 } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.5, layers: [{ type: 'leaves', intensity: 0.25 }] },
      background: { color: '#4a6b34' }, grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 5, minZ: -half - 5, size: size + 10 },
    },
  };
}

registerEstablishment({ id: 'icecream', label: 'Sorveteria', icon: '🍦', desc: 'Balcão refrigerado com cubas de sabores, coberturas, casquinhas, mesinhas — loja de rua ou de shopping', fn: genShopKind('icecream'), modernOnly: true, layouts: SHOP_LAYOUTS });
registerEstablishment({ id: 'cafe', label: 'Cafeteria', icon: '☕', desc: 'Máquina de espresso, moedor, vitrine de doces, cardápio, mesinhas e sofá — loja de rua ou de shopping', fn: genShopKind('cafe'), modernOnly: true, layouts: SHOP_LAYOUTS });
registerEstablishment({ id: 'nightclub', label: 'Boate', icon: '🪩', desc: 'Pista de LED, DJ, moving heads, lasers, estrobo, globo, bar, área VIP, seguranças e gente dançando', fn: genClub, modernOnly: true, layouts: [['modern', 'Moderna'], ['cyber', 'Cyberpunk']] });
registerEstablishment({ id: 'onsen', label: 'Fonte termal (onsen)', icon: '♨️', desc: 'Casa de banho japonesa: recepção, vestiários, fontes de água quente ao ar livre com pedras, vapor e cerca de bambu', fn: genOnsen, cat: 'tema', modernOnly: true, noTool: true, layouts: [['feudal', 'Japão feudal'], ['modern', 'Japão moderno']] });

export { genOnsen, genClub, buildShopfront, ROOM_TYPES, circlePts, snapTo, PRODUCT_LIST };
// V7 (W1d): auxiliares usados pelos tipos de comida novos (places/foodTypes.js)
export { counterAt, npc, bistroTables, seatDiners, warm, fwd, side, NAMES };
