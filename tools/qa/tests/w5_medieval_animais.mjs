// W5 — animais nao podem sobrepor decoracao/colisores (validateMap). medieval-city sementes 1-10 (medio) + 1-3 (pequeno/grande),
// e os outros temas medievais/rurais (vila, Japao feudal, vila de terror, floresta, acampamento, cemiterio, cidade).
// pass = zero erros "sobreposicao" envolvendo animais (Cervo, Vaca, Ovelha, Javali, Coelho, Galinha, Cavalo, Mula...).
// Os outros erros de sobreposicao (sem animal) so sao listados (informativo).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const { generateMap } = await import('/js/engine/generators.js');
    const { validateMap } = await import('/js/build/validate.js');
    await import('/js/build/establishments.js'); await import('/js/build/city.js'); await import('/js/build/themes.js');
    for (const t of ['medieval', 'themeCity', 'themeFeudal', 'themeWar']) { try { await import('/js/build/' + t + '.js'); } catch (e) { console.warn('skip', t, e.message); } }
    const ANIMAL = /Cervo|Vaca|Ovelha|Javali|Coelho|Galinha|Cavalo|Mula|Pinto|Lobo|Urso/i;
    const cases = [];
    for (let s = 1; s <= 10; s++) cases.push(['medieval-city', { seed: s, size: 'medium' }]);
    for (let s = 1; s <= 3; s++) { cases.push(['medieval-city', { seed: s, size: 'small' }]); cases.push(['medieval-city', { seed: s, size: 'large' }]); }
    for (const t of ['village', 'japan-feudal', 'horror-village', 'forest', 'camp', 'graveyard', 'city']) for (let s = 1; s <= 10; s++) cases.push([t, { seed: s }]);
    const out = { cases: 0, animalOverlaps: 0, other: {}, bad: [], errs: [] };
    for (const [t, o] of cases) {
      let m; try { m = generateMap(t, o); } catch (e) { out.errs.push(t + JSON.stringify(o) + ': ' + e.message); continue; }
      out.cases++;
      for (const e of validateMap(m.entities).errors.filter(x => /sobreposi/.test(x))) {
        if (ANIMAL.test(e)) { out.animalOverlaps++; if (out.bad.length < 10) out.bad.push(t + JSON.stringify(o) + ' ' + e); }
        else { const k = t + ': ' + e.replace(/ em [-\d.,]+$/, ''); out.other[k] = (out.other[k] || 0) + 1; }
      }
    }
    return out;`, 900000);
  const x = r.r || {};
  return { pass: !!r.ok && x.animalOverlaps === 0 && !(x.errs || []).length && x.cases >= 86, r, bad: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
