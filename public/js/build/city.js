// V5 (pacote T1) — cidades e vilas inteiras (pedidos 57, 58 e 61). Dados puros (sem THREE/DOM), determinístico pela
// semente. Substitui os geradores 'city' e 'village' (registerMapType) e acrescenta 'horror-village' e 'horror-city'.
//   - formatos (o.layout): cidade quadriculada, praça central, avenida, cortada por rio, em cruz, irregular, em L;
//     vila em encruzilhada, ao longo da estrada, em volta da praça, à beira do rio, espalhada, murada
//   - construções pedidas em toda cidade (hospital, escola, biblioteca, açougue, mercado, shopping, supermercado,
//     restaurante) + lojas menores, cafeteria, sorveteria, boate, farmácia, igreja, casas pequenas/grandes, mansões,
//     prédios e praças (área verde, árvores, lago com ponte, bancos, chafariz) — tamanhos adaptados ao do mapa
//   - o.counts = { hospital: 2, 'house-small': 20, … } escolhe quantas de cada (o diálogo deixa "automático")
//   - NPCs: vendedores (dos estabelecimentos), clientes comprando no balcão (conversa com o vendedor), gente olhando
//     as prateleiras, famílias nas casas (sentadas no sofá, conversando), crianças, gente nas praças e calçadas —
//     conversas do pacote K (`social.talk`) já gravadas no token; necessidades (N) ficam desligadas (padrão)
//   - terror (61): vila/cidade assombrada com cemitério, igreja abandonada, catacumbas (masmorra), lugares macabros
//     (círculo ritual, árvore dos enforcados, vala comum, poço de ossos) e as casas decoradas por build/horrorDecor.js
// Desempenho: construções são as mesmas dos estabelecimentos/casas (geradas já no lugar, sem cópia); NPCs ganham a
// roupa no diálogo (npc/cityFolk.js, poucas receitas compartilhadas). Em jogo, mods/cityLod.js esconde os interiores
// distantes.
import {
  registerMapType, makeRng, r3, clamp, snapTo, Builder, terrainEntity, generateHouse, EXTRA_BUILDINGS, pickCar, circlePts,
  PACK_FOOTPRINTS as PACK, FLOOR_H, overlap, itemBox, generateMap, distToPoly, vehicleEntity,
} from '../engine/generators.js';
import { makeRelief, reliefTiles, RELIEF_AMP } from './relief.js';
import { generateEstablishment, assemble } from './establishments.js';
import { decorate, applyDecor, findRooms } from './horrorDecor.js';
// V7 (pacote T, 3/20/21/22): cidade fantasma estilo Silent Hill, gente perturbada, cenas em loop, monstros e corpos
import { installHorrorCity, horrorCityHooks, horrorAfter, silentScene } from './horrorCity.js';
import { hangedToken, corpseToken } from '../horror/acts.js';
import './church.js';
import '../places/gen.js';
import './store24.js'; // V8 (U-A/U-C): registra EXTRA_BUILDINGS.store24 (Loja 24h na cidade moderna)
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { statueParams } from '../engine/assetStatues.js'; // V7 (W2c, 24): tipo e material sorteados por estátua
import { stallParamsAt } from '../places/stallGoods.js'; // V7 (W2c, 16): tipo de feirinha pela mercadoria/posição
import './castleAssets.js'; // V7 W3 (16): tenda de feira (market-tent) e pegada dela no city.js, sem depender do mod medieval
import { streetNames, urbanize, tilesAround } from './streetFurniture.js'; // V8 (U-A): nomes de rua, faixas, semáforos, placas, mobiliário e pátios
import { LIB_PODIUM, LIB_CITY_EXTW, SUPER_CITY_EXTW, libFront } from './ubDecor.js'; // V8 (6.2, P6/P8): pódio da biblioteca e faixas laterais dos lotes (fonte, doca)
import { applyTransit } from './cityTransit.js'; // V9 (3.2): trânsito e metrô depois de o mapa pronto

// ------------------------------------------------------------------ nomes
const M_NAMES = ['Carlos', 'João', 'Pedro', 'Lucas', 'Rafael', 'Bruno', 'Marcos', 'Thiago', 'André', 'Felipe', 'Gustavo', 'Diego', 'Rodrigo', 'Paulo', 'Sérgio', 'Fábio', 'Henrique', 'Otávio', 'Caio', 'Renato'];
const F_NAMES = ['Ana', 'Maria', 'Juliana', 'Fernanda', 'Camila', 'Patrícia', 'Beatriz', 'Larissa', 'Aline', 'Mariana', 'Letícia', 'Vanessa', 'Carla', 'Débora', 'Sônia', 'Helena', 'Lúcia', 'Tatiane', 'Raquel', 'Bianca'];
const KIDS = ['Joãozinho', 'Pedrinho', 'Aninha', 'Lulu', 'Miguel', 'Alice', 'Davi', 'Sofia', 'Theo', 'Laura', 'Bento', 'Cecília'];
const SURNAMES = ['Silva', 'Souza', 'Oliveira', 'Santos', 'Pereira', 'Costa', 'Rodrigues', 'Almeida', 'Lima', 'Carvalho', 'Ribeiro', 'Gomes', 'Martins', 'Rocha', 'Barbosa', 'Moreira'];
const MED_M = ['Aldo', 'Bertoldo', 'Godofredo', 'Hugo', 'Leonel', 'Osvaldo', 'Rolando', 'Ulrico', 'Tancredo', 'Vasco', 'Duarte', 'Fernão'];
const MED_F = ['Brunilda', 'Constança', 'Elvira', 'Guiomar', 'Inês', 'Leonor', 'Matilde', 'Urraca', 'Beatriz', 'Isolda', 'Brites', 'Mécia'];
const MED_SUR = ['do Moinho', 'da Ponte', 'Ferreiro', 'Pastor', 'do Vale', 'Carvoeiro', 'da Fonte', 'Tecelão', 'do Monte', 'Lenhador'];

// ------------------------------------------------------------------ catálogo de construções da cidade/vila
/**
 * Tipos (contadores do diálogo). est = estabelecimento (build/establishments.js), extra = EXTRA_BUILDINGS, house = casa.
 * big = precisa de quadra quase inteira; zone = centro (comércio) ou bairro.
 */
export const CITY_KINDS = {
  hospital: { label: 'Hospital', icon: '🏥', est: 'hospital', zone: 'center', big: true },
  school: { label: 'Escola', icon: '🏫', est: 'school', zone: 'center', big: true },
  library: { label: 'Biblioteca', icon: '📚', est: 'library', zone: 'center' },
  butcher: { label: 'Açougue', icon: '🥩', est: 'butcher', zone: 'center' },
  market: { label: 'Mercado', icon: '🛒', est: 'market-small', zone: 'center' },
  supermarket: { label: 'Supermercado', icon: '🏬', est: 'market-big', zone: 'center', big: true },
  mall: { label: 'Shopping', icon: '🛍️', est: 'mall', zone: 'center', big: true, modern: true },
  restaurant: { label: 'Restaurante', icon: '🍽️', est: 'restaurant', zone: 'center' },
  shop: { label: 'Lojas menores', icon: '🏪', est: 'shop', zone: 'center' },
  pharmacy: { label: 'Farmácia', icon: '💊', custom: 'pharmacy', zone: 'center' },
  // V8 (w2E2): oficina tradicional na cidade moderna (build/garage.js registra EXTRA_BUILDINGS.garage)
  garage: { label: 'Oficina mecânica', icon: '🔧', extra: 'garage', dims: [[14, 14], [17, 17], [20, 20]], zone: 'center', modern: true },
  cafe: { label: 'Cafeteria', icon: '☕', extra: 'cafe', zone: 'center', modern: true },
  icecream: { label: 'Sorveteria', icon: '🍦', extra: 'icecream', zone: 'center', modern: true },
  // V7 (W1d): padaria, pizzaria e lanchonete (places/foodTypes.js)
  bakery: { label: 'Padaria', icon: '🥖', extra: 'bakery', zone: 'center', modern: true },
  pizzeria: { label: 'Pizzaria', icon: '🍕', extra: 'pizzeria', zone: 'center', modern: true },
  fastfood: { label: 'Lanchonete', icon: '🍔', extra: 'fastfood', zone: 'center', modern: true },
  // V8 (U-A): Loja 24h (o gerador EXTRA_BUILDINGS.store24 vem de build/store24.js; sem ele a cidade simplesmente não a cria)
  store24: { label: 'Loja 24h', icon: '🕐', extra: 'store24', zone: 'center', modern: true },
  nightclub: { label: 'Boate', icon: '🪩', extra: 'nightclub', zone: 'center', modern: true },
  church: { label: 'Igreja', icon: '⛪', extra: 'church', zone: 'any' },
  'house-small': { label: 'Casas pequenas', icon: '🏠', house: 'small', zone: 'out' },
  'house-large': { label: 'Casas grandes', icon: '🏡', house: 'large', zone: 'out' },
  mansion: { label: 'Mansões', icon: '🏰', house: 'mansion', zone: 'out', big: true },
  apartment: { label: 'Prédios', icon: '🏢', house: 'apartment', zone: 'mid', modern: true },
  park: { label: 'Praças', icon: '🌳', park: true },
};
/** Quantidades automáticas por tamanho [pequena, média, grande]. */
const AUTO_CITY = {
  hospital: [1, 1, 1], school: [1, 1, 1], library: [1, 1, 1], butcher: [1, 1, 1], market: [1, 1, 2], supermarket: [1, 1, 1], mall: [1, 1, 1],
  restaurant: [1, 2, 3], shop: [2, 3, 5], pharmacy: [0, 1, 1], cafe: [0, 1, 1], icecream: [0, 0, 1], nightclub: [0, 1, 1], church: [0, 1, 1], garage: [0, 1, 1], store24: [0, 1, 1],
  'house-small': [4, 7, 10], 'house-large': [2, 3, 6], mansion: [0, 1, 2], apartment: [1, 3, 4], park: [1, 2, 4], // V8 (U-A): mais prédios, de 2 a 12 andares (antes [0,1,1] e sempre 6)
};
const AUTO_VILLAGE = {
  hospital: [0, 1, 1], school: [0, 1, 1], library: [0, 0, 1], butcher: [1, 1, 1], market: [1, 1, 1], supermarket: [0, 0, 1],
  restaurant: [1, 1, 2], shop: [1, 2, 3], church: [0, 1, 1], 'house-small': [5, 8, 11], 'house-large': [1, 2, 4], mansion: [0, 0, 1], park: [1, 1, 1],
};
const VILLAGE_KEYS = Object.keys(AUTO_VILLAGE);
/** [id, rótulo, ícone] para o diálogo (contadores). */
export const CITY_COUNTS = Object.entries(CITY_KINDS).map(([id, k]) => [id, k.label, k.icon]);
export const VILLAGE_COUNTS = VILLAGE_KEYS.map(id => [id, id === 'restaurant' ? 'Tavernas' : id === 'hospital' ? 'Casa de cura' : id === 'school' ? 'Escola' : id === 'supermarket' ? 'Mercado coberto' : id === 'mansion' ? 'Casarão' : CITY_KINDS[id].label, id === 'restaurant' ? '🍺' : CITY_KINDS[id].icon]);
const SIZE_I = { small: 0, medium: 1, large: 2 };

/** Lista de construções pedidas (o.counts manda; o resto é automático pelo tamanho). */
export function planCounts(o, auto) {
  const si = SIZE_I[o.size] ?? 1;
  const out = {};
  for (const [id, arr] of Object.entries(auto)) {
    const v = o.counts?.[id];
    out[id] = Number.isFinite(+v) && v !== '' && v !== null ? clamp(Math.round(+v), 0, id.startsWith('house') ? 80 : 30) : arr[si];
  }
  return out;
}

/** Quantidades automáticas de um tipo de mapa no tamanho (para o diálogo mostrar). */
export function autoCounts(type, size) { return planCounts({ size }, AUTO_TABLES[type] || (/city/.test(type) ? AUTO_CITY : AUTO_VILLAGE)); }
/** V6 (25): tabelas automáticas de outros tipos de mapa feitos com a cidade (Tóquio, cyberpunk — build/themeCity.js). */
export const AUTO_TABLES = {};
installHorrorCity({ CITY_KINDS, AUTO_TABLES }); // V7 (T, 21): delegacia, motel, lanchonete, funerária, sanatório na cidade fantasma

// ------------------------------------------------------------------ tamanhos (planta) — sem gerar
const EST_DIMS = {
  hospital: [[30, 24], [45, 32], [60, 40]], school: [[21, 16.5], [24, 19.5], [30, 22.5]], library: [[15, 13.5], [19.5, 16.5], [24, 19.5]],
  butcher: [[9, 9], [10.5, 10.5], [13.5, 12]], 'market-small': [[12, 10.5], [13.5, 12], [15, 13.5]], 'market-big': [[24, 19.5], [27, 22.5], [33, 25.5]],
  mall: [[27, 22.5], [30, 27], [33, 30]], restaurant: [[12, 10.5], [13.5, 12], [16.5, 13.5]], shop: [[9, 9], [10.5, 10.5], [12, 12]],
};
const HOSP_MODERN_DIMS = [[30, 29.5], [45, 38], [60, 48]]; // V8 (P17): pegada (caixa) do hospital moderno em L/H
const EXTRA_DIMS = { church: [[12, 18], [13.5, 21], [16.5, 25.5]], nightclub: [[13.5, 15], [16.5, 18], [19.5, 21]], cafe: [[10.5, 9]], icecream: [[10.5, 9]], store24: [[10.5, 9]] }; // V8 (U-A): a Loja 24h (build/store24.js) mede 10,5 × 9 m
const houseDims = (w, d, floors) => { let W = Math.max(4.5, snapTo(w)), D = Math.max(4.5, snapTo(d)); if (floors > 1) { W = Math.max(W, floors >= 3 ? 10.5 : 9); D = Math.max(D, 7.5); } return [W, D]; };

/** V8 (U-A): andares do prédio (2–12; generateHouse limita a 12), mais baixos que altos, determinístico pela semente do prédio. */
const FLOOR_BAG = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const apartmentFloors = (seed, bag = FLOOR_BAG) => makeRng(`${seed}-andares`).pick(bag); // V8 (H2): o.floorBag restringe os andares (cidade fantasma: blocos de 4 a 8)

/** Sorteia os detalhes de uma construção (tamanho, estilo, casa) → item { kind, W, D, extW, … }. */
function makeItem(kind, o, R, k) {
  const K = CITY_KINDS[kind];
  const medieval = o.style === 'medieval';
  const sz = o.bsize || 'medium';
  const it = { kind, k, seed: `${o.seed}-${kind}-${k}` };
  if (K.est) {
    it.size = kind === 'hospital' ? 'small' : K.big && sz === 'small' ? 'small' : (kind === 'shop' || kind === 'butcher') && R.chance(0.5) ? 'small' : sz; // V7 (W2j): hospital de cidade sempre 30×24 — a quadra interna tem até ~39 m e o de 45 m não cabia (sumia da cidade média e grande)
    [it.W, it.D] = kind === 'hospital' && !medieval ? HOSP_MODERN_DIMS[SIZE_I[it.size]] : EST_DIMS[K.est][SIZE_I[it.size]]; // V8 (P17): hospital moderno em L/H (build/hospital.js): 30 × 29,5 (4 andares), 45 × 38, 60 × 48; o medieval segue retangular
    if (kind === 'shop') it.shopKind = R.pick(medieval ? ['clothes', 'weapons', 'accessories', 'barber', 'general', 'weapons', 'general'] : ['clothes', 'weapons', 'accessories', 'barber', 'general', 'clothes']);
    if (kind === 'restaurant') it.culture = medieval ? 'medieval' : R.pick(['italian', 'japanese', 'chinese', 'mexican', 'brazilian', 'arab', 'modern']);
  } else if (K.extra) {
    it.size = kind === 'church' ? (sz === 'large' ? 'medium' : 'small') : kind === 'nightclub' ? 'small' : 'medium';
    const d = EXTRA_DIMS[K.extra] || K.dims || [[10.5, 10.5]]; // V6 (25): tipos extras dos mapas temáticos trazem K.dims
    [it.W, it.D] = d[Math.min(d.length - 1, SIZE_I[it.size])];
    if (kind === 'church') it.extW = 7; // torre do sino de um dos lados
  } else if (K.custom === 'pharmacy') {
    it.size = 'small'; it.W = 10.5; it.D = 10.5;
  } else if (K.house) {
    const h = K.house;
    if (h === 'small') { it.floors = 1; it.w = R.pick([7.5, 7.5, 9, 9]); it.d = R.pick([6, 7.5, 7.5]); }
    else if (h === 'large') { it.floors = medieval ? R.int(1, 2) : 2; it.w = R.pick([10.5, 12]); it.d = R.pick([9, 10.5]); }
    else if (h === 'mansion') { it.floors = medieval ? 2 : R.int(2, 3); it.w = R.pick([15, 16.5, 18]); it.d = R.pick([12, 13.5]); }
    else { it.floors = o.floorBag ? apartmentFloors(it.seed, o.floorBag) : o.theme || o.horror ? 6 : apartmentFloors(it.seed); it.w = 12; it.d = 10.5; } // V8 (U-A): 2–12 andares na cidade moderna (RNG próprio: não mexe no sorteio da cidade)
    [it.W, it.D] = houseDims(it.w, it.d, it.floors);
    it.yard = h === 'apartment' ? 2 : h === 'mansion' ? 6 : 3;
  }
  return it;
}

