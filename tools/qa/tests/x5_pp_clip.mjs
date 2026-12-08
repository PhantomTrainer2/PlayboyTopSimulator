// V8 P-PIPE (4.1a) — quadros cortados na borda: para cada receita × animação × 8 direções × FP quadros, pinta no LOD pequeno (H=128, largura do quadro
// da receita) pelo caminho automático (opts.auto) e conta quadros com pixel opaco na borda (esq/dir/topo/base). Passa se 0 cortados nas receitas
// obrigatórias (hm, hf, cent, vg0-4). OLD=1 liga o enquadramento antigo (PP.frame=false) para a comparação "antes".
// Env: RECS=hm,hf,... FP=3 H=128 OLD=1 ANIMS=a,b. Saída: <out>/clip-<rec>.json
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
import { PAGE_LIB } from './x5_pp_lib.mjs';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const recs = (process.env.RECS || 'hm,hf,cent,vg0,vg1,vg2,vg3,vg4,sc,rn').split(',');
  const must = new Set(['hm', 'hf', 'cent', 'vg0', 'vg1', 'vg2', 'vg3', 'vg4']);
  const res = {}; let pass = true;
  for (const name of recs) {
    const r = await mainEval(page, PAGE_LIB + `
      const FM = await import('/js/characters/framing.js');
      FM.PP.frame = ${process.env.OLD ? 'false' : 'true'}; FM.PP.cel = true;
      const names = ${JSON.stringify(process.env.ANIMS || '')} ? ${JSON.stringify(process.env.ANIMS || '')}.split(',') : AN.ANIM_NAMES;
      const FP = ${+(process.env.FP || 3)}, H = ${+(process.env.H || 128)};
      const rec = mkRec(${JSON.stringify(name)}); const P = PT.prepare(rec);
      const out = { frames: 0, clipped: 0, per: {}, specs: {}, errs: [], ms: 0 };
      const t0 = performance.now();
      for (const a of names) {
        const D = AN.ANIMS[AN.resolveAnim(a)]; if (!D) continue;
        if (/^hx_/.test(a) && !${!!process.env.HX}) continue; // animações de criatura de horror: não existem para estas receitas
        const sp = FM.frameSpec(P, a); out.specs[sp.key] = (out.specs[sp.key] || 0) + 1;
        const W = Math.round(H * sp.aspect);
        const cv = U.makeCanvas(W, H); const g = cv.getContext('2d', { willReadFrequently: true });
        let bad = 0, side = { L: 0, R: 0, T: 0, B: 0 }, worst = 0, at = null;
        for (let d = 0; d < 8; d++) for (let f = 0; f < FP; f++) {
          try {
            const fr = Math.floor(f * (D.frames / FP));
            g.clearRect(0, 0, W, H);
            PT.paintFrame(g, P, { theta: DIR_THETA[d], anim: a, frame: fr, W, H, detail: 0, auto: true, shadow: false });
            const px = g.getImageData(0, 0, W, H).data; let L = 0, R = 0, T = 0, B = 0;
            for (let y = 0; y < H; y++) { if (px[(y * W) * 4 + 3] > 40) L++; if (px[(y * W + W - 1) * 4 + 3] > 40) R++; }
            for (let x = 0; x < W; x++) { if (px[x * 4 + 3] > 40) T++; if (px[((H - 1) * W + x) * 4 + 3] > 40) B++; }
            out.frames++;
            const m = Math.max(L, R, T, B);
            if (m > 0) { bad++; out.clipped++; if (L) side.L++; if (R) side.R++; if (T) side.T++; if (B) side.B++; if (m > worst) { worst = m; at = [d, fr]; } }
          } catch (er) { out.errs.push(a + ' d' + d + ': ' + String(er.stack || er).slice(0, 200)); }
        }
        if (bad) out.per[a] = { bad, side, worst, at, spec: sp.key };
      }
      out.ms = Math.round(performance.now() - t0);
      return out;`, 1800000);
    if (!r.ok) throw new Error(r.e);
    const o = r.r; writeFileSync(`${outDir}/clip-${name}.json`, JSON.stringify(o, null, 1));
    res[name] = { frames: o.frames, clipped: o.clipped, animsClipped: Object.keys(o.per).length, specs: Object.keys(o.specs).length, nErr: o.errs.length, ms: o.ms };
    console.log(name, JSON.stringify(res[name]), Object.entries(o.per).slice(0, 6).map(([a, v]) => a + ':' + v.bad + JSON.stringify(v.side)).join(' '));
    if (must.has(name) && (o.clipped > 0 || o.errs.length) && !process.env.OLD) pass = false;
  }
  return { pass: process.env.OLD ? true : pass, res };
};
