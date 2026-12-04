// Montarias procedurais animadas: cavalo (pelagens e arreios), burro/mula, camelo, lobo gigante e
// elefante. Cada animal é UMA SkinnedMesh (cores por vértice, esqueleto próprio) — 1 draw call —
// com andadura por velocidade: passo (4 tempos), trote (diagonais), galope, marcha do camelo,
// ócio (respira, pasta, abana o rabo, mexe as orelhas) e pulo.
// V5 (29): o mamute (muita pelagem e peças) sai com menos segmentos onde não aparece, tem uma malha de LONGE (LOD,
// mesma ossada) e as montarias têm esfera de recorte fixa (antes frustumCulled = false: desenhadas em todo passe de
// sombra e mesmo fora da tela). V5 (35): montaria morta tomba de lado e fica deitada (deadRig).
// V6 (F): corpo CONTÍNUO (garupa → dorso → cernelha → pescoço numa peça só, seção não circular com cernelha, garupa,
// barriga, peito, espádua e anca marcadas; a pele perto do ombro/coxa acompanha a perna), pernas com seção elíptica e
// articulações no lugar (joelho, jarrete, boleto), casco inclinado, cauda de crina com volume, arreios que assentam no
// corpo (manta, sela, cilha e capa seguem a superfície), sombreamento por vértice (dobras mais escuras). Elefante e
// mamute com corpo de verdade (antes: pernas-placa largas como o tronco e orelha-disco chata) — o mamute passou para o
// mesmo construtor (malha de longe, olhos do laser e plataforma como antes). Mesmo material (cor por vértice), 1 desenho.
import * as THREE from 'three';
import { mat, clamp, lerp, smooth, PI } from './kit.js';

// ------------------------------------------------------------------ espécies
// h: altura da cernelha · len: comprimento do tronco · leg: espessura das pernas · neck/head: forma
// V5 (30): back = altura do dorso / h, depth = profundidade do tronco / h (proporções reais)
// V6 (F): neckY = altura da base do pescoço (× meia profundidade); elefante mais alto/fundo e mamute com proporções
export const SPECIES = {
  horse: { label: 'Cavalo', h: 1.6, len: 1.75, girth: 1, leg: 1, neck: 1, head: 1, ears: 1, tail: 'horse', max: 13, accel: 5, turn: 1.9, jump: 4.8, hp: 60, stride: [1.7, 2.6, 4.6], back: 0.94, depth: 0.41, mane: 'horse', legX: 0.165 },
  donkey: { label: 'Mula', h: 1.3, len: 1.45, girth: 1.05, leg: 0.95, neck: 0.85, head: 1.15, ears: 2.2, tail: 'tuft', max: 9, accel: 4, turn: 2.1, jump: 3.5, hp: 50, stride: [1.4, 2.1, 3.4], coat: 'cinza', back: 0.93, depth: 0.44, mane: 'brush', legX: 0.165 },
  camel: { label: 'Camelo', h: 2.0, len: 1.9, girth: 0.95, leg: 0.85, neck: 1.5, head: 0.9, ears: 0.6, tail: 'tuft', hump: true, max: 11, accel: 3.5, turn: 1.6, jump: 2.5, hp: 70, stride: [2.0, 3.0, 4.6], pace: true, coat: 'areia', back: 0.9, depth: 0.36, legX: 0.17 },
  wolf: { label: 'Lobo gigante', h: 1.45, len: 1.7, girth: 0.85, leg: 0.95, neck: 0.7, head: 1.18, ears: 1.3, tail: 'bushy', digit: true, max: 15, accel: 7, turn: 2.4, jump: 5.5, hp: 70, stride: [1.6, 2.6, 5.0], coat: 'lobo', snout: true, back: 0.88, depth: 0.42, ruff: true, legX: 0.15 },
  bear: { label: 'Urso de guerra', h: 1.55, len: 1.75, girth: 1.25, leg: 1.45, neck: 0.55, head: 1.15, ears: 0.8, tail: 'stub', digit: true, paw: 'bear', max: 10, accel: 5, turn: 1.8, jump: 3.2, hp: 110, stride: [1.5, 2.3, 4.0], coat: 'urso', snout: true, back: 0.9, depth: 0.5, hump: 'shoulder' },
  elephant: { label: 'Elefante', h: 2.9, len: 2.6, girth: 1.35, leg: 2.3, neck: 0.35, head: 1.6, ears: 1, tail: 'thin', trunk: true, max: 6, accel: 1.5, turn: 0.9, jump: 0, hp: 220, stride: [2.0, 2.8, 3.4], coat: 'elefante', back: 0.94, depth: 0.5, neckY: 0.2, legX: 0.18 },
  // elefante psíquico de guerra pré-histórico: mamute peludo, terceiro olho, armadura; flutua e atira lasers
  mammoth: { label: 'Elefante psíquico de guerra', h: 3.3, len: 2.75, girth: 1.42, leg: 2.4, neck: 0.32, head: 1.85, ears: 0.45, tail: 'thin', trunk: true, fur: true, max: 10, accel: 3, turn: 1.25, jump: 0, hp: 340, stride: [2.2, 3.0, 3.6], coat: 'mamute', back: 0.9, depth: 0.52, neckY: 0.25, legX: 0.18 },
};
export const COATS = {
  baio: ['#6e4124', '#17110d'], alazao: ['#94501f', '#6e3816'], preto: ['#1d1b1a', '#0f0e0d'], tordilho: ['#b5b2ac', '#77736e'],
  branco: ['#e6e1d8', '#cfc8bc'], malhado: ['#6e4124', '#17110d', 'pinto'], cinza: ['#77736c', '#3a3633'], areia: ['#c49a62', '#8a6a42'],
  lobo: ['#6d6a66', '#2f2d2b'], elefante: ['#8c857c', '#5f5952'], urso: ['#5a3d26', '#2c1d12'], 'urso-negro': ['#26221f', '#121010'], 'urso-polar': ['#e9e4d8', '#bdb6a6'], mamute: ['#8a4f2c', '#4e2a17'], 'mamute-roxo': ['#7a4a8c', '#3e2350'], 'mamute-azul': ['#3f6f9a', '#21384f'],
};
const TACK = {
  medieval: { blanket: '#7a1d1d', saddle: '#4a2c17' }, moderna: { blanket: '#2a3f6b', saddle: '#2b1b10' },
  guerra: { blanket: '#1f3a7a', saddle: '#3a2414', armor: true }, nenhum: null,
};

// ------------------------------------------------------------------ montagem da malha com pesos
class Skin {
  constructor() { this.p = []; this.n = []; this.c = []; this.si = []; this.sw = []; this.ix = []; }
  /** g: geometria em pose de ligação; color(v, c, i) → THREE.Color (ou cor fixa); weights(v, i) → [[osso, peso], ...]. */
  add(g, color, weights) {
    const pos = g.attributes.position;
    if (!g.attributes.normal) g.computeVertexNormals();
    const nor = g.attributes.normal;
    const base = this.p.length / 3;
    const v = new THREE.Vector3(), c = new THREE.Color();
    const fixed = typeof color === 'function' ? null : new THREE.Color(color); // V6 (F): cor fixa lida uma vez só
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      this.p.push(v.x, v.y, v.z);
      this.n.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      const col = fixed || color(v, c, i);
      this.c.push(col.r, col.g, col.b);
      // V6 (F): sem cópias/reduce por vértice (a montagem da malha é o grosso da trava ao surgir)
      const w = weights(v, i), nw = w.length < 4 ? w.length : 4;
      let s = 0;
      for (let j = 0; j < nw; j++) s += w[j][1];
      s = s || 1;
      for (let j = 0; j < 4; j++) { if (j < nw) { this.si.push(w[j][0]); this.sw.push(w[j][1] / s); } else { this.si.push(0); this.sw.push(0); } }
    }
    if (g.index) { const a = g.index.array; for (let j = 0; j < a.length; j++) this.ix.push(base + a[j]); }
    else for (let i = 0; i < pos.count; i++) this.ix.push(base + i);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.ix);
    g.computeBoundingSphere();
    return g;
  }
}

/** Volume com sinal de uma malha fechada (positivo = faces para fora). */
function signedVolume(pos, idx) {
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    vol += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  return vol;
}
function loft(rings) {
  const n = rings[0].length, m = rings.length, pos = [], idx = [];
  for (const r of rings) for (const p of r) pos.push(p[0], p[1], p[2]);
  for (let j = 0; j < m - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  // tampas
  for (const [j, rev] of [[0, true], [m - 1, false]]) {
    const ci = pos.length / 3;
    const cc = rings[j].reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
    pos.push(...cc);
    for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; if (rev) idx.push(ci, a, b); else idx.push(ci, b, a); }
  }
  // V6 (F): faces sempre para fora (seções em sentido contrário viravam a peça do avesso)
  if (signedVolume(pos, idx) < 0) for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** V6 (F): grade aberta (manta, sela, cilha, capa, pelo) — rows[i][j] = [x, y, z]; faces para fora do eixo do corpo. */
function shell(rows, axisY) {
  const nr = rows.length, nc = rows[0].length, pos = [], idx = [];
  for (const r of rows) for (const p of r) pos.push(p[0], p[1], p[2]);
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < nc - 1; j++) { const a = i * nc + j, b = a + 1, c = a + nc, d = c + 1; idx.push(a, c, b, b, c, d); }
  let s = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz;
    s += nx * (pos[a] + pos[b] + pos[c]) / 3 + ny * ((pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3 - axisY);
  }
  if (s < 0) for (let t = 0; t < idx.length; t += 3) { const q = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = q; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// V5 (29): fator de detalhe da malha em construção (1 = como sempre; mamute 0,7; malha de longe 0,45).
// Só muda o número de segmentos das peças — silhueta e cores ficam iguais.
let DQ = 1;
const nq = (n, min = 3) => (DQ >= 1 ? n : Math.max(min, Math.round(n * DQ)));
/** Tronco cônico entre dois pontos (raios r0 → r1), segmentado. */
function seg(a, b, r0, r1, s = 10, h = 4) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const g = new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), nq(s, 5), nq(h, 1));
  g.translate(0, A.distanceTo(B) / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
  g.translate(A.x, A.y, A.z);
  return g;
}
function ellip(c, r, ws = 12, hs = 8) { const g = new THREE.SphereGeometry(1, nq(ws, 5), nq(hs, 4)); g.scale(...r); g.translate(...c); return g; }
// ------------------------------------------------------------------ esqueleto
const _cache = new Map();
function rigDef(species, params) {
  const S = SPECIES[species] || SPECIES.horse;
  const k = S.h / 1.6;          // escala geral
  const L = S.len, G = S.girth;
  // V5 (30): dorso e barriga nas alturas reais da espécie (antes o tronco ficava baixo e as pernas curtas)
  const by = S.back ? S.h * S.back : S.h * 0.78;            // altura do dorso
  const cy = S.back ? by - S.h * S.depth * 0.5 : by - 0.33 * k * G; // centro do tronco
  const zr = -L / 2, zf = L / 2;
  const legX = (S.legX ?? 0.2) * k * G; // V6 (F): pernas da frente/trás mais juntas (antes abertas como um banco)
  const legR = 0.05 * k * S.leg;
  const J = {};
  J.root = [0, cy, 0];
  J.pelvis = [0, cy + 0.05 * k, zr * 0.55];
  J.chest = [0, cy + 0.05 * k, zf * 0.55];
  const rd = S.back ? S.h * S.depth * 0.5 : 0.36 * k * G; // meia profundidade do tronco
  const nb = S.back ? [0, cy + (S.neckY ?? 0.42) * rd, zf * 0.8] : [0, cy + 0.18 * k, zf * 0.85];
  const nl = 0.75 * k * S.neck;
  const neckDir = S.trunk ? [0, 0.3, 1] : species === 'wolf' ? [0, 0.55, 0.85] : species === 'bear' ? [0, 0.25, 1] : [0, 0.78, 0.62];
  J.neck1 = nb;
  J.neck2 = [0, nb[1] + neckDir[1] * nl * 0.55, nb[2] + neckDir[2] * nl * 0.55];
  J.head = [0, nb[1] + neckDir[1] * nl, nb[2] + neckDir[2] * nl];
  if (species === 'camel') { J.neck2 = [0, nb[1] + 0.15 * k, nb[2] + 0.6 * k]; J.head = [0, nb[1] + 0.85 * k, nb[2] + 0.75 * k]; }
  if (S.trunk) {
    // crânio, tromba, orelhas e olhos (cabeça de elefante/mamute)
    const hs = S.head / 1.6, h = J.head;
    const C = [0, h[1] + 0.12 * k, h[2] + 0.18 * k * hs];
    J.cranium = C; J.hs = hs;
    const t0 = [0, C[1] - 0.2 * k * hs, C[2] + 0.31 * k * hs];
    const t1 = [0, t0[1] - 0.42 * k, t0[2] + 0.11 * k];
    const t2 = [0, t1[1] - 0.4 * k, t1[2] + 0.05 * k];
    const t3 = [0, Math.max(0.25 * k, t2[1] - 0.38 * k), t2[2] + 0.1 * k];
    J.trunkPts = [t0, t1, t2, t3];
    J.earPts = [[0.3 * k * hs, C[1] + 0.02 * k, C[2] - 0.1 * k * hs], [-0.3 * k * hs, C[1] + 0.02 * k, C[2] - 0.1 * k * hs]];
    J.eyes = [[0.265 * k * hs, C[1] + 0.02 * k * hs, C[2] + 0.17 * k * hs], [-0.265 * k * hs, C[1] + 0.02 * k * hs, C[2] + 0.17 * k * hs]];
    J.third = [0, C[1] + 0.17 * k * hs, C[2] + 0.3 * k * hs];
  }
  const legs = [];
  for (const [front, s] of [[1, 1], [1, -1], [0, 1], [0, -1]]) {
    const x = s * legX, z0 = front ? zf * 0.62 : zr * 0.68;
    const top = [x, cy - 0.02 * k, z0];
    let a, b, c, d;
    if (front) { a = [x, cy - 0.38 * k * G, z0 + 0.04 * k]; b = [x, S.h * 0.3, z0 + 0.02 * k]; c = [x, S.h * 0.08, z0 + 0.03 * k]; d = [x, 0, z0 + 0.06 * k]; }
    else if (S.digit) { a = [x, cy - 0.32 * k, z0 + 0.12 * k]; b = [x, S.h * 0.3, z0 - 0.16 * k]; c = [x, S.h * 0.07, z0 - 0.08 * k]; d = [x, 0, z0 - 0.02 * k]; }
    else { a = [x, cy - 0.38 * k * G, z0 + 0.14 * k]; b = [x, S.h * 0.36, z0 - 0.12 * k]; c = [x, S.h * 0.08, z0 - 0.06 * k]; d = [x, 0, z0 - 0.03 * k]; }
    if (S.trunk) { a = [x, cy - 0.45 * k, z0]; b = [x, S.h * 0.3, z0 + 0.02]; c = [x, S.h * 0.06, z0]; d = [x, 0, z0]; }
    if (S.back) { // V5 (30): cotovelo/joelho/boleto nas alturas certas (canela fina, antebraço e coxa musculosos)
      const H = S.h;
      if (S.trunk) { a = [x, cy - 0.8 * rd, z0]; b = [x, H * 0.3, z0 + 0.03 * k]; c = [x, H * 0.07, z0 + 0.01 * k]; d = [x, 0, z0 + 0.02 * k]; }
      else if (front) { a = [x, cy - 0.86 * rd, z0 + 0.03 * k]; b = [x, H * (S.paw ? 0.24 : 0.3), z0 + 0.03 * k]; c = [x, H * 0.075, z0 + 0.04 * k]; d = [x, 0, z0 + 0.07 * k]; }
      else if (S.digit) { a = [x, cy - 0.55 * rd, z0 + 0.12 * k]; b = [x, H * (S.paw ? 0.2 : 0.3), z0 - 0.16 * k]; c = [x, H * 0.07, z0 - 0.08 * k]; d = [x, 0, z0 - 0.02 * k]; }
      else { a = [x, cy - 0.62 * rd, z0 + 0.17 * k]; b = [x, H * 0.38, z0 - 0.14 * k]; c = [x, H * 0.075, z0 - 0.06 * k]; d = [x, 0, z0 - 0.03 * k]; }
      top[1] = cy + 0.1 * rd;
    }
    legs.push({ front, s, top, a, b, c, d });
  }
  return { S, k, by, cy, zr, zf, J, legs, legR, rd };
}

/** Cabeça de elefante / mamute: crânio em domo, face, olhos pequenos com pálpebra nas laterais, orelhas
 *  grandes (elefante) ou pequenas e peludas (mamute), tromba saindo da face e presas curvas. */
