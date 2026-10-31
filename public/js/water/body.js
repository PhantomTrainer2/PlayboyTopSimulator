// V5 (S, pedido 12) — "corpo" da água: a parte da água ACIMA do chão em volta (groundOf) ganha paredes d'água
// transparentes (e fundo, se a água flutuar inteira acima do chão), com absorção pela espessura atravessada, topo que
// acompanha as ondas e linha clara do menisco. Olhando de lado, na horizontal, a água deixa de ser um tapete fino:
// é um volume que dá para esticar para cima/baixo (alças do mestre) e ver por dentro (tokens, peixes, itens).
// A parte ABAIXO do chão é a bacia de terra/pedra (basin.js), vista pelo chão recortado (water/holes.js).
//
// Desempenho: 1 malha por água (paredes + fundo), material próprio com os uniforms da superfície COMPARTILHADOS
// (mesmo relógio/ondas/cores/profundidade da cena, sem cópia por quadro), um único programa de shader para todas,
// pré-compilado antes de aparecer; fora do pré-passe de profundidade, do GTAO e do SSR (noDepth/noAO).
import * as THREE from 'three';
import { waterShape, riverSamples } from '../engine/water.js';
import { groundOf, depthOf, outlineLocal } from './basin.js';

const VERT = /* glsl */`
attribute float aTop;
uniform float uTime;
uniform float uWaveHeight;
uniform float uWaveSpeed;
varying vec3 vWorld;
varying vec3 vNrm;
varying float vTop;
float wv(vec2 xz, vec2 dir, float L, float A, float t) {
  float k = 6.2831853 / L; float c = sqrt(9.8 / k);
  return A * sin(k * (dot(normalize(dir), xz) - c * t));
}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  // o topo das paredes sobe e desce com as MESMAS ondas da superfície (engine/water.js)
  if (aTop > 0.5 && uWaveHeight > 1e-5) {
    float t = uTime * uWaveSpeed, h = uWaveHeight;
    wp.y += wv(wp.xz, vec2(1.0, 0.3), 6.0, h, t) + wv(wp.xz, vec2(-0.6, 1.0), 3.1, h * 0.6, t) + wv(wp.xz, vec2(0.3, -1.0), 1.7, h * 0.35, t) + wv(wp.xz, vec2(-1.0, -0.5), 0.9, h * 0.2, t);
  }
  vWorld = wp.xyz;
  vTop = aTop;
  vNrm = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const FRAG = /* glsl */`
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uAmbient;
uniform vec3 uSkyColor;
uniform float uOpacity;
uniform float uMinAlpha;
uniform float uAbsorb;
uniform float uLevel;
uniform float uBottom;
uniform float uShapeK;      // 0 retângulo · 1 lago (elipse) · 2 rio
uniform vec2 uHalf;
uniform mat4 uInvModel;
uniform float uHasDepth;
uniform sampler2D tDepth;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
uniform vec2 uResolution;
uniform float uTime;
varying vec3 vWorld;
varying vec3 vNrm;
varying float vTop;
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 rd = -V;
  float camDist = distance(cameraPosition, vWorld);
  // espessura atravessada dentro do volume: saída pelo topo/fundo e pelas laterais (analítica), ou o que estiver dentro
  float tEx = 80.0;
  if (rd.y < -1e-4) tEx = min(tEx, max(vWorld.y - uBottom, 0.0) / -rd.y);
  if (rd.y > 1e-4) tEx = min(tEx, max(uLevel - vWorld.y, 0.0) / rd.y + 0.02);
  vec2 lo = (uInvModel * vec4(vWorld, 1.0)).xz;
  vec2 ld = (uInvModel * vec4(rd, 0.0)).xz;
  if (uShapeK < 0.5) {
    vec2 sd = vec2(ld.x >= 0.0 ? 1.0 : -1.0, ld.y >= 0.0 ? 1.0 : -1.0);
    vec2 tt = (sd * uHalf - lo) / max(abs(ld), vec2(1e-4)) * sd;
    tEx = min(tEx, max(min(tt.x, tt.y), 0.0));
  } else if (uShapeK < 1.5) {
    vec2 a = max(uHalf, vec2(0.1));
    vec2 p = lo / a, d = ld / a;
    float A = dot(d, d), B = dot(p, d), C = dot(p, p) - 1.0;
    float disc = B * B - A * C;
    if (A > 1e-6 && disc > 0.0) tEx = min(tEx, max((-B + sqrt(disc)) / A, 0.0));
  } else tEx = min(tEx, uHalf.y * 2.5);
  float thick = tEx;
  if (uHasDepth > 0.5) {
    vec2 suv = gl_FragCoord.xy / uResolution;
    float d = texture2D(tDepth, suv).x;
    if (d < 0.99999) {
      vec4 vp = uProjInv * vec4(suv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vp /= vp.w;
      vec3 under = (uCamWorld * vp).xyz;
      thick = min(thick, max(distance(cameraPosition, under) - camDist, 0.0));
    }
  }
  float absorb = 1.0 - exp(-thick * uAbsorb * 1.15);
  float dd = max(uLevel - vWorld.y, 0.0);
  vec3 N = normalize(vNrm);
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 light = uAmbient + uSunColor * (0.3 + 0.35 * max(uSunDir.y, 0.0) + 0.15 * ndl);
  vec3 waterCol = mix(uShallow, uDeep, absorb) * light * exp(-dd * 0.1);
  float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 col = mix(waterCol, uSkyColor, fres * 0.55);
  // luz que entra pelo topo: faixa clara ondulando logo abaixo da superfície + linha do menisco
  float band = exp(-dd * 2.2) * (0.55 + 0.45 * sin(vWorld.x * 3.1 + vWorld.z * 2.3 + uTime * 1.7));
  col += uSunColor * 0.06 * band;
  float men = smoothstep(0.05, 0.0, abs(dd - 0.012)) * vTop;
  col = mix(col, vec3(0.85, 0.93, 0.97) * (uAmbient + uSunColor * 0.4), men * 0.35);
  float alpha = mix(uMinAlpha, uOpacity, absorb);
  alpha = max(alpha, fres * 0.55);
  alpha = max(alpha, men * 0.5);
  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(1e4)), clamp(alpha, 0.0, 1.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Uniforms da superfície que as paredes reaproveitam (MESMO objeto: nada copiado por quadro). */
const SHARED = ['uTime', 'uWaveHeight', 'uWaveSpeed', 'uShallow', 'uDeep', 'uSunDir', 'uSunColor', 'uAmbient', 'uSkyColor', 'uOpacity', 'uMinAlpha', 'uAbsorb', 'uLevel', 'uHalf', 'uInvModel', 'uHasDepth', 'tDepth', 'uProjInv', 'uCamWorld', 'uResolution'];

function wallMaterial(surfaceMat) {
  const su = surfaceMat.uniforms;
  const uniforms = { uBottom: { value: 0 }, uShapeK: { value: 0 } };
  for (const k of SHARED) uniforms[k] = su[k];
  const m = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.FrontSide });
  m.customProgramCacheKey = () => 'water-body-1';
  return m;
}

