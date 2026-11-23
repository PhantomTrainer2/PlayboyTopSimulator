import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (e) {} return 1;`, 120000);
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js');
    const m = G.generateMap('japan-modern', { size: 'medium', seed: 4 });
    const cnt = {}; for (const e of m.entities) { if (!/cat-jp|power-wires|trash-bags/.test(String(e.primitive))) continue; const k = e.primitive + "|" + e.collider + "|" + !!e.groupId + "|" + e.noCompanions + "|" + (e.scale||[]).join(","); cnt[k] = (cnt[k]||0)+1; } return cnt;
    `, 240000);
  return r.r;
};
