// V7 W3: campo de flores criado pelo MESTRE (menu de contexto do chão). Primitiva 'flowerfield' (prop).
// params: { shape: 'rect' | 'round' | 'oval', w, d, density (flores por m²), palette, seed }.
//  - rect: retângulo w × d; round: círculo de diâmetro w (d ignorado); oval: elipse w × d.
//  - Uma malha só (cor por vértice) com vcol(0.9, 0): o mesmo material das manchas de flor do terreno
//    (0 programas de shader novos, 1 desenho por campo). Sem colisor e sem sombra (definido na entidade).
//  - Teto fixo de FF_MAX flores por campo, independente da área (acima do teto a densidade é reduzida).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { vcol, rng, grp } from './kit3d.js';

export const FF_MAX = 4000;
export const FF_SHAPES = [['rect', 'Retângulo'], ['round', 'Redondo (círculo)'], ['oval', 'Oval (elipse)']];
export const FF_PALETTES = {
  mix: ['#ff5fa2', '#ffffff', '#ffe000', '#8f5cff', '#ff2a1a', '#3f5bff'],
  rosa: ['#ff5fa2', '#ff8fc0', '#ffc2d1'],
  branco: ['#ffffff', '#fff4ef', '#f7f2ff'],
  amarelo: ['#ffe000', '#fff13a', '#ffd21a'],
  azul: ['#3f5bff', '#7b4dff', '#2aa8ff'],
  vermelho: ['#ff2a1a', '#ff4d1f', '#d91e3a'],
  roxo: ['#8f5cff', '#b07bff', '#c9a2ff'],
};
export const FF_PALETTE_LABELS = [['mix', 'Mistura'], ['rosa', 'Rosa'], ['branco', 'Branco'], ['amarelo', 'Amarelo'], ['azul', 'Azul'], ['vermelho', 'Vermelho'], ['roxo', 'Roxo']];

const clamp = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
/** Área ocupada pela forma (m²). */
export function ffArea(shape, w, d) {
  if (shape === 'round') return Math.PI * (w / 2) ** 2;
  if (shape === 'oval') return Math.PI * (w / 2) * (d / 2);
  return w * d;
}
/** Número de flores: área × densidade, limitado a FF_MAX. */
export function ffCount(p) {
  const shape = p.shape || 'rect', w = clamp(p.w, 1, 60, 8), d = clamp(p.d, 1, 60, 8), dens = clamp(p.density, 0.5, 20, 3);
  return Math.min(FF_MAX, Math.max(1, Math.round(ffArea(shape, w, d) * dens)));
}

/** Ponto dentro da forma (coordenadas locais, centro na origem). */
function samplePoint(shape, w, d, r) {
  if (shape === 'round') { const R = w / 2, a = r() * Math.PI * 2, t = Math.sqrt(r()) * R; return [Math.cos(a) * t, Math.sin(a) * t]; }
  if (shape === 'oval') { const a = r() * Math.PI * 2, t = Math.sqrt(r()); return [Math.cos(a) * t * w / 2, Math.sin(a) * t * d / 2]; }
  return [(r() - 0.5) * w, (r() - 0.5) * d];
}

// Altura do terreno (mundo): (x, z) → y ou null. Ajustada pelo mod (mods/flowerfield.js) com a mesma função que o chão
// usa para a grama e as manchas de flor (terreno: surfaceHeightAt). Sem ela (sem terreno na cena) o campo fica plano.
let heightSource = null;
export function setFlowerHeightSource(fn) { heightSource = typeof fn === 'function' ? fn : null; }

// W3 (geradores): o relevo é amostrado NA CONSTRUÇÃO da malha. Se o terreno ainda não existia (ordem das views ao abrir
// ou recarregar a cena), as flores nascem planas e nada as refaz até mover/girar/recriar. Então a malha guarda seus
// dados (params, origem, rotação) e fica em 'pendentes'; flushPendingFlowerFields (chamado pelo mod) refaz a geometria
// NA MESMA malha quando o terreno responde no ponto do campo. Sem terreno na cena, a checagem é 1 chamada por segundo
// e desiste após 10 minutos (sem refazer nada).
const pendingFields = new Set();
const PENDING_MAX_MS = 10 * 60 * 1000;
/** Refaz a geometria dos campos que nasceram sem relevo, quando o terreno já responde. Devolve quantos refez. */
export function flushPendingFlowerFields() {
  if (!heightSource || pendingFields.size === 0) return 0;
  let redone = 0;
  for (const mesh of pendingFields) {
    const ud = mesh.userData.ff;
    if (!ud || Date.now() - ud.t0 > PENDING_MAX_MS) { pendingFields.delete(mesh); continue; }
    const probe = heightSource(ud.origin[0], ud.origin[2]);
    if (!Number.isFinite(probe)) continue; // o terreno ainda não está no ponto: tenta de novo no próximo passo
    const geo = buildFlowerFieldGeometry(ud.params, ud.origin, ud.yaw);
    const old = mesh.geometry;
    mesh.geometry = geo;
    old?.dispose?.();
    pendingFields.delete(mesh);
    redone++;
  }
  return redone;
}

