// V8 (V2) — custo de GPU do terreno DENTRO da mesma página (a carga da máquina se cancela): normal / sem flora / sem terreno / normal de novo.
// MAP=city|forest|village. ORIG=1 = código de antes do pacote. SWEEP=1 (só no novo): varre os 4 presets do chão (uTerrQ) e mede programas e GPU.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup, genMap, cam, measureGpu, routeOrigV2, PROGS_JS } from './x5_v2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const orig = await routeOrigV2(page);
  await joinAsGM(page, base);
  const MAP = process.env.MAP || 'city';
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = { MAP, orig };
  out.gen = await genMap(page, MAP, 7);
  out.wait = await settleWarm(page, 60000);
  await sleep(2000);
  out.progs0 = (await ev(page, PROGS_JS)).progs;
  const c = out.gen.bounds ? [out.gen.bounds.minX + out.gen.bounds.size / 2, out.gen.bounds.minZ + out.gen.bounds.size / 2] : [0, 0];
  const views = { top: [[c[0] + 0.1, 60, c[1] + 0.1], [c[0], 0, c[1]]], mid: [[c[0] - 30, 12, c[1] + 30], [c[0], 0, c[1]]] };
  out.v = {};
  for (const [name, [pos, tgt]] of Object.entries(views)) {
    await cam(page, pos, tgt, 2500);
    out.v[name] = {};
    const seq = [['a1', ''], ['noFlora', `tv.floraGroup && (tv.floraGroup.visible = false);`], ['noTerrain', `tv.root.visible = false;`], ['a2', '']];
    for (const [label, s1] of seq) {
      await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; ${s1} await new Promise(r => setTimeout(r, 600)); return 1;`);
      const g = await measureGpu(page, 3500);
      out.v[name][label] = { gpuMs: g.gpuMs, p90: g.gpuP90, frame: g.frameP50 };
      await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; if (tv.floraGroup) tv.floraGroup.visible = true; tv.root.visible = true; return 1;`);
    }
  }
  if (process.env.SWEEP === '1' && !process.env.ORIG) {
    out.sweep = {};
    for (const p of ['baixa', 'media', 'alta', 'ultra', 'alta']) {
      await ev(page, `window.vtt.engine.settings.preset = ${JSON.stringify(p)}; await new Promise(r => setTimeout(r, 1200)); return 1;`);
      const g = await measureGpu(page, 3500);
      out.sweep[p + (out.sweep[p] ? '2' : '')] = { gpuMs: g.gpuMs, p90: g.gpuP90, frame: g.frameP50, progs: (await ev(page, PROGS_JS)).progs, newProgs: g.newProgs };
    }
    await page.screenshot({ path: `${outDir}/gpu-${MAP}-sweep.png` });
  }
  out.progsEnd = (await ev(page, PROGS_JS)).progs;
  out.errors = msgs.filter(m => /pageerror|\[error\]|shader|GL|WebGL/i.test(m)).slice(0, 8);
  out.pass = !out.errors.length;
  return out;
};
