// Estabelecimentos com interiores ricos (estilo Dungeon Alchemist): hospital, escola, biblioteca, açougue,
// mercado pequeno e grande, shopping, restaurantes de várias culturas, lojas (roupas, armas, acessórios,
// cabeleireiro, armazém) — moderno ou medieval, aleatório pela semente. Dados puros (sem THREE).
// Registra tipos de mapa (registerMapType) e tipos de cômodo (registerRoomType) em engine/generators.js.
import {
  buildFromPlan, registerRoomType, registerMapType, defaultLights, makeRng, snapTo, clamp, r3, bySize,
  boundsOf, terrainEntity, Builder, Occupancy, FLOOR_H, PACK_FOOTPRINTS, pickCar, registerFootprints, SIGN_Y_WALL, tableTopY,
} from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { shopData, SHOPS } from './catalog.js';
import { decorLibrary, decorCornerStore, decorSupermarket, decorMall, decorRestaurant, LIB_PODIUM, libFront } from './ubDecor.js'; // V8 (U-B, 6.2): pórtico, doca, domo, área externa…
import { facadeOf, applyFacade } from './facades.js'; // V7 (35): identidade de fachada por tipo
import { serviceMedia } from '../characters/serviceOutfits.js'; // V7 (34): uniformes de garçom, barista, açougueiro, caixa
import '../places/assetsUB.js'; // V8 (U-B): ocupação dos objetos novos dos prédios (registerFootprints)
import '../places/diningSet.js'; // V8 W2 D5: pack:dining-set (conjunto de salão fundido: almofadas)
import { furnishSupermarket } from '../places/superFloor.js'; // V7 (W1e, 28): salão do supermercado por seções
import { schoolPlan, stripSchoolWeapons } from './school.js'; // V7 (W2g, 25): escola americana (formação completa, área externa)
import { hospitalPlan } from './hospital.js'; // V7 (W2f, 30): hospital de vários andares (planta, salas e decoração)
import { uid } from '../core/util.js';
import { uniqueName } from './npcNames.js'; // W5: nomes únicos por mapa
import { stallParamsAt } from '../places/stallGoods.js'; // V7 (W2c, 16): feirinhas (tipo pela posição)

export const CULTURES = [
  { id: 'italian', label: 'Italiano 🇮🇹' }, { id: 'japanese', label: 'Japonês 🇯🇵' }, { id: 'chinese', label: 'Chinês 🇨🇳' },
  { id: 'mexican', label: 'Mexicano 🇲🇽' }, { id: 'brazilian', label: 'Brasileiro 🇧🇷' }, { id: 'arab', label: 'Árabe 🕌' },
  { id: 'modern', label: 'Contemporâneo' }, { id: 'medieval', label: 'Taverna medieval 🍺' },
];

// ------------------------------------------------------------------ utilidades de mobília
/** Iluminação de salões grandes: painéis no teto (moderno) ou lustres (medieval) + poucas luzes reais. */
export function hallLights(ctx, maxLights = 3, kelvin = 4300) { // V8 (U-B): kelvin por tipo (biblioteca 2700, mercadinho 5000, super 6000, restaurante 2500)
  const { B, F, L, by, modern, circuit, rect: r } = ctx;
  const w = r.x1 - r.x0, d = r.z1 - r.z0;
  const nx = clamp(Math.round(w / 4.5), 1, 4), nz = clamp(Math.round(d / 4.5), 1, 3);
  const n = clamp(Math.ceil((w * d) / 45), 1, maxLights);
  const long = w >= d;
  const at = k => { const f = (k + 0.5) / n; return [long ? r.x0 + w * f : (r.x0 + r.x1) / 2, long ? (r.z0 + r.z1) / 2 : r.z0 + d * f]; };
  // V6 (16): medieval — a luz "Lustre" nascia no ar (os lustres ficavam em xadrez, em outros pontos): cada luz ganha
  // o seu lustre; os do xadrez só entram longe deles (> 3 m)
  const lit = modern ? [] : Array.from({ length: n }, (_, k) => at(k));
  for (const [x, z] of lit) F.deco('chandelier', x, z, 0, {});
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = r.x0 + (i + 0.5) * w / nx, z = r.z0 + (j + 0.5) * d / nz;
    if (modern) F.deco('ceiling-panel', x, z, w >= d ? 0 : Math.PI / 2, { circuit });
    else if ((i + j) % 2 === 0 && lit.every(([lx, lz]) => Math.hypot(lx - x, lz - z) > 3)) F.deco('chandelier', x, z, 0, {});
  }
  for (let k = 0; k < n; k++) {
    const [x, z] = at(k);
    B.light(x, by + 2.6, z, modern ? { kelvin, intensity: 4.5, distance: 10, level: L, name: 'Luz do salão', circuit } : { kelvin: 1900, intensity: 5, distance: 10, level: L, name: 'Lustre', animation: 'flicker' });
  }
}
/** NPC (vendedor, cabeleireiro, garçom…) virado para +Z local da sala. */
function npc(ctx, x, z, rot, name, role, shop = null, extra = {}) {
  const { B, L, by } = ctx;
  const name0 = name; name = uniqueName(B, name0);
  if (name !== name0 && extra.media?.recipe?.name === name0) extra = { ...extra, media: { ...extra.media, recipe: { ...extra.media.recipe, name } } };
  const [X, Z] = B.P(x, z);
  const dx = Math.sin(rot), dz = Math.cos(rot);
  const wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
  const cyber = B.theme === 'cyber'; // V7 (U-gente, 2): cyberpunk — época própria e sem uniforme normal (o morador vem de npc/cyberFolk.js)
  const npcSeed = Math.floor(ctx.R.next() * 1e9), sm = ctx.modern && !cyber ? serviceMedia(role, npcSeed, name) : null; // V7 (34): uniforme do papel (moderno; medieval segue o gerador de NPCs)
  return B.push(createEntity('token', {
    name, position: [r3(X), r3(by + B.baseY + (L === 0 ? 0.02 : 0)), r3(Z)], facing: r3(Math.atan2(wz, wx)), disposition: 'neutral', level: L, groupId: B.groupId,
    npc: { role, seed: npcSeed, ...(cyber ? { era: 'cyberpunk' } : {}) }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, ...(shop ? { shop } : {}), ...(sm ? { media: sm } : {}), ...extra,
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
    return { c, nx: k.nx, nz: k.nz, rot: k.rot, cx: k.x, cz: k.z };
  }
  return null;
}
/** Balcão com vendedor atrás. */
function counterWithClerk(ctx, counterId, kind, { name = null, role = 'vendor', npcName = null, culture = null, customer = false } = {}) {
  const { modern, R } = ctx;
  const shop = shopData(kind, modern ? 'modern' : 'medieval', { name, culture });
  const p = placeCounter(ctx, counterId, { extra: { interact: { type: 'shop', state: 'closed', shop } }, name: shop.name });
  if (!p) return null;
  npc(ctx, p.nx, p.nz, p.rot, npcName || `${SHOPS[kind]?.npc || 'Atendente'} ${R.pick(['Ana', 'Bia', 'Caio', 'Davi', 'Eva', 'Gil', 'Iara', 'Léo', 'Mara', 'Rui', 'Téo', 'Zeca'])}`, role, shop);
  // V8 (D6): cliente em pé do outro lado do balcão (frente = do atendente para o balcão, 0,9 m adiante)
  if (customer && p.cx !== undefined) {
    const vx = p.cx - p.nx, vz = p.cz - p.nz, len = Math.hypot(vx, vz) || 1;
    const fx = vx / len, fz = vz / len;
    const cn = `Cliente ${R.pick(['Bruna', 'Caio', 'Dora', 'Enzo', 'Fátima', 'Hélio', 'Iris', 'Jonas'])}`;
    npc(ctx, p.cx + fx * 0.9, p.cz + fz * 0.9, Math.atan2(-fx, -fz), cn, 'customer', null, { media: serviceMedia('customer', Math.floor(R.next() * 1e9), cn, { force: true }) });
  }
  return p.c;
}
export const wallMany = (F, ids, n = 99) => { let k = 0; for (const id of ids) { if (k >= n) break; if (F.wallItem(id)) k++; } return k; };
/**
 * W4 (estabelecimentos): centros de mesas espalhados pelo retângulo inteiro r (área para os CORPOS: mesa + cadeiras), de ponta a ponta,
 * com folga mínima `gap` (corredor) entre os corpos. bw × bd = corpo de uma mesa com cadeiras. → { nx, nz, xs[], zs[] }.
 * (Antes: grade de células com caixa maior que a célula e preenchimento em colunas: só as colunas da esquerda eram usadas.)
 */
export function spreadGrid(r, bw, bd, gap = 0.9) {
  const w = r.x1 - r.x0, h = r.z1 - r.z0;
  const nx = Math.max(0, Math.floor((w + gap) / (bw + gap))), nz = Math.max(0, Math.floor((h + gap) / (bd + gap)));
  const line = (a, len, k, size) => Array.from({ length: k }, (_, j) => (k === 1 ? a + len / 2 : a + size / 2 + j * (len - size) / (k - 1)));
  return { nx, nz, xs: line(r.x0, w, nx, bw), zs: line(r.z0, h, nz, bd) };
}
/** W4 (estabelecimentos): escolhe até `max` itens de `list` bem espalhados (índices uniformes), mantendo a ordem. */
export function spreadPick(list, max) {
  if (list.length <= max) return list.slice();
  return Array.from({ length: max }, (_, j) => list[Math.floor((j + 0.5) * list.length / max)]);
}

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
  wallMany(F, modern ? ['locker', 'locker', 'locker', 'trash-can', 'potted-plant', 'vending-machine'] : ['bench-wood', 'banner', 'bookshelf-old'], 5); // V8 (U-B): escola sem armas (antes: weapon-rack)
} });
T('library-hall', { label: 'Biblioteca', hub: true, floor: { modern: 'carpet', medieval: 'planks' }, lights: c => hallLights(c, 3, 2700), furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  const mid = (i.x0 + i.x1) / 2;
  // fileiras de estantes no fundo, mesas de leitura na frente
  const shelfZ1 = i.z0 + (i.z1 - i.z0) * 0.55;
  F.grid('library-shelf', { x0: i.x0 + 0.6, x1: i.x1 - 0.6, z0: i.z0 + 0.6, z1: shelfZ1, rot: 0, gapX: 1.0, gapZ: 1.3, max: 10 });
  const tables = F.grid('reading-table', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: shelfZ1 + 0.8, z1: i.z1 - 1.4, rot: 0, gapX: 1.6, gapZ: 1.5, max: 4 });
  // V8 (U-B, 6.2/3): abajures verdes (emissivos) sobre as mesas de leitura, estantes altas com LED quente nas paredes e carrinho de devolução
  if (modern) {
    for (const t of tables) F.deco('lib-lamp', t.x, t.z, 0, { y: 0.76 });
    for (let k = 0; k < 3; k++) F.wallItem('lib-shelf-tall', { sides: ['left', 'right'], params: { w: 1.6 } });
    F.place('lib-cart', mid - 2.2, i.z1 - 0.9, 0, {});
  }
  F.place(modern ? 'card-catalog' : 'chest-drawers-old', mid + 2.5, i.z1 - 0.6, Math.PI, {});
  // V8 (D2): bibliotecária atrás do catálogo, virada para o balcão (rot 0 = +Z local, lado da sala)
  if (ctx.modern) npc(ctx, mid + 2.5, i.z1 - 1.5, 0, 'Bibliotecária ' + ctx.R.pick(['Marta', 'Nádia', 'Selma']), 'librarian');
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
  // V7 (29): balcão de cortes de verdade (bife, costela, linguiça, frango, moída), moedor e freezer
  counterWithClerk(ctx, modern ? 'meat-cuts' : 'butcher-block', 'butcher', { role: 'butcher' });
  // V7 (W1c): açougue moderno — cepo de corte junto ao balcão e ganchos de carne na parede (sem bloquear o salão)
  if (modern) { F.wallItem('butcher-block', { sides: ['left', 'right'] }); F.wallItem('meat-hooks', { sides: ['back', 'left', 'right'] }); }
  // V8 (U-B, 6.2/9): azulejos brilhantes (roughness 0,15) nas paredes do fundo e laterais, vitrine refrigerada com luz rosada
  if (modern) {
    const i = F.inner, wl = Math.min(6, i.x1 - i.x0 - 0.6), wd = Math.min(6, i.z1 - i.z0 - 0.6);
    F.deco('wall-tiles', (i.x0 + i.x1) / 2, i.z0 + 0.02, 0, { params: { w: wl, h: 1.7 } });
    F.deco('wall-tiles', i.x0 + 0.02, (i.z0 + i.z1) / 2, Math.PI / 2, { params: { w: wd, h: 1.7 } });
    F.deco('wall-tiles', i.x1 - 0.02, (i.z0 + i.z1) / 2, -Math.PI / 2, { params: { w: wd, h: 1.7 } });
    F.wallItem('butcher-case', { sides: ['left', 'right', 'back'] });
  }
  wallMany(F, modern ? ['butcher-grinder', 'butcher-scale', 'display-fridge', 'freezer-chest', 'potted-plant'] : ['barrel-wine', 'sack', 'crate-wood']);
} });
T('cold-room', { label: 'Câmara fria', leaf: true, windows: false, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  // V7 (29): varal de carcaças e presuntos pendurados (moderno); medieval segue com ganchos
  if (modern) F.grid('carcass-rail', { x0: i.x0 + 0.5, x1: i.x1 - 0.5, z0: i.z0 + 0.6, z1: i.z1 - 1.2, rot: 0, gapX: 0.6, gapZ: 1.4, max: 3 });
  else F.grid('meat-hooks', { x0: i.x0 + 0.5, x1: i.x1 - 0.5, z0: i.z0 + 0.6, z1: i.z1 - 1.2, rot: 0, gapX: 0.8, gapZ: 1.2, max: 4 });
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
      if (F.place('market-stall', x, i.z1 - 2.4, Math.PI, { params: stallParamsAt(x, i.z1 - 2.4, 'medieval'), extra: { interact: { type: 'shop', state: 'closed', shop } }, name: 'Banca do mercador' })) npc(ctx, x, i.z1 - 3.6, Math.PI, 'Mercador ' + ctx.R.pick(['Odo', 'Bertha', 'Ulric', 'Mirela']), 'vendor', shop);
    } else F.place(modern ? 'checkout-counter' : 'market-stall', x, i.z1 - 2.2, Math.PI, {});
  }
  wallMany(F, modern ? ['display-fridge', 'display-fridge', 'display-fridge', 'freezer-chest'] : ['barrel-wine', 'crate-wood', 'sack', 'hay-bale'], modern ? 4 : 3);
  F.grid(modern ? 'grocery-shelf' : 'market-stall', { x0: i.x0 + 1.2, x1: i.x1 - 1.2, z0: i.z0 + 1.6, z1: i.z1 - 3.6, rot: Math.PI / 2, gapX: 1.6, gapZ: 1.4, max: modern ? 36 : 18 });
  if (modern) F.grid('produce-stand', { x0: i.x0 + 0.8, x1: i.x0 + 4, z0: i.z1 - 3.4, z1: i.z1 - 2.6, rot: 0, gapX: 0.6, gapZ: 1, max: 2 });
  if (modern) for (let k = 0; k < 2; k++) F.place('shopping-cart', i.x1 - 0.6 - k * 0.5, i.z1 - 0.8, 0, {});
} });

