// V9 (3.2g) — metrô entrável, lado do cliente. A posição do trem é função só do relógio da sala
// (shared/metroLine.js, a mesma conta do servidor server/mods/metro.js): nenhuma mensagem por quadro.
//  - Frota: UMA InstancedMesh por tipo de peça do vagão para todos os trens da linha (perto: casca, vidros, interior,
//    luzes, portas; longe: um sólido; além de 160 m nada).
//  - Passageiro (token com `ride`): a posição no mundo é recalculada aqui a cada quadro a partir do local do vagão.
//    Entrar e sair é a pé pela porta aberta; andar dentro colide com paredes e bancos (INNER); F senta e levanta.
//  - Portões da estação: segmentos `dyn` sobem/descem no lugar (engine/physics.js testa um a um).
import * as THREE from 'three';
import { SPEC, SEATS, linesOf, trainAt, carPose, toWorld, toLocal, facingWorld, nextArrival, stoppedByGM, innerFree, innerCrosses, lineOfStation } from '../shared/metroLine.js';
import { buildWagonParts, wagonMaterials, setGates, drawBoard, styleOf, GATE_H, stationLayout, adsLevel } from '../build/metroAssets.js';
import { playG } from '../build/sounds.js';
import { h } from '../ui/dom.js';

const NEAR = 55, FAR = 400;           // m: modelo completo / simplificado (1 desenho para todos os trens) / nada
const DOORS_OK = 0.6;                 // abertura que deixa passar (igual ao servidor)
const WALK_SPEED = 2.2, SEND_MS = 125;
const RED = new THREE.Color(1, 0.04, 0.02), WHITE = new THREE.Color(1, 0.96, 0.85);
const UP = new THREE.Vector3(0, 1, 0);

/** Loop de rodagem (ronco + juntas do trilho) e chiado de freio, escritos à mão em WAV (uma vez). */
function wavUrl(dur, sample) {
  const SR = 22050, n = Math.round(dur * SR), buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true);
  v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  let seed = 12345, lp = 0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    lp += 0.06 * (rnd() - lp);
    v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample(t, lp, rnd))) * 32767, true);
  }
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
let ROLL = null, BRAKE = null;
const rollUrl = () => ROLL || (ROLL = wavUrl(2, (t, lp) => {
  // duas batidas de roda por segundo (par de eixos) sobre o ronco; período exato de 2 s (sem emenda)
  const beat = k => { const u = ((t + k) % 1 + 1) % 1; return Math.exp(-u * 55) * Math.sin(2 * Math.PI * 95 * u); };
  return lp * 1.5 + 0.34 * (beat(0) + 0.8 * beat(0.14)) + 0.05 * Math.sin(2 * Math.PI * 48 * t);
}));
const brakeUrl = () => BRAKE || (BRAKE = wavUrl(3.2, (t, lp, rnd) => {
  const env = Math.min(1, t * 2) * Math.max(0, 1 - t / 3.2);
  return env * (0.13 * Math.sin(2 * Math.PI * (2350 - 120 * t) * t + 2 * Math.sin(2 * Math.PI * 7 * t)) + 0.06 * Math.sin(2 * Math.PI * 3550 * t) + 0.35 * (rnd() - lp) * 0.3 + lp * 0.8);
}));

