// V8 (Shopping 7, pessoas) — gera shoppings pequeno/médio/grande (seeds 4 e 7) e confere: (a) nenhum par de pessoas
// (NPC) a menos de 0,45 m uma da outra no mesmo andar (sobreposição); (b) papéis novos presentes (segurança, faxineiro
// 'cleaner', fila da bilheteria); (c) entidades: quantas a mais que a base (1451 no grande, seed 4, antes desta rodada).
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const rows = [];
  for (const [size, seed] of [['small', 4], ['medium', 4], ['large', 4], ['large', 7]]) {
    const g = await mainEval(page, `
      const f = window.__f, st = window.vtt.store;
      await f.clear();
      const m = await f.gen('mall', { size: ${JSON.stringify(size)}, seed: ${seed}, style: 'modern', culture: 'italian' });
      await f.ready(60000);
      const ents = m.entities.filter(e => e.kind === 'token' && e.npc);
      const roles = {};
      for (const e of ents) roles[e.npc.role] = (roles[e.npc.role] || 0) + 1;
      let minD = Infinity, pair = null;
      for (let i = 0; i < ents.length; i++) for (let j = i + 1; j < ents.length; j++) {
        const a = ents[i], b = ents[j];
        if ((a.level || 0) !== (b.level || 0)) continue;
        const d = Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);
        if (d < minD) { minD = d; pair = [a.name, b.name]; }
      }
      return { n: m.entities.length, npcs: ents.length, roles, minD: Math.round(minD * 100) / 100, pair };`, 300000);
    rows.push({ size, seed, ...(g.ok ? g.r : { err: g.e }) });
  }
  const over = rows.filter(r => r.minD !== undefined && r.minD < 0.45 && !r.err);
  return { pass: rows.every(r => !r.err) && over.length === 0 && rows.every(r => (r.roles?.security || 0) >= 2 && (r.roles?.cleaner || 0) >= 1), rows, overlaps: over.length };
};
