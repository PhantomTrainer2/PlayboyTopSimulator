// V7 pacote P (item 4): o que pesa no preset "médio"/"alta" num mapa grande — A/B na mesma sessão, alternando
// ajustes gráficos em blocos (3 rodadas), com CPU do laço e GPU (consulta de tempo). MAP=city SIZE=medium Q=media
// VIEW=top|street (câmera tática de cima ou rente à rua) W/H = tamanho da janela (padrão 1920×1080).
import { mainEval, joinAsGM, P_HELPERS, genMap } from './v7p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const MAP = process.env.MAP || 'city', SIZE = process.env.SIZE || 'medium', Q = process.env.Q || 'media';
  await page.setViewportSize({ width: Number(process.env.W || 1920), height: Number(process.env.H || 1080) });
  await joinAsGM(page, base);
  await mainEval(page, `${P_HELPERS} await __p.quality(${JSON.stringify(Q)}); return 1;`);
  const out = { MAP, SIZE, Q };
  out.gen = await genMap(page, MAP, SIZE);
  // câmera: de cima (tática, como o jogador arrastando) ou rente à rua (3ª pessoa)
  out.cam = (await mainEval(page, `
    const app = window.vtt, b = app.store.scene.bounds, cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
    app.cameras.setMode('orbit');
    if (${JSON.stringify(process.env.VIEW || 'top')} === 'street') { app.engine.camera.position.set(cx + 6, 2.2, cz + 9); app.cameras.controls.target.set(cx - 10, 1.4, cz - 20); }
    else { app.engine.camera.position.set(cx + 14, 22, cz + 18); app.cameras.controls.target.set(cx, 0, cz); }
    app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 4000));
    return { w: app.engine.renderer.domElement.width, h: app.engine.renderer.domElement.height, pr: app.engine.renderer.getPixelRatio() };`)).r;
  const VARIANTS = JSON.parse(process.env.VARS || 'null') || {
    padrao: {},
    semMSAA: { msaa: 0 },
    semSombras: { shadows: false },
    semBloom: { bloom: false },
    semFachos: { lightBeams: false },
    semRastro: { inkTrails: false },
    sombra512: { shadowRes: 512 },
  };
  const res = {};
  for (let round = 0; round < 3; round++) {
    for (const [name, cfg] of Object.entries(VARIANTS)) {
      const r = (await mainEval(page, `
        ${P_HELPERS}
        const app = window.vtt, g = app.engine;
        window.__qaBase ||= { ...g.settings };
        g.applyGraphics({ ...window.__qaBase, ...${JSON.stringify(cfg)} });
        await __p.sleep(1200);
        return await __p.measure(2500);`, 60000)).r;
      (res[name] ||= []).push(r);
    }
  }
  await mainEval(page, `window.vtt.engine.applyGraphics({ ...window.__qaBase }); return 1;`);
  const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
  for (const [k, arr] of Object.entries(res)) out[k] = { fps: med(arr.map(x => x.fps)), loopMs: med(arr.map(x => x.loopMs)), renderMs: med(arr.map(x => x.renderMs)), gpuMs: med(arr.map(x => x.gpuMs ?? -1)), p95: med(arr.map(x => x.p95)), calls: arr[0].calls };
  await page.screenshot({ path: `${outDir}/v7p_gfx_${process.env.VIEW || 'top'}.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  return out;
};