function trunkHead(sk, R, B, species, base, dark, skinCol) {
  const { k, J } = R;
  const hs = J.hs, C = J.cranium;
  const mam = species === 'mammoth';
  const far = DQ < 0.5;
  const skinC = skinCol || ((v, c) => { c.copy(base); c.multiplyScalar(0.94 + 0.06 * Math.sin(v.x * 23 + v.y * 17) * Math.cos(v.z * 19)); return c; });
  const H = () => [[B.head, 1]];
  // crânio + face (bochechas) + testa
  sk.add(ellip(C, [0.3 * k * hs, 0.35 * k * hs, 0.33 * k * hs], 20, 14), skinC, H);
  sk.add(ellip([0, C[1] - 0.12 * k * hs, C[2] + 0.17 * k * hs], [0.235 * k * hs, 0.25 * k * hs, 0.2 * k * hs], 18, 12), skinC, H);
  sk.add(ellip([0, C[1] + 0.1 * k * hs, C[2] + 0.18 * k * hs], [0.2 * k * hs, 0.18 * k * hs, 0.16 * k * hs], 16, 10), skinC, H);
  if (mam) sk.add(ellip([0, C[1] + 0.21 * k * hs, C[2] - 0.05 * k * hs], [0.25 * k * hs, 0.21 * k * hs, 0.27 * k * hs], 16, 10), (v, c) => c.copy(dark).lerp(base, 0.25 + 0.2 * Math.sin(v.x * 40 + v.z * 30)), H); // domo peludo (V6 F: mais baixo e largo — antes parecia uma bola solta)
  // boca
  sk.add(ellip([0, C[1] - 0.31 * k * hs, C[2] + 0.18 * k * hs], [0.11 * k * hs, 0.04 * k * hs, 0.08 * k * hs], 10, 6), '#3b2b28', H);
  // olhos: globo escuro + brilho + pálpebra/ruga por cima
  for (const e of J.eyes) {
    sk.add(ellip([e[0] * 0.98, e[1], e[2]], [0.03 * k * hs, 0.034 * k * hs, 0.036 * k * hs], 10, 8), '#0d0b0a', H);
    if (far) continue; // malha de longe: só o globo
    sk.add(ellip([e[0] * 1.02, e[1] + 0.012 * k, e[2] + 0.012 * k], [0.008 * k, 0.008 * k, 0.008 * k], 6, 4), '#e8e2d8', H);
    sk.add(ellip([e[0] * 0.99, e[1] + 0.035 * k * hs, e[2] - 0.004 * k], [0.05 * k * hs, 0.018 * k * hs, 0.05 * k * hs], 10, 6), (v, c) => c.copy(base).multiplyScalar(0.8), H);
    sk.add(ellip([e[0] * 0.97, e[1] - 0.03 * k * hs, e[2] - 0.02 * k], [0.045 * k * hs, 0.012 * k * hs, 0.045 * k * hs], 8, 5), (v, c) => c.copy(base).multiplyScalar(0.85), H);
  }
  // V6 (F): orelhas = folha com espessura (mais grossa na base), borda recortada e ondulada e concha (a borda vira para
  // o corpo). Antes: disco chato — de lado o elefante mostrava "um círculo".
  J.earPts.forEach((ep, i) => {
    const s = i === 0 ? 1 : -1;
    const sc = mam ? 0.45 : 0.86;
    const g = new THREE.SphereGeometry(1, nq(far ? 12 : 20, 8), nq(far ? 6 : 10, 5));
    const pos = g.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j), y = pos.getY(j), z = pos.getZ(j);
      const rho = Math.min(1, Math.hypot(x, z)), th = Math.atan2(z, x); // th: 0 = em cima, π/2 = frente, π = embaixo
      // contorno: mais larga atrás/em cima, lóbulo pontudo embaixo-atrás, frente presa à cabeça mais estreita
      const out = mam ? 1 + 0.06 * Math.sin(5 * th) : 1 + 0.1 * Math.cos(th + 0.9) - 0.22 * Math.max(0, Math.sin(th)) + 0.3 * Math.exp(-(((th + 2.6) / 0.38) ** 2)) - 0.12 * Math.exp(-(((th - 2.2) / 0.5) ** 2)) + 0.025 * Math.sin(9 * th);
      const lower = x < 0 ? 1 - 0.3 * Math.abs(x) : 1;
      const thick = (mam ? 0.07 : 0.05) * (1 - 0.72 * rho) + 0.008;
      const cup = (mam ? 0.04 : 0.09) * rho * rho;
      pos.setXYZ(j, x * out * lower, y * thick / 0.035 + s * cup / 0.035, z * out);
    }
    g.computeVertexNormals();
    g.scale(0.5 * k * sc * hs, 0.035 * k, 0.4 * k * sc * hs);   // x = altura, z = largura (antes de girar)
    g.rotateZ(PI / 2); g.rotateY(s * (mam ? 0.42 : 0.55));
    g.translate(ep[0] + s * 0.06 * k, ep[1] - 0.16 * k * sc, ep[2] - 0.18 * k * sc);
    const earC = (v, c) => { c.copy(mam ? dark : base).multiplyScalar(0.86 + 0.06 * Math.sin(v.y * 31 + v.z * 7)); return c; };
    sk.add(g, earC, () => [[i === 0 ? B.earL : B.earR, 1]]);
  });
  // V6 (F): tromba = tubo liso só (antes 3 cilindros + 9 anéis de rugas em toro: ~1.300 triângulos); as rugas viraram
  // faixas de cor por vértice
  const T = J.trunkPts;
  const rr = [0.15 * k * hs, 0.11 * k * hs, 0.08 * k * hs, 0.055 * k * hs];
  const trunkC = (v, c) => {
    // distância ao longo da tromba ≈ altura relativa (desce quase reta) → anéis escuros
    const u = clamp((T[0][1] - v.y) / Math.max(0.01, T[0][1] - T[3][1]), 0, 1);
    const ringy = Math.sin(u * (mam ? 40 : 58)) * 0.5 + 0.5;
    c.copy(base).multiplyScalar(0.98 - 0.16 * ringy ** 3 - 0.06 * u);
    return c;
  };
  limb(sk, T, rr.map(r => [r, r]), [B.trunk1, B.trunk2, B.trunk3], B.head, trunkC, far ? 8 : nq(12, 8), far ? 3 : 7);
  sk.add(ellip(T[3], [rr[3] * 1.1, rr[3] * 0.8, rr[3] * 1.1], 10, 6), (v, c) => c.copy(base).multiplyScalar(0.8), () => [[B.trunk3, 1]]);
  // V6 (F): presas = tubo LISO ao longo de uma curva (antes 3–4 cilindros retos com dobra seca: no ¾ pareciam varetas
  // em "V"). Saem ao lado da base da tromba, descem, vão para a frente e sobem um pouco para dentro; o mamute faz a
  // espiral (abre para fora, sobe e volta para dentro), sem cruzar a outra, a tromba ou o chão.
  const K = k * hs;
  for (const s of [1, -1]) {
    const a = [s * 0.135 * K, C[1] - 0.27 * K, C[2] + 0.235 * K];
    const pts = mam
      ? [[s * 0.12 * K, a[1] + 0.05 * k, a[2] - 0.06 * k], a, [s * 0.24 * K, a[1] - 0.2 * k, a[2] + 0.2 * k], [s * 0.31 * K, a[1] - 0.34 * k, a[2] + 0.5 * k], [s * 0.34 * K, a[1] - 0.2 * k, a[2] + 0.84 * k], [s * 0.28 * K, a[1] + 0.12 * k, a[2] + 1.0 * k], [s * 0.17 * K, a[1] + 0.38 * k, a[2] + 0.93 * k], [s * 0.1 * K, a[1] + 0.5 * k, a[2] + 0.76 * k]]
      : [[s * 0.13 * K, a[1] + 0.05 * k, a[2] - 0.06 * k], a, [s * 0.165 * K, a[1] - 0.13 * k, a[2] + 0.12 * k], [s * 0.19 * K, a[1] - 0.23 * k, a[2] + 0.27 * k], [s * 0.18 * K, a[1] - 0.26 * k, a[2] + 0.42 * k], [s * 0.14 * K, a[1] - 0.21 * k, a[2] + 0.55 * k]];
    tusk(sk, pts, (mam ? 0.07 : 0.05) * K, H, far);
  }
  if (mam) {
    // placa de guerra na testa (metal com borda dourada) e penacho
    const f = [0, C[1] + 0.1 * k * hs, C[2] + 0.28 * k * hs];
    const plate = new THREE.SphereGeometry(1, nq(16, 8), nq(10, 4), -PI * 0.4, PI * 0.8, PI * 0.25, PI * 0.45);
    plate.scale(0.26 * k * hs, 0.26 * k * hs, 0.14 * k * hs); plate.rotateX(-0.25); plate.translate(f[0], f[1] - 0.02 * k, f[2] - 0.1 * k * hs);
    sk.add(plate, '#8d949c', H);
    const rim = new THREE.TorusGeometry(0.2 * k * hs, 0.012 * k, nq(5, 3), nq(22, 8), PI); rim.rotateZ(PI); rim.translate(f[0], f[1] + 0.04 * k, f[2] + 0.015 * k);
    sk.add(rim, '#d6ad3c', H);
    for (const s of [1, -1]) { const c2 = new THREE.ConeGeometry(0.03 * k, 0.16 * k, 6); c2.rotateZ(-s * 0.5); c2.translate(s * 0.14 * k * hs, f[1] + 0.25 * k * hs, f[2] - 0.05 * k); sk.add(c2, '#d6ad3c', H); }
    // tufos na cabeça e "barba" nas bochechas
    furTufts(sk, R, B, [[C, [0.28 * k * hs, 0.36 * k * hs, 0.3 * k * hs], far ? 10 : 26, B.head, 0.6]], dark, base, 11);
  }
}

/** V6 (F): presa — tubo ao longo de uma Catmull-Rom (anéis perpendiculares à curva, também nas curvas de lado), raio
 *  afinando até a ponta arredondada; marfim mais escuro na base. */
function tusk(sk, pts, r0, weights, far) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'centripetal');
  const ts = far ? 6 : nq(16, 9), rs = far ? 5 : nq(9, 6);
  const g = new THREE.TubeGeometry(curve, ts, 1, rs, false);
  const pos = g.attributes.position, C = new THREE.Vector3(), V = new THREE.Vector3();
  for (let i = 0; i <= ts; i++) {
    const u = i / ts, r = r0 * (1 - 0.55 * u) * Math.sqrt(Math.max(0, 1 - u ** 6));
    curve.getPointAt(u, C);
    for (let j = 0; j <= rs; j++) { const q = i * (rs + 1) + j; V.fromBufferAttribute(pos, q).sub(C).multiplyScalar(r).add(C); pos.setXYZ(q, V.x, V.y, V.z); }
  }
  const ivory = new THREE.Color('#efe6cf'), stain = new THREE.Color('#b9a37c');
  sk.add(g, (v, c, i) => c.copy(stain).lerp(ivory, smooth(0.08, 0.3, Math.floor(i / (rs + 1)) / ts)), weights);
}

/** Tufos de pelo (cones apontando para fora e para baixo) espalhados em elipsoides. list: [[centro, raios, n, osso|fn, minY]] */
function furTufts(sk, R, B, list, dark, base, seed = 1) {
  const { k } = R;
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const c1 = new THREE.Color();
  for (const [c, r, n, bone, minDot = -1] of list) {
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1, th = rnd() * PI * 2;
      const nx = Math.sqrt(1 - u * u) * Math.cos(th), ny = u, nz = Math.sqrt(1 - u * u) * Math.sin(th);
      if (ny < minDot) continue;
      const p = [c[0] + nx * r[0], c[1] + ny * r[1], c[2] + nz * r[2]];
      const len = (0.12 + rnd() * 0.16) * k;
      const g = DQ >= 1 ? new THREE.ConeGeometry(0.035 * k, len, 4) : new THREE.ConeGeometry(0.04 * k, len, 3, 1, true); // base enterrada no corpo
      g.translate(0, -len / 2, 0);
      const dir = new THREE.Vector3(nx * 0.6, -1, nz * 0.6).normalize();
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir));
      g.translate(...p);
      const col = c1.copy(dark).lerp(base, rnd() * 0.5).clone();
      sk.add(g, col, typeof bone === 'function' ? bone : () => [[bone, 1]]);
    }
  }
}

function buildMesh(species, params) {
  const key = species + JSON.stringify(params || {});
  if (_cache.has(key)) return _cache.get(key);
  DQ = params?.lod ? 0.45 : species === 'mammoth' ? 0.7 : 1;
  try { return buildMeshV6(species, params, key); } finally { DQ = 1; }
}

