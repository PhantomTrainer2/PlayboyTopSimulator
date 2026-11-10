import { joinAsGM, mainEval } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('cyberpunk', { size: 'small', seed: 4 });
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    await st.updateScene(st.viewSceneId, flat);
    await new Promise(r => setTimeout(r, 3000));
    const env = app.environment, P = app.engine.postfx;
    let err = null; try { env.update(0.016); } catch (e) { err = String(e && e.stack || e).slice(0, 400); }
    const after = P?.atmosphere && { dens: P.atmosphere.uniforms.fogDensity.value, en: P.atmosphere.uniforms.fogEnabled.value }; const bT2 = P?.bloomPass?.threshold;
    return { err, after, bT2, hasEnvUpdate: typeof env.update, same: P?.atmosphere === app.engine.postfx.atmosphere, gen: m.scene.environment, stored: st.scene.environment, settings: env.settings && { fog: env.settings.fog, bt: env.settings.bloomThreshold, tod: env.settings.timeOfDay }, uni: P?.atmosphere && { dens: P.atmosphere.uniforms.fogDensity.value, light: P.atmosphere.uniforms.fogLight.value.x, en: P.atmosphere.uniforms.fogEnabled.value }, bloomT: P?.bloomPass?.threshold, preset: app.engine.settings.preset, bloom: app.engine.settings.bloom };
  `, 90000);
  return { r, pass: !!r.ok };
};
