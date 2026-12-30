// V9 (5.1, F5-P0) — núcleo da Fase 5 em Node (sem navegador): UV em metros (pbrKit), escada em caracol de uma entidade (spiralCore) e o PORTÃO:
// subir e descer a torre de teste pelo menu e pelas teclas, com o código real do jogo (LevelManager, Interaction._tick, ganchos de movement.js,
// TokenPhysics, SceneManager.surfaceHeightAt sobre as malhas reais, contornos do PropView).
// Uso: node tools/qa/tests/y9_f5_nucleo_node.mjs [api|uv|subida]   (sem argumento: tudo)
//   OLD=1: engine/levels.js de antes deste pacote (e96ed6d): a subida e a API têm de REPROVAR.
import { registerHooks } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { testTower, route } from './y9_f5_espiral.mjs';

const OLD = process.env.OLD === '1'; delete process.env.OLD;   // a lib da F3A trocaria TODOS os arquivos (os novos nem existiam): aqui só o levels.js
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const oldLevels = () => execFileSync('git', ['-C', ROOT, 'show', 'e96ed6d:public/js/engine/levels.js'], { maxBuffer: 1 << 24 });
registerHooks({ load(url, ctx, next) { return url.endsWith('/engine/levels.js?old') || (OLD && url.endsWith('/engine/levels.js')) ? { format: 'module', shortCircuit: true, source: oldLevels() } : next(url, ctx); } });

const { imp, THREE } = await import('./y9_f3a_lib.mjs');
const G = await imp('engine/generators.js'), P = await imp('engine/primitives.js'), T = await imp('build/roundTower.js'), S = await imp('build/spiralCore.js'), K = await imp('build/pbrKit.js');
const L = await imp('engine/levels.js'), Lold = await import(pathToFileURL(path.join(ROOT, 'public/js/engine/levels.js')).href + '?old'), CK = await imp('build/cityKit.js'), K3 = await imp('build/kit3d.js'), GEO = await imp('shared/geometry.js');
const H = { Builder: G.Builder, registerPrimitive: P.registerPrimitive, getPrimitive: P.getPrimitive, ringSegments: S.ringSegments, spiralEntity: S.spiralEntity, towerDims: T.towerDims };
const PI = Math.PI, DEG = PI / 180;
let fails = 0;
const ok = (cond, msg, extra = '') => { if (!cond) fails++; console.log(`${cond ? 'ok   ' : 'FALHA'} ${msg}${extra !== '' ? '  ' + extra : ''}`); };
const want = process.argv[2], part = id => !want || want === id;
const meshesOf = o => { const out = []; o.traverse(m => { if (m.isMesh) out.push(m); }); return out; };
const tris = g => (g.index ? g.index.count : g.attributes.position.count) / 3;

// ------------------------------------------------------------------ relógio virtual (o _walkPath usa performance.now + requestAnimationFrame)
const frames = [];
let clock = 0;
const realNow = performance.now.bind(performance);
const virtualTime = () => { performance.now = () => clock; globalThis.requestAnimationFrame = fn => frames.push(fn); };
const realTime = () => { performance.now = realNow; };
async function drive(promise, dt, sample) { let n = 0; while (frames.length && n < 5000) { clock += dt * 1000; frames.shift()(); n++; sample?.(); } await promise; return n; }

