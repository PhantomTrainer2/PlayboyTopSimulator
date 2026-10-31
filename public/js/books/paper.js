// Papéis, páginas e capas desenhados em canvas (V5, pedidos 68/90). O texto do livro é texto puro: é desenhado
// no canvas com fillText (nunca vira HTML). Páginas digitalizadas (PNG/JPG) e capas importadas vêm de /assets/.
import * as THREE from 'three';
import { SIGN_FONTS } from '../engine/signFonts.js';
import { styleOf } from './model.js';

const PAPER = { cream: '#f2e8d0', white: '#fbfaf5', aged: '#e4cf9f', dark: '#c4a26c' };
export const fontCss = id => SIGN_FONTS.find(f => f.id === id)?.css || SIGN_FONTS.find(f => f.id === 'serif').css;

function rng(seed) {
  let a = 2166136261;
  for (const ch of String(seed)) { a ^= ch.charCodeAt(0); a = Math.imul(a, 16777619); }
  a >>>= 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- imagens (cache)
const IMG = new Map();
export function loadImage(url) {
  if (!url) return Promise.resolve(null);
  let p = IMG.get(url);
  if (!p) {
    p = new Promise(res => { const im = new Image(); im.decoding = 'async'; im.onload = () => res(im); im.onerror = () => { IMG.delete(url); res(null); }; im.src = url; });
    IMG.set(url, p);
  }
  return p;
}

/** Tamanho do canvas de uma página/nota (proporção do papel). */
export function pageSize(style, base = 900) {
  const s = styleOf(style);
  return { w: base, h: Math.round(base * s.h / s.w) };
}

// ---------------------------------------------------------------- fundo do papel
export function drawPaper(c, w, h, { paper = 'cream', style = 'book', seed = 1, side = 0 } = {}) {
  const r = rng(seed);
  c.save();
  c.fillStyle = PAPER[paper] || PAPER.cream;
  c.fillRect(0, 0, w, h);
  // fibras e manchinhas
  for (let i = 0; i < 900; i++) {
    c.fillStyle = r() < 0.5 ? 'rgba(120,90,40,0.035)' : 'rgba(255,255,255,0.05)';
    c.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 2);
  }
  if (paper === 'aged' || paper === 'dark' || style === 'scroll' || style === 'letter-medieval') {
    for (let i = 0; i < 7; i++) { // manchas
      const x = r() * w, y = r() * h, rad = (0.05 + r() * 0.12) * w;
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, 'rgba(110,70,20,0.10)'); g.addColorStop(1, 'rgba(110,70,20,0)');
      c.fillStyle = g; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    const v = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    v.addColorStop(0, 'rgba(90,55,15,0)'); v.addColorStop(1, paper === 'dark' ? 'rgba(70,40,10,0.55)' : 'rgba(90,55,15,0.35)');
    c.fillStyle = v; c.fillRect(0, 0, w, h);
  }
  if (style === 'book' && side) { // sombra da lombada (dobra do meio do livro aberto)
    const x0 = side > 0 ? 0 : w;
    const g = c.createLinearGradient(x0, 0, x0 + side * w * 0.12, 0);
    g.addColorStop(0, 'rgba(60,40,20,0.28)'); g.addColorStop(1, 'rgba(60,40,20,0)');
    c.fillStyle = g; c.fillRect(side > 0 ? 0 : w * 0.88, 0, w * 0.12, h);
  }
  if (style === 'notebook') {
    const lh = h / 30;
    c.strokeStyle = 'rgba(70,120,200,0.45)'; c.lineWidth = Math.max(1, w / 500);
    for (let y = lh * 3; y < h - lh * 0.5; y += lh) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    c.strokeStyle = 'rgba(220,60,60,0.6)'; c.beginPath(); c.moveTo(w * 0.14, 0); c.lineTo(w * 0.14, h); c.stroke();
    c.fillStyle = 'rgba(40,40,40,0.55)';
    for (const fy of [0.15, 0.5, 0.85]) { c.beginPath(); c.arc(w * 0.05, h * fy, w * 0.022, 0, Math.PI * 2); c.fill(); }
  }
  if (style === 'letter-modern') { // vincos da carta dobrada em três
    c.strokeStyle = 'rgba(0,0,0,0.07)'; c.lineWidth = 2;
    for (const fy of [1 / 3, 2 / 3]) { c.beginPath(); c.moveTo(0, h * fy); c.lineTo(w, h * fy); c.stroke(); }
  }
  if (style === 'crumpled') { // vincos do papel amassado
    for (let i = 0; i < 26; i++) {
      const x = r() * w, y = r() * h, a = r() * Math.PI, len = (0.15 + r() * 0.45) * w;
      c.strokeStyle = r() < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.25)';
      c.lineWidth = 1 + r() * 2;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); c.stroke();
    }
  }
  if (style === 'ticket') { // borda de cima rasgada
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.beginPath(); c.moveTo(0, 0);
    for (let x = 0; x <= w; x += w / 40) c.lineTo(x, (r() * 0.025 + 0.004) * h);
    c.lineTo(w, 0); c.closePath(); c.fill();
  }
  c.restore();
}

