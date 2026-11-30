// V5 (pacote N, item 112) — corpo com condições no personagem 2.5D (boneco pintado e personagem de PNG):
// mancando / arrastando a perna / cambaleando, curvado sem força, segurando o braço ferido, mão na barriga, abraçando o
// corpo de frio, abanando o rosto de calor e tremendo — COMPOSTOS sobre a animação que o token já tocaria (andar com o
// estilo do pacote K, correr, furtivo, parado…). Animações de uma vez: espirrar, tossir, bocejar, ânsia, enxugar a
// testa, barriga roncando. Expressões novas: sick, tired, cold, hot.
//
// Nome composto: "<base>~<código>" (ex.: "walk_feminine~L_AS"); código de 4 letras (needs/states.js → modsCode):
//   perna  L = mancando, M = arrastando a perna ferida, D = cambaleando (tonto), X = apertado (V5 Q1: joelhos juntos,
//          pulinhos trocando o peso), _ = nada
//   corpo  W = fraco/curvado
//   braços A = segura o braço ferido, B = mão na barriga, C = abraça o corpo (frio), H = abana o rosto (calor),
//          P = mãos segurando na frente (apertado, V5 Q1), N = tapando o nariz (fedor, V5 Q1)
//   tremor S
// A animação composta é criada sob demanda (resolveAnim → ensureCondAnim) no cliente e no worker de pintura: as poses
// são funções puras do tempo, então a base com o estilo de andar continua valendo (a perna manca POR CIMA dela).

let _A = null, _K = null;
const GAIT = new Set(['walk', 'run', 'sneak', 'crouch_walk', 'drunk']);
const STAND = new Set(['idle', 'drunk_idle']);
const NO_COND = /^(dead|death|climb|climb_idle|hang|swim|fall|jump|land|get_up|drunk_fall|ride|drive)$/;
const PI = Math.PI, TAU = PI * 2;
const sin = Math.sin, cos = Math.cos, max = Math.max, min = Math.min;
const sm = k => { k = min(1, max(0, k)); return k * k * (3 - 2 * k); };

export const COND_EXPR = {
  sick: { brows: -0.05, inner: 0.55, lid: 0.62, low: 0.15, smile: -0.3, open: 0.08, wide: 0.95, sweat: 0.35, blush: 0.55 },
  tired: { brows: -0.08, inner: 0.35, lid: 0.45, low: 0.05, smile: -0.15, open: 0.04, wide: 0.98 },
  cold: { brows: 0.15, inner: 0.6, lid: 0.85, low: 0.1, smile: -0.35, open: 0.1, wide: 1.1, teeth: true, blush: 0.45 },
  hot: { brows: 0.05, inner: 0.4, lid: 0.7, low: 0.2, smile: -0.15, open: 0.25, wide: 1.05, sweat: 1, blush: 0.6 },
};

// ---------------------------------------------------------------- braços prontos (mesmas convenções do pacote K)
const ARM_CRADLE = { pitch: 0.2, roll: 0.1, twist: -1.35, elbow: 1.6, wrist: 0.1, hand: 'relax', curl: 0.5 };     // antebraço ferido junto à barriga
const ARM_SUPPORT = { pitch: 0.4, roll: 0.02, twist: -1.05, elbow: 1.3, wrist: 0.15, hand: 'relax', curl: 0.45 }; // a outra mão segura por baixo
const ARM_BELLY = { pitch: 0.16, roll: 0.12, twist: -1.35, elbow: 1.62, wrist: 0.1, hand: 'flat', curl: 0.2 };
// frio: cada mão agarra o braço do outro lado, ombros erguidos (abraçando o corpo)
const HUG_L = { pitch: 0.72, roll: 0.28, twist: -1.42, elbow: 2.3, wrist: 0.25, hand: 'claw', curl: 0.65, shrug: 0.5 };
const HUG_R = { pitch: 0.62, roll: 0.24, twist: -1.34, elbow: 2.22, wrist: 0.25, hand: 'claw', curl: 0.65, shrug: 0.5 };
const HEAD_HAND = { pitch: 1.12, roll: 0.06, twist: -0.6, elbow: 2.3, wrist: -0.2, hand: 'open', curl: 0.2 };
const MOUTH_HAND = { pitch: 0.58, roll: 0.02, twist: -0.5, elbow: 2.45, wrist: 0.3, hand: 'fist', curl: 0.7 };
// V5 (Q1): apertado para ir ao banheiro (mãos juntas na frente, embaixo) e tapando o nariz (pinça no nariz)
const CROTCH_L = { pitch: 0.3, roll: -0.04, twist: -1.2, elbow: 0.95, wrist: 0.35, hand: 'flat', curl: 0.35 };
const CROTCH_R = { pitch: 0.34, roll: -0.06, twist: -1.25, elbow: 0.85, wrist: 0.3, hand: 'flat', curl: 0.35 };
const NOSE_HAND = { pitch: 0.88, roll: 0.04, twist: -0.56, elbow: 2.38, wrist: -0.1, hand: 'claw', curl: 0.75 };

