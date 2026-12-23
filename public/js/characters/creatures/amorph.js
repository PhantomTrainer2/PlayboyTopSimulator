// V9 (3.3): amorfos — olho flutuante, mímico, cubo gelatinoso e os quatro elementais (fogo, água, terra e ar). Cada um é um corpo
// próprio. Morto: a mesa deita o plano no chão (actions/poses.js), então o que sobra é pintado como visto de cima.
import { S, spline, ik, add3, sub3, sc3, lerp3, unit, cross3, mix, shade, rgba, clamp, lerp, TAU, INK, bell, smooth01, seeded } from './core.js';

// ================================================================ formas 2D (unidades do corpo; y de tela = -altura)
const XY = (pen, p) => { const q = pen.pr(p); return [q.x, q.y]; };
function hull(P) {
  const L = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (L.length < 3) return L;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), H = [];
  for (const p of L) { while (H.length > 1 && cr(H[H.length - 2], H[H.length - 1], p) <= 0) H.pop(); H.push(p); }
  const t = H.length + 1;
  for (let i = L.length - 2; i >= 0; i--) { const p = L[i]; while (H.length >= t && cr(H[H.length - 2], H[H.length - 1], p) <= 0) H.pop(); H.push(p); }
  H.pop();
  return H;
}
function trace(c, P) { c.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) c.lineTo(P[i][0], P[i][1]); c.closePath(); }
/** Contorno arredondado (curvas pelos pontos médios). */
function soft(c, P) {
  const n = P.length, m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s = m(P[n - 1], P[0]);
  c.moveTo(s[0], s[1]);
  for (let i = 0; i < n; i++) { const q = m(P[i], P[(i + 1) % n]); c.quadraticCurveTo(P[i][0], P[i][1], q[0], q[1]); }
  c.closePath();
}
function shape(pen, P, fill, { line = 1, ink = null, round = false } = {}) {
  const c = pen.ctx; c.beginPath(); (round ? soft : trace)(c, P); c.fillStyle = fill; c.fill();
  if (line) { c.strokeStyle = ink || INK; c.lineWidth = pen.lw * line * 1.4; c.stroke(); }
}
function path2(pen, P, col, width, curve = false) {
  const c = pen.ctx; c.beginPath(); c.moveTo(P[0][0], P[0][1]);
  if (curve && P.length === 3) c.quadraticCurveTo(P[1][0], P[1][1], P[2][0], P[2][1]);
  else if (curve && P.length === 4) c.bezierCurveTo(P[1][0], P[1][1], P[2][0], P[2][1], P[3][0], P[3][1]);
  else for (let i = 1; i < P.length; i++) c.lineTo(P[i][0], P[i][1]);
  c.strokeStyle = col; c.lineWidth = Math.max(width, pen.px); c.stroke();
}
function disc(pen, x, y, rx, ry, fill, line = 0, rot = 0, ink = INK) {
  const c = pen.ctx; c.beginPath(); c.ellipse(x, y, Math.max(1e-4, rx), Math.max(1e-4, ry), rot, 0, TAU); c.fillStyle = fill; c.fill();
  if (line) { c.strokeStyle = ink; c.lineWidth = pen.lw * line * 1.4; c.stroke(); }
}
/** União de formas com um só contorno: traça todas largo e depois preenche todas. */
function union(pen, makers, fill, ink = INK, line = 1) {
  const c = pen.ctx;
  if (line) { c.strokeStyle = ink; c.lineWidth = pen.lw * line * 2.8; for (const f of makers) { c.beginPath(); f(c); c.stroke(); } }
  c.fillStyle = fill; for (const f of makers) { c.beginPath(); f(c); c.fill(); }
}
/** Mancha irregular no chão (poça, queimado): raio varia com senos, sem sorteio. */
function splat(cx, cy, rx, ry, seed, n = 22, jag = 0.18) {
  const R = seeded(seed), P = [];
  for (let i = 0; i < n; i++) { const a = i / n * TAU, k = 1 - jag + R() * jag * 2; P.push([cx + Math.cos(a) * rx * k, -(cy + Math.sin(a) * ry * k)]); }
  return P;
}
const litTone = (pen, col, n, amt = 0.26) => {
  const v = clamp(-pen.screenX(n) * 0.8 + n[1] * 0.6, -1, 1);
  return v > 0 ? mix(col, '#fff3e2', v * amt) : mix(col, '#1d1424', -v * amt * 1.5);
};

// ================================================================ olho flutuante
function eyePose(anim, t, ph, frame) {
  const P = { y: 0.52, z: 0, br: 0, lean: 0, jaw: 0.16, closed: 0, gx: 0, gy: 0, droop: 0, ray: 0, trail: 0, flail: 1, flat: 0, sag: 0 };
  if (anim === 'cr_idle') {
    P.br = Math.sin(ph); P.y += 0.024 * Math.sin(ph); P.gx = 0.24 * Math.sin(ph); P.gy = 0.12 * Math.sin(ph * 2);
    P.jaw = 0.16 + 0.18 * Math.max(0, Math.sin(ph * 2)); P.closed = frame === 10 ? 1 : 0;
  } else if (anim === 'cr_walk' || anim === 'cr_run') {
    const k = anim === 'cr_run' ? 1.5 : 1;
    P.y += 0.035 * Math.sin(ph * 2); P.lean = 0.07 * k; P.trail = -0.13 * k; P.gx = 0.08 * Math.sin(ph); P.jaw = 0.18 + 0.1 * k * Math.max(0, Math.sin(ph));
  } else if (anim === 'cr_attack') { // recua e dá o bote mordendo
    const wind = bell(t, 0, 0.22, 0.46), hit = bell(t, 0.22, 0.45, 1);
    P.z = -0.09 * wind + 0.2 * hit; P.y += 0.05 * wind - 0.07 * hit; P.jaw = 0.16 + 0.84 * Math.max(wind * 0.7, hit); P.lean = 0.07 * hit - 0.04 * wind; P.gy = -0.1 * hit;
  } else if (anim === 'cr_attack2') { // três pedúnculos esticam com a ponta acesa
    const wind = bell(t, 0, 0.26, 0.52);
    P.ray = bell(t, 0.14, 0.5, 1); P.z = -0.07 * wind; P.y += 0.04 * wind; P.jaw = 0.16 + 0.3 * P.ray; P.gy = -0.08 * P.ray; P.droop = -0.25 * wind;
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.z = -0.16 * k; P.y += 0.06 * k; P.closed = k > 0.45 ? 1 : 0; P.jaw = 0.16 + 0.6 * k; P.flail = 1 + 1.6 * k; P.lean = -0.08 * k;
  } else if (anim === 'cr_death') {
    const k = smooth01(t / 0.55);
    if (t < 0.55) { P.y = 0.52 - 0.14 * k; P.sag = 0.45 * k; P.droop = k; P.closed = t > 0.25 ? 1 : 0; P.jaw = 0.16 + 0.5 * k; P.flail = 1 - k; }
    else P.flat = 0.45 + 0.55 * smooth01((t - 0.55) / 0.45);
  } else if (anim === 'cr_dead') P.flat = 1;
  return P;
}

/** Calota de uma esfera (direção, abertura): de lado vira meia-lua e de costas some. */
function capPts(pen, C, R, dir, ang, bulge = 0) {
  const u = unit(cross3(Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], dir)), v = cross3(dir, u), pts = [];
  let front = 0;
  for (let ring = 0; ring <= 5; ring++) {
    const f = ang * ring / 5, rr = R * (1 + bulge * (1 - (ring / 5) ** 2)), N = ring ? 34 : 1;
    for (let i = 0; i < N; i++) {
      const a = i / N * TAU;
      let n = add3(sc3(dir, Math.cos(f)), add3(sc3(u, Math.cos(a) * Math.sin(f)), sc3(v, Math.sin(a) * Math.sin(f))));
      const k = pen.facing(n);
      let rad = rr;
      if (k >= -0.02) front++;
      else { if (ring < 5) continue; n = unit(sub3(n, sc3(pen.view, k))); rad = R; }
      pts.push(XY(pen, add3(C, sc3(n, rad))));
    }
  }
  return front < 3 ? null : hull(pts);
}

/** Olhinho na ponta do pedúnculo: a bola sempre aparece; a íris só do lado para onde ele olha. */
function miniEye(pen, p, look, col, iris, closed, r = 0.048) {
  pen.chain([S(p, r)], col, { rim: 0 });
  if (pen.facing(look) < -0.05) return;
  const at = k => add3(p, sc3(look, r * k));
  if (closed) { pen.spot(at(0.7), look, r * 0.66, shade(col, -0.3), { min: -0.05 }); pen.stroke([at(0.9), add3(at(0.95), [0.02, -0.004, 0])], INK, 0.008); return; }
  pen.spot(at(0.55), look, r * 0.88, INK, { min: -0.05 });
  pen.spot(at(0.62), look, r * 0.74, '#f6f1e2', { min: -0.05 });
  pen.spot(at(0.92), look, r * 0.45, iris, { min: 0.05 });
  pen.spot(at(1), look, r * 0.2, '#0c0a0a', { min: 0.1 });
  pen.spot(add3(at(1), [-0.008, 0.011, 0]), look, r * 0.13, '#ffffff', { min: 0.2 });
}

function star(pen, p, r, col, core) {
  const q = pen.pr(p), P = [];
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, k = i % 2 ? 0.45 : i % 4 ? 0.8 : 1; P.push([q.x + Math.cos(a) * r * k, q.y + Math.sin(a) * r * k]); }
  shape(pen, P, col, { line: 0.8, ink: shade(col, -0.45) });
  disc(pen, q.x, q.y, r * 0.34, r * 0.34, core);
}

function eyeRemains(pen, col, iris, f) {
  const sk = mix(col, '#6a6070', 0.25);
  pen.add(0, () => {
    const g = 0.6 + 0.4 * f;
    shape(pen, splat(0.02, 0.55, 0.66 * g, 0.47 * g, 91, 20, 0.18), '#3d1c3e', { round: true, line: 1 });
    shape(pen, splat(0.02, 0.52, 0.5 * g, 0.37 * g, 17, 16, 0.14), '#55284f', { round: true, line: 0 });
    for (let i = 0; i < 10; i++) { // pedúnculos largados em leque
      const a = i / 10 * TAU + 0.35, len = 0.22 + 0.12 * ((i * 3) % 4) / 3, bend = (i % 2 ? 0.22 : -0.2);
      const p0 = [Math.cos(a) * 0.22, -(0.52 + Math.sin(a) * 0.2)];
      const p1 = [Math.cos(a + bend) * (0.22 + len * 0.6 * g), -(0.52 + Math.sin(a + bend) * (0.2 + len * 0.55 * g))];
      const p2 = [Math.cos(a - bend * 0.3) * (0.22 + len * g * 1.2), -(0.52 + Math.sin(a - bend * 0.3) * (0.2 + len * g))];
      path2(pen, [p0, p1, p2], INK, 0.075, true); path2(pen, [p0, p1, p2], sk, 0.052, true);
      disc(pen, p2[0], p2[1], 0.048, 0.044, sk, 1);
      path2(pen, [[p2[0] - 0.026, p2[1]], [p2[0], p2[1] + 0.014], [p2[0] + 0.026, p2[1]]], INK, 0.01, true);
    }
    shape(pen, splat(0, 0.52, 0.33, 0.3, 5, 18, 0.07), sk, { round: true, line: 1.4 });
    disc(pen, -0.09, -0.62, 0.15, 0.1, mix(sk, '#fff3e2', 0.18), 0, -0.4);
    // olho murcho, meio aberto, e a boca caída com a língua
    disc(pen, 0, -0.58, 0.17, 0.115, '#d8d0bc', 1.2);
    disc(pen, 0.03, -0.545, 0.058, 0.05, mix(iris, '#80708a', 0.45), 0.8);
    disc(pen, 0.035, -0.54, 0.022, 0.03, '#0c0a0a');
    shape(pen, [[-0.18, -0.6], [-0.1, -0.7], [0.03, -0.715], [0.14, -0.68], [0.18, -0.6], [0.05, -0.605], [-0.06, -0.59]], sk, { round: true, line: 1 });
    path2(pen, [[-0.16, -0.59], [0, -0.55], [0.17, -0.59]], INK, 0.013, true);
    shape(pen, [[-0.17, -0.39], [-0.05, -0.43], [0.08, -0.42], [0.18, -0.38], [0.08, -0.3], [-0.08, -0.3]], '#2c0812', { round: true, line: 1 });
    for (let i = 0; i < 6; i++) { const x = -0.12 + i * 0.048; shape(pen, [[x - 0.018, -0.405], [x + 0.018, -0.405], [x, -0.355]], '#f4ecd8', { line: 0.5 }); }
    path2(pen, [[0.02, -0.32], [0.07, -0.22], [0.2, -0.2]], INK, 0.09, true); path2(pen, [[0.02, -0.32], [0.07, -0.22], [0.2, -0.2]], '#c04a66', 0.066, true);
    for (const [x, y, s] of [[-0.5, 0.3, 0.035], [0.55, 0.72, 0.028], [-0.42, 0.85, 0.022], [0.46, 0.2, 0.04]]) disc(pen, x * g, -y, s, s * 0.8, '#55284f', 0.8);
  });
}

