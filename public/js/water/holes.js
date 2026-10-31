// V5 (S) — recorte do chão sob a água funda (engine/waterHoles.js): desenha, visto de cima, o contorno de cada água
// com profundidade (encolhido ~12 cm: a margem do chão passa um pouco por baixo da borda da água) numa textura
// RGBA (R = recorte, G = topo) e liga o recorte no terreno, no chão padrão, no mapa de fundo e na grade.
// Refeito só quando uma água muda (não por quadro). Textura de 256 a 2048 px (≈ 10 cm por pixel quando dá).
import * as THREE from 'three';
import { HOLE_U, HOLE_CPU, HOLE_GLSL, patchHoleShader } from '../engine/waterHoles.js';
import { holeOn, groundOf, outlineWorld } from './basin.js';

const INSET = 0.12;

export function installHoles(app, world) {
  const sc = app.scenes;
  // chão padrão, mapa de fundo e grade do núcleo: o mesmo recorte (patch na instalação, antes do jogo começar)
  const patchStd = (m, key) => {
    if (!m || m.userData.vttHole) return;
    m.userData.vttHole = true;
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); patchHoleShader(sh); };
    const pk = m.customProgramCacheKey?.bind(m);
    m.customProgramCacheKey = () => (pk ? pk() : '') + '|' + key;
    m.needsUpdate = true;
  };
  patchStd(sc.groundMat, 'hole-ground');
  patchStd(sc.mapMat, 'hole-map');
  if (sc.gridMat && !sc.gridMat.userData.vttHole) {
    const g = sc.gridMat;
    g.userData.vttHole = true;
    g.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, HOLE_U);
      // a grade: alfa zero no recorte (antes do descarte por alfa que ela já faz)
      sh.fragmentShader = sh.fragmentShader
        .replace('void main(){', HOLE_GLSL + ' void main(){')
        .replace('float a = line * opacity * fade;', 'float a = line * opacity * fade * (1.0 - vttWaterHole(vW));');
    };
    g.customProgramCacheKey = () => 'vtt-grid-hole-1';
    g.needsUpdate = true;
  }

  let canvas = null, tex = null, key = '', timer = 0, retryT = 0;
  const off = () => { HOLE_U.uWaterHole.value.w = 0; };

  function rebuild() {
    const list = [];
    let waiting = false;
    for (const e of world.waters) {
      if (!holeOn(e)) continue;
      // a água (e a bacia) ainda esperando o shader ficar pronto (pré-aquecimento, camada escondida do núcleo):
      // o chão só é recortado quando ela aparece — senão o buraco mostraria o céu por alguns segundos
      const v = sc.view(e.id);
      const m = v?.basin?.meshes?.[0] || v?.water;
      if (!v?.water?.visible || (m && !(m.layers.mask & 1))) { waiting = true; continue; }
      const poly = outlineWorld(e, INSET, 96);
      if (poly.length < 3) continue;
      list.push({ poly, top: Math.max(e.position[1], groundOf(e)) + 0.02 });
    }
    if (waiting) { clearTimeout(retryT); retryT = setTimeout(schedule, 700); }
    const k = JSON.stringify(list.map(o => [o.top, o.poly.length, o.poly[0], o.poly[Math.floor(o.poly.length / 2)]]));
    if (k === key) return;
    key = k;
    const prevBox = lastBox;
    if (!list.length) { off(); HOLE_CPU.data = null; lastBox = null; regrass(prevBox, null); return; }
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const o of list) {
      for (const [x, z] of o.poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      y0 = Math.min(y0, o.top); y1 = Math.max(y1, o.top);
    }
    const S = Math.max(x1 - x0, z1 - z0) + 2;
    const minX = (x0 + x1) / 2 - S / 2, minZ = (z0 + z1) / 2 - S / 2;
    const N = Math.min(2048, Math.max(256, 2 ** Math.ceil(Math.log2(S / 0.1))));
    const yMin = y0 - 0.5, yRange = Math.max(1, y1 - yMin + 0.5);
    if (!canvas || canvas.width !== N) {
      canvas = document.createElement('canvas');
      canvas.width = canvas.height = N;
      tex?.dispose();
      tex = new THREE.CanvasTexture(canvas);
      tex.flipY = false;
      tex.generateMipmaps = false;
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.colorSpace = THREE.NoColorSpace;
    }
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, N, N);
    g.globalCompositeOperation = 'lighten'; // canal a canal: o maior vence (águas sobrepostas)
    const px = x => (x - minX) / S * N, pz = z => (z - minZ) / S * N;
    for (const o of list) {
      const G = Math.round((o.top - yMin) / yRange * 255);
      g.beginPath();
      o.poly.forEach(([x, z], i) => (i ? g.lineTo(px(x), pz(z)) : g.moveTo(px(x), pz(z))));
      g.closePath();
      // o topo (G) um pouco além da borda (a interpolação da borda não puxa o nível para baixo)
      g.strokeStyle = `rgb(0,${G},0)`; g.lineWidth = 4; g.stroke();
      g.fillStyle = `rgb(255,${G},0)`; g.fill();
    }
    tex.needsUpdate = true;
    HOLE_U.tWaterHole.value = tex;
    HOLE_U.uWaterHole.value.set(minX, minZ, 1 / S, 1);
    HOLE_U.uWaterHoleY.value.set(yMin, yRange);
    // cópia na CPU (grama do terreno não nasce dentro da água) e grama refeita onde o recorte mudou
    Object.assign(HOLE_CPU, { data: g.getImageData(0, 0, N, N).data, N, minX, minZ, invS: 1 / S, yMin, yRange, version: HOLE_CPU.version + 1 });
    lastBox = [x0, z0, x1, z1];
    regrass(prevBox, lastBox);
  }
  let lastBox = null;
  function regrass(a, b) {
    for (const v of sc.viewsOf('terrain')) for (const q of [a, b]) if (q) { try { v._markChunksXZ?.(q[0] - 1, q[1] - 1, q[2] + 1, q[3] + 1); } catch { } }
  }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => { try { rebuild(); } catch (err) { console.warn('[água] recorte do chão', err); } }, 60); };
  sc.on('entity.added', e => { if (e?.kind === 'water') schedule(); });
  sc.on('entity.removed', (id, kind) => { if (kind === 'water') schedule(); });
  sc.on('entity.changed', e => { if (e?.kind === 'water') schedule(); });
  sc.on('loaded', () => { key = ''; schedule(); });
  schedule();
  return { rebuild: () => { key = ''; rebuild(); }, get texture() { return tex; } };
}
