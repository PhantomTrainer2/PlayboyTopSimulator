// V7-Z (item 45): tanque de guerra ('veh:war-tank'). Pass = o tanque aparece com 2 assentos, um boneco entra como
// motorista, dirige para a frente com a tecla W (anda pelo menos 2 m), vira com A (gira o casco), a torre existe, o
// modelo tem até 3 000 triângulos e no máximo 3 malhas (casco, torre e o próprio grupo), sem erro de página.
// Prints: war-tank-side.png, war-tank-34.png.
import { joinAsGM } from '../lib.mjs';
import { ev, look, sleep } from './v5d_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const ids = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('prop', { name: 'Tanque', primitive: 'veh:war-tank', position: [0, 0, 0], rotation: [0, 0, 0] })]);
    const R = C.DEFAULT_RECIPE;
    await st.createEntities([createEntity('token', { name: 'Piloto', position: [-2.2, 0, 0.9], media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } })]);
    await new Promise(r => setTimeout(r, 4000));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const ids = { tank: E('Tanque'), pilot: E('Piloto') };
    for (let i = 0; i < 160 && !app.vehicles.manager.metaOf(ids.tank); i++) await new Promise(r => setTimeout(r, 250));
    return ids;`, 120000);
  out.ids = ids;
  out.meta = await ev(page, `const m = window.vtt.vehicles.manager.metaOf(${JSON.stringify(ids.tank)});
    return m ? { type: m.type, seats: m.seats?.length, sound: m.sound, maxSpeed: m.phys?.maxSpeed, lights: m.lights, lanes: m.size } : null;`);
  out.enter = await ev(page, `const r = await window.vtt.vehicles.enter(${JSON.stringify(ids.pilot)}, ${JSON.stringify(ids.tank)}, 0).catch(e => ({ err: e.message }));
    await new Promise(r => setTimeout(r, 3000));
    const e = window.vtt.store.entity(${JSON.stringify(ids.pilot)});
    return { r: r?.result || r?.err || r, inside: !!e.vehicleId, vehicleId: e.vehicleId || null };`, 60000);
  const pos = () => ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(ids.tank)}); return { x: v.displayPos?.x ?? v.root.position.x, z: v.displayPos?.z ?? v.root.position.z, yaw: v.root.rotation.y, turret: !!v.content?.getObjectByName('turret') };`);
  const p0 = await pos();
  // dirige: W por 2,5 s (anda), depois W+A por 1,5 s (vira)
  await page.keyboard.down('KeyW'); await sleep(2500); await page.keyboard.up('KeyW');
  await sleep(1200);
  const p1 = await pos();
  await page.keyboard.down('KeyW'); await page.keyboard.down('KeyA'); await sleep(1500); await page.keyboard.up('KeyA'); await page.keyboard.up('KeyW');
  await sleep(1200);
  const p2 = await pos();
  out.drive = { p0, p1, p2, moved: Math.hypot(p1.x - p0.x, p1.z - p0.z), turnedRad: +(p2.yaw - p1.yaw).toFixed(3) };
  out.model = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(ids.tank)}); let tris = 0, meshes = 0;
    v.content.traverse(o => { if (o.isMesh) { meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
    return { tris: Math.round(tris), meshes };`);
  await look(page, [0, 0.8, 0], { yaw: 90, dist: 9, height: 2.6, wait: 2500 }); await page.screenshot({ path: `${outDir}/war-tank-side.png` });
  await look(page, [0, 0.9, 0], { yaw: 40, dist: 8, height: 3.2, wait: 2500 }); await page.screenshot({ path: `${outDir}/war-tank-34.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.checks = {
    meta: !!out.meta && out.meta.type === 'car' && out.meta.seats === 2,
    entered: !!out.enter?.inside,
    moves: out.drive.moved >= 2,
    turns: Math.abs(out.drive.turnedRad) > 0.2,
    turret: !!p0.turret,
    triangles: !!out.model && out.model.tris <= 3000 && out.model.meshes <= 3,
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
