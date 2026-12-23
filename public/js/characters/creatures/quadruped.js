// V9 (3.3): quadrúpedes — lobo, lobo atroz, cão infernal, urso-pardo, urso-coruja, rato gigante e basilisco. Um esqueleto comum
// (tronco, pescoço, cauda, patas com ombro/cotovelo/punho e coxa/joelho/jarrete), passada de quatro tempos e galope, e uma
// cabeça própria para cada bicho. O basilisco tem o corpo à parte (oito patas).
import { S, spline, ik, add3, sub3, sc3, lerp3, unit, mix, shade, rgba, clamp, lerp, TAU, INK, bell, step, smooth01, shadowOf } from './core.js';
import { stump } from './brute.js';

const BONE = '#f6efdc', MOUTH = '#4a0e16', TONGUE = '#cf5a6c';

/**
 * Passada: stride é o que a pata anda para cada lado do repouso. Para o pé não deslizar no ritmo do dollMedia, stride =
 * 0,39 × duty (andar) e 0,61 × duty (galope). Patas curtas usam duty menor.
 */
const GAIT = {
  long: { walk: { stride: 0.234, duty: 0.6, lift: 0.075 }, run: { stride: 0.182, duty: 0.3, lift: 0.14 } },
  heavy: { walk: { stride: 0.21, duty: 0.56, lift: 0.07 }, run: { stride: 0.182, duty: 0.3, lift: 0.11 } },
  short: { walk: { stride: 0.2, duty: 0.52, lift: 0.07 }, run: { stride: 0.17, duty: 0.28, lift: 0.1 } },
};
const WALK_OFF = [0.75, 0.25, 0, 0.5];      // [frente esq, frente dir, trás esq, trás dir]: quatro tempos (TE, FE, TD, FD)
const RUN_OFF = [0.52, 0.42, 0, 0.92];      // galope: as traseiras quase juntas, depois as dianteiras, com voo no meio

/** Medidas de cada bicho (unidades do corpo). chest/waist/rump/withers: [y, z, meia-largura, meia-altura, meia-profundidade]. */
const BODY = {
  'lobo': {
    gait: GAIT.long, a1: 'bite', a2: 'swipe', head: 'canine', hc: [0, 0.93, 0.48], hs: 1.12, look: 0.42, pant: 1,
    chest: [0.615, 0.16, 0.152, 0.19, 0.19], waist: [0.66, -0.07, 0.1, 0.118, 0.14], rump: [0.64, -0.29, 0.13, 0.148, 0.14], withers: [0.73, 0.13, 0.1, 0.095, 0.12],
    neck: [[0.72, 0.27, 0.13], [0.855, 0.385, 0.092]],
    fore: { sh: [0.118, 0.625, 0.19], foot: [0.122, 0.25], a: 0.272, b: 0.29, wrist: 0.105, r: [0.082, 0.042, 0.03, 0.056] },
    hind: { hip: [0.126, 0.625, -0.29], foot: [0.158, -0.37], a: 0.276, b: 0.258, hock: [0.19, -0.085], r: [0.112, 0.056, 0.033, 0.053] },
    tail: { pts: [[0.69, -0.4], [0.6, -0.54], [0.45, -0.65], [0.32, -0.77]], r: [0.045, 0.082, 0.072, 0.016], amp: 0.12, side: 0.1, brush: 1 },
    muzzle: { len: 1, w: 1 }, ear: { h: 0.17, w: 1 }, fang: 0, stance: 0.07,
  },
  'lobo-atroz': {
    gait: GAIT.long, a1: 'bite', a2: 'swipe', head: 'canine', hc: [0, 0.875, 0.5], hs: 1.24, look: 0.34, pant: 0.4,
    chest: [0.62, 0.15, 0.19, 0.215, 0.2], waist: [0.65, -0.08, 0.125, 0.14, 0.14], rump: [0.63, -0.29, 0.15, 0.16, 0.14], withers: [0.79, 0.11, 0.16, 0.135, 0.15],
    neck: [[0.75, 0.27, 0.165], [0.825, 0.39, 0.115]],
    fore: { sh: [0.155, 0.63, 0.19], foot: [0.165, 0.25], a: 0.275, b: 0.29, wrist: 0.108, r: [0.108, 0.058, 0.043, 0.072] },
    hind: { hip: [0.165, 0.62, -0.29], foot: [0.238, -0.37], a: 0.276, b: 0.258, hock: [0.19, -0.085], r: [0.13, 0.068, 0.043, 0.066] },
    tail: { pts: [[0.68, -0.4], [0.56, -0.54], [0.4, -0.64], [0.25, -0.76]], r: [0.06, 0.108, 0.092, 0.02], amp: 0.09, side: 0.11, brush: 1.3 },
    muzzle: { len: 0.95, w: 1.2 }, ear: { h: 0.14, w: 1.05 }, fang: 1, stance: 0.088,
  },
  'cao-infernal': {
    gait: GAIT.long, a1: 'bite', a2: 'fire', head: 'canine', hc: [0, 0.928, 0.47], hs: 1.04, look: 0.45, pant: 0,
    chest: [0.625, 0.16, 0.122, 0.182, 0.17], waist: [0.695, -0.08, 0.062, 0.074, 0.14], rump: [0.65, -0.29, 0.1, 0.122, 0.12], withers: [0.73, 0.14, 0.082, 0.085, 0.11],
    neck: [[0.73, 0.26, 0.092], [0.89, 0.37, 0.064]],
    fore: { sh: [0.108, 0.63, 0.19], foot: [0.115, 0.26], a: 0.275, b: 0.295, wrist: 0.115, r: [0.07, 0.033, 0.023, 0.048] },
    hind: { hip: [0.106, 0.635, -0.29], foot: [0.152, -0.38], a: 0.284, b: 0.264, hock: [0.21, -0.095], r: [0.1, 0.042, 0.025, 0.045] },
    tail: { pts: [[0.7, -0.39], [0.72, -0.55], [0.78, -0.67], [0.88, -0.71]], r: [0.038, 0.028, 0.021, 0.016], amp: 0.11, side: 0.11, brush: 0 },
    muzzle: { len: 1.14, w: 0.86 }, ear: { h: 0.19, w: 0.78 }, fang: 0.55, stance: 0.08,
  },
  'urso-pardo': {
    gait: GAIT.heavy, a1: 'swipe', a2: 'rear', head: 'bear', hc: [0, 0.865, 0.49], rearUp: 0.28, hs: 1.2, look: 0.45, pant: 0,
    chest: [0.575, 0.15, 0.225, 0.235, 0.22], waist: [0.55, -0.07, 0.205, 0.215, 0.18], rump: [0.56, -0.28, 0.215, 0.23, 0.2], withers: [0.75, 0.1, 0.185, 0.165, 0.18],
    neck: [[0.7, 0.3, 0.175], [0.8, 0.41, 0.128]],
    fore: { sh: [0.17, 0.57, 0.2], foot: [0.19, 0.27], a: 0.262, b: 0.27, wrist: 0.1, r: [0.135, 0.086, 0.068, 0.095] },
    hind: { hip: [0.195, 0.54, -0.29], foot: [0.272, -0.27], a: 0.245, b: 0.235, hock: [0.1, -0.12], r: [0.155, 0.098, 0.064, 0.085] },
    tail: { pts: [[0.64, -0.46], [0.61, -0.52], [0.56, -0.55]], r: [0.065, 0.055, 0.02], amp: 0.04, side: 0, brush: 0.6 },
    claws: 1.5, stance: 0.1,
  },
  'urso-coruja': {
    gait: GAIT.heavy, a1: 'peck', a2: 'swipe', head: 'owl', hc: [0, 0.895, 0.44], hs: 1.16, look: 0.62, pant: 0,
    chest: [0.585, 0.15, 0.225, 0.245, 0.22], waist: [0.55, -0.07, 0.19, 0.2, 0.18], rump: [0.55, -0.27, 0.2, 0.215, 0.19], withers: [0.74, 0.09, 0.18, 0.155, 0.17],
    neck: [[0.72, 0.26, 0.185], [0.83, 0.36, 0.14]],
    fore: { sh: [0.175, 0.585, 0.2], foot: [0.2, 0.28], a: 0.265, b: 0.275, wrist: 0.1, r: [0.128, 0.082, 0.064, 0.092] },
    hind: { hip: [0.19, 0.54, -0.27], foot: [0.268, -0.25], a: 0.253, b: 0.242, hock: [0.1, -0.12], r: [0.145, 0.092, 0.062, 0.082] },
    tail: { pts: [[0.63, -0.43], [0.58, -0.55], [0.48, -0.63]], r: [0.07, 0.06, 0.02], amp: 0.05, side: 0.02, brush: 0.9 },
    claws: 1.45, stance: 0.1,
  },
  'rato-gigante': {
    gait: GAIT.short, a1: 'bite', a2: 'rear', head: 'rat', hc: [0, 0.75, 0.4], rearUp: 0.36, hs: 1.22, look: 0.3, pant: 0,
    chest: [0.45, 0.14, 0.145, 0.165, 0.17], waist: [0.53, -0.04, 0.17, 0.19, 0.17], rump: [0.49, -0.2, 0.21, 0.225, 0.2], withers: [0.58, 0.06, 0.12, 0.11, 0.13],
    neck: [[0.55, 0.23, 0.12], [0.67, 0.32, 0.092]],
    fore: { sh: [0.11, 0.4, 0.17], foot: [0.13, 0.27], a: 0.205, b: 0.21, wrist: 0.065, r: [0.072, 0.036, 0.023, 0.046] },
    hind: { hip: [0.14, 0.42, -0.21], foot: [0.19, -0.19], a: 0.205, b: 0.2, hock: [0.085, -0.11], r: [0.128, 0.064, 0.03, 0.046] },
    stance: 0.07,
    tail: { pts: [[0.4, -0.38], [0.18, -0.54], [0.08, -0.72], [0.14, -0.87], [0.35, -0.92], [0.6, -0.83]], x: [0, 0.07, 0.2, 0.34, 0.4, 0.33], r: [0.052, 0.038, 0.03, 0.024, 0.018, 0.01], amp: 0.09, side: 0, brush: 0, bare: true },
  },
};

