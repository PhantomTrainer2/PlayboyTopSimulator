// V5 pacote T1 — diagnóstico: quantos programas de shader a cidade gera e de quais materiais (nome/tipo).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4);
  const out = (await mainEval(page, `
    const t = window.__t, app = t.app, R = app.engine.renderer;
    const before = R.info.programs.length;
    const known = new Set(R.info.programs);
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false });
    await t.sleep(4000);
    const progs = R.info.programs;
    const byName = {};
    for (const p of progs) { const k = p.name + ' ' + (p.cacheKey || '').length; byName[p.name] = (byName[p.name] || 0) + 1; }
    // materiais distintos por tipo e por customProgramCacheKey
    const mats = new Map();
    app.engine.scene.traverse(o => { for (const m of [].concat(o.material || [])) if (m) mats.set(m.uuid, m); });
    const ck = {};
    for (const m of mats.values()) { const k = m.type + '|' + (m.customProgramCacheKey ? String(m.customProgramCacheKey()).slice(0, 40) : '-') + '|' + (m.defines ? Object.keys(m.defines).join(',') : ''); ck[k] = (ck[k] || 0) + 1; }
    // programas novos → de que objetos (entidade/primitiva) eles vêm
    const owner = new Map();
    app.engine.scene.traverse(o => {
      for (const m of [].concat(o.material || [])) {
        if (!m) continue;
        const pr = R.properties.get(m)?.currentProgram;
        if (!pr || known.has(pr) || owner.has(pr)) continue;
        let id = null; for (let q = o; q && !id; q = q.parent) id = q.userData?.entityId;
        const e = id && app.store.entity(id);
        owner.set(pr, e ? (e.kind === 'prop' ? e.primitive : e.kind) : (o.name || o.type));
      }
    });
    const src = {}; for (const v of owner.values()) src[v] = (src[v] || 0) + 1;
    const top = Object.entries(ck).sort((a, b) => b[1] - a[1]).slice(0, 25);
    return { before, after: progs.length, sources: Object.entries(src).sort((a, b) => b[1] - a[1]).slice(0, 60), byName: Object.entries(byName).sort((a, b) => b[1] - a[1]).slice(0, 20), materials: mats.size, top, createMs: g.createMs, worstFrame: g.worstFrame };`, 900000)).r;
  return { out, pass: true, errors: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
