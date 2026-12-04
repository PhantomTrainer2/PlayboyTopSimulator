// V7 (item 45) — CAMPO DE GUERRA futurista genérico (tipo de mapa "Campo de guerra"). Dados puros (sem THREE),
// determinístico pela semente. Tudo original: tropas "Guarda Estelar", "Legião de Ferro" e "Cruzado Orbital", sem
// símbolos, nomes ou desenhos de nenhuma marca.
// O campo: terra revirada com crateras (rebaixadas no relevo, sem grama), duas linhas de trincheira com muretas de
// concreto (colisão nas duas bordas), barricadas e cavalos de frisa, torres de vigia, tendas de comando e enfermaria,
// veículos de transporte em cor de campanha, fogueiras com fumaça (emissores; nenhuma luz nova) e gente em atividade:
// soldados de guarda (club_guard), enfermeiros (clin_wait) e inimigos bestiais com aparência própria (FEATURES).
// Versões pequena (64 m), média (84 m) e grande (104 m). Desempenho: sem grama densa, sem luz fixa, props em conjunto.
import {
  registerMapType, r3, bySize, terrainEntity, Builder, Occupancy, addTrees, linkFire, PACK_FOOTPRINTS as PACK,
} from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { randomRecipe, applyOutfit, normalize } from '../characters/catalog.js';
import { warOrderSetId } from '../characters/warOrders.js'; // V8 W2 (H): conjuntos das ordens de guerra
import { WAR_CREATURE_PRESETS, warCreatureToken } from './warCreatures.js'; // W4 (guerra, item 45): monstros alienígenas
import { WAR_LAYOUTS } from '../characters/warFactions.js'; // V8 P-WAR (4.2): facções em conflito (seletor "Formato")
import { createArmies } from './warFactionsMap.js';
import './campAssets.js';   // torre de vigia, tendas, monte de saque
import './castleAssets.js'; // ameias, tenda de feira, alvos de treino
import './assetsFire.js';   // fogueira e fogo de barril
import './assetsSilent.js'; // cratera (estrada rompida), cerca de fita, monte de terra

/** Papel → conjunto de roupa de guerra (catalog.js, OUTFIT_SETS era 'guerra'). O inimigo tem receita própria. */
export const WAR_ROLE_SET = {
  soldier: 'soldado_guerra', sergeant: 'sargento_guerra', sniper: 'atirador_guerra', heavy: 'pesado_guerra',
  medic: 'medico_guerra', officer: 'oficial_guerra', beast: 'inimigo_bestial',
};
const NAMES = {
  soldier: ['Soldado Vance', 'Cabo Rhoa', 'Soldado Kade', 'Soldado Mira', 'Cabo Dorn', 'Soldado Ansel', 'Soldado Lio'],
  sergeant: ['Sargento Hale', 'Sargento Brisa', 'Sargento Oren'],
  sniper: ['Atiradora Ilse', 'Atirador Kell'],
  heavy: ['Pesado Gorm', 'Pesada Tamsin'],
  medic: ['Médica Yara', 'Médico Tobin', 'Enfermeira Sable'],
  officer: ['Oficial Ardan', 'Capitã Veyl'],
  beast: ['Criatura da Cratera', 'Bestial de Trincheira', 'Predador de Ferro', 'Engolidor do Vale'],
};
// roupas: papéis guardam 3 receitas por sexo (como medieval.js); o inimigo tem cor de pele e traços próprios
const _recipes = new Map();
const tokenSizeOf = r => { const H = r3(r.body.height * 1.25); return [r3(H * 0.72), H]; };
/** Receita do boneco para um papel de guerra (pool pequeno por papel/sexo: iguais compartilham o quadro pintado). */
export function warRoleRecipe(role, fem, k = 0, order = null) {
  const key = `${role}|${fem ? 'f' : 'm'}|${k % 3}${order ? '|' + order : ''}`;
  let r = _recipes.get(key);
  if (r) return r;
  const seed = 9100 + key.length * 977 + (k % 3) * 131 + (fem ? 17 : 0) + role.charCodeAt(0) * 7;
  r = JSON.parse(JSON.stringify(randomRecipe(seed, { era: 'guerra', base: fem ? 'fem' : 'masc' })));
  // V8 W2 (H): ordem (warOrders.js) troca o conjunto do papel; sem ordem, o conjunto padrão de sempre (inalterado)
  const orderRole = { soldier: 'soldier', sergeant: 'sergeant', heavy: 'heavy', officer: 'officer', sniper: 'soldier' }[role];
  const set = order && orderRole ? warOrderSetId(order, orderRole) : WAR_ROLE_SET[role];
  if (set) r = applyOutfit(r, set, { extras: true });
  r = JSON.parse(JSON.stringify(r));
  if (order === 'corrompida') r.feat = { ...(r.feat || {}), glow: '#b04dff' }; // V8 W2 (H): dissidência com brilho violeta nos olhos/placas
  r.name = '';
  if (role === 'beast') {
    // inimigo bestial: pele esverdeada, chifres pequenos, presas grandes, placas na pele e brilho nos olhos (só pintura)
    r.body.skin = ['#5f7f4a', '#6e6a3f', '#4d6b5a'][k % 3];
    r.feat = { ...r.feat, horns: 'small', tusks: 'big', pattern: 'plates', legs: 'human', glow: '#8dff5a' };
    r.body.height = +(1.9 + (k % 3) * 0.04).toFixed(2);
  }
  r = normalize(r);
  _recipes.set(key, r);
  return r;
}

