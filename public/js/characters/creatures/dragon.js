// V9 (3.3): dragões — o vermelho jovem (quatro patas com ombro, cotovelo e garras; peito largo, pescoço em S, cauda com ponta em pá,
// asas de couro com três dedos e polegar), o filhote (mesma obra com cabeça e olhos grandes, pescoço e asas curtos, casca do ovo),
// a serpe (sem patas da frente: as asas são os braços; pernas de ave e ferrão sobre o dorso) e a hidra (cinco pescoços).
import { S, spline, ik, add3, sub3, sc3, lerp3, unit, cross3, mix, shade, rgba, clamp, lerp, INK, bell, step, seeded, smooth01 } from './core.js';
import { stump } from './brute.js';

const WHITE = '#f6efdc';

/** Parâmetros da pose. head = centro da cabeça; e = abertura das asas (0..1). */
function pose(anim, t, ph, frame) {
  const P = {
    br: 0, bob: 0, drop: 0, shift: 0, head: [0, 0.985, 0.4], yaw: 0, pitch: -0.08, roll: 0, jaw: 0.08, closed: 0, e: 0.56, flap: 0,
    tail: 0, tailAmp: 0.07, tailLift: 0, fire: 0, ember: 0, dead: 0, walk: 0, run: 0, wind: 0, hit: 0, strike: 0,
    // patas: [frente esq, frente dir, trás esq, trás dir] = deslocamento { x (para fora), y, z }
    paw: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }],
  };
  if (anim === 'cr_idle') {
    P.br = Math.sin(ph); P.bob = 0.011 * P.br; P.tail = ph; P.tailAmp = 0.11; P.tailLift = 0.05 * Math.sin(ph + 1);
    P.e = 0.56 + 0.11 * Math.sin(ph + 0.5); P.flap = 0.035 * Math.sin(ph);
    P.yaw = 0.42 * Math.sin(ph); P.head = [0.07 * Math.sin(ph), 0.985 + 0.028 * Math.sin(ph * 2 + 0.8), 0.4 + 0.02 * Math.sin(ph)];
    P.jaw = 0.1 + 0.14 * Math.max(0, Math.sin(ph * 2)); P.ember = 0.6 + 0.4 * Math.sin(ph * 3); P.closed = frame === 10 ? 1 : 0;
  } else if (anim === 'cr_walk' || anim === 'cr_run') {
    const run = anim === 'cr_run', stride = run ? 0.16 : 0.1, lift = run ? 0.12 : 0.08, duty = run ? 0.48 : 0.64;
    [0, 0.5, 0.5, 0].forEach((off, i) => { const s = step(t, off, duty, stride, lift); P.paw[i] = { x: 0, y: s.y, z: s.z }; }); // trote diagonal
    P.bob = (run ? 0.028 : 0.016) * Math.sin(ph * 2); P.tail = ph; P.tailAmp = run ? 0.09 : 0.13;
    P.e = (run ? 0.68 : 0.46) + 0.05 * Math.sin(ph * 2); P.flap = (run ? 0.06 : 0.035) * Math.sin(ph * 2);
    P.head = [0.035 * Math.sin(ph), (run ? 0.84 : 0.95) + 0.025 * Math.sin(ph * 2 + 1), run ? 0.52 : 0.43]; P.yaw = 0.08 * Math.sin(ph); P.pitch = run ? 0.06 : -0.04; P.jaw = run ? 0.3 : 0.1; P.ember = 0.4;
    P.walk = run ? 0 : 1; P.run = run ? 1 : 0;
  } else if (anim === 'cr_attack') { // bote do pescoço com a boca aberta
    const wind = bell(t, 0, 0.2, 0.46), hit = bell(t, 0.2, 0.45, 1);
    P.head = lerp3(lerp3([0, 0.985, 0.4], [0, 1.04, 0.22], wind), [0, 0.67, 0.68], hit);
    P.jaw = 0.1 + 0.9 * Math.max(wind * 0.7, hit); P.pitch = -0.08 + 0.2 * hit - 0.14 * wind; P.shift = -0.04 * wind + 0.08 * hit; P.drop = 0.04 * hit;
    P.e = 0.56 + 0.2 * wind + 0.1 * hit; P.tail = 1.2 * hit; P.tailLift = 0.12 * hit; P.ember = 0.5; P.wind = wind; P.hit = hit;
    P.paw[0] = { x: 0.03 * hit, y: 0.07 * bell(t, 0.12, 0.3, 0.46), z: 0.09 * hit };
  } else if (anim === 'cr_attack2') { // asas abertas e sopro de fogo (na serpe: a cauda ferroa por cima)
    const wind = bell(t, 0, 0.26, 0.52), hit = bell(t, 0.26, 0.5, 1);
    P.head = lerp3(lerp3([0, 0.985, 0.4], [0, 1.05, 0.27], wind), [0, 0.86, 0.5], hit);
    P.jaw = 0.1 + 0.95 * Math.max(wind * 0.5, hit); P.pitch = -0.08 + 0.12 * hit - 0.2 * wind; P.fire = hit; P.ember = 1;
    P.e = 0.56 + 0.44 * Math.max(wind, hit); P.flap = 0.06 * wind; P.shift = 0.02 * hit; P.drop = 0.035 * hit; P.tail = hit; P.tailLift = 0.16 * Math.max(wind, hit);
    P.br = wind; P.wind = wind; P.hit = hit; P.strike = 1;
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.head = [0.09 * k, 0.985 - 0.02 * k, 0.4 - 0.2 * k]; P.yaw = 0.32 * k; P.pitch = -0.08 - 0.22 * k; P.jaw = 0.1 + 0.65 * k; P.closed = k > 0.45 ? 1 : 0;
    P.shift = -0.07 * k; P.drop = 0.045 * k; P.e = 0.56 + 0.22 * k; P.tail = 2 * k; P.tailLift = 0.1 * k;
  } else if (anim === 'cr_death' || anim === 'cr_dead') { // as patas cedem, o pescoço cai ao chão, asas e cauda soltas
    const k = anim === 'cr_dead' ? 1 : smooth01(t);
    P.drop = 0.22 * k; P.head = [0.05 * k, lerp(0.985, 0.13, k), lerp(0.4, 0.68, k)]; P.pitch = -0.08 + 0.16 * k; P.yaw = 0.18 * k; P.jaw = 0.08 + 0.3 * k; P.closed = k > 0.5 ? 1 : 0;
    P.e = lerp(0.56, 0.12, k); P.dead = k; P.tail = 1.1 * k; P.tailAmp = 0.06;
    P.paw = [{ x: 0.07 * k, y: 0, z: 0.13 * k }, { x: 0.1 * k, y: 0, z: 0.06 * k }, { x: 0.08 * k, y: 0, z: -0.1 * k }, { x: 0.11 * k, y: 0, z: -0.04 * k }];
  }
  return P;
}

// ---------------------------------------------------------------- peças comuns
/** Cores e texturas presas à superfície (escamas, placas do ventre, espinhos). */
function kit(pen, r, o) {
  const col = r.color || '#a8261e', belly = r.belly || '#e0a040', wingC = r.wing || '#7a1a14';
  const c = pen.ctx, det = o.det, spike = shade(wingC, 0.06), scaleC = rgba(shade(col, -0.45), 0.55);
  /** Escamas em arco presas à superfície de uma massa. */
  const scalesOn = (ball, seed, n) => () => {
    if (!det) return;
    const R = seeded(seed);
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, h = R() * 1.3 - 0.45, k = Math.sqrt(Math.max(0, 1 - h * h));
      const nv = [Math.sin(a) * k, h, Math.cos(a) * k];
      if (pen.facing(nv) < 0.2) continue;
      const p = pen.pr([ball[0] + nv[0] * ball[3] * 0.88, ball[1] + nv[1] * ball[4] * 0.88, ball[2] + nv[2] * ball[5] * 0.88]);
      c.beginPath(); c.arc(p.x, p.y - 0.008, 0.015, 0.15 * Math.PI, 0.85 * Math.PI); c.strokeStyle = scaleC; c.lineWidth = Math.max(0.005, pen.px); c.stroke();
    }
  };
  /**
   * Placas do ventre: faixas 3D em volta do eixo, só o lado que aparece. path = [{ p, n (direção do ventre), w, v }] ao longo do
   * corpo; o recorte do volume já limita.
   */
  const plates = (path, count) => () => {
    const at = u => {
      const x = u * (path.length - 1), i = Math.min(path.length - 2, Math.floor(x)), f = x - i, a = path[i], b = path[i + 1];
      return { p: lerp3(a.p, b.p, f), n: unit(lerp3(a.n, b.n, f)), w: lerp(a.w, b.w, f), v: lerp(a.v, b.v, f) };
    };
    for (let i = 0; i < count; i++) {
      const top = [], bot = [];
      for (const [list, u] of [[top, i / count], [bot, (i + 0.92) / count]]) {
        const q = at(u);
        for (let j = -3; j <= 3; j++) {
          const a = j / 3 * 1.05, nv = unit([Math.sin(a), q.n[1] * Math.cos(a), q.n[2] * Math.cos(a)]);
          if (pen.facing(nv) < -0.12) continue;
          list.push([q.p[0] + Math.sin(a) * q.w, q.p[1] + q.n[1] * Math.cos(a) * q.v, q.p[2] + q.n[2] * Math.cos(a) * q.v]);
        }
      }
      if (top.length < 2 || bot.length < 2) continue;
      const tone = i % 2 ? belly : mix(belly, '#fff3e2', 0.14);
      pen.poly([...top, ...bot.reverse()], tone, { line: 0.55, ink: rgba(shade(belly, -0.55), 0.9) });
    }
  };
  /** Espinho dorsal: lâmina em cima do eixo, inclinada para trás. */
  const fin = (base, along, size, bias = 0.012) => {
    const u = unit(along);
    const up = unit(sub3([0, 1, 0], sc3(u, u[1])));
    const a = add3(base, sc3(u, -size * 0.55)), b = add3(base, sc3(u, size * 0.55)), tip = add3(add3(base, sc3(up, size)), sc3(u, -size * 0.5));
    pen.add(tip, () => {
      pen.poly([a, tip, b], spike, { line: 0.7 });
      if (Math.abs(pen.view[0]) < 0.45) pen.poly([add3(base, [-size * 0.2, 0, 0]), tip, add3(base, [size * 0.2, 0, 0])], spike, { line: 0.6 });
    }, bias);
  };
  return {
    pen, c, det, col, belly, wingC, spike, scalesOn, plates, fin,
    horn: r.horn || '#e2d6bc', eyeC: r.eye || '#ffcf6a', breath: r.breath || '#ff7a1e', bone: shade(col, -0.1),
  };
}

