// V8 (J-C, Fase 7) — marcos de Tóquio: Torre de Tóquio e arranha-céus de vidro espelhado no fundo, fileiras de izakayas de 3 a 5
// andares (yokochō) e viaduto de trem elevado. Tudo por RNG PRÓPRIO ('jc-…' + semente): o sorteio do mapa (R) não muda, então o
// resto da cidade sai igual ao de antes e a mesma semente dá o mesmo mapa. As peças vêm de assetsTokyoTower.js e
// assetsTokyoBuildings.js (primitivas fundidas, sem luz real).
import { makeRng, r3, overlap } from '../engine/generators.js';
import { cityItem as item } from './city.js';

const clearRect = (b, r, pad, ctx) => {
  const I = b.inner;
  if (r.x0 < I.x0 + 0.2 || r.x1 > I.x1 - 0.2 || r.z0 < I.z0 + 0.2 || r.z1 > I.z1 - 0.2) return false;
  const g = { x0: r.x0 - pad, x1: r.x1 + pad, z0: r.z0 - pad, z1: r.z1 + pad };
  if ((b.used || []).some(u => overlap(g, u))) return false;
  if (ctx.built.some(q => q.rect && overlap(g, q.rect))) return false;
  if ((ctx.occ || []).some(q => overlap(g, q))) return false;
  return true;
};

/**
 * Gancho 'fill' de Tóquio (chamado para cada quadra): põe, no máximo, N fileiras de yokochō e N arranha-céus de vidro nas
 * áreas LIVRES das quadras (b.used + prédios + ocupação da rua). Orçamento por mapa em ctx.jc. Quadras mais perto do centro
 * recebem os arranha-céus (centro financeiro); as outras, os becos de izakayas. Devolve { yk, tw } para este bloco.
 */
export function tokyoFill(b, ctx) {
  const jc = (ctx.jc ||= { yk: 0, tw: 0, pairs: 0, G: makeRng('jc-fill-' + (ctx.o?.seed ?? 1)), maxD: Math.max(1, ...ctx.blocks.map(q => q.dist || 0)) });
  const si = ctx.si ?? 1;
  const capYk = [1, 2, 3][si] ?? 2, capTw = [1, 2, 2][si] ?? 2;
  const G = jc.G, I = b.inner, out = { yk: 0, tw: 0 };
  const rel = (b.dist || 0) / jc.maxD;
  // arranha-céu de vidro: 14×14 (+ folga) em quadra central
  if (jc.tw < capTw && rel < 0.55) {
    for (let t = 0; t < 14; t++) {
      const w = G.range(12, 16), d = G.range(12, 16), x = G.range(I.x0 + w / 2 + 1, I.x1 - w / 2 - 1), z = G.range(I.z0 + d / 2 + 1, I.z1 - d / 2 - 1);
      if (!(I.x1 - I.x0 > w + 2 && I.z1 - I.z0 > d + 2)) break;
      const r = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
      if (!clearRect(b, r, 1.0, ctx)) continue;
      (b.used ||= []).push(r); ctx.occ?.push(r);
      item(ctx.ents, 'jp-mirror-tower', r3(x), 0.06, r3(z), 0, { name: 'Arranha-céu de vidro', params: { w: r3(w), d: r3(d), h: r3(G.range(55, 105)), sil: G.pick(['slab', 'crown', 'twin', 'round']), seed: G.int(1, 9999), tint: G.int(0, 2) } });
      jc.tw++; out.tw++;
      return out;
    }
  }
  // yokochō: duas fileiras de izakayas frente a frente com uma vielinha de 2,6 m (16 × 16,6 m), ou uma fileira (16 × 7 m)
  if (jc.yk < capYk) {
    const L = 16, D = 7, A = 2.6;
    for (const pair of [true, false]) {
      for (let t = 0; t < 12; t++) {
        const alongX = G.chance(0.5), fw = pair ? D * 2 + A : D, w = alongX ? L : fw, d = alongX ? fw : L;
        if (!(I.x1 - I.x0 > w + 1 && I.z1 - I.z0 > d + 1)) continue;
        const x = G.range(I.x0 + w / 2 + 0.5, I.x1 - w / 2 - 0.5), z = G.range(I.z0 + d / 2 + 0.5, I.z1 - d / 2 - 0.5);
        const r = { x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 };
        if (!clearRect(b, r, 0.8, ctx)) continue;
        (b.used ||= []).push(r); ctx.occ?.push(r);
        const seed = G.int(1, 9999), n = G.int(3, 5);
        // a fachada (+z local) olha para a vielinha; rot gira o conjunto para o eixo escolhido
        const rowAt = (off, rot, sd) => {
          const rr = alongX ? { dx: 0, dz: off } : { dx: off, dz: 0 };
          return item(ctx.ents, 'jp-yokocho', r3(x + rr.dx), 0.06, r3(z + rr.dz), rot, { name: 'Yokochō (izakayas)', params: { n, seed: sd } });
        };
        const half = D / 2 + A / 2;
        if (alongX) { if (pair) { rowAt(-half, 0, seed); rowAt(half, Math.PI, seed + 7); } else rowAt(0, 0, seed); }
        else { if (pair) { rowAt(-half, Math.PI / 2, seed); rowAt(half, -Math.PI / 2, seed + 7); } else rowAt(0, Math.PI / 2, seed); }
        jc.yk += pair ? 2 : 1; jc.pairs += pair ? 1 : 0; out.yk = pair ? 2 : 1;
        return out;
      }
    }
  }
  return out;
}

