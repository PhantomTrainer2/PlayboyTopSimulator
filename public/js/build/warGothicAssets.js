// V8 (W, 8.1) — peças do MUNDO-FORTALEZA GÓTICO EM GUERRA (tipo de mapa 'war-fortress', build/warFortress.js). Registradas como
// 'pack:wf-<id>' (categoria "Guerra gótica"). Nada aqui toca canvas/material na importação (só dentro de build()), então o gerador
// roda também no Node (testes). Tudo é geometria FUNDIDA de cor por vértice (kit3d.colored): 1 desenho por material por peça.
//   wf-basilica      ruína monumental de basílica gótica (nave, naves laterais, arcadas, clerestório, fachada com rosácea, torres, abside,
//                    arcobotantes, friso de crânios, vitrais estilhaçados emissivos, remendos de concreto armado)
//   wf-bunker        bunker de concreto armado (seteiras, vergalhões, escotilha) para fundir às laterais da basílica
//   wf-sandbags      trecho de sacos de areia (parapeito de trincheira / posto de tiro), com vãos de passagem
//   wf-wire          rolo de arame farpado (concertina) com estacas em X
//   wf-duckboards    estrado de madeira para o fundo da trincheira
//   wf-knight        estátua gigante de cavaleiro com espada (inteira ou quebrada)
//   wf-skull-frieze  friso de crânios esculpidos
//   wf-stained-glass janela gótica solta com vitral estilhaçado emissivo
//   wf-column        coluna gótica quebrada (feixe de colunelos) + tambor caído
//   wf-wreck         blindado destruído (carro de combate / transporte), queimado e enferrujado
//   wf-floodlight    holofote industrial em torre treliçada, com cone de luz emissivo (as luzes reais vêm do gerador)
//   wf-walkway       passarela metálica enferrujada (as escadas são entidades 'stairs' do gerador)
//   wf-scorch        mancha de queimado em volta de uma cratera (decalque)
import * as THREE from 'three';
import { registerPrimitive } from '../engine/primitives.js';
import { registerFootprints } from '../engine/generators.js';
import { surfaceMaterial } from '../engine/proceduralTextures.js';
import { PI, mat, M, grp, colored, vcol, rng, ctex, geo } from './kit3d.js';
import { hdrMat } from './glowKit.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------------------------------------------- materiais (preguiçosos: só em build())
const texV = id => mat('wf:' + id, () => { const m = surfaceMaterial(id, { repeat: [1, 1] }); m.vertexColors = true; return m; });
/** UV plana (projeção pela normal dominante) numa geometria já fundida: pedra grande sem esticar a textura por caixa. Aplica uma vez. */
function planar(g, s) {
  if (g.userData.wfp) return g;
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  if (p && n && uv) {
    for (let i = 0; i < p.count; i++) {
      const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
      if (ny >= nx && ny >= nz) uv.setXY(i, p.getX(i) * s, p.getZ(i) * s);
      else if (nx >= nz) uv.setXY(i, p.getZ(i) * s, p.getY(i) * s);
      else uv.setXY(i, p.getX(i) * s, p.getY(i) * s);
    }
    uv.needsUpdate = true;
  }
  g.userData.wfp = 1;
  return g;
}
const noShadow = m => { m.castShadow = false; return m; };
// cores: pedra escura azulada, concreto, ferrugem, madeira, areia
const STONE = ['#8f939d', '#82868f', '#9a9ea6', '#777b84', '#888c96'];
const STONE_L = '#b5b8bf';
const CONC = ['#b3b2ac', '#a6a59f', '#bdbcb5'];
const RUST = ['#7a4a30', '#6a3f29', '#8a5636', '#5a3a2a'];
const BONE = '#c9c3b2';
const pick = (R, arr) => arr[Math.floor(R() * arr.length) % arr.length];
// vidro de vitral: tons de joia foscos (vermelho profundo, cobalto, âmbar, um pouco de verde, roxo e vidro claro)
const GLASS = ['#8e2a2e', '#2f4f94', '#c58a2c', '#8e2a2e', '#2f4f94', '#c58a2c', '#2f6a52', '#5a3a78', '#8fa3b8'];
const LEAD_RGB = [21, 19, 15], LEAD_TILE = [1.6, 3.2];   // ladrilho da textura em metros (largura, altura): cacos de ~0,32 m
/** Cacos do ladrilho (puro, determinístico, sem canvas): sítios de Voronoi com cor e flag de falta. */
const LEAD_CELLS = (() => {
  const R = rng(4242), nx = 5, ny = 10, sites = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) sites.push({ x: (i + 0.5 + (R() - 0.5) * 0.8) / nx, y: (j + 0.5 + (R() - 0.5) * 0.8) / ny, col: GLASS[Math.floor(R() * GLASS.length)], miss: R() < 0.3, sh: 0.78 + R() * 0.3 });
  return sites;
})();
const SOLID = LEAD_CELLS.filter(q => !q.miss);
/** Textura do vitral (preguiçosa, 256x512, repete sem emenda: distância toroidal). Cacos coloridos; entre eles o chumbo escuro; caco ausente = alpha 0. */
function leadTex() {
  return ctex('wf-lead-glass', 256, 512, (c, w, h) => {
    const img = c.createImageData(w, h), d = img.data, S = LEAD_CELLS, sx = S.map(q => q.x * w), sy = S.map(q => q.y * h);
    const rgb = S.map(q => { const k = new THREE.Color(q.col); return [k.r * 255, k.g * 255, k.b * 255]; });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let d1 = 1e9, d2 = 1e9, i1 = 0;
      for (let i = 0; i < S.length; i++) {
        let dx = Math.abs(x - sx[i]), dy = Math.abs(y - sy[i]); if (dx > w / 2) dx = w - dx; if (dy > h / 2) dy = h - dy;
        const dd = Math.hypot(dx, dy);
        if (dd < d1) { d2 = d1; d1 = dd; i1 = i; } else if (dd < d2) d2 = dd;
      }
      const o = (y * w + x) * 4, q = S[i1];
      if (d2 - d1 < 7) { d[o] = LEAD_RGB[0]; d[o + 1] = LEAD_RGB[1]; d[o + 2] = LEAD_RGB[2]; d[o + 3] = 255; continue; }   // chumbo
      if (q.miss) { d[o + 3] = 0; continue; }                                                                                  // caco que falta
      const k = q.sh * (1.05 - 0.35 * Math.min(1, d1 / 34)) * (0.94 + 0.06 * Math.sin(x * 0.21 + y * 0.13));                  // mais luz no meio do caco
      d[o] = rgb[i1][0] * k; d[o + 1] = rgb[i1][1] * k; d[o + 2] = rgb[i1][2] * k; d[o + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }, { repeat: [1, 1] });
}
/** Vidro de vitral com chumbo: UMA textura (cacos separados por chumbo; caco ausente = furo por alpha), MeshBasic, dupla face. Único material de vidro das peças. */
const leadMat = () => mat('wfleadglass', () => new THREE.MeshBasicMaterial({ map: leadTex(), alphaTest: 0.5, side: THREE.DoubleSide, color: new THREE.Color(1.22, 1.22, 1.22) }));
/** UV do vitral a partir da posição no plano local (ladrilho de LEAD_TILE metros) + deslocamento por peça (variação sem material novo). */
function leadUV(g, ou, ov) {
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / LEAD_TILE[0] + ou, p.getY(i) / LEAD_TILE[1] + ov);
  uv.needsUpdate = true;
  return g;
}
/** Recorta um polígono em y <= lim; o topo cortado vira uma linha irregular de vidro quebrado. */
function clipY(poly, lim, R) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], ain = a[1] <= lim, bin = b[1] <= lim;
    if (ain) out.push(a);
    if (ain !== bin) { const t = (lim - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, lim]); }
  }
  const res = [];
  for (let i = 0; i < out.length; i++) {
    const a = out[i], b = out[(i + 1) % out.length]; res.push(a);
    if (a[1] === lim && b[1] === lim && Math.abs(b[0] - a[0]) > 0.3) { const n = Math.max(2, Math.round(Math.abs(b[0] - a[0]) / 0.28)); for (let k = 1; k < n; k++) res.push([a[0] + (b[0] - a[0]) * k / n, lim - 0.08 - R() * 0.4]); }
  }
  return res;
}

