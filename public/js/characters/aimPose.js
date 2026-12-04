// V7 (1) — "jogo de cintura": camada de MIRA/OLHAR aplicada sobre qualquer pose do boneco pintado e do personagem de PNG.
// Puro (roda no worker de pintura). Um código curto entra na chave do quadro só quando o token mira/olha — tokens parados
// sem mira continuam com os mesmos quadros de antes (custo zero).
//   código 'A' + tronco(a..g) + inclinação(a..g) + pernas(a..e) + braço(R|L|B|W|-) + modo(m = mirando, l = olhando)
//   - tronco: giro do olhar em relação ao corpo (−70°…+70°, + = para a ESQUERDA do personagem): 62% no tronco, o resto
//     na cabeça; o braço que segura a lanterna completa o que falta (aponta exatamente para onde se olha);
//   - inclinação: para cima/para baixo (−60°…+60°): cabeça, um pouco do tronco e o braço que mira;
//   - pernas: ao andar de lado mirando ("strafe") as pernas seguem o movimento (−60°…+60°) e o tronco volta para a mira;
//   - braço: R/L = braço direito/esquerdo aponta (lanterna ou pistola), B = os dois (pistola + lanterna), W = arma
//     longa nas duas mãos (coronha no ombro), '-' = nenhum (arma branca, mãos livres).
export const AIM_TORSO = [-70, -45, -22, 0, 22, 45, 70].map(d => d * Math.PI / 180);
export const AIM_PITCH = [-60, -40, -20, 0, 20, 40, 60].map(d => d * Math.PI / 180);
export const AIM_LEGS = [-60, -30, 0, 30, 60].map(d => d * Math.PI / 180);
const CH = 'abcdefg';
// V8 (2.1h): olhar só com a CABEÇA (conversa sentado) — 9 níveis de −70° a +70° (+ = para a esquerda do personagem); código 'H' + nível + 'h'
export const HEAD_LEVELS = [-70, -52.5, -35, -17.5, 0, 17.5, 35, 52.5, 70].map(d => d * Math.PI / 180);
const CHH = 'abcdefghi';
export const headCode = i => (i === 4 ? '' : 'H' + CHH[i] + 'h');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Índice do nível mais próximo com histerese (fica no anterior até passar 60% do caminho para o vizinho). */
export function quantize(levels, v, prev = null) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < levels.length; i++) { const d = Math.abs(levels[i] - v); if (d < bd) { bd = d; best = i; } }
  if (prev != null && prev >= 0 && prev < levels.length && prev !== best) {
    const step = Math.abs(levels[Math.min(levels.length - 1, prev + 1)] - levels[Math.max(0, prev - 1)]) / 2 || 0.3;
    if (Math.abs(v - levels[prev]) < step * 0.6) return prev;
  }
  return best;
}

/** Monta o código. ti/pi = índices em AIM_TORSO/AIM_PITCH (0..6), li em AIM_LEGS (0..4). */
export function aimCode(ti, pi, li, arm, aiming) {
  const a = arm || '-';
  if (ti === 3 && pi === 3 && li === 2 && a === '-') return '';
  return 'A' + CH[ti] + CH[pi] + CH[li] + a + (aiming ? 'm' : 'l');
}

export function parseAim(code) {
  if (code && code[0] === 'H' && code.length === 3) { const i = CHH.indexOf(code[1]); return i < 0 ? null : { torso: HEAD_LEVELS[i], pitch: 0, legs: 0, arm: '-', aim: false, headOnly: true }; } // V8 (2.1h)
  if (!code || code[0] !== 'A' || code.length < 6) return null;
  const ti = CH.indexOf(code[1]), pi = CH.indexOf(code[2]), li = CH.indexOf(code[3]);
  if (ti < 0 || pi < 0 || li < 0) return null;
  return { torso: AIM_TORSO[ti], pitch: AIM_PITCH[pi], legs: AIM_LEGS[li] ?? 0, arm: code[4], aim: code[5] === 'm' };
}

/**
 * Ângulos do braço (pitch, roll do esqueleto) que levam o braço estendido do ombro até a direção (x = esquerda do
 * personagem, y = cima, z = frente) no referencial do tronco. s = +1 braço esquerdo, −1 direito (rig.js).
 */
export function armTowards(dx, dy, dz, s) {
  const l = Math.hypot(dx, dy, dz) || 1;
  dx /= l; dy /= l; dz = Math.max(0.05, dz / l);
  let pitch, a;
  if (dy >= 0) { pitch = Math.PI - Math.asin(clamp(dz, -1, 1)); a = Math.atan2(-dx, dy); }
  else { pitch = Math.asin(clamp(dz, -1, 1)); a = Math.atan2(dx, -dy); }
  // rig.js: Ra = rotZ(s·(0,07 + roll)) · rotX(−pitch)
  const roll = s * a - 0.07;
  return { pitch, roll };
}

const dirOf = (yaw, el) => [Math.cos(el) * Math.sin(yaw), Math.sin(el), Math.cos(el) * Math.cos(yaw)];

