// V6 (item 25) — mapas temáticos no padrão das cidades/vilas da V5. Registra por cima de build/themes.js os mesmos ids
// ('japan-modern', 'cyberpunk', 'japan-feudal'):
//   - Tóquio e cyberpunk usam a MESMA infraestrutura da cidade moderna (build/city.js: quadras, ruas, calçadas, postes,
//     estabelecimentos mobiliados com vendedores e clientes, casas/prédios com famílias, praças, carros, gente
//     conversando, LOD de interiores em mods/cityLod.js) com tipos de construção próprios (konbini com apartamentos em
//     cima, izakaya, lámen, fliperama, hotel-cápsula, estação; bar neon, ripperdoc, megabloco…) e uma camada de rua
//     temática pelos ganchos o.hooks (faixas de pedestre em todo cruzamento, postes com fios, máquinas de bebidas,
//     letreiros verticais/neon, santuário na praça, mercado noturno, arranha-céus, hologramas, poças, vapor…).
//   - Japão feudal: vila inteira (build/themeFeudal.js).
// Desempenho: as construções são as mesmas da cidade (geradas no lugar); letreiros e neons usam poucos textos/cores
// (material compartilhado por texto); objetos de rua pequenos entram no LOD da cidade.
import {
  registerMapType, registerRoomType, makeRng, r3, clamp, snapTo, EXTRA_BUILDINGS, PACK_FOOTPRINTS as PACK, overlap, itemBox,
  buildFromPlan, stairCore, bspRooms, vehicleEntity, pickCar,
} from '../engine/generators.js';
import { CITY_KINDS, AUTO_TABLES, genCityV5, buildPark, cityItem as item, cityFloor as floor, cityLight as light } from './city.js';
import { themedShop, themeNpc as npc, NEONS, shopItem as it, wallMany, panels } from './themes.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import './themeFeudal.js'; // Japão feudal (vila)
import './cyberTowers.js'; // V7 (U, 2): arranha-céu barato (uma malha por prédio)
import { buildCyberGraph, buildCyberWalks } from './cyberGraph.js'; // V7 (item 26): grafo de ruas do tráfego
import { cyberAtmosStreet } from './cyberAtmos.js'; // V7 (U-atmosfera): hologramas, telões, letreiros, blimps, drones, carros ao longe
import { CYBER_SHOP_AUTO } from './cyberShops.js'; // V7 (U, 3): lojas novas de rua (registram CITY_KINDS/EXTRA_BUILDINGS)
import { cyberLotGarage } from './garage.js'; // V8 (w2E2): oficina cyber de lote, versão enxuta ('cy-garage' abaixo)
import { tokyoAlleys, tokyoRoadExtras, tokyoTrafficLights, tokyoLife, tokyoStreetSigns, stationYard, mergeTokyoProps } from './tokyoAlleys.js'; // V7 (V4, 1): becos, poças e semáforos de Tóquio
import { cyberFillBlock, cyberRegion, walkPlanFor, reserveWalkways, emitWalkways, stationsAfter, mergeFx } from './cyberBlocks.js'; // V7 (U, 1-2): área livre das quadras vira lote por região (sem vazio)
import { cyberRoofs } from './cyberRoofs.js'; // V7 (U, 1 e 3): telhados com caixa d'água, antenas, heliponto; escadas de incêndio
import './assetsTokyoTower.js'; import './assetsTokyoBuildings.js'; // V8 (J-C): Torre de Tóquio, arranha-céus de vidro, yokochō e viaduto (registram sozinhos)
import { tokyoFill, tokyoSkyline, tokyoViaduct } from './tokyoLandmarks.js'; // V8 (J-C): onde essas peças entram no mapa (RNG próprio)

// ------------------------------------------------------------------ nomes
export const THEME_NAMES = {
  tokyo: {
    m: ['Haruto', 'Sota', 'Yuto', 'Ren', 'Kenji', 'Takeshi', 'Hiroshi', 'Daichi', 'Kaito', 'Riku', 'Shun', 'Akira', 'Kenta', 'Taro', 'Goro', 'Makoto'],
    f: ['Yui', 'Aoi', 'Hana', 'Sakura', 'Mei', 'Yuna', 'Rin', 'Aiko', 'Emi', 'Haruka', 'Nanami', 'Kaori', 'Misaki', 'Natsuki', 'Yumi', 'Keiko'],
    sur: ['Tanaka', 'Suzuki', 'Sato', 'Takahashi', 'Watanabe', 'Ito', 'Yamamoto', 'Nakamura', 'Kobayashi', 'Kato', 'Yoshida', 'Yamada', 'Sasaki', 'Matsumoto', 'Inoue', 'Kimura'],
    kids: ['Kenta-kun', 'Yuto-kun', 'Hina-chan', 'Mio-chan', 'Sora-kun', 'Koharu-chan', 'Riku-kun', 'Momo-chan'],
  },
  cyber: {
    m: ['Jax', 'Kiro', 'Vex', 'Rook', 'Zed', 'Dex', 'Orion', 'Taro', 'Nix', 'Juno', 'Kaz', 'Sly', 'Blade', 'Ozzy'],
    f: ['Nyx', 'Mei', 'Ivy', 'Lux', 'Kira', 'Rei', 'Vi', 'Zara', 'Echo', 'Mox', 'Nova', 'Pixel', 'Saki', 'Roxy'],
    sur: ['Okada', 'Voss', 'Kuroda', 'Steele', 'Nakamura', 'Reyes', 'Kovac', 'Lin', 'Ferro', 'Cross', 'Hayashi', 'Mbeki'],
    kids: ['Pip', 'Byte', 'Kiko', 'Neo', 'Mini', 'Chip'],
  },
};