// ---------------------------------------------------------------------------------------------------- geometria de apoio
const T = g => { g.userData.temp = true; return g; };
const BX = (w, h, d) => T(new THREE.BoxGeometry(w, h, d));
const CY = (rt, rb, h, s = 10) => T(new THREE.CylinderGeometry(rt, rb, h, s));
const SP = (r, ws = 8, hs = 6) => T(new THREE.SphereGeometry(r, ws, hs));
/** Haste entre dois pontos (cilindro) já na forma add(...). */
function rod(add, a, b, r, color, s = 6) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), dir = vb.clone().sub(va);
  const g = CY(r, r, dir.length(), s);
  const eu = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  add(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, eu.x, eu.y, eu.z);
}
/** Contorno do arco ogival equilátero (largura w, nascimento em y = ys), da base esquerda ao topo e à base direita. Centrado em x = 0. */
function archOutline(w, ys, n = 7) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const th = PI - (PI / 3) * (i / n); pts.push([w / 2 + w * Math.cos(th), ys + w * Math.sin(th)]); }
  for (let i = 1; i <= n; i++) { const th = PI / 3 - (PI / 3) * (i / n); pts.push([-w / 2 + w * Math.cos(th), ys + w * Math.sin(th)]); }
  return pts;
}
const archApex = w => 0.866 * w;
/** Extrusão de um contorno 2D (x centrado, y para cima) com furos opcionais; espessura th centrada em z. */
function panelGeo(outer, holes, th) {
  const s = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes || []) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -th / 2);
  return T(g);
}
/** Faixa em arco ogival (moldura): contorno externo (w + 2e) menos o interno (w), espessura th. */
function archBand(w, e, ys, th) {
  const o = archOutline(w + 2 * e, ys), i = archOutline(w, ys).reverse();
  return panelGeo([...o, ...i], null, th);
}
/** Topo irregular (degraus de pedra quebrada) da esquerda para a direita: lista [x, y]. */
function jag(R, x0, x1, hLo, hHi, steps) {
  const xs = [x0];
  for (let i = 1; i < steps; i++) xs.push(x0 + (x1 - x0) * (i + (R() - 0.5) * 0.55) / steps);
  xs.push(x1);
  const pts = [];
  let h = 0;
  for (let i = 0; i < steps; i++) {
    h = hLo + (hHi - hLo) * R();
    if (i === 0) pts.push([xs[0], h]); else { pts.push([xs[i], pts[pts.length - 1][1]]); pts.push([xs[i], h]); }
  }
  pts.push([x1, h]);
  return pts;
}
/** Contorno fechado: base reta em y0 + topo irregular (lista esquerda→direita). */
const slabOutline = (x0, x1, y0, top) => [[x0, y0], [x1, y0], ...top.slice().reverse()];
/** Janela ogival: furo com peitoril em y0, nascimento do arco em ys, largura w, centro cx. */
function windowHole(cx, w, y0, ys) {
  const a = archOutline(w, ys).map(([x, y]) => [x + cx, y]).reverse(); // direita → esquerda
  return [[cx - w / 2, y0], [cx + w / 2, y0], ...a];
}

/**
 * Várias geometrias fundidas de uma mesma peça, preenchidas numa passada só (mesma sequência de RNG): fn(adds) recebe um objeto
 * nome → add(g, cor, x, y, z, rx, ry, rz, sx, sy, sz); devolve { nome: BufferGeometry } em cache pela chave.
 */
const MULTI = new Map();
function multi(key, names, fn) {
  let r = MULTI.get(key);
  if (r) return r;
  const lists = {}, adds = {};
  for (const n of names) { lists[n] = []; adds[n] = (...a) => lists[n].push(a); }
  fn(adds);
  r = {};
  for (const n of names) r[n] = geo('wfm:' + key + ':' + n, () => colored('wfm' + key + n, add => { for (const a of lists[n]) add(...a); }));
  MULTI.set(key, r);
  return r;
}

/** Crânio esculpido em relevo: crânio, mandíbula, órbitas e nariz escuros. Em (x, y, z), olhando para +z (gira por ry). */
function skull(add, x, y, z, s = 1, ry = 0, col = BONE) {
  const dark = '#0d0d10', cs = Math.cos(ry), sn = Math.sin(ry), at = (dx, dy, dz) => [x + dx * cs + dz * sn, y + dy, z - dx * sn + dz * cs];
  add(SP(0.24 * s), col, x, y, z, 0, ry, 0, 1, 1.08, 0.92);
  add(BX(0.26 * s, 0.11 * s, 0.2 * s), col, ...at(0, -0.2 * s, 0.04 * s), 0, ry, 0);
  for (const sx of [-1, 1]) add(BX(0.1 * s, 0.1 * s, 0.07 * s), dark, ...at(sx * 0.1 * s, 0.02 * s, 0.2 * s), 0, ry, 0);
  add(BX(0.05 * s, 0.09 * s, 0.06 * s), dark, ...at(0, -0.09 * s, 0.22 * s), 0, ry, 0);
}

// ---------------------------------------------------------------------------------------------------- vitral estilhaçado (painel de vidro com chumbo dentro do arco)
/** Painel de vitral (UM polígono, textura de cacos com chumbo) dentro de uma janela ogival (centro cx, cz; base em y = sill; rotação ry). Nada acima de limY (topo quebrado). */
function leadedPane(add, R, cx, cz, ry, ww, sill, spring, limY) {
  let poly = windowHole(0, ww, sill, spring);
  if (limY < spring + archApex(ww)) { if (limY < sill + 0.5) return; poly = clipY(poly, limY, R); }
  const g = T(new THREE.ShapeGeometry(new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y))), 1));
  leadUV(g, R(), R());
  add(g, '#ffffff', cx, 0, cz, 0, ry, 0);
}
/** Cacos de vidro caídos no chão ao pé da janela (triângulos rasos com a cor de um caco inteiro da textura). */
function shards(add, R, cx, cz, ry, n, spread) {
  const cs = Math.cos(ry), sn = Math.sin(ry);
  for (let k = 0; k < n; k++) {
    const q = SOLID[Math.floor(R() * SOLID.length) % SOLID.length], lx = (R() - 0.5) * 2 * spread, lz = (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.9), r = 0.07 + R() * 0.14, a0 = R() * 6.28;
    const tri = new THREE.Shape([0, 1, 2].map(i => new THREE.Vector2(Math.cos(a0 + i * 2.1) * r * (i ? 1 : 1.6), Math.sin(a0 + i * 2.1) * r)));
    const g = T(new THREE.ShapeGeometry(tri, 1)); g.rotateX(-PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, q.x, q.y);
    add(g, '#ffffff', cx + lx * cs + lz * sn, 0.035, cz - lx * sn + lz * cs, 0, R() * 6.28, 0);
  }
}

// ---------------------------------------------------------------------------------------------------- BASÍLICA: plano (usado pelo gerador e pela peça)
/**
 * Plano da basílica (puro, determinístico). Local: eixo da nave ao longo de Z, fachada em +Z (z = L/2), abside em −Z.
 * Devolve medidas, alturas dos pilares por lado/vão, tipo de cada trecho de parede lateral e os vãos de brecha (onde os bunkers se fundem).
 */
export function basilicaPlan(p = {}) {
  const W = clamp(+p.W || 17, 11, 30), L = clamp(+p.L || 34, 22, 60), seed = (p.seed | 0) || 1;
  const R = rng(seed * 7919 + 101);
  const aw = Math.max(3.2, Math.round(W * 0.22 * 2) / 2);         // largura de cada nave lateral
  const Wn = W - 2 * aw;                                            // nave central (eixo dos pilares)
  const tw = aw + 0.8;                                              // torre (lado e profundidade)
  const z0 = L / 2 - tw, apseR = Wn / 2, zA = -L / 2 + apseR + 0.8;
  const N = Math.max(3, Math.floor((z0 - zA) / 4.6)), b = (z0 - zA) / N;
  const zj = Array.from({ length: N + 1 }, (_, j) => z0 - j * b);
  const wallT = 0.9, xo = W / 2 - wallT / 2;
  const brL = 1 + Math.floor(R() * N), brR = 1 + ((brL + 1 + Math.floor(R() * Math.max(1, N - 2))) % N); // brechas (1..N), uma por lado
  const kind = { '-1': [], '1': [] }, pil = { '-1': [], '1': [] }, arc = { '-1': [], '1': [] };
  for (const s of ['-1', '1']) for (let i = 1; i <= N; i++) {
    const r = R();
    kind[s][i] = (s === '-1' ? brL : brR) === i ? 'breach' : r < 0.32 ? 'full' : r < 0.78 ? 'cut' : 'low';
  }
  for (const s of ['-1', '1']) for (let j = 1; j <= N; j++) { const r = R(); pil[s][j] = r < 0.42 ? 7.6 : r < 0.62 ? 5.2 : r < 0.84 ? 2.6 : 1.1; }
  for (const s of ['-1', '1']) for (let i = 2; i <= N; i++) arc[s][i] = pil[s][i - 1] >= 7.6 && pil[s][i] >= 7.6 && R() < 0.85; // arcada em pé entre pilares altos
  const towerH = [21 + Math.floor(R() * 3), 12 + Math.floor(R() * 3)]; // x<0, x>0
  return { W, L, seed, aw, Wn, tw, z0, zA, N, b, zj, wallT, xo, apseR, brL, brR, kind, pil, arc, towerH, fT: 1.4, zF: L / 2 - 1.4, wc: W - 2 * tw };
}

const SILL = 2.4, SPR = 5.0, WW = 1.5;      // janela da nave lateral
const SPR_C = 6.6;                            // nascimento da arcada

/**
 * Painel de parede de um vão (comprimento len, espessura th, centro (cx, cz), girado por ry) com janela ogival:
 * 'full' (furo, topo irregular), 'cut' (pilares quebrados, janela aberta) ou 'low'/'breach' (toco).
 */
