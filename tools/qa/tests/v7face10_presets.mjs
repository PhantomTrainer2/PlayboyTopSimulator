// V7 face10: presets em ¾ (d1) e perfil (d2), frente (d0) para olhar. Olho dentro do contorno e abas do maxilar.
// Env: PRE=ids separados por vírgula (padrão: os 7 do pedido + 2 de controle), TAG. Saída: <out>/presets-<TAG>.png (cabeça ×3)
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const PRE = (process.env.PRE || 'redondo,bobo,doce,olhar_vivo,rude,triangulo_largo,bruto,durao,sereno').split(',');
const TAG = process.env.TAG || 'x';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const PRE = ${JSON.stringify(PRE)}, DIRS = [0, 1, 2, 4];
    const rows = [];
    for (const pid of PRE) {
      const cells = [];
      for (const d of DIRS) {
        const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.name = pid; r.seed = 4242; r.base = 'masc';
        r.hair.style = 'buzz'; r.acc.hat = { id: 'none', color: '#1e1f24' }; r.clothes.outer = { id: 'none' };
        C.faceV2(r, 4242, null, { presetId: pid }); const rec = C.normalize(r);
        cells.push(I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: 448 }));
      }
      rows.push({ pid, cells });
    }
    // V7 face11: recorte começa na primeira linha com pixel opaco (a cabeça), não numa fração fixa: senão a cabeça ficava na metade de baixo da célula e parecia da linha seguinte
    const topOf = cv => { const w = cv.width, h = cv.height; const d = cv.getContext('2d').getImageData(0, 0, w, h).data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) return y; return 0; };
    let y0 = Infinity; for (const row of rows) for (const cv of row.cells) y0 = Math.min(y0, topOf(cv));
    const crop = cv => { const w = cv.width, h = cv.height; const c = document.createElement('canvas'); const k = 2; const sh = h * 0.36; c.width = Math.round(w * 0.4 * k); c.height = Math.round(sh * k); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(cv, w * 0.3, Math.max(0, y0 - 4), w * 0.4, sh, 0, 0, c.width, c.height); return c; };
    const cw = crop(rows[0].cells[0]).width, ch = crop(rows[0].cells[0]).height, pad = 6, lab = 16;
    const sh = document.createElement('canvas'); sh.width = DIRS.length * (cw + pad) + 90; sh.height = rows.length * (ch + pad + lab);
    const g = sh.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, sh.width, sh.height); g.fillStyle = '#fff'; g.font = '12px sans-serif';
    rows.forEach((row, i) => { const y = i * (ch + pad + lab); g.fillText(row.pid + '  (frente, ¾, perfil, costas)', 2, y + 12); row.cells.forEach((cv, j) => g.drawImage(crop(cv), j * (cw + pad), y + lab)); });
    return sh.toDataURL('image/png').split(',')[1];
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const p = outDir + '/presets-' + TAG + '.png';
  writeFileSync(p, Buffer.from(r.r, 'base64'));
  return { pass: true, file: p };
};
