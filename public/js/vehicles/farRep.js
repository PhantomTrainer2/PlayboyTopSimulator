// V9 (3.2f) — modelo de LONGE dos veículos: 3 desenhos por carro (pintura, resto com a cor assada por vértice e luzes),
// sem sombra. Um molde por tipo + params, montado do próprio build() do carro em repouso, fora do quadro, e aquecido
// antes de aparecer (nenhum programa de shader nasce durante o jogo). Quem decide quando usar é o manager.js.
import * as THREE from 'three';
import { mat, M, mergeGeometries } from './kit.js';
import { getPrimitive } from '../engine/primitives.js';
import { logLimited } from '../core/util.js';

/** Entra acima de FAR_IN m da câmera e só volta abaixo de FAR_OUT m (sem piscar na borda). */
export const FAR_IN = 35, FAR_OUT = 31;

const restMat = () => mat('farRest', () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide }));
const lampMat = () => mat('farLamps', () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
const GLASS = new THREE.Color(0x1d262d);

/** Só carros e caminhões sem peça animada: moto/bicicleta/skate têm o piloto à vista; bicho, barco e aeronave se mexem. */
export const farEligible = (meta, parts) => meta?.type === 'car' && !parts?.animate;

const TEX_AVG = new WeakMap();
/** Cor média de uma textura de canvas/imagem (a carroceria pintada com textura não fica branca de longe). */
function mapAverage(tex) {
  if (!tex?.image) return null;
  let c = TEX_AVG.get(tex);
  if (c !== undefined) return c;
  c = null;
  try {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 8;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(tex.image, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data;
    let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 127) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
    if (n) c = new THREE.Color().setRGB(r / n / 255, gg / n / 255, b / n / 255, tex.colorSpace === THREE.SRGBColorSpace ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace);
  } catch { /* imagem sem acesso aos pixels: fica a cor do material */ }
  TEX_AVG.set(tex, c);
  return c;
}

/** Atributo de 3 componentes copiado para um Float32Array comum (aceita entrelaçado/normalizado). */
function copy3(attr) {
  const n = attr.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = attr.getX(i); a[i * 3 + 1] = attr.getY(i); a[i * 3 + 2] = attr.getZ(i); }
  return new THREE.BufferAttribute(a, 3);
}
/** Cópia (só posição e normal, sem índice) da geometria, no sistema do veículo. */
function baked(geometry, matrix) {
  const src = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = src.attributes.position;
  if (!pos) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', copy3(pos));
  const nor = src.attributes.normal;
  if (nor) g.setAttribute('normal', copy3(nor));
  else g.computeVertexNormals();
  g.applyMatrix4(matrix);
  if (matrix.determinant() < 0) { // espelhado: inverte o sentido dos triângulos
    for (const a of [g.attributes.position, g.attributes.normal]) {
      const v = a.array;
      for (let i = 0; i + 8 < v.length; i += 9) for (let k = 0; k < 3; k++) { const t = v[i + 3 + k]; v[i + 3 + k] = v[i + 6 + k]; v[i + 6 + k] = t; }
    }
  }
  if (src !== geometry) src.dispose();
  return g;
}
function colored(g, c) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
function merged(list) {
  if (!list.length) return null;
  const g = mergeGeometries(list, false);
  for (const x of list) x.dispose();
  g.userData.shared = true; // o descarte das vistas não mexe no molde
  g.computeBoundingSphere();
  return g;
}

