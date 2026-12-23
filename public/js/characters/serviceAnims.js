// V7 (pacote W1b, itens 34/36/37) — gente do comércio e da comida: garçom servindo a bandeja, barista no balcão,
// cozinheiro na chapa, açougueiro cortando, caixa no caixa, faxineiro limpando a mesa, e os clientes sentados
// comendo, bebendo, lendo o cardápio e conversando. Mesmo contrato de anims.js ({ frames, fps, loop, ik, seat,
// pose(t, c), face(t) }), registrado por anims.js com a mesma chamada das outras camadas (horrorSceneAnims etc.).
// Os clips sentados usam seat: 'hip' (a postura de assento é a de A.sit): quem está sentado continua sentado.
// Escolha: mods/serviceAnims.js (cliente) pelo npc.role do token, parado; nada muda no servidor.

const TAU = Math.PI * 2, PI = Math.PI;
const sin = Math.sin, cos = Math.cos;

export function serviceAnims(A, K) {
  const { merge, fin, ft, SB, P, blinkAt, SIT, gait, WALK } = K;
  const STAND_W = { L: ft(0.064, 0.03), R: ft(-0.05, -0.012) };
  const stand = (o, c) => fin(merge(SB, { feet: STAND_W, ...o }), c);
  const seated = o => P({ ...SIT, ...o });

  // ------------------------------------------------------------------ clientes sentados (à mesa)
  // V7 (W1c): chair: true — a altura do assento (furniture.h) vale também para estas poses (dollMedia só aplica
  // furniture.h a 'sit'/'sit_arms' ou a animações com chair); sem isso o cliente ficava com o quadril no chão.
  // comer: garfo até a boca e de volta (mão direita), a cabeça desce um pouco a cada garfada
  A.svc_eat = { frames: 24, fps: 9, loop: true, seat: 'hip', chair: true,pose: t => {
    const s = sin(t * TAU * 2), up = Math.max(0, s);
    return seated({ spine: { pitch: -0.04 + 0.1 * up }, head: { pitch: 0.06 + 0.12 * up, yaw: 0.05 * sin(t * TAU) },
      armR: { pitch: 0.55 + 0.45 * up, roll: 0.1, elbow: 1.5 + 0.7 * up, twist: -0.3, wrist: 0.2, hand: 'grip', curl: 0.4 },
      armL: { pitch: -0.1, roll: 0.25, elbow: 1.1, twist: -0.3, hand: 'relax', curl: 0.3 } });
  }, face: t => ({ mouth: Math.max(0, sin(t * TAU * 2)) * 0.35, expr: 'happy', blink: blinkAt(t, [0.4, 0.8], 0.08) }) };
  // beber (vinho/café): copo até a boca, segurado com a direita; sorve e devolve
  A.svc_sip = { frames: 20, fps: 8, loop: true, seat: 'hip', chair: true,prop: 'cup', pose: t => {
    const k = Math.max(0, sin(t * TAU)); // sobe e desce
    return seated({ spine: { pitch: -0.04 + 0.05 * k }, head: { pitch: -0.05 - 0.2 * k }, armR: { pitch: 0.5 + 0.5 * k, roll: 0.05, elbow: 1.3 + 1.0 * k, twist: -0.25, wrist: 0.6 * k, hand: 'grip', curl: 0.5 },
      armL: { pitch: 0.2, roll: 0.2, elbow: 1.2, twist: -0.4, hand: 'relax', curl: 0.4 } });
  }, face: () => ({ mouth: 0.1, expr: 'happy' }) };
  // ler o cardápio: cotovelos na mesa, cabeça baixa; a mão esquerda vira a página de tempos em tempos
  A.svc_read = { frames: 32, fps: 6, loop: true, seat: 'hip', chair: true,pose: t => {
    const flip = t > 0.7 && t < 0.8 ? sin((t - 0.7) / 0.1 * PI) : 0;
    return seated({ spine: { pitch: 0.22 }, head: { pitch: 0.42, yaw: 0.12 * sin(t * TAU) }, breath: (sin(t * TAU) + 1) / 2,
      armR: { pitch: 0.9, roll: 0.1, elbow: 2.0, twist: -0.4, wrist: 0.1, hand: 'relax', curl: 0.1 },
      armL: { pitch: 0.95 - 0.3 * flip, roll: 0.15, elbow: 2.1, twist: -0.4, wrist: 0.2 + 0.5 * flip, hand: 'pinch', curl: 0.2 } });
  }, face: t => ({ blink: blinkAt(t, [0.3, 0.8], 0.06) }) };
  // conversa à mesa: gesticula com a mão direita enquanto fala; a cabeça acompanha
  A.svc_chat = { frames: 24, fps: 8, loop: true, seat: 'hip', chair: true,pose: t => {
    const g = sin(t * TAU * 2);
    return seated({ spine: { pitch: -0.06 + 0.03 * g }, head: { pitch: -0.04 + 0.04 * g, yaw: 0.14 * sin(t * TAU) }, breath: (sin(t * TAU) + 1) / 2,
      armR: { pitch: 0.7 + 0.25 * g, roll: 0.35 + 0.15 * g, elbow: 1.7 + 0.2 * g, twist: -0.6, wrist: 0.3, hand: 'relax', curl: 0.2 },
      armL: { pitch: 0.15, roll: 0.2, elbow: 1.2, twist: -0.3, hand: 'relax', curl: 0.3 } });
  }, face: t => ({ mouth: Math.max(0, sin(t * TAU * 3)) * 0.4, expr: 'happy', blink: blinkAt(t, [0.25, 0.6, 0.9], 0.08) }) };

  // ------------------------------------------------------------------ em pé: salão, balcão e cozinha
  // garçom servindo: bandeja nas duas mãos, na altura do peito (V9 3.1)
  A.svc_serve = { frames: 24, fps: 8, loop: true, ik: true, pose: t => {
    const b = sin(t * TAU) * 0.01;
    return stand({ root: { y: b }, spine: { pitch: 0.04 }, head: { pitch: -0.05 },
      armL: { pitch: 0.62, roll: 0.2, elbow: 1.05, twist: -0.45, wrist: -1.0, hand: 'flat', curl: 0.1 },
      // V8 W2 G6: as duas mãos sob a bandeja (o item 'tray' é desenhado na direita, handProps.js)
      armR: { pitch: 0.62, roll: 0.2, elbow: 1.05, twist: -0.45, wrist: -1.0, hand: 'flat', curl: 0.1 } });
  }, face: t => ({ blink: blinkAt(t, [0.5], 0.05), expr: 'happy' }) };
  // W4 (garçom, item 34): garçom ANDANDO com a bandeja — pernas/quadril do ciclo de passada do walk, braços e mãos na
  // pose de svc_serve (as duas mãos sob a bandeja, item 'tray' em SVC_HELD) e tronco firme (pouco contra-giro) para a
  // bandeja não balançar. 16 quadros a 13 fps = 1,23 s por ciclo de 2 passos (S = 0,74 altura ≈ 1,35 m): cadência de 1,1 m/s.
  // Sem 'speed': o ritmo é fixo (o addon npcWalkers move só o desenho; a velocidade do token fica em 0).
  A.svc_walk_tray = { frames: 16, fps: 13, loop: true, ik: true, pose: (t, c) => gait(t, c, { ...WALK, noArmed: true, pelvisYaw: 0.05, chest: 0.8, armSwing: 0, headPitch: -0.03,
    extra: p => {
      const arm = { pitch: 0.62, roll: 0.2, elbow: 1.05, twist: -0.45, /* V9 (3.1): na altura do peito (era na do rosto) */ wrist: -1.0, hand: 'flat', curl: 0.1, shrug: 0 };
      p.armL = { ...p.armL, ...arm };
      p.armR = { ...p.armR, ...arm };
    } }),
  face: t => ({ blink: blinkAt(t, [0.5], 0.05), expr: 'happy' }) };
  // barista: mexe o café no balcão (mão direita gira o copo, a esquerda aciona a máquina)
  A.svc_barista = { frames: 24, fps: 10, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph), c = cos(ph);
    return stand({ spine: { pitch: 0.18 }, head: { pitch: 0.2, yaw: 0.1 * s },
      armR: { pitch: 0.95 + 0.08 * c, roll: 0.1 + 0.12 * s, elbow: 1.6, twist: -0.4, wrist: 0.2 * c, hand: 'grip', curl: 0.4 },
      armL: { pitch: 0.9 - 0.12 * s, roll: 0.25, elbow: 1.5, twist: -0.5, hand: 'grip', curl: 0.4 } });
  }, face: t => ({ expr: 'happy', blink: blinkAt(t, [0.6], 0.06) }) };
  // cozinheiro na chapa: sacode e vira a frigideira
  A.svc_grill = { frames: 24, fps: 12, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU), up = Math.max(0, s);
    return stand({ spine: { pitch: 0.22 + 0.05 * up }, head: { pitch: 0.25 },
      armR: { pitch: 1.05 + 0.35 * up, roll: 0.08, elbow: 1.8 - 0.3 * up, twist: -0.3, wrist: 0.4 * s, hand: 'grip', curl: 0.5 },
      armL: { pitch: 0.9, roll: 0.22, elbow: 1.4, twist: -0.5, hand: 'grip', curl: 0.5 } });
  }, face: () => ({ expr: 'focus' }) };
  // açougueiro cortando: golpes de faca no balcão
  A.svc_chop = { frames: 20, fps: 10, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU), dn = Math.max(0, -s);
    return stand({ spine: { pitch: 0.25 + 0.08 * dn }, head: { pitch: 0.3 },
      armR: { pitch: 0.6 + 0.9 * dn, roll: 0.1, elbow: 1.8 - 0.5 * dn, twist: -0.25, hand: 'grip', curl: 0.6 },
      armL: { pitch: 0.85, roll: 0.3, elbow: 1.5, twist: -0.5, hand: 'grip', curl: 0.45 } });
  }, face: () => ({ expr: 'focus' }) };
  // caixa: mãos no caixa registradora, digita e confere
  A.svc_cashier = { frames: 24, fps: 8, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph * 2), n = Math.max(0, sin(ph));
    return stand({ spine: { pitch: 0.12 }, head: { pitch: 0.1 + 0.08 * n, yaw: 0.1 * sin(ph) },
      armR: { pitch: 0.95, roll: 0.1, elbow: 1.6, twist: -0.3, wrist: 0.2 + 0.2 * s, hand: 'relax', curl: 0.3 },
      armL: { pitch: 0.95, roll: 0.15, elbow: 1.6, twist: -0.3, wrist: 0.2 - 0.2 * s, hand: 'relax', curl: 0.3 } });
  }, face: t => ({ expr: 'happy', blink: blinkAt(t, [0.4], 0.05) }) };
  // faxineiro de mesa: passa o pano em círculos sobre a mesa (tronco inclinado)
  A.svc_wipe = { frames: 24, fps: 10, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph), c = cos(ph);
    return stand({ spine: { pitch: 0.4 }, head: { pitch: 0.45, yaw: 0.1 * s },
      armR: { pitch: 1.2 + 0.08 * c, roll: 0.25 + 0.12 * s, elbow: 1.7, twist: -0.4, hand: 'flat', curl: 0.5 },
      armL: { pitch: 0.7, roll: 0.2, elbow: 1.2, twist: -0.3, hand: 'relax', curl: 0.3 } });
  }, face: () => ({ expr: 'focus' }) };
  // V8 W2 G6: faxineiro varrendo com a vassoura (as duas mãos no cabo, o corpo vai e volta)
  A.svc_sweep = { frames: 24, fps: 8, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph), c = cos(ph);
    return stand({ spine: { pitch: 0.3, yaw: 0.1 * s }, head: { pitch: 0.35, yaw: 0.08 * s },
      armR: { pitch: 1.0 + 0.05 * c, roll: 0.12 + 0.08 * s, elbow: 1.45, twist: -0.2, hand: 'grip', curl: 0.8, thumb: 0.8 },
      armL: { pitch: 1.0 + 0.05 * c, roll: 0.12 + 0.08 * s, elbow: 1.45, twist: -0.2, hand: 'grip', curl: 0.8, thumb: 0.8 } });
  }, face: () => ({ expr: 'focus' }) };
  // lavar a louça: mãos sobre a cuba, esfregando
  A.svc_scrub = { frames: 20, fps: 10, loop: true, ik: true, pose: t => {
    const s = sin(t * TAU * 2);
    return stand({ spine: { pitch: 0.35 }, head: { pitch: 0.35 },
      armR: { pitch: 1.05, roll: 0.1 + 0.08 * s, elbow: 1.9, twist: -0.3, hand: 'flat', curl: 0.4 },
      armL: { pitch: 1.05, roll: 0.1 - 0.08 * s, elbow: 1.9, twist: -0.3, hand: 'flat', curl: 0.4 } });
  }, face: () => ({ expr: 'focus' }) };
  // maître: recebe o cliente e aponta para a mesa (ida e volta, não repete)
  A.svc_host = { frames: 24, fps: 8, loop: false, ik: true, pose: t => {
    const k = t < 0.5 ? t * 2 : (1 - t) * 2;
    return stand({ spine: { pitch: -0.05 }, head: { pitch: -0.05, yaw: -0.2 * k },
      armL: { pitch: 0.2 + 0.9 * k, roll: 0.5 * k, elbow: 1.2, twist: -0.6, hand: 'open', curl: 0 },
      armR: { pitch: 0.15, roll: 0.15, elbow: 1.1, twist: -0.2, hand: 'relax', curl: 0.3 } });
  }, face: () => ({ expr: 'happy' }) };
  // V7 (W1e, 3): repositor — pega a caixa do carrinho, ergue até a altura da prateleira e devolve (ciclo contínuo;
  // sem objeto na mão: a caixa é só sugerida pelos braços estendidos, como nas outras poses de serviço)
  A.svc_restock = { frames: 32, fps: 8, loop: true, ik: true, pose: t => {
    const ph = t * TAU, lift = Math.max(0, sin(ph)), reach = 0.5 + 0.5 * sin(ph);
    return stand({ spine: { pitch: 0.2 + 0.12 * reach }, head: { pitch: 0.12, yaw: 0.12 * sin(ph) },
      armR: { pitch: 0.9 + 0.5 * lift, roll: 0.2, elbow: 1.5 - 0.4 * lift, twist: -0.4, hand: 'grip', curl: 0.5 },
      armL: { pitch: 0.9 + 0.5 * lift, roll: 0.25, elbow: 1.5 - 0.4 * lift, twist: -0.5, hand: 'grip', curl: 0.5 } });
  }, face: t => ({ expr: 'focus', blink: blinkAt(t, [0.5], 0.05) }) };
  // V7 (W1e, 3): freguês na fila do caixa — cesta no braço esquerdo dobrado, na frente do quadril; balança o corpo
  // de um pé para o outro e olha para a frente. Não repete a cada instante (ciclo longo).
  A.svc_basket = { frames: 40, fps: 6, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph);
    return stand({ root: { y: 0.004 * sin(ph * 2) }, spine: { pitch: 0.05 }, head: { pitch: 0.05, yaw: 0.25 * sin(ph * 0.5) },
      armL: { pitch: 0.9, roll: 0.2, elbow: 1.7, twist: -0.4, hand: 'grip', curl: 0.5 },
      armR: { pitch: 0.2, roll: 0.1, elbow: 0.4, twist: -0.2, hand: 'relax', curl: 0.3 + 0.05 * s } });
  }, face: t => ({ blink: blinkAt(t, [0.3, 0.8], 0.06) }) };
  // V7 (X3, 42): mecânico — aperta a porca com a chave (braço direito gira o pulso, corpo inclina sobre o motor)
  A.svc_repair = { frames: 24, fps: 9, loop: true, ik: true, pose: t => {
    const ph = t * TAU, turn = sin(ph), push = 0.5 + 0.5 * sin(ph);
    return stand({ root: { y: -0.01 }, spine: { pitch: 0.55 + 0.08 * push }, head: { pitch: 0.35, yaw: 0.1 * turn },
      armR: { pitch: 1.05 + 0.1 * push, roll: 0.25, elbow: 1.2 + 0.3 * push, twist: 0.8 * turn, hand: 'grip', curl: 0.7 },
      armL: { pitch: 0.9, roll: 0.3, elbow: 1.5, twist: -0.3, hand: 'grip', curl: 0.4 } });
  }, face: t => ({ expr: 'focus', blink: blinkAt(t, [0.7], 0.05) }) };
  // V7 (X3, 42): mecânico olhando o motor — mãos na cintura, cabeça inclinada, um passo de um pé para o outro
  A.svc_inspect = { frames: 40, fps: 6, loop: true, ik: true, pose: t => {
    const ph = t * TAU, s = sin(ph);
    return stand({ root: { y: 0.004 * sin(ph * 2) }, spine: { pitch: 0.25 }, head: { pitch: 0.3, yaw: 0.3 * sin(ph * 0.5), roll: 0.1 },
      armL: { pitch: 0.4, roll: 0.5, elbow: 1.6, twist: -0.3, hand: 'relax', curl: 0.4 },
      armR: { pitch: 0.7, roll: 0.2, elbow: 1.3, twist: -0.2, hand: 'grip', curl: 0.6 + 0.05 * s } });
  }, face: t => ({ expr: 'focus', blink: blinkAt(t, [0.4, 1.1], 0.06) }) };
}
