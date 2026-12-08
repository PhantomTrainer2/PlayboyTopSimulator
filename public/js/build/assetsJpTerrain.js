// V8 (J-A, A3b) — terreno e pedra do Japão feudal: base de pedra inclinada (ishigaki) de pedras lapidadas em fiadas, castelo sobre ishigaki
// com telhados curvos (sem caixas empilhadas), margem de pedra do fosso/lago, colina orgânica (para mapas salvos com pack:hill-jp)
// e pedras musgosas. Peças fundidas por material: cada objeto tem 2–3 malhas (pedra, madeira/reboco, telha).
// Registra: pack:ishigaki, pack:moat-bank, pack:moss-rock. assetsAsia.js redireciona pack:castle-jp e pack:hill-jp para buildCastle/buildHill.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { registerPrimitive } from '../engine/primitives.js';
import { rectEdge, riverSamples } from '../engine/water.js';
import { PI, geo, vcol, M, grp, colored, rng } from './kit3d.js';
import { Buf, roofFacets, roofHeight, hipPath, kawaraMat, snowMat, PROF, smoothNoise, VERM_LACQUER } from './assetsPagoda.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const _c = new THREE.Color();
/** Cor sRGB '#rrggbb' → [r,g,b] linear (cor de vértice). */
export const lin = hex => { _c.set(hex); return [_c.r, _c.g, _c.b]; };
const mulC = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const mixC = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const STONE_L = lin('#9a968c'), MOSS_L = lin('#4f6a36'), DARK_L = lin('#35322e'), SNOW_L = lin('#f1f5fa');

// ------------------------------------------------------------------ pedra lapidada
/** Uma pedra: quadrilátero ABCD (sentido qualquer) um pouco encolhido, centro estufado na direção n (travesseiro). */
function stonePatch(buf, A, B, C, D, n, bulge, col) {
  const mx = (A[0] + B[0] + C[0] + D[0]) / 4, my = (A[1] + B[1] + C[1] + D[1]) / 4, mz = (A[2] + B[2] + C[2] + D[2]) / 4, f = 0.07;
  const V = P => buf.v(P[0] + (mx - P[0]) * f, P[1] + (my - P[1]) * f, P[2] + (mz - P[2]) * f, 0, 0, col);
  const a = V(A), b = V(B), c = V(C), d = V(D);
  const m = buf.v(mx + n[0] * bulge, my + n[1] * bulge, mz + n[2] * bulge, 0, 0, mulC(col, 1.08));
  buf.tri(a, b, m, n); buf.tri(b, c, m, n); buf.tri(c, d, m, n); buf.tri(d, a, m, n);
}
const stoneColor = (r, base = STONE_L) => mulC(mixC(base, [base[0] * 1.06, base[1] * 1.0, base[2] * 0.9], r()), 0.78 + r() * 0.42);

/**
 * Base de pedra inclinada (ishigaki): 4 paredes de perfil curvo (vertical no topo, abrindo para baixo), pedras em fiadas de ~0,34 m
 * com juntas escalonadas, musgo na base e em pedras avulsas. hx/hz = meias medidas do TOPO, D = abertura horizontal (batter), Y = altura.
 */