// V7 (32, 28): mercadinho de esquina — loja de bairro: o dono atrás do balcão, prateleiras altas nas paredes,
// geladeira de bebidas e freezer; nada de corredores (não é um mini-supermercado).
T('corner-store', { label: 'Mercadinho de esquina', hub: true, floor: { modern: 'tiles', medieval: 'cobblestone' }, lights: c => hallLights(c, 3, 5000), furnish(ctx) {
  const { F, R } = ctx;
  const i = F.inner;
  counterWithClerk(ctx, 'shop-counter', 'general', { role: 'vendor', customer: true }); // V8 (D6): dono + cliente pagando
  for (let k = 0; k < 3; k++) F.wallItem('grocery-shelf', { sides: ['left', 'right'], params: { group: R.pick(['drinks', 'pantry', 'snacks']) } });
  F.wallItem('display-fridge', { sides: ['left', 'right', 'front'], params: { group: 'drinks' } });
  F.wallItem('freezer-chest', { sides: ['left', 'right'] });
  F.wallItem('gelato-freezer', { sides: ['left', 'right', 'back'] }); // V8 (U-B, 6.2/5): freezer de sorvete
  F.wallItem('potted-plant', { sides: ['front'] });
  if (i.x1 - i.x0 > 5) F.centerItem('produce-stand', { params: { group: 'pantry' } });
} });

