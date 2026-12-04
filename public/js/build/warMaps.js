// V8 W2 (H, item 45) — três variantes NOVAS da guerra futurista genérica, além do "Campo de guerra" (themeWar.js, que
// fica inalterado para não mudar o custo do mapa existente):
//  - Cidade em ruínas: ruas em cruz, prédios quebrados (muros com vãos), contêineres, escombros, barricadas e fogo;
//  - Planeta industrial: dutos, tanques, guindastes e cerca de arame, com a base de comando no centro e fumaça;
//  - Deserto com fortaleza: muralha quadrada com portões, torres nos cantos e a tropa dentro; bestiais do lado de fora.
// Mesmo padrão de themeWar.js: dados puros + Builder/Occupancy do gerador, só props que já existem, nenhuma luz nova,
// no máximo 2 fogueiras e 3 emissores de fumaça. Tropas: ordens de warOrders.js (sem nome de franquia).
import {
  registerMapType, r3, bySize, terrainEntity, Builder, Occupancy, linkFire, PACK_FOOTPRINTS as PACK,
} from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { warRoleRecipe } from './themeWar.js';
import { WAR_CREATURE_PRESETS, warCreatureToken } from './warCreatures.js'; // W4 (guerra, item 45): monstros alienígenas
import { WAR_LAYOUTS } from '../characters/warFactions.js'; // V8 P-WAR (4.2): facções em conflito (seletor "Formato")
import { createArmies } from './warFactionsMap.js';
import './campAssets.js';      // torre de vigia, tendas, monte de saque
import './castleAssets.js';    // ameias, tenda de feira, alvos de treino
import './assetsFire.js';      // fogueira
import './assetsSilent.js';    // barricadas, cerca de fita, monte de terra
import './cyberBlockAssets.js'; // contêineres, tanques, dutos, guindaste e escombros (primitivas cy-*)

/** Papéis de tropa de cada lado (receita de themeWar.js); bestiais ficam fora da ordem. */
const ACT = { soldier: 'war_fire', sergeant: 'war_fire', sniper: 'war_fire', heavy: 'war_reload', officer: 'club_guard', medic: 'clin_wait', beast: 'club_guard' };
const NAMES = {
  soldier: ['Soldado Vance', 'Cabo Rhoa', 'Soldado Kade', 'Soldado Mira'], sergeant: ['Sargento Hale', 'Sargento Oren'], sniper: ['Atiradora Ilse', 'Atirador Kell'],
  heavy: ['Pesado Gorm'], medic: ['Médica Yara', 'Médico Tobin'], officer: ['Oficial Ardan'], beast: ['Criatura da Cratera', 'Bestial de Trincheira'],
};

/**
 * Variantes: ground (camada do relevo), craters (nº base), roads (cruz de ruas ou estrada única), structs ([id, nº, zona]),
 * walls ('ruins' | 'fort' | 'fence' | 'none'), orders (ordem da tropa do norte), env (céu, névoa, fundo) e a legenda.
 * zona: 'N' (lado norte, tropa), 'S' (lado sul, bestiais) ou 'A' (qualquer lugar fora das ruas).
 * W4 (guerra, item 45): creatures = [[mín, máx] pequeno, médio, grande] de criaturas alienígenas (padrão 2–3 / 3–5 / 5–7).
 */
