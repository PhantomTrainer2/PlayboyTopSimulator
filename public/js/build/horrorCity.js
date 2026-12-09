// V7 (pacote T, itens 3, 20, 21 e 22) — cidade fantasma estilo Silent Hill e o "depois" das vilas/cidades de terror.
// Dados puros (sem THREE/DOM): roda no gerador (lista de entidades antes de criar) e no Node.
//  - construções novas da cidade fantasma (EXTRA_BUILDINGS + CITY_KINDS): delegacia (celas, sala dos investigadores,
//    provas), motel de beira de estrada (quartos), lanchonete 24 h, funerária (capela e necrotério) e hospital
//    psiquiátrico abandonado — todas com interior cheio e "deterioradas" depois;
//  - ganchos da cidade (build/city.js → o.hooks): quadra vazia vira casas abandonadas ou terreno cercado com carcaças
//    de carro e uma árvore com enforcado (nenhum lote vazio); ruas com barricadas, carros batidos, viatura, cartazes de
//    desaparecidos nos postes, cenas de crime com fita, abismo onde a rua acaba (a cidade "termina" na névoa);
//  - horrorAfter: interiores deteriorados (papéis, cadeiras tombadas, bilhetes, portas trancadas com aviso), NPCs
//    perturbados (horror/acts.js → hauntPeople), cenas em loop, monstros aleatórios em lugares escolhidos, corpos com
//    ragdoll (no chão, nas macas, no necrotério), enforcados nas árvores e nos tetos;
//  - silentScene: névoa densa e clara de dia ("mundo da névoa") com cinzas caindo — ou a noite escura (pela semente).
import { registerRoomType, registerFootprints, EXTRA_BUILDINGS, buildFromPlan, makeRng, r3, PACK_FOOTPRINTS as PACK, overlap, itemBox } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { hauntPeople, sceneTokens, corpseToken, hangedToken, monsterSpawn } from '../horror/acts.js';
import { findRooms, decorate, applyDecor } from './horrorDecor.js';

registerFootprints({
  'missing-poster': [0.4, 0.05, 0, 'Cartaz de desaparecido', 'none'], 'police-tape': [3, 0.3, 0, 'Fita de isolamento', 'none'],
  'road-chasm': [8, 6, 0, 'Abismo na rua'], 'paper-litter': [1.4, 1.4, 0, 'Papéis espalhados', 'none'], 'shovel-dirt': [1, 0.8, 0, 'Pá fincada na terra', 'none'],
  'barricade-wood': [2.5, 0.3, 0, 'Barricada'], 'meat-hook-ceiling': [0.2, 0.2, 0, 'Gancho no teto', 'none'],
});
for (const [id, v] of Object.entries({ 'police-car': [1.9, 4.6, 0, 'Viatura abandonada'], 'road-barrier': [2, 0.5, 0, 'Barreira'], 'fence-chainlink': [3, 0.1, 0, 'Alambrado'] })) if (!PACK[id]) registerFootprints({ [id]: v });

const pick = (R, a) => a[Math.floor(R.next() * a.length)];
const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const wallMany = (F, ids, n = 99) => { let k = 0; for (const id of ids) { if (k >= n) break; if (F.wallItem(id)) k++; } return k; };

