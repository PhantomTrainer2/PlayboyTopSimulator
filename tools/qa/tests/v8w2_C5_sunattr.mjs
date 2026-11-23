// V8 W2-C5: atribuição de malhas com sombra (castShadow) dentro da caixa de sombra do SOL. Ver v8w2_C5_attr.mjs (mesma cena e câmera do v9p_base). Para cada malha visível e dentro
// do frustum da câmera, soma 1 chamada e os triângulos por primitivo da entidade (userData.entityId); malhas de lote
// (staticLots) entram como LOT. Não mede tempo: só contagem. Env: MAP, SIZE, SEED, Q, NPCS, TAG.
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
    const g = await t.gen('${MAP}', { size: '${SIZE}', seed: ${SEED} });
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const extra = toks.slice(${NPCS}).map(e => e.id);
    if (extra.length) await st.deleteEntities(extra);
    await t.sleep(3000);
    for (let k = 0; k < 120; k++) { const busy = [...document.querySelectorAll('*')].some(e => e.childElementCount === 0 && /Preparando gráficos/.test(e.textContent || '')); if (!busy) break; await t.sleep(500); }
    await t.sleep(2000);
    const toksNow = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const pts = toksNow.map(e => e.position).filter(Boolean);
    const cx = pts.reduce((a, p) => a + p[0], 0) / Math.max(1, pts.length), cz = pts.reduce((a, p) => a + p[2], 0) / Math.max(1, pts.length);
    return { center: [cx, cz], ents: Object.keys(st.scene.entities).length };
  `, 900000)).r;
  const r = await mainEval(page, `
    const t = window.__t, app = t.app, THREE = await import('three');
    t.cam(${g.center[0]}, 14, ${g.center[1]} + 30, ${g.center[0]}, 1, ${g.center[1]});
    await t.sleep(2500); await t.frames(40);
    let cam = null; app.engine.scene.traverse(o => { if (o.isDirectionalLight && o.castShadow && !cam) cam = o.shadow.camera; }); cam.updateMatrixWorld(true);
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const ents = app.store.scene.entities;
    const byKey = new Map(); let calls = 0, tris = 0;
    const sph = new THREE.Sphere(), wm = new THREE.Matrix4();
    app.engine.scene.traverse(o => {
      if (!o.isMesh || !o.geometry || !o.castShadow) return;
      let v = o; while (v) { if (!v.visible && !(v.userData && v.userData.lotHidden)) return; v = v.parent; }
      if (o.userData && o.userData.lotHidden) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      sph.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
      if (!fr.intersectsSphere(sph)) return;
      const idx = o.geometry.index ? o.geometry.index.count : (o.geometry.attributes.position?.count || 0);
      const tri = Math.floor(idx / 3) * (o.isInstancedMesh ? (o.count || 1) : 1);
      const eid = o.userData && o.userData.entityId;
      const e = eid ? ents[eid] : null;
      const key = e ? ('E:' + (e.kind || '') + ':' + String(e.primitive || e.name || '').replace(/^pack:/, '')) : (o.userData && o.userData.isLot ? 'LOT' : 'OUTRO:' + (o.name || o.type));
      const c = byKey.get(key) || { calls: 0, tris: 0 }; c.calls++; c.tris += tri; byKey.set(key, c); calls++; tris += tri;
    });
    const rows = [...byKey].sort((a, b) => b[1].tris - a[1].tris).slice(0, 40).map(([k, v]) => [k, v.calls, v.tris]);
    return { calls, tris, rows };
  `, 600000);
  if (!r.ok) throw new Error(r.e);
  return { tag: TAG, seed: SEED, center: g.center, calls: r.r.calls, tris: r.r.tris, rows: r.r.rows };
};
