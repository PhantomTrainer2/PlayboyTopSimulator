// Cabelo: calota (contorno da cabeça inflado, recortado pela linha do cabelo projetada em 3D),
// franjas, mechas laterais, massa de trás (loft de seções), rabos, coques, tranças, dreads,
// moicano/espetado, textura de fios, brilho anisotrópico. Camadas "de trás" e "da frente".
import { sectionEdges } from '../rig.js';
import { clamp, lerp, mix, shade, rgba, deepen, smoothPath, roundedPoly, cylShade, rimLight, outline, rng, tubePath, norm, innerShadow, TOON, sat, toonCrescent } from './util.js';
import { headPath } from './head.js'; // V7 (46): sombra do cabelo no rosto (toon)
import { hairById } from '../catalog.js';
import { drawHairV3Back, drawHairV3Front } from './hairV3.js'; // V8 G10b: cabelo fv 3 (anime); só face.fv === 3

const DEG = Math.PI / 180;
const LEN = { none: null, ear: -0.12, neck: -0.42, jaw: -0.36, chin: -0.52, shoulder: -0.95, chest: -1.6, midback: -2.3, waist: -3.1 };
// V7 Cabelos 3 (fv 2, toon): ajustes por id de estilo (os outros estilos não mudam)
const C3_LONGS = new Set(['long_wavy', 'long_curly', 'bob_wavy', 'long_layered']); // calota menos inflada (sem aba na testa)
const C3_CURLS = new Set(['curly_short']); // calota de cachos: borda com lóbulos, não boina
const C3_SMOOTH_T = new Set(['messy', 'textured']); // degrau da têmpora vira rampa (sem emenda no perfil)
const f2t = S => !!S.toon && S.r.face?.fv === 2;

// altura da linha do cabelo por ângulo (graus, 0 = frente)
function hairlineTable(p) {
  const f = { normal: 0.27, high: 0.32, low: 0.21, receding: 0.36, bald: 0.6 }[p.line] ?? 0.27;
  const tm = p.line === 'receding' ? 0.24 : 0;
  return [[0, f], [22, f - 0.005], [42, tm || f - 0.035], [62, 0.13], [84, 0.1], [102, 0.08], [118, -0.04], [145, -0.18], [180, -0.27]];
}
// V7 (46): interpolação Catmull-Rom (inclinação contínua). Antes era smoothstep, que zerava a inclinação em
// cada nó da tabela e fazia a testa virar um patamar reto com quinas (a "emenda reta" do cabelo toon).
function hairlineY(deg, tab) {
  const a = Math.abs(deg);
  const n = tab.length;
  for (let i = 0; i < n - 1; i++) {
    const [a0, y0] = tab[i], [a1, y1] = tab[i + 1];
    if (a <= a1) {
      const t = (a - a0) / (a1 - a0);
      const pm = tab[Math.max(0, i - 1)][1], pp = tab[Math.min(n - 1, i + 2)][1];
      const m0 = i > 0 ? (y1 - pm) / 2 : (y1 - y0), m1 = i + 2 < n ? (pp - y0) / 2 : (y1 - y0);
      const t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1;
    }
  }
  return tab[n - 1][1];
}

/** Prepara o estilo atual (parâmetros + cores). */
export function hairPrep(S) {
  const r = S.r;
  const st = hairById(r.hair.style);
  const p = { ...st.p };
  if (r.acc.hat.id === 'hood' || r.acc.hat.id === 'hood_beak' || r.acc.hat.id === 'hijab' || r.acc.hat.id === 'helmet_knight' || r.acc.hat.id === 'turban' || r.acc.hat.id === 'kabuto') p.hidden = true;
  const col = r.hair.color;
  // V7 (46): no toon o cabelo tem mais volume e um tom de brilho mais claro (anel de luz)
  // V7 (C1): grisalho real = fios brancos misturados à cor (r.hair.salt 0..1); o anel de luz é neutro (sem tom quente)
  if (S.toon) return { st, p, col, hi: r.hair.highlight || null, inf: p.vol * 3.4 * 1.1 + (p.vol > 0.02 ? 0.01 : 0), dark: deepen(col, 0.55), light: mix(shade(sat(col, 0.1), lum01(col) < 0.2 ? 0.42 : 0.38), lum01(col) < 0.25 ? '#fff6ea' : '#f4f6fa', lum01(col) < 0.25 ? 0.18 : 0.1), toon: true, salt: r.hair.salt || 0, glow: mix(col, lum01(col) < 0.25 ? '#8a6a5a' : '#c8c4c0', 0.5) };
  return { st, p, col, hi: r.hair.highlight || null, inf: p.vol * 3.4, dark: deepen(col, 0.55), light: mix(shade(col, 0.32), '#fff3e0', lum01(col) < 0.25 ? 0.12 : 0.05) };
}
const lum01 = c => { const n = parseInt(c.slice(1), 16); return ((n >> 16 & 255) * 0.299 + (n >> 8 & 255) * 0.587 + (n & 255) * 0.114) / 255; };

/** Insere pontos intermediários empurrados para fora (silhueta com mechas, não capacete). */
function lumpy(pts, dir, amp, rnd) {
  if (pts.length < 2 || amp <= 0) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    for (const t of [0.33, 0.66]) out.push({ x: lerp(a.x, b.x, t) + dir * amp * (0.3 + rnd()), y: lerp(a.y, b.y, t) + amp * 0.4 * (rnd() - 0.3) });
    out.push(b);
  }
  return out;
}

/**
 * V7 (C1): silhueta em mechas (lóbulos largos e suaves): o deslocamento é uma função contínua do comprimento do
 * contorno (soma de senos com fase do boneco), não um sorteio por ponto. Antes, cada ponto saía com amplitude
 * aleatória e a borda ficava serrilhada. Não depende da vista: o contorno é o da cabeça, igual em todos os ângulos.
 */
function clumpy(pts, dir, amp, rnd, topK = 0.2) {
  if (pts.length < 2 || amp <= 0) return pts;
  const ph = rnd() * 6.283, n = pts.length;
  return pts.map((p, i) => {
    const t = i / (n - 1); // topo liso, mechas mais marcadas embaixo
    const f = 0.8 + 0.12 * Math.sin(t * 13 + ph) + 0.08 * Math.sin(t * 29 + ph * 1.7);
    return { x: p.x + dir * amp * f * (topK + (1 - topK) * t), y: p.y - amp * 0.15 * t * f };
  });
}

// ---------------------------------------------------------------- utilidades de loft
/** rows: [{ x, y, z (centro, local), hw, zf, zb }] em unidades normalizadas da cabeça. */
function loftEdges(S, HC, rows) {
  const L = [], R = [];
  for (const rw of rows) {
    const c = HC.P3(rw.x || 0, rw.y, rw.z || 0);
    const e = sectionEdges(S.pr, c, rw.hw * HC.W / 2, rw.zf * HC.Dp / 2, rw.zb * HC.Dp / 2, HC.thh);
    L.push({ x: e.l, y: e.y }); R.push({ x: e.r, y: e.y });
  }
  return { L, R };
}
function loftPath(o, roundBottom = 0.5) {
  return c => {
    const { L, R } = o;
    c.beginPath();
    c.moveTo(L[0].x, L[0].y);
    smoothPath(c, L, false, 0.5, false);
    const lb = L[L.length - 1], rb = R[R.length - 1];
    c.quadraticCurveTo((lb.x + rb.x) / 2, Math.max(lb.y, rb.y) + Math.abs(rb.x - lb.x) * roundBottom, rb.x, rb.y);
    smoothPath(c, R.slice().reverse(), false, 0.5, false);
    const lt = L[0], rt = R[0];
    c.quadraticCurveTo((lt.x + rt.x) / 2, Math.min(lt.y, rt.y) - Math.abs(rt.x - lt.x) * 0.5, lt.x, lt.y);
    c.closePath();
  };
}
/** Movimento do cabelo (balanço, arrasto ao correr). t = 0 topo → 1 ponta. */
function sway(S, t) {
  const k = t * t;
  const sw = S.pose.hairSwing || 0, lift = S.pose.hairLift || 0;
  return { x: sw * 0.5 * k, z: -(Math.max(0, -sw) * 0.9 + lift * 0.7) * k, y: lift * 0.35 * k };
}

/** Pinta uma massa de cabelo: base, sombreamento, fios ao longo das linhas e brilho. */
function paintMass(S, HC, H, build, box, opts = {}) {
  if (S.toon) return paintMassToon(S, HC, H, build, box, opts);
  return paintMassPainted(S, HC, H, build, box, opts);
}
/**
 * V7 (C1): caixa de sombra comum a todas as massas do cabelo (tamanho da cabeça, limitado ao da própria massa).
 * Assim a lua de sombra cai do mesmo lado e com a mesma força na calota, nas mechas e na massa de trás.
 */
function shadeBox(S, HC, box) {
  if (!S.hairHB) { const o = HC.outline(0); S.hairHB = boxOf([...o.L, ...o.R]); }
  const hb = S.hairHB, mw = box.x1 - box.x0, mh = box.y1 - box.y0;
  return { x0: box.x0, y0: box.y0, x1: box.x0 + Math.min(hb.x1 - hb.x0, mw * 1.2), y1: box.y0 + Math.min(hb.y1 - hb.y0, mh * 1.2) };
}
/**
 * V7 (46): massa de cabelo toon: cor chapada, sombra de borda dura no lado oposto à luz e embaixo (camadas de dentro),
 * "anel de luz" (faixa de brilho com a borda de baixo em pontas, típico de anime) e contorno de desenho.
 */
