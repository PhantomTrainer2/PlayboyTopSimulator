// V8 (J-B, A3/Fase 7) — vegetação japonesa viva: bambuzais que balançam com o vento (WIND_U/WIND_GLSL de engine/wind.js),
// campos de flores orgânicos animados (InstancedMesh, 1 desenho por forma de flor) e o "alias" das árvores japonesas antigas
// (pack:sakura/momiji/niwaki/ginkgo/sugi/matsu) para a árvore orgânica de engine/nature.js (primitiva 'tree').
// build/assetsAsia.js chama installJpFlora(DEFS, FLOWER_KINDS) depois de definir os objetos: aqui só se troca o `build` dos ids
// antigos (os ids continuam os mesmos, então mapas salvos ganham o visual novo) e se acrescenta 'bamboo-grove'.
// Desempenho (CONTRACTS_V4 §4): geometria fundida e em cache por chave, UM material de balanço por forma (cache `mat`), sem alocação
// por quadro (o vento vem de uniforms compartilhados WIND_U), sem troca de variante de shader com o material na tela.
// As pétalas/folhas caindo (sakura/momiji) NÃO são duplicadas: o driver grass.fall de mods/nature.js + as árvores orgânicas já fazem isso.
import * as THREE from 'three';
import { getPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { WIND_U, WIND_GLSL, WAVE_GLSL, SWAY, SWAY_GLSL } from '../engine/wind.js';
import { PI, geo, mat, grp, M, colored, rng, std } from './kit3d.js';

registerFootprints({ 'bamboo-grove': [6, 4, 0, 'Bambuzal denso (balança)', 'none'] });

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ materiais que balançam (um por forma; cache)
/**
 * V9 (4.1): bambu na MESMA onda da grama e das copas (vttCrown, com a altura uSwayH): a base fica presa. A posição do
 * vértice entra em p (um bambuzal grande não anda em bloco) e na fase (termo contínuo: não rasga as folhas).
 */
const BAMBOO_SWAY = /* glsl */`
{
  vec3 swB = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec4 swP = modelMatrix * vec4(transformed, 1.0);
  mat3 swM = mat3(modelMatrix); float swS = max(dot(swM[0], swM[0]), 1e-6);
  float swH = clamp(position.y / uSwayH, 0.0, 1.5);
  float swPh = vttWH(swB.xz) + dot(position.xz, vec2(0.29, 0.17));
  float swX = vttCrown(swP.xz, swPh, uSwayH * length(swM[1]), 1.0) * swH * swH;
  vec3 swW = vttWindAt(swP.xz);
  float swL = min(length(swW.xy), 3.0);
  vec2 swD = swL > 1e-4 ? normalize(swW.xy) : vec2(1.0, 0.0);
  float flut = smoothstep(0.55, 1.0, swH) * sin(uWindTime * 6.0 + swPh * 25.0) * 0.035 * (0.25 + swL) * min(swL * 8.0, 1.0);
  vec2 swO = swD * swX + vec2(-swD.y, swD.x) * flut;
  transformed += transpose(swM) * vec3(swO.x, -0.12 * swX, swO.y) / swS;
}`;
/** V9 (4.1): flores instanciadas com a inclinação e o arco de toda a vegetação (SWAY.flower) + brilho na crista da onda. */
const FLOWER_SWAY = /* glsl */`
{
  vec4 swI = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  mat3 swM = mat3(modelMatrix) * mat3(instanceMatrix);
  vec3 swSc = vec3(max(length(swM[0]), 1e-4), max(length(swM[1]), 1e-4), max(length(swM[2]), 1e-4));
  mat3 swR = mat3(swM[0] / swSc.x, swM[1] / swSc.y, swM[2] / swSc.z);
  float swPh = fract(dot(swI.xz, vec2(0.37, 0.61)) * 3.7);
  vec2 swLn = vttLean(swI.xz, swPh, ${SWAY.flower[0].toFixed(3)}, ${SWAY.flower[1].toFixed(3)});
  float swA = length(swLn), yy = clamp(position.y, 0.0, 1.2);
  vec3 swOff = vttArc(swLn, swSc.y, yy);
  if (swA > 1e-4) {                                    // a corola inclina junto com a ponta da haste
    vec3 swLp = swR * vec3(position.x * swSc.x, 0.0, position.z * swSc.z);
    swOff.y -= dot(swLp.xz, swLn / swA) * sin(swA * yy);
  }
  transformed += (transpose(swR) * swOff) / swSc;
  vec3 swW = vttWindAt(swI.xz);
  float swL = min(length(swW.xy), 3.0);
  vJbCrest = vttWaves(swI.xz, swL > 1e-4 ? normalize(swW.xy) : vec2(1.0, 0.0), swPh).y * swL;
}`;

function swayMaterial(key, params, H, kind) {
  return mat('jb-sway:' + key, () => {
    const m = new THREE.MeshStandardMaterial(params);
    const u = { uSwayH: { value: H } };
    m.onBeforeCompile = (sh, r) => {
      THREE.Material.prototype.onBeforeCompile.call(m, sh, r); // remendos globais (chuva/neve, cel-shading)
      Object.assign(sh.uniforms, WIND_U, u);
      if (kind === 'bamboo') {
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uSwayH;\n' + WIND_GLSL + WAVE_GLSL + SWAY_GLSL)
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + BAMBOO_SWAY);
      } else {
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float aPart; varying float vJbCrest;\n' + WIND_GLSL + WAVE_GLSL + SWAY_GLSL)
          // a cor da instância só tinge as pétalas (aPart = 1); caule, folhas e miolo ficam com a cor de vértice
          .replace('#include <color_vertex>', `vColor = vec4(1.0);
          #ifdef USE_COLOR
            vColor.rgb = color;
            #ifdef USE_INSTANCING_COLOR
              vColor.rgb = mix(color, color * instanceColor.rgb, aPart);
            #endif
          #endif`)
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + FLOWER_SWAY);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vJbCrest;')
          .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 1.0 + 0.2 * clamp(vJbCrest, 0.0, 1.0);');
      }
    };
    m.customProgramCacheKey = () => THREE.Material.prototype.customProgramCacheKey.call(m) + '|jbsway2:' + kind;   // V9 (4.1)
    return m;
  });
}
const bambooMat = () => swayMaterial('bamboo', { vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide }, 6.5, 'bamboo');
const flowerMat = () => swayMaterial('flower', { vertexColors: true, roughness: 0.8, metalness: 0, side: THREE.DoubleSide }, 1, 'flower');

