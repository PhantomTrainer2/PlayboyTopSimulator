// V8 (U-B) — cidade média: desenhos/triângulos/GPU/programas. Rode UMA vez com ORIG=1 (arquivos de antes) e uma sem (novo); compare.
// Câmera de rua (3ª pessoa) e câmera aérea. Programas: contados depois do aquecimento; "novos em jogo" = programas criados ao girar a câmera depois do warm.
import { boot, ev, cam, sleep, progs } from './x5_ub_lib.mjs';
import { measureGpu } from './x5_v1_lib.mjs';
export default async ({ page, base }) => {
  await boot(page, base, process.env.Q || 'high');
  const seed = Number(process.env.SEED || 1);
  const g = await ev(page, `
    const G = await import('/js/engine/generators.js'); await import('/js/build/city.js'); const st = window.vtt.store;
    const m = G.generateMap('city', { size: 'medium', seed: ${seed}, style: 'modern' });
    const ents = structuredClone(m.entities);
    if (m.scene?.environment) await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 14, 'environment.skyPreset': m.scene.environment.skyPreset });
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
    const s = await __d2.settle(4000); const b = __d2.box(null);
    return { n: ents.length, pending: s.pending, box: b, rooftop: ents.filter(e => e.primitive === 'pack:bld-rooftop').length, fakeint: ents.filter(e => e.primitive === 'pack:bld-fakeint').length };`, 600000);
  const b = g.box, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const out = { gen: g };
  const views = { rua: [[cx, 2.4, cz + 30], [cx, 3, cz]], alto: [[cx + 40, 60, cz + 60], [cx, 0, cz]] };
  // aquece (dá a volta antes de medir) e mede
  for (const [k, v] of Object.entries(views)) { await cam(page, v[0], v[1], 2500); }
  out.progsWarm = await progs(page);
  for (const [k, v] of Object.entries(views)) { await cam(page, v[0], v[1], 2500); out[k] = await measureGpu(page, 4000); }
  // gira a câmera ao redor: programas novos depois do warm
  const p0 = await progs(page);
  for (const a of [0, 1.6, 3.2, 4.8]) await cam(page, [cx + Math.sin(a) * 40, 3, cz + Math.cos(a) * 40], [cx, 3, cz], 1500);
  out.newProgsInPlay = (await progs(page)) - p0;
  out.pass = true;
  return out;
};
