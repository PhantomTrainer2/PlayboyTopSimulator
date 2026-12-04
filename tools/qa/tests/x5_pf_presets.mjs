// V8 P-FACE (A1): folha de contato com TODOS os presets (fv 2 ou fv 3), cada um de frente, 3/4 e perfil. Env: KIND=v2|v3, TAG, HAIR, HAT
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const HEADFILES = ['characters/catalog.js','characters/rig.js','characters/paint/head.js','characters/paint/toonFace.js','characters/paint/headV3.js','characters/paint/hair.js'];
const KIND = process.env.KIND || 'v2', TAG = process.env.TAG || 'x', HAIR = process.env.HAIR || 'buzz', HAT = process.env.HAT || 'none', COLS = +(process.env.COLS || 4), H = +(process.env.H || 256), Z = +(process.env.Z || 1.5);
export default async ({ page, base, outDir }) => {
  if (process.env.ANTES) await routeSwap(page, {}, HEADFILES); // V8 P-FACE: versão do último commit dos 6 arquivos do pacote = o "antes"
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const KIND = ${JSON.stringify(KIND)}, HAIR = ${JSON.stringify(HAIR)}, HAT = ${JSON.stringify(HAT)}, COLS = ${COLS}, H = ${H}, Z = ${Z};
    const list = KIND === 'v3' ? C.FACE_PRESETS_V3 : C.FACE_PRESETS;
    const DIRS = [0, 1, 2];
    const cells = [];
    for (const p of list) {
      const sex = p.sex === 'fem' ? 'fem' : 'masc';
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r.base = sex; r.name = p.id;
      r.hair.style = HAIR; r.hair.facial = 'none'; r.acc.hat = { id: HAT, color: '#6a4a2a' }; r.clothes.outer = { id: 'none' }; r.clothes.top = { id: 'tshirt', color: '#e6e2d8' };
      if (KIND === 'v3') C.faceV3(r, 4242, null, { presetId: p.id }); else C.faceV2(r, 4242, null, { presetId: p.id });
      const rec = C.normalize(r);
      cells.push({ id: p.id, imgs: DIRS.map(d => I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: H })) });
    }
    const topOf = cv => { const w = cv.width, h = cv.height; const d = cv.getContext('2d').getImageData(0, 0, w, h).data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) return y; return 0; };
    let y0 = Infinity; for (const c of cells) for (const cv of c.imgs) y0 = Math.min(y0, topOf(cv));
    const w0 = cells[0].imgs[0].width, h0 = cells[0].imgs[0].height;
    const sw = w0 * 0.34, sh = h0 * 0.30; const cw = Math.round(sw * Z), ch = Math.round(sh * Z);
    const rowsN = Math.ceil(cells.length / COLS), cellW = DIRS.length * cw + 8, cellH = ch + 14;
    const sheet = document.createElement('canvas'); sheet.width = COLS * cellW; sheet.height = rowsN * cellH;
    const g = sheet.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, sheet.width, sheet.height); g.font = '11px sans-serif'; g.imageSmoothingEnabled = false;
    cells.forEach((c, i) => { const x = (i % COLS) * cellW, y = Math.floor(i / COLS) * cellH; g.fillStyle = '#fff'; g.fillText(c.id, x + 2, y + 10);
      c.imgs.forEach((cv, j) => g.drawImage(cv, w0 * 0.33, Math.max(0, y0 - 3), sw, sh, x + j * cw, y + 13, cw, ch)); });
    return sheet.toDataURL('image/png').split(',')[1];
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const p = outDir + '/presets-' + KIND + '-' + (process.env.ANTES ? 'antes-' : '') + TAG + '.png';
  writeFileSync(p, Buffer.from(r.r, 'base64'));
  return { pass: true, file: p };
};
