// Diagnóstico: por que a geração do mapa falha no smoke? Mostra a mensagem que o smoke engole.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, t0 = performance.now(), log = [];
    try {
      const { generateMap } = await import('/js/engine/generators.js'); log.push('import ' + Math.round(performance.now() - t0));
      const m = generateMap('village', { size: 'small', seed: 7 }); log.push('gerou ' + m.entities.length + ' ' + Math.round(performance.now() - t0));
      for (let i = 0; i < m.entities.length; i += 400) { await st.createEntities(m.entities.slice(i, i + 400)); log.push('lote ' + i + ' ' + Math.round(performance.now() - t0)); }
      return { log, views: app.scenes.views.size };
    } catch (e) { return { log, erro: String(e), pilha: String(e.stack).split('\\n').slice(0, 8), ms: Math.round(performance.now() - t0) }; }`, 60000);
  return { r, msgs: msgs.filter(m => /error|warn/i.test(m)).slice(0, 12) };
};
