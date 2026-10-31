// Personagem a partir de PNG (pacote P): pose → ossos (cinemática direta igual à dos personagens pintados,
// characters/rig.js, mas com os comprimentos e ângulos lidos da imagem) → pele (skinning de 2 ossos por
// vértice) → projeção ortográfica para a vista θ (0 = frente, 90° = lado esquerdo do personagem, 180° = costas).
// A pose é o mesmo objeto das animações: root{x,y,z,yaw,pitch,roll}, spine{pitch,roll,yaw}, head{…},
// armL/armR{pitch,roll,twist,elbow,wrist}, legL/legR{pitch,roll,knee,foot}, lift, ground.
import { mul, rotX, rotY, rotZ, rotYPR, app3, tr3, sub3 } from './geom.js';
import { BONES } from './model.js';

const B = Object.fromEntries(BONES.map((n, i) => [n, i]));
const Z = { };

/**
 * Ossos posados: { O: [ [x,y,z] × 16 ], R: [ mat3 × 16 ] } (origem e rotação de cada osso).
 * rig: model.rig; P: pose; opts.keep (0..1) multiplica os vieses da imagem.
 */
export function poseBones(rig, P = {}) {
  const k = rig.keep ?? 1;
  const bs = rig.bias, rp = rig.restPos, ra = rig.restAng, L = rig.lens;
  const root = P.root || Z, sp = P.spine || Z, hd = P.head || Z;
  const O = new Array(16), R = new Array(16);
  const restT = n => tr3(rotZ(ra[n] || 0));
  const off = (from, to) => app3(restT(from), sub3(rp[to], rp[from])); // deslocamento em coordenadas locais do osso "from"
  const Rp = mul(rotYPR(root.yaw || 0, root.pitch || 0, -(root.roll || 0)), rotZ(k * bs.spine));
  const P0 = [rp.pelvis[0] + (root.x || 0), rp.pelvis[1] + (root.y || 0), rp.pelvis[2] + (root.z || 0)];
  const R1 = mul(Rp, rotYPR((sp.yaw || 0) * 0.5, (sp.pitch || 0) * 0.5, -(sp.roll || 0) * 0.5));
  const Rc = mul(Rp, rotYPR(sp.yaw || 0, sp.pitch || 0, -(sp.roll || 0)));
  const M = add(P0, app3(Rp, off('pelvis', 'spine')));
  const C = add(M, app3(R1, off('spine', 'chest')));
  const N = add(C, app3(Rc, off('chest', 'head')));
  const Rh = mul(mul(Rc, rotZ(k * bs.head)), rotYPR(hd.yaw || 0, hd.pitch || 0, -(hd.roll || 0)));
  O[B.pelvis] = P0; R[B.pelvis] = Rp;
  O[B.spine] = M; R[B.spine] = R1;
  O[B.chest] = C; R[B.chest] = Rc;
  O[B.head] = N; R[B.head] = Rh;
  const soles = [];
  for (const s of [1, -1]) {
    const S = s > 0 ? 'L' : 'R';
    const A = (s > 0 ? P.armL : P.armR) || Z;
    const Sh = add(C, app3(Rc, off('chest', 'upper' + S)));
    const Ra = mul(mul(Rc, rotZ(k * bs['upper' + S] + s * (0.07 + (A.roll || 0)))), rotX(-(A.pitch || 0)));
    const E = add(Sh, app3(Ra, [0, -L['upper' + S], 0]));
    const Rt = mul(Ra, rotY(s * (A.twist || 0)));
    const Rf = mul(mul(Rt, rotZ(k * bs['fore' + S])), rotX(-(A.elbow || 0)));
    const W = add(E, app3(Rf, [0, -L['fore' + S], 0]));
    const Rw = mul(mul(Rf, rotZ(k * bs['hand' + S])), rotX(-(A.wrist || 0)));
    O[B['upper' + S]] = Sh; R[B['upper' + S]] = Ra;
    O[B['fore' + S]] = E; R[B['fore' + S]] = Rf;
    O[B['hand' + S]] = W; R[B['hand' + S]] = Rw;
    const Lg = (s > 0 ? P.legL : P.legR) || Z;
    const Hp = add(P0, app3(Rp, off('pelvis', 'thigh' + S)));
    const Rl = mul(mul(Rp, rotZ(k * bs['thigh' + S] + s * (Lg.roll || 0))), rotX(-(Lg.pitch || 0)));
    const K = add(Hp, app3(Rl, [0, -L['thigh' + S], 0]));
    const Rs = mul(mul(Rl, rotZ(k * bs['shin' + S])), rotX(Lg.knee || 0));
    const An = add(K, app3(Rs, [0, -L['shin' + S], 0]));
    const Rft = mul(Rs, rotX(-((Lg.knee || 0) - (Lg.pitch || 0)) - (Lg.foot || 0)));
    O[B['thigh' + S]] = Hp; R[B['thigh' + S]] = Rl;
    O[B['shin' + S]] = K; R[B['shin' + S]] = Rs;
    O[B['foot' + S]] = An; R[B['foot' + S]] = Rft;
    const ah = rig.ankleH?.[S] ?? 0.04, fl = rig.footL || 0.15;
    for (const p of [[0, -ah, -0.2 * fl], [0, -ah * 0.85, 0.8 * fl], [0, -ah, 0.55 * fl]]) soles.push(add(An, app3(Rft, p)));
  }
  // pés no chão (como no esqueleto dos personagens)
  if (P.ground !== false) {
    let minY = Infinity;
    for (const p of soles) minY = Math.min(minY, p[1]);
    const dy = -minY + (P.lift || 0);
    for (const o of O) o[1] += dy;
  }
  return { O, R };
}
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }

