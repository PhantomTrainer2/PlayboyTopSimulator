// V9 (4.3, P4): ESPANTALHOS — 'terror' (padrão: saco de estopa de olhos rasgados, chapéu caído, casaco em tiras, corvos),
// 'kakashi' (Japão: cruz de bambu, rosto へのへのもへじ escorrido, chapéu cônico, capa de palha e quimono) e 'fazenda' (olhos de
// botão, sorriso costurado, chapéu de palha, camisa xadrez e jardineira). Um desenho só (material 'vtt-scare-1' de build/crow.js),
// sem luz e sem tick: o pano, a palha e os corvos se mexem no shader.
// params: kind, seed (ausente = id da entidade; 12 variantes), crows (0..3).
// Origem nos pés, frente +Z.
import * as THREE from 'three';
import { geo, M, grp } from './kit3d.js';
import { patch, grid, stem, leafStrip, rgb, shade, prng } from './plantKit.js';
import { newScareOut, scareGeometry, scareMaterial, addCrow, texRange, atlasUV, HANG } from './crow.js';

const PI = Math.PI, TAU = PI * 2, D = PI / 180;
const SHOULDER = 1.50;
export const SCARECROW_KINDS = ['terror', 'kakashi', 'fazenda'];
export const SCARECROW_VARIANTS = 12;

const hashStr = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return h >>> 0; };
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
/** Peso do pano pendurado pela altura: 0 nos ombros, 1 na tira mais comprida. */
const hang = y => clamp01((SHOULDER - y) / HANG);

// ---------------------------------------------------------------- ajudantes de peças
/** Marca os vértices seguintes: pano/palha que balança com peso fn(p) e fase ph; null = preso. */
function sway(out, fn, ph = 0) {
  if (!fn) { out.tag.aSway = [0, 0, 0]; return; }
  out.tag.aSway = p => [clamp01(fn(p)), ph, 2];
}
/** Faz `build()` e aponta o uv do que nasceu para uma região do atlas. */
function textured(out, region, map, build) {
  const n0 = out.pos.length / 3;
  const r = build();
  texRange(out, n0, region, map);
  return r;
}
const woodMap = p => [(Math.atan2(p[2], p[0]) / TAU + 0.5 + p[0] * 0.7) % 1, ((p[1] + p[0]) * 0.55) % 1];
const clothMap = p => [((p[0] * 1.9 + p[2] * 1.3) % 1 + 1) % 1, ((p[1] * 1.7) % 1 + 1) % 1];
const strawMap = p => [((p[0] * 5.3 + p[2] * 4.1) % 1 + 1) % 1, ((p[1] * 2.3) % 1 + 1) % 1];
const white = () => [0.5, 0.5];

/** Fio/fita achatada por cima de uma superfície (costuras, cordões). `n` = normal da superfície. */
function ribbon(out, pts, width, color, n = [0, 0, 1]) {
  const P = [], T = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    let s = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
    const l = Math.hypot(...s) || 1; s = s.map(v => v / l * width / 2);
    P.push([pts[i][0] - s[0], pts[i][1] - s[1], pts[i][2] - s[2]], [pts[i][0] + s[0], pts[i][1] + s[1], pts[i][2] + s[2]]);
    if (i) { const k = i * 2; T.push([k - 2, k - 1, k], [k - 1, k + 1, k]); }
  }
  textured(out, 'white', white, () => patch(out, P, T, rgb(color), { up: n }));
}

/** Tufo de palha: n fios curvos a partir de `at`, apontando em volta da direção (yaw, el). */
function straw(out, R, at, { n, yaw, arc, el, len = [0.12, 0.32], width = 0.015, droop = 0.7, colors, weight = null, grow = 0.28 }) {
  for (let i = 0; i < n; i++) {
    const a = at.map((v, k) => v + (R() - 0.5) * (k === 1 ? 0.025 : 0.04));
    const l = len[0] + (len[1] - len[0]) * R();
    if (weight) sway(out, p => weight(a) + grow * Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) / len[1], R());
    else sway(out, null);
    const c = colors[(R() * colors.length) | 0];
    textured(out, 'straw', strawMap, () => leafStrip(out, {
      base: a, yaw: yaw + (R() - 0.5) * arc, el: el[0] + (el[1] - el[0]) * R(), len: l, width: width * (0.7 + 0.6 * R()), droop: droop * (0.4 + R()), fold: 0,
      segs: 2, cols: 2, both: false, twist: (R() - 0.5) * 2.5, color: shade(c, 0.85 + 0.3 * R()), dark: 0.15, profile: s => s >= 1 ? 0 : 1 - s * 0.45,
    }));
  }
}

/** Painel de pano em grade: at(u, v) → ponto (v 0 = alto); furos pulam células; bordas tremidas. */
function panel(out, R, { at, cols, rows, color, up, holes = [], jitter = 0.008, region = 'cloth', weight = p => hang(p[1]), shadeAt = null }) {
  const P = [], C = [], U = [], T = [], c = rgb(color);
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    const u = j / cols, v = i / rows, p = at(u, v), edge = i === rows || j === 0 || j === cols ? 1.8 : 1;
    p[0] += (R() - 0.5) * jitter * 2 * edge; p[1] += (R() - 0.5) * jitter * 2 * edge; p[2] += (R() - 0.5) * jitter;
    P.push(p);
    C.push(shade(c, (0.82 + 0.3 * R()) * (shadeAt ? shadeAt(u, v) : 1) * (i === rows ? 0.72 : 1)));
    U.push(atlasUV(region, u * 0.95 + 0.02, v * 0.95 + 0.02));
  }
  const W = cols + 1;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * W + j, b = a + 1, d = a + W, e = d + 1;
    const hole = holes.find(h => h[0] === i && h[1] === j);
    if (!hole) { T.push([a, d, b], [b, d, e]); continue; }
    // furo: só quatro cantos repuxados para dentro (borda rasgada, sem recorte quadrado)
    const mid = [0, 1, 2].map(k => (P[a][k] + P[b][k] + P[d][k] + P[e][k]) / 4);
    for (const [p, q] of [[a, b], [b, e], [e, d], [d, a]]) {
      const t = 0.3 + R() * 0.4, m = [0, 1, 2].map(k => P[p][k] + (P[q][k] - P[p][k]) * t), in_ = 0.2 + R() * 0.45;
      P.push(m.map((v, k) => v + (mid[k] - v) * in_)); C.push(shade(c, 0.5)); U.push(U[p]);
      T.push([p, P.length - 1, q]);
    }
  }
  sway(out, weight, R());
  patch(out, P, T, C, { up, uv: U });
}

