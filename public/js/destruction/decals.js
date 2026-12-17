// Camada persistente de decalques da cena (entidade 'decals'): sangue (respingos, gotas, poças,
// escorridos na parede), queimados, cacos de vidro, cinzas e lascas. Tudo numa InstancedMesh só
// (1 draw call), com atlas procedural e shader que faz o sangue secar/escurecer com o relógio do
// servidor (e sumir, se o mestre quiser) — como a neve acumulada.
import * as THREE from 'three';
import { DECAL, DECAL_MAX, levelOf, rng, isBloodDecal } from './rules.js';
import { moldMaterial, addTexture } from './warm.js';

/**
 * V9 (1.4e): rastro de quem anda muito ferido (blood.js, 'gore.add') é gravado com flag 2 e some sozinho: vive TRAIL_LIFE_MS e
 * desaparece com fade nos últimos TRAIL_FADE_MS. Poças de morte, respingos de golpe e o que o mestre controla (flag 0/1) NÃO mudam.
 */
export const TRAIL_LIFE_MS = 90000;
export const TRAIL_FADE_MS = 30000;
let _atlas = null;
/** Atlas 4×4 (células de 256 px): 0-3 respingos, 4-5 gotas, 6 poça, 7 escorrido, 8-9 queimado, 10-11 vidro, 12 cinzas, 13 lascas,
 *  14 rastro direcional (jato em alta velocidade, +x = sentido do golpe), 15 respingo com pedaços (explosão/desmembramento). */
