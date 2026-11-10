// V5 pacote X — desempenho (informativo): mapa do desenho de teste (tests/v5x_node.mjs → sampleDrawing) × vila média do
// gerador, cada um numa cena nova, pelo MESMO caminho do diálogo (lotes de 80, NPCs vestidos antes). Mede: gerar os
// dados, criar, até todas as vistas existirem, pior quadro e quadros longos durante a criação, e o quadro mediano
// parado (vista de cima). Q=alta|ultra escolhe a qualidade.
import { mainEval, joinAsGM } from '../lib.mjs';
import { sampleDrawing } from './v5x_node.mjs';

export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  if (process.env.Q) await mainEval(page, `const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); if (QUALITY_PRESETS?.[${JSON.stringify(process.env.Q)}]) window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS[${JSON.stringify(process.env.Q)}] }); return 1;`);
  const run = async (label, make) => (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const X = await import('/js/build/fromDrawing.js'), G = await import('/js/engine/generators.js'); await import('/js/build/city.js');
    const t0 = performance.now();
    const res = ${make};
    const genMs = Math.round(performance.now() - t0);
    const r = await app.socket.request('scene.create', { scene: createScene({ ...res.scene, name: ${JSON.stringify(label)} }) });
    st.viewScene(r.id); await new Promise(q => setTimeout(q, 1500));
    let ents = structuredClone(res.entities);
    try { const f = await import('/js/npc/cityFolk.js'); await f.dressGenerated(app, ents); } catch (err) { }
    let worst = 0, last = performance.now(), run = true, long = 0;
    const loop = () => { const now = performance.now(), d = now - last; last = now; if (d > worst) worst = d; if (d > 100) long++; if (run) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    const t1 = performance.now();
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    const createMs = Math.round(performance.now() - t1);
    for (let i = 0; i < 400 && app.scenes.views.size < ents.length * 0.95; i++) await new Promise(q => setTimeout(q, 50));
    const viewsMs = Math.round(performance.now() - t1);
    await new Promise(q => setTimeout(q, 6000));
    run = false;
    app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 120, 60); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update();
    await new Promise(q => setTimeout(q, 2000));
    const fr = []; let lt = performance.now();
    await new Promise(q => { let n = 0; const f = () => { const now = performance.now(); fr.push(now - lt); lt = now; if (++n < 150) requestAnimationFrame(f); else q(); }; requestAnimationFrame(f); });
    fr.sort((a, b) => a - b);
    return { label: ${JSON.stringify(label)}, n: ents.length, genMs, createMs, viewsMs, worstFrame: Math.round(worst), longFrames: long, frameMedian: +fr[75].toFixed(1), frameP90: +fr[135].toFixed(1) };`, 240000)).r;
  const out = {};
  // ORDEM=desenho mede o desenho primeiro (os shaders compilam na 1ª cena; a ordem pesa mais que o gerador)
  if (process.env.ORDEM === 'desenho') { out.drawing = await run('Desenho', `X.generateFromDrawing(${JSON.stringify(sampleDrawing('medieval', 3))})`); out.village = await run('Vila média (rio)', `G.generateMap('village', { size: 'medium', seed: 3, layout: 'river' })`); }
  else { out.village = await run('Vila média (rio)', `G.generateMap('village', { size: 'medium', seed: 3, layout: 'river' })`); out.drawing = await run('Desenho', `X.generateFromDrawing(${JSON.stringify(sampleDrawing('medieval', 3))})`); }
  out.drawingModern = await run('Desenho moderno', `X.generateFromDrawing(${JSON.stringify(sampleDrawing('modern', 3))})`);
  out.errors = msgs.filter(t => /pageerror|\[error\]/i.test(t)).slice(0, 20);
  out.pass = !!out.village?.n && !!out.drawing?.n && !out.errors.length;
  return out;
};
