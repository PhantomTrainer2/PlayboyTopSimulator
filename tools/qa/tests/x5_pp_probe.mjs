// V8 P-PIPE (4.1a) — sonda: caixa REAL do conteúdo (unidades do corpo) de cada receita × animação × direção × quadros, e quanto passa do quadro padrão
// (meia-largura 0,45; topo 1,225; base -0,025). Env: RECS=hm,hf,cent,vg0.. ANIMS=a,b FP=3 OUT=nome. Escreve <out>/probe-<rec>.json.
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
import { PAGE_LIB } from './x5_pp_lib.mjs';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const recs = (process.env.RECS || 'hm,cent,vg0').split(',');
  const res = {};
  for (const name of recs) {
    const r = await mainEval(page, PAGE_LIB + `
      const names = ${JSON.stringify(process.env.ANIMS || '')} ? ${JSON.stringify(process.env.ANIMS || '')}.split(',') : AN.ANIM_NAMES;
      const FP = ${+(process.env.FP || 2)};
      const rec = mkRec(${JSON.stringify(name)});
      const out = { height: rec.body.height, maxHalf: 0, maxTop: 0, minBot: 0, per: {}, errs: [] };
      const t0 = performance.now();
      for (const a of names) {
        const D = AN.ANIMS[AN.resolveAnim(a)]; if (!D) continue;
        const e = { half: 0, top: 0, bot: 0, dirs: [] };
        for (let d = 0; d < 8; d++) for (let f = 0; f < FP; f++) {
          try {
            const fr = Math.floor(f * (D.frames / FP));
            const b = bigBox(rec, d, a, fr); if (!b) continue;
            const h = Math.max(-b.xl, b.xr);
            if (h > e.half) { e.half = h; e.dirs[0] = [d, fr]; }
            if (b.top > e.top) { e.top = b.top; e.dirs[1] = [d, fr]; }
            if (b.bot < e.bot) { e.bot = b.bot; e.dirs[2] = [d, fr]; }
          } catch (er) { out.errs.push(a + ' d' + d + ': ' + String(er.stack || er).slice(0, 200)); }
        }
        out.per[a] = { half: +e.half.toFixed(3), top: +e.top.toFixed(3), bot: +e.bot.toFixed(3), at: e.dirs };
        out.maxHalf = Math.max(out.maxHalf, e.half); out.maxTop = Math.max(out.maxTop, e.top); out.minBot = Math.min(out.minBot, e.bot);
      }
      out.ms = Math.round(performance.now() - t0);
      return out;`, 1800000);
    if (!r.ok) throw new Error(r.e);
    const o = r.r; res[name] = { h: o.height, maxHalf: +o.maxHalf.toFixed(3), maxTop: +o.maxTop.toFixed(3), minBot: +o.minBot.toFixed(3), ms: o.ms, nErr: o.errs.length };
    writeFileSync(`${outDir}/probe-${name}.json`, JSON.stringify(o, null, 1));
    console.log(name, JSON.stringify(res[name]));
  }
  return { pass: true, res };
};
