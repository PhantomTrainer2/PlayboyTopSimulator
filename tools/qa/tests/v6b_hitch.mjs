// V6-B: trava ao surgir o que este pacote mudou — monstro de terror comum, FANTASMA (material com mistura, nasce assim),
// 2º fantasma, cavalo (crina/coxa novas) e personagem de PNG. Pior quadro e programas de shader novos. Q=ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const out = {};
  out.setup = (await mainEval(page, `const app = window.vtt;
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await new Promise(r => setTimeout(r, 12000)); return { programs: app.engine.renderer.info.programs.length };`, 60000)).r;
  const measure = (label, body) => mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const p0 = app.engine.renderer.info.programs.length;
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1000));
    const before = ts.length;
    await (async () => { ${body} })();
    await new Promise(r => setTimeout(r, 3500));
    stop = true;
    const pre = ts.slice(2, before), post = ts.slice(before);
    const mx = a => Math.round(Math.max(...a));
    return { label: ${JSON.stringify(label)}, preMax: mx(pre), postMax: mx(post), slow: post.filter(x => x > 100).length, newPrograms: app.engine.renderer.info.programs.length - p0 };`, 120000).then(r => r.ok ? r.r : r);
  const H = id => `const H = app.horror; const d = H.PRESETS.find(p => p.id === '${id}').design;`;
  out.horror = await measure('1º monstro de terror', `${H('carrasco')} await H.spawn(d, { position: [0, 0, 0], select: false });`);
  out.ghost = await measure('1º fantasma (mistura)', `${H('noiva')} await H.spawn(${process.env.GHOST0 ? '{ ...d, ghost: 0 }' : 'd'}, { position: [3, 0, 0], select: false });`);
  out.ghost2 = await measure('2º fantasma', `${H('noiva')} await H.spawn({ ...d, seed: 99 }, { position: [6, 0, 0], select: false });`);
  out.horse = await measure('cavalo', `await st.createEntities([createEntity('prop', { name: 'Cavalo H', primitive: 'mount:horse', position: [-5, 0, 3], rotation: [0, 0, 0] })]);`);
  out.puppet = await measure('personagem de PNG', `const C = app.characters; const imp = await import('/js/characters/import/analyze.js'); const wiz = await import('/js/characters/import/wizard.js'); const mdl = await import('/js/characters/import/model.js');
    const fr = C.renderFrame(C.DEFAULT_RECIPE, { dir: 0, anim: 'idle', height: 700 }); const id = fr.getContext('2d').getImageData(0, 0, fr.width, fr.height); const img = { w: id.width, h: id.height, data: id.data }; const det = imp.detectSkeleton(img);
    const m = await wiz.buildMedia(app, { img, joints: det.joints, hem: det.info?.hem ?? null, shape: { ...mdl.SHAPE_DEFAULTS }, adjust: { brightness: 0, contrast: 1, saturation: 1, hue: 0, tint: '#ffffff', tintAmount: 0 }, height: 1.75, name: 'PNG H', back: null, backUrl: null, backFlip: true, side: null, sideUrl: null, sideFlip: false, acc: [], strokes: [], modelInfo: null });
    await st.createEntities([createEntity('token', { name: 'PNG H', position: [-3, 0, -3], media: m, size: app.charImport.tokenSize(m) })]);`);
  out.pass = ['horror', 'ghost', 'ghost2', 'horse', 'puppet'].every(k => out[k]?.postMax != null);
  return out;
};
