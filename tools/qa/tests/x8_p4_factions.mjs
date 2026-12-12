// V8 P4 (facções 2D): todas as animações × 8 direções × FRAMES_PER quadros renderizam sem erro para os 7 presets das facções, e mede o recorte no quadro
// (colunas/linhas de borda com pixels opacos = o que o quadro corta; mesma medida de x5_pb_cent.mjs). Passa com nErr === 0 e clipAnims === 0.
// Env: IDS (padrão os 7), ANIMS (lista), FRAMES_PER (2), H (256). Mede também o tempo (ms) por quadro, para comparar com o centauro (alvo: até 1,5x).
import { mainEval } from '../lib.mjs';
export default async ({ page, base }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const ids = (process.env.IDS || 'enx_zangao,enx_guerreiro,enx_carapaca,enx_alado,sep_automato,sep_ceifador,sep_colosso').split(',');
  const out = {};
  for (const id of ids) {
    const r = await mainEval(page, `
      const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js'); const AN = await import('/js/characters/anims.js');
      const WC = await import('/js/build/warCreatures.js');
      const H = ${+(process.env.H || 256)}, FP = ${+(process.env.FRAMES_PER || 2)};
      const names = ${JSON.stringify(process.env.ANIMS || '')} ? ${JSON.stringify(process.env.ANIMS || '')}.split(',') : AN.ANIM_NAMES;
      const rec = C.normalize(WC.warCreatureRecipe(WC.warCreaturePreset(${JSON.stringify(id)}).design));
      const errs = [], clip = {}; let n = 0; const t0 = performance.now();
      for (const a of names) for (let d = 0; d < 8; d++) for (let f = 0; f < FP; f++) {
        try {
          const D = AN.ANIMS[AN.resolveAnim(a)]; const fr = Math.floor(f * (D.frames / FP));
          const cv = I.renderFrame(rec, { dir: d, anim: a, frame: fr, height: H }); n++;
          const g = cv.getContext('2d'), w = cv.width, h = cv.height, px = g.getImageData(0, 0, w, h).data;
          let L = 0, R = 0, T = 0;
          for (let y = 0; y < h; y++) { if (px[(y * w) * 4 + 3] > 40) L++; if (px[(y * w + w - 1) * 4 + 3] > 40) R++; }
          for (let x = 0; x < w; x++) if (px[x * 4 + 3] > 40) T++;
          if (L || R || T) (clip[a] = clip[a] || {})[d] = { L, R, T };
        } catch (e) { errs.push(a + ' d' + d + ' f' + f + ': ' + (e.stack || e.message || e).toString().slice(0, 240)); }
      }
      const ms = performance.now() - t0;
      return { n, msPerFrame: +(ms / Math.max(1, n)).toFixed(2), errs: errs.slice(0, 8), nErr: errs.length, clipAnims: Object.keys(clip).length, clip: Object.fromEntries(Object.entries(clip).slice(0, 6)) };
    `, 1800000);
    if (!r.ok) throw new Error(id + ': ' + r.e);
    out[id] = r.r;
  }
  const pass = Object.values(out).every(o => o.nErr === 0 && o.clipAnims === 0);
  console.error(JSON.stringify(out, null, 1));
  return { pass, ...out };
};
