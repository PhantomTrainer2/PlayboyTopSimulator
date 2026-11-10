// V7 P (diagnóstico): cópia do hitch.mjs com BEFORE=1 (código anterior) e nomes dos programas novos.
// Trava ao acender lanterna no meio do jogo? Noite, vila pequena, token com lanterna desligada; mede o pior quadro
// e os programas de shader antes/depois de ligar (e de novo depois de desligar/religar). Preset: alta (padrão) ou Q=ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
import { beforeRoutes } from './v7p_lib.mjs';
export default async ({ page, base, outDir }) => {
  if (process.env.BEFORE) await beforeRoutes(page);
  await joinAsGM(page, base);
  const out = {};
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)}${process.env.FX === '0' ? ', dof: false, volumetric: false, lightBeams: false, inkTrails: false' : ''} });` : ''}
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22 });
    const r = await st.createEntities([createEntity('token', { name: 'Lanterna', position: [0, 0, 0], facing: 0,
      gear: { flashlight: { on: false, battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' } } })]);
    window.__tok = r.ids[0];
    await new Promise(r => setTimeout(r, 8000));
    return { programs: app.engine.renderer.info.programs.length, settings: { dof: app.engine.settings?.dof, volumetric: app.engine.settings?.volumetric, lightBeams: app.engine.settings?.lightBeams } };`, 120000)).r;
  const measure = (label, action) => mainEval(page, `
    const app = window.vtt, st = app.store;
    const p0 = app.engine.renderer.info.programs.length; const k0 = new Set(app.engine.renderer.info.programs.map(p => p.cacheKey));
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1000));
    const before = ts.length;
    ${action}
    await new Promise(r => setTimeout(r, 2500));
    stop = true;
    const pre = ts.slice(2, before), post = ts.slice(before);
    const mx = a => Math.round(Math.max(...a)), avg = a => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1);
    return { label: ${JSON.stringify(label)}, preMax: mx(pre), preAvg: avg(pre), postMax: mx(post), postAvg: avg(post), newPrograms: app.engine.renderer.info.programs.length - p0, names: app.engine.renderer.info.programs.filter(p => !k0.has(p.cacheKey)).map(p => p.name + ' ' + p.cacheKey.slice(0, 60)),
      owners: (() => { const R = app.engine.renderer, nw = new Set(R.info.programs.filter(p => !k0.has(p.cacheKey))), out = {}; const look = (root, tag) => root.traverse(o => { for (const m of [].concat(o.material || [])) { const pr = m && R.properties.get(m).currentProgram; if (pr && nw.has(pr)) { let q = o, id = null; while (q && !id) { id = q.userData?.entityId; q = q.parent; } const k = tag + ' ' + m.type + ' ' + (m.name || '') + ' | ' + (o.name || o.type) + ' | ' + (id ? (app.store.entity(id)?.kind + ':' + (app.store.entity(id)?.primitive || app.store.entity(id)?.name || '')) : '-'); out[k] = (out[k] || 0) + 1; } } }); look(app.engine.scene, 'cena'); return Object.entries(out).slice(0, 30); })() };`, 60000).then(r => r.r);
  out.on1 = await measure('liga 1ª vez', `await st.updateEntity(window.__tok, { 'gear.flashlight.on': true, 'gear.flashlight.onAt': Date.now() });`);
  out.off = await measure('desliga', `await st.updateEntity(window.__tok, { 'gear.flashlight.on': false });`);
  out.on2 = await measure('liga 2ª vez', `await st.updateEntity(window.__tok, { 'gear.flashlight.on': true, 'gear.flashlight.onAt': Date.now() });`);
  await page.screenshot({ path: `${outDir}/hitch.png` });
  out.pass = [out.on1, out.on2].every(r => r && r.newPrograms === 0 && r.postMax < Math.max(100, r.preMax * 2.5));
  return out;
};
