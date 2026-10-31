// V5 (pacote O, itens 108, 92, 94, 95, 107, 109) — TEMPERATURA: modelo puro (cliente e servidor).
//
// Barras (base registerNeed do pacote N): 'cold' (🥶 Frio) e 'heat' (🥵 Calor), 0–100, simuladas no SERVIDOR
// (server/mods/temperature.js) seguindo a temperatura SENTIDA pelo token:
//   ambiente do lugar (clima/estação/hora da cena, chuva/neve/vento ao ar livre, dentro × fora de casa)
//   + fontes (fogueiras/lareiras, objetos pegando fogo, ar-condicionado, aquecedor — respeitando paredes e portas)
//   + roupas quentes (inventário "vestido" e a roupa do boneco) + resistência de quentes/gelados (needs/thermal.js)
//   − molhado.
// Mesa: room.state.settings.temperature (tempCfg) · cena: scene.temperature (climateOf/outdoorParts)
// Token (só o servidor/mestre escreve): needs.cold/heat, thermo = { a, f, i, s } (ar, sentida, dentro 0..3, fonte),
//   tbuff = { cold: { v, u }, heat: { v, u } } (resistência: graus e fim em ms do servidor), worn = [ids de itens
//   vestidos], thermal = { cold, heat, immune } (ajuste do mestre por token).
import { registerNeed } from '../needs/registry.js';
import { KINDS } from '../inventory/model.js';

// controle remoto (item 107): tipo de item novo (cliente e servidor aceitam no normItem)
if (!KINDS.remote) KINDS.remote = { label: 'Controle remoto', icon: '🎛️', stack: false };

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const clampN = (v, a, b, d) => Math.min(b, Math.max(a, num(v, d)));
export const fold = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ---------------------------------------------------------------- barras
// Animação: os estados "com frio"/"com calor" do pacote N entram e saem sozinhos (auto) pela barra; os limiares
// daqui dão avisos, penalidades (condições do sistema), PV por hora nos extremos e efeitos de tela.
registerNeed({
  id: 'cold', label: 'Frio', icon: '🥶', color: '#7cc8ff', order: 60, start: 0, rate: 0, hud: 'warn',
  desc: 'Sobe quando a temperatura sentida está abaixo do conforto (neve, noite, vento, molhado). Roupas quentes, fogueiras, lareiras e aquecedores baixam.',
  thresholds: [
    { at: 25, id: 'chilly', label: 'Com frio', icon: '🥶', warn: 'está com frio', bubble: '🥶', expr: 'cold' },
    { at: 60, id: 'freezing', label: 'Congelando', icon: '🧊', warn: 'está congelando — precisa se aquecer!', bubble: '🥶', expr: 'cold', speed: 0.85, fx: { saturation: 0.82 },
      cond: { tormenta20: 'lento', 'ordem-paranormal': 'lento' } },
    { at: 85, id: 'hypothermia', label: 'Hipotermia', icon: '💀', warn: 'está com hipotermia! (perde PV)', bubble: '🥶', expr: 'cold', speed: 0.7, mods: { weak: 0.7 }, hpPerHour: 2, fx: { saturation: 0.7, vignette: 0.7 },
      cond: { tormenta20: 'fatigado', 'ordem-paranormal': 'debilitado', dnd5e: 'exaustao' } },
  ],
});
registerNeed({
  id: 'heat', label: 'Calor', icon: '🥵', color: '#ff8a4a', order: 61, start: 0, rate: 0, hud: 'warn',
  desc: 'Sobe quando a temperatura sentida passa do conforto (sol, deserto, perto do fogo, roupa pesada). Sombra, ar-condicionado e gelados baixam.',
  thresholds: [
    { at: 25, id: 'warm', label: 'Com calor', icon: '🥵', warn: 'está com calor', bubble: '💦', expr: 'hot' },
    { at: 60, id: 'overheat', label: 'Muito calor', icon: '🌡️', warn: 'está passando muito calor', bubble: '💦', expr: 'hot', speed: 0.9, fx: { saturation: 1.15 },
      cond: { tormenta20: 'fatigado', 'ordem-paranormal': 'fatigado' } },
    { at: 85, id: 'heatstroke', label: 'Insolação', icon: '💀', warn: 'está tendo uma insolação! (perde PV)', bubble: '😵', expr: 'dizzy', speed: 0.75, mods: { leg: 'dizzy', weak: 0.5 }, hpPerHour: 2, fx: { vignette: 0.7, drunk: 0.15 },
      cond: { tormenta20: 'exausto', 'ordem-paranormal': 'debilitado', dnd5e: 'exaustao' } },
  ],
});

