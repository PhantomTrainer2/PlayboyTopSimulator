// V5 (pacote Q1) — visual do banheiro (cliente). Tudo barato e criado UMA vez (materiais aquecidos na instalação):
//   - poças (urina amarela, vômito verde, água do vaso) → 1 InstancedMesh (disco + máscara de borda + cor por instância)
//   - pilhas de fezes (estilizadas, "sorvete") → 1 InstancedMesh; o tamanho segue a % (1% pequena → 100% grande)
//   - inundação → 1 malha por vaso (grade de células do servidor; alfa nos vértices = borda suave), material único
//   - partículas (jato do xixi, vômito, chuveiro, jato do vaso quebrado, transbordar, redemoinho da descarga, fedor
//     subindo) → 1 THREE.Points com cor por partícula; nada de luzes; sem alocação por quadro.
// Dados: entidade 'filth' da cena (list/floods), prop.bath (vaso/chuveiro), token.bath.act (ação em andamento).
import * as THREE from 'three';
import { floodCells, isToilet, isWasher, isTub, bowlPoint, showerHead, propPoint, insideWasher, bathCfg, stinkSources, isSink, pipeOf } from './model.js';

const MAX_PUD = 240, MAX_PILE = 160, MAX_P = 1800;
const COL = {
  pee: new THREE.Color('#d8c234'), peeBowl: new THREE.Color('#e3d04a'), vomit: new THREE.Color('#93ad3a'), bowl: new THREE.Color('#9fc4d6'),
  murky: new THREE.Color('#8d8a52'), poo: new THREE.Color('#5b3a1d'), water: new THREE.Color('#bcd8f0'), wisp: new THREE.Color('#9fbf4a'),
  dirtyWater: new THREE.Color('#8a7a3c'), cleanFlood: new THREE.Color('#7da3b8'),
};

// ---------------------------------------------------------------- texturas e geometrias (procedurais, uma vez)
function blobTexture() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  let seed = 7;
  const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const blob = (x, y, r, wob, n = 40) => {
    g.beginPath();
    const ph = R() * 6;
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * Math.PI * 2;
      const rr = r * (1 + wob * (0.5 * Math.sin(a * 3 + ph) + 0.3 * Math.sin(a * 5 + ph * 2) + 0.2 * Math.sin(a * 9 + ph)));
      k ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath(); g.fill();
  };
  g.filter = 'blur(5px)';
  g.fillStyle = 'rgba(255,255,255,0.92)';
  blob(128, 128, 92, 0.16);
  for (let i = 0; i < 7; i++) { const a = R() * 6.28, d = 70 + R() * 30; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 12 + R() * 18, 0.25, 18); }
  g.filter = 'none';
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
/** Pilha estilizada (três "rolos" empilhados + pontinha), raio ~1, altura ~1,05. */
function pileGeometry() {
  const parts = [];
  const add = (geo, y, sx = 1, sy = 1) => { geo.scale(sx, sy, sx); geo.translate(0, y, 0); parts.push(geo); };
  add(new THREE.TorusGeometry(0.62, 0.3, 8, 18).rotateX(Math.PI / 2), 0.26);
  add(new THREE.TorusGeometry(0.42, 0.26, 8, 16).rotateX(Math.PI / 2).rotateY(0.6), 0.6);
  add(new THREE.TorusGeometry(0.22, 0.2, 8, 14).rotateX(Math.PI / 2).rotateY(1.2), 0.86);
  add(new THREE.ConeGeometry(0.17, 0.3, 10), 1.06);
  add(new THREE.CylinderGeometry(0.62, 0.7, 0.12, 18), 0.06);
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const idx = [];
  let off = 0;
  for (const p of parts) {
    const g = p.index ? p : p;
    pos.set(g.attributes.position.array, off * 3);
    nor.set(g.attributes.normal.array, off * 3);
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off);
    else for (let i = 0; i < g.attributes.position.count; i++) idx.push(i + off);
    off += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setIndex(idx);
  out.computeBoundingSphere();
  return out;
}

