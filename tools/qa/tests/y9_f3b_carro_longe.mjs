// V9 (3.2f) — modelo de longe dos veículos: troca em 35/31 m, 3 malhas por carro, menos desenhos, motorista some e volta,
// luzes, clique além de 35 m, carro danificado volta ao modelo de perto, 0 programas nascidos no quadro, prints no mesmo ponto.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev } from './v5d_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { connect, sleep } from './y9_f3b_p1_lib.mjs';

// uma chamada de desenho por quadro (mediana de 30 quadros), medida em volta do render; restaura o autoReset de antes
const CALLS = `
  const app = window.vtt, R = app.engine.renderer, P = app.engine.postfx;
  const tot = [], was = R.info.autoReset, o0 = P.render;
  R.info.autoReset = false;
  P.render = function (...a) { R.info.reset(); try { return o0.apply(this, a); } finally { tot.push(R.info.render.calls); } };
  for (let k = 0; k < 300 && tot.length < 30; k++) await new Promise(r => requestAnimationFrame(r));
  P.render = o0; R.info.autoReset = was; tot.sort((x, y) => x - y);
  return tot[tot.length >> 1] ?? 0;`;
// visibilidade do motorista logo antes do desenho, em 60 quadros
const DRIVER = id => `
  const app = window.vtt, seen = [];
  const fn = () => { seen.push(!!app.scenes.view(${JSON.stringify(id)})?.root.visible); };
  app.engine.preRender.push(fn);
  for (let k = 0; k < 600 && seen.length < 60; k++) await new Promise(r => requestAnimationFrame(r));
  app.engine.preRender.splice(app.engine.preRender.indexOf(fn), 1);
  return { n: seen.length, visible: seen.filter(Boolean).length };`;

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ck = (k, ok, extra) => { out.checks[k] = !!ok; if (extra !== undefined) out[k] = extra; };
  const port = +new URL(base).port;
  const room = await joinAsGM(page, base);
  const PL = await joinAsPlayer(browser, base, room, 'Vizinha', msgs);
  const pp = PL.page;
  const W = await connect(port, room, { gm: true, name: 'Motor QA' });

  const ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const car = (name, p, x, z = 0) => createEntity('prop', { name, primitive: p, position: [x, 0, z], rotation: [0, 0, 0] });
    await st.createEntities([car('c0', 'veh:sedan', 0), car('c1', 'veh:taxi', 4), car('c2', 'veh:police', 8), car('c3', 'veh:suv', 12), car('c4', 'veh:truck', 17), car('c5', 'veh:motorcycle', -4)]);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const cars = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'].map(E);
    for (let i = 0; i < 200 && !cars.every(id => app.vehicles.manager.metaOf(id)); i++) await new Promise(r => setTimeout(r, 250));
    await st.createEntities([createEntity('token', { name: 'Chofer', position: [0, 0, 0], npc: true, vehicleId: cars[0], seat: 0, size: [0.8, 1.7] })]);
    return { cars, drv: E('Chofer'), sid: st.viewSceneId };`, 90000);
  await sleep(9000);

  const cam = (x, z, d, h = 6, fov = null) => ev(page, `
    const app = window.vtt, c = app.engine.camera;
    app.cameras.setMode('orbit'); app.cameras.flight = null;
    window.__fov ||= c.fov; c.fov = ${fov ?? 'window.__fov'}; c.updateProjectionMatrix();
    c.position.set(${x}, ${h}, ${z} + Math.sqrt(Math.max(0, ${d} * ${d} - ${h} * ${h})));
    app.cameras.controls.target.set(${x}, 0, ${z});
    app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 1500));
    return app.engine.camera.position.distanceTo(app.scenes.view('${ids.cars[0]}').root.position);`);
  const state = () => ev(page, `
    const app = window.vtt, M = app.vehicles.manager;
    const vis = id => { let n = 0; const walk = o => { if (!o.visible) return; if (o.isMesh) n++; for (const c of o.children) walk(c); }; walk(app.scenes.view(id).content); return n; };
    return { far: ${JSON.stringify(ids.cars)}.map(id => !!M.rt.get(id)?.farOn), meshes: ${JSON.stringify(ids.cars)}.map(vis), driver: app.scenes.view('${ids.drv}').root.visible };`);
  // mesmos 60 m: modelo de perto forçado × normal (o cityLod e o interior escondido valem para os dois)
  const forceNear = on => ev(page, on ? `window.vtt.vehicles.manager._farCan = () => false; await new Promise(r => setTimeout(r, 1200)); return 1;` : `delete window.vtt.vehicles.manager._farCan; await new Promise(r => setTimeout(r, 1200)); return 1;`);

  await ev(page, PD);
  await cam(6, 0, 20);
  out.near = await state();
  await ev(page, `window.__pd.mark('a'); return 1;`);
  await cam(6, 0, 60, 14);
  await forceNear(true);
  out.base60 = { ...(await state()), calls: await ev(page, CALLS) };
  await forceNear(false);
  out.far = { ...(await state()), calls: await ev(page, CALLS) };
  ck('a 20 m tudo no modelo de perto', out.near.far.every(f => !f) && out.near.driver, out.near);
  ck('a 60 m os 5 carros/caminhão no modelo de longe (a moto não)', out.far.far.slice(0, 5).every(Boolean) && !out.far.far[5], out.far);
  ck('no máximo 3 malhas por carro de longe', out.far.meshes.slice(0, 5).every(n => n > 0 && n <= 3), { a60semFarRep: out.base60.meshes, longe: out.far.meshes });
  ck('menos desenhos com o modelo de longe (mesma câmera)', out.far.calls > 0 && out.far.calls < out.base60.calls, { semFarRep: out.base60.calls, comFarRep: out.far.calls });
  await ev(pp, `const app = window.vtt, c = app.engine.camera; app.cameras.setMode('orbit'); app.cameras.flight = null; c.position.set(6, 14, 58.3); app.cameras.controls.target.set(6, 0, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 2500)); return 1;`);
  out.drv = { mestre: await ev(page, DRIVER(ids.drv)), jogadora: await ev(pp, DRIVER(ids.drv)) };
  ck('motorista some de longe sem piscar (60 quadros, mestre e jogadora)', out.drv.mestre.n === 60 && out.drv.mestre.visible === 0 && out.drv.jogadora.n === 60 && out.drv.jogadora.visible === 0, out.drv);

  // histerese (câmera sobre o sedã)
  const farOf = () => ev(page, `return !!window.vtt.vehicles.manager.rt.get('${ids.cars[0]}')?.farOn;`);
  const hist = [];
  for (const d of [30, 33, 37, 33, 29, 33]) { const real = await cam(0, 0, d); hist.push([d, +real.toFixed(1), await farOf()]); }
  ck('entra acima de 35 m e só volta abaixo de 31 m', JSON.stringify(hist.map(h => h[2])) === JSON.stringify([false, false, true, true, false, false]), hist);

  // mesmo ponto de vista, os dois modelos
  await cam(6, 0, 42, 12, 26);
  await page.screenshot({ path: outDir + '/longe.png' });
  await ev(page, `window.vtt.vehicles.manager._farCan = () => false; await new Promise(r => setTimeout(r, 800)); return 1;`);
  await page.screenshot({ path: outDir + '/perto-mesmo-ponto.png' });
  await ev(page, `delete window.vtt.vehicles.manager._farCan; await new Promise(r => setTimeout(r, 800)); return 1;`);

  // luzes
  await cam(6, 0, 60, 14);
  await ev(page, `await window.vtt.store.interact('${ids.cars[1]}', 'lights'); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  out.lights = await ev(page, `const app = window.vtt, rt = app.vehicles.manager.rt.get('${ids.cars[1]}'); return { lights: !!app.store.entity('${ids.cars[1]}').vehicle?.lights, farOn: rt.farOn, mat: rt.far?.lamps?.material.type, pos: rt.far?.tpl.lampsOn?.attributes.position.count || 0, maxColor: rt.far?.tpl.lampsOn ? Math.max(...rt.far.tpl.lampsOn.attributes.color.array) : 0 };`);
  ck('luzes acesas no modelo de longe', out.lights.lights && out.lights.farOn && out.lights.mat === 'MeshBasicMaterial' && out.lights.maxColor > 1, out.lights);
  await cam(6, 0, 42, 12, 26);
  await page.screenshot({ path: outDir + '/longe-luzes.png' });

  // clique além de 35 m
  await cam(8, 0, 48, 16);
  const pt = await ev(page, `
    const app = window.vtt, THREE = await import('three');
    const r = app.engine.renderer.domElement.getBoundingClientRect();
    const p = app.scenes.view('${ids.cars[2]}').root.position.clone().add(new THREE.Vector3(0, 0.9, 0)).project(app.engine.camera);
    return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height, far: !!app.vehicles.manager.rt.get('${ids.cars[2]}').farOn };`);
  await page.mouse.click(pt.x, pt.y);
  await sleep(1500);
  out.click = await ev(page, `const app = window.vtt; return { sel: [...app.interaction.selected], far: !!app.vehicles.manager.rt.get('${ids.cars[2]}').farOn };`);
  ck('clique no carro de longe o seleciona (e ele volta ao modelo de perto)', pt.far && out.click.sel.includes(ids.cars[2]) && !out.click.far, { pt, ...out.click });
  await ev(page, `window.vtt.interaction.select([]); await new Promise(r => setTimeout(r, 800)); return 1;`);

  // carro de longe andando: o modelo vai junto
  let ts = 1000;
  for (let i = 1; i <= 20; i++) { W.send('veh.sync', { sceneId: ids.sid, id: ids.cars[3], p: [12, 0, -i * 0.5], r: [0, 0, 0], s: -7, ts: (ts += 75) }); await sleep(75); }
  await sleep(800);
  out.moved = await ev(page, `const app = window.vtt, THREE = await import('three'), v = app.scenes.view('${ids.cars[3]}'), rt = app.vehicles.manager.rt.get('${ids.cars[3]}'); const m = rt.far?.g.children[0]; const c = m ? m.geometry.boundingSphere.center.clone().applyMatrix4(m.matrixWorld) : null; return { farOn: !!rt.farOn, root: v.root.position.z, mesh: c?.z ?? null };`);
  ck('andando de longe, a malha vai junto', out.moved.farOn && Math.abs(out.moved.root + 10) < 1 && Math.abs(out.moved.mesh - out.moved.root) < 1.5, out.moved);

  // danificado volta ao modelo de perto
  await W.req('destr.damage', { sceneId: ids.sid, id: ids.cars[0], amount: 100000 });
  await sleep(1500);
  out.doomed = { far: await farOf(), mestre: await ev(page, DRIVER(ids.drv)) };
  ck('carro condenado volta ao modelo de perto e o motorista reaparece', !out.doomed.far && out.doomed.mestre.visible === 60, out.doomed);

  const rep = await ev(page, `const r = window.__pd.report('a'); return { byVia: r.byVia, fresh: r.fresh.filter(f => f.via === 'RENDER').map(f => ({ n: f.name, u: f.users, d: f.closestDiff })) };`);
  ck('0 programas nascidos no quadro nas trocas', !rep.byVia.RENDER, rep);
  out.cost = await ev(page, `
    const F = await import('/js/vehicles/farRep.js').catch(() => null);
    if (!F) return {};
    const r = {};
    for (const p of ['veh:sedan', 'veh:taxi', 'veh:police', 'veh:suv', 'veh:truck', 'veh:van', 'veh:hatch', 'veh:pickup']) {
      const t0 = performance.now(); const tpl = F.farTemplate(p, {}); const ms = +(performance.now() - t0).toFixed(1);
      const n = g => g ? g.attributes.position.count / 3 : 0;
      r[p] = tpl ? { ms, tris: n(tpl.paint) + n(tpl.rest) + n(tpl.lampsOff), pintura: !!tpl.paint, mapaNaPintura: !!tpl.paintMat?.map, luzes: !!tpl.lampsOn } : null;
    }
    return r;`, 60000);
  ck('todos os carros têm pintura separada, sem mapa, e luzes', Object.keys(out.cost).length === 8 && Object.values(out.cost).every(c => c && c.pintura && !c.mapaNaPintura && c.luzes), out.cost);
  out.errors = msgs.filter(m => /pageerror|\[error\]|\[update\]|\[veículos\]/.test(m)).slice(0, 10);
  ck('sem erros de página', !out.errors.length, out.errors);
  await W.close();
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