// V7 (28, 32, 29, W1e): supermercado — salão por seções (places/superFloor.js): corredores numerados com placa,
// caixas com fila, açougue e frios, padaria, farmácia, pet shop, eletrônicos, brinquedos, cama-mesa-banho.
T('supermarket-floor', { label: 'Salão do supermercado', hub: true, floor: { modern: 'tiles', medieval: 'cobblestone' }, lights: c => hallLights(c, 6, 6000), furnish(ctx) {
  furnishSupermarket(ctx, { npc, counterWithClerk });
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
  // V8 (6.2/7, P7): a fonte tem luz própria — ponto frio logo acima da água (entra no mesmo orçamento de luzes do salão; sem programa novo)
  if (f && ctx.o?.lights !== false) ctx.B.light(f.x, ctx.by + 1.3, f.z, { kelvin: 7500, intensity: 2.2, distance: 6.5, level: ctx.L, circuit: ctx.circuit, name: 'Luz da fonte' });
  for (const z of byCenter.filter(z => !f || Math.abs(z - f.z) > 3.5)) if (F.place('kiosk', cx, z, R.chance(0.5) ? 0 : Math.PI, { pad: 0.3, extra: { interact: { type: 'shop', state: 'closed', shop: shopData('snacks', 'modern', { name: 'Quiosque' }) } } })) break;
  for (const z of byCenter.slice(0, 40)) { if (F.items.length > 14) break; if (R.chance(0.35)) { const sx = R.pick([-2, 2]); F.place(R.chance(0.5) ? 'bench-park' : 'potted-plant', cx + sx, z, sx < 0 ? Math.PI / 2 : -Math.PI / 2, { pad: 0.15 }); } } // V8 (1.6h): bancos dos dois lados olham para o centro do átrio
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
  const armor = ctx.plan.shopKind === 'armor'; // V9 (F5-P7): loja de armaduras = mesma frente, com manequins no lugar das armas
  const cc = counterWithClerk(ctx, modern && !armor ? 'weapon-display' : 'shop-counter', armor ? 'armor' : 'weapons', { role: 'gunsmith' });
  wallMany(F, armor ? (modern ? ['mannequin', 'locker', 'mannequin', 'fitting-room'] : ['armor-stand', 'mannequin', 'armor-stand', 'anvil'])
    : modern ? ['weapon-rack', 'locker', 'weapon-rack', 'filing-cabinet'] : ['weapon-rack', 'armor-stand', 'weapon-rack', 'anvil', 'armor-stand']);
  // W5 (lojas): o centro ficava vazio (só balcão + paredes). Dois blocos de expositores (como a loja de roupas), um de cada lado do
  // corredor central de 1,5 m (porta → balcão): fileira do fundo = vitrines (moderno) ou suportes de armas (medieval); fileira da
  // frente = suportes de armas (moderno) ou armaduras em pedestal (medieval). Cada F.grid só põe o que cabe (balcão, paredes e portas já reservados).
  const i = F.inner, cx = (i.x0 + i.x1) / 2, za = i.z0 + 2.4, zb = i.z1 - 1.5, two = zb - za >= 2.2;
  // frente do balcão livre (1,2 m) e ligada ao corredor central: o balcão pode cair no fundo ou numa lateral
  const cb = cc?.box;
  if (cb) F.reserve(cc.rot === Math.PI / 2 ? { x0: cb.x1, x1: Math.max(cb.x1 + 1.2, cx - 0.75), z0: cb.z0 - 0.3, z1: cb.z1 + 0.3 }
    : cc.rot === -Math.PI / 2 ? { x0: Math.min(cb.x0 - 1.2, cx + 0.75), x1: cb.x0, z0: cb.z0 - 0.3, z1: cb.z1 + 0.3 }
    : { x0: Math.min(cb.x0, cx - 0.75), x1: Math.max(cb.x1, cx + 0.75), z0: cb.z1, z1: cb.z1 + 1.2 });
  for (const [x0, x1] of [[i.x0 + 0.9, cx - 0.75], [cx + 0.75, i.x1 - 0.9]]) {
    F.grid(armor ? (modern ? 'mannequin' : 'armor-stand') : modern ? 'weapon-display' : 'weapon-rack', { x0, x1, z0: za, z1: two ? za + 1.1 : zb, rot: 0, gapX: 0.5, gapZ: 0.6, max: modern || armor ? 1 : 2 });
    if (two) F.grid(armor ? 'mannequin' : modern ? 'weapon-rack' : 'armor-stand', { x0, x1, z0: zb - 1.1, z1: zb, rot: 0, gapX: 0.5, gapZ: 0.6, max: armor ? 1 : 2 }); // W5: medieval 3→2 por lado (armadura tem muitas malhas: +31% draw calls com 6)
  }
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
// V9 (F5-P7): prateleiras de poções, armadilhas e pesca (mesma frente do armazém) — [moderno, medieval]
const SPECIAL_SHELVES = {
  potions: [['bookshelf-modern', 'medical-cabinet', 'bookshelf-modern', 'medical-cabinet'], ['shelf-potions', 'shelf-potions', 'cauldron', 'shelf-potions', 'bookshelf-old']],
  traps: [['bookshelf-modern', 'locker', 'bookshelf-modern', 'plastic-crate'], ['bookshelf-old', 'crate-wood', 'bookshelf-old', 'anvil', 'sack']],
  fishing: [['bookshelf-modern', 'freezer-chest', 'bookshelf-modern', 'plastic-crate'], ['bookshelf-old', 'barrel-wine', 'bookshelf-old', 'crate-wood', 'sack']],
};
T('store-general', { label: 'Armazém', vitrine: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  const kind = SPECIAL_SHELVES[ctx.plan.shopKind] ? ctx.plan.shopKind : 'general';
  counterWithClerk(ctx, 'shop-counter', kind, { role: 'vendor' });
  wallMany(F, kind !== 'general' ? SPECIAL_SHELVES[kind][modern ? 0 : 1] : modern ? ['bookshelf-modern', 'grocery-shelf', 'bookshelf-modern', 'plastic-crate'] : ['bookshelf-old', 'crate-wood', 'barrel-wine', 'sack', 'shelf-potions']);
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
T('dining', { label: 'Salão do restaurante', hub: true, lights: c => hallLights(c, 3, 2500), furnish(ctx) {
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
  // W4 (estabelecimentos): mesas espalhadas pelo salão inteiro. Antes: grade de células de 2,0 m com caixa de 2,3 m (só metade das mesas
  // cabia: 3 mesas em 13,5 × 8 m), 1 só fileira e `spots.slice(0, 8)` em ordem de coluna. Agora o corpo real (mesa + cadeiras) é
  // espalhado de ponta a ponta com corredor ≥ 1,0 m, na orientação (0° ou 90°) que couber mais mesas.
  const FP = { 'restaurant-table': [1.2, 1.95], 'round-table': [1.6, 2.5], 'low-table': [1.4, 2.1], 'table-long': [2.4, 2.4] }[D.table] || [1.2, 1.95];
  // W5 (lojas): mesa redonda (chinês) — antes o corpo era 1,6 × 2,75 m com corredor de 1,0 m (só 4 mesas em 12 × 3,8 m, contra 8 do italiano).
  // Agora as cadeiras ficam 0,15 m mais perto da borda (encaixadas sob a mesa, corpo 2,5 × 1,6 m), corredor de 0,6 m e o salão começa 0,3 m antes.
  const roundT = D.table === 'round-table', gapT = roundT ? 0.6 : 1.0;
  const zs = c ? zc + (roundT ? 1.0 : 1.3) : i.z0 + 0.8;
  const rect = { x0: i.x0 + 0.6, x1: i.x1 - 0.6, z0: zs, z1: i.z1 - 1.3 };
  const g0 = spreadGrid(rect, FP[0], FP[1], gapT), g90 = spreadGrid(rect, FP[1], FP[0], gapT);
  const use90 = g90.nx * g90.nz > g0.nx * g0.nz;
  const gg = use90 ? g90 : g0, bw = use90 ? FP[1] : FP[0], bd = use90 ? FP[0] : FP[1], trot = use90 ? Math.PI / 2 : 0;
  const cells = [];
  for (const z of gg.zs) for (const x of gg.xs) { const box = { x0: x - bw / 2, x1: x + bw / 2, z0: z - bd / 2, z1: z + bd / 2 }; if (F.fits(box)) cells.push([x, z, box]); }
  const spots = spreadPick(cells, ctx.area > 120 ? 12 : 10);
  let served = 0, diners = 0; // V7 (34): clientes sentados
  const maxDiners = ctx.area > 120 ? 20 : ctx.area > 70 ? 16 : 8; // W4: ~65% das cadeiras (antes: até 10, 1 por mesa)
  for (const [x, z, box] of spots) {
    const dishes = served < 5 && R.chance(0.8) ? [R.pick(DISHES[cul]), R.pick(DISHES[cul])].filter((v, k, arr) => arr.indexOf(v) === k) : [];
    const setting = ctx.modern && D.seat !== 'floor-cushion' && !dishes.length, tp = { style: cul, ...(setting ? { set: false } : {}) }; // V9 (3.1): uma louça só por mesa
    const m = { round: D.table === 'round-table', low: D.table === 'low-table' };
    F.reserve(box);
    const r = F.tableSet(D.table, roundT ? null : D.seat, 4, { x, z, rot: trot, rot90: use90 }, { tableParams: tp, seatParams: D.seat === 'floor-cushion' ? { color: R.pick(['#7a1f24', '#2f5d8c', '#c9a227', '#3a5a40']) } : undefined, food: dishes, tableTop: m.low ? 0.37 : 0.76 });
    if (r && roundT) for (const lz of [1.0, -1.0]) for (const lx of [-0.45, 0.45]) { // W5: 4 cadeiras da mesa redonda (mesmo giro do tableSet, 1,0 m do centro)
      const sx = use90 ? x + lz : x + lx, sz = use90 ? z - lx : z + lz;
      r.ents.push(F.B.item(D.seat, sx, F.room.y, sz, (lz > 0 ? Math.PI : 0) + (use90 ? Math.PI / 2 : 0), { level: F.room.level, extra: { castShadow: false } }));
    }
    if (r && dishes.length) served++;
    // V7 (34/2, W1b): restaurante caro — mesa posta (vela acesa e taças) em cada mesa do salão moderno
    if (r && setting) F.deco('table-setting', x, z, trot, { y: r3(tableTopY(D.table, tp) + 0.008) }); // V9 (3.1): sobre o tampo
    // V7 (34 / V8 D2 / D4) + W4: clientes sentados nas cadeiras (ou almofadas) de verdade da mesa, de frente para ela; cada lugar tem ~65%
    // de chance de estar ocupado (cadeira: pose sit com furniture.id e altura do assento; almofada: pose sit_floor). Banco medieval: ninguém.
    // O lugar é a entidade do assento gerado pelo tableSet; npc() recebe coordenadas de plano (inverso de B.P) e o NPC olha para a mesa.
    if (ctx.modern && r && D.seat !== 'bench-wood') {
      const seatEnts = (r.ents || []).filter(en => en?.primitive === 'pack:' + D.seat);
      for (const sEnt of seatEnts) {
        if (diners >= maxDiners) break;
        if (!R.chance(0.65)) continue;
        const dX = sEnt.position[0] - B.ox, dZ = sEnt.position[2] - B.oz;
        const sx = B.c * dX - B.s * dZ, sz = B.s * dX + B.c * dZ;
        const nm = `Cliente ${R.pick(['Bruna', 'Caio', 'Dora', 'Enzo', 'Fátima', 'Hélio', 'Iris', 'Jonas'])}`, sd = Math.floor(R.next() * 1e9);
        const rot = Math.atan2(x - sx, z - sz);
        if (D.seat === 'floor-cushion') npc(ctx, sx, sz, rot, nm, 'customer', null, { pose: 'sit_floor', media: serviceMedia('customer', sd, nm, { force: true }) });
        else {
          sEnt.id ||= uid('seat');
          // V7 (W1c): altura do assento (furniture.h) — sem ela o boneco senta no chão e a cabeça fica abaixo do encosto
          npc(ctx, sx, sz, rot, nm, 'customer', null, { pose: 'sit', furniture: { id: sEnt.id, kind: 'chair', h: D.seat === 'chair-modern' ? 0.48 : 0.5 }, media: serviceMedia('customer', sd, nm, { force: true }) });
        }
        diners++;
      }
    }
  }
  wallMany(F, D.wall, 3);
  const s = F.wallSpot(1.2, 0.05, false, ['left', 'right']);
  if (s) F.deco('menu-board', s.x, s.z, s.rot, { params: { style: cul } });
  if (cul === 'japanese') { const n = F.wallSpot(1.2, 0.05, false, ['front']); if (n) F.deco('noren', n.x, n.z, n.rot, {}); }
  // V7 (34/2, W1b): restaurante caro — boiserie de madeira em painéis e quadros dourados nas paredes do salão
  if (ctx.modern && (cul === 'italian' || cul === 'modern')) {
    for (let k = 0; k < 2; k++) { const bw = F.wallSpot(1.6, 0.05, false, ['left', 'right', 'back']); if (bw) F.deco('wall-panel', bw.x, bw.z, bw.rot, { params: { material: 'boiserie', w: 1.6, h: 1.1 } }); }
    for (let k = 0; k < 2; k++) { const pa = F.wallSpot(1.1, 0.05, false, ['left', 'right', 'front']); if (pa) F.deco('painting', pa.x, pa.z, pa.rot, {}); }
  }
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
  const fac = style === 'modern' ? facadeOf(plan.facade) : null; // V7 (35): parede do tipo (tijolo/reboco/concreto)
  const pod = style === 'modern' ? plan.podium || 0 : 0; // V8 (6.2/3, P6): biblioteca sobre pódio de granito — o prédio sobe `pod`; calçada, rua e mobiliário ficam no chão
  const res = buildFromPlan({ style, material: fac?.material || matOf(o, R), seed: o.seed, furnish: o.furnish !== false, roof: style === 'modern' ? 'flat' : 'gable', origin: [0, 0], rotation: 0, baseY: pod, power: o.power !== false, powerOff: !!o.powerOff }, { ...plan, prefix: 'estab-' });
  const ents = res.entities;
  const [W, D] = res.size;
  const B = new Builder({ groupId: res.groupId });
  B.ents = ents;
  if (res.builder) B.npcNames = (res.builder.npcNames ||= new Set()); // W5: nomes únicos por mapa também nos NPCs do átrio/cobertura (decorate)
  const Bb = pod ? Object.assign(new Builder({ groupId: res.groupId, baseY: pod }), { ents, npcNames: B.npcNames }) : B; // construtor no nível do prédio (fachada e decorações)
  const big = Math.max(W, D) + 12;
  if (style === 'modern') {
    B.prop('floor', 0, 0.006, D / 2 + 3, 0, { name: 'Calçada', collider: 'none', surface: 'stone', params: { w: W + 8, d: 6, thickness: 0.05, material: 'concrete' } });
    B.prop('floor', 0, 0.004, D / 2 + 9, 0, { name: 'Rua', collider: 'none', surface: 'stone', params: { w: big + 10, d: 6, thickness: 0.05, material: 'asphalt' } });
    const occ = new Occupancy();
    occ.add({ x0: -1.6, x1: 1.6, z0: D / 2, z1: D / 2 + 2.5 });
    const zt = Math.max(D / 2 + 4.8, D / 2 + (plan.frontClear || 0) + 0.6); // a escadaria da biblioteca (plan.frontClear) empurra lixeira/banco para depois dela
    for (const [id, x] of [['streetlight', -W / 2 - 1], ['streetlight', W / 2 + 1], ['trash-can', 2.6], ['bench-park', -3.5]]) if (occ.take(id, x, zt, 0, 0.2)) B.item(id, x, 0.006, zt, 0, {}); // V8 (1.6h): banco de frente para a rua (antes olhava a parede)
    // V5 (56): carro estacionado na rua (de verdade: dá para dirigir e abastecer)
    if (o.vehicles !== false && R.chance(0.75)) { const v = pickCar(R); const x = R.pick([-1, 1]) * R.range(2, Math.max(2.5, W / 2)); B.vehicle(v.kind, x, 0.03, D / 2 + 7.4, R.chance(0.5) ? Math.PI / 2 : -Math.PI / 2, { color: v.color }); }
    // V7 (35): fachada do tipo (toldo, letreiro e marco) ou o letreiro padrão
    if (!applyFacade(Bb, plan.facade, { W, D, text: plan.title || title, signColor: plan.signColor })) Bb.item('store-sign', 0, 0.3, D / 2 + 0.17, 0, { collider: 'none', params: { text: (plan.title || title).toUpperCase().slice(0, 18), color: plan.signColor || '#ffd166', bg: '#1d1f22' } });
    if (o.lights !== false && night) for (const x of [-W / 2 - 1, W / 2 + 1]) B.light(x - 0.8, 5.4, D / 2 + 4, { kelvin: 3000, intensity: 6, distance: 13, name: 'Poste' });
    if (plan.decorate) plan.decorate(Bb, { W, D, o, R }); // V7 (33): escadas rolantes e guarda-corpos do átrio (shopping)
  } else {
    B.prop('floor', 0, 0.006, 0, 0, { name: 'Pátio', collider: 'none', surface: 'stone', params: { w: big, d: big, thickness: 0.05, material: 'cobblestone' } });
    // V7 (11): estandarte e tochas AO LADO da porta de entrada (a porta é sorteada na fachada; com x fixo o
    // estandarte caía na frente da folha e ficava parado no ar quando a porta abria)
    frontDecor(B, res, W, D, plan, o.lights !== false);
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

/**
 * V7 (11): estandarte + tochas da fachada medieval ao lado da porta de entrada (e fora de outras portas/janelas da
 * frente). As portas do gerador estão em coordenadas do mundo; aqui voltam para o sistema local da construção.
 */
function frontDecor(B, res, W, D, plan, torches) {
  // inverso de Builder.P (rotação em graus no Builder; aqui já em cos/sin)
  const c = B.c ?? 1, s = B.s ?? 0, ox = B.ox ?? 0, oz = B.oz ?? 0;
  const loc = p => { const dx = p[0] - ox, dz = p[1] - oz; return [dx * c - dz * s, dx * s + dz * c]; };
  const doors = [], wins = [];
  for (const e of res.entities || []) {
    if ((e.kind !== 'door' && e.kind !== 'window') || (e.level || 0) > 0 || !e.a || !e.b) continue;
    const a = loc(e.a), b = loc(e.b);
    if (Math.abs(a[1] - D / 2) > 0.4 || Math.abs(b[1] - D / 2) > 0.4) continue;
    (e.kind === 'door' ? doors : wins).push([Math.min(a[0], b[0]), Math.max(a[0], b[0]), e]);
  }
  const main = doors.find(d => /entrada/i.test(d[2].name || '')) || doors.sort((p, q) => Math.abs((p[0] + p[1]) / 2) - Math.abs((q[0] + q[1]) / 2))[0] || null;
  const taken = [];
  const free = (x0, x1, avoidWin = true) => x0 > -W / 2 + 0.25 && x1 < W / 2 - 0.25
    && !doors.some(([a, b]) => x1 > a - 0.12 && x0 < b + 0.12) && !(avoidWin && wins.some(([a, b]) => x1 > a - 0.05 && x0 < b + 0.05))
    && !taken.some(([a, b]) => x1 > a && x0 < b);
  const d0 = main ? main[0] : -0.6, d1 = main ? main[1] : 0.6;
  if (torches) for (const x of [d0 - 0.4, d1 + 0.4]) {
    if (!free(x - 0.15, x + 0.15, false)) continue;
    taken.push([x - 0.15, x + 0.15]);
    // V6 (16): tocha com a origem no chão (o modelo já tem o suporte a 1,55 m)
    B.item('torch-wall', r3(x), 0, D / 2 + 0.12, 0, {});
    B.light(r3(x), 2.0, D / 2 + 0.6, { kelvin: 1900, intensity: 4, distance: 8, animation: 'flicker', name: 'Tocha da entrada' });
  }
  // perto da porta primeiro (dos dois lados), longe de janelas; sem lugar livre de janela, aceita na frente de uma
  const cands = [];
  for (let k = 0; k <= 24; k++) { const o = 1.15 + k * 0.25; cands.push(d1 + o, d0 - o); }
  for (const avoidWin of [true, false]) for (const x of cands) {
    if (!free(x - 0.5, x + 0.5, avoidWin)) continue;
    B.item('banner', r3(x), 0, D / 2 + 0.2, 0, { collider: 'none', params: { color: plan.signColor || '#7a1420' } });
    return;
  }
}

/** Construção no lugar (sem rua/calçada próprias): fachada com letreiro (moderno) ou estandarte e tochas (medieval). */
function assemblePlaced(o, R, plan, title, style) {
  const pl = o.place;
  const at = { origin: pl.origin || [0, 0], rotation: pl.rotation || 0, baseY: pl.baseY || 0 };
  const fac = style === 'modern' ? facadeOf(plan.facade) : null; // V7 (35)
  const res = buildFromPlan({ style, material: fac?.material || matOf(o, R), seed: o.seed, furnish: o.furnish !== false, roof: style === 'modern' ? 'flat' : 'gable', ...at, power: o.power !== false, powerOff: !!o.powerOff, ...(pl.theme ? { theme: pl.theme } : {}) }, { ...plan, prefix: 'estab-' });
  const [W, D] = res.size;
  const B = new Builder({ groupId: res.groupId, ...at });
  B.ents = res.entities;
  if (res.builder) B.npcNames = (res.builder.npcNames ||= new Set()); // W5: nomes únicos por mapa
  const name = plan.title || title;
  if (style === 'modern') { if (!applyFacade(B, plan.facade, { W, D, text: name, signColor: plan.signColor })) B.item('store-sign', 0, 0.3, D / 2 + 0.17, 0, { collider: 'none', params: { text: String(name).toUpperCase().slice(0, 18), color: plan.signColor || '#ffd166', bg: '#1d1f22' } }); }
  else {
    frontDecor(B, res, W, D, plan, o.lights !== false && pl.torches !== false); // V7 (11): ao lado da porta
  }
  if (plan.decorate) plan.decorate(B, { W, D, o, R }); // V7 (W2f, 30): elevador, ambulância e heliponto também no lote da cidade
  const [fx, fz] = B.P(0, D / 2 + 2);
  return { entities: B.ents, size: [W, D], groupId: res.groupId, title: name, front: [r3(fx), r3(fz)], building: res };
}

// ------------------------------------------------------------------ estabelecimentos
const SZ = (o, a) => bySize(o, a);
const pickTitle = (R, list) => R.pick(list);

function genHospital(o, R) {
  // V7 (W2f, 30): hospital de vários andares (build/hospital.js): 2 andares pequeno, 3 médio, 4 grande
  const plan = hospitalPlan(o);
  const title = STYLE(o) === 'medieval' ? pickTitle(R, ['Casa de Cura', 'Hospício de São Lázaro', 'Templo da Cura']) : pickTitle(R, ['Hospital Santa Clara', 'Hospital Municipal', 'Pronto-Socorro Central']);
  return assemble(o, R, { ...plan, title, signColor: '#e63946', facade: 'hospital' }, { title });
}
function genSchool(o, R) {
  const res = genSchoolRaw(o, R);
  stripSchoolWeapons(res.entities); // V8 (U-B, 6.2/2): REGRA — nenhuma arma na escola (objetos, loot de armários e equipamento de NPCs)
  return res;
}
function genSchoolRaw(o, R) {
  // V7 (25, W2g): escola moderna = formação nova (build/school.js) nos mapas de escola; no lote da cidade (o.place) e no
  // estilo medieval segue o layout antigo abaixo (o lote da cidade tem 24 × 19,5 m; a escola nova tem 36 a 80 m)
  if (STYLE(o) !== 'medieval' && !o.place) { const sp = schoolPlan(o, R); return assemble(o, R, sp.plan, { title: sp.title }); }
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
  // V8 (W2 D6): fachada fundida (toldo + vitrine + placa) no modo moderno
  const modern = STYLE(o) === 'modern';
  return assemble(o, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.6 }, title, signColor: '#c9a227', facade: modern ? 'library' : null, ...(modern && !o.place ? { podium: LIB_PODIUM.lot.h, frontClear: libFront(LIB_PODIUM.lot) } : {}), ...(modern ? { decorate: decorLibrary(), rooftop: { sky: { w: 4.5, d: 3.2 } }, window: { width: 1.8, height: 1.9, sill: 0.7, spacing: 3.6 } } : {}) }, { title }); // V8 (U-B, 6.2/3): neoclássica
}
function genButcher(o, R) {
  const W = SZ(o, [9, 10.5, 13.5]), D = SZ(o, [9, 10.5, 12]);
  const rooms = frontBack(W, D, 4, ['cold-room', 'butcher-prep'], 'butcher-shop', R);
  const fac = STYLE(o) === 'modern' ? 'butcher' : null; // V7 (35)
  const title = STYLE(o) === 'medieval' ? 'Açougue do Mestre Bruno' : pickTitle(R, ['Açougue Boi Gordo', 'Casa de Carnes Ouro', 'Açougue Central']);
  return assemble(o, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.4 }, title, signColor: '#e63946', facade: fac }, { title });
}
function genMarket(o, R, big) {
  // V7 (W1e, 28): supermercado avulso (fora da cidade) fica maior: pequeno 36×28, médio 44×34, grande 50×40 m
  const huge = big && !o.place; // o lote da cidade (o.place) mantém o tamanho antigo (cabe no quarteirão)
  const W = big ? SZ(o, huge ? [36, 44, 50] : [24, 27, 33]) : SZ(o, [12, 13.5, 15]), D = big ? SZ(o, huge ? [28, 44, 48] : [19.5, 22.5, 25.5]) : SZ(o, [10.5, 12, 13.5]);
  // V7 (32/28): mercadinho de esquina e supermercado têm salões próprios (o do shopping segue o market-floor antigo)
  const modern = STYLE(o) === 'modern';
  const front = !modern ? 'market-floor' : big ? 'supermarket-floor' : 'corner-store';
  const rooms = frontBack(W, D, big ? 5 : 3.75, big ? ['stockroom', 'butcher-prep', 'stockroom', 'restroom'] : ['stockroom', 'restroom'], front, R);
  const title = STYLE(o) === 'medieval' ? (big ? 'Mercado Coberto' : 'Empório do Vilarejo') : (big ? pickTitle(R, ['Hipermercado Preço Bom', 'Supermercado Economia']) : pickTitle(R, ['Mercadinho da Esquina', 'Minimercado São Jorge']));
  return assemble(o, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: big ? 2.4 : 1.6 }, title, signColor: '#90be6d', facade: modern ? (big ? 'market-big' : 'corner-store') : null, ...(modern ? { decorate: big ? decorSupermarket(1, title) : decorCornerStore(), ...(big ? { rooftop: { avoid: [{ x0: -clamp(W * 0.3, 6, 12) / 2 - 0.6, x1: clamp(W * 0.3, 6, 12) / 2 + 0.6, z0: D / 2 - 1.6, z1: D / 2 }] } } : {}) } : {}) }, { title }); // V8 (U-B, 6.2/5-6)
}
/** Lojas que o shopping sorteia (V5, pacote P: + sorveteria e cafeteria). o.mustStores entram primeiro. */
export const MALL_STORES = ['store-clothes', 'store-weapons', 'store-accessories', 'store-barber', 'store-general', 'market-floor'];
/** Shopping no lote da cidade (o.place): mesmo layout de antes, cabe no lote (27×22,5 a 33×30). */
function genMallLot(o, R) {
  const W = SZ(o, [27, 30, 33]), D = SZ(o, [22.5, 27, 30]);
  const must = (o.mustStores || []).filter(t => MALL_STORES.includes(t));
  const stores = [...must, ...R.shuffle(MALL_STORES.filter(t => !must.includes(t)))];
  const n = SZ(o, [2, 3, 3]);
  const p = corridorPlan(W, D, { lobbyD: 6, corrW: 6, left: stores.slice(0, n), right: stores.slice(n, n * 2), lobby: 'food-court', corridor: 'mall-hall' });
  const title = pickTitle(R, ['Shopping Center Aurora', 'Shopping Vila Nova', 'Mega Mall']);
  return assemble({ ...o, style: 'modern' }, R, { W, D, floors: [{ rooms: p.rooms, open: p.open, doorWidth: (a, b) => ((a.vitrine && b.type === 'mall-hall') || (b.vitrine && a.type === 'mall-hall') ? 1.6 : null) }], entrance: { x: W / 2, width: 2.4, name: 'Entrada do shopping' }, title, signColor: '#ff006e', window: { spacing: 5 } }, { title });
}
// ------------------------------------------------------------------ shopping de verdade (V7 W2a, item 33)
// Andares com átrio vazado no meio, anel de lojas e corredores em cada andar, praça de alimentação grande no térreo e
// em cima, cinema (salas no último andar), academia e banheiro. Escadas rolantes ficam nos corredores laterais: cada
// uma sobe de um andar ao seguinte e passa por um vão no piso de cima (tipo 'mall-hole', sem piso). Guarda-corpos
// marcam a beirada do átrio. Lote da cidade (o.place): mantém o layout antigo (genMallLot).
const MALL_KIND = {
  clothes: { shop: 'clothes', role: 'vendor', names: ['Moda Estilo Vivo', 'Boutique Passarela'] },
  shoes: { shop: 'clothes', role: 'vendor', names: ['Pisada Certa', 'Calçados Passo Firme'] },
  electronics: { shop: 'general', role: 'vendor', names: ['Eletro Mundo', 'TechPlus Shopping'] },
  books: { shop: 'general', role: 'vendor', names: ['Livraria Página Dupla', 'Letra Viva'] },
  toys: { shop: 'general', role: 'vendor', names: ['Brinquedos Pimentinha', 'Mundo da Criança'] },
  jewelry: { shop: 'accessories', role: 'vendor', names: ['Joias Brilho Eterno', 'Diamante Real'] },
  perfume: { shop: 'accessories', role: 'vendor', names: ['Cheiro Bom', 'Essência & Cia'] },
  phones: { shop: 'general', role: 'vendor', names: ['Celular Já', 'Zap Cell'] },
  sports: { shop: 'weapons', role: 'vendor', names: ['Esporte Fino Arena', 'Radical Sports'] },
  pharmacy: { shop: 'pharmacy', role: 'pharmacist', names: ['Drogaria Saúde Já', 'Farmácia Sempre Aberta'] },
};
const MALL_WALLS = { clothes: ['fitting-room', 'shoe-shelf', 'potted-plant'], shoes: ['shoe-shelf', 'shoe-shelf', 'bench-wood'], electronics: ['bookshelf-modern', 'arcade-cabinet', 'filing-cabinet'], books: ['bookshelf-modern', 'bookshelf-modern', 'bookshelf-modern'], toys: ['plastic-crate', 'arcade-cabinet', 'bench-park'], jewelry: ['potted-plant', 'filing-cabinet'], perfume: ['bookshelf-modern', 'potted-plant', 'mannequin'], phones: ['display-fridge', 'filing-cabinet'], sports: ['weapon-rack', 'weapon-rack', 'plastic-crate'], pharmacy: ['medical-cabinet', 'medical-cabinet', 'display-fridge'] };
const MALL_ISLAND = { clothes: 'clothes-rack', shoes: 'shoe-shelf', electronics: 'filing-cabinet', books: 'bookshelf-modern', toys: 'plastic-crate', jewelry: 'jewelry-case', perfume: 'potted-plant', phones: 'filing-cabinet', sports: 'plastic-crate', pharmacy: 'medical-cabinet' };
const MALL_BG = { clothes: '#ff006e', shoes: '#3a0ca3', electronics: '#0077b6', books: '#6b4226', toys: '#ffb703', jewelry: '#c9a227', perfume: '#8e44ad', phones: '#2b2d42', sports: '#e63946', pharmacy: '#2a9d8f' };
const FAST_FOOD = [['Burgão do Zé', '#ffb703'], ['Pizza Massa Mamma', '#e63946'], ['Sushi Rolê', '#2a9d8f'], ['Frango Dourado', '#f77f00'], ['Café Cafeína', '#6b4226'], ['Sorvete Glaciar', '#ff4f8b'], ['Taco Loco', '#43aa8b'], ['Hot Dog do Tio', '#d62828'], ['Massa Rápida', '#9d4edd'], ['Cookie Forno', '#c77dff']];
const MALL_HUBS = new Set(['mall-walk', 'mall-lobby', 'food-court-big', 'cinema-lobby']);

// loja do shopping: um tipo só, com o ramo (roupas, calçados, livraria…) escolhido pelo rect.kind
T('mall-store', { label: 'Loja do shopping', vitrine: true, floor: { modern: 'marble', medieval: 'planks' }, furnish(ctx) {
  const { F, R, rect } = ctx;
  const kind = MALL_KIND[rect.kind] ? rect.kind : 'clothes', K = MALL_KIND[kind];
  const shopName = rect.name || R.pick(K.names);
  counterWithClerk(ctx, 'shop-counter', K.shop, { name: shopName, role: K.role });
  wallMany(F, MALL_WALLS[kind], 3);
  const i = F.inner;
  F.grid(MALL_ISLAND[kind], { x0: i.x0 + 1.2, x1: i.x1 - 1.2, z0: i.z0 + 2.4, z1: i.z1 - 1.2, rot: 0, gapX: 1.4, gapZ: 1.4, max: 2 });
  const s = F.wallSpot(0.8, 0.2, false, [rect.x0 > 0 ? 'left' : 'right']);
  if (s) F.deco('store-sign', s.x, s.z, s.rot, { y: SIGN_Y_WALL, params: { text: shopName.toUpperCase().slice(0, 18), color: '#ffffff', bg: MALL_BG[kind] } });
} });
// sala de cinema: tela na parede do fundo (longe da porta) e fileiras de poltronas de frente para ela
T('cinema-sala', { label: 'Sala de cinema', windows: false, floor: { modern: 'carpet', medieval: 'planks' }, furnish(ctx) {
  const { F, rect } = ctx;
  const far = rect.x0 > 0 ? rect.x1 : rect.x0, inward = rect.x0 > 0 ? -1 : 1, cz = (rect.z0 + rect.z1) / 2;
  F.deco('cinema-screen', far + inward * 0.35, cz, inward * Math.PI / 2, {});
  F.deco('cinema-rows', far + inward * 5.0, cz, -inward * Math.PI / 2, { collider: 'box', params: { rows: 3, cols: 7 } });
} });
T('cinema-lobby', { label: 'Saguão do cinema', hub: true, floor: { modern: 'marble', medieval: 'planks' }, lights: c => hallLights(c, 2), furnish(ctx) {
  const { F } = ctx;
  // só o balcão (bilheteria e bomboniere): móveis extras no saguão bloqueavam as portas do andar (validate)
  counterWithClerk(ctx, 'shop-counter', 'snacks', { name: 'Bilheteria e Bomboniere', role: 'cashier' });
  // V8 (Shopping 7): fila da bilheteria — 5 a 8 pessoas em pé, uma atrás da outra, numa coluna livre do saguão
  // (cada lugar só entra se couber sem tocar no balcão nem nas portas: F.fits/F.reserve, como a praça de alimentação)
  if (ctx.modern) {
    const { R } = ctx, li = F.inner, want = 5 + R.int(0, 3), x = li.x0 + (li.x1 - li.x0) * 0.42;
    let made = 0;
    for (let z = li.z1 - 1.0; made < want && z > li.z0 + 0.6; z -= 0.8) {
      const box = { x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 };
      if (!F.fits(box)) continue;
      F.reserve(box);
      npc(ctx, x, z, Math.PI / 2, 'Cliente ' + R.pick(['Bruna', 'Caio', 'Dora', 'Enzo', 'Fátima', 'Hélio', 'Iris', 'Jonas']), 'customer');
      made++;
    }
  }
} });
T('gym-hall', { label: 'Academia', floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F, rect, R } = ctx, cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  // duas fileiras de aparelhos (footprint 2,4 × 4,2 m): sem sobreposição entre si
  for (const dz of [-2.2, 2.2]) F.deco('gym-cluster', cx, cz + dz, 0, { collider: 'box' });
  // V7 (W2k, item 33): treino na esteira — uma pessoa correndo em cada esteira (pose 'run', no lugar, de frente para os aparelhos)
  if (ctx.modern) for (const dz of [-2.2, 2.2]) npc(ctx, cx - 0.8, cz + dz, Math.PI, 'Atleta ' + R.pick(['Gabi', 'Lucas', 'Mari', 'Rafa']), 'customer', null, { pose: 'run' });
  wallMany(F, ['potted-plant', 'potted-plant'], 2);
  const s = F.wallSpot(0.8, 0.2, false, [rect.x0 > 0 ? 'left' : 'right']);
  if (s) F.deco('store-sign', s.x, s.z, s.rot, { y: SIGN_Y_WALL, params: { text: 'ACADEMIA', color: '#ffffff', bg: '#111111' } });
} });
// vão de escada rolante: sem piso (o lance passa por ele), folha de corredor (não recebe porta)
T('mall-hole', { label: 'Vão da escada rolante', noFloor: true, leaf: true, windows: false, lights: () => {}, furnish() {} });
// corredor sem móveis: bancos e lixeiras nas paredes bloqueavam portas e o pouso das escadas rolantes (validate)
T('mall-walk', { label: 'Corredor do shopping', hub: true, noFill: true, floor: { modern: 'marble', medieval: 'cobblestone' }, lights: c => hallLights(c, 2), furnish(ctx) {
  wallMany(ctx.F, ['potted-plant', 'potted-plant'], 2); // só dois vasos de parede (o resto fica livre para o pouso e as portas)
} });
T('mall-lobby', { label: 'Saguão de entrada', hub: true, floor: { modern: 'marble', medieval: 'cobblestone' }, lights: c => hallLights(c, 3), furnish(ctx) {
  const { F, R } = ctx, li = F.inner;
  wallMany(F, ctx.modern ? ['palm-planter', 'bench-park', 'palm-planter', 'bench-park', 'trash-can'] : ['potted-plant', 'bench-park', 'potted-plant', 'bench-park', 'trash-can'], 5); // V8 (U-B, 6.2/7): palmeiras em floreira
  // V7 (W2h, 3): dois seguranças nos cantos do saguão (uniforme de segurança já existe em serviceOutfits)
  if (ctx.modern) for (const x of [li.x0 + 1.0, li.x1 - 1.0]) npc(ctx, x, li.z0 + 1.0, Math.PI, 'Segurança ' + R.pick(['Ari', 'Bento', 'Cida', 'Diego']), 'security');
  // V8 (D2): família na entrada — mãe e uma criança lado a lado (age 'child': altura de criança em npc/cityFolk)
  if (ctx.modern) {
    const fx = (li.x0 + li.x1) / 2, fz = li.z1 - 1.4, seed = Math.floor(R.next() * 1e9);
    npc(ctx, fx - 0.45, fz, 0, 'Mãe ' + R.pick(['Dalva', 'Helena', 'Luana']), 'customer');
    npc(ctx, fx + 0.35, fz + 0.1, 0, 'Criança ' + R.pick(['Lia', 'Pedro', 'Theo']), 'customer', null, { npc: { role: 'customer', seed, age: 'child' } });
  }
  // V7 (W2e): mapa e informações do shopping (quiosque encostado na parede, letreiro acima)
  if (F.wallItem('kiosk', { sides: ['back', 'left', 'right'] })) {
    const s = F.wallSpot(1.0, 0.2, false, ['back', 'left', 'right']);
    if (s) F.deco('store-sign', s.x, s.z, s.rot, { y: SIGN_Y_WALL, params: { text: 'MAPA E INFORMAÇÕES', color: '#ffffff', bg: '#1d3557' } });
  }
} });
// praça de alimentação grande: balcões de fast food (paródia) encostados nas paredes, cardápio e mesas no resto
T('food-court-big', { label: 'Praça de alimentação', hub: true, floor: { modern: 'tiles', medieval: 'planks' }, lights: c => hallLights(c, 3), furnish(ctx) {
  const { F, R } = ctx, i = F.inner;
  const list = R.shuffle(FAST_FOOD.slice()).slice(0, 6 + R.int(0, 4));
  let made = 0, diners = 0;
  for (const [name, color] of list) {
    if (!counterWithClerk(ctx, 'shop-counter', 'snacks', { name, role: 'cook' })) break;
    made++;
    const s = F.wallSpot(1.2, 0.2, false, ['back', 'left', 'right', 'front']);
    if (s) F.deco('store-sign', s.x, s.z, s.rot, { y: SIGN_Y_WALL, params: { text: name.toUpperCase().slice(0, 18), color: '#ffffff', bg: color } });
    const m = F.wallSpot(1.6, 0.2, false, ['back', 'left', 'right', 'front']);
    if (m) F.deco('menu-board', m.x, m.z, m.rot, { y: 1.2, params: { w: 1.6, h: 1.1 } });
  }
  // V8 (6.2/7, P7): fonte luminosa no centro da praça do térreo (embaixo do átrio/domo), antes das mesas: elas contornam a fonte
  // (F.place reserva o espaço, pad largo deixa passagem). Sem programa novo: o brilho é do próprio asset e a luz entra no orçamento do salão.
  if (ctx.modern && !(F.room?.level > 0)) {
    const fcx = (i.x0 + i.x1) / 2, fcz = Math.min(Math.max(0, i.z0 + 2.5), i.z1 - 2.5), fz = [];
    for (let z = i.z0 + 2.5; z <= i.z1 - 2.5; z += 0.5) fz.push(z);
    fz.sort((a, b) => Math.abs(a - fcz) - Math.abs(b - fcz));
    let fo = null; for (const z of fz) if ((fo = F.place('mall-fountain', fcx, z, 0, { pad: 0.9 }))) break;
    if (fo && ctx.o?.lights !== false) ctx.B.light(fo.x, ctx.by + 1.3, fo.z, { kelvin: 7500, intensity: 2.2, distance: 6.5, level: ctx.L, circuit: ctx.circuit, name: 'Luz da fonte' });
  }
  // V7 (W2h, 4): grade mais espaçada na praça grande (4 × 3,4 m, antes 3,2 × 2,6): menos mesas e cadeiras por quadro
  const nx = Math.max(1, Math.floor((i.x1 - i.x0 - 1) / 4.0)), nz = Math.max(1, Math.floor((i.z1 - i.z0 - 1.6) / 3.4));
  let served = 0;
  for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) {
    const x = i.x0 + 0.5 + (a + 0.5) * (i.x1 - i.x0 - 1) / nx, z = i.z0 + 0.8 + (b + 0.5) * (i.z1 - i.z0 - 1.6) / nz;
    const box = { x0: x - 1.15, x1: x + 1.15, z0: z - 1.0, z1: z + 1.0 };
    if (!F.fits(box)) continue;
    F.reserve(box);
    const r = F.tableSet('restaurant-table', 'chair-modern', 4, { x, z, rot: 0, rot90: false }, { tableParams: { style: 'modern' }, food: served++ < 4 ? [R.pick(['food-burger', 'food-pizza', 'food-coffee'])] : [] });
    // V7 (W2e): clientes comendo na praça (até 8): sentados na cadeira ligada à mesa, de frente para ela (como no restaurante)
    if (r && diners < 8 && R.chance(0.6)) {
      const seats = (r.ents || []).filter(en => en?.primitive === 'pack:chair-modern');
      const side = R.chance(0.5) ? 1 : -1, j = R.chance(0.5) ? 0 : 1, seat = seats[j * 2 + (side > 0 ? 0 : 1)];
      const nm = `Cliente ${R.pick(['Bruna', 'Caio', 'Dora', 'Enzo', 'Fátima', 'Hélio', 'Iris', 'Jonas'])}`, sd = Math.floor(R.next() * 1e9);
      if (seat) { seat.id ||= uid('seat'); npc(ctx, x + (j ? 0.25 : -0.25), z + side * 0.75, side > 0 ? Math.PI : 0, nm, 'customer', null, { pose: 'sit', furniture: { id: seat.id, kind: 'chair', h: 0.48 }, media: serviceMedia('customer', sd, nm, { force: true }) }); diners++; }
    }
  }
  wallMany(F, ['potted-plant', 'trash-can', 'vending-machine', 'potted-plant'], 4);
  // V7 (W2h, 3): faxineiro na praça (colete laranja, o mesmo uniforme do repositor)
  // V8 (Shopping 7): o faxineiro empurra o carrinho de limpeza (caixa de carga) e usa o uniforme próprio ('cleaner');
  // um só no shopping (só na praça do térreo: a do 2º andar não recebe)
  if (ctx.modern && !(F.room?.level > 0)) {
    npc(ctx, i.x0 + 1.0, i.z1 - 1.0, 0, 'Faxineiro ' + R.pick(['Edna', 'Gilson', 'Rosa']), 'cleaner');
    F.place('box-cart', i.x0 + 1.0, i.z1 - 2.0, 0, {});
  }
  return made;
} });

