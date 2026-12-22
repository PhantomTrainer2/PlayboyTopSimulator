// diagnóstico (só QA): por que 2 bancos da taverna gerada ficam sem ponto de levantar livre (H3)
import { joinAsGM, mainEval } from '../lib.mjs';
export default async ({ page, base }) => {
  const ev = async (code, t = 300000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  await joinAsGM(page, base);
  return ev(`
    const app = window.vtt, st = app.store; const wait = ms => new Promise(r => setTimeout(r, ms));
    const ids = Object.keys(st.scene?.entities || {}); for (let i = 0; i < ids.length; i += 400) await st.deleteEntities(ids.slice(i, i + 400)); await wait(600);
    const G = await import('/js/engine/generators.js');
    for (const f of ['build/themes.js', 'build/tavern.js', 'build/medieval.js']) await import('/js/' + f).catch(() => 0);
    const m = G.generateMap('tavern', { size: 'medium', seed: 1 });
    const ents = structuredClone(m.entities).filter(e => e.kind !== 'token');
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    for (let i = 0; i < 160; i++) { const left = [...app.scenes.views.values()].filter(v => v.e?.kind === 'prop' && !v.content).length; if (!left && app.scenes.views.size >= ents.length * 0.9) break; await wait(250); }
    await wait(1500);
    const out = { stairs: null, segsNear: [] };
    const E = Object.values(st.scene.entities);
    const stairs = E.find(e => e.name === 'Escada do mezanino'); out.stairs = stairs && { pos: stairs.position, rot: stairs.rotation, params: stairs.params, collider: stairs.collider };
    out.benches = E.filter(e => e.primitive === 'pack:bench-wood' || /Banco comprido/.test(e.name || '')).filter(e => Math.abs(e.position[0] - 3.4) < 2 && Math.abs(e.position[2] - 4.6) < 2).map(e => ({ n: e.name, p: e.position, r: e.rotation, s: e.scale }));
    const segs = [...app.physics.near(3.4, 3.9, 3)].filter(s => s.id === stairs?.id).map(s => [s.a, s.b].flat().map(n => +n.toFixed(2)));
    out.segsNear = segs;
    out.allIds = [...new Set([...app.physics.near(3.4, 3.9, 3)].map(s => (st.entity(s.id)?.name || s.id) + (s.thickness ? '(w)' : '')))];
    return out;`);
};
