// Worker de pintura: recebe receitas e pedidos de quadro, pinta num OffscreenCanvas e devolve
// um ImageBitmap (transferido, sem cópia). Mantém a thread principal livre para o 3D.
import { paintFrame, prepare, solidify } from './painter.js';

const recipes = new Map();
const canvases = new Map();
const cut = new OffscreenCanvas(1, 1), cutCtx = cut.getContext('2d', { willReadFrequently: true });

/** V9 (1.3): retângulo pintado do quadro [x, y, w, h] (folga de 1 px), ou null se vazio. O boneco ocupa ~1/4 do quadro: o resto é transparente. */
function paintedBox(ctx, W, H) {
  const px = new Uint32Array(ctx.getImageData(0, 0, W, H).data.buffer);
  let y0 = 0, y1 = H - 1, x0 = W, x1 = -1;
  const empty = y => { for (let i = y * W, n = i + W; i < n; i++) if (px[i]) return false; return true; };
  while (y0 < H && empty(y0)) y0++;
  if (y0 >= H) return null;
  while (y1 > y0 && empty(y1)) y1--;
  for (let y = y0; y <= y1; y++) {
    const r = y * W;
    for (let x = 0; x < x0; x++) if (px[r + x]) { x0 = x; break; }
    for (let x = W - 1; x > x1; x--) if (px[r + x]) { x1 = x; break; }
  }
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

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
      if (recipes.size > 400) recipes.delete(recipes.keys().next().value); // V9 (1.3): era 48 (cidade tem ~230 receitas: pedia de novo e repreparava)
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
      const box = m.crop ? paintedBox(ctx, m.W, m.H) : null; // V9 (1.3): só o retângulo pintado vai para o cache (mesmos pixels, ~4× menos memória)
      if (box) {
        cut.width = box[2]; cut.height = box[3];
        cutCtx.drawImage(cv, -box[0], -box[1]);
        const bmp = cut.transferToImageBitmap();
        self.postMessage({ t: 'frame', id: m.id, bmp, box, W: m.W, H: m.H, ms: performance.now() - t0 }, [bmp]);
        return;
      }
      const bmp = cv.transferToImageBitmap();
      self.postMessage({ t: 'frame', id: m.id, bmp, ms: performance.now() - t0 }, [bmp]);
    }
  } catch (err) {
    self.postMessage({ t: 'err', id: m.id, msg: String(err && err.stack || err) });
  }
};
