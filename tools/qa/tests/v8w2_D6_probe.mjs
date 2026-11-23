// V8 W2 D6 — sonda: o que está sob um NPC no ar (superfícies perto, nível, visibilidade). Env: TYPE, SIZE, SEED.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const SIZE = process.env.SIZE || 'medium', TYPE = process.env.TYPE || 'hospital', SEED = Number(process.env.SEED || 4);
  const r = await mainEval(page, `
    const f = window.__f, app = window.vtt, st = app.store;
    await f.clear();
    await f.gen(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern' });
    await f.ready(60000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    const npcs = ents.filter(e => e.kind === 'token' && e.npc && (e.level || 0) > 0);
    const out = [];
    for (const e of npcs) {
      const g = app.scenes.surfaceHeightAt(e.position[0], e.position[2], e.position[1] + 0.5, e.id);
      if (e.position[1] - g < 0.35) continue;
      const near = ents.filter(o => o.id !== e.id && o.position && Math.hypot(o.position[0]-e.position[0], o.position[2]-e.position[2]) < 2.5 && o.position[1] <= e.position[1] + 0.5)
        .map(o => ({ k: o.kind, p: o.primitive || o.type || null, L: o.level || 0, y: +o.position[1].toFixed(2), d: +Math.hypot(o.position[0]-e.position[0], o.position[2]-e.position[2]).toFixed(2), sc: o.scale ? o.scale.join(',') : null })).slice(0, 12);
      const surf = app.scenes.surfaces(e.id, [e.position[0], e.position[2]]).map(o => o.name || o.type || 'obj').slice(0, 12);
      out.push({ name: e.name, role: e.npc.role, L: e.level, pos: e.position.map(v => +v.toFixed(2)), pose: e.pose || null, furn: e.furniture?.id || null, g: +Number(g).toFixed(2), near, surf });
    }
    const lv = ents.filter(e => e.kind === 'prop' && (e.level||0) > 0 && (e.primitive||'').includes('floor')).length;
    return { n: npcs.length, air: out.length, out: out.slice(0, 4), upperFloors: lv };
  `, 300000);
  return { ok: r.ok, r: r.r, e: r.e, errs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
