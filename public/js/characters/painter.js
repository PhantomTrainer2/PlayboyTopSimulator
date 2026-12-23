// Pintor do personagem 2.5D: monta um quadro (vista θ, animação, quadro, expressão) a partir da receita.
// Puro Canvas2D (funciona no worker com OffscreenCanvas). Silhueta 100% opaca por dentro.
// Ordem de profundidade POR TRECHO de membro: cada braço/perna é pintado numa camada própria e composto
// em pedaços (atrás do tronco, ombro/deltoide sobre o tronco, antebraço/mão na frente, joelho na frente
// da pelve, mão na frente do rosto) conforme a geometria 3D da pose — os ombros não ficam sempre na frente.
import { measure, solve, makeProjector, vsTorso, add3, app, lerp3 } from './rig.js';
import { frameData, exprParams } from './anims.js';
import { normalize, isSymmetric, WEAPON_INFO } from './catalog.js';
import { LIGHTS, rng, mix, shade, rgba, brushTexture, tubePath, lerp, clamp, makeCanvas, deepen } from './paint/util.js';
import { drawNeck, drawTorsoSkin, drawArmSkin, drawLegSkin, drawFootSkin, armSamples, legSamples, tubeFrom, levelEdges, dropShadow, pelvisCurve } from './paint/body.js';
import { makeHead, drawHead } from './paint/head.js';
import { hairPrep, drawHairBack, drawHairFront, hairBackFirst } from './paint/hair.js';
import { drawTorsoGarment, drawSleeves, drawGloveAndHand, drawPauldron, drawLegWear, drawPelvisWear, torsoGarmentOrder, paintCloth, boxOf } from './paint/clothes.js';
import { drawHat, drawGlasses, drawMask, drawNeckAcc, drawEarrings, drawWrist, drawBelt, drawBackItem, mountedWeapons, weaponShape, handHeld, castGlow, drawFlashlight, drawUnderProp, drawImplants } from './paint/gear.js';
import { outfitById } from './catalog.js';
import { drawBag } from './paint/accessories.js'; // V7 (C2b): bolsas e pochete
import { centaurCut } from './paint/centaur.js'; // V8 (4.1b): corte do torso humano na cintura do centauro
import { frameSpec, frameTransform, PP, OLD_SPEC } from './framing.js'; // V8 (4.1a): quadro por receita/animação · (4.1d) interruptor do cel-shading
import { skinPattern, hidesHumanNose, hasFeat, drawTail, drawShell, drawHorseBody, drawRaceLeg, raceHeadBack, raceHeadFront, drawSnout, drawTusks, drawGlow } from './paint/race.js';
import { horrorPose, horrorPrep } from './paint/horror.js';
import { HX_ZOOM } from '../horror/spec.js'; // V5 (W, 115): monstros de terror
import { twoHandedType, twoHandedDef } from './combatAnims.js'; // W5 (A1b): armas de duas mãos
import { applyAimPose } from './aimPose.js'; // V7 (1): mira/olhar ("jogo de cintura")
import { HAND_PROPS, heldPose } from './paint/handProps.js'; // V8 W2 G6: objetos na mão (copo, bandeja, vassoura...)
import { isToon } from './rig.js'; // V7 (46): estilo Anime/Toon
import { drawCyberLeg } from './paint/cyber.js'; // V7 (U-gente)
import { drawLegCast } from './paint/health.js'; // W4 (hospital, item 30): gesso na perna
import { paintCreature } from './creatures/index.js'; // V9 (3.3): monstros que não são gente

/** Funções internas emprestadas ao pintor do terror (braços extras, segunda cabeça). */
const HORROR_API = { drawArm: (S, A) => drawArm(S, A), makeHead, drawHead };

/** Layout do quadro: altura = 1.25 × altura do corpo; largura = 0.72 × altura do quadro; pés a 0.025 da base. */
export const FRAME = { units: 1.25, aspect: 0.72, ground: 0.025 };

const _prep = new Map();
/** Prepara (e guarda) medidas e cores derivadas de uma receita. */
export function prepare(recipe) {
  const key = typeof recipe === 'string' ? recipe : JSON.stringify(recipe);
  let P = _prep.get(key);
  if (P) return P;
  const r = normalize(typeof recipe === 'string' ? JSON.parse(recipe) : recipe);
  if (r.creature) { // V9 (3.3): sem medidas de gente; o pintor é o da família
    P = { r, key, D: { creature: true }, symmetric: false };
    if (_prep.size > 64) _prep.delete(_prep.keys().next().value);
    _prep.set(key, P);
    return P;
  }
  const D = measure(r);
  const skin = r.body.age > 0.6 ? mix(r.body.skin, '#b8a89a', (r.body.age - 0.6) * 0.25) : r.body.skin;
  const hairC = r.hair.color;
  P = {
    r, D, key, skin,
    browColor: r.hair.browColor || (lumOf(hairC) > 0.55 ? shade(hairC, -0.35) : shade(hairC, -0.1)),
    facialColor: r.hair.facialColor || hairC,
    symmetric: isSymmetric(r),
  };
  if (_prep.size > 64) _prep.delete(_prep.keys().next().value);
  _prep.set(key, P);
  return P;
}
const lumOf = c => { const n = parseInt(c.slice(1), 16); return ((n >> 16 & 255) * 0.299 + (n >> 8 & 255) * 0.587 + (n & 255) * 0.114) / 255; };

// ---------------------------------------------------------------- camadas (reaproveitadas)
const _layers = new Map();
function layer(W, H, i) {
  const key = W + 'x' + H + ':' + i;
  let L = _layers.get(key);
  if (!L) {
    if (_layers.size > 24) { for (const k of _layers.keys()) { _layers.delete(k); break; } }
    const c = makeCanvas(W, H);
    // CPU (willReadFrequently): a pintura na GPU dentro do worker é ~10× mais lenta e disputa com a cena 3D
    L = { c, ctx: c.getContext('2d', { willReadFrequently: true }) };
    _layers.set(key, L);
  }
  return L;
}

