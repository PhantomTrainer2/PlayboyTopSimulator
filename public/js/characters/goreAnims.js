// V5 (pacote R, pedido 82) — animações de morte por cenário para o boneco pintado e o personagem de PNG:
//  - sentado (cadeira, banco, sofá): morre sentado — tranco, cai para a frente/para o lado com a cabeça tombada e os
//    braços pendurados (dead_sit) ou com a cabeça jogada para trás (dead_sit_back);
//  - dentro do veículo: motorista caído sobre o volante (dead_drive), passageiro tombado no banco (dead_seat);
//  - de bruços (dead_prone, vista de costas) e boiando na água (dead_water).
// Cada animação segue o contrato de anims.js ({ frames, fps, loop, hold, seat, lying, pose(t), face(t) }).
// `prone: true` = deitado de bruços (a mídia desenha a vista de COSTAS no plano deitado).

export function goreAnims(A, K) {
  const { keys, P, SIT, DRIVE, DEAD, LIE } = K;
  const HANG = { pitch: -0.04, roll: 0.24, twist: 0.25, elbow: 0.16, wrist: 0.12, hand: 'open', curl: 0.35, spread: 0.1 };
  const legsSeat = { legL: { ...SIT.legL, roll: 0.14, out: 0.36 }, legR: { ...SIT.legR, roll: 0.11, out: 0.32, knee: 1.32 } };

  // ------------------------------------------------ sentado
  const DEAD_SIT = { ...legsSeat, root: { roll: 0.05 }, spine: { pitch: 0.36, roll: 0.13, yaw: 0.05 }, head: { pitch: 0.78, roll: 0.5, yaw: 0.22 },
    armL: { ...HANG, roll: 0.3 }, armR: { ...HANG, pitch: 0.08, roll: 0.16, elbow: 0.35 } };
  const DEAD_SIT_BACK = { ...legsSeat, spine: { pitch: -0.22, roll: -0.08 }, head: { pitch: -0.72, roll: -0.28, yaw: -0.15 },
    armL: { ...HANG, roll: 0.34, pitch: -0.12 }, armR: { ...HANG, roll: 0.3, pitch: -0.1 } };
  A.dead_sit = { frames: 1, fps: 1, loop: true, seat: 'hip', chair: true, pose: () => P(DEAD_SIT), face: () => ({ expr: 'dead' }) };
  A.dead_sit_back = { frames: 1, fps: 1, loop: true, seat: 'hip', chair: true, pose: () => P(DEAD_SIT_BACK), face: () => ({ expr: 'dead', mouth: 0.4 }) };
  A.death_sit = { frames: 12, fps: 12, loop: false, hold: true, seat: 'hip', chair: true, pose: t => keys(t, [
    [0, SIT],
    [0.18, { ...SIT, spine: { pitch: -0.24 }, head: { pitch: -0.5, roll: 0.1 }, armL: { ...SIT.armL, pitch: 0.4, elbow: 1.6, hand: 'open' }, armR: { ...SIT.armR, pitch: 0.55, elbow: 1.5, hand: 'claw' } }, 'out'],
    [0.42, { ...SIT, spine: { pitch: -0.1, roll: -0.08 }, head: { pitch: -0.2, roll: -0.2 }, armL: { ...SIT.armL, pitch: 0.2, elbow: 0.9, hand: 'open' }, armR: { ...SIT.armR, pitch: 0.25, elbow: 0.8, hand: 'open' } }, 'inOut'],
    [1, DEAD_SIT, 'in'],
  ]), face: t => ({ expr: t < 0.5 ? 'pain' : 'dead' }) };

  // ------------------------------------------------ veículo
  const DEAD_DRIVE = { ...DRIVE, spine: { pitch: 0.74, roll: 0.07 }, head: { pitch: 0.42, roll: 0.46, yaw: 0.28 },
    armL: { pitch: 0.62, roll: 0.3, elbow: 1.25, twist: -0.1, wrist: -0.3, hand: 'open', curl: 0.3 }, armR: { ...HANG, pitch: 0.12, roll: 0.14, elbow: 0.3 }, ground: false };
  const DEAD_SEAT = { ...DRIVE, spine: { pitch: 0.18, roll: 0.3 }, head: { pitch: 0.55, roll: 0.62, yaw: 0.3 },
    armL: { ...HANG, roll: 0.18 }, armR: { ...HANG, pitch: 0.1, roll: 0.1, elbow: 0.5 }, ground: false };
  A.dead_drive = { frames: 1, fps: 1, loop: true, seat: 'hip', pose: () => P(DEAD_DRIVE), face: () => ({ expr: 'dead' }) };
  A.dead_seat = { frames: 1, fps: 1, loop: true, seat: 'hip', pose: () => P(DEAD_SEAT), face: () => ({ expr: 'dead' }) };
  A.death_drive = { frames: 12, fps: 12, loop: false, hold: true, seat: 'hip', pose: t => keys(t, [
    [0, DRIVE],
    [0.2, { ...DRIVE, spine: { pitch: -0.32 }, head: { pitch: -0.55, roll: 0.12 }, armL: { ...DRIVE.armL, pitch: 0.75, elbow: 1.2, hand: 'open' }, armR: { ...DRIVE.armR, pitch: 0.7, elbow: 1.1, hand: 'claw' } }, 'out'],
    [0.45, { ...DRIVE, spine: { pitch: 0.1 }, head: { pitch: 0.1, roll: 0.3 }, armL: { ...DRIVE.armL, hand: 'open' }, armR: { ...DRIVE.armR, pitch: 0.3, elbow: 0.8, hand: 'open' } }, 'inOut'],
    [1, DEAD_DRIVE, 'in'],
  ]), face: t => ({ expr: t < 0.5 ? 'pain' : 'dead' }) };
  A.death_seat = { frames: 12, fps: 12, loop: false, hold: true, seat: 'hip', pose: t => keys(t, [
    [0, DRIVE],
    [0.22, { ...DRIVE, spine: { pitch: -0.28 }, head: { pitch: -0.5 }, armL: { ...HANG, pitch: 0.6, elbow: 1.4 }, armR: { ...HANG, pitch: 0.7, elbow: 1.3, hand: 'claw' } }, 'out'],
    [1, DEAD_SEAT, 'in'],
  ]), face: t => ({ expr: t < 0.5 ? 'pain' : 'dead' }) };

  // ------------------------------------------------ deitado de bruços / na água (vista de costas)
  const PRONE = { ...LIE, head: { yaw: 0.95, roll: 0.15, pitch: 0.05 }, spine: { roll: 0.05 },
    armL: { pitch: 2.55, roll: 0.35, elbow: 0.55, twist: 0.4, hand: 'open', curl: 0.3 }, armR: { pitch: 0.12, roll: 0.28, elbow: 0.3, hand: 'open', curl: 0.4 },
    legL: { roll: 0.16, knee: 0.55, pitch: 0.12 }, legR: { roll: 0.08, knee: 0.06 } };
  const FLOAT = { ...LIE, head: { pitch: 0.25, yaw: 0.3 }, armL: { pitch: 1.6, roll: 1.15, elbow: 0.4, hand: 'open', curl: 0.2 }, armR: { pitch: 1.5, roll: 1.2, elbow: 0.5, hand: 'open', curl: 0.25 },
    legL: { roll: 0.28, knee: 0.3, pitch: 0.1 }, legR: { roll: 0.24, knee: 0.4, pitch: 0.06 } };
  A.dead_prone = { frames: 1, fps: 1, loop: true, lying: true, prone: true, pose: () => P(PRONE), face: () => ({ expr: 'dead' }) };
  A.dead_water = { frames: 12, fps: 3, loop: true, lying: true, prone: true, pose: t => { const s = Math.sin(t * Math.PI * 2); return P({ ...FLOAT, armL: { ...FLOAT.armL, roll: 1.15 + 0.06 * s }, armR: { ...FLOAT.armR, roll: 1.2 - 0.06 * s }, hairSwing: 0.3 * s }); }, face: () => ({ expr: 'dead' }) };
  // de costas (já existe 'dead'); variação com os braços abertos para a cena não ficar repetida
  // V6 (15): rendido (desarmado) — de joelhos, mãos para o alto, cabeça baixa, tremendo um pouco. Fica até andar.
  const { merge, fin, ft, SB } = K;
  if (merge && fin && ft && SB) {
    A.surrender = { frames: 24, fps: 8, loop: true, ik: true, phase: true, pose: (t, c) => {
      const s = Math.sin(t * Math.PI * 2), tr = Math.sin(t * Math.PI * 2 * 7) * 0.012;
      const up = { pitch: 0.3, roll: 1.45, twist: 1.5, elbow: 1.5 + 0.06 * s, wrist: -0.15, hand: 'open', curl: 0.1, spread: 0.35 };
      return fin(merge(SB, { root: { y: -0.3, pitch: 0.02, z: -0.03, roll: tr }, spine: { pitch: 0.1 + 0.015 * s }, head: { pitch: 0.32 + 0.03 * s, yaw: 0.12 * Math.sin(t * Math.PI * 2 * 0.5) },
        feet: { L: ft(0.08, -0.22, -1.25, 0.0, 1.0), R: ft(-0.08, -0.24, -1.25, 0.0, 1.0) }, clampRoot: false,
        armL: up, armR: { ...up, elbow: 1.5 - 0.06 * s }, breath: (s + 1) / 2 }), c);
    }, face: t => ({ expr: 'sad', blink: t > 0.3 && t < 0.36 ? 1 : 0 }) };
  }
  A.dead_sprawl = { frames: 1, fps: 1, loop: true, lying: true, pose: () => P({ ...DEAD, armL: { roll: 1.25, pitch: 0.4, elbow: 0.45, hand: 'open', curl: 0.25 }, armR: { roll: 1.05, pitch: 0.2, elbow: 0.6, hand: 'open', curl: 0.3 }, legR: { roll: 0.2, knee: 0.5, pitch: 0.2 } }), face: () => ({ expr: 'dead', mouth: 0.35 }) };
}
