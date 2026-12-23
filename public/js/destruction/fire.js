// Fogo e destroços dos objetos (cliente):
//  - chamas, brasas, brilho e fumaça de TODOS os incêndios em 2 InstancedMeshes animadas na GPU;
//  - 2 PointLights fixas (criadas uma vez, no orçamento de luzes da cena) que vão para os incêndios
//    mais próximos — só a intensidade muda;
//  - objeto queimando ganha brasa emissiva; queimado fica carbonizado; quebrado/cinzas/explodido some
//    (a colisão já foi removida pelo servidor); estalos do fogo nos 2 incêndios mais próximos.
//  - V9 (3.2a): fogo e fumaça de VEÍCULO ficam presos a ele (pontos locais reescritos quando ele anda, sem malha nem
//    shader novo); carro danificado (PV ≤ 40%) só solta fumaça do capô.
import * as THREE from 'three';
import { FireSounds, playIgnite, playHiss } from './sounds.js';
import { propRadius } from './rules.js';

const FLAME_CAP = 1400, SMOKE_CAP = 420;
// V9 (3.2a): fração do PV em que o veículo começa a fumegar e em que está crítico (a do servidor, server/mods/destruction.js)
const SMOKE_HP = 0.4, VEH_CRIT = 0.15;
const VERT = /* glsl */`
attribute vec3 aBase;
attribute vec4 aP;   // tamanho, semente, vida, tipo (0 chama, 1 brasa, 2 brilho, 3 fumaça)
attribute vec2 aT;   // início (s), altura
uniform float uTime;
uniform vec2 uWind;
varying vec2 vUv; varying float vK; varying float vAge; varying float vSeed;
void main(){
  vUv = uv;
  float kind = aP.w, life = aP.z, seed = aP.y;
  float grow = clamp((uTime - aT.x) / 2.5, 0.0, 1.0);
  float age = fract((uTime + seed * 37.0) / life);
  vAge = age; vK = kind; vSeed = seed;
  vec3 p = aBase;
  float size = aP.x;
  if (kind < 0.5) {
    p.y += age * aT.y * (0.6 + 0.4 * grow);
    p.x += sin(uTime * 3.0 + seed * 20.0) * 0.06 * age + uWind.x * age * 0.25;
    p.z += cos(uTime * 2.6 + seed * 13.0) * 0.06 * age + uWind.y * age * 0.25;
    size *= (1.0 - age * 0.75) * (0.6 + 0.4 * grow);
  } else if (kind < 1.5) {
    p.y += age * aT.y * 2.6;
    p.x += sin(uTime * 2.0 + seed * 40.0) * 0.4 * age + uWind.x * age;
    p.z += cos(uTime * 1.7 + seed * 30.0) * 0.4 * age + uWind.y * age;
  } else if (kind < 2.5) {
    size *= (0.85 + 0.15 * sin(uTime * 9.0 + seed * 10.0)) * grow;
  } else {
    p.y += age * aT.y;
    p.x += (sin(seed * 50.0) * 0.3 + uWind.x * 1.5) * age;
    p.z += (cos(seed * 50.0) * 0.3 + uWind.y * 1.5) * age;
    size *= (0.5 + age * 1.8) * grow;
  }
  vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float rot = kind < 0.5 ? sin(uTime * 4.0 + seed * 9.0) * 0.12 : seed * 6.28 + uTime * (kind > 2.5 ? 0.3 : 0.0);
  vec2 pp = kind < 0.5 ? vec2(position.x, (position.y + 0.5) * 1.9) : position.xy;
  vec2 q = vec2(pp.x * cos(rot) - pp.y * sin(rot), pp.x * sin(rot) + pp.y * cos(rot));
  vec3 w = p + (camRight * q.x + camUp * q.y) * size;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FRAG = /* glsl */`
