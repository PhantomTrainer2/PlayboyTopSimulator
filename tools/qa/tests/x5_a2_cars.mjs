// V8 A2 — 2.3d: subir/pular sobre carros. Mestre sozinho (o token é seguido em 3ª pessoa, então o "desencrava" do veículo roda).
//  A) caixas de colisão ESCALONADAS (capô baixo, teto só sobre a cabine, porta-malas) nos carros e nos caminhões;
//  B) pulo contra o capô: a borda baixa (≤ 1 m) agarra e sobe; do capô, sobe no teto; carroceria do caminhão também;
//  C) plataforma móvel: o carro anda/gira e o token em cima vai junto, sem ser expulso;
//  D) a altura em cima do carro bate com a malha (superfície visível), nunca "dentro" da caixa.
// Prints: cars-hood.png, cars-roof.png, cars-moved.png, cars-truck.png.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, follow, look, T } from './x5_a2_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const out = {};
  await joinAsGM(page, base);
  await useDnd(page);
  const world = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([
      createEntity('prop', { name: 'Sedan', primitive: 'veh:sedan', position: [0, 0, 0], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'Picape', primitive: 'veh:pickup', position: [20, 0, 0], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'Carroceria', primitive: 'veh:flatbed', position: [40, 0, 0], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'Bombeiros', primitive: 'veh:firetruck', position: [60, 0, 0], rotation: [0, 0, 0] }),
    ]);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n).id;
    const ids = { sedan: E('Sedan'), pickup: E('Picape'), flat: E('Carroceria'), fire: E('Bombeiros') };
    for (let i = 0; i < 120 && !Object.values(ids).every(id => app.vehicles.manager.metaOf(id)); i++) await new Promise(r => setTimeout(r, 250));
    await new Promise(r => setTimeout(r, 1500));
    return ids;`, 120000);
  const boxes = await ev(page, `const m = window.vtt.vehicles.manager; const o = {}; for (const [k, id] of Object.entries(${JSON.stringify(world)})) o[k] = m.metaOf(id).boxes.map(b => b.map(x => typeof x === 'number' ? +x.toFixed(2) : x)); return o;`);
  out.boxes = boxes;
  const tops = a => a.map(b => b[5]);
  // sedan: capô (frente) < teto (cabine) e porta-malas baixo; picape: capô + cabine + caçamba; todos mantêm [x,z,hw,hl,bottom,top,flag?]
  out.A = { sedanN: boxes.sedan.length, sedanTops: tops(boxes.sedan), pickupTops: tops(boxes.pickup), flatTops: tops(boxes.flat), fireTops: tops(boxes.fire),
    shape: Object.values(boxes).every(l => l.every(b => b.length >= 6 && b.slice(0, 6).every(Number.isFinite))) };
  out.A.pass = out.A.sedanN >= 3 && out.A.sedanTops[0] < out.A.sedanTops[1] && out.A.sedanTops[2] < out.A.sedanTops[1] && out.A.pickupTops[0] < out.A.pickupTops[1] && out.A.shape;

  // ---------------------------------------------------------------- B) pular no capô e no teto (física de pulo de verdade)
  const S = await mkChar(page, { name: 'Escalador', pos: [1.6, 0, 1.7] });
  const SID = S.id;
  await follow(page, SID);
  await look(page, [0, 0.8, 0.6], { yaw: 60, dist: 6.5, height: 1.5, wait: 500 });
  const probe = `const app = window.vtt; const v = app.scenes.view(${JSON.stringify(SID)}); const U = await import('/js/actions/util.js'); const M = await import('/js/actions/movement.js');`;
  const jumpDir = async (vx, vz) => ev(page, probe + `
    const e = v.e; v.dragging = true; U.B.jumps.set(e.id, { vy: M.jumpVelocity(app, e), vx: ${vx}, vz: ${vz}, y: v.displayPos.y, t: 0, top: v.displayPos.y });
    for (let i = 0; i < 80 && U.B.jumps.has(e.id); i++) await new Promise(r => setTimeout(r, 50));
    await new Promise(r => setTimeout(r, 700));
    return { x: +v.displayPos.x.toFixed(2), y: +v.displayPos.y.toFixed(2), z: +v.displayPos.z.toFixed(2) };`);
  const mesh = (x, z) => ev(page, `return +window.vtt.scenes.surfaceHeightAt(${x}, ${z}, 3, ${JSON.stringify(SID)}).toFixed(2);`);
  out.hood = await jumpDir(-3.2, 0);
  await page.screenshot({ path: outDir + '/cars-hood.png' });
  out.hood.mesh = await mesh(out.hood.x, out.hood.z);
  out.hood.pass = Math.abs(out.hood.x) < 1.0 && out.hood.z > 0.9 && out.hood.y > 0.7 && out.hood.y < 1.1;
  // do capô para o teto
  await ev(page, `const app = window.vtt; await app.store.updateEntity(${JSON.stringify(SID)}, { position: [0.3, ${out.hood.y}, 1.5] }); await new Promise(r => setTimeout(r, 600)); return 1;`);
  out.roof = await jumpDir(0, -3.2);
  await page.screenshot({ path: outDir + '/cars-roof.png' });
  out.roof.mesh = await mesh(out.roof.x, out.roof.z);
  out.roof.pass = out.roof.z < 0.95 && out.roof.y > 1.2 && out.roof.y < 1.7;
  // fica em cima 3 s: não é expulso (o desencrava do veículo roda no 3ª pessoa)
  await sleep(2500);
  out.stay = await ev(page, probe + `return { x: +v.displayPos.x.toFixed(2), y: +v.displayPos.y.toFixed(2), z: +v.displayPos.z.toFixed(2) };`);
  out.stay.pass = Math.abs(out.stay.x - out.roof.x) < 0.1 && Math.abs(out.stay.z - out.roof.z) < 0.1 && out.stay.y > 1.2;

  // ---------------------------------------------------------------- C) plataforma móvel
  const local = id => `(() => { const car = window.vtt.scenes.view(${JSON.stringify(world.sedan)}).root, v = window.vtt.scenes.view(${JSON.stringify(id)}); const c = Math.cos(car.rotation.y), s = Math.sin(car.rotation.y); const dx = v.displayPos.x - car.position.x, dz = v.displayPos.z - car.position.z; return { lx: +(dx * c - dz * s).toFixed(2), lz: +(dx * s + dz * c).toFixed(2), dy: +(v.displayPos.y - car.position.y).toFixed(2), car: [+car.position.x.toFixed(2), +car.position.z.toFixed(2), +car.rotation.y.toFixed(2)] }; })()`;
  out.before = await ev(page, `return ${local(SID)};`);
  await ev(page, `const app = window.vtt; await app.store.updateEntity(${JSON.stringify(world.sedan)}, { position: [7, 0, 4], rotation: [0, 0.7, 0] }); return 1;`);
  await sleep(3500);
  out.after = await ev(page, `return ${local(SID)};`);
  await page.screenshot({ path: outDir + '/cars-moved.png' });
  const carMoved = Math.hypot(out.after.car[0] - out.before.car[0], out.after.car[1] - out.before.car[1]) > 5;
  out.C = { carMoved, dLx: +(out.after.lx - out.before.lx).toFixed(2), dLz: +(out.after.lz - out.before.lz).toFixed(2), dDy: +(out.after.dy - out.before.dy).toFixed(2) };
  out.C.pass = carMoved && Math.abs(out.C.dLx) < 0.3 && Math.abs(out.C.dLz) < 0.3 && Math.abs(out.C.dDy) < 0.25 && out.after.dy > 1.1;

  // ---------------------------------------------------------------- B2) picape: pula a borda da caçamba e cai dentro (piso baixo)
  await ev(page, `const app = window.vtt; await app.store.updateEntity(${JSON.stringify(SID)}, { position: [23.2, 0, -1.8] }); await new Promise(r => setTimeout(r, 600)); const v = app.scenes.view(${JSON.stringify(SID)}); v.displayPos.set(23.2, 0, -1.8); v.targetPos.copy(v.displayPos); return 1;`);
  await look(page, [20, 1, -1.8], { yaw: 80, dist: 8, height: 2.2, wait: 500 });
  out.flat = await jumpDir(-3.2, 0);
  await page.screenshot({ path: outDir + '/cars-truck.png' });
  out.flat.pass = Math.abs(out.flat.x - 20) < 1.0 && out.flat.y > 0.5 && out.flat.z < -0.8;

  out.msgs = msgs.slice(0, 8);
  out.pass = !!(out.A.pass && out.hood.pass && out.roof.pass && out.stay.pass && out.C.pass && out.flat.pass);
  return out;
};