// ------------------------------------------------------------------ cômodos novos (só modernos)
const T = (type, def) => registerRoomType(type, def);
T('hx-bullpen', { label: 'Sala dos investigadores', hub: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F } = ctx; const i = F.inner;
  const desks = F.grid('desk-office', { x0: i.x0 + 0.9, x1: i.x1 - 0.9, z0: i.z0 + 1.4, z1: i.z1 - 1.0, rot: 0, gapX: 1.4, gapZ: 1.7, max: 6 });
  for (const d of desks) { F.deco('office-chair', d.x, d.z + 0.62, Math.PI, {}); F.deco('computer', d.x - 0.3, d.z - 0.05, 0, { y: 0.76 }); }
  const s = F.wallSpot(1.9, 0.1, false, ['back', 'left', 'right']); if (s) F.deco('whiteboard', s.x, s.z, s.rot, {});
  wallMany(F, ['filing-cabinet', 'filing-cabinet', 'locker', 'filing-cabinet', 'potted-plant']);
} });
T('hx-cells', { label: 'Celas', leaf: true, windows: false, floor: { modern: 'concrete', medieval: 'stone' }, furnish(ctx) {
  const { F } = ctx; const i = F.inner;
  // grades atravessando o cômodo a 2/3 da profundidade: celas no fundo, corredor na frente
  const zb = i.z0 + (i.z1 - i.z0) * 0.62;
  for (let x = i.x0 + 1; x <= i.x1 - 1 + 1e-6; x += 2) F.place('prison-bars', x, zb, 0, { force: true, name: 'Grades da cela' });
  const cells = Math.max(1, Math.floor((i.x1 - i.x0) / 3));
  for (let k = 0; k < cells; k++) {
    const cx = i.x0 + (k + 0.5) * (i.x1 - i.x0) / cells;
    F.place('bed-single', cx - 0.5, i.z0 + 1.05, 0, { force: true });
    F.place('toilet', cx + 0.75, i.z0 + 0.45, 0, { force: true });
  }
} });
T('hx-evidence', { label: 'Sala de provas', leaf: true, windows: false, floor: { modern: 'concrete', medieval: 'stone' }, furnish(ctx) {
  wallMany(ctx.F, ['locker', 'filing-cabinet', 'supply-crate', 'safe', 'locker', 'supply-crate', 'filing-cabinet']);
  ctx.F.centerItem('dining-table');
} });
T('hx-morgue', { label: 'Necrotério', leaf: true, windows: false, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F } = ctx; const i = F.inner;
  F.grid('operating-table', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: i.z0 + 1.0, z1: i.z1 - 1.0, rot: 0, gapX: 1.0, gapZ: 1.0, max: 3, o: { name: 'Mesa do necrotério' } });
  wallMany(F, ['freezer-chest', 'medical-cabinet', 'freezer-chest', 'commercial-sink']);
} });
T('hx-chapel', { label: 'Capela funerária', hub: true, floor: { modern: 'marble', medieval: 'stone' }, furnish(ctx) {
  const { F } = ctx; const i = F.inner;
  const c = F.place('coffin', (i.x0 + i.x1) / 2, i.z0 + 1.6, Math.PI / 2, { name: 'Caixão aberto' });
  if (c) { F.deco('candelabra', c.x - 1.3, c.z, 0, {}); F.deco('candelabra', c.x + 1.3, c.z, 0, {}); }
  F.grid('chair-modern', { x0: i.x0 + 1, x1: i.x1 - 1, z0: i.z0 + 3.2, z1: i.z1 - 1.2, rot: Math.PI, gapX: 0.35, gapZ: 0.9, max: 18 });
} });
T('hx-motel-room', { label: 'Quarto do motel', leaf: true, floor: { modern: 'carpet', medieval: 'planks' }, furnish(ctx) {
  const { F, R } = ctx;
  wallMany(F, ['bed-double', 'nightstand', R.chance(0.5) ? 'old-tv-static' : 'tv-stand', 'wardrobe-modern']);
} });
T('hx-motel-office', { label: 'Recepção do motel', hub: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  wallMany(ctx.F, ['reception-desk', 'waiting-chairs', 'vending-machine', 'potted-plant']);
} });
T('hx-diner', { label: 'Salão da lanchonete', hub: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F } = ctx; const i = F.inner;
  const b = F.wallItem('bar-counter', { sides: ['back'] });
  if (b) for (let k = -1; k <= 1; k++) F.deco('stool', b.x + k * 0.7, b.z + 0.85, 0, {});
  for (let k = 0; k < 3; k++) if (!F.tableSet('restaurant-table', 'chair-modern', 4)) break;
  const s = F.wallSpot(1.3, 0.1, false, ['left', 'right']); if (s) F.deco('menu-board', s.x, s.z, s.rot, { y: 1.4 });
  void i;
} });
T('hx-ward', { label: 'Ala dos internos', leaf: true, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F } = ctx;
  for (let k = 0; k < 4; k++) if (!F.wallItem('hospital-bed', { sides: ['back', 'front'] })) break;
  wallMany(F, ['wheelchair', 'iv-stand', 'medical-cabinet']);
} });
T('hx-padded', { label: 'Cela acolchoada', leaf: true, windows: false, floor: { modern: 'carpet', medieval: 'stone' }, furnish(ctx) {
  const { F } = ctx;
  F.wallItem('bed-single', { sides: ['back'] });
  F.deco('chains-hanging', F.cx, F.cz, 0, {});
} });

