// V5 pacote M — desempenho: floresta gerada (grande) + 300 arbustos e 150 árvores a mais, ANTES (arquivos originais
// em tools/qa/v5/m_orig, servidos por page.route) × AGORA; e AGORA durante um incêndio grande (vários focos na grama,
// árvores e arbustos queimando). Mede GPU do quadro, CPU (atualização/desenho), p50/p90 dos quadros, chamadas,
// triângulos e se algum programa de shader compilou no meio (newProgs).
// Env: Q (alta|ultra), ROUNDS (1), MS (4000).
import { joinAsGM } from '../lib.mjs';
import { routeOrig, setup, ev, sleep, measureGpu, measureAB } from './v5m_lib.mjs';
const Q = process.env.Q || 'alta';

async function run(browser, base, orig, outDir, msgs, shot) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => msgs.push(`[pageerror] ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') msgs.push(`[error] ${m.text().slice(0, 300)}`); });
  if (orig) { process.env.ORIG = '1'; await routeOrig(page); delete process.env.ORIG; }
  await joinAsGM(page, base);
  const res = { orig };
  await setup(page, { Q, hour: 15 });
  res.gen = await ev(page, `
    const app = window.vtt, st = app.store;
    { const ag = app.engine.applyGraphics.bind(app.engine); app.engine.applyGraphics = (g, i) => (g && Object.keys(g).length === 1 && (g.ssr === false || g.ssao === false)) ? null : ag(g, i); }
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('forest', { size: 'large', seed: 4 });
    // mais vegetação (mesmas posições nos dois lados): arbustos e árvores espalhados
    let s = 12345; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const extra = [];
    for (let i = 0; i < 300; i++) extra.push(createEntity('prop', { name: 'Arbusto', primitive: 'pack:bush', collider: 'none', params: {}, position: [r() * 84 - 42, 0, r() * 84 - 42], rotation: [0, r() * 6.28, 0], noCompanions: true }));
    for (let i = 0; i < 150; i++) { const sp = ['pine', 'oak', 'pine', 'birch'][i % 4]; extra.push(createEntity('prop', { name: 'Árvore', primitive: 'tree', collider: 'none', surface: 'grass', params: { species: sp, height: sp === 'pine' ? 8 + r() * 4 : 5.5 + r() * 3, seed: 1 + Math.floor(r() * 9999), wind: 0.6, season: '' }, position: [r() * 84 - 42, 0, r() * 84 - 42], rotation: [0, r() * 6.28, 0], noCompanions: true })); }
    const all = m.entities.concat(extra);
    for (let i = 0; i < all.length; i += 100) { await st.createEntities(all.slice(i, i + 100)); await new Promise(r => setTimeout(r, 400)); }
    await st.updateScene(st.viewSceneId, { weather: { ...(m.scene.weather || {}), type: 'none', intensity: 0, layers: [], wind: [0.6, -0.9] } });
    const ents = Object.values(st.scene.entities);
    const dbg = app.engine.renderer.getContext().getExtension('WEBGL_debug_renderer_info');
    return { ents: ents.length, trees: ents.filter(e => /^tree/.test(e.primitive || '')).length, bushes: ents.filter(e => e.primitive === 'pack:bush').length, gpu: dbg ? app.engine.renderer.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?' };`, 240000);
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(8, 26, 58); app.cameras.controls.target.set(0, 0, 4); app.cameras.controls.update(); return 1;`);
  await sleep(14000);   // lotes das árvores se montam 1 por quadro; pré-compilação
  res.forest = await measureGpu(page, Number(process.env.MS || 4000));
  res.forestStats = await ev(page, `return window.vtt.nature?.forest?.stats?.() || null;`);
  // custo da vegetação (árvores + arbustos) no mesmo quadro-a-quadro: A = visível, B = escondida
  const VEG = on => `const app = window.vtt; const f = app.nature.forest; for (const b of f.batches.values()) for (const p of b.parts) p.mesh.visible = ${on} && p.mesh.count > 0;
    for (const e of Object.values(app.store.scene.entities)) if (e.primitive === 'pack:bush' && !f.byEntity.has(e.id)) { const v = app.scenes.view(e.id); if (v?.content) v.content.visible = ${on}; }`;
  res.vegAB = await measureAB(page, VEG(true), VEG(false));
  if (shot) await page.screenshot({ path: `${outDir}/perf_${Q}_${orig ? 'antes' : 'agora'}.png` });
  if (!orig) {
    // incêndio grande: 5 focos na grama + 12 árvores/arbustos
    await ev(page, `
      const app = window.vtt; for (const [x, z] of [[-20, -10], [10, 15], [25, -20], [-5, 25], [-30, 20]]) await app.wildfire.ignite(x, z, 5);
      const veg = Object.values(app.store.scene.entities).filter(e => /^tree|pack:bush/.test(e.primitive || '')).slice(0, 12).map(e => e.id);
      await app.destruction.ignite(veg, true); return 1;`);
    await sleep(22000);
    res.fireDbg = await ev(page, `return { ...window.vtt.wildfire.debug(), burningProps: Object.values(window.vtt.store.scene.entities).filter(e => e.burn).length, state: await window.vtt.wildfire.state() };`);
    res.fire = await measureGpu(page, Number(process.env.MS || 4000));
    if (shot) await page.screenshot({ path: `${outDir}/perf_${Q}_incendio.png` });
    // custo de cada parte do incêndio no MESMO quadro-a-quadro (A = tudo visível, B = parte escondida)
    const V = (fs, wf) => `const app = window.vtt; const F = app.destruction._fire; F.flames.visible = F.smoke.visible = ${fs}; for (const v of app.scenes.viewsOf('wildfire')) v.root.visible = ${wf};`;
    res.ab = {
      todasParticulas: await measureAB(page, V(true, true), V(false, false)),
      particulasDaGrama: await measureAB(page, V(true, true), V(true, false)),
      mascaraDoChao: await measureAB(page, `(await import('/js/engine/burn.js')).BURN_U.uBurnArea.value.w = 1;`, `(await import('/js/engine/burn.js')).BURN_U.uBurnArea.value.w = 0;`),
    };
    res.fsCounts = await ev(page, `const F = window.vtt.destruction._fire; return { flames: F.flames.geometry.instanceCount, smoke: F.smoke.geometry.instanceCount, fires: F.fires.length };`);
    await ev(page, `await window.vtt.destruction.extinguish('all'); return 1;`);
  }
  await ctx.close();
  return res;
}

export default async ({ browser, base, outDir, msgs }) => {
  const rounds = Number(process.env.ROUNDS || 1);
  const runs = [];
  for (let k = 0; k < rounds; k++) for (const orig of (k % 2 ? [false, true] : [true, false])) if (!(orig && process.env.ONLY === 'agora')) runs.push(await run(browser, base, orig, outDir, msgs, k === 0));
  const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  const pick = (rs, part) => Object.fromEntries(['gpuMs', 'gpuP90', 'upMs', 'upP90', 'renderMs', 'frameP50', 'frameP90', 'calls', 'tris', 'newProgs'].map(k => [k, med(rs.map(r => r[part]?.[k]))]));
  const sum = { antes: pick(runs.filter(r => r.orig), 'forest'), agora: pick(runs.filter(r => !r.orig), 'forest'), incendio: pick(runs.filter(r => !r.orig), 'fire') };
  const out = { Q, gpu: runs[0]?.gen?.gpu, ents: runs[0]?.gen, sum, runs, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10) };
  out.pass = runs.every(r => r.forest && (r.orig || (r.fire && r.fire.newProgs === 0))) && !out.errors.length;
  return out;
};
