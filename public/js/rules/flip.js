// Pacote K — "Mesa para o alto" (pedido 5, como o flip table do Tabletop Simulator).
// Fluxo: quem vira pede ao servidor ('rules.flip'); o servidor confere a permissão do mestre e escolhe UM
// cliente para simular (o anfitrião mestre; se ele estiver em outra cena, quem pediu). Esse cliente roda a
// física (cannon-es) fatiada em pedaços curtos, manda a animação compacta para todos (fx 'rules.flip') e grava
// as posições finais no servidor ('rules.flipCommit'), que guarda o estado anterior para o mestre desfazer
// ("↩ Voltar tudo ao lugar" → 'rules.unflip'). Todos veem exatamente o mesmo voo (os quadros são gravados).
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { seededRandom } from '../core/util.js';
import { getDieShape } from '../engine/dice/diceGeometry.js';
import { getDieGeometry } from '../engine/dice/diceMesh.js';
import { getDieMaterial } from '../engine/dice/diceThemes.js';
import { rulesConfig } from './config.js';

const STEP = 1 / 60;
const FPS = 15;                 // quadros gravados por segundo (a reprodução interpola)
const SPF = Math.round(1 / (STEP * FPS));
const MAX_TIME = 4.5;
const MAX_BODIES = 70;
const DIE_S = 0.12;             // escala dos dados de enfeite (≈ 24 cm, para aparecer na mesa 3D)
const DICE_KINDS = ['d20', 'd6', 'd8', 'd12', 'd4', 'd10', 'd6'];
const DICE_LIFE = 30;           // segundos que os dados ficam no chão

// primitivas que nunca voam (chão, decalques, estruturas, natureza, peças de cenário fixas)
const NEVER = /^(veh:|mount:|arch:|tree|nature:|terrain|grass|water)|stairs|floor|roof|wall|door|window|rug|blood|ritual-circle|occult-symbol|trapdoor|spike-trap|grave-dirt|portcullis|prison-bars|fence|streetlight|traffic-light|bus-stop|phone-booth|well$|tent$|market-stall|rock|boulder|stump|bush|fern|reeds|flowers|cactus|tombstone|statue|pillar|campfire|ramp|gas-station|fuel-pump/i;

const r2 = n => Math.round(n * 100);
const r3q = n => Math.round(n * 1000);
const rr = n => Math.round(n * 1000) / 1000;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Vector3(), _box = new THREE.Box3();

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const yieldFrame = () => new Promise(r => setTimeout(r, 0));