/** Geometria do campo: caule + cabeça (losango cruzado) por flor, cor por vértice, dois sentidos (como terrain.js).
 *  origin = posição da entidade (mundo): cada flor é amostrada no relevo e a base fica na altura do chão dela. */
export function buildFlowerFieldGeometry(p, origin, yaw = 0) {
  const shape = p.shape === 'round' || p.shape === 'oval' ? p.shape : 'rect';
  const w = clamp(p.w, 1, 60, 8), d = clamp(p.d, 1, 60, 8);
  const n = ffCount({ ...p, shape, w, d });
  const cols = (FF_PALETTES[p.palette] || FF_PALETTES.mix).map(h => new THREE.Color(h));
  const STEM = new THREE.Color('#3d6b2a');
  const pos = [], col = [], nor = [];
  const emit = (x, y, z, c) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); nor.push(0, 1, 0); };
  const tri = (a, b, c) => { emit(...a); emit(...b); emit(...c); emit(...a); emit(...c); emit(...b); };
  const quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
  const V = (x, y, z, c) => [x, y, z, c];
  const r = rng((p.seed | 0) || 1);
  const ox = origin?.[0] ?? origin?.x ?? 0, oy = origin?.[1] ?? origin?.y ?? 0, oz = origin?.[2] ?? origin?.z ?? 0;
  // o grupo gira em Y pela rotação da entidade: o ponto local vai para o mundo por essa rotação antes de amostrar o relevo
  const cy = Math.cos(yaw || 0), sy = Math.sin(yaw || 0);
  let reliefMissing = false;
  for (let k = 0; k < n; k++) {
    const [x, z] = samplePoint(shape, w, d, r);
    // altura do chão desta flor (local ao grupo): terreno no ponto − origem da entidade; sem terreno, plano (0)
    const wx = cy * x + sy * z, wz = -sy * x + cy * z;
    const gy = heightSource ? heightSource(ox + wx, oz + wz) : null;
    if (!Number.isFinite(gy)) reliefMissing = true;
    const y0 = Number.isFinite(gy) ? gy - oy : 0;
    const hgt = 0.26 + r() * 0.16, yaw = r() * Math.PI, fc = cols[(r() * cols.length) | 0];
    const hx = Math.cos(yaw) * 0.012, hz = Math.sin(yaw) * 0.012;
    quad(V(x - hx, y0, z - hz, STEM), V(x + hx, y0, z + hz, STEM), V(x + hx, y0 + hgt, z + hz, STEM), V(x - hx, y0 + hgt, z - hz, STEM));
    const hy = y0 + hgt + 0.02, hr = 0.05 + r() * 0.02, ex = Math.cos(yaw + Math.PI / 2) * hr, ez = Math.sin(yaw + Math.PI / 2) * hr;
    quad(V(x - hr, hy, z, fc), V(x, hy, z - hr, fc), V(x + hr, hy, z, fc), V(x, hy, z + hr, fc));
    quad(V(x - ex, hy - hr * 0.7, z - ez, fc), V(x + ex, hy - hr * 0.7, z + ez, fc), V(x + ex, hy + hr * 0.7, z + ez, fc), V(x - ex, hy + hr * 0.7, z - ez, fc));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  g.userData.reliefMissing = reliefMissing;
  return g;
}

registerPrimitive('flowerfield', {
  label: 'Campo de flores (mestre)', category: 'Natureza', icon: '🌸', hidden: true, collider: 'none',
  defaults: { shape: 'rect', w: 8, d: 8, density: 3, palette: 'mix', seed: 1 },
  build: (p, ctx) => {
    const g = grp();
    const origin = ctx?.entity?.position, yaw = ctx?.entity?.rotation?.[1] || 0;
    const geo = buildFlowerFieldGeometry(p, origin, yaw);
    const mesh = new THREE.Mesh(geo, vcol(0.9, 0)); // material compartilhado (cache de kit3d)
    mesh.name = 'flowerField'; mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData.noAO = true;
    // sem o relevo (terreno ainda não montado): guarda os dados para refazer a geometria quando ele aparecer
    if (geo.userData.reliefMissing && origin) { mesh.userData.ff = { params: { ...p }, origin: [origin[0] ?? origin.x ?? 0, origin[1] ?? origin.y ?? 0, origin[2] ?? origin.z ?? 0], yaw, t0: Date.now() }; pendingFields.add(mesh); }
    g.add(mesh);
    return g;
  },
});