/** Decodifica membros perdidos: string 'aL,aR,lL,lR,h,nL,nR' ou objeto { armL, armR, legL, legR, head, handL, handR } (V5: mãos). */
export function parseLimbs(v) {
  if (!v) return {};
  if (typeof v === 'string') { const s = new Set(v.split(',')); return { armL: s.has('aL'), armR: s.has('aR'), legL: s.has('lL'), legR: s.has('lR'), head: s.has('h'), handL: s.has('nL'), handR: s.has('nR') }; }
  return { armL: !!v.armL, armR: !!v.armR, legL: !!v.legL, legR: !!v.legR, head: !!v.head, handL: !!v.handL, handR: !!v.handR };
}
export function limbsKey(v) { const L = parseLimbs(v); return [L.armL && 'aL', L.armR && 'aR', L.legL && 'lL', L.legR && 'lR', L.head && 'h', L.handL && !L.armL && 'nL', L.handR && !L.armR && 'nR'].filter(Boolean).join(','); }
/** Lanterna: { on, mount } → 'hl1' (mão esq.), 'hr0', 'he1' (cabeça), 'ch1' (peito) ou ''. */
export function flashKey(fl) {
  if (!fl || !fl.mount) return '';
  const m = { hand_l: 'hl', hand_r: 'hr', head: 'he', chest: 'ch', weapon: 'hr' }[fl.mount];
  const col = typeof fl.color === 'string' && /^#[0-9a-f]{6}$/i.test(fl.color) ? fl.color.slice(1).toLowerCase() : '';
  return m ? m + (fl.on ? 1 : 0) + col : '';
}

const LOCO = new Set(['idle', 'walk', 'run', 'sneak', 'crouch', 'crouch_walk', 'drunk', 'drunk_idle', 'talk', 'hold', 'carry_back', 'fall', 'land', 'jump']);

/**
 * Pinta um quadro em ctx (que deve estar limpo). opts:
 *  { theta, anim, frame, expr, W, H, armed, noWeapons, detail, transform:{k,ox,oy}, gaze, limbs, flash, aim (V7) }
 * Retorna metadados { name, seat, lying, anchorY } da animação.
 */
