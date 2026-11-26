// W3: folha de rostos de NPCs gerados (randomRecipe, caminho real dos NPCs). Env: FV=2|3|auto, N (24), H (256), SEED.
// Mede também a razão largura do queixo / largura das maçãs por célula (silhueta) para achar rostos "triangulares".
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const FV = process.env.FV || 'auto', N = +(process.env.N || 24), H = +(process.env.H || 256), SEED = +(process.env.SEED || 7919);
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const FV = ${JSON.stringify(FV)}, N = ${N}, H = ${H};
    const cells = [], info = [];
    for (let i = 0; i < N; i++) {
      const opts = FV === 'auto' ? {} : { face: +FV };
      const rec = C.randomRecipe((i + 1) * ${SEED}, opts);
      info.push({ fv: rec.face.fv, shape: rec.face.shape, preset: rec.face.preset, jaw: +(rec.face.jaw ?? 0).toFixed(2), chin: +(rec.face.chin ?? 0).toFixed(2) });
      cells.push(I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: H }));
    }
    const crop = cv => { const w = cv.width, h = cv.height; const c = document.createElement('canvas'); c.width = Math.round(w * 0.4); c.height = Math.round(h * 0.2); c.getContext('2d').drawImage(cv, w * 0.3, h * 0.0, w * 0.4, h * 0.2, 0, 0, c.width, c.height); return c; };
    const top = cv => { const w = cv.width, h = cv.height; const d = cv.getContext('2d').getImageData(0, 0, w, h).data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) return y; return 0; };
    const cols = 6, rowsN = Math.ceil(N / cols);
    const cs = cells.map(cv => { const y0 = top(cv); const c = document.createElement('canvas'); const w = cv.width, h = cv.height; c.width = Math.round(w * 0.5); c.height = Math.round(h * 0.28); c.getContext('2d').drawImage(cv, w * 0.25, y0, w * 0.5, h * 0.28, 0, 0, c.width, c.height); return c; });
    const cw = cs[0].width, ch = cs[0].height;
    const sh = document.createElement('canvas'); sh.width = cols * (cw + 4); sh.height = rowsN * (ch + 4);
    const g = sh.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, sh.width, sh.height);
    cs.forEach((c, i) => g.drawImage(c, (i % cols) * (cw + 4), Math.floor(i / cols) * (ch + 4)));
    const fvs = {}, shapes = {}; for (const x of info) { fvs[x.fv] = (fvs[x.fv] || 0) + 1; shapes[x.shape] = (shapes[x.shape] || 0) + 1; }
    return { png: sh.toDataURL('image/png').split(',')[1], fvs, shapes, setting: String(globalThis.vtt?.store?.state?.settings?.faceV3Npc2) };
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const p = outDir + '/npcfaces-' + FV + '.png';
  writeFileSync(p, Buffer.from(r.r.png, 'base64'));
  return { pass: true, file: p, fvs: r.r.fvs, shapes: r.r.shapes, setting: r.r.setting };
};