function bayWall(add, addG, R, cx, cz, ry, len, th, kind, o = {}) {
  const half = len / 2, cs0 = Math.cos(ry), sn0 = Math.sin(ry), col = () => pick(R, STONE);
  const at = lx => [cx + lx * cs0, cz - lx * sn0];
  const put = (g, color) => add(g, color, cx, 0, cz, 0, ry, 0);
  const ww = o.ww || WW, sill = o.sill ?? SILL, spr = o.spr ?? SPR, hfull = o.hfull ?? 8.2;
  if (kind === 'full') {
    put(panelGeo(slabOutline(-half, half, 0, jag(R, -half, half, hfull - 0.7, hfull, 3)), [windowHole(0, ww, sill, spr)], th), col());
    const mh = spr + archApex(ww) - sill - 0.2, [mx, mz] = at(0);
    add(BX(0.13, mh, th + 0.3), STONE_L, mx, sill + mh / 2, mz, 0, ry, 0);   // maineil
    leadedPane(addG, R, cx, cz, ry, ww, sill, spr, 99);
    if (R() < 0.7) shards(addG, R, cx, cz, ry, 3 + Math.floor(R() * 3), ww / 2 + 0.3);
  } else if (kind === 'cut') {
    const jl = jag(R, -half, -ww / 2, sill + 0.3, spr + 1.8, 3), jr = jag(R, ww / 2, half, sill + 0.3, spr + 1.8, 3);
    put(panelGeo(slabOutline(-half, -ww / 2, 0, jl), null, th), col());
    put(panelGeo(slabOutline(ww / 2, half, 0, jr), null, th), col());
    put(panelGeo(slabOutline(-ww / 2, ww / 2, 0, [[-ww / 2, sill], [ww / 2, sill]]), null, th), col());
    const lim = Math.min(jl[jl.length - 1][1], jr[0][1]) - 0.2;
    leadedPane(addG, R, cx, cz, ry, ww, sill, spr, Math.max(sill + 0.5, lim));
    shards(addG, R, cx, cz, ry, 4 + Math.floor(R() * 3), ww / 2 + 0.3);
  } else {                       // 'low' / 'breach': toco de parede
    const hh = kind === 'breach' ? 0.45 : 1.6;
    put(panelGeo(slabOutline(-half, half, 0, jag(R, -half, half, kind === 'breach' ? 0.3 : 0.6, hh, 4)), null, th), col());
  }
}

/** Preenche as geometrias da basílica: add = pedra, addC = concreto, addG = vitrais, addR = ferro/vergalhão. */
function basilicaFill(p, { stone: add, conc: addC, glass: addG, rust: addR }) {
  const P = basilicaPlan(p), R = rng(P.seed * 31 + 7), { W, L, Wn, aw, tw, z0, zA, N, b, zj, wallT, xo, apseR, fT, wc } = P;
  const col = () => pick(R, STONE), FLOOR = '#6c6f78';
  const blk = (w, h, d, c, x, y, z, ry = 0, rx = 0, rz = 0) => add(BX(w, h, d), c, x, y, z, rx, ry, rz);
  // ---- piso de lajes (naves + nártex + abside)
  blk(W - 2 * wallT, 0.16, z0 - zA, FLOOR, 0, 0.08, (z0 + zA) / 2);
  blk(wc, 0.16, L / 2 - fT - z0, FLOOR, 0, 0.08, (z0 + L / 2 - fT) / 2);
  add(T(new THREE.CylinderGeometry(apseR, apseR, 0.16, 12, 1, false, PI / 2, PI)), FLOOR, 0, 0.08, zA);
  // ---- paredes das naves laterais (vão a vão) + contrafortes por fora
  for (const s of [-1, 1]) {
    for (let i = 1; i <= N; i++) bayWall(add, addG, R, s * xo, (zj[i - 1] + zj[i]) / 2, -PI / 2, b, wallT, P.kind[s][i]);
    for (let j = 1; j <= N - 1; j++) {
      const hB = pick(R, [8.8, 8.8, 6.0, 3.6]), bx = s * (W / 2 + 0.45);
      blk(1.1, hB, 1.6, col(), bx, hB / 2, zj[j]);
      blk(1.3, 0.45, 1.8, STONE_L, bx, hB * 0.62, zj[j]);
      if (hB > 8 && P.pil[s][j] >= 7.6) {  // arcobotante: escora inclinada do contraforte à parede alta da nave
        const x0 = bx, y0 = hB + 0.1, x1 = s * (Wn / 2 + 0.3), y1 = 11.3, len = Math.hypot(x1 - x0, y1 - y0);
        blk(len, 0.55, 0.6, STONE_L, (x0 + x1) / 2, (y0 + y1) / 2, zj[j], 0, 0, Math.atan2(y1 - y0, x1 - x0));
      }
    }
    // parede de fundo da nave lateral (em zA)
    const lenE = aw + 0.5, cxe = s * ((Wn / 2 - 0.5 + W / 2) / 2);
    bayWall(add, addG, R, cxe, zA, 0, lenE, wallT, pick(R, ['cut', 'cut', 'low']));
  }
  // ---- abside: 4 lados de um semicírculo, janela alta em cada um
  { const pts = Array.from({ length: 5 }, (_, k) => [Math.cos(PI * k / 4) * apseR, zA - Math.sin(PI * k / 4) * apseR]);
    for (let k = 0; k < 4; k++) {
      const [x0, z1] = pts[k], [x1, z2] = pts[k + 1], len = Math.hypot(x1 - x0, z2 - z1), ang = Math.atan2(z2 - z1, x1 - x0);
      bayWall(add, addG, R, (x0 + x1) / 2, (z1 + z2) / 2, -ang, len + 0.25, wallT, pick(R, ['full', 'full', 'cut', 'cut', 'low']), { hfull: 9.6, sill: 3.0, spr: 6.0, ww: 1.2 });
    } }
  // ---- pilares (feixe de colunelos), arcadas e clerestório
  for (const s of [-1, 1]) for (let j = 1; j <= N; j++) {
    const h = P.pil[s][j], x = s * Wn / 2, z = zj[j];
    blk(1.3, 0.35, 1.3, col(), x, 0.175, z);
    add(CY(0.43, 0.46, Math.max(0.6, h - 0.35), 10), col(), x, 0.35 + Math.max(0.6, h - 0.35) / 2, z);
    for (const [dx, dz] of [[0.52, 0], [-0.52, 0], [0, 0.52], [0, -0.52]]) add(CY(0.13, 0.14, Math.max(0.5, h - 0.8), 6), STONE_L, x + dx, 0.35 + Math.max(0.5, h - 0.8) / 2, z + dz);
    if (h >= 7.6) add(CY(0.78, 0.46, 0.7, 10), STONE_L, x, h, z);   // capitel
    else { // topo quebrado: cunha torta + pedras caídas
      blk(0.7, 0.55, 0.6, col(), x + (R() - 0.5) * 0.3, h - 0.15, z + (R() - 0.5) * 0.3, R() * 3, 0.3 * (R() - 0.5), 0.35 * (R() - 0.5));
      if (h < 5) blk(0.8, 0.5, 0.6, col(), x + (R() - 0.5) * 2.2, 0.25, z + (R() - 0.5) * 2.4, R() * 3);
    }
  }
  for (const s of [-1, 1]) for (let i = 2; i <= N; i++) if (P.arc[s][i]) {
    // arcada em pé: spandrel com o arco recortado + faixa de moldura + clerestório com janela alta
    const zc = (zj[i - 1] + zj[i]) / 2, wOpen = b - 1.5, ao = archOutline(wOpen, SPR_C), x = s * Wn / 2;
    const poly = [[-b / 2, SPR_C], ...ao, [b / 2, SPR_C], ...jag(R, -b / 2, b / 2, 13.4, 14.6, 3).slice().reverse()];
    add(panelGeo(poly, [windowHole(0, 1.3, 10.8, 11.6)], 0.8), col(), x, 0, zc, 0, -PI / 2, 0);
    add(archBand(wOpen, 0.35, SPR_C - 0.02, 1.0), STONE_L, x, 0, zc, 0, -PI / 2, 0);
    leadedPane(addG, R, x, zc, -PI / 2, 1.3, 10.8, 11.6, 99);
  }
  // ---- fachada (entre as torres): portal ogival, rosácea com vitrais, friso de crânios
  { const zC = L / 2 - fT / 2, Rr = Math.min(2.5, wc / 2 - 0.8), yr = 11.2;
    const top = [[-wc / 2, 15.0], [-wc / 2 + 0.6, 15.0], [-wc / 2 + 0.6, 14.0], [-wc * 0.25, 14.0], [-wc * 0.25, 16.5], [-1.0, 16.5], [-1.0, 17.6], [0.8, 17.6], [0.8, 16.4], [wc * 0.2, 16.4], [wc * 0.2, 15.2], [wc / 2 - 0.5, 15.2], [wc / 2 - 0.5, 14.2], [wc / 2, 14.2]];
    const rose = Array.from({ length: 24 }, (_, k) => [Math.cos(PI * 2 * k / 24) * Rr, yr + Math.sin(PI * 2 * k / 24) * Rr]);
    add(panelGeo([[-wc / 2, 0], [-1.8, 0], ...archOutline(3.6, 4.0), [1.8, 0], [wc / 2, 0], ...top.slice().reverse()], [rose], fT), col(), 0, 0, zC);
    add(archBand(3.6, 0.4, 3.99, fT + 0.3), STONE_L, 0, 0, zC);                      // moldura do portal
    for (const [rr, tt] of [[Rr, 0.16], [Rr * 0.6, 0.1], [Rr * 0.22, 0.14]]) add(T(new THREE.TorusGeometry(rr, tt, 5, 28)), STONE_L, 0, yr, zC);
    for (let k = 0; k < 4; k++) add(BX(0.11, 2 * Rr, 0.26), STONE_L, 0, yr, zC, 0, 0, k * PI / 4); // 8 raios
    { const rg = T(new THREE.CircleGeometry(Rr * 0.97, 40)); leadUV(rg, R(), R()); addG(rg, '#ffffff', 0, yr, zC); }   // rosácea: um disco de vidro com chumbo, cacos faltando
    blk(wc, 0.5, 0.42, STONE_L, 0, 9.4, L / 2 + 0.2);                                // cornija + friso de crânios
    for (let x = -wc / 2 + 0.45; x < wc / 2 - 0.3; x += 0.78) skull(add, x, 9.42, L / 2 + 0.42, 1, 0);
  }
  // ---- torres (ocas, 4 painéis; a da esquerda alta, a da direita quebrada)
  for (const [si, s] of [[0, -1], [1, 1]]) {
    const cx = s * (W / 2 - tw / 2), cz = L / 2 - tw / 2, H = P.towerH[si], th = 0.9;
    const mk = (lx, lz, len, ry, win) => {
      const top = jag(R, -len / 2, len / 2, H * 0.74, H, 4);
      add(panelGeo(slabOutline(-len / 2, len / 2, 0, top), win ? [windowHole(0, 1.2, 6.0, 7.0)] : null, th), col(), cx + lx, 0, cz + lz, 0, ry, 0);
    };
    mk(0, tw / 2 - th / 2, tw, 0, true); mk(0, -tw / 2 + th / 2, tw, 0, false);
    mk(-tw / 2 + th / 2, 0, tw, -PI / 2, false); mk(tw / 2 - th / 2, 0, tw, -PI / 2, false);
    blk(tw + 0.3, 0.4, 0.4, STONE_L, cx, 4.8, L / 2 + 0.05);                          // cornija com crânios
    for (let x = -tw / 2 + 0.5; x < tw / 2 - 0.2; x += 0.8) skull(add, cx + x, 4.85, L / 2 + 0.28, 1, 0);
    leadedPane(addG, R, cx, L / 2 - th / 2, 0, 1.2, 6.0, 7.0, 99);
  }
  // ---- remendos de concreto armado nas brechas laterais (verga + batentes) e vergalhões expostos
  for (const s of [-1, 1]) {
    const i = s < 0 ? P.brL : P.brR, zc = (zj[i - 1] + zj[i]) / 2, x = s * xo;
    addC(BX(wallT + 0.4, 0.6, b + 0.2), pick(R, CONC), x, 2.6, zc);
    for (const dz of [-1, 1]) addC(BX(wallT + 0.4, 2.6, 0.55), pick(R, CONC), x, 1.3, zc + dz * (b / 2 - 0.15));
    for (let q = 0; q < 6; q++) addR(CY(0.02, 0.02, 0.9 + R() * 0.7, 5), pick(R, RUST), x + (R() - 0.5) * 0.6, 3.3 + R() * 0.3, zc + (R() - 0.5) * b, (R() - 0.5) * 0.6, 0, (R() - 0.5) * 0.5);
  }
  // ---- entulho: blocos caídos dentro e em volta
  for (let q = 0; q < 26; q++) {
    const sz = 0.35 + R() * 0.7;
    blk(sz * (1 + R()), sz * 0.7, sz * (1 + R()), col(), (R() - 0.5) * (W - 2), sz * 0.35, zA + R() * (z0 - zA + 2), R() * 3, 0.15 * (R() - 0.5), 0.15 * (R() - 0.5));
  }
}