// ------------------------------------------------------------------ construções novas
const TITLES = {
  'hx-police': ['Delegacia do 7º Distrito', 'Delegacia de Vale Cinzento', 'Polícia Civil — 13ª DP'],
  'hx-motel': ['Motel Estrela Cadente', 'Motel Recanto do Lago', 'Motel Beira da Névoa'],
  'hx-diner': ['Lanchonete do Zé 24h', 'Diner Lua Cheia', 'Lanchonete Paraíso'],
  'hx-funeral': ['Funerária Paz Eterna', 'Casa Funerária São Lázaro', 'Funerária Descanso'],
  'hx-asylum': ['Hospital Psiquiátrico Vale Sereno', 'Sanatório Santa Úrsula', 'Instituto Vista Alegre'],
};
function plan(kind, W, D) {
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  if (kind === 'hx-police') {
    const zf = z1 - 4.5, xm = x0 + W * 0.55;
    return { W, D, floors: [{ rooms: [
      { x0, x1: xm, z0: zf, z1, type: 'reception' }, { x0: xm, x1, z0: zf, z1, type: 'office' },
      { x0, x1: xm, z0, z1: zf, type: 'hx-bullpen' }, { x0: xm, x1, z0: z0 + (zf - z0) * 0.55, z1: zf, type: 'hx-evidence' }, { x0: xm, x1, z0, z1: z0 + (zf - z0) * 0.55, type: 'hx-cells' },
    ] }], entrance: { x: (xm - x0) / 2, width: 1.6, doorType: 'glass', name: 'Entrada da delegacia' } };
  }
  if (kind === 'hx-motel') {
    const n = Math.round((W - 4.5) / 4.5), rooms = [{ x0, x1: x0 + 4.5, z0, z1, type: 'hx-motel-office' }];
    for (let k = 0; k < n; k++) rooms.push({ x0: x0 + 4.5 + k * 4.5, x1: x0 + 4.5 + (k + 1) * 4.5, z0, z1, type: k % 3 === 2 ? 'bathroom' : 'hx-motel-room' });
    return { W, D, floors: [{ rooms }], entrance: { x: 2.25, width: 1.2, name: 'Recepção do motel' } };
  }
  if (kind === 'hx-diner') {
    const zf = z1 - 6;
    return { W, D, floors: [{ rooms: [{ x0, x1, z0: zf, z1, type: 'hx-diner', storefront: true }, { x0, x1: x0 + W * 0.6, z0, z1: zf, type: 'pro-kitchen' }, { x0: x0 + W * 0.6, x1, z0, z1: zf, type: 'restroom' }] }], entrance: { x: W / 2, width: 1.6, doorType: 'glass', name: 'Entrada da lanchonete' } };
  }
  if (kind === 'hx-funeral') {
    const zf = z1 - 7.5;
    return { W, D, floors: [{ rooms: [{ x0, x1, z0: zf, z1, type: 'hx-chapel' }, { x0, x1: x0 + W * 0.6, z0, z1: zf, type: 'hx-morgue' }, { x0: x0 + W * 0.6, x1, z0, z1: zf, type: 'office' }] }], entrance: { x: W / 2, width: 1.8, name: 'Entrada da funerária' } };
  }
  // hospital psiquiátrico
  const zf = z1 - 4.5, a = x0 + W / 3, b = x0 + 2 * W / 3, zm = z0 + (zf - z0) / 2;
  return { W, D, floors: [{ rooms: [
    { x0, x1: a, z0: zf, z1, type: 'office' }, { x0: a, x1: b, z0: zf, z1, type: 'reception' }, { x0: b, x1, z0: zf, z1, type: 'surgery' },
    { x0, x1: a, z0, z1: zf, type: 'hx-ward' }, { x0: a, x1: b, z0: zm, z1: zf, type: 'corridor' }, { x0: a, x1: b, z0, z1: zm, type: 'hx-padded' }, { x0: b, x1, z0, z1: zf, type: 'hx-ward' },
  ] }], entrance: { x: W / 2, width: 1.8, name: 'Entrada do sanatório' } };
}
const DIMS = { 'hx-police': [[18, 13.5]], 'hx-motel': [[22.5, 7.5]], 'hx-diner': [[13.5, 10.5]], 'hx-funeral': [[13.5, 15]], 'hx-asylum': [[21, 16.5]] };
const LABELS = { 'hx-police': ['Delegacia', '🚓'], 'hx-motel': ['Motel', '🛏️'], 'hx-diner': ['Lanchonete', '🍔'], 'hx-funeral': ['Funerária', '⚰️'], 'hx-asylum': ['Hospital psiquiátrico', '🏚️'] };
for (const kind of Object.keys(DIMS)) {
  EXTRA_BUILDINGS[kind] = o => {
    const R = makeRng(`hx-${kind}-${o.seed}`);
    const [W, D] = DIMS[kind][0];
    const title = pick(R, TITLES[kind]);
    const res = buildFromPlan({ style: 'modern', material: pick(R, kind === 'hx-motel' ? ['plaster', 'wood'] : ['brick', 'concrete', 'plaster']), seed: `${o.seed}-${kind}`, origin: o.origin, rotation: o.rotation, baseY: o.baseY || 0, furnish: o.furnish !== false, roof: kind === 'hx-motel' ? 'gable' : 'flat', power: true, powerOff: true, theme: 'horror', doorType: 'old' },
      { ...plan(kind, W, D), title, prefix: kind + '-' });
    return { entities: res.entities, size: res.size, groupId: res.groupId, title, front: null, building: res };
  };
}
/** Liga os tipos novos ao catálogo da cidade (chamado por build/city.js depois de definir CITY_KINDS). */
export function installHorrorCity({ CITY_KINDS, AUTO_TABLES }) {
  for (const kind of Object.keys(DIMS)) CITY_KINDS[kind] ||= { label: LABELS[kind][0], icon: LABELS[kind][1], extra: kind, dims: DIMS[kind], zone: 'center', theme: true, modern: true };
  AUTO_TABLES['horror-city'] = {
    hospital: [1, 1, 1], school: [1, 1, 1], library: [0, 1, 1], butcher: [1, 1, 1], market: [1, 1, 1], supermarket: [0, 1, 1], mall: [0, 0, 1],
    restaurant: [1, 1, 2], shop: [1, 2, 3], pharmacy: [0, 1, 1], church: [1, 1, 1], 'house-small': [4, 6, 9], 'house-large': [2, 3, 5], mansion: [1, 1, 2], apartment: [0, 1, 1], park: [1, 1, 2],
    'hx-police': [1, 1, 1], 'hx-motel': [0, 1, 1], 'hx-diner': [1, 1, 1], 'hx-funeral': [0, 1, 1], 'hx-asylum': [0, 0, 1],
  };
}

// ------------------------------------------------------------------ cena (névoa de dia com cinzas, ou noite)
/** Variante pela semente: 'fog' (mundo da névoa, de dia, cinzas) ou 'night' (escuridão). */
export const silentVariant = o => (o.silent === 'fog' || o.silent === 'night' ? o.silent : hash(`sh-${o.seed}`) % 5 < 3 ? 'fog' : 'night');
export function silentScene(scene, o) {
  if (silentVariant(o) === 'fog') {
    scene.environment = { sky: true, skyPreset: 'nosun', timeOfDay: 12.5, ambient: 1.0, fog: { enabled: true, color: '#a4a49f', density: 0.012, height: 5, falloff: 0.22, noise: 0.6 } }; // V7 (T, 21): névoa legível (≈40–60 m), não cega
    scene.vision = { fogOfWar: true, globalLight: true };
    scene.background = { color: '#8e8e8a' };
  } else {
    scene.environment = { sky: true, skyPreset: 'night', timeOfDay: 23, ambient: 0.55, fog: { enabled: true, color: '#34383d', density: 0.02, height: 6, falloff: 0.3, noise: 0.6 } };
  }
  scene.weather = { type: 'ash', intensity: 0.6 };
  scene.name = silentVariant(o) === 'fog' ? 'Cidade fantasma (névoa)' : 'Cidade fantasma';
  return scene;
}