// V8 G7 (fv 2): mechas — faixas claras em arco (brilho) e fios escuros entre elas; só desenho com traço, sem draw call extra
function toonGlossV2(S, H, box) {
  const { ctx } = S;
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  const lw = Math.max(S.px * 1.1, w * 0.014);
  ctx.lineCap = 'round';
  // V9 G9: dois reflexos curtos em arco no alto-esquerda (highlight de anime), em vez de faixas que cortam a mecha
  for (let i = 0; i < 2; i++) {
    const y = box.y0 + h * (0.2 + i * 0.13);
    const sx = box.x0 + w * (0.2 + 0.06 * i), ex = box.x0 + w * (0.5 - 0.08 * i);
    ctx.strokeStyle = rgba(H.glow || H.light, 0.5 - 0.12 * i);
    ctx.lineWidth = lw * (1.5 - 0.4 * i);
    ctx.beginPath(); ctx.moveTo(sx, y + h * 0.04); ctx.quadraticCurveTo((sx + ex) / 2, y - h * 0.09, ex, y + h * 0.01); ctx.stroke();
  }
  // mecha escura curva separando as mechas (um fio só, do lado oposto à luz)
  ctx.strokeStyle = rgba(shade(H.col, -0.35), 0.32);
  ctx.lineWidth = lw * 0.8;
  ctx.beginPath(); ctx.moveTo(box.x1 - w * 0.12, box.y0 + h * 0.3); ctx.quadraticCurveTo(box.x1 - w * 0.22, box.y0 + h * 0.6, box.x1 - w * 0.16, box.y1 - h * 0.12); ctx.stroke();
}
function paintMassToon(S, HC, H, build, box, { k = 1, sheenY = null, tips = true, edge = null, strands = null, ring = null } = {}) {
  const { ctx } = S;
  build(ctx);
  if (H.hi && tips) {
    const g = ctx.createLinearGradient(0, box.y0, 0, box.y1);
    g.addColorStop(0, H.col); g.addColorStop(0.55, H.col); g.addColorStop(1, mix(H.hi, H.col, 0.2));
    ctx.fillStyle = g;
  } else if (S.r.face?.fv === 2) {
    // V9 G9 (fv 2): gradiente raiz→ponta (raiz mais escura, ponta um pouco mais clara)
    const g = ctx.createLinearGradient(0, box.y0, 0, box.y1);
    g.addColorStop(0, mix(H.col, H.dark, 0.3)); g.addColorStop(0.5, H.col); g.addColorStop(1, mix(H.col, H.light, 0.3));
    ctx.fillStyle = g;
  } else ctx.fillStyle = H.col;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  const tint = lum01(H.col) < 0.18 ? '#6a5a88' : '#7e6c9c';
  // sombra em lua crescente (lado direito e de baixo da massa: as camadas de dentro)
  toonCrescent(ctx, S, build, shadeBox(S, HC, box), { fx: 0.18, fy: 0.12, tint, alpha: 0.72 * k, minD: HC.W * 0.06 });
  if (strands && S.detail > 0) strands(ctx); // poucas linhas de separação das mechas (drawStrands no modo toon)
  if (S.r.face.fv === 2 && S.detail > 0) toonGlossV2(S, H, box); // V8 G7 (fv 2): mechas com brilho em faixa, sem placa
  if (ring) toonRing(S, HC, H, ring.y, ring.inf, k);
  // anel de luz
  if (sheenY !== null) {
    const y = sheenY, bh = h * 0.07 + 0.004;
    const n = Math.max(5, Math.round(w / (HC.W * 0.11)));
    ctx.fillStyle = rgba(H.glow || H.light, (lum01(H.col) < 0.2 ? 0.45 : 0.55) * k); // C1: brilho tingido pela cor do cabelo
    ctx.beginPath();
    ctx.moveTo(box.x0 + w * 0.06, y);
    ctx.quadraticCurveTo(box.x0 + w * 0.35, y - bh * 1.4, box.x0 + w * 0.62, y - bh * 0.3);
    for (let i = n; i >= 0; i--) {
      const x = lerp(box.x0 + w * 0.06, box.x0 + w * 0.62, i / n);
      const dip = Math.sin(i / n * Math.PI);
      ctx.lineTo(x, y + bh * (i % 2 ? 1.6 : 0.5) * (0.4 + 0.6 * dip));
    }
    ctx.closePath(); ctx.fill();
  }
  if (S.r.hair.neon) {
    const g = ctx.createLinearGradient(0, box.y0, 0, box.y1);
    g.addColorStop(0, rgba('#ffffff', 0.18)); g.addColorStop(0.5, rgba(H.col, 0.1)); g.addColorStop(1, rgba('#ffffff', 0.22));
    ctx.fillStyle = g; ctx.fillRect(box.x0, box.y0, w, h);
  }
  ctx.restore();
  (edge || build)(ctx); // franja: contorno só nas pontas (sem a "aba de boné" em cima)
  outline(ctx, S, H.col, 1);
  if (S.r.hair.neon) {
    ctx.save(); ctx.shadowColor = H.col; ctx.shadowBlur = Math.max(3, S.pxInv * 0.014);
    build(ctx); ctx.strokeStyle = rgba(shade(H.col, 0.4), 0.85); ctx.lineWidth = Math.max(S.px * 1.4, 0.002); ctx.stroke();
    ctx.restore();
  }
}
function paintMassPainted(S, HC, H, build, box, { strands = null, k = 1, sheenY = null, tips = true } = {}) {
  const { ctx } = S;
  build(ctx);
  if (H.hi && tips) {
    const g = ctx.createLinearGradient(0, box.y0, 0, box.y1);
    g.addColorStop(0, H.col); g.addColorStop(0.55, H.col); g.addColorStop(1, mix(H.hi, H.col, 0.25));
    ctx.fillStyle = g;
  } else ctx.fillStyle = H.col;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const cx = (box.x0 + box.x1) / 2;
  cylShade(ctx, S, { x: cx, y: box.y0 }, { x: cx, y: box.y1 }, (box.x1 - box.x0) / 2, { k: 0.9 * k, gloss: 0.4 });
  { const bw = Math.min(box.x1 - box.x0, box.y1 - box.y0); innerShadow(ctx, S, build, box, { blur: bw * 0.25, alpha: 0.55 * S.L.contrast, dx: -bw * 0.08, dy: bw * 0.06, color: H.dark }); }
  // escurece embaixo (oclusão nas camadas de dentro)
  const g2 = ctx.createLinearGradient(0, box.y0, 0, box.y1);
  g2.addColorStop(0, rgba(S.L.light, 0.06)); g2.addColorStop(0.6, rgba(H.dark, 0)); g2.addColorStop(1, rgba(H.dark, 0.35));
  ctx.fillStyle = g2; ctx.fillRect(box.x0 - 0.01, box.y0 - 0.01, box.x1 - box.x0 + 0.02, box.y1 - box.y0 + 0.02);
  if (strands) strands(ctx);
  // brilho anisotrópico (faixa clara ondulada)
  if (sheenY !== null) {
    const y = sheenY, hgt = (box.y1 - box.y0) * 0.12;
    const g3 = ctx.createLinearGradient(0, y - hgt, 0, y + hgt);
    g3.addColorStop(0, rgba(H.light, 0)); g3.addColorStop(0.5, rgba(H.light, 0.3 * k)); g3.addColorStop(1, rgba(H.light, 0));
    ctx.fillStyle = g3;
    ctx.beginPath();
    ctx.moveTo(box.x0, y - hgt);
    for (let i = 0; i <= 8; i++) { const x = lerp(box.x0, box.x1, i / 8); ctx.lineTo(x, y - hgt + Math.sin(i * 1.7) * hgt * 0.35); }
    ctx.lineTo(box.x1, y + hgt); ctx.lineTo(box.x0, y + hgt); ctx.closePath(); ctx.fill();
  }
  build(ctx);
  rimLight(ctx, S, box.x0, box.x1, S.rimW * 1.1, 0.45);
  if (S.r.hair.neon) {
    // cabelo neon: brilho interno nas pontas/bordas
    const g = ctx.createLinearGradient(0, box.y0, 0, box.y1);
    g.addColorStop(0, rgba('#ffffff', 0.18)); g.addColorStop(0.5, rgba(H.col, 0.1)); g.addColorStop(1, rgba('#ffffff', 0.22));
    ctx.fillStyle = g; ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
  }
  ctx.restore();
  build(ctx);
  outline(ctx, S, H.col, 0.9);
  if (S.r.hair.neon) {
    ctx.save(); ctx.shadowColor = H.col; ctx.shadowBlur = Math.max(3, S.pxInv * 0.014);
    build(ctx); ctx.strokeStyle = rgba(shade(H.col, 0.4), 0.85); ctx.lineWidth = Math.max(S.px * 1.4, 0.002); ctx.stroke();
    ctx.restore();
  }
}
const boxOf = pts => pts.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), x1: Math.max(a.x1, p.x), y0: Math.min(a.y0, p.y), y1: Math.max(a.y1, p.y) }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });

