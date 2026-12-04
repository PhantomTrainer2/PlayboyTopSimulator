// Céu procedural com presets (dia, tarde, noite, nublado, chuvoso, tempestade):
// gradiente controlado em HDR moderado (não estoura o bloom), sol/lua, estrelas, nuvens animadas
// e relâmpagos sincronizados entre todos os clientes (agenda determinística pelo relógio do servidor).
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../core/util.js';

export const SKY_PRESETS = [
  { id: 'auto', label: '🕒 Automático (pela hora do dia)' },
  { id: 'day', label: '☀️ Dia ensolarado', time: 12 },
  { id: 'afternoon', label: '🌇 Tarde / pôr do sol', time: 17.4 },
  { id: 'night', label: '🌙 Noite estrelada', time: 23 },
  { id: 'cloudy', label: '☁️ Nublado', time: 13 },
  { id: 'rain', label: '🌧️ Chuvoso', time: 15, weather: { type: 'rain', intensity: 0.55, wind: [0.4, 0.15] } },
  { id: 'storm', label: '⛈️ Tempestade', time: 16.5, weather: { type: 'rain', intensity: 1, wind: [1.6, 0.6] } },
  { id: 'sunrise', label: '🌅 Amanhecer', time: 6.4 },
  { id: 'red', label: '🟥 Céu vermelho', time: 17.8 },
  { id: 'bloodmoon', label: '🩸 Lua de sangue', time: 23.5 },
  { id: 'moonday', label: '🌖 Lua de dia', time: 15 },
  { id: 'nosun', label: '🌫️ Céu sem sol', time: 12 },
  { id: 'eclipse', label: '🌑 Eclipse solar', time: 12.5 },
  { id: 'aurora', label: '🌌 Aurora boreal', time: 23 },
  { id: 'arcane', label: '🔮 Céu arcano', time: 21 },
  { id: 'void', label: '✴️ Vazio cósmico', time: 0 },
];

/** Parâmetros de cada preset: cobertura de nuvens, escurecimento, multiplicadores de luz. */
export const SKY_PARAMS = {
  auto: { coverage: 0.22, dark: 0.1, sun: 1, hemi: 1, shadow: 1, gray: 0, dim: 1, haze: 0 },
  day: { coverage: 0.18, dark: 0.05, sun: 1, hemi: 1, shadow: 1, gray: 0, dim: 1, haze: 0 },
  afternoon: { coverage: 0.3, dark: 0.15, sun: 1, hemi: 1, shadow: 1, gray: 0, dim: 1, haze: 0 },
  night: { coverage: 0.08, dark: 0.1, sun: 1, hemi: 1, shadow: 1, gray: 0, dim: 1, haze: 0 },
  cloudy: { coverage: 0.86, dark: 0.35, sun: 0.28, hemi: 1.1, shadow: 0.35, gray: 0.75, dim: 0.8, haze: 0.004 },
  rain: { coverage: 0.97, dark: 0.65, sun: 0.12, hemi: 0.75, shadow: 0.2, gray: 0.9, dim: 0.5, haze: 0.012 },
  storm: { coverage: 1, dark: 0.92, sun: 0.03, hemi: 0.32, shadow: 0.1, gray: 1, dim: 0.22, haze: 0.02, lightning: true },
  sunrise: { coverage: 0.3, dark: 0.1, sun: 1, hemi: 1, shadow: 1, gray: 0, dim: 1, haze: 0.004, tint: [1.0, 0.75, 0.6], tintStrength: 0.15 },
  red: { coverage: 0.45, dark: 0.35, sun: 0.9, hemi: 0.9, shadow: 0.9, gray: 0, dim: 1, haze: 0.006, tint: [1.0, 0.18, 0.08], tintStrength: 0.75, lightTint: [1.0, 0.45, 0.35] },
  bloodmoon: { coverage: 0.15, dark: 0.4, sun: 1, hemi: 1.2, shadow: 1, gray: 0, dim: 1, tint: [0.8, 0.1, 0.08], tintStrength: 0.45, moonColor: [1.0, 0.22, 0.12], moonScale: 2.4, moonLight: 1.6, lightTint: [1.0, 0.35, 0.3] },
  moonday: { coverage: 0.15, dark: 0.05, sun: 1, hemi: 1, shadow: 1, gray: 0, dim: 1, moonDay: 1, moonScale: 1.8 },
  nosun: { coverage: 0.35, dark: 0.15, sun: 0.45, hemi: 1.15, shadow: 0.35, gray: 0.15, dim: 0.95, hideSun: 1 },
  eclipse: { coverage: 0.05, dark: 0.3, sun: 0.08, hemi: 0.45, shadow: 0.2, gray: 0, dim: 0.35, eclipse: 1, tint: [0.25, 0.3, 0.5], tintStrength: 0.55, lightTint: [0.7, 0.75, 1.0] },
  aurora: { coverage: 0.05, dark: 0.1, sun: 1, hemi: 1.1, shadow: 1, gray: 0, dim: 1, aurora: 1, lightTint: [0.7, 1.0, 0.85] },
  arcane: { coverage: 0.2, dark: 0.3, sun: 0.8, hemi: 1.15, shadow: 0.8, gray: 0, dim: 1, nebula: 1, nebulaColor: [0.55, 0.2, 1.0], tint: [0.45, 0.25, 0.9], tintStrength: 0.35, lightTint: [0.75, 0.6, 1.0] },
  void: { coverage: 0, dark: 0, sun: 0, hemi: 0.8, shadow: 0, gray: 0, dim: 1, nebula: 1.4, nebulaColor: [0.2, 0.35, 1.0], tint: [0.02, 0.02, 0.05], tintStrength: 0.9, hideSun: 1, starBoost: 3 },
};

