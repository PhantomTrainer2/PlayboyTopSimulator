// V9 (5.1, F5-P0) — PORTÃO no navegador: torre de teste R 3,5, 4 andares, UMA escada em caracol. (a) menu Subir/Descer; (b) andando com as teclas
// (W de verdade, Shift para correr), parando em 5 pontos na subida e 5 na descida, entrando e saindo do terraço, pela porta. A direção do W é apontada
// para o próximo ponto da rota (o mesmo que o jogador faz girando a câmera). O equivalente sem navegador é y9_f5_nucleo_node.mjs.
// testTower() e route() são usados também pelos testes Node (por isso lib.mjs só é importada dentro do teste).
// Uso (em tools/qa): GPU=1 node run.mjs http://localhost:<porta> tests/y9_f5_espiral.mjs out/y9_f5_espiral   (OLD=1: engine/levels.js do último commit)

/**
 * Torre de teste (mesmo miolo, lajes e coroamento da torre redonda; parede por ringSegments; escada = spiralEntity). H = dependências do jogo.
 * Vai como texto para a página: não use nada de fora dela.
 */
export function testTower(H, { seed = 1, origin = [0, 0], rotation = 0, R = 3.5, n = 4 } = {}) {
  const { Builder, registerPrimitive, getPrimitive, ringSegments, spiralEntity, towerDims } = H;
  const D = towerDims(R, n), rc = R - 0.5, N = Math.max(12, Math.floor(Math.PI / Math.asin(Math.min(0.99, 0.6 / rc))));
  if (!getPrimitive('qa:ring-shell')) registerPrimitive('qa:ring-shell', {
    label: 'QA casca', hidden: true, collider: 'none', surface: 'stone',
    build: p => getPrimitive('pack:round-tower').build(p),
    segments: (e, root) => { const r = e.params.R - 0.5; return ringSegments(e, root, { r, N: Math.max(12, Math.floor(Math.PI / Math.asin(Math.min(0.99, 0.6 / r)))), top: towerDims(e.params.R, e.params.n).yPar, door: { w: 1.2, h: 2.2 } }); },
  });
  const B = new Builder({ groupId: 'qa-espiral-' + seed, origin, rotation, theme: 'medieval' });
  B.prop('qa:ring-shell', 0, 0, 0, 0, { name: 'Casca de teste', collider: 'none', level: 0, surface: 'stone', params: { R, n, seed, flag: '#7a1420' }, extra: { noCompanions: true, lodKeep: true } });
  const stairs = spiralEntity(B, { R, n, seed });
  const rf = B.prop('pack:round-tower-roof', 0, n * 3, 0, 0, { name: 'Telhado', collider: 'none', level: n, surface: 'stone', params: { R, n, seed, cone: false }, extra: { roof: true, roofHidden: false, noCompanions: true } });
  rf.footprint = { minX: origin[0] - R - 0.5, maxX: origin[0] + R + 0.5, minZ: origin[1] - R - 0.5, maxZ: origin[1] + R + 0.5, bottom: 0, top: n * 3 + 1.6 };
  B.ents.forEach((e, i) => { e.id = 'espiral-' + seed + '-' + i; });   // ids fixos: o teste acha as vistas
  return { ents: B.ents, stairs, B, R, n, N, rm: (D.rs0 + D.rIn) / 2 };
}

/**
 * Rota de ida e volta em coordenadas LOCAIS da torre: de fora, pela porta, escada acima, volta no terraço, escada abaixo e para fora.
 * Ângulo contínuo (graus, a partir de +Z para +X); a escada vai de 90° a 90° + 270°·n. `stop` = soltar as teclas ali; `tag` = conferir ali.
 */
export function route({ R, n, rm, lane = 0 }) {
  const pts = [], D = Math.PI / 180, r = rm + lane, top = 90 + 270 * n, ring = (deg, rad) => ({ x: rad * Math.sin(deg * D), z: rad * Math.cos(deg * D) });
  const line = (a, b, extra) => { const m = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.35)); for (let i = 1; i <= m; i++) pts.push({ x: a.x + (b.x - a.x) * i / m, z: a.z + (b.z - a.z) * i / m }); if (extra) Object.assign(pts[pts.length - 1], extra); };
  const arc = (from, to, rad, extra, stops = 0) => {
    const m = Math.max(1, Math.ceil(Math.abs(to - from) * D * rad / 0.35)), i0 = pts.length;
    for (let i = 1; i <= m; i++) pts.push(ring(from + (to - from) * i / m, rad));
    for (let s = 0; s < stops; s++) pts[i0 + Math.floor(m * (s + 0.5) / stops)].stop = true;
    if (extra) Object.assign(pts[pts.length - 1], extra);
  };
  const out = { x: 0, z: R + 1.5 }, door = { x: 0, z: r };
  pts.push({ ...out });
  line(out, door, { tag: 'dentro' });
  arc(0, 90, r, { tag: 'base' });
  arc(90, top, r, { tag: 'topo' }, 5);
  arc(top, top + 60, r, { tag: 'terraco' });
  line(ring(top + 60, r), ring(top + 60, 0.8));
  arc(top + 60, top + 420, 0.8, { tag: 'volta' });
  line(ring(top + 60, 0.8), ring(top + 60, r));
  arc(top + 60, top, r, { tag: 'descida' });
  arc(top, 90, r, { tag: 'base-volta' }, 5);
  arc(90, 0, r, null);
  line(door, out, { tag: 'fora' });
  return pts;
}