/** Tira de barra rasgada, pendurada de x0..x1 na altura y0, com pontas desiguais. */
function tatter(out, R, { x0, x1, y0, len, z, color, up }) {
  const c = rgb(color), rows = 3, P = [], C = [], U = [], T = [], drift = (R() - 0.5) * 0.07;
  for (let i = 0; i <= rows; i++) {
    const v = i / rows, k = 1 - v * 0.6, mx = (x0 + x1) / 2 + drift * v, hw = (x1 - x0) / 2 * k;
    for (const s of [-1, 1]) {
      const y = y0 - len * v * (i === rows ? (s < 0 ? 1 : 0.62 + R() * 0.3) : 1) + (i ? (R() - 0.5) * 0.02 : 0);
      P.push([mx + s * hw + (i ? (R() - 0.5) * 0.02 : 0), y, z + Math.sin(v * 4 + x0 * 20) * 0.016 * v]);
      C.push(shade(c, (0.95 - v * 0.3) * (0.85 + 0.3 * R())));
      U.push(atlasUV('cloth', 0.2 + (s + 1) * 0.12, 0.3 + v * 0.6));
    }
    if (i) { const n = i * 2; T.push([n - 2, n, n - 1], [n - 1, n, n + 1]); }
  }
  sway(out, p => hang(p[1]), R());
  patch(out, P, T, C, { up, uv: U });
}

/** Remendo com pontos em volta. */
function patchCloth(out, R, { x, y, z, w, h, rot, color, up, region = 'cloth' }) {
  const c = Math.cos(rot), s = Math.sin(rot), pt = (u, v, dz = 0) => [x + u * w * c - v * h * s, y + u * w * s + v * h * c, z + dz * up[2]];
  sway(out, p => hang(p[1]), R());
  const P = [pt(-0.5, 0.5), pt(0.5, 0.45), pt(-0.45, -0.5), pt(0.55, -0.55)];
  patch(out, P, [[0, 2, 1], [1, 2, 3]], rgb(color), { up, uv: [atlasUV(region, 0.1, 0.1), atlasUV(region, 0.6, 0.1), atlasUV(region, 0.1, 0.6), atlasUV(region, 0.6, 0.6)] });
  for (const [u, v, du, dv] of [[-0.5, -0.05, 1, 0], [0.5, 0.1, 1, 0], [-0.2, 0.5, 0, 1], [0.22, 0.48, 0, 1], [0.04, -0.52, 0, 1]])
    ribbon(out, [pt(u - du * 0.16, v - dv * 0.2, 0.004), pt(u + du * 0.16, v + dv * 0.2, 0.004)], 0.007, '#1c1410', up);
}

/** Manga larga e enrugada ao longo da travessa (s = lado). Peso do balanço: 0 no ombro, 0,5 no punho. */
function sleeve(out, R, { s, yBar, color, rx0, rx1, ry0, ry1, drop = 0.045, region = 'cloth' }) {
  const rows = [], cols = [], uvs = [], N = 7, c = rgb(color), L = 3;
  for (let i = 0; i <= L; i++) {
    const t = i / L, x = s * (rx0 + (rx1 - rx0) * t), ry = ry0 + (ry1 - ry0) * t, cy = yBar(x) - ry + 0.04 - drop * t;
    const row = [], cr = [], ur = [];
    for (let j = 0; j < N; j++) {
      const a = j / N * TAU, wr = 1 + Math.sin(t * 11 + j * 2.3) * 0.13 + (R() - 0.5) * 0.14;
      let px = x + (R() - 0.5) * 0.012, py = cy + Math.sin(a) * ry * (Math.sin(a) > 0 ? 0.55 : wr), pz = Math.cos(a) * ry * 0.78 * wr;
      if (i === L) { px += s * (R() - 0.65) * 0.085; py += (R() - 0.5) * 0.02; }       // punho esfiapado
      row.push([px, py, pz]); cr.push(shade(c, (0.8 + 0.32 * R()) * (Math.sin(a) < -0.5 ? 0.72 : 1) * (i === L ? 0.7 : 1)));
      ur.push(atlasUV(region, Math.abs(j / N * 2 - 1) * 0.9 + 0.05, t * 0.9 + 0.05));
    }
    rows.push(row); cols.push(cr); uvs.push(ur);
  }
  sway(out, p => 0.5 * clamp01((Math.abs(p[0]) - rx0) / (rx1 - rx0)), s < 0 ? 0.15 : 0.55);
  if (s > 0) { for (const a of [rows, cols, uvs]) for (const r of a) r.reverse(); }   // normal para fora
  grid(out, rows, cols, { closed: true, uvs });
}

/** Dedos de graveto tortos. */
function twigHand(out, R, at, s) {
  sway(out, () => 0.5, s < 0 ? 0.15 : 0.55);
  for (let f = 0; f < 4; f++) {
    const spread = (f - 1.5) * 0.5 + (R() - 0.5) * 0.3, len = 0.14 + R() * 0.08;
    const p1 = [at[0] + s * len * 0.55, at[1] - len * 0.25 + Math.sin(spread) * len * 0.4, at[2] + Math.cos(spread * 2) * 0.01 + spread * 0.035];
    const p2 = [p1[0] + s * len * 0.3 + (R() - 0.5) * 0.02, p1[1] - len * (0.35 + R() * 0.3), p1[2] + spread * 0.04 + (R() - 0.3) * 0.04];
    textured(out, 'wood', woodMap, () => stem(out, { pts: [at, p1, p2], r0: 0.011, r1: 0.0025, sides: 3, color: '#4b3a2a', tip: '#2e2218' }));
  }
}

/** Cordão em volta de um eixo vertical (amarra do pescoço, laçadas na estaca). */
function ropeRing(out, cx, cy, cz, r, color, tilt = 0, n = 10, th = 0.009) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const a = i / n * TAU; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * tilt + (i % 2) * 0.004, cz + Math.sin(a) * r * 0.86]); }
  textured(out, 'straw', strawMap, () => stem(out, { pts, r0: th, r1: th, sides: 3, color }));
}

// ---------------------------------------------------------------- estaca, travessa e cordas
function frame(out, R, V) {
  const bamboo = V.kind === 'kakashi';
  const c0 = bamboo ? '#6f6a34' : '#4b3a2a', c1 = bamboo ? '#a89a55' : '#6a543c';
  const yBar = x => 1.52 + x * Math.tan(V.bar);
  sway(out, null);
  textured(out, 'wood', woodMap, () => {
    const w = bamboo ? 0.25 : 1;
    stem(out, {
      pts: [[0, -0.03, 0], [0.038 * w, 0.42, -0.012 * w], [0.012 * w, 0.82, 0.006 * w], [-0.026 * w, 1.16, 0], [0.006 * w, 1.55, -0.040], [-0.008 * w, 1.95, -0.095], [0.016 * w, 2.30, -0.11]],
      r0: bamboo ? 0.046 : 0.056, r1: bamboo ? 0.036 : 0.031, sides: bamboo ? 6 : 5, color: c0, tip: c1, cap: true, jag: bamboo ? 0.01 : 0.07, knots: bamboo ? 1 : 0,
    });
    // travessa levemente arqueada, pontas lascadas
    const z = -0.02;
    for (const s of [-1, 1]) stem(out, {
      pts: [[0, yBar(0), z - 0.012], [s * 0.3, yBar(s * 0.3) + 0.012, z], [s * 0.56, yBar(s * 0.56) + 0.004, z - 0.008], [s * 0.775, yBar(s * 0.775) - 0.012, z - 0.018]],
      r0: bamboo ? 0.032 : 0.036, r1: bamboo ? 0.028 : 0.025, sides: bamboo ? 5 : 4, color: c0, tip: c1, cap: true, jag: bamboo ? 0.006 : 0.035, knots: bamboo ? 1 : 0,
    });
    // tocos de galho na estaca
    if (!bamboo) for (const [y, a] of [[0.55, 0.4], [1.02, 3.4]]) stem(out, { pts: [[0.02, y, 0], [0.02 + Math.cos(a) * 0.075, y + 0.06, Math.sin(a) * 0.075], [0.02 + Math.cos(a) * 0.11, y + 0.13, Math.sin(a) * 0.09]], r0: 0.022, r1: 0.008, sides: 3, color: c0, tip: c1, cap: true });
  });
  // amarra em X (dos dois lados) com pontas esfiapadas
  const rope = '#a08a5c';
  for (const zz of [0.036]) for (const s of [-1, 1]) textured(out, 'straw', strawMap, () => stem(out, { pts: [[-0.065 * s, yBar(0) + 0.072, zz * 0.55], [0, yBar(0) + 0.004, zz + (s > 0 ? 0.008 : -0.002)], [0.068 * s, yBar(0) - 0.068, zz * 0.55]], r0: 0.009, r1: 0.009, sides: 3, color: rope }));
  ropeRing(out, -0.022, 1.405, -0.015, 0.058, rope, 0.012, 6);
  ropeRing(out, -0.008, 0.98, -0.004, 0.06, rope, -0.016, 6);
  straw(out, R, [0.04, 1.40, 0.035], { n: 3, yaw: PI / 2, arc: 2, el: [-1.5, -1.0], len: [0.08, 0.17], width: 0.006, droop: 0.2, colors: [rgb(rope)], weight: () => 0.05 });
  straw(out, R, [-0.05, 0.98, 0.04], { n: 3, yaw: PI / 2, arc: 2, el: [-1.5, -1.0], len: [0.1, 0.2], width: 0.006, droop: 0.2, colors: [rgb(rope)], weight: () => 0.3 });
  sway(out, null);
  return yBar;
}