/** V7 (46): "anel de luz" curvo que acompanha a cabeça (faixa clara com a borda de baixo em pontas). */
function toonRing(S, HC, H, y, inf, k = 1) {
  const { ctx } = S;
  const side = HC.cos >= -0.05 ? 1 : -1;
  const lit = -(Math.sign(HC.f.fv >= 2 ? HC.axs : HC.ax.x) || 1) * side; // V8 P-FACE (A2a): sinal estável no perfil (fv >= 2) // lado da cabeça (x local) que fica na esquerda da tela
  const N = 9;
  const top = [], bot = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = lerp(lit * 0.92, -lit * 0.3, t);
    const xx = x * (HC.at(y)[1] + inf * 0.98);
    const a = HC.surf(xx, y + 0.03 * Math.sin(t * Math.PI), 0, side, inf * 0.98);
    const b = HC.surf(xx, y - (i % 2 ? 0.085 : 0.035) * (0.5 + 0.5 * Math.sin(t * Math.PI)), 0, side, inf * 0.98);
    top.push(a); bot.push(b);
  }
  if (top.every(p => p.vis < 0.05)) return;
  // V7 (46): cabelo escuro recebe um anel de luz mais discreto (antes parecia uma faixa cinza de plástico na testa)
  ctx.fillStyle = rgba(H.glow || H.light, (lum01(H.col) < 0.2 ? 0.3 : 0.45) * k);
  ctx.beginPath(); ctx.moveTo(top[0].x, top[0].y);
  smoothPath(ctx, top, false, 0.5, false);
  for (let i = N; i >= 0; i--) ctx.lineTo(bot[i].x, bot[i].y);
  ctx.closePath(); ctx.fill();
}
const st0 = H => H.st.len ?? 1;
/** V7 (46): mechas das têmporas (na frente da orelha), afinando em ponta. */
function templeLocks(S, HC, H, inf) {
  if (HC.cos < -0.3) return;
  // V8 G2 (fv 2): a costeleta vira uma faixa escura chapada na ¾ e no perfil (cola na bochecha): só de frente
  if (S.r.face?.fv === 2 && Math.abs(HC.sin) > 0.2) return;
  // V8 P-PIPE: nas demais faces (fv 1/3) a costeleta virava um retângulo/placa sobre o cabelo na altura da orelha em ¾ forte e perfil
  if (Math.abs(HC.sin) > 0.5) return;
  for (const s of [-1, 1]) {
    if (Math.abs(HC.sin) > 0.35 && HC.sin * s < 0) continue;
    const rows = [];
    for (let i = 0; i <= 4; i++) {
      const t = i / 4, y = lerp(0.2, -0.16, t);
      const at = HC.at(y);
      // V8 G2 (fv 2): mecha de têmpora mais fina e menos escura (antes era uma faixa larga e chapada na ¾)
      const f2 = S.r.face?.fv === 2;
      rows.push({ x: s * (at[1] + inf * 0.35 + 0.02), y, z: at[2] * 0.25, hw: f2 ? lerp(0.07 + inf * 0.12, 0.01, t * t) : lerp(0.14 + inf * 0.2, 0.015, t * t), zf: 0.14, zb: 0.14 });
    }
    const o = loftEdges(S, HC, rows);
    const build = loftPath(o, 0.1);
    paintMass(S, HC, H, build, boxOf([...o.L, ...o.R]), { k: S.r.face?.fv === 2 ? 0.5 : 0.9, tips: false });
  }
}

/** V7 Cabelos 3: lóbulos de cacho no contorno (bumps que crescem para fora, mais embaixo; topo liso). */
function curlLobes(pts, dir, HC) {
  const n = pts.length;
  return pts.map((p, i) => {
    const t = i / Math.max(1, n - 1);
    const k = Math.abs(Math.sin(i * 1.15 + 0.6));
    return { ...p, x: p.x + dir * HC.W * 0.03 * k * (0.35 + 0.65 * t) };
  });
}

/** V7 (46): risca do cabelo (do alto até a franja) — o cabelo "sai" da risca, não parece um capacete. */
function toonPart(S, HC, H, inf, x0) {
  const { ctx } = S;
  const pts = [];
  for (let i = 0; i <= 5; i++) { const t = i / 5; const y = lerp(0.5, 0.3, t); pts.push(HC.surf(x0 * lerp(0.6, 1, t), y, 0, 1, inf * 0.95)); }
  if (pts.every(q => q.vis < 0.1)) return;
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgba(deepen(H.col, 0.65), 0.65); ctx.lineWidth = Math.max(S.px * 0.9, HC.W * 0.02);
  ctx.beginPath(); smoothPath(ctx, pts, false, 0.5, true); ctx.stroke();
}

/** V7 (46): sombra de borda dura do cabelo sobre o rosto (multiplicada, recortada na cabeça). */
function toonCast(S, HC, build, dx, dy) {
  const { ctx } = S;
  ctx.save();
  headPath(HC, -0.005)(ctx); ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  ctx.translate(dx, dy);
  build(ctx);
  ctx.fillStyle = rgba(TOON.skinShade, 0.95); ctx.fill();
  ctx.restore();
}

/** Fios desenhados ao longo de linhas 3D (lista de pontos locais por fio). */
function drawStrands(S, HC, H, lines, { width = 1, curly = false } = {}) {
  const { ctx } = S;
  if (S.toon) { // V7 (46): só algumas linhas escuras afiladas separando as mechas (desenho limpo)
    const dark = lines.filter(l => l.tone < 0);
    const step = Math.max(1, Math.ceil(dark.length / 7));
    ctx.lineCap = 'round';
    for (let i = 0; i < dark.length; i += step) {
      const P = dark[i].pts.map(([x, y, z]) => HC.P(x, y, z));
      const m = Math.max(2, Math.ceil(P.length * 0.75));
      ctx.strokeStyle = rgba(deepen(H.col, 0.6), 0.5);
      ctx.lineWidth = Math.max(S.px * 0.8, HC.W * 0.014 * width);
      ctx.beginPath(); smoothPath(ctx, P.slice(P.length - m), false, 0.5, true); ctx.stroke();
    }
    // V7 (C1): reflexos claros finos no alto da cabeça (mechas curvas com brilho) e grisalho (fios brancos)
    const lite = lines.filter(l => l.tone > 0);
    const stepL = Math.max(1, Math.ceil(lite.length / 4));
    ctx.strokeStyle = rgba(H.glow || H.light, 0.75);
    ctx.lineWidth = Math.max(S.px * 0.8, HC.W * 0.012 * width);
    for (let i = 0; i < lite.length; i += stepL) {
      const P = lite[i].pts.map(([x, y, z]) => HC.P(x, y, z));
      ctx.beginPath(); smoothPath(ctx, P.slice(0, Math.max(2, Math.ceil(P.length * 0.6))), false, 0.5, true); ctx.stroke();
    }
    if (H.salt > 0) {
      ctx.strokeStyle = rgba('#f4f5f8', 0.85 * H.salt);
      ctx.lineWidth = Math.max(S.px * 0.9, HC.W * 0.014 * width);
      for (let i = 0; i < lines.length; i += 2) {
        const P = lines[i].pts.map(([x, y, z]) => HC.P(x, y, z));
        ctx.beginPath(); smoothPath(ctx, P, false, 0.5, true); ctx.stroke();
      }
    }
    return;
  }
  const n = lines.length;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const ln = lines[i];
    const P = ln.pts.map(([x, y, z]) => HC.P(x, y, z));
    const tone = ln.tone;
    ctx.strokeStyle = tone > 0 ? rgba(H.light, 0.12 + tone * 0.2) : rgba(H.dark, 0.2 - tone * 0.22);
    ctx.lineWidth = S.px * width * (tone > 0 ? 0.8 + tone * 0.7 : 1.3 - tone * 1.6);
    ctx.beginPath();
    if (curly) {
      ctx.moveTo(P[0].x, P[0].y);
      for (let j = 1; j < P.length; j++) { const a = P[j - 1], b = P[j]; const d = norm(b.x - a.x, b.y - a.y); const m = { x: (a.x + b.x) / 2 - d.y * 0.004 * (j % 2 ? 1 : -1), y: (a.y + b.y) / 2 + d.x * 0.004 * (j % 2 ? 1 : -1) }; ctx.quadraticCurveTo(m.x, m.y, b.x, b.y); }
    } else smoothPath(ctx, P, false, 0.5, true);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- calota
function capPath(S, HC, H, inf, tab, smooth = false) {
  // linha do cabelo visível (arco contínuo)
  const N = 48;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const deg = -180 + i * 360 / N;
    const y = hairlineY(deg, tab);
    const sp = HC.surf(Math.sin(deg * DEG) * 1.05, y, 0, Math.cos(deg * DEG) >= 0 ? 1 : -1, 0);
    // posição real na elipse com o ângulo (não só x): usa param angular
    const at = HC.at(y);
    const x = Math.sin(deg * DEG) * (at[1] + inf * 0.15), z = Math.cos(deg * DEG) * ((Math.cos(deg * DEG) >= 0 ? at[2] : Math.max(0.1, at[3])) + inf * 0.15);
    const p = HC.P(x, y, z);
    const nl = [x / Math.max(0.05, at[1]), z / Math.max(0.05, Math.cos(deg * DEG) >= 0 ? at[2] : Math.max(0.1, at[3]))];
    const wx = HC.Rh[0] * nl[0] + HC.Rh[2] * nl[1], wz = HC.Rh[6] * nl[0] + HC.Rh[8] * nl[1];
    p.vis = (wx * S.pr.sin + wz * S.pr.cos) / (Math.hypot(wx, wz) || 1);
    p.deg = deg;
    void sp;
    pts.push(p);
  }
  // encontra o trecho visível contínuo
  let start = -1;
  for (let i = 0; i < N; i++) if (pts[i].vis > 0 && pts[(i - 1 + N) % N].vis <= 0) { start = i; break; }
  const run = [];
  if (start < 0) { for (const p of pts) if (p.vis > 0) run.push(p); }
  else for (let k = 0; k < N; k++) { const p = pts[(start + k) % N]; if (p.vis <= 0) break; run.push(p); }
  const o = HC.outline(inf);
  const jr = S.randFixed(13);
  const amp = (H.p.tex === 'straight' ? 0.18 : 0.32) * (0.3 + inf) * HC.W / 2;
  if (S.toon) {
    const wild = !smooth && (['messy', 'spiky', 'curls'].includes(H.p.fringe) || H.p.tex !== 'straight'); let a2 = (wild ? 0.2 : 0.1) * HC.W / 2 * (0.5 + inf * 3);
    // V8 G2 (fv 2, afro/crespo): dentes no contorno de trás (serrilhado do topo da nuca) — amplitude menor
    if (S.r.face?.fv === 2 && H.p.tex === 'coily') a2 *= 0.35;
    const L0 = o.L, R0 = o.R;
    o.L = clumpy(o.L, -1, a2, jr, wild ? 0.6 : 0.2); o.R = clumpy(o.R, 1, a2, jr, wild ? 0.6 : 0.2); // V7 (46): mechas
    // V7 Cabelos 3 (fv 2, cachos curtos): lóbulos irregulares no contorno (massa de cachos, não calota lisa)
    if (f2t(S) && C3_CURLS.has(H.st?.id)) { o.L = curlLobes(o.L, -1, HC); o.R = curlLobes(o.R, 1, HC); }
    // V7 face11 (fv 2): perto da linha do cabelo o contorno volta ao da cabeça (sem degrau: a "aba" de boina)
    if (S.r.face?.fv === 2 && wild && run.length >= 2) {
      const yH = run.reduce((s, p) => s + p.y, 0) / run.length, band = HC.W * 0.2;
      const taper = (cl, base) => cl.map((p, i) => { const w = clamp((yH - p.y) / band, 0, 1); return { ...p, x: lerp(p.x, base[i].x, w), y: lerp(p.y, base[i].y, w) }; });
      o.L = taper(o.L, L0); o.R = taper(o.R, R0);
    }
  }
  else { o.L = lumpy(o.L, -1, amp, jr); o.R = lumpy(o.R, 1, amp, jr); }
  if (run.length < 2) return { build: c => { const L = o.L, R = o.R; c.beginPath(); c.moveTo(L[0].x, L[0].y); smoothPath(c, L, false, 0.5, false); smoothPath(c, R.slice().reverse(), false, 0.5, false); c.closePath(); }, o, run };
  // ordena o trecho da esquerda para a direita na tela
  if (run[0].x > run[run.length - 1].x) run.reverse();
  const a = run[0], b = run[run.length - 1];
  const Lup = o.L.filter(p => p.y < a.y - 0.002);
  const Rup = o.R.filter(p => p.y < b.y - 0.002);
  const build = c => {
    c.beginPath();
    c.moveTo(a.x, a.y);
    const left = [a, ...Lup.slice().reverse()];
    smoothPath(c, left, false, 0.4, false);
    const lt = Lup[0] || a, rt = Rup[0] || b;
    c.bezierCurveTo(lt.x, lt.y - Math.abs(rt.x - lt.x) * 0.3, rt.x, rt.y - Math.abs(rt.x - lt.x) * 0.3, rt.x, rt.y);
    smoothPath(c, [...Rup, b], false, 0.4, false);
    smoothPath(c, run.slice().reverse(), false, 0.5, false);
    c.closePath();
  };
  return { build, o, run };
}

