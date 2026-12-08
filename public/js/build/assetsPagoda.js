// V8 (J-A) — telhado kawara curvo e pagode de verdade (3 a 5 andares). Sem registro próprio: assetsAsia.js redireciona
// def('pagoda') para buildPagoda; assetsJpTerrain.js (castelo) e assetsSnow.js (capas de neve) reaproveitam o perfil do telhado.
//
// Telhado: quatro águas (hip) onde cada água é uma malha paramétrica (t = distância até o beiral / meia largura menor, s = lateral):
// perfil côncavo (sori), ponta do beiral arrebitada (tip), cantos que sobem (up) e UV em telhas de 1,5 m para a textura roof-kawara.
// Geometria só de posição/cor/UV/normais (BufferGeometry indexada), fundida por pagode: 1 malha de telha, 1 de madeira, 1 de metal.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import { PI, geo, mat, vcol, M, grp, colored } from './kit3d.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const VERM_LACQUER = '#b2281f';
const STONE = '#9a968c', DARKW = '#3a2416';
export const PROF = { tip: 0.17, up: 0.36 }; // ponta arrebitada e subida dos cantos do beiral (m)

// ------------------------------------------------------------------ buffer de malha
/** Acumula vértices (posição, UV, cor) e triângulos orientados por uma direção de referência da normal. */
export class Buf {
  constructor() { this.p = []; this.uv = []; this.c = []; this.i = []; }
  v(x, y, z, u = 0, w = 0, col = [1, 1, 1]) { this.p.push(x, y, z); this.uv.push(u, w); this.c.push(col[0], col[1], col[2]); return this.p.length / 3 - 1; }
  /** Triângulo a,b,c com a normal virada para `dir` ([x,y,z]); degenerados (área ~0) são descartados. */
  tri(a, b, c, dir) {
    const P = this.p, ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
    const ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az, vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-12) return;
    if (nx * dir[0] + ny * dir[1] + nz * dir[2] < 0) this.i.push(a, c, b); else this.i.push(a, b, c);
  }
  quad(a, b, c, d, dir) { this.tri(a, b, c, dir); this.tri(a, c, d, dir); }
  /** BufferGeometry indexada com normais calculadas (suave dentro de cada malha, vincos entre águas). */
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

// ------------------------------------------------------------------ perfil do telhado
/**
 * Altura do telhado em (x, z) (coordenadas locais, centro em 0). a >= b = meias larguras do beiral. H = subida até a cumeeira.
 * tip = ponta arrebitada do beiral; up = subida extra nos cantos; y0 = altura do beiral.
 */
export function roofHeight(o) {
  const { a, b, H, y0 = 0, tip = 0.14, up = 0.28, q = 2.2 } = o;
  return (x, z) => {
    const t = clamp(Math.min(a - Math.abs(x), b - Math.abs(z)) / b, 0, 1);
    return y0 + H * (0.3 * t + 0.7 * Math.pow(t, q)) + tip * Math.pow(1 - t, 7) + up * Math.pow(Math.abs(x) / a, 3) * Math.pow(Math.abs(z) / b, 3);
  };
}
/** Pontos de uma quina (sx, sz = ±1) do canto do beiral até a ponta da cumeeira: [[x,y,z]…]. */
export function hipPath(o, sx, sz, n = 7) {
  const { a, b } = o, f = roofHeight(o), out = [];
  for (let k = 0; k <= n; k++) { const t = k / n, x = sx * (a - t * b), z = sz * b * (1 - t); out.push([x, f(x, z), z]); }
  return out;
}
const TS = [0, 0.05, 0.12, 0.22, 0.36, 0.55, 0.78, 1];
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Ruído suave 0..1 (para a espessura da neve). */
export function smoothNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return (a + (b - a) * ux) * (1 - uz) + (c + (d - c) * ux) * uz;
}

