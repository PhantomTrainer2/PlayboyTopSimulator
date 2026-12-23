// Animações do personagem 2.5D: poses-chave com suavização + ciclos procedurais (andar, correr, andar
// na ponta dos pés, bêbado…) com IK de pernas (pés plantados no chão, rolagem calcanhar→ponta, dedos que
// dobram) e mãos que abrem/fecham. Cada animação: { frames, fps, loop, hold?, seat?, lying?, ik?, pose(t, ctx) }.
// Também define as expressões faciais (parâmetros do rosto).
import { clamp, lerp } from './paint/util.js';
import { measure, ik2, rotYPR, rotZ, mul, app, appT, add3, sub3 } from './rig.js';
import { DEFAULT_RECIPE, normalize } from './catalog.js';
import { socialAnims, styledGait, floorSitAnim, seatStyleAnim, ensureSeatTalk } from './socialAnims.js';
import { conditionAnims, ensureCondAnim, COND_EXPR } from './conditionAnims.js';
import { bathAnims } from './bathAnims.js';
import { goreAnims } from './goreAnims.js';
import { horrorAnims, HX_EXPR } from './horrorAnims.js';
import { combatAnims } from './combatAnims.js'; // V7 (44): ataques por arma, reações pelo lado, finalizações
import { serviceAnims } from './serviceAnims.js';
import { clinicAnims } from './clinicAnims.js'; // V7 (W2j, 30): médico, enfermeira, cirurgia, recepção, sala de espera, cadeira de rodas
import { clubAnims } from './clubAnims.js'; // V7 (W2e, 38): DJ mixando e segurança parado // V7 (W1b, 34/36/37): comer, beber, servir, cozinhar, caixa
import { warAnims } from './warAnims.js'; // V7 (Z, 45): guerra genérica (tiro em atividade, recarga)
import { activityAnims } from './activityAnims.js'; // V7 (V2, bloco 3): varrer, rezar e treinar espada (Japão feudal)
import { horrorSceneAnims, HN_EXPR } from './horrorSceneAnims.js'; // V7 (T, 20/22): gente perturbada, cenas de morte em loop, enforcados
import { CREATURE_ANIMS } from './creatures/spec.js'; // V9 (3.3): animações das criaturas

const PI = Math.PI, TAU = PI * 2;
export const ease = {
  linear: k => k,
  inOut: k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
  out: k => 1 - Math.pow(1 - k, 3),
  in: k => k * k * k,
  outBack: k => 1 + 2.4 * Math.pow(k - 1, 3) + 1.4 * Math.pow(k - 1, 2),
  sine: k => 0.5 - Math.cos(k * PI) / 2,
  smooth: k => k * k * (3 - 2 * k),
};
const sm = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

let _D0 = null;
/** Medidas do corpo padrão (quando a animação é amostrada sem receita). */
export const defaultD = () => _D0 || (_D0 = measure(normalize(DEFAULT_RECIPE)));

export const REST = {
  root: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 },
  spine: { pitch: 0.02, roll: 0, yaw: 0 },
  head: { pitch: 0.0, roll: 0, yaw: 0 },
  armL: { pitch: 0.05, roll: 0.1, twist: 0.3, elbow: 0.24, wrist: 0.08, shrug: 0 },
  armR: { pitch: 0.05, roll: 0.1, twist: 0.3, elbow: 0.24, wrist: 0.08, shrug: 0 },
  legL: { pitch: 0, roll: 0.03, knee: 0.04, foot: 0, toe: 0 },
  legR: { pitch: 0, roll: 0.03, knee: 0.04, foot: 0, toe: 0 },
  breath: 0, lift: 0, hairSwing: 0, hairLift: 0, cloth: 0,
};

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
function merge(base, over) {
  const out = {};
  for (const k of Object.keys(base)) out[k] = isObj(base[k]) ? merge(base[k], over?.[k] || {}) : (over && k in over ? over[k] : base[k]);
  if (over) for (const k of Object.keys(over)) if (!(k in out)) out[k] = isObj(over[k]) ? merge({}, over[k]) : over[k];
  return out;
}
function lerpPose(a, b, t) {
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[k], y = b[k];
    if (isObj(x) || isObj(y)) out[k] = lerpPose(x || {}, y || {}, t);
    else if (typeof x === 'number' && typeof y === 'number') out[k] = x + (y - x) * t;
    else out[k] = t < 0.5 ? (x ?? y) : (y ?? x);
  }
  return out;
}
/** Soma deslocamentos numéricos (camadas: respiração, recuo…). */
function addPose(a, d) {
  const out = merge(a, {});
  for (const k of Object.keys(d)) {
    if (isObj(d[k])) out[k] = addPose(out[k] || {}, d[k]);
    else if (typeof d[k] === 'number') out[k] = (typeof out[k] === 'number' ? out[k] : 0) + d[k];
    else out[k] = d[k];
  }
  return out;
}
/** Poses-chave: list = [[t, pose, easeName?], …] (t de 0 a 1). base = pose de partida (REST ou de pé com IK). */
function keys(t, list, base = REST) {
  const L = list.map(([kt, p, e]) => [kt, merge(base, p), e]);
  if (t <= L[0][0]) return L[0][1];
  for (let i = 0; i < L.length - 1; i++) {
    const [t0, p0] = L[i], [t1, p1, e] = L[i + 1];
    if (t <= t1) return lerpPose(p0, p1, (ease[e] || ease.inOut)((t - t0) / Math.max(1e-6, t1 - t0)));
  }
  return L[L.length - 1][1];
}
const P = o => merge(REST, o);
const both = arm => ({ armL: arm, armR: arm });

// ---------------------------------------------------------------- IK das pernas
/** Posição do tornozelo para um pé apoiado: zc = z do tornozelo com o pé plano; f > 0 gira no calcanhar, f < 0 na planta. */
export function anklePos(D, x, zc, y, f) {
  const ah = D.ankleH, fl = D.footL;
  const c = Math.cos(f), s = Math.sin(f);
  if (f >= 0) { const hy = -0.92 * ah, hz = -0.22 * fl; const ry = hy * c + hz * s, rz = -hy * s + hz * c; return [x, -ry + y, zc + hz - rz]; }
  const by = -0.96 * ah, bz = 0.52 * fl; const ry = by * c + bz * s, rz = -by * s + bz * c;
  return [x, -ry + y, zc + bz - rz];
}
function hipOf(D, root, s) {
  const Rp = rotYPR(root.yaw || 0, root.pitch || 0, -(root.roll || 0));
  const P0 = [root.x || 0, D.hipY + (root.y || 0), root.z || 0];
  return { Rp, H: add3(P0, app(Rp, [s * D.hipJX, -0.018, 0.002])) };
}
/** Resolve uma perna para o pé { x, z, y, f, toe } (coordenadas do chão do personagem). */
function legIK(D, root, s, ft) {
  const { Rp, H } = hipOf(D, root, s);
  const A = anklePos(D, ft.x, ft.z, ft.y || 0, ft.f || 0);
  const dW = sub3(A, H);
  const dl = appT(Rp, dW);
  const roll = Math.atan2(s * dl[0], Math.max(0.05, -dl[1]));
  const Rl0 = mul(Rp, rotZ(s * roll));
  const v = appT(Rl0, dW);
  const k = ik2(v, D.thigh, D.shin);
  const planted = (ft.y || 0) < 0.012;
  const toe = ft.toe ?? (planted && (ft.f || 0) < 0 ? Math.min(1.1, -(ft.f || 0)) : 0);
  return { pitch: k.pitch, knee: Math.max(0, k.knee), roll, foot: (ft.f || 0) + (root.pitch || 0), toe };
}
/** Abaixa a pelve se os pés plantados não alcançam (sem esticar a perna além do limite). */
function clampRootY(D, root, feet) {
  let maxY = Infinity;
  for (const [s, ft] of [[1, feet.L], [-1, feet.R]]) {
    if (!ft || (ft.y || 0) > 0.03 || ft.free) continue;
    const A = anklePos(D, ft.x, ft.z, ft.y || 0, ft.f || 0);
    const { H } = hipOf(D, { ...root, y: 0 }, s);
    const L = (D.thigh + D.shin) * 0.992;
    const dx = H[0] - A[0], dz = H[2] - A[2];
    const h = Math.sqrt(Math.max(0, L * L - dx * dx - dz * dz));
    maxY = Math.min(maxY, A[1] + h - H[1]);
  }
  if (Number.isFinite(maxY) && (root.y || 0) > maxY) root.y = maxY;
}
/** Aplica IK quando a pose tem `feet` (substitui legL/legR). */
function fin(p, ctx) {
  if (!p.feet) return p;
  const D = ctx?.D || defaultD();
  if (p.clampRoot !== false) clampRootY(D, p.root, p.feet);
  p.legL = { ...p.legL, ...legIK(D, p.root, 1, p.feet.L) };
  p.legR = { ...p.legR, ...legIK(D, p.root, -1, p.feet.R) };
  if (p.ground === undefined) p.ground = true;
  return p;
}
const ft = (x, z, f = 0, y = 0, toe) => (toe === undefined ? { x, z, f, y } : { x, z, f, y, toe });
/** Base "de pé" com os pés plantados (IK). */
const STAND = { feet: { L: ft(0.058, 0.012), R: ft(-0.058, -0.012) } };
const SB = merge(REST, STAND);
const keysIK = (t, list, ctx) => fin(keys(t, list, SB), ctx);

// ---------------------------------------------------------------- empunhadura (arma/objeto na mão)
function armedArms(ctx, base) {
  const k = ctx.armed;
  if (!k) return base;
  if (k === 'gun2' || k === 'bow') return merge(base, { armR: { pitch: 0.72, roll: 0.06, elbow: 1.05, twist: -0.25, wrist: -0.1, hand: 'grip' }, armL: { pitch: 0.95, roll: -0.05, elbow: 1.2, twist: -0.55, hand: 'grip' } });
  if (k === 'pole') return merge(base, { armR: { pitch: 0.42, roll: 0.06, elbow: 1.05, twist: 0.1, hand: 'grip' }, armL: { pitch: 0.2, elbow: 0.5 } });
  return merge(base, { armR: { pitch: 0.42, roll: 0.08, elbow: 1.0, twist: 0.15, wrist: -0.15, hand: 'grip' } });
}

// ---------------------------------------------------------------- ciclo de marcha com IK
/**
 * G: { S: passada (2 passos, unid. de altura), beta: fração de apoio, lift, low (pelve), bob, lean, sway,
 *      strike, off (ângulos do pé), tip (ponta dos pés), width, pelvisYaw, chest, armSwing, armBias, elbow,
 *      elbowSwing, armRoll, curl, kick, headPitch, flight, drunk }
 */
