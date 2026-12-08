// V8 P-PIPE (4.1a) — token deitado/morto: humano padrão, centauro e Vanguarda em 'lie' e 'dead' (cadáver). Mede, no mundo, os 4 cantos do plano do token
// (altura mínima/máxima acima do chão, centro e extensão horizontais em relação ao ponto do token) e tira captura em 3ª pessoa. OLD=1 liga o quadro antigo
// (PP.frame/cel off, sem workers) para comparar número e imagem. Saída: <out>/lying-<pose>[-old].png + resultado.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const ev = async (code, t = 180000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const OLD = !!process.env.OLD;
  await ev(`
    const app = window.vtt, st = app.store;
    const { createEntity, createScene } = await import('/js/shared/entities.js');
    const FM = await import('/js/characters/framing.js'), DM = await import('/js/characters/dollMedia.js');
    if (${OLD}) { const S = DM.service(); for (const W of [...(S.workers || [])]) S._dropWorker(W); S.clear(); FM.PP.frame = false; FM.PP.cel = false; }
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'Deitado P-PIPE' }) });
    st.viewScene(sc.id); await new Promise(r => setTimeout(r, 1500));
    await st.updateScene(sc.id, { 'vision.fogOfWar': false, 'environment.timeOfDay': 12, 'environment.timeSpeed': 0, 'grid.visible': true });
    const C = await import('/js/characters/catalog.js'); const { dollTokenSize } = await import('/js/characters/dollMedia.js');
    const DR = await import('/js/dnd/races.js'), LK = await import('/js/dnd/look.js'), FR = await import('/js/characters/warFactionRecipe.js');
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    let cent = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); cent.seed = 4242; cent = LK.applyRaceLook(cent, DR.resolveRace('centauro', null), { rnd }); cent.clothes.top = { id: 'tshirt', color: '#7a8fb0' };
    const recs = { padrao: C.normalize(C.DEFAULT_RECIPE), cent: C.normalize(cent), vg: C.normalize(FR.factionUnitRecipe('vanguarda', 'escudeiro', { order: FR.VG_ORDERS[0].id, k: 0, seed: 9100 })) };
    const ents = Object.entries(recs).map(([k, r], i) => createEntity('token', { name: k, position: [(i - 1) * 3.2, 0, 0], facing: Math.PI / 2, showName: false, media: { type: 'doll', recipe: r }, size: dollTokenSize(r), noSheet: true }));
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 9000));
    app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 3.2, 7.5); app.cameras.controls.target.set(0, 0.3, 0); app.cameras.controls.update();
    return ents.length;`, 240000);
  const measure = () => ev(`
    const app = window.vtt; const rows = {};
    for (const k of ['padrao', 'cent', 'vg']) {
      const v = [...app.scenes.views.values()].find(x => x.e && x.e.name === k); if (!v?.mesh) { rows[k] = { err: 'sem malha' }; continue; }
      const ctl = v.custom?.controller; v.mesh.updateWorldMatrix(true, false); v.root.updateWorldMatrix(true, false);
      v.mesh.geometry.computeBoundingBox(); const bb = v.mesh.geometry.boundingBox, THREE_V = v.mesh.position.constructor;
      const root = v.root.getWorldPosition(new THREE_V());
      let ymin = 1e9, ymax = -1e9, xmin = 1e9, xmax = -1e9, zmin = 1e9, zmax = -1e9;
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) { const p = v.mesh.localToWorld(new THREE_V(x, y, 0)); ymin = Math.min(ymin, p.y); ymax = Math.max(ymax, p.y); xmin = Math.min(xmin, p.x); xmax = Math.max(xmax, p.x); zmin = Math.min(zmin, p.z); zmax = Math.max(zmax, p.z); }
      const sz = v.e.size; const r = n => +n.toFixed(3);
      rows[k] = { spec: ctl?.spec?.key, anim: ctl?.curAnim, size: sz, yMin: r(ymin - root.y), yMax: r(ymax - root.y), cx: r((xmin + xmax) / 2 - root.x), cz: r((zmin + zmax) / 2 - root.z), ex: r(xmax - xmin), ez: r(zmax - zmin), u: ctl?.spec?.u, g: ctl?.spec?.g, w: ctl?.spec?.w };
    }
    return rows;`);
  const out = { old: OLD };
  for (const pose of ['lie', 'dead']) {
    await ev(`
      const app = window.vtt;
      for (const k of ['padrao', 'cent', 'vg']) { const v = [...app.scenes.views.values()].find(x => x.e && x.e.name === k); if (v) await app.store.updateEntity(v.e.id, { pose: '${pose}' }); }
      await new Promise(r => setTimeout(r, 6000)); return 1;`);
    out[pose] = await measure();
    await page.screenshot({ path: `${outDir}/lying-${pose}${OLD ? '-old' : ''}.png` });
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = !out.errors.length && ['lie', 'dead'].every(p => Object.values(out[p]).every(x => !x.err));
  return out;
};
