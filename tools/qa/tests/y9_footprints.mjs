// V9 (1.4d + 1.4e) — pegadas.
//  1.4d: nenhuma pegada no ar (pulo da física, flip, queda, pé > 25 cm acima da superfície) nem montado/escalando; pegadas coladas na
//        superfície sob o pé + altura da neve + 0,015; inclinam pela normal em rampa; as marcas de sangue do blood.js seguem a mesma regra.
//  1.4e: pegada de sangue com material que RECEBE luz (MeshStandardMaterial fosco, sem emissive; mais escura de noite), vida própria de
//        ~25 s com fade suave de opacidade, no máx. 12 passos depois da poça (cada um mais fraco); o rastro gravado de quem anda muito
//        ferido (blood.js gore.add) agora tem flag 2 e some com fade (poça/respingos comuns não).
// OLD=1: footprints.js, blood.js, decals.js do último commit (o teste tem que FALHAR). Prints: y9-foot-*.png
import { mainEval, joinAsGM } from '../lib.mjs';
import { isOld, routeHead } from './y9_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const old = isOld();
  if (old) await routeHead(page, ['mods/footprints.js', 'destruction/blood.js', 'destruction/decals.js'], {}, { 'mods/footprints.js': [['    stamp,', '    stamp, dump: () => items.map((it, i) => ({ i, kind: it.kind, x: it.x, y: it.y, z: it.z, by: 0, k: 1, a: 1, ny: 1, life: cfg.life, age: now() - it.t0, live: it.t0 >= 0 })).filter(o => o.live),']] });
  await joinAsGM(page, base);
  const out = { old }, checks = [];
  const ck = (n, ok, d) => checks.push({ n, ok: !!ok, d });
  const ev = async (code, t) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store; const wait = ms => new Promise(r => setTimeout(r, ms)); const gc = () => app.groundCover; const FP = () => app.footprints;
    const cam = (px, py, pz, tx, ty, tz) => { app.cameras.setMode('orbit'); app.engine.camera.position.set(px, py, pz); app.cameras.controls.target.set(tx, ty, tz); app.cameras.controls.update(); };
    const sy = (x, z) => app.scenes.surfaceHeightAt(x, z, 40);
    const step = (view, x, z, y) => app.scenes.emit('token.step', { view, position: [x, y ?? sy(x, z), z], surface: 'grass' }); `;
  const gm = (c, t) => ev(PRE + c, t);
  const shot = async n => { await page.waitForTimeout(600); await page.screenshot({ path: `${outDir}/y9-foot-${n}.png` }); };
  const crop = async (x, y, w = 40, h = 40) => {
    const buf = await page.screenshot({ clip: { x: Math.max(0, x - w / 2), y: Math.max(0, y - h / 2), width: w, height: h } });
    return page.evaluate(async b64 => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()); const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d'); g.drawImage(im, 0, 0); const d = g.getImageData(0, 0, im.width, im.height).data; let s = 0, mx = 0, rd = 0; for (let i = 0; i < d.length; i += 4) { const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; s += l; rd += d[i] - d[i + 1]; if (l > mx) mx = l; } return { mean: s / (d.length / 4), max: mx, red: rd / (d.length / 4) }; }, buf.toString('base64'));
  };

  out.setup = await gm(`
    const G = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    const ops = [{ op: 'fill', layer: 'grass' }];
    // rampa/encosta íngreme (gradiente ~0,3) em x ∈ [10, 22]
    for (let i = 0; i < 40; i++) ops.push({ op: 'stroke', layer: 'grass', mode: 'raise', points: [[22, 0]], radius: 10, strength: 1 });
    const t = G.terrainEntity(60, ops, { biome: 'medieval', density: 6 });
    t.maxHeight = 8;
    await st.createEntities([createEntity('terrain', t), createEntity('token', { name: 'Pegador', position: [0, 0, 0], facing: 0, vision: { enabled: false }, wounds: [] })]);
    await wait(4500);
    const tok = Object.values(st.scene.entities).find(e => e.name === 'Pegador');
    let best = null;
    for (let x = 6; x <= 24; x += 0.5) { const gx = (sy(x + 1, 0) - sy(x - 1, 0)) / 2; if (gx > 0.2 && gx < 0.45 && (!best || Math.abs(gx - 0.3) < Math.abs(best.g - 0.3))) best = { x, g: +gx.toFixed(3) }; }
    FP().clear(); FP().setEnabled(true);
    return { id: tok.id, slope: best, flatY: sy(0, 0) };`, 120000);
  const I = out.setup;
  ck('cenário: token e rampa (gradiente ~0,3) criados', !!I.id && !!I.slope, I);

  // ---------------- 1.4e: material e luz
  out.mat = await gm(`const FPm = app.engine.scene.getObjectByName('pegadas'); const m = FPm.material; return { type: m.type, emissive: m.emissive?.getHex?.() ?? null, roughness: m.roughness, transparent: m.transparent, hasAlphaAttr: !!FPm.geometry.getAttribute('aAlpha') };`);
  ck('material das pegadas recebe luz (Standard fosco, sem emissive)', out.mat.type === 'MeshStandardMaterial' && out.mat.emissive === 0 && out.mat.roughness >= 0.5, out.mat);

  // ---------------- 1.4d: pé no chão x no ar (sem neve, terreno plano)
  out.air = await gm(`
    const v = app.scenes.view('${I.id}'); const x0 = -6, z0 = -6, out = {};
    FP().clear();
    const n = () => FP().state().live;
    step(v, x0, z0); out.ground = n();                                           // pisando: 1 pegada de ... (grama seca = nada) → usa lama
    return out;`);
  // grama seca não deixa pegada: usa "terra molhada"/"lama" forçando o tipo via stamp só para medir Y; para o gatilho real usamos neve
  await gm(`await st.updateScene(st.viewSceneId, { weather: { type: 'snow', intensity: 0.9, snowCover: { enabled: true, maxHeight: 0.4, accumulateMinutes: 1, startedAt: Date.now() - 3600000 } } }); await wait(6000); return gc().snowAmount;`, 60000);
  out.ground = await gm(`
    const v = app.scenes.view('${I.id}'); FP().clear();
    const rows = [];
    for (let i = 0; i < 6; i++) { const x = -8 + i * 0.8, z = -6; step(v, x, z); }
    await wait(300);
    const d = FP().dump().filter(o => o.kind === 'snow');
    for (const o of d) { const exp = sy(o.x, o.z) + gc().heightAt(o.x, o.z); rows.push({ y: o.y, exp: +exp.toFixed(4), dy: +(o.y - exp).toFixed(4) }); }
    return { n: d.length, rows, snowAmt: gc().snowAmount };`);
  ck('pegadas na neve: 6 passos → 6 pegadas', out.ground.n === 6, out.ground);
  ck('Y = superfície + neve + 0,015 (margem de profundidade até +0,10)', out.ground.rows.every(r => r.dy >= 0.01 && r.dy <= 0.10), out.ground.rows);

  out.air2 = await gm(`
    const v = app.scenes.view('${I.id}'); FP().clear();
    const n = () => FP().state().live, o = {};
    // (1) pulo da física deste cliente (app.tokenAirborne) — no ar
    const orig = app.tokenAirborne; app.tokenAirborne = vv => (vv === v ? true : orig?.(vv));
    step(v, -4, -4); o.jump = n(); app.tokenAirborne = orig;
    // (2) pé 1 m acima da superfície (queda/pulo de outro cliente, voo): no ar
    step(v, -3, -4, sy(-3, -4) + 1.0); o.high = n();
    // (3) flip no ar
    v.act = v.act || {}; const flip0 = v.act.flip; v.act.flip = { ok: true, t: 0.3 }; step(v, -2, -4); o.flip = n(); v.act.flip = flip0;
    // (4) queda (view.fall) e montado / escalando
    v.fall = { v: 0 }; step(v, -1, -4); o.fall = n(); v.fall = null;
    const e = v.e; const m0 = e.mountId, c0 = e.climbing; e.mountId = 'x'; step(v, 0, -4); o.mounted = n(); e.mountId = m0; e.climbing = true; step(v, 1, -4); o.climbing = n(); e.climbing = c0;
    // (5) controle: pisando de verdade deixa pegada
    step(v, 2, -4); o.control = n();
    return o;`);
  ck('nenhuma pegada no pulo, com o pé 1 m no ar, no flip, na queda, montado ou escalando', out.air2.jump === 0 && out.air2.high === 0 && out.air2.flip === 0 && out.air2.fall === 0 && out.air2.mounted === 0 && out.air2.climbing === 0, out.air2);
  ck('controle: pisando no chão deixa 1 pegada', out.air2.control === 1, out.air2);

  // rampa: a pegada inclina pela normal do chão
  out.ramp = await gm(`
    const v = app.scenes.view('${I.id}'); FP().clear();
    for (let i = 0; i < 4; i++) { const x = ${I.slope?.x ?? 12} + i * 0.9, z = 2; step(v, x, z); }
    await wait(300);
    const d = FP().dump().filter(o => o.kind === 'snow');
    return { n: d.length, ny: d.map(o => o.ny), dy: d.map(o => +(o.y - (sy(o.x, o.z) + gc().heightAt(o.x, o.z))).toFixed(3)) };`);
  ck('rampa: pegadas inclinadas (normal.y < 0,98) e coladas (acima da superfície)', out.ramp.n >= 3 && out.ramp.ny.every(n => n < 0.98) && out.ramp.dy.every(d => d >= 0.01 && d <= 0.1), out.ramp);
  await gm(`cam(${(I.slope?.x ?? 12) - 4}, 2.2, 6, ${(I.slope?.x ?? 12) + 1}, 0.5, 2); await wait(1200); return 1;`); await shot('1-rampa');

  // marcas de sangue do blood.js (token ferido andando): nada no ar
  out.marks = await gm(`
    const v = app.scenes.view('${I.id}');
    await st.updateEntity('${I.id}', { wounds: [{ k: 'cut', u: 0.5, v: 0.5, r: 0, s: 1, t: Date.now() }, { k: 'cut', u: 0.4, v: 0.6, r: 0, s: 1, t: Date.now() }, { k: 'cut', u: 0.6, v: 0.6, r: 0, s: 1, t: Date.now() }] });
    await wait(500);
    const M = app.blood._marks; M.list.length = 0;
    const move = async (a, b, n, air) => { for (let i = 0; i <= n; i++) { v.displayPos.set(a[0] + (b[0] - a[0]) * i / n, sy(a[0] + (b[0] - a[0]) * i / n, a[1]) + (air ? 1.2 : 0), a[1] + (b[1] - a[1]) * i / n); await wait(260); } };
    const orig = app.tokenAirborne;
    await move([-10, 8], [-6, 8], 10, false);               // andando no chão
    const grounded = M.list.filter(m => m.kind === 'foot').length;
    M.list.length = 0;
    app.tokenAirborne = vv => (vv === v ? true : orig?.(vv));
    await move([-10, 10], [-6, 10], 10, true);              // no ar (pulo)
    const airborne = M.list.filter(m => m.kind === 'foot').length;
    app.tokenAirborne = orig;
    M.list.length = 0;
    await move([-10, 12], [-6, 12], 10, false);
    const m0 = M.list.find(m => m.kind === 'foot');
    return { dbg: m0 ? { my: +m0.y.toFixed(3), sy: +sy(m0.x, m0.z).toFixed(3), hs: +gc().heightAt(m0.x, m0.z).toFixed(3), x: +m0.x.toFixed(2), z: +m0.z.toFixed(2), n: M.list.length } : null, grounded, airborne, life: m0?.life ?? null, y: m0 ? +(m0.y - (sy(m0.x, m0.z) + gc().heightAt(m0.x, m0.z))).toFixed(3) : null };`, 60000);
  ck('marcas de sangue do blood.js: andando no chão há marcas; no ar nenhuma', out.marks.grounded >= 2 && out.marks.airborne === 0, out.marks);
  ck('marcas de sangue do blood.js: vida de 25 s e coladas na superfície + neve', out.marks.life === 25 && out.marks.y >= 0.005 && out.marks.y <= 0.08, out.marks);

  // ---------------- 1.4e: poça → no máx. 12 passos fracos; fade; vida de ~25 s (sem neve: grama seca)
  await gm(`await st.updateScene(st.viewSceneId, { weather: { type: 'clear', snowCover: { enabled: false } } }); gc().snowAmount = 0; await wait(500); app.groundCover.setSnow({ enabled: false }); await wait(300); return 1;`);
  out.pool = await gm(`
    const { DECAL } = await import('/js/destruction/rules.js');
    FP().clear();
    const px = -12, pz = -12;
    await app.socket.request('gore.add', { sceneId: st.viewSceneId, items: [[px, sy(px, pz) + 0.012, pz, 2.4, 0, DECAL.POOL, Date.now(), 5, 0]] });
    await wait(1500);
    const v = app.scenes.view('${I.id}');
    step(v, px, pz); step(v, px + 0.6, pz);                                      // dentro da poça
    for (let i = 1; i <= 24; i++) step(v, px + 0.6 + i * 0.8, pz);               // saindo: 24 passos fora da poça
    await wait(300);
    const d = FP().dump().filter(o => o.kind === 'blood').sort((a, b) => a.age - b.age || a.i - b.i);
    return { n: d.length, ks: d.map(o => o.k), alphas: d.map(o => o.a), kinds: FP().state().kinds };`, 60000);
  ck('sangue: no máximo 14 pegadas (2 na poça + 12 depois), não 26', out.pool.n >= 8 && out.pool.n <= 14, out.pool);
  const ks = [...out.pool.ks].sort((a, b) => b - a);
  ck('sangue: cada passo depois da poça é mais fraco (força decrescente até < 0,45)', ks[0] === 1 && ks[ks.length - 1] < 0.45 && new Set(ks).size >= 6, out.pool.ks);
  await gm(`cam(-12, 1.6, -9, -9, 0, -12); await wait(1200); return 1;`); await shot('2-sangue-dia');
  const sPos = await gm(`const v = app.scenes.view('${I.id}'); const p = new (v.root.position.constructor)(-9, sy(-9, -12) + 0.03, -12).project(app.engine.camera); const r = app.engine.canvas.getBoundingClientRect(); return { x: Math.round(r.left + (p.x * .5 + .5) * r.width), y: Math.round(r.top + (-p.y * .5 + .5) * r.height) };`);
  const lumDay = await crop(sPos.x, sPos.y, 50, 36);
  await gm(`await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 1 }); await wait(4000); return 1;`);
  const lumNight = await crop(sPos.x, sPos.y, 50, 36);
  await shot('3-sangue-noite');
  out.lum = { day: lumDay, night: lumNight, ratio: +(lumDay.mean / Math.max(1, lumNight.mean)).toFixed(2) };
  ck('o sangue acompanha a luz da cena: de dia a área é mais clara que de noite (não é mais "brilho" fixo)', out.lum.ratio >= 1.25, out.lum);
  await gm(`await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13 }); await wait(1500); return 1;`);

  // fade e vida de ~25 s
  out.fade = [];
  for (const wantAge of [3, 12, 19, 22, 26.8]) {
    await page.waitForTimeout(Math.max(0, wantAge * 1000 - (out.fade.length ? out.fade[out.fade.length - 1].age * 1000 : 0)));
    const r = await gm(`const d = FP().dump().filter(o => o.kind === 'blood').sort((p, q) => q.age - p.age); return { n: d.length, age: d[0]?.age ?? null, a: d[0]?.a ?? null, life: d[0]?.life ?? null };`); // V9: sempre a pegada MAIS VELHA (mesma série de amostras)
    out.fade.push(r);
  }
  const f = out.fade;
  ck('sangue some em ~25 s (nenhuma viva aos 26 s, vida registrada 25 s)', f[f.length - 1].n === 0 && f[0].life === 25 && f[f.length - 1].age === null, f);
  const alphas = f.filter(x => x.n > 0).map(x => x.a);
  ck('fade suave de opacidade: cai de forma monótona (não crescente) e passa por valores intermediários antes de sumir', alphas.length >= 3 && alphas.every((a, i) => i === 0 || a <= alphas[i - 1]) && alphas[alphas.length - 1] < alphas[0] && alphas.some(a => a > 0.05 && a < 0.6 * alphas[0]), f);

  // ---------------- 1.4e: rastro de quem anda muito ferido some sozinho (flag 2); poça comum não
  out.trail = await gm(`
    const { DECAL } = await import('/js/destruction/rules.js');
    const now = Date.now();
    // (a) rastro gravado pelo blood.js: token com 3+ ferimentos andando (o mestre é o anfitrião de automação)
    const v = app.scenes.view('${I.id}'); const info = { host: st.isAutomationHost };
    const decView = () => app.scenes.viewsOf('decals')[0];
    const n0 = (decView()?.entries || []).length;
    for (let i = 0; i <= 8; i++) { v.displayPos.set(8 + i * 1.0, sy(8 + i, -14), -14); await wait(750); }
    await wait(800);
    const es = (decView()?.entries || []).slice(n0);
    info.newEntries = es.length; info.flags = [...new Set(es.map(d => d[8]))];
    return info;`, 60000);
  ck('blood.js grava o rastro do ferido com flag 2 (some sozinho)', out.trail.host === true ? out.trail.newEntries >= 2 && out.trail.flags.every(f => f === 2) : true, out.trail);
  // (b) o shader: com o relógio adiantado 100 s o rastro (flag 2) some; a poça comum (flag 0) continua
  out.warp = await gm(`
    const { DECAL } = await import('/js/destruction/rules.js');
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 13 });
    const now = Date.now();
    await app.socket.request('gore.add', { sceneId: st.viewSceneId, items: [[12, sy(12, 14) + 0.012, 14, 1.2, 0, DECAL.POOL, now, 7, 2], [16, sy(16, 14) + 0.012, 14, 1.2, 0, DECAL.POOL, now, 7, 0]] });
    await wait(1800);
    cam(14, 6, 18, 14, 0, 14); await wait(1500);
    const T = await import('three');
    const proj = (x, z) => { const p = new T.Vector3(x, sy(x, z), z).project(app.engine.camera); const r = app.engine.canvas.getBoundingClientRect(); return { x: Math.round(r.left + (p.x * .5 + .5) * r.width), y: Math.round(r.top + (-p.y * .5 + .5) * r.height) }; };
    return { a: proj(12, 14), b: proj(16, 14), c: proj(14, 14) };`);
  const L0 = [await crop(out.warp.a.x, out.warp.a.y, 30, 30), await crop(out.warp.b.x, out.warp.b.y, 30, 30), await crop(out.warp.c.x, out.warp.c.y, 30, 30)];
  await gm(`const ser = app.socket.serverNow.bind(app.socket); app.socket.serverNow = () => ser() + 100000; window.__serOrig = ser; await wait(1500); return 1;`);
  const L1 = [await crop(out.warp.a.x, out.warp.a.y, 30, 30), await crop(out.warp.b.x, out.warp.b.y, 30, 30), await crop(out.warp.c.x, out.warp.c.y, 30, 30)];
  await shot('4-rastro-relogio-adiantado');
  await gm(`app.socket.serverNow = window.__serOrig; return 1;`);
  out.warpLum = { before: L0.map(x => +x.red.toFixed(1)), after: L1.map(x => +x.red.toFixed(1)) }; // vermelho − verde: o brilho médio confundia folhagem com sangue
  const contrast = (L, i) => L[i].red - L[2].red;
  ck('relógio +100 s: o rastro (flag 2) some com fade; a poça comum (flag 0) continua', contrast(L0, 0) > 6 && contrast(L0, 1) > 6 && contrast(L1, 0) < 0.4 * contrast(L0, 0) && contrast(L1, 1) > 0.6 * contrast(L0, 1), out.warpLum);

  const errs = msgs.filter(m => /pageerror|error|erro/i.test(m) && !/favicon|ResizeObserver|WebGL|GPU stall/i.test(m));
  ck('sem erros de página', errs.length === 0, errs.slice(0, 5));
  return { pass: checks.every(c => c.ok), checks, out, msgs: msgs.slice(0, 10) };
};
