// V7 pacote W2j (item 30, bloco 3: desempenho) — custo do hospital por dentro, em draw calls e triângulos por quadro
// (renderer.info, mediana de 30 quadros), comparado com a cidade média (referência) e com o hospital grande sem gente.
// Dentro = câmera no térreo, no centro do edifício (1,6 m de altura). "sem gente" = o mesmo mapa com os NPCs removidos
// da cena (cada token com npc). pass = hospital grande por dentro não passa da cidade média (calls e triângulos).
import { joinAsGM } from '../lib.mjs';
import { ev, genMap, RETRY } from './v5l_lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const run = async (type, size, withPeople) => ev(page, `
    const app = window.vtt, st = app.store;
    ${RETRY}
    ${genMap(type, 4, size, '')}
    await retry(() => st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'vision.fogOfWar': false }));
    ${withPeople ? '' : `const gone = Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.npc).map(e => e.id); await retry(() => st.deleteEntities(gone));`}
    await new Promise(r => setTimeout(r, 2500));
    const C = app.cameras; C.setMode('orbit');
    app.engine.camera.position.set(0, 1.6, 0); C.controls.target.set(6, 1.6, 0); C.controls.update();
    await new Promise(r => setTimeout(r, 2500));
    const info = app.engine.renderer.info, calls = [], tris = [];
    info.autoReset = false;
    for (let i = 0; i < 30; i++) { info.reset(); await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r)); calls.push(info.render.calls); tris.push(info.render.triangles); }
    info.autoReset = true;
    calls.sort((a, b) => a - b); tris.sort((a, b) => a - b);
    return { calls: calls[15], tris: tris[15], npc: Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.npc).length };
  `, 480000);
  const rows = {};
  rows.cityMedium = await run('city', 'medium', true);
  rows.hospLargeNoPeople = await run('hospital', 'large', false);
  rows.hospLarge = await run('hospital', 'large', true);
  const ok = rows.hospLarge.ok && rows.cityMedium.ok && rows.hospLarge.r.calls <= rows.cityMedium.r.calls && rows.hospLarge.r.tris <= rows.cityMedium.r.tris;
  return { pass: !!ok, rows };
};