export function paintFrame(ctx, recipeOrPrep, opts = {}) {
  const P = recipeOrPrep && recipeOrPrep.D ? recipeOrPrep : prepare(recipeOrPrep);
  const { r, D } = P;
  if (r.creature) return paintCreature(ctx, r, opts); // V9 (3.3)
  const W = opts.W || ctx.canvas.width, H = opts.H || ctx.canvas.height;
  // V8 (4.1a): com `opts.auto` (FrameService/worker, renderFrame, bestiário) o quadro é o da receita/animação (framing.js): k/ox/oy ajustam o
  // quadro w×u (pés a `g` da base) ao canvas W×H. Sem `auto` (criador, folhas, miniaturas) vale o quadro de antes, exatamente.
  const auto = !!opts.auto && !opts.transform;
  const spec = auto ? (opts.spec || frameSpec(P, opts.anim || 'idle')) : OLD_SPEC; // opts.spec: quadro explícito (arte parada do bestiário: só a pose parada)
  const kBase = auto ? frameTransform(spec, W, H).k : H / FRAME.units;
  const k = opts.transform?.k ?? kBase * (r.horror ? HX_ZOOM : 1); // V5 (W): monstro a 88% do quadro
  const ox = opts.transform?.ox ?? W / 2, oy = opts.transform?.oy ?? H - spec.g * k;
  // W5 (A1b): `armed` com sufixo '+2' (dollMedia) = arma de duas mãos com a mão esquerda livre → pose.twoHand (rig.js: armL.gripTo vale); sem o sufixo e sem `armed`, decide pela receita
  let armedOpt = opts.armed;
  const limbs = parseLimbs(opts.limbs);
  const flash = typeof opts.flash === 'string' ? opts.flash : flashKey(opts.flash);
  let twoHand = false;
  if (typeof armedOpt === 'string' && armedOpt.endsWith('+2')) { armedOpt = armedOpt.slice(0, -2); twoHand = true; }
  else if (!armedOpt) twoHand = gripTwoHand(r, null, flash, !!opts.noWeapons);
  if (flash.startsWith('hl')) twoHand = false;
  const armedK = armedOpt || armedKind(r);
  const fd = frameData(opts.anim || 'idle', opts.frame || 0, { armed: armedK, D });
  const pose = fd.pose;
  if (twoHand) pose.twoHand = true;
  // lanterna na mão: o braço aponta para a frente nas animações de locomoção
  if ((flash.startsWith('hl') || flash.startsWith('hr')) && LOCO.has(fd.name)) {
    const k2 = flash.startsWith('hl') ? 'armL' : 'armR';
    pose[k2] = { ...pose[k2], pitch: fd.name === 'run' ? 1.05 : 1.32, roll: 0.06, elbow: fd.name === 'run' ? 0.6 : 0.22, twist: -0.25, wrist: -0.05, hand: 'grip', curl: 0.75, thumb: 0.8, spread: 0 };
  }
  // V8 W2 G6: objeto na mão (handProps.js). Só sem arma na mão, sem lanterna na mão e sem item próprio da animação.
  const held = opts.held && (!fd.def.prop || fd.def.prop === 'item') && !armedK && flash !== 'hl' && flash !== 'hr' && HAND_PROPS[opts.held] ? opts.held : '';
  if (held) heldPose(pose, held, fd.name);
  // V7 (1): tronco/cabeça/braço para onde o token mira ou olha (código curto, só quando há mira)
  if (opts.aim) applyAimPose(pose, opts.aim);
  if (r.horror) horrorPose(r.horror, pose, fd); // V5 (W): corcunda, arma arrastada
  const J = solve(D, pose);
  const theta = opts.theta || 0;
  const pr = makeProjector(theta);
  const detail = opts.detail ?? (H >= 560 ? 2 : H >= 300 ? 1 : 0);
  const seed = r.seed | 0;
  let rs = rng(seed * 7 + 3);
  const S = {
    ctx, main: ctx, r, D, J, pr, theta, pose, detail, W, H, k, ox, oy,
    L: LIGHTS[r.style.light] || LIGHTS.neutral,
    px: 1 / k, pxInv: k, outline: r.style.outline,
    rimW: Math.max(1.3 / k, 0.0035),
    skin: P.skin, browColor: P.browColor, facialColor: P.facialColor,
    breath: pose.breath || 0, hairSwing: pose.hairSwing || 0,
    animName: fd.name, animT: fd.t, // V8 (4.1b): fase do ciclo para a marcha das patas do centauro
    cel: PP.cel, ilw: clamp(0.55 + 0.45 * H / 448, 0.7, 1), // V8 (4.1d): cel-shading ligado e largura da linha interna (1 px a partir de 448)
    spec, shadow: !opts.transform && opts.shadow !== false && !fd.def.lying, // V8 (4.1d): sombra de contato elíptica (não em retrato, nem deitado, nem no token em cena: ver FrameService)
    expr: exprParams(fd.face.expr ? null : (opts.expr || r.face.expression || 'neutral'), fd.face),
    gaze: opts.gaze || null,
    rand: () => rs(), randFixed: (s = 0) => rng(seed * 131 + s * 977 + 17),
    prop: held || (fd.def.prop && !(fd.def.propUntil && fd.t > fd.def.propUntil) ? fd.def.prop : null), // V8 W2 G6: 'item' (animação hold) cede ao objeto do token
    noRecipeWeapons: !!opts.noWeapons,
    armedDraw: !!armedK && /attack|atk_|gk_|shoot|cast/.test(fd.name), // W4 (44): atk_*/gk_* também desenham a arma de receita na mão
    limbs, flash,
    toon: isToon(r), // V7 (46): estilo Anime/Toon (sombra em 2 tons, rosto de olhos grandes, contorno limpo)
  };
  // V5 (63): traços de raça (padrão de pele, focinho/bico cobrindo nariz e boca, sem orelhas)
  const ft = S.r.feat;
  if (ft) {
    if (ft.pattern && ft.pattern !== 'none') S.skinFx = (c, box) => skinPattern(S, c, box);
    S.noHumanNose = hidesHumanNose(r);
    S.noHumanMouth = ['beak', 'owl', 'vulture', 'turtle', 'dragon', 'reptile', 'hippo'].includes(ft.snout);
  }
  if (r.face.ears === 'none') S.hideEars = true;
  if (fd.face.expr) S.expr = exprParams(fd.face.expr, fd.face);
  if (opts.expr && ['dead', 'sleep'].includes(opts.expr)) S.expr = exprParams(opts.expr, {});
  if (r.horror) S.hx = horrorPrep(S, fd, HORROR_API); // V5 (W, 115): partes do monstro (paint/horror.js)
  ctx.save();
  ctx.setTransform(k, 0, 0, k, ox, oy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  drawCharacter(S, fd);
  finish(S, W, H, k, ox, oy);
  mark('finish');
  ctx.restore();
  rs = null;
  return { name: fd.name, seat: fd.def.seat || null, lying: !!fd.def.lying, anchor: fd.def.anchor || null, J, D };
}

/**
 * W5 (A1b): a mão de apoio segura o cabo? Só com arma de DUAS MÃOS (lista em combatAnims.js) e a mão esquerda livre (sem escudo/segunda arma
 * na receita nem lanterna na mão esquerda). wdef = arma do arsenal equipada (ela substitui as da receita); sem wdef usa a arma 'hand' da receita.
 */
export function gripTwoHand(r, wdef = null, flash = '', noWeapons = false) {
  if ((flash || '').startsWith('hl')) return false;
  if (wdef) return twoHandedDef(wdef);
  if (noWeapons) return false;
  const ws = r.weapons || [];
  const w = ws.find(x => x.mount === 'hand');
  if (!w || ws.some(x => x.mount === 'offhand')) return false;
  return twoHandedType(w.type);
}

/** Tipo de arma empunhada pela receita (para poses armadas). */
export function armedKind(r) {
  if (r.horror && r.horror.weapon && r.horror.weapon !== 'nenhuma') return 'blade'; // V5 (W): arma gigante do monstro
  const w = (r.weapons || []).find(x => x.mount === 'hand');
  if (!w) return null;
  const k = WEAPON_INFO[w.type]?.kind;
  if (k === 'gun') return ['rifle', 'shotgun', 'smg', 'crossbow', 'heavycrossbow', 'plasma_rifle', 'grenade_launcher', 'fuzil_projeteis', 'plasma_pesado', 'lanca_chamas', 'rifle_longo'].includes(w.type) ? 'gun2' : 'gun'; // V7 (45): armas de guerra usam pose de dois braços
  if (k === 'bow') return 'bow';
  if (k === 'pole') return 'pole';
  return 'blade';
}

// ---------------------------------------------------------------- composição por camadas
/** Caixa em pixels (inteiros, dentro do quadro) de pontos 3D com margem em unidades do corpo. */
function pixBox(S, pts3, margin) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts3) { const q = S.pr(p); if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
  const k = S.k;
  const X0 = Math.max(0, Math.floor(S.ox + (x0 - margin) * k)), X1 = Math.min(S.W, Math.ceil(S.ox + (x1 + margin) * k));
  const Y0 = Math.max(0, Math.floor(S.oy + (y0 - margin) * k)), Y1 = Math.min(S.H, Math.ceil(S.oy + (y1 + margin) * k));
  return { x: X0, y: Y0, w: Math.max(1, X1 - X0), h: Math.max(1, Y1 - Y0) };
}
/** Pinta numa camada só dentro da caixa (limpa a área usada da vez anterior + a nova). */
function paintInto(S, L, bb, fn) {
  const c = L.ctx;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  if (L.bb) c.clearRect(L.bb.x, L.bb.y, L.bb.w, L.bb.h);
  else c.clearRect(0, 0, S.W, S.H);
  L.bb = bb;
  c.clearRect(bb.x, bb.y, bb.w, bb.h);
  c.save();
  c.beginPath(); c.rect(bb.x, bb.y, bb.w, bb.h); c.clip();
  c.setTransform(S.k, 0, 0, S.k, S.ox, S.oy);
  c.lineJoin = 'round'; c.lineCap = 'round';
  const prev = S.ctx;
  S.ctx = c;
  try { fn(); } finally { S.ctx = prev; c.restore(); }
}
function blit(S, L) {
  const m = S.main, b = L.bb;
  m.save(); m.setTransform(1, 0, 0, 1, 0, 0);
  if (b) m.drawImage(L.c, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h); else m.drawImage(L.c, 0, 0);
  m.restore();
}
/** Compõe a camada recortada por uma máscara (maskFn pinta a área visível com alfa; pode ser suave). */
function blitMasked(S, L, maskFn) {
  const T = layer(S.W, S.H, 'mask');
  const t = T.ctx, b = L.bb || { x: 0, y: 0, w: S.W, h: S.H };
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.globalCompositeOperation = 'source-over';
  t.clearRect(b.x, b.y, b.w, b.h);
  t.drawImage(L.c, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);
  t.save();
  t.beginPath(); t.rect(b.x, b.y, b.w, b.h); t.clip();
  t.globalCompositeOperation = 'destination-in';
  t.setTransform(S.k, 0, 0, S.k, S.ox, S.oy);
  t.fillStyle = '#000';
  maskFn(t);
  t.restore();
  t.globalCompositeOperation = 'source-over';
  T.bb = b;
  blit(S, T);
}
/** Cápsula (tubo) em volta de uma polilinha 2D. */
function capsule(c, pts, r) {
  tubePath(c, pts.map(p => ({ x: p.x, y: p.y, l: r, r })));
  c.fill();
}
const meanD = (S, pts) => pts.reduce((a, p) => a + S.pr(p).d, 0) / pts.length;

