// V7 face5: matriz 8x8 das expressões (mesma métrica de forma de v7z_face_grid: luminância normalizada do recorte do
// rosto, diferença média absoluta). Diagnóstico: aponta o par mais parecido (o mínimo). Sem pass/fail.
import { mainEval } from '../lib.mjs';
const EXPRS = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'scared', 'disgusted', 'smirk'];
export default async ({ page, base }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const EXPRS = ${JSON.stringify(EXPRS)};
    const clone = o => JSON.parse(JSON.stringify(o));
    const noHat = r => { r.acc.hat = { id: 'none', color: '#1e1f24' }; r.acc.mask = { id: 'none', color: '#14161c' }; r.acc.glasses = { id: 'none', color: '#14161c' }; r.clothes.outer = { id: 'none' }; r.clothes.top = { id: 'tshirt', color: '#e6e2d8' }; return r; };
    const faceCrop = cv => { const w = cv.width, h = cv.height; const k = document.createElement('canvas'); k.width = Math.round(w * 0.28); k.height = Math.round(h * 0.20); k.getContext('2d').drawImage(cv, Math.round(w * 0.36), Math.round(h * 0.10), k.width, k.height, 0, 0, k.width, k.height); return k; };
    const gray = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, g = []; for (let i = 0; i < d.length; i += 4) g.push(0.3 * d[i] + 0.59 * d[i+1] + 0.11 * d[i+2]); const m = g.reduce((a, b) => a + b, 0) / g.length; const sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length) || 1; return g.map(v => (v - m) / sd); };
    const shapeDist = (A, B) => { let s = 0; const n = Math.min(A.length, B.length); for (let i = 0; i < n; i++) s += Math.abs(A[i] - B[i]); return s / n; };
    const base = noHat(C.normalize(C.randomRecipe(4242, { era: 'moderno' })));
    const G = [];
    for (const e of EXPRS) { const r = clone(base); r.face.expression = e; const cv = I.renderFrame(C.normalize(r), { dir: 0, anim: 'idle', frame: 0, height: 448, expr: e }); G.push(gray(faceCrop(cv))); }
    const M = EXPRS.map((a, i) => EXPRS.map((b, j) => +shapeDist(G[i], G[j]).toFixed(3)));
    const pairs = []; for (let i = 0; i < EXPRS.length; i++) for (let j = i + 1; j < EXPRS.length; j++) pairs.push([M[i][j], EXPRS[i] + ' x ' + EXPRS[j]]);
    pairs.sort((a, b) => a[0] - b[0]);
    return { M, smallest: pairs.slice(0, 6), mean: +(pairs.reduce((a, p) => a + p[0], 0) / pairs.length).toFixed(3) };
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  return { pass: true, ...r.r };
};
