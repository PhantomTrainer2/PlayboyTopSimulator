// Pacote T2 (V5, pedido 62) — parte 2: espelhos e feixe de luz (cliques), armadilha desarmável (painel de fios:
// fio errado fere, fio certo desarma as zonas e abre a grade), labirinto de portas trancadas e chaves (pacote J:
// pegar a chave com E, abrir a porta com E; reset do mestre devolve as chaves e tranca de novo) e enigma avulso do
// mestre ("Enigma aqui" + "Ligar os selecionados" + Resolver agora → acende a luz).
import { joinGMsys, joinAsPlayer, mainEval, T2 } from './v5t2_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  const roomId = await joinGMsys(page, base, 'dnd5e');
  await mainEval(page, T2);
  const g = await mainEval(page, `
    const r = await __t2.gen('puzzle-dungeon', { size: 'medium', seed: Number(${JSON.stringify(process.env.SEED || '33')}), counts: { mirrors: 1, traps: 1, keys: 1 } });
    const st = window.vtt.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true, 'environment.ambient': 1.4, 'environment.timeOfDay': 13 });
    return { kinds: Object.values(st.scene.entities).filter(e => e.kind === 'note' && e.puzzle).map(c => c.puzzle.kind), scene: st.viewSceneId };`, 120000);
  out.gen = g.ok ? g.r : g.e;
  ok('masmorra com espelhos, armadilha e chaves', g.ok && ['mirrors', 'traps', 'keys'].every(k => g.r.kinds.includes(k)), g.r);
  if (!g.ok) return out;
  const P = await joinAsPlayer(browser, base, roomId, 'Lia', msgs);
  const pp = P.page;
  await pp.waitForTimeout(2500);
  const mk = await mainEval(page, `
    const st = window.vtt.store;
    const pid = Object.values(st.state.users).find(u => u.name === 'Lia')?.id;
    const r = await st.createEntities([{ kind: 'token', name: 'Lia', position: [0, 0.02, 0], ownerIds: [pid], disposition: 'friendly', vision: { enabled: true, range: 30, mode: 'normal' } }]);
    await __t2.sleep(2000);
    const t = st.entity(r.ids[0]);
    return { pid, tok: r.ids[0], actor: t?.actorId };`);
  const TOK = mk.r.tok;
  await mainEval(pp, `
    window.__p = {
      sleep: ms => new Promise(r => setTimeout(r, ms)), tok: ${JSON.stringify(TOK)},
      async go(x, z, face) { const st = window.vtt.store; for (let i = 0; i < 24; i++) { await st.moveToken(this.tok, [x, 0.02, z], face ?? 0); await this.sleep(i ? 500 : 350); const p = st.entity(this.tok)?.position; if (p && Math.hypot(p[0] - x, p[2] - z) < 0.3) return i + 1; } return -1; }, // V8: o servidor limita a distância por segundo (moveLimit): repete até chegar
      screen(p) { const app = window.vtt; const v = app.engine.camera.position.clone().set(p[0], p[1], p[2]); const s = app.engine.toScreen(v); const r = app.engine.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y }; },
      cam(px, py, pz, tx, ty, tz) { const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(px, py, pz); app.cameras.controls.target.set(tx, ty, tz); app.cameras.controls.update(); },
      /** V8: câmera que enxerga a peça (paredes de 4,5 m tapam a vista de fora): tenta 4 lados até o clique acertar a peça */
      camAt(p) { const app = window.vtt; for (const [dx, dz] of [[0.6, 3.4], [0.6, -3.4], [3.4, 0], [-3.4, 0]]) { this.cam(p[0] + dx, 4.2, p[2] + dz, p[0], 1.0, p[2]); app.engine.camera.updateMatrixWorld(true); const s = this.screen([p[0], p[1] + 1.1, p[2]]); const rc = app.engine.canvas.getBoundingClientRect(); const h = app.scenes.pick({ x: ((s.x - rc.left) / rc.width) * 2 - 1, y: -((s.y - rc.top) / rc.height) * 2 + 1 }); if (h && h.entity.kind === 'prop' && /mirror|espelho/i.test((h.entity.primitive || '') + h.entity.name)) return true; } return false; },
      follow() { const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view(this.tok) }); },
      ent(id) { return window.vtt.store.entity(id); },
      hp() { const st = window.vtt.store; const a = st.actor(st.entity(this.tok)?.actorId); return a?.data?.pv?.value ?? a?.data?.pv ?? null; },
    };
    return 1;`);
  const info = kind => mainEval(page, `
    const st = window.vtt.store;
    const c = Object.values(st.scene.entities).find(e => e.kind === 'note' && e.puzzle?.kind === ${JSON.stringify(kind)});
    const ps = c.puzzle.pieces.map(id => st.entity(id)).filter(Boolean);
    const door = c.puzzle.effects.find(f => st.entity(f.targetId)?.kind === 'door');
    return { id: c.id, P: c.puzzle, door: door?.targetId, pieces: ps.map(p => ({ id: p.id, role: p.interact.role, idx: p.interact.idx, pos: p.position, ry: p.rotation[1], state: p.interact.state, dir: p.interact.dir, wires: p.interact.wires, cut: p.interact.cut })) };`);
  const doorState = id => mainEval(pp, `return __p.ent(${JSON.stringify(id)})?.state;`);

  // ---------------------------------------------------------------- ESPELHOS com cliques
  const M = (await info('mirrors')).r;
  const mirrors = M.pieces.filter(p => p.role === 'mirror').sort((a, b) => a.idx - b.idx);
  const rcv = M.pieces.find(p => p.role === 'receiver');
  let mclicks = 0;
  for (const m of mirrors) {
    if ((m.dir | 0) === M.P.solutionHint[m.idx]) continue;
    await mainEval(pp, `await __p.go(${m.pos[0]}, ${m.pos[2] + 1.6}, 0); __p.camAt(${JSON.stringify(m.pos)}); await __p.sleep(800); return 1;`);
    for (let tryN = 0; tryN < 4; tryN++) { // V8: repete o clique se o espelho não girou (carga da máquina / vista tapada)
      const sc = await mainEval(pp, `return __p.screen([${m.pos[0]}, 1.1, ${m.pos[2]}]);`);
      await pp.mouse.click(sc.r.x, sc.r.y);
      mclicks++;
      await pp.waitForTimeout(700);
      if (((await mainEval(pp, `return __p.ent(${JSON.stringify(m.id)}).interact.dir | 0;`)).r) === M.P.solutionHint[m.idx]) break;
      await mainEval(pp, `__p.camAt(${JSON.stringify(m.pos)}); await __p.sleep(500); return 1;`);
    }
  }
  await pp.waitForTimeout(800);
  const m2 = (await info('mirrors')).r;
  const beam = await mainEval(pp, `const s = __p.ent(${JSON.stringify(M.P.source)}); return s.interact.beam;`);
  const lastPt = beam.r?.[beam.r.length - 1];
  ok('ESPELHOS resolvidos com cliques → cristal aceso, grade aberta', m2.P.solved && m2.pieces.find(p => p.role === 'receiver').state === 'lit' && (await doorState(M.door)).r === 'open' && lastPt && Math.hypot(lastPt[0] - rcv.pos[0], lastPt[2] - rcv.pos[2]) < 0.2, { solved: m2.P.solved, clicks: mclicks, end: lastPt, rcv: rcv.pos });
  { const c = mirrors.reduce((a, q) => [a[0] + q.pos[0] / mirrors.length, a[1] + q.pos[2] / mirrors.length], [0, 0]); await mainEval(pp, `__p.cam(${c[0] + 4}, 8, ${c[1] + 7}, ${c[0]}, 0.6, ${c[1]}); await __p.sleep(1500); return 1;`); }
  await pp.screenshot({ path: `${outDir}/t2_pz_mirrors_solved.png` });

  // ---------------------------------------------------------------- ARMADILHA: painel de fios
  const T = (await info('traps')).r;
  const panel = T.pieces.find(p => p.role === 'panel');
  const right = T.P.solution[0], wrongW = (right + 1) % (panel.wires || 3);
  const WN = ['vermelho', 'azul', 'verde', 'amarelo', 'branco'];
  const fx = Math.sin(panel.ry), fz = Math.cos(panel.ry);
  await mainEval(pp, `await __p.go(${panel.pos[0] + fx * 1.1}, ${panel.pos[2] + fz * 1.1}, 0); __p.cam(${panel.pos[0] + fx * 2.6}, 2.6, ${panel.pos[2] + fz * 2.6 + 0.01}, ${panel.pos[0]}, 1.1, ${panel.pos[2]}); await __p.sleep(1200); return 1;`);
  const hp0 = (await mainEval(pp, `return __p.hp();`)).r;
  const cutWire = async (w) => {
    const sc = await mainEval(pp, `return __p.screen([${panel.pos[0]}, 1.15, ${panel.pos[2]}]);`);
    await pp.mouse.click(sc.r.x, sc.r.y);
    await pp.waitForSelector('.modal-actions button', { timeout: 8000 });
    await pp.waitForTimeout(300);
    await pp.locator('.modal-actions button', { hasText: WN[w] }).first().click();
    await pp.waitForTimeout(1800);
  };
  await cutWire(wrongW);
  const T2s = (await info('traps')).r;
  const hp1 = (await mainEval(pp, `return __p.hp();`)).r;
  await pp.screenshot({ path: `${outDir}/t2_pz_traps_wrong.png` });
  ok('fio errado → armadilha fere e continua armada', !T2s.P.solved && hp1 < hp0 && T2s.pieces.find(p => p.role === 'panel').cut.includes(wrongW), { hp0, hp1, solved: T2s.P.solved });
  await cutWire(right);
  const T3 = (await info('traps')).r;
  const zones = await mainEval(page, `return ${JSON.stringify(T.P.zones)}.map(id => window.vtt.store.entity(id)?.trap?.armed);`);
  ok('fio certo → zonas desarmadas, grade aberta', T3.P.solved && zones.r.every(a => a === false) && (await doorState(T.door)).r === 'open' && T3.pieces.find(p => p.role === 'panel').state === 'disarmed', { solved: T3.P.solved, zones: zones.r });
  await pp.screenshot({ path: `${outDir}/t2_pz_traps_solved.png` });

  // ---------------------------------------------------------------- CHAVES (pacote J): E para pegar e para abrir
  const K = (await info('keys')).r;
  const keys = K.P.keys;
  const takeKey = async (k) => {
    if (k.crate) {
      // caixote: pelo inventário (mesmo caminho da janela do caixote)
      await mainEval(pp, `const c = __p.ent(${JSON.stringify(k.crate)}); await __p.go(c.position[0] + 1.0, c.position[2], Math.PI); const it = c.inventory.items[0]; await window.vtt.inventory.move(c.id, __p.tok, it.id, 1, { as: __p.tok }); await __p.sleep(500); return 1;`);
      return 'caixote';
    }
    const drop = await mainEval(pp, `const d = Object.values(window.vtt.store.scene.entities).find(e => e.primitive === 'key:drop' && e.inventory?.items?.some(i => i.data?.doorIds?.[0] === ${JSON.stringify(k.doorIds[0])})); return d ? { id: d.id, pos: d.position } : null;`);
    const p = drop.r.pos;
    await mainEval(pp, `await __p.go(${p[0] + 0.9}, ${p[2]}, Math.PI); __p.follow(); await __p.sleep(800); for (let q = 0; q < 24 && !(document.querySelector('.tp-hint')?.style.display !== 'none' && document.querySelector('.tp-hint')?.textContent); q++) await __p.sleep(150); return 1;`);
    const hint = await mainEval(pp, `return document.querySelector('.tp-hint')?.textContent;`);
    await pp.keyboard.press('KeyF');
    await pp.waitForTimeout(900);
    return hint.r;
  };
  const openDoor = async (did) => {
    const d = (await mainEval(pp, `const d = __p.ent(${JSON.stringify(did)}); return { a: d.a, b: d.b };`)).r;
    const cx = (d.a[0] + d.b[0]) / 2, cz = (d.a[1] + d.b[1]) / 2;
    const ax = Math.abs(d.a[0] - d.b[0]) < 0.01; // porta ao longo de z (parede em x)
    // lado de onde vem (menor x/z da corrente local ≈ pela posição do token)
    const me = (await mainEval(pp, `return __p.ent(__p.tok).position;`)).r;
    const s = ax ? Math.sign(me[0] - cx) || -1 : Math.sign(me[2] - cz) || -1;
    const px = ax ? cx + s * 1.0 : cx, pz = ax ? cz : cz + s * 1.0;
    await mainEval(pp, `await __p.go(${px}, ${pz}, ${Math.atan2(cz - pz, cx - px)}); __p.follow(); await __p.sleep(800); for (let q = 0; q < 24 && !(document.querySelector('.tp-hint')?.style.display !== 'none' && document.querySelector('.tp-hint')?.textContent); q++) await __p.sleep(150); return 1;`);
    const hint = await mainEval(pp, `return document.querySelector('.tp-hint')?.textContent;`);
    await pp.keyboard.press('KeyF');
    await pp.waitForTimeout(1000);
    // V8: se o F não pegou (a 1ª tecla depois de andar às vezes se perde), tenta de novo
    if ((await mainEval(pp, `return __p.ent(${JSON.stringify(did)}).state;`)).r === 'locked') { await pp.waitForTimeout(500); await pp.keyboard.press('KeyF'); await pp.waitForTimeout(1000); }
    return hint.r;
  };
  // entra na sala das chaves pela entrada
  const kc = K.pieces.find(p => p.role === 'plaque').pos;
  await mainEval(pp, `await __p.go(${kc[0]}, ${kc[2]}, 0); return 1;`);
  const hints = [];
  for (let i = 0; i < keys.length; i++) {
    hints.push(await takeKey(keys[i]));
    hints.push(await openDoor(K.P.doors[i]));
  }
  const states = await mainEval(pp, `return ${JSON.stringify(K.P.doors)}.map(id => __p.ent(id)?.state);`);
  const inv = await mainEval(pp, `return (window.vtt.inventory?.of?.(__p.tok) || __p.ent(__p.tok).inventory?.items || []).map?.(i => i.name) ?? null;`);
  out.keys = { hints, states: states.r, inv: inv.r };
  ok('CHAVES: pegou com E e abriu as 3 portas com E', states.r.every(s => s === 'open') && hints.some(h => /Pegar/.test(h || '')) && hints.some(h => /Destrancar com a chave/.test(h || '')), out.keys);
  await mainEval(page, `const c = ${JSON.stringify(kc)}; __t2.cam(c[0] + 8, 10, c[2] + 9, c[0] + 4, 0, c[2]); await __t2.sleep(1500); return 1;`);
  await page.screenshot({ path: `${outDir}/t2_pz_keys_open.png` });
  // mestre reseta: portas trancadas, chaves de volta aos lugares e fora da mochila
  await mainEval(page, `await window.vtt.puzzles.reset(${JSON.stringify(K.id)}); await __t2.sleep(1500); return 1;`);
  const rs = await mainEval(page, `
    const st = window.vtt.store;
    const doors = ${JSON.stringify(K.P.doors)}.map(id => st.entity(id)?.state);
    const tok = st.entity(${JSON.stringify(TOK)});
    const ents = Object.values(st.scene.entities);
    const drops = ents.filter(e => e.primitive === 'key:drop').length;
    const crate = ents.find(e => e.id === ${JSON.stringify(keys.find(k => k.crate)?.crate || '')});
    let carried = 0; try { const r = window.vtt.inventory?.items?.(tok.id) || tok.inventory?.items || []; carried = r.filter(i => i.kind === 'key').length; } catch { }
    return { doors, drops, inCrate: crate?.inventory?.items?.filter(i => i.kind === 'key').length ?? null, carried };`);
  out.keysReset = rs.ok ? rs.r : rs.e;
  ok('reset das chaves: portas trancadas, chaves de volta', rs.ok && rs.r.doors.every(s => s === 'locked') && rs.r.drops === 2 && rs.r.inCrate === 1 && rs.r.carried === 0, rs.r);

  // ---------------------------------------------------------------- enigma avulso do mestre ligado a uma luz
  const solo = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const menu = app.contextMenuProviders.flatMap(f => { try { return f({ entity: null, point: app.engine.camera.position.clone().set(-40, 0, -40) }) || []; } catch { return []; } }).map(i => i.label);
    const r = await app.puzzles.create('statues', [-40, 0, -40], { rotation: 0, seed: 5 });
    const L = await st.createEntities([{ kind: 'light', name: 'Luz do tesouro', type: 'point', position: [-40, 2.5, -36], off: true, intensity: 4, distance: 8 }]);
    await __t2.sleep(800);
    app.puzzles.open(r.ctrl.id); await __t2.sleep(400);
    app.interaction.select([L.ids[0]]); await __t2.sleep(200);
    [...document.querySelectorAll('.puzzle-ed button')].find(b => /Ligar os selecionados/.test(b.textContent)).click(); await __t2.sleep(200);
    [...document.querySelectorAll('.puzzle-ed button')].find(b => /Salvar/.test(b.textContent)).click(); await __t2.sleep(800);
    const eff = st.entity(r.ctrl.id).puzzle.effects;
    [...document.querySelectorAll('.puzzle-ed button')].find(b => /Resolver agora/.test(b.textContent)).click(); await __t2.sleep(1200);
    return { menu: menu.filter(l => /Enigma aqui/.test(l)), created: r.ids.length, eff, lightOff: st.entity(L.ids[0]).off, solved: st.entity(r.ctrl.id).puzzle.solved };`, 60000);
  out.solo = solo.ok ? solo.r : solo.e;
  ok('enigma avulso: menu do chão, ligar luz selecionada, resolver acende', solo.ok && solo.r.menu.length === 1 && solo.r.eff.some(f => f.action === 'on') && solo.r.lightOff === false && solo.r.solved, solo.r);

  const errs = msgs.filter(m => /pageerror|\[error\]|\[P error\]/.test(m));
  out.errors = errs.slice(0, 10);
  out.pass = Object.values(out.checks).every(v => v === true) && !msgs.some(m => /pageerror/.test(m));
  await P.ctx.close();
  return out;
};
