// Linha de base do pacote S: como a água aparece hoje (gerador com mar/ilha; lago de lado na horizontal).
import { joinAsGM } from '../lib.mjs';
import { ev, setup, shot, genWithWater, errorsOf } from './v5s_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = {};
  const kind = process.env.W || 'island';
  out.gen = kind === 'none' ? { bounds: { minX: -40, minZ: -40, size: 80 } } : await genWithWater(page, 'village', kind, 7);
  if (process.env.WAIT) await new Promise(r => setTimeout(r, Number(process.env.WAIT)));
  const b = out.gen.bounds || { minX: -40, minZ: -40, size: 80 };
  const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
  await shot(page, `${outDir}/base-${kind}-top.png`, [cx + 1, b.size * 1.6, cz + 1], [cx, 0, cz], 3000);
  await shot(page, `${outDir}/base-${kind}-side.png`, [cx + b.size * 0.75, 3, cz + b.size * 0.2], [cx, 0, cz], 2000);
  out.waters = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'water').map(e => ({ name: e.name, pos: e.position, size: e.size, island: e.island, depth: e.depth, infinite: e.infinite }));`);
  // lago do menu do mestre, longe do mapa, visto de lado
  await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const P = app.water.presets.find(p => p.id === 'lago').ch;
    await st.createEntity(createEntity('water', { ...P, name: 'Lago QA', position: [${cx + b.size + 60}, 0.15, ${cz}], size: [16, 12] }));
    await st.createEntity(createEntity('water', { name: 'Água QA', position: [${cx + b.size + 60}, 0.15, ${cz + 20}], size: [10, 8] }));
    await new Promise(r => setTimeout(r, 2500)); return 1;`);
  const lx = cx + b.size + 60; // (só faz sentido com W=none ou sea)
  await shot(page, `${outDir}/base-lake-side.png`, [lx + 14, 0.6, cz + 4], [lx, 0.2, cz], 2500);
  await shot(page, `${outDir}/base-flat-side.png`, [lx + 10, 0.5, cz + 24], [lx, 0.2, cz + 20], 2500);
  await shot(page, `${outDir}/base-lake-above.png`, [lx + 8, 6, cz + 8], [lx, 0, cz], 2500);
  out.errors = errorsOf(msgs);
  out.pass = !out.errors.length;
  return out;
};
