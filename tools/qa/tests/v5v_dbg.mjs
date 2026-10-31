// Diagnóstico do pick do modo criativo (pacote V).
import { joinAsGM, mainEval } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';
import { V_HELPERS } from './v5v_lib.mjs';

export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS + V_HELPERS + 'return 1;');
  const ev = async (code, t = 60000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  await ev(`await __f.clear(); await __f.gen('village', {}); await __f.sleep(4000); return 1;`, 180000);
  await page.keyboard.press('F4');
  await page.waitForTimeout(600);
  const out = {};
  for (const sel of [`e.kind === 'prop' && /crate|barrel|keg|hay/.test(e.primitive || '')`, `e.kind === 'prop' && e.primitive === 'tree'`, `e.kind === 'light' && !e.companionOf && e.position[1] > 1`]) {
    out[sel.slice(0, 40)] = await ev(`
      const e = Object.values(vtt.store.scene.entities).find(e => ${sel});
      __v.look(e); await __v.frames(10);
      const T3 = await import('three');
      const w = new T3.Vector3(...__v.aim(e)).project(vtt.engine.camera);
      const ndc = new T3.Vector2(w.x, w.y);
      const a = vtt.creative.pick(ndc), b = vtt.scenes.pick(ndc);
      const v = vtt.scenes.view(e.id);
      const pk = (v.pickables || []).map(o => ({ type: o.type, vis: o.visible, n: o.children?.length }));
      const s = vtt.creative.spheres.get(e.id);
      const rc = new T3.Raycaster(); rc.setFromCamera(ndc, vtt.engine.camera);
      const direct = rc.intersectObjects(v.pickables || [], true).map(h => h.object.type + ':' + h.distance.toFixed(1)).slice(0, 4);
      return { id: e.id, prim: e.primitive, mode: vtt.cameras.mode, ndc: [w.x.toFixed(2), w.y.toFixed(2), w.z.toFixed(3)], fast: a && (a.id + ' ' + a.entity.kind + ' ' + (a.entity.primitive || '')), full: b && (b.id + ' ' + b.entity.kind + ' ' + (b.entity.primitive || '')), pk, sphere: s ? { c: s.center.toArray().map(n => +n.toFixed(1)), r: Math.sqrt(s.r2).toFixed(1) } : null, direct, rootVis: v.root.visible, helpers: vtt.scenes.showHelpers };
    `);
    await page.screenshot({ path: outDir + '/dbg_' + Object.keys(out).length + '.png' });
  }
  return out;
};
