// V8 (D1, 5.1c) — ASSETS ESTRUTURAIS da masmorra modular: abóbada de berço do corredor, abóbada abatida das câmaras com
// nervuras (arcos salientes a cada 4 m), pilares grossos com capitel, "vestuário" por zona (piso desnivelado, canaletas de
// drenagem com grelha de ferro, musgo na base das paredes, teias, poças reflexivas) e fachos de luz fria de grades no teto.
// Tudo é geometria procedural FUNDIDA (uma malha por material), com cor por vértice + textura de pedra em cache (kit3d),
// materiais compartilhados e nada de caixa placeholder. Os móveis/objetos soltos estão em build/dungeonProps.js.
// Os nomes das abóbadas trazem "(teto)": actions/climb.js (ceilingAt) trata isso como teto sólido e ninguém escala para fora.
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { surfaceMaterial, surfaceInfo } from '../engine/proceduralTextures.js';
import { registerFootprints } from '../engine/generators.js';
import { geo, mat, ctex, rng } from './kit3d.js';

export const PI = Math.PI;
const COL = new Map();
const rgb = c => { let v = COL.get(c); if (!v) { const t = new THREE.Color(c); v = [t.r, t.g, t.b]; COL.set(c, v); } return v; };
const mix = (a, b, k) => { const A = rgb(a), B = rgb(b); const t = new THREE.Color(A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k); return '#' + t.getHexString(); };
export { mix as mixColor };