// ================================================================ pose
/** Parâmetros da pose: tudo parte do repouso (cr_idle quadro 0) e volta a ele nos golpes e no dano. */
function pose(anim, t, ph, frame, B) {
  const P = {
    br: 0, bob: 0, drop: 0, frontDy: 0, rearDy: 0, shift: 0, stretch: 0, up: 0, head: [0, 0, 0], yaw: 0, pitch: 0, jaw: 0.05, closed: 0,
    ear: 0, earBack: 0, tail: 0, tailAmp: B.tail?.amp ?? 0.08, tailLift: 0, tongue: 0, fire: 0, glow: 0, dead: 0, crest: 0, sniff: 0, wave: 0,
    paw: [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0 })), // [frente esq, frente dir, trás esq, trás dir]
  };
  const paw = P.paw;
  if (anim === 'cr_idle') {
    const s = Math.sin(ph);
    P.br = s; P.bob = 0.012 * s; P.tail = ph; P.yaw = B.look * s; P.head = [0.02 * s, 0.022 * Math.sin(ph * 2), 0.012 * Math.sin(ph * 2)];
    P.ear = Math.max(0, Math.sin(ph * 3 + 0.9)) ** 3 - Math.max(0, Math.sin(ph * 2 - 2.2)) ** 6;
    P.jaw = 0.05 + (B.pant || 0) * 0.17 * (1 - Math.cos(ph)) * 0.5;
    P.tongue = B.pant ? smooth01((1 - Math.cos(ph)) * 0.9) * (0.75 + 0.25 * Math.sin(ph * 4)) : 0;
    P.sniff = Math.sin(ph * 3); P.glow = 0.5 + 0.5 * Math.sin(ph * 2); P.closed = frame === 11 ? 1 : 0;
    P.crest = 0.12 * Math.sin(ph * 2);
  } else if (anim === 'cr_walk' || anim === 'cr_run') {
    const run = anim === 'cr_run', G = run ? B.gait.run : B.gait.walk, off = run ? RUN_OFF : WALK_OFF;
    off.forEach((o, i) => { const s = step(t, o, G.duty, G.stride, G.lift * (i > 1 ? 0.9 : 1)); paw[i] = { x: 0, y: s.y, z: s.z }; });
    if (run) { // a coluna encolhe e estica, o corpo voa entre os apoios
      const g = Math.cos(ph - 2.6);
      P.stretch = 0.1 * g; P.bob = 0.028 * Math.sin(ph * 2 - 0.4); P.frontDy = -0.035 * Math.sin(ph + 0.6); P.rearDy = 0.035 * Math.sin(ph + 0.6);
      P.head = [0, -0.07 - 0.025 * Math.sin(ph + 0.6), 0.05]; P.pitch = 0.08; P.jaw = 0.3; P.tongue = B.pant ? 0.8 : 0; P.earBack = 0.8; P.tailLift = 0.14 + 0.05 * Math.sin(ph);
    } else {
      P.bob = 0.014 * Math.sin(ph * 2 + 0.5); P.frontDy = 0.008 * Math.sin(ph * 2); P.rearDy = -0.008 * Math.sin(ph * 2);
      P.head = [0.015 * Math.sin(ph), -0.035 + 0.02 * Math.sin(ph * 2 + 1.3), 0.02]; P.jaw = 0.07; P.earBack = 0.15;
    }
    P.yaw = 0.09 * Math.sin(ph); P.tail = ph; P.wave = 1; P.glow = 0.6;
  } else if (anim === 'cr_attack' || anim === 'cr_attack2') {
    const second = anim === 'cr_attack2', kind = second ? B.a2 : B.a1, c = second ? 0.5 : 0.45;
    const wind = bell(t, 0, c * 0.5, c), hit = bell(t, c * 0.5, c, 1);
    P.glow = 0.5 + 0.5 * Math.max(wind, hit);
    if (kind === 'bite') { // encolhe e dá o bote: patas da frente no ar, boca escancarada que fecha no contato
      const open = bell(t, c * 0.35, c * 0.88, c * 1.32);
      P.frontDy = -0.1 * wind + 0.03 * hit; P.rearDy = -0.03 * wind; P.shift = -0.06 * wind + 0.065 * hit; P.stretch = 0.04 * hit;
      P.head = [0, -0.05 * wind - 0.07 * hit, -0.06 * wind + 0.09 * hit]; P.pitch = -0.12 * wind + 0.14 * hit;
      P.jaw = 0.05 + 0.95 * Math.max(open, wind * 0.45) + 0.2 * hit; P.earBack = Math.max(wind, hit); P.tailLift = 0.18 * hit; P.tail = 1.5 * hit; P.crest = hit;
      const jump = bell(t, c * 0.45, c * 0.95, c * 1.55);
      paw[0] = { x: 0.03 * jump, y: 0.17 * jump, z: 0.17 * jump }; paw[1] = { x: 0.01 * jump, y: 0.11 * jump, z: 0.1 * jump };
    } else if (kind === 'swipe') { // patada: a pata esquerda sobe alto ao lado da cabeça e rasga para baixo
      P.paw[0] = lerp3obj([[0.13, 0.48, 0.23], [0.02, 0.1, 0.26]], wind, hit);
      P.shift = -0.04 * wind + 0.05 * hit; P.frontDy = 0.04 * wind - 0.07 * hit; P.head = [-0.07 * wind + 0.02 * hit, -0.04 * hit, 0.03 * hit];
      P.yaw = -0.3 * wind + 0.18 * hit; P.pitch = 0.08 * hit; P.jaw = 0.05 + 0.6 * Math.max(wind, hit); P.earBack = Math.max(wind, hit); P.tail = hit; P.crest = wind;
    } else if (kind === 'peck') { // bico: a cabeça recua e martela para a frente
      P.head = [0, 0.07 * wind - 0.22 * hit, -0.1 * wind + 0.2 * hit]; P.pitch = -0.28 * wind + 0.5 * hit; P.jaw = 0.05 + 0.8 * bell(t, c * 0.2, c * 0.8, c * 1.25);
      P.shift = -0.04 * wind + 0.05 * hit; P.frontDy = -0.08 * hit; P.br = wind; P.crest = Math.max(wind, hit);
    } else if (kind === 'rear') { // ergue o tronco apoiado nas traseiras e desce com o peso nas patas
      P.up = (B.rearUp ?? 0.45) * wind; P.rearDy = -0.17 * wind - 0.02 * hit; P.frontDy = -0.09 * hit; P.shift = 0.03 * hit; P.pitch = 0.22 * wind + 0.1 * hit; P.yaw = 0;
      P.head = [0, -0.02 * wind - 0.1 * hit, 0.04 * hit]; P.jaw = 0.05 + 0.9 * Math.max(wind, hit * 0.7); P.earBack = hit;
      paw[0] = { x: 0.08 * wind + 0.06 * hit, y: 0.05 * wind, z: 0.12 * hit }; paw[1] = { x: 0.08 * wind + 0.06 * hit, y: 0.02 * wind, z: 0.07 * hit };
    } else if (kind === 'fire') { // sopro de fogo: peito enche, cabeça recua e despeja a labareda
      P.br = wind * 1.6; P.head = [0, 0.04 * wind - 0.11 * hit, -0.07 * wind + 0.03 * hit]; P.pitch = -0.25 * wind + 0.12 * hit;
      P.jaw = 0.05 + 0.95 * Math.max(wind * 0.3, hit); P.fire = hit; P.frontDy = -0.05 * hit; P.shift = -0.03 * wind; P.earBack = hit; P.tailLift = 0.1 * hit; P.glow = 1;
      paw[0] = { x: 0.07 * hit, y: 0, z: 0.05 * hit }; paw[1] = { x: 0.07 * hit, y: 0, z: 0.05 * hit };
    } else if (kind === 'gaze') { // olhar petrificante: ergue a cabeça, abre a crista e os olhos ardem
      P.head = [0, 0.1 * wind + 0.06 * hit, -0.05 * wind + 0.06 * hit]; P.pitch = -0.1 * wind - 0.05 * hit; P.crest = Math.max(wind, hit); P.glow = 0.5 + 1.5 * hit;
      P.jaw = 0.05 + 0.75 * hit; P.br = wind; P.tail = 2 * hit;
    }
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.shift = -0.09 * k; P.frontDy = -0.07 * k; P.rearDy = -0.02 * k; P.head = [0.1 * k, -0.02 * k, -0.1 * k]; P.yaw = 0.45 * k; P.pitch = -0.28 * k;
    P.jaw = 0.05 + 0.6 * k; P.closed = k > 0.45 ? 1 : 0; P.earBack = k; P.tail = 2.2 * k; P.tailLift = -0.06 * k; P.crest = k;
    paw[0] = { x: 0.05 * k, y: 0.09 * k, z: -0.02 * k };
  } else if (anim === 'cr_death' || anim === 'cr_dead') { // as patas cedem, o bicho tomba de lado e larga a cabeça e a cauda
    const k = anim === 'cr_dead' ? 1 : smooth01(t), buck = anim === 'cr_dead' ? 0 : bell(t, 0, 0.35, 0.8);
    P.dead = k; P.drop = Math.max(0, (B.chest ? B.chest[0] - B.chest[3] - 0.16 : 0.1)) * k; P.frontDy = -0.07 * buck; P.rearDy = -0.02 * k;
    P.yaw = 0.12 * k; P.pitch = 0.1 * k; P.jaw = 0.05 + 0.4 * k; P.tongue = k; P.closed = k > 0.5 ? 1 : 0; P.earBack = 0.7 * k; P.tailAmp = lerp(P.tailAmp, 0.02, k);
    paw[0] = { x: 0.04 * k, y: 0.07 * buck, z: 0.3 * k }; paw[1] = { x: 0.06 * k, y: 0.1 * k, z: 0.17 * k };
    paw[2] = { x: 0.04 * k, y: 0, z: -0.27 * k }; paw[3] = { x: 0.06 * k, y: 0.09 * k, z: -0.11 * k };
  }
  return P;
}
/** Posição da pata numa patada: repouso → alto (preparo) → baixo à frente (contato). */
function lerp3obj([high, low], wind, hit) {
  const p = lerp3(lerp3([0, 0, 0], high, wind), low, hit);
  return { x: p[0], y: p[1], z: p[2] };
}

// ================================================================ pelos, penas e cabeça
/** Mecha no contorno: preenche da raiz (dentro da massa) até a ponta e só contorna os dois lados. */
function tuft(pen, p, d, len, w, col, { bend = 0.25, line = 1 } = {}) {
  if (pen.facing(d) < -0.6) return;
  const c = pen.ctx, a = pen.pr(p), b = pen.pr(add3(p, sc3(unit(d), len)));
  let vx = b.x - a.x, vy = b.y - a.y; const L = Math.hypot(vx, vy);
  if (L < len * 0.4) return;
  vx /= L; vy /= L;
  const nx = -vy * w, ny = vx * w, rx = a.x - vx * w * 0.5, ry = a.y - vy * w * 0.5;
  const mx = a.x + vx * L * 0.55, my = a.y + vy * L * 0.55, k = bend * w * (vx > 0 ? -1 : 1);
  const tone = pen.screenX(d) > 0.45 || d[1] < -0.8 ? mix(col, shadowOf(col), 0.65) : col;
  c.beginPath(); c.moveTo(rx + nx, ry + ny);
  c.quadraticCurveTo(mx + nx * 0.6 - vy * k, my + ny * 0.6 + vx * k, b.x, b.y);
  c.quadraticCurveTo(mx - nx * 0.45 - vy * k, my - ny * 0.45 + vx * k, rx - nx, ry - ny);
  c.fillStyle = tone; c.fill();
  c.beginPath(); c.moveTo(a.x + nx, a.y + ny);
  c.quadraticCurveTo(mx + nx * 0.6 - vy * k, my + ny * 0.6 + vx * k, b.x, b.y);
  c.quadraticCurveTo(mx - nx * 0.45 - vy * k, my - ny * 0.45 + vx * k, a.x - nx, a.y - ny);
  c.strokeStyle = rgba(shade(col, -0.55), 1); c.lineWidth = pen.lw * 0.85 * line; c.stroke();
}
/** Cor das patas do lado de lá (de lado e em 3/4); de frente e de costas as duas ficam iguais. */
const farTone = (pen, col, s) => { const k = clamp(-s * pen.view[0] * 1.5, 0, 1); return k > 0.02 ? mix(col, '#1b1222', 0.26 * k) : col; };
/** Pena de ponta redonda pendurada em p; tx = tangente do corpo. Só a borda de baixo é contornada. */
function feather(pen, p, tx, col, ink) {
  const c = pen.ctx, at = (k, y) => pen.pr([p[0] + tx[0] * k * 0.036, p[1] + y, p[2] + tx[2] * k * 0.036]);
  const a = at(-1, 0.026), b = at(1, 0.026), r1 = at(1.05, -0.04), tip = at(0, -0.075), r0 = at(-1.05, -0.04), top = at(0, 0.052);
  const edge = () => { c.moveTo(a.x, a.y); c.quadraticCurveTo(r0.x, r0.y, tip.x, tip.y); c.quadraticCurveTo(r1.x, r1.y, b.x, b.y); };
  c.beginPath(); edge(); c.quadraticCurveTo(top.x, top.y, a.x, a.y); c.fillStyle = col; c.fill();
  c.beginPath(); edge(); c.strokeStyle = ink; c.lineWidth = pen.lw * 0.7; c.stroke();
  c.beginPath(); c.moveTo(at(0, 0.01).x, at(0, 0.01).y); c.lineTo(at(0, -0.045).x, at(0, -0.045).y); c.strokeStyle = rgba(ink, 0.5); c.lineWidth = Math.max(pen.px, pen.lw * 0.45); c.stroke();
}
/** Referencial da cabeça: V(ponto local), N(direção local), H(amostra). */
function headRig(C, yaw, pitch, hs) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const N = (x, y, z) => { const y1 = y * cp - z * sp, z1 = y * sp + z * cp; return [x * cy + z1 * sy, y1, -x * sy + z1 * cy]; };
  const V = (x, y, z) => add3(C, sc3(N(x, y, z), hs));
  const H = (x, y, z, hw, hh = hw, hz = hw) => S(V(x, y, z), hw * hs, hh * hs, hz * hs);
  return { C, V, N, H, hs };
}
/** Desenha um grupo de faces (orelha, leque) da mais funda para a mais próxima. */
function faces(pen, list) {
  list.map(f => ({ ...f, d: f.pts.reduce((s, p) => s + pen.depth(p), 0) / f.pts.length + (f.bias || 0) })).sort((a, b) => a.d - b.d)
    .forEach(f => pen.poly(f.pts, f.col, { line: f.line ?? 1 }));
}

