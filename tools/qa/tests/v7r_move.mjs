// V7 pacote R — itens 12 e 13: a jogadora arrasta o próprio token e ele CORRE até o ponto (≤ corrida da 3ª pessoa),
// o mestre move na hora; o mestre muda a velocidade da mesa e de um token; o servidor limita teleporte pelo console;
// a jogadora não move (arrastar, console, carregar) o que não é dela.
// Prints: v7r-move-chase.png (no meio da corrida).
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Ana', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms)); const THREE = await import('three');`;
  const gm = async code => { const x = await mainEval(page, `${pre} const { createEntity } = await import('/js/shared/entities.js'); ${code}`); return x.ok ? x.r : { err: x.e }; };
  const pl = async code => { const x = await mainEval(P.page, `${pre} ${code}`); return x.ok ? x.r : { err: x.e }; };
  const J = JSON.stringify;

  out.setup = await gm(`
    const ana = Object.values(st.state.users).find(u => u.name === 'Ana').id;
    const r = await st.createEntities([
      createEntity('token', { name: 'Ana', position: [0, 0, 0], ownerIds: [ana], disposition: 'friendly' }),
      createEntity('token', { name: 'Guarda', position: [1.6, 0, 1.2], disposition: 'neutral' }),
      createEntity('token', { name: 'Mestre-boneco', position: [-3, 0, 2], disposition: 'neutral' }),
    ]);
    await wait(600);
    return { ana: r.ids[0], npc: r.ids[1], gmTok: r.ids[2] };`);
  const { ana, npc, gmTok } = out.setup;
  // câmera de cima, para o arrasto com o mouse
  const topView = async (who) => (who === 'gm' ? gm : pl)(`app.setCameraMode?.('orbit'); app.cameras.flyTo(new THREE.Vector3(4, 20, 6), new THREE.Vector3(4, 0, 0.5), 0.05); await wait(900); return 1;`);
  const screenOf = (p) => `(() => { const r = app.interaction.dom.getBoundingClientRect(); const s = app.engine.toScreen(new THREE.Vector3(${p})); return [r.left + s.x, r.top + s.y, s.visible]; })()`;

  // arrasto com o mouse de verdade: from → to (mundo), devolve as posições ao longo do tempo
  async function mouseDrag(pg, ev, id, to, samples) {
    const a = (await mainEval(pg, `${pre} const v = app.scenes.view(${J(id)}); return ${screenOf('v.displayPos.x, v.displayPos.y + 0.05, v.displayPos.z')};`)).r;
    const b = (await mainEval(pg, `${pre} return ${screenOf(to.join(','))};`)).r;
    await pg.mouse.move(a[0], a[1]);
    await pg.mouse.down();
    for (let i = 1; i <= 6; i++) { await pg.mouse.move(a[0] + (b[0] - a[0]) * i / 6, a[1] + (b[1] - a[1]) * i / 6); await pg.waitForTimeout(16); }
    await pg.mouse.up();
    const t0 = Date.now();
    const track = [];
    for (const ms of samples) {
      await pg.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
      const r = await mainEval(pg, `${pre} const v = app.scenes.view(${J(id)}); return [v.displayPos.x, v.displayPos.z];`);
      track.push({ ms: Date.now() - t0, x: +r.r[0].toFixed(2), z: +r.r[1].toFixed(2) });
      if (ms === samples[1] && ev) await pg.screenshot({ path: ev });
    }
    return { a, b, track };
  }

  await topView('pl');
  // o aquecimento de shaders (overlay "Preparando gráficos") bloqueia a entrada até assentar: espera como o jogador
  out.warmOverlayBefore = await P.page.evaluate(() => !!document.querySelector('.warm-overlay')).catch(() => null);
  out.settleBefore = await settleWarm(P.page);
  out.chase = await mouseDrag(P.page, `${outDir}/v7r-move-chase.png`, ana, [9, 0, 0], [150, 600, 1200, 2600]);
  await P.page.waitForTimeout(600);
  out.chaseFinal = await gm(`const e = st.entity(${J(ana)}); return e.position;`);

  // mestre: instantâneo
  await topView('gm');
  out.gmDrag = await mouseDrag(page, null, gmTok, [5, 0, 3], [150, 600]);

  // mestre deixa a mesa mais lenta (2 m/s) → 6 m levam ~3 s
  await gm(`await s.request('room.settings', { changes: { 'moveLimit.speed': 2 } }); await wait(300); return 1;`);
  await P.page.waitForTimeout(300);
  out.slow = await mouseDrag(P.page, null, ana, [3, 0, 0], [150, 1500, 3800]);
  // por token: sem limite (0) → instantâneo para ela
  await gm(`await s.request('move.tokenSpeed', { sceneId: st.viewSceneId, ids: [${J(ana)}], speed: 0 }); await wait(300); return 1;`);
  await P.page.waitForTimeout(300);
  out.free = await mouseDrag(P.page, null, ana, [8, 0, 0], [150]);
  await P.page.waitForTimeout(500);
  await gm(`await s.request('move.tokenSpeed', { sceneId: st.viewSceneId, ids: [${J(ana)}], speed: null }); await s.request('room.settings', { changes: { 'moveLimit.speed': 5.76 } }); await wait(400); return 1;`);
  await P.page.waitForTimeout(400);

  // servidor: teleporte pelo console é limitado
  out.console = await pl(`
    const e = st.entity(${J(ana)}); const p0 = e.position.slice();
    await s.request('token.move', { sceneId: st.viewSceneId, id: e.id, position: [p0[0] + 80, p0[1], p0[2]] }).catch(err => err.message); await wait(300);
    const p1 = st.entity(e.id).position.slice();
    await s.request('token.move', { sceneId: st.viewSceneId, id: e.id, position: [p1[0] + 60, p1[1], p1[2]] }).catch(err => err.message); await wait(300);
    const p2 = st.entity(e.id).position.slice();
    return { jump1: +(p1[0] - p0[0]).toFixed(2), jump2: +(p2[0] - p1[0]).toFixed(2) };`);
  out.clamped = await gm(`return await s.request('move.stats', {});`);

  // 13: mover o que não é dela
  out.perm = await pl(`
    const tr = async (t, m) => { try { await s.request(t, { sceneId: st.viewSceneId, ...m }); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    const g0 = st.entity(${J(npc)}).position.slice();
    const r = {
      update: await tr('entity.update', { id: ${J(npc)}, changes: { position: [g0[0] + 2, 0, g0[2]] } }),
      move: await tr('token.move', { id: ${J(npc)}, position: [g0[0] + 2, 0, g0[2]] }),
      carry: await tr('actions.carry', { carrierId: ${J(ana)}, targetId: ${J(npc)}, style: 'arms' }),
      canControl: app.interaction.canControl(st.entity(${J(npc)})),
    };
    s.send('drag', { sceneId: st.viewSceneId, id: ${J(npc)}, position: [g0[0] + 5, 0, g0[2]] });
    await wait(400);
    return { ...r, g0 };`);
  out.permGM = await gm(`return st.entity(${J(npc)}).position;`);
  // corpo caído pode ser carregado (resgatar um aliado)
  await gm(`const e = st.entity(${J(ana)}); await st.updateEntity(${J(npc)}, { position: [e.position[0] + 1, 0, e.position[2]], pose: 'dead' }); await wait(400); return 1;`);
  out.carryDead = await pl(`try { await s.request('actions.carry', { sceneId: st.viewSceneId, carrierId: ${J(ana)}, targetId: ${J(npc)}, style: 'arms' }); await wait(200); await s.request('actions.drop', { sceneId: st.viewSceneId, carrierId: ${J(ana)} }).catch(() => {}); return 'OK'; } catch (e) { return 'ERRO ' + e.message; }`);

  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m) && !/favicon|WebGL|GPU/i.test(m)).slice(0, 25);
  const tr = out.chase.track, gt = out.gmDrag.track, sl = out.slow.track, fr = out.free.track;
  const d = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
  const speed = (p, q) => d(p, q) / ((q.ms - p.ms) / 1000);
  const end = tr[tr.length - 1];
  out.speeds = { corrida: +speed(tr[0], tr[1]).toFixed(2), lenta: +speed(sl[0], sl[1]).toFixed(2) };
  out.checks = {
    // a grade encaixa o ponto final no centro da casa (≈ 9,75 · 0,75); o token sai de longe e chega lá correndo
    corre_atras: d(tr[0], end) > 1.5 && d(tr[1], end) < d(tr[0], end) && Math.abs(end.x - 9) < 1 && Math.abs(end.z) < 1,
    velocidade_corrida: out.speeds.corrida > 3.5 && out.speeds.corrida < 7.5,
    gravou_no_destino: Math.hypot(out.chaseFinal[0] - end.x, out.chaseFinal[2] - end.z) < 0.1,
    mestre_instantaneo: Math.abs(gt[0].x - 5) < 1 && Math.abs(gt[0].z - 3) < 1 && d(gt[0], gt[1]) < 0.3,
    mesa_lenta: out.speeds.lenta > 1.2 && out.speeds.lenta < 2.8 && Math.abs(sl[2].x - 3) < 1,
    token_sem_limite: Math.abs(fr[0].x - 8) < 1,
    console_limitado: out.console.jump1 > 5 && out.console.jump1 < 40 && out.console.jump2 < 3 && out.clamped?.clamped >= 2,
    nao_move_alheio: /^ERRO/.test(out.perm.update) && /^ERRO/.test(out.perm.move) && /^ERRO/.test(out.perm.carry) && !out.perm.canControl && Math.abs(out.permGM[0] - out.perm.g0[0]) < 0.01,
    carrega_caido: out.carryDead === 'OK',
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
