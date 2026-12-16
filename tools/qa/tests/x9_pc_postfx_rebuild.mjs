// V8 (P5, tipo C — "preparar os efeitos novos antes de descartar os antigos"): reconstruir o pós-processamento no meio do jogo não pode
// compilar programa no quadro (RENDER). Em ultra, com o SSR desenhando (forçado visível) e o aquecimento assentado:
//   off: applyGraphics({ ssr: false }) exatamente como o vigia de FPS (app.js) → 0 RENDER, sem overlay "Preparando gráficos…", SSR fora da cadeia;
//   on:  applyGraphics({ ssr: true }) como o religar nos Ajustes → 0 RENDER até assentar (o SSR novo só entra com os programas prontos);
//   bloom/gtao: desliga e religa cada um (passes de tela cheia e g-buffer novos) → 0 RENDER.
//   prep: volumétrica/DoF pré-compiladas no construtor do motor têm o programa da chave atual (remendo de mods/nature.js).
// O vigia de verdade fica bloqueado durante o teste (a rodada headless é lenta: ele desligaria o SSR antes da medição).
// Uso: cd tools/qa && node run.mjs http://localhost:<porta> tests/x9_pc_postfx_rebuild.mjs out/x9pc
// CTRL=1 serve postfx.js e sceneManager.js de a0fbe78 (antes da correção): tem que falhar.
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const STEP = (name, call, ssrVis) => `
  const app = window.vtt, E = app.engine;
  await __t2.frames(20);
  window.__pd.mark(${JSON.stringify(name)});
  let worst = 0, last = performance.now(), overlay = 0;
  const tick = () => { const now = performance.now(); worst = Math.max(worst, now - last); last = now; if (document.querySelector('.warm-overlay')) overlay++; };
  window.__pcAllow = true;
  try { E.applyGraphics(${call}); } finally { window.__pcAllow = false; }
  ${ssrVis ? 'E.postfx._ssrVisible = () => true;' : ''}
  last = performance.now();
  for (let i = 0; i < 90; i++) { await new Promise(r => requestAnimationFrame(r)); tick(); }
  return { worst: Math.round(worst), overlay };`;

const REPORT = name => `
  const rep = window.__pd.report(${JSON.stringify(name)}, { full: true });
  const log = (window.__pdLog || []).slice(window.__pdMarks[${JSON.stringify(name)}].logLen).filter(x => x.via === 'RENDER');
  return { render: rep.byVia?.RENDER || 0, precompile: rep.byVia?.PRECOMPILE || 0, renderLog: log.slice(0, 12).map(x => ({ p: x.pname, obj: x.obj, mat: x.mat, diff: x.closestDiff })),
    passes: window.vtt.engine.postfx.composer.passes.map(p => p.constructor.name + (p.enabled ? '' : '(off)')), ssrLive: window.vtt.engine.postfx.ssrPass ? window.vtt.engine.postfx.ssrPass._live !== false : null,
    programs: window.vtt.engine.renderer.info.programs.length, overlayMs: window.__vttWarm?.overlayMs ?? null };`;

