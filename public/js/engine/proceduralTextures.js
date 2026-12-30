// Texturas procedurais de superfícies (sem arquivos de imagem): tijolo, pedra, madeira, metal,
// concreto, reboco, azulejo, papel de parede, rocha, paralelepípedo, terra, grama, asfalto, areia,
// neve, mármore, telhas, palha, carpete, taco, cascalho. Gera mapa de cor + normal + rugosidade.
//
// API:
//   SURFACES: [{ id, label, scale /* metros por repetição */, roughness, metalness, footstep }]
//   getSurfaceTextures(id) → { map, normalMap, roughnessMap, scale, roughness, metalness }  (cache, compartilhadas)
//   surfaceMaterial(id, { repeat:[x,y], color, side }) → MeshStandardMaterial novo (texturas clonadas com repeat)
import * as THREE from 'three';

export const SURFACES = [
  { id: 'plaster', label: 'Reboco', scale: 2, roughness: 0.92, metalness: 0, footstep: 'stone' },
  { id: 'brick', label: 'Tijolo', scale: 1.6, roughness: 0.88, metalness: 0, footstep: 'stone' },
  { id: 'stone', label: 'Pedra (blocos)', scale: 2, roughness: 0.9, metalness: 0, footstep: 'stone' },
  { id: 'wood', label: 'Madeira (tábuas)', scale: 1.6, roughness: 0.75, metalness: 0, footstep: 'wood' },
  { id: 'metal', label: 'Metal (chapas)', scale: 2, roughness: 0.42, metalness: 0.85, footstep: 'metal' },
  { id: 'rusty-metal', label: 'Metal enferrujado', scale: 2, roughness: 0.7, metalness: 0.55, footstep: 'metal' },
  { id: 'concrete', label: 'Concreto', scale: 3, roughness: 0.95, metalness: 0, footstep: 'stone' },
  { id: 'tiles', label: 'Azulejo', scale: 1.2, roughness: 0.25, metalness: 0, footstep: 'tile' },
  { id: 'checker', label: 'Xadrez (azulejo preto e branco)', scale: 0.6, roughness: 0.25, metalness: 0, footstep: 'tile' }, // V7 (W1c): sorveteria
  { id: 'wallpaper', label: 'Papel de parede', scale: 1.2, roughness: 0.85, metalness: 0, footstep: 'stone' },
  { id: 'boiserie', label: 'Boiserie (madeira em painéis)', scale: 1.4, roughness: 0.6, metalness: 0, footstep: 'wood' }, // V7 (W1b)
  { id: 'rock', label: 'Rocha / caverna', scale: 3, roughness: 0.95, metalness: 0, footstep: 'stone' },
  { id: 'marble', label: 'Mármore', scale: 2.5, roughness: 0.18, metalness: 0, footstep: 'tile' },
  { id: 'cobblestone', label: 'Paralelepípedo', scale: 2, roughness: 0.85, metalness: 0, footstep: 'stone' },
  { id: 'planks', label: 'Assoalho', scale: 2, roughness: 0.7, metalness: 0, footstep: 'wood' },
  { id: 'parquet', label: 'Taco', scale: 1.5, roughness: 0.55, metalness: 0, footstep: 'wood' },
  { id: 'carpet', label: 'Carpete', scale: 1, roughness: 1, metalness: 0, footstep: 'carpet' },
  { id: 'dirt', label: 'Terra', scale: 3, roughness: 1, metalness: 0, footstep: 'dirt' },
  { id: 'grass', label: 'Grama', scale: 3, roughness: 1, metalness: 0, footstep: 'grass' },
  { id: 'gravel', label: 'Cascalho', scale: 2, roughness: 1, metalness: 0, footstep: 'gravel' },
  { id: 'sand', label: 'Areia', scale: 3, roughness: 1, metalness: 0, footstep: 'sand' },
  { id: 'snow', label: 'Neve', scale: 3, roughness: 0.8, metalness: 0, footstep: 'snow' },
  { id: 'asphalt', label: 'Asfalto', scale: 3, roughness: 0.9, metalness: 0, footstep: 'stone' },
  { id: 'roof-tiles', label: 'Telhas', scale: 1.5, roughness: 0.75, metalness: 0, footstep: 'tile' },
  { id: 'roof-kawara', label: 'Telhas japonesas (kawara)', scale: 1.5, roughness: 0.55, metalness: 0.1, footstep: 'tile' }, // V6 (25)
  { id: 'thatch', label: 'Palha', scale: 1.5, roughness: 1, metalness: 0, footstep: 'grass' },
  // V9 (5.10): pedra talhada úmida (masmorras); relevo mais fundo que o da 'stone' (normal 3,0 e normalScale 1,4)
  { id: 'stone-wet', label: 'Pedra úmida (masmorra)', scale: 2, roughness: 0.85, metalness: 0, footstep: 'stone', normalStrength: 3, normalScale: 1.4 },
];

