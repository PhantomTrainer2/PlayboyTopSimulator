// V7 (46): rosto estilo Anime/Toon — o padrão dos personagens. Mesma cabeça 3D (head.js: makeHead/surf/fx) e as
// mesmas opções da receita (formato do olho, cor, sobrancelha, nariz, boca, barba, maquiagem, expressões), mas
// desenhado como um personagem de anime/cartoon "bonito": olhos grandes com íris alta em degradê, pupila, dois
// brilhos e linha de cílios grossa; sobrancelha fina e afilada; nariz mínimo (cunha de sombra + brilho na ponta);
// boca pequena; blush; sombra da pele em 2 tons (borda dura) — referência de estilo e proporção: guias de rosto de
// anime (olhos na metade da cabeça, nariz na metade de baixo, boca a 1/3 abaixo do nariz) e o "toon shading" do
// Zelda BotW/Genshin. Nada copiado de arte de terceiros: tudo é desenhado aqui com Canvas2D.
import { clamp, lerp, mix, shade, rgba, deepen, sat, smoothPath, roundedPoly, TOON } from './util.js';
import { headPath, featureFrame, marksUnder, marksOver, exprExtras, beardRegion } from './head.js';

// [altura aberta, canto externo para cima, pálpebra de baixo, pico da pálpebra (x), prega]  (× meia-largura do olho)
// V7 (C3a4): cada família é uma forma própria — altura, canto externo, pálpebra, pico, prega, tamanho da
// íris (ir), tamanho total (fam), cobertura da pálpebra de cima sobre a íris (cov: 0 = aberto, 1 = fechado
// pela metade) e cílio longo na ponta (flick).
const EYES = {
  almond:     { s: [0.66, 0.2, 0.36, -0.15, 1], fam: 1.0,  ir: 1.0,  cov: 0,    flick: 0 },
  round:      { s: [0.92, 0.0, 0.52, 0, 1],     fam: 1.16, ir: 1.18, cov: 0,    flick: 0 },
  hooded:     { s: [0.52, 0.04, 0.34, 0.1, 0],  fam: 0.98, ir: 0.95, cov: 0.42, flick: 0 },
  monolid:    { s: [0.46, 0.16, 0.3, 0.1, -1],  fam: 0.98, ir: 0.96, cov: 0.12, flick: 0 },
  upturned:   { s: [0.6, 0.55, 0.32, 0.05, 1],  fam: 1.0,  ir: 0.98, cov: 0,    flick: 1 },
  downturned: { s: [0.66, -0.45, 0.4, -0.25, 1], fam: 1.0, ir: 1.0,  cov: 0.08, flick: 0 },
  narrow:     { s: [0.4, 0.1, 0.28, 0, 1],      fam: 0.82, ir: 0.68, cov: 0,    flick: 0 },
  big:        { s: [1.06, 0.06, 0.52, -0.1, 1], fam: 1.3,  ir: 1.28, cov: 0,    flick: 0 },
  deep:       { s: [0.54, 0.06, 0.34, -0.1, 0], fam: 0.92, ir: 0.9,  cov: 0.2,  flick: 0 },
  tired:      { s: [0.5, -0.12, 0.38, -0.2, 1], fam: 0.96, ir: 0.9,  cov: 0.38, flick: 0 },
};
// V7 Z: fv 2 = olhos mais separados ou mais juntos (a receita antiga usa a faixa estreita de antes)
export const toonEyeX = f => (f.fv === 2 ? 0.34 + f.eyeSpacing * 0.28 :0.42 + (f.eyeSpacing - 0.5) * 0.12);
const EYE_Y = -0.035;

/** Pele: sombra em 2 tons (lado oposto à luz e embaixo da mandíbula), brilho macio, blush. Dentro do recorte da cabeça. */
export function shadeToonHead(S, HC) {
  const { ctx } = S;
  const o = HC.outline(0);
  const xl = Math.min(...o.L.map(p => p.x)), xr = Math.max(...o.R.map(p => p.x));
  const top = o.L[0].y - HC.H * 0.1, bot = o.L[o.L.length - 1].y + HC.H * 0.05;
  const W = HC.W, H = HC.H;
  // V7 (46/C3a2): sombra suave do lado oposto à luz (gradiente curto e borda macia; antes o crescente de
  // borda dura deixava uma emenda vertical na testa e na bochecha)
  const sideSh = Math.sign((HC.f.fv >= 2 ? HC.axs : HC.ax?.x) || 1) > 0 ? 1 : -1; // V8 P-FACE (A2a): sinal estável no perfil (fv >= 2)
  const xa = sideSh > 0 ? xl : xr, xb = sideSh > 0 ? xr : xl;
  const gs = ctx.createLinearGradient(xa, 0, xb, 0);
  // V8 G7: sombra em 2 tons com borda mais nítida (cel): claro até 0,62, degrau suave, tom de sombra no lado escuro
  if (HC.f.fv === 2) {
    gs.addColorStop(0, rgba(TOON.skinShade, 0)); gs.addColorStop(0.6, rgba(TOON.skinShade, 0));
    gs.addColorStop(0.64, rgba(TOON.skinShade, 0.26)); gs.addColorStop(0.9, rgba(TOON.skinShade, 0.4)); gs.addColorStop(1, rgba(TOON.skinShade, 0.56));
  } else {
    gs.addColorStop(0, rgba(TOON.skinShade, 0)); gs.addColorStop(0.5, rgba(TOON.skinShade, 0));
    gs.addColorStop(0.78, rgba(TOON.skinShade, 0.22)); gs.addColorStop(1, rgba(TOON.skinShade, 0.5));
  }
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.beginPath();
  headSub(ctx, o, 0, 0);
  ctx.fillStyle = gs;
  ctx.fill();
  ctx.restore();
  // luz macia no alto (testa/maçã do lado iluminado)
  const g = ctx.createRadialGradient(lerp(xl, xr, 0.35), lerp(top, bot, 0.38), 0, lerp(xl, xr, 0.35), lerp(top, bot, 0.38), (xr - xl) * 0.6);
  g.addColorStop(0, rgba(S.L.light, 0.16)); g.addColorStop(1, rgba(S.L.light, 0));
  ctx.fillStyle = g; ctx.fillRect(xl - 0.01, top, xr - xl + 0.02, bot - top);
  if (HC.cos < -0.25) return;
  // blush (bochechas)
  const f = HC.f, E = S.expr;
  const bl = (S.D.fem > 0.6 ? 0.2 : S.D.fem > 0.3 ? 0.13 : 0.07) + (f.makeup.blush || 0) * 0.3 + (E.blush || 0) * 0.45;
  for (const s of [-1, 1]) {
    const p = HC.surf(s * 0.52, -0.17, 0.02);
    if (p.vis < 0.15) continue;
    const fx = clamp(Math.abs(HC.fx(s * 0.52, -0.17)), 0.3, 1);
    const R = W * 0.16;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(HC.rollAng || 0); ctx.scale(fx, 0.55);
    const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    gg.addColorStop(0, rgba('#ff7a7a', bl * p.vis)); gg.addColorStop(1, rgba('#ff7a7a', 0));
    ctx.fillStyle = gg; ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.restore();
  }
}
/** Subcaminho do contorno da cabeça (sem beginPath), deslocado. */
function headSub(c, o, dx, dy) {
  const { L, R } = o;
  const sh = p => ({ x: p.x + dx, y: p.y + dy });
  const L2 = L.map(sh), R2 = R.map(sh);
  c.moveTo(L2[0].x, L2[0].y);
  smoothPath(c, L2, false, 0.5, false);
  const lb = L2[L2.length - 1], rb = R2[R2.length - 1];
  c.quadraticCurveTo((lb.x + rb.x) / 2, Math.max(lb.y, rb.y) + Math.abs(rb.x - lb.x) * 0.22, rb.x, rb.y);
  smoothPath(c, R2.slice().reverse(), false, 0.5, false);
  const lt = L2[0], rt = R2[0];
  c.bezierCurveTo(rt.x, rt.y - Math.abs(rt.x - lt.x) * 0.3, lt.x, lt.y - Math.abs(rt.x - lt.x) * 0.3, lt.x, lt.y);
  c.closePath();
}

// V7 Z (fv 2): exagera o desvio da expressão em relação à neutra (sobrancelhas, sorriso, assimetria, bico).
// No tamanho do token a diferença pequena some: 1,35x deixa as expressões legíveis. Receita antiga (fv 1): não muda.
const NEUTRAL_E = { brows: 0, inner: 0, smile: 0.05, asym: 0, browAsym: 0, sneer: 0, open: 0, wide: 1, low: 0, lid: 1 };
// V7 Z3: ganho por parâmetro (raiva: sobrancelha interna e nariz; espanto/dor: boca e pálpebra)
const AMP_E = { inner: 2.2, sneer: 2.2, open: 1.8, low: 1.6, lid: 1.5, wide: 1.5, brows: 2.4, smile: 2.1 }; // V7 face4: sobrancelha e sorriso mais fortes (só fv 2)
function ampExpr(E) {
  const o = { ...E };
  for (const k in NEUTRAL_E) o[k] = NEUTRAL_E[k] + ((E[k] || 0) - NEUTRAL_E[k]) * (AMP_E[k] || 1.6);
  // V7 face5 (fv 2): separa pares que ficavam parecidos no token (a expressão vem como parâmetros; reconhecida por eles).
  // surpresa: boca em "O" estreita e olhos bem abertos (medo tem boca larga e sobrancelha de dentro para cima)
  if ((E.open || 0) > 0.5 && (E.wide ?? 1) < 0.9 && (E.inner || 0) < 0.5) { o.wide = 0.66; o.open = Math.max(o.open, 0.85); o.lid = Math.max(o.lid, 1.4); o.pupil = 1.1; } // V8 face6: surpresa com íris cheia (medo encolhe)
  // medo (suor): careta larga, sobrancelha de dentro bem para cima
  if ((E.sweat || 0) > 0.6 && (E.inner || 0) > 0.7) { o.wide = o.wide * 1.22; o.inner = o.inner + 0.15; o.brows = o.brows + 0.1; }
  // raiva: sobrancelha em V mais fechada e nariz franzido
  // V8 face6: raiva sem franzir o nariz (isso é do nojo); raiva = sobrancelha em V e dentes cerrados
  if ((E.inner || 0) < -0.8) { o.sneer = Math.min(o.sneer, 0.1); o.brows = o.brows - 0.2; o.smile = -0.9; o.open = 0.05; }
  // deboche: sorriso torto mais marcado
  if ((E.asym || 0) > 0.9 && (E.smile || 0) > 0.4) { o.smile = o.smile + 0.2; o.browAsym = 0.85; } // V8 face6: uma sobrancelha arqueada
  return o;
}