// ------------------------------------------------------------------ construir (já no lugar)
/** Gera a construção do item com origem/rotação → { entities, size, groupId, front, title, building }. */
/** V8 (6.2, P6/P8): biblioteca da cidade moderna "limpa" (o.cityExtras) sobe num pódio de granito (baseY += h; fachada → rua tem ~3,4 m). */
const podiumOf = (it, o) => (o.cityExtras && it.kind === 'library' ? LIB_PODIUM.city : null);
function buildItem(it, o, origin, rot, baseY) {
  const K = CITY_KINDS[it.kind];
  const style = o.style === 'medieval' ? 'medieval' : 'modern';
  const pod = podiumOf(it, o);
  const common = { seed: it.seed, furnish: o.furnish !== false, lights: o.lights !== false, place: { origin, rotation: rot, baseY, theme: o.theme || null, torches: !o.horror, ...(pod ? { podium: pod.h } : {}), ...(o.cityExtras && it.extW ? { extW: it.extW } : {}) } };
  if (o.powerOff) common.powerOff = true;
  if (K.est) return generateEstablishment(K.est, { ...common, style: K.modern ? 'modern' : style, size: it.size, culture: it.culture, shopKind: it.shopKind });
  if (K.custom === 'pharmacy') return buildPharmacy({ ...common, style }, makeRng(`farmacia-${it.seed}`));
  if (K.extra) {
    const fn = EXTRA_BUILDINGS[K.extra];
    if (!fn) return null;
    return fn({ style, seed: it.seed, size: it.size, origin, rotation: rot, baseY, furnish: o.furnish !== false, lights: o.lights !== false, night: o.night, theme: o.theme, ...(o.cityExtras ? { garden: true } : {}) }); // garden (P8): jardim lateral da igreja na faixa do lote
  }
  if (K.house) {
    const R = makeRng(`casa-${it.seed}`);
    const modern = style === 'modern';
    const h = K.house;
    const mats = modern ? (h === 'mansion' ? ['plaster', 'plaster', 'concrete', 'brick'] : h === 'apartment' ? ['concrete', 'brick', 'plaster'] : ['plaster', 'brick', 'plaster', 'concrete', 'wood']) : ['wood', 'stone', 'brick', 'plaster', 'wood'];
    const roof = modern ? (h === 'apartment' ? 'flat' : h === 'mansion' ? R.pick(['hip', 'flat', 'hip']) : R.pick(['gable', 'hip', 'gable', 'flat'])) : R.pick(['gable', 'gable', 'hip']);
    const res = generateHouse({
      style, material: R.pick(mats), width: it.w, depth: it.d, floors: it.floors, roof, origin, rotation: rot, baseY, seed: it.seed,
      furnish: o.furnish !== false, interiorWalls: true, power: modern, powerOff: !!o.powerOff, detail: h === 'apartment' ? null : (o.furnish === false ? 'none' : 'full'), theme: o.theme || undefined,
    });
    return { entities: res.entities, size: res.size, groupId: res.groupId, front: null, title: null, building: res };
  }
  return null;
}

/** Farmácia de rua (balcão do farmacêutico, armários de remédio, prateleiras de produtos). */
function buildPharmacy(o, R) {
  const W = 10.5, D = 10.5, x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, zb = z0 + 3.75;
  const rooms = [{ x0, x1, z0: zb, z1, type: 'pharmacy', storefront: true }, { x0, x1: 0, z0, z1: zb, type: 'stockroom' }, { x0: 0, x1, z0, z1: zb, type: 'restroom' }];
  const title = o.style === 'medieval' ? R.pick(['Botica do Alquimista', 'Ervanário da Vila']) : R.pick(['Drogaria Saúde', 'Farmácia Popular', 'Drogaria São Paulo Novo', 'Farmácia do Povo']);
  return assemble(o, R, { W, D, floors: [{ rooms }], entrance: { x: W / 2, width: 1.4 }, title, signColor: '#2ec4b6' }, { title });
}

// ------------------------------------------------------------------ NPCs
const SEATS = {
  'pack:sofa': { seats: [[-0.5, 0.14], [0.5, 0.14]], h: 0.57, recline: 0.1 }, 'pack:armchair': { seats: [[0, 0.14]], h: 0.57, recline: 0.1 },
  'pack:bench-park': { seats: [[-0.55, 0.02], [0, 0.02], [0.55, 0.02]], h: 0.48, recline: 0.05 }, 'pack:bench-wood': { seats: [[-0.6, 0], [0, 0], [0.6, 0]], h: 0.5 },
  'pack:chair-modern': { seats: [[0, 0.04]], h: 0.48 }, 'pack:chair-wood': { seats: [[0, 0.04]], h: 0.5 }, 'pack:stool': { seats: [[0, 0]], h: 0.5 },
  'pack:bistro-chair': { seats: [[0, 0.02]], h: 0.47 }, 'pack:office-chair': { seats: [[0, 0.03]], h: 0.51 },
};
/** Fábrica de NPCs de um mapa: nomes, papéis, conversas e assentos. */
class Folk {
  constructor(o, R, ents) {
    this.o = o; this.R = R; this.ents = ents;
    this.medieval = o.style === 'medieval';
    this.era = o.theme === 'feudal' ? 'feudal' : this.medieval ? 'medieval' : o.theme === 'cyber' ? 'cyberpunk' : null; // V6 (25): feudal
    this.n = 0;
    this.max = o.npcs === false ? 0 : (o.maxNpcs ?? [40, 90, 160][SIZE_I[o.size] ?? 1]);
    this.phaseMax = null; // teto parcial (praças/calçadas não comem a vaga dos moradores)
    this.busy = new Set(); // V9 (3.1): lugares já ocupados por quem o prédio sentou (id|lugar)
    this.taken = new Map(); // assento ocupado: propId → Set(slot)
  }
  get full() { return this.n >= this.max || (this.phaseMax != null && this.n >= this.phaseMax); }
  // V6 (25): o.names = { m, f, sur, kids } troca os nomes (Tóquio/cyberpunk/Japão feudal)
  first(fem) { const N = this.o.names; if (N) return this.R.pick(fem ? N.f : N.m); return this.R.pick(this.medieval ? (fem ? MED_F : MED_M) : (fem ? F_NAMES : M_NAMES)); }
  surname() { const N = this.o.names; if (N?.sur) return this.R.pick(N.sur); return this.R.pick(this.medieval ? MED_SUR : SURNAMES); }
  kid() { return this.R.pick(this.o.names?.kids || KIDS); }
  /** Token de NPC (posição no mundo). o: { name, role, level, groupId, facing, age, base, show, extra } */
  add(x, y, z, o = {}) {
    if (this.full && !o.force) return null; // force: funcionário essencial (professor, bibliotecária, médico)
    this.n++;
    const npc = { role: o.role || 'citizen', seed: Math.floor(this.R.next() * 1e9), ...(this.era ? { era: this.era } : {}), ...(o.age ? { age: o.age } : {}), ...(o.base ? { base: o.base } : {}) };
    const e = createEntity('token', {
      name: o.name || this.first(this.R.chance(0.5)), position: [r3(x), r3(y + 0.02), r3(z)], facing: r3(o.facing ?? this.R.range(-Math.PI, Math.PI)),
      disposition: o.disposition || 'neutral', level: o.level ?? 0, ...(o.groupId ? { groupId: o.groupId } : {}), npc, showName: !!o.show,
      vision: { enabled: false, range: 10, mode: 'normal' }, ...(o.extra || {}),
    });
    this.ents.push(e);
    return e;
  }
  /** Conversa do pacote K já em andamento (todos se viram para o centro; sentados continuam sentados). */
  talk(list, mood = null) {
    list = list.filter(Boolean);
    if (list.length < 2) return;
    const g = 'cv' + uid('');
    const m = mood || this.R.pick(['pleasant', 'pleasant', 'pleasant', 'tense']);
    const cx = list.reduce((a, t) => a + t.position[0], 0) / list.length, cz = list.reduce((a, t) => a + t.position[2], 0) / list.length;
    list.forEach((t, n) => {
      t.social = { k: 'talk', g, m, n, N: list.length, t: 0, p: t.position.slice(), c: [r3(cx), r3(cz)] };
      if (!t.pose || t.pose === 'stand') { const dx = cx - t.position[0], dz = cz - t.position[2]; if (Math.hypot(dx, dz) > 0.05) t.facing = r3(Math.atan2(dz, dx)); }
    });
  }
  /** Senta um NPC num assento livre do móvel (entidade 'prop' com SEATS conhecido). */
  sit(prop, o = {}) {
    const S = SEATS[prop?.primitive];
    if (!S || this.full) return null;
    const used = this.taken.get(prop) || new Set();
    const slot = S.seats.findIndex((_, i) => !used.has(i) && !(prop.id && this.busy.has(prop.id + '|' + i)));
    if (slot < 0) return null;
    used.add(slot); this.taken.set(prop, used);
    prop.id ||= uid('e');
    const ry = prop.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
    const [sx, sz] = S.seats[slot];
    const X = prop.position[0] + sx * c + sz * s, Z = prop.position[2] - sx * s + sz * c, base = prop.position[1];
    const fx = s, fz = c; // frente do móvel (+Z local)
    const t = this.add(X, base - 0.02, Z, { ...o, facing: Math.atan2(fz, fx) });
    if (!t) return null;
    t.pose = 'sit';
    t.furniture = { id: prop.id, slot, mode: 'sit', h: S.h, recline: S.recline || 0, stand: [r3(X + fx * 0.75), r3(base), r3(Z + fz * 0.75)] };
    return t;
  }
}

/** Caixas (x/z) ocupadas por móveis/escadas de um andar dentro do retângulo, para achar chão livre. */
function obstacles(ents, rect, L) {
  const out = [];
  for (const e of ents) {
    if ((e.level ?? 0) !== L) continue;
    if (e.kind === 'door') { const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2; if (mx > rect.x0 - 1 && mx < rect.x1 + 1 && mz > rect.z0 - 1 && mz < rect.z1 + 1) out.push({ x0: mx - 0.9, x1: mx + 0.9, z0: mz - 0.9, z1: mz + 0.9 }); continue; }
    if (e.kind !== 'prop' && e.kind !== 'token') continue;
    const p = e.position;
    if (!p || p[0] < rect.x0 - 3 || p[0] > rect.x1 + 3 || p[2] < rect.z0 - 3 || p[2] > rect.z1 + 3) continue;
    if (e.kind === 'token') { out.push({ x0: p[0] - 0.45, x1: p[0] + 0.45, z0: p[2] - 0.45, z1: p[2] + 0.45 }); continue; }
    const id = String(e.primitive || '');
    if (id === 'floor' || id === 'roof') continue;
    if (id === 'stairs' && e.stairs) { const a = e.stairs.bottom, b = e.stairs.top; out.push({ x0: Math.min(a[0], b[0]) - 0.9, x1: Math.max(a[0], b[0]) + 0.9, z0: Math.min(a[2], b[2]) - 0.9, z1: Math.max(a[2], b[2]) + 0.9 }); continue; }
    const key = id.startsWith('pack:') ? id.slice(5) : id;
    if (PACK[key]?.[4] === 'none' && !/table|counter|bar|desk|stand|shelf/.test(key)) continue; // tapete, luminária… dá para pisar
    out.push(itemBox(key, p[0], p[2], e.rotation?.[1] || 0, 0.25));
  }
  return out;
}
/** Ponto livre no retângulo (margem das paredes), ou null. */
function freePoint(R, rect, boxes, margin = 0.6, rad = 0.35) {
  for (let k = 0; k < 30; k++) {
    const x = R.range(rect.x0 + margin, rect.x1 - margin), z = R.range(rect.z0 + margin, rect.z1 - margin);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const b = { x0: x - rad, x1: x + rad, z0: z - rad, z1: z + rad };
    if (boxes.some(q => overlap(b, q))) continue;
    boxes.push({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4 });
    return [x, z];
  }
  return null;
}
/** Cômodos da construção no mundo: { type, label, L, y, x0..z1 }. */
function roomsOf(res, baseY) {
  const b = res?.building;
  if (!b?.rooms || !b.builder) return [];
  return b.rooms.map(r => {
    const p = [b.builder.P(r.x0, r.z0), b.builder.P(r.x1, r.z1)];
    return { type: r.type, label: r.label, L: r.L, y: baseY + r.L * FLOOR_H + (r.L === 0 ? 0.02 : 0), x0: Math.min(p[0][0], p[1][0]), x1: Math.max(p[0][0], p[1][0]), z0: Math.min(p[0][1], p[1][1]), z1: Math.max(p[0][1], p[1][1]) };
  });
}
const inRect = (p, r, m = 0) => p[0] > r.x0 - m && p[0] < r.x1 + m && p[2] > r.z0 - m && p[2] < r.z1 + m;
const VENDOR_ROLES = /vendor|cashier|butcher|pharmacist|jeweler|gunsmith|barber|waiter|barista|icecream|bartender|librarian/;

/** Moradores, clientes e funcionários de uma construção pronta (no mundo). */
function populate(it, res, F, baseY) {
  if (!res) return;
  const R = F.R, ents = res.entities, gid = res.groupId;
  for (const t of ents) if (t.kind === 'token' && t.furniture?.id) F.busy.add(t.furniture.id + '|' + (t.furniture.slot ?? 0)); // V9 (3.1)
  const rooms = roomsOf(res, baseY);
  const K = CITY_KINDS[it.kind];
  const people = [];
  const spotIn = (room, margin = 0.6) => freePoint(R, room, obstacles(ents.concat(people), room, room.L), margin);
  const stand = (room, o = {}) => { const p = room && spotIn(room); if (!p) return null; const t = F.add(p[0], room.y, p[1], { level: room.L, groupId: gid, ...o }); if (t) people.push(t); return t; };
  const seatsIn = (room, re = /./) => ents.filter(e => e.kind === 'prop' && SEATS[e.primitive] && re.test(e.primitive) && (e.level ?? 0) === room.L && inRect(e.position, room, -0.1));
  // ---- casas: família (casal, filhos, avós) e às vezes amigos de visita
  if (K.house) {
    const surname = F.surname();
    const big = K.house === 'mansion' || K.house === 'apartment';
    const n = K.house === 'small' ? R.int(1, 3) : K.house === 'large' ? R.int(2, 4) : K.house === 'mansion' ? R.int(3, 5) : F.o.urban === false || F.o.theme || F.o.horror ? R.int(3, 6) : R.int(1, 3); // V8 (U-A): mais apartamentos na cidade moderna, cada um com menos moradores (a cota de NPCs é a mesma)
    const ground = rooms.filter(r => r.L === 0 && /living|kitchen|hall|lobby|apartment/.test(r.type));
    const upstairs = rooms.filter(r => r.L > 0 && /bedroom|apartment|living/.test(r.type));
    const liv = ground.find(r => r.type === 'living' || r.type === 'hall' || r.type === 'lobby') || ground[0] || rooms[0];
    const fam = [];
    for (let k = 0; k < n && !F.full; k++) {
      const kid = k >= 2 && R.chance(0.6), elder = !kid && k >= 2 && R.chance(0.4), fem = k === 1 ? R.chance(0.8) : R.chance(0.5);
      const name = kid ? `${F.kid()} ${surname}` : `${F.first(fem)} ${surname}`;
      const o = { name, role: kid ? 'child' : 'resident', age: kid ? 'child' : elder ? 'elder' : null, base: fem ? 'fem' : 'masc' };
      let t = null;
      const room = big && upstairs.length && R.chance(0.35) ? R.pick(upstairs) : (k < 3 ? liv : R.pick(ground.length ? ground : rooms));
      if (!room) break;
      // sofá/poltrona da sala ou cadeira da mesa da cozinha
      if (R.chance(kid ? 0.25 : 0.45)) { const s = R.pick(seatsIn(room)); if (s) t = F.sit(s, { ...o, level: room.L, groupId: gid }); }
      if (t) people.push(t); else t = stand(room, o);
      if (t) fam.push({ t, room });
    }
    // V8 (U-A): nenhuma casa fica sem morador por azar do sorteio de ponto livre (tenta os outros cômodos); só na cidade moderna
    if (!fam.length && !F.full && !F.o.horror && !F.o.theme && F.o.urban !== false) {
      const fem = R.chance(0.5);
      for (const room of ground.concat(rooms)) { const t = stand(room, { name: `${F.first(fem)} ${surname}`, role: 'resident', base: fem ? 'fem' : 'masc' }); if (t) { fam.push({ t, room }); break; } }
    }
    // conversa entre quem está no mesmo cômodo
    const byRoom = new Map();
    for (const f of fam) { const l = byRoom.get(f.room) || []; l.push(f.t); byRoom.set(f.room, l); }
    for (const l of byRoom.values()) if (l.length >= 2) F.talk(l.slice(0, 4), 'pleasant');
    if (K.house === 'mansion' && !F.full) { const r = rooms.find(x => x.type === 'kitchen') || liv; stand(r, { name: `${F.first(true)} (governanta)`, role: 'servant', base: 'fem' }); }
    return;
  }
  // ---- estabelecimentos: cliente no balcão conversando com o vendedor + gente olhando
  const vendors = ents.filter(e => e.kind === 'token' && e.npc && (e.shop || VENDOR_ROLES.test(e.npc.role || '')));
  const main = rooms.find(r => r.L === 0 && /dining|market-floor|store-|butcher-shop|pharmacy|mall-hall|cafe-floor|icecream-floor|bakery-floor|pizza-floor|fastfood-floor|library-hall|reception|nave|school-hall|food-court/.test(r.type)) || rooms.find(r => r.L === 0);
  for (const v of vendors.slice(0, 3)) {
    if (F.full) break;
    const counter = ents.filter(e => e.kind === 'prop' && e.interact?.type === 'shop' && Math.hypot(e.position[0] - v.position[0], e.position[2] - v.position[2]) < 2.2).sort((a, b) => Math.hypot(a.position[0] - v.position[0], a.position[2] - v.position[2]) - Math.hypot(b.position[0] - v.position[0], b.position[2] - v.position[2]))[0];
    if (!counter || R.chance(0.15)) continue;
    const dx = counter.position[0] - v.position[0], dz = counter.position[2] - v.position[2], l = Math.hypot(dx, dz) || 1;
    const x = counter.position[0] + dx / l * 0.95, z = counter.position[2] + dz / l * 0.95;
    const room = rooms.find(r => inRect([x, 0, z], r) && r.L === (v.level ?? 0));
    if (!room) continue;
    const boxes = obstacles(ents.concat(people), room, room.L).filter(b => !(b.x0 <= counter.position[0] && b.x1 >= counter.position[0] && b.z0 <= counter.position[2] && b.z1 >= counter.position[2]));
    if (boxes.some(q => overlap({ x0: x - 0.25, x1: x + 0.25, z0: z - 0.25, z1: z + 0.25 }, q))) continue;
    const c = F.add(x, room.y, z, { level: room.L, groupId: gid, role: 'customer', name: `${F.first(R.chance(0.5))} (cliente)` });
    if (!c) break;
    people.push(c);
    F.talk([v, c], 'pleasant');
  }
  // restaurante, praça de alimentação, cafeteria: clientes sentados à mesa conversando
  const dining = rooms.filter(r => /dining|food-court|cafe-floor|icecream-floor|bakery-floor|pizza-floor|fastfood-floor|tavern/.test(r.type));
  for (const room of dining) {
    const chairs = R.shuffle(seatsIn(room, /chair|bench|stool/));
    const tables = [];
    for (const ch of chairs) {
      if (F.full || tables.length >= 4) break;
      const near = tables.find(tb => Math.hypot(tb.x - ch.position[0], tb.z - ch.position[2]) < 1.6);
      if (near && near.list.length >= 3) continue;
      if (!near && R.chance(0.35)) continue;
      const t = F.sit(ch, { level: room.L, groupId: gid, role: 'diner', name: `${F.first(R.chance(0.5))} (cliente)` });
      if (!t) continue;
      people.push(t);
      if (near) near.list.push(t); else tables.push({ x: ch.position[0], z: ch.position[2], list: [t] });
    }
    for (const tb of tables) if (tb.list.length >= 2) F.talk(tb.list);
  }
  // gente olhando prateleiras / esperando / passeando no salão
  // V7 (W2j): hospital que já traz a gente do próprio interior (build/hospital.js grava `clinic` em cada NPC) não ganha
  // visitantes/enfermeiros nem médico extra aqui — antes a cidade duplicava gente no hospital.
  const clinicPeople = it.kind === 'hospital' && ents.some(e => e.clinic);
  const browse = clinicPeople ? 0 : ({ mall: 6, supermarket: 3, market: 2, hospital: 3, school: 5, library: 2, church: 3, shop: 1, pharmacy: 1, butcher: 1, nightclub: 0, cafe: 1, icecream: 1, restaurant: 0 }[it.kind] ?? 1);
  const hall = rooms.filter(r => r.L === 0 && /mall-hall|food-court|market-floor|reception|school-hall|library-hall|nave|store-|pharmacy|butcher-shop|ward|classroom/.test(r.type));
  const extra = [];
  for (let k = 0; k < browse && !F.full; k++) {
    const room = R.pick(hall.length ? hall : [main].filter(Boolean));
    if (!room) break;
    const role = it.kind === 'school' ? 'student' : it.kind === 'hospital' ? R.pick(['patient', 'visitor', 'nurse']) : it.kind === 'church' ? 'faithful' : 'customer';
    const label = { student: 'aluno(a)', patient: 'paciente', visitor: 'visitante', nurse: 'enfermeira(o)', faithful: 'fiel', customer: 'cliente' }[role];
    const t = stand(room, { role, name: `${F.first(R.chance(0.5))} (${label})`, age: role === 'student' && !F.medieval && it.kind === 'school' ? 'child' : null });
    if (t) extra.push(t);
  }
  // em grupinhos de 2–3 no mesmo cômodo (alunos no pátio, amigos no shopping)
  for (let k = 0; k + 1 < extra.length; k += R.int(2, 3)) {
    const a = extra[k], grp = extra.slice(k, k + 3).filter(t => Math.hypot(t.position[0] - a.position[0], t.position[2] - a.position[2]) < 6);
    if (grp.length < 2) continue;
    // chega perto do primeiro (se o lugar ao lado estiver livre); senão conversa de onde está (até 6 m)
    const cx = a.position[0], cz = a.position[2];
    const room = rooms.find(r => inRect(a.position, r) && r.L === (a.level ?? 0));
    const boxes = room ? obstacles(ents, room, room.L) : [];
    grp.slice(1).forEach((t, i) => {
      const ang = (i + 1) * 2.1 + R.range(-0.3, 0.3), x = cx + Math.cos(ang) * 0.95, z = cz + Math.sin(ang) * 0.95;
      const ok = room && x > room.x0 + 0.5 && x < room.x1 - 0.5 && z > room.z0 + 0.5 && z < room.z1 - 0.5 && !boxes.some(q => overlap({ x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 }, q));
      if (ok) t.position = [r3(x), t.position[1], r3(z)];
    });
    F.talk(grp);
  }
  // médico no consultório e professor na sala de aula
  if (it.kind === 'hospital' && !clinicPeople) { const r = rooms.find(x => x.type === 'doctor') || main; if (r) stand(r, { role: 'doctor', name: F.medieval ? `Curandeiro(a) ${F.first(R.chance(0.5))}` : `Dr(a). ${F.first(R.chance(0.5))}`, show: true, force: true }); }
  if (it.kind === 'school') for (const r of rooms.filter(x => x.type === 'classroom').slice(0, 2)) stand(r, { role: 'teacher', name: `Prof. ${F.first(R.chance(0.5))}`, show: true, force: true });
  if (it.kind === 'library') { const r = rooms.find(x => x.type === 'librarian') || main; if (r) stand(r, { role: 'librarian', name: `Bibliotecária ${F.first(true)}`, show: true, base: 'fem', force: true }); }
}

