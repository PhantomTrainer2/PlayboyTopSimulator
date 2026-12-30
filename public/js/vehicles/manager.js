// Gerenciador de veículos em tempo de execução: quem dirige simula (física arcade) e envia 'veh.sync'
// ~12×/s; os demais interpolam com atraso fixo. Também posiciona os passageiros (com animação de subir
// e descer), anima portas/rodas/luzes/peças, câmera de perseguição, som, vidros, carga e dano visual.
//
// Desempenho (pedido 59): nada de raycast contra a cena inteira por quadro — o chão é amostrado só nas
// superfícies próximas (lista refeita a cada 0,5 s), a colisão só nos segmentos próximos, os colisores
// do veículo são caixas do meta atualizadas no lugar (sem reconstruir os segmentos da cena) e não há
// alocação por quadro nos caminhos quentes.
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { newSim, step, collide, hullCircles } from './physics.js';
import { VehicleAudio } from './audio.js';
import { M, updateWheels, mergeStatic, vehMaterial } from './kit.js';
import { VEHICLES } from './catalog.js';
import { ENGINES } from './sound.js';
import { collectGlass, applyGlass, glassCenter, nearestGlass, glassTowards } from './glass.js';
import { buildCargo, disposeCargo, cargoWarmMaterial } from './cargo.js';
import { skillOf } from './handling.js';
import { partsOf, partsEffects, partsCfgOf } from '../shared/vehicleParts.js';
import { engineGeometry, engineMaterial, engineWarmMaterial } from './engine.js'; // V7 (X2): motor sob o capô
import { interferenceAt, lightFactor } from './flicker.js';
import { getPrimitive } from '../engine/primitives.js';
import { logLimited } from '../core/util.js';
import { FAR_IN, FAR_OUT, farKey, farReady, prepareFar, farInstance, farLamps } from './farRep.js'; // V9 (3.2f): modelo de longe
import { walkRect } from '../shared/mapEdge.js'; // V9 (F7): borda do mapa (spinner)

const SYNC_MS = 80;
// V7 (X2-fix): faróis dos carros usam um pool FIXO de spots (criado com a cena, intensidade 0 quando livre).
// Nº de luzes do shader não depende de quantos carros existem; só os 2 carros ligados mais perto ganham luz real.
const HL_POOL = 2;
const TEMPLATE_KINDS = ['veh:sedan', 'veh:truck']; // W3: caminhão também (antes compilava 1 programa ao surgir) // V7 (X2-fix): modelos pré-aquecidos fora da cena (como o token-modelo)
const DELAY = 0.13;
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
const _vel = new THREE.Vector3(), _lvel = new THREE.Vector3(), _Y = new THREE.Vector3(0, 1, 0), _off = new THREE.Vector3(), _cw = new THREE.Vector3();
const angLerp = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const now = () => performance.now() / 1000;
const ease = t => t * t * (3 - 2 * t);
const EMPTY = [];
/** V9 (F7): peça que conta como piso/teto para o spinner — telhado escondido da vista (níveis, lote) continua lá. */
function solidObject(o) {
  for (; o && !o.userData.airRoot; o = o.parent) if (!o.visible && !o.userData.lotHidden && !o.userData._so?.vis) return false;
  return true;
}

const isWrecked = e => !!e.vehicle?.wreck || e.wreck?.s === 'exploded' || e.wreck?.s === 'burnt';
// V5 (35): montaria morta = destruída, PV zerado ou marcada morta (mesma regra do pacote B em controls.js/servidor)
export const mountDead = e => /^mount:/.test(e?.primitive || '') && (isWrecked(e) || !!e.vehicle?.dead || !!e.dead || (typeof e.interact?.hp === 'number' && e.interact.hp <= 0 && (e.interact.maxHp ?? 1) > 0));
export const isVehicleEntity = e => !!e && e.kind === 'prop' && VEHICLES.has(e.primitive);

export class VehicleManager {
  constructor(app) {
    this.app = app;
    this.rt = new Map();
    this.ids = new Set();
    this.audio = new VehicleAudio(app);
    this.riders = new Map();
    this._ridersDirty = true;
    this.seated = new Set();
    this.boarding = new Map();      // tokenId → { k: 'in'|'out'|'move', t0, d, from, vid, seat, anim }
    this.camOff = 0;
    this.listeners = [];
    this._rc = new THREE.Raycaster();
    this._hits = [];
    this._radius = new WeakMap();
    const sc = app.scenes;
    sc.on('entity.added', e => { if (isVehicleEntity(e)) this.ids.add(e.id); if (e.kind === 'token') this._ridersDirty = true; });
    sc.on('entity.removed', id => this._removed(id));
    sc.on('loaded', () => { this._rescan(); if (!sc.addWarmer) this._warmTemplates(); });
    // V8 (P5): modelos dos carros aquecidos a cada carga E a cada troca de qualidade (contagem de luzes nova = programas novos);
    // sem addWarmer, só no 'loaded' (com o timer antigo)
    sc.addWarmer?.('veiculos', () => this._warmTemplatesNow());
    sc.on('entity.changed', (e, changes, msg) => this._changed(e, changes, msg));
    app.socket.on('veh.sync', m => this._onSync(m));
    app.socket.on('veh.fix', m => this._onFix(m)); // V9 (F7): posição recusada pelo servidor
    app.store.on('interact', m => this._onInteract(m));
    app.engine.onUpdate((dt, t) => this.update(dt, t), 11);
    // V9 (3.2f): corpos dentro de carros desenhados de longe; a visão (20) liga root.visible de novo, por isso escondem depois dela
    this._farRiders = [];
    app.engine.onUpdate(() => { const L = this._farRiders; for (let i = 0; i < L.length; i++) L[i].root.visible = false; }, 21);
    app.engine.onUpdate(dt => this._camera(dt), 12);
    // o recorte "raio-X" do núcleo não pode furar o veículo em que estou nem o corpo das montarias
    (app.engine.preRender ||= []).push(() => this._xrayGuard());
    app.interaction.followHooks.unshift(ctx => this._follow(ctx));
    registerTokenAddon({
      anim: (view, want, { dead }) => (dead ? null : this._anim(view, want)),
      dispose: view => this._restoreToken(view),
    });
    this._rescan();
  }

  // ---------------------------------------------------------------- consultas
  _rescan() {
    this.ids.clear();
    for (const [id, v] of this.app.scenes.views) if (isVehicleEntity(v.e)) this.ids.add(id);
    this._ridersDirty = true;
  }
  entity(id) { return this.app.store.entity(id); }
  metaOf(id) { const v = this.app.scenes.view(id); return v?.content?.userData.veh?.meta || null; }
  handleOf(id) { return this.app.scenes.view(id)?.content?.userData.veh || null; }
  list() { return [...this.ids].map(id => this.entity(id)).filter(Boolean); }
  ridersOf(id) { if (this._ridersDirty) this._rebuildRiders(); return this.riders.get(id) || EMPTY; }
  _rebuildRiders() {
    this._ridersDirty = false;
    this.riders.clear();
    for (const e of Object.values(this.app.store.scene?.entities || {})) {
      if (e.kind !== 'token' || !e.vehicleId) continue;
      if (!this.riders.has(e.vehicleId)) this.riders.set(e.vehicleId, []);
      this.riders.get(e.vehicleId).push(e);
    }
  }
  driverOf(id) { return this.ridersOf(id).find(t => (t.seat ?? 0) === 0) || null; }
  freeSeat(id, prefer = null) {
    const meta = this.metaOf(id); if (!meta) return -1;
    const used = new Set(this.ridersOf(id).map(t => t.seat ?? 0));
    if (prefer !== null && prefer < meta.seats.length && !used.has(prefer)) return prefer;
    return meta.seats.findIndex((_, i) => !used.has(i));
  }
  /** Veículo (e assento) do token. */
  seatOf(tokenId) { const t = this.entity(tokenId); return t?.vehicleId ? { vehicleId: t.vehicleId, seat: t.seat ?? 0 } : null; }
  isLocal(id) { const e = this.entity(id); return !!e?.vehicle?.driverCid && e.vehicle.driverCid === this.app.store.cid && !!this.driverOf(id); }
  /** Token que eu controlo dentro de um veículo (câmera em 3ª pessoa). */
  myDriving() {
    const cam = this.app.cameras;
    const v = cam.followTarget;
    if (cam.mode !== 'follow' || !v?.e?.vehicleId) return null;
    return v.e;
  }
  /** Motor ligado (com partida em andamento contando como desligado). */
  engineOn(e, meta) {
    if (!meta.sound || !ENGINES[meta.sound] || isWrecked(e)) return false;
    const V = e.vehicle || {};
    if (V.fuel === 0 && meta.fuel) return false;
    return V.engine === true || (V.engine === undefined && !!this.driverOf(e.id));
  }
  serverNow() { return (this.app.socket.serverNow?.() ?? Date.now()) / 1000; }

  // ---------------------------------------------------------------- eventos
  _removed(id) {
    this._ridersDirty = true;
    if (!this.ids.delete(id)) { this.boarding.delete(id); return; }
    // veículo apagado: solta quem estava nele (o servidor limpa vehicleId/seat/pose; aqui câmera e corpo)
    for (const tv of this.app.scenes.tokens()) if (tv._veh && tv.e.vehicleId === id) this._releaseRider(tv);
    for (const [tid, b] of this.boarding) if (b.vid === id) this.boarding.delete(tid);
    this._drop(id);
  }
  /** Token largado no lugar (veículo sumiu): volta ao tamanho normal e desce até o chão. */
  _releaseRider(tv) {
    const p = tv.displayPos;
    const y = this.app.scenes.surfaceHeightAt(p.x, p.z, p.y + 0.5, tv.e.id);
    this._restoreToken(tv);
    tv.targetPos.set(p.x, y, p.z);
    if (p.y - y > 0.3) tv.startFall?.(p.y); else tv.displayPos.copy(tv.targetPos);
    this.seated.delete(tv.e.id);
    if (this.app.interaction.canControl(tv.e) && this.app.cameras.followTarget === tv) {
      this.app.store.moveToken(tv.e.id, [p.x, y, p.z].map(n => Math.round(n * 1000) / 1000), tv.e.facing).catch(() => { });
    }
    if (this._camOn && !this.myDriving()) this._resetCam();
  }

  _changed(e, changes, msg) {
    if (!changes) return;
    if (e.kind === 'token') {
      // V9 (F7): saiu de um spinner (mestre tirou, explosão): se ficou sem chão, cai (a lista de ocupantes ainda é a antiga)
      if ('vehicleId' in changes && !e.vehicleId) {
        const out = e.board?.k === 'out' ? e.board : null;
        let vid = out?.vid || null;
        if (!vid) for (const [id, list] of this.riders) if (list.some(t => t.id === e.id)) { vid = id; break; }
        if (vid && this.metaOf(vid)?.type === 'spinner') this._fallIfAloft(e.id, out ? (out.d || 1) * 1000 + 250 : 250);
      }
      if ('vehicleId' in changes || 'seat' in changes) {
        this._ridersDirty = true;
        if (!e.vehicleId) { const tv = this.app.scenes.view(e.id); if (tv && !this.boarding.has(e.id) && !(e.board && e.board.k === 'out')) this._restoreToken(tv); }
      }
      if ('board' in changes && e.board) this._startBoard(e);
      return;
    }
    if (!isVehicleEntity(e)) return;
    const rt = this.rt.get(e.id);
    if (!rt) return;
    const keys = Object.keys(changes);
    const has = p => keys.some(k => k === 'vehicle' || k === p || k.startsWith(p + '.'));
    if (has('vehicle.wreck') && e.vehicle?.wreck && !/^mount:/.test(e.primitive || '')) this._explode(e, rt); // animal não explode: tomba (V5, 35)
    if (has('vehicle.engine')) rt.engineEvt = e.vehicle?.engine ? 'start' : 'stop';
    if (has('vehicle.doorPulse') && e.vehicle?.doorPulse) { const p = e.vehicle.doorPulse; rt.pulse[p.i] = { t: now(), d: Math.min(4, (p.d || 1) + 0.35) }; }
    if (has('vehicle.locked') && keys.some(k => k === 'vehicle.locked')) { const view = this.app.scenes.view(e.id); if (view) this.audio.clip(e.vehicle?.locked ? 'lock' : 'unlock', view.root.position, { volume: 0.8 }); rt.flashUntil = now() + (e.vehicle?.locked ? 0.35 : 0.7); }
    if (has('vehicle.horn') || has('vehicle.hornUrl')) rt.hornKind = null;
    if (('inventory' in changes) || keys.some(k => k.startsWith('inventory.'))) rt.cargoDirty = true;
    if (('position' in changes || 'rotation' in changes) && !this.isLocal(e.id)) {
      if (msg?.by !== this.app.store.user.id || !rt.sim) {
        rt.buf.push({ t: now() + 0.02, p: e.position.slice(), r: (e.rotation || [0, 0, 0]).slice(), s: 0, st: 0, final: true });
        if (rt.buf.length > 30) rt.buf.shift();
        rt.lastPacket = now();
      }
      rt.segMoved = true;
    }
  }

  /** V9 (F7): queda com gravidade de quem ficou no ar (mesma regra do dropUnsupported das ações: o dono cuida do seu; o mestre, do resto). */
  _fallIfAloft(id, wait) {
    setTimeout(async () => {
      const app = this.app, st = app.store, v = app.scenes.view(id), e = v?.e;
      if (!e || e.vehicleId || !app.interaction.canControl(e)) return;
      if (st.isGM && !st.ownsEntityStrict?.(e) && (e.ownerIds || []).some(u => st.state?.users?.[u]?.role === 'player' && st.state.users[u].online)) return;
      const p = v.displayPos;
      if (p.y - app.scenes.surfaceHeightAt(p.x, p.z, p.y + 0.3, e.id) > 0.3) (await import('../actions/movement.js')).startFall(app, v);
    }, wait);
  }

