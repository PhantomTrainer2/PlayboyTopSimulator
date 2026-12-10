// V6 (A, item 4) — grama não nasce dentro de água de nenhum tipo: vila com MAR (o terreno entra no mar), água rasa
// (sem fundo), lago fundo, pântano, piscina, poça do mestre e um gramado animado (grass-patch) metade dentro de
// uma água rasa. Conta as lâminas do terreno que ficam dentro d'água (chão abaixo do nível) com a máscara nova e
// sem ela (A/B na mesma cena), e o custo (triângulos/GPU). Prints: v6a-grass-*.png.
import { joinAsGM } from '../lib.mjs';
import { ev, setup, shot, sleep, genWithWater, measureGpu, errorsOf } from './v5s_lib.mjs';

const COUNT = `
  const app = window.vtt, W = app.water.world;
  const { waterInfo } = await import('/js/engine/water.js');
  let total = 0, wet = 0, byKind = {};
  // V8: a grama vive nas camadas globais do anel (tv.flora.layers[].off, 4 floats por instância), não mais em tv.gch[].mesh
  for (const tv of app.scenes.viewsOf('terrain')) for (const L of tv.flora?.layers || []) {
    const off = L.off.array, n = L.geo.instanceCount;
    for (let i = 0; i < n; i++) {
      const x = off[i * 4], z = off[i * 4 + 1];
      if (x > 1e6) continue;
      total++;
      const y = tv.surfaceHeightAt(x, z) ?? 0;
      for (const e of W.waters) { const q = waterInfo(e, x, z); if (q && y < q.level) { wet++; byKind[e.name] = (byKind[e.name] || 0) + 1; break; } }
    }
  }
  // gramado animado: lâminas ativas dentro d'água
  let patch = null;
  for (const v of app.scenes.viewsOf('prop')) if (v.e.primitive === 'grass-patch' && v.content) {
    let m = null; v.content.traverse(o => { if (o.isMesh && o.geometry.getAttribute('aOffset') && !o.userData.flower && !m) m = o; });
    if (!m) continue;
    const g = m.geometry, off = g.getAttribute('aOffset').array, n = g.instanceCount, mw = m.matrixWorld.elements;
    let inW = 0;
    for (let i = 0; i < n; i++) { const x = mw[0] * off[i * 2] + mw[8] * off[i * 2 + 1] + mw[12], z = mw[2] * off[i * 2] + mw[10] * off[i * 2 + 1] + mw[14]; for (const e of W.waters) { const q = waterInfo(e, x, z); if (q && mw[13] < q.level) { inW++; break; } } }
    patch = { n, inW };
  }
  return { total, wet, byKind, patch };`;

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = {};
  out.gen = await genWithWater(page, 'village', 'sea', 7);
  // águas extras em cima do terreno (longe das casas): rasa, lago fundo, pântano, piscina, poça e um gramado animado
  out.extra = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const P = id => { const c = { ...app.water.presets.find(p => p.id === id).ch }; for (const k of Object.keys(c)) if (c[k] === null) delete c[k]; return c; };
    const t = Object.values(st.scene.entities).find(e => e.kind === 'terrain');
    const ents = [
      createEntity('water', { ...P('poca'), name: 'Rasa QA', position: [-40, 0.12, -40], size: [10, 8] }),
      createEntity('water', { ...P('lago'), name: 'Lago QA', position: [-40, 0.15, 40], size: [14, 10] }),
      createEntity('water', { ...P('pantano'), name: 'Pântano QA', position: [-25, 0.12, 52], size: [10, 8] }),
      createEntity('water', { ...P('piscina'), name: 'Piscina QA', position: [-52, 0.15, 20], size: [8, 4] }),
      createEntity('prop', { name: 'Gramado QA', primitive: 'grass-patch', position: [-40, 0, -46], params: { w: 8, d: 8, density: 40, height: 0.45, seed: 3 }, collider: 'none' }),
    ];
    await st.createEntities(ents);
    await st.createEntities(primitiveEntities('water:puddle', [-30, 0, -30], { data: { params: { radius: 1.6, seed: 4 } } }));
    await new Promise(r => setTimeout(r, 6000));
    return { terrain: t ? [t.size, t.position] : null };`, 120000);
  const cam = async (pos, tgt) => ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 300)); return 1;`);
  // varre a câmera pelo mapa para ativar os blocos de grama (raio de ~60 m)
  const sweep = async () => { for (const [x, z] of [[-40, -40], [-40, 40], [0, 0], [40, -40], [40, 40], [0, -50], [0, 50]]) { await cam([x + 6, 8, z + 6], [x, 0, z]); await sleep(1500); } };
  await sweep();
  out.after = await ev(page, COUNT, 120000);
  // pontos de vista para os prints e a medida
  const b = out.gen.bounds, cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
  const coast = await ev(page, `
    const W = window.vtt.water.world; const e = W.waters.find(w => w.infinite);
    const { waterInfo } = await import('/js/engine/water.js');
    // ponto da costa do MAR mais perto do centro do terreno (raio a raio)
    let best = null;
    for (let a = 0; a < 64; a++) { const dx = Math.cos(a / 64 * 6.283), dz = Math.sin(a / 64 * 6.283); for (let r = 2; r < 120; r += 1) { const x = dx * r, z = dz * r; if (waterInfo(e, x, z)) { if (!best || r < best.r) best = { r, x, z, dx, dz }; break; } } }
    return best;`);
  out.coast = coast;
  const shotCoast = async (file) => { await cam([coast.x - coast.dx * 6 - coast.dz * 3, 1.6, coast.z - coast.dz * 6 + coast.dx * 3], [coast.x + coast.dx * 6, 0.2, coast.z + coast.dz * 6]); await sleep(1500); await page.screenshot({ path: `${outDir}/${file}` }); };
  await shotCoast('v6a-grass-coast-after.png');
  await cam([coast.x + coast.dx * 12, 30, coast.z + coast.dz * 12 + 0.1], [coast.x + coast.dx * 12, 0, coast.z + coast.dz * 12]); await sleep(1500);
  await page.screenshot({ path: `${outDir}/v6a-grass-sea-top-after.png` });
  await cam([-40 + 7, 3, -40 + 9], [-40, 0, -42]); await sleep(1500);
  await page.screenshot({ path: `${outDir}/v6a-grass-shallow-after.png` });
  await cam([coast.x - coast.dx * 25, 14, coast.z - coast.dz * 25], [coast.x + coast.dx * 10, 0, coast.z + coast.dz * 10]); await sleep(1200);
  out.gpuAfter = await measureGpu(page, 3000);
  // A/B: sem a máscara (como antes) — mesmos blocos refeitos
  await ev(page, `const { COVER_CPU } = await import('/js/engine/waterHoles.js'); window.__cov = COVER_CPU.data; COVER_CPU.data = null; COVER_CPU.version++; for (const tv of window.vtt.scenes.viewsOf('terrain')) tv._markChunksXZ(-1e4, -1e4, 1e4, 1e4); return 1;`);
  await sweep();
  out.before = await ev(page, COUNT, 120000);
  await shotCoast('v6a-grass-coast-before.png');
  await cam([coast.x + coast.dx * 12, 30, coast.z + coast.dz * 12 + 0.1], [coast.x + coast.dx * 12, 0, coast.z + coast.dz * 12]); await sleep(1500);
  await page.screenshot({ path: `${outDir}/v6a-grass-sea-top-before.png` });
  await cam([-40 + 7, 3, -40 + 9], [-40, 0, -42]); await sleep(1500);
  await page.screenshot({ path: `${outDir}/v6a-grass-shallow-before.png` });
  await cam([coast.x - coast.dx * 25, 14, coast.z - coast.dz * 25], [coast.x + coast.dx * 10, 0, coast.z + coast.dz * 10]); await sleep(1200);
  out.gpuBefore = await measureGpu(page, 3000);
  // volta a máscara
  await ev(page, `const { COVER_CPU } = await import('/js/engine/waterHoles.js'); COVER_CPU.data = window.__cov; COVER_CPU.version++; for (const tv of window.vtt.scenes.viewsOf('terrain')) tv._markChunksXZ(-1e4, -1e4, 1e4, 1e4); return 1;`);
  out.errors = errorsOf(msgs);
  // V8: o anel de flora só nasce onde a camada de grama pinta o chão (o fundo do mar/água rasa já não tem splat de grama), então sem a máscara o terreno
  // pode ter 0 lâminas molhadas; o A/B que prova que a máscara importa fica no gramado animado (before.patch.inW > 0) ou no terreno
  out.pass = out.after.total > 1000 && out.after.wet === 0 && (out.before.wet > 0 || (out.before.patch?.inW || 0) > 0) && (!out.after.patch || out.after.patch.inW === 0) && !out.errors.length;
  return out;
};