export default async ({ page, base, msgs, outDir }) => {
  if (process.env.CTRL === '1') {
    for (const rel of ['engine/postfx.js', 'engine/sceneManager.js']) {
      const body = execFileSync('git', ['show', 'a0fbe78:public/js/' + rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
      await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
    }
  }
  const out = { ctrl: process.env.CTRL === '1' };
  await joinGMsys(page, base, 'dnd5e');
  // o vigia de FPS (app.js) fica de fora: só passa o applyGraphics do próprio teste
  await ev(page, `const E = window.vtt.engine, o = E.applyGraphics; E.applyGraphics = function (g, ...r) { if (!window.__pcAllow && g && Object.keys(g).length === 1 && g.ssr === false) { window.__ssrBlocked = (window.__ssrBlocked || 0) + 1; return; } return o.call(this, g, ...r); }; return 1;`);
  await ev(page, T2); await ev(page, D2);
  await ev(page, `window.__pcAllow = true; try { await __t2.quality('ultra'); } finally { window.__pcAllow = false; } return 1;`);
  out.content = await ev(page, `
    const st = window.vtt.store;
    const r = await st.createEntities([
      { kind: 'token', name: 'A', position: [0, 0.02, 0] },
      { kind: 'token', name: 'B', position: [2, 0.02, 1] },
      { kind: 'water', position: [14, 0.1, 0], size: [10, 10] },
    ]);
    await new Promise(res => setTimeout(res, 2500));
    __t2.cam(2, 8, 12, 10, 0, 0); await __t2.frames(30); // tokens e água na tela (o SSR pesa por causa da água)
    const P = window.vtt.engine.postfx, waterInView = P._ssrVisible();
    P._ssrVisible = () => true; // o SSR desenha sempre (o caso do vigia: é ele que pesa)
    return { ids: r?.ids?.length, views: window.vtt.scenes.views.size, waterInView };`, 60000);
  await page.screenshot({ path: outDir + '/cena.png' });
  out.w0 = await settleWarm(page, 180000);
  // passes pré-compilados no construtor do motor (antes de mods/nature.js remendar Material.prototype) têm que ter o programa da
  // chave ATUAL; senão a 1ª luz volumétrica / DoF de verdade compila no quadro
  out.prep = await ev(page, `
    const E = window.vtt.engine, R = E.renderer, P = E.postfx;
    const ok = m => { const pr = R.properties.get(m), ck = ',' + m.customProgramCacheKey(); return !!pr?.programs && [...pr.programs.keys()].some(k => k.endsWith(ck)); };
    const v = P.volPass, d = P.dofPass;
    return { vol: v ? [v.pointMat, v.spotMat, v.shaftMat, v.compose.material].map(ok) : null, dof: d ? [d.focusMat, d.preMat, d.bokehMat, d.compMat].map(ok) : null };`);
  out.s0 = await ev(page, `const s = window.vtt.engine.settings; return { ssr: s.ssr, ssao: s.ssao, bloom: s.bloom };`);
  await ev(page, PD, 60000);
  // 1) o vigia desliga o SSR
  out.off = await ev(page, STEP('off', '{ ssr: false }', false), 120000);
  await page.waitForTimeout(2500);
  Object.assign(out.off, await ev(page, REPORT('off'), 60000));
  // 2) o jogador religa o SSR (overlay permitido; nada em RENDER até assentar)
  out.on = await ev(page, STEP('on', '{ ssr: true }', true), 120000);
  out.w1 = await settleWarm(page, 180000);
  await ev(page, `await __t2.frames(30); return 1;`);
  Object.assign(out.on, await ev(page, REPORT('on'), 60000));
  // 3) bloom e GTAO: desliga e religa (passe de tela cheia novo / g-buffer novo)
  for (const k of ['bloom', 'ssao']) {
    const o = await ev(page, STEP(k + '0', `{ ${k}: false }`, false), 120000);
    await settleWarm(page, 120000);
    o.render = (await ev(page, REPORT(k + '0'), 60000)).render;
    const s = out[k] = await ev(page, STEP(k, `{ ${k}: true }`, false), 120000);
    await settleWarm(page, 180000);
    await ev(page, `await __t2.frames(30); return 1;`);
    Object.assign(s, await ev(page, REPORT(k), 60000), { offStep: o });
  }
  out.ssrBlocked = await ev(page, `return window.__ssrBlocked || 0;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  // os passes têm que estar NO QUADRO depois de assentar (um portão que nunca abre também daria 0 RENDER)
  const live = (r, name) => r.passes.includes(name);
  out.checks = {
    s0: out.s0.ssr === true && out.content.waterInView === true,
    prep: !!out.prep.vol && out.prep.vol.every(Boolean) && (!out.prep.dof || out.prep.dof.every(Boolean)),
    off: out.off.render === 0 && out.off.overlay === 0 && !out.off.passes.some(p => /SSR/.test(p)) && live(out.off, 'ScenePass'),
    on: out.on.render === 0 && live(out.on, 'VTTSSRPass') && out.on.passes.includes('ScenePass(off)') && out.on.ssrLive === true,
    bloom: out.bloom.render === 0 && out.bloom.offStep.render === 0 && live(out.bloom, 'UnrealBloomPass'),
    ssao: out.ssao.render === 0 && out.ssao.offStep.render === 0 && live(out.ssao, 'VTTGTAOPass'),
    errors: out.errors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
