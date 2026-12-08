// Worker de pintura: recebe receitas e pedidos de quadro, pinta num OffscreenCanvas e devolve
// um ImageBitmap (transferido, sem cópia). Mantém a thread principal livre para o 3D.
import { paintFrame, prepare, solidify } from './painter.js';

const recipes = new Map();
const canvases = new Map();

function canvasFor(w, h) {
  const k = w + 'x' + h;
  let c = canvases.get(k);
  if (!c) { c = new OffscreenCanvas(w, h); canvases.set(k, c); }
  return c;
}

self.onmessage = e => {
  const m = e.data;
  try {
    if (m.t === 'recipe') {
      recipes.set(m.rk, prepare(m.recipe));
      if (recipes.size > 48) recipes.delete(recipes.keys().next().value);
      return;
    }
    if (m.t === 'forget') { recipes.delete(m.rk); return; }
    if (m.t === 'frame') {
      const P = recipes.get(m.rk);
      if (!P) { self.postMessage({ t: 'miss', id: m.id, rk: m.rk }); return; }
      const t0 = performance.now();
      const cv = canvasFor(m.W, m.H);
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, m.W, m.H);
      paintFrame(ctx, P, { theta: m.theta, anim: m.anim, frame: m.frame, expr: m.expr, W: m.W, H: m.H, armed: m.armed, noWeapons: m.noWeapons, limbs: m.limbs || '', flash: m.flash || '', aim: m.aim || '', held: m.held || '', auto: true, shadow: !!m.shadow }); // V7 (1): mira · V8 (4.1a): quadro por receita · (4.1d) sombra só se pedida
      solidify(ctx, cv);
      const bmp = cv.transferToImageBitmap();
      self.postMessage({ t: 'frame', id: m.id, bmp, ms: performance.now() - t0 }, [bmp]);
    }
  } catch (err) {
    self.postMessage({ t: 'err', id: m.id, msg: String(err && err.stack || err) });
  }
};