export const eye = {
  paint(pen, r, o) {
    const { t, ph, anim, det, asym, limbs } = o;
    const col = r.color || '#7a4a7a', iris = o.data.ids[r.id]?.pal?.iris || '#39c050';
    const P = eyePose(anim, t, ph, o.frame);
    if (P.flat) return eyeRemains(pen, col, iris, P.flat);
    const c = pen.ctx, R = 0.36 * (1 + 0.035 * P.br), skin = shade(col, -0.06);
    const C = [0, P.y, P.z];
    const nd = (az, el) => [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
    const at = (az, el, k = 1) => { const n = nd(az, el); return [C[0] + n[0] * R * k * (1 + 0.14 * P.sag), C[1] + n[1] * R * k * (1 - 0.3 * P.sag), C[2] + n[2] * R * k]; };

    // ---------------------------------------------- pedúnculos, cada um com o seu olho e o seu tempo
    const STALKS = [[-0.28, 0.86], [0.34, 1.12], [0.85, 0.78], [1.45, 1.04], [2.15, 0.82], [2.9, 1.1], [-2.55, 0.8], [-1.9, 1.08], [-1.35, 0.76], [-0.8, 1.14]];
    STALKS.forEach(([az, el], i) => {
      const n = nd(az, el), base = at(az, el, 0.93);
      const side = n[0] > 0.3 ? 'armL' : n[0] < -0.3 ? 'armR' : null;
      const lost = limbs.head || (side && limbs[side]);
      const cut = asym.cutStalk && i === 3;
      const w = P.flail;
      const wx = Math.sin(ph + i * 1.9) * 0.05 * w, wy = Math.sin(ph * 2 + i * 0.8) * 0.028 * w, wz = Math.cos(ph + i * 2.3) * 0.05 * w;
      const len = 0.25 + 0.05 * ((i * 7) % 3) / 2;
      const d = P.droop;
      let mid = add3(base, [n[0] * len * 0.55 + wx * 0.4, n[1] * len * 0.5 + 0.075 - 0.09 * d, n[2] * len * 0.55 + wz * 0.4 + P.lean * 0.5 + P.trail * 0.4]);
      let tip = add3(base, [n[0] * len * (1 + 0.35 * d) + wx, n[1] * len * 0.82 + 0.05 + wy - 0.34 * d, n[2] * len + wz + P.lean + P.trail]);
      const ray = P.ray && (i === 0 || i === 1 || i === 9) ? P.ray : 0;
      if (ray) {
        const goal = i === 0 ? [-0.34, 0.98, 0.66] : i === 1 ? [0.34, 1.02, 0.6] : [0, 1.12, 0.74];
        tip = lerp3(tip, add3(goal, [0, 0, C[2]]), ray); mid = lerp3(mid, add3(lerp3(base, goal, 0.5), [0, 0.16, C[2] * 0.5]), ray);
      }
      const short = lost || cut;
      if (short) { mid = lerp3(base, mid, lost ? 0.35 : 0.8); tip = lerp3(base, tip, lost ? 0.45 : 0.55); }
      tip = [tip[0], Math.max(0.09, tip[1]), tip[2]];
      const Q = spline([S(base, 0.056), S(mid, 0.031), S(tip, short ? 0.03 : 0.024)], 10);
      pen.add(lerp3(base, tip, 0.55), () => {
        pen.blob([{ Q }], skin, { gloss: 0.1 });
        const g = pen.lw * 1.5; // a raiz nasce do corpo: sem o anel de contorno na base
        pen.blob([{ Q: Q.slice(0, 3).map(q => [q[0], q[1], q[2], q[3] + g, q[4] + g, q[5] + g]), rim: 0 }], mix(skin, col, 0.5), { line: 0 });
        if (det) for (const k of [3, 5, 7]) pen.spot(add3([Q[k][0], Q[k][1], Q[k][2]], sc3(pen.view, Q[k][3] * 0.6)), pen.view, Q[k][3] * 0.55, rgba(shade(col, -0.45), 0.5), { min: -1, squash: 0.35 });
        if (short) { // toco: carne rasgada com o nervo pendurado
          const q = XY(pen, tip), P2 = [[-0.034, 0.01], [-0.022, -0.03], [-0.008, -0.008], [0.006, -0.042], [0.018, -0.012], [0.035, -0.026], [0.03, 0.014], [0, 0.028]].map(([x, y]) => [q[0] + x, q[1] + y]);
          shape(pen, P2, '#9a2430', { line: 1 }); path2(pen, [q, [q[0] + 0.02, q[1] - 0.02], [q[0] + 0.012 * Math.sin(ph), q[1] - 0.07]], '#e8a0a0', 0.012, true); return;
        }
        const yaw = az * 0.55 + 0.75 * Math.sin(ph + i * 2.7), pit = 0.25 * Math.sin(ph * 2 + i * 1.3);
        const look = ray > 0.4 ? [0, 0, 1] : nd(yaw, pit);
        miniEye(pen, tip, look, skin, i % 3 ? iris : mix(iris, '#f0d040', 0.55), anim === 'cr_idle' && o.frame === (i * 3 + 2) % 16);
        if (ray > 0.5) star(pen, add3(tip, [0, 0, 0.075]), 0.04 + 0.09 * (ray - 0.5), i === 9 ? '#ff6ad0' : '#9cff4a', '#ffffff');
      });
    });

    // ---------------------------------------------- fiapos de nervo pendurados (finos, enrolados; o mais comprido toca o chão da folha)
    [[-0.13, 0.08, 0], [0.11, -0.12, 0.07], [0.15, 0.11, 0.1], [-0.08, -0.13, 0.05], [0.01, 0.01, 0]].forEach(([x, z, lift], i) => {
      if ((x > 0.05 && limbs.legL) || (x < -0.05 && limbs.legR)) return;
      const top = [x, C[1] - R * 0.9, C[2] + z], sw = Math.sin(ph + i * 1.6) * 0.05, sw2 = Math.cos(ph * 2 + i * 2.1) * 0.035;
      const end = Math.max(0.012, 0.014 + lift + (C[1] - 0.52) * 0.5);
      const pts = [S(top, 0.028), S([x * 1.3 - sw - 0.03, lerp(top[1], end, 0.36), C[2] + z * 1.2 + P.trail * 0.4], 0.015), S([x * 1.1 + sw + 0.035, lerp(top[1], end, 0.72), C[2] + z * 1.2 + P.trail * 0.9], 0.01), S([x * 1.3 + sw2 - 0.02, end, C[2] + z * 1.3 + P.trail * 1.2], 0.006)];
      pen.add([x, 0.1, C[2] + z], () => pen.blob([{ Q: spline(pts, 14) }], shade(col, -0.1), { line: 0.9 }), -0.02);
    });

    // ---------------------------------------------- corpo: esfera escamada, olho central, boca; atrás placas e espinhaço
    pen.add(C, () => {
      pen.blob([{ Q: [S(C, R * (1 + 0.14 * P.sag), R * (1 - 0.3 * P.sag))] }], col, { gloss: 0.15 });
      const Rn = seeded(31), d0 = unit([0, 0.14, 1]);
      if (det) for (let i = 0; i < 90; i++) {
        const az = Rn() * TAU, el = Math.asin(Rn() * 1.8 - 0.9), n = nd(az, el);
        if (pen.facing(n) < 0.3) continue;
        if (n[0] * d0[0] + n[1] * d0[1] + n[2] * d0[2] > 0.7 || (n[2] > 0.45 && el < -0.25 && el > -1.1)) continue;
        const p = pen.pr(at(az, el, 0.97));
        c.beginPath(); c.arc(p.x, p.y - 0.012, 0.022, 0.12 * Math.PI, 0.88 * Math.PI);
        c.strokeStyle = rgba(shade(col, -0.45), 0.6); c.lineWidth = Math.max(0.006, pen.px); c.stroke();
      }
      // placas e verrugas nas costas
      for (const [az, el, a] of [[Math.PI, 0.55, 0.3], [Math.PI, 0.02, 0.34], [Math.PI, -0.52, 0.28], [2.45, 0.28, 0.22], [-2.45, 0.28, 0.22], [2.5, -0.3, 0.2], [-2.5, -0.3, 0.2]]) {
        const pts = capPts(pen, C, R * 0.99, nd(az, el), a, 0.04);
        if (!pts) continue;
        shape(pen, pts, mix(col, '#2a1a34', 0.42), { round: true, line: 0.8 });
        const in2 = capPts(pen, C, R * 1.005, nd(az, el + 0.07), a * 0.55, 0.04);
        if (in2) shape(pen, in2, mix(col, '#c890c0', 0.22), { round: true, line: 0 });
      }
      for (const [az, el] of [[2.95, 0.3], [3.3, -0.25], [-2.8, 0.55], [2.0, -0.05]]) { pen.spot(at(az, el), nd(az, el), 0.026, INK); pen.spot(add3(at(az, el), [0, 0.006, 0]), nd(az, el), 0.018, mix(col, '#d8a8d0', 0.45)); }
      // ◆ cicatriz velha de garra no flanco esquerdo (três talhos afilados e tortos)
      if (asym.scar) for (const [k, hi, lo] of [[0, 0.36, -0.2], [1, 0.44, -0.4], [2, 0.26, -0.3]]) {
        const az = 1.18 + k * 0.19;
        if (pen.facing(nd(az + 0.1, 0)) < 0.15) continue;
        const blade = w => [at(az, hi), at(az + 0.13 + w, (hi + lo) / 2 + 0.06), at(az + 0.1, (hi + lo) / 2 - 0.06), at(az + 0.22, lo), at(az + 0.1 - w, (hi + lo) / 2 - 0.02), at(az + 0.07 - w, (hi + lo) / 2 + 0.1)];
        pen.poly(blade(0.034), '#2e0e28', { line: 0 });
        pen.poly(blade(0.009), '#8e4c70', { line: 0 });
      }

      // ---------- boca dentada
      const A = 0.92, open = 0.16 + 0.5 * P.jaw, N = 12;
      const up = az => -0.44 + 0.06 * Math.cos(az / A * Math.PI), dn = az => up(az) - open * (1 - (az / A) ** 2) - 0.02;
      const clampN = n => { const k = pen.facing(n); return k >= 0 ? n : unit(sub3(n, sc3(pen.view, k))); };
      const surf = (az, el, k = 1.004) => { const n = clampN(nd(az, el)); return [C[0] + n[0] * R * k, C[1] + n[1] * R * k, C[2] + n[2] * R * k]; };
      const azs = [];
      for (let i = 0; i <= N; i++) azs.push(-A + 2 * A * i / N);
      if (azs.some(a => pen.facing(nd(a, up(a))) > 0.08)) {
        const rim = [...azs.map(a => XY(pen, surf(a, up(a)))), ...azs.slice().reverse().map(a => XY(pen, surf(a, dn(a))))];
        shape(pen, rim, '#38081a', { line: 1.3 });
        const tg = azs.slice(3, 10).map(a => XY(pen, surf(a, lerp(dn(a), up(a), 0.34), 1.006)));
        if (P.jaw > 0.3) shape(pen, [...azs.slice(3, 10).map(a => XY(pen, surf(a, dn(a), 1.006))), ...tg.reverse()], '#b83a5a', { line: 0 });
        for (const lower of [0, 1]) for (let i = 0; i < (lower ? 7 : 8); i++) {
          const a = -A * 0.82 + (lower ? 0.12 : 0) + i * (A * 1.64 / 7), n = nd(a, up(a));
          if (pen.facing(n) < -0.04) continue;
          const el = lower ? dn(a) : up(a), dir = lower ? 1 : -1, ln = (0.11 + 0.1 * P.jaw) * (i % 3 === 1 ? 1.25 : 0.9) * clamp((open - 0.05) * 4, 0.4, 1);
          shape(pen, [XY(pen, at(a - 0.085, el, 1.03)), XY(pen, at(a, el + dir * ln, 1.17)), XY(pen, at(a + 0.085, el, 1.03))], '#f8f0da', { line: 0.6 });
        }
      }
      // lábio de baixo (dá o queixo de perfil) e o de cima
      for (const [fn, th, tone, out] of [[dn, 0.046, shade(col, -0.02), 1.1], [up, 0.03, shade(col, -0.16), 1.06]]) {
        const Q = [];
        for (const a of azs) if (pen.facing(nd(a, fn(a))) > -0.12) Q.push(S(at(a, fn(a) + (fn === dn ? -0.05 : 0.045), lerp(out, 1, (a / A) ** 2)), th * (1 - 0.55 * (a / A) ** 2)));
        if (Q.length > 1) pen.blob([{ Q }], tone);
      }
      if (limbs.legL || limbs.legR) { // mordida arrancada embaixo
        const s = limbs.legL ? 1 : -1, hole = capPts(pen, C, R, nd(s * 0.85, -0.72), 0.55);
        if (hole) { shape(pen, hole, '#8e1c26', { line: 1.4 }); const in2 = capPts(pen, C, R, nd(s * 0.85, -0.78), 0.28); if (in2) shape(pen, in2, '#d8c0a8', { line: 0.6 }); }
      }

      // ---------- olho central
      const E = 0.6, gaze = unit([P.gx + 0.5 * pen.view[0], 0.14 + P.gy, 1]); // a íris vira um pouco para quem olha
      const white = capPts(pen, C, R, d0, E, 0.22);
      if (white) {
        if (limbs.head) shape(pen, white, '#8e1c26', { line: 1.6 });
        else if (P.closed) { // bem fechado: a pálpebra cobre tudo, um vinco só e as rugas nos cantos
          shape(pen, white, mix(col, '#c890c0', 0.14), { line: 1.4 });
          const az = [-0.5, -0.34, -0.17, 0, 0.17, 0.34, 0.5].filter(a => pen.facing(nd(a, 0)) > 0.05);
          const el = a => 0.04 + 0.2 * Math.cos(a * 2.6);
          if (az.length > 2) {
            path2(pen, az.map(a => XY(pen, at(a, el(a), 1.24))), INK, 0.03);
            path2(pen, az.slice(1, -1).map(a => XY(pen, at(a, el(a) + 0.2, 1.23))), shade(col, -0.35), 0.012);
            for (const a of [az[0], az[az.length - 1]]) for (const k of [-0.16, 0.16]) path2(pen, [XY(pen, at(a * 1.08, el(a) + k * 0.25, 1.18)), XY(pen, at(a * 1.42, el(a) + k, 1.08))], INK, 0.012);
          }
        } else {
          c.save();
          shape(pen, white, '#f4eedd', { line: 0 });
          c.beginPath(); trace(c, white); c.clip();
          const low = capPts(pen, C, R, unit([0.35, -0.65, 0.8]), 0.4, 0.13);
          if (low) shape(pen, low, 'rgba(150,100,130,0.35)', { line: 0 });
          if (det) for (const a of [0.5, 2.3, 3.7, 5.4]) path2(pen, [XY(pen, at(Math.cos(a) * 0.55, 0.14 + Math.sin(a) * 0.5, 1.02)), XY(pen, at(Math.cos(a + 0.25) * 0.34, 0.14 + Math.sin(a + 0.25) * 0.3, 1.1))], 'rgba(190,40,70,0.8)', 0.008);
          const ir = capPts(pen, C, R * 1.205, gaze, 0.25, 0.05);
          if (ir) {
            shape(pen, ir, shade(iris, -0.35), { line: 1 });
            const i2 = capPts(pen, C, R * 1.22, gaze, 0.175, 0.05); if (i2) shape(pen, i2, iris, { line: 0 });
            const i3 = capPts(pen, C, R * 1.225, unit(add3(gaze, [0, -0.06, 0])), 0.1, 0.05); if (i3) shape(pen, i3, mix(iris, '#f8ff90', 0.5), { line: 0 });
            const a = capPts(pen, C, R * 1.245, unit(add3(gaze, [0, 0.09, 0])), 0.055), b = capPts(pen, C, R * 1.245, unit(add3(gaze, [0, -0.09, 0])), 0.055);
            const m = capPts(pen, C, R * 1.245, gaze, 0.08);
            const pup = hull([...(a || []), ...(b || []), ...(m || [])]);
            if (pup.length > 2) shape(pen, pup, '#100810', { line: 0 });
            const hl = unit(add3(gaze, [-0.13 * pen.cos, 0.15, 0.13 * pen.sin]));
            pen.spot(add3(C, sc3(hl, R * 1.27)), hl, 0.033, '#ffffff', { min: 0.15 });
          }
          c.restore();
          c.beginPath(); trace(c, white); c.strokeStyle = INK; c.lineWidth = pen.lw * 2; c.stroke();
        }
        // pálpebras e a sobrancelha zangada
        const ridge = (fn, a0, a1, n, th, tone, out = 1.07) => {
          const Q = [];
          for (let i = 0; i <= n; i++) { const u = i / n, a = lerp(a0, a1, u), el = fn(a); if (pen.facing(nd(a, el)) > 0.02) Q.push(S(at(a, el, out), th * (0.55 + 0.45 * Math.sin(u * Math.PI)))); }
          if (Q.length > 1) pen.blob([{ Q }], tone);
        };
        if (!P.closed) {
          ridge(a => 0.14 - 0.54 * Math.cos(a / 0.64 * 1.45), -0.6, 0.6, 9, 0.028, shade(col, -0.04), 1.08);
          ridge(a => 0.15 + 0.56 * Math.cos(a / 0.64 * 1.3), -0.62, 0.62, 10, 0.038, col, 1.08);
        }
        ridge(a => 0.76 + 0.22 * a, -0.62, 0.62, 10, 0.05, shade(col, -0.22));
      }
    });

    // espinhaço nas costas (aparece em perfil)
    for (const [el, s] of [[0.72, 0.085], [0.3, 0.105], [-0.15, 0.09], [-0.6, 0.065]]) {
      const n = nd(Math.PI, el), b = at(Math.PI, el, 0.96), tip = add3(at(Math.PI, el, 1), sc3(n, s));
      pen.add(tip, () => pen.cone([b, add3(lerp3(b, tip, 0.55), [0, 0.02, 0]), add3(tip, [0, 0.05, 0])], 0.04, '#b8a48c', { n: 7 }), pen.facing(n) > 0 ? 0.02 : -0.02);
    }
  },
};

// ================================================================ mímico (baú)
const MX = 0.64, MZ = 0.4, MY0 = 0.05, MY1 = 0.6, MLH = 0.4, TILT = 0.15;
const GUM = '#6e1830', TOOTH = '#f6eed6';

function mimicPose(anim, t, ph, frame) {
  const P = { a: 0, hop: 0, dz: 0, sq: 1, rock: 0, tongue: 0, lick: 0, eyes: 0, arms: 0, armUp: 0, flat: 0, ground: 0 };
  if (anim === 'cr_idle') { // baú parado; respira de leve e, no meio do ciclo, espia pela fresta e lambe
    const peek = bell(t, 0.24, 0.56, 0.94);
    P.a = 0.4 * peek; P.eyes = peek; P.tongue = 0.85 * bell(t, 0.36, 0.62, 0.9); P.lick = Math.sin(ph * 3);
    P.sq = 1 + 0.045 * Math.sin(ph * 2); P.rock = 0.035 * Math.sin(ph);
  } else if (anim === 'cr_walk' || anim === 'cr_run') { // saltinhos
    const run = anim === 'cr_run', h = Math.abs(Math.sin(ph));
    P.hop = (run ? 0.22 : 0.15) * h; P.sq = 1 - 0.1 * (1 - h) ** 4 + 0.04 * h; P.a = (run ? 0.28 : 0.14) * h; P.rock = 0.07 * Math.sin(ph);
    P.tongue = run ? 0.3 + 0.2 * h : 0.2 * h; P.eyes = h; P.lick = Math.sin(ph * 2);
  } else if (anim === 'cr_attack') { // encolhe, escancara e dá o bote
    const wind = bell(t, 0, 0.2, 0.44), hit = bell(t, 0.2, 0.45, 1);
    P.sq = 1 - 0.16 * wind + 0.04 * hit; P.hop = 0.11 * hit; P.dz = 0.22 * hit - 0.07 * wind; P.a = 0.14 * wind + 1.08 * hit; P.tongue = hit; P.eyes = Math.max(wind, hit); P.lick = -0.4 * hit;
  } else if (anim === 'cr_attack2') { // dois pseudópodes saem das laterais e batem
    const wind = bell(t, 0, 0.28, 0.52), hit = bell(t, 0.28, 0.5, 1);
    P.arms = Math.max(wind, hit); P.armUp = wind / Math.max(1e-6, wind + hit); P.a = 0.62 * P.arms; P.eyes = P.arms; P.dz = 0.08 * hit; P.sq = 1 - 0.07 * hit + 0.05 * wind; P.tongue = 0.3 * hit;
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.dz = -0.15 * k; P.a = 0.55 * k; P.rock = -0.14 * k; P.sq = 1 - 0.07 * k; P.eyes = k; P.tongue = 0.5 * k; P.lick = k;
  } else if (anim === 'cr_death') {
    const k = smooth01(t / 0.55);
    if (t < 0.55) { P.a = 1.42 * k; P.sq = 1 - 0.24 * k; P.rock = 0.06 * k; P.tongue = 0.9 * k; P.eyes = 1 - k; P.ground = k; }
    else P.flat = 0.45 + 0.55 * smooth01((t - 0.55) / 0.45);
  } else if (anim === 'cr_dead') P.flat = 1;
  return P;
}

function mimicRemains(pen, col, metal, tongue, f, asym) {
  pen.add(0, () => {
    const g = 0.55 + 0.45 * f;
    shape(pen, splat(0, 0.56, 0.72 * g, 0.45 * g, 57, 18, 0.2), '#38202a', { round: true, line: 0.8 });
    const plank = (x, y, w, h, rot, tone, band) => {
      const ca = Math.cos(rot), sa = Math.sin(rot);
      const q = (u, v) => [x + u * ca - v * sa, -y + u * sa + v * ca];
      shape(pen, [q(-w / 2, -h / 2), q(w / 2 - 0.03, -h / 2), q(w / 2 + 0.025, -h / 6), q(w / 2 - 0.02, h / 8), q(w / 2 + 0.01, h / 2), q(-w / 2, h / 2), q(-w / 2 - 0.025, h / 6)], tone, { line: 1.1 });
      path2(pen, [q(-w / 2 + 0.03, 0), q(w / 2 - 0.05, -h * 0.1)], shade(tone, -0.4), 0.008);
      if (band) { shape(pen, [q(-w * 0.28, -h / 2), q(-w * 0.14, -h / 2), q(-w * 0.14, h / 2), q(-w * 0.28, h / 2)], metal, { line: 0.8 }); disc(pen, ...q(-w * 0.21, -h * 0.25), 0.012, 0.012, shade(metal, 0.4)); }
    };
    plank(-0.5 * g, 0.34, 0.4, 0.13, 0.55, shade(col, -0.08), true);
    plank(0.55 * g, 0.3, 0.36, 0.12, -0.75, col, false);
    plank(-0.56 * g, 0.68, 0.32, 0.11, -1.1, shade(col, 0.07), false);
    plank(0.5 * g, 0.78, 0.42, 0.12, 0.4, shade(col, -0.14), true);
    // fundo do baú de boca para cima
    const box = [[-0.34, -0.28], [0.34, -0.3], [0.38, -0.66], [-0.36, -0.68]];
    shape(pen, box, col, { line: 1.6 });
    shape(pen, [[-0.27, -0.34], [0.27, -0.355], [0.31, -0.61], [-0.29, -0.625]], '#2a0812', { line: 1 });
    for (let i = 0; i < 7; i++) { const x = -0.24 + i * 0.08; shape(pen, [[x - 0.035, -0.34], [x + 0.035, -0.343], [x, -0.43]], TOOTH, { line: 0.7 }); shape(pen, [[x - 0.035, -0.62], [x + 0.035, -0.622], [x + 0.008, -0.53]], TOOTH, { line: 0.7 }); }
    // tampa arrancada, caída adiante
    const lid = [[-0.38, -0.82], [0.34, -0.8], [0.33, -0.92], [0.2, -1.01], [-0.02, -1.045], [-0.26, -1.0], [-0.39, -0.91]];
    shape(pen, lid, shade(col, -0.04), { line: 1.4 });
    shape(pen, [[-0.32, -0.845], [0.29, -0.83], [0.26, -0.93], [-0.02, -0.985], [-0.3, -0.93]], GUM, { line: 0.8 });
    for (let i = 0; i < 6; i++) { const x = -0.25 + i * 0.095; shape(pen, [[x - 0.035, -0.845], [x + 0.035, -0.843], [x, -0.91]], TOOTH, { line: 0.6 }); }
    for (const s of [-1, 1]) shape(pen, [[s * 0.22 - 0.035, -0.81], [s * 0.22 + 0.035, -0.81], [s * 0.22 + 0.035, -1.02 + 0.02 * s], [s * 0.22 - 0.035, -1.02 - 0.02 * s]], metal, { line: 0.8 });
    // língua largada
    const T = [[0.02, -0.44], [0.16, -0.24], [-0.14, -0.18], [-0.05 - 0.2 * g, -0.08]];
    path2(pen, T, INK, 0.16, true); path2(pen, T, tongue, 0.128, true); path2(pen, T, shade(tongue, -0.35), 0.015, true);
    for (const [x, y] of [[0.3, 0.14], [0.4, 0.19], [0.36, 0.09], [-0.42, 0.14], [0.66, 0.55], [-0.68, 0.5]]) { disc(pen, x * g, -y, 0.04, 0.034, '#f0c030', 0.9); disc(pen, x * g - 0.008, -y - 0.008, 0.016, 0.012, '#fff0a0'); }
    // olhos apagados
    for (const x of [-0.1, 0.11]) { disc(pen, x, -0.49, 0.05, 0.042, '#8a7a50', 1); path2(pen, [[x - 0.035, -0.515], [x + 0.035, -0.465]], INK, 0.012); path2(pen, [[x - 0.035, -0.465], [x + 0.035, -0.515]], INK, 0.012); }
    if (asym.handle) { const p = [[0.62 * g, -0.56], [0.72 * g, -0.54], [0.73 * g, -0.46], [0.63 * g, -0.45]]; path2(pen, p, INK, 0.05); path2(pen, p, shade(metal, -0.1), 0.028); }
  });
}

export const mimic = {
  paint(pen, r, o) {
    const { t, ph, anim, det, asym, limbs } = o;
    const pal = o.data.ids[r.id]?.pal || {};
    const col = r.color || '#7a5233', metal = pal.metal || '#b08d3c', tongueC = pal.tongue || '#c0405a';
    const P = mimicPose(anim, t, ph, o.frame);
    if (P.flat) return mimicRemains(pen, col, metal, tongueC, P.flat, asym);
    const dMax = MX * Math.abs(pen.sin) + MZ * Math.abs(pen.cos);
    const M = p => [p[0], Math.max(0.004, p[1] + TILT * (dMax - pen.depth(p))), p[2]]; // vista um pouco de cima: aparece o tampo
    const wide = 1 / Math.sqrt(P.sq);
    const sag = x => (limbs.legL ? -0.17 * clamp(x / MX + 0.3, 0, 1) : 0) + (limbs.legR ? -0.17 * clamp(-x / MX + 0.3, 0, 1) : 0);
    const T = p => M([p[0] * wide + P.rock * p[1], p[1] * P.sq + P.hop + sag(p[0]) * clamp(p[1] * 3, 0, 1), p[2] * wide + P.dz]);
    const Q2 = p => XY(pen, T(p));
    const vis = n => pen.facing(n) + TILT * n[1] > 0.03;
    const deep = p => pen.depth(p) + TILT * p[1] * 1.0;
    const wood = (n, k = 0) => litTone(pen, shade(col, k), n);
    const iron = n => litTone(pen, metal, n, 0.4);
    const dome = (n, k) => mix(litTone(pen, shade(col, k), n, 0.3), n[1] > 0 ? '#fff0d8' : '#140a10', clamp(Math.abs(n[1] - 0.55) * (n[1] > 0.55 ? 0.62 : 0.42), 0, 0.3)); // a tampa escurece na borda e clareia no alto
    const cut = [limbs.armR ? 0.3 : 0, limbs.armL ? 0.3 : 0]; // quanto a tampa perdeu de cada ponta [-x, +x]
    const xl = -MX + cut[0], xr = MX - cut[1];
    const ca = Math.cos(P.a), sa = Math.sin(P.a);
    const L = (x, y, z) => { const dz = z + MZ, dy = y - MY1; return [x, MY1 + dz * sa + dy * ca, -MZ + dz * ca - dy * sa]; }; // ponto da tampa
    const LN = n => [n[0], n[2] * sa + n[1] * ca, n[2] * ca - n[1] * sa];
    const quad = (f, u0, u1, v0, v1) => [Q2(f(u0, v0)), Q2(f(u1, v0)), Q2(f(u1, v1)), Q2(f(u0, v1))];
    const rivet = (p, n) => { if (vis(n)) { const q = Q2(p); disc(pen, q[0], q[1], 0.017, 0.017, shade(metal, 0.45), 0.6); } };

    // ---------------------------------------------- caixa
    const FACES = [
      { n: [0, 0, 1], f: (u, v) => [lerp(-MX, MX, u), lerp(MY0, MY1, v), MZ], kind: 'front' },
      { n: [0, 0, -1], f: (u, v) => [lerp(MX, -MX, u), lerp(MY0, MY1, v), -MZ], kind: 'back' },
      { n: [1, 0, 0], f: (u, v) => [MX, lerp(MY0, MY1, v), lerp(MZ, -MZ, u)], kind: 'left' },
      { n: [-1, 0, 0], f: (u, v) => [-MX, lerp(MY0, MY1, v), lerp(-MZ, MZ, u)], kind: 'right' },
    ];
    const face = F => {
      const { n, f, kind } = F, base = wood(n, kind === 'back' ? -0.2 : 0);
      shape(pen, quad(f, 0, 1, 0, 1), base, { line: 1.6 });
      if (kind === 'front') for (let i = 0; i < 6; i++) { // tábuas em pé
        shape(pen, quad(f, i / 6, (i + 1) / 6, 0, 1), i % 2 ? shade(base, -0.13) : shade(base, 0.07), { line: 0.6, ink: shade(base, -0.55) });
        if (det) path2(pen, [Q2(f((i + 0.4) / 6, 0.12)), Q2(f((i + 0.55) / 6, 0.5)), Q2(f((i + 0.45) / 6, 0.88))], shade(base, -0.28), 0.008, true);
      } else for (let j = 0; j < (kind === 'back' ? 4 : 3); j++) { // tábuas deitadas
        const m = kind === 'back' ? 4 : 3;
        shape(pen, quad(f, 0, 1, j / m, (j + 1) / m), j % 2 ? shade(base, -0.11) : shade(base, 0.08), { line: 0.8, ink: shade(base, -0.6) });
        if (det) path2(pen, [Q2(f(0.08 + j * 0.07, (j + 0.45) / m)), Q2(f(0.45, (j + 0.62) / m)), Q2(f(0.86 - j * 0.05, (j + 0.5) / m))], shade(base, -0.3), 0.008, true);
      }
      const band = (u0, u1, v0 = 0, v1 = 1) => shape(pen, quad(f, u0, u1, v0, v1), iron(n), { line: 0.8 });
      if (kind === 'front') {
        band(0, 1, 0, 0.13); band(0.075, 0.175); band(0.825, 0.925);
        for (const u of [0.125, 0.875]) for (const v of [0.07, 0.4, 0.72, 0.93]) rivet(f(u, v), n);
        // fechadura
        shape(pen, [Q2(f(0.395, 1)), Q2(f(0.605, 1)), Q2(f(0.605, 0.56)), Q2(f(0.5, 0.4)), Q2(f(0.395, 0.56))], iron(n), { line: 1.2 });
        const k = Q2(f(0.5, 0.74)); disc(pen, k[0], k[1], 0.034, 0.034, INK); shape(pen, [Q2(f(0.485, 0.7)), Q2(f(0.515, 0.7)), Q2(f(0.53, 0.53)), Q2(f(0.47, 0.53))], INK, { line: 0 });
        for (const [u, v] of [[0.43, 0.9], [0.57, 0.9], [0.5, 0.48]]) rivet(f(u, v), n);
      } else if (kind === 'back') {
        band(0, 1, 0.86, 1);
        for (const [u0, u1] of [[0.14, 0.28], [0.72, 0.86]]) { // dobradiças longas
          shape(pen, [Q2(f(u0, 1.02)), Q2(f(u1, 1.02)), Q2(f(u1 - 0.02, 0.45)), Q2(f((u0 + u1) / 2, 0.2)), Q2(f(u0 + 0.02, 0.45))], iron(n), { line: 1.2 });
          for (const v of [0.9, 0.68, 0.45]) rivet(f((u0 + u1) / 2, v), n);
          shape(pen, quad(f, u0 - 0.025, u1 + 0.025, 0.94, 1.08), shade(iron(n), -0.25), { line: 1 });
        }
        path2(pen, [Q2(f(0.3, 0.08)), Q2(f(0.7, 0.8))], INK, 0.075); path2(pen, [Q2(f(0.3, 0.08)), Q2(f(0.7, 0.8))], shade(base, -0.28), 0.05);
      } else {
        band(0, 0.1); band(0.9, 1); band(0, 1, 0, 0.11);
        for (const u of [0.05, 0.95]) for (const v of [0.3, 0.62, 0.9]) rivet(f(u, v), n);
        if (kind === 'right' && asym.handle) { // ◆ alça só do lado direito
          shape(pen, quad(f, 0.28, 0.4, 0.6, 0.82), iron(n), { line: 0.8 }); shape(pen, quad(f, 0.6, 0.72, 0.6, 0.82), iron(n), { line: 0.8 });
          const H = [Q2(f(0.34, 0.7)), Q2(f(0.34, 0.2)), Q2(f(0.66, 0.2)), Q2(f(0.66, 0.7))];
          path2(pen, H, INK, 0.085, true); path2(pen, H, iron(n), 0.052, true);
        }
        if (kind === 'left' && asym.crack) { // ◆ tábua rachada e lascada
          const z = [f(0.18, 1), f(0.34, 0.72), f(0.26, 0.6), f(0.5, 0.45), f(0.44, 0.33), f(0.66, 0.14)].map(Q2);
          path2(pen, z, INK, 0.042); path2(pen, z, '#d8a868', 0.012);
          shape(pen, [Q2(f(0.34, 0.72)), Q2(f(0.55, 0.68)), Q2(f(0.5, 0.45))], '#2a0812', { line: 0.8 });
          shape(pen, [Q2(f(0.4, 0.67)), Q2(f(0.46, 0.66)), Q2(f(0.44, 0.56))], TOOTH, { line: 0.5 });
        }
      }
      if ((kind === 'left' && limbs.armL) || (kind === 'right' && limbs.armR)) {
        const pts = [[0.2, 0.9], [0.45, 1.02], [0.8, 0.88], [0.7, 0.55], [0.86, 0.3], [0.5, 0.34], [0.3, 0.22], [0.34, 0.55], [0.14, 0.66]].map(([u, v]) => Q2(f(u, v)));
        shape(pen, pts, '#8e1c2e', { line: 1.4 });
        shape(pen, [[0.34, 0.76], [0.6, 0.82], [0.62, 0.5], [0.45, 0.46]].map(([u, v]) => Q2(f(u, v))), '#c85064', { line: 0.6 });
      }
    };

    // ---------------------------------------------- tampa abaulada
    const K = 8, th = j => j / K * Math.PI, ly = j => MY1 + MLH * Math.sin(th(j)), lz = j => MZ * Math.cos(th(j));
    const drawLid = () => {
      if (limbs.head) return;
      const strips = [];
      for (let j = 0; j < K; j++) {
        const tm = (j + 0.5) / K * Math.PI;
        const n = LN(unit([0, Math.sin(tm) / MLH, Math.cos(tm) / MZ]));
        if (vis(n)) strips.push({ j, n, d: deep(L(0, (ly(j) + ly(j + 1)) / 2, (lz(j) + lz(j + 1)) / 2)) });
      }
      const under = LN([0, -1, 0]);
      const underFace = () => {
        if (!vis(under)) return;
        const inner = [L(xl, MY1, MZ), L(xr, MY1, MZ), L(xr, MY1, -MZ), L(xl, MY1, -MZ)].map(Q2);
        shape(pen, inner, shade(col, -0.3), { line: 1.6 });
        const gum = [L(xl + 0.06, MY1, MZ - 0.06), L(xr - 0.06, MY1, MZ - 0.06), L(xr - 0.06, MY1, -MZ + 0.05), L(xl + 0.06, MY1, -MZ + 0.05)].map(Q2);
        shape(pen, gum, GUM, { line: 0.8 });
        for (const u of [-0.55, -0.18, 0.18, 0.55]) path2(pen, [Q2(L(u * (xr - xl) / 2, MY1, MZ - 0.14)), Q2(L(u * (xr - xl) / 2 * 0.6, MY1, -MZ + 0.1))], '#a8304a', 0.028);
      };
      const ends = () => {
        for (const s of [-1, 1]) {
          const n = [s, 0, 0];
          if (!vis(n)) continue;
          const x = s < 0 ? xl : xr, arc = [];
          for (let j = 0; j <= K; j++) arc.push(Q2(L(x, ly(j), lz(j))));
          shape(pen, arc, wood(n, -0.06), { line: 1.6 });
          path2(pen, arc, iron(n), 0.034);
          path2(pen, [Q2(L(x, MY1, MZ)), Q2(L(x, MY1, -MZ))], iron(n), 0.045);
          path2(pen, [Q2(L(x, MY1 + 0.13, MZ * 0.82)), Q2(L(x, MY1 + 0.13, -MZ * 0.82))], wood(n, -0.45), 0.012);
          if (cut[s < 0 ? 0 : 1]) { const b = []; for (let j = 0; j <= 6; j++) b.push(Q2(L(x, MY1 + (j % 2 ? 0.06 : 0.24), lerp(MZ * 0.8, -MZ * 0.8, j / 6)))); shape(pen, b, '#8e1c2e', { line: 1 }); }
        }
      };
      underFace();
      strips.sort((a, b) => a.d - b.d);
      for (const { j, n } of strips) {
        const f = (u, v) => L(lerp(xl, xr, u), lerp(ly(j), ly(j + 1), v), lerp(lz(j), lz(j + 1), v));
        const tone = dome(n, j % 2 ? -0.08 : 0.03);
        shape(pen, quad(f, 0, 1, 0, 1), tone, { line: 0.7, ink: shade(tone, -0.55) });
        for (const [u0, u1] of j < K / 2 ? [[0.075, 0.175], [0.825, 0.925]] : [[0.14, 0.28], [0.72, 0.86]]) {
          const a = j < K / 2 ? u0 : 1 - u1, b = j < K / 2 ? u1 : 1 - u0;
          shape(pen, quad(f, a, b, 0, 1), iron(n), { line: 0.5, ink: shade(metal, -0.45) });
          if (j === 1 || j === 5) rivet(f((a + b) / 2, 0.5), n);
        }
        if (j === 0 || j === K - 1) shape(pen, quad(f, 0, 1, j === 0 ? 0 : 0.62, j === 0 ? 0.38 : 1), iron(n), { line: 0.8 });
      }
      const len = 0.15 * clamp(P.a * 3, 0.35, 1);
      const tooth = (x, z, dx, dz, l) => shape(pen, [Q2(L(x - dx, MY1, z - dz)), Q2(L(x, MY1 - l, z)), Q2(L(x + dx, MY1, z + dz))], TOOTH, { line: 0.7 });
      // dentes dos lados antes das pontas da tampa (a ponta de cá os cobre)
      if (P.a > 0.04) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) tooth(s < 0 ? xl + 0.03 : xr - 0.03, -MZ * 0.45 + i * 0.2, 0, 0.055, len * (i % 2 ? 0.8 : 1));
      ends();
      // dentes de cima, na borda da frente
      if (P.a > 0.04) {
        const nx = 9, wd = (xr - xl - 0.08) / nx;
        for (let i = 0; i < nx; i++) tooth(xl + 0.04 + wd * (i + 0.5), MZ - 0.01, wd * 0.46, 0, len * (i === 1 || i === nx - 2 ? 1.55 : i % 2 ? 0.8 : 1.05));
      }
    };

    // ---------------------------------------------- tudo do baú numa peça, na ordem certa
    const lidC = L(0, MY1 + MLH * 0.5, 0), topC = [0, MY1, 0];
    const lidFirst = P.a > 0.08 && pen.depth(lidC) < pen.depth(topC) - 0.05;
    pen.add(T([0, 0.4, 0]), () => {
      if (lidFirst) drawLid();
      for (const F of FACES) if (!vis(F.n)) shape(pen, quad(F.f, 0, 1, 0, 1), shade(col, -0.5), { line: 1 });
      for (const F of FACES) if (vis(F.n)) face(F);
      if (P.a > 0.02 || limbs.head) {
        const rim = [[-MX, MZ], [MX, MZ], [MX, -MZ], [-MX, -MZ]].map(([x, z]) => Q2([x, MY1, z]));
        shape(pen, rim, shade(col, 0.1), { line: 1.6 });
        shape(pen, [[-MX + 0.05, MZ - 0.05], [MX - 0.05, MZ - 0.05], [MX - 0.05, -MZ + 0.05], [-MX + 0.05, -MZ + 0.05]].map(([x, z]) => Q2([x, MY1, z])), GUM, { line: 0.9 });
        shape(pen, [[-MX + 0.16, MZ - 0.16], [MX - 0.16, MZ - 0.16], [MX - 0.12, -MZ + 0.1], [-MX + 0.12, -MZ + 0.1]].map(([x, z]) => Q2([x, MY1, z])), '#200610', { line: 0, round: true });
        // olhos lá dentro
        const open = clamp(P.a * 3.2, 0, 1);
        if (P.eyes > 0.15 && !limbs.head) for (const s of [-1, 1]) {
          const p = [s * 0.21 + 0.03 * Math.sin(ph), MY1 + 0.095 * open, -0.06];
          if (pen.facing([0, 0, 1]) < -0.2 && pen.depth(lidC) > 0) continue;
          const q = Q2(p), h = 0.066 * open * (s > 0 ? 1 : 0.82);
          disc(pen, q[0], q[1], 0.082, h + 0.016, INK); disc(pen, q[0], q[1], 0.064, h, '#f4c828'); disc(pen, q[0], q[1], 0.016, h * 0.92, INK); disc(pen, q[0] - 0.026, q[1] - h * 0.4, 0.013, 0.012, '#fff8d0');
          path2(pen, [[q[0] - s * 0.09, q[1] - h - 0.042], [q[0] + s * 0.07, q[1] - h - 0.004]], shade(col, -0.45), 0.03);
        }
        // dentes de baixo
        const len = 0.14 * (limbs.head ? 1 : clamp(P.a * 3, 0.35, 1));
        const tooth = (x, z, dx, dz, l) => shape(pen, [Q2([x - dx, MY1, z - dz]), Q2([x, MY1 + l, z]), Q2([x + dx, MY1, z + dz])], TOOTH, { line: 0.7 });
        for (let i = 0; i < 7; i++) tooth(-MX + 0.12 + i * 0.175, -MZ + 0.035, 0.05, 0, len * 0.75);
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) tooth(s * (MX - 0.02), -MZ * 0.55 + i * 0.2, 0, 0.055, len * (i % 2 ? 0.75 : 1));
        for (let i = 0; i < 9; i++) tooth(-MX + 0.1 + i * 0.135, MZ - 0.015, 0.058, 0, len * (i === 2 || i === 6 ? 1.5 : i % 2 ? 0.75 : 1));
      }
      if (limbs.head) for (const s of [-1, 1]) shape(pen, [[s * 0.5, MY1, -MZ], [s * 0.46, MY1 + 0.24, -MZ], [s * 0.36, MY1 + 0.1, -MZ], [s * 0.26, MY1 + 0.18, -MZ], [s * 0.2, MY1, -MZ]].map(Q2), shade(col, -0.1), { line: 1.2 });
      if (!lidFirst) drawLid();
    });

    // ---------------------------------------------- pés de ferro (e o sumiço de um lado)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      if ((sx > 0 && limbs.legL) || (sx < 0 && limbs.legR)) continue;
      const p = T([sx * (MX - 0.07), 0.038, sz * (MZ - 0.06)]);
      pen.add(p, () => pen.chain([S(p, 0.078, 0.042, 0.072)], shade(metal, -0.18), { rim: 0 }), pen.facing([sx * 0.5, 0, sz]) > 0.2 ? 0.24 : -0.45);
    }
    // ---------------------------------------------- língua (sai pela fresta: só levanta o quanto a tampa deixa)
    if (P.tongue > 0.05 && !limbs.head) {
      const e = P.tongue, sw = 0.07 * P.lick, g = P.ground, gap = clamp(P.a * 0.55, 0.01, 0.11), fat = clamp(0.45 + P.a * 2.2, 0.45, 1);
      const pts = [
        [0, MY1 - 0.03, -0.02],
        [sw * 0.3, MY1 + gap, MZ * 0.72],
        [sw, MY1 + gap * 0.2 - 0.05, MZ + 0.14 * e],
        [sw * 1.7, lerp(MY1 - 0.08 - 0.22 * e, 0.07, g), MZ + 0.22 * e],
        [sw * 2.8 + 0.09 * e, lerp(MY1 - 0.1 - 0.3 * e + 0.12 * Math.max(0, P.lick), 0.06, g), MZ + 0.36 * e],
      ].map(T);
      const W = [0.12, 0.135, 0.13, 0.1, 0.05];
      const Qs = spline(pts.map((p, i) => [...p, W[i], 0.042 * fat, W[i]]), 18);
      for (const q of Qs) q[1] = Math.max(0.045, q[1]); // largada no chão, não atravessa
      pen.add(pts[2], () => {
        pen.blob([{ Q: Qs }], tongueC, { gloss: 0.5 });
        pen.stroke(Qs.slice(3, 16).map(q => [q[0], q[1] + 0.02, q[2]]), shade(tongueC, -0.3), 0.012);
      }, pen.facing([0, 0, 1]) > -0.15 ? 0.3 : -0.3);
    }
    // ---------------------------------------------- pseudópodes
    if (P.arms > 0.04) for (const s of [1, -1]) {
      if (s > 0 ? limbs.armL : limbs.armR) continue;
      const sh = [s * MX * 0.94, 0.36, 0.08];
      const goal = lerp3([s * 0.3, 0.3, 0.92], [s * 0.86, 1.34, 0.12], P.armUp);
      const hand = lerp3(sh, goal, P.arms), mid = add3(lerp3(sh, hand, 0.5), [s * 0.3 * P.arms, 0.14 * P.arms, 0]);
      const Qa = spline([T(sh), T(mid), T(hand)].map((p, i) => [...p, [0.11, 0.065, 0.09][i], [0.11, 0.065, 0.09][i], [0.11, 0.065, 0.09][i]]), 14);
      pen.add(T(hand), () => {
        pen.blob([{ Q: Qa }], '#7a3a52', { gloss: 0.6 });
        const dir = unit(sub3(hand, mid));
        for (const k of [-1, 0, 1]) {
          const b = add3(hand, [k * 0.07, 0, -Math.abs(k) * 0.02]), tip = add3(add3(b, sc3(dir, 0.17)), [k * 0.03, 0, 0]);
          pen.cone([T(b), T(lerp3(b, tip, 0.55)), T(add3(tip, [0, -0.03, 0]))], 0.04, TOOTH, { n: 6 });
        }
        for (const u of [4, 7, 10]) pen.spot(add3([Qa[u][0], Qa[u][1], Qa[u][2]], sc3(pen.view, Qa[u][3] * 0.6)), pen.view, 0.026, '#c87090', { min: -1 });
      }, 0.04);
    }
  },
};

