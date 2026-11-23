// V8 W2 D5 (garçom que leva a bandeja): gera um restaurante, cria na cena, põe a câmera perto de um garçom e amostra o
// deslocamento visual (root − displayPos) por 20 s: tem de mudar de posição e voltar. Depois põe a câmera longe (80 m) e
// confere que o deslocamento some (custo zero: o addon só faz o teste de distância). Conta erros de console.
// Env: SIZE (padrão medium), SEED (padrão 1), CULTURE (padrão vazio), SAMPLE_S (padrão 20).
// Ex.: node run.mjs http://localhost:3750 tests/v8w2_D5_walker.mjs out/d5
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

export default async ({ page, base, msgs, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 1), SAMPLE = +(process.env.SAMPLE_S || 30);
  const CULTURE = process.env.CULTURE ? `, culture: '${process.env.CULTURE}'` : '';
  const g = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const r = await t.gen('restaurant', { size: '${SIZE}', seed: ${SEED}, style: 'modern'${CULTURE} });
    await t.sleep(2500);
    const waiters = app.scenes.tokens().filter(v => v.e?.npc?.role === 'waiter' || v.e?.npc?.role === 'barista').map(v => v.e.id);
    return { n: r.n, waiters: waiters.length, firstId: waiters[0] || null };
  `, 600000);
  if (!g.r || !g.r.firstId) return { pass: false, e: String(g.e || 'sem garçom').slice(0, 400), gen: g.r };
  const id = g.r.firstId;

  // câmera perto do garçom (a 6 m), amostragem do deslocamento visual
  const near = await mainEval(page, `
    const t = window.__t, app = t.app;
    const v = app.scenes.view ? app.scenes.view('${id}') : app.scenes.tokens().find(x => x.e.id === '${id}');
    if (!v) return { err: 'view' };
    const p = v.targetPos;
    t.cam(p.x + 4, p.y + 3, p.z + 4, p.x, p.y + 1, p.z);
    await t.sleep(800);
    const samples = [];
    const t0 = performance.now();
    while (performance.now() - t0 < ${SAMPLE * 1000}) {
      const q = v.root.position, d = v.displayPos;
      samples.push({ s: +((performance.now() - t0) / 1000).toFixed(1), dx: +(q.x - d.x).toFixed(3), dz: +(q.z - d.z).toFixed(3), dy: +(q.y - d.y).toFixed(3), yaw: +v.root.rotation.y.toFixed(3) });
      await t.sleep(500);
    }
    const mag = samples.map(s => Math.hypot(s.dx, s.dz));
    const imax = mag.indexOf(Math.max(...mag)); const returned = mag.slice(imax + 1).some(m => m < 0.05);
    return { samples, maxOff: Math.max(...mag), moved: mag.filter(m => m > 0.05).length, endOff: mag[mag.length - 1], returned, pos: [p.x, p.z] };
  `, 120000);
  if (!near.r || near.r.err) return { pass: false, e: String(near.e || near.r?.err).slice(0, 300) };
  const N = near.r;
  // imagens: quadros em que o garçom está longe do balcão (no trajeto ou na mesa), para verificação visual
  let shots = 0;
  for (let i = 0; i < 40 && shots < 2; i++) {
    const at = await mainEval(page, `const v = window.__t.app.scenes.tokens().find(x => x.e.id === '${id}'); return Math.hypot(v.root.position.x - v.displayPos.x, v.root.position.z - v.displayPos.z);`, 60000);
    if ((at.r || 0) > 1.0) {
      await page.screenshot({ path: `${outDir}/walker_${shots}.png`, clip: undefined }).catch(() => {});
      shots++;
    }
    await new Promise(r => setTimeout(r, 1200));
  }

  // câmera longe (80 m): nenhum deslocamento
  const far = await mainEval(page, `
    const t = window.__t, app = t.app;
    const v = app.scenes.tokens().find(x => x.e.id === '${id}');
    const p = v.targetPos;
    t.cam(p.x + 80, p.y + 30, p.z + 80, p.x, p.y + 1, p.z);
    await t.sleep(1500);
    let maxFar = 0;
    for (let i = 0; i < 10; i++) { const q = v.root.position, d = v.displayPos; maxFar = Math.max(maxFar, Math.hypot(q.x - d.x, q.z - d.z)); await t.sleep(200); }
    return { maxFar: +maxFar.toFixed(4) };
  `, 120000);

  const errs = (msgs || []).filter(m => /^\[(error|pageerror)\]/.test(m));
  const yawMax = Math.max(...N.samples.map(s => Math.abs(s.yaw)));
  const pass = N.maxOff > 0.5 && N.moved >= 5 && N.returned && yawMax > 0.5 && (far.r?.maxFar ?? 1) < 1e-3 && errs.length === 0;
  return {
    pass, size: SIZE, seed: SEED, n: g.r.n, waiters: g.r.waiters, id,
    near: { yawMax_rad: +yawMax.toFixed(3), maxOffset_m: +N.maxOff.toFixed(3), samplesMoved: N.moved, of: N.samples.length, endOffset_m: +N.endOff.toFixed(3), returned: N.returned },
    far: far.r, errors: errs.length, errorSample: errs.slice(0, 3),
  };
};
