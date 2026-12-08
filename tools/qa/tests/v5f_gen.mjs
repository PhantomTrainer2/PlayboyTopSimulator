// V5 pacote F — itens 31 (lousa na frente dos alunos), 56 (veículos de verdade), 60 (igreja), 93 (fogueiras e lareiras).
// Gera cada coisa na cena atual, confere os dados (orientação das carteiras, veículos 'veh:*' reconhecidos pelo sistema
// de veículos, igreja completa, fogo que acende/apaga com luz e chamas) e tira prints (olhar!).
import { mainEval, joinAsGM } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS);
  const out = {};
  const shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: `${outDir}/${name}.png` }); };
  await mainEval(page, `await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 12, 'environment.timeSpeed': 0 });`);

  // ---------------- 31: escola — carteiras olham para a lousa
  out.school = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    await f.gen('school', { size: 'medium', seed: 4, style: 'modern' });
    await f.hideRoofs(true);
    await f.sleep(5000);
    const E = Object.values(st.scene.entities);
    const boards = E.filter(e => e.primitive === 'pack:chalkboard'), desks = E.filter(e => e.primitive === 'pack:school-desk');
    // Sala de artes (school-art) e de música (school-music) têm carteiras SEM lousa de propósito (cavalete e piano).
    // Só conta como "carteira de sala de aula" a que tem uma lousa a até 9 m; as demais são sala de artes/música e
    // não entram no critério de orientação. Conta-se à parte para conferir que existem.
    let bad = 0, semLousa = 0, comLousa = 0, otherRoom = 0; const badList = [];
    const walls = E.filter(e => e.kind === 'wall' && e.a && e.b);
    for (const d of desks) {
      // W3 (geradores): a lousa só vale se estiver no MESMO andar (y): a sala de artes/música do andar de cima (y=3)
      // não tem lousa própria e, sem este filtro, era pareada com a lousa do térreo (y=0,02) a <9 m, sem parede no meio.
      let b = null, bd = 1e9; for (const x of boards) { if (Math.abs(x.position[1] - d.position[1]) > 1.5) continue; const k = Math.hypot(x.position[0] - d.position[0], x.position[2] - d.position[2]); if (k < bd) { bd = k; b = x; } }
      if (bd > 9) { semLousa++; continue; }
      // a lousa só vale se estiver na MESMA sala: uma parede entre a carteira e a lousa indica sala vizinha (sem lousa)
      const cross = walls.some(w => { const ax = w.a[0], az = w.a[1], bx = w.b[0], bz = w.b[1]; const px = d.position[0], pz = d.position[2], qx = b.position[0], qz = b.position[2];
        const o1 = (qx - px) * (az - pz) - (qz - pz) * (ax - px), o2 = (qx - px) * (bz - pz) - (qz - pz) * (bx - px);
        const o3 = (bx - ax) * (pz - az) - (bz - az) * (px - ax), o4 = (bx - ax) * (qz - az) - (bz - az) * (qx - ax);
        return o1 * o2 < 0 && o3 * o4 < 0; });
      if (cross) { otherRoom++; continue; }
      comLousa++;
      const r = d.rotation[1], look = [-Math.sin(r), -Math.cos(r)], v = [b.position[0] - d.position[0], b.position[2] - d.position[2]], l = Math.hypot(...v);
      if ((look[0] * v[0] + look[1] * v[1]) / l < 0.3) { bad++; badList.push({ d: [+d.position[0].toFixed(2), +d.position[2].toFixed(2)], r: +r.toFixed(3), b: [+b.position[0].toFixed(2), +b.position[2].toFixed(2)], dist: +l.toFixed(2), dot: +((look[0] * v[0] + look[1] * v[1]) / l).toFixed(2), tags: [d.estab, d.room, d.zone, d.group, d.parent].filter(Boolean).map(String) }); }
    }
    const b0 = boards[0];
    const fx = Math.sin(b0.rotation[1]), fz = Math.cos(b0.rotation[1]);
    f.cam(b0.position[0] + fx * 9, 9, b0.position[2] + fz * 9 + 0.01, b0.position[0] + fx * 3.5, 0, b0.position[2] + fz * 3.5);
    await f.frames(40);
    return { boards: boards.length, desks: desks.length, comLousa, semLousa, otherRoom, walls: walls.length, bad, badList: badList.slice(0, 30), boardsAt: boards.map(x => [+x.position[0].toFixed(2), +x.position[2].toFixed(2), +x.rotation[1].toFixed(3)]) };`, 120000)).r;
  await shot('v5f_school');

  // ---------------- 56: cidade com veículos de verdade + conversão de veículos antigos
  out.city = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    await f.clear();
    const m = await f.gen('city', { size: 'small', seed: 3 });
    const { createEntity } = await import('/js/shared/entities.js');
    // um carro "de enfeite" antigo (cena velha): o anfitrião do mestre troca por um veículo de verdade
    await st.createEntities([createEntity('prop', { name: 'Carro', primitive: 'pack:modern-car', params: { color: '#2255aa' }, position: [0, 0.02, 0], rotation: [0, 0.5, 0], collider: 'box' })]);
    await f.sleep(9000);
    const E = Object.values(st.scene.entities);
    const veh = E.filter(e => (e.primitive || '').startsWith('veh:'));
    const legacy = E.filter(e => /^pack:(modern-car|police-car|car-wreck|van|pickup|motorcycle|bicycle|cart)$/.test(e.primitive || ''));
    const known = f.app.vehicles?.list?.().length ?? null;
    const built = veh.filter(e => f.app.vehicles?.manager?.metaOf?.(e.id)).length;
    const conv = veh.find(e => Math.abs(e.position[0]) < 0.01 && Math.abs(e.position[2]) < 0.01);
    const { listPrimitives } = await import('/js/engine/primitives.js');
    const inCatalog = listPrimitives().filter(d => /^pack:(modern-car|police-car|car-wreck|van|pickup|motorcycle|bicycle|cart)$/.test(d.id)).map(d => d.id);
    const c0 = veh.find(e => e.primitive === 'veh:sedan' || e.primitive === 'veh:hatch') || veh[0];
    f.cam(c0.position[0] + 6, 4, c0.position[2] + 6, c0.position[0], 0.6, c0.position[2]);
    await f.frames(40);
    return { gen: m.entities.filter(e => (e.primitive || '').startsWith('veh:')).length, veh: veh.length, known, built, legacy: legacy.length, converted: conv ? conv.primitive + ' ' + conv.params?.color : null, inCatalog };`, 120000)).r;
  await shot('v5f_city_cars');
  // dirigível de verdade: um token entra no carro (servidor aceita, motor liga)
  out.drive = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    const car = Object.values(st.scene.entities).find(e => e.primitive === 'veh:sedan' || e.primitive === 'veh:hatch' || e.primitive === 'veh:suv');
    const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('token', { name: 'Motorista', position: [car.position[0] + 2, 0, car.position[2]] })]);
    const tid = r.ids[0];
    await f.sleep(800);
    await f.app.vehicles.enter(tid, car.id, 0);
    await f.sleep(2500);
    const c = st.entity(car.id), t = st.entity(tid);
    return { car: car.primitive, inside: t.vehicleId === car.id, engine: !!c.vehicle?.engine, fuelCap: c.vehicle?.fuelCap ?? null, fuel: c.vehicle?.fuel ?? null };`, 60000)).r;

  // ---------------- 60: igreja (moderna e medieval)
  for (const style of ['modern', 'medieval']) {
    out['church_' + style] = (await mainEval(page, `
      const f = window.__f, st = f.app.store;
      await f.clear();
      const m = await f.gen('church', { size: 'medium', seed: 2, style: '${style}' });
      await f.sleep(6000);
      const E = Object.values(st.scene.entities);
      const cnt = id => E.filter(e => e.primitive === 'pack:' + id).length;
      const nave = E.find(e => e.primitive === 'pack:church-altar');
      const tower = E.find(e => e.primitive === 'pack:bell-tower');
      f.cam(14, 9, 26, 0, 3, 0);
      await f.frames(40);
      return { ents: E.length, pews: cnt('pew'), altar: cnt('church-altar'), pulpit: cnt('pulpit'), confessional: cnt('confessional'), glass: cnt('stained-glass'), rose: cnt('rose-window'), tower: !!tower, priest: E.filter(e => e.npc?.role === 'priest').length, altarZ: nave?.position[2] };`, 120000)).r;
    await shot('v5f_church_' + style + '_out');
    await mainEval(page, `
      const f = window.__f, st = f.app.store;
      const E = Object.values(st.scene.entities);
      const door = E.find(e => e.kind === 'door' && e.name === 'Portal da igreja');
      const alt = E.find(e => e.primitive === 'pack:church-altar');
      f.cam(alt.position[0], 2.4, (door.a[1] + door.b[1]) / 2 - 1.2, alt.position[0], 1.2, alt.position[2]);
      await f.frames(40);`);
    await shot('v5f_church_' + style + '_in');
  }
  // sino toca (interact 'bell' → rungAt)
  out.bell = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    const tw = Object.values(st.scene.entities).find(e => e.primitive === 'pack:bell-tower');
    const r = await st.interact(tw.id, 'toggle');
    await f.sleep(600);
    return { result: r?.result, rungAt: !!st.entity(tw.id).interact?.rungAt };`)).r;

  // ---------------- 93: fogueira (acampamento) e lareira (taverna) à noite, acendem e apagam
  out.fire = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    await f.clear();
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22 });
    await f.gen('camp', { size: 'small', seed: 1 });
    await f.sleep(6000);
    const fire = Object.values(st.scene.entities).find(e => e.primitive === 'pack:campfire');
    const comps = () => Object.values(st.scene.entities).filter(x => x.companionOf === fire.id).map(x => x.kind + ':' + (x.off ? 'off' : 'on'));
    f.cam(fire.position[0] + 5, 3.2, fire.position[2] + 5, fire.position[0], 0.4, fire.position[2]);
    try { f.app.audio.unlock?.(); await f.app.audio.context?.resume?.(); } catch { }
    await f.sleep(1500); await f.frames(40);
    return { id: fire.id, state: fire.interact?.state, comps: comps(), audio: f.app.audio.context?.state, sounds: f.app.fires?.sounds?.slots?.size ?? null };`, 120000)).r;
  await shot('v5f_campfire_on');
  out.fireOff = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    const fire = st.entity(${JSON.stringify(out.fire?.id || '')});
    f.app.interaction.interactWith(fire, 'toggle');
    await f.sleep(2000); await f.frames(20);
    const comps = Object.values(st.scene.entities).filter(x => x.companionOf === fire.id).map(x => x.kind + ':' + (x.off ? 'off' : 'on'));
    return { state: st.entity(fire.id).interact?.state, comps, sounds: f.app.fires?.sounds?.slots?.size ?? null };`)).r;
  await shot('v5f_campfire_off');
  out.hearth = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    await f.clear();
    await f.gen('tavern', { size: 'small', seed: 2 });
    await f.hideRoofs(true);
    await f.sleep(6000);
    const E = Object.values(st.scene.entities);
    const fp = E.find(e => e.primitive === 'pack:inn-fireplace' || e.primitive === 'pack:fireplace' || e.primitive === 'pack:brazier');   // V8 D2: a taverna nova tem lareira própria
    const comps = E.filter(x => x.companionOf === fp?.id).map(x => x.kind);
    const fx = Math.sin(fp.rotation[1]), fz = Math.cos(fp.rotation[1]);
    f.cam(fp.position[0] + fx * 4.5, 2.6, fp.position[2] + fz * 4.5, fp.position[0], 0.9, fp.position[2]);
    await f.frames(40);
    // catálogo: as lareiras/fogueiras novas existem e criam luz + chamas companheiras
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const cat = ['pack:fireplace', 'pack:fireplace-modern', 'pack:bonfire', 'pack:fire-pit'].map(id => { const l = primitiveEntities(id, [0, 0, 0]); return id + ':' + l.map(e => e.kind).join('+') + ':' + l[0].interact?.type; });
    return { kind: fp?.primitive, comps, cat };`, 120000)).r;
  await shot('v5f_fireplace');
  // as 4 peças novas lado a lado, à noite
  await mainEval(page, `
    const f = window.__f, st = f.app.store;
    await f.clear();
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const list = [];
    ['pack:fireplace', 'pack:fireplace-modern', 'pack:bonfire', 'pack:fire-pit', 'pack:campfire', 'pack:brazier'].forEach((id, k) => list.push(...primitiveEntities(id, [(k - 2.5) * 3.2, 0, 0])));
    await st.createEntities(list);
    await f.sleep(5000);
    f.cam(0, 4, 11, 0, 0.9, 0);
    await f.frames(60);`, 60000);
  await shot('v5f_fires_catalog');

  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !!(out.school?.desks > 10 && out.school.bad === 0 && out.school.comLousa > 0 && out.school.boards >= 2
    && out.city?.veh >= 3 && out.city.legacy === 0 && out.city.converted?.startsWith('veh:sedan') && !out.city.inCatalog?.length && out.city.built >= 3
    && out.drive?.inside && out.drive.engine
    && out.church_modern?.pews >= 10 && out.church_modern.altar >= 1 && out.church_modern.tower && out.church_modern.glass >= 4 && out.church_medieval?.priest === 1
    && out.bell?.rungAt
    && out.fire?.comps?.length === 2 && out.fireOff?.state === 'off' && out.fireOff.comps.every(c => c.endsWith(':off'))
    && (out.fire.audio !== 'running' || (out.fire.sounds >= 1 && out.fireOff.sounds === 0))
    && out.hearth?.comps?.length === 2 && out.hearth.cat.every(c => c.includes('light+emitter') && c.endsWith(':fire'))
    && !out.errors.length);
  return out;
};
