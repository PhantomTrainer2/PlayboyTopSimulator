// V8 (S, 3.1a): anel de cenário distante — silhueta de montanhas, colinas, floresta ou skyline em volta do mapa, para a borda
// do chão sumir na névoa em vez de virar um "quadrado no meio do nada". Segue a câmera em XZ como o céu, é desenhado no plano
// distante (z = w, sem escrever profundidade) logo depois da cúpula do céu e funde a cor com o horizonte conforme a distância.
// 1 desenho (BufferGeometry única com 2–3 camadas, da mais distante para a mais próxima), sem sombra, sem seleção.
import * as THREE from 'three';

export const VISTA_KINDS = ['auto', 'mountains', 'hills', 'forest', 'skyline', 'none'];
export const VISTA_LABELS = {
  auto: '🪄 Automático (pelo tema do mapa)', mountains: '🏔️ Montanhas', hills: '⛰️ Colinas', forest: '🌲 Floresta', skyline: '🏙️ Cidade (skyline)', none: '🚫 Nenhum',
};

const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Resolve 'auto' pelo nome/clima da cena (temas que não definem `environment.vista`). */
export function resolveVista(env, scene) {
  const v = env?.vista;
  if (v && v !== 'auto') return VISTA_KINDS.includes(v) ? v : 'none';
  if (env?.sky === false) return 'none';
  const name = norm(scene?.name);
  if (/masmorra|dungeon|caverna|cripta|catacumba|labirinto|subsolo|esgoto|interior|prisao|bunker|laboratorio/.test(name)) return 'none';
  if (/cyber|toquio|tokyo|cidade|city|metro|urban|bairro|distrito|centro|downtown|garagem|posto|industrial|fabrica|escola|hospital|delegacia|hotel|motel|shopping|loja|mercado|apartamento|predio/.test(name)) return 'skyline';
  if (/floresta|bosque|selva|mata|pantano|swamp|acampamento|tribo|goblin|orc/.test(name)) return 'forest';
  if (/feudal|medieval|castelo|reino|fortaleza|torre|montanha|dragao|guerra|campo de|deserto|planeta/.test(name)) return 'mountains';
  if (/vila|aldeia|fazenda|campo|sitio|igreja|templo|santuario|taverna/.test(name)) return 'hills';
  return 'hills';
}

// ------------------------------------------------------------------ ruído determinístico
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hash1(i, seed) {
  let x = Math.imul(i + 374761393, 668265263) ^ Math.imul(seed + 1274126177, 2246822519);
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}
/** Ruído de valor periódico (t em 0..1 dá a volta completa sem emenda). */
function pn(t, cells, seed) {
  const x = (t - Math.floor(t)) * cells, i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  const a = hash1(i % cells, seed), b = hash1((i + 1) % cells, seed);
  return a + (b - a) * u;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ geometria
class Mesher {
  constructor() { this.pos = []; this.col = []; this.par = []; this.win = []; this.idx = []; this.n = 0; }
  v(x, y, z, c, par, win) { this.pos.push(x, y, z); this.col.push(c[0], c[1], c[2]); this.par.push(par[0], par[1], par[2], par[3]); this.win.push(win[0], win[1]); return this.n++; }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aPar', new THREE.Float32BufferAttribute(this.par, 4));
    g.setAttribute('aWin', new THREE.Float32BufferAttribute(this.win, 2));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4000);
    return g;
  }
}

const SKIRT = 0.32; // o chão "continua" até 32% do raio abaixo do horizonte (cobre a borda do chão visto de cima)