/** Classifica os trechos do braço: na frente do tronco (só quando passam POR CIMA da silhueta do tronco). */
function classifyArm(S, A) {
  const { J, pr } = S;
  const judge = (pts, lowRule) => {
    let over = 0, front = 0;
    for (const p of pts) { const v = vsTorso(J, pr, p); if (v.over) { over++; if (v.front) front++; } }
    if (over) return front * 2 >= over;
    // fora da silhueta do tronco: mãos ao lado das coxas vão na frente das pernas quando estão mais perto da câmera
    return lowRule ? meanD(S, pts) > pr(J.levels[8].c).d - 0.004 : false;
  };
  const upper = judge([0.45, 0.7, 0.95].map(t => lerp3(A.S, A.E, t)), false);
  const fore = judge([0.2, 0.55, 0.9].map(t => lerp3(A.E, A.W, t)), true);
  const hand = judge([A.W, lerp3(A.W, A.T, 0.5), A.T], true);
  // ombro do lado de longe não ganha deltoide por cima do tronco
  const sd = pr(A.S).d - pr(J.levels[2].c).d;
  const cap = sd > -S.D.SW * 0.38;
  return { upper, fore: fore || (upper && hand), hand: hand || fore, cap };
}
function classifyLeg(S, Lg) {
  const { J, pr } = S;
  let over = 0, front = 0;
  for (const t of [0.55, 0.8, 1]) { const v = vsTorso(J, pr, lerp3(Lg.H, Lg.K, t)); if (v.over) { over++; if (v.front && v.m > 0.004) front++; } }
  return over > 0 && front * 2 >= over;
}