/**
 * Escreve as 4 águas do telhado em `buf` (superfície de telha). Opções: a, b, H, y0, tip, up (perfil), cx/cz (deslocamento),
 * segLat (m por segmento lateral), color (cor de vértice), lift(x,z,t) (elevação extra — capa de neve),
 * skirt { h, colorA, colorB } (testa do beiral: faixa vertical com cores alternadas = ponta dos caibros),
 * soffit { ia, ib, yIn, colorA, colorB } (forro de baixo do beiral, ligado à parede interna ia × ib).
 */
export function roofFacets(buf, o) {
  const { a, b, cx = 0, cz = 0, segLat = 0.32, uvk = 1 / 1.5, color = [1, 1, 1], lift = null, skirt = null, soffit = null } = o;
  const hf = roofHeight(o);
  const Y = (x, z, t) => hf(x, z) + (lift ? lift(x, z, t) : 0);
  const nt = TS.length - 1;
  for (let f = 0; f < 4; f++) {
    const alongX = f % 2 === 0, Lh = alongX ? a : b;
    const ns = clamp(Math.ceil(2 * Lh / segLat), 4, 44);
    const P = (t, s) => {
      switch (f) {
        case 0: return [s * (a - t * b), b * (1 - t)];
        case 1: return [a - t * b, -s * b * (1 - t)];
        case 2: return [-s * (a - t * b), -b * (1 - t)];
        default: return [-(a - t * b), s * b * (1 - t)];
      }
    };
    const dv = [0];
    for (let j = 1; j <= nt; j++) {
      const p0 = P(TS[j - 1], 0), p1 = P(TS[j], 0);
      dv.push(dv[j - 1] + Math.hypot(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), Y(p1[0], p1[1], TS[j]) - Y(p0[0], p0[1], TS[j - 1])));
    }
    if (!o.skirtOnly) {
      const idx = [];
      for (let j = 0; j <= nt; j++) {
        const row = [];
        for (let i = 0; i <= ns; i++) {
          const s = -1 + 2 * i / ns, [x, z] = P(TS[j], s);
          row.push(buf.v(cx + x, Y(x, z, TS[j]), cz + z, (alongX ? x : z) * uvk + f * 0.37, dv[j] * uvk, color));
        }
        idx.push(row);
      }
      for (let j = 0; j < nt; j++) for (let i = 0; i < ns; i++) buf.quad(idx[j][i], idx[j][i + 1], idx[j + 1][i + 1], idx[j + 1][i], [0, 1, 0]);
    }
    if (!skirt && !soffit) continue;
    const out = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]][f];
    for (let i = 0; i < ns; i++) {
      const s0 = -1 + 2 * i / ns, s1 = -1 + 2 * (i + 1) / ns, [x0, z0] = P(0, s0), [x1, z1] = P(0, s1);
      const y0t = Y(x0, z0, 0), y1t = Y(x1, z1, 0), alt = (i + f) % 2;
      if (skirt) {
        const c = alt ? skirt.colorA : skirt.colorB;
        const q0 = buf.v(cx + x0, y0t, cz + z0, 0, 0, c), q1 = buf.v(cx + x1, y1t, cz + z1, 0, 0, c), q2 = buf.v(cx + x1, y1t - skirt.h, cz + z1, 0, 0, c), q3 = buf.v(cx + x0, y0t - skirt.h, cz + z0, 0, 0, c);
        buf.quad(q0, q1, q2, q3, out);
      }
      if (soffit) {
        const c = alt ? soffit.colorA : soffit.colorB, kx = soffit.ia / a, kz = soffit.ib / b, yb0 = y0t - (skirt ? skirt.h : 0), yb1 = y1t - (skirt ? skirt.h : 0);
        const q0 = buf.v(cx + x0, yb0, cz + z0, 0, 0, c), q1 = buf.v(cx + x1, yb1, cz + z1, 0, 0, c), q2 = buf.v(cx + x1 * kx, soffit.yIn, cz + z1 * kz, 0, 0, c), q3 = buf.v(cx + x0 * kx, soffit.yIn, cz + z0 * kz, 0, 0, c);
        buf.quad(q0, q1, q2, q3, [0, -1, 0]);
      }
    }
  }
  return buf;
}

