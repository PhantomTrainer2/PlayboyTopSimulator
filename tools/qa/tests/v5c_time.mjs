// V5 pacote C — pedido 13: com o tempo correndo (timeSpeed), sol/lua/sombras devem andar suave, sem o tranco a
// cada gravação do host (~5 s). Abre a mesa DUAS vezes: "antes" (ORIG=time: environment.js/sceneManager.js de antes)
// e "agora", e mede por quadro: taxa da hora (h/min), quadros parados/pulando, passo do sol e redesenhos da sombra.
// Env: SPEED (2 h/min), MS (12000), NOTOKEN (sem token perto = período longo de sombra), Q (alta). Saída: pass.
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeOrig } from './v5c_lib.mjs';
const SPEED = Number(process.env.SPEED || 2), Q = process.env.Q || 'alta', MS = Number(process.env.MS || 12000);
async function measure(browser, base, orig, outDir, msgs) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 760 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => msgs.push(`[pageerror] ${e.message}`));
  if (orig) await routeOrig(page, 'time');
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    await st.createEntities([...primitiveEntities('pack:pillar-stone', [0, 0, 0]), ...primitiveEntities('pack:crate-wood', [2, 0, 1]), ...(${process.env.NOTOKEN ? 'true' : 'false'} ? [] : [createEntity('token', { name: 'Herói', position: [-2, 0, 1] })])]);
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 9, 'environment.timeSpeed': ${SPEED} });
    await new Promise(r => setTimeout(r, 6000));
    const env = app.environment, sun = env.sun, sm = app.scenes;
    const orig = sm._throttleSunShadow.bind(sm);
    let redraws = 0;
    sm._throttleSunShadow = function () { orig(); if (sun.shadow.needsUpdate) redraws++; };
    const THREE = await import('three'); const d0 = new THREE.Vector3(), d1 = new THREE.Vector3();
    const rows = []; let last = performance.now(), lastH = env.hour; d0.copy(sun.position).sub(sun.target.position).normalize();
    const t0 = last;
    await new Promise(res => { const f = () => {
      const n = performance.now(); let dh = env.hour - lastH; if (dh < -12) dh += 24;
      d1.copy(sun.position).sub(sun.target.position).normalize();
      rows.push([n - last, dh, d1.angleTo(d0) * 180 / Math.PI]); last = n; lastH = env.hour; d0.copy(d1);
      if (n - t0 < ${MS}) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    const secs = (performance.now() - t0) / 1000, exp = ${SPEED} / 60;
    const rates = rows.map(x => x[1] / (x[0] / 1000));
    const ang = rows.map(x => x[2]).sort((a, b) => a - b);
    return { frames: rows.length, fps: +(rows.length / secs).toFixed(1),
      stoppedPct: +(100 * rates.filter(v => Math.abs(v) < exp * 0.1).length / rows.length).toFixed(1),
      jumpPct: +(100 * rates.filter(v => v > exp * 3).length / rows.length).toFixed(1),
      maxSunStepDeg: +ang[ang.length - 1].toFixed(4), p50SunStepDeg: +ang[ang.length >> 1].toFixed(5),
      shadowRedrawsPerSec: +(redraws / secs).toFixed(1),
      hPerMin: rates.filter((_, i) => i % Math.max(1, Math.floor(rates.length / 24)) === 0).map(v => +(v * 60).toFixed(2)) };`, 120000);
  await page.screenshot({ path: `${outDir}/v5c_time_${orig ? 'old' : 'new'}.png` });
  await ctx.close();
  return r.ok ? r.r : { error: r.e };
}
export default async ({ browser, base, outDir, msgs }) => {
  const old = await measure(browser, base, true, outDir, msgs);
  const now = await measure(browser, base, false, outDir, msgs);
  const pass = now.stoppedPct < 5 && now.jumpPct < 1 && now.maxSunStepDeg < 0.05;
  return { pass, speed: SPEED, old, new: now, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