/** Torce o tempo do ciclo de marcha: o passo sobre a perna direita (ferida) passa rápido. */
const limpWarp = (t, k) => { const u = t - k * sin(TAU * (t - 0.3)) / TAU; return u - Math.floor(u); };

function applyMods(p, t, tt, base, code, gaitLike, frames, c) {
  const leg = code[0], weak = code[1] === 'W', arms = code[2], shiver = code[3] === 'S';
  // ---------------- perna
  if (leg === 'L' || leg === 'M') {
    const k = leg === 'M' ? 1 : 0.6;
    if (gaitLike) {
      // fase da perna direita no apoio (t' de 0,5 a ~1,1): pisa rápido e o corpo afunda na perna boa
      const phR = (tt + 0.5) % 1;                       // 0..1 a partir do toque da direita
      const onR = phR < 0.6 ? sin(PI * phR / 0.6) : 0;   // apoio na ferida
      const phL = tt % 1;
      const onL = phL < 0.6 ? sin(PI * phL / 0.6) : 0;   // apoio na boa
      p.root.y -= (0.06 * onL - 0.008 * onR) * k;        // W4 (14): cai com mais força na perna boa (visível de perfil)
      p.spine.pitch += 0.12 * k * onL;                   // W4 (14): o tronco mergulha sobre a perna boa
      p.root.roll += 0.06 * k * (onR - 0.4 * onL);
      // W4 (14): o tronco pende para o lado bom (+roll = esquerda) enquanto a perna ferida apoia, e a cabeça baixa nesse apoio
      p.spine.roll += 0.2 * k * onR;
      p.head.pitch += 0.15 * k * onL + 0.2 * k * onR;   // acena no passo bom e baixa no apoio da ferida
      // W4 (14): nada de mexer no joelho/pé DEPOIS do IK (deixava os dois pés no ar / afundados): passo curto da ferida via `feet`
      // e o IK roda de novo no fim (limpFeet)
      if (p.feet && p.feet.R) {
        const fR = { ...p.feet.R }; fR.z = (fR.z || 0) * (1 - 0.35 * k); fR.y = (fR.y || 0) * (1 - 0.3 * k);
        if (leg === 'M') { fR.f = (fR.f || 0) * 0.3; fR.toe = 0; p.armL.roll = (p.armL.roll || 0) + 0.18; } // arrasta o pé, braço abre para equilibrar
        p.feet = { ...p.feet, R: fR };
      } else if (leg === 'M') { p.armL.roll = (p.armL.roll || 0) + 0.18; }
    } else {
      // parado: o peso na perna boa, a ferida dobrada na ponta do pé
      p.root.x = (p.root.x || 0) + 0.03 * k;
      p.root.roll = (p.root.roll || 0) - 0.06 * k;
      p.spine.roll += 0.07 * k;
      p.legR.knee = (p.legR.knee || 0) + 0.55 * k;
      p.legR.pitch = (p.legR.pitch || 0) + 0.2 * k;
      p.legR.foot = (p.legR.foot || 0) - 0.4 * k;
      p.legR.toe = 0;
    }
  } else if (leg === 'X') {
    // apertado: joelhos para dentro, troca o peso de um pé para o outro com pulinhos; andando, passos curtos e duros
    const a = sin(t * TAU * 2), b = Math.abs(sin(t * TAU * 4));
    p.spine.pitch = (p.spine.pitch || 0) + 0.1;
    p.legL.roll = (p.legL.roll || 0) - 0.1; p.legR.roll = (p.legR.roll || 0) - 0.1;
    if (gaitLike) {
      p.legL.knee = (p.legL.knee || 0) * 0.7; p.legR.knee = (p.legR.knee || 0) * 0.7;
      p.root.y = (p.root.y || 0) - 0.008 * b;
    } else {
      p.root.y = (p.root.y || 0) - 0.012 - 0.01 * b;
      p.root.roll = (p.root.roll || 0) + 0.035 * a;
      p.legL.knee = (p.legL.knee || 0) + 0.18 + 0.28 * max(0, a); p.legR.knee = (p.legR.knee || 0) + 0.18 + 0.28 * max(0, -a);
      p.legL.pitch = (p.legL.pitch || 0) + 0.12 * max(0, a); p.legR.pitch = (p.legR.pitch || 0) + 0.12 * max(0, -a);
      p.legL.foot = (p.legL.foot || 0) - 0.2 * max(0, a); p.legR.foot = (p.legR.foot || 0) - 0.2 * max(0, -a);
      p.head.roll = (p.head.roll || 0) - 0.06 * a;
    }
  } else if (leg === 'D') {
    const a = sin(t * TAU + 0.5), b = sin(t * TAU * 2 + 1.3);
    p.root.x = (p.root.x || 0) + 0.02 * a;
    p.root.roll = (p.root.roll || 0) + 0.05 * a;
    p.spine.roll = (p.spine.roll || 0) + 0.09 * b;
    p.head.roll = (p.head.roll || 0) + 0.2 * sin(t * TAU + 1.6);
    p.head.pitch = (p.head.pitch || 0) + 0.1 + 0.06 * b;
    if (!gaitLike && arms === '_') p.armR = { ...HEAD_HAND }; // mão na testa
  }
  // ---------------- fraco / curvado
  if (weak) {
    p.spine.pitch = (p.spine.pitch || 0) + 0.2;
    p.head.pitch = (p.head.pitch || 0) + 0.28;
    p.root.y = (p.root.y || 0) - 0.015;
    for (const k of ['armL', 'armR']) { const a = p[k]; if (a) { a.pitch = (a.pitch || 0) * 0.45 + 0.03; a.shrug = (a.shrug || 0) - 0.35; a.elbow = (a.elbow || 0) * 0.6 + 0.1; a.curl = 0.3; } }
  }
  // ---------------- braços
  if (arms === 'A') { p.armR = { ...ARM_CRADLE }; p.armL = { ...ARM_SUPPORT }; p.spine.pitch += 0.04; }
  else if (arms === 'B') { p.armL = { ...ARM_BELLY }; p.spine.pitch += 0.08; p.head.pitch += 0.06; }
  else if (arms === 'C') {
    const r = sin(t * TAU * 4);
    p.armL = { ...HUG_L, elbow: HUG_L.elbow + 0.07 * r }; p.armR = { ...HUG_R, elbow: HUG_R.elbow - 0.07 * r };
    p.spine.pitch += 0.1; p.head.pitch += 0.1;
  } else if (arms === 'P') {
    const w = 0.04 * sin(t * TAU * 4);
    p.armL = { ...CROTCH_L, elbow: CROTCH_L.elbow + w }; p.armR = { ...CROTCH_R, elbow: CROTCH_R.elbow - w };
    p.spine.pitch += 0.12; p.head.pitch += 0.06;
  } else if (arms === 'N') {
    p.armR = { ...NOSE_HAND };
    p.head.pitch -= 0.04; p.head.yaw = (p.head.yaw || 0) + 0.06;
  } else if (arms === 'H') {
    const f = sin(t * TAU * (gaitLike ? 4 : 6));
    p.armR = { pitch: 1.05, roll: 0.15, twist: -0.4, elbow: 2.05, wrist: 0.5 * f, hand: 'open', curl: 0.1 };
    p.head.pitch -= 0.08;
  }
  // ---------------- tremendo: alterna de um quadro para o outro
  if (shiver) {
    const s = sin(t * TAU * Math.max(2, Math.round(frames / 2)) + 0.4);
    p.root.x = (p.root.x || 0) + 0.009 * s;
    p.spine.roll = (p.spine.roll || 0) + 0.05 * s;
    p.head.roll = (p.head.roll || 0) - 0.07 * s;
    for (const k of ['armL', 'armR']) if (p[k]) { p[k].elbow = (p[k].elbow || 0) + 0.06 * s; p[k].shrug = (p[k].shrug || 0) + 0.2; }
  }
  // W4 (14): mancar andando — com root/pés já alterados, refaz o IK das pernas (pés colados no chão, sem voar nem afundar)
  if (gaitLike && (leg === 'L' || leg === 'M') && p.feet && _K && _K.fin) { p.clampRoot = true; _K.fin(p, c); p.clampRoot = false; }
  void base;
  return p;
}

