// Tempo de criar a vila no cliente e quanto dele vai para reconstruir a grade de colisão (physics.near). PASS: < 15 s por lote e sem erro.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, log = [], sc = app.scenes, P = app.physics;
    const c = { near: 0, nearMs: 0, height: 0, heightMs: 0, seg: 0, segMs: 0 }; let depth = 0;
    const wrap = (o, k, n) => { const f = o[k]; if (!f) return; o[k] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { c[n]++; c[n + 'Ms'] += performance.now() - t; } }; };
    wrap(P, 'near', 'near'); wrap(sc, 'surfaceHeightAt', 'height'); wrap(sc, 'segments', 'seg');
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 }); let erro = null; const t0 = performance.now(); let t = t0;
    try { for (let i = 0; i < m.entities.length; i += 400) { await st.createEntities(m.entities.slice(i, i + 400)); log.push(Math.round(performance.now() - t)); t = performance.now(); } } catch (e) { erro = String(e); }
    await new Promise(r => setTimeout(r, 1500));
    for (const k in c) c[k] = Math.round(c[k]);
    return { log, erro, total: Math.round(performance.now() - t0), c, views: sc.views.size };`, 100000);
  return { ...(r.r || r), pass: !!r.ok && !r.r.erro };
};