// ------------------------------------------------------------------ api
if (part('api')) {
  console.log('# api');
  ok(['tube', 'sector', 'slab', 'lay', 'towerDims', 'flightStart', 'fillFlight'].every(k => typeof T[k] === 'function') && T.SLOT_FROM > 0 && T.SLOT_TO > T.SLOT_FROM, 'roundTower exporta o núcleo');

  // passos do caminho
  const flight = { position: [3, 1, -2], rotation: [0, 0.7, 0], stairs: { helix: { rm: 2.5, a0: 1.571, sweep: +(270 * DEG).toFixed(3), y0: 0.08, y1: 3 } } };
  ok(L.stairPath(flight).length === 15 && JSON.stringify(L.stairPath(flight)) === JSON.stringify(Lold.stairPath(flight)), '270°: caminho idêntico ao de antes (14 passos)', L.stairPath(flight).length - 1);
  ok(L.stairPath(flight, 6).length === 7, '2º parâmetro continua valendo');
  const t = testTower(H), hx = t.stairs.stairs.helix, pts = L.stairPath(t.stairs);
  let cut = 0;
  for (let i = 1; i < pts.length; i++) cut = Math.max(cut, hx.rm - Math.hypot((pts[i][0] + pts[i - 1][0]) / 2, (pts[i][2] + pts[i - 1][2]) / 2));
  ok(pts.length - 1 >= 56 && cut <= 0.05, '1080°: passos proporcionais, a corda não corta o miolo', `${pts.length - 1} passos, desvio ${cut.toFixed(3)} m`);

  // duração do caminho
  virtualTime();
  const durations = [];
  for (const total of [1, 5, 12, 19.9, 20.1, 40, 100]) {
    const v = { displayPos: new THREE.Vector3(), targetPos: new THREE.Vector3(), e: { id: 'x' } };
    const t0 = clock, p = L.LevelManager.prototype._walkPath.call({ app: { engine: { elapsed: 0 }, interaction: {} } }, v, [[total, 0, 0]]);
    await drive(p, 1 / 100);
    durations.push([total, +((clock - t0) / 1000).toFixed(2)]);
  }
  realTime();
  const before = m => Math.min(3.5, Math.max(0.6, m / 2.1));
  ok(durations.filter(d => d[0] <= 20).every(([m, s]) => Math.abs(s - before(m)) <= 0.02), 'até 20 m: duração igual à de antes');
  ok(durations.filter(d => d[0] > 20).every(([m, s]) => s <= 10.02 && s >= Math.min(10, m / 2.1) - 0.02), 'acima de 20 m: passo de ~2,1 m/s, no máximo 10 s', JSON.stringify(durations));

  // uma entidade, uma malha, os mesmos degraus
  const ends = L.stairEnds(t.stairs);
  ok(t.ents.filter(e => e.stairs).length === 1 && t.stairs.stairs.fromLevel === 0 && t.stairs.stairs.toLevel === 4 && Math.abs(hx.sweep - 4 * 270 * DEG) < 0.002, 'spiralEntity: uma entidade, térreo → 4º, 4 × 270°');
  ok(Math.abs(ends.bottom[1] - 0.08) < 1e-6 && Math.abs(ends.top[1] - 12) < 1e-6 && ['bottom', 'top'].every(k => ends[k].every((v, i) => Math.abs(v - t.stairs.stairs[k][i]) < 0.01)), 'pontas: 0,08 e 12 m, iguais em stairEnds', JSON.stringify(ends));
  const build = (id, p) => { const o = P.getPrimitive(id).build(p); return meshesOf(o.object || o); };
  const one = build('pack:spiral-stairs', { R: 3.5, n: 4, seed: 7 }), flights = [0, 1, 2, 3].flatMap(f => build('pack:round-tower-flight', { R: 3.5, n: 4, f, seed: 7 }));
  const sum = flights.reduce((a, m) => a + tris(m.geometry), 0), box = ms => ms.reduce((b, m) => b.union(new THREE.Box3().setFromObject(m)), new THREE.Box3());
  ok(one.length === 1 && tris(one[0].geometry) === sum && box(one).min.distanceTo(box(flights).min) < 1e-4 && box(one).max.distanceTo(box(flights).max) < 1e-4, '1 malha com os degraus dos 4 lances', `${tris(one[0].geometry)} triângulos`);
  ok(one[0].material === flights[0].material, 'mesmo material dos lances (nenhum programa novo)');
  ok(build('pack:spiral-stairs', { R: 4, n: 12, seed: 1 })[0].geometry === build('pack:spiral-stairs', { R: 4, n: 8, seed: 1 })[0].geometry, 'n limitado a 8 (geometria em cache)');
  ok(build('pack:spiral-stairs', { R: 3.5, n: 4, seed: 7, tone: '#7a3020' })[0].geometry !== one[0].geometry, 'tone muda a cor (outra geometria)');

  // parede poligonal com vão e verga
  for (const N of [12, 15, 24]) {
    const root = new THREE.Group(); root.position.set(4, 5, -3); root.rotation.y = 0.6;
    const segs = S.ringSegments({ id: 'w' }, root, { r: 3, N, top: 13, door: { w: 1.2, h: 2.2 } });
    const lintel = segs.filter(s => Math.abs(s.bottom - 7.2) < 1e-6), gap = lintel.length === 1 ? Math.hypot(lintel[0].b[0] - lintel[0].a[0], lintel[0].b[1] - lintel[0].a[1]) : -1;
    const shoot = (th, y) => { const dx = Math.sin(th), dz = Math.cos(th), c = Math.cos(0.6), sn = Math.sin(0.6), wx = dx * c + dz * sn, wz = -dx * sn + dz * c; return GEO.sweepCircle(4, -3, 4 + wx * 5, -3 + wz * 5, 0.25, segs, y, y + 1.7).blocked; };
    let holes = 0; for (let i = 0; i < 180; i++) { const th = i * 2 * DEG; if (!shoot(th, 5) && Math.abs(Math.atan2(Math.sin(th), Math.cos(th))) > 0.25) holes++; }
    ok(segs.length === N && Math.abs(gap - 1.2) < 1e-6 && !shoot(0, 5) && shoot(0, 8) && holes === 0, `ringSegments N=${N}: vão de 1,2 m, verga a 2,2 m, sem frestas`, `vão ${gap.toFixed(3)}`);
  }
  const ring = S.ringSegments({ id: 'w' }, new THREE.Group(), { r: 3, N: 16, bottom: 12, top: 12.75, vision: false, light: false });
  ok(ring.length === 16 && ring.every(s => s.move && !s.vision && !s.light && s.bottom === 12), 'ringSegments sem porta e sem bloquear visão (peitoril)');
}

