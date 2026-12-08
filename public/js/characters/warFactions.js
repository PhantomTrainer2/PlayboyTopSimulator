// V8 (P-WAR, item 4.2) — "Guerras Futuristas": as 5 facções originais (sem marca, nome nem desenho de franquia).
// Dados puros, SEM imports: catalog.js importa este arquivo e registra as peças novas (OUTFITS/ACCESSORIES/WEAPONS/WEAPON_INFO)
// ANTES de montar os conjuntos de ids aceitos pelo normalize (senão as peças novas seriam descartadas). O pintor (worker)
// também passa por aqui via catalog.js. A receita completa (corpo, traços, armas coloridas) sai de warFactionRecipe.js.
//  1. Vanguarda do Bastion — elite em armadura energética pesada (2,4 m), 5 cores de Ordem (lista própria da facção)
//  2. Enxame Quitinoso — criaturas de exoesqueleto lustroso (pipeline de monstros, warCreatures.js)
//  3. Legião do Sepulcro — autômatos esqueléticos de metal negro com verde-neon (pipeline de monstros)
//  4. Horda da Sucata — brutamontes verde-musgo em aço enferrujado
//  5. Renegados do Abismo — armaduras corrompidas de bronze, chifres, runas e chamas arcanas

// ---------------------------------------------------------------- cores de Ordem da Vanguarda (rugosidade 0,45; ouro: metálico 0,9 / rugosidade 0,3)
/** Cobalto acetinado #1a3a7a é a Ordem padrão; as outras 4 trocam o azul e o frisos. `joint` = juntas pretas caneladas. */
export const VG_ORDERS = [
  { id: 'azul_ouro', label: 'Azul e Ouro', armor: '#1a3a7a', trim: '#c9a24a', joint: '#14161c', cloth: '#14161c', cape: '#12285a', lens: '#ff2a1a' },
  { id: 'carmesim_latao', label: 'Carmesim e Latão', armor: '#8a1a24', trim: '#b88a3c', joint: '#14161c', cloth: '#14161c', cape: '#5a0f16', lens: '#ff3a1a' },
  { id: 'obsidiana_prata', label: 'Obsidiana e Prata', armor: '#1b1d23', trim: '#c9ced6', joint: '#0c0d10', cloth: '#0c0d10', cape: '#101216', lens: '#ff2a1a' },
  { id: 'verde_osso', label: 'Verde e Osso', armor: '#2c5a38', trim: '#e3d9bd', joint: '#14161c', cloth: '#14161c', cape: '#1d3d26', lens: '#ff2a1a' },
  { id: 'amarelo_preto', label: 'Amarelo e Preto', armor: '#d8b21e', trim: '#16161a', joint: '#14161c', cloth: '#14161c', cape: '#8a6e10', lens: '#ff2a1a' },
];
export const vgOrderById = id => VG_ORDERS.find(o => o.id === id) || VG_ORDERS[0];
/** Rugosidade do doc (cobalto acetinado 0,45; ouro envelhecido 0,3; quitina 0,25): o pintor usa como brilho especular. */
export const ROUGH = { cobalt: 0.45, gold: 0.3, chitin: 0.25 };

// ---------------------------------------------------------------- facções
const PAL_SC = { armor: '#6a4a32', cloth: '#3b3a2a', trim: '#3a2a1c', cape: '#2a2420', joint: '#1e1814', rust: '#8a4a22' }; // aço enferrujado
const PAL_RN = { armor: '#8a5a2b', cloth: '#2a1a1a', trim: '#ff7a1a', cape: '#3a0e12', joint: '#1a0f0e', rune: '#ff6a1a' }; // bronze antigo + runas incandescentes
export const WAR_FACTIONS = [
  { id: 'vanguarda', kind: 'humanoid', label: 'Vanguarda do Bastion', icon: '🛡️', height: 2.4, orders: VG_ORDERS,
    desc: 'Elite em armadura energética pesada de 2,4 m: ombreiras extra-largas, elmo fechado de lentes vermelhas, mochila-reator com dois exaustores e pergaminhos de juramento. Cinco cores de Ordem.',
    roles: ['assalto', 'escudeiro', 'martelo', 'plasma', 'capitao'] },
  { id: 'enxame', kind: 'creature', label: 'Enxame Quitinoso', icon: '🪲', desc: 'Criaturas alienígenas quadrúpedes e bípedes de exoesqueleto lustroso, placas dorsais, lâminas orgânicas e bio-luminescência nas frestas.' },
  { id: 'sepulcro', kind: 'creature', label: 'Legião do Sepulcro', icon: '🤖', desc: 'Autômatos esqueléticos de metal negro desgastado, postura curvada, olhos e núcleo torácico verde-neon, rifles de bastão energético.' },
  { id: 'sucata', kind: 'humanoid', label: 'Horda da Sucata', icon: '⚙️', height: 2.2, pal: PAL_SC,
    desc: 'Brutamontes de pele verde-musgo em armaduras assimétricas de aço enferrujado com parafusos gigantes, padrões tribais xadrez, escapamentos soltando fumaça preta e armas pesadas de engrenagens expostas.',
    roles: ['brutamonte', 'marreteiro', 'chefe'] },
  { id: 'renegados', kind: 'humanoid', label: 'Renegados do Abismo', icon: '🔥', height: 2.2, pal: PAL_RN,
    desc: 'Armaduras pesadas corrompidas com chifres e espetos metálicos, bronze antigo, runas incandescentes e armas envoltas em chamas arcanas.',
    roles: ['cavaleiro', 'carrasco', 'profeta'] },
];
export const warFactionById = id => WAR_FACTIONS.find(f => f.id === id) || null;

