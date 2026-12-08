// Utilidades de pintura (Canvas2D puro — roda no worker com OffscreenCanvas e na thread principal).
// Cores, caminhos suaves, "tubos" (membros), sombreamento cilíndrico, luz de recorte e oclusão.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => t * t * (3 - 2 * t);

/** PRNG determinístico (mulberry32). */
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---------------------------------------------------------------- cores
const _rgbCache = new Map();
export function rgb(c) {
  let v = _rgbCache.get(c);
  if (v) return v;
  const m = /^#?([0-9a-f]{6})$/i.exec(c || '');
  const s = /^#?([0-9a-f]{3})$/i.exec(c || '');
  let n = 0x888888;
  if (m) n = parseInt(m[1], 16);
  else if (s) n = parseInt(s[1].split('').map(x => x + x).join(''), 16);
  v = [n >> 16 & 255, n >> 8 & 255, n & 255];
  if (_rgbCache.size > 4000) _rgbCache.clear();
  _rgbCache.set(c, v);
  return v;
}
export const hex = ([r, g, b]) => '#' + [r, g, b].map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
export function mix(a, b, t) { const A = rgb(a), B = rgb(b); return hex([lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)]); }
/** amt < 0 escurece, > 0 clareia. */
export function shade(c, amt) {
  const [r, g, b] = rgb(c);
  return amt < 0 ? hex([r * (1 + amt), g * (1 + amt), b * (1 + amt)]) : hex([r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt]);
}
export function rgba(c, a) { const [r, g, b] = rgb(c); return `rgba(${r},${g},${b},${clamp(a, 0, 1).toFixed(3)})`; }
export function lum(c) { const [r, g, b] = rgb(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }
/** Satura/dessatura (amt -1..1). */
export function sat(c, amt) {
  const [r, g, b] = rgb(c); const l = 0.299 * r + 0.587 * g + 0.114 * b;
  return hex([l + (r - l) * (1 + amt), l + (g - l) * (1 + amt), l + (b - l) * (1 + amt)]);
}
/** Escurece puxando o matiz para outra cor (sombras pintadas, não só pretas). */
export function deepen(c, amt, toward = '#2a1630') { return mix(shade(c, -amt * 0.55), toward, amt * 0.45); }

// ---------------------------------------------------------------- vetores 2D
export const v2 = (x, y) => ({ x, y });
export const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
export function norm(x, y) { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; }
export const mid = (a, b, t = 0.5) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

// ---------------------------------------------------------------- caminhos
/** Caminho suave passando pelos pontos (Catmull-Rom → Bézier). */
export function smoothPath(ctx, pts, closed = false, tension = 0.5, move = true) {
  const n = pts.length;
  if (n < 2) return;
  if (move) ctx.moveTo(pts[0].x, pts[0].y);
  const k = tension / 3;
  const P = i => closed ? pts[(i + n) % n] : pts[clamp(i, 0, n - 1)];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    ctx.bezierCurveTo(p1.x + (p2.x - p0.x) * k, p1.y + (p2.y - p0.y) * k, p2.x - (p3.x - p1.x) * k, p2.y - (p3.y - p1.y) * k, p2.x, p2.y);
  }
  if (closed) ctx.closePath();
}
/** Curva que usa os pontos como controle (cantos arredondados). */
export function roundedPoly(ctx, pts, closed = true, move = true) {
  const n = pts.length;
  if (n < 3) { if (move) ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts) ctx.lineTo(p.x, p.y); return; }
  if (closed) {
    const m0 = mid(pts[n - 1], pts[0]);
    if (move) ctx.moveTo(m0.x, m0.y); else ctx.lineTo(m0.x, m0.y);
    for (let i = 0; i < n; i++) { const m = mid(pts[i], pts[(i + 1) % n]); ctx.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y); }
    ctx.closePath();
  } else {
    if (move) ctx.moveTo(pts[0].x, pts[0].y); else ctx.lineTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n - 1; i++) { const m = mid(pts[i], pts[i + 1]); ctx.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y); }
    ctx.lineTo(pts[n - 1].x, pts[n - 1].y);
  }
}
export function ellipsePath(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(1e-4, Math.abs(rx)), Math.max(1e-4, Math.abs(ry)), rot, 0, Math.PI * 2); }

/**
 * "Tubo" contínuo (membro inteiro sem emendas) por pontos { x, y, l, r } (meias-larguras à
 * esquerda/direita da direção), com pontas arredondadas. Devolve os contornos (útil p/ sombras).
 */
