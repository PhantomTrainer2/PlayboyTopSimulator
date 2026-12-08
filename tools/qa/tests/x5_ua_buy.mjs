// V8 (U-A) — diagnóstico do check "talking" do v5t_city: grupos de compra (cliente + vendedor) por semente, gerando na página (mesmos mods do jogo).
// ORIG=1 = cidade de antes do pacote. SEEDS=101,202,303 SIZE=small
import { boot, ev } from './x5_ua_lib.mjs';
export default async ({ page, base }) => {
  await boot(page, base, 'low');
  const seeds = (process.env.SEEDS || '101,202,303,1,2,3,4,5,6,7,8,9,10,11,12').split(',').map(Number);
  const r = await ev(page, `
    const G = await import('/js/engine/generators.js'); await import('/js/build/city.js');
    const out = [];
    for (const seed of ${JSON.stringify(seeds)}) {
      const m = G.generateMap('city', { size: ${JSON.stringify(process.env.SIZE || 'small')}, seed, ...${process.env.NOURB ? '{ urban: false }' : '{}'} });
      const toks = m.entities.filter(e => e.kind === 'token'), talk = toks.filter(e => e.social?.k === 'talk');
      const groups = new Set(talk.map(e => e.social.g));
      const buying = [...groups].filter(g => { const l = talk.filter(e => e.social.g === g); return l.some(e => e.npc?.role === 'customer') && l.some(e => e.shop || /vendor|cashier|butcher|pharmacist|jeweler|gunsmith|barber|waiter|barista/.test(e.npc?.role || '')); }).length;
      const kinds = {}; for (const b of m.city.buildings) kinds[b.kind] = (kinds[b.kind] || 0) + 1; out.push([JSON.stringify(kinds).replace(/"/g, ''), seed, buying, groups.size, toks.length, toks.filter(e => e.npc?.role === 'customer').length].join('/'));
    }
    return out;`, 300000);
  return { orig: !!process.env.ORIG, seeds: r, pass: true };
};
