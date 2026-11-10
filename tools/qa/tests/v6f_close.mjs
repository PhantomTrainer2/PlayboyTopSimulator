// V6-F: closes grandes (800×600) de uma ou mais espécies — parado e na marcha mais rápida, 5 ângulos — para olhar o
// modelo de perto. SPECIES=horse,elephant (padrão: todas); ORIG=1 versão de antes; ROWS=0,3 (índices: parado, passo,
// trote, galope). Saída: <out>/<tag>_close_<rótulo>_<marcha>_<ângulo>.jpg
import { joinAsGM } from '../lib.mjs';
import { RETRY } from './v5l_lib.mjs';
import { ev, origRoute, cam, grabCanvas, SPECIES_LIST, VARIANTS, writeB64 } from './v6f_lib.mjs';

const VIEWS = [['34', 40, 2.0, 0.55, 0.5], ['lado', 90, 2.1, 0.45, 0.5], ['34tras', 140, 2.0, 0.55, 0.5], ['frente', 0, 1.9, 0.5, 0.55], ['cima', 70, 1.1, 1.8, 0.4], ['baixo', 100, 1.9, 0.08, 0.55]];
export default async ({ page, base, outDir, msgs }) => {
  const orig = !!process.env.ORIG;
  const tag = process.env.TAG || (orig ? 'antes' : 'depois');
  if (orig) await origRoute(page);
  await joinAsGM(page, base);
  const only = process.env.SPECIES ? process.env.SPECIES.split(',') : null;
  const rowsWanted = (process.env.ROWS || '0,3').split(',').map(Number);
  const views = process.env.VIEWS ? VIEWS.filter(v => process.env.VIEWS.split(',').includes(v[0])) : VIEWS;
  await ev(page, `const app = window.vtt, st = app.store; ${RETRY}
    await retry(() => st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 10.5, 'environment.timeSpeed': 0 }));
    window.__M = await import('/js/vehicles/mounts.js');
    window.__fl = []; window.__fpause = false; let t = 0;
    app.frameHooks.push(() => {
      if (window.__fpause) return;
      const d = 1 / 60; t += d;
      for (const h of window.__fl) { if (!h.m.root.visible) continue; h.m.parts.rig.idle = 0; h.m.parts.animate({ speed: h.sp, steer: 0, dt: d, t, near: true, dist: 6, riders: 0, root: h.m.root }); h.m.root.updateMatrixWorld(true); }
    });
    await new Promise(r => setTimeout(r, 2500)); return 1;`, 60000);
  const out = { shots: [] };
  for (const [label, sp, params] of [...SPECIES_LIST, ...VARIANTS]) {
    if (only ? !(only.includes(sp) || only.includes(label)) : VARIANTS.some(v => v[0] === label)) continue;
    const h = await ev(page, `const app = window.vtt, M = window.__M, S = M.SPECIES[${JSON.stringify(sp)}];
      for (const h of window.__fl) h.m.root.parent?.remove(h.m.root);
      window.__fl = [];
      const sw = S.stride[0], speeds = [0, sw * 0.9, sw * 2.2, Math.max(S.max, sw * 2.6)];
      for (const i of ${JSON.stringify(rowsWanted)}) { const m = M.buildMount(${JSON.stringify(sp)}, ${JSON.stringify(params)}); m.root.visible = false; app.engine.scene.add(m.root); app.scenes.warmObject?.(m.root); window.__fl.push({ i, sp: speeds[i], m }); }
      return S.h;`);
    const hh = h * (sp === 'elephant' || sp === 'mammoth' ? 1.2 : 1);
    for (let j = 0; j < rowsWanted.length; j++) {
      await ev(page, `window.__fpause = false; window.__fl.forEach((h, j) => { h.m.root.visible = j === ${j}; h.m.root.updateMatrixWorld(true); }); await new Promise(r => setTimeout(r, ${process.env.PH || 700})); window.__fpause = true; return 1;`);
      for (const [vn, yaw, d, y, ty] of views) {
        await cam(page, [0, 0, 0], { yaw, dist: d * hh, height: y * hh, tY: ty * hh, wait: 500 });
        const f = `${tag}_close_${label}_${['parado', 'passo', 'trote', 'galope'][rowsWanted[j]]}_${vn}.jpg`;
        writeB64(`${outDir}/${f}`, await grabCanvas(page, { w: 800, h: 600, frac: 0.9 }));
        out.shots.push(f);
      }
    }
    await ev(page, `window.__fpause = false; window.__fl.forEach(h => { h.m.root.visible = false; }); return 1;`);
  }
  out.pageErrors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = !out.pageErrors.length;
  return out;
};