// ---------------------------------------------------------------- configuração da mesa
export const TEMP_DEFAULT = {
  on: true,         // simulação de temperatura (as barras também precisam estar ligadas em Necessidades)
  tau: 150,         // segundos REAIS para a barra andar ~63% até o alvo (tempo correndo ou não)
  tauH: 0.6,        // horas de JOGO para o mesmo (quando o relógio anda)
  autoStates: true, // liga/desliga os estados "com frio"/"com calor" (animação) pela barra
  tint: true,       // pele azulada/pálida no frio e corada no calor
  show: true,       // jogadores veem a temperatura sentida na HUD
  doll: true,       // a roupa do boneco pintado conta (casaco, capa, luvas…)
  comfortLo: 14,    // °C sentidos: abaixo disto o frio sobe
  comfortHi: 26,    // °C sentidos: acima disto o calor sobe
  coldMax: -18,     // °C sentidos em que a barra de frio chega a 100
  heatMax: 44,      // °C sentidos em que a barra de calor chega a 100
  wetChill: 6,      // °C a menos encharcado
};
/** Configuração efetiva da mesa. */
export function tempCfg(settings) {
  const raw = (settings && typeof settings.temperature === 'object' && settings.temperature) || {};
  const c = { ...TEMP_DEFAULT };
  for (const k of Object.keys(TEMP_DEFAULT)) if (k in raw) c[k] = typeof TEMP_DEFAULT[k] === 'boolean' ? !!raw[k] : num(raw[k], TEMP_DEFAULT[k]);
  c.tau = clampN(c.tau, 5, 3600, 150);
  c.tauH = clampN(c.tauH, 0.05, 24, 0.6);
  c.comfortLo = clampN(c.comfortLo, -30, 30, 14);
  c.comfortHi = clampN(c.comfortHi, c.comfortLo + 2, 50, 26);
  c.coldMax = clampN(c.coldMax, -80, c.comfortLo - 2, -18);
  c.heatMax = clampN(c.heatMax, c.comfortHi + 2, 90, 44);
  c.wetChill = clampN(c.wetChill, 0, 30, 6);
  c.clothes = Array.isArray(raw.clothes) ? raw.clothes.map(cleanRule).filter(Boolean) : CLOTH_RULES;
  c.sources = {};
  for (const [id, d] of Object.entries(SOURCE_TYPES)) {
    const o = raw.sources?.[id] || {};
    c.sources[id] = { ...d, power: clampN(o.power, -40, 60, d.power), radius: clampN(o.radius, 0.5, 30, d.radius), melt: clampN(o.melt, 0.2, 20, d.melt) };
  }
  return c;
}

