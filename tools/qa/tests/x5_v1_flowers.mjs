// V8 (V1) — flores de perto: uma câmera baixa ao lado de uma instância de cada arquétipo (cup, spike, bouquet, small, jp).
import { joinAsGM } from '../lib.mjs';
import { ev, setup, genMap, routeOrigV1 } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await routeOrigV1(page);
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = { MAP: process.env.MAP || 'village' };
  out.gen = await genMap(page, out.MAP, +(process.env.SEED || 7));
  out.wait = await settleWarm(page, 60000);
  const D = +(process.env.DIST || 1.3), H = +(process.env.HGT || 0.7);
  const want = (process.env.LAYERS || 'cup,spike,bouquet,small,jp,tall,reed').split(',');
  out.shots = {};
  for (const name of want) {
    const pt = await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; const L = tv.flora.layers.find(l => l.name === '${name}'); if (!L || !L.hwm) return null; const A = L.off.array, n = L.hwm * 32; const cx = tv.flora.cx ?? 0; let best = null, bd = 1e9; const c = window.vtt.engine.camera.position; for (let i = 0; i < n; i++) { const x = A[i * 4], z = A[i * 4 + 1], w = A[i * 4 + 3]; if (!w) continue; const d = Math.hypot(x - c.x, z - c.z); if (d > 6 && d < bd) { bd = d; best = [x, z]; } } return best ? { x: best[0], z: best[1], y: tv.surfaceHeightAt(best[0], best[1]) } : null;`);
    out.shots[name] = pt;
    if (!pt) continue;
    await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); const c = app.engine.camera; c.position.set(${pt.x + D}, ${pt.y + H}, ${pt.z + D}); app.cameras.controls.target.set(${pt.x}, ${pt.y + 0.25}, ${pt.z}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 2500)); return 1;`, 30000);
    await page.screenshot({ path: `${outDir}/fl-${name}.png` });
  }
  out.stats = await ev(page, `return window.vtt.scenes.viewsOf('terrain')[0].stats().flora;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return out;
};
