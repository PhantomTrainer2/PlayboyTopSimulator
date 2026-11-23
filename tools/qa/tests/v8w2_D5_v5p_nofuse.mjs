// V5 pacote P — validação dos mapas gerados (build/validate.js: duplicados/sobrepostos, mobiliado, alcance das salas)
// para os tipos novos e para a cidade/cyberpunk/shopping que agora incluem boate/cafeteria/sorveteria. Sem prints.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    globalThis.__dsNoMerge = true;
    const { generateMap } = await import('/js/engine/generators.js');
    const { validateMap } = await import('/js/build/validate.js');
    const out = {};
    const cases = [['icecream', { seed: 1 }], ['icecream', { seed: 2, layout: 'mall' }], ['cafe', { seed: 3, size: 'large' }], ['cafe', { seed: 4, layout: 'mall', size: 'small' }],
      ['nightclub', { seed: 1 }], ['nightclub', { seed: 2, layout: 'cyber', size: 'large' }], ['nightclub', { seed: 5, size: 'small' }], ['onsen', { seed: 1 }], ['onsen', { seed: 2, layout: 'modern', size: 'large' }],
      ['city', { seed: 3 }], ['city', { seed: 4, size: 'small' }], ['cyberpunk', { seed: 6, size: 'large' }], ['mall', { seed: 7 }], ['market-big', { seed: 8 }]];
    for (const [t, o] of cases) {
      const m = generateMap(t, o);
      const v = validateMap(m.entities);
      const P = p => m.entities.filter(e => e.primitive === 'pack:' + p).length;
      out[t + ':' + JSON.stringify(o)] = { n: m.entities.length, errors: v.errors.slice(0, 4), nErr: v.errors.length, warn: v.warnings.length, club: P('dj-booth'), ice: P('gelato-case'), cafe: P('cafe-counter'), pool: P('onsen-pool'), dancers: m.entities.filter(e => e.social?.k === 'dance').length };
    }
    // ferramenta 🏠: só a construção (tamanho/andares/grupo)
    const E = await import('/js/build/establishments.js');
    out.tool = {};
    for (const id of ['icecream', 'cafe', 'nightclub']) { const r = E.generateEstablishment(id, { seed: 3, style: 'modern', size: 'medium' }); out.tool[id] = { size: r.building?.size, floors: r.building?.floors, group: !!r.building?.groupId, n: r.entities.length }; }
    out.toolList = E.ESTABLISHMENTS.map(x => x.id);
    return out;`, 180000);
  const errs = Object.values(r.r || {}).reduce((s, x) => s + (x.nErr || 0), 0);
  const tool = r.r?.tool || {};
  return { pass: r.ok && errs === 0 && ['icecream', 'cafe', 'nightclub'].every(k => tool[k]?.size && tool[k]?.group) && !r.r.toolList.includes('onsen'), r, bad: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
