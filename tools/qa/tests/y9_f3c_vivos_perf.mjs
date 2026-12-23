// V9 (3.3, pacote 1): A/B da horda (plano F3C, 6c): 50 e 150 goblins à vista, parados e andando, ABABAB na MESMA execução
// (A = mods/bestiary.js do último commit, textura única; B = boneco por token). Contexto novo por variante; mesma câmera e os
// mesmos `facing`. Andar é só local (view.targetPos), para não medir a rede. RODADAS=3 (padrão); Q=ultra para o preset Ultra.
// Limite: 150 → p95 ≤ antigo+4 ms e mediana ≤ antigo+2 ms; 50 → p95 ≤ antigo+2 ms (média das rodadas).
// Uso: GPU=1 node run.mjs http://localhost:3601 tests/y9_f3c_vivos_perf.mjs out/y9_f3c_vivos
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

const probe = () => {
  const c = window.__c = { draws: 0, up: 0, js: [], per: [], dt: [], on: false }, P = WebGL2RenderingContext.prototype, raf = window.requestAnimationFrame.bind(window);
  for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = P[k]; P[k] = function (...a) { c.draws++; return f.apply(this, a); }; }
  for (const k of ['texImage2D', 'texSubImage2D']) { const f = P[k]; P[k] = function (...a) { c.up++; return f.apply(this, a); }; }
  let fr = -1, acc = 0;
  window.requestAnimationFrame = cb => raf(t => { if (t !== fr) { if (c.on && fr >= 0) { c.js.push(acc); c.dt.push(t - fr); c.per.push([c.draws, c.up]); } c.draws = c.up = 0; acc = 0; fr = t; } const s = performance.now(); try { cb(t); } finally { acc += performance.now() - s; } });
};

const run = n => `
  const app = window.vtt, st = app.store, sc = app.scenes, info = app.engine.renderer.info, c = window.__c;
  const wait = ms => new Promise(r => setTimeout(r, ms)), raf = () => new Promise(r => requestAnimationFrame(r));
  const { createEntity } = await import('/js/shared/entities.js'), { monsterById } = await import('/js/dnd/monsters.js'), { monsterTokenFields } = await import('/js/dnd/build.js');
  app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 11, 15); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update();
  const N = ${n}, cols = N > 60 ? 15 : 10, front = Math.atan2(15, 0), ents = [];
  await app.bestiary.ready('goblin'); await app.bestiary.warm('goblin');
  for (let i = 0; i < N; i++) {
    const x = (i % cols - (cols - 1) / 2) * 1.25, z = (Math.floor(i / cols) - (Math.ceil(N / cols) - 1) / 2) * 1.25;
    const f = monsterTokenFields(monsterById('goblin'), { position: [x, 0, z], name: 'G' + i });
    f.facing = front + (i % 8) * Math.PI / 4;
    ents.push(createEntity('token', f));
  }
  const ids = [];
  for (let i = 0; i < ents.length; i += 10) { const r = await st.createEntities(ents.slice(i, i + 10)); ids.push(...r.ids); await wait(30); }
  for (let i = 0; i < 600 && ids.some(id => !sc.view(id)?.mesh); i++) await raf();
  await wait(5000);
  const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * p)]; };
  const measure = async () => {
    c.js.length = c.per.length = c.dt.length = 0; c.on = true; await wait(6000); c.on = false;
    return { quadros: c.dt.length, p50: +q(c.dt, .5).toFixed(2), p95: +q(c.dt, .95).toFixed(2), max: +q(c.dt, 1).toFixed(1), js_p50: +q(c.js, .5).toFixed(2), js_p95: +q(c.js, .95).toFixed(2), desenhos: q(c.per.map(x => x[0]), .5), envios: +(c.per.reduce((a, x) => a + x[1], 0) / Math.max(1, c.per.length)).toFixed(1) };
  };
  const views = ids.map(id => sc.view(id));
  const out = { n: N, comControlador: views.filter(v => v.custom?.controller).length, parado: await measure() };
  const base = views.map(v => v.targetPos.x);
  let go = true;
  const t0 = performance.now();
  const loop = () => { if (!go) return; const t = (performance.now() - t0) / 1000; for (let i = 0; i < views.length; i++) views[i].targetPos.x = base[i] + 0.55 * Math.sin(t * 2.4 + i); requestAnimationFrame(loop); };
  loop();
  await wait(5000);
  out.andando = await measure();
  go = false;
  out.programas = info.programs.length;
  out.texturas = info.memory.textures;
  await st.deleteEntities(ids);
  for (let i = 0; i < 300 && ids.some(id => sc.view(id)); i++) await raf();
  await wait(1500);
  return out;
`;

export default async ({ browser, base }) => {
  const rounds = +(process.env.RODADAS || 3);
  const res = { A: [], B: [] }, errors = [];
  for (let k = 0; k < rounds; k++) for (const v of ['A', 'B']) {
    const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(v + ': ' + e.message));
    page.on('dialog', d => d.accept().catch(() => { }));
    await page.addInitScript(probe);
    if (v === 'A') await routeSwap(page, {}, ['mods/bestiary.js']);
    await joinAsGM(page, base);
    if (process.env.Q) await mainEval(page, `const app = window.vtt, R = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS['${process.env.Q}'], preset: '${process.env.Q}' }); await new Promise(r => setTimeout(r, 4000));`, 60000);
    const one = {};
    for (const n of [50, 150]) { const r = await mainEval(page, run(n), 120000); one[n] = r.ok ? r.r : { erro: r.e.slice(0, 400) }; }
    res[v].push(one);
    await ctx.close();
  }
  const media = {}, falhas = [];
  for (const n of [50, 150]) for (const modo of ['parado', 'andando']) {
    const m = v => { const o = {}; for (const k of ['p50', 'p95', 'js_p50', 'js_p95', 'desenhos', 'envios']) o[k] = +(res[v].reduce((a, r) => a + (r[n]?.[modo]?.[k] ?? NaN), 0) / res[v].length).toFixed(2); return o; };
    const a = m('A'), b = m('B');
    media[n + ' ' + modo] = { antes: a, depois: b };
    const lim95 = n === 150 ? 4 : 2;
    if (!(b.p95 <= a.p95 + lim95)) falhas.push(`${n} ${modo}: p95 ${a.p95} → ${b.p95} (limite +${lim95})`);
    if (n === 150 && !(b.p50 <= a.p50 + 2)) falhas.push(`${n} ${modo}: p50 ${a.p50} → ${b.p50} (limite +2)`);
  }
  // o "depois" tem que ser mesmo o boneco por token e o "antes" a textura única
  for (const n of [50, 150]) { if (res.B.some(r => r[n]?.comControlador !== n)) falhas.push('B sem controlador em ' + n); if (res.A.some(r => r[n]?.comControlador !== 0)) falhas.push('A não é a versão antiga em ' + n); }
  return { preset: process.env.Q || 'alta', rodadas: rounds, media, falhas, erros: errors, bruto: res, pass: !falhas.length && !errors.length };
};
