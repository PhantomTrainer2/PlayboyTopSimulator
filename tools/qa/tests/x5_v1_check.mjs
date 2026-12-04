// V8 (V1) — verificações: máscaras (nada de grama em estrada/piso/água), contagem de desenhos da flora, bioma, partículas, grade.
// MAP=village|japan-feudal|forest, Q=alta. Prints: chk-*.png
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup, genMap, routeOrigV1 } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await routeOrigV1(page); await joinAsGM(page, base);
  const Q = process.env.Q || 'alta', MAP = process.env.MAP || 'village';
  await setup(page, { Q });
  const out = { MAP, Q };
  out.gen = await genMap(page, MAP, +(process.env.SEED || 7)); out.wait = await settleWarm(page, 60000);
  const c = out.gen.bounds ? [out.gen.bounds.minX + out.gen.bounds.size / 2, out.gen.bounds.minZ + out.gen.bounds.size / 2] : [0, 0];
  // câmera no centro, a 14 m de altura (raio de flora cheio em volta)
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); const cm = app.engine.camera; cm.position.set(${c[0] + 0.1}, 14, ${c[1] + 18}); app.cameras.controls.target.set(${c[0]}, 0, ${c[1]}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 6000)); return 1;`, 30000);
  out.masks = await ev(page, `
    const tv = window.vtt.scenes.viewsOf('terrain')[0], fl = tv.flora; const r = {}; let total = 0, bad = { ng: 0, splat: 0, water: 0 };
    const ex = [];
    for (const L of fl.layers) {
      if (L.name === 'jp') continue;
      const A = L.off.array; let n = 0, b = { ng: 0, splat: 0, water: 0 };
      for (let i = 0; i < L.hwm * 32; i++) {
        const x = A[i * 4]; if (!(x < 1e6)) continue; const z = A[i * 4 + 1]; n++;
        if (tv._ng?.some(q => fl._ngHit(q, x, z))) b.ng++;
        if (L.name !== 'reed' && tv._layerWeightAt(x, z, 0) < 0.02) b.splat++;
        const lv = fl._waterLevel(x, z); const gy = tv.surfaceHeightAt(x, z); if (lv !== null && gy !== null && lv - gy > 0.05 && L.name !== 'reed' && L.name !== 'tall') { b.water++; if (ex.length < 4) ex.push([L.name, +x.toFixed(1), +z.toFixed(1), +gy.toFixed(2), +lv.toFixed(2)]); }
      }
      r[L.name] = { n, ...b }; total += n; bad.ng += b.ng; bad.splat += b.splat; bad.water += b.water;
    }
    return { total, bad, r, ex, ng: tv._ng?.length || 0 };`);
  out.calls = await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; const R = window.vtt.engine.renderer; let vis = 0; for (const L of tv.flora.layers) if (L.mesh.visible) vis++; return { meshesVisible: vis, biome: tv.flora.biomeId, stats: tv.flora.stats() };`);
  await page.screenshot({ path: `${outDir}/chk-top.png` });
  // grade: mouse sobre o mapa → foco do cursor
  await page.mouse.move(500, 450); await sleep(1200); await page.mouse.move(520, 460); await sleep(800);
  out.grid = await ev(page, `const sg = window.vtt.smartGrid; return { enabled: sg.enabled, base: +sg.base.toFixed(3), boost: sg.boost, focus: sg.focus.map(f => [+f.x.toFixed(1), +f.z.toFixed(1), +f.r.toFixed(1)]) };`);
  await page.screenshot({ path: `${outDir}/chk-grid.png` });
  out.fx = await ev(page, `return { fx: window.vtt.floraFx, particles: window.vtt.nature?.particles?.active, sets: Object.fromEntries(Object.entries(window.vtt.nature.particles.sets).map(([k, s]) => [k, s.n])) };`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return out;
};
