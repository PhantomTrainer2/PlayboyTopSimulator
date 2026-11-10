// V7 W2g (bloco 3, desempenho da escola): medição antes/depois (A/B: instancing off/on na mesma sessão). Gera a escola (SIZE, SEED; padrão média, semente 4),
// e em 3 pontos de vista (fora/alto, térreo dentro, andar de cima dentro) mede: draw calls, triângulos, programas,
// app.cityLod.stats e quadros (mediana, p95 e pior, de rAF, 90 quadros após 30 de aquecimento).
// pass = pior quadro < 100 ms em todos os pontos e nenhum erro de página. Saída em JSON (show.py).
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const SIZE = process.env.SIZE || 'medium', SEED = process.env.SEED || '4';
  const TAG = process.env.TAG || 'depois';
  const D = SIZE === 'small' ? 28 : SIZE === 'large' ? 55 : 40;
  await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('school', { size: '${SIZE}', seed: ${SEED}, style: 'modern' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000); await f.frames(60);
    return Object.keys(st.scene.entities).length;`, 300000);
  const ents = (await mainEval(page, 'return Object.keys(window.vtt.store.scene.entities).length;')).r;
  const poses = {
    fora: [0, 40, D / 2 + 30, 0, 0, 0],
    terreo: [0, 1.6, 0, 0, 1.2, -D / 2 + 2],
    andar2: [0, 4.6, 2, 0, 4.2, -D / 2 + 4],
  };
  const out = { tag: TAG, size: SIZE, seed: SEED, entities: ents, poses: {} };
  // A/B na mesma sessão: instancing desligado (antes) e ligado (depois: engine/instancing.js, P5), por ponto de vista
  for (const mode of ['off', 'on'])
  for (const [name, cam] of Object.entries(poses)) {
    const r = await mainEval(page, `
      const f = window.__f, app = window.vtt, R = app.engine.renderer;
      app.engine.settings.instancing = ${mode === 'on'};
      f.cam(${cam.join(',')}); await f.frames(${mode === 'on' ? 90 : 30});
      const ist = app.scenes._inst ? { ...app.scenes._inst.stats, off: app.scenes._inst.off, reason: app.scenes._inst.offReason } : null;
      R.info.autoReset = false; R.info.reset();
      await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r));
      const calls = R.info.render.calls, tris = R.info.render.triangles;
      R.info.autoReset = true;
      const fr = []; let last = performance.now();
      await new Promise(res => { const step = () => { const n = performance.now(); fr.push(n - last); last = n; if (fr.length < 90) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); });
      fr.sort((a, b) => a - b);
      const lod = app.cityLod?.stats ? { ...app.cityLod.stats } : null;
      return { calls, tris, programs: R.info.programs.length, med: Math.round(fr[45] * 10) / 10, p95: Math.round(fr[85] * 10) / 10, worst: Math.round(fr[89] * 10) / 10, lod, inst: ist };`, 120000);
    (out.poses[mode] ||= {})[name] = r.r ?? { err: String(r.e).slice(0, 300) };
  }
  const errs = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  const worst = Math.max(...Object.values(out.poses).flatMap(m => Object.values(m).map(p => p.worst || 0)));
  return { pass: worst < 100 && errs.length === 0, worstMs: worst, ...out, errs };
};
