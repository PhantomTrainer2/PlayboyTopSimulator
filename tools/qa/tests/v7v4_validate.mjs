// V7 pacote V4 (Tóquio) — validação do mapa de Tóquio (build/validate.js) pelo mesmo caminho do diálogo (t.gen):
// duplicados/sobrepostos, mobiliado e alcance das salas. Sem prints. pass = 0 erros em Tóquio médio e pequeno.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v6d_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  const out = {};
  for (const [size, seed] of [['small', 4], ['medium', 4]]) {
    const r = await mainEval(page, `
      const { validateMap } = await import('/js/build/validate.js');
      const g = await window.__t.gen('japan-modern', { size: '${size}', seed: ${seed} });
      const v = validateMap(g.map.entities);
      return { n: g.map.entities.length, nErr: v.errors.length, errors: v.errors.slice(0, 6), nWarn: v.warnings.length };`, 900000);
    out[size + '-' + seed] = r.r || { err: String(r.e || '').slice(0, 300) };
  }
  out.errs = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  out.pass = ['small-4', 'medium-4'].every(k => out[k]?.nErr === 0) && !out.errs.length;
  return out;
};
