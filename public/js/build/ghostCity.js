// V8 (H2, 8.2.3) — CIDADE FANTASMA no estilo PRIPYAT (estruturalmente intacta, mas parada no tempo). Substitui o 'horror-city': por padrão (e em
// "Pripyat (dia nublado)") gera a cidade soviética abandonada; o estilo antigo (neblina/noite, cinzas, crimes) continua no seletor como
// "Neblina / noite (antigo)" (layout 'silent', ou 'silent:<formato>') e produz o mesmo mapa de antes (teste de hash em tools/qa/tests/x5_h2_hash.mjs).
// Usa o gerador da cidade (genCityV5 com horror:true) e os ganchos o.hooks.{vacant,street} — nenhuma lógica nova no city.js além do o.floorBag:
//   - avenidas VAZIAS (sem moradores nem cenas de crime), blocos de 4 a 8 andares com vidros sujos/quebrados, hospital e escola mantidos;
//   - quadra vazia vira PARQUE DE DIVERSÕES enferrujado (roda-gigante parada + carrossel inclinado) ou POSTO DE GASOLINA abandonado, ou terreno
//     tomado pelo mato; concreto com ferrugem escorrida/tinta descascando/manchas de umidade (decalques de um atlas único), asfalto rachado com
//     mato e mudas nascendo (decalques + tufos fundidos), carros enferrujados de portas abertas, carrinhos de compras tombados, placas tortas,
//     fios arrebentados nas fachadas e hera nas paredes (engine/ivy.js, parede.ivy = 'on');
//   - céu cinza-chumbo #6e7b8b (preset 'pripyat'), névoa cinza-esverdeada, sem energia (luzes apagadas);
//   - 1–3 portas de casas (porta de entrada de madeira: aceita olho mágico e batidas) com um monstro atrás, marcadas só para o mestre.
import { registerMapType, MAP_TYPES, makeRng, r3 } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { genCityV5, CITY_LAYOUTS, CITY_COUNTS, AUTO_TABLES } from './city.js';
import { monsterSpawn } from '../horror/acts.js';
import { SKY_PARAMS, SKY_PRESETS } from '../engine/sky.js';
import './horrorProps3.js';
import './garageAssets.js'; // tambor de óleo (oil-drum) do posto
import { applyTransit } from './cityTransit.js'; // V9 (3.2): metrô depois de o mapa pronto (sem trânsito: cidade abandonada)

const PI = Math.PI, SIZE_I = { small: 0, medium: 1, large: 2 };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const overlap = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

// ---------------------------------------------------------------- céu: dia nublado cinza-chumbo (#6e7b8b), registrado nas duas listas do motor
SKY_PARAMS.pripyat ||= { coverage: 0.93, dark: 0.3, sun: 0.28, hemi: 1.12, shadow: 0.3, gray: 0.8, dim: 0.86, haze: 0.004, hideSun: 1, tint: [0.43, 0.48, 0.545], tintStrength: 0.34 };
if (!SKY_PRESETS.some(p => p.id === 'pripyat')) SKY_PRESETS.push({ id: 'pripyat', label: '🏭 Pripyat (cinza-chumbo #6e7b8b)', time: 13 });