/** Papel → animação de atividade parada (token.clinic.anim: characters/warAnims.js, clubAnims.js e clinicAnims.js). */
const ACT = { soldier: 'war_fire', sergeant: 'war_fire', sniper: 'war_fire', heavy: 'war_reload', officer: 'club_guard', medic: 'clin_wait', beast: 'club_guard' };

/** Gerador do campo. o: { size, seed, ... } · R: rng do mapa (pick/range/int/chance/shuffle). */
function genWar(o, R) {
  const size = bySize(o, [64, 84, 104]), half = size / 2;
  const scale = size / 84; // quantidades pelo tamanho (pequeno ≈ 0,76; grande ≈ 1,24)
  const n = k => Math.max(1, Math.round(k * scale));
  const AR = createArmies(o); // V8 P-WAR: null no formato clássico (mapa idêntico ao de antes); senão as facções do conflito
  const zT = [-half * 0.26, half * 0.26]; // linhas de trincheira (norte e sul)
  const road = [[0, -half + 3], [R.range(-1.5, 1.5), 0], [R.range(-1.5, 1.5), half - 3]].map(([x, z]) => [r3(x), r3(z)]);
  const trench = zT.map(z => [[-half + 8, z], [-half * 0.45, z + R.range(-0.8, 0.8)], [0, z], [half * 0.45, z + R.range(-0.8, 0.8)], [half - 8, z]].map(([x, zz]) => [r3(x), r3(zz)]));
  // relevo: terra revirada, crateras rebaixadas, trincheiras rebaixadas, estrada de pedra (sem grama densa)
  const ops = [{ op: 'fill', layer: 'dirt' }];
  // cada toque do pincel rebaixa só ~0,012 m: repete-se o rebaixo para a trincheira ter ~0,4 m de fundo
  for (const t of trench) for (let rep = 0; rep < 8; rep++) ops.push({ op: 'stroke', layer: 'dirt', mode: 'lower', points: t, radius: 1.6, strength: 1 });
  const craters = [];
  for (let k = 0; k < n(9); k++) {
    const x = R.range(-half + 10, half - 10), z = R.range(-half * 0.6, half * 0.6);
    if (Math.abs(x) < 3.5) continue; // estrada livre
    if (zT.some(zz => Math.abs(z - zz) < 4)) continue; // fora das trincheiras
    const rad = R.range(2.4, 4);
    craters.push([r3(x), r3(z), rad]);
    for (let rep = 0; rep < 10; rep++) ops.push({ op: 'stroke', layer: 'dirt', mode: 'lower', points: [[r3(x), r3(z)]], radius: r3(rad), strength: 1 });
  }
  ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: road, radius: 1.6, strength: 1 });
  const ents = [terrainEntity(size, ops, { density: 1, height: 0.15 })];

  const B = new Builder({ groupId: null, theme: 'modern' });
  B.ents = ents;
  const occ = new Occupancy();
  // reserva de faixas: estrada e trincheiras não recebem objetos
  const inRoad = x => Math.abs(x) < 2.4;
  const inTrench = z => zT.some(zz => Math.abs(z - zz) < 2.6);
  const put = (id, x, z, rot = 0, pad = 0.25) => {
    if (!PACK[id] || inRoad(x) || inTrench(z)) return null;
    if (!occ.take(id, x, z, rot, pad)) return null;
    return B.item(id, x, 0, z, rot, {});
  };
  const spot = (zMin, zMax, tries = 40) => { for (let i = 0; i < tries; i++) { const x = R.range(-half + 6, half - 6), z = R.range(zMin, zMax); if (!inRoad(x) && !inTrench(z)) return [r3(x), r3(z)]; } return null; };
  const add = (id, zMin, zMax, count, o2 = {}) => { let k = 0; for (let i = 0; i < count * 6 && k < count; i++) { const p = spot(zMin, zMax); if (p && put(id, p[0], p[1], o2.rot ?? R.range(-0.4, 0.4), o2.pad)) k++; } return k; };

  // ---- trincheiras: muretas de concreto nas duas bordas (colisão), com passagem no meio (estrada)
  for (const t of trench) {
    const z = t[0][1];
    for (const side of [-1, 1]) {
      const zz = z + side * 1.9;
      for (let x = -half + 8; x < half - 8; x += 4) {
        if (Math.abs(x) < 3 || Math.abs(x + 2) < 3) continue;
        B.wall([r3(x), r3(zz)], [r3(x + 4), r3(zz)], { name: 'Muro de trincheira', height: 1.1, thickness: 0.35, bottom: 0, color: '#7b7468', material: 'plaster' });
      }
    }
  }
  // ---- barricadas e cavalos de frisa: fileiras na frente de cada trincheira (fora dela) e nas crateras
  const front = [zT[0] - 3.4, zT[1] + 3.4];
  // W5: as fogueiras de campo (criadas mais abaixo) reservam o seu lugar ANTES das barricadas e das tendas: antes a barricada/tenda nascia por cima delas
  const fires = [[-half * 0.22, -half * 0.32], [half * 0.2, half * 0.34]].slice(0, size >= 84 ? 2 : 1);
  for (const [x, z] of fires) occ.take('fire-pit', r3(x), r3(z), 0, 0.3);
  for (const zf of front) for (let x = -half * 0.6; x <= half * 0.6; x += 5.5) if (!inRoad(x)) put('spike-barricade', r3(x), r3(zf), R.range(-0.2, 0.2), 0.2);
  add('barricade-wood', -half + 6, zT[0] - 6, n(5));
  add('barricade-wood', zT[1] + 6, half - 6, n(5));
  // ---- torres de vigia nos cantos e uma em cada lado da estrada (com sentinela ao pé)
  const towers = [[-half * 0.62, -half * 0.5], [half * 0.62, -half * 0.5], [-half * 0.62, half * 0.5], [half * 0.62, half * 0.5]];
  for (const [x, z] of towers) put('watchtower-log', r3(x), r3(z), R.range(-0.3, 0.3), 0.3);
  // ---- base norte: tendas de comando (centro) e enfermaria; caixas de suprimento e veículos
  const cmd = [4.5, -half * 0.36];
  put('chief-tent', cmd[0], cmd[1], 0, 0.3) || put('market-tent', cmd[0], cmd[1], 0, 0.3);
  const med = [-7, -half * 0.36];
  put('hide-tent', med[0], med[1], 0.3, 0.3);
  add('loot-pile', -half + 6, zT[0] - 6, n(4));
  add('shovel-dirt', -half + 6, half - 6, n(4));
  add('trash-bags', -half + 6, half - 6, n(2));
  add('police-tape', -half + 6, half - 6, n(2));
  // ---- base sul (inimiga): ameias e alvos de treino
  add('battlement', zT[1] + 6, half - 8, n(2));
  add('training-dummy', zT[1] + 6, half - 8, n(2));
  if (size >= 84) put('road-chasm', r3(-half * 0.3), r3(half * 0.05), 0, 0.2);
  // ---- veículos de transporte parados (carro e van, cor de campanha) na base norte
  const vehicles = [[-half * 0.42, -half * 0.25, Math.PI / 2], [half * 0.4, -half * 0.25, Math.PI / 2]];
  for (const [x, z, rot] of vehicles.slice(0, size >= 84 ? 2 : 1)) B.vehicle(x > 0 ? 'war-tank' : 'pickup', r3(x), 0.02, r3(z), rot, { color: '#4f5a3c' }); // tanque de guerra (V7 Z, 45)

  // ---- fogueiras (emissores) e fumaça das crateras: sem luz nova, só partículas
  for (const [x, z] of fires) {
    const f = B.item('fire-pit', r3(x), 0, r3(z), 0, { name: 'Fogueira de campo' });
    B.emitter(r3(x), 0.15, r3(z), { size: [0.8, 1.1, 0.8], intensity: 0.6, name: 'Fogo' });
    linkFire(f);
  }
  for (const [x, z] of craters.slice(0, n(3))) B.emitter(r3(x), 0.2, r3(z), { effect: 'smoke', size: [1.4, 2.2, 1.4], intensity: 0.25, color: '#7a7a80', name: 'Fumaça leve' });

  // ---- gente: base norte (soldados, sargento, atirador, pesado, médica, oficial) e sul (bestiais)
  const npcList = [];
  const rng = () => R.range(0, 1);
  const place = (role, x, z, rot, hostile = false, Fo = null) => {
    const k = Math.floor(rng() * 3);
    const fem = rng() < 0.4;
    const F = AR ? (Fo || AR.next(hostile ? 'b' : 'a')) : null; // V8 P-WAR: facção da unidade (alterna entre as do lado)
    const crea = !!F && AR.isCreature(F);
    const recipe = crea ? null : F ? AR.recipe(F, role, k, fem) : warRoleRecipe(role, fem, k);
    const names = NAMES[role] || ['Tropa'];
    const seed = Math.floor(R.range(1, 1e9));
    const [X, Z] = B.P(x, z);
    const dx = Math.sin(rot), dz = Math.cos(rot);
    const wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
    const nm = names[Math.floor(rng() * names.length)];
    if (crea) { const ec = B.push(AR.creature(F, role, k, { x: X, y: B.baseY, z: Z, facing: r3(Math.atan2(wz, wx)), groupId: B.groupId, hostile })); npcList.push(ec); return ec; }
    const e = B.push(createEntity('token', {
      name: F ? AR.name(F, seed) : nm, position: [r3(X), r3(B.baseY + 0.02), r3(Z)], facing: r3(Math.atan2(wz, wx)),
      disposition: hostile ? 'hostile' : 'neutral', level: 0, groupId: B.groupId,
      npc: { role, seed, era: 'guerra' }, showName: false, vision: { enabled: false, range: 10, mode: 'normal' },
      media: { type: 'doll', recipe }, size: tokenSizeOf(recipe), collider: { radius: F ? 0.3 : 0.25, height: +recipe.body.height.toFixed(2) },
      ...(ACT[role] ? { clinic: { anim: ACT[role] } } : {}),
    }));
    npcList.push(e);
    return e;
  };
  // norte: duas fileiras de soldados em guarda voltados para a trincheira, sargento e atirador nas pontas
  const northRow = zT[0] - 0.6;
  const cols = [-half * 0.5, -half * 0.3, -half * 0.12, half * 0.12, half * 0.3, half * 0.5].slice(0, size >= 84 ? 6 : 4);
  for (const x of cols) if (!inRoad(x)) place(rng() < 0.2 ? 'sergeant' : 'soldier', x, northRow, 0);
  place('sniper', -half * 0.62, -half * 0.5 - 2.2, 0.8);
  place('sniper', half * 0.62, -half * 0.5 - 2.2, -0.8);
  place('officer', cmd[0] + 2.2, cmd[1], -Math.PI / 2);
  place('medic', med[0] + 2.4, med[1], Math.PI / 2);
  place('heavy', -half * 0.4, -half * 0.12, 0);
  // sul: bestiais em volta das crateras e atrás das barricadas
  const hostiles = Math.max(2, n(4), AR ? AR.conflict.b.length : 0);
  for (let k = 0; k < hostiles; k++) { const p = spot(zT[1] + 4, half - 6); if (p) place('beast', p[0], p[1], Math.PI, true); }
  // W4 (guerra, item 45): 2 a 4 criaturas alienígenas (warCreatures.js) soltas no sul, voltadas para o norte. Sorteadas depois
  // dos bestiais (o resto do mapa não muda); um token cada, sem luz nem emissor.
  const cFace = (() => { const dx = Math.sin(Math.PI), dz = Math.cos(Math.PI); return r3(Math.atan2(-dx * B.s + dz * B.c, dx * B.c + dz * B.s)); })();
  for (let k = 0, made = 0, want = bySize(o, [2, 3, 4]); k < 30 && made < want; k++) {
    const p = spot(zT[1] + 4, half - 6); if (!p) continue;
    const bx = { x0: p[0] - 0.8, x1: p[0] + 0.8, z0: p[1] - 0.8, z1: p[1] + 0.8 };
    if (!occ.free(bx)) continue;
    occ.add(bx);
    const [X, Z] = B.P(p[0], p[1]);
    if (AR) { // V8 P-WAR: invasores das facções do conflito (criatura do Enxame/Sepulcro ou humanoide da Sucata/Renegados)
      const F = AR.next('b');
      if (AR.isCreature(F)) B.push(AR.creature(F, ['sergeant', 'heavy', 'soldier', 'sniper'][made % 4], made, { x: X, y: B.baseY, z: Z, facing: cFace, groupId: B.groupId, hostile: true }));
      else place(['sergeant', 'heavy'][made % 2], p[0], p[1], Math.PI, true, F);
      made++; continue;
    }
    B.push(warCreatureToken(R.pick(WAR_CREATURE_PRESETS).id, { x: X, y: B.baseY, z: Z, facing: cFace, groupId: B.groupId, hostile: true })); made++;
  }
  // V8 P-WAR: estátuas das facções (uma de cada, voltadas para o lado oposto) e monólitos do Sepulcro
  if (AR) AR.placeStatues(B, occ, side => side === 'a' ? spot(-half + 6, zT[0] - 6) : spot(zT[1] + 6, half - 6));

  return {
    entities: B.ents,
    scene: {
      name: 'Campo de guerra',
      environment: { vista: 'mountains', sky: true, skyPreset: 'afternoon', timeOfDay: 18.2, ambient: 0.9, fog: { enabled: true, color: '#6e6a62', density: 0.008, height: 2.5, falloff: 0.5, noise: 0.5 } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.3, layers: [{ type: 'embers', intensity: 0.12 }] },
      background: { color: '#4a4640' },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 4, minZ: -half - 4, size: size + 8 },
    },
  };
}

registerMapType({ id: 'war', label: 'Campo de guerra', icon: '🛡️', desc: 'Campo de batalha futurista genérico em ruínas: crateras, trincheiras com muretas de concreto, barricadas, torres de vigia, tendas de comando e enfermaria, veículos, fogueiras e soldados em guarda contra criaturas bestiais', cat: 'tema', era: 'guerra', layouts: WAR_LAYOUTS, layoutsAuto: 'Ordens clássicas (padrão)', layoutsLabel: 'Facções em conflito' }, genWar);
export { genWar };
