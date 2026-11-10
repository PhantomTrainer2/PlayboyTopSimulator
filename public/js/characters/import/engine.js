// Personagem a partir de PNG (pacote P): motor que roda no worker (ou na thread principal, se não houver
// worker com WebGL2): carrega a imagem, monta o boneco (model.js), guarda a malha/atlas na GPU e desenha
// quadros (pose + vista) devolvendo ImageBitmap. Também faz o recorte do fundo e a leitura do esqueleto
// para o assistente.
import { removeBackground, detectSkeleton, contentBox, hasCutout, wandErase, borderColors, autoTolerance, alphaStats } from './analyze.js';
import { grabCut } from './grabcut.js';
import { buildModel } from './model.js';
import { poseBones, skin, project, sideBlend } from './pose.js';
import { BONES } from './model.js';
import { hashStr } from './geom.js';

const BONEIDX = Object.fromEntries(BONES.map((n, i) => [n, i]));
export const accKeyOf = list => (list && list.length ? 'a' + hashStr(JSON.stringify(list)).toString(36) : '');
import { PuppetGL } from './gl.js';

const mkCanvas = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));

async function loadBitmap(src) {
  if (!src) return null;
  if (typeof src !== 'string') return src; // já é ImageBitmap/canvas
  const res = await fetch(src);
  if (!res.ok) throw new Error('imagem não encontrada: ' + src);
  const blob = await res.blob();
  return createImageBitmap(blob);
}

/** Pixels (RGBA) de um bitmap, opcionalmente redimensionado. */
export function pixelsOf(bmp, w = bmp.width, h = bmp.height) {
  const c = mkCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h);
  return { w, h, data: d.data };
}

export class PuppetEngine {
  constructor() {
    this.canvas = mkCanvas(64, 64);
    this.gl = new PuppetGL(this.canvas);
    this.models = new Map();
    this.buf = new Map();
    this.accSets = new Map();
  }

  /** Gera (uma vez) os adesivos de uma lista de acessórios. */
  async ensureAcc(list) {
    const k = accKeyOf(list);
    if (!k || this.accSets.has(k)) return k;
    const { buildAccessorySet } = await import('./accSprites.js');
    if (this.accSets.has(k)) return k;
    const set = buildAccessorySet(list);
    this.gl.setSprites(k, set.atlas);
    set.atlas = null;
    this.accSets.set(k, set);
    if (this.accSets.size > 16) { const old = this.accSets.keys().next().value; this.accSets.delete(old); this.gl.removeSprites(old); }
    if (!this._place) this._place = (await import('./accSprites.js')).placeAccessories;
    return k;
  }

  /**
   * spec: { src (url|bitmap), joints {nome:[u,v]} (0..1 na imagem), shape, back (url|bitmap), backFlip (padrão true),
   *         maxBodyPx (padrão 900) }
   */
  async load(key, spec) {
    const bmp = await loadBitmap(spec.src);
    const J0 = spec.joints;
    // altura do corpo na imagem original → escala de trabalho
    const bodyPx = Math.max(16, (1 - J0.headTop[1]) * bmp.height);
    const k = Math.min(1, (spec.maxBodyPx || 900) / bodyPx);
    const w = Math.max(8, Math.round(bmp.width * k)), h = Math.max(8, Math.round(bmp.height * k));
    const img = pixelsOf(bmp, w, h);
    const J = {};
    for (const [n, p] of Object.entries(J0)) J[n] = [p[0] * w, p[1] * h];
    let back = null;
    if (spec.back) {
      try { back = alignBack(img, pixelsOf(await loadBitmap(spec.back)), spec.backFlip !== false); }
      catch (err) { console.warn('[png→personagem] costas', err); }
    }
    let profile = null;
    if (spec.side) {
      try { profile = alignProfile(img, pixelsOf(await loadBitmap(spec.side)), !!spec.sideFlip, J); }
      catch (err) { console.warn('[png→personagem] lado', err); }
    }
    const hemY = Number.isFinite(spec.hem) ? spec.hem * h : null;
    const strokes = (spec.strokes || []).map(st => ({ part: st.part, r: st.r * h, pts: st.pts.map(p => [p[0] * w, p[1] * h]) }));
    const model = buildModel(img, J, { shape: spec.shape, back, hemY, strokes, profile });
    model.mesh.nv = model.mesh.pos.length / 3;
    this.gl.addMesh(key, model.mesh, model.atlas);
    const atlas = spec.debug ? model.atlas : null;
    model.atlas = null; // já está na GPU
    this.models.set(key, model);
    this.buf.set(key, { pos: new Float32Array(model.mesh.nv * 3), clip: new Float32Array(model.mesh.nv * 3), side: new Float32Array(model.mesh.nv * 2) });
    const labels = spec.keepLabels || spec.debug ? model.labels : null;
    model.labels = null;
    return { rig: model.rig, info: model.info, labels, atlas };
  }

