// V7 (44) — combate com peso: ataques por TIPO DE ARMA (antecipação → impacto → acompanhamento → volta), reações pelo
// LADO atingido e as coreografias das FINALIZAÇÕES por categoria (lâmina curta, espada, machado/pesada, contundente,
// lança, pistola, arma longa, desarmado). Mesmo contrato de anims.js ({ frames, fps, loop, contact?, ik, pose(t, c),
// face(t) }); o braço da arma é o DIREITO. Convenções do esqueleto (rig.js): x + = esquerda do personagem, z + = frente;
// spine.yaw + leva o ombro DIREITO para a frente (carregar o golpe com o braço direito = yaw negativo; W4); pitch do braço 0 =
// pendurado, ~1,57 = à frente, ~2,9 = para o alto; spine.pitch + = curvar para a frente; head.pitch + = queixo para baixo.
// W5 (A1b): armas de DUAS MÃOS — só nelas a mão esquerda segura o cabo (rig.js armL.gripTo vale com `pose.twoHand`, que o painter liga quando a
// arma é de duas mãos E a mão esquerda está livre: sem escudo/segunda arma/lanterna). Não há flag de empunhadura no catálogo; esta é a lista explícita.
// Receita (catalog.js WEAPON_INFO): montante, machado grande, martelo de guerra, malho, clavas grandes, hastes (lança, pique, alabarda, glaive, naginata, tridente, cajado).
export const TWO_HANDED_TYPES = new Set(['greatsword', 'greataxe', 'hammer', 'maul', 'greatclub', 'kanabo', 'spear', 'pike', 'halberd', 'glaive', 'naginata', 'trident', 'quarterstaff', 'staff', 'lanca_energia']);
// Arsenal (engine/weapons.js; definição resolvida: base/name). 'machado' comum, espada longa, katana, adaga, arco e armas de fogo ficam de uma mão/sem apoio.
const TWO_HANDED_RX = /montante|nodachi|[oō]dachi|greatsword|greataxe|machado\s+(grande|de guerra)|martelo|\bmaul\b|malho|lan[cç]a(?!-?(foguete|granada|chamas))|naginata|tridente|alabarda|glaive|\bpique\b|spear|halberd|cajado|staff|bast[aã]o|greatclub|kanabo/i;
export const twoHandedType = type => TWO_HANDED_TYPES.has(type);
export const twoHandedDef = def => !!def && def.kind !== 'firearm' && def.kind !== 'bow' && TWO_HANDED_RX.test((def.base || '') + ' ' + (def.name || ''));

