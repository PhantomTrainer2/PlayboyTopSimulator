// V9 (4.1, 4.3, P4): CORVO modelado (corpo ao longo de uma curva, asas dobradas em 3 camadas de penas, cauda em leque, bico adunco e
// garras) e o MATERIAL ÚNICO dos espantalhos e corvos: um atlas pintado em canvas, cor por vértice, chave 'vtt-scare-1'.
//
// Atributos a mais (a geometria fundida por outro código perde os três e fica parada, sem defeito):
//   aSway (vec3): x = peso do balanço (0 preso, 1 barra solta) · y = fase do pedaço (no corvo: o yaw dele) · z = 2 → pano/palha
//   aCrow (vec4): xyz = pivô (pescoço ou raiz da cauda) · w = fase do corvo
//   aPart (float): 11 = cabeça do corvo · 12 = cauda · 13 = asa esquerda em voo · 14 = asa direita em voo · outro = parado
//
// Exporta: crowGeometry({ pose: 'perched'|'fly', v, double }) · crowMaterial() (= scareMaterial) · addCrow(out, {...}) ·
// newScareOut() / scareGeometry(out) · texRange(out, desde, região, fn) · ATLAS/atlasUV.
import * as THREE from 'three';
import { geo, mat } from './kit3d.js';
import { newOut, patch, grid, toGeometry, rgb, shade, mix, prng } from './plantKit.js';
import { WIND_U, WIND_GLSL, WAVE_GLSL, SWAY, SWAY_GLSL } from '../engine/wind.js';
import { patchSurfaceShader } from '../engine/groundCover.js';
import { patchToonShader } from '../engine/grading.js';

const PI = Math.PI, TAU = PI * 2;
/** Comprimento (m) do pano pendurado: do ombro (travessa) até a tira mais comprida. */
export const HANG = 0.95;

// ================================================================ atlas 512²
/** Regiões [x, y, largura, altura] em pixels do canvas (y para baixo). 'white' fica no canto do uv (0,0): o padrão de quem não tem uv. */
export const ATLAS = {
  face: [0, 0, 256, 256], farm: [256, 0, 128, 128], kakashi: [384, 0, 128, 128], burlap: [256, 128, 128, 128], cloth: [384, 128, 128, 128],
  wood: [0, 256, 128, 192], straw: [128, 256, 128, 128], feather: [256, 256, 128, 128], weave: [384, 256, 128, 128], plaid: [128, 384, 128, 128],
  white: [0, 448, 64, 64],
};
/** uv da região em s,t ∈ 0..1 (t = 0 no alto da região). Fica 2 px para dentro (mipmap). */
export function atlasUV(region, s, t) {
  const [x, y, w, h] = ATLAS[region];
  const cl = v => v < 0 ? 0 : v > 1 ? 1 : v;
  return [(x + 2 + cl(s) * (w - 4)) / 512, 1 - (y + 2 + cl(t) * (h - 4)) / 512];
}
/** Define o uv dos vértices acrescentados a partir de `from`: fn([x,y,z]) → [s, t] na região. */
export function texRange(out, from, region, fn) {
  for (let i = from; i < out.pos.length / 3; i++) {
    const [s, t] = fn([out.pos[i * 3], out.pos[i * 3 + 1], out.pos[i * 3 + 2]], i);
    const uv = atlasUV(region, s, t);
    out.uv[i * 2] = uv[0]; out.uv[i * 2 + 1] = uv[1];
  }
}

