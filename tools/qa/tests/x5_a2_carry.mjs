// V8 A2 — 2.2b: carregar/arrastar CADÁVER sem teste de rolagem; velocidade pela Força; estilo "drag" (arrastar pelo chão).
//  - jogadora (dona do carregador): menu do cadáver oferece "Carregar o corpo…" e "Arrastar o corpo" (também no filtro do menu de cadáver);
//  - nenhuma rolagem de teste (app.rules.check) ao carregar/arrastar; chat sem rolagem;
//  - drag: o corpo fica ~0,9 m ATRÁS de quem puxa, deitado, e acompanha o movimento; servidor só aceita 'drag' em morto;
//  - velocidade: Força alta > Força baixa; arrastar = 0,85× do carregar nos braços.
// Prints: carry-drag.png (corpo arrastado, de lado), carry-arms.png.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, follow, look, T } from './x5_a2_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const out = {};
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Carregadora', msgs);
  await useDnd(page);
  const pid = await ev(page, `return Object.values(window.vtt.store.state.users).find(u => u.role === 'player').id;`);
  const C = await mkChar(page, { name: 'Carregadora', pos: [0, 0, 0], owner: pid, str: 12 });
  const Forte = await mkChar(page, { name: 'Forte', pos: [-10, 0, 0], str: 20 });
  const Fraco = await mkChar(page, { name: 'Fraco', pos: [-12, 0, 0], str: 4 });
  const corpse = await mkChar(page, { name: 'Cadaver', pos: [1.2, 0, 0], hp: 0, extra: `{ pose: 'dead' }` });
  const alive = await mkChar(page, { name: 'Vivo', pos: [0, 0, 3], hp: 10 });
  await P.page.waitForTimeout(1500);
  const CID = C.id, KID = corpse.id;
  await ev(P.page, `
    const app = window.vtt; window.__checks = []; const real = app.rules.check.bind(app.rules);
    app.rules.check = async (...a) => { window.__checks.push(a[2]?.action || a[1]); return real(...a); };
    window.__chat0 = app.store.state.chat.length; return true;`);

  // ---------------------------------------------------------------- menu do cadáver (jogadora)
  out.menu = await ev(P.page, `
    const app = window.vtt, st = app.store; const e = st.entity(${JSON.stringify(KID)}); const labels = [];
    const raw = []; app._extraMenuItems(raw, { entity: e, point: null });
    const all = raw.filter(i => i && i.label).map(i => i.label);
    const allowed = raw.filter(i => i && i.label && (app.corpseMenu?.allow || []).some(re => re.test(String(i.label)))).map(i => i.label);
    return { dead: app.scenes.isDead(e), all, allowed, hasCorpseMenu: !!app.corpseMenu };`);
  out.menu.pass = out.menu.dead && out.menu.allowed.some(l => /^Carregar o corpo/.test(l)) && out.menu.allowed.some(l => /^Arrastar o corpo/.test(l));
  // vivo: não oferece arrastar
  out.menuAlive = await ev(P.page, `const app = window.vtt; const raw = []; app._extraMenuItems(raw, { entity: app.store.entity(${JSON.stringify(alive.id)}), point: null }); return raw.filter(i => i && i.label).map(i => i.label).filter(l => /Arrastar/.test(l));`);

  // ---------------------------------------------------------------- carregar nos braços e arrastar: sem rolagem
  await follow(P.page, CID);
  await ev(P.page, `await window.vtt.actions.carry(${JSON.stringify(CID)}, ${JSON.stringify(KID)}, 'arms'); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  out.arms = await ev(P.page, `const e = window.vtt.store.entity(${JSON.stringify(CID)}); return { carry: e.carry, pose: e.pose, checks: window.__checks.slice() };`);
  await page.waitForTimeout(300);
  await look(page, [0, 0.6, 0], { yaw: 90, dist: 4, height: 1.2, wait: 600 });
  await page.screenshot({ path: outDir + '/carry-arms.png' });
  await ev(P.page, `await window.vtt.actions.release(${JSON.stringify(CID)}); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  // drag
  await ev(P.page, `window.__checks.length = 0; await window.vtt.actions.carry(${JSON.stringify(CID)}, ${JSON.stringify(KID)}, 'drag'); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  out.drag = await ev(P.page, `const e = window.vtt.store.entity(${JSON.stringify(CID)}); return { carry: e.carry, pose: e.pose, checks: window.__checks.slice() };`);
  out.noRoll = await ev(page, `const st = window.vtt.store; return st.state.chat.slice(${0}).filter(m => m.roll).length;`);
  // 3ª pessoa: anda com o corpo atrás (2,5 s)
  await follow(P.page, CID);
  await P.page.bringToFront();
  const pos0 = await ev(P.page, `const v = window.vtt.scenes.view(${JSON.stringify(CID)}); return [v.displayPos.x, v.displayPos.z];`);
  await P.page.keyboard.down('KeyW'); await sleep(2600);
  const mid = await ev(P.page, `
    const app = window.vtt; const v = app.scenes.view(${JSON.stringify(CID)}), k = app.scenes.view(${JSON.stringify(KID)}); const f = v.e.facing || 0;
    const d = [k.displayPos.x - v.displayPos.x, k.displayPos.z - v.displayPos.z];
    return { dist: +Math.hypot(...d).toFixed(2), behind: +((d[0] * Math.cos(f) + d[1] * Math.sin(f)) / Math.max(1e-6, Math.hypot(...d))).toFixed(2), travelled: +Math.hypot(v.displayPos.x - ${pos0[0]}, v.displayPos.z - ${pos0[1]}).toFixed(2), lie: +(k.act?.lie ?? 0).toFixed(2), kfacing: +(k.e.facing || 0).toFixed(2), f: +f.toFixed(2) };`);
  await page.waitForTimeout(100);
  await ev(page, `const app = window.vtt; const v = app.scenes.view(${JSON.stringify(CID)}); app.cameras.setMode('orbit'); app.cameras.flight = null;
    const f = v.e.facing || 0; app.engine.camera.position.set(v.displayPos.x - Math.sin(f) * 4.5, v.displayPos.y + 1.2, v.displayPos.z + Math.cos(f) * 4.5); app.cameras.controls.target.set(v.displayPos.x, 0.5, v.displayPos.z); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 400)); return 1;`);
  await page.screenshot({ path: outDir + '/carry-drag.png' });
  await P.page.keyboard.up('KeyW');
  out.drag.mid = mid;
  out.drag.pass = out.drag.carry?.style === 'drag' && out.drag.checks.length === 0 && mid.behind < -0.8 && mid.dist > 0.7 && mid.dist < 1.2 && mid.travelled > 2 && mid.lie > 0.6;
  out.arms.pass = out.arms.carry?.style === 'arms' && out.arms.checks.length === 0;
  // servidor: 'drag' em vivo vira 'arms'
  await ev(P.page, `await window.vtt.actions.release(${JSON.stringify(CID)}); await new Promise(r => setTimeout(r, 1000)); return 1;`);
  out.serverRule = await ev(page, `
    const app = window.vtt, st = app.store;
    const r = await app.socket.request('actions.carry', { sceneId: st.viewSceneId, carrierId: ${JSON.stringify(C.id)}, targetId: ${JSON.stringify(alive.id)}, style: 'drag' }).then(x => x, e => ({ err: e.message }));
    const style = st.entity(${JSON.stringify(C.id)}).carry?.style; await app.actions.release(${JSON.stringify(C.id)}); return { r, style };`);
  out.serverRule.pass = out.serverRule.r?.style === 'arms';

  // ---------------------------------------------------------------- velocidade pela Força (gancho do modo de andar)
  out.speed = await ev(page, `
    const app = window.vtt, st = app.store; const U = await import('/js/actions/util.js');
    const probe = (id, carry) => { const e = st.entity(id), v = app.scenes.view(id); const old = e.carry; e.carry = carry; const ctx = { view: v, dir: { x: 1, z: 0 }, dt: 0.016, run: false, speed: 3.2, speedMul: 0, handled: false }; U.B.hooks.gaitCtx(v, ctx); e.carry = old; return +ctx.speed.toFixed(3); };
    const F = ${JSON.stringify(Forte.id)}, W = ${JSON.stringify(Fraco.id)}, N = ${JSON.stringify(C.id)};
    return { livre: probe(N, undefined), forteBracos: probe(F, { id: 'x', style: 'arms' }), fracoBracos: probe(W, { id: 'x', style: 'arms' }), forteDrag: probe(F, { id: 'x', style: 'drag' }), fracoDrag: probe(W, { id: 'x', style: 'drag' }), medioBracos: probe(N, { id: 'x', style: 'arms' }) };`);
  const s = out.speed;
  out.speed.pass = s.forteBracos > s.fracoBracos && s.fracoBracos / s.livre >= 0.49 && s.forteBracos / s.livre <= 0.91 && Math.abs(s.forteDrag / s.forteBracos - 0.85) < 0.02 && Math.abs(s.fracoDrag / s.fracoBracos - 0.85) < 0.02;

  out.msgs = msgs.slice(0, 8);
  out.pass = !!(out.menu.pass && out.menuAlive.length === 0 && out.arms.pass && out.drag.pass && out.serverRule.pass && out.speed.pass);
  return out;
};
