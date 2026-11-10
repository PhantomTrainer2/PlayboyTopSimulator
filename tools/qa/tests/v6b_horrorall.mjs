// V6-B (22): todos os presets de terror (e alguns aleatórios) em "ultra", de dia — procura linhas pretas no corpo.
import { joinAsGM } from '../lib.mjs';
import { ev, cam, grab, sheet } from './v6b_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const r = await ev(page, `const app = window.vtt, st = app.store, H = app.horror;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
    const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS.ultra, preset: 'ultra' });
    const list = H.PRESETS.map(p => p.design).concat([1, 2, 3, 4, 5].map(i => H.random(1000 + i, 0.9)));
    const pos = [];
    for (let i = 0; i < list.length; i++) { const p = [(i % 5) * 6 - 12, 0, Math.floor(i / 5) * 7 - 10]; pos.push([list[i].name, p, list[i].ghost || 0]); await H.spawn(list[i], { position: p, select: false }); }
    await new Promise(r => setTimeout(r, 6000));
    return pos;`, 300000);
  const cells = [];
  for (const [n, p, g] of r) { await cam(page, p, { yaw: 25, dist: 5.5, height: 1.2, tY: 1.2, wait: 1300 }); cells.push({ label: `${n} ${g ? 'g' + g.toFixed(2) : ''}`, b64: await grab(page, { w: 480, h: 640, cy: 430 }) }); }
  const rows = []; for (let i = 0; i < cells.length; i += 7) rows.push({ label: '', cells: cells.slice(i, i + 7) });
  await sheet(browser, `${outDir}/all.png`, rows, { cw: 190, ch: 250 });
  return { n: r.length, pageErrors: msgs.filter(m => /pageerror/.test(m)), pass: !msgs.some(m => /pageerror/.test(m)) };
};