// ---------------------------------------------------------------- ordem de pintura
/** Perfil opcional (globalThis.__dollProf = {}): soma o tempo de cada etapa da pintura. */
function mark(name) { const P = globalThis.__dollProf; if (!P) return; const n = performance.now(); if (name !== 'start') P[name] = (P[name] || 0) + n - (P._t || n); P._t = n; }
function drawCharacter(S, fd) {
  mark('start');
  const { J, pr, D } = S;
  const HC = makeHead(S);
  S.HC = HC;
  const Hh = hairPrep(S);
  const backFirst = hairBackFirst(HC);
  const sideView = !backFirst && Math.abs(HC.cos) < 0.5;
  const torsoD = pr(J.chest).d;
  const facing = Math.cos(S.theta - J.yawAt[3]) > -0.1;
  const weapons = mountedWeapons(S);
  const lim = S.limbs;
  const headless = !!lim.head;
  const ft = hasFeat(S.r) ? S.r.feat : null; // V5: traços de raça
  const hx = S.hx || null; // V5 (W, 115): monstro de terror
  const noHead = headless || !!hx?.ownHead;
  // ---- camadas dos braços e pernas
  let li = 0;
  const arms = [];
  for (const A of [J.armL, J.armR]) {
    A.elbowBend = (A === J.armL ? S.pose.armL?.elbow : S.pose.armR?.elbow) || 0;
    const miss = A.side > 0 ? lim.armL : lim.armR;
    if (miss) { arms.push({ A, miss: true }); continue; }
    const L = layer(S.W, S.H, li++);
    const cane = A.side > 0 && S.r.acc.wrist?.id === 'cane' ? [[A.T[0], 0, A.T[2] + 0.05]] : []; // V7 (46): bengala até o chão
    paintInto(S, L, pixBox(S, [A.S, A.E, A.W, A.T, add3(A.S, [0, 0.03, 0]), ...cane], D.armW * 0.9 + D.hand * 0.6 + 0.04), () => (hx?.frameArm ? hx.frameArm(A) : drawArm(S, A, fd))); // V8 P4: armação de quitina/metal (paint/horror.js)
    arms.push({ A, L, cls: classifyArm(S, A), d: (pr(A.S).d + pr(A.E).d + pr(A.W).d) / 3 });
  }
  arms.sort((a, b) => (a.d ?? 0) - (b.d ?? 0));
  const legs = [];
  for (const Lg of [J.legL, J.legR]) {
    const miss = (Lg.side > 0 ? lim.legL : lim.legR) || !!hx?.noLegs;
    if (miss) { legs.push({ Lg, miss: true, d: pr(Lg.H).d }); continue; }
    const L = layer(S.W, S.H, li++);
    paintInto(S, L, pixBox(S, [Lg.H, Lg.K, Lg.A, Lg.heel, Lg.toe, Lg.ball], D.thighW * 0.75 + 0.045), () => (hx?.frameLeg ? hx.frameLeg(Lg) : drawLeg(S, Lg))); // V8 P4
    legs.push({ Lg, L, front: classifyLeg(S, Lg), d: (pr(Lg.H).d + pr(Lg.K).d + pr(Lg.A).d) / 3 });
  }
  legs.sort((a, b) => a.d - b.d);
  mark('layers');
  // ---- 1) coisas atrás do corpo
  drawBackItem(S, 'behind');
  drawShell(S, 'behind');
  drawTail(S, 'behind');
  drawHorseBody(S, 'behind');
  if (hx) hx.paint('behind');
  if (facing && !noHead) drawHat(S, HC, 'back');
  for (const w of weapons) if (w.depth < torsoD - 0.01) weaponShape(S, w.w.type, w.g, w.t, w.w.color, { sheathed: w.sheathed });
  if (backFirst && !noHead) drawHairBack(S, HC, Hh);
  mark('back');
  // ---- 2) braços inteiros atrás (o que for da frente é repintado depois por cima)
  for (const a of arms) if (!a.miss) { blit(S, a.L); if (!a.cls.hand) heldFor(S, a.A, fd); }
  // ---- 3) prancha/objetos no chão e pernas
  drawUnderProp(S);
  for (const l of legs) if (!l.miss) blit(S, l.L);
  mark('blitLimbs');
  // ---- 4) pescoço e tronco
  if (hx?.frameNeck) hx.frameNeck(); else drawNeck(S); // V8 P4
  const cut = centaurCut(S); // V8 (4.1b): centauro — só o torso acima da cintura (o resto é o corpo equino)
  if (cut) cut.begin(S.ctx);
  if (hx?.frameTorso) hx.frameTorso(); else drawTorsoSkin(S); // V8 P4
  drawImplants(S, 'torso');
  if (!hx) underwear(S); // monstro sem roupa: pele lisa, como um manequim
  drawPelvisWear(S);
  mark('torso');
  if (!hx?.frameLeg) blendLegsIntoPelvis(S, legs); // V8 P4: pernas de armação não se fundem com a pelve
  mark('blend');
  const order = torsoGarmentOrder(S);
  for (const slot of order) {
    drawTorsoGarment(S, slot);
    if (slot === 'top') drawBelt(S);
  }
  if (!order.includes('top')) drawBelt(S);
  if (cut) cut.end(S.ctx);
  if (hx) hx.paint('torso');
  mark('garments');
  // ---- 5) joelhos/coxas na frente da pelve (sentado, agachado de frente) — saia/hakama/vestido longo cobrem
  const covered = legsCovered(S);
  for (const l of legs) if (!l.miss && l.front && !covered && !hx?.frameLeg) {
    const Lg = l.Lg;
    const a = pr(lerp3(Lg.H, Lg.K, 0.3)), b = pr(Lg.K), c2 = pr(Lg.A), f = pr(Lg.toe);
    const rr = D.thighW * 0.75;
    dropShadow(S, cx => { tubePath(cx, tubeFrom(S, legSamples(S, Lg), 0.25, 1, 0.006)); }, { alpha: 0.3 });
    blitMasked(S, l.L, t => {
      capsule(t, [a, b, c2, f], rr);
      t.globalCompositeOperation = 'destination-in';
      const g = t.createLinearGradient(pr(Lg.H).x, pr(Lg.H).y, a.x, a.y);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
      t.fillStyle = g; t.fillRect(-2, -2, 4, 4);
    });
  }
  // ---- 6) ombros (deltoide) por cima do tronco e ombreiras
  for (const a of arms) if (!a.miss && a.cls.cap && !a.cls.upper) {
    const A = a.A;
    const c = pr(lerp3(A.S, A.E, 0.12));
    const R = D.armW * 1.35;
    blitMasked(S, a.L, t => {
      const g = t.createRadialGradient(c.x, c.y, R * 0.45, c.x, c.y, R);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      t.fillStyle = g; t.fillRect(c.x - R, c.y - R, R * 2, R * 2);
    });
  }
  mark('kneesCaps');
  stumps(S, 'body');
  drawNeckAcc(S);
  drawBackItem(S, 'front');
  drawBag(S, 'front'); // V7 (C2b)
  drawTail(S, 'front');
  drawHorseBody(S, 'front');
  if (hx) hx.paint('front');
  for (const w of weapons) if (w.depth >= torsoD - 0.01) weaponShape(S, w.w.type, w.g, w.t, w.w.color, { sheathed: w.sheathed });
  for (const a of arms) if (!a.miss && !a.cls.upper) drawPauldron(S, a.A);
  // costas visíveis: capa/mochila por cima
  drawBackItem(S, 'over');
  drawShell(S, 'over');
  drawImplants(S, 'chest');
  if (sideView && !noHead) drawHairBack(S, HC, Hh);
  mark('accBack');
  // ---- 7) trechos dos braços na frente do tronco
  for (const a of arms) {
    if (a.miss) continue;
    const { A, cls } = a;
    if (!cls.upper && !cls.fore && !cls.hand) continue;
    const pts = [];
    if (cls.upper) pts.push(pr(lerp3(A.S, A.E, 0.32)), pr(A.E));
    if (cls.fore) { if (!pts.length) pts.push(pr(lerp3(A.E, A.W, 0.08))); pts.push(pr(A.W)); }
    if (cls.hand) { if (!pts.length) pts.push(pr(A.W)); pts.push(pr(A.T)); }
    if (pts.length < 2) pts.push(pr(A.T));
    const rad = Math.max(D.armW, D.hand * 0.6);
    dropShadow(S, cx => { tubePath(cx, pts.map(p => ({ x: p.x, y: p.y, l: D.foreW * 0.55, r: D.foreW * 0.55 }))); });
    blitMasked(S, a.L, t => capsule(t, pts, rad));
    if (cls.upper) drawPauldron(S, A);
    if (cls.hand) heldFor(S, A, fd);
  }
  mark('armsFront');
  // ---- 8) cabeça
  if (!headless && hx?.ownHead) hx.paint('head', HC);
  else if (!headless) {
    if (hx) hx.paint('headBack', HC);
    if (!facing) drawHat(S, HC, 'back');
    if (ft) raceHeadBack(S, HC);
    drawHead(S, HC, ft ? { afterFace: () => { drawSnout(S, HC); drawTusks(S, HC); drawGlow(S, HC); } } : undefined);
    drawImplants(S, 'face');
    if (!backFirst && !sideView) drawHairFront(S, HC, Hh);
    if (!backFirst && !sideView) drawHairBack(S, HC, Hh);
    if (backFirst || sideView) drawHairFront(S, HC, Hh);
    if (ft) raceHeadFront(S, HC);
    drawMask(S, HC);
    drawGlasses(S, HC);
    drawEarrings(S, HC);
    drawHat(S, HC, 'front');
    if (hx) hx.paint('face', HC);
    if (S.flash.startsWith('he')) drawFlashlight(S, null, 'head');
  } else stumps(S, 'head');
  mark('head');
  // ---- 9) mão/antebraço na frente do rosto (beber, acenar, mão no queixo…)
  if (!headless) for (const a of arms) {
    if (a.miss) continue;
    const A = a.A;
    const hc = pr(J.head);
    const hd = hc.d + D.headD * 0.25;
    const near = [A.W, A.T, lerp3(A.E, A.W, 0.6)].some(p => { const q = pr(p); return Math.hypot(q.x - hc.x, q.y - hc.y) < D.headH * 0.75 && q.d > hd; });
    if (!near) continue;
    const pts = [pr(lerp3(A.E, A.W, 0.35)), pr(A.W), pr(A.T)];
    dropShadow(S, cx => { tubePath(cx, pts.map(p => ({ x: p.x, y: p.y, l: D.foreW * 0.5, r: D.foreW * 0.5 }))); }, { alpha: 0.3 });
    blitMasked(S, a.L, t => capsule(t, pts, Math.max(D.foreW, D.hand * 0.6)));
    heldFor(S, A, fd);
  }
  if (S.flash.startsWith('ch')) drawFlashlight(S, null, 'chest');
  mark('end');
}