  _onSync(m) {
    if (m.sceneId !== this.app.store.viewSceneId) return;
    this.feed(m);
  }
  /** V9 (3.2f): um quadro de movimento vindo do servidor: { id, ts, p, r, s, st, b, … } (também usado pelo trânsito). */
  feed(m) {
    const e = this.entity(m.id);
    if (!e) return;
    const rt = this._rt(m.id);
    if (!rt || this.isLocal(m.id)) return;
    const local = now(), ts = (m.ts || 0) / 1000;
    const off = local - ts;
    if (rt.off === undefined || off < rt.off) rt.off = off; else rt.off += (off - rt.off) * 0.02;
    rt.buf.push({ t: ts + rt.off, p: m.p, r: m.r, s: m.s || 0, st: m.st || 0, b: !!m.b, rpm: m.rpm || 0, x: m.x || null, final: !!m.final });
    rt.tbits = m.bits || 0; // V9 (3.2f): bits do trânsito (2 seta esquerda, 4 seta direita, 8 alerta); o freio vai em `b`
    if (rt.buf.length > 30) rt.buf.shift();
    rt.lastPacket = local;
    // mantém o espelho do estado coerente (sem disparar eventos)
    e.position[0] = m.p[0]; e.position[1] = m.p[1]; e.position[2] = m.p[2];
    if (e.rotation) { e.rotation[0] = m.r[0]; e.rotation[1] = m.r[1]; e.rotation[2] = m.r[2]; }
    if (typeof m.f === 'number') { e.vehicle ||= {}; e.vehicle.fuel = m.f; }
  }

  /** V9 (F7): o servidor recusou o movimento (borda, teto, salto): volta para a posição dele, parado. */
  _onFix(m) {
    if (m.sceneId !== this.app.store.viewSceneId) return;
    const e = this.entity(m.id);
    if (!e) return;
    e.position[0] = m.p[0]; e.position[1] = m.p[1]; e.position[2] = m.p[2];
    if (e.rotation) { e.rotation[0] = m.r[0]; e.rotation[1] = m.r[1]; e.rotation[2] = m.r[2]; }
    const sim = this.rt.get(m.id)?.sim;
    if (sim) { sim.x = m.p[0]; sim.y = m.p[1]; sim.z = m.p[2]; sim.yaw = m.r[1]; sim.vx = 0; sim.vy = 0; sim.vz = 0; }
    this.app.scenes.view(m.id)?.root.position.set(m.p[0], m.p[1], m.p[2]);
  }

  /** V9 (F7): o ambiente de voo do spinner — piso, teto (inclusive telhado escondido) e a borda do mapa. */
  _airEnv(rt, env, sim, meta) {
    if (!env.solidGround) {
      env.solidGround = (x, z, fromY) => this._solidRay(rt, x, z, fromY, -1, fromY + 60);
      env.solidCeil = (x, z, fromY, max) => this._solidRay(rt, x, z, fromY, 1, max);
    }
    this._solids(rt, sim.x, sim.y, sim.z, Math.max(meta.size?.[2] || 5, 5) + Math.abs(sim.speed) * 0.6 + 4);
    const t = this.app.engine.elapsed, scene = this.app.store.scene;
    if (this._boundsScene !== scene || t - this._boundsAt > 2) {
      this._boundsScene = scene; this._boundsAt = t;
      this._bounds = scene ? walkRect(scene, Object.values(scene.entities || {}).filter(x => x.kind === 'terrain')) : null;
    }
    env.bounds = this._bounds;
  }
  /** Lista própria do spinner: como _surfaces, sem filtrar por visibilidade; refeita também quando a altura muda > 3 m. */
  _solids(rt, x, y, z, reach) {
    const t = this.app.engine.elapsed;
    if (rt.solidList && t - rt.solidAt < 0.5 && Math.abs(x - rt.solidX) + Math.abs(z - rt.solidZ) < 4 && Math.abs(y - rt.solidY) < 3) return;
    const sc = this.app.scenes;
    const list = rt.solidList || (rt.solidList = []);
    list.length = 0;
    list.push(sc.ground);
    if (sc.mapPlane?.visible) list.push(sc.mapPlane);
    for (const v of sc.views.values()) {
      const k = v.e?.kind;
      if (!v.content || (k !== 'terrain' && k !== 'model' && k !== 'prop') || v.e.hidden) continue;
      if (v.e.interact?.type === 'destructible' && v.e.interact.state === 'destroyed') continue;
      if (k === 'prop') {
        if (this.ids.has(v.e.id) || v.e.primitive === 'stairs' || v.e.stairs) continue;
        const r = this._propRadius(v);
        const dx = v.root.position.x - x, dz = v.root.position.z - z;
        if (dx * dx + dz * dz > (reach + r) * (reach + r)) continue;
      }
      v.content.userData.airRoot = true;
      list.push(v.content);
    }
    rt.solidAt = t; rt.solidX = x; rt.solidY = y; rt.solidZ = z;
  }
  /** V9 (F7): piso sob (x, z) visto pelo spinner `vid` (conta telhado escondido): a saída em cima de um prédio. */
  airGround(vid, x, z, fromY) {
    const rt = this._rt(vid), p = this.app.scenes.view(vid).root.position;
    this._solids(rt, p.x, p.y, p.z, 8);
    return this._solidRay(rt, x, z, fromY, -1, fromY + 60);
  }
  _solidRay(rt, x, z, fromY, dir, far) {
    const sc = this.app.scenes, rc = this._rc, hits = this._hits;
    rc.ray.origin.set(x, fromY, z); rc.ray.direction.set(0, dir, 0);
    rc.near = 0; rc.far = far;
    hits.length = 0;
    rc.intersectObjects(rt.solidList, true, hits);
    let y = dir > 0 ? Infinity : 0;
    for (let i = 0; i < hits.length; i++) if (hits[i].object === sc.ground || solidObject(hits[i].object)) { y = hits[i].point.y; break; }
    hits.length = 0;
    return y;
  }

  hornKind(e, meta) {
    const V = e.vehicle || {};
    if (V.hornUrl) return { url: V.hornUrl, volume: V.hornVol ?? 1 };
    return V.horn || meta?.horn || 'car';
  }

  _onInteract(m) {
    if (m.sceneId !== this.app.store.viewSceneId) return;
    const e = this.entity(m.entityId);
    if (!isVehicleEntity(e)) return;
    const meta = this.metaOf(e.id);
    const view = this.app.scenes.view(e.id);
    const pos = view ? view.root.position : new THREE.Vector3(...e.position);
    if (m.action === 'horn' && m.result === 'horn') this.audio.horn(e.id, pos, this.hornKind(e, meta), m.value?.on !== false);
    if (m.action === 'damage' && (m.value?.amount > 0 || m.value > 0)) {
      const amount = m.value?.amount ?? m.value;
      const p = m.value?.at && view ? view.root.localToWorld(_v.set(...m.value.at)).toArray() : pos.toArray();
      this.app.vfx.spawn('metal-sparks', { position: p });
      this.app.audio.playOneShot(amount > 12 ? 'rubble' : 'hit', { position: p, volume: Math.min(1, 0.4 + amount / 30) });
    }
    if (m.action === 'engine' && m.result === 'nokey' && m.by === this.app.store.user.id) { this.audio.clip('ignition-fail', pos); }
    if (m.action === 'refuel' && m.by === this.app.store.user.id) this.app.toast('⛽ Abastecido.', 'info');
  }

  // ---------------------------------------------------------------- estado por veículo
  _rt(id) {
    let rt = this.rt.get(id);
    if (!rt) {
      const e = this.entity(id);
      if (!e) return null;
      rt = {
        id, buf: [], sim: null, pulse: {}, doorA: {}, doorOpen: {}, hoodA: 0, trunkA: 0, tipA: 0, spin: 0, speed: 0, steer: 0, rpm: 0, brake: false,
        lastSend: 0, sentStill: true, handle: null, dentsRef: undefined, fx: 0, extra: {}, st: {}, others: [], nOthers: 0,
        segs: [], segList: [], surfList: null, glass: [], meshes: [], cargoDirty: true, engineEvt: null, gear: 1,
        far: null, farOn: false, farKey: '', farHid: [], // V9 (3.2f)
      };
      this.rt.set(id, rt);
    }
    return rt;
  }
  _drop(id) {
    const rt = this.rt.get(id);
    if (!rt) return;
    this._releaseHl(rt);
    this.audio.stop(id);
    disposeCargo(rt);
    this.rt.delete(id);
  }