/** Membrana de asa com os dedos ARQUEADOS (o osso sai para fora do pano) e a borda bem recortada. */
function membrane(k, wrist, elbow, tips, back, r) {
  const { pen, c, wingC, bone } = k;
  const W = pen.pr(wrist), R = pen.pr(elbow);
  let mid = [0, 0, 0];
  for (const t of tips) mid = add3(mid, t);
  mid = sc3(add3(mid, back), 1 / (tips.length + 1));
  const knee = t => { const m = lerp3(wrist, t, 0.52); return add3(add3(m, sc3(unit(sub3(m, mid)), 0.05)), [0, 0.028, 0]); };
  c.beginPath(); c.moveTo(R.x, R.y); c.lineTo(W.x, W.y);
  const q = pen.pr(knee(tips[0])), e = pen.pr(tips[0]);
  c.quadraticCurveTo(q.x, q.y, e.x, e.y);
  let last = e;
  for (const t of [...tips.slice(1), back]) {
    const p = pen.pr(t), mx = (p.x + last.x) / 2, my = (p.y + last.y) / 2;
    c.quadraticCurveTo(lerp(mx, W.x, 0.42), lerp(my, W.y, 0.42), p.x, p.y);
    last = p;
  }
  c.closePath();
  const n = unit(cross3(sub3(tips[0], wrist), sub3(back, wrist)));
  const lit = Math.abs(n[1]) * 0.35 + 0.65 * Math.abs(n[0] * pen.view[0] + n[2] * pen.view[2]);
  const c1 = mix(shade(wingC, -0.34), wingC, clamp(lit, 0, 1)), L = pen.pr(tips[tips.length >> 1]);
  const g = c.createLinearGradient(W.x, W.y, L.x, L.y + 1e-4);
  g.addColorStop(0, mix(c1, '#fff3e2', 0.14)); g.addColorStop(0.55, c1); g.addColorStop(1, mix(shade(c1, -0.3), '#1d1424', 0.2));
  c.fillStyle = g; c.fill(); c.strokeStyle = rgba(shade(wingC, -0.62), 1); c.lineWidth = pen.lw * 1.5; c.stroke();
  for (let i = 0; i < tips.length; i++) { // dobras entre os dedos
    const a = tips[i], b = i + 1 < tips.length ? tips[i + 1] : back;
    pen.stroke([lerp3(wrist, lerp3(a, b, 0.5), 0.3), lerp3(wrist, lerp3(a, b, 0.5), 0.74)], shade(c1, -0.35), pen.lw * 1.2, 0.55);
  }
  pen.blob(tips.map(t => ({ Q: spline([S(wrist, r), S(knee(t), r * 0.55), S(t, r * 0.18)], 10), rim: 0 })), bone, { line: 0.8 });
}

/**
 * Cabeça de réptil. o: { at, yaw, pitch, roll, jaw, closed, hs, snout, eyeK, style: 'young'|'baby'|'wyvern'|'hydra', blind, det,
 * asym, ember, fire }. Chamada dentro de uma peça já ordenada; devolve V(x,y,z) para quem quiser pintar por cima.
 */
function headFrame(o) {
  const cy = Math.cos(o.yaw || 0), sy = Math.sin(o.yaw || 0), cp = Math.cos(o.pitch || 0), sp = Math.sin(o.pitch || 0), cr = Math.cos(o.roll || 0), sr = Math.sin(o.roll || 0);
  const snout = o.snout || 1, hs = o.hs || 1.3;
  const rot = (x0, y0, z) => {
    const x = x0 * cr - y0 * sr, y = x0 * sr + y0 * cr;
    const y1 = y * cp - z * sp, z1 = y * sp + z * cp;
    return [x * cy + z1 * sy, y1, -x * sy + z1 * cy];
  };
  const sz = z => (z > 0.03 ? 0.03 + (z - 0.03) * snout : z);
  return { hs, rot, V: (x, y, z) => add3(o.at, sc3(rot(x, y, sz(z)), hs)), N: rot, H: (p, hw, hh = hw, hz = hw) => S(p, hw * hs, hh * hs, hz * hs) };
}