// ------------------------------------------------------------------ bambu
/** Haste afunilada entre dois pontos (como k.rod, mas com raios diferentes). */
function taper(add, A, B, rt, rb, color, sides = 5) {
  _a.set(...A); _b.set(...B);
  const len = _a.distanceTo(_b);
  if (len < 1e-4) return;
  const g = new THREE.CylinderGeometry(rt, rb, len, sides, 1);
  _q.setFromUnitVectors(_Y, _b.clone().sub(_a).normalize());
  _e.setFromQuaternion(_q);
  add(g, color, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2, _e.x, _e.y, _e.z);
  g.dispose();
}
/** V9 (4.1): folha de bambu: faixa lanceolada de 3 trechos, levemente arqueada, saindo de `from` na direção `dir`. */
function blade(add, from, dir, len, w, color) {
  _a.set(dir[0], dir[1], dir[2]).normalize();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, -w, len * 0.33, len * 0.03, w, len * 0.33, len * 0.03,
    -w * 0.7, len * 0.68, len * 0.09, w * 0.7, len * 0.68, len * 0.09, 0, len, len * 0.18,
  ], 3));
  g.setIndex([0, 2, 1, 1, 2, 4, 1, 4, 3, 3, 4, 5]);
  g.computeVertexNormals();
  _q.setFromUnitVectors(_Y, _a);
  _e.setFromQuaternion(_q);
  add(g, color, from[0], from[1], from[2], _e.x, _e.y, _e.z);
  g.dispose();
}
const CANE = ['#7f9e3e', '#8aa63e', '#6f9640', '#a3a84a', '#7a9a3c'], NODE = '#4e6a26', LEAF = ['#5f9a2c', '#4f8a2a', '#79a83a', '#68a032', '#8cb040'];