// ---------------------------------------------------------------- cabeça de saco
/** Perfil [y, rx, rz] do saco (y a partir do centro da cabeça). */
const SACK = [[-0.222, 0.098, 0.085], [-0.178, 0.054, 0.052], [-0.140, 0.112, 0.090], [-0.095, 0.150, 0.115], [-0.052, 0.156, 0.118], [-0.008, 0.150, 0.114], [0.040, 0.143, 0.110], [0.090, 0.128, 0.098], [0.136, 0.106, 0.072], [0.172, 0.090, 0.024]];
const FRONT_Z = 0.102;
function sackAt(y) {
  let i = 0; while (i < SACK.length - 2 && y > SACK[i + 1][0]) i++;
  const a = SACK[i], b = SACK[i + 1], t = clamp01((y - a[0]) / (b[0] - a[0]));
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
const EYES = [[-0.060, 0.022, 0.040, 0.036], [0.064, 0.016, 0.052, 0.046]];
/** z da frente do saco em (x, y): achatada, com os olhos afundados 2 cm. */
function faceZ(x, y, sunk) {
  const [rx, rz] = sackAt(y), k = clamp01(1 - (x / rx) * (x / rx));
  let z = Math.min(Math.sqrt(k) * rz * 1.06, FRONT_Z + 0.012 * (1 - Math.abs(x) / 0.16));
  if (sunk) for (const [ex, ey, ax, ay] of EYES) { const d = Math.hypot((x - ex) / ax, (y - ey) / ay); if (d < 1) z -= 0.022 * Math.min(1, (1 - d) * 2.4); }
  return z;
}

/** Cabeça de saco (coordenadas próprias, centro na origem). kind muda o rosto. */
function sackHead(out, R, V) {
  const region = V.kind === 'fazenda' ? 'farm' : V.kind === 'kakashi' ? 'kakashi' : 'face';
  const tint = V.kind === 'kakashi' ? '#d8d3c2' : V.kind === 'fazenda' ? '#cfa968' : '#b59b6a';
  const sunk = V.kind === 'terror';
  const front = [-100, -76, -56, -40, -26, -12, 0, 12, 26, 40, 56, 76, 100], back = [100, 153, 207, 260];
  // fileiras a mais na altura dos olhos e da boca: sem elas o afundado vira degrau
  const prof = SACK.concat([0.018].map(y => [y, ...sackAt(y)])).sort((a, b) => a[0] - b[0]);
  const n = prof.length - 1;
  for (const [angles, isFront] of [[front, true], [back, false]]) {
    const rows = [], cols = [], uvs = [];
    prof.forEach(([y, rx, rz], i) => {
      const row = [], cr = [], ur = [];
      for (const deg of angles) {
        const a = deg * D, sn = Math.sin(a), cs = Math.cos(a);
        const lump = 1 + Math.sin(deg * 0.11 + y * 19) * 0.035 + Math.sin(deg * 0.047 - y * 31) * 0.03;
        let x = sn * rx * lump, yy = y, z = cs * rz * lump;
        if (i >= n - 1) { const corner = Math.pow(Math.abs(sn), 4); yy += corner * (i === n ? 0.006 : 0.003) * (sn > 0 ? 1.15 : 0.85); x += Math.sign(sn) * corner * (i === n ? 0.008 : 0.003); }   // as duas pontas de pano
        if (i === 0) yy += Math.sin(deg * 0.21) * 0.018;                        // boca do saco desfiada
        if (isFront && i > 1 && i < n - 1 && Math.abs(deg) <= 80) z = faceZ(x, y, sunk);
        row.push([x, yy, z]);
        let k = (i === 1 || i === 2 ? 0.6 + 0.35 * (Math.abs(deg % 40) / 40) : 1) * (0.9 + 0.2 * R()) * (i < 3 ? 0.82 : 1);
        if (sunk && isFront) for (const [ex, ey, ax, ay] of EYES) if (Math.hypot((x - ex) / ax, (y - ey) / ay) < 0.7) k *= 0.6;
        cr.push(shade(tint, k));
        ur.push(isFront ? atlasUV(region, x / 0.34 + 0.5, 0.5 - y / 0.40) : atlasUV('burlap', (deg - 100) / 160, 0.5 - y / 0.44));
      }
      rows.push(row); cols.push(cr); uvs.push(ur);
    });
    grid(out, rows, cols, { uvs });
  }

  const s = (x, y, lift = 0.006) => [x, y, faceZ(x, y, false) + lift];
  if (V.kind === 'terror') {
    // fios desfiados nas bordas dos olhos
    for (const [ex, ey, ax, ay] of EYES) for (let i = 0; i < 7; i++) {
      const a = i / 7 * TAU + R(), r0 = 0.8, r1 = 1.3 + R() * 0.45;
      const p = s(ex + Math.cos(a) * ax * r0, ey + Math.sin(a) * ay * r0, 0.001), q = [ex + Math.cos(a + 0.15) * ax * r1, ey + Math.sin(a + 0.15) * ay * r1, p[2] + 0.014 + R() * 0.014];
      textured(out, 'straw', strawMap, () => patch(out, [[p[0] - 0.003, p[1], p[2]], [p[0] + 0.003, p[1], p[2]], q], [[0, 1, 2]], shade(tint, 0.55 + R() * 0.7), { up: [0, 0, 1] }));
    }
    // boca costurada: linha grossa torta e 6 pontos cruzando
    const M2 = [[-0.078, -0.070], [-0.052, -0.084], [-0.022, -0.074], [0.008, -0.084], [0.036, -0.068], [0.058, -0.064], [0.082, -0.034]];
    ribbon(out, M2.map(([x, y]) => s(x, y, 0.007)), 0.0055, '#1c1410');
    for (let i = 0; i < 6; i++) {
      const [x0, y0] = M2[i], [x1, y1] = M2[i + 1], x = (x0 + x1) / 2, y = (y0 + y1) / 2, tl = (R() - 0.5) * 0.014;
      ribbon(out, [s(x - 0.008 + tl, y + 0.026, 0.009), s(x, y, 0.014), s(x + 0.008 - tl, y - 0.026, 0.009)], 0.0065, '#1c1410');
    }
    // costura vertical da testa
    ribbon(out, [s(-0.012, 0.05, 0.005), s(-0.008, 0.09, 0.006), s(-0.014, 0.135, 0.006)], 0.005, '#2a1c0e');
    for (let i = 0; i < 4; i++) ribbon(out, [s(-0.028, 0.062 + i * 0.022, 0.008), s(0.004, 0.070 + i * 0.022, 0.008)], 0.0045, '#1c1410');
  }
  if (V.kind !== 'kakashi') {
    // remendo na bochecha, com pontos
    const c = V.kind === 'fazenda' ? '#b0603c' : '#8d7547', px = 0.082, py = -0.052, q = [[-0.032, 0.026], [0.03, 0.032], [-0.028, -0.028], [0.034, -0.022]];
    const P = q.map(([dx, dy]) => s(px + dx, py + dy, 0.0045));
    textured(out, 'burlap', p => [(p[0] * 7) % 1, (p[1] * 7 + 2) % 1], () => patch(out, P, [[0, 2, 1], [1, 2, 3]], rgb(c), { up: [0, 0, 1] }));
    for (const [a, b, t] of [[0, 1, 0.35], [1, 3, 0.55], [3, 2, 0.4], [2, 0, 0.6], [0, 1, 0.78]]) {
      const mx = q[a][0] + (q[b][0] - q[a][0]) * t, my = q[a][1] + (q[b][1] - q[a][1]) * t;
      ribbon(out, [s(px + mx * 0.72, py + my * 0.72, 0.008), s(px + mx * 1.34, py + my * 1.34, 0.008)], 0.004, '#1c1410');
    }
  }
}

// ---------------------------------------------------------------- chapéus
/** Aba e copa a partir de um perfil; devolve o ponto do topo (coordenadas do chapéu). */
function hat(out, R, { r0 = 0.122, brim, sides = 18, droop, tears = [], crown, colors, band, region = 'burlap', brimMid = 0.55, bent = [0, 0], dent = 0, holes = [] }) {
  const [dark, light] = colors;
  const outer = Array.from({ length: sides }, (_, j) => {
    const a = j / sides * TAU;
    let r = brim[0] + (brim[1] - brim[0]) * R();
    if (tears.includes(j)) r = r0 + 0.035;
    return [a, r, -droop(a) - (R() - 0.5) * 0.03];
  });
  const mapB = (a, r) => atlasUV(region, 0.5 + Math.cos(a) * r * 1.35, 0.5 + Math.sin(a) * r * 1.35);
  const rows = [], cols = [], uvs = [];
  for (const t of [0, brimMid, 1]) {
    rows.push(outer.map(([a, r, y]) => { const rr = r0 + (r - r0) * t; return [Math.sin(a) * rr, y * Math.pow(t, 1.4) + (t === brimMid ? 0.008 : 0), Math.cos(a) * rr]; }));
    cols.push(outer.map(() => shade(t === 1 ? dark : light, 0.8 + 0.3 * R())));
    uvs.push(outer.map(([a, r]) => mapB(a, r0 + (r - r0) * t)));
  }
  sway(out, null);
  grid(out, rows, cols, { closed: true, uvs, up: [0, 1, 0] });
  // copa amassada
  const C = [], CC = [], CU = [], N = 10;
  crown.forEach(([y, r], i) => {
    const k = i / (crown.length - 1);
    C.push(Array.from({ length: N }, (_, j) => { const a = j / N * TAU, rr = r * (1 + (R() - 0.5) * 0.16); return [Math.sin(a) * rr + bent[0] * k * k, y + (R() - 0.5) * 0.02 * k, Math.cos(a) * rr + bent[1] * k * k]; }));
    CC.push(Array.from({ length: N }, () => shade(i === 0 ? dark : light, 0.8 + 0.3 * R())));
    CU.push(Array.from({ length: N }, (_, j) => atlasUV(region, Math.abs(j / N * 2 - 1), k * 0.9)));
  });
  grid(out, C, CC, { closed: true, uvs: CU });
  const last = C[C.length - 1], yTop = crown[crown.length - 1][0], mid = [bent[0], yTop - dent, bent[1]];
  const P = [mid, ...last], T = [];
  for (let j = 0; j < N; j++) if (!holes.includes(j)) T.push([0, 1 + j, 1 + (j + 1) % N]);
  textured(out, region, p => [(p[0] * 2.6 + 0.5) % 1, (p[2] * 2.6 + 0.5) % 1], () => patch(out, P, T, shade(light, 0.92), { up: [0, 1, 0] }));
  if (band) {
    const at = y => { let i = 0; while (i < crown.length - 2 && y > crown[i + 1][0]) i++; const [a, b] = [crown[i], crown[i + 1]]; return a[1] + (b[1] - a[1]) * clamp01((y - a[0]) / (b[0] - a[0])); };
    const bandRows = [0.012, 0.052].map(y => Array.from({ length: N }, (_, j) => { const a = j / N * TAU, rr = at(y) * 1.1; return [Math.sin(a) * rr, y + Math.sin(a * 2) * 0.004, Math.cos(a) * rr]; }));
    textured(out, 'cloth', clothMap, () => grid(out, bandRows, rgb(band), { closed: true }));
  }
  // ponto sobre a face (linha i, coluna j) da copa, `lift` para fora
  const on = (i, j, u, v, lift) => {
    const l = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t);
    const p = l(l(C[i][j], C[i][(j + 1) % N], u), l(C[i + 1][j], C[i + 1][(j + 1) % N], u), v), d = Math.hypot(p[0], p[2]) || 1;
    return [p[0] + p[0] / d * lift, p[1] + lift * 0.5, p[2] + p[2] / d * lift];
  };
  return { top: mid, outer, r0, on };
}