export function ishigakiBuf(buf, { hx, hz, D, Y, seed = 1 }) {
  const r = rng(seed * 977 + 13);
  const rows = Math.max(4, Math.round(Y / 0.34)), rh = Y / rows;
  const off = y => D * Math.pow(Math.max(0, (Y - y) / Y), 1.8);
  const OU = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  for (let k = 0; k < 4; k++) {
    const ou = OU[k], tn = [ou[1], -ou[0]], lenTop = k % 2 === 0 ? hx : hz, depTop = k % 2 === 0 ? hz : hx;
    const P = (u, y) => { const ex = lenTop + off(y), eo = depTop + off(y), s = u * ex; return [ou[0] * eo + tn[0] * s, y, ou[1] * eo + tn[1] * s]; };
    const N = y => { const e = 0.02, dO = (off(y + e) - off(y - e)) / (2 * e), l = Math.hypot(1, dO); return [ou[0] / l, -dO / l, ou[1] / l]; };
    for (let ri = 0; ri < rows; ri++) {
      const y0 = ri * rh, y1 = y0 + rh, ym = (y0 + y1) / 2, nn = N(ym), len = 2 * (lenTop + off(ym));
      // fundo escuro (as juntas)
      const bk = (u, y) => { const p = P(u, y); return [p[0] - nn[0] * 0.04, p[1] - nn[1] * 0.04, p[2] - nn[2] * 0.04]; };
      const q0 = bk(-1, y0), q1 = bk(1, y0), q2 = bk(1, y1), q3 = bk(-1, y1);
      buf.quad(buf.v(...q0, 0, 0, DARK_L), buf.v(...q1, 0, 0, DARK_L), buf.v(...q2, 0, 0, DARK_L), buf.v(...q3, 0, 0, DARK_L), nn);
      // pedras da fiada: larguras sorteadas, ajustadas para fechar o comprimento; fiadas ímpares começam com meia pedra
      const ws = []; let acc = 0, first = ri % 2 ? 0.5 : 1;
      while (acc < len - 0.3) { const w = (0.55 + r() * 0.5) * (ws.length ? 1 : first); ws.push(w); acc += w; }
      const sc = len / acc; let u0 = -1;
      for (const w of ws) {
        const u1 = Math.min(1, u0 + 2 * w * sc / len);
        let col = stoneColor(r);
        const moss = ri < 2 ? (1 - ri / 2) * 0.4 * r() : (r() < 0.07 ? 0.35 + r() * 0.3 : 0);
        if (moss > 0) col = mixC(col, MOSS_L, moss);
        stonePatch(buf, P(u0, y0), P(u1, y0), P(u1, y1), P(u0, y1), nn, 0.06 + r() * 0.05, col);
        u0 = u1;
        if (u0 >= 1) break;
      }
    }
  }
  return buf;
}

// ------------------------------------------------------------------ castelo
const PLASTER_C = '#efe9dc', NAMAKO = '#1f1d1c', DARKW = '#3a2416', GOLD = '#d4a93c';

/** Cumeeira, quinas e ornamentos de um telhado retangular em (cx, cz) — barras escuras (munagawara). */
function roofTrim(k, o, cx = 0, cz = 0, { ridgeEnds = null } = {}) {
  const rod = '#26282c';
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pts = hipPath(o, sx, sz, 6);
    for (let q = 1; q < pts.length; q++) k.rod([cx + pts[q - 1][0], pts[q - 1][1] + 0.05, cz + pts[q - 1][2]], [cx + pts[q][0], pts[q][1] + 0.05, cz + pts[q][2]], 0.065, rod, 5);
    k.cone(0.09, 0.24, rod, cx + pts[0][0], pts[0][1] + 0.02, cz + pts[0][2], 6);
  }
  const rl = o.a - o.b, yr = roofHeight(o)(0, 0);
  if (rl > 0.05) {
    k.rod([cx - rl, yr + 0.07, cz], [cx + rl, yr + 0.07, cz], 0.085, rod, 6);
    if (ridgeEnds) for (const s of [-1, 1]) { // shachihoko: peixe dourado de cauda para cima em cada ponta da cumeeira
      k.cyl(0.08, 0.13, 0.3, GOLD, cx + s * rl, yr + 0.1, cz, 8);
      k.lathe([[0, 0], [0.12, 0.05], [0.14, 0.2], [0.08, 0.42], [0.03, 0.62], [0, 0.7]], GOLD, cx + s * rl, yr + 0.38, cz, 8);
      k.sph(0.1, GOLD, cx + s * rl, yr + 1.1, cz + 0.0, 1, 1.3, 0.8, 6, 5);
    }
  }
}
const WIN_T = 0.62;
/** Janelas de treliça escura nas faces de um andar (face +z/−z: ao longo de x; +x/−x: ao longo de z). */
function windows(k, hx, hz, y0, n) {
  for (let ph = 0; ph < 4; ph++) {
    const along = ph % 2 === 0 ? hx : hz, depth = ph % 2 === 0 ? hz : hx, cnt = ph % 2 === 0 ? n : Math.max(1, n - 1), phi = ph * PI / 2;
    for (let q = 0; q < cnt; q++) {
      const lx = (q - (cnt - 1) / 2) * (2 * along / (cnt + 0.35)), lz = depth + 0.02;
      k.box(0.64, 0.74, 0.06, '#f3efe6', lx * Math.cos(phi) + lz * Math.sin(phi), y0, -lx * Math.sin(phi) + lz * Math.cos(phi), phi);
      k.box(0.5, 0.6, 0.08, '#2a1d14', lx * Math.cos(phi) + (lz + 0.015) * Math.sin(phi), y0 + 0.07, -lx * Math.sin(phi) + (lz + 0.015) * Math.cos(phi), phi);
      k.box(0.03, 0.6, 0.095, '#8a6a4a', lx * Math.cos(phi) + (lz + 0.02) * Math.sin(phi), y0 + 0.07, -lx * Math.sin(phi) + (lz + 0.02) * Math.cos(phi), phi);
    }
  }
}

