// V8 W2 (H, item 45) — criaturas alienígenas da guerra GENÉRICA como monstros criáveis. Cinco tipos originais (enxame,
// brutamontes, atirador de esporos, voador e colosso). Cada um é um projeto do monstro de terror (horror/spec.js): a
// aparência, as animações de parado/andar/correr e a ficha saem do mesmo pipeline já existente, sem shader novo.
// Só dados + criação de token: o criador de monstros (horror/creator.js) lista WAR_CREATURE_PRESETS ao lado dos
// arquétipos de terror. Nenhum nome, símbolo ou desenho de franquia.
import { normalizeDesign, designToRecipe, horrorStats, HX_ZOOM } from '../horror/spec.js';
import { createEntity } from '../shared/entities.js';

const r3 = v => Math.round(v * 1000) / 1000;
const P = (id, name, blurb, o, extra = {}) => ({ id, name, blurb, design: normalizeDesign({ ...o, name, id }), extra });

/**
 * Arquétipos. `extra` acrescenta à ficha (ataques e traços que o projeto de terror não modela).
 * body: rastejante (enxame), gigante (brutamontes), curvado (atirador), fantasma (voador), massa (colosso).
 */
export const WAR_CREATURE_PRESETS = [
  P('war_enxame', 'Enxame Triturador', 'Pequenos, de quatro, atacam em bando. Cada um é fraco; juntos, não.',
    { body: 'rastejante', height: 1.1, muscle: 0.1, limbs: 0.5, arms: 4, head: 'olhos', eyes: 'muitos', mouth: 'presas', clothes: 'nenhuma', skin: '#5a6a4a', material: 'quitina', blood: 0.2, claws: true, idle: 'rastejar', walk: 'rastejar', run: 'quatro', face: 'raiva', hair: 'nenhum', nd: 1, seed: 201 },
    { attacks: [['Mordidas em bando', '+3', '1d6 por criatura no alcance', 'perfurante', 'corpo a corpo, 1,5 m; +1 dado por outra criatura adjacente ao alvo']], traits: [['Enxame', 'Ocupa até 3 m²; metade do dano por armas de área, e não cai com ataques de um alvo só.']] }),
  P('war_brutamontes', 'Brutamontes Blindado', 'Gigante de placas de casco, com marreta de metal e brilho verde nos olhos.',
    { body: 'gigante', height: 2.9, muscle: 0.95, fat: 0.4, head: 'elmo_cunha', eyes: 'brilho', mouth: 'mandibula', clothes: 'nenhuma', skin: '#4a5a4a', material: 'quitina', weapon: 'marreta', spikes: true, walk: 'pesado', run: 'pesado', idle: 'balanco', face: 'raiva', hair: 'nenhum', glow: '#8dff5a', blood: 0.5, seed: 211 },
    { traits: [['Placas de Casco', 'Resistência a dano por armas de fogo comuns (metade do dano).']] }),
  P('war_esporos', 'Atirador de Esporos', 'Curvado, de olhos demais. Solta nuvens de esporos que ardem nos pulmões.',
    { body: 'curvado', height: 2.3, hunch: 0.6, head: 'olhos', eyes: 'muitos', mouth: 'normal', arms: 2, claws: false, material: 'mofo', skin: '#8a9a6a', glow: '#9aff5a', idle: 'balanco', walk: 'quebrado', run: 'frenetico', face: 'sorriso', hair: 'nenhum', blood: 0.1, seed: 221 },
    { actions: [['Nuvem de esporos (recarga 5–6)', 'Área de 3 m a até 18 m: Constituição CD 13 ou fica Envenenado e perde 2d6 PV no fim de cada turno (metade se passar).']] }),
  P('war_voador', 'Voador de Asas Ósseas', 'Flutua com asas de osso. Mergulha, ataca e volta para o alto.',
    { body: 'fantasma', height: 1.9, wings: 'ossos', head: 'caveira', eyes: 'brilho', glow: '#7fe7ff', material: 'ossos', ghost: 0.3, clothes: 'nenhuma', claws: true, face: 'vazio', hair: 'nenhum', blood: 0.1, seed: 231 },
    { actions: [['Mergulho', 'Voa 9 m em linha reta e ataca: +2 no acerto e 2d8 de dano concussivo; depois se afasta 6 m.']] }),
  P('war_colosso', 'Colosso de Carne', 'Monte de carne com seis braços e bocas. Quase quatro metros; anda como um prédio caindo.',
    { body: 'massa', height: 4.2, muscle: 0.6, fat: 0.9, arms: 6, tentacles: 4, head: 'olhos', eyes: 'muitos', mouth: 'rasgada', bellyMouth: true, clothes: 'nenhuma', skin: '#7a5a4a', material: 'podre', blood: 0.6, face: 'grito', claws: true, hair: 'nenhum', nd: 10, seed: 241 },
    { traits: [['Pisada Sísmica', 'Quem está no chão a 6 m sente a pisada: teste de Força CD 14 ou cai.']] }),
];
export const warCreaturePreset = id => WAR_CREATURE_PRESETS.find(p => p.id === id) || FACTION_CREATURE_PRESETS.find(p => p.id === id) || null; // V8 P-WAR: + criaturas das facções

