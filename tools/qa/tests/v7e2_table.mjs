// V7 pacote E2 (item 46) — bonecos NA MESA: ~24 personagens (padrão, aleatórios, NPCs de cidade, easter eggs) numa cena,
// fotos com a câmera tática (de cima) e de perto (altura de 3ª pessoa), de dia e de noite. OLD=1 serve a aparência
// antiga (antes do E2) para comparar. Saída: e2t-<TAG>-{tatica,perto,lado}-{dia,noite}.png
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const TAG = process.env.TAG || (process.env.OLD ? 'antes' : 'depois');
  if (process.env.OLD) { const { routeOld } = await import('./v7e2_lib.mjs'); await routeOld(page); }
  await joinAsGM(page, base);
  const ev = async (code, t = 180000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  out.made = await ev(`
    const app = window.vtt, st = app.store;
    const { createEntity, createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'Elenco E2' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(sc.id, { 'vision.fogOfWar': false, 'environment.timeOfDay': 12, 'environment.timeSpeed': 0, 'grid.visible': true });
    const C = await import('/js/characters/catalog.js'); const { dollTokenSize } = await import('/js/characters/dollMedia.js');
    const { EGG_CHARS } = await import('/js/npc/eggCatalog.js'), { eggRecipe } = await import('/js/npc/easterEggs.js');
    const recs = [C.normalize(C.DEFAULT_RECIPE)];
    for (const s of [11, 22, 33, 44, 55, 66, 77, 88, 99]) recs.push(C.randomRecipe(s, { era: s % 3 ? 'moderno' : 'medieval' }));
    for (const s of [5, 9]) recs.push(C.randomRecipe(s, { era: 'medieval' }));
    for (const id of ['house', 'chase', 'jane', 'sherlock', 'cuddy', 'lisbon', 'lucifer', 'ezio', 'altair', 'vanpelt', 'wilson', 'evie']) recs.push(eggRecipe(id, C));
    const ents = recs.map((r, i) => createEntity('token', { name: r.name || ('NPC ' + i), position: [((i % 8) - 3.5) * 1.3, 0, Math.floor(i / 8) * 2.2], facing: Math.PI / 2 + (i % 3 - 1) * 0.5, showName: false, npc: { role: 'citizen', seed: i }, media: { type: 'doll', recipe: r }, size: dollTokenSize(r), noSheet: true }));
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 9000));
    return ents.length;`, 240000);
  const shot = async (name, cam, wait = 3000) => {
    await ev(`const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${cam[0]}, ${cam[1]}, ${cam[2]}); app.cameras.controls.target.set(${cam[3]}, ${cam[4]}, ${cam[5]}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); return 1;`);
    await page.screenshot({ path: `${outDir}/e2t-${TAG}-${name}.png` });
  };
  for (const [when, tod] of [['dia', 12], ['noite', 21.5]]) {
    await ev(`await window.vtt.store.updateScene(window.vtt.store.scene.id, { 'environment.timeOfDay': ${tod} }); await new Promise(r => setTimeout(r, 1500)); return 1;`);
    await shot(`tatica-${when}`, [0, 11, 12, 0, 0, 2.2]);
    await shot(`perto-${when}`, [-2.6, 1.7, 3.6, -2.6, 1.0, 0]);
    await shot(`lado-${when}`, [3.2, 1.6, 6.4, 3.2, 1.0, 2.2]);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = out.made >= 24 && !out.errors.length;
  return out;
};