const SIZE = 512;
const cache = new Map();
const KEEP_HEIGHTS = new Set(['grass', 'dirt', 'cobblestone', 'sand']); // V8 (V2): só as camadas do terreno guardam o campo de altura (1 MB cada)
export const SURFACE_SIZE = SIZE;
// pós-processo por superfície: bevel = raio (px) do desfoque da altura (bordas chanfradas), ao = escurecimento nas frestas
const POST = {
  brick: { bevel: 3, ao: 0.32 }, stone: { bevel: 4, ao: 0.4 }, tiles: { bevel: 2, ao: 0.12 }, cobblestone: { bevel: 2, ao: 0.35 },
  wood: { bevel: 1, ao: 0.22 }, planks: { bevel: 1, ao: 0.22 }, parquet: { bevel: 1, ao: 0.18 }, 'roof-tiles': { bevel: 2, ao: 0.3 }, 'roof-kawara': { bevel: 2, ao: 0.3 },
  metal: { bevel: 1, ao: 0.1 }, 'rusty-metal': { bevel: 1, ao: 0.1 }, thatch: { bevel: 1, ao: 0.25 }, rock: { bevel: 1, ao: 0.15 },
  'stone-wet': { bevel: 2, ao: 0.38 }, // V9 (5.10)
};

// ---------------------------------------------------------------- utilidades de desenho
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function canvas() { const c = document.createElement('canvas'); c.width = c.height = SIZE; return c; }
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

/** Ruído de valor com repetição perfeita (tileable) em grade n×n. */
function tileNoise(n, seed) {
  const r = rng(seed);
  const g = Array.from({ length: n * n }, () => r());
  return (x, y) => {
    const fx = x * n, fy = y * n;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const at = (i, j) => g[((j % n) + n) % n * n + ((i % n) + n) % n];
    const a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
function fbmFn(seed, oct = 4, base = 4) {
  const ns = Array.from({ length: oct }, (_, i) => tileNoise(base << i, seed + i * 17));
  return (x, y) => { let v = 0, amp = 0.5, tot = 0; for (const f of ns) { v += f(x, y) * amp; tot += amp; amp *= 0.5; } return v / tot; };
}

/** Chama fn(x, y) nas cópias deslocadas necessárias para a forma (raio r) repetir sem costura. */
function wrap9(x, y, r, fn) {
  const xs = [0], ys = [0];
  if (x - r < 0) xs.push(SIZE); if (x + r > SIZE) xs.push(-SIZE);
  if (y - r < 0) ys.push(SIZE); if (y + r > SIZE) ys.push(-SIZE);
  for (const dx of xs) for (const dy of ys) fn(x + dx, y + dy);
}

/** Desfoque de caixa separável com repetição (2 passadas ≈ gaussiano). */
function blurWrap(src, r, passes = 2) {
  const n = SIZE, a = Float32Array.from(src), b = new Float32Array(n * n), k = 1 / (2 * r + 1);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < n; y++) {
      const row = y * n; let acc = 0;
      for (let i = -r; i <= r; i++) acc += a[row + ((i + n) % n)];
      for (let x = 0; x < n; x++) { b[row + x] = acc * k; acc += a[row + (x + r + 1) % n] - a[row + (x - r + n) % n]; }
    }
    for (let x = 0; x < n; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += b[((i + n) % n) * n + x];
      for (let y = 0; y < n; y++) { a[y * n + x] = acc * k; acc += b[((y + r + 1) % n) * n + x] - b[((y - r + n) % n) * n + x]; }
    }
  }
  return a;
}

/** Escurece a cor onde a altura suavizada é baixa (rejunte/frestas) — dá profundidade. */
function occlude(ctx, h, amt) {
  const img = ctx.getImageData(0, 0, SIZE, SIZE), d = img.data;
  for (let i = 0; i < h.length; i++) {
    const f = 1 - amt * (1 - Math.min(1, h[i] * 1.15));
    d[i * 4] *= f; d[i * 4 + 1] *= f; d[i * 4 + 2] *= f;
  }
  ctx.putImageData(img, 0, 0);
}

/** Pinta ruído por pixel: fn(nx, ny, n) → [r,g,b] (0..255); retorna também a altura (0..1). */
function noisePaint(ctx, seed, fn, oct = 5, base = 4) {
  const f = fbmFn(seed, oct, base);
  const img = ctx.getImageData(0, 0, SIZE, SIZE);
  const h = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const nx = x / SIZE, ny = y / SIZE;
    const n = f(nx, ny);
    const i = (y * SIZE + x);
    const [r, g, b, hh] = fn(nx, ny, n, img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);
    img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = 255;
    h[i] = hh ?? n;
  }
  ctx.putImageData(img, 0, 0);
  return h;
}

/** Altura a partir do canvas de "altura" (tons de cinza). */
function heightFromCanvas(c) {
  const d = c.getContext('2d').getImageData(0, 0, SIZE, SIZE).data;
  const h = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < h.length; i++) h[i] = d[i * 4] / 255;
  return h;
}