// ------------------------------------------------------------------ ganchos da cidade
const LORE = [
  ['Cartaz rasgado', 'PROCURA-SE: Lúcia M., 9 anos. Vista pela última vez perto do lago, de vestido amarelo. Qualquer informação, procure a delegacia.'],
  ['Diário encharcado', 'Dia 12. A névoa não vai embora. O rádio só chia. Ouvi alguém chamando meu nome do lado de fora — com a voz da minha mãe. Ela morreu em 2009.'],
  ['Bilhete na porta', 'NÃO ABRA. Ele está aí dentro. Tranquei com a chave do zelador. Se você ler isso, fuja pela rua do lago.'],
  ['Relatório policial (rasgado)', '"…14 desaparecidos só neste mês… as testemunhas falam de uma sirene às 3h e de uma figura alta com um capuz de metal…"'],
  ['Folha de prontuário', 'Paciente 23 recusa medicação. Diz que as paredes "sangram quando a sirene toca". Transferido para a cela acolchoada. Ninguém o viu sair.'],
  ['Livro de hóspedes do motel', 'Quarto 3: casal, 1 noite. Quarto 5: "não identificado", pagou em moedas antigas. Quarto 7: NÃO ALUGAR. NUNCA MAIS.'],
  ['Recado no espelho (batom)', 'eu vi você ontem à noite. você estava sem rosto.'],
];

/** Ganchos da cidade fantasma (o.hooks): quadras vazias e ruas. */
export function horrorCityHooks(o) {
  return {
    vacant(b, ctx) { return fillVacant(b, ctx); },
    street(ctx) { dressStreets(ctx); },
  };
}

function fillVacant(b, ctx) {
  const { ents, R, lib } = ctx;
  if (!lib) return false;
  const I = b.inner;
  const cx = (I.x0 + I.x1) / 2, cz = (I.z0 + I.z1) / 2;
  // uma casa abandonada grande (vazia de gente, cheia de coisa dentro: decoração forte), o resto do lote vira terreno
  // com carcaças de carro, entulho, árvores mortas e uma árvore com um enforcado — nenhum lote fica vazio
  let house = null;
  if (R.chance(0.7)) {
    const it = lib.makeItem(R.chance(0.6) ? 'house-large' : 'mansion', ctx.o, R, 900 + b.i * 7 + b.j * 13);
    const fit = lib.fitInBlock(b, it, R, 2.5, 2.2);
    if (fit) {
      b.used.push(fit.rect);
      const res = lib.buildItem(it, ctx.o, [r3(fit.cx), r3(fit.cz)], fit.rot, 0);
      if (res) {
        ents.push(...res.entities);
        house = { it, ...fit, res, baseY: 0, blk: b, vacant: true };
        ctx.built.push(house);
        const rooms = findRooms(ents).filter(r => r.L === 0 && r.groupId === res.groupId);
        applyDecor(ents, decorate(ents, rooms, { dirt: true, destruction: true, blood: true, monsters: true, monsterChance: 0.3, darker: true, intensity: 0.8, seed: `${ctx.o.seed}-vazio-${b.i}-${b.j}` }));
      }
    }
  }
  if (!house) lib.floor(ents, 'Terreno baldio', cx, 0.03, cz, I.x1 - I.x0, I.z1 - I.z0, 'gravel', { t: 0.03 });
  const busy = b.used.map(u => ({ x0: u.x0 - 1.5, x1: u.x1 + 1.5, z0: u.z0 - 1.5, z1: u.z1 + 1.5 }));
  const put = (id, x, z, rot, o2 = {}) => { const bx = itemBox(id, x, z, rot, 0.3); if (busy.some(q => overlap(bx, q))) return null; busy.push(bx); return lib.item(ents, id, x, 0.04, z, rot, o2); };
  const rnd = m => [R.range(I.x0 + m, I.x1 - m), R.range(I.z0 + m, I.z1 - m)];
  for (let k = 0, t = 0; k < (house ? 2 : 4) && t < 20; t++) { const [x, z] = rnd(3); if (put('car-wreck', x, z, R.range(0, 6.28))) k++; }
  for (let k = 0, t = 0; k < (house ? 3 : 5) && t < 25; t++) { const [x, z] = rnd(2); if (put(pick(R, ['debris', 'trash-bags', 'broken-furniture', 'dumpster', 'plastic-crate', 'debris']), x, z, R.range(0, 6.28))) k++; }
  for (let k = 0, t = 0; k < 4 && t < 20; t++) { const [x, z] = rnd(1.5); const bx = { x0: x - 1.2, x1: x + 1.2, z0: z - 1.2, z1: z + 1.2 }; if (busy.some(q => overlap(bx, q))) continue; busy.push(bx); lib.tree(ents, R, x, z, 'dead', 'autumn'); k++; }
  // a árvore da forca
  for (let t = 0; t < 20; t++) {
    const [tx, tz] = rnd(3.5);
    const bx = { x0: tx - 2.2, x1: tx + 2.2, z0: tz - 2.2, z1: tz + 2.2 };
    if (busy.some(q => overlap(bx, q))) continue;
    busy.push(bx);
    lib.tree(ents, R, tx, tz, 'dead', 'autumn', { h: 8 });
    const a = R.range(0, 6.28);
    ents.push(hangedToken(tx + Math.cos(a) * 1.15, 0.03, tz + Math.sin(a) * 1.15, 3.4, R, { by: 'hang' }));
    lib.item(ents, 'blood-pool', tx + Math.cos(a) * 1.15, 0.04, tz + Math.sin(a) * 1.15, 0, { collider: 'none' });
    break;
  }
  // grade de ferro na frente da rua (sem fechar tudo: menos objetos)
  lib.fenceLine(ents, I.x0, I.z1, I.x1, I.z1, 'iron', 2.1, x => Math.abs(x - cx) < 2.5 || (house && x > house.rect.x0 - 1 && x < house.rect.x1 + 1));
  b.type = house ? 'residential' : 'lot';
  return true;
}

