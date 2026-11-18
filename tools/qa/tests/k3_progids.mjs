// K3: quais programas nascem (nome do shader three + hash da cacheKey) em ociosidade e durante o 1º token.
import { mainEval, joinAsGM } from '../lib.mjs';
const helpers = `
  const rd = window.vtt.engine.renderer;
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
  const snap = () => new Map(rd.info.programs.map(p => [hash(String(p.cacheKey)), { name: p.name, used: p.usedTimes, key: String(p.cacheKey).slice(0, 400) }]));
  const diff = (a, b) => { const out = []; for (const [k, v] of b) if (!a.has(k)) out.push({ h: k, name: v.name, key: v.key }); return out; };
  const byName = list => { const m = {}; for (const x of list) m[x.name] = (m[x.name] || 0) + 1; return m; };`;
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const out = {};
  out.settle = (await mainEval(page, `
    const app = window.vtt; const R = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q || 'ultra')}], preset: ${JSON.stringify(process.env.Q || 'ultra')} });
    await new Promise(r => setTimeout(r, ${Number(process.env.WAIT || 20000)}));
    return { programs: rd.info.programs.length, warm: window.__vttWarm && { mode: window.__vttWarm.mode, pending: window.__vttWarm.pending } };`, 90000)).r;
  out.idle = (await mainEval(page, `${helpers}
    const a = snap(); await new Promise(r => setTimeout(r, 4000)); const b = snap();
    const d = diff(a, b); return { n: d.length, byName: byName(d), sample: d.slice(0, 12).map(x => ({ name: x.name, h: x.h, key: x.key.slice(0, 160) })) };`, 60000)).r;
  out.token = (await mainEval(page, `${helpers}
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const a = snap();
    const t0 = performance.now();
    await st.createEntities([createEntity('token', { name: 'A', position: [0, 0, 0] })]);
    const createMs = Math.round(performance.now() - t0);
    await new Promise(r => setTimeout(r, 3000));
    const b = snap(); const d = diff(a, b);
    return { createMs, n: d.length, byName: byName(d), sample: d.slice(0, 16).map(x => ({ name: x.name, h: x.h, key: x.key.slice(0, 160) })) };`, 90000)).r;
  return out;
};
