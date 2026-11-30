// W4 validação visual: preparo comum (cena nova, mapa gerado como o diálogo, clima do mapa, dia opcional).
// Guarda o mapa em globalThis.__w4 (só dentro da página; nada grande volta ao Node).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { ev } from './v5l_lib.mjs';

export async function setup(page, base, type, { size = 'medium', seed = 1, day = false, extra = {} } = {}) {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await ev(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); return 1;`, 120000);
  const r = await ev(page, `
    const t = window.__t, app = t.app, st = app.store;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false });
    const g = await t.gen(${JSON.stringify(type)}, Object.assign({ size: ${JSON.stringify(size)}, seed: ${seed} }, ${JSON.stringify(extra)}));
    const m = g.map; globalThis.__w4 = m;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    ${day ? "flat['environment.timeOfDay'] = 14; flat['environment.skyPreset'] = 'afternoon';" : ''}
    await st.updateScene(st.viewSceneId, flat);
    if (m.scene.traffic) await st.updateScene(st.viewSceneId, { traffic: m.scene.traffic }).catch(() => null);
    await t.sleep(6000);
    const B = m.scene.bounds || {};
    return { n: m.entities.length, genMs: g.genMs, createMs: g.createMs, worstFrame: g.worstFrame, bounds: B, env: { tod: m.scene.environment?.timeOfDay, sky: m.scene.environment?.skyPreset } };`, 900000);
  return r;
}
export { ev };
