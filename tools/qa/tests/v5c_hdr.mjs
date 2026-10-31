// V5 pacote C — pedidos 8 (borrões rosa/coloridos em veículos e arbustos) e 105 (bola de luz no para-brisa).
// Causa: picos especulares do sol em vidro/verniz (centenas no alvo HDR) e, perto de luzes, valores acima do limite
// do half-float (65504 → Inf/NaN por canal). O bloom espalhava em "bolas" e o tone mapping zerava o canal estourado
// (verde estourado → rosa). A/B na MESMA sessão: PostFX de antes × atual, com:
//  - "brilho": nº de pixels quase brancos em volta do sedã com o sol batendo no vidro (bola de luz);
//  - sonda "estouro": um quadradinho que escreve G = 1e30 (no D3D11 satura em 65504; em outros drivers vira Inf)
//    — antes o bloom fazia uma bola verde que cobria metade da tela;
//  - sonda NaN: um quadradinho 0/0 — o bloom não pode espalhar um borrão em volta.
// Env: Q (ultra), HOUR (16). Saída: pass.
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeOrigAlias, KEEP_SSR, HELPERS } from './v5c_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await routeOrigAlias(page, base);
  await joinAsGM(page, base);
  const Q = process.env.Q || 'ultra', HOUR = Number(process.env.HOUR || 16);
  const setup = await mainEval(page, `
    const app = window.vtt, st = app.store, THREE = await import('three');
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    ${KEEP_SSR}
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const m = generateMap('village', { size: 'small', seed: 5 });
    for (let i = 0; i < m.entities.length; i += 200) await st.createEntities(m.entities.slice(i, i + 200));
    const C = [3, 0, 3];
    await st.createEntities([
      ...primitiveEntities('veh:sedan', [C[0], 0, C[2]], { rotY: 0.6 }),
      ...primitiveEntities('veh:police', [C[0] + 5, 0, C[2] - 1], { rotY: 2.2 }),
      ...primitiveEntities('veh:sports', [C[0] - 5, 0, C[2] + 1], { rotY: -1.1, data: { params: { color: '#d81b60' } } }),
      ...primitiveEntities('pack:bush', [C[0] + 2, 0, C[2] + 4]), ...primitiveEntities('pack:bush', [C[0], 0, C[2] - 4]),
      createEntity('token', { name: 'Herói', position: [C[0] + 1.5, 0, C[2] + 2.5] }),
    ]);
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': ${HOUR}, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    await new Promise(r => setTimeout(r, 10000));
    const a = 270 * Math.PI / 180;
    app.cameras.setMode('orbit');
    app.engine.camera.position.set(C[0] + Math.cos(a) * 7, 3.2, C[2] + Math.sin(a) * 7);
    app.cameras.controls.target.set(C[0], 0.8, C[2]); app.cameras.controls.update();
    // sondas: estouro de canal (G = 1e30 → Inf no half-float) e NaN
    const zero = { value: 0 };
    const probe = (frag, x) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.35, 0.35), new THREE.ShaderMaterial({ uniforms: { uZero: zero }, vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float uZero; void main(){ ' + frag + ' }', toneMapped: false })); p.position.set(C[0] + x, 2.6, C[2] - 3.2); p.lookAt(app.engine.camera.position); p.userData.noAO = true; app.engine.scene.add(p); p.updateMatrixWorld(true); return p; };
    window.__probes = { inf: probe('gl_FragColor = vec4(1.0, 1e30 + uZero, 1.0, 1.0);', -1.6), nan: probe('float z = uZero; gl_FragColor = vec4(vec3(z / z), 1.0);', 1.6) };
    window.__mods = { new: await import('/js/engine/postfx.js'), old: await import('/__orig/js/engine/postfx.js') };
    window.__use = (k) => { const E = app.engine, P = E.postfx, g = P._grade || {}, sel = P.ssrSelects; P.dispose(); E.postfx = new window.__mods[k].PostFX(E.renderer, E.scene, E.camera, E.settings); E.postfx.setGrade(g); E.postfx.setSSRSelects(sel); E.resize(); app.scenes.captureProbes(true); };
    const gl = app.engine.renderer.getContext();
    window.__grab = () => new Promise(res => app.engine.once('rendered', () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const b = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); res({ w, h, b }); }));
    window.__px = (p, w, h) => { const v = p.clone().project(app.engine.camera); return [Math.round((v.x * 0.5 + 0.5) * w), Math.round((v.y * 0.5 + 0.5) * h)]; };
    window.__car = new THREE.Vector3(C[0], 1.2, C[2]);
    ${HELPERS}`, 300000);
  const res = {};
  for (const mode of ['old', 'new']) {
    res[mode] = (await mainEval(page, `
      const app = window.vtt;
      window.__use('${mode}');
      await new Promise(r => setTimeout(r, 2500));
      const I = await window.__grab(), at = (x, y) => { const i = (y * I.w + x) * 4; return [I.b[i], I.b[i + 1], I.b[i + 2]]; };
      // bola de luz: pixels quase brancos num raio em volta do carro
      const [cx, cy] = window.__px(window.__car, I.w, I.h), R = Math.round(I.h * 0.22);
      let white = 0, n = 0;
      for (let y = cy - R; y < cy + R; y += 2) for (let x = cx - R; x < cx + R; x += 2) { if (x < 0 || y < 0 || x >= I.w || y >= I.h) continue; const c = at(x, y); n++; if (c[0] > 245 && c[1] > 245 && c[2] > 245) white++; }
      const P = window.__probes;
      const pc = o => { const [x, y] = window.__px(o.position, I.w, I.h); return at(x, y); };
      // anel em volta da sonda NaN: o bloom não pode ter espalhado (antes: borrão)
      const ring = o => { const [x, y] = window.__px(o.position, I.w, I.h); const r = Math.round(I.h * 0.05); const cs = [at(x + r, y), at(x - r, y), at(x, y + r), at(x, y - r)]; return cs; };
      const scan = window.__v5c.scan(64);
      return { ssr: !!app.engine.postfx.ssrPass?.enabled, whitePct: +(100 * white / n).toFixed(2), probeInf: pc(P.inf), probeNaN: pc(P.nan), ringNaN: ring(P.nan), hdr: { nan: scan.nan, inf: scan.inf, hot: scan.hot, max: scan.max } };`, 120000));
    await page.screenshot({ path: `${outDir}/v5c_hdr_${mode}_${Q}.png` });
  }
  const o = res.old.r || {}, n = res.new.r || {};
  // a sonda estourada (G no teto do half-float) não pode mais cegar a tela; picos reais do vidro idem
  const pass = n.whitePct < Math.max(0.5, (o.whitePct || 0) * 0.6) && n.hdr.nan === 0;
  return { pass, Q, setup: setup.ok ? 1 : setup.e, old: o, new: n, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8) };
};
