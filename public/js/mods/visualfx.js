// Efeitos visuais da V5 (pacote L):
//  - 41: rastro de tinta sumi-e nos golpes das armas japonesas (engine/inkTrail.js) — app.inkTrails;
//  - 1: profundidade de campo, luz volumétrica (sol/lua pelas janelas, halos de tochas, postes e lâmpadas) e fachos de
//    lanterna/faróis/refletores (engine/lightVolumes.js). Este módulo escolhe, a cada quadro, quais luzes e janelas
//    entram no passe volumétrico (as mais perto da câmera, dentro da tela, até o limite de cada tipo) e diz ao DoF onde
//    focar (token seguido em 3ª pessoa; senão o centro da tela, medido na GPU).
// Tudo por cliente (⚙️ Ajustes → Gráficos, app.settings.graphics) e desligado no preset "baixa". Nenhum material da
// cena muda; o passe volumétrico só existe com o efeito ligado (3 desenhos instanciados no máximo).
import * as THREE from 'three';
import { InkTrails } from '../engine/inkTrail.js';
import { VOL_CAP } from '../engine/lightVolumes.js';

// calibragem (unidades: candela do three × fator → radiância HDR somada); os sliders multiplicam por cima
const K_POINT = 0.006, K_SPOT = 0.007, K_SHAFT = 0.16;
const SHAFT_RADIUS = 45;   // m em volta do foco: janelas candidatas
const LIGHT_RADIUS = 60;   // m da câmera: luzes candidatas

export function install(app) {
  const ink = new InkTrails(app);
  app.inkTrails = ink;
  // amostra a lâmina DEPOIS das matrizes do quadro (o laço chama scene.updateMatrixWorld antes do preRender)
  app.engine.preRender.push(dt => ink.update(dt));
  // programas da tinta prontos antes do 1º golpe (sem travada no meio da luta). A chave do programa inclui o nº de luzes
  // da cena: pré-aquece 3 quadros depois de carregar a cena (o núcleo já completou as luzes até o orçamento) e de novo
  // quando os gráficos mudam (orçamento de luzes/sombras do preset).
  let warmOff = null;
  const warmSoon = () => {
    warmOff?.();
    let n = 0;
    warmOff = app.engine.on('rendered', () => { if (++n < 3) return; warmOff(); warmOff = null; ink.warm(); });
  };
  warmSoon();
  for (const ev of ['load', 'view.scene']) app.store.on(ev, warmSoon);
  app.engine.on('graphics', warmSoon);

  const vol = new VolumeFeeder(app);
  app.engine.preRender.push(dt => vol.frame(dt));
  app.visualFx = { ink, vol, stats: vol.stats };
}

