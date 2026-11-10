// V7-X2 (42) bloco 2 — motor visível: com o capô aberto, cada carro mostra o motor do seu tipo (i4, V6, V8) com
// peças reais; motor com peças quebradas (bloco/cabeçotes em 20, óleo baixo) fica visivelmente gasto. Prints:
// v7x2-<tipo>-hood.png e v7x2-broken-hood.png. Passa se a malha só existe com o capô aberto e perto.
import { joinAsGM } from '../lib.mjs';
import { ev, look } from './v5d_lib.mjs';

export default async ({ page, base, outDir }) => {
  const out = { errors: [] };
  await joinAsGM(page, base);
  const names = [['Sedan E', 'veh:sedan', 0], ['Esportivo E', 'veh:sports', 8], ['Picape E', 'veh:pickup', 16], ['SUV E', 'veh:suv', 26], ['Van E', 'veh:van', 36]];
  out.ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const L = ${JSON.stringify(names)};
    await st.createEntities(L.map(([name, primitive, x]) => createEntity('prop', { name, primitive, position: [x, 0, 0], rotation: [0, 0, 0], interact: { type: 'vehicle', state: 'closed', hp: 100, maxHp: 100 } })));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const ids = Object.fromEntries(L.map(([n]) => [n, E(n)]));
    for (let i = 0; i < 240 && !Object.values(ids).every(id => app.vehicles.manager.metaOf(id)); i++) await new Promise(r => setTimeout(r, 250));
    return ids;`, 180000);
  const ids = out.ids;
  const info = id => ev(page, `
    const app = window.vtt, mgr = app.vehicles.manager, rt = mgr.rt.get(${JSON.stringify(id)}) || {};
    const m = rt.engMesh || null;
    return { bay: !!mgr.metaOf(${JSON.stringify(id)})?.engineBay, hoodA: +(rt.hoodA || 0).toFixed(3), mesh: !!m, visible: m ? m.visible : null, tris: m ? (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 : 0 };`, 30000);
  const hood = id => ev(page, `const app = window.vtt, id = ${JSON.stringify(id)}; if (!app.store.entity(id)?.vehicle?.hood) await app.store.interact(id, 'hood'); await new Promise(r => setTimeout(r, 2600)); return !!app.store.entity(id)?.vehicle?.hood;`, 60000);
  const T = { 'Sedan E': [0, 0.8, 0], 'Esportivo E': [8, 0.8, 0], 'Picape E': [16, 0.8, 0], 'SUV E': [26, 0.8, 0], 'Van E': [36, 0.8, 0] };
  out.closed = {};
  for (const n of Object.keys(ids)) out.closed[n] = await info(ids[n]);
  // capô aberto + perto: a malha aparece
  for (const n of ['Sedan E', 'Esportivo E', 'Picape E', 'SUV E', 'Van E']) {
    out['open_' + n] = { opened: await hood(ids[n]) };
    await look(page, T[n], { yaw: 180, dist: 4.2, height: 2.1, wait: 1600 });
    out['open_' + n].info = await info(ids[n]);
    await page.screenshot({ path: `${outDir}/v7x2-${n.split(' ')[0].toLowerCase()}-hood.png` });
  }
  // motor quebrado: bloco 20, cabeçotes 30, óleo com 20% do nível
  await ev(page, `
    const app = window.vtt, sid = app.store.viewSceneId, id = ${JSON.stringify(ids['Esportivo E'])};
    await app.socket.request('veh.part.set', { sceneId: sid, id, partId: 'block', state: 20 });
    await app.socket.request('veh.part.set', { sceneId: sid, id, partId: 'heads', state: 30 });
    await app.socket.request('veh.part.set', { sceneId: sid, id, partId: 'oil', level: 20 });
    await new Promise(r => setTimeout(r, 1500)); return true;`, 60000);
  await look(page, T['Esportivo E'], { yaw: 180, dist: 4.2, height: 2.1, wait: 1600 });
  out.broken = await info(ids['Esportivo E']);
  await page.screenshot({ path: `${outDir}/v7x2-broken-hood.png` });
  // fecha o capô: a malha some
  await ev(page, `const app = window.vtt, id = ${JSON.stringify(ids['Sedan E'])}; if (app.store.entity(id)?.vehicle?.hood) await app.store.interact(id, 'hood'); await new Promise(r => setTimeout(r, 2000)); return true;`, 60000);
  await look(page, T['Sedan E'], { yaw: 180, dist: 4.2, height: 2.1, wait: 1600 });
  out.sedanClosedAgain = await info(ids['Sedan E']);

  const bayOk = ['Sedan E', 'Esportivo E', 'Picape E', 'SUV E', 'Van E'].every(n => out.closed[n].bay && out.closed[n].mesh === false);
  out.pass = bayOk
    && ['Sedan E', 'Esportivo E', 'Picape E', 'SUV E', 'Van E'].every(n => out['open_' + n].opened && out['open_' + n].info.visible === true && out['open_' + n].info.tris > 50)
    && out.broken.visible === true && out.sedanClosedAgain.visible !== true;
  return out;
};