// ------------------------------------------------------------------ objetos e praças
/** Árvore (prop 'tree'), sem colisão de caixa (marcadores do tronco). */
function tree(ents, R, x, z, species, season = 'summer', o = {}) {
  ents.push(createEntity('prop', { name: 'Árvore', primitive: 'tree', params: { species, season, height: r3(o.h ?? R.range(species === 'pine' ? 7 : 5, species === 'pine' ? 11 : 8.5)), seed: R.int(1, 99999), wind: 0.6 }, position: [r3(x), 0, r3(z)], rotation: [0, r3(R.range(0, 6.28)), 0], collider: 'none', surface: 'grass', noCompanions: true, ...(o.groupId ? { groupId: o.groupId } : {}) }));
}
/** Objeto do pacote solto no mapa. */
// V7 W3 (16): mercadoria da feira da praça → tipo de mostruário da tenda (castleAssets.js, tentStock); cores de toldo
const TENT_GOODS = { 'Frutas e verduras': 'fruit', 'Pães e queijos': 'bread', 'Tecidos': 'cloth', 'Ferramentas': 'smith', 'Ervas e poções': 'apoth', 'Peixe fresco': 'fish' };
const TENT_COLORS = ['#b3201f', '#2a3f7a', '#1f6b3a'];
// W4 (estabelecimentos): mercadoria solta da feira da praça (pack:market-clutter, castleAssets.js) por tipo de barraca
const FAIR_CLUTTER = { 'Frutas e verduras': ['crates', 'baskets'], 'Pães e queijos': ['sacks', 'baskets'], 'Tecidos': ['cloth', 'crates'], 'Ferramentas': ['weapons', 'barrels'], 'Ervas e poções': ['baskets', 'barrels'], 'Peixe fresco': ['fish', 'barrels'] };
const FAIR_CLUTTER_NAME = { barrels: 'Barris', crates: 'Caixotes de mercadoria', sacks: 'Sacos de grãos', baskets: 'Cestos de mercadoria', weapons: 'Barril de armas e escudos', cloth: 'Varal de tecidos', fish: 'Tinas de peixe' };
function item(ents, id, x, y, z, rot = 0, o = {}) {
  const m = PACK[id] || [1, 1, 0, id];
  const e = createEntity('prop', { name: o.name || m[3], primitive: 'pack:' + id, params: o.params || {}, position: [r3(x), r3(y), r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1], collider: o.collider || m[4] || 'box', noCompanions: true, ...(o.extra || {}) });
  ents.push(e);
  return e;
}
function floor(ents, name, x, y, z, w, d, material, o = {}) {
  ents.push(createEntity('prop', { name, primitive: 'floor', params: { w: r3(w), d: r3(d), thickness: o.t ?? 0.06, material, ...(o.color ? { color: o.color } : {}) }, position: [r3(x), r3(y), r3(z)], rotation: [0, o.rot || 0, 0], collider: 'none', surface: o.surface || 'stone', noCompanions: true }));
}
function light(ents, x, y, z, o = {}) {
  ents.push(createEntity('light', { name: o.name || 'Poste', type: 'point', position: [r3(x), r3(y), r3(z)], useKelvin: !o.color, kelvin: o.kelvin ?? 3000, color: o.color || '#ffcc88', intensity: o.intensity ?? 6, distance: o.distance ?? 13, decay: 2, animation: o.animation || 'none', animSpeed: 1, animStrength: o.animStrength ?? 0.5, castShadow: !!o.castShadow, shadowRes: 512, level: 0 }));
}
function fenceLine(ents, ax, az, bx, bz, style, h = 1.1, skip = null) {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.round(len / 4));
  for (let k = 0; k < n; k++) {
    const t0 = k / n, t1 = (k + 1) / n;
    const x = ax + (bx - ax) * (t0 + t1) / 2, z = az + (bz - az) * (t0 + t1) / 2;
    if (skip && skip(x, z)) continue;
    ents.push(createEntity('prop', { name: style === 'stone' ? 'Muro' : style === 'iron' ? 'Grade' : 'Cerca', primitive: 'fence', params: { length: r3(len / n), height: h, style }, position: [r3(x), 0, r3(z)], rotation: [0, r3(Math.atan2(-(bz - az), bx - ax)), 0], collider: 'box', surface: style === 'iron' ? 'metal' : style === 'stone' ? 'stone' : 'wood', noCompanions: true }));
  }
}
/** Lago redondo com ponte de madeira (água do pacote D/S) e margem de areia; corta a grama embaixo. */
function lake(ents, ops, R, x, z, w, d, o = {}) {
  const ry = o.rot ?? (w >= d ? 0 : Math.PI / 2);
  ents.push(createEntity('water', { name: o.name || 'Lago', position: [r3(x), 0.15, r3(z)], rotation: [0, r3(ry), 0], size: [r3(w), r3(d)], round: true, coast: r3(0.3 + R.next() * 0.25), depth: r3(1.8 + R.next()), waterKind: o.kind || 'lake', shallowColor: o.horror ? '#3d4a2a' : '#3a9fa8', deepColor: o.horror ? '#0e140a' : '#06283a', floorColor: '#7d6f52', waveHeight: 0.04, waveSpeed: 0.6, foam: true, opacity: 0.9 }));
  const hw = Math.max(w, d) / 2, hd = Math.min(w, d) / 2;
  const ax = Math.cos(-ry), az = Math.sin(-ry); // eixo maior no mundo
  ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: Array.from({ length: 21 }, (_, k) => { const a = k / 20 * Math.PI * 2, u = Math.cos(a) * hw * 0.95, v = Math.sin(a) * hd * 0.95; return [r3(x + u * ax - v * az), r3(z + u * az + v * ax)]; }), radius: 1.5, strength: 1 });
  for (const [u, v] of [[0, 0], [hw * 0.5, 0], [-hw * 0.5, 0]]) ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: [[r3(x + u * ax - v * az), r3(z + u * az + v * ax)]], radius: r3(hd + 0.6), strength: 1 });
  if (o.bridge !== false) {
    // ponte atravessando no eixo menor (de margem a margem)
    const L = hd * 2 + 3.2;
    ents.push(createEntity('prop', { name: 'Ponte', primitive: 'water:bridge', position: [r3(x), 0, r3(z)], rotation: [0, r3(ry + Math.PI / 2), 0], params: { length: r3(L), width: 2.2, pier: false, rails: true }, collider: 'none', surface: 'wood', locked: true, noCompanions: true }));
    return { bridgeEnds: [[x - az * L / 2, z + ax * L / 2], [x + az * L / 2, z - ax * L / 2]], box: { x0: x - hw - 1, x1: x + hw + 1, z0: z - hw - 1, z1: z + hw + 1 } };
  }
  return { bridgeEnds: [], box: { x0: x - hw - 1, x1: x + hw + 1, z0: z - hw - 1, z1: z + hw + 1 } };
}

/**
 * Praça (área verde): caminhos, árvores, canteiros, bancos com gente, chafariz/estátua ou lago com ponte, postes.
 * rect = área livre (mundo). o: { night, medieval, horror, lights }
 */
function buildPark(rect, ents, ops, R, F, o = {}) {
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2, w = rect.x1 - rect.x0, d = rect.z1 - rect.z0;
  const busy = [];
  const take = b => { if (busy.some(q => overlap(b, q))) return false; busy.push(b); return true; };
  const paths = [];
  const pathLayer = o.medieval || o.horror ? 'dirt' : 'stone';
  // caminhos: cruz ou diagonais + anel
  const diag = R.chance(0.5);
  if (diag) { paths.push([[rect.x0 + 1, rect.z0 + 1], [rect.x1 - 1, rect.z1 - 1]], [[rect.x0 + 1, rect.z1 - 1], [rect.x1 - 1, rect.z0 + 1]]); }
  else { paths.push([[cx, rect.z0 + 0.5], [cx, rect.z1 - 0.5]], [[rect.x0 + 0.5, cz], [rect.x1 - 0.5, cz]]); }
  const ringR = Math.min(w, d) * 0.22;
  for (const p of paths) ops.push({ op: 'stroke', layer: pathLayer, mode: 'paint', points: p.map(q => q.map(r3)), radius: 1.1, strength: 1 });
  ops.push({ op: 'stroke', layer: pathLayer, mode: 'paint', points: circlePts(cx, cz, ringR, 18), radius: 1.0, strength: 1 });
  const nearPath = (x, z, m) => paths.some(p => distToPoly(x, z, p) < m) || Math.abs(Math.hypot(x - cx, z - cz) - ringR) < m;
  // centro: lago com ponte (praças grandes), chafariz ou estátua
  const big = Math.min(w, d) >= 26;
  let feature = 'none';
  if (o.horror) {
    feature = 'horror';
    const id = R.pick(['statue', 'well']);
    item(ents, id, cx, 0, cz, R.range(0, 6.28), { name: id === 'well' ? 'Poço velho' : 'Estátua rachada' });
    take({ x0: cx - 2.5, x1: cx + 2.5, z0: cz - 2.5, z1: cz + 2.5 });
  } else if (big && o.lake !== false && R.chance(0.65)) {
    feature = 'lake';
    const lw = clamp(w * 0.42, 9, 18), ld = clamp(d * 0.3, 6, 11);
    // lago num dos quadrantes (os caminhos chegam na ponte)
    const qx = cx + R.pick([-1, 1]) * w * 0.2, qz = cz + R.pick([-1, 1]) * d * 0.2;
    const L = lake(ents, ops, R, qx, qz, lw, ld, { rot: 0 });
    busy.push(L.box);
    for (const [ex, ez] of L.bridgeEnds) ops.push({ op: 'stroke', layer: pathLayer, mode: 'paint', points: [[r3(ex), r3(ez)], [r3(cx), r3(cz)]], radius: 0.9, strength: 1 });
    paths.push(...L.bridgeEnds.map(([ex, ez]) => [[ex, ez], [cx, cz]]));
    item(ents, 'statue', cx, 0, cz, R.range(0, 6.28), { name: 'Estátua', params: statueParams(cx, cz) });
    take({ x0: cx - 1.4, x1: cx + 1.4, z0: cz - 1.4, z1: cz + 1.4 });
  } else if (!o.medieval && R.chance(0.6)) {
    feature = 'fountain';
    item(ents, 'mall-fountain', cx, 0, cz, 0, { name: 'Chafariz' });
    take({ x0: cx - 2.4, x1: cx + 2.4, z0: cz - 2.4, z1: cz + 2.4 });
  } else {
    feature = o.medieval ? 'well' : 'statue';
    item(ents, o.medieval ? 'well' : 'statue', cx, 0, cz, R.range(0, 6.28), o.medieval ? {} : { params: statueParams(cx, cz) });
    take({ x0: cx - 2, x1: cx + 2, z0: cz - 2, z1: cz + 2 });
  }
  // bancos ao lado dos caminhos (virados para o caminho)
  const benches = [];
  const nb = clamp(Math.round((w + d) / 9), 3, 10);
  for (let k = 0, t = 0; k < nb && t < 200; t++) {
    const p = R.pick(paths);
    const u = R.range(0.15, 0.85);
    const ax = p[0][0] + (p[p.length - 1][0] - p[0][0]) * u, az = p[0][1] + (p[p.length - 1][1] - p[0][1]) * u;
    const dx = p[p.length - 1][0] - p[0][0], dz = p[p.length - 1][1] - p[0][1], l = Math.hypot(dx, dz) || 1;
    const side = R.chance(0.5) ? 1 : -1, nx = -dz / l * side, nz = dx / l * side;
    const x = ax + nx * 1.9, z = az + nz * 1.9;
    const rot = Math.atan2(-nx, -nz); // frente (+Z) virada para o caminho
    const id = o.medieval || o.horror ? 'bench-wood' : 'bench-park';
    if (x < rect.x0 + 1 || x > rect.x1 - 1 || z < rect.z0 + 1 || z > rect.z1 - 1) continue;
    if (!take(itemBox(id, x, z, rot, 0.6))) continue;
    benches.push(item(ents, id, x, 0, z, rot, {}));
    k++;
  }
  // postes de luz
  const lamps = clamp(Math.round((w + d) / 22), 2, 5);
  for (let k = 0, t = 0; k < lamps && t < 60; t++) {
    const p = R.pick(paths), u = R.range(0.2, 0.8);
    const x = p[0][0] + (p[p.length - 1][0] - p[0][0]) * u + 1.4, z = p[0][1] + (p[p.length - 1][1] - p[0][1]) * u + 1.4;
    if (!take({ x0: x - 0.5, x1: x + 0.5, z0: z - 0.5, z1: z + 0.5 })) continue;
    // V6 (16): medieval/terror usava a tocha de PAREDE a 1,6 m do chão no meio da praça (flutuando a 3,2 m, sem
    // parede) → poste de madeira com lampião; a luz fica embaixo da cúpula/lampião (braço no +X local do poste)
    const old = o.medieval || o.horror, ry = R.range(0, 6.28);
    item(ents, old ? 'lantern-post' : 'streetlight', x, 0, z, ry, old ? { name: 'Lampião' } : {});
    const arm = old ? 0.42 : 1.05, lx = x + Math.cos(ry) * arm, lz = z - Math.sin(ry) * arm; // poste moderno: cúpula a 1,05 m
    if (o.lights !== false && (o.night || o.horror)) light(ents, lx, old ? 2.1 : 5.2, lz, o.horror ? { kelvin: 1800, intensity: 3, distance: 9, animation: 'flicker', animStrength: 0.8, name: 'Lampião' } : o.medieval ? { kelvin: 1900, intensity: 4, distance: 10, animation: 'flicker', name: 'Lampião' } : { name: 'Poste da praça' });
    k++;
  }
  // árvores, canteiros e arbustos
  const species = o.horror ? ['dead'] : o.medieval ? ['oak', 'oak', 'birch', 'pine'] : ['oak', 'birch', 'oak', 'pine'];
  const nt = Math.round(w * d / 60);
  for (let k = 0, t = 0; k < nt && t < nt * 30; t++) {
    const x = R.range(rect.x0 + 1.5, rect.x1 - 1.5), z = R.range(rect.z0 + 1.5, rect.z1 - 1.5);
    if (nearPath(x, z, 2.2) || !take({ x0: x - 1.6, x1: x + 1.6, z0: z - 1.6, z1: z + 1.6 })) continue;
    tree(ents, R, x, z, R.pick(species), o.horror ? 'autumn' : o.season || 'summer');
    k++;
  }
  const lowIds = o.horror ? ['bones', 'grave-dirt', 'rock', 'stump'] : ['bush', 'flowers', 'flowers', 'bush', 'rock'];
  for (let k = 0, t = 0; k < Math.round(nt * 0.8) && t < 200; t++) {
    const x = R.range(rect.x0 + 1, rect.x1 - 1), z = R.range(rect.z0 + 1, rect.z1 - 1), id = R.pick(lowIds), rot = R.range(0, 6.28);
    if (nearPath(x, z, 1.4) || !take(itemBox(id, x, z, rot, 0.3))) continue;
    item(ents, id, x, 0, z, rot, {});
    k++;
  }
  if (!o.medieval && !o.horror) for (let k = 0; k < 2; k++) { const p = R.pick(paths), x = p[0][0] + (p[p.length - 1][0] - p[0][0]) * R.range(0.3, 0.7) - 1.3, z = p[0][1] + (p[p.length - 1][1] - p[0][1]) * R.range(0.3, 0.7) - 1.3; if (take({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4 })) item(ents, 'trash-can', x, 0, z, 0, {}); }
  // gente: sentada nos bancos, grupinhos nos caminhos, crianças brincando
  if (o.horror) return { feature, benches };
  const sitters = [];
  for (const b of benches) { if (F.full || !R.chance(0.55)) continue; const t = F.sit(b, { role: 'citizen', name: `${F.first(R.chance(0.5))}` }); if (t) { sitters.push(t); if (R.chance(0.4)) { const t2 = F.sit(b, { role: 'citizen' }); if (t2) F.talk([t, t2]); } } }
  for (let g = 0; g < clamp(Math.round(w * d / 500), 1, 4) && !F.full; g++) {
    const p = R.pick(paths), u = R.range(0.2, 0.8);
    const x = p[0][0] + (p[p.length - 1][0] - p[0][0]) * u, z = p[0][1] + (p[p.length - 1][1] - p[0][1]) * u;
    if (busy.some(q => overlap({ x0: x - 1.2, x1: x + 1.2, z0: z - 1.2, z1: z + 1.2 }, q))) continue;
    const n = R.int(2, 3), grp = [];
    const kids = R.chance(0.35);
    for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; const t = F.add(x + Math.cos(a) * 0.9, 0, z + Math.sin(a) * 0.9, kids ? { role: 'child', age: 'child', name: F.kid() } : { role: 'citizen' }); if (t) grp.push(t); }
    F.talk(grp, kids ? 'pleasant' : null);
    busy.push({ x0: x - 1.4, x1: x + 1.4, z0: z - 1.4, z1: z + 1.4 });
  }
  return { feature, benches };
}