/** Cabeça de lobo e de cão. */
function canineHead(pen, R, o) {
  const { P, B, C, asym, limbs } = o, c = pen.ctx;
  const hound = o.id === 'cao-infernal', dire = o.id === 'lobo-atroz';
  const { V, N, H, hs } = R;
  const ml = B.muzzle.len, mw = B.muzzle.w, jo = P.jaw * 0.62;
  const Z = z => 0.07 + (z - 0.07) * ml; // focinho mais comprido ou curto
  const JV = (x, y, z) => { const dy = y + 0.045, dz = Z(z) - 0.02; return V(x, -0.045 + dy * Math.cos(jo) - dz * Math.sin(jo), 0.02 + dz * Math.cos(jo) + dy * Math.sin(jo)); };
  const face = pen.facing(N(0, 0, 1));
  const light = hound ? mix(C.col, C.belly, 0.7) : C.belly, nose = hound ? '#140e10' : '#2e2428';

  const ear = k => {
    const torn = k > 0 && asym.tornEar, tw = P.ear * (k > 0 ? 1 : -0.4), h = B.ear.h, w = B.ear.w, back = P.earBack;
    const a = V(k * 0.028 * w, 0.072, 0.022), b = V(k * 0.112 * w, 0.045, 0.004), e = V(k * 0.085 * w, 0.055, -0.08);
    const tip = V(k * (0.098 + 0.03 * back + 0.012 * tw), 0.07 + h * (1 - 0.45 * back), -0.028 - 0.11 * back + 0.02 * tw);
    const outer = shade(C.col, -0.12), inner = hound ? '#a8463a' : mix(C.col, '#c98a7a', 0.55);
    if (torn) {
      const t1 = lerp3(a, tip, 0.62), t2 = lerp3(b, tip, 0.3), n1 = lerp3(a, tip, 0.36), n2 = lerp3(b, t2, 0.45);
      return { p: V(k * 0.08, 0.13, -0.02), fn: () => faces(pen, [
        { pts: [e, a, t1, n1, t2], col: outer }, { pts: [e, b, t2, t1], col: outer },
        { pts: [a, b, n2, lerp3(a, b, 0.55), t2, n1, t1], col: inner, bias: 0.004 },
      ]) };
    }
    return { p: V(k * 0.08, 0.13, -0.02), fn: () => {
      faces(pen, [{ pts: [a, e, tip], col: outer }, { pts: [e, b, tip], col: outer }, { pts: [a, b, tip], col: C.col, bias: 0.004 }]);
      if (pen.facing(N(0.3 * k, 0, 1)) > 0.12) pen.poly([lerp3(a, b, 0.28), lerp3(b, a, 0.2), lerp3(lerp3(a, b, 0.55), tip, 0.72)], inner, { line: 0 });
    } };
  };

  const ears = [ear(1), ear(-1)].sort((a, b) => pen.depth(a.p) - pen.depth(b.p));
  const zHead = pen.depth(V(0, 0.02, 0));
  for (const e of ears) if (pen.depth(e.p) < zHead) e.fn();
  if (limbs.head) return;

  // tufos das bochechas (dão largura de frente)
  for (const k of [1, -1]) for (let i = 0; i < (hound ? 0 : 3); i++) tuft(pen, V(k * 0.072, -0.012 - i * 0.026, -0.015 - i * 0.006), N(k, -0.25 - i * 0.34, -0.35), (dire ? 0.1 : 0.085) * hs, 0.028 * hs, C.col);

  const jaw = spline([H(0, -0.062, 0.015, 0.05, 0.032), H(0, -0.064, Z(0.11), 0.038 * mw, 0.022), H(0, -0.062, Z(0.19), 0.024 * mw, 0.016)].map((q, i) => {
    const p = JV(0, [-0.062, -0.064, -0.062][i], [0.015, 0.11, 0.19][i]);
    return [p[0], p[1], p[2], q[3], q[4], q[5]];
  }), 9);
  const drawMouth = () => {
    if (P.jaw <= 0.12) return;
    const mid = z => lerp3(V(0, -0.052, Z(z)), JV(0, -0.052, z), 0.5);
    pen.blob([{ Q: spline([S(V(0, -0.055, 0.04), 0.042 * hs, (0.012 + 0.03 * P.jaw) * hs), S(mid(0.12), 0.036 * hs * mw, (0.01 + 0.05 * P.jaw) * hs), S(mid(0.18), 0.018 * hs, (0.006 + 0.04 * P.jaw) * hs)], 7), rim: 0 }], MOUTH, { line: 0.6 });
  };
  const drawJaw = () => {
    pen.chain(jaw, mix(C.col, light, 0.5), { rim: 0 });
    if (P.jaw > 0.3) {
      pen.chain(spline([S(JV(0, -0.045, 0.03), 0.022 * hs, 0.009 * hs), S(JV(0, -0.04, 0.15), 0.017 * hs, 0.008 * hs)], 5), TONGUE, { rim: 0 });
      for (const k of [1, -1]) pen.poly([JV(k * 0.026 * mw, -0.05, 0.158), JV(k * 0.022 * mw, -0.004, 0.17), JV(k * 0.022 * mw, -0.05, 0.182)], BONE, { line: 0.6 });
    }
  };
  if (face > -0.6) { drawMouth(); drawJaw(); }

  const skull = [H(0, 0.008, -0.008, 0.098, 0.088, 0.096)];
  const muzzle = spline([H(0, -0.014, 0.062, 0.066 * mw, 0.052), H(0, -0.022, Z(0.15), 0.048 * mw, 0.04), H(0, -0.022, Z(0.222), 0.036 * mw, 0.033)], 11);
  const bridge = spline([H(0, 0.028, 0.055, 0.04 * mw, 0.03), H(0, 0.004, Z(0.14), 0.03 * mw, 0.024), H(0, -0.002, Z(0.21), 0.025 * mw, 0.02)], 9);
  const scalp = face > -0.85;
  pen.blob([
    { Q: skull },
    { Q: [H(0.058, -0.028, 0.026, 0.05, 0.046, 0.052)], rim: 0 }, { Q: [H(-0.058, -0.028, 0.026, 0.05, 0.046, 0.052)], rim: 0 },
    scalp ? { Q: muzzle, col: light, rim: 0.55, bias: 0.01 } : null,
    scalp ? { Q: bridge, rim: 0, bias: 0.02 } : null,
  ], C.col);

  // presas e dentes de cima
  for (const k of [1, -1]) {
    if (pen.facing(N(k * 0.6, 0, 0.8)) < 0.02) continue;
    if (B.fang || P.jaw > 0.25) pen.poly([V(k * 0.033 * mw, -0.044, Z(0.166)), V(k * 0.034 * mw, -0.052 - 0.038 - 0.03 * B.fang, Z(0.182)), V(k * 0.028 * mw, -0.044, Z(0.2))], BONE, { line: 0.7 });
    if (P.jaw > 0.35) for (let i = 0; i < 2; i++) pen.poly([V(k * 0.044 * mw, -0.046, Z(0.1 + i * 0.03)), V(k * 0.042 * mw, -0.072, Z(0.113 + i * 0.03)), V(k * 0.04 * mw, -0.046, Z(0.126 + i * 0.03))], BONE, { line: 0.55 });
  }
  if (P.tongue > 0.05 && face > -0.45) { // língua para fora (ofegante; morto, caída de lado)
    const dn = P.tongue * (0.06 - 0.045 * P.dead);
    pen.chain(spline([S(JV(0.008, -0.048, 0.13), 0.022 * hs, 0.009 * hs), S(JV(0.02 + 0.03 * P.dead, -0.05, 0.2), 0.022 * hs, 0.012 * hs), S(add3(JV(0.022 + 0.04 * P.dead, -0.05, 0.21), [0, -dn, 0]), 0.018 * hs, 0.02 * hs)], 7), TONGUE, { rim: 0 });
  }

  // nariz com narinas
  if (face > -0.55) {
    const tip = [0, -0.008, Z(0.238)];
    pen.blob([{ Q: [H(tip[0], tip[1], tip[2], 0.031 * mw, 0.023, 0.024)], rim: 0 }], nose, { gloss: 0.3, line: 0.8 });
    for (const k of [1, -1]) pen.spot(V(k * 0.014 * mw, -0.012, Z(0.262)), N(k * 0.4, -0.1, 0.9), 0.0062 * hs, '#050304', { min: 0.3 });
    pen.spot(V(-0.009, 0.004, Z(0.26)), N(-0.2, 0.6, 0.8), 0.007 * hs, rgba('#e8d8d8', 0.6), { min: 0.25, squash: 0.6 });
    if (face > 0.25) pen.stroke([V(0, -0.03, Z(0.262)), V(0, -0.048, Z(0.25))], rgba(INK, 0.85), 0.006);
    for (const k of [1, -1]) if (pen.facing(N(k * 0.7, -0.2, 0.7)) > 0.15) pen.stroke([V(0, -0.052, Z(0.248)), V(k * 0.042 * mw, -0.05, Z(0.19)), V(k * 0.06 * mw, -0.048, Z(0.095))], rgba(INK, 0.9), 0.007); // lábio
  }
  if (face <= -0.6) { drawJaw(); }

  // olhos sob sobrancelhas inclinadas
  for (const k of [1, -1]) {
    const nv = N(k * 0.52, 0.14, 0.84);
    pen.eye(V(k * 0.056, 0.026, 0.086), nv, (hound ? 0.025 : 0.0235) * hs, C.eye, { slit: hound, closed: P.closed, socket: rgba(hound ? '#7a1a06' : INK, 0.85) });
    if (pen.facing(nv) > 0.14) {
      pen.poly([V(k * 0.096, 0.072, 0.05), V(k * 0.062, 0.064, 0.096), V(k * 0.014, 0.038, 0.106), V(k * 0.05, 0.078, 0.072)], shade(C.col, hound ? -0.5 : -0.34), { line: 0.7 });
      if (hound && !P.closed) pen.stroke([V(k * 0.08, 0.02, 0.07), V(k * 0.105, 0.03 + 0.01 * P.glow, 0.03)], C.breath, 0.008);
      if (!hound) pen.spot(V(k * 0.052, 0.072, 0.075), N(k * 0.3, 0.7, 0.6), 0.016 * hs, mix(C.col, light, 0.75), { min: 0.2, squash: 0.55 });
    }
  }
  if (face > -0.3 && !hound) pen.stroke([V(0, 0.094, 0.0), V(0, 0.064, 0.08), V(0, 0.02, 0.12)], shade(C.col, -0.3), 0.012, 0.8);
  for (const e of ears) if (pen.depth(e.p) >= zHead) e.fn();

  // topete/mecha da testa
  if (!hound) for (let i = -1; i < 2; i++) tuft(pen, V(i * 0.035, 0.082, -0.04), N(i * 0.3, 0.55, -1), 0.06 * hs, 0.022 * hs, C.col);

  // sopro de fogo (formas opacas: o material do token recorta por alfa)
  if (P.fire > 0.12) fire(pen, V(0, -0.05 - 0.03 * P.jaw, Z(0.22)), unit(N(0, -0.22, 1)), 0.3 * P.fire, C.breath, c);
}

/** Labareda: três camadas opacas com pontas. */
function fire(pen, origin, dir, L, color) {
  const side = unit([dir[2], 0, -dir[0]]), up = unit([-dir[0] * dir[1], 1 - dir[1] * dir[1], -dir[2] * dir[1]]);
  const flame = (len, wid, col, seed, line) => {
    const pts = [], n = 7;
    const at = (u, k, sign) => add3(add3(origin, sc3(dir, u * len)), add3(sc3(up, sign * wid * k), sc3(side, sign * wid * 0.55 * k)));
    for (let i = 0; i <= n; i++) pts.push(at(i / n, Math.sin(i / n * 2.4) * (1 + 0.4 * (i % 2)) + 0.12, 1));
    pts.push(add3(origin, sc3(dir, len * 1.18)));
    for (let i = n; i >= 0; i--) pts.push(at(i / n, Math.sin(i / n * 2.4) * (1 + 0.4 * ((i + seed) % 2)) + 0.12, -1));
    pen.poly(pts, col, { line, ink: shade(col, -0.3) });
  };
  const wid = 0.32 * L;
  flame(L, wid, '#d9361a', 0, 0.9);
  flame(L * 0.78, wid * 0.66, color, 1, 0);
  flame(L * 0.5, wid * 0.36, '#ffe27a', 0, 0);
}

