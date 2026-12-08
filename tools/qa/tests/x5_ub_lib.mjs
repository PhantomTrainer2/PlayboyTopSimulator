// V8 (U-B) — ajudantes dos testes dos prédios modernos e estabelecimentos. ORIG=1 serve os arquivos de antes do pacote
// (tools/qa/v8/ub_orig/) e deixa os módulos novos vazios, para o A/B de programas/desenhos/GPU na MESMA máquina.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
export { joinGMsys, T2, D2, ev };
const here = path.dirname(fileURLToPath(import.meta.url));
const ORIG_DIR = path.resolve(here, '..', 'v8', 'ub_orig');
const FILES = ['engine/generators.js', 'engine/materials.js', 'build/facades.js', 'build/establishments.js', 'build/hospital.js', 'build/school.js', 'build/church.js', 'build/cyberRoofs.js', 'build/schoolAssets.js',
  'places/assetsHospital.js', 'places/assetsSchool.js', 'places/assetsMall.js', 'places/assetsSuper.js', 'places/superFloor.js', 'places/diningSet.js', 'places/assetsDining.js', 'places/assetsShops.js', 'mods/places.js'];
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function routeOrigUB(page) {
  if (!process.env.ORIG) return false;
  for (const rel of FILES) {
    const f = path.join(ORIG_DIR, rel);
    if (!fs.existsSync(f)) continue;
    const body = fs.readFileSync(f, 'utf8');
    await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
  }
  // módulos novos: vazios (o generators.js original nem os importa; o mod buildingsU não instala nada)
  await page.route(/\/js\/mods\/buildingsU\.js(\?.*)?$/, r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: 'export function install() {}' }));
  return true;
}

/** Entra como mestre (dnd5e), instala os ajudantes e limpa a cena. */
export async function boot(page, base, quality = 'high') {
  await routeOrigUB(page);
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality(${JSON.stringify(quality)}); return 1;`);
  await ev(page, `await __t2.clear(); return 1;`, 120000);
}

/** Gera um mapa (como o diálogo, em lotes de 80), espera as malhas e devolve contagens/caixa. */
export async function gen(page, type, opts = {}, { clear = true, settle = 1500 } = {}) {
  if (clear) await ev(page, `await __t2.clear(); return 1;`, 120000);
  return ev(page, `
    const G = await import('/js/engine/generators.js'), st = window.vtt.store, app = window.vtt;
    try { await import('/js/build/church.js'); } catch (e) { }
    const t0 = performance.now();
    const m = G.generateMap(${JSON.stringify(type)}, ${JSON.stringify(opts)});
    const ents = structuredClone(m.entities);
    if (m.scene?.environment) { await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': m.scene.environment.timeOfDay, 'environment.skyPreset': m.scene.environment.skyPreset }); }
    const ids = [];
    for (let i = 0; i < ents.length; i += 80) { const r = await st.createEntities(ents.slice(i, i + 80)); ids.push(...(r?.ids || [])); }
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
    const s = await __d2.settle(${settle});
    const b = __d2.box(null);
    return { n: ents.length, genMs: Math.round(performance.now() - t0), pending: s.pending, box: b, kinds: __t2.count(ents),
      rooftop: ents.filter(e => e.primitive === 'pack:bld-rooftop').length, fakeint: ents.filter(e => e.primitive === 'pack:bld-fakeint').length, title: m.scene?.name };`, 300000);
}

export const setTime = (page, h) => ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ${h} }); await new Promise(r => setTimeout(r, 2500)); return 1;`);
export const cam = (page, p, t, wait = 1800) => ev(page, `__t2.cam(${p.join(',')}, ${t.join(',')}); await new Promise(r => setTimeout(r, ${wait})); return 1;`);
export const progs = page => ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
/** Visões padrão em torno da caixa b = { x0, x1, z0, z1, y1 } (+Z = rua). */
export function views(b, up = 0) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, W = b.x1 - b.x0, D = b.z1 - b.z0, H = Math.max(6, b.y1 || 6);
  return {
    front: [[cx, 2.2, b.z1 + Math.max(16, W * 0.55)], [cx, H * 0.4, cz]],
    corner: [[b.x1 + W * 0.45 + 6, H + 3, b.z1 + 14], [cx, H * 0.35, cz]],
    roof: [[cx + W * 0.5, H + 18 + up, cz + D * 0.7 + 6], [cx, H, cz]],
    inside: [[cx, 1.7, b.z1 - 1.3], [cx, 1.3, cz - 3]],
    inside2: [[b.x0 + 1.6, 1.9, b.z1 - 3], [b.x1 - 2, 1.0, cz]],
    top: [[cx + 0.1, H + 45 + Math.max(W, D) * 0.4, cz + 0.1], [cx, 0, cz]],
  };
}
