// V5 — pacote W (pedido 115): monstros de terror do mestre. Dados puros (cliente, worker de pintura E servidor):
//  - opções do criador (corpo base, partes, cabeça, olhos, boca, arma, correntes, pele/material, movimento, sons);
//  - `normalizeHorror(h)` → recipe.horror (parâmetros de pintura do boneco 2,5D — characters/paint/horror.js);
//  - `normalizeDesign(d)` → projeto completo do monstro (aparência + sons + ficha), salvo pelo mestre na mesa;
//  - `designToRecipe(d)` → receita do boneco (media 'doll'); mesma aparência = mesma receita = mesmos quadros;
//  - `horrorStats(d)` → bloco de estatísticas no formato do bestiário (dnd/monsters.js) para a ficha;
//  - presets originais (arquétipos de terror — nenhum personagem de marca) e `randomDesign(seed)`.
// Sem importações: o pintor (worker) e o servidor usam este arquivo.

/** O monstro é pintado a 88% do quadro (sobra espaço para elmos, patas, asas e poses largas); a receita compensa a altura. */
export const HX_ZOOM = 0.88;
const pick = (v, list, d) => (list.some(x => x[0] === v) ? v : d);
const num = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(a, Math.min(b, n)) : d; };
const isColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const col = (c, d) => (isColor(c) ? c.toLowerCase() : d);

// ---------------------------------------------------------------- opções (id, rótulo)
export const BODIES = [
  ['humano', '🧍 Humanoide'], ['curvado', '🦴 Curvado e esquelético'], ['gigante', '🗿 Gigante pesado'], ['rastejante', '🕷️ Rastejante (de quatro)'],
  ['aranha', '🕸️ Aracnídeo (corpo de aranha)'], ['inseto', '🪲 Inseto de quitina (4 patas + tórax)'], ['serpente', '🐍 Cauda de serpente'], ['massa', '🫀 Massa amorfa de carne'], ['fantasma', '👻 Fantasma flutuante'],
];
/** Corpo base: forma do boneco, sem pernas humanas (desenhadas pelo pintor do terror), deslocamento vertical e movimento padrão. */
export const BODY_DEF = {
  humano: { muscle: 0.3, weight: 0.05, shoulders: 0.55, legs: 0.6, height: 2.0, idle: 'espasmos', walk: 'quebrado', run: 'frenetico' },
  curvado: { muscle: 0.12, weight: 0, shoulders: 0.4, legs: 0.7, height: 2.1, hunch: 0.75, limbs: 0.55, idle: 'balanco', walk: 'quebrado', run: 'frenetico' },
  gigante: { muscle: 0.95, weight: 0.65, shoulders: 1, legs: 0.45, height: 2.8, idle: 'balanco', walk: 'pesado', run: 'pesado' },
  rastejante: { muscle: 0.15, weight: 0, shoulders: 0.45, legs: 0.6, height: 1.8, limbs: 0.4, idle: 'rastejar', walk: 'rastejar', run: 'quatro' },
  aranha: { muscle: 0.25, weight: 0.05, shoulders: 0.5, legs: 0.5, height: 2.0, noLegs: true, idle: 'aranha', walk: 'aranha', run: 'aranha' },
  inseto: { muscle: 0.2, weight: 0, shoulders: 0.42, legs: 0.5, height: 1.6, noLegs: true, idle: 'aranha', walk: 'aranha', run: 'aranha' }, // V8 P4: tórax humanoide sobre 4 patas e abdômen de 3 segmentos (Enxame Quitinoso)
  serpente: { muscle: 0.35, weight: 0.05, shoulders: 0.55, legs: 0.5, height: 2.2, noLegs: true, drop: 0.17, idle: 'serpente', walk: 'serpente', run: 'serpente' },
  massa: { muscle: 0.5, weight: 0.7, shoulders: 0.7, legs: 0.5, height: 2.3, noLegs: true, drop: 0.2, idle: 'massa', walk: 'massa', run: 'massa' },
  fantasma: { muscle: 0.05, weight: 0, shoulders: 0.35, legs: 0.6, height: 1.9, noLegs: true, lift: 0.1, idle: 'flutuar', walk: 'flutuar', run: 'flutuar' },
};
export const HEADS = [
  ['humana', 'Rosto humano'], ['sem_rosto', 'Sem rosto (pele lisa)'], ['caveira', 'Caveira'], ['sem_cabeca', 'Sem cabeça (toco)'],
  ['elmo_sino', 'Elmo de sino (ferro)'], ['elmo_cunha', 'Elmo de cunha (lâmina)'], ['gaiola', 'Gaiola de ferro'], ['caixa', 'Caixa na cabeça'],
  ['saco', 'Saco costurado'], ['olhos', 'Cacho de olhos'], ['aberta', 'Cabeça que se abre (3 mandíbulas)'], ['dupla', 'Duas cabeças'], ['pescoco', 'Pescoço comprido'],
];
export const EYES = [['normais', 'Normais'], ['vazios', 'Órbitas vazias (escorrendo)'], ['brilho', 'Brilhando'], ['muitos', 'Olhos demais'], ['ciclope', 'Um olho só'], ['costurados', 'Costurados'], ['nenhum', 'Nenhum']];
export const MOUTHS = [['normal', 'Normal'], ['rasgada', 'Rasgada (orelha a orelha)'], ['mandibula', 'Mandíbula deslocada'], ['costurada', 'Costurada'], ['presas', 'Presas']];
export const FACES = [['grito', '😱 Grito'], ['sorriso', '😁 Sorriso arreganhado'], ['raiva', '🤬 Fúria'], ['vazio', '😶 Vazio'], ['dor', '😣 Agonia']];
export const HAIRS = [['nenhum', 'Careca'], ['ralo', 'Ralo, arrancado'], ['longo', 'Longo e preto (cobre o rosto)'], ['desgrenhado', 'Desgrenhado']];
export const WEAPONS = [['nenhuma', 'Nenhuma'], ['cutelo', 'Cutelo gigante'], ['lamina', 'Lâmina enorme'], ['marreta', 'Marreta'], ['gancho', 'Gancho de açougue'], ['bastao', 'Rifle de bastão energético']]; // V8 P-WAR: + bastão (Legião do Sepulcro)
export const WINGS = [['nenhuma', 'Nenhuma'], ['rasgadas', 'Asas rasgadas'], ['ossos', 'Asas de osso']];
export const CLOTHES = [['nenhuma', 'Nenhuma (pele)'], ['trapos', 'Trapos'], ['avental', 'Avental de açougueiro'], ['vestido', 'Vestido branco'], ['manto', 'Manto preto'], ['hospital', 'Roupa de hospital']];
export const MATERIALS = [
  ['pele', 'Pele'], ['palida', 'Pálida, cadavérica'], ['podre', 'Podre'], ['queimada', 'Queimada (brasas)'], ['costurada', 'Retalhos costurados'],
  ['mofo', 'Mofo'], ['veias', 'Veias saltadas'], ['quitina', 'Quitina lustrosa'], ['ossos', 'Ossos à mostra'], ['metal', 'Metal negro desgastado'], // V8 P-WAR: + metal
];
export const IDLES = [['espasmos', 'Espasmos'], ['balanco', 'Balançando, respirando pesado'], ['cabeca_gira', 'Cabeça girando'], ['rastejar', 'Agachado de quatro'], ['respira', 'Imóvel, respirando']];
export const WALKS = [['quebrado', 'Andar quebrado'], ['pesado', 'Pesado (pisadas)'], ['rastejar', 'Rastejar'], ['aranha_humana', 'De costas, como aranha'], ['normal', 'Normal']];
export const RUNS = [['frenetico', 'Corrida frenética'], ['quatro', 'Correr de quatro'], ['pesado', 'Investida pesada']];
export const PALETTE = ['#9a9488', '#cfc8bc', '#7d8a7a', '#6a5a50', '#b8a59a', '#4a4e58', '#3a2a2a', '#8a6a5a', '#dcd8e8', '#5a6a4a', '#2a2a2e', '#a07060'];

