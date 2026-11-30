// W4 (cyber, item 2): print bem de perto dos moradores nas janelas (cyberpunk médio, semente 1), com e sem bloom.
import { look, shot, sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
export default async ({ page, base, outDir }) => {
  await setup(page, base, 'cyberpunk', { size: 'medium', seed: 1 });
  await sleep(6000);
  await look(page, [27.5, 0, 12], { yaw: 180, dist: 10, height: 1.7, aim: 8, wait: 2500 });
  const figs = await ev(page, `const g = window.vtt.engine.scene.getObjectByName('moradores-cyber'); const T = await import('three'); return g ? g.children.map(c => { const p = c.getWorldPosition(new T.Vector3()); return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +c.rotation.y.toFixed(2)]; }) : [];`, 30000);
  const r = { figs, shots: {} };
  const f = figs.sort((a, b) => a[1] - b[1])[0];
  if (f) {
    const yaw = f[3] * 180 / Math.PI;
    for (const d of [3, 5]) { await look(page, [f[0], f[1], f[2]], { yaw, dist: d, height: 0.4, aim: 0.4, wait: 1800 }); r.shots['d' + d] = await shot(page, `${outDir}/probe_res_d${d}.png`); }
    await ev(page, `const a = window.vtt; a.engine.postfx?.bloomPass && (a.engine.postfx.bloomPass.enabled = false); return 1;`, 10000);
    await look(page, [f[0], f[1], f[2]], { yaw, dist: 4, height: 0.4, aim: 0.4, wait: 1800 }); r.shots.nobloom = await shot(page, `${outDir}/probe_res_nobloom.png`);
  }
  return r;
};
