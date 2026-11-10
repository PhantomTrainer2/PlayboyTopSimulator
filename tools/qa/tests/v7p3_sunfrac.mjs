// V7-P3: fração de quadros em que a sombra do sol é redesenhada (sun.shadow.needsUpdate após o throttle).
// TYPE=city SIZE=medium SEED=3, 180 quadros, qualidade "média". Só mede (embrulha _throttleSunShadow).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  return (await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false });
    const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
    t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz); await t.sleep(6000);
    const sc = window.vtt.scenes; const sun = sc.environment?.sun || window.vtt.environment?.sun;
    if (!sun) return { erro: 'sem sol' };
    let n = 0, flagged = 0; const orig = sc._throttleSunShadow;
    sc._throttleSunShadow = function (...a) { const r = orig.apply(this, a); n++; if (sun.shadow.needsUpdate) flagged++; return r; };
    await t.frames(180);
    sc._throttleSunShadow = orig;
    return { quadros: n, redesenhos: flagged, fracao: +(flagged / Math.max(1, n)).toFixed(3) };`, 900000)).r;
};