/**
 * Conflitos escolhíveis no gerador de mapas de guerra (campo "Formato"): lado A (tropa do norte) × lado B (invasores do sul).
 * Sem escolha ('' ou 'classic') = Ordens e bestiais de antes (themeWar.js); 'random' sorteia pela semente; 'todas' leva as 5 facções ao mesmo mapa.
 */
export const WAR_CONFLICTS = [
  { id: 'vg_enxame', label: 'Vanguarda do Bastion × Enxame Quitinoso', a: ['vanguarda'], b: ['enxame'] },
  { id: 'vg_sepulcro', label: 'Vanguarda do Bastion × Legião do Sepulcro', a: ['vanguarda'], b: ['sepulcro'] },
  { id: 'vg_sucata', label: 'Vanguarda do Bastion × Horda da Sucata', a: ['vanguarda'], b: ['sucata'] },
  { id: 'vg_renegados', label: 'Vanguarda do Bastion × Renegados do Abismo', a: ['vanguarda'], b: ['renegados'] },
  { id: 'sucata_enxame', label: 'Horda da Sucata × Enxame Quitinoso', a: ['sucata'], b: ['enxame'] },
  { id: 'renegados_sepulcro', label: 'Renegados do Abismo × Legião do Sepulcro', a: ['renegados'], b: ['sepulcro'] },
  { id: 'todas', label: 'Todas as 5 facções (Vanguarda contra as outras quatro)', a: ['vanguarda'], b: ['enxame', 'sepulcro', 'sucata', 'renegados'] },
];
export const WAR_LAYOUTS = [['random', 'Facções sorteadas pela semente'], ...WAR_CONFLICTS.map(c => [c.id, c.label])]; // o padrão do seletor ('') = Ordens clássicas (mapas de antes inalterados)
/** Conflito pelo id; 'random' sorteia pela semente SEM consumir o rng do mapa; qualquer outro valor (vazio, 'classic', formato de outro mapa) = sem facções. */
export function warConflictFor(layout, seed = 1) {
  const c = WAR_CONFLICTS.find(x => x.id === layout);
  if (c) return c;
  if (layout !== 'random') return null;
  let a = (Math.floor(Math.abs(Number(seed) || 1)) + 0x9e3779b9) >>> 0;
  a = Math.imul(a ^ (a >>> 16), 0x45d9f3b); a = Math.imul(a ^ (a >>> 16), 0x45d9f3b); a ^= a >>> 16;
  return WAR_CONFLICTS[(a >>> 0) % (WAR_CONFLICTS.length - 1)]; // o aleatório nunca cai em "todas" (essa é escolha explícita)
}

// ---------------------------------------------------------------- peças novas do catálogo (catalog.js registra antes do normalize)
const AR = (id, label, g, o = {}) => ({ id, slot: 'armor', label, g, era: 'guerra', color: '#4b5563', ...o });
const SP = (id, label, g, o = {}) => ({ id, slot: 'shoulders', label, g, era: 'guerra', color: '#4b5563', ...o });
const BT = (id, label, g, o = {}) => ({ id, slot: 'bottom', label, g, era: 'guerra', color: '#1e1f24', ...o });
const SH = (id, label, g, o = {}) => ({ id, slot: 'shoes', label, g, era: 'guerra', color: '#14161c', ...o });
const GL = (id, label, g, o = {}) => ({ id, slot: 'gloves', label, g, era: 'guerra', color: '#14161c', ...o });
const AC = (slot, id, label, color) => ({ slot, id, label, color, era: 'guerra' });