// ------------------------------------------------------------------ uv
if (part('uv')) {
  console.log('# uv (metros)');
  /** densidade por triângulo: valores singulares de d(uv)/d(metros) × escala (1 = certo) */
  const density = (g, s, filter = null) => {
    const p = g.attributes.position, uv = g.attributes.uv, ix = g.index, n = ix ? ix.count : p.count;
    let lo = 9, hi = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      const id = [0, 1, 2].map(q => (ix ? ix.getX(i + q) : i + q));
      a.fromBufferAttribute(p, id[0]); b.fromBufferAttribute(p, id[1]); c.fromBufferAttribute(p, id[2]);
      e1.subVectors(b, a); e2.subVectors(c, a); nn.crossVectors(e1, e2);
      if (nn.length() < 1e-5 || (filter && !filter(nn.clone().normalize()))) continue;
      x.copy(e1).normalize(); y.crossVectors(nn.normalize(), x);
      const m = [e1.dot(x), e2.dot(x), e1.dot(y), e2.dot(y)], det = m[0] * m[3] - m[1] * m[2];
      const du1 = uv.getX(id[1]) - uv.getX(id[0]), du2 = uv.getX(id[2]) - uv.getX(id[0]), dv1 = uv.getY(id[1]) - uv.getY(id[0]), dv2 = uv.getY(id[2]) - uv.getY(id[0]);
      const J = [(du1 * m[3] - du2 * m[2]) / det, (du2 * m[0] - du1 * m[1]) / det, (dv1 * m[3] - dv2 * m[2]) / det, (dv2 * m[0] - dv1 * m[1]) / det];
      const q = J[0] ** 2 + J[1] ** 2 + J[2] ** 2 + J[3] ** 2, d = Math.abs(J[0] * J[3] - J[1] * J[2]), r = Math.sqrt(Math.max(0, q * q - 4 * d * d));
      lo = Math.min(lo, Math.sqrt(Math.max(0, (q - r) / 2)) * s); hi = Math.max(hi, Math.sqrt((q + r) / 2) * s);
    }
    return [+lo.toFixed(3), +hi.toFixed(3)];
  };
  const good = ([lo, hi]) => lo >= 0.95 && hi <= 1.05;
  const check = (name, surf, s, fill, filter) => { const m = K.PBR(null, 'qa:' + name, fill, surf), d = density(m.geometry, s, filter); ok(good(d), `${name} (${surf}, escala ${s} m)`, `densidade ${d.join(" a ")}`); return m; };
  check('caixa de 1 m', 'stone', 2, (add, k) => k.box(1, 1, 1, '#999999'));
  check('caixa de 10 m', 'stone', 2, (add, k) => k.box(10, 10, 10, '#999999'));
  check('água de telhado', 'roof-tiles', 1.5, (add, k) => k.box(6, 0.15, 3.6, '#999999', 0, 4, 0, 0.5, -0.6));
  check('cilindro R 1 de 12 lados', 'brick', 1.6, (add, k) => k.cyl(1, 1, 3, '#999999', 2, 0, 1, 12));
  check('cilindro R 4', 'plaster', 2, (add, k) => k.cyl(4, 4, 10, '#999999', 0, 0, 0, 40));
  check('cilindro deitado', 'wood', 1.6, (add, k) => k.cyl(0.3, 0.3, 5, '#999999', 0, 2, 0, 12, PI / 2));
  check('haste', 'planks', 2, (add, k) => k.rod([0, 0, 0], [3, 2, 1], 0.2, '#999999', 8));
  check('tubo da torre (UV reescrita)', 'stone', 2, add => add(T.tube(3, 3, 9, 0.4, 5, false), '#999999'));
  check('tubo interno (face invertida)', 'stone', 2, add => add(T.tube(2.6, 0, 6, 0.2, 5.5, true), '#999999'));
  check('setor de degrau', 'cobblestone', 2, add => add(T.sector(1.4, 2.7, 0, 0.3, 1, 0.34), '#999999'));
  check('cone (tampa)', 'thatch', 1.5, (add, k) => k.cyl(2, 3, 2, '#999999', 0, 0, 0, 40), n => Math.abs(n.y) > 0.99);
  // as fiadas acompanham a água: v cresce subindo a ladeira, u anda na horizontal
  {
    const g = K.PBR(null, 'qa:agua', (add, k) => k.box(4, 0.1, 3, '#999999', 0, 0, 0, 0, -0.7), 'roof-tiles').geometry, p = g.attributes.position, uv = g.attributes.uv, nr = g.attributes.normal;
    let n = 0, up = 0;
    for (let i = 0; i + 2 < p.count; i += 3) {
      if (nr.getY(i) < 0.5 || nr.getY(i) > 0.99) continue;
      for (const [a, b] of [[i, i + 1], [i + 1, i + 2], [i, i + 2]]) { const dy = p.getY(b) - p.getY(a), dx = p.getX(b) - p.getX(a); if (Math.abs(dx) < 1e-6 && Math.abs(dy) > 0.1) { n++; if ((uv.getY(b) - uv.getY(a)) * dy > 0 && Math.abs(uv.getX(b) - uv.getX(a)) < 1e-6) up++; } }
    }
    ok(n > 0 && up === n, 'telhado: v sobe a água, u constante na linha de maior declive', `${up}/${n}`);
  }
  {
    const hi = K.PBR(null, 'qa:pilha', (add, k) => k.cyl(1, 1, 3, '#999999', 0, 3, 0, 16), 'stone').geometry.attributes.uv;
    let lo = 1e9; for (let i = 0; i < hi.count; i++) if (i < 16 * 6) lo = Math.min(lo, hi.getY(i));
    ok(Math.abs(lo - 1.5) < 1e-4, 'cilindros empilhados continuam a textura (v = y/escala)', lo.toFixed(3));
  }
  const a = K.metricUV(new THREE.BoxGeometry(5, 3, 2), 'stone'), c = K.metricUV(new THREE.CylinderGeometry(2, 2, 4, 24), 'stone');
  ok(!a.index && good(density(a, 2)) && good(density(c, 2)), 'metricUV(geo, surf) direto em caixa e cilindro', `${density(a, 2)} ${density(c, 2)}`);
  const sm = CK.SM(null, 'qa:ref', (add, k) => k.box(1, 1, 1, '#999999'), 'stone'), pb = K.PBR(null, 'qa:ref2', (add, k) => k.box(1, 1, 1, '#999999'), 'stone');
  ok(sm.material === pb.material && K.PBR(null, 'qa:ref2', () => { throw new Error('não deveria refazer'); }, 'stone').geometry === pb.geometry, 'material igual ao texV das peças da cidade; geometria em cache');
  let threw = false; try { K.PBR(null, 'qa:x', () => { }, 'nao-existe'); } catch { threw = true; }
  ok(threw && ['plaster', 'stone', 'wood', 'planks', 'roof-tiles', 'thatch', 'cobblestone', 'brick'].every(s => K.metricUV(new THREE.BoxGeometry(1, 1, 1), s)), 'as 8 superfícies do contrato existem; desconhecida dá erro');
}

