// V7 pacote Tóquio (passo 1, diagnóstico sem editar o jogo) — de onde vêm as chamadas de desenho de Tóquio e da
// cidade moderna, nas mesmas câmeras do v7v4_draws (topo e meia altura). Para cada vista:
//  · chamadas medidas (R.info) e chamadas com a sombra desligada (quanto é passada de sombra);
//  · malhas visíveis e dentro do frustum, agrupadas por tipo de entidade (e primitivo) e por sombra ligada.
// TYPE=japan-modern|city SIZE=medium SEED=4 Q=alta TAG=x
// pass = sem erro de página e números medidos.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v6d_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const TYPE = process.env.TYPE || 'japan-modern', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4);
  const Q = process.env.Q || 'alta', TAG = process.env.TAG || 'x';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  const made = (await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map, E = m.entities;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    window.__t.bounds = m.scene.bounds;
    return { n: E.length, kinds: t.count(E), bounds: m.scene.bounds.size, env: m.scene.environment, weather: m.scene.weather, genMs: g.genMs };`, 900000));
  const out = { TYPE, SIZE, SEED, Q, TAG, gen: made.r || { error: String(made.e || '').slice(0, 300) }, views: {} };
  if (!made.r) return out;
  await page.waitForTimeout(+(process.env.WAIT || 25000));
  const B = (await mainEval(page, 'return window.__t.bounds;')).r, S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
  const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6] };
  for (const [k, c] of Object.entries(VIEWS)) {
    const r = await mainEval(page, `
      const t = window.__t, app = t.app, THREE = await import('three');
      t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(2500);
      // passadas: cada chamada de renderer.render (passe de normais, principal, etc.) com as chamadas que gerou
      const R = app.engine.renderer, passes = [], orig = R.render;
      R.render = function (sc, cm) { const c0 = R.info.render.calls, auto = R.info.autoReset; R.info.autoReset = false; try { return orig.call(this, sc, cm); } finally { passes.push({ ov: sc.overrideMaterial ? sc.overrideMaterial.type : null, calls: R.info.render.calls - c0 }); R.info.autoReset = auto; } };
      await t.frames(3); R.render = orig;
      const passAgg = {}; for (const p of passes) { const k = p.ov || 'main'; passAgg[k] ||= { n: 0, calls: 0 }; passAgg[k].n++; passAgg[k].calls += p.calls; }
      const meas = await t.measure(30);
      const scene = app.engine.scene, cam = app.engine.camera, ents = app.store.scene.entities;
      cam.updateMatrixWorld();
      const fr = new THREE.Frustum(), pm = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      fr.setFromProjectionMatrix(pm);
      const list = [];
      scene.traverse(o => {
        if (!o.isMesh || !o.visible || !o.layers.test(cam.layers)) return;
        for (let p = o; p; p = p.parent) if (!p.visible) return;
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const s = o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld);
        if (!fr.intersectsSphere(s)) return;
        let id = null; for (let p = o; p && !id; p = p.parent) id = p.userData?.entityId || null;
        const e = id ? ents[id] : null;
        const key = e ? (e.kind + (e.primitive ? ':' + e.primitive : '')) : (o.userData.lot ? 'lote' : (o.userData.helper ? 'auxiliar' : 'outro:' + (o.parent?.type || '?')));
        list.push({ o, key, cast: o.castShadow });
      });
      const byKind = {}, byPrim = {};
      for (const { key, cast } of list) {
        const kk = key.split(':')[0];
        byKind[kk] ||= { n: 0, cast: 0 }; byKind[kk].n++; if (cast) byKind[kk].cast++;
        byPrim[key] ||= { n: 0, cast: 0 }; byPrim[key].n++; if (cast) byPrim[key].cast++;
      }
      const topPrim = Object.entries(byPrim).sort((a, b) => b[1].n - a[1].n).slice(0, 30);
      // malhas com vários grupos de material (cada grupo é um desenho) e malhas com instâncias/alfa: quanto custam
      // desenhos previstos por malha: material em array = um por grupo usado; material de face dupla e transparente
      // = duas passadas do three (costas e frente)
      let multiGrp = 0, multiDraws = 0, transp = 0, alphaTest = 0, dbl = 0; const multiBy = {};
      for (const { o, key } of list) {
        const mat = o.material;
        const m0 = Array.isArray(mat) ? mat : [mat];
        const grp = Array.isArray(mat) ? (o.geometry.groups?.length || m0.length) : 1;
        let d = Math.max(1, grp);
        if (m0[0]?.transparent && m0[0]?.side === 2) { d *= 2; dbl++; }
        if (Array.isArray(mat)) multiGrp++;
        multiDraws += d - 1;
        if (d > 1) { const kk = key.split(':').slice(0, 2).join(':'); multiBy[kk] = (multiBy[kk] || 0) + (d - 1); }
        if (mat?.transparent) transp++;
        if (mat?.alphaTest > 0) alphaTest++;
      }
      const topMulti = Object.entries(multiBy).sort((a, b) => b[1] - a[1]).slice(0, 12);
      // sombra desligada em todas as malhas visíveis e no frustum: quanto da conta é a passada de sombra
      for (const x of list) x.o.castShadow = false;
      const noSh = await t.measure(30);
      for (const x of list) x.o.castShadow = x.cast;
      return { passAgg, multiGrp, multiDraws, dbl, transp, alphaTest, topMulti, calls: meas.calls, frame: meas.frame, cpu: meas.cpu, gpu: meas.gpu, programs: meas.programs, tris: meas.tris,
        callsSemSombra: noSh.calls, meshesNoFrustum: list.length, meshesCast: list.filter(x => x.cast).length, byKind, topPrim };`, 240000);
    out.views[k] = r.r || { error: String(r.e || '').slice(0, 300) };
    await page.screenshot({ path: `${outDir}/diag_${TAG}_${TYPE}_${k}.png` });
  }
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  out.pass = !out.errors.length && !!out.views.top?.calls && !!out.views.mid?.calls;
  return out;
};