/** Ruas: barricadas, carros batidos, viaturas, cartazes nos postes, cenas de crime, abismo onde a rua acaba. */
function dressStreets(ctx) {
  const { ents, R, segs, occ, lib, si, total } = ctx;
  if (!lib) return;
  const free = box => !occ.some(q => overlap(box, q));
  const put = (id, x, z, rot, o2 = {}, y = 0.05) => { const bx = itemBox(id, x, z, rot, 0.25); if (!free(bx)) return null; occ.push(bx); return lib.item(ents, id, x, y, z, rot, o2); };
  const segsL = R.shuffle(segs.filter(s => !s.river));
  const nWreck = [5, 9, 14][si] ?? 9, nBar = [2, 4, 6][si] ?? 4, nCrime = [2, 3, 5][si] ?? 3;
  // carros batidos e queimados no meio da rua (objeto, não veículo: não dá para dirigir) e viaturas largadas
  for (let k = 0, t = 0; k < nWreck && t < nWreck * 6; t++) {
    const s = segsL[t % segsL.length]; if (!s) break;
    const u = R.range(0.15, 0.85), along = s.a + (s.b - s.a) * u, off = R.range(-s.w / 2 + 1.6, s.w / 2 - 1.6);
    const [x, z] = s.axis === 'x' ? [along, s.c + off] : [s.c + off, along];
    const rot = (s.axis === 'x' ? Math.PI / 2 : 0) + R.range(-0.7, 0.7);
    if (put(R.chance(0.25) ? 'police-car' : 'car-wreck', x, z, rot, R.chance(0.3) ? { name: 'Carro queimado' } : {})) k++;
  }
  // barricadas em alguns cruzamentos (madeira "INTERDITADO", barreira e cones)
  for (let k = 0, t = 0; k < nBar && t < nBar * 5; t++) {
    const s = segsL[(t * 3 + 1) % segsL.length]; if (!s) break;
    const end = R.chance(0.5) ? s.a + 4 : s.b - 4;
    const [x, z] = s.axis === 'x' ? [end, s.c] : [s.c, end];
    const rot = s.axis === 'x' ? Math.PI / 2 : 0;
    if (!put('barricade-wood', x, z, rot)) continue;
    for (const sg of [-1, 1]) { const dx = s.axis === 'x' ? 0 : sg * 2.2, dz = s.axis === 'x' ? sg * 2.2 : 0; put('traffic-cone', x + dx, z + dz, 0); }
    k++;
  }
  // cartazes de desaparecidos nos postes (1 em cada 2) — virados para a calçada
  for (const e of ents) {
    if (e.primitive !== 'pack:streetlight' || !R.chance(0.55)) continue;
    const a = R.range(0, 6.28);
    lib.item(ents, 'missing-poster', e.position[0] + Math.cos(a) * 0.17, 0, e.position[2] + Math.sin(a) * 0.17, r3(Math.PI / 2 - a), { params: { v: R.int(0, 7), y: r3(R.range(1.3, 1.8)) }, collider: 'none', name: 'Cartaz de desaparecido' });
  }
  // cenas de crime nas calçadas: corpo (token com ragdoll), sangue, fita, papéis
  for (let k = 0, t = 0; k < nCrime && t < nCrime * 6; t++) {
    const s = segsL[(t * 5 + 2) % segsL.length]; if (!s) break;
    const along = s.a + (s.b - s.a) * R.range(0.2, 0.8), off = (s.w / 2 + 1.4) * (R.chance(0.5) ? 1 : -1);
    const [x, z] = s.axis === 'x' ? [along, s.c + off] : [s.c + off, along];
    const bx = { x0: x - 1.8, x1: x + 1.8, z0: z - 1.8, z1: z + 1.8 };
    if (!free(bx)) continue;
    occ.push(bx);
    ents.push(corpseToken(x, 0.06, z, R, { decap: R.chance(0.35) }));
    lib.item(ents, 'blood-pool', x + R.range(-0.4, 0.4), 0.075, z + R.range(-0.4, 0.4), R.range(0, 6.28), { collider: 'none', params: { v: 3, s: 2 } });
    lib.item(ents, 'paper-litter', x + R.range(-1.2, 1.2), 0.07, z + R.range(-1.2, 1.2), R.range(0, 6.28), { collider: 'none', params: { v: R.int(0, 2) } });
    const along2 = s.axis === 'x' ? 0 : Math.PI / 2;
    lib.item(ents, 'police-tape', x + (s.axis === 'x' ? 0 : 1.4 * Math.sign(off)), 0.06, z + (s.axis === 'x' ? 1.4 * Math.sign(off) : 0), along2, { params: { length: 3.2 }, collider: 'none' });
    k++;
  }
  // abismo onde uma rua acaba (a borda da cidade), com barricada antes
  const outer = segsL.filter(s => Math.max(Math.abs(s.a), Math.abs(s.b)) > (s.axis === 'x' ? total.x : total.z) / 2 - 12);
  for (const s of outer.slice(0, si >= 1 ? 2 : 1)) {
    const endA = Math.abs(s.a) > Math.abs(s.b), end = endA ? s.a + 3.5 : s.b - 3.5;
    const [x, z] = s.axis === 'x' ? [end, s.c] : [s.c, end];
    const rot = s.axis === 'x' ? Math.PI / 2 : 0;
    const bx = itemBox('road-chasm', x, z, rot, 0);
    if (!free(bx)) continue;
    occ.push(bx);
    lib.item(ents, 'road-chasm', x, 0.03, z, rot, { params: { w: r3(Math.min(9, s.w)), d: 6 }, name: 'Abismo (a rua acaba aqui)' });
    const back = endA ? 4.5 : -4.5;
    put('barricade-wood', s.axis === 'x' ? x + back : x, s.axis === 'x' ? z : z + back, rot);
  }
}

