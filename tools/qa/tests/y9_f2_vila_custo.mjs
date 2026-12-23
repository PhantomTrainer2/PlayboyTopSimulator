// Custo por quadro da vila que NÃO depende do resto do PC: desenhos e triângulos enviados à placa (contados no WebGL) e tempo de JS por quadro
// (mediana e p10: o p10 é o quadro sem interrupção de outros programas). Serve para comparar duas versões com ruído de máquina.
// V9 (F3P-5): ATENÇÃO — compare versões SÓ por `triangulosSemFlora` e `desenhos`. `triangulos` inclui a flora, que varia ±5% de uma cena para
// outra na MESMA versão (floraRing desenha o pico de páginas já usado, que depende do id sorteado do terreno e do caminho da câmera).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await page.addInitScript(() => {
    const c = window.__c = { draws: 0, tris: 0, flora: 0, js: [], per: [], on: false }, P = WebGL2RenderingContext.prototype, raf = window.requestAnimationFrame.bind(window);
    const T = (m, n) => m === 4 ? n / 3 : 0;
    for (const [k, n, inst] of [['drawElements', 1, 0], ['drawArrays', 2, 0], ['drawElementsInstanced', 1, 4], ['drawArraysInstanced', 2, 3]]) { const f = P[k]; P[k] = function (...a) { c.draws++; c.tris += T(a[0], a[n]) * (inst ? a[inst] : 1); return f.apply(this, a); }; }
    let fr = -1, acc = 0;
    window.requestAnimationFrame = cb => raf(t => { if (t !== fr) { if (c.on && fr >= 0) { c.js.push(acc); c.per.push([c.draws, c.tris, c.tris - c.flora]); } c.draws = c.tris = c.flora = 0; acc = 0; fr = t; } const s = performance.now(); try { cb(t); } finally { acc += performance.now() - s; } });
  });
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, sc = app.scenes, info = app.engine.renderer.info, wait = ms => new Promise(r => setTimeout(r, ms)), c = window.__c;
    const { generateMap } = await import('/js/engine/generators.js'), { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400)).catch(() => 0);
    await st.createEntities([createEntity('token', { name: 'Herói', position: [0, 0, 0] }), createEntity('token', { name: 'Goblin', position: [2, 0, 1] })]);
    let last = -1, still = 0; for (let i = 0; i < 80 && still < 6; i++) { await wait(1000); const n = info.programs.length + sc.views.size; still = n === last ? still + 1 : 0; last = n; }
    const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * p)]; }, out = { entidades: sc.views.size, programas: info.programs.length, preset: app.engine.settings?.preset, vistas: {} };
    app.cameras.setMode('orbit');
    // V9 (F3P-5): triângulos da flora contados à parte, malha a malha (userData.flora)
    const R = app.engine.renderer, rbd = R.renderBufferDirect;
    R.renderBufferDirect = function (...a) { const t = c.tris; rbd.apply(this, a); if (a[4]?.userData?.flora) c.flora += c.tris - t; };
    for (const [n, p, t] of [['praca', [0, 9, 16], [0, 1, 0]], ['alto', [30, 35, 40], [0, 0, 0]], ['rua', [6, 2.2, 6], [-10, 1.5, -10]]]) {
      app.engine.camera.position.set(...p); app.cameras.controls.target.set(...t); app.cameras.controls.update(); await wait(3000);
      c.js.length = c.per.length = 0; c.on = true; const t0 = performance.now(); await wait(7000); c.on = false;
      out.vistas[n] = { quadros: c.js.length, fps: +(1000 * c.js.length / (performance.now() - t0)).toFixed(1), js_p10: +q(c.js, .1).toFixed(2), js_p50: +q(c.js, .5).toFixed(2), desenhos: q(c.per.map(x => x[0]), .5), triangulos: Math.round(q(c.per.map(x => x[1]), .5)), triangulosSemFlora: Math.round(q(c.per.map(x => x[2]), .5)) };
    }
    return out;`, 240000);
  return { ...(r.r || r), pass: !!r.ok };
};
