// W2 G3 (1): folha de corpo inteiro por tipo de corpo — frente (dir 0), ¾ (dir 1) e costas (dir 4), lado a lado.
// Só renderiza com renderFrame (sem arena). Grava PNG em <outDir>/w2g3_body_<rotulo>.png.
// Uso: node run.mjs http://localhost:3695 tests/w2G3_body_sheet.mjs out/w2g3_body
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { mainEval } from '../lib.mjs';

const TYPES = ['medio', 'magro', 'atletico', 'robusto', 'idoso', 'crianca'];
const DIRS = [0, 1, 4];

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const TYPES = ${JSON.stringify(TYPES)}, DIRS = ${JSON.stringify(DIRS)};
    const H = 300, W = 210, LAB = 28;
    const out = document.createElement('canvas');
    out.width = W * DIRS.length; out.height = (H + LAB) * TYPES.length;
    const g = out.getContext('2d');
    g.fillStyle = '#e9e4da'; g.fillRect(0, 0, out.width, out.height);
    const info = {};
    TYPES.forEach((t, row) => {
      const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      rec.name = t; rec.seed = 42; rec.base = 'masc';
      C.applyBodyType(rec, t);
      const n = C.normalize(rec);
      info[t] = { height: n.body.height, age: n.body.age, legs: n.body.legs, neck: n.body.neck };
      DIRS.forEach((dir, col) => {
        const cv = I.renderFrame(n, { dir, anim: 'idle', frame: 0, height: H, expr: 'neutral' });
        const x = col * W + (W - cv.width) / 2, y = row * (H + LAB) + LAB;
        g.drawImage(cv, x, y, cv.width, cv.height);
      });
      g.fillStyle = '#2a2622'; g.font = '16px sans-serif';
      g.fillText(t + '  h=' + n.body.height + ' m', 8, row * (H + LAB) + 19);
    });
    return { info, dataUrl: out.toDataURL('image/png'), w: out.width, h: out.height };
  `, 240000);
  if (!r.ok) return { error: r.e };
  const { info, dataUrl, w, h } = r.r;
  const file = path.join(outDir, 'w2g3_body_tipos.png');
  writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
  return { file, size: [w, h], info };
};
