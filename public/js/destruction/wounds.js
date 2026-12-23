// Ferimentos nos tokens (token.wounds sincronizado): cortes, buracos de bala, hematomas, queimaduras e
// garras desenhados numa textura pequena por token e misturados no billboard por um patch no shader do
// material do token — mascarado pelo alfa da imagem, então só aparecem sobre o corpo (imagem, spritesheet,
// boneco 'doll' do pacote A...). Também o toco e o recorte do membro arrancado (desmembramento).
// O patch entra UMA vez, quando a mídia do token fica pronta (evento 'token.media'), já com texturas
// vazias compartilhadas: ferir/curar/arrancar só trocam a textura do uniform e redesenham o canvas —
// nunca mudam o programa do shader (antes o patch entrava no 1º ferimento → shader novo compilado na hora,
// travando todos os clientes). Convive com o patch de molhado do pacote D (chave de cache encadeada).
import * as THREE from 'three';
import { registerTokenAddon } from '../engine/entities/tokenView.js';
import { rng, LIMBS, LIMB_REGION, limbCovered } from './rules.js';
import { moldMaterial } from './warm.js';

function drawWound(g, W, H, w) {
  const x = w.u * W, y = (1 - w.v) * H, s = (w.s || 1) * W / 128;
  const R = rng(Math.floor((w.t || 1) % 1e6) + Math.floor(w.u * 1000));
  g.save();
  g.translate(x, y);
  g.rotate(w.r || 0);
  const drip = (x0, y0, wd) => {
    const len = (9 + R() * 26) * s;
    g.strokeStyle = 'rgba(105,0,4,0.9)'; g.lineWidth = wd; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + (R() - 0.5) * 3 * s, y0 + len * 0.5, x0 + (R() - 0.5) * 2 * s, y0 + len); g.stroke();
  };
  // mancha de sangue embebendo a roupa/pele em volta (mais gore)
  if (w.k !== 'bruise' && w.k !== 'burn') {
    const gr0 = g.createRadialGradient(0, 0, 0, 0, 0, 16 * s);
    gr0.addColorStop(0, 'rgba(95,0,4,0.55)'); gr0.addColorStop(0.6, 'rgba(80,0,3,0.25)'); gr0.addColorStop(1, 'rgba(80,0,3,0)');
    g.fillStyle = gr0; g.beginPath(); g.ellipse(0, 4 * s, 13 * s, 17 * s, 0, 0, 6.283); g.fill();
  }
  if (w.k === 'hole') {
    let gr = g.createRadialGradient(0, 0, 0, 0, 0, 6 * s);
    gr.addColorStop(0, 'rgba(20,0,0,1)'); gr.addColorStop(0.35, 'rgba(70,0,3,0.95)'); gr.addColorStop(0.6, 'rgba(120,8,10,0.7)'); gr.addColorStop(1, 'rgba(120,10,10,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 6 * s, 0, 7); g.fill();
    g.rotate(-(w.r || 0));
    drip(0, 2 * s, 1.8 * s);
  } else if (w.k === 'bruise') {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 11 * s);
    gr.addColorStop(0, 'rgba(70,30,90,0.55)'); gr.addColorStop(0.6, 'rgba(60,40,100,0.3)'); gr.addColorStop(1, 'rgba(80,60,40,0)');
    g.fillStyle = gr; g.scale(1, 0.75); g.beginPath(); g.arc(0, 0, 11 * s, 0, 7); g.fill();
  } else if (w.k === 'burn') {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 12 * s);
    gr.addColorStop(0, 'rgba(15,8,4,0.9)'); gr.addColorStop(0.45, 'rgba(40,14,6,0.75)'); gr.addColorStop(0.75, 'rgba(140,40,10,0.35)'); gr.addColorStop(1, 'rgba(140,40,10,0)');
    g.fillStyle = gr;
    g.beginPath();
    for (let k = 0; k <= 14; k++) { const a = (k / 14) * 6.283, r = 12 * s * (0.7 + R() * 0.45); k ? g.lineTo(Math.cos(a) * r, Math.sin(a) * r) : g.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.fill();
  } else {
    const lines = w.k === 'claw' ? [-4, 0, 4] : [0];
    for (const off of lines) {
      const len = (w.k === 'claw' ? 16 : 22) * s;
      // borda escura + miolo vermelho + reflexo fino
      const path = () => {
        g.beginPath();
        g.moveTo(-len / 2, off * s);
        for (let i = 1; i <= 6; i++) g.lineTo(-len / 2 + (len * i) / 6, off * s + (R() - 0.5) * 2.2 * s);
      };
      g.lineCap = 'round';
      path(); g.strokeStyle = 'rgba(90,0,4,0.55)'; g.lineWidth = 5 * s; g.stroke();
      path(); g.strokeStyle = 'rgba(45,0,2,0.95)'; g.lineWidth = 2.6 * s; g.stroke();
      path(); g.strokeStyle = 'rgba(190,30,30,0.6)'; g.lineWidth = 0.8 * s; g.stroke();
      const nd = 1 + Math.floor(R() * 3);
      for (let i = 0; i < nd; i++) {
        const px = (R() - 0.5) * len * 0.8;
        const c = Math.cos(w.r || 0), sn = Math.sin(w.r || 0);
        g.save(); g.rotate(-(w.r || 0));
        drip(px * c - off * s * sn, px * sn + off * s * c + 1.5 * s, (1.2 + R()) * s);
        g.restore();
      }
    }
  }
  g.restore();
}

