// Mede, no app, o custo de gerar e criar o cyberpunk grande e quantas malhas/draw calls vêm das torres.
import { joinAsGM, mainEval } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    let t0 = performance.now();
    const m = G.generateMap('cyberpunk', { size: 'large', seed: 4 });
    const genMs = Math.round(performance.now() - t0);
    const towers = m.entities.filter(e => e.primitive === 'pack:cyber-tower' || e.primitive === 'cyber-tower');
    const fac = m.entities.filter(e => /cyber-facade/.test(e.primitive || ''));
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    await st.updateScene(st.viewSceneId, flat);
    t0 = performance.now();
    let worst = 0;
    for (let i = 0; i < m.entities.length; i += 150) {
      const a = performance.now();
      await st.createEntities(m.entities.slice(i, i + 150));
      worst = Math.max(worst, performance.now() - a);
    }
    const createMs = Math.round(performance.now() - t0);
    await new Promise(r => setTimeout(r, 8000));
    // malhas por torre
    const per = [];
    for (const e of Object.values(st.scene.entities)) if (/cyber-tower|cyber-facade/.test(e.primitive || '')) {
      const v = app.scenes.view(e.id); let meshes = 0, tris = 0;
      v?.content?.traverse(o => { if (o.isMesh) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
      per.push({ p: e.primitive, meshes, tris: Math.round(tris), ready: !!v?.content });
    }
    const agg = (f) => { const a = per.filter(x => f(x.p)); return { n: a.length, ready: a.filter(x => x.ready).length, avgMeshes: +(a.reduce((s, x) => s + x.meshes, 0) / Math.max(1, a.length)).toFixed(1), avgTris: Math.round(a.reduce((s, x) => s + x.tris, 0) / Math.max(1, a.length)) }; };
    const info = app.engine.renderer.info.render;
    return { genMs, createMs, worstBatch: Math.round(worst), n: m.entities.length, towers: towers.length, fac: fac.length, tower: agg(p => /tower/.test(p)), facade: agg(p => /facade/.test(p)), calls: info.calls, tris: info.triangles, textures: app.engine.renderer.info.memory.textures };
  `, 600000);
  return { r, pass: !!r.ok };
};
