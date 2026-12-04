// V8 fv 3: desenhador de cabeça novo (anime/cartoon "bonito"). Ativado só quando face.fv === 3 e o estilo é toon.
// Lê os parâmetros do preset V3 (FACE_PRESETS_V3): forma (shape, jaw, chin, cheekbones, hw, fh), olhos (eyes, eyeSize,
// eyeSpacing, eyeTilt), sobrancelha (brows, browAngle, browThick), nariz (nose, noseSize, noseWidth), boca (mouth,
// mouthWidth, lips), sardas (freckles) e marcas (marks). O perfil da cabeça é denso e suave, sem caixa nem "sino".
// Sombra: cel em 2 tons com a área iluminada em elipse (borda curva, sem faixa diagonal).
// fv 1 e fv 2 não passam por aqui (pixel-idênticos).
import { clamp, lerp, rgba, mix, lum } from './util.js';
import { toonFacialHair } from './toonFace.js'; // barba/bigode (mesmo gancho do fv 2; só age com hair.facial)

const NL = 26; // níveis do perfil denso (suavidade)

// Formas de rosto: multiplicadores de mandíbula, queixo, maçã e altura (y).
const SHAPE_V3 = {
  oval: {}, round: { cheek: 1.018, y: 0.991 }, square: { jaw: 1.042, chin: 1.03 }, heart: { jaw: 0.964, chin: 0.964, cheek: 1.015 },
  long: { y: 1.03 }, diamond: { cheek: 1.036, jaw: 0.958, chin: 0.97 }, triangle: { jaw: 1.066, cheek: 0.976 },
  pear: { jaw: 1.06, cheek: 0.97, chin: 1.015 }, vshape: { jaw: 0.952, chin: 0.94, cheek: 1.006 },
};
// Olhos: abertura (open), tamanho (r), inclinação extra (tilt), pálpebra caída (hood), pálpebra achatada (flat), fundo (inset).
const EYE_V3 = {
  big: { open: 1.22, r: 1.08 }, round: { open: 1.12, r: 1.04 }, almond: { open: 0.92 }, narrow: { open: 0.55 },
  hooded: { open: 0.8, hood: 0.4 }, monolid: { open: 0.62, flat: 1 }, downturned: { open: 0.82, tilt: -0.22 },
  upturned: { open: 0.84, tilt: 0.2 }, tired: { open: 0.6, hood: 0.25 }, deep: { open: 0.72, inset: 1 },
};
// Sobrancelhas: arco (arch), espessura (th), inclinação interna (innerUp/innerDown).
const BROW_V3 = {
  arched: { arch: 0.06 }, natural: { arch: 0.03 }, straight: { arch: 0 }, thin: { arch: 0.03, th: 0.6 },
  thick: { arch: 0.02, th: 1.4 }, bold: { arch: 0.02, th: 1.5 }, bushy: { arch: 0, th: 1.6 },
  sharp: { arch: 0.02, innerDown: 0.04 }, angled: { arch: 0, innerDown: 0.05 }, worried: { arch: 0, innerUp: 0.05 },
};
// Nariz: altura extra (up), ponte (bump), largura das asas (w).
const NOSE_V3 = {
  button: { up: 0.4 }, snub: { up: 0.7, w: 1.0 }, aquiline: { bump: 0.035 }, straight: {},
  pointed: { w: 0.7 }, broad: { w: 1.25 }, wide: { w: 1.4 },
};
// Boca: lábio (lipK), largura (w), sorriso base (smile), bico de Cupido (cupid).
const MOUTH_V3 = {
  heart: { lipK: 1.1, cupid: 1 }, thin: { lipK: 0.55 }, full: { lipK: 1.35 }, small: { w: 0.8, lipK: 0.9 },
  wide: { w: 1.25 }, pout: { lipK: 1.4 }, grin: { smile: 0.6, w: 1.15 }, medium: {},
};

