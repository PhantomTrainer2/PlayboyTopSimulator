// V5 (pacote P, item 91) — atlas de rótulos das marcas-paródia. V7 (W1e): 9×9 células de 224 px = 2016×2016 (80 células
// usadas: 79 rótulos + branca; a versão 9×256 = 2304 px pesava ~+30% de memória sem ganho visível de legibilidade).
// Uma textura e UM material para todos os produtos do mapa: latas, garrafas, caixas e pacotes viram geometria
// fundida com UV apontando para a célula do rótulo (célula 0 = branca, para as peças só com cor de vértice).
// Desenhado uma vez, no 1º uso (latas/garrafas: o nome repete em u = 0 e 0,5 — a frente (+Z) e as costas).
import * as THREE from 'three';
import { ART, ART_INDEX, PRODUCTS, SHAPES } from './products.js';

export const GRID = 9, CELL = 224, SIZE = GRID * CELL;
const BOLD = '"Arial Black", "Segoe UI Black", Impact, "Helvetica Neue", sans-serif';
const SCRIPT = '"Segoe Script", "Brush Script MT", "Comic Sans MS", cursive';
const SERIF = 'Georgia, "Times New Roman", serif';
const CJK = '"Yu Gothic", "Meiryo", "MS Gothic", sans-serif';

/** Arte usada em latas/garrafas (o nome repete em volta) × caixas (só a frente). */
const WRAP = new Set(Object.values(PRODUCTS).filter(p => SHAPES[p.shape]?.cyl).map(p => p.art));

