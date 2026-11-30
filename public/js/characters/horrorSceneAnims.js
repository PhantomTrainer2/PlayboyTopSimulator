// V7 (pacote T, itens 20 e 22) — animações dos mapas de terror para o boneco pintado e o personagem de PNG
// (registradas em ANIMS por anims.js, contrato { frames, fps, loop, hold, seat, lying, pose(t, ctx), face(t) }).
//  - gente perturbada (hn_*): chorar sentado abraçando os joelhos, balançar no canto com as mãos na cabeça, falar
//    sozinho, encarar a parede, bater a cabeça na parede, arranhar a porta, rezar desesperado de joelhos, ritual,
//    cavar uma cova, massagem cardíaca num corpo, ninar um corpo/boneca, tremer abraçado em si, encolhido escondido,
//    e as reações da conversa sombria (sussurrar, olhar vazio);
//  - cenas em loop entre 2 tokens (hs_*): esfaquear quem está no chão / esfaqueado, estrangular / estrangulado,
//    devorar um corpo, erguer pelo pescoço / erguido, ameaçar com a arma / ajoelhado esperando, golpear com a arma
//    (decapitação) / retalhar o corpo, briga de monstros (dois lados, um ataca enquanto o outro recua);
//  - corpos pendurados (hc_*): pela corda no pescoço (cabeça tombada, braços e pernas soltos) e pelos pés no gancho
//    (desenhado com os braços "para cima": o complemento vira o plano de cabeça para baixo).
// `freeLie: true` = deitado no chão mesmo com o token de pé (vítima no chão viva); o tempo das cenas vem do relógio do
// servidor (mods/horrorScenes.js), então os dois lados batem no mesmo instante em todos os clientes.