// ------------------------------------------------------------------ cômodo novo: saguão da estação
registerRoomType('station-hall', {
  label: 'Saguão da estação', hub: true, floor: { modern: 'tiles', medieval: 'stone' }, lights: ctx => panels(ctx), furnish(ctx) {
    const { F, R } = ctx;
    const i = F.inner;
    const shop = { kind: 'general', name: 'Bilheteria', style: 'modern', items: [it('bil', 'Bilhete de metrô', '🎫', 2, 'Bilhetes'), it('passe', 'Passe de um dia', '🎟️', 8, 'Bilhetes'), it('suica', 'Cartão recarregável', '💳', 5, 'Bilhetes'), it('mapa', 'Mapa das linhas', '🗺️', 1, 'Utilidades')] };
    const p = F.place('checkout-counter', i.x0 + 1.6, i.z0 + 1.4, 0, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Bilheteria' });
    if (p) npc(ctx, i.x0 + 1.6, i.z0 + 0.55, 0, 'Bilheteira ' + R.pick(['Yumi', 'Kenta', 'Hana', 'Daichi']), 'cashier', shop, 'moderno');
    const mach = { kind: 'general', name: 'Máquina de bilhetes', style: 'modern', items: [it('bil', 'Bilhete de metrô', '🎫', 2, 'Bilhetes'), it('passe', 'Passe de um dia', '🎟️', 8, 'Bilhetes')] };
    for (let k = 0; k < 2; k++) F.wallItem('vending-machine', { sides: ['back', 'left', 'right'], extra: { interact: { type: 'shop', state: 'closed', shop: mach } }, name: 'Máquina de bilhetes' });
    wallMany(F, ['vending-jp', 'locker', 'locker', 'potted-plant'], 4);
    // V8 (Tóquio vivo, passo 4): catraca de metrô (duas, na passagem do centro da sala; a plataforma fica atrás da estação)
    let gates = 0;
    for (const gx of [F.cx - 0.6, F.cx + 0.4, F.cx - 1.6, F.cx + 1.4]) { if (gates >= 2) break; if (F.place('turnstile-jp', gx, F.cz - 0.6, 0)) gates++; }
    F.grid('bench-park', { x0: i.x0 + 1.5, x1: i.x1 - 1.5, z0: (i.z0 + i.z1) / 2, z1: i.z1 - 1.6, rot: Math.PI, gapX: 1.4, gapZ: 1.8, max: 4 });
  },
});

// ------------------------------------------------------------------ construções extras (EXTRA_BUILDINGS)
/**
 * Prédio comercial com N andares: loja no térreo (fachada de vitrine) e apartamentos em cima, escada no núcleo.
 * o: { origin, rotation, seed, W, D, floors, front, back, culture, title, theme, entranceType, material, baseY, furnish }
 */
function mixedShop(o) {
  const floors = clamp(o.floors || 1, 1, 6);
  if (floors <= 1) return themedShop(o, { ...o, theme: o.theme === 'cyber' ? 'cyber' : 'tokyo' });
  const R = makeRng(o.seed);
  const W = o.W, D = o.D, core = stairCore(floors, D);
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, sx0 = x0 + core.hallW, zb = z0 + 3.75;
  const back = o.back || ['stockroom'];
  const ground = [{ x0: sx0, x1, z0: zb, z1, type: o.front, storefront: true }];
  back.forEach((t, k) => ground.push({ x0: r3(sx0 + (k * (x1 - sx0)) / back.length), x1: k === back.length - 1 ? x1 : r3(sx0 + ((k + 1) * (x1 - sx0)) / back.length), z0, z1: zb, type: t }));
  const plan = { W, D, prefix: 'loja-', core, floors: [{ rooms: ground }], culture: o.culture || null, title: o.title || null, wideDoorType: 'glass' };
  for (let L = 1; L < floors; L++) {
    // um apartamento por andar (dois só nos prédios largos): menos paredes/portas/luminárias internas por andar
    const rr = bspRooms({ x0: sx0, x1, z0, z1 }, (x1 - sx0) * (z1 - z0) > 90 ? 2 : 1, makeRng(`${o.seed}-${L}`), 3);
    rr.sort((p, q) => (q.x1 - q.x0) * (q.z1 - q.z0) - (p.x1 - p.x0) * (p.z1 - p.z0)).forEach((r, i) => { r.type = i === 0 ? 'apartment' : R.pick(['bedroom', 'bathroom']); });
    plan.floors.push({ rooms: rr });
  }
  const fw = o.entranceType === 'auto' ? 1.8 : o.entranceType === 'rollup' ? 2.4 : 1.4;
  plan.entrance = { x: r3((sx0 + x1) / 2 - x0), width: fw, doorType: o.entranceType || 'glass', name: o.title ? `Entrada — ${o.title}` : 'Entrada' };
  return buildFromPlan({ style: 'modern', material: o.material || R.pick(['concrete', 'brick', 'plaster']), seed: o.seed, origin: o.origin, rotation: o.rotation, baseY: o.baseY || 0, furnish: o.furnish !== false, roof: 'flat', theme: o.theme === 'cyber' ? 'cyber' : 'japan', power: true, doorType: o.theme === 'cyber' ? 'metal' : 'sliding', detail: 'light', windowSpacing: 4.5 }, plan);
}
// V8 (Tóquio vivo, passo 4): salão de pachinko — duas fileiras de máquinas acesas, banquetas e jogadores sentados.
registerRoomType('pachinko', {
  label: 'Salão de pachinko', hub: true, floor: { modern: 'tiles', medieval: 'stone' }, lights: ctx => panels(ctx), furnish(ctx) {
    const { F, R } = ctx;
    const i = F.inner, cx = F.cx, cz = F.cz;
    // fileiras de máquinas (até duas): primeiro na parede de trás (viradas para a sala), depois na lateral esquerda.
    // Cada uma tenta várias posições ao longo da parede (a porta do salão reserva faixa no fundo) e ganha 3 banquetas
    // com jogadores sentados (75%) do lado da sala, de frente para as telas.
    // W4 (Japão): as portas dos fundos (cozinha/banheiro) reservam a faixa do fundo e a fileira de 5,4 m nunca cabia ali;
    // a parede da direita entra como 2ª opção (as duas laterais ficam livres) e os deslocamentos são pequenos (a sala só tem ~8 m).
    const spots = [
      ...[0, -1.8, 1.8, -3.2, 3.2].map(d => ({ x: cx + d, z: i.z0 + 0.7, rot: 0, along: [1, 0], off: [0, 1.4], face: Math.PI })),
      ...[0, -1, 1].map(d => ({ x: i.x0 + 0.7, z: cz + d, rot: Math.PI / 2, along: [0, 1], off: [1.4, 0], face: -Math.PI / 2 })),
      ...[0, -1, 1].map(d => ({ x: i.x1 - 0.7, z: cz + d, rot: -Math.PI / 2, along: [0, 1], off: [-1.4, 0], face: Math.PI / 2 })),
    ];
    // W4 (Japão): nomes sem repetir no mesmo salão
    const names = R.shuffle(['Haruka', 'Kenji', 'Daiki', 'Mio', 'Tomo', 'Ryo', 'Aiko', 'Shun', 'Natsu', 'Goro']);
    let rows = 0;
    for (const s of spots) {
      if (rows >= 2) break;
      const row = F.place('pachinko-row', s.x, s.z, s.rot, {});
      if (!row) continue;
      rows++;
      for (const e of row.ents || []) e.name = 'Fileira de pachinko (salão)';
      for (const k of [-1.8, 0, 1.8]) {
        const sx = s.x + s.along[0] * k + s.off[0], sz = s.z + s.along[1] * k + s.off[1];
        const st = F.place('stool', sx, sz, 0, {});
        const seat = st?.ents?.[0];
        if (!seat || !R.chance(0.75)) continue;
        seat.id ||= uid('seat');
        const t = npc(ctx, sx, sz, s.face, `${names.pop() || 'Jogador'} (jogador)`, 'customer', null, 'moderno');
        if (t) { t.pose = 'sit'; t.furniture = { id: seat.id, kind: 'chair', h: 0.5 }; }
      }
    }
    const ns = F.wallSpot(1.4, 0.06, false, ['front']);
    if (ns) F.deco('neon-sign', ns.x, ns.z, ns.rot, { params: { text: 'パチンコ', color: '#ff4fd8' } });
  },
});
// V8 (Tóquio vivo, passo 4): lámen com balcão de verdade — cozinheiro atrás do balcão e clientes sentados nas banquetas.
registerRoomType('ramen-counter', {
  label: 'Balcão de lámen', hub: true, floor: { modern: 'tiles', medieval: 'stone' }, lights: ctx => panels(ctx), furnish(ctx) {
    const { F, R } = ctx;
    const i = F.inner;
    // W4 (Japão): as portas dos fundos (cozinha/banheiro) reservam a faixa até ~1,1 m da parede e o balcão a 1,2 m nunca
    // cabia em algumas lojas (cozinheiro e banquetas ficavam soltos). Tenta 1,2 m e, se nenhum couber, recua para 1,6 m
    // (varrendo o x em passos de 0,4 m); banquetas e clientes só nascem diante dos balcões que couberam.
    let cz0 = 1.2; const counters = [];
    for (const dz of [1.2, 1.6]) {
      for (let x = i.x0 + 1.4; x < i.x1 - 1.0 && counters.length < (dz > 1.2 ? 2 : 9);) { if (F.place('bar-counter', x, i.z0 + dz, 0, {})) { counters.push(x); x += 2.4; } else x += 0.4; } // a 1,6 m no máximo 2 balcões (deixa passagem até as portas dos fundos)
      if (counters.length) { cz0 = dz; break; }
    }
    if (!counters.length) { F.tableSet('restaurant-table', 'chair-modern', 4); return; } // sem balcão: salão com mesa comum e ninguém no balcão
    const mid = counters.reduce((b, x) => (Math.abs(x - F.cx) < Math.abs(b - F.cx) ? x : b), counters[0]);
    npc(ctx, mid, i.z0 + 0.35, 0, `${R.pick(['Takumi', 'Hiro', 'Genji', 'Susumu'])} (cozinheiro)`, 'cook', null, 'moderno');
    const names = R.shuffle(['Ana', 'Ken', 'Lia', 'Osamu', 'Yuki', 'Sho', 'Mika', 'Taiga', 'Rina', 'Jun']); // sem repetir na mesma loja
    for (const cxm of counters) for (const k of [-0.9, 0, 0.9]) {
      const x = cxm + k;
      const st = F.place('stool', x, i.z0 + cz0 + 1.2, 0, {});
      const seat = st?.ents?.[0];
      if (!seat || !names.length || !R.chance(0.6)) continue;
      seat.id ||= uid('seat');
      const t = npc(ctx, x, i.z0 + cz0 + 1.2, 0, `${names.pop()} (cliente)`, 'customer', null, 'moderno');
      if (t) { t.pose = 'sit'; t.furniture = { id: seat.id, kind: 'chair', h: 0.5 }; }
    }
  },
});

/** Embrulha a construção como as EXTRA_BUILDINGS da cidade: { entities, size, groupId, title, front, building }. */
function wrap(res, title) { return { entities: res.entities, size: res.size, groupId: res.groupId, title, front: null, building: res }; }
const TITLES = {
  'jp-konbini': ['Lawson-ya', 'FamiMart', '7-Eleven Shibuya', 'Ministop Kōenji', 'Daily Yamazaki'], 'jp-izakaya': ['Izakaya Tanuki', 'Izakaya Kaze', 'Torikizoku', 'Izakaya Hachi'],
  'jp-ramen': ['Ramen Ichiban', 'Menya Tokyo', 'Ramen Hanabi', 'Tonkotsu Taro'], 'jp-sushi': ['Sushi Zanmai', 'Kaiten Sushi Umi', 'Sushi Sakura'], 'jp-arcade': ['Game Center Taito', 'Sega World', 'Fliperama Pixel'],
  'jp-capsule': ['Hotel-Cápsula Nine', 'Cápsulas Sora'], 'jp-station': ['Estação Shimokita', 'Estação Kōenji', 'Estação Yanaka', 'Estação Sangenjaya'], 'jp-pachinko': ['Pachinko Tōkyō', 'Pachinko Sakura', 'Pachinko Dragon'],
  'cy-bar': ['Bar Afterlife', 'Neon Coffin', 'Bar 2077', 'Lizzie Byte'], 'cy-ripper': ['Clínica Ripper', 'Cromo & Carne', 'Doc Viktor'], 'cy-capsule': ['Hotel-Cápsula Sono', 'Cápsulas 24H'],
  'cy-arcade': ['Fliperama Pixel', 'Arcade Glitch'], 'cy-noodle': ['Noodles 24h', 'Lámen Sintético', 'Sushi Neon'], 'cy-konbini': ['NeoMart 24/7', 'Kombini Cromo', 'Stop & Byte'],
};
const pickT = (seed, kind) => { const R = makeRng(`t-${seed}`); return R.pick(TITLES[kind] || ['Loja']); };
/** Definição de tipo extra: { label, icon, dims, zone, make(o) → res } */
const EXTRA = {
  'jp-konbini': { label: 'Konbini', icon: '🏪', dims: [[10.5, 10.5]], make: o => mixedShop({ ...o, W: 10.5, D: 10.5, floors: makeRng(`f-${o.seed}`).int(1, 3), front: 'konbini', back: ['stockroom', 'restroom'], entranceType: 'auto' }) },
  'jp-izakaya': { label: 'Izakaya', icon: '🏮', dims: [[10.5, 12]], make: o => mixedShop({ ...o, W: 10.5, D: 12, floors: makeRng(`f-${o.seed}`).int(1, 2), front: 'dining', back: ['pro-kitchen', 'restroom'], culture: 'japanese', entranceType: 'sliding' }) },
  'jp-ramen': { label: 'Lámen', icon: '🍜', dims: [[9, 10.5]], make: o => mixedShop({ ...o, W: 9, D: 10.5, floors: 1, front: 'ramen-counter', back: ['pro-kitchen', 'restroom'], culture: 'japanese', entranceType: 'sliding' }) },
  'jp-pachinko': { label: 'Pachinko', icon: '🎰', dims: [[12, 12]], make: o => mixedShop({ ...o, W: 12, D: 12, floors: 1, front: 'pachinko', back: ['stockroom', 'restroom'], entranceType: 'auto' }) },
  'jp-sushi': { label: 'Sushi', icon: '🍣', dims: [[10.5, 10.5]], make: o => mixedShop({ ...o, W: 10.5, D: 10.5, floors: makeRng(`f-${o.seed}`).int(1, 2), front: 'dining', back: ['pro-kitchen', 'restroom'], culture: 'japanese', entranceType: 'sliding' }) },
  'jp-arcade': { label: 'Fliperama (game center)', icon: '🕹️', dims: [[12, 12]], make: o => mixedShop({ ...o, W: 12, D: 12, floors: 2, front: 'arcade', back: ['stockroom', 'restroom'], entranceType: 'auto' }) },
  'jp-capsule': { label: 'Hotel-cápsula', icon: '🛏️', dims: [[10.5, 12]], make: o => mixedShop({ ...o, W: 10.5, D: 12, floors: 3, front: 'capsules', back: ['restroom', 'stockroom'], entranceType: 'glass' }) },
  'jp-station': { label: 'Estação de metrô', icon: '🚉', dims: [[16.5, 12]], make: o => themedShop(o, { ...o, W: 16.5, D: 12, front: 'station-hall', back: ['stockroom', 'restroom', 'restroom'], theme: 'tokyo', entranceType: 'auto' }) },
  'cy-bar': { label: 'Bar neon', icon: '🍸', dims: [[12, 12]], make: o => mixedShop({ ...o, W: 12, D: 12, floors: makeRng(`f-${o.seed}`).int(1, 3), front: 'cyber-bar', back: ['stockroom', 'restroom'], entranceType: 'metal', material: makeRng(`m-${o.seed}`).pick(['concrete', 'metal']) }) },
  'cy-ripper': { label: 'Ripperdoc', icon: '🦾', dims: [[10.5, 12]], make: o => mixedShop({ ...o, W: 10.5, D: 12, floors: 2, front: 'ripper', back: ['stockroom', 'restroom'], entranceType: 'rollup', material: 'concrete' }) },
  'cy-capsule': { label: 'Hotel-cápsula', icon: '🛏️', dims: [[10.5, 12]], make: o => mixedShop({ ...o, W: 10.5, D: 12, floors: 3, front: 'capsules', back: ['restroom', 'stockroom'], entranceType: 'auto', material: 'metal' }) },
  'cy-arcade': { label: 'Fliperama', icon: '🕹️', dims: [[12, 12]], make: o => mixedShop({ ...o, W: 12, D: 12, floors: 1, front: 'arcade', back: ['stockroom', 'restroom'], entranceType: 'auto', material: 'concrete' }) },
  'cy-noodle': { label: 'Noodles 24h', icon: '🍜', dims: [[10.5, 10.5]], make: o => mixedShop({ ...o, W: 10.5, D: 10.5, floors: makeRng(`f-${o.seed}`).int(1, 2), front: 'dining', back: ['pro-kitchen', 'restroom'], culture: 'japanese', entranceType: 'rollup', material: 'concrete' }) },
  'cy-konbini': { label: 'Konbini 24/7', icon: '🏪', dims: [[10.5, 10.5]], make: o => mixedShop({ ...o, W: 10.5, D: 10.5, floors: makeRng(`f-${o.seed}`).int(1, 3), front: 'konbini', back: ['stockroom', 'restroom'], entranceType: 'auto', material: 'metal' }) },
  // V8 (w2E2): garagem cyberpunk no lote (14 m, tamanho 'small' fixo: o lote é 14 m e a construção sai do mesmo número)
  'cy-garage': { label: 'Garagem cyber', icon: '🔧', dims: [[14, 14]], make: o => cyberLotGarage({ ...o, size: 'small', place: { origin: o.origin, rotation: o.rotation, baseY: o.baseY ?? 0, theme: 'cyber' } }, makeRng(`cg-${o.seed}`)) },
};
for (const [kind, d] of Object.entries(EXTRA)) {
  EXTRA_BUILDINGS[kind] = o => {
    const title = pickT(o.seed, kind);
    const res = d.make({ ...o, title, theme: kind.startsWith('cy-') ? 'cyber' : 'tokyo', material: o.material });
    // fachadas do cyberpunk em tons escuros
    if (kind.startsWith('cy-')) { const R = makeRng(`c-${o.seed}`); const c = R.pick(['#5a5f6e', '#4a4f5c', '#6a5f78', '#3e4452']); for (const e of res.entities) if (e.kind === 'wall' && /externa/.test(e.name || '')) e.color = c; }
    return wrap(res, title);
  };
  CITY_KINDS[kind] = { label: d.label, icon: d.icon, extra: kind, dims: d.dims, zone: 'center', theme: true };
}

/** Quantidades automáticas [pequena, média, grande]. */
const AUTO_TOKYO = {
  'jp-konbini': [2, 3, 4], 'jp-izakaya': [1, 2, 3], 'jp-ramen': [1, 2, 2], 'jp-sushi': [0, 1, 2], 'jp-arcade': [0, 1, 1], 'jp-capsule': [0, 1, 1], 'jp-station': [1, 1, 1], 'jp-pachinko': [0, 1, 1],
  school: [0, 1, 1], hospital: [0, 1, 1], library: [0, 0, 1], supermarket: [0, 1, 1], mall: [0, 0, 1], pharmacy: [1, 1, 1], cafe: [1, 1, 2], nightclub: [0, 0, 1], shop: [1, 2, 3],
  'house-small': [3, 6, 9], 'house-large': [1, 2, 3], apartment: [1, 2, 3], park: [1, 1, 2],
};
const AUTO_CYBER = {
  'cy-bar': [1, 3, 4], 'cy-ripper': [1, 2, 2], 'cy-capsule': [1, 1, 2], 'cy-arcade': [1, 1, 2], 'cy-noodle': [1, 2, 3], 'cy-konbini': [1, 2, 3],
  nightclub: [0, 1, 1], hospital: [0, 1, 1], pharmacy: [1, 1, 1], shop: [1, 3, 4], apartment: [2, 3, 5], market: [0, 1, 1], park: [1, 1, 2],
  'cy-garage': [0, 1, 1], // V8 (w2E2): oficina cyber ligada ao gerador; 1 por cidade média/grande (custo de desenhos por lote: ver tools/qa/v8w2E2)
};
Object.assign(AUTO_CYBER, CYBER_SHOP_AUTO); // V7 (U, 3)
// V8 (w2E2): a oficina de lote ('cy-garage', com elevador e mecânicos) entra no lugar da loja 'cy-workshop' (mesmo papel,
// mesmo orçamento): +1% de entidades não cabia com as duas. Medido: ver tools/qa/v8w2E2 (5 sementes, Δ entidades ≤ +0,4%).
AUTO_CYBER['cy-workshop'] = [0, 0, 0];
AUTO_TABLES['japan-modern'] = AUTO_TOKYO; AUTO_TABLES.cyberpunk = AUTO_CYBER;
export const TOKYO_COUNTS = Object.keys(AUTO_TOKYO).map(id => [id, CITY_KINDS[id].label, CITY_KINDS[id].icon]);
export const CYBER_COUNTS = Object.keys(AUTO_CYBER).map(id => [id, id === 'park' ? 'Mercados noturnos' : id === 'apartment' ? 'Megablocos' : CITY_KINDS[id].label, id === 'park' ? '🏮' : CITY_KINDS[id].icon]);

// ------------------------------------------------------------------ utilidades da camada de rua
const FACE = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 };
/** Ponto na fachada (u = 0..1 ao longo da frente, off = metros para fora). */
const facadeAt = (p, u, off) => { const { rect: r, side } = p; return side === 'S' ? [r.x0 + u * (r.x1 - r.x0), r.z1 + off] : side === 'N' ? [r.x1 - u * (r.x1 - r.x0), r.z0 - off] : side === 'E' ? [r.x1 + off, r.z1 - u * (r.z1 - r.z0)] : [r.x0 - off, r.z0 + u * (r.z1 - r.z0)]; };
const box = (x, z, h) => ({ x0: x - h, x1: x + h, z0: z - h, z1: z + h });
/** Coloca se a caixa estiver livre (occ = caixas da rua). */
function put(ctx, id, x, y, z, rot, o = {}, pad = 0.15) {
  const b = itemBox(id, x, z, rot, pad);
  if (ctx.occ.some(q => overlap(b, q))) return null;
  ctx.occ.push(b);
  return item(ctx.ents, id, x, y, z, rot, o);
}
/** Cruzamentos (centro, larguras e braços existentes) a partir dos trechos de rua. */
function crossings(segs) {
  const xs = segs.filter(s => s.axis === 'x' && !s.river), zs = segs.filter(s => s.axis === 'z');
  const out = [];
  for (const a of xs) for (const b of zs) {
    if (b.c < a.a - 0.1 || b.c > a.b + 0.1 || a.c < b.a - 0.1 || a.c > b.b + 0.1) continue;
    out.push({ x: b.c, z: a.c, wx: b.w, wz: a.w, E: b.c + b.w / 2 + 2 < a.b, W: b.c - b.w / 2 - 2 > a.a, S: a.c + a.w / 2 + 2 < b.b, N: a.c - a.w / 2 - 2 > b.a });
  }
  return out;
}
const VEND_SHOP = R => ({ kind: 'general', name: 'Máquina de bebidas', style: 'modern', items: [it('cha', 'Chá verde', '🍵', 2, 'Bebidas'), it('cafe', 'Café em lata', '☕', 2, 'Bebidas'), it('ramune', 'Ramune', '🥤', 2, 'Bebidas'), it('agua', 'Água', '💧', 1, 'Bebidas'), ...(R.chance(0.3) ? [it('pocari', 'Isotônico', '🧃', 2, 'Bebidas')] : [])] });