// ------------------------------------------------------------------ V6 (F): corpo contínuo por estações
// Cada estação é uma seção do corpo dada pelo ponto de CIMA e o de BAIXO no perfil (vista de lado), a meia largura e a
// forma: [zCima, yCima, zBaixo, yBaixo, meiaLargura, c (altura da parte mais larga: 0 embaixo .. 1 em cima), afina em
// cima, afina embaixo, quadratura em cima, quadratura embaixo, nw (0 = tronco … 1 = fim do pescoço, dentro da cabeça)].
// Medidas em metros do animal de referência `ref` = [zf, cy, meia profundidade, meia largura] (se as proporções da
// espécie mudarem, tudo acompanha; o fim do pescoço é levado até a cabeça da ossada). bumps: [x, y, z, σx, σy, σz,
// amplitude] (x > 0 vale dos dois lados; x = 0 no meio) — espádua, ponta do ombro, anca, coxa, vazio, sulco da garupa.
const BODY = {
  horse: {
    ref: [0.875, 1.176, 0.328, 0.34], head: [1.165, 1.899], tail: [-0.93, 1.43], mane: [9.3, 15.4],
    st: [
      [-0.955, 1.33, -0.955, 1.17, 0.05, 0.5, 1, 1, 2, 2, 0],
      [-0.93, 1.45, -0.925, 1.04, 0.17, 0.55, 0.85, 0.8, 2.2, 2, 0],
      [-0.86, 1.535, -0.84, 0.94, 0.265, 0.55, 0.9, 0.85, 2.4, 2.1, 0],
      [-0.72, 1.575, -0.70, 0.93, 0.315, 0.58, 0.92, 0.88, 2.6, 2.2, 0],
      [-0.52, 1.57, -0.51, 0.99, 0.325, 0.55, 0.92, 0.88, 2.5, 2.2, 0],
      [-0.30, 1.525, -0.29, 0.95, 0.325, 0.5, 0.88, 0.85, 2.3, 2.1, 0],
      [-0.05, 1.49, -0.05, 0.88, 0.335, 0.47, 0.82, 0.85, 2.2, 2.05, 0],
      [0.18, 1.49, 0.19, 0.845, 0.335, 0.47, 0.8, 0.82, 2.2, 2.0, 0],
      [0.36, 1.53, 0.40, 0.84, 0.31, 0.48, 0.7, 0.84, 2.1, 2.1, 0],
      [0.47, 1.585, 0.58, 0.88, 0.275, 0.5, 0.55, 0.8, 2.0, 2.1, 0],
      [0.545, 1.635, 0.76, 0.98, 0.24, 0.5, 0.45, 0.72, 1.9, 2.1, 0.08],
      [0.62, 1.69, 0.885, 1.13, 0.20, 0.5, 0.42, 0.7, 1.9, 2.2, 0.2],
      [0.72, 1.76, 0.95, 1.33, 0.155, 0.5, 0.45, 0.75, 1.9, 2.1, 0.35],
      [0.85, 1.835, 1.01, 1.52, 0.13, 0.5, 0.5, 0.8, 1.9, 2.1, 0.52],
      [0.99, 1.895, 1.06, 1.665, 0.115, 0.5, 0.55, 0.8, 2.0, 2.1, 0.7],
      [1.11, 1.945, 1.09, 1.765, 0.10, 0.5, 0.6, 0.8, 2.0, 2.0, 0.88],
      [1.17, 1.95, 1.13, 1.80, 0.05, 0.5, 0.8, 0.8, 2, 2, 1],
    ],
    bumps: [[0.30, 1.25, 0.50, 0.10, 0.20, 0.14, 0.022], [0.20, 1.08, 0.83, 0.09, 0.09, 0.08, 0.02], [0.27, 1.47, -0.50, 0.07, 0.07, 0.08, 0.022], [0.2, 0.98, 0.55, 0.07, 0.1, 0.1, 0.018], [0.23, 1.02, -0.45, 0.07, 0.08, 0.08, 0.016],
      [0.30, 1.15, -0.72, 0.10, 0.20, 0.16, 0.02], [0.32, 1.30, -0.30, 0.10, 0.10, 0.10, -0.016], [0, 1.58, -0.62, 0.035, 0.05, 0.28, -0.012], [0, 1.62, 0.52, 0.03, 0.05, 0.08, 0.01]],
  },
  donkey: {
    ref: [0.725, 0.923, 0.286, 0.29], head: [0.901, 1.447], tail: [-0.77, 1.12], mane: [9.5, 15.3],
    st: [
      [-0.79, 1.05, -0.79, 0.93, 0.04, 0.5, 1, 1, 2, 2, 0],
      [-0.77, 1.13, -0.765, 0.82, 0.14, 0.55, 0.85, 0.8, 2.2, 2, 0],
      [-0.71, 1.195, -0.695, 0.74, 0.21, 0.55, 0.85, 0.85, 2.3, 2.1, 0],
      [-0.60, 1.235, -0.585, 0.72, 0.255, 0.56, 0.88, 0.88, 2.4, 2.2, 0],
      [-0.43, 1.24, -0.42, 0.76, 0.27, 0.53, 0.88, 0.88, 2.4, 2.2, 0],
      [-0.25, 1.215, -0.24, 0.70, 0.285, 0.5, 0.86, 0.86, 2.3, 2.1, 0],
      [-0.03, 1.195, -0.03, 0.64, 0.295, 0.46, 0.82, 0.88, 2.2, 2.05, 0],
      [0.15, 1.19, 0.16, 0.62, 0.29, 0.46, 0.8, 0.84, 2.2, 2.0, 0],
      [0.31, 1.215, 0.34, 0.62, 0.27, 0.48, 0.7, 0.84, 2.1, 2.1, 0],
      [0.40, 1.24, 0.49, 0.65, 0.245, 0.5, 0.58, 0.8, 2.0, 2.1, 0],
      [0.46, 1.27, 0.61, 0.73, 0.215, 0.5, 0.5, 0.72, 1.95, 2.1, 0.08],
      [0.53, 1.31, 0.71, 0.86, 0.18, 0.5, 0.48, 0.7, 1.95, 2.2, 0.2],
      [0.61, 1.365, 0.77, 1.0, 0.155, 0.5, 0.5, 0.75, 1.95, 2.1, 0.35],
      [0.71, 1.42, 0.82, 1.14, 0.135, 0.5, 0.55, 0.8, 1.95, 2.1, 0.52],
      [0.81, 1.47, 0.865, 1.27, 0.12, 0.5, 0.6, 0.8, 2.0, 2.1, 0.7],
      [0.90, 1.505, 0.89, 1.36, 0.105, 0.5, 0.62, 0.8, 2.0, 2.0, 0.88],
      [0.95, 1.51, 0.925, 1.39, 0.05, 0.5, 0.8, 0.8, 2, 2, 1],
    ],
    bumps: [[0.25, 1.0, 0.40, 0.08, 0.16, 0.11, 0.016], [0.16, 0.85, 0.68, 0.07, 0.07, 0.07, 0.015], [0.21, 1.17, -0.41, 0.06, 0.06, 0.07, 0.016], [0.24, 0.92, -0.58, 0.08, 0.16, 0.13, 0.014]],
  },
  camel: {
    ref: [0.95, 1.44, 0.36, 0.404], head: [1.698, 2.654], tail: [-0.98, 1.75],
    st: [
      [-1.0, 1.68, -1.0, 1.52, 0.05, 0.5, 1, 1, 2, 2, 0],
      [-0.97, 1.79, -0.965, 1.37, 0.17, 0.55, 0.85, 0.8, 2.2, 2, 0],
      [-0.89, 1.86, -0.87, 1.24, 0.25, 0.55, 0.85, 0.75, 2.3, 2.1, 0],
      [-0.74, 1.92, -0.72, 1.18, 0.30, 0.55, 0.85, 0.78, 2.3, 2.2, 0],
      [-0.58, 2.06, -0.56, 1.17, 0.325, 0.52, 0.75, 0.8, 2.1, 2.2, 0],
      [-0.43, 2.30, -0.41, 1.13, 0.34, 0.45, 0.55, 0.84, 2.0, 2.1, 0],
      [-0.29, 2.45, -0.27, 1.09, 0.35, 0.42, 0.45, 0.86, 2.0, 2.05, 0],
      [-0.12, 2.40, -0.11, 1.07, 0.355, 0.43, 0.48, 0.86, 2.0, 2.05, 0],
      [0.05, 2.18, 0.06, 1.07, 0.35, 0.47, 0.6, 0.84, 2.05, 2.0, 0],
      [0.22, 1.95, 0.24, 1.08, 0.34, 0.5, 0.75, 0.78, 2.1, 2.0, 0],
      [0.40, 1.86, 0.43, 1.08, 0.31, 0.5, 0.7, 0.7, 2.1, 2.0, 0],
      [0.55, 1.84, 0.62, 1.10, 0.27, 0.5, 0.6, 0.62, 2.0, 2.0, 0],
      [0.66, 1.83, 0.82, 1.20, 0.23, 0.5, 0.5, 0.62, 1.95, 2.1, 0.06],
      [0.78, 1.82, 0.97, 1.33, 0.19, 0.5, 0.48, 0.68, 1.95, 2.2, 0.15],
      [0.95, 1.84, 1.12, 1.47, 0.15, 0.5, 0.5, 0.72, 1.95, 2.1, 0.26],
      [1.15, 1.87, 1.27, 1.60, 0.12, 0.5, 0.55, 0.78, 1.95, 2.1, 0.38],
      [1.38, 1.90, 1.46, 1.68, 0.105, 0.5, 0.6, 0.8, 2.0, 2.1, 0.52],
      [1.56, 1.95, 1.62, 1.72, 0.10, 0.5, 0.62, 0.8, 2.0, 2.1, 0.6],
      [1.62, 2.05, 1.77, 1.86, 0.095, 0.5, 0.62, 0.8, 2.0, 2.0, 0.68],
      [1.62, 2.25, 1.80, 2.18, 0.09, 0.5, 0.65, 0.8, 2.0, 2.0, 0.78],
      [1.64, 2.45, 1.79, 2.44, 0.085, 0.5, 0.65, 0.8, 2.0, 2.0, 0.88],
      [1.66, 2.62, 1.78, 2.58, 0.08, 0.5, 0.65, 0.8, 2.0, 2.0, 0.96],
      [1.68, 2.68, 1.76, 2.62, 0.04, 0.5, 0.8, 0.8, 2, 2, 1],
    ],
    bumps: [[0.33, 1.6, 0.6, 0.1, 0.2, 0.15, 0.02], [0.3, 1.86, -0.72, 0.07, 0.07, 0.08, 0.02], [0, 1.1, 0.62, 0.09, 0.05, 0.1, 0.035]],
  },
  wolf: {
    ref: [0.85, 0.972, 0.304, 0.262], head: [1.084, 1.361], tail: [-0.87, 1.19],
    st: [
      [-0.90, 1.15, -0.90, 1.03, 0.04, 0.5, 1, 1, 2, 2, 0],
      [-0.88, 1.21, -0.875, 0.95, 0.13, 0.55, 0.85, 0.8, 2.1, 2, 0],
      [-0.80, 1.245, -0.79, 0.88, 0.19, 0.55, 0.85, 0.75, 2.2, 2.1, 0],
      [-0.66, 1.255, -0.65, 0.87, 0.215, 0.55, 0.85, 0.75, 2.2, 2.1, 0],
      [-0.48, 1.255, -0.47, 0.92, 0.20, 0.55, 0.85, 0.78, 2.2, 2.0, 0],
      [-0.30, 1.255, -0.29, 0.91, 0.19, 0.55, 0.85, 0.75, 2.1, 2.0, 0],
      [-0.12, 1.26, -0.11, 0.82, 0.215, 0.52, 0.82, 0.7, 2.1, 2.0, 0],
      [0.08, 1.27, 0.09, 0.72, 0.245, 0.5, 0.78, 0.66, 2.1, 1.95, 0],
      [0.26, 1.29, 0.28, 0.66, 0.255, 0.52, 0.72, 0.62, 2.1, 1.95, 0],
      [0.40, 1.31, 0.44, 0.645, 0.245, 0.53, 0.65, 0.64, 2.0, 1.95, 0],
      [0.50, 1.335, 0.60, 0.68, 0.23, 0.53, 0.6, 0.62, 2.0, 1.95, 0.06],
      [0.58, 1.36, 0.70, 0.79, 0.205, 0.53, 0.62, 0.62, 2.0, 2.0, 0.18],
      [0.67, 1.385, 0.79, 0.92, 0.185, 0.52, 0.64, 0.7, 2.0, 2.0, 0.32],
      [0.78, 1.405, 0.89, 1.05, 0.165, 0.52, 0.66, 0.75, 2.0, 2.0, 0.48],
      [0.90, 1.415, 0.98, 1.15, 0.145, 0.5, 0.68, 0.78, 2.0, 2.0, 0.64],
      [1.0, 1.42, 1.05, 1.22, 0.125, 0.5, 0.7, 0.8, 2.0, 2.0, 0.8],
      [1.08, 1.41, 1.1, 1.27, 0.10, 0.5, 0.72, 0.8, 2.0, 2.0, 0.92],
      [1.13, 1.40, 1.14, 1.30, 0.05, 0.5, 0.8, 0.8, 2, 2, 1],
    ],
    bumps: [[0.22, 1.08, 0.45, 0.08, 0.15, 0.12, 0.014], [0.18, 1.13, -0.62, 0.08, 0.14, 0.13, 0.014]],
  },
  bear: {
    ref: [0.875, 1.008, 0.388, 0.412], head: [1.1, 1.27], tail: [-0.9, 1.18],
    st: [
      [-0.92, 1.12, -0.92, 0.96, 0.06, 0.5, 1, 1, 2, 2, 0],
      [-0.89, 1.24, -0.885, 0.82, 0.20, 0.52, 0.85, 0.85, 2.1, 2.0, 0],
      [-0.80, 1.31, -0.79, 0.72, 0.30, 0.52, 0.88, 0.85, 2.2, 2.1, 0],
      [-0.64, 1.35, -0.63, 0.68, 0.36, 0.5, 0.88, 0.86, 2.2, 2.1, 0],
      [-0.44, 1.37, -0.43, 0.66, 0.385, 0.5, 0.86, 0.88, 2.2, 2.1, 0],
      [-0.20, 1.385, -0.20, 0.63, 0.40, 0.48, 0.85, 0.88, 2.2, 2.1, 0],
      [0.04, 1.41, 0.04, 0.62, 0.40, 0.47, 0.82, 0.86, 2.2, 2.1, 0],
      [0.24, 1.48, 0.25, 0.615, 0.395, 0.46, 0.75, 0.84, 2.1, 2.1, 0],
      [0.40, 1.55, 0.43, 0.63, 0.38, 0.46, 0.68, 0.8, 2.0, 2.1, 0],
      [0.53, 1.56, 0.60, 0.68, 0.35, 0.47, 0.66, 0.78, 2.0, 2.1, 0],
      [0.65, 1.52, 0.76, 0.77, 0.31, 0.5, 0.7, 0.78, 2.0, 2.1, 0.1],
      [0.77, 1.46, 0.88, 0.88, 0.27, 0.5, 0.75, 0.8, 2.0, 2.1, 0.28],
      [0.89, 1.40, 0.98, 0.98, 0.23, 0.5, 0.78, 0.82, 2.0, 2.0, 0.48],
      [1.0, 1.35, 1.07, 1.06, 0.20, 0.5, 0.8, 0.82, 2.0, 2.0, 0.68],
      [1.1, 1.31, 1.14, 1.12, 0.16, 0.5, 0.8, 0.82, 2.0, 2.0, 0.86],
      [1.17, 1.29, 1.19, 1.15, 0.08, 0.5, 0.8, 0.8, 2, 2, 1],
    ],
    bumps: [[0, 1.57, 0.47, 0.18, 0.08, 0.2, 0.03], [0.36, 1.05, 0.45, 0.12, 0.2, 0.17, 0.025], [0.34, 1.05, -0.62, 0.12, 0.2, 0.17, 0.025]],
  },
  elephant: {
    ref: [1.3, 2.001, 0.725, 0.832], head: [1.516, 2.289], tail: [-1.36, 2.2],
    st: [
      [-1.38, 2.08, -1.38, 1.80, 0.14, 0.5, 1, 1, 2, 2, 0],
      [-1.33, 2.34, -1.32, 1.50, 0.42, 0.52, 0.9, 0.85, 2.2, 2.0, 0],
      [-1.2, 2.51, -1.17, 1.32, 0.6, 0.52, 0.9, 0.85, 2.3, 2.1, 0],
      [-0.95, 2.645, -0.93, 1.25, 0.7, 0.5, 0.88, 0.85, 2.3, 2.1, 0],
      [-0.6, 2.735, -0.58, 1.20, 0.76, 0.48, 0.85, 0.86, 2.3, 2.1, 0],
      [-0.22, 2.785, -0.22, 1.16, 0.79, 0.47, 0.82, 0.88, 2.2, 2.1, 0],
      [0.15, 2.79, 0.15, 1.165, 0.785, 0.47, 0.8, 0.87, 2.2, 2.1, 0],
      [0.48, 2.755, 0.50, 1.22, 0.75, 0.48, 0.78, 0.84, 2.2, 2.1, 0],
      [0.78, 2.69, 0.83, 1.33, 0.68, 0.5, 0.75, 0.8, 2.2, 2.1, 0],
      [1.02, 2.6, 1.10, 1.5, 0.58, 0.52, 0.75, 0.8, 2.1, 2.1, 0.1],
      [1.24, 2.54, 1.32, 1.66, 0.5, 0.52, 0.75, 0.82, 2.1, 2.1, 0.3],
      [1.46, 2.53, 1.52, 1.79, 0.42, 0.52, 0.78, 0.85, 2.1, 2.1, 0.55],
      [1.7, 2.52, 1.74, 1.9, 0.34, 0.52, 0.8, 0.85, 2.0, 2.0, 0.8],
      [1.95, 2.48, 1.98, 2.0, 0.24, 0.5, 0.8, 0.85, 2.0, 2.0, 1],
    ],
    bumps: [[0.68, 1.95, 0.72, 0.18, 0.4, 0.28, 0.04], [0.62, 2.0, -0.92, 0.2, 0.4, 0.3, 0.04], [0, 2.8, -0.05, 0.12, 0.08, 0.5, 0.025], [0.74, 2.2, -0.35, 0.15, 0.2, 0.25, -0.025]],
  },
  mammoth: {
    ref: [1.375, 2.112, 0.858, 0.9958], head: [1.595, 2.475], tail: [-1.44, 2.35],
    st: [
      [-1.46, 2.25, -1.46, 1.95, 0.16, 0.5, 1, 1, 2, 2, 0],
      [-1.40, 2.48, -1.39, 1.62, 0.48, 0.52, 0.9, 0.85, 2.2, 2.0, 0],
      [-1.26, 2.64, -1.23, 1.45, 0.68, 0.52, 0.9, 0.85, 2.3, 2.1, 0],
      [-1.0, 2.76, -0.98, 1.38, 0.8, 0.5, 0.88, 0.85, 2.3, 2.1, 0],
      [-0.62, 2.86, -0.6, 1.32, 0.86, 0.48, 0.86, 0.86, 2.3, 2.1, 0],
      [-0.22, 2.93, -0.22, 1.29, 0.89, 0.47, 0.84, 0.88, 2.2, 2.1, 0],
      [0.14, 3.0, 0.14, 1.29, 0.89, 0.47, 0.8, 0.87, 2.2, 2.1, 0],
      [0.44, 3.04, 0.46, 1.33, 0.86, 0.48, 0.72, 0.84, 2.1, 2.1, 0],
      [0.72, 3.07, 0.78, 1.43, 0.79, 0.5, 0.62, 0.8, 2.0, 2.1, 0],
      [0.98, 3.12, 1.06, 1.6, 0.68, 0.52, 0.6, 0.8, 2.0, 2.1, 0.1],
      [1.18, 3.03, 1.30, 1.78, 0.58, 0.52, 0.65, 0.82, 2.0, 2.1, 0.3],
      [1.36, 2.94, 1.50, 1.93, 0.5, 0.52, 0.7, 0.85, 2.0, 2.0, 0.55],
      [1.58, 2.92, 1.68, 2.04, 0.42, 0.52, 0.75, 0.85, 2.0, 2.0, 0.8],
      [1.85, 2.9, 1.9, 2.15, 0.3, 0.5, 0.8, 0.85, 2.0, 2.0, 1],
    ],
    bumps: [[0, 3.14, 0.98, 0.3, 0.1, 0.28, 0.04], [0.8, 2.1, 0.8, 0.2, 0.45, 0.3, 0.04], [0.72, 2.1, -0.95, 0.2, 0.45, 0.3, 0.04]],
  },
};
function crv(a, b, c, d, t) { const t2 = t * t, t3 = t2 * t; return 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); }
/** Estação interpolada (Catmull-Rom em todos os números) no índice fracionário f. */
function stAt(S, f, out) {
  const n = S.length, i = Math.min(n - 2, Math.max(0, Math.floor(f))), t = clamp(f - i, 0, 1);
  const A = S[Math.max(0, i - 1)], B = S[i], C = S[i + 1], D = S[Math.min(n - 1, i + 2)];
  for (let j = 0; j < B.length; j++) out[j] = crv(A[j], B[j], C[j], D[j], t);
  return out;
}
/** Corpo de uma espécie: estações já em metros da espécie + seção interpolada + ponto da superfície. */
function makeBody(species, R) {
  const D = BODY[species] || BODY.horse;
  const [zf0, cy0, rd0, rx00] = D.ref;
  const kz = R.zf / zf0, ky = R.rd / rd0, kx = (0.34 * R.k * R.S.girth) / rx00;
  const Y = y => R.cy + (y - cy0) * ky;
  const S = D.st.map(s => [s[0] * kz, Y(s[1]), s[2] * kz, Y(s[3]), s[4] * kx, s[5], s[6], s[7], s[8], s[9], s[10]]);
  // o fim do pescoço vai até a cabeça da ossada (vale quando as proporções da espécie mudam)
  const dz = R.J.head[2] - D.head[0] * kz, dy = R.J.head[1] - Y(D.head[1]);
  if (Math.abs(dz) + Math.abs(dy) > 1e-4) for (const s of S) { s[0] += dz * s[10]; s[2] += dz * s[10]; s[1] += dy * s[10]; s[3] += dy * s[10]; }
  const bumps = (D.bumps || []).map(b => [b[0] * kx, Y(b[1]), b[2] * kz, b[3] * kx, b[4] * ky, b[5] * kz, b[6] * kx]);
  const tmp = new Array(11);
  /** Seção no índice f → { cz, cy (centro), vz, vy (eixo de baixo p/ cima), W, rT, rB, wT, wB, eT, eB, nw }. */
  const ring = (f, o = {}) => {
    const s = stAt(S, f, tmp);
    const dzs = s[0] - s[2], dys = s[1] - s[3], Hh = Math.hypot(dzs, dys) || 1e-6, c = clamp(s[5], 0.05, 0.95);
    o.f = f; o.vz = dzs / Hh; o.vy = dys / Hh; o.cz = s[2] + dzs * c; o.cy = s[3] + dys * c; o.rT = Hh * (1 - c); o.rB = Hh * c;
    o.W = Math.max(0.004, s[4]); o.wT = clamp(s[6], 0.2, 1); o.wB = clamp(s[7], 0.2, 1); o.eT = 2 / Math.max(1.2, s[8]); o.eB = 2 / Math.max(1.2, s[9]); o.nw = clamp(s[10], 0, 1);
    return o;
  };
  const bumpAt = (x, y, z) => {
    let d = 0;
    for (const b of bumps) {
      const ex = b[0] > 0 ? (Math.abs(x) - b[0]) / b[3] : x / b[3], ey = (y - b[1]) / b[4], ez = (z - b[2]) / b[5];
      const q = ex * ex + ey * ey + ez * ez;
      if (q < 9) d += b[6] * Math.exp(-q);
    }
    return d;
  };
  /** Ponto da superfície na seção o, ângulo a (0 = lado +x na parte mais larga, π/2 = em cima), afastado `off`. */
  const point = (o, a, off, out) => {
    const cs = Math.cos(a), sn = Math.sin(a), up = sn >= 0, e = up ? o.eT : o.eB, rv = up ? o.rT : o.rB;
    const X = Math.sign(cs) * Math.abs(cs) ** e, Yv = Math.sign(sn) * Math.abs(sn) ** e;
    const tp = 1 - (1 - (up ? o.wT : o.wB)) * Math.abs(Yv) ** 1.6;
    const x = X * o.W * tp, v = Yv * rv;
    let nx = x / (o.W * o.W), nv = v / (rv * rv); const nl = Math.hypot(nx, nv) || 1; nx /= nl; nv /= nl;
    const px = x, py = o.cy + o.vy * v, pz = o.cz + o.vz * v;
    const d = off + (bumps.length ? bumpAt(px, py, pz) : 0);
    return out.set(px + nx * d, py + o.vy * nv * d, pz + o.vz * nv * d);
  };
  let fBody = 0;
  while (fBody < S.length - 1 && S[fBody + 1][10] === 0) fBody++;
  const zs = [];
  for (let i = 0; i <= fBody * 8; i++) zs.push(ring(i / 8).cz);
  /** Índice da seção do TRONCO cujo centro está em z (para manta, sela, cilha, capa e pelo). */
  const fAtZ = z => { if (z <= zs[0]) return 0; for (let i = 1; i < zs.length; i++) if (z <= zs[i]) return (i - 1 + (z - zs[i - 1]) / Math.max(1e-6, zs[i] - zs[i - 1])) / 8; return fBody; };
  const _t = new THREE.Vector3();
  const topY = z => point(ring(fAtZ(z)), PI / 2, 0, _t).y;
  const halfW = Math.max(...S.slice(0, fBody + 1).map(s => s[4]));
  let tops = null;
  /** Altura do alto do corpo em z, inclusive no pescoço (a linha de cima avança sempre em z). */
  const topAt = z => {
    if (!tops) { tops = []; for (let i = 0; i <= (S.length - 1) * 8; i++) { const p = point(ring(i / 8), PI / 2, 0, _t); tops.push([p.z, p.y]); } }
    if (z <= tops[0][0]) return tops[0][1];
    for (let i = 1; i < tops.length; i++) if (z <= tops[i][0]) { const a = tops[i - 1], b = tops[i], u = (z - a[0]) / Math.max(1e-6, b[0] - a[0]); return a[1] + (b[1] - a[1]) * u; }
    return tops[tops.length - 1][1];
  };
  return { D, S, ring, point, fAtZ, topY, topAt, fBody, halfW, bumpAt };
}
/** Tubo liso por uma polilinha (Catmull-Rom), seção elíptica [largura, profundidade] por ponto; pesos por trecho com
 *  mistura dos dois lados de cada junta (V6 F: antes só depois da junta, e a seção era redonda). */
