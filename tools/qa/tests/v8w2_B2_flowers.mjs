// V8 pacote B2 (item 1) — capturas das clareiras de flores no solo (japan-feudal): vista do alto sobre a primeira
// mancha, de perto (flores com caule e cabeça) e geral. Também lê a lista de manchas do terreno (grass.flowerPatches).
// Env: SIZE (padrão medium), SEED (4), Q (media), TAG (pasta de saída, já é o outDir).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'media';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); try { await import('/js/build/themeCity.js'); } catch (err) {}
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}' }); await window.__t.sleep(800); return 1;`, 120000);
  const info = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 });
    const g = await t.gen('japan-feudal', { size: '${SIZE}', seed: ${SEED} });
    const E = Object.values(st.scene.entities);
    const ter = E.find(e => e.kind === 'terrain');
    const patches = ter?.grass?.flowerPatches || [];
    await t.sleep(2500);
    for (let k = 0; k < 120; k++) { const busy = [...document.querySelectorAll('*')].some(e => e.childElementCount === 0 && /Preparando gráficos/.test(e.textContent || '')); if (!busy) break; await t.sleep(500); }
    await t.sleep(1500);
    const toks = E.filter(e => e.kind === 'token' && e.position).map(e => e.position);
    const cx = toks.length ? toks.reduce((a, p) => a + p[0], 0) / toks.length : 0, cz = toks.length ? toks.reduce((a, p) => a + p[2], 0) / toks.length : 0;
    const p0 = patches[0] || null;
    const y0 = p0 ? (app.scenes.viewsOf('terrain')[0]?.surfaceHeightAt(p0.x, p0.z) ?? 0) : 0;
    return { n: g.n, patches: patches.map(p => ({ x: p.x, z: p.z, r: p.r, colors: p.colors })), p0: p0 ? [p0.x, y0, p0.z] : null, center: [cx, cz] };`, 900000);
  const P = info.r;
  const shots = { overview: [P.center[0], 70, P.center[1] + 4, P.center[0], 0, P.center[1]] };
  if (P.p0) {
    shots.patch_top = [P.p0[0], 16, P.p0[2] + 0.5, P.p0[0], P.p0[1], P.p0[2]];
    shots.patch_near = [P.p0[0] + 2.6, P.p0[1] + 1.1, P.p0[2] + 3.2, P.p0[0], P.p0[1] + 0.2, P.p0[2]];
  }
  const names = [];
  for (const [k, c] of Object.entries(shots)) {
    await mainEval(page, `window.__t.cam(${c.join(',')}); await window.__t.sleep(2500); await window.__t.frames(20); return 1;`, 240000);
    await page.screenshot({ path: `${outDir}/feudal_${SIZE}_${SEED}_${k}.png` });
    names.push(k);
  }
  return { patches: P.patches.length, p0: P.p0, n: P.n, shots: names };
};