/** V7 (W2l, estacionamento) — cobertura do shopping médio/grande (NF >= 3), por cima do último andar.
 *  Laje em y = T (0,78 m acima do último andar; o telhado tem 0,75 m, como o heliponto do hospital) em 4 faixas que
 *  cobrem o telhado menos o átrio aberto; mureta de 1 m (colisão de prop) na beirada externa e na do átrio; a cabine do
 *  elevador tem parada na cobertura (extra.elevator.roof: o cliente mostra "Cobertura"; o servidor só olha group/level);
 *  fileira de vagas numeradas na ala direita (uma primitiva por fileira); carros parados como veículos da cidade (dirigíveis:
 *  mesmo tipo de entidade de `B.vehicle`); guarita com segurança; escada da cobertura no corredor do lado oposto ao vão
 *  da escada rolante do último andar. Sem luz real. */
function mallRoofPark(B, R, G) {
  const { NF, x0, x1, z0, z1, vx0, vx1, vz0, vz1, lw0, rw1, zh0, zh1, ex, ez, holeSide } = G;
  const T = NF * FLOOR_H + 0.78, lvl = NF;
  // V8 (Shopping 5): a escada da cobertura sobe POR BAIXO da laje (a rampa vai do andar de baixo até T). O poço da laje
  // é a faixa cx±0,7 × [zh0−0,55 ; zh1+0,55] (o lance inteiro, do pouso de cima ao de baixo): sem ele a laje ficava por
  // cima da rampa e o token atravessava. Até agora só o telhado (prop 'roof') era cortado.
  const onRight = holeSide(NF - 1) === 'L', cx = onRight ? (vx1 + rw1) / 2 : (lw0 + vx0) / 2;
  const well = [cx - 0.7, cx + 0.7, zh0 - 0.55, zh1 + 0.55];
  const cutWell = ([xa, xb, za, zb]) => {
    const [ax0, ax1, az0, az1] = well;
    const ox0 = Math.max(xa, ax0), ox1 = Math.min(xb, ax1), oz0 = Math.max(za, az0), oz1 = Math.min(zb, az1);
    if (ox0 >= ox1 || oz0 >= oz1) return [[xa, xb, za, zb]];
    return [[xa, ox0, za, zb], [ox1, xb, za, zb], [ox0, ox1, za, oz0], [ox0, ox1, oz1, zb]].filter(([a, b, c, d]) => b - a > 0.05 && d - c > 0.05);
  };
  const wc = (well[2] + well[3]) / 2; // centro do poço em z
  const slab = (xa, xb, za, zb) => {
    const ps = cutWell([xa, xb, za, zb]);
    const cutIt = ps.length !== 1 || ps[0][0] !== xa || ps[0][1] !== xb || ps[0][2] !== za || ps[0][3] !== zb;
    for (const [a, b, c, d] of ps) {
      B.prop('floor', (a + b) / 2, T, (c + d) / 2, 0, { name: 'Piso da cobertura', collider: 'none', level: lvl, surface: 'stone', params: { w: r3(b - a), d: r3(d - c), thickness: 0.06, material: 'asphalt' } });
      // retalho do lado do poço (sem objeto, o validador acusa cômodo vazio): um vaso na ponta longe do poço
      if (cutIt && (b - a) * (d - c) >= 2.5) B.item('potted-plant', (a + b) / 2, T, (c + d) / 2 > wc ? d - 1.0 : c + 1.0, 0, { collider: 'box', level: lvl });
    }
  };
  slab(vx1, x1, z0, z1); slab(x0, vx0, z0, z1); slab(vx0, vx1, z0, vz0); slab(vx0, vx1, vz1, z1);
  // faixas do átrio (frente e trás): um vaso em cada uma (sem objeto, o validador acusa cômodo vazio)
  for (const zc of [(z0 + vz0) / 2, (vz1 + z1) / 2]) B.item('potted-plant', (vx0 + vx1) / 2, T, zc, 0, { collider: 'box', level: lvl });
  // mureta: beirada externa (4 lados) e beirada do átrio (4 lados do vão)
  const rail = (x, z, rot, len) => B.prop('fence', x, T, z, rot, { name: 'Mureta da cobertura', level: lvl, surface: 'wood', params: { length: r3(len), height: 1.0, style: 'iron' } });
  rail(x0 + 0.25, (z0 + z1) / 2, Math.PI / 2, z1 - z0); rail(x1 - 0.25, (z0 + z1) / 2, Math.PI / 2, z1 - z0);
  rail((x0 + x1) / 2, z0 + 0.25, 0, x1 - x0); rail((x0 + x1) / 2, z1 - 0.25, 0, x1 - x0);
  rail(vx0 - 0.08, (vz0 + vz1) / 2, Math.PI / 2, vz1 - vz0); rail(vx1 + 0.08, (vz0 + vz1) / 2, Math.PI / 2, vz1 - vz0);
  rail((vx0 + vx1) / 2, vz0 - 0.08, 0, vx1 - vx0); rail((vx0 + vx1) / 2, vz1 + 0.08, 0, vx1 - vx0);
  // elevador: a cabine da cobertura fica na mesma x/z das outras (o servidor leva o token pelo group/level)
  B.prop('pack:elevator-cabin', ex, T, ez, 0, { name: 'Elevador (cobertura)', collider: 'none', level: lvl, extra: { elevator: { group: 'mall', level: NF, roof: true }, interact: { state: 'closed' } } });
  // escada da cobertura: no corredor do lado oposto ao vão do último andar (lá o piso do andar de cima é contínuo)
  const y0 = (NF - 1) * FLOOR_H, len = 6, zS = zh1;
  B.prop('stairs', cx, y0, zS, Math.PI, { name: 'Escada da cobertura', collider: 'box', level: NF - 1, surface: 'stone', params: { w: 1.2, length: len, height: r3(T - y0), steps: 14, material: 'concrete', rail: true }, extra: { stairs: { fromLevel: NF - 1, toLevel: NF, bottom: B.V(cx, y0, zS + 0.55), top: B.V(cx, T, zS - len - 0.55) } } });
  // telhado (prop único, local): corta um poço de 1,4 m em volta do lance (x = cx, z de zh0−0,7 a zh1+0,7)
  const roofI = B.ents.findIndex(e => e.kind === 'prop' && e.primitive === 'roof' && e.level === NF);
  if (roofI >= 0) {
    const rf = B.ents[roofI], rw = rf.params.w / 2, rd = rf.params.d / 2;
    B.ents.splice(roofI, 1);
    const ax0 = cx - 0.7, ax1 = cx + 0.7, az0 = zh0 - 0.7, az1 = zh1 + 0.7;
    for (const [xa, xb, za, zb] of [[-rw, ax0, -rd, rd], [ax1, rw, -rd, rd], [ax0, ax1, -rd, az0], [ax0, ax1, az1, rd]]) {
      if (xb - xa < 0.05 || zb - za < 0.05) continue;
      const p = B.prop('roof', (xa + xb) / 2, NF * FLOOR_H, (za + zb) / 2, 0, { name: rf.name, collider: 'none', level: NF, surface: rf.surface, params: { ...rf.params, w: r3(xb - xa), d: r3(zb - za), overhang: 0 }, extra: { roof: true, roofHidden: false } });
      p.footprint = rf.footprint;
    }
  }
  // guarita na frente da escada, com um segurança (atrás do balcão, de frente para a entrada)
  const zb = zh0 - 3.5;
  B.prop('pack:mall-booth', cx, T, zb, 0, { name: 'Guarita do estacionamento', level: lvl, collider: 'box' });
  npc({ B, L: lvl, by: T, R, modern: true }, cx, zb + 0.35, 0, 'Segurança ' + R.pick(['Ari', 'Bento', 'Cida', 'Diego']), 'security');
  B.item('store-sign', cx, T, zb + 1.25, 0, { collider: 'none', level: lvl, params: { text: 'ESTACIONAMENTO', color: '#ffffff', bg: '#1d3557' } });
  // vagas: uma fileira na ala direita (x entre 16,9 e 22,1; o corredor de carros fica do lado do átrio)
  const XC = x1 - 3.0, pitch = 2.5, n = Math.floor((z1 - z0 - 3) / pitch);
  B.prop('pack:mall-park-row', XC, T, 0, 0, { name: 'Vagas numeradas', collider: 'none', level: lvl, params: { n, pitch, depth: 5.2 } });
  // carros parados: 6 (médio) ou 10 (grande) vagas ocupadas, escolhidas pelo sorteio da semente
  const count = Math.min(n, NF >= 4 ? 10 : 6);
  for (const i of R.shuffle(Array.from({ length: n }, (_, k) => k)).slice(0, count)) {
    let v = pickCar(R); if (v.kind === 'motorcycle') v = { kind: 'sedan', color: v.color };
    // groupId: o carro sai do desenho junto com a cobertura (cityLod); quando sai do prédio, a reconstrução do índice o tira do grupo
    const car = B.vehicle(v.kind, XC, T + 0.02, (i - (n - 1) / 2) * pitch, Math.PI / 2, { name: 'Carro estacionado', ...(v.color ? { color: v.color } : {}) });
    // sem `level` numérico: levelOf (engine/levels.js) deriva o andar da altura. Com level=NF fixo, o carro que sai da
    // cobertura continuava no andar de cima (o validador e a visão usam o level).
    delete car.level;
    if (B.groupId) car.groupId = B.groupId;
  }
}