// ------------------------------------------------------------------ materiais
/** Telha kawara (textura PBR em cache de engine/proceduralTextures.js) com cor de vértice (testa do beiral escura). */
export const kawaraMat = () => mat('jp-kawara', () => { const m = surfaceMaterial('roof-kawara', { repeat: [1, 1] }); m.vertexColors = true; return m; });
/** Neve acumulada: roughness 0.85, brilho fraco (microbrilho pela textura/normal da neve). */
export const snowMat = () => mat('jp-snow', () => { const m = surfaceMaterial('snow', { repeat: [1, 1] }); m.roughness = 0.85; m.color.set('#f4f8fc'); return m; });

// ------------------------------------------------------------------ pagode
const CEDAR = '#b3825a', CEDAR_D = '#8c6140', PLASTER = '#e9dfc8', DOOR = '#4a2218', BEAM = '#7d1f19', BRONZE = '#b08d3a';
const RAFA = [0.17, 0.12, 0.09], RAFB = [0.26, 0.19, 0.13]; // pontas de caibro alternadas na testa do beiral (malha de madeira, cor de vértice)

/** Especificação dos andares: [{ yb, hb, bw, ov, a, H, ye }] de baixo para cima. */
export function pagodaSpec(n) {
  const k = 0.56 / Math.max(1, n - 1), tiers = [];
  let yb = 0.6;
  for (let i = 0; i < n; i++) {
    const bw = 1.30 - k * i, ov = 1.15 - k * 0.64 * i, hb = 1.62 - 0.05 * i, H = 1.05 - 0.04 * i, ye = yb + hb + 0.3;
    tiers.push({ yb, hb, bw, ov, a: bw + ov, H, ye });
    yb = ye + 0.28;
  }
  return tiers;
}

/** Caixa em coordenadas de face (lx ao longo da face, lz para fora) girada por φ. */
const fb = (k, phi, w, h, d, col, lx, y0, lz, skip = null) => k.box(w, h, d, col, lx * Math.cos(phi) + lz * Math.sin(phi), y0, -lx * Math.sin(phi) + lz * Math.cos(phi), phi, 0, 0, skip);

