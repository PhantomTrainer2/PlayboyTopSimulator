// V8 (U-C) — ajudantes dos testes do comércio pequeno/noturno e garagens. ORIG=1 serve os arquivos de antes do pacote
// (tools/qa/v8/uc_orig/) e deixa os módulos novos vazios, para o A/B de programas/desenhos/GPU na MESMA máquina.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
export { joinGMsys, T2, D2, ev };
const here = path.dirname(fileURLToPath(import.meta.url));
const ORIG_DIR = path.resolve(here, '..', 'v8', 'uc_orig');
const FILES = ['places/gen.js', 'places/foodTypes.js', 'places/assetsFood.js', 'places/assetsClub.js', 'places/assetsNightclub.js', 'places/clubMusic.js',
  'build/garage.js', 'build/garageAssets.js', 'build/cyberGarage.js'];
const NEW_EMPTY = ['places/assetsUC.js', 'places/ucDecor.js', 'build/store24.js'];
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const TYPES = ['store24', 'icecream', 'cafe', 'bakery', 'pizzeria', 'fastfood', 'nightclub', 'garage', 'cybergarage'];

export async function routeOrigUC(page) {
  if (!process.env.ORIG) return false;
  for (const rel of FILES) {
    const f = path.join(ORIG_DIR, rel);
    if (!fs.existsSync(f)) continue;
    const body = fs.readFileSync(f, 'utf8');
    await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\.') + '(\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
  }
  for (const rel of NEW_EMPTY) await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\.') + '(\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: 'export {};' }));
  return true;
}

export async function boot(page, base, quality = 'high') {
  await routeOrigUC(page);
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality(${JSON.stringify(quality)}); return 1;`);
  await ev(page, `await __t2.clear(); return 1;`, 120000);
}

export async function gen(page, type, opts = {}, { clear = true, settle = 1500 } = {}) {
  if (clear) await ev(page, `await __t2.clear(); return 1;`, 120000);
  return ev(page, `
    const G = await import('/js/engine/generators.js'), st = window.vtt.store;
    const t0 = performance.now();
    const m = G.generateMap(${JSON.stringify(type)}, ${JSON.stringify(opts)});
    const ents = structuredClone(m.entities);
    if (m.scene?.environment) { await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': m.scene.environment.timeOfDay, 'environment.skyPreset': m.scene.environment.skyPreset }); }
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
    const s = await __d2.settle(${settle});
    const b = __d2.box(null);
    const lights = ents.filter(e => e.kind === 'light').length;
    return { n: ents.length, genMs: Math.round(performance.now() - t0), pending: s.pending, box: b, kinds: __t2.count(ents), lights, title: m.scene?.name };`, 300000);
}

export const setTime = (page, h) => ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ${h} }); await new Promise(r => setTimeout(r, 2500)); return 1;`);
export const cam = (page, p, t, wait = 1800) => ev(page, `__t2.cam(${p.join(',')}, ${t.join(',')}); await new Promise(r => setTimeout(r, ${wait})); return 1;`);
export const progs = page => ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
/** Visões padrão em torno da caixa b = { x0, x1, z0, z1, y1 } (+Z = rua). */
export function views(b) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, W = b.x1 - b.x0, D = b.z1 - b.z0, H = Math.max(4, b.y1 || 4);
  return {
    front: [[cx, 1.8, b.z1 + Math.max(11, W * 0.8)], [cx, H * 0.4, cz]],
    corner: [[b.x1 + W * 0.35 + 5, H + 1.5, b.z1 + 9], [cx, H * 0.3, cz]],
    inside: [[cx, 1.7, b.z1 - 1.6], [cx, 1.3, cz - 3]],
    inside2: [[b.x0 + 1.6, 1.9, b.z1 - 3], [b.x1 - 2, 1.0, cz]],
    top: [[cx + 0.1, H + 22 + Math.max(W, D) * 0.4, cz + 0.1], [cx, 0, cz]],
  };
}