/** Cria (se preciso) a animação composta "<base>~<código>". */
export function ensureCondAnim(name) {
  if (!_A || typeof name !== 'string') return false;
  if (_A[name]) return true;
  const i = name.lastIndexOf('~');
  if (i <= 0) return false;
  const base = name.slice(0, i), code = name.slice(i + 1);
  const B = _A[base];
  if (!B || !B.loop || code.length !== 4 || !/^[LMDX_][W_][ABCHPN_][S_]$/.test(code)) return false;
  const gaitLike = !!B.gaitStyle || GAIT.has(base);
  const k = code[0] === 'M' ? 0.62 : code[0] === 'L' ? 0.78 : code[0] === 'D' ? 0.85 : code[0] === 'X' ? 0.8 : 1;
  const w = code[1] === 'W' ? 0.9 : 1;
  const warp = gaitLike && (code[0] === 'L' || code[0] === 'M') ? (code[0] === 'M' ? 0.34 : 0.22) : 0;
  const shiver = code[3] === 'S';
  const baseFace = B.face;
  _A[name] = {
    ...B, cond: code, phase: B.phase || !gaitLike, asym: /[LMABHN]/.test(code),
    speed: B.speed ? B.speed * k * w : B.speed,
    pose: (t, c) => { const tt = warp ? limpWarp(t, warp) : t; return applyMods(B.pose(tt, c), t, tt, base, code, gaitLike, B.frames, c); },
    face: shiver ? (t => { const f = baseFace ? baseFace(t) : {}; return { ...f, mouth: max(f.mouth || 0, 0.08 + 0.08 * Math.abs(sin(t * TAU * 6))) }; }) : baseFace,
  };
  return true;
}

