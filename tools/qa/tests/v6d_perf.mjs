// V6 pacote D — item 19: ganho real numa vila/cidade em "alta". Gera o mapa (como o diálogo), soma os triângulos de
// tudo que está na cena e mede quadros em 3 vistas (triângulos desenhados, draw calls, CPU do quadro e GPU).
// ORIG=1 → arquivos de assets do último commit (antes). Env: MAP (city), SEED (1), Q (high), N (quadros por vista, 150).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS, routeSwap } from './v6d_lib.mjs';
const FILES = ['engine/assetPack.js', 'engine/assetPack2.js', 'build/kit3d.js', 'places/assets.js', 'build/foodAssets.js'];
export default async ({ page, base, outDir, msgs }) => {
  const E = process.env, MAP = E.MAP || 'city', TAG = (E.ORIG ? 'antes' : 'depois') + '_' + MAP;
  const orig = E.ORIG ? await routeSwap(page, {}, FILES) : [];
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    ${T_HELPERS}
    const T = window.__t, app = T.app, st = app.store;
    await T.quality('${E.Q || 'high'}');
    // só o cenário (sem NPCs: a quantidade/roupa deles varia e mascararia a diferença), ids fixos pela ordem
    const { map } = await T.make('${MAP}', { size: 'medium', seed: '${E.SEED || 1}' });
    const ents = map.entities.filter(e => e.kind !== 'token').map((e, i) => ({ ...e, id: 'pf' + i }));
    for (let i = 0; i < ents.length; i += 200) await st.createEntities(ents.slice(i, i + 200));
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    const props = ents.filter(e => e.kind === 'prop' && e.primitive);
    for (let i = 0; i < 900 && props.some(e => !app.scenes.view(e.id)?.content); i++) await T.sleep(200);
    await T.sleep(3000);
    // triângulos dos objetos (props) da cena — determinístico, independe da câmera
    let propTris = 0, propMeshes = 0, missing = 0;
    for (const e of props) { const v = app.scenes.view(e.id); if (!v?.content) { missing++; continue; } v.content.traverse(o => { if (!o.isMesh || !o.geometry) return; const n = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position?.count || 0) / 3; propTris += n * (o.isInstancedMesh ? o.count : 1); propMeshes++; }); }
    let sceneTris = 0, meshes = 0;
    app.engine.scene.traverseVisible(o => { if (!o.isMesh || !o.geometry) return; const n = (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position?.count || 0) / 3; sceneTris += n * (o.isInstancedMesh ? o.count : 1); meshes++; });
    const b = st.scene.bounds || { minX: -50, minZ: -50, size: 100 };
    const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
    const views = {};
    for (const [name, p, t] of [['visao-geral', [cx + b.size * 0.35, b.size * 0.45, cz + b.size * 0.35], [cx, 0, cz]], ['rua', [cx + 6, 6, cz + 14], [cx - 4, 1, cz - 6]], ['de-cima', [cx, 30, cz + 2], [cx, 0, cz]]]) {
      T.cam(...p, ...t); await T.frames(40); await T.sleep(1500);
      views[name] = await T.measure(${Number(E.N || 150)});
    }
    return { n: ents.length, props: props.length, missing, propTris: Math.round(propTris), propMeshes, sceneTris: Math.round(sceneTris), meshes, geometries: app.engine.renderer.info.memory.geometries, views };
  `, 900000);
  await page.screenshot({ path: `${outDir}/v6d_perf_${TAG}.png` });
  return { pass: !!r.ok, orig, tag: TAG, r: r.ok ? r.r : r.e, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
