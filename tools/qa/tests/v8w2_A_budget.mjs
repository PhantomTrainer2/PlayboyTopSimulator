// V7 pacote U-perf: atribuição das draw calls do cyberpunk por primitiva (vista de cima / meia / rua).
// Conta malhas visíveis (cadeia visible + layers + frustum) e as agrupa pela primitiva da entidade-dona.
// SIZE=large SEED=4 Q=alta node run.mjs http://localhost:3410 tests/v7ub_attr.mjs out/v7ub
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  let out0Info = {};
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', TAG = process.env.TAG || 'x';
  const TYPE = process.env.TYPE || 'cyberpunk';
  // TRAFFIC=0: mede o mapa sem o tráfego de carros (o baseline af8b62f não tem tráfego; os carros variam por execução)
  if (process.env.TRAFFIC === '0') await mainEval(page, `await window.__t.app.socket.request('room.settings', { changes: { 'cyberAtmos.traffic': false } }, 20000); return 1;`, 60000);
  await mainEval(page, `window.__cyNoStation = ${process.env.NOSTN === '1'}; window.__cyNoFx = ${process.env.NOFX === '1'}; window.__cyNoLed = ${process.env.NOLED === '1'}; window.__cyNoRefl = ${process.env.NOREFL === '1'}; window.__cyNoRes = ${process.env.NORES === '1'}; await window.__t.quality('${Q}'); ${process.env.LOTS === "1" ? "window.vtt.engine.applyGraphics({ staticLots: true, instancing: true });" : ""} await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 60000);
  // A/B de orçamento: NOWALK=1 desliga becos, passarelas e escadas de incêndio (flags temporárias do gerador)
  if (process.env.NOWALK === '1') await mainEval(page, 'window.__cyNoWalk = true; window.__cyNoAlley = true; return 1;', 60000);
  const g = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    // V7 (U): a criacao de cidade grande passa de 15 s nesta maquina (SwiftShader): folga para os lotes
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    // V7 (Z): tempo de criação e nº de entidades gravados na saída (só medição)
    const T0 = performance.now();
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const createMs = Math.round(performance.now() - T0);
    const m = g.map, E = m.entities;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const props = E.filter(e => e.kind === 'prop');
    const street = props.filter(p => p.primitive === 'floor' && /Rua|Avenida/.test(p.name || '') && Math.max(p.params.w, p.params.d) > 30)[0];
    window.__t.bounds = m.scene.bounds; window.__t.street = street ? { x: street.position[0], z: street.position[2], w: street.params.w, d: street.params.d } : null;
    return { n: E.length, nNoVeh: E.filter(e => !/^veh:/.test(e.primitive || '')).length, createMs, bounds: m.scene.bounds.size };
  `, 600000);
  if (!g.r) return { pass: false, e: String(g.e).slice(0, 400) };
  out0Info = g.r;
  await page.waitForTimeout(+(process.env.WAIT || 25000));
  const b = await mainEval(page, `return { b: window.__t.bounds, s: window.__t.street };`, 240000);
  const B = b.r.b, S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
  const st = b.r.s || { x: cx, z: cz, w: 8, d: 8 };
  const along = st.w >= st.d ? [1, 0] : [0, 1];
  const L = Math.min(Math.max(st.w, st.d) / 2 - 3, 25);
  // V7 (Z, diagnóstico): NEAR=n reduz a distância de interior do cityLod (limite superior do ganho; não é padrão)
  if (process.env.NEAR) await mainEval(page, `window.__t.app.cityLod?.set({ near: ${+process.env.NEAR} }); await window.__t.sleep(2500); return 1;`, 60000);
  const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6], street: [st.x - along[0] * L, 1.7, st.z - along[1] * L, st.x + along[0] * 10, 1.6, st.z + along[1] * 10] };
  const out = { SIZE, SEED, Q, TYPE, TAG, n: out0Info.n, nNoVeh: out0Info.nNoVeh, createMs: out0Info.createMs, views: {}, pass: false };
  for (const [k, c] of Object.entries(VIEWS)) {
    await mainEval(page, `window.__t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await window.__t.sleep(2500); return 1;`, 300000);
    const r = await mainEval(page, `
      const THREE = await import('three');
      const app = window.__t.app, cam = app.engine.camera, sc = app.engine.scene, E = app.store.scene?.entities || {};
      cam.updateMatrixWorld(); const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      const by = {}; let total = 0, visMeshes = 0; const sph = new THREE.Sphere();
      sc.updateMatrixWorld();
      const visit = (o, owner, ownerKey) => {
        if (o.userData && o.userData.entityId !== undefined) { owner = o.userData.entityId; }
        if (o.isMesh && o.visible !== false) {
          visMeshes++;
          if (o.layers.test(cam.layers) && o.frustumCulled !== false) {
            if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
            sph.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
            if (fr.intersectsSphere(sph)) {
              total++;
              const e = owner != null ? E[owner] : null;
              const key = e ? (e.primitive || e.kind) : (o.parent?.name || o.type || 'sem-dono');
              by[key] = (by[key] || 0) + 1;
            }
          }
        }
        for (const c of o.children) if (c.visible !== false) visit(c, owner);
      };
      visit(sc, null);
      const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 25);
      
      const totalNoVeh = Object.entries(by).filter(([k]) => !/^veh:/.test(k)).reduce((a, [, v]) => a + v, 0);
      return { total, totalNoVeh, visMeshes, top, shadowLights: app.engine.scene.children.length && (() => { let n = 0; sc.traverse(o => { if (o.isLight && o.castShadow) n++; }); return n; })() };
    `, 120000);
    const m1 = (await mainEval(page, `const t = window.__t; const R = t.app.engine.renderer; const m = await t.measure(60); R.shadowMap.enabled = false; const m2 = await t.measure(60); R.shadowMap.enabled = true; return { calls: m.calls, callsNoSh: m2.calls, frame: m.frame, frameNoSh: m2.frame };`, 240000)).r;
    // V7 (U-bairros, rodada 3): `calls` (acima) conta só dentro de postfx.render. O g-buffer do GTAO (e o pré-passe da água)
    // roda ANTES, em engine.preRender, e a cidade com água na tela o faz ali: fora da conta. `callsFull` conta o quadro
    // inteiro (reset no início do preRender, leitura depois do composer); `callsPre` é a parte que roda antes do composer.
    const mf = (await mainEval(page, `
      const t = window.__t, app = t.app, R = app.engine.renderer, P = app.engine.postfx, E = app.engine;
      const full = [], pre = []; const origRender = P.render;
      const hA = () => { R.info.autoReset = false; R.info.reset(); };
      const hB = () => { pre.push(R.info.render.calls); };
      P.render = function (...a) { const r = origRender.apply(this, a); full.push(R.info.render.calls); return r; };
      E.preRender.unshift(hA); E.preRender.push(hB);
      try { for (let i = 0; i < 60; i++) await new Promise(r => requestAnimationFrame(r)); }
      finally { P.render = origRender; E.preRender.splice(E.preRender.indexOf(hA), 1); E.preRender.splice(E.preRender.indexOf(hB), 1); R.info.autoReset = true; }
      const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
      return { callsFull: med(full), callsPre: med(pre), nFull: full.length };
    `, 240000));
    out.views[k] = Object.assign({}, r.r, m1, mf.r || {});
    await page.screenshot({ path: `${outDir}/e_${TAG}_${k}.png` });
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  out.pass = Object.values(out.views).every(v => v && v.total > 0);
  return out;
};