// ------------------------------------------------------------------ empacotamento nas quadras
/**
 * Tenta pôr o item encostado num lado da quadra (fachada para a rua). Devolve { cx, cz, rot, rect } ou null.
 * blk.inner = área útil; blk.used = retângulos ocupados.
 */
function fitInBlock(blk, it, R, setback, gap) {
  const I = blk.inner;
  const W = it.W + (it.extW || 0), D = it.D;
  const sides = R.shuffle(['S', 'N', 'E', 'W']).filter(s => !blk.noSide?.includes(s));
  for (const side of sides) {
    const horiz = side === 'S' || side === 'N';
    const lo = (horiz ? I.x0 : I.z0) + W / 2, hi = (horiz ? I.x1 : I.z1) - W / 2;
    if (hi < lo - 1e-6) continue;
    const dir = R.chance(0.5) ? 1 : -1;
    const steps = Math.floor((hi - lo) / 0.75) + 1;
    for (let k = 0; k < steps; k++) {
      const t = dir > 0 ? lo + k * 0.75 : hi - k * 0.75;
      let rect;
      if (side === 'S') rect = { x0: t - W / 2, x1: t + W / 2, z0: I.z1 - setback - D, z1: I.z1 - setback };
      else if (side === 'N') rect = { x0: t - W / 2, x1: t + W / 2, z0: I.z0 + setback, z1: I.z0 + setback + D };
      else if (side === 'E') rect = { x0: I.x1 - setback - D, x1: I.x1 - setback, z0: t - W / 2, z1: t + W / 2 };
      else rect = { x0: I.x0 + setback, x1: I.x0 + setback + D, z0: t - W / 2, z1: t + W / 2 };
      if (rect.x0 < I.x0 - 1e-6 || rect.x1 > I.x1 + 1e-6 || rect.z0 < I.z0 - 1e-6 || rect.z1 > I.z1 + 1e-6) continue;
      const g = { x0: rect.x0 - gap, x1: rect.x1 + gap, z0: rect.z0 - gap, z1: rect.z1 + gap };
      if (blk.used.some(u => overlap(g, u))) continue;
      if (blk.limit && blk.used.reduce((a, u) => a + (u.x1 - u.x0) * (u.z1 - u.z0), 0) + W * D > blk.limit * (I.x1 - I.x0) * (I.z1 - I.z0)) return null;
      const rot = { S: 0, E: 90, N: 180, W: 270 }[side];
      return { cx: (rect.x0 + rect.x1) / 2, cz: (rect.z0 + rect.z1) / 2, rot, rect, side };
    }
  }
  return null;
}

// ------------------------------------------------------------------ formatos da cidade
export const CITY_LAYOUTS = [['grid', 'Quadriculada'], ['radial', 'Praça central'], ['avenue', 'Avenida principal'], ['river', 'Cortada por um rio'], ['cross', 'Em cruz'], ['organic', 'Irregular'], ['lshape', 'Em L']];
export const VILLAGE_LAYOUTS = [['crossroads', 'Encruzilhada'], ['linear', 'Ao longo da estrada'], ['ring', 'Em volta da praça'], ['river', 'À beira do rio'], ['scattered', 'Espalhada'], ['walled', 'Murada']];

/** Formato sorteado pela semente (RNG à parte, bem misturado). */
function pickLayout(list, seed) { const r = makeRng(`formato-${seed}`); for (let k = 0; k < 3; k++) r.next(); return r.pick(list)[0]; }

/** Grade de quadras para o formato: { nx, nz, mask(i,j), colW[], rowD[], road } com quadras suficientes. */
function cityGrid(layout, need, R) {
  const pickDims = n => Array.from({ length: n }, () => R.pick([36, 39, 42, 42, 45]));
  const cnt = (a, b, m) => { let c = 0; for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) if (m(i, j)) c++; return c; };
  const maskFor = (nx, nz) => {
    if (layout === 'cross') {
      const bx = Math.max(1, Math.round(nx / 3)), bz = Math.max(1, Math.round(nz / 3)), mx0 = Math.floor((nx - bx) / 2), mz0 = Math.floor((nz - bz) / 2);
      return (i, j) => (i >= mx0 && i < mx0 + bx) || (j >= mz0 && j < mz0 + bz);
    }
    if (layout === 'lshape') { const cx = Math.max(1, Math.floor(nx / 2)), cz = Math.max(1, Math.floor(nz / 2)); return (i, j) => !(i >= nx - cx && j < cz); }
    if (layout === 'organic') {
      const holes = new Set();
      for (const [i, j] of [[0, 0], [nx - 1, 0], [0, nz - 1], [nx - 1, nz - 1]]) if (R.chance(0.6)) holes.add(i + ',' + j);
      if (nx >= 4 && R.chance(0.5)) holes.add(R.int(1, nx - 2) + ',' + (R.chance(0.5) ? 0 : nz - 1));
      if (nz >= 4 && R.chance(0.5)) holes.add((R.chance(0.5) ? 0 : nx - 1) + ',' + R.int(1, nz - 2));
      return (i, j) => !holes.has(i + ',' + j);
    }
    return () => true;
  };
  let best = null;
  if (layout === 'avenue') { const nx = Math.max(3, Math.ceil(need / 2)); best = { nx, nz: 2, mask: () => true }; }
  else {
    // a menor grade (com proporção até ~1,7) que tem quadras suficientes no formato
    const cands = [];
    for (let nx = 2; nx <= 14; nx++) for (let nz = 2; nz <= 14; nz++) {
      if (Math.max(nx, nz) / Math.min(nx, nz) > 1.7 || (layout === 'river' && nz < 3) || ((layout === 'cross' || layout === 'radial') && (nx < 3 || nz < 3))) continue;
      cands.push([nx, nz]);
    }
    cands.sort((a, b) => a[0] * a[1] - b[0] * b[1] + (R.next() - 0.5) * 0.5);
    for (const [nx, nz] of cands) { const mask = maskFor(nx, nz); if (cnt(nx, nz, mask) >= need) { best = { nx, nz, mask }; break; } }
    best ||= { nx: 14, nz: 14, mask: () => true };
  }
  return { ...best, colW: pickDims(best.nx), rowD: pickDims(best.nz) };
}