// letreiros: poucos textos com cor fixa (material compartilhado por texto)
const JP_SIGNS = { 'jp-konbini': ['コンビニ', '#0a84ff'], 'jp-izakaya': ['居酒屋', '#ff3b30'], 'jp-ramen': ['ラーメン', '#ff3b30'], 'jp-sushi': ['寿司', '#ff9f0a'], 'jp-arcade': ['ゲーム', '#bf5af2'], 'jp-pachinko': ['パチンコ', '#ff4fd8'], 'jp-capsule': ['ホテル', '#30d158'], 'jp-station': ['駅', '#0a84ff'], pharmacy: ['薬局', '#30d158'], cafe: ['喫茶', '#ff9f0a'], shop: ['書店', '#0a84ff'], nightclub: ['カラオケ', '#bf5af2'], restaurant: ['焼肉', '#ff3b30'], supermarket: ['スーパー', '#ff9f0a'], hospital: ['病院', '#ff3b30'], mall: ['百貨店', '#0a84ff'] };
const JP_NEON = { 'jp-izakaya': ['居酒屋', '#ff4d4d', 'flicker'], 'jp-ramen': ['ラーメン', '#ffd23f', 'flicker'], 'jp-sushi': ['寿司', '#ff9f0a', 'flicker'], 'jp-arcade': ['GAME', '#b6ff00', 'scroll'], 'jp-pachinko': ['PACHINKO', '#ff4fd8', 'flicker'], 'jp-capsule': ['HOTEL', '#9b5cff', 'cycle'], 'jp-konbini': ['24H', '#2bffb8', 'flicker'] };
const CY_SIGNS = { 'cy-bar': ['BAR', '#ff2fb0', 'flicker'], 'cy-ripper': ['RIPPER', '#00e5ff', 'flicker'], 'cy-capsule': ['CAPSULAS', '#9b5cff', 'cycle'], 'cy-arcade': ['ARCADE', '#b6ff00', 'scroll'], 'cy-noodle': ['NOODLES', '#ffd23f', 'flicker'], 'cy-konbini': ['OPEN 24H', '#2bffb8', 'scroll'], nightclub: ['CLUB', '#ff2fb0', 'cycle'], pharmacy: ['CLINICA', '#2bffb8', 'flicker'], hospital: ['CLINICA', '#2bffb8', 'flicker'], shop: ['CROMO', '#ff4d4d', 'flicker'], market: ['MERCADO', '#ffd23f', 'scroll'], apartment: ['HOTEL', '#9b5cff', 'cycle'] };
const CY_EXTRA = [['電脳', '#00e5ff', 'flicker'], ['ネオン', '#ff2fb0', 'cycle'], ['SAKE', '#ffd23f', 'flicker'], ['DRONES', '#b6ff00', 'scroll'], ['NEO-TOKYO', '#9b5cff', 'cycle']];

