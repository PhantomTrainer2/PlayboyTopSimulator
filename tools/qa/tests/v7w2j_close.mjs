// TEMPORARIO (W2j): close de estetoscopio (medico), touca (cirurgiao) e curativo (paciente) na cena.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const r = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('hospital', { size: 'medium', seed: 4, style: 'modern' });
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000); await f.frames(90);
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.npc && e.level === 0);
    const pick = role => toks.find(e => e.npc.role === role && e.pose !== 'lie' && e.pose !== 'sit');
    const out = {};
    for (const [key, role] of [['doctor', 'doctor'], ['surgeon', 'surgeon'], ['patient', 'patient']]) {
      const e = pick(role) || toks.find(x => x.npc.role === role);
      if (!e) { out[key] = null; continue; }
      const v = window.vtt.scenes.view(e.id);
      const p = v.mesh.getWorldPosition(v.mesh.position.clone()).toArray();
      out[key] = { id: e.id, name: e.name, pos: e.position, head: p };
      const fx = Math.sin(e.facing || 0), fz = Math.cos(e.facing || 0);
      // close na cabeca/peito, de frente para o token (dist 1.1 m, altura de 1.5 m)
      const h = e.size?.[1] || 1.7;
      const cy = e.position[1] + h * 0.7;
      f.cam(e.position[0] + fx * 1.1, cy, e.position[2] + fz * 1.1, e.position[0], cy - 0.1, e.position[2]);
      await f.frames(40);
      out[key].shot = key;
    }
    return out;
  `, 300000);
  for (const k of ['doctor', 'surgeon', 'patient']) {
    if (!r.r?.[k]) continue;
    await mainEval(page, `const f = window.__f; await f.frames(5); return true;`, 20000);
    await page.screenshot({ path: `${outDir}/close_${k}.png` });
  }
  return { info: r.r, errs: msgs.filter(m => /pageerror/i.test(m)).slice(0, 4) };
};