function limb(sk, pts, rads, bones, parent, color, n = 11, sub = 3) {
  const P = pts.map(p => new THREE.Vector3(...p));
  const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
  const m = (P.length - 1) * sub;
  const rings = [], ringW = [];
  const T = new THREE.Vector3(), Y = new THREE.Vector3(), C = new THREE.Vector3();
  const last = P.length - 1;
  for (let i = 0; i <= m; i++) {
    const u = i / m;
    curve.getPoint(u, C);
    curve.getTangent(u, T); T.x = 0; if (T.lengthSq() < 1e-8) T.set(0, -1, 0); T.normalize();
    const segF = u * last, j = Math.min(last - 1, Math.floor(segF)), t = segF - j;
    const ra = rads[Math.max(0, j - 1)], rb = rads[j], rc = rads[j + 1], rdd = rads[Math.min(last, j + 2)];
    const rxx = Math.max(0.0005, crv(ra[0], rb[0], rc[0], rdd[0], t)), rz = Math.max(0.0005, crv(ra[1], rb[1], rc[1], rdd[1], t));
    Y.crossVectors(T, _X).normalize();
    const ring = [];
    for (let q = 0; q < n; q++) { const a = (q / n) * PI * 2; const x = Math.cos(a) * rxx, y = Math.sin(a) * rz; ring.push([C.x + x, C.y + Y.y * y, C.z + Y.z * y]); }
    rings.push(ring);
    const bj = bones[j], prev = j > 0 ? bones[j - 1] : parent, next = j < bones.length - 1 ? bones[j + 1] : null;
    if (t < 0.25 && prev !== bj && prev !== null) ringW.push([[bj, 0.5 + t * 2], [prev, 0.5 - t * 2]]);
    else if (t > 0.75 && next !== null && next !== bj) ringW.push([[bj, 0.5 + (1 - t) * 2], [next, 0.5 - (1 - t) * 2]]);
    else ringW.push([[bj, 1]]);
  }
  const g = loft(rings);
  const nv = rings.length * n;
  sk.add(g, color, (v, idx) => (idx < nv ? ringW[Math.floor(idx / n)] : idx === nv ? ringW[0] : ringW[ringW.length - 1]));
}
const _X = new THREE.Vector3(1, 0, 0);
/** Seção perpendicular à direção D (D no plano yz): raios de cima/de baixo diferentes. */
function secRing(n, C, D, rx, ryT, ryB, sq = 1.12) {
  const Y = new THREE.Vector3().crossVectors(D, _X).normalize();
  if (Y.y < 0) Y.negate();
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2, c = Math.cos(a), s = Math.sin(a);
    const x = Math.sign(c) * Math.abs(c) ** (1 / sq) * rx, y = Math.sign(s) * Math.abs(s) ** (1 / sq) * (s >= 0 ? ryT : ryB);
    out.push([C.x + x, C.y + Y.y * y, C.z + Y.z * y]);
  }
  return out;
}
/** Ponto ao longo de uma polilinha de seções (t 0..1 em `prof`), interpolado. */
function profAt(prof, t) {
  for (let i = 1; i < prof.length; i++) if (t <= prof[i][0]) { const a = prof[i - 1], b = prof[i], u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]); return a.map((v, j) => v + (b[j] - v) * u); }
  return prof[prof.length - 1];
}
// cabeça: [t (0 nuca .. 1 focinho), meia largura, alto, baixo] × k × S.head ; L = comprimento × k × S.head
// V6 (F): ganacha (bochecha redonda embaixo-atrás) e chanfro mais fino no cavalo/mula
const HEADS = {
  horse: { L: 0.6, dir: [0, -0.74, 0.67], p: [[0, 0.1, 0.105, 0.14], [0.12, 0.118, 0.11, 0.172], [0.26, 0.11, 0.098, 0.148], [0.4, 0.088, 0.086, 0.104], [0.6, 0.072, 0.074, 0.08], [0.8, 0.066, 0.07, 0.074], [0.92, 0.07, 0.068, 0.074], [1, 0.05, 0.042, 0.047]] },
  donkey: { L: 0.56, dir: [0, -0.7, 0.71], p: [[0, 0.1, 0.1, 0.14], [0.15, 0.112, 0.1, 0.16], [0.3, 0.1, 0.09, 0.13], [0.45, 0.088, 0.082, 0.098], [0.65, 0.075, 0.072, 0.08], [0.88, 0.078, 0.07, 0.08], [1, 0.055, 0.045, 0.05]] },
  wolf: { L: 0.46, dir: [0, -0.18, 0.98], p: [[0, 0.135, 0.13, 0.12], [0.2, 0.14, 0.13, 0.12], [0.42, 0.105, 0.095, 0.09], [0.62, 0.068, 0.065, 0.06], [0.86, 0.05, 0.045, 0.045], [1, 0.03, 0.03, 0.03]] },
  bear: { L: 0.34, dir: [0, -0.3, 0.95], p: [[0, 0.17, 0.17, 0.15], [0.25, 0.18, 0.17, 0.15], [0.5, 0.14, 0.12, 0.11], [0.72, 0.085, 0.08, 0.075], [0.9, 0.07, 0.065, 0.06], [1, 0.045, 0.045, 0.04]] },
  camel: { L: 0.55, dir: [0, -0.25, 0.97], p: [[0, 0.08, 0.08, 0.1], [0.25, 0.086, 0.08, 0.09], [0.55, 0.07, 0.065, 0.08], [0.8, 0.06, 0.055, 0.075], [0.94, 0.066, 0.05, 0.072], [1, 0.045, 0.035, 0.05]] },
};
// pernas: [ponto (fração entre juntas), largura, profundidade] (× raio da perna). Juntas: top (dentro do corpo), a
// (cotovelo / soldra), b (joelho / jarrete), c (boleto / pata), d (chão)
const LEGS = {
  hoofF: [['top', 1.15, 1.5], ['top-a', 0.5, 1.3, 1.7], ['a', 1.45, 1.95], ['a-b', 0.33, 1.22, 1.55], ['a-b', 0.75, 0.95, 1.12], ['b', 0.96, 1.06], ['b-c', 0.28, 0.74, 0.92], ['b-c', 0.72, 0.68, 0.94], ['c', 0.88, 1.06], ['hoof', 0.74, 0.78]],
  hoofH: [['topH', 1.3, 1.7], ['topH-a', 0.5, 1.5, 2.0], ['a', 1.62, 2.3], ['a-b', 0.32, 1.48, 2.05], ['a-b', 0.72, 1.02, 1.45], ['b', 0.95, 1.42], ['b-c', 0.22, 0.78, 1.04], ['b-c', 0.68, 0.7, 0.95], ['c', 0.88, 1.06], ['hoof', 0.74, 0.78]],
  pawF: [['top', 1.25, 1.55], ['top-a', 0.5, 1.4, 1.75], ['a', 1.45, 1.85], ['a-b', 0.4, 1.12, 1.3], ['b', 0.86, 0.96], ['b-c', 0.5, 0.8, 0.9], ['c', 0.92, 1.02]],
  pawH: [['top', 1.4, 1.8], ['top-a', 0.5, 1.55, 2.0], ['a', 1.55, 2.1], ['a-b', 0.4, 1.15, 1.6], ['b', 0.86, 1.12], ['b-c', 0.5, 0.78, 0.9], ['c', 0.92, 1.02]],
  pillarF: [['top', 1.0, 1.1], ['a', 1.38, 1.46], ['a-b', 0.45, 1.3, 1.36], ['b', 1.22, 1.26], ['b-c', 0.5, 1.13, 1.17], ['c', 1.1, 1.14], ['foot', 1.3, 1.4]],
  pillarH: [['top', 1.05, 1.2], ['a', 1.48, 1.62], ['a-b', 0.45, 1.36, 1.45], ['b', 1.22, 1.28], ['b-c', 0.5, 1.13, 1.17], ['c', 1.1, 1.14], ['foot', 1.3, 1.4]],
};