/**
 * Funde o alto das coxas com a pelve (calça/pele): repinta as pernas por cima da peça da pelve com uma máscara
 * que vai de transparente (quadril) a opaca (gancho) — some a "fralda"/borda dura entre quadril e coxa.
 * Saias e vestidos não (a perna fica embaixo); perna do lado de longe de perfil também não.
 */
function blendLegsIntoPelvis(S, legs) {
  const b = S.r.clothes.bottom;
  const def = b && b.id !== 'none' ? outfitById('bottom', b.id) : null;
  if (def?.g?.kind === 'skirt') return;
  const top = S.r.clothes.top?.id && S.r.clothes.top.id !== 'none' ? outfitById('top', S.r.clothes.top.id) : null;
  if (top?.g?.dress && !def) return;
  const { J, pr } = S;
  const L8 = J.levels[8], L9 = J.levels[9];
  const pc = pr(L8.c).d;
  const a = pr(add3(L8.c, app(L8.R, [0, 0.012, 0]))), z = pr(add3(L9.c, app(L9.R, [0, -0.025, 0])));
  for (const l of legs) {
    if (l.miss) continue;
    if (pr(l.Lg.H).d < pc - S.D.hipJX * 0.55) continue;
    blitMasked(S, l.L, t => {
      const g = t.createLinearGradient(a.x, a.y, z.x, z.y);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.35, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,1)');
      t.fillStyle = g; t.fillRect(-2, -3, 4, 4);
    });
  }
}

/** Saia, hakama, vestido ou casaco longo cobrindo os joelhos (as coxas não aparecem por cima deles). */
function legsCovered(S) {
  const c = S.r.clothes;
  const b = c.bottom?.id && c.bottom.id !== 'none' ? outfitById('bottom', c.bottom.id) : null;
  if (b?.g?.kind === 'skirt' && b.g.len >= 0.45) return true;
  for (const slot of ['top', 'outer', 'armor']) {
    const it = c[slot];
    const d = it?.id && it.id !== 'none' ? outfitById(slot, it.id) : null;
    if (d?.g && ['knee', 'calf', 'ankle'].includes(d.g.len)) return true;
  }
  return false;
}

/** Objeto/arma na mão + brilho de magia + lanterna. */
function heldFor(S, A, fd) {
  handHeld(S, A);
  if (S.hx) S.hx.held(A); // V5 (W): garras e arma gigante
  // V7 (1): a lanterna NA MÃO agora é um objeto 3D na mão pintada (items/gear.js) — o facho sai dela; aqui só a pose
  if (fd.def.fx === 'cast' && fd.t > 0.25 && fd.t < 0.9) castGlow(S, A, Math.sin((fd.t - 0.25) / 0.65 * Math.PI));
}

function drawArm(S, A) {
  drawArmSkin(S, A);
  drawImplants(S, 'arm', A);
  drawSleeves(S, A);
  // V5 (96): mão decepada — sem mão, toco no pulso
  if (A.side > 0 ? S.limbs.handL : S.limbs.handR) { wristStump(S, A); return; }
  drawGloveAndHand(S, A);
  drawWrist(S, A);
}
function wristStump(S, A) {
  const ctx = S.ctx, p = S.pr(A.W), q = S.pr(lerp3(A.E, A.W, 0.9));
  const rot = Math.atan2(p.y - q.y, p.x - q.x) + Math.PI / 2;
  const rx = S.D.wristW * 0.62, ry = S.D.wristW * 0.38;
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, rx);
  g.addColorStop(0, '#c23a3a'); g.addColorStop(0.5, '#8a1414'); g.addColorStop(1, '#3a0404');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(240,220,200,0.85)'; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx * 0.3, ry * 0.32, rot, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(120,10,10,0.9)'; ctx.lineWidth = Math.max(S.px * 1.2, rx * 0.16);
  ctx.beginPath(); ctx.moveTo(p.x, p.y + ry * 0.5); ctx.lineTo(p.x + rx * 0.05, p.y + ry * 2.2); ctx.stroke();
}

function drawLeg(S, Lg) {
  if (S.r.feat?.legs && S.r.feat.legs !== 'human' && drawRaceLeg(S, Lg)) return; // V5: pernas de bode/cavalo/ave
  const it = S.r.clothes.bottom;
  const def = it && it.id !== 'none' ? outfitById('bottom', it.id) : null;
  const pantsFull = def?.g?.kind === 'pants' && def.g.len >= 0.95;
  const shoe = S.r.clothes.shoes;
  if (!pantsFull) drawLegSkin(S, Lg);
  if (!shoe || shoe.id === 'barefoot' || shoe.id === 'sandals' || shoe.id === 'geta') drawFootSkin(S, Lg);
  drawLegWear(S, Lg);
  drawCyberLeg(S, Lg); // V7 (U-gente): perna cibernética
  drawLegCast(S, Lg); // W4 (hospital, item 30): gesso na perna (só com acc.wrist = leg_cast)
}