/** Dimensões do castelo para a largura w do pátio: S = meia largura do topo, Y = altura da base, D = abertura do talude. */
export function castleDims(w) { const S = w * 0.43; return { S, D: w * 0.2, Y: clamp(2.8 + 0.06 * w, 3, 4.2) }; }

function castleFill(w, snow) {
  const { S, Y } = castleDims(w), white = snow ? '#f1f5fa' : null;
  return (add, k) => {
    // pátio no topo da base (cascalho) e muro de reboco com cobertura de telha e seteiras
    k.box(2 * S + 0.2, 0.14, 2 * S + 0.2, white || '#6e675a', 0, Y - 0.14, 0);
    const wz = S - 0.25, wh = 1.15;
    const wallSeg = (x0, x1, z0, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      k.box(0.34, wh, L, PLASTER_C, cx, Y, cz, ang);
      k.box(0.58, 0.16, L + 0.12, '#2c2f33', cx, Y + wh, cz, ang);
      if (white) k.box(0.5, 0.1, L, white, cx, Y + wh + 0.16, cz, ang);
      const nh = Math.max(1, Math.floor(L / 1.5));
      for (let q = 0; q < nh; q++) { const t = (q + 0.5) / nh - 0.5; k.box(0.2, 0.2, 0.06, '#1b1a19', cx + Math.sin(ang) * L * t + Math.cos(ang) * 0.19, Y + 0.55, cz + Math.cos(ang) * L * t - Math.sin(ang) * 0.19, ang + PI / 2); k.box(0.2, 0.2, 0.06, '#1b1a19', cx + Math.sin(ang) * L * t - Math.cos(ang) * 0.19, Y + 0.55, cz + Math.cos(ang) * L * t + Math.sin(ang) * 0.19, ang + PI / 2); }
    };
    wallSeg(-wz, wz, -wz, -wz); wallSeg(wz, wz, -wz, wz); wallSeg(-wz, -wz, -wz, wz);
    wallSeg(-wz, -1.75, wz, wz); wallSeg(1.75, wz, wz, wz); // frente: aberta no portão
    // portão (yagura-mon): corpo de reboco, vão escuro com batentes, pilares e cumeeira (o telhado vem na malha de telha)
    const gz = S - 0.75;
    k.box(3.5, 0.9, 1.5, NAMAKO, 0, Y, gz); k.box(3.46, 1.5, 1.46, PLASTER_C, 0, Y + 0.9, gz);
    k.box(1.5, 1.9, 1.6, '#120e0b', 0, Y, gz + 0.02); k.box(1.74, 0.16, 1.7, DARKW, 0, Y + 1.9, gz + 0.02);
    for (const s of [-1, 1]) k.box(0.2, 2.0, 1.7, DARKW, s * 0.86, Y, gz + 0.02);
    k.box(3.7, 0.12, 1.7, DARKW, 0, Y + 2.3, gz);
    // torres de canto (sumi-yagura): 2 andares pequenos
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const cx = sx * (S - 1.2), cz = sz * (S - 1.2);
      k.box(2.0, 0.7, 2.0, NAMAKO, cx, Y, cz); k.box(1.96, 1.25, 1.96, PLASTER_C, cx, Y + 0.7, cz);
      k.box(1.6, 1.25, 1.6, PLASTER_C, cx, Y + 1.95, cz); k.box(2.04, 0.1, 2.04, DARKW, cx, Y + 1.9, cz);
      k.box(0.4, 0.45, 0.05, '#2a1d14', cx, Y + 2.5, cz + sz * 0.83); k.box(0.4, 0.45, 0.05, '#2a1d14', cx + sx * 0.83, Y + 2.5, cz, PI / 2);
    }
    // torre de menagem (tenshu): 3 andares recuando, faixa preta (namako) na base, janelas, varanda no último
    const ST = keepStories(Y);
    ST.forEach((s, i) => {
      k.box(2 * s.hx + 0.08, 0.8, 2 * s.hz + 0.08, NAMAKO, 0, s.yb, 0);
      k.box(2 * s.hx, s.h - 0.8, 2 * s.hz, PLASTER_C, 0, s.yb + 0.8, 0);
      k.box(2 * s.hx + 0.14, 0.1, 2 * s.hz + 0.14, DARKW, 0, s.yb + s.h - 0.1, 0);
      windows(k, s.hx, s.hz, s.yb + 1.0, 3);
      roofTrim(k, s.roof, 0, 0, i === ST.length - 1 ? { ridgeEnds: true } : {});
      if (i === ST.length - 1) { // varanda com guarda-corpo vermelho
        const bx = s.hx + 0.35, bz = s.hz + 0.35;
        k.box(2 * bx, 0.1, 2 * bz, '#8c6140', 0, s.yb - 0.1, 0, 0, 0, 0, [3]);
        for (const sgn of [-1, 1]) { k.box(2 * bx, 0.07, 0.07, VERM_LACQUER, 0, s.yb + 0.65, sgn * bz); k.box(0.07, 0.07, 2 * bz, VERM_LACQUER, sgn * bx, s.yb + 0.65, 0);
          for (let q = 0; q <= 8; q++) { const t = -1 + q / 4; k.box(0.05, 0.62, 0.05, VERM_LACQUER, t * bx, s.yb, sgn * bz, 0, 0, 0, [3]); k.box(0.05, 0.62, 0.05, VERM_LACQUER, sgn * bx, s.yb, t * bz, 0, 0, 0, [3]); } }
      }
    });
    // telhados de portão e torres de canto: cumeeiras e quinas
    const gate = gateRoof(Y, S);
    roofTrim(k, gate.o, 0, gate.cz);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) roofTrim(k, cornerRoof(Y).o, sx * (S - 1.2), sz * (S - 1.2));
    // escadaria de pedra do portão até o chão (degraus maciços) com muretas inclinadas dos dois lados
    const N = Math.round(Y / 0.2), tw = 0.34;
    for (let n = 0; n < N; n++) k.box(2.4, Y - (n + 1) * 0.2 > 0.0 ? Y - (n + 1) * 0.2 : 0.05, tw, n % 2 ? '#a9a59a' : '#9a968c', 0, 0, S + n * tw + tw / 2);
    if (white) for (let n = 0; n < N; n++) k.box(2.2, 0.05, tw - 0.03, white, 0, Math.max(0.05, Y - (n + 1) * 0.2), S + n * tw + tw / 2);
    const th = Math.atan2(0.2, tw), run = N * tw, slopeL = Math.hypot(run, Y);
    for (const sx of [-1, 1]) k.box(0.34, 0.5, slopeL, '#a29e94', sx * 1.37, Y / 2 + 0.05 - 0.25 + 0.2, S + run / 2, 0, th, 0);
  };
}
function keepStories(Y) {
  const defs = [{ hx: 2.0, hz: 1.55, h: 2.3 }, { hx: 1.65, hz: 1.25, h: 1.95 }, { hx: 1.3, hz: 0.95, h: 1.75 }];
  let yb = Y; const out = [];
  for (const s of defs) {
    const ye = yb + s.h + 0.25, roof = { a: s.hx + 0.85, b: s.hz + 0.85, H: 0.82, y0: ye, ...PROF, up: 0.3 };
    out.push({ ...s, yb, ye, roof });
    yb = ye + 0.25;
  }
  return out;
}
const gateRoof = (Y, S) => ({ cz: S - 0.75, o: { a: 2.35, b: 1.35, H: 0.8, y0: Y + 2.42, ...PROF, up: 0.3 } });
const cornerRoof = Y => ({ o: { a: 1.4, b: 1.4, H: 0.75, y0: Y + 3.28, ...PROF, up: 0.3 } });

