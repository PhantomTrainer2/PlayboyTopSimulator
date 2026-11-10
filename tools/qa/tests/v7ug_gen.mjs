// V7 U-gente: diagnóstico do smoke (gerar mapa small e criar entidades), devolve o erro bruto.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  return await mainEval(page, `
    const app = window.vtt, st = app.store;
    try {
      const { generateMap } = await import('/js/engine/generators.js');
      const m = generateMap('cyberpunk', { size: 'small', seed: 7 });
      const t0 = performance.now();
      for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
      const { createEntity } = await import('/js/shared/entities.js');
      await new Promise(r => setTimeout(r, 4000));
      return { n: m.entities.length, ms: Math.round(performance.now() - t0), views: app.scenes?.views?.size, tok: typeof createEntity };
    } catch (e) { return { err: String(e && e.stack || e).slice(0, 600) }; }
  `, 300000);
};