// ------------------------------------------------------------------ CIDADE (moderna)
function genCityV5(o, R) {
  o = { ...o };
  const horror = !!o.horror;
  const si = SIZE_I[o.size] ?? 1;
  // V7 (T, 21): construções e ganchos da cidade fantasma (quadra vazia nunca fica vazia; ruas de Silent Hill)
  if (horror) { o.auto ||= AUTO_TABLES['horror-city']; o.hooks = { ...horrorCityHooks(o), ...(o.hooks || {}) }; }
  o.style = 'modern';
  o.cityExtras = !horror && !o.theme && o.urban !== false; // V8 (6.2, P6/P8): cidade moderna "limpa" — pódio da biblioteca, fonte, doca lateral e jardim da igreja nos lotes
  o.bsize = si === 0 ? 'small' : 'medium';
  const night = horror ? true : (o.night ?? R.chance(0.5));
  o.night = night;
  const layout = CITY_LAYOUTS.some(l => l[0] === o.layout) ? o.layout : pickLayout(CITY_LAYOUTS, o.seed);
  const counts = planCounts(o, o.auto || AUTO_CITY); // V6 (25): mapas temáticos trazem os próprios tipos (o.auto)
  if ('store24' in counts && !EXTRA_BUILDINGS.store24) counts.store24 = 0; // V8 (U-A): sem o gerador da Loja 24h (build/store24.js) ela não entra na lista (não gasta o RNG nem reserva lote)
  if (horror) { counts.mall = Math.min(counts.mall, 1); counts.nightclub = 0; counts.icecream = 0; counts.cafe = 0; counts.church = Math.max(1, counts.church); counts.park = Math.max(1, counts.park); }
  // itens (grandes primeiro)
  const items = [];
  for (const [kind, n] of Object.entries(counts)) if (kind !== 'park') for (let k = 0; k < n; k++) items.push(makeItem(kind, o, R, k));
  if (o.cityExtras) for (const it of items) { if (it.kind === 'library') it.extW = LIB_CITY_EXTW; else if (it.kind === 'supermarket') it.extW = SUPER_CITY_EXTW; } // P8: faixa lateral reservada (fonte da biblioteca, doca do supermercado)
  items.sort((a, b) => (b.W + (b.extW || 0)) * b.D - (a.W + (a.extW || 0)) * a.D);
  const area = items.reduce((s, it) => s + (it.W + (it.extW || 0) + 2) * (it.D + (CITY_KINDS[it.kind].house ? it.yard : 1.5) + 1), 0);
  const nParks = counts.park + (layout === 'radial' ? 1 : 0);
  const extraBlocks = (horror ? 2 : 0) + (o.extraBlocks || 0); // cemitério e catacumbas; V7 (U, 2): quadras extras do cyberpunk grande (viram torres)
  const ROAD = o.road || 9, SIDE = 3; // V6 (25): Tóquio tem ruas mais estreitas
  let attempt = 0, placed, blocks, grid, total, colX, rowZ;
  while (attempt++ < 4) {
    const need = Math.ceil(area / (33 * 33 * 0.78)) + nParks + extraBlocks + 1 + (attempt - 1) * 2;
    grid = cityGrid(layout, need, R);
    // linhas das ruas (centros) — a avenida principal e o rio ficam mais largos
    const roadW = Array.from({ length: grid.nz + 1 }, (_, j) => (layout === 'avenue' && j === 1 ? 16 : ROAD));
    const vroadW = Array.from({ length: grid.nx + 1 }, () => ROAD);
    const riverRow = layout === 'river' ? Math.max(1, Math.floor(grid.nz / 2)) : -1;
    if (riverRow > 0) roadW[riverRow] = 22; // margens + rio
    total = { x: grid.colW.reduce((a, b) => a + b, 0) + vroadW.reduce((a, b) => a + b, 0), z: grid.rowD.reduce((a, b) => a + b, 0) + roadW.reduce((a, b) => a + b, 0) };
    colX = []; let x = -total.x / 2;
    for (let i = 0; i <= grid.nx; i++) { colX.push({ road: x + vroadW[i] / 2, w: vroadW[i] }); x += vroadW[i] + (i < grid.nx ? grid.colW[i] : 0); }
    rowZ = []; let z = -total.z / 2;
    for (let j = 0; j <= grid.nz; j++) { rowZ.push({ road: z + roadW[j] / 2, w: roadW[j], river: j === riverRow }); z += roadW[j] + (j < grid.nz ? grid.rowD[j] : 0); }
    blocks = [];
    for (let i = 0; i < grid.nx; i++) for (let j = 0; j < grid.nz; j++) {
      if (!grid.mask(i, j)) continue;
      const x0 = colX[i].road + colX[i].w / 2, x1 = colX[i + 1].road - colX[i + 1].w / 2;
      const z0 = rowZ[j].road + rowZ[j].w / 2, z1 = rowZ[j + 1].road - rowZ[j + 1].w / 2;
      blocks.push({ i, j, x0, x1, z0, z1, inner: { x0: x0 + SIDE, x1: x1 - SIDE, z0: z0 + SIDE, z1: z1 - SIDE }, used: [], type: null, dist: Math.hypot((x0 + x1) / 2, (z0 + z1) / 2) });
    }
    // quadras especiais: praça central (radial), praças, cemitério/catacumbas (terror)
    const byDist = blocks.slice().sort((a, b) => a.dist - b.dist);
    if (layout === 'radial') { byDist[0].type = 'park'; byDist[0].central = true; }
    const free = () => blocks.filter(b => !b.type);
    if (horror) {
      const far = free().sort((a, b) => b.dist - a.dist);
      if (far[0]) far[0].type = 'cemetery';
      if (far[1]) far[1].type = 'crypt';
    }
    for (let k = layout === 'radial' ? 1 : 0; k < nParks; k++) {
      const cand = free().sort((a, b) => a.dist - b.dist);
      if (!cand.length) break;
      // espalhadas: alterna perto do centro / meio do caminho
      const pick = cand[Math.min(cand.length - 1, Math.floor((k % 2 ? 0.55 : 0.25) * cand.length + R.int(0, 1)))];
      pick.type = 'park';
    }
    // empacota: comércio perto do centro, casas nos bairros
    placed = [];
    let fail = 0;
    for (const it of items) {
      const K = CITY_KINDS[it.kind];
      const cand = free().concat(blocks.filter(b => b.type === 'commercial' || b.type === 'residential'));
      const uniq = [...new Set(cand)].filter(b => !b.type || (K.house ? b.type === 'residential' || (b.type === 'commercial' && K.house === 'apartment') : b.type === 'commercial'));
      uniq.sort((a, b) => (K.zone === 'out' ? b.dist - a.dist : K.zone === 'mid' ? Math.abs(a.dist - 60) - Math.abs(b.dist - 60) : a.dist - b.dist) + (a.type ? -15 : 0) - (b.type ? -15 : 0) + R.range(-6, 6));
      const setback = K.house ? (K.house === 'mansion' ? 4 : 2.5) : 0.4 + (podiumOf(it, o) ? libFront(LIB_PODIUM.city) + 0.1 : 0); // biblioteca: a escadaria cabe no lote (P6/P8)
      const gap = K.house ? 2.2 : 1.2;
      let ok = null, blk = null;
      for (const b of uniq) { ok = fitInBlock(b, it, R, setback, gap); if (ok) { blk = b; break; } }
      if (!ok) { fail++; continue; }
      if (!blk.type) { blk.type = K.house && K.house !== 'apartment' ? 'residential' : 'commercial'; blk.limit = blk.type === 'commercial' ? 0.6 : 0.8; }
      blk.used.push(ok.rect);
      placed.push({ it, ...ok, blk });
    }
    if (!fail) break;
  }
  // quadras que sobraram vazias na borda saem do mapa (contorno irregular; menos objetos); na quadriculada ficam
  // V7 (U): cyberpunk preenche as quadras vazias (torres/praças): não as tira do mapa (o terror mantém o comportamento antigo)
  if (layout !== 'grid' && o.theme !== 'cyber') {
    const gone = new Set();
    for (let changed = true; changed;) {
      changed = false;
      for (const b of blocks) {
        if (b.type || gone.has(b)) continue;
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([di, dj]) => blocks.some(q => q.i === b.i + di && q.j === b.j + dj && !gone.has(q))).length;
        if (nb <= 2) { gone.add(b); changed = true; }
      }
    }
    blocks = blocks.filter(b => !gone.has(b));
  }
  // ---------------------------------------------------------------- entidades
  const ents = [];
  const S = Math.max(total.x, total.z) + 40;
  const cyberGround = o.theme === 'cyber'; // V7 (U): cyberpunk = asfalto/concreto, sem grama
  const ops = [{ op: 'fill', layer: cyberGround ? 'stone' : 'grass' }];
  ents.push(terrainEntity(S, ops, cyberGround ? { enabled: false } : { density: horror ? 6 : 4, height: horror ? 0.45 : 0.3, ...(horror ? { color: '#5b6b3a' } : {}) }));
  const F = new Folk(o, R, ents);
  const occ = []; // caixas ocupadas fora das quadras (carros, postes)
  const roadName = horror ? 'Rua abandonada' : 'Rua';
  // V8 (U-A): cidade moderna "limpa" (sem terror/tema) ganha nomes de rua, placas, faixas, mobiliário e pátios (build/streetFurniture.js)
  const urban = !horror && !o.theme && o.urban !== false;
  const names = urban ? streetNames(o.seed, grid.nx, grid.nz, i => colX[i].w > 12, j => rowZ[j].w > 12 && !rowZ[j].river) : null;
  const slabBlocks = [], slabbed = new Set();
  // ruas: trechos ao lado de quadras existentes (o rio corta as ruas verticais com pontes)
  const live = new Set(blocks.map(b => b.i + ',' + b.j));
  const has = (i, j) => live.has(i + ',' + j);
  const segs = [];
  for (let j = 0; j <= grid.nz; j++) {
    const R0 = rowZ[j];
    let start = null;
    for (let i = 0; i <= grid.nx; i++) {
      const on = i < grid.nx && (has(i, j - 1) || has(i, j));
      if (on && start === null) start = i;
      if ((!on || i === grid.nx) && start !== null) {
        const iEnd = on ? i : i - 1;
        const xa = colX[start].road - colX[start].w / 2, xb = colX[iEnd + 1].road + colX[iEnd + 1].w / 2;
        segs.push({ axis: 'x', c: R0.road, w: R0.w, a: xa, b: xb, river: R0.river, ...(names ? { name: names.rows[j] } : {}) });
        start = null;
      }
    }
  }
  for (let i = 0; i <= grid.nx; i++) {
    const C0 = colX[i];
    let start = null;
    for (let j = 0; j <= grid.nz; j++) {
      const on = j < grid.nz && (has(i - 1, j) || has(i, j));
      if (on && start === null) start = j;
      if ((!on || j === grid.nz) && start !== null) {
        const jEnd = on ? j : j - 1;
        const za = rowZ[start].road - rowZ[start].w / 2, zb = rowZ[jEnd + 1].road + rowZ[jEnd + 1].w / 2;
        segs.push({ axis: 'z', c: C0.road, w: C0.w, a: za, b: zb, ...(names ? { name: names.cols[i] } : {}) });
        start = null;
      }
    }
  }
  const riverSeg = segs.find(s => s.river);
  for (const s of segs) {
    if (s.river) continue;
    const len = s.b - s.a, mid = (s.a + s.b) / 2;
    if (s.axis === 'x') {
      floor(ents, s.name || roadName, mid, 0.03, s.c, len, s.w, 'asphalt', { t: 0.05 });
      if (s.w > 12) { floor(ents, 'Canteiro central', mid, 0.07, s.c, len - 4, 3, 'concrete', { t: 0.07 }); }
      else floor(ents, 'Faixa', mid, 0.045, s.c, len, 0.15, 'concrete', { t: 0.02, color: '#f2e9a0' });
    } else {
      // rua vertical: pula o trecho do rio (ponte)
      const parts = riverSeg ? [[s.a, Math.min(s.b, riverSeg.c - riverSeg.w / 2)], [Math.max(s.a, riverSeg.c + riverSeg.w / 2), s.b]] : [[s.a, s.b]];
      for (const [a, b] of parts) if (b - a > 1) { floor(ents, s.name || roadName, s.c, 0.035, (a + b) / 2, s.w, b - a, 'asphalt', { t: 0.05 }); floor(ents, 'Faixa', s.c, 0.05, (a + b) / 2, 0.15, b - a, 'concrete', { t: 0.02, color: '#f2e9a0' }); }
    }
  }
  // avenida: canteiro com árvores
  for (const s of segs.filter(q => q.w > 12 && q.axis === 'x')) for (let x = s.a + 6; x < s.b - 4; x += R.range(9, 13)) tree(ents, R, x, s.c, R.pick(['oak', 'birch']), o.season, { h: R.range(4.5, 6.5) });
  // rio com margens de passeio e pontes nas ruas verticais
  if (riverSeg) {
    const zc = riverSeg.c, half = total.x / 2 + 18;
    const pts = [];
    for (let k = 0; k <= 10; k++) pts.push([r3(-half + k * (2 * half / 10)), r3(R.range(-0.8, 0.8))]);
    ents.push(createEntity('water', { name: 'Rio', position: [0, 0.15, r3(zc)], size: [0, 0], path: pts, width: 9, depth: 2.2, flowSpeed: 0.8, waterKind: 'river', shallowColor: horror ? '#3d4a2a' : '#4a9a8e', deepColor: horror ? '#0e140a' : '#0f3536', floorColor: '#6f6448', waveHeight: 0.03, waveSpeed: 1, foam: true, opacity: 0.9 }));
    ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: pts.map(([x, z]) => [x, r3(z + zc)]), radius: 6, strength: 1 });
    ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: pts.map(([x, z]) => [x, r3(z + zc)]), radius: 5.5, strength: 1 });
    for (const sgn of [-1, 1]) floor(ents, 'Calçada da orla', 0, 0.06, zc + sgn * 9, total.x, 4, 'cobblestone', { t: 0.06 });
    for (const c of colX) ents.push(createEntity('prop', { name: 'Ponte', primitive: 'water:bridge', position: [r3(c.road), 0, r3(zc)], rotation: [0, r3(Math.PI / 2), 0], params: { length: 15, width: r3(Math.min(8, c.w - 0.6)), pier: false, rails: true }, collider: 'none', surface: 'wood', locked: true, noCompanions: true }));
    // pescador e casal na orla
    if (!horror) for (let k = 0; k < 2; k++) { const x = R.range(-total.x / 2 + 10, total.x / 2 - 10); const grp = [F.add(x, 0.06, zc - 8.6, { role: 'citizen' }), F.add(x + 0.9, 0.06, zc - 8.6, { role: 'citizen' })]; F.talk(grp); }
  }
  // quadras: calçada (anel) ou piso inteiro (comércio), postes nas esquinas
  for (const b of blocks) {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, d = b.z1 - b.z0;
    const mat = horror ? 'concrete' : 'concrete';
    if (b.type === 'commercial') { if (urban) slabBlocks.push(b); else floor(ents, 'Calçada', cx, 0.06, cz, w, d, mat, { t: 0.06 }); } // V8 (U-A): o piso comercial é feito depois, com buracos para os canteiros
    else {
      floor(ents, 'Calçada', cx, 0.06, b.z0 + SIDE / 2, w, SIDE, mat); floor(ents, 'Calçada', cx, 0.06, b.z1 - SIDE / 2, w, SIDE, mat);
      floor(ents, 'Calçada', b.x0 + SIDE / 2, 0.06, cz, SIDE, d - 2 * SIDE, mat); floor(ents, 'Calçada', b.x1 - SIDE / 2, 0.06, cz, SIDE, d - 2 * SIDE, mat);
    }
  }
  // postes nas esquinas de cada quadra (um por cruzamento)
  const corners = new Set();
  for (const b of blocks) for (const [x, z] of [[b.x0 + 0.7, b.z0 + 0.7], [b.x1 - 0.7, b.z1 - 0.7]]) {
    const key = Math.round(x) + ',' + Math.round(z);
    if (corners.has(key)) continue;
    corners.add(key);
    item(ents, 'streetlight', x, 0.06, z, x < (b.x0 + b.x1) / 2 ? Math.PI * 1.25 : Math.PI * 0.25, {});
    occ.push({ x0: x - 0.6, x1: x + 0.6, z0: z - 0.6, z1: z + 0.6 });
    if (night && o.lights !== false) light(ents, x + (x < (b.x0 + b.x1) / 2 ? -0.8 : 0.8), 5.4, z + (x < (b.x0 + b.x1) / 2 ? -0.8 : 0.8), horror ? { kelvin: 2400, intensity: 4, distance: 11, animation: R.chance(0.4) ? 'flicker' : 'none', animStrength: 0.9, name: 'Poste' } : { castShadow: corners.size % 4 === 0 });
  }
  // construções
  const built = [];
  for (const p of placed) {
    const podium = podiumOf(p.it, o), baseY = (p.blk.type === 'commercial' ? 0.06 : 0) + (podium ? podium.h : 0);
    const res = buildItem(p.it, o, [r3(p.cx), r3(p.cz)], p.rot, baseY);
    if (!res) continue;
    if (res.size && (Math.abs(res.size[0] - p.it.W) > 0.01 || Math.abs(res.size[1] - p.it.D) > 0.01)) console.warn('[cidade] tamanho diferente do previsto', p.it.kind, res.size, [p.it.W, p.it.D]);
    ents.push(...res.entities);
    built.push({ ...p, res, baseY, ...(podium ? { podium } : {}) });
  }
  // terror: casas e comércio decadentes (sujeira, destruição, sangue; luzes fracas), igreja abandonada
  if (horror) haunt(ents, built, o, R);
  // quintais (casas): caminho até a calçada, cerca/cerca viva, jardim, carro na garagem; mansão com piscina
  for (const p of built) {
    const K = CITY_KINDS[p.it.kind];
    if (K.house && K.house !== 'apartment') yard(ents, ops, p, o, R, F);
    else if (!K.house && !K.extra && !p.podium) storefront(ents, p, o, R); // biblioteca com pódio: a frente é a escadaria
  }
  // praças (gente nelas: no máximo ~30% dos NPCs; o resto fica para casas e lojas)
  F.phaseMax = Math.round(F.max * 0.3);
  // V6 (25): o.hooks = { park(b, ctx), vacant(b, ctx), street(ctx) } — mapas temáticos (build/themeCity.js) trocam praças, quadras vazias e a rua
  const hk = o.hooks || {};
  const hctx = { ents, ops, R, F, o, night, segs, blocks, built, occ, total, colX, rowZ, si, SIDE, lib: LIB, report: o.theme === 'cyber' ? [] : null };
  for (const b of blocks.filter(q => q.type === 'park')) if (!hk.park?.(b, hctx)) buildPark(b.inner, ents, ops, R, F, { night, lights: o.lights, central: b.central, horror, season: o.season });
  for (const b of blocks.filter(q => q.type === 'cemetery')) cemetery(ents, ops, R, b.inner, o, F);
  for (const b of blocks.filter(q => q.type === 'crypt')) catacombs(ents, ops, R, b.inner, o);
  // quadras que sobraram vazias: estacionamento ou terreno baldio com árvores
  for (const b of blocks.filter(q => !q.type)) {
    const I = b.inner;
    if (hk.vacant?.(b, hctx)) continue;
    if (!horror && R.chance(0.5)) {
      floor(ents, 'Pátio do estacionamento', (I.x0 + I.x1) / 2, 0.065, (I.z0 + I.z1) / 2, I.x1 - I.x0, I.z1 - I.z0, 'asphalt', { t: 0.06 });
      // vagas pintadas; poucos carros (cada um é um veículo de verdade)
      if (urban) { // V8 (U-A): as linhas das vagas viram UMA malha por quadra (antes: ~20 pisos 'Faixa' = ~20 desenhos)
        const pcx = (I.x0 + I.x1) / 2, pcz = (I.z0 + I.z1) / 2, list = [];
        for (let x = I.x0 + 1.5; x < I.x1 - 1.5; x += 3) for (const z of [I.z0 + 3.2, I.z1 - 3.2]) list.push([r3(x - 1.5 - pcx), r3(z - pcz), 0, 0.12, 5]);
        if (list.length) ents.push(createEntity('prop', { name: 'Vagas pintadas', primitive: 'pack:road-paint', params: { list, color: '#e8e8e0' }, position: [r3(pcx), 0.065, r3(pcz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true }));
      } else for (let x = I.x0 + 1.5; x < I.x1 - 1.5; x += 3) for (const z of [I.z0 + 3.2, I.z1 - 3.2]) floor(ents, 'Faixa', x - 1.5, 0.07, z, 0.12, 5, 'concrete', { t: 0.01, color: '#e8e8e0' });
      const slots = [];
      for (let x = I.x0 + 3; x < I.x1 - 1.5; x += 3) for (const z of [I.z0 + 3.2, I.z1 - 3.2]) slots.push([x, z]);
      for (const [x, z] of R.shuffle(slots).slice(0, horror ? 0 : R.int(1, 3))) ents.push(vehicleAt(pickCar(R), x, 0.07, z, z < (I.z0 + I.z1) / 2 ? 0 : Math.PI));
    } else for (let k = 0; k < 6; k++) tree(ents, R, R.range(I.x0 + 2, I.x1 - 2), R.range(I.z0 + 2, I.z1 - 2), horror ? 'dead' : R.pick(['oak', 'birch', 'pine']), o.season);
  }
  // V7 (U, 1): ganchos o.hooks.fill(b, ctx) preenchem a área livre de TODA quadra (não só as sem tipo; o parque fica de fora)
  if (hk.fill) for (const b of blocks) if (b.type !== 'park' && b.type !== 'cemetery' && b.type !== 'crypt') hk.fill(b, hctx);
  // V8 (U-A): urbanismo — faixas, semáforos, placas, hidrantes, lixeiras, bancos, pontos de ônibus, estacionamento e canteiros nos pátios
  // (por último entre os objetos fixos: lê o que já existe e empilha em `occ` o que os carros do meio-fio têm de evitar)
  const slab = (b, holes) => {
    slabbed.add(b);
    for (const t of tilesAround({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 }, holes)) floor(ents, 'Calçada', (t.x0 + t.x1) / 2, 0.06, (t.z0 + t.z1) / 2, t.x1 - t.x0, t.z1 - t.z0, 'concrete', { t: 0.06 });
  };
  let urb = null;
  if (urban) {
    try { urb = urbanize({ ents, o, blocks, built, colX, rowZ, has, grid, names, si, occ, night, item, floor, light, tree, vehicleAt, pickCar, slabBlocks, slab }); }
    catch (err) { console.warn('[cidade] urbanismo', err); }
    for (const b of slabBlocks) if (!slabbed.has(b)) slab(b, []); // pisos comerciais nunca ficam sem piso
  }
  // carros estacionados no meio-fio (dirigíveis) — poucos (cada um é um veículo de verdade)
  const maxCars = horror ? 6 : [8, 14, 22][si];
  let cars = 0;
  for (const s of R.shuffle(segs.filter(q => !q.river))) {
    if (cars >= maxCars) break;
    if (!R.chance(0.6)) continue;
    const u = R.range(0.2, 0.8), along = s.a + (s.b - s.a) * u;
    const off = s.w / 2 - 1.3;
    const [x, z, rot] = s.axis === 'x' ? [along, s.c + (R.chance(0.5) ? off : -off), R.chance(0.5) ? Math.PI / 2 : -Math.PI / 2] : [s.c + (R.chance(0.5) ? off : -off), along, R.chance(0.5) ? 0 : Math.PI];
    const box = itemBox('veh:sedan', x, z, rot, 0.4);
    if (occ.some(q => overlap(box, q))) continue;
    occ.push(box);
    const v = pickCar(R);
    ents.push(horror ? vehicleAt({ kind: R.pick(['sedan', 'hatch', 'pickup', 'van']), color: R.pick(['#5b5148', '#4a4f55', '#6b3a2a', '#4a5a4a']) }, x, 0.04, z, rot, { name: 'Carro abandonado', vehicle: { fuel: 0, fuelCap: 50, glass: { 1: 1 } } }) : vehicleAt(v, x, 0.04, z, rot));
    cars++;
  }
  hk.street?.(hctx);
  // pedestres conversando nas calçadas
  if (!horror) for (let k = 0; k < [3, 6, 9][si] && !F.full; k++) {
    const b = R.pick(blocks.filter(q => q.type !== 'park'));
    if (!b) break;
    const side = R.pick(['N', 'S']);
    const x = R.range(b.x0 + 4, b.x1 - 4), z = side === 'N' ? b.z0 + 1.5 : b.z1 - 1.5;
    if (occ.some(q => overlap({ x0: x - 1.2, x1: x + 1.2, z0: z - 1.2, z1: z + 1.2 }, q))) continue;
    occ.push({ x0: x - 1.4, x1: x + 1.4, z0: z - 1.4, z1: z + 1.4 });
    F.talk([F.add(x - 0.5, 0.06, z, { role: 'citizen' }), F.add(x + 0.5, 0.06, z, { role: 'citizen' })]);
  }
  // moradores e clientes (por último: os móveis já estão no lugar) — casas primeiro, depois comércio
  F.phaseMax = null;
  const hrank = q => (CITY_KINDS[q.it.kind].house ? (urban && q.it.kind === 'apartment' ? 1 : 2) : 0); // V8 (U-A): apartamentos por último entre as casas
  const byHouse = R.shuffle(built).sort((a, b) => hrank(b) - hrank(a));
  // V8 (U-A): os moradores dos apartamentos (agora mais numerosos) não podem comer a vaga dos clientes/funcionários do comércio, que povoam depois
  const houseCap = urban ? Math.round(F.max * 0.5) : null; // só os apartamentos respeitam o teto
  for (const p of byHouse) { F.phaseMax = houseCap != null && p.it.kind === 'apartment' ? houseCap : null; populate(p.it, p.res, F, p.baseY); }
  F.phaseMax = null;
  // V7 (T): interiores deteriorados, gente perturbada, cenas em loop, monstros, corpos e enforcados
  const hstat = horror ? horrorAfter({ ...hctx, special: blocks.filter(b => b.type === 'park' || b.type === 'cemetery' || b.type === 'lot').map(b => ({ type: b.type, rect: b.inner })) }, 'city') : null;
  const half = S / 2;
  const out = {
    entities: ents,
    scene: {
      name: horror ? 'Cidade fantasma' : 'Cidade',
      environment: horror
        ? { vista: 'skyline', sky: true, skyPreset: 'night', timeOfDay: 23, ambient: 0.6, fog: { enabled: true, color: '#3a3f44', density: 0.022, height: 6, falloff: 0.35, noise: 0.7 } }
        : { vista: 'skyline', sky: true, skyPreset: night ? 'night' : 'afternoon', timeOfDay: night ? 21.5 : 15.5, ambient: 1, fog: { enabled: night, color: '#3a4250', density: 0.005, height: 4, falloff: 0.3, noise: 0.4 } },
      vision: { fogOfWar: true, globalLight: !night },
      weather: horror ? { type: 'groundfog', intensity: 0.5 } : { type: 'none', intensity: 0.5 },
      background: { color: horror ? '#22251f' : '#3c4a30' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half, minZ: -half, size: S },
      ...(horror ? { mood: 'horror', grade: { filter: 'horror' } } : {}),
    },
    city: { layout, counts, blocks: blocks.length, types: blocks.reduce((a, b) => { a[b.type || 'livre'] = (a[b.type || 'livre'] || 0) + 1; return a; }, {}), placed: placed.length, wanted: items.length, npcs: F.n, buildings: built.map(b => ({ kind: b.it.kind, title: b.res.title || null, groupId: b.res.groupId, x: r3(b.cx), z: r3(b.cz), floors: b.res.building?.floors ?? b.it.floors ?? null, rect: b.rect ? { x0: r3(b.rect.x0), x1: r3(b.rect.x1), z0: r3(b.rect.z0), z1: r3(b.rect.z1) } : null })), ...(urb ? { urban: urb, streets: names } : {}), ...(hstat ? { horror: hstat } : {}), ...(hctx.report ? { lots: hctx.report } : {}) },
  };
  // V7 (item 26): trechos de rua para o grafo do tráfego (o cyberpunk o converte; não vai para a cena)
  out.roadSegs = segs;
  // V9 (W3): quadras finais (depois do filtro 'gone'), para os anéis das calçadas dos pedestres (themeCity.js)
  out.blocks = blocks.map(b => ({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 }));
  if (horror) silentScene(out.scene, o); // V7 (T, 21): névoa clara de dia com cinzas (ou noite), pela semente
  return out;
}
/** Veículo de verdade (sistema de veículos) parado em (x, y, z). */
function vehicleAt(v, x, y, z, rot, o = {}) {
  return vehicleEntity(v.kind, [x, y, z], rot, { ...(v.color ? { color: v.color } : {}), ...o });
}

/** Quintal da casa: caminho, cerca, jardim, árvore, carro; mansão com piscina e chafariz. */
function yard(ents, ops, p, o, R, F) {
  const { rect, side, it } = p;
  const I = p.blk.inner;
  const medieval = o.style === 'medieval';
  // lote = faixa entre a fachada e a calçada + laterais (até a metade do vão)
  const lot = { x0: rect.x0 - 1, x1: rect.x1 + 1, z0: rect.z0 - 1, z1: rect.z1 + 1 };
  if (side === 'S') lot.z1 = I.z1; else if (side === 'N') lot.z0 = I.z0; else if (side === 'E') lot.x1 = I.x1; else lot.x0 = I.x0;
  const fx = side === 'E' ? 1 : side === 'W' ? -1 : 0, fz = side === 'S' ? 1 : side === 'N' ? -1 : 0;
  const door = (p.res.entities.find(e => e.kind === 'door' && /entrada/i.test(e.name || '')) || null);
  const dm = door ? [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2] : [(rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2];
  // caminho da porta até a calçada
  const edge = side === 'S' ? [dm[0], I.z1 + 0.5] : side === 'N' ? [dm[0], I.z0 - 0.5] : side === 'E' ? [I.x1 + 0.5, dm[1]] : [I.x0 - 0.5, dm[1]];
  const pl = Math.hypot(edge[0] - dm[0], edge[1] - dm[1]);
  if (pl > 0.6) floor(ents, 'Caminho do quintal', (dm[0] + edge[0]) / 2, 0.03, (dm[1] + edge[1]) / 2, fz ? 1.3 : pl, fz ? pl : 1.3, medieval || o.horror ? 'cobblestone' : 'concrete', { t: 0.03 });
  // cerca na frente (com vão no caminho)
  if (!o.horror || R.chance(0.6)) {
    const style = it.kind === 'mansion' ? (medieval ? 'stone' : 'iron') : medieval ? 'wood' : R.pick(['picket', 'wood', 'iron', 'picket']);
    const h = it.kind === 'mansion' ? 1.6 : 1.0;
    const gapAt = (x, z) => Math.hypot(x - edge[0], z - edge[1]) < 2.6;
    if (fz) { const z = fz > 0 ? lot.z1 - 0.3 : lot.z0 + 0.3; fenceLine(ents, lot.x0 + 0.3, z, lot.x1 - 0.3, z, style, h, gapAt); }
    else { const x = fx > 0 ? lot.x1 - 0.3 : lot.x0 + 0.3; fenceLine(ents, x, lot.z0 + 0.3, x, lot.z1 - 0.3, style, h, gapAt); }
  }
  // jardim: arbustos/flores na frente, árvore de lado
  const front = side === 'S' ? { x0: rect.x0, x1: rect.x1, z0: rect.z1 + 0.6, z1: lot.z1 - 0.8 } : side === 'N' ? { x0: rect.x0, x1: rect.x1, z0: lot.z0 + 0.8, z1: rect.z0 - 0.6 } : side === 'E' ? { x0: rect.x1 + 0.6, x1: lot.x1 - 0.8, z0: rect.z0, z1: rect.z1 } : { x0: lot.x0 + 0.8, x1: rect.x0 - 0.6, z0: rect.z0, z1: rect.z1 };
  const busy = [{ x0: Math.min(dm[0], edge[0]) - 1.2, x1: Math.max(dm[0], edge[0]) + 1.2, z0: Math.min(dm[1], edge[1]) - 1.2, z1: Math.max(dm[1], edge[1]) + 1.2 }];
  const deco = o.horror ? ['debris', 'bones', 'stump', 'broken-furniture'] : medieval ? ['barrel-wine', 'crate-wood', 'hay-bale', 'flowers', 'sack'] : ['bush', 'flowers', 'potted-plant', 'flowers', 'bush'];
  for (let k = 0, t = 0; k < R.int(1, 3) && t < 30; t++) {
    if (front.x1 - front.x0 < 1 || front.z1 - front.z0 < 1) break;
    const x = R.range(front.x0 + 0.4, front.x1 - 0.4), z = R.range(front.z0 + 0.4, front.z1 - 0.4), id = R.pick(deco), rot = R.range(0, 6.28);
    const b = itemBox(id, x, z, rot, 0.2);
    if (busy.some(q => overlap(b, q))) continue;
    busy.push(b); item(ents, id, x, 0, z, rot, {}); k++;
  }
  if (R.chance(0.6)) { const x = side === 'S' || side === 'N' ? (R.chance(0.5) ? rect.x0 - 1.2 : rect.x1 + 1.2) : (rect.x0 + rect.x1) / 2 + R.range(-2, 2), z = side === 'E' || side === 'W' ? (R.chance(0.5) ? rect.z0 - 1.2 : rect.z1 + 1.2) : (rect.z0 + rect.z1) / 2 + R.range(-2, 2); if (!p.blk.used.some(u => overlap({ x0: x - 0.8, x1: x + 0.8, z0: z - 0.8, z1: z + 0.8 }, u))) tree(ents, R, x, z, o.horror ? 'dead' : R.pick(['oak', 'birch', medieval ? 'oak' : 'pine']), o.season, { h: R.range(4.5, 7) }); }
  // mansão: piscina (moderna) ou chafariz (medieval) no fundo
  if (it.kind === 'mansion') {
    const back = side === 'S' ? { x: (rect.x0 + rect.x1) / 2, z: rect.z0 - 4.5 } : side === 'N' ? { x: (rect.x0 + rect.x1) / 2, z: rect.z1 + 4.5 } : side === 'E' ? { x: rect.x0 - 4.5, z: (rect.z0 + rect.z1) / 2 } : { x: rect.x1 + 4.5, z: (rect.z0 + rect.z1) / 2 };
    const pw = fz ? 7 : 3.6, pd = fz ? 3.6 : 7;
    const pr = { x0: back.x - pw / 2 - 1, x1: back.x + pw / 2 + 1, z0: back.z - pd / 2 - 1, z1: back.z + pd / 2 + 1 };
    const inside = pr.x0 > I.x0 && pr.x1 < I.x1 && pr.z0 > I.z0 && pr.z1 < I.z1 && !p.blk.used.some(u => u !== rect && overlap(pr, u));
    if (inside && !medieval && !o.horror) {
      floor(ents, 'Borda da piscina', back.x, 0.01, back.z, pw + 1.6, pd + 1.6, 'tiles', { t: 0.04 });
      ents.push(createEntity('water', { name: 'Piscina', position: [r3(back.x), 0.15, r3(back.z)], rotation: [0, 0, 0], size: [pw, pd], depth: 1.6, shore: 0.05, waterKind: 'pool', shallowColor: '#5fd3e6', deepColor: '#0b5d8a', floorColor: '#9fd0e0', waveHeight: 0.015, waveSpeed: 0.6, foam: false, opacity: 0.85 }));
      p.blk.used.push(pr);
      const t = F.add(back.x + (fz ? pw / 2 + 1.3 : 0), 0.02, back.z + (fz ? 0 : pd / 2 + 1.3), { role: 'resident', name: `${F.first(R.chance(0.5))} (na piscina)` });
      if (t) t.facing = r3(Math.atan2(back.z - t.position[2], back.x - t.position[0]));
    } else if (inside) { item(ents, medieval ? 'well' : 'statue', back.x, 0, back.z, 0, {}); p.blk.used.push(pr); }
  }
  // carro na frente (moderno) ou carroça (medieval)
  if (!o.horror && R.chance(medieval ? 0.15 : 0.4)) {
    const sx = side === 'S' || side === 'N' ? (dm[0] < (rect.x0 + rect.x1) / 2 ? rect.x1 - 1.4 : rect.x0 + 1.4) : null;
    const sz = side === 'E' || side === 'W' ? (dm[1] < (rect.z0 + rect.z1) / 2 ? rect.z1 - 1.4 : rect.z0 + 1.4) : null;
    const x = sx ?? (side === 'E' ? (rect.x1 + lot.x1) / 2 : (rect.x0 + lot.x0) / 2), z = sz ?? (side === 'S' ? (rect.z1 + lot.z1) / 2 : (rect.z0 + lot.z0) / 2);
    const depth = side === 'S' ? lot.z1 - rect.z1 : side === 'N' ? rect.z0 - lot.z0 : side === 'E' ? lot.x1 - rect.x1 : rect.x0 - lot.x0;
    if (depth >= 5.5) { const v = medieval ? { kind: 'cart', color: null } : pickCar(R); ents.push(vehicleAt(v.kind === 'police' || v.kind === 'taxi' ? { kind: 'hatch', color: '#c9ccd1' } : v, x, 0.02, z, fz ? 0 : Math.PI / 2)); }
  }
}

/** Fachada de comércio: banco, lixeira, vaso, bicicleta. */
function storefront(ents, p, o, R) {
  if (o.horror || o.style === 'medieval') return;
  const { rect, side } = p;
  const at = (u, off) => side === 'S' ? [rect.x0 + u * (rect.x1 - rect.x0), rect.z1 + off] : side === 'N' ? [rect.x0 + u * (rect.x1 - rect.x0), rect.z0 - off] : side === 'E' ? [rect.x1 + off, rect.z0 + u * (rect.z1 - rect.z0)] : [rect.x0 - off, rect.z0 + u * (rect.z1 - rect.z0)];
  const face = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 }[side];
  for (const [u, id] of [[R.range(0.05, 0.25), R.pick(['potted-plant', 'trash-can'])], [R.range(0.75, 0.95), R.pick(['potted-plant', 'bench-park'])]]) {
    const [x, z] = at(u, 1.1);
    // V8 (1.6h): a frente do 'bench-park' é +Z e `face` já aponta para fora da fachada → encosto na loja, assento para a
    // calçada/rua (antes o +PI virava o banco para a parede)
    item(ents, id, x, 0.06, z, face, {});
  }
}

/**
 * Decoração de terror nas construções da cidade/vila (build/horrorDecor.js). Para não multiplicar objetos, cada
 * construção recebe um destino: ruína (térreo sujo, destruído, com sangue e às vezes monstro), abandonada (janelas
 * quebradas, portas arrombadas, entulho) ou só escura; os andares de cima ficam só com as luzes fracas/piscando.
 */
function haunt(ents, built, o, R) {
  const rooms = findRooms(ents).filter(r => built.some(b => b.res.groupId === r.groupId));
  if (!rooms.length) return;
  const fate = new Map();
  for (const b of R.shuffle(built.map(x => x.res.groupId))) fate.set(b, R.chance(0.35) ? 'ruin' : R.chance(0.55) ? 'abandoned' : 'dark');
  const pick = f => rooms.filter(r => fate.get(r.groupId) === f && r.L === 0);
  applyDecor(ents, decorate(ents, pick('ruin'), { dirt: true, destruction: true, blood: !o.pripyat, monsters: true, monsterChance: 0.2, darker: true, intensity: 0.55, seed: `${o.seed}-terror` }));
  applyDecor(ents, decorate(ents, pick('abandoned'), { dirt: false, destruction: true, blood: false, monsters: false, darker: true, intensity: 0.3, seed: `${o.seed}-ruina` }));
  applyDecor(ents, decorate(ents, rooms.filter(r => fate.get(r.groupId) === 'dark' || r.L > 0), { darker: true, intensity: 0.7, seed: `${o.seed}-escuro` }));
  // NPCs comuns somem dos estabelecimentos abandonados; quem fica é estranho
  for (const e of ents) if (e.kind === 'token' && e.npc && e.groupId && fate.has(e.groupId) && !e.corpse && !e.hscene && !e.hact) { // V7 (T): corpos/cenas ficam
    if (R.chance(0.6)) e._drop = true;
    else { e.name = R.pick(['Sobrevivente', 'Vulto', 'Figura estranha', 'Morador(a) assustado(a)', o.style === 'medieval' ? 'Louco(a) da vila' : 'Mendigo(a)']); e.disposition = R.chance(0.3) ? 'hostile' : 'neutral'; delete e.shop; }
  }
  for (let i = ents.length - 1; i >= 0; i--) if (ents[i]._drop) ents.splice(i, 1);
}

/** Cemitério: grade de ferro, lápides, covas abertas, mausoléu, árvores mortas, velas, coveiro. */
function cemetery(ents, ops, R, rect, o, F) {
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2, w = rect.x1 - rect.x0, d = rect.z1 - rect.z0;
  ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(cx), r3(rect.z0 + 1)], [r3(cx), r3(rect.z1 - 1)]], radius: 1.1, strength: 1 });
  const gate = (x, z) => Math.abs(x - cx) < 2 && (Math.abs(z - rect.z1) < 1 || Math.abs(z - rect.z0) < 1);
  fenceLine(ents, rect.x0, rect.z0, rect.x1, rect.z0, 'iron', 1.7, gate); fenceLine(ents, rect.x1, rect.z0, rect.x1, rect.z1, 'iron', 1.7);
  fenceLine(ents, rect.x1, rect.z1, rect.x0, rect.z1, 'iron', 1.7, gate); fenceLine(ents, rect.x0, rect.z1, rect.x0, rect.z0, 'iron', 1.7);
  const busy = [{ x0: cx - 1.8, x1: cx + 1.8, z0: rect.z0, z1: rect.z1 }];
  // mausoléu (pequeno, de pedra, com sarcófago e velas)
  const mx = rect.x0 + 5.5, mz = rect.z0 + 6;
  const m = generateHouse({ style: 'medieval', material: 'stone', width: 6, depth: 7.5, floors: 1, roof: 'gable', origin: [r3(mx), r3(mz)], rotation: 0, seed: `${o.seed}-mausoleu`, furnish: false, interiorWalls: false });
  ents.push(...m.entities);
  busy.push({ x0: mx - 4, x1: mx + 4, z0: mz - 5, z1: mz + 6 });
  const mb = new Builder({ groupId: m.groupId, origin: [mx, mz] });
  mb.ents = ents;
  mb.item('sarcophagus', 0, 0.02, -1, 0, {});
  for (const sx of [-1, 1]) { mb.item('candelabra', sx * 1.8, 0.02, -2.6, 0, {}); if (o.lights !== false) mb.light(sx * 1.8, 1.3, -2.6, { kelvin: 1800, intensity: 2.2, distance: 5, animation: 'flicker', name: 'Velas' }); }
  // fileiras de túmulos
  for (let x = rect.x0 + 2.2; x < rect.x1 - 1.5; x += 2.3) for (let z = rect.z0 + 2.5; z < rect.z1 - 1.5; z += 3) {
    if (!R.chance(0.78)) continue;
    const id = R.pick(['tombstone', 'tombstone', 'tombstone-cross', 'cross-wood']), rot = Math.PI + R.range(-0.15, 0.15);
    const b = itemBox(id, x, z, rot, 0.15);
    if (busy.some(q => overlap(b, q))) continue;
    busy.push(b);
    item(ents, id, x, 0, z, rot, {});
    if (R.chance(0.08)) { const gb = itemBox('grave-dirt', x, z + 1.3, 0, 0.05); if (!busy.some(q => overlap(gb, q))) { busy.push(gb); item(ents, 'grave-dirt', x, 0, z + 1.3, 0, { name: 'Cova aberta' }); } }
  }
  for (let k = 0; k < Math.round(w * d / 140); k++) { const x = R.range(rect.x0 + 2, rect.x1 - 2), z = R.range(rect.z0 + 2, rect.z1 - 2); if (busy.some(q => overlap({ x0: x - 1, x1: x + 1, z0: z - 1, z1: z + 1 }, q))) continue; busy.push({ x0: x - 1, x1: x + 1, z0: z - 1, z1: z + 1 }); tree(ents, R, x, z, 'dead', 'autumn'); }
  if (o.lights !== false) for (let k = 0; k < 4; k++) { const x = R.range(rect.x0 + 3, rect.x1 - 3), z = R.range(rect.z0 + 3, rect.z1 - 3); if (busy.some(q => overlap({ x0: x - 0.4, x1: x + 0.4, z0: z - 0.4, z1: z + 0.4 }, q))) continue; item(ents, 'candle', x, 0, z, 0, {}); light(ents, x, 0.5, z, { kelvin: 1800, intensity: 1.4, distance: 4, animation: 'flicker', name: 'Vela' }); }
  // coveiro
  F.add(cx + 2.4, 0, rect.z1 - 3, { role: 'gravedigger', name: R.pick(['Coveiro Bento', 'Coveiro Jeremias', 'Velho Anselmo']), show: true, facing: -Math.PI / 2 });
  ents.push(createEntity('note', { name: 'Cemitério', title: 'Cemitério', text: 'Lápides tortas, covas recém-abertas e um mausoléu de pedra com a porta entreaberta.', icon: '🪦', position: [r3(cx), 0, r3(rect.z1 - 1)], hidden: true, level: 0 }));
}

