// V8 (D3a, 5.3 Vilas Medievais) — OS 3 ARQUÉTIPOS DE CASA DA VILA (prédios de verdade: paredes, porta, janelas, pisos, escada e telhado
// que some com o botão de telhado; entram no padrão dos outros geradores — Builder + groupId + telhado com footprint).
//   A  Casa de camponês  6 × 8 m: paredes de taipa (wattle-and-daub), palha de 30–40 cm com musgo, chaminé torta, postigos, lareira.
//   B  Casa de artesão   10 × 8 m (fachada × fundo): térreo de pedra com loja e oficina, andar de cima em enxaimel projetado 0,5 m com
//                        cruzes de Santo André, 2 águas-furtadas, floreiras, escada interna, lareira em cima.
//   C  Oficina do ferreiro 9 × 7 m + alpendre de 2,6 m: forja acesa com fole, bigorna, cocho, armeiro com espadas e ferraduras, carvão.
// Variação por casa: rotação livre (graus), escala 85–115% em 5 degraus (poucas geometrias distintas), reboco/cores, espelho, ofício.
// API: buildVillageHouse(o) → { entities, groupId, type, size:[w,d], local:{x0,x1,z0,z1}, doorWorld:[x,z], doorOut:[x,z], vendor, building, title, … }
import { Builder, FLOOR_H, r3, linkFire, makeRng } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { shopData } from './catalog.js';
import './villageAssets.js';
import './villageProps.js';
import { HOUSE_DIMS, HOUSE_SCALES, houseLayout, openingPose, FLOOR_Y } from './villageAssets.js';

export { HOUSE_DIMS, HOUSE_SCALES };
const PI = Math.PI;
const DAUB = ['#d9c7a0', '#cdb48a', '#e2d5b8', '#c9a77c', '#d6bf94'];
const PLASTER = ['#e8dcc0', '#efe6d0', '#e0cfa8', '#ead9b8'];
const STONEC = ['#cfc6b4', '#c4baa6', '#d6ccb8'];
// V8 (H2): opção `decay` (vila assombrada) — madeira/reboco/pedra podres cinza-esverdeados (as peças decoradas viram pack:h3-rot, ver horrorProps3.js)
const ROT_DAUB = ['#7d8374', '#6f766a', '#868b7a'], ROT_PLASTER = ['#8a9082', '#7a8174', '#939886'], ROT_STONE = ['#7a7f72', '#6c7167', '#848a7c'];
export const TRADES = {
  baker: { label: 'Padaria', shop: 'market', role: 'baker', vendor: 'Padeiro', sign: 'baker' },
  tailor: { label: 'Alfaiataria', shop: 'clothes', role: 'tailor', vendor: 'Alfaiate', sign: 'tailor' },
  cobbler: { label: 'Sapataria', shop: 'general', role: 'cobbler', vendor: 'Sapateiro', sign: 'cobbler' },
  potter: { label: 'Olaria', shop: 'general', role: 'potter', vendor: 'Oleiro', sign: 'potter' },
  herbs: { label: 'Ervanário', shop: 'pharmacy', role: 'herbalist', vendor: 'Ervateira', sign: 'herbs' },
};
const hashStr = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h >>> 0; };

/** Altura (m) do topo da chaminé: topo da parede + superfície do telhado na posição + 1,15 m. across = eixo da cumeeira em x (B, C) ou z (A, ridge em z). */
function chimY(L, rw, rd, rzc, ridgeZ) {
  const span = Math.min(rw, rd), across = rd > rw ? Math.abs(L.chim.x) : Math.abs(L.chim.z - rzc);
  void ridgeZ;
  return L.topY + L.roofH * Math.max(0, 1 - across / (span / 2)) + 1.15;
}
function footprintOf(B, x0, z0, x1, z1, pad, top) {
  const pts = [[x0 - pad, z0 - pad], [x1 + pad, z0 - pad], [x1 + pad, z1 + pad], [x0 - pad, z1 + pad]].map(([x, z]) => B.P(x, z));
  return { minX: r3(Math.min(...pts.map(p => p[0]))), maxX: r3(Math.max(...pts.map(p => p[0]))), minZ: r3(Math.min(...pts.map(p => p[1]))), maxZ: r3(Math.max(...pts.map(p => p[1]))), bottom: r3(B.baseY), top: r3(B.baseY + top) };
}

