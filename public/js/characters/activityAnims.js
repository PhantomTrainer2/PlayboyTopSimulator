// V7 (pacote V2, bloco 3) — atividades do dia a dia no Japão feudal: varrer o pátio, rezar no santuário e treinar
// espada no dojo. V7 (pacote V3, bloco 1): pescar na margem do lago, lavar roupa no tanque, bater martelo na forja e
// brincar (crianças). Mesmo formato de serviceAnims.js (K = helpers de anims.js); registrado por anims.js.
const TAU = Math.PI * 2, sin = Math.sin, cos = Math.cos;
export function activityAnims(A, K) {
  const { merge, fin, ft, SB, blinkAt } = K;
  const STAND_W = { L: ft(0.064, 0.03), R: ft(-0.05, -0.012) };
  const stand = (o, c) => fin(merge(SB, { feet: STAND_W, ...o }), c);
  // varrer: vassoura de bambu, golpes curtos para a frente e para trás
  A.act_sweep = { frames: 24, fps: 10, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU), p = Math.max(0, s);
    return stand({ spine: { pitch: 0.3 + 0.06 * p }, head: { pitch: 0.3 },
      armR: { pitch: 0.9 + 0.2 * s, roll: 0.15, elbow: 1.5 - 0.2 * p, twist: -0.3, hand: 'grip', curl: 0.5 },
      armL: { pitch: 0.7 + 0.1 * s, roll: 0.2, elbow: 1.3, twist: -0.4, hand: 'grip', curl: 0.5 } });
  }, face: () => ({ expr: 'focus' }) };
  // rezar: mãos juntas diante do peito, cabeça baixa, respiração lenta
  A.act_pray = { frames: 32, fps: 6, loop: true, ik: true, pose: t => {
    const b = 0.5 + 0.5 * sin(t * TAU);
    return stand({ spine: { pitch: 0.12 + 0.03 * b }, head: { pitch: 0.35 + 0.04 * b },
      armR: { pitch: 0.9, roll: -0.2, elbow: 1.9, twist: 0.5, hand: 'flat', curl: 0.2 },
      armL: { pitch: 0.9, roll: 0.2, elbow: 1.9, twist: -0.5, hand: 'flat', curl: 0.2 } });
  }, face: t => ({ expr: 'serene', blink: blinkAt(t, [0.5], 0.08) }) };
  // treinar espada: kata lento, golpe de cima e volta à guarda
  A.act_sword = { frames: 36, fps: 9, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph), up = Math.max(0, cos(ph));
    return stand({ spine: { pitch: 0.05 + 0.1 * up, yaw: 0.2 * s }, head: { pitch: 0.02, yaw: 0.1 * s },
      armR: { pitch: 0.4 + 1.2 * up, roll: 0.1, elbow: 1.2 - 0.6 * up, twist: -0.2, hand: 'grip', curl: 0.5 },
      armL: { pitch: 0.5 + 0.7 * up, roll: 0.3, elbow: 1.4, twist: -0.3, hand: 'grip', curl: 0.4 } });
  }, face: () => ({ expr: 'focus' }) };
  // pescar (V7 V3): vara estendida para o lago, balanço lento de lançar e recolher; olhar para a água
  A.act_fish = { frames: 40, fps: 6, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU);
    return stand({ spine: { pitch: 0.08, yaw: 0.12 * s }, head: { pitch: 0.12, yaw: 0.2 * s },
      armR: { pitch: 0.7 + 0.25 * s, roll: -0.25, elbow: 0.7, twist: 0.2, hand: 'grip', curl: 0.6 },
      armL: { pitch: 0.9 + 0.2 * s, roll: 0.3, elbow: 1.0, twist: -0.2, hand: 'grip', curl: 0.5 } });
  }, face: t => ({ expr: 'calm', blink: blinkAt(t, [0.3, 0.8], 0.08) }) };
  // lavar roupa (V7 V3): curvado sobre o tanque, esfregando com as duas mãos
  A.act_wash = { frames: 24, fps: 9, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU), p = Math.max(0, s);
    return stand({ spine: { pitch: 0.75 + 0.05 * p }, head: { pitch: 0.45 },
      armR: { pitch: 1.0 + 0.3 * s, roll: 0.2, elbow: 1.6 - 0.3 * p, twist: 0.3, hand: 'grip', curl: 0.4 },
      armL: { pitch: 1.0 - 0.3 * s, roll: 0.2, elbow: 1.6 + 0.3 * p, twist: -0.3, hand: 'grip', curl: 0.4 } });
  }, face: () => ({ expr: 'focus' }) };
  // bater martelo (V7 V3): golpe forte de cima para baixo na bigorna, volta lenta
  A.act_hammer = { frames: 30, fps: 8, loop: true, ik: true, pose: t => {
    const ph = (t * TAU) % TAU, up = ph < 2.2 ? (ph / 2.2) : 1 - (ph - 2.2) / 3.9;
    const strike = ph > 2.2 ? 1 : 0;
    return stand({ spine: { pitch: 0.18 + 0.12 * strike }, head: { pitch: 0.25 },
      armR: { pitch: 0.4 + 1.5 * (1 - strike) * up, roll: 0.1, elbow: 1.8 - 0.4 * strike, twist: -0.2, hand: 'grip', curl: 0.7 },
      armL: { pitch: 0.8, roll: 0.3, elbow: 1.4, twist: -0.3, hand: 'flat', curl: 0.3 } });
  }, face: () => ({ expr: 'focus' }) };
  // brincar (V7 V3): criança pulando e balançando os braços (cabeça e braços; sem deslocar o corpo)
  A.act_play = { frames: 20, fps: 10, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU), u = Math.max(0, s);
    return stand({ spine: { pitch: -0.05 * u }, head: { pitch: -0.1 * u, yaw: 0.2 * s },
      armR: { pitch: 0.3 + 1.6 * u, roll: 0.8, elbow: 0.3, twist: 0, hand: 'flat', curl: 0.1 },
      armL: { pitch: 0.3 + 1.6 * (1 - u), roll: -0.8, elbow: 0.3, twist: 0, hand: 'flat', curl: 0.1 } });
  }, face: () => ({ expr: 'happy' }) };
}