function genMall(o, R) {
  if (o.place) return genMallLot(o, R);
  // V8 (D2): layout 'mapa90' = shopping de mapa próprio, 90 × 70 m, 3 andares e 6 lojas por ala (o padrão fica igual)
  const mapa = o.layout === 'mapa90';
  const n = mapa ? 6 : SZ(o, [3, 4, 5]), NF = mapa ? 3 : SZ(o, [2, 3, 4]);
  const W = mapa ? 90 : SZ(o, [36, 45, 60]), D = mapa ? 70 : SZ(o, [27, 36, 45]);
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const aw = W * 0.36, vx0 = -aw / 2, vx1 = aw / 2, ww = 4.5;
  const lw0 = vx0 - ww, rw1 = vx1 + ww;      // corredor esquerdo [lw0, vx0]; corredor direito [vx1, rw1]
  const hub = 7, vz0 = z0 + hub, vz1 = z1 - hub; // átrio: z entre as alas da frente e de trás (andares de cima)
  // trecho do corredor onde a escada rolante sobe ao andar de cima: em frente ao átrio (longe dos saguões, que o vão
  // não pode tocar — o planejador de portas ligaria o saguão ao vão, que não tem piso, e isolaria o saguão)
  const zh0 = vz0 + 2, zh1 = zh0 + 6;
  const ds = D / n;
  const kinds = R.shuffle(Object.keys(MALL_KIND));
  let ki = 0;
  const must = (o.mustStores || []).filter(Boolean);
  const holeSide = L => ((L - 1) % 2 === 0 ? 'L' : 'R'); // a escada do andar L−1 para L passa por este lado no andar L
  const floors = [];
  for (let L = 0; L < NF; L++) {
    const rooms = [], open = [];
    const top = L === NF - 1 && L >= 2;
    // lojas dos dois lados
    const column = side => {
      const xa = side === 'L' ? x0 : rw1, xb = side === 'L' ? lw0 : x1;
      for (let k = 0; k < n; k++) {
        const za = z0 + k * ds, zb = k === n - 1 ? z1 : za + ds;
        const r = { x0: xa, x1: xb, z0: za, z1: zb, type: 'mall-store' };
        if (L === 0 && side === 'L' && k === 0) r.type = 'restroom';
        else if (L === 1 && side === 'L' && k === 0) r.type = 'gym-hall';
        // V7 (W2e): banheiro em cada andar (a 1ª loja da ala direita, no lado do saguão); cinema: 3 a 4 salas
        else if (L >= 1 && !top && side === 'R' && k === 0) r.type = 'restroom';
        else if (top && side === 'R' && k < Math.max(3, n - 1)) { r.type = 'cinema-sala'; }
        else if (L === 0 && k === 1 && must.length) r.type = must.shift();
        else { r.kind = kinds[ki++ % kinds.length]; }
        rooms.push(r);
      }
    };
    column('L');
    // corredores laterais. No andar que recebe a escada, o trecho do átrio (zh0..zh1) fica SEM cômodo: é o vão, sem
    // piso (a escada passa por ele). Uma faixa de 2,4 m junto das lojas continua com piso e liga os dois pedaços.
    // (um cômodo-vão ligado por "aberturas" isolava o corredor da frente no validador: o vão não é passável)
    const walk = side => {
      const left = side === 'L', xa = left ? lw0 : vx1, xb = left ? vx0 : rw1;
      if (L === 0 || holeSide(L) !== side) { rooms.push({ x0: xa, x1: xb, z0, z1, type: 'mall-walk' }); return; }
      const sx0 = left ? xa : xb - 2.4, sx1 = left ? xa + 2.4 : xb;   // faixa junto da loja
      // V7 (Z, pendência 1): o vão (sem piso) é um cômodo próprio entre a faixa e o corredor da frente. Sem ele, a
      // borda do corredor de trás ficava como parede em z = zh0 e a linha livre bloqueava o último passo da rampa.
      const hx0 = left ? sx1 : vx1, hx1 = left ? vx0 : sx0;
      const a = rooms.length; rooms.push({ x0: xa, x1: xb, z0, z1: zh0, type: 'mall-walk' });
      const s = rooms.length; rooms.push({ x0: sx0, x1: sx1, z0: zh0, z1: zh1, type: 'mall-walk' });
      const h = rooms.length; rooms.push({ x0: hx0, x1: hx1, z0: zh0, z1: zh1, type: 'mall-hole' });
      rooms.push({ x0: xa, x1: xb, z0: zh1, z1, type: 'mall-walk' });
      open.push([a, s], [a, h], [s, h]); // arcos, sem parede: o pouso da escada e o topo da rampa ficam livres (validate)
    };
    walk('L');
    walk('R');
    column('R');
    // hubs centrais: térreo = saguão + praça de alimentação; andares de cima = átrio aberto + corredor da frente e de trás
    if (L === 0) {
      rooms.push({ x0: vx0, x1: vx1, z0: z1 - 6, z1, type: 'mall-lobby' });
      rooms.push({ x0: vx0, x1: vx1, z0, z1: z1 - 6, type: 'food-court-big' });
    } else {
      rooms.push({ x0: vx0, x1: vx1, z0: vz1, z1, type: 'mall-walk' });
      const backType = L === 1 ? 'food-court-big' : (top ? 'cinema-lobby' : 'mall-walk');
      rooms.push({ x0: vx0, x1: vx1, z0, z1: vz0, type: backType });
    }
    const doorWidth = (a, b) => ((a.vitrine && MALL_HUBS.has(b.type)) || (b.vitrine && MALL_HUBS.has(a.type)) ? 1.6 : null);
    floors.push({ rooms, open, doorWidth });
  }
  const title = pickTitle(R, ['Shopping Center Aurora', 'Shopping Vila Nova', 'Mega Mall', 'Shopping Parque Central']);
  // escadas rolantes (uma por andar, lados alternados) e guarda-corpos do átrio
  const decorate = (B, { o: oo }) => {
    // V7 (W2k, item 33): elevador — uma cabine por andar, na mesma posição x/z (corredor da ala direita, ao lado do
    // átrio). extra.elevator {group, level} e interact.state (porta). O servidor leva o token entre as cabines
    // (server/mods/mallElevator.js) e a porta anima pelo estado (público/js/places/assetsMall.js, elevator-cabin).
    const ex = (vx1 + rw1) / 2, ez = (zh1 + z1) / 2;
    for (let L = 0; L < NF; L++) {
      B.prop('pack:elevator-cabin', ex, L * FLOOR_H + (L === 0 ? 0.02 : 0), ez, 0, { name: 'Elevador', collider: 'none', level: L, extra: { elevator: { group: 'mall', level: L }, interact: { state: 'closed' } } });
    }
    for (let L = 0; L < NF - 1; L++) {
      const cx = holeSide(L + 1) === 'L' ? (lw0 + 2.4 + vx0) / 2 : (vx1 + rw1 - 2.4) / 2; // no meio do vão
      const y0 = L * FLOOR_H + (L === 0 ? 0.02 : 0), rise = FLOOR_H - (L === 0 ? 0.02 : 0), len = 6;
      const zStart = zh1; // a escada sobe para −Z, do fim do vão até o começo dele (o andar de cima fica em zh0 − 0,55)
      B.prop('stairs', cx, y0, zStart, Math.PI, {
        name: `Escada rolante ${L + 1}→${L + 2}`, collider: 'box', level: L, surface: 'stone',
        params: { w: 1.2, length: len, height: r3(rise), steps: 14, material: 'concrete', rail: true },
        extra: { stairs: { fromLevel: L, toLevel: L + 1, bottom: B.V(cx, y0, zStart + 0.55), top: B.V(cx, (L + 1) * FLOOR_H, zStart - len - 0.55) } },
      });
    }
    for (let L = 1; L < NF; L++) {
      const y = L * FLOOR_H, fence = (x, z, rot, length) => B.prop('fence', x, y, z, rot, { name: 'Guarda-corpo do átrio', level: L, surface: 'wood', params: { length: r3(length), height: 1.0, style: 'iron' } });
      // laterais: param antes e depois do vão da escada (o guarda-corpo perto do pouso bloqueava a subida)
      for (const [za, zb] of [[vz0, zh0 - 1.2], [zh1 + 1.2, vz1]]) if (zb - za > 0.5) {
        fence(vx0 - 0.08, (za + zb) / 2, Math.PI / 2, zb - za);
        fence(vx1 + 0.08, (za + zb) / 2, Math.PI / 2, zb - za);
      }
      fence((vx0 + vx1) / 2, vz0 - 0.08, 0, vx1 - vx0);
      fence((vx0 + vx1) / 2, vz1 + 0.08, 0, vx1 - vx0);
    }
    // V7 (Z, pendência 1): a sala do vão fecha o lado do átrio com parede. A linha livre da mão do token bate nela e a
    // esteira para no meio da descida. O trecho da parede do átrio que fica em frente ao vão é cortado (a abertura é
    // a de antes); o resto da parede do átrio não muda.
    for (let L = 1; L < NF; L++) {
      const xe = holeSide(L) === 'L' ? vx0 : vx1;
      const pa = B.P(xe, z0), pb = B.P(xe, z1), same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.02;
      for (const w of B.ents.filter(e => e.kind === 'wall' && e.level === L && ((same(e.a, pa) && same(e.b, pb)) || (same(e.a, pb) && same(e.b, pa))))) {
        // V8 (Shopping 5): remoção NO MESMO array (B.remove reatribui B.ents; o assemble devolve o array original, então a
        // parede antiga ficava e tudo o que vinha depois — cobertura, laje, escada da cobertura — se perdia)
        B.ents.splice(B.ents.indexOf(w), 1);
        const o = { bottom: w.bottom - B.baseY, thickness: w.thickness, height: w.height, material: w.material, color: w.color, level: L, name: w.name };
        B.wall([xe, z0], [xe, zh0], o);
        B.wall([xe, zh1], [xe, z1], o);
      }
    }
    // V8 (Shopping 7): seguranças de pé no corredor da frente, no 1º andar e no último (uniforme de segurança; o corredor
    // da frente é livre: a guarda-corpo do átrio fica a ~3,5 m e a escada rolante do outro lado)
    for (const L of [...new Set([1, NF - 1])]) npc({ B, L, by: L * FLOOR_H, R, modern: true }, 0, (vz1 + z1) / 2, Math.PI, 'Segurança ' + R.pick(['Ari', 'Bento', 'Cida', 'Diego']), 'security');
    // V7 (W2l, item 33): cobertura com estacionamento (médio e grande)
    if (NF >= 3) mallRoofPark(B, R, { NF, x0, x1, z0, z1, vx0, vx1, vz0, vz1, lw0, rw1, zh0, zh1, ex, ez, holeSide });
  };
  const decorUB = decorMall(NF, { vx0, vx1, vz0, vz1 }, title); // V8 (U-B, 6.2/7): pele de vidro, ACM, letreiro 3D, domo e telões
  const plan = { W, D, floors, entrance: { x: W / 2, width: 2.4, name: 'Entrada do shopping' }, title, signColor: '#ff006e', window: { spacing: 5 }, facade: 'mall', rooftop: false, decorate: (B, c) => { decorate(B, c); decorUB(B, c); } };
  const res = assemble({ ...o, style: 'modern' }, R, plan, { title });
  // V8 W2 D7: os telhados do shopping marcam lodOcclude; com a câmera acima do telhado o interior (coberto por ele) sai
  // do desenho (mods/cityLod.js). Só o shopping: outros prédios não mudam.
  for (const e of res.entities || []) if (e.roof && e.groupId) e.lodOcclude = true;
  return res;
}

