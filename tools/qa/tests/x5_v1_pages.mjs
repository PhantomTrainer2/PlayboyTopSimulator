import { joinAsGM } from '../lib.mjs';
import { ev, setup, genMap, routeOrigV1 } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await routeOrigV1(page); await joinAsGM(page, base); await setup(page, { Q: process.env.Q || 'alta' });
  const out = {}; out.gen = await genMap(page, process.env.MAP || 'village', 7); out.wait = await settleWarm(page, 60000);
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(0.1, 14, 18); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 7000)); return 1;`, 30000);
  out.pages = await ev(page, `const fl = window.vtt.scenes.viewsOf('terrain')[0].flora; const r = {}; for (const L of fl.layers) r[L.name] = { pages: L.pages, next: L.next, free: L.free.length, hwm: L.hwm }; return { r, overflow: fl.overflow, queue: fl.queue?.length, qi: fl.qi, cells: fl.cells.size };`);
  return out;
};
