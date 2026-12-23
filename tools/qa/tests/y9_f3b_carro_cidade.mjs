// V9 (3.2f) — custo do modelo de longe numa cidade gerada: chaves distintas (tipo + params), ms por molde, triângulos e
// memória somados, e desenhos com × sem o modelo de longe na mesma câmera.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
    const g = await t.gen('city', { size: '${SIZE}', seed: ${SEED}, night: false }); const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz); await t.sleep(20000); return 1;`, 600000);
  const r = await mainEval(page, `
    const app = window.vtt, R = app.engine.renderer, P = app.engine.postfx, M = app.vehicles.manager;
    const F = await import('/js/vehicles/farRep.js');
    const cars = Object.values(app.store.scene.entities).filter(e => e.kind === 'prop' && /^veh:/.test(e.primitive || ''));
    const keys = new Map(); for (const e of cars) keys.set(F.farKey(e.primitive, e.params), e);
    const calls = async () => { const tot = [], was = R.info.autoReset, o0 = P.render; R.info.autoReset = false; P.render = function (...a) { R.info.reset(); try { return o0.apply(this, a); } finally { tot.push(R.info.render.calls); } }; for (let k = 0; k < 600 && tot.length < 30; k++) await new Promise(r => requestAnimationFrame(r)); P.render = o0; R.info.autoReset = was; tot.sort((x, y) => x - y); return tot[tot.length >> 1] ?? 0; };
    const comLonge = await calls();
    const farOn = cars.filter(e => M.rt.get(e.id)?.farOn).length;
    M._farCan = () => false; await new Promise(r => setTimeout(r, 1500));
    const semLonge = await calls();
    delete M._farCan; await new Promise(r => setTimeout(r, 1000));
    let tris = 0, bytes = 0; const ms = [];
    for (const e of keys.values()) {
      const t0 = performance.now(); const tpl = F.farTemplate(e.primitive, e.params); ms.push(performance.now() - t0);
      if (!tpl) continue;
      for (const g of [tpl.paint, tpl.rest, tpl.lampsOff, tpl.lampsOn]) if (g) { for (const a of Object.values(g.attributes)) bytes += a.array.byteLength; }
      for (const g of [tpl.paint, tpl.rest, tpl.lampsOff]) if (g) tris += g.attributes.position.count / 3;
      await new Promise(r => setTimeout(r, 30));
    }
    ms.sort((a, b) => a - b);
    return { veiculos: cars.length, chaves: keys.size, deLonge: farOn, desenhos: { comLonge, semLonge }, msPorMolde: { mediana: +(ms[ms.length >> 1] || 0).toFixed(1), max: +(ms[ms.length - 1] || 0).toFixed(1), soma: +ms.reduce((a, b) => a + b, 0).toFixed(0) }, triangulos: tris, MB: +(bytes / 1048576).toFixed(1), exemplos: [...keys.keys()].slice(0, 6) };`, 600000);
  await page.screenshot({ path: outDir + '/cidade.png' });
  return { ...(r.r || {}), scriptError: r.ok ? undefined : r.e, pass: !!r.ok };
};
