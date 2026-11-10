// V7 (U-atmosfera2, bloco 3): quais sementes do cyberpunk têm letreiros BAR (neon-anim com texto BAR) e relâmpagos.
// Gera o mapa com t.gen. ATENÇÃO: t.gen insere as entidades na cena inicial (createEntities), então pode incluir props
// da atmosfera e usar o socket (timeout em máquina carregada). Não é prova livre de atmosfera.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 60000);
  const r = await mainEval(page, `
    const t = window.__t; const rows = [];
    for (const [size, seed] of [['medium', 1], ['medium', 2], ['medium', 3], ['large', 1], ['large', 2], ['large', 3]]) {
      const g = await t.gen('cyberpunk', { size, seed });
      const E = g.map.entities;
      rows.push({ size, seed, bars: E.filter(e => e.primitive === 'pack:neon-anim' && e.params?.text === 'BAR').length, flashes: E.filter(e => e.primitive === 'pack:neon-flash').length, n: E.length });
    }
    return rows;`, 900000);
  return { rows: r.r || String(r.e || '').slice(0, 300), pass: !!r.r };
};
