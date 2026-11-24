// W3: a sombra do sol AINDA reage a mudanças reais (controle do conserto de ULP do sunSig).
// Mede o nº de marcações (sun.shadow.needsUpdate) em 6 quadros parados; depois move o foco da câmera 1 m
// (cameras.target) e troca a hora do dia (environment.timeOfDay 15 -> 9); conta quantos quadros até a marcação.
// Env: SEED, Q, NPCS, TAG.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const MAP = process.env.MAP || 'medieval-city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 2);
const Q = process.env.Q || 'media', NPCS = +(process.env.NPCS || 60), TAG = process.env.TAG || 'x';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {}
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}' });
    await window.__t.sleep(1000); return 1;`, 120000);
  const gr = await mainEval(page, `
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
  `, 900000);
  if (!gr.ok) throw new Error('setup: ' + gr.e);
  const g = gr.r;
  const r = await mainEval(page, `
    const t = window.__t, app = t.app, sm = app.scenes, sh = sm.environment.sun.shadow;
    t.cam(${g.center[0]}, 14, ${g.center[1]} + 30, ${g.center[0]}, 1, ${g.center[1]});
    await t.sleep(2500); await t.frames(40);
    let marks = 0, cur = !!sh.needsUpdate;
    Object.defineProperty(sh, 'needsUpdate', { configurable: true, get() { return cur; }, set(v) { if (v && !cur) marks++; cur = v; } });
    const run = async n => { const out = []; for (let i = 0; i < n; i++) { const m0 = marks; await t.frames(1); out.push(marks - m0); } return out; };
    const still = await run(6);
    const cam0 = app.engine.camera.position.toArray();
    app.cameras.target.x += 1;
    const afterMove = await run(6);
    await st_timeOfDay(9);
    const afterTod = await run(12);
    async function st_timeOfDay(h) { const st = app.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': h }); await t.sleep(1500); }
    Object.defineProperty(sh, 'needsUpdate', { configurable: true, writable: true, value: cur });
    const firstHit = a => { const i = a.findIndex(x => x > 0); return i < 0 ? null : i + 1; };
    return { stillMarks: still, stillTotal: still.reduce((a, b) => a + b, 0), moveFocus1m: afterMove, firstFrameAfterMove: firstHit(afterMove), timeOfDay9: afterTod, firstFrameAfterTod: firstHit(afterTod) };
  `, 900000);
  if (!r.ok) throw new Error('react: ' + r.e);
  return { tag: TAG, seed: SEED, center: g.center, result: r.r };
};