/** Normal map (Sobel) a partir da altura, com repetição. */
function normalFromHeight(h, strength = 2) {
  const c = canvas();
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  const at = (x, y) => h[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const nz = 1 / Math.hypot(dx, dy, 1);
    const i = (y * SIZE + x) * 4;
    img.data[i] = (-dx * nz * 0.5 + 0.5) * 255;
    img.data[i + 1] = (dy * nz * 0.5 + 0.5) * 255;
    img.data[i + 2] = (nz * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function roughFromHeight(h, base, varAmt = 0.15, invert = false) {
  const c = canvas();
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  for (let i = 0; i < h.length; i++) {
    const v = Math.max(0, Math.min(1, base + (invert ? -1 : 1) * (h[i] - 0.5) * varAmt * 2));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v * 255;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** V9 (5.10): mapa de rugosidade direto de um campo 0..1. */
function roughFromField(f) {
  const c = canvas();
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(SIZE, SIZE);
  for (let i = 0; i < f.length; i++) { img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = f[i] * 255; img.data[i * 4 + 3] = 255; }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** Blocos em fileiras (tijolo, pedra, azulejo, telhas). Desenha cor e altura. */
function blocks(color, height, { rows, cols, mortar, offset = 0.5, jitter = 0, seed = 1, hue, sat, lit, litVar = 8, round = 2, mortarColor }) {
  const r = rng(seed);
  const bw = SIZE / cols, bh = SIZE / rows;
  color.fillStyle = mortarColor || hsl(hue, sat * 0.3, lit * 0.6);
  color.fillRect(0, 0, SIZE, SIZE);
  height.fillStyle = '#000';
  height.fillRect(0, 0, SIZE, SIZE);
  for (let j = 0; j < rows; j++) {
    const off = (j % 2) * offset * bw;
    for (let i = -1; i <= cols; i++) {
      const x = i * bw + off + (r() - 0.5) * jitter, y = j * bh;
      const w = bw - mortar, hgt = bh - mortar;
      const odd = r(), l = lit + (r() - 0.5) * litVar * 2 + (odd < 0.07 ? -litVar * 1.6 : odd > 0.95 ? litVar : 0);
      color.fillStyle = hsl(hue + (r() - 0.5) * 6, sat + (r() - 0.5) * 10, l);
      height.fillStyle = `rgb(${200 + r() * 55 | 0},${200 + r() * 55 | 0},${200 + r() * 55 | 0})`;
      for (const dx of [0, -SIZE, SIZE]) {
        color.beginPath(); color.roundRect?.(x + dx, y, w, hgt, round) ?? color.rect(x + dx, y, w, hgt); color.fill();
        height.beginPath(); height.roundRect?.(x + dx, y, w, hgt, round) ?? height.rect(x + dx, y, w, hgt); height.fill();
      }
    }
  }
}

/** Sobrepõe granulação ao canvas de cor e altura. */
function grain(color, height, seed, amt = 18, hAmt = 0.25) {
  const f = fbmFn(seed, 4, 8);
  const ci = color.getImageData(0, 0, SIZE, SIZE), hi = height.getImageData(0, 0, SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const n = f(x / SIZE, y / SIZE) - 0.5;
    const i = (y * SIZE + x) * 4;
    for (let k = 0; k < 3; k++) ci.data[i + k] = Math.max(0, Math.min(255, ci.data[i + k] + n * amt * 2));
    const hv = Math.max(0, Math.min(255, hi.data[i] + n * 255 * hAmt));
    hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = hv;
  }
  color.putImageData(ci, 0, 0); height.putImageData(hi, 0, 0);
}

function planks(color, height, { rows, hue, sat, lit, seed, stagger = true, grainAmt = 26 }) {
  const r = rng(seed);
  const ph = SIZE / rows;
  color.fillStyle = hsl(hue, sat, lit * 0.45); color.fillRect(0, 0, SIZE, SIZE);
  height.fillStyle = '#000'; height.fillRect(0, 0, SIZE, SIZE);
  for (let j = 0; j < rows; j++) {
    let x = stagger ? -r() * SIZE * 0.5 : 0;
    while (x < SIZE) {
      const len = SIZE * (0.35 + r() * 0.5);
      const l = lit + (r() - 0.5) * 12;
      color.fillStyle = hsl(hue + (r() - 0.5) * 8, sat, l);
      height.fillStyle = `rgb(${210 + r() * 40 | 0},0,0)`;
      for (const dx of [0, -SIZE, SIZE]) {
        color.fillRect(x + dx, j * ph + 1, len - 2, ph - 3);
        height.fillStyle = `rgb(${220 + r() * 30 | 0},${220},${220})`;
        height.fillRect(x + dx, j * ph + 1, len - 2, ph - 3);
      }
      x += len;
    }
  }
  // veios da madeira
  const f = fbmFn(seed + 9, 3, 4);
  const ci = color.getImageData(0, 0, SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const v = Math.sin((y / SIZE) * rows * 18 + f(x / SIZE, y / SIZE) * 14) * 0.5 + 0.5;
    const i = (y * SIZE + x) * 4;
    for (let k = 0; k < 3; k++) ci.data[i + k] = Math.max(0, ci.data[i + k] - v * grainAmt);
  }
  color.putImageData(ci, 0, 0);
}

// ---------------------------------------------------------------- V9 (5.10): pedra talhada úmida
/**
 * Campos da superfície 'stone-wet' (função pura, sem canvas): cor RGBA, altura 0..1 e rugosidade 0..1, repetíveis nas
 * quatro bordas. Blocos irregulares em fiadas, juntas fundas de 2–3 cm, 3 rachaduras, musgo só na junta de baixo de cada
 * bloco (discreto: o ladrilho repete a cada 2 m) e manchas molhadas (rugosidade 0,25–0,45; o resto 0,85).
 */
export function stoneWetFields(seed = 1) {
  const N = SIZE, r = rng(seed), color = new Uint8ClampedArray(N * N * 4), height = new Float32Array(N * N), rough = new Float32Array(N * N);
  const split = (n, jit) => { const w = Array.from({ length: n }, () => 1 + (r() - 0.5) * jit), t = w.reduce((a, b) => a + b, 0); let acc = 0; return [0, ...w.map(v => (acc += v / t * N))]; };
  const rows = split(5, 0.55).map((v, i, a) => (i === a.length - 1 ? N : v));
  const R = rows.slice(0, -1).map((y0, j) => {
    const n = 3 + (r() < 0.45 ? 1 : 0);
    return { y0, y1: rows[j + 1], cols: split(n, 0.7), off: r() * N, tone: Array.from({ length: n }, () => [r(), r(), r()]) };
  });
  // rachaduras: passeio aleatório carimbado numa máscara que dá a volta nas bordas
  const crack = new Uint8Array(N * N);
  for (let c = 0; c < 3; c++) {
    let x = r() * N, y = r() * N, a = r() * Math.PI * 2;
    for (let s = 0; s < 120; s++) {
      a += (r() - 0.5) * 0.7; x += Math.cos(a) * 1.4; y += Math.sin(a) * 1.4;
      const w = s < 90 ? 1 : 0;
      for (let dy = -w; dy <= w; dy++) for (let dx = -w; dx <= w; dx++) crack[(((Math.round(y) + dy) % N + N) % N) * N + (((Math.round(x) + dx) % N) + N) % N] = 1;
    }
  }
  const warpX = fbmFn(seed + 41, 3, 6), warpY = fbmFn(seed + 57, 3, 6), grainF = fbmFn(seed + 73, 4, 16), tint = fbmFn(seed + 89, 2, 4), wetF = fbmFn(seed + 101, 3, 3), mossF = fbmFn(seed + 131, 3, 12), jointF = fbmFn(seed + 151, 2, 24);
  const mixc = (a, b, k) => a + (b - a) * k, clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, i = y * N + x;
    const wx = ((x + (warpX(u, v) - 0.5) * 17) % N + N) % N, wy = ((y + (warpY(u, v) - 0.5) * 17) % N + N) % N;
    let row = R[0];
    for (const q of R) if (wy >= q.y0 && wy < q.y1) { row = q; break; }
    const bx = ((wx - row.off) % N + N) % N;
    let b = 0; while (b < row.cols.length - 2 && bx >= row.cols[b + 1]) b++;
    const dx = Math.min(bx - row.cols[b], row.cols[b + 1] - bx), dTop = wy - row.y0, dBot = row.y1 - wy, dy = Math.min(dTop, dBot), RC = 13;
    const d = dx < RC && dy < RC ? RC - Math.hypot(RC - dx, RC - dy) : Math.min(dx, dy);
    const half = 2.6 + jointF(u, v) * 1.6, joint = d < half;
    const t = row.tone[b], g = grainF(u, v), wet = clamp01((wetF(u, v) - 0.56) * 7);
    let cr, cg, cb, h;
    if (joint) {
      h = 0.04 + g * 0.08;
      cr = 46 + g * 18; cg = 43 + g * 17; cb = 39 + g * 16;
    } else {
      const bev = clamp01((d - half) / 15);
      h = 0.46 + 0.34 * Math.sqrt(bev) + (t[0] - 0.5) * 0.14 + (g - 0.5) * 0.3;
      const l = 108 + (t[1] - 0.5) * 34 + (g - 0.5) * 56 + (tint(u, v) - 0.5) * 24, warm = (t[2] - 0.5) * 10;
      cr = l * 1.02 + warm; cg = l; cb = l * 0.93 - warm;
    }
    if (crack[i] && !joint) { h -= 0.34; cr *= 0.5; cg *= 0.5; cb *= 0.5; }
    // musgo: só na junta de baixo do bloco (e um pouco acima dela)
    if (dBot < dTop && dBot <= half + 3 && d <= half + 3) {
      const k = clamp01((mossF(u, v) - 0.5) * 5) * (joint ? 0.85 : 0.45);
      cr = mixc(cr, 58 + g * 30, k); cg = mixc(cg, 76 + g * 36, k); cb = mixc(cb, 40 + g * 18, k);
    }
    const dark = 1 - 0.3 * wet;
    color[i * 4] = cr * dark; color[i * 4 + 1] = cg * dark; color[i * 4 + 2] = cb * (dark + 0.04 * wet); color[i * 4 + 3] = 255;
    height[i] = clamp01(h);
    rough[i] = wet > 0 ? 0.45 - 0.2 * wet : 0.85 + (g - 0.5) * 0.04;
  }
  return { color, height, rough, size: N };
}

// ---------------------------------------------------------------- geradores
const GEN = {
  /** V9 (5.10): devolve a rugosidade própria (getSurfaceTextures usa no lugar da derivada da altura). */
  'stone-wet'(c, h, s) {
    const f = stoneWetFields(s);
    const ci = c.createImageData(SIZE, SIZE), hi = h.createImageData(SIZE, SIZE);
    ci.data.set(f.color);
    for (let i = 0; i < f.height.length; i++) { hi.data[i * 4] = hi.data[i * 4 + 1] = hi.data[i * 4 + 2] = f.height[i] * 255; hi.data[i * 4 + 3] = 255; }
    c.putImageData(ci, 0, 0); h.putImageData(hi, 0, 0);
    return { rough: f.rough };
  },
  plaster(c, h, s) { noisePaint(c, s, (x, y, n) => { const v = 205 + n * 40; return [v, v * 0.97, v * 0.92, n]; }, 5, 3); h.drawImage(heightCanvasFrom(c), 0, 0); },
  brick(c, h, s) { blocks(c, h, { rows: 8, cols: 4, mortar: 6, hue: 10, sat: 52, lit: 38, seed: s, mortarColor: hsl(30, 10, 62) }); grain(c, h, s, 22, 0.18); },
  stone(c, h, s) { blocks(c, h, { rows: 5, cols: 3, mortar: 7, jitter: 14, hue: 30, sat: 6, lit: 46, litVar: 10, seed: s, round: 10, mortarColor: hsl(30, 6, 28) }); grain(c, h, s, 30, 0.3); },
  wood(c, h, s) { planks(c, h, { rows: 6, hue: 27, sat: 45, lit: 38, seed: s }); grain(c, h, s, 10, 0.1); },
  planks(c, h, s) { planks(c, h, { rows: 8, hue: 30, sat: 40, lit: 44, seed: s }); grain(c, h, s, 8, 0.08); },
  parquet(c, h, s) {
    const r = rng(s); const n = 8, cs = SIZE / n;
    c.fillStyle = hsl(30, 40, 30); c.fillRect(0, 0, SIZE, SIZE); h.fillStyle = '#000'; h.fillRect(0, 0, SIZE, SIZE);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const vert = (i + j) % 2 === 0;
      for (let k = 0; k < 4; k++) {
        c.fillStyle = hsl(28 + (r() - 0.5) * 8, 45, 40 + (r() - 0.5) * 12);
        h.fillStyle = `rgb(${215 + r() * 40 | 0},0,0)`;
        const x = i * cs + (vert ? k * cs / 4 : 0), y = j * cs + (vert ? 0 : k * cs / 4);
        const w = vert ? cs / 4 - 2 : cs - 2, hh = vert ? cs - 2 : cs / 4 - 2;
        c.fillRect(x + 1, y + 1, w, hh); h.fillStyle = '#ddd'; h.fillRect(x + 1, y + 1, w, hh);
      }
    }
    grain(c, h, s, 12, 0.08);
  },
  metal(c, h, s) {
    noisePaint(c, s, (x, y, n) => { const v = 120 + n * 40; return [v, v * 1.02, v * 1.06, n]; }, 4, 8);
    h.fillStyle = '#888'; h.fillRect(0, 0, SIZE, SIZE);
    const p = SIZE / 2;
    c.strokeStyle = 'rgba(30,30,35,0.8)'; c.lineWidth = 4; h.strokeStyle = '#222'; h.lineWidth = 5;
    for (const o of [0, p]) { c.strokeRect(o + 2, 2, p - 4, SIZE - 4); h.strokeRect(o + 2, 2, p - 4, SIZE - 4); }
    for (const o of [0, p]) for (const yy of [16, SIZE / 2, SIZE - 16]) for (const xx of [16, p - 16]) {
      c.fillStyle = 'rgba(200,200,210,0.9)'; c.beginPath(); c.arc(o + xx, yy, 5, 0, 7); c.fill();
      h.fillStyle = '#fff'; h.beginPath(); h.arc(o + xx, yy, 6, 0, 7); h.fill();
    }
  },
  'rusty-metal'(c, h, s) {
    GEN.metal(c, h, s);
    const f = fbmFn(s + 3, 5, 3);
    const ci = c.getImageData(0, 0, SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const n = f(x / SIZE, y / SIZE);
      const k = Math.max(0, Math.min(1, (n - 0.42) * 3));
      const i = (y * SIZE + x) * 4;
      ci.data[i] = ci.data[i] * (1 - k) + 140 * k; ci.data[i + 1] = ci.data[i + 1] * (1 - k) + 70 * k; ci.data[i + 2] = ci.data[i + 2] * (1 - k) + 30 * k;
    }
    c.putImageData(ci, 0, 0);
  },
  concrete(c, h, s) { noisePaint(c, s, (x, y, n) => { const v = 140 + n * 50; return [v, v, v * 0.98, n]; }, 6, 4); h.drawImage(heightCanvasFrom(c), 0, 0); const r = rng(s); c.fillStyle = 'rgba(60,60,60,0.5)'; for (let i = 0; i < 260; i++) { const rad = r() * 2.2; wrap9(r() * SIZE, r() * SIZE, rad, (X, Y) => { c.beginPath(); c.arc(X, Y, rad, 0, 7); c.fill(); }); } },
  tiles(c, h, s) { blocks(c, h, { rows: 6, cols: 6, mortar: 4, offset: 0, hue: 190, sat: 22, lit: 82, litVar: 3, seed: s, round: 1, mortarColor: hsl(0, 0, 70) }); },
  // V7 (W1c): xadrez de sorveteria — 2 × 2 quadrados por repetição (30 cm cada), rejunte cinza claro
  checker(c, h, s) {
    const q = SIZE / 2;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { c.fillStyle = (i + j) % 2 ? hsl(0, 0, 10) : hsl(0, 0, 96); c.fillRect(i * q, j * q, q, q); }
    c.fillStyle = hsl(0, 0, 72); for (let k = 0; k <= 2; k++) { c.fillRect(k * q - 2, 0, 4, SIZE); c.fillRect(0, k * q - 2, SIZE, 4); }
    h.fillStyle = '#808080'; h.fillRect(0, 0, SIZE, SIZE); h.fillStyle = '#505050'; for (let k = 0; k <= 2; k++) { h.fillRect(k * q - 2, 0, 4, SIZE); h.fillRect(0, k * q - 2, SIZE, 4); }
    grain(c, h, s, 8, 0.03);
  },
  wallpaper(c, h, s) {
    c.fillStyle = hsl(40, 35, 70); c.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? hsl(40, 30, 64) : hsl(40, 38, 72); c.fillRect(i * SIZE / 8, 0, SIZE / 8, SIZE); }
    c.fillStyle = hsl(350, 35, 45);
    for (let j = 0; j < 6; j++) for (let i = 0; i < 4; i++) {
      const x = (i + (j % 2) * 0.5) * SIZE / 4 + SIZE / 8, y = j * SIZE / 6 + SIZE / 12;
      for (const dx of [0, -SIZE, SIZE]) { c.beginPath(); c.ellipse(x + dx, y, 9, 16, 0, 0, 7); c.fill(); }
    }
    h.fillStyle = '#808080'; h.fillRect(0, 0, SIZE, SIZE); grain(c, h, s, 8, 0.05);
  },
  // V7 (W1b, 2; W1c): lambris de carvalho — tábuas verticais em mel com veio e sulcos escuros (relevo na altura).
  // W1c: sem moldura de painel retangular (lia-se como porta de duas folhas); cor mais clara para destacar do tijolo.
  boiserie(c, h, s) {
    c.fillStyle = hsl(31, 46, 40); c.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? hsl(31, 44, 36) : hsl(34, 50, 45); c.fillRect(i * SIZE / 6, 0, SIZE / 6, SIZE); }
    // veio: riscos finos claros e escuros, verticais
    for (let i = 0; i < 60; i++) { c.fillStyle = i % 3 ? 'rgba(60,30,10,0.10)' : 'rgba(255,220,160,0.08)'; c.fillRect((i * 37 % 97) / 97 * SIZE, 0, 2 + (i % 3), SIZE); }
    // juntas entre tábuas (sulco escuro) e um brilho na aresta de cada tábua
    c.fillStyle = 'rgba(30,14,4,0.45)'; for (let i = 0; i <= 6; i++) c.fillRect(i * SIZE / 6 - 3, 0, 6, SIZE);
    c.fillStyle = 'rgba(255,230,180,0.10)'; for (let i = 0; i < 6; i++) c.fillRect(i * SIZE / 6 + 6, 0, 3, SIZE);
    h.fillStyle = '#8a8a8a'; h.fillRect(0, 0, SIZE, SIZE);
    h.fillStyle = '#3a3a3a'; for (let i = 0; i <= 6; i++) h.fillRect(i * SIZE / 6 - 3, 0, 6, SIZE);
    grain(c, h, s, 6, 0.04);
  },
  rock(c, h, s) {
    const ridge = fbmFn(s + 7, 3, 4), tint = fbmFn(s + 21, 1, 2);
    const hh = noisePaint(c, s, (x, y, n) => {
      const rg = 1 - Math.abs(ridge(x, y) * 2 - 1), cr = Math.pow(rg, 6);
      const v = 62 + n * 80 + Math.pow(rg, 2) * 26 - cr * 40, t = tint(x, y) - 0.5;
      return [v * (1.02 + t * 0.12), v * 0.97, v * (0.9 - t * 0.1), n * 0.7 + rg * 0.3 - cr * 0.25];
    }, 5, 3);
    const hi = h.createImageData(SIZE, SIZE);
    for (let i = 0; i < hh.length; i++) { const v = Math.max(0, Math.min(255, hh[i] * 255)); hi.data[i * 4] = hi.data[i * 4 + 1] = hi.data[i * 4 + 2] = v; hi.data[i * 4 + 3] = 255; }
    h.putImageData(hi, 0, 0);
  },
  marble(c, h, s) {
    const f = fbmFn(s, 6, 3);
    const ci = c.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const v = Math.abs(Math.sin((x / SIZE + f(x / SIZE, y / SIZE) * 2.5) * Math.PI * 3));
      const l = 225 - Math.pow(1 - v, 6) * 120;
      const i = (y * SIZE + x) * 4;
      ci.data[i] = l; ci.data[i + 1] = l; ci.data[i + 2] = l * 0.98; ci.data[i + 3] = 255;
    }
    c.putImageData(ci, 0, 0); h.fillStyle = '#808080'; h.fillRect(0, 0, SIZE, SIZE);
  },
  cobblestone(c, h, s) {
    const r = rng(s), G = 8, cs = SIZE / G, pts = [];
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) pts.push([(i + 0.2 + r() * 0.6) * cs, (j + 0.2 + r() * 0.6) * cs, 0.8 + r() * 0.4, (r() - 0.5) * 8]);
    const ci = c.createImageData(SIZE, SIZE), hi = h.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const gx = Math.floor(x / cs), gy = Math.floor(y / cs);
      let d1 = 1e9, d2 = 1e9, k = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const cx = gx + ox, cy = gy + oy, w = ((cx % G) + G) % G, v = ((cy % G) + G) % G;
        const p = pts[v * G + w];
        const dx = x - (p[0] + (cx - w) * cs), dy = y - (p[1] + (cy - v) * cs), d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; d1 = d; k = v * G + w; } else if (d < d2) d2 = d;
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      const stone = Math.min(1, edge / 7), dome = Math.min(1, edge / 26);
      const P = pts[k], l = (58 + P[2] * 52 + P[3]) * (0.8 + dome * 0.2) * stone + 34 * (1 - stone);
      const i = (y * SIZE + x) * 4;
      ci.data[i] = l * (1 + P[3] * 0.004); ci.data[i + 1] = l * 0.97; ci.data[i + 2] = l * 0.92; ci.data[i + 3] = 255;
      hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = stone * (150 + dome * 105); hi.data[i + 3] = 255;
    }
    c.putImageData(ci, 0, 0); h.putImageData(hi, 0, 0); grain(c, h, s, 14, 0.1);
  },
  dirt(c, h, s) { const damp = fbmFn(s + 13, 3, 3); noisePaint(c, s, (x, y, n) => { const k = 1 - 0.28 * Math.max(0, Math.min(1, (damp(x, y) - 0.5) * 3)); return [(95 + n * 60) * k, (70 + n * 45) * k, (45 + n * 30) * k, n]; }, 6, 4); h.drawImage(heightCanvasFrom(c), 0, 0); pebbles(c, h, s, 160, hsl(30, 10, 45)); },
  grass(c, h, s) {
    // manchas: verde-escuro <-> verde-amarelado (baixa frequência) + detalhe fino
    const patch = fbmFn(s + 31, 3, 2);
    noisePaint(c, s, (x, y, n) => { const p = Math.max(0, Math.min(1, (patch(x, y) - 0.35) * 2.2)); return [40 + n * 30 + p * 34, 74 + n * 42 + p * 16, 30 + n * 18 + p * 6, n]; }, 6, 4);
    const r = rng(s); c.lineWidth = 1.2;
    for (let i = 0; i < 4200; i++) {
      const x = r() * SIZE, y = r() * SIZE, dx = (r() - 0.5) * 4, dy = -4 - r() * 7;
      c.strokeStyle = hsl(78 + r() * 34, 40 + r() * 15, 22 + r() * 28, 0.75);
      wrap9(x, y, 12, (X, Y) => { c.beginPath(); c.moveTo(X, Y); c.lineTo(X + dx, Y + dy); c.stroke(); });
    }
    h.drawImage(heightCanvasFrom(c), 0, 0);
  },
  gravel(c, h, s) { noisePaint(c, s, (x, y, n) => { const v = 110 + n * 40; return [v, v * 0.95, v * 0.88, n]; }, 3, 16); h.drawImage(heightCanvasFrom(c), 0, 0); pebbles(c, h, s, 900, null); },
  sand(c, h, s) { noisePaint(c, s, (x, y, n) => [205 + n * 30, 180 + n * 28, 130 + n * 20, Math.sin(y * 60 + n * 8) * 0.25 + 0.5], 5, 4); },
  snow(c, h, s) { noisePaint(c, s, (x, y, n) => { const v = 232 + n * 22; return [v * 0.97, v * 0.99, v, n]; }, 5, 3); h.drawImage(heightCanvasFrom(c), 0, 0); },
  asphalt(c, h, s) { noisePaint(c, s, (x, y, n) => { const v = 48 + n * 30; return [v, v, v * 1.03, n]; }, 3, 32); h.drawImage(heightCanvasFrom(c), 0, 0); },
  'roof-tiles'(c, h, s, hue = 10, sat = 50) {
    const r = rng(s); const rows = 8, cols = 6, bw = SIZE / cols, bh = SIZE / rows;
    c.fillStyle = hsl(hue, sat, 22); c.fillRect(0, 0, SIZE, SIZE); h.fillStyle = '#000'; h.fillRect(0, 0, SIZE, SIZE);
    for (let j = rows - 1; j >= 0; j--) for (let i = -1; i <= cols; i++) {
      const x = i * bw + (j % 2) * bw / 2, y = j * bh;
      const grad = c.createLinearGradient(0, y, 0, y + bh);
      const l = (hue === 10 ? 36 : 30) + (r() - 0.5) * 8;
      grad.addColorStop(0, hsl(hue + 2, sat + 5, l + 8)); grad.addColorStop(1, hsl(hue, sat + 5, l - 10));
      c.fillStyle = grad;
      const hg = h.createLinearGradient(0, y, 0, y + bh); hg.addColorStop(0, '#fff'); hg.addColorStop(1, '#333');
      for (const dx of [0, -SIZE, SIZE]) {
        c.beginPath(); c.roundRect?.(x + dx + 1, y, bw - 2, bh * 1.15, [0, 0, bw / 2, bw / 2]); c.fill();
        h.fillStyle = hg; h.beginPath(); h.roundRect?.(x + dx + 1, y, bw - 2, bh * 1.15, [0, 0, bw / 2, bw / 2]); h.fill();
      }
    }
  },
  // V6 (25): telha japonesa cinza-azulada (kawara) — mesmo desenho da telha comum
  'roof-kawara'(c, h, s) { return GEN['roof-tiles'](c, h, s, 215, 6); },
  thatch(c, h, s) {
    const r = rng(s); c.fillStyle = hsl(42, 45, 35); c.fillRect(0, 0, SIZE, SIZE); h.fillStyle = '#444'; h.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 5000; i++) {
      const x = r() * SIZE, y = r() * SIZE, l = 10 + r() * 30;
      c.strokeStyle = hsl(40 + r() * 10, 50, 35 + r() * 25, 0.8); c.lineWidth = 1 + r() * 1.5;
      h.strokeStyle = `rgba(255,255,255,${r() * 0.5})`;
      for (const dy of [0, -SIZE, SIZE]) { c.beginPath(); c.moveTo(x, y + dy); c.lineTo(x + (r() - 0.5) * 3, y + l + dy); c.stroke(); h.beginPath(); h.moveTo(x, y + dy); h.lineTo(x, y + l + dy); h.stroke(); }
    }
  },
  carpet(c, h, s) {
    noisePaint(c, s, (x, y, n) => [120 + n * 25, 40 + n * 15, 45 + n * 15, n], 2, 64);
    c.strokeStyle = hsl(40, 60, 55, 0.6); c.lineWidth = 6; c.strokeRect(20, 20, SIZE - 40, SIZE - 40);
    h.fillStyle = '#808080'; h.fillRect(0, 0, SIZE, SIZE);
  },
};

