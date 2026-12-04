// V5 (pacote Q1, itens 70–77 e 86) — BANHEIRO, necessidades fisiológicas, nojo e higiene: modelo puro (cliente e servidor).
//
// Barras (base registerNeed do pacote N), 0–100, simuladas no SERVIDOR (server/mods/bathroom.js):
//   bladder 💦 Bexiga    — sobe com o que se BEBE (quanto mais bebe, mais rápido sobe: o líquido "pendente" escoa para a
//                          bexiga em tempo real) e devagar com o tempo de jogo; ≥ 90 = apertado (anda devagar, chance de
//                          acidente, notificação só para o dono: segurar ou fazer aqui).
//   bowel   💩 Intestino — o mesmo com o que se COME.
//   disgust 🤢 Nojo      — sobe dentro do raio de fedor (poças, pilhas, vômito, gente imunda, vaso sem descarga) mais
//                          rápido perto da origem; Constituição/Vigor resistem; máscara anula; tapar o nariz reduz; no
//                          máximo → vomita (poça) e todos os atributos −1 por alguns minutos.
//   dirt    🧼 Sujeira   — suor/sujeira: acumula com o tempo, com atividade (correr, combate) e no calor; só chuveiro,
//                          banheira ou banho em rio/lago/mar limpam. Alta = fedor para quem está perto.
// Mesa: room.state.settings.bath (bathCfg) · token.bath (só servidor/mestre) · vaso/chuveiro: prop.bath ·
// sujeira da cena: entidade 'filth' (uma por cena) com { list: [...], floods: { [vasoId]: grade } }.
import { registerNeed } from '../needs/registry.js';

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const clampN = (v, a, b, d) => Math.min(b, Math.max(a, num(v, d)));
const fold = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ---------------------------------------------------------------- barras
registerNeed({
  id: 'bladder', label: 'Bexiga', icon: '💦', color: '#e8d24a', order: 50, start: 0, rate: 0.6, sleepMul: 0.7, restMul: 1,
  desc: 'Sobe quando bebe (quanto mais bebe, mais rápido) e devagar com o tempo. A partir de 1% dá para urinar (atalho, botão direito no chão ou no vaso).',
  thresholds: [
    { at: 60, id: 'pee_need', label: 'Vontade de urinar', icon: '🚻', warn: 'está com vontade de ir ao banheiro', bubble: '🚻' },
    { at: 90, id: 'pee_urgent', label: 'Apertado (xixi)', icon: '😖', warn: 'está MUITO apertado(a) para fazer xixi!', bubble: '😖', mods: { leg: 'squirm', arms: 'crotch' }, speed: 0.6, expr: 'pain' },
  ],
});
registerNeed({
  id: 'bowel', label: 'Intestino', icon: '💩', color: '#9a6a3a', order: 51, start: 0, rate: 0.4, sleepMul: 0.6, restMul: 1,
  desc: 'Sobe quando come e devagar com o tempo. A partir de 1% dá para evacuar (atalho, botão direito no chão ou no vaso).',
  thresholds: [
    { at: 60, id: 'poo_need', label: 'Vontade de evacuar', icon: '🚻', warn: 'está com vontade de ir ao banheiro (nº 2)', bubble: '🚻' },
    { at: 90, id: 'poo_urgent', label: 'Apertado (nº 2)', icon: '😣', warn: 'está MUITO apertado(a) — precisa de um banheiro já!', bubble: '😣', mods: { leg: 'squirm', arms: 'belly' }, speed: 0.6, expr: 'pain' },
  ],
});
registerNeed({
  id: 'disgust', label: 'Nojo', icon: '🤢', color: '#8fbf3f', order: 55, start: 0, rate: 0, hud: 'warn',
  desc: 'Sobe perto de fedor (poças, fezes, vômito, gente imunda) — mais rápido perto da origem; máscara anula, tapar o nariz reduz, Constituição/Vigor resistem. No máximo, vomita.',
  thresholds: [
    { at: 25, id: 'disgust1', label: 'Com nojo', icon: '🤢', expr: 'disgusted', bubble: '🤢' },
    { at: 65, id: 'disgust2', label: 'Enjoado de nojo', icon: '🤮', warn: 'está enjoado(a) com o fedor', bubble: '🤢', mods: { arms: 'belly', weak: 0.4 }, expr: 'disgusted', shots: ['retch'], every: 7, speed: 0.9 },
  ],
});
registerNeed({
  id: 'dirt', label: 'Sujeira', icon: '🧼', color: '#a08a6a', order: 56, start: 5, rate: 1, sleepMul: 0.5, restMul: 0.7, hud: 'warn',
  desc: 'Suor e sujeira: acumula com o tempo, correndo, em combate e no calor. Só chuveiro, banheira ou banho em rio/lago/mar limpam. Alta = fedor para quem está perto.',
  thresholds: [
    { at: 35, id: 'sweaty', label: 'Suado', icon: '💦' },
    { at: 70, id: 'smelly', label: 'Fedendo', icon: '🦨', warn: 'está fedendo — precisa de um banho', bubble: '🦨' },
    { at: 95, id: 'filthy', label: 'Imundo', icon: '🪰', warn: 'está imundo(a)!', bubble: '🪰', expr: 'sad' },
  ],
});

