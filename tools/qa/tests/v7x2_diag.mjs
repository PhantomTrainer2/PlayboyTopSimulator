// V7-X2 diagnóstico do vão do motor: posição/limites da malha do motor e três ângulos com o capô aberto.
import { joinAsGM } from '../lib.mjs';
import { ev, look } from './v5d_lib.mjs';

export default async ({ page, base, outDir }) => {
  const out = {};
  await joinAsGM(page, base);
  const id = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('prop', { name: 'Diag', primitive: 'veh:sedan', position: [0, 0, 0], rotation: [0, 0, 0], interact: { type: 'vehicle', state: 'closed', hp: 100, maxHp: 100 } })]);
    const id = Object.values(st.scene.entities).find(e => e.name === 'Diag')?.id;
    for (let i = 0; i < 240 && !app.vehicles.manager.metaOf(id); i++) await new Promise(r => setTimeout(r, 250));
    await st.interact(id, 'hood'); await new Promise(r => setTimeout(r, 2600));
    return id;`, 180000);
  out.bay = await ev(page, `
    const app = window.vtt, mgr = app.vehicles.manager, rt = mgr.rt.get(${JSON.stringify(id)}), m = rt.engMesh, meta = mgr.metaOf(${JSON.stringify(id)});
    m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox;
    return { bay: meta.engineBay, min: b.min.toArray().map(v => +v.toFixed(3)), max: b.max.toArray().map(v => +v.toFixed(3)), hoodA: rt.hoodA, parent: m.parent?.name || null, pos: m.parent?.position?.toArray?.() };`, 30000);
  for (const [i, yaw] of [0, 90, 180].entries()) {
    await look(page, [0, 0.9, 1.3], { yaw, dist: 2.6, height: 1.6, wait: 1500 });
    await page.screenshot({ path: `${outDir}/v7x2-diag-${i}.png` });
  }
  out.pass = true;
  return out;
};
