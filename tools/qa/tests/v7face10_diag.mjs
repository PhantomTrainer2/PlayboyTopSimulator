// V7 face10: diagnóstico do compat. Renderiza 1 receita legada (chapéu do env HAT, penteado bob) com o código atual e
// com um arquivo do snapshot servido no lugar (env ROUTE=caminho relativo a js/). Saída: hashes.
import { readFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const SNAP = 'C:/Users/gallo/AppData/Local/Temp/claude/1743d0ecca51ceab/c20f0c80-939d-4975-866a-9fcfff95f8f0/scratchpad/face_before';
const HAT = process.env.HAT || 'led_headband', ROUTE = process.env.ROUTE || '';
const ROUTES = ROUTE ? ROUTE.split(',') : [];
export default async ({ page, base, ctx }) => {
  for (const f of ROUTES) await ctx.route(`**/js/${f}`, rt => rt.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: readFileSync(`${SNAP}/${f}`, 'utf8') }));
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const a = C.ACCESSORIES.find(a => a.id === ${JSON.stringify(HAT)});
    const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.name='d'; r.seed=900; r.base='masc'; r.hair.style='bob'; r.acc.hat={id:a.id,color:a.color}; delete r.face.fv;
    const rec = C.normalize(r);
    const cv = I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: 256, expr: 'neutral' });
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let h = 2166136261 >>> 0; for (let i = 0; i < d.length; i += 7) { h ^= d[i]; h = Math.imul(h, 16777619) >>> 0; }
    return { hat: a.id, color: a.color, fv: rec.face.fv, h };
  `, 120000);
  return r.ok ? r.r : { err: r.e };
};