  /** Conteúdo novo (reconstrução): luzes, vidros, colisores, malhas. */
  /** Pré-compila (uma vez) os materiais que só aparecem durante o jogo: vidro trincado, carga, laser. */
  _warmOnce(force) {
    // V8 (P5): force = chamado pelo aquecedor (refaz por época de qualidade); sem force, uma vez só (1º carro)
    if ((this._warmed && !force) || !this.app.scenes.warmObject) return Promise.resolve();
    this._warmed = true;
    const g = new THREE.Group();
    const box = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    for (const m of [M.glassBroken(), M.burnt(), M.lamp('head1'), cargoWarmMaterial(), engineWarmMaterial(), new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })]) g.add(new THREE.Mesh(box, m));
    g.position.copy(this.app.engine.camera.position);
    return Promise.resolve(this.app.scenes.warmObject(g)).catch(() => { });
  }
  /** V7 (X2-fix): pré-compila (fora da cena, em segundo plano) o modelo de cada tipo de carro logo que a cena
   * carrega — o 1º carro da sessão não compila os programas dos materiais dele no meio do jogo. */
  _warmTemplates() {
    clearTimeout(this._tplT);
    this._tplT = setTimeout(() => this._warmTemplatesNow(), 1500);
  }
  /** V8 (P5): o corpo do aquecimento, sem timer (o aquecedor do progressiveWarm roda a cada carga e a cada troca de qualidade). */
  async _warmTemplatesNow() {
    if (!this.app.scenes.warmObject) return;
    await this._warmOnce(true); // materiais de vidro/carga/motor/laser: refeito por época (warmObject deduplica o que já está pronto)
    for (const id of TEMPLATE_KINDS) {
      try {
        const root = getPrimitive(id)?.build({}, null);
        if (!root) continue;
        root.updateMatrixWorld(true);
        await this.app.scenes.warmObject(root);
      } catch (err) { logLimited('warn', '[veículos] modelo de aquecimento', err); }
    }
    // V9 (F7): spinner — o modelo de longe e as chamas ficam escondidos até o voo: compilar já
    try {
      const root = getPrimitive('veh:spinner')?.build({}, null);
      if (root) { root.traverse(o => { o.visible = true; }); root.updateMatrixWorld(true); await this.app.scenes.warmObject(root); }
    } catch (err) { logLimited('warn', '[veículos] aquecimento do spinner', err); }
    // V9 (3.2f): modelos de longe dos veículos que estão na cena
    const seen = new Set();
    for (const e of Object.values(this.app.store.scene?.entities || {})) {
      if (!isVehicleEntity(e)) continue;
      const key = farKey(e.primitive, e.params);
      if (seen.has(key)) continue;
      seen.add(key);
      await prepareFar(this.app, e.primitive, e.params, true);
    }
  }

  /** V7 (X2-fix): cria UMA vez os spots do pool de faróis (fora do grupo de carros; a cena os registra). */
  _initHeadlightPool() {
    if (this._hl) return;
    const scene = this.app.engine.scene;
    this._hl = { slots: [], cand: [], tick: 0, w: new THREE.Vector3(), t: new THREE.Vector3(), rev: [] };
    for (let i = 0; i < HL_POOL; i++) {
      const l = new THREE.SpotLight(0xfff0d8, 0, 38, 0.62, 0.55, 1.3);
      l.position.set(0, -9999, 0); l.target.position.set(0, -10000, 0);
      l.castShadow = false;
      l.userData.baseIntensity = 0; l.userData.wantsShadow = false; l.userData.reveals = true; l.userData.beamSpread = 0;
      scene.add(l, l.target);
      this._hl.slots.push({ light: l, owner: null });
    }
  }

  /** Solta o farol de um carro (remoção, troca de modelo, descarregar): o spot volta ao pool e as âncoras saem. */
  _releaseHl(rt) {
    const s = rt.hlSlot;
    if (s && s.owner === rt) s.owner = null;
    rt.hlSlot = null; rt.hlOn = false; rt.hlI = 0;
    rt.hlA?.parent?.remove(rt.hlA); rt.hlT?.parent?.remove(rt.hlT);
    rt.hlA = null; rt.hlT = null;
  }

  /** V7 (X2-fix): dá os spots do pool aos carros ligados mais perto da câmera (refeito a cada 6 quadros) e
   * copia para eles a posição do farol de cada um. Os demais carros ligados não têm spot: a visão deles
   * entra por `scenes.vehicleReveals` (névoa), e o brilho do farol fica nas lâmpadas emissivas. */
  _assignHeadlights(cam) {
    this._initHeadlightPool();
    const H = this._hl, sc = this.app.scenes, lights = sc.lights;
    for (const s of H.slots) if (!lights.has(s.light)) sc.ctx.registerLight(s.light); // a cena limpa o registro ao trocar de mapa
    const cp = cam.position;
    if (--H.tick <= 0) {
      H.tick = 6;
      const cand = H.cand; cand.length = 0;
      for (const rt of this.rt.values()) {
        if (!rt.hlA || !rt.hlOn) continue;
        rt.hlA.updateWorldMatrix(true, false);
        rt.hlA.getWorldPosition(H.w);
        rt.hlD2 = H.w.distanceToSquared(cp);
        cand.push(rt);
      }
      cand.sort((a, b) => a.hlD2 - b.hlD2);
      // quem já tem spot continua enquanto estiver entre os mais perto (sem trocar o foco à toa)
      for (const s of H.slots) {
        const o = s.owner;
        if (o && (!o.hlOn || !cand.slice(0, HL_POOL).includes(o))) { o.hlSlot = null; s.owner = null; }
      }
      for (const rt of cand.slice(0, HL_POOL)) {
        if (rt.hlSlot) continue;
        const s = H.slots.find(x => !x.owner);
        if (!s) break;
        s.owner = rt; rt.hlSlot = s;
      }
    }
    for (const s of H.slots) {
      const rt = s.owner, l = s.light;
      if (rt && rt.hlOn && rt.hlA) {
        rt.hlA.updateWorldMatrix(true, false); rt.hlT.updateWorldMatrix(true, false);
        rt.hlA.getWorldPosition(H.w); rt.hlT.getWorldPosition(H.t);
        l.position.copy(H.w); l.target.position.copy(H.t);
        l.intensity = rt.hlI; l.userData.baseIntensity = rt.hlI;
        l.distance = rt.hlRange; l.angle = rt.hlAngle; l.userData.beamSpread = rt.hlSpread;
      } else {
        if (rt) { rt.hlSlot = null; s.owner = null; }
        l.intensity = 0; l.userData.baseIntensity = 0;
      }
      l.updateMatrixWorld(); l.target.updateMatrixWorld();
    }
    // névoa: carros ligados sem spot (a visão de quem tem spot já vem da luz do pool)
    const rev = H.rev; let n = 0;
    for (const rt of this.rt.values()) {
      if (!rt.hlOn || rt.hlSlot || !rt.hlA) continue;
      rt.hlA.updateWorldMatrix(true, false); rt.hlT.updateWorldMatrix(true, false);
      rt.hlA.getWorldPosition(H.w); rt.hlT.getWorldPosition(H.t);
      const it = rev[n] || (rev[n] = { x: 0, z: 0, radius: 3, intensity: 1, dir: null, angle: 0 });
      it.x = H.w.x; it.z = H.w.z; it.radius = Math.max(3, rt.hlRange || 20);
      const dx = H.t.x - H.w.x, dz = H.t.z - H.w.z;
      if (Math.hypot(dx, dz) > 0.2) { it.dir = [dx, dz]; it.angle = (rt.hlAngle || 0.62) * 2 * 1.15; } else it.dir = null;
      n++;
    }
    rev.length = n;
    sc.vehicleReveals = rev;
  }

  _attach(rt, view, h) {
    this._warmOnce();
    this._releaseHl(rt);
    disposeCargo(rt);
    rt.handle = h;
    rt.dentsRef = undefined;
    rt.cargoDirty = true;
    const m = h.meta;
    // perfil do motor (marcha lenta como fração do giro máximo) para o câmbio da física
    const P = ENGINES[m.sound];
    m._eng = { idle: P ? P.idle / P.red : 0.13, gears: m.gears || 5 };
    if (h.parts.rig) h.parts.onStep = r => { const p = r.position; if ((rt.surfT2 = (rt.surfT2 || 0) + 1) % 8 === 1) rt.surf = this.app.scenes.surfaceTypeAt(p.x, p.y, p.z); this.app.audio.playFootstep([p.x, p.y, p.z], { surface: rt.surf || 'dirt', volume: 0.9 }); };
    rt.glass = collectGlass(view.content);
    rt.glassState = undefined;
    rt.closedRep = this._closedRep(view, h);
    rt.paint = []; rt.meshes = [];
    view.content.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh) return;
      rt.meshes.push(o);
      if (o.material?.isMeshPhysicalMaterial && o.material.clearcoat > 0) rt.paint.push({ mesh: o, mat: o.material });
    });
    // V9 (3.2f): modelo novo (params/cor mudaram): o de longe é refeito
    rt.farHid.length = 0; rt.far = null; rt.farOn = false;
    rt.farKey = farKey(view.e.primitive, view.e.params);
    prepareFar(this.app, view.e.primitive, view.e.params);
    if (m.headlight) {
      // V7 (X2-fix): só âncoras (farol e alvo, presos ao carro); o spot é do pool (_assignHeadlights)
      const A = new THREE.Object3D(), T = new THREE.Object3D();
      A.position.set(...m.headlight);
      T.position.set(m.headlight[0], 0, m.headlight[2] + 14);
      view.content.add(A, T);
      rt.hlA = A; rt.hlT = T;
      rt.hlRange = m.lightRange || 38;
      rt.hlAngle = m.lightAngle || 0.62;
      rt.hlSpread = Math.max(0.3, (m.size?.[0] || 1.8) * 0.36); // V5 (1): dois fachos visíveis (farol esq./dir.)
    }
    // colisores: caixas do meta (acompanham o veículo; sem reconstruir os segmentos da cena)
    this._initSegs(rt, view, m);
  }

  /** Portas, capô e tampa fechados juntos numa malha por material (menos draw calls). Vidros ficam fora. */
  _closedRep(view, h) {
    const P = h.parts;
    const list = [...(P.doors || []), P.hood, P.trunk && !P.trunk.getObjectByName('lamp-tail') ? P.trunk : null].filter(Boolean);
    if (list.length < 2) return null;
    view.content.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(view.content.matrixWorld).invert();
    const g = new THREE.Group();
    g.name = 'closed-rep';
    const hide = [];
    for (const p of list) p.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.userData.glass) return;
      hide.push(o);
      const m = new THREE.Mesh(o.geometry.clone(), o.material);
      m.matrixAutoUpdate = false;
      m.matrix.multiplyMatrices(inv, o.matrixWorld);
      m.matrix.decompose(m.position, m.quaternion, m.scale);
      m.matrixAutoUpdate = true;
      m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow;
      g.add(m);
    });
    mergeStatic(g, { minGroup: 1 });
    g.traverse(o => { if (o.isMesh) o.userData.entityId = view.e.id; });
    g.userData.part = true;
    g.visible = false; // o primeiro quadro decide
    view.content.add(g);
    return { g, hide };
  }

  // ---------------------------------------------------------------- colisores dinâmicos
  _initSegs(rt, view, meta) {
    const boxes = meta.boxes || [[0, 0, (meta.size?.[0] || 1.8) / 2, (meta.size?.[2] || 4) / 2, 0.15, meta.size?.[1] || 1.5]];
    rt.segBoxes = boxes;
    rt.segs = boxes.map(b => [0, 1, 2, 3].map(() => ({ a: [0, 0], b: [0, 0], id: view.e.id, bottom: 0, top: 1, move: true, vision: false, light: false, sound: false, vehicle: true })));
    rt.segKey = '';
    rt.segActive = [];
    view.segments = () => rt.segActive;
    rt.segMoved = true;
    this._updateSegs(rt, view, true);
    this.app.scenes._segDirty = true;
  }
  _updateSegs(rt, view, force = false) {
    if (!rt.segBoxes) return;
    const trunkOpen = rt.trunkA > 0.5;
    // V9 (2.3d): montaria morta não é mais parede (antes guardava a caixa do animal em pé)
    const key = (trunkOpen ? 'o' : 'c') + (view.e.collider === 'none' ? 'n' : '') + (mountDead(view.e) ? 'd' : '');
    if (key !== rt.segKey) {
      rt.segKey = key;
      rt.segActive = [];
      if (view.e.collider !== 'none' && !mountDead(view.e)) rt.segBoxes.forEach((b, i) => { if (b[6] === 'closed' && trunkOpen) return; rt.segActive.push(...rt.segs[i]); });
      this.app.scenes._segDirty = true;
      force = true;
    }
    const r = view.root;
    if (!force && !rt.segMoved && rt._sx === r.position.x && rt._sz === r.position.z && rt._sy === r.rotation.y && rt._syy === r.position.y) return;
    rt.segMoved = false;
    rt._sx = r.position.x; rt._sz = r.position.z; rt._sy = r.rotation.y; rt._syy = r.position.y;
    const c = Math.cos(r.rotation.y), s = Math.sin(r.rotation.y), x0 = r.position.x, z0 = r.position.z, y0 = r.position.y;
    rt.segBoxes.forEach((b, i) => {
      const [cx, cz, hx, hz, bot, top] = b;
      const P = [[cx - hx, cz - hz], [cx + hx, cz - hz], [cx + hx, cz + hz], [cx - hx, cz + hz]];
      for (let k = 0; k < 4; k++) {
        const sg = rt.segs[i][k];
        const p = P[k], q = P[(k + 1) % 4];
        sg.a[0] = x0 + p[0] * c + p[1] * s; sg.a[1] = z0 - p[0] * s + p[1] * c;
        sg.b[0] = x0 + q[0] * c + q[1] * s; sg.b[1] = z0 - q[0] * s + q[1] * c;
        sg.bottom = y0 + bot; sg.top = y0 + top;
      }
    });
  }

  // ---------------------------------------------------------------- chão e segmentos próximos (rápido)
  _propRadius(v) {
    let r = this._radius.get(v.content);
    if (r === undefined) {
      const b = new THREE.Box3().setFromObject(v.content);
      r = b.isEmpty() ? 0 : b.getSize(_u).length() / 2 + b.getCenter(_w).sub(v.root.position).setY(0).length();
      this._radius.set(v.content, r);
    }
    return r;
  }
  _surfaces(rt, x, z, reach) {
    const t = this.app.engine.elapsed;
    if (rt.surfList && t - rt.surfAt < 0.5 && Math.abs(x - rt.surfX) + Math.abs(z - rt.surfZ) < 4) return rt.surfList;
    const sc = this.app.scenes;
    const list = rt.surfList || (rt.surfList = []);
    list.length = 0;
    list.push(sc.ground);
    if (sc.mapPlane?.visible) list.push(sc.mapPlane);
    for (const v of sc.views.values()) {
      const k = v.e?.kind;
      if (!v.content || !v.root.visible) continue;
      if (k === 'terrain' || k === 'model') { list.push(v.content); continue; }
      if (k !== 'prop' || this.ids.has(v.e.id)) continue;          // veículos não viram chão uns dos outros
      if (v.e.primitive === 'stairs' || v.e.stairs) continue;
      const r = this._propRadius(v);
      const dx = v.root.position.x - x, dz = v.root.position.z - z;
      if (dx * dx + dz * dz > (reach + r) * (reach + r)) continue;
      list.push(v.content);
    }
    rt.surfAt = t; rt.surfX = x; rt.surfZ = z;
    return list;
  }
  _ground(list, x, z, fromY) {
    const sc = this.app.scenes, rc = this._rc, hits = this._hits;
    rc.ray.origin.set(x, fromY, z); rc.ray.direction.set(0, -1, 0);
    rc.near = 0; rc.far = fromY + 60;
    hits.length = 0;
    rc.intersectObjects(list, true, hits);
    for (let i = 0; i < hits.length; i++) { const h = hits[i]; if (h.object === sc.ground || sc.isVisibleObject(h.object)) { const y = h.point.y; hits.length = 0; return y; } }
    hits.length = 0;
    return 0;
  }
  _segsNear(rt, x, z) {
    const sc = this.app.scenes;
    const all = sc.segments || EMPTY;
    const t = this.app.engine.elapsed;
    if (rt.segSrc === all && t - rt.segAt < 0.5 && Math.abs(x - rt.segX) + Math.abs(z - rt.segZ) < 5) return rt.segList;
    const out = rt.segList; out.length = 0;
    const R = 16;
    for (let i = 0; i < all.length; i++) {
      const s = all[i];
      if (!s.move || s.vehicle) continue;
      const minx = Math.min(s.a[0], s.b[0]) - R, maxx = Math.max(s.a[0], s.b[0]) + R, minz = Math.min(s.a[1], s.b[1]) - R, maxz = Math.max(s.a[1], s.b[1]) + R;
      if (x < minx || x > maxx || z < minz || z > maxz) continue;
      out.push(s);
    }
    rt.segSrc = all; rt.segAt = t; rt.segX = x; rt.segZ = z;
    return out;
  }

  // ---------------------------------------------------------------- quadro
  update(dt, t) {
    if (this._ridersDirty) this._rebuildRiders();
    if (this.app.vision && !this._ranged) this._hookRange(this.app.vision);
    const cam = this.app.engine.camera;
    const mine = this.myDriving();
    const lp = cam.position;
    _lvel.set(0, 0, 0);
    if (mine) { const r = this.rt.get(mine.vehicleId); if (r) { const y = this.app.scenes.view(mine.vehicleId)?.root.rotation.y || 0; _lvel.set(Math.sin(y) * r.speed, 0, Math.cos(y) * r.speed); } }
    this._lvel = _lvel;
    this._lp = lp;
    this._farRiders.length = 0;
    this._assignHeadlights(cam);
    for (const id of this.ids) {
      const view = this.app.scenes.view(id);
      const h = view?.content?.userData.veh;
      if (!h) continue;
      const e = view.e;
      const rt = this._rt(id);
      if (!rt) continue;
      if (rt.handle !== h) this._attach(rt, view, h);
      view.root.rotation.order = 'YXZ';
      if (this.isLocal(id) && !isWrecked(e)) this._simulate(rt, e, view, h, dt, t);
      else {
        rt.sim = null;
        if (rt.buf.length) this._interpolate(rt, e, view);
        else {
          rt.speed *= 0.9;
          const cs = this.chaseSpin?.(e, view) || 0;
          const run = this.engineOn(e, h.meta);
          rt.rpm += ((run ? (h.meta._eng?.idle || 0.13) + Math.min(0.7, cs / ((h.meta.phys?.maxSpeed || 40) * 0.9)) : 0) - rt.rpm) * Math.min(1, dt * 2);
          rt.extra.throttle = cs ? 0.5 : 0;
          if (h.meta.type === 'boat') {
            const w = waterAt(this.app, view.root.position.x, view.root.position.z);
            if (w !== null) { const tt = this.app.engine.elapsed + id.length; view.root.position.y = w - (h.meta.draft || 0.2) + Math.sin(tt * 1.3) * 0.05; view.root.rotation.z = Math.sin(tt * 0.9) * 0.025; view.root.rotation.x = Math.sin(tt * 1.1) * 0.015; }
          }
          if (h.meta.hover && !rt.hoverSet) {
            // montaria flutuante parada (ninguém pilotando): fica no ar
            const p = view.root.position;
            const g = this._ground(this._surfaces(rt, p.x, p.z, 6), p.x, p.z, p.y + 2);
            const w = waterAt(this.app, p.x, p.z);
            p.y = Math.max(g, w ?? -1e9) + h.meta.hover;
            rt.hoverSet = true;
          }
        }
      }
      this._updateSegs(rt, view);
      this._farRestore(rt); // V9 (3.2f): a animação enxerga o modelo de perto como sempre; o de longe entra por cima no fim
      this._animate(rt, e, view, h, dt, t, cam);
      for (const fn of this.listeners) { try { fn(rt, e, view, h, dt, t); } catch (err) { console.warn('[veículos]', err); } }
      this._farUpdate(rt, e, view, h, cam);
    }
    this._placeRiders(t);
    this._placeBoarding();
  }

  /** V9 (F7): quem voa num spinner a mais de 8 m enxerga até 90 m (o raio global do mestre continua mandando). */
  _hookRange(vision) {
    this._ranged = true;
    const prev = vision.rangeHook;
    vision.rangeHook = (tokenId, range) => {
      const base = prev ? prev(tokenId, range) : range;
      const vid = this.entity(tokenId)?.vehicleId;
      if (!vid || this.metaOf(vid)?.type !== 'spinner') return base;
      const rt = this.rt.get(vid);
      return (rt?.sim?.alt ?? rt?.extra.alt ?? 0) > 8 ? Math.max(base, 90) : base;
    };
  }

  // ---------------------------------------------------------------- V9 (3.2f): modelo de longe (vehicles/farRep.js)
  _farRestore(rt) {
    const L = rt.farHid;
    for (let i = 0; i < L.length; i++) L[i].visible = true;
    L.length = 0;
  }
  /** Só com o carro "em repouso": nada aberto, amassado, quebrado, queimando, selecionado nem com token meu dentro. */
  _farCan(rt, e, h) {
    const V = e.vehicle || {};
    if (e.burn || e.wreck || V.wreck || V.doom || V.dents?.length || V.siren || V.signal || V.tip || V.hood || V.trunk) return false;
    if (rt.hoodA || rt.trunkA || rt.tipA > 0.001 || (rt.flashUntil || 0) > now()) return false;
    for (const k in V.glass) if (V.glass[k]) return false;
    for (const k in V.open) if (V.open[k]) return false;
    for (const k in rt.doorA) if (rt.doorA[k] > 0) return false;
    if (rt.cargo && !rt.cargo.trunk && rt.cargo.group.visible && rt.cargo.group.children.length) return false;
    if (this.app.interaction.selected?.has(e.id) || this.myDriving()?.vehicleId === e.id) return false;
    if (this.boarding.size) for (const b of this.boarding.values()) if (b.vid === e.id) return false;
    const uid = this.app.store.user?.id;
    for (const t of this.ridersOf(e.id)) if (t.ownerIds?.includes(uid) || h.meta.seats[t.seat ?? 0]?.cargoSeat) return false;
    return true;
  }
  _farUpdate(rt, e, view, h, cam) {
    if (h.parts.far) { this._ownFar(rt, e, view, h, cam); return; } // V9 (F7)
    const tpl = farReady(rt.farKey);
    const lim = rt.farOn ? FAR_OUT : FAR_IN;
    const want = !!tpl && cam.position.distanceToSquared(view.root.position) > lim * lim && this._farCan(rt, e, h);
    if (want) {
      if (!rt.far) { rt.far = farInstance(tpl, e.id); view.content.add(rt.far.g); rt.far.g.updateMatrixWorld(true); }
      farLamps(rt.far, !!e.vehicle?.lights && h.meta.lights !== false);
      const kids = view.content.children;
      for (let i = 0; i < kids.length; i++) { const c = kids[i]; if (c !== rt.far.g && c.visible) { c.visible = false; rt.farHid.push(c); } }
    }
    if (rt.far) rt.far.g.visible = want;
    rt.farOn = want;
  }

  /** V9 (F7): veículo com a própria malha de longe (parts.far, uma só): mesmas regras e distâncias do modelo de longe. */
  _ownFar(rt, e, view, h, cam) {
    const far = h.parts.far, lim = rt.farOn ? FAR_OUT : FAR_IN;
    const want = cam.position.distanceToSquared(view.root.position) > lim * lim && this._farCan(rt, e, h);
    if (want) {
      const kids = view.content.children;
      for (let i = 0; i < kids.length; i++) { const c = kids[i]; if (c !== far && c.visible) { c.visible = false; rt.farHid.push(c); } }
    }
    far.visible = want;
    rt.farOn = want;
  }

  _inputFor(e, meta) {
    const k = this.app.keys;
    const me = this.myDriving();
    const inp = this._inp || (this._inp = {});
    // motorista morto ou caído de bêbado não dirige (V5, 80/81 — o servidor também ignora o veh.sync dele)
    const out = this.app.scenes.isDead?.(me) || ((me?.drunk || 0) >= 0.95 && !this.app.store.isGM);
    if (!me || me.vehicleId !== e.id || (me.seat ?? 0) !== 0 || this.boarding.has(me.id) || out) { for (const key in inp) inp[key] = false; return inp; }
    inp.fwd = k.isDown('move.forward'); inp.back = k.isDown('move.back');
    inp.left = k.isDown('move.left'); inp.right = k.isDown('move.right');
    inp.brake = k.isDown('veh.handbrake'); inp.boost = k.isDown('move.run');
    inp.up = k.isDown('veh.up');
    inp.down = meta.hover ? k.isDown('move.crouch') : k.isDown('veh.down');
    // toque rápido em Espaço também conta (pulo/ollie): fila de 0,3 s
    inp.jump = k.isDown('veh.handbrake') || performance.now() - (this.jumpQ || 0) < 300;
    return inp;
  }

  /** V7 (X2): malha do motor sob o capô (show = capô aberto e câmera perto). Troca a geometria quando as peças mudam. */
  _engineBay(rt, view, meta, e, show, parts0 = null) {
    // V8 (E): peças do corpo que escondem o motor (moto: motor V2 de série; lancha: motor de popa) somem com a visão
    for (const k of meta.engineBay.hide || []) { const o = parts0?.[k]; if (o && o.visible === show) o.visible = !show; }
    if (!show) { if (rt.engMesh) rt.engMesh.visible = false; return; }
    const parts = partsOf(e), bay = meta.engineBay;
    if (!parts || !bay || !view.content) return;
    if (!rt.engMesh) {
      rt.engMesh = new THREE.Mesh(engineGeometry(bay, bay.engine, parts), engineMaterial());
      rt.engMesh.castShadow = false; rt.engMesh.receiveShadow = false; rt.engMesh.name = 'engineBay';
      view.content.add(rt.engMesh);
      rt.engKey = e.vehicle?.parts;
    } else if (rt.engKey !== e.vehicle?.parts) {
      rt.engKey = e.vehicle?.parts;
      rt.engMesh.geometry = engineGeometry(bay, bay.engine, parts);
    }
    // V8 (w2E2): lancha: o motor de inspeção gira com o leme (mesmo ângulo do motor de popa de série, pivô no espelho)
    if (bay.hide?.includes('outboard') && parts0?.outboard) {
      const th = parts0.outboard.rotation.y, p = parts0.outboard.position, c = Math.cos(th), s = Math.sin(th);
      rt.engMesh.rotation.set(0, th, 0);
      rt.engMesh.position.set(-p.z * s, 0, p.z - p.z * c); // t = p - R·p (rotação em torno de p, eixo Y)
    }
    rt.engMesh.visible = true;
  }

  /** V7 (X2): efeitos das peças sobre a física. Cache por lista de peças e ajustes (troca de referência = recalcula). */
  _partsFx(rt, e, meta) {
    const key = e.vehicle?.parts, ckey = e.vehicle?.partsCfg;
    if (rt.pfxKey === key && rt.pfxCfg === ckey && rt.pfxMeta === meta) return rt.pfx;
    rt.pfxKey = key; rt.pfxCfg = ckey; rt.pfxMeta = meta;
    const parts = partsOf(e);
    if (!parts) { rt.pfx = null; rt.metaEff = meta; rt.metaHot = meta; return null; }
    const f = partsEffects(parts, partsCfgOf(e));
    const P = meta.phys || {};
    const mk = hot => ({ ...meta, phys: { ...P, maxSpeed: (P.maxSpeed ?? 40) * f.top, accel: (P.accel ?? 6) * f.accel * (hot ? 0.4 : 1), brake: (P.brake ?? 8) * f.brake, grip: (P.grip ?? 7) * f.grip } });
    rt.pfx = f; rt.metaEff = mk(false); rt.metaHot = mk(true);
    return f;
  }

  _simulate(rt, e, view, h, dt, t) {
    const meta = h.meta;
    if (!rt.sim) { rt.sim = newSim(e); rt.buf.length = 0; }
    const sim = rt.sim;
    const inp = this._inputFor(e, meta);
    // ambiente (objeto reaproveitado)
    const env = rt.env || (rt.env = {
      ground: (x, z, fromY) => this._ground(rt.gList, x, z, fromY),
      water: (x, z) => waterAt(this.app, x, z),
      wind: (x, z) => windAt(this.app, x, z),
    });
    rt.gList = this._surfaces(rt, sim.x, sim.z, Math.max(meta.size?.[2] || 4, 4) + Math.abs(sim.speed) * 0.6 + 4);
    const V = e.vehicle || {};
    env.fuel = meta.fuel ? (V.fuel ?? null) : null;
    env.wreck = !!V.wreck || !!V.doom; // V8 (2.3c): prestes a explodir = sem motor
    env.engine = !meta.sound || !ENGINES[meta.sound] ? true : this.engineOn(e, meta);
    if (rt.flooded) env.engine = false; // V8 (C3): alagado (água > ~1 m): motor morto (water/vehicles.js)
    // V7 (X2): peças do motor (potência, freio, aderência, bateria, superaquecimento, consumo)
    const pfx = this._partsFx(rt, e, meta);
    let mEff = meta;
    if (pfx) {
      if (pfx.noStart) env.engine = false; // bateria morta: não pega
      const load = (sim.rpm || 0) * (0.35 + 0.65 * (sim.throttle || 0));
      rt.heat = Math.max(0, Math.min(2, (rt.heat || 0) + dt * (0.1 * load * pfx.heat) - dt * 0.25));
      if (!rt.hot && rt.heat > 1) { rt.hot = true; this.app.toast('🌡️ Motor superaquecendo: a potência caiu. Deixe esfriar.', 'error'); }
      else if (rt.hot && rt.heat < 0.6) rt.hot = false;
      mEff = rt.hot ? rt.metaHot : rt.metaEff;
    }
    env.starting = (rt.startUntil || 0) > now();
    env.t = this.app.engine.elapsed;
    if (meta.type === 'spinner') this._airEnv(rt, env, sim, meta); // V9 (F7)
    const drv = this.driverOf(e.id);
    env.skill = skillOf(this.app, drv, meta).c;
    const sub = dt > 0.034 ? 2 : 1;
    let res = null;
    const x0 = sim.x, z0 = sim.z; // V8 (2.3a): posição antes do passo (anti-atravessar: a colisão anda em passos curtos)
    for (let i = 0; i < sub; i++) res = step(sim, inp, mEff, env, dt / sub) || res;
    this.app.water?.vehStep?.(rt, e, view, meta, sim, dt); // V8 (C3): carro na água afunda até o leito e o motor morre
    // V9 (F7): o spinner para na borda do mapa (aviso no máximo a cada 3 s)
    if (sim.edge && this.app.engine.elapsed - (this._edgeT ?? -9) > 3) { this._edgeT = this.app.engine.elapsed; this.app.toast('🛸 Limite do mapa', 'info'); }
    // colisões (paredes próximas, outros veículos, tokens a pé)
    if (meta.type !== 'plane' || !sim.air) {
      const others = rt.others;
      let n = 0;
      const put = (x, z, r, id, veh, token, soft) => { const o = others[n] || (others[n] = {}); o.x = x; o.z = z; o.r = r; o.id = id; o.veh = veh; o.token = token; o.soft = soft; o.ghost = !!token; n++; }; // V8 (2.3b): token a pé é "fantasma": o carro atropela (detecta) e segue, não quica
      for (const oid of this.ids) {
        if (oid === e.id) continue;
        const ov = this.app.scenes.view(oid); const om = ov?.content?.userData.veh?.meta;
        if (!om) continue;
        // V9 (F7): quando um dos dois voa (spinner), só conta se as caixas se tocam na altura
        if (meta.type === 'spinner' || om.type === 'spinner') {
          const hA = meta.size?.[1] || 1.5, hB = om.size?.[1] || 1.5;
          if (Math.abs(ov.root.position.y + hB / 2 - (sim.y + hA / 2)) > (hA + hB) / 2 + 0.2) continue;
        } else if (Math.abs(ov.root.position.y - sim.y) > 3) continue;
        const dx = ov.root.position.x - sim.x, dz = ov.root.position.z - sim.z;
        if (dx * dx + dz * dz > 400) continue;
        const s = Math.sin(ov.root.rotation.y), c = Math.cos(ov.root.rotation.y);
        for (const [lx, lz, r] of (om._circles ||= hullCircles(om))) put(ov.root.position.x + lx * c + lz * s, ov.root.position.z - lx * s + lz * c, r, oid, true, false, false);
      }
      // V9 (F7): vagões do metrô na altura do spinner são obstáculo
      if (meta.type === 'spinner') { const cars = this.app.metro?.carsNear?.(sim.x, sim.z, sim.y, meta.size?.[1]); if (cars) for (let i = 0; i < cars.length; i++) put(cars[i][0], cars[i][1], cars[i][2], 'metro', false, false, false); }
      // V7 (item 26): carros do tráfego do cyberpunk (só desenho, sem entidade): obstáculo sólido, sem dano aos dois lados
      this.app.trafficCyber?.forNear?.(sim.x, sim.z, 25, (x, z, id) => put(x, z, 1.25, id, false, false, false));
      for (const tv of this.app.scenes.tokens()) {
        if (tv.e?.kind !== 'token' || tv.e.vehicleId || !tv.root.visible || this.boarding.has(tv.e.id)) continue;
        const dx = tv.displayPos.x - sim.x, dz = tv.displayPos.z - sim.z;
        if (dx * dx + dz * dz > 100 || Math.abs(tv.displayPos.y - sim.y) > 2) continue;
        // V8 (2.2c): cadáver não é obstáculo — o carro passa por cima (lombada visual em _corpseBump)
        if (this._isCorpse(tv.e)) continue;
        if (this.app.platformOf?.(tv.e.id) === e.id) continue; // V8 (2.3d): em cima do próprio veículo não é pedestre
        put(tv.displayPos.x, tv.displayPos.z, 0.3, tv.e.id, false, true, true);
      }
      rt.nOthers = n;
      const skip = this._skip || (this._skip = id => this.ids.has(id));
      // V8 (2.3a): o deslocamento do quadro (até 40 m/s) é refeito em passos de no máx. 0,25 m, com colisão em cada um;
      // no 1º choque o resto do passo é descartado (a resposta da colisão já ajustou a velocidade). Impede atravessar parede fina.
      const ddx = sim.x - x0, ddz = sim.z - z0, dd = Math.hypot(ddx, ddz);
      const yMin = sim.y + 0.25 - (meta.hover || 0), yMax = sim.y + (meta.size?.[1] || 1.5);
      const segs = this._segsNear(rt, sim.x, sim.z);
      let hit = null;
      if (dd > 0.25) {
        const N = Math.min(24, Math.ceil(dd / 0.25));
        sim.x = x0; sim.z = z0;
        for (let i = 1; i <= N; i++) {
          sim.x = x0 + ddx * i / N; sim.z = z0 + ddz * i / N;
          const h1 = collide(sim, meta, segs, skip, others, yMin, yMax, n);
          if (h1) { if (!hit || h1.impact > hit.impact || hit.other?.ghost) hit = h1; if (!h1.other?.ghost) break; } // fantasma (atropelo) não interrompe o passo
        }
      } else hit = collide(sim, meta, segs, skip, others, yMin, yMax, n);
      if (hit && (!res || hit.impact > (res.impact || 0))) res = hit;
    }
    if (res && res.impact > 3.5 && !rt.hitCd) this._impact(rt, e, view, meta, res);
    rt.hitCd = Math.max(0, (rt.hitCd || 0) - dt);
    // aplica pose
    view.root.position.set(sim.x, sim.y, sim.z);
    view.root.rotation.set(sim.pitch, sim.yaw, sim.roll, 'YXZ');
    rt.speed = sim.speed; rt.steer = sim.steer; rt.rpm = sim.rpm; rt.gear = sim.gear;
    rt.brake = !!(inp.back && sim.speed > 0.5) || !!inp.brake;
    rt.reverse = sim.speed < -0.3 && !!inp.back;
    const x = rt.extra;
    x.sails = sim.sails; x.alt = sim.alt; x.air = sim.air; x.slip = sim.slip; x.windRel = sim.windRel; x.aground = sim.aground;
    x.throttle = sim.throttle; x.gear = sim.gear; x.donut = sim.donut ? 1 : 0; x.wheelie = Math.round(sim.wheelie * 100) / 100; x.lift = sim.lift; x.pitchIn = sim.pitchIn || 0;
    if (meta.type === 'spinner') x.tilt = Math.round(sim.tilt * 100) / 100; // V9 (F7): inclinação dos dutos
    if (sim.shifted) { sim.shifted = false; if (meta.truck) this.audio.clip('gear', view.root.position, { volume: 0.5 }); }
    if (sim.jumped) { sim.jumped = false; this.jumpQ = 0; if (meta.type === 'board') this.audio.clip('clack', view.root.position, { volume: 0.6 }); }
    if (sim.landed) { sim.landed = false; if (meta.type === 'board') this.audio.clip('clack', view.root.position, { volume: 0.9 }); }
    e.position[0] = sim.x; e.position[1] = sim.y; e.position[2] = sim.z;
    e.rotation ||= [0, 0, 0];
    e.rotation[0] = sim.pitch; e.rotation[1] = sim.yaw; e.rotation[2] = sim.roll;
    // combustível
    if (typeof e.vehicle?.fuel === 'number' && meta.fuel && env.engine) {
      const use = (0.002 + 0.05 * (sim.throttle || 0) * (0.4 + 0.6 * Math.min(1, sim.rpm))) * (this.app.vehicles?.fuelRate ?? 1) * (rt.pfx?.consume ?? 1) * dt * (meta.fuel / 55);
      const before = e.vehicle.fuel;
      e.vehicle.fuel = Math.max(0, before - use);
      if (before > 0 && e.vehicle.fuel === 0) { this.app.toast('⛽ Acabou o combustível!', 'error'); rt.engineEvt = 'stop'; }
    }
    // envio (~12 Hz enquanto se move; um final ao parar)
    const tms = performance.now();
    const moving = Math.abs(sim.speed) > 0.05 || Math.abs(sim.vy) > 0.05 || (meta.type === 'heli' && sim.alt > 0.2) || (meta.type === 'spinner' && sim.alt > 0.05) || meta.type === 'boat' || !!meta.hover;
    if (moving) {
      rt.stillT = 0;
      if (tms - rt.lastSend > SYNC_MS) this._send(rt, e, false);
    } else {
      rt.stillT = (rt.stillT || 0) + dt;
      if (rt.stillT > 0.5 && !rt.sentStill) this._send(rt, e, true);
      else if (tms - rt.lastSend > 2000) this._send(rt, e, false);
    }
    if (moving) rt.sentStill = false;
  }

  _send(rt, e, final) {
    const sim = rt.sim;
    rt.lastSend = performance.now();
    rt.sentStill = final;
    const r3 = n => Math.round(n * 1000) / 1000;
    const msg = {
      sceneId: this.app.store.viewSceneId, id: e.id, ts: Math.round(performance.now()),
      p: [r3(sim.x), r3(sim.y), r3(sim.z)], r: [r3(sim.pitch), r3(sim.yaw), r3(sim.roll)],
      s: r3(sim.speed), st: r3(sim.steer), rpm: r3(sim.rpm), b: rt.brake ? 1 : 0,
      x: { sails: sim.sails, alt: sim.alt, slip: Math.round((sim.slip || 0) * 10) / 10, throttle: sim.throttle, rev: rt.reverse ? 1 : 0, gear: sim.gear, donut: sim.donut ? 1 : 0, wheelie: rt.extra.wheelie, lift: Math.round((sim.lift || 0) * 100) / 100, pitchIn: sim.pitchIn || 0, air: sim.air ? 1 : 0, ...(sim.sp ? { tilt: rt.extra.tilt } : {}) },
    };
    if (typeof e.vehicle?.fuel === 'number') msg.f = Math.round(e.vehicle.fuel * 100) / 100;
    if (final || (rt.ridersT = (rt.ridersT || 0) + 1) % 6 === 0) {
      const riders = {};
      for (const tok of this.ridersOf(e.id)) { const tv = this.app.scenes.view(tok.id); if (tv) riders[tok.id] = [r3(tv.displayPos.x), r3(tv.displayPos.y), r3(tv.displayPos.z)]; }
      msg.riders = riders;
    }
    if (final) msg.final = 1;
    this.app.socket.send('veh.sync', msg);
  }

  _impact(rt, e, view, meta, res) {
    rt.hitCd = 0.45;
    const runover = !!res.other?.token; // V8 (2.3b): atropelar quase não machuca o carro (25%) e só tira um pouco de velocidade
    const amount = Math.round((res.impact - 3.5) * 4 * (meta.dmgScale ?? 1) * (runover ? 0.25 : 1));
    if (runover && rt.sim) { rt.sim.vx *= 0.94; rt.sim.vz *= 0.94; }
    const driving = !!this.myDriving() && this.myDriving().vehicleId === e.id;
    let at = null;
    if (res.point) { _v.set(res.point[0], view.root.position.y + 0.6, res.point[1]); view.root.worldToLocal(_v); at = [_v.x, _v.y, _v.z].map(n => Math.round(n * 100) / 100); }
    this.app.cameras.shake?.(Math.min(0.35, res.impact * 0.02), 0.35);
    this._shake = { a: Math.min(0.3, res.impact * 0.015), t: 0.35 };
    if (amount > 0) this.app.store.interact(e.id, 'damage', { amount, at, by: 'colisão' }).catch(() => { });
    // batida forte trinca/estilhaça o vidro do lado da batida
    if (res.impact > 9 && at && rt.glass.length) {
      const i = glassTowards(rt.glass, view, at);
      if (i >= 0) this.app.store.interact(e.id, 'glass', { i, level: res.impact > 15 ? 2 : 1 }).catch(() => { });
    }
    const other = res.other;
    if (other?.veh && amount > 0) this.app.store.interact(other.id, 'damage', { amount: Math.round(amount * 0.8), by: 'colisão' }).catch(() => { });
    // V8 (2.3b): atropelamento — quem dirige (ou o mestre) pede ao servidor, que confere a velocidade do veh.sync, aplica o dano
    // (funciona sem mestre online) e arremessa a vítima com ragdoll (multiplicador do mestre em settings.vehicles.throwMul)
    if (other?.token && res.impact > 3 && this.app.vehicles?.runOverDamage !== false && (driving || this.app.store.isGM)) {
      this.app.socket.request('veh.runover', { sceneId: this.app.store.viewSceneId, vehId: e.id, tokenId: other.id, impact: Math.round(res.impact * 100) / 100 }).catch(() => { });
    }
    // V8 (2.3a): a estrutura/objeto atingido também sofre dano (proporcional ao impacto); parede leva no máx. ~1/3 do PV por batida
    // (um choque só não derruba o prédio nem deixa o carro atravessar); poste/cerca que zera PV tomba (server/mods/destruction.js)
    if (!other && res.id && driving && res.impact > 4) this._structDamage(res);
  }

  /** V8 (2.3a): dano à estrutura atingida (res.id) — parede, porta, janela ou objeto. */
  _structDamage(res) {
    const st = this.app.store, s = st.entity(res.id);
    if (!s || this.ids.has(s.id)) return;
    const dmg = Math.round((res.impact - 3.5) * 5);
    if (dmg <= 0) return;
    const dir = [-res.nx, -res.nz]; // do carro para o obstáculo
    if (s.kind === 'wall') {
      const max = s.maxHp || { wood: 30, planks: 30, parquet: 30, plaster: 25, wallpaper: 25, tiles: 35, brick: 60, stone: 90, rock: 120, marble: 80, concrete: 100, metal: 120, 'rusty-metal': 90 }[s.material || 'plaster'] || 40;
      st.interact(s.id, 'damage', Math.max(1, Math.min(dmg, Math.round(max * 0.34)))).catch(() => { });
    } else if (s.kind === 'door' || s.kind === 'window' || s.kind === 'prop') {
      st.interact(s.id, 'damage', { amount: dmg, type: 'impacto', by: 'veículo', dir }).catch(() => { });
    }
  }

  /** V8 (2.3b): multiplicador de arremesso da mesa (0–5; padrão 1). */
  throwMul() { const v = Number(this.app.store.state?.settings?.vehicles?.throwMul); return Number.isFinite(v) ? Math.max(0, Math.min(5, v)) : 1; }

  /** V8 (2.2c): token morto (inclui "cadáver" de horror sem ficha, pose 'dead'). */
  _isCorpse(e) { return !!e && (e.pose === 'dead' || e.dead === true || this.app.scenes.isDead(e)); }

  /** V8 (2.2c): cadáveres da cena (lista refeita 2×/s; sem alocação por quadro). */
  _corpseList() {
    const t = this.app.engine.elapsed;
    if (t - (this._cpT ?? -9) < 0.5 && this._cpScene === this.app.store.viewSceneId) return this._cps;
    this._cpT = t; this._cpScene = this.app.store.viewSceneId;
    const out = this._cps || (this._cps = []);
    out.length = 0;
    for (const tv of this.app.scenes.tokens()) {
      const e = tv.e;
      if (e?.kind !== 'token' || e.vehicleId || e.mountId || !tv.root.visible || !this._isCorpse(e)) continue;
      out.push({ id: e.id, x: tv.displayPos.x, y: tv.displayPos.y, z: tv.displayPos.z });
    }
    return out;
  }

  /**
   * V8 (2.2c): "lombada" — a roda que passa sobre um cadáver sobe um pouquinho (suspensão) e a carroceria dá um solavanco curto
   * (pitch + altura). Só visual (não toca em sim/posição do veículo, sem dano nem _impact); roda em todos os clientes
   * (motorista e quem vê) com a mesma conta, então não precisa de sincronia.
   */
  _corpseBump(rt, view, h, dt) {
    const ws = h.parts.wheels, meta = h.meta;
    if (!ws || meta.type === 'mount' || meta.type === 'board' || meta.type === 'boat' || meta.type === 'plane' || meta.type === 'heli') return;
    const cps = this._corpseList();
    const sp = Math.abs(rt.speed);
    const b = rt.bump || (rt.bump = ws.list.map(() => ({ t: 0, cd: 0 })));
    if (!rt._bumpOn && (!cps.length || sp < 0.8)) return;
    const P = view.root.position, yaw = view.root.rotation.y, sn = Math.sin(yaw), cs = Math.cos(yaw);
    let pitch = 0, lift = 0, any = false;
    for (let i = 0; i < ws.list.length; i++) {
      const wh = ws.list[i], bi = b[i];
      if (bi.cd > 0) bi.cd -= dt;
      if (bi.t > 0) bi.t -= dt;
      if (sp >= 0.8 && bi.cd <= 0 && cps.length) {
        // o corpo passa por baixo da carroceria: vale se está no eixo desta roda (ao longo do carro) e entre/ao lado das rodas
        for (let k = 0; k < cps.length; k++) {
          const c = cps[k], rx = c.x - P.x, rz = c.z - P.z;
          if (rx * rx + rz * rz > 36 || Math.abs(P.y - c.y) > 1.6) continue;
          const lx = rx * cs - rz * sn, lz = rx * sn + rz * cs;
          if (Math.abs(lz - wh.z) > 0.55 || Math.abs(lx - wh.x) > Math.abs(wh.x) + 0.45) continue;
          bi.t = 0.34; bi.cd = 0.75;
          if (this.app.engine.camera.position.distanceToSquared(P) < 3600) this.app.audio.playOneShot('hit', { position: [c.x, c.y + 0.2, c.z], volume: 0.35, rate: 0.55 });
          break;
        }
      }
      const s = bi.t > 0 ? Math.sin(Math.PI * (1 - bi.t / 0.34)) : 0;
      const want = 0.13 * s;
      if (ws.susp[i] !== want) { ws.susp[i] = want; any = true; }
      if (s > 0) { pitch += (wh.z >= 0 ? -1 : 1) * s * 0.045; lift += s * 0.045; }
    }
    if (any) updateWheels(ws);
    rt._bumpOn = lift > 0 || any;
    if (lift > 0) { view.root.position.y += lift; view.root.rotation.x += pitch; }
  }

  /** Tiro/impacto perto de um vidro do veículo → quebra (chamado por quem atirou). */
  hitGlass(id, worldPoint, strong = false) {
    const rt = this.rt.get(id);
    if (!rt?.glass?.length) return false;
    const i = nearestGlass(rt.glass, worldPoint, 0.45);
    if (i < 0) return false;
    const cur = rt.glass[i].level;
    this.app.store.interact(id, 'glass', { i, level: strong ? 2 : Math.min(2, cur + 1) }).catch(() => { });
    return true;
  }

  _interpolate(rt, e, view) {
    const buf = rt.buf;
    const rtime = now() - DELAY;
    while (buf.length > 2 && buf[1].t <= rtime) buf.shift();
    const a = buf[0], b = buf[1];
    const P = view.root.position;
    let s, st;
    if (!b || rtime <= a.t) {
      if (b || rtime <= a.t) { P.set(a.p[0], a.p[1], a.p[2]); view.root.rotation.set(a.r[0], a.r[1], a.r[2], 'YXZ'); s = a.s; st = a.st; }
      else {
        // extrapola um pouco com a velocidade
        const prev = rt.lastA || a;
        const dtp = Math.max(1e-3, a.t - prev.t);
        const ex = Math.min(0.3, rtime - a.t) * (a.final ? 0 : 1);
        P.set(a.p[0] + (a.p[0] - prev.p[0]) / dtp * ex, a.p[1], a.p[2] + (a.p[2] - prev.p[2]) / dtp * ex);
        view.root.rotation.set(a.r[0], a.r[1], a.r[2], 'YXZ');
        s = a.final ? 0 : a.s; st = a.st;
        if (now() - (rt.lastPacket || 0) > 3) { rt.buf.length = 0; s = 0; }
      }
    } else {
      const k = Math.min(1, (rtime - a.t) / Math.max(1e-3, b.t - a.t));
      P.set(a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k, a.p[2] + (b.p[2] - a.p[2]) * k);
      view.root.rotation.set(angLerp(a.r[0], b.r[0], k), angLerp(a.r[1], b.r[1], k), angLerp(a.r[2], b.r[2], k), 'YXZ');
      s = a.s + (b.s - a.s) * k; st = a.st + (b.st - a.st) * k;
      rt.lastA = a;
    }
    rt.speed = s; rt.steer = st;
    const last = buf[buf.length - 1];
    if (!last) return;
    rt.brake = !!last.b; rt.rpm = last.rpm ?? rt.rpm;
    if (last.x) { Object.assign(rt.extra, last.x); rt.reverse = !!last.x.rev; rt.gear = last.x.gear ?? rt.gear; rt.extra.air = !!last.x.air; }
  }

  // ---------------------------------------------------------------- animação das peças
  _animate(rt, e, view, h, dt, t, cam) {
    const parts = h.parts, meta = h.meta;
    const wreck = isWrecked(e);
    const V = e.vehicle || {};
    const dist = cam.position.distanceTo(view.root.position);
    const near = dist < 45;
    const tn = now();
    if (parts.interior) parts.interior.visible = near;
    const chase = this.chaseSpin?.(e, view) || 0;
    if (!wreck && dist < 80) this._corpseBump(rt, view, h, dt); // V8 (2.2c)
    // rodas
    if (parts.wheels) {
      const ws = parts.wheels;
      const moving = Math.abs(rt.speed) > 0.01 || Math.abs(ws.steer - rt.steer * 0.5) > 0.002 || chase;
      if (moving && dist < 120) {
        const r = ws.list[0].r || 0.33;
        ws.spin = (ws.spin + (rt.speed + chase + (rt.extra.donut ? 6 : 0)) / r * dt) % (Math.PI * 200);
        ws.steer = rt.steer * 0.5;
        const flat = wreck ? -0.06 : 0;
        if (ws._flat !== flat) { ws.susp = ws.list.map(() => flat); ws._flat = flat; }
        updateWheels(ws);
      } else if (wreck && ws._flat !== -0.06) { ws.susp = ws.list.map(() => -0.06); ws._flat = -0.06; updateWheels(ws); }
    }
    if (parts.steer && (parts.steerAxis || 'z') === 'z') parts.steer.rotation.z = -rt.steer * 2.2;
    // portas / capô / porta-malas / caçamba basculante
    const open = V.open || {};
    (parts.doors || []).forEach((d, i) => {
      const pl = rt.pulse[i];
      const pulse = pl && tn - pl.t < pl.d;
      const target = (open[i] || pulse) && !V.wreck ? 1 : 0;
      const cur = rt.doorA[i] || 0;
      if (Math.abs(cur - target) < 0.001 && d._a === cur) return;
      if (target && !rt.doorOpen[i] && cur < 0.05 && near) { rt.doorOpen[i] = true; this.audio.clip('door-open', d.getWorldPosition(_w), { volume: 0.9 }); }
      const a = cur + (target - cur) * Math.min(1, dt * (target ? 5 : 6));
      rt.doorA[i] = Math.abs(a - target) < 0.002 ? target : a;
      if (!target && rt.doorOpen[i] && rt.doorA[i] < 0.06) { rt.doorOpen[i] = false; if (near) this.audio.clip('door-close', d.getWorldPosition(_w), { volume: 1 }); rt.doorA[i] = 0; }
      d._a = rt.doorA[i];
      const s = d.userData.side || 1;
      const A = rt.doorA[i];
      if (d.userData.slide) { d.position.z = (d.userData.z0 ??= d.position.z) - A * (d.userData.slideLen || 0.9); d.position.x = (d.userData.x0 ??= d.position.x) + s * 0.08 * Math.min(1, A * 4); }
      else if (d.userData.axis === 'x') d.rotation.x = A * (d.userData.angle || 1.2) * (d.userData.dir || 1);
      else d.rotation.y = -s * A * (d.userData.angle || 1.15);
    });
    // V8 (E): capô 'hideOnly' (avião, caminhão): a tampa não gira, some ao abrir (o motor aparece no lugar)
    const hideOnly = !!meta.engineBay?.hideOnly;
    if (hideOnly) { rt.hoodA = V.hood ? 1 : 0; if (parts.hood) parts.hood.visible = !V.hood; }
    else if (parts.hood) { rt.hoodA += ((V.hood ? 1 : 0) - rt.hoodA) * Math.min(1, dt * 4); if (rt.hoodA < 0.002 && !V.hood) rt.hoodA = 0; parts.hood.rotation.x = -rt.hoodA * 0.95; }
    if (parts.trunk) {
      const want = V.trunk ? 1 : 0;
      if (want && rt.trunkA < 0.02 && !rt.trunkSnd && near) { rt.trunkSnd = true; this.audio.clip('door-open', parts.trunk.getWorldPosition(_w), { volume: 0.8 }); }
      rt.trunkA += (want - rt.trunkA) * Math.min(1, dt * 4);
      if (rt.trunkA < 0.01 && !V.trunk) { if (rt.trunkA > 0 && rt.trunkSnd && near) this.audio.clip('trunk', parts.trunk.getWorldPosition(_w)); rt.trunkA = 0; rt.trunkSnd = false; }
      if (parts.trunkAnim) parts.trunkAnim(rt.trunkA);
      else { const ax = parts.trunkAxis || 1; parts.trunk.rotation.x = rt.trunkA * (ax < 0 ? 1.55 : 1.15) * ax; }
    }
    // V7 (41): a carga do porta-malas só se vê com a tampa aberta
    if (rt.cargo?.trunk) { const vis = rt.trunkA > 0.2; if (rt.cargo.group.visible !== vis) rt.cargo.group.visible = vis; }
    if (parts.tip) { const want = V.tip ? 1 : 0; if (Math.abs(rt.tipA - want) > 0.001) { rt.tipA += Math.sign(want - rt.tipA) * Math.min(Math.abs(want - rt.tipA), dt * 0.35); parts.tip(rt.tipA); } }
    if (rt.closedRep) {
      const closed = !rt.hoodA && !rt.trunkA && (parts.doors || []).every((_, i) => !(rt.doorA[i] > 0));
      if (rt.closedRep.g.visible !== closed) { rt.closedRep.g.visible = closed; for (const m of rt.closedRep.hide) m.visible = !closed; }
    }
    // luzes (com falhas de interferência/terror)
    const L = parts.lamps || {};
    const on = !!V.lights && !wreck && meta.lights !== false;
    const blink = (t * 1.6) % 1 < 0.5;
    const flash = (rt.flashUntil || 0) > tn && ((tn * 6) % 1 < 0.5);
    let lf = 1;
    if (on) { const f = interferenceAt(this.app.store.scene, view.root.position.x, view.root.position.z); if (f > 0) lf = lightFactor(e.id, f, this.serverNow()); }
    const setM = (m, k) => { if (!m) return; if (Array.isArray(m)) { for (const x of m) if (x && x.material !== M.lamp(k)) x.material = M.lamp(k); } else if (m.material !== M.lamp(k)) m.material = M.lamp(k); };
    setM(L.head, on && lf > 0.4 ? 'head1' : 'head0');
    setM(L.tail, wreck ? 'tail0' : rt.brake ? 'tail2' : on ? 'tail1' : 'tail0');
    setM(L.rev, rt.reverse && !wreck ? 'rev1' : 'rev0');
    if (meta.signals !== false) {
      // V9 (3.2f): setas e alerta do carro do trânsito ficam no estado local (e.vehicle.signal tiraria o modelo de longe)
      const tb = V.traffic && rt.tbits && tn - (rt.lastPacket || 0) < 1 ? rt.tbits : 0;
      setM(L.sigL, ((V.signal === 'L' || V.signal === 'H' || tb & 10) && blink) || flash ? 'sig1' : 'sig0');
      setM(L.sigR, ((V.signal === 'R' || V.signal === 'H' || tb & 12) && blink) || flash ? 'sig1' : 'sig0');
    }
    if (L.lamp) setM(L.lamp, on && lf > 0.4 ? 'lamp1' : 'lamp0');
    if (L.beaconR && meta.siren) { const ph = (t * 3) % 1; setM(L.beaconR, V.siren && ph < 0.5 ? 'red1' : 'red0'); setM(L.beaconB, V.siren && ph >= 0.5 ? 'blue1' : 'blue0'); }
    // V7 (X2-fix): o pool de faróis lê isto no próximo quadro (_assignHeadlights); só quem tem âncora acende
    if (rt.hlA) { rt.hlI = on ? (meta.lightPower || 90) * lf : 0; rt.hlOn = rt.hlI > 0.05; }
    // V9 (F7): AV de NPC (ou vazio) não ocupa um farol de verdade do pool; só o pilotado por jogador disputa
    if (rt.hlOn && meta.type === 'spinner') { const d = this.driverOf(e.id); if (!d || d.npc) rt.hlOn = false; }
    // tique do pisca para quem está dentro
    if (V.signal && meta.signals !== false && this.myDriving()?.vehicleId === e.id) { const b = blink ? 1 : 0; if (b !== rt._blk) { rt._blk = b; this.app.audio.playOneShot('lever', { volume: 0.12 }); } }
    // peças específicas (rotores, hélices, velas, galope, levitação...)
    if (parts.animate) {
      const S = rt.st;
      // V5 (35): montaria morta tomba e fica deitada; ao morrer (não ao carregar a cena), poça de sangue
      const dead = meta.type === 'mount' && mountDead(e);
      S.deadSnap = false;
      if (dead !== rt.dead) {
        S.deadSnap = rt.dead === undefined;
        if (dead && rt.dead === false) this._mountDied(e, view, h);
        rt.dead = dead;
      }
      S.dead = dead;
      S.speed = rt.speed + chase; S.steer = rt.steer; S.rpm = rt.rpm; S.dt = dt; S.t = t; S.extra = rt.extra; S.vehicle = V; S.near = near; S.dist = dist;
      const rl = this.ridersOf(e.id);
      S.wind = windAt(this.app, view.root.position.x, view.root.position.z); S.riders = rl.length; S.root = view.root; S.chase = !!chase;
      S.dollRider = rl.length > 0 && rl[0].media?.type === 'doll';
      parts.animate(S);
    }
    // carga visível
    // V7 (X2): motor sob o capô: a malha só existe com o capô aberto e a câmera perto (LOD); some ao fechar
    if (meta.engineBay) this._engineBay(rt, view, meta, e, (meta.engineBay.hideOnly ? !!e.vehicle?.hood : rt.hoodA > 0.02) && near, parts);
    if (rt.cargoDirty && (meta.cargo || meta.trunkCargo) && near) { rt.cargoDirty = false; buildCargo(rt, view, meta, e.inventory?.items || [], this.app.scenes.warmObject ? o => this.app.scenes.warmObject(o) : null); }
    // fumaça do cavalo de pau
    if (rt.extra.donut && dist < 60) { rt.smokeT = (rt.smokeT || 0) - dt; if (rt.smokeT <= 0) { rt.smokeT = 0.1; view.root.localToWorld(_v.set((Math.random() - 0.5) * 0.4, 0.15, meta.rearAxle ?? -(meta.size[2] * 0.3))); this.app.vfx.spawn('smoke', { position: _v.toArray(), duration: 1.4, scale: 0.55, color: '#d8d8d8' }); } }
    // som
    this._sound(rt, e, view, h, dist);
    // dano (vidros, pintura, amassados, fumaça)
    this._damageFx(rt, e, view, h, dt, dist, wreck);
  }

  _sound(rt, e, view, h, dist) {
    const meta = h.meta, V = e.vehicle || {};
    if (dist > 120 || !meta.sound) { if (dist > 150) this.audio.stop(e.id); else this.audio.quiet(e.id); return; }
    const hold = (rt.engineHold || 0) > now();
    let on = meta.sound === 'drone' || meta.sound === 'skate' ? !rt.dead : this.engineOn(e, meta) && !hold;
    if (meta.sound === 'skate') on = this.ridersOf(e.id).length > 0;
    const evt = hold ? null : rt.engineEvt;
    if (!hold) rt.engineEvt = null;
    if (evt === 'start') rt.startUntil = now() + 1.4;
    const yaw = view.root.rotation.y;
    _vel.set(Math.sin(yaw) * rt.speed, 0, Math.cos(yaw) * rt.speed);
    const mine = this.myDriving()?.vehicleId === e.id;
    const k = mine ? 1 : this.audio.doppler(view.root.position, _vel, this._lp, this._lvel);
    const st = this._sst || (this._sst = {});
    st.on = on; st.rpm = rt.rpm; st.load = rt.extra.throttle || 0; st.speed = rt.speed; st.slip = meta.type === 'mount' || meta.type === 'board' ? 0 : rt.extra.slip || 0;
    st.reverse = rt.reverse; st.beeper = !!meta.beeper; st.dist = dist; st.evt = evt; st.k = k; st.surface = rt.surf; st.air = !!rt.extra.air;
    this.audio.update(e.id, meta.sound, view.root.position, st);
    if (meta.siren && meta.sirenSound !== false) this.audio.siren(e.id, V.siren && dist < 160 ? (V.sirenMode || 'wail') : null, view.root.position, k); // V5 (Q2): bombeiros tocam a própria
    // freio a ar do caminhão ao parar
    if (meta.airbrake) {
      if (Math.abs(rt.speed) > 2.5) rt.wasMoving = true;
      if (rt.wasMoving && Math.abs(rt.speed) < 0.15) { rt.wasMoving = false; if (on) this.audio.clip('airbrake', view.root.position, { volume: 0.8, ref: 5 }); }
    }
  }

  _damageFx(rt, e, view, h, dt, dist, wreck) {
    const V = e.vehicle || {};
    // vidros (por janela)
    const gs = V.glass;
    if (gs !== rt.glassState || wreck !== rt.glassWreck) {
      const first = rt.glassState === undefined;
      rt.glassState = gs; rt.glassWreck = wreck;
      const broke = applyGlass(rt.glass, gs, wreck);
      if (!first && dist < 60) for (const { g, lv } of broke) {
        const p = glassCenter(g, _w).toArray();
        if (lv >= 2) { this.app.vfx.spawn('glass-shatter', { position: p, scale: 1 }); this.app.audio.playOneShot('glass', { position: p, volume: 0.9 }); }
        else this.app.audio.playOneShot('glass', { position: p, volume: 0.35, rate: 1.4 });
      }
    }
    // pintura queimada
    const burnt = wreck && h.meta.type !== 'mount';
    if (burnt !== rt.burnt) { rt.burnt = burnt; for (const p of rt.paint) p.mesh.material = burnt ? M.burnt() : p.mat; }
    // amassados (só quando a lista muda; fora do quadro)
    if (V.dents !== rt.dentsRef) {
      rt.dentsRef = V.dents;
      const job = () => this._applyDents(rt, view, V.dents || []);
      if (typeof requestIdleCallback === 'function') requestIdleCallback(job, { timeout: 300 }); else setTimeout(job, 0);
    }
    // fumaça e fogo
    if (dist > 80 || h.meta.type === 'mount' || h.meta.type === 'board') return;
    rt.fx -= dt;
    if (rt.fx > 0) return;
    const wreckAge = wreck ? (Date.now() - (V.wreckAt || e.wreck?.t || 0)) / 1000 : 0;
    // V9 (3.2a): a fumaça e o fogo do carro danificado são do destruction/fire.js (presos ao veículo); aqui só o destroço parado
    if (wreck && wreckAge < 40) {
      const sp = h.meta.smoke || [0, 1, 1];
      const p = view.root.localToWorld(_w.set(sp[0], sp[1], sp[2])).toArray();
      this.app.vfx.spawn('fire', { position: p, duration: 2.2, scale: 0.9 }); rt.fx = 2;
    } else rt.fx = 1.5;
  }

  /** Amassados: desloca os vértices perto de cada batida (geometria própria só quando há amassado). */
  _applyDents(rt, view, dents) {
    if (!view.content) return;
    view.root.updateMatrixWorld(true);
    const local = [];
    for (const { mesh } of rt.paint) {
      const g = mesh.geometry;
      if (!g?.attributes?.position) continue;
      if (!mesh.userData.origPos) {
        if (!dents.length) continue;
        if (g.userData.shared) { mesh.geometry = g.clone(); mesh.geometry.userData = {}; }
        mesh.userData.origPos = mesh.geometry.attributes.position.array.slice();
      }
      const geo = mesh.geometry;
      const pos = geo.attributes.position, nor = geo.attributes.normal;
      pos.array.set(mesh.userData.origPos);
      if (dents.length) {
        local.length = 0;
        for (const [x, y, z, s] of dents) { mesh.worldToLocal(view.root.localToWorld(_v.set(x, y, z))); local.push(_v.x, _v.y, _v.z, s); }
        const a = pos.array, na = nor?.array;
        for (let i = 0; i < pos.count; i++) {
          const x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2];
          let dx = 0, dy = 0, dz = 0;
          for (let j = 0; j < local.length; j += 4) {
            const px = local[j], py = local[j + 1], pz = local[j + 2], s = local[j + 3];
            const R = 0.35 + s * 0.02;
            const ex = x - px, ey = y - py, ez = z - pz;
            const d2 = ex * ex + ey * ey + ez * ez;
            if (d2 > R * R) continue;
            const d = Math.sqrt(d2);
            const f = (1 - d / R) ** 2 * Math.min(0.14, 0.03 + s * 0.006);
            const nx = na ? na[i * 3] : 0, ny = na ? na[i * 3 + 1] : 1, nz = na ? na[i * 3 + 2] : 0;
            dx -= nx * f; dy -= ny * f * 0.6; dz -= nz * f;
            dx += Math.sin(i * 12.9898) * f * 0.25; dz += Math.cos(i * 78.233) * f * 0.25;
          }
          if (dx || dy || dz) { a[i * 3] += dx; a[i * 3 + 1] += dy; a[i * 3 + 2] += dz; }
        }
      }
      pos.needsUpdate = true;
      geo.computeBoundingSphere();
    }
  }

  /** O pacote E esconde objetos 'exploded'; veículo destruído vira carcaça queimada visível. */
  keepHulks() {
    for (const id of this.ids) {
      const v = this.app.scenes.view(id);
      if (v?.content && v.e?.wreck?.s === 'exploded' && !v.content.visible && v.e.interact?.type === 'vehicle') v.content.visible = true;
    }
  }

  /** V5 (35): a montaria morreu agora — baque e poça de sangue proporcional ao tamanho (o anfitrião da automação
   *  pede ao servidor; a camada de sangue do pacote E sincroniza com todos). */
  _mountDied(e, view, h) {
    const p = view.root.position;
    if (this.app.engine.camera.position.distanceTo(p) < 40) setTimeout(() => this.app.audio.playOneShot('wood-break', { position: [p.x, p.y + 0.5, p.z], volume: 0.5, rate: 0.55 }), 700);
    if (!this.app.store.isAutomationHost || e.bleeds === false || !this.app.socket) return;
    const size = h.meta.size || [1, 1.5, 2];
    const len = Math.max(size[0], size[2]);
    const s0 = Math.min(5.5, 0.6 + len * 0.62);               // cavalo ≈ 2,2 m · elefante/mamute ≈ 3,5 m
    const yaw = view.root.rotation.y, now = this.app.socket.serverNow?.() ?? Date.now();
    const sceneId = this.app.store.viewSceneId;
    const at = (fx, fz) => { const x = p.x + Math.sin(yaw) * fz + Math.cos(yaw) * fx, z = p.z + Math.cos(yaw) * fz - Math.sin(yaw) * fx; return [x, (this.app.scenes.surfaceHeightAt?.(x, z, p.y + 0.5, e.id) ?? p.y) + 0.012, z]; };
    const pool = (fx, fz, sz, dly) => { const q = at(fx, fz); return [+q[0].toFixed(2), +q[1].toFixed(3), +q[2].toFixed(2), +sz.toFixed(2), +(Math.random() * 6.28).toFixed(2), 2, Math.round(now + dly), Math.floor(Math.random() * 1000), 0]; };
    // lado em que tomba (o mesmo do deadRig): a poça escorre do lado da barriga (e não some embaixo do corpo)
    const rig = h.parts?.rig;
    const side = rig ? (rig.deadSide ??= Math.sin(rig.phase * 977) >= 0 ? 1 : -1) : 1;
    const w = size[0] * (h.meta.hover ? 0.3 : 0.45);
    // poça principal + duas menores (pescoço e ventre) para o contorno não ficar redondo
    const items = [pool(side * w * 0.8, len * 0.05, s0, 900), pool(side * w * 0.9, len * 0.32, s0 * 0.55, 1500), pool(side * w * 0.5, -len * 0.22, s0 * 0.45, 2100)];
    setTimeout(() => this.app.socket.request('gore.add', { sceneId, items }).catch(() => { }), 600);
  }

  _explode(e, rt) {
    const view = this.app.scenes.view(e.id);
    if (!view) return;
    const p = view.root.position.toArray();
    this.app.vfx.spawn('explosion', { position: [p[0], p[1] + 0.8, p[2]], scale: 1.4 });
    this.app.audio.playOneShot('explosion', { position: p });
    if (this.app.engine.camera.position.distanceTo(view.root.position) < 30) this.app.cameras.shake?.(0.5, 0.8);
  }

  // ---------------------------------------------------------------- "raio-X" do núcleo
  /** A bola de transparência em 3ª pessoa recorta o que está entre a câmera e o token; no veículo em
   *  que estou e no corpo das montarias isso deixava ver através → restaura o material original. */
  _xrayGuard() {
    const me = this.app.cameras.mode === 'follow' ? this.app.cameras.followTarget?.e : null;
    const myVid = me?.vehicleId || this.boarding.get(me?.id)?.vid || null;
    for (const [id, rt] of this.rt) {
      if (id !== myVid && rt.handle?.meta.type !== 'mount') continue;
      for (const m of rt.meshes) this._unXray(m);
      if (rt.cargo) rt.cargo.group.traverse(o => { if (o.isMesh) this._unXray(o); });
      if (rt.closedRep) for (const m of rt.closedRep.g.children) this._unXray(m);
    }
  }
  _unXray(m) {
    const mat = m.material;
    if (!mat?.userData?.xray) return;
    const orig = m.userData.origMat || (mat.userData.vehKey && vehMaterial(mat.userData.vehKey));
    if (orig) m.material = orig;
  }

  // ---------------------------------------------------------------- passageiros e embarque
  /** Posição (mundo) do assento no instante (off = ajuste [x, y, z] no sistema do veículo — V5, 3). */
  _seatWorld(view, h, seat, out, off = null) {
    if (seat.anchor && h.parts.anchors?.[seat.anchor]) {
      h.parts.anchors[seat.anchor].getWorldPosition(out);
      if (off) out.add(_off.set(off[0], off[1], off[2]).applyQuaternion(view.root.quaternion));
      return out;
    }
    return view.root.localToWorld(out.set(seat.pos[0] + (off ? off[0] : 0), seat.pos[1] + (off ? off[1] : 0), seat.pos[2] + (off ? off[2] : 0)));
  }

  /**
   * V5 (3): como o passageiro cabe no assento. Boneco pintado/PNG (tamanho real): escala só o necessário para a cabeça
   * ficar sob o teto (seat.headY) e, no motorista, desloca o quadril para as mãos caírem no volante/guidão (seat.grip).
   * Imagem comum: escala do assento e a imagem desce até o topo ficar sob o teto. → { k, off:[x,y,z], bodyY }
   */
  _riderFit(tv, meta, seat) {
    const e = tv.e;
    const custom = !!tv.custom?.controller;
    const h = e.size?.[1] || 1.6;
    const key = (custom ? 'c' : 'b') + '|' + (seat.pose || 'sit') + '|' + h.toFixed(3) + '|' + (e.collider?.height ?? '');
    const cache = seat._fit || (Object.defineProperty(seat, '_fit', { value: new Map(), enumerable: false }), seat._fit);
    let out = cache.get(key);
    if (out) return out;
    out = { k: custom ? 1 : seat.scale ?? (seat.pose === 'ride' ? 0.9 : 0.62), off: [0, 0, 0], bodyY: custom ? 0 : seat.dy ?? 0 };
    const room = Number.isFinite(seat.headY) ? seat.headY - seat.pos[1] - 0.03 : Infinity;
    if (custom) {
      let J = null;
      try { J = this.app.characters?.sampleJoints?.(seat.pose || 'sit', 0) || null; } catch { J = null; }
      if (J) {
        const bodyH = Number(e.collider?.height) || h / 1.25;
        const seatU = J.hip[1] - 0.055; // superfície do assento (unidades do corpo)
        const headTop = (J.head[1] + 0.08 - seatU) * bodyH;
        if (headTop > room) out.k = Math.max(0.72, Math.min(1, room / headTop));
        if (Array.isArray(seat.grip)) {
          const palm = a => a.wrist.map((v, i) => v + (a.hand[i] - v) * 0.42);
          const pl = palm(J.armL), pr = palm(J.armR);
          const s = bodyH * out.k;
          const hy = ((pl[1] + pr[1]) / 2 - seatU) * s, hz = ((pl[2] + pr[2]) / 2 - J.hip[2]) * s;
          out.off[1] = Math.max(-0.12, Math.min(0.06, seat.grip[1] - seat.pos[1] - hy));
          out.off[2] = Math.max(-0.32, Math.min(0.12, seat.grip[2] - seat.pos[2] - hz));
        }
      }
    } else if (room < Infinity) out.bodyY = Math.min(out.bodyY, room - h * out.k);
    cache.set(key, out);
    return out;
  }
  /** Ponto no chão ao lado da porta/estribo do assento. */
  _doorWorld(view, meta, seat, out) {
    const ex = seat.exit || [(seat.pos?.[0] ?? 0) >= 0 ? meta.size[0] / 2 + 0.7 : -meta.size[0] / 2 - 0.7, 0, seat.pos?.[2] ?? 0];
    view.root.localToWorld(out.set(ex[0], 0, ex[2]));
    out.y = view.root.position.y - (meta.hover || 0);
    return out;
  }
  _startBoard(e) {
    const b = e.board;
    if (!b || !b.t) return;
    const age = this.serverNow() - b.t / 1000;
    const d = Math.max(0.2, Math.min(3, b.d || 1));
    if (age > d + 0.3) return;
    const tv = this.app.scenes.view(e.id);
    this.boarding.set(e.id, { k: b.k, t0: now() - Math.max(0, age), d, from: b.from ? new THREE.Vector3(...b.from) : tv?.displayPos.clone() || new THREE.Vector3(...e.position), vid: b.vid || e.vehicleId, seat: b.seat ?? e.seat ?? 0, to: e.position.slice() });
    if (b.k === 'in' && (b.seat ?? 0) === 0) { const rt = this.rt.get(b.vid || e.vehicleId); if (rt) rt.engineHold = now() + d; }
    if (tv) { tv.fall = null; tv.dragging = false; }
  }

  _placeRiders(t) {
    const placed = this._placed || (this._placed = new Set());
    placed.clear();
    const tn = now();
    for (const [vid, list] of this.riders) {
      const view = this.app.scenes.view(vid);
      const h = view?.content?.userData.veh;
      if (!h) continue;
      view.root.updateWorldMatrix(true, false); // só a raiz (a malha inteira o three atualiza ao desenhar)
      const yaw = view.root.rotation.y;
      const facing = Math.atan2(Math.cos(yaw), Math.sin(yaw));
      const far = !!this.rt.get(vid)?.farOn; // V9 (3.2f): o corpo do motorista some junto com o modelo de perto
      for (const tok of list) {
        const tv = this.app.scenes.view(tok.id);
        if (!tv) continue;
        const seat = h.meta.seats[tok.seat ?? 0] || h.meta.seats[0];
        if (!seat) continue;
        const custom = !!tv.custom?.controller; // boneco pintado / PNG: tamanho real, pose sentada própria
        const fit = this._riderFit(tv, h.meta, seat);
        this._seatWorld(view, h, seat, _v, fit.off);
        let k = fit.k;
        // animação de subir/entrar: chão ao lado da porta → assento
        const b = this.boarding.get(tok.id);
        if (b && b.vid === vid && (b.k === 'in' || b.k === 'move')) {
          const u = (tn - b.t0) / b.d;
          if (u >= 1) this.boarding.delete(tok.id);
          else {
            const door = this._doorWorld(view, h.meta, seat, _w);
            if (b.k === 'move') _u.copy(b.from).lerp(_v, ease(u));
            else if (u < 0.38) { const a = ease(u / 0.38); _u.copy(b.from).lerp(door, a); }
            else {
              const a = ease((u - 0.38) / 0.62);
              _u.copy(door).lerp(_v, a);
              const climb = h.meta.type === 'mount' || h.meta.type === 'bike' || seat.cargoSeat ? 0.35 : 0.12;
              _u.y += Math.sin(a * Math.PI) * climb * (1 + (_v.y - door.y) * 0.3);
            }
            _v.copy(_u);
            k = 1 + (k - 1) * Math.max(0, (u - 0.38) / 0.62);
          }
        }
        tv.displayPos.copy(_v); tv.targetPos.copy(_v); tv.root.position.copy(_v);
        tv.fall = null; tv.hovering = true;
        tok.facing = facing;
        if (!tv._veh) {
          tv._veh = { ring: tv.baseRing.visible, disc: tv.disc.visible };
          tv.baseRing.visible = false; tv.disc.visible = false;
        }
        tv.body.scale.setScalar(k);
        tv.body.position.y = custom ? 0 : fit.bodyY;
        // V6 (F): cavaleiro 2,5D (imagem, boneco ou PNG) numa montaria: a mídia vai para o flanco do lado da câmera, na
        // proporção de quanto a câmera está de lado — de perfil as pernas aparecem por cima do flanco (antes ficavam
        // dentro do cavalo); de frente/de trás fica no meio como antes. Só a mídia anda (a posição do token não muda).
        const side = !tv.model && seat.pose === 'ride' && h.meta.type === 'mount' ? (seat.side ?? (!seat.anchor || seat.anchor === 'saddle' ? h.meta.riderSide ?? 0 : 0)) : 0;
        if (side > 0) {
          this.app.engine.camera.getWorldPosition(_cw);
          let dx = _cw.x - _v.x, dz = _cw.z - _v.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
          const m = side * Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) * Math.min(1, k);
          tv.body.position.x = dx * m; tv.body.position.z = dz * m;
        } else if (tv.body.position.x || tv.body.position.z) { tv.body.position.x = 0; tv.body.position.z = 0; }
        tv.root.visible = !seat.hidden && !far;
        if (far) this._farRiders.push(tv);
        if (tv.plate) tv.plate.visible = false;
        // piloto de moto/bicicleta/skate inclina junto
        if (seat.lean || h.meta.type === 'board') {
          _e.set(view.root.rotation.x * 0.8, 0, view.root.rotation.z * 0.9, 'XYZ');
          _q.setFromAxisAngle(_Y, yaw); _q2.setFromEuler(_e);
          tv.anim.quaternion.copy(_q).multiply(_q2).multiply(_q.invert());
          tv._lean = true;
        } else if (tv._lean) { tv.anim.quaternion.identity(); tv._lean = false; }
        placed.add(tok.id);
      }
    }
    for (const id of this.seated) if (!placed.has(id) && !this.boarding.has(id)) { const tv = this.app.scenes.view(id); if (tv) this._restoreToken(tv); }
    const prev = this.seated; this.seated = placed; this._placed = prev;
  }

  /** Descida: assento → porta → posição final (o servidor já gravou a posição final). */
  _placeBoarding() {
    if (!this.boarding.size) return;
    const tn = now();
    for (const [tid, b] of this.boarding) {
      if (b.k !== 'out') continue;
      const tv = this.app.scenes.view(tid);
      const view = this.app.scenes.view(b.vid);
      const h = view?.content?.userData.veh;
      const u = (tn - b.t0) / b.d;
      const final = tv ? tv.e.position : null;
      if (!tv || !h || u >= 1 || tv.e.vehicleId) {
        this.boarding.delete(tid);
        if (tv && !tv.e.vehicleId) { this._restoreToken(tv); if (final) { tv.targetPos.set(final[0], final[1], final[2]); tv.displayPos.copy(tv.targetPos); } }
        continue;
      }
      const seat = h.meta.seats[b.seat] || h.meta.seats[0];
      const fit = this._riderFit(tv, h.meta, seat);
      this._seatWorld(view, h, seat, _v, fit.off);
      const door = this._doorWorld(view, h.meta, seat, _w);
      if (u < 0.6) { const a = ease(u / 0.6); _u.copy(_v).lerp(door, a); _u.y += Math.sin(a * Math.PI) * (h.meta.type === 'mount' ? 0.3 : 0.1); }
      else { const a = ease((u - 0.6) / 0.4); _u.copy(door).lerp(_v.set(final[0], final[1], final[2]), a); }
      tv.displayPos.copy(_u); tv.targetPos.copy(_u); tv.root.position.copy(_u);
      tv.fall = null; tv.hovering = true;
      const k0 = fit.k;
      tv.body.scale.setScalar(u < 0.6 ? k0 + (1 - k0) * (u / 0.6) : 1);
      tv.body.position.set(tv.body.position.x * 0.85, 0, tv.body.position.z * 0.85); // V6 (F): sai do flanco aos poucos
      tv.root.visible = true;
      if (tv._lean) { tv.anim.quaternion.identity(); tv._lean = false; }
    }
  }

  _restoreToken(tv) {
    if (tv._lean) { tv.anim.quaternion.identity(); tv._lean = false; }
    if (!tv._veh) return;
    tv.baseRing.visible = tv._veh.ring; tv.disc.visible = tv._veh.disc;
    if (tv.plate) tv.plate.visible = true;
    tv.body.scale.setScalar(1); tv.body.position.set(0, 0, 0);
    tv.root.visible = true; tv.hovering = false;
    tv._veh = null;
  }
  _anim(view, want) {
    const e = view.e;
    if (e.vehicleId) {
      const meta = this.metaOf(e.vehicleId);
      const seat = meta?.seats?.[e.seat ?? 0];
      return seat?.pose || 'sit';
    }
    return this.chaseAnim?.(view, want) || null;
  }

  // ---------------------------------------------------------------- 3ª pessoa
  _follow(ctx) {
    const e = ctx.view?.e;
    if (!e) return;
    if (e.vehicleId || this.boarding.has(e.id)) { ctx.handled = true; ctx.speed = 0; return; }
    // a pé: se ficou dentro do colisor de um veículo (ele andou por cima, saiu errado), empurra para fora
    if ((this._unstickT = (this._unstickT || 0) + ctx.dt) < 0.15) return;
    this._unstickT = 0;
    const v = ctx.view, p = v.displayPos;
    const r = 0.04, out = 0.32, ty = p.y; // r: só quem está DENTRO da caixa; out: distância ao empurrar
    for (const id of this.ids) {
      const rt = this.rt.get(id), view = this.app.scenes.view(id);
      if (!rt?.segBoxes || !view || view.e.collider === 'none') continue;
      const R = view.root;
      const dx = p.x - R.position.x, dz = p.z - R.position.z;
      if (dx * dx + dz * dz > 150) continue;
      const c = Math.cos(R.rotation.y), s = Math.sin(R.rotation.y);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      for (const b of rt.segBoxes) {
        if (b[6] === 'closed' && rt.trunkA > 0.5) continue;
        const [cx, cz, hx, hz, bot, top] = b;
        if (ty >= R.position.y + top - 0.1 || ty + 1.5 < R.position.y + bot) continue;
        const ox = hx + r - Math.abs(lx - cx), oz = hz + r - Math.abs(lz - cz);
        if (ox <= 0 || oz <= 0) continue;
        let nlx = lx, nlz = lz;
        if (ox < oz) nlx = cx + Math.sign(lx - cx || 1) * (hx + out); else nlz = cz + Math.sign(lz - cz || 1) * (hz + out);
        const wx = R.position.x + nlx * c + nlz * s, wz = R.position.z - nlx * s + nlz * c;
        const y = this.app.scenes.surfaceHeightAt(wx, wz, ty + 0.6, v.e.id);
        p.set(wx, y, wz); v.targetPos.copy(p);
        this.app.interaction.sendDrag?.(v.e.id, [wx, y, wz], v.e.facing);
        this.app.store.moveToken(v.e.id, [wx, y, wz].map(n => Math.round(n * 1000) / 1000), v.e.facing).catch(() => { });
        return;
      }
    }
  }

  _resetCam() {
    this._camOn = false;
    const camera = this.app.engine.camera;
    camera.fov = this.app.engine.settings.fov ?? 50; camera.updateProjectionMatrix();
    this._lastFY = undefined;
  }
  _camera(dt) {
    const cam = this.app.cameras;
    const me = this.myDriving();
    const camera = this.app.engine.camera;
    if (!me || cam.rail || cam.flight || cam.locked) { if (this._camOn) this._resetCam(); return; }
    const view = this.app.scenes.view(me.vehicleId);
    const h = view?.content?.userData.veh;
    if (!h) { if (this._camOn) this._resetCam(); return; }
    const meta = h.meta, rt = this.rt.get(me.vehicleId);
    const vp = view.root.position;
    const yaw = view.root.rotation.y;
    if (!this._camOn) { this._camOn = true; this.camPos = camera.position.clone(); this.lastVp = vp.clone(); this._lastFY = cam.followYaw; this.camOff = 0; this._dragT = 0; }
    // V7-Q: trocar o modo da câmera ou "seguir" o token de novo (setMode('follow') põe o followYaw atrás do TOKEN, que
    // no assento olha para outro lado) não é o jogador girando a câmera: antes esse salto entrava no desvio (camOff) e,
    // parado, nunca voltava — a câmera ficava virada ~90° de lado. Arrastar o mouse gira aos poucos (< 0,75 rad/quadro).
    if (this._camMode !== cam.mode) { this._camMode = cam.mode; this._lastFY = cam.followYaw; }
    let dyaw = cam.followYaw - this._lastFY; this._lastFY = cam.followYaw;
    if (Math.abs(dyaw) > 0.75) dyaw = 0;
    if (Math.abs(dyaw) > 1e-5) { this.camOff += dyaw; this._dragT = 1.2; }
    this._dragT -= dt;
    if (this._dragT < 0 && Math.abs(rt?.speed || 0) > 1.5) this.camOff *= Math.exp(-dt * 1.4);
    const zoom = cam.followDist / 3.2;
    const dist = (meta.cam?.dist || 7) * zoom;
    const pitch = 0.12 + cam.followPitch * 0.6;
    const a = yaw + this.camOff;
    const desired = _v.set(vp.x - Math.sin(a) * dist * Math.cos(pitch), vp.y + (meta.cam?.height || 2) + Math.sin(pitch) * dist * 0.5, vp.z - Math.cos(a) * dist * Math.cos(pitch));
    this.camPos.add(_w.copy(vp).sub(this.lastVp));
    this.lastVp.copy(vp);
    this.camPos.lerp(desired, 1 - Math.exp(-dt * 6));
    camera.position.copy(this.camPos);
    if (this._shake) { this._shake.t -= dt; const s = this._shake.a * Math.max(0, this._shake.t); camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; if (this._shake.t <= 0) this._shake = null; }
    const sway = this.cameraSway?.(dt) || null;
    if (sway) camera.position.add(sway);
    const look = _w.set(vp.x + Math.sin(yaw) * 2, vp.y + (meta.cam?.look ?? 1.1), vp.z + Math.cos(yaw) * 2);
    cam.controls.target.copy(look);
    camera.lookAt(look);
    const base = this.app.engine.settings.fov ?? 50;
    const fov = base + Math.min(14, Math.abs(rt?.speed || 0) * 0.22);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  }
}