varying vec2 vUv; varying float vK; varying float vAge; varying float vSeed;
uniform float uLight;
void main(){
  vec2 c = vUv - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0 && vK > 0.5) discard;
  vec4 col;
  if (vK < 0.5) {
    float y = vUv.y;
    float xx = abs(c.x * 2.0 + sin(y * 9.0 + vSeed * 40.0 + vAge * 6.0) * 0.12 * y);
    float w = mix(0.85, 0.05, pow(y, 0.9));
    float a = (1.0 - smoothstep(w * 0.35, w, xx)) * smoothstep(0.0, 0.12, y) * (1.0 - smoothstep(0.45, 1.0, vAge));
    vec3 hot = vec3(1.0, 0.72, 0.28), mid = vec3(1.0, 0.36, 0.05), cool = vec3(0.45, 0.05, 0.015);
    float k = vAge + y * 0.35;
    vec3 cc = k < 0.4 ? mix(hot, mid, k / 0.4) : mix(mid, cool, clamp((k - 0.4) / 0.6, 0.0, 1.0));
    col = vec4(cc * 1.9, a * 0.8);
  } else if (vK < 1.5) {
    float a = (1.0 - smoothstep(0.0, 1.0, d)) * (1.0 - vAge) * (0.5 + 0.5 * sin(vAge * 40.0 + vSeed * 9.0));
    col = vec4(vec3(1.0, 0.55, 0.15) * 4.0, a);
  } else if (vK < 2.5) {
    float a = pow(1.0 - d, 2.0) * 0.35;
    col = vec4(vec3(1.0, 0.42, 0.1) * 1.6, a);
  } else {
    float a = (1.0 - smoothstep(0.2, 1.0, d)) * smoothstep(0.0, 0.15, vAge) * (1.0 - vAge) * 0.42;
    col = vec4(vec3(0.16, 0.15, 0.15) * (0.4 + 0.6 * uLight), a);
  }
  if (col.a < 0.004) discard;
  gl_FragColor = col;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Malha de chamas/fumaça (mesmo shader para todos: o fogo na vegetação — mods/wildfire.js — usa este também). */
export function makeFireMesh(cap, additive, uniforms) { return makeMesh(cap, additive, uniforms); }

function makeMesh(cap, additive, uniforms) {
  const geo = new THREE.InstancedBufferGeometry();
  const q = new THREE.PlaneGeometry(1, 1);
  geo.index = q.index;
  geo.setAttribute('position', q.attributes.position);
  geo.setAttribute('uv', q.attributes.uv);
  geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3));
  geo.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4));
  geo.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2));
  geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = additive ? 12 : 11;
  m.userData.noPick = true; m.userData.noAO = true; m.userData.noDepth = true;
  return m;
}

const CHAR = new THREE.Color(0x15110e);
const _box = new THREE.Box3(), _bs = new THREE.Vector3(), _bc = new THREE.Vector3();
const _p = new THREE.Vector3(), _qi = new THREE.Quaternion();
/** Escreve em mundo as partículas [i0, i1) guardadas no sistema do veículo (sem alocar). */
function putWorld(attr, local, i0, i1, p, q, sc) {
  const a = attr.array;
  for (let i = i0 * 3; i < i1 * 3; i += 3) {
    _p.set(local[i] * sc.x, local[i + 1] * sc.y, local[i + 2] * sc.z).applyQuaternion(q).add(p);
    a[i] = _p.x; a[i + 1] = _p.y; a[i + 2] = _p.z;
  }
}
/** Faixa de envio de um fogo que anda (o mesmo objeto reaproveitado: o renderizador o altera ao juntar faixas). */
function pushRange(attr, r, i0, i1) {
  if (i1 <= i0) return;
  r.start = i0 * 3; r.count = (i1 - i0) * 3;
  if (!attr.updateRanges.includes(r)) attr.updateRanges.push(r);
  attr.needsUpdate = true;
}