// ---------------------------------------------------------------- texto
/** Quebra o texto em linhas que cabem em maxW (respeita \n; "# " título, "## " subtítulo, "---" linha). */
function layout(c, text, maxW, fontPx, family) {
  const out = [];
  for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
    let kind = 'p', line = raw;
    if (/^#\s/.test(raw)) { kind = 'h1'; line = raw.slice(2); }
    else if (/^##\s/.test(raw)) { kind = 'h2'; line = raw.slice(3); }
    else if (/^-{3,}\s*$/.test(raw)) { out.push({ kind: 'hr', text: '', px: fontPx }); continue; }
    const px = kind === 'h1' ? fontPx * 1.45 : kind === 'h2' ? fontPx * 1.18 : fontPx;
    c.font = `${kind === 'p' ? '' : 'bold '}${px}px ${family}`;
    if (!line.trim()) { out.push({ kind: 'p', text: '', px }); continue; }
    let cur = '';
    for (const word of line.split(/\s+/)) {
      if (!word) continue;
      const test = cur ? cur + ' ' + word : word;
      if (c.measureText(test).width <= maxW) { cur = test; continue; }
      if (cur) { out.push({ kind, text: cur, px }); cur = ''; }
      if (c.measureText(word).width > maxW) { // palavra maior que a linha: quebra por letras
        let piece = '';
        for (const ch of word) { if (c.measureText(piece + ch).width > maxW && piece) { out.push({ kind, text: piece, px }); piece = ''; } piece += ch; }
        cur = piece;
      } else cur = word;
    }
    out.push({ kind, text: cur, px });
  }
  return out;
}

/** Desenha o texto na área { x, y, w, h }. Devolve true se coube tudo. */
export function drawText(c, text, box, { font = 'serif', ink = '#2a1d12', size = 1, lineH = 1.38, base = 0.045, align = 'left', gridLine = null, bold = 0.028 } = {}) {
  const family = fontCss(font);
  const fontPx = Math.round(box.wRef * base * size);
  const lines = layout(c, text, box.w, fontPx, family);
  c.save();
  c.fillStyle = ink;
  c.strokeStyle = ink;
  c.textBaseline = 'alphabetic';
  let y = box.y;
  let fits = true;
  for (const ln of lines) {
    const lh = gridLine && ln.kind === 'p' ? gridLine : ln.px * lineH;
    if (y + lh > box.y + box.h + 1) { fits = false; break; }
    if (ln.kind === 'hr') { c.globalAlpha = 0.5; c.beginPath(); c.moveTo(box.x + box.w * 0.25, y + lh * 0.5); c.lineTo(box.x + box.w * 0.75, y + lh * 0.5); c.stroke(); c.globalAlpha = 1; y += lh; continue; }
    c.font = `${ln.kind === 'p' ? '' : 'bold '}${ln.px}px ${family}`;
    const tw = c.measureText(ln.text).width;
    const x = ln.kind !== 'p' || align === 'center' ? box.x + (box.w - tw) / 2 : box.x;
    c.fillText(ln.text, x, y + ln.px);
    if (bold) { c.lineWidth = ln.px * bold; c.strokeText(ln.text, x, y + ln.px); } // traço mais encorpado (legível de longe)
    y += lh;
  }
  c.restore();
  return fits;
}

// ---------------------------------------------------------------- página / nota
/** Margens do texto por estilo (fração da largura/altura). */
function marginsOf(style) {
  switch (style) {
    case 'notebook': return { l: 0.17, r: 0.06, t: 3 / 30 - 0.028, b: 0.04, grid: true };
    case 'scroll': return { l: 0.12, r: 0.12, t: 0.09, b: 0.09 };
    case 'ticket': return { l: 0.08, r: 0.08, t: 0.12, b: 0.08 };
    case 'letter-medieval': return { l: 0.1, r: 0.1, t: 0.08, b: 0.2 };
    case 'crumpled': return { l: 0.1, r: 0.1, t: 0.08, b: 0.08 };
    case 'letter-modern': return { l: 0.11, r: 0.11, t: 0.09, b: 0.08 };
    default: return { l: 0.12, r: 0.1, t: 0.09, b: 0.1 };
  }
}

/**
 * Desenha uma página (livro) ou a frente/verso de uma nota num canvas. `img` (Image carregada) substitui/ilustra.
 * opts: { index, side (1 = página direita, -1 = esquerda), total, img }
 */
export function drawPage(canvas, book, page, opts = {}) {
  const c = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const style = book.style || 'book';
  drawPaper(c, w, h, { paper: book.paper, style, seed: `${book.id}|${opts.index ?? 0}`, side: opts.side || 0 });
  const m = marginsOf(style);
  const box = { x: w * m.l, y: h * m.t, w: w * (1 - m.l - m.r), h: h * (1 - m.t - m.b), wRef: w };
  let fits = true;
  const img = opts.img;
  const text = page?.text || '';
  if (page?.img) {
    if (img) {
      // página digitalizada: ocupa a página toda se não houver texto; com texto, a imagem fica em cima
      const area = text.trim() ? { x: box.x, y: box.y, w: box.w, h: box.h * 0.55 } : { x: w * 0.03, y: h * 0.03, w: w * 0.94, h: h * 0.94 };
      const k = Math.min(area.w / img.width, area.h / img.height);
      const iw = img.width * k, ih = img.height * k;
      c.drawImage(img, area.x + (area.w - iw) / 2, area.y + (area.h - ih) / 2, iw, ih);
      if (text.trim()) { box.y += box.h * 0.6; box.h *= 0.4; }
    } else if (!text.trim()) {
      c.fillStyle = 'rgba(80,60,30,0.35)'; c.font = `${Math.round(w * 0.04)}px sans-serif`; c.textAlign = 'center';
      c.fillText(opts.loading === false ? '(imagem indisponível)' : 'carregando a página…', w / 2, h / 2);
      c.textAlign = 'left';
    }
  }
  if (text.trim()) {
    const lineGrid = m.grid ? h / 30 : null;
    fits = drawText(c, text, box, { font: book.font, ink: book.ink, size: book.size, base: style === 'ticket' ? 0.06 : style === 'book' ? 0.046 : 0.05, gridLine: lineGrid, lineH: 1.38 });
  }
  if (style === 'letter-medieval' && !(opts.index > 0)) drawSeal(c, w * 0.5, h * 0.9, w * 0.075, book.seal || '#9a1b1b'); // lacre só na frente
  if (style === 'book' && opts.total) { // número da página
    c.fillStyle = 'rgba(60,40,20,0.6)'; c.font = `${Math.round(w * 0.03)}px ${fontCss('serif')}`; c.textAlign = 'center';
    c.fillText(String((opts.index ?? 0) + 1), w / 2, h - h * 0.04);
    c.textAlign = 'left';
  }
  return fits;
}

/** Lacre de cera. */
export function drawSeal(c, x, y, r, color) {
  c.save();
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r * 1.1);
  g.addColorStop(0, shade(color, 1.35)); g.addColorStop(0.7, color); g.addColorStop(1, shade(color, 0.55));
  c.fillStyle = g;
  c.beginPath();
  for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2, rr = r * (1 + Math.sin(i * 2.7) * 0.08); c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.fill();
  c.strokeStyle = shade(color, 0.6); c.lineWidth = r * 0.08;
  c.beginPath(); c.arc(x, y, r * 0.62, 0, Math.PI * 2); c.stroke();
  c.fillStyle = shade(color, 0.6); c.font = `bold ${Math.round(r * 0.8)}px ${fontCss('medieval')}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('✠', x, y + r * 0.05);
  c.restore();
}
function shade(hex, k) {
  const n = parseInt(String(hex).slice(1), 16) || 0;
  const f = v => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

// ---------------------------------------------------------------- capas
/** Capa gerada (couro com título dourado) ou a imagem importada. which: 'front' | 'back' | 'inner' | 'spine'. */
export function drawCover(canvas, book, which = 'front', img = null) {
  const c = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  const color = book.coverColor || '#6b1d24';
  if (which === 'inner') { // guarda (papel colorido marmorizado)
    const r = rng(book.id + 'inner');
    c.fillStyle = shade(color, 1.25); c.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '255,240,210' : '30,10,10'},${0.05 + r() * 0.08})`; c.beginPath(); c.ellipse(r() * w, r() * h, 8 + r() * 40, 4 + r() * 18, r() * 3, 0, Math.PI * 2); c.fill(); }
    return;
  }
  if (img) { // capa importada: preenche (cover)
    const k = Math.max(w / img.width, h / img.height);
    const iw = img.width * k, ih = img.height * k;
    c.fillStyle = color; c.fillRect(0, 0, w, h);
    c.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
    return;
  }
  const r = rng(book.id + which);
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, shade(color, 1.15)); g.addColorStop(1, shade(color, 0.75));
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 1400; i++) { c.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)'; c.fillRect(r() * w, r() * h, 2, 2); }
  const gold = '#d9b45a';
  if (which === 'spine') {
    c.save(); c.translate(w / 2, h / 2); c.rotate(-Math.PI / 2);
    c.fillStyle = gold; c.font = `bold ${Math.round(w * 0.5)}px ${fontCss('serif')}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(book.title || '').slice(0, 40), 0, 0, h * 0.85);
    c.restore();
    for (const y of [0.08, 0.12, 0.88, 0.92]) { c.fillStyle = gold; c.fillRect(w * 0.1, h * y, w * 0.8, Math.max(2, h * 0.006)); }
    return;
  }
  c.strokeStyle = gold; c.lineWidth = Math.max(2, w * 0.008);
  c.strokeRect(w * 0.07, h * 0.05, w * 0.86, h * 0.9);
  c.lineWidth = Math.max(1, w * 0.003);
  c.strokeRect(w * 0.09, h * 0.065, w * 0.82, h * 0.87);
  if (which === 'front') {
    drawText(c, `# ${book.title || ''}`, { x: w * 0.14, y: h * 0.22, w: w * 0.72, h: h * 0.4, wRef: w }, { font: book.font === 'mono' ? 'serif' : (book.font || 'serif'), ink: gold, size: 1.5, align: 'center' });
    if (book.author) drawText(c, book.author, { x: w * 0.14, y: h * 0.78, w: w * 0.72, h: h * 0.1, wRef: w }, { font: 'serif', ink: gold, size: 0.9, align: 'center' });
    c.fillStyle = gold; c.font = `${Math.round(w * 0.12)}px ${fontCss('serif')}`; c.textAlign = 'center'; c.fillText('❦', w / 2, h * 0.68); c.textAlign = 'left';
  } else {
    c.fillStyle = gold; c.font = `${Math.round(w * 0.1)}px ${fontCss('serif')}`; c.textAlign = 'center'; c.fillText('✦', w / 2, h * 0.53); c.textAlign = 'left';
  }
}

// ---------------------------------------------------------------- texturas
/** CanvasTexture desenhada já (sem esperar imagens); quando a imagem chega, redesenha a mesma textura. */
export function makeTexture(w, h, draw, imgUrl = null) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  draw(canvas, null, true);
  if (imgUrl) loadImage(imgUrl).then(img => { draw(canvas, img, false); tex.needsUpdate = true; });
  return tex;
}
export function pageTexture(book, index, side, base = 768) {
  const { w, h } = pageSize(book.style, base);
  const page = book.pages?.[index] || null;
  return makeTexture(w, h, (cv, img, first) => drawPage(cv, book, page, { index, side, total: book.pages?.length, img, loading: first }), page?.img || null);
}
export function coverTexture(book, which, base = 640) {
  const { w, h } = pageSize('book', base);
  const url = which === 'front' ? book.cover : which === 'back' ? book.back : null;
  return makeTexture(which === 'spine' ? Math.round(w * 0.2) : w, h, (cv, img) => drawCover(cv, book, which, img), url);
}
