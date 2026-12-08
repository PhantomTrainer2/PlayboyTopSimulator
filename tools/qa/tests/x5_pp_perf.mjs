// V8 P-PIPE (4.1a/4.1d) — custo: (1) ms/frame de paintFrame em 3 configurações (A = tudo desligado/antes, B = só enquadramento, C = enquadramento + cel-shading)
// em H=256 e 768 para ~10 receitas variadas (a mais rápida de 3 rodadas); (2) memória do FrameService (MB) servindo o mesmo conjunto de quadros
// (8 direções × parado + andando) com PP ligado/desligado; (3) custo de frameSpec (1ª chamada por receita não-comum).
// Env: RECS=lista ROUNDS=3 NF=24. Saída: <out>/perf.json
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
import { PAGE_LIB } from './x5_pp_lib.mjs';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, PAGE_LIB + `
    const FM = await import('/js/characters/framing.js'); const FS = await import('/js/characters/frames.js');
    const names = ${JSON.stringify((process.env.RECS || 'hm,hf,hd,cent,vg0,vg1,vg3,sc,rn,rnd1,rnd2').split(','))};
    const mk = n => n === 'rnd1' ? C.normalize(C.randomRecipe(31, { era: 'medieval' })) : n === 'rnd2' ? C.normalize(C.randomRecipe(77, { era: 'moderno' })) : mkRec(n);
    const recs = names.map(n => [n, mk(n)]);
    const cfg = { A: { frame: false, cel: false }, B: { frame: true, cel: false }, C: { frame: true, cel: true } };
    const NF = ${+(process.env.NF || 24)}, ROUNDS = ${+(process.env.ROUNDS || 3)};
    const out = { paint: {}, mem: {}, spec: {} };
    // custo de frameSpec (1ª chamada por receita; limpa o cache trocando de receita: seed diferente)
    FM.PP.frame = true;
    for (const [n] of recs) { const P0 = PT.prepare(mk(n)); const t0 = performance.now(); const sp = FM.frameSpec(P0, 'idle'); out.spec[n] = { ms: +(performance.now() - t0).toFixed(2), key: sp.key }; }
    if (!${!!process.env.MEMONLY}) for (const H of [256, 768]) {
      for (const [n, rec] of recs) {
        const P = PT.prepare(rec); const best = {};
        for (let rd = 0; rd < ROUNDS; rd++) for (const c of ['A', 'B', 'C']) {
          FM.PP.frame = cfg[c].frame; FM.PP.cel = cfg[c].cel;
          const sp = FM.frameSpec(P, 'walk'); const W = Math.round(H * (c === 'A' ? 0.72 : sp.aspect));
          const cv = U.makeCanvas(W, H); const g = cv.getContext('2d');
          // aquecimento
          PT.paintFrame(g, P, { theta: 0.5, anim: 'walk', frame: 1, W, H, detail: H >= 448 ? 1 : 0, auto: true, shadow: c === 'C' });
          const t0 = performance.now();
          for (let i = 0; i < NF; i++) { g.clearRect(0, 0, W, H); PT.paintFrame(g, P, { theta: DIR_THETA[i % 8], anim: i % 3 ? 'walk' : 'idle', frame: i % 8, W, H, detail: H >= 448 ? 1 : 0, auto: true, shadow: c === 'C' }); }
          const ms = (performance.now() - t0) / NF; best[c] = Math.min(best[c] ?? 1e9, ms);
        }
        (out.paint[H] = out.paint[H] || {})[n] = { A: +best.A.toFixed(2), B: +best.B.toFixed(2), C: +best.C.toFixed(2) };
      }
    }
    FM.PP.frame = true; FM.PP.cel = true;
    // memória do FrameService
    const serve = async (on) => {
      FM.PP.frame = on; FM.PP.cel = on;
      const svc = new FS.FrameService({ budgetMB: 4096 });
      let jobs = 0;
      for (const [n, rec] of recs) {
        const rk = svc.register(rec);
        for (let d = 0; d < 8; d++) for (const [anim, nf] of [['idle', 1], ['walk', 8]]) for (let f = 0; f < nf; f++) {
          const key = FS.FrameService.key(rk, d, anim, f, 'neutral', 256, '');
          svc.request({ key, rk, theta: DIR_THETA[d], anim, frame: f, expr: 'neutral', lod: 256, armed: null, noWeapons: false }, 0); jobs++;
        }
        const t1 = performance.now(); while ((svc.queue.length || svc.pending.size) && performance.now() - t1 < 120000) { svc.pump(8); await new Promise(r => setTimeout(r, 30)); }
      }
      const t0 = performance.now();
      const st = svc.stats_ ? svc.stats_() : (svc.stat ? svc.stat() : null);
      const res = { jobs, frames: svc.cache.size, MB: +(svc.bytes / 1048576).toFixed(2), ms: Math.round(performance.now() - t0), st };
      const per = {}; for (const [k, e] of svc.cache) { const rk = k.split('|')[0]; per[rk] = (per[rk] || 0) + e.bytes; }
      res.perRecipeMB = recs.map(([n, rec]) => [n, +((per[svc.register(rec)] || 0) / 1048576).toFixed(2)]);
      svc.clear(); for (const W of svc.workers) W.w.terminate();
      return res;
    };
    out.mem.off = await serve(false); out.mem.on = await serve(true);
    FM.PP.frame = true; FM.PP.cel = true;
    return out;`, 1800000);
  if (!r.ok) throw new Error(r.e);
  const o = r.r; writeFileSync(`${outDir}/perf.json`, JSON.stringify(o, null, 1));
  const rows = [];
  let sa = 0, sb = 0, sc = 0;
  for (const H of ['256', '768']) for (const [n, v] of Object.entries(o.paint[H])) { rows.push(`H${H} ${n}: A ${v.A} B ${v.B} C ${v.C} ms  C/B ${(v.C / v.B).toFixed(2)} C/A ${(v.C / v.A).toFixed(2)}`); sa += v.A; sb += v.B; sc += v.C; }
  console.log(rows.join('\n'));
  console.log('total A', sa.toFixed(1), 'B', sb.toFixed(1), 'C', sc.toFixed(1), ' cel (C/B) x' + (sc / sb).toFixed(3), ' tudo (C/A) x' + (sc / sa).toFixed(3));
  console.log('spec ms', JSON.stringify(o.spec));
  console.log('mem off', o.mem.off.MB, 'MB; on', o.mem.on.MB, 'MB;', JSON.stringify(o.mem.on.perRecipeMB), JSON.stringify(o.mem.off.perRecipeMB));
  return { pass: sc / sb <= 1.25 + 0.05, celRatio: +(sc / sb).toFixed(3), allRatio: +(sc / sa).toFixed(3), memOff: o.mem.off.MB, memOn: o.mem.on.MB };
};