/** Cabeça de urso: larga, focinho curto e claro, orelhas redondas. */
function bearHead(pen, R, o) {
  const { P, C, limbs } = o;
  const { V, N, H, hs } = R, jo = P.jaw * 0.55;
  const JV = (x, y, z) => { const dy = y + 0.055, dz = z - 0.03; return V(x, -0.055 + dy * Math.cos(jo) - dz * Math.sin(jo), 0.03 + dz * Math.cos(jo) + dy * Math.sin(jo)); };
  const face = pen.facing(N(0, 0, 1)), light = mix(C.belly, '#e8c89a', 0.45);
  const ear = k => {
    const tw = P.ear * (k > 0 ? 0.014 : -0.008), x = k * (0.108 + tw), y = 0.108 - 0.03 * P.earBack, z = -0.03 - 0.03 * P.earBack;
    return { p: V(x, y, z), fn: () => {
      pen.blob([{ Q: [H(k * 0.09, 0.075, z, 0.034), H(x, y, z, 0.048, 0.048, 0.026)].map(q => q) }], C.col);
      pen.spot(V(x, y + 0.002, z + 0.026), N(k * 0.25, 0, 1), 0.027 * hs, mix(C.col, '#c98a7a', 0.45), { min: 0.1 });
    } };
  };
  const ears = [ear(1), ear(-1)].sort((a, b) => pen.depth(a.p) - pen.depth(b.p));
  const zHead = pen.depth(V(0, 0.02, 0));
  for (const e of ears) if (pen.depth(e.p) < zHead) e.fn();
  if (limbs.head) return;
  for (const k of [1, -1]) for (let i = 0; i < 3; i++) tuft(pen, V(k * 0.1, -0.015 - i * 0.032, -0.03), N(k, -0.3 - i * 0.3, -0.3), 0.066 * hs, 0.034 * hs, C.col);
  const jaw = spline([0, 1, 2].map(i => { const p = JV(0, [-0.072, -0.082, -0.08][i], [0.03, 0.11, 0.17][i]), r = [[0.066, 0.038], [0.048, 0.027], [0.03, 0.02]][i]; return [p[0], p[1], p[2], r[0] * hs, r[1] * hs, r[0] * hs]; }), 8);
  const drawJaw = () => {
    if (P.jaw > 0.12) {
      const mid = z => lerp3(V(0, -0.06, z), JV(0, -0.065, z), 0.5);
      pen.blob([{ Q: spline([S(V(0, -0.062, 0.05), 0.056 * hs, (0.014 + 0.03 * P.jaw) * hs), S(mid(0.12), 0.044 * hs, (0.01 + 0.062 * P.jaw) * hs), S(mid(0.16), 0.024 * hs, (0.008 + 0.044 * P.jaw) * hs)], 7), rim: 0 }], MOUTH, { line: 0.6 });
    }
    pen.chain(jaw, mix(C.col, light, 0.4), { rim: 0 });
    if (P.jaw > 0.3) {
      pen.chain(spline([S(JV(0, -0.06, 0.04), 0.03 * hs, 0.01 * hs), S(JV(0, -0.055, 0.14), 0.022 * hs, 0.01 * hs)], 5), TONGUE, { rim: 0 });
      for (const k of [1, -1]) pen.poly([JV(k * 0.036, -0.066, 0.132), JV(k * 0.03, -0.022, 0.148), JV(k * 0.028, -0.066, 0.162)], BONE, { line: 0.6 });
    }
  };
  if (face > -0.6) drawJaw();
  const muzzle = spline([H(0, -0.026, 0.07, 0.078, 0.058), H(0, -0.028, 0.14, 0.056, 0.046), H(0, -0.026, 0.182, 0.044, 0.038)], 9);
  pen.blob([
    { Q: [H(0, 0.014, -0.02, 0.138, 0.112, 0.118)] },
    { Q: [H(0.078, -0.035, 0.02, 0.064, 0.058, 0.064)], rim: 0 }, { Q: [H(-0.078, -0.035, 0.02, 0.064, 0.058, 0.064)], rim: 0 },
    face > -0.85 ? { Q: muzzle, col: light, rim: 0.6, bias: 0.01 } : null,
  ], C.col);
  if (P.jaw > 0.25) for (const k of [1, -1]) if (pen.facing(N(k * 0.6, 0, 0.8)) > 0.02) pen.poly([V(k * 0.044, -0.056, 0.138), V(k * 0.044, -0.11, 0.155), V(k * 0.036, -0.056, 0.172)], BONE, { line: 0.7 });
  if (face > -0.55) {
    pen.blob([{ Q: [H(0, -0.006, 0.196 + 0.004 * P.sniff, 0.038, 0.027, 0.026)], rim: 0 }], '#221a1c', { gloss: 0.25, line: 0.8 });
    for (const k of [1, -1]) pen.spot(V(k * 0.017, -0.012, 0.223), N(k * 0.4, -0.1, 0.9), 0.008 * hs, '#050304', { min: 0.3 });
    pen.spot(V(-0.012, 0.008, 0.22), N(-0.2, 0.6, 0.8), 0.009 * hs, rgba('#e8d8d8', 0.55), { min: 0.25, squash: 0.6 });
    if (face > 0.25) pen.stroke([V(0, -0.033, 0.221), V(0, -0.058, 0.212)], rgba(INK, 0.85), 0.007);
    for (const k of [1, -1]) if (pen.facing(N(k * 0.7, -0.2, 0.7)) > 0.15) pen.stroke([V(0, -0.06, 0.212), V(k * 0.044, -0.066, 0.17), V(k * 0.074, -0.052, 0.1)], rgba(INK, 0.85), 0.007);
  }
  if (face <= -0.6) drawJaw();
  for (const k of [1, -1]) {
    const nv = N(k * 0.45, 0.1, 0.89);
    pen.eye(V(k * 0.062, 0.042, 0.097), nv, 0.019 * hs, C.eye, { closed: P.closed, socket: rgba(INK, 0.75) });
    if (pen.facing(nv) > 0.14) pen.poly([V(k * 0.108, 0.078, 0.06), V(k * 0.07, 0.082, 0.102), V(k * 0.028, 0.056, 0.115), V(k * 0.062, 0.096, 0.076)], shade(C.col, -0.22), { line: 0.7 });
  }
  if (face > -0.3) pen.stroke([V(0, 0.11, 0.035), V(0, 0.062, 0.096), V(0, 0.02, 0.128)], shade(C.col, -0.32), 0.012, 0.75);
  for (const e of ears) if (pen.depth(e.p) >= zHead) e.fn();
}

/** Cabeça do urso-coruja: disco facial, olhos enormes, bico em gancho e penachos (◆ um bem maior). */
function owlHead(pen, R, o) {
  const { P, C, asym, limbs } = o;
  const { V, N, H, hs } = R;
  const face = pen.facing(N(0, 0, 1)), disc = mix(C.belly, '#fff3e2', 0.3), rim = shade(C.col, -0.35), beakC = '#e0a838';
  const tufts = [1, -1].map(k => {
    const big = k < 0 && asym.bigTuft ? 1.6 : 1, tw = P.ear * 0.02 * k;
    const a = V(k * 0.042, 0.1, 0.03), b = V(k * 0.128, 0.066, 0.0), e = V(k * 0.095, 0.08, -0.055);
    const tip = V(k * (0.13 + 0.035 * big + tw), 0.1 + 0.092 * big - 0.035 * P.earBack, -0.03 - 0.03 * big);
    return { p: V(k * 0.11, 0.14, -0.02), fn: () => {
      faces(pen, [{ pts: [a, e, tip], col: rim }, { pts: [e, b, tip], col: rim }, { pts: [a, b, tip], col: shade(C.col, -0.14), bias: 0.004 }]);
      pen.stroke([lerp3(a, b, 0.5), lerp3(lerp3(a, b, 0.5), tip, 0.8)], disc, 0.008, 0.85);
    } };
  }).sort((a, b) => pen.depth(a.p) - pen.depth(b.p));
  const zHead = pen.depth(V(0, 0.02, 0));
  for (const t of tufts) if (pen.depth(t.p) < zHead) t.fn();
  if (limbs.head) return;
  // coroa de penas em volta do rosto
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * TAU + 0.22, x = Math.cos(a), y = Math.sin(a);
    if (y > 0.82) continue;
    tuft(pen, V(x * 0.125, y * 0.112, 0.0), N(x, y * 0.9 - 0.15, -0.35), (y < 0 ? 0.085 : 0.055) * hs, 0.034 * hs, C.col);
  }
  pen.blob([{ Q: [H(0, 0.008, -0.012, 0.15, 0.135, 0.125)] }], C.col);
  const drawDisc = () => {
    for (const k of [1, -1]) pen.spot(V(k * 0.064, 0.012, 0.11), N(k * 0.42, 0, 0.91), 0.085 * hs, rim, { min: 0.12, squash: 1.04 });
    for (const k of [1, -1]) pen.spot(V(k * 0.062, 0.01, 0.116), N(k * 0.42, 0, 0.91), 0.072 * hs, disc, { min: 0.14 });
    for (const k of [1, -1]) if (pen.facing(N(k * 0.45, 0, 0.9)) > 0.2) for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 1.35 + (k > 0 ? -0.9 : 2.6);
      pen.stroke([V(k * 0.064 + Math.cos(a) * 0.05, 0.012 + Math.sin(a) * 0.05, 0.128), V(k * 0.064 + Math.cos(a) * 0.072, 0.012 + Math.sin(a) * 0.072, 0.112)], rim, 0.006, 0.75);
    }
  };
  drawDisc();
  // testa em V: sobrancelhas de coruja
  for (const k of [1, -1]) if (pen.facing(N(k * 0.4, 0.2, 0.9)) > 0.1) pen.poly([V(k * 0.135, 0.11, 0.075), V(k * 0.07, 0.092, 0.14), V(k * 0.004, 0.03, 0.165), V(k * 0.012, 0.08, 0.145), V(k * 0.07, 0.13, 0.09)], rim, { line: 0.8 });
  for (const k of [1, -1]) pen.eye(V(k * 0.062, 0.022, 0.14), N(k * 0.4, 0.04, 0.92), 0.04 * hs, C.eye, { closed: P.closed, socket: rgba(INK, 0.9) });
  // bico em gancho: a parte de baixo abre
  if (face > -0.55) {
    const open = P.jaw * 0.075;
    if (P.jaw > 0.15) pen.blob([{ Q: [H(0, -0.055 - open * 0.45, 0.135, 0.03, 0.014 + open * 0.5, 0.02)], rim: 0 }], MOUTH, { line: 0.6 });
    pen.blob([{ Q: spline([H(0, -0.058 - open, 0.11, 0.032, 0.018), H(0, -0.074 - open, 0.142, 0.02, 0.012), H(0, -0.072 - open, 0.165, 0.007)], 7), rim: 0 }], shade(beakC, -0.18), { line: 0.8 });
    pen.blob([{ Q: spline([H(0, -0.002, 0.13, 0.036, 0.032), H(0, -0.022, 0.176, 0.03, 0.03), H(0, -0.058, 0.194, 0.017, 0.022), H(0, -0.088, 0.184, 0.005)], 10), rim: 0 }], beakC, { gloss: 0.5, line: 0.9 });
    for (const k of [1, -1]) pen.spot(V(k * 0.015, -0.012, 0.195), N(k * 0.6, 0.3, 0.75), 0.007 * hs, '#4a2a10', { min: 0.25 });
  }
  for (const t of tufts) if (pen.depth(t.p) >= zHead) t.fn();
}

/** Cabeça de rato: focinho pontudo que treme, orelhas grandes e rosadas, incisivos e bigodes. */
function ratHead(pen, R, o) {
  const { P, C, asym, limbs } = o;
  const { V, N, H, hs } = R, jo = P.jaw * 0.6, sn = 0.008 * P.sniff;
  const JV = (x, y, z) => { const dy = y + 0.04, dz = z - 0.02; return V(x, -0.04 + dy * Math.cos(jo) - dz * Math.sin(jo), 0.02 + dz * Math.cos(jo) + dy * Math.sin(jo)); };
  const face = pen.facing(N(0, 0, 1)), pink = '#d8928c', light = mix(C.col, C.belly, 0.7);
  const ear = k => {
    const tw = P.ear * (k > 0 ? 0.018 : -0.01), Cx = k * (0.11 + tw), Cy = 0.158 - 0.05 * P.earBack, Cz = -0.04 - 0.05 * P.earBack;
    const u = [0.86, 0.06, -0.5 * k], torn = k > 0 && asym.tornEar;
    const ring = (rad, lift) => {
      const pts = [];
      for (let i = 0; i < 14; i++) {
        const a = i / 14 * TAU;
        let r = rad;
        if (torn && (i === 2)) r = rad * 0.35;
        else if (torn && (i === 1 || i === 3)) r = rad * 0.72;
        pts.push(V(Cx + u[0] * Math.cos(a) * r * k, Cy + Math.sin(a) * r * 1.08, Cz + u[2] * Math.cos(a) * r * k + lift));
      }
      return pts;
    };
    return { p: V(Cx, Cy, Cz), fn: () => {
      pen.blob([{ Q: [H(k * 0.052, 0.062, -0.03, 0.026), H(Cx, Cy - 0.04, Cz, 0.026)] }], C.col);
      pen.poly(ring(0.092, 0), shade(C.col, -0.06), { line: 1.3 });
      if (pen.facing(N(0.4 * k, 0, 0.92)) > 0.05) pen.poly(ring(0.066, 0.008), pink, { line: 0.5 });
    } };
  };
  const ears = [ear(1), ear(-1)].sort((a, b) => pen.depth(a.p) - pen.depth(b.p));
  const zHead = pen.depth(V(0, 0.02, 0));
  for (const e of ears) if (pen.depth(e.p) < zHead) e.fn();
  if (limbs.head) return;
  for (const k of [1, -1]) for (let i = 0; i < 2; i++) tuft(pen, V(k * 0.066, -0.02 - i * 0.026, -0.02), N(k, -0.35 - i * 0.35, -0.3), 0.055 * hs, 0.022 * hs, C.col);
  const jaw = spline([0, 1].map(i => { const p = JV(0, [-0.052, -0.05][i], [0.03, 0.14][i]); return [p[0], p[1], p[2], [0.042, 0.018][i] * hs, [0.024, 0.012][i] * hs, [0.042, 0.018][i] * hs]; }), 6);
  const whiskers = (k) => {
    if (pen.facing(N(k, 0, 0.45)) < -0.2) return;
    for (let i = 0; i < 3; i++) pen.stroke([V(k * 0.028, -0.02 - i * 0.008, 0.175), V(k * (0.11 + 0.01 * i), -0.002 - i * 0.022, 0.17 - 0.02 * i), V(k * (0.18 + 0.008 * i), -0.008 - i * 0.04 + sn, 0.12 - 0.02 * i)], '#e8ded0', 0.0048, 0.95);
  };
  if (face > -0.6) {
    if (P.jaw > 0.12) pen.blob([{ Q: [S(lerp3(V(0, -0.042, 0.11), JV(0, -0.042, 0.11), 0.5), 0.03 * hs, (0.008 + 0.042 * P.jaw) * hs, 0.05 * hs)], rim: 0 }], MOUTH, { line: 0.6 });
    pen.chain(jaw, light, { rim: 0 });
  }
  const muzzle = spline([H(0, -0.004, 0.03, 0.076, 0.062), H(0, -0.012, 0.115, 0.048, 0.04), H(0, -0.012 + sn, 0.198, 0.02, 0.018)], 11);
  pen.blob([
    { Q: [H(0, 0.01, -0.03, 0.098, 0.09, 0.094)] },
    { Q: muzzle, rim: 0.4, bias: 0.01 },
    { Q: [H(0.035, -0.028, 0.092, 0.04, 0.03, 0.044)], col: light, rim: 0.25, bias: 0.012 }, { Q: [H(-0.035, -0.028, 0.092, 0.04, 0.03, 0.044)], col: light, rim: 0.25, bias: 0.012 },
  ], C.col);
  // incisivos
  if (face > -0.25) for (const k of [1, -1]) pen.poly([V(k * 0.003, -0.036, 0.166), V(k * 0.022, -0.036, 0.162), V(k * 0.019, -0.084 - 0.008 * P.jaw, 0.168), V(k * 0.004, -0.084 - 0.008 * P.jaw, 0.17)], '#f2d890', { line: 0.7 });
  if (face > -0.55) {
    pen.blob([{ Q: [H(0, -0.008 + sn, 0.206, 0.027, 0.023, 0.02)], rim: 0 }], pink, { line: 0.8 });
    for (const k of [1, -1]) pen.spot(V(k * 0.011, -0.01 + sn, 0.226), N(k * 0.4, -0.1, 0.9), 0.0055 * hs, '#4a1418', { min: 0.3 });
    whiskers(1); whiskers(-1);
  }
  for (const k of [1, -1]) {
    const nv = N(k * 0.66, 0.2, 0.72);
    pen.eye(V(k * 0.062, 0.03, 0.062), nv, 0.022 * hs, C.eye, { closed: P.closed, socket: rgba(INK, 0.85) });
    if (pen.facing(nv) > 0.14 && !P.closed) pen.spot(V(k * 0.058, 0.038, 0.078), nv, 0.005 * hs, '#fff2f0', { min: 0.2 });
  }
  for (const e of ears) if (pen.depth(e.p) >= zHead) e.fn();
}
const HEADS = { canine: canineHead, bear: bearHead, owl: owlHead, rat: ratHead };

