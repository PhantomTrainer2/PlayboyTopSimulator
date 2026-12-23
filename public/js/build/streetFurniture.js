// V8 (U-A, A6b + 6.1) — mobiliário urbano da CIDADE MODERNA gerada (build/city.js): nomes de rua, placas de esquina, semáforos,
// faixas de pedestres, hidrantes, lixeiras com sacola, bancos, pontos de ônibus, estacionamento demarcado com carros e canteiros
// floridos nos pátios comerciais.
// Dois pedaços:
//   1) ASSETS (primitivas 'pack:*', THREE/DOM só dentro de build(), nada no carregamento do módulo):
//        street-sign   — poste + 2 placas cruzadas com o nome de cada rua (texto em atlas de canvas, 1 textura por ~24 nomes)
//        street-corner — semáforos (2 postes, 4 cabeças, luz acesa emissiva) + placas de esquina de UM cruzamento: 3 desenhos no total
//        road-paint    — retângulos de tinta no chão (vagas) numa malha só
//        planter-rim   — borda baixa de canteiro (4 caixas numa malha)
//   2) PLANEJADOR (dados puros, determinístico por um RNG PRÓPRIO — o RNG principal da cidade não é tocado):
//        streetNames(), urbanize(ctx) chamado por genCityV5.
// Desempenho: geometrias "colored" (kit3d) em cache, materiais compartilhados (vcol/std/MeshBasic HDR do glowKit), nenhuma luz nova
// (os semáforos são emissivos; o bloom existente cuida do brilho), flores pelo anel de flora do terreno (sem malha própria).
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { registerFootprints, PACK_FOOTPRINTS as PACK, Builder, itemBox, overlap, makeRng, r3, clamp } from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { PI, mat, M, grp, colored, vcol, geo, std } from './kit3d.js';
import { libLanding, libFront } from './ubDecor.js'; // V8 (6.2/3, P6): área do patamar + escadaria da biblioteca

const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

// ------------------------------------------------------------------ nomes das ruas
const RUAS = ['das Flores', 'XV de Novembro', 'Sete de Setembro', 'Tiradentes', 'Marechal Deodoro', 'Getúlio Vargas', 'Santos Dumont', 'das Palmeiras', 'São João',
  'Dom Pedro II', 'Rui Barbosa', 'Machado de Assis', 'Santa Catarina', 'da Independência', 'Rio Branco', 'Duque de Caxias', 'dos Ipês', 'das Acácias', 'José Bonifácio',
  'Carlos Gomes', 'da Liberdade', 'da Paz', 'Floriano Peixoto', 'Voluntários da Pátria', 'Vinte e Cinco de Março', 'Paraná', 'dos Tamoios', 'Guarani', 'Santa Cruz',
  'São Paulo', 'Bela Vista', 'Cecília Meireles', 'Castro Alves', 'Clarice Lispector', 'Jorge Amado', 'Monteiro Lobato', 'dos Andradas', 'Pedro Álvares Cabral',
  'Barão de Mauá', 'do Comércio', 'da Matriz', 'das Laranjeiras', 'dos Girassóis', 'da Primavera', 'Santa Rita', 'São José', 'Nossa Senhora Aparecida', 'dos Bandeirantes',
  'Sete de Abril', 'Quinze de Novembro', 'Visconde de Mauá', 'Padre Anchieta', 'Cora Coralina', 'Lima Barreto'];
const AVENIDAS = ['Brasil', 'Paulista', 'Presidente Vargas', 'Atlântica', 'Brigadeiro Faria Lima', 'das Nações', 'Beira-Rio', 'Juscelino Kubitschek', 'Independência', 'Marginal'];

/**
 * Nomes das ruas de uma grade (colunas = ruas verticais, linhas = ruas horizontais), sem repetir dentro da cidade.
 * wide(i|j) → true se a rua for larga (avenida). Determinístico pela semente.
 */
export function streetNames(seed, nx, nz, wideCol = () => false, wideRow = () => false) {
  const R = makeRng(`${seed}-nomes-de-rua`);
  const ruas = R.shuffle(RUAS), avs = R.shuffle(AVENIDAS);
  const pick = wide => (wide ? 'Avenida ' + (avs.shift() || ruas.shift()) : 'Rua ' + (ruas.shift() || 'Nova'));
  const cols = [], rows = [];
  for (let i = 0; i <= nx; i++) cols.push(pick(wideCol(i)));
  for (let j = 0; j <= nz; j++) rows.push(pick(wideRow(j)));
  return { cols, rows };
}

// ------------------------------------------------------------------ atlas dos nomes (placas)
const SLOT_W = 640, SLOT_H = 142, SLOTS = 24; // 640×3408 por página; 1 página cobre uma cidade grande
const pages = [];
function plateInfo(name) {
  name = String(name || '').slice(0, 40) || 'Rua';
  for (let p = 0; p < pages.length; p++) { const s = pages[p].names.get(name); if (s !== undefined) return { page: p, slot: s }; }
  let page = pages[pages.length - 1];
  if (!page || page.n >= SLOTS) {
    const canvas = document.createElement('canvas');
    canvas.width = SLOT_W; canvas.height = SLOT_H * SLOTS;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.userData.shared = true;
    page = { canvas, ctx, tex, names: new Map(), n: 0, mat: null };
    pages.push(page);
  }
  const slot = page.n++;
  page.names.set(name, slot);
  const c = page.ctx, y = slot * SLOT_H;
  c.fillStyle = '#1b4f9e'; c.fillRect(0, y, SLOT_W, SLOT_H);
  c.strokeStyle = '#f4f6fa'; c.lineWidth = 6; c.strokeRect(5, y + 5, SLOT_W - 10, SLOT_H - 10);
  c.fillStyle = '#f4f6fa'; c.textAlign = 'center'; c.textBaseline = 'middle';
  let size = 64;
  c.font = `bold ${size}px Arial, sans-serif`;
  const w = c.measureText(name).width, maxW = SLOT_W - 40;
  if (w > maxW) { size = Math.max(22, Math.floor(size * maxW / w)); c.font = `bold ${size}px Arial, sans-serif`; }
  c.fillText(name, SLOT_W / 2, y + SLOT_H / 2 + 3);
  page.tex.needsUpdate = true;
  return { page: pages.indexOf(page), slot };
}
// MeshBasic (sem luz): a placa é legível de noite e usa o mesmo programa das placas luminosas do glowKit (nenhuma variante nova de shader)
const plateMat = page => pages[page].mat ||= (m => { m.userData.shared = true; return m; })(new THREE.MeshBasicMaterial({ map: pages[page].tex, color: new THREE.Color(0.92, 0.92, 0.92) }));

