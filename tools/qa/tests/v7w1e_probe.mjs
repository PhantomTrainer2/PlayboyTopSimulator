// V7 W1e — sonda: gera o supermercado grande e conta corredores, placas, pegáveis e NPCs (diagnóstico, sem pass).
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const out = {};
  for (const [size, seed] of [['large', 5], ['medium', 7], ['small', 3]]) {
    out[size] = await mainEval(page, `
      const f = window.__f;
      await f.clear();
      const m = await f.gen('market-big', { size: ${JSON.stringify(size)}, seed: ${seed}, style: 'modern', culture: 'italian' });
      const ents = m.entities;
      const prim = e => (e.primitive || '').replace(/^pack:/, '');
      const signs = ents.filter(e => prim(e) === 'store-sign').map(e => e.params?.text).filter(Boolean);
      const shelves = ents.filter(e => prim(e) === 'grocery-shelf');
      const groups = [...new Set(shelves.map(e => e.params?.group || 'none'))];
      const npcs = ents.filter(e => e.kind === 'token' && e.npc);
      const roles = npcs.reduce((a, e) => (a[e.npc.role] = (a[e.npc.role] || 0) + 1, a), {});
      const cnt = id => ents.filter(e => prim(e) === id).length;
      return { n: ents.length, corridors: signs.filter(s => s.startsWith('CORREDOR')), sections: signs.filter(s => !s.startsWith('CORREDOR')), groups, shelves: shelves.length, roles, cnt: { tv: cnt('tv-wall'), bread: cnt('bread-rack'), oven: cnt('brick-oven'), baskets: cnt('basket-stack'), cams: cnt('camera-dome'), boxcart: cnt('box-cart'), pallet: cnt('pallet-jack'), wine: cnt('super-wine-rack'), pet: cnt('pet-cage'), fabric: cnt('fabric-rack'), meat: cnt('meat-cuts'), deli: cnt('deli-case') }, size: { W: m.W ?? null, D: m.D ?? null }, keys: Object.keys(m).slice(0, 12) };
    `);
  }
  const bad = msgs.filter(m => /pageerror/i.test(m));
  return { pass: true, out, bad: bad.slice(0, 5) };
};