/** Um colmo: caminho com curva suave, entrenós afunilados, anel em cada nó e folhas nos nós de cima. */
function cane(add, r, x, z, h, rad, leafy) {
  const n = Math.max(4, Math.round(h / 0.78));
  const a = r() * PI * 2, lean = h * (0.03 + r() * 0.07), ph = r() * 6.28;
  const P = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    P.push([x + Math.cos(a) * lean * t * t + Math.sin(t * 5 + ph) * 0.03 * t, t * h, z + Math.sin(a) * lean * t * t + Math.cos(t * 4 + ph) * 0.03 * t]);
  }
  const col = CANE[Math.floor(r() * CANE.length)];
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, r0 = rad * (1 - 0.5 * t0), r1 = rad * (1 - 0.5 * t1);
    taper(add, P[i], P[i + 1], r1 * 0.96, r0, col, 5);
    if (i > 0) taper(add, [P[i][0], P[i][1] - 0.012, P[i][2]], [P[i][0], P[i][1] + 0.012, P[i][2]], r0 * 1.28, r0 * 1.28, NODE, 5); // nó
  }
  if (!leafy) return;
  for (let i = Math.floor(n * 0.5); i <= n; i++) {
    const p = P[i], t = i / n;
    for (let b = 0; b < 2; b++) {
      const ang = r() * PI * 2, out = 0.55 + r() * 0.5, up = 0.15 - t * 0.2 + r() * 0.25;
      const dx = Math.cos(ang) * out, dz = Math.sin(ang) * out;
      const bx = p[0] + dx * 0.25, by = p[1] + up * 0.2, bz = p[2] + dz * 0.25;
      taper(add, p, [bx, by, bz], 0.004, 0.007, NODE, 3);
      for (let l = 0; l < 2; l++) {
        const sp = (l ? 0.45 : -0.45) + (r() - 0.5) * 0.3;
        blade(add, [bx, by, bz], [dx * Math.cos(sp) - dz * Math.sin(sp), up - 0.5 - r() * 0.25, dx * Math.sin(sp) + dz * Math.cos(sp)], 0.28 + r() * 0.16, 0.035 + r() * 0.015, LEAF[Math.floor(r() * LEAF.length)]);
      }
    }
  }
}
/** Bambuzal dentro de uma elipse (rx × rz): `n` colmos, alturas h0..h1. Geometria fundida em cache. */
function bambooGeo(seed, n, rx, rz, h0, h1, leafy = true) {
  return colored(`jbbam|${seed}|${n}|${rx.toFixed(2)}|${rz.toFixed(2)}|${h0}|${h1}`, add => {
    const r = rng(seed * 977 + n * 13 + 5);
    const pts = [];
    for (let t = 0; pts.length < n && t < n * 40; t++) {
      const a = r() * PI * 2, d = Math.sqrt(r()), x = Math.cos(a) * d * rx, z = Math.sin(a) * d * rz;
      if (pts.some(q => (q[0] - x) ** 2 + (q[1] - z) ** 2 < 0.075)) continue;
      pts.push([x, z]);
    }
    for (const [x, z] of pts) cane(add, r, x, z, h0 + r() * (h1 - h0), 0.036 + r() * 0.016, leafy);
  });
}
function buildBamboo(seed, n, rx, rz, h0, h1) {
  const g = grp();
  const m = M(g, bambooGeo(seed, n, rx, rz, h0, h1), bambooMat());
  m.castShadow = true; m.receiveShadow = false; m.userData.noAO = true;
  return g;
}

// ------------------------------------------------------------------ flores (InstancedMesh)
const FORM_OF = { cosmos: 'star', higanbana: 'lily', nanohana: 'star', yuri: 'star6', lavanda: 'spike', ajisai: 'ball', hortensia: 'ball' };
const STEM = '#4f8a2e', STEM2 = '#3f7424', LEAFG = '#5a9a34', CENTER = '#e8b22a';