// ---------------------------------------------------------------- montagem de cada tipo
function scarecrowBody(out, R, V, yBar) {
  const coat = V.coat, up = [0, 0, 1], bk = [0, 0, -1];
  const farm = V.kind === 'fazenda';
  // cintura apertada pela amarra e barra aberta: de lado o corpo deixa de ser uma tábua
  const mid = farm ? 1.09 : 1.15, waist = y => Math.exp(-(((y - mid) / 0.11) ** 2));
  const kz = y => 1 - 0.4 * waist(y) + 0.14 * clamp01((mid - 0.08 - y) / 0.07);
  const fit = f => (u, v) => { const [x, y, z] = f(u, v); return [x * (1 - 0.14 * waist(y)), y, z * kz(y)]; };
  // camisa (aparece na abertura do casaco)
  const shirt = farm ? V.shirt : '#8f8670';
  panel(out, R, {
    cols: 2, rows: 4, color: shirt, up, region: farm ? 'plaid' : 'cloth', weight: p => hang(p[1]),
    at: fit((u, v) => { const x = (u - 0.5) * (0.24 + v * 0.06), y0 = yBar(x) + 0.028, y = y0 + (0.95 - y0) * v; return [x, y, v < 0.12 ? 0.03 : 0.084 + Math.sin(u * 9 + v * 7) * 0.012 * v]; }),
  });
  if (!farm) {
    // casaco aberto: duas frentes em V, costas e laterais
    for (const s of [-1, 1]) panel(out, R, {
      cols: 4, rows: 5, color: coat, up, holes: s < 0 ? [[2, 1], [3, 2]] : [[2, 2]],
      at: fit((u, v) => {
        const inner = 0.045 + v * 0.075, outer = 0.255 + v * 0.055, x = s * (inner + (outer - inner) * u), y0 = yBar(x) + 0.042, y = y0 + (1.0 - y0) * v;
        return [x, y, v < 0.1 ? 0.03 : 0.108 + Math.sin(u * 8.5 + s * 2 + v * 3) * 0.026 * v - (u > 0.85 ? 0.032 : 0)];
      }),
      shadeAt: (u, v) => u < 0.01 ? 0.6 : 1 - 0.28 * v + Math.sin(u * 8.5 + v * 3) * 0.14 * v,
    });
    panel(out, R, {
      cols: 4, rows: 4, color: coat, up: bk, holes: [[2, 2]],
      at: fit((u, v) => { const x = (u - 0.5) * (0.54 + v * 0.08), y0 = yBar(x) + 0.042, y = y0 + (1.0 - y0) * v; return [x, y, v < 0.1 ? -0.064 : -0.12 - Math.sin(u * 11 + v * 2) * 0.028 * v]; }),
      shadeAt: (u, v) => 1 - 0.3 * v + Math.sin(u * 11) * 0.12 * v,
    });
    for (const s of [-1, 1]) panel(out, R, {
      cols: 1, rows: 3, color: coat, up: [s, 0, 0],
      at: fit((u, v) => [s * (0.268 + v * 0.045), yBar(s * 0.26) - 0.13 - v * (yBar(s * 0.26) - 1.13), 0.1 - u * 0.212]),
      shadeAt: () => 0.75,
    });
    // gola virada
    sway(out, null);
    for (const s of [-1, 1]) textured(out, 'cloth', clothMap, () => patch(out, [[s * 0.03, yBar(0) + 0.07, 0.055], [s * 0.15, yBar(s * 0.15) + 0.05, 0.075], [s * 0.052, yBar(0) - 0.14, 0.112], [s * 0.135, yBar(s * 0.13) - 0.07, 0.104]], [[0, 2, 1], [1, 2, 3]], shade(coat, 1.35), { up }));
    // 7 tiras de barra, de 0,15 a 0,50 m
    const L = V.tatters;
    [[-0.31, -0.215, 0.1], [-0.215, -0.10, 0.116], [0.105, 0.205, 0.114], [0.205, 0.315, 0.097]].forEach(([x0, x1, z], i) => tatter(out, R, { x0, x1, y0: 1.012, len: L[i], z: z * kz(1.012), color: coat, up }));
    [[-0.3, -0.11], [-0.11, 0.09], [0.09, 0.3]].forEach(([x0, x1], i) => tatter(out, R, { x0, x1, y0: 1.012, len: L[4 + i], z: -0.122 * kz(1.012), color: coat, up: bk }));
    patchCloth(out, R, { x: -0.16, y: 1.16, z: 0.14 * kz(1.16), w: 0.095, h: 0.085, rot: 0.3, color: V.patches[0], up });
    patchCloth(out, R, { x: 0.185, y: 1.32, z: 0.135 * kz(1.32), w: 0.075, h: 0.09, rot: -0.2, color: V.patches[1], up });
    patchCloth(out, R, { x: 0.08, y: 1.19, z: -0.152 * kz(1.19), w: 0.14, h: 0.12, rot: 0.15, color: V.patches[2], up: bk });
  } else {
    // camisa xadrez nas costas e laterais + jardineira
    panel(out, R, { cols: 4, rows: 4, color: V.shirt, up: bk, region: 'plaid', at: fit((u, v) => { const x = (u - 0.5) * (0.52 + v * 0.03), y0 = yBar(x) + 0.042, y = y0 + (1.02 - y0) * v; return [x, y, v < 0.1 ? -0.056 : -0.112 - Math.sin(u * 11 + v * 2) * 0.012]; }) });
    for (const s of [-1, 1]) {
      panel(out, R, { cols: 3, rows: 4, color: V.shirt, up, region: 'plaid', at: fit((u, v) => { const x = s * (0.10 + u * 0.165), y0 = yBar(x) + 0.04, y = y0 + (1.02 - y0) * v; return [x, y, v < 0.1 ? 0.03 : 0.1 + Math.sin(u * 7 + v * 4) * 0.01]; }) });
      panel(out, R, { cols: 2, rows: 3, color: V.shirt, up: [s, 0, 0], region: 'plaid', at: fit((u, v) => [s * (0.262 + v * 0.02 + Math.sin(u * PI) * 0.02), yBar(s * 0.26) - 0.12 - v * (yBar(s * 0.26) - 1.14), 0.1 - u * 0.205]), shadeAt: () => 0.8 });
    }
    // peitilho, saia da calça (frente e costas) e alças
    panel(out, R, { cols: 3, rows: 3, color: coat, up, jitter: 0.004, at: fit((u, v) => [(u - 0.5) * (0.24 + v * 0.05), 1.34 - v * 0.24, 0.124 + Math.sin(u * PI) * 0.014]) });
    for (const [z, u2, zs] of [[0.118, up, 1], [-0.128, bk, -1]]) panel(out, R, { cols: 6, rows: 3, color: coat, up: u2, at: fit((u, v) => [(u - 0.5) * (0.53 + v * 0.05), 1.10 - v * 0.30, z + zs * Math.sin(u * 13) * 0.012 * v]), shadeAt: (u, v) => 1 - 0.2 * v });
    for (const s of [-1, 1]) panel(out, R, { cols: 1, rows: 2, color: coat, up: [s, 0, 0], at: fit((u, v) => [s * (0.263 + v * 0.025), 1.10 - v * 0.30, 0.118 - u * 0.246]), shadeAt: () => 0.78 });
    sway(out, p => hang(p[1]), 0.3);
    for (const s of [-1, 1]) {
      textured(out, 'cloth', clothMap, () => patch(out, [[s * 0.095, 1.33, 0.14 * kz(1.33)], [s * 0.13, 1.33, 0.136 * kz(1.33)], [s * 0.15, yBar(s * 0.15) + 0.05, 0.05], [s * 0.19, yBar(s * 0.19) + 0.048, 0.046]], [[0, 1, 2], [1, 3, 2]], shade(coat, 1.1), { up }));
      textured(out, 'white', white, () => patch(out, [[s * 0.112, 1.338, 0.148 * kz(1.33)], [s * 0.126, 1.325, 0.148 * kz(1.33)], [s * 0.112, 1.312, 0.148 * kz(1.33)], [s * 0.098, 1.325, 0.148 * kz(1.33)]], [[0, 1, 2], [0, 2, 3]], rgb('#c8a14a'), { up }));
    }
    for (const [x0, x1, i] of [[-0.29, -0.09, 0], [0.09, 0.29, 1]]) tatter(out, R, { x0, x1, y0: 0.81, len: 0.12 + V.tatters[i] * 0.3, z: 0.118 * kz(0.81), color: coat, up });
    patchCloth(out, R, { x: -0.14, y: 0.94, z: 0.134 * kz(0.94), w: 0.11, h: 0.1, rot: 0.2, color: V.patches[0], up });
    patchCloth(out, R, { x: 0.13, y: 1.02, z: 0.134 * kz(1.02), w: 0.08, h: 0.075, rot: -0.25, color: V.patches[1], up });
    patchCloth(out, R, { x: 0.02, y: 0.98, z: -0.146 * kz(0.98), w: 0.14, h: 0.11, rot: 0.1, color: V.patches[2], up: bk });
    // corda na cintura
    for (const [z, nz] of [[0.172 * kz(1.08), 1], [-0.184 * kz(1.08), -1]]) ribbon(out, [[-0.232, 1.085, z - 0.01 * nz], [-0.09, 1.07, z], [0.09, 1.075, z], [0.232, 1.09, z - 0.01 * nz]], 0.022, '#a08a5c', [0, 0, nz]);
  }
  for (const s of [-1, 1]) {
    sleeve(out, R, { s, yBar, color: farm ? V.shirt : coat, rx0: 0.205, rx1: 0.60, ry0: 0.094, ry1: farm ? 0.074 : 0.103, region: farm ? 'plaid' : 'cloth' });
    if (!farm && s > 0) patchCloth(out, R, { x: 0.40, y: yBar(0.40) - 0.09, z: 0.082, w: 0.085, h: 0.08, rot: 0.5, color: V.patches[2], up });
  }
}