/** Castelo sobre ishigaki. p: { w (largura do pátio, 6–16), seed, snow }. */
export function buildCastle(p = {}) {
  const g = grp();
  const w = clamp(Math.round((+p.w || 10) * 2) / 2, 6, 16), snow = !!p.snow, seed = (p.seed | 0) % 9, key = `${w}|${snow ? 1 : 0}|${seed}`;
  const { S, D, Y } = castleDims(w);
  const stone = geo('cjstone' + key, () => {
    const B = new Buf();
    ishigakiBuf(B, { hx: S, hz: S, D, Y, seed: seed + 3 });
    return B.geometry();
  });
  M(g, stone, vcol(0.92, 0));
  const body = colored('castle' + key, castleFill(w, snow));
  M(g, body, vcol(0.82, 0));
  const roofSpecs = () => {
    const list = keepStories(Y).map(s => ({ o: s.roof, cx: 0, cz: 0, bw: [s.hx, s.hz], yb: s.yb + s.h }));
    const gr = gateRoof(Y, S); list.push({ o: gr.o, cx: 0, cz: gr.cz, bw: [1.75, 0.75], yb: Y + 2.4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) list.push({ o: cornerRoof(Y).o, cx: sx * (S - 1.2), cz: sz * (S - 1.2), bw: [0.8, 0.8], yb: Y + 3.2 });
    return list;
  };
  const roofs = geo('cjroof' + key, () => {
    const B = new Buf();
    for (const r of roofSpecs()) roofFacets(B, { ...r.o, cx: r.cx, cz: r.cz, segLat: 0.5 });
    return B.geometry();
  });
  M(g, roofs, kawaraMat());
  const trim = geo('cjtrim' + key, () => {
    const T = new Buf();
    for (const r of roofSpecs()) roofFacets(T, { ...r.o, cx: r.cx, cz: r.cz, segLat: 0.5, skirtOnly: true, skirt: { h: 0.16, colorA: [0.17, 0.12, 0.09], colorB: [0.26, 0.19, 0.13] }, soffit: { ia: r.bw[0] + 0.05, ib: r.bw[1] + 0.05, yIn: r.yb + 0.02, colorA: [0.2, 0.14, 0.1], colorB: [0.31, 0.22, 0.15] } });
    return T.geometry();
  });
  M(g, trim, vcol(0.8, 0));
  if (snow) {
    const caps = geo('cjsnow' + key, () => {
      const B = new Buf();
      for (const r of roofSpecs()) roofFacets(B, { ...r.o, cx: r.cx, cz: r.cz, segLat: 0.55, lift: (x, z, t) => 0.07 + 0.07 * smoothNoise((x + r.cx) * 1.7 + 3, (z + r.cz) * 1.7) + 0.05 * (1 - t), skirt: { h: 0.12, colorA: [1, 1, 1], colorB: [1, 1, 1] } });
      return B.geometry();
    });
    M(g, caps, snowMat()).castShadow = false;
  }
  return g;
}

// ------------------------------------------------------------------ margem de pedra (fosso e lago)
/** Reamostra uma poligonal fechada em passos de ~step. */
function resampleClosed(poly, step) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / step));
    for (let q = 0; q < n; q++) out.push([a[0] + (b[0] - a[0]) * q / n, a[1] + (b[1] - a[1]) * q / n]);
  }
  return out;
}
/** Contorno (fechado) da água: caminho ('path': eixo ± meia largura + tampas redondas) ou lago orgânico ('pond': rectEdge). */
export function waterOutline(p) {
  if (p.kind === 'path') {
    const rs = riverSamples(p.pts), hw = p.hw, pts = rs.pts, L = [], R = [];
    for (const q of pts) { L.push([q.x - q.tz * hw, q.z + q.tx * hw]); R.push([q.x + q.tz * hw, q.z - q.tx * hw]); }
    const endCap = (q, dirSign) => { // semicírculo do lado L para o lado R passando pela frente (dirSign = +1 no fim do caminho)
      const out = [], bx = q.tx * dirSign, bz = q.tz * dirSign, lx = -q.tz * dirSign, lz = q.tx * dirSign;
      for (let k = 1; k < 7; k++) { const a = PI * k / 7; out.push([q.x + lx * hw * Math.cos(a) + bx * hw * Math.sin(a), q.z + lz * hw * Math.cos(a) + bz * hw * Math.sin(a)]); }
      return out;
    };
    const first = pts[0], last = pts[pts.length - 1];
    // L (esquerda do sentido do caminho) vai do início ao fim; tampa do fim; R do fim ao início; tampa do início
    return [...L, ...endCap(last, 1), ...R.slice().reverse(), ...endCap(first, -1)];
  }
  const e = { size: p.size, round: p.round !== false, coast: p.coast ?? 0.45 }, out = [], maxR = Math.max(p.size[0], p.size[1]) / 2 + 1;
  for (let k = 0; k < 56; k++) {
    const a = k / 56 * PI * 2, c = Math.cos(a), s = Math.sin(a);
    let lo = 0, hi = maxR;
    for (let it = 0; it < 18; it++) { const m = (lo + hi) / 2; if (rectEdge(e, c * m, s * m) > 0) lo = m; else hi = m; }
    out.push([(p.cx || 0) + c * lo, (p.cz || 0) + s * lo]);
  }
  return out;
}
const signedArea = poly => { let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

/** Muro baixo de pedra (3 fiadas) com cobertura e talude de terra, ao longo do contorno da água. Água em y = wy. */
export function bankBuf(buf, poly, { wy = 0.05, h = 0.42, seed = 1, snow = false, notch = null } = {}) {
  const r = rng(seed * 311 + 7), sgn = signedArea(poly) >= 0 ? 1 : -1;
  const P = resampleClosed(poly, 0.62), n = P.length, rows = 3, rh = (h + 0.3) / rows, y0 = wy - 0.3;
  const OUT = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [sgn * dz / l, sgn * -dx / l]; };
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n], o = OUT(a, b), nn = [o[0], 0, o[1]];
    if (notch && Math.abs((a[1] + b[1]) / 2 - notch.z) < notch.w) continue; // passagem (a ponte atravessa a margem)
    for (let ri = 0; ri < rows; ri++) {
      const ya = y0 + ri * rh, yb = ya + rh, m = ri === 0 ? 0.35 : r() < 0.1 ? 0.3 : 0;
      let col = stoneColor(r); if (m) col = mixC(col, MOSS_L, m);
      const sh = (ri + i) % 2 ? 0.0 : 0.04;
      stonePatch(buf, [a[0], ya, a[1]], [b[0], ya, b[1]], [b[0], yb, b[1]], [a[0], yb, a[1]], nn, 0.045 + r() * 0.03 + sh, col);
    }
    const top = y0 + rows * rh;
    const cc = snow ? SNOW_L : stoneColor(r, lin('#8a867c'));
    const c0 = buf.v(a[0] + o[0] * 0.4, top, a[1] + o[1] * 0.4, 0, 0, cc), c1 = buf.v(b[0] + o[0] * 0.4, top, b[1] + o[1] * 0.4, 0, 0, cc);
    buf.quad(buf.v(a[0], top, a[1], 0, 0, cc), buf.v(b[0], top, b[1], 0, 0, cc), c1, c0, [0, 1, 0]);
    const e0 = buf.v(a[0] + o[0] * 0.95, 0.0, a[1] + o[1] * 0.95, 0, 0, snow ? SNOW_L : lin('#4b4637')), e1 = buf.v(b[0] + o[0] * 0.95, 0.0, b[1] + o[1] * 0.95, 0, 0, snow ? SNOW_L : lin('#4b4637'));
    const f0 = buf.v(a[0] + o[0] * 0.4, top, a[1] + o[1] * 0.4, 0, 0, cc), f1 = buf.v(b[0] + o[0] * 0.4, top, b[1] + o[1] * 0.4, 0, 0, cc);
    buf.quad(f0, f1, e1, e0, [o[0], 0.6, o[1]]);
  }
  return buf;
}