/** Mini-malha não indexada (posição, normal plana, cor, aPart). */
class Mesh3 {
  constructor() { this.p = []; this.n = []; this.c = []; this.t = []; this._ab = new THREE.Vector3(); this._ac = new THREE.Vector3(); this._n = new THREE.Vector3(); }
  tri(A, B, C, cA, cB = cA, cC = cA, part = 0) {
    this._ab.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); this._ac.set(C[0] - A[0], C[1] - A[1], C[2] - A[2]);
    this._n.crossVectors(this._ab, this._ac).normalize();
    for (const [P, c] of [[A, cA], [B, cB], [C, cC]]) { this.p.push(P[0], P[1], P[2]); this.n.push(this._n.x, this._n.y, this._n.z); this.c.push(c[0], c[1], c[2]); this.t.push(part); }
  }
  quad(A, B, C, D, cA, cB = cA, cC = cA, cD = cA, part = 0) { this.tri(A, B, C, cA, cB, cC, part); this.tri(A, C, D, cA, cC, cD, part); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.t, 1));
    g.computeBoundingSphere();
    return g;
  }
}
const rgb = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mulc = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
/** Caule de 3 lados em 3 trechos (curva leve), folhas baixas. Altura unitária (a instância escala em y). */
function stem(M3, lean, leaves) {
  const sT = rgb(STEM), sB = rgb(STEM2);
  const N = 3, P = [];
  for (let i = 0; i <= N; i++) { const t = i / N; P.push([Math.sin(lean) * 0.07 * t * t, t, Math.cos(lean) * 0.07 * t * t]); }
  for (let i = 0; i < N; i++) {
    const r0 = 0.012 * (1 - 0.35 * i / N), r1 = 0.012 * (1 - 0.35 * (i + 1) / N);
    const ring = (p, r) => [0, 1, 2].map(k => { const a = k * 2.094 + lean; return [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r]; });
    const A = ring(P[i], r0), B = ring(P[i + 1], r1), cA = mulc(sB, 1 - 0.1 * i), cB = mulc(sT, 1);
    for (let k = 0; k < 3; k++) { const k2 = (k + 1) % 3; M3.quad(A[k], A[k2], B[k2], B[k], cA, cA, cB, cB, 0); }
  }
  const lg = rgb(LEAFG);
  for (let l = 0; l < leaves; l++) {
    const a = lean + l * (PI * 2 / leaves) + 0.7, ca = Math.cos(a), sa = Math.sin(a), y = 0.1 + l * 0.08;
    const tip = [ca * 0.2, y + 0.1, sa * 0.2], mid1 = [ca * 0.09 - sa * 0.03, y + 0.06, sa * 0.09 + ca * 0.03], mid2 = [ca * 0.09 + sa * 0.03, y + 0.06, sa * 0.09 - ca * 0.03];
    M3.tri([0, y, 0], mid1, tip, mulc(lg, 0.8), lg, mulc(lg, 1.1), 0); M3.tri([0, y, 0], tip, mid2, mulc(lg, 0.8), mulc(lg, 1.1), lg, 0);
  }
}
/** Flor em estrela (cosmos/higanbana/nanohana/yuri): `np` pétalas de pipa, levemente em concha, miolo âmbar. */
function starFlower(np, len, wid, cup) {
  const M3 = new Mesh3(); stem(M3, 0.6, 2);
  const base = [0, 1, 0], pc = [1, 1, 1], pcb = [0.78, 0.78, 0.78], cc = rgb(CENTER);
  for (let i = 0; i < np; i++) {
    const a = (i / np) * PI * 2, ca = Math.cos(a), sa = Math.sin(a), pa = Math.cos(a + PI / 2), pb = Math.sin(a + PI / 2);
    const mid = [ca * len * 0.5 + pa * wid, 1 + cup * 0.5, sa * len * 0.5 + pb * wid], mid2 = [ca * len * 0.5 - pa * wid, 1 + cup * 0.5, sa * len * 0.5 - pb * wid];
    const tip = [ca * len, 1 + cup, sa * len];
    M3.tri(base, mid, tip, pcb, pc, pc, 1); M3.tri(base, tip, mid2, pcb, pc, pc, 1);
  }
  for (let i = 0; i < 5; i++) { const a0 = (i / 5) * PI * 2, a1 = ((i + 1) / 5) * PI * 2; M3.tri([0, 1.028, 0], [Math.cos(a0) * 0.028, 1.006, Math.sin(a0) * 0.028], [Math.cos(a1) * 0.028, 1.006, Math.sin(a1) * 0.028], cc, mulc(cc, 0.8), mulc(cc, 0.8), 0); }
  return M3.build();
}
/** Bola (ajisai/hortênsia): icosaedro amassado de 20 faces com cachos de pétalas. */
function ballFlower() {
  const M3 = new Mesh3(); stem(M3, 1.9, 3);
  const ico = new THREE.IcosahedronGeometry(0.1, 0), pa = ico.attributes.position, c = 1, r = rng(31);
  const idx = ico.index ? ico.index.array : null, V = i => [pa.getX(i), pa.getY(i) * 0.82 + 1.07, pa.getZ(i)];
  const n = idx ? idx.length : pa.count;
  for (let i = 0; i < n; i += 3) {
    const A = idx ? idx[i] : i, B = idx ? idx[i + 1] : i + 1, C = idx ? idx[i + 2] : i + 2, sh = 0.82 + r() * 0.28;
    M3.tri(V(A), V(B), V(C), [sh * c, sh * c, sh * c], [(sh + 0.1) * c, (sh + 0.1) * c, (sh + 0.1) * c], [sh * c, sh * c, sh * c], 1);
  }
  ico.dispose();
  return M3.build();
}
/** Espiga (lavanda): botões em pares ao longo do topo do caule. */
function spikeFlower() {
  const M3 = new Mesh3(); stem(M3, 0.3, 2);
  const w = [1, 1, 1];
  for (let i = 0; i < 8; i++) {
    const y = 0.76 + i * 0.045, s = 0.034 * (1 - i * 0.075), a = i * 2.4, ca = Math.cos(a), sa = Math.sin(a);
    for (const sg of [-1, 1]) {
      const cx = ca * s * sg, cz = sa * s * sg;
      M3.tri([cx, y, cz], [cx + sa * 0.02, y + 0.05, cz - ca * 0.02], [cx - sa * 0.02, y + 0.05, cz + ca * 0.02], mulc(w, 0.8), w, w, 1);
      M3.tri([cx, y, cz], [cx - sa * 0.02, y + 0.05, cz + ca * 0.02], [cx + ca * s * sg * 0.9, y + 0.03, cz + sa * s * sg * 0.9], mulc(w, 0.8), w, mulc(w, 0.9), 1);
    }
  }
  M3.tri([0, 1.12, 0], [0.02, 1.0, 0], [-0.02, 1.0, 0.01], w, w, w, 1);
  return M3.build();
}
const formGeo = form => geo('jb-flower:' + form, () => (form === 'ball' ? ballFlower() : form === 'spike' ? spikeFlower() : form === 'lily' ? starFlower(6, 0.18, 0.012, 0.09) : form === 'star6' ? starFlower(6, 0.13, 0.05, 0.07) : starFlower(8, 0.115, 0.034, 0.045)));

