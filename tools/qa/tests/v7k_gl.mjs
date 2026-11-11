// V7-K (G): roda uma cena de vila com a sonda de GL (v7k_glprobe_init.js) e devolve os erros por contexto/método.
// Com SPAWN=1 também cria um carro e um token no meio (os gatilhos que costumam acusar o erro).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainEval, joinAsGM } from '../lib.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
export default async ({ page, base, outDir, msgs }) => {
  await page.addInitScript({ path: path.join(here, 'v7k_glprobe_init.js') });
  await joinAsGM(page, base);
  const out = {};
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22 });
    await new Promise(r => setTimeout(r, Number(${JSON.stringify(process.env.WAIT || '20000')})));
    return { programs: app.engine.renderer.info.programs.length };`, 200000)).r;
  if (process.env.SPAWN) {
    out.spawn = (await mainEval(page, `
      const app = window.vtt, st = app.store;
      const G = await import('/js/engine/generators.js');
      const { createEntity } = await import('/js/shared/entities.js');
      await st.createEntities([G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' })]);
      await new Promise(r => setTimeout(r, 3000));
      await st.createEntities([createEntity('token', { name: 'A', position: [0, 0, 0] })]);
      await new Promise(r => setTimeout(r, 4000));
      return { programs: app.engine.renderer.info.programs.length };`, 120000)).r;
  }
  out.probe = (await mainEval(page, `return { count: window.__glCount, ok: window.__glOk, n: window.__glErr.length,
     canvases: [...new Set(window.__glErr.map(e => e.canvas))], delProgRefs: window.__glErr.filter(e => e.delProg).length,
     sample: window.__glErr.slice(0, 12) };`, 30000)).r;
  out.glMsgs = msgs.filter(m => /GL_INVALID|GL_/.test(m)).length;
  out.glMsgSample = msgs.filter(m => /GL_INVALID/.test(m)).slice(0, 4);
  out.pass = true;
  return out;
};
