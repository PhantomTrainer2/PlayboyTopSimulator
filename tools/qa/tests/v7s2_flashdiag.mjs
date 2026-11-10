// V7-S2 diagnóstico: quais programas de shader nascem quando a lanterna acende pela 1ª vez (nome e chave de cache).
// Mesmo cenário do v5l_hitch (vila noturna, token com lanterna desligada). Q=ultra para o preset ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const out = {};
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22 });
    const r = await st.createEntities([createEntity('token', { name: 'Lanterna', position: [0, 0, 0], facing: 0,
      gear: { flashlight: { on: false, battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' } } })]);
    window.__tok = r.ids[0];
    const c = await st.createEntities([createEntity('prop', { name: 'Carro H', primitive: 'veh:sedan', position: [4, 0, 3], rotation: [0, 0.4, 0] })]);
    window.__car = c.ids[0];
    ${process.env.NOCARWAIT ? '' : `// espera o carro estar pronto (modelo de veículo chega depois da criação): senão a compilação dele cai no 1º 'liga'
    for (let i = 0; i < 150; i++) { const v = app.scenes.view(window.__car); if (v && v.root.children.length && v.root.visible) break; await new Promise(r => setTimeout(r, 200)); }`}
    await new Promise(r => setTimeout(r, 8000));
    return { programs: app.engine.renderer.info.programs.length };`, 120000)).r;
  // snapshot das chaves antes; depois de acender mostra as novas com nome e pedaços da chave
  out.diff = (await mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer;
    const keys0 = new Set(R.info.programs.map(p => p.cacheKey));
    const lights = []; app.engine.scene.traverse(o => { if (o.isLight && o.visible) lights.push(o.type + (o.castShadow ? '*' : '') + (o.intensity > 0 ? '+' : '0') + ':' + (o.name || '')); });
    ${process.env.NOON ? '' : "await st.updateEntity(window.__tok, { 'gear.flashlight.on': true, 'gear.flashlight.onAt': Date.now() });"}
    await new Promise(r => setTimeout(r, 2500));
    const fresh = R.info.programs.filter(p => !keys0.has(p.cacheKey));
    const lightsAfter = []; app.engine.scene.traverse(o => { if (o.isLight && o.visible) lightsAfter.push(o.type + (o.castShadow ? '*' : '') + (o.intensity > 0 ? '+' : '0') + ':' + (o.name || '')); });
    const changed = {};
    for (const p of R.info.programs) { if (keys0.has(p.cacheKey)) continue; }
    return {
      n: fresh.length,
      fresh: fresh.map(p => ({ name: p.name, usedTimes: p.usedTimes, key: String(p.cacheKey).slice(0, 4000) })),
      lightsBefore: lights.length, lightsAfter: lightsAfter.length,
      lightsBeforeList: lights.slice(0, 40).join(' '), lightsAfterList: lightsAfter.slice(0, 40).join(' '),
      warmedKeysSample: [...keys0].slice(0, 0)
    };`, 90000)).r;
  return out;
};
