// V9 (2.2d) — dano de queda progressivo pela altura (regra da mesa: settings.falls; padrão 1d6 a cada 10 pés ≈ 3 m).
// Mede (mesa nova, regra PADRÃO, ficha dnd5e com 300 PV):
//  J) pular de lajes a 3,5 / 6,5 / 10,5 / 15 m (W + Espaço na beirada);
//  W) sair andando da laje de 6,5 m (só W): existe queda (B.jumps com fall) e dano?
//  L) soltar da parede a 6 m (Ctrl) durante a escalada;
//  P) pulo no chão plano com o pulo máximo do mestre (jumpHeight 2,0): NUNCA dá dano;
//  X) a mesma laje de 6,5 m com a regra "qualquer queda" ligada à mão (settings.falls.any = true), pulando e andando.
// Aceite (comportamento novo): dano em J dentro de [n, 6n] com n = floor(pés/10); W com queda e dano 2..12; L 1..6; P = 0.
// OLD=1: cliente do último commit. O servidor não é trocado: rode também contra um servidor do commit anterior para o "antes".
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, maybeOld, watch, takeWatch, placeFollow, hpOf, chatLen, chatSince, T } from './y9_f2b_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const out = { old: await maybeOld(page) };
  await joinAsGM(page, base);
  await useDnd(page);
  const C = await mkChar(page, { name: 'Caidor', pos: [0, 0, 30], hp: 300 });
  const id = C.id;
  out.settings0 = await ev(page, `return window.vtt.store.state.settings?.falls ?? null;`);
  // lajes (piso 'floor') em várias alturas + uma parede alta para a escalada
  const H = [3.5, 6.5, 10.5, 15];
  const slabs = await ev(page, `
    const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js');
    const H = ${JSON.stringify(H)}, ents = [];
    H.forEach((h, i) => ents.push(createEntity('prop', { name: 'Laje ' + h, primitive: 'floor', params: { w: 5, d: 5, thickness: 0.2, material: 'stone' }, position: [-24 + i * 12, h, 0], collider: 'none' })));
    ents.push(createEntity('wall', { name: 'Paredão', a: [30, -3], b: [30, 3], height: 9, thickness: 0.4, bottom: 0 }));
    await st.createEntities(ents);
    const t0 = Date.now();
    while (Date.now() - t0 < 15000) { if (ents.every(e => app.scenes.view(e.id) && (e.kind === 'wall' || app.scenes.view(e.id).content))) break; await new Promise(r => setTimeout(r, 300)); }
    await new Promise(r => setTimeout(r, 1200));
    return H.map((h, i) => ({ h, x: -24 + i * 12, top: +app.scenes.surfaceHeightAt(-24 + i * 12, 0, h + 3).toFixed(3) }));`);
  out.slabs = slabs;
  await watch(page, id);
  const jumpH = await ev(page, `return window.vtt.actions.jumpHeight(${JSON.stringify(id)});`);
  out.jumpHeight = jumpH;

  const measure = async (label, act) => {
    const hp0 = await hpOf(page, C.actorId), c0 = await chatLen(page);
    await takeWatch(page);
    await act();
    await sleep(2600);
    const w = await takeWatch(page);
    const hp1 = await hpOf(page, C.actorId);
    const chat = (await chatSince(page, c0)).filter(t => /caiu|queda|dano/i.test(t));
    const last = w[w.length - 1] || {};
    const pose = await ev(page, `return window.vtt.store.entity(${JSON.stringify(id)}).pose || null;`);
    // levanta e reseta a pose para a próxima medição
    await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(id)}, { pose: null }); return 1;`);
    await sleep(1700); // anti-repetição do servidor (1,5 s)
    return { label, dmg: hp0 - hp1, hp0, hp1, fallSeen: w.some(s => s.j === 2), airSeen: w.some(s => s.j > 0), maxY: Math.max(...w.map(s => s.y)), finalY: last.y, pose, chat: chat.slice(0, 2) };
  };
  const edgeJump = s => async () => { await placeFollow(page, id, [s.x, s.top, 1.7], Math.PI / 2); await page.keyboard.down('KeyW'); await sleep(90); await page.keyboard.press('Space'); await sleep(700); await page.keyboard.up('KeyW'); };
  const edgeWalk = s => async () => { await placeFollow(page, id, [s.x, s.top, 1.8], Math.PI / 2); await page.keyboard.down('KeyW'); await sleep(900); await page.keyboard.up('KeyW'); };

  // ---------------- J) pulando das lajes (regra padrão)
  out.J = [];
  for (const s of slabs) out.J.push({ h: s.h, ...(await measure('pulo ' + s.h, edgeJump(s))) });
  await page.screenshot({ path: `${outDir}/f2b-fall-J.png` });
  // ---------------- W) saindo andando da laje de 6,5 m
  out.W = await measure('andando 6,5', edgeWalk(slabs[1]));
  // ---------------- L) soltando da parede a 6 m
  out.L = await measure('soltar 6 m', async () => {
    await placeFollow(page, id, [29.55, 0, 0], 0);
    await ev(page, `const app = window.vtt, B = window.__B, id = ${JSON.stringify(id)};
      if (!window.__ckPatched) { const real = app.rules.check.bind(app.rules); app.rules.check = async (i, k, o) => (k === 'climb' ? { ok: true, skipped: true } : real(i, k, o)); window.__ckPatched = true; }
      const f = app.actions.findClimbable([29.55, 0, 0], { dir: [1, 0], reach: 0.9, minFacing: 0.5 });
      if (!f) throw new Error('sem face no paredão');
      app.actions.climbStart(id, f); await new Promise(r => setTimeout(r, 400));
      const Cl = B.climbs.get(id); if (!Cl) throw new Error('não agarrou'); Cl.pending = false; Cl.y = 6; await new Promise(r => setTimeout(r, 500)); return 1;`);
    await page.keyboard.press('Control');
  });
  // ---------------- P) pulo máximo no chão plano: nunca dá dano
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(id)}, { jumpHeight: 2 }); return 1;`);
  out.P = await measure('pulo plano 2 m', async () => { await placeFollow(page, id, [0, 0, 20], Math.PI / 2); await page.keyboard.press('Space'); });
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(id)}, { jumpHeight: null }); return 1;`);
  // ---------------- X) regra "qualquer queda" ligada à mão
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { falls: { on: true, minFt: 10, perFt: 10, die: 6, maxDice: 20, prone: true, any: true } } }); return 1;`);
  out.X = { jump: await measure('pulo 6,5 any', edgeJump(slabs[1])), walk: await measure('andando 6,5 any', edgeWalk(slabs[1])) };

  // ---------------- A) (revisão cruzada) água funda amortece: 4 m em água de 2,5 m = 0 de dano e sem "caiu de"; chão seco e água rasa (0,5 m) continuam doendo
  const Z = -47;
  const pool = await ev(page, `
    const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js');
    const lake = (x, depth) => createEntity('water', { name: 'Poço ' + depth, position: [x, 0.15, -40], size: [12, 12], depth });
    const slab = x => createEntity('prop', { name: 'Trampolim ' + x, primitive: 'floor', params: { w: 5, d: 5, thickness: 0.2, material: 'stone' }, position: [x, 4, ${Z}], collider: 'none' });
    const ents = [lake(-20, 2.5), lake(0, 0.5), slab(-20), slab(0), slab(20)];
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 2500));
    return [-20, 0, 20].map(x => +app.scenes.surfaceHeightAt(x, ${Z}, 7).toFixed(3));`);
  const jumpAt = (x, top, flip = false) => async () => {
    await placeFollow(page, id, [x, top, Z + 1.7], Math.PI / 2);
    await page.keyboard.down('KeyW'); await sleep(90); await page.keyboard.press('Space');
    if (flip) { await sleep(150); await page.keyboard.press('Control'); }
    await sleep(700); await page.keyboard.up('KeyW');
  };
  const depthHere = () => ev(page, `const app = window.vtt, v = app.scenes.view(${JSON.stringify(id)}), p = v.displayPos; const t = app.water.world.tokenWater(v.e, p.x, p.z, 0); return t ? +t.depth.toFixed(2) : 0;`);
  const run = async (label, x, top, flip) => { const r = await measure(label, jumpAt(x, top, flip)); r.depth = await depthHere(); return r; };
  out.A = { tops: pool, deep: await run('4 m água funda', -20, pool[0]), shallow: await run('4 m água rasa', 0, pool[1]), dry: await run('4 m chão seco', 20, pool[2]) };
  await ev(page, `const app = window.vtt, B = window.__B; const real = app.rules.check.bind(app.rules); window.__chk = app.rules.check;
    app.rules.check = async (i, k, o) => (o?.action === 'flip' ? { ok: false } : real(i, k, o));
    window.__flips = 0; const f = B.hooks.flipLanded; B.hooks.flipLanded = (v, o) => { window.__flips++; return f(v, o); }; return 1;`);
  out.A.flipDeep = await run('flip falho em água funda', -20, pool[0], true);
  out.A.flipDeep.calls = await ev(page, `const n = window.__flips; window.__flips = 0; return n;`);
  out.A.flipDry = await run('flip falho no seco', 20, pool[2], true);
  out.A.flipDry.calls = await ev(page, `return window.__flips;`);

  const dice = h => Math.floor(h * 3.28084 / 10 + 1e-6);
  const inRange = (d, h) => { const n = dice(h); return n === 0 ? d === 0 : d >= n && d <= 6 * n; };
  out.checks = {
    J_progressivo: out.J.every(r => inRange(r.dmg, r.h)),
    W_queda_e_dano: out.W.fallSeen && out.W.dmg >= 2 && out.W.dmg <= 12,
    L_dano: out.L.dmg >= 1 && out.L.dmg <= 6,
    P_sem_dano: out.P.dmg === 0,
    A_agua_funda_zero: out.A.deep.airSeen && out.A.deep.depth >= 1 && out.A.deep.dmg === 0 && !out.A.deep.chat.some(t => /caiu/i.test(t)),
    A_seco_e_raso_doem: out.A.dry.dmg >= 1 && out.A.dry.dmg <= 6 && out.A.shallow.depth > 0.1 && out.A.shallow.depth < 1 && out.A.shallow.dmg >= 1,
    A_flip_agua_funda_zero: out.A.flipDeep.calls >= 1 && out.A.flipDeep.depth >= 1 && out.A.flipDeep.dmg === 0 && !out.A.flipDeep.chat.some(t => /caiu/i.test(t)),
    A_flip_seco_doi: out.A.flipDry.calls >= 1 && out.A.flipDry.dmg >= 2,
  };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.verdict = Object.fromEntries(Object.entries(out.checks).map(([k, v]) => [k, T(v)]));
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