export function combatAnims(A, K) {
  const { keysIK, ft, STANCE, both } = K;
  const L = (t, list, c) => keysIK(t, list, c);
  // guardas
  const G1 = { armR: { pitch: 0.75, roll: 0.1, elbow: 1.35, twist: -0.2, wrist: -0.2, hand: 'grip' }, armL: { pitch: 0.6, roll: 0.2, elbow: 1.5, twist: -0.4, hand: 'fist' } };
  const G2 = { armR: { pitch: 0.65, roll: 0.0, elbow: 1.1, twist: -0.3, hand: 'grip' }, armL: { pitch: 0.85, roll: -0.15, elbow: 1.2, twist: -0.6, hand: 'grip' } };
  const FIST = { armR: { pitch: 0.95, roll: 0.15, elbow: 2.1, twist: -0.3, hand: 'fist' }, armL: { pitch: 1.0, roll: 0.15, elbow: 2.2, twist: -0.3, hand: 'fist' } };
  const LUNGE = { L: ft(0.07, 0.24), R: ft(-0.07, -0.16, -0.45) };
  const DEEP = { L: ft(0.09, 0.3), R: ft(-0.08, -0.2, -0.5) };
  const S0 = { ...STANCE };
  const angry = () => ({ expr: 'angry', mouth: 0.3 });
  const rage = t => ({ expr: 'rage', mouth: t > 0.3 && t < 0.7 ? 0.7 : 0.2 });

  // ================================================================ ataques normais (um golpe = uma animação)
  // W4 (44): IK da lâmina (rig.js bladeAz/bladeEl, rad no referencial do token: az 0 = à frente, + = esquerda; el 0 = horizontal, 90° = para cima,
  // > 90° = passou da vertical para trás). Cada golpe tem o quadro de CONTATO (def.contact) com a lâmina rumo ao alvo (az ±15°, el −35..+10°;
  // estocada ±8°/±10°); `yaw` positivo leva o ombro DIREITO para a frente (carregar o golpe = yaw negativo). Receitas validadas por
  // tools/qa/tests/w4_diag_anim_recipes.mjs (contato, erro do IK, borda do quadro, tronco, continuidade da pronação).
  const B = (az, el) => ({ bladeAz: az * Math.PI / 180, bladeEl: el * Math.PI / 180 });
  const BG = B(6, 60), BG2 = B(0, 55);
  const G1B = { ...G1, armR: { ...G1.armR, ...BG } }, G2B = { ...G2, armR: { ...G2.armR, ...BG2 } };
  const HA = (a, b) => ({ armR: { ...a, hand: 'grip' }, armL: { ...b, hand: 'grip' } });
  // W5 (A1b): mão de apoio no cabo (rig.js armL.gripTo) nos clipes de duas mãos; `gripTo` precisa estar em TODAS as chaves do clipe (o lerpPose troca valores não numéricos de uma vez)
  const GR = { gripTo: 'R' };
  const G2BH = { ...G2B, armL: { ...G2B.armL, ...GR } }, G1BH = { ...G1B, armL: { ...G1B.armL, ...GR } };
  const HAH = (a, b) => ({ armR: { ...a, hand: 'grip' }, armL: { ...b, hand: 'grip', ...GR } });
  // lâmina curta: duas estocadas rápidas (barriga el −5°, garganta el +10°), az 0
  const fD = k => k / 13;
  A.atk_dagger = { frames: 14, fps: 24, loop: false, contact: fD(4), ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G1B }],
    [fD(2), { ...S0, root: { y: -0.03 }, spine: { yaw: -0.35, pitch: 0.05 }, armR: { pitch: 0.45, roll: 0.15, elbow: 1.80, twist: -0.20, hand: 'grip', ...B(0, 33) }, armL: { pitch: 0.7, roll: 0.2, elbow: 1.4, hand: 'claw' } }, 'out'],
    [fD(4), { feet: LUNGE, root: { z: 0.0, y: -0.07 }, spine: { yaw: 0.3, pitch: 0.22 }, armR: { pitch: 1.35, roll: -0.05, elbow: 0.08, twist: 0.05, hand: 'grip', ...B(0, -5) }, armL: { pitch: 0.9, roll: 0.1, elbow: 0.7, hand: 'claw' }, cloth: 0.6 }, 'linear'],
    [fD(6), { feet: LUNGE, root: { z: 0.0, y: -0.06 }, spine: { yaw: -0.05, pitch: 0.15 }, armR: { twist: -0.20, pitch: 0.8, elbow: 1.20, hand: 'grip', ...B(0, 18) }, armL: { pitch: 0.9, elbow: 0.8, hand: 'claw' } }, 'out'],
    [fD(8), { feet: LUNGE, root: { z: 0.0, y: -0.07 }, spine: { yaw: 0.35, pitch: 0.12 }, armR: { pitch: 1.72, roll: -0.1, elbow: 0.05, twist: -0.25, hand: 'grip', ...B(0, 10) }, armL: { pitch: 0.5, roll: 0.3, elbow: 0.6, hand: 'open' } }, 'linear'],
    [fD(10), { feet: LUNGE, root: { z: 0.0, y: -0.06 }, spine: { yaw: 0.25, pitch: 0.1 }, armR: { twist: -0.15, pitch: 1.6, elbow: 0.10, hand: 'grip', ...B(0, 8) }, armL: { pitch: 0.5, roll: 0.3, elbow: 0.7, hand: 'open' } }],
    [1, { ...S0, ...G1B }, 'inOut'],
  ], c), face: angry };
  // espada: diagonal de cima para baixo com passo, todo o corpo gira; acompanhamento depois do impacto
  const fW = k => k / 13;
  A.atk_sword = { frames: 14, fps: 22, loop: false, contact: fW(5), ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G1B }],
    [fW(3), { ...S0, root: { yaw: -0.3, y: -0.04 }, spine: { yaw: -0.5, pitch: -0.1, roll: -0.12 }, head: { yaw: 0.3 }, armR: { pitch: 2.6, roll: 1.2, elbow: 2.25, twist: -0.80, hand: 'grip', ...B(-173, 34) }, armL: { pitch: 0.8, roll: 0.2, elbow: 1.0, hand: 'open' } }, 'out'],
    [fW(4), { feet: LUNGE, root: { yaw: -0.1, y: -0.06, z: 0.03 }, spine: { yaw: -0.15, pitch: 0.05 }, head: { yaw: 0.05 }, armR: { pitch: 2.0, roll: 0.6, elbow: 0.55, twist: 0.80, hand: 'grip', ...B(-69, 26) }, armL: { pitch: 0.6, roll: 0.4, elbow: 0.7, hand: 'open' }, hairSwing: 0.3, cloth: 0.6 }, 'in'],
    [fW(5), { feet: LUNGE, root: { yaw: 0.1, y: -0.08, z: 0.0 }, spine: { yaw: 0.2, pitch: 0.12, roll: 0.1 }, head: { yaw: -0.1, pitch: 0.1 }, armR: { pitch: 1.2, roll: -0.3, elbow: 0.30, twist: 0.55, hand: 'grip', ...B(6, -14) }, armL: { pitch: 0.3, roll: 0.7, elbow: 0.4, hand: 'open' }, hairSwing: 0.6, cloth: 1 }, 'linear'],
    [fW(6), { feet: LUNGE, root: { yaw: 0.18, y: -0.09, z: 0.0 }, spine: { yaw: 0.32, pitch: 0.16, roll: 0.12 }, head: { yaw: -0.15, pitch: 0.1 }, armR: { pitch: 0.95, roll: -0.55, elbow: 0.10, twist: -1.40, hand: 'grip', ...B(43, -29) }, armL: { pitch: 0.25, roll: 0.65, elbow: 0.45, hand: 'open' } }, 'out'],
    [fW(8), { feet: LUNGE, root: { yaw: 0.22, y: -0.09, z: 0.0 }, spine: { yaw: 0.38, pitch: 0.18, roll: 0.14 }, armR: { pitch: 0.65, roll: -0.75, elbow: 0.1, twist: -1.5, hand: 'grip', ...B(63, -37) }, armL: { pitch: 0.25, roll: 0.6, elbow: 0.5, hand: 'open' } }, 'out'],
    [1, { ...S0, ...G1B }, 'inOut'],
  ], c), face: angry };
  // pesada (machado/montante): por cima, com as duas mãos — antecipação longa, pausa no alto, golpe que dobra o corpo
  const fH = k => k / 17;
  A.atk_heavy = { frames: 18, fps: 18, loop: false, contact: fH(7), ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G2BH }],
    [fH(4), { feet: { L: ft(0.08, 0.04), R: ft(-0.08, -0.14, -0.25) }, root: { pitch: -0.06 }, spine: { pitch: -0.32, yaw: 0.15 }, head: { pitch: -0.15 }, ...HAH({ pitch: 3.0, roll: 0.2, elbow: 1.05, twist: -0.45, ...B(0, 170) }, { pitch: 2.95, roll: 0.05, elbow: 1.5, twist: 0.2 }), hairLift: 0.3 }, 'out'],
    [fH(5), { feet: { L: ft(0.08, 0.04), R: ft(-0.08, -0.14, -0.25) }, root: { pitch: -0.08 }, spine: { pitch: -0.36, yaw: 0.17 }, head: { pitch: -0.18 }, ...HAH({ pitch: 3.05, roll: 0.2, elbow: 1.10, twist: -0.15, ...B(0, 180) }, { pitch: 3.0, roll: 0.05, elbow: 1.55, twist: 0.2 }), hairLift: 0.35 }],
    [fH(6), { feet: { L: ft(0.09, 0.18), R: ft(-0.08, -0.16, -0.3) }, root: { y: -0.04, pitch: 0.0, z: 0.02 }, spine: { pitch: 0.0, yaw: 0.05 }, ...HAH({ twist: 0.25, pitch: 2.3, elbow: 0.40, ...B(0, 75) }, { pitch: 2.2, roll: -0.1, elbow: 0.5 }), hairLift: 0.2 }, 'in'],
    [fH(7), { feet: { L: ft(0.09, 0.26), R: ft(-0.08, -0.18, -0.4) }, root: { y: -0.1, pitch: 0.08, z: 0.0 }, spine: { pitch: 0.32, yaw: -0.05 }, head: { pitch: 0.15 }, ...HAH({ twist: 0.30, pitch: 1.2, elbow: 0.20, ...B(0, -8) }, { pitch: 1.12, roll: -0.1, elbow: 0.3 }), hairSwing: 0.4, cloth: 1 }, 'linear'],
    [fH(8), { feet: { L: ft(0.09, 0.26), R: ft(-0.08, -0.18, -0.4) }, root: { y: -0.12, pitch: 0.1, z: 0.05 }, spine: { pitch: 0.46 }, head: { pitch: 0.15 }, ...HAH({ twist: 0.30, pitch: 0.9, elbow: 0.15, ...B(0, -38) }, { pitch: 0.85, elbow: 0.2 }) }, 'out'],
    [fH(11), { feet: { L: ft(0.09, 0.26), R: ft(-0.08, -0.18, -0.4) }, root: { y: -0.12, pitch: 0.1, z: 0.05 }, spine: { pitch: 0.46 }, head: { pitch: 0.15 }, ...HAH({ twist: 0.30, pitch: 0.6, elbow: 0.20, ...B(0, -50) }, { pitch: 0.55, elbow: 0.25 }) }],
    [1, { ...S0, ...G2BH }, 'inOut'],
  ], c), face: rage };
  // pesada na horizontal (varrida com as duas mãos)
  const fS2 = k => k / 15;
  A.atk_heavy_sweep = { frames: 16, fps: 18, loop: false, contact: fS2(5), ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G2BH }],
    [fS2(3), { feet: { L: ft(0.1, 0.06), R: ft(-0.1, -0.12, -0.2) }, root: { yaw: -0.25, y: -0.04 }, spine: { yaw: -0.4, pitch: -0.05 }, head: { yaw: 0.4 }, ...HAH({ pitch: 1.5, roll: 1.35, elbow: 0.05, twist: 1.40, ...B(-140, 25) }, { pitch: 1.4, roll: 0.65, elbow: 0.9, twist: -0.4 }) }, 'out'],
    [fS2(5), { feet: LUNGE, root: { yaw: 0.1, y: -0.1, z: 0.0 }, spine: { yaw: 0.3, pitch: 0.15 }, head: { yaw: -0.2 }, ...HAH({ twist: 0.30, pitch: 1.4, roll: -0.8, elbow: 0.15, ...B(6, -10) }, { pitch: 1.35, roll: -0.3, elbow: 0.3 }), hairSwing: 0.7, cloth: 1 }, 'linear'],
    [fS2(7), { feet: LUNGE, root: { yaw: 0.15, y: -0.1, z: 0.0 }, spine: { yaw: 0.45, pitch: 0.18 }, ...HAH({ twist: -0.10, pitch: 1.2, roll: -1.2, elbow: 0.05, ...B(50, -15) }, { pitch: 1.1, roll: -0.6, elbow: 0.35 }) }, 'out'],
    [fS2(10), { feet: LUNGE, root: { yaw: 0.15, y: -0.1, z: 0.0 }, spine: { yaw: 0.45, pitch: 0.18 }, ...HAH({ twist: -1.25, pitch: 1.1, roll: -1.3, elbow: 0.10, ...B(70, 0) }, { pitch: 1.0, roll: -0.7, elbow: 0.4 }) }],
    [1, { ...S0, ...G2BH }, 'inOut'],
  ], c), face: rage };
  // contundente (maça, martelo, porrete): balanço lateral pesado e pancada de cima
  const fB = k => k / 13;
  A.atk_blunt = { frames: 14, fps: 18, loop: false, contact: fB(5), ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G1B }],
    [fB(3), { ...S0, root: { yaw: -0.3, y: -0.04 }, spine: { yaw: -0.5, pitch: -0.05, roll: -0.12 }, head: { yaw: 0.3 }, armR: { pitch: 1.4, roll: 1.5, elbow: 0.40, twist: 1.40, hand: 'grip', ...B(-120, 35) }, armL: { pitch: 0.9, roll: 0.0, elbow: 1.2, hand: 'fist' } }, 'out'],
    [fB(5), { feet: LUNGE, root: { yaw: 0.1, y: -0.08, z: 0.0 }, spine: { yaw: 0.2, pitch: 0.12, roll: 0.1 }, armR: { pitch: 1.45, roll: -0.4, elbow: 0.1, twist: 0.2, hand: 'grip', ...B(6, -12) }, armL: { pitch: 0.4, roll: 0.6, elbow: 0.5, hand: 'open' }, hairSwing: 0.5, cloth: 0.8 }, 'linear'],
    [fB(7), { feet: LUNGE, root: { yaw: 0.2, y: -0.09, z: 0.0 }, spine: { yaw: 0.4, pitch: 0.16 }, armR: { twist: 0.65, pitch: 1.3, roll: -1.0, elbow: 0.25, hand: 'grip', ...B(30, -30) }, armL: { pitch: 0.3, roll: 0.6, elbow: 0.5, hand: 'open' } }, 'out'],
    [fB(9), { feet: LUNGE, root: { yaw: 0.22, y: -0.09, z: 0.0 }, spine: { yaw: 0.45, pitch: 0.18 }, armR: { twist: -0.05, pitch: 1.2, roll: -1.1, elbow: 0.25, hand: 'grip', ...B(30, -10) }, armL: { pitch: 0.3, roll: 0.6, elbow: 0.5, hand: 'open' } }],
    [1, { ...S0, ...G1B }, 'inOut'],
  ], c), face: angry };
  // contundente por cima: como o golpe de cima da espada
  const fM = k => k / 13;
  A.atk_blunt_smash = { frames: 14, fps: 18, loop: false, contact: fM(7), ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G1BH }],
    [fM(4), { ...S0, spine: { pitch: -0.2 }, head: { pitch: -0.1 }, armR: { pitch: 2.7, roll: 0.15, elbow: 0.9, twist: -0.7, hand: 'grip', ...B(0, 140) }, armL: { ...GR, pitch: 2.5, roll: 0.05, elbow: 1.0, hand: 'grip' }, hairLift: 0.3 }, 'out'],
    [fM(5), { ...S0, spine: { pitch: -0.25 }, head: { pitch: -0.12 }, armR: { pitch: 2.8, roll: 0.15, elbow: 1.00, twist: -0.25, hand: 'grip', ...B(0, 155) }, armL: { ...GR, pitch: 2.6, roll: 0.05, elbow: 1.05, hand: 'grip' }, hairLift: 0.35 }],
    [fM(6), { feet: { L: ft(0.08, 0.12), R: ft(-0.07, -0.12, -0.25) }, root: { y: -0.04, pitch: 0.03 }, spine: { pitch: 0.05 }, armR: { pitch: 2.1, roll: 0.1, elbow: 0.35, twist: 0, hand: 'grip', ...B(0, 70) }, armL: { ...GR, pitch: 1.9, elbow: 0.4, hand: 'grip' }, hairLift: 0.2 }, 'in'],
    [fM(7), { feet: { L: ft(0.08, 0.18), R: ft(-0.07, -0.14, -0.3) }, root: { y: -0.1, pitch: 0.1 }, spine: { pitch: 0.4 }, head: { pitch: 0.1 }, armR: { pitch: 1.25, elbow: 0.1, twist: 0, hand: 'grip', ...B(0, -5) }, armL: { ...GR, pitch: 1.15, elbow: 0.2, hand: 'grip' }, hairSwing: 0.3, cloth: 1 }, 'linear'],
    [fM(8), { feet: { L: ft(0.08, 0.18), R: ft(-0.07, -0.14, -0.3) }, root: { y: -0.1, pitch: 0.1 }, spine: { pitch: 0.42 }, armR: { pitch: 0.85, elbow: 0.12, twist: 0, hand: 'grip', ...B(0, -35) }, armL: { ...GR, pitch: 0.75, elbow: 0.25, hand: 'grip' } }, 'out'],
    [fM(10), { feet: { L: ft(0.08, 0.18), R: ft(-0.07, -0.14, -0.3) }, root: { y: -0.1, pitch: 0.1 }, spine: { pitch: 0.38 }, armR: { pitch: 0.6, elbow: 0.15, twist: 0, hand: 'grip', ...B(0, -45) }, armL: { ...GR, pitch: 0.55, elbow: 0.25, hand: 'grip' } }],
    [1, { ...S0, ...G1BH }, 'inOut'],
  ], c), face: rage };
  // lança: recua, avança fundo com as duas mãos
  const fS = k => k / 13;
  const SPG = { armR: { pitch: 0.55, elbow: 1.3, twist: -0.3, hand: 'grip', ...B(0, 25) }, armL: { ...GR, pitch: 1.05, roll: -0.1, elbow: 0.7, twist: -0.5, hand: 'grip' } };
  A.atk_spear = { frames: 14, fps: 20, loop: false, contact: fS(3), ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...SPG }],
    [fS(2), { ...S0, root: { z: -0.08, y: -0.04 }, spine: { yaw: -0.35, pitch: -0.08 }, armR: { pitch: 0.3, elbow: 2.05, twist: -1.40, hand: 'grip', ...B(0, 33) }, armL: { ...GR, pitch: 0.9, roll: -0.1, elbow: 1.2, twist: -0.5, hand: 'grip' } }, 'out'],
    [fS(3), { feet: DEEP, root: { z: -0.04, y: -0.09 }, spine: { yaw: 0.15, pitch: 0.1 }, head: { pitch: 0.1 }, armR: { pitch: 1.25, elbow: 0.35, twist: 0.00, hand: 'grip', ...B(0, -2) }, armL: { ...GR, pitch: 1.25, roll: -0.15, elbow: 0.75, twist: -0.3, hand: 'grip' }, cloth: 0.8 }, 'linear'],
    [fS(7), { feet: DEEP, root: { z: -0.04, y: -0.09 }, spine: { yaw: 0.12, pitch: 0.1 }, armR: { pitch: 1.2, elbow: 0.35, twist: -0.05, hand: 'grip', ...B(0, -4) }, armL: { ...GR, pitch: 1.2, roll: -0.15, elbow: 0.8, hand: 'grip' } }],
    [1, { ...S0, ...SPG }, 'inOut'],
  ], c), face: angry };
  // W4 (44): golpe lateral com IK da lâmina (bladeAz/bladeEl, rad no referencial do token: az 0 = à frente; el 0 = horizontal) — contato no q5, lâmina rumo ao alvo;
  // `yaw` positivo = ombro DIREITO para a frente (carregar o golpe = yaw negativo). Validado em tools/qa/tests/w4_diag_anim_recipes.mjs
  A.attack_slash = { frames: 12, fps: 20, loop: false, contact: 5 / 11, ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, armR: { ...B(0, -30) } }],
    [3 / 11, { ...S0, root: { yaw: -0.2, y: -0.03 }, spine: { yaw: -0.35, pitch: 0.05 }, armR: { pitch: 0.9, roll: 1.25, elbow: 0.65, twist: 1.40, hand: 'grip', ...B(-100, 65) }, armL: { pitch: 0.5, roll: 0.3, elbow: 0.8, curl: 0.5 } }, 'out'],
    [5 / 11, { feet: { L: ft(0.07, 0.14), R: ft(-0.07, -0.12, -0.35) }, root: { yaw: 0.1, y: -0.06 }, spine: { yaw: 0.25, pitch: 0.12 }, armR: { pitch: 1.45, roll: -0.35, elbow: 0.15, twist: 0.95, hand: 'grip', ...B(6, -12) }, armL: { pitch: 0.2, roll: 0.5, elbow: 0.5, hand: 'open' }, hairSwing: 0.5, cloth: 0.8 }, 'linear'],
    [7 / 11, { feet: { L: ft(0.07, 0.14), R: ft(-0.07, -0.12, -0.35) }, root: { yaw: 0.15, y: -0.06 }, spine: { yaw: 0.4, pitch: 0.14 }, armR: { pitch: 1.1, roll: -0.55, elbow: 0.05, twist: -1.05, hand: 'grip', ...B(50, -25) }, armL: { pitch: 0.2, roll: 0.5, elbow: 0.5, hand: 'open' } }, 'out'],
    [1, { armR: { ...B(0, -30) } }, 'inOut'],
  ], c), face: () => ({ expr: 'angry', mouth: 0.3 }) };
  A.attack = A.attack_slash;
  // estocada (espada longa/qualquer arma de ponta): recua o braço, avança o ombro e crava; a lâmina fica horizontal (az 0)
  const fT = k => k / 11;
  A.attack_thrust = { frames: 12, fps: 22, loop: false, contact: fT(4), ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G1B }],
    [fT(2), { ...S0, root: { y: -0.04, z: -0.02 }, spine: { yaw: -0.35, pitch: -0.05 }, armR: { pitch: 0.35, roll: 0.05, elbow: 1.95, twist: -0.55, hand: 'grip', ...B(5, 43) }, armL: { pitch: 0.7, elbow: 0.6, roll: 0.25, hand: 'open' } }, 'out'],
    [fT(3), { feet: DEEP, root: { z: -0.02, y: -0.05 }, spine: { yaw: -0.05, pitch: 0.12 }, armR: { pitch: 1.0, roll: 0.0, elbow: 0.70, twist: -0.50, hand: 'grip', ...B(0, 4) }, armL: { pitch: 0.2, roll: 0.3, elbow: 0.5, hand: 'open' } }, 'in'],
    [fT(4), { feet: DEEP, root: { z: -0.04, y: -0.07 }, spine: { yaw: 0.25, pitch: 0.1 }, armR: { pitch: 1.45, elbow: 0.05, twist: -0.30, hand: 'grip', ...B(0, -2) }, armL: { pitch: -0.4, roll: 0.35, elbow: 0.4, hand: 'open' }, cloth: 0.7 }, 'linear'],
    [fT(6), { feet: DEEP, root: { z: -0.04, y: -0.07 }, spine: { yaw: 0.25, pitch: 0.1 }, armR: { pitch: 1.4, elbow: 0.10, twist: -0.10, hand: 'grip', ...B(0, -5) }, armL: { pitch: -0.4, roll: 0.35, elbow: 0.4, hand: 'open' } }],
    [1, { ...S0, ...G1B }, 'inOut'],
  ], c), face: () => ({ expr: 'angry', mouth: 0.35 }) };
  // golpe de cima (fendente): ergue a arma, pausa, desce; a lâmina cruza a vertical e termina rumo ao chão
  const fO = k => k / 13;
  A.attack_overhead = { frames: 14, fps: 18, loop: false, contact: fO(7), ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G1BH }],
    [fO(4), { ...S0, spine: { pitch: -0.2 }, head: { pitch: -0.1 }, armR: { pitch: 2.7, roll: 0.15, elbow: 0.9, twist: -0.7, hand: 'grip', ...B(0, 140) }, armL: { ...GR, pitch: 2.5, roll: 0.05, elbow: 1.0, hand: 'grip' }, hairLift: 0.3 }, 'out'],
    [fO(5), { ...S0, spine: { pitch: -0.25 }, head: { pitch: -0.12 }, armR: { pitch: 2.8, roll: 0.15, elbow: 1.00, twist: -0.25, hand: 'grip', ...B(0, 155) }, armL: { ...GR, pitch: 2.6, roll: 0.05, elbow: 1.05, hand: 'grip' }, hairLift: 0.35 }],
    [fO(6), { feet: { L: ft(0.08, 0.12), R: ft(-0.07, -0.12, -0.25) }, root: { y: -0.04, pitch: 0.03 }, spine: { pitch: 0.05 }, armR: { pitch: 2.1, roll: 0.1, elbow: 0.35, twist: 0, hand: 'grip', ...B(0, 70) }, armL: { ...GR, pitch: 1.9, elbow: 0.4, hand: 'grip' }, hairLift: 0.2 }, 'in'],
    [fO(7), { feet: { L: ft(0.08, 0.18), R: ft(-0.07, -0.14, -0.3) }, root: { y: -0.1, pitch: 0.1 }, spine: { pitch: 0.4 }, head: { pitch: 0.1 }, armR: { pitch: 1.25, elbow: 0.1, twist: 0, hand: 'grip', ...B(0, -5) }, armL: { ...GR, pitch: 1.15, elbow: 0.2, hand: 'grip' }, hairSwing: 0.3, cloth: 1 }, 'linear'],
    [fO(8), { feet: { L: ft(0.08, 0.18), R: ft(-0.07, -0.14, -0.3) }, root: { y: -0.1, pitch: 0.1 }, spine: { pitch: 0.42 }, armR: { pitch: 0.85, elbow: 0.12, twist: 0, hand: 'grip', ...B(0, -35) }, armL: { ...GR, pitch: 0.75, elbow: 0.25, hand: 'grip' } }, 'out'],
    [fO(10), { feet: { L: ft(0.08, 0.18), R: ft(-0.07, -0.14, -0.3) }, root: { y: -0.1, pitch: 0.1 }, spine: { pitch: 0.38 }, armR: { pitch: 0.6, elbow: 0.15, twist: 0, hand: 'grip', ...B(0, -45) }, armL: { ...GR, pitch: 0.55, elbow: 0.25, hand: 'grip' } }],
    [1, { ...S0, ...G1BH }, 'inOut'],
  ], c), face: () => ({ expr: 'angry', mouth: 0.5 }) };
  // desarmado: jab (esquerda) + direto (direita) com giro do quadril
  A.atk_jab_cross = { frames: 14, fps: 24, loop: false, contact: 0.45, ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...FIST }],
    [0.2, { feet: { L: ft(0.07, 0.16), R: ft(-0.07, -0.1, -0.2) }, root: { yaw: -0.2, z: -0.02, y: -0.03 }, spine: { yaw: -0.3, pitch: 0.08 }, armL: { pitch: 1.12, roll: -0.05, elbow: 0.08, twist: 0.2, hand: 'fist' }, armR: { pitch: 0.95, roll: 0.15, elbow: 2.1, twist: -0.3, hand: 'fist' } }, 'out'],
    [0.3, { feet: { L: ft(0.07, 0.16), R: ft(-0.07, -0.1, -0.2) }, root: { yaw: -0.05, y: -0.03 }, spine: { yaw: -0.05, pitch: 0.06 }, ...FIST }, 'inOut'],
    [0.45, { feet: { L: ft(0.07, 0.2), R: ft(-0.07, -0.12, -0.5) }, root: { yaw: 0.15, z: -0.02, y: -0.06 }, spine: { yaw: 0.35, pitch: 0.14 }, armR: { pitch: 1.3, roll: -0.12, elbow: 0.05, twist: 0.2, hand: 'fist' }, armL: { pitch: 0.95, roll: 0.2, elbow: 2.2, twist: -0.3, hand: 'fist' } }, 'in'],
    [0.62, { feet: { L: ft(0.07, 0.2), R: ft(-0.07, -0.12, -0.5) }, root: { yaw: 0.15, z: -0.02, y: -0.06 }, spine: { yaw: 0.35, pitch: 0.12 }, armR: { pitch: 1.28, elbow: 0.15, hand: 'fist' }, armL: { pitch: 0.95, roll: 0.2, elbow: 2.2, hand: 'fist' } }],
    [1, { ...S0, ...FIST }, 'inOut'],
  ], c), face: angry };
  // chute frontal
  A.atk_kick = { frames: 14, fps: 20, loop: false, contact: 5 / 13, ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...FIST }],
    [3 / 13, { feet: { L: ft(0.05, 0.02), R: ft(-0.05, 0.14, 0.4, 0.28) }, root: { pitch: -0.12, y: -0.02 }, spine: { pitch: -0.2 }, ...FIST }, 'out'],
    [5 / 13, { feet: { L: ft(0.05, 0.0, 0, 0, 0.3), R: ft(-0.05, 0.38, 1.2, 0.62) }, root: { pitch: -0.28, z: -0.02 }, spine: { pitch: -0.3 }, head: { pitch: 0.15 }, armR: { pitch: 0.5, roll: 0.6, elbow: 1.4, hand: 'fist' }, armL: { pitch: 1.0, roll: 0.3, elbow: 1.9, hand: 'fist' }, cloth: 1 }, 'in'],
    [7 / 13, { feet: { L: ft(0.05, 0.0, 0, 0, 0.3), R: ft(-0.05, 0.38, 1.2, 0.62) }, root: { pitch: -0.28, z: -0.02 }, spine: { pitch: -0.3 }, head: { pitch: 0.15 }, armR: { pitch: 0.5, roll: 0.6, elbow: 1.4, hand: 'fist' }, armL: { pitch: 1.0, roll: 0.3, elbow: 1.9, hand: 'fist' } }], // W4 (44): perna estendida de q5 a q7 (o contato não some em 1 quadro)
    [9 / 13, { feet: { L: ft(0.05, 0.0), R: ft(-0.05, 0.18, 0.3, 0.2) }, root: { pitch: -0.1 }, spine: { pitch: -0.1 }, ...FIST }, 'out'],
    [1, { ...S0, ...FIST }, 'inOut'],
  ], c), face: angry };
  // tiros: pistola com as duas mãos (o cano sobe no coice) e arma longa no ombro (o ombro recua)
  const PIST = { armR: { pitch: 1.55, roll: -0.05, elbow: 0.08, twist: 0.2, hand: 'grip' }, armL: { pitch: 1.5, roll: -0.2, elbow: 0.4, twist: -0.4, hand: 'grip' } };
  A.shoot_pistol = { frames: 10, fps: 20, loop: false, contact: 0.12, ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...PIST }], [0.12, { ...S0, ...PIST }],
    [0.22, { ...S0, root: { z: -0.015 }, spine: { pitch: -0.05 }, head: { pitch: -0.05 }, armR: { ...PIST.armR, pitch: 1.88, elbow: 0.2 }, armL: { ...PIST.armL, pitch: 1.8, elbow: 0.5 } }, 'out'],
    [0.5, { ...S0, ...PIST }, 'inOut'], [1, { ...S0, ...PIST }],
  ], c), face: t => ({ expr: 'angry', blink: t > 0.12 && t < 0.25 ? 0.55 : 0 }) };
  const RIFLE = { armR: { pitch: 1.0, roll: 0.45, elbow: 1.05, twist: -0.2, hand: 'grip' }, armL: { pitch: 1.35, roll: -0.25, elbow: 0.45, twist: -0.5, hand: 'grip' }, head: { pitch: 0.12, roll: 0.12 } };
  A.shoot_rifle = { frames: 10, fps: 20, loop: false, contact: 0.12, ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...RIFLE }], [0.12, { ...S0, ...RIFLE }],
    [0.22, { ...S0, root: { z: -0.04, y: -0.01 }, spine: { pitch: -0.1, yaw: 0.08 }, armR: { ...RIFLE.armR, pitch: 1.12, elbow: 1.15 }, armL: { ...RIFLE.armL, pitch: 1.5 }, head: { pitch: 0.05, roll: 0.12 } }, 'out'],
    [0.55, { ...S0, ...RIFLE }, 'inOut'], [1, { ...S0, ...RIFLE }],
  ], c), face: t => ({ expr: 'angry', blink: t > 0.12 && t < 0.25 ? 1 : 0 }) };

  // ================================================================ reações pelo lado atingido
  A.hurt_back = { frames: 12, fps: 18, loop: false, ik: true, pose: (t, c) => L(t, [
    [0, {}],
    [0.22, { root: { z: 0.06, y: -0.02 }, spine: { pitch: -0.3 }, head: { pitch: -0.42 }, ...both({ pitch: -0.35, roll: 0.55, elbow: 0.5, hand: 'open' }), hairSwing: -0.5 }, 'out'],
    [0.55, { feet: { L: ft(0.07, 0.2), R: ft(-0.06, -0.02) }, root: { z: 0.1, y: -0.05 }, spine: { pitch: 0.3 }, head: { pitch: 0.2 }, armL: { pitch: 0.6, roll: 0.4, elbow: 0.8, hand: 'open' }, armR: { pitch: 0.5, roll: 0.4, elbow: 0.8, hand: 'open' } }, 'inOut'],
    [1, {}, 'inOut'],
  ], c), face: () => ({ expr: 'pain' }) };
  // atingido pela ESQUERDA: o golpe empurra para a direita, o tronco torce e o braço esquerdo protege
  const side = s => (t, c) => L(t, [
    [0, {}],
    [0.22, { root: { x: -0.06 * s, y: -0.03, roll: -0.12 * s }, spine: { roll: -0.24 * s, yaw: -0.38 * s, pitch: 0.06 }, head: { roll: -0.32 * s, yaw: -0.35 * s, pitch: 0.1 }, [s > 0 ? 'armL' : 'armR']: { pitch: 0.9, roll: 0.4, elbow: 1.7, twist: -0.4, hand: 'fist' }, [s > 0 ? 'armR' : 'armL']: { pitch: 0.35, roll: 0.7, elbow: 0.5, hand: 'open' }, hairSwing: 0.5 * s }, 'out'],
    [0.55, { feet: { L: ft(0.07 - 0.08 * s, 0.0), R: ft(-0.07 - 0.08 * s, -0.04) }, root: { x: -0.1 * s, y: -0.05, roll: -0.06 * s }, spine: { roll: -0.1 * s, yaw: -0.15 * s, pitch: 0.18 }, head: { roll: -0.1 * s, pitch: 0.15 }, [s > 0 ? 'armL' : 'armR']: { pitch: 0.7, roll: 0.3, elbow: 1.5, hand: 'claw' } }, 'inOut'],
    [1, {}, 'inOut'],
  ], c);
  A.hurt_l = { frames: 12, fps: 18, loop: false, ik: true, pose: side(1), face: () => ({ expr: 'pain' }) };
  A.hurt_r = { frames: 12, fps: 18, loop: false, ik: true, pose: side(-1), face: () => ({ expr: 'pain' }) };
  // golpe pesado de frente: recua dois passos agitando os braços
  A.stagger = { frames: 16, fps: 16, loop: false, ik: true, pose: (t, c) => L(t, [
    [0, {}],
    [0.2, { root: { z: -0.08, y: -0.04 }, spine: { pitch: -0.35 }, head: { pitch: -0.45 }, ...both({ pitch: 0.95, roll: 0.95, elbow: 0.6, hand: 'open' }), hairSwing: 0.6 }, 'out'],
    [0.5, { feet: { L: ft(0.08, -0.16), R: ft(-0.08, -0.3) }, root: { z: -0.16, y: -0.07 }, spine: { pitch: 0.3 }, head: { pitch: 0.2 }, armL: { pitch: 0.5, roll: 0.5, elbow: 0.9, hand: 'claw' }, armR: { pitch: 0.4, roll: 0.6, elbow: 0.7, hand: 'open' } }, 'inOut'],
    [1, { feet: { L: ft(0.07, -0.14), R: ft(-0.07, -0.26) }, root: { z: -0.15 } }, 'inOut'],
  ], c), face: () => ({ expr: 'pain', mouth: 0.5 }) };

  // ================================================================ FINALIZAÇÕES — quem executa
  // W4 (44): mesmos tempos de antes; acrescenta o IK da lâmina (B(az, el)) nas batidas e `yaw` com o sinal corrigido (positivo = ombro direito à frente)
  // agarra o ombro com a esquerda e estoca três vezes; no fim rasga para cima (2 s)
  A.gk_grab_stab = { frames: 40, fps: 20, loop: false, ik: true, pose: (t, c) => {
    const grab = { pitch: 1.3, roll: -0.1, elbow: 0.55, twist: -0.3, hand: 'claw' };
    const cock = { feet: LUNGE, root: { z: -0.03, y: -0.06 }, spine: { yaw: -0.3, pitch: 0.2 }, armL: grab, armR: { pitch: 0.55, elbow: 1.6, twist: -0.2, hand: 'grip', ...B(0, 20) } };
    const stab = { feet: LUNGE, root: { z: -0.03, y: -0.08 }, spine: { yaw: 0.3, pitch: 0.3 }, armL: { ...grab, elbow: 0.8 }, armR: { pitch: 1.3, elbow: 0.15, twist: 0.1, hand: 'grip', ...B(0, -10) } };
    return L(t, [[0, { ...S0, ...G1B }], [0.1, cock, 'out'], [0.175, stab, 'in'], [0.27, cock, 'out'], [0.375, stab, 'in'], [0.47, cock, 'out'], [0.575, stab, 'in'],
      [0.68, { ...stab, armR: { pitch: 1.1, elbow: 0.5, twist: -0.85, hand: 'grip', ...B(0, 10) }, spine: { yaw: 0.1, pitch: 0.34 } }],
      [0.75, { ...stab, root: { z: -0.03, y: -0.03 }, spine: { yaw: 0.2, pitch: 0.1 }, armR: { pitch: 2.0, elbow: 0.3, twist: 0.15, hand: 'grip', ...B(0, 60) }, armL: { ...grab, pitch: 1.2 } }, 'in'],
      [1, { ...S0, ...G1B }, 'inOut']], c);
  }, face: rage };
  // por trás: segura a testa com a esquerda e corta a garganta da esquerda para a direita (1,6 s): a lâmina varre az −80° → +20° → +80°
  A.gk_throat = { frames: 32, fps: 20, loop: false, ik: true, pose: (t, c) => {
    const hold = { pitch: 1.5, roll: -0.55, elbow: 1.45, twist: -0.6, hand: 'claw' };
    return L(t, [[0, { ...S0, ...G1B }],
      [0.2, { feet: LUNGE, root: { z: 0.0 }, spine: { pitch: 0.1, yaw: -0.15 }, armL: hold, armR: { pitch: 1.50, roll: 0.75, elbow: 1.10, twist: 1.30, hand: 'grip', ...B(-90, 30) } }, 'out'],
      [0.3, { feet: LUNGE, root: { z: 0.0 }, spine: { pitch: 0.06, yaw: -0.2 }, head: { pitch: 0.1 }, armL: { ...hold, elbow: 1.6 }, armR: { pitch: 1.55, roll: 0.85, elbow: 0.95, twist: 1.40, hand: 'grip', ...B(-85, 35) } }],
      [0.355, { feet: LUNGE, root: { z: 0.0, y: -0.02 }, spine: { pitch: 0.09, yaw: 0.1 }, armL: { ...hold, elbow: 1.6 }, armR: { pitch: 1.20, roll: -0.10, elbow: 0.65, twist: 0.95, hand: 'grip', ...B(-40, 35) } }, 'linear'],
      [0.387, { feet: LUNGE, root: { z: 0.0, y: -0.03 }, spine: { pitch: 0.12, yaw: 0.4 }, armL: { ...hold, elbow: 1.6 }, armR: { pitch: 1.25, roll: -0.40, elbow: 0.70, twist: 0.30, hand: 'grip', ...B(10, 10) } }, 'linear'],
      [0.6, { feet: LUNGE, root: { z: 0.0, y: -0.03 }, spine: { pitch: 0.1, yaw: 0.45 }, armL: { pitch: 1.0, roll: 0.0, elbow: 0.9, hand: 'open' }, armR: { twist: -1.40, pitch: 1.20, roll: -0.80, elbow: 0.35, hand: 'grip', ...B(80, 25) } }, 'out'],
      [1, { ...S0, ...G1B }, 'inOut']], c);
  }, face: () => ({ expr: 'angry', mouth: 0.1 }) };
  // empala com as duas mãos, segura, e chuta a vítima para fora da lâmina (1,8 s; estocada em 0,14, chute em 0,72)
  A.gk_impale = { frames: 36, fps: 20, loop: false, ik: true, pose: (t, c) => {
    const aL = { ...GR, pitch: 1.5, roll: -0.2, elbow: 0.2, twist: -0.3, hand: 'grip' };
    return L(t, [[0, { ...S0, ...G2BH }],
      [0.08, { ...S0, root: { z: -0.04, y: -0.04 }, spine: { yaw: -0.25 }, armR: { roll: 0.10, pitch: 0.60, elbow: 1.45, twist: -0.20, hand: 'grip', ...B(0, 25) }, armL: { ...GR, pitch: 0.9, elbow: 1.4, hand: 'grip' } }, 'out'],
      [0.14, { feet: DEEP, root: { z: -0.04, y: -0.1 }, spine: { pitch: 0.3, yaw: 0.1 }, head: { pitch: 0.1 }, armR: { roll: 0.10, pitch: 1.45, elbow: 0.12, twist: 0.10, hand: 'grip', ...B(0, -10) }, armL: aL, cloth: 1 }, 'in'],
      [0.5, { feet: DEEP, root: { z: -0.04, y: -0.09 }, spine: { pitch: 0.24, yaw: 0.05 }, head: { pitch: 0.05 }, armR: { roll: 0.10, pitch: 1.45, elbow: 0.12, twist: 0.10, hand: 'grip', ...B(0, -10) }, armL: aL }],
      [0.62, { feet: { L: ft(0.07, 0.06), R: ft(-0.05, 0.12, 0.4, 0.28) }, root: { pitch: -0.1 }, spine: { pitch: -0.08 }, armR: { roll: 0.10, pitch: 1.45, elbow: 0.00, twist: -0.10, hand: 'grip', ...B(0, 5) }, armL: aL }, 'out'],
      [0.72, { feet: { L: ft(0.06, 0.02, 0, 0, 0.3), R: ft(-0.05, 0.42, 1.1, 0.5) }, root: { pitch: -0.25, z: -0.05 }, spine: { pitch: -0.2 }, armR: { roll: 0.10, pitch: 1.00, elbow: 0.50, twist: 0.05, hand: 'grip', ...B(0, 25) }, armL: { ...GR, pitch: 1.0, elbow: 0.7, hand: 'grip' }, cloth: 1 }, 'in'],
      [0.85, { ...S0, root: { z: -0.05 }, ...G2BH }, 'out'],
      [1, { ...S0, ...G2BH }]], c);
  }, face: rage };
  // gira 360° e corta na altura do pescoço (1,2 s; corte em 0,55): a lâmina acompanha o giro do corpo (az relativo + yaw da volta)
  A.gk_spin_slash = { frames: 24, fps: 20, loop: false, ik: true, pose: (t, c) => {
    const spin = Math.min(1, t / 0.5);
    const yaw = spin * Math.PI * 2 * (1 - (1 - spin) * (1 - spin)) / 1; // acelera e chega a uma volta inteira
    const base = L(t, [[0, { ...S0, ...G1B }],
      [0.25, { feet: { L: ft(0.08, 0.04), R: ft(-0.08, -0.04) }, root: { y: -0.06 }, spine: { pitch: 0.1 }, armR: { pitch: 1.35, roll: 1.40, elbow: 0.35, twist: 1.40, hand: 'grip', ...B(-90, 10) }, armL: { pitch: 1.0, roll: 0.9, elbow: 0.4, hand: 'open' }, cloth: 1, hairSwing: 0.8 }, 'in'],
      [0.55, { feet: LUNGE, root: { y: -0.08, z: 0.0 }, spine: { yaw: 0.5, pitch: 0.12 }, armR: { pitch: 1.50, roll: -0.90, elbow: 0.10, twist: 0.75, hand: 'grip', ...B(0, 0) }, armL: { pitch: 0.4, roll: 0.9, elbow: 0.4, hand: 'open' }, hairSwing: -0.6, cloth: 1 }, 'in'],
      [0.75, { feet: LUNGE, root: { y: -0.08, z: 0.0 }, spine: { yaw: 0.65, pitch: 0.15 }, armR: { twist: -1.05, pitch: 1.30, roll: -1.20, elbow: 0.00, hand: 'grip', ...B(60, -5) }, armL: { pitch: 0.4, roll: 0.8, elbow: 0.5, hand: 'open' } }],
      [1, { ...S0, ...G1B }, 'inOut']], c);
    const sy = t < 0.5 ? yaw : 0;
    base.root = { ...base.root, yaw: (base.root?.yaw || 0) + sy };
    base.armR = { ...base.armR, bladeAz: (base.armR.bladeAz || 0) + sy }; // W4: o alvo da lâmina está no referencial do token; durante a volta ela gira junto
    return base;
  }, face: rage };
  // golpe por cima enorme: ergue a arma por muito tempo e desce rachando (1,4 s; impacto em 0,44)
  A.gk_overhead_big = { frames: 28, fps: 20, loop: false, ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G2BH }],
    [0.3, { feet: { L: ft(0.1, 0.0), R: ft(-0.1, -0.12, -0.2) }, root: { pitch: -0.08, y: 0.0 }, spine: { pitch: -0.4 }, head: { pitch: -0.25 }, armR: { twist: 0.30, pitch: 2.80, roll: 0.55, elbow: 1.60, hand: 'grip', ...B(20, 175) }, armL: { ...GR, pitch: 3.05, roll: 0.0, elbow: 1.65, hand: 'grip' }, hairLift: 0.4 }, 'out'],
    [0.38, { feet: { L: ft(0.1, 0.0), R: ft(-0.1, -0.12, -0.2) }, root: { pitch: -0.1 }, spine: { pitch: -0.45 }, head: { pitch: -0.3 }, armR: { twist: 0.40, pitch: 2.75, roll: 0.55, elbow: 1.70, hand: 'grip', ...B(15, 185) }, armL: { ...GR, pitch: 3.1, elbow: 1.7, hand: 'grip' }, hairLift: 0.45 }],
    [0.44, { feet: DEEP, root: { y: -0.13, pitch: 0.1, z: 0.0 }, spine: { pitch: 0.46 }, head: { pitch: 0.18 }, armR: { twist: -0.40, roll: 0.10, pitch: 0.95, elbow: 0.10, hand: 'grip', ...B(0, -10) }, armL: { ...GR, pitch: 0.9, elbow: 0.15, hand: 'grip' }, cloth: 1, hairSwing: 0.5 }, 'in'],
    [0.7, { feet: DEEP, root: { y: -0.14, pitch: 0.12, z: 0.0 }, spine: { pitch: 0.5 }, head: { pitch: 0.18 }, armR: { twist: 0.30, roll: 0.10, pitch: 0.60, elbow: 0.20, hand: 'grip', ...B(0, -45) }, armL: { ...GR, pitch: 0.55, elbow: 0.25, hand: 'grip' } }],
    [1, { ...S0, ...G2BH }, 'inOut'],
  ], c), face: rage };
  // de baixo para cima (taco/maça/soco): agacha e explode para cima (1,0 s; impacto em 0,45); com arma a lâmina vai de el −40° a +45°
  const upper = (hand) => (t, c) => { const f = hand === 'fist', AR = (fist, blade) => (f ? fist : blade); return L(t, [
    [0, { ...S0, ...(f ? FIST : G2B) }],
    [0.3, { feet: { L: ft(0.09, 0.12), R: ft(-0.09, -0.14, -0.3) }, root: { y: -0.16, yaw: -0.3, pitch: 0.2 }, spine: { pitch: 0.45, yaw: -0.45 }, head: { pitch: 0.2 }, armR: AR({ pitch: 0.2, roll: 0.5, elbow: 0.5, hand: 'fist' }, { pitch: 0.1, roll: 0.9, elbow: 0.5, twist: -1.3, hand: 'grip', ...B(0, -40) }), armL: { pitch: f ? 1.0 : 0.3, roll: 0.2, elbow: f ? 2.0 : 0.6, hand: hand || 'grip' } }, 'out'],
    [0.45, { feet: { L: ft(0.07, 0.16), R: ft(-0.07, -0.08, -0.6, 0.02) }, root: { y: 0.02, yaw: 0.2, pitch: -0.1, z: -0.05 }, spine: { pitch: -0.25, yaw: 0.3 }, head: { pitch: -0.2 }, armR: AR({ pitch: 2.7, roll: -0.2, elbow: 0.9, hand: 'fist' }, { pitch: 2.6, roll: 0.2, elbow: 0.2, twist: 1.2, hand: 'grip', ...B(0, 45) }), armL: { pitch: f ? 0.9 : 2.5, roll: 0.3, elbow: f ? 2.0 : 0.3, hand: hand || 'grip' }, cloth: 1, hairLift: 0.5 }, 'in'],
    [0.65, { feet: { L: ft(0.07, 0.16), R: ft(-0.07, -0.08, -0.3) }, root: { yaw: 0.2, z: 0.0 }, spine: { pitch: -0.15, yaw: 0.3 }, armR: AR({ pitch: 2.4, roll: -0.3, elbow: 0.4, hand: 'fist' }, { pitch: 2.4, roll: -0.3, elbow: 0.2, twist: 0.35, hand: 'grip', ...B(-15, 60) }), armL: { pitch: f ? 0.9 : 2.2, elbow: f ? 2.0 : 0.4, hand: hand || 'grip' } }],
    [1, { ...S0, ...(f ? FIST : G2BH) }, 'inOut'],
  ], c); };
  A.gk_uppercut = { frames: 20, fps: 20, loop: false, ik: true, pose: upper(null), face: rage };
  A.gk_uppercut_fist = { frames: 20, fps: 20, loop: false, ik: true, pose: upper('fist'), face: rage };
  // lança: depois de empalar, ergue a vítima e segura no alto (1,6 s)
  A.gk_lift = { frames: 32, fps: 20, loop: false, ik: true, pose: (t, c) => L(t, [
    [0, { feet: DEEP, root: { z: -0.04, y: -0.09 }, spine: { pitch: 0.24 }, armR: { roll: 0.10, pitch: 1.40, elbow: 0.30, twist: 0.20, hand: 'grip', ...B(0, 0) }, armL: { ...GR, pitch: 1.5, roll: -0.15, elbow: 0.05, hand: 'grip' } }],
    [0.4, { feet: { L: ft(0.09, 0.12), R: ft(-0.09, -0.18, -0.3) }, root: { y: -0.12, z: 0.0, pitch: -0.1 }, spine: { pitch: -0.3 }, head: { pitch: -0.35 }, armR: { roll: 0.20, pitch: 1.80, elbow: 0.30, twist: 0.60, hand: 'grip', ...B(-10, 50) }, armL: { ...GR, pitch: 2.2, roll: -0.1, elbow: 0.3, hand: 'grip' } }, 'inOut'],
    [0.85, { feet: { L: ft(0.09, 0.12), R: ft(-0.09, -0.18, -0.3) }, root: { y: -0.14, z: 0.0, pitch: -0.12 }, spine: { pitch: -0.34 }, head: { pitch: -0.4 }, armR: { roll: 0.10, pitch: 1.95, elbow: 0.30, twist: 0.45, hand: 'grip', ...B(0, 70) }, armL: { ...GR, pitch: 2.25, roll: -0.1, elbow: 0.32, hand: 'grip' } }],
    [1, { feet: DEEP, root: { y: -0.12, pitch: 0.15 }, spine: { pitch: 0.5 }, armR: { roll: 0.10, pitch: 0.90, elbow: 0.30, twist: 0.30, hand: 'grip', ...B(0, 10) }, armL: { ...GR, pitch: 1.0, elbow: 0.2, hand: 'grip' } }, 'in'],
  ], c), face: rage };
  // estocada para baixo com as duas mãos (prega no chão) (1,0 s; impacto em 0,4): a lâmina desce de el 100° a −75°
  A.gk_stab_down = { frames: 20, fps: 20, loop: false, ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G2BH }],
    [0.25, { feet: { L: ft(0.1, 0.12), R: ft(-0.1, -0.1, -0.2) }, spine: { pitch: -0.15 }, armR: { twist: 0.45, roll: 0.10, pitch: 2.40, elbow: 1.20, hand: 'grip', ...B(0, 130) }, armL: { ...GR, pitch: 2.75, elbow: 1.25, hand: 'grip' } }, 'out'],
    [0.4, { feet: { L: ft(0.1, 0.22), R: ft(-0.1, -0.12, -0.3) }, root: { y: -0.3, pitch: 0.3, z: -0.1 }, spine: { pitch: 0.75 }, head: { pitch: 0.5 }, armR: { twist: 0.65, roll: 0.00, pitch: 0.90, elbow: 0.05, hand: 'grip', ...B(0, -75) }, armL: { ...GR, pitch: 0.95, elbow: 0.1, hand: 'grip' }, cloth: 1 }, 'in'],
    [0.75, { feet: { L: ft(0.1, 0.22), R: ft(-0.1, -0.12, -0.3) }, root: { y: -0.32, pitch: 0.32, z: -0.1 }, spine: { pitch: 0.78 }, head: { pitch: 0.5 }, armR: { twist: 0.30, roll: 0.10, pitch: 0.95, elbow: 0.10, hand: 'grip', ...B(0, -75) }, armL: { ...GR, pitch: 0.9, elbow: 0.15, hand: 'grip' } }],
    [1, { ...S0, ...G2BH }, 'inOut'],
  ], c), face: rage };
  // pistola apontada para baixo (vítima de joelhos), segura e atira (1,4 s; tiro em 0,4)
  A.gk_aim_down = { frames: 28, fps: 20, loop: false, ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...G1 }],
    [0.25, { feet: { L: ft(0.07, 0.14), R: ft(-0.07, -0.08) }, spine: { pitch: 0.12 }, head: { pitch: 0.35 }, armR: { pitch: 1.15, roll: -0.05, elbow: 0.05, twist: 0.2, hand: 'grip' }, armL: { pitch: 0.4, roll: 0.3, elbow: 0.5, hand: 'relax' } }, 'out'],
    [0.4, { feet: { L: ft(0.07, 0.14), R: ft(-0.07, -0.08) }, spine: { pitch: 0.12 }, head: { pitch: 0.35 }, armR: { pitch: 1.15, roll: -0.05, elbow: 0.05, twist: 0.2, hand: 'grip' }, armL: { pitch: 0.4, roll: 0.3, elbow: 0.5, hand: 'relax' } }],
    [0.47, { feet: { L: ft(0.07, 0.14), R: ft(-0.07, -0.08) }, root: { z: -0.01 }, spine: { pitch: 0.06 }, head: { pitch: 0.3 }, armR: { pitch: 1.5, roll: -0.05, elbow: 0.25, twist: 0.2, hand: 'grip' }, armL: { pitch: 0.4, roll: 0.3, elbow: 0.5, hand: 'relax' } }, 'out'],
    [0.7, { feet: { L: ft(0.07, 0.14), R: ft(-0.07, -0.08) }, spine: { pitch: 0.1 }, head: { pitch: 0.3 }, armR: { pitch: 1.2, roll: -0.05, elbow: 0.1, hand: 'grip' }, armL: { pitch: 0.4, roll: 0.3, elbow: 0.5, hand: 'relax' } }, 'inOut'],
    [1, { ...S0, ...G1 }, 'inOut'],
  ], c), face: () => ({ expr: 'neutral', blink: 0 }) };
  // coronhada com a arma longa (a coronha vai à frente na altura do rosto) (1,0 s; impacto em 0,35)
  A.gk_buttstroke = { frames: 20, fps: 20, loop: false, ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...RIFLE }],
    [0.2, { ...S0, root: { yaw: -0.3 }, spine: { yaw: -0.45, pitch: -0.05 }, armR: { pitch: 0.4, roll: 0.5, elbow: 1.7, hand: 'grip' }, armL: { pitch: 1.2, roll: 0.3, elbow: 1.0, hand: 'grip' } }, 'out'],
    [0.35, { feet: LUNGE, root: { yaw: 0.15, z: 0.0, y: -0.06 }, spine: { yaw: 0.3, pitch: 0.15 }, armR: { pitch: 1.6, roll: 0.0, elbow: 0.6, hand: 'grip' }, armL: { pitch: 1.3, roll: -0.3, elbow: 0.9, hand: 'grip' }, cloth: 1 }, 'in'],
    [0.6, { feet: LUNGE, root: { yaw: 0.15, z: 0.0, y: -0.05 }, spine: { yaw: 0.3, pitch: 0.12 }, armR: { pitch: 1.4, elbow: 0.7, hand: 'grip' }, armL: { pitch: 1.2, roll: -0.3, elbow: 1.0, hand: 'grip' } }],
    [1, { ...S0, ...RIFLE }, 'inOut'],
  ], c), face: rage };
  // pisão (vítima no chão) (1,0 s; impacto em 0,42)
  A.gk_stomp = { frames: 20, fps: 20, loop: false, ik: true, pose: (t, c) => L(t, [
    [0, { ...S0, ...FIST }],
    [0.3, { feet: { L: ft(0.06, 0.0), R: ft(-0.06, 0.22, 0.2, 0.42) }, root: { pitch: -0.05, y: 0.02 }, spine: { pitch: 0.15 }, head: { pitch: 0.45 }, armR: { pitch: 0.4, roll: 0.6, elbow: 0.8, hand: 'fist' }, armL: { pitch: 0.5, roll: 0.5, elbow: 1.0, hand: 'fist' } }, 'out'],
    [0.42, { feet: { L: ft(0.06, 0.0), R: ft(-0.06, 0.3, -0.1, 0.0) }, root: { y: -0.08, pitch: 0.1 }, spine: { pitch: 0.3 }, head: { pitch: 0.5 }, armR: { pitch: 0.2, roll: 0.7, elbow: 0.6, hand: 'fist' }, armL: { pitch: 0.3, roll: 0.6, elbow: 0.7, hand: 'fist' }, cloth: 1 }, 'in'],
    [0.7, { feet: { L: ft(0.06, 0.0), R: ft(-0.06, 0.28) }, root: { y: -0.06 }, spine: { pitch: 0.25 }, head: { pitch: 0.45 }, ...FIST }],
    [1, { ...S0, ...FIST }, 'inOut'],
  ], c), face: rage };
  // por trás: segura a cabeça com as duas mãos e torce de uma vez (1,4 s; estalo em 0,6)
  A.gk_neck_snap = { frames: 28, fps: 20, loop: false, ik: true, pose: (t, c) => {
    const grabL = { pitch: 1.55, roll: -0.45, elbow: 1.2, twist: -0.6, hand: 'claw' }, grabR = { pitch: 1.55, roll: -0.45, elbow: 1.2, twist: -0.6, hand: 'claw' };
    return L(t, [[0, { ...S0, ...FIST }],
      [0.3, { feet: LUNGE, root: { z: 0.05 }, spine: { pitch: 0.08 }, armL: grabL, armR: grabR }, 'out'],
      [0.52, { feet: LUNGE, root: { z: 0.05, yaw: -0.12 }, spine: { pitch: 0.06, yaw: -0.25 }, armL: { ...grabL, pitch: 1.45 }, armR: { ...grabR, pitch: 1.65 } }],
      [0.6, { feet: LUNGE, root: { z: 0.05, yaw: 0.2 }, spine: { pitch: 0.1, yaw: 0.5 }, armL: { ...grabL, pitch: 1.7, roll: -0.2 }, armR: { ...grabR, pitch: 1.35, roll: -0.7 } }, 'in'],
      [0.8, { feet: LUNGE, root: { z: 0.03, yaw: 0.15 }, spine: { pitch: 0.05, yaw: 0.4 }, armL: { pitch: 0.8, roll: 0.2, elbow: 1.0, hand: 'open' }, armR: { pitch: 0.7, roll: 0.3, elbow: 1.0, hand: 'open' } }, 'out'],
      [1, { ...S0, ...FIST }, 'inOut']], c);
  }, face: () => ({ expr: 'angry', mouth: 0 }) };

  // ================================================================ FINALIZAÇÕES — vítima
  const dead = (t) => ({ expr: t > 0.6 ? 'dead' : 'pain', mouth: 0.4 });
  // de joelhos, tronco caído, braços pendurados (fica até o fim)
  A.gkv_kneel = { frames: 16, fps: 12, loop: false, hold: true, holdMax: 8, ik: true, pose: (t, c) => L(t, [
    [0, {}],
    [0.4, { root: { y: -0.12, pitch: 0.1 }, spine: { pitch: 0.3 }, head: { pitch: 0.3 }, ...both({ pitch: 0.4, roll: 0.3, elbow: 0.6, hand: 'open' }) }, 'out'],
    [1, { root: { y: -0.32, pitch: 0.06, z: -0.02 }, clampRoot: false, feet: { L: ft(0.08, -0.22, -1.25, 0.0, 1.0), R: ft(-0.08, -0.24, -1.25, 0.0, 1.0) }, spine: { pitch: 0.38 }, head: { pitch: 0.45, roll: 0.15 }, ...both({ pitch: 0.12, roll: 0.25, elbow: 0.35, hand: 'open', curl: 0.4 }) }, 'inOut'],
  ], c), face: t => ({ expr: 'pain', mouth: 0.3, blink: t > 0.5 ? 0.5 : 0 }) };
  // dobrado na barriga, mãos na ferida, tremendo
  A.gkv_gut = { frames: 24, fps: 12, loop: false, hold: true, holdMax: 8, ik: true, pose: (t, c) => {
    const tr = Math.sin(t * Math.PI * 22) * 0.02;
    return L(t, [[0, {}],
      [0.2, { root: { z: -0.04, y: -0.05 }, spine: { pitch: 0.55 + tr }, head: { pitch: 0.2 }, ...both({ pitch: 0.6, roll: -0.1, elbow: 1.6, twist: -0.5, hand: 'claw' }) }, 'out'],
      [1, { feet: { L: ft(0.08, 0.04), R: ft(-0.06, -0.06) }, root: { z: -0.05, y: -0.12 }, spine: { pitch: 0.75 + tr }, head: { pitch: -0.1, roll: tr * 4 }, ...both({ pitch: 0.55, roll: -0.15, elbow: 1.75, twist: -0.6, hand: 'claw' }) }, 'inOut']], c);
  }, face: dead };
  // garganta: cabeça puxada para trás, mãos subindo ao pescoço
  A.gkv_throat = { frames: 24, fps: 14, loop: false, hold: true, holdMax: 8, ik: true, pose: (t, c) => L(t, [
    [0, {}],
    [0.3, { spine: { pitch: -0.18 }, head: { pitch: -0.55 }, ...both({ pitch: 0.4, roll: 0.3, elbow: 0.5, hand: 'open' }) }, 'out'],
    [0.55, { spine: { pitch: -0.1 }, head: { pitch: -0.3, roll: 0.1 }, ...both({ pitch: 1.0, roll: -0.25, elbow: 2.2, twist: -0.6, hand: 'claw' }) }, 'inOut'],
    [1, { root: { y: -0.08 }, spine: { pitch: 0.25 }, head: { pitch: 0.35, roll: 0.25 }, ...both({ pitch: 0.95, roll: -0.25, elbow: 2.25, twist: -0.6, hand: 'claw' }) }, 'inOut'],
  ], c), face: dead };
  // empalado: curvado sobre a lâmina, braços abertos/caídos, espasmos
  A.gkv_impaled = { frames: 24, fps: 14, loop: false, hold: true, holdMax: 8, ik: true, pose: (t, c) => {
    const sp = Math.sin(t * Math.PI * 16) * 0.03 * (1 - t);
    return L(t, [[0, {}],
      [0.15, { root: { z: -0.03, y: -0.02 }, spine: { pitch: 0.45 }, head: { pitch: -0.25 }, ...both({ pitch: 0.9, roll: 0.7, elbow: 0.4, hand: 'open' }), hairSwing: 0.4 }, 'out'],
      [1, { root: { y: -0.06 + sp }, spine: { pitch: 0.5 + sp }, head: { pitch: 0.35, roll: 0.2 }, armL: { pitch: 0.35, roll: 0.35, elbow: 0.4, hand: 'open', curl: 0.3 }, armR: { pitch: 0.7, roll: -0.1, elbow: 1.2, hand: 'claw' } }, 'inOut']], c);
  }, face: dead };
  // tiro na cabeça: a cabeça vai para trás, o corpo arqueia e desaba (a "morte" do coreógrafo deita depois)
  A.gkv_headshot = { frames: 12, fps: 18, loop: false, hold: true, holdMax: 8, ik: true, pose: (t, c) => L(t, [
    [0, { root: { y: -0.32 }, clampRoot: false, feet: { L: ft(0.08, -0.22, -1.25, 0.0, 1.0), R: ft(-0.08, -0.24, -1.25, 0.0, 1.0) }, spine: { pitch: 0.38 }, head: { pitch: 0.45 }, ...both({ pitch: 0.12, roll: 0.25, elbow: 0.35, hand: 'open' }) }],
    [0.25, { root: { y: -0.3, pitch: -0.14 }, clampRoot: false, feet: { L: ft(0.08, -0.22, -1.25, 0.0, 1.0), R: ft(-0.08, -0.24, -1.25, 0.0, 1.0) }, spine: { pitch: -0.28 }, head: { pitch: -0.55 }, ...both({ pitch: 0.4, roll: 0.8, elbow: 0.3, hand: 'open' }), hairSwing: -0.8 }, 'out'],
    [1, { root: { y: -0.36, pitch: -0.1 }, clampRoot: false, feet: { L: ft(0.08, -0.22, -1.25, 0.0, 1.0), R: ft(-0.08, -0.24, -1.25, 0.0, 1.0) }, spine: { pitch: 0.1 }, head: { pitch: 0.6, roll: 0.4 }, ...both({ pitch: 0.05, roll: 0.35, elbow: 0.2, hand: 'open', curl: 0.3 }) }, 'inOut'],
  ], c), face: () => ({ expr: 'dead', mouth: 0.4 }) };
  // erguido na lança: pernas balançando, braços moles
  A.gkv_lifted = { frames: 24, fps: 10, loop: true, ground: false, pose: (t, c) => {
    const s = Math.sin(t * Math.PI * 2);
    return K.P({ root: { pitch: 0.25 }, spine: { pitch: 0.55 }, head: { pitch: 0.6, roll: 0.25 }, armL: { pitch: 0.2 + 0.06 * s, roll: 0.3, elbow: 0.3, hand: 'open', curl: 0.3 }, armR: { pitch: 0.25 - 0.06 * s, roll: 0.25, elbow: 0.4, hand: 'open', curl: 0.3 }, legL: { pitch: 0.25 + 0.08 * s, knee: 0.5, foot: -0.5 }, legR: { pitch: 0.1 - 0.08 * s, knee: 0.35, foot: -0.5 }, ground: false, hairSwing: 0.3 * s });
  }, face: () => ({ expr: 'dead', mouth: 0.45 }) };
  // pescoço quebrado: cabeça torcida, corpo amolece
  A.gkv_neck = { frames: 14, fps: 16, loop: false, hold: true, holdMax: 8, ik: true, pose: (t, c) => L(t, [
    [0, { spine: { pitch: 0.05 }, head: { pitch: -0.1, yaw: 0.25 }, ...both({ pitch: 0.5, roll: 0.2, elbow: 1.2, hand: 'claw' }) }],
    [0.15, { spine: { pitch: 0.05, yaw: -0.15 }, head: { pitch: 0.3, yaw: -1.35, roll: 0.75 }, ...both({ pitch: 0.4, roll: 0.3, elbow: 0.9, hand: 'open' }) }, 'in'],
    [1, { root: { y: -0.1 }, spine: { pitch: 0.3, yaw: -0.1 }, head: { pitch: 0.55, yaw: -1.4, roll: 0.85 }, ...both({ pitch: 0.08, roll: 0.25, elbow: 0.25, hand: 'open', curl: 0.3 }) }, 'inOut'],
  ], c), face: () => ({ expr: 'dead', mouth: 0.5 }) };
}