function fit(c, text, font, size, maxW) {
  let s = size;
  c.font = `${font.startsWith('italic') ? '' : ''}${font.replace('#', s)}`;
  while (s > 10 && c.measureText(text).width > maxW) { s -= 2; c.font = font.replace('#', s); }
  return s;
}
function brand(c, text, x, y, maxW, { font = `bold #px ${BOLD}`, size = 56, fill = '#fff', stroke = null, lw = 6, italic = false } = {}) {
  const f = (italic ? 'italic ' : '') + font;
  fit(c, text, f, size, maxW);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if (stroke) { c.lineJoin = 'round'; c.strokeStyle = stroke; c.lineWidth = lw; c.strokeText(text, x, y); }
  c.fillStyle = fill; c.fillText(text, x, y);
}
function small(c, text, x, y, color, size = 18, maxW = 110, font = BOLD) {
  c.font = `bold ${size}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  let s = size; while (s > 8 && c.measureText(text).width > maxW) { s--; c.font = `bold ${s}px ${font}`; }
  c.fillStyle = color; c.fillText(text, x, y);
}
const circle = (c, x, y, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };
function star(c, x, y, r0, r1, n, col) { c.fillStyle = col; c.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? r0 : r1; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.closePath(); c.fill(); }

/** Desenha um rótulo centrado em cx (largura útil w). */
function drawFace(c, a, cx, w) {
  const [, name, sub, style, bg, fg, ac] = a;
  const H = CELL, mid = H / 2;
  switch (style) {
    case 'soda': {
      c.strokeStyle = fg; c.lineWidth = 10; c.beginPath(); c.moveTo(cx - w / 2, mid + 40); c.bezierCurveTo(cx - w / 4, mid + 10, cx + w / 4, mid + 70, cx + w / 2, mid + 36); c.stroke();
      brand(c, name, cx, mid - 18, w - 12, { font: `bold #px ${SCRIPT}`, size: 54, fill: fg, stroke: ac === fg ? null : ac, lw: 3, italic: true });
      small(c, sub, cx, mid + 72, fg, 16, w - 30); small(c, '350 ml', cx, H - 22, fg, 13, w - 40); break;
    }
    case 'energy': {
      c.fillStyle = fg; c.fillRect(cx - w / 2, mid + 30, w, 26);
      star(c, cx - w * 0.22, mid - 52, 8, 22, 6, ac); star(c, cx + w * 0.22, mid - 52, 8, 22, 6, ac);
      brand(c, name, cx, mid - 4, w - 14, { size: 46, fill: fg, stroke: '#ffffff', lw: 4 });
      small(c, sub, cx, mid + 43, bg, 15, w - 30); break;
    }
    case 'claw': {
      c.strokeStyle = fg; c.lineCap = 'round';
      for (let k = -1; k <= 1; k++) { c.lineWidth = 9; c.beginPath(); c.moveTo(cx + k * 22 - 10, mid - 92); for (let j = 0; j < 6; j++) c.lineTo(cx + k * 22 + (j % 2 ? 9 : -9), mid - 92 + j * 17); c.stroke(); }
      brand(c, name, cx, mid + 34, w - 10, { size: 44, fill: '#ffffff', stroke: fg, lw: 3 });
      small(c, sub, cx, mid + 74, ac, 15, w - 30); break;
    }
    case 'water': {
      c.fillStyle = ac; c.beginPath(); c.moveTo(cx - w / 2 + 6, mid + 40); c.lineTo(cx - w / 6, mid - 20); c.lineTo(cx, mid + 10); c.lineTo(cx + w / 5, mid - 34); c.lineTo(cx + w / 2 - 6, mid + 40); c.closePath(); c.fill();
      c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(cx + w / 5, mid - 34); c.lineTo(cx + w / 5 - 14, mid - 14); c.lineTo(cx + w / 5 + 14, mid - 14); c.fill();
      brand(c, name, cx, mid - 64, w - 12, { size: 34, fill: fg, font: `bold #px ${/[぀-ヿ]/.test(name) ? CJK : BOLD}` });
      small(c, sub, cx, mid + 66, fg, 15, w - 24); break;
    }
    case 'fruit': {
      circle(c, cx, mid - 22, 50, ac === '#ffffff' ? '#ffffff' : '#ffa526'); circle(c, cx - 14, mid - 36, 12, 'rgba(255,255,255,.45)');
      c.fillStyle = '#2e8b2e'; c.beginPath(); c.ellipse(cx + 22, mid - 74, 18, 8, -0.5, 0, Math.PI * 2); c.fill();
      brand(c, name, cx, mid + 48, w - 12, { size: 36, fill: fg, stroke: 'rgba(0,0,0,.35)', lw: 4 });
      small(c, sub, cx, mid + 84, fg, 14, w - 20); break;
    }
    case 'beer': case 'oval': {
      c.fillStyle = style === 'oval' ? bg : fg; c.strokeStyle = ac; c.lineWidth = 6;
      c.beginPath(); c.ellipse(cx, mid - 6, w * 0.44, 62, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      brand(c, name, cx, mid - 12, w * 0.8, { size: 46, fill: style === 'oval' ? fg : bg, font: `bold #px ${/[぀-ヿ一-鿿]/.test(name) ? CJK : BOLD}` });
      small(c, sub, cx, mid + 30, style === 'oval' ? ac : bg, 15, w * 0.6, /[぀-ヿ一-鿿]/.test(sub) ? CJK : BOLD);
      c.fillStyle = ac; c.fillRect(cx - w / 2, H - 46, w, 18); break;
    }
    case 'spirit': {
      c.strokeStyle = fg; c.lineWidth = 4; c.strokeRect(cx - w / 2 + 14, 30, w - 28, H - 60); c.lineWidth = 1.5; c.strokeRect(cx - w / 2 + 22, 38, w - 44, H - 76);
      circle(c, cx, 74, 20, ac); small(c, '★', cx, 75, bg, 20, 40);
      brand(c, name, cx, mid + 6, w - 50, { size: 34, fill: fg, font: `bold #px ${SERIF}` });
      small(c, sub, cx, mid + 44, ac, 14, w - 60, SERIF); break;
    }
    case 'snack': case 'tube': {
      star(c, cx, mid - 18, 52, 84, 12, ac);
      if (style === 'tube') { circle(c, cx, mid - 18, 42, '#f2e6c4'); c.fillStyle = '#5a2a10'; c.beginPath(); c.ellipse(cx, mid - 4, 26, 7, 0, 0, Math.PI * 2); c.fill(); circle(c, cx - 14, mid - 30, 5, '#1a1a1a'); circle(c, cx + 14, mid - 30, 5, '#1a1a1a'); }
      brand(c, name, cx, style === 'tube' ? mid + 52 : mid - 16, w - 14, { size: 48, fill: fg, stroke: '#1a1a1a', lw: 6 });
      small(c, sub, cx, mid + 82, fg, 15, w - 30);
      if (style === 'snack') for (let k = 0; k < 3; k++) { c.fillStyle = '#f2b440'; c.beginPath(); c.moveTo(cx - 60 + k * 50, mid + 40); c.lineTo(cx - 40 + k * 50, mid + 64); c.lineTo(cx - 72 + k * 50, mid + 62); c.fill(); }
      break;
    }
    case 'bar': {
      c.fillStyle = ac; c.fillRect(cx - w / 2, mid + 28, w, 30);
      brand(c, name, cx, mid - 14, w - 16, { size: 56, fill: fg, font: `bold #px ${/[぀-ヿ]/.test(name) ? CJK : BOLD}` });
      small(c, sub, cx, mid + 43, '#ffffff', 15, w - 30, /[぀-ヿ]/.test(sub) ? CJK : BOLD); break;
    }
    case 'cookie': {
      for (let k = 0; k < 3; k++) { circle(c, cx - 56 + k * 56, mid + 44, 24, ac); circle(c, cx - 56 + k * 56, mid + 44, 19, k === 1 ? '#f2e6c4' : '#2a1a10'); }
      brand(c, name, cx, mid - 36, w - 14, { size: 50, fill: fg, stroke: 'rgba(0,0,0,.3)', lw: 4 });
      small(c, sub, cx, mid + 2, fg, 15, w - 30); break;
    }
    case 'jar': case 'can': {
      c.fillStyle = ac; c.fillRect(cx - w / 2, mid + 34, w, 16); c.fillRect(cx - w / 2, mid - 74, w, 8);
      brand(c, name, cx, mid - 22, w - 16, { size: 44, fill: fg, font: `bold #px ${style === 'jar' ? SCRIPT : BOLD}`, italic: style === 'jar' });
      small(c, sub, cx, mid + 16, fg, 14, w - 30); small(c, style === 'jar' ? '350 g' : '395 g', cx, H - 32, fg, 13, w - 40); break;
    }
    case 'cereal': {
      c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(cx, mid + 44, 70, 30, 0, 0, Math.PI); c.fill();
      for (let k = 0; k < 9; k++) circle(c, cx - 50 + (k % 5) * 25, mid + 38 + Math.floor(k / 5) * 10, 9, ac);
      brand(c, name, cx, mid - 50, w - 14, { size: 46, fill: fg, stroke: '#1a1a1a', lw: 6 });
      small(c, sub, cx, mid - 10, fg, 16, w - 30); break;
    }
    case 'noodle': {
      circle(c, cx, mid + 34, 44, fg); c.strokeStyle = '#f2e6a0'; c.lineWidth = 4;
      for (let k = 0; k < 4; k++) { c.beginPath(); for (let x = -36; x <= 36; x += 6) c.lineTo(cx + x, mid + 24 + k * 6 + Math.sin(x * 0.4 + k) * 3); c.stroke(); }
      brand(c, name, cx, mid - 50, w - 14, { size: 44, fill: fg, stroke: style === 'noodle' && bg === '#f4f4f2' ? null : '#ffffff', lw: 4 });
      small(c, sub, cx, mid - 14, ac, 14, w - 30, /[぀-ヿ]/.test(sub) ? CJK : BOLD); break;
    }
    case 'grain': case 'coffee': case 'fish': case 'bottle': {
      c.fillStyle = ac; c.fillRect(cx - w / 2, mid + 30, w, 34);
      if (style === 'coffee') { c.fillStyle = '#f2e6c4'; c.fillRect(cx - 24, mid - 70, 48, 34); c.strokeStyle = '#f2e6c4'; c.lineWidth = 6; c.beginPath(); c.arc(cx + 28, mid - 54, 10, -1.2, 1.2); c.stroke(); }
      if (style === 'fish') { c.fillStyle = '#c9ced6'; c.beginPath(); c.ellipse(cx - 6, mid - 56, 44, 16, 0, 0, Math.PI * 2); c.fill(); c.beginPath(); c.moveTo(cx + 34, mid - 56); c.lineTo(cx + 58, mid - 70); c.lineTo(cx + 58, mid - 42); c.fill(); }
      if (style === 'bottle') { circle(c, cx, mid - 56, 26, '#e8402a'); c.fillStyle = '#2e8b2e'; c.fillRect(cx - 5, mid - 88, 10, 10); }
      if (style === 'grain') { c.fillStyle = fg; c.beginPath(); c.moveTo(cx - 60, mid - 80); c.lineTo(cx + 60, mid - 80); c.lineTo(cx + 46, mid - 52); c.lineTo(cx - 46, mid - 52); c.fill(); small(c, 'TIPO 1', cx, mid - 66, bg, 14, 90); }
      brand(c, name, cx, mid - 6, w - 14, { size: 40, fill: fg, stroke: style === 'grain' ? null : 'rgba(0,0,0,.3)', lw: 4 });
      small(c, sub, cx, mid + 47, bg === '#f4f4f2' ? '#ffffff' : fg, 15, w - 30); break;
    }
    case 'med': {
      c.fillStyle = fg; c.beginPath(); c.moveTo(cx - w / 2, mid + 20); c.lineTo(cx + w / 2, mid - 30); c.lineTo(cx + w / 2, mid + 6); c.lineTo(cx - w / 2, mid + 56); c.fill();
      c.fillStyle = ac; c.fillRect(cx + w / 2 - 54, 24, 32, 10); c.fillRect(cx + w / 2 - 43, 13, 10, 32);
      brand(c, name, cx, mid - 54, w - 20, { size: 40, fill: fg === '#ffffff' ? '#1a1a1a' : fg });
      small(c, sub, cx, mid + 76, '#333333', 14, w - 24); small(c, '20 comprimidos', cx, H - 22, '#555555', 12, w - 40); break;
    }
    case 'hyg': case 'clean': {
      for (let k = 0; k < 7; k++) { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 3; c.beginPath(); c.arc(cx - 70 + (k * 37) % 140, mid + 40 + ((k * 23) % 40), 6 + (k % 3) * 5, 0, Math.PI * 2); c.stroke(); }
      c.fillStyle = ac; c.beginPath(); c.ellipse(cx, mid - 20, w * 0.42, 42, -0.12, 0, Math.PI * 2); c.fill();
      brand(c, name, cx, mid - 22, w * 0.78, { size: 44, fill: fg === ac ? '#ffffff' : fg, stroke: style === 'clean' ? '#ffffff' : null, lw: 3 });
      small(c, sub, cx, mid + 34, fg, 15, w - 30); break;
    }
    default: brand(c, name, cx, mid, w - 14, { size: 44, fill: fg });
  }
}

