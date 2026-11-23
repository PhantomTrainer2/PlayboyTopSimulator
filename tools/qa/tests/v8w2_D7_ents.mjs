// V8 W2 D7: contagem de entidades por tipo/primitiva do gerador (sem desenho). LAYOUT, TYPE, SIZE, SEED.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'mall', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 1);
  const g = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(800);
    const T0 = performance.now();
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}${process.env.LAYOUT ? `, layout: '${process.env.LAYOUT}'` : ''} });
    const ms = Math.round(performance.now() - T0);
    const E = g.map.entities; const by = {}, lv = {}, fur = {};
    for (const e of E) { const k = e.kind + ':' + (e.primitive || e.name || ''); by[k] = (by[k] || 0) + 1; const L = e.level ?? 0; lv[L] = (lv[L] || 0) + 1; if (e.furniture) fur[e.primitive || e.kind] = (fur[e.primitive || e.kind] || 0) + 1; }
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 40);
    return { n: E.length, ms, top, lv, fur };
  `, 600000);
  return { pass: !!g.r, n: g.r?.n, ms: g.r?.ms, top: g.r?.top, lv: g.r?.lv, fur: g.r?.fur, e: g.e ? String(g.e).slice(0, 300) : undefined };
};