const TAU = Math.PI * 2, PI = Math.PI;
const sin = Math.sin, abs = Math.abs;
const sm = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
const rnd = (i, s) => { const r = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return (r - Math.floor(r)) * 2 - 1; };
/** Trancos secos entre alvos aleatórios (periódico em t). */
const twitch = (t, n, s, snap = 0.12) => { const x = (((t % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i; const a = rnd((i + n - 1) % n, s), b = rnd(i % n, s); return a + (b - a) * sm(f / snap); };
/** Pulso que sobe rápido no instante c e decai (o "tranco" de uma facada). */
const jolt = (t, c, len = 0.3) => { const d = (((t - c) % 1) + 1) % 1; if (d >= len) return 0; return d < 0.03 ? d / 0.03 : Math.exp(-(d - 0.03) * (9 / len)); };
/** Mistura dois braços (números interpolados; mão escolhida pelo lado mais forte). */
function mixArm(a, b, k) {
  const o = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[key], y = b[key];
    if (typeof x === 'number' && typeof y === 'number') o[key] = x + (y - x) * k;
    else o[key] = k < 0.5 ? (x ?? y) : (y ?? x);
  }
  return o;
}

/** Expressões novas (somadas a EXPR por anims.js). */
export const HN_EXPR = {
  hn_sob: { brows: -0.1, inner: 1.05, lid: 0.5, low: 0.25, smile: -0.8, open: 0.3, wide: 1.0, tears: 1, sweat: 0.2 },
  hn_mad: { brows: 0.45, inner: -0.55, lid: 1.35, low: 0.1, smile: 0.75, open: 0.18, wide: 1.32, teeth: true, asym: 0.85, browAsym: 0.6, cross: 0.6, pupil: 0.28 },
  hn_terror: { brows: 0.95, inner: 1.1, lid: 1.4, low: 0, smile: -0.55, open: 0.85, wide: 0.88, teeth: true, sweat: 0.85, pupil: 0.24 },
  hn_void: { brows: -0.1, inner: 0.35, lid: 0.82, low: 0.05, smile: -0.18, open: 0.05, wide: 0.95, pupil: 0.55 },
  hn_strain: { brows: -0.6, inner: -0.65, lid: 0.7, low: 0.45, smile: -0.3, open: 0.28, wide: 1.2, teeth: true, vein: 0.7, sweat: 0.6 },
  hn_choke: { brows: 0.65, inner: 0.95, lid: 1.38, low: 0, smile: -0.6, open: 0.75, wide: 0.78, sweat: 0.6, vein: 1, pupil: 0.3 },
  hn_feral: { brows: -0.7, inner: -0.9, lid: 1.25, low: 0.3, smile: 0.2, open: 0.7, wide: 1.25, teeth: true, sneer: 0.8, vein: 0.8, pupil: 0.2 },
};

export function horrorSceneAnims(A, K) {
  const { merge, keys, fin, ft, SB, P, both, blinkAt, LIE } = K;
  const STW = { L: ft(0.07, 0.02), R: ft(-0.065, -0.02) };
  const stand = (o, c) => fin(merge(SB, { feet: STW, ...o }), c);
  // de joelhos (os dois no chão, dedos dobrados), mesmo encaixe do "rendido"
  const KNEEL = { root: { y: -0.3, z: -0.03 }, feet: { L: ft(0.08, -0.22, -1.25, 0.0, 1.0), R: ft(-0.08, -0.24, -1.25, 0.0, 1.0) }, clampRoot: false };
  const KB = merge(SB, KNEEL);
  const kneel = (o, c) => fin(merge(KB, o), c);
  const keysK = (t, list, c) => fin(keys(t, list, KB), c);
  const keysS = (t, list, c, feet = STW) => fin(keys(t, list, merge(SB, { feet })), c);
  // sentado no chão (quadril em seatH × altura), pés soltos
  const FLOOR_KNEES = { legL: { pitch: 2.3, roll: 0.06, knee: 2.55, foot: 0.2 }, legR: { pitch: 2.25, roll: 0.05, knee: 2.5, foot: 0.2 } };
  const floor = o => P({ ground: false, ...o });

  // ------------------------------------------------------------------ gente perturbada (sozinha)
  A.hn_sob = { frames: 24, fps: 8, loop: true, seat: 'floor', seatH: 0.11, phase: true, pose: t => {
    const r = sin(t * TAU), sob = Math.max(0, sin(t * TAU * 4)) ** 2;
    const arm = s => ({ pitch: 0.95, roll: 0.22, twist: -1.22 * s, elbow: 1.32, wrist: 0.1, hand: 'relax', curl: 0.6, shrug: 0.45 * sob });
    return floor({ ...FLOOR_KNEES, root: { pitch: -0.1 + 0.1 * r }, spine: { pitch: 0.55 + 0.08 * r + 0.05 * sob }, head: { pitch: 0.5 + 0.08 * sob, roll: 0.12 },
      armL: arm(1), armR: { ...arm(1), pitch: 0.92, elbow: 1.36 }, breath: sob });
  }, face: t => ({ expr: 'hn_sob', mouth: 0.2 + 0.35 * Math.max(0, sin(t * TAU * 4)), blink: blinkAt(t, [0.3, 0.7], 0.08) }) };

  A.hn_rock = { frames: 16, fps: 10, loop: true, seat: 'floor', seatH: 0.11, phase: true, pose: t => {
    const r = sin(t * TAU * 2);
    const hd = { pitch: 0.42, roll: 1.55, twist: 1.35, elbow: 2.35, wrist: 0.2, hand: 'claw', curl: 0.55 };
    return floor({ root: { pitch: -0.05 + 0.17 * r }, spine: { pitch: 0.32 + 0.12 * r }, head: { pitch: 0.28 + 0.06 * r, roll: 0.1 * sin(t * TAU) },
      legL: { pitch: 2.15, roll: 0.18, knee: 2.45, foot: 0.2 }, legR: { pitch: 2.1, roll: 0.15, knee: 2.4, foot: 0.2 },
      armL: hd, armR: { ...hd, roll: 1.5 }, breath: (r + 1) / 2 });
  }, face: t => ({ expr: 'hn_terror', mouth: 0.15 + 0.25 * abs(sin(t * TAU * 6)) }) };

  A.hn_mutter = { frames: 32, fps: 10, loop: true, ik: true, phase: true, pose: (t, c) => {
    const s = sin(t * TAU), g = sin(t * TAU * 3), tic = twitch(t, 5, 3);
    return stand({ root: { x: 0.015 * s, roll: 0.03 * s }, spine: { pitch: 0.14 + 0.03 * g, roll: 0.05 * s }, head: { pitch: 0.22 + 0.12 * tic, yaw: 0.28 * sin(t * TAU * 2), roll: 0.18 * tic },
      armR: { pitch: 0.55 + 0.18 * g, roll: 0.1, twist: -0.6, elbow: 1.5 + 0.35 * g, wrist: 0.45 * g, hand: 'open', curl: 0.2 },
      armL: { pitch: 0.36, roll: 0.06, twist: -1.3, elbow: 1.75, wrist: 0.1, hand: 'fist', curl: 0.85 },
      breath: (s + 1) / 2 }, c);
  }, face: t => ({ expr: 'hn_mad', mouth: 0.08 + 0.3 * abs(sin(t * PI * 11)) }) };

  A.hn_stare = { frames: 16, fps: 4, loop: true, ik: true, phase: true, pose: (t, c) => {
    const s = sin(t * TAU);
    return stand({ root: { roll: 0.015 * s }, spine: { pitch: 0.05 }, head: { pitch: -0.04, roll: 0.36 + 0.03 * s, yaw: 0.05 },
      armL: { pitch: 0.02, roll: 0.06, elbow: 0.05, hand: 'relax', curl: 0.3 }, armR: { pitch: 0.02, roll: 0.06, elbow: 0.08, hand: 'relax', curl: 0.3 },
      feet: { L: ft(0.05, 0.0), R: ft(-0.05, 0.0) }, breath: (s + 1) / 2 }, c);
  }, face: () => ({ expr: 'hn_void' }) };

  A.hn_headwall = { frames: 16, fps: 9, loop: true, ik: true, hit: [0.6], pose: (t, c) => {
    const k = t < 0.55 ? sm(t / 0.55) : t < 0.62 ? 1 - sm((t - 0.55) / 0.07) : 0;
    const hand = { pitch: 1.25, roll: 0.35, twist: 0.2, elbow: 0.5 + 0.35 * k, wrist: -0.8, hand: 'flat' };
    return stand({ spine: { pitch: 0.2 - 0.25 * k }, head: { pitch: 0.38 - 0.5 * k, roll: 0.05 }, root: { z: -0.025 * k }, armL: hand, armR: { ...hand, elbow: hand.elbow + 0.05 } }, c);
  }, face: t => ({ expr: t > 0.55 && t < 0.8 ? 'pain' : 'hn_void', mouth: t > 0.55 && t < 0.7 ? 0.4 : 0.05 }) };

  A.hn_scratch = { frames: 16, fps: 12, loop: true, ik: true, pose: (t, c) => {
    const a = sin(t * TAU * 2), b = sin(t * TAU * 2 + PI);
    const up = s => ({ pitch: 2.15 + 0.28 * s, roll: 0.35, twist: 0.4, elbow: 0.95 - 0.35 * s, wrist: -0.5, hand: 'claw', curl: 0.6 });
    return stand({ spine: { pitch: 0.18 }, head: { pitch: 0.15 + 0.04 * a, roll: 0.12 }, root: { z: 0.02 }, armL: up(a), armR: up(b) }, c);
  }, face: t => ({ expr: 'hn_terror', mouth: 0.4 + 0.25 * abs(sin(t * TAU * 3)) }) };

  A.hn_pray = { frames: 24, fps: 8, loop: true, ik: true, phase: true, pose: (t, c) => {
    const r = sin(t * TAU * 2), bow = Math.max(0, sin(t * TAU)) ** 3;
    const pr = { pitch: 0.95 + 0.35 * bow, roll: 0.02, twist: -1.35, elbow: 1.85 - 0.45 * bow, wrist: 0.25, hand: 'flat', curl: 0.1 };
    return kneel({ root: { pitch: 0.05 + 0.08 * r + 0.32 * bow }, spine: { pitch: 0.12 + 0.07 * r + 0.38 * bow }, head: { pitch: -0.15 + 0.4 * bow, roll: 0.05 },
      armL: pr, armR: { ...pr, elbow: pr.elbow + 0.05 }, breath: (r + 1) / 2 }, c);
  }, face: t => ({ expr: 'hn_sob', mouth: 0.2 + 0.3 * abs(sin(t * PI * 8)) }) };

  const RIT_UP = { root: { pitch: 0.05 }, spine: { pitch: -0.15 }, head: { pitch: -0.4 }, ...both({ pitch: 2.75, roll: 0.38, twist: 0.3, elbow: 0.2, hand: 'open', spread: 0.4 }) };
  A.hn_ritual = { frames: 32, fps: 8, loop: true, ik: true, phase: true, pose: (t, c) => keysK(t, [
    [0, RIT_UP],
    [0.3, { root: { pitch: 0.0, roll: 0.06 }, spine: { pitch: -0.2, roll: 0.08 }, head: { pitch: -0.45, roll: 0.1 }, ...both({ pitch: 2.9, roll: 0.45, twist: 0.3, elbow: 0.15, hand: 'open', spread: 0.5 }) }, 'inOut'],
    [0.55, { root: { pitch: 0.55 }, spine: { pitch: 0.75 }, head: { pitch: 0.2 }, ...both({ pitch: 1.65, roll: 0.25, twist: 0.1, elbow: 0.1, wrist: -0.6, hand: 'flat' }) }, 'inOut'],
    [0.8, { root: { pitch: 0.58 }, spine: { pitch: 0.8 }, head: { pitch: 0.25 }, ...both({ pitch: 1.7, roll: 0.25, elbow: 0.1, wrist: -0.6, hand: 'flat' }) }, 'inOut'],
    [1, RIT_UP, 'inOut'],
  ], c), face: () => ({ expr: 'hx_blank', mouth: 0.18 }) };

  // cavar: finca a pá, alavanca e joga a terra por cima do ombro (a pá é a "arma" de haste na mão)
  const DIGF = { L: ft(0.1, 0.12), R: ft(-0.1, -0.1, -0.15) };
  const DIG0 = { root: { y: -0.05, pitch: 0.2 }, spine: { pitch: 0.35 }, head: { pitch: 0.4 }, feet: DIGF, armR: { pitch: 0.95, roll: 0.15, twist: -0.3, elbow: 0.6, hand: 'grip' }, armL: { pitch: 1.1, roll: 0.0, twist: -0.6, elbow: 0.85, hand: 'grip' } };
  A.hn_dig = { frames: 24, fps: 10, loop: true, ik: true, phase: true, hit: [0.3], pose: (t, c) => keysS(t, [
    [0, DIG0],
    [0.3, { root: { y: -0.12, pitch: 0.45 }, spine: { pitch: 0.6 }, head: { pitch: 0.45 }, feet: DIGF, armR: { pitch: 0.55, roll: 0.15, elbow: 0.3, hand: 'grip' }, armL: { pitch: 0.78, twist: -0.6, elbow: 0.45, hand: 'grip' } }, 'in'],
    [0.55, { root: { y: -0.08, pitch: 0.3, yaw: -0.15 }, spine: { pitch: 0.4, yaw: -0.2 }, head: { pitch: 0.3 }, feet: DIGF, armR: { pitch: 0.7, roll: 0.2, elbow: 0.9, hand: 'grip' }, armL: { pitch: 1.0, twist: -0.6, elbow: 1.1, hand: 'grip' } }, 'inOut'],
    [0.75, { root: { y: -0.02, pitch: 0.05, yaw: 0.45 }, spine: { pitch: -0.05, yaw: 0.5, roll: 0.1 }, head: { pitch: 0.0, yaw: 0.3 }, feet: DIGF, armR: { pitch: 1.6, roll: 0.5, elbow: 0.5, hand: 'grip' }, armL: { pitch: 1.9, roll: 0.2, twist: -0.6, elbow: 0.6, hand: 'grip' } }, 'out'],
    [1, DIG0, 'inOut'],
  ], c, DIGF), face: t => ({ expr: 'tired', mouth: 0.15, blink: blinkAt(t, [0.4]) }) };

  // massagem cardíaca num corpo: 6 compressões, depois recua e cobre o rosto (de novo, e de novo…)
  const PRESS = { pitch: 1.35, roll: 0.05, twist: -0.2, elbow: 0.1, wrist: -0.9, hand: 'flat' };
  const FACE = { pitch: 1.05, roll: 0.08, twist: -1.15, elbow: 2.45, wrist: 0.25, hand: 'open', curl: 0.2 };
  A.hn_cpr = { frames: 32, fps: 12, loop: true, ik: true, hit: [0.06, 0.18, 0.3, 0.42, 0.54, 0.66], pose: (t, c) => {
    const comp = t < 0.72;
    const k = comp ? Math.max(0, sin(t / 0.72 * TAU * 6)) : 0;
    const back = comp ? 0 : sin((t - 0.72) / 0.28 * PI);
    const armL = mixArm({ ...PRESS, elbow: 0.08 + 0.15 * (1 - k) }, FACE, back), armR = mixArm({ ...PRESS, elbow: 0.08 + 0.15 * (1 - k) }, { ...FACE, elbow: 2.35 }, back);
    return kneel({ root: { pitch: 0.5 - 0.06 * k - 0.38 * back, y: -0.28 - 0.03 * k }, spine: { pitch: 0.55 + 0.12 * k - 0.35 * back }, head: { pitch: 0.5 + 0.15 * back, roll: 0.12 * back }, armL, armR }, c);
  }, face: t => ({ expr: t < 0.72 ? 'hn_strain' : 'hn_sob', mouth: t < 0.72 ? 0.3 : 0.55 }) };

  A.hn_cradle = { frames: 24, fps: 6, loop: true, seat: 'floor', seatH: 0.13, phase: true, pose: t => {
    const r = sin(t * TAU);
    const cr = { pitch: 0.55, roll: 0.05, twist: -1.35, elbow: 1.55, wrist: 0.1, hand: 'relax', curl: 0.4 };
    return floor({ root: { roll: 0.08 * r, pitch: 0.05 }, spine: { pitch: 0.25, roll: 0.06 * r }, head: { pitch: 0.45, roll: 0.22 + 0.05 * r, yaw: 0.1 },
      legL: { pitch: 1.5, roll: -0.38, knee: 2.6, foot: 0.25, out: 0.4 }, legR: { pitch: 1.3, roll: -0.12, knee: 2.7, foot: 0.3, out: 0.5 },
      armL: cr, armR: { ...cr, pitch: 0.65, elbow: 1.45 }, breath: (r + 1) / 2 });
  }, face: t => ({ expr: 'hn_mad', mouth: 0.08 + 0.08 * abs(sin(t * TAU * 2)) }) };

  const HUG = { armL: { pitch: 0.5, roll: 0.3, twist: -1.35, elbow: 2.1, wrist: 0.1, hand: 'claw', curl: 0.6 }, armR: { pitch: 0.42, roll: 0.26, twist: -1.3, elbow: 2.0, wrist: 0.1, hand: 'claw', curl: 0.6 } };
  A.hn_shiver = { frames: 12, fps: 12, loop: true, ik: true, phase: true, pose: (t, c) => {
    const tr = sin(t * TAU * 6), s = sin(t * TAU);
    return stand({ root: { x: 0.006 * tr, y: -0.02, pitch: 0.06 }, spine: { pitch: 0.2 + 0.01 * tr, roll: 0.02 * tr }, head: { pitch: 0.32, roll: 0.06 * s, yaw: 0.04 * tr },
      armL: { ...HUG.armL, shrug: 0.5 + 0.1 * tr }, armR: { ...HUG.armR, shrug: 0.5 - 0.1 * tr }, feet: { L: ft(0.045, 0.01), R: ft(-0.045, 0.0) } }, c);
  }, face: t => ({ expr: 'scared', mouth: 0.1 + 0.08 * abs(sin(t * TAU * 6)) }) };

  // encolhido (escondido): de cócoras, braços por cima da cabeça, tremendo
  A.hn_cower = { frames: 12, fps: 12, loop: true, ik: true, phase: true, pose: (t, c) => {
    // W4 (14): tremor x2,5, respiração no tronco e uma olhada para cima entre t 0,4 e 0,6 (antes quase congelado)
    const tr = sin(t * TAU * 6), br = sin(t * TAU), g = t > 0.4 && t < 0.6 ? sin(PI * (t - 0.4) / 0.2) : 0;
    const ov = { pitch: 1.55, roll: 0.75, twist: 1.2, elbow: 2.2, wrist: 0.2, hand: 'claw', curl: 0.5 };
    return fin(merge(SB, { root: { y: -0.42, pitch: 0.35, z: -0.03, x: 0.0125 * tr }, spine: { pitch: 0.45 + 0.025 * tr + 0.04 * br }, head: { pitch: 0.55 - 0.32 * g, yaw: 0.14 * g, roll: 0.03 * g },
      feet: { L: ft(0.1, 0.03, 0, 0), R: ft(-0.1, 0.03, 0, 0) }, legL: { out: 0.5 }, legR: { out: 0.45 }, armL: ov, armR: { ...ov, roll: 0.7 } }), c);
  }, face: () => ({ expr: 'hn_terror', mouth: 0.3 }) };

  // conversa sombria (falam baixo, um chora, outro olha para o nada)
  A.hn_whisper = { frames: 16, fps: 10, loop: true, ik: true, talk: true, pose: (t, c) => {
    const s = sin(t * TAU);
    // W4 (14): variação sutil (antes totalmente parado): respiração no tronco, cabeça balançando de leve ao sussurrar
    return stand({ spine: { pitch: 0.18 + 0.02 * s }, head: { pitch: 0.12 + 0.025 * sin(t * TAU * 2), yaw: 0.2 + 0.05 * sin(t * TAU + 1), roll: -0.1 + 0.03 * s }, root: { z: 0.02, x: 0.004 * s },
      armR: { pitch: 0.7 + 0.03 * sin(t * TAU * 2), roll: 0.15, twist: -0.9, elbow: 2.2 + 0.05 * s, wrist: 0.3, hand: 'open', curl: 0.3 }, armL: HUG.armL }, c);
  }, face: t => ({ expr: 'scared', mouth: 0.05 + 0.15 * abs(sin(t * PI * 10)) }) };
  A.hn_listen_void = { frames: 16, fps: 8, loop: true, ik: true, talk: true, pose: (t, c) => {
    // W4 (14): balanço lento, cabeça inclinando de leve e um tique de cabeça perto de t 0,64 (fps 4 -> 8)
    const w = sin(t * TAU), g = t > 0.58 && t < 0.7 ? sin(PI * (t - 0.58) / 0.12) : 0;
    return stand({ root: { x: 0.006 * w }, head: { pitch: 0.28 + 0.05 * g, roll: 0.25 + 0.05 * sin(t * TAU + 1) - 0.1 * g, yaw: 0.12 * g }, spine: { pitch: 0.1 }, armL: { pitch: 0.02, roll: 0.07, elbow: 0.1, hand: 'relax' }, armR: { pitch: 0.02, roll: 0.07, elbow: 0.1, hand: 'relax' } }, c);
  }, face: () => ({ expr: 'hn_void' }) };
  A.hn_cry_stand = { frames: 16, fps: 8, loop: true, ik: true, talk: true, pose: (t, c) => {
    const sob = Math.max(0, sin(t * TAU * 3)) ** 2;
    return stand({ spine: { pitch: 0.2 + 0.04 * sob }, head: { pitch: 0.45 + 0.05 * sob },
      armL: { ...FACE, shrug: 0.4 * sob }, armR: { ...FACE, elbow: 2.35, shrug: 0.4 * sob } }, c);
  }, face: () => ({ expr: 'hn_sob', mouth: 0.4 }) };

  // ------------------------------------------------------------------ cenas em loop (2 participantes)
  // esfaquear quem está no chão: de joelhos ao lado, faca no alto → crava (2 por ciclo: t ≈ 0,27 e 0,77)
  const KUP = { pitch: 2.65, roll: 0.22, twist: 0.2, elbow: 1.15, wrist: 0.3, hand: 'fist', curl: 0.9 };
  const KDN = { pitch: 0.95, roll: 0.1, twist: 0.1, elbow: 0.12, wrist: -0.35, hand: 'fist', curl: 0.9 };
  const HOLD = { pitch: 1.2, roll: 0.12, twist: -0.2, elbow: 0.25, wrist: -0.75, hand: 'flat' };
  const SUP = { root: { pitch: 0.12 }, spine: { pitch: 0.18 }, head: { pitch: 0.3 }, armR: KUP, armL: HOLD };
  const SDN = { root: { pitch: 0.45 }, spine: { pitch: 0.62 }, head: { pitch: 0.55 }, armR: KDN, armL: { ...HOLD, elbow: 0.4 } };
  A.hs_stab = { frames: 20, fps: 11, loop: true, ik: true, hit: [0.27, 0.77], pose: (t, c) => keysK(t, [
    [0, SUP], [0.25, SDN, 'in'], [0.36, SDN], [0.5, SUP, 'inOut'], [0.75, SDN, 'in'], [0.86, SDN], [1, SUP, 'inOut'],
  ], c), face: t => ({ expr: 'hn_feral', mouth: 0.3 + 0.4 * (jolt(t, 0.27) + jolt(t, 0.77)) }) };
  A.hs_stabbed = { frames: 20, fps: 11, loop: true, lying: true, freeLie: true, pose: t => {
    const j = Math.min(1, jolt(t, 0.27) + jolt(t, 0.77)), s = sin(t * TAU);
    return P({ ...LIE, root: { roll: 0.06 * j }, spine: { pitch: -0.18 * j, roll: 0.05 * s }, head: { pitch: 0.1 - 0.4 * j, yaw: 0.3 + 0.18 * s, roll: 0.1 },
      armL: { pitch: 1.15 + 0.6 * j, roll: 0.35, elbow: 1.2 - 0.45 * j, twist: 0.3, hand: 'claw', curl: 0.5 },
      armR: { pitch: 0.45 + 0.85 * j, roll: 0.6, elbow: 0.8, twist: 0.2, hand: 'open', spread: 0.5 },
      legL: { pitch: 0.3 + 0.45 * j, knee: 0.7 + 0.5 * j, roll: 0.1 }, legR: { pitch: 0.12, knee: 0.3 + 0.35 * j, roll: 0.16 } });
  }, face: t => ({ expr: 'hn_terror', mouth: 0.55 + 0.45 * Math.min(1, jolt(t, 0.27) + jolt(t, 0.77)) }) };

  // estrangular: atrás da vítima ajoelhada, as duas mãos no pescoço, sacudindo
  A.hs_strangle = { frames: 16, fps: 10, loop: true, ik: true, pose: (t, c) => {
    const s = sin(t * TAU * 2), w = sin(t * TAU);
    const g = { pitch: 0.95 + 0.06 * s, roll: 0.05, twist: -0.5, elbow: 0.75 + 0.08 * s, wrist: -0.2, hand: 'grip', curl: 0.8 };
    return stand({ root: { pitch: 0.12, x: 0.015 * w }, spine: { pitch: 0.32 + 0.04 * s, roll: 0.04 * w }, head: { pitch: 0.25, roll: -0.08 },
      armL: { ...g, roll: 0.0 }, armR: { ...g, roll: 0.02 }, feet: { L: ft(0.1, 0.1), R: ft(-0.1, -0.14, -0.15) } }, c);
  }, face: () => ({ expr: 'hn_strain', mouth: 0.25 }) };
  A.hs_choked = { frames: 16, fps: 10, loop: true, ik: true, pose: (t, c) => {
    const s = sin(t * TAU * 2), k = twitch(t, 6, 5);
    const neck = { pitch: 0.85, roll: 0.35, twist: -1.0, elbow: 2.35, wrist: 0.2, hand: 'claw', curl: 0.6 };
    return kneel({ root: { pitch: -0.12 + 0.05 * s, roll: 0.06 * k }, spine: { pitch: -0.15 + 0.06 * s, roll: 0.06 * k }, head: { pitch: -0.55 + 0.08 * s, yaw: 0.2 * k, roll: 0.15 * k },
      armL: { ...neck, elbow: 2.35 + 0.08 * s }, armR: { pitch: 0.6 + 0.6 * abs(k), roll: 0.6, twist: 0.3, elbow: 0.7, hand: 'open', spread: 0.6 } }, c);
  }, face: t => ({ expr: 'hn_choke', mouth: 0.5 + 0.3 * abs(sin(t * TAU * 3)) }) };

  // devorar um corpo: agachado sobre ele, mergulha a cabeça, arranca e mastiga
  const FEED0 = { root: { y: -0.12, pitch: 0.55 }, spine: { pitch: 0.7 }, head: { pitch: -0.1 },
    armL: { pitch: 1.35, roll: 0.25, twist: -0.2, elbow: 0.6, wrist: -0.5, hand: 'claw', curl: 0.6 }, armR: { pitch: 1.3, roll: 0.2, twist: -0.2, elbow: 0.7, wrist: -0.5, hand: 'claw', curl: 0.6 } };
  A.hs_feed = { frames: 24, fps: 10, loop: true, ik: true, hit: [0.4], pose: (t, c) => keysK(t, [
    [0, FEED0],
    [0.3, { ...FEED0, root: { y: -0.16, pitch: 0.85 }, spine: { pitch: 0.95 }, head: { pitch: 0.55 } }, 'in'],
    [0.42, { ...FEED0, root: { y: -0.1, pitch: 0.4 }, spine: { pitch: 0.45, yaw: 0.25 }, head: { pitch: -0.35, yaw: 0.4, roll: 0.3 }, armR: { pitch: 1.0, roll: 0.3, elbow: 1.4, hand: 'claw', curl: 0.8 } }, 'out'],
    [0.5, { ...FEED0, root: { y: -0.1, pitch: 0.4 }, spine: { pitch: 0.45, yaw: -0.2 }, head: { pitch: -0.3, yaw: -0.35, roll: -0.25 } }, 'inOut'],
    [0.6, { ...FEED0, root: { y: -0.1, pitch: 0.42 }, spine: { pitch: 0.5, yaw: 0.15 }, head: { pitch: -0.2, yaw: 0.2 } }, 'inOut'],
    [1, FEED0, 'inOut'],
  ], c), face: t => ({ expr: 'hn_feral', mouth: 0.4 + 0.5 * abs(sin(t * TAU * 5)) }) };

  // erguer pelo pescoço: braço esticado para a frente e para cima, apertando (a vítima sobe no complemento)
  A.hs_lift = { frames: 16, fps: 8, loop: true, ik: true, pose: (t, c) => {
    const s = sin(t * TAU * 2);
    return stand({ root: { pitch: -0.04 }, spine: { pitch: -0.08 + 0.02 * s }, head: { pitch: -0.25 },
      armR: { pitch: 1.95 + 0.05 * s, roll: 0.12, twist: -0.4, elbow: 0.3, wrist: -0.3, hand: 'grip', curl: 0.85 },
      armL: { pitch: 0.3, roll: 0.25, elbow: 0.5, hand: 'claw', curl: 0.5 }, feet: { L: ft(0.1, 0.1), R: ft(-0.1, -0.14, -0.15) } }, c);
  }, face: () => ({ expr: 'hn_feral', mouth: 0.35 }) };
  A.hs_lifted = { frames: 16, fps: 10, loop: true, pose: t => {
    const a = sin(t * TAU * 2), b = sin(t * TAU * 2 + 1.7);
    return P({ ground: false, spine: { pitch: -0.1 }, head: { pitch: -0.5, roll: 0.12 * a },
      armL: { pitch: 1.65, roll: 0.15, twist: -0.9, elbow: 1.6, wrist: 0.2, hand: 'claw', curl: 0.6 }, armR: { pitch: 1.55, roll: 0.25, twist: -0.8, elbow: 1.5 + 0.1 * a, hand: 'claw', curl: 0.6 },
      legL: { pitch: 0.25 + 0.35 * a, knee: 0.4 + 0.35 * abs(a), foot: 0.6 }, legR: { pitch: 0.2 + 0.35 * b, knee: 0.35 + 0.35 * abs(b), foot: 0.6 } });
  }, face: t => ({ expr: 'hn_choke', mouth: 0.55 + 0.3 * abs(sin(t * TAU * 3)) }) };

  // decapitação: ameaça (arma erguida, balançando) × ajoelhado tremendo; golpe; depois retalha o corpo no chão
  A.hs_menace = { frames: 24, fps: 8, loop: true, ik: true, pose: (t, c) => {
    const s = sin(t * TAU);
    return stand({ spine: { pitch: -0.05 + 0.03 * s }, head: { pitch: 0.25 },
      armR: { pitch: 2.4 + 0.12 * s, roll: 0.3, twist: 0.3, elbow: 0.9, wrist: 0.2, hand: 'grip', curl: 0.9 }, armL: { pitch: 0.5, roll: 0.3, elbow: 0.6, hand: 'claw' }, feet: { L: ft(0.1, 0.12), R: ft(-0.1, -0.14, -0.15) } }, c);
  }, face: () => ({ expr: 'hn_feral', mouth: 0.3 }) };
  A.hs_execute = { frames: 12, fps: 10, loop: true, ik: true, phase: true, pose: (t, c) => {
    const tr = sin(t * TAU * 3);
    return kneel({ root: { pitch: 0.12, x: 0.006 * tr }, spine: { pitch: 0.35 + 0.01 * tr }, head: { pitch: 0.55, roll: 0.05 * tr },
      armL: { pitch: -0.45, roll: 0.15, twist: 0.6, elbow: 1.2, hand: 'fist' }, armR: { pitch: -0.45, roll: 0.15, twist: 0.6, elbow: 1.2, hand: 'fist' } }, c);
  }, face: t => ({ expr: 'hn_sob', mouth: 0.2 + 0.2 * abs(sin(t * TAU * 3)) }) };
  const CH_UP = { spine: { pitch: -0.12 }, head: { pitch: 0.1 }, armR: { pitch: 2.9, roll: 0.25, twist: 0.3, elbow: 1.0, wrist: 0.3, hand: 'grip', curl: 0.9 }, armL: { pitch: 2.6, roll: 0.3, elbow: 1.1, hand: 'grip', curl: 0.9 } };
  const CH_DN = { root: { pitch: 0.3, y: -0.06 }, spine: { pitch: 0.6 }, head: { pitch: 0.4 }, armR: { pitch: 0.95, roll: 0.1, twist: 0.1, elbow: 0.15, wrist: -0.4, hand: 'grip', curl: 0.9 }, armL: { pitch: 1.0, roll: 0.1, elbow: 0.2, hand: 'grip', curl: 0.9 } };
  const CHF = { L: ft(0.11, 0.14), R: ft(-0.11, -0.16, -0.15) };
  A.hs_chop = { frames: 20, fps: 11, loop: true, ik: true, hit: [0.42], pose: (t, c) => keysS(t, [
    [0, CH_UP], [0.3, CH_UP], [0.42, CH_DN, 'in'], [0.55, CH_DN], [1, CH_UP, 'inOut'],
  ], c, CHF), face: t => ({ expr: 'hn_feral', mouth: t > 0.38 && t < 0.6 ? 0.8 : 0.3 }) };

  // briga de monstros: lado A ataca em t≈0,25 enquanto B recua; em t≈0,75 é o contrário
  const BR_IDLE = { root: { y: -0.08, pitch: 0.2 }, spine: { pitch: 0.3 }, head: { pitch: 0.05 }, armL: { pitch: 1.0, roll: 0.35, elbow: 1.0, hand: 'claw', curl: 0.5 }, armR: { pitch: 1.1, roll: 0.3, elbow: 0.9, hand: 'claw', curl: 0.5 } };
  const BR_HIT = { root: { y: -0.1, pitch: 0.45, z: 0.12 }, spine: { pitch: 0.55, yaw: -0.3 }, head: { pitch: -0.1 }, armR: { pitch: 1.6, roll: 0.15, twist: -0.3, elbow: 0.1, wrist: -0.3, hand: 'claw', curl: 0.4 }, armL: { pitch: 0.6, roll: 0.4, elbow: 1.2, hand: 'claw' } };
  const BR_REC = { root: { y: -0.05, pitch: -0.2, z: -0.1 }, spine: { pitch: -0.25, roll: 0.15 }, head: { pitch: -0.35, roll: 0.25 }, armL: { pitch: 1.4, roll: 0.6, elbow: 1.6, hand: 'open' }, armR: { pitch: 0.8, roll: 0.8, elbow: 0.6, hand: 'open', spread: 0.6 } };
  const BRF = { L: ft(0.12, 0.12), R: ft(-0.12, -0.16, -0.2) };
  A.hs_brawl_a = { frames: 20, fps: 10, loop: true, ik: true, hit: [0.25], pose: (t, c) => keysS(t, [[0, BR_IDLE], [0.18, { ...BR_IDLE, root: { y: -0.12, pitch: 0.1, z: -0.06 } }, 'inOut'], [0.27, BR_HIT, 'in'], [0.42, BR_IDLE, 'out'], [0.7, BR_IDLE], [0.78, BR_REC, 'out'], [1, BR_IDLE, 'inOut']], c, BRF), face: t => ({ expr: t > 0.7 && t < 0.95 ? 'pain' : 'hn_feral', mouth: 0.5 }) };
  A.hs_brawl_b = { frames: 20, fps: 10, loop: true, ik: true, hit: [0.75], pose: (t, c) => keysS(t, [[0, BR_IDLE], [0.2, BR_IDLE], [0.28, BR_REC, 'out'], [0.5, BR_IDLE, 'inOut'], [0.68, { ...BR_IDLE, root: { y: -0.12, pitch: 0.1, z: -0.06 } }, 'inOut'], [0.77, BR_HIT, 'in'], [0.92, BR_IDLE, 'out'], [1, BR_IDLE]], c, BRF), face: t => ({ expr: t > 0.2 && t < 0.45 ? 'pain' : 'hn_feral', mouth: 0.5 }) };

  // ------------------------------------------------------------------ corpos pendurados (1 quadro: o balanço é físico)
  const LIMP = { pitch: 0.06, roll: 0.12, twist: 0.25, elbow: 0.18, wrist: 0.15, hand: 'open', curl: 0.4, spread: 0.1 };
  A.hc_hang = { frames: 1, fps: 1, loop: true, pose: () => P({ ground: false, root: { roll: 0.03 }, spine: { pitch: 0.04, roll: 0.05 }, head: { pitch: 0.55, roll: 0.62, yaw: 0.15 },
    armL: { ...LIMP, roll: 0.14 }, armR: { ...LIMP, roll: 0.1, elbow: 0.25 }, legL: { pitch: 0.05, roll: 0.02, knee: 0.12, foot: 0.75 }, legR: { pitch: -0.03, roll: 0.02, knee: 0.18, foot: 0.8 } }), face: () => ({ expr: 'dead', mouth: 0.35 }) };
  // pelos pés (o plano é virado de cabeça para baixo): braços "para cima" = pendurados; uma perna dobrada
  A.hc_hang_feet = { frames: 1, fps: 1, loop: true, pose: () => P({ ground: false, spine: { pitch: -0.04 }, head: { pitch: -0.45, roll: 0.2 },
    armL: { pitch: 2.95, roll: 0.18, twist: 0.2, elbow: 0.12, wrist: 0.1, hand: 'open', curl: 0.35 }, armR: { pitch: 2.9, roll: 0.24, twist: 0.25, elbow: 0.2, wrist: 0.1, hand: 'open', curl: 0.35 },
    legL: { pitch: 0.0, roll: 0.0, knee: 0.04, foot: -0.4 }, legR: { pitch: 0.55, roll: 0.25, knee: 1.25, foot: 0.2 } }), face: () => ({ expr: 'dead', mouth: 0.4 }) };
}
