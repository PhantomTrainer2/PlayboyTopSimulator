// Pacote J — partículas das magias e efeitos de classe.
// Um "pool" é UMA malha instanciada (billboards) com simulação simples na CPU (arrays tipados, sem
// alocação por quadro). Dois pools fixos (aditivo e normal) atendem todas as magias: 1 draw call cada,
// o mesmo programa de shader sempre (nada de recompilar em jogo). Também cria as texturas desenhadas
// em canvas (atlas de glifos, círculos mágicos, emojis das invocações), todas em cache.
import * as THREE from 'three';
import { getCloudTexture } from '../engine/particles.js';

// formas desenhadas no fragment shader (glifos do atlas começam em 16)
export const SHAPE = { glow: 0, soft: 1, cloud: 2, streak: 3, ring: 4, star: 5, shuriken: 6, petal: 7, pixel: 8, flame: 9 };
export const GLYPHS = ['0', '1', '♪', '♫', '✚', 'ᚠ', 'ᚱ', 'ᛟ', '火', '雷', '風', '忍', '封', '♥', '☠', '✦',
  'Ω', 'Σ', '#', '$', '⚡', '❄', '☥', '✶', '{', '}', '<', '>', '鬼', '神', 'OFUDA', 'LEAF', 'FEATHER', 'DROP', 'HEXCELL', 'BAT', 'EYE', 'SKULL', 'CROSS', 'NOTE3'];
export const glyph = name => 16 + Math.max(0, GLYPHS.indexOf(name));

const STRIDE = 27;
// deslocamentos dentro de cada partícula
const PX = 0, PY = 1, PZ = 2, VX = 3, VY = 4, VZ = 5, AGE = 6, LIFE = 7, S0 = 8, S1 = 9,
  C0R = 10, C0G = 11, C0B = 12, C1R = 13, C1G = 14, C1B = 15, A0 = 16, A1 = 17, DRAG = 18, GRAV = 19,
  ROT = 20, SPIN = 21, SHP = 22, STR = 23, ANC = 24, FLK = 25, SWAY = 26;

