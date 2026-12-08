// V8 (V2, 3.4) — Hera subindo pelas paredes. Crescimento PROCEDURAL a partir do chão: cada trepadeira sobe pela face da parede
// com o rumo oscilando, se ramifica (até 3 gerações) e deixa folhas alternadas ao longo do caminho; hastes finas ligam as folhas.
// Tudo da cena vira UMA geometria fundida (1 desenho: folhas e hastes no mesmo atlas e material), balançando com WAVE_GLSL do vento.
// Determinístico pela id da parede (todos os clientes veem a mesma hera). Pura geometria aqui; o mod (mods/ivy.js) decide onde.
//
//   buildIvyData(walls, ctx) → { pos, nor, uv, aux (vec4 por vértice), leaves, stems, walls } (Float32Array já cortados no tamanho)
//   makeIvyMaterial() → material compartilhado (um programa só; ligar/desligar a hera nunca recompila)
//   ivyGeometry(data) → BufferGeometry
import * as THREE from 'three';
import { WIND_U, WIND_GLSL, WAVE_GLSL } from './wind.js';
import { NATURE_U, GRASS_SHARED } from './nature.js';
import { patchToonShader } from './grading.js';

export const IVY_LEAF_CAP = 14000;    // teto de folhas da cena (≈ 28 mil triângulos de folha + hastes)
const STEP = 0.1;                      // m por passo de crescimento
const LEAF_EVERY = 0.075;             // m entre folhas ao longo do caminho (alternando os lados)