function gait(t, ctx, G) {
  const D = ctx.D || defaultD();
  const fl = D.footL;
  const beta = G.beta;
  const p = merge(REST, {});
  const ph = t * TAU;
  // pelve
  const yawP = (G.pelvisYaw ?? 0.08) * Math.cos(ph);
  const bobPh = Math.cos(2 * TAU * (t - beta * 0.5));
  p.root.y = -(G.low || 0) + (G.flight ? -G.bob * bobPh : G.bob * bobPh);
  p.root.yaw = yawP;
  p.root.roll = (G.hipDrop ?? 0.035) * Math.sin(ph);
  p.root.x = (G.sway ?? 0.008) * Math.sin(ph);
  p.root.pitch = G.tilt || 0;
  // pés
  const feet = {};
  for (const [s, k, off] of [[1, 'L', 0], [-1, 'R', 0.5]]) {
    let phi = (t + off) % 1;
    const stanceTravel = beta * G.S;
    const zF = stanceTravel / 2 + (G.zoff || 0) + (G.drunk ? (s > 0 ? 0.025 : -0.03) * G.drunk : 0);
    const zB = zF - stanceTravel;
    let x = s * (G.width ?? 0.042);
    if (G.drunk) x = s * (G.width ?? 0.042) - s * 0.05 * G.drunk * Math.max(0, Math.sin(ph + (s > 0 ? 0 : PI) + 0.7));
    let f, z, y = 0, toe;
    const strike = G.strike ?? 0.24, offA = G.off ?? 0.55;
    if (phi < beta) {
      const sp = phi / beta;
      z = zF - sp * stanceTravel;
      if (G.tip) { f = -G.tip - 0.06 * Math.sin(sp * PI); }
      else if (sp < 0.16) f = strike * Math.pow(1 - sp / 0.16, 2);
      else if (sp > (G.heelOff ?? 0.58)) f = -offA * Math.pow((sp - (G.heelOff ?? 0.58)) / (1 - (G.heelOff ?? 0.58)), 1.6);
      else f = 0;
      feet[k] = { x, z, f, y: 0 };
    } else {
      const sw = (phi - beta) / (1 - beta);
      const e = ease.sine(sw);
      // começo: tornozelo onde o pé saiu; fim: onde o calcanhar toca
      const fStart = G.tip ? -G.tip : -offA, fEnd = G.tip ? -G.tip * 1.1 : strike;
      const a0 = anklePos(D, x, zB, 0, fStart), a1 = anklePos(D, x, zF, 0, fEnd);
      z = lerp(a0[2], a1[2], e) - (G.kick || 0) * Math.sin(sw * PI) * (1 - sw) * 1.6;
      const base = lerp(a0[1], a1[1], e);
      const lift = (G.lift || 0.05) * Math.pow(Math.sin(sw * PI), 0.85) + (G.kick || 0) * 0.9 * Math.sin(Math.min(1, sw * 1.6) * PI) * (1 - sw);
      y = base + lift;
      // pé: sai apontado, recolhe (ponta para cima) e prepara o toque
      f = sw < 0.35 ? lerp(fStart, 0.15, sm(sw / 0.35)) : lerp(0.15, fEnd, sm((sw - 0.35) / 0.65));
      if (G.tip) f = lerp(fStart, fEnd, sw) - 0.15 * Math.sin(sw * PI);
      toe = sw < 0.25 ? lerp(Math.min(1, offA), 0, sm(sw / 0.25)) : 0;
      // o tornozelo já está calculado: converte para "pé no ar" (y relativo ao pé plano)
      const flat = anklePos(D, x, 0, 0, f);
      feet[k] = { x, z: z - (flat[2]), f, y: y - flat[1], toe, free: true };
    }
  }
  p.feet = feet;
  clampRootY(D, p.root, feet);
  p.clampRoot = false;
  p.ground = false;
  // tronco: contra-giro e inclinação
  p.spine = { pitch: (G.lean || 0) + (G.leanBob || 0) * bobPh, yaw: -yawP * (G.chest ?? 2.2), roll: -p.root.roll * 0.6 };
  p.head = { pitch: (G.headPitch ?? 0) - (G.lean || 0) * 0.7, yaw: yawP * (G.chest ?? 2.2) * 0.75 - yawP, roll: -p.root.roll * 0.3 };
  // braços (balanço oposto à perna; levemente atrasado)
  const a = Math.cos(ph - (G.armLag ?? 0.25));
  const sw = G.armSwing ?? 0.3, eb = G.elbow ?? 0.3, es = G.elbowSwing ?? 0.3;
  for (const [s, k] of [[1, 'armL'], [-1, 'armR']]) {
    const fwd = -s * a; // + = braço à frente
    p[k] = {
      pitch: (G.armBias || 0) + sw * fwd, roll: G.armRoll ?? 0.1, twist: G.armTwist ?? 0.3,
      elbow: eb + es * Math.max(0, fwd) + (G.elbowBack || 0) * Math.max(0, -fwd), wrist: 0.1 + 0.1 * Math.max(0, -fwd), shrug: 0,
      curl: (G.curl ?? 0.38) + 0.06 * fwd, spread: G.spread ?? 0.1, thumb: G.thumb ?? 0.3,
    };
  }
  p.hairSwing = -0.25 * (G.speed || 0.3) + 0.1 * Math.sin(ph);
  p.hairLift = 0.25 * (G.speed || 0.3) * Math.abs(Math.sin(2 * ph));
  p.cloth = G.speed || 0.3;
  p.breath = 0.5 + 0.5 * Math.sin(2 * ph);
  if (G.kneeOut) { p.legL.out = G.kneeOut; p.legR.out = G.kneeOut; }
  if (ctx.armed && !G.noArmed) Object.assign(p, armedArms(ctx, { armR: p.armR, armL: p.armL }));
  if (G.extra) G.extra(p, t);
  return fin(p, ctx);
}
const WALK = { S: 0.74, beta: 0.6, lift: 0.045, low: 0.01, bob: 0.007, lean: 0.05, strike: 0.26, off: 0.6, width: 0.04, pelvisYaw: 0.09, armSwing: 0.32, armBias: 0.02, elbow: 0.24, elbowSwing: 0.32, curl: 0.38, speed: 0.35, headPitch: 0.02 };
const RUN = { S: 1.22, beta: 0.36, flight: true, lift: 0.06, kick: 0.11, low: 0.03, bob: 0.018, lean: 0.2, leanBob: 0.03, strike: 0.08, off: 0.75, heelOff: 0.4, width: 0.028, pelvisYaw: 0.13, chest: 1.7, armSwing: 0.75, armBias: 0.22, armLag: 0.1, elbow: 1.45, elbowSwing: 0.2, armRoll: 0.06, armTwist: 0.05, curl: 0.78, thumb: 0.8, spread: 0, speed: 1, headPitch: 0.04, tilt: 0.06 };
const SNEAK = { kneeOut: 0.12, S: 0.5, beta: 0.68, lift: 0.07, low: 0.05, bob: 0.004, lean: 0.24, tip: 0.32, off: 0.32, width: 0.05, pelvisYaw: 0.05, chest: 1.4, armSwing: 0.08, armBias: 0.16, elbow: 1.7, elbowSwing: 0.12, armRoll: 0.3, armTwist: -0.45, curl: 0.3, spread: 0.35, thumb: 0.2, speed: 0.2, headPitch: -0.05, tilt: 0.05,
  extra: (p, t) => { p.head.yaw += 0.35 * Math.sin(t * TAU * 0.5 + 0.4); p.armL.wrist = -0.35; p.armR.wrist = -0.3; } };
const CWALK = { kneeOut: 0.4, S: 0.52, beta: 0.64, lift: 0.05, low: 0.16, bob: 0.005, lean: 0.48, strike: 0.15, off: 0.45, width: 0.07, pelvisYaw: 0.05, chest: 1.4, armSwing: 0.18, armBias: 0.55, elbow: 0.8, elbowSwing: 0.2, armRoll: 0.16, curl: 0.4, speed: 0.25, headPitch: -0.12, tilt: 0.12 };
const DRUNK = { S: 0.6, beta: 0.62, lift: 0.04, low: 0.025, bob: 0.01, lean: 0.06, strike: 0.15, off: 0.45, width: 0.06, sway: 0.045, hipDrop: 0.07, pelvisYaw: 0.1, armSwing: 0.4, armBias: 0.1, armRoll: 0.42, elbow: 0.45, elbowSwing: 0.4, curl: 0.3, spread: 0.3, speed: 0.4, drunk: 1,
  extra: (p, t) => { const a = Math.sin(t * TAU + 0.5), b = Math.sin(t * TAU * 2 + 1.3); p.root.roll += 0.05 * b; p.spine.roll = 0.12 * a; p.spine.pitch += 0.06 * Math.sin(t * TAU * 2); p.head.roll = 0.22 * Math.sin(t * TAU + 1.6); p.head.pitch = 0.15 + 0.08 * b; p.head.yaw = 0.15 * Math.sin(t * TAU + 2); p.armL.roll += 0.2 * a; p.armR.roll -= 0.2 * a; } };

// ---------------------------------------------------------------- de pé (respiração, peso, mãos)
function idle(t, ctx) {
  const ph = t * TAU;
  const b = Math.sin(ph * 2), sw = Math.sin(ph + 0.6), slow = Math.sin(ph * 0.5);
  let p = merge(SB, {
    root: { x: 0.006 + sw * 0.006, roll: -0.02 + sw * 0.012, y: -0.004 },
    spine: { pitch: 0.025 + b * 0.008, roll: 0.012 - sw * 0.01 },
    head: { pitch: 0.02 - b * 0.012, roll: sw * 0.02, yaw: slow * 0.06 },
    armL: { roll: 0.11 + b * 0.01, elbow: 0.28 + b * 0.025, twist: 0.32, curl: 0.34 + b * 0.04, wrist: 0.1 },
    armR: { roll: 0.1 + b * 0.01, elbow: 0.22 + b * 0.025, twist: 0.28, curl: 0.3 - b * 0.04, wrist: 0.06 },
    feet: { L: ft(0.064, 0.03), R: ft(-0.05, -0.012) },
    breath: (b + 1) / 2, hairSwing: sw * 0.12,
  });
  p = armedArms(ctx, p);
  return fin(p, ctx);
}
function crouchPose(t, ctx) {
  const b = Math.sin(t * TAU);
  let p = merge(SB, {
    root: { y: -0.2, pitch: 0.16, z: -0.02 }, spine: { pitch: 0.3 + b * 0.012 }, head: { pitch: -0.46 },
    feet: { L: ft(0.1, 0.05, 0, 0), R: ft(-0.09, -0.03, -0.25, 0) }, legL: { out: 0.55 }, legR: { out: 0.5 },
    armL: { pitch: 0.55, elbow: 0.85, roll: 0.14, twist: 0.1, curl: 0.4 }, armR: { pitch: 0.7, elbow: 0.95, roll: 0.1, twist: 0.1, curl: 0.45 },
    breath: (b + 1) / 2,
  });
  p = armedArms(ctx, p);
  return fin(p, ctx);
}

// ---------------------------------------------------------------- poses-base usadas por várias animações
// sentado (V5, 27): mãos apoiadas nas coxas (antes os braços ficavam esticados para a frente, no ar)
const SIT = { spine: { pitch: -0.04 }, legL: { pitch: 1.5, knee: 1.5, roll: 0.07, foot: 0, out: 0.25 }, legR: { pitch: 1.45, knee: 1.42, roll: 0.06, out: 0.22 }, armL: { pitch: -0.15, elbow: 1.3, roll: 0.04, twist: -0.2, wrist: 0.3, hand: 'relax', curl: 0.22, spread: 0.1 }, armR: { pitch: -0.1, elbow: 1.25, roll: 0.05, twist: -0.2, wrist: 0.28, hand: 'relax', curl: 0.26, spread: 0.1 } };
// poltrona/sofá/trono (assento com braços): encostado, cotovelos abertos sobre os braços do assento e as mãos soltas
// por cima das coxas (de frente não fica "com os braços esticados para a frente")
const SIT_ARMS = { ...SIT, spine: { pitch: -0.1 }, head: { pitch: 0.04 }, armL: { pitch: -0.05, roll: 0.37, twist: -0.47, elbow: 1.41, wrist: 0.11, hand: 'relax', curl: 0.28 }, armR: { pitch: -0.03, roll: 0.35, twist: -0.45, elbow: 1.38, wrist: 0.14, hand: 'relax', curl: 0.32 } };
const LIE = { spine: { pitch: 0 }, head: { pitch: 0.08, yaw: 0.18 }, armL: { pitch: 0, roll: 0.18, elbow: 0.15, curl: 0.4 }, armR: { pitch: 0, roll: 0.16, elbow: 0.12, curl: 0.4 }, legL: { roll: 0.05, knee: 0.04 }, legR: { roll: 0.06, knee: 0.08, pitch: 0.04 } };
const DEAD = { head: { yaw: 0.75, roll: 0.25, pitch: 0.1 }, spine: { roll: 0.08, yaw: 0.06 }, armL: { roll: 0.95, pitch: 0.25, elbow: 0.75, twist: 0.3, hand: 'open', curl: 0.2 }, armR: { roll: 0.35, pitch: -0.1, elbow: 0.25, hand: 'open', curl: 0.3 }, legL: { roll: 0.22, knee: 0.35, pitch: 0.15 }, legR: { roll: 0.08, knee: 0.04 } };
const RIDE = { spine: { pitch: 0.16 }, head: { pitch: -0.1 }, legL: { pitch: 0.62, roll: 0.5, knee: 1.25, foot: 0.15 }, legR: { pitch: 0.62, roll: 0.5, knee: 1.25, foot: 0.15 }, ...both({ pitch: 0.75, elbow: 1.0, roll: 0.06, twist: 0.0, hand: 'fist' }), ground: false };
// dirigir (V5, 3): cotovelos dobrados e mãos no aro do volante (~0,4 m à frente e 0,34 m acima do quadril, ±0,16 m do
// centro); o gerenciador de veículos encaixa o quadril para as mãos caírem no volante de cada modelo
const DRIVE = { spine: { pitch: -0.12 }, legL: { pitch: 1.3, knee: 1.15 }, legR: { pitch: 1.3, knee: 1.2, foot: -0.2 }, armL: { pitch: 0.4, elbow: 1.65, twist: -0.15, roll: 0.22, wrist: -0.57, hand: 'fist' }, armR: { pitch: 0.4, elbow: 1.65, twist: -0.15, roll: 0.22, wrist: -0.57, hand: 'fist' }, ground: false };