/** Palha e mãos de graveto (comuns a todos). */
function scarecrowStraw(out, R, V, yBar) {
  const colors = V.kind === 'terror' ? [rgb('#c9a64a'), rgb('#8d7330'), rgb('#b08f3c')] : V.kind === 'kakashi' ? [rgb('#a89458'), rgb('#7c6b38')] : [rgb('#e0bc52'), rgb('#c9a03a'), rgb('#efd070')];
  const cuffN = V.kind === 'fazenda' ? 16 : V.kind === 'kakashi' ? 9 : 12;
  for (const s of [-1, 1]) {
    const at = [s * 0.57, yBar(s * 0.57) - 0.085, 0];
    straw(out, R, at, { n: cuffN, yaw: s > 0 ? 0 : PI, arc: 2.2, el: [-1.05, 0.25], len: [0.12, 0.26], droop: 0.9, colors, weight: () => 0.47 });
    if (V.kind !== 'fazenda') twigHand(out, R, [s * 0.575, yBar(s * 0.575) - 0.05, 0.01], s);
  }
  // gola
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * TAU + R() * 0.3, at = [Math.sin(a) * 0.055, 1.565, 0.01 + Math.cos(a) * 0.05];
    straw(out, R, at, { n: 1, yaw: PI / 2 - a, arc: 0.6, el: [-0.75, 0.05], len: [0.12, 0.22], droop: 0.8, colors, weight: () => 0, grow: 0.08 });
  }
  // rasgo do peito
  straw(out, R, [0.035, 1.27, 0.085], { n: 10, yaw: PI / 2, arc: 2.6, el: [-0.9, 0.55], len: [0.12, 0.24], droop: 0.8, colors, weight: p => hang(p[1]) });
  // barra
  const yHem = V.kind === 'fazenda' ? 0.82 : 1.02;
  for (let i = 0; i < 5; i++) straw(out, R, [-0.2 + i * 0.1, yHem, (i % 2 ? 0.05 : -0.05)], { n: 2, yaw: PI / 2 + (i % 2 ? 0 : PI), arc: 2.4, el: [-1.5, -1.05], len: [0.16, 0.32], width: 0.018, droop: 0.3, colors, weight: p => hang(p[1]) });
  sway(out, null);
}

