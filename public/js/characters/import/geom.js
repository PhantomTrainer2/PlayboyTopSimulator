// Personagem a partir de PNG (pacote P): matemática pequena (matrizes 3x3 em arrays de 9, vetores 3D).
// Mesmas convenções do esqueleto dos personagens pintados (characters/rig.js):
// +x = esquerda do personagem, +y = cima, +z = frente; câmera em (sin θ, 0, cos θ).
// Sem dependências (roda no worker e na thread principal).

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a || 1e-9), 0, 1); return t * t * (3 - 2 * t); };

export const I3 = () => [1, 0, 0, 0, 1, 0, 0, 0, 1];
export function mul(a, b) {
  return [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
  ];
}
export function rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; }
export function rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
export function rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
/** Rotação composta yaw → pitch → roll (a mesma ordem do esqueleto dos personagens). */
export function rotYPR(yaw, pitch, roll) { return mul(mul(rotY(yaw || 0), rotX(pitch || 0)), rotZ(roll || 0)); }
export function app3(m, v) { return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]; }
/** Transposta (= inversa de uma rotação). */
export function tr3(m) { return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]; }
export const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const sc3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const len2 = (x, y) => Math.hypot(x, y);

/** Ângulo (no plano da imagem, em rad) de um osso que vai de a para b, medido a partir de "para baixo"; + = para +x. */
export function boneAngle(a, b) { return Math.atan2(b[0] - a[0], -(b[1] - a[1])); }

/** Distância de p ao segmento ab (2D) e parâmetro t (0..1). */
export function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  let t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = ax + dx * t, qy = ay + dy * t;
  return { d: Math.hypot(px - qx, py - qy), t };
}

/** Hash FNV-1a de uma string (chaves de cache). */
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** Gerador pseudoaleatório determinístico. */
export function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