function buildMeshV6(species, params, key) {
  const R = rigDef(species, params);
  const { S, k, J, legs, cy, zr, zf, legR, rd } = R;
  const far = DQ < 0.5;
  const coat = COATS[params.coat] || COATS[S.coat] || COATS.baio;
  const base = new THREE.Color(coat[0]), dark = new THREE.Color(coat[1]);
  const lightBelly = species === 'donkey' || species === 'wolf' ? 0.5 : species === 'camel' ? 0.25 : species === 'bear' ? 0.05 : S.trunk ? 0 : 0.1;
  const belly = base.clone().lerp(new THREE.Color('#f0e6d6'), lightBelly);
  const pinto = coat[2] === 'pinto';
  const dapple = params.coat === 'tordilho';
  const points = (species === 'horse' || species === 'donkey') && (params.coat === 'baio' || !params.coat && species === 'horse'); // pontas escuras (baio)
  const white = new THREE.Color('#ece7de');
  const equine = species === 'horse' || species === 'donkey';
  const hairCol = equine ? (params.coat === 'branco' ? new THREE.Color('#d9d2c4') : params.coat === 'alazao' ? base.clone().lerp(new THREE.Color('#c9873c'), 0.35) : dark) : dark;
  const hoof = new THREE.Color(S.digit ? '#2b2826' : '#2a221c');
  const noise = v => Math.sin(v.x * 7.1 + v.z * 3.3) * Math.cos(v.y * 5.2 - v.z * 2.1) + Math.sin(v.z * 9.7 + v.y * 2.2) * 0.5;
  const wrinkle = v => 0.93 + 0.07 * Math.sin(v.y * 31 / k + Math.sin(v.z * 3.1 / k) * 2.2 + Math.sin(v.x * 5 / k));
  const coatCol = (v, c) => {
    const t = clamp((v.y - (cy - rd)) / (2 * rd), 0, 1);
    c.copy(belly).lerp(base, smooth(0.08, 0.55, t));
    c.multiplyScalar(0.9 + 0.1 * smooth(0.2, 1, t));                                   // dorso pega mais luz
    if (dapple) { const d = Math.sin(v.x * 19 + v.z * 5) * Math.sin(v.z * 17 - v.y * 11) * Math.sin(v.y * 15 + v.x * 7); c.lerp(white, d > 0.25 ? 0.28 : 0); }
    if (pinto && noise(v) > 0.35) c.copy(white);
    if (species === 'wolf') c.lerp(dark, 0.45 * smooth(cy + 0.5 * rd, cy + 1.05 * rd, v.y)); // sela escura no dorso
    if (S.trunk && !S.fur) c.multiplyScalar(wrinkle(v));
    if (S.fur) { const st2 = Math.sin(v.x * 23 / k + v.z * 31 / k + Math.sin(v.y * 4 / k) * 3); c.lerp(dark, 0.3 + 0.25 * st2); }
    c.multiplyScalar(0.94 + 0.06 * Math.sin(v.z * 13 / k + v.y * 7 / k));
    return c;
  };
  const B = { root: 0, pelvis: 1, chest: 2, neck1: 3, neck2: 4, head: 5, tail1: 22, tail2: 23, tail3: 24, trunk1: 25, trunk2: 26, trunk3: 27, earL: 28, earR: 29 };
  const W2 = v => { const w = smooth(zr * 0.4, zf * 0.4, v.z); return [[B.chest, w], [B.pelvis, 1 - w]]; };
  const H = () => [[B.head, 1]];
  const sk = new Skin();
  const P3 = () => new THREE.Vector3();
  // ---------------------------------------------------------------- corpo (garupa → pescoço)
  const body = makeBody(species, R);
  R.halfW = body.halfW;
  const nS = body.S.length;
  const n = far ? 10 : S.fur ? 16 : 18, sub = far ? 1 : 2;
  const rings = [], info = [];
  const _p = P3();
  for (let i = 0, m = (nS - 1) * sub; i <= m; i++) {
    const o = body.ring(i / sub, {});
    const r = [];
    for (let q = 0; q < n; q++) r.push(body.point(o, (q / n) * PI * 2, 0, _p).toArray());
    rings.push(r); info.push(o);
  }
  const nv = rings.length * n;
  const ringOf = idx => (idx < nv ? Math.floor(idx / n) : idx === nv ? 0 : info.length - 1);
  const spineW = (o, z) => {
    const w0 = o.nw;
    if (w0 <= 0) { const w = smooth(zr * 0.4, zf * 0.4, z); return [[B.chest, w], [B.pelvis, 1 - w]]; }
    if (w0 < 0.25) { const u = w0 / 0.25; return [[B.neck1, u], [B.chest, 1 - u]]; }
    if (w0 < 0.6) { const u = (w0 - 0.25) / 0.35; return [[B.neck2, u], [B.neck1, 1 - u]]; }
    const u = ((w0 - 0.6) / 0.4) * 0.85; return [[B.head, u], [B.neck2, 1 - u]];
  };
  // pele perto do ombro/coxa acompanha a perna (some a "placa" do alto da perna e o facetado no galope)
  const legInf = legs.map((L, i) => ({ s: L.s, b: 6 + i * 4, top: L.top, a: L.a, zc: L.front ? (L.top[2] + L.a[2]) / 2 + 0.03 * k : (L.top[2] + L.a[2]) / 2 - 0.05 * k, sz: (L.front ? 0.17 : 0.22) * k * (S.trunk ? 1.4 : 1), w: S.trunk ? 0.5 : L.front ? 0.62 : 0.55, x0: Math.abs(L.top[0]) }));
  const legPull = v => {
    let wl = 0, lb = 0;
    for (const L of legInf) {
      if (v.x * L.s <= 0) continue;
      const lat = smooth(0.02 * k, L.x0 + 0.05 * k, v.x * L.s);
      const vert = smooth(L.top[1] + 0.04 * k, L.a[1] + 0.03 * k, v.y);
      const dz2 = (v.z - L.zc) / L.sz;
      const w = L.w * lat * vert * Math.exp(-dz2 * dz2);
      if (w > wl) { wl = w; lb = L.b; }
    }
    return [wl, lb];
  };
  const bodyW = (v, idx) => {
    const o = info[ringOf(idx)];
    const sw = spineW(o, v.z);
    if (o.nw > 0) return sw;
    const [wl, lb] = legPull(v);
    if (wl < 0.02) return sw;
    return [[lb, wl], ...sw.map(([b, w]) => [b, w * (1 - wl)])];
  };
  const qH = Array.from({ length: n }, (_, q) => (Math.sin((q / n) * PI * 2) + 1) / 2);
  const aoLegs = (v, base0) => {
    let ao = base0;
    for (const L of legs) {
      if (v.x * L.s <= 0) continue;
      const ez = (v.z - L.a[2]) / (0.14 * k), ey = (v.y - L.a[1] - 0.05 * k) / (0.13 * k);
      ao -= 0.2 * Math.exp(-ez * ez - ey * ey);
    }
    return ao;
  };
  const bodyC = (v, c, idx) => {
    coatCol(v, c);
    const ri = ringOf(idx), o = info[ri];
    const hr = idx < nv ? qH[idx % n] : 0.5;
    let ao = 1 - 0.17 * smooth(0.34, 0.02, hr) + 0.04 * smooth(0.75, 1, hr);   // barriga na sombra, dorso claro
    if (o.nw === 0) ao = aoLegs(v, ao);
    else if (o.nw < 0.4) ao -= 0.13 * smooth(0.42, 0.08, hr) * (1 - o.nw / 0.4);  // dobra pescoço × peito
    if (S.ruff && o.nw > 0 && o.nw < 0.6) c.lerp(belly, 0.3 * smooth(0.6, 0.1, hr));
    return c.multiplyScalar(Math.max(0.55, ao));
  };
  sk.add(loft(rings), bodyC, bodyW);
  if (!S.trunk) { // coalheira da carruagem/carroça: seção da base do pescoço (models.js)
    const o = body.ring(body.fBody + 1.3, {}), H2 = (o.rT + o.rB) / 2;
    R.collar = { y: o.cy + o.vy * (o.rT - o.rB) / 2, z: o.cz + o.vz * (o.rT - o.rB) / 2, rx: Math.atan2(o.vz, o.vy), sx: o.W + 0.035 * k, sy: H2 + 0.03 * k };
  }
  R.seatZ = (species === 'camel' ? -0.25 : 0.05) * k;
  R.seatY = body.topY(R.seatZ);
  // ---------------------------------------------------------------- cabeça
  const hd = new THREE.Vector3(...J.head);
  let hl = 0.5 * k, hDir = new THREE.Vector3(0, -0.5, 1).normalize(), hProf = null;
  if (S.trunk) trunkHead(sk, R, B, species, base, dark, S.fur ? (v, c) => { coatCol(v, c); return c.multiplyScalar(0.95); } : (v, c) => { c.copy(base).multiplyScalar(wrinkle(v) * (0.97 + 0.03 * Math.sin(v.x * 23 + v.y * 17))); return c; });
  else {
    const HS = HEADS[species] || HEADS.horse;
    hl = HS.L * k * S.head;
    hDir = new THREE.Vector3(...HS.dir).normalize();
    hProf = HS.p;
    const hRings = [];
    const muzzleC = species === 'horse' ? new THREE.Color('#2a2420').lerp(base, params.coat === 'branco' || dapple ? 0.75 : 0.3) : species === 'donkey' ? white.clone().lerp(base, 0.2) : species === 'camel' ? base.clone().lerp(new THREE.Color('#e8d6b8'), 0.3) : dark;
    const st0 = hd.clone().addScaledVector(hDir, -0.06 * k);
    const ts = far ? hProf.map(p => p[0]) : [0, 0.07, 0.14, 0.22, 0.32, 0.45, 0.6, 0.75, 0.87, 0.95, 1];
    for (const t of ts) {
      const [, w, hT, hB] = profAt(hProf, t);
      const C = st0.clone().addScaledVector(hDir, (hl + 0.06 * k) * t);
      hRings.push(secRing(far ? 8 : 16, C, hDir, w * k * S.head, hT * k * S.head, hB * k * S.head, 1.15));
    }
    sk.add(loft(hRings), (v, c) => { const t = clamp(v.clone().sub(st0).dot(hDir) / hl, 0, 1); c.copy(base).lerp(muzzleC, smooth(0.6, 0.95, t)); if (species === 'wolf') c.lerp(belly, 0.35 * smooth(hd.y, hd.y - 0.12 * k, v.y)); return c; }, H);
    const Yh = new THREE.Vector3().crossVectors(hDir, _X).normalize(); if (Yh.y < 0) Yh.negate();
    const at = (t, x, y) => st0.clone().addScaledVector(hDir, (hl + 0.06 * k) * t).addScaledVector(_X, x).addScaledVector(Yh, y);
    const sh = k * S.head;
    // olhos (globo escuro + pálpebra), narinas, boca
    const eyeT = species === 'camel' ? 0.2 : 0.24;
    const ep = profAt(hProf, eyeT);
    for (const s of [1, -1]) {
      const e = at(eyeT, s * ep[1] * sh * 0.9, ep[2] * sh * 0.4);
      sk.add(ellip(e.toArray(), [0.022 * sh, 0.026 * sh, 0.028 * sh], 8, 6), '#120d0b', H);
      if (!far) {
        sk.add(ellip(at(eyeT + 0.01, s * ep[1] * sh * 0.88, ep[2] * sh * 0.62).toArray(), [0.03 * sh, 0.012 * sh, 0.034 * sh], 8, 4), (v, c) => c.copy(base).multiplyScalar(0.8), H);
        sk.add(ellip(at(eyeT + 0.012, s * ep[1] * sh * 0.97, ep[2] * sh * 0.48).toArray(), [0.006 * sh, 0.006 * sh, 0.006 * sh], 5, 4), '#d9d4cc', H); // brilho
      }
      if (!S.snout) { const np = profAt(hProf, 0.95); sk.add(ellip(at(0.955, s * np[1] * sh * 0.55, np[2] * sh * 0.15).toArray(), [0.016 * sh, 0.022 * sh, 0.017 * sh], 6, 4), '#15100e', H); }
    }
    if (S.snout) sk.add(ellip(at(1.0, 0, 0.03 * sh).toArray(), [0.032 * sh, 0.026 * sh, 0.026 * sh], 8, 6), '#101010', H); // trufa
    { const mp = profAt(hProf, 0.86); sk.add(ellip(at(0.86, 0, -mp[3] * sh * 0.55).toArray(), [mp[1] * sh * 0.8, 0.008 * sh, 0.05 * sh], 8, 4), '#1a1210', H); }
    // orelhas
    const earT = 0.04, eT = profAt(hProf, earT);
    for (const s of [1, -1]) {
      const eb = at(earT, s * eT[1] * sh * 0.55, eT[2] * sh * 0.9);
      let g;
      if (species === 'bear') { g = new THREE.SphereGeometry(1, 8, 6, 0, PI); g.scale(0.045 * sh, 0.045 * sh, 0.022 * sh); g.translate(0, 0.02 * sh, 0); }
      else {
        const eh = 0.13 * k * S.ears, er = (species === 'wolf' ? 0.05 : 0.038) * k * S.ears ** 0.4;
        g = new THREE.ConeGeometry(er, eh, species === 'wolf' ? 4 : 7, 2); g.scale(1, 1, 0.55);
        // V6 (F): orelha em concha (a frente afunda) e mais larga no meio
        const ep2 = g.attributes.position;
        for (let j = 0; j < ep2.count; j++) { const y = ep2.getY(j), z = ep2.getZ(j); const u = 0.5 - y / eh; ep2.setX(j, ep2.getX(j) * (1 + 0.25 * Math.sin(PI * clamp(u, 0, 1)))); if (z > 0) ep2.setZ(j, z * 0.35); }
        g.computeVertexNormals();
        g.translate(0, eh / 2, 0);
      }
      g.rotateZ(-s * (species === 'donkey' ? 0.42 : species === 'wolf' ? 0.25 : 0.2)); g.rotateX(species === 'wolf' ? 0.15 : -0.15);
      g.translate(eb.x, eb.y, eb.z);
      sk.add(g, (v, c) => c.copy(species === 'wolf' || species === 'donkey' ? dark : base).multiplyScalar(0.92), () => [[s > 0 ? B.earL : B.earR, 1]]);
    }
    if (S.mane === 'horse') for (const s of [1, -1, 0]) { // topete
      const tp = at(0.06, s * 0.025 * sh, eT[2] * sh * 1.02);
      const g = new THREE.BoxGeometry(0.03 * sh, 0.15 * sh, 0.015 * sh); g.translate(0, -0.07 * sh, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), hDir.clone().multiplyScalar(0.8).addScaledVector(Yh, -0.6).normalize()));
      g.translate(tp.x, tp.y, tp.z);
      sk.add(g, hairCol, H);
    }
  }
  // ---------------------------------------------------------------- crina (segue a crista do pescoço)
  if (S.mane && body.D.mane) {
    // V6 (21/F): faixa contínua com volume que sai da crista e cai pelo lado (+x) com a borda ondulada; a mula tem a
    // "escova" curta em pé. Agora encosta na superfície do pescoço (antes podia sobrar fresta)
    const [f0, f1] = body.D.mane;
    const N = far ? 6 : 16;
    const mr = [], mw = [];
    const pt = (o, a, off) => body.point(o, a, off * k, P3()).toArray();
    for (let i = 0; i <= N; i++) {
      const u = i / N, o = body.ring(f0 + (f1 - f0) * u, {});
      if (S.mane === 'horse') {
        const wav = far ? 0 : 0.028 * Math.sin(i * 2.1) * Math.sin(i * 0.9 + 0.7);
        const dropA = 1.0 + 0.12 * Math.sin(i * 1.3) - 0.3 * u;
        mr.push([pt(o, PI / 2 + 0.32, 0.002), pt(o, PI / 2 + 0.14, 0.03), pt(o, PI / 2 - 0.06, 0.05 - 0.01 * u), pt(o, PI / 2 - 0.42, 0.04), pt(o, PI / 2 - dropA, 0.022 + wav), pt(o, PI / 2 - dropA + 0.1, -0.008)]);
      } else {
        const hh = 0.065 * (1 - 0.35 * u);
        mr.push([pt(o, PI / 2 + 0.22, 0.002), pt(o, PI / 2 + 0.06, hh), pt(o, PI / 2 - 0.06, hh), pt(o, PI / 2 - 0.22, 0.002)]);
      }
      mw.push(spineW(o, o.cz));
    }
    const npm = mr[0].length, nvm = mr.length * npm;
    sk.add(loft(mr), hairCol, (v, idx) => (idx < nvm ? mw[Math.floor(idx / npm)] : idx === nvm ? mw[0] : mw[mw.length - 1]));
  }
  // ---------------------------------------------------------------- pernas
  legs.forEach((g, i) => {
    const b0 = 6 + i * 4, par = g.front ? B.chest : B.pelvis;
    const r = legR;
    const legCol = (v, c) => {
      c.copy(base).multiplyScalar(0.92 + 0.08 * smooth(0.2 * k, cy, v.y));
      if (points) c.lerp(dark, smooth(0.44 * k, 0.3 * k, v.y));
      else if (equine) c.lerp(dark, 0.35 * smooth(0.3 * k, 0.12 * k, v.y));
      if (species === 'wolf' || species === 'donkey') c.lerp(belly, 0.35 * smooth(0, -0.6, (v.x - g.top[0]) * g.s / r));
      if (dapple && v.y > 0.4 * k) { const d = Math.sin(v.x * 19 + v.z * 5) * Math.sin(v.z * 17 - v.y * 11); c.lerp(white, d > 0.3 ? 0.22 : 0); }
      if (pinto && noise(v) > 0.6) c.copy(white);
      if (S.trunk && !S.fur) c.multiplyScalar(wrinkle(v));
      if (S.fur) c.lerp(dark, 0.35 + 0.25 * Math.sin(v.x * 29 / k + v.z * 37 / k));
      // lado de dentro e alto da perna (junto do corpo) mais escuros
      const inner = smooth(0, -0.9, (v.x - g.top[0]) * g.s / r);
      return c.multiplyScalar(1 - 0.12 * inner - 0.12 * smooth(g.a[1] - 0.1 * k, g.top[1], v.y));
    };
    const Lp = (u, p, q) => p.map((v, j) => v + (q[j] - v) * u);
    const top = g.top;
    let topH = top;
    if (!g.front && !S.digit && !S.trunk) {
      // V6 (21): a ponta de cima (dentro da garupa) segue a linha jarrete→soldra (antes ia para a frente e a coxa
      // voltava: a curva fechada dobrava o tubo e uma placa saía da coxa)
      const dx = g.a[1] - g.b[1], dz = g.a[2] - g.b[2], dl = Math.hypot(dx, dz) || 1;
      const len = Math.hypot(top[1] - g.a[1], top[2] - g.a[2]);
      topH = [top[0], g.a[1] + dx / dl * len, g.a[2] + dz / dl * len];
    }
    const hoofTop = S.digit ? [g.d[0], 0.07 * k, g.d[2] + 0.02 * k] : [g.d[0], 0.09 * k, g.d[2] + (g.front ? 0.012 : 0.005) * k];
    const J5 = { top, topH, a: g.a, b: g.b, c: g.c, hoof: hoofTop, foot: [g.d[0], 0.006 * k, g.d[2]] };
    const tab = S.trunk ? (g.front ? LEGS.pillarF : LEGS.pillarH) : S.digit ? (g.front ? LEGS.pawF : LEGS.pawH) : (g.front ? LEGS.hoofF : LEGS.hoofH);
    const boneOf = { top: b0, topH: b0, a: b0 + 1, b: b0 + 2, c: b0 + 3, hoof: b0 + 3, foot: b0 + 3 };
    const pts = [], rads = [], bones = [];
    let prevJ = null;
    for (const e of tab) {
      if (e[0].includes('-')) { const [p, q] = e[0].split('-'); pts.push(Lp(e[1], J5[p], J5[q])); rads.push([e[2] * r, e[3] * r]); }
      else { pts.push(J5[e[0]]); rads.push([e[1] * r, e[2] * r]); }
      const jn = e[0].includes('-') ? e[0].split('-')[0] : e[0];
      if (pts.length > 1) bones.push(boneOf[prevJ]);
      prevJ = jn;
    }
    if (S.paw === 'bear') rads.forEach((x, j) => { const f = j > 3 ? 1.35 : 1.15; x[0] *= f; x[1] *= f; });
    if (species === 'camel') rads.forEach((x, j) => { if (j < 3) { x[0] *= 0.82; x[1] *= 0.85; } if (j === (g.front ? 5 : 5)) { x[0] *= 1.15; x[1] *= 1.12; } });
    limb(sk, pts, rads, bones, par, legCol, far ? 7 : 12, far ? 1 : 2);
    if (!g.front && !S.trunk && !S.digit && !far) // ponta do jarrete
      sk.add(ellip([g.b[0], g.b[1] + 0.012 * k, g.b[2] - r * 1.25], [r * 0.5, r * 0.8, r * 0.55], 6, 4), legCol, () => [[b0 + 2, 1]]);
    if (S.trunk) { // unhas do elefante/mamute
      if (!far) for (const a2 of [-0.55, 0, 0.55]) sk.add(ellip([g.d[0] + Math.sin(a2) * r * 1.32, 0.05 * k, g.d[2] + Math.cos(a2) * r * 1.34], [r * 0.34, r * 0.3, r * 0.2], 6, 4), '#d8d0c2', () => [[b0 + 3, 1]]);
      return;
    }
    if (S.digit) { // pata (lobo/urso): almofada + garras
      const pw = S.paw === 'bear' ? 1.5 : 1.15;
      sk.add(ellip([g.d[0], 0.045 * k, g.d[2] + 0.05 * k], [r * 1.2 * pw, 0.05 * k, r * 1.9 * pw], 10, 6), legCol, () => [[b0 + 3, 1]]);
      if (!far) for (const a2 of [-0.45, -0.15, 0.15, 0.45]) {
        const tx = g.d[0] + Math.sin(a2) * r * 1.35 * pw, tz = g.d[2] + 0.05 * k + Math.cos(a2) * r * 1.75 * pw;
        const cl = new THREE.ConeGeometry(0.011 * k * pw, 0.05 * k * pw, 4); cl.rotateX(PI / 2 + 0.5); cl.translate(tx, 0.025 * k, tz + 0.02 * k);
        sk.add(cl, '#1b1714', () => [[b0 + 3, 1]]);
      }
      return;
    }
    if (species === 'camel') { // almofada larga e calo do joelho
      sk.add(ellip([g.d[0], 0.045 * k, g.d[2] + 0.03 * k], [r * 1.7, 0.05 * k, r * 2.2], 10, 6), '#7a6a52', () => [[b0 + 3, 1]]);
      if (g.front && !far) sk.add(ellip([g.b[0], g.b[1], g.b[2] + r * 0.85], [r * 0.85, r * 0.95, r * 0.35], 6, 4), '#5a4a38', () => [[b0 + 2, 1]]);
      return;
    }
    // V6 (F): casco = tronco inclinado (pinça para a frente), coroa estreita e sola larga
    const hz = g.d[2] + (g.front ? 0.02 : 0.01) * k, hn = far ? 8 : 12;
    const hring = (y, dz, rx, rz) => { const o = []; for (let q = 0; q < hn; q++) { const a = (q / hn) * PI * 2; o.push([g.d[0] + Math.cos(a) * rx, y, hz + dz + Math.sin(a) * rz]); } return o; };
    sk.add(loft([hring(0, 0.022 * k, r * 1.28, r * 1.46), hring(0.05 * k, 0.008 * k, r * 1.1, r * 1.2), hring(0.1 * k, -0.008 * k, r * 0.86, r * 0.9)]), (v, c) => c.copy(hoof).multiplyScalar(0.85 + 0.3 * smooth(0, 0.1 * k, v.y)), () => [[b0 + 3, 1]]);
  });
  // ---------------------------------------------------------------- cauda
  const tt = S.tail;
  const t0 = body.D.tail, tRoot = [0, R.cy + (t0[1] - body.D.ref[1]) * (R.rd / body.D.ref[2]), t0[0] * (R.zf / body.D.ref[0])];
  const tl = tt === 'tuft' ? 0.62 : 1; // tufo (mula/camelo): cauda mais curta
  const tA = [0, tRoot[1] - 0.12 * k, tRoot[2] - 0.12 * k], tB = [0, tRoot[1] - 0.45 * k * tl, tRoot[2] - 0.2 * k], tC = [0, tRoot[1] - 0.8 * k * tl, tRoot[2] - 0.24 * k];
  const tailW = v => { const t = clamp((tRoot[1] - v.y) / Math.max(0.01, tRoot[1] - tC[1]), 0, 1); if (t < 0.12) return [[B.tail1, 0.6 + t * 3.3], [B.pelvis, 0.4 - t * 3.3]]; if (t < 0.2) return [[B.tail1, 1]]; if (t < 0.55) { const w = (t - 0.2) / 0.35; return [[B.tail2, w], [B.tail1, 1 - w]]; } const w = Math.min(1, (t - 0.55) / 0.3); return [[B.tail3, w], [B.tail2, 1 - w]]; };
  if (tt === 'horse') {
    // V6 (F): cauda de crina com volume (tubo achatado que abre e afina, ponta desfiada) — antes 9 fios finos
    const P = [[0, 0, 0.04], [0, -0.035, -0.07], [0, -0.17, -0.14], [0, -0.42, -0.18], [0, -0.68, -0.17], [0, -0.9, -0.13], [0, -1.02, -0.1]].map(p => [0, tRoot[1] + p[1] * k, tRoot[2] + p[2] * k]);
    const rads2 = [[0.045, 0.05], [0.048, 0.055], [0.062, 0.072], [0.078, 0.085], [0.075, 0.08], [0.05, 0.055], [0.012, 0.012]].map(([a, b]) => [a * k, b * k]);
    const tailC = (v, c) => { const t = clamp((tRoot[1] - v.y) / (1.0 * k), 0, 1); c.copy(t < 0.08 ? base : hairCol).multiplyScalar(0.9 + 0.12 * Math.sin(v.x * 140 / k + v.z * 60 / k)); return c; };
    limbTail(sk, P, rads2, tailC, tailW, far ? 7 : 10, far ? 1 : 3, far ? 0 : 0.06 * k);
  } else if (tt === 'bushy') {
    const P = [[0, 0, 0.02], [0, -0.03, -0.09], [0, -0.12, -0.24], [0, -0.28, -0.38], [0, -0.45, -0.46], [0, -0.56, -0.5]].map(p => [0, tRoot[1] + p[1] * k, tRoot[2] + p[2] * k]);
    const rads2 = [[0.045, 0.05], [0.07, 0.075], [0.1, 0.105], [0.1, 0.1], [0.07, 0.07], [0.02, 0.02]].map(([a, b]) => [a * k, b * k]);
    limbTail(sk, P, rads2, (v, c) => c.copy(base).lerp(dark, smooth(tRoot[1] - 0.3 * k, tRoot[1] - 0.5 * k, v.y)), tailW, far ? 7 : 10, far ? 1 : 2, 0);
  } else if (tt === 'stub') {
    sk.add(ellip([0, tRoot[1] - 0.04 * k, tRoot[2] - 0.04 * k], [0.07 * k, 0.07 * k, 0.07 * k], 8, 6), coatCol, () => [[B.tail1, 1]]);
  } else { // tufo (mula, camelo) / fino (elefante, mamute)
    const P = [[0, tRoot[1], tRoot[2] + 0.03 * k], tA, tB, tC];
    const r0 = (tt === 'thin' ? 0.03 : 0.04) * k;
    limbTail(sk, P, [[r0, r0], [r0 * 0.72, r0 * 0.72], [r0 * 0.55, r0 * 0.55], [r0 * 0.42, r0 * 0.42]], coatCol, tailW, far ? 6 : 8, far ? 1 : 2, 0);
    sk.add(ellip([tC[0], tC[1] - 0.04 * k, tC[2]], [0.045 * k, 0.11 * k, 0.045 * k], 7, 5), hairCol, () => [[B.tail3, 1]]);
  }
  // ---------------------------------------------------------------- arreios
  const tackOk = species === 'horse' || species === 'donkey' || species === 'camel' || species === 'wolf' || species === 'bear';
  const tack = tackOk ? TACK[params.tack || (species === 'horse' ? 'medieval' : species === 'bear' ? 'guerra' : 'moderna')] : null;
  const sz = R.seatZ;
  /** Grade sobre o corpo: z0..z1 (tronco), ângulos a0..a1, afastamento off(u, w) (u ao longo, w de -1 a 1 em volta). */
  //  (z0 = [f0, f1]: pelo índice das seções — serve para o peito/pescoço, fora do tronco)
  const drape = (z0, z1, a0, a1, nr, nc, off, colorFn, weights = W2, us = null, ws = null) => {
    const rows = [];
    const uu = us || Array.from({ length: nr + 1 }, (_, i) => i / nr), wwv = ws || Array.from({ length: nc + 1 }, (_, j) => j / nc);
    const byF = Array.isArray(z0);
    for (const u of uu) {
      const o = body.ring(byF ? lerp(z0[0], z0[1], u) : body.fAtZ(lerp(z0, z1, u)), {});
      rows.push(wwv.map(w => body.point(o, lerp(a0, a1, w), off(u, w * 2 - 1), P3()).toArray()));
    }
    const g = shell(rows, cy);
    const ncol = wwv.length;
    sk.add(g, colorFn ? (v, c, i) => colorFn(v, c, uu[Math.floor(i / ncol)], wwv[i % ncol]) : '#ffffff', weights);
  };
  const edge9 = [0, 0.05, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.9, 0.95, 1];
  if (tack) {
    const leather = new THREE.Color(tack.saddle), strap = '#20160e', metal = '#9aa0a6', trim = new THREE.Color('#c9a24a'), blanketC = new THREE.Color(tack.blanket);
    const hump = S.hump === true;
    // manta: assenta no dorso e desce pelos lados, barra dourada na borda
    const bl0 = sz - 0.34 * k, bl1 = sz + 0.3 * k, bSpan = hump ? 0.95 : 1.12;
    const bandC = (v, c, u, w) => { const e = Math.min(u, 1 - u, w, 1 - w); return c.copy(e < 0.07 ? trim : blanketC).multiplyScalar(0.92 + 0.08 * Math.sin(w * 40)); };
    drape(bl0, bl1, PI / 2 - bSpan, PI / 2 + bSpan, 0, 0, (u, w) => (Math.min(u, 1 - u, 1 - Math.abs(w)) < 0.01 ? 0.006 * k : 0.014 * k), bandC, W2, far ? [0, 0.5, 1] : edge9, far ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.04, 0.09, 0.2, 0.32, 0.44, 0.5, 0.56, 0.68, 0.8, 0.91, 0.96, 1]);
    // sela: assento colado no dorso com patilha (atrás) e arção (frente) em relevo
    const s0 = sz - 0.24 * k, s1 = sz + 0.23 * k;
    drape(s0, s1, PI / 2 - 0.72, PI / 2 + 0.72, far ? 3 : 7, far ? 4 : 8, (u, w) => {
      const bell = (1 - w * w) ** 1.2;
      return (0.017 + 0.022 * bell * Math.sin(PI * u) + 0.07 * Math.exp(-(((u - 0.07) / 0.09) ** 2)) * (1 - w * w) ** 1.5 + 0.055 * Math.exp(-(((u - 0.94) / 0.07) ** 2)) * clamp(1 - (w / 0.65) ** 2, 0, 1)) * k;
    }, (v, c, u, w) => c.copy(leather).multiplyScalar(0.85 + 0.2 * (1 - Math.abs(w * 2 - 1)) * Math.sin(PI * u)));
    // abas da sela (dos dois lados)
    for (const s of [1, -1]) {
      const a0 = s > 0 ? PI / 2 - 1.22 : PI / 2 + 0.6, a1 = s > 0 ? PI / 2 - 0.6 : PI / 2 + 1.22;
      drape(sz - 0.15 * k, sz + 0.17 * k, a0, a1, far ? 1 : 3, far ? 2 : 4, (u, w) => (0.019 + 0.004 * Math.sin(PI * u)) * k, (v, c) => c.copy(leather).multiplyScalar(0.8));
    }
    if (params.tack === 'moderna' && species === 'horse') { const pm = body.point(body.ring(body.fAtZ(sz + 0.22 * k), {}), PI / 2, 0.07 * k, P3()); sk.add(seg([0, pm.y, pm.z], [0, pm.y + 0.09 * k, pm.z + 0.02 * k], 0.018 * k, 0.018 * k, 6, 1), leather, W2); sk.add(ellip([0, pm.y + 0.1 * k, pm.z + 0.02 * k], [0.04 * k, 0.015 * k, 0.04 * k], 8, 4), leather, W2); }
    // cilha (barrigueira): faixa que passa por baixo da barriga, das abas de um lado ao outro
    const gz = sz + 0.05 * k;
    drape(gz - 0.035 * k, gz + 0.035 * k, PI / 2 - 1.2, -PI - (PI / 2 - 1.2), 1, far ? 8 : 16, () => 0.012 * k, () => new THREE.Color(strap));
    // loros e estribos
    for (const s of [1, -1]) {
      const o = body.ring(body.fAtZ(sz + 0.03 * k), {});
      const p0 = body.point(o, s > 0 ? PI / 2 - 1.05 : PI / 2 + 1.05, 0.024 * k, P3());
      const yb = Math.min(p0.y - 0.12 * k, cy - 0.2 * k);
      sk.add(seg(p0.toArray(), [p0.x + s * 0.012 * k, yb, p0.z], 0.011 * k, 0.011 * k, 4, 1), strap, W2);
      const st = new THREE.TorusGeometry(0.055 * k, 0.012 * k, 4, 6); st.rotateY(PI / 2); st.rotateX(PI / 4); st.scale(1, 1.2, 1); st.translate(p0.x + s * 0.016 * k, yb - 0.065 * k, p0.z); sk.add(st, metal, W2);
    }
    // cabeçada, focinheira, bridão e rédeas
    if (hProf) {
      const Yh = new THREE.Vector3().crossVectors(hDir, _X).normalize(); if (Yh.y < 0) Yh.negate();
      const st0 = hd.clone().addScaledVector(hDir, -0.06 * k), Lh = hl + 0.06 * k, sh = k * S.head;
      const band = (t, grow = 1.08) => {
        const p = profAt(hProf, t), C = st0.clone().addScaledVector(hDir, Lh * t);
        const g = new THREE.TorusGeometry(1, 0.012 / (p[1] * sh), 3, far ? 8 : 14);
        g.scale(p[1] * sh * grow, (p[2] + p[3]) * 0.5 * sh * grow, p[1] * sh);
        g.translate(0, (p[2] - p[3]) * 0.5 * sh, 0);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), hDir));
        g.translate(C.x, C.y, C.z);
        sk.add(g, strap, H);
      };
      band(0.1, 1.1); band(species === 'wolf' || species === 'bear' ? 0.55 : 0.68, 1.12);
      const mp = profAt(hProf, 0.8);
      const bit = [];
      for (const s of [1, -1]) {
        const p = st0.clone().addScaledVector(hDir, Lh * 0.8).addScaledVector(_X, s * mp[1] * sh * 1.05).addScaledVector(Yh, -mp[3] * sh * 0.4);
        bit.push(p);
        const rg = new THREE.TorusGeometry(0.025 * k, 0.006 * k, 3, 8); rg.rotateY(PI / 2); rg.translate(p.x, p.y, p.z); sk.add(rg, metal, H);
      }
      if (!far) {
        const pom = body.point(body.ring(body.fAtZ(sz + 0.21 * k), {}), PI / 2, 0.05 * k, P3());
        for (const p of bit) { // rédeas: do bridão até a frente da sela, com barriga
          const end = new THREE.Vector3(Math.sign(p.x) * 0.06 * k, pom.y + 0.03 * k, pom.z);
          const mid = p.clone().lerp(end, 0.5); mid.y -= 0.18 * k;
          const tube = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p, mid, end), 10, 0.008 * k, 4, false);
          sk.add(tube, strap, v => { const w = clamp((v.z - end.z) / Math.max(0.01, p.z - end.z), 0, 1); return [[B.head, w * 0.8], [B.neck1, (1 - w) * 0.5], [B.chest, (1 - w) * 0.5 + 0.2 * w]]; });
        }
      }
      if (tack.armor && species !== 'bear') { // testeira (chanfron): placa de metal escura na testa
        const p = profAt(hProf, 0.4);
        const g = new THREE.SphereGeometry(1, far ? 8 : 12, 6);
        g.scale(p[1] * sh * 0.95, 0.03 * sh, hl * 0.36);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), hDir));
        const C = st0.clone().addScaledVector(hDir, Lh * 0.42).addScaledVector(Yh, p[2] * sh * 0.92);
        g.translate(C.x, C.y, C.z);
        sk.add(g, '#5e646b', H);
      }
    }
    if (tack.armor) {
      // peitoral de couro (segue o peito) e capa (caparazão): dois panos que descem dos lados, barra dourada embaixo
      drape([body.fBody + 0.75, body.fBody + 1.05], 0, 0.12, -PI - 0.12, 1, far ? 6 : 12, () => 0.02 * k, () => new THREE.Color(strap));
      for (const s of [1, -1]) {
        const cols = far ? 6 : 14, rows = [];
        const zA = zr * 0.9, zB = zf * 0.8;
        for (let j = 0; j <= cols; j++) {
          const u = j / cols, z = lerp(zA, zB, u), o = body.ring(body.fAtZ(z), {});
          const top = body.point(o, s > 0 ? 0.5 : PI - 0.5, 0.02 * k, P3()), mid = body.point(o, s > 0 ? 0 : PI, 0.035 * k, P3());
          // barra de baixo acompanha a barriga e sobe nas pontas (antes: pano reto, de lado parecia uma caixa)
          const yb = Math.max(body.point(o, -PI / 2, 0, P3()).y - (0.05 + 0.09 * Math.sin(PI * u) ** 0.7) * k, 0.3 * S.h);
          const yt = yb + 0.035 * k;
          rows.push([top.toArray(), mid.toArray(), [mid.x + s * 0.035 * k, lerp(mid.y, yt, 0.55), mid.z], [mid.x + s * 0.053 * k, yt + 0.012 * k, mid.z], [mid.x + s * 0.055 * k, yt, mid.z], [mid.x + s * 0.06 * k, yb, mid.z]]);
        }
        // linhas = posições ao longo (z), colunas = de cima para baixo; as duas de baixo são a barra dourada
        sk.add(shell(rows, cy), (v, c, i) => c.copy((i % 6) >= 4 ? trim : blanketC).multiplyScalar(0.9 + 0.1 * Math.sin(v.z * 30)), W2);
      }
    }
  }
  if (species === 'elephant') {
    // manta vermelha com barra dourada (assenta nas costas) e liteira em cima
    const red = new THREE.Color('#8a1f2a'), gold = new THREE.Color('#c9a24a');
    drape(-0.8 * k * 0.55, 0.85 * k * 0.55, PI / 2 - 1.3, PI / 2 + 1.3, far ? 2 : 8, far ? 6 : 14, (u, w) => (Math.min(u, 1 - u, 1 - Math.abs(w)) < 0.01 ? 0.01 : 0.03), (v, c, u, w) => { const e = Math.min(u, 1 - u, w, 1 - w); return c.copy(e < 0.08 ? gold : red).multiplyScalar(0.9 + 0.1 * Math.sin(w * 30)); }, W2, far ? null : [0, 0.05, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 0.9, 0.95, 1], far ? null : [0, 0.03, 0.07, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.93, 0.97, 1]);
    const by = body.topY(0) - 0.01;
    R.howdahY = by + 0.14;
    const hw = new THREE.BoxGeometry(1.3 * k * 0.5, 0.12, 1.4 * k * 0.5); hw.translate(0, by + 0.08, 0); sk.add(hw, '#6a3a1c', W2);
    for (const [x, z] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) sk.add(seg([x, by + 0.12, z], [x, by + 1.05, z], 0.03, 0.03, 6, 1), '#c9a24a', W2);
    const roof = new THREE.ConeGeometry(0.95, 0.5, 4); roof.rotateY(PI / 4); roof.translate(0, by + 1.3, 0); sk.add(roof, '#b8862f', W2);
    for (const s of [1, -1]) { const rail = new THREE.BoxGeometry(1.2, 0.06, 0.06); rail.translate(0, by + 0.45, s * 0.6); sk.add(rail, '#c9a24a', W2); }
    for (const s of [1, -1]) { const rail = new THREE.BoxGeometry(0.06, 0.06, 1.2); rail.translate(s * 0.6, by + 0.45, 0); sk.add(rail, '#c9a24a', W2); }
    { let wN = 0; for (let f = body.fBody; f <= body.S.length - 1; f += 0.25) { const o = body.ring(f, {}); if (Math.abs(o.cz - J.neck2[2]) < 0.2 * k) wN = Math.max(wN, o.W); } R.neckSeat = [body.topAt(J.neck2[2]) + 0.02, J.neck2[2], wN || 0.4 * k]; }
  }
  if (species === 'mammoth') {
    // pelagem: dois "mantos" de pelo comprido dos lados que acompanham a barriga e caem em franjas (pontas de comprimentos
    // diferentes) — antes 220 cones + 70 fios espetados
    const cols = far ? 10 : 34;
    for (const s of [1, -1]) {
      const rows = [];
      for (let j = 0; j <= cols; j++) {
        const z = lerp(zr * 0.97, zf * 0.86, j / cols), o = body.ring(body.fAtZ(z), {});
        const A = a => (s > 0 ? a : PI - a);
        const p0 = body.point(o, A(0.6), 0.004 * k, P3()), p1 = body.point(o, A(0.15), 0.03 * k, P3()), p2 = body.point(o, A(-0.4), 0.05 * k, P3()), p3 = body.point(o, A(-0.85), 0.065 * k, P3());
        const lng = far ? 0.3 : 0.18 + 0.2 * ((j % 3) === 1 ? 1 : (j % 3) === 2 ? 0.45 : 0) + 0.06 * Math.sin(j * 2.7);
        const yb = Math.max(0.8 * k * 0.5, p3.y - lng * k), jz = far ? 0 : 0.03 * k * Math.sin(j * 1.7);
        rows.push([p0.toArray(), p1.toArray(), p2.toArray(), p3.toArray(), [p3.x + s * 0.02 * k, lerp(p3.y, yb, 0.5), p3.z + jz * 0.5], [p3.x + s * 0.035 * k, yb, p3.z + jz]]);
      }
      const NR = 6;
      sk.add(shell(rows, cy), (v, c, i) => { const j = Math.floor(i / NR), r2 = i % NR; c.copy(base).lerp(dark, 0.3 + 0.18 * Math.sin(j * 1.9 + r2) + 0.3 * (r2 / (NR - 1))); return c.multiplyScalar(0.98 - 0.15 * (r2 / (NR - 1))); }, W2);
    }
    furTufts(sk, R, B, [[[0, R.cy + 0.7 * rd, zf * 0.62], [0.55 * k, 0.32 * rd, 0.3 * k], far ? 0 : 22, W2, 0.2]], dark, base, 3);
    // plataforma de guerra: assoalho, ameias, escudos e estandartes (o assoalho na altura do dorso R.by)
    const byp = R.by + 0.06;
    const purple = new THREE.Color('#5e2580'), gold = new THREE.Color('#d6ad3c');
    drape(-0.75 * k * 0.55, 0.62 * k * 0.55, PI / 2 - 1.25, PI / 2 + 1.25, far ? 2 : 7, far ? 6 : 14, (u, w) => (Math.min(u, 1 - u, 1 - Math.abs(w)) < 0.01 ? 0.03 : 0.055) * k, (v, c, u, w) => { const e = Math.min(1 - Math.abs(w * 2 - 1)); return c.copy(e < 0.1 ? gold : purple).multiplyScalar(0.9 + 0.1 * Math.sin(w * 30)); }, W2, null, far ? null : [0, 0.04, 0.08, 0.2, 0.32, 0.44, 0.5, 0.56, 0.68, 0.8, 0.92, 0.96, 1]);
    const deck = new THREE.BoxGeometry(1.25 * k * 0.55, 0.1, 1.38 * k * 0.55); deck.translate(0, byp + 0.06, -0.05); sk.add(deck, '#5a3418', W2);
    const hwx = 1.25 * k * 0.275, hwz = 1.38 * k * 0.275;
    for (const [x, z, w, d] of [[hwx, 0, 0.06, hwz * 2], [-hwx, 0, 0.06, hwz * 2], [0, hwz, hwx * 2, 0.06], [0, -hwz, hwx * 2, 0.06]]) {
      const r2 = new THREE.BoxGeometry(w, 0.32, d); r2.translate(x, byp + 0.27, z - 0.05); sk.add(r2, '#6a3a1c', W2);
      const nm = far ? 0 : Math.round(Math.max(w, d) / 0.22); // ameias: só de perto
      for (let i = 0; i < nm; i++) { const t = (i + 0.5) / nm - 0.5; const m2 = new THREE.BoxGeometry(w > d ? 0.11 : 0.08, 0.14, w > d ? 0.08 : 0.11); m2.translate(x + (w > d ? t * w : 0), byp + 0.49, z - 0.05 + (w > d ? 0 : t * d)); sk.add(m2, '#6a3a1c', W2); }
    }
    for (const sx of [1, -1]) for (const z of [-0.35, 0.3]) { const sh = new THREE.CylinderGeometry(0.2, 0.2, 0.04, nq(14, 6)); sh.rotateZ(PI / 2); sh.translate(sx * (hwx + 0.04), byp + 0.22, z); sk.add(sh, z > 0 ? '#c9a24a' : '#8d949c', W2); }
    for (const sx of [1, -1]) {
      sk.add(seg([sx * hwx, byp + 0.1, -hwz - 0.05], [sx * hwx, byp + 1.55, -hwz - 0.05], 0.025, 0.02, 6, 1), '#3b2412', W2);
      const fl = new THREE.BufferGeometry(); fl.setAttribute('position', new THREE.Float32BufferAttribute([sx * hwx, byp + 1.5, -hwz - 0.05, sx * hwx, byp + 1.05, -hwz - 0.05, sx * hwx, byp + 1.28, -hwz - 0.75, sx * hwx + 0.001, byp + 1.5, -hwz - 0.05, sx * hwx + 0.001, byp + 1.28, -hwz - 0.75, sx * hwx + 0.001, byp + 1.05, -hwz - 0.05], 3)); fl.setIndex([0, 1, 2, 3, 4, 5]); fl.computeVertexNormals();
      sk.add(fl, '#7a2fa0', W2);
    }
  }
  const g = sk.build();
  g.userData.shared = true;
  const out = { g, R, B };
  _cache.set(key, out);
  return out;
}
/** Cauda: tubo como a perna, pesos pela altura (tailW); jag = ponta desfiada (anel final com comprimentos alternados). */
function limbTail(sk, pts, rads, color, weights, n, sub, jag) {
  const P = pts.map(p => new THREE.Vector3(...p));
  const curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
  const last = P.length - 1, m = last * sub;
  const rings = [];
  const T = new THREE.Vector3(), Y = new THREE.Vector3(), C = new THREE.Vector3();
  for (let i = 0; i <= m; i++) {
    const u = i / m;
    curve.getPoint(u, C); curve.getTangent(u, T); T.x = 0; if (T.lengthSq() < 1e-8) T.set(0, -1, 0); T.normalize();
    const segF = u * last, j = Math.min(last - 1, Math.floor(segF)), t = segF - j;
    const ra = rads[Math.max(0, j - 1)], rb = rads[j], rc = rads[j + 1], rdd = rads[Math.min(last, j + 2)];
    const rx = Math.max(0.0005, crv(ra[0], rb[0], rc[0], rdd[0], t)), rz = Math.max(0.0005, crv(ra[1], rb[1], rc[1], rdd[1], t));
    Y.crossVectors(T, _X).normalize();
    const ring = [];
    for (let q = 0; q < n; q++) {
      const a = (q / n) * PI * 2;
      const x = Math.cos(a) * rx, y = Math.sin(a) * rz;
      const dj = jag && i >= m - 1 ? (q % 2 ? -jag : jag * 0.3) * (i === m ? 1 : 0.4) : 0;
      ring.push([C.x + x, C.y + Y.y * y - dj, C.z + Y.z * y]);
    }
    rings.push(ring);
  }
  sk.add(loft(rings), color, weights);
}

