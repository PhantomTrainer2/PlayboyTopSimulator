// V5 pacote C — pedido 20: vaga-lumes suaves. Floresta (tem a camada de vaga-lumes) à noite e de dia; conta, em
// vários quadros da imagem final, pixels verde-amarelos saturados (as "bolas") e quantos acendem/apagam entre quadros.
// ORIG=fireflies para o "antes". Saída: pass (novo: poucos pixels de bola e quase nada de dia).
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeOrig } from './v5c_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const orig = await routeOrig(page);
  await joinAsGM(page, base);
  const Q = process.env.Q || 'alta', TAG = orig.length ? 'old' : 'new';
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('forest', { size: 'small', seed: 2 });
    for (let i = 0; i < m.entities.length; i += 200) await st.createEntities(m.entities.slice(i, i + 200));
    await st.updateScene(st.viewSceneId, { weather: m.scene.weather, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    const gl = app.engine.renderer.getContext();
    const grab = () => new Promise(res => app.engine.once('rendered', () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const b = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); res({ w, h, b }); }));
    const out = {};
    for (const [label, hour] of [['noite', 21.5], ['dia', 12]]) {
      await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': hour });
      await new Promise(r => setTimeout(r, 6000));
      app.cameras.setMode('orbit');
      app.engine.camera.position.set(6, 2.2, 9); app.cameras.controls.target.set(0, 1.2, 0); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 1500));
      // contribuição só dos vaga-lumes: mesmo quadro com a camada visível × escondida
      const ff = [...app.weather._ambientCache.values()].flatMap(fx => fx.layers || []).filter(l => l.name === 'fireflies').map(l => l.mesh);
      let px = 0, energy = 0, peak = 0;
      for (let k = 0; k < 10; k++) {
        // o mesmo instante redesenhado sem a camada (sem avançar o tempo: só os vaga-lumes mudam)
        const [A, B] = await new Promise(res => app.engine.once('rendered', () => { const rd = () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const b = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return { w, h, b }; }; const a = rd(); for (const o of ff) o.visible = false; app.engine.postfx.render(0, app.engine.elapsed); const c = rd(); for (const o of ff) o.visible = true; res([a, c]); }));
        for (let y = 0; y < A.h; y += 2) for (let x = 0; x < A.w; x += 2) { const i = (y * A.w + x) * 4; const d = Math.abs(A.b[i] - B.b[i]) + Math.abs(A.b[i + 1] - B.b[i + 1]) + Math.abs(A.b[i + 2] - B.b[i + 2]); if (d > 24) px++; energy += d; if (d > peak) peak = d; }
        await new Promise(r => setTimeout(r, 150));
      }
      const balls = px / 10, toggles = Math.round(energy / 10 / 1000);
      out[label] = { layers: ff.length, ballPx: Math.round(balls), energyK: toggles, peak };
    }
    return out;`, 300000);
  await page.screenshot({ path: `${outDir}/v5c_fireflies_${TAG}_dia.png` });
  const o = r.r || {};
  const pass = !!r.ok && (orig.length ? true : (o.dia?.ballPx ?? 1e9) < 60 && (o.noite?.ballPx ?? 1e9) < 90);
  return { pass, orig, r: r.ok ? o : r.e, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