function capStrands(S, HC, H, inf, tab, n, backward = false) {
  const r = S.randFixed(31);
  const lines = [];
  const part = H.p.part === 'side' ? 0.35 : 0;
  for (let i = 0; i < n; i++) {
    const deg = -180 + r() * 360;
    const yEnd = hairlineY(deg, tab) - 0.01;
    const pts = [];
    // os fios nascem espalhados perto do topo/redemoinho (não num ponto só) e descem até a linha do cabelo
    const y0 = 0.47 - r() * 0.14, a0 = deg * (0.35 + r() * 0.4) + part * 30;
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const y = lerp(y0, yEnd, t);
      const at = HC.at(y);
      const ang = backward ? deg : lerp(a0, deg, Math.min(1, t * 1.4));
      const x = Math.sin(ang * DEG) * (at[1] + inf) * (t < 0.1 ? t * 10 * 0.3 + 0.7 : 1);
      const zz = Math.cos(ang * DEG) * ((Math.cos(ang * DEG) >= 0 ? at[2] : Math.max(0.15, at[3])) + inf);
      pts.push([x, y, zz]);
    }
    // só desenha fios do lado visível
    const mid = pts[3];
    const nx = HC.Rh[0] * mid[0] + HC.Rh[2] * mid[2], nz = HC.Rh[6] * mid[0] + HC.Rh[8] * mid[2];
    if (nx * S.pr.sin + nz * S.pr.cos < 0.05) continue;
    lines.push({ pts, tone: r() < 0.45 ? -(0.3 + r() * 0.7) : (r() < 0.6 ? 0.2 + r() * 0.8 : -0.1) });
  }
  return lines;
}

// ---------------------------------------------------------------- franjas
function fringePoly(kind, side = 1) {
  const s = side;
  switch (kind) {
    case 'short': return [[-0.85, 0.2], [-0.5, 0.235], [-0.15, 0.22], [0.2, 0.24], [0.55, 0.225], [0.85, 0.2]];
    case 'straight': return [[-0.92, 0.06], [-0.7, 0.115], [-0.45, 0.112], [-0.2, 0.118], [0.05, 0.11], [0.3, 0.116], [0.55, 0.112], [0.75, 0.115], [0.92, 0.06]];
    case 'side': return [[-0.92 * s, 0.05], [-0.65 * s, 0.11], [-0.35 * s, 0.17], [0, 0.22], [0.35 * s, 0.255], [0.7 * s, 0.25], [0.9 * s, 0.2]];
    case 'side_long': return [[-0.92 * s, -0.02], [-0.65 * s, 0.06], [-0.35 * s, 0.12], [0, 0.18], [0.35 * s, 0.23], [0.7 * s, 0.24], [0.9 * s, 0.2]];
    case 'eye': return [[-0.95 * s, -0.12], [-0.7 * s, -0.08], [-0.4 * s, 0.02], [-0.1 * s, 0.12], [0.25 * s, 0.2], [0.6 * s, 0.24], [0.9 * s, 0.2]];
    case 'curtain': return [[-0.95, -0.05], [-0.8, 0.08], [-0.55, 0.19], [-0.2, 0.27], [0, 0.29], [0.2, 0.27], [0.55, 0.19], [0.8, 0.08], [0.95, -0.05]];
    case 'messy': return [[-0.9, 0.12], [-0.72, 0.2], [-0.6, 0.13], [-0.42, 0.21], [-0.25, 0.15], [-0.05, 0.22], [0.12, 0.16], [0.32, 0.22], [0.5, 0.15], [0.68, 0.21], [0.88, 0.13]];
    case 'spiky': return [[-0.9, 0.14], [-0.7, 0.24], [-0.55, 0.12], [-0.35, 0.24], [-0.15, 0.1], [0.05, 0.24], [0.25, 0.11], [0.45, 0.24], [0.65, 0.13], [0.88, 0.2]];
    case 'curls': return [[-0.92, 0.1], [-0.75, 0.17], [-0.55, 0.13], [-0.35, 0.19], [-0.15, 0.14], [0.05, 0.2], [0.25, 0.14], [0.45, 0.19], [0.65, 0.13], [0.85, 0.16]];
    case 'swoop': return [[-0.85, 0.22], [-0.5, 0.27], [-0.1, 0.3], [0.35, 0.3], [0.7, 0.26], [0.9, 0.2]];
    default: return null;
  }
}

function drawFringe(S, HC, H, inf, tab) {
  const kind = H.p.fringe;
  if (!kind || kind === 'none' || kind === 'slick') return;
  if (HC.cos < 0.3) return;
  const side = S.r.seed % 2 ? 1 : -1;
  let poly = fringePoly(kind, side);
  if (!poly) return;
  // V8 G (fv 2 toon): franja de cachos sem as pontas laterais (viravam bloco escuro na têmpora em ¾ e perfil)
  if (f2t(S) && kind === 'curls') poly = poly.filter(([x]) => Math.abs(x) <= 0.7);
  // V9 G9 (fv 2): franja curta em pontas alternadas (mechas com vãos, não faixa escura chapada)
  if (f2t(S) && kind === 'short') poly = [[-0.85, 0.12], [-0.6, 0.22], [-0.38, 0.13], [-0.14, 0.24], [0.1, 0.14], [0.34, 0.23], [0.58, 0.13], [0.85, 0.2]];
  // V7 (46): no toon, menos mechas e maiores (franja de anime), em vez de muitos dentinhos iguais
  if (S.toon && poly.length > 7 && (kind !== 'straight' || f2t(S))) poly = poly.filter((q, i) => i % 2 === 0 || i === poly.length - 1);
  const lift = inf * 0.55 + 0.04;
  const bottom = poly.map(([x, y]) => HC.surf(x * (1 + inf * 0.2), y, lift));
  const top = poly.slice().reverse().map(([x]) => { const deg = Math.asin(clamp(x, -1, 1)) / DEG; return HC.surf(x * 0.98 * (1 + inf * 0.2), Math.max(hairlineY(deg, tab) + 0.06, 0.3), lift); });
  const all = [...bottom, ...top];
  const box = boxOf(all);
  // V7 (46): franja de anime: pontas afiladas com vãos entre as mechas
  const toonLocks = S.toon && (kind !== 'straight' || f2t(S)); // V9 G9: franja reta em fv 2 também vira mechas com vãos
  const rn = S.randFixed(61);
  const notch = toonLocks ? poly.slice(0, -1).map(([x, y], i) => { const [x2, y2] = poly[i + 1]; const mx = (x + x2) / 2 + (rn() - 0.5) * 0.06, my = (y + y2) / 2 + (S.r.face?.fv === 2 ? 0.1 : 0.06) + rn() * 0.05; return HC.surf(mx * (1 + inf * 0.2), my, lift); }) : null; // V9 G9: vãos entre mechas mais fundos em fv 2
  const build = c => {
    c.beginPath();
    if (toonLocks) {
      c.moveTo(bottom[0].x, bottom[0].y);
      for (let i = 1; i < bottom.length; i++) { const n = notch[i - 1], b = bottom[i], a = bottom[i - 1]; c.quadraticCurveTo(lerp(a.x, n.x, 0.6), lerp(a.y, n.y, 0.35), n.x, n.y); c.quadraticCurveTo(lerp(n.x, b.x, 0.4), lerp(n.y, b.y, 0.65), b.x, b.y); }
    } else
    // mechas: pontas arredondadas (curvas pelos pontos), sem serrilhado
    if (kind === 'spiky') { c.moveTo(bottom[0].x, bottom[0].y); for (let i = 1; i < bottom.length; i++) { const a = bottom[i - 1], b = bottom[i]; c.quadraticCurveTo((a.x + b.x) / 2 + (b.y - a.y) * 0.3, (a.y + b.y) / 2 + Math.abs(b.x - a.x) * 0.25, b.x, b.y); } }
    else { c.moveTo(bottom[0].x, bottom[0].y); smoothPath(c, bottom, false, kind === 'messy' || kind === 'curls' ? 0.7 : 0.5, false); }
    smoothPath(c, top, false, 0.5, false);
    c.closePath();
  };
  // sombra da franja na testa
  if (S.toon) toonCast(S, HC, build, HC.W * 0.02, HC.H * 0.035);
  else if (S.detail > 0) {
    const { ctx } = S;
    ctx.save();
    ctx.translate(0, HC.H * 0.03);
    build(ctx);
    ctx.fillStyle = rgba(S.L.skinShadow, 0.25);
    ctx.fill();
    ctx.restore();
  }
  const r = S.randFixed(57);
  const edge = S.toon ? c => { c.beginPath(); c.moveTo(bottom[0].x, bottom[0].y); if (toonLocks) { for (let i = 1; i < bottom.length; i++) { const n = notch[i - 1], b = bottom[i], a = bottom[i - 1]; c.quadraticCurveTo(lerp(a.x, n.x, 0.6), lerp(a.y, n.y, 0.35), n.x, n.y); c.quadraticCurveTo(lerp(n.x, b.x, 0.4), lerp(n.y, b.y, 0.65), b.x, b.y); } } else smoothPath(c, bottom, false, 0.5, false); } : null;
  paintMass(S, HC, H, build, box, { k: 0.8, tips: false, edge, strands: () => {
    if (S.detail < 1) return;
    const lines = [];
    for (let i = 0; i < 18 * S.detail; i++) {
      const j = Math.floor(r() * (poly.length - 1)), t = r();
      const x = lerp(poly[j][0], poly[j + 1][0], t), y = lerp(poly[j][1], poly[j + 1][1], t);
      lines.push({ pts: [[x * 0.95, 0.33, 0.9 + lift], [x, (y + 0.33) / 2, 0.95 + lift], [x, y + 0.01, 0.9 + lift]].map(([a, b]) => [a, b, HC.at(b)[2] * Math.sqrt(Math.max(0, 1 - (a / HC.at(b)[1]) ** 2)) + lift]), tone: r() < 0.5 ? -0.6 : 0.5 });
    }
    drawStrands(S, HC, H, lines, { width: 0.9, curly: kind === 'curls' });
  } });
}