// ---------------------------------------------------------------- sons (por monstro)
/** Sintetizados próprios (horror/sounds.js), registrados no 🔊 Sons como "terror.<id>". */
export const SYNTHS = [
  ['stomp', 'Pisada pesada'], ['step', 'Passo descalço molhado'], ['skitter', 'Garras correndo'], ['chain', 'Corrente arrastando'], ['scrape', 'Lâmina raspando no chão'],
  ['growl', 'Rosnado'], ['growl_deep', 'Rosnado grave (gigante)'], ['scream', 'Grito humano distorcido'], ['shriek', 'Guincho agudo'], ['roar', 'Urro'],
  ['breath', 'Respiração rouca'], ['breath_wet', 'Respiração molhada'], ['wail', 'Lamento fantasma'], ['whisper', 'Sussurros'], ['clicks', 'Estalos de mandíbula'],
  ['gurgle', 'Gorgolejo'], ['slither', 'Escamas deslizando'], ['squelch', 'Carne se arrastando'], ['heartbeat', 'Coração batendo'],
];
export const SFX_SLOTS = [
  ['passo', '👣 Passos'], ['arrasto', '⛓️ Arrasto (corrente/arma)'], ['rosnado', '🐺 Rosnado'], ['grito', '😱 Grito'], ['respiracao', '😮‍💨 Respiração'], ['ambiente', '🌫️ Ambiente (perto)'],
];
/** Som padrão de cada espaço pelo corpo/arma (src 'auto'). */
export function autoSfx(d, slot) {
  const b = d.body;
  if (slot === 'passo') return b === 'gigante' ? 'stomp' : b === 'aranha' || b === 'inseto' || b === 'rastejante' ? 'skitter' : b === 'serpente' ? 'slither' : b === 'massa' ? 'squelch' : b === 'fantasma' ? null : (d.height || 2) > 2.5 ? 'stomp' : 'step';
  if (slot === 'arrasto') return d.chains > 0 ? 'chain' : d.weapon !== 'nenhuma' && d.drag ? 'scrape' : null;
  if (slot === 'rosnado') return b === 'gigante' || (d.height || 2) > 2.6 ? 'growl_deep' : b === 'aranha' || b === 'inseto' || d.head === 'olhos' ? 'clicks' : b === 'fantasma' ? 'whisper' : 'growl';
  if (slot === 'grito') return b === 'fantasma' ? 'wail' : b === 'gigante' ? 'roar' : b === 'aranha' || b === 'inseto' || b === 'rastejante' ? 'shriek' : 'scream';
  if (slot === 'respiracao') return b === 'massa' ? 'gurgle' : b === 'fantasma' ? null : (d.mouth === 'rasgada' || d.material === 'podre') ? 'breath_wet' : 'breath';
  if (slot === 'ambiente') return b === 'fantasma' ? 'wail' : d.head === 'olhos' || b === 'massa' ? 'heartbeat' : null;
  return null;
}
/** Um espaço de som: { src: 'auto'|'none'|'synth:<id>'|'game:<nome>'|'file:<url>', vol, rate, name? }. */
export function normalizeSfx(s) {
  const out = {};
  for (const [k] of SFX_SLOTS) {
    const v = s?.[k] || {};
    let src = typeof v.src === 'string' ? v.src.slice(0, 300) : 'auto';
    if (!/^(auto|none|synth:[a-z_]+|game:[\w.-]+|file:\/assets\/[^\s"'<>]+)$/.test(src)) src = 'auto';
    out[k] = { src, vol: num(v.vol, 0, 2, 1), rate: num(v.rate, 0.4, 2.5, 1) };
    if (typeof v.name === 'string' && src.startsWith('file:')) out[k].name = v.name.slice(0, 80);
  }
  return out;
}

// ---------------------------------------------------------------- projeto
export const DEFAULT_DESIGN = {
  v: 1, name: 'Criatura', seed: 1, body: 'humano', height: 2.0, fem: false,
  muscle: 0.3, fat: 0.05, limbs: 0.2, neck: 0, hunch: 0.15,
  arms: 2, head: 'humana', eyes: 'vazios', mouth: 'rasgada', face: 'grito', hair: 'ralo',
  ribs: false, stitches: false, spikes: false, bellyMouth: false, claws: true, tentacles: 0, wings: 'nenhuma',
  plates: false, blades: false, core: '', // V8 P-WAR: placas dorsais/ventrais de quitina, lâminas orgânicas nos braços, núcleo torácico luminoso
  weapon: 'nenhuma', drag: true, chains: 0, clothes: 'trapos',
  skin: '#9a9488', material: 'palida', blood: 0.45, glow: '', ghost: 0,
  idle: 'espasmos', walk: 'quebrado', run: 'frenetico',
  sfx: null, nd: 0, notes: '',
};
const BOOLS = ['fem', 'ribs', 'stitches', 'spikes', 'bellyMouth', 'claws', 'drag', 'plates', 'blades'];

/** Projeto completo (vem do cliente: o servidor também passa por aqui). */
export function normalizeDesign(input) {
  const o = input && typeof input === 'object' ? input : {};
  const d = { ...DEFAULT_DESIGN };
  d.name = typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 60) : d.name;
  d.seed = Number.isFinite(+o.seed) ? (Math.abs(Math.floor(+o.seed)) % 1e9) || 1 : 1;
  d.body = pick(o.body, BODIES, d.body);
  const B = BODY_DEF[d.body];
  d.height = num(o.height, 0.6, 5, B.height);
  d.muscle = num(o.muscle, 0, 1, B.muscle);
  d.fat = num(o.fat, 0, 1, B.weight);
  d.limbs = num(o.limbs, 0, 1, B.limbs ?? 0.2);
  d.neck = num(o.neck, 0, 1, 0);
  d.hunch = num(o.hunch, 0, 1, B.hunch ?? 0.15);
  d.arms = [2, 4, 6].includes(+o.arms) ? +o.arms : 2;
  d.head = pick(o.head, HEADS, d.head);
  d.eyes = pick(o.eyes, EYES, d.eyes);
  d.mouth = pick(o.mouth, MOUTHS, d.mouth);
  d.face = pick(o.face, FACES, d.face);
  d.hair = pick(o.hair, HAIRS, d.hair);
  for (const k of BOOLS) d[k] = o[k] === undefined ? DEFAULT_DESIGN[k] : !!o[k];
  d.tentacles = Math.round(num(o.tentacles, 0, 6, 0));
  d.wings = pick(o.wings, WINGS, 'nenhuma');
  d.weapon = pick(o.weapon, WEAPONS, 'nenhuma');
  d.chains = Math.round(num(o.chains, 0, 3, 0));
  d.clothes = pick(o.clothes, CLOTHES, d.clothes);
  d.skin = col(o.skin, d.skin);
  d.material = pick(o.material, MATERIALS, d.material);
  d.blood = num(o.blood, 0, 1, d.blood);
  d.glow = col(o.glow, '');
  d.core = col(o.core, ''); // V8 P-WAR
  if (o.frame === 'quitina' || o.frame === 'metal') d.frame = o.frame; // V8 P4: armação (membros/tronco de quitina ou de metal esquelético); sem a chave = desenho de antes
  d.ghost = num(o.ghost, 0, 1, d.body === 'fantasma' ? 0.45 : 0);
  d.idle = pick(o.idle, IDLES, B.idle === 'aranha' || B.idle === 'serpente' || B.idle === 'massa' || B.idle === 'flutuar' ? 'espasmos' : B.idle);
  d.walk = pick(o.walk, WALKS, B.walk === 'aranha' || B.walk === 'serpente' || B.walk === 'massa' || B.walk === 'flutuar' ? 'quebrado' : B.walk);
  d.run = pick(o.run, RUNS, B.run === 'aranha' || B.run === 'serpente' || B.run === 'massa' || B.run === 'flutuar' ? 'frenetico' : B.run);
  d.sfx = normalizeSfx(o.sfx);
  d.nd = Math.round(num(o.nd, 0, 20, 0) * 4) / 4; // 0 = automático
  d.notes = typeof o.notes === 'string' ? o.notes.slice(0, 600) : '';
  if (typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id)) d.id = o.id;
  return d;
}

/** recipe.horror: só o que muda o desenho/animação (o resto do projeto não entra na chave dos quadros). */
export function normalizeHorror(h) {
  if (!h || typeof h !== 'object') return null;
  const body = pick(h.body, BODIES, 'humano');
  return {
    body,
    arms: [2, 4, 6].includes(+h.arms) ? +h.arms : 2,
    head: pick(h.head, HEADS, 'humana'), eyes: pick(h.eyes, EYES, 'normais'), mouth: pick(h.mouth, MOUTHS, 'normal'), face: pick(h.face, FACES, 'vazio'),
    hair: pick(h.hair, HAIRS, 'nenhum'),
    limbs: num(h.limbs, 0, 1, 0), neck: num(h.neck, 0, 1, 0), hunch: num(h.hunch, 0, 1, 0),
    ribs: !!h.ribs, stitches: !!h.stitches, spikes: !!h.spikes, bellyMouth: !!h.bellyMouth, claws: !!h.claws,
    tentacles: Math.round(num(h.tentacles, 0, 6, 0)), wings: pick(h.wings, WINGS, 'nenhuma'),
    weapon: pick(h.weapon, WEAPONS, 'nenhuma'), drag: !!h.drag, chains: Math.round(num(h.chains, 0, 3, 0)),
    clothes: pick(h.clothes, CLOTHES, 'nenhuma'), material: pick(h.material, MATERIALS, 'pele'), blood: num(h.blood, 0, 1, 0),
    ghost: num(h.ghost, 0, 1, 0), idle: pick(h.idle, IDLES, 'espasmos'), walk: pick(h.walk, WALKS, 'quebrado'), run: pick(h.run, RUNS, 'frenetico'),
    // V8 P-WAR: só entram quando ligados (os monstros de antes mantêm a receita idêntica)
    ...(h.plates ? { plates: true } : {}), ...(h.blades ? { blades: true } : {}), ...(isColor(h.core) ? { core: h.core.toLowerCase() } : {}),
    ...(h.frame === 'quitina' || h.frame === 'metal' ? { frame: h.frame } : {}), // V8 P4
  };
}

/** Medidas do boneco alteradas pelo terror (braços compridos, pescoço) — chamado por rig.measure. */
export function horrorMeasure(D, h) {
  if (!h) return D;
  const L = h.limbs || 0;
  if (L > 0) { D.upper *= 1 + 0.42 * L; D.fore *= 1 + 0.5 * L; D.hand *= 1 + 0.35 * L; D.palmL *= 1 + 0.2 * L; }
  if (h.head === 'pescoco') D.neckLen *= 1 + 1.6 + 1.2 * (h.neck || 0);
  else if (h.neck > 0) D.neckLen *= 1 + 1.4 * h.neck;
  return D;
}

const HAIR_OF = { nenhum: ['bald', '#1a1612'], ralo: ['messy', '#3a3530'], longo: ['very_long', '#0c0b0d'], desgrenhado: ['dreads', '#1e1a18'] };
const CLOTHES_OF = {
  nenhuma: { top: { id: 'none' }, bottom: { id: 'none' }, shoes: { id: 'barefoot' } },
  trapos: { top: { id: 'tank', color: '#4a443a' }, bottom: { id: 'jeans_ripped', color: '#3a342c' }, shoes: { id: 'barefoot' } },
  avental: { top: { id: 'none' }, bottom: { id: 'trousers_med', color: '#2e2620' }, shoes: { id: 'boots', color: '#1e1814' } },
  vestido: { top: { id: 'dress_medieval', color: '#d8d6cc' }, bottom: { id: 'none' }, shoes: { id: 'barefoot' } },
  manto: { top: { id: 'robe_cult', color: '#141216' }, bottom: { id: 'none' }, shoes: { id: 'barefoot' } },
  hospital: { top: { id: 'scrubs', color: '#9aaa9a' }, bottom: { id: 'scrub_pants', color: '#8a9a8a' }, shoes: { id: 'barefoot' } },
};
const MAT_SKIN = { palida: '#cfc8bc', podre: '#7d8a6a', queimada: '#4a3a34', mofo: '#8a9a80', quitina: '#3a3a34', ossos: '#b8b0a0', metal: '#1c1d22' };

/** Receita do boneco 2,5D (characters/catalog.js normaliza; o pintor lê r.horror). */
export function designToRecipe(input) {
  const d = input && input.v ? input : normalizeDesign(input);
  const B = BODY_DEF[d.body];
  const [hair, hairColor] = HAIR_OF[d.hair] || HAIR_OF.nenhum;
  const skin = d.skin;
  const expr = { grito: 'scared', sorriso: 'happy', raiva: 'rage', vazio: 'neutral', dor: 'pain' }[d.face] || 'neutral';
  const feat = {};
  if (d.mouth === 'presas') feat.tusks = 'fangs';
  if (d.material === 'quitina') feat.pattern = 'chitin';
  if (d.material === 'ossos') feat.pattern = 'bone';
  if (d.glow || d.eyes === 'brilho' || d.core) feat.glow = d.glow || d.core || '#ff2a1a';
  return {
    name: d.name, seed: d.seed, base: d.fem ? 'fem' : 'masc',
    body: {
      skin, height: +(d.height / HX_ZOOM).toFixed(3), muscle: d.muscle, weight: d.fat, shoulders: B.shoulders + (d.body === 'gigante' ? 0 : d.muscle * 0.2),
      waist: d.fat > 0.4 ? 0.8 : 0.25, hips: d.fem ? 0.6 : 0.35, breasts: d.fem ? 0.25 : 0, butt: 0.3, legs: B.legs, age: d.material === 'palida' ? 0.7 : 0.45, neck: 0.5,
    },
    face: { shape: d.body === 'gigante' ? 'square' : 'long', eyes: 'deep', brows: 'scarred', nose: 'crooked', mouth: 'thin', ears: d.head === 'caveira' ? 'none' : 'normal', expression: expr, eyeColor: d.eyes === 'brilho' ? '#ffe0a0' : '#c8c0a8', jaw: 0.6, cheekbones: 0.9, eyeSize: 0.62, browThick: 0.2 },
    hair: { style: hair, color: hairColor, facial: 'none' },
    clothes: B.noLegs ? { ...(CLOTHES_OF[d.clothes] || CLOTHES_OF.nenhuma), bottom: { id: 'none' }, shoes: { id: 'barefoot' } } : CLOTHES_OF[d.clothes] || CLOTHES_OF.nenhuma,
    acc: {}, weapons: [], marks: [...(d.stitches ? ['stitches', 'scar_forehead'] : []), 'bags'],
    style: { light: d.body === 'fantasma' ? 'cold' : 'paranormal', outline: 0.75 },
    feat,
    horror: normalizeHorror({ ...d, skinHint: MAT_SKIN[d.material] }),
  };
}

// ---------------------------------------------------------------- ficha (formato do bestiário D&D)
const SIZES = [[1.2, 'Pequeno'], [2.3, 'Médio'], [3.3, 'Grande'], [99, 'Enorme']];
export const sizeOf = h => SIZES.find(([m]) => h < m)[1];
const mod = v => Math.floor((v - 10) / 2);
const sgn = n => (n >= 0 ? '+' : '') + n;
/** ND automático pelo corpo e pelas partes. */
export function autoNd(d) {
  let s = 1 + (d.height > 3 ? 4 : d.height > 2.4 ? 2 : d.height < 1.2 ? -0.5 : 0);
  if (d.body === 'gigante') s += 2; if (d.body === 'massa' || d.body === 'aranha' || d.body === 'inseto') s += 1.5; if (d.body === 'fantasma') s += 1;
  s += (d.arms - 2) * 0.5 + d.tentacles * 0.25 + d.chains * 0.3 + (d.weapon !== 'nenhuma' ? 1 : 0) + (d.wings !== 'nenhuma' ? 0.5 : 0);
  const n = Math.max(0.5, Math.min(14, s));
  return n < 1 ? 0.5 : Math.round(n);
}
const HIT_DIE = { Pequeno: 6, 'Médio': 8, Grande: 10, Enorme: 12 };
/** Bloco de estatísticas (mesmo formato dos monstros de dnd/monsters.js). */
export function horrorStats(input) {
  const d = input && input.v ? input : normalizeDesign(input);
  const nd = d.nd > 0 ? d.nd : autoNd(d);
  const size = sizeOf(d.height);
  const prof = Math.max(2, Math.ceil(Math.max(1, nd) / 4) + 1);
  const big = d.body === 'gigante' || d.height > 2.6;
  const at = {
    for: Math.round(Math.min(26, 10 + nd * 0.8 + d.muscle * 6 + (big ? 4 : 0))),
    des: Math.round(Math.min(22, (d.body === 'rastejante' || d.body === 'aranha' || d.body === 'inseto' || d.body === 'fantasma' ? 16 : big ? 9 : 13) + nd * 0.3)),
    con: Math.round(Math.min(24, 12 + nd * 0.6 + d.fat * 4 + (big ? 3 : 0))),
    int: d.body === 'massa' ? 3 : 6, sab: 12, car: d.body === 'fantasma' ? 16 : 8,
  };
  const dice = Math.max(2, Math.round(nd * 2.2 + (big ? 3 : 1)));
  const die = HIT_DIE[size];
  const conB = mod(at.con);
  const hp = `${dice}d${die}${conB ? ` ${conB > 0 ? '+' : '-'} ${Math.abs(conB * dice)}` : ''}`;
  const ac = Math.round(Math.min(19, 11 + nd * 0.35 + (d.material === 'quitina' ? 3 : d.material === 'metal' ? 2 : 0) + (d.plates ? 1 : 0) + (d.head.startsWith('elmo') ? 1 : 0)));
  const strB = mod(at.for), dexB = mod(at.des);
  const atk = prof + Math.max(strB, dexB);
  const dmgMod = n => (n ? ` ${n > 0 ? '+' : '-'} ${Math.abs(n)}` : '');
  const ddie = big ? 10 : 6;
  const attacks = [];
  if (d.weapon === 'cutelo') attacks.push(['Cutelo gigante', prof + strB, `${big ? 3 : 2}d10${dmgMod(strB)}`, 'cortante', 'corpo a corpo, 1,5 m — acerto crítico em 19–20']);
  if (d.weapon === 'lamina') attacks.push(['Lâmina enorme', prof + strB, `${big ? 4 : 3}d8${dmgMod(strB)}`, 'cortante', 'corpo a corpo, 3 m; arrasta a lâmina (desvantagem para se esconder)']);
  if (d.weapon === 'marreta') attacks.push(['Marreta', prof + strB, `${big ? 3 : 2}d12${dmgMod(strB)}`, 'concussão', 'corpo a corpo, 1,5 m — derruba (Força CD ' + (8 + prof + strB) + ')']);
  if (d.weapon === 'gancho') attacks.push(['Gancho de açougue', prof + strB, `2d8${dmgMod(strB)}`, 'perfurante', 'corpo a corpo, 3 m — puxa o alvo 3 m (agarrado)']);
  if (d.claws || d.arms > 2 || d.weapon === 'nenhuma') attacks.push([d.arms > 2 ? `Garras (${d.arms} braços)` : 'Garras', atk, `${Math.max(1, Math.round(nd / 3) + 1)}d${ddie}${dmgMod(Math.max(strB, dexB))}`, 'cortante', d.arms > 2 ? `${d.arms / 2} ataques por turno` : 'corpo a corpo, 1,5 m']);
  const covered = ['caixa', 'elmo_sino', 'elmo_cunha', 'saco', 'sem_cabeca', 'olhos'].includes(d.head);
  if ((!covered && ['rasgada', 'mandibula', 'presas'].includes(d.mouth)) || d.head === 'aberta' || d.bellyMouth) attacks.push(['Mordida', atk, `${Math.max(1, Math.round(nd / 4) + 1)}d${big ? 12 : 8}${dmgMod(strB)}`, 'perfurante', 'corpo a corpo, 1,5 m']);
  if (d.blades) attacks.push(['Lâminas orgânicas', prof + Math.max(strB, dexB), `${Math.max(1, Math.round(nd / 3) + 1)}d${ddie}${dmgMod(Math.max(strB, dexB))}`, 'cortante', `corpo a corpo, 2 m — ${Math.max(2, d.arms / 2 + 1)} ataques por turno com ${d.arms} braços`]); // V8 P-WAR
  if (d.weapon === 'bastao') attacks.push(['Rifle de bastão energético', prof + dexB, `${big ? 3 : 2}d8${dmgMod(dexB)}`, 'energia', 'à distância, 12/36 m — o brilho verde revela o atirador']); // V8 P-WAR
  if (d.chains > 0) attacks.push(['Correntes', atk, `${d.chains}d6${dmgMod(dexB)}`, 'concussão', 'corpo a corpo, 4,5 m — agarra (CD ' + (8 + prof + strB) + ')']);
  if (d.tentacles > 0) attacks.push(['Tentáculos', atk, `${Math.max(1, Math.ceil(d.tentacles / 2))}d6${dmgMod(strB)}`, 'concussão', 'corpo a corpo, 3 m — agarra e contém']);
  const dc = 8 + prof + mod(at.car);
  const traits = [['Presença Aterrorizante', `Quem começa o turno a até 9 m e o vê: Sabedoria CD ${dc} ou fica Amedrontado até o fim do próximo turno (imune por 24 h se passar).`]];
  if (d.body === 'fantasma') traits.push(['Incorpóreo', 'Atravessa criaturas e objetos (terreno difícil); resistência a dano de armas não mágicas.'], ['Aparição', 'Pode ficar invisível como ação bônus até atacar.']);
  if (d.body === 'aranha' || d.body === 'inseto' || d.body === 'rastejante') traits.push(['Escalada Aracnídea', 'Escala paredes e tetos sem teste, de cabeça para baixo.']);
  if (d.body === 'massa') traits.push(['Massa Disforme', 'Vantagem contra ser agarrado ou derrubado; regenera 5 PV por turno se não sofrer fogo.']);
  if (d.body === 'serpente') traits.push(['Bote', 'Se mover 6 m em linha reta antes de atacar, o alvo faz Força CD ' + (8 + prof + strB) + ' ou cai.']);
  if (d.chains > 0 || (d.weapon !== 'nenhuma' && d.drag)) traits.push(['Arrasto Anunciado', 'O som de metal arrastando é ouvido a 30 m: não consegue se esconder enquanto anda.']);
  if (d.head === 'sem_cabeca' || d.head === 'olhos' || d.head === 'sem_rosto') traits.push(['Sentidos Estranhos', 'Percebe sem olhos (sentido sísmico 18 m); imune a cegueira.']);
  if (d.plates || d.material === 'quitina') traits.push(['Carapaça Lustrosa', 'Placas sobrepostas: resistência a dano cortante e perfurante de armas não mágicas.']); // V8 P-WAR
  if (d.material === 'metal') traits.push(['Constructo de Metal Negro', 'Imune a veneno, doença e medo; vulnerável a dano elétrico. O núcleo verde pulsa: golpes no peito têm vantagem.']); // V8 P-WAR
  if (d.material === 'queimada') traits.push(['Brasas', 'Quem o toca ou acerta com ataque corpo a corpo sofre 1d6 de fogo.']);
  if (d.material === 'podre' || d.material === 'mofo') traits.push(['Fedor', `Criaturas a 1,5 m no começo do turno: Constituição CD ${8 + prof + mod(at.con)} ou Envenenadas.`]);
  const actions = [['Grito Horrendo (recarga 5–6)', `Todos a 18 m que ouvem: Sabedoria CD ${dc} ou ficam Amedrontados por 1 minuto (repetem no fim de cada turno).`]];
  if (d.arms > 2) actions.push(['Multiataque', `Faz ${Math.min(3, d.arms / 2 + (d.weapon !== 'nenhuma' ? 1 : 0))} ataques.`]);
  const speed = { andar: d.body === 'gigante' ? 9 : d.body === 'rastejante' || d.body === 'aranha' || d.body === 'inseto' ? 12 : d.body === 'massa' ? 6 : 9 };
  if (d.body === 'aranha' || d.body === 'inseto' || d.body === 'rastejante') speed.escalada = speed.andar;
  if (d.body === 'fantasma') speed.voo = 12;
  if (d.wings !== 'nenhuma') speed.voo = Math.max(speed.voo || 0, 12);
  return {
    id: 'terror:' + (d.id || 'x'), name: d.name, nd, type: d.body === 'fantasma' ? 'Morto-vivo (assombração)' : d.body === 'massa' ? 'Aberração' : 'Aberração (terror)', size,
    align: 'Caótico e Mau', ac, acNote: d.material === 'quitina' ? 'carapaça' : d.head.startsWith('elmo') ? 'elmo de ferro, pele grossa' : 'pele grossa', hp, speed,
    at, senses: `Visão no escuro 36 m${traits.some(t => t[0] === 'Sentidos Estranhos') ? ', sentido sísmico 18 m' : ''}, Percepção passiva ${10 + mod(at.sab) + prof}`,
    langs: '—', resist: d.body === 'fantasma' ? 'necrótico; armas não mágicas' : big ? 'concussão de armas não mágicas' : '',
    traits, attacks: attacks.length ? attacks : [['Pancada', atk, `1d${ddie}${dmgMod(strB)}`, 'concussão', 'corpo a corpo, 1,5 m']], actions,
    height: d.height, prof, dc, sgnAtk: sgn(atk),
  };
}

// ---------------------------------------------------------------- presets (arquétipos originais)
const P = (id, name, o, blurb) => ({ id, name, blurb, design: normalizeDesign({ ...o, name, id }) });
export const PRESETS = [
  P('carrasco', 'Carrasco de Ferro', { body: 'gigante', height: 2.8, muscle: 0.95, fat: 0.4, head: 'elmo_sino', eyes: 'nenhum', clothes: 'avental', skin: '#8a8278', material: 'palida', blood: 0.75, weapon: 'lamina', drag: true, walk: 'pesado', run: 'pesado', idle: 'balanco', face: 'vazio', hair: 'nenhum', stitches: true, claws: false, seed: 11 }, 'Gigante de elmo de sino que arrasta uma lâmina maior que um homem.'),
  P('acougueiro', 'Açougueiro', { body: 'gigante', height: 2.6, muscle: 0.7, fat: 0.95, head: 'saco', eyes: 'costurados', mouth: 'costurada', clothes: 'avental', skin: '#b8a090', material: 'costurada', blood: 0.9, weapon: 'cutelo', drag: true, chains: 2, walk: 'pesado', run: 'pesado', idle: 'balanco', face: 'raiva', hair: 'nenhum', stitches: true, bellyMouth: true, claws: false, seed: 23 }, 'Barriga costurada, saco na cabeça, cutelo e correntes com ganchos.'),
  P('sem_rosto', 'Coisa sem Rosto', { body: 'humano', height: 2.5, muscle: 0.1, fat: 0, limbs: 0.9, hunch: 0.3, arms: 4, head: 'sem_rosto', eyes: 'nenhum', mouth: 'normal', clothes: 'nenhuma', skin: '#dcd8d0', material: 'palida', blood: 0.1, walk: 'quebrado', run: 'frenetico', idle: 'cabeca_gira', face: 'vazio', hair: 'nenhum', seed: 37 }, 'Alta demais, quatro braços compridos, cabeça lisa que gira devagar.'),
  P('noiva', 'Noiva Afogada', { body: 'fantasma', height: 1.75, fem: true, muscle: 0, fat: 0, limbs: 0.35, head: 'humana', eyes: 'vazios', mouth: 'mandibula', clothes: 'vestido', skin: '#cfd6dc', material: 'palida', blood: 0.15, ghost: 0.5, glow: '', face: 'grito', hair: 'longo', claws: true, seed: 41 }, 'Vestido encharcado, cabelo no rosto, a mandíbula cai quando ela grita.'),
  P('rastejante', 'Rastejante do Porão', { body: 'rastejante', height: 1.7, muscle: 0.1, fat: 0, limbs: 0.55, head: 'humana', eyes: 'vazios', mouth: 'rasgada', clothes: 'hospital', skin: '#a8a29a', material: 'veias', blood: 0.5, walk: 'aranha_humana', run: 'quatro', idle: 'rastejar', face: 'sorriso', hair: 'longo', seed: 53 }, 'Paciente que anda de costas como aranha e corre de quatro sorrindo.'),
  P('mae_aranha', 'Mãe-Aranha', { body: 'aranha', height: 2.3, fem: true, muscle: 0.2, arms: 4, head: 'humana', eyes: 'muitos', mouth: 'presas', clothes: 'nenhuma', skin: '#6a5a50', material: 'quitina', blood: 0.3, glow: '#ff3020', face: 'raiva', hair: 'desgrenhado', claws: true, seed: 61 }, 'Torso humano sobre um corpo de aranha, olhos demais e quatro braços.'),
  P('serpente', 'Serpente de Carne', { body: 'serpente', height: 2.6, muscle: 0.4, head: 'aberta', eyes: 'nenhum', mouth: 'normal', clothes: 'nenhuma', skin: '#8a6a5a', material: 'veias', blood: 0.6, ribs: true, tentacles: 2, face: 'grito', claws: true, seed: 71 }, 'A cabeça se abre em três mandíbulas; costelas expostas e cauda de carne.'),
  P('massa', 'Massa Faminta', { body: 'massa', height: 2.4, muscle: 0.4, fat: 0.8, arms: 6, head: 'olhos', eyes: 'muitos', mouth: 'rasgada', clothes: 'nenhuma', skin: '#a07060', material: 'podre', blood: 0.8, tentacles: 4, bellyMouth: true, face: 'grito', claws: true, seed: 83 }, 'Monte de carne com seis braços, bocas e um cacho de olhos no lugar da cabeça.'),
  P('sem_cabeca', 'Decapitado Acorrentado', { body: 'humano', height: 2.2, muscle: 0.8, fat: 0.2, head: 'sem_cabeca', eyes: 'nenhum', clothes: 'trapos', skin: '#7d6a60', material: 'pele', blood: 0.85, chains: 3, bellyMouth: true, walk: 'pesado', run: 'frenetico', idle: 'espasmos', claws: false, seed: 97 }, 'Sem cabeça, uma boca na barriga e três correntes arrastando.'),
  P('gemeos', 'Gêmeos Costurados', { body: 'humano', height: 2.1, muscle: 0.35, arms: 4, head: 'dupla', eyes: 'vazios', mouth: 'costurada', clothes: 'hospital', skin: '#b8a59a', material: 'costurada', blood: 0.4, stitches: true, walk: 'quebrado', run: 'frenetico', idle: 'espasmos', face: 'dor', hair: 'ralo', seed: 101 }, 'Dois corpos costurados num só: duas cabeças, quatro braços, um andar quebrado.'),
  P('anjo', 'Anjo Carbonizado', { body: 'curvado', height: 2.4, muscle: 0.2, limbs: 0.6, head: 'caveira', eyes: 'brilho', glow: '#ff6a10', mouth: 'presas', clothes: 'manto', skin: '#4a3a34', material: 'queimada', blood: 0.2, wings: 'rasgadas', spikes: true, walk: 'quebrado', run: 'frenetico', idle: 'balanco', face: 'raiva', seed: 113 }, 'Caveira em brasa, asas rasgadas e espinhos de osso nas costas.'),
  P('caixa', 'Criança da Caixa', { body: 'humano', height: 1.05, muscle: 0, fat: 0.1, limbs: 0.5, hunch: 0.2, head: 'caixa', eyes: 'nenhum', clothes: 'trapos', skin: '#cfc8bc', material: 'palida', blood: 0.35, weapon: 'gancho', drag: false, walk: 'quebrado', run: 'quatro', idle: 'cabeca_gira', face: 'vazio', hair: 'nenhum', seed: 127 }, 'Pequena, com uma caixa de papelão na cabeça e um gancho na mão.'),
  P('pescoco', 'Pescoço Comprido', { body: 'humano', height: 3.0, muscle: 0.05, fat: 0, limbs: 1, neck: 1, hunch: 0.1, head: 'pescoco', eyes: 'vazios', mouth: 'rasgada', clothes: 'manto', skin: '#c8c4b8', material: 'palida', blood: 0.25, walk: 'quebrado', run: 'frenetico', idle: 'cabeca_gira', face: 'sorriso', hair: 'longo', seed: 139 }, 'Três metros, braços até o chão e um sorriso que vai de orelha a orelha.'),
  P('cao', 'Cão de Carne', { body: 'rastejante', height: 1.5, muscle: 0.5, fat: 0, limbs: 0.3, head: 'caveira', eyes: 'nenhum', mouth: 'mandibula', clothes: 'nenhuma', skin: '#9a5a50', material: 'veias', blood: 0.9, ribs: true, spikes: true, walk: 'rastejar', run: 'quatro', idle: 'rastejar', face: 'raiva', seed: 151 }, 'Corre de quatro, costelas para fora, mandíbula pendurada.'),
  P('enxame', 'Enxame de Olhos', { body: 'curvado', height: 2.3, muscle: 0.1, limbs: 0.8, arms: 4, head: 'olhos', eyes: 'muitos', clothes: 'trapos', skin: '#8a9a80', material: 'mofo', blood: 0.3, tentacles: 3, walk: 'quebrado', run: 'frenetico', idle: 'espasmos', seed: 163 }, 'Mofo, tentáculos e um cacho de olhos que piscam fora de ritmo.'),
];
export const presetById = id => PRESETS.find(p => p.id === id) || null;

// ---------------------------------------------------------------- aleatório (do simples ao bizarro)
function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const ADJ = ['Faminto', 'Pálido', 'Costurado', 'Sem Nome', 'do Poço', 'da Fornalha', 'Retorcido', 'do Hospício', 'Afogado', 'Que Ri', 'do Porão', 'Quebrado', 'Que Sussurra', 'Esfolado'];
const NOUN = { humano: ['Vulto', 'Hóspede', 'Penitente', 'Andarilho'], curvado: ['Espantalho', 'Corcunda', 'Velho'], gigante: ['Carniceiro', 'Colosso', 'Algoz'], rastejante: ['Rastejante', 'Lacaio', 'Cão'], aranha: ['Tecelã', 'Aranha', 'Matriarca'], inseto: ['Zangão', 'Besouro', 'Ceifeiro'], serpente: ['Serpente', 'Verme', 'Enguia'], massa: ['Massa', 'Tumor', 'Amálgama'], fantasma: ['Aparição', 'Lamento', 'Viúva'] };
/** Monstro aleatório. level 0 = simples … 1 = bizarro (mais partes). */
export function randomDesign(seed = Date.now() % 1e9, level = 0.6) {
  const r = rng(seed);
  const one = list => list[Math.floor(r() * list.length)][0];
  const chance = p => r() < p * (0.4 + level);
  const body = one(BODIES.filter(b => b[0] !== 'inseto')); // V8 P4: o inseto só entra por escolha (os sorteios por semente de antes não mudam)
  const B = BODY_DEF[body];
  const d = {
    seed, body, fem: r() < 0.35, height: +(B.height * (0.75 + r() * 0.5)).toFixed(2), muscle: r(), fat: r() * (body === 'massa' ? 1 : 0.6), limbs: r() * (0.4 + level * 0.6), hunch: r() * 0.6,
    arms: chance(0.45) ? (chance(0.35) ? 6 : 4) : 2, head: chance(0.7) ? one(HEADS) : 'humana', eyes: one(EYES), mouth: one(MOUTHS), face: one(FACES), hair: one(HAIRS),
    ribs: chance(0.3), stitches: chance(0.35), spikes: chance(0.25), bellyMouth: chance(0.2), claws: r() < 0.7, tentacles: chance(0.3) ? 1 + Math.floor(r() * 5) : 0,
    wings: chance(0.15) ? one(WINGS.slice(1)) : 'nenhuma', weapon: chance(0.4) ? one(WEAPONS.slice(1)) : 'nenhuma', drag: r() < 0.7, chains: chance(0.3) ? 1 + Math.floor(r() * 3) : 0,
    clothes: one(CLOTHES), skin: PALETTE[Math.floor(r() * PALETTE.length)], material: one(MATERIALS), blood: r(), glow: r() < 0.25 ? ['#ff2a1a', '#7aff60', '#60c8ff', '#ffb020'][Math.floor(r() * 4)] : '',
    idle: one(IDLES), walk: one(WALKS), run: one(RUNS),
  };
  if (d.head === 'pescoco') d.neck = 0.4 + r() * 0.6;
  if (body === 'fantasma') { d.ghost = 0.3 + r() * 0.3; d.weapon = 'nenhuma'; d.chains = Math.min(d.chains, 1); }
  if (body === 'rastejante') { d.walk = r() < 0.5 ? 'rastejar' : 'aranha_humana'; d.run = 'quatro'; d.idle = 'rastejar'; d.weapon = 'nenhuma'; }
  if (d.walk === 'rastejar' || d.walk === 'aranha_humana' || d.idle === 'rastejar') { if (body !== 'rastejante') { d.walk = 'quebrado'; if (d.idle === 'rastejar') d.idle = 'espasmos'; } }
  if (d.run === 'quatro' && body !== 'rastejante' && body !== 'humano') d.run = 'frenetico';
  const nouns = NOUN[body];
  d.name = `${nouns[Math.floor(r() * nouns.length)]} ${ADJ[Math.floor(r() * ADJ.length)]}`;
  return normalizeDesign(d);
}
