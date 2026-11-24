// W3: chamadas de desenho (render.calls) e triângulos por quadro na câmera MID, com mediana e média em N quadros,
// e nº de programas de shader. Mesma cena do w3_sunprobe (medieval-city, medium, semente 2, Q=media, 60 NPCs).
// Env: SEED, Q, NPCS, TAG, N (quadros, padrão 120), CX/CZ (centro opcional da câmera).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const MAP = process.env.MAP || 'medieval-city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 2);
const Q = process.env.Q || 'media', NPCS = +(process.env.NPCS || 60), TAG = process.env.TAG || 'x', N = +(process.env.N || 120);
const CX = process.env.CX, CZ = process.env.CZ;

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
    const t = window.__t, app = t.app, R = app.engine.renderer;
    const cx = ${CX ? +CX : 'null'} ?? ${g.center[0]}, cz = ${CZ ? +CZ : 'null'} ?? ${g.center[1]};
    t.cam(cx, 14, cz + 30, cx, 1, cz);
    await t.sleep(2500); await t.frames(40);
    R.info.autoReset = false;
    const calls = [], tris = [];
    const sh = app.scenes.environment.sun.shadow;
    for (let i = 0; i < ${N}; i++) {
      R.info.reset();
      await t.frames(1);
      calls.push(R.info.render.calls); tris.push(R.info.render.triangles);
    }
    const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    return { calls: { median: med(calls), mean: +avg(calls).toFixed(1), max: Math.max(...calls) },
      tris: { median: med(tris), mean: Math.round(avg(tris)) }, programs: R.info.programs.length, frames: calls.length, cx, cz };
  `, 900000);
  if (!r.ok) throw new Error('draws: ' + r.e);
  return { tag: TAG, seed: SEED, center: g.center, result: r.r };
};
