// V6 (item 25) — Japão feudal no padrão da vila da V5: vila inteira com estrada principal e transversal, santuário com
// caminho de torii e lanternas de pedra, pagode, jardim zen, casas machiya com famílias sentadas no tatame em volta da
// mesa baixa, casa de chá (chaya) com fregueses, ryokan (pousada), ferreiro de katanas, loja de saquê, dojo com mestre e
// alunos, feira com barracas, lago de carpas com ponte arqueada e pescador, onsen (média/grande), arrozais alagados
// com lavradores e espantalho, bambuzais, cerejeiras e pinheiros, carroças e aldeões conversando pelas estradas.
// Dados puros (sem THREE), determinístico pela semente; NPCs pelo Folk da cidade (nomes japoneses, época 'feudal').
import {
  registerMapType, registerRoomType, makeRng, r3, clamp, snapTo, bySize, terrainEntity, Builder, buildFromPlan, distToPoly, circlePts,
  overlap, itemBox, offsetEntities, vehicleEntity, PACK_FOOTPRINTS as PACK,
} from '../engine/generators.js';
import { Folk, cityTree as tree, cityItem as item, cityLight as light, fenceLine } from './city.js';
import { jpHouse, themeNpc as npc, shopItem as it, wallMany, warmLight } from './themes.js';
import { generateEstablishment, fuseDecorSets } from './establishments.js';
import { createEntity } from '../shared/entities.js';
import { randomRecipe, applyOutfit, normalize } from '../characters/catalog.js';
import { uid } from '../core/util.js';
import { stallParamsAt } from '../places/stallGoods.js'; // V7 (W2c, 16): feirinhas japonesas (yatai)

export const FEUDAL_NAMES = {
  m: ['Hanzo', 'Musashi', 'Kojiro', 'Nobu', 'Kenshin', 'Saburo', 'Jubei', 'Gonbei', 'Heihachi', 'Kambei', 'Tadashi', 'Yoshio', 'Genji', 'Takezo', 'Ichiro', 'Jiro'],
  f: ['Oyuki', 'Ochiyo', 'Okiku', 'Otsuru', 'Hanako', 'Kiku', 'Tomoe', 'Sayo', 'Shizuka', 'Chiyo', 'Fumiko', 'Masako', 'Oharu', 'Natsu', 'Ume', 'Kaede'],
  sur: ['Tanaka', 'Yamada', 'Sato', 'Kobayashi', 'Ito', 'Watanabe', 'Nakamura', 'Kato', 'Mori', 'Ishikawa', 'Hayashi', 'Ono'],
  kids: ['Taro', 'Hana', 'Kenta', 'Momo', 'Shota', 'Yuki', 'Sora', 'Kiku'],
};

// V8 (V2, A3a): árvores do Japão feudal pelo MESMO gerador orgânico das demais (engine/nature.js: tronco retorcido com casca em relevo,
// copa em lobos assimétricos, vento, estação, fogo), só com outra espécie/paleta: sakura (rosa em camadas, florada), momiji (bordo
// vermelho/laranja de outono), matsu/niwaki (pinheiro japonês: tronco torto, copa em plataformas), ginkgo (dourado) e sugi (cedro alto).
// Antes: bolinhas rosas, esferas achatadas e cones empilhados (pack:sakura/momiji/niwaki/ginkgo/sugi/matsu).
const JP_TREE = {
  sakura: { species: 'sakura', season: 'spring', h: [4.4, 6.6], name: 'Cerejeira (sakura)' },
  momiji: { species: 'momiji', season: 'autumn', h: [4.2, 6], name: 'Bordo (momiji)' },
  matsu: { species: 'matsu', h: [5, 7], name: 'Pinheiro japonês (matsu)' },
  niwaki: { species: 'matsu', h: [3.2, 4.6], name: 'Pinheiro podado (niwaki)' },
  ginkgo: { species: 'birch', life: 'green', leafColor: '#e9b92a', h: [6, 8.5], name: 'Ginkgo' },
  sugi: { species: 'pine', leafColor: '#2f5a36', h: [9, 13], name: 'Cedro japonês (sugi)' },
};
function jpTree(ents, R, x, z, id) {
  const d = JP_TREE[id];
  ents.push(createEntity('prop', {
    name: d.name, primitive: 'tree',
    params: { species: d.species, season: d.season || 'summer', ...(d.life ? { life: d.life } : {}), ...(d.leafColor ? { leafColor: d.leafColor } : {}), height: r3(R.range(d.h[0], d.h[1])), seed: R.int(1, 99999), wind: 0.6 },
    position: [r3(x), 0, r3(z)], rotation: [0, r3(R.range(0, 6.28)), 0], collider: 'markers', surface: 'grass', noCompanions: true,
  }));
}

