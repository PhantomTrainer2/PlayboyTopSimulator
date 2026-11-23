// W2 G3 (2): folha de calçados — pés em close (metade de baixo do corpo, render a 520 px) de frente (dir 0),
// lado (dir 2) e ¾ (dir 1), uma linha por tipo de calçado. Grava <outDir>/w2g3_shoes.png.
// Uso: node run.mjs http://localhost:3695 tests/w2G3_shoe_sheet.mjs out/w2g3
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { mainEval } from '../lib.mjs';

const SHOES = ['barefoot', 'sneakers', 'boots', 'combat_boots', 'dress_shoes', 'heels', 'sandals', 'med_boots', 'tall_boots', 'chelsea'];
const DIRS = [0, 2, 1];

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const SHOES = ${JSON.stringify(SHOES)}, DIRS = ${JSON.stringify(DIRS)};
    const H = 520, W = 300, CROP = 0.2, LAB = 26;           // recorte: 20% de baixo do quadro (pés)
    const cw = W, ch = Math.round(H * CROP * 1.0);
    const out = document.createElement('canvas');
    out.width = cw * DIRS.length; out.height = (ch + LAB) * SHOES.length;
    const g = out.getContext('2d');
    g.fillStyle = '#e9e4da'; g.fillRect(0, 0, out.width, out.height);
    const info = {};
    SHOES.forEach((sid, row) => {
      const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      rec.name = sid; rec.seed = 42; rec.base = 'masc';
      rec.clothes.shoes = { id: sid, color: '' };
      const def = C.outfitById ? C.outfitById('shoes', sid) : null;
      if (def && def.color) rec.clothes.shoes.color = def.color;
      const n = C.normalize(rec);
      info[sid] = { id: n.clothes.shoes.id, ok: !!def };
      DIRS.forEach((dir, col) => {
        const cv = I.renderFrame(n, { dir, anim: 'idle', frame: 0, height: H, expr: 'neutral' });
        const sy = Math.round(cv.height * (1 - CROP));
        const sh = cv.height - sy;
        const x = col * cw + (cw - Math.min(cw, cv.width)) / 2;
        g.drawImage(cv, 0, sy, cv.width, sh, col * cw, row * (ch + LAB) + LAB, cw, Math.round(ch));
      });
      g.fillStyle = '#2a2622'; g.font = '14px sans-serif';
      g.fillText(sid + '  (frente | lado | ¾)', 6, row * (ch + LAB) + 17);
    });
    return { info, dataUrl: out.toDataURL('image/png'), w: out.width, h: out.height };
  `, 300000);
  if (!r.ok) return { error: r.e };
  const { info, dataUrl, w, h } = r.r;
  const file = path.join(outDir, 'w2g3_shoes.png');
  writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
  return { file, size: [w, h], info };
};