/** Altura da água em (x, z) (pacote D se existir; senão entidades 'water'). */
export function waterAt(app, x, z) {
  const cw = app.vehicles?.chase?.waterAt?.(x, z);
  if (typeof cw === 'number') return cw;
  const s = app.water?.surfaceAt?.(x, z);
  if (s && typeof s.y === 'number') return s.y;
  for (const v of app.scenes.viewsOf('water')) {
    const e = v.e;
    if (e.infinite || e.ocean) return e.position[1];
    const [w, d] = e.size || [10, 10];
    const a = -(e.rotation?.[1] || 0);
    const lx = (x - e.position[0]) * Math.cos(a) - (z - e.position[2]) * Math.sin(a);
    const lz = (x - e.position[0]) * Math.sin(a) + (z - e.position[2]) * Math.cos(a);
    if (Math.abs(lx) <= w / 2 && Math.abs(lz) <= d / 2) return e.position[1];
  }
  return null;
}
/** Vento (pacote F se existir; senão o vento do clima da cena). */
const _wind = { dir: [0, 1], strength: 0.5 };
export function windAt(app, x, z) {
  const w = app.wind?.at?.(x, z);
  if (w?.dir) { _wind.dir = w.dir; _wind.strength = w.strength ?? Math.hypot(w.dir[0], w.dir[1]); return _wind; }
  const v = app.store.scene?.weather?.wind || [0.6, 0.2];
  const s = Math.hypot(v[0], v[1]) || 0.001;
  _wind.dir = [v[0] / s, v[1] / s]; _wind.strength = Math.min(1.5, s);
  return _wind;
}
