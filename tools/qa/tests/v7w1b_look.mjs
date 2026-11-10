// V7 W1b — olhar: câmera oblíqua no salão do restaurante e de perto de um cliente sentado (prints para conferir).
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    await f.clear();
    const m = await f.gen('restaurant', { size: 'medium', seed: 5, style: 'modern', culture: 'italian' });
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(30000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    const pan = ents.find(e => e.primitive === 'pack:wall-panel');
    const set = ents.find(e => e.primitive === 'pack:table-setting');
    const cli = ents.find(e => e.kind === 'token' && e.npc?.role === 'customer' && e.pose === 'sit');
    return { pan: pan?.position || null, set: set?.position || null, cli: cli?.position || null, nPan: ents.filter(e => e.primitive === 'pack:wall-panel').length, nSet: ents.filter(e => e.primitive === 'pack:table-setting').length };
  `, 240000);
  const r = g.r;
  const shots = {};
  if (r.set) {
    const p = r.set;
    await mainEval(page, `const f = window.__f; f.cam(${p[0] + 1.8}, 2.6, ${p[2] + 2.2}, ${p[0]}, 0.9, ${p[2]}); await f.frames(40);`);
    await page.screenshot({ path: `${outDir}/mesa_posta.png` }); shots.mesa = 'mesa_posta.png';
  }
  if (r.cli) {
    const p = r.cli;
    await mainEval(page, `const f = window.__f; f.cam(${p[0] + 0.9}, 1.5, ${p[2] + 1.1}, ${p[0]}, 0.9, ${p[2]}); await f.frames(40);`);
    await page.screenshot({ path: `${outDir}/cliente_perto.png` }); shots.cliente = 'cliente_perto.png';
  }
  if (r.pan) {
    const p = r.pan;
    await mainEval(page, `const f = window.__f; f.cam(${p[0] + 2.0}, 2.2, ${p[2] + 2.6}, ${p[0]}, 1.0, ${p[2]}); await f.frames(40);`);
    await page.screenshot({ path: `${outDir}/boiserie.png` }); shots.boiserie = 'boiserie.png';
  }
  return { nPan: r.nPan, nSet: r.nSet, shots, outDir };
};