function paintAtlas(g) {
  const R = prng(4242);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
  const clip = (name, fn) => {
    const [x, y, w, h] = ATLAS[name];
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(w, h); g.restore();
  };
  const line = (x0, y0, x1, y1, c, lw = 1) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const speck = (w, h, n, c, a = 1.5) => { g.fillStyle = c; for (let i = 0; i < n; i++) g.fillRect(R() * w, R() * h, a * R() + 0.6, a * R() + 0.6); };
  const blot = (x, y, r, c) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, c); gr.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  /** trama de estopa: fios cruzados irregulares */
  const weaveSack = (w, h, step, k = 1) => {
    g.fillStyle = '#e9e3d6'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += step) line(0, y + R() * 1.5, w, y + R() * 1.5 - 0.7, `rgba(96,74,42,${(0.22 + R() * 0.3) * k})`, 1 + R());
    for (let x = 0; x < w; x += step) line(x + R() * 1.5, 0, x + R() * 1.5 - 0.7, h, `rgba(96,74,42,${(0.18 + R() * 0.28) * k})`, 1 + R());
    for (let x = step / 2; x < w; x += step) line(x, 0, x + R() * 2 - 1, h, `rgba(255,248,226,${0.3 * k})`, 1);
    speck(w, h, w * h / 60, `rgba(60,44,22,${0.45 * k})`);
  };
  /** contorno rasgado (polígono irregular) */
  const torn = (cx, cy, rx, ry, rot, n = 18, j = 0.38) => {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, k = 1 - j / 2 + R() * j * (i % 2 ? 1.5 : 0.6);
      const x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k;
      g[i ? 'lineTo' : 'moveTo'](cx + x * Math.cos(rot) - y * Math.sin(rot), cy + x * Math.sin(rot) + y * Math.cos(rot));
    }
    g.closePath();
  };

  // ---- rosto de terror: metros → pixels: x = (s - 0.5)·0.34, y = (0.5 - t)·0.40
  clip('face', (w, h) => {
    weaveSack(w, h, 5);
    const X = x => (x / 0.34 + 0.5) * w, Y = y => (0.5 - y / 0.40) * h, U = w / 0.34;
    for (let i = 0; i < 12; i++) blot(R() * w, R() * h, 14 + R() * 34, `rgba(90,68,40,${0.22 + R() * 0.2})`);
    blot(X(0.05), Y(-0.12), 60, 'rgba(58,34,20,0.55)'); blot(X(-0.1), Y(0.11), 42, 'rgba(70,48,24,0.45)');
    const eye = (x, y, rx, ry, rot) => {
      blot(X(x), Y(y), rx * U * 2.3, 'rgba(30,18,8,0.8)');                    // afundado
      g.fillStyle = '#4a3620'; torn(X(x), Y(y), rx * U * 1.28, ry * U * 1.3, rot); g.fill();
      for (let i = 0; i < 46; i++) { const a = R() * TAU, r0 = 0.9 + R() * 0.2, r1 = r0 + 0.25 + R() * 0.45; line(X(x) + Math.cos(a) * rx * U * r0, Y(y) + Math.sin(a) * ry * U * r0, X(x) + Math.cos(a + R() * 0.2 - 0.1) * rx * U * r1, Y(y) + Math.sin(a) * ry * U * r1, R() < 0.5 ? '#d9cba8' : '#3a2a16', 1); }
      g.fillStyle = '#120c08'; torn(X(x), Y(y), rx * U, ry * U, rot); g.fill();
      g.fillStyle = '#030201'; torn(X(x), Y(y) - ry * U * 0.14, rx * U * 0.66, ry * U * 0.62, rot, 12, 0.3); g.fill();
    };
    eye(-0.060, 0.022, 0.031, 0.027, -0.35);
    eye(0.064, 0.016, 0.040, 0.035, 0.3);
    // brilho mortiço no fundo do olho maior: parece que ele está olhando
    blot(X(0.068), Y(0.012), 7, 'rgba(214,150,70,0.95)'); g.fillStyle = '#f0c070'; g.beginPath(); g.arc(X(0.068), Y(0.012), 1.8, 0, TAU); g.fill();
    // escorridos escuros saindo dos olhos
    for (const [x, y, l] of [[-0.07, -0.004, 0.07], [-0.048, -0.002, 0.04], [0.08, -0.018, 0.085], [0.052, -0.016, 0.035]]) {
      let px = X(x), py = Y(y); for (let i = 0; i < 9; i++) { const nx = px + R() * 3 - 1.5, ny = py + l * U / 9; line(px, py, nx, ny, `rgba(28,14,8,${0.8 - i * 0.07})`, 3.2 - i * 0.28); px = nx; py = ny; }
    }
    // boca: rasgo torto para cima, bordas desfiadas
    const M = [[-0.078, -0.070], [-0.052, -0.084], [-0.022, -0.074], [0.008, -0.084], [0.036, -0.068], [0.058, -0.064], [0.082, -0.034]];
    const mouth = (grow, c) => {
      g.fillStyle = c; g.beginPath();
      M.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(y + grow * (i && i < M.length - 1 ? 1 : 0.2) + (i % 2 ? 0.004 : -0.002))));
      for (let i = M.length - 1; i >= 0; i--) g.lineTo(X(M[i][0]), Y(M[i][1] - grow * (i && i < M.length - 1 ? 1.5 : 0.2) + (i % 2 ? -0.005 : 0.003)));
      g.closePath(); g.fill();
    };
    mouth(0.019, 'rgba(48,30,14,0.75)'); mouth(0.010, '#120c08');
    for (let i = 0; i < 60; i++) { const j = (R() * (M.length - 1)) | 0, t = R(), x = M[j][0] + (M[j + 1][0] - M[j][0]) * t, y = M[j][1] + (M[j + 1][1] - M[j][1]) * t, s = R() < 0.5 ? 1 : -1; line(X(x), Y(y + s * 0.009), X(x + (R() - 0.5) * 0.008), Y(y + s * (0.015 + R() * 0.01)), '#2a1a0c', 1); }
    // costura da testa (furos)
    for (let i = 0; i < 8; i++) { g.fillStyle = '#2a1c0e'; g.beginPath(); g.arc(X(-0.012 + (i % 2 ? 0.014 : -0.014)), Y(0.058 + i * 0.014), 1.8, 0, TAU); g.fill(); }
    line(X(-0.012), Y(0.05), X(-0.008), Y(0.175), 'rgba(40,26,12,0.85)', 2);
  });

  // ---- rosto de fazenda: olhos de botão com ponto em X, sorriso costurado, bochechas
  clip('farm', (w, h) => {
    weaveSack(w, h, 4, 0.55);
    const X = x => (x / 0.34 + 0.5) * w, Y = y => (0.5 - y / 0.40) * h, U = w / 0.34;
    for (const s of [-1, 1]) {
      blot(X(s * 0.082), Y(-0.04), 17, 'rgba(214,84,56,0.75)');
      g.fillStyle = '#2a1e18'; g.beginPath(); g.arc(X(s * 0.052), Y(0.028), 0.026 * U, 0, TAU); g.fill();
      g.strokeStyle = '#6a4a2a'; g.lineWidth = 1.5; g.beginPath(); g.arc(X(s * 0.052), Y(0.028), 0.018 * U, 0, TAU); g.stroke();
      const c = X(s * 0.052), d = Y(0.028), k = 0.012 * U; line(c - k, d - k, c + k, d + k, '#e8dcc0', 1.6); line(c + k, d - k, c - k, d + k, '#e8dcc0', 1.6);
    }
    g.strokeStyle = '#4a2a18'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(X(-0.062), Y(-0.05)); g.quadraticCurveTo(X(0), Y(-0.118), X(0.062), Y(-0.05)); g.stroke();
    for (let i = 0; i <= 6; i++) { const t = i / 6, x = -0.062 + 0.124 * t, y = -0.05 - 0.136 * t * (1 - t); line(X(x), Y(y + 0.014), X(x), Y(y - 0.014), '#4a2a18', 1.5); }
    g.fillStyle = '#9a4a30'; g.beginPath(); g.moveTo(X(-0.016), Y(-0.022)); g.lineTo(X(0.016), Y(-0.022)); g.lineTo(X(0), Y(0.004)); g.fill();
  });

  // ---- kakashi: pano branco encardido com o へのへのもへじ borrado, escorrendo
  clip('kakashi', (w, h) => {
    weaveSack(w, h, 3, 0.35);
    for (let i = 0; i < 9; i++) blot(R() * w, R() * h, 10 + R() * 24, `rgba(112,96,56,${0.2 + R() * 0.22})`);
    blot(w * 0.75, h * 0.85, 40, 'rgba(70,52,30,0.55)');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const gly = (ch, x, y, size, sx = 1, rot = 0) => {
      g.save(); g.translate(x, y); g.rotate(rot); g.scale(sx, 1); g.font = `bold ${size}px "MS Mincho", "Yu Mincho", "Noto Serif JP", serif`;
      for (let i = 0; i < 5; i++) { g.fillStyle = i < 4 ? 'rgba(24,14,10,0.22)' : '#170e0a'; g.fillText(ch, i < 4 ? R() * 5 - 2.5 : 0, i < 4 ? R() * 6 - 1 : 0); }
      g.restore();
      for (let k = 0; k < 2; k++) { let px = x + (R() - 0.5) * size * 0.55, py = y + size * 0.15; const n = 3 + (R() * 7 | 0); for (let i = 0; i < n; i++) { line(px, py, px + R() - 0.5, py + 4, `rgba(28,14,10,${0.75 - i * 0.07})`, 2.2 - i * 0.18); py += 4; } }
    };
    // へ へ = sobrancelhas · の の = olhos · も = nariz · へ = boca · じ = contorno e queixo
    gly('へ', w * 0.31, h * 0.24, 34, 1.25, 0.12); gly('へ', w * 0.69, h * 0.24, 34, 1.25, -0.12);
    gly('の', w * 0.32, h * 0.41, 27); gly('の', w * 0.68, h * 0.41, 33);
    gly('も', w * 0.5, h * 0.55, 30);
    gly('へ', w * 0.5, h * 0.76, 40, 1.5, -0.08);
    g.strokeStyle = '#1c100c'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(w * 0.84, h * 0.2); g.bezierCurveTo(w * 0.99, h * 0.62, w * 0.8, h * 0.93, w * 0.32, h * 0.87); g.stroke();
    line(w * 0.87, h * 0.16, w * 0.9, h * 0.24, '#1c100c', 3.5); line(w * 0.93, h * 0.14, w * 0.96, h * 0.22, '#1c100c', 3.5);
  });

  clip('burlap', (w, h) => { weaveSack(w, h, 6); for (let i = 0; i < 8; i++) blot(R() * w, R() * h, 8 + R() * 22, `rgba(90,68,40,${0.25 + R() * 0.25})`); });
  clip('cloth', (w, h) => {
    g.fillStyle = '#ececec'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3) line(0, y, w, y + 1, `rgba(0,0,0,${0.08 + R() * 0.1})`, 1);
    for (let x = 0; x < w; x += 3) line(x, 0, x, h, `rgba(255,255,255,${R() * 0.25})`, 1);
    for (let i = 0; i < 14; i++) blot(R() * w, R() * h, 6 + R() * 26, `rgba(30,22,14,${0.14 + R() * 0.22})`);
    for (let i = 0; i < 7; i++) { const x = R() * w; line(x, 0, x + R() * 14 - 7, h, 'rgba(0,0,0,0.18)', 2 + R() * 3); line(x + 4, 0, x + 4 + R() * 14 - 7, h, 'rgba(255,255,255,0.2)', 2); }   // dobras
    speck(w, h, 420, 'rgba(0,0,0,0.3)');
  });
  clip('wood', (w, h) => {
    g.fillStyle = '#e6e0d6'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 2.5) { let px = x; for (let y = 0; y < h; y += 16) { const nx = px + R() * 4 - 2; line(px, y, nx, y + 16, `rgba(50,32,16,${0.1 + R() * 0.35})`, 1 + R()); px = nx; } }
    for (let i = 0; i < 16; i++) { const x = R() * w, y = R() * h; line(x, y, x + R() * 3 - 1.5, y + 14 + R() * 34, '#2c1c10', 1.5 + R() * 2); }
    for (let i = 0; i < 5; i++) { const x = R() * w, y = R() * h; g.strokeStyle = 'rgba(40,24,12,0.75)'; g.lineWidth = 2; for (const r of [3, 6, 9]) { g.beginPath(); g.ellipse(x, y, r, r * 1.9, 0, 0, TAU); g.stroke(); } }
  });
  clip('straw', (w, h) => {
    g.fillStyle = '#f4ecd2'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 2) line(x, 0, x + R() * 6 - 3, h, R() < 0.5 ? `rgba(120,86,26,${0.2 + R() * 0.45})` : `rgba(255,252,224,${0.4 + R() * 0.4})`, 1 + R() * 1.5);
    speck(w, h, 200, 'rgba(90,60,20,0.5)');
  });
  clip('feather', (w, h) => {
    g.fillStyle = '#f2f2f4'; g.fillRect(0, 0, w, h);
    line(w / 2, 0, w / 2, h, 'rgba(255,255,255,0.9)', 3);
    for (let y = -20; y < h; y += 4) { line(w / 2, y, 0, y + 20, `rgba(0,0,0,${0.18 + R() * 0.3})`, 1.4); line(w / 2, y, w, y + 20, `rgba(0,0,0,${0.18 + R() * 0.3})`, 1.4); }
  });
  clip('weave', (w, h) => {
    g.fillStyle = '#e8ddc0'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) {
      const v = ((x + y) / 8) % 2;
      for (let k = 1; k < 8; k += 2.5) v ? line(x + k, y, x + k, y + 8, `rgba(110,80,28,${0.25 + R() * 0.4})`, 1.4) : line(x, y + k, x + 8, y + k, `rgba(110,80,28,${0.25 + R() * 0.4})`, 1.4);
      line(x, y, x + 8, y, 'rgba(60,40,12,0.35)', 1);
    }
  });
  clip('plaid', (w, h) => {
    g.fillStyle = '#efefef'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = 'rgba(0,0,0,0.34)'; g.fillRect(x, 0, 12, h); g.fillRect(0, x, w, 12); line(x + 22, 0, x + 22, h, 'rgba(255,245,200,0.85)', 2); line(0, x + 22, w, x + 22, 'rgba(255,245,200,0.85)', 2); }
    speck(w, h, 300, 'rgba(0,0,0,0.25)');
  });
}