// ------------------------------------------------------------------ TÓQUIO: camada de rua e praças
/** Caixas dos objetos com colisão já postos no térreo (bancos/mesinhas das lojas) entram na ocupação da rua. */
function occupyProps(ctx) {
  for (const e of ctx.ents) {
    if (e.kind !== 'prop' || (e.level ?? 0) !== 0 || !e.position) continue;
    const key = String(e.primitive || '').replace(/^pack:/, '');
    if (!PACK[key] || PACK[key][4] === 'none') continue;
    ctx.occ.push(itemBox(key, e.position[0], e.position[2], e.rotation?.[1] || 0, 0.05));
  }
}
// V8 (Tóquio vivo, passo 4): garante no mapa uma estação com pátio (plataforma e trilho atrás da estação) e um salão
// de pachinko. Quase sempre a estação normal não tem pátio livre (quadras cheias), e quase não há quadra vazia; por isso
// a primeira quadra VAZIA ou de PARQUE com espaço vira o prédio que falta, com a frente para a rua (lado sul) e o pátio
// livre atrás. Chamado pelo gancho de parque (tokyoPark) e pelo de quadra vazia; devolve true quando usou a quadra.
function tokyoFallback(b, ctx) {
  const { built, ents, o, night } = ctx;
  if (ctx.tkNeed === undefined) {
    ctx.tkNeed = [];
    if (!built.some(p => p.it.kind === 'jp-station' && p.rect && stationYard(p, ctx))) ctx.tkNeed.push({ kind: 'jp-station', W: 16.5, D: 12, back: 7.0 });
    if (!built.some(p => p.it.kind === 'jp-pachinko')) ctx.tkNeed.push({ kind: 'jp-pachinko', W: 12, D: 12, back: 0 });
  }
  const k = ctx.tkNeed[0];
  if (!k) return false;
  const I = b.inner, bw = I.x1 - I.x0, bd = I.z1 - I.z0;
  if (bw < k.W + 4 || bd < k.D + 0.4 + k.back + 1) return false;
  const cx = (I.x0 + I.x1) / 2, cz = I.z1 - 0.4 - k.D / 2;
  const seed = `${o.seed}-fb-${k.kind}`;
  const res = EXTRA_BUILDINGS[k.kind]({ style: 'modern', seed, size: 'medium', origin: [r3(cx), r3(cz)], rotation: 0, baseY: 0, furnish: true, lights: true, night, theme: 'tokyo' });
  ents.push(...res.entities);
  const rect = { x0: cx - k.W / 2, x1: cx + k.W / 2, z0: cz - k.D / 2, z1: cz + k.D / 2 };
  (b.used ||= []).push(rect);
  built.push({ it: { kind: k.kind, k: 'fb', seed, W: k.W, D: k.D, size: 'medium' }, rect, side: 'S', rot: 0, baseY: 0, blk: b, res, cx, cz });
  ctx.tkNeed.shift();
  return true;
}
/** Quadra vazia (sem tipo): o mesmo recurso do parque (tokyoFallback); sem ele o gerador põe estacionamento ou árvores. */
function tokyoVacant(b, ctx) { return tokyoFallback(b, ctx); }
function tokyoStreet(ctx) {
  const { ents, R, F, segs, built, o } = ctx;
  occupyProps(ctx);
  // faixas de pedestres em todos os braços de cada cruzamento. V7 (V4, 3): uma entidade por quadra de 60 m com
  // todas as faixas dela (params.list, ver assetsAsia.js 'crosswalk'): antes eram ~100 objetos = ~100 desenhos
  const cwCells = new Map();
  const cwAdd = (x, z, ry, w, d) => {
    const cx = Math.floor(x / 60) * 60 + 30, cz = Math.floor(z / 60) * 60 + 30, k = cx + ',' + cz;
    if (!cwCells.has(k)) cwCells.set(k, { cx, cz, list: [] });
    cwCells.get(k).list.push([r3(x - cx), r3(z - cz), r3(ry), w, d]);
  };
  for (const c of crossings(segs)) {
    if (c.S) cwAdd(c.x, c.z + c.wz / 2 + 1.5, Math.PI / 2, 2.4, r3(c.wx - 0.8));
    if (c.N) cwAdd(c.x, c.z - c.wz / 2 - 1.5, Math.PI / 2, 2.4, r3(c.wx - 0.8));
    if (c.E) cwAdd(c.x + c.wx / 2 + 1.5, c.z, 0, 2.4, r3(c.wz - 0.8));
    if (c.W) cwAdd(c.x - c.wx / 2 - 1.5, c.z, 0, 2.4, r3(c.wz - 0.8));
  }
  for (const { cx, cz, list } of cwCells.values()) item(ents, 'crosswalk', cx, 0.06, cz, 0, { params: { list } });
  // V7 (V2): estátuas e gatos nas esquinas dos cruzamentos (guardiões de pedra e gatos sentados na calçada)
  for (const c of crossings(segs)) {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      if (!R.chance(0.3)) continue;
      const x = c.x + sx * (c.wx / 2 + 1.1), z = c.z + sz * (c.wz / 2 + 1.1);
      put(ctx, R.chance(0.5) ? 'cat-jp' : R.pick(['tanuki-stone', 'kitsune-stone']), x, 0.06, z, R.range(0, 6.28), { params: { seed: R.int(0, 3) } }, 0.05);
    }
  }
  // postes com transformador e fios ao longo das ruas (um lado de cada rua horizontal)
  const zs = segs.filter(s => s.axis === 'z');
  for (const s of segs.filter(q => q.axis === 'x' && !q.river)) {
    const z = s.c + s.w / 2 + 0.55;
    const ok = [];
    for (let x = s.a + 5; x < s.b - 4; x += 12) {
      if (zs.some(q => Math.abs(x - q.c) < q.w / 2 + 3)) continue;
      if (!put(ctx, 'utility-pole', x, 0.06, z, 0, {}, 0.05)) continue;
      ok.push(x);
    }
    for (let i = 0; i + 1 < ok.length; i++) { const L = ok[i + 1] - ok[i]; if (L < 26) item(ents, 'power-wires', ok[i], 0.06, z, Math.PI / 2, { params: { l: r3(L), sag: 0.7, n: 3, y: 8.4 } }); }
  }
  // fachadas: letreiro vertical, máquina de bebidas, lanternas, bicicletas
  let bikes = 0;
  for (const p of built) {
    const K = CITY_KINDS[p.it.kind];
    if (K.house) continue;
    const face = FACE[p.side];
    const sg = JP_SIGNS[p.it.kind] || JP_SIGNS.shop;
    const [sx, sz] = facadeAt(p, R.chance(0.5) ? 0.06 : 0.94, 0.3);
    item(ents, 'jp-sign', sx, p.baseY, sz, face, { params: { text: sg[0], color: sg[1], y: 3.3 } });
    // letreiro luminoso em cima da porta (texto/cor fixos por tipo: material compartilhado)
    if (JP_NEON[p.it.kind]) { const [nx, nz] = facadeAt(p, 0.5, 0.28); const n = JP_NEON[p.it.kind]; item(ents, 'neon-anim', nx, p.baseY, nz, face, { params: { text: n[0], color: n[1], mode: n[2], w: 2.6, y: 3.1 } }); }
    const u = R.chance(0.5) ? 0.14 : 0.86;
    const [vx, vz] = facadeAt(p, u, 0.55);
    if (R.chance(0.6)) put(ctx, 'vending-jp', vx, p.baseY, vz, face, { name: 'Máquina de bebidas', extra: { interact: { type: 'shop', state: 'closed', shop: VEND_SHOP(R) } }, params: { color: R.pick(['#e8edf2', '#d62828', '#1d3557', '#e8edf2']) } }, 0.05);
    if (p.it.kind === 'jp-izakaya' || p.it.kind === 'jp-ramen') for (const du of [0.38, 0.62]) { const [lx, lz] = facadeAt(p, du, 0.25); item(ents, 'chochin', lx, p.baseY, lz, face, { params: { text: p.it.kind === 'jp-ramen' ? '麺' : '酒', y: 2.5 } }); }
    // V8: bicicletas estacionadas numa peça só (bike-rack, 3 a 5 bicicletas por suporte); antes eram veículos soltos
    if (bikes < 6 && R.chance(0.3)) { const [bx, bz] = facadeAt(p, u < 0.5 ? 0.3 : 0.7, 1.2); if (put(ctx, 'bike-rack', bx, p.baseY, bz, face, { params: { n: R.int(3, 5) } }, 0.05)) bikes++; }
    if (R.chance(0.3)) { const [tx, tz] = facadeAt(p, R.chance(0.5) ? 0.02 : 0.98, 0.7); put(ctx, R.pick(['trash-bags', 'mailbox-jp', 'potted-plant']), tx, p.baseY, tz, face, {}, 0.05); }
    // V7 (bloco 3): tanuki/kitsune de pedra e gatos nas fachadas (pouca chance: decoração de rua)
    // V7 (V2): mais chance (portas de izakaya, lámen e lojas da rua: estátua ou gato sentado ao lado da porta)
    if (R.chance(0.3)) { const [tx, tz] = facadeAt(p, R.chance(0.5) ? 0.04 : 0.96, 0.9); put(ctx, R.chance(0.5) ? 'tanuki-stone' : 'kitsune-stone', tx, p.baseY, tz, face, {}, 0.05); }
    if (R.chance(0.35)) { const [cx, cz] = facadeAt(p, R.chance(0.5) ? 0.1 : 0.9, 1.4); put(ctx, 'cat-jp', cx, p.baseY, cz, face, { params: { seed: R.int(0, 3) } }, 0.05); }
  }
  // V7 (V4, 1): becos entre prédios (letreiros verticais, chōchin, fios, santuário raro), poças e semáforos
  tokyoAlleys(ctx, put);
  tokyoRoadExtras(ctx, put);
  tokyoTrafficLights(ctx, put);
  // V8 (Tóquio vivo, passo 3): corvos nos postes, tampas de bueiro com vapor, hokora, pachinko e trem parado
  tokyoLife(ctx, put, facadeAt, FACE);
  // V8 (J-C): Torre de Tóquio e coroa de arranha-céus de vidro no fundo, viaduto de trem elevado (RNG próprio: o resto do mapa não muda)
  ctx.jcSky = tokyoSkyline(ctx); ctx.jcVia = tokyoViaduct(ctx);
  // carrinhos de lámen (yatai) com vendedor e clientes sentados conversando
  const nY = [1, 2, 3][ctx.si];
  for (let k = 0, t = 0; k < nY && t < 40; t++) {
    const s = R.pick(segs.filter(q => q.axis === 'x' && !q.river));
    if (!s) break;
    const x = R.range(s.a + 8, s.b - 8), z = s.c - s.w / 2 - 1.9;
    if (zs.some(q => Math.abs(x - q.c) < q.w / 2 + 4)) continue;
    if (ctx.occ.some(q => overlap(box(x, z, 2.2), q))) continue;
    ctx.occ.push(box(x, z, 2.4));
    const shop = { kind: 'restaurant', name: 'Yatai de lámen', style: 'modern', items: [it('ramen', 'Lámen shoyu', '🍜', 8, 'Comida', { spawn: 'food-ramen' }), it('gyoza', 'Gyoza', '🥟', 5, 'Comida'), it('cerveja', 'Cerveja', '🍺', 5, 'Bebidas', { spawn: 'food-beer' })] };
    item(ents, 'ramen-yatai', x, 0.06, z, Math.PI, { name: 'Carrinho de lámen', extra: { interact: { type: 'shop', state: 'closed', shop } } });
    // V8: cozinheiro na chapa (svc_grill) e clientes sentados comendo, bebendo ou lendo (svc_eat etc.). Sem F.talk:
    // a conversa tira a animação de serviço (ela só age com o NPC parado e sem atividade social).
    F.add(x, 0.06, z + 1.0, { role: 'cook', name: `${F.first(false)} (yatai)`, show: true, facing: -Math.PI / 2, extra: { shop } });
    for (const dx of [-0.6, 0, 0.6]) { const st = item(ents, 'stool', x + dx, 0.06, z - 1.15, 0, {}); /* virado para o yatai */ if (R.chance(0.7)) F.sit(st, { role: 'customer', name: `${F.first(R.chance(0.5))} (cliente)` }); }
    k++;
  }
  // casas com telha japonesa (kawara)
  for (const e of ents) if (e.primitive === 'roof' && e.params?.style !== 'flat' && R.chance(0.75)) e.params = { ...e.params, material: 'roof-kawara' };
  // ar mais "Tóquio": os postes da cidade com luz um pouco mais fria
  for (const e of ents) if (e.kind === 'light' && e.name === 'Poste') e.kelvin = 4300;
  // V8 (P10): placas de rua com nome japonês nas esquinas (por último: RNG próprio, a ocupação das demais peças não muda)
  ctx.jcSigns = tokyoStreetSigns(ctx, put);
  void o;
}
/** Praça de bairro com santuário: torii na entrada, lanternas de pedra, cerejeiras no lugar de parte das árvores. */
function tokyoPark(b, ctx) {
  const { ents, ops, R, F, night, o } = ctx;
  if (tokyoFallback(b, ctx)) return true; // V8 (passo 4): o parque dá lugar à estação ou ao pachinko que faltam
  const I = b.inner, cx = (I.x0 + I.x1) / 2;
  const i0 = ents.length;
  buildPark(I, ents, ops, R, F, { night, lights: o.lights, season: o.season, lake: R.chance(0.6) });
  for (let i = i0; i < ents.length; i++) {
    const e = ents[i];
    if (e.primitive === 'tree' && R.chance(0.65)) ents[i] = createEntity('prop', { name: 'Cerejeira', primitive: 'tree', params: (sd => ({ species: 'sakura', season: 'spring', height: 4.4 + (sd % 5) * 0.5, seed: sd * 131, wind: 0.6 }))(R.int(1, 99)), position: e.position, rotation: e.rotation, scale: [1, 1, 1], collider: 'markers', noCompanions: true });
  }
  // santuário: torii na borda sul (no caminho), lanternas, ofertório
  const tz = I.z1 - 1.4;
  item(ents, 'torii', cx, 0, tz, 0, { collider: 'markers', params: { w: 3.4, h: 3.8 } });
  for (const s of [-1, 1]) item(ents, 'stone-lantern', cx + s * 2.6, 0, tz - 1.6, 0, {});
  const hx = cx + R.pick([-1, 1]) * Math.min(8, (I.x1 - I.x0) * 0.3), hz = I.z0 + 3.2;
  if (!ents.slice(i0).some(e => e.position && Math.abs(e.position[0] - hx) < 2.2 && Math.abs(e.position[2] - hz) < 2.2)) {
    item(ents, 'altar', hx, 0, hz, 0, { name: 'Ofertório do santuário' });
  }
  return true;
}

