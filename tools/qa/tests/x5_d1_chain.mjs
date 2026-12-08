// V8 (D1, 5.1a) — enigma de vários estágios de ponta a ponta (servidor real, jogador de verdade):
// pré-requisito ('inert'), isca, pistas em fragmentos reveladas por cada sala, condição composta E (cofre),
// cascata ao resetar, temporizador, e diferenças entre as dificuldades (clássico/fácil/médio/difícil).
// SEED=5
import { joinGMsys, joinAsPlayer, mainEval, T2 } from './v5t2_lib.mjs';
import { ev } from './x5_d1_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  const SEED = Number(process.env.SEED || 5);
  const roomId = await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2);
  await ev(page, `window.__c = {
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    ents() { return Object.values(window.vtt.store.scene.entities); },
    ctrls() { return this.ents().filter(e => e.kind === 'note' && e.puzzle); },
  }; return 1;`);

  // ------------------------------------------------------------ dificuldades (só geração)
  const gen = async (layout, counts = true) => ev(page, `
    await __t2.clear();
    const r = await __t2.gen('puzzle-dungeon', ${JSON.stringify({ size: 'medium', seed: SEED, ...(counts ? { counts: { levers: 1, runes: 1, plates: 1, statues: 1 } } : {}), ...(layout ? { layout } : {}) })});
    const st = window.vtt.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
    const es = __c.ents(), cs = __c.ctrls();
    return {
      ctrls: cs.length, gates: cs.filter(c => c.puzzle.kind === 'gate').length,
      decoys: es.filter(e => e.interact?.role === 'decoy').length,
      fragments: es.filter(e => e.interact?.fragment).length,
      timers: cs.filter(c => c.puzzle.timerSec > 0).map(c => c.puzzle.timerSec),
      requires: cs.filter(c => (c.puzzle.requires || []).length).length,
      onFailReset: cs.filter(c => c.puzzle.onFail === 'reset').length,
      extras: r.map.extras || null, order: (r.map.puzzles || []).map(p => p.kind),
      heights: [...new Set(es.filter(e => e.kind === 'wall' && !(e.bottom > 0)).map(w => w.height))],
      noClimb: es.filter(e => e.kind === 'wall').every(w => w.climb === false),
      vaults: es.filter(e => e.name === 'Abóbada (teto)').length,
    };`, 240000);
  out.diff = {};
  out.diff.easyAuto = await gen('easy', false);
  for (const [k, l] of [['classic', ''], ['easy', 'easy'], ['medium', 'medium'], ['hard', 'hard']]) out.diff[k] = await gen(l);
  const D = out.diff;
  ok('clássico: sem iscas/fragmentos/timer/gate', !D.classic.decoys && !D.classic.fragments && !D.classic.timers.length && !D.classic.gates, D.classic);
  ok('clássico: tetos (abóbadas) e paredes não escaláveis', D.classic.vaults >= 6 && D.classic.noClimb, D.classic);
  ok('fácil (sem contagem pedida): ≤3 enigmas e nenhum dano ao errar', D.easyAuto.ctrls <= 3 && D.easyAuto.ctrls >= 1 && D.easy.onFailReset === D.easy.ctrls, { auto: D.easyAuto.ctrls, easy: D.easy });
  ok('médio: iscas + pistas em fragmentos, sem timer', D.medium.decoys >= 3 && D.medium.fragments >= 2 && !D.medium.timers.length && !D.medium.gates, D.medium);
  ok('difícil: iscas dobradas, timers, gate E e enigma bônus com pré-requisito', D.hard.decoys > D.medium.decoys && D.hard.timers.length >= 3 && D.hard.gates === 1 && D.hard.requires >= 1 && D.hard.fragments >= 2, D.hard);

  // ------------------------------------------------------------ cadeia (difícil) com um jogador de verdade
  const info = await ev(page, `
    const g = __c.ctrls().find(c => c.puzzle.kind === 'gate');
    const ctrls = __c.ctrls().filter(c => c.puzzle.kind !== 'gate').map(c => ({ id: c.id, kind: c.puzzle.kind, req: c.puzzle.requires || [], timerSec: c.puzzle.timerSec || 0 }));
    return { gate: g && { id: g.id, mode: g.puzzle.mode, requires: g.puzzle.requires, effects: g.puzzle.effects.length }, ctrls };`);
  const gate = info.gate;
  const bonus = info.ctrls.find(c => c.req.length);
  const order = D.hard.order; // sequência de salas (kinds), o último é o do cofre
  const main = info.ctrls.filter(c => !c.req.length && c.id !== bonus?.id);
  // ordem de resolução = ordem das salas (a lista `puzzles` do gerador casa pelo id)
  out.order = order; out.info = info;
  ok('controladores principais + bônus + gate achados', !!gate && !!bonus && main.length === 4, info);
  if (!gate || !bonus) return out;
  const lastMain = gate.requires.find(id => id !== bonus.id);
  const seqMain = main.filter(c => c.id !== lastMain).concat(main.filter(c => c.id === lastMain));

  const P = await joinAsPlayer(browser, base, roomId, 'Lia', msgs);
  const pp = P.page;
  await pp.waitForTimeout(2500);
  const mk = await ev(page, `
    const st = window.vtt.store;
    const pid = Object.values(st.state.users).find(u => u.name === 'Lia')?.id;
    const r = await st.createEntities([{ kind: 'token', name: 'Lia', position: [0, 0.02, 0], ownerIds: [pid], disposition: 'friendly', vision: { enabled: true, range: 30, mode: 'normal' } }]);
    await __c.sleep(1500);
    return { tok: r.ids[0] };`);
  const TOK = mk.tok;
  await ev(pp, `window.__p = { tok: ${JSON.stringify(TOK)}, sleep: ms => new Promise(r => setTimeout(r, ms)),
    async act(id) { try { const r = await window.vtt.store.interact(id, 'toggle', { tokenId: this.tok }); return r?.result ?? r; } catch (e) { return 'ERR:' + e.message; } } }; return 1;`);

  const piecesOf = ctrlId => ev(page, `
    const c = window.vtt.store.entity(${JSON.stringify(ctrlId)});
    return c.puzzle.pieces.map(id => window.vtt.store.entity(id)).filter(Boolean).map(p => ({ id: p.id, role: p.interact.role, idx: p.interact.idx, pos: p.position, val: p.interact.val, dir: p.interact.dir, state: p.interact.state, hidden: !!p.hidden }));`);
  const ctrlState = ctrlId => ev(page, `const c = window.vtt.store.entity(${JSON.stringify(ctrlId)}); return { solved: !!c.puzzle.solved, progress: c.puzzle.progress | 0, attempts: c.puzzle.attempts | 0, timerEnd: c.puzzle.timerEnd || null, solution: c.puzzle.solution, mode: c.puzzle.mode, kind: c.puzzle.kind };`);
  const tp = async (x, z) => { await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(TOK)}, { position: [${x}, 0.02, ${z}] }); await __c.sleep(250); return 1;`); };
  const act = async p => { await tp(p.pos[0], p.pos[2]); return (await mainEval(pp, `return await __p.act(${JSON.stringify(p.id)});`)).r; };
  const solveBy = async ctrlId => {
    const st = await ctrlState(ctrlId), ps = await piecesOf(ctrlId);
    const role = { levers: 'lever', plates: 'plate', runes: 'rune', statues: 'statue' }[st.kind];
    if (!role) { await ev(page, `await window.vtt.puzzles.solve(${JSON.stringify(ctrlId)}); return 1;`).catch(() => {}); return 'gm'; }
    const list = ps.filter(p => p.role === role).sort((a, b) => a.idx - b.idx);
    const res = [];
    if (st.kind === 'levers' && st.mode === 'pattern') { for (const [i, p] of list.entries()) if ((st.solution[i] | 0) === 1) res.push(await act(p)); }
    else if (st.kind === 'levers' || st.kind === 'plates') { for (const need of st.solution) res.push(await act(list.find(p => p.idx === need))); }
    else { const key = st.kind === 'runes' ? 'val' : 'dir'; for (const [i, p] of list.entries()) { const n = (((st.solution[i] | 0) - (p[key] | 0)) % 8 + 8) % 8; for (let k = 0; k < n; k++) res.push(await act(p)); } }
    await pp.waitForTimeout(400);
    return res.join(',');
  };

  // 1) o enigma bônus (e o gate) começam inertes: o jogador não consegue mexer
  const bp = (await piecesOf(bonus.id)).find(p => ['rune', 'statue', 'weight', 'lever', 'plate'].includes(p.role));
  const inert = await act(bp);
  ok('bônus inerte antes do 1º enigma (jogador)', inert === 'inert', inert);
  ok('bônus continua sem progresso', !(await ctrlState(bonus.id)).solved);

  // 2) isca: puxar a isca conta como erro (progresso volta, tentativas sobem)
  const decoyCtrl = main[0];
  const dp = (await piecesOf(decoyCtrl.id)).find(p => p.role === 'decoy');
  if (decoyCtrl.timerSec) await ev(page, `await window.vtt.puzzles.edit(${JSON.stringify(decoyCtrl.id)}, { timerSec: 0 }); return 1;`).catch(() => {});
  const a0 = (await ctrlState(decoyCtrl.id)).attempts;
  const dres = dp ? await act(dp) : 'sem isca';
  const a1 = (await ctrlState(decoyCtrl.id));
  ok('isca conta como erro (resultado wrong, tentativas +1, sem resolver)', dres === 'wrong' && a1.attempts === a0 + 1 && !a1.solved && a1.progress === 0, { dres, a0, a1 });

  // 3) cadeia: resolve as salas na ordem; fragmentos aparecem a cada sala resolvida
  const fragState = () => ev(page, `return __c.ents().filter(e => e.interact?.fragment).map(e => !!e.hidden);`);
  const f0 = await fragState();
  ok('fragmentos começam escondidos', f0.length >= 2 && f0.every(Boolean), f0);
  const log = [];
  let revealedAfterFirst = null;
  for (const [i, c] of seqMain.entries()) {
    if (c.id === lastMain) {
      // antes do último, o cofre ainda não pode ter aberto, e o gate (E) só abre com o bônus
    }
    const r = await solveBy(c.id);
    const s = await ctrlState(c.id);
    log.push({ kind: c.kind, r: String(r).slice(0, 40), solved: s.solved });
    if (i === 0) {
      revealedAfterFirst = { frags: await fragState(), bonusNow: await act(bp), bonus: (await ctrlState(bonus.id)).solved };
    }
  }
  out.chainLog = log;
  ok('os enigmas principais foram resolvidos pelo jogador', log.filter(l => l.kind !== 'scale').every(l => l.solved), log);
  ok('1º enigma resolvido revela um fragmento da pista', revealedAfterFirst?.frags.filter(h => !h).length >= 1, revealedAfterFirst);
  ok('bônus deixa de ser inerte depois do 1º enigma', revealedAfterFirst?.bonusNow !== 'inert', revealedAfterFirst);

  // 4) gate E: último resolvido, bônus ainda não → cofre fechado
  const vault = () => ev(page, `
    const g = window.vtt.store.entity(${JSON.stringify(gate.id)});
    const eff = g.puzzle.effects.map(f => ({ a: f.action, k: window.vtt.store.entity(f.targetId)?.kind, hid: window.vtt.store.entity(f.targetId)?.hidden, off: window.vtt.store.entity(f.targetId)?.off, on: window.vtt.store.entity(f.targetId)?.on }));
    return { solved: !!g.puzzle.solved, eff };`);
  const bonusSolvedBefore = (await ctrlState(bonus.id)).solved;
  const v1 = await vault();
  if (!bonusSolvedBefore) ok('gate E: com o bônus pendente o cofre NÃO abre', !v1.solved && v1.eff.some(f => f.k === 'prop' && f.hid), v1);
  // resolve o bônus pelo jogador
  const bs = await ctrlState(bonus.id);
  if (!bs.solved) await solveBy(bonus.id);
  if (!(await ctrlState(bonus.id)).solved) await ev(page, `await window.vtt.puzzles.solve(${JSON.stringify(bonus.id)}); return 1;`);
  await pp.waitForTimeout(500);
  const v2 = await vault();
  ok('gate E: último + bônus resolvidos → condição resolvida', v2.solved, v2);
  ok('cofre: baú revelado e luzes acesas', v2.eff.filter(f => f.k === 'prop').every(f => !f.hid) && v2.eff.filter(f => f.k === 'light').every(f => f.off === false || f.off === undefined), v2);

  // 5) cascata: resetar um operando (o bônus) desfaz o gate E, com ele, o cofre volta a fechar
  await ev(page, `await window.vtt.puzzles.reset(${JSON.stringify(bonus.id)}); return 1;`);
  await pp.waitForTimeout(800);
  const afterReset = { bonus: (await ctrlState(bonus.id)).solved, vault: await vault() };
  ok('cascata: resetar o bônus desfaz o gate e fecha o cofre (baú escondido de novo)', !afterReset.bonus && !afterReset.vault.solved && afterReset.vault.eff.filter(f => f.k === 'prop').every(f => f.hid), afterReset);
  // resolver o bônus de novo (ainda liberado, pois o 1º enigma segue resolvido) refaz o gate
  await solveBy(bonus.id);
  if (!(await ctrlState(bonus.id)).solved) await ev(page, `await window.vtt.puzzles.solve(${JSON.stringify(bonus.id)}); return 1;`);
  await pp.waitForTimeout(500);
  const again = await vault();
  ok('resolver o bônus de novo refaz a condição e reabre o cofre', again.solved && again.eff.filter(f => f.k === 'prop').every(f => !f.hid), again);

  // 6) temporizador: estoura e o enigma volta ao começo
  const tc = seqMain.find(c => ['levers', 'plates'].includes(c.kind) && c.id !== seqMain[0].id) || seqMain.find(c => ['levers', 'plates'].includes(c.kind));
  if (tc) {
    await ev(page, `await window.vtt.puzzles.reset(${JSON.stringify(tc.id)}); await window.vtt.puzzles.edit(${JSON.stringify(tc.id)}, { timerSec: 6 }); return 1;`);
    // requires do primeiro já resolvido? resolve de novo os anteriores se preciso (aqui não há requires nos principais)
    const st = await ctrlState(tc.id), ps = (await piecesOf(tc.id)).filter(p => p.role === (tc.kind === 'levers' ? 'lever' : 'plate')).sort((a, b) => a.idx - b.idx);
    if (st.mode === 'pattern') { out.timerSkipped = 'padrão'; }
    else {
      const first = ps.find(p => p.idx === st.solution[0]);
      const r1 = await act(first);
      const t1 = await ctrlState(tc.id);
      await pp.waitForTimeout(8500);
      const t2 = await ctrlState(tc.id);
      ok('temporizador: 1º toque inicia a contagem', r1 === 'ok' && t1.progress === 1 && !!t1.timerEnd, { r1, t1 });
      ok('temporizador: estourou → progresso volta a 0 e a contagem para', t2.progress === 0 && !t2.timerEnd && !t2.solved, t2);
    }
  } else out.timerSkipped = 'sem levers/plates';

  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = Object.values(out.checks).every(v => v === true) && !out.errors.length;
  return out;
};
