// V5 pacote T1 — diagnóstico: onde vai o tempo de criar uma cidade (addEntity por tipo, eventos do store, tick).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4);
  const out = (await mainEval(page, `
    const t = window.__t, app = t.app, sm = app.scenes, st = app.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false });
    const per = {}, cnt = {}, order = [];
    let addedMs = 0; const lis = {};
    const smEmit = sm.emit.bind(sm);
    sm.emit = (ev, ...a) => { if (ev !== 'entity.added') return smEmit(ev, ...a); const t0 = performance.now(); const r = smEmit(ev, ...a); addedMs += performance.now() - t0; return r; };
    // tempo por ouvinte de entity.added
    const L = sm._listeners?.['entity.added'] || sm.listeners?.get?.('entity.added') || null;
    const orig = sm.addEntity.bind(sm);
    sm.addEntity = e => { const t0 = performance.now(); const r = orig(e); const d = performance.now() - t0; order.push(d); const k = e.kind === 'prop' ? 'prop:' + String(e.primitive).split(':')[0] : e.kind; per[k] = (per[k] || 0) + d; cnt[k] = (cnt[k] || 0) + 1; return r; };
    // tempo total dos ouvintes do store por evento entity.created
    const emit = st.emit?.bind(st); let evMs = 0;
    if (emit) st.emit = (ev, ...a) => { const t0 = performance.now(); const r = emit(ev, ...a); if (ev === 'entity.created') evMs += performance.now() - t0; return r; };
    let tickMs = 0, frames = 0; const tk = sm._tick.bind(sm); sm._tick = (dt, tt) => { const t0 = performance.now(); tk(dt, tt); tickMs += performance.now() - t0; frames++; };
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false });
    sm.addEntity = orig; if (emit) st.emit = emit; sm._tick = tk; sm.emit = smEmit;
    const q = order.length >> 2, sum = a => Math.round(a.reduce((x, y) => x + y, 0));
    const r = {}; for (const k of Object.keys(per).sort((a, b) => per[b] - per[a])) r[k] = [cnt[k], Math.round(per[k])];
    return { createMs: g.createMs, viewsMs: g.viewsMs, worstFrame: g.worstFrame, longFrames: g.longFrames, n: g.n, addEntity: r, addTotal: Math.round(Object.values(per).reduce((a, b) => a + b, 0)), evMs: Math.round(evMs), addedListenersMs: Math.round(addedMs), firstQuarter: sum(order.slice(0, q)), lastQuarter: sum(order.slice(-q)), listenerKeys: Object.keys(sm._events || sm._listeners || {}).slice(0, 30), tickMs: Math.round(tickMs), frames };`, 600000)).r;
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 8);
  out.pass = !out.errors.length;
  return out;
};
