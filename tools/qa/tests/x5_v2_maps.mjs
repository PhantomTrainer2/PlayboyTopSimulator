// V8 (V2, 3.3c/3.4/A3a) — mapa gerado (MAP=village|forest|japan-feudal|ruins|city...) com hera, árvores e meio-fio:
// chamadas de desenho, GPU, programas, estatísticas da hera/meio-fio e prints. ORIG=1 mede o código de antes. Q=alta|media|ultra.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup, measureGpu, genMap, cam, CALLS_JS, routeOrigV2, PROGS_JS } from './x5_v2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const orig = await routeOrigV2(page);
  await joinAsGM(page, base);
  const Q = process.env.Q || 'alta', MAP = process.env.MAP || 'village';
  await setup(page, { Q });
  const out = { orig, Q, MAP };
  out.gen = await genMap(page, MAP, Number(process.env.SEED || 7));
  // o app dá à cena o nome do mapa gerado; o modo automático da hera lê o nome (genMap não faz isso)
  out.sceneName = await ev(page, `
    const G = await import('/js/engine/generators.js'), st = window.vtt.store;
    const m = G.generateMap(${JSON.stringify(MAP)}, { size: 'small', seed: ${Number(process.env.SEED || 7)} });
    if (m.scene?.name) await st.updateScene(st.viewSceneId, { name: m.scene.name });
    await new Promise(r => setTimeout(r, 1200));
    return st.scene?.name || null;`, 60000);
  out.wait = await settleWarm(page, 60000);
  await sleep(2500);
  out.progs0 = (await ev(page, PROGS_JS)).progs;
  out.ivy = await ev(page, `const a = window.vtt; return a.ivy ? { stats: a.ivy.stats, rebuilds: a.ivy.rebuilds, cfg: a.ivy.cfg() } : null;`);
  out.curbs = await ev(page, `const a = window.vtt; return a.curbs ? { count: a.curbs.count, ms: a.curbs.ms } : null;`);
  const c = out.gen.bounds ? [out.gen.bounds.minX + out.gen.bounds.size / 2, out.gen.bounds.minZ + out.gen.bounds.size / 2] : [0, 0];
  const views = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : [
    ['low', [c[0] + 8, 1.7, c[1] + 12], [c[0], 1.0, c[1]]],
    ['top', [c[0] + 0.1, 45, c[1] + 0.1], [c[0], 0, c[1]]],
    ['mid', [c[0] - 20, 9, c[1] + 25], [c[0], 0, c[1]]],
  ];
  out.views = {};
  for (const [name, pos, tgt] of views) {
    await cam(page, pos, tgt, 2500);
    out.views[name] = { calls: await ev(page, CALLS_JS, 60000), gpu: await measureGpu(page, 3500) };
    await page.screenshot({ path: `${outDir}/maps-${MAP}-${name}.png` });
  }
  // hera de perto: porta e janela, dos dois lados da parede (a hera não pode cobrir os vãos)
  if (!process.env.ORIG && out.ivy?.stats) {
    const spots = await ev(page, `
      const out = []; const ents = Object.values(window.vtt.store.scene.entities);
      for (const kind of ['door', 'window']) {
        const e = ents.find(x => x.kind === kind && Array.isArray(x.a) && Array.isArray(x.b)); if (!e) continue;
        const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2, dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz) || 1;
        out.push({ kind, mx, mz, nx: -dz / l, nz: dx / l });
      }
      return out;`);
    for (const s of spots) for (const sg of [1, -1]) {
      await cam(page, [s.mx + s.nx * 3.2 * sg, 1.5, s.mz + s.nz * 3.2 * sg], [s.mx, 1.4, s.mz], 2200);
      await page.screenshot({ path: `${outDir}/maps-${MAP}-${s.kind}${sg > 0 ? 'A' : 'B'}.png` });
    }
    out.spots = spots.length;
  }
  // hera ligada/desligada pelo mestre no meio do jogo: 0 programas novos
  if (!process.env.ORIG) {
    const p1 = (await ev(page, PROGS_JS)).progs;
    out.toggle = await ev(page, `
      const app = window.vtt, st = app.store, sid = st.viewSceneId, P = () => app.engine.renderer.info.programs.length, r = { p0: P() };
      await st.updateScene(sid, { 'ivy.mode': 'off' }); await new Promise(x => setTimeout(x, 1500)); r.off = { p: P(), mesh: !!app.ivy.mesh };
      await st.updateScene(sid, { 'ivy.mode': 'on' }); await new Promise(x => setTimeout(x, 2500)); r.on = { p: P(), mesh: !!app.ivy.mesh, leaves: app.ivy.stats?.leaves };
      await st.updateScene(sid, { 'ivy.mode': 'auto' }); await new Promise(x => setTimeout(x, 1500)); r.auto = { p: P(), mesh: !!app.ivy.mesh };
      return r;`, 60000);
    out.togglePass = out.toggle.on.p === out.toggle.p0 && out.toggle.off.p === out.toggle.p0;
    out.progsEnd = (await ev(page, PROGS_JS)).progs;
    out.progsDelta = out.progsEnd - p1;
  }
  // por parede (item do menu): o campo ivy da entidade vai e volta do servidor e a contagem de paredes com hera muda
  if (!process.env.ORIG && out.ivy?.stats) {
    out.wallIvy = await ev(page, `
      const app = window.vtt, st = app.store, w = Object.values(st.scene.entities).find(e => e.kind === 'wall' && !e.ivy);
      const r = { n0: app.ivy.stats?.walls };
      await st.updateEntity(w.id, { ivy: 'off' }); await new Promise(x => setTimeout(x, 1800));
      r.off = { field: st.scene.entities[w.id].ivy, walls: app.ivy.stats?.walls };
      await st.updateEntity(w.id, { ivy: null }); await new Promise(x => setTimeout(x, 1800));
      r.back = { field: st.scene.entities[w.id].ivy ?? null, walls: app.ivy.stats?.walls };
      return r;`, 40000);
    out.wallIvyPass = out.wallIvy.off.field === 'off' && out.wallIvy.off.walls === out.wallIvy.n0 - 1 && out.wallIvy.back.walls === out.wallIvy.n0;
  }
  // A3a: árvores do Japão por 'tree' (gerador orgânico) e nenhum pack:* antigo de árvore
  out.trees = await ev(page, `
    const c = {};
    for (const e of Object.values(window.vtt.store.scene.entities)) {
      if (e.kind !== 'prop') continue;
      const old = /^pack:(sakura|momiji|niwaki|ginkgo|sugi|matsu)/.test(e.primitive || '');
      if (e.primitive === 'tree' || old) { const k = e.primitive === 'tree' ? 'tree:' + (e.params?.species || '?') : e.primitive; c[k] = (c[k] || 0) + 1; }
    }
    return c;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]|shader|GL|WebGL/i.test(m)).slice(0, 8);
  out.pass = !out.errors.length;
  return out;
};