const _inv = new THREE.Matrix4(), _ray = new THREE.Ray(), _hit = new THREE.Vector3(), _sph = new THREE.Sphere();
/** Esfera de recorte (espaço da malha): a da pose de ligação com 35% de folga. */
function cullSphere(g) {
  if (!g.boundingSphere) g.computeBoundingSphere();
  const s = g.boundingSphere.clone();
  s.radius *= 1.35;
  return s;
}
/** Raycast da montaria pela caixa delimitadora (rápido; serve para clique, armas e o raio-X). */
function animalRaycast(raycaster, intersects) {
  const g = this.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  if (!g.boundingSphere) g.computeBoundingSphere();
  _sph.copy(g.boundingSphere).applyMatrix4(this.matrixWorld);
  if (!raycaster.ray.intersectsSphere(_sph)) return;
  _inv.copy(this.matrixWorld).invert();
  _ray.copy(raycaster.ray).applyMatrix4(_inv);
  if (!_ray.intersectBox(g.boundingBox, _hit)) return;
  _hit.applyMatrix4(this.matrixWorld);
  const distance = raycaster.ray.origin.distanceTo(_hit);
  if (distance < raycaster.near || distance > raycaster.far) return;
  intersects.push({ distance, point: _hit.clone(), object: this, face: null, faceIndex: null });
}

