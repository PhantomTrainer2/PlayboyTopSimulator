// V5 pacote T1 — diagnóstico: custo dos NPCs vestidos (bonecos) — quadros, pintura e tick dos tokens.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'small';
  const out = (await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false });
    const t0 = performance.now();
    const g = await t.gen('city', { size: '${SIZE}', seed: 9, night: false });
    const genAll = Math.round(performance.now() - t0);
    const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
    t.cam(cx, b.size * 0.5, cz + b.size * 0.5, cx, 0, cz);
    await t.sleep(3000);
    const m1 = await t.measure(90);
    const toks = app.scenes.tokens();
    const P = toks[0].constructor.prototype, orig = P.tick; let acc = 0, n = 0;
    P.tick = function (...a) { const q = performance.now(); try { return orig.apply(this, a); } finally { acc += performance.now() - q; } };
    const h = () => n++; app.frameHooks.push(h); await t.frames(60); P.tick = orig; app.frameHooks.splice(app.frameHooks.indexOf(h), 1);
    return { genAll, createMs: g.createMs, worstFrame: g.worstFrame, longFrames: g.longFrames, n: g.n, tokens: toks.length, dolls: toks.filter(v => v.e.media?.type === 'doll').length, frame: m1, tickMsPerFrame: +(acc / Math.max(1, n)).toFixed(2), svc: app.characters?.stats?.() };`, 900000)).r;
  return { out: out ?? null, pass: !!out, errors: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
