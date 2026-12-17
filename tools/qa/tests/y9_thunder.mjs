// V9 (A, 1.2a) — o raio da tempestade não pode recompilar shaders nem travar a mesa.
// Causa: environment.update fazia `flashLight.visible = flash > 0.01`; a luz direcional entrava e saía da contagem do three
// e TODOS os materiais iluminados trocavam de programa a cada raio.
// Mede: renderer.info.programs.length e programas nascidos NO QUADRO (RENDER, via x5_diag_progs_lib) antes/durante/depois do raio,
// com environment.serverNow fixado num instante em que lightningAt(...).flash > 0.
// Uso: cd tools/qa && node run.mjs http://localhost:3400 tests/y9_thunder.mjs out/y9thunder
//   OLD=1  → serve o environment.js do último commit (tem que FALHAR); sem OLD → versão nova (tem que passar).
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

export default async ({ page, base, msgs, outDir }) => {
  const OLD = process.env.OLD === '1';
  const out = { variant: OLD ? 'ANTIGO (HEAD)' : 'NOVO' };
  if (OLD) out.swapped = await routeSwap(page, {}, ['engine/environment.js']);
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  // 1º: tempestade ligada e relógio do raio PINADO num instante sem raio — assim nenhuma variante de luzes é compilada "por acaso" antes da medida
  out.setup = await ev(page, `
    const st = window.vtt.store;
    await st.updateScene(st.viewSceneId, { 'environment.skyPreset': 'storm', 'environment.timeOfDay': 15 });
    await new Promise(res => setTimeout(res, 800));
    return { preset: window.vtt.environment.preset };`, 30000);
  // acha um instante com raio forte e outro sem raio (mesma semente da cena)
  out.times = await ev(page, `
    const { lightningAt } = await import('/js/engine/sky.js');
    const env = window.vtt.environment;
    const seed = env.seed, t0 = 1.8e12;
    let bolt = null, quiet = null;
    for (let t = t0; t < t0 + 60000 && (!bolt || !quiet); t += 20) {
      const L = lightningAt(t, seed);
      if (!bolt && L && L.flash > 0.85) bolt = t;
      if (!quiet && !L) quiet = t;
    }
    window.__tBolt = bolt; window.__tQuiet = quiet; env.serverNow = () => quiet;
    return { seed, bolt, quiet, preset: env.preset, lightning: !!env.params.lightning };`, 30000);
  // conteúdo iluminado (vários materiais padrão): tokens, paredes, luz pontual
  out.content = await ev(page, `
    const st = window.vtt.store;
    const r = await st.createEntities([
      { kind: 'token', name: 'A', position: [0, 0.02, 0] },
      { kind: 'token', name: 'B', position: [2, 0.02, 1] },
      { kind: 'wall', a: [-3, -3], b: [3, -3], height: 3, thickness: 0.2 },
      { kind: 'wall', a: [3, -3], b: [3, 3], height: 3, thickness: 0.2 },
      { kind: 'prop', primitive: 'chest', position: [-2, 0, 1] },
      { kind: 'prop', primitive: 'barrel', position: [-1, 0, 2] },
      { kind: 'light', name: 'L1', type: 'point', position: [3, 2.5, 2], color: '#ffcc88', intensity: 6, distance: 10 },
    ]);
    await new Promise(res => setTimeout(res, 2500));
    __t2.cam(2, 8, 12, 10, 0, 0); await __t2.frames(30);
    return { ids: r?.ids?.length, views: window.vtt.scenes.views.size };`, 60000);
  out.w0 = await settleWarm(page, 180000);
  await ev(page, PD, 60000);
  out.pre = await ev(page, `const E = window.vtt.environment; return { flashVisible: E.flashLight.visible, dirLights: (() => { let n = 0; window.vtt.engine.scene.traverseVisible(o => { if (o.isDirectionalLight) n++; }); return n; })() };`);
  // quadro a quadro: antes (sem raio) / durante (raio forte parado, 40 quadros) / depois (volta ao calmo)
  out.run = await ev(page, `
    const app = window.vtt, R = app.engine.renderer, E = app.environment;
    const frames = async (n, tag) => {
      const ds = []; let last = performance.now();
      for (let i = 0; i < n; i++) { await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); ds.push(now - last); last = now; }
      ds.shift();
      return { programs: R.info.programs.length, worst: Math.round(Math.max(...ds)), long250: ds.filter(d => d > 250).length, flash: +E.flash.toFixed(2), flashVisible: E.flashLight.visible, flashIntensity: +E.flashLight.intensity.toFixed(2) };
    };
    const res = {};
    E.serverNow = () => window.__tQuiet;
    await frames(20, 'aquece');
    window.__pd.mark('t');
    res.antes = await frames(40, 'antes');
    E.serverNow = () => window.__tBolt;
    res.durante = await frames(40, 'durante');
    E.serverNow = () => window.__tQuiet;
    res.depois = await frames(40, 'depois');
    const rep = window.__pd.report('t', { full: true });
    res.render = rep.byVia?.RENDER || 0;
    res.precompile = rep.byVia?.PRECOMPILE || 0;
    res.renderLog = (window.__pdLog || []).slice(window.__pdMarks.t.logLen).filter(x => x.via === 'RENDER').slice(0, 6).map(x => ({ obj: x.obj, mat: x.mat, diff: x.closestDiff }));
    return res;`, 120000);
  // informativo: o VFX de magia 'lightning'/'thunder' (vfx.js) — não é o raio do céu; mede programas nascidos no quadro e o pior quadro ao disparar
  out.vfxSpell = await ev(page, `
    const app = window.vtt, R = app.engine.renderer;
    const res = {};
    for (const type of ['lightning', 'thunder', 'lightning', 'thunder']) {
      window.__pd.mark('v');
      const ds = []; let last = performance.now();
      app.vfx.spawn(type, { position: [0, 0, 0] });
      for (let i = 0; i < 40; i++) { await new Promise(r => requestAnimationFrame(r)); const t = performance.now(); ds.push(t - last); last = t; }
      const rep = window.__pd.report('v', { full: true });
      const log = (window.__pdLog || []).slice(window.__pdMarks.v.logLen).filter(x => x.via === 'RENDER').slice(0, 3).map(x => ({ obj: x.obj, mat: x.mat }));
      (res[type] ||= []).push({ render: rep.byVia?.RENDER || 0, worst: Math.round(Math.max(...ds)), log });
    }
    return res;`, 90000);
  // 1.2b — som do trovão: custo SÍNCRONO de audio.playOneShot('thunder') (síntese ao vivo de ~7 s de grafo) antes x depois do pré-render
  out.somTrovao = await ev(page, `
    const app = window.vtt, a = app.audio;
    await a.unlock(); await a.resumeNow?.();
    for (let i = 0; i < 20 && a.ctx?.state !== 'running'; i++) await new Promise(r => setTimeout(r, 200));
    const cost = name => { const t0 = performance.now(); a.playOneShot(name, { volume: 0.02 }); return +(performance.now() - t0).toFixed(2); };
    const live = name => { const t0 = performance.now(); a._playSynth(name, { volume: 0.02 }); return +(performance.now() - t0).toFixed(2); }; // caminho antigo: síntese ao vivo
    const r = { ctx: a.ctx?.state, temPrewarm: typeof a.prewarmThunder === 'function' };
    r.antesPerto = live('thunder'); r.antesLonge = live('thunder-far');          // caminho antigo (síntese na hora), mesma máquina
    a.prewarmThunder?.();
    const t0 = performance.now();
    for (let i = 0; i < 150 && !a.thunderReady; i++) await new Promise(r => setTimeout(r, 200));
    r.prontoEmMs = a.thunderReady ? Math.round(performance.now() - t0) : null;
    await new Promise(r => setTimeout(r, 9000));                                   // deixa os de cima terminarem (limite de one-shots)
    r.antesPerto2 = live('thunder');
    const m = n => { const v = []; for (let i = 0; i < 3; i++) v.push(cost(n)); return Math.max(...v); };
    r.depoisPerto = m('thunder'); r.depoisLonge = m('thunder-far');
    r.buffers = a._thunderBufs ? [...a._thunderBufs].map(([k, l]) => [k, l.length, +l[0].duration.toFixed(1)]) : null;
    return r;`, 120000);
  await page.screenshot({ path: outDir + '/thunder.png' });
  const r = out.run;
  out.programsDelta = r.depois.programs - r.antes.programs;
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  const s = out.somTrovao;
  out.checks = {
    semProgramasNovos: r.durante.flash > 0.5 && r.render === 0 && out.programsDelta === 0 && r.durante.programs === r.antes.programs,
    luzSempreVisivel: out.pre.flashVisible === true && out.pre.dirLights === 3,
    // 1.2b (só vale no código novo): buffer pronto e a chamada síncrona bem mais barata que a síntese ao vivo
    somPreRenderizado: !s.temPrewarm || (s.prontoEmMs != null && s.depoisPerto < Math.max(3, s.antesPerto * 0.5) && s.depoisLonge < Math.max(3, s.antesLonge * 0.5)),
  };
  out.pass = Object.values(out.checks).every(Boolean) && out.errors.length === 0;
  return out;
};
