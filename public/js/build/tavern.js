// V8 (D2, 5.2a) — TAVERNA MEDIEVAL COMPLETA (substitui o tipo de mapa 'tavern' via registerMapType).
// Exterior 14 x 18 m: soco de pedra de 3,2 m, andar de cima em madeiramento aparente com balanço de 0,4 m, telhado de duas
// águas duplo (cumeeira dupla, ~45°) de telhas, chaminé grande, porta dupla de carvalho, janelas, placa pendurada por correntes,
// barris e lenha. Térreo: salão de pé-direito duplo com balcão reto de 5 m + prateleira de fundo (barris e torneiras de latão),
// lareira em arco de 2,5 m com caldeirão e brasas, 5 mesas longas e 2 redondas postas (pratos, canecas, velas), 3 lustres de
// roda de carroça, enfeites de parede; porta de serviço (vai-e-vem com cortina) para a cozinha. Mezanino andável (escada
// reta + balaustrada) com 4 quartos numerados (portas com plaquinha; quarto 2 com baú interativo).
// Luz de verdade: só 6 (2 no salão, lareira, balcão, cozinha, quarto 2); o resto do clima vem de emissivos e do luar frio.
// Medidas conferidas em tools/qa/tests/x5_d2_tavern.mjs.
import { Builder, registerMapType, MAP_TYPES, linkFire, terrainEntity, addTrees, boundsOf, r3 } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { shopData } from './catalog.js';
import './castleAssets.js';
import './towers.js';       // registra 'pack:tower-decor' (decoração fundida)
import './tavernAssets.js';

const PI = Math.PI;
export const TAVERN = { W: 14, D: 18, stoneH: 3.2, floorY: 3.0, topY: 5.6, over: 0.4, ridgeH: 4.0 };