// ---------------------------------------------------------------- objetinhos fundidos por célula de 28 m (tufos, mudas): sem tick, sem colisão
function fuse(ents, decor, name) {
  const cells = new Map();
  for (const d of decor) { const key = `${Math.floor(d.x / 28)}|${Math.floor(d.z / 28)}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(d); }
  for (const list of cells.values()) {
    const cx = list.reduce((s, e) => s + e.x, 0) / list.length, cz = list.reduce((s, e) => s + e.z, 0) / list.length, cy = Math.min(...list.map(e => e.y));
    const items = list.map(e => ({ id: e.id, p: e.p || {}, x: r3(e.x - cx), y: r3(e.y - cy), z: r3(e.z - cz), r: r3(e.r || 0), s: null }));
    ents.push(createEntity('prop', { name, primitive: 'pack:tower-decor', params: { items }, position: [r3(cx), r3(cy), r3(cz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true }));
  }
}
const ptAt = (s, u, off) => (s.axis === 'x' ? [s.a + (s.b - s.a) * u, s.c + off] : [s.c + off, s.a + (s.b - s.a) * u]);
const prop = (ents, name, primitive, x, y, z, rot, params, extra = {}) => { const e = createEntity('prop', { name, primitive, params, position: [r3(x), r3(y), r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, ...extra }); ents.push(e); return e; };

// ---------------------------------------------------------------- decalques (uma entidade com uma malha; atlas: 0..3 ferrugem, 4..7 tinta, 8..11 rachaduras, 12..15 umidade)
function decalEnt(ents, name, cx, cz, list) { if (list.length) prop(ents, name, 'pack:h3-decals', cx, 0, cz, 0, { list }, { locked: true }); }

// ---------------------------------------------------------------- quadras vazias: parque de diversões, posto de gasolina, terreno tomado pelo mato
function vacantLot(b, ctx, st) {
  const { ents, R, lib, o } = ctx, I = b.inner, cx = (I.x0 + I.x1) / 2, cz = (I.z0 + I.z1) / 2, w = I.x1 - I.x0, d = I.z1 - I.z0;
  if (!lib) return false;
  const decor = [];
  const rr = (m) => [R.range(I.x0 + m, I.x1 - m), R.range(I.z0 + m, I.z1 - m)];
  const tufts = n => { for (let k = 0; k < n; k++) { const [x, z] = rr(1); decor.push({ id: 'pack:h3-tuft', p: { k: R.pick(['tuft', 'tuft', 'weed', 'weed', 'shrub', 'sapling']), v: R.int(0, 3) }, x, y: 0.05, z, r: R.range(0, 6.28) }); } };
  const crackList = (n, y = 0.062) => { const list = []; for (let k = 0; k < n; k++) { const [x, z] = rr(1.5); list.push([R.pick([8, 9, 10, 11, 8, 9]), x - cx, y, z - cz, R.range(0, 6.28), R.range(2, 4.5), R.range(2, 4.5), 1]); } return list; };
  const keep = [];   // áreas das atrações (x, z, raio): as árvores ficam longe delas
  const liveTrees = (n, m = 2) => { for (let k = 0, t = 0; k < n && t < n * 14; t++) { const [x, z] = rr(m); if (keep.some(q => Math.hypot(q[0] - x, q[1] - z) < q[2]) || ents.some(e => e.kind === 'prop' && e.primitive === 'tree' && Math.hypot(e.position[0] - x, e.position[2] - z) < 3.2)) continue; lib.tree(ents, R, x, z, R.pick(['birch', 'birch', 'oak', 'pine']), 'autumn', { h: R.range(6, 10) }); k++; } };
  const rustyCar = (x, z, rot, open = R.pick(['l', 'r', 'b', 'n'])) => prop(ents, 'Carro enferrujado (portas abertas)', 'pack:h3-car', x, 0.05, z, rot, { v: R.int(0, 5), open, kind: R.chance(0.2) ? 'van' : 'sedan' }, { collider: 'box', surface: 'metal' });
  if (!st.park && w >= 26 && d >= 26 && !(o.pripyatPark === false)) {
    st.park = { x: r3(cx), z: r3(cz), w: r3(w), d: r3(d) };
    lib.floor(ents, 'Pavimento do parque (rachado)', cx, 0.03, cz, w - 2, d - 2, 'concrete', { t: 0.04, color: '#6c6f6a' });
    const fr = Math.min(8.6, Math.min(w, d) * 0.3);
    keep.push([cx - w * 0.16, cz - d * 0.1, fr + 5], [cx + w * 0.2, cz + d * 0.17, 9]);
    prop(ents, 'Roda-gigante parada (enferrujada)', 'pack:h3-ferris', cx - w * 0.16, 0.04, cz - d * 0.1, R.pick([0, PI / 2]), { r: r3(fr), n: 12, v: R.int(0, 3) }, { collider: 'none', surface: 'metal' });
    prop(ents, 'Carrossel inclinado', 'pack:h3-carousel', cx + w * 0.2, 0.04, cz + d * 0.17, R.range(0, 6.28), { r: 4.2, v: R.int(0, 3) }, { collider: 'none', surface: 'metal' });
    for (let k = 0; k < 4; k++) { const [x, z] = rr(4); lib.item(ents, 'bench-wood', x, 0.05, z, R.range(0, 6.28), { name: 'Banco podre', collider: 'none' }); }
    for (const [fx0, fz0, fx1, fz1] of [[I.x0, I.z0, I.x1, I.z0], [I.x0, I.z1, I.x1, I.z1], [I.x0, I.z0, I.x0, I.z1], [I.x1, I.z0, I.x1, I.z1]]) lib.fenceLine(ents, fx0, fz0, fx1, fz1, 'iron', 2.1, (x, z) => Math.hypot(x - cx, z - I.z1) < 5 || R.chance(0.22));
    liveTrees(5, 3); tufts(Math.round(w * d / 22)); decalEnt(ents, 'Rachaduras do parque', cx, cz, crackList(Math.round(w * d / 45)));
    b.type = 'amusement';
  } else if (!st.gas && w >= 20 && d >= 16) {
    const gw = 13, gd = 10.5;
    st.gas = { x: r3(cx), z: r3(I.z1 - gd / 2 - 2), kind: 'posto' };
    lib.floor(ents, 'Pátio do posto', cx, 0.03, cz, w - 1, d - 1, 'asphalt', { t: 0.04, color: '#4d4f4c' });
    keep.push([cx, I.z1 - gd / 2 - 2, 11]);
    prop(ents, 'Posto de gasolina abandonado', 'pack:h3-gas', cx, 0.05, I.z1 - gd / 2 - 2, 0, { w: gw, d: gd, v: R.int(0, 3) }, { collider: 'none', surface: 'metal' });
    rustyCar(cx - 3, I.z1 - 7.5, R.range(-0.2, 0.2) + PI / 2, 'l'); if (R.chance(0.6)) rustyCar(cx + 6.5, I.z1 - 9, R.range(0, 6.28), 'b');
    for (let k = 0; k < 2; k++) lib.item(ents, 'oil-drum', cx + R.range(-9, 9), 0.05, I.z0 + R.range(2, 6), R.range(0, 6.28), { name: 'Barril enferrujado', params: { color: '#6b3a1f' } });
    liveTrees(4, 2.5); tufts(Math.round(w * d / 24)); decalEnt(ents, 'Rachaduras do posto', cx, cz, crackList(Math.round(w * d / 40)));
    b.type = 'gas';
  } else {
    lib.floor(ents, 'Terreno tomado pelo mato', cx, 0.03, cz, w - 3, d - 3, 'gravel', { t: 0.03, color: '#5f6a4a' });
    liveTrees(R.int(5, 9), 2); tufts(Math.round(w * d / 14));
    for (let k = 0; k < 2; k++) { const [x, z] = rr(3); rustyCar(x, z, R.range(0, 6.28)); }
    for (let k = 0; k < R.int(1, 3); k++) { const [x, z] = rr(2); prop(ents, 'Carrinho de compras tombado', 'pack:h3-cart', x, 0.05, z, R.range(0, 6.28), { v: R.int(0, 2) }); }
    for (let k = 0; k < 3; k++) { const [x, z] = rr(2); lib.item(ents, R.pick(['debris', 'trash-bags', 'plastic-crate']), x, 0.05, z, R.range(0, 6.28), {}); }
    decalEnt(ents, 'Rachaduras do terreno', cx, cz, crackList(Math.round(w * d / 70)));
    b.type = 'lot'; st.lots++;
  }
  fuse(ents, decor, 'Mato e mudas (Pripyat)');
  return true;
}

// ---------------------------------------------------------------- ruas e fachadas
function height(ents, groupId) { let h = 0; for (const e of ents) if (e.groupId === groupId && e.kind === 'wall') h = Math.max(h, (+e.bottom || 0) + (+e.height || 0)); return h || 9; }
function dressStreets(ctx, st) {
  const { ents, R, segs, occ, lib, si, built } = ctx;
  if (!lib) return;
  const S = R.shuffle(segs.filter(s => !s.river)), decor = [];
  if (!S.length) return;
  const free = bx => !occ.some(q => overlap(bx, q));
  const box = (x, z, rx, rz) => ({ x0: x - rx, x1: x + rx, z0: z - rz, z1: z + rz });
  // asfalto rachado (decalques deitados), manchas d'água e mato brotando nas rachaduras e no meio-fio
  for (const s of segs) {
    if (s.river) continue;
    const len = s.b - s.a, mid = (s.a + s.b) / 2, cx = s.axis === 'x' ? mid : s.c, cz = s.axis === 'x' ? s.c : mid, list = [];
    const n = Math.max(2, Math.round(len * s.w / 55));
    for (let k = 0; k < n; k++) {
      const [x, z] = ptAt(s, R.range(0.04, 0.96), R.range(-s.w / 2 + 0.8, s.w / 2 - 0.8));
      list.push([R.pick([8, 9, 10, 11]), x - cx, 0.072, z - cz, R.range(0, 6.28), R.range(2.4, 5.5), R.range(2.4, 5.5), 1]);
      if (R.chance(0.35)) list.push([R.pick([12, 13, 14, 15]), x - cx + R.range(-3, 3), 0.071, z - cz + R.range(-3, 3), R.range(0, 6.28), R.range(2, 4), R.range(2, 4), 1]);
      if (R.chance(0.7)) decor.push({ id: 'pack:h3-tuft', p: { k: R.pick(['tuft', 'weed', 'weed', 'sapling', 'tuft']), v: R.int(0, 3) }, x: x + R.range(-1, 1), y: 0.06, z: z + R.range(-1, 1), r: R.range(0, 6.28) });
    }
    const m = Math.round(len / 5);
    for (let k = 0; k < m; k++) { const [x, z] = ptAt(s, R.range(0.02, 0.98), (R.chance(0.5) ? 1 : -1) * (s.w / 2 - R.range(0.2, 0.9))); decor.push({ id: 'pack:h3-tuft', p: { k: R.pick(['tuft', 'weed', 'weed']), v: R.int(0, 3) }, x, y: 0.06, z, r: R.range(0, 6.28) }); }
    decalEnt(ents, 'Asfalto rachado e poças secas', cx, cz, list);
  }
  // carros enferrujados de portas abertas (meio-fio e algumas faixas), carrinhos tombados, placas tortas
  const nCar = [9, 16, 26][si] ?? 16, nCart = [4, 7, 11][si] ?? 7, nSign = [5, 8, 12][si] ?? 8;
  for (let k = 0, t = 0; k < nCar && t < nCar * 8; t++) {
    const s = S[t % S.length], u = R.range(0.12, 0.88), curb = R.chance(0.75), off = curb ? (R.chance(0.5) ? 1 : -1) * (s.w / 2 - 2.1) : R.range(-s.w / 2 + 2.4, s.w / 2 - 2.4);
    const [x, z] = ptAt(s, u, off), rot = (s.axis === 'x' ? PI / 2 : 0) + (curb ? (R.chance(0.5) ? 0 : PI) + R.range(-0.08, 0.08) : R.range(-0.5, 0.5));
    const bx = box(x, z, 1.4, 2.7);
    if (s.axis === 'x') { bx.x0 = x - 2.7; bx.x1 = x + 2.7; bx.z0 = z - 1.4; bx.z1 = z + 1.4; }
    if (!free(bx)) continue;
    occ.push(bx);
    prop(ents, 'Carro enferrujado (portas abertas)', 'pack:h3-car', x, 0.05, z, rot, { v: R.int(0, 5), open: R.pick(['l', 'r', 'b', 'b', 'n']), kind: R.chance(0.15) ? 'van' : 'sedan', flat: R.chance(0.4) ? 1 : 0 }, { collider: 'box', surface: 'metal' });
    k++;
  }
  for (let k = 0, t = 0; k < nCart && t < nCart * 6; t++) {
    const s = S[(t * 3 + 1) % S.length], [x, z] = ptAt(s, R.range(0.1, 0.9), R.range(-s.w / 2 + 1, s.w / 2 - 1));
    const bx = box(x, z, 0.9, 0.9); if (!free(bx)) continue; occ.push(bx);
    prop(ents, 'Carrinho de compras tombado', 'pack:h3-cart', x, 0.05, z, R.range(0, 6.28), { v: R.int(0, 2) }); k++;
  }
  for (let k = 0, t = 0; k < nSign && t < nSign * 6; t++) {
    const s = S[(t * 5 + 2) % S.length], side = R.chance(0.5) ? 1 : -1, [x, z] = ptAt(s, R.range(0.06, 0.94), side * (s.w / 2 + 0.9));
    const bx = box(x, z, 0.6, 0.6); if (!free(bx)) continue; occ.push(bx);
    prop(ents, 'Placa torta', 'pack:h3-sign', x, 0.05, z, (s.axis === 'x' ? PI / 2 : 0) + (side > 0 ? 0 : PI) + R.range(-0.4, 0.4), { v: R.int(0, 4) }, { collider: 'none' }); k++;
  }
  fuse(ents, decor, 'Mato e mudas nas ruas (Pripyat)');
  // fachadas: ferrugem escorrida, tinta descascando, umidade; vidros sujos/quebrados; fios arrebentados; hera
  const wallsBy = new Map(), winBy = new Map();
  for (const e of ents) { if (!e.groupId) continue; if (e.kind === 'wall') { if (!wallsBy.has(e.groupId)) wallsBy.set(e.groupId, []); wallsBy.get(e.groupId).push(e); } else if (e.kind === 'window') { if (!winBy.has(e.groupId)) winBy.set(e.groupId, []); winBy.get(e.groupId).push(e); } }
  let nIvy = 0, nDirty = 0, nBroken = 0, nFacade = 0;
  for (const p of built) {
    const g = p.res?.groupId, r = p.rect; if (!g || !r) continue;
    const H = height(ents, g), cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, list = [];
    for (const [nx, nz, len, px, pz] of [[0, 1, r.x1 - r.x0, cx, r.z1], [0, -1, r.x1 - r.x0, cx, r.z0], [1, 0, r.z1 - r.z0, r.x1, cz], [-1, 0, r.z1 - r.z0, r.x0, cz]]) {
      const yaw = Math.atan2(nx, nz), tx = nz, tz = -nx;
      const area = len * H, put = (cell, u, y, w, h) => list.push([cell, px + tx * u + nx * 0.24 - cx, y, pz + tz * u + nz * 0.24 - cz, yaw, w, h, 0]);
      for (let k = 0, n = clamp(Math.round(area / 55), 1, 9); k < n; k++) { const h = clamp(R.range(2.5, 6.5), 1, H * 0.85); put(R.int(0, 3), R.range(-len / 2 + 1, len / 2 - 1), H - 0.2 - h / 2, R.range(1.1, 2.4), h); }
      for (let k = 0, n = clamp(Math.round(area / 90), 0, 6); k < n; k++) put(R.int(4, 7), R.range(-len / 2 + 1.5, len / 2 - 1.5), R.range(1.5, Math.max(1.8, H - 1.5)), R.range(1.8, 3.6), R.range(1.6, 3.4));
      for (let k = 0, n = clamp(Math.round(len / 7), 1, 5); k < n; k++) put(R.int(12, 15), R.range(-len / 2 + 1.5, len / 2 - 1.5), R.range(0.5, 0.9), R.range(2, 4), R.range(0.9, 1.4));
    }
    decalEnt(ents, 'Ferrugem escorrida e tinta descascando', cx, cz, list); nFacade++;
    for (const w of winBy.get(g) || []) { const q = R.next(); if (q < 0.22) { w.state = 'broken'; nBroken++; } else if (q < 0.55) { w.glass = '#6d7776'; nDirty++; } }
    if (R.chance(0.42)) { for (const e of wallsBy.get(g) || []) if ((e.level ?? 0) === 0) e.ivy = 'on'; nIvy++; }
    if (R.chance(0.4)) {      // fio arrebentado pendurado numa fachada
      const sides = [[0, 1, cx + R.range(-3, 3), r.z1], [0, -1, cx + R.range(-3, 3), r.z0], [1, 0, r.x1, cz + R.range(-3, 3)], [-1, 0, r.x0, cz + R.range(-3, 3)]], [nx, nz, px, pz] = R.pick(sides), hh = Math.min(H - 0.6, R.range(4.5, 8));
      prop(ents, 'Fios arrebentados', 'pack:h3-wire', px + nx * 0.08, 0, pz + nz * 0.08, Math.atan2(-nz, nx), { pts: [[0, r3(hh), 0], [1.7, r3(hh - 1.0), 0.9], [3.4, 0.12, 1.7]], torn: 1 });
    }
  }
  st.facades = { decals: nFacade, ivy: nIvy, dirty: nDirty, broken: nBroken };
}

// ---------------------------------------------------------------- portas com monstro atrás (só para o mestre; porta de entrada fechada de uma casa)
function monsterDoors(out, seed) {
  const R = makeRng(`${seed}-pripyat-monstros`), ents = out.entities, found = [];
  const houses = R.shuffle((out.city.buildings || []).filter(b => /^house|^mansion|^apartment/.test(b.kind) && b.groupId));
  for (const b of houses) {
    if (found.length >= 3) break;
    const door = ents.find(e => e.kind === 'door' && e.groupId === b.groupId && /entrada/i.test(e.name || ''));
    if (!door || door.state === 'destroyed') continue;
    const mx = (door.a[0] + door.b[0]) / 2, mz = (door.a[1] + door.b[1]) / 2, dx = door.b[0] - door.a[0], dz = door.b[1] - door.a[1], l = Math.hypot(dx, dz) || 1;
    let nx = -dz / l, nz = dx / l; if ((b.x - mx) * nx + (b.z - mz) * nz < 0) { nx = -nx; nz = -nz; }      // para dentro da casa
    const x = mx + nx * 1.3, z = mz + nz * 1.3;
    door.state = 'closed'; door.gmNote = 'Há um monstro logo atrás desta porta (porta de entrada fechada; olho mágico e batidas pelo menu do mestre).';
    const mon = monsterSpawn(x, +door.bottom || 0.04, z, R, { level: 0, groupId: b.groupId, facing: Math.atan2(-nz, -nx), name: 'Monstro (atrás da porta)' });
    mon.gmNote = 'Monstro escondido atrás da porta fechada — sem disparo automático.';
    ents.push(mon, createEntity('note', { name: 'Porta marcada', title: 'Porta com monstro atrás', text: 'Há um monstro logo atrás desta porta de entrada (o olho mágico mostra só o corredor). Use "Bater forte" no menu da porta para assustar os jogadores.', icon: '🚪', position: [r3(mx), +door.bottom || 0.04, r3(mz)], hidden: true, level: 0 }));
    found.push({ groupId: b.groupId, x: r3(mx), z: r3(mz), kind: b.kind });
  }
  return found;
}

// ---------------------------------------------------------------- gerador
function genPripyat(o, R) {
  const shape = CITY_LAYOUTS.some(l => l[0] === o.layout) ? o.layout : undefined;
  const st = { park: null, gas: null, lots: 0, facades: null };
  const si = SIZE_I[o.size] ?? 1;
  const out = genCityV5({
    ...o, auto: o.auto || { ...AUTO_TABLES['horror-city'], apartment: [2, 4, 6], 'house-small': [3, 4, 6], 'house-large': [1, 2, 3], mansion: [0, 1, 1], 'hx-asylum': [0, 0, 0], 'hx-funeral': [0, 0, 0], 'hx-motel': [0, 1, 1] }, layout: shape, horror: true, pripyat: true, powerOff: o.powerOff ?? true, lights: false, floorBag: [4, 5, 6, 7, 8], extraBlocks: (o.extraBlocks || 0) + 3,
    hooks: { vacant: (b, ctx) => vacantLot(b, ctx, st), street: ctx => dressStreets(ctx, st), ...(o.hooks || {}) },
  }, R);
  // avenidas, escola, hospital e lojas vazios: sem funcionários nem corpos; só ficam os moradores PARADOS DENTRO das casas (a cidade congelada no tempo)
  const homes = new Set((out.city.buildings || []).filter(b => /^house|^mansion|^apartment/.test(b.kind)).map(b => b.groupId));
  out.entities = out.entities.filter(e => !(e.kind === 'token' && (e.corpse || (e.npc && !homes.has(e.groupId)))));
  out.city.npcs = out.entities.filter(e => e.kind === 'token' && e.npc).length;
  const sc = out.scene;
  sc.name = 'Cidade fantasma (Pripyat)';
  sc.environment = { vista: 'skyline', sky: true, skyPreset: 'pripyat', timeOfDay: 13, ambient: 1.0, fog: { enabled: true, color: '#7d8a82', density: 0.011, height: 9, falloff: 0.18, noise: 0.5 } };
  sc.vision = { fogOfWar: true, globalLight: true };
  sc.weather = { type: 'none', intensity: 0.5 };
  sc.background = { color: '#6e7b8b' };
  sc.ivy = { mode: 'off', density: 1.2 };
  const md = monsterDoors(out, o.seed ?? 'pripyat');
  out.city.pripyat = { park: st.park, gas: st.gas, lots: st.lots, facades: st.facades, monsterDoors: md, floors: '4-8', sky: '#6e7b8b' };
  return applyTransit(out, o, { style: 'fantasma', traffic: false });
}

// ---------------------------------------------------------------- registro (despachante: 'silent' e 'silent:<formato>' = cidade fantasma antiga, sem recarregar)
const prev = MAP_TYPES.find(t => t.id === 'horror-city');
registerMapType({
  ...(prev || { id: 'horror-city', label: 'Cidade fantasma', icon: '🌆', cat: 'terror', counts: CITY_COUNTS }), counts: prev?.counts || CITY_COUNTS,
  layouts: [['pripyat', 'Pripyat (dia nublado) — formato automático'], ['silent', 'Neblina / noite (antigo)'], ...CITY_LAYOUTS.map(l => [l[0], `Pripyat — ${l[1]}`])],
  desc: 'Cidade soviética abandonada, parada no tempo (estilo Pripyat): avenidas vazias, blocos de 4 a 8 andares com vidros sujos, parque de diversões enferrujado (roda-gigante parada, carrossel inclinado), posto de gasolina, escola e hospital vazios, asfalto rachado com mato, ferrugem escorrida, carros de portas abertas e hera nas paredes, sob céu cinza-chumbo. Portas com monstro atrás marcadas para o mestre. O estilo antigo (neblina/noite) continua em "Neblina / noite (antigo)"',
}, (o, R) => {
  const L = String(o.layout || '');
  if (L === 'silent' || L.startsWith('silent:')) return applyTransit(genCityV5({ ...o, layout: L.slice(7) || undefined, horror: true, powerOff: o.powerOff ?? false }, R), o, { style: 'fantasma', traffic: false });
  return genPripyat(o, R);
});
export { genPripyat };
