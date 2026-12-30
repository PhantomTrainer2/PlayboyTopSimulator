// V9 (4.2, P2b): folha das espécies do catálogo de flora, no anel real do jogo: cada uma numa zona própria, de perto
// (~1,3 m), o canteiro inteiro em campo e a folha dos ícones do painel (drawSpeciesIcon). O lótus só nasce na água: fica só
// na folha de ícones. Cobra: toda espécie nasce na sua zona e 0 programas de shader compilados em quadro de jogo.
// Uso (em tools/qa): Q=ultra GPU=1 node run.mjs http://localhost:<porta> tests/y9_f4_especies_folha.mjs out/y9_f4_especies
import { mainEval, joinAsGM } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const run = async (page, code, timeout = 180000) => {
  const r = await mainEval(page, `const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms)), frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
const TV = () => app.scenes.viewsOf('terrain')[0];
const until = async (fn, ms = 20000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await wait(100); } return false; };
const settle = async () => { let last = -1, still = 0; for (let i = 0; i < 100 && still < 3; i++) { await wait(200); const v = TV(), g = v.flora?.stat.gen ?? -1; still = g === last && v.flora && v.flora.qi >= v.flora.queue.length ? still + 1 : 0; last = g; } await frames(6); };
` + code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
};

/** Junta fotos (base64) numa folha com rótulo em cada uma. */
const sheet = (page, shots, cols, size) => page.evaluate(async ([shots, cols, size]) => {
  const load = s => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + s; });
  const c = document.createElement('canvas'); c.width = cols * size; c.height = Math.ceil(shots.length / cols) * size;
  const g = c.getContext('2d'); g.fillStyle = '#202228'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < shots.length; i++) {
    const x = (i % cols) * size, y = Math.floor(i / cols) * size;
    g.drawImage(await load(shots[i][1]), x, y, size, size);
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(x, y, size, 24);
    g.fillStyle = '#fff'; g.font = '16px sans-serif'; g.fillText(shots[i][0], x + 6, y + 17);
  }
  return c.toDataURL('image/png').split(',')[1];
}, [shots, cols, size]);