const basilicaGeos = p => multi(`bas|${p.W}|${p.L}|${p.seed}`, ['stone', 'conc', 'glass', 'rust'], adds => basilicaFill(p, adds));

// ---------------------------------------------------------------------------------------------------- segmentos de colisão (mundo)
/** Lista local → segmentos do motor. ['r', x0, x1, z0, z1, bottom, top] = retângulo; ['l', x0, z0, x1, z1, bottom, top] = parede. */
function worldSegs(e, root, list, o = {}) {
  root.updateMatrixWorld(true);
  const m = root.matrixWorld.elements, P = (x, z) => [m[0] * x + m[8] * z + m[12], m[2] * x + m[10] * z + m[14]], y0 = m[13];
  const base = { id: e.id, thickness: 0.2, move: true, vision: o.vision !== false, light: o.light !== false, sound: false };
  const out = [];
  for (const [kind, ...a] of list) {
    if (kind === 'r') {
      const [x0, x1, z0, z1, bt, tp] = a, c = [P(x0, z0), P(x1, z0), P(x1, z1), P(x0, z1)];
      for (let i = 0; i < 4; i++) out.push({ ...base, a: c[i], b: c[(i + 1) % 4], bottom: y0 + bt, top: y0 + tp });
    } else {
      const [x0, z0, x1, z1, bt, tp] = a;
      out.push({ ...base, a: P(x0, z0), b: P(x1, z1), bottom: y0 + bt, top: y0 + tp, thickness: 0.8 });
    }
  }
  return out;
}
const rectOf = (x0, x1, z0, z1, bt, tp) => ['r', Math.min(x0, x1), Math.max(x0, x1), Math.min(z0, z1), Math.max(z0, z1), bt, tp];

function basilicaColl(p) {
  const P = basilicaPlan(p), { W, L, Wn, aw, tw, zA, N, zj, xo, wallT, fT, apseR, wc } = P, list = [], TOP = 8;
  for (const s of [-1, 1]) {
    let run = null;
    const flush = () => { if (run) { list.push(rectOf(s * (xo - wallT / 2), s * (xo + wallT / 2), run[0], run[1], 0, TOP)); run = null; } };
    for (let i = 1; i <= N; i++) { if (P.kind[s][i] !== 'breach') run = run ? [run[0], zj[i]] : [zj[i - 1], zj[i]]; else flush(); }
    flush();
    list.push(rectOf(s * (Wn / 2 - 0.5), s * W / 2, zA - wallT / 2, zA + wallT / 2, 0, TOP));         // fundo da nave lateral
    list.push(rectOf(s * (W / 2 - tw), s * W / 2, L / 2 - tw, L / 2, 0, 20));                         // torre
  }
  list.push(rectOf(-wc / 2, -1.8, L / 2 - fT, L / 2, 0, 15), rectOf(1.8, wc / 2, L / 2 - fT, L / 2, 0, 15)); // fachada ao lado do portal
  for (let k = 0; k < 4; k++) list.push(['l', Math.cos(PI * k / 4) * apseR, zA - Math.sin(PI * k / 4) * apseR, Math.cos(PI * (k + 1) / 4) * apseR, zA - Math.sin(PI * (k + 1) / 4) * apseR, 0, TOP]);
  for (const s of [-1, 1]) for (let j = 1; j <= N; j++) if (P.pil[s][j] >= 1.2) list.push(rectOf(s * Wn / 2 - 0.55, s * Wn / 2 + 0.55, zj[j] - 0.55, zj[j] + 0.55, 0, P.pil[s][j]));
  return list;
}

// ---------------------------------------------------------------------------------------------------- registro
const DEFS = {}, FOOT = {};
/** Registra a peça (id sem prefixo); foot = [largura, profundidade, alto?, nome, colisão]. */
const def = (id, d, foot) => { DEFS[id] = { category: 'Guerra gótica', collider: 'none', surface: 'stone', icon: '🏚️', ...d }; if (foot) FOOT[id] = foot; };

def('wf-basilica', {
  label: 'Basílica gótica em ruínas', defaults: { W: 17, L: 34, seed: 1 },
  build: p => {
    const g = grp(), G = basilicaGeos(p);
    M(g, planar(G.stone, 0.32), texV('stone'));
    M(g, planar(G.conc, 0.33), texV('concrete'));
    M(g, G.rust, vcol(0.75, 0.5));
    const gm = M(g, G.glass, leadMat()); gm.castShadow = false; gm.receiveShadow = false;
    return g;
  },
  segments: (e, root) => worldSegs(e, root, basilicaColl(e.params || {})),
}, [17, 34, 1, 'Basílica gótica em ruínas', 'none']);

// ======================== BUNKER DE CONCRETO ARMADO
def('wf-bunker', {
  label: 'Bunker de concreto armado', surface: 'stone', icon: '🧱', defaults: { w: 8, d: 6, h: 3.2, door: 'e', slits: 3, skulls: 1, seed: 1 },
  build: p => {
    const g = grp(), G = multi(`bunk|${p.w}|${p.d}|${p.h}|${p.door}|${p.slits}|${p.skulls}|${p.seed}`, ['conc', 'rust', 'bone'], A => bunkerFill(p, A));
    M(g, planar(G.conc, 0.33), texV('concrete'));
    M(g, G.rust, vcol(0.7, 0.55));
    M(g, G.bone, texV('stone'));
    return g;
  },
  segments: (e, root) => worldSegs(e, root, bunkerColl(e.params || {})),
}, [8, 6, 1, 'Bunker de concreto', 'none']);

