// V8 A2 — 2.1e: fôlego (Constituição/Vigor). Mestre + jogadora.
//  A) correr gasta fôlego e desacelera (velocidade medida por posição); sync no máx. 1×/s;
//  B) em 0 → exausto 5 s parado (campo `exhausted` visto pelo OUTRO cliente + animação 'pant'), depois só caminha até 0,3, volta a correr;
//  C) monstro sem fôlego por padrão; toggle do mestre (settings.stamina.monsters) liga; override por token (staminaOn);
//  D) máximo vem de Constituição/Vigor (enduranceOf) e o mestre pode fixar (staminaMax);
//  E) atacar escalando gasta 0,25 e em 0 solta da parede.
// Prints: stamina-pant.png (pose ofegante vista pelo mestre), stamina-hud.png (roda de fôlego da jogadora).
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, follow, look, T } from './x5_a2_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const out = {};
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Corredora', msgs);
  await useDnd(page);
  const pid = await ev(page, `return Object.values(window.vtt.store.state.users).find(u => u.role === 'player').id;`);
  const R = await mkChar(page, { name: 'Corredora', pos: [0, 0, 0], owner: pid, con: 10 });
  out.dataKeys = R.dataKeys;
  const Forte = await mkChar(page, { name: 'Forte', pos: [-6, 0, 0], con: 18, str: 18 });
  const Fraco = await mkChar(page, { name: 'Fraco', pos: [-8, 0, 0], con: 6, str: 6 });
  const mon = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js'); const Rr = C.DEFAULT_RECIPE;
    const r = await st.createEntities([createEntity('token', { name: 'Goblin', position: [-20, 0, -10], media: C.media(Rr), size: C.tokenSize(Rr), collider: { radius: 0.25, height: 1.7 }, monster: { id: 'goblin' }, disposition: 'hostile' })]);
    await new Promise(r => setTimeout(r, 800)); return r.ids[0];`);
  const semFicha = await ev(page, `const st = window.vtt.store; const { createEntity } = await import('/js/shared/entities.js'); const r = await st.createEntities([createEntity('token', { name: 'SemFicha', position: [-30, 0, 0], color: '#888' })]); await new Promise(r => setTimeout(r, 500)); return r.ids[0];`);
  await P.page.waitForTimeout(1500);
  const RID = R.id;
  const cl = `const app = window.vtt, st = app.store; const CL = await import('/js/actions/climb.js'); const U = await import('/js/actions/util.js'); const SK = await import('/js/actions/skills.js');`;

  // ---------------------------------------------------------------- D) máximo por Constituição
  out.endurance = await ev(page, cl + `
    return { forte: +SK.enduranceOf(app, ${JSON.stringify(Forte.id)}).toFixed(2), fraco: +SK.enduranceOf(app, ${JSON.stringify(Fraco.id)}).toFixed(2), normal: +SK.enduranceOf(app, ${JSON.stringify(RID)}).toFixed(2), semFicha: +SK.enduranceOf(app, ${JSON.stringify(semFicha)}).toFixed(2),
      forca: { forte: +SK.carryFactor(app, ${JSON.stringify(Forte.id)}).toFixed(2), fraco: +SK.carryFactor(app, ${JSON.stringify(Fraco.id)}).toFixed(2) } };`);
  out.endurance.pass = out.endurance.forte > out.endurance.normal && out.endurance.normal > out.endurance.fraco && out.endurance.semFicha >= 0.6 && out.endurance.semFicha <= 1.8
    && out.endurance.forca.forte > out.endurance.forca.fraco && out.endurance.forca.fraco >= 0.5 && out.endurance.forca.forte <= 0.9;

  // ---------------------------------------------------------------- D2) sistema padrão do QA (Ordem Paranormal, VIG/FOR 0..5): resistência e carga crescem com o atributo
  out.op = await ev(page, `
    const app = window.vtt, st = app.store, s = app.socket; const SK = await import('/js/actions/skills.js');
    const { createEntity } = await import('/js/shared/entities.js'); const { createActorData } = await import('/js/ui/sheet.js');
    const sys = st.system('ordem-paranormal'); const base = createActorData(sys, Object.keys(sys.actorTypes)[0]); const rows = [];
    for (const v of [0, 1, 3, 5]) {
      const d = JSON.parse(JSON.stringify(base.data)); d.atributos.VIG = v; d.atributos.FOR = v;
      const a = await s.request('actor.create', { actor: { name: 'OP' + v, systemId: 'ordem-paranormal', type: base.type, data: d, visibility: 'all' } });
      const r = await st.createEntities([createEntity('token', { name: 'OP' + v, position: [-40 - v * 2, 0, 0], actorId: a.id })]);
      await new Promise(r => setTimeout(r, 400));
      rows.push({ v, endurance: +SK.enduranceOf(app, r.ids[0]).toFixed(2), carry: +SK.carryFactor(app, r.ids[0]).toFixed(2) });
    }
    return rows;`);
  out.op = { rows: out.op, pass: out.op.every((r, i) => i === 0 || (r.endurance >= out.op[i - 1].endurance && r.carry >= out.op[i - 1].carry)) && out.op[0].endurance < out.op[3].endurance && out.op[0].carry < out.op[3].carry && out.op[0].endurance >= 0.6 && out.op[3].endurance <= 1.8 };

  // ---------------------------------------------------------------- A/B) correr gasta, exaustão 5 s, só caminha, volta a correr
  await ev(P.page, `window.vtt.store.updateEntity(${JSON.stringify(RID)}, { stamina: 0.3 }); await new Promise(r => setTimeout(r, 600)); return true;`);
  await follow(P.page, RID);
  await follow(page, RID); // o mestre também acompanha (vê a pose ofegante)
  // contagem de gravações de fôlego (≤ 1×/s fora das bordas) e amostras de posição/fôlego dos dois clientes
  await ev(P.page, cl + `
    window.__stW = []; const rq = app.socket.request.bind(app.socket);
    app.socket.request = (t, p, ...r) => { if (t === 'entity.update' && p?.changes && 'stamina' in p.changes) window.__stW.push({ t: performance.now(), v: p.changes.stamina }); return rq(t, p, ...r); };
    window.__samp = []; window.__t0 = performance.now();
    setInterval(() => { const e = st.entity(${JSON.stringify(RID)}), v = app.scenes.view(${JSON.stringify(RID)}); window.__samp.push({ t: Math.round(performance.now() - window.__t0), s: +CL.staminaOf(app, e).toFixed(3), x: +v.displayPos.x.toFixed(2), z: +v.displayPos.z.toFixed(2), ex: CL.exhaustState(app, e.id), exf: e.exhausted || null }); }, 200);
    return true;`);
  await ev(page, cl + `
    window.__gs = []; window.__t0 = performance.now();
    setInterval(() => { const e = st.entity(${JSON.stringify(RID)}), v = app.scenes.view(${JSON.stringify(RID)}); window.__gs.push({ t: Math.round(performance.now() - window.__t0), exf: e.exhausted || null, st: e.stamina ?? null, anim: v.custom?.controller?.curAnim || v.animState || null, pose: e.pose || null }); }, 200);
    return true;`);
  await P.page.bringToFront();
  await P.page.keyboard.down('Shift');
  await P.page.keyboard.down('KeyW');
  let shotPant = false, shotHud = false;
  const t0 = Date.now();
  // corre até exaurir (≈4 s), fica parado 5 s, anda até 0,3 (≈6 s), depois corre de novo
  for (let i = 0; i < 70 && Date.now() - t0 < 24000; i++) {
    await sleep(300);
    if (!shotHud && Date.now() - t0 > 1500) { shotHud = true; await P.page.screenshot({ path: outDir + '/stamina-hud.png' }); }
    if (!shotPant) {
      const g = await ev(page, `const e = window.vtt.store.entity(${JSON.stringify(RID)}); const v = window.vtt.scenes.view(${JSON.stringify(RID)}); return { ex: !!e.exhausted, anim: v.custom?.controller?.curAnim || null };`);
      if (g.ex && g.anim === 'pant') { shotPant = true; await sleep(500); await page.screenshot({ path: outDir + '/stamina-pant.png' }); }
    }
  }
  await P.page.keyboard.up('KeyW');
  await P.page.keyboard.up('Shift');
  const samp = await ev(P.page, `return window.__samp;`);
  const gs = await ev(page, `return window.__gs;`);
  const W = await ev(P.page, `return window.__stW;`);
  out.samples = samp.length;
  // análise
  const spd = (a, b) => { const dt = (b.t - a.t) / 1000; return dt > 0 ? Math.hypot(b.x - a.x, b.z - a.z) / dt : 0; };
  const iEx = samp.findIndex(s => s.ex === 'pant');
  const iWalk = samp.findIndex(s => s.ex === 'walk');
  const iBack = iWalk >= 0 ? samp.findIndex((s, i) => i > iWalk && !s.ex) : -1;
  out.phases = { iEx, iWalk, iBack, tEx: samp[iEx]?.t, tWalk: samp[iWalk]?.t, tBack: samp[iBack]?.t };
  const mean = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const runSp = [], walkSp = [], panSp = [];
  for (let i = 1; i < samp.length; i++) {
    const v = spd(samp[i - 1], samp[i]);
    if (iEx < 0 || i < iEx) { if (v > 0.5) runSp.push({ v, s: samp[i].s }); }
    else if (i > iEx && (iWalk < 0 || i < iWalk)) panSp.push(v);
    else if (iWalk >= 0 && i > iWalk && (iBack < 0 || i < iBack)) walkSp.push(v);
  }
  const firstRun = runSp.slice(0, 3).map(x => x.v), lastRun = runSp.slice(-3).map(x => x.v);
  out.speed = { runPeak: +Math.max(0, ...runSp.map(x => x.v)).toFixed(2), run0: +mean(firstRun).toFixed(2), runEnd: +mean(lastRun).toFixed(2), pant: +mean(panSp).toFixed(2), walk: +mean(walkSp).toFixed(2), stamina0: samp[0]?.s, staminaAtEx: samp[iEx]?.s };
  const exStart = samp[iEx]?.t, exEnd = samp[iWalk]?.t;
  out.exhaust = { seconds: exStart != null && exEnd != null ? +((exEnd - exStart) / 1000).toFixed(1) : null, fieldOwner: samp.some(s => s.exf), fieldOtherClient: gs.some(g => g.exf), animPantOther: gs.some(g => g.anim === 'pant') };
  // fôlego gravado: no máximo ~1×/s (exceto as bordas 0 e 1)
  const inner = W.filter(w => w.v != null && w.v > 0 && w.v < 1);
  let maxRate = 0; for (let i = 1; i < inner.length; i++) maxRate = Math.max(maxRate, 1000 / Math.max(1, inner[i].t - inner[i - 1].t));
  out.sync = { writes: W.length, inner: inner.length, maxPerSec: +maxRate.toFixed(2) };
  out.A = { pass: out.speed.runPeak > 4.0 && out.speed.runEnd < out.speed.runPeak - 0.3 && out.sync.maxPerSec <= 1.15 }; // pico (a partida do teclado dilui as primeiras amostras) × fim da corrida
  out.B = { pass: iEx >= 0 && out.speed.pant < 0.3 && out.exhaust.seconds >= 4.5 && out.exhaust.seconds <= 6.5 && out.exhaust.fieldOtherClient && out.exhaust.animPantOther && iWalk >= 0 && out.speed.walk > 1.8 && out.speed.walk < 3.4 };
  out.B.backToRun = iBack >= 0;

  // ---------------------------------------------------------------- C) monstro sem fôlego; toggle do mestre; override por token
  const drainTest = async (pg, id, secs = 2.5) => {
    await follow(pg, id);
    await ev(pg, `const app = window.vtt; const CL = await import('/js/actions/climb.js'); window.__dr = { s0: CL.staminaOf(app, app.store.entity(${JSON.stringify(id)})), p0: app.scenes.view(${JSON.stringify(id)}).displayPos.clone(), t0: performance.now() }; return 1;`);
    await pg.bringToFront();
    await pg.keyboard.down('Shift'); await pg.keyboard.down('KeyW'); await sleep(secs * 1000); await pg.keyboard.up('KeyW'); await pg.keyboard.up('Shift');
    return ev(pg, `const app = window.vtt; const CL = await import('/js/actions/climb.js'); const v = app.scenes.view(${JSON.stringify(id)}); const e = app.store.entity(${JSON.stringify(id)}); return { s0: window.__dr.s0, s1: CL.staminaOf(app, e), dist: +Math.hypot(v.displayPos.x - window.__dr.p0.x, v.displayPos.z - window.__dr.p0.z).toFixed(2), uses: CL.usesStamina(app, e) };`);
  };
  out.monster0 = await drainTest(page, mon);
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { 'stamina.monsters': true } }); await new Promise(r => setTimeout(r, 500)); return 1;`);
  out.monsterOn = await drainTest(page, mon);
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { 'stamina.monsters': false } }); await window.vtt.store.updateEntity(${JSON.stringify(mon)}, { stamina: null, staminaOn: true }); await new Promise(r => setTimeout(r, 500)); return 1;`);
  out.monsterOverride = await drainTest(page, mon);
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(mon)}, { staminaOn: null, stamina: null }); await window.vtt.store.updateEntity(${JSON.stringify(RID)}, { staminaOn: false, stamina: null }); await new Promise(r => setTimeout(r, 800)); return 1;`);
  out.tokenOff = await drainTest(P.page, RID);
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(RID)}, { staminaOn: null }); return 1;`);
  out.C = { pass: !out.monster0.uses && out.monster0.s1 >= 0.99 && out.monster0.dist > 8
    && out.monsterOn.uses && out.monsterOn.s1 < out.monsterOn.s0 - 0.05
    && out.monsterOverride.uses && out.monsterOverride.s1 < out.monsterOverride.s0 - 0.05
    && !out.tokenOff.uses && out.tokenOff.s1 >= 0.99 };

  // ---------------------------------------------------------------- E) atacar escalando gasta 0,25 e em 0 solta da parede
  out.climb = await ev(page, cl + `
    const { createEntity } = await import('/js/shared/entities.js');
    await app.arms.equip(${JSON.stringify(Forte.id)}, 'tpl:espada');
    app.rules.check = async () => ({ ok: true, skipped: true });
    await st.createEntities([createEntity('wall', { a: [-6, 3], b: [-6, 13], height: 6, thickness: 0.3, bottom: 0 })]);
    await new Promise(r => setTimeout(r, 1000));
    const id = ${JSON.stringify(Forte.id)};
    const p = [-6.55, 0, 6];
    await st.updateEntity(id, { position: p, facing: 0, pose: null });
    const v = app.scenes.view(id); v.displayPos.set(...p); v.targetPos.set(...p);
    await new Promise(r => setTimeout(r, 600));
    const f = app.actions.findClimbable(p, { dir: [1, 0], reach: 0.8, minFacing: 0.4 });
    if (!f) return { err: 'sem face escalável' };
    await app.actions.climbStart(id, f);
    for (let i = 0; i < 30 && !U.B.climbs.has(id); i++) await new Promise(r => setTimeout(r, 100));
    const out = { climbing: U.B.climbs.has(id), strikes: [] };
    if (!out.climbing) return out;
    const C0 = U.B.climbs.get(id); const max = CL.staminaOf(app, st.entity(id));
    for (let i = 0; i < 8 && U.B.climbs.has(id); i++) {
      const C = U.B.climbs.get(id); const before = C.stamina;
      app.strikeStamina(id);
      const after = U.B.climbs.get(id)?.stamina ?? 0;
      out.strikes.push({ before: +before.toFixed(3), after: +after.toFixed(3) });
      if (!U.B.climbs.has(id)) break;
      C.stamina = Math.min(C.stamina, 0.55 - i * 0.12); // acelera: o roteiro não espera a barra toda
    }
    await new Promise(r => setTimeout(r, 400));
    out.stillClimbing = U.B.climbs.has(id); out.max = max;
    return out;`, 120000);
  const k = out.climb;
  out.E = { pass: !!k.climbing && k.strikes.length >= 2 && k.strikes[0].before - k.strikes[0].after > 0.1 && k.strikes[0].before - k.strikes[0].after < 0.3 && k.stillClimbing === false };

  // ---------------------------------------------------------------- F) pose ofegante (print): o campo `exhausted` mantido fresco num token parado
  await ev(page, `
    const app = window.vtt; const id = ${JSON.stringify(Forte.id)};
    await app.store.updateEntity(id, { position: [-16, 0, 6], facing: 0.5 });
    window.__pantT = setInterval(() => app.store.updateEntity(id, { exhausted: Math.round(app.socket.serverNow()) }).catch(() => { }), 1500);
    await app.store.updateEntity(id, { exhausted: Math.round(app.socket.serverNow()) });
    return 1;`);
  await look(page, [-16, 0, 6], { yaw: 25, dist: 3.4, height: 1.0, wait: 3500 });
  out.pantVisual = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(Forte.id)}); return { anim: v.custom?.controller?.curAnim || null, animState: v.animState || null };`);
  await page.screenshot({ path: outDir + '/stamina-pant2.png' });
  await ev(page, `clearInterval(window.__pantT); return 1;`);
  out.pantVisual.pass = out.pantVisual.anim === 'pant';

  out.msgs = msgs.slice(0, 8);
  out.pass = !!(out.pantVisual.pass && out.op.pass && out.endurance.pass && out.A.pass && out.B.pass && out.C.pass && out.E.pass);
  return out;
};
