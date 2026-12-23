// V9 (4.3, P3): atlas 1024² das plantações (pintado em canvas) e o MATERIAL ÚNICO das culturas ('vtt-crop-1'): caule e folhas
// balançam na mesma onda da grama (vttLean + vttArc), o token que atravessa afasta as plantas (mesmo pisoteio da grama). O solo, o
// arrozal e a meda de feno usam o mesmo material numa malha comum. Sem document (testes em Node) o material sai sem mapa.
//
// Atributos (além de position/normal/uv/color):
//   aSway (vec4): x = fração na altura da planta (folha: a do ponto de inserção) · y = fração ao longo da folha · z = fase da folha ·
//                 w = comprimento da folha (m); 0 = caule/fruto
//   aCrop (vec3): x = altura da planta (m); 0 = peça parada · y = classe de balanço (0 milho, 1 cereal, 2 baixa, 3 rama macia) ·
//                 z = grupo opcional (>0: some em parte das plantas) ou -1 (caule quebrável do milho seco)
import * as THREE from 'three';
import { mat } from '../kit3d.js';
import { prng } from '../plantKit.js';
import { WIND_U, WIND_GLSL, WAVE_GLSL, SWAY, SWAY_GLSL } from '../../engine/wind.js';
import { GRASS_SHARED } from '../../engine/nature.js';
import { patchSurfaceShader } from '../../engine/groundCover.js';
import { patchToonShader } from '../../engine/grading.js';

export const SIZE = 1024;
/** Regiões [x, y, largura, altura] em pixels do canvas (y para baixo). Folhas: base no alto da região, ponta embaixo. */
export const ATLAS = {
  soil: [0, 0, 384, 384], leafLong: [384, 0, 128, 512], leafBroad: [512, 0, 256, 256], leafLobed: [768, 0, 256, 256],
  leafPalm: [512, 256, 256, 256], leafCrisp: [768, 256, 256, 256], skin: [0, 384, 256, 256], kernels: [256, 384, 128, 256],
  husk: [512, 512, 128, 256], stalk: [640, 512, 64, 256], ear: [704, 512, 64, 256], straw: [768, 512, 256, 256],
  root: [0, 640, 128, 128], white: [0, 1000, 16, 16],
};
/** Ganho das cores por vértice nas peças com textura em tons de cinza (#dcdcdc ≈ 0,72 linear). */
export const TINT = 1.38;

const cl = v => v < 0 ? 0 : v > 1 ? 1 : v;
/** uv da região em s,t ∈ 0..1 (t = 0 no alto da região). Fica 3 px para dentro (mipmap). */
export function atlasUV(region, s, t) {
  const [x, y, w, h] = ATLAS[region], m = region === 'soil' ? 40 : w > 32 ? 3 : 1;   // terra: margem maior (o mipmap trazia o claro do vizinho)
  return [(x + m + cl(s) * (w - 2 * m)) / SIZE, 1 - (y + m + cl(t) * (h - 2 * m)) / SIZE];
}