/** Faixa contínua (montanha/colina/floresta): uma coluna (base, topo) por passo de azimute. */
function addStrip(M, { R, heights, snow, cols, fade, kind }) {
  const N = heights.length - 1, ds = (2 * Math.PI * R) / N;
  const base = [];
  for (let j = 0; j <= N; j++) {
    const az = (j / N) * Math.PI * 2, x = R * Math.cos(az), z = R * Math.sin(az);
    const h = heights[j];
    // inclinação suavizada (±3 colunas): o relevo serrilhado não vira listras verticais de luz; floresta (copas) não usa
    const w = 3, slope = kind === 2 ? 0 : Math.max(-1.2, Math.min(1.2, (heights[Math.min(N, j + w)] - heights[Math.max(0, j - w)]) / (2 * w * ds)));
    const par = [fade, slope, snow ? snow[j] : 0, kind], win = [j * ds, 0];
    const b = M.v(x, -R * SKIRT, z, cols[j], par, win);
    const t = M.v(x, h, z, cols[j], par, win);
    base.push([b, t]);
  }
  for (let j = 0; j < N; j++) { const [b0, t0] = base[j], [b1, t1] = base[j + 1]; M.quad(b0, t0, t1, b1); }
}

function mountains(M, rng, seed) {
  const layers = [
    { R: 2650, peak: 520, fade: 0.78, cells: 4, N: 900, rock: [0.36, 0.38, 0.46] },
    { R: 2050, peak: 300, fade: 0.6, cells: 5, N: 900, rock: [0.30, 0.31, 0.36] },
    { R: 1500, peak: 160, fade: 0.4, cells: 6, N: 900, rock: [0.24, 0.24, 0.25] },
  ];
  layers.forEach((L, li) => {
    const hs = [], sn = [], cl = [];
    for (let j = 0; j <= L.N; j++) {
      const t = j / L.N, s = seed + li * 101;
      const env = 0.2 + 0.8 * sstep(0.25, 0.75, pn(t, L.cells, s + 5));
      let r = 0, a = 1, tot = 0;
      for (const c of [4, 9, 19, 41, 83]) { const n = pn(t, c * (li === 0 ? 1 : li === 1 ? 2 : 3), s + c); r += a * Math.pow(1 - Math.abs(2 * n - 1), 1.5); tot += a; a *= 0.5; }
      hs.push(L.peak * env * (0.18 + 0.82 * (r / tot) * 1.35) + L.peak * 0.06);
      sn.push(L.peak * (0.62 + 0.16 * (pn(t, 31, s + 9) - 0.5)));
      const v = 0.85 + 0.3 * pn(t, 61, s + 13);
      cl.push([L.rock[0] * v, L.rock[1] * v, L.rock[2] * v]);
    }
    addStrip(M, { R: L.R, heights: hs, snow: sn, cols: cl, fade: L.fade, kind: 0 });
  });
}

function hills(M, rng, seed) {
  const layers = [
    { R: 2100, peak: 120, fade: 0.64, cells: 4, N: 720, col: [0.10, 0.17, 0.09] },
    { R: 1500, peak: 85, fade: 0.48, cells: 6, N: 720, col: [0.09, 0.16, 0.07] },
    { R: 1050, peak: 55, fade: 0.32, cells: 8, N: 900, col: [0.07, 0.13, 0.06], teeth: 7 },
  ];
  layers.forEach((L, li) => {
    const hs = [], cl = [];
    for (let j = 0; j <= L.N; j++) {
      const t = j / L.N, s = seed + li * 77;
      let h = 14 + L.peak * (0.55 * pn(t, L.cells, s + 3) + 0.3 * pn(t, L.cells * 3, s + 5) + 0.15 * pn(t, L.cells * 8, s + 7));
      if (L.teeth) h += L.teeth * hash1(Math.floor(j / 2), s + 17);
      hs.push(h);
      const v = 0.8 + 0.5 * pn(t, 41, s + 11), tone = pn(t, 9, s + 21);
      cl.push([L.col[0] * v * (0.8 + 0.5 * tone), L.col[1] * v, L.col[2] * v * (1.1 - 0.4 * tone)]);
    }
    addStrip(M, { R: L.R, heights: hs, cols: cl, fade: L.fade, kind: 1 });
  });
}

