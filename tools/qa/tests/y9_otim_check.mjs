// V9 (otimização) — aceite do recorte por oclusão REAL (public/js/engine/occlusion.js, app.occlusion), seção 4.4 do plano:
//  1) nada some: poses fixas + aleatórias, malhas recortadas × malhas com ≥ 1 pixel no buffer de identificação (1600×900, sem recorte);
//  2) imagem: relógio congelado, desligado × ligado ≤ ruído desligado × desligado (0 onde não há partícula);
//  3) eventos (parede destruída, porta aberta, raio-X, telhado oculto, troca de andar, câmera dentro da parede, parede arrastada,
//     porta criada no canto), cada um conferido quadro a quadro (window.__fc);
//  4) ganho de vazão alternado (6 repetições), parado (buffer reaproveitado) e "em movimento" (buffer refeito todo quadro), e custo do recorte.
// Env: MAPS=city,mall,village,dungeon PRESETS=alta,ultra RAND=20 POSES=rua,perto,orbita45,dentro EVENTS=0 (pula) AB=0 (pula) ; GPU=1
import path from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { ev, openMap, setPreset, O_HELPERS } from './y9_otim_lib.mjs';
import { FC } from './y9_otim_fc.mjs';
const MAPS = (process.env.MAPS || 'city,mall,village,dungeon').split(','), PRESETS = (process.env.PRESETS || process.env.PRESET || 'alta,ultra').split(','), RAND = Number(process.env.RAND || 20), POSES = (process.env.POSES || 'rua,perto,orbita45,dentro').split(',');
const GLWARN = /glGetProgramiv: Program object expected/;
const AB_REPS = Number(process.env.ABREPS || 6);
const DO_EV = process.env.EVENTS !== '0', DO_AB = process.env.AB !== '0';

// ---------------------------------------------------------------- página: ajudantes (precisa de __y, __o, __fc)
const LIB = `
  (() => {
  const Y = window.__y, app = window.vtt, E = app.engine, R = E.renderer, P = E.postfx, occ = app.occlusion, cam = E.camera;
  const raf = () => new Promise(r => requestAnimationFrame(r));
  // dungeon (e qualquer mapa sem construções): grupos sintéticos em volta de paredes sorteadas, para as poses 'perto', 'dentro' e aleatórias
  if (!Y.G.size) {
    const ws = Object.values(app.store.scene.entities).filter(e => e.kind === 'wall' && e.a && e.b); let s = 4242; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 12 && ws.length; i++) { const w = ws[Math.floor(rnd() * ws.length)], mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2; Y.G.set('sint' + i, { id: 'sint' + i, f: { minX: mx - 7, maxX: mx + 7, minZ: mz - 7, maxZ: mz + 7, bottom: w.bottom || 0, top: (w.bottom || 0) + 3 }, name: 'sint', walls: new Map(), roofId: null }); }
    const big = [...Y.G.values()][0], f = big?.f;
    if (f) { window.__o.poses.perto = () => Y.orbit((f.minX + f.maxX) / 2, 1.5, (f.minZ + f.maxZ) / 2, Math.hypot(f.maxX - f.minX, f.maxZ - f.minZ) / 2 + 9, 0.3, 2.2); window.__o.poses.dentro = () => Y.free(f.minX + (f.maxX - f.minX) * 0.25, (f.bottom ?? 0) + 1.7, (f.minZ + f.maxZ) / 2 + 0.6, -Math.PI / 2); }
  }
  const ent = o => { for (let p = o; p; p = p.parent) if (p.userData?.entityId) return p.userData.entityId; return null; };
  // recorte "à força" a cada quadro (câmera em movimento): preRender zera a câmera guardada do módulo
  if (!window.__occForceHook) { window.__occForceHook = 1; E.preRender.unshift(() => { if (window.__occForce) occ._cam = null; }); }
  // prova por pose (assentada): malhas recortadas × malhas com pixel no buffer de identificação
  window.__chk = async () => {
    const T = Y.T, S = E.settings, on0 = S.occlusion;
    const main = () => { const t = R.getRenderTarget(); return t === P.scenePass?.rt || t === P.ssrPass?.beautyRenderTarget; };
    const set = new Set(), o0 = R.renderBufferDirect; let rec = true;
    R.renderBufferDirect = function (c, s, g, m, o) { if (rec && c === cam && main()) set.add(o); return o0.apply(this, arguments); };
    S.occlusion = false; await raf(); await raf(); rec = false; R.renderBufferDirect = o0;
    S.occlusion = true; occ.hiddenSet = new Set(); await raf(); const hid = occ.hiddenSet; occ.hiddenSet = null; S.occlusion = on0;
    if (Y.W !== 1600) { Y.W = 1600; Y.H = 900; Y.rt.setSize(1600, 900); Y.bufT = new Uint8Array(1600 * 900 * 4); }
    Y.xr.r = 0; const list = [], idx = [];
    for (const o of set) { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.geometry?.attributes?.position || m.transparent || m.alphaTest > 0 || m.colorWrite === false) continue; const id = idx.push(o); list.push(Y.ghost(o, id, m.side ?? 0, false, false)); }
    E.scene.updateMatrixWorld(); Y.draw(list, Y.bufT); const px = new Map(), b = Y.bufT;
    for (let i = 0; i < b.length; i += 4) { const t = b[i] | b[i + 1] << 8 | b[i + 2] << 16; if (t) px.set(t, (px.get(t) || 0) + 1); }
    let viol = 0, violPx = 0, zero = 0; const ex = [];
    idx.forEach((o, i) => { const n = px.get(i + 1) || 0; if (!n) zero++; if (n && hid.has(o)) { viol++; violPx += n; if (ex.length < 5) ex.push((ent(o) || '?') + ' ' + n + 'px'); } });
    let hidMain = 0; for (const o of hid) if (set.has(o)) hidMain++;
    return { mainMeshes: set.size, opacas: idx.length, semPixel: zero, recortadas: hidMain, violacoes: viol, violPx, ex, off: occ.off, cam: [cam.position.x, cam.position.y, cam.position.z].map(v => +v.toFixed(1)) };
  };
  })();
`;