/** Animação de ataque do boneco para a trilha de combate (TokenAnimator) conforme a categoria da arma. */
export function attackAnimFor(track, cat) {
  const style = track === 'attack-thrust' ? 'thrust' : track === 'attack-overhead' ? 'overhead' : track === 'attack-slash' ? 'slash' : track === 'attack-ranged' ? 'ranged' : null;
  if (!style || !cat) return null;
  if (style === 'ranged') return cat === 'rifle' ? 'shoot_rifle' : cat === 'pistol' ? 'shoot_pistol' : null;
  switch (cat) {
    case 'short': return style === 'overhead' ? 'atk_blunt_smash' : 'atk_dagger';
    case 'long': return style === 'slash' ? 'atk_sword' : null; // estocada/por cima: as de sempre
    case 'heavy': return style === 'slash' ? 'atk_heavy_sweep' : 'atk_heavy';
    case 'blunt': return style === 'overhead' ? 'atk_blunt_smash' : 'atk_blunt';
    case 'spear': return 'atk_spear';
    case 'unarmed': return style === 'overhead' ? 'atk_kick' : 'atk_jab_cross';
    default: return null;
  }
}

/** Reação ao golpe pelo lado: dir = do alvo para quem bateu (XZ), facing do alvo. heavy → cambaleia. */
export function hurtAnimFor(track, dir, facing) {
  if (track !== 'hit' && track !== 'hit-heavy') return null;
  if (!dir) return track === 'hit-heavy' ? 'stagger' : null;
  let a = Math.atan2(dir.z, dir.x) - (facing || 0);
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  if (Math.abs(a) > 2.2) return 'hurt_back';
  if (track === 'hit-heavy' && Math.abs(a) < 0.9) return 'stagger';
  if (a < -0.7) return 'hurt_l'; // quem bateu está à esquerda (esquerda do personagem = ângulo menor)
  if (a > 0.7) return 'hurt_r';
  return track === 'hit-heavy' ? 'stagger' : null;
}
