// V6 pacote D — item 19: fotos antes/depois dos assets otimizados (mesma câmera, mesma luz). ORIG=1 serve as versões do
// último commit dos arquivos de assets (antes). Saída: out/.../v6d_gal_<TAG>_<id>.png (recorte 760×560 no centro).
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const FILES = ['engine/assetPack.js', 'engine/assetPack2.js', 'build/kit3d.js', 'places/assets.js'];
// id, [alvo y, distância, altura da câmera relativa ao alvo, ângulo]
const LIST = [
  ['barrel-wine', 0.45, 1.6, 0.3, 0.5], ['keg', 0.35, 1.3, 0.4, 0.4], ['bookshelf-modern', 1.0, 2.0, 0.2, 0.35], ['bookshelf-old', 1.0, 2.2, 0.2, 0.35],
  ['library-shelf', 1.0, 2.6, 0.2, 0.3], ['flowers', 0.15, 1.0, 0.5, 0.4], ['ceiling-lamp', 2.45, 1.0, -0.5, 0.4], ['chandelier', 2.35, 1.6, -0.3, 0.4],
  ['candelabra', 1.55, 0.9, 0.1, 0.4], ['torch-wall', 1.85, 0.8, 0.0, 0.5], ['grocery-shelf', 1.0, 2.4, 0.2, 0.3], ['display-fridge', 1.0, 2.2, 0.1, 0.25],
  ['cafe-counter', 0.9, 1.4, 0.5, 0.6], ['sofa', 0.5, 1.8, 0.5, 0.5], ['bed-double', 0.5, 2.4, 0.9, 0.6], ['coffee-sacks', 0.3, 1.1, 0.4, 0.4], ['potted-plant', 0.6, 1.4, 0.3, 0.4], ['product-shelf', 1.0, 1.8, 0.1, 0.3], ['torture-table', 1.0, 1.6, 0.3, 0.9, 1.1], ['food-ramen', 0.06, 0.45, 0.3, 0.4], ['lantern-post', 1.6, 2.6, 0.2, 0.5],
];
export default async ({ page, base, outDir, msgs }) => {
  const E = process.env, TAG = E.TAG || (E.ORIG ? 'antes' : 'depois');
  const only = E.ONLY ? E.ONLY.split(',') : null;
  const orig = E.ORIG ? await routeSwap(page, {}, FILES) : [];
  await joinAsGM(page, base);
  const list = LIST.filter(([id]) => !only || only.includes(id));
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS.high });
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 12, 'environment.timeSpeed': 0, 'vision.fogOfWar': false, 'environment.fog.enabled': false });
    const ents = ${JSON.stringify(list.map(x => x[0]))}.map((id, i) => createEntity('prop', { id: 'galeria' + i, name: id, primitive: 'pack:' + id, position: [i * 5, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, params: { seed: 3 } }));
    await st.createEntities(ents);
    const ids = ents.map(e => e.id);
    for (let i = 0; i < 300 && ids.some(id => !app.scenes.view(id)?.content); i++) await new Promise(r => setTimeout(r, 200));
    return ids;
  `, 120000);
  const shots = [];
  for (const [i, [id, ty, dist, h, ang, tz = 0]] of list.entries()) {
    await mainEval(page, `
      const app = window.vtt; app.cameras.setMode('orbit');
      app.engine.camera.position.set(${i * 5} + Math.sin(${ang}) * ${dist}, ${ty} + ${h}, ${tz} + Math.cos(${ang}) * ${dist});
      app.cameras.controls.target.set(${i * 5}, ${ty}, ${tz}); app.cameras.controls.update();
      for (let k = 0; k < 30; k++) await new Promise(r => requestAnimationFrame(r));
      await new Promise(r => setTimeout(r, 700));`);
    const f = `${outDir}/v6d_gal_${TAG}_${id}.png`;
    const vp = page.viewportSize();
    await page.screenshot({ path: f, clip: { x: Math.round(vp.width * 0.39 - 380), y: Math.round(vp.height / 2 - 280), width: 760, height: 560 } });
    shots.push(f);
  }
  return { pass: !!r.ok, orig, r: r.ok ? r.r.length : r.e, shots, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