function paintAtlas(g) {
  const R = prng(1907);
  g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, SIZE, SIZE);
  const clip = (name, fn) => {
    const [x, y, w, h] = ATLAS[name];
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(w, h); g.restore();
  };
  const line = (x0, y0, x1, y1, c, lw = 1) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const curveL = (x0, y0, cx, cy, x1, y1, c, lw) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke(); };
  const speck = (w, h, n, c, a = 1.6) => { g.fillStyle = c; for (let i = 0; i < n; i++) g.fillRect(R() * w, R() * h, a * R() + 0.6, a * R() + 0.6); };
  const blot = (x, y, r, c, a) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${c},${a})`); gr.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  g.lineCap = 'round';

  // terra: torrões, palha e pedrinhas (cor final; o vértice só escurece o vale)
  clip('soil', (w, h) => {
    g.fillStyle = '#5a4029'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 520; i++) blot(R() * w, R() * h, 4 + R() * 15, R() < 0.5 ? '74,53,36' : '107,77,51', 0.55 + R() * 0.4);
    for (let i = 0; i < 900; i++) {   // torrões com luz em cima e sombra embaixo
      const x = R() * w, y = R() * h, r = 1.2 + R() * 3.4;
      g.fillStyle = 'rgba(30,19,10,0.55)'; g.beginPath(); g.ellipse(x + 1, y + 1.4, r, r * 0.75, R() * 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = R() < 0.5 ? '#6e5036' : '#7a5b3f'; g.beginPath(); g.ellipse(x, y, r * 0.8, r * 0.6, R() * 3, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 130; i++) { const x = R() * w, y = R() * h, a = R() * Math.PI, l = 6 + R() * 16; line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, R() < 0.5 ? 'rgba(186,158,96,0.8)' : 'rgba(146,118,70,0.8)', 1 + R()); }
    for (let i = 0; i < 70; i++) { const x = R() * w, y = R() * h, r = 1.5 + R() * 2.6; g.fillStyle = 'rgba(25,18,12,0.5)'; g.beginPath(); g.ellipse(x + 1, y + 1.5, r, r * 0.8, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = ['#8d8478', '#a2988a', '#6f675c'][(R() * 3) | 0]; g.beginPath(); g.ellipse(x, y, r, r * 0.75, R() * 3, 0, Math.PI * 2); g.fill(); }
    speck(w, h, 2600, 'rgba(24,14,6,0.45)', 2);
  });

  // folha comprida (milho, alho-poró, arroz): nervuras paralelas e nervura central clara
  clip('leafLong', (w, h) => {
    for (let x = 4; x < w; x += 5 + R() * 3) { let px = x; for (let y = 0; y < h; y += 64) { const nx = px + R() * 3 - 1.5; line(px, y, nx, y + 64, R() < 0.6 ? 'rgba(120,120,120,0.42)' : 'rgba(255,255,255,0.55)', 0.8 + R() * 1.4); px = nx; } }
    const gr = g.createLinearGradient(w / 2 - 14, 0, w / 2 + 14, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(w / 2 - 14, 0, 28, h);
    line(w / 2 - 7, 0, w / 2 - 3, h, 'rgba(110,110,110,0.45)', 1.2);
    for (const e of [2, w - 2]) line(e, 0, e, h, 'rgba(100,90,70,0.5)', 4);
    speck(w, h, 500, 'rgba(90,90,90,0.28)');
  });

  // folha larga (repolho): nervura central grossa, ramificações claras e bolhas do limbo
  const veined = (w, h, main, side, ripple) => {
    for (let i = 0; i < 150; i++) blot(R() * w, R() * h, 4 + R() * 13, R() < 0.5 ? '130,130,130' : '255,255,255', 0.3);
    for (let i = 0; i < 9; i++) {
      const y = 14 + i * h / 10;
      for (const s of [-1, 1]) {
        const ex = w / 2 + s * w * 0.49, ey = y + h * 0.14 + R() * 14;
        curveL(w / 2, y, w / 2 + s * w * 0.2, y + h * 0.02, ex, ey, `rgba(255,255,255,${side})`, 3.2 - i * 0.18);
        for (let k = 1; k <= 3; k++) { const t = k / 4, x = w / 2 + (ex - w / 2) * t, yy = y + (ey - y) * t * t; curveL(x, yy, x + s * 8, yy + 9, x + s * (10 + R() * 14), yy + 20 + R() * 12, `rgba(255,255,255,${side * 0.6})`, 1.2); }
        curveL(w / 2, y + 5, w / 2 + s * w * 0.2, y + h * 0.04, ex, ey + 6, 'rgba(110,110,110,0.3)', 1.2);
      }
    }
    g.beginPath(); g.moveTo(w / 2 - main, 0); g.lineTo(w / 2 + main, 0); g.lineTo(w / 2 + 1, h); g.lineTo(w / 2 - 1, h); g.closePath();
    g.fillStyle = '#ffffff'; g.fill();
    if (ripple) for (let i = 0; i < 200; i++) { const x = R() * w, y = R() * h; if (Math.abs(x - w / 2) > main) line(x, y, x + R() * 9 - 4.5, y + R() * 5, 'rgba(100,100,100,0.4)', 1.4); }
    speck(w, h, 500, 'rgba(80,80,80,0.24)');
  };
  clip('leafBroad', (w, h) => veined(w, h, 11, 0.95, false));
  clip('leafLobed', (w, h) => veined(w, h, 8, 0.75, true));
  clip('leafCrisp', (w, h) => veined(w, h, 26, 0.9, true));
  // folha de abóbora: nervuras saindo da base (palmada) e manchas claras
  clip('leafPalm', (w, h) => {
    for (let i = 0; i < 110; i++) blot(R() * w, R() * h, 5 + R() * 16, R() < 0.55 ? '255,255,255' : '120,120,120', 0.32);
    for (let k = -3; k <= 3; k++) {
      const a = Math.PI / 2 + k * 0.42, x1 = w / 2 + Math.cos(a) * w * 0.62, y1 = 6 + Math.sin(a) * h * 0.95;
      line(w / 2, 4, x1, y1, 'rgba(255,255,255,0.95)', 5 - Math.abs(k) * 0.8);
      for (let j = 1; j < 6; j++) { const t = j / 6, x = w / 2 + (x1 - w / 2) * t, y = 4 + (y1 - 4) * t; for (const s of [-1, 1]) line(x, y, x + Math.cos(a + s * 0.8) * 34, y + Math.sin(a + s * 0.8) * 34, 'rgba(255,255,255,0.55)', 1.4); }
    }
    speck(w, h, 700, 'rgba(70,70,70,0.3)');
  });
  // casca de abóbora: estrias verticais, sardas e manchas
  clip('skin', (w, h) => {
    for (let x = 0; x < w; x += 4) line(x + R() * 3, 0, x + R() * 8 - 4, h, `rgba(${R() < 0.5 ? '130,130,130' : '255,255,255'},${0.18 + R() * 0.3})`, 1 + R() * 2);
    for (let i = 0; i < 60; i++) blot(R() * w, R() * h, 5 + R() * 18, R() < 0.5 ? '150,150,150' : '255,255,255', 0.4);
    speck(w, h, 1100, 'rgba(255,255,255,0.7)', 2); speck(w, h, 500, 'rgba(90,90,90,0.4)');
  });
  // grãos de milho: fileiras de grãos abaulados com sombra entre eles
  clip('kernels', (w, h) => {
    g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, w, h);
    const cw = w / 6, ch = h / 17;
    for (let i = -1; i < 7; i++) for (let j = -1; j < 18; j++) {
      const x = i * cw + cw / 2, y = j * ch + (i % 2) * ch * 0.45 + ch / 2;
      const gr = g.createRadialGradient(x - cw * 0.14, y - ch * 0.16, 1, x, y, cw * 0.62); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#e2e2e2'); gr.addColorStop(1, '#a4a4a4');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, cw * 0.46, ch * 0.47, 0, 0, Math.PI * 2); g.fill();
    }
  });
  // palha da espiga: fibras longas
  clip('husk', (w, h) => {
    for (let x = 1; x < w; x += 3.5) { let px = x; for (let y = 0; y < h; y += 32) { const nx = px + R() * 3 - 1.5; line(px, y, nx, y + 32, R() < 0.5 ? 'rgba(120,108,80,0.55)' : 'rgba(255,255,255,0.75)', 0.8 + R() * 1.6); px = nx; } }
    speck(w, h, 200, 'rgba(100,80,50,0.45)');
  });
  // caule: fibras e o anel do nó no começo de cada pedaço
  clip('stalk', (w, h) => {
    for (let x = 1; x < w; x += 3) line(x + R(), 0, x + R() * 2 - 1, h, R() < 0.5 ? 'rgba(110,110,90,0.45)' : 'rgba(255,255,255,0.55)', 0.8 + R());
    g.fillStyle = 'rgba(70,55,28,0.85)'; g.fillRect(0, 0, w, 11);
    g.fillStyle = 'rgba(255,250,220,0.85)'; g.fillRect(0, 11, w, 6);
    speck(w, h, 120, 'rgba(90,60,30,0.45)');
  });
  // espiga de trigo / panícula: escamas em 2 fileiras
  clip('ear', (w, h) => {
    g.fillStyle = '#b8b8b8'; g.fillRect(0, 0, w, h);
    const n = 13, ch = h / n;
    for (let j = 0; j < n + 1; j++) for (const s of [-1, 1]) {
      const x = w / 2 + s * w * 0.21, y = j * ch + (s > 0 ? ch * 0.5 : 0);
      g.save(); g.translate(x, y); g.rotate(-s * 0.42);
      const gr = g.createLinearGradient(0, -ch * 0.8, 0, ch * 0.8); gr.addColorStop(0, '#9a9a9a'); gr.addColorStop(0.55, '#f4f4f4'); gr.addColorStop(1, '#ffffff');
      g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, w * 0.2, ch * 0.86, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(80,70,40,0.6)'; g.lineWidth = 1.4; g.stroke();
      line(0, -ch * 0.6, 0, ch * 0.7, 'rgba(120,100,60,0.5)', 1);
      g.restore();
    }
  });
  // palha solta (meda de feno)
  clip('straw', (w, h) => {
    g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1100; i++) {
      const x = R() * w, y = R() * h, a = Math.PI / 2 + (R() - 0.5) * 0.9, l = 14 + R() * 34;
      line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, ['#8e8e8e', '#d8d8d8', '#f6f6f6', '#ffffff', '#a2a2a2'][(R() * 5) | 0], 1 + R() * 1.7);
    }
  });
  // raiz (cenoura, nabo, daikon): anéis e marcas
  clip('root', (w, h) => {
    for (let i = 0; i < 26; i++) { const y = R() * h, x = R() * w; line(x, y, x + 12 + R() * 40, y + R() * 4 - 2, 'rgba(120,110,100,0.55)', 1 + R()); }
    speck(w, h, 260, 'rgba(90,70,50,0.35)');
  });
}

let _tex = null;
/** Textura do atlas (criada no 1º uso; null fora do navegador). */
export function cropTexture() {
  if (_tex || typeof document === 'undefined') return _tex;
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const g = c.getContext('2d');
  if (!g) return null;
  paintAtlas(g);
  _tex = new THREE.CanvasTexture(c);
  _tex.colorSpace = THREE.SRGBColorSpace; _tex.anisotropy = 4;
  _tex.userData.shared = true;
  return _tex;
}

// ================================================================ material único
const v2 = k => `vec2(${SWAY[k][0].toFixed(3)}, ${SWAY[k][1].toFixed(3)})`;
const PARS = `
attribute vec4 aSway; attribute vec3 aCrop;
uniform vec4 uTramplePositions[16]; uniform int uTrampleCount;
` + WIND_GLSL + WAVE_GLSL + SWAY_GLSL + `
vec3 vcRot(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
`;
const VERT = `#include <begin_vertex>
{
  mat4 cM = modelMatrix;
  vec2 cxz = vec2(0.0);
  #ifdef USE_INSTANCING
    cM = modelMatrix * instanceMatrix;
    cxz = instanceMatrix[3].xz;
  #endif
  // fase/sorteio por planta: posição local crua da instância (não muda ao balançar nem ao trocar de nível)
  float cph = fract(sin(dot(cxz, vec2(12.9898, 78.233))) * 43758.5453);
  bool hide = aCrop.z > 0.5 && fract(cph * (7.31 + aCrop.z * 3.17)) > 0.55;   // peças opcionais (2ª espiga, 2ª abóbora)
  if (hide) transformed = vec3(0.0, -0.04, 0.0);
  else if (aCrop.x > 0.001) {
    // milho seco: 1 caule em cada 4 quebra a 60% da altura (tudo o que está acima tomba junto)
    if (aCrop.z < -0.5 && aSway.x > 0.6 && fract(cph * 13.7) < 0.25) {
      vec3 piv = vec3(0.0, aCrop.x * 0.6, 0.0);
      float ang = fract(cph * 29.3) * 6.2832;
      transformed = piv + vcRot(transformed - piv, vec3(cos(ang), 0.0, sin(ang)), 1.7 + fract(cph * 51.0) * 0.7);
    }
    int cls = int(aCrop.y + 0.5);
    vec2 sw = cls == 0 ? ${v2('corn')} : (cls == 1 ? ${v2('wheat')} : ${v2('under')});
    vec2 lw = cls == 0 ? ${v2('cornLeaf')} : (cls == 1 ? ${v2('wheat')} : (cls == 3 ? ${v2('flower')} : ${v2('under')}));
    vec3 base = cM[3].xyz;
    float Hw = aCrop.x * length(cM[1].xyz);
    vec2 lean = vttLean(base.xz, cph, sw.x, sw.y);
    float push = 0.0; vec2 away = vec2(0.0);
    #ifdef USE_INSTANCING
    for (int i = 0; i < 16; i++) {
      if (i >= uTrampleCount) break;
      vec2 d = base.xz - uTramplePositions[i].xy;
      float l = length(d), rr = uTramplePositions[i].z + 0.45;
      if (l < rr) { float k = (1.0 - l / rr) * uTramplePositions[i].w; vec2 dn = d / max(l, 0.001); lean += dn * k * 1.3; away += dn * k; push = max(push, k); }
    }
    #endif
    float ll = length(lean); if (ll > 1.35) lean *= 1.35 / ll;
    vec3 d = vttArc(lean, Hw, clamp(aSway.x, 0.0, 1.2));
    if (aSway.w > 0.0) {
      // folha: 2º arco a partir do ponto de inserção, e um tremor de leve
      vec2 lf = vttLean(base.xz, cph + aSway.z, lw.x, lw.y);
      float lh = aSway.w * length(cM[0].xyz);
      d += vttArc(lf, lh, aSway.y);
      d.xz += vec2(-lf.y, lf.x) * sin(uWindTime * 3.4 + aSway.z * 6.2832 + cph * 6.2832 + aSway.y * 2.5) * 0.07 * aSway.y * aSway.y * lh;
    }
    // pisoteio: as plantas abrem para os lados e abaixam
    float hy = max(0.0, transformed.y) * length(cM[1].xyz);
    d.xz += away * (0.12 + 0.2 * aSway.y) * min(1.0, hy / 0.3);
    d.y -= push * hy * 0.32;
    vec3 c0 = cM[0].xyz, c1 = cM[1].xyz, c2 = cM[2].xyz;
    transformed += vec3(dot(c0, d) / max(dot(c0, c0), 1e-6), dot(c1, d) / max(dot(c1, c1), 1e-6), dot(c2, d) / max(dot(c2, c2), 1e-6));
  }
}`;

export function cropMat() {
  return mat('vtt-crop-1', () => {
    const m = new THREE.MeshStandardMaterial({ map: cropTexture(), vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
    m.name = 'vtt-crop';
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, WIND_U, { uTramplePositions: GRASS_SHARED.uTramplePositions, uTrampleCount: GRASS_SHARED.uTrampleCount });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + PARS).replace('#include <begin_vertex>', VERT);
      // folha fina: o verso recebe a mesma luz da face de cima (luz atravessando), um pouco mais escuro — sem isso virava preto
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n\tnormal *= faceDirection;\n\tif (!gl_FrontFacing) diffuseColor.rgb *= 0.8;\n#endif');
      patchSurfaceShader(sh, m); patchToonShader(sh, m);
    };
    m.customProgramCacheKey = () => 'vtt-crop-1';
    return m;
  });
}