function pagodaBodyFill(spec, o) {
  return (add, k) => {
    const top = spec[spec.length - 1];
    // base de pedra (kidan) em dois degraus + escada na frente
    const bw0 = spec[0].bw;
    k.box(2 * bw0 + 1.5, 0.3, 2 * bw0 + 1.5, STONE, 0, 0, 0);
    k.box(2 * bw0 + 1.0, 0.3, 2 * bw0 + 1.0, '#8e8a80', 0, 0.3, 0);
    for (let s = 0; s < 3; s++) k.box(1.5, (s + 1) * 0.2, 0.34, '#a29e94', 0, 0, bw0 + 0.75 + (2 - s) * 0.34 - 0.17);
    spec.forEach((T, i) => {
      const { yb, hb, bw, ov, ye } = T;
      // piso/varanda e guarda-corpo de madeira (kōran)
      const rv = bw + 0.4;
      k.box(2 * rv + 0.1, 0.1, 2 * rv + 0.1, CEDAR_D, 0, yb - 0.1, 0, 0, 0, 0, [3]);
      for (let ph = 0; ph < 4; ph++) {
        const phi = ph * PI / 2, n = Math.max(3, Math.round(2 * rv / 0.5));
        for (let q = 0; q <= n; q++) { const lx = -rv + 2 * rv * q / n; if (q === n) continue; fb(k, phi, 0.055, 0.72, 0.055, VERM_LACQUER, lx, yb, rv, [3]); }
        fb(k, phi, 2 * rv + 0.06, 0.07, 0.08, VERM_LACQUER, 0, yb + 0.72, rv);
        fb(k, phi, 2 * rv, 0.04, 0.05, '#8a2018', 0, yb + 0.38, rv);
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { k.cyl(0.05, 0.05, 0.84, VERM_LACQUER, sx * rv, yb, sz * rv, 6); k.sph(0.07, BRONZE, sx * rv, yb + 0.9, sz * rv, 1, 1.25, 1, 6, 5); } // giboshi
      // pilares (4 por face; os de canto compartilhados) e vigas nuki
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(0.1, 0.1, hb, VERM_LACQUER, sx * bw, yb, sz * bw, 8);
      for (let ph = 0; ph < 4; ph++) {
        const phi = ph * PI / 2;
        for (const lx of [-bw / 3, bw / 3]) { const lz = bw; k.cyl(0.085, 0.085, hb, VERM_LACQUER, lx * Math.cos(phi) + lz * Math.sin(phi), yb, -lx * Math.sin(phi) + lz * Math.cos(phi), 8); }
        // vãos: laterais em cedro; centro = porta (térreo) ou janela de papel (andares)
        for (const sd of [-1, 1]) fb(k, phi, 2 * bw / 3 - 0.16, hb - 0.4, 0.07, i % 2 ? CEDAR : '#a87650', sd * (2 * bw / 3), yb + 0.14, bw - 0.02);
        if (i === 0) {
          for (const sd of [-1, 1]) fb(k, phi, bw / 3 - 0.06, hb - 0.34, 0.07, DOOR, sd * bw / 6, yb + 0.12, bw - 0.02);
          for (let q = 1; q < 4; q++) fb(k, phi, 0.025, hb - 0.34, 0.09, '#1f0f0a', -bw / 3 + q * (2 * bw / 3) / 4, yb + 0.12, bw);
        } else {
          fb(k, phi, 2 * bw / 3 - 0.16, hb - 0.55, 0.06, '#f0e3b8', 0, yb + 0.28, bw - 0.03); // shoji
          for (let q = 0; q <= 4; q++) fb(k, phi, 0.025, hb - 0.55, 0.075, DARKW, -(bw / 3 - 0.08) + q * (2 * bw / 3 - 0.16) / 4, yb + 0.28, bw - 0.01);
          for (let q = 0; q <= 2; q++) fb(k, phi, 2 * bw / 3 - 0.14, 0.025, 0.075, DARKW, 0, yb + 0.28 + q * (hb - 0.55) / 2, bw - 0.01);
        }
        fb(k, phi, 2 * bw + 0.2, 0.09, 0.1, BEAM, 0, yb + hb * 0.2, bw + 0.02);        // nuki baixa
        fb(k, phi, 2 * bw + 0.24, 0.12, 0.13, BEAM, 0, yb + hb - 0.14, bw + 0.03);     // viga superior (nageshi)
      }
      // mísulas em camadas sob o beiral (tokyō): 3 braços que avançam e sobem, cada um mais curto/fino que o de baixo
      const y1 = yb + hb, reach = [0.45, 0.74, 0.94], wd = [0.2, 0.16, 0.13], ht = [0.1, 0.09, 0.08];
      for (let ph = 0; ph < 4; ph++) {
        const phi = ph * PI / 2;
        for (let L = 0; L < 3; L++) { const r = reach[L] * ov; fb(k, phi, wd[L], ht[L], r, '#6b3b22', 0, y1 + L * 0.1, bw + r / 2 - 0.02); }
        fb(k, phi, 0.24, 0.1, 0.2, DARKW, 0, y1 + 0.3 - 0.02, bw + reach[2] * ov - 0.08);
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const phi = Math.atan2(sx, sz);
        for (let L = 0; L < 3; L++) { const r = reach[L] * ov * 1.38; k.box(wd[L] + 0.04, ht[L], r, '#6b3b22', sx * bw + Math.sin(phi) * (r / 2 - 0.02), y1 + L * 0.1, sz * bw + Math.cos(phi) * (r / 2 - 0.02), phi); }
      }
      // sino de vento (fūrei) em cada canto do beiral
      const rf = roofHeight({ a: T.a, b: T.a, H: T.H, y0: ye, ...PROF });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = sx * (T.a - 0.1), z = sz * (T.a - 0.1), y = rf(x, z) - 0.16; k.cyl(0.006, 0.006, 0.12, BRONZE, x, y - 0.12, z, 4); k.cone(0.06, 0.1, BRONZE, x, y - 0.22, z, 8); }
      // cumeeiras das quinas (munagawara) e ornamento de ponta (onigawara)
      const sp = { a: T.a, b: T.a, H: T.H, y0: ye, ...PROF };
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const pts = hipPath(sp, sx, sz, 6);
        for (let q = 1; q < pts.length; q++) k.rod([pts[q - 1][0], pts[q - 1][1] + 0.05, pts[q - 1][2]], [pts[q][0], pts[q][1] + 0.05, pts[q][2]], 0.07, '#26282c', 5);
        const e = pts[0], ang = Math.atan2(sx, sz);
        k.cone(0.1, 0.26, '#26282c', e[0] - Math.sin(ang) * 0.02, e[1] + 0.02, e[2] - Math.cos(ang) * 0.02, 6);
      }
    });
    // pináculo (sōrin): base, tigela, 9 anéis, chama d'água e joias
    const yt = top.ye + roofHeight({ a: top.a, b: top.a, H: top.H, y0: 0 })(0, 0);
    k.box(0.46, 0.22, 0.46, DARKW, 0, yt - 0.05, 0);
    k.lathe([[0.0, 0], [0.22, 0], [0.36, 0.12], [0.3, 0.2], [0.1, 0.24], [0, 0.24]], BRONZE, 0, yt + 0.17, 0, 14);
    k.cyl(0.05, 0.06, 3.0, BRONZE, 0, yt + 0.38, 0, 8);
    for (let r = 0; r < 9; r++) k.lathe([[0.04, 0], [0.26 - r * 0.014, 0], [0.26 - r * 0.014, 0.035], [0.04, 0.035]], BRONZE, 0, yt + 0.85 + r * 0.19, 0, 14);
    k.lathe([[0.0, 0], [0.16, 0.04], [0.19, 0.16], [0.11, 0.3], [0.03, 0.46], [0, 0.52]], BRONZE, 0, yt + 2.75, 0, 12);
    k.sph(0.07, '#d9b24a', 0, yt + 3.36, 0, 1, 1.3, 1, 8, 6);
  };
}

