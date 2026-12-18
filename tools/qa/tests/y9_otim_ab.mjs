// V9 (otimização) — rodada 2: protótipo de recorte por oclusão (y9_otim_occ.js) contra o jogo de hoje, na MESMA página.
// Por pose: (1) prova de que nada visível some — malhas recortadas × malhas com pixel no buffer de identificação (1600×900);
// (2) imagem final com o relógio congelado: desligado × desligado (ruído) e desligado × ligado; (3) vazão alternada (ligado/desligado).
// Depois, poses aleatórias (dentro, fora, perto de portas, alto) só com a prova (1). Env: MAPS=city,village PRESET=alta RAND=30 ; GPU=1
import path from 'node:path';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ev, openMap, setPreset, O_HELPERS } from './y9_otim_lib.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAPS = (process.env.MAPS || 'city,village').split(','), PRESETS = (process.env.PRESETS || process.env.PRESET || 'alta').split(','), RAND = Number(process.env.RAND || 30), POSES = (process.env.POSES || 'rua,perto,orbita45,dentro').split(',');
const OCC = readFileSync(path.join(HERE, 'y9_otim_occ.js'), 'utf8'), MAT = readFileSync(path.join(HERE, 'y9_otim_mat.js'), 'utf8');

const CHECK = `
  const O = window.__occ, Y = window.__y, app = window.vtt, E = app.engine, R = E.renderer, P = E.postfx, T = Y.T, cam = E.camera;
  const raf = () => new Promise(r => requestAnimationFrame(r));
  // malhas do passe principal com o recorte desligado
  const main = () => { const t = R.getRenderTarget(); return t === P.scenePass?.rt || t === P.ssrPass?.beautyRenderTarget; };
  const set = new Set(), o0 = R.renderBufferDirect; let rec = true;
  R.renderBufferDirect = function (c, s, g, m, o) { if (rec && c === cam && main()) set.add(o); return o0.apply(this, arguments); };
  O.on = false; await raf(); await raf(); rec = false; R.renderBufferDirect = o0;
  O.on = true; O.hiddenSet = new Set(); await raf(); const hid = O.hiddenSet; O.hiddenSet = null; O.on = false;
  // identificação: um id por malha opaca desenhada (sem recorte de frustum), mesma câmera
  if (Y.W !== 1600) { Y.W = 1600; Y.H = 900; Y.rt.setSize(1600, 900); Y.bufT = new Uint8Array(1600 * 900 * 4); }
  Y.xr.r = 0; const list = [], idx = [];
  for (const o of set) { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.geometry?.attributes?.position || m.transparent || m.alphaTest > 0 || m.colorWrite === false) continue; const id = idx.push(o); list.push(Y.ghost(o, id, m.side ?? 0, false, false)); }
  E.scene.updateMatrixWorld(); Y.draw(list, Y.bufT); const px = new Map(); const b = Y.bufT;
  for (let i = 0; i < b.length; i += 4) { const t = b[i] | b[i + 1] << 8 | b[i + 2] << 16; if (t) px.set(t, (px.get(t) || 0) + 1); }
  let viol = 0, violPx = 0, zero = 0; const ex = [];
  const orc = window.__occOracle = new Set();
  idx.forEach((o, i) => { const n = px.get(i + 1) || 0; if (!n) { zero++; orc.add(o); } if (n && hid.has(o)) { viol++; violPx += n; if (ex.length < 5) ex.push((o.userData?.entityId || o.parent?.userData?.entityId || '?') + ' ' + n + 'px'); } });
  // malhas recortadas que nem estavam no passe principal (fora do frustum etc.) não contam
  let hidMain = 0; for (const o of hid) if (set.has(o)) hidMain++;
  return { mainMeshes: set.size, opacas: idx.length, semPixel: zero, recortadas: hidMain, violacoes: viol, violPx, ex, cam: [cam.position.x, cam.position.y, cam.position.z].map(v => +v.toFixed(1)) };`;

