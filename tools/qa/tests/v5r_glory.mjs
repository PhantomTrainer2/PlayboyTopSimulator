// V5-R (117): GLORY KILL / Poupar / Desmaiar. A jogadora (Herói com espada) zera o PV de alvos: o alvo NÃO cai e ela
// escolhe — glory kill num goblin pequeno e num ogro grande (coreografia por tamanho, membros arrancados pelo servidor),
// poupar (1 PV, foge), desmaiar (cai sem sangue, ko). Prazo esgotado → morte comum. O mestre vê tudo igual; jogadora não
// grava glory/ko na mão. Prints: r-glory-choice.png, r-glory-small-player.png, r-glory-small-gm.png, r-glory-large.png, r-glory-end.png
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, arena, hitAlways, look, sleep, req, decals } from './v5r_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const pm = [];
  const J = await joinAsPlayer(browser, base, room, 'Jogadora', pm);
  const uid = await ev(J.page, `return window.vtt.store.user.id;`);
  const S = await arena(page, {
    tokens: [
      { name: 'Heroi', kind: 'doll', at: [0, 0, 0], facing: 0, hp: 40, owner: uid },
      { name: 'Goblin', kind: 'image', at: [1.6, 0, 0], facing: Math.PI, hp: 4, hostile: true, size: [0.6, 1.0] },
      { name: 'Ogro', kind: 'doll', at: [-2.4, 0, -2.2], facing: 0, hp: 4, hostile: true, size: [1.9, 3.3] },
      { name: 'Bandido', kind: 'doll', at: [0, 0, 2.2], hp: 4, hostile: true },
      { name: 'Guarda', kind: 'doll', at: [-2, 0, 2.2], hp: 4, hostile: true },
      { name: 'Lento', kind: 'image', at: [2.5, 0, 2.6], hp: 4, hostile: true },
    ],
  });
  const I = S.ids;
  await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(I.Heroi)}, 'tpl:espada');
    await app.socket.request('room.settings', { changes: { 'gore.glory': true, 'gore.gloryWho': 'players', 'gore.gloryCam': true, 'gore.gloryTimeout': 20 } }); return 1;`);
  // V8: o atacante é o jogador — Ação Livre ligada com o d20 de ataque fixo (acerta sempre); desligada, o golpe do jogador é bloqueado
  await hitAlways(page, J.page);
  await sleep(3500);
  const attack = (t) => ev(J.page, `window.vtt.arms.attackTarget(${JSON.stringify(I.Heroi)}, ${JSON.stringify(t)}, { style: 'slash', formula: '20', visibleRoll: false }); return 1;`);
  const state = (pg, id) => ev(pg, `const st = window.vtt.store, e = st.entity(${JSON.stringify(id)}), bar = window.vtt.scenes.getBars(e)?.[0];
    return { hp: bar?.value ?? null, glory: e.glory?.phase || null, pose: e.pose || null, ko: !!e.ko, limbs: e.limbs || null, dead: window.vtt.scenes.isDead(e), pos: e.position.map(n => +n.toFixed(2)) };`);

  // 1) goblin pequeno: escolha aparece, alvo de pé
  await look(J.page, [0.8, 0, 0], { yaw: 0, dist: 4.2, height: 1.3, ty: 0.6, wait: 200 });
  await attack(I.Goblin);
  await sleep(2600);
  out.choiceBox = await J.page.evaluate(() => [...document.querySelectorAll('.gk-choice button')].map(b => b.dataset.choice));
  out.goblinWaiting = await state(J.page, I.Goblin);
  out.goblinWaitingGM = await state(page, I.Goblin);
  out.gmNoBox = await page.evaluate(() => document.querySelectorAll('.gk-choice').length);
  await J.page.screenshot({ path: `${outDir}/r-glory-choice.png` });
  // não-escolhedor (mestre pela jogadora? não): jogadora tentando gravar glory/ko direto → recusado
  out.playerSetKo = await req(J.page, 'entity.update', { id: I.Goblin, changes: { ko: true } });
  await look(page, [0.8, 0, 0], { yaw: 25, dist: 4, height: 1.6, ty: 0.6, wait: 200 });
  await J.page.click('.gk-choice button[data-choice=decap]'); // V6 (15): finalizações — decapitar (antes: GLORY KILL)
  await sleep(1150);
  await J.page.screenshot({ path: `${outDir}/r-glory-small-player.png` });
  await page.screenshot({ path: `${outDir}/r-glory-small-gm.png` });
  await sleep(3500);
  out.goblin = await state(page, I.Goblin);
  out.goblinPlayer = await state(J.page, I.Goblin);

  // 2) ogro grande
  await sleep(1500);
  await look(page, [-2, 0, -1.8], { yaw: 30, dist: 4.4, height: 2.2, ty: 1.2, wait: 200 });
  await attack(I.Ogro);
  await sleep(3200);
  out.ogreWaiting = await state(page, I.Ogro);
  await ev(J.page, `return await window.vtt.glory.choose(${JSON.stringify(I.Ogro)}, 'glory');`);
  // altura do atacante no salto (variante "tendões": salta até a cabeça do ogro) — amostrada no mestre
  out.leapMaxY = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(I.Heroi)}); let m = 0; for (let i = 0; i < 40; i++) { m = Math.max(m, v.root.position.y - (window.vtt.store.entity(${JSON.stringify(I.Heroi)}).position[1] || 0)); await new Promise(r => setTimeout(r, 90)); } return +m.toFixed(2);`);
  await sleep(100);
  await page.screenshot({ path: `${outDir}/r-glory-large.png` });
  await sleep(3000);
  out.ogre = await state(page, I.Ogro);

  // 3) poupar: 1 PV e foge
  await sleep(1200);
  const b0 = await state(page, I.Bandido);
  await attack(I.Bandido);
  await sleep(3000);
  out.banditBox = await J.page.evaluate(() => document.querySelectorAll('.gk-choice').length);
  await ev(J.page, `return await window.vtt.glory.choose(${JSON.stringify(I.Bandido)}, 'spare');`).catch(() => { }); // V6: 'Poupar' saiu da tela, segue na API
  await sleep(4000);
  out.bandit = await state(page, I.Bandido);
  out.banditFled = +Math.hypot(out.bandit.pos[0] - b0.pos[0], out.bandit.pos[2] - b0.pos[2]).toFixed(2);

  // 4) desmaiar (tecla 3): cai sem sangue
  await sleep(800);
  const dk = (await decals(page)).n;
  await attack(I.Guarda);
  await sleep(3000);
  const dk1 = (await decals(page)).n;
  await J.page.keyboard.press('1'); // V6 (15): 1 = 🥊 Nocautear (antes 3 = Desmaiar)
  await sleep(3500);
  out.guard = await state(page, I.Guarda);
  out.guardAnim = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(I.Guarda)}); return v.custom?.controller?.curAnim || null;`);
  out.guardBloodAfterChoice = (await decals(page)).n - dk1;
  void dk;

  // 5) prazo esgotado → morte comum
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { 'gore.gloryTimeout': 5 } }); return 1;`);
  await sleep(500);
  await attack(I.Lento);
  await sleep(2800);
  out.slowWaiting = await state(page, I.Lento);
  await sleep(6500);
  out.slow = await state(page, I.Lento);
  await look(page, [0, 0, 0.5], { yaw: 0, dist: 4.5, height: 4, ty: 0, wait: 1500 });
  await page.screenshot({ path: `${outDir}/r-glory-end.png` });
  await J.ctx.close();
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.playerErrors = pm.filter(m => /pageerror/.test(m));
  out.pass = out.choiceBox.join() === 'ko,kill,disarm,dismember,decap' && out.goblinWaiting.glory === 'choose' && !out.goblinWaiting.dead && !out.goblinWaitingGM.dead && out.goblinWaiting.hp <= 0 && out.gmNoBox === 0
    && !out.playerSetKo.ok
    && out.goblin.dead && out.goblin.pose === 'dead' && !out.goblin.glory && (out.goblin.limbs?.head || out.goblin.limbs?.armL) && out.goblinPlayer.dead
    && out.ogreWaiting.glory === 'choose' && out.ogre.dead && out.leapMaxY > 0.8 && Object.keys(out.ogre.limbs || {}).length >= 1
    && out.bandit.hp === 1 && !out.bandit.dead && !out.bandit.glory && out.banditFled > 2
    && out.guard.ko && out.guard.pose === 'lie' && out.guard.hp === 0 && !out.guard.dead && out.guardBloodAfterChoice === 0
    && out.slowWaiting.glory === 'choose' && out.slow.pose === 'dead' && !out.slow.glory
    && !out.pageErrors.length && !out.playerErrors.length;
  return out;
};
