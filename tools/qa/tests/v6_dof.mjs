// V6 item 17 — intensidade do desfoque (DoF): 15% quase nítido, 45% moderado, 100% forte.
// Mede a nitidez (energia do gradiente) do terço de cima da tela (fundo, fora de foco) em 3ª pessoa numa vila.
import { joinAsGM } from '../lib.mjs';
import { ev, genMap } from './v5l_lib.mjs';
import { writeFileSync } from 'fs';
const grab = async (page, path) => {
  const r = await ev(page, `
    const app = window.vtt, cv = app.engine.renderer.domElement;
    const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
    await new Promise(res => { let k = 0; const off = app.engine.on('rendered', () => { if (++k >= 3) { c.getContext('2d').drawImage(cv, 0, 0); off(); res(); } }); });
    const g = c.getContext('2d'), w = c.width, h = Math.round(c.height * 0.45);
    const d = g.getImageData(0, 0, w, h).data; let s = 0, n = 0;
    const L = i => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) { const i = (y * w + x) * 4; const gx = L(i + 4) - L(i - 4), gy = L(i + w * 4) - L(i - w * 4); s += gx * gx + gy * gy; n++; }
    return { url: c.toDataURL('image/png'), sharp: +(s / n).toFixed(1) };`, 60000);
  writeFileSync(path, Buffer.from(r.url.split(',')[1], 'base64'));
  return r.sharp;
};
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    await app.applyGraphics({ ...QUALITY_PRESETS.alta, preset: 'alta', dof: false });
    const { createEntity } = await import('/js/shared/entities.js');
    ${genMap('village', 7)}
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 11, 'environment.timeSpeed': 0, 'environment.weather': 'clear' });
    const R = C.DEFAULT_RECIPE;
    await st.createEntities([createEntity('token', { name: 'Foco', position: [0, 0, -2], facing: 0, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } })]);
    await new Promise(r => setTimeout(r, 8000));
    const tok = Object.values(st.scene.entities).find(e => e.name === 'Foco');
    app.cameras.setMode('follow', { view: app.scenes.view(tok.id) });
    await new Promise(r => setTimeout(r, 4000));
    return 1;`, 240000);
  const out = {};
  out.off = await grab(page, `${outDir}/dof-off.png`);
  // como era antes (15%): CdC máx 1,5 px de meia resolução e mistura total
  await ev(page, `const app = window.vtt; app.applyGraphics({ dof: true, dofStrength: 0.15 }); await new Promise(r => setTimeout(r, 1500));
    const P = app.engine.postfx.dofPass, vfx = app.visualFx; const orig = P.setParams.bind(P);
    P.setParams = (s, r) => { orig(s, r); P.common.uMaxCoc.value = Math.max(0.5, 10 * s); P.compMat.uniforms.uMix.value = 1; };
    await new Promise(r => setTimeout(r, 2000)); return 1;`);
  out.old15 = await grab(page, `${outDir}/dof-antigo-15.png`);
  await ev(page, `const P = window.vtt.engine.postfx.dofPass; delete P.setParams; return 1;`);
  for (const s of [0.15, 0.25, 0.35, 0.45, 0.6, 1]) {
    await ev(page, `window.vtt.applyGraphics({ dof: true, dofStrength: ${s} }); await new Promise(r => setTimeout(r, 2500)); return 1;`);
    out['s' + Math.round(s * 100)] = await grab(page, `${outDir}/dof-${Math.round(s * 100)}.png`);
  }
  const rel = k => +(out[k] / out.off).toFixed(3);
  out.rel = { old15: rel('old15'), s15: rel('s15'), s25: rel('s25'), s35: rel('s35'), s45: rel('s45'), s60: rel('s60'), s100: rel('s100') };
  out.pass = out.rel.s15 > 0.8 && out.rel.s45 < out.rel.s15 && out.rel.s100 < out.rel.s45;
  return out;
};