function drawHead(k, o) {
  const { pen, col, belly, wingC, horn, scalesOn, det } = k;
  const { V, N, H, hs } = headFrame(o);
  const jaw = o.jaw || 0, jo = jaw * 0.62, style = o.style || 'young', asym = o.asym || {};
  const JV = (x, y, z) => V(x, y * Math.cos(jo) - z * Math.sin(jo) - 0.03, z * Math.cos(jo) + y * Math.sin(jo) - 0.005);
  const face = pen.facing(N(0, 0, 1));

  const horns = []; // cada chifre com a própria profundidade: os de trás somem atrás do crânio
  for (const s of [1, -1]) {
    if (style === 'hydra') break;
    const broken = s > 0 && asym.brokenHorn, bud = s > 0 && asym.hornBud;
    const a = V(s * 0.045, 0.045, -0.025);
    const len = style === 'baby' ? 0.5 : style === 'wyvern' ? 0.82 : 1;
    const b = lerp3(a, V(s * 0.09, 0.105, -0.11), len), e = lerp3(a, V(s * 0.11, 0.135, -0.235), len);
    horns.push({ p: b, fn: () => {
      if (bud) pen.cone([a, lerp3(a, b, 0.5)], 0.034 * hs / 1.3, horn, { n: 3, tip: 0.6 });
      else if (broken) {
        const m = lerp3(a, b, 0.8);
        pen.cone([a, m], 0.034, horn, { n: 4, tip: 0.72 });
        pen.poly([add3(m, [-0.015, -0.004, 0]), add3(m, [-0.008, 0.028, -0.006]), add3(m, [0.001, 0.006, -0.008]), add3(m, [0.012, 0.022, -0.012]), add3(m, [0.017, -0.004, 0])], shade(horn, -0.2), { line: 0.6 });
      } else {
        pen.cone([a, b, e], (style === 'wyvern' ? 0.026 : 0.034), horn, { n: 8 });
        if (det && style !== 'baby') for (const u of [0.25, 0.5]) pen.stroke([add3(lerp3(a, b, u + 0.2), [-0.017, 0, 0]), add3(lerp3(a, b, u + 0.2), [0.017, 0.004, 0])], shade(horn, -0.45), 0.005, 0.8);
      }
    } });
    if (style === 'young') horns.push({ p: V(s * 0.11, -0.01, -0.06), fn: () => pen.cone([V(s * 0.06, 0.005, -0.015), V(s * 0.11, -0.005, -0.06), V(s * 0.14, 0.022, -0.125)], 0.024, horn, { n: 6 }) });
    if (style !== 'baby' && pen.facing(N(s, 0, 0.35)) > -0.25 && Math.abs(pen.facing(N(s * 0.65, 0, 0.76))) > 0.25) horns.push({ p: V(s * 0.095, -0.06, -0.03), fn: () => pen.poly([V(s * 0.06, -0.012, 0.01), V(s * 0.125, -0.038, -0.05), V(s * 0.085, -0.045, -0.02), V(s * 0.105, -0.085, -0.035), V(s * 0.05, -0.052, 0.015)], wingC, { line: 0.8 }) });
  }
  if (style === 'hydra') {
    for (const s of [1, -1]) horns.push({ p: V(s * 0.11, -0.02, -0.05), fn: () => pen.poly([V(s * 0.06, 0.045, -0.01), V(s * 0.11, 0.085, -0.11), V(s * 0.09, 0.02, -0.08), V(s * 0.105, -0.012, -0.105), V(s * 0.055, -0.035, -0.02)], wingC, { line: 0.9 }) });
    horns.push({ p: V(0, 0.1, -0.05), fn: () => { for (let i = 0; i < 3; i++) { const z = 0.01 - i * 0.045, h = 0.11 - i * 0.008; pen.poly([V(0, 0.05, z + 0.024), V(0, h, z - 0.038), V(0, 0.045, z - 0.026)], wingC, { line: 0.8 }); } } });
  }
  const zHead = pen.depth(V(0, 0, 0.02));
  horns.sort((a, b) => pen.depth(a.p) - pen.depth(b.p));
  for (const h of horns) if (pen.depth(h.p) < zHead) h.fn();
  // mandíbula e boca
  const jawQ = spline([H(JV(0, -0.006, 0.0), 0.046, 0.028), H(JV(0, -0.006, 0.09), 0.034, 0.02), H(JV(0, -0.002, 0.172), 0.022, 0.015)], 9);
  if (jaw > 0.16) {
    pen.chain(spline([H(V(0, -0.028, 0.02), 0.034, 0.02 + 0.03 * jaw), H(lerp3(V(0, -0.018, 0.12), JV(0, 0.012, 0.12), 0.5), 0.024, 0.012 + 0.036 * jaw)], 6), '#4a0c12', { rim: 0 });
    pen.chain(spline([H(JV(0, 0.012, 0.03), 0.02, 0.009), H(JV(0, 0.018, 0.125), 0.012, 0.007)], 5), '#c85064', { rim: 0 });
  }
  pen.chain(jawQ, mix(col, belly, 0.45), { rim: 0 });
  if (jaw > 0.28) for (const s of [1, -1]) {
    if (pen.facing(N(s, 0, 0.45)) < -0.1) continue;
    for (const z of [0.1, 0.15]) pen.poly([JV(s * 0.024, 0.006, z - 0.013), JV(s * 0.022, 0.044, z), JV(s * 0.024, 0.006, z + 0.013)], WHITE, { line: 0.55 });
  }
  // crânio triangular: nuca larga, bochechas, focinho afilado
  const wide = style === 'baby' ? 1.06 : style === 'wyvern' ? 0.9 : 1, tall = style === 'baby' ? 1.14 : style === 'wyvern' ? 0.92 : 1;
  const skull = spline([H(V(0, 0.012, -0.035), 0.07 * wide, 0.056 * tall), H(V(0, 0.026, 0.018), 0.082 * wide, 0.058 * tall), H(V(0, 0.014, 0.085), 0.046, 0.038), H(V(0, 0.008, 0.145), 0.035, 0.03), H(V(0, 0.006, 0.19), 0.029, 0.022)], style === 'hydra' ? 11 : 16);
  pen.blob([
    { Q: skull, tex: scalesOn(H(V(0, 0.02, 0.0), 0.075, 0.06, 0.075), 41, style === 'hydra' ? 5 : 12) },
    { Q: [H(V(0.05, -0.008, 0.01), 0.037, 0.034, 0.04)], rim: 0.4 }, { Q: [H(V(-0.05, -0.008, 0.01), 0.037, 0.034, 0.04)], rim: 0.4 },
  ], col);
  const front = face > 0.45;
  if (front) { // de frente o focinho é uma massa própria, com contorno, luz em cima e narinas pequenas
    const tip = V(0, 0.002, 0.178);
    pen.chain([H(tip, 0.044, 0.031, 0.026)], col, { rim: 0 });
    pen.spot(V(-0.006, 0.022, 0.196), N(0, 0.4, 0.92), 0.019 * hs / 1.3, rgba(mix(col, '#fff3e2', 0.42), 0.75), { squash: 0.5 });
    for (const s of [1, -1]) pen.spot(V(s * 0.017, 0.012, 0.207), N(s * 0.3, 0.2, 0.93), 0.0078 * hs / 1.3, '#1a0a08', { squash: 0.7 });
    pen.stroke([V(-0.044, -0.016, 0.17), V(0, -0.028, 0.208), V(0.044, -0.016, 0.17)], INK, 0.008);
  }
  // presas de cima: sempre brancas e com contorno (nunca um risco cinza)
  if (face > -0.3) for (const s of [1, -1]) {
    if (!front && pen.facing(N(s, 0, 0.45)) < -0.05) continue;
    const list = jaw > 0.28 && !front ? [0.085, 0.128, 0.17] : [0.176];
    for (const z of list) { const x = z > 0.15 ? 0.027 : 0.03, len = z > 0.15 ? 0.05 : 0.043; pen.poly([V(s * (x + 0.006), -0.012, z - 0.012), V(s * x, -len, z + 0.004), V(s * (x - 0.009), -0.012, z + 0.012)], WHITE, { line: 0.55 }); }
  }
  const eyeR = 0.026 * (o.eyeK || 1);
  for (const s of [1, -1]) {
    const nv = N(s * 0.8, 0.1, 0.59), at = V(s * 0.048, 0.037, 0.045);
    if (o.blind) {
      if (pen.facing(nv) > 0.14) { pen.spot(at, nv, eyeR * 1.45, INK, { squash: 0.85 }); pen.spot(at, nv, eyeR * 1.12, '#eef2f4', { squash: 0.82 }); if (o.closed) pen.stroke([V(s * 0.04, 0.037, 0.02), V(s * 0.055, 0.037, 0.07)], INK, 0.012); }
    } else pen.eye(at, nv, eyeR, k.eyeC, { slit: style !== 'baby', closed: o.closed, socket: rgba(INK, 0.8) });
    if (style !== 'baby' && pen.facing(N(s * 0.65, 0, 0.76)) > 0.05) pen.poly([V(s * 0.066, 0.07, -0.002), V(s * 0.064, 0.066, 0.045), V(s * 0.03, 0.05, 0.085), V(s * 0.04, 0.072, 0.035)], shade(col, -0.28), { line: 0.7 });
    if (!front && pen.facing(N(s * 0.75, 0.3, 0.55)) > 0.1) { // narina: furo escuro pequeno na ponta
      pen.spot(V(s * 0.028, 0.017, 0.176), N(s * 0.75, 0.35, 0.56), 0.0085 * hs / 1.3, '#1a0a08', { squash: 0.62 });
      pen.stroke([V(s * 0.026, 0.024, 0.162), V(s * 0.027, 0.033, 0.175), V(s * 0.022, 0.026, 0.19)], shade(col, -0.35), 0.006);
    }
  }
  if (face > -0.2 && !front) pen.stroke([V(0, 0.072, 0.02), V(0, 0.05, 0.09), V(0, 0.032, 0.17)], shade(col, -0.4), 0.007, 0.9);
  if (asym.eyeScar && pen.facing(N(0.8, 0.1, 0.59)) > 0.1) { // talho antigo cortando a sobrancelha
    const cut = [V(0.038, 0.076, 0.022), V(0.06, 0.052, 0.056)]; pen.stroke(cut, '#3a0d0a', 0.01); pen.stroke(cut, '#d0705e', 0.0036);
  }
  for (const h of horns) if (pen.depth(h.p) >= zHead) h.fn();
  return { V, N, H };
}

/** Brasa no canto da boca e o sopro (formas opacas: o material do token recorta por alfa). */
function breathe(k, o, ember, fire) {
  const { pen, breath } = k;
  const { V, N, rot } = headFrame(o);
  if (ember > 0 && fire <= 0.05 && !o.closed) {
    const e = V(0.033, -0.024, 0.118);
    pen.add(e, () => { if (pen.facing(N(0.6, 0, 0.8)) < 0) return; const rad = 0.006 + 0.004 * ember; pen.spot(e, pen.view, rad * 1.3, '#d8501c', { min: -1, squash: 0.55 }); pen.spot(e, pen.view, rad * 0.55, '#ffb040', { min: -1, squash: 0.55 }); }, 0.08);
  }
  if (fire <= 0.12) return;
  const origin = V(0, -0.028 - 0.03 * o.jaw, 0.16), dir = unit(rot(0, -0.22, 1)), side = unit([dir[2], 0, -dir[0]]), up = unit([-dir[0] * dir[1], 1 - dir[1] * dir[1], -dir[2] * dir[1]]);
  const flame = (len, wid, color, seed, line) => {
    const pts = [], n = 7;
    const at = (u, a, m) => add3(add3(add3(origin, sc3(dir, u * len)), sc3(side, Math.cos(a) * wid * m)), sc3(up, Math.sin(a) * wid * m));
    for (let i = 0; i <= n; i++) pts.push(at(i / n, Math.PI / 2, Math.sin(i / n * 2.4) * (1 + 0.35 * (i % 2)) + 0.12));
    pts.push(at(1.14, 0, 0));
    for (let i = n; i >= 0; i--) pts.push(at(i / n, -Math.PI / 2, Math.sin(i / n * 2.4) * (1 + 0.35 * ((i + seed) % 2)) + 0.12));
    pen.poly(pts, color, { line, ink: shade(color, -0.3) });
  };
  pen.add(add3(origin, sc3(dir, 0.14)), () => {
    const L = 0.34 * fire * (o.hs > 1.5 ? 0.75 : 1);
    flame(L, 0.105 * fire, '#d9361a', 0, 0.9);
    flame(L * 0.78, 0.068 * fire, breath, 1, 0);
    flame(L * 0.5, 0.036 * fire, '#ffe27a', 0, 0);
    pen.spot(add3(origin, sc3(dir, 0.02)), pen.view, 0.035 * fire, '#fff6c8', { min: -1 });
  }, pen.facing(dir) < -0.3 ? -0.05 : 0.12);
}