// ---------------------------------------------------------------- animações
const A = {};
A.idle = { frames: 24, fps: 8, loop: true, ik: true, pose: idle, face: t => ({ blink: blinkAt(t, [0.83]) }) };
A.walk = { frames: 16, fps: 16, loop: true, ik: true, speed: 1.35, pose: (t, c) => gait(t, c, WALK) };
A.run = { frames: 12, fps: 20, loop: true, ik: true, speed: 3.6, pose: (t, c) => gait(t, c, RUN), face: () => ({ mouth: 0.25 }) };
A.sneak = { frames: 16, fps: 14, loop: true, ik: true, speed: 0.75, pose: (t, c) => gait(t, c, SNEAK), face: t => ({ blink: blinkAt(t, [0.4]) }) };
A.crouch = { frames: 12, fps: 6, loop: true, ik: true, pose: crouchPose, face: t => ({ blink: blinkAt(t, [0.6]) }) };
A.crouch_walk = { frames: 16, fps: 15, loop: true, ik: true, speed: 0.9, pose: (t, c) => gait(t, c, CWALK) };
A.drunk = { frames: 20, fps: 17, loop: true, ik: true, speed: 0.95, pose: (t, c) => gait(t, c, DRUNK), face: t => ({ expr: 'drunk', blink: blinkAt(t, [0.3, 0.75], 0.08) }) };
A.drunk_idle = { frames: 24, fps: 9, loop: true, ik: true, pose: (t, c) => { const a = Math.sin(t * TAU), b = Math.sin(t * TAU * 2 + 1); return fin(merge(SB, { root: { x: 0.03 * a, roll: 0.07 * a, y: -0.012 }, spine: { roll: -0.1 * a, pitch: 0.06 + 0.04 * b }, head: { roll: 0.25 * Math.sin(t * TAU + 1.4), pitch: 0.2 + 0.08 * b, yaw: 0.2 * Math.sin(t * TAU + 2) }, feet: { L: ft(0.085, 0.03), R: ft(-0.08, -0.03) }, armL: { roll: 0.3 + 0.12 * a, elbow: 0.4, curl: 0.25 }, armR: { roll: 0.3 - 0.12 * a, elbow: 0.5, curl: 0.3 }, breath: (b + 1) / 2 }), c); }, face: t => ({ expr: 'drunk', blink: blinkAt(t, [0.2, 0.6], 0.08) }) };
A.drunk_fall = { frames: 22, fps: 14, loop: false, hold: true, falls: true, pose: t => keys(t, [
  [0, { root: { roll: 0.05 }, head: { roll: 0.2, pitch: 0.15 }, ...both({ roll: 0.3, elbow: 0.4 }) }],
  [0.2, { root: { x: 0.04, roll: 0.22 }, spine: { roll: -0.2, pitch: 0.1 }, head: { roll: 0.35, pitch: 0.2 }, legL: { roll: 0.25, knee: 0.4, pitch: 0.2 }, legR: { roll: -0.05, knee: 0.15, pitch: -0.15 }, armL: { roll: 1.1, elbow: 0.5, hand: 'open' }, armR: { roll: 0.8, elbow: 0.6, pitch: 0.4, hand: 'open' } }, 'inOut'],
  [0.42, { root: { x: 0.06, roll: 0.3, y: -0.1 }, spine: { roll: -0.15, pitch: 0.25 }, head: { roll: 0.3, pitch: 0.3 }, legL: { roll: 0.2, knee: 1.2, pitch: 0.9 }, legR: { roll: 0.1, knee: 1.5, pitch: 0.5 }, armL: { roll: 0.9, pitch: 0.6, elbow: 0.4, hand: 'open' }, armR: { roll: 0.4, pitch: 0.9, elbow: 0.3, hand: 'open' } }, 'in'],
  [0.62, { root: { y: -0.36 }, spine: { pitch: -0.25, roll: 0.1 }, head: { pitch: -0.2, roll: 0.2 }, legL: { pitch: 1.35, roll: 0.35, knee: 0.8, foot: 0.3 }, legR: { pitch: 1.2, roll: 0.2, knee: 0.4, foot: 0.3 }, armL: { pitch: -0.4, roll: 0.5, elbow: 0.3, hand: 'open' }, armR: { pitch: -0.3, roll: 0.45, elbow: 0.2, hand: 'open' }, ground: false }, 'out'],
  [1, { root: { y: -0.37 }, spine: { pitch: -0.32, roll: 0.12 }, head: { pitch: 0.25, roll: 0.35, yaw: 0.2 }, legL: { pitch: 1.4, roll: 0.4, knee: 0.7, foot: 0.3 }, legR: { pitch: 1.3, roll: 0.25, knee: 0.3, foot: 0.4 }, armL: { pitch: -0.45, roll: 0.45, elbow: 0.25, curl: 0.3 }, armR: { pitch: -0.35, roll: 0.4, elbow: 0.2, curl: 0.35 }, ground: false }, 'inOut'],
]), face: t => ({ expr: t < 0.6 ? 'drunk' : 'dizzy' }) };
// pulo: impulso + subida (segura o último quadro no ar); a queda é "fall" e o toque "land" (escolhidos pela mídia)
A.jump = { frames: 10, fps: 20, loop: false, hold: true, ik: true, pose: (t, c) => {
  if (t < 0.45) return keysIK(t / 0.45, [
    [0, {}],
    [0.6, { root: { y: -0.1, pitch: 0.14 }, spine: { pitch: 0.32 }, head: { pitch: -0.25 }, ...both({ pitch: -0.55, roll: 0.12, elbow: 0.35, curl: 0.35 }) }, 'out'],
    [1, { root: { y: 0.02, pitch: -0.02 }, spine: { pitch: 0.02 }, head: { pitch: -0.12 }, feet: { L: ft(0.058, 0.0, -0.75, 0), R: ft(-0.058, -0.03, -0.75, 0) }, ...both({ pitch: 2.35, roll: 0.45, elbow: 0.35, hand: 'open' }) /* W4 (14): braços para o alto no voo (antes esticados à frente, 'zumbi') */ }, 'in'],
  ], c);
  return keys((t - 0.45) / 0.55, [
    [0, { root: { y: 0.02 }, spine: { pitch: 0.02 }, head: { pitch: -0.12 }, legL: { pitch: 0.05, knee: 0.08, foot: -0.75, toe: 0 }, legR: { pitch: -0.08, knee: 0.1, foot: -0.75 }, ...both({ pitch: 2.35, roll: 0.45, elbow: 0.35, hand: 'open' }) /* W4 (14): braços para o alto no voo (antes esticados à frente, 'zumbi') */, lift: 0.03 }],
    [1, { spine: { pitch: 0.08 }, head: { pitch: -0.05 }, legL: { pitch: 0.55, knee: 1.0, foot: -0.15 }, legR: { pitch: 0.2, knee: 0.75, foot: -0.3 }, armL: { pitch: 0.25, roll: 1.25, elbow: 0.75, twist: 0.6, hand: 'open', curl: 0.15 }, armR: { pitch: 0.2, roll: 1.3, elbow: 0.8, twist: 0.6, hand: 'open', curl: 0.15 }, lift: 0.07, hairLift: 0.35 }, 'out'],
  ]);
}, face: t => ({ mouth: t > 0.4 ? 0.15 : 0 }) };
A.fall = { frames: 8, fps: 10, loop: true, pose: t => { const s = Math.sin(t * TAU); return P({ spine: { pitch: 0.02 }, head: { pitch: -0.12 }, legL: { pitch: 0.35 + 0.08 * s, knee: 0.55, foot: 0.1 }, legR: { pitch: 0.05 - 0.08 * s, knee: 0.35, foot: 0.05 }, armL: { pitch: 0.25 + 0.2 * s, roll: 1.25, elbow: 0.5, hand: 'open', curl: 0.1 + 0.08 * s }, armR: { pitch: 0.25 - 0.2 * s, roll: 1.25, elbow: 0.5, hand: 'open', curl: 0.1 - 0.08 * s }, lift: 0.06, hairLift: 0.8, cloth: 1 }); }, face: () => ({ expr: 'surprised' }) };
A.land = { frames: 8, fps: 22, loop: false, ik: true, pose: (t, c) => keysIK(t, [
  [0, { root: { y: -0.02 }, spine: { pitch: 0.08 }, feet: { L: ft(0.07, 0.03), R: ft(-0.07, -0.02) }, ...both({ pitch: 0.7, roll: 0.55, elbow: 0.45, hand: 'open' }) }],
  [0.32, { root: { y: -0.12, pitch: 0.16 }, spine: { pitch: 0.3 }, head: { pitch: -0.22 }, feet: { L: ft(0.07, 0.03), R: ft(-0.07, -0.02) }, armL: { pitch: 0.65, roll: 0.35, elbow: 0.5, curl: 0.25 }, armR: { pitch: 0.6, roll: 0.35, elbow: 0.55, curl: 0.3 } }, 'out'],
  [1, {}, 'inOut'],
], c) };
A.get_up = { frames: 18, fps: 14, loop: false, pose: t => keys(t, [
  [0, { root: { y: -0.37 }, spine: { pitch: -0.3 }, legL: { pitch: 1.35, roll: 0.35, knee: 0.8, foot: 0.3 }, legR: { pitch: 1.25, roll: 0.2, knee: 0.4, foot: 0.35 }, ...both({ pitch: -0.4, roll: 0.45, elbow: 0.25 }), ground: false }],
  [0.35, { root: { y: -0.3 }, spine: { pitch: 0.4 }, legL: { pitch: 1.5, knee: 2.2, roll: 0.2 }, legR: { pitch: 1.1, knee: 2.0, roll: 0.15 }, armL: { pitch: 0.2, roll: 0.3, elbow: 0.2, hand: 'flat' }, armR: { pitch: 0.4, roll: 0.2, elbow: 0.3, hand: 'flat' } }, 'inOut'],
  [0.7, { spine: { pitch: 0.45 }, head: { pitch: -0.2 }, legL: { pitch: 1.05, knee: 1.9, roll: 0.12 }, legR: { pitch: 0.85, knee: 1.75, roll: 0.1 }, armL: { pitch: 0.5, elbow: 0.6 }, armR: { pitch: 0.6, elbow: 0.7 } }, 'inOut'],
  [1, {}, 'inOut'],
]) };
A.sit = { frames: 16, fps: 6, loop: true, seat: 'hip', pose: t => addPose(P(SIT), { spine: { pitch: Math.sin(t * TAU) * 0.012 }, breath: (Math.sin(t * TAU) + 1) / 2, head: { yaw: Math.sin(t * TAU) * 0.04 }, armL: { curl: Math.sin(t * TAU) * 0.04 } }), face: t => ({ blink: blinkAt(t, [0.7]) }) };
A.sit_arms = { frames: 16, fps: 6, loop: true, seat: 'hip', pose: t => addPose(P(SIT_ARMS), { spine: { pitch: Math.sin(t * TAU) * 0.01 }, breath: (Math.sin(t * TAU) + 1) / 2, head: { yaw: Math.sin(t * TAU) * 0.05 }, armR: { curl: Math.sin(t * TAU) * 0.05 } }), face: t => ({ blink: blinkAt(t, [0.35]) }) };
A.sit_floor = { frames: 16, fps: 6, loop: true, seat: 'floor', pose: t => P({ spine: { pitch: 0.1 + Math.sin(t * TAU) * 0.01 }, legL: { pitch: 1.35, roll: 0.95, knee: 2.45, foot: 0.3 }, legR: { pitch: 1.3, roll: 0.85, knee: 2.5, foot: 0.3 }, armL: { pitch: 0.65, elbow: 0.55, roll: 0.25, twist: 0.3, curl: 0.3 }, armR: { pitch: 0.65, elbow: 0.55, roll: 0.25, twist: 0.3, curl: 0.35 }, breath: (Math.sin(t * TAU) + 1) / 2, ground: false }), face: t => ({ blink: blinkAt(t, [0.45]) }) };
A.lie = { frames: 16, fps: 5, loop: true, lying: true, pose: t => addPose(P(LIE), { breath: (Math.sin(t * TAU) + 1) / 2 }), face: t => ({ blink: blinkAt(t, [0.5]) }) };
A.sleep = { frames: 16, fps: 4, loop: true, lying: true, pose: t => P({ ...LIE, head: { yaw: 0.35, roll: 0.15, pitch: 0.1 }, armL: { pitch: 0.25, roll: 0.08, elbow: 1.45, twist: 0.9, curl: 0.45 }, armR: { pitch: 0.1, roll: 0.25, elbow: 0.35, curl: 0.5 }, breath: (Math.sin(t * TAU) + 1) / 2 }), face: () => ({ expr: 'sleep' }) };
A.dead = { frames: 1, fps: 1, loop: true, lying: true, pose: () => P(DEAD), face: () => ({ expr: 'dead' }) };
A.death = { frames: 14, fps: 14, loop: false, hold: true, falls: true, pose: t => keys(t, [
  [0, {}], [0.2, { spine: { pitch: -0.3 }, head: { pitch: -0.45 }, ...both({ pitch: 0.6, roll: 0.5, elbow: 0.9, hand: 'open' }), legL: { knee: 0.2 } }, 'out'],
  [0.55, { spine: { pitch: 0.25, roll: 0.15 }, head: { pitch: 0.3, roll: 0.3 }, legL: { pitch: 0.6, knee: 1.4 }, legR: { pitch: 0.3, knee: 1.1 }, armL: { pitch: 0.3, roll: 0.6, elbow: 0.5, hand: 'open' }, armR: { pitch: 0.1, roll: 0.3, elbow: 0.3, hand: 'open' } }, 'in'],
  [1, DEAD, 'out'],
]), face: t => ({ expr: t < 0.6 ? 'pain' : 'dead' }) };
// ataques (pés plantados, base afastada)
const STANCE = { feet: { L: ft(0.07, 0.08), R: ft(-0.07, -0.1, -0.2) } };
// W4 (44): attack_slash / attack_thrust / attack_overhead agora vivem em combatAnims.js (IK da lâmina); `attack` é o alias de attack_slash, refeito lá
A.shoot = { frames: 10, fps: 20, loop: false, contact: 0.2, ik: true, pose: (t, c) => keysIK(t, [
  [0, { ...STANCE, armR: { pitch: 1.0, elbow: 0.5, hand: 'grip' }, armL: { pitch: 0.9, elbow: 0.7 } }], [0.15, { ...STANCE, spine: { yaw: -0.15 }, armR: { pitch: 1.52, elbow: 0.04, twist: 0.25, hand: 'point' }, armL: { pitch: 1.45, elbow: 0.2, twist: 0.6, roll: -0.25, hand: 'grip' }, head: { pitch: 0.05 } }, 'out'],
  [0.25, { ...STANCE, spine: { yaw: -0.15, pitch: -0.06 }, armR: { pitch: 1.75, elbow: 0.15, twist: 0.25, hand: 'point' }, armL: { pitch: 1.68, elbow: 0.3, twist: 0.6, roll: -0.25, hand: 'grip' }, head: { pitch: -0.08 } }, 'out'],
  [0.5, { ...STANCE, spine: { yaw: -0.15 }, armR: { pitch: 1.52, elbow: 0.04, twist: 0.25, hand: 'point' }, armL: { pitch: 1.45, elbow: 0.2, twist: 0.6, roll: -0.25, hand: 'grip' } }],
  [1, {}, 'inOut'],
], c), face: t => ({ expr: 'angry', blink: t > 0.15 && t < 0.3 ? 0.5 : 0 }) };
A.cast = { frames: 14, fps: 14, loop: false, fx: 'cast', ik: true, pose: (t, c) => keysIK(t, [
  [0, {}], [0.35, { spine: { pitch: -0.1 }, head: { pitch: -0.12 }, ...both({ pitch: 1.15, roll: 0.25, elbow: 0.55, wrist: -0.4, hand: 'claw' }), hairLift: 0.4, cloth: 0.6 }, 'out'],
  [0.7, { feet: { L: ft(0.07, 0.1), R: ft(-0.06, -0.08) }, spine: { pitch: 0.05 }, ...both({ pitch: 1.45, roll: 0.1, elbow: 0.15, wrist: -0.7, hand: 'open' }), hairLift: 0.6, cloth: 0.8 }],
  [1, {}, 'inOut'],
], c), face: () => ({ expr: 'angry', mouth: 0.4 }) };
A.cast_big = { frames: 24, fps: 16, loop: false, fx: 'cast', ik: true, pose: (t, c) => keysIK(t, [
  [0, {}],
  [0.3, { feet: { L: ft(0.09, 0.02), R: ft(-0.09, -0.02) }, root: { y: -0.05 }, spine: { pitch: 0.25 }, head: { pitch: 0.2 }, armL: { pitch: 0.5, roll: 0.2, elbow: 1.6, twist: -0.6, hand: 'cup' }, armR: { pitch: 0.5, roll: 0.2, elbow: 1.6, twist: -0.6, hand: 'cup' }, cloth: 0.3 }, 'inOut'],
  [0.55, { feet: { L: ft(0.09, 0.02), R: ft(-0.09, -0.02) }, root: { y: 0.0 }, spine: { pitch: -0.25 }, head: { pitch: -0.35 }, ...both({ pitch: 2.75, roll: 0.35, elbow: 0.3, wrist: -0.3, hand: 'claw' }), hairLift: 0.6, cloth: 0.8 }, 'inOut'],
  [0.72, { feet: { L: ft(0.08, 0.18), R: ft(-0.08, -0.14, -0.3) }, root: { y: -0.06, z: 0.03 }, spine: { pitch: 0.18 }, head: { pitch: -0.05 }, ...both({ pitch: 1.5, roll: 0.12, elbow: 0.05, wrist: -0.9, hand: 'open' }), hairLift: 0.8, cloth: 1 }, 'in'],
  [0.86, { feet: { L: ft(0.08, 0.18), R: ft(-0.08, -0.14, -0.3) }, root: { y: -0.06, z: 0.03 }, spine: { pitch: 0.2 }, ...both({ pitch: 1.5, roll: 0.14, elbow: 0.08, wrist: -0.9, hand: 'open' }), hairLift: 0.5, cloth: 0.8 }],
  [1, {}, 'inOut'],
], c), face: t => ({ expr: t < 0.3 ? 'serene' : 'rage', mouth: t > 0.6 && t < 0.9 ? 0.7 : 0.1 }) };
A.punch = { frames: 10, fps: 22, loop: false, contact: 0.4, ik: true, pose: (t, c) => {
  const G = { ...STANCE, root: { y: -0.04 }, armR: { pitch: 0.9, elbow: 2.1, roll: 0.15, twist: -0.3, hand: 'fist' }, armL: { pitch: 0.95, elbow: 2.2, roll: 0.15, twist: -0.3, hand: 'fist' } };
  return keysIK(t, [[0, G],
    [0.2, { ...STANCE, root: { yaw: -0.15, y: -0.05 }, spine: { yaw: -0.3, pitch: 0.04 }, armR: { pitch: 0.6, elbow: 2.35, roll: 0.15, twist: -0.3, hand: 'fist' }, armL: { pitch: 1.0, elbow: 2.2, roll: 0.2, twist: -0.3, hand: 'fist' } }, 'out'], // W4 (44): antecipação (ombro direito atrás)
    [0.4, { feet: { L: ft(0.07, 0.16), R: ft(-0.07, -0.12, -0.45) }, root: { yaw: 0.12, y: -0.06, z: -0.02 }, spine: { yaw: 0.3, pitch: 0.12 }, armR: { pitch: 1.3, elbow: 0.05, twist: 0.15, hand: 'fist' }, armL: { pitch: 0.95, elbow: 2.2, roll: 0.2, twist: -0.3, hand: 'fist' } }, 'in'],
    [0.6, { feet: { L: ft(0.07, 0.16), R: ft(-0.07, -0.12, -0.45) }, root: { yaw: 0.1, y: -0.06, z: -0.02 }, spine: { yaw: 0.28, pitch: 0.1 }, armR: { pitch: 1.28, elbow: 0.15, hand: 'fist' }, armL: { pitch: 0.95, elbow: 2.2, roll: 0.2, twist: -0.3, hand: 'fist' } }],
    [1, G, 'inOut']], c);
}, face: () => ({ expr: 'angry' }) };
A.slap = { frames: 10, fps: 20, loop: false, contact: 0.45, ik: true, pose: (t, c) => keysIK(t, [
  [0, {}], [0.3, { spine: { yaw: 0.3 }, armR: { pitch: 1.1, roll: 1.1, elbow: 1.0, twist: -0.3, hand: 'flat' } }, 'out'],
  [0.45, { spine: { yaw: -0.4, pitch: 0.08 }, root: { yaw: -0.1 }, armR: { pitch: 1.35, roll: -0.45, elbow: 0.3, twist: 0.2, hand: 'flat' } }, 'in'],
  [0.65, { spine: { yaw: -0.45 }, root: { yaw: -0.1 }, armR: { pitch: 1.1, roll: -0.6, elbow: 0.35, hand: 'open' } }],
  [1, {}, 'inOut'],
], c), face: () => ({ expr: 'angry' }) };
A.grab = { frames: 12, fps: 16, loop: false, contact: 0.4, ik: true, pose: (t, c) => keysIK(t, [
  [0, {}], [0.4, { feet: { L: ft(0.07, 0.15), R: ft(-0.07, -0.08, -0.2) }, root: { y: -0.05, z: 0.0 }, spine: { pitch: 0.3 }, ...both({ pitch: 1.3, roll: 0.05, elbow: 0.12, hand: 'open' }) }, 'in'], // W4 (44): 'in' = a mão chega ao alvo no contato
  [0.65, { feet: { L: ft(0.07, 0.1), R: ft(-0.07, -0.06) }, spine: { pitch: 0.15 }, ...both({ pitch: 1.0, roll: 0.1, elbow: 1.2, twist: -0.3, hand: 'fist' }) }, 'inOut'],
  [1, { ...both({ pitch: 0.8, elbow: 1.3, twist: -0.3, hand: 'fist' }) }, 'inOut'],
], c) };
A.throw = { frames: 12, fps: 20, loop: false, contact: 0.5, ik: true, pose: (t, c) => keysIK(t, [
  [0, { armR: { pitch: 0.6, elbow: 1.2, hand: 'grip' } }], [0.35, { ...STANCE, root: { yaw: -0.3 }, spine: { yaw: -0.55, pitch: -0.15 }, armR: { pitch: -0.4, roll: 1.4, elbow: 1.5, twist: -0.5, hand: 'grip' }, armL: { pitch: 1.0, roll: 0.3, elbow: 0.4, hand: 'open' } }, 'out'],
  [0.52, { feet: { L: ft(0.07, 0.18), R: ft(-0.07, -0.14, -0.5) }, root: { yaw: 0.15, y: -0.05 }, spine: { yaw: 0.35, pitch: 0.25 }, armR: { pitch: 1.3, roll: 0.1, elbow: 0.12, hand: 'open' }, armL: { pitch: -0.3, roll: 0.3, elbow: 0.3 }, cloth: 1 }, 'in'],
  [1, {}, 'inOut'],
], c) };
A.throw_grenade = { frames: 20, fps: 18, loop: false, contact: 0.62, prop: 'grenade', propUntil: 0.62, ik: true, pose: (t, c) => keysIK(t, [
  [0, { armR: { pitch: 0.6, elbow: 1.5, twist: -0.3, hand: 'grip' }, armL: { pitch: 0.65, elbow: 1.6, twist: -0.4, hand: 'grip' } }],
  [0.22, { armR: { pitch: 0.75, elbow: 1.9, twist: -0.4, hand: 'grip' }, armL: { pitch: 0.7, elbow: 1.55, twist: -0.45, hand: 'grip' }, head: { pitch: 0.2 } }, 'inOut'],
  [0.32, { armR: { pitch: 0.7, elbow: 1.85, twist: -0.4, hand: 'grip' }, armL: { pitch: 0.3, roll: 0.5, elbow: 0.6, hand: 'fist' }, head: { pitch: 0.12 } }, 'out'],
  [0.5, { ...STANCE, root: { yaw: 0.35, y: -0.03 }, spine: { yaw: 0.55, pitch: -0.2 }, armR: { pitch: 2.3, roll: 0.9, elbow: 1.7, twist: -0.3, hand: 'grip' }, armL: { pitch: 1.3, roll: 0.2, elbow: 0.3, hand: 'open' }, head: { yaw: -0.3 } }, 'out'],
  [0.64, { feet: { L: ft(0.07, 0.18), R: ft(-0.07, -0.14, -0.5) }, root: { yaw: -0.3, y: -0.06 }, spine: { yaw: -0.5, pitch: 0.3 }, armR: { pitch: 1.35, roll: 0.05, elbow: 0.1, hand: 'open' }, armL: { pitch: -0.3, roll: 0.4, elbow: 0.4, curl: 0.4 }, cloth: 1 }, 'in'],
  [1, {}, 'inOut'],
], c), face: t => ({ expr: 'angry', mouth: t > 0.5 && t < 0.75 ? 0.4 : 0 }) };
A.hold = { frames: 12, fps: 6, loop: true, prop: 'item', ik: true, pose: (t, c) => fin(addPose(merge(SB, { armR: { pitch: 0.55, roll: 0.05, elbow: 1.25, twist: -0.1, hand: 'grip' } }), { breath: (Math.sin(t * TAU) + 1) / 2, armR: { elbow: Math.sin(t * TAU) * 0.03 } }), c), face: t => ({ blink: blinkAt(t, [0.6]) }) };
A.carry = { frames: 16, fps: 12, loop: true, ik: true, pose: (t, c) => { const s = Math.sin(t * TAU); return fin(merge(SB, { spine: { pitch: -0.12 }, root: { y: -0.015 }, ...both({ pitch: 0.75, roll: 0.25, elbow: 1.35, twist: -0.4, hand: 'grip' }), feet: { L: ft(0.07, 0.03 + 0.02 * s), R: ft(-0.07, -0.03 - 0.02 * s) }, breath: (s + 1) / 2 }), c); } };
// V8 (2.2b): arrastar um corpo pelo chão — inclinado para a frente, os braços para trás (puxando), passos pesados
A.drag_pull = { frames: 16, fps: 10, loop: true, ik: true, pose: (t, c) => { const s = Math.sin(t * TAU); return fin(merge(SB, { root: { y: -0.05, pitch: 0.18, z: 0.03 }, spine: { pitch: 0.38 }, head: { pitch: -0.2 }, armL: { pitch: -0.72 + 0.06 * s, roll: 0.2, elbow: 0.25, twist: -0.1, hand: 'grip', curl: 0.8 }, armR: { pitch: -0.7 - 0.06 * s, roll: 0.2, elbow: 0.28, twist: -0.1, hand: 'grip', curl: 0.8 }, feet: { L: ft(0.09, 0.05 + 0.07 * s), R: ft(-0.09, -0.05 - 0.07 * s) }, breath: (s + 1) / 2 }), c); }, face: () => ({ expr: 'pain' }) };
// V8 (2.1e): sem fôlego — curvado, mãos nos joelhos (mesma pose do vômito de bathAnims.js), peito arfando rápido, boca aberta
A.pant = { frames: 24, fps: 10, loop: true, ik: true, pose: (t, c) => {
  const h = (Math.sin(t * TAU * 3) + 1) / 2;
  return fin(merge(SB, {
    root: { y: -0.1 - 0.012 * h, pitch: 0.2, z: -0.04 }, spine: { pitch: 0.6 + 0.07 * h }, head: { pitch: -0.18 + 0.06 * h },
    feet: { L: ft(0.12, 0.05), R: ft(-0.12, -0.05) },
    armL: { pitch: 1.1, roll: 0.15, twist: 0.1, elbow: 0.25, hand: 'flat', curl: 0.3 }, armR: { pitch: 1.08, roll: 0.17, twist: 0.1, elbow: 0.28, hand: 'flat', curl: 0.3 },
    breath: h,
  }), c);
}, face: t => ({ expr: 'pain', mouth: 0.35 + 0.3 * ((Math.sin(t * TAU * 3) + 1) / 2), blink: blinkAt(t, [0.4, 0.85]) }) };
// V8 (2.1f): flip no ar — impulso, agrupa (joelhos ao peito, braços abraçando) durante o giro, abre para o pouso (o giro do corpo é da camada de pose)
A.flip = { frames: 15, fps: 20, loop: false, hold: true, pose: t => keys(t, [
  [0, { spine: { pitch: 0.1 }, legL: { pitch: 0.4, knee: 0.6 }, legR: { pitch: 0.3, knee: 0.5 }, ...both({ pitch: 2.2, roll: 0.35, elbow: 0.3, hand: 'open' }), ground: false }],
  [0.25, { spine: { pitch: 0.6 }, head: { pitch: 0.25 }, legL: { pitch: 1.75, knee: 2.0, foot: 0.2 }, legR: { pitch: 1.65, knee: 2.0, foot: 0.2 }, armL: { pitch: 1.2, roll: 0.35, elbow: 1.6, twist: 0.3, hand: 'grip', curl: 0.7 }, armR: { pitch: 1.2, roll: 0.35, elbow: 1.6, twist: 0.3, hand: 'grip', curl: 0.7 }, ground: false }, 'out'],
  [0.7, { spine: { pitch: 0.6 }, head: { pitch: 0.2 }, legL: { pitch: 1.75, knee: 2.0, foot: 0.2 }, legR: { pitch: 1.65, knee: 2.0, foot: 0.2 }, armL: { pitch: 1.2, roll: 0.35, elbow: 1.6, twist: 0.3, hand: 'grip', curl: 0.7 }, armR: { pitch: 1.2, roll: 0.35, elbow: 1.6, twist: 0.3, hand: 'grip', curl: 0.7 }, ground: false }, 'inOut'],
  [1, { spine: { pitch: 0.05 }, head: { pitch: -0.1 }, legL: { pitch: 0.55, knee: 0.9, foot: -0.2 }, legR: { pitch: 0.2, knee: 0.7, foot: -0.3 }, ...both({ pitch: 0.4, roll: 1.3, elbow: 0.5, hand: 'open' }), ground: false }, 'out'],
]), face: t => ({ expr: t < 0.7 ? 'happy' : 'surprised', mouth: 0.15 }) };
// V8 (2.1f): flip que deu errado — braços abertos agitando, cabeça para trás, pernas desencontradas (cai de mau jeito)
A.flip_fail = { frames: 12, fps: 20, loop: false, hold: true, pose: t => { const s = Math.sin(t * TAU * 2); return keys(t, [
  [0, { spine: { pitch: 0.1 }, ...both({ pitch: 2.2, roll: 0.35, elbow: 0.3, hand: 'open' }), ground: false }],
  [0.4, { spine: { pitch: -0.2, roll: 0.2 }, head: { pitch: -0.4, roll: 0.3 }, legL: { pitch: 0.9, roll: 0.4, knee: 1.1 }, legR: { pitch: 0.2, roll: -0.2, knee: 0.4 }, armL: { pitch: 0.4 + 0.2 * s, roll: 1.9, elbow: 0.3, hand: 'open' }, armR: { pitch: 0.4 - 0.2 * s, roll: 1.7, elbow: 0.3, hand: 'open' }, ground: false }, 'out'],
  [1, { spine: { pitch: -0.15, roll: 0.3 }, head: { pitch: -0.3, roll: 0.35 }, legL: { pitch: 0.7, roll: 0.45, knee: 0.9 }, legR: { pitch: 0.1, roll: -0.25, knee: 0.5 }, armL: { pitch: 0.5, roll: 1.6, elbow: 0.4, hand: 'open' }, armR: { pitch: 0.6, roll: 1.4, elbow: 0.4, hand: 'open' }, ground: false }, 'inOut'],
]); }, face: () => ({ expr: 'scared', mouth: 0.4 }) };
A.carry_shoulder = { frames: 16, fps: 12, loop: true, ik: true, pose: (t, c) => { const s = Math.sin(t * TAU); return fin(merge(SB, { spine: { pitch: 0.12, roll: -0.08 }, head: { roll: 0.12 }, armR: { pitch: 2.4, roll: -0.1, elbow: 1.9, twist: 0.4, hand: 'grip' }, armL: { pitch: -0.1 * s, roll: 0.12, curl: 0.35 }, root: { y: -0.02 }, feet: { L: ft(0.07, 0.02 + 0.02 * s), R: ft(-0.07, -0.02 - 0.02 * s) } }), c); } };
A.carry_back = { frames: 16, fps: 12, loop: true, ik: true, pose: (t, c) => { const s = Math.sin(t * TAU); return fin(merge(SB, { root: { y: -0.05, pitch: 0.1 }, spine: { pitch: 0.32 }, head: { pitch: -0.3 }, ...both({ pitch: -0.55, roll: 0.35, elbow: 1.3, twist: -0.4, hand: 'grip' }), feet: { L: ft(0.08, 0.03 + 0.02 * s), R: ft(-0.08, -0.03 - 0.02 * s) } }), c); }, face: () => ({ expr: 'pain' }) };
A.drink = { frames: 16, fps: 10, loop: false, prop: 'cup', ik: true, pose: (t, c) => keysIK(t, [
  [0, { armR: { pitch: 0.5, elbow: 1.3, twist: -0.1, hand: 'grip' } }], [0.3, { armR: { pitch: 0.65, roll: 0.05, elbow: 2.25, twist: -0.25, wrist: 0.2, hand: 'grip' }, head: { pitch: -0.05 } }, 'inOut'],
  [0.45, { armR: { pitch: 0.95, roll: 0.05, elbow: 2.25, twist: -0.3, wrist: 0.7, hand: 'grip' }, head: { pitch: -0.32 }, spine: { pitch: -0.08 } }, 'inOut'],
  [0.75, { armR: { pitch: 0.95, roll: 0.05, elbow: 2.25, twist: -0.3, wrist: 0.8, hand: 'grip' }, head: { pitch: -0.36 }, spine: { pitch: -0.08 } }],
  [1, { armR: { pitch: 0.5, elbow: 1.3, twist: -0.1, hand: 'grip' } }, 'inOut'],
], c), face: t => ({ blink: t > 0.4 && t < 0.8 ? 0.7 : 0, mouth: t > 0.35 && t < 0.8 ? 0.2 : 0 }) };
A.eat = { frames: 16, fps: 9, loop: false, prop: 'food', ik: true, pose: (t, c) => keysIK(t, [
  [0, { armR: { pitch: 0.5, elbow: 1.3, twist: -0.1, hand: 'grip' } }], [0.22, { armR: { pitch: 0.6, elbow: 2.3, twist: -0.3, wrist: 0.2, hand: 'grip' }, head: { pitch: 0.08 } }, 'inOut'],
  [0.4, { armR: { pitch: 0.5, elbow: 1.7, twist: -0.2, hand: 'grip' } }, 'inOut'], [0.6, { armR: { pitch: 0.6, elbow: 2.3, twist: -0.3, wrist: 0.2, hand: 'grip' }, head: { pitch: 0.08 } }, 'inOut'],
  [1, { armR: { pitch: 0.5, elbow: 1.3, twist: -0.1, hand: 'grip' } }, 'inOut'],
], c), face: t => ({ mouth: Math.max(0, Math.sin(t * PI * 7)) * 0.35, expr: 'happy' }) };
A.swim = { frames: 16, fps: 10, loop: true, anchor: 'chest', pose: t => { const ph = t * TAU, s = Math.sin(ph), c = Math.cos(ph); /* W4 (14): boiando no lugar (cabeça fora d'água): braços remando ao lado do corpo e pernas pedalando (antes: em pé, braços à frente) */ return P({ root: { y: 0.015 * c }, spine: { pitch: 0.08 }, head: { pitch: -0.1 }, armL: { pitch: 0.35 + 0.12 * s, roll: 0.95 + 0.35 * c, elbow: 0.7, twist: 0.5, hand: 'flat', spread: 0 }, armR: { pitch: 0.35 + 0.12 * s, roll: 0.95 + 0.35 * c, elbow: 0.7, twist: 0.5, hand: 'flat', spread: 0 }, legL: { pitch: 0.3 + 0.35 * s, knee: 0.6 + 0.5 * (0.5 - 0.5 * s), roll: 0.1, foot: -0.4 }, legR: { pitch: 0.3 - 0.35 * s, knee: 0.6 + 0.5 * (0.5 + 0.5 * s), roll: 0.1, foot: -0.4 }, ground: false, hairLift: 0.1, hairSwing: -0.2 }); } };
A.ride = { frames: 16, fps: 12, loop: true, seat: 'hip', pose: t => { const s = Math.sin(t * 2 * TAU); return P({ ...RIDE, root: { y: 0.008 * s }, spine: { pitch: 0.16 + 0.03 * s }, hairSwing: -0.3, cloth: 0.6 }); } };
A.drive = { frames: 12, fps: 6, loop: true, seat: 'hip', pose: t => { const s = Math.sin(t * TAU); return P({ ...DRIVE, armL: { ...DRIVE.armL, pitch: DRIVE.armL.pitch + 0.03 * s }, armR: { ...DRIVE.armR, pitch: DRIVE.armR.pitch - 0.03 * s }, head: { yaw: 0.05 * s } }); }, face: t => ({ blink: blinkAt(t, [0.7]) }) };
A.hurt = { frames: 10, fps: 18, loop: false, ik: true, pose: (t, c) => keysIK(t, [
  [0, {}], [0.25, { root: { z: -0.03, y: -0.03 }, feet: { L: ft(0.07, 0.0), R: ft(-0.06, -0.08) }, spine: { pitch: -0.28, roll: 0.1 }, head: { pitch: -0.35, roll: 0.15 }, ...both({ pitch: 0.55, roll: 0.35, elbow: 1.3, hand: 'open' }), hairSwing: 0.4 }, 'out'],
  [0.55, { spine: { pitch: 0.2 }, head: { pitch: 0.2 }, root: { y: -0.04 }, armL: { pitch: 0.4, elbow: 1.5, twist: -0.4, hand: 'fist' }, armR: { pitch: 0.3, elbow: 0.5, hand: 'claw' } }, 'inOut'],
  [1, {}, 'inOut'],
], c), face: () => ({ expr: 'pain' }) };
A.dodge = { frames: 10, fps: 18, loop: false, ik: true, pose: (t, c) => keysIK(t, [
  [0, {}], [0.35, { feet: { L: ft(0.16, 0.0), R: ft(-0.06, 0.0, 0, 0) }, root: { x: 0.09, roll: 0.22, y: -0.08 }, spine: { roll: 0.25, pitch: 0.2 }, head: { roll: 0.2 }, ...both({ pitch: 0.9, roll: 0.4, elbow: 1.2, hand: 'open' }), hairSwing: -0.6, cloth: 1 }, 'out'],
  [0.6, { feet: { L: ft(0.16, 0.0), R: ft(-0.06, 0.0) }, root: { x: 0.09, roll: 0.18, y: -0.07 }, spine: { roll: 0.2, pitch: 0.18 }, ...both({ pitch: 0.8, roll: 0.35, elbow: 1.1 }) }],
  [1, {}, 'inOut'],
], c), face: () => ({ expr: 'scared' }) };
const CHEER_K = [[0, {}], [0.15, { ...both({ pitch: 2.9, roll: 0.35, elbow: 0.25, hand: 'fist' }), head: { pitch: -0.2 }, root: { y: -0.02 } }, 'out'], [0.85, { ...both({ pitch: 2.9, roll: 0.4, elbow: 0.35, hand: 'fist' }), head: { pitch: -0.2 } }], [1, {}, 'inOut']];
A.cheer = { frames: 16, fps: 14, loop: false, ik: true, pose: (t, c) => { const k = Math.abs(Math.sin(t * TAU)); const p = keys(t, CHEER_K, SB); p.lift = t > 0.1 && t < 0.9 ? 0.05 * k : 0; p.hairLift = 0.4 * k; if (p.lift > 0.01) for (const f of [p.feet.L, p.feet.R]) { f.f = -0.5 * k; } return fin(p, c); }, face: () => ({ expr: 'happy', mouth: 0.7 }) };
A.talk = { frames: 24, fps: 10, loop: true, ik: true, pose: (t, c) => { const ph = t * TAU; return fin(merge(SB, { head: { pitch: Math.sin(ph * 2) * 0.05, yaw: Math.sin(ph) * 0.08, roll: Math.sin(ph * 1.5) * 0.04 }, armR: { pitch: 0.65 + Math.sin(ph * 1.3) * 0.15, roll: 0.2, elbow: 1.45 + Math.sin(ph * 2) * 0.2, twist: -0.2, wrist: -0.3 + Math.sin(ph * 3) * 0.3, hand: 'open', curl: 0.15 + 0.15 * Math.sin(ph * 2) }, armL: { pitch: 0.15 + Math.max(0, Math.sin(ph + 2)) * 0.4, elbow: 0.4 + Math.max(0, Math.sin(ph + 2)) * 0.8, twist: -0.1, hand: 'relax', curl: 0.25 + 0.15 * Math.sin(ph + 2) }, feet: { L: ft(0.064, 0.03), R: ft(-0.05, -0.012) }, breath: (Math.sin(ph * 2) + 1) / 2 }), c); }, face: t => ({ mouth: Math.abs(Math.sin(t * PI * 9)) * 0.45 * (0.6 + 0.4 * Math.sin(t * PI * 3)), blink: blinkAt(t, [0.55]) }) };
const WAVE_K = [[0, {}], [0.15, { armR: { pitch: 0.4, roll: 2.3, elbow: 0.9, twist: -0.2, hand: 'open' }, head: { roll: 0.08 } }, 'out'], [0.85, { armR: { pitch: 0.4, roll: 2.3, elbow: 0.9, twist: -0.2, hand: 'open' }, head: { roll: 0.08 } }], [1, {}, 'inOut']];
A.wave = { frames: 16, fps: 14, loop: false, ik: true, pose: (t, c) => { const w = Math.sin(t * PI * 6), on = t > 0.15 && t < 0.85; return fin(addPose(keys(t, WAVE_K, SB), { armR: { elbow: on ? w * 0.35 : 0, roll: on ? w * 0.1 : 0 } }), c); }, face: () => ({ expr: 'happy', mouth: 0.25 }) };
// fúria: inspira, curva, grita
A.rage = { frames: 28, fps: 14, loop: false, ik: true, pose: (t, c) => { const shake = t > 0.55 && t < 0.92 ? Math.sin(t * PI * 40) * 0.015 : 0; return fin(addPose(keys(t, [
  [0, {}],
  [0.22, { root: { y: 0.0 }, spine: { pitch: -0.18 }, head: { pitch: -0.3 }, ...both({ pitch: 0.2, roll: 0.25, elbow: 0.5, shrug: 0.9, hand: 'claw' }), breath: 1 }, 'inOut'],
  [0.45, { feet: { L: ft(0.1, 0.06), R: ft(-0.1, -0.06) }, root: { y: -0.1, pitch: 0.15 }, spine: { pitch: 0.55 }, head: { pitch: 0.2 }, ...both({ pitch: 0.65, roll: 0.15, elbow: 1.9, twist: -0.5, shrug: 0.4, hand: 'fist' }), breath: 0 }, 'inOut'],
  [0.6, { feet: { L: ft(0.1, 0.06), R: ft(-0.1, -0.06) }, root: { y: -0.07, pitch: 0.0 }, spine: { pitch: -0.22 }, head: { pitch: -0.45 }, ...both({ pitch: 0.25, roll: 0.75, elbow: 0.9, twist: 0.5, shrug: 0.7, hand: 'fist' }), hairLift: 0.6, cloth: 1 }, 'out'],
  [0.9, { feet: { L: ft(0.1, 0.06), R: ft(-0.1, -0.06) }, root: { y: -0.07 }, spine: { pitch: -0.2 }, head: { pitch: -0.42 }, ...both({ pitch: 0.25, roll: 0.8, elbow: 0.85, twist: 0.5, shrug: 0.7, hand: 'fist' }), hairLift: 0.5, cloth: 0.8 }],
  [1, { feet: { L: ft(0.08, 0.04), R: ft(-0.08, -0.04) }, root: { y: -0.03 }, ...both({ hand: 'fist', elbow: 0.5, roll: 0.25 }) }, 'inOut'],
], SB), { root: { x: shake }, head: { roll: shake * 4 } }), c); }, face: t => ({ expr: t < 0.3 ? 'angry' : 'rage', mouth: t > 0.55 && t < 0.92 ? 1 : t > 0.3 ? 0.2 : 0 }) };
A.flip_table = { frames: 20, fps: 16, loop: false, contact: 0.6, ik: true, pose: (t, c) => keysIK(t, [
  [0, {}],
  [0.3, { feet: { L: ft(0.1, 0.06), R: ft(-0.09, -0.08) }, root: { y: -0.2, pitch: 0.3, z: -0.02 }, spine: { pitch: 0.55 }, head: { pitch: -0.4 }, ...both({ pitch: 1.05, roll: 0.12, elbow: 0.3, twist: -0.3, wrist: 0.5, hand: 'grip' }) }, 'inOut'],
  [0.6, { feet: { L: ft(0.1, 0.12), R: ft(-0.09, -0.1, -0.3) }, root: { y: -0.02, pitch: -0.05, z: 0.03 }, spine: { pitch: -0.15 }, head: { pitch: -0.2 }, ...both({ pitch: 2.4, roll: 0.25, elbow: 0.4, wrist: -0.3, hand: 'open' }), cloth: 1, hairLift: 0.4 }, 'out'],
  [0.75, { feet: { L: ft(0.1, 0.12), R: ft(-0.09, -0.1, -0.3) }, root: { y: -0.03, z: 0.03 }, spine: { pitch: -0.1 }, ...both({ pitch: 2.1, roll: 0.35, elbow: 0.35, hand: 'open' }) }],
  [1, {}, 'inOut'],
], c), face: t => ({ expr: t < 0.4 ? 'angry' : 'rage', mouth: t > 0.5 && t < 0.85 ? 0.8 : 0.1 }) };
// escalar (rosto voltado para a parede = frente do token), estilo Link (V5, 15): braços ABERTOS em "Y"/"W" (a mão que
// sobe vai para cima e para fora; a outra fica na altura do ombro com o antebraço para cima) e pernas de sapo (joelhos
// para fora, pés na parede), alternando mão e pé opostos. Os braços sobem pelo "roll" (abrir para o lado) e não pelo
// "pitch": com pitch > 90° o roll invertia e as mãos cruzavam na frente do rosto.
const CL_HI = { pitch: 0.34, roll: 2.55, twist: 1.35, elbow: 0.3, wrist: -0.3 };     // mão no alto, afastada
const CL_LO = { pitch: 0.45, roll: 1.47, twist: 1.35, elbow: 1.49, wrist: -0.15 };   // mão na altura do ombro, antebraço em pé
const CL_UP = { pitch: 1.02, roll: 0.35, knee: 1.41, out: 1.3, foot: 0.35, toe: 0.35 }; // perna erguida (joelho para fora)
const CL_DN = { pitch: 0.6, roll: 0.18, knee: 0.76, out: 1.3, foot: 0.25, toe: 0.3 };   // perna mais esticada
const mixN = (a, b, k) => { const o = {}; for (const key of Object.keys(a)) o[key] = typeof a[key] === 'number' ? a[key] + (b[key] - a[key]) * k : a[key]; return o; };
/** Pose de escalada: kl = quanto a mão esquerda está no alto (0..1); o pé direito acompanha a mão esquerda. */
function climbPose(kl, extra = {}) {
  const kr = 1 - kl;
  return P({
    root: { z: -0.02, ...extra.root }, spine: { pitch: 0.05, roll: 0.05 * (kl - kr), ...extra.spine }, head: { pitch: -0.28, ...extra.head },
    armL: { ...mixN(CL_LO, CL_HI, kl), ...extra.armL }, armR: { ...mixN(CL_LO, CL_HI, kr), ...extra.armR },
    legL: mixN(CL_DN, CL_UP, kr), legR: mixN(CL_DN, CL_UP, kl),
    ground: false, ...extra.rest,
  });
}
A.climb = { frames: 16, fps: 10, loop: true, pose: t => {
  const s = Math.sin(t * TAU), c = Math.cos(t * TAU), kl = sm((s + 1) / 2);
  // a mão que sobe vai aberta; a que desce (puxando o corpo) segura
  return climbPose(kl, { root: { y: 0.03 * Math.abs(c) - 0.015, x: 0.012 * s, roll: 0.035 * s, z: -0.02 }, head: { pitch: -0.3 + 0.05 * s, yaw: 0.12 * s },
    armL: { hand: c > 0.2 ? 'open' : 'grip', curl: c > 0.2 ? 0.2 : 0.72 }, armR: { hand: c < -0.2 ? 'open' : 'grip', curl: c < -0.2 ? 0.2 : 0.72 }, rest: { hairSwing: 0.1 * s } });
}, face: () => ({ expr: 'pain' }) };
A.climb_idle = { frames: 16, fps: 6, loop: true, pose: t => { const b = Math.sin(t * TAU); return climbPose(0.72 + 0.02 * b, { head: { pitch: -0.18, yaw: 0.25 * Math.sin(t * TAU * 0.5) }, armL: { hand: 'grip' }, armR: { hand: 'grip' }, rest: { breath: (b + 1) / 2 } }); }, face: t => ({ blink: blinkAt(t, [0.5]) }) };
// sem fôlego: pendurado pelas duas mãos (abertas em "Y", sem cruzar), pernas soltas
A.hang = { frames: 16, fps: 6, loop: true, pose: t => { const s = Math.sin(t * TAU); return P({ root: { roll: 0.02 * s, z: -0.01 }, spine: { pitch: -0.04, roll: 0.03 * s }, head: { pitch: -0.3 }, ...both({ pitch: 0.25, roll: 2.8, twist: 1.35, elbow: 0.15, wrist: -0.3, hand: 'grip', shrug: 1 }), legL: { pitch: 0.12 + 0.05 * s, roll: 0.08, knee: 0.25, foot: -0.4 }, legR: { pitch: -0.05 - 0.05 * s, roll: 0.08, knee: 0.15, foot: -0.4 }, ground: false, hairSwing: 0.05 * s, cloth: 0.2 }); }, face: () => ({ expr: 'pain' }) };
// subir/descer de montaria e de carro
A.mount_up = { frames: 22, fps: 16, loop: false, pose: t => keys(t, [
  [0, { armL: { pitch: 1.6, roll: 0.1, elbow: 0.4, hand: 'grip' }, armR: { pitch: 1.4, roll: -0.2, elbow: 0.6, hand: 'grip' } }],
  [0.3, { root: { y: -0.05 }, spine: { pitch: 0.2 }, legL: { pitch: 1.6, roll: 0.3, knee: 2.0, foot: 0.2 }, legR: { pitch: 0, knee: 0.2 }, armL: { pitch: 2.0, roll: 0.1, elbow: 0.7, hand: 'grip' }, armR: { pitch: 1.8, roll: -0.2, elbow: 0.9, hand: 'grip' } }, 'inOut'],
  [0.6, { root: { y: 0.18, roll: -0.15 }, spine: { pitch: 0.35, roll: 0.15 }, legL: { pitch: 0.9, roll: 0.3, knee: 1.6 }, legR: { pitch: -0.4, roll: 0.9, knee: 0.4 }, armL: { pitch: 1.2, elbow: 0.8, hand: 'grip' }, armR: { pitch: 1.0, elbow: 1.0, hand: 'grip' }, ground: false }, 'inOut'],
  [1, RIDE, 'inOut'],
]) };
A.dismount = { frames: 20, fps: 16, loop: false, pose: t => keys(t, [
  [0, RIDE],
  [0.4, { root: { y: 0.15, roll: 0.15 }, spine: { pitch: 0.3, roll: -0.15 }, legL: { pitch: 0.8, roll: 0.3, knee: 1.4 }, legR: { pitch: -0.4, roll: 0.9, knee: 0.4 }, armL: { pitch: 1.2, elbow: 0.8, hand: 'grip' }, armR: { pitch: 1.0, elbow: 1.0, hand: 'grip' }, ground: false }, 'inOut'],
  [0.75, { root: { y: -0.08 }, spine: { pitch: 0.25 }, legL: { pitch: 0.5, knee: 0.9 }, legR: { pitch: 0.4, knee: 0.8 }, armL: { pitch: 1.5, elbow: 0.5, hand: 'grip' }, armR: { pitch: 0.6, roll: 0.3, elbow: 0.6, hand: 'open' } }, 'in'],
  [1, {}, 'inOut'],
]) };
A.enter_car = { frames: 20, fps: 16, loop: false, pose: t => keys(t, [
  [0, { armR: { pitch: 0.9, roll: 0.3, elbow: 0.6, hand: 'grip' } }],
  [0.35, { root: { y: -0.1, yaw: 0.6 }, spine: { pitch: 0.55, yaw: -0.3 }, head: { pitch: 0.35 }, legL: { pitch: 1.1, roll: 0.15, knee: 1.3, foot: 0.1 }, legR: { pitch: 0.4, knee: 0.9 }, armR: { pitch: 1.2, roll: 0.4, elbow: 0.5, hand: 'grip' }, armL: { pitch: 0.9, elbow: 0.5, hand: 'flat' } }, 'inOut'],
  [0.7, { root: { y: -0.15, yaw: 0.3 }, spine: { pitch: 0.2, yaw: -0.1 }, head: { pitch: 0.15 }, legL: { pitch: 1.3, knee: 1.2 }, legR: { pitch: 1.0, knee: 1.3 }, armL: { pitch: 0.9, elbow: 0.7 }, armR: { pitch: 0.8, elbow: 0.7 }, ground: false }, 'inOut'],
  [1, DRIVE, 'inOut'],
]) };
A.exit_car = { frames: 20, fps: 16, loop: false, pose: t => keys(t, [
  [0, DRIVE],
  [0.35, { root: { y: -0.15, yaw: -0.4 }, spine: { pitch: 0.25 }, head: { pitch: 0.15 }, legL: { pitch: 1.0, knee: 1.3, roll: 0.2 }, legR: { pitch: 1.3, knee: 1.2 }, armL: { pitch: 1.0, roll: 0.3, elbow: 0.5, hand: 'grip' }, armR: { pitch: 0.9, elbow: 0.7, hand: 'flat' }, ground: false }, 'inOut'],
  [0.7, { root: { y: -0.08, yaw: -0.3 }, spine: { pitch: 0.5 }, head: { pitch: 0.3 }, legL: { pitch: 0.5, knee: 0.9 }, legR: { pitch: 0.9, knee: 1.2 }, armL: { pitch: 1.1, roll: 0.4, elbow: 0.4, hand: 'grip' }, armR: { pitch: 0.4, elbow: 0.4 } }, 'inOut'],
  [1, {}, 'inOut'],
]) };
// skate: de lado sobre a prancha, joelhos dobrados; de tempos em tempos empurra com o pé de trás
A.skate = { frames: 24, fps: 12, loop: true, prop: 'skateboard', ik: true, pose: (t, c) => {
  const push = t > 0.55 && t < 0.95 ? Math.sin((t - 0.55) / 0.4 * PI) : 0;
  const b = Math.sin(t * TAU * 2);
  return fin(merge(SB, { root: { yaw: 0.9, y: -0.06 - 0.03 * push, pitch: 0.1 }, spine: { yaw: -0.6, pitch: 0.18 + 0.1 * push }, head: { yaw: -0.4 },
    feet: { L: ft(0.0, 0.17, 0, 0.0), R: push > 0 ? { x: -0.08, z: -0.1 + 0.25 * Math.cos((t - 0.55) / 0.4 * PI) * -1, f: -0.3, y: Math.max(0, 0.04 * (1 - push * 2)) } : ft(0.0, -0.14, 0, 0.0) },
    armL: { pitch: 0.3, roll: 0.75 + 0.05 * b, elbow: 0.4, curl: 0.2 }, armR: { pitch: 0.2, roll: 0.6 - 0.05 * b, elbow: 0.5, curl: 0.25 }, hairSwing: -0.3, cloth: 0.5 }), c);
} };
A.fish_cast = { frames: 20, fps: 16, loop: false, prop: 'rod', ik: true, pose: (t, c) => keysIK(t, [
  [0, { ...STANCE, armR: { pitch: 0.9, elbow: 1.0, twist: -0.3, hand: 'grip' }, armL: { pitch: 0.7, elbow: 1.3, twist: -0.4, hand: 'grip' } }],
  [0.4, { ...STANCE, root: { yaw: 0.25 }, spine: { pitch: -0.15, yaw: 0.3 }, armR: { pitch: 2.6, roll: 0.2, elbow: 1.0, twist: -0.3, wrist: 0.4, hand: 'grip' }, armL: { pitch: 2.2, roll: 0.0, elbow: 1.3, twist: -0.4, hand: 'grip' } }, 'inOut'],
  [0.62, { feet: { L: ft(0.07, 0.16), R: ft(-0.07, -0.12, -0.3) }, root: { yaw: -0.15, y: -0.04 }, spine: { pitch: 0.2, yaw: -0.2 }, armR: { pitch: 1.4, roll: 0.05, elbow: 0.25, twist: -0.2, wrist: -0.4, hand: 'grip' }, armL: { pitch: 1.1, elbow: 0.8, twist: -0.4, hand: 'grip' } }, 'in'],
  [1, { ...STANCE, armR: { pitch: 1.0, elbow: 0.8, twist: -0.3, hand: 'grip' }, armL: { pitch: 0.8, elbow: 1.2, twist: -0.4, hand: 'grip' } }, 'inOut'],
], c) };
A.fish_reel = { frames: 12, fps: 10, loop: true, prop: 'rod', ik: true, pose: (t, c) => { const s = Math.sin(t * TAU), co = Math.cos(t * TAU); return fin(merge(SB, { ...STANCE, root: { y: -0.02 }, spine: { pitch: 0.06 }, head: { pitch: 0.15 }, armR: { pitch: 0.95, roll: 0.05, elbow: 1.0, twist: -0.3, hand: 'grip' }, armL: { pitch: 0.75 + 0.12 * s, roll: 0.1 + 0.06 * co, elbow: 1.5 + 0.2 * co, twist: -0.4, wrist: 0.2 * s, hand: 'grip' }, breath: (s + 1) / 2 }), c); } };

