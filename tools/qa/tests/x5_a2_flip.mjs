// V8 A2 — 2.1f: flip no ar (Ctrl no ar depois do pulo). Mestre + jogadora.
//  A) sucesso: o token fica suspenso (~0,35 s), ganha impulso e o outro cliente vê o giro (act.flip ok) — sem dano;
//  B) falha: cai de mau jeito (act.flip !ok no outro cliente) e o SERVIDOR tira 2 de dano fixos ao pousar (+ pose deitada, chat);
//  C) validação do servidor: sem aviso de flip no ar → recusa; uma vez só; não-dono não avisa;
//  D) visual: quadros do giro (boneco e token de imagem) com a duração esticada para os prints.
// Prints: flip-doll-0..3.png (boneco girando), flip-plain-0..2.png (imagem), flip-fail.png (queda torta).
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, follow, look, T } from './x5_a2_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const out = {};
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Acrobata', msgs);
  await useDnd(page);
  const pid = await ev(page, `return Object.values(window.vtt.store.state.users).find(u => u.role === 'player').id;`);
  const F = await mkChar(page, { name: 'Acrobata', pos: [0, 0, 0], owner: pid, hp: 30 });
  const alheio = await mkChar(page, { name: 'Alheio', pos: [6, 0, 0], hp: 30 });
  const plain = await ev(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('token', { name: 'Imagem', position: [-4, 0, 0], color: '#3a8fd0', size: [1.1, 1.6] })]);
    await new Promise(r => setTimeout(r, 800)); return r.ids[0];`);
  await P.page.waitForTimeout(1500);
  const FID = F.id;
  const hpOf = `const a = window.vtt.store.actor(${JSON.stringify(F.actorId)}); const pv = a.data.pv; return typeof pv === 'object' ? (pv.value ?? pv.atual) : pv;`;
  await follow(P.page, FID);
  await look(page, [0, 0, 0], { yaw: 15, dist: 5, height: 1.3, wait: 500 });
  // teste de Acrobacia forçado (o dado rola; só o "passou/falhou" é do roteiro)
  await ev(P.page, `
    const app = window.vtt; const real = app.rules.check.bind(app.rules);
    window.__flipOk = true; window.__flipChecks = []; window.__flipEv = 0;
    app.rules.check = async (id, key, o) => { if (o?.action === 'flip') { window.__flipChecks.push({ key, dc: o.dc, label: o.label, force: o.force, auto: o.auto }); await new Promise(r => setTimeout(r, 300)); return { ok: window.__flipOk, skipped: false, total: window.__flipOk ? 15 : 6, dc: o.dc }; } return real(id, key, o); };
    app.events.on('move.flip', () => { window.__flipEv++; });
    window.__ys = []; setInterval(() => { const v = app.scenes.view(${JSON.stringify(FID)}); window.__ys.push({ t: Math.round(performance.now()), y: +v.displayPos.y.toFixed(3), f: v.act?.flip ? +v.act.flip.t.toFixed(2) : null }); }, 50);
    return true;`);
  await ev(page, `
    const app = window.vtt; window.__gf = []; window.__chat0 = app.store.state.chat.length;
    setInterval(() => { const v = app.scenes.view(${JSON.stringify(FID)}); const f = v.act?.flip; if (f) window.__gf.push({ ok: f.ok, t: +f.t.toFixed(2), anim: v.custom?.controller?.curAnim || null }); }, 60);
    return true;`);
  const hp0 = await ev(page, hpOf);
  const doFlip = async () => {
    await P.page.bringToFront();
    await P.page.keyboard.press('Space');
    await sleep(160);
    await P.page.keyboard.down('Control'); await sleep(60); await P.page.keyboard.up('Control');
  };

  // ---------------------------------------------------------------- A) sucesso
  await ev(P.page, `window.__ys.length = 0; window.__flipOk = true; return 1;`);
  await ev(page, `window.__gf.length = 0; return 1;`);
  await doFlip();
  await sleep(2500);
  out.A = await ev(P.page, `
    const ys = window.__ys; const ymax = Math.max(...ys.map(s => s.y));
    // platô: amostras seguidas com a mesma altura (> 0,3 s) acima do chão
    let run = 0, best = 0, prev = null; for (const s of ys) { if (prev != null && Math.abs(s.y - prev) < 0.002 && s.y > 0.15) run++; else run = 0; best = Math.max(best, run); prev = s.y; }
    return { events: window.__flipEv, checks: window.__flipChecks, ymax: +ymax.toFixed(2), holdMs: best * 50, flipSeen: ys.some(s => s.f != null) };`);
  out.A.otherClient = await ev(page, `return { frames: window.__gf.length, ok: window.__gf.some(f => f.ok === true), anim: [...new Set(window.__gf.map(f => f.anim))] };`);
  out.A.hp = await ev(page, hpOf);
  out.A.pass = out.A.events >= 1 && out.A.checks.length === 1 && out.A.checks[0].key === 'acrobatics' && out.A.checks[0].dc === 12 && out.A.checks[0].force === true
    && out.A.holdMs >= 250 && out.A.flipSeen && out.A.otherClient.ok && out.A.hp === hp0;

  // ---------------------------------------------------------------- B) falha → queda de mau jeito + 2 de dano (servidor)
  await sleep(1500);
  await ev(P.page, `window.__ys.length = 0; window.__flipOk = false; return 1;`);
  await ev(page, `window.__gf.length = 0; return 1;`);
  await doFlip();
  await sleep(900);
  await page.screenshot({ path: outDir + '/flip-fail.png' });
  await sleep(2500);
  out.B = await ev(page, `
    const app = window.vtt, st = app.store; const e = st.entity(${JSON.stringify(FID)});
    const chat = st.state.chat.slice(window.__chat0).map(m => m.text || m.content || '').filter(t => /flip/i.test(t));
    return { fail: window.__gf.some(f => f.ok === false), anim: [...new Set(window.__gf.map(f => f.anim))], pose: e.pose || null, chat };`);
  out.B.hp = await ev(page, hpOf);
  out.B.pass = out.B.fail && out.B.hp === hp0 - 2 && out.B.pose === 'lie' && out.B.chat.length >= 1;

  // ---------------------------------------------------------------- C) validação do servidor
  out.C = await ev(P.page, `
    const s = window.vtt.socket, sid = window.vtt.store.viewSceneId, r = {};
    const fall = () => s.request('climb.fall', { sceneId: sid, id: ${JSON.stringify(FID)}, height: 1, position: [0, 0, 0], facing: 0, cause: 'flip' }).then(x => x, e => ({ err: e.message }));
    r.semAviso = await fall();                                   // já consumido pela falha acima
    await s.request('flip.start', { sceneId: sid, id: ${JSON.stringify(FID)} });
    r.comAviso = await fall();
    r.denovo = await fall();                                     // uma vez só
    r.alheioStart = await s.request('flip.start', { sceneId: sid, id: ${JSON.stringify(alheio.id)} }).then(x => x, e => ({ err: e.message }));
    r.alheioFall = await s.request('climb.fall', { sceneId: sid, id: ${JSON.stringify(alheio.id)}, height: 1, position: [6, 0, 0], facing: 0, cause: 'flip' }).then(x => x, e => ({ err: e.message }));
    return r;`);
  out.C.hp = await ev(page, hpOf);
  out.C.pass = out.C.semAviso.ok === false && out.C.comAviso.ok === true && out.C.comAviso.damage === 2 && out.C.denovo.ok === false && !!out.C.alheioStart.err && !!out.C.alheioFall.err && out.C.hp === hp0 - 4;

  // ---------------------------------------------------------------- D) visual: giro lento do boneco e do token de imagem (duração esticada)
  await ev(page, `const app = window.vtt; await app.store.updateEntity(${JSON.stringify(FID)}, { pose: null, position: [0, 3, 0] }); await app.store.updateEntity(${JSON.stringify(plain)}, { position: [-3, 3, 0] }); await new Promise(r => setTimeout(r, 900)); return 1;`);
  await ev(page, `window.__keepAir = setInterval(() => { for (const id of [${JSON.stringify(FID)}, ${JSON.stringify(plain)}]) { const v = window.vtt.scenes.view(id); v.displayPos.y = 3; v.targetPos.y = 3; v.fall = null; } }, 16); return 1;`);
  await look(page, [-1.5, 3, 0], { yaw: 0, dist: 7, height: 0.2, wait: 600 });
  await ev(page, `window.vtt.playFx({ type: 'act.flip', id: ${JSON.stringify(FID)}, ok: true }); window.vtt.playFx({ type: 'act.flip', id: ${JSON.stringify(plain)}, ok: true }); await new Promise(r => setTimeout(r, 120)); for (const id of [${JSON.stringify(FID)}, ${JSON.stringify(plain)}]) window.vtt.scenes.view(id).act.flip.dur = 4; return 1;`);
  out.frames = [];
  for (let i = 0; i < 4; i++) {
    await sleep(i === 0 ? 400 : 500);
    out.frames.push(await ev(page, `const f = window.vtt.scenes.view(${JSON.stringify(FID)}).act.flip, g = window.vtt.scenes.view(${JSON.stringify(FID)}).act.group; return { t: f ? +f.t.toFixed(2) : null, anim: window.vtt.scenes.view(${JSON.stringify(FID)}).custom?.controller?.curAnim, qz: +g.quaternion.z.toFixed(2), qw: +g.quaternion.w.toFixed(2), qy: +g.quaternion.y.toFixed(2) };`));
    await page.screenshot({ path: outDir + `/flip-doll-${i}.png` });
  }
  await ev(page, `clearInterval(window.__keepAir); return 1;`);
  out.D = { pass: out.frames.every(f => f.t != null) && Math.abs(out.frames[2].qz) > 0.3 && out.frames.some(f => f.anim === 'flip') };

  out.msgs = msgs.slice(0, 8);
  out.pass = !!(out.A.pass && out.B.pass && out.C.pass && out.D.pass);
  return out;
};