const VERT = /* glsl */`
attribute float aAlpha;
attribute float aSize;
attribute float aKind;
attribute vec3 aColor;
varying float vAlpha;
varying float vKind;
varying vec3 vColor;
uniform float uScale;
void main() {
  vAlpha = aAlpha; vKind = aKind; vColor = aColor;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */`
uniform float uLight;
varying float vAlpha;
varying float vKind;
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  if (vAlpha <= 0.0) discard;
  float a;
  if (vKind < 0.5) { c.x *= 2.0; float d = length(c); if (d > 0.5) discard; a = smoothstep(0.5, 0.12, d); }
  else { float d = length(c); if (d > 0.5) discard; a = smoothstep(0.5, 0.0, d) * 0.32; }
  gl_FragColor = vec4(vColor * (0.45 + 0.55 * uLight) * (0.8 + 0.4 * (0.5 - c.y)), a * vAlpha);
}`;

export function installBathRender(app) {
  const st = app.store, scene = app.engine.scene;
  const cfg = () => bathCfg(st.state?.settings);
  // ---------------------------------------------------------------- poças
  const disc = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
  const pudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: blobTexture(), transparent: true, depthWrite: false, roughness: 0.12, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  pudMat.userData.noWeather = true;
  const puds = new THREE.InstancedMesh(disc, pudMat, MAX_PUD);
  const pileMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.0 });
  const piles = new THREE.InstancedMesh(pileGeometry(), pileMat, MAX_PILE);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color(), UPV = new THREE.Vector3(0, 1, 0);
  for (const im of [puds, piles]) {
    im.count = 0; im.frustumCulled = false; im.raycast = () => { };
    im.setColorAt(0, _c.set('#ffffff')); // cor por instância desde o início (mesma variante de shader sempre)
    Object.assign(im.userData, { noPick: true, noCover: true });
    scene.add(im);
  }
  puds.renderOrder = 2;
  piles.castShadow = false; piles.receiveShadow = true;

  // ---------------------------------------------------------------- inundação
  const floodMat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 0.05, metalness: 0.15, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  floodMat.userData.noWeather = true;
  const floodGroup = new THREE.Group();
  floodGroup.name = 'bath-floods';
  scene.add(floodGroup);
  const floods = new Map(); // vasoId → { f, mesh, cells }

  // ---------------------------------------------------------------- partículas
  const P = {
    px: new Float32Array(MAX_P), py: new Float32Array(MAX_P), pz: new Float32Array(MAX_P),
    vx: new Float32Array(MAX_P), vy: new Float32Array(MAX_P), vz: new Float32Array(MAX_P),
    life: new Float32Array(MAX_P), life0: new Float32Array(MAX_P), floor: new Float32Array(MAX_P), g: new Float32Array(MAX_P), next: 0,
  };
  const pg = new THREE.BufferGeometry();
  const aPos = new THREE.BufferAttribute(new Float32Array(MAX_P * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const aAlpha = new THREE.BufferAttribute(new Float32Array(MAX_P), 1).setUsage(THREE.DynamicDrawUsage);
  const aSize = new THREE.BufferAttribute(new Float32Array(MAX_P), 1).setUsage(THREE.DynamicDrawUsage);
  const aKind = new THREE.BufferAttribute(new Float32Array(MAX_P), 1).setUsage(THREE.DynamicDrawUsage);
  const aColor = new THREE.BufferAttribute(new Float32Array(MAX_P * 3), 3).setUsage(THREE.DynamicDrawUsage);
  pg.setAttribute('position', aPos); pg.setAttribute('aAlpha', aAlpha); pg.setAttribute('aSize', aSize); pg.setAttribute('aKind', aKind); pg.setAttribute('aColor', aColor);
  pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const pMat = new THREE.ShaderMaterial({ uniforms: { uScale: { value: 400 }, uLight: { value: 1 } }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false });
  const points = new THREE.Points(pg, pMat);
  points.frustumCulled = false; points.renderOrder = 6; points.visible = false;
  Object.assign(points.userData, { noAO: true, noDepth: true, noPick: true });
  scene.add(points);
  let alive = 0, attrDirty = false;
  /** Uma partícula. kind 0 = gota, 1 = baforada (fedor/vapor). g = gravidade (negativa sobe). */
  function emit(x, y, z, vx, vy, vz, floor, col, size = 1, life = 1.4, kind = 0, g = 9.8) {
    const i = P.next;
    P.next = (P.next + 1) % MAX_P;
    P.px[i] = x; P.py[i] = y; P.pz[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz;
    P.floor[i] = floor; P.life[i] = life; P.life0[i] = life; P.g[i] = g;
    aSize.array[i] = size; aKind.array[i] = kind;
    aColor.array[i * 3] = col.r; aColor.array[i * 3 + 1] = col.g; aColor.array[i * 3 + 2] = col.b;
    attrDirty = true;
    points.visible = true;
  }
  function stepParticles(dt) {
    if (!points.visible) return;
    const pos = aPos.array, al = aAlpha.array;
    alive = 0;
    for (let i = 0; i < MAX_P; i++) {
      if (P.life[i] <= 0) { al[i] = 0; continue; }
      P.life[i] -= dt;
      P.vy[i] -= P.g[i] * dt;
      P.px[i] += P.vx[i] * dt; P.py[i] += P.vy[i] * dt; P.pz[i] += P.vz[i] * dt;
      if (aKind.array[i] < 0.5 && P.py[i] < P.floor[i] && P.vy[i] < 0) P.life[i] = 0;
      if (P.life[i] <= 0) { al[i] = 0; continue; }
      alive++;
      pos[i * 3] = P.px[i]; pos[i * 3 + 1] = P.py[i]; pos[i * 3 + 2] = P.pz[i];
      const k = P.life[i] / P.life0[i];
      al[i] = aKind.array[i] < 0.5 ? Math.min(1, P.life[i] * 4) * 0.9 : Math.sin(Math.PI * k) * 0.6;
    }
    aPos.needsUpdate = aAlpha.needsUpdate = true;
    if (attrDirty) { aSize.needsUpdate = aKind.needsUpdate = aColor.needsUpdate = true; attrDirty = false; } // só quando nasceu partícula
    if (!alive) points.visible = false;
    const h = app.engine.renderer.domElement.height || 900;
    pMat.uniforms.uScale.value = h * 0.045;
  }

  // ---------------------------------------------------------------- dados da cena → instâncias
  let layer = null;       // entidade 'filth' da cena vista
  let toilets = [], washers = [], sinks = []; // V8 (2.4d): pias quebradas também jorram
  let dirty = true, dryT = 0;
  const scan = () => {
    layer = null; toilets = []; washers = []; sinks = [];
    for (const e of Object.values(st.scene?.entities || {})) {
      if (e.kind === 'filth') layer = e;
      else if (e.kind === 'prop') { if (isToilet(e)) toilets.push(e); else if (isWasher(e)) washers.push(e); else if (isSink(e)) sinks.push(e); }
    }
    dirty = true;
    syncFloods();
  };
  function rebuild() {
    dirty = false;
    const now = app.socket?.serverNow?.() ?? Date.now();
    const c = cfg();
    let np = 0, nh = 0;
    let fading = false;
    for (const f of layer?.list || []) {
      const s = Math.max(0.01, Math.min(1, Number(f.s) || 0.3));
      if (f.k === 'poo') {
        if (nh >= MAX_PILE) continue;
        const r = 0.05 + 0.13 * s;
        _q.setFromAxisAngle(UPV, f.r || 0);
        _m.compose(_p.set(f.x, f.y + 0.004, f.z), _q, _s.set(r, r * (0.9 + 0.2 * s), r));
        piles.setMatrixAt(nh, _m); piles.setColorAt(nh, _c.copy(COL.poo).multiplyScalar(0.9 + ((f.r || 0) % 0.2)));
        nh++;
        continue;
      }
      if (np >= MAX_PUD) continue;
      let r = f.k === 'vomit' ? 0.16 + 0.42 * s : 0.12 + 0.55 * s;
      const dry = f.k === 'pee' ? c.dryPee : f.k === 'vomit' ? c.dryVomit : 0;
      if (dry > 0) { const age = (now - (f.t || now)) / (dry * 60000); if (age > 0.5) { r *= Math.max(0.15, Math.sqrt(Math.max(0, 1 - (age - 0.5) * 2))); fading = true; } else fading = true; }
      _q.setFromAxisAngle(UPV, f.r || 0);
      _m.compose(_p.set(f.x, f.y + 0.006 + np * 0.00002, f.z), _q, _s.set(r, 1, r * (f.k === 'vomit' ? 0.8 : 0.92)));
      puds.setMatrixAt(np, _m); puds.setColorAt(np, f.k === 'vomit' ? COL.vomit : COL.pee);
      np++;
    }
    // conteúdo dos vasos (água amarelada / suja; entupido = água no alto; fezes dentro)
    for (const e of toilets) {
      if (!e.bath || e.wreck) continue;
      const b = e.bath, pee = Number(b.bowl?.pee) || 0, poo = Number(b.bowl?.poo) || 0, clog = Number(b.clog) || 0;
      if (!(pee > 0.01 || poo > 0.01 || clog >= 1 || b.items?.length)) continue;
      const sc = Array.isArray(e.scale) ? e.scale[0] || 1 : 1;
      const p = bowlPoint(e);
      if (np < MAX_PUD) {
        const ry = e.rotation?.[1] || 0;
        _q.setFromAxisAngle(UPV, ry);
        const high = clog >= 1 ? 0.045 : 0;
        _m.compose(_p.set(p[0], p[1] + high, p[2]), _q, _s.set(0.15 * sc, 1, 0.19 * sc));
        _c.copy(COL.bowl);
        if (pee > 0.01) _c.lerp(COL.peeBowl, Math.min(1, 0.4 + pee));
        if (poo > 0.01 || clog >= 1) _c.lerp(COL.murky, Math.min(0.85, 0.3 + poo * 0.5 + (clog >= 1 ? 0.25 : 0)));
        puds.setMatrixAt(np, _m); puds.setColorAt(np, _c);
        np++;
      }
      if (poo > 0.01 && nh < MAX_PILE) {
        const r = 0.035 + 0.04 * Math.min(1, poo);
        _m.compose(_p.set(p[0], p[1] - 0.03, p[2]), _q.identity(), _s.set(r, r * 0.7, r));
        piles.setMatrixAt(nh, _m); piles.setColorAt(nh, COL.poo);
        nh++;
      }
    }
    puds.count = np; piles.count = nh;
    puds.instanceMatrix.needsUpdate = true; piles.instanceMatrix.needsUpdate = true;
    if (puds.instanceColor) puds.instanceColor.needsUpdate = true;
    if (piles.instanceColor) piles.instanceColor.needsUpdate = true;
    puds.visible = np > 0; piles.visible = nh > 0;
    dryT = fading ? 4 : Infinity;
  }

  // inundações: malha por vaso (só refaz quando o objeto da grade muda)
  function syncFloods() {
    const want = layer?.floods || {};
    for (const [id, F] of floods) if (!want[id] || want[id] !== F.f) { floodGroup.remove(F.mesh); F.mesh.geometry.dispose(); floods.delete(id); }
    for (const [id, f] of Object.entries(want)) {
      if (!f || floods.has(id)) continue;
      const mesh = floodMesh(f);
      if (!mesh) continue;
      floodGroup.add(mesh);
      floods.set(id, { f, mesh, cells: floodCells(f) });
    }
  }
  function floodMesh(f) {
    const cells = floodCells(f);
    const W = f.w, H = f.h, c = f.c;
    if (!W || !H) return null;
    const VW = W + 1;
    const vid = new Int32Array((W + 1) * (H + 1)).fill(-1);
    const pos = [], col = [], idx = [];
    const tint = _c.copy(COL.cleanFlood).lerp(COL.dirtyWater, Math.min(1, Number(f.d) || 0));
    const at = (i, j) => (i >= 0 && j >= 0 && i < W && j < H ? cells[j * W + i] : 0);
    const y = (f.y || 0) + Math.min(0.05, (Number(f.depth) || 0.02) * 0.3);
    const vert = (i, j) => {
      const k = j * VW + i;
      if (vid[k] >= 0) return vid[k];
      const n = at(i - 1, j - 1) + at(i, j - 1) + at(i - 1, j) + at(i, j);
      vid[k] = pos.length / 3;
      pos.push(f.x0 + i * c, y, f.z0 + j * c);
      col.push(tint.r, tint.g, tint.b, (n / 4) * 0.82);
      return vid[k];
    };
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!cells[j * W + i]) continue;
      const a = vert(i, j), b = vert(i + 1, j), d = vert(i, j + 1), e = vert(i + 1, j + 1);
      idx.push(a, d, b, b, d, e);
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, floodMat);
    m.renderOrder = 2; m.raycast = () => { }; m.receiveShadow = true;
    Object.assign(m.userData, { noPick: true, isWater: true });
    return m;
  }

  // ---------------------------------------------------------------- emissores contínuos (lista refeita só quando muda)
  const _v = new THREE.Vector3();
  let emitT = 0;
  const geysers = new Set(), leaking = new Set();
  function syncEmitters() {
    geysers.clear(); leaking.clear();
    const c = cfg();
    const now = app.socket?.serverNow?.() ?? Date.now();
    for (const e of toilets) {
      if (e.wreck && !e.bath?.shut && c.geyser) geysers.add(e);
      if (Number(e.bath?.leak) > now) leaking.add(e);
    }
    for (const e of sinks) if (e.wreck && !e.bath?.shut && c.geyser) geysers.add(e);
  }
  const camPos = new THREE.Vector3();
  const near = (x, y, z, d = 30) => (camPos.x - x) ** 2 + (camPos.y - y) ** 2 + (camPos.z - z) ** 2 < d * d;
  const rnd = (a, b) => a + Math.random() * (b - a);
  /** Ponto do corpo do token (altura relativa 0..1 do personagem). */
  function bodyPoint(v, e, rel, ahead, out) {
    const h = Math.min(2.4, Math.max(0.6, e.collider?.height || (e.size?.[1] ? e.size[1] * 0.78 : 1.7)));
    const f = Number(e.facing) || 0;
    out.set(v.displayPos.x + Math.cos(f) * ahead, v.displayPos.y + h * rel, v.displayPos.z + Math.sin(f) * ahead);
    return out;
  }
  /** Partículas das ações em andamento (xixi, vômito, descarga visível) e dos objetos (chuveiro, jato, transbordar, fedor). */
  function emitFrame(dt) {
    emitT += dt;
    const step = emitT;
    if (step < 1 / 60) return;
    emitT = 0;
    app.engine.camera?.getWorldPosition?.(camPos);
    const now = app.socket?.serverNow?.() ?? Date.now();
    // ações dos tokens
    for (const id of actTokens) {
      const e = st.entity(id), v = app.scenes.view(id);
      const act = e?.bath?.act;
      if (!act || !v || !v.root.visible) continue;
      const p = v.displayPos;
      if (!near(p.x, p.y, p.z, 35)) continue;
      const t = (now - act.t0) / Math.max(500, act.d);
      if (t < 0.06 || t > 0.97) continue;
      if (act.k === 'pee' || (act.k === 'both' && act.v?.pee > 0)) {
        const toilet = act.toilet ? st.entity(act.toilet) : null;
        const sitting = e.pose === 'sit';
        const n = Math.round(step * (act.acc ? 25 : 70));
        if (act.acc) {
          // na roupa: escorre pelas pernas
          for (let i = 0; i < n; i++) emit(p.x + rnd(-0.08, 0.08), p.y + rnd(0.25, 0.5), p.z + rnd(-0.08, 0.08), 0, -0.3, 0, p.y + 0.01, COL.pee, 0.9, 1);
        } else if (act.sex === 'f' || sitting) {
          const tgt = toilet && sitting ? bowlPoint(toilet) : null;
          const y0 = sitting ? p.y + 0.42 : p.y + 0.22;
          for (let i = 0; i < n; i++) emit(p.x + rnd(-0.03, 0.03), y0, p.z + rnd(-0.03, 0.03), rnd(-0.1, 0.1), -0.6, rnd(-0.1, 0.1), tgt ? tgt[1] : p.y + 0.01, COL.pee, 0.8, 0.9);
        } else {
          // em pé: arco do quadril até o alvo (vaso ou chão)
          const tgt = toilet ? bowlPoint(toilet) : act.at || [p.x, p.y, p.z];
          bodyPoint(v, e, 0.5, 0.14, _v);
          const dx = tgt[0] - _v.x, dz = tgt[2] - _v.z, D = Math.hypot(dx, dz), hh = _v.y - tgt[1];
          const vy0 = 0.7, g = 9.8;
          const T = (vy0 + Math.sqrt(vy0 * vy0 + 2 * g * Math.max(0.05, hh))) / g;
          const u = D / T;
          for (let i = 0; i < n; i++) {
            const j = rnd(0.94, 1.06);
            emit(_v.x, _v.y, _v.z, (dx / (D || 1)) * u * j + rnd(-0.04, 0.04), vy0 * j, (dz / (D || 1)) * u * j + rnd(-0.04, 0.04), tgt[1] + 0.005, COL.pee, 0.75, 1.2);
          }
        }
      }
      if (act.k === 'vomit' && t > 0.25) {
        bodyPoint(v, e, 0.62, 0.32, _v);
        const f = Number(e.facing) || 0, cx = Math.cos(f), cz = Math.sin(f);
        const pulse = Math.max(0, Math.sin(t * Math.PI * 4.5));
        const n = Math.round(step * 140 * pulse);
        for (let i = 0; i < n; i++) emit(_v.x, _v.y, _v.z, cx * rnd(0.4, 1.2) + rnd(-0.2, 0.2), rnd(-0.6, 0.4), cz * rnd(0.4, 1.2) + rnd(-0.2, 0.2), p.y + 0.01, COL.vomit, rnd(1, 1.8), 1.2);
      }
    }
    // chuveiros e banheiras ligados
    for (const w of washers) {
      if (!w.bath?.on) continue;
      const hd = showerHead(w);
      if (!near(hd[0], hd[1], hd[2], 30)) continue;
      const tub = isTub(w);
      const n = Math.round(step * (tub ? 60 : 320));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, r = tub ? rnd(0, 0.03) : rnd(0, 0.09);
        const sp = tub ? 0.1 : rnd(0.05, 0.35);
        emit(hd[0] + Math.cos(a) * r, hd[1] - 0.02, hd[2] + Math.sin(a) * r, Math.cos(a) * sp, tub ? -0.2 : rnd(-1.6, -0.8), Math.sin(a) * sp, w.position[1] + (tub ? 0.12 : 0.07), COL.water, tub ? 1.0 : 0.95, 1.6);
      }
    }
    // vaso/pia quebrado: o jato sai da PONTA do toco de cano (V8 2.4d: pipeOf = a mesma definição da malha do cano e da inundação)
    for (const e of geysers) {
      const pp = pipeOf(e), p = pp.tip;
      if (!near(p[0], p[1], p[2], 40)) continue;
      const n = Math.round(step * (pp.kind === 'floor' ? 220 : 170));
      for (let i = 0; i < n; i++) {
        if (pp.kind === 'floor') {
          const a = Math.random() * 6.283, sp = rnd(0.1, 0.9);
          emit(p[0] + rnd(-0.02, 0.02), p[1], p[2] + rnd(-0.02, 0.02), Math.cos(a) * sp, rnd(5.5, 7.8), Math.sin(a) * sp, e.position[1] + 0.02, COL.water, rnd(1, 1.8), 2.2);
        } else {
          // cano de parede: o jato sai para fora e cai em arco
          const v = rnd(2.6, 4.2);
          emit(p[0] + rnd(-0.01, 0.01), p[1] + rnd(-0.01, 0.01), p[2] + rnd(-0.01, 0.01), pp.dir[0] * v + rnd(-0.35, 0.35), pp.dir[1] * v + rnd(0.6, 1.6), pp.dir[2] * v + rnd(-0.35, 0.35), e.position[1] + 0.02, COL.water, rnd(0.9, 1.5), 1.9);
        }
      }
    }
    // vaso transbordando
    for (const e of leaking) {
      if (!(Number(e.bath?.leak) > now)) continue;
      const p = bowlPoint(e);
      if (!near(p[0], p[1], p[2], 30)) continue;
      const n = Math.round(step * 90);
      const dirtyK = Number(e.bath?.leakDirty) || 0;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283;
        emit(p[0] + Math.cos(a) * 0.17, p[1] + 0.06, p[2] + Math.sin(a) * 0.2, Math.cos(a) * rnd(0.2, 0.6), rnd(0, 0.5), Math.sin(a) * rnd(0.2, 0.6), e.position[1] + 0.01, dirtyK > 0.3 ? COL.murky : COL.water, 1, 1.2);
      }
    }
    // fedor: baforadas verdes subindo das pilhas/poças grandes (perto da câmera)
    stinkAcc += step;
    if (stinkAcc > 0.25) {
      stinkAcc = 0;
      for (const f of layer?.list || []) {
        if (!(f.k === 'poo' || (f.k === 'vomit' && f.s > 0.3))) continue;
        if (!near(f.x, f.y, f.z, 18)) continue;
        if (Math.random() > (f.k === 'poo' ? 0.45 + 0.4 * f.s : 0.3)) continue;
        const k = 0.6 + f.s;
        emit(f.x + rnd(-0.08, 0.08) * k, f.y + 0.08 * k, f.z + rnd(-0.08, 0.08) * k, rnd(-0.04, 0.04), rnd(0.12, 0.22), rnd(-0.04, 0.04), -99, COL.wisp, rnd(2.2, 3.6) * k, rnd(1.6, 2.4), 1, -0.03);
      }
    }
  }
  let stinkAcc = 0;

  /** Rajadas (descarga, plop, desentupidor, respingo, transbordar). */
  function burst(k, p) {
    if (!p) return;
    if (k === 'flush') {
      for (let i = 0; i < 70; i++) { const a = i / 70 * 6.283 * 3; const r = 0.15 - i / 70 * 0.12; emit(p[0] + Math.cos(a) * r, p[1] + 0.02, p[2] + Math.sin(a) * r, -Math.sin(a) * 0.6, rnd(0.1, 0.5), Math.cos(a) * 0.6, p[1] - 0.05, COL.water, 0.7, 0.6); }
    } else if (k === 'plop' || k === 'plunge') {
      for (let i = 0; i < 18; i++) { const a = Math.random() * 6.283; emit(p[0], p[1] + 0.02, p[2], Math.cos(a) * rnd(0.2, 0.6), rnd(0.8, 1.6), Math.sin(a) * rnd(0.2, 0.6), p[1] - 0.02, COL.water, 0.8, 0.8); }
    } else if (k === 'splat') {
      for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283; emit(p[0], p[1] + 0.05, p[2], Math.cos(a) * rnd(0.3, 1), rnd(0.6, 1.4), Math.sin(a) * rnd(0.3, 1), p[1] + 0.01, COL.vomit, 1.2, 0.9); }
    } else if (k === 'overflow' || k === 'clog') {
      for (let i = 0; i < 60; i++) { const a = Math.random() * 6.283; emit(p[0] + Math.cos(a) * 0.15, p[1] + 0.05, p[2] + Math.sin(a) * 0.18, Math.cos(a) * rnd(0.3, 1), rnd(0.4, 1.4), Math.sin(a) * rnd(0.3, 1), p[1] - 0.35, COL.water, 1, 1.2); }
    }
  }

  // ---------------------------------------------------------------- eventos do store
  const actTokens = new Set();
  const fillActs = () => { actTokens.clear(); for (const e of Object.values(st.scene?.entities || {})) if (e.kind === 'token' && e.bath?.act) actTokens.add(e.id); };
  const reload = () => { scan(); fillActs(); syncEmitters(); };
  st.on('load', reload);
  st.on('view.scene', reload);
  st.on('room', () => { dirty = true; syncEmitters(); });
  st.on('entity.created', (sid, e) => {
    if (sid !== st.viewSceneId || !e) return;
    if (e.kind === 'filth' || (e.kind === 'prop' && (isToilet(e) || isWasher(e)))) { scan(); syncEmitters(); }
    if (e.kind === 'token' && e.bath?.act) actTokens.add(e.id);
  });
  st.on('entity.deleted', (sid, ids) => { if (sid !== st.viewSceneId) return; for (const id of ids || []) actTokens.delete(id); scan(); syncEmitters(); });
  st.on('entity.updated', (sid, e, ch) => {
    if (sid !== st.viewSceneId || !e || !ch) return;
    const keys = Object.keys(ch);
    if (e.kind === 'filth') { layer = e; dirty = true; if (keys.some(k => k.startsWith('floods'))) syncFloods(); return; }
    if (e.kind === 'token') { if (keys.some(k => k.startsWith('bath'))) { if (e.bath?.act) actTokens.add(e.id); else actTokens.delete(e.id); } return; }
    if (e.kind === 'prop' && (isToilet(e) || isWasher(e)) && keys.some(k => k.startsWith('bath') || k === 'wreck' || k === 'position' || k === 'rotation' || k === 'scale')) { dirty = true; syncEmitters(); }
  });

  // ---------------------------------------------------------------- por quadro
  let leakT = 0;
  app.frameHooks.push(dt => {
    if (!st.state) return;
    if (dirty) rebuild();
    if ((dryT -= dt) <= 0) dirty = true;
    if ((leakT += dt) > 1) { leakT = 0; if (leaking.size) syncEmitters(); }
    emitFrame(dt);
    stepParticles(dt);
    pMat.uniforms.uLight.value = Math.max(0.25, Math.min(1, app.environment?.sky?.uniforms?.intensity?.value ?? 1));
  });

  // pré-compilação (pacote L/§4): os materiais nascem aqui e são aquecidos antes de aparecer
  setTimeout(async () => {
    puds.count = 1; piles.count = 1; puds.setMatrixAt(0, _m.makeTranslation(0, -9999, 0)); piles.setMatrixAt(0, _m);
    const tmp = floodMesh({ x0: 0, z0: 0, c: 0.5, w: 1, h: 1, y: -9999, b: btoa(String.fromCharCode(1)), d: 0 });
    if (tmp) floodGroup.add(tmp);
    const vis = [puds.visible, piles.visible, points.visible];
    puds.visible = piles.visible = points.visible = true;
    for (const o of [puds, piles, points, tmp].filter(Boolean)) { try { await app.scenes.warmObject?.(o); } catch { } }
    if (tmp) { floodGroup.remove(tmp); tmp.geometry.dispose(); }
    [puds.visible, piles.visible, points.visible] = vis;
    dirty = true;
  }, 3000);
  reload();

  return {
    burst, emit, rebuild: () => { dirty = true; }, get layer() { return layer; }, get toilets() { return toilets; }, get washers() { return washers; },
    floods, actTokens,
    /** Há água da inundação/poça grande em (x, z)? → 0..1 (para respingos e molhar quem pisa). */
    wetAt(x, z) {
      for (const F of floods.values()) {
        const f = F.f;
        const i = Math.floor((x - f.x0) / f.c), j = Math.floor((z - f.z0) / f.c);
        if (i >= 0 && j >= 0 && i < f.w && j < f.h && F.cells[j * f.w + i]) return 1;
      }
      for (const f of layer?.list || []) {
        if (f.k === 'poo') continue;
        const r = (f.k === 'vomit' ? 0.16 + 0.42 * f.s : 0.12 + 0.55 * f.s) * 0.8;
        if ((f.x - x) ** 2 + (f.z - z) ** 2 < r * r) return 0.8;
      }
      return 0;
    },
    stink: (out = []) => stinkSources(st.scene?.entities || {}, layer, cfg(), out),
    insideWasher,
  };
}
