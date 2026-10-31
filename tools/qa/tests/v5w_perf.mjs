// Pacote W (V5, pedido 115): desempenho — 10 monstros de terror correndo.
// Mede: programas de shader novos ao criar (deve ser 0 depois do 1º token), pior quadro ao criar cada monstro, quadros
// (p50/p95/máx) parado × 10 correndo (início, com os workers pintando, e depois com os quadros em cache), estatísticas
// do serviço de quadros (pintados, ms médio por quadro no worker, pintados na thread principal). Q=ultra para o preset ultra.
import { joinAsGM, mainEval } from '../lib.mjs';
const ev = (page, code, t = 120000) => mainEval(page, code, t).then(r => (r.ok ? r.r : { error: r.e }));

const FRAMES = `
  window.__ft = (ms) => new Promise(res => { const ts = []; let last = performance.now(); const t0 = last; const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (n - t0 < ms) requestAnimationFrame(loop); else { const s = ts.slice(2).sort((a, b) => a - b); const q = p => +(s[Math.min(s.length - 1, Math.floor(s.length * p))] || 0).toFixed(1); res({ n: s.length, p50: q(0.5), p95: q(0.95), max: +(s[s.length - 1] || 0).toFixed(1), over50: s.filter(x => x > 50).length }); } }; requestAnimationFrame(loop); });
  `;

export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const out = {};
  out.setup = await ev(page, `
    const app = window.vtt;
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    ${FRAMES}
    // 1º token da cena (compila os shaders do núcleo — igual para qualquer token)
    const { createEntity } = await import('/js/shared/entities.js');
    await app.store.createEntities([createEntity('token', { name: 'Ref', position: [-12, 0, -12] })]);
    await new Promise(r => setTimeout(r, 8000));
    app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 9, 16); app.cameras.controls.target.set(0, 1, 0); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 2000));
    return { programs: app.engine.renderer.info.programs.length, idle: await window.__ft(3000) };`);
  const ids = ['carrasco', 'acougueiro', 'mae_aranha', 'massa', 'noiva', 'rastejante', 'serpente', 'sem_rosto', 'cao', 'enxame'];
  out.spawn = [];
  for (const [i, id] of ids.entries()) {
    out.spawn.push(await ev(page, `
      const app = window.vtt; const p0 = app.engine.renderer.info.programs.length;
      const ft = window.__ft(3500);
      await new Promise(r => setTimeout(r, 200));
      const t0 = performance.now();
      const d = app.horror.PRESETS.find(x => x.id === ${JSON.stringify(id)}).design;
      const [tid] = await app.horror.spawn(d, { position: [${(i % 5) * 3 - 6}, 0, ${Math.floor(i / 5) * 4 - 2}], select: false });
      const ms = Math.round(performance.now() - t0);
      const f = await ft;
      return { id: ${JSON.stringify(id)}, spawnMs: ms, maxFrame: f.max, newPrograms: app.engine.renderer.info.programs.length - p0, drawn: !!app.scenes.view(tid)?.custom?.controller?.everDrawn };`));
  }
  await page.screenshot({ path: `${outDir}/w_perf_ten.png` });
  out.run = await ev(page, `
    const app = window.vtt, st = app.store;
    const toks = Object.values(st.scene.entities).filter(e => e.media?.recipe?.horror).map(e => e.id);
    const svc = (await import('/js/characters/dollMedia.js')).service();
    const s0 = { ...svc.info() };
    const p0 = app.engine.renderer.info.programs.length;
    let stop = false, k = 0;
    const center = toks.map((id, i) => [((i % 5) * 3 - 6), (Math.floor(i / 5) * 4 - 2)]);
    const mover = (async () => { while (!stop) { k++; const a = k * 0.12; await Promise.all(toks.map((id, i) => st.updateEntity(id, { position: [center[i][0] + Math.cos(a + i) * 2.4, 0, center[i][1] + Math.sin(a + i) * 2.4], facing: a + i + Math.PI / 2 }).catch(() => {}))); await new Promise(r => setTimeout(r, 90)); } })();
    await new Promise(r => setTimeout(r, 1500));
    const anims = toks.map(id => app.scenes.view(id)?.custom?.controller?.curAnim);
    const early = await window.__ft(5000);
    await new Promise(r => setTimeout(r, 6000));
    const late = await window.__ft(5000);
    stop = true; await mover;
    const s1 = svc.info();
    return { n: toks.length, anims, early, late, newPrograms: app.engine.renderer.info.programs.length - p0, painted: s1.painted - s0.painted, mainPainted: s1.mainPainted - s0.mainPainted, avgPaintMs: s1.avgPaintMs, cacheMB: s1.MB, workers: s1.workers, queue: s1.queue };`, 180000);
  await page.screenshot({ path: `${outDir}/w_perf_running.png` });
  const maxSpawn = Math.max(...out.spawn.map(s => s.maxFrame || 0));
  out.summary = { idle: out.setup?.idle, early: out.run?.early, late: out.run?.late, maxSpawnFrame: maxSpawn, spawnPrograms: out.spawn.reduce((a, s) => a + (s.newPrograms || 0), 0), runPrograms: out.run?.newPrograms };
  out.pass = out.summary.spawnPrograms === 0 && out.summary.runPrograms === 0 && out.spawn.every(s => s.drawn) && (out.run?.late?.p95 ?? 999) < Math.max(40, (out.setup?.idle?.p95 || 16) * 2.5);
  return out;
};