export const WAR_FACTION_OUTFITS = [
  // Vanguarda: peitoral angulado (placas, rebites, friso do 'trim' em color2), ombreiras extra-largas com friso luminoso dourado
  AR('vg_plate', 'Peitoral angulado (Vanguarda)', { neck: 'plate', sleeve: 0, len: 'hip', loose: 0.85, mat: 'metal', det: ['plates', 'rivets', 'trim'] }, { color: '#1a3a7a', color2: '#c9a24a' }),
  SP('vg_pauldrons', 'Ombreiras extra-largas (Vanguarda)', { mat: 'metal', size: 2.15, neon: true, wide: 1.45 }, { color: '#1a3a7a', color2: '#c9a24a' }),
  BT('vg_greaves', 'Perneiras reforçadas com joelheiras (Vanguarda)', { kind: 'pants', len: 1, fit: 0.7, mat: 'metal', det: ['plates', 'kneecops'] }, { color: '#1a3a7a' }),
  SH('vg_boots', 'Botas pesadas (Vanguarda)', { h: 0.85, mat: 'metal', sole: '#0c0d10', det: ['plates'] }, { color: '#1a3a7a' }),
  GL('vg_gauntlets', 'Manoplas de juntas pretas (Vanguarda)', { len: 0.5, mat: 'metal' }, { color: '#1a3a7a' }),
  // Horda da Sucata: chapas rebitadas com parafusos gigantes e correias; ombreira grossa de ferro velho
  AR('sc_plate', 'Chapas aparafusadas (Sucata)', { neck: 'plate', sleeve: 0, len: 'hip', loose: 0.75, mat: 'metal', det: ['plates', 'rivets', 'straps'] }, { color: '#6a4a32', color2: '#3a2a1c' }),
  SP('sc_pauldron', 'Ombreira de ferro-velho (Sucata)', { mat: 'metal', size: 1.9 }, { color: '#6a4a32' }),
  // Renegados do Abismo: bronze antigo com friso de runas incandescentes (color2 laranja-brasa)
  AR('rn_plate', 'Armadura corrompida de bronze (Renegados)', { neck: 'plate', sleeve: 0, len: 'hip', loose: 0.7, mat: 'metal', det: ['plates', 'rivets', 'trim'] }, { color: '#8a5a2b', color2: '#ff7a1a' }),
  SP('rn_pauldrons', 'Ombreiras de espetos (Renegados)', { mat: 'metal', size: 1.95, neon: true }, { color: '#8a5a2b', color2: '#ff7a1a' }),
];

export const WAR_FACTION_ACCESSORIES = [
  AC('hat', 'vg_helm', 'Elmo fechado de lentes vermelhas (Vanguarda)', '#1a3a7a'),
  AC('back', 'vg_pack', 'Mochila-reator com exaustores esféricos (Vanguarda)', '#1a3a7a'),
  AC('neck', 'vg_emblem', 'Brasão de espada alada + pergaminhos de juramento com lacres de cera (Vanguarda)', '#c9a24a'),
  AC('hat', 'sc_helm', 'Elmo de panela aparafusado (Sucata)', '#6a4a32'),
  AC('back', 'sc_exhaust', 'Escapamentos com fumaça preta (Sucata)', '#4a3a2a'),
  AC('neck', 'sc_bolts', 'Parafusos gigantes no peito (Sucata)', '#8a7a6a'),
  AC('hat', 'rn_helm', 'Elmo de chifres e espetos (Renegados)', '#8a5a2b'),
  AC('neck', 'rn_runes', 'Runas incandescentes no peito (Renegados)', '#ff6a1a'),
];