const PLATE_W = 0.9, PLATE_H = 0.2, PLATE_T = 0.085; // as faces ficam à frente do poste (raio ~0.07): o poste não cobre o texto de nenhum dos lados
/** Uma placa (2 faces) no atlas: eixo 'x' = placa que corre ao longo de X (faces ±Z); 'z' = ao longo de Z (faces ±X). */
function plateQuads(out, name, axis, yc) {
  const { page, slot } = plateInfo(name);
  const o = out[page] ||= { pos: [], nor: [], uv: [] };
  const v0 = 1 - (slot + 1) / SLOTS, v1 = 1 - slot / SLOTS, hw = PLATE_W / 2, y0 = yc - PLATE_H / 2, y1 = yc + PLATE_H / 2;
  const quad = (pts, n, us) => {
    const vs = [v0, v0, v1, v1];
    for (const k of [0, 1, 2, 0, 2, 3]) { o.pos.push(...pts[k]); o.nor.push(...n); o.uv.push(us[k], vs[k]); }
  };
  if (axis === 'x') {
    quad([[-hw, y0, PLATE_T], [hw, y0, PLATE_T], [hw, y1, PLATE_T], [-hw, y1, PLATE_T]], [0, 0, 1], [0, 1, 1, 0]);
    quad([[hw, y0, -PLATE_T], [-hw, y0, -PLATE_T], [-hw, y1, -PLATE_T], [hw, y1, -PLATE_T]], [0, 0, -1], [0, 1, 1, 0]);
  } else {
    quad([[PLATE_T, y0, hw], [PLATE_T, y0, -hw], [PLATE_T, y1, -hw], [PLATE_T, y1, hw]], [1, 0, 0], [0, 1, 1, 0]);
    quad([[-PLATE_T, y0, -hw], [-PLATE_T, y0, hw], [-PLATE_T, y1, hw], [-PLATE_T, y1, -hw]], [-1, 0, 0], [0, 1, 1, 0]);
  }
}
const SIGN_Y = { z: 2.1, x: 2.36 }; // placa da rua vertical (corre em Z) embaixo; da horizontal (corre em X) em cima
// ------------------------------------------------------------------ semáforos + placas (um cruzamento)
const HOUSING = '#232528', IRON = '#3b3e43';
const DARK = ['#3a0e0b', '#3a2a08', '#0b3a16'], LIT = ['#ff2a1a', '#ffb020', '#30ff60'];
const rotXZ = (px, pz, ry, lx, lz) => { const c = Math.cos(ry), s = Math.sin(ry); return [px + lx * c + lz * s, pz - lx * s + lz * c]; };
const lensGeo = (r, h) => { const g = new THREE.CylinderGeometry(r, r, h, 12); g.userData.temp = true; return g; };
const lensAt = (s, face, i) => { const A = face === 'A'; const [x, z] = rotXZ(s[0], s[1], s[2], A ? 0 : 0.305, A ? 0.305 : 0); return [x, 3.63 - i * 0.27, z]; };
// V9 (3.2e): boneco de pedestre — uma caixa em cada face voltada para dentro do cruzamento (para quem vai atravessar)
const PED_Y = 2.72; // acima das placas de rua (até 2,46) e abaixo da cabeça dos carros (de 2,9)
const pedFaces = s => [...(s[0] ? [[-Math.sign(s[0]), 0]] : []), ...(s[1] ? [[0, -Math.sign(s[1])]] : [])]; // normais locais do objeto

/** Poste, cabeças (caixa + 3 lentes apagadas + palas) e, opcionalmente, só o poste (head=false). V9 (3.2e): a lente acesa
 *  não é mais geometria fixa: quem a desenha é mods/trafficLights.js, pelo relógio dos semáforos. */
function fillSignalBody(add, k, s, head) {
  const [px, pz, ry] = s;
  k.cyl(0.13, 0.15, 0.3, IRON, px, 0, pz, 10);
  k.cyl(0.055, 0.07, 3.75, IRON, px, 0.3, pz, 10);
  k.sph(0.075, IRON, px, 4.08, pz);
  if (!head) return;
  for (const face of ['A', 'B']) {
    const A = face === 'A';
    const [hx, hz] = rotXZ(px, pz, ry, A ? 0 : 0.19, A ? 0.19 : 0);
    k.box(A ? 0.3 : 0.22, 0.9, A ? 0.22 : 0.3, HOUSING, hx, 2.9, hz, ry);
    for (let i = 0; i < 3; i++) {
      const [lx, ly, lz] = lensAt(s, face, i), [vx, vz] = rotXZ(px, pz, ry, A ? 0 : 0.33, A ? 0.33 : 0);
      add(lensGeo(0.085, 0.03), DARK[i], lx, ly, lz, A ? PI / 2 : 0, 0, A ? 0 : PI / 2);
      k.box(A ? 0.22 : 0.1, 0.025, A ? 0.1 : 0.22, HOUSING, vx, ly + 0.1, vz, ry);
    }
  }
  for (const [nx, nz] of pedFaces(s)) {
    const a = Math.atan2(nx, nz);
    k.box(0.26, 0.34, 0.1, HOUSING, px + nx * 0.1, PED_Y - 0.17, pz + nz * 0.1, a);
    // silhueta escura à frente da lâmpada (a lâmpada acesa vai de 0,15 a 0,175 do eixo do poste)
    const part = (w, h, side, y) => { const [x, z] = rotXZ(px + nx * 0.182, pz + nz * 0.182, a, side, 0); k.box(w, h, 0.008, '#101113', x, PED_Y + y, z, a); };
    part(0.04, 0.04, 0, 0.035); part(0.05, 0.075, 0, -0.045); part(0.02, 0.06, -0.018, -0.105); part(0.02, 0.06, 0.018, -0.105);
  }
}