// ---------------------------------------------------------------- V8 P-WAR (4.2): criaturas das facções Enxame Quitinoso e Legião do Sepulcro
// Lista SEPARADA de WAR_CREATURE_PRESETS (os sorteios dos mapas de antes não mudam). Cada preset tem 3 variações de cor (`skins`/`glows`).
const FP = (id, faction, name, blurb, o, extra = {}, skins = [], glows = []) => ({ id, faction, name, blurb, design: normalizeDesign({ ...o, name, id }), extra, skins, glows });
export const FACTION_CREATURE_PRESETS = [
  // Enxame Quitinoso: exoesqueleto lustroso (rugosidade 0,25), placas dorsais sobrepostas, lâminas orgânicas, bio-luminescência nas frestas
  FP('enx_zangao', 'enxame', 'Zangão Quitinoso', 'Inseto de quatro patas e abdômen segmentado, com tórax erguido, carapaça lustrosa e lâminas curvas nos braços. Ataca em bando.',
    { body: 'inseto', height: 1.6, muscle: 0.3, limbs: 0.5, arms: 2, head: 'caveira', eyes: 'brilho', mouth: 'presas', clothes: 'nenhuma', skin: '#2c3a2a', material: 'quitina', frame: 'quitina', plates: true, blades: true, glow: '#9aff6a', blood: 0.1, face: 'raiva', hair: 'nenhum', nd: 1, seed: 301 },
    { traits: [['Enxame', 'Vantagem no ataque se outro Zangão estiver a 1,5 m do alvo.']] }, ['#2c3a2a', '#33283f', '#3a2e20'], ['#9aff6a', '#c86aff', '#ffb84a']),
  FP('enx_guerreiro', 'enxame', 'Guerreiro do Enxame', 'Bípede curvado de quatro braços: dois com lâminas orgânicas, placas nas costas e brilho nas frestas.',
    { body: 'curvado', height: 2.2, muscle: 0.55, limbs: 0.6, hunch: 0.7, arms: 4, head: 'caveira', eyes: 'brilho', mouth: 'presas', clothes: 'nenhuma', skin: '#33283f', material: 'quitina', frame: 'quitina', plates: true, blades: true, spikes: true, glow: '#c86aff', blood: 0.1, idle: 'balanco', walk: 'quebrado', run: 'frenetico', face: 'raiva', hair: 'nenhum', nd: 3, seed: 311 },
    {}, ['#33283f', '#2c3a2a', '#3a2e20'], ['#c86aff', '#9aff6a', '#ffb84a']),
  FP('enx_carapaca', 'enxame', 'Carapaça do Enxame', 'Gigante blindado de placas sobrepostas e lâminas grandes. Pisa devagar e não recua.',
    { body: 'gigante', height: 3.0, muscle: 0.9, fat: 0.3, arms: 4, head: 'caveira', eyes: 'brilho', mouth: 'presas', clothes: 'nenhuma', skin: '#3a2e20', material: 'quitina', frame: 'quitina', plates: true, blades: true, glow: '#ffb84a', blood: 0.1, walk: 'pesado', run: 'pesado', idle: 'balanco', face: 'raiva', hair: 'nenhum', nd: 6, seed: 321 },
    {}, ['#3a2e20', '#33283f', '#2c3a2a'], ['#ffb84a', '#c86aff', '#9aff6a']),
  FP('enx_alado', 'enxame', 'Ceifador Alado', 'Flutua sobre asas de inseto, com lâminas orgânicas. Mergulha e volta ao alto.',
    { body: 'curvado', height: 1.9, muscle: 0.3, hunch: 0.5, arms: 2, wings: 'ossos', head: 'caveira', eyes: 'brilho', mouth: 'presas', clothes: 'nenhuma', skin: '#2c3a2a', material: 'quitina', frame: 'quitina', plates: true, blades: true, glow: '#7dffd0', blood: 0.1, face: 'raiva', hair: 'nenhum', nd: 3, seed: 331 },
    {}, ['#2c3a2a', '#33283f', '#3a2e20'], ['#7dffd0', '#c86aff', '#ffb84a']),
  // Legião do Sepulcro: autômatos esqueléticos de metal negro desgastado, postura curvada, olhos e núcleo verde-neon, rifles de bastão
  FP('sep_automato', 'sepulcro', 'Autômato do Sepulcro', 'Esqueleto mecânico de metal negro, curvado, com olhos e núcleo verde-neon e um rifle de bastão energético.',
    { body: 'curvado', height: 2.2, muscle: 0.3, limbs: 0.6, hunch: 0.7, arms: 2, head: 'caveira', eyes: 'brilho', mouth: 'normal', clothes: 'nenhuma', skin: '#1c1d22', material: 'metal', frame: 'metal', ribs: true, claws: true, core: '#39ff14', glow: '#39ff14', weapon: 'bastao', drag: false, blood: 0, idle: 'balanco', walk: 'quebrado', run: 'frenetico', face: 'vazio', hair: 'nenhum', nd: 2, seed: 341 },
    { actions: [['Rajada de bastão (recarga 4–6)', 'Linha de 18 m: Destreza CD 12 ou 2d8 de dano de energia.']] }, ['#1c1d22', '#202228', '#18191d'], ['#39ff14', '#39ff14', '#7dff6a']),
  FP('sep_ceifador', 'sepulcro', 'Ceifador de Metal', 'Quatro braços de lâminas de metal negro; avança curvado e silencioso, com o núcleo verde pulsando.',
    { body: 'curvado', height: 2.3, muscle: 0.4, limbs: 0.9, hunch: 0.75, arms: 4, head: 'caveira', eyes: 'brilho', mouth: 'normal', clothes: 'nenhuma', skin: '#1c1d22', material: 'metal', frame: 'metal', ribs: true, blades: true, core: '#39ff14', glow: '#39ff14', blood: 0, idle: 'balanco', walk: 'quebrado', run: 'frenetico', face: 'vazio', hair: 'nenhum', nd: 4, seed: 351 },
    {}, ['#1c1d22', '#202228', '#18191d'], ['#39ff14', '#39ff14', '#7dff6a']),
  FP('sep_colosso', 'sepulcro', 'Colosso Sepulcral', 'Armação gigante de metal negro, de elmo em cunha, com rifle de bastão pesado e núcleo verde no peito.',
    { body: 'gigante', height: 2.9, muscle: 0.85, fat: 0.3, head: 'caveira', eyes: 'brilho', mouth: 'normal', clothes: 'nenhuma', skin: '#202228', material: 'metal', frame: 'metal', ribs: true, core: '#39ff14', glow: '#39ff14', weapon: 'bastao', drag: false, spikes: true, blood: 0, walk: 'pesado', run: 'pesado', idle: 'balanco', face: 'vazio', hair: 'nenhum', nd: 6, seed: 361 },
    {}, ['#202228', '#1c1d22', '#18191d'], ['#39ff14', '#39ff14', '#7dff6a']),
];
/** Criatura de um papel de mapa (soldier/sergeant/heavy/officer/sniper/medic) da facção, com a variação `k` (cor da carapaça e do brilho). */
const CREATURE_OF = { enxame: { soldier: 'enx_zangao', sergeant: 'enx_guerreiro', heavy: 'enx_carapaca', officer: 'enx_carapaca', sniper: 'enx_alado', medic: 'enx_zangao', beast: 'enx_zangao' }, sepulcro: { soldier: 'sep_automato', sergeant: 'sep_ceifador', heavy: 'sep_colosso', officer: 'sep_colosso', sniper: 'sep_automato', medic: 'sep_automato', beast: 'sep_automato' } };
const _variants = new Map();
export function creatureForRole(faction, role, k = 0) {
  const id = CREATURE_OF[faction]?.[role] || CREATURE_OF[faction]?.soldier;
  const p = FACTION_CREATURE_PRESETS.find(x => x.id === id) || FACTION_CREATURE_PRESETS[0], v = Math.abs(k) % 3, key = id + '|' + v;
  let o = _variants.get(key);
  if (!o) { o = { ...p, design: normalizeDesign({ ...p.design, skin: p.skins[v] || p.design.skin, glow: p.glows[v] || p.design.glow, core: p.design.core ? (p.glows[v] || p.design.core) : '', seed: p.design.seed + v * 17, id }) }; _variants.set(key, o); }
  return o;
}
/** Receita do boneco de uma criatura de facção. */
export const factionCreatureRecipe = design => warCreatureRecipe(design);
/** Token de uma criatura de facção para um papel do mapa (variação `k`: cor da carapaça/brilho); mesmo formato de warCreatureToken. */
export function factionCreatureToken(faction, role, k, { x = 0, y = 0, z = 0, facing = 0, level = 0, groupId = null, hostile = true } = {}) {
  const p = creatureForRole(faction, role, k), recipe = warCreatureRecipe(p.design);
  const H = recipe.body.height * 1.25 * HX_ZOOM;
  return createEntity('token', {
    name: p.name, position: [r3(x), r3(y + 0.02), r3(z)], facing: r3(facing), disposition: hostile ? 'hostile' : 'neutral',
    level, ...(groupId ? { groupId } : {}), showName: false, vision: { enabled: false, range: 10, mode: 'normal' },
    media: { type: 'doll', recipe }, size: [r3(H * 0.72), r3(H)], collider: { radius: r3(Math.max(0.25, p.design.height * 0.2)), height: r3(p.design.height) },
  });
}