/** Tocos de membros perdidos (desmembramento). */
function stumps(S, phase) {
  const { ctx, J, D, pr, limbs } = S;
  const blood = (p, rx, ry, rot = 0) => {
    const g = ctx.createRadialGradient(p.x - rx * 0.2, p.y - ry * 0.2, 0, p.x, p.y, Math.max(rx, ry));
    g.addColorStop(0, '#c23a3a'); g.addColorStop(0.45, '#8a1414'); g.addColorStop(0.8, '#4a0606'); g.addColorStop(1, '#2a0303');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, p.y, rx, ry, rot, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(240,220,200,0.85)'; ctx.beginPath(); ctx.ellipse(p.x + rx * 0.1, p.y, rx * 0.28, ry * 0.3, rot, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(120,10,10,0.9)'; ctx.lineWidth = Math.max(S.px * 1.4, rx * 0.12);
    for (let i = 0; i < 3; i++) { const x = p.x + (i - 1) * rx * 0.5; ctx.beginPath(); ctx.moveTo(x, p.y + ry * 0.6); ctx.lineTo(x + rx * 0.05, p.y + ry * (1.4 + i * 0.5)); ctx.stroke(); }
  };
  if (phase === 'body') {
    for (const A of [J.armL, J.armR]) if ((A.side > 0 ? limbs.armL : limbs.armR)) { const p = pr(lerp3(A.S, A.E, 0.08)); blood(p, D.armW * 0.6, D.armW * 0.45); }
    for (const Lg of [J.legL, J.legR]) if ((Lg.side > 0 ? limbs.legL : limbs.legR) && !S.hx?.noLegs) { const p = pr(lerp3(Lg.H, Lg.K, 0.12)); blood(p, D.thighW * 0.55, D.thighW * 0.3); }
  } else if (phase === 'head') {
    const p = pr(lerp3(J.neckBase, J.neckTop, 0.7));
    blood(p, D.neckW * 0.55, D.neckW * 0.3);
  }
}

/** Roupa íntima automática quando falta peça (decência e leitura da silhueta). */
function underwear(S) {
  const c = S.r.clothes;
  const top = c.top?.id && c.top.id !== 'none' ? outfitById('top', c.top.id) : null;
  const dress = top?.g?.dress;
  const col = '#2a2228';
  if ((!c.bottom || c.bottom.id === 'none') && !dress) {
    const Lp = [], Rp = [], V = [];
    for (let i = 7; i <= 9; i++) { const e = levelEdges(S, i, 0.002); Lp.push({ x: e.l, y: e.y }); Rp.push({ x: e.r, y: e.y }); V.push(e.vis); }
    const o = { L: Lp, R: Rp, V };
    const build = ctx => { ctx.beginPath(); ctx.moveTo(Lp[0].x, Lp[0].y); ctx.lineTo(Lp[1].x, Lp[1].y); pelvisCurve(ctx, o); ctx.lineTo(Rp[0].x, Rp[0].y); ctx.quadraticCurveTo((Lp[0].x + Rp[0].x) / 2, Lp[0].y + 0.006, Lp[0].x, Lp[0].y); ctx.closePath(); };
    paintCloth(S, build, col, 'cotton', boxOf([...Lp, ...Rp]), { seed: 2 });
  }
  if ((!top || top.g === null) && S.D.breasts > 0.12 && (!c.outer || c.outer.id === 'none') && (!c.armor || c.armor.id === 'none' || c.armor.id === 'harness')) {
    const Lp = [], Rp = [];
    for (let i = 3; i <= 4; i++) { const e = levelEdges(S, i, 0.002); Lp.push({ x: e.l, y: e.y - (i === 3 ? 0.012 : -0.008) }); Rp.push({ x: e.r, y: e.y - (i === 3 ? 0.012 : -0.008) }); }
    const build = ctx => { ctx.beginPath(); ctx.moveTo(Lp[0].x, Lp[0].y); ctx.lineTo(Lp[1].x, Lp[1].y); ctx.lineTo(Rp[1].x, Rp[1].y); ctx.lineTo(Rp[0].x, Rp[0].y); ctx.quadraticCurveTo((Lp[0].x + Rp[0].x) / 2, Lp[0].y + 0.01, Lp[0].x, Lp[0].y); ctx.closePath(); };
    paintCloth(S, build, col, 'cotton', boxOf([...Lp, ...Rp]), { seed: 3 });
  }
}