// ================================================================ cubo gelatinoso
const CX = 0.5, CZ = 0.47, CH = 0.97, SE = 9;

function cubePose(anim, t, ph) {
  const P = { sq: 1, spread: 1, lean: 0, dz: 0, pod: 0, podUp: 0, maw: 0.45, jig: 0, flat: 0 };
  if (anim === 'cr_idle') { P.sq = 1 + 0.028 * Math.sin(ph); P.spread = 1 - 0.016 * Math.sin(ph); P.lean = 0.035 * Math.sin(ph); P.maw = 0.45 + 0.25 * Math.sin(ph); }
  else if (anim === 'cr_walk' || anim === 'cr_run') {
    const k = anim === 'cr_run' ? 1.6 : 1;
    P.lean = 0.1 * k * Math.sin(ph); P.sq = 1 - 0.055 * Math.sin(ph * 2); P.spread = 1 + 0.035 * Math.sin(ph * 2); P.maw = 0.5 + 0.2 * Math.sin(ph * 2);
  } else if (anim === 'cr_attack') { // pseudópode sai da face da frente e estala para baixo
    const wind = bell(t, 0, 0.22, 0.46), hit = bell(t, 0.22, 0.45, 1);
    P.pod = Math.max(wind * 0.8, hit); P.podUp = wind / Math.max(1e-6, wind + hit); P.lean = 0.14 * hit - 0.09 * wind; P.maw = 0.45 + 0.35 * hit;
  } else if (anim === 'cr_attack2') { // ergue-se e engole
    const wind = bell(t, 0, 0.28, 0.52), hit = bell(t, 0.28, 0.5, 1);
    P.sq = 1 + 0.16 * wind - 0.14 * hit; P.spread = 1 - 0.07 * wind + 0.13 * hit; P.lean = 0.24 * hit - 0.12 * wind; P.dz = 0.2 * hit; P.maw = 0.45 + 0.75 * Math.max(wind * 0.5, hit);
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.lean = -0.18 * k; P.sq = 1 - 0.13 * k; P.spread = 1 + 0.09 * k; P.jig = 0.07 * k * Math.sin(t * 19); P.maw = 0.45 + 0.5 * k;
  } else if (anim === 'cr_death') {
    const k = smooth01(t / 0.6);
    if (t < 0.6) { P.sq = 1 - 0.55 * k; P.spread = 1 + 0.34 * k; P.maw = 0.45 * (1 - k); P.jig = 0.04 * k * Math.sin(t * 17); P.lean = 0.05 * k; }
    else P.flat = 0.45 + 0.55 * smooth01((t - 0.6) / 0.4);
  } else if (anim === 'cr_dead') P.flat = 1;
  return P;
}

