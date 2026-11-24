// W3: sonda por quadro da assinatura da sombra do sol (sceneManager._throttleSunShadow).
// Registra sun.position, sun.target, câmera, environment.focus, sh.camera.right e, por quadro, quais movers
// da caixa do sol mudam (x, y, z, rotação Y, openT, angle, facing) e se sun.shadow.needsUpdate virou verdadeiro.
// Env: MAP, SIZE, SEED, Q, NPCS, TAG, N (quadros, padrão 120).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const MAP = process.env.MAP || 'medieval-city', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 2);
const Q = process.env.Q || 'media', NPCS = +(process.env.NPCS || 60), TAG = process.env.TAG || 'x', N = +(process.env.N || 120);
const CX = process.env.CX, CZ = process.env.CZ, TRAP = process.env.TRAP === '1';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {}
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'], preset: '${Q}' });
    await window.__t.sleep(1000); return 1;`, 120000);
  const gr = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 15 });
    await t.gen('${MAP}', { size: '${SIZE}', seed: ${SEED} });
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const extra = toks.slice(${NPCS}).map(e => e.id);
    if (extra.length) await st.deleteEntities(extra);
    await t.sleep(3000);
    for (let k = 0; k < 120; k++) { const busy = [...document.querySelectorAll('*')].some(e => e.childElementCount === 0 && /Preparando gráficos/.test(e.textContent || '')); if (!busy) break; await t.sleep(500); }
    await t.sleep(2000);
    const toksNow = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const pts = toksNow.map(e => e.position).filter(Boolean);
    return { center: [pts.reduce((a, p) => a + p[0], 0) / Math.max(1, pts.length), pts.reduce((a, p) => a + p[2], 0) / Math.max(1, pts.length)] };
  `, 900000);
  if (!gr.ok) throw new Error('setup: ' + gr.e);
  const g = gr.r;
  const r = await mainEval(page, `
    const t = window.__t, app = t.app, sm = app.scenes, env = sm.environment, sun = env.sun, sh = sun.shadow, cam = app.engine.camera;
    const cx = ${CX ? +CX : null} ?? ${g.center[0]}, cz = ${CZ ? +CZ : null} ?? ${g.center[1]};
    t.cam(cx, 14, cz + 30, cx, 1, cz);
    await t.sleep(2500); await t.frames(40);
    // FOLLOW=1: câmera de 3ª pessoa seguindo um token parado (foco passa pela suavização do follow)
    if (${process.env.FOLLOW === '1'}) {
      const tk = Object.values(app.store.scene.entities).filter(e => e.kind === 'token').map(e => [e, app.scenes.view(e.id)]).filter(x => x[1]);
      tk.sort((p, q) => Math.hypot(p[0].position[0] - cx, p[0].position[2] - cz) - Math.hypot(q[0].position[0] - cx, q[0].position[2] - cz));
      app.cameras.setMode('follow', { view: tk[0][1] });
      await t.sleep(3000); await t.frames(60);
    }
    const traps = new Map(), tsame = app.cameras.target === app.cameras.controls.target;
    if (${TRAP}) {
      for (const obj of (tsame ? [app.cameras.target] : [app.cameras.target, app.cameras.controls.target])) for (const k of ['x', 'y', 'z']) {
        let val = obj[k];
        Object.defineProperty(obj, k, { configurable: true, enumerable: true, get() { return val; }, set(v) { if (v !== val) { const st = (new Error().stack || '').split(String.fromCharCode(10)).slice(2, 7).map(x => x.trim()).join(' <- '); traps.set(k + ' ' + st, (traps.get(k + ' ' + st) || 0) + 1); } val = v; } });
      }
    }
    const q = v => Math.round(v * 500) / 500;
    const W = new sun.position.constructor();
    const snap = () => {
      const tp = sun.target.position, r2 = (sh.camera.right * 1.2) ** 2, out = {};
      for (const v of sm._moverList()) {
        const tok = v.e?.kind === 'token';
        if (!tok && !v.tick) continue;
        if (!v.root.visible) continue;
        v.root.getWorldPosition(W);
        if ((W.x - tp.x) ** 2 + (W.z - tp.z) ** 2 > r2) continue;
        const id = (v.e?.id || v.root.uuid) + '';
        out[id] = { k: (v.e?.kind || '?') + ':' + (v.e?.primitive || v.e?.type || '?'), tok, tick: !!v.tick,
          x: W.x, y: W.y, z: W.z, ry: v.root.rotation.y, oT: v.openT ?? null, an: v.angle ?? null, fc: v.e?.facing ?? null };
      }
      return out;
    };
    const state = () => {
      const sp = sun.position, tp = sun.target.position;
      const dl = Math.hypot(sp.x - tp.x, sp.y - tp.y, sp.z - tp.z) || 1;
      const sunSig = q((sp.x - tp.x) / dl) * 7.1 + q((sp.y - tp.y) / dl) * 13.3 + q((sp.z - tp.z) / dl) * 3.7 + tp.x * 1.9 + tp.z * 5.3;
      return { tgt: tp.toArray(), sun: sp.toArray(), cam: cam.position.toArray(), camRot: cam.rotation.toArray().slice(0, 3),
        focus: env.focus ? env.focus.toArray() : null, right: sh.camera.right, sunSig, timeRunning: !!env.timeRunning,
        ent: snap() };
    };
    const frames = [];
    let marks = 0, cur = !!sh.needsUpdate;
    Object.defineProperty(sh, 'needsUpdate', { configurable: true, get() { return cur; }, set(v) { if (v && !cur) marks++; cur = v; } });
    let prev = state();
    const diffs = [];
    for (let i = 0; i < ${N}; i++) {
      marks = 0;
      await t.frames(1);
      const s = state();
      frames.push({ marks });
      const f = frames[frames.length - 1];
      const near = (a, b) => a.length === b.length && a.every((x, j) => x === b[j]);
      f.tgtD = !near(prev.tgt, s.tgt); f.sunD = !near(prev.sun, s.sun); f.camD = !near(prev.cam, s.cam); f.camRotD = !near(prev.camRot, s.camRot);
      f.focusD = (prev.focus && s.focus) ? !near(prev.focus, s.focus) : null;
      f.rightD = prev.right !== s.right; f.sunSigD = prev.sunSig !== s.sunSig;
      f.sunSigDelta = +(s.sunSig - prev.sunSig).toExponential(3);
      const ch = [], added = [], removed = [];
      for (const id in s.ent) {
        const a = prev.ent[id], b = s.ent[id];
        if (!a) { added.push(id); continue; }
        const fields = [];
        for (const k of ['x', 'y', 'z', 'ry', 'oT', 'an', 'fc']) { const va = a[k], vb = b[k]; if (va !== vb) fields.push(k); }
        if (fields.length) ch.push({ id, k: b.k, fields });
      }
      for (const id in prev.ent) if (!s.ent[id]) removed.push(id);
      f.changed = ch.length; f.added = added.length; f.removed = removed.length;
      if (ch.length) diffs.push({ i, ch: ch.slice(0, 6) });
      prev = s;
    }
    Object.defineProperty(sh, 'needsUpdate', { configurable: true, writable: true, value: cur });
    const per = {}; const byField = {}; const byKind = {}; const byId = {};
    for (const d of diffs) for (const c of d.ch) { for (const k of c.fields) byField[k] = (byField[k] || 0) + 1; byKind[c.k] = (byKind[c.k] || 0) + 1; byId[c.id + ' ' + c.k] = (byId[c.id + ' ' + c.k] || 0) + 1; }
    const top = Object.entries(byId).sort((a, b) => b[1] - a[1]).slice(0, 12);
    const count = k => frames.filter(f => f[k]).length;
    const sample = frames.slice(0, 12).map((f, i) => ({ i, marks: f.marks, tgtD: f.tgtD, sunD: f.sunD, camD: f.camD, camRotD: f.camRotD, focusD: f.focusD, rightD: f.rightD, sunSigD: f.sunSigD, sunSigDelta: f.sunSigDelta, changed: f.changed, added: f.added, removed: f.removed }));
    const trapOut = [...traps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    return {
      tsame, trapOut, cx, cz, frames: frames.length, marksTotal: frames.reduce((a, f) => a + f.marks, 0), framesWithMark: frames.filter(f => f.marks > 0).length,
      tgtChanged: count('tgtD'), sunChanged: count('sunD'), camChanged: count('camD'), camRotChanged: count('camRotD'),
      focusChanged: count('focusD'), rightChanged: count('rightD'), sunSigChanged: count('sunSigD'),
      changedEntityFramesTotal: frames.reduce((a, f) => a + f.changed, 0), framesWithEntityChange: frames.filter(f => f.changed > 0).length,
      byField, byKind, top, sample, boxRight: sh.camera.right, timeRunning: !!env.timeRunning,
      firstDiffs: diffs.slice(0, 3),
    };
  `, 900000);
  if (!r.ok) throw new Error('probe: ' + r.e);
  return { tag: TAG, seed: SEED, center: g.center, result: r.r };
};
