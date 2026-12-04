// V8 P-FACE: folha de contato de cabeças. Env: KIND=v2|v3, SEX=masc|fem, PRE=preset, DIRS=0,1,2,..., EXPRS=neutral,..., TAG
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const KIND = process.env.KIND || 'v2', SEX = process.env.SEX || 'masc', PRE = process.env.PRE || 'oval_comum';
const DIRS = (process.env.DIRS || '0,1,2,3,4,5,6,7').split(',').map(Number), EXPRS = (process.env.EXPRS || 'neutral').split(',');
const TOPOBJ = process.env.TOP === 'none' ? { id: 'none' } : { id: process.env.TOP || 'tshirt', color: '#e6e2d8' };
const SHF = +(process.env.SH || 0.30), SYF = +(process.env.SY || 0);
const TAG = process.env.TAG || 'x', H = +(process.env.H || 448), Z = +(process.env.Z || 2);
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const KIND = ${JSON.stringify(KIND)}, SEX = ${JSON.stringify(SEX)}, PRE = ${JSON.stringify(PRE)}, DIRS = ${JSON.stringify(DIRS)}, EXPRS = ${JSON.stringify(EXPRS)}, H = ${H}, Z = ${Z};
    const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r.base = SEX; r.name = 'sheet';
    r.hair.style = ${JSON.stringify(process.env.HAIR || 'buzz')}; r.hair.facial = 'none'; r.acc.hat = { id: 'none', color: '#1e1f24' }; r.clothes.outer = { id: 'none' };
    r.clothes.top = ${JSON.stringify(TOPOBJ)};
    if (KIND === 'v3') C.faceV3(r, 4242, null, { presetId: PRE }); else C.faceV2(r, 4242, null, { presetId: PRE });
    const rec = C.normalize(r);
    const rows = EXPRS.map(ex => DIRS.map(d => I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: H, expr: ex })));
    const topOf = cv => { const w = cv.width, h = cv.height; const d = cv.getContext('2d').getImageData(0, 0, w, h).data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) return y; return 0; };
    let y0 = Infinity; for (const row of rows) for (const cv of row) y0 = Math.min(y0, topOf(cv));
    const crop = cv => { const w = cv.width, h = cv.height; const c = document.createElement('canvas'); const sh = h * ${SHF}; c.width = Math.round(w * 0.36 * Z); c.height = Math.round(sh * Z); const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.fillStyle = '#4a4660'; g.fillRect(0,0,c.width,c.height); g.drawImage(cv, w * 0.32, Math.max(0, y0 - 4) + h * ${SYF}, w * 0.36, sh, 0, 0, c.width, c.height); return c; };
    const cw = Math.round(rows[0][0].width * 0.36 * Z), ch = Math.round(rows[0][0].height * ${SHF} * Z), pad = 4;
    const sh = document.createElement('canvas'); sh.width = DIRS.length * (cw + pad); sh.height = rows.length * (ch + pad);
    const g = sh.getContext('2d'); g.fillStyle = '#222'; g.fillRect(0, 0, sh.width, sh.height);
    rows.forEach((row, i) => row.forEach((cv, j) => g.drawImage(crop(cv), j * (cw + pad), i * (ch + pad))));
    return sh.toDataURL('image/png').split(',')[1];
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const p = outDir + '/sheet-' + TAG + '.png';
  writeFileSync(p, Buffer.from(r.r, 'base64'));
  return { pass: true, file: p };
};