function atlas() {
  if (_atlas) return _atlas;
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S * 4;
  const g = c.getContext('2d');
  const R = rng(7331);
  const cell = (i, fn) => { g.save(); g.translate((i % 4) * S, Math.floor(i / 4) * S); g.beginPath(); g.rect(0, 0, S, S); g.clip(); fn(); g.restore(); };
  const blob = (x, y, r, wob = 0.35, n = 22) => {
    g.beginPath();
    const ph = R() * 6;
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2;
      const rr = r * (1 + wob * (0.55 * Math.sin(a * 3 + ph) + 0.3 * Math.sin(a * 7 + ph * 2) + 0.25 * (R() - 0.5)));
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      k ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath(); g.fill();
  };
  const shade = (x, y, r, a = 0.35) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  // sangue: R = espessura (claro = poça grossa), A = forma
  // V7 (44): respingos DIRECIONAIS (+x = sentido em que o sangue voava): núcleo alongado, "dedos" que saem para a frente
  // terminando em gota (ponto de exclamação), gotas-satélite em forma de lágrima cada vez menores, poucas para trás.
  // 0 = lento (quase redondo) · 1 = rápido/oblíquo (bem alongado) · 2 = grupo de gotas médias · 3 = respingo pesado
  const tear = (x, y, r, a, stretch) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.ellipse(0, 0, r * stretch, r, 0, 0, Math.PI * 2); g.fill(); g.beginPath(); g.moveTo(-r * stretch * 0.6, -r * 0.55); g.lineTo(-r * stretch * 2.1, 0); g.lineTo(-r * stretch * 0.6, r * 0.55); g.closePath(); g.fill(); g.restore(); };
  for (let v = 0; v < 4; v++) cell(v, () => {
    const speed = [0.55, 1.6, 1.0, 1.25][v];
    const cx = 86 + v * 4, cy = 128;
    if (v !== 2) {
      g.fillStyle = 'rgb(160,160,160)';
      g.save(); g.translate(cx, cy); g.scale(1 + speed * 0.42, 1); blob(0, 0, 26 + v * 4, 0.32, 26); g.restore();
      g.fillStyle = 'rgb(210,210,210)'; blob(cx - 6, cy, 12 + v * 2, 0.4, 14);
    } else for (let i = 0; i < 6; i++) { g.fillStyle = `rgb(${150 + R() * 60 | 0},0,0)`; tear(cx - 20 + R() * 60, cy + (R() - 0.5) * 60, 7 + R() * 7, (R() - 0.5) * 0.5, 1.4 + R() * 0.6); }
    // dedos: do núcleo para a frente, terminando numa gota
    const nSp = v === 2 ? 4 : 7 + v * 3, spread = Math.max(0.5, 1.7 - speed * 0.55);
    g.lineCap = 'round';
    for (let i = 0; i < nSp; i++) {
      const a = (R() - 0.5) * spread, len = (34 + R() * 58) * (0.7 + speed * 0.38), w = 2.5 + R() * 5;
      const x0 = cx + Math.cos(a) * 18, y0 = cy + Math.sin(a) * 18, x1 = cx + Math.cos(a) * len, y1 = cy + Math.sin(a) * len;
      const gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, 'rgb(150,0,0)'); gr.addColorStop(1, 'rgb(115,0,0)');
      g.strokeStyle = gr; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      g.fillStyle = 'rgb(165,0,0)'; tear(x1, y1, w * 0.85, a, 1.2 + speed * 0.4);
    }
    // gotas-satélite (lágrimas apontando para a frente, menores ao longe)
    const nSat = 12 + v * 6;
    for (let i = 0; i < nSat; i++) {
      const a = (R() - 0.5) * (spread + 0.3), d = 48 + R() * 95 * (0.75 + speed * 0.3);
      const r = Math.max(1.2, (1 - d / 175) * 6.5 * R() + 1.2);
      g.fillStyle = `rgb(${115 + R() * 85 | 0},0,0)`;
      tear(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, a, 1.1 + speed * 0.7);
    }
    // respingo de volta (poucas, pequenas, para trás)
    for (let i = 0; i < 4 + v; i++) { const a = Math.PI + (R() - 0.5) * 1.6, d = 30 + R() * 26; g.fillStyle = `rgb(${110 + R() * 60 | 0},0,0)`; blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1.5 + R() * 2.5, 0.2, 8); }
    shade(cx - 12, cy - 5, 26, 0.5);
  });
  for (let v = 0; v < 2; v++) cell(4 + v, () => {
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgb(${110 + R() * 90 | 0},0,0)`; blob(30 + R() * 196, 30 + R() * 196, 2 + R() * (v ? 9 : 6), 0.2, 10); }
  });
  cell(6, () => {
    g.fillStyle = 'rgb(170,170,170)';
    blob(128, 128, 92, 0.22, 40);
    for (let i = 0; i < 8; i++) { const a = R() * 6.28; blob(128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92, 14 + R() * 16, 0.3, 14); }
    shade(118, 112, 70, 0.4);
  });
  cell(7, () => { // escorrido de parede (de cima para baixo)
    g.fillStyle = 'rgb(160,160,160)';
    blob(128, 60, 40, 0.5);
    for (let i = 0; i < 9; i++) {
      const x = 80 + R() * 96, w = 3 + R() * 6, len = 60 + R() * 150;
      g.fillRect(x - w / 2, 60, w, len);
      g.beginPath(); g.arc(x, 60 + len, w * 0.8, 0, 7); g.fill();
    }
    for (let i = 0; i < 18; i++) { const a = R() * 6.28, d = 40 + R() * 60; blob(128 + Math.cos(a) * d, 60 + Math.sin(a) * d * 0.6, 2 + R() * 5, 0.2, 8); }
  });
  for (let v = 0; v < 2; v++) cell(8 + v, () => { // queimado
    const gr = g.createRadialGradient(128, 128, 8, 128, 128, 120);
    gr.addColorStop(0, 'rgba(8,6,5,1)'); gr.addColorStop(0.45, 'rgba(18,13,10,0.92)'); gr.addColorStop(0.8, 'rgba(30,24,20,0.45)'); gr.addColorStop(1, 'rgba(30,24,20,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(10,8,6,0.55)'; g.lineCap = 'round';
    for (let i = 0; i < 26; i++) { const a = R() * 6.28, l = 60 + R() * 60; g.lineWidth = 2 + R() * 6; g.beginPath(); g.moveTo(128 + Math.cos(a) * 30, 128 + Math.sin(a) * 30); g.lineTo(128 + Math.cos(a) * l, 128 + Math.sin(a) * l); g.stroke(); }
  });
  for (let v = 0; v < 2; v++) cell(10 + v, () => { // cacos de vidro
    for (let i = 0; i < 46; i++) {
      const x = 20 + R() * 216, y = 20 + R() * 216, r = 2 + R() * (i < 8 ? 16 : 7);
      g.fillStyle = `rgba(${190 + R() * 50 | 0},${225 + R() * 30 | 0},255,${0.45 + R() * 0.4})`;
      g.beginPath();
      const k = 3 + (R() * 3 | 0), ph = R() * 6;
      for (let j = 0; j < k; j++) { const a = ph + (j / k) * 6.28 + R() * 0.5; const rr = r * (0.5 + R() * 0.7); j ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 0.8; g.stroke();
    }
  });
  cell(12, () => { // cinzas
    for (let i = 0; i < 160; i++) { const a = R() * 6.28, d = Math.pow(R(), 0.7) * 110; const l = 40 + R() * 50 | 0; g.fillStyle = `rgba(${l},${l - 4},${l - 6},${0.18 + R() * 0.3})`; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 4 + R() * 12, 0.4, 10); }
  });
  cell(13, () => { // lascas de madeira
    for (let i = 0; i < 40; i++) {
      const x = 30 + R() * 196, y = 30 + R() * 196, a = R() * 6.28, l = 6 + R() * 26, w = 2 + R() * 4;
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = `rgb(${95 + R() * 50 | 0},${62 + R() * 30 | 0},${34 + R() * 20 | 0})`; g.fillRect(-l / 2, -w / 2, l, w);
      g.restore();
    }
  });
  cell(14, () => { // rastro direcional: mancha de impacto à esquerda e gotas alongadas para a direita
    g.fillStyle = 'rgb(160,160,160)';
    blob(58, 128, 30, 0.4, 24);
    for (let i = 0; i < 46; i++) {
      const t = Math.pow(R(), 0.8), x = 70 + t * 175, y = 128 + (R() - 0.5) * (18 + t * 70);
      const len = 4 + (1 - t) * 26 * R(), w = Math.max(1.2, (1 - t) * 7 * R() + 1.2);
      g.fillStyle = `rgb(${110 + R() * 90 | 0},0,0)`;
      g.beginPath(); g.ellipse(x, y, len, w, Math.atan2(y - 128, x - 58) * 0.6, 0, 6.283); g.fill();
      if (R() < 0.3) { g.beginPath(); g.arc(x + len + 2, y, w * 0.7, 0, 6.283); g.fill(); }
    }
    for (let i = 0; i < 7; i++) { const y = 128 + (R() - 0.5) * 30; g.strokeStyle = 'rgb(140,0,0)'; g.lineWidth = 2 + R() * 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(70, y); g.lineTo(120 + R() * 90, y + (R() - 0.5) * 40); g.stroke(); }
    shade(52, 120, 26, 0.5);
  });
  cell(15, () => { // respingo grosso com pedaços de carne
    g.fillStyle = 'rgb(165,165,165)';
    blob(128, 128, 52, 0.55, 30);
    for (let i = 0; i < 22; i++) { const a = R() * 6.28, d = 50 + R() * 70; g.fillStyle = `rgb(${120 + R() * 80 | 0},0,0)`; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 3 + R() * 10, 0.35, 10); }
    for (let i = 0; i < 9; i++) { // pedaços: bem espessos (claros no canal R = poça grossa e brilhante)
      const a = R() * 6.28, d = R() * 60;
      g.fillStyle = 'rgb(235,235,235)'; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 6 + R() * 9, 0.5, 9);
    }
    shade(118, 112, 44, 0.45);
  });
  _atlas = new THREE.CanvasTexture(c);
  _atlas.colorSpace = THREE.SRGBColorSpace;
  _atlas.anisotropy = 4;
  _atlas.generateMipmaps = true;
  return _atlas;
}

function cellFor(type, seed) {
  switch (type) {
    case DECAL.SPLAT: return seed % 4;
    case DECAL.DROPS: return 4 + (seed % 2);
    case DECAL.POOL: return 6;
    case DECAL.SMEAR: return 7;
    case DECAL.SCORCH: return 8 + (seed % 2);
    case DECAL.GLASS: return 10 + (seed % 2);
    case DECAL.ASH: return 12;
    case DECAL.STREAK: return 14;
    case DECAL.GORE: return 15;
    default: return 13;
  }
}

function makeMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aInfo;
uniform float uNow, uDryT, uVanishT, uVanish;
varying vec2 vDUv; varying float vDry; varying float vFade; varying float vKind; varying vec2 vLUv; varying float vDrip;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
float dAge = uNow - aInfo.y;
float dKind = aInfo.z;
float dCell = mod(aInfo.x, 16.0);                // V9 (1.4e): +16 = rastro de quem anda ferido (some sozinho)
float dTrail = step(15.5, aInfo.x);
float grow = dKind > 1.5 && dKind < 2.5 ? 0.12 + 0.88 * (1.0 - exp(-max(dAge, 0.0) / 13.0)) : (dKind > 8.5 ? 0.5 + 0.5 * (1.0 - exp(-max(dAge, 0.0) / 1.2)) : smoothstep(0.0, 0.12, dAge) * (0.8 + 0.2 * smoothstep(0.0, 0.6, dAge)));
if (dAge < 0.0) grow = 0.0;
transformed *= grow;
bool dBlood = dKind < 3.5 || dKind > 7.5;
vDry = dBlood ? clamp(dAge / uDryT, 0.0, 1.0) : 1.0;
vFade = uVanish > 0.5 ? 1.0 - smoothstep(uVanishT * 0.75, uVanishT, dAge) : 1.0;
vFade *= 1.0 - dTrail * smoothstep(${((TRAIL_LIFE_MS - TRAIL_FADE_MS) / 1000).toFixed(1)}, ${(TRAIL_LIFE_MS / 1000).toFixed(1)}, dAge);
vKind = dKind;
vLUv = uv;
vDrip = 0.3 + 0.7 * smoothstep(0.0, 22.0, max(dAge, 0.0)) * (0.75 + 0.25 * fract(aInfo.w * 7.0));
vDUv = vec2((mod(dCell, 4.0) + uv.x) / 4.0, (3.0 - floor(dCell / 4.0) + uv.y) / 4.0);`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uAtlas;
varying vec2 vDUv; varying float vDry; varying float vFade; varying float vKind; varying vec2 vLUv; varying float vDrip;`)
      .replace('#include <map_fragment>', `vec4 dTex = texture2D(uAtlas, vDUv);
vec3 dCol = dTex.rgb;
bool fBlood = vKind < 3.5 || vKind > 7.5;
if (fBlood) {
  float dd = smoothstep(0.0, 1.0, vDry);
  // sangue fresco: vermelho vivo nas bordas finas, quase preto onde é grosso; seco: marrom-escuro opaco
  vec3 fresh = mix(vec3(0.42, 0.012, 0.012), vec3(0.16, 0.0, 0.004), smoothstep(0.55, 0.95, dTex.r));
  vec3 old = vec3(0.045, 0.012, 0.008);
  dCol = mix(fresh, old, dd) * (0.6 + 0.65 * dTex.r) * (1.0 - 0.25 * dd * (1.0 - dTex.r));
  if (vKind > 8.5 && dTex.r > 0.85) dCol = mix(vec3(0.34, 0.05, 0.06), vec3(0.08, 0.02, 0.02), dd); // pedaços
}
diffuseColor.rgb = dCol;
diffuseColor.a *= dTex.a * vFade * (fBlood ? 0.97 : 1.0);
if (vKind > 2.5 && vKind < 3.5) diffuseColor.a *= smoothstep(1.0 - vDrip - 0.05, 1.0 - vDrip, vLUv.y); // escorre devagar
if (diffuseColor.a < 0.01) discard;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = (vKind < 3.5 || vKind > 7.5) ? mix(0.06, 0.85, vDry) : (vKind > 4.5 && vKind < 5.5 ? 0.06 : 0.96);`);
  };
  m.customProgramCacheKey = () => 'vtt-decals-3';
  return m;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), XA = new THREE.Vector3(1, 0, 0);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** Molde para a pré-compilação (mesmo programa da camada de decalques). */
export function warmDecals() {
  addTexture(atlas());
  const uniforms = { uNow: { value: 0 }, uDryT: { value: 360 }, uVanishT: { value: 2400 }, uVanish: { value: 0 }, uAtlas: { value: atlas() } };
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
  const m = moldMaterial(makeMaterial(uniforms), { instanced: true });
  m.geometry = geo;
  return m;
}

/** Fábrica da view da camada (precisa do app para relógio, andares e ajustes). */
export function makeDecalView(app) {
  const base = Date.now();
  return class DecalLayerView {
    constructor(ctx, e) {
      this.ctx = ctx;
      this.root = new THREE.Group();
      this.root.userData.entityId = e.id;
      this.root.userData.noPick = true;
      this.uniforms = { uNow: { value: 0 }, uDryT: { value: 360 }, uVanishT: { value: 2400 }, uVanish: { value: 0 }, uAtlas: { value: atlas() } };
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.rotateX(-Math.PI / 2);
      this.info = new THREE.InstancedBufferAttribute(new Float32Array(DECAL_MAX * 4), 4);
      geo.setAttribute('aInfo', this.info);
      this.mesh = new THREE.InstancedMesh(geo, makeMaterial(this.uniforms), DECAL_MAX);
      this.mesh.frustumCulled = false;
      this.mesh.receiveShadow = true;
      this.mesh.castShadow = false;
      this.mesh.renderOrder = 2;
      this.mesh.userData.noAO = true;
      this.mesh.userData.noPick = true;
      this.mesh.count = 0;
      this.root.add(this.mesh);
      this.entries = [];
      this._visKey = '';
      this._t = 0;
      this.update(e);
    }
    get pickables() { return []; }
    update(e, changes) {
      this.e = e;
      // V5 (84): manchas novas (list.N) atualizam só as próprias instâncias — numa luta longa a camada tem até 1400
      if (changes && this._visKey && this._incremental(e, changes)) return;
      const cfg = e.cfg?.blood || {};
      this.uniforms.uDryT.value = Math.max(10, (cfg.dry === false ? 1e7 : (cfg.dryMin ?? 6) * 60));
      this.uniforms.uVanish.value = cfg.vanish ? 1 : 0;
      this.uniforms.uVanishT.value = Math.max(30, (cfg.vanishMin ?? 40) * 60);
      this.entries = (e.list || []).filter(Array.isArray);
      this._visKey = '';
      this._rebuild();
    }
    _incremental(e, changes) {
      const keys = Object.keys(changes);
      if (!keys.length || !keys.every(k => k === 'n' || /^list.d+$/.test(k))) return false;
      const list = e.list || [];
      if (list.length > DECAL_MAX || list.some(d => !Array.isArray(d))) return false;
      const { test } = this._hiddenTest();
      const arr = this.info.array;
      let last = this.mesh.count;
      for (const k of keys) {
        if (k === 'n') continue;
        const i = +k.slice(5);
        const d = list[i];
        if (!Array.isArray(d) || i >= DECAL_MAX) return false;
        this.entries[i] = d;
        this._place(i, d, test, arr);
        last = Math.max(last, i + 1);
      }
      this.mesh.count = last;
      this.mesh.instanceMatrix.needsUpdate = true;
      this.info.needsUpdate = true;
      return true;
    }
    _place(n, d, test, arr) {
      const [x, y, z, s, rot, type, t0, seed, flags] = d;
      if (test(d)) { this.mesh.setMatrixAt(n, ZERO); arr[n * 4 + 2] = type; return; }
      if (flags & 1) {
        _q.setFromAxisAngle(UP, Math.PI / 2 - rot);
        _q2.setFromAxisAngle(XA, Math.PI / 2);
        _q.multiply(_q2);
        if (type !== DECAL.SMEAR) { _q2.setFromAxisAngle(UP, (seed % 628) / 100); _q.multiply(_q2); }
      } else _q.setFromAxisAngle(UP, -rot); // V7 (44): +x do atlas = sentido do voo (antes espelhado em z)
      _p.set(x, y + 0.002 + (n % 9) * 0.0006, z);
      _s.set(type === DECAL.STREAK ? s * 1.9 : type === DECAL.SPLAT && !(flags & 1) ? s * 1.25 : s, 1, s * (type === DECAL.SMEAR ? 1.6 : type === DECAL.STREAK ? 0.75 : 1));
      _m.compose(_p, _q, _s);
      this.mesh.setMatrixAt(n, _m);
      arr[n * 4] = cellFor(type, seed) + (flags & 2 ? 16 : 0);
      arr[n * 4 + 1] = (t0 - base) / 1000;
      arr[n * 4 + 2] = type;
      arr[n * 4 + 3] = seed / 1000;
    }
    _hiddenTest() {
      const hideBlood = !!app.settings?.destrHideBlood;
      const lm = app.levels;
      let cut = null;
      if (lm?.manual != null) cut = { all: true, L: lm.manual };
      else if (lm?.focusToken) {
        const tv = lm.focusToken();
        if (tv) {
          const p = tv.displayPos;
          for (const f of lm.footprints?.().values?.() || []) {
            if (p.x >= f.minX - 0.2 && p.x <= f.maxX + 0.2 && p.z >= f.minZ - 0.2 && p.z <= f.maxZ + 0.2) { cut = { f, L: levelOf(tv.e, p.y) }; break; }
          }
        }
      }
      const key = `${hideBlood}|${cut ? (cut.all ? 'a' : `${cut.f.minX},${cut.f.minZ}`) + ':' + cut.L : ''}`;
      return { key, test: d => (hideBlood && isBloodDecal(d[5])) || (cut && levelOf({ position: [0, d[1], 0] }) > cut.L && (cut.all || (d[0] >= cut.f.minX && d[0] <= cut.f.maxX && d[2] >= cut.f.minZ && d[2] <= cut.f.maxZ))) };
    }
    _rebuild() {
      const { key, test } = this._hiddenTest();
      this._visKey = key;
      const arr = this.info.array;
      let n = 0;
      for (let i = 0; i < this.entries.length && n < DECAL_MAX; i++) this._place(n++, this.entries[i], test, arr);
      this.mesh.count = n;
      this.mesh.instanceMatrix.needsUpdate = true;
      this.info.needsUpdate = true;
    }
    tick(dt) {
      const now = app.socket?.serverNow?.() ?? Date.now();
      this.uniforms.uNow.value = (now - base) / 1000;
      this._t += dt;
      if (this._t > 0.3) {
        this._t = 0;
        if (this._hiddenTest().key !== this._visKey) this._rebuild();
      }
    }
    dispose() {
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh.dispose?.();
      this.root.removeFromParent();
    }
  };
}