function forest(M, rng, seed) {
  const layers = [
    { R: 1250, base: 30, tall: 34, fade: 0.5, N: 1500 },
    { R: 900, base: 26, tall: 32, fade: 0.36, N: 1400 },
    { R: 650, base: 22, tall: 28, fade: 0.24, N: 1300 },
  ];
  layers.forEach((L, li) => {
    const hs = new Array(L.N + 1), cl = [];
    const s = seed + li * 53;
    for (let j = 0; j <= L.N; j++) { const t = j / L.N; hs[j] = L.base * (0.6 + 0.8 * pn(t, 9, s + 1)) + 10 * pn(t, 37, s + 2); }
    // copas: cones (coníferas) e arredondadas
    let c = 0;
    while (c < L.N) {
      const hw = 3 + Math.floor(rng() * 5), H = L.tall * (0.4 + 0.6 * rng()) * (0.7 + 0.5 * pn(c / L.N, 13, s + 4));
      const conifer = rng() < 0.62;
      for (let d = -hw; d <= hw; d++) {
        const j = c + d; if (j < 0 || j > L.N) continue;
        const u = 1 - Math.abs(d) / (hw + 0.5);
        const shape = conifer ? Math.pow(u, 0.95) : Math.sqrt(Math.max(0, 1 - (d / (hw + 0.5)) ** 2)) * 0.8;
        hs[j] = Math.max(hs[j], L.base * 0.7 + H * shape);
      }
      c += Math.max(1, Math.floor(hw * (1.0 + rng() * 0.8)));
    }
    hs[L.N] = hs[0];
    for (let j = 0; j <= L.N; j++) {
      const v = 0.75 + 0.55 * hash1(Math.floor(j / 3), s + 8), tone = pn(j / L.N, 17, s + 9);
      cl.push([0.045 * v * (0.8 + 0.6 * tone), 0.085 * v, 0.045 * v]);
    }
    addStrip(M, { R: L.R, heights: hs, cols: cl, fade: L.fade, kind: 2 });
  });
}

/** Prédios: caixas de largura/altura variadas, degraus no topo, caixas-d'água e antenas. */
function skyline(M, rng, seed) {
  const layers = [{ R: 1350, fade: 0.68, scale: 1.25 }, { R: 900, fade: 0.38, scale: 1 }];
  layers.forEach((L, li) => {
    const len = 2 * Math.PI * L.R, s = seed + li * 91;
    const box = (s0, s1, y0, y1, col, kind, winOn) => {
      const a0 = s0 / L.R, a1 = s1 / L.R;
      const x0 = L.R * Math.cos(a0), z0 = L.R * Math.sin(a0), x1 = L.R * Math.cos(a1), z1 = L.R * Math.sin(a1);
      const par = [L.fade, 0, 0, kind];
      const ya = y0 < 0 ? -L.R * SKIRT : y0;
      const b0 = M.v(x0, ya, z0, col, par, [s0, winOn]), t0 = M.v(x0, y1, z0, col, par, [s0, winOn]);
      const t1 = M.v(x1, y1, z1, col, par, [s1, winOn]), b1 = M.v(x1, ya, z1, col, par, [s1, winOn]);
      M.quad(b0, t0, t1, b1);
    };
    let pos = 0;
    while (pos < len - 1) {
      const t = pos / len;
      const cluster = sstep(0.3, 0.8, pn(t, 9, s + 1)), cluster2 = pn(t, 23, s + 2);
      let w = (16 + rng() * 40) * L.scale; w = Math.min(w, len - pos);
      let h = (22 + (0.2 + 0.8 * cluster) * Math.pow(rng(), 1.4) * 230 + cluster2 * 40) * L.scale;
      if (rng() < 0.12) h = 8 + rng() * 14; // quarteirão baixo
      const g = 0.11 + 0.14 * rng(), tint = rng();
      const col = [g * (0.9 + 0.2 * tint), g * 0.98, g * (1.05 + 0.25 * (1 - tint))];
      const s0 = pos, s1 = pos + w;
      box(s0, s1, -1, h, col, 3, 1);
      if (h > 60 && rng() < 0.28) { // degrau no topo
        const tw = w * (0.4 + 0.2 * rng()), th = h * (0.12 + 0.1 * rng()), c0 = s0 + (w - tw) / 2;
        box(c0, c0 + tw, h, h + th, col, 3, 1);
        if (rng() < 0.5) box(c0 + tw / 2 - 1.2, c0 + tw / 2 + 1.2, h + th, h + th + 28 + rng() * 40, [0.07, 0.07, 0.08], 4, 0);
      } else if (h > 110 && rng() < 0.3) { // antena
        box(s0 + w / 2 - 1.2, s0 + w / 2 + 1.2, h, h + 26 + rng() * 50, [0.07, 0.07, 0.08], 4, 0);
      } else if (h < 90 && rng() < 0.22) { // caixa-d'água
        const tw = Math.min(w * 0.4, 9);
        box(s0 + w * 0.3, s0 + w * 0.3 + tw, h, h + 9, [0.1, 0.09, 0.08], 4, 0);
      }
      pos += w + (rng() < 0.12 ? 4 + rng() * 10 : 0);
    }
  });
}