// V9 (fv 2): as 6 expressões fortes (feliz, triste, raiva, surpresa, medo, nojo) e o deboche têm geometria própria
// (olhos, sobrancelhas, boca, cor da pele e marcas) em vez de só ajustar parâmetros. Reconhecidas pelas impressões
// digitais da tabela EXPR (anims.js) — campos que a fala e o piscar não mexem. Receita antiga (fv 1): nada disso.
export function emoOf(E0) {
  if (E0.tears && E0.inner === 0.85 && E0.smile === -0.6) return 'sad';
  if (E0.sweat >= 0.7 && E0.pupil < 1) return 'scared';
  if (E0.sneer === 1) return 'disgusted';
  if (E0.asym === 1 && E0.browAsym === 0.5) return 'smirk';
  if (E0.inner === -1 && !E0.vein) return 'angry';
  if (E0.brows === 0.9) return 'surprised';
  if (E0.smile === 0.9) return 'happy';
  return null;
}
const EMO = {
  happy: { eye: { arc: true }, brow: { lift: -0.12, arch: 0.22, thick: 1.1 }, mouth: 'D', wide: 1.2, tint: null, extras: ['blush'] },
  sad: { eye: { ew: 1.12, open: 1.15, ir: 1.12, pupil: 1.2, tilt: -0.3 }, brow: { inner: -0.8, arch: 0.5, thick: 1.3 }, mouth: 'frown', wide: 0.75, tint: 'sad', extras: ['tear'] },
  angry: { eye: { ew: 0.9, open: 0.45, cov: 0.4, irY: -0.3 }, brow: { inner: 0.6, tilt: 0.25, arch: -0.25, thick: 1.9, lift: 0.05 }, mouth: 'rect', wide: 1.0, tint: 'angry', extras: ['vein'] },
  surprised: { eye: { ew: 1.18, open: 1.35, ir: 0.55, pupil: 0.5 }, brow: { lift: -0.35, arch: 0.45, thick: 1.0 }, mouth: 'O', wide: 0.8, tint: null, extras: [] },
  scared: { eye: { ew: 1.18, open: 1.3, ir: 0.5, pupil: 0.5, tremble: 0.1 }, brow: { lift: -0.25, inner: -0.55, thick: 1.15, tilt: -0.15 }, mouth: 'tense', wide: 1.35, tint: 'pale', extras: ['sweat'] },
  disgusted: { eye: { ew: 1.0, open: 0.4, cov: 0.3, irY: -0.1 }, brow: { inner: 0.35, lift: 0.12, thick: 1.4, tilt: 0.1 }, mouth: 'sneer', wide: 1.0, tint: 'green', extras: ['wrinkle'] },
  smirk: { eye: {}, eyeR: { open: 0.4 }, brow: { lift: 0.14, thick: 1.2 }, browR: { lift: -0.5, arch: 1.0, thick: 1.3 }, mouth: 'smirk', wide: 0.95, tint: null, extras: [] },
};
/** Expressão de tipo emo: sem os parâmetros que o desenho novo substitui (sobrancelha, olho, marcas de lágrima/suor). */
function emoBase(E) { return { ...E, brows: 0, inner: 0, browAsym: 0, sneer: 0, lid: 1, low: 0, tears: 0, sweat: 0, blush: 0, vein: 0, dead: false }; }
/** Ajustes de olho e sobrancelha de um lado do rosto (side > 0 = lado +x; smirk usa o lado oposto). */
function emoOv(d, side) {
  const r = side > 0;
  return { ...d.eye, ...(r ? d.eyeR : null), brow: r && d.browR ? d.browR : d.brow };
}

/** V8 P-FACE (A2a): 0 até ~54° de giro, sobe a 1 no perfil puro (sin de 0,8 a 1). */
const profW = HC => clamp((Math.abs(HC.sin) - 0.8) / 0.2, 0, 1);
/** Rosto toon completo (chamado por head.drawHead no lugar do rosto pintado). */
export function drawToonFace(S, HC, f, E0) {
  const { ctx } = S;
  const emo = f.fv === 2 ? emoOf(E0) : null;
  const d = emo ? EMO[emo] : null;
  const E = d ? emoBase(ampExpr(E0)) : (f.fv === 2 ? ampExpr(E0) : E0);
  const sideFirst = HC.sin > 0 ? -1 : 1;
  ctx.save();
  // V7 face11 (fv 2): o recorte era 0,01 MAIOR que a silhueta pintada (headPath(HC) + traço), e o olho de trás em ¾ passava da borda. fv 2 recorta por dentro do contorno; fv 1 igual.
  headPath(HC, f.fv === 2 ? -0.012 * (1 - profW(HC)) : 0.01)(ctx); ctx.clip(); // V8 P-FACE (A2a): o recuo de 0,012 comia o olho no perfil
  marksUnder(S, HC);
  if (d?.tint) emoTint(S, HC, d.tint);
  if (!S.noHumanNose) toonNose(S, HC, f);
  if (!S.noHumanMouth) (d ? emoMouth(S, HC, f, d) : toonMouth(S, HC, f, E));
  toonAge(S, HC, E);
  for (const s of [sideFirst, -sideFirst]) toonEye(S, HC, s, f, E, d ? emoOv(d, s) : null);
  ctx.restore();
  if (!S.noHumanNose) toonNoseProfile(S, HC, f);
  toonFacialHair(S, HC);
  marksOver(S, HC);
  if (d) emoExtras(S, HC, d);
  exprExtras(S, HC, E);
}