export default async ({ page, base }) => {
  const { mainEval, joinAsGM } = await import('../lib.mjs');
  if (process.env.OLD === '1') { const { routeSwap } = await import('./v6d_lib.mjs'); await routeSwap(page, {}, ['engine/levels.js']); }
  await joinAsGM(page, base);
  const run = async (code, ms = 180000) => { const r = await mainEval(page, code, ms); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = { cases: [] };
  await run(`
    const app = window.vtt, st = app.store;
    await import('/js/build/spiralCore.js'); // nada no jogo importa o núcleo ainda (torres, sino e moinho vão importar)
    const G = await import('/js/engine/generators.js'), P = await import('/js/engine/primitives.js'), S = await import('/js/build/spiralCore.js'), T = await import('/js/build/roundTower.js');
    const { createScene, createEntity } = await import('/js/shared/entities.js');
    const testTower = ${testTower.toString()};
    const route = ${route.toString()};
    window.__sp = { testTower, route, createScene, createEntity, H: { Builder: G.Builder, registerPrimitive: P.registerPrimitive, getPrimitive: P.getPrimitive, ringSegments: S.ringSegments, spiralEntity: S.spiralEntity, towerDims: T.towerDims } };
    return true;`);
  const CASES = [{ seed: 1, origin: [0, 0], rotation: 0, lane: 0, fast: false }, { seed: 2, origin: [23.9, -8.1], rotation: 37, lane: -0.35, fast: true }, { seed: 3, origin: [-31.9, 16], rotation: 211, lane: 0.35, fast: false }];
  for (const c of CASES) {
    const setup = await run(`
      const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms)), Q = window.__sp, c = ${JSON.stringify(c)};
      const scr = await app.socket.request('scene.create', { scene: Q.createScene({ name: 'Espiral ' + c.seed, bounds: { minX: -80, minZ: -80, size: 160 } }) });
      st.viewScene(scr.id); await app.socket.request('scene.activate', { id: scr.id });
      const t = Q.testTower(Q.H, c), local = Q.route({ R: t.R, n: t.n, rm: t.rm, lane: c.lane });
      await st.createEntities(t.ents, scr.id);
      const S = t.stairs, p0 = t.B.P(local[0].x, local[0].z);
      await st.createEntities([Q.createEntity('token', { name: 'Subidor ' + c.seed, position: [p0[0], 0, p0[1]], facing: 0 })], scr.id);
      let id = null, t0 = performance.now();
      while (performance.now() - t0 < 60000) {
        id = Object.values(st.scene.entities).find(e => e.name === 'Subidor ' + c.seed)?.id;
        if (id && app.scenes.view(id) && t.ents.every(e => app.scenes.view(e.id)?.content)) break;
        await wait(200);
      }
      await wait(1500);
      Q.cur = { c, scr: scr.id, id, stairs: S.id, pts: local.map(q => { const [x, z] = t.B.P(q.x, q.z); return { x, z, stop: !!q.stop, tag: q.tag || null }; }), axis: c.origin, rm: t.rm };
      return { id, views: t.ents.map(e => !!app.scenes.view(e.id)?.content) };`);
    // (a) menu Subir/Descer
    const menu = await run(`
      const app = window.vtt, Q = window.__sp, C = Q.cur, v = app.scenes.view(C.id), S = app.store.entity(C.stairs), res = {};
      app.cameras.setMode('orbit'); app.cameras.focusOn([C.axis[0], 3, C.axis[1]]);
      for (const up of [true, false]) {
        const start = up ? S.stairs.bottom : S.stairs.top;
        v.displayPos.set(...start); v.targetPos.copy(v.displayPos); await app.store.moveToken(C.id, start, 0);
        const m = { drop: 0, radial: 0, t0: performance.now() };
        let done = false; const p = app.levels.climb(S, v, up).then(() => { done = true; });
        while (!done) {
          await new Promise(r => requestAnimationFrame(r));
          const q = v.displayPos, g = app.scenes.surfaceHeightAt(q.x, q.z, q.y + 0.6, C.id);
          m.drop = Math.max(m.drop, q.y - g); m.radial = Math.max(m.radial, Math.abs(Math.hypot(q.x - C.axis[0], q.z - C.axis[1]) - C.rm));
        }
        await p; await new Promise(r => setTimeout(r, 600));
        const q = v.displayPos; res[up ? 'sobe' : 'desce'] = { s: +((performance.now() - m.t0) / 1000).toFixed(2), y: +q.y.toFixed(3), piso: +app.scenes.surfaceHeightAt(q.x, q.z, q.y + 0.6, C.id).toFixed(3), maxVao: +m.drop.toFixed(3), maxRadial: +m.radial.toFixed(3) };
      }
      return res;`, 120000);
    // (b) teclas
    await run(`
      const app = window.vtt, Q = window.__sp, C = Q.cur, v = app.scenes.view(C.id);
      const p = [C.pts[0].x, 0, C.pts[0].z]; v.displayPos.set(...p); v.targetPos.copy(v.displayPos); await app.store.moveToken(C.id, p, 0);
      app.cameras.setMode('follow', { view: v });
      const K = C.keys = { i: 1, hold: false, stops: [], tags: {}, drop: 0, fell: 0, y: 0, frames: 0 };
      const V = v.displayPos.constructor, orig = C.orig = app.cameras.followMoveInput.bind(app.cameras);
      app.cameras.followMoveInput = () => {
        if (!orig() || K.hold || K.i >= C.pts.length) return null;   // W de verdade comanda; a rota só aponta a direção
        const q = v.displayPos;
        K.drop = Math.max(K.drop, K.y - q.y); K.y = q.y; K.frames++;
        if (q.y < -0.2) K.fell++;
        while (K.i < C.pts.length && Math.hypot(C.pts[K.i].x - q.x, C.pts[K.i].z - q.z) < 0.32) {
          const w = C.pts[K.i++];
          if (w.tag) K.tags[w.tag] = +q.y.toFixed(3);
          if (w.stop) { K.hold = true; return null; }
        }
        const w = C.pts[Math.min(K.i, C.pts.length - 1)], dx = w.x - q.x, dz = w.z - q.z, L = Math.hypot(dx, dz) || 1;
        return new V(dx / L, 0, dz / L);
      };
      return true;`);
    if (c.fast) await page.keyboard.down('Shift');
    await page.keyboard.down('w');
    const t0 = Date.now();
    let k = null;
    while (Date.now() - t0 < 240000) {
      k = await run(`
        const app = window.vtt, C = window.__sp.cur, K = C.keys, v = app.scenes.view(C.id);
        await new Promise(r => setTimeout(r, 700));
        if (K.hold) { const q = v.displayPos.clone(); await new Promise(r => setTimeout(r, 800)); K.stops.push({ y: +v.displayPos.y.toFixed(3), mexeu: +v.displayPos.distanceTo(q).toFixed(3), vao: +(v.displayPos.y - app.scenes.surfaceHeightAt(q.x, q.z, q.y + 0.6, C.id)).toFixed(3) }); K.hold = false; }
        return { i: K.i, n: C.pts.length, drop: +K.drop.toFixed(3), fell: K.fell, tags: K.tags, stops: K.stops, y: +v.displayPos.y.toFixed(3) };`);
      if (k.i >= k.n) break;
    }
    await page.keyboard.up('w');
    if (c.fast) await page.keyboard.up('Shift');
    await run(`const C = window.__sp.cur; window.vtt.cameras.followMoveInput = C.orig; return true;`);
    const near = (a, b) => Math.abs(a - b) <= 0.1;
    const okMenu = near(menu.sobe.y, 12) && near(menu.sobe.piso, 12) && near(menu.desce.y, 0.08) && near(menu.desce.piso, 0.08) && [menu.sobe, menu.desce].every(m => m.maxVao <= 0.35 && m.maxRadial <= 0.1 && m.s <= 11);
    const okKeys = !!k && k.i >= k.n && k.drop <= 0.35 && !k.fell && near(k.tags.topo, 12) && near(k.tags.terraco, 12) && near(k.tags.volta, 12) && near(k.tags['base-volta'], 0.08) && k.stops.length === 10 && k.stops.every(s => s.mexeu < 0.02 && Math.abs(s.vao) <= 0.2);
    out.cases.push({ case: c, views: setup.views, menu, keys: k, okMenu, okKeys });
  }
  out.pass = out.cases.length === 3 && out.cases.every(c => c.okMenu && c.okKeys);
  return out;
};