const BONE = '#ecdfae', STEEL = '#c3ccd8';
/** Objetos engolidos, em 2D de tela (usado também na poça). */
function skull2D(pen, x, y, s, col, front = 1, turn = 0) {
  const dark = '#16281f';
  shape(pen, [[x - 0.1 * s, y], [x - 0.085 * s, y - 0.085 * s], [x, y - 0.115 * s], [x + 0.085 * s, y - 0.085 * s], [x + 0.1 * s, y], [x + 0.062 * s, y + 0.04 * s], [x + 0.055 * s, y + 0.095 * s], [x - 0.055 * s, y + 0.095 * s], [x - 0.062 * s, y + 0.04 * s]], col, { line: 1.1, ink: dark, round: true });
  if (front < 0.1) { path2(pen, [[x, y - 0.1 * s], [x + 0.014 * s, y - 0.04 * s], [x - 0.012 * s, y + 0.01 * s]], dark, 0.008); return; }
  for (const k of [-1, 1]) {
    const ex = x + (k * 0.042 * front + turn * 0.055) * s;
    if (Math.abs(ex - x) > 0.09 * s) continue;
    disc(pen, ex, y - 0.012 * s, 0.031 * s * clamp(front, 0.35, 1), 0.033 * s, dark);
  }
  if (front > 0.3) {
    const nx = x + turn * 0.06 * s;
    shape(pen, [[nx - 0.015 * s, y + 0.038 * s], [nx, y + 0.012 * s], [nx + 0.015 * s, y + 0.038 * s]], dark, { line: 0 });
    for (let i = -2; i <= 2; i++) path2(pen, [[nx + i * 0.019 * s, y + 0.062 * s], [nx + i * 0.019 * s, y + 0.09 * s]], dark, 0.006);
  }
}
function boneLine(pen, a, b, w, col, ink = '#16281f') {
  path2(pen, [a, b], ink, w + 0.018); path2(pen, [a, b], col, w);
  for (const p of [a, b]) disc(pen, p[0], p[1], w * 0.85, w * 0.85, col, 0.7, 0, ink);
}

function cubeRemains(pen, col, f, asym) {
  pen.add(0, () => {
    const g = 0.55 + 0.45 * f;
    shape(pen, splat(0, 0.54, 0.72 * g, 0.48 * g, 23, 24, 0.12), mix(col, '#0e3428', 0.25), { round: true, line: 1.6, ink: shade(col, -0.65) });
    shape(pen, splat(-0.02, 0.53, 0.56 * g, 0.39 * g, 41, 18, 0.16), col, { round: true, line: 0 });
    shape(pen, splat(-0.14, 0.66, 0.24 * g, 0.15 * g, 7, 12, 0.2), mix(col, '#ffffff', 0.25), { round: true, line: 0 });
    const c = mix(BONE, col, 0.18);
    boneLine(pen, [-0.02, -0.66], [0.03, -0.34], 0.03, c);
    for (let i = 0; i < 4; i++) for (const k of [-1, 1]) { const y = -0.6 + i * 0.065; path2(pen, [[0, y], [k * 0.15, y - 0.02], [k * 0.14, y + 0.05]], '#16281f', 0.036, true); path2(pen, [[0, y], [k * 0.15, y - 0.02], [k * 0.14, y + 0.05]], c, 0.018, true); }
    skull2D(pen, 0.1, -0.79, 1.15, c, 0.9, 0.3);
    boneLine(pen, [-0.14, -0.68], [-0.4 * g, -0.52], 0.028, c); boneLine(pen, [-0.4 * g, -0.52], [-0.46 * g, -0.34], 0.024, c);
    boneLine(pen, [-0.05, -0.32], [-0.22, -0.16], 0.032, c); boneLine(pen, [0.08, -0.33], [0.3, -0.22], 0.032, c);
    const sc = mix(STEEL, col, 0.16);
    shape(pen, [[0.2, -0.56], [0.55 * g + 0.04, -0.76], [0.58 * g + 0.08, -0.72], [0.23, -0.52]], sc, { line: 1.2 });
    boneLine(pen, [0.15, -0.58], [0.28, -0.46], 0.03, '#c89a38'); boneLine(pen, [0.21, -0.52], [0.13, -0.47], 0.032, '#6a4020');
    if (asym.shield) {
      disc(pen, 0.4 * g, -0.34, 0.17, 0.13, '#8a2a24', 1.8, 0.3);
      disc(pen, 0.4 * g, -0.34, 0.12, 0.092, '#b03a2c', 0.8, 0.3);
      path2(pen, [[0.4 * g - 0.11, -0.375], [0.4 * g + 0.11, -0.305]], '#e0c060', 0.028);
      disc(pen, 0.4 * g, -0.34, 0.04, 0.032, STEEL, 1);
    }
    for (const [x, y, s] of [[-0.46, 0.76, 0.04], [-0.3, 0.24, 0.026], [0.34, 0.88, 0.032], [0.55, 0.52, 0.022], [-0.56, 0.5, 0.02]]) {
      disc(pen, x * g, -y, s, s * 0.8, mix(col, '#ffffff', 0.35), 0.8, 0, shade(col, -0.5));
      disc(pen, x * g - s * 0.3, -y - s * 0.3, s * 0.3, s * 0.25, '#ffffff');
    }
  });
}

export const cube = {
  paint(pen, r, o) {
    const { t, ph, anim, det, asym, limbs } = o;
    const col = r.color || '#5ac8a0';
    const P = cubePose(anim, t, ph);
    if (P.flat) return cubeRemains(pen, col, P.flat, asym);
    const c = pen.ctx;
    const pw = SE / (SE - 1), dMax = ((CX * Math.abs(pen.sin)) ** pw + (CZ * Math.abs(pen.cos)) ** pw) ** (1 / pw); // o canto redondo de cá toca o chão
    const M = p => [p[0], Math.max(0.008, p[1] + TILT * (dMax - pen.depth(p)) - 0.026), p[2]];
    const shapeP = (x, y, z, wob = 1) => { // ponto do corpo → deformado (ondula, escorre, perde pedaço)
      const yn = y / CH;
      let px = x, py = y, pz = z;
      const rim = clamp((yn - 0.55) / 0.45, 0, 1);
      py += wob * rim * 0.036 * (Math.sin(ph + x * 7 + z * 5) - Math.sin(x * 7 + z * 5) * 0.4);
      px += wob * 0.022 * Math.sin(ph + yn * 6.5) * (x / CX);
      pz += wob * 0.022 * Math.sin(ph + yn * 5.5 + 2) * (z / CZ);
      const skirt = 1 + 0.085 * (1 - yn) ** 3;
      px *= skirt * P.spread; pz *= skirt * P.spread; py *= P.sq;
      if (limbs.armL) { const k = clamp(x / CX * 1.5 - 0.3, 0, 1) * clamp(yn * 2 - 0.7, 0, 1); py -= 0.38 * k; px -= 0.16 * k; }
      if (limbs.armR) { const k = clamp(-x / CX * 1.5 - 0.3, 0, 1) * clamp(yn * 2 - 0.7, 0, 1); py -= 0.38 * k; px += 0.16 * k; }
      if (limbs.legL) { const k = clamp(x / CX + 0.2, 0, 1); py *= 1 - 0.3 * k; px *= 1 + 0.16 * k * (1 - yn); }
      if (limbs.legR) { const k = clamp(-x / CX + 0.2, 0, 1); py *= 1 - 0.3 * k; px *= 1 + 0.16 * k * (1 - yn); }
      if (limbs.head) py -= 0.36 * rim * Math.exp(-(x * x + z * z) / 0.09);
      px += P.jig * Math.sin(yn * 9); pz += P.lean * yn + P.dz;
      return M([px, py, pz]);
    };
    const onBox = (qx, qy, qz) => { const n = (Math.abs(qx) ** SE + Math.abs(qy) ** SE + Math.abs(qz) ** SE) ** (1 / SE) || 1; return shapeP(qx / n * CX, CH / 2 + qy / n * CH / 2, qz / n * CZ); };
    const vis = n => pen.facing(n) + TILT * n[1] > 0.03;
    const FACES = [
      { n: [0, 0, 1], q: (u, v) => [u, v, 1] }, { n: [0, 0, -1], q: (u, v) => [-u, v, -1] },
      { n: [1, 0, 0], q: (u, v) => [1, v, -u] }, { n: [-1, 0, 0], q: (u, v) => [-1, v, u] },
      { n: [0, 1, 0], q: (u, v) => [u, 1, -v] }, { n: [0, -1, 0], q: (u, v) => [u, -1, v] },
    ];
    const N = 8;
    const outline = F => {
      const pts = [];
      for (const [u, v, du, dv] of [[-1, -1, 1, 0], [1, -1, 0, 1], [1, 1, -1, 0], [-1, 1, 0, -1]]) for (let i = 0; i < N; i++) pts.push(XY(pen, onBox(...F.q(u + du * i / N * 2, v + dv * i / N * 2))));
      return pts;
    };
    const lines = FACES.map(outline);
    const sil = hull(lines.flat());
    const dark = shade(col, -0.62);

    // rastro de gosma atrás (marca as costas)
    const trail = M([0, 0.035, -CZ - 0.2 + P.dz]);
    pen.add(trail, () => {
      const q = [[-0.3, -CZ + 0.05], [-0.34, -CZ - 0.14], [-0.14, -CZ - 0.2], [-0.19, -CZ - 0.34], [-0.02, -CZ - 0.38], [0.04, -CZ - 0.22], [0.2, -CZ - 0.27], [0.33, -CZ - 0.14], [0.31, -CZ + 0.05]].map(([x, z]) => XY(pen, M([x * P.spread, 0.025, z + P.dz])));
      shape(pen, q, mix(col, '#0e3428', 0.15), { round: true, line: 1.4, ink: dark });
      for (const [x, z, s] of [[-0.12, -CZ - 0.28, 0.034], [0.2, -CZ - 0.16, 0.026]]) { const p = XY(pen, M([x, 0.035, z + P.dz])); disc(pen, p[0], p[1], s, s * 0.6, mix(col, '#ffffff', 0.45)); }
    }, -0.3);

    pen.add([0, 0, P.dz], () => {
      // corpo opaco (a gosma é desenhada como vidro: fundo, interior, objetos e um véu por cima)
      shape(pen, sil, mix(col, '#0e3a2a', 0.22), { line: 2.2, ink: dark });
      FACES.forEach((F, i) => {
        if (vis(F.n)) return;
        shape(pen, lines[i], F.n[1] < 0 ? mix(col, '#e8fff0', 0.16) : mix(col, '#0e3a2a', F.n[0] * pen.screenX(F.n) > 0 ? 0.36 : 0.12), { line: 1, ink: rgba('#d8fff0', 0.55) });
      });

      // ------------------------------------------ o que foi engolido
      const items = [];
      const bob = i => 0.035 * Math.sin(ph + i * 1.9);
      const In = (x, y, z) => shapeP(x, y, z, 0.3);
      const at = (x, y, z) => XY(pen, In(x, y, z));
      const tint = (base, p) => mix(base, col, clamp(0.08 + 0.34 * (dMax - pen.depth(p)) / (2 * dMax), 0, 0.42));
      const add = (p, fn) => items.push({ d: pen.depth(p), fn });
      { // esqueleto (olhando para a frente)
        const x = -0.09, z = 0.1, y = 0.02 + bob(0), sp = [x, 0.42 + y, z - 0.06];
        add(sp, () => {
          const bc = tint(BONE, sp);
          boneLine(pen, at(x, 0.2 + y, z - 0.07), at(x + 0.01, 0.56 + y, z - 0.08), 0.026, bc);
          for (let i = 0; i < 4; i++) for (const k of [-1, 1]) {
            const yy = 0.53 - i * 0.063 + y, pts = [at(x, yy, z - 0.07), at(x + k * 0.15, yy - 0.02, z), at(x + k * 0.055, yy - 0.05, z + 0.08)];
            path2(pen, pts, '#16281f', 0.031, true); path2(pen, pts, bc, 0.016, true);
          }
          boneLine(pen, at(x - 0.11, 0.2 + y, z - 0.05), at(x + 0.11, 0.2 + y, z - 0.05), 0.04, bc);
          boneLine(pen, at(x - 0.08, 0.18 + y, z - 0.04), at(x - 0.17, 0.07 + y, z + 0.07), 0.028, bc);
          boneLine(pen, at(x + 0.08, 0.18 + y, z - 0.04), at(x + 0.1, 0.06 + y, z + 0.14), 0.028, bc);
        });
        const arm = [x - 0.16, 0.45 + y, z];
        add(arm, () => { const bc = tint(BONE, arm); boneLine(pen, at(x - 0.11, 0.56 + y, z - 0.05), at(x - 0.25, 0.44 + y, z + 0.03), 0.026, bc); boneLine(pen, at(x - 0.25, 0.44 + y, z + 0.03), at(x - 0.2, 0.62 + y, z + 0.17), 0.022, bc); });
        const hd = In(x + 0.02, 0.69 + y * 1.4, z);
        if (!limbs.head) add(hd, () => { const q = XY(pen, hd); skull2D(pen, q[0], q[1], 1.25, tint(BONE, hd), pen.facing([0, 0, 1]), pen.screenX([0, 0, 1])); });
      }
      { // espada cravada em diagonal
        const y = bob(1), a = [0.3, 0.14 + y, 0.16], b = [0.08, 0.78 + y, -0.14];
        add(lerp3(a, b, 0.4), () => {
          const sc = tint(STEEL, lerp3(a, b, 0.4)), A = at(...a), B = at(...b), H = at(...lerp3(a, b, 0.72));
          const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * 0.035, ny = dx / l * 0.035;
          shape(pen, [[A[0], A[1]], [lerp(A[0], B[0], 0.12) + nx, lerp(A[1], B[1], 0.12) + ny], [H[0] + nx, H[1] + ny], [H[0] - nx, H[1] - ny], [lerp(A[0], B[0], 0.12) - nx, lerp(A[1], B[1], 0.12) - ny]], sc, { line: 1.1, ink: '#16281f' });
          path2(pen, [A, H], mix(sc, '#ffffff', 0.55), 0.01);
          boneLine(pen, [H[0] + nx * 3.2, H[1] + ny * 3.2], [H[0] - nx * 3.2, H[1] - ny * 3.2], 0.028, tint('#c89a38', b));
          boneLine(pen, H, B, 0.03, tint('#6a4020', b));
          disc(pen, B[0], B[1], 0.034, 0.034, tint('#c89a38', b), 1);
        });
      }
      if (asym.shield) { // ◆ escudo encostado do lado esquerdo
        const y = bob(2), cx = 0.3, cy = 0.45 + y, cz = -0.08;
        add([cx, cy, cz], () => {
          const n = unit([1, 0, 0.45]), u = unit([-0.45, 0, 1]);
          const ring = (k, th) => Array.from({ length: 18 }, (_, i) => { const a = i / 18 * TAU; return at(cx + u[0] * Math.cos(a) * 0.19 * k + n[0] * th, cy + Math.sin(a) * 0.21 * k, cz + u[2] * Math.cos(a) * 0.19 * k + n[2] * th); });
          const wood = tint('#8a2a24', [cx, cy, cz]);
          shape(pen, hull([...ring(1, -0.025), ...ring(1, 0.025)]), tint(STEEL, [cx, cy, cz]), { line: 1.2, ink: '#16281f' });
          const side = pen.facing(n) >= 0 ? 0.035 : -0.035;
          shape(pen, ring(0.8, side), pen.facing(n) >= 0 ? wood : tint('#7a5a34', [cx, cy, cz]), { line: 0.9, ink: '#16281f' });
          if (pen.facing(n) >= 0) { path2(pen, [at(cx + 0.04, cy - 0.17, cz), at(cx + 0.04, cy + 0.17, cz)], tint('#e0c060', [cx, cy, cz]), 0.028); const b = at(cx + n[0] * 0.05, cy, cz + n[2] * 0.05); disc(pen, b[0], b[1], 0.038, 0.038, tint(STEEL, [cx, cy, cz]), 1); }
        });
      }
      [[-0.28, 0.12, -0.24], [-0.19, 0.09, -0.3], [-0.32, 0.075, -0.13], [0.16, 0.1, 0.27]].forEach((p, i) => {
        const pp = [p[0], p[1] + bob(3 + i) * 0.5, p[2]];
        add(pp, () => { const q = at(...pp); disc(pen, q[0], q[1], 0.05, 0.034 + 0.016 * Math.abs(Math.sin(ph + i * 2)), tint('#f0c030', pp), 1, 0, '#16281f'); disc(pen, q[0] - 0.012, q[1] - 0.01, 0.015, 0.012, tint('#fff0a0', pp)); });
      });
      items.sort((a, b) => a.d - b.d);
      for (const it of items) it.fn();

      // ------------------------------------------ véu, bolhas, boca de engolir, arestas e brilhos
      c.save(); c.beginPath(); trace(c, sil); c.clip();
      FACES.forEach((F, i) => {
        if (!vis(F.n)) return;
        const lit = clamp(-pen.screenX(F.n) * 0.8 + F.n[1], -1, 1);
        c.beginPath(); trace(c, lines[i]); c.fillStyle = rgba(F.n[1] > 0 ? mix(col, '#e8fff0', 0.45) : lit > 0.1 ? mix(col, '#d8ffe8', 0.3) : mix(col, '#0e3a2a', clamp(0.15 - lit * 0.3, 0, 0.5)), F.n[1] > 0 ? 0.42 : 0.2); c.fill();
      });
      const R = seeded(83);
      for (let i = 0; i < (det ? 13 : 7); i++) {
        const x = (R() - 0.5) * 0.8, z = (R() - 0.5) * 0.74, sp = (R() + t * 1) % 1, s = 0.011 + 0.022 * R();
        const q = XY(pen, shapeP(x, 0.08 + sp * 0.78, z, 0.4));
        c.beginPath(); c.arc(q[0], q[1], s, 0, TAU); c.strokeStyle = rgba('#eafff6', 0.85); c.lineWidth = Math.max(0.007, pen.px); c.stroke();
        disc(pen, q[0] - s * 0.34, q[1] - s * 0.34, s * 0.28, s * 0.28, '#ffffff');
      }
      c.restore();
      if (vis([0, 0, 1])) { // a face que engole: uma cova mole na gosma, mais funda quando ataca
        const w = 0.2 + 0.1 * P.maw, h = 0.025 + 0.13 * P.maw, pts = [], low = [];
        for (let i = 0; i < 20; i++) {
          const a = i / 20 * TAU, wv = 1 + 0.16 * Math.sin(a * 3 + ph), x = Math.cos(a) * w * wv, y = 0.25 + Math.sin(a) * h * wv * (Math.sin(a) > 0 ? 0.7 : 1);
          pts.push(XY(pen, shapeP(x, y, CZ, 0.5)));
          if (i >= 10 && i <= 19) low.push(XY(pen, shapeP(x * 1.14, y - 0.028, CZ * 1.01, 0.5)));
        }
        shape(pen, pts, rgba(shade(col, -0.62), clamp(0.3 + P.maw * 0.5, 0.3, 0.9)), { round: true, line: 0 });
        path2(pen, low, rgba('#eafff6', 0.9), 0.022);
        if (P.maw > 0.55) for (const k of [-0.5, 0.05, 0.48]) { const x = k * w, top = XY(pen, shapeP(x, 0.25 + h * 0.6, CZ, 0.5)), dr = XY(pen, shapeP(x + 0.012 * Math.sin(ph + k * 9), 0.25 - h * 0.45, CZ, 0.5)); path2(pen, [top, dr], mix(col, '#d8ffe8', 0.45), 0.018); disc(pen, dr[0], dr[1], 0.016, 0.02, mix(col, '#d8ffe8', 0.55)); }
      }
      // arestas
      FACES.forEach((F, i) => {
        if (!vis(F.n)) return;
        c.beginPath(); trace(c, lines[i]); c.strokeStyle = rgba('#d8fff0', F.n[1] > 0 ? 0.95 : 0.6); c.lineWidth = Math.max(0.016, pen.px); c.stroke();
      });
      FACES.forEach((F, i) => { // reflexos nas faces iluminadas
        if (!vis(F.n) || F.n[1] || pen.screenX(F.n) > 0.3 || pen.facing(F.n) < 0.45) return;
        for (const [u, v0, v1, w] of [[-0.74, -0.1, 0.72, 0.042], [-0.56, 0.38, 0.7, 0.022]]) {
          const pts = []; for (let k = 0; k <= 4; k++) pts.push(XY(pen, onBox(...F.q(u, lerp(v0, v1, k / 4)))));
          path2(pen, pts, rgba('#ffffff', 0.72), w);
        }
      });
      c.beginPath(); trace(c, sil); c.strokeStyle = dark; c.lineWidth = pen.lw * 2.8; c.stroke();
      // gotas escorrendo por fora
      for (const [x, z, k] of [[CX * 0.8, CZ, 0], [-CX, CZ * 0.3, 1], [CX, -CZ * 0.5, 2], [-CX * 0.4, -CZ, 3]]) {
        const n = k === 1 ? [-1, 0, 0] : k === 2 ? [1, 0, 0] : k === 3 ? [0, 0, -1] : [0, 0, 1];
        if (!vis(n)) continue;
        const fall = (t + k * 0.27) % 1, a = XY(pen, shapeP(x, 0.9, z)), b = XY(pen, shapeP(x, 0.9 - 0.18 - 0.3 * fall, z));
        path2(pen, [a, b], mix(col, '#d8ffe8', 0.5), 0.026); disc(pen, b[0], b[1], 0.025, 0.031, mix(col, '#d8ffe8', 0.5), 0.7, 0, dark);
      }
    });

    // ---------------------------------------------- pseudópode (nasce largo da face e afina; dedos moles na ponta)
    if (P.pod > 0.04) {
      const root = [0, 0.52, CZ - 0.12], goal = lerp3([0.04, 0.2, CZ + 0.46], [0, 1.16, CZ + 0.06], P.podUp);
      const tip = lerp3(root, goal, P.pod), mid = add3(lerp3(root, tip, 0.5), [0, 0.18 * P.pod, 0]);
      const at = p => M([p[0], p[1], p[2] + P.dz + P.lean * clamp(p[1], 0, 1)]);
      const pts = [root, mid, tip].map(at), W = [0.24, 0.095, 0.12];
      const Q = spline(pts.map((p, i) => [...p, W[i], W[i] * 0.85, W[i]]), 16);
      const gel = mix(col, '#0e3a2a', 0.06);
      pen.add(pts[2], () => {
        const chains = [{ Q }];
        for (const k of [-1, 0, 1]) chains.push({ Q: spline([S(at(tip), 0.07), S(at(add3(tip, [k * 0.11, -0.03 - Math.abs(k) * 0.02, 0.06])), 0.034), S(at(add3(tip, [k * 0.16, -0.12, 0.08])), 0.014)], 7), rim: 0 });
        pen.blob(chains, gel, { gloss: 1 });
        const g = pen.lw * 3;
        pen.blob([{ Q: Q.slice(0, 3).map(q => [q[0], q[1], q[2], q[3] + g, q[4] + g, q[5] + g]) }], gel, { line: 0 });
        for (const u of [6, 10, 14]) pen.spot(add3([Q[u][0], Q[u][1], Q[u][2]], sc3(pen.view, Q[u][3] * 0.5)), pen.view, 0.022, rgba('#eafff6', 0.8), { min: -1 });
      }, pen.facing([0, 0, 1]) > -0.3 ? 0.4 : -0.4);
    }
  },
};