const IMG = `
  const O = window.__occ, M = window.__mat, app = window.vtt, E = app.engine, R = E.renderer, gl = R.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, A = new Uint8Array(w * h * 4), B = new Uint8Array(w * h * 4), C = new Uint8Array(w * h * 4), D = new Uint8Array(w * h * 4);
  const gd = E.clock.getDelta; E.clock.getDelta = () => 0; const rnd = Math.random; let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const shot = (on, buf, mat = false) => { O.on = on; M.set(mat); seed = 7; E._loop(); E._loop(); R.setRenderTarget(null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf); };
  try { shot(false, A); shot(true, B); shot(true, D, true); shot(false, C); } finally { E.clock.getDelta = gd; Math.random = rnd; O.on = false; M.set(false); }
  const cmp = (X, Y2) => { let n = 0, mx = 0; for (let i = 0; i < X.length; i += 4) { const d = Math.max(Math.abs(X[i] - Y2[i]), Math.abs(X[i + 1] - Y2[i + 1]), Math.abs(X[i + 2] - Y2[i + 2])); if (d > 2) n++; if (d > mx) mx = d; } return { px: n, max: mx }; };
  return { size: [w, h], ruido: cmp(A, C), ligado: cmp(A, B), ligadoVsC: cmp(C, B), ligadoMat: cmp(C, D) };`;

const AB = `
  const O = window.__occ, Wo = window.__o;
  const M = window.__mat;
  const V = { occSemParede: { on() { O.on = true; O.wallsCull = false; }, off() { O.on = false; O.wallsCull = true; } }, occ: { on() { O.on = true; }, off() { O.on = false; } },
    mat: { on() { M.set(true); }, off() { M.set(false); } }, occMat: { on() { O.on = true; M.set(true); }, off() { O.on = false; M.set(false); } },
    oraculo: { on() { O.on = true; O.oracle = window.__occOracle; }, off() { O.on = false; O.oracle = null; } } };
  const r = await Wo.ab(V, { n: 20, reps: 6 });
  O.reset(); O.timing = true; O.on = true; await new Promise(r => setTimeout(r, 400)); const st = { ...O.st }; O.on = false; O.timing = false;
  const f = Math.max(1, st.frames); r.custo = { buildMs: +(st.buildMs / f).toFixed(2), testMs: +(st.testMs / f).toFixed(2), oclusores: st.occ, px: st.px, testadas: Math.round(st.tested / f), recortadas: Math.round(st.hidden / f), quadros: st.frames };
  return r;`;

const MATCHK = `
  const M = window.__mat, app = window.vtt, E = app.engine, st = app.store, cam = E.camera, raf = () => new Promise(r => requestAnimationFrame(r));
  const near = (k, n) => Object.values(st.scene.entities).filter(e => e.kind === k && e.position || (k === 'door' && e.kind === 'door')).map(e => { const p = e.position || [(e.a[0] + e.b[0]) / 2, 0, (e.a[1] + e.b[1]) / 2]; return [Math.hypot(p[0] - cam.position.x, p[2] - cam.position.z), e]; }).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
  const toks = near('token', 8), doors = near('door', 6);
  let worst = { n: 0, bad: 0, ex: [] }, frames = 0; const chk = () => { const r = M.verify(); frames++; if (r.bad > worst.bad || !worst.n) worst = r; };
  E.preRender.unshift(chk);
  const run = async (on) => { M.set(on); M.recomp = 0; M.visits = 0; worst = { n: 0, bad: 0, ex: [] }; frames = 0;
    for (let i = 0; i < 90; i++) {
      if (i % 9 === 0) for (const [j, e] of toks.entries()) { const p = e.position; st.updateEntity(e.id, { position: [p[0] + Math.sin(i * 0.1 + j) * 0.6, p[1], p[2] + Math.cos(i * 0.1 + j) * 0.6], facing: (i * 0.2 + j) % 6.28 }).catch(() => {}); }
      if (i === 20) for (const d of doors) st.updateEntity(d.id, { state: d.state === 'open' ? 'closed' : 'open' }).catch(() => {});
      if (i === 60) for (const d of doors) st.updateEntity(d.id, { state: d.state }).catch(() => {});
      await raf();
    }
    return { quadros: frames, piorQuadro: worst, refeitasPorQuadro: Math.round(M.recomp / Math.max(1, frames)), visitasPorQuadro: Math.round(M.visits / Math.max(1, frames)) }; };
  const out = { desligado: await run(false), ligado: await run(true) }; M.set(false);
  E.preRender.splice(E.preRender.indexOf(chk), 1);
  out.tokens = toks.length; out.portas = doors.length; return out;`;