/** Campo de flores: clareira (~11 m) com ~5 flores por m² em InstancedMesh (1 desenho por forma), balançando com o vento. */
function buildFlowerField(p, KINDS) {
  const g = grp();
  const seed = ((p.seed | 0) || 1) % 8;
  const R0 = clamp(+p.r || 5.5, 4, 7.5);
  const names = Object.keys(KINDS);
  const kinds = KINDS[p.kind] ? [p.kind] : names.filter((_, i) => (i + seed) % 5 !== 0);
  const r = rng(seed * 31 + 7), n = Math.min(620, Math.round(R0 * R0 * PI * 4.4));
  const by = {};
  for (let i = 0; i < n; i++) {
    const a = r() * PI * 2, d = Math.sqrt(r()) * R0 * (0.97 + 0.03 * Math.sin(a * 5 + seed)), kind = kinds[i % kinds.length], list = KINDS[kind];
    const form = FORM_OF[kind] || 'star';
    (by[form] ||= []).push({ x: Math.cos(a) * d, z: Math.sin(a) * d, h: (kind === 'lavanda' ? 0.55 : 0.5) + r() * 0.4, w: 0.8 + r() * 0.45, ry: r() * PI * 2, c: list[Math.floor(r() * list.length)], k: 0.88 + r() * 0.2 });
  }
  // clareira: base de terra clara um pouco acima da grama do terreno
  const disc = M(g, geo('jb-flower-disc' + R0.toFixed(2), () => new THREE.CircleGeometry(R0 + 0.3, 26).rotateX(-PI / 2)), std('#74893a', 0.95), 0, 0.062, 0);
  disc.castShadow = false;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  for (const [form, list] of Object.entries(by)) {
    const im = new THREE.InstancedMesh(formGeo(form), flowerMat(), list.length);
    list.forEach((f, i) => {
      q.setFromAxisAngle(up, f.ry); pos.set(f.x, 0.06, f.z); sc.set(f.w, f.h, f.w);
      im.setMatrixAt(i, m4.compose(pos, q, sc));
      col.set(f.c).multiplyScalar(f.k); im.setColorAt(i, col);
    });
    im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.castShadow = false; im.receiveShadow = false; im.userData.noAO = true; im.userData.packId = 'flower-field';
    im.computeBoundingSphere();
    if (im.boundingSphere) im.boundingSphere.radius += 0.6;
    g.add(im);
  }
  return g;
}

