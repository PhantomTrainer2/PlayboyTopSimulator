// V5-R (96): o mestre desmembra pelo menu do token escolhendo o atacante — Orc com machado arranca o braço e depois a
// cabeça (morre), lobo sem arma (garras) arranca a mão, perna → o alvo desaba. Jogadora: com "jogadores podem
// desmembrar" desligado o servidor recusa 'gore.limb'; ligado, aceita. Prints: r-dism-arm.png, r-dism-head.png, r-dism-after.png
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, arena, look, sleep, req, decals } from './v5r_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const S = await arena(page, {
    tokens: [
      { name: 'Orc', kind: 'doll', at: [-2.5, 0, 0], facing: 0, hp: 30, hostile: true }, { name: 'Vitima', kind: 'doll', at: [1, 0, 0], facing: Math.PI, hp: 30 },
      { name: 'Lobo', kind: 'image', at: [4.5, 0, 2.6], facing: Math.PI, hp: 20, hostile: true, size: [1.2, 1.1] }, { name: 'Vitima2', kind: 'image', at: [2.5, 0, 2.6], hp: 30 },
      { name: 'Vitima3', kind: 'doll', at: [-1, 0, 3], hp: 30 },
    ],
  });
  const I = S.ids;
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(I.Orc)}, 'tpl:machado'); return 1;`);
  await sleep(1500);
  // menu do mestre no token
  out.menu = await ev(page, `const app = window.vtt, e = app.store.entity(${JSON.stringify(I.Vitima)});
    return app.contextMenuProviders.flatMap(p => { try { return p({ entity: e, point: null }) || []; } catch { return []; } }).map(i => i.label).filter(Boolean).filter(l => /Desmembr|Arrancar|Restaurar/.test(l));`);
  // diálogo: escolhe braço direito + Orc e executa pelo botão
  await ev(page, `window.vtt.gore.dismemberDialog(${JSON.stringify(I.Vitima)}); return 1;`);
  await sleep(500);
  const wid = `#win-gore-dismember-${I.Vitima}`;
  out.dialog = await page.evaluate(() => [...document.querySelectorAll('.window select')].map(s => [...s.options].map(o => o.value).slice(0, 8)));
  await page.evaluate(([orc]) => {
    const sels = [...document.querySelectorAll('.window select')];
    const part = sels.find(s => [...s.options].some(o => o.value === 'armR')); part.value = 'armR'; part.dispatchEvent(new Event('change', { bubbles: true }));
    const atk = sels.find(s => [...s.options].some(o => o.value === orc)); atk.value = orc; atk.dispatchEvent(new Event('change', { bubbles: true }));
  }, [I.Orc]);
  await look(page, [-0.4, 0, 0], { yaw: 0, dist: 4.4, height: 1.5, ty: 0.9, wait: 300 });
  const d0 = (await decals(page)).n;
  await page.click('[data-qa=gore-go]');
  await sleep(2100);
  await page.screenshot({ path: `${outDir}/r-dism-arm.png` });
  await sleep(1500);
  out.arm = await ev(page, `const st = window.vtt.store, I = ${JSON.stringify(I)}; const o = st.entity(I.Orc).position, v = st.entity(I.Vitima).position;
    return { limbs: st.entity(I.Vitima).limbs || null, dist: +Math.hypot(o[0] - v[0], o[2] - v[2]).toFixed(2), dead: window.vtt.scenes.isDead(st.entity(I.Vitima)) };`);
  out.armDecals = (await decals(page)).n - d0;
  // cabeça (golpe de cima): o corpo fica de pé um instante e cai morto
  await ev(page, `window.vtt.gore.strike(${JSON.stringify(I.Orc)}, ${JSON.stringify(I.Vitima)}, 'head', { style: 'overhead' }); return 1;`);
  await sleep(1300);
  await page.screenshot({ path: `${outDir}/r-dism-head.png` });
  await sleep(3000);
  out.head = await ev(page, `const st = window.vtt.store, e = st.entity(${JSON.stringify(I.Vitima)}); return { limbs: e.limbs, pose: e.pose, dead: window.vtt.scenes.isDead(e) };`);
  // lobo (garras) arranca a mão esquerda; perna → desaba
  out.claws = await ev(page, `const { cutterOf } = await import('/js/gore/dismember.js'); return cutterOf(window.vtt, window.vtt.store.entity(${JSON.stringify(I.Lobo)})).label;`);
  await ev(page, `await window.vtt.gore.strike(${JSON.stringify(I.Lobo)}, ${JSON.stringify(I.Vitima2)}, 'handL'); await window.vtt.gore.strike(${JSON.stringify(I.Orc)}, ${JSON.stringify(I.Vitima3)}, 'legL'); return 1;`, 30000);
  await sleep(2500);
  out.hand = await ev(page, `const st = window.vtt.store; return { v2: st.entity(${JSON.stringify(I.Vitima2)}).limbs, v3: st.entity(${JSON.stringify(I.Vitima3)}).limbs, v3pose: st.entity(${JSON.stringify(I.Vitima3)}).pose };`);
  await look(page, [0.8, 0, 1.2], { yaw: 0, dist: 3.6, height: 3.4, ty: 0, wait: 2000 });
  await page.screenshot({ path: `${outDir}/r-dism-after.png` });
  // jogadora: opção desligada → recusa; ligada → aceita (token com desmembramento ligado pelo mestre)
  const pm = [];
  const J = await joinAsPlayer(browser, base, room, 'Jogadora', pm);
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(I.Vitima2)}, { 'gore.dismember': true }); await window.vtt.socket.request('room.settings', { changes: { 'gore.players': false } }); return 1;`);
  await sleep(800);
  out.playerOff = await req(J.page, 'gore.limb', { tokenId: I.Vitima2, limbs: ['armR'] });
  out.playerForce = await req(J.page, 'gore.limb', { tokenId: I.Vitima3, limbs: ['armR'], force: true });
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { 'gore.players': true } }); return 1;`);
  await sleep(800);
  out.playerOn = await req(J.page, 'gore.limb', { tokenId: I.Vitima2, limbs: ['armR'] });
  await sleep(1500);
  out.playerSees = await ev(J.page, `const st = window.vtt.store; return { v1: st.entity(${JSON.stringify(I.Vitima)}).limbs, v2: st.entity(${JSON.stringify(I.Vitima2)}).limbs };`);
  await J.ctx.close();
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.playerErrors = pm.filter(m => /pageerror/.test(m));
  out.pass = out.menu.some(l => /Desmembrar/.test(l)) && out.arm.limbs?.armR && out.arm.dist < 1.9 && !out.arm.dead && out.armDecals > 5
    && out.head.limbs?.head && out.head.dead && out.head.pose === 'dead' && /garras/.test(out.claws) && out.hand.v2?.handL && out.hand.v3?.legL && out.hand.v3pose === 'lie'
    && !out.playerOff.ok && /desligou/.test(out.playerOff.e) && !out.playerForce.ok && out.playerOn.ok && out.playerOn.r?.ok && out.playerSees.v2?.armR && out.playerSees.v1?.head
    && !out.pageErrors.length && !out.playerErrors.length;
  return out;
};