export function install(app) {
  const st = app.store, sm = app.scenes;
  const S = {
    fleets: new Map(), dirty: true, sid: null, offset: null, target: null, rtt: Infinity, rounds: 0, syncedAt: 0, syncAt: 0, syncing: false,
    me: null,                 // { id, x, z, f, seat, moving, sentAt, stopAt, busy, key }
    others: new Map(),        // tokenId → { key, x, z }
    cam: null,                // { id, x, z, yaw }
    gates: [], gateInfo: new Map(), stations: [], props: [], stopped: [], boardAt: 0, panelT: 0, soundT: 0, riders: 0,
    stats: { near: 0, far: 0, riders: 0, ms: 0, maxMs: 0 },
  };
  const now = () => (S.offset === null ? app.socket.serverNow() : Date.now() + S.offset);
  const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _t = new THREE.Matrix4(), _p = {}, _l = {}, _w = {};
  const _v = new THREE.Vector3();

  /** Relógio: o desvio do socket é medido uma vez no welcome, com o tempo de rede e de leitura do mapa embutidos (perto de
   *  1 s num mapa grande). Aqui: rajadas de 5 idas e voltas, fica a mais curta; a primeira já vale, outra 10 s depois (o
   *  carregamento pesado atrasa a primeira) e depois a cada minuto. A correção entra aos poucos (ver adjustClock), para o
   *  trem não dar saltos em quem joga pela internet. */
  async function syncClock() {
    S.syncing = true;
    let best = null;
    for (let i = 0; i < 5; i++) {
      const t0 = Date.now();
      try {
        const r = await app.socket.request('metro.clock', {}, 8000), t1 = Date.now();
        if (Number.isFinite(r?.now) && (!best || t1 - t0 < best.rtt)) best = { rtt: t1 - t0, offset: r.now - (t0 + t1) / 2 };
      } catch { /* a próxima rodada tenta de novo */ }
      await new Promise(res => setTimeout(res, 120));
    }
    S.syncing = false;
    if (!best) { S.syncAt = performance.now() + 3000; return; }
    // medida bem pior que a guardada não substitui (a não ser que a guardada já seja velha)
    if (S.offset === null || best.rtt <= S.rtt * 1.5 + 20 || performance.now() - S.syncedAt > 300000) {
      S.target = best.offset; S.rtt = best.rtt; S.syncedAt = performance.now();
      if (S.offset === null || Math.abs(S.target - S.offset) > 250) S.offset = S.target;
    }
    S.syncAt = performance.now() + (S.rounds++ ? 60000 : 10000);
  }
  /** No máximo 40 ms de correção por segundo (0,4 m/s num trem a 10 m/s). */
  function adjustClock(dt) {
    if (S.offset === null || S.target === S.offset) return;
    const step = 40 * Math.min(0.1, dt);
    S.offset += Math.max(-step, Math.min(step, S.target - S.offset));
  }
  app.socket.on('welcome', () => { S.offset = null; S.target = null; S.rtt = Infinity; S.syncAt = 0; S.rounds = 0; S.me = null; S.dirty = true; });

  // ---------------------------------------------------------------- frota
  /** Material próprio e sombra, e depois a variante do g-buffer (`gbuffer: true` sozinho NÃO compila o material). */
  const warm = async obj => { await sm.warmObject(obj); await sm.warmObject(obj, { gbuffer: true }); };
  function fleetFor(e) {
    const line = e.metro.line, style = line.style || 'moderno', parts = buildWagonParts(style), mats = wagonMaterials(style);
    const nt = line.trains || 1, nc = line.cars || SPEC.CARS, n = nt * nc;
    const group = new THREE.Group();
    group.name = 'metro-frota';
    group.matrixAutoUpdate = false;
    const inst = (name, geo, material, count, shadow = false, parent = group) => {
      const m = new THREE.InstancedMesh(geo, material, count);
      m.name = 'metro-' + name;
      m.castShadow = shadow; m.receiveShadow = false;
      m.matrixAutoUpdate = false;
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30);
      m.userData.noPick = true;
      for (let i = 0; i < count; i++) m.setMatrixAt(i, _m.makeScale(0, 0, 0));
      parent.add(m);
      return m;
    };
    const F = {
      id: e.id, line, style, group, mats, ready: false, hidden: false, decks: [], trains: [],
      shell: inst('casca', parts.shell, mats.paint, n, true),
      glass: inst('vidros', parts.glass, mats.glass, n * 2),
      inner: inst('interior', parts.inner, mats.inner, n),
      innerGlow: inst('luzes', parts.innerGlow, mats.innerGlow, n),
      extGlow: parts.extGlow ? inst('neon', parts.extGlow, mats.extGlow, n) : null,
      lamps: inst('farois', parts.lamps, mats.lamps, n),
      ads: inst('anuncios', parts.ads, mats.ads, n),
      leafOut: inst('portas', parts.leafOut, mats.paint, n * 8, true),
      leafIn: inst('portas-dentro', parts.leafIn, mats.inner, n * 8),
      leafGlass: inst('portas-vidro', parts.leafGlass, mats.glass, n * 8),
      far: inst('longe', parts.far, mats.paint, n),
    };
    for (let i = 0; i < n; i++) F.lamps.setColorAt(i, WHITE);
    const S0 = styleOf(style);
    for (let i = 0; i < nt; i++) {
      const canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 80;
      drawBoard(canvas, ' ', S0.signBg, S0.signFg);
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sign = inst('letreiro', parts.sign, new THREE.MeshBasicMaterial({ map: tex }), nc);
      F.trains.push({ T: {}, cars: Array.from({ length: nc }, () => ({ pose: {}, d: Infinity })), sign, canvas, tex, text: '', doors: 0, chimed: false, closing: false, braked: false, spot: false, ridden: false });
    }
    app.engine.scene.add(group);
    group.visible = false;
    group.updateMatrixWorld(true);
    // o interior já traz a própria "luz" nos vértices: fora do AO (senão os balaústres mancham as paredes claras)
    for (const m of [F.inner, F.innerGlow, F.ads, F.leafIn]) m.userData.noAO = true;
    app.engine.renderer.initTexture(mats.ads.map); // o atlas sobe para a placa antes do primeiro quadro
    // shaders prontos ANTES de aparecer
    (async () => {
      try { await warm(group); } catch (err) { console.warn('[metrô] aquecimento', err); }
      F.ready = true;
    })();
    return F;
  }
  /** Estação, viaduto e cobertura são vistas de entidade, com variantes (instâncias, neon) que só compilariam na 1ª vez na tela. */
  const warmed = new WeakSet();
  function warmViews() {
    for (const id of S.props) {
      const v = sm.view(id);
      if (!v?.content || warmed.has(v.content)) continue;
      warmed.add(v.content);
      warm(v.root).catch(err => console.warn('[metrô] aquecimento', err));
    }
  }
  sm.addWarmer?.('metro', async () => {
    for (const F of S.fleets.values()) await warm(F.group);
    for (const id of S.props) { const v = sm.view(id); if (v) await warm(v.root); }
  });

  function dropFleet(F) {
    F.group.removeFromParent();
    for (const tr of F.trains) { tr.tex.dispose(); tr.sign.material.dispose(); }
    for (const m of F.group.children) m.dispose();
    stopSpots(F);
  }
  function stopSpots(F) {
    F.trains.forEach((tr, i) => { if (tr.spot) { app.audio?.removeSpot?.(`metro:${F.id}:${i}`); tr.spot = false; } });
  }

  function scan() {
    S.dirty = false;
    const ents = st.scene?.entities || {};
    const lines = linesOf(ents), keep = new Set();
    for (const e of lines) {
      keep.add(e.id);
      let F = S.fleets.get(e.id);
      if (F && F.line !== e.metro.line && JSON.stringify(F.line) !== JSON.stringify(e.metro.line)) { dropFleet(F); S.fleets.delete(e.id); F = null; }
      if (!F) S.fleets.set(e.id, (F = fleetFor(e)));
      F.line = e.metro.line; F.entity = e;
      F.decks.length = 0;
    }
    for (const [id, F] of S.fleets) if (!keep.has(id)) { dropFleet(F); S.fleets.delete(id); }
    S.stations = [];
    S.props = [];
    if (S.fleets.size) {
      const list = Object.values(ents);
      for (const e of list) {
        const p = String(e.primitive || '').replace('pack:', '');
        if (p === 'metro-station' || p === 'metro-deck' || p === 'metro-cover') S.props.push(e.id);
        if (p === 'metro-station') { const at = lineOfStation(list, e); if (at) S.stations.push({ id: e.id, line: at.id, st: at.st }); }
        else if (p === 'metro-deck') S.fleets.values().next().value.decks.push(e.id);
      }
    }
    bindGates();
  }
  const touch = e => { if (e?.metro || /metro-/.test(e?.primitive || '')) S.dirty = true; };
  st.on('load', () => { S.dirty = true; });
  st.on('view.scene', () => { S.dirty = true; S.me = null; S.cam = null; S.others.clear(); });
  st.on('entity.created', (sid, e) => touch(e));
  st.on('entity.deleted', () => { S.dirty = true; });
  st.on('entity.updated', (sid, e, ch) => {
    if (ch && e?.metro && 'metro' in ch) S.dirty = true;
    // tirado do trem por outro caminho (quem o carrega saiu, o mestre arrastou, linha desligada…)
    if (ch && 'ride' in ch && !e?.ride && e?.kind === 'token' && Array.isArray(e.position) && sid === st.viewSceneId) {
      const v = sm.view(e.id);
      if (v && !v.dragging) snap(v, e.position);
    }
  });

  // ---------------------------------------------------------------- portões
  function bindGates() {
    S.gates = [];
    for (const s of sm.segments || []) if (s.gate) S.gates.push(s);
    S.gateInfo.clear();
  }
  sm.on('segments', bindGates);
  function updateGates() {
    for (const q of S.stations) {
      const F = S.fleets.get(q.line);
      if (!F) continue;
      let k = 0;
      for (const tr of F.trains) if (tr.T.dwell && tr.T.station === q.st && tr.T.doors > k) k = tr.T.doors;
      q.open = k;
      const view = sm.view(q.id);
      if (view?.content) setGates(view.content, k);
      S.gateInfo.set(q.id, k);
    }
    for (const s of S.gates) {
      const e = st.entity(s.id);
      if (!e) continue;
      const top = (e.position[1] || 0) + e.params.floor + ((S.gateInfo.get(s.id) || 0) >= DOORS_OK ? -1 : GATE_H);
      if (s.top !== top) s.top = top;
    }
  }

  // ---------------------------------------------------------------- consultas
  const openSide = tr => (tr.T.dwell && tr.T.doors >= DOORS_OK ? tr.T.side : 0);
  /** { F, tr, car, ride } de um token a bordo (ou null). */
  function rideOf(e) {
    const r = e?.ride, F = r && S.fleets.get(r.line), tr = F?.trains[r.t], car = tr?.cars[r.c];
    return car ? { F, tr, car, ride: r } : null;
  }
  const mineFollow = () => {
    const c = app.cameras, v = c.mode === 'follow' && !c.spectate ? c.followTarget : null;
    return v && app.interaction.canControl(v.e) ? v : null;
  };
  /** Porta aberta mais perto do ponto (x, z) do mundo, até `reach` m: { F, t, c, x, side, d } ou null. */
  function openDoorNear(x, z, reach) {
    let best = null;
    for (const F of S.fleets.values()) F.trains.forEach((tr, t) => {
      const side = openSide(tr);
      if (!side) return;
      tr.cars.forEach((car, c) => {
        toLocal(car.pose, x, z, _l);
        for (const dx of SPEC.DOOR_X) {
          const d = Math.hypot(_l.x - dx, _l.z - side * SPEC.CAR_W / 2);
          if (d <= reach && (!best || d < best.d)) best = { F, t, c, x: dx, side, d };
        }
      });
    });
    return best;
  }

  // ---------------------------------------------------------------- entrar, sentar, sair
  const say = err => app.toast?.('🚇 ' + (err?.message || err), 'info', 3000);
  function meFrom(id, r) {
    return { id, x: r.x, z: r.z, f: r.f || 0, seat: r.seat ?? null, moving: false, sentAt: 0, stopAt: 0, busy: false, key: rideKey(r) };
  }
  const rideKey = r => `${r.line}|${r.t}|${r.c}|${r.x}|${r.z}|${r.seat}`;
  async function board(v, q, x, z) {
    S.boardAt = performance.now() + 800;
    try {
      const msg = { sceneId: st.viewSceneId, id: v.e.id, line: q.F.id, train: q.t, car: q.c };
      if (Number.isFinite(x)) { msg.x = +x.toFixed(3); msg.z = +z.toFixed(3); }
      const r = await app.socket.request('metro.board', msg);
      clearTimeout(app.interaction._followCommit); // a gravação da caminhada até a porta não pode puxar o token de volta
      v.dragging = false;
      if (r?.ride) v.e.ride = r.ride;
    } catch (err) { say(err); }
  }
  /** Saiu do trem: o boneco aparece já no lugar novo (deslizando de dentro do vagão, o embarque automático o puxaria de volta). */
  function snap(v, position) {
    v.targetPos.set(...position); v.displayPos.copy(v.targetPos); v.root.position.copy(v.targetPos);
    if (v.act) { v.act.px = position[0]; v.act.py = position[1]; v.act.pz = position[2]; v.act.teleport = 2; }
    v._lastX = position[0]; v._lastZ = position[2];
    S.boardAt = performance.now() + 800;
  }
  async function leave(v, side, x) {
    const q = rideOf(v.e);
    if (!q) return;
    const me = S.me?.id === v.e.id ? S.me : null;
    if (me) me.busy = true;
    // bem para dentro da plataforma (o portão fica em 1,48); no meio da linha, parada pelo mestre, fica sobre o viaduto
    const floor = q.F.line.floor, out = toWorld(q.car.pose, x, side * (q.tr.T.dwell ? 1.85 : 1.6), {});
    const position = [+out.x.toFixed(3), floor, +out.z.toFixed(3)];
    try {
      const r = await app.socket.request('metro.leave', { sceneId: st.viewSceneId, id: v.e.id, position: position.slice() });
      if (r?.position) position.splice(0, 3, ...r.position); // fora de estação o servidor desce a pessoa na rua
      if (r?.street) say('Trem fora da estação: você desceu pela saída de emergência, na rua.');
      v.e.ride = null;
      v.e.position = position.slice();
      snap(v, position);
      S.me = null;
    } catch (err) { say(err); if (me) me.busy = false; }
  }
  /** Lugar livre mais perto, ao alcance. */
  function freeSeat(e, x, z) {
    const r = e.ride, used = new Set();
    for (const v of sm.tokens()) { const o = v.e.ride; if (v.e.id !== e.id && o && o.line === r.line && o.t === r.t && o.c === r.c && o.seat != null) used.add(o.seat); }
    let best = null;
    SEATS.forEach((s, i) => {
      const d = Math.hypot(s.x - x, s.z - z);
      if (!used.has(i) && d <= 1.15 && (!best || d < best.d)) best = { i, d };
    });
    return best;
  }
  async function sit(v, seat) {
    try {
      await app.socket.request('metro.sit', { sceneId: st.viewSceneId, id: v.e.id, seat });
      S.me = null; // o `ride` novo vem do servidor
    } catch (err) { say(err); }
  }
  app.keys?.on('interact', () => {
    const v = mineFollow();
    if (!v?.e.ride || !rideOf(v.e)) return false;
    if (v.e.ride.seat != null) { sit(v, null); return true; }
    const me = S.me?.id === v.e.id ? S.me : v.e.ride, seat = freeSeat(v.e, me.x, me.z);
    if (!seat) return false;
    sit(v, seat.i);
    return true;
  });

  // ---------------------------------------------------------------- andar dentro do vagão (3ª pessoa)
  app.interaction.followHooks.unshift(ctx => {
    const v = ctx.view, e = v.e;
    if (!e.ride) return;
    const q = rideOf(e);
    if (!q) return;
    ctx.handled = true;
    if (!S.me || S.me.id !== e.id) S.me = meFrom(e.id, e.ride);
    const me = S.me;
    if (me.busy || (!st.isGM && (sm.isDead?.(e) || sm.isDown?.(e)))) return;
    if (!ctx.dir) return;
    const P = q.car.pose, side = stoppedByGM(q.F.entity.metro.run) && !q.tr.T.dwell ? 2 : openSide(q.tr);
    const lx = ctx.dir.x * P.dx + ctx.dir.z * P.dz, lz = -ctx.dir.x * P.dz + ctx.dir.z * P.dx;
    let cx = me.x, cz = me.z;
    if (me.seat != null) cz = Math.sign(cz || 1) * 0.5; // levanta para o corredor
    const step = WALK_SPEED * (ctx.run ? 1.5 : 1) * (ctx.speedMul || 1) * Math.min(0.05, ctx.dt);
    let nx = cx + lx * step, nz = cz + lz * step;
    // saiu pela porta aberta?
    const out = side === 2 ? Math.sign(nz) : side;
    if (out && nz * out >= 1.28 && lz * out > 0.2) {
      const door = SPEC.DOOR_X.find(d => Math.abs(nx - d) <= SPEC.DOOR_W / 2 - 0.05);
      if (door !== undefined) { leave(v, out, Math.max(door - 0.3, Math.min(door + 0.3, nx))); return; }
    }
    const ok = (x, z) => innerFree(x, z, SPEC.WALK_R, side) && !innerCrosses(cx, cz, x, z, side);
    if (!ok(nx, nz)) {
      if (ok(nx, cz)) nz = cz;
      else if (ok(cx, nz)) nx = cx;
      else {
        // ajuda a acertar o vão: quem empurra contra a porta aberta escorrega para o meio dela
        const door = out && lz * out > 0.5 && SPEC.DOOR_X.find(d => Math.abs(cx - d) < 0.75);
        if (typeof door === 'number' && ok(cx + Math.sign(door - cx) * step, cz)) { nx = cx + Math.sign(door - cx) * step; nz = cz; }
        else return;
      }
    }
    me.x = nx; me.z = nz; me.f = Math.atan2(lz, lx); me.seat = null; me.moving = true; me.stopAt = performance.now() + 160;
  });
  function sendWalk(final) {
    const me = S.me;
    me.sentAt = performance.now();
    app.socket.send('metro.walk', { sceneId: st.viewSceneId, id: me.id, x: +me.x.toFixed(3), z: +me.z.toFixed(3), f: +me.f.toFixed(3), final });
  }
  app.socket.on('metro.walk', m => {
    if (m.sceneId !== st.viewSceneId) return;
    const e = st.entity(m.id);
    if (!e?.ride) return;
    e.ride = { ...e.ride, x: m.x, z: m.z, f: m.f, seat: null };
    if (m.correction && S.me?.id === m.id) { S.me.x = m.x; S.me.z = m.z; S.me.moving = false; }
  });

  // ---------------------------------------------------------------- passageiros
  function placeRider(v, q, dt) {
    const e = v.e, r = q.ride, P = q.car.pose, floor = q.F.line.floor;
    const own = S.me?.id === e.id ? S.me : null;
    let x, z, f;
    if (own) {
      // o servidor mandou outro estado (embarque, banco, correção) e eu não estou andando: vale o dele
      const k = rideKey(r);
      if (own.key !== k && !own.moving && performance.now() - own.sentAt > 350) { own.x = r.x; own.z = r.z; own.f = r.f || 0; own.seat = r.seat ?? null; own.key = k; }
      if (r.seat != null && !own.moving) { own.seat = r.seat; own.x = r.x; own.z = r.z; own.f = r.f || 0; }
      x = own.x; z = own.z; f = own.f;
    }
    let o = S.others.get(e.id);
    const key = `${r.line}|${r.t}|${r.c}`;
    if (!o || o.key !== key) S.others.set(e.id, (o = { key, x: own ? x : r.x, z: own ? z : r.z, px: NaN, pz: NaN }));
    if (!own) {
      // outro cliente: interpola no LOCAL do vagão (nunca no mundo)
      const k = Math.min(1, dt * 12), far = Math.hypot(r.x - o.x, r.z - o.z) > 1.5 || r.seat != null;
      o.x = far ? r.x : o.x + (r.x - o.x) * k;
      o.z = far ? r.z : o.z + (r.z - o.z) * k;
      x = o.x; z = o.z; f = r.f || 0;
    } else { o.x = x; o.z = z; }
    // o quanto ele andou DENTRO do vagão (o do trem não conta para passo, animação nem velocidade)
    const moved = Number.isFinite(o.px) ? Math.hypot(x - o.px, z - o.pz) : 0;
    const ddx = moved ? (x - o.px) * P.dx - (z - o.pz) * P.dz : 0, ddz = moved ? (x - o.px) * P.dz + (z - o.pz) * P.dx : 0;
    o.px = x; o.pz = z;
    if (v.dragging) return; // o mestre está arrastando: o servidor solta do trem ao largar
    toWorld(P, x, z, _w);
    const lx = _w.x - ddx, lz = _w.z - ddz;
    v.displayPos.set(_w.x, floor, _w.z); v.targetPos.copy(v.displayPos); v.root.position.copy(v.displayPos);
    if (Array.isArray(e.position)) { e.position[0] = _w.x; e.position[1] = floor; e.position[2] = _w.z; }
    e.facing = facingWorld(P, f);
    v.fall = null; v.hovering = false; v.dragRun = false;
    if (moved > 0.003 && moved < 0.5) v.lastMoveTime = app.engine.elapsed;
    v._lastX = lx; v._lastZ = lz;
    const A = v.act;
    if (A) { A.px = lx; A.py = floor; A.pz = lz; A.vy = 0; }
    const c = v.custom?.controller;
    if (c?.lastPos) { c.lastPos.set(lx, floor, lz); c.vy = 0; }
    v.root.updateMatrixWorld(true);
  }

  /** A câmera de 3ª pessoa vai presa no vagão: soma o que o trem andou (e girou) desde o quadro anterior. */
  function carryCamera(v, q) {
    const cams = app.cameras;
    if (cams.mode !== 'follow' || cams.followTarget !== v) { S.cam = null; return; }
    const P = q.car.pose, me = S.others.get(v.e.id), prev = S.cam;
    if (prev && prev.id === v.e.id && me) {
      toWorld(prev, me.x, me.z, _p); // onde o mesmo ponto local estava
      toWorld(P, me.x, me.z, _w);
      const dyaw = Math.atan2(Math.sin(P.yaw - prev.yaw), Math.cos(P.yaw - prev.yaw)), dx = _w.x - _p.x, dz = _w.z - _p.z;
      if (Math.abs(dx) < 3 && Math.abs(dz) < 3) {
        for (const o of [app.engine.camera.position, cams.controls.target]) {
          _v.set(o.x - _p.x, 0, o.z - _p.z).applyAxisAngle(UP, dyaw);
          o.x = _p.x + _v.x + dx; o.z = _p.z + _v.z + dz;
        }
        cams.followYaw += dyaw;
        app.engine.camera.updateMatrixWorld();
      }
    }
    S.cam = { id: v.e.id, x: P.x, z: P.z, dx: P.dx, dz: P.dz, yaw: P.yaw };
  }

  // ---------------------------------------------------------------- desenho da frota
  function drawFleet(F, t) {
    const cam = app.engine.camera.position, line = F.line, floor = line.floor, nc = F.trains[0].cars.length;
    const follow = app.cameras.mode === 'follow' ? app.cameras.followTarget : null;
    const riding = follow?.e?.ride?.line === F.id ? follow.e.ride : null;
    const hidden = !riding && F.decks.length && app.levels?.hidden?.has(F.decks[0]);
    F.group.visible = F.ready && !hidden && !F.closed;
    for (const tr of F.trains) for (const car of tr.cars) car.drawn = false;
    let n = 0, nGlass = 0, nLeaf = 0, nFar = 0, nShell = 0, nGlow = 0, nLamp = 0;
    const center = _v.set(0, 0, 0);
    F.trains.forEach((tr, ti) => {
      const mine = riding && riding.t === ti;
      let nSign = 0;
      tr.cars.forEach((car, ci) => {
        const P = car.pose, d = mine ? 0 : car.d;
        if (d >= FAR) return;
        // carro 0 tem o bico virado para −x
        const flip = nc > 1 && ci === 0;
        _m.makeRotationY(P.yaw + (flip ? Math.PI : 0)).setPosition(P.x, floor, P.z);
        if (d >= NEAR) { F.far.setMatrixAt(nFar++, _m); return; }
        car.drawn = F.group.visible; // passageiro só aparece dentro do modelo completo (o de longe é um sólido opaco)
        center.x += P.x; center.z += P.z;
        F.inner.setMatrixAt(n, _m); F.innerGlow.setMatrixAt(n, _m); F.ads.setMatrixAt(n, _m); n++;
        // para quem viaja: a casca de fora some, e do lado da câmera também os vidros e as folhas
        let camSide = 0;
        if (mine) { toLocal(P, cam.x, cam.z, _l); camSide = Math.abs(_l.z) > 1.3 ? Math.sign(_l.z) : 0; }
        else {
          F.shell.setMatrixAt(nShell++, _m);
          if (F.extGlow) F.extGlow.setMatrixAt(nGlow++, _m);
          F.lamps.setMatrixAt(nLamp, _m);
          const lead = tr.T.dir > 0 ? ci === nc - 1 : ci === 0;
          F.lamps.setColorAt(nLamp++, lead ? WHITE : RED);
        }
        tr.sign.setMatrixAt(nSign++, _m);
        _r.makeRotationY(P.yaw).setPosition(P.x, floor, P.z);
        for (const side of [-1, 1]) {
          if (side !== camSide) F.glass.setMatrixAt(nGlass++, _t.makeRotationY(side > 0 ? 0 : Math.PI).premultiply(_r));
          if (side === camSide) continue;
          const open = tr.T.doors > 0 && side === tr.T.side ? tr.T.doors : 0;
          for (const dx of SPEC.DOOR_X) for (const s of [-1, 1]) {
            _t.makeRotationY(side > 0 ? 0 : Math.PI).setPosition(dx + s * (SPEC.DOOR_W / 4 + open * 0.6), 0, side * 1.366).premultiply(_r);
            F.leafOut.setMatrixAt(nLeaf, _t); F.leafIn.setMatrixAt(nLeaf, _t); F.leafGlass.setMatrixAt(nLeaf, _t);
            nLeaf++;
          }
        }
      });
      tr.sign.count = nSign; tr.sign.visible = nSign > 0;
      if (nSign) { tr.sign.instanceMatrix.needsUpdate = true; updateSign(F, tr); }
    });
    const put = (m, count) => {
      if (!m) return;
      m.count = count; m.visible = count > 0;
      if (count) m.instanceMatrix.needsUpdate = true;
    };
    put(F.inner, n); put(F.innerGlow, n); put(F.ads, n); put(F.glass, nGlass); put(F.leafOut, nLeaf); put(F.leafIn, nLeaf); put(F.leafGlass, nLeaf);
    put(F.shell, nShell); put(F.extGlow, nGlow); put(F.lamps, nLamp); put(F.far, nFar);
    if (nLamp && F.lamps.instanceColor) F.lamps.instanceColor.needsUpdate = true;
    // esfera de recorte: uma para as peças de perto, outra para as de longe
    if (n) {
      center.divideScalar(n);
      let rad = 0;
      for (const tr of F.trains) for (const car of tr.cars) if (car.d < NEAR) rad = Math.max(rad, Math.hypot(car.pose.x - center.x, car.pose.z - center.z));
      for (const m of [F.inner, F.innerGlow, F.ads, F.glass, F.leafOut, F.leafIn, F.leafGlass, F.shell, F.extGlow, F.lamps, ...F.trains.map(q => q.sign)]) {
        if (!m) continue;
        m.boundingSphere.center.set(center.x, floor + 1, center.z); m.boundingSphere.radius = rad + 7;
      }
    }
    if (nFar) F.far.frustumCulled = false;
    // cidade fantasma: luzes piscando (só o brilho do material; nenhuma luz real)
    if (F.style === 'fantasma') {
      const s = Math.sin(t * 11.3) * Math.sin(t * 4.7 + 1.3), k = s > 0.55 ? 0.18 : s < -0.82 ? 0.45 : 1;
      F.mats.inner.color.setScalar(0.36 * k); F.mats.innerGlow.color.setScalar(0.9 * k); F.mats.lamps.color.setScalar(1.4 * k); F.mats.ads.color.setScalar(adsLevel('fantasma') * k);
    }
    S.stats.near += n; S.stats.far += nFar;
  }

  function updateSign(F, tr) {
    const name = F.line.st[tr.T.station]?.name || 'Metrô';
    const text = tr.T.dwell ? name : 'Próxima: ' + name.replace(/^Estação (?=\D)/, '');
    if (text === tr.text) return;
    tr.text = text;
    const S0 = styleOf(F.style);
    drawBoard(tr.canvas, text, S0.signBg, S0.signFg);
    tr.tex.needsUpdate = true;
  }

  // ---------------------------------------------------------------- sons e painéis
  function sounds(F, dt) {
    const a = app.audio;
    if (!a?.ctx || a.ctx.state !== 'running') return;
    const floor = F.line.floor;
    F.trains.forEach((tr, i) => {
      const T = tr.T, P = tr.cars[0].pose, d = Math.min(...tr.cars.map(c => c.d)), position = [P.x, floor + 1, P.z];
      const close = d < 45;
      if (T.dwell) {
        tr.braked = false;
        if (tr.doors === 0 && T.doors > 0 && close) playG(app, 'door-slide-open', { position, volume: 0.9 });
        if (T.chime && !tr.chimed) { tr.chimed = true; if (close) a.playOneShot('ping', { position, volume: 0.8 }); }
        if (T.tau >= SPEC.DOOR_CLOSING && !tr.closing) { tr.closing = true; if (close) playG(app, 'door-slide-close', { position, volume: 0.9 }); }
      } else {
        tr.chimed = false; tr.closing = false;
        if (!tr.braked && T.left < 5 && T.v > 2 && d < 60) { tr.braked = true; a.playOneShot(brakeUrl(), { position, volume: 0.45, refDistance: 3, maxDistance: 55 }); }
      }
      tr.doors = T.doors;
      const id = `metro:${F.id}:${i}`, roll = T.v > 0.4 && d < 60 && !stoppedByGM(F.entity.metro.run);
      if (!roll) { if (tr.spot) { a.removeSpot?.(id); tr.spot = false; } return; }
      const volume = +(0.25 + 0.6 * Math.min(1, T.v / SPEC.V_STRAIGHT)).toFixed(2);
      if (!tr.spot || !a._spotStates?.has(id)) { a.addSpot?.(id, { url: rollUrl(), position, loop: true, volume, refDistance: 4, maxDistance: 60 }); tr.spot = true; tr.vol = volume; }
      else { a.updateSpot?.(id, { position, volume: Math.abs(volume - tr.vol) > 0.08 ? (tr.vol = volume) : tr.vol }); }
    });
  }
  const clockText = s => (s === null ? 'PARADO' : s <= 0.5 ? 'NA PLATAFORMA' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`);
  function panels(t) {
    const cam = app.engine.camera.position;
    for (const q of S.stations) {
      const F = S.fleets.get(q.line), view = sm.view(q.id), P = view?.content?.userData.metroPanel;
      if (!F || !P || view.root.position.distanceToSquared(cam) > 55 * 55) continue;
      const text = F.closed ? 'FORA DE SERVIÇO' : clockText(nextArrival(F.line, F.entity.metro.run, q.st, t));
      if (text === P.text) continue;
      P.text = text;
      drawBoard(P.canvas, ['Próximo trem', text], '#05080c', '#ffc23a');
      P.tex.needsUpdate = true;
    }
  }

  // ---------------------------------------------------------------- quadro (depois do gerente de veículos)
  app.engine.onUpdate((dt) => {
    if (S.dirty || st.viewSceneId !== S.sid) { S.sid = st.viewSceneId; if (st.scene) scan(); }
    S.stopped.length = 0; // antes do return: numa cena sem metrô não sobra piso de vagão
    if (!S.fleets.size) return;
    warmViews(); // cada vista nova (ou refeita) uma vez
    if (!S.syncing && performance.now() >= S.syncAt) syncClock();
    adjustClock(dt);
    const t0 = performance.now(), t = now(), cam = app.engine.camera.position;
    S.stats.near = 0; S.stats.far = 0;
    for (const F of S.fleets.values()) {
      F.entity = st.entity(F.id) || F.entity;
      const run = F.entity.metro.run;
      F.closed = !!F.entity.metro.closed; // linha desligada pelo mestre: sem trem, portões fechados
      F.trains.forEach((tr, i) => {
        trainAt(F.line, run, i, t, tr.T);
        if (F.closed) { tr.T.dwell = false; tr.T.doors = 0; tr.T.v = 0; }
        tr.cars.forEach((car, c) => {
          carPose(F.line, tr.T.s, c, car.pose);
          car.d = Math.hypot(car.pose.x - cam.x, car.pose.y - cam.y, car.pose.z - cam.z);
          if (tr.T.dwell) S.stopped.push(car.pose);
        });
      });
    }
    // passageiros
    let riders = 0;
    const follow = app.cameras.followTarget;
    let carried = null;
    for (const v of sm.tokens()) {
      if (!v.e.ride) continue;
      const q = rideOf(v.e);
      if (!q) continue;
      riders++;
      placeRider(v, q, dt);
      if (v === follow) carried = q;
    }
    S.stats.riders = riders;
    if (carried) carryCamera(follow, carried); else S.cam = null;
    // minha caminhada: manda até 8×/s e um `final` ao parar
    const me = S.me;
    if (me) {
      const e = st.entity(me.id);
      if (!e?.ride) S.me = null;
      else if (me.moving) {
        const at = performance.now();
        if (at > me.stopAt) { me.moving = false; sendWalk(true); }
        else if (at - me.sentAt >= SEND_MS) sendWalk(false);
      }
    }
    // embarcar andando: dentro da caixa de um vagão com a porta aberta
    const v = mineFollow();
    if (v && !v.e.ride && !v.e.vehicleId && !v.e.mountId && performance.now() > S.boardAt) {
      const p = v.displayPos, q = openDoorNear(p.x, p.z, 1.4);
      if (q && Math.abs(p.y - q.F.line.floor) <= 0.6) {
        toLocal(q.F.trains[q.t].cars[q.c].pose, p.x, p.z, _l);
        if (Math.abs(_l.x) <= SPEC.IN_X && _l.z * q.side < 1.33 && _l.z * q.side > 0) board(v, q, _l.x, _l.z);
      }
    }
    updateGates();
    for (const F of S.fleets.values()) drawFleet(F, t / 1000);
    // sombra do sol: NÃO pedir redesenho aqui. A passada custa um quadro inteiro (~720 desenhos na cidade média) e o
    // sceneManager já a refaz sozinho a cada 3–8 quadros, então a sombra do trem acompanha sem ficar presa
    if ((S.panelT += dt) > 0.5) { S.panelT = 0; panels(t); }
    if ((S.soundT += dt) > 0.12) { S.soundT = 0; for (const F of S.fleets.values()) sounds(F, dt); }
    const ms = performance.now() - t0;
    S.stats.ms += (ms - S.stats.ms) * 0.05;
    if (ms > S.stats.maxMs) S.stats.maxMs = ms;
  }, 12);

  // passageiro só aparece se o vagão dele foi desenhado. Depois da visão (20) e dos andares (30), que ligam o token; no começo
  // do quadro seguinte (12) o valor deles volta, para não brigar com névoa nem com "oculto".
  const hiddenRiders = [];
  app.engine.onUpdate(() => {
    for (const v of hiddenRiders) if (v.root.visible === false) v.root.visible = v._metroWas;
    hiddenRiders.length = 0;
  }, 11.5);
  app.engine.onUpdate(() => {
    if (!S.fleets.size) return;
    for (const v of sm.tokens()) {
      if (!v.e.ride || v.dragging) continue;
      const q = rideOf(v.e);
      if (!q || q.car.drawn || !q.F.ready) continue;
      v._metroWas = v.root.visible;
      v.root.visible = false;
      hiddenRiders.push(v);
    }
  }, 31);

  // piso do vagão parado (quem entra pela porta não cai no vão entre a plataforma e o trem)
  sm.heightHooks?.push((x, z, fromY, y) => {
    for (const P of S.stopped) {
      if (fromY < P.y - 0.2 || fromY > P.y + 2.4 || y >= P.y - 0.001 && y <= P.y + 0.3) continue;
      toLocal(P, x, z, _p);
      if (Math.abs(_p.x) <= 4.2 && Math.abs(_p.z) <= 1.46) return Math.max(y, P.y);
    }
    return undefined;
  });
  // degraus da estação não são pulo nem queda (mesma regra das escadas comuns)
  const levels = app.levels;
  if (levels?.onStairs) {
    const base = levels.onStairs.bind(levels);
    levels.onStairs = (x, y, z) => {
      if (base(x, y, z)) return true;
      for (const q of S.stations) {
        const e = st.entity(q.id);
        if (!e) continue;
        const dx = x - e.position[0], dz = z - e.position[2];
        if (dx * dx + dz * dz > 200) continue;
        const c = Math.cos(e.rotation[1]), s = Math.sin(e.rotation[1]), lx = dx * c - dz * s, lz = dx * s + dz * c, L = stationLayout(e.params);
        if (lz * L.sd >= L.near - 0.3 && lz * L.sd <= L.far + 0.3 && lx >= Math.min(L.x0, L.x1) - 0.5 && lx <= Math.max(L.x0, L.x1) + 0.5 && y > -0.3 && y < e.params.floor + 0.4) return true;
      }
      return false;
    };
  }

  // ---------------------------------------------------------------- menus e aviso de tecla
  app.contextMenuProviders?.push(({ entity: e }) => {
    if (!e || !S.fleets.size) return null;
    const items = [];
    if (e.kind === 'token' && app.interaction.canControl(e)) {
      const v = sm.view(e.id);
      if (!v) return null;
      if (e.ride) {
        const q = rideOf(e), side = q ? openSide(q.tr) : 0;
        if (side) items.push({ icon: '🚪', label: 'Desembarcar', action: () => leave(v, side, SPEC.DOOR_X.reduce((a, b) => (Math.abs(q.ride.x - b) < Math.abs(q.ride.x - a) ? b : a))) });
      } else {
        const q = openDoorNear(v.displayPos.x, v.displayPos.z, 3);
        if (q && Math.abs(v.displayPos.y - q.F.line.floor) <= 1.2) items.push({ icon: '🚇', label: 'Embarcar no trem', action: () => board(v, q) });
      }
    }
    const q = e.kind === 'prop' && /metro-(station|deck|line|cover)/.test(e.primitive || '') ? S.stations.find(s => s.id === e.id) || null : undefined;
    if (q !== undefined) {
      const F = S.fleets.get(q?.line) || S.fleets.values().next().value;
      if (F) {
        const closed = !!F.entity.metro.closed;
        if (q) items.push({ header: closed ? 'Linha fora de serviço' : 'Próximo trem: ' + clockText(nextArrival(F.line, F.entity.metro.run, q.st, now())) });
        if (st.isGM) {
          const ctl = op => () => app.socket.request('metro.ctl', { sceneId: st.viewSceneId, line: F.id, op }).catch(say);
          const off = stoppedByGM(F.entity.metro.run);
          if (!closed) items.push({ icon: off ? '▶️' : '⏸️', label: off ? 'Seguir os trens do metrô' : 'Parar os trens do metrô', action: ctl(off ? 'go' : 'stop') });
          items.push({ icon: closed ? '🟢' : '⛔', label: closed ? 'Ligar a linha do metrô' : 'Desligar a linha do metrô', action: ctl(closed ? 'open' : 'close') });
        }
      }
    }
    return items.length ? items : null;
  });
  const hint = h('div.tp-hint.metro-hint');
  hint.style.display = 'none';
  (app.viewport || document.body).append(hint);
  let hintT = 0;
  app.frameHooks.push(dt => {
    if ((hintT += dt) < 0.15) return;
    hintT = 0;
    let text = '';
    const v = S.fleets.size ? mineFollow() : null;
    if (v?.e.ride && rideOf(v.e)) {
      const me = S.me?.id === v.e.id ? S.me : v.e.ride;
      if (v.e.ride.seat != null) text = 'Levantar';
      else if (freeSeat(v.e, me.x, me.z)) text = 'Sentar';
    }
    if (app.metro) app.metro.hinting = !!text; // o thirdPerson.js cede o F só enquanto há o que fazer com o banco
    if (!text) { hint.style.display = 'none'; return; }
    hint.textContent = `${app.keys?.label('interact') || 'F'} — ${text}`;
    hint.style.display = '';
  });

  app.metro = {
    S, now,
    get stats() { return { ...S.stats, fleets: S.fleets.size, stations: S.stations.length, gates: S.gates.length, offset: S.offset, rtt: S.rtt, ready: [...S.fleets.values()].every(F => F.ready) }; },
    /** Estado dos trens agora (testes): [{ line, i, s, v, dwell, doors, station, tau, cars: [pose] }]. */
    trains() {
      const out = [];
      for (const F of S.fleets.values()) F.trains.forEach((tr, i) => out.push({ line: F.id, i, ...tr.T, cars: tr.cars.map(c => ({ ...c.pose, d: c.d })) }));
      return out;
    },
    /** V9 (F7): vagões na altura de um veículo que voa (de y a y + hgt), perto de (x, z): 3 círculos [x, z, r] por vagão. Lista reaproveitada. */
    carsNear(x, z, y, hgt = 1.75) {
      const out = this._cars || (this._cars = []), pool = this._pool || (this._pool = []);
      out.length = 0;
      let n = 0;
      for (const F of S.fleets.values()) {
        const floor = F.line.floor;
        if (F.closed || y + hgt < floor - 0.6 || y > floor + 2.9) continue;
        for (const tr of F.trains) for (const car of tr.cars) {
          const P = car.pose, dx = P.x - x, dz = P.z - z;
          if (dx * dx + dz * dz > 900) continue;
          const c = Math.cos(P.yaw), s = Math.sin(P.yaw);
          for (let k = -1; k <= 1; k++) {
            const q = pool[n] || (pool[n] = [0, 0, 1.35]);
            q[0] = P.x + c * 2.85 * k; q[1] = P.z - s * 2.85 * k;
            out.push(q); n++;
          }
        }
      }
      return out;
    },
    board, leave, sit,
  };
}
