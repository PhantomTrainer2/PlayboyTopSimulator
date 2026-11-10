// V7 W1 — sonda: placas (store-sign) do supermercado e grupos das gôndolas (diagnóstico)
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const r = await mainEval(page, `
    const f = window.__f; await f.clear();
    const m = await f.gen('market-big', { size: 'medium', seed: 5, style: 'modern' });
    const signs = m.entities.filter(e => /store-sign/.test(e.primitive || '')).map(e => [e.position?.map(v => Math.round(v * 10) / 10), e.params?.text, e.rotation?.[1]]);
    const shelves = m.entities.filter(e => /grocery-shelf/.test(e.primitive || '')).map(e => e.params?.group);
    return { signs, shelves, bounds: m.scene?.bounds, rooms: m.building ? Object.keys(m.building).slice(0, 8) : null };`, 200000);
  return { pass: true, r: r.ok ? r.r : r.e };
};
