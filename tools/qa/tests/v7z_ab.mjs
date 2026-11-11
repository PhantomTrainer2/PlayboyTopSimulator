// V7 (Z): A/B do corte de portas de fachada (mods/cityLod.js, app.settings.cityLodDoors) na MESMA sessão e mapa.
// Mede callsFull (quadro inteiro, mesma métrica de v7ub_attr) nas vistas topo/meia/rua, primeiro com as portas de
// fachada fora do corte (antes) e depois com o corte (depois). LOTS=1 liga o lote estático (engine/staticLots.js).
// SIZE=large SEED=4 TYPE=cyberpunk LOTS=0 TAG=x node run.mjs http://localhost:3486 tests/v7z_ab.mjs out/v7z_ab
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', TYPE = process.env.TYPE || 'cyberpunk', TAG = process.env.TAG || 'x';
  await mainEval(page, `await window.__t.quality('${Q}'); ${process.env.LOTS === '1' ? "window.vtt.engine.applyGraphics({ staticLots: true, instancing: true });" : ''} await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 60000);
  const g = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const T0 = performance.now();
    const gen = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const createMs = Math.round(performance.now() - T0);
    const m = gen.map, E = m.entities;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const street = E.filter(e => e.kind === 'prop' && e.primitive === 'floor' && /Rua|Avenida/.test(e.name || '') && Math.max(e.params.w, e.params.d) > 30)[0];
    window.__t.bounds = m.scene.bounds; window.__t.street = street ? { x: street.position[0], z: street.position[2], w: street.params.w, d: street.params.d } : null;
    return { n: E.length, createMs, bounds: m.scene.bounds.size };
  `, 600000);
  if (!g.r) return { pass: false, e: String(g.e).slice(0, 400) };
  await page.waitForTimeout(+(process.env.WAIT || 25000));
  const b = await mainEval(page, `return { b: window.__t.bounds, s: window.__t.street };`, 240000);
  const B = b.r.b, S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
  const stt = b.r.s || { x: cx, z: cz, w: 8, d: 8 };
  const along = stt.w >= stt.d ? [1, 0] : [0, 1];
  const L = Math.min(Math.max(stt.w, stt.d) / 2 - 3, 25);
  const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6], street: [stt.x - along[0] * L, 1.7, stt.z - along[1] * L, stt.x + along[0] * 10, 1.6, stt.z + along[1] * 10] };
  const out = { SIZE, SEED, Q, TYPE, TAG, LOTS: process.env.LOTS || '0', n: g.r.n, createMs: g.r.createMs, modes: {}, pass: false };
  const setDoors = on => mainEval(page, `const app = window.__t.app; app.settings.cityLodDoors = ${on}; app.cityLod?.refresh(); await window.__t.sleep(2500); return 1;`, 120000);
  for (const mode of ['antes', 'depois']) {
    await setDoors(mode === 'depois');
    out.modes[mode] = {};
    for (const [k, c] of Object.entries(VIEWS)) {
      await mainEval(page, `window.__t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await window.__t.sleep(2500); return 1;`, 300000);
      const mf = (await mainEval(page, `
        const t = window.__t, app = t.app, R = app.engine.renderer, P = app.engine.postfx, E = app.engine;
        const full = []; const origRender = P.render;
        const hA = () => { R.info.autoReset = false; R.info.reset(); };
        P.render = function (...a) { const r = origRender.apply(this, a); full.push(R.info.render.calls); return r; };
        E.preRender.unshift(hA);
        try { for (let i = 0; i < 60; i++) await new Promise(r => requestAnimationFrame(r)); }
        finally { P.render = origRender; E.preRender.splice(E.preRender.indexOf(hA), 1); R.info.autoReset = true; }
        const s = full.slice().sort((x, y) => x - y);
        return { callsFull: s.length ? s[s.length >> 1] : null, nFull: full.length, doorsHidden: app.cityLod?.stats?.hiddenDoors ?? null };
      `, 240000)).r;
      out.modes[mode][k] = mf;
    }
  }
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 5);
  out.pass = Object.values(out.modes).every(md => Object.values(md).every(v => v && v.callsFull > 0));
  return out;
};