/** Capa de palha (mino) do kakashi: fiadas de folhas de palha sobre os ombros. */
function mino(out, R, yBar) {
  const cols = [rgb('#a89458'), rgb('#7c6b38'), rgb('#c2ac6a'), rgb('#6a5a30')];
  for (const [y, rad, len, n] of [[0.035, 0.11, 0.27, 19], [-0.11, 0.2, 0.33, 21]]) for (let i = 0; i < n; i++) {
    const a = i / n * TAU + R() * 0.12, sx = Math.sin(a) * rad * 1.75, sz = Math.cos(a) * rad * 0.62;
    const at = [sx, yBar(sx) + y + (R() - 0.5) * 0.03, sz + 0.0];
    const w0 = hang(at[1]);
    sway(out, p => w0 + Math.max(0, at[1] - p[1]) * 0.75, R());
    textured(out, 'straw', strawMap, () => leafStrip(out, {
      base: at, yaw: Math.atan2(Math.cos(a) * 1.5, Math.sin(a)), el: -0.5 - R() * 0.35, len: len * (0.7 + R() * 0.6), width: 0.062 + R() * 0.03, droop: 0.9, fold: 0, segs: 2, cols: 2, both: false,
      twist: (R() - 0.5) * 0.8, color: shade(cols[(R() * cols.length) | 0], 0.8 + 0.35 * R()), tip: '#4a3c1c', dark: 0.2, profile: s => s >= 1 ? 0.12 : 1 - s * 0.55,
    }));
  }
}