// ================================================================ elementais
/** Pose comum: tronco em V, cabeça e dois braços longos. */
function elemPose(anim, t, ph, frame) {
  const P = { bob: 0, sway: 0, lean: 0, crouch: 0, hand: [[0.44, 0.34, 0.08], [-0.44, 0.34, 0.08]], jaw: 0.3, closed: 0, spread: 0, spin: ph, dead: 0, flat: 0, swipe: 0, burst: 0 };
  const L = P.hand[0], R = P.hand[1];
  if (anim === 'cr_idle') {
    P.bob = 0.018 * Math.sin(ph); P.sway = 0.028 * Math.sin(ph); P.jaw = 0.3 + 0.3 * Math.max(0, Math.sin(ph * 2)); P.closed = frame === 11 ? 1 : 0;
    for (const [h, s] of [[L, 1], [R, -1]]) { h[0] += s * 0.04 * Math.sin(ph); h[1] += 0.05 * s * Math.sin(ph * 2); h[2] += 0.07 * s * Math.sin(ph); }
  } else if (anim === 'cr_walk' || anim === 'cr_run') {
    const run = anim === 'cr_run';
    P.bob = (run ? 0.03 : 0.018) * Math.cos(ph * 2); P.lean = run ? 0.16 : 0.07; P.sway = 0.03 * Math.sin(ph); P.jaw = run ? 0.6 : 0.3;
    const sw = run ? 0.24 : 0.17;
    L[2] += -sw * Math.sin(ph); R[2] += sw * Math.sin(ph); L[1] += 0.06 * Math.abs(Math.cos(ph)); R[1] += 0.06 * Math.abs(Math.cos(ph));
  } else if (anim === 'cr_attack') { // golpe com o braço esquerdo
    const wind = bell(t, 0, 0.22, 0.46), hit = bell(t, 0.22, 0.45, 1);
    P.hand[0] = lerp3(lerp3(L, [0.5, 0.98, -0.14], wind), [0.12, 0.5, 0.66], hit);
    P.hand[1] = lerp3(R, [-0.5, 0.48, -0.12], Math.max(wind, hit));
    P.lean = 0.14 * hit - 0.07 * wind; P.jaw = 0.3 + 0.7 * Math.max(wind, hit); P.swipe = hit;
  } else if (anim === 'cr_attack2') { // os dois braços juntos e uma descarga
    const wind = bell(t, 0, 0.28, 0.52), hit = bell(t, 0.28, 0.5, 1);
    for (let i = 0; i < 2; i++) { const s = i ? -1 : 1; P.hand[i] = lerp3(lerp3(P.hand[i], [0.34 * s, 1.14, 0.02], wind), [0.2 * s, 0.22, 0.52], hit); }
    P.lean = 0.16 * hit - 0.08 * wind; P.crouch = 0.08 * hit; P.jaw = 0.3 + 0.7 * Math.max(wind, hit); P.burst = hit; P.spread = wind;
  } else if (anim === 'cr_hurt') {
    const k = bell(t, 0, 0.3, 1);
    P.lean = -0.18 * k; P.sway = 0.05 * k; P.crouch = 0.05 * k; P.jaw = 0.3 + 0.7 * k; P.closed = k > 0.45 ? 1 : 0;
    for (const [h, s] of [[L, 1], [R, -1]]) { h[0] += s * 0.14 * k; h[1] += 0.2 * k; h[2] += 0.04 * k; }
  } else if (anim === 'cr_death') {
    const k = smooth01(t / 0.6);
    if (t < 0.6) {
      P.dead = k; P.crouch = 0.16 * k; P.lean = 0.06 * k; P.jaw = 0.3 + 0.5 * k; P.closed = k > 0.6 ? 1 : 0;
      P.hand[0] = lerp3(L, [0.62, 0.28, 0.06], k); P.hand[1] = lerp3(R, [-0.6, 0.18, 0.06], k);
    } else P.flat = 0.45 + 0.55 * smooth01((t - 0.6) / 0.4);
  } else if (anim === 'cr_dead') P.flat = 1;
  return P;
}
/** Partes comuns: deslocamento do tronco e os braços (ombro → cotovelo → mão). */
function elemRig(P, limbs) {
  const U = (x, y, z) => [
    x + P.sway * clamp((y - 0.25) * 2, 0, 1.4) + (limbs.legL ? 0.22 * y : 0) - (limbs.legR ? 0.22 * y : 0),
    y + P.bob * clamp((y - 0.2) * 3, 0, 1) - P.crouch * clamp(y * 1.6, 0, 1),
    z + P.lean * clamp((y - 0.25) * 2, 0, 1.5),
  ];
  const arms = [0, 1].map(i => {
    const s = i ? -1 : 1;
    if (i ? limbs.armR : limbs.armL) return { s, lost: true, sh: U(0.26 * s, 0.74, 0) };
    const sh = U(0.26 * s, 0.74, 0), h = U(...P.hand[i]), J = ik(sh, h, 0.27, 0.27, [0.8 * s, -0.15, -0.55]);
    return { s, lost: false, sh, el: J.k, hand: J.f, dir: unit(sub3(J.f, J.k)) };
  });
  return { U, arms };
}
/** Rosto: dois olhos inclinados e a boca; cada parte some por trás. */
function elemFace(pen, V, P, { eyeCol, rim, mouth, glow, size = 1, dy = 0 }) {
  for (const k of [1, -1]) {
    const n = unit([k * 0.55, 0, 0.83]);
    if (pen.facing(n) < 0.12) continue;
    const e = V(k * 0.055, 0.012 + dy, 0.092);
    const q = pen.pr(e), sx = clamp(pen.facing(n) * 1.1, 0.35, 1) * size;
    const skew = k * pen.cos * 0.02;
    const pts = [[q.x - 0.047 * sx, q.y + skew - 0.004], [q.x - 0.01 * sx, q.y - 0.03 * size - skew * 0.3], [q.x + 0.047 * sx, q.y - skew - 0.004], [q.x + 0.008 * sx, q.y + 0.03 * size]];
    if (P.closed) { path2(pen, [pts[0], pts[2]], rim, 0.022); continue; }
    shape(pen, pts.map(([x, y]) => [q.x + (x - q.x) * 1.4, q.y + (y - q.y) * 1.45]), rim, { line: 0, round: true });
    shape(pen, pts, eyeCol, { line: 0, round: false });
    if (glow) disc(pen, q.x, q.y, 0.012 * sx, 0.012 * size, glow);
  }
  if (pen.facing([0, 0, 1]) > -0.25) {
    const j = P.jaw, pts = [[-0.062, -0.035], [-0.02, -0.045], [0.022, -0.035], [0.064, -0.04], [0.036, -0.062 - 0.055 * j], [0, -0.055 - 0.04 * j], [-0.034, -0.064 - 0.055 * j]];
    const m = pts.map(([x, y]) => XY(pen, V(x * size, y + dy, 0.096 - x * x * 6)));
    shape(pen, m, mouth, { line: 0.8, ink: rim });
  }
}

/** Trecho afinado por pontos de tela [x, y, raio]: tudo na mesma orientação, então se funde num volume liso, sem gomos. */
function stream(c, Q) {
  for (let i = 0; i < Q.length; i++) {
    const [x, y, r] = Q[i], b = Q[i + 1];
    c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU);
    if (!b) continue;
    const dx = b[0] - x, dy = b[1] - y, L = Math.hypot(dx, dy);
    if (L < 1e-5) continue;
    const nx = -dy / L, ny = dx / L;
    c.moveTo(x - nx * r, y - ny * r); c.lineTo(b[0] - nx * b[2], b[1] - ny * b[2]); c.lineTo(b[0] + nx * b[2], b[1] + ny * b[2]); c.lineTo(x + nx * r, y + ny * r); c.closePath();
  }
}
/** Curva do braço: passa pelo cotovelo sem quina. */
const armAt = (a, el, b) => { const m = sub3(sc3(el, 2), sc3(add3(a, b), 0.5)); return u => lerp3(lerp3(a, m, u), lerp3(m, b, u), u); };

// ---------------------------------------------------------------- fogo
function tongueShape(b, r, tip, w) {
  return c => {
    const dx = tip[0] - b[0], dy = tip[1] - b[1], L = Math.hypot(dx, dy) || 1e-4, ux = dx / L, uy = dy / L, nx = -uy, ny = ux, a = Math.atan2(ny, nx);
    c.moveTo(tip[0], tip[1]);
    c.bezierCurveTo(b[0] + ux * L * 0.68 + nx * (w * 1.2 - r * 0.1), b[1] + uy * L * 0.68 + ny * (w * 1.2 - r * 0.1), b[0] + ux * L * 0.36 + nx * (r * 1.3 - w), b[1] + uy * L * 0.36 + ny * (r * 1.3 - w), b[0] + nx * r, b[1] + ny * r);
    c.arc(b[0], b[1], r, a, a + Math.PI, false);
    c.bezierCurveTo(b[0] + ux * L * 0.36 - nx * (r * 1.15 + w), b[1] + uy * L * 0.36 - ny * (r * 1.15 + w), b[0] + ux * L * 0.62 + nx * (w * 0.6 - r * 0.15), b[1] + uy * L * 0.62 + ny * (w * 0.6 - r * 0.15), tip[0], tip[1]);
    c.closePath();
  };
}
/** Desenha um grupo de labaredas em camadas opacas (vermelho por fora, laranja, amarelo, miolo). `tube` = massa contínua. */
function flames(pen, list, pal) {
  pal.forEach((color, layer) => {
    const k = [1, 0.74, 0.47, 0.22][layer], kb = [1, 0.74, 0.46, 0.2][layer];
    const makers = [];
    for (const f of list) {
      if (layer >= f.depthLayers) continue;
      if (f.tube) { const Q = f.tube.map(([p, rr]) => { const q = XY(pen, p); return [q[0], q[1] + rr * (1 - kb) * 0.25, rr * kb]; }); makers.push(c => stream(c, Q)); continue; }
      const b = XY(pen, f.p);
      const tp = XY(pen, add3(f.p, f.v)), base = [b[0], b[1] + f.r * (1 - k) * 0.35];
      makers.push(tongueShape(base, f.r * k, [lerp(base[0], tp[0], 0.35 + 0.65 * k), lerp(base[1], tp[1], 0.35 + 0.65 * k)], f.w * k));
    }
    union(pen, makers, color, '#5a0c04', layer ? 0 : 1.1);
  });
}