// ---------------------------------------------------------------- massas longas
function backRows(S, HC, H, lenY, inf, opts = {}) {
  const rows = [];
  const top = 0.32;
  const steps = 7;
  const spread = opts.spread ?? 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = lerp(top, lenY, t);
    const sw = sway(S, t);
    let hw, zc, zf, zb;
    if (y > -0.35) { const at = HC.at(y); hw = at[1] + inf; zc = -Math.max(0.2, at[3]) * 0.25; zf = Math.max(0.2, at[3]) * 0.7 + inf * 0.3; zb = Math.max(0.2, at[3]) * 0.75 + inf; }
    else if (S.toon && lenY > -0.65) { const at = HC.at(-0.3), kk = clamp((-0.35 - y) / 0.3, 0, 1); hw = (at[1] + inf) * lerp(0.98, 0.78, kk); zc = -0.3 - 0.1 * kk; zf = 0.3; zb = 0.62 + inf * 0.7; } // V7 (46): nuca (curto) junto da cabeça, sem "rabo" para trás
    else { hw = lerp(0.95 + inf, (1.25 + inf) * spread, clamp((-0.35 - y) / 0.8, 0, 1)) * (y < -1.4 ? lerp(1, 0.85, clamp((-1.4 - y) / 1.5, 0, 1)) : 1); zc = -0.95 - inf * 0.5; zf = 0.18; zb = 0.3 + inf * 0.4; }
    rows.push({ x: sw.x, y: y + sw.y, z: zc + sw.z, hw, zf, zb });
  }
  return rows;
}

function drawBackMass(S, HC, H, lenKey, inf) {
  const lenY = LEN[lenKey];
  if (lenY == null || lenY > -0.3) return;
  const curly = H.p.tex === 'curly' || H.p.tex === 'coily';
  const rows = backRows(S, HC, H, lenY, inf * (curly ? 1.2 : 1), { spread: curly ? 1.25 : 1 });
  const o = loftEdges(S, HC, rows);
  { const jr = S.randFixed(19); const amp = (curly ? 0.012 : 0.005); o.L = lumpy(o.L, -1, amp, jr); o.R = lumpy(o.R, 1, amp, jr); }
  const build = loftPath(o, curly ? 0.35 : 0.2);
  const box = boxOf([...o.L, ...o.R]);
  const r = S.randFixed(11);
  paintMass(S, HC, H, build, box, { sheenY: lerp(box.y0, box.y1, 0.18), strands: () => {
    if (S.detail < 1) return;
    const lines = [];
    const nStr = f2t(S) ? 14 : 40; // V9 G9: menos fios nas costas em fv 2 (sem grade de listras)
    for (let i = 0; i < nStr * S.detail; i++) {
      const u = r() * 2 - 1;
      const pts = rows.map(rw => [rw.x + u * rw.hw * 0.95, rw.y, rw.z - rw.zb * Math.sqrt(Math.max(0, 1 - u * u)) * (HC.cos > 0 ? -0.2 : 1)]);
      lines.push({ pts, tone: r() < 0.5 ? -(0.3 + r() * 0.6) : 0.2 + r() * 0.7 });
    }
    drawStrands(S, HC, H, lines, { curly });
  } });
  if (curly && S.detail > 0 && !S.toon) scallop(S, o, H, r);
}

/** Bordas onduladas/cacheadas. */
function scallop(S, o, H, r) {
  // cachos na borda: pequenos tufos sombreados (não bolinhas chapadas)
  const { ctx } = S;
  for (const side of [o.L, o.R]) for (let i = 1; i < side.length; i++) {
    const a = side[i - 1], b = side[i];
    for (let k = 0; k < 2; k++) {
      const t = (k + r()) / 2; const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t); const rr = 0.003 + r() * 0.003;
      const g = ctx.createRadialGradient(x - rr * 0.3, y - rr * 0.3, 0, x, y, rr);
      g.addColorStop(0, mix(H.light, H.col, 0.5)); g.addColorStop(0.6, H.col); g.addColorStop(1, mix(H.col, H.dark, 0.45));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.fill();
    }
  }
}

/** Mechas laterais caindo na frente (rosto/ombros). */
function drawSideLocks(S, HC, H, lenKey, inf) {
  const lenY = LEN[lenKey];
  if (lenY == null) return;
  const curly = H.p.tex === 'curly' || H.p.tex === 'coily';
  for (const s of [-1, 1]) {
    // lado visível: de frente, os dois; de lado, só o de perto (o de longe some atrás da cabeça)
    const near = HC.sin * s;
    if (Math.abs(HC.sin) > 0.35 && near < 0) continue;
    // V8 P-PIPE: mecha curta (só até a orelha) em ¾ forte/perfil virava uma placa clara retangular sobre o cabelo na altura da orelha; a calota já cobre a têmpora
    if (S.toon && lenY > -0.2 && near > 0 && Math.abs(HC.sin) > 0.5) continue;
    if (HC.cos < -0.3) continue;
    const rows = [];
    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = lerp(S.toon ? 0.26 : 0.18, lenY, t); // C1: no toon a mecha começa dentro da calota (topo afinado)
      const sw = sway(S, t);
      let x, z, hw;
      const wave = H.p.tex === 'straight' ? 0 : Math.sin(t * 9 + s) * 0.05;
      if (y > -0.45) { const at = HC.at(Math.max(-0.4, y)); x = s * (Math.max(at[1], 0.9) + inf * 0.55 - 0.02 + wave); z = at[2] * 0.12; hw = lerp(0.2, 0.16, t) + inf * 0.25; }
      else { x = s * lerp(1.0 + inf * 0.5, 1.4, clamp((-0.45 - y) / 0.6, 0, 1)) + s * wave; z = lerp(0.25, 0.9, clamp((-0.45 - y) / 0.6, 0, 1)); hw = lerp(0.22, 0.08, clamp((-0.45 - y) / Math.max(0.1, -0.45 - lenY), 0, 1)) + inf * 0.15; }
      rows.push({ x: x + sw.x * 0.5, y: y + sw.y, z: z + sw.z * 0.3, hw: hw * (curly ? 1.3 : 1) * (S.toon ? (0.12 + 0.88 * Math.sin(Math.min(1, t * 1.8) * Math.PI / 2)) * (1 - Math.pow(t, 2) * 0.8) : 1), zf: 0.18, zb: 0.18 }); // V7 (46): mecha fina no alto, cheia no meio, ponta fina (C1: o topo afina a zero sob a calota, sem aresta reta)
    }
    const o = loftEdges(S, HC, rows);
    const build = loftPath(o, S.toon ? 0.12 : 0.6);
    const box = boxOf([...o.L, ...o.R]);
    const r = S.randFixed(70 + s);
    paintMass(S, HC, H, build, box, { k: 0.9, strands: () => {
      if (S.detail < 1) return;
      const lines = [];
      for (let i = 0; i < 9 * S.detail; i++) { const u = r() * 2 - 1; lines.push({ pts: rows.map(rw => [rw.x + u * rw.hw * 0.9, rw.y, rw.z + 0.1]), tone: r() < 0.5 ? -0.6 : 0.6 }); }
      drawStrands(S, HC, H, lines, { curly });
    } });
  }
}