/** Perfil denso de níveis [y, hw, zf, zb] para o fv 3. Mesmas unidades de headLevels (hw × W/2, z × D/2). */
export function headLevelsV3(D, f) {
  const fs = D.fs;
  const sh = SHAPE_V3[f.shape] || {};
  const jaw = fs.jaw * (0.8 + 0.4 * (f.jaw ?? 0.5)) * (sh.jaw || 1); // W3: queixo/mandíbula menos afunilados (rostos saíam triangulares)
  const chin = fs.chin * (0.8 + 0.5 * (f.chin ?? 0.5)) * (sh.chin || 1);
  const cheek = fs.cheek * (0.95 + 0.1 * (f.cheekbones ?? 0.5)) * (sh.cheek || 1);
  const ys = (f.fh ?? 1) * (sh.y || 1), hs = f.hw ?? 1;
  const out = [];
  for (let i = 0; i <= NL; i++) {
    const t = i / NL;              // 0 topo → 1 queixo
    const y = lerp(0.5, -0.5, t) * ys;
    // hw: elipse no topo, largura máxima nas maçãs, afunila suave para a mandíbula e o queixo
    // W3: acima das maçãs a elipse de antes; abaixo, superelipse (expoente 3): queixo mais largo e redondo, sem virar triângulo
    const top = t <= 0.46 ? Math.sqrt(Math.max(0, 1 - Math.pow((0.46 - t) / 0.5, 2)))
      : Math.pow(Math.max(0, 1 - Math.pow((t - 0.46) / 0.52, 3)), 1 / 3);
    const below = clamp((t - 0.45) / 0.55, 0, 1);
    const taper = lerp(cheek, lerp(jaw, chin, below), Math.pow(below, 1.1));
    const hw = (0.2 + 0.8 * top) * (0.55 + 0.45 * Math.min(1, taper)) * Math.max(0.6, taper) * hs;
    const zf = 0.6 + 0.35 * top - 0.05 * below;
    const zb = 0.55 + 0.4 * top;
    out.push([y, hw, zf, zb]);
  }
  return out;
}

/** Caminho fechado da silhueta a partir do contorno (HC.outline). */
function silhouette(c, HC, inf = 0) {
  const o = HC.outline(inf);
  const L = o.L, R = o.R;
  c.beginPath();
  c.moveTo(L[0].x, L[0].y);
  for (let i = 1; i < L.length; i++) c.lineTo(L[i].x, L[i].y);
  for (let i = R.length - 1; i >= 0; i--) c.lineTo(R[i].x, R[i].y);
  c.closePath();
}