/**
 * V8 W2 D5: almofadas de chão (decorativas, sem colisor e sem id de assento: o NPC senta pela posição) de um ambiente
 * viram UM conjunto fundido (pack:dining-set). Fora da fusão: comida pegável (food-*), cadeiras (furniture.id), mesas
 * e tudo que tem grupo, escala, inclinação ou colisor. Desligável por globalThis.__dsNoMerge (teste A/B).
 */
// só decoração pura: sem luz, emissor ou interação própria (as luzes são entidades 'light' do gerador).
// ceiling-panel saiu da lista: é POWERED (liga ao circuito do cômodo) e o conjunto fundido perderia o circuito.
const DECOR_FUSE = new Set(['pack:floor-cushion', 'pack:paper-lantern', 'pack:bonsai']);
export function fuseDecorSets(ents) {
  if (globalThis.__dsNoMerge || !Array.isArray(ents)) return ents;
  // um conjunto por construção e andar (groupId e level iguais): o conjunto herda os dois, então a construção continua
  // inteira para mover e apagar
  const byKey = new Map(), out = [];
  for (const e of ents) {
    // nunca funde peça com circuito (extra.circuit / powered) nem interação: o conjunto perderia o circuito
    // (interact vem com type 'none' em toda entidade: só conta interação de verdade)
    const act = x => !!x && x.type !== undefined && x.type !== 'none';
    const powered = !!(e.circuit || e.powered || e.extra?.circuit || e.extra?.powered) || act(e.interact) || act(e.extra?.interact);
    const ok = e.kind === 'prop' && DECOR_FUSE.has(e.primitive) && Array.isArray(e.position) && !powered
      && (e.scale ? e.scale.every(v => v === 1) : true) && !(e.rotation?.[0]) && !(e.rotation?.[2]) && (e.collider || 'none') === 'none';
    if (!ok) { out.push(e); continue; }
    const k = `${e.groupId || ''}|${e.level || 0}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(e);
  }
  const sets = [];
  for (const [k, items] of byKey) {
    if (items.length < 2) { out.push(...items); continue; }
    let cx = 0, cz = 0;
    for (const e of items) { cx += e.position[0]; cz += e.position[2]; }
    cx /= items.length; cz /= items.length;
    const list = items.map(e => [e.primitive.replace(/^pack:/, ''), r3(e.position[0] - cx), r3(e.position[1]), r3(e.position[2] - cz), r3(e.rotation?.[1] || 0), e.params || {}]);
    const first = items[0];
    const set = createEntity('prop', { name: 'Almofadas', primitive: 'pack:dining-set', params: { items: list }, position: [r3(cx), 0, r3(cz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true });
    if (first.groupId) set.groupId = first.groupId;
    if (first.level !== undefined) set.level = first.level;
    sets.push(set);
  }
  return sets.length ? [...out, ...sets] : ents;
}

function genRestaurant(o, R) {
  const res = genRestaurantRaw(o, R);
  res.entities = fuseDecorSets(res.entities);
  return res;
}
function genRestaurantRaw(o, R) {
  const cul = o.culture || R.pick(['italian', 'japanese', 'chinese', 'mexican', 'brazilian', 'arab']);
  const medieval = cul === 'medieval' || o.style === 'medieval';
  const W = SZ(o, [12, 13.5, 16.5]), D = SZ(o, [10.5, 12, 13.5]);
  const rooms = frontBack(W, D, 4, ['pro-kitchen', 'stockroom', 'restroom'], 'dining', R);
  const names = { italian: ['Trattoria Bella Napoli', 'Cantina Toscana'], japanese: ['Sushi Sakura', 'Restaurante Hanami'], chinese: ['Dragão Dourado', 'Palácio de Jade'], mexican: ['Cantina El Sombrero', 'Taquería La Catrina'], brazilian: ['Churrascaria Gaúcha', 'Sabor da Bahia'], arab: ['Restaurante Sahara', 'Casa Árabe Aladim'], modern: ['Bistrô Central', 'Grill & Co.'], medieval: ['Taverna do Javali', 'Estalagem do Dragão Bêbado'] };
  const c = medieval ? 'medieval' : cul;
  const title = R.pick(names[c] || names.modern);
  for (const r of rooms) if (r.type === 'dining') r.floor = DECOR[c].floor;
  return assemble({ ...o, style: medieval ? 'medieval' : 'modern' }, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.4 }, title, culture: c, facade: medieval ? null : 'restaurant', ...(medieval ? {} : { decorate: decorRestaurant(), window: { width: 1.8, height: 2.3, sill: 0.3, spacing: 3.4 } }), signColor: { italian: '#3ad15a', japanese: '#ff4d6d', chinese: '#ffcc33', mexican: '#ff2fb0', brazilian: '#33dd66', arab: '#ffb347' }[c] || '#ffd166' }, { title, night: R.chance(0.5) });
}
// V9 (F5-P7): [frente, título medieval, título moderno, cor do letreiro, fachada moderna]. Os 4 tipos novos só vêm por o.shopKind
// (o sorteio de quem não escolhe continua com os 5 antigos: mesmas sementes, mesmas lojas).
const SHOP_PLAN = {
  clothes: ['store-clothes', 'Alfaiataria Fio de Ouro', 'Boutique Estilo', '#ff006e', 'clothes'],
  weapons: ['store-weapons', 'Ferraria do Anão', 'Armas & Munições Falcão', '#e63946', 'weapons'],
  accessories: ['store-accessories', 'Ourivesaria Real', 'Joalheria Brilhante', '#c9a227', 'accessories'],
  barber: ['store-barber', 'Barbeiro do Burgo', 'Barbearia Navalha', '#3a86ff', 'barber'],
  general: ['store-general', 'Armazém do Viajante', 'Armazém Tudo Tem', '#90be6d', 'general'],
  armor: ['store-weapons', 'Armadureiro do Escudo de Ferro', 'Proteção Tática', '#8d99ae', 'weapons'],
  potions: ['store-general', 'Boticário da Lua Verde', 'Ervas & Elixires', '#7bd88f', 'general'],
  traps: ['store-general', 'Armadilhas do Velho Caçador', 'Caça & Trilha', '#b08968', 'general'],
  fishing: ['store-general', 'O Anzol de Prata', 'Casa do Pescador', '#4ea8de', 'general'],
};
function genShop(o, R) {
  const kind = o.shopKind || R.pick(['clothes', 'weapons', 'accessories', 'barber', 'general']);
  const W = SZ(o, [9, 10.5, 12]), D = SZ(o, [9, 10.5, 12]);
  const [front, medieval, modern, signColor, facade] = SHOP_PLAN[kind] || SHOP_PLAN.general;
  const rooms = frontBack(W, D, 3.75, ['stockroom', 'restroom'], front, R);
  const title = STYLE(o) === 'medieval' ? medieval : modern;
  return assemble(o, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.4 }, title, signColor, shopKind: kind, facade: STYLE(o) === 'modern' ? 'shop-' + facade : null }, { title }); // V8 (W2 D6): fachada fundida por tipo de loja
}

const MOD_MED = [['modern', 'Moderno'], ['medieval', 'Medieval']];
// V7 (W1): ocupação dos objetos novos (largura, profundidade, altura, rótulo, bloqueio)
registerFootprints({
  'meat-cuts': [1.92, 0.92, 0, 'Balcão de cortes'], 'deli-case': [1.9, 0.9, 0, 'Balcão de frios'], 'carcass-rail': [1.8, 0.3, 1, 'Varal de carcaças', 'none'],
  'butcher-grinder': [0.62, 0.52, 0, 'Moedor de carne'], 'butcher-scale': [0.4, 0.34, 0, 'Balança de balcão'], 'produce-crate': [0.74, 0.54, 0, 'Caixote de hortifruti'],
  'gelato-freezer': [1.6, 0.8, 0, 'Freezer de sorvetes'],
  // V7 (W2a): shopping (cinema, academia, cardápio)
  'cinema-rows': [3.5, 2.8, 0.9, 'Poltronas de cinema'], 'cinema-screen': [6.4, 0.3, 4.6, 'Tela de cinema', 'none'],
  'gym-cluster': [2.4, 4.2, 1.5, 'Aparelhos de academia'], 'menu-board': [1.8, 0.1, 1.3, 'Cardápio', 'none'],
});
const EST = [
  { id: 'hospital', label: 'Hospital', icon: '🏥', desc: 'Recepção com bancos e TV, pronto-socorro, UTI, enfermarias, centro cirúrgico, raio-X, necrotério, elevador e heliponto', fn: genHospital },
  { id: 'school', label: 'Escola', icon: '🏫', desc: 'Salas de aula com lousa e carteiras, sala dos professores, armários', fn: genSchool },
  { id: 'library', label: 'Biblioteca', icon: '📚', desc: 'Estantes em fileiras, mesas de leitura com abajur, arquivo', fn: genLibrary },
  { id: 'butcher', label: 'Açougue', icon: '🥩', desc: 'Balcão de carnes, câmara fria com ganchos, sala de preparo', fn: genButcher },
  { id: 'market-small', label: 'Mercadinho', icon: '🛒', desc: 'Gôndolas, geladeiras, caixa com atendente', fn: (o, R) => genMarket(o, R, false) },
  { id: 'market-big', label: 'Supermercado', icon: '🏬', desc: 'Muitos corredores, hortifrúti, caixas, estoque', fn: (o, R) => genMarket(o, R, true) },
  { id: 'mall', label: 'Shopping', icon: '🛍️', desc: 'Átrio com andares, lojas com vitrine, praça de alimentação, cinema, academia e estacionamento na cobertura. Layout "Mapa 90 × 70 m": shopping grande de mapa próprio', fn: genMall, modernOnly: true, layouts: [['padrao', 'Padrão (até 60 × 45 m)'], ['mapa90', 'Mapa próprio 90 × 70 m']] },
  { id: 'restaurant', label: 'Restaurante', icon: '🍽️', desc: 'Italiano, japonês, chinês, mexicano, brasileiro, árabe ou taverna', fn: genRestaurant, culture: true },
  { id: 'shop', label: 'Loja', icon: '🏪', desc: 'Roupas, armas, joias, cabeleireiro ou armazém — com vendedor', fn: genShop, shop: true },
];
for (const d of EST) registerMapType({ id: d.id, label: d.label, icon: d.icon, desc: d.desc, cat: 'estab', styles: d.modernOnly ? null : MOD_MED, culture: !!d.culture, shop: !!d.shop, ...(d.layouts ? { layouts: d.layouts } : {}) }, d.fn);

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
