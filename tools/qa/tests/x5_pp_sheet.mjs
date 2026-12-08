// V8 P-PIPE — folhas de contato (8 direções por linha): cada linha = receita × animação × quadro. Env: RECS=hm,hf,cent,vg0 ANIMS=idle,walk FRAME=0 H=256 OFF=1 (liga o "antes":
// quadro e cel-shading antigos) NAME=nome ROWS=1 (uma folha por receita). Saída: <out>/sheet-<NAME>.png. Veja as imagens.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
import { PAGE_LIB } from './x5_pp_lib.mjs';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const recs = (process.env.RECS || 'hm,cent').split(','), anims = (process.env.ANIMS || 'idle,walk').split(',');
  const r = await mainEval(page, PAGE_LIB + `
    const FM = await import('/js/characters/framing.js');
    if (${process.env.OFF === '1'}) { FM.PP.frame = false; FM.PP.cel = false; }
    const H = ${+(process.env.H || 256)}, FRM = ${+(process.env.FRAME || 0)}, errs = [];
    const rows = []; for (const n of ${JSON.stringify(recs)}) for (const a of ${JSON.stringify(anims)}) rows.push({ n, a });
    const cells = rows.map(rw => { const rec = mkRec(rw.n); return [0, 1, 2, 3, 4, 5, 6, 7].map(d => { try { const D = AN.ANIMS[AN.resolveAnim(rw.a)]; return I.renderFrame(rec, { dir: d, anim: rw.a, frame: Math.min(FRM, D.frames - 1), height: H }); } catch (e) { errs.push(rw.n + ' ' + rw.a + ' d' + d + ': ' + e.message); return null; } }); });
    const cw = Math.max(...cells.flat().filter(Boolean).map(c => c.width)), ch = H + 16;
    const cv = document.createElement('canvas'); cv.width = cw * 8; cv.height = ch * rows.length; const g = cv.getContext('2d');
    g.fillStyle = '#4a4a56'; g.fillRect(0, 0, cv.width, cv.height);
    cells.forEach((row, j) => { row.forEach((c, d) => { if (!c) return; g.drawImage(c, d * cw + (cw - c.width) / 2, j * ch + 16); g.strokeStyle = 'rgba(255,255,0,0.35)'; g.strokeRect(d * cw + (cw - c.width) / 2 + 0.5, j * ch + 16.5, c.width - 1, H - 1); }); g.fillStyle = '#fff'; g.font = 'bold 12px sans-serif'; g.fillText(rows[j].n + ' | ' + rows[j].a + ' | frame ' + FRM + ' | W ' + (row.find(Boolean)?.width) + 'x' + H, 4, j * ch + 12); });
    return { url: cv.toDataURL('image/png'), errs, rows: rows.length };`, 600000);
  if (!r.ok) throw new Error(r.e);
  const f = `${outDir}/sheet-${process.env.NAME || 'x'}.png`;
  writeFileSync(f, Buffer.from(r.r.url.split(',')[1], 'base64'));
  return { pass: !r.r.errs.length, file: f, errs: r.r.errs.slice(0, 6) };
};