// ------------------------------------------------------------------ cômodos
registerRoomType('chaya', {
  label: 'Casa de chá (chaya)', hub: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
    const { F, R } = ctx;
    const i = F.inner;
    const shop = { kind: 'restaurant', name: 'Casa de chá', style: 'medieval', items: [it('cha', 'Chá verde (sencha)', '🍵', 2, 'Bebidas', { spawn: 'food-tea' }), it('matcha', 'Matcha batido', '🍵', 4, 'Bebidas', { spawn: 'food-tea' }), it('dango', 'Dango no espeto', '🍡', 2, 'Doces'), it('mochi', 'Mochi', '🍘', 2, 'Doces'), it('sake', 'Saquê quente', '🍶', 5, 'Bebidas', { spawn: 'food-wine' })] };
    const c = F.place('bar-counter', (i.x0 + i.x1) / 2, i.z0 + 1.3, 0, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Balcão da casa de chá' });
    if (c) { F.reserve({ x0: c.x - 1.3, x1: c.x + 1.3, z0: i.z0, z1: i.z0 + 0.9 }); npc(ctx, c.x, i.z0 + 0.5, 0, 'Okami ' + R.pick(['Oharu', 'Ochiyo', 'Kiku', 'Sayo']), 'vendor', shop, 'feudal'); }
    const zc = (i.z0 + i.z1) / 2 + 0.8;
    const n = clamp(Math.floor((i.x1 - i.x0) / 2.6), 1, 3);
    for (let k = 0; k < n; k++) { const x = i.x0 + (k + 0.5) * (i.x1 - i.x0) / n; F.tableSet('low-table', 'floor-cushion', 4, { x, z: zc, rot90: false }, { tableTop: 0.37, food: R.chance(0.7) ? ['food-tea'] : [], seatParams: { color: R.pick(['#7a1f24', '#2f5d8c', '#3a5a40']) } }); }
    wallMany(F, R.shuffle(['byobu', 'andon', 'bonsai', 'komodaru']), 3);
  }, lights: ctx => warmLight(ctx, 1, { name: 'Andon', y: 1.6, intensity: 2.4 }),
});
registerRoomType('ryokan-lobby', {
  label: 'Recepção do ryokan', hub: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
    const { F, R } = ctx;
    const i = F.inner;
    const shop = { kind: 'general', name: 'Ryokan', style: 'medieval', items: [it('quarto', 'Quarto com futon (1 noite)', '🛏️', 8, 'Hospedagem'), it('banho', 'Banho quente', '♨️', 2, 'Hospedagem'), it('kaiseki', 'Refeição kaiseki', '🍱', 6, 'Comida', { spawn: 'food-stew' }), it('sake', 'Saquê', '🍶', 4, 'Bebidas', { spawn: 'food-wine' })] };
    const c = F.place('bar-counter', i.x1 - 1.8, i.z0 + 1.3, 0, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Balcão da pousada' });
    if (c) { F.reserve({ x0: c.x - 1.3, x1: c.x + 1.3, z0: i.z0, z1: i.z0 + 0.9 }); npc(ctx, c.x, i.z0 + 0.5, 0, 'Dono da pousada ' + R.pick(['Gonbei', 'Saburo', 'Tadashi']), 'innkeeper', shop, 'feudal'); }
    wallMany(F, R.shuffle(['byobu', 'andon', 'bonsai', 'tansu', 'bench-wood']), 4);
  }, lights: ctx => warmLight(ctx, 1, { name: 'Andon', y: 1.6, intensity: 2.4 }),
});
registerRoomType('jp-forge', {
  label: 'Forja do ferreiro (kajiya)', hub: true, floor: { modern: 'concrete', medieval: 'stone' }, furnish(ctx) {
    const { F, R, B, room, L } = ctx;
    const shop = { kind: 'weapons', name: 'Forja de katanas', style: 'medieval', items: [it('katana', 'Katana', '⚔️', 300, 'Armas'), it('waki', 'Wakizashi', '🗡️', 150, 'Armas'), it('tanto', 'Tantō', '🔪', 60, 'Armas'), it('yari', 'Yari (lança)', '🔱', 80, 'Armas'), it('afiar', 'Afiar lâmina', '✨', 5, 'Serviços')] };
    const a = F.centerItem('anvil', { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Bigorna do ferreiro' });
    const br = F.wallItem('brazier');
    if (br) { br.ents.push(B.emitter(br.x, room.y + 0.9, br.z, { effect: 'fire', size: [0.5, 0.6, 0.5], intensity: 0.5, level: L, name: 'Forja' })); }
    if (a) npc(ctx, a.x + 0.9, a.z + 0.2, -Math.PI / 2, 'Ferreiro ' + R.pick(['Masamune', 'Muramasa', 'Kunimitsu', 'Sadamune']), 'smith', shop, 'feudal');
    wallMany(F, ['katana-rack', 'katana-rack', 'weapon-rack', 'barrel-wine', 'crate-wood'], 4);
  }, lights: ctx => warmLight(ctx, 1, { name: 'Brasa da forja', color: '#ff7a2a', intensity: 3, y: 1.2 }),
});
registerRoomType('sakaya', {
  label: 'Loja de saquê (sakaya)', hub: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
    const { F, R } = ctx;
    const i = F.inner;
    const shop = { kind: 'general', name: 'Loja de saquê', style: 'medieval', items: [it('sake', 'Saquê (garrafa)', '🍶', 6, 'Bebidas', { spawn: 'food-wine' }), it('amazake', 'Amazake', '🥛', 2, 'Bebidas'), it('shochu', 'Shōchū', '🍶', 8, 'Bebidas', { spawn: 'food-wine' }), it('miso', 'Missô (pote)', '🫙', 3, 'Comida')] };
    const c = F.place('bar-counter', (i.x0 + i.x1) / 2, i.z0 + 1.3, 0, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Balcão do sakaya' });
    if (c) { F.reserve({ x0: c.x - 1.3, x1: c.x + 1.3, z0: i.z0, z1: i.z0 + 0.9 }); npc(ctx, c.x, i.z0 + 0.5, 0, 'Sakaya ' + R.pick(['Ichiro', 'Genji', 'Ume']), 'vendor', shop, 'feudal'); }
    wallMany(F, ['komodaru', 'komodaru', 'komodaru', 'barrel-wine', 'barrel-wine'], 5);
  }, lights: ctx => warmLight(ctx, 1, { name: 'Lamparina', y: 2.0 }),
});

/** Construção japonesa de 1 andar: cômodo da frente (largura toda) + cômodos dos fundos. */
function jpShop(o, { origin, rotation, seed, W, D, front, back, prefix, door }) {
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, zb = z0 + Math.min(4, D * 0.42);
  const rooms = [{ x0, x1, z0: zb, z1, type: front }];
  back.forEach((t, k) => rooms.push({ x0: r3(x0 + (k * W) / back.length), x1: k === back.length - 1 ? x1 : r3(x0 + ((k + 1) * W) / back.length), z0, z1: zb, type: t }));
  return buildFromPlan({ style: 'medieval', material: 'plaster', seed, origin, rotation, furnish: o.furnish !== false, roof: 'hip', theme: 'feudal', doorType: 'shoji', power: false },
    { W, D, prefix, floors: [{ rooms }], entrance: { x: W / 2, width: 1.6, doorType: 'sliding', name: door }, innerDoorType: 'fusuma', window: { width: 1.2, height: 1.0, sill: 0.9, spacing: 4.5 } });
}

// ------------------------------------------------------------------ roupas por papel (poucas receitas compartilhadas)
const _rec = new Map();
const tokSize = r => { const H = r3(r.body.height * 1.25); return [r3(H * 0.72), H]; };
function roleLook(role, fem, k) {
  const key = `${role}|${fem ? 'f' : 'm'}|${k % 3}`;
  if (_rec.has(key)) return _rec.get(key);
  let r = randomRecipe(7000 + key.length * 131 + (k % 3) * 977 + (fem ? 13 : 0) + role.charCodeAt(0) * 11, { era: 'feudal', base: fem ? 'fem' : 'masc' });
  if (role === 'farmer') { r = applyOutfit(r, { clothes: { top: { id: 'kosode', color: ['#6b5a3a', '#4a5a6a', '#7a6a4a'][k % 3] }, outer: { id: 'none' }, armor: { id: 'none' }, shoulders: { id: 'none' }, bottom: { id: 'tattsuke', color: '#3a3328' }, shoes: { id: 'waraji', color: '#f1efe9' } }, acc: { hat: { id: 'straw', color: '#d9b878' }, mask: { id: 'none' }, back: { id: 'none' } } }); r.weapons = []; }
  else if (role === 'monk') { r = applyOutfit(r, 'monge', { extras: true }); r.hair = { ...r.hair, style: 'bald', facial: 'none' }; r.weapons = []; }
  else if (role === 'miko') { r = applyOutfit(r, { clothes: { top: { id: 'kosode_silk', color: '#f4f1ea' }, outer: { id: 'none' }, armor: { id: 'none' }, shoulders: { id: 'none' }, bottom: { id: 'hakama', color: '#b3121b' }, shoes: { id: 'waraji', color: '#f1efe9' } }, acc: { hat: { id: 'none' }, mask: { id: 'none' }, back: { id: 'none' } } }); r.hair = { ...r.hair, style: 'long', color: '#0f0c0b' }; r.weapons = []; }
  // V7 (V2): vendedor de chaya é gueixa (mulher) ou comerciante de kosode e haori (homem); pedinte e fiel de yukata
  else if (role === 'vendor' && fem) r = applyOutfit(r, 'gueixa', { extras: true });
  else if (role === 'vendor') r = applyOutfit(r, { clothes: { top: { id: 'kosode', color: ['#8e1d22', '#2d5f8e', '#5a4a3a'][k % 3] }, outer: { id: 'haori', color: '#1f2c4a', color2: '#f1efe9' }, armor: { id: 'none' }, shoulders: { id: 'none' }, bottom: { id: 'hakama', color: '#3a3d44' }, shoes: { id: 'geta', color: '#8e1d22' } } });
  else if (role === 'faithful') r = applyOutfit(r, 'yukata_verao', { extras: true });
  else if (role === 'samurai') { r = applyOutfit(r, k % 2 ? 'ronin' : 'samurai_armadura', { extras: true }); r.weapons = [{ type: 'katana', mount: 'hip', color: '#c9ced6' }]; }
  r = normalize({ ...JSON.parse(JSON.stringify(r)), name: '' });
  _rec.set(key, r);
  return r;
}
/** NPC já vestido para o papel (lavrador, monge, miko, samurai). */
function dressed(role, fem, k) { const r = roleLook(role, fem, k); return { media: { type: 'doll', recipe: r }, size: tokSize(r), collider: { radius: 0.25, height: +r.body.height.toFixed(2) } }; }

// ------------------------------------------------------------------ utilidades
/** Cômodos da construção no mundo: { type, L, y, x0..z1 } */
function roomsOf(res, baseY = 0) {
  if (!res?.rooms || !res.builder) return [];
  return res.rooms.map(r => { const a = res.builder.P(r.x0, r.z0), b = res.builder.P(r.x1, r.z1); return { type: r.type, L: r.L || 0, y: baseY + 0.02, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) }; });
}
const inRect = (p, r, m = 0) => p[0] > r.x0 - m && p[0] < r.x1 + m && p[2] > r.z0 - m && p[2] < r.z1 + m;
/** Senta no chão (sentado de pernas cruzadas) virado para (tx, tz). */
function sitFloor(F, x, y, z, tx, tz, o = {}) {
  const t = F.add(x, y, z, { ...o, facing: Math.atan2(tz - z, tx - x) });
  if (t) t.pose = 'sit_floor';
  return t;
}
/** Gente nas almofadas de uma mesa baixa do cômodo; devolve os sentados. */
function seatAtLowTables(F, ents, gid, room, n, mk) {
  const tables = ents.filter(e => e.groupId === gid && e.primitive === 'pack:low-table' && inRect(e.position, room, -0.1));
  const out = [];
  for (const tb of tables) {
    const cush = ents.filter(e => e.groupId === gid && e.primitive === 'pack:floor-cushion' && Math.hypot(e.position[0] - tb.position[0], e.position[2] - tb.position[2]) < 1.4);
    const at = [];
    for (const c of F.R.shuffle(cush)) {
      if (out.length >= n || F.full) break;
      const t = sitFloor(F, c.position[0], room.y, c.position[2], tb.position[0], tb.position[2], { level: room.L, groupId: gid, ...mk(out.length) });
      if (t) { out.push(t); at.push(t); }
    }
    if (at.length >= 2) F.talk(at, 'pleasant');
    if (out.length >= n) break;
  }
  return out;
}

/** Ponto livre no cômodo (longe dos móveis com colisão e de outros tokens), ou null. */
function freeSpot(R, room, list) {
  const boxes = [];
  for (const e of list) {
    if (!e.position || (e.level ?? 0) !== room.L) continue;
    if (e.kind === 'token') { boxes.push({ x0: e.position[0] - 0.45, x1: e.position[0] + 0.45, z0: e.position[2] - 0.45, z1: e.position[2] + 0.45 }); continue; }
    const key = String(e.primitive || '').replace(/^pack:/, '');
    if (e.kind === 'prop' && PACK[key] && !/tatami|rug/.test(key)) boxes.push(itemBox(key, e.position[0], e.position[2], e.rotation?.[1] || 0, 0.25));
  }
  for (let k = 0; k < 30; k++) {
    const x = R.range(room.x0 + 0.6, room.x1 - 0.6), z = R.range(room.z0 + 0.6, room.z1 - 0.6);
    if (!boxes.some(q => overlap({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 }, q))) return [x, z];
  }
  return null;
}

// ------------------------------------------------------------------ VILA FEUDAL
function genFeudalV6(o, R) {
  const si = { small: 0, medium: 1, large: 2 }[o.size] ?? 1;
  const size = bySize(o, [88, 112, 140]), half = size / 2;
  const ops = [{ op: 'fill', layer: 'grass' }];
  const ents = [terrainEntity(size + 16, ops, { density: 5, height: 0.32 })];
  const B = new Builder({ groupId: null, theme: 'feudal' });
  B.ents = ents;
  const F = new Folk({ ...o, theme: 'feudal', names: FEUDAL_NAMES, maxNpcs: o.maxNpcs ?? [45, 90, 150][si] }, R, ents);
  const used = []; // caixas ocupadas (construções, áreas especiais)
  const free = b => !used.some(u => overlap(b, u));
  const take = b => { if (!free(b)) return false; used.push(b); return true; };
  // ---- estradas
  const wig = (pts, a = 1.6) => pts.map(([x, z], k) => (k === 0 || k === pts.length - 1 ? [r3(x), r3(z)] : [r3(x + R.range(-a, a)), r3(z + R.range(-a, a))]));
  const line = (a, b, n = 8) => Array.from({ length: n + 1 }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  const shrineZ = -half + 12;
  const main = wig(line([0, shrineZ + 5], [0, half - 3], 9), 1.2);
  const crossZ = r3(-half * 0.05);
  const cross = wig(line([-half + 4, crossZ], [half - 4, crossZ], 10), 1.4);
  const roads = [main, cross];
  if (si >= 1) roads.push(wig(line([-half * 0.75, half * 0.45], [half * 0.75, half * 0.45], 8), 1.6));
  if (si >= 2) roads.push(wig(line([-half * 0.6, -half * 0.45], [-half * 0.6, half * 0.42], 8), 1.4), wig(line([half * 0.6, -half * 0.45], [half * 0.6, half * 0.42], 8), 1.4));
  for (const rd of roads) ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: rd, radius: 1.9, strength: 1 });
  const roadDist = (x, z) => Math.min(...roads.map(rd => distToPoly(x, z, rd)));
  /** A caixa encosta numa estrada? (amostra cantos, meios e centro) */
  const onRoad = (b, m) => { for (const x of [b.x0, (b.x0 + b.x1) / 2, b.x1]) for (const z of [b.z0, (b.z0 + b.z1) / 2, b.z1]) if (roadDist(x, z) < m) return true; return false; };
  /**
   * V7 (V2): acha um lugar livre para um objeto grande varrendo a vila em grade (2 m) — o sorteio às cegas (120
   * tentativas) não achava lugar com a vila cheia (castelo, colinas e acampamentos nunca saíam). `boxOf(x, z)` dá a
   * caixa ocupada; `pref` = faixa de distância do centro (fração de half). Devolve { x, z, b } ou null.
   */
  const pickSpot = (boxOf, minRoad, pref, m = 6) => {
    const list = [];
    for (let x = -half + m; x <= half - m; x += 2) for (let z = -half + m; z <= half - m; z += 2) {
      const d = Math.hypot(x, z) / half;
      if (d < pref[0] || d > pref[1] || roadDist(x, z) < minRoad) continue;
      if (free(boxOf(x, z))) list.push([x, z]);
    }
    for (let i = 0; i < 8 && list.length; i++) {
      const [x0, z0] = R.pick(list);
      const x = x0 + R.range(-0.9, 0.9), z = z0 + R.range(-0.9, 0.9), b = boxOf(x, z);
      if (free(b) && roadDist(x, z) >= minRoad) { used.push(b); return { x, z, b }; }
    }
    return null;
  };
  // V7 (V2): o castelo e a escadaria de torii vêm ANTES das casas e dos campos (a vila cheia não tem área livre)
  // V7 (fechamento, V2): castelo no topo de um morro, com fosso de água em anel, nas beiras da vila ("ao fundo")
  {
    const CR = 12.4; // raio de fora do fosso (morro 10,2 + fosso 2)
    const sp = pickSpot((x, z) => ({ x0: x - CR, x1: x + CR, z0: z - CR, z1: z + CR }), 9, [0.6, 1.15], 8);
    if (sp) {
      const { x, z } = sp, rot = R.range(0, 6.28), c = 11.4;
      item(ents, 'castle-jp', x, 0, z, rot, { collider: 'none', params: { w: 10 } });
      // fosso: quatro faixas de água (y 0,05, como o lago de carpas) e o gramado cortado por baixo delas
      const moat = [[x, z - c, 25, 2, [[x - 12.5, z - c], [x + 12.5, z - c]]], [x, z + c, 25, 2, [[x - 12.5, z + c], [x + 12.5, z + c]]],
        [x - c, z, 2, 22.8, [[x - c, z - 11.4], [x - c, z + 11.4]]], [x + c, z, 2, 22.8, [[x + c, z - 11.4], [x + c, z + 11.4]]]];
      for (const [mx, mz, sx, sz, pts] of moat) {
        ents.push(createEntity('water', { name: 'Fosso do castelo', position: [r3(mx), 0.05, r3(mz)], size: [sx, sz], shallowColor: '#3f8f7a', deepColor: '#0d2f2a', waveHeight: 0.02, waveSpeed: 0.35 }));
        ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: pts, radius: 1.3, strength: 1 });
      }
    }
  }

  // V7 (bloco 2): escadaria de torii subindo um morro
  {
    const sp = pickSpot((x, z) => ({ x0: x - 4, x1: x + 4, z0: z - 9, z1: z + 2 }), 6, [0.2, 0.9]);
    if (sp) item(ents, 'torii-stair', sp.x, 0, sp.z, 0, { collider: 'none', params: { n: 4 } });
  }
  // V7 (V3, bloco 1): santuário de beira de estrada (torii pequeno, lanterna de pedra e arbusto) junto de uma estrada
  {
    const sp = pickSpot((x, z) => ({ x0: x - 2.2, x1: x + 2.2, z0: z - 2.2, z1: z + 2.2 }), 4, [0.4, 0.95], 4);
    if (sp) {
      item(ents, 'torii', sp.x, 0, sp.z, R.range(0, 6.28), { collider: 'none', params: { w: 2.4, h: 2.6 } });
      item(ents, 'stone-lantern', sp.x + 1.1, 0, sp.z + 1.1, 0, {});
      item(ents, 'bush', sp.x - 1.1, 0, sp.z + 1.0, 0, {});
    }
  }
  // V7 (V3, bloco 1): cemitério na encosta de trás da vila: fileiras de lápides e duas lanternas de pedra
  {
    const CW = 9, CD = 7;
    const sp = pickSpot((x, z) => ({ x0: x - CW / 2 - 1, x1: x + CW / 2 + 1, z0: z - CD / 2 - 1, z1: z + CD / 2 + 1 }), 6, [0.7, 1.05], 8);
    if (sp) {
      const { x, z } = sp;
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const id = R.pick(['tombstone', 'tombstone', 'tombstone-cross', 'cross-wood']);
        item(ents, id, x - CW / 2 + 1.2 + i * 2.2, 0.006, z - CD / 2 + 1.2 + j * 2.2, Math.PI + R.range(-0.15, 0.15), {});
      }
      for (const s of [-1, 1]) item(ents, 'stone-lantern', x + s * (CW / 2 + 0.6), 0, z - CD / 2 - 0.6, 0, {});
      // V7 (V4): cerca baixa em volta do cemitério (a entrada fica do lado da vila, sem cerca)
      const fx0 = x - CW / 2 - 1, fx1 = x + CW / 2 + 1, fz0 = z - CD / 2 - 1, fz1 = z + CD / 2 + 1;
      fenceLine(ents, fx0, fz0, fx1, fz0, 'wood', 1.0);
      fenceLine(ents, fx1, fz0, fx1, fz1, 'wood', 1.0);
      fenceLine(ents, fx0, fz1, fx1, fz1, 'wood', 1.0, (px) => Math.abs(px - x) < 1.4); // portão de 2,8 m, pela trilha
      fenceLine(ents, fx0, fz0, fx0, fz1, 'wood', 1.0);
      // trilha de terra da porta do cemitério até o ponto da estrada mais próximo (V4)
      let near = null, nd = 1e9;
      for (const rd of roads) for (const q of rd) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < nd) { nd = d; near = q; } }
      if (near && nd > 4) ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(x), r3(z + CD / 2 + 1)], [r3(near[0]), r3(near[1])]], radius: 0.9, strength: 0.7 });
    }
  }
  // acampamentos de bandidos (2) nas beiras e no meio da vila, fora das estradas e construções
  for (let k = 0; k < 2; k++) {
    const sp = pickSpot((x, z) => ({ x0: x - 3, x1: x + 3, z0: z - 3, z1: z + 3 }), 6, [0.3, 0.9]);
    if (sp) item(ents, 'bandit-camp', sp.x, 0, sp.z, R.range(0, 6.28), { collider: 'none', params: { seed: R.int(1, 99) } });
  }
  // V7 (V2): colinas de fundo e campos de flores ANTES das casas (com a vila cheia não sobra área)
  // V7 (V2): colinas de fundo (antes dos campos, que ocupam a faixa)
  for (let k = 0; k < 2; k++) {
    const rr = R.range(6, 9);
    const sp = pickSpot((x, z) => ({ x0: x - rr, x1: x + rr, z0: z - rr, z1: z + rr }), rr + 1, [0.8, 1.15], rr + 2);
    if (sp) item(ents, 'hill-jp', sp.x, 0, sp.z, 0, { collider: 'none', params: { r: rr, h: R.range(3, 6), seed: R.int(1, 99) } });
  }
  // V7 (item 19): campos de flores japonesas em clareiras (fora de estradas, construções e do lago)
  const nFields = Math.max(4, Math.round(size * size / 1200)); // V7 (V2): menos campos (a vila precisa do espaço para as casas)
  for (let k = 0, t = 0; k < nFields && t < 400; t++) {
    const x = R.range(-half + 8, half - 8), z = R.range(-half + 8, half - 8), rr = R.range(4, 7.5);
    if (roadDist(x, z) < rr + 2) continue;
    const box = { x0: x - rr - 1, x1: x + rr + 1, z0: z - rr - 1, z1: z + rr + 1 };
    if (!free(box)) continue;
    used.push(box);
    item(ents, 'flower-field', x, 0, z, R.range(0, 6.28), { collider: 'none', params: { seed: R.int(1, 99), r: rr } });
    k++;
  }
  // V8 (B2, item 1): cobertura de solo com clareiras de flores (higanbana, cosmos, nanohana, lavanda). Stream próprio
  // (RF), para não mudar o sorteio de R; o terreno desenha (engine/terrain.js). Não ocupa `used` nem cria entidades.
  {
    const RF = makeRng(`${o.seed}-flores`);
    const PATCH_COLORS = [['#ff2a1a', '#ff4d1f'], ['#ff5fa2', '#ffffff', '#ff8fc0'], ['#ffe000', '#fff13a'], ['#8f5cff', '#b07bff']];
    const nPatch = Math.max(4, Math.round(size * size / 1500)), patches = [];
    for (let t = 0; patches.length < nPatch && t < 300; t++) {
      const x = RF.range(-half + 8, half - 8), z = RF.range(-half + 8, half - 8), rr = RF.range(3.5, 6);
      if (roadDist(x, z) < rr + 2) continue;
      if (!free({ x0: x - rr - 1, x1: x + rr + 1, z0: z - rr - 1, z1: z + rr + 1 })) continue;
      patches.push({ x: r3(x), z: r3(z), r: r3(rr), colors: PATCH_COLORS[patches.length % PATCH_COLORS.length] });
    }
    // queda perto da câmera (engine/mods nature.js): pétalas de sakura e folhas de momiji (vermelho) e ginkgo (amarelo)
    // W4 (Japão): a estação manda no que cai — primavera/verão (padrão: as cerejeiras estão em flor) só pétalas rosa e brancas;
    // folhas de momiji e ginkgo só no outono; no inverno nada cai (neve no clima).
    const PETALS = [{ k: 'petal', c: ['#f8c3d6', '#f4a6c2', '#ffd6e4'] }, { k: 'petal', c: ['#ffffff', '#fdeef4', '#fbd9e6'] }];
    const fall = o.winter ? null : { rate: 2, items: o.season === 'autumn' ? [...PETALS.slice(0, 1), { k: 'leaf', c: ['#c8432a', '#e0782c'] }, { k: 'leaf', c: ['#e8c23a', '#f2d45a'] }] : PETALS };
    ents[0].grass = { ...ents[0].grass, flowerPatches: patches, biome: 'japan', ...(fall ? { fall } : {}) }; // V8 (V1): bioma do anel de flora (susuki, higanbana, nanohana, íris, lótus)
  }
  // ---- santuário: honden, pagode, jardim zen, torii com lanternas, monge, miko e fiéis
  const shrine = jpHouse(o, { origin: [0, shrineZ], rotation: 0, seed: `${o.seed}-santuario`, W: 7.5, D: 6, kind: 'shrine' });
  ents.push(...shrine.entities); used.push({ x0: -6, x1: 6, z0: shrineZ - 5, z1: shrineZ + 4.5 });
  ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: circlePts(0, shrineZ + 1, 7, 14), radius: 3, strength: 1 });
  if (take({ x0: -13, x1: -8, z0: shrineZ - 4, z1: shrineZ + 2 })) item(ents, 'pagoda', -10.5, 0, shrineZ - 1, 0, {});
  if (take({ x0: 8, x1: 14.5, z0: shrineZ - 2.2, z1: shrineZ + 2.2 })) item(ents, 'zen-garden', 11.2, 0, shrineZ, 0, { params: { w: 6, d: 4 } });
  const nTorii = clamp(Math.floor((crossZ - 4 - (shrineZ + 6)) / 6), 1, 4);
  used.push({ x0: -4.2, x1: 4.2, z0: shrineZ + 4, z1: shrineZ + 9.5 + nTorii * 6 }); // caminho dos torii com as lanternas
  for (let k = 0; k < nTorii; k++) {
    const z = shrineZ + 7 + k * 6;
    item(ents, 'torii', 0, 0, z, 0, { collider: 'markers' });
    for (const s of [-1, 1]) { item(ents, 'stone-lantern', s * 3.2, 0, z + 2.4, 0, {}); if (k === 0 && o.lights !== false) light(ents, s * 3.2, 1.3, z + 2.4, { kelvin: 2000, intensity: 2.2, distance: 6, animation: 'flicker', animStrength: 0.3, name: 'Lanterna de pedra' }); }
  }
  const monk = F.add(2.2, 0, shrineZ + 4.2, { role: 'monk', name: 'Monge ' + R.pick(['Ikkyu', 'Takuan', 'Ryokan', 'Dogen']), show: true, facing: Math.PI / 2, extra: dressed('monk', false, 0) });
  const miko = F.add(-2.2, 0, shrineZ + 4.2, { role: 'miko', name: 'Miko ' + R.pick(['Kaede', 'Sayo', 'Kiku']), show: true, fem: true, base: 'fem', facing: Math.PI / 2, extra: dressed('miko', true, 0) });
  F.talk([monk, miko]);
  for (let k = 0; k < [1, 2, 3][si]; k++) { const t = F.add(R.range(-1.2, 1.2), 0, shrineZ + 5.6 + k * 0.6, { role: 'faithful', name: `${F.first(R.chance(0.5))} (rezando)`, facing: -Math.PI / 2 }); if (t) t.expression = 'serene'; }

  // ---- praça da feira no cruzamento: poço, barracas com feirantes e fregueses
  const px = 9, pz = crossZ + 9;
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: circlePts(px, pz, 4, 14), radius: 2.8, strength: 1 });
  used.push({ x0: px - 8.5, x1: px + 8.5, z0: pz - 7, z1: pz + 8.5 });
  item(ents, 'well', px, 0, pz, 0, { name: 'Poço' });
  if (o.lights !== false) for (const s of [-1, 1]) { item(ents, 'stone-lantern', px + s * 3.4, 0, pz - 3.4, 0, {}); light(ents, px + s * 3.4, 1.3, pz - 3.4, { kelvin: 2000, intensity: 2.4, distance: 7, animation: 'flicker', animStrength: 0.3, name: 'Lanterna da feira' }); }
  const GOODS = [['Arroz e grãos', '🍚'], ['Peixe fresco', '🐟'], ['Tofu e missô', '🍲'], ['Cerâmica', '🏺'], ['Tecidos de seda', '🧵'], ['Leques e sombrinhas', '🪭']];
  const nSt = [3, 4, 6][si];
  for (let k = 0; k < nSt; k++) {
    const a = k / nSt * Math.PI * 2 + 0.4, x = px + Math.cos(a) * 6.5, z = pz + Math.sin(a) * 6.5, rot = -a - Math.PI / 2;
    const g = GOODS[k % GOODS.length];
    const shop = { kind: 'general', name: `Barraca: ${g[0]}`, style: 'medieval', items: [it('g' + k, g[0], g[1], R.int(1, 12), 'Feira')] };
    const st = item(ents, 'market-stall', x, 0, z, rot, { name: `Barraca: ${g[0]}`, params: stallParamsAt(x, z, 'japanese', g[0]), extra: { interact: { type: 'shop', state: 'closed', shop } } });
    const fx = Math.sin(rot), fz = Math.cos(rot);
    const v = F.add(x - fx * 1.3, 0, z - fz * 1.3, { role: 'vendor', name: `${F.first(R.chance(0.5))} (feirante)`, show: true, facing: Math.atan2(fz, fx), extra: { shop: st.interact.shop } });
    const c = R.chance(0.75) ? F.add(x + fx * 1.4, 0, z + fz * 1.4, { role: 'customer', name: `${F.first(R.chance(0.5))} (freguês)` }) : null;
    if (v && c) F.talk([v, c]);
  }

  // ---- lago de carpas com ponte arqueada na estrada transversal (leste) e pescador
  const pond = [r3(half * 0.46), crossZ];
  ents.push(createEntity('water', { name: 'Lago de carpas', position: [pond[0], 0.05, pond[1]], size: [4.8, 9], shallowColor: '#3f8f7a', deepColor: '#0d2f2a', waveHeight: 0.02, waveSpeed: 0.35 }));
  used.push({ x0: pond[0] - 3.6, x1: pond[0] + 3.6, z0: pond[1] - 5, z1: pond[1] + 5 });
  ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: [[pond[0], pond[1] - 3], [pond[0], pond[1] + 3]], radius: 3, strength: 1 });
  item(ents, 'arched-bridge', pond[0], 0, pond[1], 0, { collider: 'markers', params: { l: 6.4 } });
  for (const dz of [-3.6, 3.8]) item(ents, 'stone-lantern', pond[0] - 3.6, 0, pond[1] + dz, 0, {});
  sitFloor(F, pond[0] + 2.9, 0, pond[1] + 3.4, pond[0], pond[1] + 3.4, { role: 'fisher', name: `${F.first(false)} (pescador)`, extra: dressed('farmer', false, 1) });
  // V7 (V3, bloco 1): margem do lago — barcos de pesca na água, moinho d'água ao lado (roda voltada para o lago),
  // varal de redes e gente em pé: pescador lançando a vara e lavadeira no tanque (atividades em characters/activityAnims.js)
  for (const [bx, bz, bc] of [[pond[0] - 0.7, pond[1] - 2.4, '#8a3a22'], [pond[0] + 0.9, pond[1] + 2.4, '#2e5d7a']]) {
    ents.push(createEntity('prop', { name: 'Barco de pesca', primitive: 'pack:fishing-boat', params: { c: bc }, position: [r3(bx), 0.05, r3(bz)], rotation: [0, r3(R.range(-0.15, 0.15)), 0], scale: [1, 1, 1], collider: 'none', noCompanions: true }));
  }
  // moinho: busca um lugar livre a 7-11 m do lago; a roda (eixo +X local) aponta para a água
  for (let t = 0, done = false; t < 80 && !done; t++) {
    const a = R.range(0, 6.28), rr = R.range(7, 11), mx = pond[0] + Math.cos(a) * rr, mz = pond[1] + Math.sin(a) * rr;
    const mb = { x0: mx - 3.4, x1: mx + 3.4, z0: mz - 2.6, z1: mz + 2.6 };
    if (Math.abs(mx) + 3.4 > half - 3 || Math.abs(mz) + 2.6 > half - 3) continue;
    if (!free(mb) || onRoad(mb, 2.2)) continue;
    used.push(mb);
    const th = Math.atan2(-(pond[1] - mz), pond[0] - mx);
    item(ents, 'watermill', mx, 0, mz, th, { collider: 'box' });
    // varal de redes a 4,2 m do moinho, na frente da casa (lado oposto à roda)
    const nx = mx + 4.2 * Math.sin(th), nz = mz + 4.2 * Math.cos(th);
    const nb = { x0: nx - 1.4, x1: nx + 1.4, z0: nz - 1.0, z1: nz + 1.0 };
    if (free(nb)) { used.push(nb); item(ents, 'fish-net', nx, 0, nz, th, {}); }
    done = true;
  }
  F.add(pond[0] - 3.4, 0, pond[1] - 1.2, { role: 'angler', name: `${F.first(false)} (pescador)`, facing: 0 });
  F.add(pond[0] - 1.5, 0, pond[1] + 5.4, { role: 'washer', name: `${F.first(true)} (lavadeira)`, facing: -Math.PI / 2 });

  // ---- construções ao longo das estradas
  const W8 = () => snapTo(R.range(7.5, 10.5)), D6 = () => snapTo(R.range(6, 7.5));
  const plan = [];
  plan.push({ kind: 'dojo', W: 12, D: 10.5 }, { kind: 'chaya', W: 10.5, D: 9 });
  if (si >= 1) plan.push({ kind: 'ryokan', W: 13.5, D: 10.5 }, { kind: 'forge', W: 9, D: 7.5 }, { kind: 'sakaya', W: 9, D: 7.5 });
  if (si >= 2) plan.push({ kind: 'chaya', W: 10.5, D: 9 }, { kind: 'forge', W: 9, D: 7.5 });
  for (let k = 0; k < [7, 11, 16][si]; k++) plan.push({ kind: 'house', W: W8(), D: D6() });
  const built = [];
  for (const b of plan) {
    let ok = null;
    for (let t = 0; t < 600 && !ok; t++) {
      const rd = R.pick(roads), u = R.range(0.05, 0.95);
      const idx = Math.min(rd.length - 2, Math.floor(u * (rd.length - 1)));
      const [ax, az] = rd[idx], [bx, bz] = rd[idx + 1], f = u * (rd.length - 1) - idx;
      const qx = ax + (bx - ax) * f, qz = az + (bz - az) * f;
      const horiz = Math.abs(bx - ax) > Math.abs(bz - az), sd = R.chance(0.5) ? 1 : -1;
      const off = 2.4 + b.D / 2 + 1.0;
      const cx = horiz ? qx : qx + sd * off, cz = horiz ? qz + sd * off : qz;
      const rot = horiz ? (sd > 0 ? 180 : 0) : (sd > 0 ? 270 : 90); // frente para a estrada
      const hw = (horiz ? b.W : b.D) / 2, hd = (horiz ? b.D : b.W) / 2;
      const box = { x0: cx - hw - 1.4, x1: cx + hw + 1.4, z0: cz - hd - 1.4, z1: cz + hd + 1.4 };
      if (Math.abs(cx) + hw > half - 3 || Math.abs(cz) + hd > half - 3) continue;
      if (!free(box) || onRoad({ x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd }, 2.6)) continue;
      used.push(box);
      ok = { cx: r3(cx), cz: r3(cz), rot, box };
    }
    if (!ok) continue;
    const seed = `${o.seed}-${b.kind}-${built.length}`;
    let res;
    if (b.kind === 'house') res = jpHouse(o, { origin: [ok.cx, ok.cz], rotation: ok.rot, seed, W: b.W, D: b.D });
    else if (b.kind === 'dojo') res = jpHouse(o, { origin: [ok.cx, ok.cz], rotation: ok.rot, seed, W: b.W, D: b.D, kind: 'dojo' });
    else if (b.kind === 'chaya') res = jpShop(o, { origin: [ok.cx, ok.cz], rotation: ok.rot, seed, W: b.W, D: b.D, front: 'chaya', back: ['jp-kitchen', 'jp-storage'], prefix: 'chaya-', door: 'Entrada da casa de chá' });
    else if (b.kind === 'ryokan') res = jpShop(o, { origin: [ok.cx, ok.cz], rotation: ok.rot, seed, W: b.W, D: b.D, front: 'ryokan-lobby', back: ['jp-bedroom', 'jp-bedroom', 'jp-bedroom'], prefix: 'ryokan-', door: 'Entrada do ryokan' });
    else if (b.kind === 'forge') res = jpShop(o, { origin: [ok.cx, ok.cz], rotation: ok.rot, seed, W: b.W, D: b.D, front: 'jp-forge', back: ['jp-storage'], prefix: 'forja-', door: 'Entrada da forja' });
    else res = jpShop(o, { origin: [ok.cx, ok.cz], rotation: ok.rot, seed, W: b.W, D: b.D, front: 'sakaya', back: ['jp-storage'], prefix: 'sakaya-', door: 'Entrada do sakaya' });
    ents.push(...res.entities);
    // fachada: lanterna chōchin / noren
    const th = ok.rot * Math.PI / 180, fdx = Math.sin(th), fdz = Math.cos(th);
    const fx = ok.cx + fdx * (b.D / 2 + 0.4), fz = ok.cz + fdz * (b.D / 2 + 0.4);
    const sign = { house: R.pick(['祭', '宿', '茶', '福']), chaya: '茶', ryokan: '宿', forge: '刀', sakaya: '酒', dojo: '武' }[b.kind];
    item(ents, 'chochin', fx + fdz * (b.W / 2 - 0.8), 0, fz - fdx * (b.W / 2 - 0.8), th, { params: { text: sign, y: 2.4 } });
    if (b.kind !== 'house' && b.kind !== 'dojo') item(ents, 'noren', ok.cx + fdx * (b.D / 2 + 0.06), 0, ok.cz + fdz * (b.D / 2 + 0.06), th, { collider: 'none', name: 'Noren' });
    built.push({ ...b, ...ok, res, th });
  }

  // ---- onsen (média e grande): o mesmo do mapa de onsen, sem o terreno
  if (si >= 1) {
    try {
      const os = generateEstablishment('onsen', { size: 'small', seed: `${o.seed}-onsen`, layout: 'feudal', furnish: o.furnish !== false, lights: o.lights !== false, npcs: o.npcs });
      const list = os.entities.filter(e => e.kind !== 'terrain' && !(e.kind === 'note' && e.name === 'Entrada') && !/sakura|bamboo/.test(e.primitive || ''));
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const e of list) for (const p of [e.position && [e.position[0], e.position[2]], e.a, e.b].filter(Boolean)) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      const w = x1 - x0 + 3, d = z1 - z0 + 3;
      for (let t = 0; t < 300; t++) {
        const cx = R.range(-half + w / 2 + 3, half - w / 2 - 3), cz = R.range(-half + d / 2 + 3, half - d / 2 - 3);
        const box = { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 };
        if (!free(box) || onRoad(box, 2.4)) continue;
        used.push(box);
        offsetEntities(list, cx - (x0 + x1) / 2, cz - (z0 + z1) / 2);
        for (const e of list) if (e.kind === 'token') F.n++;
        ents.push(...list);
        // caminho até a estrada mais próxima
        ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(cx), r3(box.z1)], [r3(cx), r3(box.z1 + 6)]], radius: 1.2, strength: 1 });
        break;
      }
    } catch (err) { console.warn('[japão feudal] onsen', err); }
  }

  // ---- arrozais (tanbo) com lavradores e espantalho
  const PW = 8, PD = 6;
  for (let g = 0, t = 0; g < [2, 3, 4][si] && t < 400; t++) {
    const nx = R.int(2, 3), nz = R.int(1, 2), w = nx * (PW + 1), d = nz * (PD + 1);
    const cx = R.range(-half + w / 2 + 2, half - w / 2 - 2), cz = R.range(-half * 0.2, half - d / 2 - 2);
    const box = { x0: cx - w / 2 - 1, x1: cx + w / 2 + 1, z0: cz - d / 2 - 1, z1: cz + d / 2 + 1 };
    if (!free(box) || onRoad(box, 2.4)) continue;
    used.push(box); g++;
    ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: [[r3(box.x0 + 1), r3(cz)], [r3(box.x1 - 1), r3(cz)]], radius: r3(d / 2 + 0.6), strength: 1 });
    ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(box.x0 + 1), r3(cz)], [r3(box.x1 - 1), r3(cz)]], radius: r3(d / 2 + 0.8), strength: 0.6 });
    const cells = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = cx - w / 2 + (i + 0.5) * (PW + 1), z = cz - d / 2 + (j + 0.5) * (PD + 1);
      item(ents, 'rice-paddy', x, 0.01, z, 0, { params: { w: PW, d: PD } });
      cells.push([x, z]);
    }
    if (R.chance(0.7)) item(ents, 'scarecrow', cells[0][0] + 2, 0.01, cells[0][1], R.range(0, 6.28), {});
    const farmers = [];
    for (const [x, z] of R.shuffle(cells).slice(0, R.int(1, 3))) { const t2 = F.add(x + R.range(-2.5, 2.5), 0.02, z + R.range(-1.8, 1.8), { role: 'farmer', name: `${F.first(R.chance(0.3))} (lavrador)`, extra: dressed('farmer', false, farmers.length) }); if (t2) farmers.push(t2); }
    if (farmers.length >= 2 && R.chance(0.5)) F.talk(farmers.slice(0, 2));
  }

  // ---- natureza: cerejeiras, bambuzais, pinheiros e arbustos fora das estradas e construções
  const nTrees = Math.round(size * size / 150);
  for (let k = 0, t = 0; k < nTrees && t < nTrees * 20; t++) {
    const x = R.range(-half + 2, half - 2), z = R.range(-half + 2, half - 2);
    if (roadDist(x, z) < 3.4) continue;
    // V7 (bloco 1): mais espécies japonesas (momiji, niwaki, touceira, ginkgo, sugi) além de sakura, bambu e pinheiro
    const r = R.next(), id = r < 0.26 ? 'sakura' : r < 0.36 ? 'momiji' : r < 0.44 ? 'niwaki' : r < 0.52 ? 'bamboo-clump' : r < 0.58 ? 'ginkgo' : r < 0.66 ? 'bamboo' : r < 0.8 ? 'sugi' : r < 0.9 ? 'matsu' : 'pine';
    const box = { x0: x - 1.3, x1: x + 1.3, z0: z - 1.3, z1: z + 1.3 };
    if (!free(box)) continue;
    used.push(box);
    if (id === 'pine') tree(ents, R, x, z, 'pine', o.season, { h: R.range(5, 9) });
    else if (JP_TREE[id]) jpTree(ents, R, x, z, id);
    else item(ents, id, x, 0, z, R.range(0, 6.28), { collider: 'none', params: { seed: R.int(1, 99) } });
    k++;
  }
  // V7 (bloco 1): pétalas caindo sobre a vila (emissor de partículas já existente, efeito 'petals')
  B.emitter(0, 3, 0, { effect: 'petals', size: [half * 1.1, 6, half * 1.1], intensity: 0.45, name: 'Pétalas de cerejeira' }); // W4 (Japão): B.emitter já empurra a entidade em B.ents (= ents); o ents.push extra duplicava o emissor
  for (let k = 0, t = 0; k < Math.round(nTrees * 0.6) && t < 400; t++) {
    const x = R.range(-half + 2, half - 2), z = R.range(-half + 2, half - 2), id = R.pick(['bush', 'flowers', 'rock', 'bush']);
    if (roadDist(x, z) < 2.6) continue;
    const b = itemBox(id, x, z, 0, 0.3);
    if (!free(b)) continue;
    used.push(b); item(ents, id, x, 0, z, R.range(0, 6.28), {}); k++;
  }

  // ---- carroças e cerca de bambu nas bordas
  for (let k = 0; k < [1, 2, 3][si]; k++) {
    const rd = R.pick(roads), q = rd[R.int(1, rd.length - 2)], x = q[0] + 2.6, z = q[1] + 2.6, rot = R.range(0, 6.28);
    const b = itemBox('veh:cart', x, z, rot, 0.4);
    if (used.some(u => overlap(b, u) && !(u.x1 - u.x0 < 6 && u.z1 - u.z0 < 6))) continue;
    ents.push(vehicleEntity('cart', [r3(x), 0, r3(z)], r3(rot), {}));
  }

  // V7 (V2, bloco 3): viajantes parados ao lado de uma carroça na estrada (não andam; ficam em terra firme, longe do lago)
  for (let k = 0, t = 0; k < [1, 2, 3][si] && t < 30; t++) {
    const rd = R.pick(roads), q = rd[R.int(1, rd.length - 2)], x = q[0] + 2.6, z = q[1] + 2.6;
    if (Math.hypot(x - pond[0], z - pond[1]) < 10 || roadDist(x, z) < 3) continue;
    const fem = R.chance(0.5);
    const tr = F.add(x - 1.4, 0, z + 0.6, { role: 'traveler', name: `${F.first(fem)} (viajante)`, facing: Math.atan2(q[0] - x, q[1] - z), extra: dressed('traveler', fem, k) });
    if (tr) k++;
  }
  // V7 (V3, bloco 1) / Z (1): viajante a cavalo — a montaria (cavalo, mula ou camelo: mount:*, do sistema de veículos)
  // parada ao lado da estrada e o viajante sentado nela. Mesmo estado que o servidor grava ao montar (vehicleId, seat 0,
  // pose do assento 'ride') + boneco vestido: sem boneco o viajante aparece como disco com inicial sobre o dorso (o "Y").
  // Não anda sozinho; o jogador desmonta e remonta pelo fluxo normal (app.vehicles.exit / enter).
  const MOUNTS = [
    { prim: 'mount:horse', label: 'Cavalo', params: () => ({ coat: R.pick(['baio', 'preto', 'tordilho']), tack: 'medieval' }), w: 0.6 },
    { prim: 'mount:donkey', label: 'Mula', params: () => ({ tack: 'medieval' }), w: 0.25 },
    { prim: 'mount:camel', label: 'Camelo', params: () => ({ tack: 'moderna' }), w: 0.15 },
  ];
  const pickMount = () => { let r = R.range(0, 1), acc = 0; for (const m of MOUNTS) { acc += m.w; if (r < acc) return m; } return MOUNTS[0]; };
  for (let k = 0, t = 0; k < [0, 1, 2][si] && t < 60 && !F.full; t++) {
    const rd = R.pick(roads), q = rd[R.int(1, rd.length - 2)], an = R.range(0, 6.28), dd = R.range(3, 4.5);
    const x = q[0] + Math.cos(an) * dd, z = q[1] + Math.sin(an) * dd;
    if (Math.hypot(x - pond[0], z - pond[1]) < 10 || roadDist(x, z) < 2.6) continue;
    const hb = { x0: x - 1.0, x1: x + 1.0, z0: z - 1.8, z1: z + 1.8 };
    if (!free(hb)) continue;
    const face = Math.atan2(q[0] - x, q[1] - z);
    const mt = pickMount();
    const fem = R.chance(0.5);
    // id explícito: o servidor só mantém a referência do viajante (vehicleId) se o id da montaria já vier do gerador
    const mount = createEntity('prop', { id: uid('e'), name: `${mt.label} do viajante`, primitive: mt.prim, params: mt.params(), position: [r3(x), 0, r3(z)], rotation: [0, r3(face), 0], scale: [1, 1, 1], collider: 'box', surface: 'dirt', noCompanions: true, interact: { type: 'vehicle', state: 'closed', hp: 60, maxHp: 60 } });
    const rider = F.add(x, 0, z, { role: 'traveler', name: `${F.first(fem)} (viajante a cavalo)`, facing: face, extra: dressed('traveler', fem, k) });
    if (!rider) continue;
    used.push(hb);
    ents.push(mount);
    rider.vehicleId = mount.id; rider.seat = 0; rider.pose = 'ride';
    k++;
  }
  // V7 (V3, bloco 1): duas crianças brincando na praça da feira (pulam e acenam, sem conversa)
  for (let k = 0; k < [1, 1, 2][si] && !F.full; k++) {
    F.add(px + (k % 2 ? 2.8 : -2.8), 0, pz + R.range(-1.2, 1.2), { role: 'child', age: 'child', name: F.kid(), facing: R.range(-Math.PI, Math.PI) });
  }

  // ---- aldeões, crianças e samurais pelas estradas
  for (let k = 0; k < [3, 5, 8][si] && !F.full; k++) {
    const rd = R.pick(roads), q = rd[R.int(1, rd.length - 2)], x = q[0] + R.range(-0.8, 0.8), z = q[1] + R.range(-0.8, 0.8);
    const kids = R.chance(0.25);
    const n = R.int(2, 3), grp = [];
    for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2; grp.push(F.add(x + Math.cos(a) * 0.85, 0, z + Math.sin(a) * 0.85, kids ? { role: 'child', age: 'child', name: F.kid() } : { role: 'villager' })); }
    F.talk(grp);
  }
  for (let k = 0; k < [1, 1, 2][si]; k++) {
    const q = main[R.int(2, main.length - 2)];
    F.talk([F.add(q[0] - 0.5, 0, q[1], { role: 'samurai', name: `${F.first(false)} (samurai)`, show: true, extra: dressed('samurai', false, 0) }), F.add(q[0] + 0.5, 0, q[1], { role: 'samurai', name: `${F.first(false)} (rōnin)`, show: true, extra: dressed('samurai', false, 1) })], 'tense');
  }

  // ---- gente nas construções (por último: os móveis já estão no lugar)
  for (const b of built) {
    const gid = b.res.groupId, rooms = roomsOf(b.res);
    if (b.kind === 'house') {
      const surname = F.surname();
      const was = rooms.find(r => r.type === 'washitsu') || rooms[0];
      const n = R.int(2, 4);
      const fam = seatAtLowTables(F, ents, gid, was, n - (R.chance(0.4) ? 1 : 0), i => { const fem = i === 1 ? true : R.chance(0.5); return { role: 'resident', base: fem ? 'fem' : 'masc', name: `${F.first(fem)} ${surname}`, age: i >= 2 && R.chance(0.4) ? 'elder' : null }; });
      // alguém em pé na cozinha ou uma criança no quarto
      const other = rooms.find(r => r.type === 'jp-kitchen') || rooms.find(r => r.type === 'jp-bedroom');
      if (other && !F.full && fam.length < n) { const sp = freeSpot(R, other, ents.filter(e => e.groupId === gid)); if (sp) F.add(sp[0], other.y, sp[1], { role: 'child', age: 'child', name: `${F.kid()} ${surname}`, groupId: gid }); }
    } else if (b.kind === 'chaya') {
      const hall = rooms.find(r => r.type === 'chaya');
      if (hall) seatAtLowTables(F, ents, gid, hall, R.int(3, 6), () => ({ role: 'diner', name: `${F.first(R.chance(0.5))} (freguês)` }));
      // V7 (V3, bloco 1): cozinheiro na cozinha da casa de chá (serviceAnims: svc_grill)
      const kit = rooms.find(r => r.type === 'jp-kitchen');
      if (kit && !F.full) F.add((kit.x0 + kit.x1) / 2, kit.y, (kit.z0 + kit.z1) / 2, { role: 'cook', name: `${F.first(R.chance(0.5))} (cozinheiro)`, groupId: gid });
    } else if (b.kind === 'dojo') {
      const hall = rooms.find(r => r.type === 'dojo-hall');
      if (!hall) continue;
      const dummies = ents.filter(e => e.groupId === gid && e.primitive === 'pack:training-dummy');
      const sensei = F.add((hall.x0 + hall.x1) / 2, hall.y, Math.min(hall.z1 - 1, (hall.z0 + hall.z1) / 2 + 2.6), { role: 'teacher', name: `Sensei ${F.first(false)}`, show: true, groupId: gid, extra: dressed('samurai', false, 0) });
      const students = [];
      const hx = (hall.x0 + hall.x1) / 2, hz = (hall.z0 + hall.z1) / 2;
      for (const d of dummies) {
        let dx = hx - d.position[0], dz = hz - d.position[2], l = Math.hypot(dx, dz);
        if (l < 0.4) { dx = 0; dz = 1; l = 1; }
        const x = d.position[0] + dx / l * 1.0, z = d.position[2] + dz / l * 1.0;
        const t = F.add(x, hall.y, z, { role: 'student', name: `${F.first(R.chance(0.3))} (aluno)`, groupId: gid, facing: Math.atan2(d.position[2] - z, d.position[0] - x) });
        if (t) students.push(t);
      }
      if (sensei && students[0]) F.talk([sensei, students[0]], 'tense');
    } else {
      // pousada, forja e loja de saquê: um freguês no balcão conversando com o dono
      const v = ents.find(e => e.kind === 'token' && e.groupId === gid && e.shop);
      const front = rooms.find(r => /ryokan-lobby|jp-forge|sakaya/.test(r.type));
      // V7 (V4): o ferreiro da forja já vem do furnish do cômodo (jp-forge): não se soma outro aqui (eram 2)
      if (v && front) { const x = clamp(v.position[0], front.x0 + 0.6, front.x1 - 0.6), z = clamp(v.position[2], front.z0 + 0.6, front.z1 - 0.6); const dx = (front.x0 + front.x1) / 2 - x, dz = (front.z0 + front.z1) / 2 - z, l = Math.hypot(dx, dz) || 1; const c = F.add(x + dx / l * 1.6, front.y, z + dz / l * 1.6, { role: 'customer', name: `${F.first(R.chance(0.5))} (freguês)`, groupId: gid }); if (c) F.talk([v, c]); }
      if (b.kind === 'ryokan') { const bed = rooms.find(r => r.type === 'jp-bedroom'); if (bed && !F.full) sitFloor(F, (bed.x0 + bed.x1) / 2, bed.y, (bed.z0 + bed.z1) / 2, bed.x0, bed.z0, { role: 'guest', name: `${F.first(R.chance(0.5))} (hóspede)`, groupId: gid }); }
    }
  }
  // telhados de telha japonesa (kawara) cinza-azulada
  for (const e of ents) if (e.primitive === 'roof' && e.params?.style !== 'flat') e.params = { ...e.params, material: 'roof-kawara' };
  B.note(0, half - 3, { name: 'Entrada', title: 'Vila de ' + R.pick(['Kiyomizu', 'Hanamura', 'Takeshima', 'Kurokawa', 'Shirakawa', 'Tsumago']), text: 'Pétalas de cerejeira caem sobre a estrada de terra. Ao norte, os torii levam ao santuário; no cruzamento, a feira; nos arredores, os arrozais.', icon: '⛩️', hidden: false });
  const S = size + 16;
  return {
    // W3 (geradores): as almofadas (sem colisor, sem id de assento) de cada casa viram UM conjunto fundido por construção
    // e andar. Feito DEPOIS de sentar as famílias (seatAtLowTables lê as almofadas pela posição); mesas baixas e tudo que
    // tem colisor ficam como entidades próprias.
    entities: fuseDecorSets(ents),
    scene: {
      name: 'Japão feudal',
      // V7 (V4): preset "manhã com neblina" (o.morning): sol baixo, neblina branca e densa perto do chão
      environment: o.morning
        ? { sky: true, skyPreset: 'afternoon', timeOfDay: 7.2, ambient: 0.8, fog: { enabled: true, color: '#dfe3e0', density: 0.022, height: 4, falloff: 0.35, noise: 0.7 } }
        : o.winter
          ? { sky: true, skyPreset: 'afternoon', timeOfDay: 15.5, ambient: 0.9, fog: { enabled: true, color: '#d9e2ea', density: 0.01, height: 4, falloff: 0.35, noise: 0.5 } }
          : { sky: true, skyPreset: 'afternoon', timeOfDay: 17.4, ambient: 0.95, fog: { enabled: true, color: '#e9cbb5', density: 0.006, height: 3, falloff: 0.4, noise: 0.5 } },
      vision: { fogOfWar: true, globalLight: true },
      // V7 (Z, 2): preset de inverno (o.winter): neve já acumulada no chão (as pegadas de neve aparecem ao andar)
      weather: o.winter
        ? { type: 'snow', intensity: 0.7, layers: [], snowCover: { enabled: true, maxHeight: 0.25, accumulateMinutes: 1, startedAt: Date.now() - 3600000 } }
        : { type: 'none', intensity: 0.5, layers: o.season === 'autumn' ? [{ type: 'leaves', intensity: 0.35 }] : [] }, // W4 (Japão): a camada 'leaves' é laranja; só no outono (na primavera as pétalas vêm do emissor)
      background: { color: o.winter ? '#dfe7ee' : '#4a6b34' }, grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -S / 2, minZ: -S / 2, size: S },
    },
    city: { npcs: F.n, buildings: built.map(b => ({ kind: b.kind, groupId: b.res.groupId, x: b.cx, z: b.cz })), placed: built.length, wanted: plan.length },
  };
}

