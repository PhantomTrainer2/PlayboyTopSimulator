// V9 (rostos): grade das 8 expressões para OLHAR (critério visual, não numérico).
// Uma linha por expressão: neutra, feliz, triste, raiva, surpresa, medo, nojo, deboche (smirk).
// Env: H=128|448 (tamanho do token; 448 = ampliado), COLS=4 (2 linhas de 4), SEED=a|b (a = base escura de cabelo
// comprido, b = base clara de cabelo curto, para não ajustar só a um rosto), TAG=texto do arquivo.
// Saída: <out>/face8-<SEED>-H<H>-<TAG>.png (grade 1:1 de corpo inteiro? não: só cabeça) e -zoom.png (cabeça ×3),
// e .json com métricas informativas (não são critério). node run.mjs http://localhost:3501 tests/v7face8_grid.mjs out/v7face8
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

const H = +(process.env.H || 128);
const COLS = +(process.env.COLS || 4);
const SEED = process.env.SEED || 'a';
const TAG = process.env.TAG || 'x';
const EXPRS = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'scared', 'disgusted', 'smirk'];
const LABEL = { neutral: 'neutra', happy: 'feliz', sad: 'triste', angry: 'raiva', surprised: 'surpresa', scared: 'medo', disgusted: 'nojo', smirk: 'deboche' };

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const H = ${H}, COLS = ${COLS}, SEED = ${JSON.stringify(SEED)}, EXPRS = ${JSON.stringify(EXPRS)}, LABEL = ${JSON.stringify(LABEL)};
    const clone = o => JSON.parse(JSON.stringify(o));
    const noHat = r => { r.acc.hat = { id: 'none', color: '#1e1f24' }; r.acc.mask = { id: 'none', color: '#14161c' }; r.acc.glasses = { id: 'none', color: '#14161c' }; r.clothes.outer = { id: 'none' }; r.clothes.top = { id: 'tshirt', color: '#e6e2d8' }; return r; };
    const base = SEED === 'b'
      ? (() => { const r = noHat(C.normalize(C.randomRecipe(777, { era: 'moderno' }))); r.body.skin = '#f3d2b3'; r.hair.style = 'crew'; r.hair.color = '#4a3424'; r.hair.facial = 'none'; r.face.eyeColor = '#4f7fa8'; return r; })()
      : (() => { const r = noHat(C.normalize(C.randomRecipe(4242, { era: 'moderno' }))); return r; })();
    base.face.fv = 2;
    const cells = [];
    for (const e of EXPRS) {
      const rec = clone(base); rec.face.expression = e; rec.name = e; rec.face.fv = 2;
      const cv = I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: H, expr: e === 'neutral' ? undefined : e });
      cells.push({ e, cv });
    }
    // recorte da cabeça (terço de cima do boneco), 1:1 e ×3 para olhar
    const headCrop = (cv, k) => {
      const w = cv.width, h = cv.height;
      const x0 = Math.round(w * 0.30), x1 = Math.round(w * 0.70), y0 = Math.round(h * 0.02), y1 = Math.round(h * 0.36);
      const c = document.createElement('canvas'); c.width = Math.round((x1 - x0) * k); c.height = Math.round((y1 - y0) * k);
      const g = c.getContext('2d'); g.imageSmoothingEnabled = k > 1 ? false : true;
      g.drawImage(cv, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
      return c;
    };
    const sheet = (k) => {
      const cw = headCrop(cells[0].cv, k).width, chh = headCrop(cells[0].cv, k).height, pad = 6, lab = 16;
      const rows = Math.ceil(cells.length / COLS);
      const out = document.createElement('canvas'); out.width = COLS * (cw + pad); out.height = rows * (chh + pad + lab);
      const g = out.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, out.width, out.height);
      g.font = '12px sans-serif'; g.fillStyle = '#fff';
      cells.forEach((c, i) => { const x = (i % COLS) * (cw + pad), y = Math.floor(i / COLS) * (chh + pad + lab); g.fillText(LABEL[c.e], x + 2, y + 12); g.drawImage(headCrop(c.cv, k), x, y + lab); });
      return out.toDataURL('image/png').split(',')[1];
    };
    // métricas informativas: diferença média de luminância entre o recorte de cada expressão e a neutra
    const lum = (cv) => { const c = headCrop(cv, 1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const a = []; for (let i = 0; i < d.length; i += 4) a.push(0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]); return a; };
    const L0 = lum(cells[0].cv);
    const diffs = Object.fromEntries(cells.slice(1).map(c => { const L1 = lum(c.cv); let s = 0; for (let i = 0; i < L0.length; i++) s += Math.abs(L0[i] - L1[i]); return [c.e, +(s / L0.length).toFixed(2)]; }));
    return { H, SEED, sheet1: sheet(1), sheetZ: sheet(3), lumDiffVsNeutral: diffs };
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const { sheet1, sheetZ, lumDiffVsNeutral, H: h } = r.r;
  const b0 = `${outDir}/face8-${SEED}-H${h}-${TAG}`;
  writeFileSync(`${b0}.png`, Buffer.from(sheet1, 'base64'));
  writeFileSync(`${b0}-zoom.png`, Buffer.from(sheetZ, 'base64'));
  writeFileSync(`${b0}.json`, JSON.stringify({ H: h, SEED, lumDiffVsNeutral_info: lumDiffVsNeutral }, null, 2));
  return { pass: true, file: `${b0}.png`, zoom: `${b0}-zoom.png`, lumDiffVsNeutral_info: lumDiffVsNeutral };
};
