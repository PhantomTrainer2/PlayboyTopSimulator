// V8 (Cyber 9, item 3): probe dos moradores por proximidade. Gera o cyberpunk (SEED/SIZE), posiciona a câmera a ~25 m
// de um prédio baixo/médio e a ~120 m (longe), e mede: figuras ativas (app.moradoresCyber.stats), programas de shader
// (renderer.info.programs) e erros de página. Uso: SEED=4 node run.mjs http://localhost:3770 tests/v8w2_A2_resident.mjs out/w2a2/res
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  const SEED = +(process.env.SEED || 4), SIZE = process.env.SIZE || 'large';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `window.__cyNoRes = ${process.env.NORES === '1'}; await window.__t.quality('alta'); return 1;`, 60000);
  const g = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    const gen = await t.gen('cyberpunk', { size: '${SIZE}', seed: ${SEED} });
    const m = gen.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await st.updateScene(st.viewSceneId, flat);
    const fac = m.entities.filter(e => e.primitive === 'pack:cyber-facade' && Math.round((e.params.h || 0) / 3) <= 8);
    const f = fac[0];
    window.__resF = f ? { x: f.position[0], z: f.position[2], ry: f.rotation[1], w: f.params.w } : null;
    return { n: m.entities.length, facades: fac.length, F: window.__resF };
  `, 600000);
  if (!g.r) return { pass: false, e: String(g.e).slice(0, 300) };
  await page.waitForTimeout(8000);
  const out = { seed: SEED, size: SIZE, gen: g.r, near: null, far: null };
  const measure = async (d) => mainEval(page, `
    const t = window.__t, app = t.app, F = window.__resF, R = app.engine.renderer;
    // câmera a d metros na normal da fachada, olhando para ela
    const nx = Math.sin(F.ry), nz = Math.cos(F.ry);
    await t.cam(F.x + nx * ${d}, 6, F.z + nz * ${d}, F.x, 3, F.z);
    await t.sleep(4000);
    return { progKeys: (R.info.programs || []).map(p => (p.name || '') + '|' + String(p.cacheKey || '')).sort(), stats: app.moradoresCyber?.stats ?? null, programs: R.info.programs ? R.info.programs.length : null, calls: R.info.render.calls, errs: window.__qaErr || 0 };
  `, 120000);
  out.near = (await measure(25)).r;
  out.far = (await measure(120)).r;
  out.keysNear = out.near?.progKeys; delete out.near?.progKeys; delete out.far?.progKeys;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = !!(out.near && out.near.stats && out.near.stats.slots >= 0) && out.errors.length === 0;
  return out;
};