// ------------------------------------------------------------------ subida (PORTÃO)
if (part('subida')) {
  console.log('# subida' + (OLD ? ' (levels.js ANTIGO)' : ''));
  const { SceneManager } = await imp('engine/sceneManager.js'), { TokenPhysics } = await imp('engine/physics.js'), { Interaction } = await imp('engine/interaction.js');
  const { PropView } = await imp('engine/entities/propView.js'), { installMovement } = await imp('actions/movement.js'), { B } = await imp('actions/util.js');
  L.LevelManager.prototype._renderWidget = () => { };

  function world(t) {
    const views = new Map();
    for (const e of t.ents) {
      const built = P.getPrimitive(e.primitive).build(e.params || {}, {}), content = built.object || built, root = new THREE.Group();
      root.position.fromArray(e.position); root.rotation.set(...(e.rotation || [0, 0, 0])); root.add(content); root.updateMatrixWorld(true);
      views.set(e.id, { e, content, root });
    }
    const tk = { e: { id: 'tk', kind: 'token', facing: 0, collider: { radius: 0.25, height: 1.7 } }, displayPos: new THREE.Vector3(), targetPos: new THREE.Vector3(), root: new THREE.Group() };
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-PI / 2), new THREE.MeshBasicMaterial()); ground.updateMatrixWorld(true);
    const sm = Object.assign(Object.create(SceneManager.prototype), { views, ground, mapPlane: { visible: false }, heightHooks: [] });
    sm.on = () => { }; sm.view = id => (id === 'tk' ? tk : views.get(id)); sm.tokens = () => [tk]; sm.viewsOf = () => []; sm.isDead = () => false; sm.isDown = () => false; sm.playStep = () => { };
    for (const id of views.keys()) sm._surfMark(id);   // índice espacial das superfícies, como no jogo
    sm.segments = [...views.values()].flatMap(v => PropView.prototype.segments.call(v));
    const entities = Object.fromEntries(t.ents.map(e => [e.id, e])); entities.tk = tk.e;
    const store = { scene: { id: 's', bounds: { minX: -200, minZ: -200, size: 400 }, entities }, state: { users: {} }, isGM: true, on() { }, ownsEntity: () => true, entity: id => entities[id], actor: () => null, moveToken: async () => { } };
    const physics = new TokenPhysics(sm, store);
    const ctl = { dir: null, run: false };
    const cameras = { mode: 'follow', followTarget: tk, followMoveInput: () => ctl.dir, bindings: { isDown: id => id === 'move.run' && ctl.run }, keys: new Set(), spectate: false, focusOn() { }, setMode() { } };
    const engine = { elapsed: 0 };
    const it = Object.assign(Object.create(Interaction.prototype), { followHooks: [], cameras, scenes: sm, physics, store, engine, canControl: () => true, sendDrag() { }, _tickGizmoFollow() { }, emit() { }, selectedEntities: () => [] });
    const app = { store, scenes: sm, physics, engine, cameras, interaction: it, settings: {}, contextMenuProviders: [], frameHooks: [], openEntity() { }, toast() { }, postChat: async () => { }, playFx() { }, keys: { on() { }, isDown: () => false }, events: { on() { }, emit() { } }, socket: { serverNow: () => 0, on() { } }, registerFx() { } };
    L.install(app);
    installMovement(app, { tryBreakFree() { } });
    const floor = () => sm.surfaceHeightAt(tk.displayPos.x, tk.displayPos.z, tk.displayPos.y + 0.6, 'tk');
    const put = (x, y, z) => { tk.displayPos.set(x, y, z); tk.targetPos.copy(tk.displayPos); B.jumps.clear(); };
    return { app, it, sm, tk, ctl, engine, floor, put };
  }

  // (a) menu: LevelManager.climb de verdade
  async function menu(w, t, c, up) {
    const S0 = t.stairs, start = up ? S0.stairs.bottom : S0.stairs.top, dt = 1 / 60;
    w.put(...start);
    virtualTime();
    let drop = 0, radial = 0, speed = 0, last = w.tk.displayPos.clone();
    const t0 = clock, p = w.app.levels.climb(S0, w.tk, up);
    await drive(p, dt, () => {
      const q = w.tk.displayPos;
      drop = Math.max(drop, q.y - w.floor()); radial = Math.max(radial, Math.abs(Math.hypot(q.x - c.origin[0], q.z - c.origin[1]) - t.rm));
      speed = Math.max(speed, q.distanceTo(last) / dt); last.copy(q);
    });
    realTime();
    const q = w.tk.displayPos;
    return { s: +((clock - t0) / 1000).toFixed(2), y: +q.y.toFixed(3), piso: +w.floor().toFixed(3), vao: +drop.toFixed(3), radial: +radial.toFixed(3), vel: +speed.toFixed(2) };
  }

  // (b) teclas: Interaction._tick + ganchos; a rota só aponta a direção do W
  function keys(w, t, c, local = route({ R: t.R, n: t.n, rm: t.rm, lane: c.lane })) {
    const pts = local.map(q => { const [x, z] = t.B.P(q.x, q.z); return { ...q, x, z }; });
    w.put(pts[0].x, 0, pts[0].z); w.ctl.run = c.run;
    const r = { drop: 0, rise: 0, falls: 0, stops: [], tags: {}, frames: 0, stuck: null, yMin: 9 };
    const tick = () => {
      w.engine.elapsed += c.dt; const y0 = w.tk.displayPos.y;
      w.it._tick(c.dt); for (const fn of w.app.frameHooks) fn(c.dt);
      const y = w.tk.displayPos.y; r.drop = Math.max(r.drop, y0 - y); r.rise = Math.max(r.rise, y - y0); r.yMin = Math.min(r.yMin, y);
      if (B.jumps.has('tk')) r.falls++;
    };
    let i = 1, since = 0;
    while (i < pts.length) {
      const q = w.tk.displayPos;
      let stop = false;
      while (i < pts.length && Math.hypot(pts[i].x - q.x, pts[i].z - q.z) < 0.32) {
        const wp = pts[i++]; since = 0;
        if (wp.tag) r.tags[wp.tag] = +q.y.toFixed(3);
        if (wp.stop) { stop = true; break; }
      }
      if (stop) {                                             // solta as teclas por 1 s
        w.ctl.dir = null; const a = q.clone();
        for (let n = 0; n < 1 / c.dt; n++) tick();
        r.stops.push({ y: +q.y.toFixed(2), moved: +q.distanceTo(a).toFixed(3), gap: +(q.y - w.floor()).toFixed(3) });
        continue;
      }
      if (i >= pts.length) break;
      const wp = pts[i], dx = wp.x - q.x, dz = wp.z - q.z, len = Math.hypot(dx, dz) || 1;
      w.ctl.dir = new THREE.Vector3(dx / len, 0, dz / len);
      tick(); r.frames++;
      if (++since > 3 / c.dt) { r.stuck = { i, of: pts.length, at: q.toArray().map(v => +v.toFixed(2)), goal: [+wp.x.toFixed(2), +wp.z.toFixed(2)] }; break; }
    }
    w.ctl.dir = null;
    return r;
  }

  const CASES = [
    { seed: 1, origin: [0, 0], rotation: 0, lane: 0, run: false, dt: 1 / 60 },
    { seed: 2, origin: [23.9, -8.1], rotation: 37, lane: -0.35, run: true, dt: 1 / 20 },
    { seed: 3, origin: [-31.9, 16], rotation: 211, lane: 0.35, run: false, dt: 1 / 20 },
    { seed: 4, origin: [7.9, 40.2], rotation: 118, lane: 0.35, run: true, dt: 1 / 60 },
  ];
  const near = (a, b) => a != null && Math.abs(a - b) <= 0.1;
  for (const c of CASES) {
    const t = testTower(H, c), w = world(t), label = `semente ${c.seed}, giro ${c.rotation}°`;
    const up = await menu(w, t, c, true), down = await menu(w, t, c, false);
    ok(near(up.y, 12) && near(up.piso, 12) && near(down.y, 0.08) && near(down.piso, 0.08), `${label} — menu: chega a 12 m e volta a 0,08`, `sobe ${up.y}/${up.piso}, desce ${down.y}/${down.piso}`);
    ok([up, down].every(m => m.vao <= 0.35 && m.radial <= 0.1 && m.s <= 10.05 && m.vel <= 4.5), `${label} — menu: no caminho da escada, sem vão > 0,35 m, até 10 s`, JSON.stringify({ sobe: up, desce: down }));
    const k = keys(w, t, c), how = `${c.run ? 'correndo' : 'andando'}, dt 1/${Math.round(1 / c.dt)}, faixa ${c.lane}`;
    ok(!k.stuck && near(k.tags.topo, 12) && near(k.tags.terraco, 12) && near(k.tags.volta, 12) && near(k.tags['base-volta'], 0.08) && near(k.tags.fora, 0), `${label} — teclas (${how}): porta, topo, terraço, volta e saída`, JSON.stringify(k.tags) + (k.stuck ? ' PRESO ' + JSON.stringify(k.stuck) : ''));
    ok(k.drop <= 0.35 && k.rise <= 0.35 && k.falls === 0 && k.yMin > -0.01, `${label} — teclas: nenhuma queda > 0,35 m`, `maior descida ${k.drop.toFixed(3)}, subida ${k.rise.toFixed(3)}, quedas ${k.falls}, ${k.frames} quadros`);
    ok(k.stops.length === 10 && k.stops.every(s => s.moved < 0.02 && Math.abs(s.gap) <= 0.2), `${label} — teclas: 5 paradas subindo e 5 descendo`, k.stops.map(s => s.y).join(' '));
  }
  // o teto do contrato (8 andares) com os raios do sino e da torre: só a escada, sem casca (a torre redonda vai até 4)
  for (const R of [2.8, 3.5]) {
    const c = { origin: [5, 5], run: true, dt: 1 / 20 }, B0 = new G.Builder({ groupId: 'qa8', origin: c.origin, rotation: 63, theme: 'medieval' });
    const st = S.spiralEntity(B0, { R, n: 8, seed: 5 }); st.id = 'espiral-8';
    const D = T.towerDims(R, 8), t = { ents: [st], stairs: st, B: B0, rm: (D.rs0 + D.rIn) / 2 }, w = world(t);
    const up = await menu(w, t, c, true), down = await menu(w, t, c, false);
    ok(near(up.y, 24) && near(up.piso, 24) && near(down.y, 0.08) && near(down.piso, 0.08) && [up, down].every(m => m.radial <= 0.1 && m.vao <= 0.35 && m.s <= 10.05), `n = 8, R ${R} — menu: 24 m e de volta, até 10 s`, `${up.vel} m/s`);
    const end = 90 + 270 * 8 - 6, pts = [];
    const lap = (from, to, tag) => { const m = Math.ceil(Math.abs(to - from) * DEG * t.rm / 0.35); for (let i = 1; i <= m; i++) { const a = (from + (to - from) * i / m) * DEG; pts.push({ x: t.rm * Math.sin(a), z: t.rm * Math.cos(a) }); } pts[pts.length - 1].tag = tag; };
    pts.push({ x: t.rm * Math.sin(84 * DEG), z: t.rm * Math.cos(84 * DEG) }); lap(84, end, 'alto'); lap(end, 92, 'baixo');
    const k = keys(w, t, c, pts);
    ok(!k.stuck && Math.abs(k.tags.alto - 24) <= 0.2 && Math.abs(k.tags.baixo - 0.15) <= 0.2 && k.drop <= 0.35 && k.rise <= 0.35 && k.falls === 0, `n = 8, R ${R} — teclas (correndo, dt 1/20)`, JSON.stringify(k.tags) + ` descida ${k.drop.toFixed(2)}`);
  }
}

console.log(fails ? `\n${fails} FALHA(S)` : '\nTUDO OK');
process.exit(fails ? 1 : 0);
