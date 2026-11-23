// V8 pacote E (veículos): motor visível por tipo (moto exposta, caminhão diesel, avião de pistão, lancha de popa).
// Para cada veículo: abre a visão do motor pela API (inspectEngine), confere que a malha do motor existe, que a
// carroceria que a esconde some (capô 'hideOnly') e que ela volta ao fechar. Tira um print por tipo.
// Também confere a regra pura de manutenção (vehicleParts.js): ações novas, insumos e peças de reposição.
// Prints: v8w2E-moto.png, v8w2E-truck.png, v8w2E-plane.png, v8w2E-boat.png
import { joinAsGM } from '../lib.mjs';
import { ev, sleep } from './v5d_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const ids = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const list = [['Moto', 'veh:motorcycle', [-6, 0, 0]], ['Caminhao', 'veh:truck', [9, 0, 0]], ['Aviao', 'veh:plane', [0, 0, 14]], ['Lancha', 'veh:speedboat', [-14, 0, 0]]];
    await st.createEntities(list.map(([name, primitive, position]) => createEntity('prop', { name, primitive, position, rotation: [0, 0, 0] })));
    await new Promise(r => setTimeout(r, 2000));
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    const ids = { Moto: E('Moto'), Caminhao: E('Caminhao'), Aviao: E('Aviao'), Lancha: E('Lancha') };
    for (let i = 0; i < 160 && !Object.values(ids).every(id => app.vehicles.manager.metaOf(id)); i++) await new Promise(r => setTimeout(r, 250));
    return ids;`, 120000);
  out.ids = ids;
  const kinds = { Moto: 'moto', Caminhao: 'truck', Aviao: 'plane', Lancha: 'boat' };
  const probe = async id => ev(page, `
    const app = window.vtt, mgr = app.vehicles.manager, id = ${JSON.stringify(id)};
    const e = app.store.entity(id), meta = mgr.metaOf(id), P = mgr.handleOf(id)?.parts || {}, rt = mgr.rt.get(id);
    const hidden = { engBody: P.engBody ? P.engBody.visible : null, hood: P.hood ? P.hood.visible : null, outboard: P.outboard ? P.outboard.visible : null };
    const mesh = rt?.engMesh || null;
    let nan = null, verts = 0;
    if (mesh) { verts = mesh.geometry.attributes.position.count; nan = [...mesh.geometry.attributes.position.array].some(v => !Number.isFinite(v)); }
    return { hasBay: !!meta?.engineBay, engine: meta?.engineBay?.engine || null, hood: !!e?.vehicle?.hood, viewOpen: app.vehicles.engineView.current === id,
      engMesh: !!mesh, engVisible: !!mesh?.visible, verts, nan, hidden };`, 60000);
  const results = {};
  for (const [name, id] of Object.entries(ids)) {
    const r = { kind: kinds[name], id, before: await probe(id) };
    r.opened = await ev(page, `const app = window.vtt; const ok = await app.vehicles.inspectEngine(${JSON.stringify(id)}); return ok;`, 60000).catch(e => 'err: ' + String(e).slice(0, 120));
    await sleep(2500);
    r.open = await probe(id);
    await page.screenshot({ path: `${outDir}/v8w2E-${kinds[name]}.png` }).catch(() => {});
    await ev(page, `window.vtt.vehicles.engineView.close(); return 1;`, 30000).catch(() => 0);
    await sleep(2000);
    r.closed = await probe(id);
    results[name] = r;
  }
  out.results = results;
  // regra pura de manutenção (vehicleParts.js): ações novas, insumo de óleo/arrefecimento e peça de reposição
  out.maint = await ev(page, `
    const V = await import('/js/shared/vehicleParts.js');
    const plugs = { kind: 'plugs', state: 40 }, oil = { kind: 'oil', state: 30, level: 20 }, cool = { kind: 'coolant', state: 80, level: 30 };
    return {
      ids: Object.keys(V.MAINT), spare: Object.keys(V.SPARE_PARTS).length,
      applies: [V.maintApplies('plugs', plugs), V.maintApplies('plugs', oil), V.maintApplies('coolant', cool), V.maintApplies('tire', { kind: 'tire' })],
      outcome: [V.maintOutcome(0.9, 1).ok, V.maintOutcome(0.2, 1).ok, V.maintOutcome(0.5, 2).ok],
      state: V.maintState('plugs', plugs, 1),
    };`, 60000);
  // critérios: cada tipo com o motor visível ao abrir, a carroceria oculta, e volta ao fechar
  const crit = {};
  for (const [name, r] of Object.entries(results)) {
    const o = r.open || {}, c = r.closed || {};
    const hiddenOk = (name === 'Moto' ? o.hidden?.engBody === false : name === 'Lancha' ? o.hidden?.outboard === false : (name === 'Caminhao' || name === 'Aviao') ? o.hidden?.hood === false : true);
    const restoredOk = (name === 'Moto' ? c.hidden?.engBody === true : name === 'Lancha' ? c.hidden?.outboard === true : (name === 'Caminhao' || name === 'Aviao') ? c.hidden?.hood === true : true);
    crit[name] = {
      bay: !!r.before?.hasBay, engVisibleOpen: !!o.engVisible, meshOk: o.verts > 0 && o.nan === false, bodyHiddenWhenOpen: hiddenOk, bodyBackWhenClosed: restoredOk,
      hoodClosedAfter: c.hood === false || c.hood === undefined,
    };
    crit[name].pass = Object.values(crit[name]).every(Boolean);
  }
  out.crit = crit;
  out.pass = Object.values(crit).every(c => c.pass) && out.maint.applies.join() === 'true,false,true,true' && out.maint.outcome.join() === 'true,false,false';
  return out;
};
