// V8 (V1) — prop 'flowerfield': com terreno vira campo do anel (sem malha própria); sem terreno assa 1 malha. Prints: ff-*.png
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup, genMap, routeOrigV1 } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await routeOrigV1(page); await joinAsGM(page, base); await setup(page, { Q: 'alta' });
  const out = {}; out.gen = await genMap(page, 'village', 7); out.wait = await settleWarm(page, 60000);
  out.baked = await ev(page, `const M = await import('/js/build/flowerField.js'); const g = M.buildFlowerFieldGeometry({ shape: 'rect', w: 8, d: 8, density: 3, palette: 'mix', seed: 5 }, [0, 0, 0], 0); return { verts: g.attributes.position.count, idx: g.index.count, tris: g.index.count / 3 };`);
  out.create = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const ent = createEntity('prop', { name: 'Campo teste', primitive: 'flowerfield', params: { shape: 'round', w: 10, d: 10, density: 6, palette: 'azul', seed: 11 }, position: [-40, 0, 40], collider: 'none', castShadow: false, receiveShadow: true, surface: 'grass', noCompanions: true });
    await st.createEntity(ent); await new Promise(r => setTimeout(r, 4000));
    const tv = app.scenes.viewsOf('terrain')[0]; return { fields: tv.flora.fields.size, viaRing: [...tv.flora.fields.values()].map(f => [f.x, f.z, f.w, f.palette]), meshes: tv.flora.stats().drawCalls };`, 60000);
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); const c = app.engine.camera; c.position.set(-40, 11, 52); app.cameras.controls.target.set(-40, 0, 40); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 5000)); return 1;`, 30000);
  await page.screenshot({ path: `${outDir}/ff-top.png` });
  out.inField = await ev(page, `const fl = window.vtt.scenes.viewsOf('terrain')[0].flora; const r = {}; for (const L of fl.layers) { if (!['cup','spike','bouquet','small'].includes(L.name)) continue; const A = L.off.array; let n = 0; for (let i = 0; i < L.hwm * 32; i++) { const x = A[i * 4]; if (!(x < 1e6)) continue; if (Math.hypot(x + 40, A[i * 4 + 1] - 40) <= 5) n++; } r[L.name] = n; } return r;`);
  out.stats = await ev(page, `return window.vtt.scenes.viewsOf('terrain')[0].flora.stats().perLayer;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return out;
};
