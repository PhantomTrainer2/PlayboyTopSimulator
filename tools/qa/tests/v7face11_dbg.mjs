// Depuração temporária: pinta de cor uma peça do cabelo (globalThis.__hairDbg) e salva 4 vistas do estilo ONLY.
// Env: ONLY=estilo, DBG=cap|... . node run.mjs http://localhost:3507 tests/v7face11_dbg.mjs out/v7face11
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const ONLY = process.env.ONLY || 'curly_short', DBG = process.env.DBG || 'cap', TAG = process.env.TAG || 'dbg';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    globalThis.__hairDbg = ${JSON.stringify(DBG)};
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const seed = 8100;
    const rr = C.normalize(C.randomRecipe(seed, { era: 'moderno' }));
    rr.acc.hat = { id: 'none', color: '#1e1f24' }; rr.acc.mask = { id: 'none', color: '#14161c' }; rr.acc.glasses = { id: 'none', color: '#14161c' }; rr.clothes.outer = { id: 'none' }; rr.clothes.top = { id: 'tshirt', color: '#e6e2d8' };
    rr.weapons = []; rr.hair.style = ${JSON.stringify(ONLY)}; rr.hair.color = '#c79e5f'; rr.hair.highlight = ''; rr.hair.neon = false;
    rr.face.fv = 2; C.faceV2(rr, seed, null);
    const rec = C.normalize(rr);
    const cells = [0, 1, 2, 4].map(d => I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: 448 }));
    const w = cells[0].width, h = cells[0].height;
    const x0 = Math.round(w * 0.28), x1 = Math.round(w * 0.72), y0 = Math.round(h * 0.02), y1 = Math.round(h * 0.38);
    const sheet = document.createElement('canvas'); sheet.width = (x1 - x0) * 4; sheet.height = y1 - y0;
    const g = sheet.getContext('2d');
    cells.forEach((cv, i) => g.drawImage(cv, x0, y0, x1 - x0, y1 - y0, i * (x1 - x0), 0, x1 - x0, y1 - y0));
    globalThis.__hairDbg = null;
    return sheet.toDataURL('image/png').split(',')[1];
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const p = outDir + '/hair11-' + TAG + '.png';
  writeFileSync(p, Buffer.from(r.r, 'base64'));
  return { pass: true, file: p };
};
