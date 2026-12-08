// V8 P-BODY (4.1b): centauro — todas as animações em 8 direções renderizam sem erro, e mede o recorte no quadro
// (fração de colunas/linhas de borda com pixels opacos = o que o quadro corta). Env: ANIMS (lista), FRAMES_PER (quadros por animação), H.
import { mainEval } from '../lib.mjs';
export default async ({ page, base }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const DR = await import('/js/dnd/races.js'); const LK = await import('/js/dnd/look.js'); const AN = await import('/js/characters/anims.js');
    const H = ${+(process.env.H || 256)}, FP = ${+(process.env.FRAMES_PER || 2)};
    const names = ${JSON.stringify(process.env.ANIMS || '')} ? ${JSON.stringify(process.env.ANIMS || '')}.split(',') : AN.ANIM_NAMES;
    let r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r.name = 'c';
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    r = LK.applyRaceLook(r, DR.resolveRace('centauro', null), { rnd }); r.clothes.top = { id: 'tshirt', color: '#7a8fb0' };
    const rec = C.normalize(r);
    const errs = [], clip = {}; let n = 0; const t0 = performance.now();
    for (const a of names) for (let d = 0; d < 8; d++) for (let f = 0; f < FP; f++) {
      try {
        const D = AN.ANIMS[AN.resolveAnim(a)]; const fr = Math.floor(f * (D.frames / FP));
        const cv = I.renderFrame(rec, { dir: d, anim: a, frame: fr, height: H }); n++;
        const g = cv.getContext('2d'), w = cv.width, h = cv.height, px = g.getImageData(0, 0, w, h).data;
        let L = 0, R = 0, T = 0, B = 0;
        for (let y = 0; y < h; y++) { if (px[(y * w) * 4 + 3] > 40) L++; if (px[(y * w + w - 1) * 4 + 3] > 40) R++; }
        for (let x = 0; x < w; x++) { if (px[x * 4 + 3] > 40) T++; if (px[((h - 1) * w + x) * 4 + 3] > 40) B++; }
        const k = d + ':' + (L ? 'L' : '') + (R ? 'R' : '') + (T ? 'T' : '');
        if (L || R || T) (clip[a] = clip[a] || {})[d] = { L, R, T };
      } catch (e) { errs.push(a + ' d' + d + ' f' + f + ': ' + (e.stack || e.message || e).toString().slice(0, 240)); }
    }
    return { n, ms: Math.round(performance.now() - t0), errs: errs.slice(0, 12), nErr: errs.length, clipAnims: Object.keys(clip).length, clip: Object.fromEntries(Object.entries(clip).slice(0, 8)) };
  `, 600000);
  if (!r.ok) throw new Error(r.e);
  console.log(JSON.stringify(r.r, null, 1));
  return { pass: r.r.nErr === 0, ...r.r };
};