export function tubePath(ctx, pts, { capStart = true, capEnd = true } = {}) {
  const n = pts.length;
  const L = [], R = [], D = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let d = norm(b.x - a.x, b.y - a.y);
    if (i > 0 && i < n - 1) {
      const d1 = norm(pts[i].x - a.x, pts[i].y - a.y), d2 = norm(b.x - pts[i].x, b.y - pts[i].y);
      d = norm(d1.x + d2.x, d1.y + d2.y);
    }
    D.push(d);
    const nx = -d.y, ny = d.x;
    L.push({ x: pts[i].x + nx * pts[i].l, y: pts[i].y + ny * pts[i].l });
    R.push({ x: pts[i].x - nx * pts[i].r, y: pts[i].y - ny * pts[i].r });
  }
  ctx.beginPath();
  // início
  const p0 = pts[0], d0 = D[0];
  if (capStart) {
    const rad = (p0.l + p0.r) / 2, k = 0.56;
    const T = { x: p0.x - d0.x * rad, y: p0.y - d0.y * rad };
    ctx.moveTo(R[0].x, R[0].y);
    ctx.bezierCurveTo(R[0].x - d0.x * rad * k, R[0].y - d0.y * rad * k, T.x + d0.y * rad * k, T.y - d0.x * rad * k, T.x, T.y);
    ctx.bezierCurveTo(T.x - d0.y * rad * k, T.y + d0.x * rad * k, L[0].x - d0.x * rad * k, L[0].y - d0.y * rad * k, L[0].x, L[0].y);
  } else { ctx.moveTo(R[0].x, R[0].y); ctx.lineTo(L[0].x, L[0].y); }
  sidePath(ctx, L);
  const pn = pts[n - 1], dn = D[n - 1];
  if (capEnd) {
    const rad = (pn.l + pn.r) / 2, k = 0.56;
    const T = { x: pn.x + dn.x * rad, y: pn.y + dn.y * rad };
    const Ln = L[n - 1], Rn = R[n - 1];
    ctx.bezierCurveTo(Ln.x + dn.x * rad * k, Ln.y + dn.y * rad * k, T.x - dn.y * rad * k, T.y + dn.x * rad * k, T.x, T.y);
    ctx.bezierCurveTo(T.x + dn.y * rad * k, T.y - dn.x * rad * k, Rn.x + dn.x * rad * k, Rn.y + dn.y * rad * k, Rn.x, Rn.y);
  } else ctx.lineTo(R[n - 1].x, R[n - 1].y);
  sidePath(ctx, R.slice().reverse());
  ctx.closePath();
  return { L, R, D };
}
function sidePath(ctx, P) {
  const n = P.length;
  if (n === 1) return;
  if (n === 2) { ctx.lineTo(P[1].x, P[1].y); return; }
  for (let i = 1; i < n - 1; i++) { const m = mid(P[i], P[i + 1]); ctx.quadraticCurveTo(P[i].x, P[i].y, m.x, m.y); }
  ctx.lineTo(P[n - 1].x, P[n - 1].y);
}

// ---------------------------------------------------------------- luz (estilos)
export const LIGHTS = {
  neutral: { light: '#fff3e2', shadow: '#1d1424', skinShadow: '#5a1e16', rim: '#cfe2ff', rimA: 0.45, contrast: 1, ambient: '#2b2236' },
  paranormal: { light: '#ffe9dc', shadow: '#12060a', skinShadow: '#4a0d0c', rim: '#ff2a1a', rimA: 0.85, contrast: 1.25, ambient: '#3a0a0c' },
  warm: { light: '#fff0d0', shadow: '#24120c', skinShadow: '#6a2410', rim: '#ffc27a', rimA: 0.55, contrast: 1.05, ambient: '#3a2414' },
  cold: { light: '#eef6ff', shadow: '#0c1424', skinShadow: '#3a1a2a', rim: '#7ab8ff', rimA: 0.6, contrast: 1.1, ambient: '#142238' },
  soft: { light: '#fff8ef', shadow: '#2a2230', skinShadow: '#6e2e24', rim: '#ffffff', rimA: 0.25, contrast: 0.7, ambient: '#3a3440' },
};

/**
 * Sombreamento cilíndrico ao longo de um segmento A→B (membros, pescoço, dedos):
 * luz frontal levemente à esquerda, terminador escuro à direita, luz refletida na borda.
 * Supõe que o recorte (clip) já está no formato do objeto.
 */
