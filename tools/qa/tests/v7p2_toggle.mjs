// V7-P2 (item 2): ligar DoF + volumétrica + fachos numa vila noturna (lanterna acesa) — pior quadro depois de ligar,
// programas novos e o instante em que os dois passes ligam. Q=alta|ultra. BEFORE=1 troca os compileAsync dos passes
// por compile síncrono (como era antes), só em memória (routeSwap). Mesma rodada, sem nada ligado antes.
import { joinAsGM } from '../lib.mjs';
import { ev, genMap, RETRY } from './v5l_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
export default async ({ page, base }) => {
  const Q = process.env.Q || 'alta';
  if (process.env.BEFORE) await routeSwap(page, { 'engine/lightVolumes.js': [
    ['ps.push(r.compileAsync(this.scene, this.camera));', 'r.compile(this.scene, this.camera);'],
    ['ps.push(r.compileAsync(s2, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)));', 'r.compile(s2, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));'],
    ['ps.push(r.compileAsync(s, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)));', 'r.compile(s, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));'],
  ] }, []);
  await joinAsGM(page, base);
  const r = await ev(page, `
    const app = window.vtt, st = app.store;
    ${RETRY}
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    ${genMap('village', 7)}
    await retry(() => st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22, 'environment.timeSpeed': 0 }));
    const { createEntity } = await import('/js/shared/entities.js');
    await retry(() => st.createEntities([createEntity('token', { name: 'Lanterna T', position: [0, 0, 0], facing: 0.4, gear: { flashlight: { on: true, onAt: Date.now(), battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10 } } })]));
    await new Promise(r => setTimeout(r, 7000));
    const R = app.engine.renderer, pf = app.engine.postfx;
    const p0 = R.info.programs.length;
    const ts = []; let last = performance.now(), stop = false, enabledAt = null;
    const t0 = performance.now();
    const loop = () => { const n = performance.now(); ts.push([n - last, Math.round(n - t0)]); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await app.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}', dof: true, volumetric: true, lightBeams: true });
    const watch = setInterval(() => { if (enabledAt == null && pf.volPass?.enabled && pf.dofPass?.enabled) enabledAt = Math.round(performance.now() - t0); }, 10);
    await new Promise(r => setTimeout(r, 7000));
    stop = true; clearInterval(watch);
    const worst = ts.slice(2).sort((a, b) => b[0] - a[0]).slice(0, 4).map(([d, at]) => [Math.round(d), at]);
    return { p0, p1: R.info.programs.length, dP: R.info.programs.length - p0, enabledAt, worst, passes: !!pf.volPass && !!pf.dofPass };
  `, 300000);
  return { Q, mode: process.env.BEFORE ? 'antes' : 'depois', ...r, pass: !!r.passes && r.worst?.[0]?.[0] < 150 };
};