/** Sombreado cel: 2 tons com luz fixa de cima-esquerda. A borda da sombra é a borda de uma elipse (curva). */
export function shadeHeadV3(S, HC) {
  const { ctx } = S;
  const o = HC.outline(0);
  const pts = [...o.L, ...o.R];
  let xl = Infinity, xr = -Infinity, top = Infinity, bot = -Infinity;
  for (const p of pts) { if (p.x < xl) xl = p.x; if (p.x > xr) xr = p.x; if (p.y < top) top = p.y; if (p.y > bot) bot = p.y; }
  const cx = (xl + xr) / 2, w = xr - xl, h = bot - top;
  const sh = S.L.skinShadow, lt = S.L.light, skin = S.skin;
  const turn = clamp(HC.sin, -1, 1);
  ctx.save();
  silhouette(ctx, HC, 0);
  ctx.clip();
  ctx.fillStyle = rgba(sh, 0.3);
  ctx.fillRect(xl - 4, top - 4, w + 8, h + 8);
  const lx = cx - w * (0.1 + 0.07 * turn), ly = top + h * 0.4;
  const rx = w * 0.6, ry = h * 0.66;
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.ellipse(lx, ly, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = rgba(sh, 0.16); ctx.lineWidth = w * 0.07;
  ctx.beginPath(); ctx.ellipse(lx, ly, rx + w * 0.02, ry + h * 0.01, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = rgba(sh, 0.22);
  ctx.beginPath();
  ctx.moveTo(xl - 6, bot - h * 0.16);
  ctx.quadraticCurveTo(cx, bot - h * 0.02, xr + 6, bot - h * 0.16);
  ctx.lineTo(xr + 6, bot + 6); ctx.lineTo(xl - 6, bot + 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = rgba(sh, 0.14);
  ctx.beginPath();
  ctx.moveTo(xl - 6, bot - h * 0.24);
  ctx.quadraticCurveTo(cx, bot - h * 0.09, xr + 6, bot - h * 0.24);
  ctx.lineTo(xr + 6, bot + 6); ctx.lineTo(xl - 6, bot + 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = rgba(lt, 0.2);
  ctx.beginPath();
  ctx.ellipse(cx - w * 0.2, top + h * 0.22, w * 0.16, h * 0.07, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Fecha o olho (caminho amêndoa). ry = altura da abertura, R = meia-largura (px). hood/flat ajustam a pálpebra. */
function eyePath(ctx, R, ry, hood = 0, flat = 0) {
  ctx.beginPath();
  ctx.moveTo(-R, 0);
  ctx.quadraticCurveTo(0, -ry * (2 - hood * 0.8) * (1 - flat * 0.4), R, 0);
  ctx.quadraticCurveTo(0, ry * 1.1, -R, 0);
  ctx.closePath();
}

/** Rosto anime: olhos com forma/inclinação do preset, sobrancelha, nariz, boca, sardas e marcas. */
export function drawFaceV3(S, HC, f, E) {
  const { ctx } = S;
  E = E || {};
  const W = HC.W, H = HC.H;
  const px = S.px || 1;
  const ink = '#1c1222';
  const inkSoft = mix(ink, S.skin, 0.45);
  const spacing = 0.26 + 0.26 * (f.eyeSpacing ?? 0.5); // distância entre olhos (× meia-largura)
  const eyeY = 0.012;                                  // linha dos olhos: ~49% da altura, abaixo da franja
  const es = f.eyeSize ?? 0.5;
  const eyeCfg = EYE_V3[f.eyes] || {};
  const R = W * (0.07 + 0.05 * es) * (eyeCfg.r || 1); // meia-largura do olho
  const lidOpen = clamp(E.lid ?? 1, 0, 1) * (1 - clamp(E.blink || 0, 0, 1));
  const irisBase = f.eyeColor || '#4a2c18';
  const irisLight = mix(irisBase, '#ffffff', 0.3);
  const browCol = S.browColor || '#3a2a1a';
  const tiltBase = ((f.eyeTilt ?? 0.5) - 0.5) * 0.9 + (eyeCfg.tilt || 0); // canto de fora mais alto se > 0

  // ---- olhos
  for (const side of [-1, 1]) {
    const p = HC.surf(side * spacing, eyeY, 0, 1);
    if (p.vis < 0.12) continue;
    const fx = clamp(Math.abs(HC.fx(side * spacing, eyeY)), 0.3, 1);
    const ry = R * 0.82 * lidOpen * (eyeCfg.open || 1);
    const outerX = side * R;
    const tilt = tiltBase * side;
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate((HC.rollAng || 0) - tilt); ctx.scale(fx, 1);
    if (lidOpen < 0.2) {
      ctx.strokeStyle = ink; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(px * 2, R * 0.22);
      ctx.beginPath(); ctx.moveTo(-R, -R * 0.05); ctx.quadraticCurveTo(0, R * 0.45, R, -R * 0.05); ctx.stroke();
      ctx.restore();
      continue;
    }
    eyePath(ctx, R, ry, eyeCfg.hood || 0, eyeCfg.flat || 0);
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#f5f2f7'; ctx.fillRect(-R * 2, -R * 2, R * 4, R * 4);
    const gs = ctx.createLinearGradient(0, -ry * 2, 0, -ry * 0.2);
    gs.addColorStop(0, rgba(ink, eyeCfg.inset ? 0.55 : 0.38)); gs.addColorStop(1, rgba(ink, 0));
    ctx.fillStyle = gs; ctx.fillRect(-R * 2, -R * 2, R * 4, R * 4);
    const ir = R * 0.74, irY = ry * 0.1 + R * 0.04, irH = Math.max(R * 0.5, R * 0.8 * (0.5 + 0.5 * lidOpen));
    const g = ctx.createLinearGradient(0, irY - irH, 0, irY + irH);
    g.addColorStop(0, irisBase); g.addColorStop(0.5, mix(irisBase, irisLight, 0.3)); g.addColorStop(1, irisLight);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, irY, ir, irH, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.ellipse(0, irY + R * 0.04, R * 0.3, irH * 0.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(-R * 0.3, irY - irH * 0.35, R * 0.26, irH * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(R * 0.3, irY + irH * 0.42, R * 0.11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = rgba(ink, 0.45); ctx.lineWidth = R * 0.12;
    ctx.beginPath(); ctx.moveTo(-R, -R * 0.02); ctx.quadraticCurveTo(0, -ry * 1.9, R, -R * 0.02); ctx.stroke();
    ctx.restore();
    // pálpebra superior marcada
    ctx.strokeStyle = ink; ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(px * 2.2, R * 0.2);
    ctx.beginPath(); ctx.moveTo(-R * 1.02, 0);
    ctx.quadraticCurveTo(0, -ry * (2 - (eyeCfg.hood || 0) * 0.8) * (1 - (eyeCfg.flat || 0) * 0.4), R * 1.02, 0); ctx.stroke();
    // cílios no canto de fora
    ctx.lineWidth = Math.max(px * 1.1, R * 0.085);
    for (const [dy, dx] of [[-0.05, 0.32], [0.12, 0.42], [0.3, 0.4]]) {
      ctx.beginPath();
      ctx.moveTo(outerX * 0.98, -ry * (0.5 - dy * 2));
      ctx.quadraticCurveTo(outerX + side * R * dx * 0.6, -ry * 1.4 - R * dy * 0.3, outerX + side * R * dx, -R * 0.5 - R * dy * 1.1);
      ctx.stroke();
    }
    ctx.strokeStyle = inkSoft; ctx.lineWidth = Math.max(px * 1.0, R * 0.07);
    ctx.beginPath(); ctx.moveTo(-R * 0.8, R * 0.26 * lidOpen + R * 0.1); ctx.quadraticCurveTo(0, ry * 1.2, R * 0.8, R * 0.22 * lidOpen); ctx.stroke();
    ctx.restore();
    // vinco da pálpebra (some em monolid)
    if (!eyeCfg.flat) {
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate((HC.rollAng || 0) - tilt); ctx.scale(fx, 1);
      ctx.strokeStyle = rgba(S.L.skinShadow, eyeCfg.hood ? 0.8 : 0.55); ctx.lineWidth = Math.max(px * 0.9, R * 0.08); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-R * 0.8, -R * 0.55); ctx.quadraticCurveTo(0, -R * (1.7 + (eyeCfg.hood || 0)), R * 0.9, -R * 0.5); ctx.stroke();
      ctx.restore();
    }
  }

  // ---- sobrancelhas: forma por brows, ângulo por browAngle, espessura por browThick
  const bc = BROW_V3[f.brows] || BROW_V3.natural;
  const outerLift = ((f.browAngle ?? 0.5) - 0.5) * 0.14;
  const thickK = (bc.th || 1) * (0.5 + (f.browThick ?? 0.5));
  for (const side of [-1, 1]) {
    const asym = (E.browAsym || 0) * (side > 0 ? 1 : -0.2);
    const lift = (E.brows || 0) * 0.05 + asym * 0.04 + outerLift;
    const innerY = -0.12 + lift * 0.3 + (E.inner || 0) * 0.05 + (bc.innerUp || 0) - (bc.innerDown || 0);
    const inner = HC.surf(side * (spacing - 0.1), innerY, 0, 1);
    const mid = HC.surf(side * (spacing + 0.04), -0.1 + lift * 0.7 - bc.arch * 0.5, 0, 1);
    const out = HC.surf(side * (spacing + 0.17), -0.105 + lift - bc.arch * 0.3, 0, 1);
    if (inner.vis < 0.12) continue;
    ctx.strokeStyle = browCol; ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(px * 1.4, W * 0.011 * thickK);
    ctx.beginPath(); ctx.moveTo(inner.x, inner.y); ctx.quadraticCurveTo(mid.x, mid.y - H * bc.arch * 0.6, out.x, out.y); ctx.stroke();
  }

  // ---- blush (bochechas)
  const bl = 0.1 + (f.makeup?.blush || 0) * 0.3 + (E.blush || 0) * 0.35;
  for (const side of [-1, 1]) {
    const q = HC.surf(side * 0.5, -0.19, 0, 1);
    if (q.vis < 0.2) continue;
    const r = W * 0.1;
    const gg = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
    gg.addColorStop(0, rgba('#ff7a8a', bl)); gg.addColorStop(1, rgba('#ff7a8a', 0));
    ctx.fillStyle = gg; ctx.fillRect(q.x - r, q.y - r, r * 2, r * 2);
  }

  // ---- sardas (sementes fixas: mesmo rosto, mesmo padrão)
  if ((f.freckles || 0) > 0.02 && HC.cos > 0.1) {
    let sd = 7919;
    const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
    const n = Math.round(4 + 30 * f.freckles);
    for (let i = 0; i < n; i++) {
      const q = HC.surf((rnd() - 0.5) * 1.1, -0.1 - rnd() * 0.14, 0, 1);
      if (q.vis < 0.3) continue;
      ctx.fillStyle = rgba('#8a4a2a', 0.45);
      ctx.beginPath(); ctx.arc(q.x, q.y, Math.max(px * 0.8, W * 0.009), 0, Math.PI * 2); ctx.fill();
    }
  }

  // ---- lágrimas (choro)
  if ((E.tears || 0) > 0.05) {
    for (const side of [-1, 1]) {
      const t = HC.surf(side * spacing, -0.06, 0, 1);
      if (t.vis < 0.2) continue;
      const s = W * 0.028 * clamp(E.tears, 0, 1);
      ctx.fillStyle = 'rgba(120,180,255,0.85)';
      ctx.beginPath(); ctx.moveTo(t.x, t.y - s * 1.8); ctx.quadraticCurveTo(t.x + s, t.y, t.x, t.y + s * 0.4); ctx.quadraticCurveTo(t.x - s, t.y, t.x, t.y - s * 1.8); ctx.fill();
    }
  }

  // ---- nariz: altura (noseSize), largura das asas (noseWidth), formato (nose)
  const nb = NOSE_V3[f.nose] || {};
  const nLen = 0.1 + 0.1 * (f.noseSize ?? 0.5);
  const nW = (0.025 + 0.04 * (f.noseWidth ?? 0.5)) * (nb.w || 1);
  const tipY = -0.06 - nLen + (nb.up || 0) * 0.02;
  const n0 = HC.surf(0.0, -0.06, 0, 1), n1 = HC.surf(0.02 + nW * 0.2, tipY, 0, 1);
  const nwL = HC.surf(nW, tipY + 0.012, 0, 1), nwR = HC.surf(nW * 0.6, tipY - 0.01, 0, 1);
  if (n0.vis > 0.15) {
    const bump = (nb.bump || 0) * W;
    ctx.strokeStyle = rgba(S.L.skinShadow, 0.75); ctx.lineWidth = Math.max(px * 1.6, W * 0.012); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(n0.x + W * 0.02, n0.y); ctx.quadraticCurveTo(n1.x + W * 0.03 + bump, (n0.y + n1.y) / 2, n1.x + W * 0.01, n1.y); ctx.stroke();
    ctx.strokeStyle = rgba(S.L.skinShadow, 0.6); ctx.lineWidth = Math.max(px * 1.1, W * 0.008);
    ctx.beginPath(); ctx.moveTo(nwR.x, nwR.y); ctx.quadraticCurveTo(nwL.x + W * 0.01, nwL.y - H * 0.01, nwL.x, nwL.y); ctx.stroke();
    ctx.fillStyle = rgba(S.L.light, 0.35);
    ctx.beginPath(); ctx.ellipse(n1.x - W * 0.004, n1.y + H * 0.012, W * 0.02, H * 0.012, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = rgba(ink, 0.55);
    ctx.beginPath(); ctx.ellipse(nwR.x, nwR.y, W * 0.008, H * 0.004, 0, 0, Math.PI * 2); ctx.fill();
  }

  // ---- boca: largura (mouthWidth), lábios (lips), formato (mouth), sorriso do preset
  const mb = MOUTH_V3[f.mouth] || {};
  const my = -0.27;
  const smile = clamp((E.smile || 0) + (mb.smile || 0), -1, 1), open = clamp(E.open || 0, 0, 1), asymM = E.asym || 0;
  const mwH = (0.12 + 0.12 * (f.mouthWidth ?? 0.5)) * (mb.w || 1) * (E.wide ? 1.18 : 1);
  const lipsK = (0.5 + (f.lips ?? 0.5)) * (mb.lipK || 1);
  const lipCol = f.lipColor || '#c2605c';
  const cornerY = s => my + smile * 0.024 + (s > 0 ? asymM * 0.012 : -asymM * 0.004);
  const pL = HC.surf(-mwH, cornerY(-1), 0, 1), pR = HC.surf(mwH, cornerY(1), 0, 1);
  const upY = my + 0.03 * lipsK + (mb.cupid ? 0.006 : 0), loY = my - 0.035 * lipsK - open * 0.05;
  const pTop = HC.surf(0, upY, 0, 1), pBot = HC.surf(0, loY, 0, 1);
  // V8 w3 (toon fv 3): piso de espessura do lábio (cabeça pequena: sem isso o lábio some em 1 px). Só a borda de baixo
  // do desenho desce o necessário; pTop/pBot não mudam. Em cabeça grande o piso não age (diff 0).
  const lipFloor = S.toon && f.fv === 3 && !(S.detail > 0) ? Math.max(0, 2.4 * px - (pBot.y - pTop.y)) : 0;
  const pBotD = { x: pBot.x, y: pBot.y + lipFloor };
  // V8 w4 (toon fv 3, baixo detalhe = LOD 128/256 no token): a boca vira um traço de tom de lábio com espessura mínima em px.
  // Nessa altura o contorno de tinta cobria o preenchimento e a boca sumia (sobretudo na pele escura). Com detalhe (448 px) nada muda.
  const lowMouth = S.toon && f.fv === 3 && !(S.detail > 0);
  if (lowMouth) {
    if (pL.vis > 0.15 || pR.vis > 0.15) {
      // pele clara: lábio mais escuro que o lábio base; pele escura: lábio mais claro (o escuro some na pele escura)
      const tone = lum(S.skin) < 0.42 ? mix(lipCol, '#ffffff', 0.3) : mix(lipCol, '#3a1418', 0.45);
      const yc = (pTop.y + pBotD.y) / 2, cy = 2 * yc - (pL.y + pR.y) / 2; // a curva passa pelo meio da boca
      ctx.strokeStyle = tone; ctx.lineWidth = Math.max(1.8 * px, Math.abs(pR.x - pL.x) * 0.14); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.quadraticCurveTo(pTop.x, cy, pR.x, pR.y); ctx.stroke();
      if (open > 0.05) { ctx.fillStyle = '#5a1f2a'; ctx.beginPath(); ctx.ellipse(pBot.x, (pTop.y + pBot.y) / 2, Math.abs(pR.x - pL.x) * 0.3, Math.abs(pTop.y - pBot.y) * 0.4 + px, 0, 0, Math.PI * 2); ctx.fill(); }
    }
  } else if (pL.vis > 0.15 || pR.vis > 0.15) {
    ctx.fillStyle = lipCol;
    ctx.beginPath();
    ctx.moveTo(pL.x, pL.y);
    ctx.quadraticCurveTo(pL.x + (pTop.x - pL.x) * 0.5, pTop.y + 0, pTop.x, pTop.y);
    ctx.quadraticCurveTo(pR.x - (pR.x - pTop.x) * 0.5, pTop.y, pR.x, pR.y);
    ctx.quadraticCurveTo(pR.x - (pR.x - pBotD.x) * 0.3, pBotD.y - H * 0.02 * lipsK, pBotD.x, pBotD.y - H * 0.012 * lipsK);
    ctx.quadraticCurveTo(pL.x + (pBotD.x - pL.x) * 0.3, pBotD.y - H * 0.02 * lipsK, pL.x, pL.y);
    ctx.closePath(); ctx.fill();
    if (open > 0.05) {
      ctx.fillStyle = '#5a1f2a';
      ctx.beginPath(); ctx.ellipse(pBot.x, (pTop.y + pBot.y) / 2, Math.abs(pR.x - pL.x) * 0.38, Math.abs(pTop.y - pBot.y) * 0.5 + H * 0.01, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = rgba(ink, 0.8); ctx.lineWidth = Math.max(px * 1.1, W * 0.007); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(pL.x, pL.y); ctx.quadraticCurveTo(pL.x + (pTop.x - pL.x) * 0.5, pTop.y, pTop.x, pTop.y);
    ctx.quadraticCurveTo(pR.x - (pR.x - pTop.x) * 0.5, pTop.y, pR.x, pR.y); ctx.stroke();
    ctx.fillStyle = rgba('#ffffff', 0.35);
    // brilho: mesmo piso de largura (1,6 px) no fv 3 toon
    const hlRx = lipFloor > 0 ? Math.max(W * 0.02, 0.8 * px) : W * 0.02;
    ctx.beginPath(); ctx.ellipse(pBotD.x, pBotD.y - H * 0.02 * lipsK, hlRx, H * 0.006, 0, 0, Math.PI * 2); ctx.fill();
  }

  // ---- marcas do preset/receita (cicatrizes, covinhas, rugas)
  const M = S.r?.marks || [];
  const scarCol = rgba('#9a6a64', 0.5);
  const scarLine = (a, b, c = a) => {
    if (a.vis < 0.2) return;
    ctx.strokeStyle = scarCol; ctx.lineWidth = Math.max(px * 0.8, W * 0.005); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  };
  if (M.includes('dimples') && smile > -0.1) for (const s of [-1, 1]) {
    const q = HC.surf(s * 0.46, -0.25, 0.02, 1); if (q.vis < 0.2) continue;
    ctx.strokeStyle = rgba(S.L.skinShadow, 0.8); ctx.lineWidth = Math.max(px, W * 0.007); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(q.x, q.y, W * 0.02, s > 0 ? -0.6 : 2.2, s > 0 ? 0.9 : 3.7); ctx.stroke();
  }
  if (M.includes('wrinkles')) {
    for (const yy of [0.34]) {
      const a = HC.surf(-0.5, yy, 0, 1), b = HC.surf(0.5, yy, 0, 1), c = HC.surf(0, yy + 0.01, 0, 1);
      if (a.vis < 0.2) continue;
      ctx.strokeStyle = rgba(S.L.skinShadow, 0.6); ctx.lineWidth = Math.max(px * 0.9, W * 0.006); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(c.x, c.y, b.x, b.y); ctx.stroke();
    }
    for (const s of [-1, 1]) {
      const a = HC.surf(s * 0.8, eyeY + 0.05, 0, 1), b = HC.surf(s * 0.92, eyeY + 0.1, 0, 1);
      if (a.vis > 0.2) scarLine(a, b);
    }
  }
  if (M.includes('scar_cheek')) scarLine(HC.surf(-0.5, -0.2, 0, 1), HC.surf(-0.34, -0.31, 0, 1));
  if (M.includes('scar_lip')) scarLine(HC.surf(0.5, my - 0.02, 0, 1), HC.surf(0.56, my + 0.02, 0, 1));
  if (M.includes('scar_forehead')) scarLine(HC.surf(0.1, 0.4, 0, 1), HC.surf(0.22, 0.3, 0, 1));
  if (M.includes('scar_eye_r')) scarLine(HC.surf(0.25, eyeY + 0.18, 0, 1), HC.surf(0.4, eyeY - 0.12, 0, 1));

  // barba / bigode (reaproveita o desenho do fv 2)
  toonFacialHair(S, HC);
}
