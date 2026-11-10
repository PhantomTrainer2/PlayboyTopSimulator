// V7-P6: parcela das chamadas de desenho dos veículos em 3 câmeras (topo, visão geral, rua perto de um carro).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  const g = await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false }); const b = g.map.scene.bounds; return { minX: b.minX, minZ: b.minZ, size: b.size };`, 600000);
  const b = g.r;
  const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
  const out = {};
  const cams = {
    top: [cx, b.size * 0.9, cz + 1, cx, 0, cz],
    overview: [cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz],
  };
  for (const [name, c] of Object.entries(cams)) out[name] = await measure(page, c);
  // rua: perto do primeiro carro dentro da cena
  const car = await mainEval(page, `const v = [...window.vtt.scenes.views.values()].find(v => /^veh:/.test(v.e?.primitive || '') && v.root.parent); return v ? { x: v.e.position[0], z: v.e.position[2] } : null;`);
  if (car.r) out.street = await measure(page, [car.r.x + 4, 2.2, car.r.z + 5, car.r.x, 0.6, car.r.z]);
  return out;
};
async function measure(page, c) {
  await mainEval(page, `const t = window.__t; t.cam(${c.map(x => +x.toFixed(2)).join(',')}); await t.sleep(3500); return 1;`, 60000);
  return (await mainEval(page, `const app = window.vtt, sm = app.scenes, R = app.engine.renderer, P = app.engine.postfx;
    const calls = async () => { const tot = []; R.info.autoReset = false; const o0 = P.render; P.render = function (...a) { R.info.reset(); try { return o0.apply(this, a); } finally { tot.push(R.info.render.calls); } }; for (let k = 0; k < 500 && tot.length < 30; k++) await new Promise(r => requestAnimationFrame(r)); P.render = o0; R.info.autoReset = true; tot.sort((x, y) => x - y); return tot[tot.length >> 1]; };
    const cars = [...sm.views.values()].filter(v => /^veh:/.test(v.e?.primitive || ''));
    let meshesIn = 0; for (const v of cars) if (v.root.parent) v.root.traverse(o => { if (o.isMesh && o.visible) meshesIn++; });
    const shown = await calls();
    const hid = []; for (const v of cars) if (v.root.parent && v.root.visible) { hid.push(v); v.root.visible = false; }
    const none = await calls();
    for (const v of hid) v.root.visible = true;
    return { shown, carsHidden: none, carsDrawCalls: shown - none, carsInScene: cars.filter(v => v.root.parent).length, carsTotal: cars.length, meshesInScene: meshesIn };`, 600000)).r;
}