/** Catacumbas / masmorra: uma masmorra pequena (genDungeon) cercada por muro de pedra, com a entrada marcada. */
function catacombs(ents, ops, R, rect, o) {
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  let dun = null;
  try { dun = generateMap('dungeon', { size: 'small', seed: `${o.seed}-catacumbas`, material: o.style === 'medieval' ? 'stone' : 'brick', furnish: o.furnish !== false, lights: o.lights !== false, traps: true }); } catch (err) { console.warn('[cidade] catacumbas', err); }
  if (!dun) return;
  // centraliza a masmorra na quadra; se não couber, reduz (só as salas que cabem)
  const list = dun.entities.filter(e => e.kind !== 'terrain');
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const e of list) for (const p of [e.position && [e.position[0], e.position[2]], e.a, e.b].filter(Boolean)) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]); }
  const dx = cx - (minX + maxX) / 2, dz = cz - (minZ + maxZ) / 2;
  const half = { x: (rect.x1 - rect.x0) / 2 - 1, z: (rect.z1 - rect.z0) / 2 - 1 };
  const keep = list.filter(e => { const p = e.position ? [e.position[0] + dx, e.position[2] + dz] : [(e.a[0] + e.b[0]) / 2 + dx, (e.a[1] + e.b[1]) / 2 + dz]; return Math.abs(p[0] - cx) < half.x && Math.abs(p[1] - cz) < half.z; });
  for (const e of keep) {
    if (e.position) e.position = [r3(e.position[0] + dx), e.position[1], r3(e.position[2] + dz)];
    if (e.a) e.a = [r3(e.a[0] + dx), r3(e.a[1] + dz)];
    if (e.b) e.b = [r3(e.b[0] + dx), r3(e.b[1] + dz)];
    if (e.target) e.target = [r3(e.target[0] + dx), e.target[1], r3(e.target[2] + dz)];
    if (e.kind === 'note') e.title = 'Catacumbas — ' + (e.title || '');
  }
  ents.push(...keep);
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [[r3(rect.x0 + 2), r3(cz)], [r3(rect.x1 - 2), r3(cz)]], radius: Math.max(2, (rect.z1 - rect.z0) / 2 - 1), strength: 1 });
  fenceLine(ents, rect.x0, rect.z0, rect.x1, rect.z0, 'stone', 1.4); fenceLine(ents, rect.x1, rect.z0, rect.x1, rect.z1, 'stone', 1.4);
  fenceLine(ents, rect.x1, rect.z1, rect.x0, rect.z1, 'stone', 1.4, (x) => Math.abs(x - cx) < 2); fenceLine(ents, rect.x0, rect.z1, rect.x0, rect.z0, 'stone', 1.4);
  ents.push(createEntity('note', { name: 'Catacumbas', title: o.style === 'medieval' ? 'Catacumbas da vila' : 'Túneis sob a cidade', text: 'Escadas de pedra descem até corredores úmidos, ossos nas paredes e portas trancadas. Algo se arrasta lá embaixo.', icon: '💀', position: [r3(cx), 0, r3(rect.z1 - 1)], hidden: false, level: 0 }));
}