// ================================================================ corpo comum
function mammal(pen, r, o, B) {
  const { t, ph, anim, det, asym, limbs, id } = o;
  const P = pose(anim, t, ph, o.frame, B), c = pen.ctx;
  const C = { col: r.color || '#7a7a78', belly: r.belly || '#c9c4b8', eye: r.eye || '#e0c040', claw: r.claw || (B.claws ? '#d8ccb0' : '#2c2428'), breath: r.breath || '#ff7a1e' };
  const hound = id === 'cao-infernal', dire = id === 'lobo-atroz', bear = id === 'urso-pardo', owl = id === 'urso-coruja', rat = id === 'rato-gigante', dog = B.head === 'canine';
  const F = B.fore, Hd = B.hind, zSh = F.sh[2], zHip = Hd.hip[2], pivY = Hd.hip[1] + P.rearDy;
  const br = 1 + 0.04 * P.br;
  // transforma o que fica acima das patas: balanço, agachar de frente/atrás, esticar no galope, erguer o tronco
  const rear = (q, w) => {
    const a = P.up * w;
    if (!a) return q;
    const dy = q[1] - pivY, dz = q[2] - zHip;
    return [q[0], pivY + dy * Math.cos(a) + dz * Math.sin(a), zHip + dz * Math.cos(a) - dy * Math.sin(a)];
  };
  const T = (x, y, z) => {
    const u = clamp((z - zHip) / (zSh - zHip), 0, 1), h = clamp((y - 0.05) * 2.8, 0, 1);
    return rear([x, y + (P.bob - P.drop + lerp(P.rearDy, P.frontDy, u)) * h, z + P.shift + P.stretch * (u - 0.5) * h], clamp((z - zHip) / 0.22, 0, 1));
  };
  const M = (m, x = 0, k = 1) => S(T(x, m[0], m[1]), m[2] * k, m[3] * k, m[4] * k);

  const chest = M(B.chest, 0, br), waist = M(B.waist, 0, br), rump = M(B.rump), withers = M(B.withers);
  const torsoD = pen.depth([0, 0, -0.04 + P.shift]);
  // cabeça: posição e referência
  const hr = T(B.hc[0], B.hc[1], B.hc[2]);
  const deadHead = [0.02, 0.18 + 0.02 * rat, B.hc[2] + 0.08];
  const headC = lerp3(add3(hr, [P.head[0], P.head[1], P.head[2]]), deadHead, P.dead);
  const R = headRig(headC, P.yaw, P.pitch - P.up * 0.75, B.hs);

  // ---------------------------------------------- pescoço
  const n0 = T(0, B.neck[0][0], B.neck[0][1]);
  const n1 = lerp3(add3(T(0, B.neck[1][0], B.neck[1][1]), [P.head[0] * 0.55, P.head[1] * 0.55, P.head[2] * 0.55]), lerp3(n0, deadHead, 0.55), P.dead);
  const nEnd = R.V(0, -0.02, -0.04);
  const rn0 = B.neck[0][2], rn1 = B.neck[1][2];
  const neck = spline([S(n0, rn0, rn0 * 1.05, rn0), S(n1, rn1, rn1 * 1.08, rn1), S(nEnd, rn1 * 0.8)], 11);

  // ---------------------------------------------- cauda
  const tq = (() => {
    const L = B.tail, n = L.pts.length, q = [];
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), [y, z] = L.pts[i];
      const wag = (Math.sin(P.tail - u * 3) * P.tailAmp * u * 1.6 * (P.wave ? 0.8 : 1)) + L.side * Math.sin(u * 2.6) + (L.x ? L.x[i] : 0);
      const base = T(0, y + P.tailLift * u * u * (hound ? 0.35 : 1.6), z);
      const down = [wag * 0.4 + L.side * u, lerp(Math.max(L.r[i], B.rump[0] - P.drop), L.r[i] * 0.95, smooth01(u * 1.6)), z - 0.02];
      const p = lerp3([base[0] + wag, base[1] + (L.bare ? 0.025 * Math.sin(P.tail * 2 - u * 4) * u : 0), base[2]], down, P.dead);
      q.push(S(p, L.r[i]));
    }
    return spline(q, L.bare ? 26 : 16);
  })();
  const tailD = pen.depth([tq[tq.length >> 1][0], 0, tq[tq.length >> 1][2]]);
  const tailCol = rat ? '#c48680' : hound ? C.col : owl ? shade(C.col, -0.12) : shade(C.col, dire ? -0.08 : -0.04);
  pen.add(tailD, () => {
    const brush = B.tail.brush;
    const tufts = (back) => {
      if (!brush) return;
      for (let i = 2; i < 15; i += 2) {
        const q = tq[i], nx = tq[Math.min(15, i + 1)], dir = unit(sub3(nx, q)), w = q[3];
        const dirs = [[0, -1, -0.2], [1, -0.3, 0], [-1, -0.3, 0], [0, 1, -0.2]];
        for (const d0 of dirs) {
          const d = unit(add3(unit(d0), sc3(dir, 0.9)));
          if ((pen.facing(d) < -0.1) !== back || (P.dead > 0.5 && d[1] < -0.2)) continue; // deitado: nada atravessa o chão
          tuft(pen, [q[0] + d0[0] * w * 0.45, q[1] + d0[1] * w * 0.45, q[2]], d, w * 1.05 * brush, w * 0.62, tailCol, { bend: 0.55 });
        }
      }
    };
    tufts(true);
    pen.blob([{ Q: tq }], tailCol, { gloss: rat ? 0.2 : 0 });
    tufts(false);
    const tip = tq[tq.length - 1], prev = tq[tq.length - 3];
    if (brush) tuft(pen, [tip[0], tip[1], tip[2]], unit(sub3(tip, prev)), 0.08 * brush, 0.042 * brush, dire || dog ? shade(C.col, -0.22) : tailCol);
    if (rat && det) for (let i = 2; i < 25; i += 2) { // anéis da cauda pelada
      const q = tq[i];
      pen.stroke([[q[0] - q[3] * 0.7, q[1] + q[3] * 0.55, q[2]], [q[0], q[1] + q[3] * 0.85, q[2]], [q[0] + q[3] * 0.7, q[1] + q[3] * 0.55, q[2]]], '#8a4c48', 0.0055, 0.85);
    }
    if (hound) flames(pen, [tip[0], tip[1], tip[2]], 0.14, ph, C.breath, 2);
  });

  // ---------------------------------------------- patas
  const toes = (paw, s, rp, col) => {
    const n = B.claws || rat ? [-1.2, -0.4, 0.4, 1.2] : [-1, 0, 1], w = rat ? 0.55 : 0.6;
    const list = n.map(k => add3(paw, [k * rp * w + 0.008 * s, -rp * 0.2, rp * (rat ? 1.35 : 1.05) - Math.abs(k) * rp * 0.14]));
    list.sort((a, b) => pen.depth(a) - pen.depth(b));
    for (const b of list) {
      pen.chain([S(b, rp * (rat ? 0.22 : 0.34), rp * 0.3, rp * 0.4)], rat ? '#d8928c' : col, { rim: 0 });
      const len = rp * 0.62 * (B.claws || 1);
      pen.cone([add3(b, [0, rp * 0.1, rp * 0.2]), add3(b, [0, rp * 0.06, rp * 0.2 + len * 0.6]), add3(b, [0, -rp * 0.26, rp * 0.2 + len])], rp * (rat ? 0.11 : 0.17), rat ? '#e8d8c8' : C.claw, { n: 5, line: 0.6 });
    }
  };
  const leg = i => {
    const fore = i < 2, s = i % 2 ? -1 : 1, mv = P.paw[i], L = fore ? F : Hd;
    const lost = fore ? (s > 0 ? limbs.armL : limbs.armR) : (s > 0 ? limbs.legL : limbs.legR);
    const noPaw = fore ? (s > 0 ? limbs.handL : limbs.handR) : false;
    const base = fore ? L.sh : L.hip, rr = L.r, rp = rr[3];
    const stag = (fore ? s : -s) * (B.stance || 0) * (1 - P.dead); // parado: um par à frente, o outro atrás (de lado leem-se as quatro)
    let paw = [(L.foot[0] + mv.x) * s, rp * 0.72 + mv.y, L.foot[1] + mv.z + stag];
    if (fore && P.up) { const q = rear(paw, 1); paw = [q[0], Math.max(q[1], rp * 0.72 + mv.y), q[2]]; }
    const sh = T(base[0] * s, base[1], base[2]);
    sh[2] += mv.z * 0.25 * (1 - P.dead) + stag * 0.6; // a escápula e a bacia acompanham a passada
    const lift = clamp(mv.y * 1.6, 0, 0.12);
    const ankle = fore
      ? [paw[0] - 0.006 * s, paw[1] + L.wrist - lift * 0.25, paw[2] - 0.028 + lift * 0.9]
      : [paw[0] - 0.012 * s, paw[1] + L.hock[0] - lift * 0.3, paw[2] + L.hock[1] + lift * 0.6];
    if (P.dead) { const limp = lerp3(paw, sh, fore ? 0.2 : 0.3); for (let j = 0; j < 3; j++) ankle[j] = lerp(ankle[j], limp[j], P.dead); } // perna largada, quase reta
    const bend = fore ? [0.42 * s, 0, -1] : [0.34 * s, 0, 1];
    const J = ik(sh, ankle, L.a, L.b, bend), el = J.k, wr = J.f;
    const dx = paw[0] - (wr[0] + (paw[0] - ankle[0])), end = add3(paw, [dx, wr[1] - ankle[1], wr[2] - ankle[2]]); // pata segue o punho se o alvo estiver fora do alcance
    o.probe?.push({ i, miss: Math.hypot(wr[0] - ankle[0], wr[1] - ankle[1], wr[2] - ankle[2]), paw: end }); // teste: a pata chega onde foi pedida
    const far = s * pen.view[0] < -0.25;
    let d = pen.depth([(sh[0] + paw[0]) / 2, 0, (sh[2] + paw[2]) / 2]) + 0.015;
    if (far) d = Math.min(d, torsoD - 0.02 + pen.depth(paw) * 0.001);
    else d = Math.max(d, Math.abs(pen.view[0]) > 0.25 ? torsoD + 0.02 + pen.depth(paw) * 0.001 : d);
    const col = farTone(pen, C.col, s); // as patas de lá, um tom mais escuro
    const mass = fore ? S(add3(sh, [0.008 * s, -0.012, 0]), rr[0] * 0.8, rr[0] * 1.32, rr[0] * 1.14) : S(add3(sh, [0.006 * s, -0.035, 0.016]), rr[0] * 0.86, rr[0] * 1.3, rr[0] * 1.16);
    mass[1] = lerp(mass[1], Math.max(mass[1], mass[4] * 0.95), P.dead); // deitado: a anca não atravessa o chão
    if (lost) { pen.add(d, () => stump(pen, spline([mass, S(lerp3(sh, el, 0.6), rr[1] * 1.3)], 6), col)); return; }
    const upper = spline(fore
      ? [mass, S(lerp3(sh, el, 0.55), rr[0] * 0.55, rr[0] * 0.86, rr[0] * 0.8), S(el, rr[1] * 1.02)]
      : [mass, S(lerp3(sh, el, 0.55), rr[0] * 0.7, rr[0] * 0.98, rr[0] * 0.9), S(el, rr[1] * 1.04)], 11);
    const lower = spline(fore
      ? [S(el, rr[1]), S(lerp3(el, wr, 0.26), rr[1] * 1.12), S(lerp3(el, wr, 0.74), rr[2] * 1.02), S(wr, rr[2] * 1.08)]
      : [S(el, rr[1]), S(lerp3(el, wr, 0.3), rr[1] * 0.94), S(lerp3(el, wr, 0.78), rr[2] * 0.94), S(wr, rr[2] * 1.2)], 11);
    const meta = spline([S(wr, rr[2] * 1.12), S(lerp3(wr, end, 0.55), rr[2] * 0.98), S(end, rr[2] * 1.04)], 7);
    const foot = [S(add3(end, [0, 0.002, -rp * 0.3]), rp * 0.78, rp * 0.66, rp * 0.82), S(add3(end, [0, 0, rp * 0.3]), rp, rp * 0.72, rp * 1.14)];
    pen.add(d, () => {
      // mechas atrás do cotovelo e da coxa
      if (!hound && !rat) {
        if (fore) tuft(pen, add3(el, [0, 0.012, -rr[1] * 0.6]), [0.1 * s, -0.55, -1], rr[1] * 2.1, rr[1] * 0.75, col);
        else for (let k = 0; k < 3; k++) tuft(pen, add3(lerp3(sh, el, 0.2 + k * 0.3), [0.01 * s, -0.02, -rr[0] * (0.85 - k * 0.18)]), [0.2 * s, -0.75, -1], rr[0] * 0.85, rr[0] * 0.36, col);
      }
      pen.blob([
        { Q: upper, bias: -0.012 }, { Q: lower, rim: 0.25 }, { Q: meta, rim: 0, bias: 0.001 },
        noPaw ? null : { Q: foot, col: rat ? '#c8827c' : col, bias: 0.05, rim: rat ? 0.3 : 0.55 },
      ], col);
      // cotovelo / joelho / jarrete marcados
      if (det) {
        const q = fore ? add3(el, [rr[1] * 0.5 * s, 0, -rr[1] * 0.75]) : add3(el, [rr[1] * 0.55 * s, 0, rr[1] * 0.75]);
        if (pen.facing([s, 0, fore ? -0.6 : 0.6]) > 0.2) pen.stroke([add3(q, [0, 0.04, 0]), add3(q, [0, 0, fore ? -0.012 : 0.012]), add3(q, [0, -0.036, fore ? 0.012 : -0.012])], shade(col, -0.5), 0.008, 0.85);
        if (!fore && pen.facing([s, 0, -0.5]) > 0.2) pen.stroke([add3(wr, [rr[2] * s, 0.04, -rr[2]]), add3(wr, [rr[2] * s, 0.005, -rr[2] * 0.5]), add3(wr, [rr[2] * s, -0.04, -rr[2] * 0.2])], shade(col, -0.55), 0.008, 0.85);
        if (fore && pen.facing([s * 0.5, 0, 0.85]) > 0.2) pen.stroke([add3(sh, [-rr[0] * 0.35 * s, rr[0] * 0.7, rr[0]]), add3(sh, [rr[0] * 0.45 * s, -rr[0] * 0.3, rr[0] * 1.05]), add3(sh, [rr[0] * 0.3 * s, -rr[0] * 1.4, rr[0] * 0.7])], shade(col, -0.42), 0.009, 0.8);
      }
      if (hound && det && !P.dead) { // veias de brasa nas patas
        const q = lerp3(el, wr, 0.3);
        if (pen.facing([s, 0, 0.3]) > 0.2) pen.stroke([add3(el, [rr[1] * s, -0.02, 0.01]), add3(q, [rr[1] * s * 0.95, -0.02, -0.014]), add3(lerp3(el, wr, 0.68), [rr[2] * s, 0, 0.012])], C.breath, 0.0085);
      }
      const scarred = dire ? s < 0 : bear && s > 0; // lobo atroz no ombro direito, urso no esquerdo
      if (scarred && fore && asym.scar && pen.facing([s, 0, 0]) > 0.02) for (let k = 0; k < 3; k++) { // ◆ cicatriz no ombro
        const at = (dy, dz) => add3(sh, [rr[0] * 0.99 * s, dy + 0.015 - k * 0.012, dz + (k - 1) * 0.052]);
        pen.poly([at(0.11, 0.05), at(0.015, 0.02), at(-0.085, -0.035), at(0.008, -0.008)], '#d8c4b4', { line: 0.45, ink: '#5a2a26' });
      }
      if (noPaw) { stump(pen, meta.slice(0, 4), col); return; }
      toes(end, s, rp, col);
    });
  };
  for (let i = 0; i < 4; i++) leg(i);

  // ---------------------------------------------- tronco, pescoço e marcações
  const light = C.belly, sadd = shade(C.col, dire ? -0.28 : -0.24);
  pen.add(torsoD, () => {
    // mechas que saem por trás da silhueta e as da frente, juntas num mesmo laço
    const coat = [];
    const hairy = !hound;
    const add = (p, d, len, w, col = C.col, line = 1) => coat.push({ p, d: unit(d), len, w, col, line });
    if (hairy) {
      const along = (m, k) => T(m[2] * k[0], m[0] + m[3] * k[1], m[1] + m[4] * k[2]);
      const big = dire ? 1.25 : bear ? 1.05 : rat ? 0.75 : 1;
      for (let i = 0; i < 4; i++) { // lombo
        const u = i / 3, m = u < 0.5 ? B.rump : B.waist;
        add(along(m, [0, 0.82, u < 0.5 ? 0.4 - u * 1.4 : 0.2 - (u - 0.66)]), [0, 0.45, -1], 0.06 * big, 0.038 * big);
      }
      for (const s of [1, -1]) {
        add(along(B.rump, [s * 0.55, 0.35, -0.7]), [s * 0.45, 0, -1], 0.062 * big, 0.038 * big);
        add(along(B.rump, [s * 0.45, -0.3, -0.75]), [s * 0.3, -0.45, -1], 0.065 * big, 0.038 * big);
        add(along(B.chest, [s * 0.82, -0.25, 0.3]), [s, -0.75, 0.1], 0.07 * big, 0.033 * big);
        add(along(B.waist, [s * 0.6, -0.65, 0]), [s * 0.45, -1, -0.45], 0.06 * big, 0.028 * big);
      }
      for (let i = -2; i <= 2; i++) add(T(i * B.chest[2] * 0.3, B.chest[0] - B.chest[3] * (0.62 - Math.abs(i) * 0.08), B.chest[1] + B.chest[4] * 0.62), [i * 0.28, -1, 0.28], (0.1 - Math.abs(i) * 0.016) * big, 0.033 * big, rat || bear ? C.col : light);
    }
    const drawCoat = behind => { for (const q of coat) if ((pen.facing(q.d) < -0.25) === behind && !(P.dead > 0.5 && q.d[1] < -0.3)) tuft(pen, q.p, q.d, q.len, q.w, q.col, { line: q.line }); };
    // lobo atroz: juba eriçada na nuca (placas altas e escuras) · cão infernal: espinhaço e chamas. O que fica do outro lado vai antes
    const crest = behind => {
      if (dire) for (let i = 7; i >= 0; i--) {
        const u = i / 7;
        const base = u < 0.5 ? lerp3(add3(n1, [0, rn1 * 0.85, -0.02]), add3(n0, [0, rn0 * 0.9, -0.03]), u * 2) : lerp3(add3(n0, [0, rn0 * 0.9, -0.03]), T(0, B.waist[0] + B.waist[3] * 0.75, B.waist[1]), (u - 0.5) * 2);
        const h = (0.155 - 0.075 * Math.abs(u - 0.35)) * (1 + 0.12 * P.crest + 0.04 * Math.sin(ph * 2 + i));
        for (const s of [0, 1, -1]) {
          const d = [s * 0.55, 1, -0.55];
          if ((pen.facing(d) < -0.25) === behind) tuft(pen, add3(base, [s * 0.075, -Math.abs(s) * 0.03, 0]), d, h * (s ? 0.72 : 1), 0.038, shade(C.col, -0.34), { bend: -0.35 });
        }
      }
      if (hound) {
        if ((pen.facing([0, 0, 1]) > 0.25) === behind) for (let i = 0; i < 3; i++) flames(pen, add3(lerp3(n1, n0, 0.15 + i * 0.5), [0, lerp(rn1, rn0, i * 0.5) * 0.75, -0.04]), 0.16 - i * 0.025, ph + i * 2.1, C.breath, i);
        if (!behind) for (let i = 0; i < 6; i++) {
          const u = i / 5, p = lerp3(T(0, B.withers[0] + B.withers[3] * 0.8, B.withers[1] - 0.04), T(0, B.rump[0] + B.rump[3] * 0.8, B.rump[1]), u);
          tuft(pen, p, [0, 1, -0.7], 0.06 - 0.02 * u, 0.02, shade(C.col, -0.3));
        }
      }
    };
    crest(true);
    drawCoat(true);

    const chains = [
      { Q: [rump] },
      { Q: spline([rump, waist, chest], 11) },
      { Q: [chest], rim: hound ? 0.55 : 0.3 },
      { Q: [withers], rim: 0 },
      { Q: neck, rim: 0, bias: 0.015 },
    ];
    // barriga e garganta claras
    const gut = spline([S(T(0, B.chest[0] - B.chest[3] * 0.56, B.chest[1] + 0.02), B.chest[2] * 0.66, B.chest[3] * 0.46, B.chest[4] * 0.6), S(T(0, B.waist[0] - B.waist[3] * 0.56, B.waist[1]), B.waist[2] * 0.66, B.waist[3] * 0.46, B.waist[4] * 0.8)], 6);
    if (!bear && !rat) chains.push({ Q: gut, col: hound ? shade(light, -0.05) : light, rim: 0.15, bias: -0.001 });
    else if (rat) chains.push({ Q: gut, col: mix(C.col, light, 0.75), rim: 0.15, bias: -0.001 });
    if (pen.facing([0, 0, 1]) > -0.35) {
      const bib = S(T(0, B.chest[0] - B.chest[3] * 0.12, B.chest[1] + B.chest[4] * 0.62), B.chest[2] * 0.6, B.chest[3] * 0.7, B.chest[4] * 0.45);
      if (!bear) chains.push({ Q: [bib], col: hound ? mix(C.col, light, 0.6) : rat ? mix(C.col, light, 0.75) : light, rim: 0.25, bias: 0.012 });
      if (dog && !hound) chains.push({ Q: spline([S(add3(n0, [0, -0.02, rn0 * 0.62]), rn0 * 0.5, rn0 * 0.62, rn0 * 0.4), S(add3(n1, [0, -rn1 * 0.45, rn1 * 0.55]), rn1 * 0.46, rn1 * 0.55, rn1 * 0.4), S(R.V(0, -0.075, 0.0), 0.03)], 7), col: light, rim: 0.1, bias: 0.022 });
    }
    // sela escura no lombo do lobo
    if ((dog && !hound) || rat) chains.push({ Q: spline([S(T(0, B.withers[0] + B.withers[3] * 0.5, B.withers[1] - 0.04), B.withers[2] * 0.72, 0.05, 0.11), S(T(0, B.waist[0] + B.waist[3] * 0.58, B.waist[1]), B.waist[2] * 0.66, 0.05, 0.13), S(T(0, B.rump[0] + B.rump[3] * 0.6, B.rump[1] + 0.01), B.rump[2] * 0.6, 0.045, 0.11)], 8), col: rat ? shade(C.col, -0.18) : sadd, rim: 0, bias: 0.008 });
    pen.blob(chains, C.col);
    drawCoat(false);

    // marcas de cada bicho
    const side = (s, y, z, m) => T(s * m[2] * 0.99, y, z);
    for (const s of [1, -1]) {
      const vis = pen.facing([s, 0, 0]);
      if (vis < 0.15) continue;
      if (hairy && det) for (let i = 0; i < 5; i++) { // fios no flanco
        const z = -0.28 + i * 0.09, y = B.waist[0] + 0.03 - (i % 2) * 0.05;
        pen.stroke([side(s, y + 0.035, z + 0.04, B.waist), side(s, y + 0.01, z, B.waist), side(s, y - 0.028, z - 0.03, B.waist)], shade(C.col, -0.36), 0.008, 0.75);
      }
      if (hound) { // costelas marcadas e rachaduras de brasa
        for (let i = 0; i < 4; i++) {
          const z = 0.075 - i * 0.062, top = B.waist[0] + 0.07 - i * 0.008;
          pen.stroke([T(s * (0.118 - i * 0.012), top, z), T(s * (0.138 - i * 0.015), top - 0.09, z - 0.02), T(s * (0.105 - i * 0.014), top - 0.17 + i * 0.022, z + 0.015)], shade(C.col, -0.55), 0.014, 0.95);
        }
        const crack = pts => { pen.stroke(pts, '#8a1e08', 0.024); pen.stroke(pts, C.breath, 0.012); pen.stroke(pts, '#ffd860', 0.0045 * (0.7 + 0.5 * P.glow)); };
        crack([T(s * 0.066, 0.72, -0.12), T(s * 0.075, 0.69, -0.18), T(s * 0.09, 0.715, -0.22)]);
        if (s > 0 && asym.crack) { // ◆ rachadura grande só no flanco esquerdo
          crack([T(0.12, 0.76, 0.06), T(0.128, 0.68, 0.0), T(0.1, 0.71, -0.06), T(0.085, 0.64, -0.12), T(0.108, 0.6, -0.2)]);
          crack([T(0.128, 0.68, 0.0), T(0.135, 0.59, 0.035), T(0.12, 0.54, -0.01)]);
        }
      }
      if (s > 0 && asym.scar && (id === 'lobo' || rat)) for (let k = 0; k < 3; k++) { // ◆ talhos antigos no flanco esquerdo
        const y = B.waist[0] + 0.085 - k * 0.012, z = B.waist[1] - 0.02 - k * 0.055, m = B.waist;
        const at = (dy, dz, w) => T(m[2] * 1.02 + w, y + dy, z + dz);
        pen.poly([at(0.02, 0.045, 0), at(-0.05, 0.022, 0.006), at(-0.13, -0.035, 0), at(-0.055, -0.002, 0.006)], mix(C.col, '#d8b0a0', 0.62), { line: 0.45, ink: '#4a2a26' });
      }
    }
    // ◆ urso: mancha clara no peito, puxada para o ombro esquerdo
    if (bear) {
      const m = B.chest, pale = mix(C.belly, '#e8cc98', 0.5);
      const surf = (a, y) => T(Math.sin(a) * m[2] * br * 1.01, y, m[1] + Math.cos(a) * m[4] * br * 1.02);
      const shown = asym.blaze ? [[-0.4, 0.66], [-0.12, 0.56], [0.05, 0.5], [0.2, 0.58], [0.45, 0.62], [0.9, 0.7], [1.3, 0.77], [0.8, 0.75], [0.35, 0.71], [0, 0.63]] : [[-0.35, 0.66], [0, 0.52], [0.35, 0.66], [0, 0.63]];
      const seen = shown.filter(([a]) => pen.facing([Math.sin(a), 0, Math.cos(a)]) > -0.05);
      if (seen.length > 2) { pen.poly(seen.map(([a, y]) => surf(a, y)), pale, { line: 0.6, ink: shade(C.col, -0.3) }); if (pen.facing([0, 0, 1]) > 0.1) tuft(pen, surf(0.05, 0.53), [0, -1, 0.25], 0.075, 0.035, pale); }
    }
    // urso-coruja: penas em degraus no peito e nos ombros (◆ remendo claro no ombro direito)
    if (owl) {
      const m = B.chest, rows = [[0.5, C.belly, 4], [0.585, mix(C.col, C.belly, 0.8), 5], [0.665, mix(C.col, C.belly, 0.45), 6], [0.745, C.col, 7]];
      for (const [y0, col, n] of rows) { // de baixo para cima: a ponta redonda de cada fileira cobre a de baixo
        const list = [];
        for (let i = -n; i <= n; i++) {
          const a = i / n * 2.0 + (n % 2 ? 0.07 : -0.07);
          if (pen.facing([Math.sin(a), 0, Math.cos(a)]) < 0.2) continue;
          const y = y0 - 0.045 * Math.max(0, Math.cos(a)); // a fileira desce no meio do peito
          const k = Math.sqrt(clamp(1 - ((y - m[0]) / m[3]) ** 2, 0.5, 1)); // e encosta na curva do tronco
          const tone = asym.patch && a < -0.55 && a > -1.75 && y0 > 0.57 ? '#efe2c4' : col;
          list.push({ a, tone, p: T(Math.sin(a) * m[2] * br * 1.06 * k, y, m[1] + Math.cos(a) * m[4] * br * 1.07 * k) });
        }
        list.sort((p, q) => pen.depth(p.p) - pen.depth(q.p));
        for (const q of list) feather(pen, q.p, [Math.cos(q.a), 0, -Math.sin(q.a)], pen.screenX([Math.sin(q.a), 0, Math.cos(q.a)]) > 0.35 ? shade(q.tone, -0.18) : q.tone, shade(C.col, -0.34));
      }
    }
    crest(false);
  });

  // ---------------------------------------------- cabeça
  const headD = pen.depth(headC) + 0.03;
  if (limbs.head) pen.add(headD, () => stump(pen, neck.slice(5), C.col));
  else pen.add(Math.abs(pen.view[0]) > 0.7 ? Math.max(headD, torsoD + 0.05) : headD, () => HEADS[B.head](pen, R, { P, B, C, asym, limbs, id, ph }));
}

