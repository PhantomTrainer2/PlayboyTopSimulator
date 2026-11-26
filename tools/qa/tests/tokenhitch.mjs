// Trava ao criar o 1º token numa cena vazia? Mede pior quadro e programas de shader novos ao criar: 1º token comum,
// 2º token comum, 1º personagem pintado (boneco do criador), e um monstro do bestiário. Q=ultra para o preset ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const out = {};
  out.setup = (await mainEval(page, `
    const app = window.vtt;
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await new Promise(r => setTimeout(r, Number(${JSON.stringify(process.env.WAIT || '12000')})));
    return { programs: app.engine.renderer.info.programs.length, ents: Object.keys(app.store.scene?.entities || {}).length };`, 60000)).r;
  // K6: espera o assentamento real (overlay "Preparando gráficos" some) antes do 1º passo medido; NOWAIT=1 = modo antigo
  out.wait = await settleWarm(page);
  const spawn = (label, make) => mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const p0 = app.engine.renderer.info.programs.length;
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1000));
    const before = ts.length;
    const t0 = performance.now();
    const ent = await (async () => { ${make} })();
    const r = await st.createEntities([ent]);
    const id = r.ids[0];
    let visibleAt = null;
    for (let i = 0; i < 60 && visibleAt == null; i++) { await new Promise(r => setTimeout(r, 100)); const v = app.scenes.view(id); if (v && v.root.visible) visibleAt = Math.round(performance.now() - t0); }
    await new Promise(r => setTimeout(r, 2500));
    stop = true;
    const pre = ts.slice(2, before), post = ts.slice(before);
    const mx = a => Math.round(Math.max(...a));
    return { label: ${JSON.stringify(label)}, preMax: mx(pre), postMax: mx(post), slow: post.filter(x => x > 100).length, newPrograms: app.engine.renderer.info.programs.length - p0, visibleAt };`, 90000).then(r => r.ok ? r.r : r);
  out.tok1 = await spawn('1º token comum', `return createEntity('token', { name: 'A', position: [0, 0, 0] });`);
  out.tok2 = await spawn('2º token comum', `return createEntity('token', { name: 'B', position: [2, 0, 0] });`);
  out.monster = await spawn('monstro do bestiário', `
    const B = await import('/js/dnd/monsters.js').catch(() => null);
    const list = B && (B.MONSTERS || B.default || Object.values(B).find(v => Array.isArray(v)));
    const m = Array.isArray(list) ? list.find(x => /goblin/i.test(x.id || x.name)) || list[0] : null;
    return app.bestiary?.tokenFor?.(m?.id || 'goblin', [4, 0, 0]) || createEntity('token', { name: 'Goblin', position: [4, 0, 0] });`);
  await page.screenshot({ path: `${outDir}/tokenhitch.png` });
  // PASS (critério explícito): em CADA criação de token medida, zero programas de shader novos, nenhum quadro lento
  // (> 100 ms) depois da criação, e o token ficou visível. Sem 'pass' o regresso marcava sem-pass.
  out.pass = [out.tok1, out.tok2, out.monster].every(s => s && s.newPrograms === 0 && s.slow === 0 && s.postMax <= 100 && s.visibleAt != null);
  return out;
};