// cozinhar: mexe a panela (mão direita em círculos), a esquerda segura o cabo, olhando para baixo
A.cook = { frames: 30, fps: 12, loop: false, ik: true, pose: (t, c) => { const ph = t * TAU * 3, s = Math.sin(ph), co = Math.cos(ph); const k = Math.min(1, t * 6, (1 - t) * 6); return fin(lerpPose(SB, merge(SB, { root: { y: -0.02 }, spine: { pitch: 0.2 }, head: { pitch: 0.35 }, feet: { L: ft(0.07, 0.05), R: ft(-0.07, -0.03) }, armR: { pitch: 0.95 + 0.12 * s, roll: 0.1 + 0.08 * co, elbow: 1.3 + 0.15 * co, twist: -0.3, wrist: 0.2, hand: 'grip' }, armL: { pitch: 0.75, roll: 0.12, elbow: 1.2, twist: -0.4, hand: 'grip' }, breath: (s + 1) / 2 }), k), c); }, prop: 'item', face: t => ({ blink: blinkAt(t, [0.3, 0.7]) }) };

// V5 (pacote K): danças, estilos de andar, sentar no chão por classe, encostar, posturas nos assentos e conversa
socialAnims(A, { merge, keys, fin, ft, SB, P, gait, WALK, RUN, both, addPose, blinkAt, TAU, PI, sm, SIT });
// V5 (pacote N, 112): corpo com condições (mancar, tremer, segurar o braço…) composto sobre a animação + espirrar/tossir/bocejar…
conditionAnims(A, { merge, keys, fin, ft, SB, P, gait, WALK, RUN, both, addPose, blinkAt, TAU, PI, sm, SIT });
// V5 (pacote Q1): urinar, evacuar, vomitar, tomar banho, desentupidor
bathAnims(A, { merge, keys, fin, ft, SB, blinkAt, TAU, P }); // V6 (18): P para a banheira
// V5 (pacote R, 82): mortes por cenário (sentado, no veículo, de bruços, na água)
goreAnims(A, { keys, P, SIT, DRIVE, DEAD, LIE, merge, fin, ft, SB }); // V6 (15): merge/fin/ft/SB para o rendido
// V7 (44): golpes por categoria de arma (antecipação → impacto → acompanhamento), reações pelo lado e coreografias
combatAnims(A, { keysIK, ft, STANCE, both, P });
// V5 (pacote W, 115): monstros de terror — andar quebrado, rastejar, correr de quatro, espasmos, cabeça girando, grito…
horrorAnims(A, { merge, keys, fin, ft, SB, P, gait, WALK, RUN, both, addPose, blinkAt, defaultD });
// V7 (pacote T, 20/22/3): chorar, balançar, rezar, cavar, reanimar… cenas em loop (esfaquear, estrangular, devorar) e enforcados
horrorSceneAnims(A, { merge, keys, fin, ft, SB, P, both, blinkAt, LIE });
// V7 (pacote W1b, 34/36/37): comer, beber, ler o cardápio, conversar à mesa; garçom, barista, cozinheiro, açougueiro, caixa
serviceAnims(A, { merge, fin, ft, SB, P, blinkAt, SIT, gait, WALK }); // W4 (garçom, item 34): gait/WALK para svc_walk_tray
clinicAnims(A, { merge, fin, ft, SB, P, blinkAt, SIT }); // V7 (W2j, 30)
clubAnims(A, { merge, fin, ft, SB, blinkAt });
activityAnims(A, { merge, fin, ft, SB, blinkAt });
warAnims(A, { merge, fin, ft, SB, blinkAt }); // V7 (Z, 45): soldado atirando em atividade parada e recarga