export const WAR_FACTION_WEAPONS = [
  ['espada_serra', 'Espada-serra mecânica'], ['rifle_industrial', 'Rifle industrial pesado'], ['martelo_energia', 'Martelo energético'],
  ['baston_energia', 'Rifle de bastão energético'], ['arma_engrenagem', 'Arma pesada de engrenagens'], ['cutelo_sucata', 'Cutelo de sucata'], ['lamina_arcana', 'Lâmina de chamas arcanas'],
];
export const WAR_FACTION_WEAPON_INFO = {
  espada_serra: { len: 0.66, kind: 'blade', mount: 'hip' }, rifle_industrial: { len: 0.62, kind: 'gun', mount: 'back' }, martelo_energia: { len: 0.55, kind: 'blunt', mount: 'back' },
  baston_energia: { len: 0.62, kind: 'gun', mount: 'back' }, arma_engrenagem: { len: 0.62, kind: 'gun', mount: 'back' }, cutelo_sucata: { len: 0.6, kind: 'blade', mount: 'back' },
  lamina_arcana: { len: 0.7, kind: 'blade', mount: 'hip' },
};

// ---------------------------------------------------------------- conjuntos prontos (OUTFIT_SETS)
const sub = (v, pal) => (Array.isArray(v) ? v.map((x, i) => (i > 0 && typeof x === 'string' && pal[x] !== undefined ? pal[x] : x)) : v); // só cores (índice > 0): o id da peça não é trocado
const buildSet = (id, label, faction, kit, pal) => {
  const clothes = {}, acc = {};
  for (const [s, v] of Object.entries(kit.clothes)) clothes[s] = sub(v, pal);
  for (const [s, v] of Object.entries(kit.acc)) acc[s] = sub(v, pal);
  return { id, label, era: 'guerra', faction, clothes, acc, weapons: kit.weapons.map(([t, m]) => [t, m]) };
};

/** Peças comuns da armadura da Vanguarda (todas as Ordens); 'armor' e 'trim' viram as cores da Ordem. */
const VG_CLOTHES = { top: ['longsleeve', 'joint'], armor: ['vg_plate', 'armor', 'trim'], shoulders: ['vg_pauldrons', 'armor', 'trim'], bottom: ['vg_greaves', 'armor'], shoes: ['vg_boots', 'armor'], gloves: ['vg_gauntlets', 'armor'] };
const VG_ACC = { hat: ['vg_helm', 'armor'], back: ['vg_pack', 'armor'], neck: ['vg_emblem', 'trim'] };
/** Papéis: espada-serra na esquerda e rifle na direita (assalto); martelo energético; arma de plasma; escudo-torre. */
export const VG_KIT = {
  assalto: { label: 'Irmão de Assalto', clothes: VG_CLOTHES, acc: VG_ACC, weapons: [['rifle_industrial', 'hand'], ['espada_serra', 'offhand']] },
  escudeiro: { label: 'Escudeiro do Bastião', clothes: VG_CLOTHES, acc: VG_ACC, weapons: [['espada_serra', 'hand'], ['shield_tower', 'offhand']] },
  martelo: { label: 'Martelo da Ordem', clothes: VG_CLOTHES, acc: VG_ACC, weapons: [['martelo_energia', 'hand'], ['shield_tower', 'offhand']] },
  plasma: { label: 'Portador de Plasma', clothes: VG_CLOTHES, acc: VG_ACC, weapons: [['plasma_rifle', 'hand'], ['espada_serra', 'offhand']] },
  capitao: { label: 'Capitão da Vanguarda', clothes: { ...VG_CLOTHES, bottom: ['vg_greaves', 'armor'] }, acc: { ...VG_ACC, back: ['vg_pack', 'trim'] }, weapons: [['espada_serra', 'hand'], ['plasma_rifle', 'offhand']] },
};
const SC_CLOTHES = { top: ['shirt', 'cloth', null, 'check'], armor: ['sc_plate', 'armor', 'trim'], shoulders: ['sc_pauldron', 'armor'], bottom: ['cargo', 'cloth'], shoes: ['combat_boots', 'joint'], gloves: ['gauntlets', 'armor'] };
export const SC_KIT = {
  brutamonte: { label: 'Brutamonte da Sucata', clothes: SC_CLOTHES, acc: { hat: ['sc_helm', 'armor'], back: ['sc_exhaust', 'cape'], neck: ['sc_bolts', '#8a7a6a'] }, weapons: [['arma_engrenagem', 'hand']] },
  marreteiro: { label: 'Marreteiro da Sucata', clothes: SC_CLOTHES, acc: { back: ['sc_exhaust', 'cape'], neck: ['sc_bolts', '#8a7a6a'] }, weapons: [['cutelo_sucata', 'hand']] },
  chefe: { label: 'Chefe de Sucata', clothes: { ...SC_CLOTHES, shoulders: ['sc_pauldron', 'armor'] }, acc: { hat: ['sc_helm', 'trim'], back: ['sc_exhaust', 'cape'], neck: ['sc_bolts', '#8a7a6a'] }, weapons: [['arma_engrenagem', 'hand'], ['cutelo_sucata', 'offhand']] },
};
const RN_CLOTHES = { top: ['longsleeve', 'cloth'], armor: ['rn_plate', 'armor', 'trim'], shoulders: ['rn_pauldrons', 'armor', 'trim'], bottom: ['greaves_plate', 'armor'], shoes: ['sabatons', 'armor'], gloves: ['gauntlets', 'armor'] };
export const RN_KIT = {
  cavaleiro: { label: 'Cavaleiro Renegado', clothes: RN_CLOTHES, acc: { hat: ['rn_helm', 'armor'], back: ['cape', 'cape'], neck: ['rn_runes', 'trim'] }, weapons: [['lamina_arcana', 'hand']] },
  carrasco: { label: 'Carrasco do Abismo', clothes: RN_CLOTHES, acc: { hat: ['rn_helm', 'armor'], back: ['cape', 'cape'], neck: ['rn_runes', 'trim'] }, weapons: [['lamina_arcana', 'hand'], ['shield_heater', 'offhand']] },
  profeta: { label: 'Profeta das Runas', clothes: { ...RN_CLOTHES, shoulders: ['rn_pauldrons', 'armor', 'trim'] }, acc: { hat: ['rn_helm', 'trim'], back: ['cape', 'cape'], neck: ['rn_runes', 'trim'] }, weapons: [['lamina_arcana', 'hand']] },
};

