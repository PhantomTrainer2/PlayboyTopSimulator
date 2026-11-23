// V8 W2-C5: movimento por quadro do ALVO do sol, da posição do sol e da câmera (câmera MID, mesma cena do v9p_base).
// Conta quadros em que o alvo se move mais que 1 texel da sombra (passo = 2 * right / 2048) e o maior deslocamento.
// Env: MAP, SIZE, SEED, Q, NPCS, TAG, N (quadros, padrão 60).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const MAP = process.env.MAP || 'medieval-city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 2);
const Q = process.env.Q || 'media', NPCS = +(process.env.NPCS || 60), TAG = process.env.TAG || 'x', N = +(process.env.N || 60);

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {}
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}' });
    await window.__t.sleep(1000); return 1;`, 120000);
  const g = (await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 15 });
    await t.gen('${MAP}', { size: '${SIZE}', seed: ${SEED} });
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const extra = toks.slice(${NPCS}).map(e => e.id);
    if (extra.length) await st.deleteEntities(extra);
    await t.sleep(3000);
    for (let k = 0; k < 120; k++) { const busy = [...document.querySelectorAll('*')].some(e => e.childElementCount === 0 && /Preparando gráficos/.test(e.textContent || '')); if (!busy) break; await t.sleep(500); }
    await t.sleep(2000);
    const toksNow = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const pts = toksNow.map(e => e.position).filter(Boolean);
    return { center: [pts.reduce((a, p) => a + p[0], 0) / Math.max(1, pts.length), pts.reduce((a, p) => a + p[2], 0) / Math.max(1, pts.length)] };
  `, 900000)).r;
  const r = await mainEval(page, `
    const t = window.__t, app = t.app, sm = app.scenes;
    t.cam(${g.center[0]}, 14, ${g.center[1]} + 30, ${g.center[0]}, 1, ${g.center[1]});
    await t.sleep(2500); await t.frames(40);
    const sun = sm.environment && sm.environment.sun, sh = sun.shadow;
    const texel = 2 * sh.camera.right / 2048;
    const cam = app.engine.camera;
    const rows = [];
    for (let i = 0; i < ${N}; i++) {
      rows.push({ tgt: sun.target.position.toArray(), sun: sun.position.toArray(), cam: cam.position.toArray(), camRot: cam.rotation.toArray().slice(0, 3) });
      await t.frames(1);
    }
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const st = { tgtMoved: 0, tgtAboveTexel: 0, tgtMaxStep: 0, sunMoved: 0, camMoved: 0, camRotMoved: 0, texel };
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i];
      const dt = d(a.tgt, b.tgt); if (dt > 1e-6) st.tgtMoved++; if (dt > texel) st.tgtAboveTexel++; if (dt > st.tgtMaxStep) st.tgtMaxStep = dt;
      if (d(a.sun, b.sun) > 1e-6) st.sunMoved++;
      if (d(a.cam, b.cam) > 1e-6) st.camMoved++;
      if (d(a.camRot, b.camRot) > 1e-6) st.camRotMoved++;
    }
    st.tgtMaxStep = +st.tgtMaxStep.toFixed(5); st.texel = +texel.toFixed(5);
    return { frames: rows.length, ...st, tgtFirst: rows[0].tgt.map(v => +v.toFixed(3)), tgtLast: rows[rows.length - 1].tgt.map(v => +v.toFixed(3)) };
  `, 900000);
  if (!r.ok) throw new Error(r.e);
  return { tag: TAG, seed: SEED, center: g.center, result: r.r };
};