// V9 (3.3): criaturas — só tempo e marcas (quadros, fps, contato); a pose é do pintor da família
for (const [k, d] of Object.entries(CREATURE_ANIMS)) A[k] = { ...d, pose: () => P({}) };

export const ANIMS = A;
/** Assento com braços (poltrona, sofá, trono, cadeira de escritório/de rodas) → antebraços apoiados; senão mãos nas coxas (V5, 27).
 *  V5 (98): a postura escolhida pelo jogador (token.seatStyle) vale em qualquer assento. */
export function sitAnimFor(prop, tok = null) {
  const own = tok ? seatStyleAnim(tok) : null;
  if (own) return own;
  return prop && /sofa|sof[aá]|armchair|poltrona|throne|trono|wheelchair|cadeira de rodas|office-chair|escrit[oó]rio|onsen|fonte termal/i.test(`${prop.primitive || ''} ${prop.name || ''}`) ? 'sit_arms' : 'sit';
}
export { styledGait, floorSitAnim, seatStyleAnim };
/** Nomes de todas as animações conhecidas (contrato V4). */
export const ANIM_NAMES = Object.keys(A);

/** Para nomes ausentes: cai para a mais próxima (contrato). */
const FALLBACK = {
  attack: 'attack_slash', run: 'walk', crouch_walk: 'crouch', sleep: 'lie', death: 'dead', fall: 'jump', land: 'idle', sit_floor: 'sit',
  slap: 'punch', grab: 'hold', throw: 'attack_slash', carry_shoulder: 'carry', carry_back: 'carry', drag_pull: 'carry', pant: 'idle', flip: 'jump', flip_fail: 'fall', drink: 'hold', eat: 'hold', ride: 'sit', drive: 'sit', cheer: 'wave',
  'attack-slash': 'attack_slash', 'attack-thrust': 'attack_thrust', 'attack-overhead': 'attack_overhead', 'attack-ranged': 'shoot', hit: 'hurt', 'hit-heavy': 'hurt', victory: 'cheer', fear: 'hurt',
  cook: 'hold', cooking: 'cook', sneak: 'crouch_walk', sprint: 'run', stagger: 'drunk', stumble: 'drunk_fall', fury: 'rage', grenade: 'throw_grenade', spell: 'cast', spell_big: 'cast_big', fish: 'fish_reel',
  'cast-big': 'cast_big', 'throw-grenade': 'throw_grenade', 'flip-table': 'flip_table', mount: 'mount_up', 'enter-car': 'enter_car', 'exit-car': 'exit_car', climb_up: 'climb', ledge: 'hang', getup: 'get_up', 'get-up': 'get_up',
};
export function resolveAnim(name) {
  let n = name;
  if (n && !A[n] && typeof n === 'string' && n.indexOf('~') > 0) { if (n.indexOf('~T') > 0) ensureSeatTalk(n); else ensureCondAnim(n); } // V5 (112): "walk~L_AS" sob demanda · V6 (13): "sit~Ttalk" (conversa sentado)
  for (let i = 0; i < 5 && n && !A[n]; i++) n = FALLBACK[n];
  return A[n] ? n : 'idle';
}

