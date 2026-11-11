// V7 X2-fix (A/B do pool de faróis): 3 carros com farol ligado na vila, preset Q (padrão ultra), 4 s de medição.
// VAR = cur (pool fixo de 2 spots) | percar (caminho antigo: 1 SpotLight por carro, reconstruído a partir do texto
// original de manager.js). Draw calls e triângulos são deterministas; ms é ruidoso (±3–5 ms).
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const VAR = process.env.VAR || 'cur';
const OLD_ANCHOR = `const A = new THREE.Object3D(), T = new THREE.Object3D();
      A.position.set(...m.headlight);
      T.position.set(m.headlight[0], 0, m.headlight[2] + 14);
      view.content.add(A, T);
      rt.hlA = A; rt.hlT = T;
      rt.hlRange = m.lightRange || 38;
      rt.hlAngle = m.lightAngle || 0.62;
      rt.hlSpread = Math.max(0.3, (m.size?.[0] || 1.8) * 0.36); // V5 (1): dois fachos visíveis (farol esq./dir.)`;
const OLD_LIGHT = `const l = new THREE.SpotLight(0xfff0d8, 0, m.lightRange || 38, m.lightAngle || 0.62, 0.55, 1.3);
      l.position.set(...m.headlight);
      l.target.position.set(m.headlight[0], 0, m.headlight[2] + 14);
      l.castShadow = false; l.userData.baseIntensity = 0; l.userData.wantsShadow = false; l.userData.reveals = true;
      l.userData.beamSpread = Math.max(0.3, (m.size?.[0] || 1.8) * 0.36);
      view.content.add(l, l.target); this.app.scenes.ctx.registerLight(l); rt.light = l;`;
const SWAPS = {
  percar: { 'vehicles/manager.js': [
    ['this._assignHeadlights(cam);', ''],
    [OLD_ANCHOR, OLD_LIGHT],
    ['if (rt.hlA) { rt.hlI = on ? (meta.lightPower || 90) * lf : 0; rt.hlOn = rt.hlI > 0.05; }', 'if (rt.light) { const I = on ? (meta.lightPower || 90) * lf : 0; if (Math.abs(rt.light.intensity - I) > 0.01) { rt.light.intensity = I; rt.light.userData.baseIntensity = I; } }'],
  ] },
};
export default async ({ page, base }) => {
  await routeSwap(page, SWAPS[VAR] || {}, []);
  await joinAsGM(page, base);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q === 'none' ? '' : `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q || 'ultra')}], preset: ${JSON.stringify(process.env.Q || 'ultra')} });`}
    let last = -1, still = 0; const t1 = performance.now();
    while (still < 8 && performance.now() - t1 < 120000) { await new Promise(r => setTimeout(r, 1000)); const n = app.engine.renderer.info.programs.length; still = n === last ? still + 1 : 0; last = n; }
    return 1;`, 150000);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    const ents = [G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' }), G.vehicleEntity('sedan', [6, 0, 3], 0.4, { color: '#2060c0' }), G.vehicleEntity('sedan', [9, 0, 3], 0.4, { color: '#20a040' })];
    const r = await st.createEntities(ents);
    for (const id of r.ids) await st.updateEntity(id, { 'vehicle.lights': true });
    // espera os três carros montarem (handle) e a compilação assentar
    let t0 = performance.now();
    while (performance.now() - t0 < 60000) { await new Promise(res => setTimeout(res, 500)); if (r.ids.every(id => app.vehicles.manager.rt.get(id)?.handle)) break; }
    await new Promise(res => setTimeout(res, 4000));
    const info = app.engine.renderer.info;
    info.autoReset = false; info.reset();
    const ts = []; let last = performance.now(), stop = false, calls = 0, tris = 0, frames = 0;
    // soma todos os renders de cada quadro (passes de sombra/pós incluídos): zera no início do quadro, lê no seguinte
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (frames > 0) { calls = info.render.calls; tris = info.render.triangles; } info.reset(); frames++; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(res => setTimeout(res, 4000));
    stop = true;
    const body = ts.slice(3);
    const lit = [...app.scenes.lights].filter(l => l.isSpotLight && l.visible && l.intensity > 0.01 && l.userData.baseIntensity > 0).length;
    const mx = a => Math.round(Math.max(...a)), avg = a => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
    return { var: ${JSON.stringify(VAR)}, cars: ents.length, attached: r.ids.filter(id => app.vehicles.manager.rt.get(id)?.handle).length, litSpots: lit, drawCalls: calls, triangles: tris, frames, avgMs: avg(body), maxMs: mx(body), programs: info.programs.length };`, 150000);
  return r.ok ? r.r : r;
};
