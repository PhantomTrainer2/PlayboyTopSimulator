// V5 pacote T1 — diagnóstico: estado das sombras (sol, luzes, shadowMap) na vista de cima × de perto.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const r = (await mainEval(page, `const t = window.__t, app = t.app, st = app.store, R = app.engine.renderer;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false });
    const g = await t.gen('city', { size: 'small', seed: 404, night: false });
    const b = g.map.scene.bounds, cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2, S = b.size;
    const snap = () => { const L = []; app.engine.scene.traverse(o => { if (o.isLight && o.castShadow) L.push((o.type) + (o.visible ? '' : '(inv)') + (o.userData._pad ? '(pad)' : '')); }); const env = app.scenes.environment; return { shadowMap: R.shadowMap.enabled, sun: env?.sun ? [env.sun.castShadow, env.sun.visible, +env.sun.intensity.toFixed(2)] : null, casters: L, focus: app.scenes.focus?.toArray?.().map(v => Math.round(v)) }; };
    t.cam(cx, S * 0.9, cz + 1, cx, 0, cz); await t.sleep(6000); const top = snap();
    t.cam(cx - S * 0.35, S * 0.35, cz + S * 0.35, cx, 0, cz); await t.sleep(6000); const obl = snap();
    return { top, obl };`, 900000)).r;
  return { r, pass: true };
};
