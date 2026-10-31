// Sangue (cliente): app.blood = { splatter, pool, wound, hit }.
//  - Acertos de arma em seres vivos (fx 'weapon' → impact local): jato direcional de gotas que voam com
//    gravidade até pontos no chão (onde nascem decalques persistentes, sincronizados pelo servidor),
//    respingo na parede atrás do alvo, ferimento no token e som de sangue.
//  - Dano sem arma (ficha perdeu PV): gotas sob o token (anfitrião de automação).
//  - Morte (condição morto/pose 'dead'): poça dramática atrás do corpo (se o pacote B não pediu antes).
//  - Recebe 'destr.hurt' do servidor (explosão, fogo, desabamento) e aplica na ficha via app.applyDamage.
import * as THREE from 'three';
import { DECAL, FLESH_TYPES, segCross, woundKindFor } from './rules.js';
import { woundUV } from './wounds.js';
import { playSplat, playPool } from './sounds.js';
import { killTarget } from '../engine/actionMode.js';
import { cutDirection, planCut } from '../gore/spray.js';

const G = 9.8;
const DEAD = new Set(['morto', 'morta', 'morte', 'dead']);
const rnd = (a, b) => a + Math.random() * (b - a);

class Droplets {
  constructor(scene, cap = 900) {
    const geo = new THREE.SphereGeometry(0.5, 6, 4);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x7a0008, roughness: 0.12, metalness: 0, emissive: 0x1a0000 }), cap);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noPick = true;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.cap = cap;
    this.list = [];
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(); this._v = new THREE.Vector3();
  }
  add(o, v, T, size, floor = null) { if (this.list.length < this.cap) this.list.push({ o, v, T, size, floor, t: 0 }); }
  update(dt) {
    if (!this.list.length) { if (this.mesh.count) { this.mesh.count = 0; } return; }
    const { _m, _q, _p, _s, _v } = this;
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const d = this.list[i];
      d.t += dt;
      if (d.t >= d.T) { this.list.splice(i, 1); continue; }
      _p.set(d.o.x + d.v.x * d.t, d.o.y + d.v.y * d.t - 0.5 * G * d.t * d.t, d.o.z + d.v.z * d.t);
      if (d.floor !== null && _p.y < d.floor) { this.list.splice(i, 1); continue; }
      _v.set(d.v.x, d.v.y - G * d.t, d.v.z);
      const sp = _v.length();
      _q.setFromUnitVectors(UPV, _v.normalize());
      _s.set(d.size, d.size * (1 + Math.min(4, sp * 0.35)), d.size);
      this.mesh.setMatrixAt(n++, _m.compose(_p, _q, _s));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const UPV = new THREE.Vector3(0, 1, 0);
const dz0 = d => d.z;

export function installBlood(app, { trails = null, debris = null } = {}) {
  const st = app.store;
  const drops = new Droplets(app.engine.scene);
  // V5 (84): "Quantidade de sangue" do mestre (aba 💥) — 0 = sem sangue, 3 = muito
  const gore = () => { const v = Number(Object.values(st.scene?.entities || {}).find(x => x.kind === 'decals')?.cfg?.gore?.level ?? 1); return Number.isFinite(v) ? Math.max(0, Math.min(3, v)) : 1; };
  const lastHit = new Map(); // tokenId → ms (dedupe com o vigia de PV)
  const now = () => app.socket?.serverNow?.() ?? Date.now();
  const hidden = () => !!app.settings?.destrHideBlood;
  const req = (t, msg) => app.socket.request(t, { sceneId: st.viewSceneId, ...msg }).catch(err => console.warn('[sangue]', err.message));
  const bleeds = e => e?.kind === 'token' && e.bleeds !== false && !/^veh:|mount:/.test(e.media?.type || '');
  const ground = (x, z, y, ex) => app.scenes.surfaceHeightAt?.(x, z, y + 0.3, ex) ?? 0;

  /** Pontos onde as gotas caem (no chão) e respingo na parede atrás do alvo. */
  function plan(origin, dir, amount, excludeId, baseY) {
    const items = [];
    const t0 = now();
    const n = Math.round((3 + amount * 4) * (0.7 + 0.3 * gore()));
    for (let i = 0; i < n; i++) {
      const spread = (Math.random() - 0.5) * 0.9;
      const c = Math.cos(spread), s = Math.sin(spread);
      const dx = dir.x * c - dir.z * s, dz = dir.x * s + dir.z * c;
      const dist = rnd(0.25, 1.1 + amount * 1.2) * (i === 0 ? 0.3 : 1);
      const x = origin.x + dx * dist, z = origin.z + dz * dist;
      const y = ground(x, z, Math.max(origin.y, baseY + 0.5), excludeId);
      const T = Math.min(0.9, Math.sqrt(Math.max(0.05, 2 * Math.max(0.05, origin.y - y) / G)) * 0.85 + dist * 0.06);
      items.push([x, y + 0.012, z, (i === 0 ? rnd(0.45, 0.8) : rnd(0.12, 0.42)) * (0.8 + amount * 0.3), Math.atan2(dz, dx), i % 3 === 2 ? DECAL.DROPS : DECAL.SPLAT, Math.round(t0 + T * 1000), Math.floor(Math.random() * 1000), 0]);
    }
    // golpe forte: rastro alongado no sentido do golpe (sangue em alta velocidade)
    if (amount >= 0.9) {
      const d = rnd(0.9, 1.5) + amount * 0.4;
      const x = origin.x + dir.x * d, z = origin.z + dir.z * d;
      const y = ground(x, z, Math.max(origin.y, baseY + 0.5), excludeId);
      items.push([x, y + 0.012, z, rnd(0.55, 0.85) * (0.8 + amount * 0.35), Math.atan2(dz0(dir), dir.x), DECAL.STREAK, Math.round(t0 + 260), Math.floor(Math.random() * 1000), 0]);
    }
    // parede logo atrás do alvo: escorrido vertical
    const far = [origin.x + dir.x * 2.4, origin.z + dir.z * 2.4];
    for (const sgm of app.scenes.segments || []) {
      if (!sgm.vision || sgm.window || origin.y < sgm.bottom || origin.y > (sgm.top ?? 99)) continue;
      if (!segCross([origin.x, origin.z], far, sgm.a, sgm.b)) continue;
      const ax = sgm.b[0] - sgm.a[0], az = sgm.b[1] - sgm.a[1];
      const l = Math.hypot(ax, az) || 1;
      let nx = -az / l, nz = ax / l;
      if (nx * dir.x + nz * dir.z > 0) { nx = -nx; nz = -nz; }
      // interseção aproximada
      const den = dir.x * az - dir.z * ax;
      const t = Math.abs(den) > 1e-6 ? ((sgm.a[0] - origin.x) * az - (sgm.a[1] - origin.z) * ax) / den : 1;
      const off = (sgm.thickness ?? 0.2) / 2 + 0.012;
      items.push([origin.x + dir.x * t + nx * off, origin.y + rnd(-0.15, 0.25), origin.z + dir.z * t + nz * off, rnd(0.6, 1.05) * (0.85 + amount * 0.3), Math.atan2(nz, nx), DECAL.SMEAR, Math.round(t0 + t * 90), Math.floor(Math.random() * 1000), 1]);
      if (amount >= 1.2) items.push([origin.x + dir.x * t + nx * (off + 0.001), origin.y + rnd(0.1, 0.5), origin.z + dir.z * t + nz * (off + 0.001), rnd(0.4, 0.7), Math.atan2(nz, nx), DECAL.SPLAT, Math.round(t0 + t * 90), Math.floor(Math.random() * 1000), 1]);
      break;
    }
    return items;
  }

  /** Acerto num ser vivo (usado nos golpes de arma). */
  function hit(tokenId, { from = null, point = null, type = 'cortante', amount = 1, style = null, cut = null } = {}) {
    const view = app.scenes.view(tokenId);
    const e = view?.e;
    if (!bleeds(e)) return;
    const lv = gore();
    if (lv <= 0) return; // o mestre zerou o sangue
    lastHit.set(tokenId, Date.now());
    const h = e.size?.[1] ?? 1.6;
    const o = point ? new THREE.Vector3(...(point.toArray ? point.toArray() : point)) : view.displayPos.clone().add(new THREE.Vector3(0, h * 0.6, 0));
    const dir = from ? new THREE.Vector3(o.x - from[0], 0, o.z - from[2]) : new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5);
    if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
    dir.normalize();
    const amt = type === 'perfurante' ? 0.8 * amount : type === 'contundente' ? 0.45 * amount : amount;
    const items = plan(o, dir, amt, tokenId, view.displayPos.y);
    // V5 (84): rastro no sentido do corte até a parede mais próxima (sujando o que estiver no caminho)
    let sd = [dir.x, 0.35, dir.z];
    const cd = cutDirection(dir, { style, cut, type });
    if (cd) {
      const pc = planCut(app, o, cd, amt, lv, tokenId, view.displayPos.y, ground, now());
      items.push(...pc.items);
      sd = [cd.x, 0.3, cd.z];
    }
    const uv = woundUV(view, o);
    req('gore.hit', { tokenId, items: items.slice(0, 48), wound: { k: woundKindFor(type), u: uv.u, v: uv.v, r: (Math.random() - 0.5) * 1.6, s: type === 'contundente' ? 1.3 : rnd(0.8, 1.2) }, spray: { o: o.toArray().map(n => +n.toFixed(3)), d: sd.map(n => +n.toFixed(3)), n: +(amt * (0.6 + 0.4 * lv)).toFixed(2) } });
  }

  // ------------------------------------------------------------ API pública
  app.blood = {
    /** Respingo num ponto do mundo (sem ferimento). opts: { amount = 1, direction:[x,y,z] } */
    splatter(position, { amount = 1, direction = null, cut = null } = {}) {
      if (gore() <= 0) return Promise.resolve(null);
      const o = new THREE.Vector3(...(position.toArray ? position.toArray() : position));
      const dir = direction ? new THREE.Vector3(direction[0], 0, direction[2]) : new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5);
      if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
      dir.normalize();
      const baseY = ground(o.x, o.z, o.y + 0.5, null);
      if (o.y - baseY < 0.25) o.y = baseY + 0.9;
      const items = plan(o, dir, amount, null, baseY);
      if (cut) items.push(...planCut(app, o, cutDirection(dir, { cut }) || dir, amount, gore(), null, baseY, ground, now()).items);
      return req('gore.add', { items: items.slice(0, 48), spray: { o: o.toArray(), d: [dir.x, 0.4, dir.z], n: amount } });
    },
    /** Poça de sangue espalhando sob/atrás do corpo (morte dramática). */
    pool(tokenId, { force = false } = {}) {
      const v = app.scenes.view(tokenId);
      const te = v?.e || st.entity(tokenId);
      if (!bleeds(te) || te?.vehicleId || te?.mountId || gore() <= 0) return Promise.resolve(null); // V5: morto no veículo/montaria não faz poça no chão
      const y = v ? ground(v.displayPos.x, v.displayPos.z, v.displayPos.y + 0.5, tokenId) : undefined;
      return req('gore.pool', { tokenId, force, y });
    },
    /** Ferimento no token. at: ponto do mundo [x,y,z] ou { u, v }; kind: cut|hole|bruise|burn|claw. */
    wound(tokenId, at = null, kind = 'cut') {
      const v = app.scenes.view(tokenId);
      if (!v) return Promise.resolve(null);
      const uv = at && typeof at.u === 'number' ? at : woundUV(v, at ? new THREE.Vector3(...(at.toArray ? at.toArray() : at)) : null);
      return req('gore.wound', { tokenId, wound: { k: kind, u: uv.u, v: uv.v, r: (Math.random() - 0.5) * 1.6, s: 1 } });
    },
    /** Acerto completo (jato + decalques + ferimento) — o que as armas usam. */
    hit,
    clearWounds: tokenId => req('gore.clear', { tokenId }),
    clearAll: () => req('gore.clear', {}),
    _drops: drops,
  };

  // ------------------------------------------------------------ efeitos sincronizados
  app.registerFx('gore.spray', fx => {
    if (hidden() || !fx.o) return;
    const o = new THREE.Vector3(...fx.o);
    const d = new THREE.Vector3(...(fx.d || [0, 0.3, 1]));
    const n = fx.n || 1;
    playSplat(app, fx.o, n);
    // gotas que caem nos decalques (chegam exatamente quando o decalque aparece)
    for (const l of fx.l || []) {
      const T = Math.max(0.12, (l[3] || 300) / 1000);
      const v = new THREE.Vector3((l[0] - o.x) / T, (l[1] - o.y + 0.5 * G * T * T) / T, (l[2] - o.z) / T);
      drops.add(o.clone(), v, T, rnd(0.03, 0.06));
    }
    // névoa: gotículas no sentido do golpe (e um pouco para trás — saída do ferimento)
    const k = gore();
    const count = Math.round((16 + n * 22) * k);
    for (let i = 0; i < count; i++) {
      const sp = rnd(1.5, 5) * (0.6 + n * 0.35);
      const back = i % 5 === 0 ? -0.6 : 1;
      const v = new THREE.Vector3(d.x * back + rnd(-0.5, 0.5), d.y + rnd(-0.2, 0.7), d.z * back + rnd(-0.5, 0.5)).normalize().multiplyScalar(sp);
      drops.add(o.clone(), v, rnd(0.25, 0.75), rnd(0.012, 0.035), o.y - 1.8);
    }
    // névoa de sangue (partículas na GPU, sem material novo)
    if (trails) for (let i = 0; i < 2 + Math.round(n * 2); i++) trails.smokePuff(o.clone().add(new THREE.Vector3(rnd(-0.1, 0.1), rnd(-0.1, 0.1), rnd(-0.1, 0.1))), { v: [d.x * rnd(0.6, 1.4), rnd(0, 0.4), d.z * rnd(0.6, 1.4)], life: rnd(0.5, 0.9), s0: 0.12, s1: 0.55 + n * 0.2, c: [0.42, 0.015, 0.02], a: 0.42 });
    if (n >= 1.5 && debris) debris.burst(o, { count: Math.round(3 + n * 2), speed: [1.2, 3], up: 0.5, size: [0.02, 0.05], color: ['#5a0606', '#7a1010', '#3a0404'], floor: o.y - 1.6, planks: 0, life: 18 });
    app.vfx.spawn('blood', { position: [o.x, o.y - 1, o.z], scale: 0.5 + n * 0.25 });
  });
  app.registerFx('gore.pool', fx => { if (!hidden() && fx.p) playPool(app, fx.p); });

  // ------------------------------------------------------------ acertos de arma (fx 'weapon' que saiu deste cliente)
  // meta.local diz se o efeito saiu daqui; como outros pacotes encadeiam o tratador sem repassar `meta`,
  // também marcamos os objetos enviados por app.playFx (mesmo objeto chega ao tratador local)
  const local = new WeakSet();
  const origPlayFx = app.playFx.bind(app);
  app.playFx = fx => { if (fx && typeof fx === 'object') local.add(fx); return origPlayFx(fx); };
  const prevWeapon = app.fxHandlers.get('weapon');
  app.registerFx('weapon', (fx, meta) => {
    try { prevWeapon?.(fx, meta); } catch (err) { console.warn('[armas]', err); }
    try {
      if (fx.act === 'impact' && fx.targetId) {
        lastHit.set(fx.targetId, Date.now());
        if ((meta?.local || local.has(fx)) && FLESH_TYPES.has(fx.damageType) && !fx.noBlood) hit(fx.targetId, { from: fx.from, point: fx.position, type: fx.damageType, amount: fx.impactFrame > 0.7 ? 1.6 : 1, style: fx.style || null, cut: fx.cut || null });
      }
    } catch (err) { console.warn('[sangue]', err); }
  });
  // o sangue antigo do módulo de armas (decalques que não secam, manchas soltas) dá lugar a este
  const vspawn = app.vfx.spawn.bind(app.vfx);
  app.vfx.spawn = (type, opts = {}) => {
    if (type === 'blood-decal') return 0;
    if (type === 'blood-burst') opts = { ...opts, decal: false };
    return vspawn(type, opts);
  };
  if (app.arms?.marks) app.arms.marks.addBlood = () => { };

  // ------------------------------------------------------------ vigias (só o anfitrião de automação)
  const hpOf = a => {
    const sys = st.system(a?.systemId);
    const v = a?.data?.[sys?.damageResource || 'pv']?.value;
    return typeof v === 'number' ? v : null;
  };
  const lastHp = new Map();
  const tokensOf = actorId => Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token' && e.actorId === actorId);
  const bleedFor = (e, d) => {
    if (!st.isAutomationHost || !bleeds(e) || Date.now() - (lastHit.get(e.id) || 0) < 1800) return;
    const v = app.scenes.view(e.id);
    if (!v) return;
    const p = v.displayPos.clone().add(new THREE.Vector3(0, (e.size?.[1] ?? 1.6) * 0.55, 0));
    app.blood.splatter(p, { amount: Math.min(1.6, 0.35 + d / 10) });
    if (d >= 3) app.blood.wound(e.id, null, 'cut');
  };
  st.on('actor.updated', (a, changes) => {
    if (!a || a.stub) return;
    const cur = hpOf(a);
    const prev = lastHp.get(a.id);
    lastHp.set(a.id, cur);
    if (cur === null || prev == null || cur >= prev) return;
    for (const e of tokensOf(a.id)) bleedFor(e, prev - cur);
    void changes;
  });
  st.on('entity.updated', (sid, e, changes, msg, before) => {
    if (e.kind !== 'token' || !changes || !('stats.hp' in changes || 'stats' in changes)) return;
    const k = 'tok:' + e.id;
    const cur = e.stats?.hp?.value, prev = lastHp.get(k);
    lastHp.set(k, cur);
    if (typeof cur === 'number' && typeof prev === 'number' && cur < prev) bleedFor(e, prev - cur);
    void before; void msg;
  });
  st.on('load', () => { for (const a of Object.values(st.state?.actors || {})) lastHp.set(a.id, hpOf(a)); });
  for (const a of Object.values(st.state?.actors || {})) lastHp.set(a.id, hpOf(a));

  // morte → poça (se o pacote B não pediu): checa a cada 0,5 s
  const deadSeen = new Map();
  let deadT = 0;
  const isDead = e => {
    if (e.pose === 'dead') return true;
    const fx = st.actor(e.actorId)?.effects || e.effects || [];
    return fx.some(f => DEAD.has(String(f.conditionId).toLowerCase())) || app.scenes.isDead?.(e);
  };
  app.frameHooks.push(dt => {
    drops.update(dt);
    deadT += dt;
    if (deadT < 0.5 || !st.scene) return;
    deadT = 0;
    for (const v of app.scenes.tokens()) {
      const d = !!isDead(v.e);
      const was = deadSeen.get(v.e.id);
      deadSeen.set(v.e.id, d);
      if (d && was === false && st.isAutomationHost) setTimeout(() => app.blood.pool(v.e.id), 900);
    }
  });
  st.on('view.scene', () => deadSeen.clear());

  // quem anda muito ferido (vários ferimentos, membro arrancado ou PV baixo) deixa um rastro de gotas
  const trailAt = new Map();
  let trailT = 0;
  app.frameHooks.push(dt => {
    if ((trailT += dt) < 0.6 || !st.isAutomationHost || !st.scene || hidden()) return;
    trailT = 0;
    const items = [];
    for (const v of app.scenes.tokens()) {
      const e = v.e;
      if (!bleeds(e) || isDead(e)) continue;
      const lost = e.limbs && Object.values(e.limbs).some(Boolean);
      const wounds = (e.wounds || []).filter(w => w.k !== 'bruise').length;
      const bar = (lost || wounds >= 2) ? null : app.scenes.getBars?.(e)?.[0];
      const low = bar && bar.max > 0 && bar.value / bar.max <= 0.25;
      if (!lost && wounds < 3 && !low) continue;
      const p = v.displayPos, last = trailAt.get(e.id);
      if (last && Math.hypot(p.x - last[0], p.z - last[2]) < 0.9) continue;
      trailAt.set(e.id, [p.x, p.y, p.z]);
      if (!last) continue;
      const y = ground(p.x, p.z, p.y + 0.5, e.id);
      items.push([p.x + rnd(-0.15, 0.15), y + 0.012, p.z + rnd(-0.15, 0.15), rnd(0.18, 0.34) * (lost ? 1.5 : 1), Math.random() * 6.28, lost ? DECAL.SPLAT : DECAL.DROPS, Math.round(now()), Math.floor(Math.random() * 1000), 0]);
    }
    if (items.length) req('gore.add', { items: items.slice(0, 8) });
  });

  // ------------------------------------------------------------ dano vindo do servidor (explosão, fogo, desabamento)
  app.socket.on('destr.hurt', async m => {
    if (!st.isAutomationHost) return;
    for (const h of m.list || []) {
      const t = st.entity(h.id, m.sceneId);
      if (!t) continue;
      const inView = m.sceneId === st.viewSceneId;
      let res = null;
      try { res = await app.applyDamage(inView ? t.id : (t.actorId || t.id), h.amount); } catch (err) { console.warn('[destruição] dano', err.message); continue; }
      if (inView && (h.type === 'explosao' || h.type === 'contundente') && h.amount >= 4) {
        const from = m.from ? [m.from[0], 0, m.from[2]] : null;
        const v = app.scenes.view(t.id);
        if (v) hit(t.id, { from, point: v.displayPos.clone().add(new THREE.Vector3(0, (t.size?.[1] ?? 1.6) * 0.55, 0)), type: h.type === 'explosao' ? 'cortante' : 'contundente', amount: Math.min(2.2, h.amount / 7) });
        if (h.type === 'explosao') try { app.gore?.maybeDismember?.(t.id, { type: 'explosao', amount: h.amount, hpAfter: typeof res?.value === 'number' ? res.value : null, from: m.from || null }); } catch { /* ignora */ }
      } else if (inView && h.type === 'fogo') app.blood.wound(t.id, null, 'burn');
      if (inView && typeof res?.value === 'number' && res.value <= 0 && !isDead(t)) {
        try { await killTarget(app, t.id, h.type === 'fogo' ? 'fogo' : h.type === 'explosao' ? 'uma explosão' : 'desabamento'); } catch { /* ignora */ }
      }
    }
  });
}