function kimono(out, R, V, yBar) {
  const indigo = '#2c3c5a', up = [0, 0, 1], bk = [0, 0, -1];
  for (const s of [-1, 1]) panel(out, R, {
    cols: 3, rows: 4, color: indigo, up, holes: s < 0 ? [[2, 1]] : [[3, 1]],
    at: (u, v) => { const inner = -0.02 + v * 0.02, outer = 0.25 + v * 0.05, x = s * (inner + (outer - inner) * u), y0 = yBar(x) + 0.03, y = y0 + (0.88 - y0) * v; return [x, y, v < 0.1 ? 0.03 : 0.076 + (s > 0 ? 0.008 : 0) + Math.sin(u * 8 + s + v * 3) * 0.018 * v]; },
    shadeAt: (u, v) => 1 - 0.25 * v + Math.sin(u * 8 + v * 3) * 0.14 * v,
  });
  panel(out, R, { cols: 4, rows: 3, color: indigo, up: bk, holes: [[2, 1]], at: (u, v) => { const x = (u - 0.5) * (0.52 + v * 0.08), y0 = yBar(x) + 0.03, y = y0 + (0.88 - y0) * v; return [x, y, v < 0.1 ? -0.056 : -0.09 - Math.sin(u * 11 + v * 2) * 0.02 * v]; } });
  for (const s of [-1, 1]) panel(out, R, { cols: 1, rows: 2, color: indigo, up: [s, 0, 0], at: (u, v) => [s * (0.262 + v * 0.036), 1.24 - v * 0.36, 0.076 - u * 0.166], shadeAt: () => 0.78 });
  // gola cruzada e faixa (obi) de corda
  sway(out, null);
  for (const s of [-1, 1]) textured(out, 'cloth', clothMap, () => patch(out, [[s * 0.05, yBar(0) + 0.04, 0.098], [s * 0.11, yBar(s * 0.11) + 0.035, 0.094], [-s * 0.08, 1.2, 0.106 + s * 0.004], [-s * 0.02, 1.16, 0.108 + s * 0.004]], [[0, 2, 1], [1, 2, 3]], rgb('#b8b09a'), { up }));
  sway(out, p => hang(p[1]), 0.4);
  for (const [z, u2] of [[0.112, up], [-0.118, bk]]) panel(out, R, { cols: 3, rows: 1, color: '#5a4028', up: u2, jitter: 0.005, at: (u, v) => [(u - 0.5) * 0.54, 1.12 - v * 0.07, z] });
  [[-0.29, -0.17, 0.08], [-0.17, -0.02, 0.09], [0.02, 0.16, 0.092], [0.16, 0.3, 0.078]].forEach(([x0, x1, z], i) => tatter(out, R, { x0, x1, y0: 0.89, len: V.tatters[i] * 0.75, z, color: indigo, up }));
  [[-0.29, -0.1], [-0.1, 0.1], [0.1, 0.29]].forEach(([x0, x1], i) => tatter(out, R, { x0, x1, y0: 0.89, len: V.tatters[4 + i] * 0.75, z: -0.094, color: indigo, up: bk }));
  // mangas largas e quadradas (sacos pendurados)
  for (const s of [-1, 1]) panel(out, R, {
    cols: 3, rows: 3, color: indigo, up, weight: p => Math.max(hang(p[1]) * 0.8, 0.5 * clamp01((Math.abs(p[0]) - 0.24) / 0.4)), holes: s > 0 ? [[1, 1]] : [],
    at: (u, v) => { const x = s * (0.24 + u * 0.38), y0 = yBar(x) + 0.028, y = y0 - v * (0.36 - 0.04 * u); return [x, y, v < 0.05 ? 0.02 : 0.062 + Math.sin(u * 9) * 0.02 * v]; },
    shadeAt: (u, v) => 1 - 0.2 * v + Math.sin(u * 9) * 0.15,
  });
  for (const s of [-1, 1]) panel(out, R, { cols: 3, rows: 3, color: indigo, up: bk, weight: p => Math.max(hang(p[1]) * 0.8, 0.5 * clamp01((Math.abs(p[0]) - 0.24) / 0.4)), at: (u, v) => { const x = s * (0.24 + u * 0.38), y0 = yBar(x) + 0.028, y = y0 - v * (0.36 - 0.04 * u); return [x, y, v < 0.05 ? -0.05 : -0.062 - Math.sin(u * 7) * 0.02 * v]; }, shadeAt: () => 0.8 });
}

// ---------------------------------------------------------------- variantes
const COATS = ['#3b3a34', '#4a2f2a', '#2f3a40', '#3d4030'];
function variant(kind, v, crows) {
  const R = prng(7919 * (v + 1) + kind.length * 131);
  const side = v % 2 ? -1 : 1, farm = kind === 'fazenda';
  const tat = [0.5, 0.15, 0.22 + R() * 0.2, 0.3 + R() * 0.2, 0.18 + R() * 0.25, 0.35 + R() * 0.15, 0.2 + R() * 0.2];
  for (let i = tat.length - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; [tat[i], tat[j]] = [tat[j], tat[i]]; }
  const PC = ['#6a5a3a', '#5a2a22', '#4a5560', '#6a6a44', '#7a5a2a', '#3a3040'];
  const def = farm ? (v % 3 === 0 ? 1 : 0) : kind === 'kakashi' ? 1 + (v % 2) : 1 + (v % 3);
  return {
    kind, v, side, seed: 31 + v * 977,
    bar: side * (farm ? R() * 2.5 : 6 + R() * 3) * D,
    lean: -side * (farm ? 0.6 + R() : 4 + R() * 3) * D,
    pitch: (farm ? 0 : (R() - 0.5) * 1.5) * D,
    headRoll: side * (farm ? 4 + R() * 3 : 12 + R() * 4) * D, headPitch: (farm ? 2 : 6 + R() * 4) * D, headYaw: (R() - 0.5) * (farm ? 0.3 : 0.45),
    coat: farm ? ['#3f5a7a', '#4a5f46', '#5a4a6a'][v % 3] : COATS[v % 4],
    shirt: ['#b2462e', '#3c7a58', '#c08a28'][((v / 3) | 0) % 3],
    patches: [PC[(v) % 6], PC[(v + 2) % 6], PC[(v + 4) % 6]],
    tatters: tat,
    crows: crows == null ? def : Math.max(0, Math.min(3, crows | 0)),
  };
}