/** Aplica a camada ao objeto de pose (muda o próprio objeto, trocando só os sub-objetos que mexe). */
export function applyAimPose(pose, code) {
  const A = parseAim(code);
  if (!A || !pose) return pose;
  if (A.headOnly) { pose.head = { ...(pose.head || {}), yaw: ((pose.head || {}).yaw || 0) + A.torso }; return pose; } // V8 (2.1h): só a cabeça gira
  const root = { ...(pose.root || {}) }, spine = { ...(pose.spine || {}) }, head = { ...(pose.head || {}) };
  // pernas para o lado do movimento, tronco de volta para a mira
  if (A.legs) { root.yaw = (root.yaw || 0) + A.legs; spine.yaw = (spine.yaw || 0) - A.legs; }
  // olhar: tronco e cabeça dividem o giro (com um braço apontando, o tronco leva quase tudo — o ombro do esqueleto não
  // gira na horizontal); inclinação principalmente na cabeça
  const armed = A.arm && A.arm !== '-';
  const tY = A.torso * (armed ? 0.88 : 0.62), hY = A.torso - tY;
  spine.yaw = (spine.yaw || 0) + tY;
  head.yaw = (head.yaw || 0) + hY;
  const sp = A.pitch * (A.aim ? 0.16 : 0.08);
  spine.pitch = (spine.pitch || 0) - sp;
  head.pitch = (head.pitch || 0) - A.pitch * (A.aim ? 0.42 : 0.55);
  pose.root = root; pose.spine = spine; pose.head = head;
  // braços: apontam na inclinação que falta (o tronco já inclinou um pouco); "rollAdd" aproxima/afasta a mão do centro
  const el = A.pitch - sp;
  const grip = { hand: 'grip', curl: 0.78, thumb: 0.8, spread: 0, wrist: -0.04 };
  const aimArm = (s, elbow, twist, elOff = 0, rollAdd = 0) => {
    const [x, y, z] = dirOf(0, el + elOff);
    const r = armTowards(x, y, z, s);
    return { ...grip, pitch: r.pitch, roll: r.roll + rollAdd, elbow, twist };
  };
  switch (A.arm) {
    case 'R': pose.armR = { ...(pose.armR || {}), ...aimArm(-1, A.aim ? 0.08 : 0.22, -0.25) }; break;
    case 'L': pose.armL = { ...(pose.armL || {}), ...aimArm(1, A.aim ? 0.08 : 0.22, -0.25) }; break;
    case 'B': // pistola na direita, lanterna/apoio na esquerda (as mãos se encontram à frente do peito)
      pose.armR = { ...(pose.armR || {}), ...aimArm(-1, 0.12, 0.1) };
      pose.armL = { ...(pose.armL || {}), ...aimArm(1, 0.45, -0.35, -0.12, -0.18) };
      break;
    case 'W': // arma longa: cotovelo direito dobrado (coronha no ombro), mão esquerda no guarda-mão
      pose.armR = { ...(pose.armR || {}), ...aimArm(-1, 1.05, -0.2, -0.55, 0.05) };
      pose.armL = { ...(pose.armL || {}), ...aimArm(1, 0.42, -0.5, -0.15, -0.2) };
      break;
    default: break;
  }
  return pose;
}

/**
 * Em que mão (ou onde) fica a lanterna: 'R' | 'L' | 'W' (presa na arma longa) | 'H' (cabeça) | 'C' (peito) | null.
 * armed = 'gun' | 'gun2' | 'bow' | 'blade' | 'pole' | null (empunhadura do boneco).
 */
export function flashlightHand(mount, armed) {
  if (!mount) return null;
  if (mount === 'head') return 'H';
  if (mount === 'chest') return 'C';
  const long = armed === 'gun2' || armed === 'bow';
  if (mount === 'weapon') return long ? 'W' : (armed ? 'L' : 'R');
  if (mount === 'hand_l') return long ? 'W' : 'L';
  // mão direita: com arma na direita, a lanterna passa para a esquerda (arma longa: presa no cano)
  return long ? 'W' : armed ? 'L' : 'R';
}

/** Empunhadura (mesma classificação do boneco) a partir da definição da arma. */
export function armedOf(def) {
  if (!def) return null;
  const k = def.kind;
  if (k === 'firearm') return (def.automatic || (def.range || 0) > 50 || /fuzil|rifle|escopeta|shotgun|sub/i.test(def.name || '')) ? 'gun2' : 'gun';
  if (k === 'bow') return 'bow';
  if (k === 'magic') return 'pole';
  if (k === 'launcher') return 'gun2';
  return 'blade';
}

/** Braço que aponta no código, conforme o modo (mirando/olhando), a arma e a lanterna. */
export function aimArm(aiming, armed, fh) {
  const inHand = fh === 'R' || fh === 'L';
  if (aiming) {
    if (armed === 'gun') return inHand ? 'B' : 'R';
    if (armed === 'gun2' || armed === 'bow') return 'W';
    if (armed) return fh === 'L' ? 'L' : '-';
    return inHand ? fh : '-';
  }
  return inHand ? fh : '-';
}