export function installFlip(app) {
  const st = app.store;
  const playing = new Map();   // id → { k, f, v, h, n }
  let play = null;             // { t0, fps, maxN, end, dice: [{mesh, f, n}] }
  const looseDice = [];        // dados de enfeite parados no chão { mesh, until }
  const restoring = new Map(); // id → { pos, quat, t0, until }
  let busy = false;

  // ------------------------------------------------------------ pedido (qualquer cliente)
  async function flip({ tokenId = null, point = null } = {}) {
    const cfg = rulesConfig(app).flip;
    if (!st.isGM && !cfg.allowed) { app.toast('🙃 O mestre ainda não liberou virar a mesa.', 'info'); return null; }
    let origin = null, facing = 0;
    const tok = tokenId ? st.entity(tokenId) : null;
    if (tok) {
      const v = app.scenes.view(tok.id);
      origin = v?.displayPos ? v.displayPos.toArray() : tok.position.slice();
      facing = tok.facing || 0;
    } else if (point) origin = Array.isArray(point) ? point.slice() : point.toArray();
    else origin = app.cameras.target.toArray();
    if (!tok) {
      app.engine.camera.getWorldDirection(_v);
      facing = Math.atan2(_v.z, _v.x);
    }
    try {
      const r = await app.socket.request('rules.flip', { sceneId: st.viewSceneId, origin: origin.map(rr), facing: rr(facing), tokenId: tok?.id || null });
      // o personagem de quem virou faz a animação/expressão (pacote A, se tiver)
      if (tok && app.interaction.canControl(tok)) {
        const prevExpr = tok.expression ?? null;
        st.updateEntity(tok.id, { anim: { name: 'flip_table', t: Date.now() }, expression: 'angry' }).catch(() => { });
        setTimeout(() => { const e = st.entity(tok.id); if (e && e.expression === 'angry') st.updateEntity(tok.id, { expression: prevExpr }).catch(() => { }); }, 6000);
      }
      return r;
    } catch (err) { app.toast(err.message, 'error'); return null; }
  }

  async function unflip() {
    try {
      const r = await app.socket.request('rules.unflip', { sceneId: st.viewSceneId });
      if (!r?.n) app.toast('Nada para arrumar nesta cena.', 'info');
      return r;
    } catch (err) { app.toast(err.message, 'error'); return null; }
  }

  const info = () => app.socket.request('rules.flipInfo', { sceneId: st.viewSceneId }).catch(() => ({ count: 0 }));

  // ------------------------------------------------------------ simulação (só o cliente escolhido)
  app.socket.on('rules.flipRun', msg => { simulate(msg).catch(err => { console.error('[mesa para o alto]', err); app.socket.request('rules.flipDecline', { flipId: msg.flipId, error: String(err?.message || err) }).catch(() => { }); }); });

  function eligibleProp(v) {
    const e = v.e;
    if (e.locked || e.hidden || e.roof || e.stairs || e.companionOf || e.vehicle || e.interact?.type === 'vehicle') return false;
    if (e.primitive && NEVER.test(e.primitive)) return false;
    if (!v.content) return false;
    return true;
  }

  function eligibleToken(v, carried) {
    const e = v.e;
    if (e.locked || e.hidden || e.concealed || e.vehicleId || e.mountId || e.climbing || e.pose === 'hidden' || carried.has(e.id)) return false;
    return true;
  }

  async function simulate(msg) {
    if (msg.sceneId !== st.viewSceneId || busy) {
      await app.socket.request('rules.flipDecline', { flipId: msg.flipId, error: busy ? 'ocupado' : 'cena' });
      return;
    }
    busy = true;
    try { await doSimulate(msg); } finally { busy = false; }
  }

  async function doSimulate(msg) {
    const T0 = performance.now();
    const stats = (app.rules._flipStats = { t0: Math.round(T0), bodies: 0, selectMs: 0, groundMs: 0, simMs: 0, steps: 0, maxSliceMs: 0, sendMs: 0, totalMs: 0 });
    const slice = t => { stats.maxSliceMs = Math.max(stats.maxSliceMs, Math.round(performance.now() - t)); };
    const cfg = { ...rulesConfig(app).flip, ...(msg.cfg || {}) };
    const R = Math.max(2, Math.min(30, +cfg.radius || 8));
    const power = Math.max(0.3, Math.min(3, +cfg.power || 1));
    const rnd = seededRandom((msg.seed >>> 0) || 1);
    const O = msg.origin;
    const y0 = O[1];
    const fwd = [Math.cos(msg.facing || 0), Math.sin(msg.facing || 0)];

    // ---- quem voa
    const carried = new Set();
    for (const v of app.scenes.views.values()) {
      const e = v.e;
      if (e?.kind !== 'token') continue;
      if (e.carry?.id) carried.add(e.carry.id);
      if (e.held?.entity) carried.add(e.held.entity);
      if (!cfg.tokens && e.furniture?.id) carried.add(e.furniture.id); // móvel ocupado não sai voando sem quem está nele
    }
    const cands = [];
    for (const v of app.scenes.views.values()) {
      const e = v.e;
      if (!e || (e.kind !== 'prop' && e.kind !== 'token') || carried.has(e.id) || e.id === msg.tokenId) continue;
      const p = e.kind === 'token' && v.displayPos ? v.displayPos.toArray() : e.position;
      if (!p) continue;
      const d = flat(p, O);
      if (d > R || p[1] < y0 - 0.6 || p[1] > y0 + 2.2) continue;
      if (e.kind === 'prop') {
        if (!eligibleProp(v)) continue;
        v.root.updateMatrixWorld(true);
        _box.setFromObject(v.content);
        if (_box.isEmpty()) continue;
        const size = _box.getSize(new THREE.Vector3());
        if (size.x > 3.6 || size.z > 3.6 || size.y > 3 || Math.max(size.x, size.y, size.z) < 0.03) continue;
        cands.push({ v, e, d, kind: 'p', center: _box.getCenter(new THREE.Vector3()), size, pos0: v.root.position.clone(), q0: v.root.quaternion.clone() });
      } else {
        if (!cfg.tokens || !eligibleToken(v, carried)) continue;
        const hgt = Math.max(0.5, Math.min(3, e.size?.[1] ?? 1.6));
        const rad = Math.max(0.15, Math.min(0.6, e.collider?.radius ?? 0.3));
        cands.push({ v, e, d, kind: 't', h: hgt, center: new THREE.Vector3(p[0], p[1] + hgt / 2 + 0.03, p[2]), size: new THREE.Vector3(rad * 2, hgt, rad * 2), feet: p });
      }
    }
    cands.sort((a, b) => a.d - b.d);
    const list = cands.slice(0, MAX_BODIES);
    const flyingContent = new Set(list.filter(c => c.kind === 'p').map(c => c.v.content));
    stats.bodies = list.length;
    stats.selectMs = Math.round(performance.now() - T0);
    slice(T0);
    const T1 = performance.now();

    // ---- chão: grade de alturas lida da cena (piso, terreno, móveis que ficam)
    const margin = 3;
    const half = R + margin;
    const n = Math.min(32, Math.max(10, Math.ceil((half * 2) / 0.6)));
    const cell = (half * 2) / (n - 1);
    const xMin = O[0] - half, zMax = O[2] + half;
    const surfaces = app.scenes.surfaces().filter(o => !flyingContent.has(o));
    const rc = new THREE.Raycaster();
    rc.far = 7;
    const down = new THREE.Vector3(0, -1, 0);
    const data = [];
    let t0 = performance.now();
    for (let i = 0; i < n; i++) {
      const row = [];
      for (let j = 0; j < n; j++) {
        rc.set(_v.set(xMin + i * cell, y0 + 2.4, zMax - j * cell), down);
        let y = y0;
        const hits = rc.intersectObjects(surfaces, true);
        for (const hh of hits) if (hh.object === app.scenes.ground || app.scenes.isVisibleObject(hh.object)) { y = hh.point.y; break; }
        row.push(Math.max(y0 - 3, Math.min(y0 + 2.4, y)));
      }
      data.push(row);
      if (performance.now() - t0 > 8) { slice(t0); await yieldFrame(); t0 = performance.now(); }
    }
    slice(t0);
    stats.groundMs = Math.round(performance.now() - T1);
    const groundAt = (x, z) => {
      const i = Math.max(0, Math.min(n - 1, Math.round((x - xMin) / cell)));
      const j = Math.max(0, Math.min(n - 1, Math.round((zMax - z) / cell)));
      return data[i][j];
    };

    // ---- mundo
    const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -9.82, 0), allowSleep: true });
    world.solver.iterations = 7;
    world.defaultContactMaterial.friction = 0.45;
    world.defaultContactMaterial.restitution = 0.22;
    const hf = new CANNON.Body({ mass: 0, shape: new CANNON.Heightfield(data, { elementSize: cell }) });
    hf.position.set(xMin, 0, zMax);
    hf.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    world.addBody(hf);
    // paredes por perto (não deixam voar através)
    const flyingIds = new Set(list.map(c => c.e.id));
    for (const s of app.scenes.segments || []) {
      // contornos dos próprios objetos que voam (props com colisor) não viram paredes
      if (!s.move || !s.a || !s.b || flyingIds.has(s.id) || flyingIds.has(s.entityId)) continue;
      if ((s.top ?? 3) < y0 - 0.3 || (s.bottom ?? 0) > y0 + 2.5) continue;
      const mx = (s.a[0] + s.b[0]) / 2, mz = (s.a[1] + s.b[1]) / 2;
      const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
      if (len < 0.05 || Math.hypot(mx - O[0], mz - O[2]) - len / 2 > R + margin) continue;
      const bot = s.bottom ?? 0, top = s.top ?? bot + 3;
      const body = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(len / 2, Math.max(0.05, (top - bot) / 2), Math.max(0.08, (s.thickness ?? 0.2) / 2))) });
      body.position.set(mx, (bot + top) / 2, mz);
      body.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), -Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]));
      world.addBody(body);
    }

    // ---- corpos e impulso (a mesa mais perto, na frente, capota com mais força)
    let table = null, best = Infinity;
    for (const c of list) {
      if (c.kind !== 'p') continue;
      const dx = c.center.x - O[0], dz = c.center.z - O[2];
      const ahead = dx * fwd[0] + dz * fwd[1];
      if (c.size.y < 0.35 || c.size.y > 1.4 || Math.max(c.size.x, c.size.z) < 0.5 || ahead < -0.3 || c.d > 2.6) continue;
      if (c.d < best) { best = c.d; table = c; }
    }
    for (const c of list) {
      const hx = Math.max(0.02, c.size.x * 0.46), hy = Math.max(0.02, c.size.y * 0.46), hz = Math.max(0.02, c.size.z * 0.46);
      const vol = hx * hy * hz * 8;
      const mass = Math.max(0.4, Math.min(c.kind === 't' ? 80 : 300, c.kind === 't' ? 70 : vol * 250));
      const body = new CANNON.Body({ mass, shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)), linearDamping: 0.05, angularDamping: 0.12, sleepSpeedLimit: 0.25, sleepTimeLimit: 0.45 });
      body.position.set(c.center.x, c.center.y + 0.02, c.center.z);
      let dx = c.center.x - O[0], dz = c.center.z - O[2];
      const dl = Math.hypot(dx, dz);
      if (dl < 0.2) { dx = fwd[0]; dz = fwd[1]; } else { dx /= dl; dz /= dl; }
      dx = dx * 0.6 + fwd[0] * 0.5; dz = dz * 0.6 + fwd[1] * 0.5;
      const near = 1 - Math.min(1, c.d / (R + 0.5)) * 0.55;            // quem está perto voa mais
      const k = power * near / (1 + 0.35 * Math.max(c.size.x, c.size.y, c.size.z));
      const up = (4.2 + rnd() * 3.2) * k * (c.kind === 't' ? 0.8 : 1);
      const side = (1.8 + rnd() * 2.6) * k;
      body.velocity.set(dx * side + (rnd() - 0.5) * 1.2 * k, up, dz * side + (rnd() - 0.5) * 1.2 * k);
      const spin = () => (rnd() - 0.5) * 14 * k;
      body.angularVelocity.set(spin(), spin() * 0.6, spin());
      if (c === table) {
        // capota para a frente: gira em torno do eixo perpendicular ao olhar
        body.velocity.y = (6 + rnd() * 1.5) * power;
        body.angularVelocity.set(fwd[1] * -9 * power, (rnd() - 0.5) * 2, fwd[0] * 9 * power);
      }
      world.addBody(body);
      c.body = body;
    }
    // dados de enfeite saltam de cima da mesa
    const dice = [];
    if (cfg.dice !== false) {
      const base = table ? table.center : new THREE.Vector3(O[0] + fwd[0] * 0.8, y0 + 0.9, O[2] + fwd[1] * 0.8);
      DICE_KINDS.forEach((kind, i) => {
        const sh = getDieShape(kind);
        const shape = new CANNON.ConvexPolyhedron({ vertices: sh.vertices.map(v => new CANNON.Vec3(v[0] * DIE_S, v[1] * DIE_S, v[2] * DIE_S)), faces: sh.faces.map(f => f.slice()) });
        const body = new CANNON.Body({ mass: 0.05, shape, linearDamping: 0.05, angularDamping: 0.08, sleepSpeedLimit: 0.2, sleepTimeLimit: 0.4 });
        const a = (i / DICE_KINDS.length) * Math.PI * 2 + rnd();
        body.position.set(base.x + Math.cos(a) * 0.3, Math.max(base.y + 0.5, y0 + 0.6) + rnd() * 0.4, base.z + Math.sin(a) * 0.3);
        body.velocity.set(Math.cos(a) * (2 + rnd() * 3) * power + fwd[0] * 1.5, (4 + rnd() * 3) * power, Math.sin(a) * (2 + rnd() * 3) * power + fwd[1] * 1.5);
        body.angularVelocity.set((rnd() - 0.5) * 30, (rnd() - 0.5) * 30, (rnd() - 0.5) * 30);
        world.addBody(body);
        dice.push({ kind, body, f: [] });
      });
    }

    // ---- simulação fatiada (nunca trava o quadro do mestre) + gravação
    const all = [...list.map(c => ({ c, body: c.body, f: [] })), ...dice.map(d => ({ d, body: d.body, f: d.f }))];
    const rec = () => {
      for (const b of all) {
        const p = b.body.position, q = b.body.quaternion;
        if (b.c?.kind === 'p') {
          // transforma o corpo (centrado na caixa) de volta na raiz do objeto
          _q.set(q.x, q.y, q.z, q.w);
          _v.copy(b.c.pos0).sub(b.c.center).applyQuaternion(_q).add(_v2.set(p.x, p.y, p.z));
          _q2.copy(_q).multiply(b.c.q0);
          b.f.push(r2(_v.x), r2(_v.y), r2(_v.z), r3q(_q2.x), r3q(_q2.y), r3q(_q2.z), r3q(_q2.w));
        } else b.f.push(r2(p.x), r2(p.y), r2(p.z), r3q(q.x), r3q(q.y), r3q(q.z), r3q(q.w));
      }
    };
    rec();
    const T2 = performance.now();
    const maxSteps = Math.round(MAX_TIME / STEP);
    const damp = Math.round(2.6 / STEP);
    let step = 0;
    t0 = performance.now();
    while (step < maxSteps) {
      world.step(STEP);
      step++;
      if (step % SPF === 0) rec();
      if (step === damp) for (const b of all) { b.body.linearDamping = 0.4; b.body.angularDamping = 0.5; }
      if (step > 60 && step % SPF === 0 && all.every(b => b.body.sleepState === CANNON.Body.SLEEPING)) break;
      if (performance.now() - t0 > 10) { slice(t0); await yieldFrame(); t0 = performance.now(); }
    }
    if (step % SPF !== 0) rec();
    slice(t0);
    stats.simMs = Math.round(performance.now() - T2);
    stats.steps = step;
    const T3 = performance.now();

    // ---- resultado final de cada objeto
    const lim = R + 12;
    const updates = [];
    const bodies = [];
    for (const b of all) {
      if (!b.c) continue;
      const f = trimTail(b.f);
      const L = f.length - 7;
      let x = f[L] / 100, y = f[L + 1] / 100, z = f[L + 2] / 100;
      const dx = x - O[0], dz = z - O[2], dd = Math.hypot(dx, dz);
      if (dd > lim) { x = O[0] + dx / dd * lim; z = O[2] + dz / dd * lim; }
      if (b.c.kind === 'p') {
        _q.set(f[L + 3], f[L + 4], f[L + 5], f[L + 6]).normalize();
        _e.setFromQuaternion(_q, 'XYZ');
        if (y < groundAt(x, z) - 2) y = groundAt(x, z);
        updates.push({ id: b.c.e.id, changes: { position: [rr(x), rr(y), rr(z)], rotation: [rr(_e.x), rr(_e.y), rr(_e.z)] } });
        bodies.push({ id: b.c.e.id, k: 'p', f });
      } else {
        const gy = groundAt(x, z);
        const ch = { position: [rr(x), rr(Math.max(gy, Math.min(y - b.c.h / 2, gy + 0.3))), rr(z)], facing: rr((rnd() - 0.5) * Math.PI * 2) };
        if (cfg.knock !== false && b.c.e.pose !== 'dead') ch.pose = 'lie';
        if (b.c.e.furniture) ch.furniture = null;
        updates.push({ id: b.c.e.id, changes: ch });
        bodies.push({ id: b.c.e.id, k: 't', h: rr(b.c.h), f });
      }
    }
    const diceOut = dice.map(d => ({ kind: d.kind, f: trimTail(d.f) }));
    const fx = { type: 'rules.flip', flipId: msg.flipId, fps: FPS, origin: O, bodies, dice: diceOut };
    app.playFx(fx);
    const req = app.socket.request('rules.flipCommit', { flipId: msg.flipId, sceneId: msg.sceneId, updates });
    stats.sendMs = Math.round(performance.now() - T3);
    slice(T3);
    stats.totalMs = Math.round(performance.now() - T0);
    await req;
  }

  function trimTail(fr) {
    const n = fr.length / 7, last = (n - 1) * 7;
    let keep = n;
    for (let i = n - 2; i >= 0; i--) {
      let same = true;
      for (let c = 0; c < 7; c++) if (Math.abs(fr[i * 7 + c] - fr[last + c]) > 1) { same = false; break; }
      if (!same) break;
      keep = i + 1;
    }
    return fr.slice(0, keep * 7);
  }

  // ------------------------------------------------------------ reprodução (todos os clientes)
  app.registerFx('rules.flip', fx => startPlayback(fx));
  app.registerFx('rules.unflip', fx => startRestore(fx));

  function startPlayback(fx) {
    const TP = performance.now();
    endPlayback(true);
    const now = performance.now();
    let maxN = 1;
    for (const b of fx.bodies || []) {
      const v = app.scenes.view(b.id);
      if (!v || !b.f?.length) continue;
      const n = b.f.length / 7;
      maxN = Math.max(maxN, n);
      if (b.k === 't') v.fall = null;
      restoring.delete(b.id);
      playing.set(b.id, { k: b.k, f: b.f, v, h: b.h || 1.6, n, last: null });
    }
    const dmeshes = [];
    for (const d of fx.dice || []) {
      if (!d.f?.length) continue;
      let mat;
      try { mat = getDieMaterial('classic', d.kind).material; } catch { continue; }
      const mesh = new THREE.Mesh(getDieGeometry(d.kind), mat);
      mesh.scale.setScalar(DIE_S);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.rulesDie = true;
      app.engine.scene.add(mesh);
      const n = d.f.length / 7;
      maxN = Math.max(maxN, n);
      dmeshes.push({ mesh, f: d.f, n });
    }
    play = { t0: now, fps: fx.fps || FPS, maxN, dice: dmeshes, hold: now + (maxN / (fx.fps || FPS)) * 1000 + 6000 };
    // som e tremor para quem está perto
    const o = fx.origin || [0, 0, 0];
    const camD = app.engine.camera.position.distanceTo(_v.set(o[0], o[1], o[2]));
    if (camD < 40) app.cameras?.shake?.(0.22, 0.6);
    app.audio?.playOneShot?.('hit', { position: o, volume: 1 });
    if (app.rules) app.rules._playStartMs = Math.round(performance.now() - TP);
    for (let i = 0; i < 5; i++) setTimeout(() => app.audio?.playOneShot?.(i % 2 ? 'hit' : 'dice', { position: [o[0] + (Math.random() - 0.5) * 4, o[1], o[2] + (Math.random() - 0.5) * 4], volume: 0.7 }), 550 + i * 230 + Math.random() * 120);
  }

  /** Lê o quadro (com interpolação) para pos/quat. */
  function sample(f, n, t, pos, quat) {
    const i = Math.min(n - 1, Math.floor(t));
    const j = Math.min(n - 1, i + 1);
    const a = i === j ? 0 : Math.min(1, t - i);
    const A = i * 7, B = j * 7;
    pos.set((f[A] + (f[B] - f[A]) * a) / 100, (f[A + 1] + (f[B + 1] - f[A + 1]) * a) / 100, (f[A + 2] + (f[B + 2] - f[A + 2]) * a) / 100);
    _q.set(f[A + 3], f[A + 4], f[A + 5], f[A + 6]).normalize();
    _q2.set(f[B + 3], f[B + 4], f[B + 5], f[B + 6]).normalize();
    quat.slerpQuaternions(_q, _q2, a);
  }

  const _pos = new THREE.Vector3(), _quat = new THREE.Quaternion();
  function applyBody(p, pos, quat) {
    const v = p.v;
    if (p.k === 'p') {
      v.root.position.copy(pos);
      v.root.quaternion.copy(quat);
    } else {
      // token: a raiz fica nos pés; o grupo "anim" gira em torno do centro do corpo
      const hh = p.h / 2;
      v.displayPos.set(pos.x, pos.y - hh, pos.z);
      v.targetPos?.copy(v.displayPos);
      v.root.position.copy(v.displayPos);
      if (v.anim) {
        v.anim.quaternion.copy(quat);
        _c.set(0, hh, 0).applyQuaternion(quat);
        v.anim.position.set(-_c.x, hh - _c.y, -_c.z);
      }
    }
  }

  function releaseBody(id, p) {
    const v = p.v, e = v.e;
    if (p.k === 'p') {
      if (e?.position) v.root.position.set(...e.position);
      if (e?.rotation) v.root.rotation.set(...e.rotation);
    } else {
      if (v.anim) { v.anim.quaternion.identity(); v.anim.position.set(0, 0, 0); }
      if (e?.position) { v.targetPos?.set(...e.position); v.displayPos.lerp(_v.set(...e.position), 1); }
    }
    playing.delete(id);
  }

  /** O servidor já gravou a posição final (a entidade bate com o último quadro)? */
  function settled(p) {
    const e = p.v.e;
    if (!e?.position) return true;
    const f = p.f, L = f.length - 7;
    const x = f[L] / 100, z = f[L + 2] / 100;
    return Math.hypot(e.position[0] - x, e.position[2] - z) < 0.06;
  }

  function endPlayback(force = false) {
    for (const [id, p] of [...playing]) if (force || settled(p)) releaseBody(id, p);
    if (play && (force || !playing.size)) {
      for (const d of play.dice) looseDice.push({ mesh: d.mesh, until: performance.now() + DICE_LIFE * 1000 });
      play = null;
    }
  }

  function startRestore(fx) {
    const now = performance.now();
    for (const id of fx.ids || []) {
      const p = playing.get(id);
      if (p) releaseBody(id, p);
      const v = app.scenes.view(id);
      if (!v || v.e?.kind !== 'prop') continue;
      restoring.set(id, { v, pos: v.root.position.clone(), quat: v.root.quaternion.clone(), t0: 0, until: now + 6000 });
    }
    // os dados de enfeite somem quando o mestre arruma a mesa
    for (const d of looseDice) d.until = Math.min(d.until, now + 400);
  }

  const _tq = new THREE.Quaternion();
  app.frameHooks.push(() => {
    if (!play && !playing.size && !looseDice.length && !restoring.size) return;
    const now = performance.now();
    if (play) {
      const t = (now - play.t0) / 1000 * play.fps;
      for (const p of playing.values()) {
        if (!p.v.root.parent) continue;
        sample(p.f, p.n, t, _pos, _quat);
        applyBody(p, _pos, _quat);
      }
      for (const d of play.dice) { sample(d.f, d.n, t, d.mesh.position, d.mesh.quaternion); }
      if (t >= play.maxN - 1) {
        // fim do voo: segura o último quadro até a posição gravada chegar (ou 6 s)
        for (const [id, p] of [...playing]) if (settled(p)) releaseBody(id, p);
        if (!playing.size || now > play.hold) endPlayback(true);
      }
    }
    for (let i = looseDice.length - 1; i >= 0; i--) {
      const d = looseDice[i];
      const left = d.until - now;
      if (left < 500) d.mesh.scale.setScalar(DIE_S * Math.max(0.01, left / 500));
      if (left <= 0) { d.mesh.removeFromParent(); looseDice.splice(i, 1); }
    }
    for (const [id, r] of restoring) {
      const v = r.v, e = v.e;
      if (!e?.position || !v.root.parent || now > r.until) { restoring.delete(id); continue; }
      if (!r.t0) {
        if (_v.set(...e.position).distanceTo(r.pos) < 0.01) { v.root.position.copy(r.pos); v.root.quaternion.copy(r.quat); continue; }
        r.t0 = now;
      }
      const k = Math.min(1, (now - r.t0) / 700);
      const s = k * k * (3 - 2 * k);
      _tq.setFromEuler(_e.set(...(e.rotation || [0, 0, 0]), 'XYZ'));
      v.root.position.lerpVectors(r.pos, _v.set(...e.position), s);
      v.root.quaternion.slerpQuaternions(r.quat, _tq, s);
      if (k >= 1) restoring.delete(id);
    }
  });

  // ------------------------------------------------------------ pré-compilação do material dos dados
  // O 1º quadro com um material novo compila o shader (~250 ms de travada no meio da virada): compila antes,
  // em segundo plano, na mesma variante do passe da cena (alvo HDR linear), quando a cena acabou de carregar.
  // Refaz quando entram luzes/objetos (o nº de luzes com sombra muda a variante do shader); se já existe, sai barato.
  let warmGroup = null, warmRT = null, warmTimer = 0;
  function warmDice() {
    if (!st.state || rulesConfig(app).flip.dice === false) return;
    if (!st.isGM && !rulesConfig(app).flip.allowed) return;
    try {
      const r = app.engine.renderer;
      if (!warmGroup) {
        warmGroup = new THREE.Group();
        for (const kind of new Set(DICE_KINDS)) {
          const mat = getDieMaterial('classic', kind).material;
          const m = new THREE.Mesh(getDieGeometry(kind), mat);
          m.castShadow = m.receiveShadow = true;
          warmGroup.add(m);
          if (mat.map) r.initTexture?.(mat.map);
        }
        warmRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      }
      // o núcleo compila em lotes e inclui as variantes do passe de sombra
      if (app.scenes?.warmObject) { app.scenes.warmObject(warmGroup).catch(() => { }); return; }
      const prev = r.getRenderTarget();
      r.setRenderTarget(warmRT);
      const p = r.compileAsync ? r.compileAsync(warmGroup, app.engine.camera, app.engine.scene) : Promise.resolve(r.compile(warmGroup, app.engine.camera, app.engine.scene));
      r.setRenderTarget(prev);
      p.catch(() => { });
    } catch (err) { console.warn('[mesa para o alto] pré-compilação', err); }
  }
  const scheduleWarm = (ms = 1500) => { clearTimeout(warmTimer); warmTimer = setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(warmDice, { timeout: 3000 }) : warmDice()), ms); };
  st.on('load', () => scheduleWarm(3000));
  st.on('room', () => scheduleWarm());
  app.scenes?.on?.('entity.added', e => { if (e?.kind === 'light' || e?.kind === 'prop') scheduleWarm(); });

  // troca de cena: limpa tudo o que é local
  st.on('view.scene', () => { playing.clear(); play = null; restoring.clear(); for (const d of looseDice) d.mesh.removeFromParent(); looseDice.length = 0; });

  return { flip, unflip, info, get playing() { return playing.size > 0 || !!play; } };
}
