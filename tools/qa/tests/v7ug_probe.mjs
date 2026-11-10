// V7 pacote U-gente: de onde vêm os NPCs do cyberpunk (receita pré-definida x vestida por dressGenerated),
// quantas receitas distintas, implantes, e custo de dressGenerated. Sem pass/fail.
// MAP=cyberpunk SIZE=large SEED=4 node run.mjs http://localhost:3392 tests/v7ug_probe.mjs out/v7ug
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const MAP = process.env.MAP || 'cyberpunk', SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4);
  return await mainEval(page, `
    const app = window.vtt;
    const { generateMap } = await import('/js/engine/generators.js');
    const { dressGenerated } = await import('/js/npc/cityFolk.js');
    const C = await import('/js/characters/catalog.js');
    const m = generateMap('${MAP}', { size: '${SIZE}', seed: ${SEED} });
    const ents = m.entities;
    const npcs = ents.filter(e => e.kind === 'token' && e.npc);
    const pre = {};
    for (const e of npcs) { const k = e.media ? (e.media.recipe ? 'recipe' : (e.media.type || 'media?')) : 'none'; pre[k] = (pre[k] || 0) + 1; }
    const roles = {}, eras = {};
    for (const e of npcs) { roles[e.npc.role] = (roles[e.npc.role] || 0) + 1; const er = e.npc.era || '-'; eras[er] = (eras[er] || 0) + 1; }
    const t0 = performance.now();
    const n = await dressGenerated(app, npcs);
    const dressMs = Math.round(performance.now() - t0);
    const keys = new Set(), impl = {}, arm = {}, outfit = {}, hair = {};
    for (const e of npcs) {
      const r = e.media?.recipe; if (!r) continue;
      keys.add(JSON.stringify(r));
      const i = r.acc?.implant?.id || 'none'; impl[i] = (impl[i] || 0) + 1;
      const a = r.acc?.cyberarm?.id || 'none'; arm[a] = (arm[a] || 0) + 1;
      const o = r.clothes?.top?.id + '/' + r.clothes?.outer?.id; outfit[o] = (outfit[o] || 0) + 1;
      hair[r.hair?.style] = (hair[r.hair?.style] || 0) + 1;
    }
    const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 14);
    const sample = npcs.slice(0, 6).map(e => ({ name: e.name, role: e.npc.role, shop: e.shop?.type || e.shop?.kind || null, media: e.media?.type, recipeEra: e.npc.era }));
    return { map: '${MAP}', npcs: npcs.length, pre, roles: top(roles), eras, dressed: n, dressMs, distinctRecipes: keys.size, implants: top(impl), cyberarm: top(arm), outfits: top(outfit), hair: top(hair), sample, modules: Object.keys(await import('/js/characters/dollMedia.js')) };
  `, 600000);
};