const IMG = `
  const E = window.vtt.engine, R = E.renderer, gl = R.getContext(), S = E.settings;
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, A = new Uint8Array(w * h * 4), B = new Uint8Array(w * h * 4), C = new Uint8Array(w * h * 4);
  const gd = E.clock.getDelta; E.clock.getDelta = () => 0; const rnd = Math.random; let seed = 7; Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const on0 = S.occlusion;
  const shot = (on, buf) => { S.occlusion = on; seed = 7; E._loop(); E._loop(); R.setRenderTarget(null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf); };
  try { shot(false, A); shot(true, B); shot(false, C); } finally { E.clock.getDelta = gd; Math.random = rnd; S.occlusion = on0; }
  const cmp = (X, Y2) => { let n = 0, mx = 0; for (let i = 0; i < X.length; i += 4) { const d = Math.max(Math.abs(X[i] - Y2[i]), Math.abs(X[i + 1] - Y2[i + 1]), Math.abs(X[i + 2] - Y2[i + 2])); if (d > 2) n++; if (d > mx) mx = d; } return { px: n, max: mx }; };
  return { size: [w, h], ruido: cmp(A, C), ligado: cmp(A, B), ligadoVsC: cmp(C, B) };`;

const AB = `
  const Wo = window.__o, E = window.vtt.engine, occ = window.vtt.occlusion, S = E.settings, on0 = S.occlusion;
  S.occlusion = false; window.__occForce = false;
  const V = { occ: { on() { S.occlusion = true; window.__occForce = false; }, off() { S.occlusion = false; } },
    occMove: { on() { S.occlusion = true; window.__occForce = true; }, off() { S.occlusion = false; window.__occForce = false; } } };
  const r = await Wo.ab(V, { n: 20, reps: ${AB_REPS} });
  const cost = force => { occ.resetStats(); occ.timing = true; window.__occForce = force; S.occlusion = true; for (let i = 0; i < 40; i++) E._loop(); occ.timing = false; window.__occForce = false; const s = occ.stats, f = Math.max(1, s.quadros);
    return { quadros: s.quadros, reaproveitados: s.reaproveitados, montagemMs: +(s.buildMs / f).toFixed(2), testeMs: +(s.testMs / f).toFixed(2), totalMs: +((s.buildMs + s.testMs) / f).toFixed(2), oclusores: s.oclusores, px: s.px, testadasPorQuadro: Math.round(s.testadas / f), cacheadasPorQuadro: Math.round(s.cacheadas / f), recortadasPorQuadro: Math.round(s.recortadas / f) }; };
  r.custoParado = cost(false); r.custoMovendo = cost(true);
  S.occlusion = on0; r.off = occ.off; return r;`;

