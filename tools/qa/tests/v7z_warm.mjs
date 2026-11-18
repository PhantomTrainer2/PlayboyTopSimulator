// Pacote K (aquecimento progressivo): (A) a cena de entrada assenta (overlay "Preparando gráficos…" no carregamento);
// (B) troca de preset (Q, padrão ultra) passa pelo overlay e assenta; (C) 1º token depois do assentamento: programas
// novos e pior quadro; (D) com preWarm desligado, a troca de preset NÃO mostra overlay e conta como pulada.
// pass = (A) e (B) assentam em <= 60 s, (C) <= 3 programas e pior quadro < 100 ms, (D) sem overlay e skipped >= 1.
import { mainEval, joinAsGM } from '../lib.mjs';
const settle = `
  const waitSettle = async (limit) => {
    const t0 = performance.now(); let sawOverlay = false, sawOverlayAt = null;
    while (performance.now() - t0 < limit) {
      await new Promise(r => setTimeout(r, 250));
      if (document.querySelector('.warm-overlay')) { sawOverlay = true; if (sawOverlayAt == null) sawOverlayAt = Math.round(performance.now() - t0); }
      const w = window.__vttWarm;
      if (w && w.mode === 'idle' && w.pending === 0) { await new Promise(r => setTimeout(r, 1500)); if (window.__vttWarm.mode === 'idle' && window.__vttWarm.pending === 0) return { settledMs: Math.round(performance.now() - t0), sawOverlay, sawOverlayAt }; }
    }
    return { settledMs: null, sawOverlay, sawOverlayAt };
  };`;
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const Q = process.env.Q || 'ultra';
  const out = {};
  out.A_entrada = (await mainEval(page, `${settle}
    const w0 = window.__vttWarm || {};
    const r = await waitSettle(60000);
    return { ...r, overlayMsFromJoin: window.__vttWarm?.overlayMs ?? null, lastRequest: window.__vttWarm?.lastRequest, programs: window.vtt.engine.renderer.info.programs.length };`, 90000)).r;
  out.B_troca = (await mainEval(page, `${settle}
    const app = window.vtt; const R = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...R.QUALITY_PRESETS[${JSON.stringify(Q)}], preset: ${JSON.stringify(Q)} });
    const r = await waitSettle(60000);
    return { ...r, overlayMs: window.__vttWarm?.overlayMs ?? null, programsAtDone: window.__vttWarm?.programsAtDone ?? null, programs: app.engine.renderer.info.programs.length };`, 90000)).r;
  out.C_token = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const p0 = app.engine.renderer.info.programs.length;
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 800));
    const before = ts.length;
    await st.createEntities([createEntity('token', { name: 'A', position: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 2500));
    stop = true;
    const post = ts.slice(before);
    return { newPrograms: app.engine.renderer.info.programs.length - p0, postMax: Math.round(Math.max(...post)), slow: post.filter(x => x > 100).length };`, 60000)).r;
  out.D_desligado = (await mainEval(page, `
    const app = window.vtt; const R = await import('/js/engine/renderer.js');
    const before = window.__vttWarm?.skipped ?? 0;
    app.engine.applyGraphics({ ...app.engine.settings, preWarm: false });
    // K6: o preset de D tem de ser DIFERENTE do já aplicado em B (a assinatura de programas só muda com o preset);
    // com Q=media, D repetia 'media' e nenhum pedido era feito, por isso skippedDelta ficava 0 e o teste falhava.
    const alt = ${JSON.stringify(Q)} === 'media' ? 'alta' : 'media';
    app.engine.applyGraphics({ ...R.QUALITY_PRESETS[alt], preset: alt });
    await new Promise(r => setTimeout(r, 1500));
    return { overlayShown: !!document.querySelector('.warm-overlay'), skippedDelta: (window.__vttWarm?.skipped ?? 0) - before };`, 30000)).r;
  await page.screenshot({ path: `${outDir}/v7z_warm.png` });
  out.pass = out.A_entrada?.settledMs != null && out.B_troca?.settledMs != null
    && out.C_token?.newPrograms <= 3 && out.C_token?.postMax < 100
    && out.D_desligado?.overlayShown === false && out.D_desligado?.skippedDelta >= 1;
  return out;
};