/** Acabamento: gradação (luz de cima, oclusão no chão), granulação de pincel e contorno da silhueta. */
function finish(S, W, H, k, ox, oy) {
  const ctx = S.main;
  // caixa do personagem (cabelo/chapéu/capa com folga): todo o acabamento trabalha só nela
  const J = S.J;
  const bb = pixBox(S, [J.head, J.neckTop, J.P0, ...J.levels.map(l => l.c), J.armL.S, J.armL.E, J.armL.W, J.armL.T, J.armR.S, J.armR.E, J.armR.W, J.armR.T, J.legL.K, J.legL.A, J.legL.toe, J.legL.heel, J.legR.K, J.legR.A, J.legR.toe, J.legR.heel, ...(S.hx?.bb || []), ...(S.xbb || [])], 0.2);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  const g = ctx.createLinearGradient(0, oy - 1.05 * k, 0, oy);
  g.addColorStop(0, rgba(S.L.light, 0.06));
  g.addColorStop(0.45, rgba(S.L.light, 0));
  g.addColorStop(0.85, rgba(S.L.shadow, 0.05));
  g.addColorStop(1, rgba(S.L.shadow, S.toon ? 0.14 : 0.26));
  ctx.fillStyle = g;
  ctx.fillRect(bb.x, bb.y, bb.w, bb.h);
  if (S.L.ambient && S.r.style.light === 'paranormal') { ctx.fillStyle = rgba(S.L.ambient, 0.1); ctx.fillRect(bb.x, bb.y, bb.w, bb.h); }
  if (S.detail > 0 && !S.toon) { // V7 (46): o toon não leva granulação de pincel (cores limpas)
    const tex = brushTexture();
    const pat = ctx.createPattern(tex, 'repeat');
    if (pat) {
      const s = clamp(k / 900, 0.35, 1.2);
      if (typeof DOMMatrix !== 'undefined') pat.setTransform?.(new DOMMatrix([s, 0, 0, s, 0, 0]));
      ctx.globalAlpha = 0.06;
      ctx.fillStyle = pat;
      ctx.fillRect(bb.x, bb.y, bb.w, bb.h);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
  // V8 (4.1d): luz de recorte — fio claro na borda do lado da sombra (3º tom do cel-shading), só dentro da silhueta
  if (PP.cel && S.L.rimA > 0) {
    const T = layer(W, H, 'ol');
    const t = T.ctx;
    const d = clamp(0.5 + 1.6 * H / 768, 0.8, 2.2);
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-over';
    t.clearRect(bb.x, bb.y, bb.w, bb.h);
    t.drawImage(ctx.canvas, bb.x, bb.y, bb.w, bb.h, bb.x, bb.y, bb.w, bb.h);
    t.globalCompositeOperation = 'destination-out';
    t.drawImage(ctx.canvas, bb.x, bb.y, bb.w, bb.h, bb.x - d, bb.y - d * 0.35, bb.w, bb.h); // a figura deslocada para a luz; sobra o crescente do outro lado
    t.globalCompositeOperation = 'source-in';
    t.fillStyle = S.L.rim;
    t.fillRect(bb.x, bb.y, bb.w, bb.h);
    t.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.globalAlpha = clamp(S.L.rimA * 0.55, 0, 0.5);
    ctx.drawImage(T.c, bb.x, bb.y, bb.w, bb.h, bb.x, bb.y, bb.w, bb.h);
    ctx.restore();
  }
  // contorno escuro só na silhueta externa (as peças se fundem por dentro)
  if (S.outline > 0.02) {
    const T = layer(W, H, 'ol');
    const t = T.ctx;
    t.setTransform(1, 0, 0, 1, 0, 0);
    t.globalCompositeOperation = 'source-over';
    t.clearRect(bb.x, bb.y, bb.w, bb.h);
    t.drawImage(ctx.canvas, bb.x, bb.y, bb.w, bb.h, bb.x, bb.y, bb.w, bb.h);
    t.globalCompositeOperation = 'source-in';
    // V8 (4.1d): #181412 cheio (2,75 px no LOD de 768; escala pelo LOD, 1 px no mínimo); antes: roxo escuro translúcido
    t.fillStyle = PP.cel ? OUTLINE_COL : S.toon ? rgba('#1c1222', 0.8 + 0.2 * S.outline) : rgba(deepen(S.L.shadow, 0.3), 0.55 + 0.4 * S.outline); // V7 (46): contorno de desenho
    t.fillRect(bb.x, bb.y, bb.w, bb.h);
    t.globalCompositeOperation = 'source-over';
    const rad = PP.cel ? clamp(2.75 * H / 768 * clamp(S.outline / 0.6, 0.45, 1.3), 1, 3) : clamp(k * (S.toon ? 0.0019 : 0.0016) * (0.5 + S.outline), S.toon ? 0.85 : 0.7, 2.6);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'destination-over';
    // 4 deslocamentos bastam para contornos finos; 8 nos médios e 12 nos grossos
    const n = rad < 1.6 ? 4 : rad < 2.2 ? 8 : 12;
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2 + (n === 4 ? Math.PI / 4 : 0); ctx.drawImage(T.c, bb.x, bb.y, bb.w, bb.h, bb.x + Math.cos(a) * rad, bb.y + Math.sin(a) * rad, bb.w, bb.h); }
    ctx.restore();
  }
  // V8 (4.1d): sombra de contato elíptica sob os pés, dentro do quadro (atrás de tudo); some com a altura do pé (pulo)
  if (PP.cel && S.shadow) contactShadow(S, ctx, k, ox, oy);
  void lerp; void ox;
}

const OUTLINE_COL = '#181412'; // V8 (4.1d): cor da silhueta externa

/** V8 (4.1d): sombra de contato — elipse suave sob os pés (centauro: sob os 4 cascos), desenhada ATRÁS do que já foi pintado. */
function contactShadow(S, ctx, k, ox, oy) {
  const { J, pr } = S;
  let x0 = Infinity, x1 = -Infinity, hMin = Infinity;
  const take = p => { const x = pr(p).x; if (x < x0) x0 = x; if (x > x1) x1 = x; };
  if (S.xbb && S.r.feat?.legs === 'horse') { for (const p of S.xbb) { take(p); if (p[1] < hMin) hMin = p[1]; } hMin = Math.max(0, hMin - (S.pose.lift || 0)); }
  else { for (const Lg of [J.legL, J.legR]) for (const p of [Lg.heel, Lg.toe]) { take(p); if (p[1] < hMin) hMin = p[1]; } }
  if (!(x1 >= x0)) return;
  const air = clamp(1 - hMin * 3.2, 0.12, 1); // pé no ar (pulo/queda): sombra mais fraca
  const rx = Math.max(0.11, (x1 - x0) / 2 + 0.075) * k, cx = ox + (x0 + x1) / 2 * k;
  const ry = Math.min(rx * 0.24, Math.max(1.5, S.spec.g * k * 0.8));
  const gy = oy + 0.0015 * k;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.translate(cx, gy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, rgba(OUTLINE_COL, 0.42 * air));
  g.addColorStop(0.55, rgba(OUTLINE_COL, 0.3 * air));
  g.addColorStop(1, rgba(OUTLINE_COL, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- retrato
/**
 * Retrato pintado (cabeça e ombros, 3/4) com fundo dramático no estilo da luz escolhida.
 * Síncrono; devolve um canvas size×size (ou desenha no ctx dado).
 */
export function paintPortrait(target, recipe, size = 256, opts = {}) {
  const P = prepare(recipe);
  const ctx = target.getContext ? target.getContext('2d') : target;
  const L = P.r.style.light;
  // fundo
  if (opts.background !== false) {
    const bg = ctx.createRadialGradient(size * 0.5, size * 0.42, size * 0.05, size * 0.5, size * 0.5, size * 0.75);
    const pal = { paranormal: ['#5a0c0e', '#140405'], warm: ['#5a3a1e', '#140c08'], cold: ['#1e3450', '#070b12'], soft: ['#4a4650', '#1a181e'], neutral: ['#3a3646', '#0f0e14'] }[L] || ['#3a3646', '#0f0e14'];
    bg.addColorStop(0, pal[0]); bg.addColorStop(1, pal[1]);
    ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size);
    if (L === 'paranormal') {
      ctx.strokeStyle = 'rgba(255,40,30,0.35)'; ctx.lineWidth = size * 0.012;
      ctx.beginPath(); ctx.arc(size * 0.5, size * 0.45, size * 0.36, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(size * 0.5, size * 0.45, size * 0.3, 0.3, 2.6); ctx.stroke();
    }
  }
  const D = P.D;
  const k = size / (D.headH * 2.45);
  const headY = 1 - D.headH * 0.5;
  const lay = makeCanvas(size, size);
  paintFrame(lay.getContext('2d'), P, {
    W: size, H: size, theta: opts.theta ?? -0.42, anim: 'idle', frame: 0, expr: opts.expr || P.r.face.expression,
    detail: 2, transform: { k, ox: size * 0.5, oy: size * 0.43 + headY * k },
  });
  ctx.drawImage(lay, 0, 0);
  return target;
}

/** Garante alfa cheio dentro da silhueta (fecha costuras anti-serrilhadas entre peças). */
export function solidify(ctx, canvas) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-over';
  ctx.drawImage(canvas, 0, 0);
  ctx.restore();
}

export { normalize, add3, app };