/** Constrói o pagode. p: { floors (3–5, padrão 5), snow (capa de neve), seed }. */
export function buildPagoda(p = {}) {
  const g = grp();
  const n = clamp(Math.round(+p.floors || 5), 3, 5), snow = !!p.snow, key = `${n}|${(p.seed | 0) % 7}`;
  const spec = pagodaSpec(n);
  const body = geo('pgbody' + key, () => {
    const A = colored('pagoda' + key, pagodaBodyFill(spec, p));
    const T = new Buf();
    // testa e forro de cada beiral (faixa vertical e underside com cores alternadas = ponta dos caibros)
    spec.forEach(t => roofFacets(T, { ...t, y0: t.ye, a: t.a, b: t.a, ...PROF, segLat: 0.3, skirtOnly: true, skirt: { h: 0.17, colorA: RAFA, colorB: RAFB }, soffit: { ia: t.bw + 0.1, ib: t.bw + 0.1, yIn: t.yb + t.hb + 0.04, colorA: [0.2, 0.14, 0.1], colorB: [0.31, 0.22, 0.15] } }));
    return mergeGeometries([A, T.geometry().toNonIndexed()], false);
  });
  M(g, body, vcol(0.8, 0));
  const roofs = geo('pgroof' + key, () => {
    const B = new Buf();
    spec.forEach(t => roofFacets(B, { ...t, y0: t.ye, a: t.a, b: t.a, ...PROF }));
    return B.geometry();
  });
  M(g, roofs, kawaraMat());
  if (snow) {
    const caps = geo('pgsnow' + key, () => {
      const B = new Buf();
      spec.forEach(t => roofFacets(B, { ...t, y0: t.ye, a: t.a, b: t.a, ...PROF, segLat: 0.38, lift: (x, z, tt) => 0.07 + 0.07 * smoothNoise(x * 1.7 + 3, z * 1.7) + 0.05 * (1 - tt), skirt: { h: 0.12, colorA: [1, 1, 1], colorB: [1, 1, 1] } }));
      return B.geometry();
    });
    M(g, caps, snowMat()).castShadow = false;
  }
  return g;
}
