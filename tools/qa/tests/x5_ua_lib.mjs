// V8 (U-A) — ajudantes dos testes da cidade moderna (urbanismo). ORIG=1 serve os arquivos de antes do pacote (tools/qa/v8/ua_orig/, espelho de public/js)
// e deixa o mod novo vazio, para o A/B de programas/desenhos/GPU na MESMA máquina.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
export { joinGMsys, T2, D2, ev };
const here = path.dirname(fileURLToPath(import.meta.url));
const ORIG_DIR = path.resolve(here, '..', 'v8', 'ua_orig');
const FILES = ['build/city.js', 'build/curbs.js', 'mods/curbs.js'];
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function routeOrigUA(page) {
  if (!process.env.ORIG) return false;
  for (const rel of (process.env.ORIGFILES ? process.env.ORIGFILES.split(',') : FILES)) { // ORIGFILES: bisecção (só alguns arquivos de antes)
    const body = fs.readFileSync(path.join(ORIG_DIR, rel), 'utf8');
    await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
  }
  await page.route(/\/js\/mods\/streetFurniture\.js(\?.*)?$/, r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: 'export function install() {}' }));
  return true;
}

/** Entra como mestre (dnd5e), instala os ajudantes e limpa a cena. */
export async function boot(page, base, quality = 'high') {
  await routeOrigUA(page);
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality(${JSON.stringify(quality)}); return 1;`);
  await ev(page, `await __t2.clear(); return 1;`, 120000);
}

/** Gera uma cidade como o diálogo (lotes de 80), espera as malhas e devolve contagens/caixa/estatísticas do urbanismo. */
export async function genCity(page, opts = {}, { settle = 2500 } = {}) {
  return ev(page, `
    const G = await import('/js/engine/generators.js'), st = window.vtt.store;
    await import('/js/build/city.js');
    const t0 = performance.now();
    const m = G.generateMap('city', ${JSON.stringify({ size: 'medium', seed: 1, style: 'modern', ...opts })});
    const ents = structuredClone(m.entities);
    if (m.scene?.environment) await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ${opts.hour ?? 14}, 'environment.skyPreset': m.scene.environment.skyPreset });
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
    const s = await __d2.settle(${settle});
    return { n: ents.length, genMs: Math.round(performance.now() - t0), pending: s.pending, box: __d2.box(null), city: m.city, night: m.scene?.environment?.skyPreset };`, 600000);
}
export const setTime = (page, h) => ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ${h} }); await new Promise(r => setTimeout(r, 2500)); return 1;`);
export const cam = (page, p, t, wait = 1800) => ev(page, `__t2.cam(${p.join(',')}, ${t.join(',')}); await new Promise(r => setTimeout(r, ${wait})); return 1;`);
export const progs = page => ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