/** Receita do boneco: a do terror, com luz fria (o terror força a paranormal) e sangue moderado. */
export function warCreatureRecipe(design) {
  const r = designToRecipe(design);
  r.style = { ...(r.style || {}), light: 'cold' };
  r.horror = { ...(r.horror || {}), blood: Math.min(r.horror?.blood ?? 0.3, 0.5) };
  return r;
}

/** Ficha no formato do bestiário: horrorStats + ataques e traços próprios do preset. */
export function warCreatureSheet(id) {
  const p = warCreaturePreset(id);
  if (!p) return null;
  const s = horrorStats(p.design);
  return {
    ...s,
    attacks: [...s.attacks, ...(p.extra.attacks || [])],
    traits: [...s.traits, ...(p.extra.traits || [])],
    actions: [...s.actions, ...(p.extra.actions || [])],
  };
}

/** Token do monstro (mídia 'doll' com a receita acima), hostil por padrão. */
export function warCreatureToken(id, { x = 0, y = 0, z = 0, facing = 0, level = 0, groupId = null, hostile = true } = {}) {
  const p = warCreaturePreset(id);
  if (!p) return null;
  const recipe = warCreatureRecipe(p.design);
  const H = recipe.body.height * 1.25 * HX_ZOOM; // altura do quadro do monstro
  return createEntity('token', {
    name: p.name, position: [r3(x), r3(y + 0.02), r3(z)], facing: r3(facing), disposition: hostile ? 'hostile' : 'neutral',
    level, ...(groupId ? { groupId } : {}), showName: false, vision: { enabled: false, range: 10, mode: 'normal' },
    media: { type: 'doll', recipe }, size: [r3(H * 0.72), r3(H)], collider: { radius: r3(Math.max(0.25, p.design.height * 0.2)), height: r3(p.design.height) },
  });
}
