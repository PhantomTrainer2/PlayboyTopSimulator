// V8 pacote B2 — programas GL novos por causa das mudanças B2 (clareiras de flores e queda perto da câmera), medidos na
// MESMA sessão: features desligadas (manchas vazias e __noLeaves) -> aquece -> liga -> aquece. Compara as chaves de programa
// (info.programs) e lista as que surgiram depois de ligar. Contagens absolutas variam entre execuções; o conjunto não.
// Env: SIZE (medium), SEED (6), Q (media).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 6), Q = process.env.Q || 'media';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); try { await import('/js/build/themeCity.js'); } catch (err) {}
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}' }); await window.__t.sleep(800); return 1;`, 120000);
  const g = (await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 });
    await t.gen('japan-feudal', { size: '${SIZE}', seed: ${SEED} });
    const E = Object.values(st.scene.entities);
    const ter = E.find(e => e.kind === 'terrain');
    const sak = E.find(e => e.kind === 'prop' && /sakura/.test(String(e.primitive || '')))?.position || [0, 0, 0];
    await t.sleep(3000);
    for (let k = 0; k < 120; k++) { const busy = [...document.querySelectorAll('*')].some(e => e.childElementCount === 0 && /Preparando gráficos/.test(e.textContent || '')); if (!busy) break; await t.sleep(500); }
    window.__b2 = { patches: ter?.grass?.flowerPatches || [], sak };
    return { patches: window.__b2.patches.length, sak };`, 900000)).r;
  const keysJs = `(() => { const P = window.vtt.engine.renderer.info.programs || []; return P.map(p => String(p.cacheKey || p.name || p.id)); })()`;
  const warm = async (label) => (await mainEval(page, `
    const t = window.__t, app = t.app;
    const cams = [
      [window.__b2.sak[0] + 3.5, 1.7, window.__b2.sak[2] + 3.5, window.__b2.sak[0], 2.2, window.__b2.sak[2]],
      [window.__b2.sak[0], 40, window.__b2.sak[2] + 2, window.__b2.sak[0], 0, window.__b2.sak[2]],
    ];
    for (const c of cams) { t.cam(...c); await t.sleep(2500); await t.frames(60); }
    const keys = ${keysJs};
    return { label: '${label}', n: keys.length, keys };`, 900000)).r;
  // 1) desligado: sem manchas e sem queda
  await mainEval(page, `const v = window.vtt.scenes.viewsOf('terrain')[0]; v._applyGrassSettings({ ...v.grassCfg, flowerPatches: [] }); window.__noLeaves = true; await window.__t.sleep(3000); return 1;`, 120000);
  const off = await warm('off');
  // 2) só as manchas ligadas (queda desligada)
  await mainEval(page, `const v = window.vtt.scenes.viewsOf('terrain')[0]; v._applyGrassSettings({ ...v.grassCfg, flowerPatches: window.__b2.patches }); await window.__t.sleep(3000); return 1;`, 120000);
  const patchesOn = await warm('patches-only');
  // 3) manchas e queda ligadas
  await mainEval(page, `window.__noLeaves = false; await window.__t.sleep(3000); return 1;`, 120000);
  const on = await warm('both');
  const offSet = new Set(off.keys), pSet = new Set(patchesOn.keys);
  const addedPatches = patchesOn.keys.filter(k => !offSet.has(k));
  const addedFall = on.keys.filter(k => !pSet.has(k));
  const short = k => k.slice(0, 90);
  return { g, off: off.n, patchesOn: patchesOn.n, both: on.n, newWithPatches: addedPatches.length, newWithFall: addedFall.length,
    patchKeys: addedPatches.map(short), fallKeys: addedFall.map(short) };
};