function heightCanvasFrom(colorCanvasCtx) {
  // altura aproximada a partir da luminância da cor
  const src = colorCanvasCtx.canvas;
  const c = canvas();
  const ctx = c.getContext('2d');
  ctx.filter = 'grayscale(1)';
  ctx.drawImage(src, 0, 0);
  return c;
}

function pebbles(c, h, seed, n, color) {
  const r = rng(seed + 5);
  for (let i = 0; i < n; i++) {
    const x = r() * SIZE, y = r() * SIZE, rad = 1.5 + r() * 4;
    c.fillStyle = color || hsl(30, 8, 35 + r() * 35);
    h.fillStyle = `rgba(255,255,255,${0.5 + r() * 0.5})`;
    const ry = rad * (0.6 + r() * 0.4), rot = r() * 3;
    wrap9(x, y, rad, (X, Y) => {
      c.beginPath(); c.ellipse(X, Y, rad, ry, rot, 0, 7); c.fill();
      h.beginPath(); h.ellipse(X, Y, rad, rad * 0.8, 0, 0, 7); h.fill();
    });
  }
}

/** Texturas (cor, normal, rugosidade) de uma superfície — em cache, compartilhadas. */
export function getSurfaceTextures(id) {
  const def = SURFACES.find(s => s.id === id) || SURFACES[0];
  if (cache.has(def.id)) return cache.get(def.id);
  const cc = canvas(), hc = canvas();
  const c = cc.getContext('2d', { willReadFrequently: true }), h = hc.getContext('2d', { willReadFrequently: true });
  const seed = [...def.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) >>> 0;
  let own = null; // V9 (5.10): campo de rugosidade próprio de alguns geradores
  try { own = (GEN[def.id] || GEN.plaster)(c, h, seed)?.rough || null; } catch (e) { console.warn('[texturas]', def.id, e); }
  let heights = heightFromCanvas(hc);
  const post = POST[def.id];
  if (post) {
    heights = blurWrap(heights, post.bevel);
    if (post.ao) occlude(c, blurWrap(heights, post.bevel + 3, 1), post.ao);
  }
  const mk = (cv, srgb) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    t.userData.shared = true;
    return t;
  };
  const out = {
    id: def.id,
    map: mk(cc, true),
    normalMap: mk(normalFromHeight(heights, def.normalStrength ?? (def.id === 'metal' ? 3 : 2.2)), false),
    roughnessMap: mk(own ? roughFromField(own) : roughFromHeight(heights, def.roughness, 0.12), false),
    scale: def.scale, roughness: def.roughness, metalness: def.metalness, footstep: def.footstep,
  };
  // V8 (V2, 3.3c): o terreno reaproveita o campo de altura das 4 camadas (altura real no blend, relevo mais fundo, rugosidade por camada)
  if (KEEP_HEIGHTS.has(def.id)) out.heights = heights;
  cache.set(def.id, out);
  return out;
}

/** Material novo com as texturas da superfície; repeat em repetições (use tamanho/escala). */
export function surfaceMaterial(id, { repeat = [1, 1], color = null, side = THREE.FrontSide, normalScale = null } = {}) {
  const t = getSurfaceTextures(id);
  const ns = normalScale ?? surfaceInfo(id)?.normalScale ?? 1; // V9 (5.10): a superfície pode pedir o seu relevo
  const rep = tex => { const c = tex.clone(); c.repeat.set(repeat[0], repeat[1]); c.needsUpdate = true; c.userData.shared = false; return c; };
  const m = new THREE.MeshStandardMaterial({
    map: rep(t.map), normalMap: rep(t.normalMap), roughnessMap: rep(t.roughnessMap),
    roughness: 1, metalness: t.metalness, side,
    color: color ? new THREE.Color(color) : 0xffffff,
  });
  m.normalScale.set(ns, ns);
  m.userData.surface = t.footstep;
  return m;
}

export function surfaceInfo(id) { return SURFACES.find(s => s.id === id) || null; }
