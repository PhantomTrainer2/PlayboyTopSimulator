// W4: o que a view desenha para 'pack:cyber-tower' e 'pack:cyber-facade' numa cidade cyberpunk média (semente 1).
// node run.mjs http://localhost:3881 tests/w4_cyber_orfas_view.mjs out/w4_cyorf
import { F_HELPERS } from './v5f_lib.mjs';
import { mainEval, joinAsGM } from '../lib.mjs';

export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS);
  const r = await mainEval(page, `
    const f = window.__f, st = f.app.store;
    await f.clear();
    await f.gen('cyberpunk', { size: 'medium', seed: 1 });
    await f.sleep(9000);
    const E = Object.values(st.scene.entities);
    const out = {};
    for (const prim of ['pack:cyber-tower', 'pack:cyber-facade']) {
      const list = E.filter(e => e.primitive === prim);
      const info = list.slice(0, 3).map(e => {
        const v = f.app.scenes.view ? f.app.scenes.view(e.id) : null;
        let meshes = 0, size = null;
        const root = v && (v.root || v.object);
        if (root) { root.traverse(o => { if (o.isMesh) meshes++; }); }
        return { name: e.name, hasView: !!v, meshes, h: e.params && e.params.h };
      });
      out[prim] = { n: list.length, sample: info };
    }
    const t = E.find(e => e.primitive === 'pack:cyber-tower');
    if (t) f.cam(t.position[0] + 40, 35, t.position[2] + 40, t.position[0], 20, t.position[2]);
    await f.frames(30);
    return out;`, 300000);
  await page.screenshot({ path: outDir + '/w4_cyorf_torre.png' });
  if (!r.ok) throw new Error(r.e);
  return { ...r.r, pass: true };
};
