// V7 (pacote V4, bloco 1) — Tóquio vivo: becos estreitos (yokochō) entre os prédios de uma mesma quadra.
// Cada beco é uma lacuna entre dois retângulos construídos (mesmo bloco) com 1,3–6 m de largura: letreiros verticais
// nas duas paredes que dão para o beco, chōchin pendurados, fios cruzando o céu, uma estátua ou gato de pedra e, às
// vezes, um santuário pequeno escondido (torii + lanternas de pedra). Também põe poças na rua e semáforos nas esquinas.
// Tudo com primitivas que já existem (sem geometria nova por quadro) e com um teto por mapa (desempenho).
import { r3 } from '../engine/generators.js';
import { cityItem as item } from './city.js';

// palavras curtas (2–3 caracteres) e cores vivas, parecidas com as de Shinjuku/Shibuya
const ALLEY_WORDS = ['酒場', '食堂', '喫茶', '寿司', '電器', '薬局', '書店', '古着', '焼鳥', '雀荘'];
const ALLEY_COLORS = ['#ff2fb0', '#2bffb8', '#ffd23f', '#0a84ff', '#ff3b30', '#b6ff00', '#bf5af2'];
const ALLEY_FACE = { E: Math.PI / 2, W: -Math.PI / 2, N: Math.PI, S: 0 };

/** Pares de prédios do mesmo bloco separados por um beco (largura 1,3–6 m, comprimento ≥ 5 m). */
function alleyPairs(built) {
  const out = [];
  for (let i = 0; i < built.length; i++) for (let j = i + 1; j < built.length; j++) {
    const a = built[i], b = built[j];
    if (!a.rect || !b.rect || a.blk !== b.blk) continue;
    const A = a.rect, B = b.rect;
    // lacuna em X (A à esquerda de B, ou o contrário) e sobreposição em Z
    const zl = Math.max(A.z0, B.z0), zh = Math.min(A.z1, B.z1);
    if (zh - zl >= 5) {
      const g1 = B.x0 - A.x1, g2 = A.x0 - B.x1;
      if (g1 >= 1.3 && g1 <= 6) out.push({ axis: 'x', L: A, R: B, gap: g1, c: [(A.x1 + B.x0) / 2, (zl + zh) / 2], len: zh - zl, a, b });
      else if (g2 >= 1.3 && g2 <= 6) out.push({ axis: 'x', L: B, R: A, gap: g2, c: [(B.x1 + A.x0) / 2, (zl + zh) / 2], len: zh - zl, a: b, b: a });
    }
    // lacuna em Z
    const xl = Math.max(A.x0, B.x0), xh = Math.min(A.x1, B.x1);
    if (xh - xl >= 5) {
      const g1 = B.z0 - A.z1, g2 = A.z0 - B.z1;
      if (g1 >= 1.3 && g1 <= 6) out.push({ axis: 'z', L: A, R: B, gap: g1, c: [(xl + xh) / 2, (A.z1 + B.z0) / 2], len: xh - xl, a, b });
      else if (g2 >= 1.3 && g2 <= 6) out.push({ axis: 'z', L: B, R: A, gap: g2, c: [(xl + xh) / 2, (B.z1 + A.z0) / 2], len: xh - xl, a: b, b: a });
    }
  }
  return out;
}

/**
 * Becos e extras de rua de Tóquio. ctx: o contexto do gerador (ents, R, built, segs, occ); put(ctx, id, x, y, z, rot, o, pad).
 * O teto de becos depende do tamanho (ctx.si: 0 pequeno, 1 médio, 2 grande).
 */