export const BATH_NEEDS = ['bladder', 'bowel', 'disgust', 'dirt'];

// ---------------------------------------------------------------- configuração da mesa
export const BATH_DEFAULT = {
  on: true,          // sistema de banheiro e higiene nesta mesa
  npcs: true,        // NPCs também (todo token gerado já vem com o sistema)
  fillS: 90,         // segundos REAIS para ~63% do que foi bebido chegar à bexiga
  bowelS: 240,       // idem para a comida chegar ao intestino
  drinkMul: 1,       // multiplicador do quanto as bebidas enchem a bexiga
  foodMul: 1,        // multiplicador do quanto as comidas enchem o intestino
  accidents: true,   // a partir de 90% pode haver acidente (segurar ou fazer aqui)
  accChance: 20,     // % de chance por minuto real (≥ 90%)
  holdRate: 1,       // % por minuto REAL enquanto segura
  answerS: 25,       // segundos para responder à notificação (sem resposta = segura)
  stink: true,       // fedor (raio) e nojo
  stinkMul: 1,       // raio do fedor ×
  disgustMul: 1,     // velocidade do nojo ×
  disgustDecay: 1.5, // nojo que some por segundo longe do fedor
  conRes: true,      // Constituição/Vigor resistem ao nojo
  nose: 0.25,        // fração do nojo tapando o nariz
  vomit: true,       // nojo no máximo → vomita
  vomitPen: 1,       // penalidade em TODOS os atributos ao vomitar
  vomitMin: 10,      // minutos reais da penalidade
  dirtOn: true,      // sujeira/suor acumula com atividade e calor
  dirtMul: 1,        // atividade × (correr, combate)
  heatMul: 1,        // calor × (barra 🥵 do pacote O / temperatura sentida)
  washRate: 12,      // pontos de sujeira que o chuveiro tira por segundo
  dryPee: 20,        // minutos reais para a poça de urina secar (0 = nunca)
  dryVomit: 40,      // idem vômito (0 = nunca); fezes ficam até alguém limpar
  flood: true,       // vaso entupido + descarga = água se espalha (respeitando paredes e portas)
  floodFlush: 6,     // m² de água por descarga no vaso entupido
  floodRate: 0.35,   // m²/s de água do vaso quebrado (jato)
  floodMax: 260,     // m² no máximo por vaso
  floodDry: 15,      // minutos reais para a inundação secar (0 = nunca)
  geyser: true,      // vaso destruído jorra água para cima até fechar o registro/consertar
  plungeK: 1,        // força do desentupidor ×
};
/** Configuração efetiva (padrões + o que o mestre mudou). */
export function bathCfg(settings) {
  const raw = (settings && typeof settings.bath === 'object' && settings.bath) || {};
  const c = { ...BATH_DEFAULT };
  for (const k of Object.keys(BATH_DEFAULT)) if (k in raw) c[k] = typeof BATH_DEFAULT[k] === 'boolean' ? !!raw[k] : num(raw[k], BATH_DEFAULT[k]);
  c.fillS = clampN(c.fillS, 5, 3600, 90); c.bowelS = clampN(c.bowelS, 5, 7200, 240);
  c.drinkMul = clampN(c.drinkMul, 0, 10, 1); c.foodMul = clampN(c.foodMul, 0, 10, 1);
  c.accChance = clampN(c.accChance, 0, 100, 20); c.holdRate = clampN(c.holdRate, 0, 60, 1); c.answerS = clampN(c.answerS, 5, 300, 25);
  c.stinkMul = clampN(c.stinkMul, 0.1, 5, 1); c.disgustMul = clampN(c.disgustMul, 0, 20, 1); c.disgustDecay = clampN(c.disgustDecay, 0, 50, 1.5);
  c.nose = clampN(c.nose, 0, 1, 0.25); c.vomitPen = clampN(c.vomitPen, 0, 10, 1); c.vomitMin = clampN(c.vomitMin, 0.1, 600, 10);
  c.dirtMul = clampN(c.dirtMul, 0, 20, 1); c.heatMul = clampN(c.heatMul, 0, 10, 1); c.washRate = clampN(c.washRate, 0.5, 100, 12);
  c.dryPee = clampN(c.dryPee, 0, 1440, 20); c.dryVomit = clampN(c.dryVomit, 0, 1440, 40);
  c.floodFlush = clampN(c.floodFlush, 0, 100, 6); c.floodRate = clampN(c.floodRate, 0, 10, 0.35); c.floodMax = clampN(c.floodMax, 5, 2000, 260);
  c.floodDry = clampN(c.floodDry, 0, 1440, 15); c.plungeK = clampN(c.plungeK, 0.1, 5, 1);
  c.sizes = raw.sizes && typeof raw.sizes === 'object' ? raw.sizes : {};
  return c;
}

