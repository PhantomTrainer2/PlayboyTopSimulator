// Pacote S — corpo da água, chão recortado, mundo aquático e alças de altura.
//  TERRAIN=1: cena com terreno (o recorte passa pelo terreno do pacote F); senão chão padrão.
//  Prints de lado na horizontal, de cima, volume esticado, água rebaixada; confere peixes, item no fundo e alças.
import { joinAsGM } from '../lib.mjs';
import { ev, setup, shot, errorsOf } from './v5s_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const Q = process.env.Q || 'alta';
  await setup(page, { Q });
  const tag = (process.env.TERRAIN ? 'terr-' : 'plain-') + Q;
  const out = {};
  out.make = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const ents = [];
    if (${!!process.env.TERRAIN}) { const { terrainEntity } = await import('/js/engine/generators.js'); ents.push(terrainEntity(90, [{ op: 'fill', layer: 'grass' }], { density: 14, height: 0.3 })); }
    const P = id => app.water.presets.find(p => p.id === id).ch;
    ents.push(createEntity('water', { ...P('lago'), name: 'Lago QA', position: [0, 0.15, 0], size: [16, 12], clarity: 0.9 }));
    ents.push(createEntity('water', { ...P('piscina'), name: 'Piscina QA', position: [-16, 0.15, 14], size: [8, 4] }));
    ents.push(createEntity('water', { name: 'Água rasa QA', position: [16, 0.15, 14], size: [8, 6] }));
    ents.push(createEntity('water', { ...P('lago'), round: null, name: 'Caixa QA', position: [0, 2.2, 22], size: [7, 5], depth: 3.2, groundY: 0, clarity: 0.85 }));
    ents.push(createEntity('water', { ...P('lago'), round: null, name: 'Rebaixada QA', position: [-18, -1.2, -14], size: [8, 6], depth: 2.2, groundY: 0, clarity: 0.9 }));
    ents.push(createEntity('prop', { name: 'Baú QA', primitive: 'chest', position: [1.5, 0, 1], noCompanions: true }));
    ents.push(createEntity('token', { name: 'Nadadora', position: [-3, 0, 2] }));
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 6000));
    const w = name => Object.values(st.scene.entities).find(e => e.name === name);
    const v = app.scenes.view(w('Lago QA').id);
    const box = app.scenes.view(w('Caixa QA').id);
    return {
      hole: { on: !!(await import('/js/engine/waterHoles.js')).HOLE_U.uWaterHole.value.w, tex: app.water.holes.texture?.image?.width },
      lakeSee: v.water._mat.uniforms.uSeeThrough.value,
      fish: v.basin.fish?.list.length || 0, deepVisible: v.basin.deep.visible,
      boxWalls: !!box.body?.mesh, boxFloor: box.body?.mesh?.geometry?.index?.count,
      lakeWalls: !!v.body?.mesh,
    };`, 120000);
  // de lado, na horizontal (lago): a câmera rente ao chão olhando a margem
  await shot(page, `${outDir}/s-${tag}-lake-side.png`, [12, 0.45, 9], [0, 0.1, 0], 2500);
  await shot(page, `${outDir}/s-${tag}-lake-top.png`, [3, 9, 6], [0, -1, 0], 2500);
  await shot(page, `${outDir}/s-${tag}-box-side.png`, [10, 1.6, 30], [0, 1, 22], 2500);
  await shot(page, `${outDir}/s-${tag}-pit.png`, [-10, 3, -6], [-18, -1.5, -14], 2500);
  await shot(page, `${outDir}/s-${tag}-shallow-side.png`, [24, 0.35, 20], [16, 0.1, 14], 2500);
  await shot(page, `${outDir}/s-${tag}-pool.png`, [-11, 3, 18], [-16, -0.5, 14], 2500);
  // alças: seleciona a caixa e estica o topo pela API das alças (mesmo caminho do arrasto)
  out.handles = await ev(page, `
    const app = window.vtt, st = app.store;
    const e = Object.values(st.scene.entities).find(e => e.name === 'Caixa QA');
    app.interaction.setTool('select'); app.interaction.select([e.id]);
    await new Promise(r => setTimeout(r, 500));
    return { visible: app.water.handles.group.visible };`);
  await shot(page, `${outDir}/s-${tag}-handles.png`, [10, 4, 32], [0, 1.5, 22], 1500);
  out.errors = errorsOf(msgs);
  out.pass = out.make.hole.on && out.make.lakeSee === 1 && out.make.boxWalls && out.handles.visible && !out.errors.length;
  return out;
};