/** Toco do membro arrancado: carne viva, osso e escorridos, na junta (ombro/quadril/pescoço). */
function drawStump(g, W, H, limb, seed, box) {
  const r = limbRegion(limb, box || { u0: 0, u1: 1, v0: 0, v1: 1 });
  if (!r) return;
  const R = rng(seed);
  const x = r.ju * W, y = (1 - r.jv) * H, s = W / 128;
  g.save();
  g.translate(x, y);
  const rad = (limb === 'head' ? 9 : limb.startsWith('hand') ? 5 : 7) * s;
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rad * 2.2);
  gr.addColorStop(0, 'rgba(120,6,10,1)'); gr.addColorStop(0.5, 'rgba(80,0,4,0.9)'); gr.addColorStop(1, 'rgba(60,0,2,0)');
  g.fillStyle = gr;
  g.beginPath();
  for (let k = 0; k <= 16; k++) { const a = (k / 16) * 6.283, rr = rad * 2.2 * (0.7 + R() * 0.5); if (k) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.8); else g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.8); }
  g.fill();
  g.fillStyle = 'rgba(200,40,40,0.9)'; g.beginPath(); g.ellipse(0, 0, rad * 0.9, rad * 0.6, 0, 0, 6.283); g.fill();
  g.fillStyle = 'rgba(238,228,210,0.95)'; g.beginPath(); g.arc((R() - 0.5) * rad * 0.3, 0, rad * 0.32, 0, 6.283); g.fill();
  g.strokeStyle = 'rgba(100,0,4,0.95)'; g.lineCap = 'round';
  for (let i = 0; i < 4; i++) { const x0 = (R() - 0.5) * rad * 1.8, len = (12 + R() * 30) * s; g.lineWidth = (1.5 + R() * 2.5) * s; g.beginPath(); g.moveTo(x0, rad * 0.4); g.quadraticCurveTo(x0 + (R() - 0.5) * 3 * s, rad + len * 0.5, x0, rad + len); g.stroke(); }
  g.restore();
}

/** Máscara do recorte (branco = membro perdido → some do desenho). Só para mídias que não são 'doll'. */
function drawCut(g, W, H, limbs, box) {
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#fff';
  for (const l of LIMBS) {
    if (!limbs?.[l]) continue;
    const r = limbRegion(l, box || { u0: 0, u1: 1, v0: 0, v1: 1 });
    const cx = (r.u0 + r.u1) / 2 * W, cy = (1 - (r.v0 + r.v1) / 2) * H;
    g.beginPath(); g.ellipse(cx, cy, (r.u1 - r.u0) / 2 * W * 1.05, (r.v1 - r.v0) / 2 * H * 1.02, 0, 0, 6.283); g.fill();
  }
}

