// V7-P3: a 1ª acendida da lanterna compila programas porque a luz passa de intensidade 0 para > 0? Teste:
// (a) põe a luz da lanterna em 1e-4 (quase zero) e mede programas novos; (b) acende de verdade e mede de novo.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const R0 = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...app.engine.settings, ...R0.QUALITY_PRESETS[${JSON.stringify(process.env.Q || 'alta')}], preset: ${JSON.stringify(process.env.Q || 'alta')} });
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22 });
    const r = await st.createEntities([createEntity('token', { name: 'Lanterna', position: [0, 0, 0], facing: 0,
      gear: { flashlight: { on: false, battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' } } })]);
    window.__tok = r.ids[0];
    await new Promise(r => setTimeout(r, 8000));
    return 1;`, 120000);
  const step = (label, code) => mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer;
    const keys0 = new Set(R.info.programs.map(p => p.cacheKey));
    ${code}
    await new Promise(r => setTimeout(r, 2500));
    const fresh = R.info.programs.filter(p => !keys0.has(p.cacheKey));
    return { label: ${JSON.stringify(label)}, n: fresh.length, names: fresh.map(p => p.name || '(sem nome)') };`, 90000).then(r => r.r);
  const out = {};
  out.sombraAquecida = await step('sombra do spot da lanterna (castShadow) por 1,5 s, sem acender', `const L = []; app.engine.scene.traverse(o => { if (o.isSpotLight && o.name.startsWith('lanterna:')) { L.push(o); o.castShadow = true; } }); await new Promise(r => setTimeout(r, 1500)); for (const o of L) o.castShadow = false;`);
  out.on = await step('acende (liga)', `await st.updateEntity(window.__tok, { 'gear.flashlight.on': true, 'gear.flashlight.onAt': Date.now() });`);
  out.off = await step('apaga', `await st.updateEntity(window.__tok, { 'gear.flashlight.on': false });`);
  out.on2 = await step('acende 2ª', `await st.updateEntity(window.__tok, { 'gear.flashlight.on': true, 'gear.flashlight.onAt': Date.now() });`);
  return out;
};
