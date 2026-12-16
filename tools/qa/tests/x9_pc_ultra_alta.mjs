// V8 (P5, item "maxLights 16→12"): trocar a Qualidade de ULTRA para ALTA com a cena aberta (o único caminho em que o nº de luzes do
// shader cai de 16 para 12: maxLights não está nos Ajustes, só no preset). Compilar durante o overlay "Preparando gráficos…" é aceito;
// depois que ele some, nenhum programa pode nascer no quadro (RENDER), nem andando com a câmera pela cena.
// Uso: cd tools/qa && node run.mjs http://localhost:<porta> tests/x9_pc_ultra_alta.mjs out/x9pcua
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

const REPORT = name => `
  const rep = window.__pd.report(${JSON.stringify(name)}, { full: true });
  const log = (window.__pdLog || []).slice(window.__pdMarks[${JSON.stringify(name)}].logLen).filter(x => x.via === 'RENDER');
  return { render: rep.byVia?.RENDER || 0, precompile: rep.byVia?.PRECOMPILE || 0, renderLog: log.slice(0, 12).map(x => ({ obj: x.obj, mat: x.mat, diff: x.closestDiff })) };`;

export default async ({ page, base, msgs, outDir }) => {
  const out = {};
  await joinGMsys(page, base, 'dnd5e');
  // o vigia de FPS (app.js) fica de fora: a rodada headless é lenta e ele desligaria o SSR antes da troca
  await ev(page, `const E = window.vtt.engine, o = E.applyGraphics; E.applyGraphics = function (g, ...r) { if (g && Object.keys(g).length === 1 && g.ssr === false) { window.__ssrBlocked = (window.__ssrBlocked || 0) + 1; return; } return o.call(this, g, ...r); }; return 1;`);
  await ev(page, T2); await ev(page, D2);
  await ev(page, `const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS.ultra, preset: 'ultra' }); return 1;`);
  out.content = await ev(page, `
    const st = window.vtt.store;
    const r = await st.createEntities([
      { kind: 'token', name: 'A', position: [0, 0.02, 0] },
      { kind: 'token', name: 'B', position: [2, 0.02, 1] },
      { kind: 'water', position: [14, 0.1, 0], size: [10, 10] },
      { kind: 'light', name: 'L1', type: 'point', position: [3, 2.5, 2], color: '#ffcc88', intensity: 6, distance: 10, castShadow: true },
      { kind: 'light', name: 'L2', type: 'point', position: [-4, 2.5, -3], color: '#88ccff', intensity: 6, distance: 10, castShadow: true },
    ]);
    await new Promise(res => setTimeout(res, 2500));
    __t2.cam(2, 8, 12, 10, 0, 0); await __t2.frames(30);
    return { ids: r?.ids?.length, views: window.vtt.scenes.views.size };`, 60000);
  out.w0 = await settleWarm(page, 180000);
  out.s0 = await ev(page, `const s = window.vtt.engine.settings; return { preset: s.preset, maxLights: s.maxLights, maxShadowLights: s.maxShadowLights, ssr: s.ssr };`);
  await ev(page, PD, 60000);
  // a troca: overlay pode aparecer; os quadros até ele sumir (e o aquecimento assentar) ficam no "durante"
  out.during = await ev(page, `
    window.__pd.mark('durante');
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS.alta, preset: 'alta' });
    let overlay = 0;
    for (let i = 0; i < 60; i++) { await new Promise(r => requestAnimationFrame(r)); if (document.querySelector('.warm-overlay')) overlay++; }
    return { overlayFrames: overlay };`, 120000);
  out.w1 = await settleWarm(page, 240000);
  out.overlayGone = await ev(page, `for (let i = 0; i < 600 && document.querySelector('.warm-overlay'); i++) await new Promise(r => setTimeout(r, 100)); return !document.querySelector('.warm-overlay');`, 90000);
  Object.assign(out.during, await ev(page, REPORT('durante'), 60000));
  out.s1 = await ev(page, `const s = window.vtt.engine.settings; return { preset: s.preset, maxLights: s.maxLights, maxShadowLights: s.maxShadowLights, ssr: s.ssr };`);
  // depois: jogo normal — câmera passeia pela cena (tokens, água, as duas luzes com sombra)
  out.after = await ev(page, `
    window.__pd.mark('depois');
    let worst = 0, last = performance.now();
    const views = [[2, 8, 12, 10, 0, 0], [0, 3, 6, 0, 0.5, 0], [-6, 4, -1, 0, 0, 0], [12, 6, 8, 14, 0, 0], [3, 2, 3, 0, 1, 0]];
    for (const v of views) { __t2.cam(...v); for (let i = 0; i < 40; i++) { await new Promise(r => requestAnimationFrame(r)); const n = performance.now(); worst = Math.max(worst, n - last); last = n; } }
    return { worst: Math.round(worst) };`, 120000);
  Object.assign(out.after, await ev(page, REPORT('depois'), 60000));
  await page.screenshot({ path: outDir + '/ultra_alta.png' });
  out.ssrBlocked = await ev(page, `return window.__ssrBlocked || 0;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.pass = out.s0.maxLights === 16 && out.s1.maxLights === 12 && out.overlayGone && out.after.render === 0 && out.errors.length === 0;
  return out;
};
