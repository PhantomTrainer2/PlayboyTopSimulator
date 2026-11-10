// V7 pacote U-gente (bloco 2/3): eras, uniformes de serviço (serviceMedia), arquétipos (npc.folk) e custo de dressGenerated
// no mapa cyberpunk. Sem pass/fail (diagnóstico). MAP=cyberpunk SIZE=large SEED=4 node run.mjs http://localhost:3408 tests/v7ug2_probe.mjs out/v7ug2_probe
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const MAP = process.env.MAP || 'cyberpunk', SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4);
  return await mainEval(page, `
    const app = window.vtt;
    const { generateMap } = await import('/js/engine/generators.js');
    const { dressGenerated } = await import('/js/npc/cityFolk.js');
    const m = generateMap('${MAP}', { size: '${SIZE}', seed: ${SEED} });
    const ents = m.entities;
    const npcs = ents.filter(e => e.kind === 'token' && e.npc);
    const eras = {}, pre = {};
    for (const e of npcs) { const er = e.npc.era || '-'; eras[er] = (eras[er] || 0) + 1; const k = e.media ? (e.media.recipe ? 'recipe' : (e.media.type || 'media?')) : 'none'; pre[k] = (pre[k] || 0) + 1; }
    const sm = npcs.filter(e => e.media?.recipe && e.media.recipe.clothes?.top?.id && e.npc.era === 'cyberpunk' && e.npc.folk === undefined && false).length;
    const withSM = npcs.filter(e => e.media && e.media.type !== 'doll' && !e.media.recipe?.name && e.media.url !== undefined).length;
    const t0 = performance.now();
    const n = await dressGenerated(app, npcs);
    const dressMs = Math.round(performance.now() - t0);
    const folk = {}, uniform = {};
    for (const e of npcs) { const f = e.npc.folk || 'nenhum'; folk[f] = (folk[f] || 0) + 1; }
    for (const e of npcs) { const r = e.media?.recipe; if (!r) continue; const o = r.clothes?.top?.color; uniform[o] = (uniform[o] || 0) + 1; }
    const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 20);
    return { map: '${MAP}', npcs: npcs.length, eras, pre, withSM, dressed: n, dressMs, folk: top(folk), topColors: top(uniform).slice(0, 8), svc: npcs.filter(e => e.npc.role && e.media?.recipe).length };
  `, 600000);
};