let _tex = null;
function atlasTexture() {
  if (_tex) return _tex;
  const c = document.createElement('canvas'); c.width = c.height = 512;
  paintAtlas(c.getContext('2d'));
  _tex = new THREE.CanvasTexture(c);
  _tex.colorSpace = THREE.SRGBColorSpace; _tex.anisotropy = 4;
  _tex.userData.shared = true;
  return _tex;
}

// ================================================================ material único
const U = { uScH: { value: HANG }, uScK: { value: new THREE.Vector2(...SWAY.cloth) } };
const PARS = `
attribute vec3 aSway; attribute vec4 aCrow; attribute float aPart;
uniform float uScH; uniform vec2 uScK;
` + WIND_GLSL + WAVE_GLSL + SWAY_GLSL + `
float scHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec3 scRot(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
// corvo: a cabeça vira em passos (0,6–2,4 s), bica de vez em quando; a cauda sacode; em voo as asas batem. Cada um na sua fase.
vec3 scCrow(vec3 v) {
  if (aPart < 10.5 || aPart > 14.5) return v;
  vec3 wp = modelMatrix[3].xyz;
  float ph = fract(aCrow.w + scHash(floor(wp.x * 4.0) + floor(wp.z * 4.0) * 57.0));
  vec3 fw = vec3(sin(aSway.y), 0.0, cos(aSway.y)), lat = vec3(fw.z, 0.0, -fw.x);
  float tp = fract(uWindTime / (5.0 + 4.0 * scHash(ph + 7.0)) + ph);
  float env = tp < 0.14 ? sin(tp / 0.14 * 3.14159) : 0.0;
  if (aPart < 11.5) {
    float dur = 0.6 + 1.8 * scHash(ph + 3.1);
    float t = uWindTime / dur + ph * 17.0, i = floor(t);
    float y0 = (scHash(i + ph * 31.0) - 0.5) * 2.4, y1 = (scHash(i + 1.0 + ph * 31.0) - 0.5) * 2.4;
    v = scRot(v, vec3(0.0, 1.0, 0.0), mix(y0, y1, smoothstep(0.86, 1.0, fract(t))) * (1.0 - env));
    return scRot(v, lat, env * (0.85 + 0.3 * sin(tp * 190.0)));
  }
  if (aPart < 12.5) {
    float tq = fract(uWindTime / (2.6 + 4.0 * scHash(ph + 11.0)) + ph * 2.0);
    float sh = tq < 0.2 ? sin(tq * 140.0) * (1.0 - tq / 0.2) : 0.0;
    return scRot(scRot(v, lat, sh * 0.28 + env * 0.3), vec3(0.0, 1.0, 0.0), sh * 0.3);
  }
  float flap = sin(uWindTime * 6.5 + ph * 6.2832) * 0.5;
  return scRot(v, fw, aPart < 13.5 ? -flap : flap);
}
`;
const VERT = `#include <begin_vertex>
{
  if (aPart > 10.5 && aPart < 14.5) transformed = aCrow.xyz + scCrow(transformed - aCrow.xyz);
  if (aSway.z > 1.5 && aSway.z < 2.5 && aSway.x > 0.001) {
    vec3 base = modelMatrix[3].xyz;
    float ph = fract(sin(dot(base.xz, vec2(12.9898, 78.233))) * 43758.5453);
    mat3 m3 = mat3(modelMatrix); float s2 = max(dot(m3[0], m3[0]), 1e-6);
    vec2 lean = vttLean(base.xz, ph, uScK.x, uScK.y);
    vec3 d = vttArc(lean, uScH, aSway.x);
    d.y = -d.y;                                            // pendurado: a barra sobe ao balançar
    d.xz += vec2(-lean.y, lean.x) * sin(uWindTime * 3.4 + aSway.y * 6.2832 + aSway.x * 2.5) * 0.09 * aSway.x * uScH;   // tremular
    transformed += transpose(m3) * d * sqrt(s2) / s2;
  }
}`;

