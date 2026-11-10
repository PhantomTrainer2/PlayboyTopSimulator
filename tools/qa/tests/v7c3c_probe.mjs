// V7 C3c: sonda — largura de ombro/cintura medidas no navegador (módulo servido ao vivo). Sem pass; é diagnóstico.
import { mainEval } from '../lib.mjs';
export default async ({ page, base }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const RG = await import('/js/characters/rig.js');
    const out = {};
    for (const id of ['medio', 'magro', 'atletico', 'robusto']) {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.base = 'masc'; C.applyBodyType(r, id);
      const D = RG.measure(r); out[id] = { h: r.body.height, SW: +D.SW.toFixed(4), WW: +D.WW.toFixed(4), neckW: +D.neckW.toFixed(4) };
    }
    return out;`);
  return { pass: r.ok, r: r.r, e: r.e };
};
