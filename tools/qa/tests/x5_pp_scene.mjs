// V8 P-PIPE (4.1a) — NA MESA: bonecos de verdade numa cena (padrão, aleatório, centauro, Vanguarda), mede na geometria do token o tamanho aparente do
// corpo (altura do plano ÷ altura do quadro; tem de bater com o tamanho do token ±3%) e a posição dos pés (parte de baixo do plano = −folga do quadro),
// em parado e deitado; tira captura de perto. Saída: <out>/scene.png + resultado.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const ev = async (code, t = 180000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  out.made = await ev(`
    const app = window.vtt, st = app.store;
    const { createEntity, createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'Quadro P-PIPE' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(sc.id, { 'vision.fogOfWar': false, 'environment.timeOfDay': 12, 'environment.timeSpeed': 0, 'grid.visible': true });
    const C = await import('/js/characters/catalog.js'); const { dollTokenSize } = await import('/js/characters/dollMedia.js');
    const DR = await import('/js/dnd/races.js'), LK = await import('/js/dnd/look.js'), FR = await import('/js/characters/warFactionRecipe.js');
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    let cent = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); cent.seed = 4242; cent = LK.applyRaceLook(cent, DR.resolveRace('centauro', null), { rnd }); cent.clothes.top = { id: 'tshirt', color: '#7a8fb0' };
    const recs = { padrao: C.normalize(C.DEFAULT_RECIPE), hm: C.randomRecipe(11, { base: 'masc' }), hf: C.randomRecipe(12, { base: 'fem' }), cent: C.normalize(cent), vg: FR.factionUnitRecipe('vanguarda', 'escudeiro', { order: FR.VG_ORDERS[0].id, k: 0, seed: 9100 }), sc: FR.factionUnitRecipe('sucata', 'chefe', { k: 0, seed: 9100 }) };
    window.__pp = { ids: {} };
    const ents = Object.entries(recs).map(([k, r], i) => { r = C.normalize(r); const e = createEntity('token', { name: k, position: [(i - 2.5) * 2.2, 0, 0], facing: Math.PI / 2, showName: false, npc: { role: 'citizen', seed: i }, media: { type: 'doll', recipe: r }, size: dollTokenSize(r), noSheet: true }); window.__pp.ids[k] = e.id; return e; });
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 9000));
    return ents.length;`, 240000);
  const measure = async (tag) => ev(`
    const app = window.vtt; const rows = {};
    for (const [k, id] of Object.entries(window.__pp.ids)) {
      const v = [...app.scenes.views.values()].find(x => x.e && x.e.name === k); if (!v?.mesh) { rows[k] = { err: 'sem malha', hasView: !!v, id, nviews: app.scenes.views.size, mesh: v ? String(v.mesh) : null, model: v ? String(v.model) : null, custom: v?.custom ? Object.keys(v.custom) : null }; continue; }
      const ctl = v.custom?.controller; const sp = ctl?.spec; v.mesh.updateWorldMatrix(true, false); v.root.updateWorldMatrix(true, false);
      v.mesh.geometry.computeBoundingBox(); const bb = v.mesh.geometry.boundingBox; const sy = v.mesh.matrixWorld.getMaxScaleOnAxis();
      const hMesh = (bb.max.y - bb.min.y) * sy, wMesh = (bb.max.x - bb.min.x) * sy;
      const y0 = v.mesh.localToWorld(bb.min.clone()).y - v.root.getWorldPosition(bb.min.clone().set(0, 0, 0)).y;
      const sz = v.e.size; const bodyNow = hMesh / sp.u, bodyOld = sz[1] / 1.25;
      rows[k] = { spec: sp.key, size: sz, hMesh: +hMesh.toFixed(3), wMesh: +wMesh.toFixed(3), bodyNow: +bodyNow.toFixed(4), bodyOld: +bodyOld.toFixed(4), ratio: +(bodyNow / bodyOld).toFixed(4), feetY: +(-y0).toFixed(4), feetOld: +(0.025 / 1.25 * sz[1]).toFixed(4), feetExp: +(sp.g / 1.25 * sz[1]).toFixed(4), lod: ctl.lod, anim: ctl.curAnim };
    }
    return rows;`);
  out.idle = await measure('idle');
  await page.screenshot({ path: `${outDir}/scene-1.png` });
  await ev(`const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 2.2, 7); app.cameras.controls.target.set(0, 1.0, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 4000)); return 1;`);
  await page.screenshot({ path: `${outDir}/scene-2.png` });
  out.lie = await ev(`
    const app = window.vtt; for (const id of Object.values(window.__pp.ids)) { try { await app.store.updateEntity([...app.scenes.views.values()].find(x => x.e && x.e.name === Object.keys(window.__pp.ids).find(n => window.__pp.ids[n] === id))?.e.id || id, { pose: 'lie' }); } catch (e) {} }
    await new Promise(r => setTimeout(r, 5000)); return 1;`).then(() => measure('lie'));
  await page.screenshot({ path: `${outDir}/scene-3.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  const ok = r => Object.values(r).every(x => !x.err && Math.abs(x.ratio - 1) <= 0.03);
  out.pass = out.made >= 6 && ok(out.idle) && !out.errors.length;
  return out;
};
