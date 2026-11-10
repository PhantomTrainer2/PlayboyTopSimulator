// V7 W1 — sonda: quais entidades altas (telhado/forro) ficam de pé depois de hideRoofs (diagnóstico da galeria)
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const r = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    const m = await f.gen('restaurant', { size: 'medium', seed: 5, style: 'modern', culture: 'italian' });
    await f.hideRoofs(true);
    await f.ready(20000);
    const ents = Object.values(st.scene.entities);
    return ents.filter(e => (e.position?.[1] || 0) >= 2.6).slice(0, 12).map(e => [e.kind, e.primitive || '', e.name || '', e.roof ? 'roof' : '', e.roofHidden ? 'hidden' : '', e.position?.[1]]);`, 200000);
  return { pass: true, r: r.ok ? r.r : r.e };
};