const bunkerDims = p => ({ w: +p.w || 8, d: +p.d || 6, h: +p.h || 3.2, t: 0.7, door: p.door || '', slits: p.slits ?? 3 });
/** Segmentos (x0, x1, z0, z1) das 4 paredes do bunker, com o vão da porta no lado escolhido (e/w/n/s; n = −z, s = +z, frente = +z). */
function bunkerWalls(p) {
  const { w, d, t, door } = bunkerDims(p), gap = 1.8, out = [];
  const side = (id, x0, x1, z0, z1, alongX) => {
    if (door !== id) { out.push([x0, x1, z0, z1]); return; }
    const c = alongX ? (x0 + x1) / 2 : (z0 + z1) / 2;
    if (alongX) out.push([x0, c - gap / 2, z0, z1], [c + gap / 2, x1, z0, z1]); else out.push([x0, x1, z0, c - gap / 2], [x0, x1, c + gap / 2, z1]);
  };
  side('s', -w / 2, w / 2, d / 2 - t, d / 2, true);       // frente
  side('n', -w / 2, w / 2, -d / 2, -d / 2 + t, true);
  side('e', w / 2 - t, w / 2, -d / 2 + t, d / 2 - t, false);
  side('w', -w / 2, -w / 2 + t, -d / 2 + t, d / 2 - t, false);
  return out;
}
function bunkerColl(p) { const { h } = bunkerDims(p); return bunkerWalls(p).map(([x0, x1, z0, z1]) => rectOf(x0, x1, z0, z1, 0, h)); }
function bunkerFill(p, { conc: add, rust: addR, bone: addB }) {
  const D = bunkerDims(p), { w, d, h, t, door } = D, R = rng((p.seed | 0) * 53 + 11), c = () => pick(R, CONC);
  const gap = 1.8;
  // paredes (frente = +z com seteiras entre 1,35 e 1,75 m; a porta tem verga a 2,3 m)
  for (const [x0, x1, z0, z1] of bunkerWalls(p)) {
    const front = z0 > d / 2 - t - 0.01 && z1 > d / 2 - 0.01 && (x1 - x0) > 1, ww = x1 - x0, dd = z1 - z0;
    if (front && D.slits > 0) {
      add(BX(ww, 1.35, dd), c(), (x0 + x1) / 2, 0.675, (z0 + z1) / 2);
      add(BX(ww, h - 1.75, dd), c(), (x0 + x1) / 2, 1.75 + (h - 1.75) / 2, (z0 + z1) / 2);
      const n = D.slits, sw = 1.0, seg = ww / n, zc = (z0 + z1) / 2;
      let xs = x0;
      for (let i = 0; i < n; i++) { // faixa da seteira (1,35–1,75 m): pilares entre as aberturas
        const a = x0 + seg * (i + 0.5) - sw / 2;
        if (a > xs + 0.05) add(BX(a - xs, 0.4, dd), c(), (xs + a) / 2, 1.55, zc);
        xs = a + sw;
      }
      if (x1 > xs + 0.05) add(BX(x1 - xs, 0.4, dd), c(), (xs + x1) / 2, 1.55, zc);
    } else add(BX(ww, h, dd), c(), (x0 + x1) / 2, h / 2, (z0 + z1) / 2);
  }
  // verga da porta + batentes de aço
  if (door) {
    const alongX = door === 's' || door === 'n', zs = door === 's' ? d / 2 - t / 2 : door === 'n' ? -d / 2 + t / 2 : 0, xs = door === 'e' ? w / 2 - t / 2 : door === 'w' ? -w / 2 + t / 2 : 0;
    add(BX(alongX ? gap + 0.6 : t, h - 2.3, alongX ? t : gap + 0.6), c(), xs, 2.3 + (h - 2.3) / 2, zs);
    for (const sg of [-1, 1]) addR(BX(alongX ? 0.12 : t + 0.1, 2.3, alongX ? t + 0.1 : 0.12), pick(R, RUST), xs + (alongX ? sg * gap / 2 : 0), 1.15, zs + (alongX ? 0 : sg * gap / 2));
    // folha da porta de aço entreaberta
    addR(BX(alongX ? 0.08 : gap * 0.9, 2.2, alongX ? gap * 0.9 : 0.08), pick(R, RUST), xs + (alongX ? -gap / 2 - 0.1 : 0.55), 1.1, zs + (alongX ? 0.55 : -gap / 2 - 0.1), 0, alongX ? -0.9 : 0.9, 0);
  }
  // laje do teto com borda e escotilha, vergalhões nos cantos quebrados
  add(BX(w + 0.5, 0.4, d + 0.5), c(), 0, h - 0.2 + 0.0, 0);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    addR(CY(0.02, 0.02, 0.8 + R() * 0.6, 5), pick(R, RUST), sx * (w / 2 + 0.05), h + 0.35, sz * (d / 2 + 0.05), (R() - 0.5) * 0.5, 0, (R() - 0.5) * 0.5);
    addR(CY(0.02, 0.02, 0.7 + R() * 0.5, 5), pick(R, RUST), sx * (w / 2 - 0.4), h + 0.3, sz * (d / 2 - 0.4), (R() - 0.5) * 0.5, 0, (R() - 0.5) * 0.5);
  }
  addR(BX(0.9, 0.12, 0.9), pick(R, RUST), w * 0.18, h + 0.06, -d * 0.15);   // escotilha
  addR(BX(0.7, 0.05, 0.05), pick(R, RUST), w * 0.18, h + 0.16, -d * 0.15 + 0.1);
  add(BX(w + 0.4, 0.22, 0.25), c(), 0, h + 0.11, d / 2 + 0.12); add(BX(w + 0.4, 0.22, 0.25), c(), 0, h + 0.11, -d / 2 - 0.12);
  // pedaços de concreto caídos
  for (let q = 0; q < 6; q++) add(BX(0.3 + R() * 0.4, 0.2 + R() * 0.2, 0.3 + R() * 0.4), c(), (R() - 0.5) * (w + 2), 0.12, d / 2 + 0.4 + R() * 1.2, R() * 3);
  // friso de crânios esculpido sobre a seteira (frente)
  if (p.skulls) for (let x = -w / 2 + 0.55; x < w / 2 - 0.3; x += 0.78) skull(addB, x, h - 0.5, d / 2 + 0.2, 0.9, 0);
}

// ======================== SACOS DE AREIA
const BAGS = ['#9c8a63', '#8e7d58', '#a59470', '#7f6f4e', '#8a7a5a', '#5a4e38'];
def('wf-sandbags', {
  label: 'Sacos de areia (trecho)', surface: 'dirt', icon: '🧱', defaults: { L: 4, h: 3, gaps: [], seed: 1 },
  build: p => {
    const L = clamp(+p.L || 4, 0.8, 30), h = clamp(p.h | 0 || 3, 1, 4), gaps = Array.isArray(p.gaps) ? p.gaps : [], key = `wfsb|${L}|${h}|${JSON.stringify(gaps)}|${p.seed | 0}`;
    const g = grp();
    noShadow(M(g, colored(key, add => {
      const R = rng((p.seed | 0) * 97 + 5), inGap = x => gaps.some(([a, b]) => x > a && x < b);
      for (let c = 0; c < h; c++) {
        const off = c % 2 ? 0.28 : 0, y = 0.1 + c * 0.2;
        for (let x = -L / 2 + 0.28 + off; x < L / 2 - 0.1; x += 0.56) {
          if (inGap(x)) continue;
          add(BX(0.55, 0.2, 0.36), R() < 0.1 ? BAGS[5] : pick(R, BAGS), x + (R() - 0.5) * 0.03, y + (R() - 0.5) * 0.015, (R() - 0.5) * 0.04, 0, (R() - 0.5) * 0.16, (R() - 0.5) * 0.06);
          if (c === 0 && R() < 0.5) add(BX(0.5, 0.18, 0.3), pick(R, BAGS), x + 0.02, 0.09, 0.3 + (R() - 0.5) * 0.04, 0, (R() - 0.5) * 0.2, 0); // segunda fiada na base (mais larga)
        }
      }
    }), vcol(1, 0)));
    return g;
  },
  segments: (e, root) => {
    const L = clamp(+e.params?.L || 4, 0.8, 30), h = clamp((e.params?.h | 0) || 3, 1, 4), gaps = (Array.isArray(e.params?.gaps) ? e.params.gaps : []).slice().sort((a, b) => a[0] - b[0]);
    const list = [];
    let x = -L / 2;
    for (const [a, b] of gaps) { if (a > x + 0.3) list.push(rectOf(x, a, -0.2, 0.2, 0, 0.2 * h + 0.1)); x = Math.max(x, b); }
    if (L / 2 > x + 0.3) list.push(rectOf(x, L / 2, -0.2, 0.2, 0, 0.2 * h + 0.1));
    return worldSegs(e, root, list, { vision: false, light: false });
  },
}, [4, 0.7, 0, 'Sacos de areia', 'none']);

