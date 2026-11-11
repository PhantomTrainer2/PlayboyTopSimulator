// V7 (Z, item 45) — guerra genérica: soldados atirando em atividade parada (três disparos por ciclo, com recuo
// curto a cada tiro) e recarregando o fuzil de plasma (mão esquerda vai ao quadril e volta). Mesmo formato de
// activityAnims.js (K = helpers de anims.js); registrado por anims.js. Sem partículas nem luz aqui: o tiro em si é o VFX
// de combate (tracer e muzzle de fx).
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos, exp = Math.exp;
export function warAnims(A, K) {
  const { merge, fin, ft, SB, blinkAt } = K;
  const STAND_W = { L: ft(0.064, 0.03), R: ft(-0.05, -0.012) };
  const stand = (o, c) => fin(merge(SB, { feet: STAND_W, ...o }), c);
  // fuzil na altura do peito: dois braços, coronha no ombro direito
  const AIM = { armR: { pitch: 1.0, roll: 0.45, elbow: 1.05, twist: -0.2, hand: 'grip' }, armL: { pitch: 1.35, roll: -0.25, elbow: 0.45, twist: -0.5, hand: 'grip' }, head: { pitch: 0.12, roll: 0.12 } };
  // atirando em loop: três disparos por ciclo (o pico do recuo cai no meio do ciclo, então a volta é contínua)
  A.war_fire = { frames: 36, fps: 12, loop: true, ik: true, pose: (t, c) => {
    const k = exp(-(((t * 3) + 0.5) % 1) * 9), sway = 0.02 * sin(t * TAU);
    return stand({ spine: { pitch: -0.08 * k + sway, yaw: sway }, head: { pitch: 0.12 + 0.03 * k, roll: 0.12 },
      armR: { pitch: 1.0 + 0.14 * k, roll: 0.45, elbow: 1.05 - 0.16 * k, twist: -0.2, hand: 'grip' },
      armL: { pitch: 1.35 + 0.05 * k, roll: -0.25, elbow: 0.45, twist: -0.5, hand: 'grip' } }, c);
  }, face: t => ({ expr: 'focus', blink: blinkAt(t, [0.37, 0.81], 0.06) }) };
  // recarga: a mão esquerda solta o fuzil, pega o pente no quadril e volta; a cabeça olha para baixo
  A.war_reload = { frames: 40, fps: 8, loop: true, ik: true, pose: (t, c) => {
    const b = 0.5 - 0.5 * cos(TAU * t);
    return stand({ spine: { pitch: 0.1 * b }, head: { pitch: 0.12 + 0.35 * b, roll: 0.12 },
      armR: { ...AIM.armR, pitch: 1.0 - 0.12 * b, elbow: 1.05 + 0.2 * b },
      armL: { pitch: 1.35 - 0.7 * b, roll: -0.25 - 0.2 * b, elbow: 0.45 + 1.0 * b, twist: -0.5, hand: 'grip' } }, c);
  }, face: () => ({ expr: 'focus' }) };
}
