// V8 (D2, 5.2a) — taverna: gera o mapa 'tavern', CONFERE as medidas pedidas (14x18, soco 3,2, balanço 0,4, inclinação do telhado,
// bar 5 m, lareira 2,5 m, mesas, luzes reais, quartos numerados, baú, loja) e ANDA de verdade (passo 0,12 m, surfaceHeightAt +
// physics.constrain): rua -> porta dupla -> salão -> escada -> mezanino -> porta do quarto 2. Fotos em 3ª pessoa.
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const out = { checks: {} };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); await import('/js/build/tavern.js'); return 1;`);
  await ev(page, `await __t2.clear(); return 1;`, 120000);
  const prog0 = await ev(page, `return __d2.info().programs;`);
  const mk = await ev(page, `
    const G = await import('/js/engine/generators.js'), st = window.vtt.store;
    const m = G.generateMap('tavern', { size: 'medium', seed: 5 });
    for (const e of m.entities) if (e.kind === 'door') e.state = 'open';
    const ents = structuredClone(m.entities);
    const t0 = performance.now(); const ids = [];
    for (let i = 0; i < ents.length; i += 60) { const r = await st.createEntities(ents.slice(i, i + 60)); ids.push(...(r?.ids || [])); }
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
    const s = await __d2.settle(3000);
    const E = m.entities;
    const stone = E.filter(e => e.kind === 'wall' && /\\(pedra\\)/.test(e.name));
    const xs = stone.flatMap(e => [e.a[0], e.b[0]]), zs = stone.flatMap(e => [e.a[1], e.b[1]]);
    const up = E.filter(e => e.kind === 'wall' && /Andar de cima/.test(e.name));
    const upx = up.flatMap(e => [e.a[0], e.b[0]]), thick = up[0]?.thickness || 0;
    const stoneT = stone[0]?.thickness || 0;
    const roofs = E.filter(e => e.primitive === 'roof');
    const bar = E.find(e => e.primitive === 'pack:inn-bar'), fp = E.find(e => e.primitive === 'pack:inn-fireplace');
    const lights = E.filter(e => e.kind === 'light');
    const rooms = E.filter(e => e.kind === 'door' && /^Quarto \\d/.test(e.name));
    const dec = id => E.reduce((a, e) => a + (e.primitive === 'pack:tower-decor' ? e.params.items.filter(i => i.id === id).length : 0), 0);
    return { createMs: Math.round(performance.now() - t0), pending: s.pending, n: E.length, kinds: __t2.count(E),
      meas: { stoneCenterW: +(Math.max(...xs) - Math.min(...xs)).toFixed(2), stoneCenterD: +(Math.max(...zs) - Math.min(...zs)).toFixed(2), stoneOuterW: +(Math.max(...xs) - Math.min(...xs) + stoneT).toFixed(2), stoneOuterD: +(Math.max(...zs) - Math.min(...zs) + stoneT).toFixed(2),
        stoneH: stone[0]?.height, jettyOverhang: +(((Math.max(...upx) + thick / 2) - (Math.max(...xs) + stoneT / 2))).toFixed(2),
        roofRise: roofs[0]?.params.height, roofW: roofs[0]?.params.w, roofPitchDeg: roofs[0] ? +(Math.atan2(roofs[0].params.height, roofs[0].params.w / 2) * 180 / Math.PI).toFixed(1) : 0, ridgeY: roofs[0] ? +(roofs[0].position[1] + roofs[0].params.height).toFixed(2) : 0,
        barLen: bar?.params.len, fireW: fp?.params.w, longTables: E.filter(e => e.primitive === 'pack:inn-table').length, roundTables: E.filter(e => e.primitive === 'pack:inn-table-round').length,
        benches: E.filter(e => e.primitive === 'pack:bench-wood').length, stools: E.filter(e => e.primitive === 'pack:stool').length,
        chandeliers: dec('pack:inn-chandelier'), decorItems: dec('pack:inn-decor'),
        rooms: rooms.map(r => r.name), beds: E.filter(e => e.primitive === 'pack:bed-medieval').length, chests: E.filter(e => e.interact?.type === 'chest').map(e => e.name), shop: !!E.find(e => e.primitive === 'pack:inn-bar')?.interact?.shop, innkeeper: !!E.find(e => e.shop && e.kind === 'token'),
        stairs: E.filter(e => e.stairs).length, fences: E.filter(e => e.primitive === 'fence').length, doorsDouble: E.filter(e => e.doorType === 'double').map(e => e.name), lights: lights.length, lightKelvin: lights.map(l => [l.name, l.kelvin]) } };`, 300000);
  const prog1 = await ev(page, `return __d2.info().programs;`);
  await ev(page, `window.__pk = new Set(window.vtt.engine.renderer.info.programs.map(p => p.cacheKey)); return 1;`);
  out.build = mk; out.programs = { before: prog0, after: prog1 };
  out.threeLights = await ev(page, `let n = 0, s = 0, pt = 0; const types = {}; window.vtt.engine.scene.traverse(o => { if (o.isLight && o.visible && o.intensity > 0) { n++; types[o.type] = (types[o.type] || 0) + 1; if (o.isPointLight || o.isSpotLight) pt++; if (o.castShadow) s++; } }); return { visible: n, pointOrSpot: pt, types, shadow: s };`);
  // caminhada real
  const w = await ev(page, `
    const app = window.vtt, st = app.store, sid = st.viewSceneId;
    const { createEntity } = await import('/js/shared/entities.js');
    const S = [0, 12.5];
    const surf = (x, z) => app.scenes.surfaceHeightAt(x, z, 20, null);
    await st.createEntities([createEntity('token', { name: 'Andarilha', position: [S[0], surf(S[0], S[1]), S[1]], facing: 0 })], sid);
    await new Promise(r => setTimeout(r, 1500));
    const tokId = Object.values(st.state.scenes[sid].entities).find(e => e.name === 'Andarilha')?.id, tk = st.entity(tokId);
    const blockedAt = [];
    const walk = (pts, fromY) => {
      let x = pts[0][0], z = pts[0][1], y = app.scenes.surfaceHeightAt(x, z, fromY ?? 0, tokId);
      const s = { blocked: 0, tooHigh: 0, maxY: y, steps: 0 };
      for (let i = 1; i < pts.length; i++) {
        const tx = pts[i][0], tz = pts[i][1], cnt = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
        for (let q = 0; q < cnt; q++) {
          const nx = x + (tx - x) / (cnt - q), nz = z + (tz - z) / (cnt - q);
          const tv = app.scenes.view(tokId); if (tv?.displayPos) tv.displayPos.set(x, y, z);
          const yg = app.scenes.surfaceHeightAt(nx, nz, y + 0.6, tokId);
          const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
          if (c.blocked) { s.blocked++; if (blockedAt.length < 8) blockedAt.push([+nx.toFixed(2), +y.toFixed(2), +nz.toFixed(2), i]); }
          const ny = app.scenes.surfaceHeightAt(c.pos[0], c.pos[2], y + 0.6, tokId);
          if (ny - y > 0.62) s.tooHigh++;
          x = c.pos[0]; z = c.pos[2]; y = ny; s.steps++; if (y > s.maxY) s.maxY = y;
        }
      }
      s.end = [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)];
      return s;
    };
    const legs = [];
    legs.push(['porta', walk([S, [0, 10], [0, 8.0], [0.0, 7.0]], 10)]);
    let y = legs[0][1].end[1];
    legs.push(['ate-escada', walk([[0, 7.0], [0, 2.6], [4.65, 2.6], [4.65, 3.7], [5.8, 3.7]], y)]); y = legs[1][1].end[1];
    legs.push(['subida', walk([[5.8, 3.7], [5.8, 2.8], [5.8, -1.0], [5.8, -2.4]], y)]); y = legs[2][1].end[1];
    legs.push(['galeria', walk([[5.8, -2.4], [4.6, -2.2], [-1.875, -2.2]], y)]); y = legs[3][1].end[1];
    legs.push(['quarto2', walk([[-1.875, -2.2], [-1.875, -3.6], [-1.875, -4.8]], y)]); y = legs[4][1].end[1];
    const maxY = Math.max(...legs.map(l => l[1].maxY)), blocked = legs.reduce((a, l) => a + l[1].blocked, 0), tooHigh = legs.reduce((a, l) => a + l[1].tooHigh, 0);
    return { maxY: +maxY.toFixed(2), reachedMezzanine: maxY >= 2.8, inRoom: legs[4][1].end[1] >= 2.8, blocked, tooHigh, blockedAt, legs: legs.map(([n, s]) => [n, s.blocked, +s.maxY.toFixed(2), s.end]) };`, 600000);
  out.walk = w;
  const shots = [
    ['ext_front', 9, 4.2, 25, 0, 3.6, 5], ['ext_side', 20, 11, 9, 3, 4.2, 2], ['ext_back', -14, 6, -22, 2, 4, -3],
    ['int_bar', 2.4, 1.8, 6.5, -4.0, 1.3, -1.5], ['int_fire', -4.5, 1.9, 2.5, 6.0, 1.2, 6.2], ['int_tables', 0.6, 2.2, 8.4, -3.5, 0.9, 3.5],
    ['mezzanine', -5.5, 4.4, -2.9, 2.5, 2.6, 6.0], ['room2', -1.875, 4.5, -4.2, -1.875, 3.3, -8.0],
  ];
  for (const [name, px, py, pz, tx, ty, tz] of (process.env.WALKONLY ? [] : shots)) {
    await ev(page, `__t2.cam(${px}, ${py}, ${pz}, ${tx}, ${ty}, ${tz}); await __t2.frames(45); return 1;`);
    await page.screenshot({ path: `${outDir}/tavern_${name}.png` });
  }
  out.programs.afterViews = await ev(page, `return __d2.info().programs;`);
  out.programs.newInViews = await ev(page, `return window.vtt.engine.renderer.info.programs.filter(p => !window.__pk.has(p.cacheKey)).map(p => p.name + ' | ' + p.cacheKey.slice(0, 110));`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.checks.walk = w.reachedMezzanine && w.inRoom && w.blocked === 0;
  out.checks.lights = mk.meas.lights <= 6;
  out.checks.meas = mk.meas.stoneH === 3.2 && mk.meas.roofPitchDeg >= 44 && mk.meas.roofPitchDeg <= 50 && mk.meas.longTables >= 4 && mk.meas.roundTables >= 2 && mk.meas.rooms.length >= 3;
  out.checks.noErrors = !out.errors.length;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