export class FireSystem {
  constructor(app) {
    this.app = app;
    this.uniforms = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2() }, uLight: { value: 1 } };
    this.flames = makeMesh(FLAME_CAP, true, this.uniforms);
    this.smoke = makeMesh(SMOKE_CAP, false, this.uniforms);
    app.engine.scene.add(this.flames, this.smoke);
    // pool fixo de luzes (no orçamento da cena; só a intensidade muda)
    this.lights = [0, 1].map(() => {
      const l = new THREE.PointLight(0xff7a2a, 0, 10, 2);
      l.castShadow = false;
      l.userData.baseIntensity = 0;
      app.engine.scene.add(l);
      return l;
    });
    // clarão das explosões/foguetes: UMA luz fixa (no orçamento), só a intensidade muda
    this.flashL = new THREE.PointLight(0xffb070, 0, 22, 2);
    this.flashL.castShadow = false;
    this.flashL.userData.baseIntensity = 0;
    app.engine.scene.add(this.flashL);
    this._flash = null;
    const reg = () => { for (const l of [...this.lights, this.flashL]) app.scenes.ctx?.registerLight?.(l); };
    reg();
    app.scenes.on?.('loaded', reg);
    this.sounds = new FireSounds(app, 3);
    this.fires = [];      // [{ id, pos:[x,y,z], size, t0 }]
    this.tracked = new Map(); // id → { content, mats, state }
    this._key = '';
    this._t = 0;
    this._snd = 0;
    this.time = 0;
    // V9 (3.2a): fogos presos a um veículo: deslocamentos LOCAIS de cada partícula; _follow roda depois do gerente (11)
    this._followers = [];
    this._localF = new Float32Array(FLAME_CAP * 3);
    this._localS = new Float32Array(SMOKE_CAP * 3);
    this._full = false; // reconstruiu neste quadro: o envio é da lista inteira (sem faixas)
    app.engine.onUpdate(() => this._follow(), 13);
  }

  /** Clarão (explosão, disparo de foguete, molotov): a luz fixa acende e apaga em ~0,4 s. */
  flash(pos, strength = 1) {
    if (!pos) return;
    this.flashL.position.set(pos[0], pos[1] + 0.8, pos[2]);
    this._flash = { t: 0, s: Math.max(0.2, Math.min(3, strength)) };
  }

  /** Chamado quando uma entidade muda: sons de ignição / pavio. */
  onChange(e, before) {
    if (e.burn && !before?.burn) {
      const c = e.a ? [(e.a[0] + e.b[0]) / 2, (e.bottom || 0) + 1, (e.a[1] + e.b[1]) / 2] : e.position;
      playIgnite(this.app, c);
      if (e.burn.fuse) playHiss(this.app, c, e.burn.fuse / 1000);
    }
  }

  /** V9 (3.2a): veículo danificado SEM fogo: 1 = fumaça leve (PV ≤ 40%), 2 = crítico apagado (≤ 15%), 0 = nada. */
  _vehSmoke(e) {
    const it = e.interact;
    if (e.kind !== 'prop' || typeof it?.hp !== 'number' || e.burn || e.wreck || e.vehicle?.wreck) return 0;
    const r = it.hp / (it.maxHp || 100);
    if (r > SMOKE_HP) return 0;
    const meta = this.app.scenes.view(e.id)?.content?.userData.veh?.meta;
    if (!meta || meta.type === 'mount' || meta.type === 'board') return 0;
    return r <= VEH_CRIT ? 2 : 1;
  }

  /** V9 (3.2a): capô (fumaça e fogo) + cabine e traseira (queimando), no sistema do VEÍCULO. */
  _vehPoints(meta, smoke) {
    const sz = meta.size || [1.8, 1.5, 4], sp = meta.smoke || [0, 1, 1];
    const w = Math.max(0.25, Math.min(0.75, sz[0] * 0.3));
    const hood = { x: sp[0], y: sp[1], z: sp[2], r: w, h: 1.1 };
    if (smoke) return [hood];
    // chamas baixas, nascendo da lataria: dois focos no capô, a cabine e a traseira
    const hy = sp[1] - 0.14, dx = sz[0] * 0.2;
    return [{ x: -dx, y: hy, z: sp[2] - 0.1, r: w * 0.7, h: 0.7 }, { x: dx, y: hy, z: sp[2] - 0.45, r: w * 0.7, h: 0.7 },
      { x: 0, y: sz[1] * 0.66, z: -sz[2] * 0.04, r: w * 1.15, h: 0.8 }, { x: 0, y: sz[1] * 0.5, z: -sz[2] * 0.34, r: w * 0.9, h: 0.6 }];
  }

  _points(e, view) {
    // pontos de chama: objeto → topo do volume; parede/porta → ao longo do segmento
    const pts = [];
    // V5 (47): árvore/arbusto (desenhados pela floresta instanciada): o fogo começa no pé e sobe pela copa
    const rec = this.app.nature?.forest?.byEntity?.get(e.id);
    if (rec && e.burn) {
      const H = rec.realH || rec.H, x = rec.pos.x, y = rec.pos.y, z = rec.pos.z;
      const now = this.app.socket?.serverNow?.() ?? Date.now();
      const prog = Math.max(0, Math.min(1, (now - e.burn.t0) / Math.max(1, e.burn.dur)));
      if (rec.shrub) {
        const R = H * 0.45;
        for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; pts.push({ x: x + Math.cos(a) * R * 0.5, y: y + H * 0.25, z: z + Math.sin(a) * R * 0.5, r: Math.max(0.3, R * 0.7), h: H * 1.1 + 0.4 }); }
        return pts;
      }
      const cr = H * (rec.species === 'pine' ? 0.22 : 0.3);
      pts.push({ x, y: y + 0.15, z, r: 0.55, h: 1.4 });
      const front = Math.min(1, prog * 1.6);    // mesma frente do carvão no shader
      const top = prog > 0.85 ? 0.35 : front;   // no fim só sobra brasa embaixo
      for (let k = 0; k < 4; k++) {
        const hy = 0.25 + 0.6 * (k / 3);
        if (hy > top + 0.1) break;
        const a = k * 2.4 + 0.7, rr = cr * (1 - hy * 0.55) * 0.7;
        pts.push({ x: x + Math.cos(a) * rr, y: y + H * hy, z: z + Math.sin(a) * rr, r: Math.min(1.1, 0.45 + cr * 0.25), h: 1.2 + H * 0.12 });
      }
      return pts;
    }
    if (e.a && e.b) {
      const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
      const n = Math.max(1, Math.min(6, Math.round(len / 0.9)));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        pts.push({ x: e.a[0] + (e.b[0] - e.a[0]) * t, y: (e.bottom || 0) + 0.2 + (i % 2) * 0.6, z: e.a[1] + (e.b[1] - e.a[1]) * t, r: 0.65, h: 2.1 });
      }
      return pts;
    }
    let size = propRadius(e), top = e.position[1] + 0.5, cx = e.position[0], cz = e.position[2];
    if (view?.content) {
      _box.setFromObject(view.content);
      if (!_box.isEmpty()) { _box.getSize(_bs); _box.getCenter(_bc); size = Math.max(0.25, Math.min(4, Math.hypot(_bs.x, _bs.z) / 2)); top = _box.min.y + Math.min(_bs.y, 2) * 0.55; cx = _bc.x; cz = _bc.z; }
    }
    const n = Math.max(1, Math.min(5, Math.round(size * 1.6)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + 0.5, rr = n > 1 ? size * 0.45 : 0;
      pts.push({ x: cx + Math.cos(a) * rr, y: top, z: cz + Math.sin(a) * rr, r: Math.min(0.9, 0.35 + size * 0.25), h: 0.9 + size * 0.5 });
    }
    return pts;
  }

  _rebuild(list) {
    const fA = this.flames.geometry.attributes, sA = this.smoke.geometry.attributes;
    let nf = 0, ns = 0;
    // V5 (47): incêndio grande (muitas árvores) — menos chamas por ponto em vez de deixar focos sem fogo;
    // a lista vem do mais perto para o mais longe (se faltar, falta lá longe)
    let total = 0;
    for (const f of list) if (!f.smoke) total += f.pts.length;
    const nE = total > 60 ? 2 : 4;
    const nFl = Math.max(3, Math.min(18, Math.floor(FLAME_CAP / Math.max(1, total)) - 1 - nE));
    const nSm = Math.max(1, Math.min(5, Math.floor(SMOKE_CAP / Math.max(1, total))));

    this._followers.length = 0;
    for (const f of list) {
      const nf0 = nf, ns0 = ns;
      for (const p of f.pts) {
        const t0 = f.t0;
        const add = (kind, size, life, h, dx = 0, dy = 0, dz = 0) => {
          if (kind === 3) {
            if (ns >= SMOKE_CAP) return;
            if (f.veh) this._localS.set([p.x + dx, p.y + dy, p.z + dz], ns * 3);
            sA.aBase.setXYZ(ns, p.x + dx, p.y + dy, p.z + dz); sA.aP.setXYZW(ns, size, Math.random(), life, kind); sA.aT.setXY(ns, t0, h); ns++;
          } else {
            if (nf >= FLAME_CAP) return;
            if (f.veh) this._localF.set([p.x + dx, p.y + dy, p.z + dz], nf * 3);
            fA.aBase.setXYZ(nf, p.x + dx, p.y + dy, p.z + dz); fA.aP.setXYZW(nf, size, Math.random(), life, kind); fA.aT.setXY(nf, t0, h); nf++;
          }
        };
        if (f.smoke) {
          // V9 (3.2b): só danificado — 5 (leve) ou 18 (crítico apagado) rolos de fumaça no capô, sem chama nem brilho
          const crit = f.smoke === 2, n = crit ? 18 : 5, life = crit ? 3.6 : 3;
          for (let i = 0; i < n && ns < SMOKE_CAP; i++) {
            add(3, crit ? 1.2 : 0.75, life, crit ? 2.8 : 2.1, (Math.random() - 0.5) * 0.3, 0.05, (Math.random() - 0.5) * 0.3);
            sA.aP.setY(ns - 1, (i / n) * life / 37); // semente escolhida: os rolos saem em intervalos iguais (idade = fract((t + seed*37) / life))
          }
          continue;
        }
        add(2, p.r * 4.2, 1, 0, 0, -0.1, 0); // brilho
        const big = nFl < 18 ? Math.sqrt(18 / nFl) * 0.8 : 1;   // menos chamas → cada uma um pouco maior
        for (let i = 0; i < nFl; i++) add(0, p.r * (0.45 + Math.random() * 0.5) * big, 0.5 + Math.random() * 0.5, p.h, (Math.random() - 0.5) * p.r * 1.2, -0.05, (Math.random() - 0.5) * p.r * 1.2);
        for (let i = 0; i < nE; i++) add(1, 0.035, 1.6 + Math.random() * 1.4, p.h, (Math.random() - 0.5) * p.r, 0.2, (Math.random() - 0.5) * p.r);
        for (let i = 0; i < nSm; i++) add(3, p.r * 1.4, 3.5 + Math.random() * 2.5, 3.5 + p.h * 2, (Math.random() - 0.5) * p.r, p.h * 0.6, (Math.random() - 0.5) * p.r);
      }
      if (f.veh) {
        f.nf0 = nf0; f.nf1 = nf; f.ns0 = ns0; f.ns1 = ns;
        f.urF = { start: 0, count: 0 }; f.urS = { start: 0, count: 0 };
        f.c = new THREE.Vector3();
        for (const p of f.pts) { f.c.x += p.x / f.pts.length; f.c.y += p.y / f.pts.length; f.c.z += p.z / f.pts.length; }
        this._followers.push(f);
      }
    }
    for (const a of [fA.aBase, fA.aP, fA.aT, sA.aBase, sA.aP, sA.aT]) { a.clearUpdateRanges(); a.needsUpdate = true; }
    this._full = true;
    this.flames.geometry.instanceCount = nf;
    this.smoke.geometry.instanceCount = ns;

  }

  /** V9 (3.2a): escreve em aBase (mundo) as partículas locais de um fogo preso a um veículo e atualiza o centro dele. */
  _place(f, root) {
    const p = root.position, q = root.quaternion, sc = root.scale;
    f.px = p.x; f.py = p.y; f.pz = p.z; f.qx = q.x; f.qy = q.y; f.qz = q.z; f.qw = q.w;
    putWorld(this.flames.geometry.attributes.aBase, this._localF, f.nf0, f.nf1, p, q, sc);
    putWorld(this.smoke.geometry.attributes.aBase, this._localS, f.ns0, f.ns1, p, q, sc);
    if (f.own) { _p.copy(f.c).multiply(sc).applyQuaternion(q).add(p); f.own.pos[0] = _p.x; f.own.pos[1] = _p.y; f.own.pos[2] = _p.z; }
  }

  /** V9 (3.2a): por quadro, depois do gerente de veículos: fogo, luz e som acompanham o carro (só a faixa de quem andou). */
  _follow() {
    const L = this._followers;
    for (let i = 0; i < L.length; i++) {
      const f = L[i], root = this.app.scenes.view(f.id)?.root;
      if (!root) continue;
      const p = root.position, q = root.quaternion;
      if (Math.abs(p.x - f.px) < 1e-3 && Math.abs(p.y - f.py) < 1e-3 && Math.abs(p.z - f.pz) < 1e-3
        && Math.abs(q.x - f.qx) < 2e-4 && Math.abs(q.y - f.qy) < 2e-4 && Math.abs(q.z - f.qz) < 2e-4 && Math.abs(q.w - f.qw) < 2e-4) continue;
      this._place(f, root);
      const fa = this.flames.geometry.attributes.aBase, sa = this.smoke.geometry.attributes.aBase;
      if (this._full) { fa.needsUpdate = true; sa.needsUpdate = true; }
      else { pushRange(fa, f.urF, f.nf0, f.nf1); pushRange(sa, f.urS, f.ns0, f.ns1); }
      if (f.own) for (let k = 0; k < this.lights.length; k++) if (this.fires[k] === f.own) this.lights[k].position.set(f.own.pos[0], f.own.pos[1] + 0.8, f.own.pos[2]);
    }
    this._full = false;
  }

  // ------------------------------------------------------------ objetos queimando / queimados / quebrados
  _ownMats(rec, content) {
    if (rec.content === content && rec.mats) return;
    this._restore(rec);
    rec.content = content;
    rec.mats = [];
    content.traverse(o => {
      if (!o.isMesh || !o.material || Array.isArray(o.material)) return;
      const orig = o.material;
      const m = orig.clone();
      // clone() não copia os ganchos de shader (chuva/neve molhada, cel-shading, ferimentos...): sem eles o
      // clone vira OUTRO programa e o 1º quadro do fogo travava compilando (pedido 59)
      m.onBeforeCompile = orig.onBeforeCompile;
      m.customProgramCacheKey = orig.customProgramCacheKey;
      m.userData = { ...orig.userData, shared: false, destrClone: true };
      rec.mats.push({ mesh: o, orig, m, color: m.color?.clone(), emissive: m.emissive?.clone() });
      o.material = m;
    });
  }
  _restore(rec) {
    for (const x of rec.mats || []) { if (x.mesh.material === x.m) x.mesh.material = x.orig; x.m.dispose(); }
    rec.mats = null;
    rec.content = null;
  }
  _applyLook(view, e, rec, t) {
    const content = view.content;
    if (!content) return;
    const w = e.wreck?.s;
    // V5 (35): montaria morta fica deitada no chão (não some no entulho), mesmo as que "quebraram" antes desta versão
    const hide = (w === 'broken' || w === 'ash' || w === 'exploded' || w === 'crushed') && !/^mount:/.test(e.primitive || '');
    // V9 (3.2d): o que o pacote da água desenha (hidrante quebrado) é ele que esconde
    if (hide && !this.app.firewater?.ownsLook?.(e)) { content.visible = false; return; }
    if (!e.burn && w !== 'burnt') { if (rec.mats) this._restore(rec); return; }
    this._ownMats(rec, content);
    const now = this.app.socket?.serverNow?.() ?? Date.now();
    const prog = e.burn ? Math.min(1, (now - e.burn.t0) / Math.max(1, e.burn.dur)) : 1;
    const char = w === 'burnt' ? 1 : Math.min(0.9, prog * 1.2);
    const glow = e.burn ? (0.35 + 0.65 * Math.min(1, prog * 2)) * (0.75 + 0.25 * Math.sin(t * 7 + e.id.length)) : 0;
    const hot = view.content?.userData.veh ? 0.1 : 0.55; // V9 (3.2a): lataria chamusca, mas não acende inteira (pneu e roda ficavam laranja)
    for (const x of rec.mats) {
      if (x.color && x.m.color) x.m.color.copy(x.color).lerp(CHAR, char);
      if (x.m.emissive) { x.m.emissive.setRGB(1, 0.28, 0.04); x.m.emissiveIntensity = glow * hot; }
      if ('roughness' in x.m) x.m.roughness = Math.max(x.m.roughness, 0.6 + char * 0.4);
    }
  }

  update(dt, t) {
    const app = this.app;
    this.time += dt;
    const nowS = ((app.socket?.serverNow?.() ?? Date.now()) % 1e7) / 1000;
    this.uniforms.uTime.value = nowS;
    const wind = app.wind?.at?.(app.cameras.target.x, app.cameras.target.z);
    const wv = wind ? [wind.dir[0] * (wind.strength ?? 1), wind.dir[1] * (wind.strength ?? 1)] : (app.store.scene?.weather?.wind || [0.4, 0.1]);
    this.uniforms.uWind.value.set((wv[0] || 0) * 0.3, (wv[1] || 0) * 0.3);
    this.uniforms.uLight.value = 0.3 + 0.7 * (app.environment?.daylight ?? 1);
    this._t += dt;
    // a cada 0,25 s: quem queima, visibilidade (andares), aparência dos objetos
    if (this._t > 0.25) {
      this._t = 0;
      const ents = Object.values(app.store.scene?.entities || {});
      const list = [];
      const seen = new Set();
      for (const e of ents) {
        let smoke = 0;
        if (!e.burn && !e.wreck && !(smoke = this._vehSmoke(e))) continue;
        const view = app.scenes.view(e.id);
        if (!view) continue;
        const veh = view.content?.userData.veh?.meta || null;
        if (smoke) { // fora de `seen`: os materiais queimados voltam ao normal depois de apagar
          if (view.root.visible) list.push({ id: e.id, e, view, t0: 0, stage: 0, smoke, veh, pts: null });
          continue;
        }
        seen.add(e.id);
        if (e.kind === 'prop') {
          let rec = this.tracked.get(e.id);
          if (!rec) this.tracked.set(e.id, rec = {});
          this._applyLook(view, e, rec, t);
        }
        if (e.burn && view.root.visible) {
          const t0 = ((e.burn.t0 % 1e7) / 1000);
          // árvore/arbusto: as chamas sobem com a frente do fogo (refaz em 5 etapas)
          const veg = app.nature?.forest?.byEntity?.has(e.id);
          const stage = veg ? Math.floor(Math.max(0, Math.min(1, ((app.socket?.serverNow?.() ?? Date.now()) - e.burn.t0) / Math.max(1, e.burn.dur))) * 5) : 0;
          list.push({ id: e.id, e, view, t0, stage, smoke: 0, veh, pts: null });
        }
      }
      // do mais perto para o mais longe (se o orçamento de chamas acabar, falta lá longe)
      const fc0 = app.cameras.target;
      if (list.length > 1) list.sort((a, b) => Math.hypot(a.e.position[0] - fc0.x, a.e.position[2] - fc0.z) - Math.hypot(b.e.position[0] - fc0.x, b.e.position[2] - fc0.z));
      for (const [id, rec] of this.tracked) if (!seen.has(id)) {
        const v = app.scenes.view(id);
        if (v?.content && rec.mats) this._restore(rec);
        if (v?.content && !v.content.visible) v.content.visible = !(v.e.interact?.type === 'destructible' && v.e.interact.state === 'destroyed');
        this.tracked.delete(id);
      }
      // V9 (3.2a): a posição NUNCA entra na chave (o fogo piscaria); nível de fumaça e modelo de veículo carregado entram
      const key = list.map(f => f.id + ':' + f.t0 + ':' + f.stage + ':' + f.smoke + (f.veh ? 'v' : '')).sort().join('|');
      if (key !== this._key) {
        this._key = key;
        for (const f of list) {
          if (!f.veh) { f.pts = this._points(f.e, f.view); continue; }
          if (f.veh.type !== 'mount') { f.pts = this._vehPoints(f.veh, f.smoke); continue; }
          // montaria: os mesmos pontos de sempre, passados para o sistema dela
          const R = f.view.root;
          f.pts = this._points(f.e, f.view);
          _qi.copy(R.quaternion).invert();
          for (const p of f.pts) { _p.set(p.x, p.y, p.z).sub(R.position).applyQuaternion(_qi).divide(R.scale); p.x = _p.x; p.y = _p.y; p.z = _p.z; }
        }
        this._rebuild(list);
        // centro das chamas (parede/porta queimando: meio do segmento, não a ponta) — luz e som saem daqui
        this._own = [];
        for (const f of list) {
          if (f.smoke) { if (f.veh) this._place(f, f.view.root); continue; }
          const n = f.pts.length;
          let x = 0, y = 0, z = 0;
          for (const p of f.pts) { x += p.x; y += p.y; z += p.z; }
          const own = { id: f.id, pos: [x / n, y / n, z / n], size: n * f.pts[0].r };
          this._own.push(own);
          if (f.veh) { f.own = own; this._place(f, f.view.root); }
        }
      }
      // V5 (47): focos agregados do fogo na grama (mods/wildfire.js) entram nas mesmas 2 luzes e nos sons
      const extra = this.extra?.();
      this.fires = extra?.length ? (this._own || []).concat(extra) : (this._own || []);
      // luzes e sons: os incêndios mais próximos do foco
      const fc = app.cameras.target;
      this.fires.sort((a, b) => Math.hypot(a.pos[0] - fc.x, a.pos[2] - fc.z) - Math.hypot(b.pos[0] - fc.x, b.pos[2] - fc.z));
      this.sounds.sync(this.fires);
    }
    if (this._flash) {
      const f = this._flash;
      f.t += dt;
      const k = Math.exp(-f.t / 0.12);
      this.flashL.intensity = 90 * f.s * k;
      this.flashL.userData.baseIntensity = this.flashL.intensity;
      if (k < 0.02) { this._flash = null; this.flashL.intensity = 0; this.flashL.userData.baseIntensity = 0; }
    }
    // cintilação das luzes (só intensidade)
    this.lights.forEach((l, i) => {
      const f = this.fires[i];
      if (!f) { l.intensity = 0; l.userData.baseIntensity = 0; return; }
      l.position.set(f.pos[0], f.pos[1] + 0.8, f.pos[2]);
      // foco agregado de incêndio grande (f.range): luz mais forte e mais longe — poucas luzes, sem sombra
      const base = Math.min(f.range ? 24 : 14, 4 + f.size * 3);
      l.userData.baseIntensity = base;
      l.distance = Math.min(f.range || 16, 7 + f.size * 2);
      l.intensity = base * (0.75 + 0.15 * Math.sin(t * 13 + i * 3) + 0.1 * Math.sin(t * 23.7 + i));
    });
  }
}