// ---------------------------------------------------------------- expressões fortes (fv 2): boca, cor e marcas
const TINT = { angry: [215, 55, 45, 0.36], sad: [110, 140, 215, 0.24], pale: [238, 246, 255, 0.62], green: [135, 170, 55, 0.34] }; // face10: medo mais pálido (0,5 -> 0,62)
/** Cor da pele pela expressão (só dentro do recorte da cabeça: source-atop não pinta fora do rosto). */
function emoTint(S, HC, key) {
  const { ctx } = S;
  const o = HC.outline(0);
  const xl = Math.min(...o.L.map(p => p.x)), xr = Math.max(...o.R.map(p => p.x));
  const top = o.L[0].y - HC.H * 0.1, bot = o.L[o.L.length - 1].y;
  const [r, g, b, a] = TINT[key];
  const cx = (xl + xr) / 2, cy = (top + bot) / 2;
  const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, (xr - xl) * 0.7);
  gr.addColorStop(0, `rgba(${r},${g},${b},${a})`); gr.addColorStop(0.8, `rgba(${r},${g},${b},${a * 0.8})`); gr.addColorStop(1, `rgba(${r},${g},${b},${a * 0.5})`);
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = gr; ctx.fillRect(xl - 0.05, top - 0.05, xr - xl + 0.1, bot - top + 0.1);
  ctx.restore();
}
/** Boca de cada expressão forte, em coordenadas da cabeça (y para cima). */
function emoMouth(S, HC, f, d) {
  const { ctx } = S;
  if (HC.cos < -0.05) return;
  const my = -0.3, z = 0.065;
  const mw = 0.25 * (0.7 + 0.62 * f.mouthWidth) * d.wide;
  const vis = clamp(HC.cos + 0.15, 0, 1);
  const lineC = mix(deepen(S.skin, 0.85, '#2a0c14'), '#4a1018', 0.5);
  const lw = Math.max(S.px * 2, HC.H * 0.018);
  const P = (x, y) => HC.surf(x, y, z);
  const inside = '#3e0c14', teeth = '#fbf6f0', tongue = '#d9666e';
  const L = P(-mw, my + 0.07), R = P(mw, my + 0.07);
  let path, bandH = 0, tongueAt = null, tongueR = null;
  switch (d.mouth) {
    case 'D': // feliz: boca aberta larga em D, dentes em cima e língua
      path = c => { c.moveTo(L.x, L.y); c.quadraticCurveTo(P(0, my + 0.035).x, P(0, my + 0.035).y, R.x, R.y); c.quadraticCurveTo(P(0, my - 0.2).x, P(0, my - 0.2).y, L.x, L.y); c.closePath(); };
      bandH = 0.05; tongueAt = P(0, my - 0.13); tongueR = [mw * 0.55, HC.H * 0.04];
      break;
    case 'frown': { // triste: boca pequena, cantos para baixo
      const a = P(-mw * 0.8, my - 0.07), b = P(mw * 0.8, my - 0.07), c0 = P(0, my + 0.05);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(c0.x, c0.y, b.x, b.y);
      ctx.strokeStyle = rgba(lineC, 0.95 * vis); ctx.lineWidth = lw * 1.6; ctx.lineCap = 'round'; ctx.stroke();
      return;
    }
    case 'rect': { // raiva: retângulo, dentes cerrados com divisórias
      const tl = P(-mw * 0.9, my + 0.04), tr = P(mw * 0.9, my + 0.04), br = P(mw * 0.9, my - 0.06), bl = P(-mw * 0.9, my - 0.06);
      path = c => { c.moveTo(tl.x, tl.y); c.lineTo(tr.x, tr.y); c.lineTo(br.x, br.y); c.lineTo(bl.x, bl.y); c.closePath(); };
      bandH = 0.045;
      break;
    }
    case 'O': { // surpresa: O grande
      const C = P(0, my - 0.01), T = P(0, my + 0.11), B = P(0, my - 0.12);
      const rx = Math.abs(P(mw, my).x - P(-mw, my).x) / 2 * 0.5, ry = Math.abs(T.y - B.y) / 2;
      path = c => c.ellipse(C.x, C.y, rx, ry, 0, 0, Math.PI * 2);
      tongueAt = P(0, my - 0.07); tongueR = [rx * 0.6, ry * 0.3];
      break;
    }
    case 'tense': { // medo: boca larga e tensa, dentes em cima e embaixo, cantos para baixo
      const a = P(-mw * 1.25, my - 0.03), b = P(mw * 1.25, my - 0.03);
      path = c => { c.moveTo(a.x, a.y); c.quadraticCurveTo(P(0, my + 0.08).x, P(0, my + 0.08).y, b.x, b.y); c.quadraticCurveTo(P(0, my - 0.13).x, P(0, my - 0.13).y, a.x, a.y); c.closePath(); };
      bandH = 0.04;
      break;
    }
    case 'sneer': { // nojo: lábio de cima erguido de um lado, dentes e língua para fora
      const a = P(-mw, my - 0.01), b = P(mw, my + 0.07);
      path = c => { c.moveTo(a.x, a.y); c.quadraticCurveTo(P(0, my + 0.13).x, P(0, my + 0.13).y, b.x, b.y); c.quadraticCurveTo(P(0, my - 0.06).x, P(0, my - 0.06).y, a.x, a.y); c.closePath(); };
      bandH = 0.05;
      tongueAt = P(mw * 0.45, my - 0.1); tongueR = [mw * 0.28, HC.H * 0.03];
      break;
    }
    default: { // deboche: boca fechada, um canto muito alto
      // face10: canto alto mais marcado (0,13 -> 0,2) e covinha (dimple) bem visível no token
      const a = P(-mw, my - 0.02), b = P(mw * 1.05, my + 0.2);
      const c1 = P(0, my - 0.03), c2 = P(0, my - 0.12); // lábios fechados de lado: uma cunha escura, canto alto curvado
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(c1.x, c1.y, b.x, b.y); ctx.quadraticCurveTo(c2.x, c2.y, a.x, a.y); ctx.closePath();
      ctx.fillStyle = inside; ctx.fill(); ctx.strokeStyle = rgba(lineC, 0.95 * vis); ctx.lineWidth = lw * 1.25; ctx.lineJoin = 'round'; ctx.stroke();
      const t = P(mw * 1.22, my + 0.27);
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.quadraticCurveTo(b.x + (t.x - b.x) * 0.2, b.y, t.x, t.y); ctx.lineWidth = lw * 1.4; ctx.stroke();
      const dp = P(mw * 1.02, my + 0.13);
      ctx.beginPath(); ctx.arc(dp.x, dp.y, Math.max(S.px * 1.6, HC.W * 0.035), 0, Math.PI * 2); ctx.fillStyle = rgba(deepen(S.skin, 0.7), 0.7 * vis); ctx.fill();
      return;
    }
  }
  ctx.save();
  ctx.beginPath(); path(ctx); ctx.fillStyle = inside; ctx.fill();
  ctx.clip();
  if (bandH) { // faixa de dentes no topo da boca (medo também tem embaixo); recortada pelo contorno da boca
    const x0 = L.x - HC.W * 0.2, w = R.x - L.x + HC.W * 0.4;
    const yt = P(0, my + 0.03).y;
    ctx.fillStyle = teeth; ctx.fillRect(x0, yt - HC.H * 0.1, w, HC.H * 0.1 + bandH * HC.H);
    if (d.mouth === 'tense') { const yb = P(0, my - 0.11).y; ctx.fillRect(x0, yb - bandH * HC.H, w, HC.H * 0.1 + bandH * HC.H); }
  }
  if (tongueAt) { ctx.fillStyle = tongue; ctx.beginPath(); ctx.ellipse(tongueAt.x, tongueAt.y, tongueR[0], tongueR[1], 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  ctx.beginPath(); path(ctx); ctx.strokeStyle = rgba(lineC, 0.95 * vis); ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke();
  if (d.mouth === 'rect') { // divisórias dos dentes
    ctx.strokeStyle = rgba(lineC, 0.85 * vis); ctx.lineWidth = Math.max(S.px, HC.H * 0.006);
    for (let i = 1; i < 4; i++) { const x = lerp(L.x, R.x, i / 4); ctx.beginPath(); ctx.moveTo(x, P(0, my + 0.04).y); ctx.lineTo(x, P(0, my - 0.005).y); ctx.stroke(); }
  }
}
/** Marcas de emoção grandes e poucas (lágrima, suor, veia, vinco, sorriso) — legíveis no token pequeno. */
function emoExtras(S, HC, d) {
  const { ctx } = S;
  if (HC.cos < 0.2) return;
  const H = HC.H;
  const dropPath = (p, R) => { ctx.beginPath(); ctx.moveTo(p.x, p.y - R * 1.5); ctx.quadraticCurveTo(p.x + R, p.y + R * 0.2, p.x, p.y + R * 0.7); ctx.quadraticCurveTo(p.x - R, p.y + R * 0.2, p.x, p.y - R * 1.5); ctx.closePath(); };
  for (const k of d.extras) {
    if (k === 'blush') {
      for (const s of [-1, 1]) {
        const p = HC.surf(s * 0.55, -0.17, 0.02);
        if (p.vis < 0.15) continue;
        const R = HC.W * 0.2;
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
        g.addColorStop(0, 'rgba(255,80,105,0.6)'); g.addColorStop(1, 'rgba(255,80,105,0)');
        ctx.fillStyle = g; ctx.fillRect(p.x - R, p.y - R, R * 2, R * 2);
      }
    } else if (k === 'tear') {
      for (const s of [-1, 1]) {
        const p = HC.surf(s * 0.33, -0.13, 0.03);
        if (p.vis < 0.2) continue;
        const R = H * 0.075;
        dropPath(p, R); ctx.fillStyle = 'rgba(150,200,255,0.95)'; ctx.fill();
        ctx.strokeStyle = 'rgba(40,80,140,0.7)'; ctx.lineWidth = Math.max(S.px * 0.8, H * 0.006); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(p.x - R * 0.3, p.y - R * 0.2, Math.max(S.px * 0.8, R * 0.22), 0, Math.PI * 2); ctx.fill();
      }
    } else if (k === 'sweat') {
      // face10: gotas maiores (0,1 -> 0,13 H) e mais, uma na têmpora e uma na bochecha (dentro do rosto)
      for (const [x, y] of [[0.6, 0.3], [-0.56, 0.24], [0.74, 0.08]]) {
        const p = HC.surf(x, y, 0.03);
        if (p.vis < 0.15) continue;
        const R = H * 0.13;
        dropPath(p, R); ctx.fillStyle = 'rgba(205,235,255,0.95)'; ctx.fill();
        ctx.strokeStyle = 'rgba(40,70,110,0.7)'; ctx.lineWidth = Math.max(S.px * 0.8, H * 0.006); ctx.stroke();
      }
    } else if (k === 'vein') {
      for (const s of [-1, 1]) {
        const a = HC.surf(s * 0.7, 0.2, 0.03), b = HC.surf(s * 0.8, 0.3, 0.03);
        if (a.vis < 0.3 || b.vis < 0.3) continue;
        const m = HC.surf(s * 0.66, 0.26, 0.03);
        ctx.strokeStyle = 'rgba(200,28,28,0.95)'; ctx.lineWidth = Math.max(S.px * 1.6, H * 0.014); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(m.x, m.y, b.x, b.y); ctx.stroke();
        const c = HC.surf(s * 0.74, 0.14, 0.03);
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(c.x, c.y); ctx.stroke();
      }
    } else if (k === 'wrinkle') { // nojo: vincos no nariz (ponte e laterais)
      const lc = rgba(deepen(S.skin, 0.6), 0.85);
      ctx.strokeStyle = lc; ctx.lineWidth = Math.max(S.px * 1.4, H * 0.01); ctx.lineCap = 'round';
      for (const y of [-0.04, -0.075]) { const a = HC.surf(-0.13, y, 0.03), b = HC.surf(0.13, y, 0.03); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 - H * 0.012, b.x, b.y); ctx.stroke(); }
      for (const s of [-1, 1]) { const a = HC.surf(s * 0.1, -0.08, 0.03), b = HC.surf(s * 0.3, -0.15, 0.03); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
  }
}

// ---------------------------------------------------------------- olhos e sobrancelhas
function toonEye(S, HC, side, f, E, ov = null) {
  const { ctx } = S;
  // V7 face11 (fv 2): o olho de trás em ¾ é puxado para dentro conforme o giro (a borda da silhueta come o canto dele)
  const far = side * HC.sin < 0;
  // V8 P-FACE (A2a): no perfil (|sin| de 0,8 a 1) o olho de perto vai um pouco para o lado (a superfície recua) e fica dentro do contorno
  const ex = toonEyeX(f) * (f.fv === 2 && far ? 1 - 0.3 * Math.abs(HC.sin) : 1) * (f.fv === 2 && !far ? 1 + 0.25 * profW(HC) : 1);
  const p = HC.surf(side * ex, EYE_Y, 0.02);
  if (p.vis < 0.06) return;
  const fxs = HC.fx(side * ex, EYE_Y) * side;
  const afx = Math.abs(fxs);
  if (afx < 0.12) return;
  const fem = S.D.fem;
  let EF = EYES[f.eyes] || EYES.almond;
  // V8 G (fv 2): olhos fechados/estreitos ganham íris maior e menos pálpebra por cima, para ler como olho no token (antes viravam fenda)
  if (f.fv === 2 && EF.s[0] < 0.62) EF = { ...EF, ir: EF.ir * 1.22, cov: EF.cov * 0.6 };
  const shp = EF.s;
  // V7 (C3a4): tamanho por família (grande de anime, redondo, estreito/pequeno de ponto) e tamanho da íris
  // V8 G7 (fv 2): olho proporcional (largura ~20% da cabeça, íris não se tocam); a família grande não passa de 1,12
  const famW = EF.fam;
  // V8 H (fv 2): meia-largura do olho limitada a 20% da meia-largura da cabeça (largura total <= 40% da meia, ~20% da cabeça)
  const ew = f.fv === 2 ? Math.min(HC.W / 2 * 0.2, HC.W / 2 * 0.25 * (0.7 + 0.95 * f.eyeSize) * famW * (1 + 0.06 * fem) * (S.D.age > 0.7 ? 0.95 : 1) * 0.84) * (ov?.ew || 1) : HC.W / 2 * 0.25 * (0.86 + 0.28 * f.eyeSize) * famW * (1 + 0.06 * fem) * (S.D.age > 0.7 ? 0.95 : 1) * (ov?.ew || 1); // V7 Z: fv 2 = tamanho bem mais variado; V7 Z2: +20% de olho (leitura no token)
  const patched = (S.r.acc.mask.id === 'eyepatch_r' && side < 0) || (S.r.acc.mask.id === 'eyepatch_l' && side > 0);
  const outSign = Math.sign(fxs) || 1;
  featureFrame(S, HC, p, afx, outSign);
  // lado da tela para onde aponta o -x local (os brilhos ficam sempre no alto-esquerda da tela)
  const sL = Math.sign((f.fv >= 2 ? HC.axs : HC.ax.x) * outSign) || 1; // V8 P-FACE (A2a): estável no perfil (fv >= 2)
  const sexH = 0.84 + 0.22 * fem;
  let open = clamp(E.lid, 0, 1.35) * (E.blink ? 1 - E.blink : 1);
  if (f.fv === 2 && (E.inner || 0) < -0.3) open *= 0.72; // V7 face4: raiva aperta os olhos (fv 2)
  if (f.fv === 2 && (E.sneer || 0) > 0.4 && (E.inner || 0) > -0.3) open *= 0.8; // nojo: olho semicerrado (fv 2)
  // V7 Z3 (fv 2): pálpebra de cima cobre mais a íris no olhar apertado (raiva, sorriso de olhos, nojo)
  const cov2 = f.fv === 2 ? clamp((E.low || 0) * 0.7 + Math.max(0, -(E.inner || 0)) * 0.25, 0, 0.5) : 0;
  // V7 Z: morto = olhos fechados (antes ficava uma fenda clara); NaN nunca chega ao canvas (erro 'non-finite')
  if (E.dead || !Number.isFinite(open)) open = 0;
  // V7 (C3a3): olhos arregalados de verdade (medo/surpresa) — antes lid 1.3 quase não se via
  if (E.lid > 1.2 && !E.blink) open *= 1 + (E.lid - 1.2) * 2;
  if (E.browAsym && side > 0) open *= 0.9;
  if (f.fv === 2 && (E.asym || 0) > 0.6 && side > 0) open *= 0.72; // V8 face7: deboche, um olho semicerrado
  if (ov?.open != null) open = ov.open * (E.blink ? 1 - E.blink : 1); // V9: expressão forte define a abertura
  const h = ew * shp[0] * sexH * open;
  const tilt = ov?.tilt != null ? ov.tilt * ew : ew * shp[1] * 0.6;
  const low = ew * shp[2] * (0.9 + 0.1 * fem) * (1 - (E.low || 0) * 0.55);
  const pk = ew * shp[3];
  const inner = { x: -ew, y: ew * 0.06 }, outer = { x: ew, y: -tilt };
  const lashC = mix('#1b0f16', deepen(S.r.hair.color, 0.6), 0.25);
  const liner = f.makeup.eyeliner || 0;
  const lw = Math.max(S.px * 1.3, ew * (0.17 + 0.09 * fem + 0.08 * liner) * (shp[4] <= 0 ? 1.2 : 1));
  if (!patched) {
    if (ov?.arc) { // V9: felicidade = olhos fechados em arco ^ ^ (grosso, para o token pequeno)
      ctx.strokeStyle = lashC; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(S.px * 2.4, ew * 0.26);
      ctx.beginPath(); ctx.moveTo(-ew * 0.85, ew * 0.22); ctx.quadraticCurveTo(0, -ew * 1.05, ew * 0.85, ew * 0.22); ctx.stroke();
    } else if (open < 0.12) {
      // fechado: arco de cílios (dormindo/piscando para baixo; sorriso de olhos fechados para cima)
      const happy = (E.smile || 0) > 0.5 && !E.blink && E.closed !== 'sleep';
      ctx.strokeStyle = lashC; ctx.lineCap = 'round'; ctx.lineWidth = lw * 0.9;
      ctx.beginPath(); ctx.moveTo(inner.x, inner.y); ctx.quadraticCurveTo(pk * 0.5, happy ? -ew * 0.45 : ew * 0.3, outer.x, outer.y + ew * 0.05); ctx.stroke();
      if (fem > 0.5) { ctx.lineWidth = lw * 0.5; ctx.beginPath(); ctx.moveTo(outer.x, outer.y + ew * 0.05); ctx.lineTo(outer.x + ew * 0.22, outer.y + (happy ? ew * 0.05 : ew * 0.18)); ctx.stroke(); }
    } else {
      const topCurve = c => c.bezierCurveTo(-ew * 0.62, -h * 1.12, pk + ew * 0.45, -h * 1.1 - tilt * 0.4, outer.x, outer.y);
      const eyePath = c => {
        c.beginPath(); c.moveTo(inner.x, inner.y); topCurve(c);
        c.bezierCurveTo(ew * 0.55, low * 0.95, -ew * 0.45, low * 1.08, inner.x, inner.y);
        c.closePath();
      };
      // esclera
      eyePath(ctx);
      ctx.fillStyle = E.dead ? '#d6d0ca' : '#fbf8f5'; ctx.fill();
      ctx.save(); ctx.clip();
      // íris alta (o topo some sob a pálpebra), degradê escuro em cima → claro embaixo, aro escuro
      const gaze = S.gaze || { x: 0, y: 0 };
      const cross = E.cross ? (side > 0 ? 0.35 : -0.35) : 0;
      const rx = ew * (0.5 + 0.06 * fem) * EF.ir * (E.dead ? 0.92 : 1) * (ov?.ir ?? 1);
      const ry = rx * 1.14;
      const ix = (gaze.x + cross) * ew * 0.32 * outSign + ew * 0.02 + (ov?.tremble || 0) * ew;
      const iy = (-h * 0.92 + low) * 0.5 + ry * 0.1 + gaze.y * ew * 0.15 + (ov?.irY || 0) * ew;
      const col = E.dead ? sat(f.eyeColor, -0.6) : f.eyeColor;
      const gi = ctx.createLinearGradient(0, iy - ry, 0, iy + ry);
      gi.addColorStop(0, deepen(col, 0.8)); gi.addColorStop(0.42, shade(col, -0.12)); gi.addColorStop(0.75, col); gi.addColorStop(1, shade(sat(col, 0.15), 0.42));
      ctx.fillStyle = gi;
      ctx.beginPath(); ctx.ellipse(ix, iy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = rgba(deepen(col, 0.9, '#120814'), 0.85); ctx.lineWidth = Math.max(S.px * 0.8, rx * 0.12);
      ctx.beginPath(); ctx.ellipse(ix, iy, rx * 0.95, ry * 0.95, 0, 0, Math.PI * 2); ctx.stroke();
      // pupila
      const pu = (ov?.pupil ?? (E.pupil || 1)) * (E.dead ? 1.2 : 1);
      ctx.fillStyle = mix(deepen(col, 0.95, '#0a0508'), '#0a0608', 0.6);
      ctx.beginPath(); ctx.ellipse(ix, iy + ry * 0.06, rx * 0.4 * pu, ry * 0.46 * pu, 0, 0, Math.PI * 2); ctx.fill();
      // sombra da pálpebra de cima sobre o olho
      const gl = ctx.createLinearGradient(0, -h * 1.15, 0, -h * 0.05 + low * 0.2);
      gl.addColorStop(0, rgba('#3a1830', 0.55)); gl.addColorStop(0.55, rgba('#3a1830', 0.18)); gl.addColorStop(1, rgba('#3a1830', 0));
      ctx.fillStyle = gl; ctx.fillRect(-ew * 1.2, -h * 1.3, ew * 2.4, h * 1.3 + low);
      // brilhos (grande no alto, pequeno embaixo, do mesmo lado da tela nos dois olhos)
      if (!E.dead) {
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        const bigK = f.fv === 2 ? 1.22 : 1; // V8 G4 (fv 2): brilho principal um pouco maior (olho de anime)
        ctx.beginPath(); ctx.ellipse(ix - sL * rx * 0.34, iy - ry * 0.36, Math.max(S.px * 0.8, rx * 0.3 * bigK), Math.max(S.px * 0.7, ry * 0.24 * bigK), -0.45 * sL, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)';
        ctx.beginPath(); ctx.arc(ix + sL * rx * 0.36, iy + ry * 0.36, Math.max(S.px * 0.5, rx * 0.12), 0, Math.PI * 2); ctx.fill();
      }
      // V7 (C3a4): pálpebra caída cobre a parte de cima da íris (encapuzado, cansado, fundo); linha da dobra
      const covK = ov?.cov != null ? ov.cov : Math.max(EF.cov, cov2);
      if (covK > 0) {
        const cutY = -h * 1.1 + (h * 1.1 + low) * covK;
        const cg = ctx.createLinearGradient(0, cutY - ew * 0.2, 0, cutY + ew * 0.1);
        cg.addColorStop(0, rgba(deepen(S.skin, 0.9), 0.5)); cg.addColorStop(1, rgba(S.skin, 1));
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.moveTo(-ew * 1.4, -h * 1.8); ctx.lineTo(ew * 1.4, -h * 1.8); ctx.lineTo(ew * 1.4, cutY + tilt * 0.5);
        ctx.quadraticCurveTo(0, cutY + ew * 0.12, -ew * 1.4, cutY - ew * 0.02); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba(lashC, 0.7); ctx.lineWidth = Math.max(S.px * 1.1, lw * 0.5); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-ew * 0.9, cutY - ew * 0.02); ctx.quadraticCurveTo(0, cutY + ew * 0.12, ew * 1.1, cutY + tilt * 0.5); ctx.stroke();
      }
      ctx.restore();
      // linha dos cílios: fina no canto de dentro, grossa no terço de fora (+ "asinha" no feminino/delineado)
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = lashC;
      ctx.lineWidth = lw * 0.55;
      ctx.beginPath(); ctx.moveTo(inner.x, inner.y); topCurve(ctx); ctx.stroke();
      ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(-ew * 0.3, -h * 1.06); ctx.bezierCurveTo(pk * 0.5 + ew * 0.1, -h * 1.1, pk + ew * 0.55, -h * 1.02 - tilt * 0.4, outer.x, outer.y); ctx.stroke();
      if (fem > 0.5 || liner > 0.3 || EF.flick) {
        // V7 (C3a4): cílio longo na ponta (puxado/grande) além do "asinha" do feminino
        const fl = ew * (0.22 + 0.18 * liner + (EF.flick ? 0.34 : 0));
        ctx.fillStyle = lashC;
        ctx.beginPath(); ctx.moveTo(outer.x - ew * 0.25, outer.y - lw * 0.55); ctx.quadraticCurveTo(outer.x + fl * 0.4, outer.y - lw * 0.6, outer.x + fl, outer.y - fl * 0.55); ctx.quadraticCurveTo(outer.x + fl * 0.3, outer.y + lw * 0.3, outer.x - ew * 0.1, outer.y + lw * 0.45); ctx.closePath(); ctx.fill();
        if (S.detail > 0) { ctx.lineWidth = lw * 0.35; for (const t of [0.35, 0.62]) { const x = lerp(-ew * 0.2, outer.x, t), y = lerp(-h * 1.06, outer.y, t * t) - lw * 0.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + ew * 0.08, y - ew * 0.1, x + ew * 0.18, y - ew * 0.16); ctx.stroke(); } }
      }
      // cílios de baixo (só a metade de fora, finos)
      ctx.strokeStyle = rgba(lashC, 0.55); ctx.lineWidth = Math.max(S.px * 0.7, lw * 0.28);
      ctx.beginPath(); ctx.moveTo(ew * 0.05, low * 1.0); ctx.quadraticCurveTo(ew * 0.6, low * 0.92, outer.x * 0.98, outer.y + ew * 0.05); ctx.stroke();
      // prega da pálpebra
      if (shp[4] > 0 && S.detail > 0) {
        ctx.strokeStyle = rgba(deepen(S.skin, 0.55), 0.45); ctx.lineWidth = Math.max(S.px * 0.7, lw * 0.3);
        ctx.beginPath(); ctx.moveTo(-ew * 0.45, -h * 1.12 - ew * 0.24); ctx.quadraticCurveTo(pk + ew * 0.2, -h * 1.3 - ew * 0.3, outer.x * 0.85, outer.y - ew * 0.3); ctx.stroke();
      }
      if (f.makeup.shadow) {
        ctx.save(); ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = rgba(f.makeup.shadow, 0.55);
        ctx.beginPath(); ctx.moveTo(inner.x, inner.y - h * 0.5); ctx.bezierCurveTo(-ew * 0.5, -h - ew * 0.55, ew * 0.6, -h - ew * 0.55, outer.x + ew * 0.1, outer.y - ew * 0.1); ctx.bezierCurveTo(ew * 0.5, -h * 1.12, -ew * 0.5, -h * 1.12, inner.x, inner.y - h * 0.5); ctx.fill();
        ctx.restore();
      }
    }
    // olheiras (idade/cansaço)
    const bags = (S.r.marks.includes('bags') ? 1 : 0) + Math.max(0, S.D.age - 0.6) * 1.6 + (f.eyes === 'tired' ? 0.6 : 0);
    if (bags > 0.15 && (S.detail > 0 || f.fv === 2)) { // V7 Z: fv 2 mostra olheiras no token
      ctx.strokeStyle = rgba(deepen(S.skin, 0.5), 0.35 * Math.min(1, bags)); ctx.lineWidth = Math.max(S.px * 0.7, lw * 0.28);
      ctx.beginPath(); ctx.moveTo(-ew * 0.6, low + ew * 0.32); ctx.quadraticCurveTo(0, low + ew * 0.55, ew * 0.6, low + ew * 0.22); ctx.stroke();
    }
  }
  // sobrancelha (no mesmo referencial do olho; não acompanha o piscar)
  toonBrow(S, side, f, E, ew, shp, sexH, lw, ov?.brow);
  ctx.restore();
}

function toonBrow(S, side, f, E, ew, shp, sexH, lw, bov = null) {
  const { ctx } = S;
  if (f.brows === 'none') return;
  const style = f.brows;
  const fem = S.D.fem;
  // V7 (C3a4): formas bem distintas — grossa e reta, fina e arqueada, anguladas (cauda caindo), falhada, cerrada
  // V7 face4 (fv 2): expressão nas sobrancelhas — raiva = V grosso e baixo; surpresa = arco alto; medo = cantos internos para cima
  const v2 = f.fv === 2;
  const angry = v2 && (E.inner || 0) < -0.3 ? 1 : 0, surp = v2 && (E.brows || 0) > 0.5 && (E.inner || 0) < 0.6 ? 1 : 0, fear = v2 && (E.inner || 0) > 0.6 && (E.brows || 0) > 0.3 ? 1 : 0;
  // V8 G7 (fv 2): sobrancelha mais fina e em arco (antes grossa e colada nos olhos)
  const thick = (V2_BROW_THICK[style] ?? (style === 'thick' || style === 'bushy' ? 1.9 : style === 'thin' ? 0.42 : style === 'straight' ? 1.25 : 1)) * (0.75 + 0.5 * f.browThick) * (1.22 - 0.4 * fem) * (v2 ? 0.9 : 1) * (1 + 0.55 * angry) * (bov?.thick ?? 1);
  const arch = (V2_BROW_ARCH[style] ?? (style === 'arched' ? 0.46 : style === 'straight' ? 0 : style === 'angled' ? 0.22 : 0.12)) * ew + surp * 0.6 * ew + (bov?.arch || 0) * ew; // V7 face5: arco alto da surpresa (era 0,32)
  const asym = (E.browAsym || 0) * (side > 0 ? 1 : -0.2);
  const lift = (-((E.brows || 0) * 0.32 + asym * 0.25) + (bov?.lift || 0)) * ew;
  const innerL = -(E.inner || 0) * 0.34 * ew * (angry ? 2.1 : fear ? 1.9 : 1) + (bov?.inner || 0) * ew; // V7 face5: raiva e medo com sobrancelha de dentro mais marcada
  const base = -(ew * shp[0] * sexH + ew * 0.62) + lift;
  const xs = [-ew * 1.02, -ew * 0.35, ew * 0.4, ew * 1.12];
  const tl = ((V2_BROW_TILT[style] || 0) + (bov?.tilt || 0)) * ew; // V7 Z: ponta de dentro para cima (preocupada) ou para baixo (raiva)
  const ys = [base + ew * 0.08 + innerL + tl, base - arch * 0.85 + innerL * 0.55 + tl * 0.5, base - arch + innerL * 0.15, base + ew * 0.16 + (style === 'angled' ? ew * 0.3 : 0) - tl * 0.35];
  const hw = [0.1, 0.12, 0.085, 0.03].map(v => v * ew * thick);
  const up = xs.map((x, i) => ({ x, y: ys[i] - hw[i] }));
  const dn = xs.map((x, i) => ({ x, y: ys[i] + hw[i] * 0.8 }));
  ctx.fillStyle = S.browColor;
  ctx.beginPath();
  smoothPath(ctx, up, false, 0.5, true);
  smoothPath(ctx, dn.slice().reverse(), false, 0.5, false);
  ctx.closePath();
  ctx.fill();
  if (style === 'scarred' && side < 0) { ctx.strokeStyle = S.skin; ctx.lineWidth = ew * 0.12; ctx.beginPath(); ctx.moveTo(xs[1] + ew * 0.25, ys[1] - ew * 0.25); ctx.lineTo(xs[1] + ew * 0.32, ys[1] + ew * 0.25); ctx.stroke(); }
  void lw;
}

// ---------------------------------------------------------------- nariz e boca
// V7 Z (fv 2): tamanho do nariz (comprimento e largura) por formato; sobrancelhas novas; boca
const NOSE_V2 = { straight: { len: 1, w: 1 }, button: { len: 0.8, w: 0.95 }, wide: { len: 0.95, w: 1.5 }, aquiline: { len: 1.35, w: 0.9 }, snub: { len: 0.6, w: 1 }, broad: { len: 0.9, w: 1.6 }, pointed: { len: 1.1, w: 0.6 }, crooked: { len: 1, w: 1.05 } };
const V2_BROW_THICK = { bold: 2.3, sharp: 1.5, worried: 0.9 };
const V2_BROW_ARCH = { bold: 0.3, worried: 0.05, sharp: 0.02 };
const V2_BROW_TILT = { worried: -0.28, sharp: 0.3 };
function noseLen(f) { if (f.fv === 2) return 0.21 * (0.85 + 0.3 * f.noseSize) * (NOSE_V2[f.nose]?.len ?? 1); return 0.16 * (0.85 + 0.3 * f.noseSize) * (f.nose === 'snub' ? 0.72 : f.nose === 'button' ? 0.82 : f.nose === 'aquiline' ? 1.12 : f.nose === 'broad' ? 0.85 : 1); }
function toonNose(S, HC, f) {
  const { ctx } = S;
  if (HC.cos < 0.05) return;
  const len = noseLen(f);
  const nw = f.fv === 2 ? (0.85 + 0.35 * f.noseWidth) * (NOSE_V2[f.nose]?.w ?? 1) : (0.85 + 0.35 * f.noseWidth) * (f.nose === 'wide' || f.nose === 'broad' ? 1.3 : f.nose === 'pointed' ? 0.8 : 1);
  const crook = f.nose === 'crooked' ? 0.05 : 0;
  const zf = HC.at(-0.12)[2];
  const sR = Math.sign(HC.f.fv >= 2 ? HC.axs : HC.ax.x) || 1; // V8 P-FACE (A2a): estável no perfil (fv >= 2) // lado da tela oposto à luz, em x local
  const ty = -0.165 + (f.nose === 'button' ? 0.02 : 0);
  const T = HC.P(crook, ty, zf + len);
  const B1 = HC.surf(sR * 0.1 * nw + crook, ty - 0.03, 0.02), B2 = HC.surf(sR * 0.035 + crook * 0.5, -0.04, 0.03);
  const vis = clamp(HC.cos, 0, 1);
  // cunha de sombra do lado oposto à luz (o "nariz de anime")
  ctx.save(); ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = rgba(TOON.skinShade, 0.95 * vis);
  ctx.beginPath(); ctx.moveTo(B2.x, B2.y); ctx.quadraticCurveTo(lerp(B2.x, T.x, 0.6) + (B1.x - T.x) * 0.15, lerp(B2.y, T.y, 0.6), T.x, T.y); ctx.quadraticCurveTo(lerp(T.x, B1.x, 0.5), lerp(T.y, B1.y, 0.5) + HC.H * 0.012, B1.x, B1.y); ctx.quadraticCurveTo(lerp(B1.x, B2.x, 0.5) + sR * HC.W * 0.02, lerp(B1.y, B2.y, 0.5), B2.x, B2.y); ctx.fill();
  ctx.restore();
  // linha de baixo da ponta (narinas sugeridas) e brilho na ponta
  const n0 = HC.surf(-sR * 0.05 * nw + crook, ty - 0.03, 0.03), n1 = HC.surf(sR * 0.08 * nw + crook, ty - 0.035, 0.03);
  ctx.strokeStyle = rgba(deepen(S.skin, 0.7), 0.45 * vis); ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.008); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(n0.x, n0.y); ctx.quadraticCurveTo(T.x, T.y + HC.H * 0.022, n1.x, n1.y); ctx.stroke();
  ctx.fillStyle = rgba('#ffffff', 0.35 * vis);
  ctx.beginPath(); ctx.ellipse(T.x - sR * HC.W * 0.03, T.y - HC.H * 0.008, HC.W * 0.03, HC.H * 0.012, 0, 0, Math.PI * 2); ctx.fill();
}
function toonNoseProfile(S, HC, f) {
  const prof = Math.abs(HC.sin);
  if (!(prof > 0.72 && HC.cos > -0.2)) return;
  const { ctx } = S;
  const len = noseLen(f) * 1.05;
  const zf = HC.at(-0.12)[2];
  const ty = -0.165 + (f.nose === 'button' ? 0.025 : 0);
  const B = HC.P(0, 0.0, zf * 0.93), M = HC.P(0, -0.09, zf + len * (f.nose === 'aquiline' ? 0.75 : 0.5)), T = HC.P(0, ty, zf + len), base = HC.P(0, ty - 0.04, zf * 0.94);
  ctx.beginPath(); ctx.moveTo(B.x, B.y); ctx.quadraticCurveTo(M.x, M.y, T.x, T.y); ctx.quadraticCurveTo(lerp(T.x, base.x, 0.4), base.y, base.x, base.y); ctx.closePath();
  ctx.fillStyle = S.skin; ctx.fill();
  ctx.strokeStyle = rgba(deepen(S.skin, 0.85, '#1a0e22'), 0.6); ctx.lineWidth = Math.max(S.px * 0.9, HC.H * 0.008);
  ctx.beginPath(); ctx.moveTo(lerp(B.x, M.x, 0.5), lerp(B.y, M.y, 0.5)); ctx.quadraticCurveTo(M.x, M.y, T.x, T.y); ctx.quadraticCurveTo(lerp(T.x, base.x, 0.4), base.y, base.x, base.y); ctx.stroke();
}

// V8 face7 (fv 2): lábio superior erguido (nojo/desprezo) — vale para boca aberta e fechada
function sneerLip(S, HC, my, z, mw, vis, lineC, E) {
  const { ctx } = S;
  const snr = E.sneer || 0;
  if (snr <= 0.4) return;
  ctx.strokeStyle = rgba(lineC, 0.9 * vis); ctx.lineWidth = Math.max(S.px * 1.6, HC.H * 0.014); ctx.lineCap = 'round';
  const a = HC.surf(-mw * 0.6, my + 0.07 * snr, z + 0.02), b = HC.surf(0, my + 0.1 * snr, z + 0.02), c = HC.surf(mw * 0.6, my + 0.07 * snr, z + 0.02);
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y, c.x, c.y); ctx.stroke();
}

