// V8 X9 — fecha 3 ressalvas da auditoria (checklist_v5 P12, P15, P16):
//   P12 (2.4g) olho mágico: pular/agachar travados enquanto se espia; porta-objeto (prop 'door:<tipo>') também tem olho mágico.
//   P15 (2.4c) arrastar: fusível e controle remoto também valem vindos da MÃO e do SOLO (janela de um contêiner no chão).
//   P16 (2.1c) ação livre: alvo com ficha oculta ao jogador → o servidor rola contra a CA REAL (combat.hitRoll), sem revelar a ficha.
// Parte Node (sem navegador): server/mods/hitRoll.js com o sistema real. Parte navegador: node tools/qa/run.mjs <base> tests/x9_p12_p15_p16.mjs <saida>
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { loadBuiltinSystems } from '../../../server/rooms.js';
import { register as registerHitRoll } from '../../../server/mods/hitRoll.js';

const here = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- P16 (Node): CA real do servidor
export function hitRollNode() {
  loadBuiltinSystems(path.join(here, '..', '..', '..', 'server', 'systems'));
  const handlers = {};
  let visible = true, gm = false;
  registerHitRoll({ handlers, isGM: () => gm, canSeeEntity: () => visible });
  const mkRoom = tokens => ({ state: { systems: {}, activeSceneId: 's1', scenes: { s1: { entities: Object.fromEntries(tokens.map(t => [t.id, t])) } }, actors: {
    op: { id: 'op', systemId: 'ordem-paranormal', type: 'agente', data: { atributos: { AGI: 3 }, defesaBonus: 6 }, effects: [] },
    dnd: { id: 'dnd', systemId: 'dnd5e', type: 'personagem', data: { ca: 18 }, effects: [] },
    gen: { id: 'gen', systemId: 'generic', type: 'personagem', data: { defesa: 14 }, effects: [] },
  } } });
  const T = (id, extra) => ({ id, kind: 'token', ...extra });
  const room = mkRoom([T('op', { actorId: 'op' }), T('dnd', { actorId: 'dnd' }), T('gen', { actorId: 'gen' }), T('stat', { stats: { ac: 14 } }), T('none', {}), T('shield', { actorId: 'dnd', class: { active: { s: { look: 'shield' } } } })]);
  const orig = Math.random;
  const roll = (targetId, nat, bonus) => { Math.random = () => (nat - 1) / 20 + 0.001; try { return handlers['combat.hitRoll']({}, room, { sceneId: 's1', targetId, bonus }); } finally { Math.random = orig; } };
  const checks = [];
  const ck = (n, ok, d) => checks.push({ n, ok: !!ok, d });
  // OP: defesa derivada = 10 + AGI(3) + defesaBonus(6) = 19
  ck('OP (CA derivada 19): nat 10 + 8 = 18 erra', roll('op', 10, 8).hit === false, roll('op', 10, 8));
  ck('OP: nat 11 + 8 = 19 acerta', roll('op', 11, 8).hit === true);
  ck('D&D ca 18: nat 12 + 5 = 17 erra; nat 13 + 5 = 18 acerta', roll('dnd', 12, 5).hit === false && roll('dnd', 13, 5).hit === true);
  ck('Genérico defesa 14: 14 acerta, 13 erra', roll('gen', 9, 5).hit === true && roll('gen', 8, 5).hit === false);
  ck('token sem ficha usa stats.ac (14)', roll('stat', 9, 5).hit === true && roll('stat', 8, 5).hit === false);
  ck('sem CA conhecida: 10 (como o cliente)', roll('none', 10, 0).hit === true && roll('none', 9, 0).hit === false);
  ck('efeito de classe "shield" soma +5 (18 → 23)', roll('shield', 17, 5).hit === false && roll('shield', 18, 5).hit === true);
  ck('nat 20 sempre acerta (crítico) e nat 1 sempre erra', roll('op', 20, -20).hit === true && roll('op', 20, -20).crit === true && roll('op', 1, 40).hit === false);
  const r = roll('op', 12, 8);
  ck('a resposta NÃO traz a CA nem a ficha', JSON.stringify(Object.keys(r).sort()) === JSON.stringify(['crit', 'hit', 'nat', 'total']), r);
  ck('o d20 é do servidor e o bônus é limitado (+999 vira +40)', roll('op', 5, 999).total === 45, roll('op', 5, 999));
  visible = false;
  let denied = false; try { roll('op', 10, 0); } catch { denied = true; }
  ck('alvo que o jogador não vê → recusado', denied);
  gm = true; visible = false;
  ck('mestre enxerga qualquer alvo', roll('op', 10, 0).total === 10);
  return checks;
}

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const checks = [];
  const ck = (n, ok, d) => checks.push({ n, ok: !!ok, d });
  for (const c of hitRollNode()) checks.push(c);

  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms)); const t = async f => { try { const r = await f(); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; } }; `;
  const gm = (code, tm) => ev(page, PRE + code, tm);
  const pl = (code, tm) => ev(P.page, PRE + code, tm);
  const out = {};

  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const propDoor = (name, type, pos, ry, state = 'closed', extra = {}) => createEntity('prop', { name, primitive: 'door:' + type, params: { w: 0.95, h: 2.15, color: null, slide: 'right' }, position: pos, rotation: [0, ry, 0], collider: 'box', interact: { type: 'door', state, doorType: type, ...extra } });
    const br = primitiveEntities('pack:breaker-panel', [-12, 0, 12], { rotY: 0 })[0];
    const gen = primitiveEntities('pack:generator', [-12, 0, 2], { rotY: 0 })[0];
    const ac = primitiveEntities('pack:ac-split', [-16, 0, 0], { rotY: 0 })[0];
    const chest = primitiveEntities('pack:chest', [-13.6, 0, 3.2], { rotY: 0 })[0];
    const list = [
      createEntity('door', { name: 'Porta motor', a: [-1, 0], b: [0, 0], height: 2.2, state: 'closed', doorType: 'wood' }),
      propDoor('Porta-objeto madeira', 'wood', [3, 0, 0], 0),
      propDoor('Porta-objeto girada', 'metal', [6, 0, 2.5], Math.PI / 4),
      propDoor('Porta-objeto vidro', 'glass', [9, 0, 0], 0),
      propDoor('Porta-objeto aberta', 'wood', [12, 0, 0], 0, 'open'),
      propDoor('Porta-objeto trancada', 'old', [15, 0, 0], 0, 'closed', { locked: true }),
      createEntity('token', { name: 'Espiã', position: [3, 0, 1.2], ownerIds: [pid] }),
      createEntity('token', { name: 'Espiã 2', position: [6 + 0.7071 * 1.1, 0, 2.5 + 0.7071 * 1.1], ownerIds: [pid] }),
      createEntity('token', { name: 'Alvo oculto', position: [-20, 0, 12], disposition: 'hostile' }),
      br, gen, ac, chest,
    ];
    const r = await st.createEntities(list);
    await wait(1800);
    await st.updateEntity(r.ids[10], { generatorFor: r.ids[9] });
    const [door, pw, pr, pg, po, pl, tok, tok2, tgt, brk, gn, acId, ch] = r.ids;
    return { door, pw, pr, pg, po, pl, tok, tok2, tgt, br: brk, gen: gn, ac: acId, chest: ch };`);
  const I = out.setup;
  await P.page.waitForTimeout(9000); // o passe do olho mágico é pré-compilado no ócio
  await pl(`const v = app.scenes.view('${I.tok}'); app.cameras.setMode('follow', { view: v }); await wait(1500); return 1;`);

  // ================================================================ P12 — porta-objeto tem olho mágico; pular/agachar travados
  out.menu = await pl(`const lab = id => app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: st.entity(id) }) || []; } catch { return []; } }).filter(x => x.label).map(x => x.label); return { wood: lab('${I.pw}'), glass: lab('${I.pg}'), open: lab('${I.po}'), locked: lab('${I.pl}') };`);
  const has = l => l.some(x => /olho m/i.test(x));
  ck('P12b: porta-objeto de madeira oferece o olho mágico', has(out.menu.wood), out.menu.wood);
  ck('P12b: porta-objeto de vidro / aberta NÃO oferecem; trancada (folha inteira) oferece', !has(out.menu.glass) && !has(out.menu.open) && has(out.menu.locked), out.menu);
  out.isPeep = await pl(`return { engine: app.peephole.isPeepDoor(st.entity('${I.door}')), wood: app.peephole.isPeepDoor(st.entity('${I.pw}')), glass: app.peephole.isPeepDoor(st.entity('${I.pg}')), open: app.peephole.isPeepDoor(st.entity('${I.po}')) };`);
  ck('P12b: isPeepDoor reconhece a porta-objeto e continua reconhecendo a do motor', out.isPeep.engine && out.isPeep.wood && !out.isPeep.glass && !out.isPeep.open, out.isPeep);
  // longe: o jogador não espia (os tokens dele estão a 1,2 m da porta madeira e da girada, bem longe da trancada)
  out.farTry = await pl(`const before = app.cameras.peeking; const r = app.peephole.start(st.entity('${I.pl}')); return { r, peeking: app.cameras.peeking, before };`);
  ck('P12b: com o token longe da porta-objeto o olho mágico recusa', out.farTry.r === false && !out.farTry.peeking, out.farTry);
  // contadores das ações de teclado
  await pl(`window.__kc = { jump: 0, crouch: 0 }; app.keys.on('move.jump', () => { window.__kc.jump++; }); app.keys.on('move.crouch', () => { window.__kc.crouch++; }); return 1;`);
  const cnt = () => pl(`return { ...window.__kc, pose: st.entity('${I.tok}').pose || '' };`);
  out.start = await pl(`return app.peephole.start(st.entity('${I.pw}'));`);
  await P.page.waitForTimeout(1500);
  out.cam = await pl(`const c = app.engine.camera; return { peeking: app.cameras.peeking, pos: c.position.toArray() };`);
  // porta em z = 0, espiando do lado +z: a câmera fica no furo (x ≈ 3, y ≈ 1,55) logo do lado −z da folha
  ck('P12b: olho mágico da porta-objeto abre com a câmera no furo (x≈3, y≈1,55, z≈−0,04)', out.start === true && out.cam.peeking && Math.abs(out.cam.pos[0] - 3) < 0.06 && Math.abs(out.cam.pos[1] - 1.55) < 0.1 && out.cam.pos[2] < 0 && out.cam.pos[2] > -0.1, out.cam);
  const c0 = await cnt();
  await P.page.keyboard.press('Space');
  await P.page.keyboard.down('ControlLeft'); await P.page.waitForTimeout(80); await P.page.keyboard.up('ControlLeft');
  await P.page.waitForTimeout(500);
  out.during = await cnt();
  ck('P12a: Espaço e Ctrl NÃO chegam em pular/agachar enquanto se espia (pose não muda)', out.during.jump === c0.jump && out.during.crouch === c0.crouch && out.during.pose === c0.pose, { c0, during: out.during });
  await P.page.keyboard.press('Escape');
  await P.page.waitForTimeout(900);
  const c1 = await cnt();
  await P.page.keyboard.press('Space');
  await P.page.keyboard.down('ControlLeft'); await P.page.waitForTimeout(80); await P.page.keyboard.up('ControlLeft');
  await P.page.waitForTimeout(500);
  out.after = await cnt();
  ck('P12a: depois de sair (ESC) as mesmas teclas voltam a valer (controle positivo)', !(await pl(`return app.cameras.peeking;`)) && out.after.jump > c1.jump && out.after.crouch > c1.crouch, { c1, after: out.after });
  // porta-objeto girada 45° (rotation[1] = π/4): o 2º token do jogador está do lado da normal local (sin, cos) a 1,1 m do centro
  out.startRot = await pl(`return app.peephole.start(st.entity('${I.pr}'));`);
  await P.page.waitForTimeout(1200);
  out.camRot = await pl(`
    const T = await import('three'); const c = app.engine.camera, e = st.entity('${I.pr}'), v = app.scenes.view('${I.pr}');
    const d = new T.Vector3(); c.getWorldDirection(d);
    v.root.updateMatrixWorld(true);
    const lx = new T.Vector3(1, 0, 0).transformDirection(v.root.matrixWorld), lz = new T.Vector3(0, 0, 1).transformDirection(v.root.matrixWorld); // eixos reais da folha no mundo
    const h = Math.hypot(d.x, d.z) || 1;
    return { peeking: app.cameras.peeking, dxz: Math.hypot(c.position.x - e.position[0], c.position.z - e.position[2]), along: Math.abs((d.x * lx.x + d.z * lx.z) / h), against: (-(d.x * lz.x + d.z * lz.z)) / h,
      side: (c.position.x - e.position[0]) * lz.x + (c.position.z - e.position[2]) * lz.z, pos: c.position.toArray(), dir: d.toArray() };`);
  // a câmera fica no furo (a ~4 cm do plano da folha, no centro), do lado OPOSTO ao de quem espia (normal local +z), e olha para fora, perpendicular à folha
  ck('P12b: porta-objeto girada 45°: câmera no furo (≈4 cm da folha), do lado oposto, olhando perpendicular à folha', out.startRot === true && out.camRot.peeking && out.camRot.dxz < 0.06 && out.camRot.side < -0.02 && out.camRot.side > -0.07 && out.camRot.along < 0.05 && out.camRot.against > 0.9, out.camRot);
  await P.page.keyboard.press('Escape');
  await P.page.waitForTimeout(800);
  ck('P12: ESC sai e devolve a câmera', !(await pl(`return app.cameras.peeking;`)));
  await P.page.screenshot({ path: `${outDir}/x9-p12-after.png` });

  await gm(`await st.deleteEntities(['${I.tok2}']); await wait(600); return 1;`); // só o token principal daqui em diante

  // ================================================================ P15 — fusível e controle da MÃO e do SOLO
  const tp = (x, z) => gm(`await st.updateEntity('${I.tok}', { position: [${x}, 0, ${z}] }); await wait(600); return 1;`);
  const look = (x, y, z) => pl(`app.cameras.setMode('orbit'); app.cameras.flyTo([${x} + 0.5, 5.5, ${z} + 5], [${x}, 1, ${z}], 0.05); await wait(1100); return 1;`);
  /** Arrasta uma célula da janela do inventário (título contém `match`) ou a etiqueta ✋ (hand) até um ponto do mundo. */
  const drag = (match, world, { hand = false, open = null } = {}) => pl(`
    const T = await import('three');
    const dt = new DataTransfer();
    let src;
    if (${hand}) src = document.querySelector('.stow-chip');
    else {
      ${open ? `await app.inventory.open(${JSON.stringify(open)}); await wait(700);` : ''}
      src = [...document.querySelectorAll('.inv-slot.filled')].find(c => c.title.includes(${JSON.stringify(match)}));
    }
    if (!src) return { err: 'origem não encontrada' };
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    const cv = app.engine.canvas, r = cv.getBoundingClientRect();
    const v = new T.Vector3(...${JSON.stringify(world)}).project(app.engine.camera);
    const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height;
    cv.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
    cv.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt }));
    src.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
    return { x: Math.round(x), y: Math.round(y) };`);
  const fuses = () => gm(`return { br: (st.entity('${I.br}').inventory?.items || []).reduce((n, i) => n + (i.kind === 'fuse' ? (i.qty || 1) : 0), 0), bag: app.inventory.get('${I.tok}').items.filter(i => i.kind === 'fuse').reduce((n, i) => n + (i.qty || 1), 0), held: st.entity('${I.tok}').held?.item?.kind || null, chest: (st.entity('${I.chest}').inventory?.items || []).filter(i => i.kind === 'fuse').length };`);
  await gm(`
    await app.inventory.add('${I.tok}', { kind: 'fuse', name: 'Cilindro de energia', icon: '🔋', qty: 1, weight: 1.5, data: { charge: 1 } });
    await app.inventory.add('${I.tok}', { kind: 'remote', name: 'Controle do ar-condicionado', icon: '🎛️', qty: 1, weight: 0.1, data: { deviceIds: [] } });
    await app.inventory.add('${I.chest}', { kind: 'fuse', name: 'Cilindro do chão', icon: '🔋', qty: 1, weight: 1.5, data: { charge: 1 } });
    await app.inventory.add('${I.chest}', { kind: 'remote', name: 'Controle do chão', icon: '🎛️', qty: 1, weight: 0.1, data: { deviceIds: [] } });
    await wait(1200); return 1;`);
  await P.page.waitForTimeout(1500);
  await tp(-12, 3.6); await look(-12, 0, 2);
  out.f0 = await fuses();
  // 1) fusível da MÃO → gerador
  await pl(`return await t(() => app.inventory.hold('${I.tok}', app.inventory.get('${I.tok}').items.find(i => i.kind === 'fuse').id));`);
  await P.page.waitForTimeout(1500);
  out.fHeld0 = await fuses();
  out.dragHeldFuse = await drag('', [-12, 0.6, 2], { hand: true });
  await P.page.waitForTimeout(3000);
  out.f1 = await fuses();
  ck('P15: fusível arrastado da MÃO encaixa no quadro ligado ao gerador', out.fHeld0.held === 'fuse' && out.f1.br === out.f0.br + 1 && out.f1.held === null && out.f1.bag === 0, { f0: out.f0, hand0: out.fHeld0, f1: out.f1, drag: out.dragHeldFuse });
  // 2) fusível do SOLO (janela do contêiner no chão) → gerador
  out.dragGroundFuse = await drag('Cilindro do chão', [-12, 0.6, 2], { open: I.chest });
  await P.page.waitForTimeout(3500);
  out.f2 = await fuses();
  ck('P15: fusível arrastado do SOLO (contêiner) vai para a mochila e encaixa no quadro', out.f2.br === out.f1.br + 1 && out.f2.chest === 0 && out.f2.bag === 0, { f1: out.f1, f2: out.f2, drag: out.dragGroundFuse });
  await P.page.screenshot({ path: `${outDir}/x9-p15-fuse.png` });
  // 3) controle remoto da MÃO → ar-condicionado (abre o painel, o controle continua na mão)
  await tp(-14, 1.5); await look(-16, 0, 0);
  await pl(`return await t(() => app.inventory.hold('${I.tok}', app.inventory.get('${I.tok}').items.find(i => i.kind === 'remote').id));`);
  await P.page.waitForTimeout(1500);
  out.dragHeldRemote = await drag('', [-16, 2.35, 0], { hand: true });
  await P.page.waitForTimeout(2000);
  out.r1 = await pl(`const D = await import('/js/ui/dom.js'); return { panel: D.isWindowOpen('temp-dev'), held: st.entity('${I.tok}').held?.item?.kind || null, bag: app.inventory.get('${I.tok}').items.filter(i => i.kind === 'remote').length };`);
  ck('P15: controle remoto arrastado da MÃO abre o painel e continua na mão (não é consumido)', out.r1.panel === true && out.r1.held === 'remote' && out.r1.bag === 0, { r1: out.r1, drag: out.dragHeldRemote });
  // aparelho responde: liga pelo controle da mão (o servidor aceita o controle em token.held.item)
  out.devOn = await pl(`return await t(() => s.request('temp.device', { sceneId: st.viewSceneId, id: '${I.ac}', tokenId: '${I.tok}', on: true }));`);
  ck('P15: o servidor aceita o controle da mão (temp.device)', out.devOn.ok === true, out.devOn);
  await pl(`const D = await import('/js/ui/dom.js'); D.closeWindow('temp-dev'); return 1;`);
  // 4) controle remoto do SOLO (contêiner) → ar-condicionado
  await tp(-13.6, 1.4); await look(-16, 0, 0);
  out.dragGroundRemote = await drag('Controle do chão', [-16, 2.35, 0], { open: I.chest });
  await P.page.waitForTimeout(3000);
  out.r2 = await pl(`const D = await import('/js/ui/dom.js'); return { panel: D.isWindowOpen('temp-dev'), bag: app.inventory.get('${I.tok}').items.filter(i => i.name === 'Controle do chão').length, chest: (st.entity('${I.chest}').inventory?.items || []).filter(i => i.name === 'Controle do chão').length };`);
  ck('P15: controle remoto arrastado do SOLO vai para a mochila e abre o painel (1 só, não consumido)', out.r2.panel === true && out.r2.bag === 1 && out.r2.chest === 0, { r2: out.r2, drag: out.dragGroundRemote });
  await P.page.screenshot({ path: `${outDir}/x9-p15-remote.png` });

  // ================================================================ P16 — CA real de ficha oculta (servidor)
  out.sheet = await gm(`
    const { createActorData } = await import('/js/ui/sheet.js');
    const sys = st.system('ordem-paranormal'); const base = createActorData(sys, st.state.systems?.[sys.id]?.defaultActorType || sys.defaultActorType);
    base.data.atributos = { ...(base.data.atributos || {}), AGI: 3 }; base.data.defesaBonus = 6; // defesa derivada = 10 + 3 + 6 = 19
    const a = await app.socket.request('actor.create', { actor: { name: 'Alvo secreto', systemId: sys.id, type: base.type, data: base.data, visibility: 'owners' } });
    const id = a.id || a.actor?.id || a;
    await st.updateEntity('${I.tgt}', { actorId: id });
    await wait(1500);
    const eff = (await import('/js/ui/sheet.js')).computeDerived(st.actor(id), sys);
    return { id, gmDefesa: eff.defesa };`);
  ck('P16: preparo — a ficha do alvo tem defesa derivada 19 (visão do mestre)', out.sheet.gmDefesa === 19, out.sheet);
  await P.page.waitForTimeout(1500);
  const roll = (who, n) => (who === 'pl' ? pl : gm)(`
    const { rollToHit, attackMod } = await import('/js/engine/combatRules.js');
    const tokId = '${who === 'pl' ? I.tok : I.tok}';
    const token = st.entity(tokId);
    const hit = { kind: 'token', id: '${I.tgt}' };
    const res = [];
    for (let i = 0; i < ${n}; i++) res.push(await rollToHit(app, token, hit, { melee: true, mod: 0 }));
    const act = st.actor(st.entity('${I.tgt}').actorId);
    return { res, stub: !!act?.stub, dataKeys: Object.keys(act?.data || {}), bonus: attackMod(app, token, true) };`, 60000);
  out.rollPl = await roll('pl', 60);
  const consistent = (R, ac) => R.res.every(r => r.hit === (r.nat === 20 || (r.nat !== 1 && r.total >= ac)));
  const mid = R => R.res.filter(r => r.nat !== 1 && r.nat !== 20 && r.total >= 10 && r.total < 19);
  ck('P16: a ficha do alvo é só um resumo para o jogador (stub, sem dados)', out.rollPl.stub === true && out.rollPl.dataKeys.length === 0, { stub: out.rollPl.stub, keys: out.rollPl.dataKeys });
  ck('P16: jogador — todas as 60 rolagens batem com CA 19 (não 10)', consistent(out.rollPl, 19) && mid(out.rollPl).length > 5 && mid(out.rollPl).every(r => r.hit === false), { bonus: out.rollPl.bonus, mid: mid(out.rollPl).length, sample: out.rollPl.res.slice(0, 6) });
  ck('P16: a CA não volta ao jogador (ac nulo no retorno)', out.rollPl.res.every(r => r.ac === null), out.rollPl.res.slice(0, 2));
  await P.page.waitForTimeout(2200);
  out.chat = await pl(`return (st.state.chat || []).filter(m => /vs CA/.test(m.text || '')).slice(-3).map(m => m.text);`);
  ck('P16: o chat não mostra a CA real (🔒)', out.chat.length > 0 && out.chat.every(x => /vs CA 🔒/.test(x) && !/vs CA 19/.test(x)), out.chat);
  out.rollGm = await roll('gm', 40);
  ck('P16: mestre (vê a ficha) continua rolando contra a CA 19 localmente', consistent(out.rollGm, 19) && out.rollGm.res.every(r => r.ac === 19), out.rollGm.res.slice(0, 3));

  out.errors = msgs.filter(m => /error|pageerror/i.test(m) && !/Failed to load resource|favicon/i.test(m)).slice(0, 8);
  const pass = checks.every(c => c.ok);
  return { pass, checks, failed: checks.filter(c => !c.ok), out, errors: out.errors };
};