const VARIANTS = {
  war_cidade: {
    label: 'Cidade em ruínas', icon: '🏙️', ground: 'dirt', craters: 10, roads: 'cross', walls: 'ruins', orders: 'cinza', beasts: 6,
    structs: [['cy-rubble', 6, 'A'], ['cy-container', 3, 'N'], ['dumpster', 3, 'A'], ['barricade-wood', 4, 'A'], ['spike-barricade', 3, 'S'], ['police-tape', 2, 'A'], ['trash-bags', 3, 'A'], ['loot-pile', 2, 'N']],
    fires: 2, smoke: 3, env: { skyPreset: 'afternoon', timeOfDay: 18.4, fog: '#5a5854', bg: '#4a4742' },
    desc: 'Cidade em ruínas: ruas em cruz, prédios quebrados com muros e vãos, contêineres, escombros e barricadas. Tropa de ordem cinzenta no norte, bestiais nos vãos do sul.',
  },
  war_industrial: {
    label: 'Planeta industrial', icon: '🏭', ground: 'dirt', craters: 6, roads: 'single', walls: 'fence', orders: 'azul', beasts: 5,
    structs: [['cy-pipes', 5, 'A'], ['cy-tank', 4, 'A'], ['cy-container', 4, 'A'], ['cy-crane', 2, 'N'], ['cy-rubble', 3, 'S'], ['watchtower-log', 2, 'N'], ['fence-chainlink', 4, 'A']],
    fires: 2, smoke: 3, env: { skyPreset: 'night', timeOfDay: 22, fog: '#4a4d52', bg: '#3c3f44' },
    desc: 'Planeta industrial: dutos, tanques, guindastes e cerca de arame. Base de comando no norte; bestiais entre os tanques no sul.',
  },
  war_deserto: {
    label: 'Deserto com fortaleza', icon: '🏜️', ground: 'sand', craters: 3, roads: 'single', walls: 'fort', orders: 'legiao', beasts: 7,
    structs: [['tower-guard', 4, 'F'], ['barricade-wood', 3, 'S'], ['spike-barricade', 4, 'S'], ['training-dummy', 2, 'F'], ['trash-bags', 2, 'F']],
    fires: 1, smoke: 2, env: { skyPreset: 'day', timeOfDay: 12.5, fog: '#c9b38a', bg: '#c9b38a' },
    desc: 'Deserto com fortaleza: muralha quadrada com portões, torres nos cantos e a tropa dentro. Bestiais do lado de fora, no sul.',
  },
};

