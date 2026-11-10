// V7 pacote E2 (item 46) — custo do boneco: (1) C.media(receita) (normalizar), (2) pintar um quadro (idle, frente) em
// 256/448/768 px para 30 receitas, (3) surgir 30 NPCs numa cena: tempo até todos terem o 1º quadro, pior quadro e
// quadros > 50 ms enquanto pintam, memória de textura (orçamento do serviço de quadros). OLD=1 = aparência antes do E2.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, msgs }) => {
  if (process.env.OLD) { const { routeOld } = await import('./v7e2_lib.mjs'); await routeOld(page); }
  await joinAsGM(page, base);
  const ev = async (code, t = 240000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = { old: !!process.env.OLD };
  out.paint = await ev(`
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const recs = []; for (let i = 0; i < 30; i++) recs.push(C.randomRecipe(1000 + i * 7, { era: i % 3 ? 'moderno' : 'medieval' }));
    let t0 = performance.now(); for (let k = 0; k < 7; k++) for (const r of recs) window.vtt.characters.media(r); const mediaMs = (performance.now() - t0) / 210;
    I.renderFrame(recs[0], { dir: 0, height: 448 }); // aquece
    const res = { mediaMs: +mediaMs.toFixed(3) };
    for (const H of [256, 448, 768]) { const t = performance.now(); for (const r of recs) I.renderFrame(r, { dir: 1, anim: 'walk', frame: 3, height: H }); res['frame' + H] = +((performance.now() - t) / recs.length).toFixed(2); }
    return res;`);
  out.spawn = await ev(`
    const app = window.vtt, st = app.store;
    const { createEntity, createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'Perf E2' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 2000));
    await st.updateScene(sc.id, { 'vision.fogOfWar': false, 'environment.timeOfDay': 12, 'environment.timeSpeed': 0 });
    app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 9, 11); app.cameras.controls.target.set(0, 0, 2); app.cameras.controls.update();
    const C = await import('/js/characters/catalog.js'); const { dollTokenSize } = await import('/js/characters/dollMedia.js');
    const ents = []; for (let i = 0; i < 30; i++) { const r = C.randomRecipe(5000 + i * 13, { era: 'moderno' }); ents.push(createEntity('token', { name: 'NPC ' + i, position: [((i % 6) - 2.5) * 1.4, 0, Math.floor(i / 6) * 1.6 - 2], facing: Math.PI / 2, npc: { role: 'citizen', seed: i }, media: { type: 'doll', recipe: r }, size: dollTokenSize(r), noSheet: true })); }
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1200));
    const before = ts.length;
    const svc = app.characters.stats();
    const t0 = performance.now();
    const res = await st.createEntities(ents);
    const ids = res.ids;
    let ready = null;
    for (let i = 0; i < 300 && ready == null; i++) {
      await new Promise(r => setTimeout(r, 50));
      const n = ids.filter(id => { const c = app.scenes.view(id)?.custom?.controller; return c && c.drawnKey; }).length;
      if (n === ids.length) ready = Math.round(performance.now() - t0);
    }
    await new Promise(r => setTimeout(r, 2500));
    stop = true;
    const post = ts.slice(before), pre = ts.slice(3, before);
    const s2 = app.characters.stats();
    return { readyMs: ready, preMax: Math.round(Math.max(...pre)), postMax: Math.round(Math.max(...post)), over50: post.filter(x => x > 50).length, frames: post.length, svcBefore: svc, svcAfter: s2 };`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 6);
  out.pass = !out.errors.length && out.spawn.readyMs != null;
  return out;
};