/** V9 (3.2e): transformação de um ponto local do objeto para o mundo (posição, giro em Y e escala). */
function placer(e) {
  const p = e.position || [0, 0, 0], ry = e.rotation?.[1] || 0, sc = e.scale || [1, 1, 1], c = Math.cos(ry), s = Math.sin(ry);
  return { ry, at: (x, y, z) => ({ x: p[0] + x * (sc[0] ?? 1) * c + z * (sc[2] ?? 1) * s, y: p[1] + y * (sc[1] ?? 1), z: p[2] - x * (sc[0] ?? 1) * s + z * (sc[2] ?? 1) * c }) };
}
/** Eixo dos carros que veem a face virada para o ângulo `a` do mundo: face para ±X = eixo 0; para ±Z = eixo 1. */
const axisOf = a => (Math.abs(Math.sin(a)) > Math.abs(Math.cos(a)) ? 0 : 1);

/** Cabeças de semáforo de um objeto: { x, y (lente vermelha), z, ry (para onde a face olha), face, axis, step (distância
 *  entre as lentes, para baixo), r (raio da lente acesa) }. O eixo sai do giro, não da letra (cantos NO e SE). */
export function signalHeads(e) {
  const out = [];
  if (e.primitive === 'pack:traffic-light') {
    const T = placer(e);
    out.push({ ...T.at(0, 3.75, 0.25), ry: T.ry, face: 'A', axis: axisOf(T.ry), step: 0.28, r: 0.08 });
  } else if (e.primitive === 'pack:street-corner') {
    const T = placer(e);
    for (const q of (Array.isArray(e.params?.sig) ? e.params.sig : []).slice(0, 4)) {
      const s = [num(q[0]), num(q[1]), num(q[2])];
      for (const face of ['A', 'B']) {
        const [x, y, z] = lensAt(s, face, 0), a = T.ry + s[2] + (face === 'A' ? 0 : PI / 2);
        out.push({ ...T.at(x, y, z), ry: a, face, axis: axisOf(a), step: 0.27, r: 0.075 });
      }
    }
  }
  return out;
}
/** Lâmpadas dos bonecos de pedestre: { x, y, z, ry, axisRua } — quem olha a face atravessa a rua do eixo `axisRua`. */
export function pedHeads(e) {
  const out = [];
  if (e.primitive !== 'pack:street-corner') return out;
  const T = placer(e);
  for (const q of (Array.isArray(e.params?.sig) ? e.params.sig : []).slice(0, 4)) {
    const s = [num(q[0]), num(q[1])];
    for (const [nx, nz] of pedFaces(s)) {
      const a = T.ry + Math.atan2(nx, nz);
      out.push({ ...T.at(s[0] + nx * 0.165, PED_Y, s[1] + nz * 0.165), ry: a, axisRua: axisOf(a) ? 0 : 1 });
    }
  }
  return out;
}
function fillFrame(k, x, z, axis) {
  const y = SIGN_Y[axis] - PLATE_H / 2 - 0.02, o = PLATE_T - 0.016;
  for (const sgn of [1, -1]) { // um fundo azul atrás de cada face + a braçadeira que prende ao poste
    if (axis === 'x') k.box(PLATE_W + 0.04, PLATE_H + 0.04, 0.026, '#143c7a', x, y, z + sgn * o);
    else k.box(0.026, PLATE_H + 0.04, PLATE_W + 0.04, '#143c7a', x + sgn * o, y, z);
  }
  if (axis === 'x') k.box(0.1, PLATE_H - 0.04, 2 * o, IRON, x, y + 0.02, z);
  else k.box(2 * o, PLATE_H - 0.04, 0.1, IRON, x, y + 0.02, z);
}

