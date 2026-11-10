// V7 pacote W1 — fotos de perto de comidas/vitrines (item 36: croissant "cubo rosa"). Saída: v7w1_food_<TAG>_<id>.png
import { mainEval, joinAsGM } from '../lib.mjs';
const IDS = (process.env.IDS || 'food-croissant,food-coffee-latte,food-icecream-cone,food-cake,pastry-case,gelato-case').split(',');
export default async ({ page, base, outDir, msgs }) => {
  const TAG = process.env.TAG || 'antes';
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 12, 'environment.timeSpeed': 0, 'vision.fogOfWar': false, 'environment.fog.enabled': false });
    const ids = ${JSON.stringify(IDS)};
    const ents = ids.map((id, i) => createEntity('prop', { id: 'food' + i, name: id, primitive: 'pack:' + id, position: [i * 3, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, params: { seed: 3 } }));
    await st.createEntities(ents);
    for (let i = 0; i < 300 && ents.some(e => !app.scenes.view(e.id)?.content); i++) await new Promise(r => setTimeout(r, 200));
    return ents.map(e => e.id);`, 120000);
  const out = [];
  for (const [i, id] of IDS.entries()) {
    await mainEval(page, `const app = window.vtt; app.cameras.setMode('orbit'); const d = ${id === 'pastry-case' || id === 'gelato-case' ? 2.6 : 0.6};
      app.engine.camera.position.set(${i * 3} + d * 0.5, ${id === 'pastry-case' || id === 'gelato-case' ? 1.6 : 0.6}, d); app.cameras.controls.target.set(${i * 3}, ${id === 'pastry-case' || id === 'gelato-case' ? 0.8 : 0.1}, 0); app.cameras.controls.update();
      for (let k = 0; k < 30; k++) await new Promise(r => requestAnimationFrame(r)); await new Promise(r => setTimeout(r, 500));`);
    const f = `${outDir}/v7w1_food_${TAG}_${id}.png`;
    await page.screenshot({ path: f, clip: { x: 500, y: 200, width: 600, height: 500 } });
    out.push(f);
  }
  return { pass: !!r.ok, out, errors: msgs.filter(m => /pageerror/i.test(m)).slice(0, 5) };
};