const RANDP = (n, seed) => `
  const Y = window.__y, T = window.__t, gs = [...Y.G.values()];
  let s = ${seed}; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = [];
  for (let i = 0; i < ${n}; i++) {
    const g = gs[Math.floor(rnd() * gs.length)], f = g.f, cx = (f.minX + f.maxX) / 2, cz = (f.minZ + f.maxZ) / 2, hw = (f.maxX - f.minX) / 2, hd = (f.maxZ - f.minZ) / 2, k = i % 4;
    if (k === 0) { const x = f.minX + rnd() * (f.maxX - f.minX), z = f.minZ + rnd() * (f.maxZ - f.minZ); Y.free(x, (f.bottom ?? 0) + 1.7 + (rnd() < 0.3 ? 3.2 : 0), z, rnd() * 6.283, -0.1 + rnd() * 0.2); }
    else if (k === 1 || k === 2) { const a = rnd() * 6.283, d = 1.5 + rnd() * (k === 1 ? 6 : 25), x = cx + Math.cos(a) * (hw + d), z = cz + Math.sin(a) * (hd + d); Y.free(x, Y.groundY(x, z) + 1.7, z, Math.atan2(-(cx - x), -(cz - z)) + (rnd() - 0.5) * 1.2, -0.05); }
    else Y.orbit(cx, 1.5, cz, Math.hypot(hw, hd) + 4 + rnd() * 30, 0.15 + rnd() * 0.9, rnd() * 6.283);
    await Y.settle(4); await T.sleep(150);
    out.push(await window.__chk());
  }
  return out;`;