function hashStr(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
function rng(seed) { let a = seed >>> 0 || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Retângulo (x0,x1,z0,z1) já girado: usado para saber se uma face de parede é interna (dentro de piso/telhado). */
function insideRect(q, x, z) { const dx = x - q.cx, dz = z - q.cz, u = dx * q.c - dz * q.s, w = dx * q.s + dz * q.c; return Math.abs(u) <= q.hw && Math.abs(w) <= q.hd; }

/**
 * walls: [{ id, ax, az, bx, bz, hw, bottom, height, ivy?: 'on'|'off', dens?: número }] (já filtradas pelo mod)
 * ctx: { density (0..1,5), openings: [{ ax, az, bx, bz, y0, y1 }], floors: [{ cx, cz, c, s, hw, hd }], coverage (0..1: parte das faces com hera) }
 */
export function buildIvyData(walls, ctx = {}) {
  const density = Math.max(0, ctx.density ?? 1), cover = Math.max(0, Math.min(1, ctx.coverage ?? 0.6));
  const opens = ctx.openings || [], floors = ctx.floors || [];
  let totalLen = 0;
  for (const w of walls) totalLen += Math.hypot(w.bx - w.ax, w.bz - w.az);
  // teto de folhas: reduz a densidade de todas as paredes por igual (nenhuma fica sem hera enquanto outra enche)
  const est = totalLen * 2 * cover * 0.35 * 62 * density;
  const kScale = est > IVY_LEAF_CAP ? IVY_LEAF_CAP / est : 1;
  const maxLeaves = IVY_LEAF_CAP, maxStems = IVY_LEAF_CAP;
  const pos = new Float32Array((maxLeaves + maxStems) * 6 * 3), nor = new Float32Array((maxLeaves + maxStems) * 6 * 3);
  const uv = new Float32Array((maxLeaves + maxStems) * 6 * 2), aux = new Float32Array((maxLeaves + maxStems) * 6 * 4);
  let nv = 0, leaves = 0, stems = 0, wallsUsed = 0;

  // atlas: folha em [0, 0.5] × [0, 1]; haste em [0.56, 0.94] × [0, 1]
  const put = (x, y, z, nx, ny, nz, u, v, a0, a1, a2, a3) => {
    pos[nv * 3] = x; pos[nv * 3 + 1] = y; pos[nv * 3 + 2] = z;
    nor[nv * 3] = nx; nor[nv * 3 + 1] = ny; nor[nv * 3 + 2] = nz;
    uv[nv * 2] = u; uv[nv * 2 + 1] = v;
    aux[nv * 4] = a0; aux[nv * 4 + 1] = a1; aux[nv * 4 + 2] = a2; aux[nv * 4 + 3] = a3;
    nv++;
  };

  for (const w of walls) {
    if (leaves >= maxLeaves) break;
    const dx = w.bx - w.ax, dz = w.bz - w.az, len = Math.hypot(dx, dz);
    if (len < 0.5 || w.ivy === 'off') continue;
    const ux = dx / len, uz = dz / len;
    const H = Math.max(0.5, w.height || 3), y0 = Math.max(0, w.bottom || 0);
    const rnd0 = rng(hashStr(w.id) ^ 0x9e3779b9);
    const force = w.ivy === 'on';
    let usedThis = false;
    for (const side of [1, -1]) {
      const rnd = rng(hashStr(w.id) + (side > 0 ? 17 : 91));
      const nx = -uz * side, nz = ux * side;                                  // normal da face (para fora)
      // face interna (dentro de piso/telhado de uma casa): sem hera
      let inside = 0;
      for (const f of [0.2, 0.5, 0.8]) { const px = w.ax + dx * f + nx * (w.hw + 0.35), pz = w.az + dz * f + nz * (w.hw + 0.35); for (const q of floors) if (insideRect(q, px, pz)) { inside++; break; } }
      if (inside >= 2) continue;
      if (!force && rnd() > cover) continue;                                   // nem toda face tem hera
      const dens = (w.dens ?? density) * (force ? 1.1 : 1) * kScale;
      // manchas: a hera cresce em tufos (1 mancha a cada ~4 m, 1,2–3 m de largura)
      const nClump = Math.max(1, Math.round(len / 4 * (0.7 + rnd() * 0.6)));
      const clumps = []; for (let i = 0; i < nClump; i++) clumps.push([rnd() * len, 0.6 + rnd() * 1.3]);
      const nVine = Math.round(len * 0.34 * dens * (0.7 + rnd() * 0.6));
      const off = w.hw + 0.012;
      const pts = [], dirs = [];
      const openAt = (u, y) => {
        const wx = w.ax + ux * u, wz = w.az + uz * u;
        for (const o of opens) {
          if (y < o.y0 - 0.12 || y > o.y1 + 0.12) continue;
          const ex = o.bx - o.ax, ez = o.bz - o.az, l2 = ex * ex + ez * ez || 1;
          const t = Math.max(0, Math.min(1, ((wx - o.ax) * ex + (wz - o.az) * ez) / l2));
          if (Math.hypot(wx - (o.ax + ex * t), wz - (o.az + ez * t)) < 0.3 + (o.hw || 0)) return true;
        }
        return false;
      };
      const grow = (u, y, th, maxLen, gen, phase) => {
        const path = [[u, y, th]];
        let s = 0, since = 0;
        while (s < maxLen) {
          th += (rnd() - 0.5) * 0.6 - th * 0.17;
          const nu = u + Math.sin(th) * STEP, ny = y + Math.cos(th) * STEP;
          if (nu < 0.04 || nu > len - 0.04 || ny > H - 0.02 || ny < y0) break;
          if (openAt(nu, ny + y0)) break;
          u = nu; y = ny; s += STEP; since += STEP;
          path.push([u, y, th]);
          if (gen < 3 && since > 0.35 && rnd() < 0.07 * (1 - gen * 0.22)) { since = 0; grow(u, y, th + (rnd() < 0.5 ? -1 : 1) * (0.55 + rnd() * 0.6), (maxLen - s) * (0.5 + rnd() * 0.25), gen + 1, rnd()); }
        }
        if (path.length < 3) return;
        // haste: faixa fina colada na parede
        const hwS = 0.011 * (1 - gen * 0.2);
        for (let i = 0; i + 1 < path.length && stems < maxStems; i++) {
          const a = path[i], b = path[i + 1];
          const ax = w.ax + ux * a[0] + nx * off * 0.7, az = w.az + uz * a[0] + nz * off * 0.7, bx = w.ax + ux * b[0] + nx * off * 0.7, bz = w.az + uz * b[0] + nz * off * 0.7;
          const ay = y0 + a[1], by = y0 + b[1];
          const tx = bx - ax, ty = by - ay, tz = bz - az, tl = Math.hypot(tx, ty, tz) || 1;
          // perpendicular no plano da parede: (ty * ux ..) → gira 90° dentro do plano (u, y)
          const px = -(ty / tl) * ux * hwS, py = (Math.hypot(tx, tz) / tl) * hwS, pz = -(ty / tl) * uz * hwS;
          const v0 = i / path.length, k = 1 - i / path.length;
          const q = [[ax - px, ay - py, az - pz], [ax + px, ay + py, az + pz], [bx - px, by - py, bz - pz], [bx + px, by + py, bz + pz]];
          const flex = 0.12 + 0.2 * (i / path.length);
          for (const [qi, uu, vv] of [[0, 0.56, 0], [1, 0.94, 0], [2, 0.56, 1], [1, 0.94, 0], [3, 0.94, 1], [2, 0.56, 1]]) put(q[qi][0], q[qi][1], q[qi][2], nx, 0, nz, uu, vv, phase, 1, flex, k + v0 * 0);
          stems++;
        }
        // folhas alternadas ao longo do caminho (as mais novas, no fim, menores)
        let acc = 0, sd = rnd() < 0.5 ? 1 : -1;
        for (let i = 1; i < path.length && leaves < maxLeaves; i++) {
          acc += STEP;
          if (acc < LEAF_EVERY * (0.7 + rnd() * 0.7)) continue;
          acc = 0; sd = -sd;
          const [pu, py2, pth] = path[i], prog = i / path.length;
          const size = (0.12 + rnd() * 0.07) * (1 - prog * 0.3) * (1 - gen * 0.12) * (0.85 + 0.3 * Math.min(1, py2 / 1.5));
          const ang = pth + sd * (0.65 + rnd() * 0.75);                          // direção da folha no plano (u, y): 0 = para cima
          const du = Math.sin(ang), dy = Math.cos(ang);
          // pé da folha junto à haste; ponta afastada ~size; largura ~0,9 size; ponta levanta 1–5 cm da parede
          const bu = pu + sd * 0.004, bY = y0 + py2;
          const tu = bu + du * size, tY = bY + dy * size;
          const wu = -dy * size * 0.46, wy = du * size * 0.46;                     // largura (perpendicular no plano)
          const ox = w.ax + ux * bu + nx * (off + 0.008 + rnd() * 0.012), oz = w.az + uz * bu + nz * (off + 0.008 + rnd() * 0.012);
          const lift = 0.02 + rnd() * 0.04;
          const tipx = w.ax + ux * tu + nx * (off + lift), tipz = w.az + uz * tu + nz * (off + lift);
          const mx = (ox + tipx) / 2, mz = (oz + tipz) / 2, mY = (bY + tY) / 2;
          // 4 cantos: pé (0), esquerda, ponta, direita — formado como 2 triângulos: (pé, esq, ponta), (pé, ponta, dir) com uv do atlas
          const L = [mx + ux * wu - 0 * nx, mY + wy, mz + uz * wu];
          const R = [mx - ux * wu, mY - wy, mz - uz * wu];
          const ph = rnd(), tn = rnd();
          // normal da folha: da parede, inclinada para o lado da ponta (a folha desce/sobe com o vento)
          const lnx = nx * 0.92 + ux * du * 0.25, lny = dy * 0.18 + 0.08, lnz = nz * 0.92 + uz * du * 0.25;
          const nl = Math.hypot(lnx, lny, lnz) || 1;
          const N0 = [lnx / nl, lny / nl, lnz / nl];
          const foot = [ox, bY, oz], tip = [tipx, tY, tipz];
          // uv: pé (0.25, 1), esquerda (0, 0.5), direita (0.5, 0.5), ponta (0.25, 0)  (folha desenhada com a ponta para o topo da imagem = v 0 → flipY: ver atlas)
          const V = [[foot, 0.25, 0.02, 0.0], [L, 0.0, 0.5, 0.5], [tip, 0.25, 0.98, 1.0], [R, 0.5, 0.5, 0.5]];
          for (const [ia, ib, ic] of [[0, 1, 2], [0, 2, 3]]) for (const idx of [ia, ib, ic]) { const [p, uu, vv, fl] = V[idx]; put(p[0], p[1], p[2], N0[0], N0[1], N0[2], uu, vv, ph, 0, fl, tn); }
          leaves++;
        }
        void phase;
      };
      for (let i = 0; i < nVine && leaves < maxLeaves; i++) {
        const c = clumps[(rnd() * clumps.length) | 0];
        const u = Math.max(0.1, Math.min(len - 0.1, c[0] + (rnd() - 0.5) * 2 * c[1]));
        if (openAt(u, y0 + 0.1)) continue;
        grow(u, 0.03, (rnd() - 0.5) * 0.4, Math.min(H * 0.96, 1.4 + rnd() * 2.8 + rnd() * rnd() * H * 0.8), 0, rnd());
        usedThis = true;
      }
    }
    void rnd0;
    if (usedThis) wallsUsed++;
  }
  return { pos: pos.slice(0, nv * 3), nor: nor.slice(0, nv * 3), uv: uv.slice(0, nv * 2), aux: aux.slice(0, nv * 4), leaves, stems, walls: wallsUsed, kScale };
}

export function ivyGeometry(d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute('aIvy', new THREE.BufferAttribute(d.aux, 4));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

// ---------------------------------------------------------------- atlas e material
let _atlas = null;
/** Atlas 256×128: folha de hera (3 lobos, nervuras) em tons claros (a cor vem do shader) + faixa de haste. */
function ivyAtlas() {
  if (_atlas) return _atlas;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  // folha: pé em (64, 124), ponta em (64, 4); 3 lobos
  const leaf = (cx, cy, s) => {
    g.beginPath();
    g.moveTo(cx, cy + s * 0.46);
    g.bezierCurveTo(cx - s * 0.3, cy + s * 0.42, cx - s * 0.5, cy + s * 0.2, cx - s * 0.46, cy + s * 0.05);          // base coração, lado esq.
    g.bezierCurveTo(cx - s * 0.5, cy - s * 0.08, cx - s * 0.42, cy - s * 0.12, cx - s * 0.2, cy - s * 0.04);         // lobo esq.
    g.bezierCurveTo(cx - s * 0.28, cy - s * 0.2, cx - s * 0.14, cy - s * 0.32, cx, cy - s * 0.5);                    // ponta
    g.bezierCurveTo(cx + s * 0.14, cy - s * 0.32, cx + s * 0.28, cy - s * 0.2, cx + s * 0.2, cy - s * 0.04);
    g.bezierCurveTo(cx + s * 0.42, cy - s * 0.12, cx + s * 0.5, cy - s * 0.08, cx + s * 0.46, cy + s * 0.05);        // lobo dir.
    g.bezierCurveTo(cx + s * 0.5, cy + s * 0.2, cx + s * 0.3, cy + s * 0.42, cx, cy + s * 0.46);
    g.closePath();
  };
  const grad = g.createLinearGradient(0, 0, 0, 128); grad.addColorStop(0, '#f0f4e8'); grad.addColorStop(1, '#a9b89c');
  g.fillStyle = grad; leaf(64, 64, 124); g.fill();
  g.strokeStyle = 'rgba(70,95,60,0.85)'; g.lineWidth = 2.4; g.lineCap = 'round';
  const vein = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  vein(64, 121, 64, 8); g.lineWidth = 1.7; vein(64, 98, 26, 70); vein(64, 98, 102, 70); vein(64, 66, 40, 38); vein(64, 66, 88, 38);
  g.lineWidth = 1.2; vein(64, 82, 44, 92); vein(64, 82, 84, 92);
  // haste: faixa lisa clara
  g.fillStyle = '#d8d0c0'; g.fillRect(143, 0, 98, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMips = true;
  t.userData.shared = true;
  _atlas = t;
  return t;
}

const IVY_VERT = /* glsl */`
attribute vec4 aIvy;   // x fase, y 0 folha / 1 haste, z flexibilidade (0 junto à parede … 1 ponta livre), w tom
varying vec4 vIvy; varying float vSheen; varying vec3 vWp;
${WIND_GLSL}
${WAVE_GLSL}
`;
const IVY_MAIN = /* glsl */`
vec3 transformed = vec3(position);
{
  vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 wnd = vttWindAt(wp.xz);
  float Lw = length(wnd.xy);
  vec2 wd = Lw > 1e-4 ? wnd.xy / Lw : vec2(0.8, 0.3);
  float gg = vttGust(wp.xz, wnd.xy, wnd.z);
  vec2 wv = vttWaves(wp.xz, wd, aIvy.x);
  vec3 wN = normalize(normal);
  vec3 wT = normalize(cross(vec3(0.0, 1.0, 0.0), wN));
  float amp = Lw * VTT_SWAY * gg * (0.4 + 0.9 * wv.x) * 0.045 * aIvy.z;
  float fl = sin(uWindTime * 4.4 + aIvy.x * 12.566 + wp.y * 2.1) * 0.013 * (0.3 + min(Lw, 2.5)) * aIvy.z;
  float along = dot(wd, vec2(wT.x, wT.z)) * amp;
  transformed += wT * along + wN * (abs(fl) + amp * 0.4) + vec3(0.0, -abs(along) * 0.25, 0.0);
  vIvy = aIvy; vWp = wp;
  vSheen = wv.y * min(1.0, Lw * 0.7);
}
`;
const IVY_COLOR = /* glsl */`
{
  float k = vIvy.w;
  if (vIvy.y > 0.5) {
    diffuseColor.rgb *= vec3(0.2, 0.13, 0.075) * (0.8 + 0.4 * k);
  } else {
    vec3 cd = vec3(0.045, 0.14, 0.04), cl = vec3(0.16, 0.36, 0.07), cy = vec3(0.3, 0.36, 0.07);
    vec3 t = mix(cd, cl, smoothstep(0.0, 1.0, k));
    t = mix(t, cy, smoothstep(0.82, 1.0, fract(k * 7.31)) * 0.4);
    t *= mix(0.62, 1.15, vIvy.z);                                     // pé da folha mais escuro (sombra própria), ponta clara
    diffuseColor.rgb *= t * 1.25;
  }
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.97), uNatSnow * 0.55 * smoothstep(0.2, 0.9, vIvy.z));
  diffuseColor.rgb *= 1.0 - uNatWet * 0.22;
}
`;

let _mat = null;
/** Material único da hera (MeshLambert + atlas com alfa): um programa compartilhado por todas as cenas. */
export function makeIvyMaterial() {
  if (_mat) return _mat;
  const m = new THREE.MeshLambertMaterial({ map: ivyAtlas(), alphaTest: 0.45, side: THREE.DoubleSide });
  m.userData.noWeather = true; m.userData.shared = true; m.userData.ivy = true;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, WIND_U, NATURE_U, { uSunDir: GRASS_SHARED.uSunDir, uSunColor: GRASS_SHARED.uSunColor });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + IVY_VERT)
      .replace('#include <begin_vertex>', IVY_MAIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNatSnow; uniform float uNatWet; uniform vec3 uSunDir; uniform vec3 uSunColor;
        varying vec4 vIvy; varying float vSheen; varying vec3 vWp;`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + IVY_COLOR)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 Vd = normalize(vViewPosition);
          vec3 L = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          float bk = pow(max(dot(-Vd, L), 0.0), 3.0);
          // translucidez solar nas folhas + brilho que percorre a crista da onda de vento
          totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0, 0.85, 0.4), 0.4) * uSunColor * (0.03 + 0.28 * bk) * (1.0 - vIvy.y) * 0.25;
          totalEmissiveRadiance += vec3(1.0, 0.96, 0.7) * uSunColor * vSheen * (0.06 + 0.3 * bk) * (1.0 - vIvy.y) * 0.3; }`);
    patchToonShader(sh, m);
  };
  m.customProgramCacheKey = () => 'vtt-ivy-1';
  _mat = m;
  return m;
}