const VERT = /* glsl */`
attribute vec3 iPos;
attribute vec3 iVel;
attribute vec4 iCol;
attribute vec4 iMisc; // x tamanho, y rotação, z forma, w esticar (rastro)
varying vec2 vUv;
varying vec4 vCol;
varying float vShape;
void main(){
  vUv = position.xy + 0.5;
  vCol = iCol;
  vShape = iMisc.z;
  float size = iMisc.x;
  vec3 world;
  if (iMisc.w > 0.0) {
    float l = length(iVel);
    vec3 axis = l > 1e-4 ? iVel / l : vec3(0.0, 1.0, 0.0);
    vec3 toCam = normalize(cameraPosition - iPos);
    vec3 side = normalize(cross(axis, toCam) + vec3(1e-5, 0.0, 0.0));
    world = iPos + side * position.x * size + axis * position.y * max(iMisc.w * l, size);
  } else {
    float c = cos(iMisc.y), s = sin(iMisc.y);
    vec2 o = mat2(c, s, -s, c) * position.xy * size;
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    world = iPos + camRight * o.x + camUp * o.y;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const FRAG = /* glsl */`
uniform sampler2D uCloud;
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec4 vCol;
varying float vShape;
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  vec3 col = vCol.rgb;
  float a = 0.0;
  float s = vShape;
  if (s < 0.5) { a = 1.0 - smoothstep(0.0, 1.0, d); a *= a; col *= 0.8 + 2.2 * (1.0 - smoothstep(0.0, 0.3, d)); }
  else if (s < 1.5) { a = 1.0 - smoothstep(0.0, 1.0, d); a *= a; }
  else if (s < 2.5) { a = texture2D(uCloud, vUv).a * 1.6; }
  else if (s < 3.5) { float x = abs(p.x); a = (1.0 - x * x) * smoothstep(0.0, 0.7, vUv.y); col *= 0.8 + 1.5 * (1.0 - x); }
  else if (s < 4.5) { a = smoothstep(0.6, 0.78, d) * (1.0 - smoothstep(0.86, 1.0, d)); }
  else if (s < 5.5) {
    float ax = abs(p.x), ay = abs(p.y);
    a = max(exp(-ax * 9.0) * (1.0 - ay), exp(-ay * 9.0) * (1.0 - ax));
    a = clamp(a + (1.0 - smoothstep(0.0, 0.3, d)) * 0.8, 0.0, 1.0);
    col *= 1.0 + 2.0 * (1.0 - smoothstep(0.0, 0.2, d));
  } else if (s < 6.5) {
    float th = atan(p.y, p.x);
    float r = 0.3 + 0.7 * pow(abs(cos(th * 2.0)), 5.0);
    a = (1.0 - smoothstep(r - 0.08, r, d)) * smoothstep(0.1, 0.17, d);
    col *= 0.45 + 0.75 * (1.0 - d) + 0.4 * step(abs(sin(th * 2.0)), 0.15);
  } else if (s < 7.5) {
    vec2 q = vec2(p.x * 1.7, p.y);
    a = 1.0 - smoothstep(0.7, 0.95, length(q));
    a *= 1.0 - (1.0 - smoothstep(0.0, 0.18, abs(p.x))) * step(0.65, p.y);
    col *= 0.85 + 0.3 * (1.0 - length(q));
  } else if (s < 8.5) { a = 1.0 - step(0.75, max(abs(p.x), abs(p.y))); }
  else if (s < 9.5) {
    // labareda: gota macia, larga embaixo e afinando para cima (bordas suaves, sem pontas duras)
    float y = vUv.y;
    vec2 q = vec2(p.x / (0.62 * (1.0 - 0.62 * y) + 0.04), (y - 0.36) / 0.62);
    float d2 = length(q);
    a = 1.0 - smoothstep(0.25, 1.0, d2);
    a *= smoothstep(0.0, 0.12, y);
    col *= 0.75 + 1.1 * (1.0 - smoothstep(0.0, 0.7, d2));
  } else {
    float gi = s - 16.0;
    float row = floor(gi / 8.0);
    vec2 cell = vec2(gi - row * 8.0, 7.0 - row);
    vec4 t = texture2D(uAtlas, (cell + vUv) / 8.0);
    a = t.a;
    col *= t.rgb;
  }
  a *= vCol.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------- texturas em canvas (cache)
