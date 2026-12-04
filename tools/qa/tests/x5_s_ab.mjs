// V8 (S): A/B no MESMO teste entre a versão do último commit (environment.js/sky.js de HEAD: sem anel, sem camadas de nuvens,
// sol a 68°, hemisfério antigo, sombra 2048) e a atual: brilho médio da imagem (dia, golden hour, noite), tempo de quadro e programas.
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const lumCode = `
  const app = window.vtt, E = app.engine, c = E.canvas;
  E.postfx.render(0.016, E.elapsed);
  const t = document.createElement('canvas'); t.width = 320; t.height = 180; const g = t.getContext('2d'); g.drawImage(c, 0, 0, 320, 180);
  const d = g.getImageData(0, 0, 320, 180).data; let all = 0, low = 0, n = 0, nl = 0;
  for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) { const i = (y * 320 + x) * 4, L = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; all += L; n++; if (y > 90) { low += L; nl++; } }
  return { all: +(all / n / 255).toFixed(3), low: +(low / nl / 255).toFixed(3) };`;
const frames = `
  const ts = []; let last = performance.now(), stop = false; const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  await new Promise(r => setTimeout(r, 4000)); stop = true; ts.splice(0, 3); ts.sort((a, b) => a - b);
  return { avg: +(ts.reduce((a, b) => a + b, 0) / ts.length).toFixed(1), p95: +ts[Math.floor(ts.length * 0.95)].toFixed(1), max: +ts[ts.length - 1].toFixed(1), n: ts.length };`;
async function run(ctx, base, outDir, tag, head) {
  const page = await ctx.newPage();
  if (head) await routeSwap(page, {}, ['engine/environment.js', 'engine/sky.js']);
  const roomId = await joinAsGM(page, base);
  const out = { tag };
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap(${JSON.stringify(process.env.MAP || 'village')}, { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    app.cameras.setMode?.('orbit'); app.cameras.target.set(0, 0, 0); app.engine.camera.position.set(0, 24, 30); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 7000));
    return { programs: app.engine.renderer.info.programs.length, vista: !!app.environment.vista };`, 180000)).r;
  out.lum = {};
  for (const [name, hr] of [['meiodia', 12], ['golden', 17.4], ['noite', 22]]) {
    await mainEval(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ${hr} }); await new Promise(r => setTimeout(r, 3500)); return 1;`);
    out.lum[name] = (await mainEval(page, lumCode)).r;
    await page.screenshot({ path: `${outDir}/ab-${tag}-${name}.png` });
  }
  await mainEval(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 12 }); await new Promise(r => setTimeout(r, 3500)); return 1;`);
  out.fps = (await mainEval(page, frames, 30000)).r;
  out.programs = (await mainEval(page, `return window.vtt.engine.renderer.info.programs.length;`)).r;
  await page.close();
  return out;
}
export default async ({ browser, base, outDir }) => {
  const res = {};
  for (const [tag, head] of [['antes', true], ['depois', false], ['antes2', true], ['depois2', false]]) {
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    res[tag] = await run(ctx, base, outDir, tag, head);
    await ctx.close();
  }
  res.pass = true;
  return res;
};
