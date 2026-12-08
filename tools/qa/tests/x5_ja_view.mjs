// V8 (J-A) — visualizador de peças soltas: cria props numa cena nova (chão de grama) e tira fotos.
// Env: SPEC='[{"p":"pack:pagoda","at":[0,0,0],"params":{"floors":5}}]'  CAMS='[[px,py,pz,tx,ty,tz,"nome"]]'  SKY=afternoon TOD=15  SNOW=0
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const spec = JSON.parse(process.env.SPEC || '[{"p":"pack:pagoda","at":[0,0,0],"params":{"floors":5}}]');
  const cams = JSON.parse(process.env.CAMS || '[[9,5,12,0,5,0,"a"]]');
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); return 1;`);
  const r = await ev(page, `
    const app = window.vtt, st = app.store, G = await import('/js/engine/generators.js'), { createEntity } = await import('/js/shared/entities.js');
    await __t2.clear();
    const ents = [G.terrainEntity(80, [{ op: 'fill', layer: 'grass' }], { density: 3, height: 0.3 })];
    for (const s of ${JSON.stringify(spec)}) ents.push(createEntity('prop', { name: s.p, primitive: s.p, params: s.params || {}, position: s.at || [0, 0, 0], rotation: [0, s.rot || 0, 0], collider: 'none', noCompanions: true }));
    await st.createEntities(ents);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true, 'environment.skyPreset': ${JSON.stringify(process.env.SKY || 'afternoon')}, 'environment.timeOfDay': ${+(process.env.TOD || 15)}, 'environment.timeSpeed': 0 });
    const s = await __d2.settle(2500);
    return { pending: s.pending, info: __d2.info() };`, 240000);
  const out = { r, shots: [] };
  for (const [px, py, pz, tx, ty, tz, name] of cams) {
    await ev(page, `__t2.cam(${px}, ${py}, ${pz}, ${tx}, ${ty}, ${tz}); await __t2.frames(30); return 1;`);
    await page.screenshot({ path: `${outDir}/${name}.png` });
    out.info = await ev(page, `return __d2.info();`);
    out.shots.push(name);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length;
  return out;
};