/** Objeto do cruzamento: p.sig = [[x, z, ry, fase]] (até 4 postes de semáforo), p.sign = { x, z, a, b, pole } (placas; pole = desenha o poste). */
function buildCorner(p) {
  const g = grp();
  const sig = (Array.isArray(p.sig) ? p.sig : []).slice(0, 4).map(s => [num(s[0]), num(s[1]), num(s[2])]);
  const sn = p.sign && (p.sign.a || p.sign.b) ? { x: num(p.sign.x), z: num(p.sign.z), a: String(p.sign.a || ''), b: String(p.sign.b || ''), pole: !!p.sign.pole } : null;
  if (!sig.length && !sn) return g;
  const key = JSON.stringify([sig, sn && [sn.x, sn.z, sn.pole, !!sn.a, !!sn.b]]);
  M(g, colored('sfc' + key, (add, k) => {
    for (const s of sig) fillSignalBody(add, k, s, true);
    if (sn) { if (sn.pole) fillSignalBody(add, k, [sn.x, sn.z, 0], false); if (sn.a) fillFrame(k, sn.x, sn.z, 'x'); if (sn.b) fillFrame(k, sn.x, sn.z, 'z'); }
  }), vcol(0.55, 0.2));
  if (sn) {
    const out = {};
    if (sn.a) plateQuads(out, sn.a, 'x', SIGN_Y.x);
    if (sn.b) plateQuads(out, sn.b, 'z', SIGN_Y.z);
    for (const [pi, d] of Object.entries(out)) {
      const bg = geo(`sfp|${sn.a}|${sn.b}|${pi}`, () => {
        const b = new THREE.BufferGeometry();
        b.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(d.nor, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
        return b;
      });
      const m = M(g, bg, plateMat(+pi), sn.x, 0, sn.z); m.castShadow = false;
    }
  }
  return g;
}

registerPrimitive('pack:street-sign', {
  label: 'Placa de rua', category: 'Moderno', icon: '🪧', collider: 'box', defaults: { a: 'Rua das Flores', b: 'Avenida Brasil' },
  build: p => buildCorner({ sign: { x: 0, z: 0, a: p.a || 'Rua', b: p.b || 'Rua', pole: true } }),
});
registerPrimitive('pack:street-corner', { label: 'Semáforos e placas (cruzamento)', category: 'Moderno', icon: '🚦', hidden: true, collider: 'none', build: p => buildCorner(p) });
registerPrimitive('pack:road-paint', {
  label: 'Pintura de via (retângulos)', category: 'Moderno', icon: '🅿️', hidden: true, collider: 'none', defaults: { color: '#ecebe3', list: [] },
  // list = [[x, z, giroY, largura(X), profundidade(Z)], …] em coordenadas locais; tudo numa malha só
  build: p => {
    const g = grp(), list = (Array.isArray(p.list) ? p.list : []).slice(0, 600);
    if (!list.length) return g;
    const bg = geo('rp' + JSON.stringify(list), () => {
      const pos = [], nor = [];
      for (const q of list) {
        const [x, z, ry, w, d] = [num(q[0]), num(q[1]), num(q[2]), Math.max(0.02, num(q[3], 0.12)), Math.max(0.02, num(q[4], 1))];
        const c = Math.cos(ry), s = Math.sin(ry), Q = (lx, lz) => [x + lx * c + lz * s, 0, z - lx * s + lz * c];
        const a = Q(-w / 2, -d / 2), b = Q(-w / 2, d / 2), e = Q(w / 2, d / 2), f = Q(w / 2, -d / 2);
        for (const v of [a, b, e, a, e, f]) { pos.push(...v); nor.push(0, 1, 0); }
      }
      const b = new THREE.BufferGeometry();
      b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      return b;
    });
    const m = M(g, bg, std(p.color || '#ecebe3', 0.8), 0, 0.006, 0); m.castShadow = false;
    return g;
  },
});
registerPrimitive('pack:planter-rim', {
  label: 'Borda de canteiro', category: 'Moderno', icon: '🌷', hidden: true, collider: 'none', defaults: { w: 4, d: 3.5 },
  // borda baixa em volta de um buraco w × d no piso (topo 0,2 m acima do piso da calçada)
  build: p => {
    const g = grp(), w = clamp(num(p.w, 4), 1, 30), d = clamp(num(p.d, 3.5), 1, 30);
    M(g, colored(`sfr${w}|${d}`, (add, k) => {
      for (const sz of [-1, 1]) k.box(w + 0.4, 0.26, 0.2, '#b6b1a6', 0, -0.06, sz * (d / 2 + 0.1));
      for (const sx of [-1, 1]) k.box(0.2, 0.26, d, '#b6b1a6', sx * (w / 2 + 0.1), -0.06, 0);
    }), vcol(0.9, 0));
    return g;
  },
});
registerFootprints({
  'street-sign': [0.3, 0.3, 0, 'Placa de rua'], 'street-corner': [0.5, 0.5, 0, 'Semáforos e placas', 'none'], 'road-paint': [1, 1, 0, 'Pintura de via', 'none'],
  'planter-rim': [3, 3, 0, 'Borda de canteiro', 'none'], ...(PACK['bus-stop'] ? {} : { 'bus-stop': [2.9, 1.4, 0, 'Ponto de ônibus'] }),
});

// ------------------------------------------------------------------ planejador (dados puros)
const rectXZ = (x, z, hw, hd) => ({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd });
const grow = (r, m) => ({ x0: r.x0 - m, x1: r.x1 + m, z0: r.z0 - m, z1: r.z1 + m });
const inRect = (x, z, r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
const BAY_W = 2.6, BAY_D = 5.5, AISLE = 6;

/** Retângulos que cobrem `rect` menos os buracos (disjuntos): faixas em Z, cortadas por X, faixas iguais vizinhas fundidas. */
export function tilesAround(rect, holes) {
  if (!holes.length) return [rect];
  const zs = [...new Set([rect.z0, rect.z1, ...holes.flatMap(h => [h.z0, h.z1])])].filter(z => z >= rect.z0 - 1e-6 && z <= rect.z1 + 1e-6).sort((a, b) => a - b);
  const bands = [];
  for (let k = 0; k + 1 < zs.length; k++) {
    const za = zs[k], zb = zs[k + 1];
    if (zb - za < 1e-6) continue;
    const hs = holes.filter(h => h.z0 < zb - 1e-6 && h.z1 > za + 1e-6).sort((a, b) => a.x0 - b.x0);
    const segs = []; let cur = rect.x0;
    for (const h of hs) { if (h.x0 > cur + 1e-6) segs.push([cur, h.x0]); cur = Math.max(cur, h.x1); }
    if (cur < rect.x1 - 1e-6) segs.push([cur, rect.x1]);
    const key = JSON.stringify(segs), last = bands[bands.length - 1];
    if (last && last.key === key) last.z1 = zb; else bands.push({ key, segs, z0: za, z1: zb });
  }
  return bands.flatMap(b => b.segs.map(([x0, x1]) => ({ x0, x1, z0: b.z0, z1: b.z1 })));
}

/**
 * Urbanismo da cidade moderna. c = { ents, o, blocks, built, colX, rowZ, has, grid:{nx,nz}, names:{cols,rows}, si, night, occ,
 *   item, floor, light, tree, vehicleAt, pickCar, slabBlocks, slab(b, holes) }.
 * Cria: faixas de pedestres + semáforos + placas (por cruzamento), hidrantes, lixeiras (com sacola), bancos, pontos de ônibus pelas
 * calçadas; nos pátios comerciais, estacionamento demarcado com carros, canteiros floridos/arborizados e bancos. Empilha em c.occ
 * as caixas que os carros do meio-fio têm de evitar. Devolve estatísticas. NÃO usa o RNG principal da cidade.
 */
export function urbanize(c) {
  const { ents, o, blocks, built, colX, rowZ, has, grid, names, si, occ, night, item, floor, light, tree, vehicleAt, pickCar } = c;
  const R = makeRng(`${o.seed}-urb`);
  const st = { crossings: 0, crosswalks: 0, signals: 0, signs: 0, hydrants: 0, benches: 0, bins: 0, bags: 0, busStops: 0, lots: [], planters: 0, lotCars: 0 };
  const P = occ.slice(); // caixas ocupadas
  const take = b => { P.push(b); occ.push(b); return b; };
  const free = b => !P.some(q => overlap(b, q));

  // ---- o que já existe: prédios (+0,5 m), portas de entrada, caminho do quintal, objetos soltos fora dos prédios
  for (const p of built) {
    if (!p.rect) continue;
    P.push(grow(p.rect, 0.5));
    const r = p.rect;
    if (p.podium && p.side) { // biblioteca com pódio: patamar (largura do prédio) e escadaria saem da fachada para a calçada — mobiliário e carros do meio-fio ficam de fora
      const out = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] }[p.side], horiz = !out[0], cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
      const span = (horiz ? r.x1 - r.x0 : r.z1 - r.z0) - (p.it.extW || 0); // largura do prédio (sem a faixa lateral)
      const slab = (w, d) => { // retângulo de largura w (ao longo da fachada) e profundidade d (para fora) encostado na fachada
        const ox = out[0] > 0 ? r.x1 : out[0] < 0 ? r.x0 - d : cx - w / 2, oz = out[1] > 0 ? r.z1 : out[1] < 0 ? r.z0 - d : cz - w / 2;
        return horiz ? { x0: ox, x1: ox + w, z0: oz, z1: oz + d } : { x0: ox, x1: ox + d, z0: oz, z1: oz + w };
      };
      take(slab(span + 0.9, libLanding(p.podium) + 0.1)); take(slab(12.8, libFront(p.podium) + 0.1));
    }
    for (const e of p.res?.entities || []) {
      if (e.kind !== 'door' || (e.level ?? 0) !== 0 || !e.a || !e.b) continue;
      const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2;
      const dl = Math.abs(mx - r.x0), dr = Math.abs(mx - r.x1), dt = Math.abs(mz - r.z0), db = Math.abs(mz - r.z1), m = Math.min(dl, dr, dt, db);
      if (m > 0.7 || mx < r.x0 - 0.7 || mx > r.x1 + 0.7 || mz < r.z0 - 0.7 || mz > r.z1 + 0.7) continue; // só portas da fachada
      const nx = m === dl ? -1 : m === dr ? 1 : 0, nz = m === dt ? -1 : m === db ? 1 : 0;
      take(rectXZ(mx + nx * 1.5, mz + nz * 1.5, 1.9, 1.9)); // pedaço da calçada em frente à porta
    }
  }
  const inBuilding = (x, z) => built.some(p => p.rect && inRect(x, z, p.rect));
  for (const e of ents) {
    if (e.kind !== 'prop' || !e.position || (e.level ?? 0) > 0) continue;
    const pr = String(e.primitive || ''), x = e.position[0], z = e.position[2];
    if (pr === 'floor') { if (e.name === 'Caminho do quintal') P.push(grow(rectXZ(x, z, (e.params?.w || 1) / 2, (e.params?.d || 1) / 2), 1.0)); continue; }
    if (pr === 'roof' || pr === 'flowerfield' || pr === 'water' || inBuilding(x, z)) continue;
    const ry = e.rotation?.[1] || 0;
    if (pr === 'tree') P.push(rectXZ(x, z, 0.7, 0.7));
    else if (pr === 'fence') { const L = (e.params?.length ?? 3) / 2, cs = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry)); P.push(rectXZ(x, z, L * cs + 0.2, L * sn + 0.2)); }
    else P.push(itemBox(pr.startsWith('pack:') ? pr.slice(5) : pr, x, z, ry, 0.1));
  }

  // ---- cruzamentos: faixas, semáforos, placas
  const cw = new Map(); // faixas por célula de 60 m (uma entidade por célula)
  const cwAdd = (x, z, ry, w, d) => {
    const cx = Math.floor(x / 60) * 60 + 30, cz = Math.floor(z / 60) * 60 + 30, k = cx + ',' + cz;
    if (!cw.has(k)) cw.set(k, { cx, cz, list: [] });
    cw.get(k).list.push([r3(x - cx), r3(z - cz), r3(ry), w, r3(d)]);
    st.crosswalks++;
  };
  for (let i = 0; i <= grid.nx; i++) for (let j = 0; j <= grid.nz; j++) {
    if (rowZ[j].river) continue;
    const NW = has(i - 1, j - 1), NE = has(i, j - 1), SW = has(i - 1, j), SE = has(i, j);
    if (!(NW || NE || SW || SE)) continue;
    const cx = colX[i].road, cz = rowZ[j].road, wx = colX[i].w, wz = rowZ[j].w;
    st.crossings++;
    let arms = 0;
    if (NE && SE) { arms++; cwAdd(cx + wx / 2 + 1.5, cz, 0, 2.4, wz - 0.8); take(rectXZ(cx + wx / 2 + 1.5, cz, 1.7, wz / 2)); }
    if (NW && SW) { arms++; cwAdd(cx - wx / 2 - 1.5, cz, 0, 2.4, wz - 0.8); take(rectXZ(cx - wx / 2 - 1.5, cz, 1.7, wz / 2)); }
    if (SW && SE) { arms++; cwAdd(cx, cz + wz / 2 + 1.5, PI / 2, 2.4, wx - 0.8); take(rectXZ(cx, cz + wz / 2 + 1.5, wx / 2, 1.7)); }
    if (NW && NE) { arms++; cwAdd(cx, cz - wz / 2 - 1.5, PI / 2, 2.4, wx - 0.8); take(rectXZ(cx, cz - wz / 2 - 1.5, wx / 2, 1.7)); }
    take(rectXZ(cx, cz, wx / 2 + 0.4, wz / 2 + 0.4)); // o quadrado do cruzamento: carro estacionado não entra
    // postes nos cantos NE e SW (os cantos NO e SE já têm poste de luz)
    const ph = R.chance(0.5) ? 1 : 0, sig = [];
    const ne = NE ? [wx / 2 + 0.6, -(wz / 2 + 0.6)] : null, sw = SW ? [-(wx / 2 + 0.6), wz / 2 + 0.6] : null;
    // sem faixa de pedestres (esquina de um bloco só, na ponta do mapa) não há semáforo: fica só o poste com as placas
    if (ne) { if (arms) sig.push([r3(ne[0]), r3(ne[1]), 0, ph]); take(rectXZ(cx + ne[0], cz + ne[1], 0.3, 0.3)); }
    if (sw) { if (arms) sig.push([r3(sw[0]), r3(sw[1]), PI, ph]); take(rectXZ(cx + sw[0], cz + sw[1], 0.3, 0.3)); }
    const at = ne || sw;
    if (!at) continue;
    ents.push(createEntity('prop', {
      name: 'Semáforos e placas', primitive: 'pack:street-corner', position: [r3(cx), 0.06, r3(cz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true,
      params: { sig, sign: { x: r3(at[0]), z: r3(at[1]), a: names.rows[j], b: names.cols[i], pole: !sig.length } },
    }));
    st.signals += sig.length; st.signs++;
  }
  for (const { cx, cz, list } of cw.values()) ents.push(createEntity('prop', { name: 'Faixas de pedestres', primitive: 'pack:crosswalk', params: { list }, position: [cx, 0.045, cz], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', surface: 'stone', noCompanions: true }));

  // ---- mobiliário pelas calçadas: hidrante, lixeira (+ sacola), banco, ponto de ônibus
  const B = new Builder({ origin: [0, 0], theme: 'modern' });
  B.ents = ents;
  const cap = { hydrant: [5, 10, 16][si], bench: [6, 12, 20][si], bin: [6, 12, 18][si], bus: [2, 4, 6][si] };
  const sides = [];
  for (const b of blocks) {
    if (b.type === 'cemetery' || b.type === 'crypt') continue;
    const L = [b.x1 - b.x0, b.z1 - b.z0];
    sides.push({ b, n: [0, -1], len: L[0], pt: (t, off) => [b.x0 + t, b.z0 + off] }, { b, n: [0, 1], len: L[0], pt: (t, off) => [b.x0 + t, b.z1 - off] },
      { b, n: [-1, 0], len: L[1], pt: (t, off) => [b.x0 + off, b.z0 + t] }, { b, n: [1, 0], len: L[1], pt: (t, off) => [b.x1 - off, b.z0 + t] });
  }
  const CL = 7; // folga nos cantos (faixa, poste, esquina)
  const roadKeep = (s, t, half) => { const [x, z] = s.pt(t, -1.3); take(s.n[0] ? rectXZ(x, z, 1.4, half) : rectXZ(x, z, half, 1.4)); }; // carro do meio-fio não para na frente
  const count = { hydrant: 'hydrants', bin: 'bins', bench: 'benches', bus: 'busStops' };
  let bagsMade = 0;
  const kinds = [['hydrant', 0.35], ['bin', 0.5], ['bench', 0.45], ['bus', 0.18]];
  for (let pass = 0; pass < 4; pass++) for (const s of R.shuffle(sides)) {
    if (s.len < 2 * CL + 4) continue;
    for (const [kind, pr] of kinds) {
      if (st[count[kind]] >= cap[kind] || !R.chance(pr)) continue;
      const t = R.range(CL + (kind === 'bus' ? 2 : 0), s.len - CL - (kind === 'bus' ? 2 : 0)), rot = r3(Math.atan2(s.n[0], s.n[1]));
      if (kind === 'hydrant') {
        const [x, z] = s.pt(t, 0.95), box = rectXZ(x, z, 0.4, 0.4);
        if (!free(box)) continue;
        take(box); item(ents, 'fire-hydrant', x, 0.06, z, rot, {}); st.hydrants++; roadKeep(s, t, 3.8);
      } else if (kind === 'bin') {
        const [x, z] = s.pt(t, 1.0), box = rectXZ(x, z, 0.6, 0.6), n0 = ents.length;
        if (!free(box)) continue;
        take(box); B.item('trash-can', x, 0.06, z, rot, {}); st.bins++;
        if (ents.length - n0 > 1) { st.bags++; bagsMade++; take(rectXZ(x + 0.55, z + 0.1, 0.35, 0.35)); }
      } else if (kind === 'bench') {
        const [x, z] = s.pt(t, 1.55), box = itemBox('bench-park', x, z, rot, 0.25);
        if (!free(box)) continue;
        take(box); item(ents, 'bench-park', x, 0.06, z, rot, {}); st.benches++; // frente (+Z) para a rua, costas para o quarteirão
      } else {
        const [x, z] = s.pt(t, 1.4), box = itemBox('bus-stop', x, z, rot, 0.3);
        if (!free(box)) continue;
        take(box); item(ents, 'bus-stop', x, 0.06, z, rot, { name: 'Ponto de ônibus' }); st.busStops++; roadKeep(s, t, 6);
      }
    }
  }
  if (!bagsMade && st.bins) { // pelo menos uma sacola de lixo solta (portátil, 6 espaços) na cidade
    const bin = ents.filter(e => e.primitive === 'pack:trash-can').pop();
    if (bin) {
      B.prop('pack:trash-bag', bin.position[0] + 0.55, 0.06, bin.position[2] + 0.1, 0, { name: 'Sacola de lixo', collider: 'none', extra: { inventory: { slots: 6, items: [], name: 'Sacola de lixo', reach: 0.8 } } });
      st.bags++;
    }
  }

  // ---- pátios comerciais: estacionamento demarcado, canteiros floridos, bancos
  const budget = { cars: [3, 6, 9][si] };
  for (const b of c.slabBlocks) planCommercial(b);

  function planCommercial(b) {
    const I = b.inner, holes = [];
    const nxc = Math.floor(I.x1 - I.x0), nzc = Math.floor(I.z1 - I.z0);
    const near = P.filter(q => overlap(q, grow(I, 2)));
    const blocked = new Uint8Array(Math.max(1, nxc * nzc));
    const markBlocked = (r, m) => {
      const g2 = grow(r, m);
      for (let iz = 0; iz < nzc; iz++) for (let ix = 0; ix < nxc; ix++) {
        if (overlap({ x0: I.x0 + ix, x1: I.x0 + ix + 1, z0: I.z0 + iz, z1: I.z0 + iz + 1 }, g2)) blocked[iz * nxc + ix] = 1;
      }
    };
    for (const q of near) markBlocked(q, 0.8);
    const empty = (ix, iz, w, d) => { // retângulo de células [ix, ix+w) × [iz, iz+d) livre?
      if (ix < 0 || iz < 0 || ix + w > nxc || iz + d > nzc) return false;
      for (let z = iz; z < iz + d; z++) for (let x = ix; x < ix + w; x++) if (blocked[z * nxc + x]) return false;
      return true;
    };
    // prédios do quarteirão: o supermercado/shopping puxa o estacionamento para perto
    const mine = built.filter(p => p.blk === b && p.rect);
    const big = mine.find(p => p.it.kind === 'supermarket' || p.it.kind === 'mall');
    const anchorB = big || mine.slice().sort((a, q) => (q.it.W * q.it.D) - (a.it.W * a.it.D))[0];
    const ax = anchorB ? (anchorB.rect.x0 + anchorB.rect.x1) / 2 : (I.x0 + I.x1) / 2, az = anchorB ? (anchorB.rect.z0 + anchorB.rect.z1) / 2 : (I.z0 + I.z1) / 2;

    // estacionamento: o maior arranjo de vagas (1 ou 2 fileiras) que cabe, o mais perto do prédio âncora
    const sizes = [];
    for (let n = 10; n >= (big ? 3 : 5); n--) for (const D of [AISLE + 2 * BAY_D, AISLE + BAY_D]) { const W = n * BAY_W + 1; sizes.push({ n, W, D, swap: false, area: W * D }, { n, W: D, D: W, swap: true, area: W * D }); }
    sizes.sort((p, q) => q.area - p.area);
    let lot = null;
    for (const sz of sizes) {
      const w = Math.ceil(sz.W), d = Math.ceil(sz.D); let best = null;
      for (let iz = 0; iz + d <= nzc; iz++) for (let ix = 0; ix + w <= nxc; ix++) {
        if (!empty(ix, iz, w, d)) continue;
        const dist = Math.hypot(I.x0 + ix + w / 2 - ax, I.z0 + iz + d / 2 - az) + R.range(0, 3);
        if (!best || dist < best.dist) best = { ix, iz, dist };
      }
      if (best) { lot = { ...sz, x0: I.x0 + best.ix, z0: I.z0 + best.iz }; break; }
    }
    if (lot) {
      const x0 = lot.x0, z0 = lot.z0, lcx = x0 + lot.W / 2, lcz = z0 + lot.D / 2, lr = { x0, x1: x0 + lot.W, z0, z1: z0 + lot.D };
      take(lr); markBlocked(lr, 1.0);
      floor(ents, big ? (big.it.kind === 'mall' ? 'Estacionamento do shopping' : 'Estacionamento do supermercado') : 'Estacionamento', lcx, 0.066, lcz, lot.W, lot.D, 'asphalt', { t: 0.03 });
      // linhas das vagas (uma malha só). u = ao longo das vagas, v = perpendicular (da pista para as fileiras); swap gira 90°
      const depth = lot.swap ? lot.W : lot.D; // extensão perpendicular às vagas
      const dbl = Math.abs(depth - (AISLE + 2 * BAY_D)) < 0.01, U = lot.n * BAY_W;
      const uc = lot.swap ? lcz : lcx, vc = lot.swap ? lcx : lcz;
      const rows = dbl ? [-1, 1] : [R.chance(0.5) ? -1 : 1];
      const toXZ = (u, v) => (lot.swap ? [vc + v, uc + u] : [uc + u, vc + v]);
      const wd = (lu, lv) => (lot.swap ? [lv, lu] : [lu, lv]); // (comprimento ao longo das vagas, profundidade) → largura X, profundidade Z
      const list = [];
      for (const rs of rows) {
        const vr = rs * (depth / 2 - BAY_D / 2);
        for (let k = 0; k <= lot.n; k++) { const [x, z] = toXZ(-U / 2 + k * BAY_W, vr), [w, d] = wd(0.12, BAY_D); list.push([r3(x - lcx), r3(z - lcz), 0, w, d]); }
        const [ex, ez] = toXZ(0, vr - rs * BAY_D / 2), [ew, ed] = wd(U + 0.12, 0.12); list.push([r3(ex - lcx), r3(ez - lcz), 0, ew, ed]);
      }
      ents.push(createEntity('prop', { name: 'Vagas pintadas', primitive: 'pack:road-paint', params: { list, color: '#ecebe3' }, position: [r3(lcx), 0.066, r3(lcz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true }));
      // carros parados nas vagas (veículos de verdade, sem dono)
      let cars = 0;
      const bays = [];
      for (const rs of rows) for (let k = 0; k < lot.n; k++) bays.push([rs, k]);
      for (const [rs, k] of R.shuffle(bays)) {
        if (budget.cars <= 0 || !R.chance(big ? 0.6 : 0.45)) continue;
        const vr = rs * (depth / 2 - BAY_D / 2), [x, z] = toXZ(-U / 2 + (k + 0.5) * BAY_W, vr);
        const nose = R.chance(0.7) ? -rs : rs; // 70%: entrou de frente (nariz para a borda)
        const v = pickCar(R), vv = v.kind === 'police' || v.kind === 'taxi' ? { kind: 'sedan', color: '#c9ccd1' } : v;
        ents.push(vehicleAt(vv, x, 0.07, z, Math.atan2(lot.swap ? nose : 0, lot.swap ? 0 : nose)));
        budget.cars--; cars++; st.lotCars++;
      }
      st.lots.push({ block: b.i + ',' + b.j, w: r3(lot.W), d: r3(lot.D), bays: lot.n * rows.length, cars, kind: big ? big.it.kind : null });
      // poste do estacionamento (luz só à noite, como os das esquinas)
      const lx = x0 - 0.7, lz = z0 - 0.7;
      if (inRect(lx, lz, grow(I, 0.2)) && free(rectXZ(lx, lz, 0.5, 0.5))) {
        take(rectXZ(lx, lz, 0.5, 0.5)); item(ents, 'streetlight', lx, 0.06, lz, PI * 1.25, {});
        if (night && o.lights !== false) light(ents, lx - 0.8, 5.4, lz - 0.8, {});
      }
    }
    // canteiros: buraco no piso (o anel de flora do terreno planta as flores no chão), borda baixa, árvores e flores
    let nf = 0; for (let k = 0; k < blocked.length; k++) if (!blocked[k]) nf++;
    const nPl = clamp(Math.round(nf / 110), nf >= 14 ? 1 : 0, 4);
    const pals = ['mix', 'rosa', 'amarelo', 'roxo', 'branco', 'vermelho', 'azul'];
    for (let k = 0, t = 0; k < nPl && t < 80; t++) {
      const sw = R.chance(0.5), base = R.pick([[4, 3.5], [4.5, 3.5], [6, 3.5], [4.5, 4.5], [7, 3.5]]);
      const w = sw ? base[1] : base[0], d = sw ? base[0] : base[1], cw2 = Math.ceil(w) + 2, cd2 = Math.ceil(d) + 2;
      const ix = R.int(0, Math.max(0, nxc - cw2)), iz = R.int(0, Math.max(0, nzc - cd2));
      if (!empty(ix, iz, cw2, cd2)) continue;
      const x = I.x0 + ix + cw2 / 2, z = I.z0 + iz + cd2 / 2, hole = rectXZ(x, z, w / 2, d / 2);
      holes.push(hole); take(grow(hole, 0.3)); markBlocked(hole, 1.2); k++; st.planters++;
      ents.push(createEntity('prop', { name: 'Borda de canteiro', primitive: 'pack:planter-rim', params: { w: r3(w), d: r3(d) }, position: [r3(x), 0.06, r3(z)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true }));
      ents.push(createEntity('prop', { name: 'Canteiro florido', primitive: 'flowerfield', params: { shape: 'rect', w: r3(w - 0.3), d: r3(d - 0.3), density: 5, palette: R.pick(pals), seed: R.int(1, 99999) }, position: [r3(x), 0, r3(z)], rotation: [0, 0, 0], collider: 'none', noCompanions: true }));
      const nTrees = w >= 6 ? 2 : 1;
      for (let q = 0; q < nTrees; q++) tree(ents, R, nTrees === 2 ? x + (q ? 1 : -1) * w / 4 : x, z, R.pick(['oak', 'birch', 'oak']), o.season, { h: R.range(4, 6) });
      // banco no lado do canteiro com espaço, virado para o canteiro (nunca para a parede)
      if (R.chance(0.7)) for (const sd of R.shuffle([[0, 1], [0, -1], [1, 0], [-1, 0]])) {
        const bx = x + sd[0] * (w / 2 + 0.9), bz = z + sd[1] * (d / 2 + 0.9);
        const bry = r3(Math.atan2(-sd[0], -sd[1])), bb = itemBox('bench-park', bx, bz, bry, 0.15);
        if (!inRect(bx, bz, I) || !free(bb)) continue;
        take(bb); item(ents, 'bench-park', bx, 0.06, bz, bry, {}); st.benches++;
        if (R.chance(0.5)) { const tx = bx + (sd[1] ? 1.3 : 0), tz = bz + (sd[0] ? 1.3 : 0), tb = rectXZ(tx, tz, 0.6, 0.6); if (inRect(tx, tz, I) && free(tb)) { take(tb); B.item('trash-can', tx, 0.06, tz, 0, {}); st.bins++; } }
        break;
      }
    }
    c.slab(b, holes);
  }
  return st;
}