let _atlas = null;
export function getGlyphAtlas() {
  if (_atlas) return _atlas;
  const C = 64, c = document.createElement('canvas');
  c.width = c.height = C * 8;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  GLYPHS.forEach((ch, i) => {
    const x = (i % 8) * C, y = Math.floor(i / 8) * C, cx = x + C / 2, cy = y + C / 2;
    g.save();
    g.beginPath(); g.rect(x, y, C, C); g.clip();
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    if (ch === 'OFUDA') {
      g.fillStyle = '#f4e9c8'; g.fillRect(cx - 14, y + 4, 28, C - 8);
      g.fillStyle = '#c0182a'; g.font = 'bold 22px serif'; g.fillText('封', cx, cy - 6); g.font = 'bold 14px serif'; g.fillText('神', cx, cy + 16);
      g.strokeStyle = '#c0182a'; g.lineWidth = 2; g.strokeRect(cx - 11, y + 7, 22, C - 14);
    } else if (ch === 'LEAF') {
      g.beginPath(); g.moveTo(cx, y + 6); g.quadraticCurveTo(x + C - 6, cy, cx, y + C - 6); g.quadraticCurveTo(x + 6, cy, cx, y + 6); g.fill();
      g.globalCompositeOperation = 'destination-out'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, y + 10); g.lineTo(cx, y + C - 10); g.stroke();
    } else if (ch === 'FEATHER') {
      g.beginPath(); g.ellipse(cx, cy, 9, 26, 0.5, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'destination-out'; g.lineWidth = 1.5;
      for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(cx + k * 3, cy + k * 6); g.lineTo(cx + k * 3 + 10, cy + k * 6 - 6); g.stroke(); }
    } else if (ch === 'DROP') {
      g.beginPath(); g.moveTo(cx, y + 8); g.quadraticCurveTo(cx + 20, cy + 10, cx, y + C - 8); g.quadraticCurveTo(cx - 20, cy + 10, cx, y + 8); g.fill();
    } else if (ch === 'HEXCELL') {
      g.lineWidth = 4; g.beginPath();
      for (let k = 0; k < 6; k++) { const a = Math.PI / 3 * k + Math.PI / 6; const px = cx + Math.cos(a) * 26, py = cy + Math.sin(a) * 26; k ? g.lineTo(px, py) : g.moveTo(px, py); }
      g.closePath(); g.stroke();
    } else if (ch === 'BAT') {
      g.beginPath(); g.moveTo(cx, cy - 4);
      g.quadraticCurveTo(cx - 12, cy - 16, cx - 28, cy - 8); g.quadraticCurveTo(cx - 20, cy, cx - 22, cy + 8); g.quadraticCurveTo(cx - 10, cy + 2, cx, cy + 10);
      g.quadraticCurveTo(cx + 10, cy + 2, cx + 22, cy + 8); g.quadraticCurveTo(cx + 20, cy, cx + 28, cy - 8); g.quadraticCurveTo(cx + 12, cy - 16, cx, cy - 4); g.fill();
    } else if (ch === 'EYE') {
      g.beginPath(); g.ellipse(cx, cy, 26, 14, 0, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'source-over'; g.beginPath(); g.arc(cx, cy, 4, 0, Math.PI * 2); g.fill();
    } else if (ch === 'SKULL') {
      g.beginPath(); g.arc(cx, cy - 4, 18, 0, Math.PI * 2); g.fill(); g.fillRect(cx - 10, cy + 8, 20, 12);
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(cx - 7, cy - 4, 5, 0, Math.PI * 2); g.arc(cx + 7, cy - 4, 5, 0, Math.PI * 2); g.fill();
      g.fillRect(cx - 1, cy + 10, 2, 10);
    } else if (ch === 'CROSS') {
      g.fillRect(cx - 5, y + 6, 10, C - 12); g.fillRect(x + 14, cy - 12, C - 28, 9);
    } else if (ch === 'NOTE3') {
      g.font = 'bold 44px serif'; g.fillText('♬', cx, cy + 2);
    } else {
      g.font = `bold ${ch.length > 1 ? 30 : 42}px "Segoe UI Symbol", "Noto Sans JP", "Yu Gothic", serif`;
      g.fillText(ch, cx, cy + 2);
    }
    g.restore();
  });
  _atlas = new THREE.CanvasTexture(c);
  _atlas.colorSpace = THREE.NoColorSpace;
  _atlas.generateMipmaps = true;
  _atlas.minFilter = THREE.LinearMipmapLinearFilter;
  return _atlas;
}