// ---------------------------------------------------------------- objetos do banheiro
const prim = e => String(e?.primitive || '').replace(/^pack:/, '');
const RX_TOILET = /toilet|vaso sanit|privada|latrina|sanit[aá]rio/i;
const RX_SHOWER = /shower|chuveiro/i;
const RX_TUB = /bathtub|banheira|ofur[oô]/i;
export const isToilet = e => e?.kind === 'prop' && (prim(e) === 'toilet' || (!e.primitive?.startsWith?.('pack:') && RX_TOILET.test(`${e.primitive || ''} ${e.name || ''}`)) || e.bath?.toilet === true);
export const isShower = e => e?.kind === 'prop' && (prim(e) === 'shower' || RX_SHOWER.test(`${prim(e)}`) || e.bath?.shower === true);
export const isTub = e => e?.kind === 'prop' && (prim(e) === 'bathtub' || RX_TUB.test(prim(e)));
/** Onde banha: chuveiro ou banheira. */
export const isWasher = e => isShower(e) || isTub(e);
/** V8 (2.4d): pia/lavatório (para vazar quando quebra). Louça sanitária = vaso, pia. */
const RX_SINK = /(^|-)sink(-|$)|^pia|lavat[óo]rio|wash-?basin/i;
export const isSink = e => e?.kind === 'prop' && !isToilet(e) && (RX_SINK.test(prim(e)) || (!e.primitive?.startsWith?.('pack:') && RX_SINK.test(String(e.name || ''))) || e.bath?.sink === true);
/** V8 (2.4d): objetos de louça/cerâmica que deixam cacos persistentes ao quebrar (vaso, pia, banheira, vasos de enfeite). */
const RX_CERAMIC = /toilet|sink|bathtub|banheira|pottery|vase|urn|porcelain|porcelana|cer[âa]mica|ceramic|jar|jarro/i;
export const isCeramic = e => e?.kind === 'prop' && (isToilet(e) || isSink(e) || isTub(e) || RX_CERAMIC.test(`${prim(e)} ${e.name || ''}`));

/**
 * V8 (2.4d): o TOCO DE CANO que sobra quando o vaso/pia quebra — uma só definição usada pela malha do cano (mods/leaks.js),
 * pelo jato de água (render.js: sai da PONTA do cano) e pela inundação do servidor.
 * Local ao objeto: base (x,y,z) e direção (dx,dy,dz); len em m. Devolve base/ponta/direção no MUNDO.
 */