  has(key) { return this.models.has(key); }
  drop(key) { this.gl.removeModel(key); this.models.delete(key); this.buf.delete(key); }

  /** Desenha a pose na vista θ. req: { theta, pose, W, H, adjust, layout } → canvas (o chamador copia/transfere). */
  draw(key, req) {
    const m = this.models.get(key);
    if (!m) return false;
    const b = this.buf.get(key);
    const bones = poseBones(m.rig, req.pose || {});
    skin(m, bones, b.pos);
    // V6 (8): a aba fina do tronco/coxa (área atrás do braço na imagem) só serve de frente/costas; no ¾ e no perfil
    // ela aparecia como um bloco de roupa "cortando" o braço de trás — recolhe para a borda própria
    const F = m.mesh.fin;
    if (F) {
      const sa = Math.abs(Math.sin(req.theta || 0));
      const k = sa <= 0.3 ? 0 : sa >= 0.62 ? 1 : (t => t * t * (3 - 2 * t))((sa - 0.3) / 0.32);
      if (k > 0) {
        const P = b.pos;
        for (let i = 0; i < F.length; i += 2) {
          const o = F[i] * 3, q = F[i + 1] * 3;
          P[o] += (P[q] - P[o]) * k; P[o + 1] += (P[q + 1] - P[o + 1]) * k; P[o + 2] += (P[q + 2] - P[o + 2]) * k;
        }
      }
    }
    project(b.pos, req.theta || 0, { ...(req.layout || {}), aspect: req.W / req.H }, b.clip);
    sideBlend(m, bones, req.theta || 0, b.side);
    let sprites = null;
    const ak = accKeyOf(req.acc);
    const set = ak && this.accSets.get(ak);
    if (set && this._place) { const q = this._place(set, m.rig, bones, req.theta || 0, { ...(req.layout || {}), aspect: req.W / req.H }, BONEIDX); sprites = { key: ak, ...q }; }
    this.gl.render(req.W, req.H, [{ key, clip: b.clip, side: b.side, adjust: req.adjust, hide: req.hide, sprites }]);
    return true;
  }

  /** Quadro como ImageBitmap (worker: transferível). */
  frame(key, req) {
    if (!this.draw(key, req)) return null;
    if (this.canvas.transferToImageBitmap) return this.canvas.transferToImageBitmap();
    const c = mkCanvas(req.W, req.H);
    c.getContext('2d').drawImage(this.canvas, 0, 0);
    return c;
  }
}

/** Alinha a imagem de costas à de frente (mesma altura e centro; espelhada: as costas são vistas por trás). */
export function alignBack(front, back, flip = true) {
  const fb = contentBox(front, 100), bb = contentBox(back, 100);
  if (!fb || !bb) return null;
  const s = fb.h / bb.h;
  const out = { w: front.w, h: front.h, data: new Uint8ClampedArray(front.w * front.h * 4) };
  const fcx = (fb.x0 + fb.x1 + 1) / 2, bcx = (bb.x0 + bb.x1 + 1) / 2;
  for (let y = fb.y0; y <= fb.y1; y++) {
    const sy = Math.floor(bb.y0 + (y - fb.y0 + 0.5) / s);
    if (sy < 0 || sy >= back.h) continue;
    for (let x = 0; x < front.w; x++) {
      let dx = (x + 0.5 - fcx) / s;
      if (flip) dx = -dx;
      const sx = Math.floor(bcx + dx);
      if (sx < 0 || sx >= back.w) continue;
      const i = (sy * back.w + sx) * 4, o = (y * front.w + x) * 4;
      out.data[o] = back.data[i]; out.data[o + 1] = back.data[i + 1]; out.data[o + 2] = back.data[i + 2]; out.data[o + 3] = back.data[i + 3];
    }
  }
  return out;
}

