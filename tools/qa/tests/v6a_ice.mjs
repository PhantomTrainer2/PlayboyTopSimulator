// V6 (A, item 6) — água congelada: lago fundo + rio + piscina; neve no máximo → o servidor começa a congelar
// (automático); o mestre força (6 s); jogadora não pode mudar (servidor recusa); quem nadava sobe para o gelo; jogadora
// anda no gelo em 3ª pessoa (não nada, chão = gelo), desliza ao soltar, escorrega e cai ao virar correndo; passos não
// soam como água; sem shader novo ao congelar; descongelar → volta a nadar. Prints: v6a-ice-*.png.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, setup, sleep, errorsOf } from './v5s_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = {};
  const P = await joinAsPlayer(browser, base, roomId, 'Patinadora', msgs);
  const puid = await ev(P.page, `return window.vtt.store.user.id;`);
  out.make = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const P = id => { const c = { ...app.water.presets.find(p => p.id === id).ch }; for (const k of Object.keys(c)) if (c[k] === null) delete c[k]; return c; };
    await st.createEntities([
      createEntity('water', { ...P('lago'), name: 'Lago', position: [0, 0.15, 0], size: [20, 16], round: null, depth: 3.2 }),
      createEntity('water', { ...P('rio'), name: 'Rio', position: [0, 0.15, 22], size: [0, 0], path: [[-25, 0], [25, 2]], width: 6 }),
      createEntity('water', { ...P('piscina'), name: 'Piscina', position: [-20, 0.15, -14], size: [8, 4] }),
      createEntity('token', { name: 'Nadador', position: [3, 0.15, 2] }),
      createEntity('token', { name: 'Patinadora', position: [-13, 0, 0], ownerIds: ['${puid}'] }),
    ]);
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const rb = await st.createEntities(primitiveEntities('veh:speedboat', [5, 0.15, -4]));
    await new Promise(r => setTimeout(r, 2000));
    const T = n => Object.values(st.scene.entities).find(e => e.name === n);
    app.water.settle(T('Nadador'));
    await new Promise(r => setTimeout(r, 2500));
    const boat = rb.ids.map(id => st.entity(id)).find(e => e?.primitive === 'veh:speedboat');
    return { swimmer: T('Nadador').id, skater: T('Patinadora').id, swimPose: T('Nadador').pose || null, boat: boat?.id || null, boatY: boat ? app.scenes.view(boat.id)?.root.position.y : null };`, 60000);
  const ids = out.make;
  const cam = async (pg, pos, tgt, wait = 1200) => ev(pg, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); return 1;`);
  await cam(page, [14, 6, 14], [0, 0, 4], 1500);
  await page.screenshot({ path: `${outDir}/v6a-ice-0-agua.png` });
  // jogadora não pode congelar (servidor)
  out.playerFreeze = await ev(P.page, `try { await window.vtt.socket.request('water.freeze', { mode: 'on' }); return 'aceitou'; } catch (e) { return 'recusou: ' + e.message; }`);
  // neve no máximo → automático (servidor grava a transição)
  await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'weather.type': 'snow', 'weather.intensity': 1 }); return 1;`);
  await sleep(4500);
  out.auto = await ev(page, `const st = window.vtt.store; const { iceAmount } = await import('/js/water/iceModel.js'); const now = window.vtt.socket.serverNow(); return { ice: st.scene.water?.ice || null, amount: +iceAmount(st.scene, now).toFixed(3), freeze: st.scene.water?.freeze || 'auto' };`);
  await sleep(8000);
  out.autoLater = await ev(page, `const { ICE_STATE } = await import('/js/water/iceModel.js'); return { ...ICE_STATE };`);
  await page.screenshot({ path: `${outDir}/v6a-ice-1-congelando.png` });
  // mestre força (6 s) — programas de shader contados antes: o gelo é só uniform
  const progs0 = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  out.force = await ev(page, `return await window.vtt.socket.request('water.freeze', { mode: 'on' });`);
  await sleep(7500);
  out.frozen = await ev(page, `const { ICE_STATE } = await import('/js/water/iceModel.js'); const app = window.vtt; return { ...ICE_STATE, uIce: app.scenes.viewsOf('water').map(v => +v.water._mat.uniforms.uIce.value.toFixed(2)), progs: app.engine.renderer.info.programs.length };`);
  out.frozen.newProgs = out.frozen.progs - progs0;
  // quem nadava sobe para cima do gelo (anfitrião do mestre acomoda tokens parados)
  await sleep(4000);
  out.swimmerAfter = await ev(page, `const e = window.vtt.store.entity('${ids.swimmer}'); return { y: e.position[1], pose: e.pose || null };`);
  out.boatFrozen = ids.boat ? await ev(page, `const v = window.vtt.scenes.view('${ids.boat}'); return v ? { y: +v.root.position.y.toFixed(3), x: +v.root.position.x.toFixed(2) } : null;`) : null;
  await cam(page, [14, 6, 14], [0, 0, 4], 1500);
  await page.screenshot({ path: `${outDir}/v6a-ice-2-congelado.png` });
  // jogadora em 3ª pessoa: entra no lago congelado andando (+x), solta e desliza; passos
  out.walk = await ev(P.page, `
    const app = window.vtt, st = app.store, v = app.scenes.view('${ids.skater}');
    app.interaction.select(['${ids.skater}']);
    app.cameras.setMode('follow', { view: v });
    await new Promise(r => setTimeout(r, 800));
    const kd = (code, key) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true }));
    const ku = (code, key) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true }));
    const yawTo = (dx, dz) => { app.cameras.followYaw = Math.atan2(-dx, -dz); };
    yawTo(1, 0);
    kd('KeyW', 'w');
    const rows = [];
    const t0 = performance.now();
    while (performance.now() - t0 < 4500) { yawTo(1, 0); const p = v.displayPos; rows.push([+p.x.toFixed(2), +p.y.toFixed(3), app.water.isSwimming(v) ? 1 : 0, v.e.pose || '']); await new Promise(r => setTimeout(r, 100)); }
    const pRel = v.displayPos.clone();
    ku('KeyW', 'w');
    await new Promise(r => setTimeout(r, 1800));
    const slide = +Math.hypot(v.displayPos.x - pRel.x, v.displayPos.z - pRel.z).toFixed(2);
    const p = v.displayPos;
    const surf = app.scenes.surfaceTypeAt(p.x, p.y, p.z);
    const minY = Math.min(...rows.filter(r => Math.abs(r[0]) < 9).map(r => r[1]));
    return { end: [+p.x.toFixed(2), +p.y.toFixed(3), +p.z.toFixed(2)], minYonLake: minY, swam: rows.filter(r => r[2] || r[3] === 'swim').length, slide, surf, rows: rows.filter((_, i) => i % 5 === 0) };`, 60000);
  await P.page.screenshot({ path: `${outDir}/v6a-ice-3-patinando.png` });
  // correr e virar de repente várias vezes → escorrega e cai (tombo)
  out.slip = await ev(P.page, `
    const app = window.vtt, v = app.scenes.view('${ids.skater}');
    let trips = 0; const orig = app.actions.trip; app.actions.trip = id => { trips++; return orig(id); };
    const kd = (code, key) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true }));
    const ku = (code, key) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true }));
    kd('ShiftLeft', 'Shift'); kd('KeyW', 'w');
    const t0 = performance.now(); let k = 0, shot = false;
    while (performance.now() - t0 < 12000 && trips === 0) {
      const dir = Math.floor((performance.now() - t0) / 1100) % 2 ? -1 : 1;
      // mantém dentro do lago: vai e volta no eixo x
      app.cameras.followYaw = Math.atan2(-dir, -0);
      await new Promise(r => setTimeout(r, 50));
    }
    ku('KeyW', 'w'); ku('ShiftLeft', 'Shift');
    await new Promise(r => setTimeout(r, 700));
    app.actions.trip = orig;
    return { trips, p: v.displayPos.toArray().map(n => +n.toFixed(2)) };`, 60000);
  await P.page.screenshot({ path: `${outDir}/v6a-ice-4-tombo.png` });
  await sleep(3000);
  // descongela → volta a ser água: a jogadora (no meio do lago) cai e nada
  out.thaw = await ev(page, `return await window.vtt.socket.request('water.freeze', { mode: 'off' });`);
  await sleep(9000);
  out.after = await ev(P.page, `
    const app = window.vtt, v = app.scenes.view('${ids.skater}');
    // um passinho para o gancho de nado reavaliar
    const kd = (code, key) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key, bubbles: true }));
    const ku = (code, key) => window.dispatchEvent(new KeyboardEvent('keyup', { code, key, bubbles: true }));
    kd('KeyW', 'w'); await new Promise(r => setTimeout(r, 600)); ku('KeyW', 'w');
    await new Promise(r => setTimeout(r, 2500));
    const { ICE_STATE } = await import('/js/water/iceModel.js');
    return { amount: ICE_STATE.amount, solid: ICE_STATE.solid, y: +v.displayPos.y.toFixed(2), x: +v.displayPos.x.toFixed(2), swimming: app.water.isSwimming(v) };`, 30000);
  await cam(page, [14, 6, 14], [0, 0, 4], 1500);
  await page.screenshot({ path: `${outDir}/v6a-ice-5-derretido.png` });
  await P.ctx.close();
  out.errors = errorsOf(msgs);
  const w = out.walk;
  out.pass = /recusou/.test(out.playerFreeze) && out.auto.ice?.to === 1 && out.frozen.solid && out.frozen.newProgs === 0
    && out.swimmerAfter.pose !== 'swim' && w.swam === 0 && w.minYonLake > 0.1 && w.slide > 0.3 && w.surf !== 'water' && out.slip.trips > 0
    && !out.after.solid && !out.errors.length && (!ids.boat || (out.boatFrozen && Math.abs(out.boatFrozen.y - ids.boatY) < 0.6));
  return out;
};
