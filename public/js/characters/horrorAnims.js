// V5 — pacote W (pedido 115): animações contorcidas dos monstros de terror (registradas em ANIMS por anims.js).
//  - parado: espasmos (trancos secos de cabeça/ombros/dedos), balanço pesado, cabeça girando 360°, imóvel respirando;
//  - andar: quebrado (perna arrastando, cabeça pendurada), pesado (pisadas de gigante), rastejar de quatro, "aranha humana"
//    (de costas, em ponte, cabeça de ponta-cabeça), e os corpos sem pernas (aracnídeo, serpente, massa, fantasma);
//  - correr: frenético (braços para trás, cabeça sacudindo), de quatro (galope), investida pesada, flutuar avançando;
//  - de uma vez: grito (expressão exagerada), espasmo, bote com as garras, golpe esmagador da arma.
// Rastejar usa IK de verdade: o esqueleto (rig.solve) diz onde estão os ombros e as mãos vão até o chão.
// horrorAnimFor(h, anim) troca a animação escolhida pelo boneco (dollMedia) pela do monstro.
import { solve, appT, sub3 } from './rig.js';

const TAU = Math.PI * 2, PI = Math.PI;
const sm = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const rnd = (i, s) => { const r = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return (r - Math.floor(r)) * 2 - 1; };
/** Salta entre alvos aleatórios (n por ciclo, periódico): espasmos secos. */
const twitch = (t, n, s, snap = 0.12) => { const x = (((t % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i; const a = rnd((i + n - 1) % n, s), b = rnd(i % n, s); return a + (b - a) * sm(f / snap); };

/** Braço até um alvo 3D (IK de 2 ossos no referencial do peito, mesma cinemática do rig). */
function armTo(D, J, s, target) {
  const A = s > 0 ? J.armL : J.armR;
  const v = appT(J.Rc, sub3(target, A.S));
  const a = D.upper, b = D.fore + D.hand * 0.7;
  let d = Math.hypot(v[0], v[1], v[2]);
  d = Math.min(Math.max(d, Math.abs(a - b) + 1e-3), (a + b) * 0.999);
  const g = Math.atan2(v[0], -v[1]);
  const uy = -v[0] * Math.sin(g) + v[1] * Math.cos(g), uz = v[2];
  const phi = Math.atan2(uz, -uy);
  const alpha = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
  const inner = Math.acos(Math.max(-1, Math.min(1, (a * a + b * b - d * d) / (2 * a * b))));
  return { pitch: phi - alpha, roll: s * g - 0.07, elbow: PI - inner, twist: 0 };
}

/** Passo de um membro no ciclo (duty = fração no chão): deslocamento para a frente e altura. */
function limbStep(ph, duty, stride, lift) {
  if (ph < duty) return { dz: stride / 2 - stride * (ph / duty), y: 0 };
  const u = (ph - duty) / (1 - duty);
  return { dz: -stride / 2 + stride * sm(u), y: Math.sin(u * PI) * lift };
}

export const HX_EXPR = {
  hx_scream: { brows: 0.95, inner: 1.1, lid: 1.38, low: 0, smile: -0.55, open: 1, wide: 0.72, teeth: true, pupil: 0.18, vein: 1, horror: 'scream' },
  hx_grin: { brows: 0.35, inner: -0.7, lid: 1.32, low: 0.15, smile: 1, open: 0.16, wide: 1.5, teeth: true, pupil: 0.22, cheek: 1 },
  hx_blank: { brows: 0, inner: 0, lid: 1.12, low: 0, smile: 0, open: 0.06, wide: 0.92, pupil: 0.12 },
};

export function horrorAnims(A, K) {
  const { merge, keys, fin, ft, SB, P, gait, WALK, RUN, both, addPose, blinkAt, defaultD } = K;
  const keysIK = (t, list, c) => fin(keys(t, list, SB), c);
  const hxd = (p, t, mv, extra) => { p.hx = { ph: t, mv, ...(extra || {}) }; return p; };

  // ------------------------------------------------ parado
  A.hx_twitch = { frames: 40, fps: 12, loop: true, ik: true, pose: (t, c) => {
    const ph = t * TAU, b = Math.sin(ph * 2);
    const p = merge(SB, {
      root: { y: -0.02, roll: 0.03 * twitch(t, 3, 9), x: 0.01 * twitch(t, 4, 8) },
      spine: { pitch: 0.12 + 0.03 * b, roll: 0.08 * twitch(t, 4, 6), yaw: 0.1 * twitch(t, 3, 11) },
      head: { pitch: 0.12 + 0.22 * twitch(t, 5, 3), yaw: 0.55 * twitch(t, 6, 1), roll: 0.5 * twitch(t, 7, 2, 0.06) },
      armL: { pitch: 0.05 + 0.18 * twitch(t, 8, 4), roll: 0.18, elbow: 0.2 + 0.25 * twitch(t, 6, 12), shrug: Math.max(0, twitch(t, 9, 5, 0.05)) * 0.9, hand: 'claw', curl: 0.4 + 0.35 * twitch(t, 11, 13, 0.05) },
      armR: { pitch: 0.1 + 0.2 * twitch(t, 7, 14), roll: 0.16, elbow: 0.25 + 0.3 * twitch(t, 5, 15), shrug: Math.max(0, twitch(t, 8, 16, 0.05)) * 0.7, hand: 'claw', curl: 0.45 + 0.3 * twitch(t, 10, 17, 0.05) },
      feet: { L: ft(0.07, 0.02), R: ft(-0.065, -0.03) }, legL: { out: 0.15 }, legR: { out: 0.1 },
      breath: (b + 1) / 2,
    });
    return hxd(fin(p, c), t, 0);
  }, face: t => ({ expr: 'hx_blank', blink: blinkAt(t, [0.31, 0.34]), mouth: Math.max(0, twitch(t, 7, 21, 0.04)) * 0.4 }) };
  A.hx_sway = { frames: 32, fps: 8, loop: true, ik: true, pose: (t, c) => {
    const ph = t * TAU, s = Math.sin(ph), b = Math.sin(ph * 2);
    const p = merge(SB, {
      root: { x: 0.025 * s, roll: 0.05 * s, y: -0.04 },
      spine: { pitch: 0.26 + 0.05 * b, roll: -0.06 * s },
      head: { pitch: 0.3 + 0.05 * b, roll: 0.15 * s, yaw: 0.1 * Math.sin(ph * 0.5) },
      armL: { pitch: 0.12 - 0.08 * s, roll: 0.16, elbow: 0.12, hand: 'relax', curl: 0.5 }, armR: { pitch: 0.12 + 0.08 * s, roll: 0.16, elbow: 0.12, hand: 'relax', curl: 0.5 },
      feet: { L: ft(0.09, 0.02), R: ft(-0.09, -0.02) }, legL: { out: 0.2 }, legR: { out: 0.2 },
      breath: (b + 1) / 2,
    });
    return hxd(fin(p, c), t, 0);
  }, face: t => ({ blink: blinkAt(t, [0.6]), mouth: 0.15 + 0.15 * Math.max(0, Math.sin(t * TAU * 2)) }) };
  A.hx_headspin = { frames: 48, fps: 12, loop: true, ik: true, pose: (t, c) => {
    // a cabeça gira 360° aos solavancos (8 paradas), o corpo fica imóvel
    const x = t * 8, i = Math.floor(x), f = x - i;
    const yaw = (i + sm(f / 0.35)) * TAU / 8 + 0.05 * twitch(t, 16, 3, 0.05);
    const p = merge(SB, {
      root: { y: -0.01 }, spine: { pitch: 0.06 },
      head: { yaw, roll: 0.12 * twitch(t, 8, 4), pitch: 0.05 },
      armL: { pitch: 0.02, roll: 0.12, elbow: 0.1, hand: 'claw', curl: 0.6 }, armR: { pitch: 0.02, roll: 0.12, elbow: 0.1, hand: 'claw', curl: 0.6 },
      feet: { L: ft(0.06, 0.0), R: ft(-0.06, 0.0) },
    });
    return hxd(fin(p, c), t, 0);
  }, face: () => ({ expr: 'hx_grin' }) };
  A.hx_still = { frames: 24, fps: 6, loop: true, ik: true, pose: (t, c) => {
    const b = Math.sin(t * TAU);
    return hxd(fin(merge(SB, { spine: { pitch: 0.04 + 0.025 * b }, head: { pitch: 0.08, roll: 0.06 }, ...both({ pitch: 0.0, roll: 0.08, elbow: 0.06, hand: 'open', curl: 0.2 }), feet: { L: ft(0.05, 0.0), R: ft(-0.05, 0.0) }, breath: (b + 1) / 2 }), c), t, 0);
  }, face: t => ({ expr: 'hx_blank', blink: blinkAt(t, [0.97]) }) };

  // ------------------------------------------------ andar / correr de pé
  const BROKEN = { ...WALK, S: 0.6, beta: 0.66, lift: 0.03, low: 0.05, bob: 0.022, lean: 0.24, width: 0.07, sway: 0.03, hipDrop: 0.09, pelvisYaw: 0.14, armSwing: 0.12, armBias: 0.05, armRoll: 0.26, elbow: 0.15, elbowSwing: 0.05, curl: 0.55, spread: 0.5, speed: 0.4, headPitch: 0.25,
    extra: (p, t) => {
      const ph = t * TAU;
      p.head.roll = 0.5 + 0.12 * Math.sin(ph); p.head.yaw += 0.3 * twitch(t, 5, 7); p.head.pitch += 0.1 * twitch(t, 4, 8);
      p.spine.roll = 0.16 * Math.sin(ph) + 0.1; p.spine.pitch += 0.12 * Math.max(0, Math.sin(ph * 2));
      p.armL.pitch = -0.05 + 0.25 * Math.sin(ph + 1); p.armL.roll = 0.36; p.armL.hand = 'claw';
      p.armR.shrug = 0.9 * Math.max(0, twitch(t, 4, 3, 0.05)); p.armR.hand = 'claw'; p.armR.elbow += 0.3 * twitch(t, 6, 5);
      // pé direito arrasta (ponta no chão, joelho duro)
      if (p.feet?.R) { p.feet.R.y = Math.min(p.feet.R.y || 0, 0.008); p.feet.R.f = -0.55; p.feet.R.toe = 0; }
    } };
  A.hx_broken = { frames: 20, fps: 16, loop: true, ik: true, asym: true, speed: 0.85, pose: (t, c) => hxd(gait(t, c, BROKEN), t, 1), face: t => ({ expr: 'hx_blank', mouth: 0.2 + 0.2 * Math.max(0, twitch(t, 5, 9)) }) };
  const HEAVY = { ...WALK, S: 0.68, beta: 0.68, lift: 0.07, low: 0.05, bob: 0.035, lean: 0.18, strike: 0.1, width: 0.08, sway: 0.032, hipDrop: 0.06, pelvisYaw: 0.12, chest: 1.2, armSwing: 0.22, armBias: 0.05, armRoll: 0.22, elbow: 0.2, elbowSwing: 0.12, curl: 0.6, speed: 0.33, headPitch: 0.22,
    extra: (p, t) => { p.head.roll = 0.08 * Math.sin(t * TAU); p.legL.out = 0.18; p.legR.out = 0.18; } };
  A.hx_heavy = { frames: 22, fps: 14, loop: true, ik: true, speed: 0.95, pose: (t, c) => hxd(gait(t, c, HEAVY), t, 1), face: () => ({ mouth: 0.2 }) };
  const FRENZY = { ...RUN, lean: 0.55, armSwing: 0.2, armBias: -0.9, elbow: 0.3, elbowSwing: 0.2, kick: 0.15, speed: 1.15, headPitch: -0.2,
    extra: (p, t) => {
      const ph = t * TAU;
      p.armL.pitch = -1.05 + 0.45 * Math.sin(ph * 2); p.armR.pitch = -1.15 + 0.45 * Math.sin(ph * 2 + 2); p.armL.roll = 0.35; p.armR.roll = 0.32;
      p.armL.hand = 'claw'; p.armR.hand = 'claw'; p.armL.curl = 0.5; p.armR.curl = 0.5;
      p.head.yaw += 0.35 * twitch(t, 6, 3, 0.05); p.head.roll = 0.3 * twitch(t, 5, 4, 0.05);
    } };
  A.hx_frenzy = { frames: 12, fps: 20, loop: true, ik: true, speed: 3.6, pose: (t, c) => hxd(gait(t, c, FRENZY), t, 2), face: () => ({ expr: 'hx_scream', mouth: 0.85 }) };
  const CHARGE = { ...RUN, S: 1.0, lean: 0.35, bob: 0.03, armSwing: 0.4, armBias: 0.1, elbow: 0.6, speed: 0.8, low: 0.05, width: 0.07, headPitch: 0.15 };
  A.hx_charge = { frames: 14, fps: 16, loop: true, ik: true, speed: 2.4, pose: (t, c) => hxd(gait(t, c, CHARGE), t, 2), face: () => ({ expr: 'rage', mouth: 0.6 }) };

  // ------------------------------------------------ de quatro (IK nas mãos e nos pés)
  function crawlPose(t, c, o) {
    const D = c.D || defaultD();
    const ph = t * TAU;
    const back = !!o.back;
    const legLen = D.thigh + D.shin;
    const flex = o.bound ? 0.22 * Math.cos(ph) : 0.05 * Math.sin(ph * 2);
    const lean = back ? -1.28 : 1.25;
    const hipH = legLen * (back ? 0.6 : 0.62) + (o.bound ? 0.05 * Math.abs(Math.sin(ph)) : 0) + (o.idle ? 0.01 * Math.sin(ph) : 0);
    const p = P({});
    p.root = { x: 0.01 * Math.sin(ph), y: hipH - D.hipY, z: back ? -0.08 : -0.12, yaw: back ? PI : 0, pitch: lean * (back ? 0.72 : 0.84) + flex * 0.5, roll: 0.04 * Math.sin(ph) };
    p.spine = { pitch: lean * (back ? 0.28 : 0.3) + flex, roll: -0.06 * Math.sin(ph), yaw: 0.05 * Math.sin(ph) };
    p.head = back ? { pitch: -0.85 + 0.1 * twitch(t, 4, 2), yaw: 0.25 * twitch(t, 3, 5), roll: 0.3 + 0.2 * twitch(t, 5, 3) }
      : { pitch: -lean * 0.95 + 0.15 + 0.08 * twitch(t, 4, 7), yaw: 0.3 * twitch(t, o.idle ? 3 : 5, 1), roll: 0.25 * twitch(t, 4, 4, 0.06) };
    const mv = o.mv;
    const stride = o.stride * Math.min(1, mv + (o.idle ? 0 : 0));
    const off = o.bound ? { LH: 0.5, RH: 0.56, LF: 0, RF: 0.06 } : { LH: 0, LF: 0.25, RH: 0.5, RF: 0.75 };
    const duty = o.bound ? 0.38 : 0.72;
    const lift = o.bound ? 0.05 : 0.05;
    const fx = back ? -1 : 1;
    const fL = limbStep((t + off.LH) % 1, duty, stride, lift), fR = limbStep((t + off.RH) % 1, duty, stride, lift);
    const fz0 = back ? -0.32 : -0.24;
    p.feet = { L: { x: fx * 0.1, z: fz0 + fL.dz, f: back ? 0.2 : -0.35, y: fL.y, free: fL.y > 0.005 }, R: { x: -fx * 0.1, z: fz0 + fR.dz, f: back ? 0.2 : -0.35, y: fR.y, free: fR.y > 0.005 } };
    p.legL = { out: back ? 0.2 : 0.55 }; p.legR = { out: back ? 0.2 : 0.5 };
    p.clampRoot = false; p.ground = false;
    fin(p, c);
    // braços provisórios → ombros; mãos no chão adiante (ou atrás da cabeça, de costas)
    p.armL = { pitch: 1.2, roll: 0.3, elbow: 0.4 }; p.armR = { pitch: 1.2, roll: 0.3, elbow: 0.4 };
    const J = solve(D, p);
    const hL = limbStep((t + off.LF) % 1, duty, stride, lift), hR = limbStep((t + off.RF) % 1, duty, stride, lift);
    for (const [s, k, st] of [[1, 'armL', hL], [-1, 'armR', hR]]) {
      const S0 = J[k].S;
      const reach = (back ? 0.05 : 0.07) + (o.bound ? 0.05 : 0);
      const tgt = [S0[0] * 1.35, 0.03 + st.y, S0[2] + reach + st.dz];
      const a = armTo(D, J, s, tgt);
      p[k] = { ...a, wrist: back ? -0.6 : -0.75, hand: 'claw', curl: 0.35, spread: 0.6, thumb: 0.2 };
    }
    p.hairSwing = 0.3; p.hairLift = 0.1;
    p.breath = 0.5 + 0.5 * Math.sin(ph * 2);
    return hxd(p, t, o.idle ? 0 : mv);
  }
  A.hx_crawl = { frames: 16, fps: 16, loop: true, asym: true, speed: 0.75, pose: (t, c) => crawlPose(t, c, { stride: 0.34, mv: 1 }), face: t => ({ expr: 'hx_grin', mouth: 0.25 + 0.2 * Math.max(0, twitch(t, 4, 5)) }) };
  A.hx_crawl_idle = { frames: 32, fps: 10, loop: true, asym: true, pose: (t, c) => crawlPose(t, c, { stride: 0, mv: 0, idle: true }), face: t => ({ expr: 'hx_blank', blink: blinkAt(t, [0.2]) }) };
  A.hx_run4 = { frames: 10, fps: 18, loop: true, asym: true, speed: 3.4, pose: (t, c) => crawlPose(t, c, { stride: 0.55, mv: 2, bound: true }), face: () => ({ expr: 'hx_scream', mouth: 0.9 }) };
  A.hx_spiderwalk = { frames: 16, fps: 16, loop: true, asym: true, speed: 0.8, pose: (t, c) => crawlPose(t, c, { stride: 0.32, mv: 1, back: true }), face: () => ({ expr: 'hx_grin', mouth: 0.5 }) };
  A.hx_spider_idle_h = { frames: 32, fps: 10, loop: true, asym: true, pose: (t, c) => crawlPose(t, c, { stride: 0, mv: 0, back: true, idle: true }), face: () => ({ expr: 'hx_grin' }) };

  // ------------------------------------------------ corpos sem pernas (o pintor desenha patas/cauda/massa/mortalha pela fase)
  const upright = (t, c, o) => {
    const ph = t * TAU, s = Math.sin(ph), b = Math.sin(ph * 2);
    const p = P({
      root: { x: (o.sway || 0) * s, roll: (o.roll || 0) * s, pitch: o.lean || 0, yaw: (o.yaw || 0) * Math.sin(ph + 0.5) },
      spine: { pitch: (o.spine || 0.08) + 0.03 * b, roll: -(o.sroll || 0.05) * s, yaw: (o.syaw || 0) * s },
      head: { pitch: (o.head || 0.05) + 0.12 * twitch(t, 4, 2), yaw: 0.35 * twitch(t, 3, 4), roll: 0.25 * twitch(t, 5, 6) },
      armL: { pitch: (o.arm || 0.4) + 0.2 * Math.sin(ph + 1), roll: 0.25, elbow: (o.elbow || 0.9) + 0.2 * s, twist: -0.2, hand: 'claw', curl: 0.45 },
      armR: { pitch: (o.arm || 0.4) + 0.2 * Math.sin(ph + 2.4), roll: 0.25, elbow: (o.elbow || 0.9) - 0.2 * s, twist: -0.2, hand: 'claw', curl: 0.45 },
      legL: { pitch: 0.1, knee: 0.2 }, legR: { pitch: 0.05, knee: 0.15 },
      breath: (b + 1) / 2, hairSwing: o.hair || 0, cloth: o.cloth || 0.2, ground: true,
    });
    return hxd(p, t, o.mv);
  };
  A.hx_spider_idle = { frames: 32, fps: 10, loop: true, pose: (t, c) => upright(t, c, { mv: 0, sway: 0.01, arm: 0.5 }), face: () => ({ expr: 'rage' }) };
  A.hx_spider = { frames: 16, fps: 16, loop: true, speed: 1.3, pose: (t, c) => upright(t, c, { mv: 1, sway: 0.015, lean: 0.12, arm: 0.6 }), face: () => ({ expr: 'rage', mouth: 0.4 }) };
  A.hx_spider_run = { frames: 10, fps: 18, loop: true, speed: 3.4, pose: (t, c) => upright(t, c, { mv: 2, sway: 0.02, lean: 0.3, arm: 1.1, elbow: 0.5 }), face: () => ({ expr: 'hx_scream', mouth: 0.9 }) };
  A.hx_slither_idle = { frames: 32, fps: 9, loop: true, pose: (t, c) => upright(t, c, { mv: 0, sway: 0.04, roll: 0.05, sroll: 0.14, syaw: 0.15, arm: 0.5 }), face: () => ({ expr: 'hx_blank' }) };
  A.hx_slither = { frames: 20, fps: 14, loop: true, speed: 1.1, pose: (t, c) => upright(t, c, { mv: 1, sway: 0.06, roll: 0.08, sroll: 0.2, syaw: 0.25, lean: 0.15, arm: 0.6 }), face: () => ({ expr: 'rage', mouth: 0.4 }) };
  A.hx_slither_run = { frames: 12, fps: 18, loop: true, speed: 3, pose: (t, c) => upright(t, c, { mv: 2, sway: 0.07, roll: 0.1, sroll: 0.25, syaw: 0.3, lean: 0.4, arm: 1.2, elbow: 0.4 }), face: () => ({ expr: 'hx_scream', mouth: 1 }) };
  A.hx_mass_idle = { frames: 36, fps: 9, loop: true, pose: (t, c) => upright(t, c, { mv: 0, sway: 0.03, roll: 0.06, sroll: 0.18, syaw: 0.2, spine: 0.25, arm: 0.8, elbow: 0.5 }), face: () => ({ expr: 'pain', mouth: 0.4 }) };
  A.hx_mass = { frames: 24, fps: 12, loop: true, speed: 0.7, pose: (t, c) => upright(t, c, { mv: 1, sway: 0.05, roll: 0.08, sroll: 0.22, syaw: 0.25, spine: 0.35, lean: 0.1, arm: 1.2, elbow: 0.3 }), face: () => ({ expr: 'hx_scream', mouth: 0.6 }) };
  A.hx_float = { frames: 32, fps: 8, loop: true, speed: 1.2, pose: (t, c) => upright(t, c, { mv: 0.5, sway: 0.02, roll: 0.04, spine: 0.12, head: 0.35, arm: 0.25, elbow: 0.15, hair: -0.1, cloth: 0.5 }), face: t => ({ expr: 'hx_blank', blink: blinkAt(t, [0.5]) }) };
  A.hx_float_fast = { frames: 12, fps: 14, loop: true, speed: 3.4, pose: (t, c) => upright(t, c, { mv: 2, sway: 0.02, lean: 0.45, spine: 0.15, head: -0.3, arm: 1.45, elbow: 0.1, hair: -0.7, cloth: 1 }), face: () => ({ expr: 'hx_scream', mouth: 1 }) };

  // ------------------------------------------------ de uma vez
  A.hx_scream = { frames: 30, fps: 14, loop: false, ik: true, pose: (t, c) => {
    const shake = t > 0.4 && t < 0.9 ? Math.sin(t * PI * 46) * 0.026 : 0;
    const p = keysIK(t, [
      [0, {}],
      [0.25, { root: { y: 0.0 }, spine: { pitch: -0.28 }, head: { pitch: -0.55 }, ...both({ pitch: 0.4, roll: 0.5, elbow: 0.9, shrug: 1, hand: 'claw' }), breath: 1 }, 'inOut'],
      [0.42, { feet: { L: ft(0.11, 0.12), R: ft(-0.11, -0.1) }, root: { y: -0.11, z: 0.06, pitch: 0.24 }, spine: { pitch: 0.5 }, head: { pitch: -0.62, yaw: 0 }, ...both({ pitch: 0.6, roll: 1.3, elbow: 1.1, twist: 1.2, shrug: 0.8, hand: 'claw', spread: 1 }), hairLift: 0.7, cloth: 1 }, 'out'],
      [0.88, { feet: { L: ft(0.11, 0.12), R: ft(-0.11, -0.1) }, root: { y: -0.11, z: 0.06, pitch: 0.24 }, spine: { pitch: 0.48 }, head: { pitch: -0.66 }, ...both({ pitch: 0.65, roll: 1.35, elbow: 1.2, twist: 1.25, shrug: 0.9, hand: 'claw', spread: 1 }), hairLift: 0.6, cloth: 0.8 }],
      [1, {}, 'inOut'],
    ], c);
    p.root.x = (p.root.x || 0) + shake; p.head.roll = (p.head.roll || 0) + shake * 6;
    return hxd(p, t, 0);
  }, face: t => ({ expr: t < 0.3 ? 'hx_blank' : 'hx_scream', mouth: t > 0.35 && t < 0.92 ? 1 : 0.1 }) };
  // grito de quem anda de quatro: levanta a cabeça e treme sem sair do chão
  A.hx_scream4 = { frames: 30, fps: 14, loop: false, asym: true, pose: (t, c) => {
    const p = crawlPose(t, c, { stride: 0, mv: 0, idle: true });
    const k = Math.sin(Math.min(1, t * 1.25) * PI), shake = t > 0.3 && t < 0.9 ? Math.sin(t * PI * 46) * 0.03 : 0;
    p.head = { ...p.head, pitch: p.head.pitch - 0.55 * k, yaw: shake * 4, roll: shake * 8 };
    p.spine = { ...p.spine, pitch: p.spine.pitch - 0.25 * k };
    p.root = { ...p.root, x: (p.root.x || 0) + shake };
    return p;
  }, face: t => ({ expr: t < 0.2 ? 'hx_blank' : 'hx_scream', mouth: t > 0.25 && t < 0.92 ? 1 : 0.1 }) };
  A.hx_spasm = { frames: 22, fps: 18, loop: false, ik: true, pose: (t, c) => {
    const k = Math.sin(t * PI);
    const p = merge(SB, {
      root: { y: -0.05 * k, roll: 0.15 * twitch(t, 9, 1, 0.04) * k, x: 0.03 * twitch(t, 11, 2, 0.04) * k },
      spine: { pitch: 0.15 + 0.35 * twitch(t, 8, 3, 0.04) * k, roll: 0.3 * twitch(t, 10, 4, 0.04) * k, yaw: 0.3 * twitch(t, 7, 5, 0.04) * k },
      head: { pitch: 0.5 * twitch(t, 12, 6, 0.04) * k, yaw: 0.8 * twitch(t, 9, 7, 0.04) * k, roll: 0.7 * twitch(t, 13, 8, 0.04) * k },
      armL: { pitch: 0.6 * twitch(t, 10, 9, 0.04) * k + 0.2, roll: 0.3 + 0.8 * Math.abs(twitch(t, 8, 10, 0.04)) * k, elbow: 0.3 + 1.2 * Math.abs(twitch(t, 9, 11, 0.04)) * k, hand: 'claw', curl: 0.8 },
      armR: { pitch: 0.6 * twitch(t, 11, 12, 0.04) * k + 0.2, roll: 0.3 + 0.8 * Math.abs(twitch(t, 7, 13, 0.04)) * k, elbow: 0.3 + 1.2 * Math.abs(twitch(t, 10, 14, 0.04)) * k, hand: 'claw', curl: 0.8 },
      feet: { L: ft(0.08, 0.03), R: ft(-0.08, -0.03) },
    });
    return hxd(fin(p, c), t, 0);
  }, face: () => ({ expr: 'pain', mouth: 0.7 }) };
  A.hx_lunge = { frames: 14, fps: 18, loop: false, contact: 0.45, ik: true, pose: (t, c) => hxd(keysIK(t, [
    [0, {}],
    [0.3, { feet: { L: ft(0.09, 0.02), R: ft(-0.09, -0.12, -0.3) }, root: { y: -0.12, z: -0.04, pitch: 0.2 }, spine: { pitch: 0.3 }, head: { pitch: -0.3 }, ...both({ pitch: -0.4, roll: 0.9, elbow: 1.2, twist: 0.3, hand: 'claw', spread: 1 }) }, 'out'],
    [0.45, { feet: { L: ft(0.08, 0.26), R: ft(-0.08, -0.14, -0.5) }, root: { y: -0.08, z: 0.1, pitch: 0.3 }, spine: { pitch: 0.4 }, head: { pitch: -0.4 }, ...both({ pitch: 1.5, roll: 0.3, elbow: 0.1, twist: -0.2, hand: 'claw', spread: 1 }), hairSwing: 0.5, cloth: 1 }, 'in'],
    [0.62, { feet: { L: ft(0.08, 0.26), R: ft(-0.08, -0.14, -0.5) }, root: { y: -0.1, z: 0.1, pitch: 0.35 }, spine: { pitch: 0.45 }, ...both({ pitch: 1.0, roll: 0.15, elbow: 0.3, hand: 'claw' }) }],
    [1, {}, 'inOut'],
  ], c), t, 0), face: t => ({ expr: t > 0.25 && t < 0.75 ? 'hx_scream' : 'rage', mouth: t > 0.25 && t < 0.75 ? 1 : 0.3 }) };
  A.hx_smash = { frames: 18, fps: 16, loop: false, contact: 0.55, ik: true, pose: (t, c) => hxd(keysIK(t, [
    [0, { armR: { pitch: 0.3, roll: 0.15, elbow: 0.3, hand: 'grip' } }],
    [0.4, { feet: { L: ft(0.09, 0.1), R: ft(-0.09, -0.12, -0.3) }, spine: { pitch: -0.25, yaw: 0.2 }, head: { pitch: -0.15 }, armR: { pitch: 2.75, roll: 0.25, elbow: 0.7, hand: 'grip' }, armL: { pitch: 2.2, roll: 0.35, elbow: 0.9, hand: 'claw' } }, 'out'],
    [0.55, { feet: { L: ft(0.09, 0.22), R: ft(-0.09, -0.14, -0.4) }, root: { y: -0.14, pitch: 0.18 }, spine: { pitch: 0.55, yaw: -0.15 }, head: { pitch: 0.1 }, armR: { pitch: 0.75, roll: 0.05, elbow: 0.05, hand: 'grip' }, armL: { pitch: 0.4, roll: 0.5, elbow: 0.4, hand: 'claw' }, cloth: 1 }, 'in'],
    [0.75, { feet: { L: ft(0.09, 0.22), R: ft(-0.09, -0.14, -0.4) }, root: { y: -0.14, pitch: 0.18 }, spine: { pitch: 0.5 }, armR: { pitch: 0.6, roll: 0.05, elbow: 0.1, hand: 'grip' }, armL: { pitch: 0.3, roll: 0.5, elbow: 0.4, hand: 'claw' } }],
    [1, {}, 'inOut'],
  ], c), t, 0), face: t => ({ expr: 'rage', mouth: t > 0.4 && t < 0.8 ? 0.9 : 0.3 }) };
  void addPose;
}

// ---------------------------------------------------------------- escolha da animação do monstro
const IDLE = { espasmos: 'hx_twitch', balanco: 'hx_sway', cabeca_gira: 'hx_headspin', rastejar: 'hx_crawl_idle', respira: 'hx_still' };
const WALKS = { quebrado: 'hx_broken', pesado: 'hx_heavy', rastejar: 'hx_crawl', aranha_humana: 'hx_spiderwalk', normal: 'walk' };
const RUNS = { frenetico: 'hx_frenzy', quatro: 'hx_run4', pesado: 'hx_charge' };
const BODY_ANIMS = {
  aranha: ['hx_spider_idle', 'hx_spider', 'hx_spider_run'],
  inseto: ['hx_spider_idle', 'hx_spider', 'hx_spider_run'], // V8 P4: tórax em pé sobre 4 patas, mesmas animações da aranha
  serpente: ['hx_slither_idle', 'hx_slither', 'hx_slither_run'],
  massa: ['hx_mass_idle', 'hx_mass', 'hx_mass'],
  fantasma: ['hx_float', 'hx_float', 'hx_float_fast'],
};
const ATTACK = new Set(['attack', 'attack_slash', 'attack_thrust', 'attack_overhead', 'punch', 'slap', 'grab', 'throw', 'flip_table']);
/** Animação do monstro no lugar da escolhida pelo boneco (parado/andar/correr/ataque/dor/grito). */
export function horrorAnimFor(h, anim) {
  if (!h || !anim) return anim;
  const B = BODY_ANIMS[h.body];
  const crawler = h.body === 'rastejante' || h.walk === 'rastejar' || h.walk === 'aranha_humana';
  if (anim === 'idle' || anim === 'drunk_idle' || anim === 'talk') {
    if (B) return B[0];
    if (h.walk === 'aranha_humana' && (h.idle === 'rastejar' || h.body === 'rastejante')) return 'hx_spider_idle_h';
    return IDLE[h.idle] || 'hx_twitch';
  }
  if (anim === 'walk' || anim === 'sneak' || anim === 'crouch_walk' || anim === 'drunk' || /^walk_/.test(anim)) return B ? B[1] : WALKS[h.walk] || 'hx_broken';
  if (anim === 'run' || /^run_/.test(anim)) return B ? B[2] : (RUNS[h.run] || 'hx_frenzy');
  if (anim === 'crouch') return crawler ? 'hx_crawl_idle' : anim;
  if (ATTACK.has(anim) || /^atk_/.test(anim)) return h.weapon && h.weapon !== 'nenhuma' && !B ? 'hx_smash' : 'hx_lunge'; // V9 (F3C-7): golpes por arma também
  if (/^(hurt|hurt_back|hurt_l|hurt_r|stagger)$/.test(anim)) return 'hx_spasm';
  if (anim === 'rage' || anim === 'cheer' || anim === 'hx_scream') return crawler && !B ? 'hx_scream4' : 'hx_scream';
  return anim;
}
/** Para o criador: as três animações de locomoção do projeto. */
export function horrorLoco(h) { return { idle: horrorAnimFor(h, 'idle'), walk: horrorAnimFor(h, 'walk'), run: horrorAnimFor(h, 'run') }; }
