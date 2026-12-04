// V8 P-FACE: receita antiga (fv 1) continua pintando nas 8 direções sem erro e com pixels (e o mesmo hash ao repetir).
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const HEADFILES = ['characters/catalog.js','characters/rig.js','characters/paint/head.js','characters/paint/toonFace.js','characters/paint/headV3.js','characters/paint/hair.js'];
export default async ({ page, base, outDir }) => {
  if (process.env.ANTES) await routeSwap(page, {}, HEADFILES); // V8 P-FACE: versão do último commit dos 6 arquivos do pacote = o "antes"
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const out = [];
    const hs = str => { let h = 5381; for (let i = 0; i < str.length; i += 7) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return h; };
    for (const sex of ['masc', 'fem']) {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.base = sex; r.face.fv = 1; r.seed = 77;
      const rec = C.normalize(r);
      for (let d = 0; d < 8; d++) {
        const a = I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: 256 }), b = I.renderFrame(rec, { dir: d, anim: 'idle', frame: 0, height: 256 });
        const da = a.getContext('2d').getImageData(0, 0, a.width, a.height).data; let op = 0; for (let i = 3; i < da.length; i += 4) if (da[i] > 0) op++;
        out.push({ sex, d, fv: rec.face.fv, op, same: a.toDataURL() === b.toDataURL(), hash: hs(a.toDataURL()) });
      }
    }
    return out;
  `, 120000);
  if (!r.ok) throw new Error(r.e);
  const pass = r.r.every(x => x.fv === 1 && x.op > 2000);
  writeFileSync(outDir + '/fv1-' + (process.env.ANTES ? 'antes' : 'depois') + '.json', JSON.stringify(r.r)); return { pass, n: r.r.length };
};