// ---------------------------------------------------------------- eventos (cada um conferido quadro a quadro por __fc)
const EV = `
  const Y = window.__y, app = window.vtt, st = app.store, E = app.engine, occ = app.occlusion, T = Y.T, cam = E.camera, fc = window.__fc, O = window.__o;
  const raf = () => new Promise(r => requestAnimationFrame(r)), sleep = ms => new Promise(r => setTimeout(r, ms));
  const frames = async n => { for (let i = 0; i < n; i++) await raf(); };
  const ent = o => { for (let p = o; p; p = p.parent) if (p.userData?.entityId) return p.userData.entityId; return null; };
  const big = () => [...Y.G.values()].sort((a, b) => (b.f.maxX - b.f.minX) * (b.f.maxZ - b.f.minZ) - (a.f.maxX - a.f.minX) * (a.f.maxZ - a.f.minZ))[0];
  const hiddenEnts = async () => { occ.hiddenSet = new Set(); await raf(); await raf(); const h = occ.hiddenSet; occ.hiddenSet = null; const m = new Map(); for (const o of h) { const id = ent(o); if (id && !m.has(id)) m.set(id, o); } return m; };
  const between = (p, kind) => { // parede inteira (sem abertura) ou porta fechada cortada pelo segmento câmera -> p
    const c = cam.position; let best = null, bt = 2;
    for (const v of app.scenes.viewsOf(kind)) { const e = v.e; if (!e?.a || !e.b) continue;
      if (kind === 'wall') { if (!v.mesh || v._state !== 'intact' || v.openings?.length || e.render === false) continue; } else if ((e.state || 'closed') !== 'closed') continue;
      const ax = e.a[0], az = e.a[1], ex = e.b[0] - ax, ez = e.b[1] - az, dx = p.x - c.x, dz = p.z - c.z, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
      const t = ((ax - c.x) * ez - (az - c.z) * ex) / den, u = ((ax - c.x) * dz - (az - c.z) * dx) / den; if (t <= 0.02 || t >= 0.98 || u < (kind === 'wall' ? 0.05 : 0.2) || u > (kind === 'wall' ? 0.95 : 0.8)) continue;
      const y = c.y + (p.y - c.y) * t, b = e.bottom || 0, h = e.height ?? (kind === 'wall' ? 3 : 2.2); if (y < b + 0.2 || y > b + h - 0.2) continue; if (t < bt) { bt = t; best = v; } }
    return best; };
  const wallBetween = p => between(p, 'wall');
  const cands = (hid, kind) => { const out = []; for (const [id, o] of hid) { const p = new T.Box3().setFromObject(o).getCenter(new T.Vector3()), v = between(p, kind); if (!v) continue; const e = v.e, dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz) || 1; out.push([Math.abs((p.x - e.a[0]) * dz - (p.z - e.a[1]) * dx) / l, id, v]); } return out.sort((a, b) => a[0] - b[0]).slice(0, 10); }; // objetos escondidos atrás de parede/porta, os mais colados nela primeiro
  const sum = r => ({ violacoes: r.violacoes, violPx: r.violPx, conferidos: r.conferidos, ex: r.ex });
  const out = {};
  const guard = async (name, fn) => { try { out[name] = await fn(); } catch (e) { out[name] = { erro: String(e.stack || e).slice(0, 400) }; } };
  // 1) parede destruída com objeto escondido atrás dela (tenta até 10 objetos por pose; vale o primeiro que a destruição destapa)
  await guard('paredeDestruida', async () => {
    let viol = 0, vpx = 0, conf = 0, tent = 0, last = null;
    for (const pose of ['perto', 'rua', 'orbita45']) {
      await O.pose(pose); const hid = await hiddenEnts();
      for (const [, id, w] of cands(hid, 'wall')) { tent++;
        fc.start([id]); await st.updateEntity(w.e.id, { state: 'destroyed' }); await frames(6); const r = fc.stop();
        await st.updateEntity(w.e.id, { state: 'intact' }); await sleep(800);
        viol += r.violacoes; vpx += r.violPx; conf += r.conferidos; const x = r.watch[id] || null, rev = !!(x && x.quadrosRecortada < x.quadros); // rev: o módulo deixou de recortar o objeto (a parede deixou de tapar)
        last = { pose, parede: w.e.id, objeto: id, escondidos: hid.size, revelou: rev, objetoAposDestruir: x, ex: r.ex };
        if (rev) return { ...last, tentativas: tent, violacoes: viol, violPx: vpx, conferidos: conf }; }
    }
    return last ? { ...last, tentativas: tent, violacoes: viol, violPx: vpx, conferidos: conf } : { skip: 'nenhum objeto escondido atrás de parede inteira' }; });
  // 2a) porta fechada que esconde um objeto: abre e fecha (tenta até 10 objetos por pose; vale o primeiro que a abertura revela)
  await guard('portaReveladora', async () => {
    let viol = 0, vpx = 0, conf = 0, tent = 0, last = null;
    for (const pose of ['perto', 'rua', 'orbita45']) {
      await O.pose(pose); const hid = await hiddenEnts();
      for (const [, id, d] of cands(hid, 'door')) { tent++;
        fc.start([id]); await st.updateEntity(d.e.id, { state: 'open' }); await frames(45); const a = fc.stop();
        fc.start([id]); await st.updateEntity(d.e.id, { state: 'closed' }); await frames(45); const b = fc.stop();
        viol += a.violacoes + b.violacoes; vpx += a.violPx + b.violPx; conf += a.conferidos + b.conferidos; const x = a.watch[id] || null, rev = !!(x && x.quadrosRecortada < x.quadros);
        last = { pose, porta: d.e.id, objeto: id, escondidos: hid.size, revelou: rev, objetoComPortaAberta: x, ex: [...a.ex, ...b.ex].slice(0, 6) };
        if (rev) return { ...last, tentativas: tent, violacoes: viol, violPx: vpx, conferidos: conf }; }
    }
    return last ? { ...last, tentativas: tent, violacoes: viol, violPx: vpx, conferidos: conf } : { skip: 'nenhum objeto escondido atrás de porta fechada' }; });
  // 2b) porta da fachada do maior prédio, vista de fora (abrindo e fechando em velocidade de jogo)
  await guard('portaFachada', async () => {
    const g = big(), f = g.f, st0 = st.scene.entities; const cx = (f.minX + f.maxX) / 2, cz = (f.minZ + f.maxZ) / 2, hw = (f.maxX - f.minX) / 2, hd = (f.maxZ - f.minZ) / 2;
    const ds = Object.values(st0).filter(e => e.kind === 'door' && e.a && e.b && e.a[0] > f.minX - 1 && e.a[0] < f.maxX + 1 && e.a[1] > f.minZ - 1 && e.a[1] < f.maxZ + 1 && Math.abs((e.bottom || 0) - (f.bottom ?? 0)) < 0.5);
    const dm = ds.map(e => { const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2; return [Math.max(Math.abs(mx - cx) / hw, Math.abs(mz - cz) / hd), e, mx, mz]; }).sort((a, b) => b[0] - a[0])[0];
    if (!dm) return { skip: 'sem porta' }; const [, e, mx, mz] = dm, dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz) || 1; let nx = -dz / l, nz = dx / l; if ((mx + nx - cx) ** 2 + (mz + nz - cz) ** 2 > (mx - cx) ** 2 + (mz - cz) ** 2) { nx = -nx; nz = -nz; }
    Y.free(mx + nx * 6, Y.groundY(mx + nx * 6, mz + nz * 6) + 1.7, mz + nz * 6, Math.atan2(-nx, -nz), -0.05); await Y.settle(6); await sleep(600);
    const hid0 = await hiddenEnts(), was = e.state || 'closed';
    fc.start([...hid0.keys()]); await st.updateEntity(e.id, { state: 'open' }); await frames(70); const a = fc.stop();
    fc.start([...hid0.keys()]); await st.updateEntity(e.id, { state: 'closed' }); await frames(70); const b = fc.stop();
    await st.updateEntity(e.id, { state: was }); await sleep(500);
    const emerg = Object.values(a.watch).filter(w => w.pxMax > 0).length;
    return { porta: e.id, escondidosAntes: hid0.size, apareceramComPortaAberta: emerg, abrindo: sum(a), fechando: sum(b) }; });
  // 3) raio-X: token seguido dentro do prédio, câmera fora
  await guard('raioX', async () => {
    const g = big(), f = g.f, E2 = await import('/js/shared/entities.js'), x = f.minX + (f.maxX - f.minX) * 0.25, z = (f.minZ + f.maxZ) / 2 + 0.6, y = f.bottom ?? 0;
    await st.createEntities([E2.createEntity('token', { name: 'QA otim', position: [x, y + 0.02, z], gravity: false })]); await sleep(1200);
    const tk = Object.values(st.scene.entities).find(e => e.name === 'QA otim'), tv = tk && app.scenes.view(tk.id); if (!tv) return { skip: 'token não criado' };
    app.cameras.setMode('orbit'); app.cameras.followTarget = tv; const res = [];
    for (const az of [0.2, 1.8, 3.4, 5.0]) {
      Y.orbit((f.minX + f.maxX) / 2, 1.5, (f.minZ + f.maxZ) / 2, Math.hypot(f.maxX - f.minX, f.maxZ - f.minZ) / 2 + 12, 0.3, az); await Y.settle(6); await sleep(600);
      let nx = 0; E.scene.traverse(o => { if (o.isMesh && o.visible && !Array.isArray(o.material) && o.material?.userData?.xray) nx++; });
      fc.start([]); await frames(10); const r = fc.stop(); res.push({ az, malhasComRaioX: nx, ...sum(r) }); }
    app.cameras.followTarget = null; await st.deleteEntities([tk.id]).catch(() => 0); await sleep(400);
    return { poses: res, violTotal: res.reduce((a, q) => a + q.violacoes, 0), raioXAtivoEmAlguma: res.some(q => q.malhasComRaioX > 0) }; });
  // 4) telhado oculto (órbita alta): o que estava sob o telhado passa a ser desenhado
  await guard('telhadoOculto', async () => {
    const g = big(), f = g.f, roof = g.roofId && st.scene.entities[g.roofId]; if (!roof) return { skip: 'sem telhado' };
    const cx = (f.minX + f.maxX) / 2, cz = (f.minZ + f.maxZ) / 2; Y.orbit(cx, 1.5, cz, Math.hypot(f.maxX - f.minX, f.maxZ - f.minZ) / 2 + 8, 0.95, 0.8); await Y.settle(6); await sleep(800);
    const hid0 = await hiddenEnts();
    fc.start([...hid0.keys()]); await st.updateEntity(roof.id, { roofHidden: true }); for (let i = 0; i < 12; i++) await sleep(60); await frames(4); const r = fc.stop();
    await st.updateEntity(roof.id, { roofHidden: false }); await sleep(600);
    return { escondidosAntes: hid0.size, apareceramSemTelhado: Object.values(r.watch).filter(w => w.pxMax > 0).length, ...sum(r) }; });
  // 5) troca de andar (seletor manual de andares)
  await guard('trocaDeAndar', async () => {
    const L = app.levels; if (!L || !(L.maxLevel > 0)) return { skip: 'sem andares' };
    const g = big(), f = g.f, cx = (f.minX + f.maxX) / 2, cz = (f.minZ + f.maxZ) / 2; Y.orbit(cx, 1.5, cz, Math.hypot(f.maxX - f.minX, f.maxZ - f.minZ) / 2 + 8, 0.9, 0.8); await Y.settle(6); await sleep(800);
    const hid0 = await hiddenEnts(), res = {};
    for (const lv of [0, 1, null]) { fc.start([...hid0.keys()]); L.manual = lv; L._t = 1; for (let i = 0; i < 8; i++) await sleep(60); await frames(4); const r = fc.stop(); res['andar_' + lv] = { apareceram: Object.values(r.watch).filter(w => w.pxMax > 0).length, ...sum(r) }; }
    L.manual = null; L._t = 1; await sleep(500);
    return { escondidosAntes: hid0.size, ...res, violTotal: Object.values(res).reduce((a, q) => a + q.violacoes, 0) }; });
  // 6) câmera atravessando a espessura de paredes
  await guard('cameraNaParede', async () => {
    const ws = Object.values(st.scene.entities).filter(e => e.kind === 'wall' && e.a && e.b && (e.bottom || 0) < 0.5 && Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) > 2 && e.render !== false); if (!ws.length) return { skip: 'sem paredes' };
    fc.start([]); let n = 0;
    for (let i = 0; i < Math.min(6, ws.length); i++) { const w = ws[Math.floor(i * ws.length / 6)], mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2, l = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]), nx = -(w.b[1] - w.a[1]) / l, nz = (w.b[0] - w.a[0]) / l;
      for (let s = -0.7; s <= 0.7001; s += 0.1) { Y.free(mx + nx * s, (w.bottom || 0) + 1.5, mz + nz * s, Math.atan2(-nx, -nz) + (i % 2 ? Math.PI : 0)); await raf(); await raf(); n++; } }
    const r = fc.stop(); return { posicoes: n, ...sum(r) }; });
  // 7) parede arrastada para longe do canto: a extensão de ponta some no mesmo quadro
  await guard('paredeArrastada', async () => {
    await frames(3); let pick = null;
    for (const v of app.scenes.viewsOf('wall')) { const r = occ._ends.get(v.e?.id); if (!r || !occ._okIds.has(v.e.id)) continue; for (const k of ['a', 'b']) if (r[k] && occ._ext(v.e, v.e[k], r[k]) > 0) { pick = { v, k }; break; } if (pick) break; }
    if (!pick) return { skip: 'nenhuma parede com extensão de ponta' };
    const { v, k } = pick, e = v.e, r = occ._ends.get(e.id), ext0 = occ._ext(e, e[k], r[k]), dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz) || 1, a0 = e.a.slice(), b0 = e.b.slice(), sgn = k === 'a' ? 1 : -1;
    const px = e[k][0], pz = e[k][1]; Y.free(px - dz / l * 7, Y.groundY(px, pz) + 1.7 + (e.bottom || 0), pz + dx / l * 7, Math.atan2(dz / l, -dx / l), -0.05); await Y.settle(4);
    fc.start([]); await st.updateEntity(e.id, { a: [a0[0] + sgn * dx / l * 3, a0[1] + sgn * dz / l * 3], b: [b0[0] + sgn * dx / l * 3, b0[1] + sgn * dz / l * 3] }); await frames(2);
    const v2 = app.scenes.view(e.id), ext1 = occ._ext(v2.e, v2.e[k], r[k]); await frames(4); const rr = fc.stop();
    await st.updateEntity(e.id, { a: a0, b: b0 }); await sleep(600);
    return { parede: e.id, ponta: k, extAntes: +ext0.toFixed(3), extDepoisDeArrastar: +ext1.toFixed(3), ...sum(rr) }; });
  // 8) porta criada no canto entre duas paredes: o vizinho passa a ter abertura perto do canto e a extensão some
  await guard('portaNoCanto', async () => {
    await frames(3); let pick = null;
    for (const v of app.scenes.viewsOf('wall')) { const r = occ._ends.get(v.e?.id); if (!r || !occ._okIds.has(v.e.id)) continue; for (const k of ['a', 'b']) if (r[k] && occ._ext(v.e, v.e[k], r[k]) > 0) { const nid = r[k].find(id => occ._okIds.has(id)); if (nid && app.scenes.views.get(nid)?.e) { pick = { v, k, nid }; break; } } if (pick) break; }
    if (!pick) return { skip: 'nenhuma parede com extensão de ponta' };
    const { v, k, nid } = pick, e = v.e, w = app.scenes.views.get(nid).e, r = occ._ends.get(e.id), ext0 = occ._ext(e, e[k], r[k]);
    const ux = w.b[0] - w.a[0], uz = w.b[1] - w.a[1], wl = Math.hypot(ux, uz) || 1, ex = ux / wl, ez = uz / wl, t = (e[k][0] - w.a[0]) * ex + (e[k][1] - w.a[1]) * ez, dir = t + 1.1 <= wl ? 1 : -1;
    const da = [w.a[0] + ex * (t + dir * 0.05), w.a[1] + ez * (t + dir * 0.05)], db = [w.a[0] + ex * (t + dir * 1.05), w.a[1] + ez * (t + dir * 1.05)];
    const E2 = await import('/js/shared/entities.js'); const px = e[k][0], pz = e[k][1];
    Y.free(px - ez * 6, Y.groundY(px, pz) + 1.7 + (w.bottom || 0), pz + ex * 6, Math.atan2(ez, -ex), -0.05); await Y.settle(4);
    fc.start([]); await st.createEntities([E2.createEntity('door', { name: 'QA canto', a: da, b: db, bottom: w.bottom || 0, groupId: w.groupId })]);
    let ext1 = ext0, q = 0; for (; q < 120 && ext1 > 0; q++) { await raf(); ext1 = occ._ext(e, e[k], r[k]); } // a abertura chega à vista da parede alguns quadros depois de criar a porta (servidor + recálculo): espera até 120 quadros
    await frames(4); const rr = fc.stop(); const nOp = app.scenes.views.get(nid)?.openings?.length ?? -1;
    const d = Object.values(st.scene.entities).find(q => q.name === 'QA canto'); if (d) await st.deleteEntities([d.id]).catch(() => 0); await sleep(600);
    return { parede: e.id, vizinha: nid, ponta: k, extAntes: +ext0.toFixed(3), extComPortaNoCanto: +ext1.toFixed(3), quadrosAteSumir: q, aberturasNaVizinha: nOp, ...sum(rr) }; });
  fc.stop(); occ.hiddenSet = null; E.settings.occlusion = true;
  out.off = occ.off; return out;`;