// ------------------------------------------------------------------ depois de tudo: gente, cenas, monstros, corpos
const TABLE_TOP = { 'pack:operating-table': 0.92, 'pack:hospital-bed': 0.62, 'pack:stretcher': 0.82, 'pack:torture-table': 0.86, 'pack:dining-table': 0.77, 'pack:table-long': 0.79, 'pack:prep-table': 0.9, 'pack:butcher-block': 0.86, 'pack:altar': 1.0, 'pack:church-altar': 1.0, 'pack:bed-double': 0.55, 'pack:bed-single': 0.55, 'pack:bed-medieval': 0.6 };
const SCENE_MIX = { city: ['stab', 'feed', 'strangle', 'decap', 'lift', 'cannibal', 'brawl', 'feed'], village: ['stab', 'feed', 'cannibal', 'decap', 'strangle', 'feed', 'brawl'] };

/**
 * Depois de criar construções e moradores (build/city.js): interiores deteriorados, gente perturbada, cenas em loop,
 * monstros em lugares escolhidos, corpos e enforcados. ctx = hctx da cidade/vila + { lib }; where = 'city' | 'village'.
 */
export function horrorAfter(ctx, where = 'city') {
  const { ents, R, lib, si = 1 } = ctx;
  const built = ctx.built || [];
  const kindOf = new Map(built.map(p => [p.res?.groupId, p.it?.kind]));
  const rects = built.filter(p => p.rect).map(p => ({ r: p.rect, g: p.res?.groupId }));
  const special = ctx.special || [];
  const inside = (x, z) => rects.find(q => x > q.r.x0 && x < q.r.x1 && z > q.r.z0 && z < q.r.z1) || null;
  const stat = { scenes: 0, monsters: 0, corpses: 0, hanged: 0, notes: 0, toppled: 0, papers: 0 };
  // ---------------- interiores deteriorados (térreo de todas as construções)
  const rooms = findRooms(ents).filter(r => r.L === 0 && kindOf.has(r.groupId));
  for (const room of rooms) {
    if (room.area < 6) continue;
    if (R.chance(0.35)) { lib.item(ents, 'paper-litter', R.range(room.x0 + 0.8, room.x1 - 0.8), room.y + 0.002, R.range(room.z0 + 0.8, room.z1 - 0.8), R.range(0, 6.28), { collider: 'none', params: { v: R.int(0, 2), s: r3(R.range(1, 1.8)) } }).level = room.L; stat.papers++; }
  }
  // cadeiras tombadas (só gira e assenta no chão; sem colisão)
  for (const e of ents) {
    if (e.kind !== 'prop' || !/^pack:(chair-modern|chair-wood|office-chair|stool|bistro-chair)$/.test(e.primitive || '') || !kindOf.has(e.groupId) || !R.chance(0.3)) continue;
    if (ents.some(t => t.kind === 'token' && t.furniture?.id && t.furniture.id === e.id)) continue;
    e.rotation = [0, e.rotation?.[1] || 0, r3(Math.PI / 2 * (R.chance(0.5) ? 1 : -1))];
    e.position = [e.position[0], r3((e.position[1] || 0) + 0.22), e.position[2]];
    e.collider = 'none'; e.name = (e.name || 'Cadeira') + ' (tombada)';
    stat.toppled++;
  }
  // bilhetes com a história + portas trancadas com aviso
  const doors = R.shuffle(ents.filter(e => e.kind === 'door' && kindOf.has(e.groupId) && !/entrada/i.test(e.name || '') && e.state !== 'destroyed' && e.state !== 'locked'));
  for (const d of doors.slice(0, [3, 5, 8][si] ?? 5)) {
    d.state = 'locked'; d.name = 'Porta trancada (bilhete colado)';
    const mx = (d.a[0] + d.b[0]) / 2, mz = (d.a[1] + d.b[1]) / 2, dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1], l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l * 0.35, nz = dx / l * 0.35;
    ents.push(createEntity('note', { name: 'Bilhete na porta', title: 'Bilhete colado na porta', text: pick(R, ['NÃO ABRA. Ele está aí dentro.', 'Trancada por ordem da polícia. NÃO ENTRE.', 'Mamãe, se você voltar: a chave está com o zelador. Eu fui para o lago.', 'Se ouvir arranhões, NÃO RESPONDA.']), icon: '📝', position: [r3(mx + nx), d.bottom || 0, r3(mz + nz)], hidden: false, level: d.level || 0 }));
    stat.notes++;
  }
  for (const room of R.shuffle(rooms).slice(0, [3, 5, 8][si] ?? 5)) {
    const [title, text] = pick(R, LORE);
    const x = R.range(room.x0 + 0.7, room.x1 - 0.7), z = R.range(room.z0 + 0.7, room.z1 - 0.7);
    lib.item(ents, 'note-paper', x, room.y, z, R.range(0, 6.28), { collider: 'none' }).level = room.L;
    ents.push(createEntity('note', { name: 'Bilhete', title, text, icon: '📃', position: [r3(x), room.y, r3(z)], hidden: false, level: room.L }));
    stat.notes++;
  }
  // ---------------- gente perturbada (item 22)
  const cem = special.filter(s => s.type === 'cemetery').map(s => s.rect);
  const inCem = (x, z) => cem.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  const hp = hauntPeople(ents, R, {
    placeOf: e => (inCem(e.position[0], e.position[2]) ? 'cemetery' : kindOf.get(e.groupId) === 'church' ? 'church' : ''),
    outdoor: e => !e.groupId && !inside(e.position[0], e.position[2]),
  });
  stat.people = { acts: hp.acts, corpses: hp.corpses, grim: hp.grim };
  // ---------------- cenas em loop (item 20), monstros (item 3), corpos e enforcados
  const PRIP = !!ctx.o?.pripyat; // V8 (H2): Pripyat = parada no tempo, sem cenas de crime, corpos nem enforcados (só os monstros)
  const nScenes = PRIP ? 0 : [2, 4, 6][si] ?? 4, nMon = [2, 3, 5][si] ?? 3, nHang = PRIP ? 0 : [2, 4, 6][si] ?? 4, nBeds = PRIP ? 0 : [2, 4, 6][si] ?? 4;
  const add = list => { for (const e of list) ents.push(e); return list; };
  const spots = [];
  // cômodos grandes das ruínas e dos lugares macabros
  const big = R.shuffle(rooms.filter(r => r.area >= 14 && Math.min(r.x1 - r.x0, r.z1 - r.z0) >= 3.4));
  for (const r of big) {
    const boxes = lib.obstacles ? lib.obstacles(ents, r, r.L) : [];
    const p = lib.freePoint ? lib.freePoint(R, r, boxes, 1.1, 1.1) : [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
    if (p) spots.push({ x: p[0], z: p[1], y: r.y, L: r.L, g: r.groupId, kind: kindOf.get(r.groupId) });
    if (spots.length >= nScenes + nMon) break;
  }
  // ao ar livre: praças, cemitério, terrenos
  for (const s of special) {
    if (spots.length >= nScenes + nMon + 3) break;
    const r = s.rect;
    if (!r) continue;
    for (let k = 0; k < 2; k++) spots.push({ x: R.range(r.x0 + 3, r.x1 - 3), z: R.range(r.z0 + 3, r.z1 - 3), y: 0.03, L: 0, g: null, kind: s.type, out: true });
  }
  const mix = SCENE_MIX[where] || SCENE_MIX.city;
  let si2 = 0;
  for (const sp of spots) {
    if (stat.scenes >= nScenes) break;
    const k = mix[(si2++ + R.int(0, mix.length - 1)) % mix.length];
    const face = R.range(-Math.PI, Math.PI);
    add(sceneTokens(k, sp.x, sp.y, sp.z, face, R, { level: sp.L, groupId: sp.g }));
    lib.item(ents, 'blood-pool', sp.x + Math.cos(face) * 0.6, sp.y + 0.003, sp.z + Math.sin(face) * 0.6, R.range(0, 6.28), { collider: 'none', params: { v: 3, s: 2.2 } }).level = sp.L;
    sp.used = true;
    stat.scenes++;
  }
  // monstros sozinhos em lugares escolhidos: celas da delegacia, hospital/sanatório, igreja, cemitério
  const lair = ents.filter(e => e.kind === 'prop' && /^pack:(prison-bars|operating-table|church-altar|altar|hospital-bed|coffin)$/.test(e.primitive || '') && (kindOf.has(e.groupId) || !e.groupId));
  for (const e of R.shuffle(lair)) {
    if (stat.monsters >= nMon) break;
    if (lair.some(o2 => o2 !== e && o2._hxMon && Math.hypot(o2.position[0] - e.position[0], o2.position[2] - e.position[2]) < 12)) continue;
    const ry = e.rotation?.[1] || 0, back = /prison-bars/.test(e.primitive) ? -1.1 : 1.3;
    const x = e.position[0] + Math.sin(ry) * back, z = e.position[2] + Math.cos(ry) * back;
    add([monsterSpawn(x, e.position[1] || 0, z, R, { level: e.level || 0, groupId: e.groupId, facing: Math.atan2(e.position[2] - z, e.position[0] - x) })]);
    e._hxMon = true;
    stat.monsters++;
  }
  for (const e of lair) delete e._hxMon;
  for (const sp of spots) { if (stat.monsters >= nMon + 1) break; if (sp.used || !sp.out) continue; add([monsterSpawn(sp.x, sp.y, sp.z, R, { level: sp.L })]); sp.used = true; stat.monsters++; }
  // corpos nas macas, mesas do necrotério, mesas de tortura e camas (presos em cima: ragdoll "mesa")
  const tables = R.shuffle(ents.filter(e => e.kind === 'prop' && TABLE_TOP[e.primitive] && (kindOf.has(e.groupId) || where === 'village')));
  for (const t of tables) {
    if (stat.corpses >= nBeds) break;
    if (ents.some(o2 => o2.kind === 'token' && Math.hypot(o2.position[0] - t.position[0], o2.position[2] - t.position[2]) < 0.6)) continue;
    const top = (t.position[1] || 0) + TABLE_TOP[t.primitive];
    const ry = t.rotation?.[1] || 0;
    add([corpseToken(t.position[0], top - 0.02, t.position[2], R, { level: t.level || 0, groupId: t.groupId, style: 'back', facing: r3(-ry + (R.chance(0.5) ? Math.PI / 2 : -Math.PI / 2)), rig: { m: 'table' } })]);
    stat.corpses++;
  }
  // enforcados: árvores mortas (praças, cemitério, terrenos) e tetos das ruínas
  const trees = R.shuffle(ents.filter(e => e.kind === 'prop' && e.primitive === 'tree' && e.params?.species === 'dead' && !inside(e.position[0], e.position[2])));
  for (const t of trees) {
    if (stat.hanged >= Math.ceil(nHang / 2)) break;
    const a = R.range(0, 6.28), h = +(t.params?.height || 6);
    const x = t.position[0] + Math.cos(a) * 1.1, z = t.position[2] + Math.sin(a) * 1.1;
    add([hangedToken(x, 0.02, z, Math.min(3.8, h * 0.55), R, { by: R.chance(0.75) ? 'hang' : 'feet' })]);
    stat.hanged++;
  }
  for (const r of R.shuffle(rooms.filter(q => q.area >= 9))) {
    if (stat.hanged >= nHang) break;
    const x = R.range(r.x0 + 1, r.x1 - 1), z = R.range(r.z0 + 1, r.z1 - 1);
    if (ents.some(o2 => o2.kind === 'token' && o2.level === r.L && Math.hypot(o2.position[0] - x, o2.position[2] - z) < 1.2)) continue;
    const e = hangedToken(x, r.y, z, r.y + 2.95, R, { level: r.L, groupId: r.groupId });
    add([e]);
    lib.item(ents, 'meat-hook-ceiling', x, r.y, z, 0, { collider: 'none', params: { y: 2.95 } }).level = r.L;
    stat.hanged++;
  }
  // coveiro cavando e alguém tentando reanimar um corpo (ao ar livre)
  for (const sp of spots.filter(s => !s.used && s.out).slice(0, 2)) {
    if (sp.kind === 'cemetery') {
      lib.item(ents, 'grave-dirt', sp.x + 0.9, 0, sp.z, 0, { name: 'Cova sendo cavada' });
      lib.item(ents, 'shovel-dirt', sp.x + 1.9, 0, sp.z + 0.4, R.range(0, 6.28), { collider: 'none' });
      add([Object.assign(createEntity('token', { name: 'Coveiro', position: [r3(sp.x), 0.02, r3(sp.z)], facing: 0, disposition: 'neutral', npc: { role: 'gravedigger', seed: R.int(1, 1e9), mood: 'haunted' }, showName: false, vision: { enabled: false, range: 10, mode: 'normal' } }), { hact: { k: 'dig', t: 0, p: [r3(sp.x), 0.02, r3(sp.z)] }, hxTool: 'quarterstaff' })]);
    } else {
      // ajoelhado sobre um corpo, massagem cardíaca (corpo ao lado)
      const f = R.range(-Math.PI, Math.PI);
      const body = corpseToken(sp.x + Math.cos(f) * 0.6, sp.y, sp.z + Math.sin(f) * 0.6, R, { style: 'back', decap: false, facing: f + Math.PI / 2 });
      const who = createEntity('token', { name: pick(R, ['Mãe desesperada', 'Irmão', 'Sobrevivente']), position: [r3(sp.x), r3(sp.y + 0.02), r3(sp.z)], facing: r3(f), disposition: 'neutral', npc: { role: 'citizen', seed: R.int(1, 1e9), mood: 'haunted' }, showName: false, vision: { enabled: false, range: 10, mode: 'normal' } });
      who.hact = { k: 'cpr', t: 0, p: who.position.slice() };
      add([body, who]);
      lib.item(ents, 'blood-pool', body.position[0], sp.y + 0.003, body.position[2], 0, { collider: 'none' });
    }
    sp.used = true;
  }
  // época dos bonecos (vila medieval: ninguém de roupa moderna)
  if (ctx.era) for (const e of ents) if (e.kind === 'token' && e.npc && !e.npc.era) e.npc = { ...e.npc, era: ctx.era };
  return stat;
}
