// V8 (B2, 2.3e): mangueira com mira livre (yaw/pitch), jato que derruba e faz tremer, molhado local (fachada + chão + poça), canhão do
// teto do caminhão, veículo em chamas recusa entrada. Mapa SECO (sem chuva): o molhado só pode vir do jato.
// Prints: b2-*.png. Servidor de teste na porta do pacote (3915).
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, look, q2Scene, tryReq, fwCfg } from './v5q2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

export default async ({ page, base, outDir }) => {
  const out = { steps: {} };
  const S = out.steps;
  await joinAsGM(page, base);
  const id = await q2Scene(page, {
    terrain: false, lake: null,
    props: [
      { name: 'Caminhão QA', prim: 'veh:firetruck', at: [-8, 0, 0], extra: { noCompanions: true } },
      { name: 'Veículo em chamas', prim: 'veh:firetruck', at: [-8, 0, 20], extra: { noCompanions: true, vehicle: { doom: { t0: Date.now(), fuse: 900 } } } },
      { name: 'Veículo destruído', prim: 'veh:firetruck', at: [-8, 0, -20], extra: { noCompanions: true, vehicle: { wreck: true } } },
    ],
    tokens: [{ name: 'Op', sex: 'm', at: [0, 0, 0], facing: 0 }, { name: 'Alvo', sex: 'f', at: [5.2, 0, 0], facing: Math.PI }, { name: 'Dentro', sex: 'm', at: [-12, 0, 6], facing: 0 }],
  });
  out.ids = id;
  await fwCfg(page, { jetFlow: 20 });
  await ev(page, `const { createEntity } = await import('/js/shared/entities.js'); await window.vtt.store.createEntities([createEntity('wall', { name: 'Fachada QA', a: [9, -6], b: [9, 6], height: 3.2, thickness: 0.3, color: '#e2dccf' })]); return true;`);
  await sleep(1500);
  const wait0 = await settleWarm(page, 60000);
  await sleep(6000); // piscina de poças (4,2 s) + aquecimento
  const scene = `window.vtt.store.viewSceneId`;
  const spots = () => ev(page, `return JSON.parse(JSON.stringify(window.vtt.store.scene.fwWet || []));`);
  const hose = (p) => tryReq(page, 'fw.hose', { tokenId: id.Op, ...p });
  const wet = (p) => tryReq(page, 'fw.wet', p);
  const progs = () => ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  const ent = (n, path) => ev(page, `const e = window.vtt.store.entity('${id[n] || n}'); return e ? (${path})(e) : null;`);
  const U = () => ev(page, `const { SURF_U } = await import('/js/engine/groundCover.js'); return { n: SURF_U.uVttWetSpotN.value, wet: SURF_U.uVttWet.value, r: SURF_U.uVttWetSpots.value.slice(0, 4).map(v => +v.w.toFixed(2)) };`);
  S.uniform0 = await U();
  const p0 = await progs();
  const stages = { p0 };
  const mark = async k => { stages[k] = await progs(); };

  // ---- 1) pega a mangueira do caminhão; mira livre: mesmo yaw, dois pitches → o ponto de queda muda
  const take = await hose({ op: 'take', srcId: id['Caminhão QA'] });
  S.take = take.ok;
  await wet({ op: 'clear' });
  await hose({ op: 'aim', dir: { yaw: 0, pitch: 0 } });
  const on1 = await hose({ op: 'jet', on: true, dir: { yaw: 0, pitch: 0 } });
  await mark('jet1');
  S.jetOn = on1.ok && on1.r?.on === true;
  await sleep(2200);
  const A = await spots();
  const alvoA = await ent('Alvo', 'e => ({ pose: e.pose || null, hosed: !!e.hosed, x: e.position[0] })');
  // tremor visual: a raiz se mexe sem o displayPos (sem passos)
  const shake = await ev(page, `
    const v = window.vtt.scenes.view('${id.Alvo}'); const xs = [], dp = [];
    for (let i = 0; i < 30; i++) { await new Promise(r => requestAnimationFrame(r)); xs.push(v.root.position.x); dp.push(v.displayPos.x); }
    const sd = a => { const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length); };
    return { sdRoot: +sd(xs).toFixed(4), sdDisp: +sd(dp).toFixed(4) };`);
  await look(page, [3, 0.5, 0], { yaw: 90, dist: 8, height: 2.2, wait: 600 });
  await page.screenshot({ path: `${outDir}/b2-knock.png` });
  await mark('knock');
  S.knock = { alvoA, shake, ok: alvoA.pose === 'lie' && alvoA.hosed && shake.sdRoot > 0.008 };
  const xA = Math.max(...A.map(s => s.x));
  await hose({ op: 'aim', dir: { yaw: 0, pitch: 0.5 } });
  const t0 = Date.now();
  await sleep(1800);
  const B = await spots();
  const xB = Math.max(...B.map(s => s.x));
  await mark('pitch');
  S.pitch = { xA: +xA.toFixed(2), xB: +xB.toFixed(2), nA: A.length, nB: B.length, ok: xB - xA > 2.5 };
  // o jato (pitch 0,5) passa por cima: o alvo levanta sozinho ~1,5 s depois do último acerto
  let up = null;
  for (let i = 0; i < 40; i++) {
    const a = await ent('Alvo', 'e => ({ pose: e.pose || null, hosed: !!e.hosed })');
    if (!a.hosed && !a.pose) { up = Date.now() - t0; break; }
    await sleep(250);
  }
  const alvoB = await ent('Alvo', 'e => ({ pose: e.pose || null, hosed: !!e.hosed, anim: e.anim?.name || null })');
  S.getUp = { ms: up, alvoB, ok: up !== null && up < 6500 };

  // ---- 2) jetKnock desligado: não derruba
  await fwCfg(page, { jetKnock: false });
  await hose({ op: 'aim', dir: { yaw: 0, pitch: 0 } });
  await sleep(2200);
  const alvoOff = await ent('Alvo', 'e => ({ pose: e.pose || null, hosed: !!e.hosed })');
  S.knockOff = { alvoOff, ok: !alvoOff.pose && !alvoOff.hosed };
  await fwCfg(page, { jetKnock: true });

  // ---- 3) parede/fachada: o jato bate na parede e deixa um ponto molhado nela (não no chão atrás)
  await hose({ op: 'jet', on: false });
  await wet({ op: 'clear' });
  await look(page, [9, 0.5, 0], { yaw: -75, dist: 7, height: 2.0, wait: 1500 });
  await page.screenshot({ path: `${outDir}/b2-wall-dry.png` });
  await hose({ op: 'aim', dir: { yaw: 0, pitch: 0.3 } });
  await hose({ op: 'jet', on: true, dir: { yaw: 0, pitch: 0.3 } });
  await sleep(2500);
  const W = await spots();
  const wallSpot = W.find(s => !s.g && Math.abs(s.x - 9) < 0.3);
  await mark('wall');
  S.wall = { spot: wallSpot || null, all: W.length, ok: !!wallSpot && wallSpot.y > 0.2 };
  await hose({ op: 'jet', on: false });
  await look(page, [9, 0.5, 0], { yaw: -75, dist: 7, height: 2.0, wait: 1200 });
  await page.screenshot({ path: `${outDir}/b2-wall-wet.png` });
  // jato mais baixo: cai no chão antes da parede → poça brilhante + chão escurecido
  await hose({ op: 'aim', dir: { yaw: 0, pitch: 0.15 } });
  await hose({ op: 'jet', on: true, dir: { yaw: 0, pitch: 0.15 } });
  await sleep(2200);
  await hose({ op: 'jet', on: false });
  await look(page, [7, 0, 0], { yaw: -20, dist: 9, height: 4.0, wait: 900 });
  await page.screenshot({ path: `${outDir}/b2-ground-puddle.png` });
  await mark('shots');
  S.uniform1 = await U();
  const pool = await ev(page, `const R = window.vtt.firewater.render; let vis = 0, all = 0; window.vtt.engine.scene.traverse(o => { if (o.isMesh && o.userData?.isPuddle && o.userData?.noMerge && o.userData?.key !== undefined) { all++; if (o.visible) vis++; } }); return { all, vis };`);
  S.puddles = { pool, ok: pool.vis >= 1 };

  // ---- 4) seca com o tempo (relógio acelerado pelo mestre): encolhe e some; sem chuva em momento algum
  const rBefore = S.uniform1.r[0];
  await wet({ op: 'age', ms: 4 * 60000 });
  await sleep(900);
  const U2 = await U();
  const rAfter = U2.r[0];
  await wet({ op: 'age', ms: 5 * 60000 });
  await sleep(900);
  const U3 = await U();
  const left = await spots();
  await mark('dry');
  S.dry = { rBefore, rAfter, n3: U3.n, left: left.length, wetGlobal: U3.wet, ok: rAfter < rBefore * 0.8 && U3.n === 0 && left.length === 0 && U3.wet === 0 };

  // ---- 5) canhão do teto: operador no assento do caminhão; a mira (dir) vira o cano
  await hose({ op: 'drop' });
  const meta = await ev(page, `const m = window.vtt.vehicles.manager.metaOf('${id['Caminhão QA']}'); return { seats: m.seats.length, labels: m.seats.map(s => s.label) };`);
  S.cannonSeat = { meta, ok: meta.labels.some(l => /Canhão do teto/.test(l)) };
  await ev(page, `await window.vtt.store.updateEntity('${id.Op}', { position: [-8.85, 2.9, -1] }); return true;`); // em cima do caminhão, ao lado do canhão
  const takeC = await hose({ op: 'take', srcId: id['Caminhão QA'], cannon: true });
  S.cannonTake = { ok: takeC.ok, e: takeC.e || null };
  await wet({ op: 'clear' });
  await hose({ op: 'aim', dir: { yaw: 0, pitch: 0.4 } });
  await hose({ op: 'jet', on: true, dir: { yaw: 0, pitch: 0.4 } });
  await sleep(2200);
  const C1 = await spots();
  const barrel = () => ev(page, `const v = window.vtt.scenes.view('${id['Caminhão QA']}'); const g = v.root.getObjectByName('ftCannon'); const gg = v.root.getObjectByName('ftCannonGun'); return g ? { yaw: +g.rotation.y.toFixed(2), pitch: +gg.rotation.x.toFixed(2) } : null;`);
  const b1 = await barrel();
  await look(page, [-6, 3.2, -1], { yaw: 30, dist: 11, height: 3, wait: 500 });
  await page.screenshot({ path: `${outDir}/b2-cannon.png` });
  await hose({ op: 'aim', dir: { yaw: Math.PI / 2, pitch: 0.4 } });
  await sleep(1500);
  const b2 = await barrel();
  const C2 = await spots();
  await mark('cannon');
  S.cannon = {
    b1, b2, c1: C1.map(s => [s.x, s.z]), c2: C2.map(s => [s.x, s.z]),
    ok: C1.some(s => s.x > 3 && Math.abs(s.z + 1) < 1.5) && !!b1 && !!b2 && Math.abs(b1.yaw - 1.57) < 0.25 && Math.abs(b2.yaw) < 0.25 && C2.some(s => s.z > 6),
  };
  await hose({ op: 'jet', on: false }); await hose({ op: 'drop' });

  // ---- 6) veículo em chamas / destruído recusa quem está fora
  const enter = name => ev(page, `try { await window.vtt.store.interact('${id[name]}', 'enter', { tokenId: '${id.Dentro}', seat: 0 }); return 'entrou'; } catch (e) { return e.message; }`);
  const eDoom = await enter('Veículo em chamas'), eWreck = await enter('Veículo destruído');
  const ok1 = await enter('Caminhão QA');
  await mark('enter');
  S.enterBlocked = { eDoom, eWreck, normal: ok1, ok: /em chamas\/destru/.test(eDoom) && /em chamas\/destru/.test(eWreck) && !/em chamas/.test(ok1) };

  // ---- programas de shader: nada novo no meio do jogo
  const p1 = await progs();
  out.programs = { before: p0, after: p1, stages, ok: p1 - p0 <= 0, wait0 };
  out.pass = [S.take, S.jetOn, S.knock.ok, S.pitch.ok, S.getUp.ok, S.knockOff.ok, S.wall.ok, S.puddles.ok, S.dry.ok, S.cannonSeat.ok, S.cannonTake.ok, S.cannon.ok, S.enterBlocked.ok, out.programs.ok].every(Boolean);
  return out;
};