const BUILD = { mountains, hills, forest, skyline };

// ------------------------------------------------------------------ shaders
const vert = /* glsl */`
  attribute vec3 aCol; attribute vec4 aPar; attribute vec2 aWin;
  varying vec3 vRad; varying vec3 vCol; varying vec4 vPar; varying vec2 vWin; varying float vY; varying float vR;
  void main() {
    vRad = position; vCol = aCol; vPar = aPar; vWin = aWin; vY = position.y; vR = length(position.xz);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * wp;
    gl_Position.z = gl_Position.w; // plano distante, como o céu
  }
`;
const frag = /* glsl */`
  uniform vec3 horizon; uniform vec3 zenith; uniform vec3 sunDir; uniform vec3 sunColor; uniform float sunVis; uniform float stars;
  uniform float intensity; uniform float flash; uniform vec3 tint; uniform float tintStrength; uniform vec3 groundTint; uniform float fadeK; uniform float camAbove; uniform float edgeT;
  varying vec3 vRad; varying vec3 vCol; varying vec4 vPar; varying vec2 vWin; varying float vY; varying float vR;
  float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    float kind = vPar.w;
    float y = vY;
    float ht = clamp(y / (vR * 0.14), 0.0, 1.0);
    vec3 albedo = vCol;
    if (kind < 0.5) { // montanha: mata na base, rocha, neve nos picos
      float rag = sin(vWin.x * 0.05) * 0.05 + sin(vWin.x * 0.17 + 1.3) * 0.035 + sin(vWin.x * 0.43) * 0.018;
      float r = y / max(vPar.z, 1.0) + rag;
      albedo = mix(vec3(0.05, 0.085, 0.05), vCol, smoothstep(0.2, 0.5, r));
      albedo = mix(albedo, vec3(0.86, 0.9, 0.97), smoothstep(0.96, 1.05, r));
    } else if (kind < 1.5) { albedo *= 0.8 + 0.5 * ht; }
    vec3 rad = normalize(vec3(vRad.x, 0.0, vRad.z));
    vec3 T = vec3(-rad.z, 0.0, rad.x);
    vec3 N = normalize(-rad * 0.6 + vec3(0.0, 0.5, 0.0) - T * vPar.y * 2.5);
    float ndl = max(dot(N, sunDir), 0.0);
    vec3 amb = mix(horizon, zenith, 0.45) * 0.85;
    vec3 col = albedo * (amb + sunColor * ndl * sunVis * 0.9);
    // janelas acesas à noite (discretas) nos prédios
    if (kind > 2.5 && kind < 3.5 && stars > 0.02 && vWin.y > 0.5 && y > 0.0) {
      vec2 g = vec2(vWin.x / 7.0, y / 9.0), cell = floor(g), f = fract(g);
      float on = step(0.55, h21(cell + 7.0)) * step(0.2, f.x) * step(f.x, 0.8) * step(0.22, f.y) * step(f.y, 0.74);
      vec3 wc = mix(vec3(1.0, 0.76, 0.42), vec3(0.62, 0.86, 1.0), step(0.86, h21(cell + 3.0)));
      col += wc * on * stars * 1.0 * (1.0 - vPar.x * 0.55);
    }
    // névoa atmosférica: a cor do horizonte engole o que está longe (e os vales mais que os picos)
    float fade = clamp((vPar.x * (1.0 - 0.35 * ht) + 0.1 * (1.0 - ht)) * fadeK, 0.0, 0.97);
    col = mix(col, horizon, fade);
    // abaixo do horizonte: o chão continua até a névoa. Na altura onde a borda real do chão aparece (tan da depressão = edgeT)
    // a cor é a do chão; daí até o horizonte ela sobe para a cor da névoa — a borda do mapa não vira uma linha
    float below = smoothstep(0.0, -0.07 * vR, y);
    float dep = (camAbove - y) / vR;
    vec3 gcol = groundTint * (amb * 0.75 + sunColor * 0.32 * sunVis);
    float gt = clamp(dep / max(edgeT, 0.004), 0.0, 1.0);
    gcol = mix(horizon, gcol, 1.0 - pow(1.0 - gt, 3.0)); // cor do chão quase até o horizonte; a névoa só engole a faixa final
    col = mix(col, gcol, below);
    col += vec3(0.45, 0.5, 0.65) * flash * 0.25;
    if (tintStrength > 0.0) {
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, l * tint * 2.2 + tint * 0.02, tintStrength);
    }
    gl_FragColor = vec4(col * intensity, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class VistaRing {
  /** `sky` = SkyDome: o anel reaproveita as MESMAS uniforms de cor do céu (horizonte, zênite, sol, tingimento). */
  constructor(sky) {
    const su = sky.uniforms;
    this.uniforms = {
      horizon: su.horizon, zenith: su.zenith, sunDir: su.sunDir, sunColor: su.sunColor, sunVis: su.sunVis, stars: su.stars,
      intensity: su.intensity, flash: su.flash, tint: su.tint, tintStrength: su.tintStrength,
      groundTint: { value: new THREE.Color(0.23, 0.24, 0.25) }, fadeK: { value: 1 }, camAbove: { value: 0 }, edgeT: { value: 0.02 },
    };
    this.material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide, depthWrite: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -999; // logo depois do céu (-1000), antes de tudo que escreve profundidade
    this.mesh.visible = false;
    this.mesh.raycast = () => { };
    this.mesh.userData.noAO = true; this.mesh.userData.noDepth = true; this.mesh.userData.noPick = true; this.mesh.userData.isVista = true;
    this.kind = 'none'; this.seed = -1;
  }

  /** Troca o perfil (regera a geometria só quando o tipo ou a semente mudam). */
  setKind(kind, seed = 0) {
    if (kind === this.kind && seed === this.seed) return false;
    this.kind = kind; this.seed = seed;
    this.mesh.geometry.dispose();
    const fn = BUILD[kind];
    if (!fn) { this.mesh.geometry = new THREE.BufferGeometry(); return true; }
    const M = new Mesher();
    fn(M, mulberry32(seed * 7919 + 17), seed);
    this.mesh.geometry = M.build();
    return true;
  }

  /** Posição (segue a câmera em XZ; a altura acompanha de leve) e cor do chão em volta. */
  update(camera, visible, groundColor, groundHalf = 100) {
    const on = visible && this.kind !== 'none';
    this.mesh.visible = on;
    if (!on) return;
    const c = camera.position, my = Math.min(120, Math.max(0, c.y * 0.85));
    this.mesh.position.set(c.x, my, c.z);
    this.uniforms.camAbove.value = c.y - my;
    this.uniforms.edgeT.value = Math.max(0, c.y) / Math.max(60, groundHalf); // tan da depressão em que a borda do chão aparece
    if (groundColor) this.uniforms.groundTint.value.copy(groundColor);
  }

  dispose() { this.mesh.geometry.dispose(); this.material.dispose(); }
}