export function blinkAt(t, at = [0.8], width = 0.045) {
  let b = 0;
  for (const a of at) { const d = Math.abs(t - a); if (d < width) b = Math.max(b, 1 - d / width); }
  return b > 0.66 ? 1 : b > 0.2 ? 0.55 : 0;
}

/** Pose e rosto de um quadro. ctx: { armed, D } */
export function frameData(anim, frame, ctx = {}) {
  const name = resolveAnim(anim);
  const def = A[name];
  const n = def.frames;
  const t = def.loop ? (frame % n) / n : n <= 1 ? 1 : clamp(frame, 0, n - 1) / (n - 1);
  const pose = def.pose(t, ctx);
  const face = def.face ? def.face(t) : {};
  return { name, def, t, pose, face };
}

/** Pose de uma animação no instante t (0..1) — usada por outros pacotes (mesmo esqueleto do desenho). */
export function sampleAnim(name, t = 0, ctx = {}) {
  const n = resolveAnim(name);
  const def = A[n];
  const tt = def.loop ? ((t % 1) + 1) % 1 : clamp(t, 0, 1);
  return { name: n, t: tt, pose: def.pose(tt, ctx), face: def.face ? def.face(tt) : {}, loop: !!def.loop, frames: def.frames, fps: def.fps };
}