/** Ponto na borda do mapa (retângulo total.x × total.z centrado) na direção a, mais `margin` m para fora. */
function ringPoint(total, a, margin) {
  const hx = total.x / 2, hz = total.z / 2, c = Math.cos(a), s = Math.sin(a);
  const t = Math.min(Math.abs(c) < 1e-6 ? 1e9 : hx / Math.abs(c), Math.abs(s) < 1e-6 ? 1e9 : hz / Math.abs(s));
  return [(t + margin) * c, (t + margin) * s];
}

/**
 * Fundo da cidade (fora da área de jogo): a Torre de Tóquio num canto e uma coroa de arranha-céus de vidro.
 * Devolve { tower: [x, z, h], towers: n }.
 */
export function tokyoSkyline(ctx) {
  const { ents, total } = ctx, si = ctx.si ?? 1;
  const G = makeRng('jc-sky-' + (ctx.o?.seed ?? 1));
  const half = Math.max(total.x, total.z) / 2;
  const H = Math.round(Math.min(190, Math.max(120, half * 1.25)));
  const ta = G.range(-Math.PI * 0.85, -Math.PI * 0.15); // fundo "norte" (z negativo): fica à frente da câmera padrão
  const [tx, tz] = ringPoint(total, ta, H * 0.12 + 34);
  item(ents, 'tokyo-tower', r3(tx), 0, r3(tz), 0, { name: 'Torre de Tóquio', params: { h: H }, collider: 'none' });
  const placed = [[tx, tz, H * 0.12 + 12]];
  const N = [7, 10, 14][si] ?? 10;
  for (let k = 0; k < N; k++) {
    for (let t = 0; t < 6; t++) {
      const a = (k / N) * Math.PI * 2 + G.range(-0.1, 0.1), w = G.range(12, 18), d = G.range(12, 18);
      const [x, z] = ringPoint(total, a, w * 0.5 + G.range(26, 70));
      if (placed.some(([px, pz, pr]) => Math.hypot(x - px, z - pz) < pr + Math.max(w, d) * 0.75 + 4)) continue;
      placed.push([x, z, Math.max(w, d) * 0.6]);
      item(ents, 'jp-mirror-tower', r3(x), 0, r3(z), 0, { name: 'Arranha-céu de vidro', params: { w: r3(w), d: r3(d), h: r3(G.range(60, 135)), sil: G.pick(['slab', 'crown', 'twin', 'round', 'slab']), seed: G.int(1, 9999), tint: G.int(0, 2) }, collider: 'none' });
      break;
    }
  }
  return { tower: [r3(tx), r3(tz), H], towers: placed.length - 1 };
}

/**
 * Viaduto de trem elevado sobre a rua horizontal mais longa (pilares em T no eixo, longe dos cruzamentos), com um trem de
 * 4 vagões que anda de ponta a ponta. Sem colisor (os carros passam por baixo; deck a 7,4 m).
 */
export function tokyoViaduct(ctx) {
  const { ents, segs } = ctx;
  const roads = segs.filter(s => s.axis === 'x' && !s.river && s.b - s.a >= 50).sort((p, q) => (q.b - q.a) - (p.b - p.a));
  const s = roads[0];
  if (!s) return null;
  const Lv = Math.min(160, s.b - s.a - 6), cx = (s.a + s.b) / 2;
  const skip = [];
  for (const q of segs.filter(q => q.axis === 'z' && !q.river && q.c > cx - Lv / 2 && q.c < cx + Lv / 2 && q.a < s.c + 1 && q.b > s.c - 1)) skip.push([r3(q.c - q.w / 2 - 1.5 - cx), r3(q.c + q.w / 2 + 1.5 - cx)]);
  item(ents, 'jp-viaduct', r3(cx), 0.06, r3(s.c), 0, { name: 'Viaduto de trem', params: { l: r3(Lv), y: 7.4, w: r3(Math.min(6.2, s.w - 0.8)), skip, dir: (ctx.o?.seed | 0) % 2 ? 1 : -1 }, collider: 'none' });
  return { x: r3(cx), z: r3(s.c), l: r3(Lv), skip: skip.length };
}