// ======================== ARAME FARPADO (concertina)
class Coil extends THREE.Curve {
  constructor(L, r, yc, turns) { super(); this.L = L; this.r = r; this.yc = yc; this.turns = turns; }
  getPoint(t, o = new THREE.Vector3()) { const a = t * this.turns * PI * 2; return o.set(-this.L / 2 + t * this.L, this.yc + Math.sin(a) * this.r, Math.cos(a) * this.r); }
}
def('wf-wire', {
  label: 'Arame farpado (concertina)', surface: 'dirt', icon: '〰️', defaults: { L: 6, c2: 1, seed: 1 },
  build: p => {
    const L = clamp(+p.L || 6, 1, 24), g = grp(), dbl = p.c2 !== 0, key = `wfwire|${L}|${p.seed | 0}|${dbl ? 1 : 0}`;
    noShadow(M(g, colored(key, add => {
      const R = rng((p.seed | 0) * 71 + 3), turns = Math.round(L / 0.38), WIRE = '#74777e';
      add(T(new THREE.TubeGeometry(new Coil(L, 0.42, 0.45, turns), turns * 5, 0.014, 3)), WIRE);
      if (dbl) add(T(new THREE.TubeGeometry(new Coil(L, 0.32, 0.95, Math.round(turns * 0.8)), Math.round(turns * 0.8) * 5, 0.014, 3)), WIRE);
      for (let x = -L / 2; x <= L / 2 + 0.01; x += 2.4) { // estacas em X (ferro cantoneira)
        for (const a of [PI / 4, -PI / 4]) add(BX(0.07, 1.4, 0.016), pick(R, RUST), x, 0.7, 0, 0, a, 0);
      }
      add(BX(L, 0.012, 0.012), WIRE, 0, 1.38, 0);   // fio de cima esticado
      for (let x = -L / 2 + 0.7; x < L / 2; x += 1.1 + R() * 0.8) add(BX(0.02, 0.1, 0.02), WIRE, x, 1.38, 0, 0, R() * 3, 0);  // farpas
    }), vcol(0.6, 0.6)));
    return g;
  },
}, [6, 1, 0, 'Arame farpado', 'none']);

