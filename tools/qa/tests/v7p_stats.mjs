// V7 pacote P (diagnóstico): números do grafo da cena num mapa gerado — nós, malhas, quem atualiza matriz todo
// quadro, objetos por tipo de vista, draw calls por passe. MAP=city SIZE=medium Q=media
import { mainEval, joinAsGM, P_HELPERS, genMap } from './v7p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const MAP = process.env.MAP || 'city', SIZE = process.env.SIZE || 'medium', Q = process.env.Q || 'media';
  await joinAsGM(page, base);
  await mainEval(page, `${P_HELPERS} await __p.quality(${JSON.stringify(Q)}); return 1;`);
  const gen = await genMap(page, MAP, SIZE);
  const out = { gen };
  out.stats = (await mainEval(page, `
    const app = window.vtt, sc = app.engine.scene;
    let nodes = 0, meshes = 0, visMeshes = 0, autoM = 0, autoW = 0, inst = 0, skinned = 0, lights = 0, sprites = 0, points = 0;
    sc.traverse(o => { nodes++; if (o.matrixAutoUpdate) autoM++; if (o.matrixWorldAutoUpdate) autoW++; if (o.isMesh) { meshes++; } if (o.isInstancedMesh) inst++; if (o.isSkinnedMesh) skinned++; if (o.isLight) lights++; if (o.isSprite) sprites++; if (o.isPoints) points++; });
    sc.traverseVisible(o => { if (o.isMesh) visMeshes++; });
    const byKind = {};
    for (const v of app.scenes.views.values()) {
      const k = v.e?.kind + (v.e?.kind === 'prop' ? ':' + String(v.e.primitive || '').split(':')[0] : '');
      const b = (byKind[k] ||= { n: 0, nodes: 0, meshes: 0, auto: 0, ticks: 0, detached: 0 });
      b.n++; if (v._lodDetached) b.detached++;
      v.root.traverse(o => { b.nodes++; if (o.isMesh) b.meshes++; if (o.matrixAutoUpdate) b.auto++; });
      if (v._primTick || v.mixer || v.parts?.lid || v.parts?.glow || v.parts?.stick || v.parts?.button) b.ticks++;
    }
    const top = Object.entries(byKind).sort((a, b) => b[1].nodes - a[1].nodes).slice(0, 25);
    const R = app.engine.renderer;
    return { nodes, meshes, visMeshes, autoM, autoW, inst, skinned, lights, sprites, points, programs: R.info.programs.length, byKind: Object.fromEntries(top), lod: app.cityLod?.stats };`, 60000)).r;
  // draw calls por passe: envolve renderer.render e conta chamadas por render target
  out.passes = (await mainEval(page, `
    const app = window.vtt, R = app.engine.renderer;
    const orig = R.render.bind(R); const rec = [];
    R.render = function (scene, cam) { const c0 = R.info.render.calls, t = performance.now(); R.info.autoReset = false; try { return orig(scene, cam); } finally { rec.push({ scene: scene.type + (scene === app.engine.scene ? '(main)' : '') + (scene.overrideMaterial ? '+ovr' : ''), rt: R.getRenderTarget()?.width || 'tela', calls: R.info.render.calls - c0, ms: +(performance.now() - t).toFixed(2) }); } };
    await new Promise(r => requestAnimationFrame(r)); rec.length = 0; R.info.reset();
    await new Promise(r => requestAnimationFrame(r));
    R.render = orig; R.info.autoReset = true;
    return rec;`, 30000)).r;
  await page.screenshot({ path: `${outDir}/v7p_stats.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  return out;
};