const vert = /* glsl */`
  varying vec3 vDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vDir = wp.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * wp;
    gl_Position.z = gl_Position.w; // sempre no plano distante (profundidade = 1 → "céu")
  }
`;

const frag = /* glsl */`
  uniform vec3 sunDir; uniform vec3 moonDir;
  uniform vec3 zenith; uniform vec3 horizon; uniform vec3 ground;
  uniform vec3 sunColor; uniform float sunVis; uniform float moonVis; uniform float stars;
  uniform float coverage; uniform float cloudDark; uniform vec3 cloudColor;
  uniform float time; uniform vec2 wind;
  uniform vec2 cloudOffA; uniform vec2 cloudOffB; uniform vec2 cloudOffC; uniform float cirrus; // V8 (S): camadas de nuvens (posições acumuladas no JS: o vento muda sem tranco)
  uniform float flash; uniform vec3 boltDir; uniform float boltSeed; uniform float intensity;
  uniform vec3 tint; uniform float tintStrength; uniform vec3 moonColor; uniform float moonScale;
  uniform float hideSun; uniform float eclipse; uniform float aurora; uniform float nebula; uniform vec3 nebulaColor; uniform float starBoost;
  uniform float toon;
  varying vec3 vDir;

  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float noise1(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(vec2(i, 0.0)), hash(vec2(i + 1.0, 0.0)), f); }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return v;
  }

  float fbm2(vec2 p) { // V8 (S): 2 oitavas (camadas novas de nuvens)
    float v = 0.5 * noise(p); p = p * 2.03 + vec2(1.7, 9.2);
    return (v + 0.25 * noise(p)) / 0.75;
  }

  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    vec3 col = mix(horizon, zenith, pow(clamp(y, 0.0, 1.0), 0.45));
    if (y < 0.0) col = mix(horizon, ground, smoothstep(0.0, -0.25, y));
    // céu pintado (cel-shading): gradiente em faixas suaves + pinceladas
    if (toon > 0.0 && y >= 0.0) {
      float yy = pow(clamp(y, 0.0, 1.0), 0.45);
      float br = (noise(vec2(atan(d.z, d.x) * 6.0, yy * 9.0)) - 0.5) * 0.06;
      float q = floor((yy + br) * 6.0 + 0.5) / 6.0;
      col = mix(col, mix(horizon * 1.06, zenith, clamp(mix(yy, q, 0.55), 0.0, 1.0)), toon);
    }

    float sd = max(dot(d, sunDir), 0.0);
    float clear = 1.0 - coverage;
    // brilho ao redor do sol (halo) e disco
    float sunOn = sunVis * (1.0 - hideSun);
    col += sunColor * (pow(sd, 6.0) * 0.3 + pow(sd, 64.0) * 0.5) * sunOn * (1.0 - coverage * 0.75) * (1.0 - eclipse * 0.9);
    float disk = smoothstep(0.99978, 0.9999, sd);
    col += sunColor * disk * 16.0 * sunOn * clamp(clear * 1.3, 0.0, 1.0) * (1.0 - eclipse);
    // eclipse: disco escuro com coroa brilhante
    if (eclipse > 0.0) {
      float rim = smoothstep(0.9997, 0.99978, sd) * (1.0 - disk);
      col += vec3(1.4, 1.35, 1.25) * (rim * 6.0 + pow(sd, 400.0) * 0.6) * eclipse;
      col = mix(col, vec3(0.0), disk * eclipse);
    }

    // estrelas e lua
    // nebulosa (céu arcano / vazio cósmico)
    if (nebula > 0.0) {
      vec2 nuv = vec2(atan(d.z, d.x) * 1.2, d.y * 2.2);
      float nb = fbm(nuv * 1.6 + vec2(time * 0.004, 0.0));
      float nb2 = fbm(nuv * 3.3 - 4.0);
      col += nebulaColor * smoothstep(0.45, 0.85, nb) * 0.35 * nebula + vec3(0.1, 0.6, 0.7) * smoothstep(0.6, 0.9, nb2) * 0.12 * nebula;
    }
    if (stars > 0.001 && y > -0.05) {
      vec3 p = d * 260.0; vec3 cell = floor(p); float r = hash3(cell);
      if (r > 0.9965 - starBoost * 0.0035) {
        vec3 c = cell + vec3(hash3(cell + 1.3), hash3(cell + 2.7), hash3(cell + 4.1));
        float s = smoothstep(0.42, 0.0, length(p - c)) * (0.6 + 0.4 * sin(time * 2.0 + r * 100.0));
        col += vec3(s * stars * 1.6) * clear * smoothstep(-0.05, 0.08, y) * (1.0 + starBoost * 0.3);
      }
    }
    // aurora boreal: cortinas animadas
    if (aurora > 0.0 && y > 0.05) {
      float az = atan(d.z, d.x);
      float band = fbm(vec2(az * 2.5 + time * 0.03, time * 0.05));
      float curtain = smoothstep(0.15, 0.35, y) * smoothstep(0.75, 0.4, y + band * 0.25);
      float rays = 0.6 + 0.4 * sin(az * 60.0 + band * 20.0 + time * 0.6);
      vec3 ac = mix(vec3(0.1, 1.0, 0.45), vec3(0.6, 0.2, 1.0), smoothstep(0.35, 0.7, y + band * 0.2));
      col += ac * curtain * rays * smoothstep(0.35, 0.75, band) * 0.9 * aurora * stars;
    }
    float md = dot(d, moonDir);
    float mr = 1.0 - 0.00008 * moonScale * moonScale;
    float mdisk = smoothstep(mr, mr + 0.00008 * moonScale, md);
    col += moonColor * (mdisk * 2.4 + pow(max(md, 0.0), 400.0 / max(moonScale, 0.5)) * 0.1 * moonScale) * moonVis * clamp(clear * 1.5, 0.0, 1.0);

    // V8 (S): cirros — camada ALTA e fina, riscos esticados na direção do vento, bem lentos
    if (y > 0.02 && cirrus > 0.01 && coverage < 0.97) {
      vec2 wd = normalize(wind + vec2(1e-4, 0.0));
      vec2 cu = d.xz / (y + 0.3) * 0.32 + cloudOffB;
      vec2 cr = vec2(dot(cu, wd), dot(cu, vec2(-wd.y, wd.x)));
      float cs = fbm2(vec2(cr.x * 0.9, cr.y * 4.5)) * 0.75 + noise(vec2(cr.x * 0.35 + 3.0, cr.y * 1.2)) * 0.35;
      float cd = smoothstep(0.5, 0.86, cs) * cirrus * smoothstep(0.02, 0.18, y) * (1.0 - coverage * 0.6);
      vec3 cc2 = mix(cloudColor * 1.08, sunColor * 0.85 + cloudColor * 0.45, pow(sd, 2.0) * sunVis * 0.6);
      col = mix(col, cc2, cd * 0.6);
    }
    // nuvens (plano projetado, animadas pelo vento)
    if (y > 0.0 && coverage > 0.01) {
      vec2 uv = d.xz / (y + 0.12) * 0.55 + cloudOffA;
      float n = fbm(uv * 1.2);
      float n2 = fbm(uv * 3.1 + 7.0);
      float dens = smoothstep(1.0 - coverage - 0.05, 1.0 - coverage + 0.35, n * 0.72 + n2 * 0.28);
      dens = max(dens, smoothstep(0.85, 1.0, coverage) * 0.92);
      dens *= smoothstep(0.0, 0.1, y);
      vec3 lit = mix(cloudColor, sunColor * 0.9 + cloudColor * 0.4, pow(sd, 3.0) * sunVis * 0.55 * clear);
      vec3 cc = mix(lit, cloudColor * 0.3, cloudDark * smoothstep(0.25, 0.9, n2));
      // V8 (S): cúmulos com base sombreada e borda voltada para o sol iluminada (densidade cai em direção ao sol = borda clara)
      {
        vec2 sxz = normalize(sunDir.xz + vec2(1e-4, 0.0));
        float nS = fbm2(uv * 1.2 + sxz * 0.14);
        float rim = smoothstep(0.0, 0.16, n - nS) * sunVis * clear;
        cc *= 1.0 - 0.3 * smoothstep(0.55, 1.0, dens) * (1.0 - rim);
        cc += sunColor * rim * 0.45 * (1.0 - coverage * 0.5);
      }
      if (toon > 0.0) {
        // nuvens de anime: borda nítida, sombra lilás na base, topo claro
        dens = mix(dens, smoothstep(0.42, 0.5, dens) * 0.97, toon);
        float shade = smoothstep(0.45, 0.62, n2);
        vec3 top = mix(cloudColor * 1.12, sunColor * 0.6 + cloudColor * 0.7, pow(sd, 2.0) * sunVis * 0.5);
        vec3 bot = cloudColor * vec3(0.72, 0.74, 0.92);
        cc = mix(cc, mix(top, bot, shade * (0.6 + 0.4 * cloudDark)), toon);
      }
      col = mix(col, cc, dens * 0.96);
      col += vec3(0.7, 0.75, 1.0) * flash * (0.4 + dens * 2.6) * (0.5 + n2); // relâmpago iluminando as nuvens
    }
    // V8 (S): fiapos baixos e mais rápidos por cima (só com céu meio nublado; sem custo no céu limpo/encoberto)
    if (y > 0.0 && coverage > 0.3 && coverage < 0.92) {
      vec2 lu = d.xz / (y + 0.045) * 0.9 + cloudOffC;
      float lf = fbm2(lu * 1.5);
      float la = smoothstep(0.56, 0.8, lf) * smoothstep(0.3, 0.6, coverage) * (1.0 - smoothstep(0.75, 0.92, coverage)) * smoothstep(0.0, 0.08, y);
      vec3 lc = mix(cloudColor * 0.82, sunColor * 0.8 + cloudColor * 0.4, pow(sd, 3.0) * sunVis * 0.5 * clear);
      col = mix(col, lc, la * 0.7);
    }

    // raio
    if (flash > 0.01 && y > 0.0 && y < 0.6) {
      float az = atan(d.z, d.x), baz = atan(boltDir.z, boltDir.x);
      float da = mod(az - baz + 3.14159, 6.28318) - 3.14159;
      float off = (noise1(y * 16.0 + boltSeed) - 0.5) * 0.07 + (noise1(y * 47.0 + boltSeed * 2.0) - 0.5) * 0.025;
      float w = 0.0022 + 0.0025 * (1.0 - y / 0.6);
      float bolt = smoothstep(w, 0.0, abs(da - off));
      float off2 = off + (0.32 - y) * 0.22;
      float branch = y < 0.32 ? smoothstep(w * 0.7, 0.0, abs(da - off2)) * 0.6 : 0.0;
      float glow = smoothstep(0.05, 0.0, abs(da - off)) * 0.25;
      col += vec3(1.4, 1.5, 2.0) * (bolt + branch + glow) * flash * 5.0;
    }
    col += vec3(0.45, 0.5, 0.65) * flash * 0.25;
    // tingimento do céu (vermelho, lua de sangue, arcano…) preservando a luminância
    if (tintStrength > 0.0) {
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, l * tint * 2.2 + tint * 0.02, tintStrength);
    }
    gl_FragColor = vec4(col * intensity, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class SkyDome {
  constructor() {
    this.uniforms = {
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0, 1, 0) },
      zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color() },
      sunColor: { value: new THREE.Color(1, 0.95, 0.85) }, sunVis: { value: 1 }, moonVis: { value: 0 }, stars: { value: 0 },
      coverage: { value: 0.2 }, cloudDark: { value: 0.1 }, cloudColor: { value: new THREE.Color(1, 1, 1) },
      time: { value: 0 }, wind: { value: new THREE.Vector2(1, 0.3) },
      cloudOffA: { value: new THREE.Vector2() }, cloudOffB: { value: new THREE.Vector2() }, cloudOffC: { value: new THREE.Vector2() }, cirrus: { value: 0.3 },
      flash: { value: 0 }, boltDir: { value: new THREE.Vector3(1, 0, 0) }, boltSeed: { value: 0 }, intensity: { value: 1 },
      tint: { value: new THREE.Color(1, 1, 1) }, tintStrength: { value: 0 }, moonColor: { value: new THREE.Color(0.85, 0.9, 1.0) }, moonScale: { value: 1 },
      hideSun: { value: 0 }, eclipse: { value: 0 }, toon: { value: 0 }, aurora: { value: 0 }, nebula: { value: 0 }, nebulaColor: { value: new THREE.Color(0.5, 0.2, 1) }, starBoost: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false, fog: false });
    this.geometry = new THREE.SphereGeometry(1, 48, 24);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.scale.setScalar(3000);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.userData.noAO = true;
    this.mesh.userData.isSky = true;
  }

  /** Cria uma cópia (mesmo material) para renderizar o mapa de ambiente. */
  envMesh() {
    const m = new THREE.Mesh(this.geometry, this.material);
    m.scale.setScalar(900);
    m.frustumCulled = false;
    return m;
  }

  /**
   * Atualiza as cores do céu. elev = altura do sol (seno), p = SKY_PARAMS[preset].
   * Valores em HDR moderado: horizonte diurno ≈ 0.6–0.9 (com exposição 1.25 fica azul, sem estourar).
   */
  setState({ sunDir, moonDir, elev, sunColor, p, time, wind, skyColor }) {
    const u = this.uniforms;
    u.sunDir.value.copy(sunDir);
    u.moonDir.value.copy(moonDir);
    u.time.value = time;
    if (wind) u.wind.value.set(wind[0] || 0.5, wind[1] || 0.2);
    // V8 (S): posição das camadas de nuvens ACUMULADA (vento × tempo): trocar o vento não dá tranco e elas nunca param
    // (vento mínimo 0,25). Camadas: média (0,012), alta/cirros (0,005, mais lenta) e baixa (0,03, mais rápida).
    const dt = this._lastT === undefined ? 0 : clamp(time - this._lastT, 0, 0.25);
    this._lastT = time;
    if (dt > 0) {
      let wx = u.wind.value.x, wz = u.wind.value.y;
      const wl = Math.hypot(wx, wz);
      if (wl < 0.25) { const k = wl > 1e-3 ? 0.25 / wl : 0; wx = wl > 1e-3 ? wx * k : 0.25; wz = wl > 1e-3 ? wz * k : 0.08; }
      u.cloudOffA.value.x += wx * dt * 0.012; u.cloudOffA.value.y += wz * dt * 0.012;
      u.cloudOffB.value.x += wx * dt * 0.005; u.cloudOffB.value.y += wz * dt * 0.005;
      u.cloudOffC.value.x += wx * dt * 0.03; u.cloudOffC.value.y += wz * dt * 0.03;
    }
    const dayF = smoothstep(-0.12, 0.3, elev);
    const sunset = smoothstep(0.38, 0.02, elev) * smoothstep(-0.16, 0.0, elev);
    const night = { z: [0.004, 0.006, 0.016], h: [0.012, 0.018, 0.035] };
    const day = { z: [0.10, 0.25, 0.62], h: [0.52, 0.66, 0.84] };
    const dusk = { z: [0.10, 0.12, 0.30], h: [0.95, 0.45, 0.22] };
    let z = [0, 1, 2].map(i => lerp(lerp(night.z[i], day.z[i], dayF), dusk.z[i], sunset * 0.8));
    let hz = [0, 1, 2].map(i => lerp(lerp(night.h[i], day.h[i], dayF), dusk.h[i], sunset * 0.9));
    // V8 (S): cor do céu escolhida pelo mestre (environment.skyColor): tinge zênite e horizonte mantendo o brilho do dia/noite
    if (skyColor) {
      const lz = clamp((z[0] * 0.3 + z[1] * 0.55 + z[2] * 0.15) / 0.26, 0.02, 1.3), lh = clamp((hz[0] * 0.3 + hz[1] * 0.55 + hz[2] * 0.15) / 0.645, 0.03, 1.3);
      const c = [skyColor.r, skyColor.g, skyColor.b];
      z = z.map((v, i) => lerp(v, c[i] * 0.8 * lz, 0.92));
      hz = hz.map((v, i) => lerp(v, (c[i] * 0.6 + 0.4) * 0.85 * lh, 0.7));
    }
    // céu encoberto: dessatura e escurece
    const g = p.gray || 0;
    const overcast = (c, k) => {
      const l = c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;
      return c.map((v, i) => lerp(v, l * [0.95, 1, 1.08][i], g) * k);
    };
    const dim = lerp(1, p.dim ?? 1, g > 0 ? 1 : 0);
    u.zenith.value.setRGB(...overcast(z, dim));
    u.horizon.value.setRGB(...overcast(hz, dim));
    u.ground.value.copy(u.horizon.value).multiplyScalar(0.3);
    u.sunColor.value.copy(sunColor);
    u.sunVis.value = dayF * (p.sun ?? 1);
    u.moonVis.value = Math.max(1 - dayF, p.moonDay ? 0.85 : 0) * (1 - g * 0.8);
    u.stars.value = Math.max(clamp(1 - dayF * 1.4, 0, 1), p.starBoost ? 1 : 0);
    u.tint.value.setRGB(...(p.tint || [1, 1, 1]));
    u.tintStrength.value = p.tintStrength || 0;
    u.moonColor.value.setRGB(...(p.moonColor || [0.85, 0.9, 1.0]));
    u.moonScale.value = p.moonScale || 1;
    u.hideSun.value = p.hideSun || 0;
    u.eclipse.value = p.eclipse || 0;
    u.aurora.value = p.aurora || 0;
    u.nebula.value = p.nebula || 0;
    u.nebulaColor.value.setRGB(...(p.nebulaColor || [0.5, 0.2, 1]));
    u.starBoost.value = p.starBoost || 0;
    u.coverage.value = p.coverage ?? 0.2;
    u.cirrus.value = (0.25 + 0.55 * u.coverage.value * (1 - u.coverage.value * 0.6)) * (1 - g * 0.85);
    u.cloudDark.value = p.dark ?? 0.1;
    const cDay = lerp(0.92, 0.42, p.dark ?? 0.1) * (p.dim ?? 1) * (g > 0.5 ? 0.85 : 1);
    const cNight = 0.03 * (1 - (p.dark ?? 0) * 0.5);
    const cl = lerp(cNight, cDay, dayF);
    u.cloudColor.value.setRGB(cl * 0.98, cl, cl * 1.04);
    if (sunset > 0.05 && g < 0.5) u.cloudColor.value.lerp(new THREE.Color(1.0, 0.6, 0.4).multiplyScalar(cl * 1.1), sunset * 0.6);
  }

  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

/** Agenda determinística de relâmpagos (mesma para todos os clientes, pelo relógio do servidor). */
export function lightningAt(nowMs, seed = 0) {
  const SLOT = 1700;
  const slot = Math.floor(nowMs / SLOT);
  let best = null;
  // verifica o slot atual e o anterior (um raio pode durar mais que a borda do slot)
  for (const s of [slot - 1, slot]) {
    const r = frac(Math.sin((s + seed) * 12.9898) * 43758.5453);
    if (r > 0.2) continue; // ~1 raio a cada ~8 s
    const start = s * SLOT + frac(r * 91.7) * SLOT * 0.8;
    const t = (nowMs - start) / 1000;
    if (t < 0 || t > 1.8) continue;
    // padrão de cintilação: 2–3 pulsos
    const f = pulse(t, 0, 0.16) + pulse(t, 0.22, 0.12) * 0.75 + pulse(t, 0.45, 0.3) * 0.95 * (r > 0.08 ? 1 : 0);
    best = { id: s, flash: Math.min(1, f), azimuth: frac(r * 7.31) * Math.PI * 2, seed: frac(r * 3.7) * 100, near: frac(r * 13.1) < 0.45 };
  }
  return best;
}
function frac(x) { return x - Math.floor(x); }
function pulse(t, at, len) { const x = t - at; return x < 0 ? 0 : Math.exp(-x / len) * (x < 0.02 ? x / 0.02 : 1); }
