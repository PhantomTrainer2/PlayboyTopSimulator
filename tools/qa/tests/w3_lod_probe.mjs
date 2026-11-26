// W3 (boca a tamanho de token): mede a altura REAL do quadro que o token pinta (LOD) em qualidade média com zoom normal.
// Env: PQ (medium|high|low, padrão medium) = prefs.quality dos bonecos. Cria 3 NPCs fv3 em cenas próximas e lê custom.lod.
// node run.mjs http://localhost:3881 tests/w3_lod_probe.mjs out/w3_lod
import { joinAsGM, mainEval } from '../lib.mjs';

export default async ({ page, base }) => {
  const PQ = process.env.PQ || 'medium';
  await joinAsGM(page, base, 'Mestre LOD');
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const D = await import('/js/characters/dollMedia.js');
    D.prefs.quality = ${JSON.stringify(PQ)};
    const sceneId = vtt.store.viewSceneId;
    const rec = i => C.faceWithPreset(C.randomRecipe(900 + i, { face: 3 }), null, 900 + i, 3);
    const list = [0, 1, 2].map(i => ({ kind: 'token', name: 'LOD' + i, position: [i * 3, 0.02, 0], disposition: 'neutral', media: { type: 'doll', recipe: rec(i) }, size: [1, 1.8, 1] }));
    const res = await vtt.store.createEntities(list, sceneId);
    await new Promise(r => setTimeout(r, 4000));
    const cam = vtt.engine?.camera || vtt.engine?.activeCamera || null;
    const ids = res?.ids || [];
    const out = ids.map(id => { const v = vtt.scenes.view(id); const c = v?.custom; return { id, lod: c?.lod ?? null, lodW: c?.lodW ?? null, keys: c ? Object.keys(c).slice(0, 12) : null }; });
    return { pq: D.prefs.quality, cam: cam ? { persp: !!cam.isPerspectiveCamera, zoom: cam.zoom ?? null, fov: cam.fov ?? null, top: cam.top ?? null, bottom: cam.bottom ?? null, pos: cam.position?.toArray?.() } : null, vh: vtt.engine?.renderer?.domElement?.height, out };
  `, 120000);
  if (!r.ok) throw new Error(r.e);
  return r.r;
};
