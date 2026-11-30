// Rastro de tinta sumi-e (V5, 41) nos golpes das armas japonesas (katana, wakizashi, tantō, ninjatō, nodachi,
// naginata, kusarigama…), como em Ghost of Yōtei / Ninja Gaiden: uma pincelada de tinta preta nasce da LÂMINA NA MÃO
// (pontos da arma presa pelo pacote D, lidos depois das matrizes do quadro), segue o arco do golpe, seca com falhas de
// pincel seco (cerdas) e se desfaz em respingos que caem e mancham o chão.
//  - Fita: malha dinâmica (amostras base→ponta da lâmina por quadro, suavizadas com Catmull-Rom); o shader faz o
//    contorno irregular, as cerdas, o afinamento da cauda e a erosão com o tempo. 6 fitas reaproveitadas.
//  - Respingos: UMA malha instanciada (256 gotas analíticas: voo com gravidade → mancha achatada no chão).
//  - Sem arma visível (classe sem arma, imagem 2D da arma): arco sintético na frente do peito.
// Nada é criado por golpe (pool); materiais pré-compilados na instalação; nenhum material visível muda de variante.
import * as THREE from 'three';
import { ANIMS, resolveAnim } from '../characters/anims.js'; // V8-W2 F: janela de corte pelo contato de cada animação

const MAX_RAW = 48;                      // amostras da lâmina por golpe
const SUB = 4;                            // subdivisões Catmull-Rom entre amostras
const MAX_V = (MAX_RAW - 1) * SUB + 1;    // pares de vértices da fita
const POOL = 6;                           // golpes ao mesmo tempo
const DROPS = 256;
const LIFE = 1.1;                        // s até o traço se desfazer (conta de cada pedaço, a cauda seca antes)
const STEEL_LIFE = 0.22;                 // W4 (44): rastro de aço (golpe de boneco com arma 3D) dura 0,22 s
const INNER = 0.5;                       // o pincel cobre da fração INNER da lâmina até um pouco além da ponta
// boneco pintado / PNG: quadros da animação em que a lâmina "corta" (do fim da preparação ao fim do golpe)
const RIG_WIN = { attack_slash: [3, 7], attack: [3, 7], attack_thrust: [3, 7], attack_overhead: [5, 10] };
// V8-W2 F: as animações de golpe do jogo (atk_sword, atk_heavy_sweep, atk_spear…) não estavam na lista acima; sem a
// janela o golpe ficava "preparando" até o fim e a fita nunca recebia amostras. A janela sai do contato da animação.
function cutWindow(anim) {
  const def = ANIMS[resolveAnim(anim)];
  if (!def || !def.frames || def.contact == null) return null;
  const f = def.frames - 1, c = def.contact;
  return [Math.max(0, Math.floor((c - 0.2) * f)), Math.min(f, Math.ceil((c + 0.15) * f))];
}

const NOISE = /* glsl */`
float inkH(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float inkN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(inkH(i), inkH(i + vec2(1.0, 0.0)), f.x), mix(inkH(i + vec2(0.0, 1.0)), inkH(i + vec2(1.0, 1.0)), f.x), f.y); }`;

const RIBBON_VERT = /* glsl */`
attribute vec4 aInfo;   // x = nascimento (s) · y = 0 base / 1 fio externo · z = comprimento do traço (m) · w = semente
uniform float uTime;
varying vec4 vInfo;
varying float vAge;
void main(){
  vInfo = aInfo;
  vAge = uTime - aInfo.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const RIBBON_FRAG = /* glsl */`
