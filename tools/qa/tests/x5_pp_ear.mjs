// V8 P-PIPE — close da cabeça (orelha/cabelo) em 8 direções por receita, H=768. Env: RECS=hm,hf,cent ANIM=walk FRAME=0 NAME=nome OFF=1. Saída: <out>/ear-<NAME>.png
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
import { PAGE_LIB } from './x5_pp_lib.mjs';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const recs = (process.env.RECS || 'hm,hf,cent').split(',');
  const r = await mainEval(page, PAGE_LIB + `
    const FM = await import('/js/characters/framing.js');
    if (${process.env.OFF === '1'}) { FM.PP.cel = false; }
    const H = 768, anim = ${JSON.stringify(process.env.ANIM || 'walk')}, FRM = ${+(process.env.FRAME || 0)}, errs = [];
    const CW = 300, CH = 260;
    const cv = document.createElement('canvas'); cv.width = CW * 8; cv.height = CH * ${recs.length}; const g = cv.getContext('2d');
    g.fillStyle = '#4a4a56'; g.fillRect(0, 0, cv.width, cv.height);
    ${JSON.stringify(recs)}.forEach((n, j) => { let rec = mkRec(n); if (${process.env.FV ? +process.env.FV : 0}) { rec = JSON.parse(JSON.stringify(rec)); rec.face.fv = ${process.env.FV ? +process.env.FV : 0}; rec = C.normalize(rec); } if (${JSON.stringify(process.env.HAIR || "")}) { rec = JSON.parse(JSON.stringify(rec)); rec.hair.style = ${JSON.stringify(process.env.HAIR || "")}; rec = C.normalize(rec); } for (let d = 0; d < 8; d++) { try {
      const c = I.renderFrame(rec, { dir: d, anim, frame: FRM, height: H });
      const sp = FM.frameSpec(PT.prepare(rec), anim); const top = (H - sp.g * H / sp.u) - 1.0 * H / sp.u; // y do alto do corpo
      g.drawImage(c, c.width / 2 - CW / 2 * 1.0, Math.max(0, top - 30), CW, CH, d * CW, j * CH, CW, CH);
    } catch (e) { errs.push(n + ' d' + d + ': ' + e.message); } } });
    return { url: cv.toDataURL('image/png'), errs };`, 600000);
  if (!r.ok) throw new Error(r.e);
  const f = `${outDir}/ear-${process.env.NAME || 'x'}.png`;
  writeFileSync(f, Buffer.from(r.r.url.split(',')[1], 'base64'));
  return { pass: !r.r.errs.length, file: f, errs: r.r.errs.slice(0, 6) };
};