const RANDP = (n, seed) => `
  const Y = window.__y, app = window.vtt, T = window.__t, gs = [...Y.G.values()];
  let s = ${seed}; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = [];
  for (let i = 0; i < ${n}; i++) {
    const g = gs[Math.floor(rnd() * gs.length)], f = g.f, cx = (f.minX + f.maxX) / 2, cz = (f.minZ + f.maxZ) / 2, hw = (f.maxX - f.minX) / 2, hd = (f.maxZ - f.minZ) / 2, k = i % 4;
    if (k === 0) { const x = f.minX + rnd() * (f.maxX - f.minX), z = f.minZ + rnd() * (f.maxZ - f.minZ); Y.free(x, (f.bottom ?? 0) + 1.7 + (rnd() < 0.3 ? 3.2 : 0), z, rnd() * 6.283, -0.1 + rnd() * 0.2); }
    else if (k === 1 || k === 2) { const a = rnd() * 6.283, d = 1.5 + rnd() * (k === 1 ? 6 : 25), x = cx + Math.cos(a) * (hw + d), z = cz + Math.sin(a) * (hd + d); Y.free(x, Y.groundY(x, z) + 1.7, z, Math.atan2(-(cx - x), -(cz - z)) + (rnd() - 0.5) * 1.2, -0.05); }
    else Y.orbit(cx, 1.5, cz, Math.hypot(hw, hd) + 4 + rnd() * 30, 0.15 + rnd() * 0.9, rnd() * 6.283);
    await Y.settle(4); await T.sleep(150);
    out.push(await (async () => { ${CHECK} })());
  }
  return out;`;

export default async ({ page, base, outDir, msgs }) => {
  const res = {}, file = path.join(path.resolve(outDir), 'occ_ab.json'); mkdirSync(path.dirname(file), { recursive: true });
  let first = true;
  for (const map of MAPS) {
    const R = res[map] = {};
    try {
      R.open = await openMap(page, base, map, { preset: PRESETS[0], join: first, extra: /hospital|mall/.test(map) ? { style: 'modern' } : {} }); first = false;
      await ev(page, O_HELPERS + ` window.__THREE = await import('three'); ${OCC} ; ${MAT} ; return 1;`);
      for (const pr of PRESETS) {
        await setPreset(page, pr); const Q = R[pr] = {};
        for (const p of POSES) {
          const r = Q[p] = {};
          await ev(page, `await window.__o.pose('${p}'); return 1;`, 60000);
          r.check = await ev(page, CHECK, 120000);
          r.img = await ev(page, IMG, 120000);
          r.ab = await ev(page, AB, 600000);
          if (p === POSES[0] && pr === PRESETS[0]) r.mat = await ev(page, MATCHK, 300000);
          writeFileSync(file, JSON.stringify(res, null, 1));
        }
      }
      if (RAND) { await setPreset(page, PRESETS[0]); const rr = await ev(page, RANDP(RAND, 11 + map.length), 900000); R.rand = { n: rr.length, violacoes: rr.reduce((a, q) => a + q.violacoes, 0), violPx: rr.reduce((a, q) => a + q.violPx, 0), recortadas: rr.reduce((a, q) => a + q.recortadas, 0), opacas: rr.reduce((a, q) => a + q.opacas, 0), semPixel: rr.reduce((a, q) => a + q.semPixel, 0), ruins: rr.filter(q => q.violacoes).slice(0, 8) }; }
    } catch (e) { R.error = String(e.stack || e).slice(0, 900); }
    writeFileSync(file, JSON.stringify(res, null, 1));
  }
  const viol = Object.values(res).reduce((a, r) => a + (r.rand?.violacoes || 0) + Object.values(r).reduce((b, q) => b + (q && typeof q === 'object' ? Object.values(q).reduce((c, z) => c + (z?.check?.violacoes || 0), 0) : 0), 0), 0);
  return { ok: !Object.values(res).some(r => r.error), violacoes: viol, errors: Object.values(res).map(r => r.error).filter(Boolean), msgs: msgs.filter(m => /pageerror|GL_INVALID|\[error\]/.test(m)).slice(0, 8) };
};