const PIPES = {
  toilet: { base: [0, 0, -0.1], dir: [0, 1, 0], len: 0.3, r: 0.034, flange: 0.1 },                 // cano de esgoto no chão atrás da bacia
  sink: { base: [0, 0.55, -0.24], dir: [0, 0.22, 0.975], len: 0.2, r: 0.016, flange: 0.045 },       // cano de água saindo da parede
  kitchen: { base: [0, 0.5, -0.25], dir: [0, 0.22, 0.975], len: 0.22, r: 0.018, flange: 0.05 },
};
export function pipeOf(e) {
  const c = isToilet(e) ? PIPES.toilet : /kitchen|commercial/i.test(prim(e)) ? PIPES.kitchen : PIPES.sink;
  const ry = Array.isArray(e.rotation) ? Number(e.rotation[1]) || 0 : 0;
  const cs = Math.cos(ry), sn = Math.sin(ry);
  const sc = scaleOf(e);
  const k = (Math.abs(sc[0] || 1) + Math.abs(sc[1] || 1) + Math.abs(sc[2] || 1)) / 3;
  const dl = Math.hypot(...c.dir) || 1;
  const dx = c.dir[0] / dl, dy = c.dir[1] / dl, dz = c.dir[2] / dl;
  const dir = [dx * cs + dz * sn, dy, -dx * sn + dz * cs];
  const base = propPoint(e, c.base[0], c.base[1], c.base[2]);
  const len = c.len * k;
  return { kind: c === PIPES.toilet ? 'floor' : 'wall', base, dir, len, r: c.r * k, flange: c.flange * k, local: c, tip: [base[0] + dir[0] * len, base[1] + dir[1] * len, base[2] + dir[2] * len] };
}

/** Escala e giro de um objeto (rotation[1] em rad). */
const scaleOf = e => (Array.isArray(e.scale) ? e.scale : [1, 1, 1]);
/** Ponto local (x, y, z) do objeto → mundo [x, y, z]. */
export function propPoint(e, lx, ly, lz) {
  const ry = Array.isArray(e.rotation) ? Number(e.rotation[1]) || 0 : 0;
  const s = scaleOf(e);
  const x = lx * (s[0] || 1), y = ly * (s[1] || 1), z = lz * (s[2] || 1);
  const c = Math.cos(ry), sn = Math.sin(ry);
  return [e.position[0] + x * c + z * sn, e.position[1] + y, e.position[2] - x * sn + z * c];
}
/** Ponto do mundo → local (sem escala). */
export function toLocal(e, x, z) {
  const ry = Array.isArray(e.rotation) ? Number(e.rotation[1]) || 0 : 0;
  const dx = x - e.position[0], dz = z - e.position[2];
  const c = Math.cos(ry), sn = Math.sin(ry);
  return [dx * c - dz * sn, dx * sn + dz * c];
}
/** Água no vaso (centro da bacia) e frente do vaso (onde fica quem urina em pé). */
export const bowlPoint = e => propPoint(e, 0, 0.37, 0.07);
export const toiletFront = (e, d = 0.62) => propPoint(e, 0, 0, 0.07 + d);
/** Chuveiro: chuveirinho e área do box; banheira: torneira e área. */
export const showerHead = e => (isTub(e) ? propPoint(e, -0.7, 0.72, 0) : propPoint(e, -0.2, 1.97, -0.3));
export function washArea(e) {
  if (isTub(e)) return { hx: 0.8, hz: 0.33 };
  const s = scaleOf(e);
  return { hx: 0.5 * (s[0] || 1), hz: 0.5 * (s[2] || 1) };
}
/** O token está dentro do box/banheira? */
export function insideWasher(e, p) {
  if (!Array.isArray(p) || Math.abs(p[1] - e.position[1]) > 1.2) return false;
  const [lx, lz] = toLocal(e, p[0], p[2]);
  const a = washArea(e);
  return Math.abs(lx) <= a.hx + 0.08 && Math.abs(lz) <= a.hz + 0.08;
}