// ------------------------------------------------------------------ construtor de geometria (UV planar em metros, cor por vértice)
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
export class G {
  constructor(sc = 2) { this.P = []; this.N = []; this.U = []; this.C = []; this.sc = sc; }
  /** vértice com normal (já normalizada) e UV planar escolhida pelo eixo dominante da normal */
  vtx(p, n, c, uv = null) {
    this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.C.push(c[0], c[1], c[2]);
    if (uv) this.U.push(uv[0], uv[1]);
    else {
      const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
      if (ay >= ax && ay >= az) this.U.push(p[0] / this.sc, p[2] / this.sc); else if (ax >= az) this.U.push(p[2] / this.sc, p[1] / this.sc); else this.U.push(p[0] / this.sc, p[1] / this.sc);
    }
  }
  /** triângulo plano; `hint` = direção para onde a face deve olhar (inverte o enrolamento se preciso) */
  tri(a, b, c, col, hint = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { [b, c] = [c, b]; nx = -nx; ny = -ny; nz = -nz; }
    const n = [nx, ny, nz], k = rgb(col);
    this.vtx(a, n, k); this.vtx(b, n, k); this.vtx(c, n, k);
  }
  /** triângulo com normais por vértice (suaves); o enrolamento é corrigido para combinar com as normais dadas */
  triN(a, b, c, na, nb, nc, col, uva = null, uvb = null, uvc = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * (na[0] + nb[0] + nc[0]) + ny * (na[1] + nb[1] + nc[1]) + nz * (na[2] + nb[2] + nc[2]) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; [uvb, uvc] = [uvc, uvb]; }
    this.vtx(a, na, col, uva); this.vtx(b, nb, col, uvb); this.vtx(c, nc, col, uvc);
  }
  quad(a, b, c, d, col, hint = null) { this.tri(a, b, c, col, hint); this.tri(a, c, d, col, hint); }
  /** caixa (rotações em Euler XYZ), faces em `skip` (0 +x, 1 −x, 2 +y, 3 −y, 4 +z, 5 −z) ficam de fora */
  box(cx, cy, cz, sx, sy, sz, col, { rx = 0, ry = 0, rz = 0, skip = null } = {}) {
    _m.compose(_v.set(cx, cy, cz), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(1, 1, 1));
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const T = (x, y, z) => { _v.set(x, y, z).applyMatrix4(_m); return [_v.x, _v.y, _v.z]; };
    const c = [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz], [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]].map(p => T(...p));
    _nm.getNormalMatrix(_m);
    const F = [[[1, 2, 6, 5], [1, 0, 0]], [[0, 4, 7, 3], [-1, 0, 0]], [[3, 7, 6, 2], [0, 1, 0]], [[0, 1, 5, 4], [0, -1, 0]], [[4, 5, 6, 7], [0, 0, 1]], [[0, 3, 2, 1], [0, 0, -1]]];
    F.forEach(([ix, nrm], i) => { if (skip && skip.includes(i)) return; _n.set(...nrm).applyMatrix3(_nm).normalize(); this.quad(c[ix[0]], c[ix[1]], c[ix[2]], c[ix[3]], col, [_n.x, _n.y, _n.z]); });
  }
  /** copia uma BufferGeometry do three (esfera, cilindro, toro, tubo…) com cor, posição, rotação e escala; UV planar */
  add(g, col, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx, jit = 0) {
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    _nm.getNormalMatrix(_m);
    const pos = g.attributes.position, nor = g.attributes.normal, idx = g.index;
    const n = idx ? idx.count : pos.count, k = rgb(col);
    for (let i = 0; i < n; i++) {
      const j = idx ? idx.getX(i) : i;
      _v.fromBufferAttribute(pos, j).applyMatrix4(_m);
      _n.fromBufferAttribute(nor, j).applyMatrix3(_nm).normalize();
      const f = jit ? 1 + (((Math.sin(j * 12.9898 + x * 78.233 + z * 37.719) * 43758.5453) % 1) - 0.5) * jit : 1;
      this.vtx([_v.x, _v.y, _v.z], [_n.x, _n.y, _n.z], [k[0] * f, k[1] * f, k[2] * f]);
    }
  }
  /** sólido de revolução (perfil [r, y]) em torno de Y; segs lados; fica de fora para `hint` = 1, por dentro = −1 */
  lathe(pts, segs, col, x = 0, y = 0, z = 0, side = 1, sx = 1, sz = 1) {
    const k = rgb(col);
    const ring = (i, j) => { const a = j / segs * PI * 2; return [x + Math.cos(a) * pts[i][0] * sx, y + pts[i][1], z + Math.sin(a) * pts[i][0] * sz]; };
    for (let i = 0; i < pts.length - 1; i++) {
      const dr = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1];
      const nl = Math.hypot(dr, dy) || 1, nr = dy / nl, ny = -dr / nl; // normal do perfil (para fora)
      for (let j = 0; j < segs; j++) {
        const a0 = j / segs * PI * 2, a1 = (j + 1) / segs * PI * 2;
        const A = ring(i, j), B = ring(i, j + 1), C = ring(i + 1, j + 1), D = ring(i + 1, j);
        const n0 = [Math.cos(a0) * nr * side, ny * side, Math.sin(a0) * nr * side], n1 = [Math.cos(a1) * nr * side, ny * side, Math.sin(a1) * nr * side];
        this.triN(A, B, C, n0, n1, n1, k); this.triN(A, C, D, n0, n1, n0, k);
      }
    }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.U, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    return g;
  }
}
/** Geometria em cache: make(g) preenche um G e devolve; chave inclui todos os parâmetros. */
export const gcache = (key, sc, make) => geo('dng:' + key, () => { const g = new G(sc); make(g); return g.build(); });

// ------------------------------------------------------------------ materiais compartilhados
export const texV = id => mat('dngv:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
/** pedra voltada para dentro do vão: lado só da frente (de cima o teto some)
 *  V9 (5.10): params.mat = 'stone-wet' nos mapas novos; sem ele (mapas salvos) continua a 'stone' de sempre (mesma escala). */
export const stoneIn = surf => texV(surf === 'stone-wet' ? 'stone-wet' : 'stone');
export const plainV = (rough = 0.8, metal = 0) => mat(`dngp${rough},${metal}`, () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal }));
export const glowMat = (color, k = 2.2) => mat(`dngg${color},${k}`, () => new THREE.MeshStandardMaterial({ color: '#0c0c0c', emissive: new THREE.Color(color), emissiveIntensity: k, roughness: 0.6 }));
const scaleOf = id => surfaceInfo(id)?.scale || 2;
const STONES = ['#8f8b84', '#837f78', '#9a968e', '#77736c'];

// ------------------------------------------------------------------ abóbada de berço do corredor (3 × 3,5 × módulos de 4 m)
const NT = 14;
/**
 * Casca em meia-elipse (z = r·cosθ, y = mola + subida·sinθ) ao longo de X, voltada para dentro (de cima é invisível).
 * Nervuras (arcos salientes) a cada `step` m — também nas pontas — com pilastras até o chão, mísulas e fecho de pedra.
 */
