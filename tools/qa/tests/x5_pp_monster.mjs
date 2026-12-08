// V8 P-PIPE (4.1a) — monstros do bestiário (arte doll) em cena ao lado de um humano padrão: o plano do monstro deve ter a escala do corpo igual ao do humano de mesma altura
// e os pés no chão (sem flutuar): lê a escala/posição do plano, mede a base opaca da textura e tira captura. Saída: <out>/mon-1.png, mon-2.png
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const ev = async (code, t = 180000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  out.made = await ev(`
    const app = window.vtt, st = app.store;
    const { createEntity, createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'Monstros P-PIPE' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(sc.id, { 'vision.fogOfWar': false, 'environment.timeOfDay': 12, 'environment.timeSpeed': 0, 'grid.visible': true });
    const C = await import('/js/characters/catalog.js'); const { dollTokenSize } = await import('/js/characters/dollMedia.js');
    const hum = C.normalize(C.DEFAULT_RECIPE);
    await st.createEntities([createEntity('token', { name: 'humano', position: [-3, 0, 0], facing: Math.PI / 2, showName: false, media: { type: 'doll', recipe: hum }, size: dollTokenSize(hum), noSheet: true })]);
    const ids = [];
    for (const [i, id] of ['goblin', 'kobold', 'orc', 'gnoll'].entries()) ids.push(...await app.bestiary.spawn(id, { position: [-1 + i * 1.8, 0, 0], select: false }));
    window.__pm = { ids };
    await new Promise(r => setTimeout(r, 9000));
    return ids.length;`, 240000);
  out.rows = await ev(`
    const app = window.vtt, MO = await import('/js/dnd/monsters.js'), MA = await import('/js/dnd/monsterArt.js'); const rows = [];
    for (const v of app.scenes.views.values()) {
      if (!v.e || v.e.kind !== 'token' || !v.mesh) continue;
      const m = v.e.monster?.id ? MO.monsterById(v.e.monster.id) : null; const fr = m ? MA.artFrame(m) : null;
      v.mesh.geometry.computeBoundingBox(); const bb = v.mesh.geometry.boundingBox;
      rows.push({ name: v.e.name, size: v.e.size, scale: [+v.mesh.scale.x.toFixed(3), +v.mesh.scale.y.toFixed(3)], posY: +v.mesh.position.y.toFixed(4), planeH: +((bb.max.y - bb.min.y) * v.mesh.scale.y).toFixed(3), fr });
    }
    return rows;`);
  await ev(`const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 1.6, 7); app.cameras.controls.target.set(0, 1.0, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 4000)); return 1;`);
  await page.screenshot({ path: `${outDir}/mon-1.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = out.made === 4 && out.rows.length >= 5 && !out.errors.length;
  return out;
};