/** Código que vale para uma base (sentado/deitado só treme; animações de uma vez não mudam). '' = nada. */
export function effectiveCode(base, code) {
  if (!code || !_A) return '';
  const B = _A[base];
  if (!B || !B.loop || NO_COND.test(base) || base.indexOf('~') >= 0) return '';
  if (B.gaitStyle || GAIT.has(base) || STAND.has(base)) return code;
  return code[3] === 'S' ? '___S' : '';
}

const CACHE = new Map(); // base → Map(código → nome)
/** Nome da animação com as condições (sem alocar depois da 1ª vez). */
export function condAnimName(base, code) {
  if (!code) return base;
  let m = CACHE.get(base);
  if (!m) CACHE.set(base, (m = new Map()));
  let n = m.get(code);
  if (n === undefined) {
    const eff = effectiveCode(base, code);
    n = eff ? base + '~' + eff : base;
    if (n !== base && !ensureCondAnim(n)) n = base;
    m.set(code, n);
  }
  return n;
}

/** Animações de uma vez e registro (chamado por anims.js ao montar a lista). K = utilitários de anims.js. */
export function conditionAnims(A, K) {
  _A = A; _K = K;
  const { keys, fin, SB, blinkAt } = K;
  const keysIK = (t, list, c) => fin(keys(t, list, SB), c);
  A.sneeze = { frames: 18, fps: 12, loop: false, ik: true, pose: (t, c) => keysIK(t, [
    [0, {}],
    [0.34, { spine: { pitch: -0.14 }, head: { pitch: -0.32 }, armR: { ...MOUTH_HAND, hand: 'relax' }, root: { y: 0.005 } }, 'inOut'],
    [0.48, { spine: { pitch: 0.32 }, head: { pitch: 0.48 }, armR: { ...MOUTH_HAND, hand: 'relax' }, root: { y: -0.025 } }, 'out'],
    [0.66, { spine: { pitch: 0.2 }, head: { pitch: 0.3 }, armR: { ...MOUTH_HAND, hand: 'relax' } }, 'inOut'],
    [1, {}, 'inOut'],
  ], c), face: t => ({ expr: t < 0.42 ? 'pain' : 'sick', blink: t > 0.4 && t < 0.62 ? 1 : 0, mouth: t > 0.25 && t < 0.42 ? 0.45 : 0 }) };
  A.cough = { frames: 16, fps: 10, loop: false, ik: true, pose: (t, c) => {
    const env = sm(t / 0.2) * sm((1 - t) / 0.2);
    const pulse = max(0, sin(t * TAU * 3)) * env;
    return keysIK(0, [[0, { spine: { pitch: 0.06 * env + 0.14 * pulse }, head: { pitch: 0.1 * env + 0.16 * pulse }, root: { y: -0.008 * pulse }, armR: env > 0.05 ? MOUTH_HAND : {} }]], c);
  }, face: t => ({ expr: 'sick', blink: t > 0.2 && t < 0.8 ? 0.55 : 0, mouth: 0.25 * max(0, sin(t * TAU * 3)) }) };
  A.yawn = { frames: 24, fps: 10, loop: false, ik: true, pose: (t, c) => keysIK(t, [
    [0, {}],
    [0.3, { spine: { pitch: -0.08 }, head: { pitch: -0.28 }, armR: { pitch: 0.72, roll: 0.05, twist: -0.5, elbow: 2.35, wrist: 0.2, hand: 'open', curl: 0.2 }, armL: { roll: 0.25, elbow: 0.4, shrug: 0.3 } }, 'inOut'],
    [0.7, { spine: { pitch: -0.1 }, head: { pitch: -0.3 }, armR: { pitch: 0.72, roll: 0.05, twist: -0.5, elbow: 2.35, wrist: 0.2, hand: 'open', curl: 0.2 }, armL: { roll: 0.25, elbow: 0.4, shrug: 0.3 } }, 'inOut'],
    [1, {}, 'inOut'],
  ], c), face: t => ({ expr: 'tired', blink: t > 0.25 && t < 0.75 ? 1 : 0, mouth: t > 0.2 && t < 0.8 ? 0.9 : 0 }) };
  A.retch = { frames: 20, fps: 10, loop: false, ik: true, pose: (t, c) => keysIK(t, [
    [0, {}],
    [0.3, { root: { y: -0.03 }, spine: { pitch: 0.5 }, head: { pitch: 0.25 }, armL: ARM_BELLY, armR: { pitch: 0.75, roll: 0.15, twist: -0.3, elbow: 0.35, hand: 'flat' } }, 'inOut'],
    [0.5, { root: { y: -0.04 }, spine: { pitch: 0.62 }, head: { pitch: 0.4 }, armL: ARM_BELLY, armR: { pitch: 0.8, roll: 0.15, twist: -0.3, elbow: 0.3, hand: 'flat' } }, 'out'],
    [0.7, { root: { y: -0.03 }, spine: { pitch: 0.5 }, head: { pitch: 0.28 }, armL: ARM_BELLY, armR: { pitch: 0.75, roll: 0.15, twist: -0.3, elbow: 0.35, hand: 'flat' } }, 'inOut'],
    [1, {}, 'inOut'],
  ], c), face: t => ({ expr: 'disgusted', mouth: t > 0.35 && t < 0.65 ? 0.7 : 0.1 }) };
  A.wipe_brow = { frames: 16, fps: 10, loop: false, ik: true, pose: (t, c) => keysIK(t, [
    [0, {}],
    [0.3, { head: { pitch: -0.08 }, armR: { ...HEAD_HAND, twist: -0.9 } }, 'inOut'],
    [0.65, { head: { pitch: -0.1, yaw: 0.1 }, armR: { ...HEAD_HAND, twist: -0.2, wrist: 0.3 } }, 'inOut'],
    [1, {}, 'inOut'],
  ], c), face: () => ({ expr: 'hot' }) };
  A.growl = { frames: 14, fps: 10, loop: false, ik: true, pose: (t, c) => keysIK(t, [
    [0, {}],
    [0.3, { spine: { pitch: 0.12 }, head: { pitch: 0.18 }, armL: ARM_BELLY, armR: { ...ARM_BELLY, pitch: 0.2 } }, 'inOut'],
    [0.7, { spine: { pitch: 0.12 }, head: { pitch: 0.18 }, armL: ARM_BELLY, armR: { ...ARM_BELLY, pitch: 0.2 } }, 'inOut'],
    [1, {}, 'inOut'],
  ], c), face: () => ({ expr: 'sad' }) };
  void blinkAt; void _K;
}