export function tokyoAlleys(ctx, put) {
  const { ents, R, built, si = 1 } = ctx;
  const rr = R; // mesma semente do mapa
  const cap = [6, 12, 20][si] ?? 12;
  const pairs = alleyPairs(built);
  let n = 0, shrines = 0;
  for (const P of rr.shuffle(pairs)) {
    if (n >= cap) break;
    if (rr.chance(0.25)) continue; // nem todo beco é decorado
    n++;
    const alongZ = P.axis === 'x';            // a parede fica em X; o beco corre em Z
    const [cx, cz] = P.c;
    const baseY = Math.max(P.a.baseY || 0, P.b.baseY || 0);
    // letreiros verticais nas duas paredes que dão para o beco (duas alturas quando o prédio é alto)
    const colors = rr.shuffle(ALLEY_COLORS);
    for (const [wall, side] of [[P.L, 'R'], [P.R, 'L']]) {
      const x = alongZ ? (side === 'R' ? wall.x1 + 0.14 : wall.x0 - 0.14) : cx;
      const z = alongZ ? cz : (side === 'R' ? wall.z1 + 0.14 : wall.z0 - 0.14);
      const rot = alongZ ? (side === 'R' ? ALLEY_FACE.E : ALLEY_FACE.W) : (side === 'R' ? ALLEY_FACE.S : ALLEY_FACE.N);
      const spread = Math.min(P.len * 0.3, 2.2);
      const k = P.len > 9 && rr.chance(0.5) ? 2 : 1;
      for (let q = 0; q < k; q++) {
        const off = k === 1 ? rr.range(-spread / 2, spread / 2) : (q ? spread * 0.5 : -spread * 0.5);
        const sx = alongZ ? x : cx + off, sz = alongZ ? cz + off : z;
        const text = rr.pick(ALLEY_WORDS);
        item(ents, 'jp-sign', sx, baseY, sz, rot, { params: { text, color: colors[(n + q) % colors.length], y: 3.1 + (k === 2 ? 0.4 * q : 0) } });
      }
    }
    // chōchin suspensos no meio do beco e fios cruzando de parede a parede
    const nL = P.len > 8 ? 2 : 1;
    for (let q = 0; q < nL; q++) {
      const off = nL === 1 ? 0 : (q ? 1.4 : -1.4);
      const lx = alongZ ? cx : cx, lz = alongZ ? cz + off : cz;
      item(ents, 'chochin', lx, baseY, lz, 0, { params: { text: rr.pick(['酒', '灯', '祭', '麺']), y: 2.7 } });
    }
    if (alongZ) item(ents, 'power-wires', P.L.x1, 0.06, cz, Math.PI / 2, { params: { l: r3(P.gap), sag: 0.25, n: 2, y: 6.6 } });
    else item(ents, 'power-wires', cx, 0.06, P.L.z1, 0, { params: { l: r3(P.gap), sag: 0.25, n: 2, y: 6.6 } });
    // gato ou estátua de pedra na entrada do beco (no chão, junto de uma parede)
    if (rr.chance(0.5)) {
      const ox = alongZ ? cx : cx + P.len * 0.3 * (rr.chance(0.5) ? 1 : -1);
      const oz = alongZ ? cz + P.len * 0.3 * (rr.chance(0.5) ? 1 : -1) : cz;
      put(ctx, rr.chance(0.6) ? 'cat-jp' : rr.pick(['tanuki-stone', 'kitsune-stone']), ox, baseY, oz, rr.range(0, 6.28), { params: { seed: rr.int(0, 3) } }, 0.05);
    }
    // santuário escondido: raro, em becos compridos (duas lanternas de pedra e um torii pequeno)
    if (P.len >= 7 && shrines < 2 && rr.chance(0.18)) {
      shrines++;
      // torii atravessando o beco (o vão segue o caminho) e duas lanternas de pedra à frente e atrás
      const w = Math.min(2.2, Math.max(1.4, P.gap + 0.3));
      put(ctx, 'torii', cx, baseY, cz, alongZ ? 0 : Math.PI / 2, { collider: 'markers', params: { w: r3(w), h: 2.5 } }, 0.05);
      for (const s of [-1, 1]) {
        const lx = alongZ ? cx + s * 1.1 : cx, lz = alongZ ? cz : cz + s * 1.1;
        put(ctx, 'stone-lantern', lx, baseY, lz, 0, {}, 0.05);
      }
    }
  }
  return n;
}

/** Poças (reflexo) em duas ou três faixas de rua e semáforos em alguns cruzamentos. */
export function tokyoRoadExtras(ctx, put) {
  const { ents, R, segs } = ctx;
  const roads = segs.filter(s => !s.river);
  let puddles = 0;
  for (const s of R.shuffle(roads)) {
    if (puddles >= 3) break;
    if (!R.chance(0.35)) continue;
    const u = R.range(0.25, 0.75), along = s.a + (s.b - s.a) * u;
    const x = s.axis === 'x' ? along : s.c + R.range(-s.w * 0.25, s.w * 0.25);
    const z = s.axis === 'x' ? s.c + R.range(-s.w * 0.25, s.w * 0.25) : along;
    if (put(ctx, 'puddle', x, 0.04, z, 0, { params: { s: r3(R.range(1.6, 2.6)) } }, 0.05)) puddles++;
  }
  return puddles;
}

/** Semáforo numa esquina de alguns cruzamentos (no lugar da estátua de canto, quando ela não coube). */
export function tokyoTrafficLights(ctx, put) {
  const { R, segs } = ctx;
  const xs = segs.filter(s => s.axis === 'x' && !s.river), zs = segs.filter(s => s.axis === 'z');
  let n = 0;
  for (const a of xs) for (const b of zs) {
    if (b.c < a.a - 0.1 || b.c > a.b + 0.1 || a.c < b.a - 0.1 || a.c > b.b + 0.1) continue;
    if (n >= 6 || !R.chance(0.4)) continue;
    const x = b.c + (b.w / 2 + 1.0), z = a.c - (a.w / 2 + 1.0);
    if (put(ctx, 'traffic-light', x, 0.06, z, Math.PI / 4 * 3, {}, 0.1)) n++;
  }
  return n;
}
