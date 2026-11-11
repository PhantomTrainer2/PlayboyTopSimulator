// V7 (H): linha do tempo do 1º token: quando nascem programas novos (relativo à criação), quando roda o
// _warmShaders (varredura da cena inteira 900 ms após criar entidade) e quanto dura cada quadro. NOWARM=1 desliga
// o _warmShaders só nesta medição (A/B de causa).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  return (await mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer;
    ${process.env.Q ? `const RR = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...RR.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await new Promise(r => setTimeout(r, Number(${JSON.stringify(process.env.WAIT || '12000')})));
    ${process.env.NOWARM ? 'app.scenes._warmShaders = () => {};' : ''}
    const ev = [];
    const t0 = performance.now();
    const origW = app.scenes._warmShaders.bind(app.scenes);
    app.scenes._warmShaders = () => { ev.push(['warmShaders', Math.round(performance.now() - t0), R.info.programs.length]); return origW(); };
    const origC = R.compileAsync.bind(R);
    R.compileAsync = (...a) => { ev.push(['compileAsync', Math.round(performance.now() - t0)]); return origC(...a); };
    let last = performance.now(), lastN = R.info.programs.length, stop = false;
    const frames = [];
    const loop = () => {
      const n = performance.now(); const dt = n - last; last = n;
      const N = R.info.programs.length;
      if (N !== lastN) { ev.push(['programs', Math.round(n - t0), N]); lastN = N; }
      if (n - t0 > 0) frames.push([Math.round(n - t0), Math.round(dt)]);
      if (!stop) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('token', { name: 'A', position: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 3500));
    stop = true;
    R.compileAsync = origC;
    const worst = frames.reduce((a, b) => b[1] > a[1] ? b : a, [0, 0]);
    const big = frames.filter(f => f[1] > 40).map(f => f.join(':'));
    return { events: ev, worstFrame: worst, bigFrames: big, nFrames: frames.length };`, 90000)).r;
};