const _sigils = new Map();
/** Círculos mágicos desenhados (branco; a cor vem do material). kind: arcane, holy, nature, occult, tech, seal, hex, target, music, blood */
export function getSigilTexture(kind = 'arcane') {
  if (_sigils.has(kind)) return _sigils.get(kind);
  const S = 512, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const cx = S / 2, cy = S / 2;
  g.strokeStyle = '#fff'; g.fillStyle = '#fff';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); };
  const poly = (n, r, rot = -Math.PI / 2, step = 1, w = 4) => {
    g.lineWidth = w; g.beginPath();
    for (let i = 0; i <= n; i++) { const a = rot + (i * step % n) / n * Math.PI * 2; const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  };
  const textRing = (chars, r, size) => {
    g.font = `bold ${size}px "Segoe UI Symbol", "Noto Sans JP", serif`;
    for (let i = 0; i < chars.length; i++) {
      const a = i / chars.length * Math.PI * 2;
      g.save(); g.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.rotate(a + Math.PI / 2); g.fillText(chars[i], 0, 0); g.restore();
    }
  };
  switch (kind) {
    case 'holy':
      ring(240, 6); ring(200, 3);
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; g.lineWidth = i % 2 ? 2 : 6; g.beginPath(); g.moveTo(cx + Math.cos(a) * 120, cy + Math.sin(a) * 120); g.lineTo(cx + Math.cos(a) * 195, cy + Math.sin(a) * 195); g.stroke(); }
      g.fillRect(cx - 14, cy - 110, 28, 220); g.fillRect(cx - 80, cy - 40, 160, 26);
      ring(120, 5);
      break;
    case 'nature':
      ring(235, 5); ring(215, 2);
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2; g.save(); g.translate(cx + Math.cos(a) * 170, cy + Math.sin(a) * 170); g.rotate(a);
        g.beginPath(); g.ellipse(0, 0, 32, 12, 0, 0, Math.PI * 2); g.fill(); g.restore();
      }
      g.lineWidth = 4; g.beginPath();
      for (let t = 0; t < Math.PI * 6; t += 0.05) { const r = 20 + t * 6; const x = cx + Math.cos(t) * r, y = cy + Math.sin(t) * r; t ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
      break;
    case 'occult':
      ring(240, 6); ring(205, 3); poly(5, 205, -Math.PI / 2, 2, 6);
      textRing('ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ', 222, 22);
      ring(70, 4);
      break;
    case 'blood':
      ring(240, 10); poly(3, 200, -Math.PI / 2, 1, 7); poly(3, 200, Math.PI / 2, 1, 7);
      for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; g.beginPath(); g.arc(cx + Math.cos(a) * 240, cy + Math.sin(a) * 240, 12, 0, Math.PI * 2); g.fill(); }
      break;
    case 'tech':
      ring(240, 3); ring(225, 10); g.setLineDash([18, 10]); ring(195, 4); g.setLineDash([]);
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2; g.lineWidth = 3; g.beginPath();
        g.moveTo(cx + Math.cos(a) * 60, cy + Math.sin(a) * 60); g.lineTo(cx + Math.cos(a) * 150, cy + Math.sin(a) * 150); g.lineTo(cx + Math.cos(a + 0.25) * 180, cy + Math.sin(a + 0.25) * 180); g.stroke();
        g.fillRect(cx + Math.cos(a + 0.25) * 180 - 6, cy + Math.sin(a + 0.25) * 180 - 6, 12, 12);
      }
      poly(6, 110, 0, 1, 5); ring(50, 6);
      break;
    case 'seal':
      ring(240, 8); ring(215, 3);
      textRing('封神鬼火水風雷天地山澤', 228, 28);
      poly(5, 190, -Math.PI / 2, 2, 5); ring(80, 4);
      g.font = 'bold 90px "Noto Sans JP", "Yu Gothic", serif'; g.fillText('☯', cx, cy + 4);
      break;
    case 'hex':
      ring(235, 5); ring(160, 3);
      g.lineWidth = 5; g.beginPath(); g.ellipse(cx, cy, 120, 60, 0, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(cx, cy, 34, 0, Math.PI * 2); g.fill();
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; g.lineWidth = 3; g.beginPath(); g.moveTo(cx + Math.cos(a) * 165, cy + Math.sin(a) * 165); g.lineTo(cx + Math.cos(a) * 230, cy + Math.sin(a) * 230); g.stroke(); }
      break;
    case 'target':
      ring(220, 6); ring(120, 4);
      g.fillRect(cx - 4, cy - 250, 8, 160); g.fillRect(cx - 4, cy + 90, 8, 160); g.fillRect(cx - 250, cy - 4, 160, 8); g.fillRect(cx + 90, cy - 4, 160, 8);
      g.beginPath(); g.arc(cx, cy, 10, 0, Math.PI * 2); g.fill();
      break;
    case 'music':
      ring(235, 4); ring(205, 2);
      textRing('♪♫♩♬♪♫♩♬♪♫♩♬', 220, 34);
      g.lineWidth = 3; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(cx, cy, 70 + k * 18, 0.2, Math.PI - 0.2); g.stroke(); }
      break;
    default: // arcane
      ring(240, 6); ring(212, 2); ring(150, 4);
      textRing('ᚠᚱᛟᛉᛊᛏᛒᛗᛚᛞᚹᚺᚾᛁᛃᛇᛈ', 228, 24);
      poly(6, 150, -Math.PI / 2, 2, 4); poly(6, 150, -Math.PI / 2 + Math.PI / 6, 2, 2);
      ring(60, 5);
  }
  // brilho suave no meio
  const grd = g.createRadialGradient(cx, cy, 0, cx, cy, 250);
  grd.addColorStop(0, 'rgba(255,255,255,0.18)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  _sigils.set(kind, tex);
  return tex;
}

