// V5 pacote C — pedido 52: o vento move mais árvores/grama/flores/plantas + "Vento aleatório" (weather.windRandom).
// Abre a mesa três vezes (antes: ORIG=wind; agora; agora com vento aleatório) com árvores, grama com flores,
// arbustos, canteiro, juncos e samambaia; mede quanto a vegetação se mexe: deslocamento médio entre quadros
// (diferença de imagem a cada 0,25 s, só na área da vegetação) e confere se algum programa deixou de ligar.
// Env: Q (alta), WIND ("2, 0"). Saída: pass.
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeOrig } from './v5c_lib.mjs';
const Q = process.env.Q || 'alta';
async function measure(browser, base, { orig = false, rnd = 0, tag }, outDir, msgs) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => msgs.push(`[pageerror] ${e.message}`));
  if (orig) await routeOrig(page, 'wind');
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const E = [];
    E.push(...primitiveEntities('tree', [-4, 0, -5]), ...primitiveEntities('tree', [3, 0, -6], { data: { params: { species: 'pine', height: 7, seed: 3 } } }));
    E.push(...primitiveEntities('grass-patch', [0, 0, 0], { data: { params: { w: 8, d: 6, density: 40, height: 0.45, wind: 0.6, flowers: 0.12, seed: 7 } } }));
    E.push(...primitiveEntities('pack:bush', [-2, 0, 2]), ...primitiveEntities('pack:bush', [2.2, 0, 1.6]), ...primitiveEntities('pack:flowers', [0, 0, 2.5]), ...primitiveEntities('pack:reeds', [-0.8, 0, 3.4]), ...primitiveEntities('pack:fern', [1, 0, 3.6]));
    await st.createEntities(E);
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 11, 'environment.timeSpeed': 0, 'vision.fogOfWar': false, 'weather.wind': [${process.env.WIND || '2, 0'}], 'weather.gust': 0.5, 'weather.windRandom': ${rnd} });
    await new Promise(r => setTimeout(r, 7000));
    app.cameras.setMode('orbit');
    app.engine.camera.position.set(0.5, 3.2, 9.5); app.cameras.controls.target.set(0, 1.2, 0); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 1500));
    const R = app.engine.renderer, gl = R.getContext();
    const bad = []; for (const p of R.info.programs) if (!gl.getProgramParameter(p.program, gl.LINK_STATUS)) bad.push(p.name);
    const grab = () => new Promise(res => app.engine.once('rendered', () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const b = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); res({ w, h, b }); }));
    const res = [];
    for (let k = 0; k < 8; k++) {
      const A = await grab(); await new Promise(r => setTimeout(r, 250)); const B = await grab();
      let s = 0, n = 0;
      for (let y = Math.floor(A.h * 0.15); y < A.h * 0.75; y += 3) for (let x = Math.floor(A.w * 0.1); x < A.w * 0.75; x += 3) { const i = (y * A.w + x) * 4; s += Math.abs(A.b[i] - B.b[i]) + Math.abs(A.b[i + 1] - B.b[i + 1]) + Math.abs(A.b[i + 2] - B.b[i + 2]); n++; }
      res.push(s / n);
    }
    res.sort((a, b) => a - b);
    const W = await import('/js/engine/wind.js');
    return { bad, motion: +res[res.length >> 1].toFixed(2), turb: W.WIND_U.uWindTurb?.value ?? null, programs: R.info.programs.length };`, 200000);
  await page.screenshot({ path: `${outDir}/v5c_wind_${tag}.png`, clip: { x: 120, y: 90, width: 900, height: 560 } });
  await ctx.close();
  return r.ok ? r.r : { error: r.e };
}
export default async ({ browser, base, outDir, msgs }) => {
  const old = await measure(browser, base, { orig: true, tag: 'old' }, outDir, msgs);
  const now = await measure(browser, base, { tag: 'new' }, outDir, msgs);
  const rnd = await measure(browser, base, { rnd: 1, tag: 'aleatorio' }, outDir, msgs);
  const pass = !now.error && !rnd.error && !now.bad?.length && !rnd.bad?.length && now.motion > old.motion * 1.15 && rnd.turb === 1;
  return { pass, old, new: now, aleatorio: rnd, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