function toonMouth(S, HC, f, E) {
  const { ctx } = S;
  if (HC.cos < -0.05) return;
  const fem = S.D.fem;
  const my = -0.3;
  const mw = 0.25 * (f.fv === 2 ? 0.7 + 0.62 * f.mouthWidth : 0.84 + 0.32 * f.mouthWidth) * (E.wide || 1) * ({ wide: 1.2, small: 0.82, thin: 1, heart: 0.9, full: 1.06, pout: 0.9, grin: 1.3 }[f.mouth] || 1);
  let smile = E.smile || 0, open = E.open || 0; const asym = E.asym || 0;
  if (f.mouth === 'grin') { smile = Math.max(smile, 0.55); open = Math.max(open, 0.16); } // V7 Z: sorriso largo mostra dentes
  const z = 0.045;
  const cy = s => my + smile * (f.fv === 2 ? 0.065 : 0.04) + (s > 0 ? asym * (f.fv === 2 ? 0.09 : 0.03) : -asym * (f.fv === 2 ? 0.02 : 0.006)); // V8 face6: canto torto marcado no fv 2 // V7 face4: cantos da boca mais marcados no fv 2
  const L = HC.surf(-mw * (1 + Math.max(0, smile) * 0.08), cy(-1), z * 0.5), R = HC.surf(mw * (1 + Math.max(0, smile) * 0.08), cy(1), z * 0.5);
  const vis = clamp(HC.cos + 0.15, 0, 1);
  const lineC = mix(deepen(S.skin, 0.85, '#2a0c14'), '#5a1820', 0.45);
  const lipC = f.makeup.lipstick || f.lipColor || '';
  if (open > 0.08 && S.r.face.fv === 2 && open > 0.45 && (E.wide || 1) < 0.9) {
    // V7 Z3 (fv 2): boca em O (espanto) — elipse escura, com língua embaixo
    const rx = Math.abs(HC.surf(mw * 0.5, my, z + 0.02).x - HC.surf(-mw * 0.5, my, z + 0.02).x) / 2;
    const C = HC.surf(0, my, z + 0.02), T = HC.surf(0, my + open * 0.06, z + 0.02), Bt = HC.surf(0, my - open * 0.16, z + 0.02);
    const ry = Math.abs(T.y - Bt.y) / 2;
    ctx.beginPath(); ctx.ellipse(C.x, C.y, rx * 0.85, ry * 1.25, 0, 0, Math.PI * 2); ctx.fillStyle = '#2a0810'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#c4505a'; ctx.beginPath(); ctx.ellipse(C.x, C.y + ry * 0.7, rx * 0.6, ry * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = rgba(lineC, 0.9 * vis); ctx.lineWidth = Math.max(S.px * 1.1, HC.H * 0.01);
    ctx.beginPath(); ctx.ellipse(C.x, C.y, rx * 0.85, ry * 1.25, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (open > 0.08) {
    const gap = open * (S.r.face.fv === 2 ? 0.16 : 0.085) + Math.max(0, smile) * 0.02;
    const Ct = HC.surf(0, my + 0.006 - smile * 0.004, z + 0.02), Cb = HC.surf(0, my - gap - Math.max(0, smile) * 0.02, z + 0.02);
    const build = c => { c.beginPath(); c.moveTo(L.x, L.y); c.quadraticCurveTo(Ct.x, Ct.y, R.x, R.y); c.quadraticCurveTo(Cb.x + (R.x - L.x) * 0.05, Cb.y + (Cb.y - Ct.y) * 0.35, L.x, L.y); c.closePath(); };
    build(ctx); ctx.fillStyle = '#6a1e26'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#d9666e'; ctx.beginPath(); ctx.ellipse(Cb.x, Cb.y, Math.abs(R.x - L.x) * 0.32, Math.abs(Cb.y - Ct.y) * 0.45 + HC.H * 0.01, 0, 0, Math.PI * 2); ctx.fill();
    if (E.teeth || f.mouth === 'grin' || (S.r.face.fv === 2 && open > 0.3)) { ctx.fillStyle = '#fbf6f0'; ctx.beginPath(); ctx.moveTo(L.x, L.y - HC.H * 0.02); ctx.lineTo(R.x, R.y - HC.H * 0.02); ctx.lineTo(R.x, R.y + HC.H * 0.004); ctx.quadraticCurveTo(Ct.x, Ct.y + Math.abs(Cb.y - Ct.y) * 0.32, L.x, L.y + HC.H * 0.004); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    build(ctx); ctx.strokeStyle = rgba(lineC, 0.85 * vis); ctx.lineWidth = Math.max(S.px * 0.9, HC.H * 0.009); ctx.lineJoin = 'round'; ctx.stroke();
    if (S.r.face.fv === 2) sneerLip(S, HC, my, z, mw, vis, lineC, E);
  } else {
    const C = HC.surf(0, my - smile * 0.012, z + 0.02);
    const mL = HC.surf(-mw * 0.5, my + smile * 0.012, z + 0.015), mR = HC.surf(mw * 0.5, my + smile * 0.012 + asym * 0.012, z + 0.015);
    // lábios (batom ou leve tom no feminino)
    // V7 (C3a4): lábios cheios e de coração também pintados (sem batom: tom rosado mais forte)
    if (lipC || fem > 0.6 || f.mouth === 'full' || f.mouth === 'heart' || f.mouth === 'pout') { // V7 Z: beicinho = lábios pintados
      const lc = lipC || mix(S.skin, '#d0606a', f.mouth === 'full' || f.mouth === 'heart' || f.mouth === 'pout' ? 0.6 : 0.45);
      const fullK = f.mouth === 'full' ? 0.02 : f.mouth === 'pout' ? 0.03 : f.mouth === 'heart' ? 0.006 : 0;
      const Lb = HC.surf(0, my - 0.05 - fullK, z + 0.02), Lt = HC.surf(0, my + 0.03 + (f.mouth === 'heart' ? 0.012 : 0), z + 0.02);
      const pkL = HC.surf(-mw * 0.32, my + 0.034, z + 0.02), pkR = HC.surf(mw * 0.32, my + 0.034, z + 0.02);
      ctx.fillStyle = rgba(lc, lipC ? 0.92 : 0.5);
      ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo(mL.x, mL.y, C.x, C.y); ctx.quadraticCurveTo(mR.x, mR.y, R.x, R.y); ctx.quadraticCurveTo(Lb.x + (R.x - L.x) * 0.35, Lb.y, Lb.x, Lb.y); ctx.quadraticCurveTo(Lb.x - (R.x - L.x) * 0.35, Lb.y, L.x, L.y); ctx.fill();
      ctx.fillStyle = rgba(shade(lc, -0.2), lipC ? 0.9 : 0.4);
      ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo(lerp(L.x, pkL.x, 0.6), pkL.y, pkL.x, pkL.y); ctx.quadraticCurveTo(lerp(pkL.x, Lt.x, 0.5), Lt.y, Lt.x, Lt.y + HC.H * 0.006); ctx.quadraticCurveTo(lerp(Lt.x, pkR.x, 0.5), Lt.y, pkR.x, pkR.y); ctx.quadraticCurveTo(lerp(pkR.x, R.x, 0.4), pkR.y, R.x, R.y); ctx.quadraticCurveTo(mR.x, mR.y, C.x, C.y); ctx.quadraticCurveTo(mL.x, mL.y, L.x, L.y); ctx.fill();
      ctx.fillStyle = rgba('#ffffff', (S.r.face.fv === 2 ? 0.42 : 0.3) * vis); ctx.beginPath(); ctx.ellipse(lerp(C.x, Lb.x, 0.5) - HC.W * 0.03, lerp(C.y, Lb.y, 0.5), HC.W * 0.04, HC.H * 0.008, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      // lábio de baixo sugerido (sombra curta)
      const a = HC.surf(-mw * 0.32, my - 0.045, z), b = HC.surf(mw * 0.32, my - 0.045, z), c = HC.surf(0, my - 0.055, z + 0.01);
      ctx.save(); ctx.globalCompositeOperation = 'multiply';
      ctx.strokeStyle = rgba(TOON.skinShade, 0.9 * vis); ctx.lineWidth = Math.max(S.px * 0.9, HC.H * 0.012); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(c.x, c.y, b.x, b.y); ctx.stroke();
      ctx.restore();
    }
    // V7 Z2 (fv 2): nojo/desprezo — lábio superior erguido (uma curva acima da boca)
    if (S.r.face.fv === 2) sneerLip(S, HC, my, z, mw, vis, lineC, E);
    if (S.r.face.fv === 2 && (E.inner || 0) < -0.5) { // V8 face7: raiva = dentes cerrados (faixa clara com divisórias)
      const bh = HC.H * 0.022;
      ctx.save(); ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo(C.x, C.y + bh, R.x, R.y); ctx.lineTo(R.x, R.y + 0.0001); ctx.quadraticCurveTo(C.x, C.y + bh * 0.4 - HC.H * 0.01, L.x, L.y); ctx.closePath(); ctx.clip();
      ctx.fillStyle = '#fbf6f0'; ctx.fillRect(L.x - HC.W * 0.1, C.y - HC.H * 0.04, (R.x - L.x) + HC.W * 0.2, bh + HC.H * 0.06); ctx.strokeStyle = rgba(lineC, 0.8 * vis); ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.006);
      for (let i = 1; i < 4; i++) { const x = lerp(L.x, R.x, i / 4); ctx.beginPath(); ctx.moveTo(x, C.y - HC.H * 0.03); ctx.lineTo(x, C.y + bh); ctx.stroke(); }
      ctx.restore();
    }
    // linha da boca (mais forte no meio)
    const g = ctx.createLinearGradient(L.x, L.y, R.x, R.y);
    g.addColorStop(0, rgba(lineC, 0.35 * vis)); g.addColorStop(0.3, rgba(lineC, 0.9 * vis)); g.addColorStop(0.7, rgba(lineC, 0.9 * vis)); g.addColorStop(1, rgba(lineC, 0.35 * vis));
    ctx.strokeStyle = vis > 0.3 ? g : rgba(lineC, 0.8 * vis); ctx.lineWidth = S.r.face.fv === 2 ? Math.max(S.px * 1.8, HC.H * 0.016) : Math.max(S.px * 1.0, HC.H * 0.0105); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(L.x, L.y); ctx.quadraticCurveTo(mL.x, mL.y, C.x, C.y); ctx.quadraticCurveTo(mR.x, mR.y, R.x, R.y); ctx.stroke();
    if (S.r.face.fv === 2 && Math.abs(asym) > 0.5) { // deboche: o canto alto ganha uma curva para cima
      const hi = asym > 0 ? R : L, dx = asym > 0 ? 1 : -1;
      ctx.strokeStyle = rgba(lineC, 0.85 * vis); ctx.lineWidth = Math.max(S.px * 1.4, HC.H * 0.013);
      ctx.beginPath(); ctx.moveTo(hi.x, hi.y); ctx.quadraticCurveTo(hi.x + dx * HC.W * 0.03, hi.y + HC.H * 0.01, hi.x + dx * HC.W * 0.05, hi.y + HC.H * 0.045); ctx.stroke();
    }
  }
}

/** Linhas de expressão/idade bem leves (o toon envelhece pelo cabelo, olheiras e poucas linhas). */
function toonAge(S, HC, E) {
  const { ctx } = S;
  if ((S.detail < 1 && S.r.face.fv !== 2) || HC.cos < 0.1) return; // V7 Z: fv 2 mostra marcas também no token
  const M = S.r.marks;
  const a = clamp((S.D.age - 0.45) * 1.8 + (M.includes('wrinkles') ? 0.55 : 0), 0, 1);
  const lc = rgba(deepen(S.skin, 0.55), 0.35);
  if (M.includes('cleft')) { const p = HC.surf(0, -0.43, 0.04), q = HC.surf(0, -0.47, 0.03); if (p.vis > 0.2) { ctx.strokeStyle = lc; ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.007); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); } }
  if (M.includes('dimples') && ((E.smile || 0) > 0.2 || (S.r.face.fv === 2 && (E.smile || 0) > -0.1))) for (const s of [-1, 1]) { const p = HC.surf(s * 0.34, -0.31, 0.04); if (p.vis < 0.2) continue; ctx.strokeStyle = lc; ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.007); ctx.beginPath(); ctx.arc(p.x, p.y, HC.H * 0.018, s > 0 ? -0.6 : 2.2, s > 0 ? 0.9 : 3.7); ctx.stroke(); }
  ctx.lineCap = 'round';
  const nl = Math.max(a * 0.85, (E.sneer || 0) * 0.5);
  if (nl > 0.1) {
    ctx.strokeStyle = rgba(deepen(S.skin, 0.55), (S.r.face.fv === 2 ? 0.7 : 0.38) * nl); ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.008 * (S.r.face.fv === 2 ? 1.5 : 1));
    for (const s of [-1, 1]) { const a1 = HC.surf(s * 0.2, -0.18), a2 = HC.surf(s * 0.33, -0.25), a3 = HC.surf(s * 0.38, -0.32); if (a2.vis < 0.15) continue; ctx.beginPath(); ctx.moveTo(a1.x, a1.y); ctx.quadraticCurveTo(a2.x, a2.y, a3.x, a3.y); ctx.stroke(); }
  }
  if (a > 0.45) {
    ctx.strokeStyle = lc; ctx.lineWidth = Math.max(S.px * 0.7, HC.H * 0.006);
    const l = HC.surf(-0.32, 0.27), m = HC.surf(0, 0.285), r = HC.surf(0.32, 0.27);
    ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.quadraticCurveTo(m.x, m.y, r.x, r.y); ctx.stroke();
  }
  if ((E.inner || 0) < -0.5) {
    ctx.strokeStyle = rgba(deepen(S.skin, 0.6), 0.45); ctx.lineWidth = Math.max(S.px * 0.8, HC.H * 0.007);
    for (const s of [-1, 1]) { const p = HC.surf(s * 0.07, 0.11); ctx.beginPath(); ctx.moveTo(p.x, p.y - HC.H * 0.015); ctx.lineTo(p.x + s * HC.H * 0.004, p.y + HC.H * 0.012); ctx.stroke(); }
  }
}

