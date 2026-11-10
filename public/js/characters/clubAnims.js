// V7 (pacote W2e, item 38) — gente da boate que não dança: DJ mixando atrás da mesa (a cabeça balança no ritmo, uma
// mão gira o botão do mixer e a outra mexe no fader) e segurança parado de braços cruzados na porta. Mesmo contrato
// de anims.js ({ frames, fps, loop, ik, pose(t, c), face(t) }), registrado por anims.js com a mesma chamada de
// serviceAnims. Os dançarinos continuam na dança social (social.js); quem escolhe estas poses é mods/clubAnims.js.

const TAU = Math.PI * 2;
const sin = Math.sin, cos = Math.cos;

export function clubAnims(A, K) {
  const { merge, fin, ft, SB, blinkAt } = K;
  const STAND_W = { L: ft(0.064, 0.03), R: ft(-0.05, -0.012) };
  const stand = (o, c) => fin(merge(SB, { feet: STAND_W, ...o }), c);

  // DJ: a cabeça e o tronco acompanham o batimento; a mão direita gira o botão e a esquerda sobe e desce no fader
  A.club_dj = { frames: 24, fps: 12, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph), c = cos(ph);
    return stand({ root: { y: 0.004 * Math.abs(s) }, spine: { pitch: 0.14 + 0.03 * s }, head: { pitch: 0.12 + 0.07 * s, yaw: 0.1 * c }, breath: (s + 1) / 2,
      armR: { pitch: 0.95 + 0.08 * c, roll: 0.15, elbow: 1.5, twist: -0.3, wrist: 0.35 * s, hand: 'pinch', curl: 0.3 },
      armL: { pitch: 0.9 - 0.15 * s, roll: 0.2, elbow: 1.3, twist: -0.4, hand: 'relax', curl: 0.2 } });
  }, face: t => ({ expr: 'happy', blink: blinkAt(t, [0.5, 1.4], 0.06) }) };

  // segurança: parado de braços cruzados, olhando a pista; a cabeça gira devagar de um lado para o outro
  A.club_guard = { frames: 40, fps: 6, loop: true, ik: true, pose: t => {
    const ph = t * TAU;
    return stand({ spine: { pitch: 0.02 }, head: { pitch: -0.03, yaw: 0.28 * sin(ph * 0.5) }, breath: (sin(ph) + 1) / 2,
      armR: { pitch: 0.9, roll: -0.45, elbow: 1.8, twist: -0.6, hand: 'relax', curl: 0.2 },
      armL: { pitch: 0.9, roll: 0.45, elbow: 1.8, twist: 0.6, hand: 'relax', curl: 0.2 } });
  }, face: t => ({ expr: 'neutral', blink: blinkAt(t, [0.7, 2.2], 0.07) }) };
}