function patchMaterial(mat, tex, cut, cutOn) {
  if (mat.userData.woundU) { mat.userData.woundU.value = tex; mat.userData.cutU.value = cut; mat.userData.cutOnU.value = cutOn ? 1 : 0; return; }
  const u = { value: tex }, uc = { value: cut }, uo = { value: cutOn ? 1 : 0 };
  mat.userData.woundU = u; mat.userData.cutU = uc; mat.userData.cutOnU = uo;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (s, r) => {
    prev?.call(mat, s, r);
    s.uniforms.uWound = u; s.uniforms.uCut = uc; s.uniforms.uCutOn = uo;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvWUv = uv;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uWound;\nuniform sampler2D uCut;\nuniform float uCutOn;\nvarying vec2 vWUv;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif (uCutOn > 0.5 && texture2D(uCut, vWUv).a > 0.5) discard;\nvec4 wndC = texture2D(uWound, vWUv);\nfloat wndA = wndC.a * step(0.3, diffuseColor.a);\ndiffuseColor.rgb = mix(diffuseColor.rgb, wndC.rgb, wndA);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - wndA * 0.85;');
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|vtt-wounds2';
  mat.needsUpdate = true;
}

let _blank = null;
/** Textura vazia (1×1 transparente) compartilhada por todos os tokens ainda sem ferimento. */
function blank() {
  if (_blank) return _blank;
  const c = document.createElement('canvas'); c.width = c.height = 1;
  _blank = new THREE.CanvasTexture(c);
  _blank.colorSpace = THREE.SRGBColorSpace;
  return _blank;
}

/** Molde para pré-compilar o material de token com ferimentos (mesmos parâmetros do plano do token). */
export function warmWounds() {
  const c = document.createElement('canvas'); c.width = c.height = 4;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: t, color: 0xffffff, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, transparent: false, alphaTest: 0.5, depthWrite: true, emissive: 0xffffff, emissiveIntensity: 0.18 });
  m.emissiveMap = t;
  patchMaterial(m, t, t, false);
  moldMaterial(m);
}

/** Ponto do corpo (u,v no plano do billboard) para um ferimento perto de `point` (mundo). */
const _alpha = new WeakMap();
function alphaGrid(img, fresh = false) {
  let c = fresh ? undefined : _alpha.get(img);
  if (c === undefined) {
    try { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, 64, 64); c = g.getImageData(0, 0, 64, 64).data; } catch { c = null; }
    if (!fresh) _alpha.set(img, c);
  }
  return c;
}

/**
 * Caixa da silhueta (pixels opacos) no plano do token, em UV 0..1 — as regiões dos membros (LIMB_REGION) são
 * relativas a ela, então valem para imagens com margem e para o boneco pintado do pacote A.
 * fresh = relê a imagem (boneco: o quadro muda a cada passo).
 */
export function silhouetteBox(view, fresh = false) {
  const tex = view?.mesh?.material?.map, img = tex?.image;
  if (!img || !(img.width > 0)) return { u0: 0, u1: 1, v0: 0, v1: 1 };
  const c = alphaGrid(img, fresh);
  if (!c) return { u0: 0, u1: 1, v0: 0, v1: 1 };
  let u0 = 1, u1 = 0, v0 = 1, v1 = 0;
  const N = 32;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const u = (i + 0.5) / N, v = (j + 0.5) / N;
    const tu = tex.offset.x + u * tex.repeat.x, tv = tex.offset.y + v * tex.repeat.y;
    const px = Math.min(63, Math.max(0, Math.floor(tu * 64))), py = Math.min(63, Math.max(0, Math.floor((tex.flipY !== false ? 1 - tv : tv) * 64)));
    if (c[(py * 64 + px) * 4 + 3] > 60) { if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
  }
  if (u1 <= u0 || v1 <= v0) return { u0: 0, u1: 1, v0: 0, v1: 1 };
  const pu = 0.5 / N, pv = 0.5 / N;
  return { u0: Math.max(0, u0 - pu), u1: Math.min(1, u1 + pu), v0: Math.max(0, v0 - pv), v1: Math.min(1, v1 + pv) };
}
/** Região de um membro dentro da silhueta. */
export function limbRegion(limb, box) {
  const r = LIMB_REGION[limb];
  if (!r) return null;
  const U = u => box.u0 + u * (box.u1 - box.u0), V = v => box.v0 + v * (box.v1 - box.v0);
  return { u0: U(r.u0), u1: U(r.u1), v0: V(r.v0), v1: V(r.v1), ju: U(r.ju), jv: V(r.jv) };
}

