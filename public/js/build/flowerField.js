// V7 W3: campo de flores criado pelo MESTRE (menu de contexto do chão). Primitiva 'flowerfield' (prop).
// params: { shape: 'rect' | 'round' | 'oval', w, d, density (flores por m²), palette, seed }.
//  - rect: retângulo w × d; round: círculo de diâmetro w (d ignorado); oval: elipse w × d.
//  - V8 (V1): as flores são as dos 5 arquétipos (cálice, espiga, buquê, japonesas, miúdas) por zonas cromáticas (faixas/tapetes
//    por espécie que se fundem; a paleta escolhe as espécies) — nunca cor aleatória por flor. Com TERRENO na cena o campo é
//    registrado no anel de flora (FIELD_REG: sem malha própria, entra nos ~13 desenhos da flora, com vento e fade por distância);
//    sem terreno vira UMA malha (cor por vértice, vcol(0.9, 0)) como antes, com teto de FF_BAKE flores.
//  - Teto fixo de FF_MAX flores por campo, independente da área (acima do teto a densidade é reduzida).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { vcol, rng, grp } from './kit3d.js';
import { FIELD_REG, SPECIES, FIELD_PALETTES, bakeFlower, speciesColor, fbm2 } from './floraArchetypes.js';

export const FF_MAX = 4000;
const FF_BAKE = 1600; // sem terreno: cada flor tem ~60 vértices (antes 24) → teto menor para a malha assada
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
    if (FIELD_REG.active() && ud.desc) { // o terreno apareceu: o anel de flora passa a gerar este campo (a malha assada some)
      FIELD_REG.add(ud.desc.id, ud.desc); mesh.visible = false; ud.registered = ud.desc.id; pendingFields.delete(mesh); redone++; continue;
    }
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

/** Geometria do campo (sem terreno): flores dos arquétipos em zonas cromáticas, cor por vértice, índices nos dois sentidos.
 *  origin = posição da entidade (mundo): cada flor é amostrada no relevo e a base fica na altura do chão dela. */
export function buildFlowerFieldGeometry(p, origin, yaw = 0) {
  const shape = p.shape === 'round' || p.shape === 'oval' ? p.shape : 'rect';
  const w = clamp(p.w, 1, 60, 8), d = clamp(p.d, 1, 60, 8);
  const n = Math.min(FF_BAKE, ffCount({ ...p, shape, w, d }));
  const pal = FIELD_PALETTES[p.palette] || FIELD_PALETTES.mix;
  const out = { pos: [], col: [], nor: [], idx: [] };
  const r = rng((p.seed | 0) || 1), seed = (p.seed | 0) || 1;
  const ox = origin?.[0] ?? origin?.x ?? 0, oy = origin?.[1] ?? origin?.y ?? 0, oz = origin?.[2] ?? origin?.z ?? 0;
  // o grupo gira em Y pela rotação da entidade: o ponto local vai para o mundo por essa rotação antes de amostrar o relevo
  const cy = Math.cos(yaw || 0), sy = Math.sin(yaw || 0);
  let reliefMissing = false;
  for (let k = 0; k < n; k++) {
    const [x, z] = samplePoint(shape, w, d, r);
    const wx = cy * x + sy * z, wz = -sy * x + cy * z;
    const gy = heightSource ? heightSource(ox + wx, oz + wz) : null;
    if (!Number.isFinite(gy)) reliefMissing = true;
    const y0 = Number.isFinite(gy) ? gy - oy : 0;
    // zona cromática: faixas/tapetes por espécie (ruído no mundo local do campo), fusão nas bordas por sorteio curto
    const zn = Math.max(0, Math.min(0.999, (fbm2(x * 0.22 + seed * 3.1, z * 0.22, 5) - 0.22) / 0.56 + (r() - 0.5) * 0.1));
    const sp = SPECIES[pal[Math.max(0, Math.min(pal.length - 1, Math.floor(zn * pal.length)))]];
    const c = speciesColor(sp, (r() * sp.colors.length) | 0), j = 0.94 + r() * 0.12;
    bakeFlower(out, sp, [c[0] * j, c[1] * j, c[2] * j], x, y0, z, r() * Math.PI * 2, (sp.h[0] + r() * (sp.h[1] - sp.h[0])) * (0.9 + r() * 0.25));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3));
  g.setIndex(out.pos.length / 3 < 65535 ? new THREE.BufferAttribute(new Uint16Array(out.idx), 1) : new THREE.BufferAttribute(new Uint32Array(out.idx), 1));
  g.computeBoundingSphere();
  g.userData.reliefMissing = reliefMissing;
  return g;
}

registerPrimitive('flowerfield', {
  label: 'Campo de flores (mestre)', category: 'Natureza', icon: '🌸', hidden: true, collider: 'none',
  defaults: { shape: 'rect', w: 8, d: 8, density: 3, palette: 'mix', seed: 1 },
  build: (p, ctx) => {
    const g = grp();
    const e = ctx?.entity, origin = e?.position, yaw = e?.rotation?.[1] || 0;
    const w = clamp(p.w, 1, 60, 8), d = clamp(p.d, 1, 60, 8);
    const desc = origin && e?.id ? { id: e.id, shape: p.shape === 'round' || p.shape === 'oval' ? p.shape : 'rect', w, d, density: clamp(p.density, 0.5, 20, 3), palette: p.palette || 'mix', seed: (p.seed | 0) || 1, x: origin[0] ?? origin.x ?? 0, z: origin[2] ?? origin.z ?? 0, yaw } : null;
    // com terreno (anel de flora): o campo é gerado pelo anel — sem malha própria
    if (desc && FIELD_REG.active()) { FIELD_REG.add(desc.id, desc); return { object: g, dispose: () => FIELD_REG.remove(desc.id) }; }
    const geo = buildFlowerFieldGeometry(p, origin, yaw);
    const mesh = new THREE.Mesh(geo, vcol(0.9, 0)); // material compartilhado (cache de kit3d)
    mesh.name = 'flowerField'; mesh.castShadow = false; mesh.receiveShadow = true; mesh.userData.noAO = true;
    // sem o relevo (terreno ainda não montado): guarda os dados para refazer a geometria (ou passar ao anel) quando ele aparecer
    if (origin) { mesh.userData.ff = { params: { ...p }, origin: [origin[0] ?? origin.x ?? 0, origin[1] ?? origin.y ?? 0, origin[2] ?? origin.z ?? 0], yaw, t0: Date.now(), desc }; if (geo.userData.reliefMissing || desc) pendingFields.add(mesh); }
    g.add(mesh);
    return { object: g, dispose: () => { pendingFields.delete(mesh); if (mesh.userData.ff?.registered) FIELD_REG.remove(mesh.userData.ff.registered); } };
  },
});
