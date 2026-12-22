// FPS na vila com UMA página, depois de tudo carregado; e o custo dos ganchos de altura da Fase 2 na mesma página (com × sem).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, sc = app.scenes, info = app.engine.renderer.info, wait = ms => new Promise(r => setTimeout(r, ms));
    const { generateMap } = await import('/js/engine/generators.js'), { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400)).catch(() => 0);
    await st.createEntities([createEntity('token', { name: 'Herói', position: [0, 0, 0] }), createEntity('token', { name: 'Goblin', position: [2, 0, 1] })]);
    let last = -1, still = 0; for (let i = 0; i < 90 && still < 6; i++) { await wait(1000); const n = info.programs.length + sc.views.size; still = n === last ? still + 1 : 0; last = n; }
    app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 9, 16); app.cameras.controls.target.set(0, 1, 0); app.cameras.controls.update(); await wait(3000);
    const med = ms => new Promise(res => { const d = []; let p = performance.now(); const t0 = p; const f = () => { const n = performance.now(); d.push(n - p); p = n; if (n - t0 < ms) return requestAnimationFrame(f); d.sort((a, b) => a - b); res({ fps: +(1000 * d.length / (n - t0)).toFixed(1), p50: +d[d.length >> 1].toFixed(1), p95: +d[Math.floor(d.length * .95)].toFixed(1), max: +d.at(-1).toFixed(1) }); }; requestAnimationFrame(f); });
    const out = { entidades: sc.views.size, programas: info.programs.length, base: await med(12000) };
    const H = sc.heightHooks, all = [...(H || [])]; out.ganchos = all.length; out.ab = [];
    for (let k = 0; k < 2; k++) { H?.splice(0); await wait(500); const sem = await med(6000); H?.push(...all); await wait(500); out.ab.push({ sem, com: await med(6000) }); }
    out.draws = info.render.calls; return out;`, 240000);
  return { ...(r.r || r), pass: !!r.ok };
};