// ------------------------------------------------------------------ CYBERPUNK: camada de rua, mercado noturno, torres
/** Ganchos de telhado/escada de um prédio (cyberRoofs). fireOf marca os prédios com escada de incêndio colocada. */
function roofHooks(ctx, built, p, fireOf) {
  return {
    item: (id, x, y, z, rot, o) => item(ctx.ents, id, x, y, z, rot, o),
    put: (id, x, y, z, rot, o, pad) => { const e = put(ctx, id, x, y, z, rot, o, pad); if (e && id === 'cy-fire-escape') fireOf.add(p); return e; },
    fits: (id, x, z, rot, pad) => globalThis.__cyNoWalk || !built.some(q => q !== p && q.rect && overlap(itemBox(id, x, z, rot, pad), q.rect)),
  };
}
function cyberStreet(ctx) {
  const { ents, R, F, segs, built, total } = ctx;
  occupyProps(ctx);
  // V7 (U): janelas dos prédios do cyberpunk acesas (vidro emissivo com cores neon), em todas as construções
  // V8 (J-C, A5): só ~30% das janelas acesas (sorteio por posição: sem consumir o RNG do mapa); as outras ficam de vidro escuro refletivo
  for (const e of ents) if (e.kind === 'window') { const a = e.a || [0, 0]; let h = (Math.round(a[0] * 8) * 73856093) ^ (Math.round(a[1] * 8) * 19349663) ^ ((e.level ?? 0) * 83492791) ^ (Math.round((e.bottom || 0) * 4) * 668265263); h = (h ^ (h >>> 13)) >>> 0; e.lit = h % 1000 < 300; }
  const cross = crossings(segs);
  // neon nas fachadas (acima da porta e na quina), ar-condicionado
  const maxD = cyMaxDist(ctx);
  const fireOf = new Set(); // Cyber 9: prédios que receberam escada de incêndio
  for (const p of built) {
    const K = CITY_KINDS[p.it.kind];
    const face = FACE[p.side];
    const sg = CY_SIGNS[p.it.kind] || (K.house ? CY_SIGNS.apartment : CY_SIGNS.shop);
    // V7 (Z, item 2 bairros): cor das fachadas e do neon vêm da região da quadra (texto e modo do letreiro seguem o tipo)
    const pal = CY_DISTRICT[p.blk?.region || cyberRegion(p.blk, maxD)];
    const sc = R.pick(pal.neon);
    if (p.res?.entities) { const wc = R.pick(pal.wall); for (const e of p.res.entities) if (e.kind === 'wall' && /externa/.test(e.name || '')) e.color = wc; }
    const [sx, sz] = facadeAt(p, 0.5, 0.3);
    // V7 (U3, 4): letreiro animado só na loja (térreo); prédio de moradia já tem o letreiro estático da fachada (menos objetos animados)
    if (p.it.kind !== 'nightclub' && !K.house) item(ents, 'neon-anim', sx, p.baseY, sz, face, { params: { text: sg[0], color: sc, mode: sg[2], w: 3.2, y: 3.5 } }); // a boate já tem o dela
    // V7 (U): fachada cyberpunk (pele de janelas acesas, letreiro vertical, LED, neon no topo e brilho de cor no chão):
    // uma árvore por prédio, sem luz real. Altura = andares do prédio; a pele cobre só os andares de cima.
    const r0 = p.rect, fw = (p.side === 'S' || p.side === 'N') ? r0.x1 - r0.x0 : r0.z1 - r0.z0;
    const [fx, fz] = facadeAt(p, 0.5, 0);
    // collider 'none': a pele é decoração na parede (antes, o colisor padrão 'box' de 0,8 m bloqueava a calçada e a escada)
    item(ents, 'cyber-facade', fx, p.baseY, fz, face, { collider: 'none', params: { w: r3(Math.min(fw, 60) - 0.6), h: r3(Math.max(1, p.it.floors || 1) * 3), base: p.baseY, neon: sc, glow: 4 } });
    if (R.chance(0.6)) { const ex = R.pick(CY_EXTRA); const [ex2, ez2] = facadeAt(p, R.chance(0.5) ? 0.12 : 0.88, 0.3); item(ents, 'neon-anim', ex2, p.baseY, ez2, face, { params: { text: ex[0], color: ex[1], mode: ex[2], w: 2.2, y: 4.6 + (p.it.kind === 'apartment' ? 6 : 0) } }); }
    if (R.chance(0.5)) { const [ax, az] = facadeAt(p, R.range(0.2, 0.8), 0.2); item(ents, 'ac-unit', ax, p.baseY + 3.1, az, face, { collider: 'none' }); }
    if (!K.house && R.chance(0.5)) { const [vx, vz] = facadeAt(p, R.chance(0.5) ? 0.1 : 0.9, 0.55); put(ctx, 'vending-jp', vx, p.baseY, vz, face, { name: 'Máquina de bebidas', extra: { interact: { type: 'shop', state: 'closed', shop: VEND_SHOP(R) } }, params: { color: R.pick(['#15161c', '#2b1d3a']) } }, 0.05); }
    if (R.chance(0.4)) { const [tx, tz] = facadeAt(p, R.chance(0.5) ? 0.02 : 0.98, 0.9); put(ctx, R.pick(['dumpster', 'trash-bags', 'plastic-crate']), tx, p.baseY, tz, face, {}, 0.05); }
    // V7 (U, 1 e 3): telhados (caixa d'água, antena, parabólica, horta, letreiro, heliponto) e escada de incêndio
    // Cyber 8: fits() = a caixa do item não encosta em outro prédio (a escada de incêndio ficava entre dois prédios a ~1,5 m)
    if (!K.house || K.house === 'apartment') cyberRoofs(p, !!K.house, roofHooks(ctx, built, p, fireOf));
  }
  // Cyber 9: garantia por construção: mapa grande/médio tem pelo menos 2 escadas de incêndio. Se o sorteio de cada
  // prédio não deu, a escada vai para os prédios mais altos (maior telhado primeiro; ordem fixa do mapa), sem sorteio.
  const want = { medium: 2, large: 2 }[ctx.o?.size] ?? 0;
  if (want && !globalThis.__cyNoWalk && fireOf.size < want) {
    const topOf = p => p.res?.entities?.find(e => e.roof && e.footprint && Number.isFinite(e.footprint.top))?.footprint.top ?? 0;
    const cand = built.filter(p => !fireOf.has(p) && p.rect && p.res && (!CITY_KINDS[p.it.kind].house || CITY_KINDS[p.it.kind].house === 'apartment'))
      .sort((a, b) => topOf(b) - topOf(a));
    for (const p of cand) {
      if (fireOf.size >= want) break;
      // a face do prédio tenta a própria primeiro e depois as outras (cópia rasa só com o lado trocado; o hook usa o prédio real)
      for (const side of [p.side, 'S', 'N', 'E', 'W']) {
        if (fireOf.has(p)) break;
        cyberRoofs({ ...p, side }, !!CITY_KINDS[p.it.kind].house, roofHooks(ctx, built, p, fireOf), { fireOnly: true, force: true });
      }
    }
  }
  // hologramas nas esquinas, vapor e poças nas ruas, drones no alto, fios atravessando
  cross.forEach((c, k) => {
    if (k % 2 === 0) { const x = c.x + (c.wx / 2 + 1.2) * (k % 4 ? 1 : -1), z = c.z + c.wz / 2 + 1.2; put(ctx, 'hologram', x, 0.06, z, 0, { params: { kind: k % 3, h: r3(R.range(2.4, 3.6)) } }, 0.1); }
    if (R.chance(0.5)) item(ents, 'drone', c.x + R.range(-3, 3), 0.06, c.z + R.range(-3, 3), 0, { params: { y: r3(R.range(5, 9)) } });
  });
  for (const s of segs.filter(q => !q.river)) {
    const len = s.b - s.a;
    for (let k = 0; k < Math.max(1, Math.round(len / 30)); k++) { // V7 (U, 2): menos poças (cada uma é uma malha)
      const u = s.a + R.range(0.05, 0.95) * len, off = R.range(-s.w / 2 + 1, s.w / 2 - 1);
      const [x, z] = s.axis === 'x' ? [u, s.c + off] : [s.c + off, u];
      item(ents, 'puddle', x, 0.07, z, R.range(0, 6.28), { params: { s: r3(R.range(1.4, 3.4)) } });
    }
    /* V7 (U, 2): vapor raro (emissor de fumaça pesa) */ if (R.chance(0.2)) { const u = s.a + R.range(0.2, 0.8) * len; const [x, z] = s.axis === 'x' ? [u, s.c + R.range(-1.5, 1.5)] : [s.c + R.range(-1.5, 1.5), u]; if (!ctx.occ.some(q => overlap(box(x, z, 0.6), q))) { item(ents, 'steam-vent', x, 0.06, z, 0, {}); ents.push(createEntity('emitter', { name: 'Vapor', effect: 'smoke', position: [r3(x), 0.1, r3(z)], size: [0.6, 2.2, 0.6], intensity: 0.35, color: '#b8b8c8', level: 0 })); } }
    if (s.axis === 'x') for (let x = s.a + 10; x < s.b - 6; x += R.range(16, 26)) item(ents, 'power-wires', x, 0.06, s.c - s.w / 2 - 0.5, 0, { params: { l: r3(s.w + 1), sag: 1.2, n: 4, y: r3(R.range(6.5, 8.5)), color: '#0a0a0a' } });
  }
  // barracas de rua nas calçadas (vendedor + freguês conversando)
  const zs = segs.filter(s => s.axis === 'z');
  for (let k = 0, t = 0; k < [2, 4, 6][ctx.si] && t < 60; t++) {
    const s = R.pick(segs.filter(q => q.axis === 'x' && !q.river));
    if (!s) break;
    const sd = R.chance(0.5) ? 1 : -1, x = R.range(s.a + 6, s.b - 6), z = s.c + sd * (s.w / 2 + 1.3);
    if (zs.some(q => Math.abs(x - q.c) < q.w / 2 + 3) || ctx.occ.some(q => overlap(box(x, z, 1.8), q))) continue;
    ctx.occ.push(box(x, z, 2));
    const shop = { kind: 'restaurant', name: 'Barraca de rua', style: 'modern', items: [it('esp', 'Espetinho sintético', '🍢', 4, 'Comida', { spawn: 'food-churrasco' }), it('nood', 'Noodles', '🍜', 6, 'Comida', { spawn: 'food-ramen' }), it('ener', 'Energético', '⚡', 3, 'Bebidas', { spawn: 'food-water' })] };
    const rot = sd > 0 ? Math.PI : 0;
    item(ents, 'street-stall', x, 0.06, z, rot, { name: 'Barraca de rua', extra: { interact: { type: 'shop', state: 'closed', shop } }, params: { color: R.pick(NEONS) } });
    const v = F.add(x, 0.06, z + sd * 0.95, { role: 'vendor', name: `${F.first(R.chance(0.5))} (barraca)`, show: true, facing: Math.atan2(-sd, 0), extra: { shop } });
    const c = R.chance(0.7) ? F.add(x + R.range(-0.5, 0.5), 0.06, z - sd * 1.15, { role: 'customer', name: `${F.first(R.chance(0.5))} (cliente)` }) : null;
    if (v && c) F.talk([v, c]);
    k++;
  }
  // V7 (Cyber 7, 2): passarelas elevadas sobre as ruas (2 a 4), com escada sólida nas duas pontas (cyberBlocks.js)
  emitWalkways(ctx, (id, x, y, z, rot, o) => item(ents, id, x, y, z, rot, o)); // plano feito antes do preenchimento (cyberFillBlock)
  // V7 (U-atmosfera): atmosfera da cidade (holos, telões, letreiros suspensos, blimps, drones, chaminés)
  cyberAtmosStreet(ctx, { put, item, facadeAt, FACE, crossings });
  // postes com luz neon colorida (troca a cor das luzes da cidade; poucas)
  let n = 0;
  for (const e of ents) if (e.kind === 'light' && e.name === 'Poste') { e.useKelvin = false; e.color = NEONS[n++ % NEONS.length]; e.intensity = 5; }
  // skyline: arranha-céus de fundo em volta da cidade (fora da área de jogo)
  const ring = Math.max(total.x, total.z) / 2 + 26;
  for (let k = 0; k < [10, 14, 18][ctx.si]; k++) {
    const a = (k / [10, 14, 18][ctx.si]) * Math.PI * 2 + R.range(-0.12, 0.12), rr = ring + R.range(0, 14);
    const tx = Math.cos(a) * rr, tz = Math.sin(a) * rr;
    // V7 (U, 1): mapa retangular: o anel pode cair dentro da caixa do mapa (não pode sobrepor quadras)
    if (Math.abs(tx) < total.x / 2 + 12 && Math.abs(tz) < total.z / 2 + 12) continue;
    item(ents, 'cyber-tower', tx, 0, tz, 0, { params: { w: r3(R.range(12, 18)), d: r3(R.range(12, 18)), h: r3(R.range(55, 120)), sil: R.pick(['slab', 'setback', 'twin', 'spire']), pad: R.chance(0.3), dmg: R.chance(0.12), neon: R.pick(NEONS) } });
  }
}
/** Praça vira mercado noturno: fileiras de barracas com vendedores e fregueses, holograma no meio, luz colorida. */
function cyberMarket(b, ctx) {
  const { ents, R, F, o } = ctx;
  const I = b.inner, cx = (I.x0 + I.x1) / 2, cz = (I.z0 + I.z1) / 2;
  // Cyber 8: a praça é preenchida ANTES do plano das passarelas (que normalmente sai na 1ª quadra de lote): planeja
  // aqui para as escadas das passarelas entrarem em ctx.occ e as barracas não ficarem em cima delas (teste v7z_cyber_walk).
  walkPlanFor(ctx, { segs: ctx.segs, blocks: ctx.blocks, built: ctx.built, seedKey: ctx.o?.seed });
  floor(ents, 'Pátio do mercado', cx, 0.065, cz, I.x1 - I.x0, I.z1 - I.z0, 'concrete', { t: 0.06, color: '#4a4c56' });
  item(ents, 'hologram', cx, 0.07, cz, 0, { params: { kind: R.int(0, 2), h: 4.2 } });
  const GOODS = [['Espetinhos', '🍢', 'food-churrasco'], ['Noodles', '🍜', 'food-ramen'], ['Peças e chips', '💾', null], ['Roupas neon', '🧥', null], ['Bebidas', '🥤', 'food-water'], ['Implantes usados', '🦾', null]];
  const people = [];
  let k = 0;
  for (let z = I.z0 + 4; z < I.z1 - 3; z += 6) for (let x = I.x0 + 4; x < I.x1 - 3; x += 5.5) {
    if (Math.hypot(x - cx, z - cz) < 4) continue;
    // Cyber 8: barraca não entra em caixa ocupada (passarela, escada de incêndio, prop da rua já posto)
    const sbox = { x0: x - 1.3, x1: x + 1.3, z0: z - 1.3, z1: z + 1.3 };
    if (!globalThis.__cyNoWalk && (ctx.occ || []).some(q => overlap(sbox, q))) continue;
    const g = GOODS[k++ % GOODS.length];
    const shop = { kind: g[2] ? 'restaurant' : 'general', name: `Barraca: ${g[0]}`, style: 'modern', items: [it('a' + k, g[0], g[1], R.int(3, 40), 'Mercado', g[2] ? { spawn: g[2] } : {})] };
    item(ents, 'street-stall', x, 0.07, z, 0, { name: `Barraca: ${g[0]}`, extra: { interact: { type: 'shop', state: 'closed', shop } }, params: { color: R.pick(NEONS) } });
    const v = F.add(x, 0.07, z - 0.95, { role: 'vendor', name: `${F.first(R.chance(0.5))} (feirante)`, show: true, facing: Math.PI / 2, extra: { shop } });
    if (R.chance(0.6)) { const c = F.add(x + R.range(-0.4, 0.4), 0.07, z + 1.15, { role: 'customer', name: `${F.first(R.chance(0.5))} (cliente)` }); if (v && c) { F.talk([v, c]); people.push(c); } }
  }
  for (let g = 0; g < 2 && !F.full; g++) { const x = cx + R.range(-6, 6), z = cz + R.pick([-1, 1]) * 4.5; F.talk([F.add(x - 0.5, 0.07, z, { role: 'citizen' }), F.add(x + 0.5, 0.07, z, { role: 'citizen' })]); }
  if (o.lights !== false) for (const [dx, dz] of [[-0.25, -0.25], [0.25, 0.25]]) light(ents, cx + dx * (I.x1 - I.x0), 4.5, cz + dz * (I.z1 - I.z0), { color: R.pick(NEONS), intensity: 6, distance: 14, name: 'Neon do mercado', animation: 'flicker', animStrength: 0.2 });
  item(ents, 'power-wires', I.x0 + 1, 0.07, cz, Math.PI / 2, { params: { l: r3(I.x1 - I.x0 - 2), sag: 1.4, n: 5, y: 5.5, color: '#0a0a0a' } });
  return true;
}
/** Quadra vazia vira arranha-céu (não dá para entrar; dá densidade vertical) com praça seca e holograma. */
function cyberTower(b, ctx) {
  const { ents, R } = ctx;
  const I = b.inner, cx = (I.x0 + I.x1) / 2, cz = (I.z0 + I.z1) / 2;
  // V7 (Z, item 2 bairros): nas bordas a quadra vazia fica para o prédio de região (cyberBlocks.js, fase 0): sem torre central
  if (!globalThis.__cyNoEdge && ['docks', 'industrial', 'favela', 'ruins'].includes(cyberRegion(b, cyMaxDist(ctx)))) return true; // __cyNoEdge: A/B
  // V7 (U, 1): a torre reserva só o seu lote; o resto da quadra é preenchido por cyberBlocks.js (sem praça cinza inteira)
  const w = clamp((I.x1 - I.x0) * 0.5, 10, 16), d = clamp((I.z1 - I.z0) * 0.5, 10, 16);
  b.used.push({ x0: cx - w / 2 - 1, x1: cx + w / 2 + 1, z0: cz - d / 2 - 1, z1: cz + d / 2 + 1 });
  // V7 (U, 2): zonas — centro = corporativo (torres altas, espiras, helipad); meio = misto; borda = industrial/destruído
  // V7 (Z, item 2 bairros): a mesma região da quadra (cyberRegion) manda na altura e no perfil; antes era outra conta de distância
  const P = CY_TOWER[cyberRegion(b, cyMaxDist(ctx))];
  // V7 (Z, item 2 bairros): a torre usa a cor da fachada e o neon do bairro (uma cor de fachada por bairro: material compartilhado)
  const D = CY_DISTRICT[cyberRegion(b, cyMaxDist(ctx))];
  // V8 (J-C, A5): parte das quadras do centro e do anel do meio vira megaestrutura brutalista (favela vertical + torre corporativa por cima).
  // RNG próprio por quadra; teto por mapa em ctx.jcMega (dividido com os lotes de favela de cyberBlocks.js).
  const reg = cyberRegion(b, cyMaxDist(ctx)), Gm = makeRng(`jc-mega-${ctx.o?.seed}-${b.i},${b.j}`), mw = clamp((I.x1 - I.x0) * 0.62, 16, 24), md = clamp((I.z1 - I.z0) * 0.62, 16, 24);
  if (!globalThis.__cyNoMega && (reg === 'neon' || reg === 'corp') && (ctx.jcMega || 0) < ([1, 3, 5][ctx.si] ?? 2) && Gm.chance(reg === 'neon' ? 0.5 : 0.18) && I.x1 - I.x0 > mw + 2 && I.z1 - I.z0 > md + 2) {
    b.used.pop(); b.used.push({ x0: cx - mw / 2 - 1, x1: cx + mw / 2 + 1, z0: cz - md / 2 - 1, z1: cz + md / 2 + 1 });
    ctx.jcMega = (ctx.jcMega || 0) + 1;
    item(ents, 'cy-mega', cx, 0.06, cz, 0, { name: 'Megaestrutura', params: { w: r3(mw), d: r3(md), h: r3(reg === 'corp' ? Gm.range(100, 140) : Gm.range(72, 112)), neon: Gm.pick(D.neon), seed: Gm.int(1, 9999), wall: D.wall[0] } });
    return true;
  }
  item(ents, 'cyber-tower', cx, 0.06, cz, 0, { name: 'Arranha-céu', params: { w: r3(w), d: r3(d), h: r3(R.range(P.h[0], P.h[1])), sil: R.pick(P.sil), pad: R.chance(P.pad), dmg: R.chance(P.dmg), neon: R.pick(D.neon), wall: D.wall[0] } });
  return true;
}
// V7 (Z, item 2 bairros): cada região tem altura/perfil das torres, cor das fachadas e paleta de neon próprias.
// Corporativo (centro): azul e branco, torres altas e esbeltas. Entretenimento (anel do meio): magenta/ciano/amarelo.
// Docas: laranja e ferrugem, contêineres. Industrial: cinza com âmbar. Favela: verde-oliva e ocre, barracos. Ruínas: escuro, destruído.
const CY_TOWER = {
  corp: { h: [120, 180], sil: ['setback', 'spire', 'twin'], pad: 0.5, dmg: 0.02 },
  neon: { h: [70, 120], sil: ['slab', 'twin', 'setback'], pad: 0.25, dmg: 0.05 },
  docks: { h: [30, 70], sil: ['slab', 'slab', 'setback'], pad: 0, dmg: 0.25 },
  industrial: { h: [30, 70], sil: ['slab', 'setback'], pad: 0, dmg: 0.3 },
  favela: { h: [14, 36], sil: ['slab', 'setback'], pad: 0, dmg: 0.3 },
  ruins: { h: [12, 40], sil: ['slab'], pad: 0, dmg: 0.6 },
};
export const CY_DISTRICT = {
  corp: { wall: ['#d9e3ef', '#2d5fa6', '#9fb6cf', '#e9eef5'], neon: ['#00d4ff', '#4da6ff', '#e8f4ff', '#2bffb8'] },
  neon: { wall: ['#2b1a3d', '#3b2450', '#4a2a4f', '#24203a'], neon: ['#ff2fb0', '#00e5ff', '#ffd23f', '#9b5cff', '#ff4d9d'] },
  docks: { wall: ['#8a4a22', '#a85a2a', '#6e3b1e', '#7a5a3a'], neon: ['#ff8a1f', '#ffd23f', '#ff5a1f', '#ffb000'] },
  industrial: { wall: ['#4a4d52', '#5a5b5e', '#3c3f44', '#55504a'], neon: ['#ffb000', '#ff7a00', '#ffd23f'] },
  favela: { wall: ['#5f6b3a', '#8a6a2a', '#6a5a3a', '#7a7a4a'], neon: ['#7dff3a', '#ffb000', '#b6ff00', '#ff9a3a'] },
  ruins: { wall: ['#3a3530', '#4a4238', '#2e2b28', '#544a40'], neon: ['#ff2a2a', '#c21f1f', '#ff7a4a'] },
};
const cyMaxDist = ctx => Math.max(1, ...ctx.blocks.map(q => q.dist));

