// Aparência de raça e de monstro humanoide no boneco 2.5D (V5, pedidos 63 e 65) — dados puros (sem DOM).
//   applyRaceLook(recipe, res, { rnd, keep })  → receita com pele, cabelo, olhos, orelhas, chifres, cauda, focinho,
//                                                padrão de pele, pernas, costas, altura e proporções da raça
//   dollRecipe(spec, name)                     → receita completa a partir da forma curta do bestiário (art.doll)
const clone = o => JSON.parse(JSON.stringify(o));
const FEAT_KEYS = ['horns', 'hornColor', 'tail', 'tailColor', 'snout', 'snoutColor', 'tusks', 'topEars', 'pattern', 'patternColor', 'legs', 'shell', 'glow'];
const FEAT_NONE = { horns: 'none', hornColor: '', tail: 'none', tailColor: '', snout: 'none', snoutColor: '', tusks: 'none', topEars: 'none', pattern: 'none', patternColor: '', legs: 'human', shell: '', glow: '' };

/**
 * Aplica a aparência da raça (res = resolveRace(...)). opts.keep = mantém cor de pele/cabelo/olhos e altura atuais
 * quando já cabem na raça (trocar de sub-raça não sorteia tudo de novo). opts.rnd = gerador 0..1.
 */
export function applyRaceLook(recipe, res, { rnd = Math.random, keep = false } = {}) {
  const r = clone(recipe || {});
  const L = res?.look || {};
  const one = (list, cur) => (keep && cur && list?.includes(cur) ? cur : list?.length ? list[Math.floor(rnd() * list.length)] : cur);
  r.body ||= {}; r.face ||= {}; r.hair ||= {}; r.acc ||= {}; r.clothes ||= {};
  r.body.skin = one(L.skin, r.body.skin) || r.body.skin;
  r.face.eyeColor = one(L.eyes, r.face.eyeColor) || r.face.eyeColor;
  // altura (dentro da faixa da raça) e proporções
  const [h0, h1] = L.height || [1.55, 1.95];
  const fem = r.base === 'fem' ? -0.05 : 0;
  const curH = Number(r.body.height);
  r.body.height = +(keep && curH >= h0 && curH <= h1 ? curH : Math.max(0.6, h0 + (h1 - h0) * (0.25 + rnd() * 0.6) + fem)).toFixed(2);
  if (L.muscle != null) r.body.muscle = Math.max(0, Math.min(1, L.muscle + (rnd() - 0.5) * 0.12));
  if (L.weight != null) r.body.weight = Math.max(0, Math.min(1, L.weight + (rnd() - 0.5) * 0.1));
  // rosto
  r.face.ears = L.ears || 'normal';
  if (L.faceShape) r.face.shape = L.faceShape;
  if (L.nose) r.face.nose = L.nose;
  if (L.noseSize != null) r.face.noseSize = L.noseSize;
  if (L.brows) r.face.brows = L.brows;
  if (L.eyes2) r.face.eyes = L.eyes2;
  // cabelo e barba
  if (L.hair === null) { r.hair.style = 'bald'; r.hair.facial = 'none'; r.hair.highlight = ''; if (!L.brows) r.face.brows = 'none'; }
  else {
    if (r.hair.style === 'bald' && !keep) r.hair.style = 'messy';
    r.hair.color = one(L.hair, r.hair.color) || r.hair.color;
    if (L.hair2 && !keep) r.hair.style = L.hair2;
    if (L.noBeard) r.hair.facial = 'none';
    else if (L.facial) r.hair.facial = L.facial;
    else if (L.beard && r.base !== 'fem' && (!r.hair.facial || r.hair.facial === 'none' || r.hair.facial === 'stubble')) r.hair.facial = rnd() < 0.5 ? 'full' : 'long';
    r.hair.neon = !!L.hairNeon;
    if (r.face.brows === 'none' && !L.brows) r.face.brows = 'natural';
  }
  // traços
  const feat = { ...FEAT_NONE };
  for (const k of FEAT_KEYS) if (L[k] != null) feat[k] = L[k];
  if (feat.pattern !== 'none' && !feat.patternColor && L.patternColor) feat.patternColor = L.patternColor;
  r.feat = feat;
  // costas (asas)
  if (L.back) r.acc.back = { id: L.back, color: L.back === 'wings_fairy' ? '#bfe8ff' : L.back === 'wings_demon' ? '#3a1a1a' : (r.body.skin || '#f1efe9') };
  else if (r.acc.back && /^wings/.test(r.acc.back.id || '')) r.acc.back = { id: 'none' };
  if (L.marks) r.marks = [...new Set([...(r.marks || []), ...L.marks])];
  // pernas de bode/cavalo: sem calça e sem sapato
  if (feat.legs !== 'human') { r.clothes.bottom = { id: 'none' }; r.clothes.shoes = { id: 'barefoot' }; }
  r.race = { id: res.id, sub: res.sub || null };
  return r;
}

const piece = v => (Array.isArray(v) ? { id: v[0], ...(v[1] ? { color: v[1] } : {}), ...(v[2] ? { color2: v[2] } : {}) } : v);
/** Receita completa (para normalize) da forma curta do bestiário. */
export function dollRecipe(spec = {}, name = 'Monstro') {
  const r = {
    v: 2, name, seed: (name.length * 7919) % 100000 + 11, base: spec.base || 'masc',
    body: { ...(spec.body || {}) }, face: { ...(spec.face || {}) }, hair: { ...(spec.hair || {}) },
    marks: spec.marks || [], clothes: {}, acc: {}, weapons: [], style: spec.style || { light: 'neutral', outline: 0.7 },
    feat: { ...FEAT_NONE, ...(spec.feat || {}) },
  };
  for (const [k, v] of Object.entries(spec.clothes || {})) r.clothes[k] = piece(v);
  for (const k of ['top', 'outer', 'armor', 'shoulders', 'bottom', 'gloves']) r.clothes[k] ||= { id: 'none' };
  r.clothes.shoes ||= { id: 'barefoot' };
  for (const [k, v] of Object.entries(spec.acc || {})) r.acc[k] = piece(v);
  for (const k of ['hat', 'glasses', 'mask', 'neck', 'ears', 'back', 'belt', 'wrist', 'implant', 'cyberarm']) r.acc[k] ||= { id: 'none' };
  r.weapons = (spec.weapons || []).map(([type, mount, color]) => ({ type, mount: mount || 'hand', color: color || '#c9ced6' }));
  if (spec.feat?.ears) r.face.ears = spec.feat.ears;
  return r;
}