const fuseKinds = new Set(['pack:inn-decor', 'pack:inn-chandelier']);
/** Enfeites e lustres viram UMA entidade fundida por andar (menos entidades/desenhos); móveis, mesas e bancos continuam soltos. */
function fuse(ents, groupId) {
  const by = new Map(), keep = [];
  for (const e of ents) {
    if (e.kind === 'prop' && fuseKinds.has(e.primitive)) { const lv = e.level ?? 0; if (!by.has(lv)) by.set(lv, []); by.get(lv).push(e); } else keep.push(e);
  }
  for (const [lv, list] of by) {
    const cx = list.reduce((s, e) => s + e.position[0], 0) / list.length, cz = list.reduce((s, e) => s + e.position[2], 0) / list.length, cy = Math.min(...list.map(e => e.position[1]));
    const items = list.map(e => ({ id: e.primitive, p: e.params || {}, x: +(e.position[0] - cx).toFixed(3), y: +(e.position[1] - cy).toFixed(3), z: +(e.position[2] - cz).toFixed(3), r: +(e.rotation?.[1] || 0).toFixed(4), s: null }));
    keep.push(createEntity('prop', { name: 'Enfeites da taverna', primitive: 'pack:tower-decor', params: { items }, position: [+cx.toFixed(3), +cy.toFixed(3), +cz.toFixed(3)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', level: lv, groupId, noCompanions: true }));
  }
  return keep;
}

function genTavernInn(o, R) {
  const { W, D, stoneH, floorY, topY, over, ridgeH } = TAVERN, hw = W / 2, hd = D / 2;
  const groupId = uid('taverna-');
  const B = new Builder({ groupId, theme: 'medieval' });
  const furn = o.furnish !== false;
  const stoneC = '#d2c8b6', plasterC = '#e8dcc0', oak = '#5a3a1a';
  const seed = (Number(o.seed) | 0) || 1;

  // ---------------------------------------------------------------- paredes externas (térreo de pedra, andar de cima com balanço)
  const wall = (a, b, op) => B.wall(a, b, op);
  wall([-hw, hd], [hw, hd], { name: 'Parede da frente (pedra)', height: stoneH, thickness: 0.5, material: 'stone', color: stoneC });
  wall([-hw, -hd], [hw, -hd], { name: 'Parede dos fundos (pedra)', height: stoneH, thickness: 0.5, material: 'stone', color: stoneC });
  wall([-hw, -hd], [-hw, hd], { name: 'Parede oeste (pedra)', height: stoneH, thickness: 0.5, material: 'stone', color: stoneC });
  wall([hw, -hd], [hw, hd], { name: 'Parede leste (pedra)', height: stoneH, thickness: 0.5, material: 'stone', color: stoneC });
  const jw = hw + over + 0.1, jd = hd + over + 0.1, uh = topY - floorY;   // plano central do andar de cima (balanço 0,4 m)
  for (const [a, b, nm] of [[[-jw, jd], [jw, jd], 'frente'], [[-jw, -jd], [jw, -jd], 'fundos'], [[-jw, -jd], [-jw, jd], 'oeste'], [[jw, -jd], [jw, jd], 'leste']]) wall(a, b, { name: `Andar de cima (${nm})`, bottom: floorY, height: uh, thickness: 0.3, material: 'plaster', color: plasterC, level: 1 });

  // ---------------------------------------------------------------- portas e janelas
  B.door([-1.2, hd], [1.2, hd], { name: 'Porta da taverna', height: 2.6, doorType: 'double', color: '#5a3a1a' });
  const winX = (x, z, lv, op = {}) => B.window([x - 0.6, z], [x + 0.6, z], { level: lv, sill: lv ? 0.9 : 1.1, height: lv ? 1.2 : 1.3, color: '#4a3a2a', name: 'Janela', ...op });
  const winZ = (x, z, lv, op = {}) => B.window([x, z - 0.6], [x, z + 0.6], { level: lv, sill: lv ? 0.9 : 1.1, height: lv ? 1.2 : 1.3, color: '#4a3a2a', name: 'Janela', ...op });
  for (const x of [-5.4, -3.4, 3.4, 5.4]) winX(x, hd, 0);
  for (const z of [1.8, 6.4]) winZ(-hw, z, 0);
  for (const z of [-6.2, 0.6]) winZ(hw, z, 0);
  winX(-3.0, -hd, 0); B.door([4.7, -hd], [5.8, -hd], { name: 'Porta dos fundos', height: 2.1, color: '#5a3a1a' });
  for (const x of [-5.4, -2.7, 2.7, 5.4]) winX(x, jd, 1);
  for (const z of [3.6, 7.0]) winZ(-jw, z, 1);
  for (const z of [2.8, 8.0]) winZ(jw, z, 1);   // V8: lado leste desviado da chaminé (z 6,2)
  for (const x of [-5.625, -1.875, 1.875, 5.625]) winX(x, -jd, 1, { curtains: true });
  winZ(-jw, -6.0, 1, { curtains: true }); winZ(jw, -6.0, 1, { curtains: true });

  // ---------------------------------------------------------------- pisos, divisórias, escada e balaustrada
  const floorProp = (name, x, y, z, w, d, mat, surface, lv = 0, th = 0.1) => B.prop('floor', x, y, z, 0, { name, collider: 'none', level: lv, surface, params: { w, d, thickness: th, material: mat } });
  floorProp('Piso do salão', 0, 0.02, 2.6, 13.5, 12.3, 'planks', 'wood');
  floorProp('Piso da cozinha', 0, 0.02, -6.2, 13.5, 5.2, 'stone', 'stone');
  const mzTop = -1.6, mzBot = -jd + 0.15;                                                     // borda do mezanino sobre o salão e fundo
  floorProp('Mezanino e quartos', 0, floorY, (mzTop + mzBot) / 2, 2 * jw - 0.3, mzTop - mzBot, 'planks', 'wood', 1, 0.22);
  wall([-hw + 0.25, -3.6], [hw - 0.25, -3.6], { name: 'Divisória do salão', height: 2.8, thickness: 0.22, material: 'plaster', color: '#c9b999' });
  B.door([-4.8, -3.6], [-3.6, -3.6], { name: 'Porta de serviço (cortina)', height: 2.1, doorType: 'saloon', color: '#6b4426' });
  // quartos (andar 1): divisória com 4 portas numeradas e paredes entre eles
  const roomX = [-5.625, -1.875, 1.875, 5.625];
  wall([-jw + 0.15, -3.6], [jw - 0.15, -3.6], { name: 'Parede dos quartos', bottom: floorY, height: uh, thickness: 0.18, material: 'planks', color: '#c9b999', level: 1 });
  roomX.forEach((cx, i) => B.door([cx - 0.5, -3.6], [cx + 0.5, -3.6], { name: `Quarto ${i + 1}`, level: 1, height: 2.1, color: '#6b4426' }));
  for (const x of [-3.75, 0, 3.75]) wall([x, -jd + 0.15], [x, -3.6], { name: 'Divisória de quarto', bottom: floorY, height: uh, thickness: 0.15, material: 'planks', color: '#c9b999', level: 1 });
  // escada reta do salão ao mezanino (sobe para −Z, encosta na borda do mezanino em z = −1.6)
  { const cx = 5.8, len = 4.4, zStart = mzTop + len, h = floorY - 0.02;
    B.prop('stairs', cx, 0.02, zStart, PI, {
      name: 'Escada do mezanino', collider: 'box', level: 0, surface: 'wood',
      params: { w: 1.2, length: len, height: h, steps: 15, material: 'planks', rail: true },
      extra: { stairs: { fromLevel: 0, toLevel: 1, bottom: B.V(cx, 0.02, zStart + 0.55), top: B.V(cx, floorY, zStart - len - 0.55) } },
    }); }
  B.prop('fence', -1.1, floorY, mzTop, 0, { name: 'Balaustrada do mezanino', level: 1, surface: 'wood', params: { length: 12.4, height: 1.0, style: 'wood' } });
  B.prop('fence', 6.95, floorY, mzTop, 0, { name: 'Balaustrada do mezanino', level: 1, surface: 'wood', params: { length: 0.8, height: 1.0, style: 'wood' } });

  // ---------------------------------------------------------------- telhado: duas águas paralelas (cumeeira dupla, ~45°)
  const halfW = jw + 0.35 - 0.0, fp = { minX: r3(-jw - 0.6), maxX: r3(jw + 0.6), minZ: r3(-jd - 0.6), maxZ: r3(jd + 0.6), bottom: 0, top: r3(topY + ridgeH) };
  for (const s of [-1, 1]) {
    const r = B.prop('roof', s * halfW / 2, topY, 0, 0, { name: 'Telhado (águas)', collider: 'none', level: 2, surface: 'tile', params: { w: r3(halfW), d: r3(2 * jd + 0.2), height: ridgeH, style: 'gable', material: 'roof-tiles', gableMaterial: 'plaster', overhang: 0.25 }, extra: { roof: true, roofHidden: false } });
    r.footprint = fp;
  }
  B.prop('pack:inn-shell', 0, 0, 0, 0, { name: 'Madeiramento da taverna', collider: 'none', level: 0, surface: 'wood', params: { W, D, yBase: floorY, yTop: topY, over, chimZ: 6.2 } });

  // ---------------------------------------------------------------- salão: balcão, prateleira de fundo, lareira
  const shop = shopData('restaurant', 'medieval', { name: 'Taverna do Javali Dourado' });
  const barX = -3.7;
  B.prop('pack:inn-bar', barX, 0.02, -1.2, 0, { name: 'Balcão da taverna', collider: 'box', level: 0, surface: 'wood', params: { len: 5, seed }, extra: { interact: { type: 'shop', state: 'closed', shop } } });
  B.prop('pack:inn-backbar', barX, 0.02, -3.32, 0, { name: 'Prateleira de fundo', collider: 'box', level: 0, surface: 'wood', params: { len: 5, seed } });
  { const fz = 6.2, fx = hw - 0.6 - 0.25;   // a lareira encosta na face interna da parede leste (x = 6,75)
    const fp0 = B.prop('pack:inn-fireplace', fx, 0.02, fz, -PI / 2, { name: 'Lareira da taverna', collider: 'box', level: 0, surface: 'stone', params: { w: 2.5, seed } });
    const lt = B.light(fx - 0.35, 1.0, fz, { kelvin: 2300, intensity: 7, distance: 11, animation: 'flicker', level: 0, name: 'Luz da lareira' });
    const em = B.emitter(fx + 0.05, 0.3, fz, { size: [0.9, 0.9, 0.9], intensity: 0.75, level: 0, name: 'Fogo da lareira' });
    linkFire(fp0, lt, em); }
  // mesas longas (5) com bancos e redondas (2) com banquinhos; tudo posto
  const longT = [[-4.8, 2.6], [-4.8, 6.4], [-2.1, 2.6], [-2.1, 6.4], [3.4, 4.6]];
  longT.forEach(([x, z], i) => {
    B.prop('pack:inn-table', x, 0.02, z, PI / 2, { name: 'Mesa comunal', collider: 'box', level: 0, surface: 'wood', params: { seed: seed + i, food: furn } });
    for (const s of [-1, 1]) B.item('bench-wood', x + s * 0.78, 0.02, z, PI / 2, { level: 0, scale: [1.2, 1, 1], name: 'Banco comprido' });
  });
  [[3.0, 0.8], [3.4, 7.6]].forEach(([x, z], i) => {
    B.prop('pack:inn-table-round', x, 0.02, z, 0, { name: 'Mesa redonda', collider: 'box', level: 0, surface: 'wood', params: { seed: seed + 9 + i } });
    for (let j = 0; j < 3; j++) { const a = j * 2.1 + 0.7, sx = x + Math.cos(a) * 1.05, sz = z + Math.sin(a) * 1.05; B.item('stool', sx, 0.02, sz, a + PI / 2, { level: 0 }); }
  });
  // lustres de roda de carroça (emissivos + brilho; sem luz de verdade) e as 2 luzes quentes do salão
  const chand = [[-3.45, 2.6], [-3.45, 6.4], [3.4, 4.6]];
  for (const [x, z] of chand) B.prop('pack:inn-chandelier', x, 3.95, z, 0, { name: 'Lustre de roda de carroça', collider: 'none', level: 0, params: { drop: 1.25, candles: 8 } });
  B.light(-3.45, 3.5, 4.5, { kelvin: 2600, intensity: 9, distance: 12, animation: 'flicker', animStrength: 0.25, level: 0, name: 'Luz do lustre (oeste)' });
  B.light(3.4, 3.5, 4.6, { kelvin: 2600, intensity: 8, distance: 12, animation: 'flicker', animStrength: 0.25, level: 0, name: 'Luz do lustre (leste)' });
  B.light(barX, 2.4, -1.9, { kelvin: 2700, intensity: 4, distance: 7, animation: 'flicker', animStrength: 0.2, level: 0, name: 'Luz do balcão' });

  // ---------------------------------------------------------------- enfeites de parede (fundidos por andar)
  const deco = (kind, x, y, z, rot, lv = 0, params = {}) => B.prop('pack:inn-decor', x, y, z, rot, { name: 'Enfeite de taverna', collider: 'none', level: lv, noCompanions: true, params: { kind, seed, ...params } });
  const WX = -hw + 0.27, EX = hw - 0.27, FZ = hd - 0.27, PZ = -3.5 + 0.0;
  deco('tapestry', WX, 0.95, 4.1, PI / 2, 0, { color: '#7a1420' }); deco('shield', WX, 2.1, 0.2, PI / 2, 0, { color: '#2a3f7a' }); deco('shield', WX, 2.1, 8.0, PI / 2, 0, { color: '#7a1420' }); deco('swords', WX, 2.35, 4.1, PI / 2, 0);
  deco('trophy', 0.0 - 2.5, 2.35, FZ, PI, 0); deco('swords', 2.1, 2.1, FZ, PI, 0); deco('poster', -2.1, 1.4, FZ, PI, 0); deco('shield', 2.1, 1.15, FZ, PI, 0, { color: '#3f6b2a' });
  deco('mugrack', 1.2, 1.9, PZ, 0, 0); deco('tapestry', 3.4, 0.95, PZ, 0, 0, { color: '#2a3f7a' }); deco('lute', 5.5, 1.35, PZ, 0, 0); deco('broom', 0.0, 0, PZ + 0.1, 0, 0); deco('poster', 2.1, 1.4, PZ, 0, 0);
  deco('curtain', -4.2, 2.2, -3.5, 0, 0, { color: '#7a1420' });
  for (const z of [0.0, 3.2, 7.8]) deco('sconce', WX, 2.1, z, PI / 2, 0);
  for (const z of [0.2, 3.0]) deco('sconce', EX, 2.1, z, -PI / 2, 0);
  for (const s of [-1, 1]) deco('lantern', s * 2.2, 2.2, hd + 0.35, 0, 0);
  deco('firewood', -6.0, 0.0, hd + 0.75, 0, 0);
  B.prop('pack:inn-sign', 3.2, 3.2, jd + 0.2, 0, { name: 'Placa da taverna', collider: 'none', level: 0, params: { emblem: seed % 2 ? 'mug' : 'boar', color: '#7a1420' } });
  roomX.forEach((cx, i) => deco('plaque', cx + 0.75, 2.4 + floorY - 1.0, -3.6 + 0.12, 0, 1, { n: i + 1 }));
  // fora: barris, banco, poço e carroça
  for (const [x, z, r] of [[-3.6, 9.9, 0.2], [-2.8, 10.2, -0.3], [-4.2, 10.4, 0.5]]) B.item('barrel-wine', x, 0.02, z, r, { level: 0 });
  B.item('bench-wood', 4.6, 0.02, 9.9, 0, { level: 0 });
  B.item('crate-wood', -7.9, 0.02, 10.6, 0.2, { level: 0 }); B.item('keg', -8.5, 0.02, 9.6, 0, { level: 0 });
  B.item('well', 10.2, 0.02, 12.8, 0, {});
  B.vehicle('cart', -10.5, 0.02, 12.5, 0.3);

  // ---------------------------------------------------------------- cozinha (térreo, atrás do balcão) e quartos
  if (furn) {
    B.item('cauldron', -5.6, 0.02, -8.0, 0.4, { level: 0 }); B.item('table-long', -2.0, 0.02, -6.3, 0, { level: 0 });
    B.item('cupboard-old', 2.2, 0.02, -8.6, 0, { level: 0 }); B.item('shelf-potions', 4.0, 0.02, -8.7, 0, { level: 0 });
    B.item('barrel-wine', -6.2, 0.02, -5.2, 0, { level: 0 }); B.item('sack', -6.2, 0.02, -4.4, 0.3, { level: 0 }); B.item('crate-wood', 6.0, 0.02, -5.0, 0.2, { level: 0 }); B.item('keg', 6.2, 0.02, -6.4, 0, { level: 0 });
    B.light(-1.0, 2.3, -6.3, { kelvin: 2500, intensity: 4.5, distance: 9, animation: 'flicker', level: 0, name: 'Luz da cozinha' });
    const y1 = floorY + 0.01;
    roomX.forEach((cx, i) => {
      B.item('bed-medieval', cx - 0.7, y1, -8.15, 0, { level: 1 });
      B.item('stool', cx + 1.1, y1, -4.5, 0, { level: 1 });
      if (i === 1) {
        B.prop('chest', cx + 1.0, y1, -8.6, PI, { name: 'Baú do hóspede', level: 1, extra: { interact: { type: 'chest', state: 'closed', items: [['Bolsa de moedas', '🪙', 1, 'Pesada: o hóspede esqueceu.'], ['Mapa rasgado', '🗺️', 1, 'Marca uma torre ao norte.'], ['Garrafa de vinho', '🍷', 1, '']].map(([n, icon, qty, d]) => ({ id: uid('it'), name: n, icon, qty, description: d })) } } });
        B.light(cx, floorY + 2.0, -6.2, { kelvin: 2500, intensity: 3.5, distance: 7, animation: 'flicker', level: 1, name: 'Luz do quarto 2' });
      } else B.item('chest-drawers-old', cx + 1.2, y1, -8.7, 0, { level: 1 });
      B.item('rug', cx, y1, -6.3, 0, { level: 1 });
    });
    B.item('bench-wood', -5.0, y1, -3.38, 0, { level: 1 }); B.item('barrel-wine', -6.6, y1, -3.3, 0, { level: 1 }); B.item('crate-wood', 3.0, y1, -3.3, 0.2, { level: 1 });
    // o estalajadeiro (loja) atrás do balcão
    B.push(createEntity('token', { name: 'Estalajadeiro', position: [barX - 0.6, 0.02, -2.5], facing: PI / 2, disposition: 'neutral', level: 0, groupId, npc: { role: 'innkeeper', seed: 1000 + seed, era: 'medieval', base: 'masc' }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, shop }));
  }

  // ---------------------------------------------------------------- terreno e arredores (pátio de pedra, trilha, árvores)
  const size = 62, hb = size / 2;
  const ops = [{ op: 'fill', layer: 'grass' }, { op: 'stroke', layer: 'dirt', mode: 'paint', points: [[0, hd + 0.5], [R.range(-1, 1), hd + 8], [R.range(-3, 3), hb - 2]].map(([x, z]) => [r3(x), r3(z)]), radius: 1.6, strength: 1 }];
  B.prop('floor', 0, 0.006, hd + 4.2, 0, { name: 'Pátio', collider: 'none', surface: 'stone', params: { w: 15, d: 8.4, thickness: 0.05, material: 'cobblestone' } });
  const ents = [terrainEntity(size, ops, { density: 6 }), ...fuse(B.ents, groupId)];
  addTrees(ents, R, { count: 14, half: hb, minR: 0, avoid: (x, z) => Math.abs(x) < 23 && z > -19 && z < 31, species: ['oak', 'pine', 'birch'], season: o.season, undergrowth: 0.3 });
  return {
    entities: ents,
    scene: {
      name: 'Taverna',
      environment: { sky: true, skyPreset: 'night', timeOfDay: 21.5, ambient: 0.55, fog: { enabled: true, color: '#1a2230', density: 0.006, height: 3, falloff: 0.5, noise: 0.3 } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.5, layers: [{ type: 'fireflies', intensity: 0.3 }] },
      background: { color: '#1b2430' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -hb, minZ: -hb, size },
    },
    building: { size: [W, D], floors: 2, groupId },
  };
}

const prev = MAP_TYPES.find(t => t.id === 'tavern') || { id: 'tavern', label: 'Taverna', icon: '🍺', cat: 'mapa' };
if (!globalThis.__legacyTavern) registerMapType({ ...prev, id: 'tavern', desc: 'Taverna medieval completa: salão de pé-direito duplo com balcão, lareira em arco e mesas postas, mezanino andável e 4 quartos numerados' }, genTavernInn);
export { genTavernInn };