uniform vec3 uInk; uniform float uLen; uniform float uLife; uniform float uOpacity; uniform float uSteel;
varying vec4 vInfo;
varying float vAge;
${NOISE}
void main(){
  float s = vInfo.z, sd = vInfo.w;
  float u = clamp(s / max(uLen, 1e-3), 0.0, 1.0);         // 0 = cauda (começo do golpe) · 1 = cabeça
  float life = clamp(vAge / uLife, 0.0, 1.0);
  if (uSteel > 0.5) {
    // W4 (44): aço — fita lisa, fina e clara; some em uLife (0,22 s) pela idade de cada trecho; sem cerdas nem erosão
    float wfs = 0.05 + 0.3 * pow(sin(3.14159 * pow(u, 1.2)), 0.8);
    float vs = (vInfo.y - (1.0 - wfs)) / max(wfs, 1e-3);
    if (vs < 0.0) discard;
    float edge = smoothstep(0.0, 0.35, vs) * (1.0 - smoothstep(0.82, 1.0, vs));
    float as = edge * (1.0 - life) * (1.0 - life) * 0.9 * uOpacity;
    if (as < 0.05) discard;
    gl_FragColor = vec4(mix(uInk, vec3(1.0), 0.25 + 0.4 * vs), min(as, 0.95));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  // largura do pincel: crescente — fina nas pontas, cheia um pouco depois do meio
  float wf = 0.06 + 0.94 * pow(sin(3.14159 * pow(u, 1.36)), 0.7);
  float v = (vInfo.y - (1.0 - wf)) / max(wf, 1e-3);           // 0 = lado de dentro · 1 = fio de fora
  if (v < 0.0) discard;
  // fio de fora quase liso (leve ondulação), lado de dentro esfiapado
  float wob = inkN(vec2(s * 5.0 + sd, 0.5));
  float outer = 1.0 - smoothstep(0.935 - 0.07 * wob, 0.965 - 0.07 * wob, v);
  float inner = smoothstep(0.0, 0.12, v);
  // cerdas: listras compridas ao longo do traço ("branco voador" do pincel seco)
  float br = inkN(vec2(v * 36.0 + sd * 11.0, s * 2.4 + sd)) * 0.65 + inkN(vec2(v * 95.0 + sd * 5.0, s * 5.0)) * 0.35;
  float dryness = (1.0 - v) * 0.78 + (1.0 - smoothstep(0.0, 0.5, u)) * 0.45 + life * 0.3 - 0.27;
  float ink = smoothstep(dryness - 0.03, dryness + 0.03, br);
  // ao secar, o traço se parte em manchas (antes na cauda, que é mais velha) e some
  float ero = inkN(vec2(s * 3.2 + sd * 7.0, v * 1.6)) * 0.7 + inkN(vec2(s * 10.0 - sd, v * 4.5)) * 0.3;
  float keep = 1.0 - smoothstep(ero - 0.05, ero + 0.03, (life - 0.32) * 1.55);
  float a = outer * inner * ink * keep * uOpacity;
  if (a < 0.08) discard;
  // tinta diluída nas bordas (cinza), densa no miolo
  vec3 col = mix(uInk + vec3(0.08, 0.075, 0.085), uInk, smoothstep(0.1, 0.6, a));
  gl_FragColor = vec4(col, min(a * 1.3, 0.97));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const DROP_VERT = /* glsl */`
attribute vec4 aA;   // posição inicial, nascimento
attribute vec4 aB;   // velocidade, vida
attribute vec4 aC;   // tamanho, semente, altura do chão, —
attribute vec3 aD;   // cor da tinta
uniform float uTime;
varying vec2 vUv; varying float vFade; varying float vLand; varying float vSeed; varying vec3 vInk;
void main(){
  vUv = position.xy + 0.5; vSeed = aC.y; vInk = aD;
  float age = uTime - aA.w;
  if (age < 0.0 || age > aB.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vFade = 0.0; vLand = 0.0; return; }
  const float g = -9.8;
  vec3 p0 = aA.xyz, v = aB.xyz;
  float dy = max(p0.y - aC.z, 0.0);
  float tl = (v.y + sqrt(max(v.y * v.y - 2.0 * g * dy, 0.0))) / -g;  // quando bate no chão
  float ta = min(age, tl);
  vec3 p = p0 + v * ta + vec3(0.0, 0.5 * g * ta * ta, 0.0);
  vLand = step(tl, age);
  vFade = 1.0 - smoothstep(aB.w * 0.65, aB.w, age);
  float sz = aC.x;
  vec3 world;
  if (vLand > 0.5) {
    float grow = 1.0 + 1.4 * smoothstep(0.0, 0.07, age - tl);          // espalha ao bater
    float c = cos(aC.y * 6.28), s = sin(aC.y * 6.28);
    vec2 q = mat2(c, s, -s, c) * position.xy;
    world = vec3(p.x, aC.z + 0.012, p.z) + vec3(q.x, 0.0, q.y) * sz * 2.4 * grow;
  } else {
    vec3 vel = v + vec3(0.0, g * ta, 0.0);
    vec3 axis = normalize(vel + vec3(0.0, 1e-4, 0.0));
    vec3 toCam = normalize(cameraPosition - p);
    vec3 side = normalize(cross(axis, toCam) + vec3(1e-5, 0.0, 0.0));
    float st = clamp(length(vel) * 0.35, 1.0, 3.5);                    // gota esticada pela velocidade
    world = p + side * position.x * sz + axis * position.y * sz * st;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const DROP_FRAG = /* glsl */`
varying vec2 vUv; varying float vFade; varying float vLand; varying float vSeed; varying vec3 vInk;
${NOISE}
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float ang = atan(p.y, p.x);
  float rim = 0.62 + vLand * (0.16 * inkN(vec2(ang * 2.2 + vSeed * 40.0, vSeed)) + 0.1 * sin(ang * 7.0 + vSeed * 30.0));
  float a = 1.0 - smoothstep(rim - 0.12, rim, r);
  // mancha no chão: gotinhas satélites em volta
  if (vLand > 0.5) for (int i = 0; i < 4; i++) {
    float an = vSeed * 50.0 + float(i) * 1.7, d = 0.72 + 0.2 * inkH(vec2(vSeed, float(i)));
    vec2 c = vec2(cos(an), sin(an)) * d;
    a = max(a, 1.0 - smoothstep(0.07, 0.12, length(p - c)));
  }
  a *= vFade;
  if (a < 0.03) discard;
  gl_FragColor = vec4(vInk + vec3(0.06) * (1.0 - a), a * 0.95);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const _B = new THREE.Vector3(), _T = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Vector3();
const _q0 = new THREE.Vector3(), _q1 = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

/** Catmull-Rom (uniforme) entre p1 e p2. */
function cr(out, p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  out.x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
  out.y = 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
  out.z = 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
  return out;
}

class Ribbon {
  constructor(material) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(MAX_V * 2 * 3);
    this.info = new Float32Array(MAX_V * 2 * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aInfo', new THREE.BufferAttribute(this.info, 4).setUsage(THREE.DynamicDrawUsage));
    const idx = new Uint16Array((MAX_V - 1) * 6);
    for (let i = 0; i < MAX_V - 1; i++) { const a = i * 2, o = i * 6; idx[o] = a; idx[o + 1] = a + 1; idx[o + 2] = a + 2; idx[o + 3] = a + 1; idx[o + 4] = a + 3; idx[o + 5] = a + 2; }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.geo = g;
    this.mat = material;
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
    this.mesh.visible = false;
    this.mesh.userData.noPick = true;
    this.mesh.userData.noAO = true;
    this.B = []; this.T = []; this.t = [];
    for (let i = 0; i < MAX_RAW; i++) { this.B.push(new THREE.Vector3()); this.T.push(new THREE.Vector3()); this.t.push(0); }
    this.n = 0;
    this.busy = false;
    this.seed = Math.random() * 100;
  }
}

export class InkTrails {
  /** app: precisa de engine, vfx.root (fora do AO/SSR), arms.attachments (arma na mão) e scenes.warmObject. */
  constructor(app) {
    this.app = app;
    this.time = 0;
    this.root = new THREE.Group();
    this.root.name = 'tinta-sumie';
    this.root.userData.noPick = true;
    this.root.userData.noAO = true;
    this.root.userData.noDepth = true;
    (app.vfx?.root || app.engine.scene).add(this.root);
    const base = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uInk: { value: new THREE.Color(0x0b0a0c) }, uLen: { value: 1 }, uLife: { value: LIFE }, uOpacity: { value: 1 }, uSteel: { value: 0 } },
      vertexShader: RIBBON_VERT, fragmentShader: RIBBON_FRAG,
      // grava profundidade: a névoa/atmosfera e o DoF tratam a tinta pela distância dela (sem isso a névoa do céu
      // atrás pintava o traço de azul-acinzentado); o que é quase transparente é descartado no shader
      transparent: true, depthWrite: true, side: THREE.DoubleSide, forceSinglePass: true,
    });
    this.ribbons = [];
    for (let i = 0; i < POOL; i++) {
      const m = i === 0 ? base : base.clone(); // mesmo programa; uniforms próprios (cor, comprimento)
      m.uniforms.uTime = base.uniforms.uTime;   // relógio compartilhado
      const r = new Ribbon(m);
      this.ribbons.push(r);
      this.root.add(r.mesh);
    }
    this._uTime = base.uniforms.uTime;
    // respingos
    const quad = new THREE.PlaneGeometry(1, 1);
    const dg = new THREE.InstancedBufferGeometry();
    dg.index = quad.index;
    dg.setAttribute('position', quad.getAttribute('position'));
    this.dA = new Float32Array(DROPS * 4); this.dB = new Float32Array(DROPS * 4); this.dC = new Float32Array(DROPS * 4); this.dD = new Float32Array(DROPS * 3);
    for (let i = 0; i < DROPS; i++) { this.dA[i * 4 + 3] = -999; this.dB[i * 4 + 3] = 0.001; }
    this.attrs = [['aA', this.dA, 4], ['aB', this.dB, 4], ['aC', this.dC, 4], ['aD', this.dD, 3]].map(([n, a, s]) => { const at = new THREE.InstancedBufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage); dg.setAttribute(n, at); return at; });
    dg.instanceCount = DROPS;
    this.dropMat = new THREE.ShaderMaterial({
      uniforms: { uTime: this._uTime },
      vertexShader: DROP_VERT, fragmentShader: DROP_FRAG,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    });
    this.drops = new THREE.Mesh(dg, this.dropMat);
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 13;
    this.drops.visible = false;
    this.drops.userData.noPick = true;
    this.root.add(this.drops);
    this.dropNext = 0;
    this.dropsUntil = -1;
    this.dropsDirty = false;
    this.active = [];   // golpes sendo capturados: { r, tokenId, t0, t1, mode, synth, ground, lastT, seenTip }
    this.stats = { strokes: 0, samples: 0, drops: 0, fallback: 0 };
  }

  /** Pré-compila os 2 programas (fita e respingos) no alvo HDR, antes do 1º golpe. */
  warm() {
    const w = this.app.scenes?.warmObject;
    if (!w) return Promise.resolve();
    const g = new THREE.Group();
    // fantasmas visíveis (o compile só olha o que está visível)
    for (const o of [this.ribbons[0].mesh, this.drops]) { const p = new THREE.Mesh(o.geometry, o.material); p.frustumCulled = false; g.add(p); }
    g.position.copy(this.app.engine.camera.position);
    return Promise.resolve(this.app.scenes.warmObject(g)).catch(() => { });
  }

  get enabled() { return this.app.engine?.settings?.inkTrails !== false; }

  _ribbon() {
    let r = this.ribbons.find(x => !x.busy);
    if (!r) { r = this.ribbons.reduce((a, b) => (a.endAt < b.endAt ? a : b)); this.active = this.active.filter(s => s.r !== r); }
    r.busy = true; r.n = 0; r.seed = Math.random() * 100; r.len = 0;
    r.mat.uniforms.uSteel.value = 0; r.mat.uniforms.uLife.value = LIFE; // W4 (44): volta ao modo tinta
    r.geo.setDrawRange(0, 0);
    r.mesh.visible = true;
    return r;
  }

  /**
   * Golpe com a arma na mão do token (todos os clientes, pelo efeito 'weapon/swing').
   * o: { dur (s, animação inteira), contact (s), style, color, targetPoint, steel }
   * W4 (44): steel = rastro de aço (liso, fino, claro, 0,22 s, sem gotas) no mesmo shader (uniform uSteel).
   */
  swing(tokenId, o = {}) {
    if (!this.enabled) return false;
    const view = this.app.scenes.view(tokenId);
    if (!view) return false;
    const dur = Math.max(0.2, o.dur || 0.5), contact = Math.max(0.05, o.contact ?? dur * 0.45);
    const r = this._ribbon();
    const steel = !!o.steel;
    r.mat.uniforms.uInk.value.set(o.color || (steel ? '#e8f0ff' : '#0b0a0c'));
    r.mat.uniforms.uSteel.value = steel ? 1 : 0;
    r.mat.uniforms.uLife.value = steel ? STEEL_LIFE : LIFE;
    const now = this.time;
    const s = {
      r, tokenId, steel, style: o.style || 'slash', blade: true, seen: false, tMax: now + dur + 1.2,
      t0: now + Math.max(0, contact - 0.17 * dur), t1: now + contact + 0.28 * dur,
      ground: view.displayPos.y, synth: null, color: r.mat.uniforms.uInk.value.clone(),
      target: o.targetPoint ? new THREE.Vector3(...o.targetPoint) : null, scale: Math.max(0.7, Math.min(1.6, view.e.size?.[0] ?? 1)),
    };
    r.endAt = s.tMax + (steel ? STEEL_LIFE : LIFE) + 0.3;
    this.active.push(s);
    this.stats.strokes++;
    return true;
  }

  /**
   * Pincelada sintética (sem lâmina para seguir): habilidades de classe, arma em imagem 2D.
   * o: { center:[x,y,z], dir:[x,z] ou [x,y,z], style, radius, color, delay, dur, ground }
   */
  arc(o = {}) {
    if (!this.enabled) return false;
    const r = this._ribbon();
    r.mat.uniforms.uInk.value.set(o.color || '#0b0a0c');
    const c = new THREE.Vector3(...(o.center || [0, 1, 0]));
    const d = new THREE.Vector3(o.dir?.[0] ?? 1, 0, o.dir?.length === 3 ? o.dir[2] : (o.dir?.[1] ?? 0));
    if (d.lengthSq() < 1e-6) d.set(1, 0, 0);
    d.normalize();
    const now = this.time + (o.delay || 0), dur = o.dur || 0.2;
    const s = { r, tokenId: null, style: o.style || 'slash', t0: now, t1: now + dur, ground: o.ground ?? c.y - 1.1, color: r.mat.uniforms.uInk.value.clone(), scale: 1,
      synth: { c, d, R: o.radius || 1.2, tilt: (o.tilt ?? (Math.random() - 0.5) * 0.7) + 0.35, flip: o.flip ?? (Math.random() < 0.5 ? 1 : -1) } };
    r.endAt = s.t1 + LIFE + 0.3;
    this.active.push(s);
    this.stats.strokes++;
    return true;
  }

  /** Base e ponta (mundo) do arco sintético no instante k ∈ [0,1]. */
  _synthAt(s, k, B, T) {
    const { c, d, R, tilt, flip } = s.synth;
    const e = 1 - Math.pow(1 - k, 2.2);
    const side = _w.set(-d.z, 0, d.x).multiplyScalar(flip);
    if (s.style === 'thrust') {
      T.copy(c).addScaledVector(d, R * (0.35 + 1.05 * e));
      B.copy(T).addScaledVector(d, -R * 0.55);
      return;
    }
    if (s.style === 'overhead') {
      const a = THREE.MathUtils.lerp(1.95, -0.6, e);
      _v.copy(_up).multiplyScalar(Math.sin(a)).addScaledVector(d, Math.cos(a)).addScaledVector(side, 0.12);
    } else {
      const a = THREE.MathUtils.lerp(1.45, -1.45, e);
      const sx = _m.copy(side).multiplyScalar(Math.cos(tilt)).addScaledVector(_up, Math.sin(tilt));
      _v.copy(d).multiplyScalar(Math.cos(a)).addScaledVector(sx, Math.sin(a));
    }
    T.copy(c).addScaledVector(_v, R);
    B.copy(c).addScaledVector(_v, R * 0.32);
  }

  /** Base e ponta da lâmina da arma na mão (mundo). false = sem arma 3D visível. */
  _bladeAt(s, B, T) {
    const it = this.app.arms?.attachments?.get?.(s.tokenId);
    const h = it?.holder;
    if (!h?.parent || h.userData.sprite || !h.userData.tip) return false;
    const ud = h.userData;
    T.copy(ud.tip);
    if (ud.bladeBase) B.copy(ud.bladeBase);
    else B.copy(ud.grip || _v.set(0, 0, 0)).lerp(ud.tip, 0.22);
    // o pincel: da parte de fora da lâmina até um pouco além da ponta
    _v.copy(T).sub(B);
    B.addScaledVector(_v, INNER);
    T.addScaledVector(_v, 0.12);
    B.applyMatrix4(h.matrixWorld); T.applyMatrix4(h.matrixWorld);
    return true;
  }

  /**
   * Fase do golpe pela própria animação: 0 = preparando, 1 = cortando (captura), 2 = acabou, -1 = sem como saber (usa o
   * tempo). Boneco/PNG: quadro pintado atual (a lâmina segue o quadro); imagem/modelo: o balanço procedural da arma.
   */
  _phase(s) {
    const v = this.app.scenes.view(s.tokenId);
    const ctl = v?.custom?.controller, H = ctl?._hf;
    if (H && ctl.handLocal) {
      const w = RIG_WIN[H.anim] || cutWindow(H.anim);
      if (!w) return s.seen ? 2 : -1; // animação sem golpe: segue o relógio do golpe
      s.seen = true;
      return H.frame < w[0] ? 0 : H.frame <= w[1] ? 1 : 2;
    }
    const sw = this.app.arms?.attachments?.get?.(s.tokenId)?.swing;
    if (sw) { s.seen = true; const k = sw.t / Math.max(1e-3, sw.dur); return k < 0.33 ? 0 : 1; }
    return s.seen ? 2 : -1;
  }

  /** Por quadro, DEPOIS das matrizes (engine.preRender): amostra a lâmina e refaz as fitas que mudaram. */
  update(dt) {
    this.time += Math.min(dt, 0.1);
    this._uTime.value = this.time;
    const now = this.time;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const s = this.active[i];
      let ph = s.blade && !s.synth ? this._phase(s) : -1;
      if (ph === -1 && now < s.t0) continue;
      if (ph === 0) { if (now > s.tMax) ph = 2; else continue; }
      const k = Math.min(1, (now - s.t0) / Math.max(1e-3, s.t1 - s.t0));
      let ok = false;
      if (s.synth) { this._synthAt(s, k, _B, _T); ok = true; }
      else if (this._bladeAt(s, _B, _T)) ok = true;
      else if (!s.r.n) { // sem arma 3D: vira pincelada sintética na frente do peito
        const v = this.app.scenes.view(s.tokenId);
        if (v) {
          const h = v.e.size?.[1] ?? 1.6, c = v.displayPos.clone().add(_v.set(0, h * 0.55, 0));
          let d = s.target ? s.target.clone().sub(c).setY(0) : new THREE.Vector3(Math.cos(v.e.facing || 0), 0, Math.sin(v.e.facing || 0));
          if (d.lengthSq() < 1e-4) d.set(1, 0, 0);
          s.synth = { c, d: d.normalize(), R: 1.15 * s.scale, tilt: (Math.random() - 0.5) * 0.7 + 0.35, flip: Math.random() < 0.5 ? 1 : -1 };
          this.stats.fallback++;
          this._synthAt(s, k, _B, _T); ok = true;
        }
      }
      if (ok && ph !== 2) this._push(s, _B, _T, now);
      if (ph === 2 || (ph === -1 && k >= 1) || now > s.tMax) { this._finish(s); this.active.splice(i, 1); }
    }
    // fitas que já sumiram voltam ao pool
    for (const r of this.ribbons) if (r.busy && !this.active.some(s => s.r === r) && now > r.endAt) { r.busy = false; r.mesh.visible = false; r.geo.setDrawRange(0, 0); }
    if (this.dropsDirty) { for (const a of this.attrs) a.needsUpdate = true; this.dropsDirty = false; }
    this.drops.visible = now < this.dropsUntil;
  }

  _push(s, B, T, now) {
    const r = s.r;
    if (r.n >= MAX_RAW) return;
    if (r.n > 0) {
      const j = r.n - 1;
      if (r.T[j].distanceToSquared(T) < 0.0002 && r.B[j].distanceToSquared(B) < 0.0002) return; // quadro pintado repetido
      // gotas arrancadas da ponta quando a lâmina corre
      const dtt = Math.max(1e-3, now - r.t[j]);
      const sp = _q0.copy(T).sub(r.T[j]).divideScalar(dtt);
      if (!s.steel && sp.length() > 3 && Math.random() < 0.8) for (let q = 0; q < 2; q++) this._drop(_q1.copy(T).lerp(B, Math.random() * 0.3), _w.copy(sp).multiplyScalar(0.25 + Math.random() * 0.2).add(_m.set((Math.random() - 0.5) * 0.8, Math.random() * 0.8, (Math.random() - 0.5) * 0.8)), s, 0.022 + Math.random() * 0.03, 1 + Math.random() * 0.6);
    }
    r.B[r.n].copy(B); r.T[r.n].copy(T); r.t[r.n] = now;
    r.n++;
    this.stats.samples++;
    this._rebuild(r);
  }

  /**
   * Malha da fita: superfície varrida pela lâmina (do terço de fora até um pouco além da ponta), suavizada com
   * Catmull-Rom — o fio externo é o caminho da ponta. A largura é a parte da lâmina perpendicular ao movimento; lâmina
   * andando na própria direção (estocada) ganha largura de lado, virada para a câmera.
   */
  _rebuild(r) {
    const n = r.n;
    if (n < 2) { r.geo.setDrawRange(0, 0); return; }
    const P = r.pos, I = r.info;
    let k = 0, len = 0;
    const get = (arr, i) => arr[Math.max(0, Math.min(n - 1, i))];
    const last = (n - 1) * SUB;
    for (let i = 0; i <= last; i++) {
      const seg = Math.min(n - 2, Math.floor(i / SUB)), t = i / SUB - seg;
      const tb = cr(_q0, get(r.B, seg - 1), get(r.B, seg), get(r.B, seg + 1), get(r.B, seg + 2), t);
      const tt = cr(_q1, get(r.T, seg - 1), get(r.T, seg), get(r.T, seg + 1), get(r.T, seg + 2), t);
      _m.copy(get(r.T, seg + 1)).sub(get(r.T, seg));
      _w.copy(tb).sub(tt);
      const bl = _w.length();
      if (_m.lengthSq() > 1e-8) {
        _m.normalize();
        _w.addScaledVector(_m, -_w.dot(_m));
        if (_w.length() < bl * 0.35) {
          _w.copy(this.app.engine.camera.position).sub(tt).cross(_m);
          if (_w.lengthSq() < 1e-8) _w.set(0, 1, 0);
          _w.normalize().multiplyScalar(bl * 0.45);
        }
      }
      if (i > 0) { const o = (k - 2) * 3; len += Math.hypot(tt.x - P[o + 3], tt.y - P[o + 4], tt.z - P[o + 5]); }
      const time = r.t[seg] + (r.t[Math.min(n - 1, seg + 1)] - r.t[seg]) * t;
      // dentro (para o cabo) e fio externo (ponta)
      P[k * 3] = tt.x + _w.x; P[k * 3 + 1] = tt.y + _w.y; P[k * 3 + 2] = tt.z + _w.z;
      I[k * 4] = time; I[k * 4 + 1] = 0; I[k * 4 + 2] = len; I[k * 4 + 3] = r.seed;
      k++;
      P[k * 3] = tt.x; P[k * 3 + 1] = tt.y; P[k * 3 + 2] = tt.z;
      I[k * 4] = time; I[k * 4 + 1] = 1; I[k * 4 + 2] = len; I[k * 4 + 3] = r.seed;
      k++;
    }
    r.len = len;
    r.mat.uniforms.uLen.value = Math.max(0.05, len);
    const ap = r.geo.attributes.position, ai = r.geo.attributes.aInfo;
    ap.clearUpdateRanges(); ap.addUpdateRange(0, k * 3); ap.needsUpdate = true;
    ai.clearUpdateRanges(); ai.addUpdateRange(0, k * 4); ai.needsUpdate = true;
    r.geo.setDrawRange(0, (k / 2 - 1) * 6);
  }

  /** Fim da captura: o traço se desfaz em respingos que caem ao longo do arco. */
  _finish(s) {
    const r = s.r;
    r.endAt = this.time + (s.steel ? STEEL_LIFE : LIFE) + 0.15; // a fita volta ao pool assim que o último pedaço secar
    if (r.n < 2 || s.steel) return; // W4 (44): aço não solta gotas de tinta
    const dens = Math.max(0.3, this.app.engine?.settings?.particles ?? 1);
    const N = Math.round(22 * dens);
    for (let i = 0; i < N; i++) {
      const j = Math.floor(Math.pow(Math.random(), 0.6) * (r.n - 1)) + (Math.random() < 0.5 ? 1 : 0);
      const a = r.B[Math.min(r.n - 1, j)], b = r.T[Math.min(r.n - 1, j)];
      _v.copy(a).lerp(b, 0.55 + Math.random() * 0.45);
      _w.set((Math.random() - 0.5) * 1.2, Math.random() * 1.1, (Math.random() - 0.5) * 1.2);
      this._drop(_v, _w, s, 0.02 + Math.random() * 0.045, 1.6 + Math.random() * 1.2, 0.12 + Math.random() * 0.4);
    }
  }

  _drop(p, vel, s, size, life, delay = 0) {
    const i = this.dropNext; this.dropNext = (i + 1) % DROPS;
    const t = this.time + delay;
    this.dA.set([p.x, p.y, p.z, t], i * 4);
    this.dB.set([vel.x, vel.y, vel.z, life], i * 4);
    this.dC.set([size, Math.random(), s.ground ?? p.y - 1.1, 0], i * 4);
    const c = s.color; this.dD.set([c.r, c.g, c.b], i * 3);
    this.dropsUntil = Math.max(this.dropsUntil, t + life + 0.05);
    this.dropsDirty = true;
    this.stats.drops++;
  }

  dispose() {
    for (const r of this.ribbons) { r.geo.dispose(); r.mat.dispose(); }
    this.drops.geometry.dispose(); this.dropMat.dispose();
    this.root.removeFromParent();
  }
}
