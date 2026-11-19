// V8 (orçamento cyberpunk) — conta as entidades do mapa gerado por tipo/primitiva (só medição, sem pass/fail).
// SIZE=large SEED=4 node run.mjs http://localhost:3452 tests/v8_budget_kinds.mjs out/v8_kinds
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 60000);
  const r = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    const g = await t.gen('cyberpunk', { size: '${SIZE}', seed: ${SEED} });
    const E = g.map.entities;
    const by = {}, byKind = {};
    for (const e of E) {
      const k = e.kind + ':' + (e.primitive || e.name || '');
      by[k] = (by[k] || 0) + 1;
      byKind[e.kind] = (byKind[e.kind] || 0) + 1;
    }
    const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 45);
    return { n: E.length, byKind, top };
  `, 600000);
  return r.r || { e: String(r.e).slice(0, 400) };
};