/** V7 (U, 1-2): preenche a área livre de uma quadra (lotes por região e faixas de piso) — build/cyberBlocks.js. */
function cyberFill(b, ctx) {
  const maxDist = Math.max(1, ...ctx.blocks.map(q => q.dist));
  // V7 (Z, item 2 bairros): cor (CY_DISTRICT) e perfil de altura (CY_TOWER) do bairro, por callback (cyberBlocks.js não importa este arquivo)
  return cyberFillBlock(b, ctx, { floor: (...a) => floor(ctx.ents, ...a), item: (id, x, y, z, rot, o) => item(ctx.ents, id, x, y, z, rot, o), district: region => ({ P: CY_DISTRICT[region], T: CY_TOWER[region] }) }, maxDist);
}

/** V7 (Z, item 2 desempenho): poças soltas (pack:puddle) de cada célula de 60 m viram uma malha só (pack:cy-puddles). */
export function mergePuddles(ents, cell = 60) {
  if (globalThis.__cyNoMerge || globalThis.__cyNoPud) return ents; // __cyNoPud: só para o A/B separado das poças
  const out = [], cells = new Map();
  for (const e of ents) {
    if (!(e.kind === 'prop' && e.primitive === 'pack:puddle' && !e.groupId && e.position && Math.abs(e.position[1] - 0.07) < 1e-6 && (e.scale ? e.scale.every(v => v === 1) : true))) { out.push(e); continue; }
    const kx = Math.floor(e.position[0] / cell), kz = Math.floor(e.position[2] / cell), k = kx + ',' + kz;
    if (!cells.has(k)) cells.set(k, { kx, kz, r: [], surf: e.surface || 'water', y: e.position[1] });
    cells.get(k).r.push(r3(e.position[0] - (kx + 0.5) * cell), r3(e.position[2] - (kz + 0.5) * cell), r3(+e.params?.s || 2), r3(e.rotation?.[1] || 0));
  }
  for (const c of cells.values()) {
    const ox = (c.kx + 0.5) * cell, oz = (c.kz + 0.5) * cell;
    out.push(createEntity('prop', { name: 'Poças', primitive: 'pack:cy-puddles', params: { r: c.r }, position: [r3(ox), 0, r3(oz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, surface: c.surf }));
  }
  return out;
}

/**
 * V7 (Z, item 2 desempenho): pisos soltos (ruas, calçadas, pátios de lote; sem groupId, sem rotação) viram uma malha
 * por célula de 60 m e por superfície (cy-floors com cor e altura por retângulo). Retângulos são recortados nas bordas
 * das células: nenhuma malha passa de 60 m (faixa inteira piora o culling). A entidade de piso some; o chão continua
 * sendo malha de superfície (surfaceHeightAt lê o conteúdo da entidade cy-floors). Desligável: window.__cyNoMerge (teste A/B).
 */
const CY_FLOOR_COL = { stone: '#5d6068', concrete: '#4a4d56', asphalt: '#2e3035', planks: '#6b4f33', tiles: '#8a8f98' };
export function mergeLooseFloors(ents, cell = 60) {
  if (globalThis.__cyNoMerge) return ents;
  const out = [], cells = new Map();
  let nIn = 0;
  for (const e of ents) {
    const ok = e.kind === 'prop' && e.primitive === 'floor' && !e.groupId && !e.roof && !(e.rotation?.[1]) && !((e.level ?? 0) > 0) && e.collider === 'none' && e.position && !(e.interact?.type && e.interact.type !== 'none') && (e.scale ? e.scale.every(v => v === 1) : true);
    if (!ok) { out.push(e); continue; }
    nIn++;
    const p = e.params || {}, hw = (+p.w || 1) / 2, hd = (+p.d || 1) / 2, cx = e.position[0], cz = e.position[2], y = e.position[1];
    const surf = e.surface || 'stone', col = p.color || CY_FLOOR_COL[p.material] || CY_FLOOR_COL.concrete;
    const kx0 = Math.floor((cx - hw) / cell), kx1 = Math.floor((cx + hw - 1e-6) / cell), kz0 = Math.floor((cz - hd) / cell), kz1 = Math.floor((cz + hd - 1e-6) / cell);
    for (let kx = kx0; kx <= kx1; kx++) for (let kz = kz0; kz <= kz1; kz++) {
      const x0 = Math.max(cx - hw, kx * cell), x1 = Math.min(cx + hw, (kx + 1) * cell), z0 = Math.max(cz - hd, kz * cell), z1 = Math.min(cz + hd, (kz + 1) * cell);
      if (x1 - x0 < 0.05 || z1 - z0 < 0.05) continue;
      const key = kx + ',' + kz + '|' + surf;
      if (!cells.has(key)) cells.set(key, { kx, kz, surf, rects: [], cols: [] });
      const c = cells.get(key);
      let ci = c.cols.indexOf(col); if (ci < 0) { ci = c.cols.length; c.cols.push(col); }
      c.rects.push([x0, z0, x1, z1, y, ci]);
      if (/Rua|Avenida/.test(e.name || '')) c.street = true; // nome da célula: os testes acham a rua como antes
      if (!c.name) c.name = e.name || 'Pátio';
    }
  }
  if (!nIn) return ents;
  for (const c of cells.values()) {
    const ox = (c.kx + 0.5) * cell, oz = (c.kz + 0.5) * cell;
    const r = []; for (const [x0, z0, x1, z1, y, ci] of c.rects) r.push(r3((x0 + x1) / 2 - ox), r3((z0 + z1) / 2 - oz), r3(x1 - x0), r3(z1 - z0), r3(y), ci);
    out.push(createEntity('prop', { name: c.street ? 'Rua' : c.name || 'Pátio', primitive: 'pack:cy-floors', params: { r, cs: c.cols, t: 0.06, rough: 0.2 }, position: [r3(ox), 0, r3(oz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, surface: c.surf }));
  }
  return out;
}

// ------------------------------------------------------------------ geradores
function genTokyoV6(o, R) {
  const night = o.night ?? R.chance(0.6);
  const res = genCityV5({ ...o, theme: 'japan', night, road: 7.5, auto: AUTO_TOKYO, names: THEME_NAMES.tokyo, hooks: { street: tokyoStreet, park: tokyoPark, vacant: tokyoVacant, fill: tokyoFill } }, R);
  const s = res.scene;
  s.name = 'Tóquio';
  s.environment = { ...s.environment, vista: 'skyline', ambient: night ? 0.8 : 1, fog: { enabled: true, color: night ? '#2c3446' : '#c9d2dc', density: night ? 0.008 : 0.004, height: 4, falloff: 0.3, noise: 0.4 } };
  s.weather = { type: night && R.chance(0.4) ? 'rain' : 'none', intensity: 0.4, ...(night ? { wetGround: 0.6 } : {}) };
  s.background = { color: '#2e3034' };
  res.entities.push(createEntity('note', { name: 'Entrada', title: R.pick(['Shimokitazawa', 'Kōenji', 'Yanaka', 'Sangenjaya', 'Nakano']), text: 'Ruas estreitas, fios cruzando o céu, konbini aberto 24 h e o zumbido das máquinas de bebidas.', icon: '🗼', position: [0, 0, r3(s.bounds.minZ + s.bounds.size - 30)], hidden: false, level: 0 }));
  // V8 (B, item 4): gatos, sacos e fios sem colisor viram conjuntos fundidos por célula (menos entidades e desenhos)
  res.entities = mergeTokyoProps(res.entities);
  return res;
}
function genCyberV6(o, R) {
  // V7 (U, 2): cidade maior — quadras extras (vazias viram arranha-céus por zona)
  const extraBlocks = { small: 0, medium: 14, large: 22 }[o.size] ?? 14;
  const res = genCityV5({ ...o, theme: 'cyber', night: true, road: 10, auto: AUTO_CYBER, names: THEME_NAMES.cyber, extraBlocks, hooks: { street: cyberStreet, park: cyberMarket, vacant: cyberTower, fill: cyberFill } }, R);
  const s = res.scene;
  s.name = 'Cyberpunk';
  // V7 (item 26): grafo de ruas para o tráfego de carros (scene.traffic; sem aleatoriedade, o mapa não muda)
  // W2-D: estações do metrô depois de todo o mapa (não muda o que já foi sorteado)
  res.entities.push(...stationsAfter(res.entities, res.roadSegs, o.seed, { small: 0, medium: 1, large: 2 }[o.size] ?? 1));
  s.traffic = buildCyberGraph(res.roadSegs); delete res.roadSegs;
  // V9 (W3): anéis das calçadas para os pedestres visuais (só números; o servidor ignora; mapas antigos não têm)
  s.traffic.walks = buildCyberWalks(res.blocks); delete res.blocks;
  // V7 (U): névoa magenta mais forte (lit: a névoa de noite fica escura sem isso) e bloom por cena (V8 J-C, A5: limiar 2,0 e força 0,22; antes 0,85 e a força dos Ajustes: os prédios viravam manchas brancas; o néon passa do limiar pelos multiplicadores HDR dos materiais)
  s.environment = { vista: 'skyline', sky: true, skyPreset: 'night', timeOfDay: 23, ambient: 1.05, bloomThreshold: 2.0, bloomStrength: 0.22, fog: { enabled: true, color: '#3b1248', density: 0.009, height: 7, falloff: 0.25, noise: 0.6, lit: 3 },
    // V7 (U-atmosfera2): cor da névoa por quadrante (ciano/magenta/verde/laranja, sem custo extra) e cor da chuva ácida (só tinge a gota)
    cyberAtmos: { zones: true, rainTint: '#b8ff2e' } };
  s.weather = { type: 'rain', intensity: 0.65, wetGround: 1 };
  s.vision = { fogOfWar: true, globalLight: false };
  s.background = { color: '#14121a' };
  res.entities.push(createEntity('note', { name: 'Entrada', title: R.pick(['Distrito 9', 'Kabukichō 2088', 'Setor Néon', 'Baixa Night City']), text: 'Chuva ácida, neon refletindo nas poças, hologramas nas esquinas e drones vigiando de cima.', icon: '🌃', position: [0, 0, r3(s.bounds.minZ + s.bounds.size - 30)], hidden: false, level: 0 }));
  // V7 (Z, item 2): pisos soltos viram malhas por célula de 60 m (depois de tudo que mexe nas entidades)
  res.entities = mergePuddles(mergeLooseFloors(mergeFx(res.entities)));
  return res;
}

registerMapType({ id: 'japan-modern', label: 'Tóquio', icon: '🗼', desc: 'Bairro inteiro de Tóquio: ruas estreitas com faixas de pedestre, postes com fios, konbini com apartamentos em cima, izakaya, lámen, sushi, fliperama, hotel-cápsula, estação de metrô, escola, hospital, casas e prédios com famílias, santuário na praça, máquinas de bebidas, letreiros verticais e gente por toda parte', cat: 'tema', era: 'moderno', layouts: [['grid', 'Quadriculada'], ['avenue', 'Avenida principal'], ['river', 'Cortada por um rio'], ['organic', 'Irregular']], counts: TOKYO_COUNTS }, genTokyoV6);
registerMapType({ id: 'cyberpunk', label: 'Cyberpunk', icon: '🌃', desc: 'Megacidade à noite na chuva: bares neon, ripperdocs, hotéis-cápsula, fliperamas, noodles 24h, boate, megablocos de apartamentos, arranha-céus, mercado noturno, hologramas, drones, vapor, poças e neon em cada fachada', cat: 'tema', era: 'cyberpunk', layouts: [['grid', 'Quadriculada'], ['avenue', 'Avenida principal'], ['cross', 'Em cruz'], ['organic', 'Irregular']], counts: CYBER_COUNTS }, genCyberV6);
export { genTokyoV6, genCyberV6, mixedShop };
void snapTo; void PACK; void uid; void pickCar;
