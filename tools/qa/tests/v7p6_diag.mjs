// V7-P6 (diagnóstico): quantas views de props estão fora da cena, por quê (LOD do cityLod ou outra causa),
// e o custo de JS por quadro da varredura de views (_tick) com e sem as views fora da cena.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false }); const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz); await t.sleep(6000); return 1;`, 600000);
  const r = await mainEval(page, `const app = window.vtt, sm = app.scenes; const V = [...sm.views.values()];
    const byKind = {}; let detProp = 0, detLod = 0, detOther = 0, detKinds = {}, attachedProp = 0;
    for (const v of V) { const k = v.e?.kind || '?'; byKind[k] = (byKind[k] || 0) + 1;
      if (k === 'prop') { if (v.root.parent) attachedProp++; else { detProp++; if (v._lodDetached) detLod++; else detOther++; } } }
    const tickers = V.filter(v => v.tick && !v._lodSleep).length;
    // custo da varredura: a mesma iteração que _tick faz, com as views como estão e só com as que estão na cena
    const cam = app.engine.camera; const live = V.filter(v => v.root.parent || v.e?.kind !== 'prop');
    const sweep = (arr) => { const t0 = performance.now(); for (let k = 0; k < 300; k++) for (const v of arr) { if (v.tick && !v._lodSleep) { try { v.tick(0.0001, 0, cam); } catch {} } } return (performance.now() - t0) / 300; };
    const allMs = [], liveMs = [];
    for (let r = 0; r < 3; r++) { allMs.push(+sweep(V).toFixed(3)); liveMs.push(+sweep(live).toFixed(3)); }
    const ts = []; for (let k = 0; k < 200; k++) { const t0 = performance.now(); sm._tick(0.0001, 0); ts.push(performance.now() - t0); }
    ts.sort((a, b) => a - b);
    return { views: V.length, byKind, prop: { attached: attachedProp, detached: detProp, detachedByLod: detLod, detachedOther: detOther }, tickers,
      sweepAllMs: allMs, sweepLiveMs: liveMs, tickMedianMs: +ts[100].toFixed(3), tickP90Ms: +ts[180].toFixed(3), lod: app.cityLod?.stats, movers: sm._movers?.length, trees: sm._trees?.length };`, 600000);
  return r.r;
};
