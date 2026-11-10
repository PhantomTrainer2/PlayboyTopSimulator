// Geometria Three.js dos dados + atlas de números (canvas). Uma célula do atlas por face.
import * as THREE from 'three';
import { getDieShape, geoKindOf } from './diceGeometry.js';

const CELL = 256;
const FILL = 0.47; // fração da célula ocupada pelo raio da face

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.sqrt(dot(a, a));

const layoutCache = new Map();

/**
 * Layout 2D das faces no atlas: { cols, rows, faces: [{ col, row, pts:[[s,t]] (0..1 na célula, t para cima) }] }
 * O centro da célula (0.5, 0.5) corresponde ao centroide de área da face.
 */
export function getFaceLayout(kind) {
  const geoKind = geoKindOf(kind);
  if (layoutCache.has(geoKind)) return layoutCache.get(geoKind);
  const shape = getDieShape(geoKind);
  const nF = shape.faces.length;
  const cols = Math.ceil(Math.sqrt(nF));
  const rows = Math.ceil(nF / cols);
  const faces = shape.faces.map((face, f) => {
    const n = shape.normals[f];
    const c = shape.centers[f];
    const up = shape.upHints[f];
    const right = cross(up, n); // direita × cima = normal (visto de fora, sem espelhar)
    const pts3 = face.map(i => shape.vertices[i]);
    const R = Math.max(...pts3.map(p => len(sub(p, c))));
    const pts = pts3.map(p => {
      const d = sub(p, c);
      return [0.5 + dot(d, right) / R * FILL, 0.5 + dot(d, up) / R * FILL];
    });
    return { col: f % cols, row: Math.floor(f / cols), pts, R };
  });
  const layout = { cols, rows, faces };
  layoutCache.set(geoKind, layout);
  return layout;
}

const geoCache = new Map();

/** BufferGeometry (não indexada, normais planas, UV no atlas). Compartilhada — não descartar. */
export function getDieGeometry(kind) {
  const geoKind = geoKindOf(kind);
  if (geoCache.has(geoKind)) return geoCache.get(geoKind);
  const shape = getDieShape(geoKind);
  const layout = getFaceLayout(geoKind);
  const pos = [], nor = [], uv = [];
  shape.faces.forEach((face, f) => {
    const n = shape.normals[f];
    const L = layout.faces[f];
    const toUV = ([s, t]) => [(L.col + s) / layout.cols, 1 - (L.row + 1 - t) / layout.rows];
    for (let i = 1; i < face.length - 1; i++) {
      for (const k of [0, i, i + 1]) {
        pos.push(...shape.vertices[face[k]]);
        nor.push(...n);
        uv.push(...toUV(L.pts[k]));
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  geoCache.set(geoKind, g);
  return g;
}

// tamanho da fonte (fração da célula) por tipo de dado
const FONT_SCALE = { d4: 0.25, d6: 0.46, d8: 0.3, d10: 0.29, d10t: 0.25, d10u: 0.29, d12: 0.33, d20: 0.25 };
const MAX_WIDTH = { d4: 0.26, d6: 0.6, d8: 0.38, d10: 0.36, d10t: 0.4, d10u: 0.36, d12: 0.46, d20: 0.36 };

function drawLabel(ctx, text, x, y, size, maxW, angle, style, underline) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.font = `${style.fontWeight || 'bold'} ${size}px ${style.font || '"Segoe UI", "Helvetica Neue", Arial, sans-serif'}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const w = ctx.measureText(text).width;
  if (w > maxW) ctx.scale(maxW / w, maxW / w);
  if (style.outline && style.mode !== 'mask') {
    ctx.lineWidth = size * 0.08;
    ctx.strokeStyle = style.outline;
    ctx.strokeText(text, 0, 0);
  }
  ctx.fillText(text, 0, 0);
  if (underline) {
    const uw = Math.min(w, maxW) * 0.8;
    ctx.fillRect(-uw / 2, size * 0.42, uw, Math.max(2, size * 0.07));
  }
  ctx.restore();
}

/**
 * Desenha o atlas de um tipo de dado.
 * style = { bg, fg, outline?, font?, fontWeight?, mode: 'color'|'mask' }
 * 'mask' → fundo preto e números brancos (para emissiveMap).
 */
export function drawAtlas(kind, style) {
  const shape = getDieShape(kind);
  const layout = getFaceLayout(kind);
  const canvas = document.createElement('canvas');
  canvas.width = layout.cols * CELL;
  canvas.height = layout.rows * CELL;
  const ctx = canvas.getContext('2d');
  const mask = style.mode === 'mask';
  ctx.fillStyle = mask ? '#000' : style.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = mask ? '#fff' : style.fg;

  const size = FONT_SCALE[kind] * CELL;
  const maxW = MAX_WIDTH[kind] * CELL;
  layout.faces.forEach((L, f) => {
    const ox = L.col * CELL, oy = L.row * CELL;
    const toPx = ([s, t]) => [ox + s * CELL, oy + (1 - t) * CELL];
    if (shape.cornerLabels) {
      // d4: três números, cada um perto de um vértice, "de pé" apontando para ele
      const [cx, cy] = toPx([0.5, 0.5]);
      shape.cornerLabels[f].forEach((label, k) => {
        const [vx, vy] = toPx(L.pts[k]);
        const dx = vx - cx, dy = vy - cy;
        const px = cx + dx * 0.58, py = cy + dy * 0.58;
        const l = Math.hypot(dx, dy) || 1;
        drawLabel(ctx, label, px, py, size, maxW, Math.atan2(dx / l, -dy / l), style, false);
      });
    } else {
      const label = shape.labels[f];
      const [cx, cy] = toPx([0.5, 0.5]);
      const underline = label === '6' || label === '9';
      drawLabel(ctx, label, cx, cy, size, maxW, 0, style, underline);
    }
  });
  return canvas;
}

/** Textura do atlas pronta para uso. */
export function createAtlasTexture(kind, style) {
  const tex = new THREE.CanvasTexture(drawAtlas(kind, style));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