// ---------------------------------------------------------------- barba/bigode (formas chapadas com sombra em 2 tons)
export function toonFacialHair(S, HC) {
  const { ctx } = S;
  const kind = S.r.hair.facial;
  if (!kind || kind === 'none' || HC.cos < -0.4) return;
  const col = S.facialColor;
  const H = HC.H;
  const lineC = rgba(deepen(col, 0.85, '#1a0e22'), 0.6);
  const fillShape = (pts, alpha = 1) => {
    ctx.beginPath(); roundedPoly(ctx, pts, true);
    ctx.fillStyle = rgba(col, alpha); ctx.fill();
    ctx.save(); ctx.clip();
    const b = pts.reduce((a, p) => ({ x0: Math.min(a.x0, p.x), x1: Math.max(a.x1, p.x), y0: Math.min(a.y0, p.y), y1: Math.max(a.y1, p.y) }), { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 });
    ctx.globalCompositeOperation = 'multiply';
    const g = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1);
    g.addColorStop(0, rgba(TOON.shade, 0)); g.addColorStop(0.55, rgba(TOON.shade, 0)); g.addColorStop(0.58, rgba(TOON.shade, 0.55)); g.addColorStop(1, rgba(TOON.shade, 0.55));
    ctx.fillStyle = g; ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
    ctx.restore();
    if (alpha > 0.8) { ctx.beginPath(); roundedPoly(ctx, pts, true); ctx.strokeStyle = lineC; ctx.lineWidth = Math.max(S.px * 0.8, H * 0.007); ctx.stroke(); }
  };
  const mustache = (thick = 1) => {
    const pts = [HC.surf(-0.36, -0.29, 0.05), HC.surf(-0.18, -0.245, 0.07), HC.surf(0, -0.24, 0.08), HC.surf(0.18, -0.245, 0.07), HC.surf(0.36, -0.29, 0.05),
      HC.surf(0.32, -0.272 + 0.014 * thick, 0.05), HC.surf(0, -0.225 + 0.008 * thick, 0.09), HC.surf(-0.32, -0.272 + 0.014 * thick, 0.05)];
    if (pts.every(p => p.vis < 0)) return;
    fillShape(pts);
  };
  const chin = (w = 0.26, low = -0.52) => fillShape([HC.surf(-w, -0.37, 0.03), HC.surf(-w * 0.75, -0.46, 0.03), HC.surf(0, low, 0.03), HC.surf(w * 0.75, -0.46, 0.03), HC.surf(w, -0.37, 0.03), HC.surf(0, -0.355, 0.05)]);
  ctx.save();
  if (kind === 'stubble' || kind === 'stubble_light') {
    // barba por fazer: tom chapado translúcido (estilo anime) na mandíbula, queixo e buço
    headPath(HC, 0.02)(ctx); ctx.clip();
    const tone = mix(mix(col, '#5a6478', 0.35), S.skin, 0.3);
    const reg = [[-0.97, -0.1], [-0.82, -0.27], [-0.5, -0.36], [-0.28, -0.355], [0, -0.365], [0.28, -0.355], [0.5, -0.36], [0.82, -0.27], [0.97, -0.1]].map(([x, y]) => HC.surf(x, y, 0.02));
    const bottom = HC.outline(0.01, -0.12, -1);
    ctx.beginPath(); smoothPath(ctx, reg, false, 0.5, true);
    for (const p of bottom.R) ctx.lineTo(p.x, p.y);
    for (const p of bottom.L.slice().reverse()) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    const sa = kind === 'stubble_light' ? 0.15 : 0.26;
    if (HC.f.fv === 2) {
      // V8 G7 (fv 2): a barba por fazer some aos poucos a partir da bochecha (antes a borda reta de cima formava uma faixa)
      const t0 = HC.surf(0, -0.02, 0.02), t1 = HC.surf(0, -0.36, 0.02);
      const sg = ctx.createLinearGradient(0, t0.y, 0, t1.y);
      sg.addColorStop(0, rgba(tone, 0)); sg.addColorStop(0.45, rgba(tone, sa * 0.35)); sg.addColorStop(1, rgba(tone, sa));
      ctx.fillStyle = sg;
    } else ctx.fillStyle = rgba(tone, sa);
    ctx.fill();
    const mu = [HC.surf(-0.34, -0.28, 0.05), HC.surf(0, -0.225, 0.08), HC.surf(0.34, -0.28, 0.05), HC.surf(0, -0.27, 0.08)];
    ctx.beginPath(); roundedPoly(ctx, mu, true); ctx.fillStyle = rgba(tone, sa * 0.92); ctx.fill();
    ctx.restore();
    return;
  }
  if (kind === 'mustache') { mustache(1.3); ctx.restore(); return; }
  if (kind === 'handlebar') {
    mustache(1.2);
    for (const s of [-1, 1]) { const a = HC.surf(s * 0.36, -0.29, 0.05), b = HC.surf(s * 0.5, -0.24, 0.04), c = HC.surf(s * 0.46, -0.2, 0.04); if (b.vis < 0.05) continue; ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(S.px * 1.2, H * 0.016); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y + H * 0.02, c.x, c.y); ctx.stroke(); }
    ctx.restore(); return;
  }
  if (kind === 'soulpatch') { fillShape([HC.surf(-0.07, -0.36, 0.05), HC.surf(0.07, -0.36, 0.05), HC.surf(0, -0.43, 0.04)]); ctx.restore(); return; }
  if (kind === 'circle') {
    mustache(1); chin(0.27, -0.5);
    for (const s of [-1, 1]) fillShape([HC.surf(s * 0.3, -0.27, 0.05), HC.surf(s * 0.37, -0.29, 0.05), HC.surf(s * 0.3, -0.39, 0.04), HC.surf(s * 0.23, -0.38, 0.04)]);
    ctx.restore(); return;
  }
  if (kind === 'goatee') { mustache(1); chin(0.28, -0.55); ctx.restore(); return; }
  if (kind === 'vandyke') { mustache(1); chin(0.2, -0.6); ctx.restore(); return; }
  // barbas (curta, cheia, longa, costeletas, contorno): região + volume embaixo do queixo
  const trim = kind === 'beard_trim';
  const pts = beardRegion(S, HC, trim ? 'short' : kind);
  const vol = kind === 'full' ? 0.06 : kind === 'long' ? 0.07 : trim ? 0.008 : 0.025;
  const bottom = HC.outline(vol, -0.15, -1);
  const R = bottom.R.slice().reverse(), L = bottom.L;
  const lowY = Math.max(...R.map(p => p.y), ...L.map(p => p.y));
  const extra = kind === 'long' ? H * 0.42 : kind === 'full' ? H * 0.1 : trim ? 0 : H * 0.02;
  const swing = (S.hairSwing || 0) * H * 0.1;
  const rb = R[R.length - 1], lb = L[L.length - 1];
  const region = c => {
    c.beginPath();
    smoothPath(c, pts, false, 0.4, true);
    for (const p of R) c.lineTo(p.x, p.y);
    if (kind !== 'muttonchops' && kind !== 'chinstrap') {
      // pontas em mechas (não uma borda lisa)
      const mx = (rb.x + lb.x) / 2 + swing, w = (rb.x - lb.x);
      c.bezierCurveTo(rb.x, lowY + extra * 0.6, mx + w * 0.22, lowY + extra * 0.95, mx + w * 0.1, lowY + extra * 0.9);
      c.lineTo(mx, lowY + extra);
      c.lineTo(mx - w * 0.1, lowY + extra * 0.9);
      c.bezierCurveTo(mx - w * 0.22, lowY + extra * 0.95, lb.x, lowY + extra * 0.6, lb.x, lb.y);
    }
    for (const p of L.slice().reverse()) c.lineTo(p.x, p.y);
    c.closePath();
  };
  if (kind !== 'long' && kind !== 'full') { headPath(HC, 0.03)(ctx); ctx.clip(); }
  region(ctx);
  ctx.fillStyle = trim ? rgba(col, 0.82) : col; ctx.fill();
  ctx.save(); region(ctx); ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  const b0 = { x0: Math.min(lb.x, rb.x) - 0.02, x1: Math.max(lb.x, rb.x) + 0.02 };
  const g = ctx.createLinearGradient(b0.x0, 0, b0.x1, 0);
  g.addColorStop(0, rgba(TOON.shade, 0)); g.addColorStop(0.6, rgba(TOON.shade, 0)); g.addColorStop(0.63, rgba(TOON.shade, 0.55)); g.addColorStop(1, rgba(TOON.shade, 0.55));
  ctx.fillStyle = g; ctx.fillRect(b0.x0, pts[0].y - H * 0.2, b0.x1 - b0.x0, lowY + extra - pts[0].y + H * 0.4);
  ctx.globalCompositeOperation = 'source-over';
  // poucas mechas limpas
  if (S.detail > 0) {
    const rnd = S.randFixed(88);
    ctx.strokeStyle = rgba(deepen(col, 0.6), 0.5); ctx.lineWidth = Math.max(S.px * 0.8, H * 0.006); ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) { const x = lerp(b0.x0 + 0.01, b0.x1 - 0.01, (i + 0.5) / 6 + (rnd() - 0.5) * 0.05), y = lerp(pts[0].y, lowY + extra, 0.55 + rnd() * 0.2); ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + (rnd() - 0.5) * H * 0.02, y + H * 0.05, x + (rnd() - 0.5) * H * 0.02, y + H * 0.08); ctx.stroke(); }
  }
  ctx.restore();
  region(ctx); ctx.strokeStyle = lineC; ctx.lineWidth = Math.max(S.px * 0.8, H * 0.007); ctx.stroke();
  if (kind !== 'muttonchops' && kind !== 'chinstrap') mustache(1);
  // boca aparecendo
  if (kind !== 'muttonchops' && kind !== 'chinstrap' && HC.cos > 0.2) {
    const L2 = HC.surf(-0.22, -0.31, 0.06), R2 = HC.surf(0.22, -0.31, 0.06), Bm = HC.surf(0, -0.345, 0.07);
    ctx.fillStyle = mix(S.r.face.lipColor || mix(shade(S.skin, -0.12), '#a8484a', 0.35), S.skin, 0.25);
    ctx.beginPath(); ctx.moveTo(L2.x, L2.y); ctx.quadraticCurveTo(Bm.x, Bm.y + 0.004, R2.x, R2.y); ctx.quadraticCurveTo(Bm.x, Bm.y - 0.006, L2.x, L2.y); ctx.fill();
    ctx.strokeStyle = 'rgba(42,12,14,0.8)'; ctx.lineWidth = Math.max(S.px, H * 0.009); ctx.beginPath(); ctx.moveTo(L2.x, L2.y); ctx.quadraticCurveTo(Bm.x, Bm.y - 0.006, R2.x, R2.y); ctx.stroke();
  }
  ctx.restore();
}
