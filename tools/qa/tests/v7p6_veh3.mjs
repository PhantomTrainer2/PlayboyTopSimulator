// V7-P6: quanto custaria esconder as malhas miúdas (maior dimensão < LIM m, opacas, sem emissão) dos carros
// estacionados na cena: chamadas de desenho antes/depois na visão geral e na rua.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const LIM = +(process.env.LIM || 0.25);
  const g = await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('city', { size: 'medium', seed: 3, night: false }); const b = g.map.scene.bounds; return { minX: b.minX, minZ: b.minZ, size: b.size };`, 600000);
  const b = g.r; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
  const car = await mainEval(page, `const v = [...window.vtt.scenes.views.values()].find(v => /^veh:/.test(v.e?.primitive || '') && v.root.parent); return v ? { x: v.e.position[0], z: v.e.position[2] } : null;`);
  const cams = { overview: [cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz] };
  if (car.r) cams.street = [car.r.x + 4, 2.2, car.r.z + 5, car.r.x, 0.6, car.r.z];
  const out = {};
  for (const [name, c] of Object.entries(cams)) {
    await mainEval(page, `const t = window.__t; t.cam(${c.map(x => +x.toFixed(2)).join(',')}); await t.sleep(3500); return 1;`, 60000);
    out[name] = (await mainEval(page, `const app = window.vtt, sm = app.scenes, R = app.engine.renderer, P = app.engine.postfx;
      const calls = async () => { const tot = []; R.info.autoReset = false; const o0 = P.render; P.render = function (...a) { R.info.reset(); try { return o0.apply(this, a); } finally { tot.push(R.info.render.calls); } }; for (let k = 0; k < 500 && tot.length < 30; k++) await new Promise(r => requestAnimationFrame(r)); P.render = o0; R.info.autoReset = true; tot.sort((x, y) => x - y); return tot[tot.length >> 1]; };
      const cars = [...sm.views.values()].filter(v => /^veh:/.test(v.e?.primitive || '') && v.root.parent);
      const base = await calls();
      const hid = []; const big = new (app.engine.THREE_Box3 || Object)();
      for (const v of cars) v.root.traverse(o => { if (!o.isMesh || !o.visible || o.isInstancedMesh) return; const m = o.material; if (Array.isArray(m) || !m || m.transparent || m.emissiveIntensity > 0 || m.map) return; const bb = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox); const s = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z); if (s < ${LIM}) { hid.push(o); o.visible = false; } });
      const after = await calls();
      for (const o of hid) o.visible = true;
      const cnt = await calls();
      return { cars: cars.length, hiddenTiny: hid.length, callsBase: base, callsTinyHidden: after, callsRestored: cnt, saved: base - after };`, 600000)).r;
  }
  return out;
};
