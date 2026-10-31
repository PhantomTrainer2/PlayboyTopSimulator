// V5 pacote C — pedidos 10 (GTAO "atravessando" tokens) e 11a (quadrado do token no SSR).
// Cena: piso polido (SSR), parede, barril e caixote atrás de dois tokens (billboards com recorte por alfa).
// A/B na MESMA sessão: o PostFX de antes (/__orig/js/engine/postfx.js, edições do pacote C desfeitas) × o atual.
// Mede: (a) quanto o GTAO escurece o miolo do token (AO ligado × desligado); (b) no g-buffer do SSR, a normal e o
// "metal" num ponto transparente do retângulo do token (deve ser o piso atrás, não o token). Prints em out/.
// Env: Q (ultra). Saída: pass.
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeOrigAlias, KEEP_SSR } from './v5c_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await routeOrigAlias(page, base);
  await joinAsGM(page, base);
  const Q = process.env.Q || 'ultra';
  const setup = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    ${KEEP_SSR}
    const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    await st.createEntities([
      createEntity('prop', { name: 'Piso polido', primitive: 'box', position: [0, 0, 0], scale: [10, 0.04, 10], material: { preset: 'polished', color: '#5b6470' } }),
      createEntity('wall', { a: [-4, -2], b: [4, -2], height: 3, thickness: 0.2 }),
      createEntity('wall', { a: [-4, -2], b: [-4, 3], height: 3, thickness: 0.2 }),
      ...primitiveEntities('pack:barrel-wine', [-1.2, 0, -1.4]),
      ...primitiveEntities('pack:crate-wood', [1.4, 0, -1.5]),
      createEntity('token', { name: 'Herói', position: [-0.3, 0.04, -0.9] }),
      createEntity('token', { name: 'Ana', position: [1.2, 0.04, 0.6] }),
    ]);
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    await new Promise(r => setTimeout(r, 7000));
    app.cameras.setMode('orbit');
    app.engine.camera.position.set(0.6, 1.6, 4.2);
    app.cameras.controls.target.set(0, 0.9, -1); app.cameras.controls.update();
    const THREE = await import('three');
    window.__mods = { new: await import('/js/engine/postfx.js'), old: await import('/__orig/js/engine/postfx.js') };
    window.__use = (k) => {
      const E = app.engine, P = E.postfx, g = P._grade || {}, sel = P.ssrSelects;
      P.dispose();
      E.postfx = new window.__mods[k].PostFX(E.renderer, E.scene, E.camera, E.settings);
      E.postfx.setGrade(g); E.postfx.setSSRSelects(sel); E.resize();
      app.scenes.captureProbes(true);
    };
    const gl = app.engine.renderer.getContext();
    // última imagem na tela (lida logo depois do quadro)
    window.__grab = () => new Promise(res => app.engine.once('rendered', () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const b = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); res({ w, h, b }); }));
    const tok = n => app.scenes.tokens().find(v => v.e.name === n);
    // ponto do mundo → pixel (origem embaixo, como o readPixels)
    window.__px = (p, w, h) => { const v = p.clone().project(app.engine.camera); return [Math.round((v.x * 0.5 + 0.5) * w), Math.round((v.y * 0.5 + 0.5) * h)]; };
    window.__tok = tok;
    return { ana: !!tok('Ana'), heroi: !!tok('Herói') };`, 200000);
  const res = {};
  for (const mode of ['old', 'new']) {
    res[mode] = (await mainEval(page, `
      const app = window.vtt, THREE = await import('three');
      window.__use('${mode}');
      await new Promise(r => setTimeout(r, 2000));
      const P = app.engine.postfx, R = app.engine.renderer;
      // (a) GTAO: diferença média no miolo dos dois tokens, AO ligado × desligado
      const region = (img, v) => { const c = v.root.position.clone().add(new THREE.Vector3(0, 0.8, 0)); const [cx, cy] = window.__px(c, img.w, img.h); const e = window.__px(v.root.position.clone().add(new THREE.Vector3(0.28, 1.25, 0)), img.w, img.h); const rx = Math.abs(e[0] - cx), ry = Math.abs(e[1] - cy); return { cx, cy, rx, ry }; };
      const toks = [window.__tok('Ana'), window.__tok('Herói')];
      const A = await window.__grab(); P.gtaoPass.enabled = false; await new Promise(r => requestAnimationFrame(r)); const B = await window.__grab(); P.gtaoPass.enabled = true;
      const aoDiff = toks.map(v => { const g = region(A, v); let s = 0, n = 0; for (let y = g.cy - g.ry; y <= g.cy + g.ry; y += 2) for (let x = g.cx - g.rx; x <= g.cx + g.rx; x += 2) { const i = (y * A.w + x) * 4; s += Math.abs(A.b[i] - B.b[i]) + Math.abs(A.b[i + 1] - B.b[i + 1]) + Math.abs(A.b[i + 2] - B.b[i + 2]); n++; } return +(s / n).toFixed(2); });
      // (b) SSR: canto transparente do retângulo do token Ana (fora do disco), sobre o piso
      await new Promise(r => setTimeout(r, 300));
      const ssr = P.ssrPass;
      let gbuf = null;
      if (ssr?.enabled) {
        const v = window.__tok('Ana'), rt = ssr.normalRenderTarget;
        const corner = v.root.position.clone().add(new THREE.Vector3(0.44, 0.07, 0.02));
        const [x, y] = window.__px(corner, rt.width, rt.height);
        const H = new Uint16Array(4); R.readRenderTargetPixels(rt, x, y, 1, 1, H);
        const h2f = h => { const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff; return e === 0 ? s * Math.pow(2, -14) * (f / 1024) : s * Math.pow(2, e - 15) * (1 + f / 1024); };
        const n = new THREE.Vector3(h2f(H[0]) * 2 - 1, h2f(H[1]) * 2 - 1, h2f(H[2]) * 2 - 1).normalize();
        const up = new THREE.Vector3(0, 1, 0).transformDirection(app.engine.camera.matrixWorldInverse);
        const M = new Uint16Array(4); R.readRenderTargetPixels(ssr.metalnessRenderTarget, x, y, 1, 1, M);
        gbuf = { px: [x, y], normalDotFloor: +n.dot(up).toFixed(3), metal: +h2f(M[0]).toFixed(2) };
      }
      return { ssr: !!ssr?.enabled, ao: !!P.gtaoPass, aoDiff, gbuf };`, 120000));
    await page.screenshot({ path: `${outDir}/v5c_tok_${mode}_${Q}.png`, clip: { x: 300, y: 100, width: 900, height: 700 } });
  }
  // DEBUG=5 (normais) ou 7 (metal): print da saída de depuração do SSR com o PostFX atual
  if (process.env.DEBUG) {
    await mainEval(page, `const P = window.vtt.engine.postfx; if (P.ssrPass) P.ssrPass.output = ${Number(process.env.DEBUG)}; await new Promise(r => setTimeout(r, 800)); return 1;`);
    await page.screenshot({ path: `${outDir}/v5c_tok_debug${process.env.DEBUG}_${Q}.png`, clip: { x: 300, y: 100, width: 900, height: 700 } });
  }
  const o = res.old.r || {}, n = res.new.r || {};
  const wantSSR = Q === 'ultra';
  const pass = !!n.ao && n.aoDiff?.every(d => d < 2.5) && (!wantSSR || (!!n.ssr && n.gbuf?.normalDotFloor > 0.9 && n.gbuf?.metal > 0.5));
  return { pass, Q, setup: setup.r ?? setup.e, old: o, new: n, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