// ---------------------------------------------------------------- sexo do personagem (animação)
/** 'm' | 'f' — mestre/dono escolhem (token.bath.sex); senão a base do boneco pintado; senão a ficha; senão 'm'. */
export function sexOf(tok, actor = null) {
  const own = tok?.bath?.sex;
  if (own === 'm' || own === 'f') return own;
  const base = tok?.media?.recipe?.base;
  if (base === 'fem') return 'f';
  if (base === 'masc' || base === 'andro') return 'm';
  const d = actor?.data;
  if (d && typeof d === 'object') {
    for (const k of ['sexo', 'genero', 'gênero', 'sex', 'gender']) {
      const v = fold(d[k]);
      if (!v) continue;
      if (/^(f|fem|feminino|feminina|mulher|female|woman|femea)\b/.test(v)) return 'f';
      if (/^(m|masc|masculino|homem|male|man|macho)\b/.test(v)) return 'm';
    }
  }
  return 'm';
}

// ---------------------------------------------------------------- tamanho dos itens (entope o vaso)
// 1 = o cano inteiro (um item ≥ 1 entope sozinho). O mestre muda por item (item.data.size) e por tipo (settings.bath.sizes).
export const KIND_SIZES = {
  generic: 0.3, food: 0.12, drink: 0.25, potion: 0.15, ingredient: 0.1, key: 0.04, flashlight: 0.3, battery: 0.05, nvg: 0.5,
  ammo: 0.03, magazine: 0.12, weapon: 0.9, grenade: 0.25, radio: 0.4, phone: 0.2, seed: 0.01, fruit: 0.12, fuse: 0.2, jerrycan: 1.4,
  fishing_rod: 1.5, money: 0.02, book: 0.55, note: 0.03, remote: 0.15, clothing: 0.6,
};
export const KIND_LABELS = {
  generic: 'Item comum', food: 'Comida', drink: 'Bebida', potion: 'Poção', ingredient: 'Ingrediente', key: 'Chave', flashlight: 'Lanterna',
  battery: 'Pilha', nvg: 'Visão noturna', ammo: 'Munição', magazine: 'Pente', weapon: 'Arma', grenade: 'Granada', radio: 'Rádio', phone: 'Celular',
  seed: 'Semente', fruit: 'Fruta', fuse: 'Cilindro', jerrycan: 'Galão', fishing_rod: 'Vara de pesca', money: 'Dinheiro', book: 'Livro', note: 'Nota/carta',
  remote: 'Controle remoto', clothing: 'Roupa',
};
const NAME_SIZES = [
  [/papel higi|papel|carta|bilhete|\bnota\b|recibo|guardanapo|len[cç]o|paper|tissue|letter/, 0.03],
  [/moeda|coin|anel|\bring\b|brinco|joia|j[oó]ia|gema|gem|perola|dado\b|\bdie\b|botao|bot[aã]o/, 0.02],
  [/armadura|armor|escudo|shield|cota de malha|peitoral|placas/, 1.5],
  [/capacete|helmet|elmo/, 1.0],
  [/espada|sword|machado|\baxe\b|lan[cç]a|spear|alabarda|\barco\b|\bbow\b|rifle|fuzil|shotgun|escopeta|cajado|staff|martelo de guerra|mangual|maca\b|desentupidor|plunger|vara|vassoura|broom|rodo/, 1.2],
  [/adaga|punhal|dagger|faca|knife|pistola|pistol|rev[oó]lver|tanto|canivete/, 0.5],
  [/casaco|coat|jaqueta|manto|capa\b|cloak|sobretudo|camisa|shirt|cal[cç]a|pants|vestido|dress|toalha|towel|lencol|len[cç]ol|cobertor|blanket|moletom|agasalho|parka/, 0.6],
  [/bota|boot|sapato|shoe|t[eê]nis|sandalia|chinelo/, 0.7],
  [/meia|sock|luva|glove|cueca|calcinha|underwear|bandana|gorro|beanie|cachecol|scarf|m[aá]scara|mask/, 0.25],
  [/garrafa|bottle|lata\b|can\b|frasco|jarra/, 0.35],
  [/pedra|rock|stone|tijolo|brick/, 0.45],
  [/livro|book|grim[oó]rio|di[aá]rio|caderno/, 0.55],
  [/celular|phone|smartphone|controle|remote/, 0.2],
];
/** Tamanho de um item (0..2+). */
export function itemSize(it, cfg = null) {
  if (!it) return 0.3;
  const own = Number(it.data?.size);
  if (Number.isFinite(own) && it.data?.size !== '' && it.data?.size != null) return Math.max(0, Math.min(3, own));
  const kind = it.kind || 'generic';
  const t = fold(`${it.name || ''} ${(Array.isArray(it.data?.tags) ? it.data.tags.join(' ') : '')}`);
  const tk = cfg?.sizes?.[kind];
  if (tk != null && Number.isFinite(Number(tk))) return Math.max(0, Math.min(3, Number(tk)));
  for (const [rx, s] of NAME_SIZES) if (rx.test(t)) return s;
  return KIND_SIZES[kind] ?? 0.3;
}
/** Texto do tamanho. */
export const sizeText = s => (s < 0.1 ? 'minúsculo' : s < 0.3 ? 'pequeno' : s < 0.6 ? 'médio' : s < 1 ? 'grande' : 'enorme (entope sozinho)');