/** Corda (dread, trança, rabo fino) ao longo de pontos locais. */
function rope(S, HC, H, pts3, w, { braided = false, locs = false, tone = 0 } = {}) {
  const { ctx } = S;
  const P = pts3.map(([x, y, z]) => HC.P(x, y, z));
  const tw = w * HC.W / 2;
  const tp = P.map((p, i) => ({ x: p.x, y: p.y, l: tw * (i === P.length - 1 ? 0.7 : 1), r: tw * (i === P.length - 1 ? 0.7 : 1) }));
  const col = tone ? shade(H.col, tone) : H.col;
  tubePath(ctx, tp);
  ctx.fillStyle = col; ctx.fill();
  ctx.save(); ctx.clip();
  for (let i = 0; i < tp.length - 1; i++) cylShade(ctx, S, tp[i], tp[i + 1], tw, { k: 0.9, gloss: 0.3 });
  if ((braided || locs) && S.detail > 0) {
    // segmentos (gomos) ao longo da corda
    ctx.strokeStyle = rgba(H.dark, braided ? 0.55 : 0.35); ctx.lineWidth = S.px * (braided ? 1.1 : 0.8);
    let acc = 0;
    for (let i = 0; i < tp.length - 1; i++) {
      const a = tp[i], b = tp[i + 1];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      const d = norm(b.x - a.x, b.y - a.y);
      const step = tw * (braided ? 1.3 : 1.6);
      for (let s = (step - acc % step); s < L; s += step) {
        const x = a.x + d.x * s, y = a.y + d.y * s;
        ctx.beginPath();
        if (braided) { ctx.moveTo(x - d.y * tw, y + d.x * tw); ctx.quadraticCurveTo(x + d.x * tw * 0.8, y + d.y * tw * 0.8, x + d.y * tw, y - d.x * tw); }
        else { ctx.moveTo(x - d.y * tw * 0.9, y + d.x * tw * 0.9); ctx.lineTo(x + d.y * tw * 0.9 + d.x * tw * 0.3, y - d.x * tw * 0.9 + d.y * tw * 0.3); }
        ctx.stroke();
      }
      acc += L;
    }
  }
  ctx.restore();
  tubePath(ctx, tp); outline(ctx, S, col, 0.8);
}

/** Rabo/trança pendurado da nuca (ou de um lado). */
function tailPoints(S, HC, from, lenY, side = 0, n = 7, out = 0) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const sw = sway(S, t * 0.9 + 0.1);
    const y = lerp(from[1], lenY, t);
    const below = y < -0.35;
    const z = below ? lerp(from[2], -1.15, clamp(t * 2, 0, 1)) : lerp(from[2], from[2] - 0.1, t);
    const x = from[0] + side * out * Math.sin(t * Math.PI * 0.5);
    pts.push([x + sw.x, y + sw.y, z + sw.z]);
  }
  return pts;
}

function sphereRows(c, r, n = 6, round = false) {
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI / 2 + Math.PI * i / n;
    const y = c[1] + Math.sin(-a) * r * (round ? 1 : 0.7);
    const hw = Math.max(0.02, Math.cos(a) * r);
    rows.push({ x: c[0], y, z: c[2], hw, zf: hw * 1.2, zb: hw * 1.2 });
  }
  return rows;
}
function drawBlob(S, HC, H, c, r, { curly = false, round = false } = {}) {
  const rows = sphereRows(c, r, 6, round);
  const o = loftEdges(S, HC, rows);
  const build = loftPath(o, 0.5);
  const box = boxOf([...o.L, ...o.R]);
  const rr = S.randFixed(91);
  paintMass(S, HC, H, build, box, { k: 0.9, tips: false, sheenY: lerp(box.y0, box.y1, 0.3), strands: ctx => {
    if (S.detail < 1) return;
    ctx.strokeStyle = rgba(H.dark, 0.4); ctx.lineWidth = S.px * 0.9;
    const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2, R = (box.x1 - box.x0) / 2;
    for (let i = 0; i < 6 * S.detail; i++) { const a0 = rr() * 6.28; ctx.beginPath(); ctx.arc(cx, cy, R * (0.3 + rr() * 0.6), a0, a0 + 1 + rr()); ctx.stroke(); }
  } });
  if (curly && !S.toon) scallop(S, o, H, rr);
}

// ---------------------------------------------------------------- moicano / espetos
function spikes(S, HC, H, kind, which = 'front') {
  const { ctx } = S;
  const list = [];
  if (kind === 'crest') { // V7 Cabelos 3: moicano curto (topo raspado nas laterais), sem filtro de frente/costas
    const lo = f2t(S) ? 0.6 : 1; // V8 G (fv 2 toon): crista baixa, com pontas menores (em ¾ e perfil os espinhos subiam demais)
    for (let i = 0; i <= 7; i++) {
      const a = -0.3 + i * 0.2;
      const y = Math.cos(a) * 0.5, z = Math.sin(a) * -0.95;
      list.push({ base: [0, y * 0.98, z * 0.98], dir: [0, Math.cos(a), -Math.sin(a)], len: (0.2 + 0.05 * Math.sin(i * 1.3)) * lo, w: 0.12 * (lo < 1 ? 0.8 : 1) });
    }
  } else if (kind === 'mohawk') {
    for (let i = 0; i <= 9; i++) {
      const a = -0.35 + i * 0.27; // da testa para a nuca (ângulo sagital)
      const y = Math.cos(a) * 0.5, z = Math.sin(a) * -0.95;
      list.push({ base: [0, y * 0.98, z * 0.98], dir: [0, Math.cos(a), -Math.sin(a) * 1.0], len: 0.55 + 0.15 * Math.sin(i), w: 0.14 });
    }
  } else {
    const r = S.randFixed(5);
    for (let i = 0; i < 14; i++) {
      const az = (r() * 2 - 1) * 2.4, el = 0.3 + r() * 0.9;
      const x = Math.sin(az) * Math.cos(el), z = Math.cos(az) * Math.cos(el), y = Math.sin(el);
      list.push({ base: [x * 0.95, 0.12 + y * 0.36, z * 0.95], dir: [x, y * 1.4, z], len: 0.35 + r() * 0.2, w: 0.16 });
    }
  }
  // ordena por profundidade (de trás para frente); os voltados para trás vão antes da cabeça
  const dirW = d => { const w = [HC.Rh[0] * d[0] + HC.Rh[1] * d[1] + HC.Rh[2] * d[2], 0, HC.Rh[6] * d[0] + HC.Rh[7] * d[1] + HC.Rh[8] * d[2]]; return w[0] * S.pr.sin + w[2] * S.pr.cos; };
  list.sort((a, b) => dirW(a.base) - dirW(b.base));
  for (const sp of list) {
    const facing = dirW(sp.base) >= -0.05;
    if (kind !== 'crest' && (which === 'front') !== facing) continue;
    const b = HC.P(...sp.base);
    const tip = HC.P(sp.base[0] + sp.dir[0] * sp.len, sp.base[1] + sp.dir[1] * sp.len * 0.6, sp.base[2] + sp.dir[2] * sp.len);
    const d = norm(tip.x - b.x, tip.y - b.y);
    const w = sp.w * HC.W / 2;
    ctx.beginPath(); ctx.moveTo(b.x - d.y * w, b.y + d.x * w); ctx.quadraticCurveTo(lerp(b.x, tip.x, 0.6) - d.y * w * 0.5, lerp(b.y, tip.y, 0.6) + d.x * w * 0.5, tip.x, tip.y); ctx.quadraticCurveTo(lerp(b.x, tip.x, 0.6) + d.y * w * 0.5, lerp(b.y, tip.y, 0.6) - d.x * w * 0.5, b.x + d.y * w, b.y - d.x * w); ctx.closePath();
    const g = ctx.createLinearGradient(b.x, b.y, tip.x, tip.y);
    g.addColorStop(0, H.dark); g.addColorStop(0.5, H.col); g.addColorStop(1, H.hi || H.light);
    ctx.fillStyle = g; ctx.fill();
    outline(ctx, S, H.col, 0.7);
  }
}

function buzzTexture(S, HC, build, H, alpha = 0.5) {
  const { ctx } = S;
  build(ctx);
  ctx.fillStyle = rgba(H.col, alpha);
  ctx.fill();
  if (S.detail < 1) return;
  ctx.save(); build(ctx); ctx.clip();
  const r = S.randFixed(3);
  const o = boxOf(HC.outline(0).L.concat(HC.outline(0).R));
  ctx.fillStyle = rgba(H.dark, 0.35);
  for (let i = 0; i < 90 * S.detail; i++) { ctx.fillRect(lerp(o.x0, o.x1, r()), lerp(o.y0 - 0.02, o.y1, r()), S.px * 0.9, S.px * 0.9); }
  ctx.restore();
}

// ---------------------------------------------------------------- dreads / box braids
function ropesSet(S, HC, H, lenKey, inf, front, opts = {}) {
  const lenY = LEN[lenKey] ?? -1.6;
  const r = S.randFixed(17);
  const n = opts.n || 22;
  const items = [];
  for (let i = 0; i < n; i++) {
    let deg = -165 + (330 * i) / (n - 1) + (r() - 0.5) * 8;
    // nada cai sobre o rosto: as mechas do meio da testa vão para as têmporas
    if (Math.abs(deg) < 40) deg = Math.sign(deg || 1) * (40 + Math.abs(deg) * 0.5);
    const c = Math.cos(deg * DEG), sn = Math.sin(deg * DEG);
    const yTop = lerp(0.2, 0.32, r());
    const at = HC.at(yTop);
    const base = [sn * (at[1] + inf * 0.6), yTop, c * ((c >= 0 ? at[2] : at[3]) + inf * 0.6)];
    const isFront = Math.abs(deg) < 95;
    const myLen = lenY + (r() - 0.5) * 0.25;
    const w = (opts.w || 0.13) * (0.85 + r() * 0.3);
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const sw = sway(S, t);
      const y = lerp(yTop, myLen, t);
      let x = base[0], z = base[2];
      if (y < 0.15) {
        const hb = HC.at(Math.max(-0.5, y));
        // pendura por fora do rosto/cabeça (e por cima dos ombros abaixo do queixo)
        const out = (Math.max(hb[1], 0.95) + inf * 0.5 + w * 0.8) * (y < -0.5 ? 1.15 : 1) + (y < -0.6 ? 0.2 : 0);
        x = Math.sign(sn) * Math.max(Math.abs(base[0]), out * Math.max(0.55, Math.abs(sn)));
        z = isFront ? Math.min(Math.max(0.1, c * 0.45), 0.5) + (y < -0.6 ? 0.4 : 0) : Math.min(z, -0.7 - (y < -0.6 ? 0.45 : 0));
      }
      pts.push([x + sw.x, y + sw.y, z + sw.z]);
    }
    const depth = c * S.pr.cos * 0 + (sn * S.pr.sin + c * S.pr.cos);
    items.push({ pts, isFront, depth, w, tone: (r() - 0.5) * 0.25 });
  }
  const sel = items.filter(it => (front ? it.isFront && HC.cos > -0.3 : !it.isFront || HC.cos <= -0.3)).sort((a, b) => a.depth - b.depth);
  for (const it of sel) rope(S, HC, H, it.pts, it.w, { braided: opts.braided, locs: !opts.braided, tone: it.tone });
}