// ------------------------------------------------------------------ VILA (medieval)
/** Estradas da vila por formato: lista de polilinhas [[x,z]…] + praça (centro) + rio opcional. */
function villageRoads(layout, half, R) {
  const wig = pts => pts.map(([x, z], k) => (k === 0 || k === pts.length - 1 ? [x, z] : [r3(x + R.range(-2.2, 2.2)), r3(z + R.range(-2.2, 2.2))]));
  const line = (a, b, n = 8) => Array.from({ length: n + 1 }, (_, k) => [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  const E = half - 4;
  const roads = [];
  let river = null, plaza = [0, 0], wall = false;
  if (layout === 'linear') {
    const pts = []; for (let k = 0; k <= 12; k++) pts.push([r3(-E + k * 2 * E / 12), r3(Math.sin(k * 0.55) * half * 0.12)]);
    roads.push(pts);
    for (let k = 0; k < 3; k++) { const p = pts[R.int(3, 9)]; roads.push(wig(line(p, [p[0] + R.range(-8, 8), (k % 2 ? 1 : -1) * E * 0.75], 5))); }
    plaza = pts[6];
  } else if (layout === 'ring') {
    const r = half * 0.36;
    roads.push(circlePts(0, 0, r, 20));
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + R.range(-0.2, 0.2); roads.push(wig(line([Math.cos(a) * r, Math.sin(a) * r], [Math.cos(a) * E, Math.sin(a) * E], 5))); }
  } else if (layout === 'river') {
    const rz = R.range(-half * 0.25, half * 0.25);
    river = []; for (let k = 0; k <= 10; k++) river.push([r3(-half - 6 + k * (2 * half + 12) / 10), r3(rz + Math.sin(k * 0.8) * 3)]);
    roads.push(wig(line([-E, rz - 12], [E, rz - 12], 8)), wig(line([-E, rz + 12], [E, rz + 12], 8)), line([R.range(-8, 8), -E], [R.range(-8, 8), E], 10));
    plaza = [roads[2][2][0], rz - 20];
  } else if (layout === 'scattered') {
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + R.range(-0.3, 0.3); roads.push(wig(line([0, 0], [Math.cos(a) * E, Math.sin(a) * E], 6))); }
  } else {
    roads.push(wig(line([-E, 0], [E, 0], 8)), wig(line([0, -E], [0, E], 8)));
    if (layout === 'walled') wall = true;
  }
  return { roads, river, plaza, wall };
}

function genVillageV5(o, R) {
  o = { ...o };
  const horror = !!o.horror;
  const si = SIZE_I[o.size] ?? 1;
  o.style = 'medieval';
  o.bsize = si === 2 ? 'medium' : 'small';
  const layout = VILLAGE_LAYOUTS.some(l => l[0] === o.layout) ? o.layout : pickLayout(VILLAGE_LAYOUTS, `${o.seed}-vila`);
  const counts = planCounts(o, AUTO_VILLAGE);
  if (horror) { counts.church = Math.max(1, counts.church); counts.hospital = Math.max(counts.hospital, 1); }
  const items = [];
  for (const [kind, n] of Object.entries(counts)) if (kind !== 'park') for (let k = 0; k < n; k++) items.push(makeItem(kind, o, R, k));
  items.sort((a, b) => (b.W + (b.extW || 0)) * b.D - (a.W + (a.extW || 0)) * a.D);
  const area = items.reduce((s, it) => s + (it.W + (it.extW || 0) + 6) * (it.D + 6), 0) + counts.park * 500 + (horror ? 3400 : 0);
  let size = Math.max([80, 110, 150][si], Math.ceil(Math.sqrt(area / 0.3) / 10) * 10);
  let half = size / 2;
  let net, placed, plazaR = 10;
  // V7-Y (1): relevo das vilas (colinas e morros; "plano" = como era). Estradas e rio seguem o perfil do terreno
  // (o rio fica num vale plano, no nível 0); casas, igreja e praça ficam em platôs. V8 W2-C (3): a vila de terror
  // também tem relevo (mesmas colinas da vila comum; antes era plana).
  const amp = RELIEF_AMP[o.relief] ?? RELIEF_AMP.hills;
  let rel = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    net = villageRoads(layout, half, R);
    rel = amp > 0 ? makeRelief({ seed: `${o.seed}-relevo`, amp }) : null;
    if (rel) {
      for (const rd of net.roads) rel.addPath(rd, 1.9, 1.2);
      if (net.river) rel.addPath(net.river, 5, 5, 0);
      const pl = { x0: net.plaza[0] - 12, x1: net.plaza[0] + 12, z0: net.plaza[1] - 12, z1: net.plaza[1] + 12 };
      rel.addPad(pl, rel.probe(pl).mean, 6);
    }
    placed = [];
    const used = [{ x0: net.plaza[0] - plazaR, x1: net.plaza[0] + plazaR, z0: net.plaza[1] - plazaR, z1: net.plaza[1] + plazaR }];
    const roadDist = (x, z) => Math.min(...net.roads.map(rd => distToPoly(x, z, rd)));
    const riverDist = (x, z) => (net.river ? distToPoly(x, z, net.river) : Infinity);
    let fail = 0;
    for (const it of items) {
      const K = CITY_KINDS[it.kind];
      let ok = null;
      for (let k = 0; k < 500 && !ok; k++) {
        const road = R.pick(net.roads);
        const t = R.range(0.04, 0.96);
        const idx = Math.min(road.length - 2, Math.floor(t * (road.length - 1)));
        const [ax, az] = road[idx], [bx, bz] = road[idx + 1];
        const f = t * (road.length - 1) - idx;
        const px = ax + (bx - ax) * f, pz = az + (bz - az) * f;
        // comércio perto da praça, casas mais longe
        const dc = Math.hypot(px - net.plaza[0], pz - net.plaza[1]);
        if (!K.house && dc > half * (0.55 + k / 900)) continue;
        if (K.house && dc < half * 0.15 && k < 300) continue;
        const horiz = Math.abs(bx - ax) > Math.abs(bz - az);
        const sideS = R.chance(0.5) ? 1 : -1;
        const W = it.W + (it.extW || 0), D = it.D;
        const off = 2.4 + D / 2 + (K.house ? 1.5 : 0.8);
        const cx = horiz ? px : px + sideS * off, cz = horiz ? pz + sideS * off : pz;
        const rot = horiz ? (sideS > 0 ? 180 : 0) : (sideS > 0 ? 270 : 90);
        const hw = (horiz ? W : D) / 2, hd = (horiz ? D : W) / 2;
        const rect = { x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd };
        const pad = K.house ? 2.4 : 1.6;
        const g = { x0: rect.x0 - pad, x1: rect.x1 + pad, z0: rect.z0 - pad, z1: rect.z1 + pad };
        if (Math.abs(cx) + hw > half - 3 || Math.abs(cz) + hd > half - 3) continue;
        if (used.some(u => overlap(g, u))) continue;
        if (roadDist(cx, cz) < Math.min(hw, hd) + 1.6) continue;
        if (riverDist(cx, cz) < Math.max(hw, hd) + 6) continue;
        // V7-Y (1): o prédio fica num platô; só onde o chão não é muito inclinado
        const yp = rel ? rel.probe(g) : null;
        if (yp && yp.hi - yp.lo > (K.house ? 2.2 : 2.6)) continue;
        ok = { cx, cz, rot, rect, side: horiz ? (sideS > 0 ? 'N' : 'S') : (sideS > 0 ? 'W' : 'E'), yh: yp ? r3(yp.mean) : 0 };
        used.push(g);
        if (rel) rel.addPad(rect, ok.yh, 2, true);
      }
      if (!ok) { fail++; continue; }
      placed.push({ it, ...ok, blk: { inner: { x0: ok.rect.x0 - 6, x1: ok.rect.x1 + 6, z0: ok.rect.z0 - 6, z1: ok.rect.z1 + 6 }, used: [] } });
    }
    // praças extras e áreas especiais (cemitério, catacumbas, lugares macabros) em espaços livres
    net.used = used;
    if (!fail) break;
    size += 20; half = size / 2;
  }
  // ---------------------------------------------------------------- entidades
  const ops = [{ op: 'fill', layer: 'grass' }];
  const ents = [terrainEntity(size + 20, ops, { density: horror ? 6 : 5, height: horror ? 0.45 : 0.35, ...(horror ? { color: '#5b6b3a' } : {}) })];
  const F = new Folk(o, R, ents);
  for (const rd of net.roads) ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: rd.map(p => p.map(r3)), radius: 1.9, strength: 1 });
  // praça central: calçamento, poço, barracas da feira com feirantes, gente
  const [px, pz] = net.plaza;
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: circlePts(px, pz, 4.5, 16), radius: 3.2, strength: 1 });
  item(ents, horror ? 'well' : 'well', px, 0, pz, 0, { name: horror ? 'Poço dos ossos' : 'Poço' });
  if (horror) { item(ents, 'skull-pile', px + 1.6, 0, pz + 0.4, 0, {}); item(ents, 'bones', px - 1.4, 0, pz - 1, 0.6, {}); }
  F.phaseMax = Math.round(F.max * 0.3);
  const stalls = horror ? 2 : [2, 3, 5][si];
  const fair = [];
  for (let k = 0; k < stalls; k++) {
    const a = k / stalls * Math.PI * 2 + 0.6, x = px + Math.cos(a) * 7.5, z = pz + Math.sin(a) * 7.5, rot = -a - Math.PI / 2;
    const goods = R.pick([['Frutas e verduras', '🍎'], ['Pães e queijos', '🧀'], ['Tecidos', '🧵'], ['Ferramentas', '🔨'], ['Ervas e poções', '🌿'], ['Peixe fresco', '🐟']]);
    // V7 W3 (16): uma barraca em cada duas (índice ímpar, fora do castelo de horror) é tenda listrada (market-tent) com a
    // mesma loja de balcão: sem entidade a mais e sem sorteio extra (o RNG da praça continua igual). Só muda a aparência.
    const tentGoods = horror ? null : TENT_GOODS[goods[0]];
    const isTent = !!tentGoods && k % 2 === 1;
    const shop = { kind: 'general', name: `${isTent ? 'Tenda' : 'Barraca'} de ${goods[0].toLowerCase()}`, style: 'medieval', items: stallGoods(goods[0]) };
    const st = isTent
      ? item(ents, 'market-tent', x, 0, z, rot, { name: `Tenda: ${goods[0]}`, params: { goods: tentGoods, color: TENT_COLORS[k % TENT_COLORS.length], tiers: 1 }, extra: { interact: { type: 'shop', state: 'closed', shop } } })
      : item(ents, 'market-stall', x, 0, z, rot, { name: `Barraca: ${goods[0]}`, params: stallParamsAt(x, z, 'medieval', goods[0]), extra: horror ? {} : { interact: { type: 'shop', state: 'closed', shop } } });
    if (horror) continue;
    // feirante atrás da barraca e freguês na frente (tenda: atrás do balcão, como as tendas da praça do mercado)
    const fx = Math.sin(rot), fz = Math.cos(rot), back = isTent ? 0.2 : 1.3;
    const v = F.add(x - fx * back, 0, z - fz * back, { role: 'vendor', name: `${F.first(R.chance(0.5))} (feirante)`, show: true, facing: Math.atan2(fz, fx), force: isTent, extra: { shop: st.interact?.shop } });
    const c = R.chance(0.7) ? F.add(x + fx * 1.4, 0, z + fz * 1.4, { role: 'customer', name: `${F.first(R.chance(0.5))} (freguês)` }) : null;
    if (v && c) F.talk([v, c]);
    fair.push(st);
    // W4 (estabelecimentos): mercadoria solta coerente com o que a barraca vende, atrás e ao lado (UMA malha cada; sem sorteio: o RNG da
    // vila não muda). Só no estilo comum (o castelo de horror fica como está).
    if (!horror) {
      const sx = Math.cos(rot), sz = -Math.sin(rot), kinds = FAIR_CLUTTER[goods[0]] || ['crates', 'barrels'], bk = isTent ? 2.2 : 2.4, sd = isTent ? 2.4 : 2.1;
      item(ents, 'market-clutter', x - fx * bk, 0, z - fz * bk, rot, { name: FAIR_CLUTTER_NAME[kinds[0]], params: { kind: kinds[0], seed: k % 4 } });
      item(ents, 'market-clutter', x + sx * sd - fx * 0.3, 0, z + sz * sd - fz * 0.3, rot, { name: FAIR_CLUTTER_NAME[kinds[1]], params: { kind: kinds[1], seed: (k + 1) % 4 } });
    }
  }
  // rio com ponte
  if (net.river) {
    ents.push(createEntity('water', { name: 'Rio', position: [0, 0.15, 0], size: [0, 0], path: net.river, width: 7, depth: 2, flowSpeed: 0.7, waterKind: 'river', shallowColor: horror ? '#3d4a2a' : '#4a9a8e', deepColor: horror ? '#0e140a' : '#0f3536', floorColor: '#6f6448', waveHeight: 0.03, waveSpeed: 1, foam: true, opacity: 0.9 }));
    ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: net.river, radius: 5, strength: 1 });
    ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: net.river, radius: 4.4, strength: 1 });
    const cross = net.roads[2];
    if (cross) {
      const bx = cross[Math.floor(cross.length / 2)][0];
      const zr = riverZAt(net.river, bx);
      ents.push(createEntity('prop', { name: 'Ponte', primitive: 'water:bridge', position: [r3(bx), 0, r3(zr)], rotation: [0, r3(Math.PI / 2), 0], params: { length: 13, width: 3.4, pier: false, rails: true }, collider: 'none', surface: 'wood', locked: true, noCompanions: true }));
    }
  }
  // construções
  const built = [];
  for (const p of placed) {
    const res = buildItem(p.it, o, [r3(p.cx), r3(p.cz)], p.rot, p.yh ?? 0);
    if (!res) continue;
    if (res.size && (Math.abs(res.size[0] - p.it.W) > 0.01 || Math.abs(res.size[1] - p.it.D) > 0.01)) console.warn('[vila] tamanho diferente do previsto', p.it.kind, res.size, [p.it.W, p.it.D]);
    ents.push(...res.entities);
    built.push({ ...p, res, baseY: p.yh ?? 0 });
  }
  if (horror) haunt(ents, built, o, R);
  const yardUsed = net.used || [];
  for (const p of built) if (CITY_KINDS[p.it.kind].house) villageYard(ents, p, o, R, yardUsed);
  // espaços livres: praças, cemitério, catacumbas e lugares macabros
  const used = net.used || [];
  const roadDist = (x, z) => Math.min(...net.roads.map(rd => distToPoly(x, z, rd)));
  const findArea = (w, d, near = null) => {
    for (let k = 0; k < 400; k++) {
      const x = near ? near[0] + R.range(-half * 0.6, half * 0.6) : R.range(-half + w / 2 + 3, half - w / 2 - 3), z = near ? near[1] + R.range(-half * 0.6, half * 0.6) : R.range(-half + d / 2 + 3, half - d / 2 - 3);
      const r = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
      if (r.x0 < -half + 2 || r.x1 > half - 2 || r.z0 < -half + 2 || r.z1 > half - 2) continue;
      if (used.some(u => overlap(r, u))) continue;
      if (net.roads.some(rd => rd.some(([qx, qz]) => qx > r.x0 - 2 && qx < r.x1 + 2 && qz > r.z0 - 2 && qz < r.z1 + 2)) || roadDist(x, z) < Math.min(w, d) / 2 + 1.5) continue;
      if (net.river && distToPoly(x, z, net.river) < Math.max(w, d) / 2 + 5) continue;
      used.push(r);
      return r;
    }
    return null;
  };
  for (let k = 0; k < counts.park; k++) { const r = findArea(22, 18), yp = r && rel ? rel.probe(r) : null; if (yp && yp.hi - yp.lo < 3.5) rel.addPad(r, yp.mean, 3); if (r && (!yp || yp.hi - yp.lo < 3.5)) buildPark(r, ents, ops, R, F, { medieval: true, lights: o.lights, horror, season: o.season, lake: !horror }); }
  const special = []; // V7 (T): áreas ao ar livre para cenas/monstros
  if (horror) {
    const c = findArea(26, 22); if (c) { cemetery(ents, ops, R, c, o, F); special.push({ type: 'cemetery', rect: c }); }
    // V8 W2-C (3): as catacumbas são construídas no nível 0; o relevo não pode enterrá-las: platô plano sob a masmorra
    const d = findArea(32, 32); if (d) { if (rel) rel.addPad(d, 0, 2, true); catacombs(ents, ops, R, d, o); }
    for (const kind of ['ritual', 'hanging', 'massgrave', 'gallows']) { const r = findArea(12, 12); if (r) { macabre(ents, ops, R, r, kind, o, F); special.push({ type: kind, rect: { x0: r.x0 + 2, x1: r.x1 - 2, z0: r.z0 + 2, z1: r.z1 - 2 } }); } }
  }
  // muro (vila murada) com portões nas estradas
  if (net.wall) {
    const W = half - 2;
    const gate = (x, z) => net.roads.some(rd => distToPoly(x, z, rd) < 3.2);
    fenceLine(ents, -W, -W, W, -W, 'stone', 2.4, gate); fenceLine(ents, W, -W, W, W, 'stone', 2.4, gate); fenceLine(ents, W, W, -W, W, 'stone', 2.4, gate); fenceLine(ents, -W, W, -W, -W, 'stone', 2.4, gate);
    for (const [x, z] of [[-W, -W], [W, -W], [W, W], [-W, W]]) item(ents, 'pillar-stone', x + Math.sign(x) * 0.8, 0, z + Math.sign(z) * 0.8, 0, { name: 'Torre do muro' });
  }
  // carroças nas estradas e árvores fora das construções
  for (let k = 0; k < (horror ? 1 : [1, 2, 3][si]); k++) {
    const rd = R.pick(net.roads), q = rd[R.int(1, rd.length - 2)], x = q[0] + 3, z = q[1] + 3, rot = R.range(0, 6.28);
    const b = itemBox('veh:cart', x, z, rot, 0.4);
    if (used.some(u => overlap(b, u))) continue;
    used.push(b);
    ents.push(vehicleAt({ kind: R.chance(0.25) && !horror ? 'carriage' : 'cart', color: null }, x, 0, z, rot));
  }
  const nTrees = Math.round(size * size / (horror ? 260 : 190));
  for (let k = 0, t = 0; k < nTrees && t < nTrees * 25; t++) {
    const x = R.range(-half + 2, half - 2), z = R.range(-half + 2, half - 2);
    if (roadDist(x, z) < 4 || used.some(u => overlap({ x0: x - 1.4, x1: x + 1.4, z0: z - 1.4, z1: z + 1.4 }, u))) continue;
    if (net.river && distToPoly(x, z, net.river) < 6) continue;
    used.push({ x0: x - 1.2, x1: x + 1.2, z0: z - 1.2, z1: z + 1.2 });
    tree(ents, R, x, z, horror ? R.pick(['dead', 'dead', 'pine']) : R.pick(['oak', 'birch', 'oak', 'pine']), horror ? 'autumn' : o.season);
    k++;
  }
  // aldeões na estrada (conversando) e gente nas construções
  if (!horror) for (let k = 0; k < [2, 4, 6][si] && !F.full; k++) {
    const rd = R.pick(net.roads), q = rd[R.int(1, rd.length - 2)], x = q[0] + R.range(-1, 1), z = q[1] + R.range(-1, 1);
    if (used.some(u => overlap({ x0: x - 1, x1: x + 1, z0: z - 1, z1: z + 1 }, u))) continue;
    F.talk([F.add(x - 0.5, 0, z, { role: 'villager' }), F.add(x + 0.5, 0, z, { role: 'villager' }), R.chance(0.3) ? F.add(x, 0, z + 0.9, { role: 'villager' }) : null]);
  }
  F.phaseMax = null;
  for (const p of R.shuffle(built).sort((a, b) => (CITY_KINDS[b.it.kind].house ? 1 : 0) - (CITY_KINDS[a.it.kind].house ? 1 : 0))) populate(p.it, p.res, F, p.yh ?? 0);
  // V7 (T): gente perturbada, cenas em loop, monstros, corpos e enforcados
  if (horror) horrorAfter({ ents, R, lib: LIB, si, built, special, o, era: F.era }, 'village');
  const B = size + 20;
  // V7-Y (1): o relevo vai para o terreno (tiles de altura; o splat vem das ops) e o que ficou ao nível do chão
  // (poço, barracas, carroças, árvores, gente da rua, quintais) assenta no morro; os prédios ficam no próprio platô
  if (rel) {
    const T = reliefTiles(ents[0].size, ents[0].res, ents[0].center, rel.at);
    ents[0].maxHeight = T.maxHeight;
    ents[0].tiles = T.tiles;
    // altura de cada prédio (groupId → platô): cerca e quintal dele ficam relativos ao platô, não ao chão
    const yhOf = new Map();
    for (const p of built) if (p.res?.groupId) yhOf.set(p.res.groupId, p.yh ?? 0);
    // V8 W2-C (3): o mausoléu do cemitério é uma casa (casa-*) fora de yhOf: é feito no nível 0 e sem platô, então as
    // paredes térreas ficam no ar ou enterradas, e porta e janelas ficam em 0. Cada parede, porta e janela assenta no
    // terreno do próprio ponto médio (não no mínimo), para ficar sobre a parede que a hospeda.
    for (const e of ents) {
      if (!['wall', 'door', 'window'].includes(e.kind) || !e.a || !e.b || !e.groupId || !e.groupId.startsWith('casa-') || yhOf.has(e.groupId) || (e.bottom || 0) > 0.6) continue;
      e.bottom = r3(rel.at((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2));
    }
    for (const e of ents) {
      if (e.kind === 'terrain' || e.kind === 'water' || !e.position) continue;
      const [x, , z] = e.position;
      if (rel.inSolid(x, z)) continue; // dentro do prédio: já tem a altura do platô
      // presa na fachada (tocha, luminária, porta): acompanha a altura do prédio
      if (rel.nearSolid(x, z, 0.5)) continue;
      const gy = rel.at(x, z);
      const gid = e.groupId && yhOf.has(e.groupId) ? yhOf.get(e.groupId) : null;
      e.position[1] = r3(gid !== null ? gy + (e.position[1] - gid) : gy + e.position[1]);
    }
  }
  return {
    entities: ents,
    scene: {
      name: horror ? 'Vila assombrada' : 'Vila',
      environment: horror
        ? { vista: 'forest', sky: true, skyPreset: 'night', timeOfDay: 23.5, ambient: 0.65, fog: { enabled: true, color: '#5c6470', density: 0.03, height: 2.2, falloff: 0.7, noise: 0.8 } }
        : { vista: 'hills', sky: true, skyPreset: 'day', timeOfDay: 11, ambient: 1, fog: { enabled: false } },
      vision: { fogOfWar: true, globalLight: !horror },
      weather: horror ? { type: 'groundfog', intensity: 0.65 } : { type: 'none', intensity: 0.5 },
      background: { color: horror ? '#22251f' : '#4a6b34' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -B / 2, minZ: -B / 2, size: B },
      ...(horror ? { mood: 'horror', grade: { filter: 'horror' } } : {}),
    },
    city: { layout, counts, placed: placed.length, wanted: items.length, npcs: F.n, size, buildings: built.map(b => ({ kind: b.it.kind, title: b.res.title || null, groupId: b.res.groupId, x: r3(b.cx), z: r3(b.cz) })) },
  };
}