/** Duração (s) de uma animação de uma vez só. */
export function animDuration(anim) { const d = A[resolveAnim(anim)]; return d.frames / d.fps; }

// ---------------------------------------------------------------- expressões
// brows: altura (-1..1), inner: interno (+ sobe = triste/medo, - desce = raiva), lid: abertura (0..1.3),
// low: pálpebra inferior sobe (sorriso/desconfiança), smile (-1..1), open (0..1), wide (largura), teeth,
// sneer (nojo), tears, sweat, blush, asym (sorriso torto), browAsym, cross (olhar desalinhado), vein
export const EXPR = {
  neutral: { brows: 0, inner: 0, lid: 1, low: 0, smile: 0.05, open: 0, wide: 1 },
  happy: { brows: 0.15, inner: 0.1, lid: 0.82, low: 0.55, smile: 0.9, open: 0.25, wide: 1.12, teeth: true, cheek: 1, blush: 0.25 },
  sad: { brows: -0.05, inner: 0.85, lid: 0.72, low: 0.1, smile: -0.6, open: 0.05, wide: 0.9, tears: 0.6 },
  angry: { brows: -0.6, inner: -1, lid: 0.9, low: 0.35, smile: -0.45, open: 0.12, wide: 1.0, teeth: true, sneer: 0.3 },
  scared: { brows: 0.7, inner: 0.9, lid: 1.3, low: 0, smile: -0.35, open: 0.45, wide: 1.05, sweat: 0.7, pupil: 0.7 },
  disgusted: { brows: -0.25, inner: -0.4, lid: 0.7, low: 0.55, smile: -0.5, open: 0.12, wide: 0.95, sneer: 1, asym: 0.4, teeth: true },
  serene: { brows: 0.08, inner: 0.15, lid: 0.55, low: 0.2, smile: 0.4, open: 0, wide: 1 },
  surprised: { brows: 0.9, inner: 0.3, lid: 1.3, low: 0, smile: 0, open: 0.65, wide: 0.82, pupil: 0.8 },
  pain: { brows: -0.25, inner: 0.85, lid: 0.35, low: 0.6, smile: -0.4, open: 0.4, wide: 1.15, teeth: true, sweat: 0.5 },
  sleep: { brows: 0, inner: 0.05, lid: 0, low: 0, smile: 0.05, open: 0.05, wide: 0.95, closed: 'sleep' },
  dead: { brows: -0.1, inner: 0.2, lid: 0.12, low: 0, smile: -0.1, open: 0.3, wide: 0.9, dead: true },
  flirty: { brows: 0.1, inner: -0.1, lid: 0.62, low: 0.35, smile: 0.55, open: 0, wide: 1.02, asym: 0.8, browAsym: 0.35, blush: 0.35 },
  rage: { brows: -0.9, inner: -1.2, lid: 1.18, low: 0.45, smile: -0.7, open: 0.85, wide: 1.2, teeth: true, sneer: 0.9, vein: 1, pupil: 0.6, blush: 0.45 },
  dizzy: { brows: 0.25, inner: 0.55, lid: 0.62, low: 0.2, smile: -0.2, open: 0.22, wide: 0.95, asym: 0.6, browAsym: 0.5, cross: 1, sweat: 0.3 },
  drunk: { brows: 0.1, inner: 0.35, lid: 0.5, low: 0.35, smile: 0.35, open: 0.12, wide: 1.05, asym: 0.75, blush: 0.85, browAsym: 0.3 },
  smirk: { brows: 0.1, inner: -0.05, lid: 0.8, low: 0.4, smile: 0.5, open: 0, wide: 1, asym: 1, browAsym: 0.5, blush: 0.1 }, // V7 Z: deboche (sorriso torto)
};
Object.assign(EXPR, COND_EXPR); // V5 (112): sick, tired, cold, hot
Object.assign(EXPR, HX_EXPR); // V5 (W): grito, sorriso arreganhado, olhar vazio dos monstros
Object.assign(EXPR, HN_EXPR); // V7 (T): choro, loucura, terror, olhar vazio, esforço, sufocando, fera
export function exprParams(name, face = {}) {
  const base = EXPR[face.expr || name] || EXPR.neutral;
  const e = { ...EXPR.neutral, ...base };
  if (face.mouth) e.open = Math.max(e.open, face.mouth);
  if (face.blink) e.blink = face.blink;
  return e;
}
export const lerpN = lerp;