/** Pescoço em S com placas na garganta e espinhos na nuca (some de frente, para não furar o peito). */
function drawNeck(k, P, nBase, nEnd, th, fins = 1) {
  const { pen, col, scalesOn, plates, spike } = k;
  const low = P.dead, head = P.headAt;
  const n1 = [head[0] * 0.3, lerp(lerp(nBase[1], nEnd[1], 0.3) + 0.01, 0.32, low), lerp(nBase[2], nEnd[2], 0.3) + 0.09 * (1 - low)];
  const n2 = [head[0] * 0.7, lerp(lerp(nBase[1], nEnd[1], 0.68), 0.19, low), lerp(nBase[2], nEnd[2], 0.68) + 0.035 * (1 - low)];
  const neck = spline([S(nBase, 0.128 * th, 0.118 * th, 0.1 * th), S(n1, 0.07 * th, 0.072 * th, 0.07 * th), S(n2, 0.046 * th), S(nEnd, 0.043 * th)], 15);
  pen.add([0, n1[1], (nBase[2] + nEnd[2]) / 2 + 0.03], () => {
    pen.blob([{ Q: neck, tex: () => {
      scalesOn(S(n1, 0.075, 0.09, 0.075), 29, 9)(); scalesOn(S(n2, 0.06, 0.08, 0.06), 31, 8)();
      plates([1, 4, 8, 11, 13].map(i => ({ p: [neck[i][0], neck[i][1], neck[i][2]], n: [0, -0.3, 0.95], w: neck[i][3] * 0.8, v: neck[i][4] * 0.97 })), 8)();
    } }], col);
  });
  if (fins && pen.facing([0, 0.35, -0.94]) > -0.3) for (let i = 2; i < 14; i += 2) {
    const a = neck[i], b = neck[i + 1], u = unit(sub3(b, a));
    const up = unit(sub3([0, 0.25, -1], sc3(u, 0.25 * u[1] - u[2])));
    const base = [a[0] + up[0] * a[4] * 0.85, a[1] + up[1] * a[4] * 0.85, a[2] + up[2] * a[4] * 0.85], s = lerp(0.075, 0.048, i / 14) * fins;
    const tip = add3(add3(base, sc3(up, s)), sc3(u, -s * 0.5));
    pen.add(tip, () => pen.poly([add3(base, sc3(u, -s * 0.5)), tip, add3(base, sc3(u, s * 0.5))], spike, { line: 0.7 }), 0.02);
  }
  return neck;
}

// ---------------------------------------------------------------- dragão de quatro patas (jovem e filhote)
function quadrupedDragon(k, o, K) {
  const { pen, col, wingC, horn, scalesOn, plates, fin } = k;
  const { t, ph, anim, det, asym, limbs } = o;
  const P = pose(anim, t, ph, o.frame);
  const bx = K.bulk || 1, lz = K.len || 1, neckK = K.neck || 1, wingK = K.wing || 1, baby = !!K.baby;
  const br = 1 + 0.035 * P.br;
  const T = (x, y, z) => [x * bx, y + P.bob - P.drop * clamp((y - 0.06) * 2.6, 0, 1), z * lz + P.shift];
  const M = (x, y, z, hw, hh, hz) => S(T(x, y, z), hw * bx, hh * (baby ? 1.04 : 1), hz * lz);
  let head = P.head;
  if (neckK !== 1) { const m = lerp(neckK, 1, P.dead); head = [head[0], 0.62 + (head[1] - 0.62) * m, 0.19 * lz + (head[2] - 0.19) * m]; }
  if (baby && anim === 'cr_idle') { P.roll = 0.3 * Math.sin(ph); P.tailAmp = 0.15; P.tail = ph * 2; } // vira a cabeça curioso e abana a cauda
  head = [head[0], head[1] + P.bob * 0.6, head[2] + P.shift];
  P.headAt = head;

  // ---------------------------------------------- asas (a de longe é pintada antes pelo próprio ordenamento)
  for (const i of [0, 1]) {
    const s = i ? -1 : 1, e = clamp(P.e, 0, 1), d = P.dead;
    const R0 = [0.09, 0.66, 0.05];
    // viva → caída: a asa esquerda escorre por cima do lombo até o chão; a direita fica quebrada, apontando para trás
    const V = (p, q) => {
      const a = [R0[0] + (p[0] - R0[0]) * wingK, R0[1] + (p[1] - R0[1]) * wingK, R0[2] + (p[2] - R0[2]) * wingK];
      const b = d ? lerp3(a, [q[0], q[1] * (baby ? 0.85 : 1), q[2] * lz], d) : a;
      return T(b[0] * s, b[1] + P.drop * clamp((b[1] - 0.06) * 2.6, 0, 1) * d, b[2]);
    };
    const near = s > 0;
    const root = V(R0, [0.09, 0.42, 0.02]);
    const elbow = V([lerp(0.2, 0.38, e), lerp(0.74, 0.83, e) + P.flap, -0.09], near ? [0.24, 0.62, -0.12] : [-0.02, 0.62, -0.18]);
    const wrist = V([lerp(0.2, 0.5, e), lerp(1.0, 1.11, e) + P.flap * 1.6, 0.03], near ? [0.34, 0.52, -0.36] : [0.12, 0.78, -0.3]);
    const tips = [
      V([lerp(0.24, 0.94, e), lerp(0.84, 0.99, e) + P.flap * 2.2, lerp(-0.56, -0.26, e)], near ? [0.44, 0.06, 0.02] : [0.3, 0.62, -0.72]),
      V([lerp(0.22, 0.84, e), lerp(0.66, 0.68, e) + P.flap * 1.4, lerp(-0.64, -0.38, e)], near ? [0.5, 0.05, -0.34] : [0.34, 0.36, -0.68]),
      V([lerp(0.2, 0.58, e), lerp(0.6, 0.54, e) + P.flap, lerp(-0.48, -0.36, e)], near ? [0.44, 0.07, -0.68] : [0.22, 0.34, -0.5]),
    ];
    const back = V([0.11, 0.52, -0.22], [0.14, 0.34, -0.34]), flank = V([0.09, 0.56, -0.04], [0.1, 0.4, -0.08]);
    const torn = s < 0 && asym.tornWing;
    const d0 = pen.depth([(root[0] + wrist[0] + tips[1][0]) / 3, 0, (wrist[2] + tips[1][2] + back[2]) / 3]) - 0.02;
    pen.add(d0 + (d > 0.5 && near && pen.facing([1, 0, 0]) > 0.2 ? 0.3 : 0), () => {
      // teia junto do corpo e borda de ataque esticada: o braço da asa é parte da membrana, não uma haste solta
      pen.poly([root, elbow, back, flank], shade(wingC, -0.12), { line: 1.1 });
      pen.poly([root, wrist, elbow], shade(wingC, 0.07), { line: 1.1 });
      const list = torn ? [tips[0], lerp3(tips[0], wrist, 0.22), lerp3(tips[1], wrist, 0.45), lerp3(tips[2], tips[1], 0.25), tips[2]] : tips;
      membrane(k, wrist, elbow, list, back, 0.022);
      if (torn) pen.stroke([lerp3(wrist, tips[1], 0.55), lerp3(wrist, lerp3(tips[1], tips[2], 0.6), 0.72)], '#240806', 0.012);
      const m1 = add3(lerp3(root, elbow, 0.5), [0, -0.035 * (1 - d), 0.02]), m2 = add3(lerp3(elbow, wrist, 0.45), [-0.025 * s, 0, 0.03 * (1 - d)]);
      pen.blob([{ Q: spline([S(root, 0.048), S(m1, 0.032), S(elbow, 0.027), S(m2, 0.028), S(wrist, 0.019)], 15) }], col, { gloss: -0.5 });
      pen.cone([wrist, add3(wrist, [0.012 * s, 0.05, 0.022]), add3(wrist, [0.024 * s, 0.062, 0.07])], 0.015, horn, { n: 5 });
    });
  }

  // ---------------------------------------------- cauda: onda que viaja até a ponta em pá
  {
    const q = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6, wave = Math.sin(P.tail - u * 3.4) * P.tailAmp * u * 2;
      const y = lerp(0.47 - 0.15 * Math.sin(u * 1.9) + P.tailLift * u * u * 2 + 0.05 * u * u * u, 0.05 + 0.3 * (1 - u) * (1 - u), P.dead);
      const rad = lerp(0.105, 0.017, Math.pow(u, 0.72));
      // mergulho raso e desvio pequeno no meio: a cauda segue para trás sem se enrolar em nenhuma vista
      q.push(M(wave * 0.55 + 0.08 * Math.sin(Math.PI * u), y, -0.3 - (baby ? 0.5 : 0.6) * u, rad, rad, rad));
    }
    const tail = spline(q, 20), te = tail[19], tp = tail[16];
    const d = pen.depth([tail[9][0], 0, tail[9][2]]);
    pen.add(d, () => pen.blob([{ Q: tail, tex: plates([3, 8, 13, 18].map(i => ({ p: [tail[i][0], tail[i][1], tail[i][2]], n: [0, -0.9, 0.44], w: tail[i][3] * 0.85, v: tail[i][4] * 0.96 })), 7) }], col));
    const u = unit(sub3(te, tp)), b = [te[0], te[1], te[2]], z = baby ? 0.75 : 1;
    pen.add(b, () => {
      for (const [ox, oy] of [[0.072 * z, 0], [0, 0.066 * z]]) pen.poly([add3(b, sc3(u, -0.03)), add3(add3(b, sc3(u, 0.035 * z)), [ox, oy, 0]), add3(b, sc3(u, 0.145 * z)), add3(add3(b, sc3(u, 0.035 * z)), [-ox, -oy, 0])], wingC, { line: 1.1 });
      pen.stroke([add3(b, sc3(u, 0)), add3(b, sc3(u, 0.12 * z))], shade(wingC, -0.45), 0.008);
    }, 0.02);
    for (let i = 2; i < 17; i += 3) fin([tail[i][0], tail[i][1] + tail[i][4] * 0.85, tail[i][2]], [0, 0.0001, 1], lerp(0.072, 0.03, i / 17) * (baby ? 0.7 : 1));
  }

  // ---------------------------------------------- patas: ombro/coxa em massa própria, cotovelo para fora, pata com três garras
  const leg = (i) => {
    const fore = i < 2, s = i % 2 ? -1 : 1, move = P.paw[i];
    const lost = fore ? (s > 0 ? limbs.armL : limbs.armR) : (s > 0 ? limbs.legL : limbs.legR);
    const noPaw = fore && (s > 0 ? limbs.handL : limbs.handR);
    const sh = fore ? T(0.162 * s, 0.5, 0.17) : T(0.155 * s, 0.46, -0.24);
    const paw = [((fore ? 0.225 : 0.25) * s + move.x * s) * (baby ? 0.94 : 1), 0.043 + move.y, ((fore ? 0.245 : -0.19) + move.z) * lz];
    const ankle = [paw[0] - 0.012 * s, paw[1] + (fore ? 0.085 : 0.12), paw[2] - (fore ? 0.045 : 0.12) * lz];
    const J = ik(sh, ankle, fore ? 0.228 : 0.245 * (baby ? 0.94 : 1), fore ? 0.222 : 0.21, fore ? [1.3 * s, 0.05, -0.55] : [0.75 * s, 0, 1]);
    const el = J.k, wr = J.f, th = baby ? 1.08 : 1;
    const mass = fore ? S(add3(sh, [0.004 * s, 0.005, 0]), 0.092 * th, 0.118 * th, 0.09 * th) : S(add3(sh, [0.008 * s, -0.012, 0.012]), 0.092 * th, 0.142 * th, 0.125 * lz);
    const d = pen.depth([(sh[0] + wr[0]) / 2, 0, (el[2] + paw[2]) / 2]) + 0.02;
    if (lost) { pen.add(d, () => stump(pen, spline([mass, S(lerp3(sh, el, 0.6), 0.06)], 6), col)); return; }
    const upper = spline([mass, S(lerp3(sh, el, 0.5), (fore ? 0.064 : 0.08) * th, (fore ? 0.074 : 0.092) * th, (fore ? 0.064 : 0.08) * th), S(el, fore ? 0.04 : 0.047)], 11);
    const lower = spline([S(el, fore ? 0.047 : 0.052), S(lerp3(el, wr, 0.3), (fore ? 0.064 : 0.046) * th), S(lerp3(el, wr, 0.72), 0.038 * th), S(wr, 0.034 * th)], 11);
    const foot = [S(wr, 0.036 * th), S(add3(paw, [0, 0.006, -0.012]), 0.074 * th, 0.043, 0.066 * th)];
    pen.add(d, () => {
      pen.blob([
        { Q: upper, tex: scalesOn(mass, 310 + i, 14), bias: -0.01 }, { Q: lower, tex: scalesOn(S(lerp3(el, wr, 0.35), 0.06, 0.08, 0.06), 300 + i, 7), rim: 0.3 },
        noPaw ? null : { Q: foot, bias: 0.04 },
      ], col);
      if (pen.facing([s * 0.6, 0, 0.7]) > 0.1) pen.stroke([add3(el, [0.045 * s, 0.03, 0.02]), add3(el, [0.02 * s, -0.008, 0.047]), add3(el, [-0.02 * s, -0.014, 0.046])], shade(col, -0.45), 0.008, 0.9);
      if (fore && pen.facing([0, 0, 1]) > 0.2) pen.stroke([add3(sh, [-0.06 * s, 0.03, 0.082]), add3(sh, [0.01 * s, -0.07, 0.09]), add3(sh, [0.07 * s, -0.015, 0.055])], shade(col, -0.42), 0.009, 0.85);
      if (noPaw) { stump(pen, lower.slice(0, 9), col); return; }
      const toes = [-1, 0, 1].map(n => add3(paw, [n * 0.052 * th + 0.008 * s, -0.012, 0.058 - 0.014 * Math.abs(n)]));
      toes.sort((a, b) => pen.depth(a) - pen.depth(b));
      for (const b of toes) {
        pen.chain([S(b, 0.028 * th, 0.025, 0.032)], col, { rim: 0 });
        pen.cone([add3(b, [0, 0.008, 0.018]), add3(b, [0, 0.008, baby ? 0.04 : 0.048]), add3(b, [0, -0.02, baby ? 0.058 : 0.07])], 0.014, horn, { n: 5 });
      }
    });
  };
  for (let i = 0; i < 4; i++) leg(i);

  // ---------------------------------------------- tronco: bacia, barriga, peito largo, cernelha
  const hips = M(0, 0.47, -0.245, 0.122, 0.128, 0.12);
  const mid = M(0, 0.47, -0.08, 0.124 * br, 0.13 * br, 0.135);
  const chest = M(0, 0.535, 0.135, 0.182 * br, 0.182 * br, 0.14 * br);
  const withers = M(0, 0.615, 0.06, 0.12, 0.1, 0.12);
  pen.add(T(0, 0.5, -0.03), () => {
    const vent = () => {
      plates([
        { p: T(0, 0.47, -0.3), n: [0, -1, -0.05], w: 0.095 * bx, v: 0.122 },
        { p: T(0, 0.47, -0.08), n: [0, -1, 0.05], w: 0.11 * bx, v: 0.128 * br },
        { p: T(0, 0.515, 0.08), n: [0, -0.85, 0.52], w: 0.13 * bx, v: 0.168 * br },
        { p: T(0, 0.555, 0.145), n: [0, -0.35, 0.94], w: 0.132 * bx, v: 0.165 * br },
        { p: T(0, 0.64, 0.15), n: [0, 0.1, 0.99], w: 0.1 * bx, v: 0.145 },
      ], 9)();
    };
    pen.blob([
      { Q: [hips], tex: scalesOn(hips, 5, 16) },
      { Q: spline([hips, mid, chest], 11), tex: scalesOn(mid, 9, 18) },
      { Q: [withers], tex: scalesOn(withers, 13, 8), rim: 0 },
      { Q: [chest], tex: () => { scalesOn(chest, 17, 26)(); vent(); }, rim: 0.35 },
    ], col);
    if (pen.facing([0, 0, -1]) > 0.3) pen.stroke([T(0, 0.71, 0.0), T(0, 0.63, -0.17), T(0, 0.565, -0.34)], shade(col, -0.5), 0.012, 0.85);
  });
  for (let i = 0; i < 5; i++) { // crista do tronco (cernelha → cauda)
    const u = i / 4, base = lerp3(T(0, 0.71, 0.02), T(0, 0.58, -0.3), u);
    fin(base, [0, 0.25, 1], lerp(0.085, 0.068, u) * (baby ? 0.65 : 1));
  }
  // ---------------------------------------------- pescoço em S e cabeça
  const nBase = T(0, 0.62, 0.19), nEnd = [head[0], head[1] - 0.028, head[2] - 0.045];
  const neck = drawNeck(k, P, nBase, nEnd, baby ? 1.14 : 1, baby ? 0.6 : 1);
  if (limbs.head) { pen.add(nEnd, () => stump(pen, neck.slice(8), col), 0.05); return; }
  const H = { at: head, yaw: P.yaw, pitch: P.pitch, roll: P.roll, jaw: P.jaw, closed: P.closed, hs: 1.3 * (K.head || 1), snout: K.snout || 1, eyeK: K.eye || 1, style: baby ? 'baby' : 'young', asym };
  pen.add(head, () => drawHead(k, H), 0.06);
  breathe(k, H, baby ? 0 : P.ember, P.fire);
}

