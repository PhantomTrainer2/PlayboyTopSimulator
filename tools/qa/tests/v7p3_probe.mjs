// V7-P3 (item 3): decomposição das chamadas de desenho por passe (principal × sombra × pós-processamento)
// e por categoria (objetos visíveis no frustum, por userData/nome/material). Qualidade "média".
// TYPES=a,b  SIZE=medium  SEED=3  REPS=3. Saída: por mapa, medianas dos quadros e a tabela de categorias.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPES = (process.env.TYPES || 'city,medieval-city,village,horror-city,cyberpunk').split(',');
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3), REPS = +(process.env.REPS || 3);
  const out = {};
  for (const type of TYPES) {
    const g = (await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
      const g = await t.gen('${type}', { size: '${SIZE}', seed: ${SEED}, night: false });
      const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
      t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz);
      window.vtt.engine.settings.staticLots = ${process.env.LOTS === '0' ? 'false' : 'true'}; window.vtt.engine.settings.instancing = ${process.env.INST === '1' ? 'true' : 'false'}; await t.sleep(6000);
      const app = window.vtt, E = app.engine, R = E.renderer, P = E.postfx, S = E.scene;
      const reps = [];
      for (let k = 0; k < ${REPS}; k++) {
        const acc = { frames: 0, total: [], shadow: [], main: [], post: [], cpu: [] };
        let cur = null, shadowCur = 0, mainDelta = 0, postDelta = 0, frameTotal = 0;
        const origShadow = R.shadowMap.render;
        R.shadowMap.render = function (...a) { const c0 = R.info.render.calls; try { return origShadow.apply(this, a); } finally { shadowCur += R.info.render.calls - c0; } };
        const origRender = R.render;
        R.render = function (scene, cam) {
          const c0 = R.info.render.calls, s0 = shadowCur;
          try { return origRender.apply(this, arguments); } finally {
            const d = R.info.render.calls - c0, sh = shadowCur - s0;
            if (scene === S) { mainDelta += d - sh; }
            else postDelta += d - sh;
            if (scene === S) { /* sombra contada aqui */ }
          }
        };
        const origP = P.render;
        P.render = function (...a) {
          mainDelta = 0; postDelta = 0; shadowCur = 0;
          R.info.autoReset = false; R.info.reset();
          const c0 = 0;
          try { return origP.apply(this, a); } finally {
            acc.frames++; acc.total.push(R.info.render.calls - c0); acc.shadow.push(shadowCur); acc.main.push(mainDelta); acc.post.push(postDelta);
          }
        };
        const savedAuto = R.info.autoReset;
        await t.sleep(3000);
        // amostragem: 90 quadros
        const start = acc.frames; const t0 = performance.now();
        while (acc.frames - start < 90 && performance.now() - t0 < 60000) await new Promise(r => requestAnimationFrame(r));
        P.render = origP; R.render = origRender; R.shadowMap.render = origShadow; R.info.autoReset = savedAuto;
        const med = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null; // V7 (P3): média (a mediana zerava a sombra com redesenho em 25% dos quadros)
        reps.push({ frames: acc.frames - start, total: med(acc.total.slice(start)), shadow: med(acc.shadow.slice(start)), main: med(acc.main.slice(start)), post: med(acc.post.slice(start)) });
      }
      // categorias: objetos visíveis no frustum da câmera (passe principal) e de sombra (aprox.)
      const cam = E.camera; cam.updateMatrixWorld();
      
      const { Frustum, Matrix4, Sphere, Vector3 } = await import('/vendor/three/build/three.module.js').catch(() => ({}));
      const cats = {}, mats = {}, geos = {}; let meshes = 0, inView = 0, castCount = 0, tris = 0;
      if (Frustum) {
        const F = new Frustum(); F.setFromProjectionMatrix(new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
        const sp = new Sphere();
        S.traverse(o => {
          if (!o.isMesh || !o.visible) return;
          meshes++;
          if (o.castShadow) castCount++;
          const gs = o.geometry; if (gs) { if (!gs.boundingSphere) gs.computeBoundingSphere(); sp.copy(gs.boundingSphere).applyMatrix4(o.matrixWorld); }
          if (!gs || !F.intersectsSphere(sp)) return;
          inView++;
          const ud = o.userData || {}; const pa = o.parent || {}; let en = null; for (let q = o; q && !en; q = q.parent) if (q.userData && q.userData.entityId) en = app.store.scene?.entities?.[q.userData.entityId] || null;
          const cat = en ? ((en.kind || '') + ':' + (en.primitive || en.name || '')) : (ud.kind || ud.prop || ud.type || (o.name ? o.name.split(/[_:#]/)[0] : '') || ('?' + (pa.name || pa.type || '') + '/' + Object.keys(ud).slice(0, 3).join(',')));
          cats[cat] = (cats[cat] || 0) + 1;
          const mt = Array.isArray(o.material) ? o.material.map(m => m.name || m.type).join('+') : ((o.material && (o.material.name || o.material.type)) || '?');
          mats[mt] = (mats[mt] || 0) + 1;
          const gk = (gs.type || '') + ':' + (gs.uuid.slice(0, 8)); geos[gk] = (geos[gk] || 0) + 1;
        });
      }
      const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);
      return { n: g.n, meshes, inView, castCount, reps, cats: top(cats, 80), mats: top(mats, 12), geos: top(geos, 15) };`, 1200000)).r;
    out[type] = g;
  }
  return out;
};