/** Gerador de uma variante. o: { size, seed }, R: rng do mapa; V: entrada de VARIANTS. */
function genVariant(V, o, R) {
  const size = bySize(o, [64, 84, 104]), half = size / 2;
  const scale = size / 84, n = k => Math.max(1, Math.round(k * scale));
  const cross = V.roads === 'cross';
  const AR = createArmies(o); // V8 P-WAR: null no formato clássico (mapa idêntico ao de antes); senão as facções do conflito
  // ruas: cruz (N-S e E-W) ou estrada única (N-S); a zona de rua não recebe objetos
  const roadX = x => Math.abs(x) < 2.4;
  const roadZ = z => cross && Math.abs(z) < 2.4;
  const road = [[0, -half + 3], [0, half - 3]].map(([x, z]) => [r3(x), r3(z)]);
  const ops = [{ op: 'fill', layer: V.ground }];
  const craters = [];
  for (let k = 0; k < n(V.craters); k++) {
    const x = R.range(-half + 10, half - 10), z = R.range(-half + 10, half - 10);
    if (roadX(x) || roadZ(z)) continue;
    const rad = R.range(2.2, 3.6);
    craters.push([r3(x), r3(z), rad]);
    for (let rep = 0; rep < 8; rep++) ops.push({ op: 'stroke', layer: V.ground, mode: 'lower', points: [[r3(x), r3(z)]], radius: r3(rad), strength: 1 });
  }
  ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: road, radius: 1.6, strength: 1 });
  if (cross) ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: [[-half + 3, 0], [half - 3, 0]].map(([x, z]) => [r3(x), r3(z)]), radius: 1.6, strength: 1 });
  const B = new Builder({ groupId: null, theme: 'modern' });
  B.ents = [terrainEntity(size, ops, { density: 1, height: 0.15 })];
  const occ = new Occupancy();
  const inFort = (x, z) => V.walls === 'fort' && Math.abs(x) < fortHalf && Math.abs(z - fortZ) < fortHalf;
  const fortHalf = half * 0.3, fortZ = 0;
  const put = (id, x, z, rot = 0, pad = 0.25) => {
    if (!PACK[id] || roadX(x) || roadZ(z)) return null;
    if (!occ.take(id, x, z, rot, pad)) return null;
    return B.item(id, x, 0, z, rot, {});
  };
  const spot = (zone, tries = 40) => {
    for (let i = 0; i < tries; i++) {
      const x = R.range(-half + 6, half - 6), z = R.range(-half + 6, half - 6);
      if (roadX(x) || roadZ(z)) continue;
      if (zone === 'N' && z > 0) continue;
      if (zone === 'S' && z < 0) continue;
      if (zone === 'F' && !inFort(x, z)) continue;
      if (zone === 'A' && V.walls === 'fort' && inFort(x, z)) continue;
      return [r3(x), r3(z)];
    }
    return null;
  };
  // ---- muros: ruínas (prédios com vãos), cerca de arame ou muralha de fortaleza com portões
  const ruinWalls = V.walls === 'ruins' ? [[-half * 0.55, -half * 0.45, -half * 0.12, -half * 0.45], [half * 0.12, -half * 0.5, half * 0.55, -half * 0.5], [-half * 0.5, half * 0.42, -half * 0.1, half * 0.42], [half * 0.1, half * 0.45, half * 0.5, half * 0.45]] : []; // W4 (guerra, item 45): também usados para afastar as criaturas dos muros
  if (V.walls === 'ruins') {
    for (const [x0, z0, x1, z1] of ruinWalls) {
      B.wall([r3(x0), r3(z0)], [r3(x1), r3(z1)], { name: 'Muro quebrado', height: 2.4, thickness: 0.4, bottom: 0, color: '#6f6a62', material: 'plaster' });
    }
  } else if (V.walls === 'fence') {
    for (const x of [-half * 0.72, half * 0.72]) for (let z = -half * 0.6; z < half * 0.6; z += 4) { put('fence-chainlink', r3(x), r3(z), Math.PI / 2, 0.2); }
  } else if (V.walls === 'fort') {
    const h = fortHalf, c = fortZ, gate = 3.2;
    const seg = [[-h, c - h, h, c - h], [-h, c + h, h, c + h], [-h, c - h, -h, c + h], [h, c - h, h, c + h]];
    for (const [x0, z0, x1, z1] of seg) {
      // cada lado tem um vão (portão): o do norte e o do sul ficam no meio
      const mid = (x0 === x1) ? (z0 + z1) / 2 : (x0 + x1) / 2;
      const hasGate = (z0 === z1 && (z0 === c - h || z0 === c + h));
      if (hasGate) {
        B.wall([r3(x0), r3(z0)], [r3(mid - gate), r3(z0)], { name: 'Muralha', height: 3.2, thickness: 0.6, bottom: 0, color: '#b8a07a', material: 'plaster' });
        B.wall([r3(mid + gate), r3(z0)], [r3(x1), r3(z1)], { name: 'Muralha', height: 3.2, thickness: 0.6, bottom: 0, color: '#b8a07a', material: 'plaster' });
      } else B.wall([r3(x0), r3(z0)], [r3(x1), r3(z1)], { name: 'Muralha', height: 3.2, thickness: 0.6, bottom: 0, color: '#b8a07a', material: 'plaster' });
    }
    for (const [x, z] of [[-h, c - h], [h, c - h], [-h, c + h], [h, c + h]]) put('tower-guard', r3(x), r3(z), 0, 0.3);
  }
  // ---- estrutura conforme a variante (zonas: N, S, F = dentro da fortaleza, A = qualquer lugar)
  for (const [id, count, zone] of V.structs) {
    let k = 0;
    for (let i = 0; i < count * 6 && k < count; i++) {
      const p = spot(zone === 'F' ? 'F' : zone);
      if (p && put(id, p[0], p[1], R.range(-0.4, 0.4), 0.3)) k++;
    }
  }
  // ---- base de comando no norte (ou no centro da fortaleza): tenda e enfermaria
  const cmd = V.walls === 'fort' ? [0, fortZ] : [half * 0.25, -half * 0.3];
  put('chief-tent', cmd[0], cmd[1], 0, 0.3) || put('market-tent', cmd[0], cmd[1], 0, 0.3);
  // ---- fogueiras (no máximo 2) e fumaça das crateras (no máximo 3)
  const fires = [];
  for (let i = 0; i < 40 && fires.length < V.fires; i++) { const p = spot(V.walls === 'fort' ? 'F' : 'N'); if (p && put('fire-pit', p[0], p[1], 0, 0.3)) fires.push(p); }
  for (const [x, z] of fires) { const f = B.item('fire-pit', r3(x), 0, r3(z), 0, { name: 'Fogueira de campo' }); B.emitter(r3(x), 0.15, r3(z), { size: [0.8, 1.1, 0.8], intensity: 0.6, name: 'Fogo' }); linkFire(f); }
  for (const [x, z] of craters.slice(0, V.smoke)) B.emitter(r3(x), 0.2, r3(z), { effect: 'smoke', size: [1.4, 2.2, 1.4], intensity: 0.25, color: '#7a7a80', name: 'Fumaça leve' });
  // ---- tropa: lado norte (ordem), bestiais no sul (ou do lado de fora da fortaleza)
  const npcs = [];
  const place = (role, x, z, rot, hostile = false, Fo = null) => {
    const k = Math.floor(R.range(0, 3)), fem = R.range(0, 1) < 0.4;
    const F = AR ? (Fo || AR.next(hostile ? 'b' : 'a')) : null; // V8 P-WAR: facção da unidade (alterna entre as do lado)
    const order = hostile ? null : V.orders;
    const recipe = F ? (AR.isCreature(F) ? null : AR.recipe(F, role, k, fem)) : warRoleRecipe(role, fem, k, order);
    const names = NAMES[role] || ['Tropa'];
    const [X, Z] = B.P(x, z);
    const dx = Math.sin(rot), dz = Math.cos(rot);
    const wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
    if (F && AR.isCreature(F)) { const ec = B.push(AR.creature(F, role, k, { x: X, y: B.baseY, z: Z, facing: r3(Math.atan2(wz, wx)), groupId: B.groupId, hostile })); npcs.push(ec); return ec; }
    const H = r3(recipe.body.height * 1.25);
    const e = B.push(createEntity('token', {
      name: F ? AR.name(F, npcs.length + k) : names[Math.floor(R.range(0, names.length))], position: [r3(X), r3(B.baseY + 0.02), r3(Z)], facing: r3(Math.atan2(wz, wx)),
      disposition: hostile ? 'hostile' : 'neutral', level: 0, groupId: B.groupId,
      npc: { role, seed: Math.floor(R.range(1, 1e9)), era: 'guerra' }, showName: false, vision: { enabled: false, range: 10, mode: 'normal' },
      media: { type: 'doll', recipe }, size: [r3(H * 0.72), H], collider: { radius: F ? 0.3 : 0.25, height: +recipe.body.height.toFixed(2) },
      ...(ACT[role] ? { clinic: { anim: ACT[role] } } : {}),
    }));
    npcs.push(e); return e;
  };
  if (V.walls === 'fort') {
    for (const [x, z] of [[-fortHalf * 0.6, fortZ - fortHalf * 0.4], [fortHalf * 0.6, fortZ - fortHalf * 0.4], [0, fortZ + fortHalf * 0.5]]) place(R.range(0, 1) < 0.3 ? 'sergeant' : 'soldier', x, z, 0);
    place('officer', 0, fortZ, Math.PI / 2);
    place('medic', -fortHalf * 0.5, fortZ + fortHalf * 0.3, Math.PI / 2);
  } else {
    for (let i = 0; i < n(4); i++) { const p = spot('N'); if (p) place(R.range(0, 1) < 0.2 ? 'sergeant' : 'soldier', p[0], p[1], 0); }
    const p1 = spot('N'); if (p1) place('sniper', p1[0], p1[1], Math.PI);
    const p2 = spot('N'); if (p2) place('heavy', p2[0], p2[1], 0);
    const p3 = spot('N'); if (p3) place('medic', p3[0], p3[1], 0);
  }
  for (let k = 0; k < Math.max(V.beasts, AR ? AR.conflict.b.length : 0); k++) { const p = spot(V.walls === 'fort' ? 'A' : 'S'); if (p) place('beast', p[0], p[1], Math.PI, true); }
  // W4 (guerra, item 45): criaturas alienígenas (warCreatures.js) em bandos de 1 a 3 no lado inimigo, voltadas para a tropa (norte).
  // Sorteadas pelo mesmo R depois dos bestiais (não muda o resto do mapa). Fora da rua (com folga), da fortaleza, dos muros
  // quebrados e de qualquer prop já colocado; cada criatura reserva sua área em `occ`. Um token por criatura, sem luz nem emissor.
  const [cLo, cHi] = bySize(o, V.creatures || [[2, 3], [3, 5], [5, 7]]);
  let left = R.int(cLo, cHi);
  const cFace = (() => { const dx = Math.sin(Math.PI), dz = Math.cos(Math.PI); return r3(Math.atan2(-dx * B.s + dz * B.c, dx * B.c + dz * B.s)); })();
  const cOk = (x, z, hw) => {
    if (Math.abs(x) > half - 5 || Math.abs(z) > half - 5 || roadX(Math.abs(x) - 0.8) || roadZ(Math.abs(z) - 0.8)) return false;
    if (V.walls === 'fort' ? (Math.abs(x) < fortHalf + 1.5 && Math.abs(z - fortZ) < fortHalf + 1.5) : z < 1) return false;
    if (ruinWalls.some(([x0, z0, x1, z1]) => x >= Math.min(x0, x1) - 1 && x <= Math.max(x0, x1) + 1 && Math.abs(z - z0) < 1.2)) return false;
    return occ.free({ x0: x - hw, x1: x + hw, z0: z - hw, z1: z + hw });
  };
  if (AR) { // V8 P-WAR: invasores das facções do conflito (criatura do Enxame/Sepulcro ou humanoide da Sucata/Renegados), um por vez
    for (let g = 0, made = 0; g < 80 && made < left; g++) {
      const c = spot(V.walls === 'fort' ? 'A' : 'S'); if (!c || !cOk(c[0], c[1], 0.9)) continue;
      occ.add({ x0: c[0] - 0.9, x1: c[0] + 0.9, z0: c[1] - 0.9, z1: c[1] + 0.9 });
      const F = AR.next('b'), [X, Z] = B.P(c[0], c[1]);
      if (AR.isCreature(F)) B.push(AR.creature(F, ['sergeant', 'heavy', 'soldier', 'sniper'][made % 4], made, { x: X, y: B.baseY, z: Z, facing: cFace, groupId: B.groupId, hostile: true }));
      else place(['sergeant', 'heavy'][made % 2], c[0], c[1], Math.PI, true, F);
      made++;
    }
    left = 0;
    // estátuas das facções (uma de cada, voltadas para o lado oposto) e monólitos do Sepulcro
    AR.placeStatues(B, occ, side => side === 'a' ? spot(V.walls === 'fort' ? 'F' : 'N') : spot(V.walls === 'fort' ? 'A' : 'S'));
  }
  for (let guard = 0; left > 0 && guard < 60; guard++) {
    const c = spot(V.walls === 'fort' ? 'A' : 'S'); if (!c) continue;
    const pr = R.pick(WAR_CREATURE_PRESETS), big = pr.id === 'war_colosso' || pr.id === 'war_brutamontes';
    const hw = big ? 1 : 0.6;
    const pack = big ? 1 : Math.min(left, R.int(1, 3));
    let made = 0;
    for (let m = 0; m < pack * 8 && made < pack; m++) {
      const x = r3(c[0] + (made ? R.range(-2, 2) : 0)), z = r3(c[1] + (made ? R.range(-2, 2) : 0));
      if (!cOk(x, z, hw)) { if (!made) break; continue; }
      occ.add({ x0: x - hw, x1: x + hw, z0: z - hw, z1: z + hw });
      const [X, Z] = B.P(x, z);
      B.push(warCreatureToken(pr.id, { x: X, y: B.baseY, z: Z, facing: cFace, groupId: B.groupId, hostile: true }));
      made++; left--;
    }
  }
  return {
    entities: B.ents,
    scene: {
      name: V.label,
      environment: { vista: V.env.vista || (V.roads === 'cross' || V.walls === 'fence' ? 'skyline' : 'mountains'), sky: true, skyPreset: V.env.skyPreset, timeOfDay: V.env.timeOfDay, ambient: 0.9, fog: { enabled: true, color: V.env.fog, density: 0.008, height: 2.5, falloff: 0.5, noise: 0.5 } },
      vision: { fogOfWar: true, globalLight: true },
      weather: { type: 'none', intensity: 0.3, layers: [{ type: 'embers', intensity: 0.1 }] },
      background: { color: V.env.bg },
      grid: { size: 1.5, unit: 'm', type: 'square' },
      bounds: { minX: -half - 4, minZ: -half - 4, size: size + 8 },
    },
  };
}

// registro: uma entrada por variante (aparecem no gerador de mapas como "tema" de guerra)
for (const [id, V] of Object.entries(VARIANTS)) {
  registerMapType({ id, label: V.label, icon: V.icon, desc: V.desc, cat: 'tema', era: 'guerra', layouts: WAR_LAYOUTS, layoutsAuto: 'Ordens clássicas (padrão)', layoutsLabel: 'Facções em conflito' }, (o, R) => genVariant({ ...V, id }, o, R));
}
export { VARIANTS, genVariant };