// ------------------------------------------------------------------ colina orgânica (mapas salvos com pack:hill-jp) e pedra musgosa
/** Montinho suave: perfil de sino com ruído, borda irregular e cores de grama; altura limitada (declive máx ~25°). */
export function buildHill(p = {}) {
  const g = grp();
  const R0 = clamp(+p.r || 8, 5, 14), H0 = clamp(+p.h || 4, 2, 9), s = (p.seed | 0) % 5, H = Math.min(H0 * 0.55, R0 * 0.3);
  const geom = geo(`jphill${R0}|${H.toFixed(2)}|${s}`, () => {
    const B = new Buf(), rr = rng(700 + s), NR = 9, NA = 28, G = [lin('#4f7a34'), lin('#648a3a'), lin('#3f6a2e'), lin('#76904a')];
    const ph = [rr() * 6, rr() * 6, rr() * 6];
    const rad = a => R0 * (0.86 + 0.14 * Math.sin(a * 2 + ph[0]) + 0.07 * Math.sin(a * 3 + ph[1]));
    const idx = [];
    for (let i = 0; i <= NR; i++) {
      const row = [], t = i / NR;
      for (let j = 0; j <= NA; j++) {
        const a = (j % NA) / NA * PI * 2, d = t * rad(a), x = Math.cos(a) * d, z = Math.sin(a) * d;
        const bell = 0.5 + 0.5 * Math.cos(PI * Math.min(1, t));
        const y = H * bell * (0.8 + 0.4 * smoothNoise(x * 0.35 + s * 7, z * 0.35)) + 0.01;
        const gi = Math.floor(smoothNoise(x * 0.5 + 9, z * 0.5) * 3.99);
        row.push(B.v(x, y, z, 0, 0, mixC(G[gi], G[(gi + 1) % 4], 0.4 + 0.2 * t)));
      }
      idx.push(row);
    }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) B.quad(idx[i][j], idx[i][j + 1], idx[i + 1][j + 1], idx[i + 1][j], [0, 1, 0]);
    return B.geometry();
  });
  M(g, geom, vcol(1, 0));
  return g;
}