// ---------------------------------------------------------------- API
/** Camada de trás (antes do corpo quando de frente; por cima quando de costas). */
export function drawHairBack(S, HC, H) {
  if (H.p.hidden) return;
  if (S.toon && S.r.face?.fv === 3 && drawHairV3Back(S, HC, H)) return; // V8 G10b (fv 3)
  const p = H.p;
  const inf = H.inf;
  const ex = p.extra;
  if (ex === 'mohawk' || ex === 'spikes') spikes(S, HC, H, ex === 'mohawk' ? 'mohawk' : 'spikes', 'back');
  if (p.back && p.back !== 'none' && ex !== 'boxbraids' && ex !== 'dreads') drawBackMass(S, HC, H, p.back, inf);
  if (ex === 'ponytail' || ex === 'highpony' || ex === 'braid') {
    const from = ex === 'highpony' ? [0, 0.42, -0.75] : [0, 0.12, -(HC.at(0.12)[3] + inf)];
    const pts = tailPoints(S, HC, from, ex === 'braid' ? -1.9 : ex === 'highpony' ? -1.3 : -1.5);
    if (ex === 'braid') rope(S, HC, H, pts, 0.24, { braided: true });
    else ponytail(S, HC, H, pts);
  }
  if (ex === 'pigtails' || ex === 'twinbraids') {
    for (const s of [-1, 1]) {
      if (HC.cos > 0.3) continue; // de frente ficam na camada da frente
      const pts = tailPoints(S, HC, [s * 0.9, 0.05, -0.35], ex === 'twinbraids' ? -1.6 : -1.2, s, 7, 0.25);
      if (ex === 'twinbraids') rope(S, HC, H, pts, 0.2, { braided: true }); else ponytail(S, HC, H, pts, 0.75);
    }
  }
  if (ex === 'bun' || ex === 'manbun') drawBlob(S, HC, H, [0, ex === 'manbun' ? 0.4 : 0.25, -(0.95 + inf)], 0.36, { round: f2t(S) && H.st?.id === 'bun' }); // V7 Cabelos 3: coque com domo redondo
  if (p.tex === 'coily' && (ex === null || ex === 'afro')) afroMass(S, HC, H); // C1: volume redondo do afro (≈1,6x a cabeça)
  if (ex === 'lowbun') drawBlob(S, HC, H, [0, -0.2, -(0.9 + inf)], 0.3); // V7 (C1): coque baixo, preso à nuca
  if (ex === 'sidebraid' && HC.cos <= -0.2) sideBraid(S, HC, H, inf);
  if (ex === 'puff') drawBlob(S, HC, H, [0, 0.48, -0.55], 0.62, { curly: true });
  if (ex === 'dreads' || ex === 'boxbraids') ropesSet(S, HC, H, p.back, inf, false, { braided: ex === 'boxbraids', n: ex === 'boxbraids' ? 30 : 22, w: ex === 'boxbraids' ? 0.09 : 0.14 });
  if (ex === 'dreads_tied') { const pts = tailPoints(S, HC, [0, 0.2, -(HC.at(0.2)[3] + inf)], -1.4); for (let i = -2; i <= 2; i++) rope(S, HC, H, pts.map(([x, y, z], k) => [x + i * 0.06 * (1 + k * 0.3), y, z]), 0.13, { locs: true, tone: i * 0.05 }); }
}

/**
 * V7 (C1): massa do afro: elipse redonda (não cone) atrás da cabeça, com cachos na borda (pequenos círculos
 * sombreados, sem serrilhado). O centro fica atrás do rosto, então de perfil não cobre a cara.
 */
function afroMass(S, HC, H) {
  const c = HC.P(0, 0.3, -0.45);
  const f2 = S.r.face?.fv === 2; // V7 face9: fv 2 afro menos inflado (sem cara de capacete)
  const rx = HC.W * (f2 ? 0.7 : 0.84), ry = HC.W * (f2 ? 0.6 : 0.74);
  // V7 face11 (fv 2, toon): contorno em lóbulos de cacho (raio modulado), não elipse lisa
  const lob = f2 && S.toon;
  const ph = lob ? S.randFixed(97)() * 6.283 : 0;
  const N = 56;
  const build = ctx => {
    ctx.beginPath();
    if (!lob) { ctx.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2); return; }
    for (let i = 0; i <= N; i++) {
      const a = i / N * Math.PI * 2;
      // V9 G9 (fv 2 toon): dentes da nuca reduzidos (silhueta limpa nas costas)
      const A = lob ? 0.012 : 0.055, B = lob ? 0.0 : 0.035;
      const R = 1 + A * Math.sin(9 * a + ph) + B * Math.sin(16 * a + ph * 1.3);
      const x = c.x + Math.cos(a) * rx * R, y = c.y + Math.sin(a) * ry * R;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
  };
  const box = { x0: c.x - rx, x1: c.x + rx, y0: c.y - ry, y1: c.y + ry };
  paintMass(S, HC, H, build, box, { k: 0.9, tips: false, sheenY: lerp(box.y0, box.y1, 0.3), strands: ctx => {
    if (S.detail < 1) return;
    const r = S.randFixed(93);
    for (let i = 0; i < 30 * S.detail; i++) { // cachos: pequenos arcos escuros dentro da borda
      const a = i / (30 * S.detail) * 6.283, R = 0.9 + 0.06 * Math.sin(i * 2.3);
      const x = c.x + Math.cos(a) * rx * R, y = c.y + Math.sin(a) * ry * R, cr = HC.W * (0.035 + r() * 0.02);
      if (f2 && Math.sin(a) > 0.55) continue; // V8 G (fv 2): sem cachos na parte de baixo da nuca (dentes na costas)
      if (f2 && S.toon && Math.abs(Math.cos(a)) < 0.5) continue; // V9 G9 (fv 2): cachos só nas laterais (sem dentes no topo das costas)
      ctx.beginPath(); ctx.arc(x, y, cr, Math.PI * 0.1, Math.PI * 1.2); ctx.strokeStyle = rgba(H.dark, 0.55); ctx.lineWidth = S.px * 0.9; ctx.stroke();
    }
  } });
}

/** V7 (C1): trança lateral (uma só, do lado da cabeça virado para a câmera, descendo sobre o ombro). */
function sideBraid(S, HC, H, inf) {
  const s = S.r.seed % 2 ? 1 : -1;
  const pts = tailPoints(S, HC, [s * (1.0 + inf * 0.4), 0.05, -0.05], -1.75, s, 8, 0.2).map(([x, y, z]) => [x, y, y < -0.35 ? Math.max(z, 0.3) : z]);
  rope(S, HC, H, pts, 0.13, { braided: true });
}

function ponytail(S, HC, H, pts, w = 1) {
  const rows = pts.map(([x, y, z], i) => { const t = i / (pts.length - 1); const hw = (0.12 + Math.sin(t * Math.PI) * 0.22) * w * (1 - t * 0.5); return { x, y, z, hw, zf: hw, zb: hw }; });
  const o = loftEdges(S, HC, rows);
  const build = loftPath(o, 0.8);
  const box = boxOf([...o.L, ...o.R]);
  const r = S.randFixed(23);
  paintMass(S, HC, H, build, box, { k: 0.9, strands: () => {
    if (S.detail < 1) return;
    const lines = [];
    for (let i = 0; i < 10 * S.detail; i++) { const u = r() * 2 - 1; lines.push({ pts: rows.map(rw => [rw.x + u * rw.hw * 0.8, rw.y, rw.z]), tone: r() < 0.5 ? -0.6 : 0.6 }); }
    drawStrands(S, HC, H, lines);
  } });
}

