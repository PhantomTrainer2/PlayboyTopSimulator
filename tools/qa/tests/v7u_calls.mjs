// V7 pacote U: de onde vêm as draw calls na vista de rua do cyberpunk. Oculta grupos de primitivas um a um e mede.
// SIZE=large node run.mjs http://localhost:3377 tests/v7u_calls.mjs out/v7u
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (e) {} return 1;`, 60000);
  const SIZE = process.env.SIZE || 'large';
  const g = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const m = (await t.gen('cyberpunk', { size: '${SIZE}', seed: 4 }));
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.map.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const props = Object.values(st.scene.entities).filter(e => e.kind === 'prop' || e.kind === 'light' || e.kind === 'emitter');
    const B = m.map.scene.bounds; const cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
    const st0 = m.map.entities.find(e => e.kind === 'prop' && e.primitive === 'floor' && /Rua|Avenida/.test(e.name || '') && Math.max(e.params.w, e.params.d) > 30);
    const sx = st0 ? st0.position[0] : cx, sz = st0 ? st0.position[2] : cz;
    const along = st0 && st0.params.w >= st0.params.d ? [1, 0] : [0, 1];
    t.cam(sx - along[0] * 20, 1.7, sz - along[1] * 20, sx + along[0] * 10, 1.6, sz + along[1] * 10);
    await t.sleep(2500);
    return { sx, sz, n: props.length };
  `, 600000);
  const measure = async () => (await mainEval(page, `await window.__t.sleep(1500); return await window.__t.measure(90);`, 120000)).r;
  const base0 = await measure();
  const rows = [];
  const groups = await mainEval(page, `
    const st = window.__t.app.store, app = window.__t.app;
    const cnt = {};
    for (const e of Object.values(st.scene.entities)) {
      if (e.kind !== 'prop' && e.kind !== 'light' && e.kind !== 'emitter' && e.kind !== 'wall' && e.kind !== 'door' && e.kind !== 'window') continue;
      const k = e.kind === 'prop' ? (e.primitive || 'prop') : e.kind;
      cnt[k] = (cnt[k] || 0) + 1;
    }
    return Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 30);
  `, 60000);
  for (const [k] of groups.r) {
    await mainEval(page, `
      const st = window.__t.app.store, app = window.__t.app; const k = ${JSON.stringify(k)};
      window.__t.hid = window.__t.hid || [];
      for (const e of Object.values(st.scene.entities)) {
        const kk = e.kind === 'prop' ? (e.primitive || 'prop') : e.kind;
        if (kk !== k) continue;
        const v = app.scenes.view(e.id); if (v?.root) { v.root.visible = false; window.__t.hid.push(v.root); }
      }
      return window.__t.hid.length;
    `, 120000);
    const m = await measure();
    rows.push({ hidden: k, calls: m?.calls, frame: m?.frame });
    await mainEval(page, `for (const r of window.__t.hid) r.visible = true; window.__t.hid = []; return 1;`, 60000);
  }
  return { base: { calls: base0?.calls, frame: base0?.frame }, g: g.r, rows };
};
