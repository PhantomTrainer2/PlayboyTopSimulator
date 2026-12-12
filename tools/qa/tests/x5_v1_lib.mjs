// V8 (V1) — ajudantes dos testes de grama/flores/vento. ORIG=1 serve os arquivos de antes do pacote (tools/qa/v8/v1_orig/).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainEval } from '../lib.mjs';
export { ev, sleep, setup, measureGpu } from './v5m_lib.mjs';
import { ev as _ev, sleep as _sleep } from './v5m_lib.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const ORIG_DIR = path.resolve(here, '..', 'v8', 'v1_orig');
const FILES = ['engine/nature.js', 'engine/terrain.js', 'engine/wind.js', 'engine/particles.js', 'build/flowerField.js', 'build/themeFeudal.js', 'mods/flowerfield.js'];

/** ORIG=1 → os módulos voltam ao estado anterior ao pacote V1 (para o A/B). */
export async function routeOrigV1(page) {
  if (!process.env.ORIG) return false;
  for (const rel of FILES) {
    const body = fs.readFileSync(path.join(ORIG_DIR, rel), 'utf8');
    await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
  }
  return true;
}

/** Gera um mapa (village/forest/japan-feudal…) na cena atual, como o diálogo. */
export async function genMap(page, type = 'village', seed = 7, size = 'small') {
  return _ev(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    try { await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); } catch (e) { }
    const m = G.generateMap(${JSON.stringify(type)}, { size: ${JSON.stringify(size)}, seed: ${seed} });
    for (let i = 0; i < m.entities.length; i += 150) { const part = m.entities.slice(i, i + 150); for (let k = 0; ; k++) { try { await st.createEntities(part); break; } catch (e) { if (k >= 3) throw e; await new Promise(r => setTimeout(r, 3000)); } } } // lotes menores + nova tentativa (PC carregado: o ack passa de 15 s)
    if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    await new Promise(r => setTimeout(r, 5000));
    const tv = app.scenes.viewsOf('terrain')[0];
    return { n: m.entities.length, bounds: m.scene?.bounds || null, terrain: tv ? { size: tv.size, res: tv.res } : null };`, 180000);
}

/** Câmera em órbita (posição, alvo) e espera. */
export async function cam(page, pos, tgt, wait = 900) {
  return _ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); return 1;`);
}

/** Chamadas de desenho por quadro (média de N quadros) com a flora do terreno visível e escondida. */
export const CALLS_JS = `
  const app = window.vtt, R = app.engine.renderer;
  const tv = app.scenes.viewsOf('terrain')[0];
  const floraObjs = () => { const o = []; if (!tv) return o; if (tv.grassGroup) o.push(tv.grassGroup); if (tv.floraGroup) o.push(tv.floraGroup); if (tv.patchMesh) o.push(tv.patchMesh); return o; };
  const callsNow = async (n = 8) => {
    R.info.autoReset = false; R.info.reset();
    let fr = 0; await new Promise(res => { const f = () => { if (++fr >= n) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    const c = R.info.render.calls / fr, t = R.info.render.triangles / fr; R.info.autoReset = true; return { calls: +c.toFixed(1), tris: Math.round(t) };
  };
  const objs = floraObjs();
  await new Promise(r => setTimeout(r, 400));
  const vis = await callsNow();
  const prev = objs.map(o => o.visible); objs.forEach(o => { o.visible = false; });
  await new Promise(r => setTimeout(r, 300));
  const hid = await callsNow();
  objs.forEach((o, i) => { o.visible = prev[i]; });
  let meshes = 0, inst = 0, tris = 0;
  for (const g of objs) g.traverse(o => { if (o.isMesh && o.visible) { meshes++; const gm = o.geometry; const n = gm.instanceCount !== undefined && gm.instanceCount !== Infinity ? gm.instanceCount : (o.count ?? 1); inst += n; tris += (gm.index ? gm.index.count / 3 : (gm.attributes.position.count / 3)) * n; } });
  return { withFlora: vis, withoutFlora: hid, floraCalls: +(vis.calls - hid.calls).toFixed(1), floraTrisGpu: vis.tris - hid.tris, meshesVisible: meshes, instances: inst, trisCalc: Math.round(tris) };`;