export function scareMaterial() {
  return mat('vtt-scare-1', () => {
    // color > 1: o atlas (trama, veios) multiplica a cor do vértice e escurecia tudo; é só um uniform
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(1.65, 1.6, 1.55), map: atlasTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.92, metalness: 0 });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, WIND_U, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + PARS)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = scCrow(objectNormal);')
        .replace('#include <begin_vertex>', VERT);
      patchSurfaceShader(sh, m); patchToonShader(sh, m);
    };
    m.customProgramCacheKey = () => 'vtt-scare-1';
    return m;
  });
}
export const crowMaterial = scareMaterial;

// ================================================================ acumulador
export const newScareOut = () => newOut({ aSway: 3, aCrow: 4, aPart: 1 });
export function scareGeometry(out, extraR = 0.4) {
  const g = toGeometry(out, { indexed: true });
  g.boundingSphere.radius += extraR;   // o balanço é no shader
  return g;
}

// ================================================================ corvo
const BODY = '#141519', SHEEN = '#232634', BELLY = '#0b0c0e', BEAK = '#35353a', LEG = '#302c26';   // quase preto: o material já clareia
/** Anel elíptico no plano xy, no z dado. */
const ring = (z, y, rx, ry, n) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU; return [Math.cos(a) * rx, y + Math.sin(a) * ry, z]; });
/** Loft por seções [z, y, rx, ry]; a cor vai do ventre ao brilho azulado do dorso. */
function loft(out, secs, n, top, bottom, ruffle = 0, R = null) {
  const rows = [], cols = [], uvs = [];
  secs.forEach(([z, y, rx, ry], k) => {
    const row = ring(z, y, rx, ry, n);
    if (ruffle && R && k && k < secs.length - 1) for (const p of row) { p[0] *= 1 + (R() - 0.5) * ruffle; p[1] += (R() - 0.5) * ruffle * ry; }
    rows.push(row);
    cols.push(row.map((_, i) => mix(bottom, top, Math.max(0, Math.sin(i / n * TAU)) ** 1.3 * (k % 2 ? 1 : 0.7))));
    uvs.push(row.map((_, i) => atlasUV('feather', Math.abs((i / n) * 2 - 1), k / (secs.length - 1))));
  });
  grid(out, rows, cols, { closed: true, uvs });
}
/** Pena: faixa pontuda de 3 triângulos da base à ponta, com a largura no plano de `side`. */
function feather(out, a, b, width, side, c0, c1, lift = 0) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...side) || 1, s = [side[0] / l, side[1] / l, side[2] / l];
  const at = (t, w) => [a[0] + d[0] * t + s[0] * width * w, a[1] + d[1] * t + s[1] * width * w + lift * Math.sin(t * PI), a[2] + d[2] * t + s[2] * width * w];
  const P = [at(0, -0.36), at(0, 0.36), at(0.6, -0.5), at(0.6, 0.5), at(1, 0.06)];
  const uv = [atlasUV('feather', 0.14, 0), atlasUV('feather', 0.86, 0), atlasUV('feather', 0, 0.6), atlasUV('feather', 1, 0.6), atlasUV('feather', 0.5, 1)];
  const nr = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]];
  const up = Math.abs(nr[0]) > Math.abs(nr[1]) ? [Math.sign(a[0] || 1), 0, 0] : [0, 1, 0];
  patch(out, P, [[0, 1, 2], [1, 3, 2], [2, 3, 4]], [c0, c0, mix(c0, c1, 0.6), mix(c0, c1, 0.6), c1], { uv, up });
}
/** Tubo afunilado de 3–4 lados (pernas e bico). */
function tube(out, pts, radii, sides, color, tip = color) {
  const rows = pts.map((p, i) => Array.from({ length: sides }, (_, j) => {
    const a = j / sides * TAU + PI / 2;
    const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)];
    const t = [q[0] - o[0], q[1] - o[1], q[2] - o[2]], l = Math.hypot(...t) || 1; t[0] /= l; t[1] /= l; t[2] /= l;
    let u = [1, 0, 0]; const du = t[0]; u = [u[0] - t[0] * du, u[1] - t[1] * du, u[2] - t[2] * du];
    const lu = Math.hypot(...u) || 1; u = [u[0] / lu, u[1] / lu, u[2] / lu];
    const v = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]], r = radii[i];
    return [p[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r, p[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r, p[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r];
  }));
  grid(out, rows, pts.map((_, i) => Array.from({ length: sides }, (_, j) => shade(mix(color, tip, i / (pts.length - 1)), j === 0 ? 1.25 : 0.85))), { closed: true });
}

