// V6-B (15): FINALIZAÇÕES. A jogadora (Herói com espada) zera o PV de 5 alvos e escolhe cada finalização (botão e tecla):
// 🥊 Nocautear (vivo, ko), 💀 Matar (morto, sem membros arrancados), 🗡️ Desarmar (arma no chão num saquinho, 1 PV, rendido),
// 🦵 Desmembrar (braço/perna arrancado, vivo em choque), 🪓 Decapitar (cabeça arrancada, morto). Um NPC (Orc) derruba um
// aldeão: a escolha aparece para o MESTRE, não para a jogadora; a jogadora não consegue escolher pelo console; o mestre não
// escolhe pela jogadora. Prazo esgotado → morte comum. Prints de cada uma.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, arena, hitAlways, look, sleep, req } from './v5r_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const pm = [];
  const J = await joinAsPlayer(browser, base, room, 'Jogadora', pm);
  const uid = await ev(J.page, `return window.vtt.store.user.id;`);
  const S = await arena(page, {
    tokens: [
      { name: 'Heroi', kind: 'doll', at: [0, 0, 0], facing: 0, hp: 40, owner: uid },
      { name: 'Ko', kind: 'doll', at: [1.4, 0, 0], facing: Math.PI, hp: 4, hostile: true },
      { name: 'Morto', kind: 'doll', at: [-1.4, 0, 0], hp: 4, hostile: true },
      { name: 'Armado', kind: 'doll', at: [0, 0, 1.6], hp: 4, hostile: true },
      { name: 'Membro', kind: 'doll', at: [0, 0, -1.6], hp: 4, hostile: true },
      { name: 'Cabeca', kind: 'doll', at: [1.4, 0, 1.6], hp: 4, hostile: true },
      { name: 'Orc', kind: 'doll', at: [-4, 0, 3], hp: 30, hostile: true },
      { name: 'Aldeao', kind: 'doll', at: [-2.8, 0, 3], hp: 4 },
      { name: 'Lento', kind: 'image', at: [4, 0, -3], hp: 4, hostile: true },
    ],
  });
  const I = S.ids;
  await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(I.Heroi)}, 'tpl:espada'); await app.arms.equip(${JSON.stringify(I.Armado)}, 'tpl:espada'); await app.arms.equip(${JSON.stringify(I.Orc)}, 'tpl:espada');
    await app.socket.request('room.settings', { changes: { 'gore.glory': true, 'gore.gloryWho': 'all', 'gore.gloryCam': false, 'gore.gloryTimeout': 25 } }); return 1;`);
  // V8: o atacante é o jogador — Ação Livre ligada com o d20 de ataque fixo (acerta sempre); desligada, o golpe do jogador é bloqueado
  await hitAlways(page, J.page);
  await sleep(3000);
  const attack = (pg, a, t) => ev(pg, `window.vtt.arms.attackTarget(${JSON.stringify(a)}, ${JSON.stringify(t)}, { style: 'slash', formula: '20', visibleRoll: false }); return 1;`);
  const state = (pg, id) => ev(pg, `const st = window.vtt.store, e = st.entity(${JSON.stringify(id)}), bar = window.vtt.scenes.getBars(e)?.[0];
    return { hp: bar?.value ?? null, glory: e.glory?.phase || null, gm: !!e.glory?.gm, pose: e.pose || null, ko: !!e.ko, limbs: e.limbs || null, dead: window.vtt.scenes.isDead(e), yielded: !!e.yielded, weapon: e.equipped?.weaponId || null, anim: window.vtt.scenes.view(e.id)?.custom?.controller?.curAnim || null };`);
  const boxBtns = pg => pg.evaluate(() => [...document.querySelectorAll('.gk-choice button')].map(b => b.dataset.choice));
  await look(J.page, [0, 0, 0], { yaw: 0, dist: 5.5, height: 2.4, ty: 0.6, wait: 300 });
  await look(page, [0, 0, 0], { yaw: 25, dist: 5.5, height: 2.4, ty: 0.6, wait: 300 });

  // 1) nocautear (botão)
  await attack(J.page, I.Heroi, I.Ko);
  await sleep(2600);
  out.box = await boxBtns(J.page);
  out.gmBoxForPlayer = await page.evaluate(() => document.querySelectorAll('.gk-choice').length);
  out.koWaiting = await state(page, I.Ko);
  await J.page.screenshot({ path: `${outDir}/f-choice.png` });
  out.gmChoosesForPlayer = await req(page, 'gore.glory.choose', { targetId: I.Ko, choice: 'kill' });
  await J.page.click('.gk-choice button[data-choice=ko]');
  await sleep(1300); await page.screenshot({ path: `${outDir}/f-ko-mid.png` });
  await sleep(2200);
  out.ko = await state(page, I.Ko);

  // 2) matar (tecla 2)
  await attack(J.page, I.Heroi, I.Morto);
  await sleep(2600);
  await J.page.keyboard.press('2');
  await sleep(1500); await page.screenshot({ path: `${outDir}/f-kill-mid.png` });
  await sleep(3500);
  out.kill = await state(page, I.Morto);

  // 3) desarmar (tecla 3): arma no chão
  const sacks0 = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.primitive === 'pack:sack').length;`);
  await attack(J.page, I.Heroi, I.Armado);
  await sleep(2600);
  await J.page.keyboard.press('3');
  await sleep(3200);
  out.disarm = await state(page, I.Armado);
  out.sack = await ev(page, `const l = Object.values(window.vtt.store.scene.entities).filter(e => e.primitive === 'pack:sack'); const s = l[l.length - 1]; return { n: l.length - ${sacks0}, name: s?.name || null, item: s?.inventory?.items?.[0]?.data?.weaponId || null };`);
  await sleep(1500);
  out.disarmAnim = (await state(page, I.Armado)).anim;
  await look(page, [0, 0, 1.6], { yaw: 160, dist: 3.2, height: 1.2, ty: 0.6, wait: 1500 });
  await page.screenshot({ path: `${outDir}/f-disarm.png` });
  out.disarmAnims = [];
  for (let i = 0; i < 6; i++) { out.disarmAnims.push((await state(page, I.Armado)).anim); await sleep(600); }

  // 4) desmembrar (botão)
  await attack(J.page, I.Heroi, I.Membro);
  await sleep(2600);
  await J.page.click('.gk-choice button[data-choice=dismember]');
  await look(page, [0, 0, -1.6], { yaw: 30, dist: 4, height: 1.6, ty: 0.6, wait: 900 });
  await page.screenshot({ path: `${outDir}/f-dismember-mid.png` });
  await sleep(3200);
  out.dismember = await state(page, I.Membro);

  // 5) decapitar (tecla 5)
  await attack(J.page, I.Heroi, I.Cabeca);
  await sleep(2600);
  await J.page.keyboard.press('5');
  await look(page, [1.4, 0, 1.6], { yaw: 30, dist: 4, height: 1.6, ty: 0.8, wait: 1300 });
  await page.screenshot({ path: `${outDir}/f-decap-mid.png` });
  await sleep(3500);
  out.decap = await state(page, I.Cabeca);

  // 6) NPC (Orc) derruba o aldeão: a escolha é do mestre
  await attack(page, I.Orc, I.Aldeao);
  await sleep(2800);
  out.npcWaiting = await state(page, I.Aldeao);
  out.npcGmBox = await boxBtns(page);
  out.npcPlayerBox = await J.page.evaluate(() => document.querySelectorAll('.gk-choice').length);
  out.playerChoosesNpc = await req(J.page, 'gore.glory.choose', { targetId: I.Aldeao, choice: 'kill' });
  await page.screenshot({ path: `${outDir}/f-npc-gm.png` });
  await page.keyboard.press('1');
  await sleep(3200);
  out.npc = await state(page, I.Aldeao);

  // 7) prazo esgotado → morte comum
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { 'gore.gloryTimeout': 5 } }); return 1;`);
  await sleep(400);
  await attack(J.page, I.Heroi, I.Lento);
  await sleep(2500);
  out.slowWaiting = await state(page, I.Lento);
  await sleep(6500);
  out.slow = await state(page, I.Lento);
  await look(page, [0, 0, 0.5], { yaw: 0, dist: 6, height: 5, ty: 0, wait: 1500 });
  await page.screenshot({ path: `${outDir}/f-end.png` });
  await J.ctx.close();

  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.playerErrors = pm.filter(m => /pageerror/.test(m));
  const limbsOf = s => (s.limbs && typeof s.limbs === 'object' ? Object.keys(s.limbs).filter(k => s.limbs[k]) : typeof s.limbs === 'string' ? s.limbs.split(',').filter(Boolean) : []);
  out.checks = {
    box: out.box.join() === 'ko,kill,disarm,dismember,decap', waiting: out.koWaiting.glory === 'choose' && !out.koWaiting.dead, gmNoBox: out.gmBoxForPlayer === 0,
    gmCantChoose: !out.gmChoosesForPlayer.ok,
    ko: out.ko.ko && !out.ko.dead && out.ko.pose === 'lie' && !out.ko.glory,
    kill: out.kill.dead && out.kill.pose === 'dead' && limbsOf(out.kill).length === 0,
    disarm: out.disarm.yielded && !out.disarm.dead && out.disarm.hp === 1 && !out.disarm.weapon && out.sack.n === 1 && out.sack.item === 'tpl:espada',
    disarmAnim: out.disarmAnim === 'surrender' && out.disarmAnims.every(a => a === 'surrender'),
    dismember: out.dismember.ko && !out.dismember.dead && limbsOf(out.dismember).some(k => /arm|leg/.test(k)),
    decap: out.decap.dead && limbsOf(out.decap).includes('head'),
    npc: out.npcWaiting.gm && out.npcGmBox.length === 5 && out.npcPlayerBox === 0 && !out.playerChoosesNpc.ok && out.npc.ko && !out.npc.dead,
    timeout: out.slowWaiting.glory === 'choose' && out.slow.pose === 'dead',
    errors: !out.pageErrors.length && !out.playerErrors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