// ---------------------------------------------------------------- serpe: asas como braços, pernas de ave, ferrão
function wyvern(k, o) {
  const { pen, col, wingC, horn, scalesOn, plates, fin } = k;
  const { t, ph, anim, det, asym, limbs } = o;
  const P = pose(anim, t, ph, o.frame);
  const br = 1 + 0.035 * P.br;
  const T = (x, y, z) => [x, y + P.bob - P.drop * clamp((y - 0.06) * 2.6, 0, 1), z + P.shift];
  const M = (x, y, z, hw, hh, hz) => S(T(x, y, z), hw, hh, hz);
  const head = [P.head[0], P.head[1] + P.bob * 0.6, P.head[2] + P.shift];
  P.headAt = head;

  // ---------------------------------------------- asas-braços
  for (const i of [0, 1]) {
    const s = i ? -1 : 1, d = P.dead, near = s > 0;
    const lost = near ? limbs.armL : limbs.armR, noHand = near ? limbs.handL : limbs.handR;
    const root = T(0.11 * s, lerp(0.66, 0.6, d), 0.09);
    let elbow, wrist, tips, back;
    if (P.walk) { // o dedo da asa apoia no chão, cruzado com as pernas
      const st = step(t, near ? 0.5 : 0, 0.64, 0.15, 0.12);
      wrist = [0.46 * s, 0.075 + st.y, 0.3 + st.z];
      elbow = T(0.45 * s, 0.5 + st.y * 0.5, 0.02 + st.z * 0.45);
      tips = [T(0.62 * s, 0.9 + st.y * 0.3, -0.2), T(0.64 * s, 0.72, -0.4), T(0.5 * s, 0.52, -0.46)];
      back = T(0.12 * s, 0.48, -0.2);
    } else {
      const e = clamp(P.e, 0.1, 1), w = lerp(0.74, 1.08, e);
      const f = P.run ? 0.19 * Math.sin(ph) : P.flap;
      elbow = T(0.36 * s * lerp(0.9, 1.05, e), 0.8 + f * 0.7 + 0.04 * (e - 0.56), -0.06);
      wrist = T(0.5 * s * w, 1.0 + f + 0.12 * (e - 0.56), 0.15);
      tips = [T(0.96 * s * w, 0.84 + f * 1.4, -0.1), T(0.86 * s * w, 0.5 + f * 1.1, -0.28), T(0.6 * s * w, 0.34 + f * 0.6, -0.34)];
      back = T(0.12 * s, 0.46, -0.2);
    }
    if (d) { // caída: a esquerda escorre por cima do corpo; a direita fica torta para o alto
      const to = (a, b) => lerp3(a, [b[0], b[1], b[2]], d);
      elbow = to(elbow, near ? [0.34, 0.5, 0.0] : [-0.28, 0.5, 0.05]);
      wrist = to(wrist, near ? [0.46, 0.34, 0.32] : [-0.34, 0.74, 0.18]);
      tips = near
        ? [to(tips[0], [0.6, 0.05, 0.16]), to(tips[1], [0.58, 0.05, -0.2]), to(tips[2], [0.42, 0.08, -0.5])]
        : [to(tips[0], [-0.55, 0.6, -0.36]), to(tips[1], [-0.5, 0.4, -0.46]), to(tips[2], [-0.34, 0.28, -0.4])];
      back = to(back, [0.14 * s, 0.3, -0.24]);
    }
    const flank = T(0.09 * s, 0.54, -0.04);
    const d0 = pen.depth([(root[0] + wrist[0] + tips[1][0]) / 3, 0, (wrist[2] + tips[1][2] + back[2]) / 3]) - 0.01;
    const torn = s < 0 && asym.tornWing;
    if (torn) tips = [tips[0], lerp3(tips[0], wrist, 0.3), lerp3(tips[1], wrist, 0.5), lerp3(tips[2], tips[1], 0.3), tips[2]];
    if (lost) { pen.add(d0, () => stump(pen, spline([S(root, 0.07), S(lerp3(root, elbow, 0.55), 0.045)], 6), col)); continue; }
    pen.add(d0 + (d > 0.5 && near && pen.facing([1, 0, 0]) > 0.2 ? 0.3 : 0), () => {
      if (!noHand) {
        pen.poly([root, elbow, back, flank], shade(wingC, -0.12), { line: 1.1 });
        const hub = P.walk ? lerp3(elbow, wrist, 0.35) : wrist; // andando, os dedos dobram a partir do antebraço (do punho no chão viravam pernas de pau)
        pen.poly([root, hub, elbow], shade(wingC, 0.07), { line: 1.1 });
        membrane(k, hub, elbow, tips, back, P.walk ? 0.018 : 0.022);
      }
      const m1 = add3(lerp3(root, elbow, 0.5), [0, -0.03 * (1 - d), 0.02]);
      const arm = spline([S(root, 0.066), S(m1, 0.047), S(elbow, 0.033), S(lerp3(elbow, wrist, 0.35), 0.043), S(wrist, 0.026)], 15);
      if (noHand) { stump(pen, arm.slice(0, 12), col); return; }
      pen.blob([{ Q: arm, tex: scalesOn(S(m1, 0.05), 90 + i, 8) }], col);
      // o polegar e um dedo com garra: é a "mão" que pisa
      const down = P.walk || d > 0.5;
      for (const n of [-1, 1]) {
        const a = add3(wrist, [n * 0.022, down ? -0.012 : 0.012, 0.02]);
        const b = add3(a, down ? [n * 0.026, -0.035, 0.07] : [n * 0.022, 0.048, 0.05]);
        pen.chain(spline([S(wrist, 0.027), S(a, 0.02)], 4), col, { rim: 0 });
        pen.cone([a, lerp3(a, b, 0.6), add3(b, [0, down ? -0.012 : -0.008, 0.02])], 0.018, horn, { n: 5 });
      }
    });
  }

  // ---------------------------------------------- cauda erguida sobre o dorso, com o ferrão em gancho
  {
    const rest = [[0, 0.5, -0.22], [0.02, 0.36, -0.46], [0.09, 0.42, -0.69], [0.19, 0.7, -0.76], [0.27, 0.96, -0.62], [0.31, 1.07, -0.4]];
    const coil = [[0, 0.5, -0.22], [0.02, 0.45, -0.5], [0.1, 0.62, -0.74], [0.22, 0.9, -0.74], [0.3, 1.08, -0.56], [0.33, 1.13, -0.34]];
    const sting = [[0, 0.5, -0.22], [0.16, 0.66, -0.46], [0.3, 0.96, -0.38], [0.37, 1.1, -0.06], [0.34, 0.99, 0.28], [0.27, 0.76, 0.48]];
    const flat = [[0, 0.26, -0.26], [0.08, 0.09, -0.48], [0.24, 0.06, -0.66], [0.42, 0.06, -0.62], [0.54, 0.06, -0.44], [0.58, 0.06, -0.22]];
    const q = rest.map((p, i) => {
      const u = i / 5;
      let a = p;
      if (P.strike) a = lerp3(lerp3(p, coil[i], P.wind), sting[i], P.hit);
      else if (P.hit || P.wind) a = lerp3(p, coil[i], Math.max(P.wind, P.hit) * 0.6);
      a = [a[0] + Math.sin(P.tail - u * 3) * P.tailAmp * 0.8 * u, a[1] + 0.032 * Math.sin(P.tail - u * 2 + 1) * u * (P.dead ? 0 : 1), a[2]];
      if (P.dead) a = lerp3(a, flat[i], P.dead);
      const rad = [0.098, 0.078, 0.056, 0.043, 0.035, 0.03][i];
      return S(T(a[0], a[1] + P.drop * clamp((a[1] - 0.06) * 2.6, 0, 1), a[2]), rad);
    });
    const tail = spline(q, 22), te = tail[21], tp = tail[19];
    const cut = [tail.slice(0, 12), tail.slice(11)];
    cut.forEach((part, i) => {
      const m = part[part.length >> 1];
      pen.add([m[0], 0, m[2]], () => pen.blob([{ Q: part, tex: plates([0, 4, 7, part.length - 1].map(j => ({ p: [part[j][0], part[j][1], part[j][2]], n: [0, -0.9, 0.44], w: part[j][3] * 0.85, v: part[j][4] * 0.96 })), 4) }], col), i ? 0.02 : 0);
    });
    const u = unit(sub3(te, tp)), b = [te[0], te[1], te[2]];
    const tip = add3(b, sc3(u, 0.045));
    pen.add(tip, () => {
      const lean = asym.sting ? 0.11 : 0, down = 1 - P.dead; // ◆ ferrão pendendo para a esquerda
      const p1 = add3(add3(tip, sc3(u, 0.11)), [lean * 0.35, 0.01 * down, 0]);
      const p2 = add3(add3(tip, sc3(u, 0.15)), [lean, -0.15 * down, 0]);
      pen.chain(spline([S(b, 0.032), S(tip, 0.062, 0.057, 0.062), S(add3(tip, sc3(u, 0.055)), 0.03)], 8), mix(wingC, '#8a3a5a', 0.45), { rim: 0 });
      pen.cone([add3(tip, sc3(u, 0.05)), p1, p2], 0.028, horn, { n: 10, tip: 0.08 });
      pen.spot(add3(tip, [-0.014, 0.024, 0]), pen.view, 0.013, rgba('#f0d8e8', 0.8), { min: -1 });
      if (!P.dead) pen.spot(add3(p2, [0, -0.03, 0]), pen.view, 0.014, '#a8e040', { min: -1, squash: 1.35 }); // gota de veneno
    }, 0.05);
    for (let i = 2; i < 12; i += 2) fin([tail[i][0], tail[i][1] + tail[i][4] * 0.85, tail[i][2]], [0, 0.0001, 1], lerp(0.07, 0.04, i / 12));
  }

  // ---------------------------------------------- pernas de ave: coxa forte, joelho à frente, jarrete atrás, três dedos e o de trás
  for (const i of [0, 1]) {
    const s = i ? -1 : 1, lost = i ? limbs.legR : limbs.legL, m = P.paw[i ? 3 : 2];
    const st = P.walk || P.run ? step(t, i ? 0.5 : 0, P.run ? 0.48 : 0.64, P.run ? 0.17 : 0.13, P.run ? 0.13 : 0.08) : null;
    const hip = T(0.13 * s, 0.47, -0.08);
    const foot = [(0.18 + (P.dead ? m.x : 0)) * s, 0.04 + (st ? st.y : 0), st ? st.z : P.dead ? m.z + 0.04 : 0.02];
    const hock = [foot[0] - 0.008 * s, foot[1] + 0.17 - 0.06 * P.dead, foot[2] - 0.1 - 0.05 * P.dead];
    const J = ik(hip, hock, 0.2, 0.19, [0.45 * s, 0, 1]);
    const mass = S(add3(hip, [0.008 * s, -0.01, 0.015]), 0.085, 0.135, 0.11);
    const d = pen.depth([(hip[0] + foot[0]) / 2, 0, (hip[2] + foot[2]) / 2]) + 0.015;
    if (lost) { pen.add(d, () => stump(pen, spline([mass, S(lerp3(hip, J.k, 0.6), 0.05)], 6), col)); continue; }
    pen.add(d, () => {
      const thigh = spline([mass, S(lerp3(hip, J.k, 0.55), 0.064), S(J.k, 0.042)], 10);
      const shin = spline([S(J.k, 0.044), S(lerp3(J.k, J.f, 0.35), 0.045), S(J.f, 0.026)], 9);
      pen.blob([
        { Q: thigh, tex: scalesOn(mass, 70 + i, 12) }, { Q: shin, rim: 0.3 },
        { Q: spline([S(J.f, 0.027), S(add3(lerp3(J.f, foot, 0.6), [0, 0, -0.008]), 0.025), S(foot, 0.042, 0.03, 0.042)], 8), rim: 0.3, bias: 0.01 },
      ], col);
      const toes = [[-0.075, 0.075], [0, 0.115], [0.075, 0.075], [0.01 * s, -0.085]].map(([x, z]) => add3(foot, [x + 0.006 * s, -0.012, z]));
      toes.sort((a, b) => pen.depth(a) - pen.depth(b));
      for (const b of toes) {
        const u = unit(sub3(b, foot));
        pen.chain(spline([S(foot, 0.03, 0.024, 0.03), S(lerp3(foot, b, 0.55), 0.022, 0.019, 0.022), S(b, 0.02, 0.018, 0.02)], 6), col, { rim: 0 });
        pen.cone([b, add3(add3(b, sc3(u, 0.026)), [0, 0.004, 0]), add3(add3(b, sc3(u, 0.05)), [0, -0.02, 0])], 0.015, horn, { n: 5 });
      }
    });
  }

  // ---------------------------------------------- tronco esguio, peito para a frente e para cima
  const hips = M(0, 0.48, -0.13, 0.115, 0.12, 0.13);
  const mid = M(0, 0.525, 0.01, 0.112 * br, 0.125 * br, 0.125);
  const chest = M(0, 0.6, 0.125, 0.152 * br, 0.158 * br, 0.125 * br);
  const withers = M(0, 0.68, 0.075, 0.1, 0.085, 0.1);
  pen.add(T(0, 0.55, -0.02), () => {
    const vent = plates([
      { p: T(0, 0.48, -0.2), n: [0, -1, -0.05], w: 0.085, v: 0.115 },
      { p: T(0, 0.525, 0.01), n: [0, -0.95, 0.3], w: 0.095, v: 0.123 * br },
      { p: T(0, 0.585, 0.11), n: [0, -0.6, 0.8], w: 0.115, v: 0.15 * br },
      { p: T(0, 0.66, 0.135), n: [0, -0.05, 1], w: 0.095, v: 0.135 },
    ], 8);
    pen.blob([
      { Q: [hips], tex: scalesOn(hips, 5, 14) },
      { Q: spline([hips, mid, chest], 11), tex: scalesOn(mid, 9, 16) },
      { Q: [withers], tex: scalesOn(withers, 13, 8), rim: 0 },
      { Q: [chest], tex: () => { scalesOn(chest, 17, 20)(); vent(); }, rim: 0.35 },
    ], col);
    if (pen.facing([0, 0, -1]) > 0.3) pen.stroke([T(0, 0.75, 0.04), T(0, 0.64, -0.1), T(0, 0.57, -0.24)], shade(col, -0.5), 0.012, 0.85);
  });
  for (let i = 0; i < 5; i++) { const u = i / 4; fin(lerp3(T(0, 0.76, 0.04), T(0, 0.6, -0.22), u), [0, 0.4, 1], lerp(0.08, 0.062, u)); }

  // ---------------------------------------------- pescoço e cabeça magra
  const nBase = T(0, 0.67, 0.15), nEnd = [head[0], head[1] - 0.028, head[2] - 0.045];
  const neck = drawNeck(k, P, nBase, nEnd, 0.86);
  if (limbs.head) { pen.add(nEnd, () => stump(pen, neck.slice(8), col), 0.05); return; }
  const H = { at: head, yaw: P.yaw, pitch: P.pitch, jaw: P.jaw, closed: P.closed, hs: 1.22, snout: 1.08, style: 'wyvern', asym };
  pen.add(head, () => drawHead(k, H), 0.06);
}