function fireRemains(pen, f) {
  pen.add(0, () => {
    const g = 0.55 + 0.45 * f;
    shape(pen, splat(0, 0.54, 0.7 * g, 0.47 * g, 61, 30, 0.18), '#2a1a18', { line: 1.4 });
    shape(pen, splat(0.02, 0.53, 0.5 * g, 0.36 * g, 19, 22, 0.24), '#16100f', { line: 0 });
    const R = seeded(44);
    for (let i = 0; i < 9; i++) { // veios de brasa
      const a = R() * TAU, k = 0.18 + R() * 0.4, x = Math.cos(a) * k * g, y = 0.52 + Math.sin(a) * k * 0.7 * g;
      const P = [[x, -y], [x + 0.05 * Math.cos(a), -y - 0.04 * Math.sin(a) + 0.02], [x + 0.11 * Math.cos(a), -y - 0.09 * Math.sin(a)]];
      path2(pen, P, '#a82a08', 0.026); path2(pen, P, '#ff8a1a', 0.01);
    }
    shape(pen, splat(0, 0.5, 0.28, 0.2, 7, 16, 0.2), '#6a5a54', { round: true, line: 1.2 });
    shape(pen, splat(-0.05, 0.54, 0.17, 0.12, 13, 12, 0.22), '#9a8a80', { round: true, line: 0 });
    for (let i = 0; i < 17; i++) {
      const a = R() * TAU, k = 0.06 + R() * 0.56, s = 0.016 + 0.026 * R(), x = Math.cos(a) * k * g, y = 0.52 + Math.sin(a) * k * 0.7 * g;
      disc(pen, x, -y, s * 1.35, s, '#7a1a06', 0.8);
      disc(pen, x, -y, s * 0.8, s * 0.6, i % 3 ? '#ff6a12' : '#ffc428');
      if (i % 4 === 0) disc(pen, x - s * 0.2, -y - s * 0.2, s * 0.3, s * 0.24, '#fff3b0');
    }
    for (const [x, y] of [[-0.1, 0.5], [0.1, 0.52]]) disc(pen, x, -y, 0.036, 0.022, '#2a1410', 1);
    for (const [x, y, s] of [[-0.36, 0.86, 0.07], [-0.27, 0.93, 0.048], [0.4, 0.24, 0.06], [0.5, 0.3, 0.038]]) { disc(pen, x * g, -y, s, s * 0.85, '#8a8488', 0.8); disc(pen, x * g - s * 0.25, -y - s * 0.25, s * 0.5, s * 0.4, '#aaa4a8'); }
  });
}

function fire(pen, r, o, P) {
  const { ph, asym, limbs } = o;
  if (P.flat) return fireRemains(pen, P.flat);
  const col = r.color || '#ff7a1a', d = P.dead;
  const hot = ['#c0240c', col, '#ffc62a', '#fff3b0'].map(c => (d ? mix(c, '#2a1612', d * 0.7) : c));
  const back = ['#7a0e08', '#a81c0a', '#d8420e', '#ee6a12'].map(c => (d ? mix(c, '#2a1612', d * 0.7) : c));
  const { U, arms } = elemRig(P, limbs);
  const life = 1 - 0.78 * d;
  let n = 0;
  const F = (p, rad, v, w = 0.045, layers = 4) => {
    const i = n++, a = P.spin + i * 2.399;
    return { p, r: rad * (1 - 0.3 * d), v: [v[0] * life + 0.04 * Math.sin(a) * life, v[1] * life * (1 + 0.18 * Math.sin(P.spin * 2 + i * 1.7)), v[2] * life + 0.035 * Math.cos(a)], w: w * Math.sin(P.spin * 2 + i * 2.1) * life, depthLayers: layers };
  };
  const Tube = (pts, layers = 4) => ({ tube: pts.map(([p, rr]) => [p, rr * (1 - 0.3 * d)]), depthLayers: layers });
  // tudo numa chama só (saia, coluna, peito, braços e cabeça): uma camada externa contínua e o miolo passando por dentro
  const body = [Tube([0, 1, 2, 3, 4, 5].map(i => { const u = i / 5; return [U(0.025 * Math.sin(P.spin + u * 5), 0.11 + u * 0.33, 0), 0.11 - 0.03 * Math.sin(u * Math.PI)]; }), 3)];
  for (let i = 0; i < 8; i++) { // saia em redemoinho
    const a = i / 8 * TAU + P.spin;
    if ((limbs.legL && Math.sin(a) > 0.2) || (limbs.legR && Math.sin(a) < -0.2)) continue;
    body.push(F([Math.sin(a) * 0.17, 0.062, Math.cos(a) * 0.17], 0.062, [Math.sin(a + 1.3) * 0.2, 0.09 + 0.09 * (i % 3) / 2, Math.cos(a + 1.3) * 0.2], 0.06, 2));
  }
  body.push(F([0, 0.09, 0], 0.095, [0.09, 0.34, 0]), F([0.07, 0.07, 0.04], 0.062, [0.14, 0.2, 0.05]), F([-0.07, 0.07, 0.04], 0.062, [-0.15, 0.17, 0.05]));
  body.push(
    Tube([[U(0, 0.42, 0), 0.085], [U(0, 0.51, 0.01), 0.095], [U(0, 0.61, 0.02), 0.135], [U(0, 0.71, 0.02), 0.125]]),
    Tube([[U(-0.17, 0.69, 0.02), 0.108], [U(0, 0.65, 0.03), 0.14], [U(0.17, 0.69, 0.02), 0.108]], 3),
    F(U(0.05, 0.42, 0.01), 0.075, [0.14, 0.24, 0]), F(U(-0.05, 0.46, 0.01), 0.075, [-0.15, 0.2, 0]),
    F(U(0.15, 0.68, 0.02), 0.1, [0.15, 0.22, -0.02]), F(U(-0.15, 0.68, 0.02), 0.1, [-0.15, 0.22, -0.02]),
    F(U(0.22, 0.73, 0), 0.09, [0.13, asym.tallFlame ? 0.46 : 0.24, -0.06], 0.075), F(U(-0.22, 0.73, 0), 0.09, [-0.12, 0.22, -0.06]));
  for (const A of arms) {
    if (A.lost) { pen.add(A.sh, () => flames(pen, [F(A.sh, 0.07, [A.s * 0.1, 0.06, 0], 0.02, 2)], back), 0.05); continue; }
    const at = armAt(A.sh, A.el, A.hand);
    const pts = [[U(0.08 * A.s, 0.66, 0.02), 0.11]];
    for (let i = 0; i <= 14; i++) { const u = i / 14; pts.push([at(u), u < 0.5 ? lerp(0.092, 0.05, u * 2) : lerp(0.05, 0.068, u * 2 - 1)]); }
    body.push(Tube(pts, 3));
    for (const [u, rad, up] of [[0.1, 0.075, 0.2], [0.27, 0.052, 0.22], [0.45, 0.055, 0.19], [0.63, 0.052, 0.23], [0.8, 0.055, 0.17]]) body.push(F(at(u), rad, [A.s * 0.07, up, -0.04], 0.05, 3));
    for (const k of [-1, 0, 1]) body.push(F(A.hand, 0.058, add3(sc3(A.dir, 0.2), [k * 0.09, 0.02 - 0.02 * Math.abs(k), k * 0.03]), 0.03, 3));
  }
  const H = U(0, 0.92, 0.04), V = (x, y, z) => [H[0] + x, H[1] + y, H[2] + z];
  if (!limbs.head) body.push(Tube([[U(0, 0.72, 0.02), 0.11], [V(0, -0.07, -0.01), 0.082], [V(0, 0, 0), 0.118]]),
    F(V(0, 0.01, -0.01), 0.09, [0, 0.25, -0.03], 0.055), F(V(0.075, -0.005, -0.02), 0.058, [0.12, 0.17, -0.05]), F(V(-0.075, -0.005, -0.02), 0.058, [-0.12, 0.17, -0.05]), F(V(0, 0.02, -0.08), 0.07, [0, 0.16, -0.18], 0.055));
  pen.add(U(0, 0.55, 0), () => flames(pen, body, hot));
  // espinhaço de labaredas escuras nas costas
  const spine = [0, 1, 2, 3, 4].map(i => F(U((i % 2 ? 0.035 : -0.035), 0.76 - i * 0.095, -0.14), 0.058 - i * 0.004, [(i % 2 ? 0.1 : -0.1), 0.17 - i * 0.008, -0.14], 0.07, 3));
  pen.add(U(0, 0.55, -0.17), () => flames(pen, spine, back), pen.facing([0, 0, -1]) > 0.3 ? 0.08 : 0);
  // peito em brasa (só a frente): um coração de labareda claro
  pen.add(U(0, 0.56, 0.17), () => {
    const k = pen.facing([0, 0, 1]);
    if (k < 0.1) return;
    const q = XY(pen, U(0, 0.55, 0.15)), pulse = 1 + 0.12 * Math.sin(ph * 2), sx = Math.sin(ph) * 0.02, c = pen.ctx;
    for (const [rad, len, color] of [[0.08, 0.2, d ? '#5a1c10' : '#ffe27a'], [0.042, 0.115, d ? '#3a1410' : '#fffbe2']]) {
      c.fillStyle = color;
      for (const [dx, sc, lean] of [[0, 1, 0], [-0.7, 0.62, -0.8], [0.75, 0.55, 0.9]]) {
        const b = [q[0] + dx * rad * k, q[1] + 0.012 * (1 - sc)];
        c.beginPath(); tongueShape(b, rad * sc * k * pulse, [b[0] + sx + lean * rad * k, b[1] - len * sc * pulse], 0.03 * Math.sin(ph * 2 + dx * 3) * k)(c); c.fill();
      }
    }
  }, 0.02);
  // olhos brancos e boca
  if (!limbs.head) pen.add(V(0, 0, 0.14), () => elemFace(pen, V, P, { eyeCol: '#ffffff', rim: '#5a0804', mouth: '#6a0c04', glow: '#fff3b0', size: 1.18, dy: -0.005 }), pen.facing([0, 0, 1]) > -0.2 ? 0.09 : -0.09);
  if (P.burst > 0.2) pen.add(U(0, 0.2, 0.6), () => flames(pen, [-2, -1, 0, 1, 2].map(k => F(U(k * 0.14, 0.09, 0.56 - 0.04 * Math.abs(k)), 0.075 * P.burst, [k * 0.09, 0.42 * P.burst, 0], 0.05)), hot), 0.1);
}

// ---------------------------------------------------------------- água
function foam(pen, list) {
  const c = list.map(([p, s]) => { const q = XY(pen, p); return cc => cc.arc(q[0], q[1], s, 0, TAU); });
  union(pen, c, '#dff4ff', '#1a4a7a', 0.9);
  for (const [p, s] of list) { const q = XY(pen, p); disc(pen, q[0] - s * 0.26, q[1] - s * 0.3, s * 0.45, s * 0.4, '#ffffff'); }
}
function fish(pen, x, y, dir, s, col) {
  const d = dir < 0 ? -1 : 1, w = clamp(Math.abs(dir), 0.3, 1);
  const P = [[0.085, 0], [0.03, -0.042], [-0.04, -0.022], [-0.095, -0.05], [-0.078, 0], [-0.095, 0.05], [-0.04, 0.022], [0.03, 0.042]].map(([a, b]) => [x + a * d * w * s, y + b * s]);
  shape(pen, P, col, { line: 1, ink: '#10304a' });
  disc(pen, x + 0.045 * d * w * s, y - 0.009 * s, 0.011 * s, 0.011 * s, '#0c1018');
}

function waterRemains(pen, col, f, asym) {
  pen.add(0, () => {
    const g = 0.55 + 0.45 * f;
    shape(pen, splat(0, 0.54, 0.72 * g, 0.48 * g, 37, 26, 0.16), shade(col, -0.22), { round: true, line: 1.6, ink: '#0e2c50' });
    shape(pen, splat(-0.02, 0.53, 0.55 * g, 0.37 * g, 53, 18, 0.18), col, { round: true, line: 0 });
    for (const [rx, ry, x, y] of [[0.3, 0.19, -0.08, 0.55], [0.17, 0.11, -0.08, 0.55], [0.13, 0.08, 0.34, 0.36]]) { const c = pen.ctx; c.beginPath(); c.ellipse(x, -y, rx * g, ry * g, 0, 0.1, TAU - 0.9); c.strokeStyle = '#a8dcf8'; c.lineWidth = 0.02; c.stroke(); }
    const R = seeded(9);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU + 0.2, k = (0.56 + 0.1 * R()) * g, s = 0.015 + 0.03 * R(); disc(pen, Math.cos(a) * k, -(0.52 + Math.sin(a) * k * 0.72), s, s * 0.8, '#e8f8ff', 0.8, 0, '#1a4a7a'); }
    fish(pen, 0.2, -0.64, -1, 1.7, '#f08a30');
    for (const [x, y] of [[-0.11, 0.42], [0.04, 0.42]]) { disc(pen, x, -y, 0.04, 0.03, '#cfefff', 1.2, 0, '#0e2c50'); path2(pen, [[x - 0.03, -y], [x + 0.03, -y]], '#0e2c50', 0.012); }
    if (asym.seaweed) { const s = [[0.3, -0.34], [0.4, -0.5], [0.33, -0.62], [0.46, -0.78]]; path2(pen, s, INK, 0.064, true); path2(pen, s, '#3a7a40', 0.042, true); starfish(pen, -0.38 * g, -0.32, 0.1); }
  });
}
function starfish(pen, x, y, s) {
  const P = [];
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - 1.3, k = i % 2 ? 0.42 : 1; P.push([x + Math.cos(a) * s * k, y + Math.sin(a) * s * k]); }
  shape(pen, P, '#f08a3a', { line: 1.1 });
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU - 1.3; disc(pen, x + Math.cos(a) * s * 0.4, y + Math.sin(a) * s * 0.4, s * 0.09, s * 0.09, '#ffd8a0'); }
  disc(pen, x, y, s * 0.13, s * 0.13, '#ffd8a0');
}

