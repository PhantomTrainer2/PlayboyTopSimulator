// V5 pacote M — item 106: arbusto do catálogo ('pack:bush') desenhado pela floresta instanciada. Criado pelo catálogo,
// perene/caducifólio por params.kind, cor própria, clicável (raio acerta o alvo), segue quando move, some quando apaga,
// cena antiga (params { seed, color } padrão) continua abrindo; queimado vira galhos pretos (wreck 'burnt', não some).
import { joinAsGM } from '../lib.mjs';
import { setup, ev, sleep, shot } from './v5m_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await setup(page, { Q: 'alta', hour: 13 });
  const out = {};
  out.ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const a = primitiveEntities('pack:bush', [0, 0, 0]);
    const b = primitiveEntities('pack:bush', [2, 0, 0]); b[0].params = { ...b[0].params, kind: 'evergreen', color: '#7a3fb0' };
    const c = primitiveEntities('pack:bush', [4, 0, 0]); c[0].params = { ...c[0].params, kind: 'deciduous', size: 1.6 };
    const old = createEntity('prop', { name: 'Arbusto', primitive: 'pack:bush', params: { seed: 3, color: '#3d6b2f' }, position: [-2, 0, 0], rotation: [0, 0, 0], collider: 'box' });
    await st.createEntities([...a, ...b, ...c, old]);
    await new Promise(r => setTimeout(r, 2500));
    return Object.values(st.scene.entities).filter(e => e.primitive === 'pack:bush').sort((x, y) => x.position[0] - y.position[0]).map(e => e.id);`);
  const [oldId, aId, bId, cId] = out.ids;
  out.recs = await ev(page, `const f = window.vtt.nature.forest; return ${JSON.stringify(out.ids)}.map(id => { const r = f.byEntity.get(id); return r ? { species: r.species, shrub: r.shrub, H: +r.realH.toFixed(2), leaf: r.leafColor, x: +r.pos.x.toFixed(2), batch: !!r.batch } : null; });`);
  // clique: raio da câmera até o arbusto acerta o alvo dele
  out.pick = await ev(page, `
    const app = window.vtt, THREE = (await import('three'));
    app.cameras.setMode('orbit'); app.engine.camera.position.set(1, 3, 7); app.cameras.controls.target.set(1, 0.4, 0); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 500));
    const v = app.scenes.view('${aId}'); const rc = new THREE.Raycaster(); const cam = app.engine.camera;
    rc.set(cam.position.clone(), new THREE.Vector3(0, 0.45, 0).sub(cam.position).normalize());
    const hits = rc.intersectObjects(v.pickables, true);
    return { pickables: v.pickables.length, hit: hits.length > 0 };`);
  await shot(page, `${outDir}/bush_catalogo.png`, [1, 2.2, 5.5], [1, 0.5, 0], 800);
  // move e apaga
  await ev(page, `await window.vtt.store.updateEntity('${aId}', { position: [0, 0, 3] }); return 1;`);
  await sleep(800);
  out.moved = await ev(page, `const r = window.vtt.nature.forest.byEntity.get('${aId}'); return r ? [+r.pos.x.toFixed(2), +r.pos.z.toFixed(2)] : null;`);
  await ev(page, `await window.vtt.store.deleteEntities ? await window.vtt.store.deleteEntities(['${cId}']) : await window.vtt.socket.request('entity.delete', { sceneId: window.vtt.store.viewSceneId, ids: ['${cId}'] }); return 1;`);
  await sleep(800);
  out.deleted = await ev(page, `return !window.vtt.nature.forest.byEntity.has('${cId}');`);
  // fogo: arbusto queima até sobrar galho preto (não some)
  await ev(page, `await window.vtt.socket.request('destr.flags', { sceneId: window.vtt.store.viewSceneId, ids: ['${bId}'], flammable: 0.9, burnTime: 6 }); await window.vtt.destruction.ignite('${bId}', true); return 1;`);
  await sleep(3500);
  await shot(page, `${outDir}/bush_queimando.png`, [1, 2.2, 5.5], [1, 0.5, 0], 200);
  await sleep(6000);
  out.burnt = await ev(page, `const app = window.vtt; const e = app.store.entity('${bId}'); const r = app.nature.forest.byEntity.get('${bId}'); return { wreck: e.wreck?.s || null, visible: r?.visible, level: r ? app.nature.forest.burnLevel(r) : null };`);
  await shot(page, `${outDir}/bush_queimado.png`, [1, 2.2, 5.5], [1, 0.5, 0], 400);
  out.checks = {
    criados: out.recs.every(Boolean) && out.recs.every(r => r.shrub && r.batch),
    tipo: out.recs[2].species === 'boxwood' && out.recs[2].leaf === '#7a3fb0' && out.recs[3].species === 'bush' && out.recs[3].H > 1.4,
    antigo: !!out.recs[0],
    clique: out.pick.hit,
    move: out.moved && out.moved[1] === 3,
    apaga: out.deleted,
    queimado: out.burnt.wreck === 'burnt' && out.burnt.visible === true && out.burnt.level === 1,
  };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