/** Molde do tipo (síncrono; chamar fora do quadro) ou null se o veículo não usa modelo de longe. */
export function farTemplate(primitive, params) {
  const def = getPrimitive(primitive);
  const root = def?.build({ ...(def.defaults || {}), ...(params || {}) }, null);
  const veh = root?.userData.veh;
  if (!veh) return null;
  const { parts, meta } = veh;
  let out = null;
  if (farEligible(meta, parts)) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const meshes = [];
    const walk = o => {
      if (!o.visible || o === parts.interior) return;
      if (o.isMesh) meshes.push(o);
      for (const c of o.children) walk(c);
    };
    walk(root);
    // a pintura é o material com verniz de mais vértices; o que mais tiver verniz entra no "resto" com a cor dele
    const count = new Map();
    for (const o of meshes) {
      const m = o.material;
      if (m?.isMeshPhysicalMaterial && m.clearcoat > 0) count.set(m, (count.get(m) || 0) + (o.geometry.attributes.position?.count || 0));
    }
    const paintMat = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const paint = [], rest = [], off = [], on = [];
    const local = new THREE.Matrix4(), inst = new THREE.Matrix4();
    for (const o of meshes) {
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.visible === false) continue;
      const kind = m.userData?.vehKey;
      const lamp = typeof kind === 'string' && kind.startsWith('lamp') ? kind.slice(4, -1) : null; // head, tail, sig, rev…
      const glass = !!o.userData.glass;
      if (!glass && !lamp && (m.transparent || m.alphaTest > 0)) continue; // decalques vazados (letreiro do caminhão): a média viraria um retângulo cheio
      let color = GLASS;
      if (!glass) {
        color = (m.color || GLASS).clone();
        const avg = mapAverage(m.map);
        if (avg) color.multiply(avg);
      }
      local.multiplyMatrices(inv, o.matrixWorld);
      const n = o.isInstancedMesh ? o.count : 1;
      for (let i = 0; i < n; i++) {
        if (o.isInstancedMesh) { o.getMatrixAt(i, inst); inst.premultiply(local); }
        const g = baked(o.geometry, o.isInstancedMesh ? inst : local);
        if (!g) continue;
        if (lamp) {
          // acesas: farol e lanterna com o brilho do próprio material aceso; setas, ré e giroflex ficam apagados
          const lit = lamp === 'head' ? M.lamp('head1') : lamp === 'tail' ? M.lamp('tail1') : null;
          const c = lit ? lit.emissive.clone().multiplyScalar(Math.min(6, lit.emissiveIntensity)) : null;
          // apagada: a cor do material mais o brilho de repouso dele (barra da viatura continua vermelha e azul)
          const rest0 = color.clone();
          if (m.emissive) rest0.add(m.emissive.clone().multiplyScalar(m.emissiveIntensity));
          on.push(colored(g.clone(), lit ? c : rest0));
          off.push(colored(g, rest0));
        } else if (m === paintMat) paint.push(g);
        else rest.push(colored(g, color));
      }
    }
    out = { paintMat, paint: merged(paint), rest: merged(rest), lampsOff: merged(off), lampsOn: merged(on) };
    if (!out.rest) out = null;
  }
  // o modelo montado só para o molde sai da memória (o compartilhado fica)
  root.traverse(o => { if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose(); });
  return out;
}

function mesh(g, geometry, material, entityId = null) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = false; m.receiveShadow = true;
  if (entityId) m.userData.entityId = entityId; // o clique no carro de longe escolhe o veículo
  g.add(m);
  return m;
}
/** Grupo só para o aquecimento (os quatro materiais que o modelo de longe usa). */
function warmGroup(tpl) {
  const g = new THREE.Group();
  if (tpl.paint) mesh(g, tpl.paint, tpl.paintMat);
  mesh(g, tpl.rest, restMat());
  if (tpl.lampsOff) { mesh(g, tpl.lampsOff, restMat()); mesh(g, tpl.lampsOn, lampMat()); }
  return g;
}

/** Instância para um veículo (3 malhas que usam a geometria do molde). */
export function farInstance(tpl, entityId) {
  const g = new THREE.Group();
  g.name = 'far-rep';
  if (tpl.paint) mesh(g, tpl.paint, tpl.paintMat, entityId);
  mesh(g, tpl.rest, restMat(), entityId);
  const lamps = tpl.lampsOff ? mesh(g, tpl.lampsOff, restMat(), entityId) : null;
  g.userData.part = true;
  g.visible = false;
  return { g, tpl, lamps, on: false };
}
/** Luzes acesas/apagadas: troca geometria e material (ambos já aquecidos). */
export function farLamps(rep, on) {
  if (rep.on === on || !rep.lamps) return;
  rep.on = on;
  rep.lamps.geometry = on ? rep.tpl.lampsOn : rep.tpl.lampsOff;
  rep.lamps.material = on ? lampMat() : restMat();
}

const CACHE = new Map(); // chave → { tpl, promise }
let queue = Promise.resolve(); // um molde por vez: vários carros anexados juntos não se somam no mesmo quadro
export const farKey = (primitive, params) => primitive + '|' + JSON.stringify(params || {});
/** Molde pronto e aquecido, ou null (enquanto não estiver, o carro fica no modelo de perto). */
export const farReady = key => CACHE.get(key)?.tpl || null;
/** Monta e aquece o molde fora do quadro (uma vez por chave). `rewarm` = aquecer de novo (troca de qualidade/cena). */
export function prepareFar(app, primitive, params, rewarm = false) {
  const key = farKey(primitive, params);
  let c = CACHE.get(key);
  if (c) return rewarm ? c.promise.then(() => (c.tpl ? app.scenes.warmObject?.(warmGroup(c.tpl)) : null)).catch(() => { }) : c.promise;
  CACHE.set(key, c = { tpl: null, promise: null });
  c.promise = queue = queue.then(() => new Promise(done => {
    const job = async () => {
      try {
        const tpl = farTemplate(primitive, params);
        if (tpl) await app.scenes.warmObject?.(warmGroup(tpl));
        c.tpl = tpl;
      } catch (err) { logLimited('warn', '[veículos] modelo de longe', err); }
      done();
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(job, { timeout: 500 });
    else setTimeout(job, 0);
  }));
  return c.promise;
}
