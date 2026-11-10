import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('city', { size: 'medium', seed: 3, night: false }); const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz); await t.sleep(6000); return 1;`, 600000);
  const r = await mainEval(page, `const sm = window.vtt.scenes; const V = [...sm.views.values()]; const cat = {};
    for (const v of V) { const k = (v.e?.kind || '?') + (v._lodDetached ? '/det' : '') + (v._lodSleep ? '/sleep' : '') + (v.tick ? '' : '/notick'); cat[k] = (cat[k] || 0) + 1; }
    const called = {}; const wr = [];
    for (const v of V) if (v.tick) { const o = v.tick; const k = (v.e?.kind || '?') + (v._lodDetached ? '/det' : ''); wr.push([v, o]); v.tick = function (...a) { called[k] = (called[k] || 0) + 1; return o.apply(this, a); }; }
    sm._tick(0.016, 0); for (const [v, o] of wr) v.tick = o;
    return { cat, called, src: sm._tick.toString().slice(0, 200) };`, 600000);
  return r.r;
};