/** Geometria de uma variante (uma malha). */
export function scarecrowGeometry(kind = 'terror', v = 0, crows = null) {
  const k = SCARECROW_KINDS.includes(kind) ? kind : 'terror', vv = ((v | 0) % SCARECROW_VARIANTS + SCARECROW_VARIANTS) % SCARECROW_VARIANTS;
  const V = variant(k, vv, crows);
  return geo(`scarecrow:${k}:${vv}:${V.crows}`, () => {
    const out = newScareOut(), R = prng(V.seed);
    out.tag.aPart = 0; out.tag.aCrow = [0, 0, 0, 0]; sway(out, null);
    const yBar = frame(out, R, V);
    if (k === 'kakashi') { kimono(out, R, V, yBar); mino(out, R, yBar); } else scarecrowBody(out, R, V, yBar);
    scarecrowStraw(out, R, V, yBar);

    // ---- cabeça e chapéu montados na origem e levados ao pescoço, tombados
    const neck = [0.0, 1.575, 0.012];
    sway(out, null);
    const headFrom = out.pos.length / 3;
    sackHead(out, R, V);
    // amarra do pescoço, com as pontas caídas
    const rope = k === 'fazenda' ? '#a8381f' : '#a08a5c';
    ropeRing(out, 0, -0.176, 0, 0.064, rope, 0.008, 8, 0.012);
    for (const [dx, l] of [[0.025, 0.13], [0.052, 0.09]]) textured(out, 'straw', strawMap, () => stem(out, { pts: [[dx * 0.6, -0.178, 0.056], [dx, -0.215, 0.1], [dx * 1.15, -0.175 - l, 0.108]], r0: 0.008, r1: 0.004, sides: 3, color: rope }));
    // chapéu
    const hatFrom = out.pos.length / 3;
    let H, hatM;
    const eye = -V.side;   // para que lado o chapéu cai
    if (k === 'terror') {
      H = hat(out, R, {
        brim: [0.232, 0.30], sides: 16, droop: a => 0.022 + 0.07 * Math.pow(Math.max(0, Math.cos(a - eye * 1.05)), 3) + 0.018 * Math.sin(a * 3 + V.v),
        tears: [5 + (V.v % 3), 11 + (V.v % 2)], crown: [[0, 0.134], [0.06, 0.12], [0.118, 0.11], [0.165, 0.085]], bent: [eye * -0.035, -0.085], dent: 0.035,
        colors: V.v % 3 === 0 ? ['#2e261c', '#4a3a26'] : V.v % 3 === 1 ? ['#231e18', '#3a3228'] : ['#33281a', '#56422a'], band: '#5a1f1a',
      });
      // pedaço da aba pendurado
      const j = (7 + (V.v % 3)) % 16, [a, r, y] = H.outer[j], [a2, r2, y2] = H.outer[(j + 1) % 16];
      const P = [[Math.sin(a) * r, y, Math.cos(a) * r], [Math.sin(a2) * r2, y2, Math.cos(a2) * r2], [Math.sin(a) * r * 1.02, y - 0.1, Math.cos(a) * r * 1.02], [Math.sin(a2) * r2 * 0.96, y2 - 0.055, Math.cos(a2) * r2 * 0.96]];
      textured(out, 'burlap', p => [(p[0] * 3 + 1) % 1, (p[1] * 3 + 1) % 1], () => patch(out, P, [[0, 2, 1], [1, 2, 3]], rgb('#2e261c'), { up: [Math.sin(a), 0, Math.cos(a)] }));
      hatM = new THREE.Matrix4().compose(new THREE.Vector3(eye * 0.022, 0.158, -0.03), new THREE.Quaternion().setFromEuler(new THREE.Euler(-14 * D, 0, -eye * 14 * D, 'ZXY')), new THREE.Vector3(1, 1, 1));
    } else if (k === 'fazenda') {
      H = hat(out, R, { brim: [0.285, 0.31], sides: 20, droop: a => 0.026 + 0.008 * Math.sin(a * 4), crown: [[0, 0.138], [0.07, 0.128], [0.115, 0.105], [0.14, 0.065]], colors: ['#c9a64a', '#e6c869'], band: '#b23a28', region: 'weave' });
      for (let i = 0; i < 16; i++) { const [a, r, y] = H.outer[(i * 7) % 20]; straw(out, R, [Math.sin(a) * r * 0.96, y, Math.cos(a) * r * 0.96], { n: 1, yaw: PI / 2 - a, arc: 0.7, el: [-0.5, 0.2], len: [0.04, 0.09], width: 0.007, droop: 0.4, colors: [rgb('#e0bc52')] }); }
      hatM = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.135, -0.018), new THREE.Quaternion().setFromEuler(new THREE.Euler(-13 * D, 0, V.side * 5 * D, 'ZXY')), new THREE.Vector3(1, 1, 1));
    } else {
      // cônico de palha trançada, furado
      H = hat(out, R, { r0: 0.19, brim: [0.29, 0.325], sides: 16, brimMid: 0.5, droop: a => 0.058 + 0.006 * Math.sin(a * 5), tears: [4 + (V.v % 4)], crown: [[0, 0.192], [0.052, 0.124], [0.1, 0.06], [0.14, 0.012]], colors: ['#8a743a', '#b89c56'], region: 'weave', holes: [] });
      for (let i = 0; i < 11; i++) { const [a, r, y] = H.outer[(i * 3) % 16]; straw(out, R, [Math.sin(a) * r * 0.97, y, Math.cos(a) * r * 0.97], { n: 1, yaw: PI / 2 - a, arc: 0.5, el: [-1.2, -0.4], len: [0.05, 0.11], width: 0.008, droop: 0.4, colors: [rgb('#a89458')] }); }
      textured(out, 'white', white, () => patch(out, [[0.2, 0.3], [0.45, 0.08], [0.62, 0.36], [0.86, 0.2], [0.74, 0.66], [0.48, 0.52], [0.34, 0.86]].map(([u, v]) => H.on(1, 1, u, v, 0.004)), [[0, 1, 5], [1, 2, 5], [2, 3, 4], [2, 4, 5], [5, 4, 6], [0, 5, 6]], rgb('#0c0906'), { up: [0.4, 0.8, 0.5] }));   // o furo
      hatM = new THREE.Matrix4().compose(new THREE.Vector3(0, 0.178, -0.035), new THREE.Quaternion().setFromEuler(new THREE.Euler(-17 * D, 0, -eye * 8 * D, 'ZXY')), new THREE.Vector3(1, 1, 1));
    }
    const transform = (from, to, m) => {
      const p = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
      for (let i = from; i < to; i++) {
        p.fromArray(out.pos, i * 3).applyMatrix4(m).toArray(out.pos, i * 3);
        p.fromArray(out.nor, i * 3).applyMatrix3(nm).normalize().toArray(out.nor, i * 3);
      }
    };
    transform(hatFrom, out.pos.length / 3, hatM);
    // cabeça + chapéu: centro 0,18 m acima do pescoço, tombados em volta dele
    const headM = new THREE.Matrix4().makeTranslation(neck[0], neck[1], neck[2])
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(V.headPitch, V.headYaw, V.headRoll, 'YZX')))
      .multiply(new THREE.Matrix4().makeTranslation(0, 0.182, 0.012));
    transform(headFrom, out.pos.length / 3, headM);
    const hatTop = new THREE.Vector3(...H.top).applyMatrix4(hatM).applyMatrix4(headM);

    // ---- corvos
    const sHi = V.side, spots = [
      { x: sHi * 0.66, y: yBar(sHi * 0.66) + 0.026, z: -0.012, yaw: sHi * -0.55 },
      { x: hatTop.x, y: hatTop.y - 0.004, z: hatTop.z, yaw: sHi * 0.9 },
      { x: -sHi * 0.44, y: yBar(-sHi * 0.44) + 0.044, z: -0.012, yaw: sHi * 0.5 },
    ];
    const order = [[0, 1, 2], [0, 2, 1], [2, 0, 1], [1, 0, 2]][V.v % 4];
    for (let i = 0; i < V.crows; i++) { const s = spots[order[i]]; addCrow(out, { ...s, scale: 0.86 - i * 0.04, v: V.v + i, phase: ((V.v * 0.37 + i * 0.29) % 1) }); out.tag.aPart = 0; out.tag.aCrow = [0, 0, 0, 0]; sway(out, null); }

    // ---- o conjunto pende 4–7° em volta do pé
    const lean = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(V.pitch, 0, V.lean));
    transform(0, out.pos.length / 3, lean);
    const piv = out.extra.aCrow.data, part = out.extra.aPart.data, p = new THREE.Vector3();
    for (let i = 0; i < out.pos.length / 3; i++) if (part[i] > 0) p.set(piv[i * 4], piv[i * 4 + 1], piv[i * 4 + 2]).applyMatrix4(lean).toArray(piv, i * 4);
    const g = scareGeometry(out);
    g.userData.lean = lean;   // inclinação do conjunto (os pesos do pano foram calculados antes dela)
    return g;
  });
}

/** Contrato §4.3: buildScarecrow(params, ctx) → { object, tick, dispose }. Sem tick: tudo se mexe no shader. */
export function buildScarecrow(p = {}, ctx = {}) {
  const seed = Number.isFinite(+p.seed) && p.seed !== null && p.seed !== '' ? Math.abs(Math.floor(+p.seed)) : hashStr(ctx?.entity?.id || '');
  const g = grp();
  M(g, scarecrowGeometry(p.kind, seed % SCARECROW_VARIANTS, Number.isFinite(+p.crows) && p.crows !== null && p.crows !== '' ? +p.crows : null), scareMaterial());
  return { object: g, tick: null, dispose: null };
}
