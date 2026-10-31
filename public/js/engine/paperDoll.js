// Boneco 2D — fachada de compatibilidade. O personagem agora é o 2.5D pintado de
// public/js/characters/* (mídia de token 'doll', 8 lados, ~40 animações, expressões).
// Mantém os nomes antigos para quem ainda importa daqui (macros, módulos antigos).
import { OPTIONS as OPT, DEFAULT_RECIPE as DEF, normalize as norm, randomRecipe as rnd, fromLegacy } from '../characters/catalog.js';
import { paintFrame, paintPortrait, prepare, FRAME, solidify } from '../characters/painter.js';
import { ANIMS as A } from '../characters/anims.js';
import { DIR_THETA } from '../characters/frames.js';

export const OPTIONS = OPT;
export const DEFAULT_RECIPE = DEF;
export const ANIMS = A;
export const normalize = norm;
export const randomRecipe = rnd;
export { fromLegacy };
/** Quadro de referência antigo (224×320) — mantido para quem desenhava em escala fixa. */
export const DESIGN_W = Math.round(320 * FRAME.aspect);
export const DESIGN_H = 320;
const VIEW_THETA = { front: DIR_THETA[0], back: DIR_THETA[4], side: DIR_THETA[2], left: DIR_THETA[2], right: DIR_THETA[6] };

/** Desenha um quadro (vista 'front'|'back'|'side'|θ em rad) na origem do ctx. */
export function drawFrame(ctx, recipe, view = 'front', anim = 'idle', frame = 0, { scale = 1 } = {}) {
  const H = Math.round(DESIGN_H * scale), W = Math.round(DESIGN_W * scale);
  paintFrame(ctx, prepare(norm(recipe)), { theta: typeof view === 'number' ? view : VIEW_THETA[view] ?? 0, anim, frame, W, H });
}

/** Retrato (canvas). */
export function renderPortrait(recipe, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paintPortrait(c, norm(recipe), size);
  return c;
}

/** Folha de sprites no formato antigo (exportação para outros programas). */
export function renderSheet(recipe, view = 'front', { scale = 1, anims = ['idle', 'walk', 'attack', 'death'], cols = 8 } = {}) {
  const P = prepare(norm(recipe));
  const fw = Math.round(DESIGN_W * scale), fh = Math.round(DESIGN_H * scale);
  const rows = [];
  for (const a of anims) { const n = A[a]?.frames || 8; rows.push({ a, n: Math.min(n, cols * 2) }); }
  const totalRows = rows.reduce((s, r) => s + Math.ceil(r.n / cols), 0);
  const c = document.createElement('canvas');
  c.width = fw * cols; c.height = fh * totalRows;
  const ctx = c.getContext('2d');
  const tmp = document.createElement('canvas'); tmp.width = fw; tmp.height = fh;
  const tctx = tmp.getContext('2d');
  const animations = {};
  let idx = 0;
  for (const { a, n } of rows) {
    const from = idx;
    for (let f = 0; f < n; f++, idx++) {
      tctx.setTransform(1, 0, 0, 1, 0, 0); tctx.clearRect(0, 0, fw, fh);
      paintFrame(tctx, P, { theta: VIEW_THETA[view] ?? 0, anim: a, frame: Math.round(f * (A[a]?.frames || n) / n), W: fw, H: fh });
      solidify(tctx, tmp);
      ctx.drawImage(tmp, (idx % cols) * fw, Math.floor(idx / cols) * fh);
    }
    idx = Math.ceil(idx / cols) * cols;
    animations[a] = { from, to: from + n - 1, fps: A[a]?.fps || 10, loop: !!A[a]?.loop };
  }
  return { canvas: c, cols, rows: totalRows, frameW: fw, frameH: fh, fps: 10, animations };
}
