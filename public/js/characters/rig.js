// Esqueleto 3D simples do personagem (cinemática direta + IK de 2 ossos) e projeção ortográfica por ângulo de câmera.
// Unidades: altura do corpo = 1. Espaço local: +x = esquerda do personagem, +y = cima, +z = frente.
// A câmera fica na direção (sin θ, 0, cos θ): θ=0 frente, θ=90° lado esquerdo do personagem, 180° costas.
import { clamp, lerp } from './paint/util.js';
import { horrorMeasure } from '../horror/spec.js'; // V5 (W, 115): braços compridos / pescoço do monstro

// ---------------------------------------------------------------- matrizes 3x3 (arrays de 9)
export const I3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function mul(a, b) {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}
export function rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }
export function rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
export function rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
export function app(m, v) { return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]; }
/** Transposta (= inversa de rotação) aplicada a um vetor. */
export function appT(m, v) { return [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]]; }
// W4 (44): limites do IK da lâmina (pronação, flexão do punho, inclinação da empunhadura) — usado em solve() por armR.bladeAz/bladeEl
export const BLADE_IK = { pron: 1.6, wMin: -0.6, wMax: 0.3, cMin: -0.3, cMax: 1.45, wShare: 0.5 };
// W5 (A1b): distância padrão da mão de apoio ao longo do cabo (unidades do corpo; 0,10 ≈ 18 cm num personagem de 1,76 m)
export const GRIP_OFFSET = -0.1;
export const add3 =(a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const sc3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const len3 = a => Math.hypot(a[0], a[1], a[2]);
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** Rotação de ângulo a em torno do eixo unitário u (Rodrigues). */
export function rotAxis(u, a) {
  const c = Math.cos(a), s = Math.sin(a), t = 1 - c, [x, y, z] = u;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
/** Rotação composta yaw → pitch → roll (ordem usada no corpo). */
export function rotYPR(yaw, pitch, roll) { return mul(mul(rotY(yaw || 0), rotX(pitch || 0)), rotZ(roll || 0)); }

// ---------------------------------------------------------------- medidas a partir da receita
const FACE_SHAPES = {
  oval: { w: 0.75, jaw: 0.76, chin: 0.4, cheek: 1 }, round: { w: 0.8, jaw: 0.84, chin: 0.5, cheek: 1.02 }, square: { w: 0.77, jaw: 0.9, chin: 0.52, cheek: 1 },
  heart: { w: 0.76, jaw: 0.68, chin: 0.32, cheek: 1.04 }, long: { w: 0.71, jaw: 0.74, chin: 0.38, cheek: 0.98 }, diamond: { w: 0.74, jaw: 0.7, chin: 0.34, cheek: 1.08 },
  triangle: { w: 0.75, jaw: 0.94, chin: 0.54, cheek: 0.94 },
};

/** Proporções dos dedos (comprimento relativo à mão, posição na largura da palma). */
export const FINGERS = [
  { k: 'index', len: 0.43, at: 0.36, w: 0.95, spread: 0.1 },
  { k: 'middle', len: 0.47, at: 0.12, w: 1, spread: 0.02 },
  { k: 'ring', len: 0.44, at: -0.12, w: 0.94, spread: -0.06 },
  { k: 'pinky', len: 0.35, at: -0.35, w: 0.8, spread: -0.16 },
];
/** Mão por nome → parâmetros (curl 0 aberta … 1 punho fechado). */
export const HAND_PRESETS = {
  relax: { curl: 0.32, spread: 0.12, thumb: 0.25 },
  open: { curl: 0.04, spread: 0.55, thumb: 0.0 },
  flat: { curl: 0.0, spread: 0.05, thumb: 0.1 },
  grip: { curl: 0.72, spread: 0.05, thumb: 0.75, hole: 1 },
  fist: { curl: 1, spread: 0, thumb: 1 },
  point: { curl: 0.95, spread: 0, thumb: 0.8, point: 1 },
  claw: { curl: 0.55, spread: 0.7, thumb: 0.3, claw: 1 },
  cup: { curl: 0.45, spread: 0.0, thumb: 0.5 },
};

/** V7 (46): estilo Anime/Toon (padrão)? Monstros de terror continuam no estilo pintado. */
export const isToon = r => !!r && r.style?.art !== 'classic' && !r.horror;

/** Todas as medidas do corpo (unidades de altura) — calculado uma vez por receita. */
export function measure(r) {
  const b = r.body, f = r.face;
  const hm = b.height || 1.76;
  const mu = b.muscle, fa = b.weight, age = b.age;
  const fem = r.base === 'fem' ? 1 : r.base === 'andro' ? 0.5 : 0;
  // V7 (46): Anime/Toon — cabeça maior (~6,3 cabeças em vez de 7,3), pescoço mais fino, mãos e pés menores, pernas
  // um pouco mais longas: proporção "heroica estilizada" (Zelda/Genshin), que lê melhor no tamanho do token
  const toon = isToon(r);
  // V8 P-BODY (4.1c): estilo toon padrão com ~5,5 cabeças (antes ~6,3): cabeça x1,146 (1,15 -> 1,318) e as pernas 4,5% mais curtas para o
  // tronco e os braços manterem a proporção (a altura total não muda). Acima de 1,76 m a cabeça encolhe menos (expoente 0,2) para o
  // centauro/altos também ficarem perto de 5,5 (1,5 m: ~5,0; 1,76 m: 5,5; 2,1 m: ~5,7 cabeças).
  const headH = 0.1326 * 1.04 * Math.pow(1.76 / hm, toon && hm > 1.76 ? 0.2 : 0.6) * (toon ? 1.318 * (1 - 0.03 * fem) : 1); // fem: 1,64 m também ~5,4 cabeças
  const fs = FACE_SHAPES[f.shape] || FACE_SHAPES.oval;
  const headW = headH * (fs.w + fa * 0.05 - fem * 0.015) * (toon ? 1.03 : 1);
  const headD = headW * (toon ? 1.18 : 1.26);
  const ankleH = 0.042;
  const Ls = (0.94 + b.legs * 0.12) * (toon ? 0.955 : 1); // V8 P-BODY (4.1c): 5,5 cabeças
  const shin = 0.236 * Ls, thigh = 0.243 * Ls;
  // V7 (46): a junta do quadril fica 1,8 cm abaixo de hipY (solve) — no toon a perna de pé fica quase esticada
  // (antes os joelhos ficavam sempre dobrados ~30° e o quadril jogado para trás: a "postura de pato" de perfil)
  const hipY = toon ? ankleH + shin + thigh + 0.016 : ankleH + shin + thigh;
  // pescoço visível (queixo → fúrcula) e altura dos ombros (acrômio)
  const neckVis = (0.041 + (b.neck - 0.5) * 0.026 - fa * 0.006) * (toon ? 0.88 : 1);
  const shY = 1 - headH - neckVis;
  const torsoLen = shY - hipY;
  // V7 (46, C3c): toon — ombros e cintura com mais faixa (magro ↔ atlético/robusto) para o tipo de corpo ler na tela
  // V8 P-BODY (4.1c): alvo do estilo toon — masculino em "V" (ombros largos, cintura estreita) e feminino em ampulheta (quadril cheio, cintura fina);
  // multiplicadores só no toon, constantes por sexo (os sliders shoulders/waist/hips continuam monotônicos). andro (fem 0,5) = sem ajuste.
  const vM = toon ? Math.max(0, 1 - 2 * fem) : 0, vF = toon ? Math.max(0, 2 * fem - 1) : 0;
  const SW = 0.112 * (toon ? 0.74 + 0.4 * b.shoulders : 0.86 + 0.26 * b.shoulders) * (1 + 0.12 * mu + 0.05 * fa) * (1 - 0.03 * fem) * (1 + 0.07 * vM);
  const HW = 0.084 * (0.86 + 0.3 * b.hips) * (1 + 0.28 * fa) * (1 + 0.04 * mu) * (1 - 0.03 * vM + 0.05 * vF);
  const WW = 0.064 * (toon ? 0.72 + 0.56 * b.waist : 0.84 + 0.32 * b.waist) * (1 + 0.78 * fa) * (1 + 0.06 * mu) * (1 - 0.1 * vM - 0.08 * vF);
  const breasts = b.breasts;
  // V7 (46, C3c): toon — pescoço acompanha a musculatura (fino no magro, mais grosso no atlético) em vez de fixo
  const neckW = headW * (0.6 + 0.16 * mu + 0.1 * fa - 0.08 * fem) * (toon ? 0.74 + 0.1 * mu : 1) * (f.fv >= 2 ? Math.min(1.07, Math.max(0.93, f.hw || 1)) * (0.94 + 0.12 * (f.jaw ?? 0.5)) : 1); // V8 P-FACE (A1): pescoço acompanha a largura da cabeça e da mandíbula (fv >= 2)
  const D = {
    hm, headH, headW, headD, neckVis, shY, hipY, torsoLen, ankleH, shin, thigh, fem, mu, fa, age, fs,
    SW, HW, WW, breasts, butt: b.butt, neckW,
    horse: r.feat?.legs === 'horse', horseZ: r.feat?.legs === 'horse' ? 0.23 : 0, // V8 (4.1b): centauro — o quadril humano avança 0,23 para o corpo equino ficar centrado no quadro
    // comprimento do pescoço entre juntas (base no trapézio → atlas); cabeça em pé termina em y = 1
    neckLen: (0.3 * headH + neckVis - 0.024) / Math.cos(0.2),
    upper: toon ? 0.174 : 0.178, fore: toon ? 0.147 : 0.15, hand: toon ? 0.094 : 0.104,
    armW: 0.047 * (1 + 0.4 * mu + 0.45 * fa - 0.1 * fem) * (toon ? 0.9 : 1),
    foreW: 0.041 * (1 + 0.32 * mu + 0.3 * fa - 0.1 * fem) * (toon ? 0.92 : 1),
    wristW: 0.027 * (1 + 0.12 * mu + 0.1 * fa - 0.1 * fem),
    thighW: 0.088 * (1 + 0.2 * mu + 0.5 * fa + 0.08 * fem),
    kneeW: 0.05 * (1 + 0.1 * mu + 0.3 * fa),
    calfW: 0.057 * (1 + 0.22 * mu + 0.3 * fa),
    ankleW: 0.03 * (1 + 0.08 * mu + 0.15 * fa),
    footL: 0.148 * (1 - 0.05 * fem) * (toon ? 0.93 : 1), footW: 0.044 * (1 - 0.06 * fem),
    hipJX: HW * 0.56,
    palmL: (toon ? 0.094 : 0.104) * 0.47, palmW: 0.027 * (1 + 0.12 * mu + 0.1 * fa - 0.1 * fem) * (toon ? 1.4 : 1.5),
    toon,
  };
  D.fingerW = D.palmW * 0.24;
  // seções do tronco: y, meia-largura (x), profundidade frente (zf), costas (zb), deslocamento do centro (oz)
  const chestZ = 0.056 + 0.017 * mu + 0.028 * fa;
  const bz = breasts * 0.052;
  // V7 (46): no toon o tronco fica um pouco mais curto (cabeça maior) — as seções acompanham a proporção
  const tk = toon ? torsoLen / 0.3 : 1;
  D.levels = [
    { y: shY + 0.024, hw: neckW * 0.5, zf: neckW * 0.44, zb: neckW * 0.48, oz: -0.004, t: 'neck' },
    { y: shY + 0.006, hw: SW * (toon ? 0.64 : 0.58) + neckW * 0.24, zf: 0.04, zb: 0.05, oz: -0.008, t: 'trap' }, // V7 (46, C3c): trapézio mais largo no toon (ombro com caimento)
    { y: shY - 0.02 * tk, hw: SW * 0.9, zf: chestZ * 0.8, zb: 0.056, oz: -0.006, t: 'shoulder' },
    { y: shY - 0.072 * tk, hw: SW * (0.86 + 0.04 * mu) + bz * 0.25, zf: chestZ + bz * 0.62, zb: 0.062, oz: 0, t: 'chest' },
    { y: shY - 0.116 * tk, hw: lerp(SW * 0.82, WW * 1.08, 0.35) + bz * 0.12, zf: chestZ * 0.9 + bz * 0.78, zb: 0.058, oz: 0.002, t: 'bust' },
    { y: shY - 0.162 * tk, hw: lerp(SW * 0.8, WW, 0.62), zf: 0.05 + 0.042 * fa, zb: 0.052, oz: 0.004, t: 'ribs' },
    { y: hipY + (toon ? 0.09 : 0.104) * tk, hw: WW, zf: 0.046 + 0.072 * fa, zb: 0.043 + 0.01 * fa, oz: 0.006, t: 'waist' },
    { y: hipY + 0.055 * tk, hw: lerp(WW, HW, 0.76), zf: 0.05 + 0.078 * fa, zb: 0.05 + 0.03 * b.butt * (toon ? 0.7 : 1), oz: 0.003, t: 'belly' },
    { y: hipY + 0.008, hw: HW, zf: 0.052 + 0.04 * fa, zb: 0.064 + 0.052 * b.butt * (toon ? 0.6 : 1) + 0.02 * fa, oz: -0.003, t: 'hips' },
    { y: hipY - 0.045, hw: HW * 0.86, zf: 0.045 + 0.02 * fa, zb: 0.058 + 0.052 * b.butt * (toon ? 0.6 : 1) + 0.015 * fa, oz: -0.004, t: 'crotch' },
  ];
  if (r.horror) horrorMeasure(D, r.horror);
  return D;
}

// ---------------------------------------------------------------- IK de 2 ossos (perna/braço no plano sagital)
/**
 * Ângulos (pitch, knee) para levar a extremidade de um osso duplo até `v` (vetor quadril→alvo, no
 * referencial da pelve; x ignorado). a = coxa, b = canela. Joelho dobra para trás (knee ≥ 0).
 */
export function ik2(v, a, b) {
  const dy = -v[1], dz = v[2];
  let d = Math.hypot(dy, dz);
  const dmax = (a + b) * 0.9995, dmin = Math.abs(a - b) + 1e-4;
  d = clamp(d, dmin, dmax);
  const phi = Math.atan2(dz, dy);
  const alpha = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  const inner = Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  return { pitch: phi + alpha, knee: Math.PI - inner, reach: Math.hypot(dy, dz) / (a + b) };
}

// ---------------------------------------------------------------- pose → juntas 3D
/**
 * Calcula as juntas 3D da pose. P (ver anims.js): root{x,y,z,yaw,pitch,roll}, spine{pitch,roll,yaw},
 * head{pitch,roll,yaw}, armL/armR{pitch,roll,twist,elbow,wrist,shrug,hand,curl,spread,thumb},
 * legL/legR{pitch,roll,knee,foot,toe}, ground, lift.
 */
export function solve(D, P) {
  const root = P.root || {};
  // W2 G3: idoso (age > 0,8) curva a coluna para a frente e baixa a cabeça; receitas com age ≤ 0,75 não mudam
  const stoop = D.age > 0.8 ? clamp((D.age - 0.8) / 0.2, 0, 1) : 0;
  const sp = stoop ? { ...(P.spine || {}), pitch: (P.spine?.pitch || 0) + 0.3 * stoop } : (P.spine || {});
  const hd = stoop ? { ...(P.head || {}), pitch: (P.head?.pitch || 0) + 0.14 * stoop } : (P.head || {});
  const P0 = [root.x || 0, D.hipY + (root.y || 0), (root.z || 0) + (D.horseZ || 0)];
  const Rp = rotYPR(root.yaw || 0, root.pitch || 0, -(root.roll || 0));
  const J = { Rp, P0 };
  // tronco: integra a curvatura da coluna nível a nível
  const lev = [];
  const sorted = D.levels.map((L, i) => ({ L, i })).sort((a, b) => a.L.y - b.L.y);
  const yawAt = [];
  let prevY = D.hipY, prev = P0, prevOz = 0;
  for (const { L, i } of sorted) {
    const w = clamp((L.y - D.hipY) / D.torsoLen, 0, 1);
    const R = mul(Rp, rotYPR((sp.yaw || 0) * w, (sp.pitch || 0) * w, -(sp.roll || 0) * w));
    let c;
    if (L.y <= D.hipY) c = add3(P0, app(Rp, [0, L.y - D.hipY, L.oz || 0]));
    else { const base = add3(prev, app(R, [0, L.y - prevY, 0])); prev = base; prevY = L.y; c = add3(base, app(R, [0, 0, L.oz || 0])); }
    lev[i] = { ...L, c, R, w };
    yawAt[i] = (root.yaw || 0) + (sp.yaw || 0) * w;
    void prevOz;
  }
  J.levels = lev;
  const shoulderLev = lev[2];
  const Rc = mul(Rp, rotYPR(sp.yaw || 0, sp.pitch || 0, -(sp.roll || 0)));
  J.Rc = Rc;
  J.chest = shoulderLev.c;
  // pescoço: base no alto do trapézio; inclina para a frente e acompanha parte do giro da cabeça
  const neckBase = lev[0].c;
  const Rn = mul(Rc, rotYPR((hd.yaw || 0) * 0.45, (hd.pitch || 0) * 0.5 + 0.2, -(hd.roll || 0) * 0.45));
  const neckTop = add3(neckBase, app(Rn, [0, D.neckLen, 0]));
  const Rh = mul(Rc, rotYPR(hd.yaw || 0, hd.pitch || 0, -(hd.roll || 0)));
  J.neckBase = neckBase; J.neckTop = neckTop; J.Rh = Rh; J.Rn = Rn;
  J.head = add3(neckTop, app(Rh, [0, D.headH * 0.2, D.headD * 0.06]));
  // braços (cintura escapular acompanha: elevar/projetar o ombro quando o braço sobe ou vai à frente)
  for (const s of [1, -1]) {
    const A = (s > 0 ? P.armL : P.armR) || {};
    const pitch = A.pitch || 0, roll = A.roll || 0;
    const up = clamp((Math.max(pitch, roll * 1.1) - 1.0) / 1.7, 0, 1);
    const fwd = clamp(Math.sin(clamp(pitch, 0, Math.PI)) * Math.cos(clamp(roll, 0, 1.5)), 0, 1);
    const shrug = (A.shrug || 0) + up * 0.75;
    const sx = s * (D.SW - D.armW * 0.44 - up * 0.008 - fwd * 0.004);
    const S0 = add3(shoulderLev.c, app(Rc, [sx, -0.014 + shrug * 0.026, -0.004 + fwd * 0.014 - (A.back || 0) * 0.012]));
    const Ra = mul(mul(Rc, rotZ(s * (0.07 + roll))), rotX(-pitch));
    const Rt = mul(Ra, rotY(s * (A.twist || 0)));
    const E = add3(S0, app(Ra, [0, -D.upper, 0]));
    let Rf = mul(Rt, rotX(-(A.elbow || 0)));
    const W = add3(E, app(Rf, [0, -D.fore, 0]));
    let wrist = A.wrist || 0, blade = null;
    if (A.bladeAz != null || A.bladeEl != null) { // W4 (44): IK da lâmina (referencial do token; bladeEl > π/2 = passou da vertical)
      const az = A.bladeAz || 0, el = A.bladeEl || 0;
      const bl = appT(Rf, [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]);
      const psi = Math.asin(clamp(-bl[1], -1, 1));
      const pron = clamp(s * Math.atan2(bl[0], bl[2]), -BLADE_IK.pron, BLADE_IK.pron);
      wrist = clamp(-psi * BLADE_IK.wShare, BLADE_IK.wMin, BLADE_IK.wMax);
      const cant = clamp(psi + wrist, BLADE_IK.cMin, BLADE_IK.cMax);
      Rf = mul(Rf, rotY(s * pron));
      blade = app(Rf, [0, -Math.sin(cant - wrist), Math.cos(cant - wrist)]);
    } else if (A.pron) Rf = mul(Rf, rotY(s * A.pron));
    const Rw = mul(mul(Rf, rotX(-wrist)), rotZ(s * (A.wristSide || 0)));
    const T = add3(W, app(Rw, [0, -D.hand, 0]));
    const hp = HAND_PRESETS[A.hand] || HAND_PRESETS.relax;
    J[s > 0 ? 'armL' : 'armR'] = {
      S: S0, E, W, T, Ra, Rf, Rw, blade, side: s, hand: A.hand || 'relax', up, shrug,
      curl: A.curl ?? hp.curl, spread: A.spread ?? hp.spread, thumb: A.thumb ?? hp.thumb, point: A.point ?? hp.point ?? 0, hole: hp.hole || 0, claw: hp.claw || 0,
    };
  }
  // W5 (A1b): mão de apoio no cabo — `armL.gripTo: 'R'` só vale com `P.twoHand` (arma de duas mãos e mão esquerda livre; o painter decide) (+ `gripOffset` em unidades do corpo ao longo do eixo da lâmina, negativo = rumo ao pomo).
  // Resolve o braço esquerdo por IK de 2 ossos até o cabo (palma = lerp(W,T,0.45), a mesma da arma pintada); sem a chave nada muda.
  if (P.twoHand && P.armL && P.armL.gripTo === 'R') {
    const AL = P.armL, R = J.armR, Lf = J.armL;
    let b = R.blade ? R.blade : app(R.Rw, [0, -0.35, 1]);
    b = sc3(b, 1 / (len3(b) || 1));
    const off = AL.gripOffset ?? GRIP_OFFSET;
    const X = add3(lerp3(R.W, R.T, 0.45), sc3(b, off)); // ponto do cabo (palma da mão de apoio)
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const cols = (x, y, z) => [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
    const perpB = v => { const p = sub3(v, sc3(b, dot(v, b))); const l = len3(p); return l > 1e-4 ? sc3(p, 1 / l) : null; }; // componente ⟂ ao cabo
    const a = D.upper, c = D.fore;
    const pv0 = app(Rc, [0.6, -1, -0.15]); // cotovelo para baixo e para fora (preferido)
    // braço de 2 ossos até o punho-alvo (palma no cabo; dedos f ⟂ cabo); th gira o cotovelo em torno do eixo ombro→punho
    const arm = (f, th) => {
      const Wt = sub3(X, sc3(f, D.hand * 0.45));
      const dv = sub3(Wt, Lf.S), dd = len3(dv) || 1e-6, dir = sc3(dv, 1 / dd);
      const dc = clamp(dd, Math.abs(a - c) + 1e-4, (a + c) * 0.9995); // fora do alcance: estica ao máximo rumo ao alvo
      const ca = clamp((a * a + dc * dc - c * c) / (2 * a * dc), -1, 1), sa = Math.sqrt(1 - ca * ca);
      let pv = sub3(pv0, sc3(dir, dot(pv0, dir)));
      if (len3(pv) < 1e-4) { pv = app(Rc, [1, 0, 0]); pv = sub3(pv, sc3(dir, dot(pv, dir))); }
      pv = sc3(pv, 1 / (len3(pv) || 1));
      if (th) pv = add3(sc3(pv, Math.cos(th)), sc3(cross(dir, pv), Math.sin(th)));
      return { E: add3(Lf.S, add3(sc3(dir, a * ca), sc3(pv, a * sa))), W: add3(Lf.S, sc3(dir, dc)), pv };
    };
    // quão dentro da seção do tronco está o ponto (< 1 = dentro; nível mais próximo no espaço)
    const torsoR = p => {
      let best = null, bd = Infinity;
      for (let i = 1; i < lev.length; i++) { const d = len3(sub3(lev[i].c, p)); if (d < bd) { bd = d; best = lev[i]; } }
      const q = appT(best.R, sub3(p, best.c));
      return (q[0] / (best.hw + 0.02)) ** 2 + (q[2] / ((q[2] >= 0 ? best.zf : best.zb) + 0.02)) ** 2;
    };
    const f0 = perpB(sub3(X, Lf.S)) || perpB(app(Rc, [0, 0, 1])) || [1, 0, 0];
    // escolhe o giro do cotovelo: pouca flexão do punho (antebraço ⟂ cabo), longe do tronco, perto do preferido (baixo/fora)
    let bestTh = 0, bestCost = Infinity;
    for (let k = -13; k <= 13; k++) {
      const th = k * 0.2, t = arm(f0, th), fd = sc3(sub3(t.W, t.E), 1 / c);
      const bend = Math.asin(clamp(Math.abs(dot(fd, b)), 0, 1));
      const cost = bend * bend + 0.12 * th * th + 6 * Math.max(0, 1.3 - torsoR(t.E));
      if (cost < bestCost) { bestCost = cost; bestTh = th; }
    }
    const t0 = arm(f0, bestTh);
    const f = perpB(sub3(t0.W, t0.E)) || f0; // dedos na direção do antebraço (⟂ cabo)
    const { E, W } = arm(f, bestTh);
    const u = sc3(sub3(E, Lf.S), 1 / a), fd = sc3(sub3(W, E), 1 / c);
    const ce = clamp(dot(u, fd), -1, 1), el = Math.acos(ce), se = Math.sin(el);
    const zc = se > 1e-4 ? sc3(sub3(fd, sc3(u, ce)), 1 / se) : sc3(cross(u, b), 1);
    const yu = sc3(u, -1);
    const Rt = cols(cross(yu, zc), yu, zc);
    const Rf = mul(Rt, rotX(-el));
    const fy = sc3(f, -1);
    const Rw = cols(cross(fy, b), fy, b);
    const T = add3(W, sc3(f, D.hand));
    const hn = AL.hand === 'fist' ? 'fist' : 'grip', hp = HAND_PRESETS[hn];
    J.armL = { ...Lf, E, W, T, Ra: Rt, Rf, Rw, blade: null, hand: hn, curl: AL.curl ?? hp.curl, spread: AL.spread ?? hp.spread, thumb: AL.thumb ?? hp.thumb, point: 0, hole: hp.hole || 0, claw: 0 };
    R.gripBack = -off; // a arma pintada estende o cabo para trás até cobrir a mão de apoio (gear.js handHeld)
  }
  // pernas
  for (const s of [1, -1]) {
    const L = (s > 0 ? P.legL : P.legR) || {};
    const H = add3(P0, app(Rp, [s * D.hipJX, -0.018, 0.002]));
    let Rl = mul(mul(Rp, rotZ(s * (L.roll || 0))), rotX(-(L.pitch || 0)));
    let K = add3(H, app(Rl, [0, -D.thigh, 0]));
    let Rs = mul(Rl, rotX(L.knee || 0));
    const A = add3(K, app(Rs, [0, -D.shin, 0]));
    // joelho para fora (rotação em torno do eixo quadril→tornozelo: o pé não sai do lugar)
    if (L.out) {
      const ax = sub3(A, H), al = len3(ax) || 1;
      const R = rotAxis([ax[0] / al, ax[1] / al, ax[2] / al], -s * L.out);
      K = add3(H, app(R, sub3(K, H)));
      Rl = mul(R, Rl); Rs = mul(R, Rs);
    }
    // pé: por padrão paralelo ao chão (sola plantada); "foot" > 0 levanta a ponta; "toe" > 0 dobra os dedos para cima
    const Rf = mul(mul(Rp, rotZ(s * (L.roll || 0) * 0.35)), rotX(-(L.foot || 0)));
    const Rt = mul(Rf, rotX(-(L.toe || 0)));
    const heel = add3(A, app(Rf, [0, -D.ankleH * 0.92, -D.footL * 0.22]));
    const ball = add3(A, app(Rf, [0, -D.ankleH * 0.96, D.footL * 0.52]));
    const toe = add3(ball, app(Rt, [0, D.ankleH * 0.2, D.footL * 0.27]));
    J[s > 0 ? 'legL' : 'legR'] = { H, K, A, heel, toe, ball, Rl, Rs, Rf, Rt, side: s };
  }
  // pés no chão: desloca tudo para o pé mais baixo encostar em y=0
  if (P.ground !== false) {
    let minY = Infinity;
    for (const k of ['legL', 'legR']) for (const p of ['heel', 'toe', 'ball']) minY = Math.min(minY, J[k][p][1]);
    const dy = -minY + (P.lift || 0);
    shiftAll(J, dy);
  } else if (P.lift) shiftAll(J, P.lift);
  J.yawAt = yawAt;
  return J;
}

function shiftAll(J, dy) {
  if (!dy) return;
  // J.neckBase é o mesmo vetor que J.levels[0].c (e J.chest o de J.levels[2].c): cada ponto desloca UMA vez
  const done = new Set();
  const sh = p => { if (done.has(p)) return; done.add(p); p[1] += dy; };
  sh(J.P0); for (const l of J.levels) sh(l.c);
  sh(J.neckBase); sh(J.neckTop); sh(J.head);
  for (const k of ['armL', 'armR']) for (const p of ['S', 'E', 'W', 'T']) sh(J[k][p]);
  for (const k of ['legL', 'legR']) for (const p of ['H', 'K', 'A', 'heel', 'toe', 'ball']) sh(J[k][p]);
}

// ---------------------------------------------------------------- projeção
/** Projeta (x,y,z) local → { x, y (tela, y para baixo em unidades), d (profundidade, + = perto da câmera) }. */
export function makeProjector(theta) {
  const c = Math.cos(theta), s = Math.sin(theta);
  const pr = p => ({ x: p[0] * c - p[2] * s, y: -p[1], d: p[0] * s + p[2] * c });
  pr.cos = c; pr.sin = s; pr.theta = theta;
  /** direção 3D → componente na tela (x, y) e profundidade */
  pr.dir = v => ({ x: v[0] * c - v[2] * s, y: -v[1], d: v[0] * s + v[2] * c });
  /** vetor de visão (da cena para a câmera) */
  pr.view = [s, 0, c];
  return pr;
}

/**
 * Bordas esquerda/direita na tela de uma seção elíptica assimétrica (meia-largura hw, frente zf, costas zb)
 * centrada em c, vista pelo ângulo efetivo th (θ menos o giro do corpo naquele nível).
 */
export function sectionEdges(pr, c, hw, zf, zb, th) {
  const co = Math.cos(th), si = Math.sin(th);
  const cx = c[0] * pr.cos - c[2] * pr.sin;
  // a borda direita (+x da tela) recebe as costas quando sin>0; a esquerda recebe a frente
  const back = Math.sqrt((hw * co) ** 2 + (zb * si) ** 2);
  const front = Math.sqrt((hw * co) ** 2 + (zf * si) ** 2);
  return si >= 0 ? { l: cx - front, r: cx + back, y: -c[1] } : { l: cx - back, r: cx + front, y: -c[1] };
}

/**
 * Um ponto 3D está na frente do tronco (visto pela câmera)? Compara com a superfície da seção elíptica
 * do nível mais próximo em altura. Devolve { over: projeta sobre o tronco, front: está à frente dele, m: margem }.
 */
export function vsTorso(J, pr, p) {
  const L = J.levels;
  // nível com y mais próximo (apenas do pescoço ao gancho)
  let best = null, bd = Infinity;
  for (let i = 1; i < L.length; i++) { const d = Math.abs(L[i].c[1] - p[1]); if (d < bd) { bd = d; best = L[i]; } }
  if (!best || p[1] > L[1].c[1] + 0.03 || p[1] < L[L.length - 1].c[1] - 0.04) return { over: false, front: true, m: 1 };
  const q = appT(best.R, sub3(p, best.c));
  const v = appT(best.R, pr.view);
  // eixo da tela no referencial do nível
  const ux = [v[2], 0, -v[0]];
  const u = q[0] * ux[0] + q[2] * ux[2];
  const w = q[0] * v[0] + q[2] * v[2];
  // raio do contorno da elipse na direção da tela e profundidade da superfície naquele u
  const a = best.hw, zf = best.zf, zb = best.zb;
  // amostra a elipse (frente zf, costas zb) e acha o w máximo para o mesmo u
  let wMax = -Infinity, uMax = 0;
  for (let k = 0; k < 24; k++) {
    const t = k / 24 * Math.PI * 2;
    const ex = Math.sin(t) * a, ez = Math.cos(t) * (Math.cos(t) >= 0 ? zf : zb);
    const eu = ex * ux[0] + ez * ux[2], ew = ex * v[0] + ez * v[2];
    uMax = Math.max(uMax, Math.abs(eu));
    if (Math.abs(eu - u) < a * 0.18) wMax = Math.max(wMax, ew);
  }
  const over = Math.abs(u) < uMax * 0.98;
  if (!over || wMax === -Infinity) return { over: false, front: w > 0, m: w };
  return { over: true, front: w > wMax - 0.004, m: w - wMax };
}