/** Pedra musgosa: icosaedro deformado, faces planas, musgo nas faces de cima. p: { s (tamanho), seed }. */
export function mossRockGeo(size, seed) {
  return geo(`mossrock${size}|${seed}`, () => {
    const ic = new THREE.IcosahedronGeometry(1, 1), pos = ic.attributes.position, rr = rng(seed * 53 + 5);
    const dir = []; for (let i = 0; i < pos.count; i++) { const k = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`; dir.push(k); }
    const dis = new Map();
    for (let i = 0; i < pos.count; i++) { if (!dis.has(dir[i])) dis.set(dir[i], 0.78 + rr() * 0.4); const d = dis.get(dir[i]); pos.setXYZ(i, pos.getX(i) * d * size * 1.25, Math.max(pos.getY(i), -0.25) * d * size * 0.78, pos.getZ(i) * d * size); }
    const g = ic.index ? ic.toNonIndexed() : ic; if (g !== ic) ic.dispose();
    g.computeVertexNormals();
    const col = new Float32Array(g.attributes.position.count * 3), base = stoneColor(rr, lin('#7c786f'));
    for (let f = 0; f < g.attributes.position.count; f += 3) {
      const ny = g.attributes.normal.getY(f), moss = clamp((ny - 0.3) * 1.6, 0, 1) * (0.55 + 0.4 * rr());
      const c = mixC(mulC(base, 0.85 + rr() * 0.3), MOSS_L, moss);
      for (let q = 0; q < 3; q++) { col[(f + q) * 3] = c[0]; col[(f + q) * 3 + 1] = c[1]; col[(f + q) * 3 + 2] = c[2]; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    return g;
  });
}
/** Grupo de pedras musgosas (zen garden e margens): [[x, z, tamanho]…] numa malha só. */
export function mossRocks(list, seed = 1) {
  const g = grp(), geos = [];
  list.forEach(([x, z, s], i) => { const q = mossRockGeo(s, seed * 7 + i).clone(); q.applyMatrix4(new THREE.Matrix4().makeTranslation(x, s * 0.18, z).multiply(new THREE.Matrix4().makeRotationY(i * 1.7))); geos.push(q); });
  const merged = mergeGeometries(geos, false); geos.forEach(q => q.dispose());
  M(g, merged, vcol(0.9, 0));
  return g;
}

registerPrimitive('pack:ishigaki', {
  label: 'Base de pedra inclinada (ishigaki)', category: 'Japão', icon: '🧱', collider: 'none', defaults: { w: 8, d: 8, h: 3, batter: 1.8, seed: 1 },
  build: p => {
    const g = grp(), w = clamp(+p.w || 8, 3, 30), d = clamp(+p.d || 8, 3, 30), h = clamp(+p.h || 3, 1, 8), D = clamp(+p.batter || 1.8, 0.4, 5), seed = (p.seed | 0) % 9;
    M(g, geo(`ishig${w}|${d}|${h}|${D}|${seed}`, () => { const B = new Buf(); ishigakiBuf(B, { hx: w / 2, hz: d / 2, D, Y: h, seed }); return B.geometry(); }), vcol(0.92, 0));
    return g;
  },
});
registerPrimitive('pack:moat-bank', {
  label: 'Margem de pedra (fosso/lago)', category: 'Japão', icon: '🪨', collider: 'none', hidden: true,
  defaults: { kind: 'pond', size: [6, 9], coast: 0.45, round: true, cx: 0, cz: 0, pts: [], hw: 1.7, wy: 0.05, h: 0.42, seed: 1, snow: false, nz: 0, nw: 0 },
  build: p => {
    const g = grp(), key = 'bank' + JSON.stringify([p.kind, p.size, p.coast, p.round, p.cx, p.cz, p.pts, p.hw, p.wy, p.h, p.seed, p.snow, p.nz, p.nw]);
    M(g, geo(key, () => { const B = new Buf(); bankBuf(B, waterOutline(p), { wy: p.wy, h: p.h, seed: p.seed | 0, snow: !!p.snow, notch: p.nw ? { z: p.nz, w: p.nw } : null }); return B.geometry(); }), vcol(0.92, 0)).castShadow = false;
    return g;
  },
});
registerPrimitive('pack:moss-rock', {
  label: 'Pedra musgosa', category: 'Japão', icon: '🪨', collider: 'none', defaults: { s: 0.5, seed: 1 },
  build: p => { const g = grp(); M(g, mossRockGeo(clamp(+p.s || 0.5, 0.15, 2.5), (p.seed | 0) % 11), vcol(0.9, 0)); return g; },
});
