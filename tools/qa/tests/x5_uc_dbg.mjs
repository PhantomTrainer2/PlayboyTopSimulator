// V8 (U-C) — depuração: lista malhas altas (y > 3.6) de um estabelecimento e a entidade/primitiva a que pertencem.
import { boot, gen, ev } from './x5_uc_lib.mjs';
export default async ({ page, base }) => {
  await boot(page, base, 'high');
  const kind = process.env.KIND || 'cybergarage';
  const r = await gen(page, kind, { size: 'medium', seed: 3, night: false, style: 'modern', ...(kind === 'cybergarage' ? { layout: 'cyber' } : {}) });
  const out = { n: r.n, box: r.box };
  out.high = await ev(page, `
    const app = window.vtt, T = window.__THREE, scene = app.engine.scene, res = [];
    const bb = new T.Box3();
    scene.traverse(o => {
      if (!o.isMesh || !o.visible) return;
      bb.setFromObject(o);
      if (bb.max.y > 3.8 && (bb.max.y - bb.min.y > 1.5 || bb.max.x - bb.min.x > 3)) {
        let p = o, id = null, prim = null; while (p && !id) { if (p.userData?.entityId) { id = p.userData.entityId; } p = p.parent; }
        const e = id ? app.store.scene.entities[id] : null;
        res.push({ id, prim: e?.primitive || e?.kind, name: e?.name, ymax: +bb.max.y.toFixed(1), ymin: +bb.min.y.toFixed(1), x: [+bb.min.x.toFixed(1), +bb.max.x.toFixed(1)], z: [+bb.min.z.toFixed(1), +bb.max.z.toFixed(1)], mat: o.material?.type });
      }
    });
    return res.slice(0, 40);`);
  out.pass = true;
  return out;
};
