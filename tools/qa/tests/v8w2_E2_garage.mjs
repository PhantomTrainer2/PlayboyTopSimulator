// V8 pacote E2 (oficinas e manutenção de veículos), teste dedicado:
// 1) gera uma cidade moderna ('city') e uma cyberpunk, ambas tamanho médio: acha as oficinas (elevador), confere
//    mecânicos (2 por oficina), carro no elevador, órfãos (sem groupId) e erros do validateMap;
// 2) coloca a cidade moderna na cena: fluxo de manutenção no carro da oficina (jogadora abre o capô, rola a perícia
//    d20, troca a peça por uma spare-* do inventário e o estado da peça muda no SERVIDOR);
// 3) print do mecânico da oficina da cidade moderna em conserto (svc_repair, ferramenta na mão);
// 4) cidade cyberpunk em outra cena: oficina cyber com mecânico cyberarm e carro no elevador.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { ev, sleep } from './v5d_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { gen: {}, checks: {}, prints: {} };
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora QA', msgs);
  await mainEval(page, T_HELPERS);

  // ---------------------------------------------------------------- 1) geração e validação (sem colocar na cena)
  const gen = await mainEval(page, `
    const t = window.__t, G = await t.mods(); const { validateMap } = await import('/js/build/validate.js');
    const res = {};
    for (const [type, seed] of [['city', 1], ['cyberpunk', 1]]) {
      const map = G.generateMap(type, { size: 'medium', seed }); const E = map.entities;
      const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
      const elev = E.filter(e => e.kind === 'prop' && e.name === 'Elevador de carro');
      const mech = E.filter(e => e.kind === 'token' && e.npc?.role === 'mechanic');
      const cars = E.filter(e => e.kind === 'prop' && e.name === 'Carro no elevador');
      const per = elev.map(el => ({ mech: mech.filter(m => dist(m.position, el.position) < 4).length, car: cars.filter(c => dist(c.position, el.position) < 3).length }));
      const orph = [...elev, ...mech, ...cars].filter(e => !e.groupId).length;
      const v = validateMap(E);
      res[type] = { seed, n: E.length, garages: elev.length, per, orph, nErr: v.errors.length, errors: v.errors.slice(0, 3).map(x => String(x.msg || x.message || x.kind || x).slice(0, 160)), nWarn: v.warnings.length };
    }
    return res;`, 900000);
  out.gen = gen.r || { err: gen.e };
  if (!gen.r) return out;

  // ---------------------------------------------------------------- 2) cidade moderna na cena + manutenção
  await mainEval(page, `
    const t = window.__t, G = await t.mods(), st = t.app.store;
    const map = G.generateMap('city', { size: 'medium', seed: 1 }); const ents = structuredClone(map.entities);
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    await t.sleep(4000); return ents.length;`, 900000);
  const car = await ev(page, `
    const app = window.vtt, st = app.store;
    for (let i = 0; i < 480 && !Object.values(st.scene.entities).some(e => e.name === 'Carro no elevador'); i++) await new Promise(r => setTimeout(r, 250));
    const v = Object.values(st.scene.entities).find(e => e.kind === 'prop' && e.name === 'Carro no elevador');
    const m = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.npc?.role === 'mechanic');
    for (let i = 0; i < 400 && !app.vehicles.manager.metaOf(v?.id); i++) await new Promise(r => setTimeout(r, 250));
    const VP = await import('/js/shared/vehicleParts.js');
    return v ? { id: v.id, pos: v.position, meta: !!app.vehicles.manager.metaOf(v.id), engine: app.vehicles.manager.metaOf(v.id)?.engineBay?.engine || null, parts: VP.partsOf(v).map(p => ({ id: p.id, kind: p.kind })), mech: m ? { id: m.id, pos: m.position, name: m.name } : null } : null;`, 240000);
  out.checks.carInScene = car;
  if (!car) return out;
  const pid = await ev(page, `return Object.values(window.vtt.store.state.users).find(u => u.role === 'player')?.id || null;`, 30000);
  // ficha da jogadora (perícia) e token perto do carro (até 2,5 m), dono = jogadora
  const tok = await ev(page, `
    const app = window.vtt, st = app.store, car = ${JSON.stringify(car)};
    const { createEntity } = await import('/js/shared/entities.js');
    const { createActorData } = await import('/js/ui/sheet.js');
    const sys = st.system('dnd5e');
    const base0 = createActorData(sys, Object.keys(sys.actorTypes || {})[0]);
    const actor = await app.socket.request('actor.create', { actor: { name: 'Ficha Oficina QA', systemId: 'dnd5e', type: base0.type, data: base0.data, ownerIds: [${JSON.stringify(pid)}], visibility: 'all' } });
    const pos = [car.pos[0] + 2.0, 0, car.pos[2] + 1.0]; // lado oposto ao mecânico da esquerda (print limpo)
    await st.createEntities([createEntity('token', { name: 'Jogadora Oficina', position: pos, ownerIds: [${JSON.stringify(pid)}], actorId: actor.id })]);
    await new Promise(r => setTimeout(r, 1500));
    const id = Object.values(st.scene.entities).find(e => e.name === 'Jogadora Oficina')?.id;
    return { id, actor: actor.id, pos };`, 120000);
  out.checks.tok = tok;
  // peça de reposição (spare-*) no inventário da jogadora; a peça do carro começa estragada (20%)
  const part = await ev(page, `
    const app = window.vtt, st = app.store, car = ${JSON.stringify(car)};
    const V = await import('/js/shared/vehicleParts.js');
    const cands = (car.parts || []).filter(p => V.SPARE_PARTS[p.kind]);
    const obj = ['battery', 'airfilter', 'oil', 'oilfilter'].map(k => cands.find(p => p.kind === k)).find(Boolean) || cands[0];
    const pick = obj.id, pkind = obj.kind, label = V.SPARE_PARTS[pkind];
    await app.socket.request('veh.part.set', { sceneId: st.viewSceneId, id: car.id, partId: pick, state: 20 });
    await app.socket.request('inv.add', { sceneId: st.viewSceneId, entityId: ${JSON.stringify(tok.id)}, item: { kind: 'generic', name: 'Peça de reposição: ' + label, icon: '🔩', qty: 1, data: { partKind: pkind } } });
    return { pick, kind: pkind, label };`, 120000);
  out.checks.part = part;
  const S = { sid: await ev(page, `return window.vtt.store.viewSceneId;`), vid: car.id, tok: tok.id };
  // a jogadora abre o capô (inspeção) pela visão do motor
  const open = await ev(P.page, `
    const app = window.vtt; const ok = await app.vehicles.inspectEngine(${JSON.stringify(car.id)}, ${JSON.stringify(tok.id)}).catch(e => 'err ' + e); await new Promise(r => setTimeout(r, 1500));
    return { ok, hood: !!app.store.entity(${JSON.stringify(car.id)})?.vehicle?.hood };`, 120000);
  out.checks.open = open;
  // perícia (d20): até 3 rolagens; se a primeira falhar, o mestre baixa a dificuldade para 0,5 (minigames desligados)
  const rolls = [];
  for (let k = 0; k < 4; k++) {
    await sleep(3200); // o servidor limita a cadência de serviços (Calma: espere um instante)
    if (k === 1) await ev(page, `await window.vtt.socket.request('veh.maint.cfg', { cfg: { minigames: false, difficulty: 0.5 } }); return 1;`, 30000);
    const r = await ev(P.page, `let e = null, r = null; try { r = await window.vtt.socket.request('veh.maint.start', { sceneId: ${JSON.stringify(S.sid)}, vehicleId: ${JSON.stringify(S.vid)}, partId: ${JSON.stringify(part.pick)}, action: 'replace', tokenId: ${JSON.stringify(S.tok)}, mode: 'roll' }); } catch (x) { e = String(x.message || x); } return { e, r };`, 60000);
    rolls.push(r);
    if (r.r?.ok) break;
  }
  out.checks.rolls = rolls;
  out.checks.rollOk = !!rolls.at(-1)?.r?.ok;
  await sleep(800);
  // estado no servidor: a peça do carro e o item de reposição do inventário
  out.afterServer = await ev(page, `
    const st = window.vtt.store, car = st.entity(${JSON.stringify(S.vid)}), tok = st.entity(${JSON.stringify(S.tok)});
    const p = (car.vehicle.parts || []).find(x => x.id === ${JSON.stringify(part.pick)});
    const spare = (tok.inventory?.items || []).filter(i => i.data?.partKind === ${JSON.stringify(part.kind)}).length;
    return { state: p?.state ?? null, spare };`, 60000);
  out.checks.stateChanged = out.afterServer.state !== 20 && out.afterServer.state != null;
  out.checks.spareConsumed = out.checks.rollOk ? out.afterServer.spare === 0 : out.afterServer.spare === 1;
  // print: mecânico da oficina da cidade moderna em conserto (svc_repair, ferramenta na mão)
  if (car.mech) {
    out.prints.cityMech = await ev(page, `
      const app = window.vtt, st = app.store, m = st.entity(${JSON.stringify(car.mech.id)}), v = app.scenes.view(m.id);
      v._svcName = 'svc_repair'; v._svcOut = undefined; await window.__t.sleep(2500);
      let anim = null; try { anim = app.social.animFor(v, m)?.anim ?? null; } catch (e) { anim = 'err'; }
      const p = m.position, c = ${JSON.stringify(car.pos)};
      // câmera do lado de fora: do centro do carro para o mecânico, mais 1,8 m
      let dx = p[0] - c[0], dz = p[2] - c[2]; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      app.cameras.setMode('orbit'); app.engine.camera.position.set(p[0] + dx * 1.8, p[1] + 1.3, p[2] + dz * 1.8); app.cameras.controls.target.set(p[0], p[1] + 1.05, p[2]); app.cameras.controls.update();
      await window.__t.sleep(2500); return { anim, id: m.id, name: m.name, cyberarm: m.media?.recipe?.acc?.cyberarm?.id ?? null };`, 120000);
    await page.screenshot({ path: `${outDir}/v8w2E2-city-mech-repair.png` });
  }
  // ---------------------------------------------------------------- 4) cidade cyberpunk em outra cena
  const cy = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store, G = await t.mods();
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'Cyber QA' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    const map = G.generateMap('cyberpunk', { size: 'medium', seed: 1 }); const ents = structuredClone(map.entities);
    for (let i = 0; i < ents.length; i += 80) await st.createEntities(ents.slice(i, i + 80));
    await t.sleep(4000);
    const m = ents.find(e => e.kind === 'token' && e.npc?.role === 'mechanic' && e.npc?.era === 'cyberpunk');
    return { n: ents.length, mech: m ? m.name : null };`, 900000);
  out.checks.cyberScene = cy.r || { err: cy.e };
  out.prints.cyberFar = await ev(page, `
    const app = window.vtt, st = app.store;
    const v = Object.values(st.scene.entities).find(e => e.kind === 'prop' && e.name === 'Carro no elevador');
    const m = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.npc?.role === 'mechanic');
    if (!v || !m) return null;
    const p = m.position; app.cameras.setMode('orbit'); app.engine.camera.position.set(p[0] + 4, p[1] + 3, p[2] + 6); app.cameras.controls.target.set(p[0] - 1, p[1] + 1, p[2] - 1); app.cameras.controls.update();
    await window.__t.sleep(3000); return { car: v.position, mech: m.name, cyberarm: m.media?.recipe?.acc?.cyberarm?.id ?? null };`, 120000);
  await page.screenshot({ path: `${outDir}/v8w2E2-cyber-city-garage.png` });
  // ---------------------------------------------------------------- critérios
  const g = out.gen;
  out.pass = !!g.city && !!g.cyberpunk && g.city.garages >= 1 && g.cyberpunk.garages >= 1
    && g.city.per.every(x => x.mech === 2 && x.car === 1) && g.cyberpunk.per.every(x => x.mech === 2 && x.car === 1)
    && g.city.orph === 0 && g.cyberpunk.orph === 0 && g.city.nErr === 0 && g.cyberpunk.nErr === 0
    && out.checks.rollOk && out.checks.stateChanged && out.checks.spareConsumed;
  return out;
};