export default async ({ page, base, outDir, msgs }) => {
  mkdirSync(outDir, { recursive: true });
  const out = {};
  const save = (name, b64) => writeFileSync(path.join(outDir, name + '.png'), Buffer.from(b64, 'base64'));
  await joinAsGM(page, base);
  await run(page, `
    const { createScene, createEntity } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'folha-flora' }) });
    st.viewScene(sc.id); await wait(800);
    await st.createEntities([createEntity('terrain', { size: 48, res: 97 })]);
    await st.updateScene(sc.id, { 'environment.timeOfDay': 10.5, 'environment.timeSpeed': 0, 'vision.fogOfWar': false, 'vision.globalLight': true, 'grid.show': false, 'weather.type': 'none', 'weather.wind': [0, 0], 'weather.gust': 0, 'weather.windRandom': 0 });
    await app.socket.request('scene.activate', { id: sc.id }, 30000);
    await until(() => TV()?.flora);
    await st.updateEntity(TV().e.id, { 'grass.flowers': 0 });
    return 1;`);
  out.warm = await settleWarm(page, 150000);
  await mainEval(page, PD + '; return 1;', 60000);
  const progs0 = await run(page, `window.__pd.mark('f'); return app.engine.renderer.info.programs.length;`);

  // uma zona por espécie (grade 6 × 4, 6 m entre centros), sem mudar a cor da grama (k = 0)
  const spots = await run(page, `
    const { FLORA_CATALOG } = await import('/js/build/floraArchetypes.js');
    const list = FLORA_CATALOG.filter(e => !e.water), spots = list.map((e, i) => ({ id: e.id, label: e.label, arch: e.arch, variant: e.variant, leaf: !!e.leaf, x: (i % 6 - 2.5) * 6, z: (Math.floor(i / 6) - 1.5) * 6 }));
    const changes = {};
    spots.forEach((s, i) => changes['grass.zones.z' + (100000 + i)] = { o: i, s: 'circle', p: [[s.x, s.z]], r: 1.6, f: 0, k: 0, c1: '#4c7a31', fl: { mode: 'species', sp: [s.id], dens: s.leaf ? 6 : 4, spread: 'even' } });
    await st.updateEntity(TV().e.id, changes);
    await settle();
    return spots;`);

  // em campo: o canteiro inteiro
  await run(page, `app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 17, 25); app.cameras.controls.target.set(0, 0, 1); app.cameras.controls.update(); await settle(); return 1;`);
  await page.screenshot({ path: path.join(outDir, 'campo.png') });
  // instâncias de cada espécie dentro da própria zona (lidas das páginas do anel)
  out.nasceram = await run(page, `
    const { LAYERS } = await import('/js/build/floraArchetypes.js');
    const ring = TV().flora, spots = ${JSON.stringify(spots)}, n = {};
    for (const s of spots) {
      const L = ring.layers[LAYERS.indexOf(s.arch)], O = L.off.array, T = L.tin.array; let c = 0;
      for (let o = 0; o < L.hwm * 32 * 4; o += 4) if (Math.hypot(O[o] - s.x, O[o + 1] - s.z) <= 2.3 && T[o + 3] === s.variant) c++;
      n[s.id] = c;
    }
    return n;`);

  const centro = await run(page, `const r = app.engine.renderer.domElement.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];`);
  const clip = { x: Math.round(centro[0] - 300), y: Math.round(centro[1] - 300), width: 600, height: 600 };
  const perto = [];
  for (const s of spots) {
    // mira na planta mais perto do centro da zona, na altura dela (aRand.y guarda (altura - 0,5) / 2)
    // primeiro vai até a zona: a grade de plantio muda com a faixa de distância, então a planta só é escolhida já de perto
    await run(page, `app.cameras.controls.target.set(${s.x}, 0.3, ${s.z}); app.engine.camera.position.set(${s.x} + 0.15, 1.15, ${s.z} + 1.15); app.cameras.controls.update(); await settle(); return 1;`);
    await run(page, `
      const { LAYERS } = await import('/js/build/floraArchetypes.js');
      const L = TV().flora.layers[LAYERS.indexOf('${s.arch}')], O = L.off.array, T = L.tin.array, R = L.rnd.array;
      let fx = ${s.x}, fz = ${s.z}, hm = 0.4, best = 1e9;
      for (let o = 0; o < L.hwm * 32 * 4; o += 4) {
        const d = Math.hypot(O[o] - ${s.x}, O[o + 1] - ${s.z});
        if (d < best && d <= 2.3 && T[o + 3] === ${s.variant}) { best = d; fx = O[o]; fz = O[o + 1]; hm = R[o + 1] / 255 * 2 + 0.5; }
      }
      const ty = ${s.leaf} ? 0.15 : hm * 0.8, dist = ${s.leaf} ? 1.1 : Math.max(0.8, hm);
      app.cameras.controls.target.set(fx, ty, fz); app.engine.camera.position.set(fx + 0.1, ty + 0.55 * dist, fz + dist); app.cameras.controls.update(); await settle(); return 1;`);
    perto.push([s.label, (await page.screenshot({ clip })).toString('base64')]);
  }
  save('perto_todas', await sheet(page, perto, 6, 360));
  const novas = new Set(['lily', 'yarrow', 'tulip', 'cornflower', 'hydrangea']);
  save('perto_novas', await sheet(page, perto.filter((_, i) => novas.has(spots[i].id)), 3, 600));
  out.programas = await run(page, `const r = window.__pd.report('f'); return { antes: ${progs0}, depois: app.engine.renderer.info.programs.length, emQuadro: r.byVia?.RENDER || 0 };`);

  // ícones do painel
  save('icones', await run(page, `
    const { FLORA_CATALOG, drawSpeciesIcon } = await import('/js/build/floraArchetypes.js');
    const S = 128, cols = 6, c = document.createElement('canvas'); c.width = cols * S; c.height = Math.ceil(FLORA_CATALOG.length / cols) * S;
    const g = c.getContext('2d'); g.fillStyle = '#2a2d34'; g.fillRect(0, 0, c.width, c.height);
    const t = document.createElement('canvas'); t.width = t.height = S;
    FLORA_CATALOG.forEach((e, i) => { const x = (i % cols) * S, y = Math.floor(i / cols) * S; drawSpeciesIcon(t.getContext('2d'), e.id, S); g.drawImage(t, x, y); g.fillStyle = '#fff'; g.font = '12px sans-serif'; g.fillText(e.label, x + 4, y + S - 5); });
    return c.toDataURL('image/png').split(',')[1];`));

  out.semPlanta = Object.entries(out.nasceram).filter(([, n]) => !n).map(([id]) => id);
  out.erros = msgs.filter(m => /pageerror|\[error\]|texture units|Shader Error/i.test(m)).slice(0, 12);
  out.pass = !out.semPlanta.length && out.programas.emQuadro === 0 && !out.erros.length;
  return out;
};