/**
 * Casa pronta no lugar. o: { type:'A'|'B'|'C', seed, origin:[x,z] (centro da pegada), rotation (graus; a frente/porta fica em +z local),
 *   baseY, scale (índice 0..4 de HOUSE_SCALES; padrão 2 = 100%), mirror (bool), trade (B: chave de TRADES), furnish, lights, fire (lareira/forja acesa) }
 */
export function buildVillageHouse(o = {}) {
  const decay = !!o.decay;   // V8 (H2): apodrecida — cores cinza-esverdeadas, portas 'old' (olho mágico), janelas tapadas/quebradas, peças decoradas recoloridas
  const type = ['A', 'B', 'C'].includes(o.type) ? o.type : 'A';
  const si = Math.max(0, Math.min(4, o.scale ?? 2)), sc = HOUSE_SCALES[si], mir = !!o.mirror, mx = mir ? -1 : 1;
  const [w0, d0] = HOUSE_DIMS[type], w = Math.round(w0 * sc * 100) / 100, d = Math.round(d0 * sc * 100) / 100;
  const L = houseLayout(type, w, d), hw = L.hw, hd = L.hd;
  const seedNum = hashStr(o.seed ?? 'casa'), R = makeRng(`vv-${o.seed ?? 'casa'}`);
  const v = seedNum % 3;
  const groupId = uid('casa-');
  const B = new Builder({ groupId, origin: o.origin || [0, 0], rotation: o.rotation || 0, baseY: o.baseY || 0, theme: 'medieval' });
  const furn = o.furnish !== false, lights = o.lights !== false, fire = o.fire !== false && lights;
  const rot = a => (mir ? -a : a);           // yaw de objetos espelhados
  const X = x => x * mx;
  const trade = type === 'B' ? (TRADES[o.trade] ? o.trade : Object.keys(TRADES)[seedNum % 5]) : null;
  const TR = trade ? TRADES[trade] : null;
  const rooms = [];
  let vendor = null, title = '', chimTop = null;

  const wall = (a, b, op) => B.wall(a, b, op);
  const Rd = decay ? makeRng(`dk-${o.seed ?? 'casa'}`) : null;   // RNG próprio: nada muda nas casas sem `decay`
  const opening = (op, kind) => {
    const pose = openingPose(L, op, mir), h2 = op.wd / 2;
    const a = [pose.x - pose.tx * h2, pose.z - pose.tz * h2], b = [pose.x + pose.tx * h2, pose.z + pose.tz * h2];
    if (kind === 'door') return B.door(a, b, decay ? { ...op.o, doorType: 'old', color: '#4a4036' } : op.o);
    const w = B.window(a, b, op.o);
    if (decay && w) { const q = Rd.next(); if (q < 0.3) w.barricade = { front: { planks: 3, hp: 3 }, back: { planks: 0, hp: 0 } }; else if (q < 0.5) w.state = 'broken'; else if (q < 0.7) w.glassHp = 1; }
    return w;
  };
  const floorProp = (name, x, y, z, ww, dd, mat, surf, lv = 0, th = 0.1) => B.prop('floor', x, y, z, 0, { name, collider: 'none', level: lv, surface: surf, params: { w: r3(ww), d: r3(dd), thickness: th, material: mat } });
  const item = (id, x, y, z, r, op = {}) => B.item(id, X(x), y, z, rot(r), op);
  const prop = (prim, x, y, z, r, op = {}) => B.prop(prim, X(x), y, z, rot(r), op);

  if (type === 'A') {
    const T = L.thick, H = L.wallH, daub = (decay ? ROT_DAUB : DAUB)[seedNum % (decay ? ROT_DAUB : DAUB).length];
    for (const [a, b, nm] of [[[-hw, hd], [hw, hd], 'frente'], [[-hw, -hd], [hw, -hd], 'fundos'], [[-hw, -hd], [-hw, hd], 'esquerda'], [[hw, -hd], [hw, hd], 'direita']]) wall(a, b, { name: `Parede ${nm} (taipa)`, height: H, thickness: T, material: 'plaster', color: daub });
    opening({ ...L.door, o: { name: 'Porta da casa', height: L.door.h, color: '#5e3c22' } }, 'door');
    for (const op of L.windows) opening({ ...op, o: { name: 'Janela', sill: op.sill, height: op.h, color: '#4a3a2a', level: 0 } }, 'win');
    floorProp('Piso de terra batida e tábuas', 0, 0.02, 0, w - 0.4, d - 0.4, 'planks', 'wood');
    // telhado: água do motor (textura de palha) + kit (borda grossa, musgo, cumeeira, chaminé torta)
    const rw = w + T, rd = d + T, rp = { w: rw, d: rd, height: L.roofH, style: 'gable', material: 'thatch', gableMaterial: 'plaster', overhang: L.ov };
    const fp = footprintOf(B, -hw, -hd, hw, hd, L.ov + 0.1, H + L.roofH);
    const r1 = B.prop('roof', 0, H, 0, 0, { name: 'Telhado de palha', collider: 'none', level: 1, surface: 'grass', params: rp, extra: { roof: true, roofHidden: false } });
    const r2 = B.prop('pack:vv-roofkit', 0, H, 0, 0, { name: 'Palha grossa, musgo e chaminé', collider: 'none', level: 1, surface: 'grass', params: { t: 'A', w: rw, d: rd, h: L.roofH, ov: L.ov, m: mir ? 1 : 0, v, chim: [L.chim.x, L.chim.z, L.chim.w, L.chim.d] }, extra: { roof: true, roofHidden: false } });
    r1.footprint = fp; r2.footprint = fp;
    B.prop('pack:vv-shell', 0, 0, 0, 0, { name: 'Fachada da casa', collider: 'none', level: 0, surface: 'wood', params: { t: 'A', w, d, m: mir ? 1 : 0, v } });
    const cx = L.chim.x;
    chimTop = [X(cx), chimY(L, rw, rd, 0, 1), L.chim.z];
    // lareira, mobília e vida da casa (cabe na peça única de 5,6 × 7,6 m)
    const hx = cx, hz = -hd + 1.5;
    const hearth = item('fireplace', hx, 0.02, hz, 0, { name: 'Lareira de pedra', level: 0 });
    if (fire) { const lt = B.light(X(hx), 0.7, hz + 0.55, { kelvin: 1900, intensity: 4, distance: 8, animation: 'flicker', level: 0, name: 'Lareira' }), em = B.emitter(X(hx), 0.2, hz, { size: [0.5, 0.75, 0.5], intensity: 0.7, level: 0, name: 'Fogo da lareira' }); linkFire(hearth, lt, em); }
    else linkFire(hearth);
    if (furn) {
      item('cauldron', hx - 1.2, 0.02, -hd + 0.7, 0.4, { level: 0 });
      item('bed-medieval', -hw + 1.05, 0.02, -hd + 1.45, 0, { level: 0, name: 'Cama de palha' }); item('chest-drawers-old', -hw + 0.55, 0.02, -hd + 3.2, PI / 2, { level: 0 });
      item('table-long', -0.3, 0.02, 0.9, 0, { level: 0, name: 'Mesa da família' }); item('bench-wood', -0.3, 0.02, 1.62, 0, { level: 0 }); item('stool', 0.9, 0.02, 0.1, 0.4, { level: 0 });
      item('cupboard-old', hw - 0.5, 0.02, 0.9, -PI / 2, { level: 0 }); item('barrel-wine', hw - 0.55, 0.02, 2.3, 0, { level: 0 }); item('sack', hw - 0.5, 0.02, 3.15, 0.3, { level: 0 }); item('crate-wood', -hw + 0.55, 0.02, 3.2, 0.2, { level: 0 });
      item('rug', 0.2, 0.025, 0.9, 0, { level: 0, collider: 'none' });
    }
    rooms.push({ type: 'living', label: 'Casa', L: 0, x0: Math.min(-hw + 0.3, hw - 0.3), x1: hw - 0.3, z0: -hd + 0.3, z1: hd - 0.3 });
    title = 'Casa de camponês';
  } else if (type === 'B') {
    const T = L.thick, upT = L.upT, jet = L.jet, plaster = (decay ? ROT_PLASTER : PLASTER)[seedNum % (decay ? ROT_PLASTER : PLASTER).length], stoneC = (decay ? ROT_STONE : STONEC)[seedNum % (decay ? ROT_STONE : STONEC).length];
    for (const [a, b, nm] of [[[-hw, hd], [hw, hd], 'frente'], [[-hw, -hd], [hw, -hd], 'fundos'], [[-hw, -hd], [-hw, hd], 'esquerda'], [[hw, -hd], [hw, hd], 'direita']]) wall(a, b, { name: `Parede ${nm} (pedra)`, height: L.wallH, thickness: T, material: 'stone', color: stoneC });
    const ox = hw + 0.075, zf = hd + jet;
    wall([-ox, zf], [ox, zf], { name: 'Andar de cima (frente, projetado)', bottom: FLOOR_Y, height: L.upH, thickness: upT, material: 'plaster', color: plaster, level: 1 });
    wall([-ox, -hd], [ox, -hd], { name: 'Andar de cima (fundos)', bottom: FLOOR_Y, height: L.upH, thickness: upT, material: 'plaster', color: plaster, level: 1 });
    wall([-ox, -hd], [-ox, zf], { name: 'Andar de cima (esquerda)', bottom: FLOOR_Y, height: L.upH, thickness: upT, material: 'plaster', color: plaster, level: 1 });
    wall([ox, -hd], [ox, zf], { name: 'Andar de cima (direita)', bottom: FLOOR_Y, height: L.upH, thickness: upT, material: 'plaster', color: plaster, level: 1 });
    opening({ ...L.door, o: { name: 'Porta da loja', height: L.door.h, color: '#5e3c22' } }, 'door');
    for (const op of L.windows) opening({ ...op, o: { name: 'Janela', sill: op.sill, height: op.h, color: '#4a3a2a', level: op.lv, curtains: op.lv === 1 && op.f !== 'f' } }, 'win');
    // pisos e divisória térreo (loja na frente, oficina atrás, vão de 1,1 m)
    floorProp('Piso da loja', 0, 0.02, 0.45, w - 0.5, hd + 3.75 - 0.6 - 0.1, 'planks', 'wood'); floorProp('Piso da oficina', 0, 0.02, -2.2, w - 0.5, 3.0, 'stone', 'stone');
    const pz = -0.6, gx = -3.0 * sc;
    wall([-hw + 0.2, pz], [gx - 0.55, pz], { name: 'Divisória loja/oficina', height: 2.9, thickness: 0.2, material: 'plaster', color: '#c9b999' });
    wall([gx + 0.55, pz], [hw - 0.2, pz], { name: 'Divisória loja/oficina', height: 2.9, thickness: 0.2, material: 'plaster', color: '#c9b999' });
    // andar de cima: laje em L (vão da escada à direita)
    const zT = -1.8, sx = hw - 1.05, len = 4.4;
    floorProp('Piso de cima (fundos)', 0, FLOOR_Y, (-hd + 0.2 + zT) / 2, w - 0.1, zT + hd - 0.2, 'planks', 'wood', 1, 0.22);
    floorProp('Piso de cima (frente)', (-hw + 0.2 + hw - 1.7) / 2, FLOOR_Y, (zT + zf + 0.1) / 2, w - 1.9, zf + 0.1 - zT, 'planks', 'wood', 1, 0.22);
    floorProp('Piso de cima (canto)', (hw - 1.7 + hw - 0.1) / 2, FLOOR_Y, (zT + len + zf + 0.1) / 2, 1.6, zf + 0.1 - zT - len, 'planks', 'wood', 1, 0.22);
    const zS = zT + len, ch = FLOOR_Y - 0.02;
    B.prop('stairs', X(sx), 0.02, zS, rot(PI), { name: 'Escada para o andar de cima', collider: 'box', level: 0, surface: 'wood', params: { w: 1.2, length: len, height: ch, steps: 15, material: 'planks', rail: true }, extra: { stairs: { fromLevel: 0, toLevel: 1, bottom: B.V(X(sx), 0.02, zS + 0.55), top: B.V(X(sx), FLOOR_Y, zS - len - 0.55) } } });
    B.prop('fence', X(hw - 1.7), FLOOR_Y, (zT + 0.3 + zS) / 2, rot(PI / 2), { name: 'Balaustrada da escada', level: 1, surface: 'wood', params: { length: zS - zT - 0.3, height: 1.0, style: 'wood' } });
    // telhado de telha (motor) + kit (águas-furtadas, cumeeira, chaminé)
    const rw = w + 0.3 + 0.1, rd = d + jet + 0.15 + 0.35, rzc = (jet - 0.15) / 2 + 0.0;
    const rp = { w: r3(rw), d: r3(rd), height: L.roofH, style: 'gable', material: 'roof-tiles', gableMaterial: 'plaster', overhang: L.ov };
    const fp = footprintOf(B, -hw, -hd, hw, hd + jet, L.ov + 0.2, L.topY + L.roofH);
    const r1 = B.prop('roof', 0, L.topY, rzc, 0, { name: 'Telhado de telha', collider: 'none', level: 2, surface: 'tile', params: rp, extra: { roof: true, roofHidden: false } });
    const r2 = B.prop('pack:vv-roofkit', 0, L.topY, rzc, 0, { name: 'Águas-furtadas e cumeeira', collider: 'none', level: 2, surface: 'tile', params: { t: 'B', w: r3(rw), d: r3(rd), h: L.roofH, ov: L.ov, m: mir ? 1 : 0, v, chim: [L.chim.x, L.chim.z - rzc, L.chim.w, L.chim.d] }, extra: { roof: true, roofHidden: false } });
    r1.footprint = fp; r2.footprint = fp;
    B.prop('pack:vv-shell', 0, 0, 0, 0, { name: 'Térreo de pedra', collider: 'none', level: 0, surface: 'stone', params: { t: 'B1', w, d, m: mir ? 1 : 0, v } });
    B.prop('pack:vv-shell', 0, 0, 0, 0, { name: 'Enxaimel do andar de cima', collider: 'none', level: 1, surface: 'wood', params: { t: 'B2', w, d, m: mir ? 1 : 0, v } });
    chimTop = [X(L.chim.x), chimY(L, rw, rd, rzc, 0), L.chim.z];
    // placa do ofício no braço de ferro da quina
    B.prop('pack:vv-prop', X(hw - 0.2), 2.62, hd + 0.3, rot(0), { name: `Placa: ${TR.label}`, collider: 'none', level: 0, noCompanions: true, params: { k: 'sign', s: TR.sign, v: 0 } });
    const shop = shopData(TR.shop, 'medieval', { name: TR.label + ' da vila' });
    if (furn) {
      // loja: balcão com o vendedor atrás, prateleiras na divisória e mercadoria; oficina atrás com forno/mesa do ofício
      B.item('shop-counter', X(0.2), 0.02, 1.15, rot(PI), { level: 0, name: `Balcão (${TR.label.toLowerCase()})`, extra: { interact: { type: 'shop', state: 'closed', shop } } });
      item('shelf-potions', -hw + 1.3, 0.02, pz + 0.4, 0, { level: 0 }); item('bookshelf-old', 1.9, 0.02, pz + 0.4, 0, { level: 0 });
      item('barrel-wine', -hw + 0.7, 0.02, hd - 0.7, 0.2, { level: 0 }); item('crate-wood', -hw + 1.6, 0.02, hd - 0.6, 0.1, { level: 0 }); item('sack', hw - 2.2, 0.02, hd - 0.6, 0.3, { level: 0 });
      item('stove-old', L.chim.x, 0.02, -hd + 2.0, 0, { level: 0, name: 'Forno de pedra' });
      item('table-long', 0.4, 0.02, -2.5, 0, { level: 0, name: 'Mesa de trabalho' }); item('stool', 0.4, 0.02, -1.5, 0.3, { level: 0 }); item('crate-wood', hw - 0.6, 0.02, -hd + 0.7, 0.2, { level: 0 }); item('barrel-wine', hw - 0.6, 0.02, -2.5, 0, { level: 0 });
      vendor = { pos: B.V(X(0.2), 0.02, 0.35), local: [X(0.2), 0.35], name: TR.vendor, role: TR.role, shop, facing: Math.atan2(Math.cos(B.th), Math.sin(B.th)) };
      // andar de cima: dois leitos, baú, mesa, guarda-roupa e lareira
      const y1 = FLOOR_Y + 0.01;
      item('bed-medieval', -hw + 1.3, y1, 1.4, PI / 2, { level: 1 }); item('bed-medieval', -hw + 1.3, y1, 3.0, PI / 2, { level: 1 }); item('wardrobe-old', hw - 2.4, y1, -hd + 0.5, 0, { level: 1 });
      item('chest-drawers-old', -1.0, y1, -hd + 0.45, 0, { level: 1 }); item('table-long', 0.6, y1, 1.2, 0, { level: 1 }); item('bench-wood', 0.6, y1, 1.9, 0, { level: 1 }); item('rug', -0.2, y1 + 0.005, 0.8, 0, { level: 1, collider: 'none' });
      const fh = item('fireplace', L.chim.x, y1, -hd + 2.05, 0, { name: 'Lareira de cima', level: 1 });
      if (fire) { const lt = B.light(X(L.chim.x), y1 + 0.7, -hd + 2.6, { kelvin: 1900, intensity: 4, distance: 8, animation: 'flicker', level: 1, name: 'Lareira de cima' }), em = B.emitter(X(L.chim.x), y1 + 0.2, -hd + 2.05, { size: [0.5, 0.75, 0.5], intensity: 0.7, level: 1, name: 'Fogo da lareira' }); linkFire(fh, lt, em); } else linkFire(fh);
    }
    rooms.push({ type: 'hall', label: TR.label, L: 0, x0: -hw + 0.3, x1: hw - 1.8, z0: pz + 0.2, z1: hd - 0.3 }, { type: 'kitchen', label: 'Oficina', L: 0, x0: -hw + 0.3, x1: hw - 0.3, z0: -hd + 0.3, z1: pz - 0.2 }, { type: 'bedroom', label: 'Quarto', L: 1, x0: -hw + 0.3, x1: hw - 1.9, z0: -hd + 0.3, z1: zf - 0.2 });
    title = `${TR.label} (casa de artesão)`;
  } else {
    // C: ferreiro
    const T = L.thick, por = L.porch, sc2 = (decay ? ROT_STONE : STONEC)[(seedNum + 1) % (decay ? ROT_STONE : STONEC).length];
    for (const [a, b, nm] of [[[-hw, hd], [hw, hd], 'frente'], [[-hw, -hd], [hw, -hd], 'fundos'], [[-hw, -hd], [-hw, hd], 'esquerda'], [[hw, -hd], [hw, hd], 'direita']]) wall(a, b, { name: `Parede ${nm} (pedra)`, height: L.wallH, thickness: T, material: 'stone', color: sc2 });
    opening({ ...L.door, o: { name: 'Porta da oficina', height: L.door.h, doorType: 'double', color: '#4e331d' } }, 'door');
    for (const op of L.windows) opening({ ...op, o: { name: 'Janela', sill: op.sill, height: op.h, color: '#3a2a1a', level: 0 } }, 'win');
    floorProp('Piso da oficina', 0, 0.02, 0, w - 0.5, d - 0.5, 'stone', 'stone'); floorProp('Piso do alpendre', 0, 0.02, hd + por / 2 + 0.1, w + 0.4, por, 'planks', 'wood');
    const rw = w + T, rd = d + T, rp = { w: r3(rw), d: r3(rd), height: L.roofH, style: 'gable', material: 'roof-tiles', gableMaterial: 'plaster', overhang: L.ov };
    const fp = footprintOf(B, -hw, -hd, hw, hd + por, L.ov + 0.1, L.topY + L.roofH);
    const r1 = B.prop('roof', 0, L.wallH, 0, 0, { name: 'Telhado de telha', collider: 'none', level: 1, surface: 'tile', params: rp, extra: { roof: true, roofHidden: false } });
    const r2 = B.prop('pack:vv-roofkit', 0, L.wallH, 0, 0, { name: 'Cumeeira e chaminé da forja', collider: 'none', level: 1, surface: 'tile', params: { t: 'C', w: r3(rw), d: r3(rd), h: L.roofH, ov: L.ov, m: mir ? 1 : 0, v, chim: [L.chim.x, L.chim.z, L.chim.w, L.chim.d] }, extra: { roof: true, roofHidden: false } });
    const r3p = B.prop('roof', 0, 2.3, hd + 0.5 + 1.2, 0, { name: 'Telhado do alpendre', collider: 'none', level: 1, surface: 'tile', params: { w: r3(w + 0.4), d: 2.4, height: 0.4, style: 'shed', material: 'roof-tiles', gableMaterial: 'plaster', overhang: 0.15 }, extra: { roof: true, roofHidden: false } });
    r1.footprint = fp; r2.footprint = fp; r3p.footprint = fp;
    B.prop('pack:vv-shell', 0, 0, 0, 0, { name: 'Fachada da oficina', collider: 'none', level: 0, surface: 'stone', params: { t: 'C', w, d, m: mir ? 1 : 0, v } });
    chimTop = [X(L.chim.x), chimY(L, rw, rd, 0, 0), L.chim.z];
    const fx = L.chim.x, fz = -hd + 1.62;
    const forge = prop('pack:vv-forge', fx + 0.2, 0.02, fz, 0, { name: 'Forja', collider: 'box', level: 0, surface: 'stone' });
    if (fire) { const lt = B.light(X(fx), 1.3, fz + 0.8, { kelvin: 1700, intensity: 7, distance: 10, animation: 'flicker', level: 0, name: 'Luz da forja' }), em = B.emitter(X(fx), 1.1, fz, { size: [0.7, 0.8, 0.5], intensity: 0.8, level: 0, name: 'Fogo da forja' }); linkFire(forge, lt, em); } else linkFire(forge);
    if (furn) {
      prop('pack:vv-smith', fx - 1.7, 0.02, -0.2, 0.5, { name: 'Bigorna', collider: 'box', level: 0, surface: 'metal', params: { k: 'anvil' } });
      prop('pack:vv-smith', fx - 3.1, 0.02, -hd + 0.9, 0, { name: 'Cocho de água', collider: 'box', level: 0, surface: 'wood', params: { k: 'trough' } });
      prop('pack:vv-smith', -hw + 0.55, 0.02, 0.8, PI / 2, { name: 'Armeiro (espadas e ferraduras)', collider: 'box', level: 0, surface: 'wood', params: { k: 'rack' } });
      prop('pack:vv-smith', fx + 1.2, 0.02, -hd + 0.95, 0.3, { name: 'Carvão', collider: 'box', level: 0, surface: 'stone', params: { k: 'coal' } });
      prop('pack:vv-smith', fx - 1.5, 0.02, -hd + 0.75, 0, { name: 'Barril de têmpera', collider: 'box', level: 0, surface: 'wood', params: { k: 'quench' } });
      const shop = shopData('weapons', 'medieval', { name: 'Oficina do ferreiro' });
      B.item('shop-counter', X(-hw + 2.4), 0.02, hd - 1.1, rot(PI), { level: 0, name: 'Balcão do ferreiro', extra: { interact: { type: 'shop', state: 'closed', shop } } });
      item('weapon-rack', hw - 0.35, 0.02, 0.9, -PI / 2, { level: 0 }); item('crate-wood', hw - 0.6, 0.02, hd - 0.7, 0.2, { level: 0 }); item('barrel-wine', -hw + 0.6, 0.02, -hd + 0.7, 0, { level: 0 }); item('sack', -hw + 1.3, 0.02, -hd + 0.6, 0.2, { level: 0 });
      const vp = B.V(X(fx - 0.7), 0.02, -0.2);
      vendor = { pos: vp, local: [X(fx - 0.7), -0.2], name: 'Ferreiro', role: 'blacksmith', shop, facing: Math.atan2(Math.cos(B.th), Math.sin(B.th)) };
      // alpendre: espadas e enxadas em exposição, barris e lenha
      item('barrel-wine', -hw + 0.7, 0.02, hd + por - 0.8, 0.3, { level: 0 }); item('crate-wood', hw - 0.8, 0.02, hd + por - 0.7, 0.2, { level: 0 });
      B.prop('pack:vv-prop', X(-hw + 0.3 + 0.0), 2.2 - 0.12, hd + por - 0.25 + 0.0, rot(0), { name: 'Placa: Ferreiro', collider: 'none', level: 0, noCompanions: true, params: { k: 'sign', s: 'smith', v: 0 } });
    }
    rooms.push({ type: 'hall', label: 'Oficina', L: 0, x0: -hw + 0.4, x1: hw - 0.4, z0: -hd + 0.4, z1: hd - 0.4 });
    title = 'Oficina do ferreiro';
  }
  if (decay) for (const e of B.ents) if (e.kind === 'prop' && (e.primitive === 'pack:vv-shell' || e.primitive === 'pack:vv-roofkit')) { e.params = { b: e.primitive, p: e.params }; e.primitive = 'pack:h3-rot'; }
  // fumaça da chaminé (um emissor; o gerador pode removê-lo nas casas de longe)
  if (lights && chimTop && o.smoke !== false) {
    const sm = B.emitter(chimTop[0], chimTop[1] + 0.2, chimTop[2], { effect: 'smoke', size: [0.5, 1.6, 0.5], intensity: type === 'C' ? 0.5 : 0.32, color: '#8d8a84', level: 0, name: 'Fumaça da chaminé' });
    sm.smoke = true;
  }
  const ext = type === 'A' ? { x0: -hw - L.ov, x1: hw + L.ov, z0: -hd - L.ov, z1: hd + L.ov + 0.7 } : type === 'B' ? { x0: -hw - L.ov, x1: hw + L.ov, z0: -hd - L.ov, z1: hd + L.jet + L.ov + 0.7 } : { x0: -hw - L.ov, x1: hw + L.ov, z0: -hd - L.ov, z1: hd + L.porch + 0.2 };
  const dp = openingPose(L, L.door, mir), outD = (type === 'C' ? L.porch : 0) + 0.9;
  return {
    entities: B.ents, groupId, type, scale: sc, size: [w, d], local: ext, builder: B, title,
    doorWorld: B.P(dp.x, dp.z), doorOut: B.P(dp.x, dp.z + outD), doorLocal: [dp.x, dp.z + outD],
    vendor, trade, height: L.topY + L.roofH, floors: L.floors, chimney: chimTop ? B.V(chimTop[0], chimTop[1], chimTop[2]) : null,
    building: { rooms, builder: B, size: [w, d], floors: L.floors, groupId },
  };
}
