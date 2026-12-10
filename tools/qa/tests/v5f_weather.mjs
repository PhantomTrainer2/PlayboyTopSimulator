// V5 pacote F — item 45: chuva e neve NÃO entram nas casas (telhado, paredes, janelas) e a grama não nasce dentro.
// Casa moderna colocada num terreno de grama (como a ferramenta 🏠 faz: sem pintar terra embaixo).
//  - conta pixels de chuva DENTRO da casa (alvo HDR da cena, chuva ligada × desligada) com a oclusão nova (uCovOn=1)
//    e sem ela (uCovOn=0, como era antes) — câmera dentro da casa e de cima com o telhado oculto pelo mestre;
//  - caminho "sem chão molhado" (weather.wetGround desligado): a máscara de cobertura continua sendo feita;
//  - neve acumulada: some dentro da casa; grama: nenhuma lâmina dentro do piso. Prints.
import { mainEval, joinAsGM } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS);
  const out = {};
  const shot = async (name) => { await page.waitForTimeout(300); await page.screenshot({ path: `${outDir}/${name}.png` }); };
  out.setup = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    const Q = ${JSON.stringify(process.env.Q || '')};
    if (Q) { const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); f.app.engine.applyGraphics({ ...QUALITY_PRESETS[Q] }); }
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 11, 'environment.timeSpeed': 0, 'weather.type': 'none', 'weather.wind': [0.6, 0.2] });
    const { generateHouse } = await import('/js/engine/generators.js');
    const { TERRAIN_DEFAULTS } = await import('/js/engine/terrain.js');
    await st.createEntities([{ kind: 'terrain', ...TERRAIN_DEFAULTS(), size: 60, res: 121, center: [0, 0] }]);
    const h = generateHouse({ style: 'modern', material: 'plaster', width: 10.5, depth: 9, floors: 1, roof: 'gable', seed: 3, origin: [0, 0] });
    for (const e of h.entities) if (e.kind === 'light') e.animation = 'none';
    await st.createEntities(h.entities);
    // janela: tira a cortina (se houver) e garante a câmera longe das luzes de teto
    await f.sleep(7000);
    const v = f.app.scenes.viewsOf('terrain')[0];
    const { noGrassRect } = await import('/js/engine/terrain.js');
    const floors = Object.values(st.scene.entities).filter(e => e.primitive === 'floor').map(noGrassRect).filter(Boolean);
    let inside = 0, blades = 0;
    // V8: a grama vive nas camadas globais do anel (v.flora.layers[].off, 4 floats por instância), não mais em v.gch[].mesh
    for (const L of v.flora?.layers || []) { const off = L.off.array; for (let k = 0, n = L.geo.instanceCount; k < n; k++) { const x = off[k * 4], z = off[k * 4 + 1]; if (x > 1e6) continue; blades++; if (floors.some(q => Math.abs(x - q.cx) < q.hw - 0.05 && Math.abs(z - q.cz) < q.hd - 0.05)) inside++; } }
    return { size: h.size, grassBlades: blades, grassInside: inside, floors: floors.length };`, 120000)).r;
  await mainEval(page, `
    window.__w = {
      rt() { const P = window.vtt.engine.postfx; return P.ssrPass?.enabled ? P.ssrPass.beautyRenderTarget : P.scenePass.rt; },
      grab(rect) {
        const R = window.vtt.engine.renderer, rt = this.rt(), w = rt.width, h = rt.height;
        const u16 = rt.texture.type === 1016, buf = u16 ? new Uint16Array(w * h * 4) : new Uint8Array(w * h * 4);
        R.readRenderTargetPixels(rt, 0, 0, w, h, buf);
        const half = x => { const s = (x & 0x8000) ? -1 : 1, e = (x >> 10) & 0x1f, fr = x & 0x3ff; return e === 0 ? s * 2 ** -14 * fr / 1024 : e === 31 ? 0 : s * 2 ** (e - 15) * (1 + fr / 1024); };
        const x0 = Math.floor(rect[0] * w), x1 = Math.floor(rect[2] * w), y0 = Math.floor(rect[1] * h), y1 = Math.floor(rect[3] * h);
        const L = new Float32Array((x1 - x0) * (y1 - y0)); let k = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; const g = u16 ? (a => half(buf[a])) : (a => buf[a] / 255); L[k++] = 0.3 * g(i) + 0.59 * g(i + 1) + 0.11 * g(i + 2); }
        return L;
      },
      // fração de pixels da região que mudam com a chuva (média de vários quadros)
      async rainPixels(rect, covOn, frames = 8) {
        const app = window.vtt, st = app.store, f = window.__f;
        const set = on => { for (const fx of [...(app.weather._globalCache?.values?.() || [])]) for (const l of fx.layers) l.material.uniforms.uCovOn.value = on; };
        await st.updateScene(st.viewSceneId, { 'weather.type': 'none' }); await f.sleep(600); await f.frames(4);
        const off = this.grab(rect);
        await st.updateScene(st.viewSceneId, { 'weather.type': 'rain', 'weather.intensity': 1 }); await f.sleep(1500);
        set(covOn ? 1 : 0); await f.frames(3);
        let frac = 0;
        for (let n = 0; n < frames; n++) { await f.frames(2); const on = this.grab(rect); let c = 0; for (let i = 0; i < on.length; i++) if (Math.abs(on[i] - off[i]) > 0.02) c++; frac += c / on.length; }
        set(1);
        return +(frac / frames * 100).toFixed(2);
      },
    };`);

  // ---- 1) câmera dentro da casa (telhado visível), olhando o chão e as paredes
  out.inside = (await mainEval(page, `
    const f = window.__f, W = window.__w;
    f.cam(-1.5, 2.2, 1.8, 1.5, 0.4, -1.5);
    await f.sleep(2500);
    const rect = [0.1, 0.35, 0.9, 0.95];
    const after = await W.rainPixels(rect, true), before = await W.rainPixels(rect, false);
    return { before, after };`, 120000)).r;
  await shot('v5f_rain_inside');
  // ---- 2) telhado OCULTO pelo mestre (modo "só sombra"): antes a máscara ignorava o telhado escondido
  out.roofHidden = (await mainEval(page, `
    const f = window.__f, W = window.__w;
    await f.hideRoofs(true);
    f.cam(-1.5, 2.2, 1.8, 1.5, 0.4, -1.5);
    await f.sleep(2500);
    const rect = [0.1, 0.35, 0.9, 0.95];
    const after = await W.rainPixels(rect, true), before = await W.rainPixels(rect, false);
    return { before, after };`, 120000)).r;
  await mainEval(page, `const f = window.__f; f.cam(0.01, 16, 6, 0, 0, 0); await f.sleep(1500); await f.frames(10);`);
  await shot('v5f_rain_roof_hidden');
  // ---- 3) sem chão molhado (máscara feita pelo próprio clima) + câmera em 3ª pessoa perto da janela
  out.noWet = (await mainEval(page, `
    const f = window.__f, W = window.__w, st = f.app.store;
    await f.hideRoofs(false);
    await st.updateScene(st.viewSceneId, { 'weather.wetGround': { enabled: false } });
    f.cam(-1.5, 2.2, 1.8, 1.5, 0.4, -1.5);
    await f.sleep(1500);
    const after = await W.rainPixels([0.1, 0.35, 0.9, 0.95], true);
    return { after, coverOn: !!f.app.coverMask?.enabled };`, 120000)).r;
  await mainEval(page, `
    const f = window.__f, st = f.app.store;
    await f.hideRoofs(false);
    await st.updateScene(st.viewSceneId, { 'weather.type': 'rain', 'weather.intensity': 1, 'weather.wetGround': null });
    const win = Object.values(st.scene.entities).find(e => e.kind === 'window');
    const mx = (win.a[0] + win.b[0]) / 2, mz = (win.a[1] + win.b[1]) / 2;
    const nx = -Math.sign(mx) * (Math.abs(mx) > Math.abs(mz) ? 1 : 0), nz = -Math.sign(mz) * (Math.abs(mz) >= Math.abs(mx) ? 1 : 0);
    f.cam(mx + nx * 3.2, 1.7, mz + nz * 3.2, mx - nx * 2, 1.5, mz - nz * 2);
    await f.sleep(3000); await f.frames(10);`, 60000);
  await shot('v5f_rain_window');
  // ---- 4) neve acumulada: fora sim, dentro não (de cima, telhado oculto)
  out.snow = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'weather.type': 'snow', 'weather.intensity': 0.8, 'weather.snowCover': { enabled: true, maxHeight: 0.3, accumulateMinutes: 0.05, startedAt: Date.now() - 600000 } });
    f.cam(9, 15, 12, 0, 0, 0);
    await f.sleep(5000); await f.frames(20);
    return { amount: f.app.groundCover.snowAmount };`, 60000)).r;
  await shot('v5f_snow_house');
  await mainEval(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'weather.type': 'none', 'weather.snowCover': null });`);

  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !!(out.setup?.grassBlades > 1000 && out.setup.grassInside === 0
    && out.inside && out.inside.after < 0.3 && out.inside.before > out.inside.after * 4
    && out.roofHidden && out.roofHidden.after < 0.5 && out.roofHidden.before > out.roofHidden.after * 4
    && out.noWet?.coverOn && out.noWet.after < 0.3 && !out.errors.length);
  return out;
};
