// V5-R (83): corpo que morre numa rampa desliza rampa abaixo (física simples, gravidade + atrito), deixa rastro de
// sangue, para no chão e a poça cresce (decalques com atraso) e escorre; num chão plano só escorrega um pouco. A jogadora
// vê o corpo no mesmo lugar (posição gravada pelo servidor). Prints: r-rag-ramp-1.png (deslizando), r-rag-ramp-2.png
// (parado, poça), r-rag-ramp-3.png (poça maior, 8 s depois)
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, arena, look, sleep, decals } from './v5r_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const room = await joinAsGM(page, base);
  const pm = [];
  const J = await joinAsPlayer(browser, base, room, 'Jogadora', pm);
  const S = await arena(page, {
    ramp: { at: [-3, 0.95, 0], angle: 0.5, len: 4.4 },
    tokens: [{ name: 'Rampa', kind: 'doll', at: [-1.6, 0, 0], facing: 0, hp: 5 }, { name: 'Plano', kind: 'image', at: [3, 0, 2], facing: 0, hp: 5 }],
  });
  const I = S.ids;
  await sleep(4500); // rampa pré-aquecida e anexada
  // põe o token em cima da rampa
  out.start = await ev(page, `const app = window.vtt, st = app.store; const y = app.scenes.surfaceHeightAt(-1.6, 0, 4);
    await st.updateEntity(${JSON.stringify(I.Rampa)}, { position: [-1.6, +y.toFixed(3), 0] }); await new Promise(r => setTimeout(r, 1500));
    return st.entity(${JSON.stringify(I.Rampa)}).position;`);
  const d0 = (await decals(page)).n;
  await look(page, [-4, 0.3, 0], { yaw: 10, dist: 4.6, height: 2.4, ty: 0.2, wait: 800 });
  // golpe vindo de +x (empurra rampa abaixo) e morte; outro no plano com golpe forte
  await ev(page, `const app = window.vtt, I = ${JSON.stringify(I)};
    app.gore.noteHit(I.Rampa, [-0.4, 1, 0], true); app.gore.noteHit(I.Plano, [1.8, 1, 2], true);
    await app.actions.kill(I.Rampa, { ask: false }); await app.actions.kill(I.Plano, { ask: false }); return 1;`);
  await sleep(1300);
  await page.screenshot({ path: `${outDir}/r-rag-ramp-1.png` });
  out.mid = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(I.Rampa)}); return v.displayPos.toArray().map(n => +n.toFixed(2));`);
  await sleep(4500);
  await page.screenshot({ path: `${outDir}/r-rag-ramp-2.png` });
  out.end = await ev(page, `const st = window.vtt.store, I = ${JSON.stringify(I)}; return { rampa: st.entity(I.Rampa).position, plano: st.entity(I.Plano).position, rampaView: window.vtt.scenes.view(I.Rampa).displayPos.toArray().map(n => +n.toFixed(2)) };`);
  const D = await decals(page);
  const fresh = D.list.slice(d0);
  out.decals = { n: fresh.length, pools: fresh.filter(d => d[4] === 2).length, streaks: fresh.filter(d => d[4] === 8).length, onRamp: fresh.filter(d => d[1] > 0.15).length };
  // poça cresce: tamanho na tela do decalque (escala do instanciado) agora × 8 s depois
  const poolScale = () => ev(page, `const v = window.vtt.scenes.viewsOf('decals')[0]; const m = v.mesh, THREE = window.vtt.THREE; let best = 0;
    const a = v.uniforms.uNow.value; return +a.toFixed(1);`);
  out.t0 = await poolScale();
  await sleep(8000);
  await page.screenshot({ path: `${outDir}/r-rag-ramp-3.png` });
  out.player = await ev(J.page, `const st = window.vtt.store; return { rampa: st.entity(${JSON.stringify(I.Rampa)}).position, view: window.vtt.scenes.view(${JSON.stringify(I.Rampa)}).displayPos.toArray().map(n => +n.toFixed(2)) };`);
  await J.ctx.close();
  const slid = Math.hypot(out.end.rampa[0] - out.start[0], out.end.rampa[2] - out.start[2]);
  const flat = Math.hypot(out.end.plano[0] - 3, out.end.plano[2] - 2);
  out.slid = +slid.toFixed(2); out.flat = +flat.toFixed(2);
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.playerErrors = pm.filter(m => /pageerror/.test(m));
  out.pass = slid > 1.2 && out.end.rampa[0] < out.start[0] && out.end.rampa[1] < out.start[1] - 0.3 && flat < 1.6
    && out.decals.pools >= 3 && out.decals.streaks >= 2 && Math.hypot(out.player.view[0] - out.end.rampa[0], out.player.view[2] - out.end.rampa[2]) < 0.15
    && !out.pageErrors.length && !out.playerErrors.length;
  return out;
};