export function cylShade(ctx, S, a, b, halfW, { k = 1, skin = false, gloss = 0, flat = false } = {}) {
  let d = norm(b.x - a.x, b.y - a.y);
  let nx = -d.y, ny = d.x;
  if (nx > 0 || (nx === 0 && ny > 0)) { nx = -nx; ny = -ny; } // n aponta para a esquerda da tela (lado iluminado)
  const w = halfW * 1.15;
  const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
  if (S.toon) { toonShade(ctx, S, cx, cy, nx, ny, w, a, b, { k, skin, gloss }); return; }
  const g = ctx.createLinearGradient(cx + nx * w, cy + ny * w, cx - nx * w, cy - ny * w);
  const L = S.L, c = L.contrast * k;
  const sh = skin ? L.skinShadow : L.shadow;
  g.addColorStop(0, rgba(sh, 0.14 * c));
  g.addColorStop(0.14, rgba(L.light, (flat ? 0.06 : 0.12 + gloss * 0.2) * c));
  g.addColorStop(0.3, rgba(L.light, (flat ? 0.09 : 0.24 + gloss * 0.35) * c));
  g.addColorStop(0.44, rgba(L.light, (0.05 + gloss * 0.1) * c));
  g.addColorStop(0.56, rgba(sh, 0));
  g.addColorStop(0.76, rgba(sh, 0.26 * c));
  g.addColorStop(0.9, rgba(sh, 0.44 * c));
  g.addColorStop(1, rgba(sh, 0.3 * c));
  ctx.fillStyle = g;
  ctx.fillRect(Math.min(a.x, b.x) - w * 2, Math.min(a.y, b.y) - w * 2, Math.abs(b.x - a.x) + w * 4, Math.abs(b.y - a.y) + w * 4);
}

// ---------------------------------------------------------------- V7 (46): estilo Anime/Toon
// Sombra "cel" em 2 tons: a cor base fica limpa no lado da luz e uma faixa de sombra de borda DURA (multiplicada por
// um tom frio/quente — sombra colorida, não preta) cobre o lado oposto; brilho especular estreito nos materiais
// brilhantes; leve luz rebatida na borda da sombra. Referência: anime/"toon shading" (Zelda BotW, Genshin, Ghibli).
export const TOON = {
  // V8 P-PIPE (4.1d): sombra fria ~35% mais escura que a base (cor × tom): roupa azul-acinzentada, pele rosada fria (antes lilás/rosa quente, ~28%)
  shade: '#8085a8', skinShade: '#b38099',
  oldShade: '#9a90b0', oldSkinShade: '#e0a096', // antes da V8 (A/B com PP.cel = false)
  line: 0.8, // força do contorno interno
};
export function toonShade(ctx, S, cx, cy, nx, ny, w, a, b, { k = 1, skin = false, gloss = 0 } = {}) {
  const g = ctx.createLinearGradient(cx + nx * w, cy + ny * w, cx - nx * w, cy - ny * w);
  const tint = S.cel === false ? (skin ? TOON.oldSkinShade : TOON.oldShade) : skin ? TOON.skinShade : (S.L.toonShade || TOON.shade);
  const A = clamp((skin ? 0.85 : 0.75) * k, 0, 1);
  const edge = skin ? 0.6 : 0.57;
  g.addColorStop(0, rgba(tint, 0));
  g.addColorStop(edge - 0.015, rgba(tint, 0));
  g.addColorStop(edge + 0.015, rgba(tint, A));
  g.addColorStop(0.93, rgba(tint, A));
  g.addColorStop(1, rgba(tint, A * 0.7)); // luz rebatida na borda
  const x0 = Math.min(a.x, b.x) - w * 2, y0 = Math.min(a.y, b.y) - w * 2, ww = Math.abs(b.x - a.x) + w * 4, hh = Math.abs(b.y - a.y) + w * 4;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, ww, hh);
  ctx.restore();
  // brilho: faixa clara macia no lado da luz (pele/tecido) ou risco especular duro (couro, metal, seda)
  const gl = clamp(gloss, 0, 1.4);
  const h = ctx.createLinearGradient(cx + nx * w, cy + ny * w, cx - nx * w, cy - ny * w);
  if (gl >= 0.6) {
    const a2 = 0.12 + 0.16 * Math.min(1, gl);
    h.addColorStop(0, rgba('#ffffff', 0)); h.addColorStop(0.19, rgba('#ffffff', 0)); h.addColorStop(0.2, rgba('#ffffff', a2)); h.addColorStop(0.25, rgba('#ffffff', a2)); h.addColorStop(0.26, rgba('#ffffff', 0)); h.addColorStop(1, rgba('#ffffff', 0));
  } else {
    h.addColorStop(0, rgba(S.L.light, 0)); h.addColorStop(0.2, rgba(S.L.light, (skin ? 0.1 : 0.07) * k)); h.addColorStop(0.42, rgba(S.L.light, 0)); h.addColorStop(1, rgba(S.L.light, 0));
  }
  ctx.fillStyle = h;
  ctx.fillRect(x0, y0, ww, hh);
}

