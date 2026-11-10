// V7 W2f — sonda (não é teste de passagem): erros de validação que citam itens do hospital, na cidade (sementes do
// v5p_validate) e no hospital medieval (todos os tamanhos).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const { generateMap } = await import('/js/engine/generators.js');
    const { validateMap } = await import('/js/build/validate.js');
    const E = await import('/js/build/establishments.js');
    const HOSP = /Elevador|Cobertura da ambulância|Ambulância|Heliponto|Respirador|Tomógrafo|Raio-X|Gavetas do necrotério|Bancada de laboratório|Carrinho de emergência|TV de sala|Feixe do foco|Cadeira de rodas|Maca|Balcão de recepção|Cadeiras de espera|Mesa cirúrgica|Foco cirúrgico/;
    const out = { city: {}, medieval: {} };
    for (const seed of [3, 4]) {
      const m = generateMap('city', { seed, size: seed === 4 ? 'small' : undefined });
      const v = validateMap(m.entities);
      out.city[seed] = { nErr: v.errors.length, hosp: v.errors.filter(x => HOSP.test(x)), hospEnts: m.entities.filter(e => HOSP.test(e.name || '')).length };
    }
    for (const size of ['small', 'medium', 'large']) {
      const g = E.generateEstablishment('hospital', { seed: 4, style: 'medieval', size });
      const v = validateMap(g.entities);
      out.medieval[size] = { n: g.entities.length, floors: g.building.floors, nErr: v.errors.length, errs: v.errors.slice(0, 3), lights: g.entities.filter(e => e.kind === 'light').length };
    }
    return out;
  `, 280000);
  return { pass: r.ok, r: r.r, e: r.e };
};
