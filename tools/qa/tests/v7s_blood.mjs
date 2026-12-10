// V7-S (item 44): sangue com física. Golpe de espada (corte para o lado) e tiro de pistola num alvo diante da parede.
//  - as gotas voam no sentido do golpe/projétil (média das velocidades na direção certa), esticadas, caem e quebram no
//    chão (coroa); nada de "explosão esférica" (vfx 'blood'); névoa escura;
//  - decalques: o +x do respingo/rastro aponta para o sentido do voo (antes saía espelhado), mancha alongada; respingo e
//    escorrido na parede atrás do alvo do tiro; o escorrido DESCE com o tempo (shader);
//  - nenhum programa de shader novo no 1º jato; pior quadro numa saraivada de 16 golpes.
// Prints: s-blood-mid.png, s-blood-mid2.png, s-blood-top.png, s-blood-wall.png, s-blood-wall-late.png, s-blood-shot.png
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep, decals } from './v5r_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const S = await arena(page, {
    tokens: [
      { name: 'Espadachim', kind: 'doll', at: [-2, 0, 0], facing: 0, hp: 30 },
      { name: 'Alvo', kind: 'doll', at: [-0.8, 0, 0], facing: Math.PI, hp: 900 },
      { name: 'Atirador', kind: 'doll', at: [2, 0, 1.5], facing: -Math.PI / 2, hp: 30 },
      { name: 'Alvo2', kind: 'doll', at: [2, 0, -3.6], facing: Math.PI / 2, hp: 900 },
    ],
  });
  const I = S.ids;
  // V8 2.1c: com a Ação Livre ligada o golpe do mestre rola d20 contra a CA e pode ERRAR (sem sangue, sem camada 'decals'); o teste
  // mede o sangue, não a pontaria — desliga a regra (GM acerta sempre) e religa no fim.
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { freeAction: false } }); await new Promise(r => setTimeout(r, 400)); return 1;`);
  await ev(page, `await window.vtt.arms.equip(${JSON.stringify(I.Espadachim)}, 'tpl:espada'); await window.vtt.arms.equip(${JSON.stringify(I.Atirador)}, 'tpl:pistola'); return 1;`);
  await sleep(3500);
  // K6 (como os outros testes de efeito): espera o aquecimento de shaders ASSENTAR antes de contar programas;
  // sem isso o 1º golpe ainda compilava shaders do aquecimento (3 a 12 programas novos, sorteio de quando o aquecimento termina)
  out.wait = await settleWarm(page);
  const progs = () => ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  // amostra as gotas no ar: quantas, direção média (XZ) e alongamento
  const sample = () => ev(page, `
    const L = window.vtt.blood._drops.list; let sx = 0, sz = 0, n = 0, air = 0;
    for (const d of L) { if (d.t < 0) continue; air++; const h = Math.hypot(d.v.x, d.v.z); if (h > 0.5) { sx += d.v.x / h; sz += d.v.z / h; n++; } }
    return { air, dir: n ? [+(sx / n).toFixed(2), +(sz / n).toFixed(2)] : null, mesh: window.vtt.blood._drops.mesh.count };`);
  let vfxBlood = 0;
  await ev(page, `const app = window.vtt; const o = app.vfx.spawn.bind(app.vfx); window.__qaVfx = []; app.vfx.spawn = (t, opts) => { window.__qaVfx.push(t); return o(t, opts); }; return 1;`);
  // ------------------------------------------------------------ golpe lateral
  await look(page, [-0.8, 0, 0], { yaw: 15, dist: 4.4, height: 1.1, wait: 1500 });
  const p0 = await progs();
  const d0 = (await decals(page)).n;
  await ev(page, `window.vtt.arms.attackTarget(${JSON.stringify(I.Espadachim)}, ${JSON.stringify(I.Alvo)}, { style: 'slash', formula: '3', visibleRoll: false, approach: false }); return 1;`, 30000);
  // o contato vem ~0,25 s depois; o jato chega pelo servidor
  let mid = null;
  // W4: mede a direção com >= 30 gotas no ar (com ~20 gotas, no 1º instante, a média ainda é ruído: −0,29; 150 ms depois −0,76)
  for (let i = 0; i < 14 && !(mid?.air >= 30); i++) { await sleep(60); mid = await sample(); }
  await page.screenshot({ path: `${outDir}/s-blood-mid.png` });
  await page.screenshot({ path: `${outDir}/s-blood-mid-zoom.png`, clip: { x: 380, y: 160, width: 520, height: 420 } });
  await sleep(150);
  out.slashAir2 = await sample();
  await page.screenshot({ path: `${outDir}/s-blood-mid2.png` });
  out.slashAir = mid;
  await sleep(2500);
  const a1 = await decals(page);
  const fresh = a1.list.slice(d0);
  // sentido do corte lateral (destro): atacante → alvo = +x, lâmina da direita para a esquerda → sangue para −z
  out.slashDecals = { n: fresh.length, floorZ: fresh.filter(d => !(d[5] & 1)).map(d => +d[2].toFixed(2)) };
  // +x da instância (mundo) de um rastro/respingo no chão × sentido gravado
  out.orient = await ev(page, `
    const app = window.vtt, THREE = await import('three');
    let lay = null; for (const v of app.scenes.views.values()) if (v.e?.kind === 'decals') lay = v;
    const L = lay.entries, m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    const res = [];
    for (let i = ${d0}; i < L.length; i++) {
      const d = L[i]; if (!d || (d[8] & 1) || (d[5] !== 0 && d[5] !== 8)) continue;
      lay.mesh.getMatrixAt(i, m); m.decompose(p, q, s);
      const x = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      res.push(+(x.x * Math.cos(d[4]) + x.z * Math.sin(d[4])).toFixed(2));
    }
    return res;`);
  await look(page, [-0.6, 0, -1.6], { yaw: 0, dist: 0.01, height: 6.5, ty: 0, wait: 1500 });
  await page.screenshot({ path: `${outDir}/s-blood-top.png` });
  out.progNewSlash = (await progs()) - p0;

  // ------------------------------------------------------------ tiro: saída atrás do alvo, parede N (z = −5)
  await look(page, [2, 0, -3.4], { yaw: 25, dist: 4.5, height: 1.0, wait: 1200 });
  const d1 = (await decals(page)).n;
  await ev(page, `const app = window.vtt; const t = app.scenes.view(${JSON.stringify(I.Alvo2)}); const THREE = await import('three');
    const aim = t.displayPos.clone().add(new THREE.Vector3(0, 1.3, 0)); app.arms.ignoreGate = true;
    const { fireShot } = await import('/js/engine/actionMode.js');
    fireShot(app, ${JSON.stringify(I.Atirador)}, aim, { formula: '3', visibleRoll: false }); return 1;`, 30000);
  let shot = null;
  for (let i = 0; i < 14 && !(shot?.air > 10); i++) { await sleep(60); shot = await sample(); }
  // o tiro pode errar (precisão): garante um acerto vindo do atirador
  if (!(shot?.air > 10)) {
    out.shotMissed = true;
    await ev(page, `const app = window.vtt, a = app.scenes.view(${JSON.stringify(I.Atirador)}).displayPos, t = app.scenes.view(${JSON.stringify(I.Alvo2)}).displayPos; app.blood.hit(${JSON.stringify(I.Alvo2)}, { from: [a.x, 1, a.z], point: [t.x, t.y + 1.3, t.z], type: 'perfurante', amount: 1.4 }); return 1;`);
    for (let i = 0; i < 14 && !(shot?.air > 10); i++) { await sleep(60); shot = await sample(); }
  }
  out.shotAir = shot;
  await page.screenshot({ path: `${outDir}/s-blood-shot.png` });
  await sleep(2500);
  const a2 = await decals(page);
  const f2 = a2.list.slice(d1);
  out.shotDecals = { n: f2.length, wall: f2.filter(d => d[5] & 1).map(d => [+d[2].toFixed(2), d[4]]) };
  await look(page, [2, 1.2, -4.9], { yaw: 0, dist: 2.2, height: 0.2, ty: 0, wait: 1200 });
  await page.screenshot({ path: `${outDir}/s-blood-wall.png` });
  await sleep(16000);
  await page.screenshot({ path: `${outDir}/s-blood-wall-late.png` });

  // ------------------------------------------------------------ saraivada: 16 golpes seguidos (pior quadro, programas)
  const p1 = await progs();
  out.burst = await ev(page, `
    const app = window.vtt; let worst = 0, last = performance.now(), run = true, frames = 0;
    const loop = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; frames++; if (run) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    for (let i = 0; i < 16; i++) { app.blood.hit(${JSON.stringify(I.Alvo)}, { from: [-2, 1, 0], type: i % 2 ? 'perfurante' : 'cortante', amount: 1.2, style: i % 2 ? 'thrust' : 'slash' }); await new Promise(r => setTimeout(r, 180)); }
    await new Promise(r => setTimeout(r, 1500)); run = false;
    return { worst: Math.round(worst), frames, drops: app.blood._drops.list.length };`, 60000);
  out.progNewBurst = (await progs()) - p1;
  out.vfx = await ev(page, `const v = window.__qaVfx || []; return { blood: v.filter(t => t === 'blood' || t === 'blood-burst').length, list: [...new Set(v)] };`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  const dot = (a, b) => a && b ? a[0] * b[0] + a[1] * b[1] : -1;
  out.checks = {
    slashDrops: (out.slashAir?.air || 0) > 10 && dot(out.slashAir.dir, [0, -1]) > 0.3,
    slashFloorSide: out.slashDecals.floorZ.filter(z => z < -0.3).length >= Math.max(2, out.slashDecals.floorZ.length * 0.5),
    decalOrient: out.orient.length > 0 && out.orient.filter(x => x > 0.8).length >= out.orient.length * 0.9,
    shotDrops: (out.shotAir?.air || 0) > 10 && dot(out.shotAir.dir, [0, -1]) > 0.4,
    shotWall: out.shotDecals.wall.some(w => w[0] < -4.7),
    noNewPrograms: out.progNewSlash === 0 && out.progNewBurst === 0,
    burstFrame: out.burst.worst < 250,
    noErrors: !out.errors.length,
  };
  void vfxBlood;
  await ev(page, `await window.vtt.socket.request('room.settings', { changes: { freeAction: true } }); return 1;`);
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