/** Três línguas de fogo opacas que tremulam (nuca e ponta da cauda do cão infernal). */
function flames(pen, base, h, ph, color, seed) {
  const list = [[-0.55, 0.62, 1.9], [0.5, 0.74, 4.1], [0, 1, 0]];
  for (const [dx, k, off] of list) {
    const w = Math.max(0.034, h * 0.24 * (0.7 + k * 0.4)), tall = h * k * (1 + 0.16 * Math.sin(ph * 2 + off + seed)), sway = h * 0.18 * Math.sin(ph * 3 + off + seed);
    // largura na horizontal DA TELA: de perfil a chama não vira um risco
    const side = [pen.cos, 0, -pen.sin];
    const at = (x, y, z = 0) => add3(add3(base, [dx * h * 0.3, y, z + dx * h * 0.16]), sc3(side, x));
    const tongue = (s, col, line) => pen.poly([at(-w * s, 0), at(-w * 1.15 * s, tall * 0.3 * s), at(-w * 0.45 * s + sway * 0.4, tall * 0.55 * s, -0.02), at(sway, tall * s, -0.05), at(w * 0.55 * s + sway * 0.3, tall * 0.5 * s, -0.02), at(w * 1.1 * s, tall * 0.24 * s), at(w * s, -0.005)], col, { line, ink: '#7a1608' });
    tongue(1, '#d9361a', 0.7); tongue(0.68, color, 0); tongue(0.38, '#ffe27a', 0);
  }
}

