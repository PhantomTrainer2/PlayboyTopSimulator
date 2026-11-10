// V7 pacote P (diagnóstico): águas de um mapa gerado (forma, caixa) e quanto o recorte do pré-passe tira; tempo do
// _preRender com e sem recorte. MAP=medieval-city SIZE=medium
import { mainEval, joinAsGM, P_HELPERS, genMap } from './v7p_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, `${P_HELPERS} await __p.quality('media'); return 1;`);
  const out = { gen: await genMap(page, process.env.MAP || 'medieval-city', process.env.SIZE || 'medium') };
  out.waters = (await mainEval(page, `
    const app = window.vtt, THREE = await import('three');
    return app.scenes.viewsOf('water').map(v => { const b = new THREE.Box3().setFromObject(v.root); return { shape: v.water?.shape, kind: v.e.waterKind, size: v.e.size, path: v.e.path?.length, box: [b.min.x, b.min.z, b.max.x, b.max.z].map(n => +n.toFixed(1)), y: [+b.min.y.toFixed(1), +b.max.y.toFixed(1)] }; });`)).r;
  // câmera numa vista típica (de cima, perto do centro) e tempo do _preRender
  out.pre = (await mainEval(page, `
    const app = window.vtt, sm = app.scenes, b = app.store.scene.bounds, cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
    app.cameras.setMode('orbit'); app.engine.camera.position.set(cx + 14, 22, cz + 18); app.cameras.controls.target.set(cx, 0, cz); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 3000));
    const res = {};
    for (const mode of [true, false, true, false]) {
      sm.waterCull = mode;
      let culled = 0; const o = sm._waterCull.bind(sm); sm._waterCull = w => { const r = o(w); culled = r.length; return r; };
      const pr = sm._preRender.bind(sm); let t = 0, n = 0; sm._preRender = (...a) => { const t0 = performance.now(); try { return pr(...a); } finally { t += performance.now() - t0; n++; } };
      await new Promise(r => setTimeout(r, 2500));
      sm._preRender = pr; sm._waterCull = o;
      (res[mode ? 'recorte' : 'tudo'] ||= []).push({ ms: +(t / Math.max(1, n)).toFixed(2), culled });
    }
    sm.waterCull = true;
    return res;`, 60000)).r;
  await page.screenshot({ path: `${outDir}/v7p_water_med.png` });
  return out;
};
