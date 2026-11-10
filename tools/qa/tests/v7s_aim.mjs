// V7-S (item 1): lanterna NA MÃO + câmera de mira (Y) + jogo de cintura + mira vista pelos outros.
//  A) noite, tokens com lanterna (boneco, imagem comum, boneco com pistola, boneco com fuzil): a luz sai da lanterna 3D na
//     mão (≤ 0,3 m da mão pintada/da borda da silhueta), na altura das mãos (não da cabeça); com fuzil, presa no cano.
//  B) 3ª pessoa + Y (de verdade: clique, tecla, mouse): câmera sobre o ombro, retícula; mover o mouse gira o corpo e a
//     lanterna aponta para o ponto da retícula (para cima/baixo também); andar de lado (D) e para trás (S) mantém o corpo
//     na mira (pernas giram, passada ao contrário); botão esquerdo com pistola atira pela retícula (munição cai).
//  C) jogadora vê a mira do mestre: facing e direção do facho iguais (≤ 12°), código de mira no boneco.
//  D) sentado: Y só gira a câmera (sem mira); fora da mira a cabeça/tronco acompanham o olhar (código 'l').
// Prints: s-aim-hands.png, s-aim-tp.png, s-aim-up.png, s-aim-strafe.png, s-aim-player.png, s-aim-pistol.png
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const S = await arena(page, {
    tokens: [
      { name: 'Lanterna', kind: 'doll', at: [0, 0, 0], facing: -Math.PI / 2, hp: 30 },
      { name: 'Imagem', kind: 'image', at: [-3, 0, 2], facing: Math.PI / 2, hp: 30 },
      { name: 'Pistoleiro', kind: 'doll', at: [3, 0, 2], facing: Math.PI / 2, hp: 30 },
      { name: 'Fuzil', kind: 'doll', at: [3.5, 0, -1.5], facing: Math.PI / 2, hp: 30 },
      { name: 'Alvo', kind: 'doll', at: [0, 0, -4], facing: Math.PI / 2, hp: 300 },
    ],
  });
  const I = S.ids;
  await ev(page, `
    const app = window.vtt, st = app.store;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 22.5, 'environment.timeSpeed': 0 });
    const g = { on: true, onAt: Date.now(), battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' };
    for (const id of ${JSON.stringify([I.Lanterna, I.Imagem, I.Pistoleiro, I.Fuzil])}) await st.updateEntity(id, { gear: { flashlight: g } });
    await app.arms.equip(${JSON.stringify(I.Pistoleiro)}, 'tpl:pistola');
    await app.arms.equip(${JSON.stringify(I.Fuzil)}, 'tpl:fuzil');
    return 1;`);
  await sleep(4500);
  // ------------------------------------------------------------ A) de onde sai a luz
  const measure = async (c = page) => ev(c, `
    const app = window.vtt, THREE = await import('three');
    const { handAnchor } = await import('/js/engine/handAnchor.js');
    const res = {};
    app.engine.scene.updateMatrixWorld();
    for (const [k, id] of Object.entries(${JSON.stringify({ Lanterna: I.Lanterna, Imagem: I.Imagem, Pistoleiro: I.Pistoleiro, Fuzil: I.Fuzil })})) {
      const v = app.scenes.view(id);
      let L = null, O = null;
      app.engine.scene.traverse(o => { if (o.isSpotLight && o.name === 'lanterna:' + id) L = o; });
      if (!L) { res[k] = null; continue; }
      const sz = v.e.size[1], bodyH = v.custom ? sz / 1.25 : sz;
      const it = app.arms.attachments.get(id);
      let hand = null;
      for (const hnd of ['R', 'L']) for (const side of [1, -1]) { const A = handAnchor(v, side, null, hnd); if (A) { const w = A.pos.clone().applyMatrix4(v.anim.matrixWorld); const d = w.distanceTo(L.position); if (!hand || d < hand.d) hand = { d: +d.toFixed(3), hnd }; } }
      const muzzle = it?.holder ? app.arms.attachments.muzzleWorld(id) : null;
      const dir = L.target.position.clone().sub(L.position).normalize();
      const objs = []; app.engine.scene.getObjectByName('vtt-item-flashlights')?.children.forEach(o => { if (o.visible && o.position.distanceTo(L.position) < 0.5) objs.push(1); });
      res[k] = { yRel: +((L.position.y - v.displayPos.y) / bodyH).toFixed(2), hand, muzzle: muzzle ? +muzzle.distanceTo(L.position).toFixed(2) : null, obj: objs.length, dir: dir.toArray().map(n => +n.toFixed(2)), facing: +(v.e.facing || 0).toFixed(3) };
    }
    return res;`);
  await look(page, [1, 0, 0.5], { yaw: 200, dist: 4.5, height: 1.0, wait: 2500 });
  out.hands = await measure();
  await page.screenshot({ path: `${outDir}/s-aim-hands.png` });
  await look(page, [0, 0, 0], { yaw: 60, dist: 2.6, height: 0.6, wait: 2000 });
  await page.screenshot({ path: `${outDir}/s-aim-hand-close.png` });

  // ------------------------------------------------------------ B) câmera de mira com entrada real
  await ev(page, `const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view(${JSON.stringify(I.Lanterna)}) }); await new Promise(r => setTimeout(r, 900)); return 1;`);
  const box = await page.evaluate(() => { const r = document.querySelector('.scene-canvas')?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : { x: 600, y: 400 }; });
  await page.mouse.move(box.x, box.y);
  await page.mouse.click(box.x, box.y);
  await sleep(300);
  const st0 = `(() => { const app = window.vtt, v = app.scenes.view(${JSON.stringify(I.Lanterna)}), s = app.aim?.stateOf(v.e.id); return { active: app.aim?.active, engaged: app.aim?.engaged, locked: !!document.pointerLockElement, aimCam: +app.cameras.aimCam.toFixed(2), yaw: +app.cameras.followYaw.toFixed(3), pitch: +app.cameras.followPitch.toFixed(3), facing: +(v.e.facing || 0).toFixed(3), m: s?.m ?? null, sYaw: s ? +s.yaw.toFixed(3) : null, sPitch: s ? +s.pitch.toFixed(3) : null, legs: s ? +s.legs.toFixed(2) : null, back: !!s?.back, code: v.custom?.controller?._hf?.aim || '', pos: v.displayPos.toArray().map(n => +n.toFixed(2)), ret: document.querySelector('.aim-reticle')?.style.display }; })()`;
  out.before = await ev(page, `return ${st0};`);
  await page.keyboard.press('KeyY');
  await sleep(900);
  out.on = await ev(page, `return ${st0};`);
  await page.screenshot({ path: `${outDir}/s-aim-tp.png` });
  // gira para a direita (mouse) → corpo e facho acompanham
  for (let i = 1; i <= 12; i++) { await page.mouse.move(box.x + i * 14, box.y); await sleep(25); }
  await sleep(700);
  out.turned = await ev(page, `return ${st0};`);
  out.turnedLight = (await measure()).Lanterna;
  // olha para cima
  for (let i = 1; i <= 10; i++) { await page.mouse.move(box.x + 168, box.y - i * 16); await sleep(25); }
  await sleep(900);
  out.up = await ev(page, `return ${st0};`);
  out.upLight = (await measure()).Lanterna;
  await page.screenshot({ path: `${outDir}/s-aim-up.png` });
  for (let i = 1; i <= 10; i++) { await page.mouse.move(box.x + 168, box.y - 160 + i * 22); await sleep(25); }
  await sleep(700);
  out.down = await ev(page, `return ${st0};`);
  // anda de lado (D) e para trás (S): o corpo continua na mira
  const f0 = (await ev(page, `return ${st0};`)).facing;
  await page.keyboard.down('KeyD'); await sleep(900);
  out.strafe = await ev(page, `return ${st0};`);
  await page.screenshot({ path: `${outDir}/s-aim-strafe.png` });
  await page.keyboard.up('KeyD'); await sleep(300);
  await page.keyboard.down('KeyS'); await sleep(800);
  out.backward = await ev(page, `return ${st0};`);
  await page.keyboard.up('KeyS'); await sleep(500);
  out.strafeFacingDelta = Math.abs(out.strafe.facing - f0);

  // ------------------------------------------------------------ C) a jogadora vê a mira do mestre
  const P = await joinAsPlayer(browser, base, room, 'Jogadora S', msgs);
  await sleep(2000);
  await ev(page, `const st = window.vtt.store; const u = Object.values(st.state.users).find(x => x.name === 'Jogadora S'); if (u) await st.updateEntity(${JSON.stringify(I.Imagem)}, { ownerIds: [u.id] }); return !!u;`);
  await sleep(2500);
  for (let i = 1; i <= 6; i++) { await page.mouse.move(box.x + 168 - i * 20, box.y + 40); await sleep(30); }
  await sleep(1500);
  const gm = await ev(page, `return ${st0};`);
  const gmL = (await measure()).Lanterna;
  const pl = await ev(P.page, `const app = window.vtt, v = app.scenes.view(${JSON.stringify(I.Lanterna)}), s = app.aim?.stateOf(v.e.id); return { m: s?.m ?? null, facing: +(v.e.facing || 0).toFixed(3), code: v.custom?.controller?._hf?.aim || '' };`);
  const plL = (await measure(P.page)).Lanterna;
  const ang = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180 / Math.PI;
  out.remote = { gm: { facing: gm.facing, dir: gmL?.dir }, player: { ...pl, dir: plL?.dir }, dirDeg: gmL && plL ? +ang(gmL.dir, plL.dir).toFixed(1) : null, facingDiff: +Math.abs(Math.atan2(Math.sin(gm.facing - pl.facing), Math.cos(gm.facing - pl.facing))).toFixed(3) };
  await ev(P.page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(4, 3, 3); app.cameras.controls.target.set(0, 1, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 1500)); return 1;`);
  await P.page.screenshot({ path: `${outDir}/s-aim-player.png` });

  // ------------------------------------------------------------ pistola: botão esquerdo atira pela retícula
  await page.keyboard.press('Escape'); await sleep(400);
  out.esc = await ev(page, `return { active: window.vtt.aim.active, locked: !!document.pointerLockElement, aimCam: window.vtt.cameras.aimCamOn };`);
  await ev(page, `const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view(${JSON.stringify(I.Pistoleiro)}) }); await new Promise(r => setTimeout(r, 900)); return 1;`);
  await page.mouse.click(box.x, box.y); await sleep(300);
  await page.keyboard.press('KeyY'); await sleep(900);
  const ammo0 = await ev(page, `return window.vtt.store.entity(${JSON.stringify(I.Pistoleiro)}).equipped?.ammo ?? null;`);
  await page.mouse.down({ button: 'left' }); await sleep(120); await page.mouse.up({ button: 'left' });
  await sleep(1200);
  const ammo1 = await ev(page, `return window.vtt.store.entity(${JSON.stringify(I.Pistoleiro)}).equipped?.ammo ?? null;`);
  out.pistol = { ammo0, ammo1, code: await ev(page, `return window.vtt.scenes.view(${JSON.stringify(I.Pistoleiro)}).custom?.controller?._hf?.aim || '';`), light: (await measure()).Pistoleiro };
  await page.screenshot({ path: `${outDir}/s-aim-pistol.png` });
  await page.keyboard.press('Escape'); await sleep(400);

  // ------------------------------------------------------------ D) sentado: só gira a câmera · fora da mira: olhar
  await ev(page, `const app = window.vtt; await app.store.updateEntity(${JSON.stringify(I.Lanterna)}, { pose: 'sit' }); app.cameras.setMode('follow', { view: app.scenes.view(${JSON.stringify(I.Lanterna)}) }); await new Promise(r => setTimeout(r, 900)); return 1;`);
  await page.mouse.click(box.x, box.y); await sleep(300);
  await page.keyboard.press('KeyY'); await sleep(700);
  out.sitting = await ev(page, `return { engaged: window.vtt.aim.engaged, mouseLook: window.vtt.cameras.mouseLook, aimCam: window.vtt.cameras.aimCamOn };`);
  await page.keyboard.press('Escape'); await sleep(300);
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(I.Lanterna)}, { pose: null }); return 1;`);
  await sleep(800);
  await ev(page, `const c = window.vtt.cameras; c.followYaw += 0.8; return 1;`); // câmera girada sem mirar → olhar
  await sleep(1200);
  out.look = await ev(page, `return ${st0};`);

  out.errors = msgs.filter(m => /pageerror|\[error\]|\[P pageerror\]|\[P error\]/i.test(m)).slice(0, 12);
  const H = out.hands;
  const handOk = k => H[k] && H[k].yRel > 0.25 && H[k].yRel < 0.85 && (H[k].hand?.d ?? 9) < 0.35 && H[k].obj >= 1;
  out.checks = {
    handsDoll: handOk('Lanterna'), handsImage: handOk('Imagem'), handsPistol: handOk('Pistoleiro'),
    rifleMuzzle: !!H.Fuzil && (H.Fuzil.muzzle ?? 9) < 0.4,
    aimOn: !!(out.on.active && out.on.engaged && out.on.locked && out.on.m === 2 && out.on.ret === ''),
    turnFollows: Math.abs(out.turned.facing - out.turned.sYaw) < 0.08 && Math.abs(out.turned.facing - out.on.facing) > 0.3,
    pitchUp: out.up.sPitch > 0.2 && (out.upLight?.dir?.[1] ?? 0) > 0.15 && /^A.[e-g]/.test(out.up.code),
    pitchDown: out.down.sPitch < out.up.sPitch - 0.2,
    strafe: out.strafeFacingDelta < 0.12 && Math.abs(out.strafe.legs) > 0.3 && Math.hypot(out.strafe.pos[0] - out.down.pos[0], out.strafe.pos[2] - out.down.pos[2]) > 0.8,
    backward: !!out.backward.back,
    remote: out.remote.player.m === 2 && out.remote.facingDiff < 0.21 && (out.remote.dirDeg ?? 99) < 12 && !!out.remote.player.code,
    esc: !out.esc.active && !out.esc.locked,
    pistolShot: out.pistol.ammo0 != null && out.pistol.ammo1 === out.pistol.ammo0 - 1 && /B/.test(out.pistol.code),
    sitting: !out.sitting.engaged && out.sitting.mouseLook,
    look: out.look.m === 1 && /l$/.test(out.look.code),
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  await P.ctx.close();
  return out;
};