let ATLAS = null;
/** Textura do atlas (criada no 1º uso, ~60 ms). */
export function labelAtlas() {
  if (ATLAS) return ATLAS;
  const cv = document.createElement('canvas');
  cv.width = SIZE; cv.height = SIZE;
  const c = cv.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, CELL, CELL);
  const tmp = document.createElement('canvas'); tmp.width = CELL; tmp.height = CELL;
  const t = tmp.getContext('2d');
  ART.forEach((a, i) => {
    const cell = i + 1, x = (cell % GRID) * CELL, y = Math.floor(cell / GRID) * CELL;
    t.save(); t.clearRect(0, 0, CELL, CELL);
    t.fillStyle = a[4]; t.fillRect(0, 0, CELL, CELL);
    // brilho sutil (embalagem): faixa clara no alto
    const g = t.createLinearGradient(0, 0, 0, CELL); g.addColorStop(0, 'rgba(255,255,255,.18)'); g.addColorStop(0.35, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.12)');
    t.fillStyle = g; t.fillRect(0, 0, CELL, CELL);
    if (WRAP.has(a[0])) {
      // lata/garrafa: frente (u = 0, as bordas da célula) e costas (u = 0,5)
      t.save(); t.beginPath(); t.rect(0, 0, CELL, CELL); t.clip();
      drawFace(t, a, 0, CELL / 2); drawFace(t, a, CELL, CELL / 2); t.restore();
      drawFace(t, a, CELL / 2, CELL / 2);
    } else drawFace(t, a, CELL / 2 + 8, CELL - 16);
    t.restore();
    // faixa lateral (cor de fundo pura) para as faces de lado/topo das caixas
    t.fillStyle = a[4]; t.fillRect(0, 0, 10, CELL);
    c.drawImage(tmp, x, y);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.userData.shared = true;
  ATLAS = tex;
  return tex;
}
/** Retângulo UV [u0, v0, u1, v1] da célula (com folga contra sangria do mipmap). */
export function cellUV(cell, inset = 0.012) {
  const cx = cell % GRID, cy = Math.floor(cell / GRID);
  const u0 = (cx + inset) / GRID, u1 = (cx + 1 - inset) / GRID;
  const v1 = 1 - (cy + inset) / GRID, v0 = 1 - (cy + 1 - inset) / GRID;
  return [u0, v0, u1, v1];
}
export const cellOf = artId => ART_INDEX[artId] || 0;
