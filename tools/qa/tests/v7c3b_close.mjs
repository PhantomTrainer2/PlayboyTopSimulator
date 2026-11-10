// V7 pacote C3b (item 46): close de mãos e pés do boneco pintado (frente, ¾, perfil; parado e andando).
// Recorta a região das mãos e dos pés de um quadro de 1400 px e monta uma grade ampliada. Sem pass/fail: é para OLHAR.
//   TAG=nome (sufixo do PNG). Saída: <out>/close-<TAG>.png
// node run.mjs http://localhost:3407 tests/v7c3b_close.mjs out/v7c3b_close
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export default async ({ page, base, outDir }) => {
  const TAG = process.env.TAG || 'x';
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const recs = [['padrão', C.DEFAULT_RECIPE]];
    const fem = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); fem.base = 'fem'; Object.assign(fem.body, C.BASE_PRESETS.fem.body); Object.assign(fem.face, C.BASE_PRESETS.fem.face); fem.hair.style = 'long'; fem.hair.facial = 'none'; fem.hair.color = '#6e4a2a'; fem.clothes.outer = { id: 'none' }; fem.clothes.top = { id: 'blouse', color: '#c0352d' };
    recs.push(['padrão fem', fem]);
    const CW = 300, CH = 230, PAD = 4;
    const rowsList = [];
    for (const [label, rec] of recs) for (const [anim, frame] of [['idle', 0], ['walk', 3]]) {
      rowsList.push({ label: label + ' ' + anim, cells: [] });
      const row = rowsList[rowsList.length - 1];
      for (const dir of [0, 1, 2]) {
        const cv = I.renderFrame(rec, { dir, anim, frame, height: 1400 });
        row.cells.push({ src: cv, dir, part: 'mãos' });
        row.cells.push({ src: cv, dir, part: 'pés' });
      }
    }
    const out = document.createElement('canvas');
    const cols = 6, rowsN = rowsList.length;
    out.width = cols * (CW + PAD) + 10; out.height = rowsN * (CH + PAD + 16) + 10;
    const g = out.getContext('2d'); g.fillStyle = '#556'; g.fillRect(0, 0, out.width, out.height);
    g.font = '13px sans-serif'; g.fillStyle = '#fff';
    rowsList.forEach((row, ri) => {
      const y0 = 10 + ri * (CH + PAD + 16);
      g.fillText(row.label, 10, y0 + 12);
      row.cells.forEach((c, ci) => {
        const src = c.src, [x0, y0c, x1, y1c] = c.part === 'mãos' ? [0.27, 0.56, 0.73, 0.76] : [0.28, 0.86, 0.72, 1.0];
        const sx = x0 * src.width, sy = y0c * src.height, sw = (x1 - x0) * src.width, sh = (y1c - y0c) * src.height;
        const k = Math.min(CW / sw, CH / sh);
        const dx = 10 + ci * (CW + PAD) - (ci >= 0 ? 0 : 0), dy = y0 + 16;
        g.drawImage(src, sx, sy, sw, sh, dx, dy, sw * k, sh * k);
        g.fillStyle = '#fff'; g.fillText(c.dir === 0 ? 'frente ' + c.part : c.dir === 1 ? '3/4 ' + c.part : 'perfil ' + c.part, dx + 2, dy + CH - 4);
      });
    });
    return out.toDataURL('image/png').split(',')[1];
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  writeFileSync(`${outDir}/close-${TAG}.png`, Buffer.from(r.r, 'base64'));
  return { pass: true, file: `${outDir}/close-${TAG}.png` };
};