// ======================== ESTRADO DE MADEIRA (duckboards)
const WOOD = ['#6b5436', '#5c4630', '#745c3c', '#4f3d2a', '#665034'];
def('wf-duckboards', {
  label: 'Estrado de madeira (trincheira)', surface: 'wood', icon: '🪵', defaults: { L: 6, w: 1.1, seed: 1 },
  build: p => {
    const L = clamp(+p.L || 6, 0.6, 30), w = clamp(+p.w || 1.1, 0.6, 3), g = grp(), key = `wfduck|${L}|${w}|${p.seed | 0}`;
    const m = M(g, colored(key, add => {
      const R = rng((p.seed | 0) * 41 + 9);
      for (const sz of [-w * 0.36, w * 0.36]) add(BX(L, 0.07, 0.09), pick(R, WOOD), 0, 0.035, sz);                       // vigas longitudinais
      for (let x = -L / 2 + 0.11; x < L / 2 - 0.05; x += 0.24) {
        if (R() < 0.04) continue;                                                                                          // tábua que falta
        add(BX(0.2, 0.045, w), pick(R, WOOD), x + (R() - 0.5) * 0.02, 0.095, (R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.06, (R() - 0.5) * 0.03);
      }
    }), vcol(0.95, 0));
    m.castShadow = false;
    return g;
  },
}, [6, 1.1, 0, 'Estrado de madeira', 'none']);

// ======================== CAVALEIRO GIGANTE
def('wf-knight', {
  label: 'Estátua de cavaleiro gigante', surface: 'stone', icon: '🗿', defaults: { h: 8.5, broken: 0, seed: 1 },
  build: p => {
    const h = clamp(+p.h || 8.5, 2, 20), g = grp();
    const G = multi(`knight|${p.broken ? 1 : 0}|${p.seed | 0}`, ['stone'], A => knightFill(p, A));
    const m = M(g, planar(G.stone, 0.5), texV('stone')); m.scale.setScalar(h / 8.5);
    return g;
  },
  segments: (e, root) => { const s = clamp(+e.params?.h || 8.5, 2, 20) / 8.5; return worldSegs(e, root, [rectOf(-1.6 * s, 1.6 * s, -1.6 * s, 1.6 * s, 0, 8.5 * s)], { vision: false, light: false }); },
}, [3.4, 3.4, 1, 'Estátua de cavaleiro gigante', 'none']);

function knightFill(p, { stone: add }) {
  const R = rng((p.seed | 0) * 13 + 5), brk = !!p.broken, c = () => pick(R, STONE);
  const blk = (w, h, d, col, x, y0, z, rx = 0, ry = 0, rz = 0) => add(BX(w, h, d), col, x, y0 + h / 2, z, rx, ry, rz);
  // plinto em degraus
  blk(3.4, 0.7, 3.4, c(), 0, 0, 0); blk(2.8, 0.5, 2.8, STONE_L, 0, 0.7, 0);
  // pés, grevas, joelhos, coxas, saiote de placas
  for (const s of [-1, 1]) {
    blk(0.7, 0.4, 1.15, c(), s * 0.55, 1.2, 0.1);
    blk(0.6, 1.7, 0.6, c(), s * 0.55, 1.6, 0); add(SP(0.38, 8, 6), STONE_L, s * 0.55, 3.35, 0.05);
    blk(0.72, 1.6, 0.72, c(), s * 0.55, 3.3, 0);
  }
  blk(1.95, 0.8, 1.3, c(), 0, 4.75, 0);
  for (const s of [-1, 0, 1]) blk(0.62, 0.9, 0.12, STONE_L, s * 0.62, 3.95, 0.66, 0.08);
  // couraça + peitoral + gorjal
  blk(1.75, 1.9, 1.1, c(), 0, 5.4, 0); blk(1.35, 1.0, 0.18, STONE_L, 0, 6.0, 0.58); blk(0.18, 1.3, 0.14, STONE_L, 0, 5.85, 0.68);
  add(CY(0.46, 0.5, 0.4, 10), STONE_L, 0, 7.5, 0);
  // elmo (quebrado: só o toco do pescoço e o elmo caído ao pé do plinto)
  const helm = (x, y, z, rx = 0, rz = 0) => {
    add(CY(0.42, 0.46, 0.75, 10), c(), x, y + 0.375, z, rx, 0, rz); add(SP(0.42, 10, 6), c(), x, y + 0.75, z, rx, 0, rz, 1, 0.55, 1);
    add(BX(0.62, 0.07, 0.12), '#0d0d10', x, y + 0.42, z + 0.4, rx, 0, rz); add(BX(0.1, 0.5, 0.9), STONE_L, x, y + 1.05, z - 0.05, rx, 0, rz);
  };
  if (!brk) helm(0, 7.7, 0); else { add(CY(0.34, 0.46, 0.5, 8), c(), 0, 7.8, 0, 0, 0, 0.2); helm(1.5, 0.95, 1.1, 0.5, 0.9); }
  // ombreiras e braços até o punho da espada (mãos em y = 5.3, z = 1.15)
  for (const s of [-1, 1]) {
    add(SP(0.62, 10, 6), STONE_L, s * 1.15, 7.0, 0, 0, 0, 0, 1, 0.78, 1);
    if (brk && s === 1) { rod(add, [s * 1.15, 6.85, 0.1], [s * 1.3, 5.95, 0.65], 0.27, c(), 7); blk(0.5, 0.35, 0.5, c(), s * 1.5, 0.95, 1.2, 0.3, 0.6, 0); continue; }
    rod(add, [s * 1.15, 6.85, 0.1], [s * 0.95, 5.95, 0.85], 0.27, c(), 7);
    add(SP(0.3, 8, 6), STONE_L, s * 0.95, 5.95, 0.85);
    rod(add, [s * 0.95, 5.95, 0.85], [s * 0.22, 5.35, 1.15], 0.23, c(), 7);
    add(SP(0.26, 8, 6), STONE_L, s * 0.22, 5.35, 1.15);
  }
  // espada de duas mãos fincada no plinto: ponta em y = 1.2, guarda, empunhadura e pomo
  const tip = 1.2, top = brk ? 3.1 : 4.7;
  blk(0.2, top - tip, 0.07, STONE_L, 0, tip, 1.15);
  if (brk) { blk(0.2, 1.2, 0.07, STONE_L, 0.9, 0.95, 1.35, 0, 0.5, 1.4); } else {
    blk(1.5, 0.16, 0.2, STONE_L, 0, 4.7, 1.15); blk(0.1, 0.1, 0.1, c(), 0, 4.86, 1.15);
    add(CY(0.06, 0.06, 0.85, 6), '#4a4d55', 0, 5.3, 1.15); add(SP(0.14, 8, 6), STONE_L, 0, 5.8, 1.15);
  }
  // capa rasgada nas costas
  blk(1.7, 3.0, 0.12, c(), 0, 3.8, -0.65, 0.08);
  blk(0.9, 1.3, 0.12, c(), brk ? 0.5 : -0.4, 2.6, -0.72, 0.1, 0, brk ? 0.2 : -0.1);
  // musgo/entulho no plinto
  for (let q = 0; q < (brk ? 7 : 3); q++) blk(0.4 + R() * 0.5, 0.3 + R() * 0.25, 0.4 + R() * 0.5, c(), (R() - 0.5) * 3.4, brk ? 0.12 : 0.0, 1.8 + R() * 0.9, R() * 3);
}

// ======================== FRISO DE CRÂNIOS
def('wf-skull-frieze', {
  label: 'Friso de crânios esculpidos', surface: 'stone', icon: '💀', defaults: { L: 4, seed: 1 },
  build: p => {
    const L = clamp(+p.L || 4, 1, 30), g = grp();
    const G = multi(`skf|${L}|${p.seed | 0}`, ['stone'], ({ stone: add }) => {
      add(BX(L, 0.5, 0.42), STONE_L, 0, 0.25, 0); add(BX(L + 0.1, 0.1, 0.5), STONE_L, 0, 0.55, 0.02);
      for (let x = -L / 2 + 0.45; x < L / 2 - 0.3; x += 0.78) skull(add, x, 0.27, 0.22, 1, 0);
    });
    M(g, planar(G.stone, 0.5), texV('stone'));
    return g;
  },
}, [4, 0.6, 0, 'Friso de crânios', 'none']);

// ======================== JANELA GÓTICA SOLTA COM VITRAL ESTILHAÇADO
def('wf-stained-glass', {
  label: 'Janela gótica com vitral estilhaçado', surface: 'stone', icon: '🪟', defaults: { kind: 'full', seed: 1 },
  build: p => {
    const g = grp(), kind = p.kind === 'cut' ? 'cut' : 'full';
    const G = multi(`wfsg|${kind}|${p.seed | 0}`, ['stone', 'glass'], ({ stone, glass }) => {
      const R = rng((p.seed | 0) * 29 + 1);
      bayWall(stone, glass, R, 0, 0, 0, 3.4, 0.8, kind);
      stone(BX(1.0, 6.6, 1.2), pick(R, STONE), 1.7, 3.3, 0.4); stone(BX(1.2, 0.5, 1.4), STONE_L, 1.7, 4.1, 0.4);   // contraforte
      for (let q = 0; q < 6; q++) stone(BX(0.3 + R() * 0.5, 0.25 + R() * 0.2, 0.3 + R() * 0.5), pick(R, STONE), (R() - 0.5) * 4, 0.12, 0.6 + R() * 1.2, R() * 3);
    });
    M(g, planar(G.stone, 0.4), texV('stone'));
    const gm = M(g, G.glass, leadMat()); gm.castShadow = false; gm.receiveShadow = false;
    return g;
  },
  segments: (e, root) => worldSegs(e, root, [rectOf(-1.7, 2.2, -0.4, 0.4, 0, 6)], { vision: true }),
}, [4.2, 1.6, 1, 'Janela gótica em ruínas', 'none']);

// ======================== COLUNA GÓTICA QUEBRADA
def('wf-column', {
  label: 'Coluna gótica quebrada', surface: 'stone', icon: '🏛️', defaults: { h: 5.5, seed: 1 },
  build: p => {
    const h = clamp(+p.h || 5.5, 1.2, 11), g = grp();
    const G = multi(`wfcol|${h}|${p.seed | 0}`, ['stone'], ({ stone: add }) => {
      const R = rng((p.seed | 0) * 17 + 2), c = () => pick(R, STONE);
      add(BX(1.3, 0.35, 1.3), c(), 0, 0.175, 0);
      add(CY(0.43, 0.46, h - 0.35, 10), c(), 0, 0.35 + (h - 0.35) / 2, 0);
      for (const [dx, dz] of [[0.52, 0], [-0.52, 0], [0, 0.52], [0, -0.52]]) add(CY(0.13, 0.14, h * 0.8, 6), STONE_L, dx, 0.35 + h * 0.4, dz);
      add(BX(0.7, 0.5, 0.6), c(), 0.1, h - 0.1, -0.05, 0.2, 0.9, 0.35);     // fratura torta
      add(CY(0.46, 0.46, 0.9, 10), c(), 2.1, 0.46, 0.8, 0, 0, PI / 2);       // tambor caído
      add(CY(0.46, 0.46, 0.7, 10), c(), 3.1, 0.46, 1.5, 0, 0.5, PI / 2);
      for (let q = 0; q < 4; q++) add(BX(0.3 + R() * 0.4, 0.25, 0.3 + R() * 0.4), c(), (R() - 0.5) * 3, 0.12, (R() - 0.5) * 3, R() * 3);
    });
    M(g, planar(G.stone, 0.4), texV('stone'));
    return g;
  },
  segments: (e, root) => worldSegs(e, root, [rectOf(-0.6, 0.6, -0.6, 0.6, 0, clamp(+e.params?.h || 5.5, 1.2, 11))], { vision: false, light: false }),
}, [1.6, 1.6, 1, 'Coluna gótica quebrada', 'none']);

// ======================== BLINDADO DESTRUÍDO
def('wf-wreck', {
  label: 'Blindado destruído', surface: 'metal', icon: '💥', defaults: { kind: 'tank', seed: 1 },
  build: p => {
    const g = grp(), kind = p.kind === 'apc' ? 'apc' : 'tank';
    const G = multi(`wreck|${kind}|${p.seed | 0}`, ['hull', 'burn'], A => wreckFill(kind, p, A));
    M(g, planar(G.hull, 0.5), texV('rusty-metal'));
    M(g, G.burn, vcol(1, 0));
    return g;
  },
  segments: (e, root) => worldSegs(e, root, [e.params?.kind === 'apc' ? rectOf(-1.4, 1.4, -2.8, 2.8, 0, 1.9) : rectOf(-1.9, 1.9, -3.3, 3.3, 0, 1.4)], { vision: false, light: false }),
}, [4, 7, 1, 'Blindado destruído', 'none']);

function wreckFill(kind, p, { hull: add, burn: addB }) {
  const R = rng((p.seed | 0) * 23 + 4), HUL = ['#8a8070', '#7a7060', '#6a6256'], c = () => pick(R, HUL);
  const blk = (w, h, d, col, x, y0, z, rx = 0, ry = 0, rz = 0, A = add) => A(BX(w, h, d), col, x, y0 + h / 2, z, rx, ry, rz);
  if (kind === 'tank') {
    const tilt = 0.05;
    blk(3.2, 0.85, 6.0, c(), 0, 0.55, 0, 0, 0, tilt);                  // casco inferior
    blk(3.0, 0.5, 2.0, c(), 0, 1.35, 1.9, -0.28, 0, tilt);              // glacis frontal inclinado
    blk(3.2, 0.5, 3.6, c(), 0, 1.38, -1.2, 0, 0, tilt);                 // convés do motor
    blk(2.6, 0.35, 1.5, '#2a2622', 0, 1.7, -2.3, 0, 0, tilt, addB);     // grade do motor queimada
    add(CY(1.15, 1.2, 0.3, 14), c(), 0, 1.78, 0.5, 0, 0, tilt);        // anel da torre (sem a torre)
    add(CY(0.95, 0.95, 0.05, 14), '#161412', 0, 1.95, 0.5, 0, 0, tilt, 1, 1, 1);   // cavidade queimada
    for (const s of [-1, 1]) {                                          // esteiras e rodas
      blk(0.78, 1.0, 6.6, '#4a4034', s * 1.75, 0.0, 0, 0, 0, tilt);
      for (let i = 0; i < 6; i++) add(CY(0.38, 0.38, 0.7, 12), '#2e2a24', s * 1.75, 0.4, -2.5 + i * 1.0, 0, 0, PI / 2);
      add(CY(0.42, 0.42, 0.72, 12), '#3a352c', s * 1.75, 0.72, 3.1, 0, 0, PI / 2);
    }
    blk(0.2, 0.7, 2.4, '#2a2622', -1.85, 0.0, 1.0, 0, 0, 0, addB);      // trecho de esteira arrancado (vazio): remendo queimado
    blk(0.5, 0.06, 1.1, '#4a4034', -2.6, 0.05, 2.9, 0, 0.5, 0.05);      // elos de esteira soltos no chão
    // torre arrancada, caída ao lado, com o canhão torto
    blk(2.2, 0.95, 2.5, c(), 3.9, 0.15, 1.2, 0.35, 0.6, 0.2);
    rod(add, [3.2, 0.9, 2.0], [2.4, 0.6, 5.4], 0.14, '#3a352c', 8);
    add(CY(0.2, 0.2, 0.35, 8), '#2a2622', 2.4, 0.6, 5.5, 1.4, 0, 0.1);
    // manchas de queimado e ferrugem
    for (let i = 0; i < 9; i++) blk(0.5 + R() * 0.9, 0.03, 0.5 + R() * 1.1, R() < 0.5 ? '#161412' : '#6a3a1c', (R() - 0.5) * 2.6, 1.52 + R() * 0.2, (R() - 0.5) * 5, 0, R() * 3, tilt, addB);
    for (let i = 0; i < 5; i++) blk(0.3 + R() * 0.5, 0.25, 0.3 + R() * 0.5, '#4a4034', (R() - 0.5) * 4.5, 0.12, (R() - 0.5) * 8.5, 0, R() * 3, 0.2, add); // sucata
  } else { // transporte de tropas sobre rodas, com a porta traseira aberta
    const tilt = -0.04;
    blk(2.5, 1.2, 5.2, c(), 0, 0.55, 0, 0, 0, tilt);
    blk(2.4, 0.5, 1.7, c(), 0, 1.0, 2.5, -0.3, 0, tilt);
    blk(2.2, 0.55, 2.8, c(), 0, 1.7, -0.6, 0, 0, tilt);
    blk(0.95, 0.5, 0.06, '#161412', 0.4, 1.85, 0.88, 0, 0, 0, addB);   // vigia estilhaçada
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
      const flat = i === 1 && s === 1; add(CY(flat ? 0.4 : 0.56, flat ? 0.4 : 0.56, 0.5, 14), '#2a2622', s * 1.3, flat ? 0.4 : 0.56, -1.8 + i * 1.8, 0, 0, PI / 2);
    }
    blk(2.3, 1.15, 0.1, c(), 1.9, 0.55, -2.8, 0, 1.1, 0);               // porta traseira aberta
    rod(add, [0.2, 2.2, 0.4], [-1.9, 2.7, 1.7], 0.07, '#3a352c', 6);    // metralhadora torta
    for (let i = 0; i < 8; i++) blk(0.5 + R() * 0.8, 0.03, 0.5 + R() * 1.0, R() < 0.5 ? '#161412' : '#6a3a1c', (R() - 0.5) * 2.2, 1.55 + R() * 0.3, (R() - 0.5) * 4.6, 0, R() * 3, tilt, addB);
  }
}