/**
 * V7 (46): grava o caminho de `build(ctx)` num Path2D (deslocado por dx, dy). Permite somar a mesma forma deslocada
 * e pintar só a diferença (regra par-ímpar) — a "lua crescente" de sombra do toon.
 */
export function pathOf(build, dx = 0, dy = 0, into = null) {
  const p = into || new Path2D();
  const rec = {
    beginPath() { }, closePath() { p.closePath(); },
    moveTo(x, y) { p.moveTo(x + dx, y + dy); }, lineTo(x, y) { p.lineTo(x + dx, y + dy); },
    quadraticCurveTo(a, b, x, y) { p.quadraticCurveTo(a + dx, b + dy, x + dx, y + dy); },
    bezierCurveTo(a, b, c, d, x, y) { p.bezierCurveTo(a + dx, b + dy, c + dx, d + dy, x + dx, y + dy); },
    arc(x, y, r, s, e, ccw) { p.arc(x + dx, y + dy, r, s, e, ccw); },
    ellipse(x, y, rx, ry, rot, s, e, ccw) { p.ellipse(x + dx, y + dy, rx, ry, rot, s, e, ccw); },
    rect(x, y, w, h) { p.rect(x + dx, y + dy, w, h); },
    arcTo(a, b, c, d, r) { p.arcTo(a + dx, b + dy, c + dx, d + dy, r); },
  };
  build(new Proxy(rec, { get: (t, k) => (k in t ? t[k] : () => { }) }));
  return p;
}
/**
 * V7 (46): sombra toon em "lua crescente": a forma menos ela mesma deslocada para a luz (alto-esquerda) — sombra de
 * borda dura que acompanha o contorno (lado direito e de baixo). Chamar dentro do recorte da forma.
 */
export function toonCrescent(ctx, S, build, box, { fx = 0.16, fy = 0.06, tint = null, alpha = 0.75, minD = 0 } = {}) {
  const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
  const dx = -Math.max(minD, bw * fx), dy = -Math.max(minD * 0.4, bh * fy);
  const p = pathOf(build);
  pathOf(build, dx, dy, p);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = rgba(tint || S.L.toonShade || TOON.shade, alpha);
  ctx.fill(p, 'evenodd');
  ctx.restore();
}

/**
 * Sombra interna (oclusão nas bordas da silhueta): dá volume arredondado sem emendas.
 * build() constrói o caminho; box = {x0,x1,y0,y1} (unidades); blur/dx/dy em unidades.
 */
export function innerShadow(ctx, S, build, box, { blur = 0.01, alpha = 0.45, dx = -0.004, dy = 0.002, color = null } = {}) {
  if (S.toon) { blur *= 0.45; alpha *= 0.32; } // V7 (46): no toon, só um toque de oclusão nas bordas
  const far = 6;
  const pad = blur * 3 + Math.abs(dx) + Math.abs(dy);
  ctx.save();
  build(ctx);
  ctx.clip();
  const m = ctx.getTransform();
  ctx.shadowColor = rgba(color || S.L.shadow, alpha);
  // desfoque limitado em pixels: acima disso o custo cresce e a diferença visual é mínima
  ctx.shadowBlur = Math.min(16, Math.max(0.5, blur * m.a));
  ctx.shadowOffsetX = far * m.a + dx * m.a;
  ctx.shadowOffsetY = dy * m.d;
  ctx.translate(-far, 0);
  build(ctx);
  ctx.rect(box.x0 - pad, box.y0 - pad, box.x1 - box.x0 + pad * 2, box.y1 - box.y0 + pad * 2);
  ctx.fillStyle = '#000';
  ctx.fill('evenodd');
  ctx.restore();
}

/** Luz de recorte (rim) nas bordas laterais do caminho atual (precisa de clip ativo no mesmo caminho). */
export function rimLight(ctx, S, x0, x1, width, k = 1) {
  const L = S.L;
  if (L.rimA <= 0) return;
  if (S.toon) k *= 0.55; // V7 (46)
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, rgba(L.rim, L.rimA * 0.55 * k));
  g.addColorStop(0.14, rgba(L.rim, 0));
  g.addColorStop(0.8, rgba(L.rim, 0));
  g.addColorStop(1, rgba(L.rim, L.rimA * k));
  ctx.lineWidth = width * 2;
  ctx.strokeStyle = g;
  ctx.stroke();
}

