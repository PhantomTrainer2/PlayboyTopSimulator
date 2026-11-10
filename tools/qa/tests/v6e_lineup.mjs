// V6 pacote E (item 26) — fila com todos os personagens easter egg (boneco com a receita de cada um), para conferir a
// aparência de frente e de lado. Prints: e-lineup-modernos.png, e-lineup-ac.png, e-lineup-lado.png
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const ev = async (code, t = 120000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  out.made = await ev(`
    const app = window.vtt, st = app.store;
    const { createEntity, createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'Elenco' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(sc.id, { 'vision.fogOfWar': false, 'environment.timeOfDay': 12, 'environment.timeSpeed': 0, 'grid.visible': false });
    const { EGG_CHARS, EGG_SERIES } = await import('/js/npc/eggCatalog.js'), { eggRecipe } = await import('/js/npc/easterEggs.js');
    const C = await import('/js/characters/catalog.js'); const { dollTokenSize } = await import('/js/characters/dollMedia.js');
    const ents = [];
    const rows = [Object.keys(EGG_CHARS).filter(id => EGG_CHARS[id].series !== 'assassins'), EGG_SERIES.assassins.cast];
    rows.forEach((ids, j) => ids.forEach((id, i) => {
      const r = eggRecipe(id, C);
      ents.push(createEntity('token', { name: EGG_CHARS[id].name, position: [(i - (ids.length - 1) / 2) * 1.1, 0, j * 8], facing: Math.PI / 2, showName: true, npc: { role: 'citizen', egg: id, series: EGG_CHARS[id].series, seed: 1 }, media: { type: 'doll', recipe: r }, size: dollTokenSize(r), noSheet: true }));
    }));
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 8000));
    return ents.length;`, 180000);
  const shot = async (name, cam) => { await ev(`const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${cam[0]}, ${cam[1]}, ${cam[2]}); app.cameras.controls.target.set(${cam[3]}, ${cam[4]}, ${cam[5]}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 2500)); return 1;`); await page.screenshot({ path: `${outDir}/${name}.png` }); };
  await shot('e-lineup-modernos-a', [-4.4, 1.4, 6.0, -4.4, 1.0, 0]);
  await shot('e-lineup-modernos-b', [4.4, 1.4, 6.0, 4.4, 1.0, 0]);
  await shot('e-lineup-ac', [0, 1.4, 13.2, 0, 1.0, 8]);
  await shot('e-lineup-lado', [-11, 1.6, 2.5, -2, 1.0, 0]);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = out.made === 22 && !out.errors.length;
  return out;
};