/** Matrizes de skinning por osso: M = Rposed · Rrestᵀ, t = Oposed (aplicadas às coordenadas locais). */
export function skin(model, bones, out) {
  const m = model.mesh;
  const nv = m.pos.length / 3;
  const pos = out || new Float32Array(nv * 3);
  const { O, R } = bones;
  const l0 = m.l0, l1 = m.l1, b0 = m.b0, b1 = m.b1, wt = m.wt;
  for (let i = 0; i < nv; i++) {
    const i3 = i * 3;
    const r0 = R[b0[i]], o0 = O[b0[i]];
    const x0 = l0[i3], y0 = l0[i3 + 1], z0 = l0[i3 + 2];
    let px = o0[0] + r0[0] * x0 + r0[1] * y0 + r0[2] * z0;
    let py = o0[1] + r0[3] * x0 + r0[4] * y0 + r0[5] * z0;
    let pz = o0[2] + r0[6] * x0 + r0[7] * y0 + r0[8] * z0;
    const w = wt[i];
    if (w < 0.999) {
      const r1 = R[b1[i]], o1 = O[b1[i]];
      const x1 = l1[i3], y1 = l1[i3 + 1], z1 = l1[i3 + 2];
      const qx = o1[0] + r1[0] * x1 + r1[1] * y1 + r1[2] * z1;
      const qy = o1[1] + r1[3] * x1 + r1[4] * y1 + r1[5] * z1;
      const qz = o1[2] + r1[6] * x1 + r1[7] * y1 + r1[8] * z1;
      px = px * w + qx * (1 - w); py = py * w + qy * (1 - w); pz = pz * w + qz * (1 - w);
    }
    pos[i3] = px; pos[i3 + 1] = py; pos[i3 + 2] = pz;
  }
  return pos;
}

/**
 * Quanto cada vértice usa a textura lateral: só onde a superfície é "de lado" na seção (|sen ψ| alto)
 * E está virada para a câmera (de frente essas bordas ficam espremidas e mostram a imagem original).
 */
export function sideBlend(model, bones, theta, out) {
  const m = model.mesh;
  const nv = m.sw.length;
  const res = out || new Float32Array(nv * 2);
  const pw = m.pw;
  const vx = Math.sin(theta), vz = Math.cos(theta);
  const { R } = bones;
  const nl = m.nl, b0 = m.b0, sw = m.sw;
  for (let i = 0; i < nv; i++) {
    const s = sw[i];
    if (s <= 0) { res[i * 2] = 0; res[i * 2 + 1] = 0; continue; }
    const r = R[b0[i]];
    const x = nl[i * 3], y = nl[i * 3 + 1], z = nl[i * 3 + 2];
    const f = (r[0] * x + r[1] * y + r[2] * z) * vx + (r[6] * x + r[7] * y + r[8] * z) * vz;
    const t = f <= 0.25 ? 0 : f >= 0.75 ? 1 : (f - 0.25) / 0.5;
    const k = t * t * (3 - 2 * t);
    res[i * 2] = s * k;
    res[i * 2 + 1] = pw ? pw[i] * k : 0;
  }
  return res;
}

/**
 * Projeta posições (unidades) para coordenadas de recorte do quadro W×H (layout dos personagens:
 * altura do quadro = units × altura do corpo, pés a ground do fundo). Devolve Float32Array (x, y, z) em [-1, 1].
 */
export function project(pos, theta, layout, out) {
  const n = pos.length / 3;
  const res = out || new Float32Array(n * 3);
  const c = Math.cos(theta), s = Math.sin(theta);
  const { units = 1.25, ground = 0.025, aspect = 0.72, cx = 0, cy = 0, zoom = 1 } = layout || {};
  // tela: x = X cos θ − Z sin θ; y = Y; profundidade d = X sin θ + Z cos θ (+ = perto da câmera)
  const sx = 2 / (units * aspect) * zoom, sy = 2 / units * zoom;
  for (let i = 0; i < n; i++) {
    const X = pos[i * 3], Y = pos[i * 3 + 1], Zp = pos[i * 3 + 2];
    const xs = X * c - Zp * s, d = X * s + Zp * c;
    res[i * 3] = (xs - cx) * sx;
    res[i * 3 + 1] = ((Y - cy) - (units / 2 - ground)) * sy;
    res[i * 3 + 2] = -d * 0.4;
  }
  return res;
}

/** Juntas posadas (para acessórios presos aos ossos e para a placa do nome). */
export function jointsOf(rig, bones) {
  const { O, R } = bones;
  const L = rig.lens;
  const tip = (b, len) => { const o = O[B[b]], r = R[B[b]]; return [o[0] - r[1] * len, o[1] - r[4] * len, o[2] - r[7] * len]; };
  const head = O[B.head], rh = R[B.head];
  const headLen = Math.hypot(rig.restPos.head[0] - (rig.headTop?.[0] ?? rig.restPos.head[0]), (rig.headTop?.[1] ?? rig.restPos.head[1] + 0.13) - rig.restPos.head[1]);
  return {
    head: [head[0] + rh[1] * headLen * 0.55, head[1] + rh[4] * headLen * 0.55, head[2] + rh[7] * headLen * 0.55],
    headTop: [head[0] + rh[1] * headLen, head[1] + rh[4] * headLen, head[2] + rh[7] * headLen],
    neck: head, chest: O[B.chest], pelvis: O[B.pelvis],
    handL: tip('handL', L.handL * 0.5), handR: tip('handR', L.handR * 0.5),
    wristL: O[B.handL], wristR: O[B.handR],
  };
}