/** Paredes (normais para fora) do topo (y 0 local = nível) até `bot`, subdivididas a cada ≤ 0,5 m; fundo opcional. */
function bodyGeometry(outline, bot, floor) {
  const pos = [], nrm = [], top = [], idx = [];
  const n = outline.length;
  let area = 0;
  for (let i = 0; i < n; i++) { const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % n]; area += ax * bz - bx * az; }
  const ccw = area > 0;
  for (let i = 0; i < n; i++) {
    const [ax, az] = outline[i], [bx, bz] = outline[(i + 1) % n];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-4) continue;
    // normal para fora (contorno anti-horário em x/z → fora à direita do sentido)
    let nx = (bz - az) / len, nz = -(bx - ax) / len;
    if (!ccw) { nx = -nx; nz = -nz; }
    const seg = Math.max(1, Math.ceil(len / 0.5));
    for (let k = 0; k < seg; k++) {
      const t0 = k / seg, t1 = (k + 1) / seg;
      const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const b = pos.length / 3;
      pos.push(x0, 0, z0, x1, 0, z1, x1, bot, z1, x0, bot, z0);
      for (let q = 0; q < 4; q++) nrm.push(nx, 0, nz);
      top.push(1, 1, 0, 0);
      // frente virada para fora
      if (ccw) idx.push(b, b + 2, b + 1, b, b + 3, b + 2); else idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  if (floor) {
    // fundo (virado para baixo) em leque a partir do centro — contornos convexos/estrelados (retângulo, lago)
    let cx = 0, cz = 0;
    for (const [x, z] of outline) { cx += x; cz += z; }
    cx /= n; cz /= n;
    const c0 = pos.length / 3;
    pos.push(cx, bot, cz); nrm.push(0, -1, 0); top.push(0);
    for (const [x, z] of outline) { pos.push(x, bot, z); nrm.push(0, -1, 0); top.push(0); }
    for (let i = 0; i < n; i++) { const a = c0 + 1 + i, b = c0 + 1 + (i + 1) % n; if (ccw) idx.push(c0, a, b); else idx.push(c0, b, a); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** Corpo d'água de uma entidade (anexado ao root da WaterView, coordenadas locais da água). */
export class WaterBody {
  constructor(view) {
    this.view = view;
    this.group = new THREE.Group();
    this.group.name = 'water-body';
    this.group.userData.noPick = true;
    this.mesh = null;
    this.mat = null;
    this.key = '';
  }

  /** Reconstrói se a forma, o nível, o fundo ou o chão em volta mudaram. */
  update(e, surface) {
    const shape = waterShape(e);
    const level = e.position[1], G = groundOf(e), depth = depthOf(e);
    const bottom = Math.max(level - Math.max(depth, 0), G);
    const h = level - bottom;
    const key = JSON.stringify([shape, e.size, e.path, e.width, e.round, e.coast, level, G, depth, e.body, surface?.uuid]);
    if (key === this.key) return;
    this.key = key;
    this._clear();
    if (shape === 'ocean' || e.body === false || !surface || h < 0.03) return;
    let outline = outlineLocal(e, 0, 96);
    if (outline.length < 3) return;
    const floats = level - depth > G + 0.01; // a água inteira acima do chão: tem fundo próprio (transparente)
    if (!this.mat || this._src !== surface._mat) { this.mat?.dispose(); this.mat = wallMaterial(surface._mat); this._src = surface._mat; }
    const u = this.mat.uniforms;
    u.uBottom.value = bottom;
    u.uShapeK.value = shape === 'path' ? 2 : e.round ? 1 : 0; // (rio: uHalf da superfície = comprimento, meia largura)
    const g = bodyGeometry(outline, bottom - level, floats);
    const m = new THREE.Mesh(g, this.mat);
    m.name = 'water-body-walls';
    m.renderOrder = 0; // depois da superfície (-1): os uniforms compartilhados já são os deste quadro
    m.castShadow = false; m.receiveShadow = false;
    m.raycast = () => { };
    Object.assign(m.userData, { noAO: true, noDepth: true, noPick: true, waterBody: true });
    const mat = this.mat;
    m.onBeforeRender = (r, s, c, geo, material) => { if (material !== mat) return; }; // (SSR troca o material: nada a fazer)
    this.mesh = m;
    this.group.add(m);
    // pré-compila antes de aparecer (o programa é um só para todas as águas)
    const ctx = this.view?.ctx;
    if (ctx?.warmObject) {
      m.visible = false;
      const show = () => { if (this.mesh === m) m.visible = true; };
      Promise.race([Promise.resolve(ctx.warmObject(m)).catch(() => { }), new Promise(r => setTimeout(r, 2500))]).then(show, show);
    }
  }

  _clear() {
    if (this.mesh) { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh = null; }
  }

  dispose() { this._clear(); this.mat?.dispose(); this.mat = null; this.group.removeFromParent(); }
}

// ------------------------------------------------------------------ alças do mestre (topo e fundo)
/**
 * Mestre com UMA água selecionada (ferramenta Selecionar): caixa do volume em linhas e duas alças —
 * ▲ topo (nível; o fundo fica onde está) e ▼ fundo (profundidade). Arrastar na vertical estica a água para cima/baixo
 * (inclusive abaixo do chão: o chão é recortado e aparece o barranco). Grava `groundY` (o chão em volta) na 1ª
 * edição, para a água esticada acima de 1 m não virar "água elevada antiga".
 */
export function installBodyHandles(app) {
  const st = app.store, it = app.interaction, scene = app.engine.scene;
  const group = new THREE.Group();
  group.name = 'water-handles';
  Object.assign(group.userData, { helper: true, noAO: true, noDepth: true, noPick: true });
  group.visible = false;
  scene.add(group);
  const hgeo = new THREE.ConeGeometry(0.22, 0.42, 14);
  const mk = (color, flip) => {
    const m = new THREE.Mesh(hgeo, new THREE.MeshBasicMaterial({ color, depthTest: false, toneMapped: false, transparent: true, opacity: 0.95 }));
    if (flip) m.rotation.x = Math.PI;
    m.renderOrder = 31;
    Object.assign(m.userData, { helper: true, noAO: true, noDepth: true });
    group.add(m);
    return m;
  };
  const hTop = mk(0x46d2ff, false), hBot = mk(0xffb547, true);
  hTop.userData.which = 'top'; hBot.userData.which = 'bottom';
  const lineMat = new THREE.LineBasicMaterial({ color: 0x7fe0ff, transparent: true, opacity: 0.7, depthTest: false, toneMapped: false });
  let lines = null, cur = null, drag = null, lineKey = '';
  const label = document.createElement('div');
  label.className = 'water-handle-label';
  Object.assign(label.style, { position: 'fixed', pointerEvents: 'none', padding: '2px 6px', borderRadius: '6px', background: 'rgba(10,30,45,.85)', color: '#bff', font: '12px system-ui, sans-serif', zIndex: 50, display: 'none' });
  document.body.appendChild(label);

  const selectedWater = () => {
    if (!st.isGM || it.tool !== 'select' || it.selected.size !== 1) return null;
    const e = st.entity([...it.selected][0]);
    return e?.kind === 'water' && !e.infinite ? e : null;
  };
  const buildLines = e => {
    const key = JSON.stringify([e.id, e.position, e.rotation, e.size, e.path, e.width, e.round, e.coast, e.depth]);
    if (key === lineKey && lines) return;
    lineKey = key;
    if (lines) { lines.removeFromParent(); lines.geometry.dispose(); lines = null; }
    const v = app.scenes.view(e.id);
    const ol = outlineLocal(e, 0, 48);
    if (!v || ol.length < 3) return;
    const bot = -Math.max(0.05, depthOf(e));
    const p = [];
    for (let i = 0; i < ol.length; i++) {
      const [ax, az] = ol[i], [bx, bz] = ol[(i + 1) % ol.length];
      p.push(ax, 0, az, bx, 0, bz, ax, bot, az, bx, bot, bz);
    }
    const step = Math.max(1, Math.floor(ol.length / 8));
    for (let i = 0; i < ol.length; i += step) p.push(ol[i][0], 0, ol[i][1], ol[i][0], bot, ol[i][1]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    lines = new THREE.LineSegments(g, lineMat);
    lines.renderOrder = 30;
    lines.frustumCulled = false;
    Object.assign(lines.userData, { helper: true, noAO: true, noDepth: true });
    group.add(lines);
  };
  const place = e => {
    const level = drag?.level ?? e.position[1];
    const depth = drag?.depth ?? depthOf(e);
    // alças no centro (rio: no 1º terço do caminho)
    let cx = e.position[0], cz = e.position[2];
    if (waterShape(e) === 'path') {
      const rs = riverSamples(e.path);
      const q = rs?.pts[Math.floor(rs.pts.length / 3)];
      if (q) { const ry = e.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry); cx += c * q.x + s * q.z; cz += -s * q.x + c * q.z; }
    }
    hTop.position.set(cx, level + 0.45, cz);
    hBot.position.set(cx, level - Math.max(0.05, depth) - 0.45, cz);
    if (lines) {
      const v = app.scenes.view(e.id);
      if (v) { lines.position.copy(v.root.position); lines.quaternion.copy(v.root.quaternion); }
      lines.position.y = level;
      lines.scale.set(1, Math.max(0.05, depth) / Math.max(0.05, depthOf(e)), 1);
    }
  };
  const rc = new THREE.Raycaster();
  const ndcOf = ev => { const r = app.engine.canvas.getBoundingClientRect(); return new THREE.Vector2((ev.clientX - r.left) / r.width * 2 - 1, -(ev.clientY - r.top) / r.height * 2 + 1); };
  const plane = new THREE.Plane(), hitP = new THREE.Vector3(), camDir = new THREE.Vector3();
  const showLabel = (ev, txt) => { label.textContent = txt; label.style.left = ev.clientX + 14 + 'px'; label.style.top = ev.clientY - 10 + 'px'; label.style.display = 'block'; };

  let sendT = 0;
  const commit = (final) => {
    if (!drag) return;
    const e = st.entity(drag.id);
    if (!e) return;
    const ch = {};
    if (Math.abs(drag.level - e.position[1]) > 1e-3) ch.position = [e.position[0], Math.round(drag.level * 100) / 100, e.position[2]];
    if (Math.abs(drag.depth - depthOf(e)) > 1e-3) ch.depth = Math.round(Math.max(0, drag.depth) * 100) / 100;
    if (!Object.keys(ch).length) return;
    if (e.groundY === undefined || e.groundY === null) ch.groundY = groundOf(e);
    clearTimeout(sendT);
    const go = () => st.updateEntity(drag.id, ch).catch(err => app.toast?.(err.message, 'error'));
    if (final) go(); else sendT = setTimeout(go, 0);
  };
  let lastSend = 0;

  window.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 || ev.target !== app.engine.canvas || !group.visible || !cur) return;
    rc.setFromCamera(ndcOf(ev), app.engine.camera);
    const hit = rc.intersectObjects([hTop, hBot], false)[0];
    if (!hit) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    app.engine.camera.getWorldDirection(camDir);
    camDir.y = 0;
    if (camDir.lengthSq() < 1e-6) camDir.set(0, 0, 1);
    camDir.normalize();
    plane.setFromNormalAndCoplanarPoint(camDir, hit.object.position);
    drag = { id: cur.id, which: hit.object.userData.which, level: cur.position[1], depth: depthOf(cur), bottom: cur.position[1] - depthOf(cur), off: hit.object.position.y - hit.point.y };
    if (app.cameras?.controls) app.cameras.controls.enabled = false;
    try { app.engine.canvas.setPointerCapture(ev.pointerId); } catch { }
  }, true);
  window.addEventListener('pointermove', ev => {
    if (!drag) return;
    rc.setFromCamera(ndcOf(ev), app.engine.camera);
    if (!rc.ray.intersectPlane(plane, hitP)) return;
    ev.stopImmediatePropagation();
    const y = Math.round((hitP.y + drag.off - (drag.which === 'top' ? 0.45 : -0.45)) * 20) / 20;
    if (drag.which === 'top') { drag.level = Math.max(drag.bottom + 0.05, y); drag.depth = drag.level - drag.bottom; }
    else drag.depth = Math.max(0, drag.level - y);
    showLabel(ev, drag.which === 'top' ? `▲ topo ${drag.level.toFixed(2)} m · fundo ${(drag.level - drag.depth).toFixed(2)} m` : `▼ fundo ${(drag.level - drag.depth).toFixed(2)} m · profundidade ${drag.depth.toFixed(2)} m`);
    const now = performance.now();
    if (now - lastSend > 180) { lastSend = now; commit(false); }
  }, true);
  window.addEventListener('pointerup', ev => {
    if (!drag) return;
    ev.stopImmediatePropagation();
    commit(true);
    drag = null;
    label.style.display = 'none';
    if (app.cameras?.controls) app.cameras.controls.enabled = true;
    try { app.engine.canvas.releasePointerCapture(ev.pointerId); } catch { }
  }, true);

  // pré-compila alças e linhas no passe em que elas são desenhadas de verdade (nascem invisíveis; sem isto a 1ª
  // seleção de uma água compila um programa na hora): 3 quadros visíveis, minúsculas, logo depois de carregar
  let warming = false;
  setTimeout(() => {
    if (group.visible) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1e-4, 0], 3));
    const wl = new THREE.LineSegments(g, lineMat);
    wl.frustumCulled = false; wl.renderOrder = 30;
    group.add(wl);
    for (const m of [hTop, hBot]) { m.frustumCulled = false; m.scale.setScalar(1e-5); }
    warming = true; group.visible = true;
    let n = 0;
    const step = () => { if (++n < 4) { requestAnimationFrame(step); return; } warming = false; group.visible = false; wl.removeFromParent(); g.dispose(); };
    requestAnimationFrame(step);
  }, 2500);
  app.frameHooks.push(() => {
    if (warming) return;
    const e = selectedWater();
    cur = e;
    group.visible = !!e;
    if (!e) { if (lines) { lines.removeFromParent(); lines.geometry.dispose(); lines = null; lineKey = ''; } return; }
    buildLines(e);
    place(e);
    // alças do mesmo tamanho na tela
    const d = app.engine.camera.position.distanceTo(hTop.position);
    const k = Math.max(0.6, Math.min(4, d / 14));
    hTop.scale.setScalar(k); hBot.scale.setScalar(k);
  });
  return { group, get dragging() { return !!drag; } };
}