export function buildVaultCorridor(p) {
  const len = Math.max(2, p.len || 8), w = p.w || 3, spring = p.spring ?? 2.0, crown = p.crown ?? 3.5, step = p.step || 4, r = w / 2, rise = crown - spring;
  const key = `vc${len},${w},${spring},${crown},${step}`;
  const shell = gcache(key + 's', scaleOf('stone'), g => {
    const col = '#8a867f';
    const NX = Math.max(1, Math.round(len / 2));
    const P = (th, x) => [x, spring + rise * Math.sin(th), r * Math.cos(th)];
    const N = th => { const nx = 0, ny = -Math.sin(th) / rise, nz = -Math.cos(th) / r, l = Math.hypot(ny, nz) || 1; return [nx, ny / l, nz / l]; };
    const k = rgb(col);
    for (let xi = 0; xi < NX; xi++) {
      const x0 = -len / 2 + xi * len / NX, x1 = -len / 2 + (xi + 1) * len / NX;
      for (let ti = 0; ti < NT; ti++) {
        const t0 = ti / NT * PI, t1 = (ti + 1) / NT * PI;
        const a = P(t0, x0), b = P(t0, x1), c = P(t1, x1), d = P(t1, x0), n0 = N(t0), n1 = N(t1);
        const su = t => (t * r) / g.sc; // comprimento de arco aproximado
        const uv = (pt, th) => [pt[0] / g.sc, su(th)];
        g.triN(a, c, b, n0, n1, n0, k, uv(a, t0), uv(c, t1), uv(b, t0));
        g.triN(a, d, c, n0, n1, n1, k, uv(a, t0), uv(d, t1), uv(c, t1));
      }
    }
  });
  const ribs = gcache(key + 'r', scaleOf('stone'), g => {
    const R = rng(7);
    const nRib = Math.floor(len / step + 1e-6);
    for (let i = 0; i <= nRib; i++) {
      const x = -len / 2 + i * step;
      const ri = r - 0.32, wd = 0.46, col = STONES[Math.floor(R() * 4)], dark = mix(col, '#4a4741', 0.35);
      const PI_ = (th, rr, xx) => [xx, spring + (rr / r) * rise * Math.sin(th), rr * Math.cos(th)];
      for (let ti = 0; ti < NT; ti++) {
        const t0 = ti / NT * PI, t1 = (ti + 1) / NT * PI;
        const cc = ti % 2 ? mix(col, '#6c6962', 0.3) : col;
        // face interna (intradorso), voltada para o centro do arco
        g.quad(PI_(t0, ri, x - wd / 2), PI_(t0, ri, x + wd / 2), PI_(t1, ri, x + wd / 2), PI_(t1, ri, x - wd / 2), cc, [0, -Math.sin((t0 + t1) / 2), -Math.cos((t0 + t1) / 2)]);
        // laterais (±x)
        for (const sx of [-1, 1]) g.quad(PI_(t0, ri, x + sx * wd / 2), PI_(t0, r, x + sx * wd / 2), PI_(t1, r, x + sx * wd / 2), PI_(t1, ri, x + sx * wd / 2), dark, [sx, 0, 0]);
      }
      // pilastras da parede até a mola + mísula (assento do arco)
      for (const sz of [-1, 1]) {
        g.box(x, spring / 2, sz * (r - 0.15), wd, spring, 0.3, col);
        g.box(x, spring + 0.08, sz * (r - 0.2), wd + 0.16, 0.16, 0.42, dark);
        g.box(x, 0.12, sz * (r - 0.2), wd + 0.12, 0.24, 0.4, dark); // base da pilastra
      }
      // fecho de pedra (pedra-chave) no topo
      g.box(x, crown - 0.2, 0, wd + 0.1, 0.4, 0.34, mix(col, '#b0aca4', 0.3));
    }
  });
  return { shell, ribs };
}
registerPrimitive('dng-vault', {
  label: 'Abóbada de corredor (teto)', category: 'Masmorra', icon: '🏛️', collider: 'none', surface: 'stone', hidden: true,
  defaults: { len: 8, w: 3, spring: 2.0, crown: 3.5, step: 4 },
  build: p => {
    const { shell, ribs } = buildVaultCorridor(p);
    const g = new THREE.Group();
    const a = new THREE.Mesh(shell, stoneIn(p.mat)); a.receiveShadow = true; a.castShadow = false; a.userData.vault = true;
    const b = new THREE.Mesh(ribs, stoneIn(p.mat)); b.receiveShadow = true; b.castShadow = false;
    g.add(a, b);
    return g;
  },
});

