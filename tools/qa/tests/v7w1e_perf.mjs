// V7 W1e — desempenho do supermercado grande por seções (market-big, large, semente 5, qualidade "média").
// Mede: gen (geração + criação das entidades), ready (objetos prontos), pior quadro nos primeiros quadros depois que a
// cena aparece (atlas de rótulos, compilação e upload caem aqui) e, em 3 vistas (fora, de cima, corredor): quadro
// mediano, desenhos, triângulos, programas. Depois esconde as gôndolas para medir quanto custam.
// A/B na mesma rodada: W1E_BEFORE=<pasta> serve os arquivos antigos (cópias em scratchpad) via page.route.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
const BEFORE = process.env.W1E_BEFORE || '';
// arquivo do jogo (public/js/<rel>) -> cópia antiga
const OLD = { 'places/assets.js': 'assets.before.js', 'places/labels.js': 'labels.before.js', 'places/superFloor.js': 'superFloor.before.js', 'characters/serviceAnims.js': 'serviceAnims.before.js', 'mods/serviceAnims.js': 'mods_serviceAnims.before.js' };
export default async ({ page, base }) => {
  if (BEFORE) await page.route('**/js/**', async route => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (OLD[rel] && existsSync(path.join(BEFORE, OLD[rel]))) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: readFileSync(path.join(BEFORE, OLD[rel]), 'utf8') });
    return route.continue();
  });
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  await mainEval(page, `const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS.media }); await new Promise(r => setTimeout(r, 1500)); return true;`);
  const gen = await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    await f.clear();
    const t0 = performance.now();
    await f.gen('market-big', { size: 'large', seed: 5, style: 'modern', culture: 'italian' });
    const tGen = performance.now() - t0;
    await f.hideRoofs(true);
    const roof = Object.values(st.scene.entities).find(e => e.roof);
    const rv = roof && app.scenes.view(roof.id); if (rv?.root) rv.root.visible = false;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    const ft = []; let last = performance.now(); let ready = false;
    const pre = f.ready(60000).then(ok => { ready = ok; });
    while (!ready && ft.length < 400) { await new Promise(r => requestAnimationFrame(r)); const n = performance.now(); ft.push(n - last); last = n; }
    await pre;
    const tReady = performance.now() - t0;
    await f.frames(40);
    return { genMs: Math.round(tGen), readyMs: Math.round(tReady), worstFirst: +Math.max(...ft).toFixed(1), frames: ft.length, n: Object.keys(st.scene.entities).length };
  `, 300000);
  const g = await mainEval(page, `const st = window.vtt.store; const ents = Object.values(st.scene.entities); const pos = ents.filter(e => e.position && (e.primitive||'').includes('grocery-shelf')).map(e => e.position); const xs = pos.map(p => p[0]), zs = pos.map(p => p[2]); return { shelves: pos.length, box: { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }, ext: { z1: Math.max(...ents.filter(e=>e.position).map(e=>e.position[2])) } };`);
  const { box, ext, shelves } = g.r;
  const cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2;
  const view = async (name, cam) => (await mainEval(page, `
    const f = window.__f; f.cam(${cam.join(',')}); await f.frames(40);
    const m = await f.measure(120);
    const d = await f.drawn();
    return { view: ${JSON.stringify(name)}, frame: m.frame, frame90: m.frame90, gpu: m.gpu, calls: d.calls, tris: d.tris, programs: m.programs };
  `, 200000)).r;
  const cams = { fora: [cx, 4, ext.z1 + 14, cx, 1.2, cz], cima: [cx, 40, cz + 14, cx, 0, cz], corredor: [box.x0 - 1.0, 1.6, cz + 1.05, box.x1, 1.2, cz + 1.05] };
  const out = { gen: gen.r, shelves, views: [] };
  for (const [name, cam] of Object.entries(cams)) out.views.push(await view(name, cam));
  await mainEval(page, `const app = window.vtt; for (const e of Object.values(app.store.scene.entities)) if ((e.primitive||'').includes('grocery-shelf')) { const v = app.scenes.view(e.id); if (v?.root) v.root.visible = false; } await window.__f.frames(20); return true;`);
  out.noShelves = await view('corredor_sem_gondolas', cams.corredor);
  return { pass: out.views.length === 3 && out.gen.frames > 0, before: BEFORE ? 'sim' : 'nao', ...out };
};
