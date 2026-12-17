// V9 (1.1a) — inspeção de uma pose: lista paredes/pisos perdidos com nível/distância e tira a mesma foto com o cityLod ligado e desligado.
// Env: MAP=mall SIZE=medium SEED=1 PRESET=alta POSES='[["nome",x,y,z,yaw,pitch],…]'  (câmera livre)
import path from 'node:path';
import { ev, openMap, serveProto } from './y9_walls_lib.mjs';
export default async ({ page, base, outDir }) => {
  const MAP = process.env.MAP || 'mall', POSES = JSON.parse(process.env.POSES || '[["a",0,1.6,0,0,0]]'), out = {};
  await serveProto(page);
  out.open = await openMap(page, base, MAP, { size: process.env.SIZE || 'medium', seed: Number(process.env.SEED || 1), preset: process.env.PRESET || 'alta', extra: /hospital|mall/.test(MAP) ? { style: 'modern' } : {} });
  for (const [n, x, y, z, yaw, pitch = -0.05] of POSES) {
    await ev(page, `const Y = window.__y; Y.free(${x}, ${y}, ${z}, ${yaw}, ${pitch}); await Y.settle(4); return 1;`);
    await page.waitForTimeout(900);
    out[n] = await ev(page, `const Y = window.__y, r = Y.measure(), st = window.vtt.store, cp = window.vtt.engine.camera.position;
      return { cam: cp.toArray(), tot: r.tot, stats: window.vtt.cityLod.stats, rows: r.rows.sort((a, b) => b.lost - a.lost).slice(0, 14).map(q => { const e = st.scene.entities[q.id]; return { ...q, level: e.level, bottom: e.bottom, a: e.a, b: e.b, pos: e.position, params: e.params && { w: e.params.w, d: e.params.d } }; }) };`);
    await page.screenshot({ path: path.join(outDir, `dbg_${MAP}_${n}_lod.png`) });
    await ev(page, `window.vtt.cityLod.set({ on: false }); await window.__y.settle(4); return 1;`); await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(outDir, `dbg_${MAP}_${n}_sem.png`) });
    await ev(page, `window.vtt.cityLod.set({ on: true }); await window.__y.settle(4); return 1;`);
  }
  return out;
};
