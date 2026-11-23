// V8 W2-C5: quais componentes da assinatura de _throttleSunShadow mudam ENTRE QUADROS, por mover, na caixa do sol.
// Câmera MID, mesma cena do v9p_base. Tira duas fotos (quadro N e N+1) de cada mover (tokens e views com tick) que está
// dentro da caixa, compara x, y, z, rotation.y, openT, angle, facing e conta NaN. Env: MAP, SIZE, SEED, Q, NPCS, TAG.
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
    const THREE = await import('three');
    const sun = sm.environment && sm.environment.sun, sh = sun.shadow, tp = sun.target.position;
    const r2 = (sh.camera.right * 1.2) ** 2, w = new THREE.Vector3();
    const snap = () => {
      const out = new Map();
      for (const v of sm._moverList()) {
        const tok = v.e?.kind === 'token';
        if (!tok && !v.tick) continue;
        if (!v.root.visible) continue;
        v.root.getWorldPosition(w);
        if ((w.x - tp.x) ** 2 + (w.z - tp.z) ** 2 > r2) continue;
        out.set(v.e?.id || String(Math.random()), { k: (v.e?.primitive || v.e?.kind || '?'), x: w.x, y: w.y, z: w.z, ry: v.root.rotation.y, openT: v.openT ?? null, angle: v.angle ?? null, facing: v.e?.facing ?? null });
      }
      return out;
    };
    const A = snap(); await t.frames(1); const B = snap();
    const diff = {}; let nanCount = 0, n = 0;
    for (const [id, a] of A) {
      const b = B.get(id); if (!b) continue; n++;
      const ch = [];
      for (const f of ['x', 'y', 'z', 'ry', 'openT', 'angle', 'facing']) {
        const va = a[f], vb = b[f];
        if ((typeof va === 'number' && Number.isNaN(va)) || (typeof vb === 'number' && Number.isNaN(vb))) nanCount++;
        if (va !== vb) ch.push(f);
      }
      if (ch.length) { const key = a.k + ' [' + ch.join('+') + ']'; diff[key] = (diff[key] || 0) + 1; }
    }
    return { movers: n, nan: nanCount, changedBetweenFrames: diff };
  `, 900000);
  if (!r.ok) throw new Error(r.e);
  return { tag: TAG, seed: SEED, center: g.center, result: r.r };
};
