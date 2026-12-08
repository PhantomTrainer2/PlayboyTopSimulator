// Pacote T2 (V5, pedido 62): masmorra de enigmas no app de verdade (mestre + jogadora, mesa D&D 5e).
//  1) mestre gera a masmorra com alavancas, estátuas, balança, runas e placas; dá um token à jogadora;
//  2) jogadora (sem ver os controladores ocultos) resolve: ALAVANCAS com a tecla E em 3ª pessoa (erra 1× antes →
//     volta ao começo), ESTÁTUAS com cliques do mouse, BALANÇA com cliques nos pesos, PLACAS andando por cima →
//     as grades seladas abrem;
//  3) mestre edita a solução das RUNAS pela janela (seleciona outro símbolo + 💾 Salvar), a jogadora resolve com a
//     solução nova (E), o mestre clica 🔄 Resetar → pedras voltam, grade tranca de novo;
//  4) jogadora tenta forçar pelo console (entity.update, interact 'on', de longe, puzzle.solve/reset/edit, abrir a
//     grade, pular na placa de longe) → o servidor recusa tudo.
import { joinGMsys, joinAsPlayer, mainEval, T2 } from './v5t2_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  const roomId = await joinGMsys(page, base, 'dnd5e');
  await mainEval(page, T2);
  const g = await mainEval(page, `
    const r = await __t2.gen('puzzle-dungeon', { size: 'large', seed: Number(${JSON.stringify(process.env.SEED || '21')}), counts: { levers: 1, statues: 1, scale: 1, runes: 1, plates: 1 } });
    const st = window.vtt.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true, 'environment.ambient': 1.5, 'environment.timeOfDay': 13 });
    const ctrls = Object.values(st.scene.entities).filter(e => e.kind === 'note' && e.puzzle);
    return { n: r.n, genMs: r.genMs, kinds: ctrls.map(c => c.puzzle.kind), scene: st.viewSceneId, active: st.state.activeSceneId };`, 120000);
  out.gen = g.ok ? g.r : g.e;
  ok('masmorra com 5 enigmas', g.ok && ['levers', 'statues', 'scale', 'runes', 'plates'].every(k => g.r.kinds.includes(k)), g.r);
  if (!g.ok) return out;
  if (g.r.active !== g.r.scene) await mainEval(page, `await window.vtt.socket.request('scene.activate', { id: ${JSON.stringify(g.r.scene)} }); return 1;`);

  // ---------------------------------------------------------------- jogadora + token dela
  const P = await joinAsPlayer(browser, base, roomId, 'Lia', msgs);
  const pp = P.page;
  await pp.waitForTimeout(2500);
  const mk = await mainEval(page, `
    const st = window.vtt.store;
    const pid = Object.values(st.state.users).find(u => u.name === 'Lia')?.id;
    const r = await st.createEntities([{ kind: 'token', name: 'Lia', position: [0, 0.02, 0], ownerIds: [pid], disposition: 'friendly', vision: { enabled: true, range: 30, mode: 'normal' } }]);
    await __t2.sleep(1500);
    return { pid, tok: r.ids[0] };`);
  out.player = mk.ok ? mk.r : mk.e;
  const TOK = mk.r.tok;
  await mainEval(pp, `
    window.__p = {
      sleep: ms => new Promise(r => setTimeout(r, ms)),
      tok: ${JSON.stringify(TOK)},
      async go(x, z, face) { const st = window.vtt.store; await st.moveToken(this.tok, [x, 0.02, z], face ?? 0); await this.sleep(350); },
      /** Anda até o ponto como o cliente real (repete o pedido enquanto a posição não chega): o servidor limita a
       *  distância por segundo dos jogadores (server/mods/moveLimit.js) e um único token.move longo pode ser cortado. */
      async walk(x, z, face) { const st = window.vtt.store; for (let i = 0; i < 24; i++) { await st.moveToken(this.tok, [x, 0.02, z], face ?? 0); await this.sleep(500); const p = st.entity(this.tok)?.position; if (p && Math.hypot(p[0] - x, p[2] - z) < 0.3) return i + 1; } return -1; },
      /** Posição na tela (canvas) de um ponto do mundo. */
      screen(p) { const app = window.vtt; const v = app.engine.camera.position.clone().set(p[0], p[1], p[2]); const s = app.engine.toScreen(v); const r = app.engine.canvas.getBoundingClientRect(); return { x: r.left + s.x, y: r.top + s.y, visible: s.visible }; },
      cam(px, py, pz, tx, ty, tz) { const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(px, py, pz); app.cameras.controls.target.set(tx, ty, tz); app.cameras.controls.update(); },
      follow() { const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view(this.tok) }); },
      ent(id) { return window.vtt.store.entity(id); },
    };
    return 1;`);
  const hidden = await mainEval(pp, `const st = window.vtt.store; return { ctrls: Object.values(st.scene.entities).filter(e => e.puzzle).length, pieces: Object.values(st.scene.entities).filter(e => e.interact?.type === 'puzzle').length, mine: !!st.entity(__p.tok) };`);
  ok('jogadora não recebe os controladores (solução oculta)', hidden.ok && hidden.r.ctrls === 0 && hidden.r.pieces > 10 && hidden.r.mine, hidden.r);

  /** Dados de um enigma pelo lado do mestre. */
  const info = kind => mainEval(page, `
    const st = window.vtt.store;
    const c = Object.values(st.scene.entities).find(e => e.kind === 'note' && e.puzzle?.kind === ${JSON.stringify(kind)});
    const ps = c.puzzle.pieces.map(id => st.entity(id)).filter(Boolean);
    const door = c.puzzle.effects.find(f => st.entity(f.targetId)?.kind === 'door');
    return { id: c.id, P: c.puzzle, door: door?.targetId, pieces: ps.map(p => ({ id: p.id, role: p.interact.role, idx: p.interact.idx, pos: p.position, ry: p.rotation[1], state: p.interact.state, dir: p.interact.dir, val: p.interact.val, kg: p.interact.kg, sym: p.interact.sym })) };`);
  const doorState = id => mainEval(pp, `return __p.ent(${JSON.stringify(id)})?.state;`);
  const solved = id => mainEval(page, `return window.vtt.store.entity(${JSON.stringify(id)})?.puzzle?.solved;`);

  // ---------------------------------------------------------------- ALAVANCAS com a tecla E (3ª pessoa)
  const L = (await info('levers')).r;
  const levers = L.pieces.filter(p => p.role === 'lever').sort((a, b) => a.idx - b.idx);
  const pressE = async (lv) => {
    const fx = Math.sin(lv.ry), fz = Math.cos(lv.ry);
    const sx = lv.pos[0] + fx * 1.05, sz = lv.pos[2] + fz * 1.05;
    const walked = await mainEval(pp, `const n = await __p.walk(${sx}, ${sz}, ${Math.atan2(-fz, -fx)}); __p.follow(); await __p.sleep(700); for (let q = 0; q < 24 && !(document.querySelector('.tp-hint')?.style.display !== 'none' && document.querySelector('.tp-hint')?.textContent); q++) await __p.sleep(150); return n;`, 120000); // V8: espera o rótulo do E aparecer
    out.walks = [...(out.walks || []), walked.r];
    const hint = await mainEval(pp, `return document.querySelector('.tp-hint')?.style.display !== 'none' ? document.querySelector('.tp-hint')?.textContent : null;`);
    await pp.keyboard.press('KeyF');
    await pp.waitForTimeout(700);
    return hint.r;
  };
  const wrong = levers.find(l => l.idx !== L.P.solution[0]);
  const h0 = await pressE(wrong);
  const afterWrong = (await info('levers')).r;
  ok('E no rótulo certo ("Puxar a alavanca")', /Puxar a alavanca/.test(h0 || ''), h0);
  ok('alavanca errada → volta ao começo', afterWrong.P.progress === 0 && afterWrong.pieces.every(p => p.role !== 'lever' || p.state === 'off') && !afterWrong.P.solved && afterWrong.P.attempts >= 1, afterWrong.P);
  for (const idx of L.P.solution) await pressE(levers.find(l => l.idx === idx));
  await pp.waitForTimeout(800);
  const lvSolved = await solved(L.id), lvDoor = await doorState(L.door);
  ok('ALAVANCAS resolvidas com E → grade aberta', lvSolved.r === true && lvDoor.r === 'open', { solved: lvSolved.r, door: lvDoor.r });
  await mainEval(pp, `const c = ${JSON.stringify(levers[2].pos)}; __p.cam(c[0] + 5, 6, c[2] + 6, c[0], 0.6, c[2]); await __p.sleep(1500); return 1;`);
  await pp.screenshot({ path: `${outDir}/t2_pz_levers_solved.png` });

  // ---------------------------------------------------------------- ESTÁTUAS com cliques do mouse
  const S = (await info('statues')).r;
  const statues = S.pieces.filter(p => p.role === 'statue').sort((a, b) => a.idx - b.idx);
  let clicks = 0;
  for (const s of statues) {
    const need = ((S.P.solution[s.idx] - (s.dir | 0)) % 8 + 8) % 8;
    // fica ao lado da estátua (perto o bastante) e olha de cima
    const cx = statues.reduce((a, q) => a + q.pos[0], 0) / statues.length, cz = statues.reduce((a, q) => a + q.pos[2], 0) / statues.length;
    const dx = cx - s.pos[0], dz = cz - s.pos[2], l = Math.hypot(dx, dz) || 1;
    await mainEval(pp, `await __p.go(${s.pos[0] + dx / l * 1.5}, ${s.pos[2] + dz / l * 1.5}, 0); __p.cam(${s.pos[0] + dx / l * 3.5}, 5.5, ${s.pos[2] + dz / l * 3.5 + 0.01}, ${s.pos[0]}, 1.0, ${s.pos[2]}); await __p.sleep(900); return 1;`);
    for (let k = 0; k < need; k++) {
      const sc = await mainEval(pp, `return __p.screen([${s.pos[0]}, 1.3, ${s.pos[2]}]);`);
      await pp.mouse.click(sc.r.x, sc.r.y);
      clicks++;
      await pp.waitForTimeout(450);
    }
  }
  await pp.waitForTimeout(800);
  const stS = await solved(S.id), stDoor = await doorState(S.door);
  ok('ESTÁTUAS resolvidas com cliques → grade aberta', stS.r === true && stDoor.r === 'open', { solved: stS.r, door: stDoor.r, clicks });
  { const c = statues.reduce((a, q) => [a[0] + q.pos[0] / 4, a[1] + q.pos[2] / 4], [0, 0]); await mainEval(pp, `__p.cam(${c[0] + 5}, 7, ${c[1] + 6}, ${c[0]}, 0.8, ${c[1]}); await __p.sleep(1500); return 1;`); }
  await pp.screenshot({ path: `${outDir}/t2_pz_statues_solved.png` });

  // ---------------------------------------------------------------- BALANÇA com cliques nos pesos
  const B = (await info('scale')).r;
  const weights = B.pieces.filter(p => p.role === 'weight');
  let pick = null;
  for (let m = 1; m < (1 << weights.length) && !pick; m++) { const sel = weights.filter((_, i) => m & (1 << i)); if (sel.reduce((a, w) => a + w.kg, 0) === B.P.target) pick = sel; }
  // primeiro um peso errado (tira de novo) e depois os certos
  const extra = weights.find(w => !pick.includes(w));
  for (const w of [extra, extra, ...pick].filter(Boolean)) {
    const cur = (await mainEval(pp, `return __p.ent(${JSON.stringify(w.id)}).position;`)).r;
    await mainEval(pp, `await __p.go(${cur[0]}, ${cur[2] + (cur[2] > 0 ? -1.4 : 1.4)}, 0); __p.cam(${cur[0]}, 3.2, ${cur[2] + (cur[2] > 0 ? -2.6 : 2.6)}, ${cur[0]}, ${cur[1]}, ${cur[2]}); await __p.sleep(900); return 1;`);
    const sc = await mainEval(pp, `const p = __p.ent(${JSON.stringify(w.id)}).position; return __p.screen([p[0], p[1] + 0.08, p[2]]);`);
    await pp.mouse.click(sc.r.x, sc.r.y);
    await pp.waitForTimeout(700);
  }
  await pp.waitForTimeout(600);
  const bS = await solved(B.id), bDoor = await doorState(B.door);
  const load = await mainEval(page, `return window.vtt.store.entity(${JSON.stringify(B.P.scale)})?.interact?.load;`);
  ok('BALANÇA resolvida com cliques nos pesos → grade aberta', bS.r === true && bDoor.r === 'open' && load.r === B.P.target, { solved: bS.r, door: bDoor.r, load: load.r, target: B.P.target, pick: pick?.map(w => w.kg) });
  { const s = B.pieces.find(p => p.role === 'scale').pos; await mainEval(pp, `__p.cam(${s[0] + 3}, 3.2, ${s[2] + 3.5}, ${s[0]}, 1, ${s[2]}); await __p.sleep(1500); return 1;`); }
  await pp.screenshot({ path: `${outDir}/t2_pz_scale_solved.png` });

  // ---------------------------------------------------------------- PLACAS andando por cima (token.move)
  const PL = (await info('plates')).r;
  const plates = PL.pieces.filter(p => p.role === 'plate').sort((a, b) => a.idx - b.idx);
  // teleporte de longe em cima da placa certa NÃO conta
  await mainEval(pp, `await __p.go(${plates[0].pos[0] - 30}, ${plates[0].pos[2]}, 0); return 1;`);
  const first = plates.find(p => p.idx === PL.P.solution[0]);
  await mainEval(pp, `await __p.go(${first.pos[0]}, ${first.pos[2]}, 0); await __p.sleep(400); return 1;`);
  const tele = (await info('plates')).r;
  ok('pular na placa de longe (teleporte) não pisa', tele.P.progress === 0 && tele.pieces.find(p => p.id === first.id).state === 'up', { progress: tele.P.progress });
  for (const idx of PL.P.solution) {
    const p = plates.find(q => q.idx === idx);
    await mainEval(pp, `await __p.walk(${p.pos[0] + 0.85}, ${p.pos[2] + 0.85}, 0); const n = await __p.walk(${p.pos[0]}, ${p.pos[2]}, 0); await __p.sleep(300); return n;`, 120000);
  }
  await pp.waitForTimeout(700);
  const plS = await solved(PL.id), plDoor = await doorState(PL.door);
  ok('PLACAS resolvidas andando → grade aberta', plS.r === true && plDoor.r === 'open', { solved: plS.r, door: plDoor.r });

  // ---------------------------------------------------------------- RUNAS: mestre edita a solução pela janela
  const RU = (await info('runes')).r;
  const runes = RU.pieces.filter(p => p.role === 'rune').sort((a, b) => a.idx - b.idx);
  const newSym = (RU.P.solution[0] + 3) % 8;
  await mainEval(page, `window.vtt.puzzles.open(${JSON.stringify(RU.id)}); await __t2.sleep(500); return 1;`);
  const selRow = page.locator('.puzzle-ed select').first();
  await selRow.selectOption(String(newSym));
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/t2_pz_editor.png` });
  await page.locator('.puzzle-ed button', { hasText: 'Salvar' }).click();
  await page.waitForTimeout(800);
  const RU2 = (await info('runes')).r;
  ok('mestre editou a solução pela janela', RU2.P.solution[0] === newSym && RU2.P.solution.slice(1).join() === RU.P.solution.slice(1).join(), { before: RU.P.solution, after: RU2.P.solution });
  // jogadora resolve com a nova solução usando E
  for (const r of runes) {
    const need = ((RU2.P.solution[r.idx] - (r.val | 0)) % 8 + 8) % 8;
    if (!need) continue;
    const fx = Math.sin(r.ry), fz = Math.cos(r.ry);
    await mainEval(pp, `await __p.go(${r.pos[0] + fx * 1.0}, ${r.pos[2] + fz * 1.0}, ${Math.atan2(-fz, -fx)}); __p.follow(); await __p.sleep(600); return 1;`);
    for (let k = 0; k < need; k++) { await pp.keyboard.press('KeyF'); await pp.waitForTimeout(450); }
  }
  await pp.waitForTimeout(700);
  const ruS = await solved(RU.id), ruDoor = await doorState(RU.door);
  ok('RUNAS resolvidas (E) com a solução editada → grade aberta', ruS.r === true && ruDoor.r === 'open', { solved: ruS.r, door: ruDoor.r });
  // mestre reseta pela janela
  await page.locator('.puzzle-ed button', { hasText: 'Resetar' }).click();
  await page.waitForTimeout(1200);
  const RU3 = (await info('runes')).r;
  const ruDoor2 = await doorState(RU.door);
  ok('mestre resetou: pedras no início, grade trancada de novo', RU3.P.solved === false && ruDoor2.r === 'locked' && RU3.pieces.filter(p => p.role === 'rune').every(p => p.val === RU3.P.start[p.idx]), { solved: RU3.P.solved, door: ruDoor2.r });

  // ---------------------------------------------------------------- jogadora tentando forçar pelo console
  const force = await mainEval(pp, `
    const S = window.vtt.socket, sid = window.vtt.store.viewSceneId;
    const tryReq = async (t, m) => { try { await S.request(t, { sceneId: sid, ...m }); return 'aceito'; } catch (e) { return 'recusado: ' + e.message; } };
    const rune = ${JSON.stringify(runes[0].id)}, lever = ${JSON.stringify(levers[0].id)}, door = ${JSON.stringify(RU.door)}, ctrl = ${JSON.stringify(RU.id)};
    await __p.go(${runes[0].pos[0] + 25}, ${runes[0].pos[2]}, 0);
    return {
      update: await tryReq('entity.update', { id: rune, changes: { 'interact.val': 3, 'interact.state': '3' } }),
      on: await tryReq('interact', { entityId: lever, action: 'on' }),
      far: await tryReq('interact', { entityId: rune, action: 'toggle' }),
      solve: await tryReq('puzzle.solve', { id: ctrl }),
      reset: await tryReq('puzzle.reset', { id: ctrl }),
      edit: await tryReq('puzzle.edit', { id: ctrl, changes: { solution: [0, 0, 0, 0] } }),
      door: await tryReq('entity.update', { id: door, changes: { state: 'open' } }),
      doorOpen: await tryReq('interact', { entityId: door, action: 'toggle' }),
      ctrlUpdate: await tryReq('entity.update', { id: ctrl, changes: { 'puzzle.solved': true } }),
    };`);
  out.force = force.ok ? force.r : force.e;
  const after = (await info('runes')).r;
  const dState = await doorState(RU.door);
  ok('servidor recusa tudo do console', force.ok && Object.entries(force.r).every(([k, v]) => /^recusado/.test(v) || (k === 'doorOpen' && /aceito/.test(v))) && after.P.solved === false && dState.r === 'locked' && after.pieces.find(p => p.id === runes[0].id).val === RU3.pieces.find(p => p.id === runes[0].id).val, { force: force.r, door: dState.r });

  const errs = msgs.filter(m => /pageerror|\[error\]|\[P error\]|\[P pageerror\]/.test(m) && !/recusado|Apenas o mestre|Sem permissão|Chegue perto|Objeto não encontrado/.test(m));
  out.errors = errs.slice(0, 10);
  out.pass = Object.values(out.checks).every(v => v === true) && !msgs.some(m => /pageerror/.test(m));
  await P.ctx.close();
  return out;
};