// ------------------------------------------------------------------ abóbada abatida da câmara (8×8 ou 10×12, h 4,5–5)
/** altura do intradorso (relativa ao topo das paredes) na posição z de uma câmara de largura d com subida s */
export const archRise = (z, d, s) => { const R = (d * d / 4 + s * s) / (2 * s); return Math.sqrt(Math.max(0, R * R - z * z)) - (R - s); };
export function buildVaultChamber(p) {
  const w = p.w || 10, d = p.d || 10, s = p.rise ?? 0.9, h = p.h ?? 4.5, step = p.step || 4;
  const key = `vh${w},${d},${s},${h},${step}`;
  const R = (d * d / 4 + s * s) / (2 * s), zc = -(R - s); // centro do arco em y relativo (h)
  const Y = z => h + (Math.sqrt(Math.max(0, R * R - z * z)) + zc);
  const NZ = 16;
  const shell = gcache(key + 's', scaleOf('stone'), g => {
    const k = rgb('#85817a');
    const NX = Math.max(1, Math.round(w / 2));
    for (let xi = 0; xi < NX; xi++) {
      const x0 = -w / 2 + xi * w / NX, x1 = -w / 2 + (xi + 1) * w / NX;
      for (let zi = 0; zi < NZ; zi++) {
        const z0 = -d / 2 + zi * d / NZ, z1 = -d / 2 + (zi + 1) * d / NZ;
        const nrm = z => { const dz = z / Math.sqrt(Math.max(1e-4, R * R - z * z)); const l = Math.hypot(1, dz); return [0, -1 / l, dz / l]; };
        const a = [x0, Y(z0), z0], b = [x1, Y(z0), z0], c = [x1, Y(z1), z1], dd = [x0, Y(z1), z1], n0 = nrm(z0), n1 = nrm(z1);
        const uv = (pt) => [pt[0] / g.sc, pt[2] / g.sc];
        g.triN(a, b, c, n0, n0, n1, k, uv(a), uv(b), uv(c));
        g.triN(a, c, dd, n0, n1, n1, k, uv(a), uv(c), uv(dd));
      }
    }
  });
  const ribs = gcache(key + 'r', scaleOf('stone'), g => {
    const Rn = rng(11);
    const nRib = Math.round(w / step);
    for (let i = 0; i <= nRib; i++) {
      const x = -w / 2 + i * (w / nRib), wd = 0.5, t = 0.42;
      const col = STONES[Math.floor(Rn() * 4)], dark = mix(col, '#4a4741', 0.35);
      for (let zi = 0; zi < NZ; zi++) {
        const z0 = -d / 2 + zi * d / NZ, z1 = -d / 2 + (zi + 1) * d / NZ;
        const cc = zi % 2 ? mix(col, '#6c6962', 0.3) : col;
        const lo = z => Y(z) - t;
        g.quad([x - wd / 2, lo(z0), z0], [x + wd / 2, lo(z0), z0], [x + wd / 2, lo(z1), z1], [x - wd / 2, lo(z1), z1], cc, [0, -1, 0]);
        for (const sx of [-1, 1]) g.quad([x + sx * wd / 2, lo(z0), z0], [x + sx * wd / 2, Y(z0), z0], [x + sx * wd / 2, Y(z1), z1], [x + sx * wd / 2, lo(z1), z1], dark, [sx, 0, 0]);
      }
      // pilastras nas duas paredes (z = ±d/2) e fecho no meio
      for (const sz of [-1, 1]) { g.box(x, h / 2, sz * (d / 2 - 0.2), wd + 0.1, h, 0.4, col); g.box(x, h + 0.02, sz * (d / 2 - 0.25), wd + 0.25, 0.24, 0.5, dark); g.box(x, 0.14, sz * (d / 2 - 0.25), wd + 0.2, 0.28, 0.5, dark); }
      g.box(x, Y(0) - t - 0.12, 0, wd + 0.1, 0.24, 0.5, mix(col, '#b0aca4', 0.3));
    }
  });
  return { shell, ribs };
}
registerPrimitive('dng-chamber-vault', {
  label: 'Abóbada de câmara (teto)', category: 'Masmorra', icon: '🏛️', collider: 'none', surface: 'stone', hidden: true,
  defaults: { w: 10, d: 10, rise: 0.9, h: 4.5, step: 4 },
  build: p => {
    const { shell, ribs } = buildVaultChamber(p);
    const g = new THREE.Group();
    const a = new THREE.Mesh(shell, stoneIn(p.mat)); a.receiveShadow = true; a.castShadow = false;
    const b = new THREE.Mesh(ribs, stoneIn(p.mat)); b.receiveShadow = true; b.castShadow = false;
    g.add(a, b);
    return g;
  },
});