/** Camada da frente: calota, franja, mechas laterais, enfeites do topo. */
export function drawHairFront(S, HC, H) {
  const p = H.p;
  const ex = p.extra;
  if (S.toon && S.r.face?.fv === 3 && drawHairV3Front(S, HC, H)) return; // V8 G10b (fv 3)
  // V7 (C1): afro = massa redonda atrás e calota justa na frente (inflar a calota fazia uma aba de chapéu)
  const afro = p.tex === 'coily' && (ex === null || ex === 'afro');
  const inf = afro ? Math.min(H.inf, S.r.face?.fv === 2 ? 0.12 : 0.2) : H.inf; // V7 face9: fv 2 com calota mais justa
  if (p.line === 'bald' || p.hidden) {
    if (p.line === 'bald' && !p.hidden) baldShine(S, HC);
    return;
  }
  let tab = hairlineTable(p);
  // V7 face11 (fv 2, toon): a linha de trás desce até a nuca (sem "pires" reto de calota sobre o pescoço)
  const NAPE11 = ['curly_short', 'curly_medium', 'medium_wavy', 'messy', 'afro_short', 'sidepart', 'bun', 'curtain_short', 'receding_short', 'bun_messy']; // V7 Cabelos 3: 'pompadour' saiu (fazia talo na nuca) // só os estilos da lista (os outros não mudam)
  if (S.toon && S.r.face?.fv === 2 && NAPE11.includes(H.st?.id)) tab = tab.map(([a, y]) => [a, a >= 118 ? y - 0.1 * clamp((a - 118) / 62, 0, 1) - 0.04 : y]);
  // V9 G9 (fv 2 toon, sem massa de trás): a linha da nuca fica arredondada (sem cunha em V com pele aparecendo atrás do crânio)
  if (S.toon && S.r.face?.fv === 2 && (!p.back || p.back === 'none') && p.line !== 'bald') tab = tab.map(([a, y]) => { const k = clamp((a - 110) / 50, 0, 1); return [a, a >= 110 ? lerp(y, Math.min(y, -0.34), k * k * (3 - 2 * k)) : y]; });
  // V7 face11 (fv 2, toon): linha da testa irregular e suave (leve curva em M, sem reta) e recuo nas têmporas
  // (a orelha aparece, sem aba reta de calota). Fase fixa por ângulo: não gasta aleatório.
  if (S.toon && S.r.face?.fv === 2 && p.line !== 'bald') tab = tab.map(([a, y]) => {
    const fore = a <= 62 ? 0.02 * Math.sin(a / 9 + 1.3) * (1 - a / 90) : 0;
    const temple = a >= 60 && a <= 118 ? 0.035 * Math.sin((a - 60) / 58 * Math.PI) : 0;
    return [a, y + fore + temple];
  });
  // V7 (C1): cabelo curto sem mechas nas laterais sobe nas têmporas: a orelha aparece (as mechas de têmpora cobrem a frente)
  if (S.toon && (!p.sides || p.sides === 'none') && (!p.back || p.back === 'none') && p.line === 'normal' && !(f2t(S) && C3_SMOOTH_T.has(H.st?.id))) tab = tab.map(([a, y]) => [a, a >= 60 && a <= 110 ? y + 0.07 : y]);
  // V7 Cabelos 3 (messy/textured): mesmo recuo da têmpora, mas em rampa (o degrau reto virava emenda no perfil)
  if (f2t(S) && C3_SMOOTH_T.has(H.st?.id) && p.line === 'normal') tab = tab.map(([a, y]) => [a, y + 0.07 * (a >= 60 && a <= 110 ? Math.sin((a - 60) / 50 * Math.PI) : 0)]);
  if (ex === 'undercut' || ex === 'mohawk' || ex === 'buzz' || ex === 'cornrows') {
    // laterais raspadas
    const c = capPath(S, HC, H, 0.02, tab);
    // V7 Cabelos 3 (undercut com franja longa): laterais raspadas (textura leve, sem calota chapada) e moicano curto no topo
    const ucCut = f2t(S) && H.st?.id === 'cyber_undercut';
    buzzTexture(S, HC, c.build, H, ex === 'buzz' ? (p.vol < 0.01 ? 0.32 : 0.55) : (ucCut ? 0.22 : 0.4));
    if (ex === 'buzz') return;
    if (ex === 'cornrows') { cornrows(S, HC, H, c.build); return; }
    if (ex === 'mohawk') { spikes(S, HC, H, 'mohawk', 'front'); return; }
    if (ucCut) { spikes(S, HC, H, 'crest'); drawFringe(S, HC, H, inf, tab); return; }
    // V7 face11 (fv 2): raspado lateral com topo curto, sem a calota subindo até o alto (capacete)
    tab = tab.map(([a, y]) => [a, a > 40 ? (S.toon && S.r.face?.fv === 2 ? Math.max(y, 0.12) : Math.max(y, 0.3)) : y]);
  }
  // V7 Cabelos 3 (fv 2, cabelos longos): calota menos inflada (a inflação criava a aba sobre a testa em ¾ e perfil)
  const capInf = f2t(S) && C3_LONGS.has(H.st?.id) ? Math.min(inf, 0.16) : inf;
  const cap = capPath(S, HC, H, capInf, tab);
  const box = boxOf([...cap.o.L, ...cap.o.R]);
  const curly = p.tex === 'curly' || p.tex === 'coily';
  // V7 (46): calvície em "ferradura" — recorta a coroa (o cabelo fica só nas laterais e na nuca)
  const shoe = ex === 'horseshoe';
  if (shoe) {
    const { ctx } = S;
    const top = HC.outline(inf + 0.05, 1, 0.25);
    ctx.save(); ctx.beginPath();
    ctx.rect(box.x0 - 1, box.y0 - 1, box.x1 - box.x0 + 2, box.y1 - box.y0 + 2);
    ctx.moveTo(top.L[0].x, top.L[0].y); for (const q of top.L) ctx.lineTo(q.x, q.y); for (let i = top.R.length - 1; i >= 0; i--) ctx.lineTo(top.R[i].x, top.R[i].y); ctx.closePath();
    ctx.clip('evenodd');
  }
  // sombra do cabelo na testa/pescoço
  if (S.toon) { if (HC.cos > -0.2) toonCast(S, HC, cap.build, HC.W * 0.02, HC.H * 0.028); }
  else if (S.detail > 0 && HC.cos > -0.2) {
    const { ctx } = S;
    ctx.save(); ctx.globalCompositeOperation = 'source-atop';
    ctx.translate(0, HC.H * 0.025);
    cap.build(ctx);
    ctx.fillStyle = rgba(S.L.skinShadow, 0.28); ctx.fill();
    ctx.restore();
  }
  // V9 G9 (fv 2 toon): casca externa mais escura antes da calota (volume: silhueta acima e ao lado da cabeça)
  // V9 G9: sem casca sob chapéu/capacete (evita halo escuro por fora do chapéu)
  if (f2t(S) && S.detail > 0 && !shoe && HC.cos > -0.2 && (S.r.acc?.hat?.id ?? 'none') === 'none') {
    const shell = capPath(S, HC, H, inf + (C3_CURLS.has(H.st?.id) ? 0.0 : 0.12), tab, true); // V9 G9: casca lisa (sem dentes); cachos curtos com casca fina (sem aba)
    paintMass(S, HC, { ...H, col: mix(H.col, H.dark, 0.45), hi: null }, shell.build, boxOf([...shell.o.L, ...shell.o.R]), { k: 0.55, tips: false });
  }
  paintMass(S, HC, H, cap.build, box, { sheenY: S.toon ? null : lerp(box.y0, box.y1, 0.28), tips: false, ring: S.toon ? { y: 0.4, inf } : null, strands: () => {
    if (S.detail < 1) return;
    const lines = capStrands(S, HC, H, inf, tab, 40 * S.detail, p.fringe === 'slick');
    drawStrands(S, HC, H, lines, { curly });
  } });
  if (shoe) { S.ctx.restore(); baldShine(S, HC); return; }
  if (S.toon && (p.part === 'center' || p.part === 'side') && HC.cos > 0.15 && S.detail > 0) toonPart(S, HC, H, inf, p.part === 'center' ? 0 : (S.r.seed % 2 ? 1 : -1) * 0.38);
  // V7 (46): cabelo curto no toon ganha mechas pontudas nas têmporas (costeleta de anime)
  if (S.toon && (!p.sides || p.sides === 'none') && (!p.back || p.back === 'none') && p.line !== 'receding' && !['undercut', 'mohawk', 'buzz', 'cornrows', 'afro', 'puff'].includes(ex) && st0(H) >= 1) templeLocks(S, HC, H, inf);
  if (curly && S.detail > 0 && !S.toon) scallop(S, { L: cap.o.L.filter(q => q.y < box.y1 - 0.01), R: cap.o.R.filter(q => q.y < box.y1 - 0.01) }, H, S.randFixed(41));
  if (ex === 'quiff' || p.fringe === 'swoop') drawBlob(S, HC, H, [0.1, 0.48, 0.45], 0.42);
  if (ex === 'twinbuns') for (const s of [-1, 1]) drawBlob(S, HC, H, [s * 0.62, 0.5, -0.15], 0.3);
  if (ex === 'topknot' && HC.cos > -2) drawBlob(S, HC, H, [0, 0.62, -0.25], 0.24);
  if (ex === 'spikes') spikes(S, HC, H, 'spikes', 'front');
  drawFringe(S, HC, H, inf, tab);
  if (p.sides && p.sides !== 'none' && ex !== 'dreads' && ex !== 'boxbraids') drawSideLocks(S, HC, H, p.sides, inf);
  if (ex === 'dreads' || ex === 'boxbraids') ropesSet(S, HC, H, p.sides || 'chest', inf, true, { braided: ex === 'boxbraids', n: ex === 'boxbraids' ? 30 : 22, w: ex === 'boxbraids' ? 0.09 : 0.14 });
  if (ex === 'sidebraid' && HC.cos > -0.2) sideBraid(S, HC, H, inf);
  if ((ex === 'pigtails' || ex === 'twinbraids') && HC.cos > 0.3) {
    for (const s of [-1, 1]) {
      const pts = tailPoints(S, HC, [s * 0.95, 0.05, -0.1], ex === 'twinbraids' ? -1.6 : -1.2, s, 7, 0.3).map(([x, y, z]) => [x, y, y < -0.45 ? Math.max(z, 0.5) : z]);
      if (ex === 'twinbraids') rope(S, HC, H, pts, 0.2, { braided: true }); else ponytail(S, HC, H, pts, 0.75);
    }
  }
}

function cornrows(S, HC, H, build) {
  const { ctx } = S;
  ctx.save(); build(ctx); ctx.clip();
  ctx.strokeStyle = rgba(H.col, 0.95); ctx.lineWidth = HC.W * 0.035;
  for (let i = -3; i <= 3; i++) {
    const pts = [];
    for (let k = 0; k <= 8; k++) { const a = -0.3 + k * 0.3; const y = Math.cos(a) * 0.48, z = -Math.sin(a) * 0.98; const at = HC.at(y); pts.push(HC.P(i * 0.13 * at[1] * 1.6, y, z)); }
    ctx.beginPath(); smoothPath(ctx, pts, false, 0.5, true); ctx.stroke();
  }
  ctx.restore();
}

function baldShine(S, HC) {
  const { ctx } = S;
  const p = HC.surf(-0.25, 0.38, 0.02);
  if (p.vis < 0) return;
  const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, HC.W * 0.25);
  g.addColorStop(0, rgba('#ffffff', 0.25)); g.addColorStop(1, rgba('#ffffff', 0));
  // V9 (3.3): só dentro da cabeça (vazava e o contorno virava uma mancha escura atrás dela)
  ctx.save(); ctx.globalCompositeOperation = 'source-atop'; ctx.fillStyle = g; ctx.fillRect(p.x - HC.W * 0.3, p.y - HC.W * 0.3, HC.W * 0.6, HC.W * 0.6); ctx.restore();
}

/** O cabelo de trás deve ser pintado ANTES do corpo nesta vista? */
export function hairBackFirst(HC) { return Math.abs(HC.thh) < 1.05 || Math.abs(HC.thh) > 2 * Math.PI - 1.05; }
export { rng, roundedPoly, loftEdges, loftPath, boxOf, paintMass, sway };
