// Efeitos locais de água (sem sincronizar — cada cliente calcula igual a partir das posições):
// gotas pingando de tokens molhados / respingos (um único THREE.Points) e anéis de ondulação
// na superfície ao nadar/cair na água (um único InstancedMesh). Nada de luzes; 2 draw calls no total.
import * as THREE from 'three';

const MAX_DROPS = 420;
const MAX_RINGS = 40;

const DROP_VERT = /* glsl */`
attribute float aAlpha;
attribute float aSize;
varying float vAlpha;
uniform float uScale;
void main() {
  vAlpha = aAlpha;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
}`;
const DROP_FRAG = /* glsl */`
uniform vec3 uColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  c.x *= 2.2; // gota alongada na vertical
  float d = length(c);
  if (d > 0.5 || vAlpha <= 0.0) discard;
  float a = smoothstep(0.5, 0.15, d) * vAlpha;
  gl_FragColor = vec4(uColor * (0.75 + 0.5 * (0.5 - c.y)), a);
}`;

export class WaterFx {
  constructor(app) {
    this.app = app;
    const scene = app.engine.scene;
    // ---- gotas
    this.n = 0;
    this.px = new Float32Array(MAX_DROPS); this.py = new Float32Array(MAX_DROPS); this.pz = new Float32Array(MAX_DROPS);
    this.vx = new Float32Array(MAX_DROPS); this.vy = new Float32Array(MAX_DROPS); this.vz = new Float32Array(MAX_DROPS);
    this.life = new Float32Array(MAX_DROPS); this.floor = new Float32Array(MAX_DROPS); this.size = new Float32Array(MAX_DROPS);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(MAX_DROPS * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(MAX_DROPS), 1).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(MAX_DROPS), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('aAlpha', this.alphaAttr);
    g.setAttribute('aSize', this.sizeAttr);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.dropMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0.75, 0.86, 1.0) }, uScale: { value: 400 } },
      vertexShader: DROP_VERT, fragmentShader: DROP_FRAG, transparent: true, depthWrite: false,
    });
    this.drops = new THREE.Points(g, this.dropMat);
    this.drops.frustumCulled = false;
    this.drops.renderOrder = 6;
    this.drops.visible = false;
    Object.assign(this.drops.userData, { noAO: true, noDepth: true, noPick: true });
    scene.add(this.drops);

    // ---- anéis
    const rg = new THREE.RingGeometry(0.82, 1, 40, 1);
    rg.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    this.rings = new THREE.InstancedMesh(rg, this.ringMat, MAX_RINGS);
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.setColorAt(0, new THREE.Color(0, 0, 0));
    this.rings.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.rings.frustumCulled = false;
    this.rings.renderOrder = 4;
    this.rings.count = 0;
    Object.assign(this.rings.userData, { noAO: true, noDepth: true, noPick: true });
    scene.add(this.rings);
    this.ringList = []; // { x, y, z, r0, r1, t, dur, a, e }
    this._m = new THREE.Matrix4();
    this._c = new THREE.Color();
    this.light = 1;
  }

  /** Uma gota/respingo. */
  drop(x, y, z, vx, vy, vz, floor, size = 1, life = 1.4) {
    const i = this.next;
    this.next = (this.next + 1) % MAX_DROPS;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.floor[i] = floor; this.life[i] = life; this.size[i] = size;
    this.drops.visible = true;
  }

  /** Anel de ondulação na superfície (y é recalculado com a onda se `water` for dado). */
  ring(x, y, z, { r0 = 0.25, r1 = 1.4, dur = 1.4, alpha = 0.55, water = null } = {}) {
    if (this.ringList.length >= MAX_RINGS) this.ringList.shift();
    this.ringList.push({ x, y, z, r0, r1, t: 0, dur, a: alpha, e: water });
  }

  /** Respingo ao cair/entrar na água. */
  splash(x, y, z, strength = 1, water = null) {
    const k = Math.max(0.2, Math.min(2, strength));
    const n = Math.round(14 + 34 * k);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 0.35 * k;
      const sp = (0.6 + Math.random() * 1.6) * k;
      this.drop(x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, Math.cos(a) * sp * 0.6, 1.8 * k + Math.random() * 2.6 * k, Math.sin(a) * sp * 0.6, y - 0.05, 1.3 + Math.random(), 1.6);
    }
    this.ring(x, y, z, { r0: 0.3, r1: 1.6 + k, dur: 1.6, alpha: 0.75, water });
    this.ring(x, y, z, { r0: 0.1, r1: 0.9 + k * 0.6, dur: 1.1, alpha: 0.6, water });
  }

  update(dt, world) {
    // gotas
    if (this.drops.visible) {
      const pos = this.posAttr.array, al = this.alphaAttr.array, sz = this.sizeAttr.array;
      let alive = 0;
      for (let i = 0; i < MAX_DROPS; i++) {
        if (this.life[i] <= 0) { al[i] = 0; continue; }
        this.life[i] -= dt;
        this.vy[i] -= 9.8 * dt;
        this.px[i] += this.vx[i] * dt; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt;
        if (this.py[i] < this.floor[i] && this.vy[i] < 0) this.life[i] = 0;
        if (this.life[i] <= 0) { al[i] = 0; continue; }
        alive++;
        pos[i * 3] = this.px[i]; pos[i * 3 + 1] = this.py[i]; pos[i * 3 + 2] = this.pz[i];
        al[i] = Math.min(1, this.life[i] * 3) * 0.85;
        sz[i] = this.size[i];
      }
      this.posAttr.needsUpdate = this.alphaAttr.needsUpdate = this.sizeAttr.needsUpdate = true;
      if (!alive) this.drops.visible = false;
      const h = this.app.engine.renderer.domElement.height || 900;
      this.dropMat.uniforms.uScale.value = h * 0.045;
      this.dropMat.uniforms.uColor.value.setRGB(0.75, 0.86, 1.0).multiplyScalar(0.35 + 0.65 * this.light);
    }
    // anéis
    const L = this.ringList;
    if (L.length || this.rings.count) {
      let k = 0;
      for (let i = L.length - 1; i >= 0; i--) { L[i].t += dt; if (L[i].t >= L[i].dur) L.splice(i, 1); }
      for (const r of L) {
        const f = r.t / r.dur;
        const rad = r.r0 + (r.r1 - r.r0) * (1 - (1 - f) * (1 - f));
        let y = r.y;
        if (r.e && world) y = r.e.position[1] + world.wave(r.e, r.x, r.z).y;
        this._m.makeScale(rad, 1, rad).setPosition(r.x, y + 0.03, r.z);
        this.rings.setMatrixAt(k, this._m);
        const a = r.a * (1 - f) * (0.4 + 0.6 * this.light);
        this.rings.setColorAt(k, this._c.setRGB(a * 0.9, a * 0.95, a));
        k++;
      }
      this.rings.count = k;
      this.rings.instanceMatrix.needsUpdate = true;
      if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    this.drops.removeFromParent(); this.drops.geometry.dispose(); this.dropMat.dispose();
    this.rings.removeFromParent(); this.rings.geometry.dispose(); this.ringMat.dispose(); this.rings.dispose();
  }
}
