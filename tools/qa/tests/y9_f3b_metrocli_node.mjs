// V9 (3.2g) — arte do metrô em Node (sem navegador): geometrias do vagão e, nas 4 cidades geradas com o metrô, cada
// estação montada de verdade: anda da plataforma até a calçada pela escada com a física do jogo (raio do token) e a
// altura medida por raio contra a malha; portões fechados barram, abertos deixam entrar no vagão; a rua embaixo do
// viaduto continua livre. Uso (em tools/qa): node tests/y9_f3b_metrocli_node.mjs
const root = new URL('../../../public/js/', import.meta.url);
const THREE = await import('three').catch(() => import(new URL('../../../node_modules/three/build/three.module.js', import.meta.url)));
const G = await import(new URL('engine/generators.js', root));
for (const f of ['establishments', 'city', 'themes', 'themeCity', 'ghostCity']) await import(new URL(`build/${f}.js`, root));
const L = await import(new URL('shared/metroLine.js', root));
const A = await import(new URL('build/metroAssets.js', root));
const { getPrimitive } = await import(new URL('engine/primitives.js', root));
const { TokenPhysics } = await import(new URL('engine/physics.js', root));

const checks = [];
const ck = (n, ok, d) => { checks.push({ n, ok: !!ok }); if (!ok) console.log('FAIL', n, d === undefined ? '' : JSON.stringify(d)); };

// ---------------------------------------------------------------- vagão
for (const style of Object.keys(A.STYLES)) {
  const P = A.buildWagonParts(style);
  let tris = 0, far = 0;
  for (const [k, g] of Object.entries(P)) {
    if (!g) continue;
    const pos = g.attributes.position;
    let bad = 0;
    for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i])) bad++;
    ck(`${style}.${k} sem NaN`, !bad, bad);
    const n = (g.index ? g.index.count : pos.count) / 3;
    if (k === 'far') far = n; else tris += n;
  }
  console.log(style, 'triângulos por vagão (perto/longe):', Math.round(tris), Math.round(far));
  const bb = new THREE.Box3().setFromBufferAttribute(P.shell.attributes.position);
  ck(`${style} medidas do vagão`, bb.min.y >= -0.62 && bb.max.y <= 2.7 && bb.max.z <= 1.38 && bb.min.z >= -1.38 && bb.max.x <= 4.75 && bb.min.x >= -4.45, bb);
  const inner = new THREE.Box3().setFromBufferAttribute(P.inner.attributes.position);
  ck(`${style} interior dentro da casca`, inner.max.z <= 1.315 && inner.min.z >= -1.315 && inner.max.x <= 4.11 && inner.min.x >= -4.11, inner);
}

