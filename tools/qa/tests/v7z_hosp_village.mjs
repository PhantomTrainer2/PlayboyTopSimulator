// V7 pacote Z (evidência para o FAIL do hitch): a vila pequena da semente 7 (mapa do hitch) tem peças de hospital?
// Conta entidades cujo nome é do hospital ('Lustre do hospital', 'Entrada do hospital', 'Ambulância', 'Candelabro' de
// hospital) e entidades de NPC de papel de saúde. Não cria nada na cena: só gera o mapa na memória.
// pass = true sempre (é um levantamento); o resultado importa em `hospitalEntities`.
import { mainEval, joinAsGM } from '../lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const { generateMap } = await import('/js/engine/generators.js');
    const out = {};
    for (const [type, size, seed] of [['village', 'small', 7], ['village', 'medium', 4]]) {
      const m = generateMap(type, { size, seed });
      const E = m.entities;
      const names = E.filter(e => /hospital|ambul[âa]ncia/i.test(e.name || '')).map(e => e.name);
      const health = E.filter(e => e.kind === 'token' && e.npc && ['doctor', 'nurse', 'surgeon', 'patient', 'paramedic'].includes(e.npc.role)).length;
      out[type + ':' + size + ':' + seed] = { entities: E.length, hospitalEntities: names.length, names: [...new Set(names)].slice(0, 8), healthNpcs: health };
    }
    return out;
  `, 240000);
  return { pass: true, r: r.r };
};