/**
 * Alinha a imagem de LADO (perfil, personagem olhando para a esquerda da imagem = vista do lado esquerdo dele)
 * às linhas da imagem de frente: mesma altura (topo → sola). Devolve { w, h, data, cx } com h = altura da frente
 * e cx = centro do corpo (meio do quadril de frente a costas) em px.
 */
export function alignProfile(front, side, flip, J) {
  const fb = contentBox(front, 100), sb = contentBox(side, 100);
  if (!fb || !sb) return null;
  const s = (fb.y1 - fb.y0 + 1) / (sb.y1 - sb.y0 + 1);
  const W = Math.ceil((sb.x1 - sb.x0 + 1) * s) + 8;
  const out = { w: W, h: front.h, data: new Uint8ClampedArray(W * front.h * 4), cx: 0 };
  for (let y = fb.y0; y <= fb.y1; y++) {
    const sy = Math.min(side.h - 1, Math.floor(sb.y0 + (y - fb.y0 + 0.5) / s));
    for (let x = 0; x < W; x++) {
      let sx = Math.floor(sb.x0 + (x - 4 + 0.5) / s);
      if (flip) sx = sb.x1 - (sx - sb.x0);
      if (sx < sb.x0 || sx > sb.x1) continue;
      const i = (sy * side.w + sx) * 4, o = (y * W + x) * 4;
      out.data[o] = side.data[i]; out.data[o + 1] = side.data[i + 1]; out.data[o + 2] = side.data[i + 2]; out.data[o + 3] = side.data[i + 3];
    }
  }
  // centro do corpo na altura do quadril
  const hy = Math.round(J.pelvis[1]);
  let a = -1, b = -1;
  for (let x = 0; x < W; x++) if (out.data[(hy * W + x) * 4 + 3] > 100) { if (a < 0) a = x; b = x; }
  out.cx = a >= 0 ? (a + b) / 2 : W / 2;
  return out;
}

