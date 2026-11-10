// V6-B (18): banho de banheira × chuveiro. Uma banheira girada (45°) e um chuveiro; boneco pintado e personagem de PNG
// tomam banho pela mesma ação do menu (bathroom.takeShower): na banheira a animação é "bath_tub" (sentado/reclinado,
// corpo abaixo da borda, esfregando o braço) e o token fica ao longo da banheira; no chuveiro continua "shower" (em pé).
// Prints em "alta" de lado e de ¾.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, cam } from './v6b_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const imp = await import('/js/characters/import/analyze.js');
    const wiz = await import('/js/characters/import/wizard.js');
    const mdl = await import('/js/characters/import/model.js');
    const fr = C.renderFrame(C.randomRecipe(99, { base: 'masc' }), { dir: 0, anim: 'idle', height: 700 });
    const id = fr.getContext('2d').getImageData(0, 0, fr.width, fr.height);
    const img = { w: id.width, h: id.height, data: id.data };
    const det = imp.detectSkeleton(img);
    const png = await wiz.buildMedia(app, { img, joints: det.joints, hem: det.info?.hem ?? null, shape: { ...mdl.SHAPE_DEFAULTS }, adjust: { brightness: 0, contrast: 1, saturation: 1, hue: 0, tint: '#ffffff', tintAmount: 0 }, height: 1.75, name: 'PNG', back: null, backUrl: null, backFlip: true, side: null, sideUrl: null, sideFlip: false, acc: [], strokes: [], modelInfo: null });
    const r1 = C.randomRecipe(7, { base: 'fem' });
    await st.createEntities([
      createEntity('prop', { name: 'Banheira', primitive: 'pack:bathtub', position: [0, 0, 0], rotation: [0, Math.PI / 4, 0] }),
      createEntity('prop', { name: 'Banheira2', primitive: 'pack:bathtub', position: [0, 0, 4], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'Chuveiro', primitive: 'pack:shower', position: [5, 0, 0], rotation: [0, 0, 0], collider: 'none' }),
      createEntity('token', { name: 'Lia', position: [1.6, 0, 1.4], facing: 0, media: C.media(r1), size: C.tokenSize(r1), collider: { radius: 0.25, height: 1.7 } }),
      createEntity('token', { name: 'Png', position: [1.6, 0, 5.2], facing: 0, media: png, size: app.charImport.tokenSize(png), collider: { radius: 0.25, height: 1.75 } }),
      createEntity('token', { name: 'Rui', position: [6.2, 0, 1.2], facing: 0, media: C.media(C.DEFAULT_RECIPE), size: C.tokenSize(C.DEFAULT_RECIPE), collider: { radius: 0.25, height: 1.76 } }),
    ]);
    await new Promise(r => setTimeout(r, 2500));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id || null;
    const I = {}; for (const n of ['Banheira', 'Banheira2', 'Chuveiro', 'Lia', 'Png', 'Rui']) I[n] = by(n);
    window.__I = I;
    const B = app.bathroom;
    await Promise.all([B.takeShower(st.entity(I.Banheira), st.entity(I.Lia)), B.takeShower(st.entity(I.Banheira2), st.entity(I.Png)), B.takeShower(st.entity(I.Chuveiro), st.entity(I.Rui))]);
    await new Promise(r => setTimeout(r, 3000));
    return I;`, 240000);
  const I = out.setup;
  out.state = await ev(page, `const app = window.vtt, st = app.store, I = window.__I, o = {};
    const { isTub, toLocal } = await import('/js/bathroom/model.js');
    for (const [n, w] of [['Lia', 'Banheira'], ['Png', 'Banheira2'], ['Rui', 'Chuveiro']]) {
      const e = st.entity(I[n]), W = st.entity(I[w]), v = app.scenes.view(I[n]);
      const loc = toLocal(W, e.position[0], e.position[2]);
      // direção do corpo no espaço local da banheira (−x = torneira)
      const f = e.facing || 0, ry = W.rotation?.[1] || 0, fx = Math.cos(f), fz = Math.sin(f);
      const lfx = fx * Math.cos(ry) - fz * Math.sin(ry);
      o[n] = { anim: v?.custom?.controller?.curAnim || null, on: !!W.bath?.on, local: loc.map(x => +x.toFixed(2)), faceLocalX: +lfx.toFixed(2), meshY: +(v?.mesh?.position?.y ?? 0).toFixed(3), y: e.position[1] };
    }
    return o;`);
  await ev(page, `window.vtt.settings && (window.vtt.engine?.setQuality?.('high')); return 1;`).catch(() => null);
  await cam(page, [0, 0, 0], { yaw: 135, dist: 3.2, height: 1.3, tY: 0.3, wait: 2500 }); await page.screenshot({ path: `${outDir}/tub-34.png` });
  await cam(page, [0, 0, 0], { yaw: 45, dist: 3.2, height: 0.9, tY: 0.3, wait: 2000 }); await page.screenshot({ path: `${outDir}/tub-side.png` });
  await cam(page, [0, 0, 4], { yaw: 20, dist: 3.0, height: 1.2, tY: 0.3, wait: 2500 }); await page.screenshot({ path: `${outDir}/tub2-png.png` });
  await cam(page, [5, 0, 0], { yaw: 20, dist: 3.4, height: 1.0, tY: 0.9, wait: 2000 }); await page.screenshot({ path: `${outDir}/shower.png` });
  const S = out.state;
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.pass = S.Lia.anim === 'bath_tub' && S.Png.anim === 'bath_tub' && S.Rui.anim === 'shower' && S.Lia.on && S.Rui.on
    && S.Lia.faceLocalX < -0.9 && S.Png.faceLocalX < -0.9 && S.Lia.local[0] > 0.1 && !out.pageErrors.length;
  return out;
};