export const warFactionSetId = (faction, role, order = '') => (faction === 'vanguarda' ? `war_vg_${order || VG_ORDERS[0].id}_${role}` : `war_${faction === 'sucata' ? 'sc' : 'rn'}_${role}`);
/** Conjuntos novos (OUTFIT_SETS): 5 Ordens × 5 papéis da Vanguarda, 3 da Sucata e 3 dos Renegados. */
export const WAR_FACTION_SETS = [
  ...VG_ORDERS.flatMap(o => Object.keys(VG_KIT).map(role => buildSet(warFactionSetId('vanguarda', role, o.id), `${VG_KIT[role].label} (${o.label})`, 'vanguarda', VG_KIT[role], o))),
  ...Object.keys(SC_KIT).map(role => buildSet(warFactionSetId('sucata', role), SC_KIT[role].label, 'sucata', SC_KIT[role], PAL_SC)),
  ...Object.keys(RN_KIT).map(role => buildSet(warFactionSetId('renegados', role), RN_KIT[role].label, 'renegados', RN_KIT[role], PAL_RN)),
];

// ---------------------------------------------------------------- corpo, traços e armas coloridas de cada papel (aplicado por warFactionRecipe.js)
/** Cor do metal de cada arma (corpo); os brilhos de energia/chama são do pintor (paint/war.js). */
export const WEAPON_COLOR = { espada_serra: '#b9c0c9', rifle_industrial: '#5a626e', martelo_energia: '#6d737c', plasma_rifle: '#c9ced6', shield_tower: '#c9a24a', baston_energia: '#2b2e33', arma_engrenagem: '#7a6a58', cutelo_sucata: '#8a7a68', lamina_arcana: '#b08a4a', shield_heater: '#8a5a2b' };
/** Corpo do papel: altura (m), músculos, peso, ombros e (opcional) pele, traços de raça e marcas. */
export const FACTION_BODY = {
  vanguarda: { height: 2.4, muscle: 0.95, weight: 0.62, shoulders: 1, waist: 0.35, hips: 0.4, legs: 0.5, neck: 0.8, skin: '#c9a98f', feat: {}, marks: [] },
  sucata: { height: 2.2, muscle: 0.92, weight: 0.7, shoulders: 1, waist: 0.6, hips: 0.5, legs: 0.5, neck: 0.8, skin: '#5f6f3c', feat: { tusks: 'big', pattern: 'plates', patternColor: '#4a5530' }, marks: ['scar_cheek', 'tat_face'] },
  renegados: { height: 2.2, muscle: 0.85, weight: 0.4, shoulders: 0.95, waist: 0.3, hips: 0.4, legs: 0.55, neck: 0.7, skin: '#8a7a74', feat: { glow: '#ff6a1a', pattern: 'none' }, marks: ['sigil', 'scar_chest'] },
};
export const SC_SKINS = ['#5f6f3c', '#6b7a3f', '#55663a']; // verde-musgo (variações)
