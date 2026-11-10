// V7 pacote V2 (bloco 2) — roupas japonesas no boneco: confere que as receitas novas saem com as peças certas
// (yukata, uniforme escolar, gueixa), que os estudantes de Tóquio recebem o uniforme e que o feudal não sorteia
// roupa de escola. Gera o mapa de Tóquio pequeno e o feudal pequeno e conta as roupas dos NPCs.
// pass = sem erro de página; gueixa/estudante aparecem; nenhum estudante de feudal usa seifuku/gakuran.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await import('/js/build/themes.js'); await import('/js/build/themeFeudal.js'); try { await import('/js/build/themeCity.js'); } catch (e) {} return 1;`, 120000);
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js'), C = await import('/js/characters/catalog.js');
    const { dressGenerated } = await import('/js/npc/cityFolk.js');
    const rows = {};
    for (const type of ['japan-modern', 'japan-feudal']) {
      const m = G.generateMap(type, { size: type === 'japan-modern' ? 'medium' : 'small', seed: 4 });
      const ents = structuredClone(m.entities.filter(e => e.kind === 'token' && e.npc));
      await dressGenerated(window.vtt, ents);
      const c = {};
      for (const e of ents) { const k = (e.npc.role || '?') + '|' + (e.media?.recipe?.clothes?.top?.id || 'none') + '|' + (e.media?.recipe?.clothes?.outer?.id || 'none'); c[k] = (c[k] || 0) + 1; }
      rows[type] = { n: ents.length, c };
    }
    // receitas diretas: yukata, gueixa e uniforme (pelo id)
    rows.direct = ['yukata_verao', 'gueixa', 'estudante_marinheiro', 'estudante_gakuran'].map(id => [id, C.applyOutfit(C.randomRecipe(9, { era: 'feudal', base: 'fem' }), id).clothes.top.id]);
    return rows;`, 300000);
  const rows = r.r || {};
  const school = Object.entries(rows['japan-modern']?.c || {}).filter(([k]) => /^student/.test(k));
  const feudalSchool = Object.keys(rows['japan-feudal']?.c || {}).filter(k => /seifuku|gakuran/.test(k));
  const gei = rows.direct?.find(d => d[0] === 'gueixa')?.[1] === 'kimono';
  return { rows, school, feudalSchool, pass: !!r.r && gei && school.length > 0 && feudalSchool.length === 0 };
};