function water(pen, r, o, P) {
  const { t, ph, det, asym, limbs } = o;
  const col = r.color || '#3a8ac8';
  if (P.flat) return waterRemains(pen, col, P.flat, asym);
  const d = P.dead;
  const { U, arms } = elemRig(P, limbs);
  const deep = shade(col, -0.3), pale = mix(col, '#e0f6ff', 0.5);
  const M = (x, y, z, hw, hh, hz) => S(U(x, y, z), hw * (1 - 0.15 * d), hh, hz * (1 - 0.15 * d));

  // redemoinho na base: poça larga e ondas que quebram girando em volta
  const spread = 1 + 0.45 * d;
  pen.add([0, 0, -0.02], () => {
    pen.blob([{ Q: [S([0, 0.05, 0], 0.33 * spread, 0.05, 0.33 * spread)] }], deep, { gloss: 0.3 });
    const q = XY(pen, [0, 0.06, 0]), c = pen.ctx;
    for (const [rx, a0] of [[0.25, 0.2], [0.15, 2.4]]) { c.beginPath(); c.ellipse(q[0], q[1], rx * spread, rx * 0.14, 0, a0 + P.spin, a0 + P.spin + 3.6); c.strokeStyle = pale; c.lineWidth = 0.014; c.stroke(); }
  }, -0.6);
  // perfil de uma onda em (ao longo, altura), com a crista enrolada
  const WAVE = [[-0.19, 0], [-0.1, 0.05], [-0.04, 0.13], [0.02, 0.2], [0.09, 0.22], [0.15, 0.19], [0.17, 0.13], [0.135, 0.115], [0.115, 0.155], [0.075, 0.155], [0.055, 0.11], [0.075, 0.055], [0.14, 0]];
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * TAU + P.spin;
    if ((limbs.legL && Math.sin(a) > 0.2) || (limbs.legR && Math.sin(a) < -0.2)) continue;
    const rad = 0.245 * spread, h = (1.3 + 0.24 * Math.sin(P.spin * 2 + i * 2)) * (1 - 0.65 * d);
    const map = (s, y, out = 0) => { const b = a + s / rad * 0.9, rr = rad + y * 0.3 + out; return [Math.sin(b) * rr, 0.015 + y * h, Math.cos(b) * rr]; };
    pen.add(map(0, 0.1), () => {
      shape(pen, WAVE.map(([s, y]) => XY(pen, map(s, y))), mix(col, deep, i % 2 ? 0.45 : 0.1), { line: 1.4, ink: '#0e2c50', round: true });
      pen.stroke([map(-0.11, 0.025, 0.01), map(-0.02, 0.105, 0.01), map(0.04, 0.16, 0.01)], pale, 0.02);
      foam(pen, [[map(0.035, 0.205), 0.028], [map(0.09, 0.22), 0.036], [map(0.15, 0.19), 0.03], [map(0.17, 0.135), 0.022]]);
    }, 0.02);
  }

  // tronco: coluna torcida, peito em V, pescoço (uma só silhueta)
  const column = spline([M(0, 0.07, 0, 0.23, 0.07, 0.23), M(0.025 * Math.sin(ph), 0.17, 0, 0.13, 0.09, 0.13), M(0.035 * Math.sin(ph), 0.3, 0, 0.092, 0.1, 0.092), M(-0.035 * Math.sin(ph), 0.45, 0, 0.11, 0.1, 0.105), M(0, 0.6, 0.02, 0.17, 0.11, 0.13)], 14);
  const chest = [M(0.11, 0.69, 0.02, 0.165, 0.115, 0.13), M(0.27, 0.745, 0, 0.1, 0.085, 0.09)], chestR = [M(-0.11, 0.69, 0.02, 0.165, 0.115, 0.13), M(-0.27, 0.745, 0, 0.1, 0.085, 0.09)];
  pen.add(U(0, 0.55, 0), () => {
    pen.blob([
      { Q: column, bias: -0.02 }, { Q: chest, rim: 0 }, { Q: chestR, rim: 0 },
      { Q: [M(0, 0.84, 0.02, 0.085, 0.085, 0.085)], rim: 0 },
    ], col, { gloss: 0.5 });
    // correntes internas e barriga clara (só pintam sobre o corpo: nunca saem do contorno)
    const c = pen.ctx; c.save(); c.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 4; i++) {
      const y = 0.18 + i * 0.16, w = [0.09, 0.07, 0.085, 0.13][i], s = Math.sin(P.spin + i * 1.7) * 0.05;
      const pts = [];
      for (let k = -2; k <= 2; k++) { const a = k * 0.55, n = [Math.sin(a), 0, Math.cos(a)]; if (pen.facing(n) > 0.05) pts.push(U(Math.sin(a) * w, y + s * k * 0.4 + 0.022 * (k % 2), Math.cos(a) * w * 0.75)); }
      if (pts.length > 1) pen.stroke(pts, rgba(pale, 0.85), 0.022);
    }
    if (pen.facing([0, 0, 1]) > -0.1) {
      for (const k of [1, -1]) pen.stroke([U(k * 0.18, 0.73, 0.075), U(k * 0.1, 0.69, 0.12), U(k * 0.012, 0.72, 0.13)], rgba(pale, 0.9), 0.016);
    }
    if (pen.facing([0, 0, -1]) > 0.15) {
      pen.spot(U(0, 0.66, -0.15), [0, 0, -1], 0.17, rgba('#0e2c58', 0.6), { min: 0.15, squash: 1.1 });
      pen.spot(U(0, 0.45, -0.12), [0, 0, -1], 0.08, rgba('#0e2c58', 0.6), { min: 0.15, squash: 1.5 });
    }
    c.restore();
  });
  // peixe nadando por dentro
  {
    const a = P.spin, p = U(0.13 * Math.cos(a), 0.6 + 0.05 * Math.sin(a * 2), 0.09 * Math.sin(a));
    const vel = [-Math.sin(a), 0, Math.cos(a)];
    pen.add(U(0, 0.55, 0), () => {
      const q = XY(pen, p);
      fish(pen, q[0], q[1], pen.screenX(vel), 1.05, mix('#f08a30', col, 0.14 + 0.2 * clamp(-pen.facing([Math.cos(a), 0, Math.sin(a)]), 0, 1)));
      for (let i = 0; i < 5; i++) { const u = (i / 5 + t) % 1, b = XY(pen, U(0.08 * Math.sin(i * 2.4), 0.2 + u * 0.55, 0.05 * Math.cos(i * 2.4))); const c = pen.ctx; c.beginPath(); c.arc(b[0], b[1], 0.012 + 0.006 * (i % 3), 0, TAU); c.strokeStyle = '#e8f8ff'; c.lineWidth = Math.max(0.006, pen.px); c.stroke(); }
    }, 0.006);
  }
  // espinhaço de espuma nas costas, assentado no contorno (fundo do corpo em cada altura)
  for (const [i, y, z] of [[0, 0.84, -0.048], [1, 0.75, -0.095], [2, 0.65, -0.095], [3, 0.54, -0.088], [4, 0.43, -0.075]]) {
    const p = U(0.014 * Math.sin(ph + i), y, z);
    pen.add(p, () => foam(pen, [[p, 0.043 - i * 0.003], [add3(p, [0.032, 0.03 + 0.008 * Math.sin(ph * 2 + i), 0.012]), 0.026], [add3(p, [-0.032, 0.018, 0.012]), 0.029]]), pen.facing([0, 0, -1]) > 0.2 ? 0.1 : -0.05);
  }
  // cristas nos ombros
  for (const s of [1, -1]) {
    const p = U(0.25 * s, 0.82, -0.02), w = 0.014 * Math.sin(ph * 2 + s);
    pen.add(p, () => foam(pen, [[p, 0.05], [add3(p, [s * 0.055, -0.01 + w, 0]), 0.036], [add3(p, [-s * 0.045, 0.02 - w, -0.02]), 0.032], [add3(p, [s * 0.01, 0.045 + w, -0.02]), 0.028]]), 0.04);
  }
  // braços com mãos pesadas de água
  for (const A of arms) {
    if (A.lost) { pen.add(A.sh, () => { pen.chain([S(A.sh, 0.075)], deep, { rim: 0 }); foam(pen, [[add3(A.sh, [A.s * 0.04, 0, 0]), 0.032], [add3(A.sh, [A.s * 0.07, -0.08 - 0.05 * Math.sin(ph), 0]), 0.022]]); }, 0.04); continue; }
    const Q = spline([S(A.sh, 0.085), S(lerp3(A.sh, A.el, 0.55), 0.06), S(A.el, 0.048), S(lerp3(A.el, A.hand, 0.6), 0.082), S(A.hand, 0.064)], 18);
    pen.add(lerp3(A.sh, A.hand, 0.65), () => {
      const chains = [{ Q }];
      for (const k of [-1, 0, 1]) chains.push({ Q: spline([S(A.hand, 0.04), S(add3(add3(A.hand, sc3(A.dir, 0.09)), [k * 0.055, 0, k * 0.02]), 0.028), S(add3(add3(A.hand, sc3(A.dir, 0.15)), [k * 0.085, -0.01, k * 0.03]), 0.012)], 7), rim: 0 });
      pen.blob(chains, col, { gloss: 0.6 });
      pen.stroke([lerp3(A.sh, A.el, 0.2), add3(A.el, [0, 0.02, 0.03]), lerp3(A.el, A.hand, 0.8)], rgba(pale, 0.9), 0.018);
      const drip = (t * 2 + (A.s > 0 ? 0 : 0.5)) % 1, dp = add3(A.hand, [A.s * 0.02, -0.07 - 0.12 * drip, 0]);
      foam(pen, [[dp, 0.018]]);
      if (asym.seaweed && A.s > 0) { // ◆ alga enrolada no antebraço esquerdo, com as pontas penduradas
        const side = unit(cross3(A.dir, Math.abs(A.dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), up = cross3(side, A.dir);
        for (const u of [0.45, 0.6]) {
          const b = lerp3(A.el, A.hand, u), rr = 0.082, pts = [];
          for (let i = 0; i <= 14; i++) { const a = i / 14 * TAU, n = add3(sc3(side, Math.cos(a)), sc3(up, Math.sin(a))); if (pen.facing(n) > -0.1) pts.push(add3(add3(b, sc3(n, rr)), sc3(A.dir, (i / 14 - 0.5) * 0.12))); }
          if (pts.length > 2) { pen.stroke(pts, '#12301a', 0.055); pen.stroke(pts, '#3f8a48', 0.036); }
        }
        for (const [dx, len, w] of [[0.075, 0.34, 0.05], [-0.03, 0.22, 0.036]]) {
          const b = add3(lerp3(A.el, A.hand, 0.5), [dx, -0.02, 0]), L = [], R = [], mid = [];
          for (let i = 0; i <= 9; i++) { const v = i / 9, p = add3(b, [0.03 * Math.sin(v * 5 + ph + dx * 30) * v + dx * 0.5 * v, -len * v, 0]), q = XY(pen, p), hw = w * Math.sin(Math.PI * (0.12 + v * 0.85)) * (1 + 0.28 * Math.sin(v * 19)); L.push([q[0] - hw, q[1]]); R.push([q[0] + hw, q[1]]); mid.push(q); }
          shape(pen, [...L, ...R.reverse()], '#4a9a50', { line: 1.1, ink: '#12301a', round: true });
          path2(pen, mid, '#2e6a38', 0.012);
        }
      }
    }, 0.03);
  }
  if (asym.seaweed) { // ◆ estrela-do-mar no ombro esquerdo
    const p = U(0.21, 0.72, 0.13);
    pen.add(U(0.25, 0.75, 0.14), () => { const n = unit([0.55, 0.1, 0.83]); if (pen.facing(n) > 0.15) { const q = XY(pen, p); starfish(pen, q[0], q[1], 0.078); } }, 0.08);
  }
  // cabeça com crista de espuma
  if (!limbs.head) {
    const H = U(0, 0.93, 0.05), V = (x, y, z) => [H[0] + x, H[1] + y, H[2] + z];
    pen.add(H, () => {
      pen.blob([{ Q: [S(V(0, 0, 0), 0.122, 0.118, 0.115)] }, { Q: spline([S(V(0, 0.07, -0.02), 0.085), S(V(0, 0.14, -0.08), 0.052), S(V(0.02 * Math.sin(ph), 0.15, -0.17), 0.012)], 10), rim: 0 }], col, { gloss: 0.6 });
      foam(pen, [[V(0, 0.155, -0.03), 0.043], [V(0, 0.18, -0.1), 0.034], [V(0.04, 0.13, 0.015), 0.028], [V(-0.04, 0.13, 0.015), 0.028], [V(0, 0.175 + 0.012 * Math.sin(ph * 2), -0.17), 0.022]]);
      elemFace(pen, V, P, { eyeCol: '#f4ffff', rim: '#0a2850', mouth: '#0e2c58', glow: '#8ae8ff', size: 1.12, dy: 0 });
    }, 0.05);
  }
  if (P.swipe > 0.2 && !limbs.armL) { const A = arms[0]; pen.add(add3(A.hand, [0, 0, 0.12]), () => foam(pen, [0, 1, 2, 3, 4].map(i => [add3(A.hand, [(i - 2) * 0.055, (i % 2) * 0.07 - 0.02, 0.1 + 0.02 * i]), (0.02 + 0.014 * (i % 3)) * P.swipe])), 0.1); }
  if (P.burst > 0.2) for (let i = -2; i <= 2; i++) {
    const p = U(i * 0.16, 0.05, 0.52 - 0.04 * Math.abs(i)), h = 0.34 * P.burst * (1 - 0.14 * Math.abs(i));
    pen.add(p, () => { pen.blob([{ Q: spline([S(p, 0.06), S(add3(p, [i * 0.03, h * 0.6, 0]), 0.038), S(add3(p, [i * 0.06, h, 0]), 0.012)], 9) }], col, { gloss: 0.6 }); foam(pen, [[add3(p, [i * 0.065, h + 0.02, 0]), 0.03 * P.burst]]); }, 0.05);
  }
}

// ---------------------------------------------------------------- terra
const GOLD = (1 + Math.sqrt(5)) / 2;
const ICO = [[-1, GOLD, 0], [1, GOLD, 0], [-1, -GOLD, 0], [1, -GOLD, 0], [0, -1, GOLD], [0, 1, GOLD], [0, -1, -GOLD], [0, 1, -GOLD], [GOLD, 0, -1], [GOLD, 0, 1], [-GOLD, 0, -1], [-GOLD, 0, 1]].map(unit);
const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
/** Pedra facetada: poliedro torto, um tom por face conforme a luz. `turn` gira em torno do eixo y. */
function rock(pen, C, rx, ry, rz, col, seed, { floor = -9, turn = 0, moss = 0 } = {}) {
  const R = seeded(seed), c0 = Math.cos(turn), s0 = Math.sin(turn);
  const V = ICO.map(v => {
    const k = 0.93 + R() * 0.34, x = v[0] * rx * k, z = v[2] * rz * k;
    return [C[0] + x * c0 + z * s0, Math.max(floor, C[1] + v[1] * ry * k), C[2] - x * s0 + z * c0];
  });
  const P = V.map(p => XY(pen, p));
  shape(pen, hull(P), shade(col, -0.34), { line: 2 });
  const faces = [];
  for (const [a, b, d] of ICO_F) {
    let n = unit(cross3(sub3(V[b], V[a]), sub3(V[d], V[a])));
    const m = sc3(add3(add3(V[a], V[b]), V[d]), 1 / 3);
    if (n[0] * (m[0] - C[0]) + n[1] * (m[1] - C[1]) + n[2] * (m[2] - C[2]) < 0) n = sc3(n, -1);
    if (pen.facing(n) > 0.02) faces.push({ a, b, d, n, m });
  }
  for (const f of faces) {
    const lum = -pen.screenX(f.n) * 0.6 + f.n[1] * 0.75 + pen.facing(f.n) * 0.25;
    const tone = lum > 0.72 ? mix(col, '#fff3e2', 0.3) : lum > 0.34 ? mix(col, '#fff3e2', 0.1) : lum > -0.05 ? col : shade(col, -0.24);
    shape(pen, [P[f.a], P[f.b], P[f.d]], tone, { line: 0.55, ink: shade(tone, -0.22) });
  }
  if (moss) for (const f of faces) {
    const want = moss > 1 ? -f.n[2] * 0.9 + f.n[1] * 0.5 : f.n[1] * 0.85 - f.n[2] * 0.5;
    if (want < 0.3) continue;
    for (const i of [f.a, f.b, f.d]) {
      const q = XY(pen, lerp3(V[i], f.m, 0.55)), s = (0.024 + 0.022 * R()) * (moss > 1 ? 1.25 : 1);
      disc(pen, q[0], q[1], s, s * 0.82, '#56702a'); disc(pen, q[0] - s * 0.2, q[1] - s * 0.3, s * 0.52, s * 0.42, '#85a03a');
    }
  }
}
function crystal(pen, base, tip, w, col) {
  const a = XY(pen, base), b = XY(pen, tip), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-4, nx = -dy / l * w, ny = dx / l * w;
  const s = [lerp(a[0], b[0], 0.7), lerp(a[1], b[1], 0.7)];
  shape(pen, [[a[0] + nx, a[1] + ny], [s[0] + nx, s[1] + ny], b, [s[0] - nx, s[1] - ny], [a[0] - nx, a[1] - ny]], col, { line: 1.1, ink: '#0e3a4a' });
  shape(pen, [[a[0] + nx * 0.8, a[1] + ny * 0.8], [s[0] + nx * 0.8, s[1] + ny * 0.8], b, s, a], mix(col, '#ffffff', 0.6), { line: 0 });
}

function earthRemains(pen, col, f, asym) {
  const g = 0.55 + 0.45 * f;
  const F = (x, y, z = 0) => [x * pen.cos + z * pen.sin, y, -x * pen.sin + z * pen.cos];
  pen.add(-1, () => { shape(pen, splat(0, 0.54, 0.7 * g, 0.45 * g, 71, 26, 0.22), '#5a4a34', { line: 1.2 }); const R = seeded(3); for (let i = 0; i < 26; i++) { const a = R() * TAU, k = R() * 0.62 * g, s = 0.012 + 0.022 * R(); disc(pen, Math.cos(a) * k, -(0.5 + Math.sin(a) * k * 0.7), s, s * 0.8, i % 3 ? '#8a7a60' : '#3a3022', 0.6); } });
  const R = [[-0.42, 0.34, 0.13, 0.11], [0.45, 0.32, 0.12, 0.1], [-0.52, 0.66, 0.11, 0.095], [0.54, 0.64, 0.14, 0.115], [-0.22, 0.24, 0.12, 0.085], [0.22, 0.22, 0.1, 0.08], [-0.24, 0.79, 0.13, 0.11], [0.29, 0.83, 0.11, 0.09], [-0.02, 0.5, 0.25, 0.2]];
  R.forEach(([x, y, rx, ry], i) => pen.add(i * 0.01, () => rock(pen, F(x * g, y), rx, ry, rx, i % 2 ? col : shade(col, 0.06), 201 + i * 13, { moss: i === 8 ? 2 : i % 3 === 0 ? 1 : 0, turn: i })));
  pen.add(1, () => {
    rock(pen, F(0.07, 0.86), 0.13, 0.115, 0.12, col, 331, { turn: 0.4 });
    for (const x of [0.025, 0.125]) disc(pen, x, -0.855, 0.026, 0.017, '#4a3018', 1.2);
    path2(pen, [[-0.2, -0.56], [-0.05, -0.49], [-0.1, -0.4], [0.07, -0.36]], '#7a3a10', 0.018);
    if (asym.crystal) { crystal(pen, F(-0.34, 0.55), F(-0.46, 0.72), 0.042, '#4ad8e8'); crystal(pen, F(-0.33, 0.53), F(-0.52, 0.56), 0.03, '#38b0d0'); crystal(pen, F(-0.32, 0.56), F(-0.33, 0.7), 0.026, '#6ae8f0'); }
  });
}

function earth(pen, r, o, P) {
  const { ph, anim, asym, limbs, t } = o;
  const col = r.color || '#7a6a52';
  if (P.flat) return earthRemains(pen, col, P.flat, asym);
  const d = P.dead;
  const { U, arms } = elemRig({ ...P, sway: P.sway * 0.6 }, {});
  const stone = shade(col, 0.04), dark = shade(col, -0.1);
  const fall = p => (d ? [p[0] * (1 + 0.16 * d), lerp(p[1], 0.17, d * d), p[2]] : p); // desmorona
  const put = (p, rx, ry, rz, cl, seed, opts, bias = 0) => { const q = fall(p); pen.add(q, () => rock(pen, q, rx, ry, rz, cl, seed, opts), bias); };
  const walk = anim === 'cr_walk' || anim === 'cr_run';
  // pernas-pilar
  for (const i of [0, 1]) {
    const s = i ? -1 : 1;
    if (i ? limbs.legR : limbs.legL) continue;
    const step = walk ? Math.sin(ph + (i ? Math.PI : 0)) : 0;
    const foot = [0.19 * s, 0.085 + (walk ? 0.08 * Math.max(0, Math.cos(ph + (i ? Math.PI : 0))) : 0), 0.04 + 0.13 * step];
    put([0.155 * s, 0.29 - 0.5 * P.crouch, 0.01 + 0.06 * step], 0.098, 0.11, 0.098, dark, 11 + i, { turn: s * 0.5 });
    put(foot, 0.14, 0.098, 0.15, stone, 23 + i, { floor: foot[1] - 0.085, turn: s * 0.3 }, 0.01);
  }
  const gap = 0.012 * Math.sin(ph * 2); // as pedras se afastam e voltam
  put(U(0, 0.43, 0), 0.14, 0.095, 0.12, dark, 37, { turn: 0.3 });
  put(U(0, 0.63 + gap, 0.02), 0.265 * (1 + 0.025 * Math.sin(ph)), 0.17, 0.17, col, 41, { moss: 2 });
  // musgo caindo em tufos pelas costas
  if (d < 0.3) pen.add(U(0, 0.6, -0.2), () => {
    if (pen.facing([0, 0, -1]) < 0.15) return;
    const R = seeded(77);
    for (const [x, y, l, w] of [[0.13, 0.75, 0.24, 0.07], [-0.01, 0.8, 0.4, 0.1], [-0.15, 0.73, 0.18, 0.065], [0.05, 0.62, 0.16, 0.06]]) {
      const clumps = [];
      for (let i = 0; i < 11; i++) { const v = i / 10, q = XY(pen, U(x + (R() - 0.5) * w * (1.4 - v) + 0.008 * v * Math.sin(ph + x * 20), y - l * v, -0.2)); clumps.push([q, (0.04 - 0.022 * v) * (0.75 + 0.5 * R())]); }
      for (const [q, s] of clumps) disc(pen, q[0], q[1], s + 0.008, s + 0.008, '#26341c');
      for (const [q, s] of clumps) disc(pen, q[0], q[1], s, s * 0.92, '#56702a');
      clumps.forEach(([q, s], i) => { if (i % 2 === 0) disc(pen, q[0] - s * 0.2, q[1] - s * 0.3, s * 0.45, s * 0.38, '#85a03a'); });
    }
  }, pen.facing([0, 0, -1]) > 0.3 ? 0.14 : 0);
  // rachaduras acesas no peito
  if (d < 0.3) pen.add(U(0, 0.62, 0.21), () => {
    if (pen.facing([0, 0, 1]) < 0.15) return;
    const glow = d ? mix('#ffb040', '#4a3018', d) : mix('#ff9a20', '#ffe070', 0.5 + 0.5 * Math.sin(ph * 2));
    for (const pts of [[[-0.14, 0.74], [-0.05, 0.66], [-0.08, 0.6], [0.01, 0.55], [-0.02, 0.48]], [[0.01, 0.55], [0.09, 0.62], [0.16, 0.6]], [[-0.05, 0.66], [0.03, 0.72], [0.02, 0.78]]]) {
      const q = pts.map(([x, y]) => XY(pen, U(x, y + gap, 0.19)));
      path2(pen, q, '#2a1608', 0.04); path2(pen, q, glow, 0.02);
    }
  }, 0.05);
  // ombros e braços de pedra
  for (const A of arms) {
    const s = A.s, lost = s > 0 ? limbs.armL : limbs.armR, up = add3(A.sh, [s * 0.075, 0.03 - gap, -0.01]);
    if (lost) { put(add3(A.sh, [s * 0.02, 0, 0]), 0.085, 0.075, 0.08, dark, 51 + s, {}, 0.02); pen.add(A.sh, () => { const q = XY(pen, add3(A.sh, [s * 0.09, 0, 0.02])); disc(pen, q[0], q[1], 0.04, 0.045, '#ff9a20', 1.2); }, 0.05); continue; }
    put(up, 0.135, 0.12, 0.125, stone, 61 + s, { moss: 1, turn: s }, 0.04);
    put(lerp3(A.sh, A.el, 0.75), 0.072, 0.085, 0.072, dark, 67 + s, {}, 0.01);
    put(lerp3(A.el, A.hand, 0.5), 0.098, 0.105, 0.098, col, 71 + s, { turn: s * 2 }, 0.03);
    put(add3(A.hand, sc3(A.dir, 0.04)), 0.128, 0.112, 0.125, stone, 83 + s, { turn: s }, 0.05);
    for (const k of [-1, 0, 1]) put(add3(add3(A.hand, sc3(A.dir, 0.13)), [k * 0.062, -0.012, 0.045 - Math.abs(k) * 0.02]), 0.04, 0.038, 0.04, dark, 91 + k + s * 7, {}, 0.07);
  }
  // ◆ cristal no ombro direito
  if (asym.crystal && !limbs.armR) {
    const b = add3(arms[1].sh, [-0.09, 0.1, 0]);
    const q = fall(b);
    pen.add(q, () => {
      crystal(pen, add3(q, [0, -0.02, 0]), add3(q, [-0.11, 0.24, 0]), 0.044, '#4ad8e8');
      crystal(pen, add3(q, [0.02, -0.02, 0]), add3(q, [0.05, 0.18, -0.02]), 0.031, '#38b0d0');
      crystal(pen, add3(q, [-0.02, -0.03, 0.02]), add3(q, [-0.17, 0.08, 0.06]), 0.028, '#6ae8f0');
    }, pen.facing([-0.7, 0, 0.7]) > -0.3 ? 0.16 : -0.02);
  }
  // cabeça com testa saliente e olhos acesos
  if (!limbs.head) {
    const H0 = U(0, 0.93 + gap, 0.09), H = fall(H0), V = (x, y, z) => [H[0] + x, H[1] + y, H[2] + z];
    put(H0, 0.12, 0.115, 0.115, col, 101, { turn: 0.15 }, 0.06);
    const q = V(0, 0, 0.14);
    pen.add(q, () => {
      elemFace(pen, V, P, { eyeCol: d > 0.5 ? '#6a4a20' : '#ffb830', rim: '#1c0e06', mouth: '#2a1608', glow: d > 0.5 ? null : '#fff0a0', size: 1.16, dy: -0.012 });
      if (pen.facing([0, 0, 1]) > -0.1) rock(pen, V(0, 0.062, 0.095), 0.112, 0.027, 0.046, stone, 107, {});
    }, pen.facing([0, 0, 1]) > -0.3 ? 0.12 : -0.12);
  }
  // pedrinhas soltas orbitando / golpe no chão
  for (let i = 0; i < 4; i++) {
    const a = P.spin + i * 1.7, p = [Math.sin(a) * 0.45, 0.14 + 0.07 * i + 0.03 * Math.sin(P.spin * 2 + i), Math.cos(a) * 0.36];
    put(p, 0.033, 0.028, 0.03, dark, 111 + i, { turn: a });
  }
  if (P.burst > 0.2) for (let i = -2; i <= 2; i++) {
    const p = [i * 0.19, 0.05 + 0.14 * P.burst * (1 - 0.3 * Math.abs(i)), 0.58 - 0.05 * Math.abs(i)];
    put(p, 0.06 * P.burst + 0.01, 0.075 * P.burst + 0.01, 0.055, i % 2 ? dark : stone, 131 + i, { turn: i + t * 3 }, 0.1);
  }
}

// ---------------------------------------------------------------- ar
const SKY = '#a4c0d9', SKY_INK = '#557699', SKY_LIGHT = '#d9ecfa', SKY_CORE = '#f8fcff';
function leaf(pen, x, y, ang, s, col) {
  const ca = Math.cos(ang), sa = Math.sin(ang), q = (u, v) => [x + (u * ca - v * sa) * s, y + (u * sa + v * ca) * s];
  shape(pen, [q(-1, 0), q(-0.4, -0.52), q(0.35, -0.42), q(1, 0), q(0.35, 0.42), q(-0.4, 0.52)], col, { line: 0.8, ink: '#2a2410', round: false });
  path2(pen, [q(-1.3, 0), q(0.7, 0)], '#3a3014', pen.lw * 1.4);
}
const LEAVES = ['#7a9a34', '#c8862a', '#9a4a22', '#a8b048'];

function twig(pen, a, b) {
  path2(pen, [a, [(a[0] + b[0]) / 2 + 0.02, (a[1] + b[1]) / 2], b], '#4a3418', 0.026, true);
  leaf(pen, b[0] + 0.045, b[1] - 0.025, -0.5, 0.07, '#6c9230');
  leaf(pen, b[0] - 0.02, b[1] - 0.055, -1.9, 0.06, '#8aac3c');
  leaf(pen, (a[0] + b[0]) / 2 + 0.07, (a[1] + b[1]) / 2 + 0.02, 0.4, 0.055, '#7a9a34');
}

function airRemains(pen, col, f, asym) {
  pen.add(0, () => {
    const g = 0.55 + 0.45 * f;
    const spiral = (a0, k, w, tone) => {
      const Q = [];
      for (let i = 0; i <= 26; i++) { const u = i / 26, a = a0 + u * 3.4, rad = (0.1 + 0.6 * u) * g * k; Q.push([Math.cos(a) * rad, -(0.52 + Math.sin(a) * rad * 0.72), w * 0.55 * (1 - u * 0.85)]); }
      union(pen, [c => stream(c, Q)], tone, SKY_INK, 1.2);
    };
    spiral(0, 1, 0.085, SKY); spiral(Math.PI * 0.67, 0.93, 0.07, SKY_LIGHT); spiral(Math.PI * 1.33, 0.86, 0.064, col);
    disc(pen, 0, -0.52, 0.12, 0.09, SKY_LIGHT, 1.2, 0, SKY_INK);
    for (const x of [-0.045, 0.045]) path2(pen, [[x - 0.028, -0.53], [x, -0.505], [x + 0.028, -0.53]], '#1a2c48', 0.014, true);
    const R = seeded(29);
    for (let i = 0; i < 9; i++) { const a = R() * TAU, k = (0.2 + R() * 0.45) * g; leaf(pen, Math.cos(a) * k, -(0.52 + Math.sin(a) * k * 0.72), R() * TAU, 0.05 + 0.024 * R(), LEAVES[i % 4]); }
    for (let i = 0; i < 7; i++) { const a = R() * TAU, k = R() * 0.5 * g, s = 0.012 + 0.018 * R(); disc(pen, Math.cos(a) * k, -(0.5 + Math.sin(a) * k * 0.6), s, s * 0.75, '#8a7a60', 0.7); }
    if (asym.twig) twig(pen, [0.3, -0.34], [0.46, -0.28]);
  });
}

function air(pen, r, o, P) {
  const { ph, asym, limbs } = o;
  const col = r.color || '#b8d8f0';
  if (P.flat) return airRemains(pen, col, P.flat, asym);
  const d = P.dead;
  const { U, arms } = elemRig(P, limbs);
  const swell = 1 + 0.2 * P.spread + 0.2 * P.burst + 0.6 * d, keep = 1 - 0.6 * d;
  const turn = Math.atan2(pen.sin, pen.cos), sideL = pen.screenX([1, 0, 0]);

  // funil: estreito no chão, aberto nos ombros; a borda ondula e sobe com o tempo
  const hgt = u => (0.018 + u * 0.69) * (1 - 0.45 * d);
  const mid = u => { const p = U(0.05 * Math.sin(u * 5.5 - P.spin) * (1 - u), hgt(u), 0.05 * Math.cos(u * 5.5 - P.spin) * (1 - u)); return XY(pen, p); };
  const rad = u => (0.038 + 0.19 * Math.pow(u, 1.35)) * swell;
  const side = (u, k) => { // meia-largura do lado k (+1 direita da tela); sem uma perna, o redemoinho míngua daquele lado
    const lost = (limbs.legL && k * sideL > 0.3) || (limbs.legR && k * sideL < -0.3);
    return rad(u) * (1 + 0.17 * Math.sin(u * 14 - P.spin * 2 + turn * 2 + (k > 0 ? 0 : Math.PI)) * Math.min(1, u * 3)) * (lost ? 0.4 + 0.6 * u : 1);
  };
  const funnel = (k, shift = 0) => {
    const A = [], B = [];
    for (let i = 0; i <= 18; i++) { const u = i / 18, m = mid(u), uu = clamp(u + shift * Math.sin(u * Math.PI), 0, 1); A.push([m[0] + side(uu, 1) * k, m[1]]); B.push([m[0] - side(uu, -1) * k, m[1]]); }
    return [...A, ...B.reverse()];
  };
  const F = funnel(1);

  // ombros de nuvem
  const br = 1 + 0.05 * Math.sin(ph);
  const puff = (p, s) => { const q = XY(pen, p); return [q[0], q[1], s * keep]; };
  const chest = [puff(U(0, 0.67, 0.04), 0.14 * br), puff(U(0.15, 0.72, 0.01), 0.108), puff(U(-0.15, 0.72, 0.01), 0.108), puff(U(0.24, 0.735, 0), 0.09), puff(U(-0.24, 0.735, 0), 0.09), puff(U(0, 0.75, 0.03), 0.1 * br), puff(U(0, 0.67, 0.13), 0.095 * br), puff(U(0, 0.69, -0.12), 0.1)];
  const circle = ([x, y, s]) => c => c.arc(x, y, Math.max(1e-4, s), 0, TAU);

  // braços: corrente de vento que nasce no ombro e termina em mão de nuvem com três dedos
  const limbsW = arms.filter(A => !A.lost).map(A => {
    const at = armAt(A.sh, A.el, A.hand), Q = [], core = [], swirlLine = [];
    for (let i = 0; i <= 32; i++) {
      const u = i / 32, q = XY(pen, at(u)), w = (u < 0.5 ? lerp(0.095, 0.042, u * 2) : lerp(0.042, 0.06, u * 2 - 1)) * keep;
      Q.push([q[0], q[1], w]); core.push([q[0] - w * 0.15, q[1] - w * 0.2, w * 0.42]);
      if (i >= 3 && i <= 29) swirlLine.push([q[0] + w * 0.6 * Math.sin(u * 6.5 - P.spin * 2 + A.s), q[1] + w * 0.25 * Math.cos(u * 6.5 - P.spin * 2 + A.s)]);
    }
    let across = cross3(A.dir, pen.view);
    across = Math.hypot(...across) < 0.2 ? [pen.cos, 0, -pen.sin] : unit(across);
    const fingers = [-1, 0, 1].map(k => [[0.02, 0.028, 0.038], [0.1, 0.066, 0.027], [0.16 - 0.015 * Math.abs(k), 0.075, 0.02]].map(([fw, sp, w]) => { const q = XY(pen, add3(add3(A.hand, sc3(A.dir, fw)), sc3(across, k * sp))); return [q[0], q[1], w * keep]; }));
    const palm = puff(A.hand, 0.072);
    return { A, Q, core, swirlLine, palm, fingers, hand: [circle(palm), ...fingers.map(f => c => stream(c, f))] };
  });

  const paintHand = L => {
    const [x, y, s] = L.palm, c = pen.ctx;
    c.beginPath(); c.arc(x, y, s * 0.72, Math.PI * 0.95, Math.PI * 1.75); c.strokeStyle = SKY_CORE; c.lineWidth = Math.max(0.018, pen.px); c.stroke();
  };

  pen.add(U(0, 0.5, 0), () => {
    const c = pen.ctx;
    const tails = [1, -1].map(k => { // caudas de vento que se soltam da ponta no chão e giram
      const Q = [], m = mid(0.03), reach = ((k > 0 ? 0.21 : 0.11) + 0.025 * Math.sin(P.spin * 2 + k)) * swell, rise = k > 0 ? 0.13 : 0.035;
      for (let i = 0; i <= 12; i++) { const u = i / 12; Q.push([m[0] + k * reach * Math.sin(u * 2.1), -(0.03 + rise * u * u), (0.019 * (1 - u) + 0.005) * keep]); }
      return Q;
    });
    union(pen, [k => soft(k, F), ...tails.map(Q => k => stream(k, Q)), ...chest.map(circle), ...limbsW.flatMap(L => [k => stream(k, L.Q), ...L.hand])], SKY, SKY_INK, 1.35);
    c.save(); c.globalCompositeOperation = 'source-atop';
    // camadas translúcidas: azulada, clara e o miolo quase branco
    c.beginPath(); soft(c, funnel(0.7, 0.07)); c.fillStyle = rgba(SKY_LIGHT, 0.6); c.fill();
    c.beginPath(); soft(c, funnel(0.34, -0.08)); c.fillStyle = rgba(SKY_CORE, 0.8); c.fill();
    // faixas largas que giram e sobem
    for (let j = 0; j < 4; j++) {
      const base = ((j / 4 + P.spin / TAU * 0.5 + turn / TAU) % 1 + 1) % 1;
      if (base > 0.93) continue;
      const top = [], low = [];
      for (let i = 0; i <= 14; i++) {
        const b = -1.65 + i / 14 * 3.3, u = clamp(base + (b / Math.PI) * 0.17, 0, 1), m = mid(u), w = rad(u) * 1.12;
        const x = m[0] + Math.sin(b) * w, y = m[1] + Math.cos(b) * w * 0.3, th = (0.012 + 0.052 * base) * Math.max(0, Math.cos(b * 0.9)) * keep;
        top.push([x, y - th]); low.push([x, y + th * 0.6]);
      }
      shape(pen, [...top, ...low.slice().reverse()], rgba(SKY_CORE, 0.62), { line: 0, round: true });
      path2(pen, low.slice(1, -1), rgba(SKY_INK, 0.75), pen.lw * 1.6);
    }
    // costas: o vão do redemoinho (vê-se o lado de dentro, mais escuro, com o giro lá no fundo)
    const back = pen.facing([0, 0, -1]);
    if (back > 0.25) {
      const L = [], R = [], line = [];
      for (let i = 0; i <= 12; i++) {
        const v = i / 12, u = 0.16 + v * 0.66, m = mid(u), w = rad(u) * 0.55 * Math.sin(Math.PI * v) * back, x = m[0] + 0.03 * Math.sin(v * 5 - P.spin);
        L.push([x - w, m[1]]); R.push([x + w, m[1]]); line.push([x + w * 0.65 * Math.sin(v * 13 - P.spin * 2), m[1]]);
      }
      shape(pen, [...L, ...R.reverse()], '#5b7da3', { line: 1.2, ink: '#3c5a7e', round: true });
      path2(pen, line.slice(1, -1), '#b4d0e8', 0.022);
    }
    // braços e ombros: veios claros por dentro e as curvas das nuvens
    for (const L of limbsW) { c.beginPath(); stream(c, L.core); c.fillStyle = rgba(SKY_CORE, 0.8); c.fill(); path2(pen, L.swirlLine, rgba(SKY_INK, 0.6), pen.lw * 1.5); }
    for (const [x, y, s] of [chest[1], chest[2]]) { c.beginPath(); c.arc(x, y + s * 0.12, s * 0.74, Math.PI * 1.05, Math.PI * 1.78); c.strokeStyle = rgba(SKY_CORE, 0.95); c.lineWidth = Math.max(0.022, pen.px); c.stroke(); }
    c.restore();
    for (const L of limbsW) paintHand(L);
  });
  // mão que vem à frente do corpo: redesenhada por cima, com o seu contorno
  for (const L of limbsW) if (pen.depth(L.A.hand) > 0.17) pen.add(L.A.hand, () => { union(pen, L.hand, SKY, SKY_INK, 1.2); paintHand(L); }, 0.06);
  for (const A of arms) if (A.lost) pen.add(A.sh, () => { const q = XY(pen, add3(A.sh, [A.s * 0.06, 0, 0])), Q = []; for (let i = 0; i <= 14; i++) { const u = i / 14, a = u * 6 * A.s + P.spin, k = 0.075 * (1 - u * 0.7); Q.push([q[0] + Math.cos(a) * k, q[1] + Math.sin(a) * k, 0.022 * (1 - u * 0.6)]); } union(pen, [c => stream(c, Q)], SKY_LIGHT, SKY_INK, 1); }, 0.1);

  // cabeça de nuvem com o penacho puxado para trás
  if (!limbs.head) {
    const H = U(0, 0.93, 0.05), V = (x, y, z) => [H[0] + x, H[1] + y * (1 - 0.3 * d), H[2] + z];
    const plume = [[-0.15, 0.3, 0.07], [0, 0.46, 0.15], [0.14, 0.36, 0.1]].map(([x, len, lift], i) => {
      const Q = [];
      for (let k = 0; k <= 12; k++) { const v = k / 12, q = XY(pen, V(x * (0.35 + v * 0.9) + 0.035 * Math.sin(v * 6 - P.spin + i * 2) * v, 0.045 + lift * Math.sin(v * 2.1), -0.04 - v * len)); Q.push([q[0], q[1], (0.056 * (1 - v) + 0.007) * keep]); }
      return Q;
    });
    pen.add(V(0, 0.08, -0.22), () => {
      union(pen, plume.map(Q => c => stream(c, Q)), '#c2daee', SKY_INK, 1.2);
      for (const Q of plume) path2(pen, Q.slice(1, -2).map(([x, y, s]) => [x, y - s * 0.25]), SKY_CORE, 0.018);
    });
    const head = [puff(V(0, 0, 0), 0.122), puff(V(0.078, -0.025, -0.02), 0.076), puff(V(-0.078, -0.025, -0.02), 0.076), puff(V(0, 0.062, -0.03), 0.086)];
    pen.add(H, () => {
      const c = pen.ctx;
      union(pen, head.map(circle), '#c2daee', SKY_INK, 1.3);
      for (const [x, y, s] of head) { c.beginPath(); c.arc(x, y + s * 0.14, s * 0.74, Math.PI * 1.05, Math.PI * 1.78); c.strokeStyle = SKY_CORE; c.lineWidth = Math.max(0.02, pen.px); c.stroke(); }
      for (const k of [1, -1]) pen.spot(V(k * 0.055, 0.012, 0.09), unit([k * 0.55, 0, 0.83]), 0.047, rgba('#4fdcff', 0.55), { min: 0.15 });
      elemFace(pen, V, P, { eyeCol: '#ffffff', rim: '#14406a', mouth: '#1c3458', glow: '#35d6ff', size: 1.3, dy: 0 });
    }, 0.09);
  }
  // folhas e pedrinhas em órbita, na frente e atrás do corpo
  for (let i = 0; i < 7; i++) {
    const a = P.spin + i * TAU / 7 * 3, rad2 = (0.34 + 0.06 * Math.sin(i * 2.6)) * (1 + 0.25 * P.burst + 0.5 * d), y = (0.1 + (i * 0.43 % 1) * 0.5 + 0.03 * Math.sin(P.spin * 2 + i)) * (1 - 0.8 * d) + 0.04;
    const p = [Math.sin(a) * rad2, y, Math.cos(a) * rad2];
    pen.add(p, () => {
      const q = XY(pen, p);
      if (i % 3 === 1) shape(pen, [[-0.028, 0.006], [-0.012, -0.022], [0.02, -0.018], [0.03, 0.006], [0.006, 0.022]].map(([x, y2]) => [q[0] + x, q[1] + y2]), '#8a7c68', { line: 0.9, ink: '#2e261c' });
      else leaf(pen, q[0], q[1], a * 2 + i, 0.042 + 0.008 * (i % 2), LEAVES[i % 4]);
    });
  }
  if (asym.twig) { // ◆ galho com folhas preso no ombro esquerdo
    const a = U(0.25, 0.73, -0.04), b = U(0.41, 0.8, -0.09);
    pen.add(U(0.3, 0.77, -0.05), () => twig(pen, XY(pen, a), XY(pen, b)), pen.facing([1, 0, 0]) > 0.3 ? 0.2 : 0);
  }
  if (P.swipe > 0.25 && !limbs.armL) { // lâmina de vento na frente do golpe
    const h = arms[0].hand;
    pen.add(add3(h, [0, 0, 0.16]), () => {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const a = -1.5 + i * 0.3; pts.push(XY(pen, add3(h, [Math.sin(a) * 0.3 * P.swipe, 0.03 * Math.sin(a * 2) + 0.09 * Math.cos(a) * P.swipe, 0.1 + Math.cos(a) * 0.2 * P.swipe]))); }
      for (let i = 10; i >= 0; i--) { const a = -1.5 + i * 0.3; pts.push(XY(pen, add3(h, [Math.sin(a) * 0.3 * P.swipe, 0.03 * Math.sin(a * 2) - 0.03 * Math.cos(a) * P.swipe, 0.1 + Math.cos(a) * 0.09 * P.swipe]))); }
      shape(pen, pts, SKY_CORE, { line: 1.2, ink: SKY_INK });
    }, 0.15);
  }
}

const ELEMENTS = { 'elemental-fogo': fire, 'elemental-agua': water, 'elemental-terra': earth, 'elemental-ar': air };
export const elemental = {
  paint(pen, r, o) {
    const P = elemPose(o.anim, o.t, o.ph, o.frame);
    (ELEMENTS[r.id] || fire)(pen, r, o, P);
  },
};
