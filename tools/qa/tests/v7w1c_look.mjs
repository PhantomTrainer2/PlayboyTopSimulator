// V7 W1c — fotos de conferência (sem pass/fail): restaurante italiano moderno, semente 5.
// pass = as fotos saíram (sem erro de página).
// Vistas: boiserie de frente (câmera no meio do salão), salão oblíquo (3/4 de cima), cliente sentado de lado e de ¾.
// Saída: PNG em outDir. Devolve a posição de cada alvo para os prints.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    await f.clear();
    await f.gen('restaurant', { size: 'medium', seed: 5, style: 'modern', culture: 'italian' });
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(30000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    const pans = ents.filter(e => e.primitive === 'pack:wall-panel').map(e => e.position);
    const cli = ents.find(e => e.kind === 'token' && e.npc?.role === 'customer' && e.pose === 'sit');
    const walls = ents.filter(e => e.kind === 'wall').map(w => ({ a: w.a, b: w.b, th: w.thickness, h: w.height }));
    const wt = ents.find(e => e.kind === 'token' && e.npc?.role === 'waiter');
    return { pans, cli: cli ? { p: cli.position, rot: cli.rotation?.[1] || 0 } : null, walls, waiter: wt ? wt.position : null };
  `, 240000);
  const r = g.r;
  const shots = {};
  const shot = async (name, cam) => {
    await mainEval(page, `const f = window.__f; f.cam(${cam.join(',')}); await f.frames(40);`);
    await page.screenshot({ path: `${outDir}/${name}.png` }); shots[name] = `${name}.png`;
  };
  if (r.pans[0]) {
    const p = r.pans[0];
    await shot('boiserie_frente', [-3.2, 1.5, p[2], p[0], 1.0, p[2]]);
    await shot('boiserie_34', [-3.6, 2.0, p[2] + 2.2, p[0], 0.9, p[2] - 0.4]);
  }
  await shot('salao_oblique', [5.5, 7.0, 7.5, -1.0, 0.5, 0.0]);
  if (r.cli) {
    const p = r.cli.p, rot = r.cli.rot;
    // lateral: perpendicular à frente do cliente; ¾: de frente-lado
    const sx = Math.cos(rot), sz = -Math.sin(rot);
    await shot('cliente_lado', [p[0] + sx * 1.4, 1.3, p[2] + sz * 1.4, p[0], 0.9, p[2]]);
    await shot('cliente_34', [p[0] + sx * 1.0 - Math.sin(rot) * 1.2, 1.5, p[2] + sz * 1.0 + Math.cos(rot) * 1.2, p[0], 1.0, p[2]]);
  }
  if (r.waiter) await shot('garcom', [r.waiter[0] + 1.3, 1.5, r.waiter[2] + 1.3, r.waiter[0], 1.0, r.waiter[2]]);
  return { pass: Object.keys(shots).length >= 4, shots, pans: r.pans, cli: r.cli, nWalls: r.walls.length, waiter: r.waiter };
};
