// V8 W2 D6 — sonda da escada do mezanino da boate (geração). Lista escadas e o que está perto da ponta de cima.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js');
    const { validateMap } = await import('/js/build/validate.js');
    await import('/js/build/city.js');
    const m = G.generateMap('city', { seed: 3 });
    const ents = m.entities;
    const stairs = ents.filter(e => e.name === 'Escada do mezanino');
    const out = stairs.map(s => ({ keys: Object.keys(s), pos: s.position.map(v => +v.toFixed(2)), rot: s.rotation?.[1], lvl: s.level, stairs: JSON.stringify(s.stairs || s.extra || null).slice(0, 300), params: JSON.stringify(s.params || {}).slice(0, 200) }));
    const near = (p, L) => !p ? [] : ents.filter(e => (e.level || 0) === L && e.position && Math.hypot(e.position[0]-p[0], e.position[2]-p[2]) < 1.2).map(e => ({ k: e.kind, p: e.primitive || e.name || null, pos: e.position.map(v => +v.toFixed(2)), n: e.name }));
    const tops = [];
    const res = validateMap(ents).errors || [];
    return { out, tops, errs: res.slice(0, 3).map(e => e.msg || e) };
  `, 300000);
  return { ok: r.ok, r: r.r, e: r.e };
};
