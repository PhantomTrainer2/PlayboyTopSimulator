// V7 pacote P (itens 4 e 5): as otimizações dão o MESMO resultado que o código antigo, no app de verdade.
// Compara, numa cidade gerada com jogadora de verdade: polígonos de visão e de luz (incremental + grade) contra a
// função antiga com os segmentos atuais — inclusive depois de abrir uma porta perto —, quem a jogadora vê, colisão
// (cápsula), altura do chão (índice espacial), oclusão do som, cache do myTokens e
// fotos da água com/sem o recorte do pré-passe. MAP=city SIZE=small
import { mainEval, P_HELPERS, setupRoom, camOnToken } from './v7p_lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  const R = await setupRoom({ page, browser, base, msgs, map: process.env.MAP || 'city', size: process.env.SIZE || 'small' });
  const P = R.P;
  out.gen = R.gen;
  const tid = JSON.stringify(R.tokenId);
  // ---------------------------------------------------------------- visão (jogadora)
  const visCheck = () => mainEval(P.page, `
    const app = window.vtt, V = app.vision, G = await import('/js/shared/geometry.js');
    for (let i = 0; i < 10; i++) await new Promise(r => requestAnimationFrame(r));
    const s = V.sourcePolys[0];
    if (!s) return { err: 'sem fonte' };
    const segs = app.scenes.segments;
    const eye = s.oy + 1.5, my = segs.filter(x => x.vision && (x.bottom ?? 0) <= eye && (x.top ?? 99) >= s.oy + 0.4);
    const old = G.visibilityPolygon(s.ox, s.oz, my, s.range);
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let diff = 0, n = 0;
    for (let k = 0; k < 3000; k++) { const x = s.ox + (rnd() * 2 - 1) * s.range, z = s.oz + (rnd() * 2 - 1) * s.range; n++; if (G.pointInPolygon(x, z, old) !== G.pointInPolygon(x, z, s.poly)) diff++; }
    const lSegs = segs.filter(x => x.light);
    let ldiff = 0, ln = 0, lights = 0;
    for (const l of V.lightPolys.slice(0, 60)) {
      lights++;
      const o = G.visibilityPolygon(l.x, l.z, lSegs, l.radius, l.dir ? { dir: l.dir, angle: l.angle } : {});
      for (let k = 0; k < 150; k++) { const x = l.x + (rnd() * 2 - 1) * l.radius, z = l.z + (rnd() * 2 - 1) * l.radius; ln++; if (G.pointInPolygon(x, z, o) !== G.pointInPolygon(x, z, l.poly)) ldiff++; }
    }
    // quem a jogadora vê: mesmo critério do código antigo (polígono + iluminado)
    const gl = V.globalLight();
    const isLitOld = (x, z) => gl > 0.35 || V.lightPolys.some(l => Math.hypot(x - l.x, z - l.z) <= l.radius * 0.92 && G.pointInPolygon(x, z, l.poly));
    let tokDiff = 0, toks = 0, seen = 0;
    for (const v of app.scenes.tokens()) {
      if (v.e.id === s.id) continue;
      toks++;
      const x = v.displayPos.x, z = v.displayPos.z;
      const vis = Math.abs(v.displayPos.y - s.oy) <= 2.4 && Math.hypot(x - s.ox, z - s.oz) <= s.range && G.pointInPolygon(x, z, old) && isLitOld(x, z);
      if (vis) seen++;
      if (vis !== v.root.visible) tokDiff++;
    }
    return { polyPts: s.poly.length / 2, oldPts: old.length / 2, diff, n, lights, ldiff, ln, toks, seen, tokDiff, segs: segs.length };`, 60000).then(r => r.ok ? r.r : r);
  out.vision0 = await visCheck();
  // abre a porta fechada mais perto da jogadora (o mestre) e confere de novo (invalidação só perto do que mudou)
  out.door = (await mainEval(page, `
    const app = window.vtt, v = app.scenes.view(${tid}), p = v.displayPos;
    const doors = app.scenes.viewsOf('door').map(d => d.e).filter(e => e.state === 'closed' && !e.locked).map(e => ({ e, d: Math.hypot((e.a[0] + e.b[0]) / 2 - p.x, (e.a[1] + e.b[1]) / 2 - p.z) })).sort((a, b) => a.d - b.d);
    const d = doors[0];
    if (!d) return null;
    await app.store.updateEntity(d.e.id, { state: 'open' });
    await new Promise(r => setTimeout(r, 1500));
    return { id: d.e.id, dist: +d.d.toFixed(1), state: app.store.entity(d.e.id).state };`, 30000)).r;
  await P.page.waitForTimeout(1500);
  out.vision1 = await visCheck();
  // jogadora anda (3ª pessoa, por código) e confere de novo no lugar novo
  await mainEval(P.page, `const app = window.vtt, v = app.scenes.view(${tid}); v.displayPos.x += 3.1; v.targetPos.copy(v.displayPos); await new Promise(r => setTimeout(r, 600)); return 1;`);
  out.vision2 = await visCheck();
  // ---------------------------------------------------------------- colisão, chão, som (jogadora)
  out.phys = (await mainEval(P.page, `
    const app = window.vtt, G = await import('/js/shared/geometry.js'), ph = app.physics, sc = app.scenes;
    const e = app.store.entity(${tid});
    // a versão antiga da cápsula (todos os segmentos da cena)
    const oldConstrain = (entity, from, to) => {
      const r = ph.radiusOf(entity), h = entity.collider?.height ?? 1.7, y = Math.min(from[1], to[1]), segs = sc.segments;
      let res = G.sweepCapsule(from[0], from[2], to[0], to[2], r, segs, y, y + h);
      const dx = to[0] - from[0], dz = to[2] - from[2], want = Math.hypot(dx, dz);
      if (res.blocked && want > 0.02) {
        const gain = p => ((p.x - from[0]) * dx + (p.z - from[2]) * dz) / want;
        let best = res, bestGain = gain(res);
        for (const a of [0.35, -0.35, 0.7, -0.7]) { const c = Math.cos(a), s = Math.sin(a); const alt = G.sweepCapsule(from[0], from[2], from[0] + dx * c - dz * s, from[2] + dx * s + dz * c, r, segs, y, y + h); const g = gain(alt) * 0.98; if (g > bestGain + 0.005) { best = alt; bestGain = g; } }
        res = best;
      }
      return [res.x, to[1], res.z, res.blocked];
    };
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // pontos perto de paredes (no meio de segmentos de colisão)
    const ms = sc.segments.filter(s => s.move);
    let cDiff = 0, cBlocked = 0, cN = 0, hDiff = 0, hN = 0, hMax = 0, oDiff = 0, oN = 0, oSame = 0;
    const rc = new (await import('three')).Raycaster(), V3 = (await import('three')).Vector3;
    const oldHeight = (x, z, fromY) => {
      rc.set(new V3(x, fromY, z), new V3(0, -1, 0)); rc.near = 0; rc.far = fromY + 10;
      const hits = rc.intersectObjects(sc.surfaces(), true);
      let y = 0; for (const h of hits) if (h.object === sc.ground || sc.isVisibleObject(h.object)) { y = h.point.y; break; }
      for (const fn of sc.heightHooks) { try { const r = fn(x, z, fromY, y, null); if (Number.isFinite(r)) y = r; } catch { } }
      return y;
    };
    for (let k = 0; k < 400; k++) {
      const s = ms[Math.floor(rnd() * ms.length)];
      const t = rnd(), cx = s.a[0] + (s.b[0] - s.a[0]) * t, cz = s.a[1] + (s.b[1] - s.a[1]) * t;
      const ang = rnd() * Math.PI * 2, d0 = 0.3 + rnd() * 0.8;
      const y0 = (s.bottom ?? 0) + 0.02;
      const from = [cx + Math.cos(ang) * d0, y0, cz + Math.sin(ang) * d0];
      const to = [cx - Math.cos(ang) * d0 * 0.8, y0, cz - Math.sin(ang) * d0 * 0.8];
      const a = ph.constrain(e, from, to), b = oldConstrain(e, from, to);
      cN++; if (a.blocked) cBlocked++;
      if (Math.abs(a.pos[0] - b[0]) > 1e-9 || Math.abs(a.pos[2] - b[2]) > 1e-9 || a.blocked !== b[3]) cDiff++;
      for (const fy of [1.2, 4.5, 8]) {
        const x = cx + (rnd() * 2 - 1) * 3, z = cz + (rnd() * 2 - 1) * 3;
        const h1 = sc.surfaceHeightAt(x, z, fy), h0 = oldHeight(x, z, fy);
        hN++; if (Math.abs(h1 - h0) > 1e-6) hDiff++; hMax = Math.max(hMax, h1);
      }
      const q = ms[Math.floor(rnd() * ms.length)];
      const pa = [cx, 1, cz], pb = [(q.a[0] + q.b[0]) / 2 + 0.3, 1, (q.a[1] + q.b[1]) / 2 - 0.2];
      // V8 (1.5c): a oclusão do som ficou fracionária (porta/janela aberta vaza, dentro×fora vale ≥0,8 parede): o novo valor nunca passa da contagem antiga + 0,8 e nunca é negativo
      { const w = app.audio._occlusionFn(pa, pb), c0 = G.countCrossings(pa[0], pa[2], pb[0], pb[2], sc.segments, 'sound'); oN++; if (!Number.isFinite(w) || w < 0 || w > c0 + 0.85) oDiff++; else if (Math.abs(w - c0) < 1e-9) oSame++; }
    }
    return { cN, cBlocked, cDiff, hN, hDiff, hMax: +hMax.toFixed(2), oN, oDiff, oSame };`, 120000)).r;
  // ---------------------------------------------------------------- myTokens em cache (mestre dá/tira um token)
  out.myTok = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('token', { name: 'Segundo', position: [${R.pos[0] + 1}, 0, ${R.pos[2] + 1}], ownerIds: [] })]);
    window.__t2 = r.ids[0]; return 1;`)).r;
  const myCount = async () => (await mainEval(P.page, `return window.vtt.store.myTokens().map(e => e.name).sort();`)).r;
  await P.page.waitForTimeout(800);
  const c0 = await myCount();
  await mainEval(page, `await window.vtt.store.updateEntity(window.__t2, { ownerIds: [${JSON.stringify(R.pid)}] }); return 1;`);
  await P.page.waitForTimeout(800);
  const c1 = await myCount();
  await mainEval(page, `await window.vtt.store.deleteEntities([window.__t2]); return 1;`);
  await P.page.waitForTimeout(800);
  const c2 = await myCount();
  out.myTok = { c0, c1, c2 };
  // ---------------------------------------------------------------- tokens longe/fora da tela animam a 1/8 (mestre)
  out.tokLod = (await mainEval(page, `
    const app = window.vtt, sm = app.scenes, cam = app.engine.camera, THREE = await import('three');
    app.cameras.setMode('orbit');
    const fr = new THREE.Frustum(), pm = new THREE.Matrix4();
    for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r));
    fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const withMedia = sm.tokens().filter(v => v.custom?.tick && v.root.visible && !v._lodSleep);
    const isOff = v => v.displayPos.distanceTo(cam.position) > 30 && !fr.intersectsSphere(new THREE.Sphere(v.displayPos.clone().setY(v.displayPos.y + 0.9), 3));
    const off = withMedia.find(isOff), on = withMedia.find(v => fr.containsPoint(v.displayPos) && !isOff(v));
    const count = v => { if (!v) return null; let n = 0; const f = v.custom.tick; v.custom.tick = function (...a) { n++; return f.apply(this, a); }; return () => { v.custom.tick = f; return n; }; };
    const c1 = count(off), c2 = count(on); let frames = 0; const fc = () => frames++; app.engine.on('rendered', fc);
    await new Promise(r => setTimeout(r, 1500));
    app.engine.off?.('rendered', fc);
    return { frames, off: c1 ? c1() : null, on: c2 ? c2() : null, nMedia: withMedia.length };`, 30000)).r;
  // ---------------------------------------------------------------- água: fotos com e sem o recorte do pré-passe
  out.water = (await mainEval(page, `
    const app = window.vtt, ws = app.scenes.viewsOf('water').filter(v => v.water && v.water.shape !== 'ocean');
    if (!ws.length) return null;
    const w = ws[0], THREE = await import('three'), b = new THREE.Box3().setFromObject(w.root), c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    app.cameras.setMode('orbit');
    const r = Math.max(4, Math.max(s.x, s.z) * 0.9);
    app.engine.camera.position.set(c.x + r * 0.7, c.y + r * 0.6, c.z + r * 0.9);
    app.cameras.controls.target.copy(c); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 1500));
    let culled = 0; const o = app.scenes._waterCull.bind(app.scenes); app.scenes._waterCull = (ws2) => { const out = o(ws2); culled = Math.max(culled, out.length); return out; };
    for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r));
    app.scenes._waterCull = o;
    return { at: c.toArray().map(n => +n.toFixed(1)), size: s.toArray().map(n => +n.toFixed(1)), culled };`, 30000)).r;
  if (out.water) {
    await page.screenshot({ path: `${outDir}/v7p_water_recorte.png` });
    await mainEval(page, `window.vtt.scenes.waterCull = false; for (let i = 0; i < 5; i++) await new Promise(r => requestAnimationFrame(r)); return 1;`);
    await page.screenshot({ path: `${outDir}/v7p_water_tudo.png` });
    await mainEval(page, `window.vtt.scenes.waterCull = true; return 1;`);
  }
  await camOnToken(P.page, R.tokenId, 16, 14);
  await P.page.screenshot({ path: `${outDir}/v7p_check_player.png` });
  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 15);
  const v = x => x && !x.err && x.diff / x.n < 0.002 && x.ldiff / Math.max(1, x.ln) < 0.002 && x.tokDiff === 0;
  out.checks = {
    visao: v(out.vision0), visao_porta: !out.door || (out.door.state === 'open' && v(out.vision1)), visao_andou: v(out.vision2),
    colisao: out.phys?.cDiff === 0, chao: out.phys?.hDiff === 0, som: out.phys?.oDiff === 0,
    tokensLod: !out.tokLod || ((out.tokLod.off == null || (out.tokLod.off > 0 && out.tokLod.off < out.tokLod.frames / 4)) && (out.tokLod.on == null || out.tokLod.on >= out.tokLod.frames * 0.8)),
    myTokens: out.myTok.c0.length === 1 && out.myTok.c1.length === 2 && out.myTok.c2.length === 1,
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
