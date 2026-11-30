// W4: primitivas órfãs. Gera cada tipo de mapa (médio, sementes 1 e 2, sem criar a cena) e lista as primitivas de props
// que NÃO existem no registro (a view não desenha nada: ex. 'pack:cyber-facade' registrado só como 'cyber-facade').
// node run.mjs http://localhost:3881 tests/w4_prims_orfas.mjs out/w4_orfas
import { mainEval, joinAsGM } from '../lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await page.waitForTimeout(1500);
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js');
    const P = await import('/js/engine/primitives.js');
    const types = G.MAP_TYPES.map(t => t.id);
    const out = {}, errs = {};
    for (const id of types) for (const seed of [1, 2]) {
      let res = null;
      try { res = await G.generateMap(id, { size: 'medium', seed }); } catch (e) { errs[id + '#' + seed] = String(e && e.message || e).slice(0, 160); continue; }
      const walk = list => { for (const e of list || []) {
        if (e && e.primitive && !P.getPrimitive(e.primitive)) { const k = e.primitive; (out[k] = out[k] || { n: 0, maps: [] }).n++; if (!out[k].maps.includes(id)) out[k].maps.push(id); }
      } };
      walk(res && res.entities);
      for (const sc of (res && res.scenes) || []) walk(sc.entities);
    }
    return { types: types.length, orphans: out, errs };`, 600000);
  if (!r.ok) throw new Error(r.e);
  return { ...r.r, pass: Object.keys(r.r.orphans).length === 0 };
};
