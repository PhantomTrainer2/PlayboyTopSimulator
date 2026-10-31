// Diagnóstico: quais programas de shader nascem ao criar o 1º token numa cena vazia (nome do material, tipo de
// shader e trechos da chave de cache que indicam luzes/sombras). Q=ultra para o preset ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  return (await mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer;
    ${process.env.Q ? `const RR = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...RR.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await new Promise(r => setTimeout(r, 7000));
    const keys0 = new Set(R.info.programs.map(p => p.cacheKey));
    const names0 = {}; for (const p of R.info.programs) names0[p.name] = (names0[p.name] || 0) + 1;
    const lightsBefore = []; app.engine.scene.traverse(o => { if (o.isLight) lightsBefore.push(o.type + (o.castShadow ? '*' : '') + (o.visible ? '' : '(off)')); });
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('token', { name: 'A', position: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 4000));
    const lightsAfter = []; app.engine.scene.traverse(o => { if (o.isLight) lightsAfter.push(o.type + (o.castShadow ? '*' : '') + (o.visible ? '' : '(off)')); });
    const fresh = R.info.programs.filter(p => !keys0.has(p.cacheKey));
    const byName = {}; for (const p of fresh) byName[p.name] = (byName[p.name] || 0) + 1;
    // chaves: mostra os pedaços que mudam (numéricos de luz/sombra)
    const pick = k => (k.match(/(?:^|,)(\\d+)(?=,)/g) || []).slice(0, 0);
    const groups = {}; for (const p of fresh) { const k = p.cacheKey.split(',').slice(0, 2).join(',') + (p.cacheKey.includes('MeshNormal') ? ' N' : ''); groups[k] = (groups[k] || 0) + 1; }
    const sample = Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 25);
    // mesmo material já existia antes com outra chave? (= recompilação por estado de luz)
    const recompiledNames = Object.keys(byName).filter(n => names0[n]);
    return { before: R.info.programs.length - fresh.length, fresh: fresh.length, byName, recompiledNames, lightsBefore: lightsBefore.join(' '), lightsAfter: lightsAfter.join(' '), sample };`, 90000)).r;
};
