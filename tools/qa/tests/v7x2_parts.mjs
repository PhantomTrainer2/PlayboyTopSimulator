// V7-X2 (42) bloco 1 — dados das peças do motor: padrão por tipo de veículo (4 cil., V8, diesel, moto, aeronave),
// mestre troca o estado de uma peça (veh.part.set), jogadora não consegue (recusa no servidor), o estado muda o
// efeito da física (partsEffects) e o ajuste do mestre (veh.part.cfg, strength 0) zera a penalidade.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev } from './v5d_lib.mjs';

export default async ({ page, browser, base, msgs }) => {
  const out = { errors: [] };
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora QA', msgs);
  await P.page.waitForTimeout(800);
  const names = [['Sedan P', 'veh:sedan', 0], ['Esportivo P', 'veh:sports', 8], ['Picape P', 'veh:pickup', 16], ['Caminhão P', 'veh:truck', 26], ['Moto P', 'veh:motorcycle', 36], ['Avião P', 'veh:plane', 46]];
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
  const dataOf = n => ev(page, `
    const { partsOf, partsEffects, engineOf, partsCfgOf } = await import('/js/shared/vehicleParts.js');
    const st = window.vtt.store; const e = st.entity(${JSON.stringify(ids[n])});
    const parts = partsOf(e) || [];
    const fx = partsEffects(parts, partsCfgOf(e));
    return { engine: engineOf(e.primitive, e.params), n: parts.length, tires: parts.filter(p => p.kind === 'tire').length, kinds: parts.map(p => p.kind).join(','), block: parts.find(p => p.id === 'block')?.state ?? null, power: +fx.power.toFixed(3), top: +fx.top.toFixed(3), grip: +fx.grip.toFixed(3), noStart: fx.noStart };`, 60000);
  out.sedan = await dataOf('Sedan P');
  out.sports = await dataOf('Esportivo P');
  out.pickup = await dataOf('Picape P');
  out.truck = await dataOf('Caminhão P');
  out.moto = await dataOf('Moto P');
  out.plane = await dataOf('Avião P');

  // jogadora tenta mexer no motor: o servidor recusa
  out.playerErr = await ev(P.page, `
    const app = window.vtt; let err = null;
    try { await app.socket.request('veh.part.set', { sceneId: app.store.viewSceneId, id: ${JSON.stringify(ids['Sedan P'])}, partId: 'block', state: 0 }); } catch (e) { err = String(e.message || e); }
    return err;`, 30000);
  // mestre quebra o bloco do motor do sedã (estado 20) e os cabeçotes (30)
  await ev(page, `
    const app = window.vtt; const sid = app.store.viewSceneId, id = ${JSON.stringify(ids['Sedan P'])};
    await app.socket.request('veh.part.set', { sceneId: sid, id, partId: 'block', state: 20 });
    await app.socket.request('veh.part.set', { sceneId: sid, id, partId: 'heads', state: 30 });
    await new Promise(r => setTimeout(r, 1200));
    return true;`, 60000);
  out.sedanBroken = await dataOf('Sedan P');
  out.sedanStored = await ev(page, `const e = window.vtt.store.entity(${JSON.stringify(ids['Sedan P'])}); return { has: Array.isArray(e.vehicle?.parts), block: e.vehicle?.parts?.find(p => p.id === 'block')?.state ?? null };`, 30000);
  // ajuste do mestre: força 0 → sem penalidade
  await ev(page, `
    const app = window.vtt; const sid = app.store.viewSceneId, id = ${JSON.stringify(ids['Sedan P'])};
    await app.socket.request('veh.part.cfg', { sceneId: sid, id, cfg: { strength: 0 } });
    await new Promise(r => setTimeout(r, 1000));
    return true;`, 60000);
  out.sedanNoPenalty = await dataOf('Sedan P');
  // jogadora não ajusta o cfg
  out.playerCfgErr = await ev(P.page, `
    const app = window.vtt; let err = null;
    try { await app.socket.request('veh.part.cfg', { sceneId: app.store.viewSceneId, id: ${JSON.stringify(ids['Sedan P'])}, cfg: { strength: 2 } }); } catch (e) { err = String(e.message || e); }
    return err;`, 30000);

  out.pass = out.sedan.engine === 'i4' && out.sedan.tires === 4 && out.sedan.kinds.includes('block') && out.sedan.kinds.includes('oil') && out.sedan.power === 1
    && out.sports.engine === 'v8' && out.pickup.engine === 'v8' && out.truck.engine === 'diesel' && out.truck.tires === 6
    && out.moto.engine === 'moto' && out.moto.tires === 2 && out.plane.engine === 'piston' && out.plane.tires === 0 && !out.plane.kinds.includes('brakes')
    && typeof out.playerErr === 'string' && /mestre/i.test(out.playerErr)
    && typeof out.playerCfgErr === 'string' && /mestre/i.test(out.playerCfgErr)
    && out.sedanStored.has && out.sedanStored.block === 20
    && out.sedanBroken.power < 0.9 && out.sedanBroken.top < 1 && out.sedanBroken.block === 20
    && out.sedanNoPenalty.power === 1 && out.sedanNoPenalty.top === 1;
  await P.ctx?.close?.().catch(() => {});
  return out;
};