/** Contorno fino e escuro (legibilidade em tamanhos pequenos). */
export function outline(ctx, S, color, w = 1) {
  if (S.outline <= 0) return;
  // contorno interno discreto: a silhueta externa ganha o contorno forte no acabamento (painter.finish)
  if (S.cel) { // V8 P-PIPE (4.1d): linha interna de 1 px (menos nos LODs pequenos) na cor da peça 40% mais escura — nunca preto puro
    ctx.lineWidth = S.px * w * S.ilw;
    ctx.strokeStyle = rgba(shade(color, -0.4), S.toon ? 0.88 : 0.7);
    ctx.lineJoin = 'round';
    ctx.stroke();
    return;
  }
  if (S.toon) { // V7 (46): linha de desenho limpa (cor da peça bem escurecida), como num anime
    ctx.lineWidth = S.px * w * (0.75 + 0.7 * S.outline) * TOON.line;
    ctx.strokeStyle = rgba(deepen(color, 0.85, '#1a0e22'), 0.62);
    ctx.lineJoin = 'round';
    ctx.stroke();
    return;
  }
  ctx.lineWidth = S.px * w * (0.6 + 0.6 * S.outline);
  ctx.strokeStyle = rgba(deepen(color, 0.7), 0.34);
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/**
 * Sombra projetada suave (oclusão) do caminho construído por `build()` sobre o que já foi pintado
 * (source-atop: nunca cria alfa fora da silhueta).
 */
export function castShadow(ctx, S, build, { blur = 4, alpha = 0.35, dx = 0, dy = 0, color = '#000000' } = {}) {
  const far = 4000;
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const m = ctx.getTransform();
  ctx.shadowColor = rgba(color, alpha);
  ctx.shadowBlur = blur * S.px;
  ctx.shadowOffsetX = -far * m.a + dx * S.px;
  ctx.shadowOffsetY = dy * S.px;
  ctx.translate(far, 0);
  ctx.beginPath();
  build(ctx);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.restore();
}

/** Preenche o caminho atual com cor base, aplica sombreamento via callback dentro do recorte e contorno. */
export function paintShape(ctx, S, build, color, shadeFn, { line = 1, rim = true, bbox = null } = {}) {
  ctx.beginPath();
  build(ctx);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (shadeFn) shadeFn(ctx);
  if (rim && bbox) { ctx.beginPath(); build(ctx); rimLight(ctx, S, bbox[0], bbox[1], S.rimW); }
  ctx.restore();
  if (line > 0) { ctx.beginPath(); build(ctx); outline(ctx, S, color, line); }
}

/** Caixa horizontal de uma lista de pontos. */
export function xRange(pts) { let a = Infinity, b = -Infinity; for (const p of pts) { if (p.x < a) a = p.x; if (p.x > b) b = p.x; } return [a, b]; }
export function bounds(pts) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; } return { x0, x1, y0, y1 }; }

/** Cria canvas (OffscreenCanvas no worker, <canvas> na página). */
export function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined' && (typeof document === 'undefined')) return new OffscreenCanvas(w, h);
  if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  return new OffscreenCanvas(w, h);
}

/** Textura de pinceladas (granulação pintada) — gerada uma vez. */
let _brush = null;
export function brushTexture() {
  if (_brush) return _brush;
  const N = 160;
  const c = makeCanvas(N, N);
  const g = c.getContext('2d', { willReadFrequently: true });
  const r = rng(1337);
  for (let i = 0; i < 260; i++) {
    const x = r() * N, y = r() * N, len = 6 + r() * 18, ang = -0.9 + r() * 0.5 + (r() < 0.3 ? 1.4 : 0);
    const light = r() < 0.5;
    g.strokeStyle = light ? `rgba(255,248,235,${0.25 + r() * 0.35})` : `rgba(20,10,25,${0.25 + r() * 0.35})`;
    g.lineWidth = 1 + r() * 2.5;
    g.lineCap = 'round';
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.quadraticCurveTo(x + ox + Math.cos(ang) * len * 0.5 + (r() - 0.5) * 4, y + oy + Math.sin(ang) * len * 0.5, x + ox + Math.cos(ang) * len, y + oy + Math.sin(ang) * len);
      g.stroke();
    }
  }
  _brush = c;
  return c;
}
