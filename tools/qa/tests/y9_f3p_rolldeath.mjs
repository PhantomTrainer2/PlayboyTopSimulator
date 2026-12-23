// V9 (F3P-6a) — morrer no meio do rolamento: o corpo fica onde parou, nos dois clientes. Mestre + Jogadora.
// Ladeira determinística: piso ('floor') de 8 × 20 m inclinado ~22° (sobe para +z). Acima de ~24° o ragdoll da morte desliza
// metros depois de o rolamento parar (V5 83, de propósito), e a medida deixaria de falar do rolamento.
//   A) a jogadora rola o próprio personagem e o mestre o mata no meio (≈ 3,8 s);
//   B) o mestre rola um NPC e o mata no meio (ramo do mestre em actions/roll.js).
// Matar = "Morrer" do jogo (actions.kill: condição de morte + queda + pose). Só zerar o PV de um personagem de jogador não o
// torna morto no cliente (o rolamento segue até o fim e o climb.fall grava): essa variante roda com PV=1.
// Aceite: 4 s (e 6 s e 12 s) depois, servidor, tela do mestre e tela da jogadora a ≤ 1 m (no plano) de onde o rolamento parou.
// Antes de medir: o corpo tem de ter rolado ≥ 8,5 m da posição gravada, senão o teste não prova nada — com menos de 8 m o
// ragdoll de quem matou (gore.ragdoll, limite 8 m / 4 m de altura) já levava o corpo para perto de onde parou.
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, watch, takeWatch, T } from './y9_f2b_lib.mjs';
import { look } from './x5_a2_lib.mjs';

export default async ({ page, browser, outDir, base, msgs }) => {
  const out = {};
  const roomId = await joinAsGM(page, base);
  await useDnd(page);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pid = await ev(page, `return Object.values(window.vtt.store.state.users).find(u => u.name === 'Jogadora').id;`);
  out.ramp = await ev(page, `
    const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js');
    const ang = 0.39;
    await st.createEntities([createEntity('prop', { name: 'Ladeira', primitive: 'floor', params: { w: 8, d: 20, thickness: 0.3, material: 'dirt' }, position: [0, 20 / 2 * Math.sin(ang), 0], rotation: [-ang, 0, 0], collider: 'none' })]);
    for (let i = 0; i < 60 && !(app.scenes.surfaceHeightAt(0, 6, 14) > 1); i++) await new Promise(r => setTimeout(r, 250));
    return { deg: +(ang * 180 / Math.PI).toFixed(1), ys: [-6, 0, 6].map(z => +app.scenes.surfaceHeightAt(0, z, 12).toFixed(3)) };`);
  const yAt = (x, z) => ev(page, `return +window.vtt.scenes.surfaceHeightAt(${x}, ${z}, 14).toFixed(3);`);
  const Hero = await mkChar(page, { name: 'Rolante', pos: [-1.5, await yAt(-1.5, 6), 6], owner: pid, hp: 30 });
  const Npc = await mkChar(page, { name: 'Capanga', pos: [2, await yAt(2, 6), 6], hp: 30 });
  await sleep(2000);

  const flat = (a, b) => +Math.hypot(a[0] - b[0], a[2] - b[2]).toFixed(3);
  const where = (pg, id) => ev(pg, `const v = window.vtt.scenes.view(${JSON.stringify(id)}); return v.displayPos.toArray().map(n => +n.toFixed(3));`);
  const srvOf = id => ev(page, `const e = window.vtt.store.entity(${JSON.stringify(id)}); return { p: e.position.map(n => +(+n).toFixed(3)), pose: e.pose || null };`);

  async function scene(who, C, pg) {
    const id = C.id, J = JSON.stringify(id);
    for (let i = 0; i < 40 && !(await ev(pg, `return !!window.vtt.scenes.view(${J});`)); i++) await sleep(250);
    await ev(pg, `const app = window.vtt; app.cameras.setMode('follow', { view: app.scenes.view(${J}) }); await new Promise(r => setTimeout(r, 800)); return true;`);
    await watch(pg, id);
    const start = (await srvOf(id)).p;
    const started = await ev(pg, `const app = window.vtt, v = app.scenes.view(${J});
      return window.__B.hooks.rollCheck(v, { flipFail: true, at: v.displayPos.toArray() });`);
    await sleep(3800);
    // PV=1: só zera o PV (o texto do plano); o personagem da jogadora segue rolando e o fim é o do rolamento
    await ev(page, process.env.PV === '1' ? `await window.vtt.applyDamage(${J}, 9999); return true;` : `await window.vtt.actions.kill(${J}, { ask: false }); return true;`);
    await sleep(4000);
    const at4 = { srv: await srvOf(id), gm: await where(page, id), pl: await where(P.page, id) };
    await sleep(2000);
    const at6 = { srv: await srvOf(id), gm: await where(page, id), pl: await where(P.page, id) };
    await sleep(6000); // o ragdoll já largou a vista: vale o que o servidor gravou
    const at12 = { srv: await srvOf(id), gm: await where(page, id), pl: await where(P.page, id) };
    const w = await takeWatch(pg);
    const rolled = w.filter(s => s.s === 1), last = rolled[rolled.length - 1];
    const stop = last ? [last.x, last.y, last.z] : null;
    const dist = m => stop && { srv: flat(m.srv.p, stop), gm: flat(m.gm, stop), pl: flat(m.pl, stop) };
    return { who, started, start, stop, rolled: stop && flat(stop, start), at4, at6, at12, d4: dist(at4), d6: dist(at6), d12: dist(at12) };
  }

  out.A = await scene('jogadora', Hero, P.page);
  out.B = await scene('mestre', Npc, page);
  const near = d => !!d && d.srv <= 1 && d.gm <= 1 && d.pl <= 1;
  await look(page, out.A.stop || out.A.start, { yaw: 90, dist: 9, height: 5 });
  // marca onde o rolamento parou (só para o print)
  if (out.A.stop) await ev(page, `const { createEntity } = await import('/js/shared/entities.js');
    await window.vtt.store.createEntities([createEntity('prop', { name: 'Marca', primitive: 'cylinder', params: { radius: 0.06, height: 2.2 }, position: ${JSON.stringify(out.A.stop)}, collider: 'none', color: '#ff2222' })]);
    await new Promise(r => setTimeout(r, 1200)); return true;`);
  await page.screenshot({ path: `${outDir}/f3p-rolldeath.png` });

  out.checks = {
    A_rolou: out.A.started === true && out.A.rolled >= 8.5,
    A_fica_4s: near(out.A.d4),
    A_fica_6s: near(out.A.d6),
    A_fica_12s: near(out.A.d12),
    B_rolou: out.B.started === true && out.B.rolled >= 8.5,
    B_fica_4s: near(out.B.d4),
    B_fica_6s: near(out.B.d6),
    B_fica_12s: near(out.B.d12),
  };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.verdict = Object.fromEntries(Object.entries(out.checks).map(([k, v]) => [k, T(v)]));
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.some(m => /pageerror/i.test(m));
  return out;
};