const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _d = new THREE.Vector3(), _x = new THREE.Vector3(), _sun = new THREE.Vector3();
const _sph = new THREE.Sphere(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _c = new THREE.Color();
const w3 = (arr, n, v) => { const o = n * 4; arr[o] = v[0]; arr[o + 1] = v[1]; arr[o + 2] = v[2]; arr[o + 3] = 0; };

class VolumeFeeder {
  constructor(app) {
    this.app = app;
    this.n = 0;
    this.points = []; this.spots = [];
    this.shafts = []; this.shaftT = 99; this.shaftKey = '';
    this.clip = new WeakMap(); // spot → { t, h } (alcance cortado pela parede)
    this.stats = { points: 0, spots: 0, shafts: 0, candidates: 0 };
    this.mult = { point: 1, spot: 1, shaft: 1 }; // calibragem/testes (os sliders dos Ajustes vêm por cima)
    app.store.on?.('view.scene', () => { this.shaftT = 99; });
    app.store.on?.('entity.created', () => { this.shaftT = Math.max(this.shaftT, 0.4); });
    app.store.on?.('entity.deleted', () => { this.shaftT = Math.max(this.shaftT, 0.4); });
  }

  frame(dt) {
    const app = this.app, P = app.engine.postfx, s = app.engine.settings;
    // profundidade de campo: foco no token seguido (3ª pessoa) ou no centro da tela, com transição suave
    const dof = P?.dofPass;
    if (dof) {
      const k = 1 - Math.exp(-Math.min(0.1, dt) * 5);
      const ft = app.cameras?.followTarget;
      const follow = app.cameras?.mode === 'follow' && ft?.displayPos;
      if (follow) {
        _p.copy(ft.displayPos); _p.y += (ft.e?.size?.[1] ?? 1.6) * 0.6;
        dof.setFocus(0, app.engine.camera.position.distanceTo(_p), k);
      } else dof.setFocus(1, 0, k);
      // visão tática (orbital/isométrica): desfoque mais leve — o mestre precisa ler o mapa inteiro
      dof.setParams((s.dofStrength ?? 0.45) * (follow || app.cameras?.mode === 'free' ? 1 : 0.55), s.dofRange ?? 0.35);
    }
    const vp = P?.volPass;
    if (!vp) return;
    const volOn = !!s.volumetric, beamsOn = !!s.lightBeams;
    const M = this.mult;
    // de dia o ar claro esconde halos e fachos (lanterna ao meio-dia quase não aparece); o feixe de sol fica
    const night = Math.min(1, Math.max(0, 1 - 1.15 * (app.environment?.daylight ?? 0)));
    vp.setStrength(volOn ? K_POINT * M.point * night * (s.volumetricStrength ?? 1) : 0, beamsOn ? K_SPOT * M.spot * night * (s.lightBeamsStrength ?? 1) : 0, volOn ? K_SHAFT * M.shaft * (s.volumetricStrength ?? 1) : 0);
    const cam = app.engine.camera;
    _fr.setFromProjectionMatrix(_pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    if (this.n++ % 10 === 0) this._select(volOn, beamsOn);
    // de dia (ou intensidade 0) halos e fachos nem entram: sem nada na tela o passe nem desenha
    const nP = volOn && night * (s.volumetricStrength ?? 1) > 0.02 ? this._writePoints(vp) : 0;
    const nS = beamsOn && night * (s.lightBeamsStrength ?? 1) > 0.02 ? this._writeSpots(vp) : 0;
    let nW = 0;
    if (volOn) {
      this.shaftT += dt;
      if (this.shaftT > 0.5) { this.shaftT = 0; this._buildShafts(vp); }
      nW = (s.volumetricStrength ?? 1) > 0.02 ? this._visibleShafts(vp) : 0;
      vp.setSun(app.environment?.sun);
    }
    vp.setCounts(nP, nS, nW);
    this.stats.points = nP; this.stats.spots = nS; this.stats.shafts = nW;
  }

  /** Luzes candidatas (a cada 10 quadros): acesas, no orçamento do núcleo, perto da câmera. */
  _select(volOn, beamsOn) {
    const cam = this.app.engine.camera.position;
    const pts = [], sps = [];
    for (const l of this.app.scenes.lights || []) {
      if (l.isDirectionalLight || l.isAmbientLight || l.isHemisphereLight || l.userData?._pad || !l.parent) continue;
      if (!l.visible || l.userData?.noVolume) continue;
      if ((l.userData?.baseIntensity ?? l.intensity) <= 0.02 && l.intensity <= 0.02) continue;
      if (l.isSpotLight ? !beamsOn : !volOn) continue;
      let on = true;
      for (let p = l.parent; p; p = p.parent) if (!p.visible) { on = false; break; }
      if (!on) continue;
      _p.setFromMatrixPosition(l.matrixWorld);
      const d = _p.distanceTo(cam);
      if (d > LIGHT_RADIUS) continue;
      l.userData._vd = d;
      (l.isSpotLight ? sps : pts).push(l);
    }
    const by = (a, b) => a.userData._vd - b.userData._vd;
    this.points = pts.sort(by).slice(0, VOL_CAP.point);
    this.spots = sps.sort(by).slice(0, VOL_CAP.spot >> 1); // faróis viram 2 fachos
    this.stats.candidates = pts.length + sps.length;
  }

  _writePoints(vp) {
    const A = vp.points.arr.iA.array, B = vp.points.arr.iB.array;
    let n = 0;
    for (const l of this.points) {
      if (!l.parent || !l.visible || l.intensity <= 0.01) continue;
      const R = Math.min(3.2, Math.max(0.6, (l.distance || 8) * 0.3));
      _p.setFromMatrixPosition(l.matrixWorld);
      if (!_fr.intersectsSphere(_sph.set(_p, R * 1.1))) continue;
      const I = l.intensity;
      A[n * 4] = _p.x; A[n * 4 + 1] = _p.y; A[n * 4 + 2] = _p.z; A[n * 4 + 3] = R;
      B[n * 4] = l.color.r * I; B[n * 4 + 1] = l.color.g * I; B[n * 4 + 2] = l.color.b * I; B[n * 4 + 3] = 0;
      if (++n >= VOL_CAP.point) break;
    }
    return n;
  }

  _writeSpots(vp) {
    const A = vp.spots.arr.iA.array, B = vp.spots.arr.iB.array, C = vp.spots.arr.iC.array;
    let n = 0;
    const now = this.app.engine.elapsed;
    for (const l of this.spots) {
      if (!l.parent || !l.visible || l.intensity <= 0.01) continue;
      _p.setFromMatrixPosition(l.matrixWorld);
      _q.setFromMatrixPosition(l.target.matrixWorld);
      _d.copy(_q).sub(_p);
      if (_d.lengthSq() < 1e-6) continue;
      _d.normalize();
      let H = Math.min(l.distance || 20, 32);
      H = this._clipByWalls(l, _p, _d, H, now);
      if (!_fr.intersectsSphere(_sph.set(_q.copy(_p).addScaledVector(_d, H * 0.5), H * 0.6 + Math.tan(l.angle) * H))) continue;
      const cosA = Math.cos(Math.min(1.3, l.angle));
      const spread = l.userData?.beamSpread || 0;
      // farol: dois fachos (esquerdo/direito) saindo da frente do veículo
      const k = spread ? 0.62 : 1;
      if (spread) _x.set(1, 0, 0).transformDirection(l.parent.matrixWorld);
      for (const side of spread ? [-1, 1] : [0]) {
        if (n >= VOL_CAP.spot) break;
        const ox = side * spread;
        A[n * 4] = _p.x + _x.x * ox; A[n * 4 + 1] = _p.y + _x.y * ox; A[n * 4 + 2] = _p.z + _x.z * ox; A[n * 4 + 3] = H;
        B[n * 4] = _d.x; B[n * 4 + 1] = _d.y; B[n * 4 + 2] = _d.z; B[n * 4 + 3] = cosA;
        const I = l.intensity * k;
        C[n * 4] = l.color.r * I; C[n * 4 + 1] = l.color.g * I; C[n * 4 + 2] = l.color.b * I; C[n * 4 + 3] = Math.max(0.05, l.penumbra || 0.3);
        n++;
      }
      if (n >= VOL_CAP.spot) break;
    }
    return n;
  }

  /** Facho não atravessa parede: corta o alcance na 1ª parede (segmentos que bloqueiam luz) a cada ~0,2 s. */
  _clipByWalls(l, p, d, H, now) {
    let c = this.clip.get(l);
    if (c && now - c.t < 0.2 && Math.abs(c.px - p.x) + Math.abs(c.pz - p.z) < 0.3 && Math.abs(c.dx - d.x) + Math.abs(c.dz - d.z) < 0.05) return Math.min(H, c.h);
    const hx = d.x, hz = d.z, hl = Math.hypot(hx, hz);
    let best = H;
    if (hl > 0.15) {
      const segs = this.app.scenes.segments || [];
      const ex = p.x + d.x * H, ez = p.z + d.z * H;
      const minX = Math.min(p.x, ex) - 0.5, maxX = Math.max(p.x, ex) + 0.5, minZ = Math.min(p.z, ez) - 0.5, maxZ = Math.max(p.z, ez) + 0.5;
      for (const s of segs) {
        if (!s.light && !s.vision) continue;
        const ax = s.a[0], az = s.a[1], bx = s.b[0], bz = s.b[1];
        if (Math.max(ax, bx) < minX || Math.min(ax, bx) > maxX || Math.max(az, bz) < minZ || Math.min(az, bz) > maxZ) continue;
        // interseção raio (p, d) × segmento no plano xz
        const sx = bx - ax, sz = bz - az;
        const den = d.x * sz - d.z * sx;
        if (Math.abs(den) < 1e-6) continue;
        const wx = ax - p.x, wz = az - p.z;
        const t = (wx * sz - wz * sx) / den, u = (wx * d.z - wz * d.x) / den;
        if (t <= 0.05 || t >= best || u < 0 || u > 1) continue;
        const y = p.y + d.y * t;
        if (s.top !== undefined && (y > s.top || y < (s.bottom ?? 0))) continue;
        best = t;
      }
    }
    c = c || {};
    Object.assign(c, { t: now, h: best + 0.15, px: p.x, pz: p.z, dx: d.x, dz: d.z });
    this.clip.set(l, c);
    return Math.min(H, c.h);
  }

  /** Feixes de sol/lua pelas janelas perto do foco (a cada 0,5 s; parados entre uma e outra). */
  _buildShafts() {
    const app = this.app, env = app.environment, sun = env?.sun;
    this.shafts = [];
    if (!sun || !sun.visible || sun.intensity < 0.05) return;
    _sun.copy(sun.position).sub(sun.target.position).normalize();
    if (_sun.y < 0.06) return;
    const ents = app.store.scene?.entities;
    if (!ents) return;
    const f = app.cameras?.target || app.engine.camera.position;
    const fps = app.levels?.footprints?.();
    const cand = [];
    for (const e of Object.values(ents)) {
      if (e.kind !== 'window' || e.curtains || !e.a || !e.b) continue;
      const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
      const dist = Math.hypot(mx - f.x, mz - f.z);
      if (dist > SHAFT_RADIUS) continue;
      const v = app.scenes.view(e.id);
      if (v && v.root && v.root.visible === false && !v._shadowOnly) continue;
      const ux = e.b[0] - e.a[0], uz = e.b[1] - e.a[1], L = Math.hypot(ux, uz);
      if (L < 0.2) continue;
      const nx = -uz / L, nz = ux / L;
      const facing = nx * _sun.x + nz * _sun.z;
      if (Math.abs(facing) < 0.35 * Math.hypot(_sun.x, _sun.z) + 0.02) continue; // sol rasante ao vidro: feixe fininho
      const sg = Math.sign(facing);
      // lado de dentro (oposto ao sol) tem que estar dentro da construção da janela
      const fp = e.groupId ? fps?.get(e.groupId) : null;
      if (fp) {
        const ix = mx - sg * nx * 0.6, iz = mz - sg * nz * 0.6;
        if (ix < fp.minX || ix > fp.maxX || iz < fp.minZ || iz > fp.maxZ) continue;
      }
      const y0 = (e.bottom || 0) + (e.sill ?? 0.9), hgt = e.height ?? 1.2;
      const Ls = Math.min(9, ((y0 + hgt - (e.bottom || 0)) / Math.max(_sun.y, 0.12)) * 1.05);
      cand.push({ e, dist, o: [e.a[0], y0, e.a[1]], u: [ux, 0, uz], v: [0, hgt, 0], w: [-_sun.x * Ls, -_sun.y * Ls, -_sun.z * Ls] });
    }
    cand.sort((a, b) => a.dist - b.dist);
    this.shafts = cand.slice(0, VOL_CAP.shaft);
    for (const s of this.shafts) {
      const cx = s.o[0] + (s.u[0] + s.w[0]) / 2, cy = s.o[1] + (s.v[1] + s.w[1]) / 2, cz = s.o[2] + (s.u[2] + s.w[2]) / 2;
      s.sphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), 0.5 * Math.hypot(s.u[0] + s.w[0], s.v[1] - s.w[1], s.u[2] + s.w[2]) + 1);
    }
  }

  _visibleShafts(vp) {
    const sun = this.app.environment?.sun;
    if (!sun || !this.shafts.length) return 0;
    _c.copy(sun.color).multiplyScalar(sun.intensity);
    const a = vp.shafts.arr;
    const A = a.iA.array, B = a.iB.array, C = a.iC.array, D = a.iD.array, E = a.iE.array;
    let n = 0;
    for (const s of this.shafts) {
      if (!_fr.intersectsSphere(s.sphere)) continue;
      w3(A, n, s.o); w3(B, n, s.u); w3(C, n, s.v); w3(D, n, s.w);
      E[n * 4] = _c.r; E[n * 4 + 1] = _c.g; E[n * 4 + 2] = _c.b; E[n * 4 + 3] = 0;
      n++;
    }
    return n;
  }
}
