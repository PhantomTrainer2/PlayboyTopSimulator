// V7 pacote P: ms por quadro do pré-passe da água (_preRender) e dos ticks dos tokens, com e sem as otimizações
// (reuso da profundidade com câmera parada; animação de token longe/fora da tela). Mestre parado olhando o rio da
// cidade medieval (ou CAM=x,y,z,tx,ty,tz). MAP=medieval-city
import { mainEval, joinAsGM, P_HELPERS, genMap } from './v7p_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, `${P_HELPERS} await __p.quality('media'); return 1;`);
  const out = { gen: await genMap(page, process.env.MAP || 'medieval-city', process.env.SIZE || 'medium') };
  const cam = (process.env.CAM || '88,14,10,108,0,-6').split(',').map(Number);
  out.r = (await mainEval(page, `
    const app = window.vtt, sm = app.scenes, TV = await import('/js/engine/entities/tokenView.js');
    app.cameras.setMode('orbit'); app.engine.camera.position.set(${cam[0]}, ${cam[1]}, ${cam[2]}); app.cameras.controls.target.set(${cam[3]}, ${cam[4]}, ${cam[5]}); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 3000));
    const T = { pre: 0, tok: 0, n: 0, pad: 0, sun: 0, skip: 0 };
    for (const k of ['_padLights', '_throttleSunShadow']) { const f = sm[k].bind(sm); sm[k] = (...a) => { const t0 = performance.now(); try { return f(...a); } finally { T[k === '_padLights' ? 'pad' : 'sun'] += performance.now() - t0; } }; }
    const pr = sm._preRender.bind(sm); sm._preRender = (...a) => { const t0 = performance.now(); try { return pr(...a); } finally { T.pre += performance.now() - t0; } };
    for (const v of sm.tokens()) { const f = v.tick.bind(v); v.tick = (...a) => { const t0 = performance.now(); try { return f(...a); } finally { T.tok += performance.now() - t0; } }; }
    app.engine.on('rendered', () => T.n++);
    const res = {};
    for (let round = 0; round < 3; round++) for (const [name, lod, reuse] of [['ambos', true, true], ['nenhum', false, false]]) {
      TV.TOKEN_LOD.on = lod; sm.waterReuse = reuse;
      await new Promise(r => setTimeout(r, 600));
      T.pre = 0; T.tok = 0; T.n = 0; T.pad = 0; T.sun = 0; const s0 = sm._wSkip;
      await new Promise(r => setTimeout(r, 2500));
      (res[name] ||= []).push({ pre: +(T.pre / T.n).toFixed(2), pad: +(T.pad / T.n).toFixed(2), sun: +(T.sun / T.n).toFixed(2), tok: +(T.tok / T.n).toFixed(2), fps: +(T.n / 2.5).toFixed(1) });
    }
    TV.TOKEN_LOD.on = true; sm.waterReuse = true;
    const skips = [], cams = [];
    for (let i = 0; i < 12; i++) { await new Promise(r => requestAnimationFrame(r)); skips.push(sm._wSkip); const c = app.engine.camera; cams.push([c.position.x, c.position.y, c.position.z, c.quaternion.w, c.projectionMatrix.elements[0]].map(n => +n.toFixed(6)).join(',')); }
    const ws = sm.viewsOf('water').filter(v => v.water && v.root.visible);
    const wadingToks = sm.tokens().filter(t => t.root.visible && ws.some(v => v.containsPoint?.(t.displayPos.x, t.displayPos.y + 0.1, t.displayPos.z))).map(t => [t.e.name, t.e.npc ? 'npc' : '', t.displayPos.toArray().map(n => +n.toFixed(1))]);
    return { wadingToks, skips, cams: [...new Set(cams)].length, cam0: cams[0], res, toks: sm.tokens().length, waterOnScreen: !!sm._wCam };`, 120000)).r;
  await page.screenshot({ path: `${outDir}/v7p_ab2.png` });
  return out;
};