// ---------------------------------------------------------------- análise (assistente)
/** Recorta o fundo (se preciso) e lê o esqueleto. img: {w,h,data}. opts: { tolerance, force, smart } */
export function cutoutAndDetect(img, opts = {}) {
  const already = hasCutout(img);
  let out = img, smart = false;
  // V7: imagem com "moldura" transparente (oval/vinheta de foto) ainda tem o fundo dentro → recorte inteligente
  const vign = already && !opts.force && opts.remove !== false && isVignette(img);
  if (opts.smart || vign) { const r = smartCut(img); if (r) { out = r; smart = true; } }
  else if (opts.force || (!already && opts.remove !== false)) {
    out = removeBackground(img, { tolerance: opts.tolerance ?? null, holes: opts.holes !== false });
    // V7: o preenchimento a partir das bordas falhou (fundo de foto/degradê comia o personagem; fundo desenhado
    // sobrava inteiro) → recorte inteligente (modelos de cor + corte mínimo)
    if (!Number.isFinite(opts.tolerance) && cutoutLooksBad(out)) { const r = smartCut(img); if (r && !cutoutLooksBad(r)) { out = r; smart = true; } }
  }
  const det = detectSkeleton(out);
  return { img: { w: out.w, h: out.h, data: out.data }, det, hadAlpha: already, tol: out.tol ?? null, smart, vignette: vign };
}
/** V7: recorte suspeito: quase nada sobrou, quase tudo sobrou ou o que sobrou encosta muito na borda. */
export function cutoutLooksBad(img) {
  const s = alphaStats(img); // transparent/border = fração com alfa < 200
  const fg = 1 - s.transparent, touch = 1 - s.border;
  return fg < 0.035 || fg > 0.58 || touch > 0.22;
}
/** V7: moldura transparente lisa e convexa (oval/retângulo) cobrindo boa parte da imagem — não é um recorte. */
export function isVignette(img) {
  const { w, h, data } = img;
  const L = [], Rr = [];
  let n = 0;
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 128) { n++; if (a < 0) a = x; b = x; }
    if (a >= 0) { L.push([a, y]); Rr.push([b + 1, y]); }
  }
  if (n < w * h * 0.4 || L.length < 8) return false;
  // casco convexo (cadeia monótona) das pontas de cada linha
  const pts = [...L, ...Rr].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const hull = [...lo.slice(0, -1), ...up.slice(0, -1)];
  let A = 0; for (let i = 0; i < hull.length; i++) { const p = hull[i], q = hull[(i + 1) % hull.length]; A += p[0] * q[1] - q[0] * p[1]; }
  return n / Math.max(1, Math.abs(A) / 2) >= 0.93;
}
/** V7: recorte inteligente; a faixa da borda (ou da moldura) só vale como fundo certo se tiver cor de fundo. */
export function smartCut(img) {
  const one = im => {
    const ring = ringColors(im);
    const tol = ring.tol;
    const near = (r, g, b) => ring.colors.some(c => Math.hypot(r - c[0], g - c[1], b - c[2]) / 441 < tol);
    const r = grabCut(im, { bgSeed: ring.colors.length ? near : null });
    return r && r.gc.fg > 0.01 ? r : null;
  };
  const r = one(img);
  if (!r || !cutoutLooksBad(r)) return r;
  // moldura lisa em volta de um fundo desenhado (quadro, margem branca): recorta por dentro da moldura e tenta de
  // novo — agora a faixa de fora é o próprio fundo desenhado
  const box = contentBox(r, 24);
  if (!box) return r;
  const { w, h } = img, mx = Math.max(2, Math.round(Math.min(w, h) * 0.008));
  const inset = [box.x0 >= mx, box.y0 >= mx, box.x1 <= w - 1 - mx, box.y1 <= h - 1 - mx].filter(Boolean).length;
  if (inset < 3) return r;
  const x0 = box.x0 + 2, y0 = box.y0 + 2, cw = box.w - 4, ch = box.h - 4;
  if (cw < 32 || ch < 32) return r;
  const crop = { w: cw, h: ch, data: new Uint8ClampedArray(cw * ch * 4) };
  for (let y = 0; y < ch; y++) crop.data.set(img.data.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + cw) * 4), y * cw * 4);
  const r2 = one(crop);
  if (!r2 || cutoutLooksBad(r2)) return r;
  const out = { w, h, data: new Uint8ClampedArray(w * h * 4), gc: r2.gc };
  for (let y = 0; y < ch; y++) out.data.set(r2.data.subarray(y * cw * 4, (y + 1) * cw * 4), ((y0 + y) * w + x0) * 4);
  return out;
}
/** Cores do fundo na faixa de fora (borda da imagem ou pixels firmes encostados no transparente). */
function ringColors(img) {
  const { w, h, data } = img;
  const op = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] > 128;
  const cols = [];
  const step = Math.max(1, Math.floor((w + h) / 700));
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    if (!op(x, y)) continue;
    const edge = x < 2 || y < 2 || x >= w - 2 || y >= h - 2 || !op(x - 3, y) || !op(x + 3, y) || !op(x, y - 3) || !op(x, y + 3);
    if (!edge) continue;
    const i = (y * w + x) * 4; cols.push([data[i], data[i + 1], data[i + 2]]);
  }
  if (cols.length < 16) return { colors: [], tol: 0.1 };
  // reaproveita o k-médias da borda montando uma "imagem" de uma linha só com as cores da faixa
  const line = { w: cols.length, h: 1, data: new Uint8ClampedArray(cols.length * 4) };
  cols.forEach((c, k) => { line.data[k * 4] = c[0]; line.data[k * 4 + 1] = c[1]; line.data[k * 4 + 2] = c[2]; line.data[k * 4 + 3] = 255; });
  const colors = borderColors(line, 5);
  return { colors, tol: Math.min(0.16, Math.max(0.06, autoTolerance(line, colors) * 0.8)) };
}
export { removeBackground, detectSkeleton, wandErase, hasCutout };
