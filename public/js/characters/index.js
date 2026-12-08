// API pública dos personagens 2.5D (app.characters): catálogo (roupas, cabelos, acessórios…),
// normalização/aleatório/roupas, retratos e quadros avulsos, mídia de token e tamanho, amostragem de
// animações (mesmo esqueleto do desenho) e extensões do criador.
import * as C from './catalog.js';
import { paintPortrait, paintFrame, prepare, FRAME, solidify } from './painter.js';
import { ANIMS, ANIM_NAMES, EXPR, animDuration, resolveAnim, sampleAnim as sample, defaultD } from './anims.js';
import { measure, solve } from './rig.js';
import { dollTokenSize, service, prefs, savePrefs, DOLL_POSES } from './dollMedia.js';
import { DIR_THETA } from './frames.js';
import { makeCanvas } from './paint/util.js';
import { frameSpec } from './framing.js'; // V8 (4.1a): quadro por receita/animação

/** Retrato pintado (canvas size×size). opts: { theta, expr, background } */
export function renderPortrait(recipe, size = 256, opts = {}) {
  const c = makeCanvas(size, size);
  paintPortrait(c, recipe, size, opts);
  return c;
}

/** Um quadro avulso (canvas). opts: { dir (0..7) | theta, anim, frame, expr, height, limbs, flash } */
export function renderFrame(recipe, opts = {}) {
  const H = Math.max(64, Math.min(1400, opts.height || 512));
  const P = prepare(C.normalize(recipe));
  const auto = opts.auto !== false;
  const W = Math.round(H * (auto ? frameSpec(P, opts.anim || 'idle').aspect : FRAME.aspect)); // V8 (4.1a): largura do quadro da receita nesta animação
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const theta = opts.theta ?? DIR_THETA[((opts.dir || 0) % 8 + 8) % 8];
  paintFrame(ctx, P, { theta, anim: opts.anim || 'idle', frame: opts.frame || 0, expr: opts.expr, W, H, limbs: opts.limbs, flash: opts.flash, armed: opts.armed, aim: opts.aim, auto: opts.auto !== false, shadow: opts.shadow }); // V7: armed/aim (folhas de revisão)
  solidify(ctx, c);
  return c;
}

const _dCache = new Map();
function dFor(recipe) {
  if (!recipe) return defaultD();
  const key = JSON.stringify(recipe);
  let D = _dCache.get(key);
  if (!D) { D = measure(C.normalize(recipe)); if (_dCache.size > 32) _dCache.delete(_dCache.keys().next().value); _dCache.set(key, D); }
  return D;
}

/**
 * Pose de uma animação no instante t (0..1 do ciclo/da animação) — o mesmo esqueleto usado no desenho.
 * opts: { recipe, armed }. Devolve a pose (root, spine, head, armL/armR, legL/legR, …).
 */
export function sampleAnim(name, t = 0, opts = {}) {
  return sample(name, t, { D: dFor(opts.recipe), armed: opts.armed || null }).pose;
}
/** Juntas 3D (unidades de altura do corpo; +x esquerda, +y cima, +z frente) de uma animação no instante t. */
export function sampleJoints(name, t = 0, opts = {}) {
  const D = dFor(opts.recipe);
  const s = sample(name, t, { D, armed: opts.armed || null });
  const J = solve(D, s.pose);
  const pick = p => [+p[0].toFixed(4), +p[1].toFixed(4), +p[2].toFixed(4)];
  return {
    name: s.name, t: s.t, hip: pick(J.P0), chest: pick(J.chest), neck: pick(J.neckTop), head: pick(J.head),
    armL: { shoulder: pick(J.armL.S), elbow: pick(J.armL.E), wrist: pick(J.armL.W), hand: pick(J.armL.T) },
    armR: { shoulder: pick(J.armR.S), elbow: pick(J.armR.E), wrist: pick(J.armR.W), hand: pick(J.armR.T) },
    legL: { hip: pick(J.legL.H), knee: pick(J.legL.K), ankle: pick(J.legL.A), toe: pick(J.legL.toe) },
    legR: { hip: pick(J.legR.H), knee: pick(J.legR.K), ankle: pick(J.legR.A), toe: pick(J.legR.toe) },
  };
}

/** Monta o objeto app.characters. */
export function buildApi(app) {
  return {
    // catálogo
    OUTFITS: C.OUTFITS, OUTFIT_SETS: C.OUTFIT_SETS, OUTFIT_SLOTS: C.OUTFIT_SLOTS,
    HAIRSTYLES: C.HAIRSTYLES, ACCESSORIES: C.ACCESSORIES, ACC_SLOTS: C.ACC_SLOTS,
    MARKS: C.MARKS, WEAPONS: C.WEAPONS, EXPRESSIONS: C.EXPRESSIONS, ANIMATIONS: C.ANIM_LIST,
    PALETTES: C.PALETTES, OPTIONS: C.OPTIONS, POSES: DOLL_POSES, DEFAULT_RECIPE: C.DEFAULT_RECIPE, ERAS: C.ERAS,
    // receitas
    normalize: C.normalize, randomRecipe: C.randomRecipe, applyOutfit: C.applyOutfit, fromLegacy: C.fromLegacy, isLegacyRecipe: C.isLegacyRecipe,
    outfitById: C.outfitById, hairById: C.hairById, accById: C.accById,
    /** Peças do catálogo filtradas: { slot, era } */
    listOutfits({ slot, era } = {}) { return C.OUTFITS.filter(o => o.id !== 'none' && o.id !== 'barefoot' && (!slot || o.slot === slot) && (!era || o.era === era || o.era === 'todos')); },
    // desenho
    renderPortrait, renderFrame,
    /** media de token para a receita */
    media(recipe) { return { type: 'doll', recipe: C.normalize(recipe) }; },
    tokenSize: dollTokenSize,
    /** Aplica a receita a um token (media, tamanho e colisor). */
    async applyToToken(tokenId, recipe) {
      const st = app.store;
      const r = C.normalize(recipe);
      const changes = { media: { type: 'doll', recipe: r }, size: dollTokenSize(r) };
      changes.collider = { ...(st.entity(tokenId)?.collider || {}), radius: 0.25, height: +(r.body.height).toFixed(2) }; // jogador também pode (o servidor limita)
      return st.updateEntity(tokenId, changes);
    },
    // animações (contrato V4 §3.5)
    ANIM_NAMES, sampleAnim, sampleJoints,
    animDuration, resolveAnim, hasAnim: n => !!ANIMS[n], expressionParams: n => EXPR[n] || null,
    /** Botões extras na barra do criador: push({ icon, label, onClick(ctx) }) — ctx = { recipe, reload(recipe), close(), app }. */
    creatorExtensions: [],
    open: opts => app.openCharacterCreator?.(opts),
    /** Toca uma animação só neste cliente (sem sincronizar). */
    playLocal(tokenId, name) { const v = app.scenes?.view?.(tokenId); v?.custom?.controller?.play(name); },
    stats: () => service().info(),
    prefs, savePrefs,
  };
}