// ---------------------------------------------------------------- máscara e desentupidor
const RX_MASK = /m[aá]scara|mask|respirador|respirator|bandana no rosto/i;
/** Força da máscara (0..1; 1 = anula o fedor). */
export function maskPower(it) {
  if (!it) return 0;
  if (it.data?.mask != null) return clampN(it.data.mask, 0, 1, 0);
  return RX_MASK.test(`${it.name || ''}`) ? 1 : 0;
}
const DOLL_MASKS = { gas: 1, respirator: 1, medical: 1, bandana: 0.6, ninja: 0.6, menpo: 0.3 };
/** Máscara do boneco pintado (acessório do rosto). */
export const dollMask = tok => DOLL_MASKS[tok?.media?.recipe?.acc?.mask?.id] || 0;
export const isPlunger = it => !!it && (it.data?.plunger === true || /desentupidor|plunger/i.test(it.name || ''));

// ---------------------------------------------------------------- fedor
/**
 * Fontes de fedor da cena: [{ x, y, z, r (raio m), s (força), id (de quem — o próprio token não sente o próprio fedor) }].
 * filth = entidade 'filth' (list: [{ i, k: 'pee'|'poo'|'vomit', x, y, z, s, t }]).
 */
export function stinkSources(entities, filth, cfg, out = []) {
  out.length = 0;
  if (!cfg?.stink) return out;
  const M = cfg.stinkMul || 1;
  for (const f of filth?.list || []) {
    const s = clampN(f.s, 0.01, 1, 0.3);
    if (f.k === 'poo') out.push({ x: f.x, y: f.y, z: f.z, r: (1.2 + 4.3 * s) * M, s: 0.7 + 1.6 * s, id: null });
    else if (f.k === 'vomit') out.push({ x: f.x, y: f.y, z: f.z, r: (1.0 + 3 * s) * M, s: 0.5 + 1.1 * s, id: null });
    else out.push({ x: f.x, y: f.y, z: f.z, r: (0.8 + 2.4 * s) * M, s: 0.25 + 0.6 * s, id: null });
  }
  for (const id in entities) {
    const e = entities[id];
    if (!e || !Array.isArray(e.position)) continue;
    if (e.kind === 'token') {
      const b = e.bath;
      const dirt = num(e.needs?.dirt, 0);
      let s = 0, r = 0;
      if (dirt >= 70) { s = 0.25 + (dirt - 70) / 30 * 0.6; r = 1.6 + (dirt - 70) / 30 * 1.6; }
      if (b?.soiled) { s += b.soiled.k === 'poo' ? 1.1 : 0.45; r = Math.max(r, b.soiled.k === 'poo' ? 3 : 2); }
      if (s > 0) out.push({ x: e.position[0], y: e.position[1], z: e.position[2], r: r * M, s, id: e.id });
    } else if (e.kind === 'prop' && e.bath && isToilet(e)) {
      const bw = e.bath.bowl;
      const poo = num(bw?.poo, 0), pee = num(bw?.pee, 0);
      if (poo > 0.01 || pee > 0.01) {
        const p = bowlPoint(e);
        out.push({ x: p[0], y: e.position[1], z: p[2], r: (1 + 2.2 * Math.min(1, poo) + 0.6 * Math.min(1, pee)) * M, s: 0.15 + 0.9 * Math.min(1, poo) + 0.2 * Math.min(1, pee), id: null });
      }
    }
  }
  return out;
}
/** Exposição ao fedor num ponto (0 = nada). skip = id do token (não sente o próprio fedor). */
export function stinkAt(sources, x, y, z, skip = null) {
  let sum = 0;
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    if (skip && s.id === skip) continue;
    if (Math.abs(s.y - y) > 2.6) continue;
    const dx = s.x - x, dz = s.z - z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= s.r * s.r) continue;
    const k = 1 - Math.sqrt(d2) / s.r;
    sum += s.s * Math.pow(k, 1.3);
  }
  return sum;
}

