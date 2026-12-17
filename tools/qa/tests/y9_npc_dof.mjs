// V9 (1.3) — quanto do borrão vem do PÓS-PROCESSO (não da textura): 24 bonecos parados e com a textura já no LOD certo, fotografados no ultra com e sem
// DoF, sem SSR/SSAO, e na alta. Nitidez = energia do gradiente da luminância no retângulo do boneco, relativa ao ultra sem DoF. Env: DPR, FOLLOW=1 (3ª pessoa)
import { joinAsGM } from '../lib.mjs';
import { writeFileSync } from 'node:fs';
import { routeProbe, N_HELPERS, ev, loadPatch } from './y9_npc_lib.mjs';
const E = process.env;
export default async ({ page: page0, browser, base, outDir, msgs }) => {
  const DPR = +(E.DPR || 1); let page = page0;
  if (DPR !== 1) { const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: DPR }); page = await ctx.newPage(); }
  await routeProbe(page, E.FIX === '1' ? loadPatch() : {});
  await joinAsGM(page, base); await ev(page, N_HELPERS);
  const out = { DPR };
  await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters; const { createEntity } = await import('/js/shared/entities.js'); const L = [];
    for (let i = 0; i < 24; i++) { const row = i / 4 | 0, col = i % 4, z = 3.4 + row * 4, x = (col - 1.5) * z * 0.26, r = C.randomRecipe(90001 + i * 37, {}); L.push(createEntity('token', { name: 'B' + i, position: [+x.toFixed(2), 0, +z.toFixed(2)], facing: -Math.PI / 2, media: C.media(r), size: C.tokenSize(r), collider: { radius: 0.25, height: 1.7 } })); }
    await st.createEntities(L); await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, 'environment.weather': 'clear', 'environment.fog.enabled': false });
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); window.__Q = QUALITY_PRESETS;
    app.engine.applyGraphics({ ...QUALITY_PRESETS.ultra, preset: 'ultra' });
    await window.__t.sleep(4000);
    if (${E.FOLLOW === '1'}) { const v = app.scenes.viewsOf('token').find(v => v.e.name === 'B1'); app.cameras.setMode('follow', { view: v }); } else window.__t.cam(0, 1.75, 0, 0, 1.35, 6);
    await window.__t.sleep(9000);
    for (const v of app.scenes.viewsOf('token')) v._lodSleep = true; // congela: todas as fotos comparam o mesmo desenho
    return 1;`, 120000);
  const grab = async name => {
    const r = await ev(page, `
      const app = window.vtt, cv = app.engine.renderer.domElement, c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
      await window.__t.sleep(2500);
      await new Promise(res => { let k = 0; const off = app.engine.on('rendered', () => { if (++k >= 3) { c.getContext('2d').drawImage(cv, 0, 0); off(); res(); } }); });
      const g = c.getContext('2d'), rows = {};
      for (const x of window.__n.list(60)) {
        const w = Math.round(x.px * 0.34), h = Math.round(x.px * 0.62), X = Math.round(x.sx * c.width - w / 2), Y = Math.round(x.sy * c.height - h * 0.62); if (X < 1 || Y < 1 || X + w >= c.width || Y + h >= c.height || w < 8) continue;
        const d = g.getImageData(X, Y, w, h).data, L = i => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; let s = 0, n = 0;
        for (let y = 1; y < h - 1; y++) for (let q = 1; q < w - 1; q++) { const i = (y * w + q) * 4, a = L(i + 4) - L(i - 4), b = L(i + w * 4) - L(i - w * 4); s += a * a + b * b; n++; }
        rows[x.name] = { d: x.d, px: x.px, shown: x.shown, want: x.want, s: s / n };
      }
      return { url: c.toDataURL('image/jpeg', 0.95), rows, buf: [c.width, c.height] };`, 60000);
    writeFileSync(`${outDir}/dof_${name}${E.FOLLOW === '1' ? '_follow' : ''}_${DPR}.jpg`, Buffer.from(r.url.split(',')[1], 'base64')); out.buf = r.buf; return r.rows;
  };
  const set = o => ev(page, `window.vtt.engine.applyGraphics(${JSON.stringify(o)}); await window.__t.sleep(2500); return 1;`, 60000);
  const R = {};
  R.ultra = await grab('ultra');
  await set({ dof: false }); R.semDof = await grab('semdof');
  await set({ dof: false, ssr: false }); R.semDofSsr = await grab('semdofssr');
  await set({ dof: false, ssr: false, ssao: false }); R.limpo = await grab('limpo');
  await ev(page, `window.vtt.engine.applyGraphics({ ...window.__Q.alta, preset: 'alta' }); await window.__t.sleep(2500); return 1;`, 60000); R.alta = await grab('alta');
  out.rows = Object.keys(R.semDof).map(k => ({ n: k, d: R.semDof[k].d, px: R.semDof[k].px, shown: R.semDof[k].shown, ultra: +(R.ultra[k]?.s / R.semDof[k].s).toFixed(2), semDofSsr: +(R.semDofSsr[k]?.s / R.semDof[k].s).toFixed(2), limpo: +(R.limpo[k]?.s / R.semDof[k].s).toFixed(2) })).sort((a, b) => a.d - b.d);
  out.msgs = msgs.slice(0, 5);
  return out;
};
