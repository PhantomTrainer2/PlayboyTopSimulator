// V8 W2-C5: custo das sombras de luzes de ponto na câmera MID (mesma cena do v9p_base). Mede renderer.info.render.calls
// e triângulos por quadro (como o v9p): linha de base, depois desliga castShadow de UMA luz por vez e mede o delta.
// Restaura cada luz depois. Env: MAP, SIZE, SEED, Q, NPCS, TAG, MAXL (quantas luzes testar, padrão 40).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const MAP = process.env.MAP || 'medieval-city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 2);
const Q = process.env.Q || 'media', NPCS = +(process.env.NPCS || 60), TAG = process.env.TAG || 'x', MAXL = +(process.env.MAXL || 40);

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
    const t = window.__t, app = t.app, R = app.engine.renderer, info = R.info;
    t.cam(${g.center[0]}, 14, ${g.center[1]} + 30, ${g.center[0]}, 1, ${g.center[1]});
    await t.sleep(2500); await t.frames(40);
    const measure = async () => {
      info.autoReset = false; info.reset();
      const calls = [], tris = [];
      const off = app.engine.on('rendered', () => { calls.push(info.render.calls); tris.push(info.render.triangles); info.reset(); });
      await t.frames(30); off && off();
      const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
      info.autoReset = true;
      return { calls: med(calls), tris: med(tris), n: calls.length };
    };
    const base = await measure();
    const lights = [];
    app.engine.scene.traverse(o => { if (o.isLight && o.castShadow) lights.push(o); });
    const rows = [];
    for (const L of lights.slice(0, ${MAXL})) {
      const eid = L.userData && L.userData.entityId;
      const e = eid && app.store.scene.entities[eid];
      L.castShadow = false; if (L.shadow) L.shadow.needsUpdate = true;
      await t.sleep(400); const m = await measure();
      L.castShadow = true; if (L.shadow) L.shadow.needsUpdate = true;
      rows.push({ name: e ? (e.name || e.kind) : (L.name || L.type), pos: [+L.position.x.toFixed(1), +L.position.y.toFixed(1), +L.position.z.toFixed(1)], dCalls: (base.calls ?? 0) - (m.calls ?? 0), dTris: (base.tris ?? 0) - (m.tris ?? 0) });
      await t.sleep(300);
    }
    await t.sleep(1500); const after = await measure();
    return { shadowLights: lights.length, base, after, rows };
  `, 2400000);
  if (!r.ok) throw new Error(r.e);
  return { tag: TAG, seed: SEED, center: g.center, result: r.r };
};
