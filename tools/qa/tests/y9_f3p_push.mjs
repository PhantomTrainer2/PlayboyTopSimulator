// V9 (F3P-1) — empurrar móvel no app de verdade, dois clientes (a jogadora empurra, o mestre assiste).
// Uso: GPU=1 node run.mjs http://localhost:<porta> tests/y9_f3p_push.mjs out/f3p_push
//   P1) pelo menu/app.lift.push: os dois veem a posição final a ≤ 1 cm e o conteúdo desliza (≥ 10 posições no meio, sem voltar);
//       o que está em cima (e a luz) vai junto; conteúdo volta à posição local de origem e ao agrupamento;
//   P2) colisão: o lugar antigo fica livre e o novo bloqueia (depois do fim da animação);
//   P3) 0 programas de shader novos e 0 pageerror;  P4) o garçom refaz a rota da mesa empurrada;
//   P5) jogadora com ficha: com a parede encostada a recusa vem ANTES do dado (nada no chat); sem a parede, o teste vale no servidor;
//   P6) mestre: menu "Desfazer empurrão" devolve tudo (≤ 1 cm).
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
const ev = async (page, code, t = 90000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const J = JSON.stringify;
const gone = () => !document.querySelector('.warm-overlay');

export default async ({ page, browser, base, msgs, outDir }) => {
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const S = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const B = await import('/js/shared/propBox.js');
    await app.socket.request('room.settings', { changes: { 'autoSheets.tokens': false } });
    const pid = Object.values(st.state.users).find(u => u.name === 'Jogadora').id;
    const actor = (await app.socket.request('actor.create', { actor: { name: 'Forte', systemId: 'dnd5e', type: 'personagem', ownerIds: [pid], data: {}, visibility: 'all' } }))?.id;
    const prop = (id, primitive, position, extra = {}) => createEntity('prop', { id, name: extra.name || id, primitive, position, collider: 'box', ...extra });
    const table = prop('qa_table', 'pack:table-long', [0, 0, -2], { name: 'Mesa comprida' });
    const r = B.rectOf(table), top = r.y1;
    const crate = prop('qa_crate', 'pack:crate-wood', [9, 0, -2], { name: 'Caixote' });
    const c = B.rectOf(crate);
    await st.createEntities([
      table, crate,
      prop('qa_on1', 'pack:crate-wood', [-0.6, top, -2], { name: 'Caixinha A', scale: [0.25, 0.25, 0.25] }),
      prop('qa_on2', 'pack:crate-wood', [0.6, top, -2], { name: 'Caixinha B', scale: [0.25, 0.25, 0.25] }),
      createEntity('light', { id: 'qa_lamp', name: 'Vela', position: [0, top + 0.4, -2], companionOf: 'qa_table', companionOffset: [0, top + 0.4, 0] }),
      createEntity('wall', { id: 'qa_wall', name: 'Parede', a: [7, c.z - c.hz - 0.15], b: [11, c.z - c.hz - 0.15], height: 3, thickness: 0.2 }),
      createEntity('token', { id: 'qa_hero', name: 'Heroi', position: [0, 0, -2 + r.hz + 0.6], ownerIds: [pid] }),
      createEntity('token', { id: 'qa_sheet', name: 'Com ficha', position: [9, 0, c.z + c.hz + 0.6], actorId: actor, ownerIds: [pid] }),
      createEntity('token', { id: 'qa_waiter', name: 'Garçom', position: [4.5, 0, -2], npc: { role: 'waiter' } }),
    ]);
    await new Promise(r => setTimeout(r, 2500));
    return { rect: { hx: r.hx, hz: r.hz, top }, crate: { hz: c.hz }, actor: !!actor, ids: ['qa_table', 'qa_on1', 'qa_on2', 'qa_lamp'] };`);

  const out = { setup: S };
  const posAll = pg => ev(pg, `const app = window.vtt; const o = {}; for (const id of ${J(S.ids)}) o[id] = app.store.entity(id)?.position; return o;`);
  // varredura reta sobre os segmentos da cena (physics.constrain tenta direções giradas e um passo longo contornaria a mesa)
  const probe = pg => ev(pg, `const app = window.vtt, { sweepCircle } = await import('/js/shared/geometry.js');
    const at = z => sweepCircle(-4, z, 4, z, 0.2, app.physics.near(0, z, 6), 0, 1.7).blocked;
    return { old: at(${-2 + S.rect.hz * 0.5}), now: at(${-3 - S.rect.hz * 0.5}) };`);
  // espera os gráficos assentarem (aquecimento de shaders) antes de contar programas
  const settle = async pg => {
    await pg.waitForFunction(gone, undefined, { timeout: 120000 }).catch(() => { });
    return ev(pg, `const R = window.vtt.engine.renderer; let n = R.info.programs.length, same = 0;
      for (let i = 0; i < 80 && same < 8; i++) { await new Promise(r => setTimeout(r, 500)); const m = R.info.programs.length; same = m === n ? same + 1 : 0; n = m; }
      return n;`, 120000);
  };
  for (const pg of [page, P.page]) await ev(pg, `const c = window.vtt.cameras; c.controls?.target?.set(0, 0, -2); window.vtt.engine.camera.position.set(3, 4, 3); c.controls?.update?.(); return true;`);
  const prog0 = { gm: await settle(page), pl: await settle(P.page) };
  await page.screenshot({ path: outDir + '/push-antes.png' });
  const before = await posAll(page);
  out.probeBefore = await probe(page);
  const waiterRoute = () => ev(page, `const w = window.vtt.scenes.view('qa_waiter')?._walk; return w?.r ? { sx: +w.r.sx.toFixed(3), sz: +w.r.sz.toFixed(3) } : null;`);
  out.waiterBefore = await waiterRoute();
  // gravador: posição desenhada do conteúdo da mesa (mesa sem rotação: raiz + conteúdo) a cada quadro
  const rec = `const app = window.vtt; window.__rec = []; const v = app.scenes.view('qa_table'); window.__base = v.content.position.toArray();
    const loop = () => { if (window.__rec.length > 600) return; window.__rec.push(+(v.root.position.z + v.content.position.z - window.__base[2]).toFixed(4)); requestAnimationFrame(loop); };
    requestAnimationFrame(loop); return true;`;
  await ev(page, rec); await ev(P.page, rec);
  out.menu = await ev(P.page, `const app = window.vtt, e = app.store.entity('qa_table'); const items = [];
    for (const fn of app.contextMenuProviders) { try { for (const i of fn({ entity: e }) || []) items.push(i.label); } catch { } }
    return items.filter(l => /Empurrar|Levantar|Desfazer/.test(l));`);
  await ev(P.page, `const app = window.vtt; await app.lift.push(app.store.entity('qa_table'), app.store.entity('qa_hero')); return true;`);
  await sleep(2200);
  const after = await posAll(page), afterP = await posAll(P.page);
  out.moved = after.qa_table?.map((n, i) => +(n - before.qa_table[i]).toFixed(3));
  const samples = async pg => ev(pg, `const v = window.vtt.scenes.view('qa_table'); return { rec: window.__rec.slice(0), base: window.__base, now: v.content.position.toArray(), rootZ: v.root.position.z, instOff: !!v._instOff };`);
  const anim = { gm: await samples(page), pl: await samples(P.page) };
  const judge = a => {
    const z0 = before.qa_table[2], z1 = after.qa_table[2];
    const mid = new Set(a.rec.filter(z => z < z0 - 0.005 && z > z1 + 0.005));
    let back = 0; for (let i = 1; i < a.rec.length; i++) if (a.rec[i] > a.rec[i - 1] + 0.002) back++;
    return { mid: mid.size, back, first: a.rec[0], last: a.rec[a.rec.length - 1], restored: a.now.every((n, i) => Math.abs(n - a.base[i]) < 1e-6), instOff: a.instOff, finalZ: a.rootZ };
  };
  out.anim = { gm: judge(anim.gm), pl: judge(anim.pl) };
  await page.screenshot({ path: outDir + '/push-depois.png' });
  out.probeAfter = await probe(page);
  out.probeAfterPl = await probe(P.page);
  const prog1 = { gm: await ev(page, `return window.vtt.engine.renderer.info.programs.length;`), pl: await ev(P.page, `return window.vtt.engine.renderer.info.programs.length;`) };
  out.programs = { before: prog0, after: prog1 };
  // V9 (3.1): o garçom só troca de rota parado no balcão: espera (até 40 s) a rota nova
  for (const t0 = Date.now(); ;) {
    await sleep(500);
    out.waiterAfter = await waiterRoute();
    if ((out.waiterAfter && out.waiterBefore && Math.abs(out.waiterAfter.sz - out.waiterBefore.sz) > 0.3) || Date.now() - t0 > 40000) break;
  }

  // P5) recusa antes do dado (parede encostada) e teste valendo no servidor
  const chatLen = () => ev(page, `return window.vtt.store.state.chat.filter(m => m.roll?.rules?.action === 'push').length;`);
  const tryPush = () => ev(P.page, `const app = window.vtt; const toasts = []; const t0 = app.toast.bind(app); app.toast = (m, ...a) => { toasts.push(String(m)); return t0(m, ...a); };
    try { await app.lift.push(app.store.entity('qa_crate'), app.store.entity('qa_sheet')); } finally { app.toast = t0; }
    return { toasts, z: app.store.entity('qa_crate').position[2] };`);
  const rolls0 = await chatLen();
  out.blocked = await tryPush();
  await sleep(600);
  out.blocked.rolls = (await chatLen()) - rolls0;
  await ev(page, `await window.vtt.store.deleteEntities(['qa_wall']); return true;`);
  await sleep(1000);
  out.sheet = { tries: 0 };
  for (; out.sheet.tries < 10;) {
    out.sheet.tries++;
    const t = await tryPush();
    await sleep(1800);
    out.sheet.toasts = t.toasts;
    out.sheet.z = await ev(page, `return window.vtt.store.entity('qa_crate').position[2];`);
    if (out.sheet.z < -2.5 || t.toasts.some(m => !/Pesado demais/.test(m))) break;
  }
  out.sheet.rolls = (await chatLen()) - rolls0;

  // P6) desfazer pelo menu do mestre
  out.undo = await ev(page, `const app = window.vtt, e = app.store.entity('qa_table'); let item = null;
    for (const fn of app.contextMenuProviders) { try { for (const i of fn({ entity: e }) || []) if (/Desfazer empurrão/.test(i.label)) item = i; } catch { } }
    if (!item) return { item: false };
    await item.action(); await new Promise(r => setTimeout(r, 1800));
    return { item: true };`);
  const back = await posAll(page);
  const near = (a, b, tol = 0.01) => a && b && a.every((n, i) => Math.abs(n - b[i]) <= tol);
  const delta = id => after[id].map((n, i) => n - before[id][i]);
  const errors = msgs.filter(m => /pageerror/.test(m));
  const pass = {
    menu: out.menu.some(l => /Empurrar/.test(l)),
    moved1m: Math.abs(out.moved[2] + 1) <= 0.05 && Math.abs(out.moved[0]) <= 0.01,
    together: S.ids.every(id => near(delta(id), delta('qa_table'), 0.005)),
    bothSee: S.ids.every(id => near(after[id], afterP[id], 0.01)),
    animGm: out.anim.gm.mid >= 10 && out.anim.gm.back === 0 && out.anim.gm.restored && !out.anim.gm.instOff,
    animPl: out.anim.pl.mid >= 10 && out.anim.pl.back === 0 && out.anim.pl.restored && !out.anim.pl.instOff,
    collisionBefore: out.probeBefore.old === true && out.probeBefore.now === false,
    collisionAfter: out.probeAfter.old === false && out.probeAfter.now === true && out.probeAfterPl.old === false && out.probeAfterPl.now === true,
    noNewPrograms: prog1.gm === prog0.gm && prog1.pl === prog0.pl,
    waiter: !!out.waiterBefore && !!out.waiterAfter && Math.abs(out.waiterAfter.sz - out.waiterBefore.sz) > 0.3,
    refusedBeforeDice: out.blocked.rolls === 0 && out.blocked.toasts.some(m => /parede/i.test(m)) && Math.abs(out.blocked.z + 2) < 0.001,
    sheetRollAccepted: out.sheet.z < -2.5 && out.sheet.rolls >= 1,
    undo: out.undo.item && S.ids.every(id => near(back[id], before[id], 0.01)),
    noPageError: !errors.length,
  };
  await P.ctx.close();
  return { pass, PASS: Object.values(pass).every(Boolean), out, errors: errors.slice(0, 10) };
};