// ---------------------------------------------------------------- roupas quentes (o mestre edita a lista)
// match: palavras separadas por "|" (sem acento, começo de palavra; serve para nomes de itens e para as peças do
// boneco: coat, trench, hoodie, cloak…). cold = °C a mais quando faz frio · heat = °C de proteção contra o calor
// (negativo = esquenta: casaco pesado no deserto). A primeira regra que casa vale.
export const CLOTH_RULES = [
  { label: 'Parka de expedição', match: 'parka|expedicao|roupa de neve|macacao de neve', cold: 19, heat: -9 },
  { label: 'Casaco de pele', match: 'casaco de pele|pele|peles|fur|fur mantle|pelica', cold: 15, heat: -8 },
  { label: 'Casaco de inverno / sobretudo', match: 'casaco de inverno|casaco|sobretudo|trench|coat|jaqueta acolchoada|puffer|capote|jinbaori', cold: 11, heat: -5 },
  { label: 'Roupa térmica', match: 'roupa termica|segunda pele|thermal|ceroula', cold: 6, heat: -1 },
  { label: 'Agasalho / moletom / jaqueta', match: 'agasalho|moletom|hoodie|blusa de la|sueter|pulover|jaqueta|jacket|bomber|turtleneck|gola alta|cardigan|doublet|gibao|haori', cold: 5, heat: -2 },
  { label: 'Manto / capa / poncho', match: 'manto|capa|cloak|cape|robe|poncho|xale|cobertor|robe mage', cold: 4, heat: -1 },
  { label: 'Camisa de manga longa / flanela', match: 'flanela|flannel|longsleeve|manga longa|kimono|quimono|kosode|tunica|tunic', cold: 2, heat: -0.5 },
  { label: 'Luvas', match: 'luva|luvas|gloves|mitene|gauntlets', cold: 2, heat: 0 },
  { label: 'Gorro / touca / capuz', match: 'gorro|touca|beanie|capuz|hood|balaclava|chapeu de pele', cold: 2, heat: -0.5 },
  { label: 'Cachecol', match: 'cachecol|scarf|echarpe', cold: 2, heat: 0 },
  { label: 'Botas de neve', match: 'botas de neve|bota de neve|botas forradas', cold: 3, heat: -1 },
  { label: 'Botas', match: 'bota|botas|boots', cold: 1, heat: -0.5 },
  { label: 'Chapéu de sol', match: 'chapeu de palha|sombreiro|bone|viseira|jingasa|chapeu de sol', cold: 0, heat: 3 },
  { label: 'Chapéu', match: 'chapeu|hat|fedora', cold: 0.5, heat: 1.5 },
  { label: 'Roupas leves de verão', match: 'regata|tank|roupas leves|bermuda|shorts|biquini|maio|sunga|vestido de verao|camiseta|tshirt|crop|mesh top|leque|yukata', cold: -1, heat: 3 },
  { label: 'Armadura de placas', match: 'armadura de placas|meia armadura|placas|plate|breastplate|peitoral', cold: 2, heat: -6 },
  { label: 'Cota de malha', match: 'cota de malha|camisao de malha|malha|brunea|chainmail|cota de aneis|talas', cold: 1, heat: -3 },
  { label: 'Armadura de couro / colete', match: 'armadura|armor|couro batido|acolchoada|colete|vest', cold: 2, heat: -2 },
  { label: 'Roupas comuns / de viajante', match: 'roupas de viajante|roupas comuns|roupas finas|roupa', cold: 2, heat: 0 },
];
function cleanRule(r) {
  if (!r || typeof r !== 'object') return null;
  const match = String(r.match || '').slice(0, 200).trim();
  if (!match) return null;
  return { label: String(r.label || match.split('|')[0]).slice(0, 50), match, cold: clampN(r.cold, -20, 40, 0), heat: clampN(r.heat, -30, 30, 0) };
}
export const cleanClothRule = cleanRule;
const _rx = new Map();
function ruleRx(match) {
  let rx = _rx.get(match);
  if (!rx) {
    const terms = fold(match).split('|').map(s => s.trim().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ')).filter(Boolean);
    rx = terms.length ? new RegExp(`(?:^|[^a-z0-9])(?:${terms.join('|')})(?:s|es)?(?:[^a-z0-9]|$)`) : null;
    if (_rx.size > 400) _rx.clear();
    _rx.set(match, rx);
  }
  return rx;
}
const wordsOf = t => ' ' + fold(t).replace(/[_\-]+/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ') + ' ';
/** Regra que casa com um texto (nome do item, id da peça do boneco) ou null. */
export function clothRule(cfg, text) {
  const w = wordsOf(text);
  if (w.trim() === '') return null;
  for (const r of cfg?.clothes || CLOTH_RULES) { const rx = ruleRx(r.match); if (rx && rx.test(w)) return r; }
  return null;
}
/** Valor térmico de um item do inventário (o do mestre no item vale mais que a regra). → { cold, heat, label } | null */
export function itemWarmth(cfg, it) {
  if (!it) return null;
  const w = it.data?.warm;
  if (w && typeof w === 'object' && (w.cold != null || w.heat != null)) return { cold: clampN(w.cold, -20, 40, 0), heat: clampN(w.heat, -30, 30, 0), label: 'definido pelo mestre', own: true };
  if (!['generic', 'clothing'].includes(it.kind || 'generic')) return null;
  const r = clothRule(cfg, `${it.name || ''} ${(Array.isArray(it.data?.tags) ? it.data.tags.join(' ') : '')}`);
  return r ? { cold: r.cold, heat: r.heat, label: r.label } : null;
}
/** É roupa (algo para vestir)? */
export const isClothing = (cfg, it) => { const w = itemWarmth(cfg, it); return !!w && (w.cold !== 0 || w.heat !== 0 || w.own); };

const DOLL_SLOTS = [['outer', 'clothes'], ['top', 'clothes'], ['armor', 'clothes'], ['shoulders', 'clothes'], ['gloves', 'clothes'], ['shoes', 'clothes'], ['hat', 'acc'], ['back', 'acc'], ['neck', 'acc'], ['mask', 'acc']];
/** Peças do boneco pintado (token.media.recipe) com valor térmico. → [{ slot, id, cold, heat, label }] */
export function dollWarmth(cfg, recipe) {
  const out = [];
  if (!recipe || typeof recipe !== 'object') return out;
  for (const [slot, grp] of DOLL_SLOTS) {
    const id = recipe[grp]?.[slot]?.id;
    if (!id || id === 'none' || id === 'barefoot') continue;
    const r = clothRule(cfg, id);
    if (r) out.push({ slot, id, cold: r.cold, heat: r.heat, label: r.label });
  }
  return out;
}
/** Soma das roupas com retorno decrescente (várias camadas não somam tudo). → { cold, heat } */
export function sumWarmth(list) {
  const pos = list.map(x => x.cold).filter(v => v > 0).sort((a, b) => b - a);
  let cold = 0;
  pos.forEach((v, i) => { cold += v * Math.max(0.35, 1 - i * 0.15); });
  for (const x of list) if (x.cold < 0) cold += x.cold;
  let heat = 0;
  const hp = list.map(x => x.heat).filter(v => v > 0).sort((a, b) => b - a);
  hp.forEach((v, i) => { heat += v * Math.max(0.4, 1 - i * 0.3); });
  for (const x of list) if (x.heat < 0) heat += x.heat;
  return { cold: Math.min(35, cold), heat: Math.max(-25, Math.min(12, heat)) };
}

// ---------------------------------------------------------------- fontes de calor/frio (o mestre muda os padrões)
// power: °C no centro (fogo) ou o máximo que o aparelho tira/põe · radius: m (respeita paredes e portas) ·
// melt: quão rápido o frio se dissolve perto dela (× velocidade de aquecimento da barra)
export const SOURCE_TYPES = {
  fireplace: { label: 'Lareira de pedra', icon: '🔥', power: 20, radius: 7, melt: 3 },
  'fireplace-modern': { label: 'Lareira moderna', icon: '🔥', power: 16, radius: 6, melt: 2.5 },
  bonfire: { label: 'Fogueira grande', icon: '🔥', power: 28, radius: 9, melt: 4 },
  campfire: { label: 'Fogueira', icon: '🔥', power: 22, radius: 6, melt: 3 },
  brazier: { label: 'Braseiro', icon: '🔥', power: 14, radius: 4, melt: 2 },
  'fire-pit': { label: 'Fogueira de quintal', icon: '🔥', power: 18, radius: 6, melt: 3 },
  fire: { label: 'Outros fogos acendíveis', icon: '🔥', power: 16, radius: 5, melt: 2.5 },
  burning: { label: 'Objeto pegando fogo', icon: '🔥', power: 18, radius: 5, melt: 2 },
  emitter: { label: 'Efeito de fogo do mestre', icon: '🔥', power: 10, radius: 4, melt: 2 },
  ac: { label: 'Ar-condicionado', icon: '❄️', power: 14, radius: 7, melt: 1 },
  heater: { label: 'Aquecedor', icon: '♨️', power: 14, radius: 5, melt: 2.5 },
};
export const DEVICE_SET = { min: 16, max: 30, ac: 20, heater: 24 };

// ---------------------------------------------------------------- clima da cena
export const CLIMATES = {
  temperate: { label: 'Temperado', mean: 13, season: 9, day: 5 },
  subtropical: { label: 'Subtropical (Rio, São Paulo)', mean: 22, season: 5, day: 5 },
  tropical: { label: 'Tropical / equatorial', mean: 27, season: 2, day: 5 },
  desert: { label: 'Deserto (noites frias)', mean: 26, season: 8, day: 13 },
  cold: { label: 'Frio (montanha, taiga)', mean: 0, season: 11, day: 5 },
  arctic: { label: 'Polar / tundra', mean: -17, season: 10, day: 3 },
};
export const SEASONS = { spring: 0.5, summer: 1.5, autumn: 2.5, winter: 3.5 };
export const SEASON_LABEL = { auto: 'Automática (estação da natureza da cena)', spring: 'Primavera', summer: 'Verão', autumn: 'Outono', winter: 'Inverno' };

/** Configuração de temperatura da cena (scene.temperature) com padrões. */
export function climateOf(scene) {
  const T = (scene && typeof scene.temperature === 'object' && scene.temperature) || {};
  return {
    mode: T.mode === 'fixed' ? 'fixed' : 'auto',
    climate: CLIMATES[T.climate] ? T.climate : 'temperate',
    season: SEASONS[T.season] != null ? T.season : 'auto',
    base: clampN(T.base, -60, 60, 20),
    day: clampN(T.day, 0, 25, T.mode === 'fixed' ? 0 : 5),
    offset: clampN(T.offset, -40, 40, 0),
    indoor: clampN(T.indoor, -10, 35, 17),
    insul: clampN(T.insul, 0, 1, 0.6),
    cave: clampN(T.cave, -30, 50, 12),
  };
}
/** Estação numérica 0..4 (0 primavera, 1 verão, 2 outono, 3 inverno). */
export function seasonOf(scene, C = climateOf(scene)) {
  if (C.season !== 'auto') return SEASONS[C.season];
  const s = scene?.nature?.season;
  return typeof s === 'number' && Number.isFinite(s) ? s : 1.5;
}
/**
 * Partes da temperatura ao ar livre agora (°C): { air (clima+estação+hora), wx (chuva/neve), wind (vento),
 * rain (0..1), snow (0..1), sky (false = cena interna) }.
 */
export function outdoorParts(scene, hour = null) {
  const C = climateOf(scene);
  const h = Number.isFinite(Number(hour)) ? Number(hour) : num(scene?.environment?.timeOfDay, 14);
  const diurnal = Math.cos(2 * Math.PI * (h - 15) / 24); // +1 às 15 h, −1 às 3 h
  let air;
  if (C.mode === 'fixed') air = C.base + C.day * diurnal;
  else {
    const K = CLIMATES[C.climate];
    const s = seasonOf(scene, C);
    air = K.mean + K.season * Math.cos(2 * Math.PI * (s - 1.6) / 4) + K.day * diurnal;
  }
  air += C.offset;
  const w = scene?.weather || {};
  let rain = 0, snow = 0;
  if (w.type === 'rain') rain = num(w.intensity, 0.5);
  if (w.type === 'snow') snow = num(w.intensity, 0.5);
  for (const l of Array.isArray(w.layers) ? w.layers : []) {
    if (l?.type === 'rain') rain = Math.max(rain, num(l.intensity, 0.5));
    if (l?.type === 'snow') snow = Math.max(snow, num(l.intensity, 0.5));
  }
  let wx = 0;
  if (snow > 0 && C.mode !== 'fixed') wx += Math.min(0, -1 - 4 * snow - air); // nevando: o ar fica abaixo de zero
  else if (snow > 0) wx -= 2 * snow;
  if (rain > 0) wx -= 2 + 3 * rain;
  if (w.type === 'groundfog') wx -= 1;
  if (w.type === 'dust') wx += 1.5;
  const wv = Array.isArray(w.wind) ? Math.hypot(num(w.wind[0], 0), num(w.wind[1], 0)) : 0.6;
  const windMag = wv * (1 + clampN(w.windRandom, 0, 1, 0) * 0.5);
  const wind = -Math.min(9, 2.4 * windMag) * (air + wx < 18 ? 1 : 0.35);
  return { air, wx, wind, rain, snow, sky: scene?.environment?.sky !== false, C };
}
/**
 * Ambiente num lugar (°C antes das fontes). covered = telhado em cima; encl = quanto está cercado de paredes
 * (1 = cômodo fechado; porta aberta ≈ 0,6–0,7; rua = 0). Cena interna (céu desligado) = masmorra/interior.
 */
export function ambientAt(parts, covered, encl) {
  const { air, wx, wind, C } = parts;
  if (!parts.sky) return (C.mode === 'fixed' ? air : C.cave + (air - C.cave) * 0.15);
  const sh = covered ? 1 : 0;
  const a = air + wx * (1 - 0.5 * Math.max(sh, encl)) + wind * (1 - Math.max(encl, sh * 0.5));
  const ins = C.insul * (covered ? encl : encl * 0.45) + (covered ? 0.12 * (1 - encl) : 0);
  return a + (C.indoor - a) * ins;
}
/** 0 ao ar livre · 1 coberto · 2 entre paredes · 3 dentro de casa (para a HUD). */
export const insideCode = (covered, encl) => (encl >= 0.95 && covered ? 3 : encl >= 0.95 ? 2 : covered ? 1 : encl >= 0.6 ? 2 : 0);

/** Peso da fonte pela distância (caminho que contorna paredes): cheio até 35% do raio, some no raio. */
export function falloff(d, R) {
  if (!(R > 0) || !(d < R)) return 0;
  const x = d / R;
  if (x <= 0.35) return 1;
  const t = (x - 0.35) / 0.65;
  return 1 - t * t * (3 - 2 * t);
}

/** Alvos das barras pela temperatura sentida (lado do frio Fc, lado do calor Fh). → { cold, heat } 0..100 */
export function barTargets(cfg, Fc, Fh) {
  const cold = Math.max(0, Math.min(100, (cfg.comfortLo - Fc) / (cfg.comfortLo - cfg.coldMax) * 100));
  const heat = Math.max(0, Math.min(100, (Fh - cfg.comfortHi) / (cfg.heatMax - cfg.comfortHi) * 100));
  return { cold, heat };
}

/** Resistência ativa (tbuff) de um token agora. → { cold, heat } (°C) */
export function buffOf(tok, now = Date.now()) {
  const b = tok?.tbuff;
  const v = k => (b?.[k] && num(b[k].u, 0) > now ? num(b[k].v, 0) : 0);
  return { cold: v('cold'), heat: v('heat') };
}

/** Texto curto de °C (com vírgula se quebrado). */
export const fmtC = c => `${Math.round(c)} °C`;
export const INSIDE_LABEL = ['ao ar livre', 'coberto', 'entre paredes', 'dentro de casa'];