// ------------------------------------------------------------------ pilar grosso com capitel
function pillarGeo(h, broken, seed) {
  return gcache(`pil${h},${broken},${seed}`, scaleOf('stone'), g => {
    const R = rng(seed + 3), col = '#8e8a83', dark = '#6f6b64';
    const top = broken ? h * (0.45 + R() * 0.3) : h;
    g.box(0, 0.17, 0, 1.3, 0.34, 1.3, dark);
    g.lathe([[0.66, 0.34], [0.58, 0.46], [0.52, 0.5]], 14, dark);
    const shaftTop = broken ? top : h - 0.62;
    g.lathe([[0.5, 0.5], [0.49, 0.5 + (shaftTop - 0.5) * 0.5], [0.46, shaftTop]], 14, col);
    // gomos verticais (caneluras salientes) — dão relevo à coluna
    for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2 + 0.2; g.box(Math.cos(a) * 0.47, (0.5 + shaftTop) / 2, Math.sin(a) * 0.47, 0.1, shaftTop - 0.5, 0.1, mix(col, '#a8a49c', 0.4), { ry: -a }); }
    if (!broken) {
      g.lathe([[0.46, h - 0.62], [0.5, h - 0.56], [0.62, h - 0.42], [0.8, h - 0.26], [0.84, h - 0.2]], 14, col);
      g.box(0, h - 0.1, 0, 1.5, 0.2, 1.5, dark);
      g.box(0, h - 0.24, 0, 1.0, 0.08, 1.0, mix(dark, '#8a867f', 0.4));
    } else {
      // topo quebrado em dentes + entulho ao pé
      for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2; g.box(Math.cos(a) * 0.3, top + 0.08 + R() * 0.12, Math.sin(a) * 0.3, 0.28, 0.2 + R() * 0.15, 0.2, col, { ry: a, rz: (R() - 0.5) * 0.4 }); }
      for (let i = 0; i < 7; i++) { const a = R() * PI * 2, d = 0.9 + R() * 0.9; g.add(new THREE.IcosahedronGeometry(0.12 + R() * 0.16, 0), mix(col, '#55524c', R() * 0.5), Math.cos(a) * d, 0.1, Math.sin(a) * d, R() * 3, R() * 3, 0, 1, 0.7, 1, 0.3); }
    }
  });
}
registerPrimitive('pack:dng-pillar', {
  label: 'Pilar de pedra com capitel', category: 'Masmorra', icon: '🏛️', collider: 'box', surface: 'stone',
  defaults: { h: 4.2, broken: false, seed: 1 },
  build: p => { const m = new THREE.Mesh(pillarGeo(Number(p.h) || 4.2, !!p.broken, p.seed | 0), stoneIn(p.mat)); m.castShadow = true; m.receiveShadow = true; return m; },
});

