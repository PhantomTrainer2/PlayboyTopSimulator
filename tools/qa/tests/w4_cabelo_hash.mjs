// W4 (cabelo): hash de controle dos outros estilos fv 3 (todos menos curly_short, bob_side, curly_medium), dirs 0,1,2,4, sem chapéu e com fedora.
// ORIG=<hairV3.js de referência> (opcional: serve esse arquivo no lugar do atual). Env TAG. Saída: <out>/hash-<TAG>.json
// Compare dois TAGs com: node -e "const a=require('./out/X/hash-a.json'),b=require('./out/X/hash-b.json');..." ou cmp.
import { writeFileSync, readFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

const TAG = process.env.TAG || 'x';
export default async ({ page, base, outDir }) => {
  if (process.env.ORIG) {
    await page.route('**/js/characters/paint/hairV3.js*', async route => {
      const resp = await route.fetch();
      await route.fulfill({ response: resp, body: readFileSync(process.env.ORIG, 'utf8'), contentType: 'application/javascript' });
    });
  }
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const skip = new Set(['curly_short', 'bob_side', 'curly_medium']);
    const styles = C.HAIRSTYLES.map(h => h.id).filter(id => !skip.has(id));
    const rec0 = C.faceWithPreset(C.randomRecipe(31337, { face: 3 }), null, 31337, 3);
    const fnv = d => { let h = 2166136261; for (let i = 0; i < d.length; i++) { h ^= d[i]; h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
    const out = {};
    for (const id of styles) for (const hat of ['none', 'fedora']) for (const dir of [0, 1, 2, 4]) {
      const rec = JSON.parse(JSON.stringify(rec0));
      rec.base = 'fem'; rec.hair.style = id;
      rec.acc.hat = hat === 'none' ? { id: 'none' } : { id: hat, color: '#2e2a26' };
      const cv = I.renderFrame(rec, { dir, anim: 'idle', frame: 0, height: 320, expr: 'neutral' });
      out[id + '|' + hat + '|' + dir] = fnv(cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data);
    }
    return out;
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  writeFileSync(outDir + '/hash-' + TAG + '.json', JSON.stringify(r.r, null, 1));
  return { pass: true, n: Object.keys(r.r).length };
};