registerMapType({ id: 'japan-feudal', label: 'Japão feudal', icon: '⛩️', desc: 'Vila inteira: santuário com caminho de torii e pagode, casas machiya com famílias no tatame, casa de chá, ryokan, ferreiro de katanas, loja de saquê, dojo com alunos, feira, lago de carpas com ponte arqueada, onsen, arrozais com lavradores, bambuzais e cerejeiras', cat: 'tema', era: 'feudal' }, genFeudalV6);
// V7 (V4): mesma vila, com o preset de manhã (neblina e luz baixa) como um tipo de mapa à parte
registerMapType({ id: 'japan-feudal-manha', label: 'Japão feudal (manhã com neblina)', icon: '🌫️', desc: 'A mesma vila feudal no começo do dia: neblina branca sobre o lago, a estrada e os telhados, luz baixa e fria', cat: 'tema', era: 'feudal' }, (o, R) => genFeudalV6({ ...o, morning: true }, R));
// V7 (Z, 2): mesma vila no inverno (neve acumulada, luz fria). Sem tipo de deserto: não existe no gerador.
registerMapType({ id: 'japan-feudal-inverno', label: 'Japão feudal (inverno)', icon: '❄️', desc: 'A mesma vila feudal com neve acumulada no chão e nos telhados; as pegadas na neve aparecem ao andar', cat: 'tema', era: 'feudal' }, (o, R) => genFeudalV6({ ...o, winter: true }, R));
export { genFeudalV6 };
void fenceLine;