const _emoji = new Map();
/** Emoji desenhado (invocações, formas selvagens). */
export function getEmojiTexture(emoji) {
  if (_emoji.has(emoji)) return _emoji.get(emoji);
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '190px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  g.fillText(emoji, S / 2, S / 2 + 12);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  _emoji.set(emoji, tex);
  return tex;
}

// ---------------------------------------------------------------- pool de partículas
export class ParticlePool {
  constructor(capacity, additive) {
    this.cap = capacity;
    this.n = 0;
    this.d = new Float32Array(capacity * STRIDE);
    this.anchors = new Float32Array(128 * 3);
    this._anchorFree = Array.from({ length: 128 }, (_, i) => 127 - i);
    const geo = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geo.index = quad.index;
    geo.setAttribute('position', quad.getAttribute('position'));
    const mk = (k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * k), k); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = mk(3); this.aVel = mk(3); this.aCol = mk(4); this.aMisc = mk(4);
    geo.setAttribute('iPos', this.aPos);
    geo.setAttribute('iVel', this.aVel);
    geo.setAttribute('iCol', this.aCol);
    geo.setAttribute('iMisc', this.aMisc);
    geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uCloud: { value: getCloudTexture() }, uAtlas: { value: getGlyphAtlas() } },
      vertexShader: VERT, fragmentShader: FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 13 : 11;
    this.mesh.userData.noPick = true;
    this.mesh.userData.noAO = true;
    this.mesh.matrixAutoUpdate = false;
    this.density = 1;
    this._attrs = [[this.aPos, 3], [this.aVel, 3], [this.aCol, 4], [this.aMisc, 4]];
  }

  allocAnchor() { return this._anchorFree.length ? this._anchorFree.pop() : -1; }
  freeAnchor(i) { if (i >= 0 && !this._anchorFree.includes(i)) this._anchorFree.push(i); }
  setAnchor(i, x, y, z) { if (i < 0) return; this.anchors[i * 3] = x; this.anchors[i * 3 + 1] = y; this.anchors[i * 3 + 2] = z; }

  /**
   * Emite UMA partícula sem alocar. c0/c1 = THREE.Color (podem ser HDR > 1).
   * o: { drag, grav, shape, stretch, spin, rot, anchor, flicker, sway }
   */
  emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, a0, a1, o) {
    if (this.n >= this.cap) return -1;
    const i = this.n++, b = i * STRIDE, d = this.d;
    d[b + PX] = x; d[b + PY] = y; d[b + PZ] = z; d[b + VX] = vx; d[b + VY] = vy; d[b + VZ] = vz;
    d[b + AGE] = 0; d[b + LIFE] = Math.max(0.02, life); d[b + S0] = s0; d[b + S1] = s1;
    d[b + C0R] = c0.r; d[b + C0G] = c0.g; d[b + C0B] = c0.b;
    const e = c1 || c0;
    d[b + C1R] = e.r; d[b + C1G] = e.g; d[b + C1B] = e.b;
    d[b + A0] = a0; d[b + A1] = a1;
    d[b + DRAG] = o?.drag || 0; d[b + GRAV] = o?.grav || 0;
    d[b + ROT] = o?.rot ?? Math.random() * 6.283; d[b + SPIN] = o?.spin || 0;
    d[b + SHP] = o?.shape || 0; d[b + STR] = o?.stretch || 0;
    d[b + ANC] = o?.anchor ?? -1; d[b + FLK] = o?.flicker ? 1 : 0; d[b + SWAY] = o?.sway || 0;
    return i;
  }

  clear() { this.n = 0; this.mesh.geometry.instanceCount = 0; }

  update(dt, t) {
    const d = this.d, P = this.aPos.array, V = this.aVel.array, C = this.aCol.array, M = this.aMisc.array, A = this.anchors;
    let i = 0;
    while (i < this.n) {
      const b = i * STRIDE;
      d[b + AGE] += dt;
      if (d[b + AGE] >= d[b + LIFE]) {
        const last = (this.n - 1) * STRIDE;
        if (last !== b) d.copyWithin(b, last, last + STRIDE);
        this.n--;
        continue;
      }
      const k = Math.exp(-d[b + DRAG] * dt);
      d[b + VX] *= k; d[b + VY] *= k; d[b + VZ] *= k;
      d[b + VY] += d[b + GRAV] * dt;
      if (d[b + SWAY]) { const s = d[b + SWAY] * Math.sin(t * 3 + i * 1.7); d[b + VX] += s * dt; d[b + VZ] += Math.cos(t * 2.3 + i) * d[b + SWAY] * dt; }
      d[b + PX] += d[b + VX] * dt; d[b + PY] += d[b + VY] * dt; d[b + PZ] += d[b + VZ] * dt;
      d[b + ROT] += d[b + SPIN] * dt;
      const u = d[b + AGE] / d[b + LIFE];
      let a = d[b + A0] + (d[b + A1] - d[b + A0]) * u;
      a *= u < 0.08 ? u / 0.08 : 1;
      if (d[b + FLK]) a *= 0.45 + 0.55 * Math.abs(Math.sin(d[b + AGE] * 17 + i * 3.1));
      const an = d[b + ANC];
      let ox = 0, oy = 0, oz = 0;
      if (an >= 0) { ox = A[an * 3]; oy = A[an * 3 + 1]; oz = A[an * 3 + 2]; }
      const j3 = i * 3, j4 = i * 4;
      P[j3] = d[b + PX] + ox; P[j3 + 1] = d[b + PY] + oy; P[j3 + 2] = d[b + PZ] + oz;
      V[j3] = d[b + VX]; V[j3 + 1] = d[b + VY]; V[j3 + 2] = d[b + VZ];
      C[j4] = d[b + C0R] + (d[b + C1R] - d[b + C0R]) * u;
      C[j4 + 1] = d[b + C0G] + (d[b + C1G] - d[b + C0G]) * u;
      C[j4 + 2] = d[b + C0B] + (d[b + C1B] - d[b + C0B]) * u;
      C[j4 + 3] = a;
      M[j4] = d[b + S0] + (d[b + S1] - d[b + S0]) * u;
      M[j4 + 1] = d[b + ROT];
      M[j4 + 2] = d[b + SHP];
      M[j4 + 3] = d[b + STR];
      i++;
    }
    const n = this.n;
    this.mesh.geometry.instanceCount = n;
    if (n) {
      for (let q = 0; q < 4; q++) {
        const attr = this._attrs[q][0], k = this._attrs[q][1];
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, n * k);
        attr.needsUpdate = true;
      }
    }
  }
}