// ---------------------------------------------------------------- resistência (Constituição / Vigor)
/** Modificador de Constituição/Vigor pela ficha (D&D: (CON−10)/2; T20/genérico: CON; Ordem: VIG−1; CoC: (CON−50)/10). */
export function conMod(actor, systemId) {
  const d = actor?.data;
  if (!d) return 0;
  const at = d.atributos || d.attributes || d.caracteristicas || {};
  const v = k => Number(at[k]);
  if (systemId === 'dnd5e' || Number.isFinite(v('con'))) { const c = v('con'); return Number.isFinite(c) ? Math.floor((c - 10) / 2) : 0; }
  if (systemId === 'ordem-paranormal' || Number.isFinite(v('VIG'))) { const g = v('VIG'); return Number.isFinite(g) ? g - 1 : 0; }
  if (systemId === 'coc7' || (Number.isFinite(v('CON')) && v('CON') > 20)) { const c = v('CON'); return Number.isFinite(c) ? (c - 50) / 10 : 0; }
  const c = v('CON');
  return Number.isFinite(c) ? c : 0;
}
/** Fator do nojo pela Constituição (1 = normal; menor = resiste). */
export const resistFactor = mod => Math.max(0.3, Math.min(1.6, 1 - 0.12 * (Number(mod) || 0)));
/** Caminhos dos atributos na ficha (para a penalidade do vômito). */
export function attrPaths(actor) {
  const d = actor?.data;
  if (!d) return [];
  for (const k of ['atributos', 'attributes', 'caracteristicas']) {
    const o = d[k];
    if (o && typeof o === 'object') return Object.keys(o).filter(x => Number.isFinite(Number(o[x]))).map(x => `${k}.${x}`);
  }
  return [];
}

// ---------------------------------------------------------------- inundação (grade de cômodo)
/** Bits da inundação (base64) → Uint8Array (1 por célula, w*h). */
export function floodCells(f) {
  const n = (f?.w || 0) * (f?.h || 0);
  const out = new Uint8Array(Math.max(0, n));
  if (!n || typeof f.b !== 'string') return out;
  let bin;
  try { bin = atob(f.b); } catch { return out; }
  for (let i = 0; i < n; i++) out[i] = (bin.charCodeAt(i >> 3) >> (i & 7)) & 1;
  return out;
}
/** Uint8Array de células → base64. */
export function packCells(cells) {
  const bytes = new Uint8Array(Math.ceil(cells.length / 8));
  for (let i = 0; i < cells.length; i++) if (cells[i]) bytes[i >> 3] |= 1 << (i & 7);
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}
/** O ponto está numa célula inundada? */
export function floodAt(f, cells, x, z) {
  if (!f || !cells) return false;
  const i = Math.floor((x - f.x0) / f.c), j = Math.floor((z - f.z0) / f.c);
  if (i < 0 || j < 0 || i >= f.w || j >= f.h) return false;
  return cells[j * f.w + i] === 1;
}
