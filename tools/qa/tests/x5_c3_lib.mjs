// V8 C3 — ajudantes dos testes do lago com profundidade real.
import { mainEval } from '../lib.mjs';
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function ev(page, code, timeout = 90000) {
  const r = await mainEval(page, code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}
/** Terreno 64x64 (res 129 = 0,5 m) centrado na origem + lago fundo 16x12 no centro (nível 0,15). Devolve { terrainId, waterId }. */
export async function mkScene(page, { carve = false, lake = {}, terrain = {} } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store;
    const { TERRAIN_DEFAULTS } = await import('/js/engine/terrain.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const L = app.water.presets.find(p => p.id === 'lago').ch;
    const t = await st.createEntities([{ kind: 'terrain', ...TERRAIN_DEFAULTS(), size: 64, res: 129, center: [0, 0], ...${JSON.stringify(terrain)} }]);
    for (let i = 0; i < 200 && !app.scenes.viewsOf('terrain')[0]; i++) await new Promise(r => setTimeout(r, 25));
    const w = await st.createEntities([createEntity('water', { ...L, name: 'Lago fundo', position: [0, 0.15, 0], size: [16, 12], depth: 3.5, clarity: 0.9, round: null, ...${JSON.stringify(lake)} })]);
    await new Promise(r => setTimeout(r, 1500));
    window.__tid = t.ids[0]; window.__wid = w.ids[0];
    ${carve ? `await app.water.carve(window.__wid); await new Promise(r => setTimeout(r, 2500));` : ''}
    return { terrainId: t.ids[0], waterId: w.ids[0] };`);
}
/** Mede pior quadro/FPS médio por ms de página parada olhando o lago. */
export async function fps(page, ms = 4000) {
  return ev(page, `
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, ${ms})); stop = true;
    const a = ts.slice(3); const avg = a.reduce((x, y) => x + y, 0) / a.length;
    return { frames: a.length, avgMs: +avg.toFixed(1), fps: +(1000 / avg).toFixed(1), maxMs: Math.round(Math.max(...a)),
      programs: window.vtt.engine.renderer.info.programs.length, calls: window.vtt.engine.renderer.info.render.calls };`, ms + 30000);
}
export async function cam(page, pos, target) {
  return ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.cameras.flight = null;
    app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${target.join(',')}); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 1800)); return 1;`);
}