export const dragon = {
  paint(pen, r, o) {
    const K = o.data.ids[r.id] || {}, k = kit(pen, r, o);
    if (K.wyvern) wyvern(k, o);
    else quadrupedDragon(k, o, K);
  },
};

// ---------------------------------------------------------------- V9 (3.3): hidra — lagarto baixo e largo com cinco pescoços em leque
// [x, y, z] do centro de cada cabeça em repouso, onde ela cai morta, e o ponto do bote
const HEADS = [
  { at: [-0.5, 0.74, 0.42], dead: [-0.5, 0.085, 0.2], base: -0.14 },
  { at: [-0.25, 0.95, -0.02], dead: [-0.34, 0.085, 0.55], base: -0.08 },
  { at: [0.0, 1.08, 0.45], dead: [-0.02, 0.085, 0.74], base: 0.0 },
  { at: [0.27, 0.86, 0.3], dead: [0.3, 0.085, 0.46], base: 0.08 },
  { at: [0.5, 0.68, 0.16], dead: [0.32, 0.5, -0.34], base: 0.14 }, // a quinta cai por cima do lombo
];

export const hydra = {
  paint(pen, r, o) {
    const { t, ph, anim, det, asym, limbs } = o;
    const k = kit(pen, { color: '#3a6a5a', belly: '#a8b080', eye: '#e0c040', ...r, wing: r.wing || shade(r.color || '#3a6a5a', -0.22) }, o);
    const { col, scalesOn, plates, fin, horn } = k;
    const dying = anim === 'cr_death' || anim === 'cr_dead', dead = anim === 'cr_dead' ? 1 : anim === 'cr_death' ? smooth01(t) : 0;
    const walk = anim === 'cr_walk' || anim === 'cr_run', run = anim === 'cr_run', hurt = anim === 'cr_hurt' ? bell(t, 0, 0.3, 1) : 0;
    const br = anim === 'cr_idle' ? Math.sin(ph) : 0, bob = anim === 'cr_idle' ? 0.01 * br : walk ? (run ? 0.024 : 0.014) * Math.sin(ph * 2) : 0;
    const drop = 0.13 * dead + 0.03 * hurt;
    const T = (x, y, z) => [x, y + bob - drop * clamp((y - 0.06) * 3.2, 0, 1), z - 0.05 * hurt];
    const M = (x, y, z, hw, hh, hz) => S(T(x, y, z), hw, hh, hz);
    const br1 = 1 + 0.035 * br;

    // cauda curta e grossa
    const tw = dying ? 0.1 * dead : Math.sin(ph) * (walk ? 0.13 : 0.1);
    const tail = spline([M(0, 0.33, -0.32, 0.14, 0.13, 0.13), M(0.08 + tw * 0.35, 0.2, -0.52, 0.085), M(0.2 + tw, lerp(0.12, 0.05, dead), -0.68, 0.05), M(0.34 + tw * 1.4, lerp(0.19 + 0.04 * Math.sin(ph + 1), 0.035, dead), -0.76, 0.022)], 16);
    pen.add([tail[8][0], 0, tail[8][2]], () => pen.blob([{ Q: tail, tex: plates([2, 7, 12, 15].map(i => ({ p: [tail[i][0], tail[i][1], tail[i][2]], n: [0, -0.9, 0.44], w: tail[i][3] * 0.85, v: tail[i][4] * 0.96 })), 5) }], col));
    for (let i = 2; i < 14; i += 2) fin([tail[i][0], tail[i][1] + tail[i][4] * 0.85, tail[i][2]], [0, 0.0001, 1], lerp(0.085, 0.04, i / 14));

    // patas abertas de lagarto
    for (let i = 0; i < 4; i++) {
      const fore = i < 2, s = i % 2 ? -1 : 1;
      const lost = fore ? (s > 0 ? limbs.armL : limbs.armR) : (s > 0 ? limbs.legL : limbs.legR);
      const noPaw = fore && (s > 0 ? limbs.handL : limbs.handR);
      const st = walk ? step(t, [0, 0.5, 0.5, 0][i], run ? 0.48 : 0.66, run ? 0.13 : 0.09, run ? 0.09 : 0.06) : { z: 0, y: 0 };
      const sh = T(0.21 * s, 0.33, fore ? 0.14 : -0.24);
      const paw = [(fore ? 0.45 : 0.42) * s * (1 + 0.14 * dead), 0.045 + st.y, (fore ? 0.3 : -0.3) + st.z + (fore ? 0.08 : -0.1) * dead];
      const wrist = [paw[0] - 0.02 * s, paw[1] + 0.07, paw[2] - 0.05];
      const J = ik(sh, wrist, 0.21, 0.19, [1.1 * s, 0.75, fore ? -0.35 : 0.3]);
      const mass = S(sh, 0.11, 0.12, 0.11);
      const d = pen.depth([(sh[0] + paw[0]) / 2, 0, (sh[2] + paw[2]) / 2]) + 0.02;
      if (lost) { pen.add(d, () => stump(pen, spline([mass, S(lerp3(sh, J.k, 0.6), 0.07)], 6), col)); continue; }
      pen.add(d, () => {
        const upper = spline([mass, S(lerp3(sh, J.k, 0.5), 0.085), S(J.k, 0.052)], 9);
        const lower = spline([S(J.k, 0.056), S(lerp3(J.k, J.f, 0.35), 0.064), S(J.f, 0.038)], 9);
        pen.blob([
          { Q: upper, tex: scalesOn(mass, 500 + i, 9) }, { Q: lower, rim: 0.35 },
          noPaw ? null : { Q: [S(J.f, 0.042), S(add3(paw, [0, 0.006, -0.01]), 0.082, 0.042, 0.072)], bias: 0.03 },
        ], col);
        if (noPaw) { stump(pen, lower.slice(0, 7), col); return; }
        const toes = [-1, 0, 1].map(n => add3(paw, [n * 0.058 + 0.02 * s, -0.012, 0.064 - 0.018 * Math.abs(n)]));
        toes.sort((a, b) => pen.depth(a) - pen.depth(b));
        for (const b of toes) {
          pen.chain([S(b, 0.03, 0.026, 0.034)], col, { rim: 0 });
          pen.cone([add3(b, [0, 0.008, 0.02]), add3(b, [0, 0.008, 0.05]), add3(b, [0, -0.02, 0.07])], 0.015, horn, { n: 5 });
        }
      });
    }

    // tronco baixo e largo
    const hips = M(0, 0.33, -0.25, 0.21, 0.17, 0.17);
    const mid = M(0, 0.32, -0.04, 0.23 * br1, 0.18 * br1, 0.19);
    const chest = M(0, 0.39, 0.13, 0.27 * br1, 0.205 * br1, 0.16 * br1);
    pen.add(T(0, 0.35, -0.06), () => {
      const vent = plates([
        { p: T(0, 0.34, -0.3), n: [0, -1, -0.05], w: 0.15, v: 0.15 },
        { p: T(0, 0.33, -0.04), n: [0, -0.9, 0.44], w: 0.17, v: 0.17 * br1 },
        { p: T(0, 0.37, 0.12), n: [0, -0.5, 0.87], w: 0.2, v: 0.2 * br1 },
        { p: T(0, 0.46, 0.13), n: [0, 0, 1], w: 0.17, v: 0.19 },
      ], 8);
      pen.blob([
        { Q: [hips], tex: scalesOn(hips, 5, 16) },
        { Q: spline([hips, mid, chest], 11), tex: scalesOn(mid, 9, 20) },
        { Q: [chest], tex: () => { scalesOn(chest, 17, 24)(); vent(); }, rim: 0.35 },
      ], col);
    });
    for (let i = 0; i < 5; i++) { const u = i / 4; fin(lerp3(T(0, 0.585, 0.02), T(0, 0.49, -0.34), u), [0, 0.2, 1], lerp(0.11, 0.085, u)); }

    // cinco pescoços e cabeças, cada um no seu tempo
    HEADS.forEach((h, i) => {
      const p = ph + i * 1.3;
      let at = h.at, yaw = h.at[0] * 0.7, pitch = -0.04, jaw = 0.1, closed = 0, bite = 0;
      if (anim === 'cr_idle') {
        at = add3(at, [0.045 * Math.sin(p), 0.035 * Math.sin(p * 1 + 1.7), 0.045 * Math.cos(p)]);
        yaw += 0.35 * Math.sin(p + 0.6); jaw = 0.06 + 0.3 * Math.max(0, Math.sin(ph * 2 + i * 1.3)); closed = o.frame === (3 + i * 3) % 16 ? 1 : 0;
      } else if (walk) {
        at = add3(at, [0.035 * Math.sin(p), (run ? -0.06 : 0) + 0.03 * Math.sin(ph * 2 + i * 1.3), (run ? 0.1 : 0.02) + 0.02 * Math.cos(p)]);
        yaw += 0.1 * Math.sin(p); jaw = run ? 0.35 : 0.12; pitch = run ? 0.1 : -0.02;
      } else if (anim === 'cr_attack' || anim === 'cr_attack2') {
        const two = anim === 'cr_attack';
        let wind, hit;
        if (two) { const on = i === 2 || i === 3; wind = bell(t, 0, 0.2, 0.46) * (on ? 1 : 0.35); hit = on ? bell(t, 0.2, 0.45, 1) : 0; }
        else { const d = (i - 2) * 0.06; wind = bell(t, 0, 0.24 + d * 0.5, 0.5 + d); hit = bell(t, 0.24 + d, 0.5 + d, Math.min(1, 0.82 + d)); }
        at = lerp3(add3(at, [0, 0.05 * wind, -0.14 * wind]), [h.at[0] * 0.55, 0.4 + 0.07 * Math.abs(i - 2), 0.72], hit);
        jaw = 0.1 + 0.85 * Math.max(wind * 0.6, hit); pitch = -0.04 + 0.22 * hit - 0.12 * wind; yaw = lerp(yaw, h.at[0] * 0.2, hit); bite = hit;
      } else if (anim === 'cr_hurt') {
        at = add3(at, [h.at[0] * 0.22 * hurt, -0.03 * hurt, -0.2 * hurt]);
        yaw += (i % 2 ? 0.4 : -0.4) * hurt; pitch = -0.04 - 0.25 * hurt; jaw = 0.1 + 0.7 * hurt; closed = hurt > 0.45 ? 1 : 0;
      } else if (dying) {
        const m = smooth01(clamp(dead * 1.25 - i * 0.05, 0, 1));
        at = lerp3(at, h.dead, m); yaw = lerp(yaw, [-1.25, -0.6, 0.15, 0.7, -2.4][i], m); pitch = lerp(pitch, 0.1, m); jaw = 0.1 + 0.3 * m; closed = m > 0.5 ? 1 : 0;
      }
      at = [at[0], at[1] + bob * 0.6, at[2] - 0.05 * hurt];
      const cut = i === 2 && limbs.head;
      const base = T(h.base, 0.46, 0.17), flop = dying ? dead : 0;
      const end = [at[0] - Math.sin(yaw) * 0.05, at[1] - 0.025, at[2] - Math.cos(yaw) * 0.05];
      const n1 = [lerp(base[0], end[0], 0.3), lerp(lerp(base[1], end[1], 0.42), i === 4 ? 0.58 : 0.3, flop), lerp(base[2], end[2], 0.3) + lerp(0.09 - 0.03 * bite, 0.02, flop)];
      const n2 = [lerp(base[0], end[0], 0.68), lerp(lerp(base[1], end[1], 0.76), i === 4 ? 0.58 : 0.14, flop), lerp(base[2], end[2], 0.68) - 0.035 * (1 - flop) * (1 - bite)];
      const neck = spline([S(base, 0.095), S(n1, 0.062), S(n2, 0.044), S(end, 0.042)], 13);
      const seg = cut ? neck.slice(0, 9) : neck;
      const depth = pen.depth([(n1[0] + end[0]) / 2, 0, (n1[2] + end[2]) / 2]) + 0.02;
      const blind = i === 3 && asym.blindHead;
      pen.add(depth, () => {
        pen.blob([{ Q: seg, tex: () => {
          if (det) scalesOn(S(n2, 0.06, 0.08, 0.06), 600 + i, 6)();
          plates([1, 4, 7, 10, 12].map(j => ({ p: [neck[j][0], neck[j][1], neck[j][2]], n: [0, -0.3, 0.95], w: neck[j][3] * 0.82, v: neck[j][4] * 0.97 })), 7)();
          if (blind) { // ◆ pele queimada e três talhos finos no pescoço da cabeça cega
            const R = seeded(911);
            for (let n = 0; n < 8; n++) {
              const a = neck[2 + Math.floor(R() * 9)], g = 0.5 + R() * 1.6, nv = [Math.sin(g), 0.2, Math.cos(g)];
              pen.spot([a[0] + nv[0] * a[3] * 0.6, a[1] + (R() - 0.5) * 0.03, a[2] + nv[2] * a[5] * 0.6], nv, 0.009 + 0.009 * R(), rgba('#a8c0a0', 0.8), { min: 0.2, squash: 0.7 });
            }
            if (pen.facing([1, 0, 0.3]) > -0.1) for (let n = 0; n < 3; n++) {
              const a = neck[6 + n * 2];
              pen.stroke([[a[0] + a[3] * 0.95, a[1] + 0.035, a[2] - 0.01], [a[0] + a[3] * 0.85, a[1] - 0.005, a[2] + a[3] * 0.35], [a[0] + a[3] * 0.35, a[1] - 0.045, a[2] + a[3] * 0.75]], '#d8b0a0', 0.01);
            }
          }
        } }], col);
        if (cut) stump(pen, neck.slice(5, 9), col);
      });
      if (pen.facing([0, 0.3, -0.95]) > -0.25) for (let j = 3; j < seg.length - 1; j += 3) {
        const a = neck[j], b = neck[j + 1], u = unit(sub3(b, a)), up = unit(sub3([0, 0.25, -1], sc3(u, 0.25 * u[1] - u[2])));
        const q = [a[0] + up[0] * a[4] * 0.85, a[1] + up[1] * a[4] * 0.85, a[2] + up[2] * a[4] * 0.85], tip = add3(add3(q, sc3(up, 0.055)), sc3(u, -0.026));
        pen.add(depth + 0.001 + Math.max(0, pen.depth(sc3(up, 0.05))), () => pen.poly([add3(q, sc3(u, -0.028)), tip, add3(q, sc3(u, 0.028))], k.spike, { line: 0.7 }));
      }
      if (cut) return;
      const H = { at, yaw, pitch, jaw, closed, hs: 0.94, snout: 0.95, style: 'hydra', blind };
      pen.add(depth + 0.05 + pen.depth([Math.sin(yaw) * 0.05, 0, Math.cos(yaw) * 0.05]), () => {
        const g = drawHead(k, H);
        if (dead > 0.7) pen.poly([g.V(0.022, -0.038, 0.13), g.V(0.07, -0.072, 0.15), g.V(0.066, -0.07, 0.18), g.V(0.018, -0.036, 0.17)], '#c85064', { line: 0.7 });
        if (blind && pen.facing(g.N(1, 0, 0.3)) > -0.1) for (const d of [-0.022, 0, 0.022]) pen.stroke([g.V(0.034, 0.058, -0.004 + d), g.V(0.07, 0.026, 0.03 + d), g.V(0.054, -0.02, 0.06 + d)], '#e0b8a8', 0.008);
      });
    });
  },
};
