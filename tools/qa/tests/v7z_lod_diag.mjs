// V7 (Z, diagnóstico do cityLod): para cada vista (topo/meia/rua), classifica as malhas VISÍVEIS de parede, porta e piso
// (cadeia visible + layers + frustum, a mesma conta de v7ub_attr) por: dono (entidade), grupo de prédio, fachada
// ("Parede externa"), andar, e se a view do dono está marcada como escondida pelo cityLod (_lodHidden).
// Também conta quantas views escondidas ainda têm malha visível (deveria ser 0). Só lê; não muda o mapa.
// SIZE=large SEED=4 Q=alta node run.mjs http://localhost:3486 tests/v7z_lod_diag.mjs out/v7z_lod_diag
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', TYPE = process.env.TYPE || 'cyberpunk';
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 60000);
  const g = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const gen = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const m = gen.map, E = m.entities;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const street = E.filter(e => e.kind === 'prop' && e.primitive === 'floor' && /Rua|Avenida/.test(e.name || '') && Math.max(e.params.w, e.params.d) > 30)[0];
    window.__t.bounds = m.scene.bounds; window.__t.street = street ? { x: street.position[0], z: street.position[2], w: street.params.w, d: street.params.d } : null;
    return { n: E.length, bounds: m.scene.bounds.size };
  `, 600000);
  if (!g.r) return { pass: false, e: String(g.e).slice(0, 400) };
  await page.waitForTimeout(+(process.env.WAIT || 25000));
  const b = await mainEval(page, `return { b: window.__t.bounds, s: window.__t.street };`, 240000);
  const B = b.r.b, S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
  const st = b.r.s || { x: cx, z: cz, w: 8, d: 8 };
  const along = st.w >= st.d ? [1, 0] : [0, 1];
  const L = Math.min(Math.max(st.w, st.d) / 2 - 3, 25);
  const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6], street: [st.x - along[0] * L, 1.7, st.z - along[1] * L, st.x + along[0] * 10, 1.6, st.z + along[1] * 10] };
  const out = { SIZE, SEED, Q, TYPE, views: {}, pass: false };
  for (const [k, c] of Object.entries(VIEWS)) {
    await mainEval(page, `window.__t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await window.__t.sleep(2500); return 1;`, 300000);
    const r = await mainEval(page, `
      const THREE = await import('three');
      const app = window.__t.app, cam = app.engine.camera, sc = app.engine.scene, E = app.store.scene?.entities || {};
      const cl = app.cityLod;
      const groups = app.cityLod?.stats || null;
      cam.updateMatrixWorld(); const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      const cat = {}; const sph = new THREE.Sphere(); let total = 0;
      const roofedGroup = new Set(Object.values(E).filter(e => e.groupId && e.roof && e.footprint).map(e => e.groupId));
      const cp = cam.position;
      const samples = [];
      sc.updateMatrixWorld();
      const visit = (o, owner, ownerDetached, path) => {
        if (o.userData && o.userData.entityId !== undefined) owner = o.userData.entityId;
        if (o.isMesh && o.visible !== false && o.layers.test(cam.layers) && o.frustumCulled !== false) {
          if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
          sph.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
          if (fr.intersectsSphere(sph)) {
            total++;
            const e = owner != null ? E[owner] : null;
            const sKind = e ? e.kind : 'none';
            if (sKind === 'wall' || sKind === 'door' || (e && e.kind === 'prop' && e.primitive === 'floor')) {
              const v = owner != null ? app.scenes.view(owner) : null;
              const kind = sKind === 'prop' ? 'floor' : sKind;
              const ext = e.name === 'Parede externa' ? 'fachada' : (e.name || '').slice(0, 24);
              const grp = e.groupId ? (roofedGroup.has(e.groupId) ? 'predio' : 'grupo-sem-telhado') : 'solto';
              const lvl = e.level ?? null;
              const key = kind + '|' + grp + '|' + (grp === 'predio' ? ext : '-') + '|hiddenView=' + !!(v && v._lodHidden);
              cat[key] = (cat[key] || 0) + 1;
              if (samples.length < 6 && grp === 'predio' && (v && v._lodHidden) === false && ext !== 'fachada') samples.push({ id: e.id, kind, name: e.name, lvl, groupId: e.groupId, p: e.position || e.a || null });
            }
          }
        }
        for (const c2 of o.children) if (c2.visible !== false) visit(c2, owner, ownerDetached, path);
      };
      visit(sc, null, false, '');
      // views escondidas com malha visível (deveria ser 0): dono com _lodHidden e ainda na cena
      let hiddenButInScene = 0, hiddenViews = 0;
      for (const id of Object.keys(E)) { const v = app.scenes.view(id); if (v && v._lodHidden) { hiddenViews++; if (v.root && v.root.parent && v.root.parent.isScene !== undefined && v.e?.kind !== 'wall' && v.e?.kind !== 'door' && v.e?.kind !== 'prop') hiddenButInScene++; } }
      const top = Object.entries(cat).sort((a, b) => b[1] - a[1]).slice(0, 30);
      return { total, top, samples, hiddenViews, hiddenButInScene, stats: cl ? cl.stats : null, cam: [cp.x, cp.y, cp.z].map(v => +v.toFixed(1)) };
    `, 120000);
    out.views[k] = r.r || { err: String(r.e).slice(0, 300) };
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = Object.values(out.views).every(v => v && v.total > 0);
  return out;
};