// ------------------------------------------------------------------ vestuário da zona: piso desnivelado, canaletas, musgo, teias, poças
const webTex = () => ctex('dng-web', 256, 256, g => {
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(235,235,225,0.85)'; g.lineWidth = 1.6; g.lineCap = 'round';
  const cx = 8, cy = 8, n = 7;
  for (let i = 0; i <= n; i++) { const a = i / n * PI / 2; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 250, cy + Math.sin(a) * 250); g.stroke(); }
  for (let r = 1; r <= 8; r++) { g.beginPath(); for (let i = 0; i <= n; i++) { const a = i / n * PI / 2, rr = r * 30 * (1 + 0.1 * Math.sin(i * 2 + r)); const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; if (i) { const am = (i - 0.5) / n * PI / 2, rm = rr * 0.9; g.quadraticCurveTo(cx + Math.cos(am) * rm, cy + Math.sin(am) * rm, x, y); } else g.moveTo(x, y); } g.stroke(); }
});
const webMat = () => mat('dng-web-m', () => new THREE.MeshStandardMaterial({ map: webTex(), transparent: true, alphaTest: 0.1, depthWrite: false, side: THREE.DoubleSide, roughness: 1, emissive: '#1a1c1e' }));
const puddleMat = () => mat('dng-puddle-m', () => new THREE.MeshStandardMaterial({ color: '#0a1118', roughness: 0.04, metalness: 0.15, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));

function dressingGeos(p) {
  const key = JSON.stringify([p.seed, p.moss, p.drains, p.flags, p.webs, p.puddles]);
  const stone = gcache('dr' + key, scaleOf('stone'), g => {
    const R = rng((p.seed | 0) + 17);
    // lajes salientes (piso desnivelado): uma fração das células ganha laje 1–4 cm acima do piso
    for (const f of p.flags || []) {
      const [x0, z0, x1, z1] = f, cs = 1.1;
      for (let x = x0 + 0.1; x < x1 - cs * 0.6; x += cs) for (let z = z0 + 0.1; z < z1 - cs * 0.6; z += cs) {
        if (R() > 0.34) continue;
        const sx = cs * (0.78 + R() * 0.2), sz = cs * (0.78 + R() * 0.2), hgt = 0.015 + R() * 0.03;
        g.box(x + sx / 2 + (R() - 0.5) * 0.08, 0.02 + hgt / 2, z + sz / 2 + (R() - 0.5) * 0.08, sx, hgt, sz, mix('#85817a', '#5f5c56', R()), { ry: (R() - 0.5) * 0.12 });
      }
    }
    // canaletas de drenagem com grelha de ferro (a faixa fica um tom mais escura e úmida)
    for (const d of p.drains || []) {
      const [x0, z0, x1, z1] = d, len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(-(z1 - z0), x1 - x0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      g.box(cx, 0.03, cz, len, 0.02, 0.4, '#2a2d30', { ry: ang });
      const nb = Math.floor(len / 0.18);
      for (let i = 0; i < nb; i++) { const t = (i + 0.5) / nb - 0.5; g.box(cx + Math.cos(ang) * t * len, 0.055, cz - Math.sin(ang) * t * len, 0.035, 0.03, 0.36, '#4b4540', { ry: ang }); }
      for (const s of [-1, 1]) g.box(cx - Math.sin(ang) * s * 0.19, 0.05, cz - Math.cos(ang) * s * 0.19, len, 0.05, 0.035, '#3c3f43', { ry: ang });
    }
    // musgo úmido na base das paredes: manchas achatadas coladas à face (0–0,4 m de altura)
    for (const m of p.moss || []) {
      const [x0, z0, x1, z1, nx, nz] = m, len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / 0.55));
      for (let i = 0; i < n; i++) {
        const t = (i + R() * 0.8) / n, px = x0 + (x1 - x0) * t + nx * 0.02, pz = z0 + (z1 - z0) * t + nz * 0.02;
        const sz = 0.25 + R() * 0.35, hh = 0.1 + R() * 0.3;
        g.add(new THREE.SphereGeometry(1, 7, 5), mix('#2e4a24', '#3d5a2a', R()), px + nx * 0.03, hh * 0.45, pz + nz * 0.03, 0, Math.atan2(nx, nz), 0, sz, hh, 0.06, 0.4);
      }
    }
  });
  const webs = gcache('dw' + key, 1, g => {
    for (const w of p.webs || []) {
      const [x, y, z, ry, s] = w, k = rgb('#ffffff');
      const A = [0, 0, 0], B = [s, 0, 0], C = [0, -s, 0];
      const c = Math.cos(ry), sn = Math.sin(ry), T = (a) => [x + a[0] * c + a[2] * sn, y + a[1], z - a[0] * sn + a[2] * c];
      const nrm = [sn, 0, c];
      g.vtx(T(A), nrm, k, [0, 1]); g.vtx(T(B), nrm, k, [1, 1]); g.vtx(T(C), nrm, k, [0, 0]);
    }
  });
  const pud = gcache('dp' + key, 1, g => {
    const R = rng((p.seed | 0) + 29), k = rgb('#10181f');
    for (const q of p.puddles || []) {
      const [x, z, r] = q, n = 14, pts = Array.from({ length: n }, (_, i) => { const a = i / n * PI * 2, rr = r * (0.8 + 0.35 * Math.sin(a * 3 + R() * 2) * 0.6 + R() * 0.12); return [x + Math.cos(a) * rr, 0.026, z + Math.sin(a) * rr * 0.8]; });
      for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; g.vtx([x, 0.026, z], [0, 1, 0], k, [0, 0]); g.vtx(b, [0, 1, 0], k, [0, 0]); g.vtx(a, [0, 1, 0], k, [0, 0]); }
    }
  });
  return { stone, webs, pud };
}
registerPrimitive('dng-dressing', {
  label: 'Vestuário de masmorra (piso, musgo, teias)', category: 'Masmorra', icon: '🌿', collider: 'none', surface: 'stone', hidden: true,
  defaults: { seed: 1 },
  build: p => {
    const { stone, webs, pud } = dressingGeos(p);
    const g = new THREE.Group();
    if (stone.attributes.position.count) { const m = new THREE.Mesh(stone, stoneIn(p.mat)); m.receiveShadow = true; m.castShadow = false; g.add(m); }
    if (webs.attributes.position.count) { const m = new THREE.Mesh(webs, webMat()); m.castShadow = false; m.receiveShadow = false; g.add(m); }
    if (pud.attributes.position.count) { const m = new THREE.Mesh(pud, puddleMat()); m.castShadow = false; m.receiveShadow = true; g.add(m); }
    return g;
  },
});

