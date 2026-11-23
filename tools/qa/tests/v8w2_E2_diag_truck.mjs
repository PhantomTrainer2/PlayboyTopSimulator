import { joinAsGM } from '../lib.mjs';
import { ev, sleep } from './v5d_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const id = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('prop', { name: 'Caminhao', primitive: 'veh:truck', position: [9, 0, 0], rotation: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 2000));
    const id = Object.values(st.scene.entities).find(e => e.name === 'Caminhao')?.id;
    for (let i = 0; i < 160 && !app.vehicles.manager.metaOf(id); i++) await new Promise(r => setTimeout(r, 250));
    return id;`, 120000);
  const probe = () => ev(page, `
    const app = window.vtt, mgr = app.vehicles.manager, id = ${JSON.stringify(id)};
    const rt = mgr.rt.get(id), P = mgr.handleOf(id)?.parts || {}, root = app.scenes.view(id)?.root;
    const cam = app.cameras.camera, c = app.cameras.controls;
    const out = { camPos: cam.position.toArray().map(v => +v.toFixed(2)), target: c.target.toArray().map(v => +v.toFixed(2)), mode: app.cameras.mode, fov: cam.fov, near: cam.near, far: cam.far };
    if (rt?.engMesh) { const bb = new (rt.engMesh.geometry.boundingBox ? Object.getPrototypeOf(rt.engMesh.geometry.boundingBox).constructor : Object)(); }
    const THREE_Box = rt?.engMesh ? rt.engMesh.geometry.boundingBox : null;
    if (rt?.engMesh) { rt.engMesh.geometry.computeBoundingBox(); const b = rt.engMesh.geometry.boundingBox; out.engLocal = { min: b.min.toArray().map(v=>+v.toFixed(2)), max: b.max.toArray().map(v=>+v.toFixed(2)) }; out.engVisible = rt.engMesh.visible; out.engParent = rt.engMesh.parent?.name || rt.engMesh.parent?.type; out.engWorldPos = rt.engMesh.getWorldPosition(new (cam.position.constructor)()).toArray().map(v=>+v.toFixed(2)); out.hasColor = !!rt.engMesh.geometry.attributes.color; out.normals = !!rt.engMesh.geometry.attributes.normal; out.mat = rt.engMesh.material.type; }
    out.hoodVisible = P.hood ? P.hood.visible : null; out.hood = app.store.entity(id)?.vehicle?.hood;
    out.rootPos = root ? root.position.toArray().map(v=>+v.toFixed(2)) : null;
    out.rootRot = root ? root.rotation.y : null;
    out.metaBay = mgr.metaOf(id)?.engineBay || null;
    return out;`, 60000);
  const r = { before: await probe() };
  await ev(page, `const app = window.vtt; return await app.vehicles.inspectEngine(${JSON.stringify(id)});`, 60000).catch(e => String(e));
  await sleep(3000);
  r.open = await probe();
  await page.screenshot({ path: `${outDir}/diag-truck-open.png` });
  return r;
};
