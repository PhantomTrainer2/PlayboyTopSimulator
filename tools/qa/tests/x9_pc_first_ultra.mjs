// V8 (P5, tipo C) — o caso real do dono: ajustes salvos em ultra, então o motor já nasce com SSR/GTAO/bloom/volumétrica/DoF, ANTES de
// mods/nature.js remendar Material.prototype (onBeforeCompile + customProgramCacheKey). Confere:
//   prep: volumétrica, DoF, olho mágico, névoa e o alfa do SSR têm o programa da chave ATUAL (pré-compilados de novo depois do remendo;
//         senão a 1ª luz volumétrica de verdade compila no quadro) e volumétrica/DoF voltam a ficar ligados; cor de limpeza intacta;
//   off:  o vigia de FPS desliga o SSR → 0 programas em RENDER, sem overlay "Preparando gráficos…", ScenePass assume.
// Uso: cd tools/qa && node run.mjs http://localhost:<porta> tests/x9_pc_first_ultra.mjs out/x9pcf
// CTRL=1 serve postfx.js e sceneManager.js de a0fbe78 (antes da correção): tem que falhar (prep da volumétrica e off).
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const PASSES = `window.vtt.engine.postfx.composer.passes.map(p => p.constructor.name + (p.enabled ? '' : '(off)'))`;
const PREP = `
  const THREE = await import('three'), E = window.vtt.engine, R = E.renderer, P = E.postfx;
  const ok = m => { if (!m) return null; const pr = R.properties.get(m), ck = ',' + m.customProgramCacheKey(); return !!pr?.programs && [...pr.programs.keys()].some(k => k.endsWith(ck)); };
  const v = P.volPass, d = P.dofPass, col = R.getClearColor(new THREE.Color());
  return { vol: v ? [v.pointMat, v.spotMat, v.shaftMat, v.compose.material].map(ok) : null, dof: d ? [d.focusMat, d.preMat, d.bokehMat, d.compMat].map(ok) : null,
    ssrAlphaNormal: P.ssrPass ? ok(P.ssrPass._alphaNormal) : null, peep: ok(P.peepPass?.material), fow: ok(P.fowBlurPass?.material),
    volOn: v ? v.enabled : null, dofOn: d ? d.enabled : null, clear: [col.getHexString(), R.getClearAlpha()] };`;

export default async ({ page, ctx, base, msgs }) => {
  // patchright: initScript ANTES das rotas (senão ele passa por cima delas)
  await ctx.addInitScript(() => { try { localStorage.setItem('vtt:settings', JSON.stringify({ graphics: { preset: 'ultra', pixelRatio: 1.5, shadows: true, shadowRes: 4096, grassDensity: 1.6, grassRadius: 100, ssao: true, ssr: true, bloom: true, vignette: true, msaa: 4, particles: 1, fowRes: 2048, maxLights: 16, maxShadowLights: 3, dof: true, volumetric: true, lightBeams: true } })); } catch { } });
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
  out.start = await ev(page, `const s = window.vtt.engine.settings; return { ssr: s.ssr, preset: s.preset, passes: ${PASSES} };`);
  await ev(page, `const st = window.vtt.store; await st.createEntities([{ kind: 'token', name: 'A', position: [0, 0.02, 0] }, { kind: 'water', position: [14, 0.1, 0], size: [10, 10] }]); await new Promise(r => setTimeout(r, 2500)); __t2.cam(2, 8, 12, 10, 0, 0); await __t2.frames(30); return 1;`, 60000);
  out.w0 = await settleWarm(page, 180000);
  out.prep = await ev(page, PREP);
  out.mid = await ev(page, `const P = window.vtt.engine.postfx; return { visible: P._ssrVisible(), passes: ${PASSES} };`);
  await ev(page, PD, 60000);
  out.off = await ev(page, `
    window.__pd.mark('off'); window.__pcAllow = true; try { window.vtt.engine.applyGraphics({ ssr: false }); } finally { window.__pcAllow = false; }
    let ov = 0; for (let i = 0; i < 90; i++) { await new Promise(r => requestAnimationFrame(r)); if (document.querySelector('.warm-overlay')) ov++; }
    await new Promise(r => setTimeout(r, 2500));
    const rep = window.__pd.report('off', { full: true });
    return { render: rep.byVia?.RENDER || 0, overlay: ov, passes: ${PASSES} };`, 120000);
  out.ssrBlocked = await ev(page, `return window.__ssrBlocked || 0;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  const pr = out.prep;
  out.checks = {
    start: out.start.ssr === true && out.start.passes[0].startsWith('VTTSSRPass'), // 1º build já com SSR (o "(off)" é só fora de vista)
    prep: !!pr.vol?.every(Boolean) && !!pr.dof?.every(Boolean) && pr.ssrAlphaNormal === true && pr.peep !== false && pr.fow !== false && pr.volOn === true && pr.dofOn === true,
    mid: out.mid.visible === true && out.mid.passes[0] === 'VTTSSRPass',
    off: out.off.render === 0 && out.off.overlay === 0 && out.off.passes[0] === 'ScenePass',
    errors: out.errors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
