// V8 G7: zoom 4x da cabeça em perfil (dir 2) e ¾ (dir 1) para o preset PRE. Saída: <out>/z-<TAG>.png
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const PRE = process.env.PRE || 'durao';
const HAIR = process.env.HAIR || 'curly_short';
const SEED = +(process.env.SEED || 4242);
const TAG = process.env.TAG || 'x';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    globalThis.__G7SKIP = ${JSON.stringify((process.env.SKIP || "").split(",").filter(Boolean))};
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const P = C.FACE_PRESETS.find(p => p.id === ${JSON.stringify(PRE)});
    const cells = [];
    for (const d of [1, 2]) {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      r.name = ${JSON.stringify(PRE)}; r.seed = ${SEED}; r.base = P && P.sex === 'fem' ? 'fem' : 'masc';
      r.hair.style = ${JSON.stringify(HAIR)}; r.acc.hat = { id: 'none', color: '#1e1f24' }; r.clothes.outer = { id: 'none' };
      C.faceV2(r, ${SEED}, null, { presetId: ${JSON.stringify(PRE)} }); const rec = C.normalize(r);
      cells.push(I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: 448 }));
    }
    const topOf = cv => { const w = cv.width, h = cv.height; const d = cv.getContext('2d').getImageData(0, 0, w, h).data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) return y; return 0; };
    const y0 = Math.min(...cells.map(topOf));
    const k = 4, cw = Math.round(cells[0].width * 0.42 * k), ch = Math.round(cells[0].height * 0.27 * k);
    const sh = document.createElement('canvas'); sh.width = cw * 2 + 8; sh.height = ch;
    const g = sh.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = '#3b3750'; g.fillRect(0, 0, sh.width, sh.height);
    cells.forEach((cv, j) => g.drawImage(cv, cv.width * 0.29, Math.max(0, y0 - 4), cv.width * 0.42, cv.height * 0.27, j * (cw + 8), 0, cw, ch));
    return sh.toDataURL('image/png').split(',')[1];
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const p = outDir + '/z-' + TAG + '.png';
  writeFileSync(p, Buffer.from(r.r, 'base64'));
  return { pass: true, file: p };
};
