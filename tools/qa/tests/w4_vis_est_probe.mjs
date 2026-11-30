import { ev } from './w4_vis_lib.mjs';
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  return await ev(page, `
    const G = await import('/js/engine/generators.js'); await import('/js/build/establishments.js');
    const m = G.generateMap('market-small', { size: 'medium', seed: 1, style: 'modern' });
    const pick = k => m.entities.filter(e => e.kind === k).slice(0, 2);
    return { wall: pick('wall'), floor: pick('floor'), roof: pick('roof'), ks: [...new Set(m.entities.map(e=>e.kind))], any: m.entities.filter(e=>/Piso|Rua|Calçada/.test(e.name||'')).slice(0,4) };`, 60000);
};