/**
 * Acrescenta um corvo a `out` (pés em x,y,z; frente = +Z antes do yaw). pose 'perched' (pousado) ou 'fly'.
 * ~240 triângulos. v varia o porte e a postura; phase = fase da animação (0..1).
 */
export function addCrow(out, { x = 0, y = 0, z = 0, yaw = 0, scale = 1, pose = 'perched', v = 0, phase = null } = {}) {
  const R = prng(977 + (v | 0) * 131), fly = pose === 'fly';
  const n0 = out.pos.length / 3, ph = phase ?? R(), tag = out.tag;
  const set = (part, pivot) => { if (out.extra) { tag.aPart = part; tag.aCrow = [pivot[0], pivot[1], pivot[2], ph]; tag.aSway = [0, 0, 0]; } };
  const lift = fly ? 0.02 : 0;
  // ---- corpo: da raiz da cauda ao peito
  set(0, [0, 0, 0]);
  loft(out, [[-0.15, 0.138 + lift, 0.010, 0.010], [-0.095, 0.138 + lift, 0.042, 0.036], [-0.025, 0.150 + lift, 0.064, 0.060], [0.042, 0.170 + lift, 0.064, 0.068], [0.090, 0.203 + lift, 0.047, 0.052], [0.108, 0.232 + lift, 0.028, 0.030]], 6, SHEEN, BELLY, 0.14, R);
  // penas eriçadas do papo
  for (let i = 0; i < 3; i++) { const s = (i - 1) * 0.03; feather(out, [s, 0.205 + lift - Math.abs(s) * 0.3, 0.115], [s * 1.5 + (R() - 0.5) * 0.015, 0.12 + lift + R() * 0.02, 0.10 + R() * 0.02], 0.022, [1, 0, -s * 8], BODY, BELLY); }
  // ---- cabeça e bico (viram juntos)
  const neck = [0, 0.228 + lift, 0.098];
  set(11, neck);
  const hy = (fly ? -0.025 : 0) + lift, hz = fly ? 0.015 : 0;
  loft(out, [[0.085 + hz, 0.228 + hy, 0.030, 0.032], [0.112 + hz, 0.254 + hy, 0.045, 0.045], [0.146 + hz, 0.264 + hy, 0.041, 0.041], [0.172 + hz, 0.258 + hy, 0.022, 0.024]], 6, SHEEN, BODY, 0.1, R);
  tube(out, [[0, 0.261 + hy, 0.162 + hz], [0, 0.265 + hy, 0.205 + hz], [0, 0.253 + hy, 0.246 + hz], [0, 0.228 + hy, 0.262 + hz]], [0.021, 0.015, 0.008, 0.0008], 4, BEAK, '#1a1a1e');
  tube(out, [[0, 0.242 + hy, 0.162 + hz], [0, 0.239 + hy, 0.200 + hz], [0, 0.236 + hy, 0.232 + hz]], [0.012, 0.007, 0.0008], 3, '#2a2a30');
  for (const s of [-1, 1]) {   // olho pálido com pupila: o que assusta de longe
    const cx = s * 0.0425, cy = 0.271 + hy, cz = 0.150 + hz, k = 0.0095;
    const n1 = out.pos.length / 3;
    patch(out, [[cx, cy + k, cz], [cx, cy, cz + k], [cx, cy - k, cz], [cx, cy, cz - k]], [[0, 1, 2], [0, 2, 3]], rgb('#e8ddb8'), { up: [s, 0, 0] });
    const j = 0.0042;
    patch(out, [[cx + s * 0.0022, cy + j, cz + 0.002], [cx + s * 0.0022, cy, cz + j + 0.002], [cx + s * 0.0022, cy - j, cz + 0.002], [cx + s * 0.0022, cy, cz - j + 0.002]], [[0, 1, 2], [0, 2, 3]], rgb('#08080a'), { up: [s, 0, 0] });
    texRange(out, n1, 'white', () => [0.5, 0.5]);
  }
  // ---- cauda em leque de 5
  set(12, [0, 0.142 + lift, -0.11]);
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * (fly ? 0.24 : 0.12) + (R() - 0.5) * 0.04, len = (0.20 - Math.abs(i - 2) * 0.014) * (fly ? 0.95 : 1);
    feather(out, [(i - 2) * 0.008, 0.142 + lift + (i % 2) * 0.004, -0.10], [Math.sin(a) * len, 0.142 + lift - (fly ? 0.005 : 0.052) + Math.abs(i - 2) * 0.004, -0.10 - Math.cos(a) * len], 0.044, [Math.cos(a), 0, Math.sin(a)], BODY, i % 2 ? SHEEN : BELLY);
  }
  // ---- asas
  for (const s of [-1, 1]) {
    if (!fly) {
      set(0, [0, 0, 0]);
      const out2 = [0.15 * s, 1, 0];   // largura quase vertical (asa encostada no corpo)
      // 3 camadas: coberteiras, secundárias, primárias (cruzam sobre a cauda)
      for (let i = 0; i < 3; i++) feather(out, [s * 0.058, 0.212 - i * 0.022, 0.062 - i * 0.008], [s * (0.072 - i * 0.002), 0.168 - i * 0.022, -0.045 - i * 0.012], 0.040, out2, SHEEN, BODY, 0.006);
      for (let i = 0; i < 3; i++) feather(out, [s * 0.066, 0.196 - i * 0.022, 0.012 - i * 0.012], [s * (0.052 - i * 0.004), 0.152 - i * 0.019, -0.135 - i * 0.012], 0.038, out2, BODY, SHEEN, 0.007);
      for (let i = 0; i < 3; i++) feather(out, [s * 0.062, 0.176 - i * 0.015, -0.032 - i * 0.008], [s * (0.018 - i * 0.008), 0.152 - i * 0.022, -0.235 - i * 0.022], 0.028, out2, BODY, BELLY, 0.004);
    } else {
      const part = s < 0 ? 13 : 14, sh = [s * 0.045, 0.215, 0.045];
      set(part, sh);
      const arm = [sh, [s * 0.17, 0.245, 0.055], [s * 0.27, 0.250, 0.025]];
      tube(out, arm, [0.017, 0.012, 0.007], 4, BODY);
      for (let i = 0; i < 6; i++) {   // secundárias na borda de fuga
        const t = i / 5, a = t < 0.5 ? [arm[0][0] + (arm[1][0] - arm[0][0]) * t * 2, arm[0][1] + (arm[1][1] - arm[0][1]) * t * 2, arm[1][2]] : [arm[1][0] + (arm[2][0] - arm[1][0]) * (t - 0.5) * 2, arm[1][1], arm[1][2] - (t - 0.5) * 0.05];
        feather(out, a, [a[0] + s * 0.02 * t, a[1] - 0.012, a[2] - 0.135 + 0.02 * (1 - t)], 0.052, [1, 0, 0], i % 2 ? SHEEN : BODY, BELLY);
      }
      for (let i = 0; i < 5; i++) {   // primárias abertas como dedos
        const a = -0.15 + i * 0.3, len = 0.2 - Math.abs(i - 1.5) * 0.016;
        feather(out, [s * 0.262, 0.25, 0.028 - i * 0.012], [s * (0.262 + Math.cos(a) * len), 0.268 - i * 0.008, 0.04 - Math.sin(a) * len], 0.03, [s * Math.sin(a), 0, Math.cos(a)], BODY, i % 2 ? BODY : SHEEN);
      }
    }
  }
  // ---- pernas e garras
  set(0, [0, 0, 0]);
  for (const s of [-1, 1]) {
    const n1 = out.pos.length / 3;
    if (fly) tube(out, [[s * 0.026, 0.12, -0.03], [s * 0.028, 0.10, -0.085], [s * 0.028, 0.102, -0.13]], [0.008, 0.006, 0.003], 3, LEG);
    else {
      tube(out, [[s * 0.028, 0.115, -0.004], [s * 0.032, 0.052, 0.014], [s * 0.031, 0.010, 0.006]], [0.011, 0.0065, 0.006], 3, BODY, LEG);
      for (const [dx, dz] of [[0, 1], [0.65, 0.75], [-0.65, 0.75], [0, -0.9]]) {
        const f = [s * 0.031, 0.012, 0.006], tip = [f[0] + dx * 0.042 * s, -0.006, f[2] + dz * 0.042];
        patch(out, [[f[0] - dz * 0.008, f[1], f[2] + dx * 0.008], [f[0] + dz * 0.008, f[1], f[2] - dx * 0.008], tip], [[0, 1, 2]], rgb(LEG), { up: [0, 1, 0] });
      }
    }
    texRange(out, n1, 'white', () => [0.5, 0.5]);
  }
  // ---- leva ao lugar (posição, normal e pivô)
  const c = Math.cos(yaw), sn = Math.sin(yaw), put = (arr, i, k, t) => {
    const px = arr[i], pz = arr[i + 2];
    arr[i] = (px * c + pz * sn) * k + t[0]; arr[i + 1] = arr[i + 1] * k + t[1]; arr[i + 2] = (-px * sn + pz * c) * k + t[2];
  };
  for (let i = n0; i < out.pos.length / 3; i++) {
    put(out.pos, i * 3, scale, [x, y, z]);
    put(out.nor, i * 3, 1, [0, 0, 0]);
    if (out.extra) {
      const e = out.extra, piv = e.aCrow.data;
      if (e.aPart.data[i] > 0) put(piv, i * 4, scale, [x, y, z]);
      e.aSway.data[i * 3 + 1] = yaw;
    }
  }
  if (out.extra) { delete tag.aPart; delete tag.aCrow; delete tag.aSway; }
}

/**
 * Corvo solto (cache): pés na origem, frente +Z. double = duplica as faces, para o material de cor por vértice (FrontSide)
 * das peças de decoração fundidas — ali ele fica parado e não gasta um desenho a mais.
 */
export function crowGeometry({ pose = 'perched', v = 0, double = false } = {}) {
  const k = (v | 0) % 3;
  return geo(`crow:${pose}:${k}:${double ? 1 : 0}`, () => {
    const out = newScareOut();
    addCrow(out, { pose, v: k, phase: k / 3 + 0.11, scale: [1, 0.93, 1.06][k], yaw: 0 });
    if (double) { const n = out.idx.length; for (let i = 0; i < n; i += 3) out.idx.push(out.idx[i], out.idx[i + 2], out.idx[i + 1]); }
    const g = toGeometry(out, { indexed: !double });
    if (double) for (const k2 of ['aSway', 'aCrow', 'aPart', 'uv']) if (k2 !== 'uv') g.deleteAttribute(k2);
    return g;
  });
}
