// V8 (D2) — programas de shader que entram na 1ª visita das câmeras DEPOIS de gerar a taverna (o "0 programas novos ao entrar").
// LEGACY=1 usa a taverna ANTIGA (globalThis.__legacyTavern faz o mod novo não sobrescrever o tipo 'tavern') para A/B.
// Gera, assenta, tira a lista de cacheKey, passa pelas mesmas 8 câmeras e lista o que apareceu. Env: LEGACY=1, WARM=1 (espera o
// ócio do aquecimento antes do snapshot).
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const LEGACY = process.env.LEGACY === '1';
  if (LEGACY) await page.addInitScript(() => { globalThis.__legacyTavern = true; });
  const out = { legacy: LEGACY };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); ${LEGACY ? '' : "await import('/js/build/tavern.js');"} return 1;`);
  await ev(page, `await __t2.clear(); return 1;`, 120000);
  out.before = await ev(page, `return __d2.info().programs;`);
  out.mk = await ev(page, `
    const G = await import('/js/engine/generators.js'), st = window.vtt.store;
    const m = G.generateMap('tavern', { size: 'medium', seed: 5 });
    for (const e of m.entities) if (e.kind === 'door') e.state = 'open';
    const ents = structuredClone(m.entities);
    for (let i = 0; i < ents.length; i += 60) await st.createEntities(ents.slice(i, i + 60));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
    const s = await __d2.settle(3000);
    return { n: m.entities.length, pending: s.pending, lights: m.entities.filter(e => e.kind === 'light').length };`, 300000);
  await ev(page, `await new Promise(r => setTimeout(r, ${process.env.WARM === '1' ? 20000 : 1000})); return 1;`, 60000);
  out.after = await ev(page, `window.__pk = new Set(window.vtt.engine.renderer.info.programs.map(p => p.cacheKey)); return __d2.info().programs;`);
  const shots = [['a', 9, 4.2, 25, 0, 3.6, 5], ['b', 20, 11, 9, 3, 4.2, 2], ['c', -14, 6, -22, 2, 4, -3], ['d', 2.4, 1.8, 6.5, -4.0, 1.3, -1.5], ['e', -4.5, 1.9, 2.5, 6.0, 1.2, 6.2], ['f', 0.6, 2.2, 8.4, -3.5, 0.9, 3.5], ['g', -5.5, 4.4, -2.9, 2.5, 2.6, 6.0], ['h', -1.875, 4.5, -4.2, -1.875, 3.3, -8.0]];
  for (const [, px, py, pz, tx, ty, tz] of shots) await ev(page, `__t2.cam(${px}, ${py}, ${pz}, ${tx}, ${ty}, ${tz}); await __t2.frames(45); return 1;`);
  out.afterViews = await ev(page, `return __d2.info().programs;`);
  out.newInViews = await ev(page, `return window.vtt.engine.renderer.info.programs.filter(p => !window.__pk.has(p.cacheKey)).map(p => p.name + ' | ' + p.cacheKey.slice(0, 110));`);
  out.threeLights = await ev(page, `const t = {}; window.vtt.engine.scene.traverse(o => { if (o.isLight && o.visible && o.intensity > 0) t[o.type] = (t[o.type] || 0) + 1; }); return t;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return out;
};