/** Cria esqueleto e malha de uma montaria. */
export function buildAnimal(species, params = {}) {
  // withLod: montaria de verdade (buildMount) ganha malha de longe; cavalos de carruagem/carroça não
  const { withLod, ...pp } = params;
  params = pp;
  const { g, R, B } = buildMesh(species, params);
  const { J, legs, S, k } = R;
  void B;
  const bones = [];
  const mk = (name, pos, parent) => { const b = new THREE.Bone(); b.name = name; b.userData.world = pos; bones.push(b); if (parent) { b.position.set(pos[0] - parent.userData.world[0], pos[1] - parent.userData.world[1], pos[2] - parent.userData.world[2]); parent.add(b); } else b.position.set(...pos); return b; };
  const root = mk('root', J.root);
  const pelvis = mk('pelvis', J.pelvis, root), chest = mk('chest', J.chest, root);
  const neck1 = mk('neck1', J.neck1, chest), neck2 = mk('neck2', J.neck2, neck1), head = mk('head', J.head, neck2);
  const legB = [];
  for (const L of legs) {
    const par = L.front ? chest : pelvis;
    const a = mk('l0', L.top, par), b = mk('l1', L.a, a), c = mk('l2', L.b, b), d = mk('l3', L.c, c);
    legB.push([a, b, c, d]);
  }
  const tb = [0, R.cy + 0.12 * k, R.zr];
  const tail1 = mk('tail1', tb, pelvis);
  const tail2 = mk('tail2', [0, tb[1] - 0.15 * k, tb[2] - 0.15 * k], tail1);
  const tail3 = mk('tail3', [0, tb[1] - 0.5 * k, tb[2] - 0.25 * k], tail2);
  const hd = J.head;
  const TP = J.trunkPts || [[0, hd[1] - 0.2 * k, hd[2] + 0.35 * k], [0, hd[1] - 0.75 * k, hd[2] + 0.6 * k], [0, hd[1] - 1.25 * k, hd[2] + 0.65 * k]];
  const trunk1 = mk('trunk1', TP[0], head), trunk2 = mk('trunk2', TP[1], trunk1), trunk3 = mk('trunk3', TP[2], trunk2);
  const EP = J.earPts || [[0.1 * k, hd[1] + 0.05, hd[2]], [-0.1 * k, hd[1] + 0.05, hd[2]]];
  const earL = mk('earL', EP[0], head), earR = mk('earR', EP[1], head);
  const mesh = new THREE.SkinnedMesh(g, mat('animal', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 })));
  mesh.castShadow = true; mesh.receiveShadow = true;
  mesh.add(root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.userData.part = true;
  // V5 (29): esfera de recorte FIXA (pose de ligação com folga para andar, flutuar e tombar morta). Antes era
  // frustumCulled = false: o animal entrava em todo passe (sombra do sol, cubos das tochas…) mesmo fora de vista;
  // e a esfera automática da SkinnedMesh aplicaria os ossos em cada vértice na CPU.
  mesh.boundingSphere = cullSphere(g);
  mesh.frustumCulled = true;
  // raio barato: o raycast padrão de SkinnedMesh aplica os ossos a CADA vértice (a "bola de raio-X" do núcleo
  // lança 5 raios a cada 0,08 s contra a montaria em que estou → travadas). Aqui: caixa da pose de ligação.
  mesh.raycast = animalRaycast;
  // V5 (29): malha de LONGE do mamute (menos pelo e segmentos), presa à MESMA ossada — troca por visibilidade.
  // V5 (30): todas as montarias (modelos novos mais detalhados) ganham a malha de longe também.
  let lod = null;
  if (!params.lod && (species === 'mammoth' || withLod)) {
    const L = buildMesh(species, { ...params, lod: 1 });
    lod = new THREE.SkinnedMesh(L.g, mesh.material);
    lod.castShadow = true; lod.receiveShadow = true;
    lod.bind(mesh.skeleton, mesh.bindMatrix);
    lod.userData.part = true;
    lod.boundingSphere = cullSphere(L.g);
    lod.raycast = animalRaycast;
    lod.visible = false;
  }
  const saddle = new THREE.Object3D();
  // V6 (F): a sela fica na superfície do dorso (antes R.by + 0,45 m em toda espécie com "hump" — o urso, cujo hump é a
  // corcova do ombro, levava o cavaleiro flutuando 40 cm acima das costas)
  const seatZ = R.seatZ ?? (species === 'camel' ? -0.25 : 0.05) * k;
  saddle.position.set(0, (R.seatY ?? R.by) + (S.hump === true ? 0.075 : 0.065) * k - J.root[1], seatZ);
  root.add(saddle);
  const rig = { mesh, lod, root, pelvis, chest, neck1, neck2, head, legs: legB, tail: [tail1, tail2, tail3], trunk: [trunk1, trunk2, trunk3], ears: [earL, earR], R, S, k, phase: Math.random(), idle: 0, graze: 0, base: J.root[1], saddle };
  return rig;
}

// V8 (2.1g) — ataques de montaria (tecla R): rig.atk = { kind, t } é consumido aqui por ~0,6 s. Sobrepõe (soma) a marcha:
//   kick = coice (pernas traseiras) · bite = mordida (pescoço/cabeça avançam) · swipe = patada (pata dianteira) · trunk = tromba + pisada
export const ATK_DUR = 0.6;
const atkEase = k => k * k * (3 - 2 * k);
function atkPose(rig, dt) {
  const A = rig.atk;
  A.t += dt;
  const k = A.t / ATK_DUR;
  rig.baseZ ??= rig.root.position.z; // z do osso raiz e rotações em z não são reescritos pela marcha: aqui são absolutos e voltam ao fim
  if (k >= 1) { rig.atk = null; rig.root.position.z = rig.baseZ; rig.head.rotation.z = 0; rig.legs[0][0].rotation.z = 0; return; }
  // antecipação a (0→1 até 40%, some no golpe) e golpe s (40–55% sobe, depois volta)
  const a = k < 0.4 ? atkEase(k / 0.4) : k < 0.55 ? 1 - atkEase((k - 0.4) / 0.15) : 0;
  const s = k < 0.4 ? 0 : k < 0.55 ? atkEase((k - 0.4) / 0.15) : 1 - atkEase((k - 0.55) / 0.45);
  const { legs, root, neck1, neck2, head, trunk } = rig, K = rig.k;
  switch (A.kind) {
    case 'kick':
      root.rotation.x += 0.05 * a + 0.14 * s;
      root.position.y += 0.05 * K * s;
      for (let i = 2; i < legs.length; i++) { legs[i][0].rotation.x += -0.5 * a + 1.35 * s; legs[i][2].rotation.x += -0.3 * s; }
      neck1.rotation.x += 0.15 * s;
      break;
    case 'bite':
      root.rotation.x += -0.06 * a + 0.1 * s;
      root.position.z = rig.baseZ + 0.35 * K * s - 0.1 * K * a;
      neck1.rotation.x += -0.25 * a + 0.55 * s; neck2.rotation.x += -0.15 * a + 0.4 * s;
      head.rotation.x += -0.35 * s; head.rotation.z = k > 0.55 ? Math.sin(k * 42) * 0.28 * (1 - k) : 0;
      break;
    case 'swipe':
      root.rotation.x += -0.2 * a + 0.1 * s;
      legs[0][0].rotation.x += -1.5 * a + 0.4 * s; legs[0][0].rotation.z = 0.35 * a - 0.55 * s; legs[0][1].rotation.x += -0.5 * a;
      neck1.rotation.x += -0.15 * a + 0.25 * s;
      break;
    case 'trunk':
      root.rotation.x += -0.04 * a + 0.05 * s;
      legs[0][0].rotation.x += -0.9 * a + 0.15 * s;
      neck1.rotation.x += -0.1 * a;
      if (trunk) trunk.forEach((b, i) => { b.rotation.x += (-0.95 * a + 1.4 * s) * (i === 0 ? 1 : 0.8); });
      break;
    default: break;
  }
}