// ------------------------------------------------------------------ alias das árvores antigas → árvore orgânica
const SAK_H = { jovem: 4.2, velha: 6, chorao: 5 };
const ALIAS = {
  sakura: p => ({ species: 'sakura', season: 'spring', height: SAK_H[p.kind] || [4.2, 6, 5][((p.seed | 0) || 1) % 3] }),
  momiji: p => ({ species: 'momiji', season: 'autumn', height: 4.6 + (((p.seed | 0) || 1) % 4) * 0.35 }),
  niwaki: p => ({ species: 'matsu', height: 3.4 + (((p.seed | 0) || 1) % 3) * 0.5 }),
  ginkgo: p => ({ species: 'birch', life: 'green', leafColor: '#e9b92a', height: 6.4 + (((p.seed | 0) || 1) % 3) * 0.9 }),
  sugi: p => ({ species: 'pine', leafColor: '#2f5a36', height: 9.5 + (((p.seed | 0) || 1) % 3) * 1.6 }),
  matsu: p => ({ species: 'matsu', height: 5.2 + (((p.seed | 0) || 1) % 4) * 0.5 }),
};
/** Monta a árvore orgânica (engine/nature.js) no lugar do desenho antigo; sem a primitiva 'tree' (ex.: testes de Node), usa o antigo. */
export function aliasTree(id, p, ctx, legacy) {
  const tp = getPrimitive('tree');
  if (!tp || !ALIAS[id]) return legacy(p, ctx);
  const sd = (((p.seed | 0) || 1) * 7 + id.length * 131) >>> 0;
  return tp.build({ ...tp.defaults, ...ALIAS[id](p), seed: sd, wind: 0.6 }, ctx);
}

// ------------------------------------------------------------------ instala nos defs do build/assetsAsia.js
export function installJpFlora(DEFS, FLOWER_KINDS) {
  for (const id of Object.keys(ALIAS)) {
    const old = DEFS[id]?.build; if (!old) continue;
    DEFS[id].build = (p, ctx) => aliasTree(id, p, ctx, old);
  }
  DEFS.bamboo.build = p => buildBamboo((p.seed | 0) || 1, 10, 0.75, 0.75, 4.2, 7);
  DEFS['bamboo-clump'].build = p => buildBamboo(((p.seed | 0) % 5) + 3, 15, 0.75, 0.75, 4.4, 7.6);
  DEFS['flower-field'].build = p => buildFlowerField(p, FLOWER_KINDS);
  DEFS['bamboo-grove'] = {
    label: 'Bambuzal denso (balança ao vento)', category: 'Japão', icon: '🎋', collider: 'none', defaults: { seed: 1, w: 6, d: 4, h: 6.5 },
    build: p => {
      const w = clamp(+p.w || 6, 1.5, 24), d = clamp(+p.d || 4, 1.5, 24), h = clamp(+p.h || 6.5, 3, 11);
      const n = clamp(Math.round(w * d * 0.95), 6, 70);
      return buildBamboo((p.seed | 0) || 1, n, w / 2, d / 2, h * 0.72, h * 1.12);
    },
  };
}
export { buildBamboo, buildFlowerField, bambooMat, flowerMat };
