// V5-Q2 — trava ao criar o caminhão de bombeiros / hidrante e ao ligar o jato, a sirene e o vazamento? Vila pequena,
// câmera parada; mede o pior quadro e os programas de shader novos em cada passo (modelo: spawnhitch.mjs). Q=ultra
// para o preset ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const out = {};
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    const C = app.characters;
    await st.createEntities([createEntity('token', { name: 'Bombeira', position: [2, 0, 6], facing: Math.PI / 2, media: C.media(C.DEFAULT_RECIPE), size: C.tokenSize(C.DEFAULT_RECIPE), collider: { radius: 0.25, height: 1.7 } })]);
    await new Promise(r => setTimeout(r, 9000));
    app.cameras.setMode('orbit'); app.engine.camera.position.set(14, 9, 18); app.cameras.controls.target.set(2, 0, 6); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 2000));
    return { programs: app.engine.renderer.info.programs.length };`, 150000)).r;
  const measure = (label, code) => mainEval(page, `
    const app = window.vtt, st = app.store;
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const p0 = app.engine.renderer.info.programs.length;
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1000));
    const before = ts.length;
    const res = await (async () => { ${code} })();
    await new Promise(r => setTimeout(r, 3500));
    stop = true;
    const pre = ts.slice(2, before), post = ts.slice(before);
    const mx = a => Math.round(Math.max(...a));
    return { label: ${JSON.stringify(label)}, preMax: mx(pre), postMax: mx(post), slow: post.filter(x => x > 100).length, newPrograms: app.engine.renderer.info.programs.length - p0, res };`, 90000).then(r => (r.ok ? r.r : r));
  const tokId = `Object.values(st.scene.entities).find(e => e.name === 'Bombeira').id`;
  out.truck = await measure('caminhão de bombeiros (1º da sessão)', `const e = primitiveEntities('veh:firetruck', [6, 0, 2], { noCompanions: true }); e[0].name = 'Caminhão'; await st.createEntities(e); for (let i = 0; i < 160; i++) { await new Promise(r => setTimeout(r, 100)); const v = app.scenes.view(e[0].id); if (v?.content) return { visibleAt: i * 100 }; } return { visibleAt: null };`);
  out.hydrant = await measure('hidrante', `const e = primitiveEntities('pack:fire-hydrant', [-2, 0, 4]); e[0].name = 'Hidrante'; await st.createEntities(e); return true;`);
  const truck = `Object.values(st.scene.entities).find(e => e.name === 'Caminhão')`;
  out.hose = await measure('pegar a mangueira (tubo aparece)', `const T = ${truck}; await st.updateEntity(${tokId}, { position: [6.6, 0, -2.6] }); await app.firewater.takeHose(st.entity(${tokId}), T); await st.moveToken(${tokId}, [3, 0, 2], Math.PI); return !!st.entity(${tokId}).nozzle;`);
  out.jetOn = await measure('abrir o jato', `await app.firewater.aimAt(st.entity(${tokId}), [-4, 0, 2], true); return st.entity(${tokId}).nozzle?.on;`);
  out.siren = await measure('sirene + giroflex', `const T = ${truck}; await st.interact(T.id, 'siren', 'wail').catch(e => String(e)); return true;`);
  out.leak = await measure('hidrante aberto (jorro + água espalhando)', `const H = Object.values(st.scene.entities).find(e => e.name === 'Hidrante'); await app.socket.request('fw.hydrant', { sceneId: st.viewSceneId, id: H.id, op: 'open' }); return true;`);
  await page.screenshot({ path: `${outDir}/q2-perf${process.env.Q ? '-' + process.env.Q : ''}.png` });
  // o 1º caminhão compila os próprios materiais em paralelo antes de aparecer (PropView.warmObject); o que nasce em jogo
  // (mangueira, jato, sirene, vazamento) não pode compilar nada nem travar
  out.pass = ['hose', 'jetOn', 'siren', 'leak'].every(k => out[k]?.newPrograms === 0 && out[k]?.slow === 0) && ['truck', 'hydrant'].every(k => (out[k]?.slow ?? 9) <= 1);
  return out;
};