// ======================== HOLOFOTE INDUSTRIAL
def('wf-floodlight', {
  label: 'Holofote industrial', surface: 'metal', icon: '🔦', defaults: { seed: 1, beam: 1 },
  build: p => {
    const g = grp();
    const G = multi('flood', ['frame', 'lamp'], ({ frame: add, lamp }) => {
      const IRON = '#3a3d44';
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) rod(add, [sx * 0.6, 0, sz * 0.6], [sx * 0.28, 6.3, sz * 0.28], 0.05, IRON, 5);
      for (let y = 1.2; y < 6.3; y += 1.3) {
        const k = 0.6 - (0.32 * y) / 6.3;
        for (const [a, b] of [[[-k, y, -k], [k, y + 0.7, -k]], [[k, y, -k], [k, y + 0.7, k]], [[k, y, k], [-k, y + 0.7, k]], [[-k, y, k], [-k, y + 0.7, -k]]]) rod(add, a, b, 0.025, IRON, 4);
      }
      add(BX(1.0, 0.1, 1.0), IRON, 0, 6.35, 0); add(BX(1.9, 1.1, 0.16), '#2a2c32', 0, 7.0, 0.32); // moldura dos refletores
      add(BX(0.08, 0.5, 0.08), IRON, 0.6, 6.5, 0.1); add(BX(0.08, 0.5, 0.08), IRON, -0.6, 6.5, 0.1);
      for (const x of [-0.62, 0, 0.62]) for (const y of [6.75, 7.25]) lamp(BX(0.55, 0.4, 0.05), '#dfe9ff', x, y, 0.42);
    });
    M(g, G.frame, vcol(0.6, 0.7));
    const lm = M(g, G.lamp, hdrMat(4.5)); lm.castShadow = false; lm.receiveShadow = false;
    if (p.beam !== 0) {
      // cone de luz: vértices brilhantes na ponta e pretos na base (aditivo → desaparece); inclinado 28° para baixo
      const beam = geo('wfbeam', () => {
        const c = new THREE.ConeGeometry(3.4, 13, 20, 1, true); c.translate(0, -6.5, 0);
        const pos = c.attributes.position, col = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) { const f = clamp(-pos.getY(i) / 13, 0, 1), v = 0.065 * Math.pow(1 - f, 2.2); col[i * 3] = v * 0.85; col[i * 3 + 1] = v * 0.92; col[i * 3 + 2] = v; }
        c.setAttribute('color', new THREE.BufferAttribute(col, 3));
        return c;
      });
      const bm = M(g, beam, mat('wfbeam', () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })), 0, 7.0, 0.5, -(PI / 2 - 0.49), 0, 0);
      bm.castShadow = false; bm.receiveShadow = false; bm.raycast = () => { };
    }
    return g;
  },
  segments: (e, root) => worldSegs(e, root, [rectOf(-0.4, 0.4, -0.4, 0.4, 0, 6.5)], { vision: false, light: false }),
}, [1.4, 1.4, 1, 'Holofote industrial', 'none']);

// ======================== PASSARELA METÁLICA ENFERRUJADA
const WK = p => ({ w: clamp(+p.w || 1.8, 1.4, 3), D: clamp(+p.D || 9, 4, 30), h: clamp(+p.h || 3, 2, 6) });
def('wf-walkway', {
  label: 'Passarela metálica enferrujada', surface: 'metal', icon: '🌉', defaults: { w: 1.8, D: 9, h: 3 },
  build: p => {
    const { w, D, h } = WK(p), g = grp();
    const G = multi(`wk|${w}|${D}|${h}`, ['m'], ({ m: add }) => {
      const R = rng(D * 13 + 7), r = () => pick(R, RUST), DK = '#4a4036';
      add(BX(w, 0.08, D), DK, 0, h - 0.04, 0);                                         // tabuleiro
      for (let z = -D / 2 + 0.2; z < D / 2; z += 0.4) add(BX(w, 0.05, 0.05), r(), 0, h + 0.025, z);   // barras de grade
      for (const s of [-1, 1]) {
        add(BX(0.14, 0.3, D), r(), s * w / 2, h - 0.2, 0);                             // longarinas
        add(BX(0.05, 0.05, D), r(), s * (w / 2 - 0.03), h + 1.0, 0);                   // corrimão
        add(BX(0.04, 0.04, D), r(), s * (w / 2 - 0.03), h + 0.55, 0);
        for (let z = -D / 2 + 0.1; z <= D / 2 + 0.01; z += 1.5) add(BX(0.05, 1.0, 0.05), r(), s * (w / 2 - 0.03), h + 0.5, z);
      }
      for (const z of [-D / 2 + 0.3, D / 2 - 0.3]) for (const s of [-1, 1]) {            // pernas e contraventamento nas pontas
        add(BX(0.16, h - 0.1, 0.16), r(), s * (w / 2 - 0.1), (h - 0.1) / 2, z);
        rod(add, [s * (w / 2 - 0.1), 0.1, z], [-s * (w / 2 - 0.1), h - 0.3, z], 0.03, r(), 4);
      }
      for (let z = -D / 2 + 1.0; z < D / 2; z += 1.2) add(BX(w, 0.1, 0.1), r(), 0, h - 0.33, z);       // transversinas
    });
    M(g, planar(G.m, 0.5), texV('rusty-metal'));
    return g;
  },
  segments: (e, root) => {
    const { w, D, h } = WK(e.params || {});
    return worldSegs(e, root, [rectOf(w / 2 - 0.05, w / 2, -D / 2, D / 2, h, h + 1.05), rectOf(-w / 2, -w / 2 + 0.05, -D / 2, D / 2, h, h + 1.05)], { vision: false, light: false });
  },
}, [2, 9, 0, 'Passarela metálica', 'none']);

// ======================== MANCHA DE QUEIMADO
def('wf-scorch', {
  label: 'Mancha de queimado', surface: 'dirt', icon: '⚫', defaults: { r: 3.4 },
  build: p => {
    const r = clamp(+p.r || 3.4, 0.6, 12), g = grp();
    // anel de queimado: centro transparente (a cratera rebaixada aparece), borda escura que some para fora
    const tex = ctex('wf-scorch2', 128, 128, (c, w, h) => {
      const gr = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(8,7,6,0)'); gr.addColorStop(0.55, 'rgba(8,7,6,0)'); gr.addColorStop(0.64, 'rgba(8,7,6,0.82)'); gr.addColorStop(0.8, 'rgba(18,14,10,0.5)'); gr.addColorStop(1, 'rgba(26,20,14,0)');
      c.fillStyle = gr; c.fillRect(0, 0, w, h);
      c.strokeStyle = 'rgba(8,6,5,0.5)'; c.lineWidth = 2;
      for (let i = 0; i < 18; i++) { const a = i / 18 * PI * 2, r0 = 0.6 + (i % 3) * 0.04, r1 = 0.82 + (i % 4) * 0.05; c.beginPath(); c.moveTo(w / 2 + Math.cos(a) * w * r0 / 2, h / 2 + Math.sin(a) * h * r0 / 2); c.lineTo(w / 2 + Math.cos(a + 0.04) * w * r1 / 2, h / 2 + Math.sin(a + 0.04) * h * r1 / 2); c.stroke(); }
    });
    const m = M(g, geo('p' + 1, () => new THREE.PlaneGeometry(1, 1)), mat('wfscorch', () => new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })), 0, 0.03, 0, -PI / 2, 0, 0, r * 2, r * 2, 1);
    m.castShadow = false; m.raycast = () => { };   // decalque: não vira chão (o token desce até o fundo da cratera)
    return g;
  },
}, [4, 4, 0, 'Mancha de queimado', 'none']);

export const WF_FOOT = FOOT;
export const WF_DEFS = DEFS;
/** Geometrias (sem material) de cada peça, para testes em Node: id → params → { nome: BufferGeometry }. */
export const WF_GEOS = {
  'wf-basilica': basilicaGeos,
  'wf-bunker': p => multi(`bunk|${p.w}|${p.d}|${p.h}|${p.door}|${p.slits}|${p.skulls}|${p.seed}`, ['conc', 'rust', 'bone'], A => bunkerFill(p, A)),
  'wf-knight': p => multi(`knight|${p.broken ? 1 : 0}|${p.seed | 0}`, ['stone'], A => knightFill(p, A)),
  'wf-wreck': p => { const kind = p.kind === 'apc' ? 'apc' : 'tank'; return multi(`wreck|${kind}|${p.seed | 0}`, ['hull', 'burn'], A => wreckFill(kind, p, A)); },
};
let done = false;
/** Registra as peças e as pegadas (idempotente). */
export function registerWarGothic() {
  if (done) return;
  done = true;
  for (const [id, d] of Object.entries(DEFS)) registerPrimitive('pack:' + id, d);
  registerFootprints(FOOT);
}
registerWarGothic();