export function woundUV(view, point) {
  const h = view.e.size?.[1] ?? 1.6;
  let v = point ? (point.y ?? point[1]) - view.displayPos.y : h * 0.6;
  v = Math.min(0.88, Math.max(0.3, v / h));
  let u = 0.5 + (Math.random() - 0.5) * 0.3;
  // procura um pixel opaco da imagem perto do ponto
  const tex = view.mesh?.material?.map, img = tex?.image;
  if (img && img.width > 0) {
    const c = alphaGrid(img);
    if (c) {
      const at = (uu, vv) => {
        const tu = tex.offset.x + uu * tex.repeat.x, tv = tex.offset.y + vv * tex.repeat.y;
        const px = Math.min(63, Math.max(0, Math.floor(tu * 64))), py = Math.min(63, Math.max(0, Math.floor((tex.flipY !== false ? 1 - tv : tv) * 64)));
        return c[(py * 64 + px) * 4 + 3];
      };
      for (let i = 0; i < 16 && at(u, v) < 128; i++) { u = 0.5 + (Math.random() - 0.5) * (0.2 + i * 0.04); v = Math.min(0.9, Math.max(0.25, v + (Math.random() - 0.5) * 0.12)); }
    }
  }
  return { u: +u.toFixed(3), v: +v.toFixed(3) };
}

export function installWounds(app) {
  const limbKey = e => (e.limbs ? LIMBS.filter(l => e.limbs[l]).join(',') : '');
  const patchable = m => m && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial);
  /** Remendo inicial (sem ferimento): texturas vazias compartilhadas, recorte desligado. */
  const ensure = view => {
    const mat = view?.mesh?.material;
    if (!patchable(mat) || mat.userData.woundU) return;
    patchMaterial(mat, blank(), blank(), false);
  };
  app.scenes.on?.('token.media', v => { try { ensure(v); } catch (err) { console.warn('[ferimentos]', err); } });
  const apply = view => {
    view._wMesh = view.mesh;
    view._wList = view.e.wounds;
    view._wLimbs = limbKey(view.e);
    view._wHide = !!app.settings?.destrHideBlood;
    const list = view._wHide ? [] : (view.e.wounds || []);
    const lost = view._wLimbs;
    const mat = view.mesh?.material;
    if (!mat || !patchable(mat)) return;
    if (!mat.userData.woundU) ensure(view); // (mídia antiga, de antes do evento) — não deveria acontecer
    if (!list.length && !lost && !view._wTex) return;
    const [w0, h0] = view.e.size || [1, 1.6];
    const W = 128, H = Math.max(64, Math.min(256, Math.round(128 * h0 / Math.max(0.1, w0))));
    if (!view._wTex || view._wTex.image.height !== H) {
      view._wTex?.dispose();
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      view._wTex = new THREE.CanvasTexture(cv);
      view._wTex.colorSpace = THREE.SRGBColorSpace;
    }
    const g = view._wTex.image.getContext('2d');
    g.clearRect(0, 0, W, H);
    for (const w of list) drawWound(g, W, H, w);
    const box = lost ? (view._silBox ||= silhouetteBox(view)) : null;
    // V9 (3.3): boneco e monstro já pintam o próprio toco, no lado certo de cada direção (painter.js); a camada fixa punha outro no ombro que ainda tem braço
    const drawn = view.e.media?.type === 'doll' || !!view.custom?.controller?.isDoll || !!view.custom?.controller?.paintedBody;
    if (!view._wHide && !drawn) for (const l of LIMBS) if (view.e.limbs?.[l] && !limbCovered(view.e.limbs, l)) drawStump(g, W, H, l, (view.e.id.length * 977 + l.length * 31) | 0, box);
    view._wTex.needsUpdate = true;
    // recorte do membro: o pacote A já não desenha o membro no boneco ('doll'); nas imagens comuns, a máscara recorta
    const useCut = !!lost && !drawn;
    if (useCut && !view._cutTex) { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; view._cutTex = new THREE.CanvasTexture(cv); }
    // V5 (96): a mão do PNG animado não fica num lugar fixo da imagem — só o toco (sem máscara)
    const cutLimbs = view.e.media?.type === 'puppet' ? { ...view.e.limbs, handL: false, handR: false } : view.e.limbs;
    if (useCut) { drawCut(view._cutTex.image.getContext('2d'), 64, 128, cutLimbs, box); view._cutTex.needsUpdate = true; }
    // só troca as texturas/uniform (mesmo programa de shader)
    patchMaterial(mat, view._wTex, useCut ? view._cutTex : blank(), useCut);
  };
  registerTokenAddon({
    tick(view) {
      if (view.mesh !== view._wMesh || view.e.wounds !== view._wList || view._wHide !== !!app.settings?.destrHideBlood || limbKey(view.e) !== view._wLimbs) apply(view);
    },
    dispose(view) { view._wTex?.dispose(); view._wTex = null; view._cutTex?.dispose(); view._cutTex = null; },
  });
}
