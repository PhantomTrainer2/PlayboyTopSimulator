// Personagem a partir de PNG (pacote P): motor que roda no worker (ou na thread principal, se não houver
// worker com WebGL2): carrega a imagem, monta o boneco (model.js), guarda a malha/atlas na GPU e desenha
// quadros (pose + vista) devolvendo ImageBitmap. Também faz o recorte do fundo e a leitura do esqueleto
// para o assistente.
import { removeBackground, detectSkeleton, contentBox, hasCutout, wandErase } from './analyze.js';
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
/** Recorta o fundo (se preciso) e lê o esqueleto. img: {w,h,data}. opts: { tolerance, force } */
export function cutoutAndDetect(img, opts = {}) {
  const already = hasCutout(img);
  let out = img;
  if (opts.force || (!already && opts.remove !== false)) out = removeBackground(img, { tolerance: opts.tolerance ?? null, holes: opts.holes !== false });
  const det = detectSkeleton(out);
  return { img: { w: out.w, h: out.h, data: out.data }, det, hadAlpha: already, tol: out.tol ?? null };
}
export { removeBackground, detectSkeleton, wandErase, hasCutout };
