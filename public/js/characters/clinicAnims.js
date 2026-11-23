// V7 (pacote W2j, item 30) — gente do hospital: médico examinando e auscultando, enfermeira anotando na prancheta,
// cirurgiões sobre a mesa, recepcionista digitando, faxineiro empurrando o carrinho, paciente tossindo, paciente sentado
// esperando (mão na cabeça), vendo a TV e empurrando a própria cadeira de rodas. Mesmo contrato de serviceAnims.js
// ({ frames, fps, loop, ik, seat, chair, pose(t), face(t) }), registrado por anims.js com a mesma chamada das outras camadas.
// Os clips sentados usam seat: 'hip' (postura de assento de A.sit). Escolha: mods/clinicPeople.js (cliente), pelo
// campo clinic.anim fixo do token (sorteado na criação do NPC pelo hospital); nada muda no servidor.

const TAU = Math.PI * 2, PI = Math.PI;
const sin = Math.sin, cos = Math.cos;

export function clinicAnims(A, K) {
  const { merge, fin, ft, SB, P, blinkAt, SIT } = K;
  const STAND_W = { L: ft(0.064, 0.03), R: ft(-0.05, -0.012) };
  const stand = (o, c) => fin(merge(SB, { feet: STAND_W, ...o }), c);
  const seated = o => P({ ...SIT, ...o });

  // ------------------------------------------------------------------ em pé: consultório, UTI, cirurgia, recepção
  // examinar paciente: uma mão apoiada no paciente (à frente), a outra segurando a prancheta; a cabeça acompanha
  A.clin_exam = { frames: 28, fps: 8, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU);
    return stand({ spine: { pitch: 0.2 }, head: { pitch: 0.18, yaw: 0.12 * s },
      armR: { pitch: 1.0 + 0.06 * s, roll: 0.25, elbow: 1.5, twist: -0.4, wrist: 0.1 * s, hand: 'relax', curl: 0.3 },
      armL: { pitch: 0.8 + 0.15 * s, roll: 0.3, elbow: 1.2, twist: -0.5, hand: 'pinch', curl: 0.35 } });
  }, face: t => ({ expr: 'focus', blink: blinkAt(t, [0.5], 0.05) }) };
  // auscultar: o estetoscópio no peito do paciente (mão direita sobe e desce), cabeça inclinada para ouvir
  A.clin_listen = { frames: 30, fps: 7, loop: true, ik: true, pose: t => {
    const k = Math.max(0, sin(t * TAU));
    return stand({ spine: { pitch: 0.28 }, head: { pitch: 0.3, yaw: -0.25 },
      armR: { pitch: 0.95 + 0.1 * k, roll: 0.35, elbow: 1.6 + 0.1 * k, twist: -0.5, hand: 'grip', curl: 0.5 },
      armL: { pitch: 0.7, roll: 0.25, elbow: 1.2, twist: -0.4, hand: 'relax', curl: 0.3 } });
  }, face: () => ({ expr: 'focus' }) };
  // escrever na prancheta: cabeça baixa, a mão direita risca em pequenos movimentos
  A.clin_write = { frames: 24, fps: 9, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph * 2), c = cos(ph * 2);
    return stand({ spine: { pitch: 0.2 }, head: { pitch: 0.32, yaw: 0.06 * s },
      armR: { pitch: 1.0, roll: 0.1 + 0.04 * c, elbow: 1.7, twist: -0.3, wrist: 0.25 * s, hand: 'grip', curl: 0.45 },
      armL: { pitch: 0.75, roll: 0.25, elbow: 1.3, twist: -0.4, hand: 'relax', curl: 0.4 } });
  }, face: () => ({ expr: 'focus' }) };
  // operar: mãos sobre a mesa cirúrgica, pequenos gestos de precisão (cabeça baixa, tronco inclinado)
  A.clin_operate = { frames: 30, fps: 8, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph), c = cos(ph);
    return stand({ spine: { pitch: 0.42 }, head: { pitch: 0.5, yaw: 0.08 * s },
      armR: { pitch: 1.1 + 0.05 * c, roll: 0.12 + 0.05 * s, elbow: 1.9, twist: -0.3, wrist: 0.3 * s, hand: 'grip', curl: 0.6 },
      armL: { pitch: 1.1 - 0.05 * c, roll: 0.1 - 0.05 * s, elbow: 1.9, twist: -0.3, wrist: -0.2 * s, hand: 'grip', curl: 0.55 } });
  }, face: () => ({ expr: 'focus' }) };
  // digitar na recepção/posto: mãos no teclado (balanço rápido), olhar para a tela
  A.clin_type = { frames: 24, fps: 10, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph * 2), n = Math.max(0, sin(ph));
    return stand({ spine: { pitch: 0.14 }, head: { pitch: 0.12 + 0.06 * n, yaw: 0.08 * sin(ph) },
      armR: { pitch: 0.95, roll: 0.1, elbow: 1.6, twist: -0.3, wrist: 0.2 + 0.2 * s, hand: 'relax', curl: 0.3 },
      armL: { pitch: 0.95, roll: 0.15, elbow: 1.6, twist: -0.3, wrist: 0.2 - 0.2 * s, hand: 'relax', curl: 0.3 } });
  }, face: t => ({ expr: 'focus', blink: blinkAt(t, [0.4], 0.05) }) };
  // empurrar maca ou carrinho: braços estendidos à frente, peso para frente, passos curtos
  A.clin_push = { frames: 24, fps: 8, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU), b = 0.012 * s;
    return stand({ root: { y: b }, spine: { pitch: 0.3 }, head: { pitch: 0.1 },
      armR: { pitch: 1.35, roll: 0.1, elbow: 0.25, twist: -0.2, hand: 'flat', curl: 0.2 },
      armL: { pitch: 1.35, roll: -0.1, elbow: 0.25, twist: 0.2, hand: 'flat', curl: 0.2 } });
  }, face: () => ({ expr: 'focus' }) };
  // tossir (em pé ou sentado): o tronco sacode e a mão vai à boca
  A.clin_cough = { frames: 30, fps: 10, loop: true, ik: true, pose: t => {
    const k = Math.max(0, sin(t * TAU * 2)) ** 3;
    return stand({ spine: { pitch: 0.12 + 0.2 * k }, head: { pitch: 0.2 * k }, breath: 0.5,
      armR: { pitch: 0.4 + 0.9 * k, roll: 0.4, elbow: 2.0 - 0.6 * k, twist: -0.5, hand: 'relax', curl: 0.4 },
      armL: { pitch: 0.1, roll: 0.2, elbow: 1.1, twist: -0.3, hand: 'relax', curl: 0.3 } });
  }, face: t => ({ expr: 'pain', mouth: Math.max(0, sin(t * TAU * 2)) * 0.5, blink: blinkAt(t, [0.7], 0.08) }) };

  // ------------------------------------------------------------------ sentados: sala de espera, leitos, cadeira de rodas
  // esperando: mão na cabeça, cotovelo apoiado no joelho, olhando para o chão
  A.clin_wait = { frames: 36, fps: 5, loop: true, seat: 'hip', chair: true, pose: t => {
    const s = sin(t * TAU);
    return seated({ spine: { pitch: 0.18 }, head: { pitch: 0.35, yaw: 0.06 * s }, breath: (s + 1) / 2,
      armR: { pitch: 1.5, roll: 0.25, elbow: 2.2, twist: -0.4, wrist: 0.1, hand: 'relax', curl: 0.4 },
      armL: { pitch: 0.4, roll: 0.2, elbow: 1.3, twist: -0.3, hand: 'relax', curl: 0.3 } });
  }, face: t => ({ expr: 'sad', blink: blinkAt(t, [0.3, 0.8], 0.07) }) };
  // vendo a TV: cabeça erguida e levemente virada, mãos no colo
  A.clin_tv = { frames: 40, fps: 5, loop: true, seat: 'hip', chair: true, pose: t => {
    const s = sin(t * TAU);
    return seated({ spine: { pitch: -0.04 }, head: { pitch: -0.08, yaw: 0.15 * s }, breath: (s + 1) / 2,
      armR: { pitch: 0.3, roll: 0.1, elbow: 1.2, twist: -0.2, hand: 'relax', curl: 0.2 },
      armL: { pitch: 0.3, roll: 0.1, elbow: 1.2, twist: -0.2, hand: 'relax', curl: 0.2 } });
  }, face: t => ({ expr: 'focus', blink: blinkAt(t, [0.5], 0.06) }) };
  // cadeira de rodas: mãos nos aros, empurra e para (corpo ligeiramente à frente)
  A.clin_wheel = { frames: 28, fps: 6, loop: true, seat: 'hip', chair: true, pose: t => {
    const k = Math.max(0, sin(t * TAU));
    return seated({ spine: { pitch: 0.06 + 0.1 * k }, head: { pitch: -0.05 }, breath: (sin(t * TAU) + 1) / 2,
      armR: { pitch: 0.9 - 0.2 * k, roll: 0.15, elbow: 1.5 - 0.4 * k, twist: -0.3, wrist: 0.1, hand: 'grip', curl: 0.5 },
      armL: { pitch: 0.9 - 0.2 * k, roll: 0.15, elbow: 1.5 - 0.4 * k, twist: -0.3, wrist: 0.1, hand: 'grip', curl: 0.5 } });
  }, face: () => ({ expr: 'pain', mouth: 0.1 }) };

  // ------------------------------------------------------------------ V8 (W2 D1): escola (em pé e sentados)
  // abrir o armário: braço direito alcança a porta (a cada passo a mão sobe e desce), livros no peito com o esquerdo
  A.sch_locker = { frames: 30, fps: 6, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU), k = Math.max(0, s);
    return stand({ spine: { pitch: 0.1, yaw: 0.12 }, head: { pitch: 0.08, yaw: 0.2 * s },
      armR: { pitch: 1.2 + 0.12 * k, roll: 0.2, elbow: 0.7 + 0.5 * k, twist: -0.2, wrist: 0.2 * s, hand: 'relax', curl: 0.3 },
      armL: { pitch: 1.0, roll: 0.3, elbow: 1.9, twist: -0.4, hand: 'grip', curl: 0.6 } });
  }, face: () => ({ expr: 'focus' }) };
  // experimento na bancada: as duas mãos sobre o tampo, pipeta (pequenos movimentos) e cabeça baixa olhando o tubo
  A.sch_lab = { frames: 30, fps: 8, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph * 2), c = cos(ph);
    return stand({ spine: { pitch: 0.3 }, head: { pitch: 0.4, yaw: 0.05 * c },
      armR: { pitch: 1.2, roll: 0.1, elbow: 1.5, twist: -0.3, wrist: 0.35 * s, hand: 'pinch', curl: 0.5 },
      armL: { pitch: 1.1, roll: 0.15, elbow: 1.4, twist: -0.3, wrist: -0.2 * c, hand: 'grip', curl: 0.45 } });
  }, face: t => ({ expr: 'focus', blink: blinkAt(t, [0.6], 0.05) }) };
  // professor na lousa: braço estendido para o quadro, a mão aponta e o corpo se vira para a turma de vez em quando
  A.sch_point = { frames: 36, fps: 6, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU);
    return stand({ spine: { pitch: 0.05, yaw: 0.1 * s }, head: { pitch: 0.05, yaw: 0.25 * s },
      armR: { pitch: 1.45 + 0.05 * s, roll: 0.05, elbow: 0.15, twist: -0.1, hand: 'flat', curl: 0.1 },
      armL: { pitch: 0.4, roll: 0.25, elbow: 1.3, twist: -0.3, hand: 'relax', curl: 0.3 } });
  }, face: () => ({ expr: 'focus' }) };
  // educação física: pular e bater palma (braços sobem e descem), o corpo salta de leve
  A.sch_pe = { frames: 24, fps: 10, loop: true, ik: true, pose: t => {
    const ph = t * TAU, k = Math.max(0, sin(ph)), b = 0.03 * k;
    return stand({ root: { y: b }, spine: { pitch: 0.06 }, head: { pitch: -0.05 },
      armR: { pitch: 0.4 + 2.2 * k, roll: 0.5 * k, elbow: 0.3, twist: -0.2, hand: 'relax', curl: 0.2 },
      armL: { pitch: 0.4 + 2.2 * k, roll: -0.5 * k, elbow: 0.3, twist: 0.2, hand: 'relax', curl: 0.2 } });
  }, face: () => ({ expr: 'happy' }) };

  // ------------------------------------------------------------------ V8 (W2 D1): sentado, rezando (fiéis da igreja)
  // mãos juntas à frente do peito, cabeça baixa; o mesmo assento do clin_wait
  A.clin_pray = { frames: 40, fps: 4, loop: true, seat: 'hip', chair: true, pose: t => {
    const s = sin(t * TAU);
    return seated({ spine: { pitch: 0.16 }, head: { pitch: 0.4, yaw: 0.04 * s }, breath: (s + 1) / 2,
      armR: { pitch: 1.1, roll: -0.25, elbow: 1.9, twist: 0.4, wrist: 0.2, hand: 'grip', curl: 0.4 },
      armL: { pitch: 1.1, roll: 0.25, elbow: 1.9, twist: -0.4, wrist: 0.2, hand: 'grip', curl: 0.4 } });
  }, face: t => ({ expr: 'focus', blink: blinkAt(t, [0.9], 0.08) }) };
}
