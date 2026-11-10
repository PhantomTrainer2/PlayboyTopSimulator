// V5 (pacote Q1, itens 70, 76, 86) — animações do banheiro no personagem 2.5D (boneco pintado e personagem de PNG).
// Estilizadas e sem nudez (só a pose; a roupa continua no corpo):
//   pee_stand  — urinar em pé (masculino): pés afastados, mãos juntas na frente, olha para baixo e depois "assobia"
//   pee_squat  — urinar agachado (feminino, fora do vaso): agachamento fundo, mãos nos joelhos, olhando em volta
//   poo_squat  — evacuar agachado (os dois sexos, fora do vaso): agachado, fazendo força (rosto de dor) e alívio
//   vomit      — vomitando: curvado para a frente, mãos nos joelhos, ânsias
//   shower     — tomando banho: esfrega a cabeça e o corpo, rosto para cima, olhos fechados
//   plunge     — usando o desentupidor: curvado, as duas mãos no cabo, bombeando
// No vaso (sentado) vale a pose de sentar do próprio móvel. Todas em loop (duram o tempo da ação do servidor).

export function bathAnims(A, K) {
  const { merge, keys, fin, ft, SB, blinkAt, TAU } = K;
  const sin = Math.sin, abs = Math.abs;
  // agachamento fundo (pés afastados e plantados, quadril baixo, mãos nos joelhos)
  const SQUAT = {
    root: { y: -0.44, pitch: 0.08, z: -0.03 }, spine: { pitch: 0.42 }, head: { pitch: -0.42 },
    feet: { L: ft(0.15, 0.05, 0, 0), R: ft(-0.15, 0.03, 0, 0) }, legL: { out: 0.75 }, legR: { out: 0.72 },
    armL: { pitch: 0.95, roll: 0.22, twist: 0.15, elbow: 0.55, wrist: 0.1, hand: 'relax', curl: 0.4 },
    armR: { pitch: 0.92, roll: 0.24, twist: 0.15, elbow: 0.6, wrist: 0.1, hand: 'relax', curl: 0.45 },
  };
  const squat = (t, c, add) => {
    const b = sin(t * TAU);
    const p = merge(SB, merge(SQUAT, add || {}));
    p.breath = (b + 1) / 2;
    return fin(p, c);
  };
  A.pee_squat = { frames: 24, fps: 8, loop: true, ik: true, pose: (t, c) => squat(t, c, { head: { yaw: 0.35 * sin(t * TAU), pitch: -0.4 } }), face: t => ({ expr: t < 0.3 ? 'neutral' : 'serene', blink: blinkAt(t, [0.2, 0.75]) }) };
  A.poo_squat = { frames: 24, fps: 8, loop: true, ik: true, pose: (t, c) => {
    const push = t < 0.55 ? sin(t / 0.55 * Math.PI) : 0;
    const tr = push * sin(t * TAU * 9) * 0.012;
    return squat(t, c, { root: { y: -0.44 - 0.015 * push, roll: tr * 2 }, spine: { pitch: 0.42 + 0.1 * push }, head: { pitch: -0.36 + 0.12 * push }, armL: { curl: 0.4 + 0.5 * push, hand: push > 0.4 ? 'fist' : 'relax' }, armR: { curl: 0.45 + 0.5 * push, hand: push > 0.4 ? 'fist' : 'relax' } });
  }, face: t => ({ expr: t < 0.55 ? 'pain' : 'serene', blink: t > 0.15 && t < 0.5 ? 1 : blinkAt(t, [0.8]), mouth: t < 0.55 ? 0.05 : 0 }) };
  // em pé: as mãos juntas na frente (na altura do cinto), o quadril um pouco para a frente
  const HANDS = { pitch: 0.3, roll: -0.06, twist: -1.0, elbow: 0.95, wrist: 0.2, hand: 'grip', curl: 0.55 };
  A.pee_stand = { frames: 32, fps: 8, loop: true, ik: true, pose: (t, c) => {
    const look = keys(t, [
      [0, { head: { pitch: 0.32 } }], [0.35, { head: { pitch: 0.3 } }, 'inOut'],
      [0.5, { head: { pitch: -0.18, yaw: 0.3 } }, 'inOut'], [0.85, { head: { pitch: -0.2, yaw: -0.25 } }, 'inOut'], [1, { head: { pitch: 0.32 } }, 'inOut'],
    ]);
    const sway = sin(t * TAU) * 0.012;
    return fin(merge(SB, {
      root: { pitch: -0.05, x: sway, z: 0.02 }, spine: { pitch: -0.04 }, head: look.head,
      feet: { L: ft(0.11, 0.0), R: ft(-0.11, -0.01) }, armL: HANDS, armR: { ...HANDS, pitch: 0.32, elbow: 0.9 }, breath: (sin(t * TAU * 2) + 1) / 2,
    }), c);
  }, face: t => ({ expr: t > 0.45 ? 'serene' : 'neutral', blink: blinkAt(t, [0.3, 0.7]), mouth: t > 0.5 && t < 0.85 ? 0.12 : 0 }) };
  // vômito: curvado, mãos nos joelhos, ânsias (o corpo dá trancos)
  A.vomit = { frames: 24, fps: 10, loop: true, ik: true, pose: (t, c) => {
    const h = abs(sin(t * TAU * 1.5));
    return fin(merge(SB, {
      root: { y: -0.1 - 0.02 * h, pitch: 0.2, z: -0.04 }, spine: { pitch: 0.62 + 0.18 * h }, head: { pitch: -0.15 + 0.12 * h },
      feet: { L: ft(0.12, 0.05), R: ft(-0.12, -0.05) },
      armL: { pitch: 1.1, roll: 0.15, twist: 0.1, elbow: 0.25, hand: 'flat', curl: 0.3 }, armR: { pitch: 1.08, roll: 0.17, twist: 0.1, elbow: 0.28, hand: 'flat', curl: 0.3 },
      breath: h,
    }), c);
  }, face: t => ({ expr: 'disgusted', mouth: 0.25 + 0.65 * abs(sin(t * TAU * 1.5)), blink: abs(sin(t * TAU * 1.5)) > 0.8 ? 1 : 0 }) };
  // banho: uma mão esfrega a cabeça, a outra o corpo; troca no meio do ciclo; rosto para cima, olhos fechados
  A.shower = { frames: 32, fps: 10, loop: true, ik: true, pose: (t, c) => {
    const s = sin(t * TAU * 4), half = t < 0.5;
    const head = { pitch: 2.35, roll: 0.35, twist: -0.6, elbow: 2.0 + 0.25 * s, wrist: 0.3 * s, hand: 'open', curl: 0.3 };
    const body = { pitch: 0.55 + 0.18 * s, roll: 0.08, twist: -1.3, elbow: 1.75, wrist: 0.2, hand: 'flat', curl: 0.2 };
    return fin(merge(SB, {
      spine: { pitch: -0.06 }, head: { pitch: -0.38 + 0.05 * s, roll: 0.06 * s },
      feet: { L: ft(0.07, 0.02), R: ft(-0.07, -0.02) },
      armR: half ? head : body, armL: half ? body : head, breath: (s + 1) / 2, hairLift: 0, cloth: 0,
    }), c);
  }, face: t => ({ expr: 'serene', blink: 1, mouth: abs(sin(t * TAU * 2)) * 0.15 }) };
  // V6 (18): banho de banheira — sentado no fundo, encostado na cabeceira, pernas esticadas (joelhos um pouco
  // dobrados), corpo abaixo da borda; uma mão esfrega o braço/ombro do outro lado e troca no meio do ciclo; de vez
  // em quando joga água no rosto/pescoço. seat 'floor' (o quadril fica em seatH acima do fundo da banheira).
  const P = K.P;
  A.bath_tub = { frames: 32, fps: 8, loop: true, seat: 'floor', seatH: 0.06, phase: true, pose: t => {
    const s = sin(t * TAU * 4), half = t < 0.5, b = sin(t * TAU);
    // a mão que esfrega desliza pelo braço do outro lado (apoiado na borda, aberto para o lado)
    const rub = { pitch: 0.9 + 0.1 * s, roll: -0.35, twist: -1.2, elbow: 1.55 + 0.35 * s, wrist: 0.2 * s, hand: 'flat', curl: 0.2 };
    const held = { pitch: 0.35, roll: 0.95, twist: 0.2, elbow: 0.35, wrist: 0, hand: 'relax', curl: 0.3 };
    return P({
      root: { pitch: -0.62 }, spine: { pitch: -0.08 + 0.015 * b }, head: { pitch: 0.42 + 0.03 * s, roll: 0.06 * s },
      legL: { pitch: 1.1, roll: 0.06, knee: 0.42, foot: 0.25 }, legR: { pitch: 1.16, roll: 0.04, knee: 0.55, foot: 0.25 },
      armR: half ? rub : held, armL: half ? held : rub, breath: (b + 1) / 2, ground: false,
    });
  }, face: t => ({ expr: 'serene', blink: blinkAt(t, [0.2, 0.55, 0.8], 0.12), mouth: abs(sin(t * TAU * 2)) * 0.06 }) };
  // desentupidor: curvado, as duas mãos juntas no cabo, bombeando
  A.plunge = { frames: 16, fps: 12, loop: true, ik: true, pose: (t, c) => {
    const s = sin(t * TAU * 2);
    const grip = { pitch: 0.75 + 0.22 * s, roll: -0.05, twist: -0.5, elbow: 1.05 - 0.35 * s, wrist: 0.2, hand: 'grip', curl: 0.8 };
    return fin(merge(SB, {
      root: { y: -0.05 - 0.03 * s, pitch: 0.06 }, spine: { pitch: 0.32 + 0.08 * s }, head: { pitch: 0.25 },
      feet: { L: ft(0.12, 0.08), R: ft(-0.12, -0.08, -0.2) }, armL: grip, armR: { ...grip, pitch: grip.pitch + 0.1, elbow: grip.elbow + 0.15 },
    }), c);
  }, face: t => ({ expr: 'disgusted', blink: blinkAt(t, [0.5]) }) };
}