/** Anima o esqueleto. st = { speed, steer, dt, t, air, ridden }. */
export function animateRig(rig, st) {
  const { S, k } = rig;
  if (st.float) return floatRig(rig, st);
  const sp = Math.abs(st.speed || 0);
  const [sw, st2, sg] = S.stride;
  const gait = sp < 0.15 ? 0 : sp < sw * 1.25 ? 1 : sp < sw * 3.2 ? 2 : 3; // 0 parado, 1 passo, 2 trote, 3 galope
  const stride = gait <= 1 ? sw : gait === 2 ? st2 : sg;
  rig.phase = (rig.phase + (gait ? sp / stride : 0) * st.dt * Math.sign(st.speed || 1)) % 1;
  rig.amp = (rig.amp || 0) + ((gait ? Math.min(1, 0.45 + sp / (sw * 2)) : 0) - (rig.amp || 0)) * Math.min(1, st.dt * 5);
  const A = rig.amp;
  const off = gait === 3 ? [0.55, 0.45, 0.1, 0] : gait === 2 ? (S.pace ? [0, 0.5, 0, 0.5] : [0, 0.5, 0.5, 0]) : (S.pace ? [0, 0.5, 0, 0.5] : [0.25, 0.75, 0, 0.5]);
  const swing = (gait === 3 ? 0.62 : gait === 2 ? 0.42 : 0.3) * (S.trunk ? 0.6 : 1);
  // V6 (F): a perna dobra logo depois de sair do chão e estica antes de pousar; cotovelo, joelho, soldra, jarrete e boleto
  // dobram para o lado certo (antes o antebraço ia para trás e o jarrete do cavalo abria no balanço: perna "de pau")
  const fk = gait === 3 ? 1.5 : gait === 2 ? 1.25 : 0.9;
  const air = st.air ? 1 : 0;
  rig.legs.forEach((L, i) => {
    const front = i < 2;
    const th = (rig.phase + off[i]) * PI * 2;
    const s = Math.sin(th);
    const lift = Math.max(0, Math.cos(th + (front ? 0.55 : 0.35)));
    L[0].rotation.x = -s * swing * A * (front || S.trunk ? 1 : 0.75) + air * (front ? -0.7 : 0.6);
    if (S.trunk) { L[1].rotation.x = -lift * 0.12 * A; L[2].rotation.x = lift * 0.45 * A; L[3].rotation.x = lift * 0.2 * A; }
    else if (front) { L[1].rotation.x = -lift * 0.4 * A - air * 0.35; L[2].rotation.x = lift * fk * A + air * 1.3; L[3].rotation.x = lift * 0.45 * A + air * 0.3; }
    else { L[1].rotation.x = lift * 0.45 * A + air * 0.45; L[2].rotation.x = -lift * fk * 0.75 * A - air * 0.9; L[3].rotation.x = lift * 0.45 * A + air * 0.3; }
  });
  const ph2 = rig.phase * PI * 2;
  const bob = gait === 3 ? Math.abs(Math.sin(ph2)) * 0.09 * k : gait === 2 ? Math.abs(Math.sin(ph2 * 2)) * 0.05 * k : gait === 1 ? Math.sin(ph2 * 2) * 0.015 * k : Math.sin(st.t * 1.6) * 0.006;
  rig.root.position.y = rig.base + bob * A - (st.air ? 0 : 0) + (gait === 0 ? 0 : -0.02 * k * A);
  rig.root.rotation.x = gait === 3 ? Math.sin(ph2) * 0.07 * A : 0;
  rig.chest.scale.setScalar(1 + Math.sin(st.t * (gait === 3 ? 6 : 1.4)) * (gait === 3 ? 0.012 : 0.008));
  // pescoço/cabeça: aceno no passo, estica no galope, pastar parado sem cavaleiro
  if (!gait && !st.ridden && !S.trunk) { rig.idle += st.dt; if (rig.idle > 9) { rig.graze = 1; if (rig.idle > 16) rig.idle = 0; } else rig.graze = rig.idle > 1 && rig.idle < 9 ? 0 : rig.graze; }
  else { rig.idle = 0; rig.graze = 0; }
  rig.g2 = (rig.g2 || 0) + ((rig.graze ? 1 : 0) - (rig.g2 || 0)) * Math.min(1, st.dt * 1.5);
  const nod = gait === 1 ? Math.sin(ph2 * 2) * 0.06 : gait === 2 ? Math.sin(ph2 * 2) * 0.04 : gait === 3 ? Math.sin(ph2) * 0.12 : Math.sin(st.t * 0.7) * 0.02;
  rig.neck1.rotation.x = nod + rig.g2 * 0.9 + (gait === 3 ? 0.25 : 0);
  rig.neck2.rotation.x = nod * 0.5 + rig.g2 * 0.5;
  rig.head.rotation.x = -nod * 0.5 + rig.g2 * 0.2 - (gait === 3 ? 0.15 : 0);
  rig.neck1.rotation.y = (st.steer || 0) * 0.3;
  rig.head.rotation.y = (st.steer || 0) * 0.2 + Math.sin(st.t * 0.31) * 0.08 * (gait ? 0 : 1);
  // orelhas e rabo
  rig.ears[0].rotation.z = Math.max(0, Math.sin(st.t * 0.9 + 1)) ** 8 * 0.4;
  rig.ears[1].rotation.z = -(Math.max(0, Math.sin(st.t * 0.77)) ** 8) * 0.4;
  if (S.trunk) { rig.ears[0].rotation.y = Math.sin(st.t * 1.2) * 0.25; rig.ears[1].rotation.y = -Math.sin(st.t * 1.2 + 0.4) * 0.25; rig.trunk.forEach((b, i) => { b.rotation.x = Math.sin(st.t * 0.8 + i * 0.7) * 0.15 + (gait ? Math.sin(ph2 * 2 + i) * 0.1 : 0); b.rotation.z = Math.sin(st.t * 0.5 + i) * 0.12; }); }
  const tailUp = gait === 3 ? 0.6 : gait === 2 ? 0.3 : 0;
  rig.tail.forEach((b, i) => { b.rotation.x = -tailUp * (i === 0 ? 1 : 0.3) + Math.sin(st.t * (gait ? 6 : 1.8) + i * 0.6) * 0.05 * (i + 1); b.rotation.z = Math.sin(st.t * (gait ? 3 : 1.3) + i * 0.8) * (gait ? 0.08 : 0.22) * (i + 1) * 0.6; });
  if (rig.atk) atkPose(rig, st.dt); // V8 (2.1g): coice/mordida/patada/tromba por cima da marcha
  return gait;
}

/** V5 (35): montaria morta — tomba de lado (≈1 s) e fica deitada, pernas e pescoço moles. st.dead: true/false
 *  (volta a ficar de pé se o mestre reviver/reparar); st.snap: já começa deitada (cena carregada depois da morte). */
function deadRig(rig, st) {
  const { k, S } = rig;
  const want = st.dead ? 1 : 0;
  if (st.snap) rig.dk = want;
  rig.dk = rig.dk ?? 0;
  if (rig.dk === want && rig._dkDone === want) return;
  rig.dk = want ? Math.min(1, rig.dk + st.dt / 1.1) : Math.max(0, rig.dk - st.dt / 1.4);
  rig._dkDone = rig.dk === want ? want : null;
  const t = rig.dk, e = t * t * (3 - 2 * t);
  const fall = Math.min(1, t * 1.25), ef = fall * fall;            // a queda acelera (gravidade)
  rig.deadSide ??= Math.sin(rig.phase * 977) >= 0 ? 1 : -1;       // lado em que tomba (fixo por animal)
  const rx = (rig.R.halfW || 0.34 * k * S.girth) * 0.96;           // meia largura do tronco = altura deitado
  const drop = (st.hover || 0) + (rig.base - rx * 1.02);           // flutuante: desce também a levitação
  rig.root.position.y = rig.base - drop * ef;
  rig.root.rotation.set(0, 0, rig.deadSide * 1.42 * ef);
  rig.chest.scale.setScalar(1);
  rig.legs.forEach((L, i) => {
    const front = i < 2, up = (i % 2 === 0) === (rig.deadSide > 0); // pernas de cima caem um pouco por cima das de baixo
    L[0].rotation.set((front ? -0.22 : 0.3) * e, 0, (up ? -0.12 : 0.08) * rig.deadSide * e);
    L[1].rotation.x = (front ? 0.12 : -0.1) * e; L[2].rotation.x = (front ? 0.28 : 0.18) * e; L[3].rotation.x = -0.15 * e;
  });
  rig.neck1.rotation.set(0.25 * e, 0, rig.deadSide * 0.18 * e);
  rig.neck2.rotation.set(0.15 * e, 0, 0);
  rig.head.rotation.set(0.12 * e, 0, rig.deadSide * 0.25 * e);
  rig.ears.forEach(b => { b.rotation.y = 0; b.rotation.z = 0; });
  rig.trunk.forEach((b, i) => { b.rotation.set(0.12 * e * (i + 1), 0, rig.deadSide * 0.15 * e); });
  rig.tail.forEach((b, i) => { b.rotation.set(0.25 * e, 0, rig.deadSide * 0.1 * e * (i + 1)); });
}

/** Montaria flutuando (levitação psíquica): pernas penduradas "nadando" devagar, corpo balançando. */
function floatRig(rig, st) {
  const { k } = rig;
  const sp = Math.abs(st.speed || 0);
  rig.phase = (rig.phase + st.dt * (0.25 + sp * 0.08)) % 1;
  const ph = rig.phase * PI * 2;
  rig.legs.forEach((L, i) => {
    const front = i < 2;
    const sw = Math.sin(ph + i * 1.7) * (0.12 + Math.min(0.2, sp * 0.03));
    L[0].rotation.x = sw + (front ? -0.18 : 0.22) * Math.min(1, sp / 5);
    L[1].rotation.x = front ? 0.18 : -0.12;
    L[2].rotation.x = front ? 0.42 + Math.max(0, Math.sin(ph + i)) * 0.15 : 0.3;
    L[3].rotation.x = front ? -0.2 : -0.25;
  });
  rig.root.position.y = rig.base + Math.sin(st.t * 1.3) * 0.035 * k;
  rig.root.rotation.x = Math.sin(st.t * 0.9) * 0.025 - Math.min(0.08, sp * 0.008);
  rig.root.rotation.z = Math.sin(st.t * 0.7) * 0.02 - (st.steer || 0) * 0.06;
  rig.chest.scale.setScalar(1 + Math.sin(st.t * 1.2) * 0.008);
  rig.neck1.rotation.x = Math.sin(st.t * 0.6) * 0.04 + (st.aim || 0);
  rig.head.rotation.x = -Math.sin(st.t * 0.6) * 0.03;
  rig.neck1.rotation.y = (st.steer || 0) * 0.25 + (st.aimYaw || 0);
  rig.ears[0].rotation.y = Math.sin(st.t * 1.6) * 0.3; rig.ears[1].rotation.y = -Math.sin(st.t * 1.6 + 0.5) * 0.3;
  rig.trunk.forEach((b, i) => { b.rotation.x = (st.fire ? -0.55 : 0) + Math.sin(st.t * 0.9 + i * 0.8) * 0.18; b.rotation.z = Math.sin(st.t * 0.55 + i) * 0.14; });
  rig.tail.forEach((b, i) => { b.rotation.x = Math.sin(st.t * 1.4 + i) * 0.08; b.rotation.z = Math.sin(st.t * 1.1 + i * 0.8) * 0.18 * (i + 1) * 0.5; });
  return 0;
}

// ------------------------------------------------------------------ montaria como "veículo"
export function buildMount(species, params = {}) {
  const S = SPECIES[species] || SPECIES.horse;
  const root = new THREE.Group();
  const rig = buildAnimal(species, { ...params, withLod: true });
  root.add(rig.mesh);
  if (rig.lod) root.add(rig.lod);
  const parts = { anchors: { saddle: rig.saddle }, rig };
  let stepPh = 0;
  const ast = { speed: 0, steer: 0, dt: 0, t: 0, air: false, ridden: false, float: false, fire: false, aim: 0, aimYaw: 0 };
  const dst = { dead: false, snap: false, dt: 0, hover: 0 };
  parts.animate = st => {
    // V5 (29): malha de longe (com folga para não ficar trocando na divisa)
    if (rig.lod) {
      const far = rig.far ? st.dist > 30 : st.dist > 34;
      if (far !== !!rig.far) { rig.far = far; rig.mesh.visible = !far; rig.lod.visible = far; }
    }
    // V5 (35): morta → tomba e fica deitada (longe demais: já aparece deitada)
    if (st.dead || rig.dk > 0) {
      dst.dead = !!st.dead; dst.snap = !!st.deadSnap || (!st.near && st.dist > 70); dst.dt = st.dt; dst.hover = parts.float ? (parts.hoverH || 0) : 0;
      deadRig(rig, dst);
      if (st.dead || rig.dk > 0) return;
    }
    if (!st.near && st.dist > 70) return;
    const prev = rig.phase;
    if (parts.attack) { rig.atk = { kind: parts.attack.kind, t: 0 }; parts.attack = null; } // V8 (2.1g): gatilho { kind } consumido aqui (mods/animalAttack.js)
    ast.speed = st.speed; ast.steer = st.steer; ast.dt = st.dt; ast.t = st.t; ast.air = st.extra?.air; ast.ridden = st.riders > 0;
    ast.float = !!parts.float; ast.fire = parts.firing; ast.aim = parts.aim || 0; ast.aimYaw = parts.aimYaw || 0;
    const gait = animateRig(rig, ast);
    // cascos: passos no chão (sons e rastros)
    if (gait && st.near && parts.onStep) {
      const n = gait === 3 ? 2 : 4;
      const a = Math.floor(prev * n), b = Math.floor(rig.phase * n);
      if (a !== b) parts.onStep(st.root);
    }
    stepPh = rig.phase;
  };
  const R = rig.R;
  const seats = [{ pos: [0, rig.saddle.position.y + R.J.root[1] - 0.3, rig.saddle.position.z], anchor: 'saddle', dy: -0.3 * rig.k, pose: 'ride', scale: 0.88, label: 'Sela', exit: [rig.R.k * 0.9 + 0.4, 0, 0] }];
  if (species === 'camel') seats.push({ pos: [0, rig.saddle.position.y + R.J.root[1] - 0.3, rig.saddle.position.z - 0.5], pose: 'ride', scale: 0.88, label: 'Garupa', exit: [-1.4, 0, -0.4] });
  if (species === 'elephant') {
    // V6 (F): o condutor vai no pescoço (cornaca) e os outros na liteira (antes todos na altura do dorso antigo, por
    // dentro da liteira)
    const ny = R.neckSeat ? R.neckSeat[0] : R.by, nz = R.neckSeat ? R.neckSeat[1] : R.J.neck2[2];
    const neck = new THREE.Object3D(); neck.position.set(0, ny + 0.06 * rig.k - R.J.root[1], nz); rig.root.add(neck); parts.anchors.neck = neck;
    const hy = R.howdahY ?? R.by + 0.2;
    seats[0] = { pos: [0, ny + 0.06 * rig.k, nz], anchor: 'neck', dy: -0.3 * rig.k, pose: 'ride', scale: 0.88, label: 'Cornaca (pescoço)', exit: [rig.R.k * 0.9 + 0.5, 0, nz], side: (R.neckSeat?.[2] || 0.4 * rig.k) * 0.85 };
    seats.push({ pos: [0, hy + 0.06, -0.35], pose: 'sit', scale: 0.8, label: 'Garupa (liteira)', exit: [-1.4, 0, -0.4] });
    seats.push({ pos: [0.35, hy + 0.06, 0.3], pose: 'sit', scale: 0.8, label: 'Liteira (frente)', exit: [2, 0, 0.3] }, { pos: [-0.35, hy + 0.06, -0.3], pose: 'sit', scale: 0.8, label: 'Liteira (trás)', exit: [-2, 0, -0.3] });
  }
  if (species === 'horse' && params.tack !== 'guerra') seats.push({ pos: [0, rig.saddle.position.y + R.J.root[1] - 0.25, rig.saddle.position.z - 0.45 * rig.k], pose: 'ride', scale: 0.85, label: 'Garupa', exit: [-1.3, 0, -0.4] });
  const big = S.trunk;
  const w = 0.75 * rig.k * S.girth * (big ? 2 : 1), l = S.len + 0.9 * rig.k;
  const meta = {
    type: 'mount', seats, size: [w, S.h + 0.4, l],
    phys: { maxSpeed: S.max, accel: S.accel, brake: 8, turn: S.turn, jump: S.jump },
    cam: { dist: 4.5 + S.h * 1.6, height: S.h * 0.9, look: S.h * 0.9 },
    hp: S.hp, fuel: 0, sound: null, horn: null, species,
    key: false, lights: false, signals: false, noLid: true, trunkSlots: big ? 12 : 4, trunkLabel: 'alforje',
    // colisão: corpo (as pernas ficam embaixo dele)
    boxes: [[0, 0, w / 2 * 0.85, l / 2 * 0.8, big ? 0.3 : 0.5, S.h * 0.95]],
    boardTime: big ? 1.6 : 1.2, boardAnim: 'mount_up', exitAnim: 'dismount',
    // V6 (F): meia largura do corpo na sela — o cavaleiro 2,5D vai para o flanco do lado da câmera (pernas aparecem)
    riderSide: (R.halfW || 0.34 * rig.k * S.girth) * 0.92,
  };
  return { root, parts, meta };
}