/** z do rio (polilinha em x crescente) na posição x. */
function riverZAt(river, x) {
  for (let i = 1; i < river.length; i++) {
    const [ax, az] = river[i - 1], [bx, bz] = river[i];
    if (x >= ax && x <= bx) return az + (bz - az) * ((x - ax) / ((bx - ax) || 1));
  }
  return river[river.length >> 1][1];
}

/** Mercadorias de barraca da feira (itens simples com preço). */
function stallGoods(kind) {
  const it = (id, name, icon, price, spawn) => ({ id, name, icon, price, category: 'Feira', ...(spawn ? { spawn } : {}) });
  if (/Frutas/.test(kind)) return [it('maca', 'Maçãs (3)', '🍎', 2, 'food-fruit'), it('pao', 'Pão rústico', '🍞', 1, 'food-bread')];
  if (/Pães/.test(kind)) return [it('pao', 'Pão rústico', '🍞', 1, 'food-bread'), it('queijo', 'Queijo', '🧀', 3), it('bolo', 'Bolo de mel', '🍰', 4, 'food-cake')];
  if (/Peixe/.test(kind)) return [it('peixe', 'Peixe fresco', '🐟', 3), it('sopa', 'Sopa de peixe', '🍲', 2, 'food-soup')];
  if (/Ervas/.test(kind)) return [it('erva', 'Erva curativa', '🌿', 5), it('pocao', 'Poção simples', '🧪', 12)];
  if (/Tecidos/.test(kind)) return [it('capa', 'Capa de lã', '🧥', 8), it('linho', 'Rolo de linho', '🧵', 4)];
  return [it('martelo', 'Martelo', '🔨', 6), it('corda', 'Corda (10 m)', '🪢', 3), it('tocha', 'Tocha', '🔥', 1)];
}

/** Quintal da casa da vila (atrás dela): barris, feno, caixotes e cerca; no terror, entulho e ossos. */
function villageYard(ents, p, o, R, used) {
  const { rect, side } = p;
  const backZ = side === 'N' ? rect.z1 + 2 : side === 'S' ? rect.z0 - 2 : null, backX = side === 'W' ? rect.x1 + 2 : side === 'E' ? rect.x0 - 2 : null;
  const put = (id, x, z, rot) => { const b = itemBox(id, x, z, rot, 0.15); if (used.some(u => overlap(b, u))) return false; used.push(b); item(ents, id, x, 0, z, rot, {}); return true; };
  if (o.horror) { if (R.chance(0.5)) put(R.pick(['debris', 'bones', 'broken-furniture']), backX ?? (rect.x0 + rect.x1) / 2, backZ ?? (rect.z0 + rect.z1) / 2, R.range(0, 6.28)); return; }
  if (R.chance(0.55)) {
    const fb = backZ != null ? { x0: rect.x0, x1: rect.x1, z0: backZ + (side === 'N' ? 1.3 : -1.7), z1: backZ + (side === 'N' ? 1.7 : -1.3) } : { x0: backX + (side === 'W' ? 1.3 : -1.7), x1: backX + (side === 'W' ? 1.7 : -1.3), z0: rect.z0, z1: rect.z1 };
    if (!used.some(u => overlap(fb, u))) {
      used.push(fb);
      if (backZ != null) fenceLine(ents, rect.x0, (fb.z0 + fb.z1) / 2, rect.x1, (fb.z0 + fb.z1) / 2, R.pick(['wood', 'picket']), 1.1);
      else fenceLine(ents, (fb.x0 + fb.x1) / 2, rect.z0, (fb.x0 + fb.x1) / 2, rect.z1, R.pick(['wood', 'picket']), 1.1);
    }
  }
  for (let k = 0; k < R.int(1, 2); k++) {
    const id = R.pick(['barrel-wine', 'hay-bale', 'crate-wood', 'sack']);
    const x = backX ?? R.range(rect.x0 + 0.8, rect.x1 - 0.8), z = backZ ?? R.range(rect.z0 + 0.8, rect.z1 - 0.8);
    put(id, x, z, R.range(-0.4, 0.4));
  }
}

/** Lugares macabros da vila de terror: círculo ritual, árvore dos enforcados, vala comum, forca/tortura. */
function macabre(ents, ops, R, rect, kind, o, F) {
  const cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2;
  ops.push({ op: 'stroke', layer: 'dirt', mode: 'paint', points: [[r3(cx), r3(cz)]], radius: 4.5, strength: 1 });
  const note = (title, text, icon) => ents.push(createEntity('note', { name: title, title, text, icon, position: [r3(cx), 0, r3(cz + 3.5)], hidden: true, level: 0 }));
  if (kind === 'ritual') {
    item(ents, 'ritual-circle', cx, 0.01, cz, 0, {}); item(ents, 'occult-symbol', cx, 0.012, cz, R.range(0, 6.28), {});
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; item(ents, 'candles-ritual', cx + Math.cos(a) * 2.3, 0, cz + Math.sin(a) * 2.3, a, {}); }
    item(ents, 'altar', cx, 0, cz - 3.2, 0, { name: 'Altar de pedra' }); item(ents, 'skull-pile', cx + 1.4, 0, cz - 3.4, 0, {}); item(ents, 'blood-pool', cx, 0.01, cz - 1.8, 0, {});
    if (o.lights !== false) light(ents, cx, 0.8, cz, { color: '#ff3a20', intensity: 3, distance: 9, animation: 'flicker', animStrength: 0.7, name: 'Velas do ritual' });
    const cult = [];
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + 0.5; cult.push(F.add(cx + Math.cos(a) * 3.4, 0, cz + Math.sin(a) * 3.4, { role: 'cultist', name: 'Encapuzado', disposition: 'hostile', show: true, facing: Math.atan2(-Math.sin(a), -Math.cos(a)) })); }
    for (const c of cult.filter(Boolean)) c.hact = { k: 'ritual', t: 0, p: c.position.slice() }; // V7 (T, 22): em transe, não conversando
    note('Círculo ritual', 'Símbolos pintados com sangue, velas pretas e um altar de pedra manchado. Cânticos baixos no escuro.', '🕯️');
  } else if (kind === 'hanging') {
    tree(ents, R, cx, cz, 'dead', 'autumn', { h: 8 });
    // V7 (T, 3): os enforcados são tokens de verdade (corpo com física pendurado no galho)
    for (let k = 0; k < 3; k++) { const a = k * 2.1, x = cx + Math.cos(a) * 1.8, z = cz + Math.sin(a) * 1.8; if (k === 2 && R.chance(0.5)) item(ents, 'cage-hanging', x, 0, z, a, {}); else ents.push(hangedToken(x, 0, z, 3.6, R, { by: k === 1 && R.chance(0.5) ? 'feet' : 'hang' })); }
    item(ents, 'chains-hanging', cx - 1.2, 0, cz + 1.4, 0, {}); item(ents, 'bones', cx + 0.6, 0, cz + 2.2, 0, {});
    note('Árvore dos enforcados', 'Cordas podres balançam nos galhos. Os corvos não vão embora.', '🌳');
  } else if (kind === 'massgrave') {
    for (let k = 0; k < 4; k++) item(ents, 'grave-dirt', cx - 3 + k * 2, 0, cz, 0, { name: 'Vala comum' });
    for (let k = 0; k < 3; k++) item(ents, R.pick(['body-bag', 'bones', 'skull-pile']), cx + R.range(-3, 3), 0, cz + R.range(1.6, 3), R.range(0, 6.28), {});
    // V7 (T): corpos ainda por enterrar e alguém cavando
    for (let k = 0; k < 2; k++) ents.push(corpseToken(cx - 2.5 + k * 3, 0, cz - 1.4, R, { style: R.pick(['back', 'prone']) }));
    const dg = F.add(cx + 3.6, 0, cz + 0.4, { role: 'gravedigger', name: 'Homem cavando', facing: Math.PI });
    if (dg) { dg.hact = { k: 'dig', t: 0, p: dg.position.slice() }; dg.hxTool = 'quarterstaff'; }
    item(ents, 'cross-wood', cx, 0, cz - 2.2, 0, {});
    note('Vala comum', 'Terra remexida, ossos aparecendo e o cheiro… ninguém fala sobre quem foi enterrado aqui.', '⚰️');
  } else {
    item(ents, 'torture-table', cx - 1.8, 0, cz, 0, {}); item(ents, 'iron-maiden', cx + 1.8, 0, cz - 0.6, Math.PI, {}); item(ents, 'cage', cx, 0, cz + 2.4, 0, {}); item(ents, 'brazier', cx, 0, cz - 2.4, 0, {});
    if (o.lights !== false) light(ents, cx, 1.2, cz - 2.4, { kelvin: 1700, intensity: 4, distance: 9, animation: 'flicker', name: 'Braseiro' });
    F.add(cx + 0.6, 0, cz - 1.2, { role: 'executioner', name: 'Carrasco', disposition: 'hostile', show: true });
    note('Praça da tortura', 'Instrumentos enferrujados, uma jaula e o braseiro ainda quente.', '⛓️');
  }
}

// V7 (T): peças da cidade para os ganchos dos mapas temáticos (build/horrorCity.js) — sem import circular
const LIB = { item, floor, light, tree, fenceLine, buildItem, makeItem, populate, fitInBlock, roomsOf, obstacles, freePoint };

// ------------------------------------------------------------------ registro
const CITY_DEF = { id: 'city', label: 'Cidade moderna', icon: '🏙️', desc: 'Bairros com hospital, escola, biblioteca, açougue, mercado, shopping, supermercado, restaurantes, lojas, casas, mansões, praças com lago e gente por toda parte', cat: 'mapa', layouts: CITY_LAYOUTS, counts: CITY_COUNTS };
const VILLAGE_DEF = { id: 'village', label: 'Vila', icon: '🏘️', desc: 'Vila medieval com praça e feira, taverna, açougue, empório, igreja, casas, casarões e aldeões — vários formatos', cat: 'mapa', layouts: VILLAGE_LAYOUTS, counts: VILLAGE_COUNTS };
registerMapType(CITY_DEF, (o, R) => applyTransit(genCityV5(o, R), o, { style: 'moderno' })); // V9: fora de genCityV5 (Tóquio, cyberpunk e cidade fantasma também a chamam)
registerMapType(VILLAGE_DEF, genVillageV5);
registerMapType({ id: 'horror-village', label: 'Vila assombrada', icon: '🏚️', desc: 'Vila inteira de terror: cemitério, igreja abandonada, catacumbas (masmorra), círculo ritual, árvore dos enforcados, vala comum e casas destruídas com sangue', cat: 'terror', layouts: VILLAGE_LAYOUTS, counts: VILLAGE_COUNTS }, (o, R) => genVillageV5({ ...o, horror: true }, R));
registerMapType({ id: 'horror-city', label: 'Cidade fantasma', icon: '🌆', desc: 'Cidade moderna abandonada: ruas com carros largados, prédios destruídos, hospital e igreja macabros, cemitério e túneis (masmorra) — com névoa e luzes falhando', cat: 'terror', layouts: CITY_LAYOUTS, counts: CITY_COUNTS }, (o, R) => genCityV5({ ...o, horror: true, powerOff: o.powerOff ?? false }, R));

export { genCityV5, genVillageV5, LIB as cityLib }; // V8 (H2): LIB para o gancho de terror da vila assombrada nova
// V5 (pacote X, pedido 7): peças reaproveitadas pelo gerador a partir do desenho do mestre (build/fromDrawing.js)
export { makeItem, buildItem, populate, Folk, buildPark, cemetery, catacombs, macabre, villageYard, storefront, haunt, lake, tree as cityTree, item as cityItem, floor as cityFloor, light as cityLight, fenceLine, stallGoods, KIDS };