// ================================================================ basilisco: lagarto baixo de oito patas
function basilisk(pen, r, o) {
  const { t, ph, anim, det, asym, limbs } = o;
  const B = { look: 0.34, tail: { amp: 0.1 }, a1: 'bite', a2: 'gaze', gait: GAIT.short };
  const P = pose(anim === 'cr_walk' || anim === 'cr_run' ? 'cr_idle' : anim, anim === 'cr_walk' || anim === 'cr_run' ? 0 : t, anim === 'cr_walk' || anim === 'cr_run' ? 0 : ph, o.frame, B);
  const walking = anim === 'cr_walk' || anim === 'cr_run', run = anim === 'cr_run';
  const col = r.color || '#5a6a3a', belly = r.belly || '#a8a070', eyeC = r.eye || '#59ff2a';
  const spike = shade(r.spot || '#3a4a2a', -0.05), bone = '#d8d2b0';
  const br = 1 + 0.045 * P.br;
  const slither = z => (walking ? 0.06 * Math.sin(ph + z * 5.2) : anim === 'cr_idle' ? 0.012 * Math.sin(ph + z * 4) : 0) * (1 - P.dead);
  const bob = walking ? 0.012 * Math.sin(ph * 2) : 0.01 * P.br;
  const drop = 0.09 * P.dead;
  const T = (x, y, z) => {
    const u = clamp((z + 0.35) / 0.7, 0, 1), h = clamp((y - 0.04) * 4, 0, 1);
    return [x + slither(z), y + (bob - drop + lerp(P.rearDy, P.frontDy, u)) * h, z + P.shift];
  };
  const M = (x, y, z, hw, hh, hz) => S(T(x, y, z), hw, hh, hz);

  const headC = lerp3(add3(T(0, 0.73, 0.5), P.head), [0.02, 0.19, 0.62], P.dead);
  const R = headRig(headC, P.yaw, P.pitch, 1.18);
  const hips = M(0, 0.37, -0.29, 0.16, 0.14, 0.15), mid = M(0, 0.4, -0.06, 0.2 * br, 0.17 * br, 0.17), chest = M(0, 0.42, 0.2, 0.18 * br, 0.17 * br, 0.16);
  const torsoD = pen.depth([0, 0, -0.04]);

  // ---------------------------------------------- espinhos em duas fileiras (◆ um quebrado na esquerda)
  const spine = (base, size, s, broken) => {
    const tip = add3(base, [s * size * 0.3, size, -size * 0.45]);
    const a = add3(base, [0, 0, size * 0.42]), b = add3(base, [0, 0, -size * 0.42]), w = add3(base, [s * size * 0.4, 0, 0]);
    pen.add(tip, () => {
      if (broken) {
        const m1 = lerp3(a, tip, 0.34), m2 = lerp3(b, tip, 0.3);
        pen.poly([a, m1, lerp3(m1, m2, 0.35), add3(lerp3(m1, m2, 0.55), [0, size * 0.14, 0]), lerp3(m1, m2, 0.75), m2, b], spike, { line: 0.9 });
        pen.stroke([m1, m2], shade(bone, -0.18), 0.008);
        return;
      }
      faces(pen, [{ pts: [a, b, tip], col: spike }, { pts: [a, w, tip], col: shade(spike, 0.08) }, { pts: [w, b, tip], col: shade(spike, -0.12) }]);
      pen.stroke([lerp3(base, tip, 0.55), lerp3(base, tip, 0.9)], mix(spike, bone, 0.5), 0.008);
    }, 0.012);
  };
  const rows = [[-0.42, 0.43, 0.085], [-0.3, 0.495, 0.12], [-0.17, 0.53, 0.14], [-0.04, 0.55, 0.15], [0.09, 0.555, 0.14], [0.22, 0.56, 0.12]];
  rows.forEach(([z, y, size], i) => { for (const s of [1, -1]) spine(T(s * 0.082, y, z), size * (1 + 0.1 * P.crest) * (s < 0 ? 0.95 : 1), s, s > 0 && i === 3 && asym.brokenSpike); });

  // ---------------------------------------------- cauda grossa com ponta enrolada para cima
  const tail = (() => {
    const pts = [[0.37, -0.36], [0.3, -0.53], [0.2, -0.68], [0.17, -0.82], [0.27, -0.92], [0.43, -0.9]], rad = [0.14, 0.11, 0.078, 0.052, 0.034, 0.016];
    return spline(pts.map(([y, z], i) => {
      const u = i / 5, wag = Math.sin((walking ? ph : ph + P.tail) - u * 3.4) * (walking ? 0.12 : 0.08) * u + 0.14 * Math.sin(u * 2.4);
      const q = lerp3(T(wag, y, z), [wag * 0.5 + 0.1 * u, Math.max(0.035, rad[i]), z], P.dead);
      return S(q, rad[i]);
    }), 18);
  })();
  pen.add(pen.depth([tail[8][0], 0, tail[8][2]]), () => {
    pen.blob([{ Q: tail }, { Q: spline(tail.filter((_, i) => i < 14 && i % 2 === 0).map(q => S([q[0], q[1] - q[4] * 0.55, q[2]], q[3] * 0.62, q[4] * 0.42, q[5] * 0.7)), 9), col: belly, rim: 0.1 }], col);
    if (det) for (let i = 2; i < 16; i += 2) { const q = tail[i]; pen.stroke([[q[0] - q[3] * 0.62, q[1] + q[3] * 0.5, q[2]], [q[0], q[1] + q[3] * 0.93, q[2] - 0.022], [q[0] + q[3] * 0.62, q[1] + q[3] * 0.5, q[2]]], shade(col, -0.42), 0.009, 0.85); }
  });
  for (let i = 3; i < 15; i += 3) spine([tail[i][0], tail[i][1] + tail[i][4] * 0.8, tail[i][2]], 0.085 - i * 0.0035, i % 2 ? 0.25 : -0.25, false);

  // ---------------------------------------------- oito patas curtas, abertas para os lados (pares defasados de 1/4)
  const Z = [0.27, 0.08, -0.11, -0.31];
  for (let p = 0; p < 4; p++) for (const s of [1, -1]) {
    const lost = p < 2 ? (s > 0 ? limbs.armL : limbs.armR) : (s > 0 ? limbs.legL : limbs.legR);
    const noPaw = p < 2 && (s > 0 ? limbs.handL : limbs.handR);
    const g = run ? { duty: 0.3, stride: 0.17, lift: 0.08 } : { duty: 0.5, stride: 0.17, lift: 0.07 };
    const st = walking ? step(t, p * 0.25 + (s > 0 ? 0 : 0.5), g.duty, g.stride, g.lift) : { z: 0, y: 0 };
    const spread = (p === 0 || p === 3 ? 1.06 : 0.97) * (1 - 0.06 * (p % 2));
    let paw = [s * ((p < 2 ? 0.37 : 0.45) * spread + 0.03 * P.dead), 0.034 + st.y + (s < 0 ? 0.08 : 0) * P.dead, Z[p] + (p < 2 ? 0.05 : -0.05) + st.z + (walking ? 0 : s * 0.048 * (1 - P.dead)) + P.dead * (p < 2 ? 0.13 : -0.13) * (s > 0 ? 1.1 : 0.5)];
    if (p === 0 && !walking) { // patada/bote: o primeiro par sai do chão
      const up = anim === 'cr_attack' ? bell(t, 0.2, 0.4, 0.7) : 0;
      paw = [paw[0], paw[1] + up * (s > 0 ? 0.2 : 0.1), paw[2] + up * 0.16];
    }
    const tone = farTone(pen, col, s), back = p < 2 ? -1 : 1; // cotovelo para trás nas da frente, joelho para a frente nas de trás
    const sh = T(s * 0.13, 0.35, Z[p]);
    const bone2 = p < 2 ? 0.236 : 0.262;
    const J = ik(sh, [paw[0] - s * 0.012, paw[1] + 0.045, paw[2] - back * 0.02], bone2, bone2, lerp3([s * 0.55, 0.75, back * 0.85], [s, 0.25, back * 0.2], P.dead));
    o.probe?.push({ i: p * 2 + (s > 0 ? 0 : 1), miss: Math.hypot(J.f[0] - paw[0] + s * 0.012, J.f[1] - paw[1] - 0.045, J.f[2] - paw[2] + back * 0.02), paw });
    const far = s * pen.view[0] < -0.25;
    let d = pen.depth([(sh[0] + paw[0]) / 2, 0, (sh[2] + paw[2]) / 2]);
    if (far) d = Math.min(d, torsoD - 0.03 + d * 0.01);
    const mass = S(sh, 0.062, 0.072, 0.064);
    if (lost) { pen.add(d, () => stump(pen, spline([mass, S(lerp3(sh, J.k, 0.6), 0.05)], 5), col)); continue; }
    pen.add(d, () => {
      // um só volume do ombro à pata: a curva passa pelo cotovelo sem quina
      const limb = spline([mass, S(lerp3(sh, J.k, 0.55), 0.056), S(J.k, 0.043), S(lerp3(J.k, J.f, 0.45), 0.044), S(J.f, 0.029)], 17);
      pen.blob([{ Q: noPaw ? limb.slice(0, 14) : limb }, noPaw ? null : { Q: [S(J.f, 0.029), S(add3(paw, [s * 0.01, 0, 0.008]), 0.052, 0.028, 0.052)], bias: 0.03, rim: 0.4 }], tone);
      if (det) pen.spot(add3(J.k, [s * 0.02, 0.022, 0]), [s * 0.6, 0.8, 0], 0.017, rgba(shade(col, -0.45), 0.8), { min: -0.3, squash: 0.6 });
      if (noPaw) { stump(pen, limb.slice(10, 14), col); return; }
      const toes = [-1.3, 0, 1.3].map(k => ({ k, a: add3(paw, [s * 0.01 + k * 0.026 + s * 0.022, -0.006, 0.046 - Math.abs(k) * 0.016]) }));
      toes.sort((a, b) => pen.depth(a.a) - pen.depth(b.a));
      for (const q of toes) { // dedo e garra chapados (24 por quadro: volume aqui custava caro)
        pen.stroke([add3(paw, [s * 0.012, -0.006, 0.01]), q.a], shade(tone, -0.62), 0.036);
        pen.stroke([add3(paw, [s * 0.012, -0.006, 0.01]), q.a], tone, 0.022);
        pen.poly([add3(q.a, [-0.011, 0.01, 0]), add3(q.a, [0.011, 0.01, 0]), add3(q.a, [s * 0.016 + q.k * 0.012, -0.022, 0.042])], bone, { line: 0.55 });
      }
    });
  }

  // ---------------------------------------------- tronco e pescoço
  const n0 = T(0, 0.47, 0.3), nm = lerp3(add3(T(0, 0.62, 0.4), sc3(P.head, 0.55)), [0, 0.2, 0.46], P.dead), nEnd = R.V(0, -0.02, -0.05);
  const neck = spline([S(n0, 0.155, 0.15, 0.14), S(nm, 0.108), S(nEnd, 0.092)], 11);
  pen.add(torsoD, () => {
    const gut = spline([M(0, 0.3, -0.26, 0.11, 0.07, 0.12), M(0, 0.3, -0.04, 0.15 * br, 0.085, 0.15), M(0, 0.32, 0.2, 0.13 * br, 0.085, 0.13)], 9);
    const bib = pen.facing([0, 0, 1]) > -0.35 ? spline([M(0, 0.39, 0.33, 0.1, 0.1, 0.06), S(add3(nm, [0, -0.05, 0.072]), 0.066, 0.07, 0.05), S(R.V(0, -0.075, -0.01), 0.04)], 7) : null;
    pen.blob([
      { Q: [hips] }, { Q: spline([hips, mid, chest], 11) }, { Q: [mid], rim: 0.2 }, { Q: neck, rim: 0, bias: 0.015 },
      { Q: gut, col: belly, rim: 0.12, bias: 0.001 }, bib ? { Q: bib, col: belly, rim: 0.2, bias: 0.022 } : null,
    ], col);
    if (pen.facing([0, 0, 1]) > 0.1) for (let i = 0; i < 4; i++) { // placas da garganta
      const u = i / 3, p = lerp3(add3(nm, [0, -0.02, 0.115]), T(0, 0.36, 0.39), u);
      pen.stroke([add3(p, [-0.055, 0.016, -0.014]), add3(p, [0, -0.008, 0.004]), add3(p, [0.055, 0.016, -0.014])], shade(belly, -0.45), 0.008, 0.9);
    }
    for (const s of [1, -1]) {
      if (pen.facing([s, 0, 0]) < 0.15) continue;
      if (det) for (let i = 0; i < 14; i++) { // escamas em losango pelo flanco
        const z = -0.3 + (i % 7) * 0.085, y = 0.46 - Math.floor(i / 7) * 0.075 - (i % 2) * 0.012;
        const x = s * (0.19 - Math.abs(z + 0.05) * 0.08 - Math.abs(y - 0.41) * 0.2);
        pen.poly([T(x, y + 0.026, z), T(x + s * 0.008, y, z + 0.028), T(x, y - 0.026, z), T(x + s * 0.008, y, z - 0.028)], shade(col, -0.2), { line: 0.55, ink: shade(col, -0.45) });
      }
      if (s > 0 && asym.scar) for (let k = 0; k < 2; k++) { // ◆ cicatriz clara no flanco esquerdo
        const z = -0.06 - k * 0.075;
        pen.poly([T(0.2, 0.52, z + 0.04), T(0.212, 0.42, z + 0.008), T(0.18, 0.32, z - 0.035), T(0.21, 0.43, z - 0.02)], '#d8cfa8', { line: 0.6, ink: '#4a3420' });
      }
    }
  });
  // espinhos da nuca
  for (let i = 0; i < 2; i++) for (const s of [1, -1]) { const p = lerp3(n0, nm, 0.25 + i * 0.5); spine(add3(p, [s * 0.06, 0.12 - i * 0.035, -0.035]), 0.09 - i * 0.015, s, false); }

  // ---------------------------------------------- cabeça larga com crista em leque e olhos verdes acesos
  const headD = pen.depth(headC) + 0.035;
  if (limbs.head) { pen.add(headD, () => stump(pen, neck.slice(5), col)); return; }
  pen.add(Math.abs(pen.view[0]) > 0.7 ? Math.max(headD, torsoD + 0.05) : headD, () => {
    const { V, N, H, hs } = R, jo = P.jaw * 0.6, face = pen.facing(N(0, 0, 1));
    const JV = (x, y, z) => { const dy = y + 0.035, dz = z + 0.01; return V(x, -0.035 + dy * Math.cos(jo) - dz * Math.sin(jo), -0.01 + dz * Math.cos(jo) + dy * Math.sin(jo)); };
    // crista: cinco pontas com membrana entre elas
    const fan = 1 + 0.22 * P.crest;
    const base = [V(-0.11, 0.035, -0.04), V(-0.065, 0.075, -0.03), V(0, 0.09, 0.0), V(0.065, 0.075, -0.03), V(0.11, 0.035, -0.04)];
    const tips = [V(-0.245 * fan, 0.11, -0.095), V(-0.145 * fan, 0.22 * fan, -0.105), V(0, 0.27 * fan, -0.085), V(0.145 * fan, 0.22 * fan, -0.105), V(0.245 * fan, 0.11, -0.095)];
    const crest = () => {
      const web = [base[0], tips[0]];
      for (let i = 1; i < 5; i++) web.push(lerp3(lerp3(tips[i - 1], tips[i], 0.5), base[i], 0.38), tips[i]);
      web.push(base[4], base[2]);
      pen.poly(web, mix(spike, '#8a9a34', 0.55), { line: 1.2 });
      tips.forEach((tp, i) => pen.cone([base[i], lerp3(base[i], tp, 0.6), add3(tp, [0, 0.012, -0.01])], 0.019, bone, { n: 5, line: 0.7 }));
    };
    // vela do meio: é a crista vista de lado (o leque some de perfil)
    const sail = () => {
      if (Math.abs(pen.view[0]) < 0.35) return;
      const root = [V(0, 0.07, 0.07), V(0, 0.075, -0.02), V(0, 0.05, -0.11)];
      const tp = [V(0, 0.19 * fan, 0.01), V(0, 0.235 * fan, -0.1), V(0, 0.14 * fan, -0.19)];
      pen.poly([root[0], tp[0], lerp3(tp[0], root[1], 0.4), tp[1], lerp3(tp[1], root[2], 0.4), tp[2], root[2], root[1]], mix(spike, '#8a9a34', 0.55), { line: 1.2 });
      tp.forEach((q, i) => pen.cone([root[i], lerp3(root[i], q, 0.6), q], 0.014, bone, { n: 5, line: 0.7 }));
    };
    if (face > -0.1) crest();
    const jaw = spline([0, 1, 2].map(i => { const p = JV(0, [-0.052, -0.058, -0.052][i], [0.0, 0.11, 0.19][i]), q = [[0.098, 0.034], [0.074, 0.027], [0.042, 0.019]][i]; return [p[0], p[1], p[2], q[0] * hs, q[1] * hs, q[0] * hs]; }), 9);
    const mouth = () => {
      if (P.jaw <= 0.12) return;
      const m = z => lerp3(V(0, -0.038, z), JV(0, -0.04, z), 0.5);
      pen.blob([{ Q: spline([S(m(0.02), 0.095 * hs, (0.012 + 0.03 * P.jaw) * hs), S(m(0.11), 0.072 * hs, (0.008 + 0.055 * P.jaw) * hs), S(m(0.17), 0.038 * hs, (0.006 + 0.042 * P.jaw) * hs)], 7), rim: 0 }], MOUTH, { line: 0.6 });
    };
    const drawJaw = () => {
      pen.chain(jaw, mix(col, belly, 0.6), { rim: 0 });
      if (P.jaw > 0.3) for (const k of [1, -1]) for (let i = 0; i < 3; i++) { const z = 0.07 + i * 0.045; pen.poly([JV(k * (0.074 - i * 0.015), -0.032, z - 0.013), JV(k * (0.072 - i * 0.015), 0.002, z), JV(k * (0.072 - i * 0.015), -0.032, z + 0.013)], BONE, { line: 0.55 }); }
    };
    if (face > -0.6) { mouth(); drawJaw(); }
    // língua bífida
    const flick = anim === 'cr_idle' ? Math.max(0, Math.sin(ph * 2)) ** 2 : P.dead;
    pen.blob([
      { Q: [H(0, 0.012, -0.018, 0.122, 0.078, 0.104)] },
      { Q: spline([H(0, 0.004, 0.06, 0.092, 0.052), H(0, -0.008, 0.14, 0.064, 0.038), H(0, -0.012, 0.195, 0.044, 0.03)], 9), rim: 0.45, bias: 0.01 },
      { Q: [H(0.084, -0.022, 0.0, 0.056, 0.05, 0.066)], rim: 0.35 }, { Q: [H(-0.084, -0.022, 0.0, 0.056, 0.05, 0.066)], rim: 0.35 },
    ], col);
    if (face <= -0.6) drawJaw();
    // dentes de cima, narinas, boca
    for (const k of [1, -1]) if (pen.facing(N(k * 0.6, 0, 0.8)) > 0.02) for (let i = 0; i < 3; i++) {
      const z = 0.075 + i * 0.043;
      if (i === 2 || P.jaw > 0.2) pen.poly([V(k * (0.072 - i * 0.013), -0.03, z - 0.013), V(k * (0.075 - i * 0.012), -0.064 - (i === 1 ? 0.012 : 0), z + 0.004), V(k * (0.066 - i * 0.012), -0.03, z + 0.018)], BONE, { line: 0.6 });
    }
    for (const k of [1, -1]) if (pen.facing(N(k * 0.7, -0.1, 0.7)) > 0.12) pen.stroke([V(0, -0.038, 0.222), V(k * 0.066, -0.036, 0.14), V(k * 0.11, -0.02, 0.02)], rgba(INK, 0.9), 0.009);
    if (face > -0.35) for (const k of [1, -1]) pen.spot(V(k * 0.022, 0.006, 0.222), N(k * 0.35, 0.3, 0.88), 0.01 * hs, '#141808', { min: 0.2, squash: 0.75 });
    if (flick > 0.05 && face > -0.3) {
      const a = JV(0, -0.035, 0.17), b = add3(a, sc3(N(0, -0.28, 1), 0.085 * flick)), dn = N(0, -0.6, 0.8);
      pen.stroke([a, b], '#8a1c34', 0.022); pen.stroke([a, b], TONGUE, 0.012);
      for (const k of [1, -1]) pen.stroke([b, add3(b, add3(sc3(dn, 0.045 * flick), sc3(N(k, 0, 0), 0.03 * flick)))], TONGUE, 0.009);
    }
    // olhos: halo opaco que pulsa
    for (const k of [1, -1]) {
      const nv = N(k * 0.62, 0.22, 0.75), p = V(k * 0.076, 0.04, 0.076);
      if (!P.closed && pen.facing(nv) > 0.14) {
        pen.spot(p, nv, (0.043 + 0.008 * P.glow) * hs, '#174a10', { min: 0.14 });
        if (P.glow > 1.1) for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; pen.stroke([add3(p, sc3(N(Math.cos(a), Math.sin(a), 0), 0.065)), add3(p, sc3(N(Math.cos(a), Math.sin(a), 0), 0.065 + 0.04 * (P.glow - 1)))], '#8aff5a', 0.011); }
      }
      pen.eye(p, nv, 0.028 * hs, eyeC, { slit: true, closed: P.closed });
      if (pen.facing(nv) > 0.14) pen.poly([V(k * 0.135, 0.07, 0.04), V(k * 0.09, 0.092, 0.092), V(k * 0.038, 0.064, 0.118), V(k * 0.078, 0.112, 0.056)], shade(col, -0.24), { line: 0.8 });
    }
    if (face > -0.3) for (let i = 0; i < 3; i++) pen.spot(V(0, 0.062 - i * 0.02, 0.085 + i * 0.038), N(0, 0.85, 0.5), 0.014 * hs, shade(col, -0.3), { min: 0.1, squash: 0.6 });
    if (face <= -0.1) crest();
    sail();
  });
}

export const quadruped = {
  paint(pen, r, o) {
    const id = r.id;
    if (id === 'basilisco') basilisk(pen, r, o);
    else mammal(pen, r, { ...o, id }, BODY[id] || BODY.lobo);
  },
};