// ------------------------------------------------------------------ facho de luz fria de uma grade no teto
const shaftTex = () => ctex('dng-shaft', 4, 128, g => { const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 128); });
const shaftMat = () => mat('dng-shaft-m', () => new THREE.MeshBasicMaterial({ map: shaftTex(), color: '#5f8fbd', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: true }));
registerPrimitive('pack:dng-grate-light', {
  label: 'Grade de teto com facho frio', category: 'Masmorra', icon: '🔦', collider: 'none', surface: 'metal',
  defaults: { h: 4.5, r: 0.55 },
  // origem no chão, sob a grade; a grade fica em y = h (rente ao teto) e o facho desce até o piso
  build: p => {
    const h = Number(p.h) || 4.5, r = Number(p.r) || 0.55;
    const iron = gcache(`grt${h},${r}`, 1, g => {
      g.box(0, h - 0.04, 0, r * 2 + 0.3, 0.08, r * 2 + 0.3, '#2c2e31');
      for (let i = -3; i <= 3; i++) { g.box(i * r / 3.4, h - 0.07, 0, 0.035, 0.05, r * 2, '#4a4540'); g.box(0, h - 0.07, i * r / 3.4, r * 2, 0.05, 0.035, '#4a4540'); }
    });
    const o = new THREE.Group();
    const m = new THREE.Mesh(iron, plainV(0.5, 0.8)); m.castShadow = false; o.add(m);
    const cone = new THREE.Mesh(geo(`shaft${h},${r}`, () => new THREE.CylinderGeometry(r, r * 2.1, h - 0.1, 16, 1, true).translate(0, (h - 0.1) / 2, 0)), shaftMat());
    cone.renderOrder = 4; cone.userData.noPick = true; cone.raycast = () => {};
    o.add(cone);
    return o;
  },
});

registerFootprints({
  'dng-pillar': [1.5, 1.5, 0, 'Pilar de pedra', 'box'], 'dng-grate-light': [0.5, 0.5, 0, 'Grade de teto (facho frio)', 'none'],
});
export const DUNGEON_ASSET_IDS = ['dng-vault', 'dng-chamber-vault', 'pack:dng-pillar', 'dng-dressing', 'pack:dng-grate-light'];