const num = (o, k) => (o && typeof o[k] === 'number' ? o[k] : 0);
const evViol = o => (o && typeof o === 'object' ? Object.entries(o).reduce((a, [k, v]) => a + (k === 'violacoes' && typeof v === 'number' ? v : evViol(v)), 0) : 0);

export default async ({ page, base, outDir, msgs }) => {
  const res = {}, file = path.join(path.resolve(outDir), 'occ_check.json'); mkdirSync(path.dirname(file), { recursive: true });
  let first = true;
  for (const map of MAPS) {
    const R = res[map] = {};
    try {
      R.open = await openMap(page, base, map, { preset: PRESETS[0], join: first, extra: /hospital|mall/.test(map) ? { style: 'modern' } : {} }); first = false;
      await ev(page, O_HELPERS + ' return 1;');
      await ev(page, FC + ' return 1;');
      await ev(page, LIB + ' return 1;');
      if (process.env.OCC_OFF === '1') await ev(page, 'window.vtt.occlusion.off = true; return 1;'); // controle: módulo desligado
      for (const pr of PRESETS) {
        await setPreset(page, pr); const Q = R[pr] = {};
        for (const p of POSES) {
          const r = Q[p] = {};
          await ev(page, `await window.__o.pose('${p}'); return 1;`, 60000);
          r.check = await ev(page, 'return await window.__chk();', 120000);
          r.img = await ev(page, IMG, 120000);
          if (DO_AB) r.ab = await ev(page, AB, 600000);
          writeFileSync(file, JSON.stringify(res, null, 1));
        }
        if (RAND) { const rr = await ev(page, RANDP(RAND, 11 + map.length + pr.length), 900000); Q.rand = { n: rr.length, violacoes: rr.reduce((a, q) => a + q.violacoes, 0), violPx: rr.reduce((a, q) => a + q.violPx, 0), recortadas: rr.reduce((a, q) => a + q.recortadas, 0), opacas: rr.reduce((a, q) => a + q.opacas, 0), semPixel: rr.reduce((a, q) => a + q.semPixel, 0), ruins: rr.filter(q => q.violacoes).slice(0, 8), off: rr.some(q => q.off) }; }
        if (DO_EV && pr === PRESETS[0]) { R.eventos = await ev(page, EV, 900000); writeFileSync(file, JSON.stringify(res, null, 1)); }
      }
    } catch (e) { R.error = String(e.stack || e).slice(0, 900); }
    writeFileSync(file, JSON.stringify(res, null, 1));
  }
  // ---- resumo e critérios
  const sum = { violFixas: 0, violAleatorias: 0, violEventos: 0, imagem: [], ganho: {}, falhas: [], naoExercitados: [] };
  for (const [map, R] of Object.entries(res)) {
    if (R.error) { sum.falhas.push(map + ': erro'); continue; }
    for (const pr of PRESETS) {
      const Q = R[pr] || {};
      for (const p of POSES) {
        const q = Q[p]; if (!q) continue;
        sum.violFixas += num(q.check, 'violacoes');
        if (q.check?.off) sum.falhas.push(`${map}/${pr}/${p}: módulo se desligou`);
        if (q.img && q.img.ligado.px > q.img.ruido.px) { sum.imagem.push(`${map}/${pr}/${p}: ligado ${q.img.ligado.px} px > ruído ${q.img.ruido.px}`); }
        if (q.ab?.ref) { const g = (k, f = 'ms') => +((1 - q.ab[k][f] / q.ab.ref[f]) * 100).toFixed(1); sum.ganho[`${map}/${pr}/${p}`] = { ref: q.ab.ref.ms, refMin: q.ab.ref.min, parado: g('occ'), movendo: g('occMove'), paradoMin: g('occ', 'min'), movendoMin: g('occMove', 'min'), custoParadoMs: q.ab.custoParado?.totalMs, custoMovendoMs: q.ab.custoMovendo?.totalMs }; }
      }
      sum.violAleatorias += num(Q.rand, 'violacoes'); if (Q.rand?.off) sum.falhas.push(`${map}/${pr}: módulo se desligou nas aleatórias`);
    }
    sum.violEventos += evViol(R.eventos); if (R.eventos?.off) sum.falhas.push(`${map}: módulo se desligou nos eventos`);
    for (const [k, e] of Object.entries(R.eventos || {})) {
      if (k === 'off') continue;
      if (e?.erro) { sum.falhas.push(`${map}/${k}: ${e.erro.slice(0, 120)}`); continue; }
      if (e?.skip) { sum.naoExercitados.push(`${map}/${k}: pulado (${e.skip})`); continue; }
      if ((k === 'paredeDestruida' || k === 'portaReveladora') && !e.revelou) sum.naoExercitados.push(`${map}/${k}: o módulo não deixou de recortar nada em ${e.tentativas} tentativas`);
      if (k === 'telhadoOculto' && !(e.apareceramSemTelhado > 0)) sum.naoExercitados.push(`${map}/${k}: nada apareceu`);
      if (k === 'trocaDeAndar' && !(e.andar_0?.apareceram > 0 || e.andar_1?.apareceram > 0)) sum.naoExercitados.push(`${map}/${k}: nada apareceu`);
      if (k === 'paredeArrastada' && !(e.extAntes > 0 && e.extDepoisDeArrastar === 0)) sum.falhas.push(`${map}/${k}: extensão ${e.extAntes} -> ${e.extDepoisDeArrastar} (deveria ser >0 -> 0)`);
      if (k === 'portaNoCanto' && !(e.extAntes > 0 && e.extComPortaNoCanto === 0)) sum.falhas.push(`${map}/${k}: extensão ${e.extAntes} -> ${e.extComPortaNoCanto} (deveria ser >0 -> 0)`);
      if (k === 'raioX' && !e.raioXAtivoEmAlguma) sum.falhas.push(`${map}/${k}: raio-X não ficou ativo em nenhuma pose`);
    }
  }
  // ganho (4.4-4): cidade perto >= 15%, shopping dentro >= 20%, cidade/vila dentro >= 10%, nenhuma pose pior que +5% (usa o caso "movendo", o pessimista)
  const limites = []; const need = (key, v) => { const [mp, pp] = key.split('/'); if (!MAPS.includes(mp) || !PRESETS.includes(pp)) return; const g = sum.ganho[key]; if (!g) limites.push(`${key}: sem medida de ganho`); else if (g.movendo < v) limites.push(`${key}: ganho (movendo) ${g.movendo}% < ${v}% (parado ${g.parado}%)`); };
  if (DO_AB) { for (const pr of PRESETS) { need(`city/${pr}/perto`, 15); need(`city/${pr}/dentro`, 10); need(`village/${pr}/dentro`, 10); } need('mall/' + PRESETS[0] + '/dentro', 20); for (const [k, g] of Object.entries(sum.ganho)) if (g.movendo < -5) limites.push(`${k}: pior ${g.movendo}%`); }
  const bad = m => /pageerror|GL_INVALID|\[error\]/.test(m) && !GLWARN.test(m); // 'glGetProgramiv: Program object expected' aparece também com o módulo desligado (laço de vazão do A/B): só avisa
  const pass = sum.violFixas === 0 && sum.violAleatorias === 0 && sum.violEventos === 0 && !sum.falhas.length && !sum.imagem.length && !limites.length && !msgs.some(bad);
  return { pass, naoExercitados: sum.naoExercitados, violFixas: sum.violFixas, violAleatorias: sum.violAleatorias, violEventos: sum.violEventos, imagemAcimaDoRuido: sum.imagem, ganho: sum.ganho, abaixoDoAlvo: limites, falhas: sum.falhas, avisosGlProgramiv: msgs.filter(m => GLWARN.test(m)).length, msgs: msgs.filter(bad).slice(0, 8) };
};