// ---------------------------------------------------------------- estações nas 4 cidades
const TYPES = [['city', {}], ['japan-modern', {}], ['cyberpunk', {}], ['horror-city', {}]];
const ent = new Map();
globalThis.vtt = { store: { scene: { entities: {} } } };
for (const [type, extra] of TYPES) {
  const map = G.generateMap(type, { size: 'medium', seed: 3, metro: true, ...extra });
  const list = Array.isArray(map.entities) ? map.entities : Object.values(map.entities);
  globalThis.vtt.store.scene.entities = Object.fromEntries(list.map((e, i) => [e.id || 'e' + i, e]));
  const lines = L.linesOf(list);
  ck(type + ' tem linha', lines.length === 1, lines.length);
  if (!lines.length) continue;
  const line = lines[0].metro.line;
  const segs = [], objs = [], stations = [];
  for (const e of list) {
    const id = String(e.primitive || '').replace('pack:', '');
    if (!/^metro-/.test(id)) continue;
    const def = getPrimitive(e.primitive), content = def.build(e.params, { entity: e });
    const r = new THREE.Group();
    r.position.set(...e.position); r.rotation.set(...e.rotation);
    r.add(content);
    r.updateMatrixWorld(true);
    if (def.segments) segs.push(...def.segments({ ...e, id: e.id || id }, r).map(s => ({ ...s, st: e })));
    objs.push(r);
    if (id === 'metro-station') stations.push({ e, content, r });
  }
  console.log(type, JSON.stringify({ estacoes: stations.length, trechos: objs.length - stations.length * 2 - 1, segmentos: segs.length }));
  const scenes = { segments: segs, viewsOf: () => [] }, store = { scene: { physics: {}, bounds: map.scene.bounds } };
  const phys = new TokenPhysics(scenes, store);
  phys.edge = (e, from, pos) => pos;
  const tok = { kind: 'token', collider: null };
  const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  const height = (x, z, fromY) => {
    rc.set(new THREE.Vector3(x, fromY + 0.6, z), down);
    const hit = rc.intersectObjects(objs, true)[0];
    return hit && hit.point.y > 0.05 ? hit.point.y : 0;
  };
  /** Anda em linha reta (coordenadas locais da estação) com a física do jogo. */
  const walk = (S, pos, lx, lz, steps = 600) => {
    const { r } = S, to = new THREE.Vector3(lx, 0, lz).applyMatrix4(r.matrixWorld);
    let [x, y, z] = pos, maxStep = 0, fall = 0;
    for (let i = 0; i < steps; i++) {
      const dx = to.x - x, dz = to.z - z, d = Math.hypot(dx, dz);
      if (d < 0.08) break;
      const k = Math.min(1, 0.06 / d), nx = x + dx * k, nz = z + dz * k;
      const res = phys.constrain(tok, [x, y, z], [nx, height(nx, nz, y), nz]);
      const ny = height(res.pos[0], res.pos[2], y);
      maxStep = Math.max(maxStep, ny - y); fall = Math.max(fall, y - ny);
      x = res.pos[0]; z = res.pos[2]; y = ny;
    }
    const at = new THREE.Vector3(x, 0, z).applyMatrix4(new THREE.Matrix4().copy(r.matrixWorld).invert());
    return { pos: [x, y, z], local: [at.x, y, at.z], miss: Math.hypot(at.x - lx, at.z - lz), maxStep, fall };
  };
  const world = (S, lx, y, lz) => { const v = new THREE.Vector3(lx, 0, lz).applyMatrix4(S.r.matrixWorld); return [v.x, y, v.z]; };
  for (const S of stations) {
    const p = S.e.params, Ly = A.stationLayout(p), sd = p.side, floor = p.floor, tag = `${type} ${p.name}`;
    const gx = (Ly.x0 + Ly.topX) / 2, plat = 3.0 * sd;
    // plataforma → passagem → patamar → escada → calçada
    let pos = world(S, 0, floor, plat);
    ck(tag + ' piso da plataforma', Math.abs(height(pos[0], pos[2], floor) - floor) < 0.02, height(pos[0], pos[2], floor));
    let w = walk(S, pos, gx - Ly.dir * 0.4, plat); w = walk(S, w.pos, gx, plat);
    w = walk(S, w.pos, gx, sd * Ly.lat);
    ck(tag + ' chega ao patamar', w.miss < 0.35 && Math.abs(w.pos[1] - floor) < 0.1, { miss: w.miss, y: w.pos[1], local: w.local });
    const down1 = walk(S, w.pos, Ly.x1 - Ly.dir * 0.7, sd * Ly.lat);
    ck(tag + ' desce a escada até o chão', down1.miss < 0.2 && down1.pos[1] < 0.08 && down1.fall < 0.35, { miss: down1.miss, y: down1.pos[1], fall: down1.fall });
    const up = walk(S, down1.pos, gx, sd * Ly.lat);
    ck(tag + ' sobe a escada andando', up.miss < 0.2 && Math.abs(up.pos[1] - floor) < 0.05 && up.maxStep < 0.35, { miss: up.miss, y: up.pos[1], step: up.maxStep });
    // portões: fechados barram; abertos deixam chegar ao vagão
    for (const [k, x] of p.doors.entries()) {
      const from = world(S, x, floor, sd * 2.4);
      const shut = walk(S, from, x, sd * 1.1, 80);
      ck(tag + ` portão ${k} fechado barra`, shut.local[2] * sd > p.edge + 0.2, shut.local);
      const gate = segs.find(s => s.st === S.e && s.gate?.k === k), old = gate.top;
      gate.top = floor - 1; phys._grids = null;
      const open = walk(S, from, x, sd * 1.15, 80);
      ck(tag + ` portão ${k} aberto passa`, Math.abs(open.local[2]) < 1.36, open.local);
      gate.top = old; phys._grids = null;
    }
    // beirada da plataforma: de lado não se cai nem se atravessa o guarda-corpo (pontas e borda de fora)
    for (const [ex, ez] of [[-p.len / 2 - 1.5, sd * 3], [p.len / 2 + 1.5, sd * 3], [-6, sd * 6], [0, sd * 6]]) {
      const out = walk(S, world(S, Math.max(-7, Math.min(7, ex)), floor, sd * 3), ex, ez, 250);
      ck(tag + ' guarda-corpo segura', Math.abs(out.local[0]) <= p.len / 2 && Math.abs(out.local[2]) <= p.edge + p.w, out.local);
    }
    // a rua embaixo da plataforma continua livre no chão
    const under = walk(S, world(S, -6, 0, sd * 0.2), -2, sd * 0.2, 100);
    ck(tag + ' rua livre embaixo do viaduto', under.miss < 0.3 || under.pos[1] === 0, under.local);
  }
  ent.set(type, line);
}

const fails = checks.filter(c => !c.ok);
console.log(JSON.stringify({ pass: !fails.length, total: checks.length, fails: fails.length }));
process.exit(fails.length ? 1 : 0);
