// V7 (W2j, 30) — uniformes e peças de saúde pintados no boneco: touca cirúrgica, curativo na cabeça (chapéus, em
// gear.js/drawHat) e estetoscópio (pescoço, em gear.js/drawNeckAcc). Jaleco, avental de paciente e jaqueta de paramédico
// são peças de tronco do catálogo (AR, catalog.js) e usam o desenho de tronco que já existe (clothes.js).
// Este módulo não importa gear.js (evita ciclo): quem chama passa os auxiliares que precisa.
// Também guarda a tabela de uniforme por papel de saúde (HEALTH_LOOK) e a mídia pronta do NPC (healthMedia).
import { rgba, shade, deepen, outline } from './util.js';
import { randomRecipe, applyOutfit } from '../catalog.js';
import { tubeFrom, paintTube, armSamples, legSamples, torsoSurf as torsoSurfBody } from './body.js'; // W4 (hospital, item 30): tipoia e gesso

/** Chapéus deste módulo (gear.js desvia para cá). */
export const HEALTH_HATS = new Set(['surgical_cap', 'head_bandage']);

/**
 * Desenha o chapéu de saúde no lado da frente. `h` = { crown, band, dome, boxOf, paintCloth } de gear.js.
 *  - surgical_cap (touca cirúrgica): calota justa de tecido, com a faixa de elástico na testa.
 *  - head_bandage (curativo na cabeça): faixa branca enrolada na cabeça, sem calota.
 */
export function drawHealthHat(S, HC, id, col, h) {
  const { band, dome, boxOf, paintCloth, crown } = h;
  if (id === 'surgical_cap') {
    // V7 face9: fv 2 encaixa a touca mais justa (calota com o contorno da cabeça maior; antes flutuava)
    const f2 = S.r?.face?.fv === 2;
    if (f2) {
      // V7 Rostos 11b (fv 2): calota em anéis que seguem o crânio e descem atrás das orelhas (antes era um disco chapado
      // com o cabelo aparecendo por baixo). fv 1 segue o desenho antigo abaixo.
      const ys = [-0.04, 0.08, 0.2, 0.32, 0.42, 0.5, 0.56];
      crown(ys.map((y, i) => { const a = HC.at(y), k = i === ys.length - 1 ? 0.7 : 1; return { y, hw: (a[1] + 0.24) * k, zf: (a[2] + 0.24) * k, zb: (a[3] + 0.24) * k }; }), col);
      band(0.12, 0.2, 0.36, '#e6f4f2');
      return;
    }
    const d = dome(S, HC, 0.2, f2 ? 0.26 : 0.34);
    const o = HC.outline(f2 ? 0.16 : 0.2, 1, 0.3);
    paintCloth(S, d, col, 'cotton', boxOf([...o.L, ...o.R]), { seed: 9 });
    band(0.12, 0.2, 0.36, '#e6f4f2');
    return;
  }
  if (id === 'head_bandage') band(0.1, 0.22, 0.38, col);
}

/**
 * Estetoscópio: tubo escuro do pescoço até o peito (dois ramos que se encontram no diafragma prateado).
 * `torsoSurf` = o mesmo auxiliar de body.js que o lenço e a gravata usam; `col` = cor do tubo.
 */
export function drawStethoscope(S, col, torsoSurf) {
  const a = torsoSurf(S, 1, -0.4, 1, 0.012), c = torsoSurf(S, 1, 0.4, 1, 0.012);
  const d = torsoSurf(S, 3, 0.3, 1, 0.014);
  if (Math.max(a.vis || 0, c.vis || 0, d.vis || 0) < 0.15) return;
  const ctx = S.ctx;
  ctx.strokeStyle = col; ctx.lineWidth = S.px * 1.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(a.x, d.y + 0.03, d.x, d.y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.quadraticCurveTo(c.x, d.y + 0.03, d.x, d.y); ctx.stroke();
  ctx.beginPath(); ctx.arc(d.x, d.y, 0.007, 0, Math.PI * 2);
  ctx.fillStyle = '#c9ced6'; ctx.fill(); ctx.strokeStyle = rgba('#000', 0.3); ctx.lineWidth = S.px; ctx.stroke();
}

// W4 (hospital, item 30): tipoia (pescoço) e gesso (slot de pulso: 'arm_cast' = antebraço esquerdo, 'leg_cast' = canela esquerda).
// Só desenham quando o id está presente: bonecos sem eles ficam pixel-idênticos.
export const HEALTH_CASTS = new Set(['arm_cast', 'leg_cast']);

/**
 * W4 (hospital, item 30): tipoia. Faixa de pano do pescoço até o antebraço dobrado na frente do peito: duas alças (nuca → peito)
 * e o triângulo de tecido sobre o lado esquerdo do tronco, com nó no pescoço. Só aparece de frente (quem chama filtra fv).
 */
export function drawArmSling(S, col, torsoSurf = torsoSurfBody) {
  const nR = torsoSurf(S, 1, -0.38, 1, 0.012), nL = torsoSurf(S, 1, 0.38, 1, 0.012);
  const t1 = torsoSurf(S, 3, -0.3, 1, 0.014), t2 = torsoSurf(S, 3, 0.95, 1, 0.014), t3 = torsoSurf(S, 6, 0.9, 1, 0.014), t4 = torsoSurf(S, 5, 0.05, 1, 0.014);
  if (Math.max(t1.vis || 0, t2.vis || 0, t3.vis || 0) < 0.15) return;
  const ctx = S.ctx, dark = rgba(deepen(col, 0.55), 0.85);
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // alças: do pescoço (dois lados) até as pontas do triângulo
  ctx.strokeStyle = dark; ctx.lineWidth = S.px * 1.6 + 0.0075;
  ctx.beginPath(); ctx.moveTo(nR.x, nR.y); ctx.lineTo(t1.x, t1.y); ctx.moveTo(nL.x, nL.y); ctx.lineTo(t2.x, t2.y); ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 0.0075;
  ctx.beginPath(); ctx.moveTo(nR.x, nR.y); ctx.lineTo(t1.x, t1.y); ctx.moveTo(nL.x, nL.y); ctx.lineTo(t2.x, t2.y); ctx.stroke();
  // bolsa de tecido: triângulo (ponta perto do esterno, base no lado do braço, cotovelo embaixo)
  const poly = c => { c.beginPath(); c.moveTo(t1.x, t1.y); c.lineTo(t2.x, t2.y); c.quadraticCurveTo(t3.x + 0.006, t3.y - 0.004, t3.x, t3.y); c.quadraticCurveTo(t4.x, t4.y + 0.012, t1.x, t1.y); c.closePath(); };
  poly(ctx); ctx.fillStyle = col; ctx.fill();
  ctx.save(); poly(ctx); ctx.clip();
  const g = ctx.createLinearGradient(t1.x, t1.y, t3.x, t3.y);
  g.addColorStop(0, rgba('#ffffff', 0.18)); g.addColorStop(1, rgba('#000000', 0.2));
  ctx.fillStyle = g; ctx.fillRect(Math.min(t1.x, t3.x) - 0.05, Math.min(t1.y, t3.y) - 0.05, 0.3, 0.3);
  // dobras do tecido (do cotovelo para a ponta)
  ctx.strokeStyle = rgba(deepen(col, 0.6), 0.45); ctx.lineWidth = S.px;
  for (const k of [0.35, 0.65]) { ctx.beginPath(); ctx.moveTo(t3.x, t3.y); ctx.lineTo(t1.x + (t2.x - t1.x) * k, t1.y + (t2.y - t1.y) * k); ctx.stroke(); }
  ctx.restore();
  poly(ctx); outline(ctx, S, col);
  // nó no pescoço
  ctx.fillStyle = shade(col, -0.12); ctx.beginPath(); ctx.arc(nL.x, nL.y, 0.0075, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = S.px; ctx.stroke();
  ctx.restore();
}

/** Manga de gesso: tubo grosso off-white com faixas diagonais de atadura, bordas e (com detalhe) rabiscos de assinatura. */
function paintCast(S, pts, col, seed) {
  if (pts.length < 2) return;
  const first = pts[0], last = pts[pts.length - 1];
  first.l += 0.003; first.r += 0.003; last.l += 0.003; last.r += 0.003; // bordas arredondadas, um pouco mais grossas
  paintTube(S, pts, col, { gloss: 0.1, k: 0.9, capStart: true, capEnd: true, after: c => {
    // faixas de atadura: riscos diagonais ao longo do tubo
    c.strokeStyle = rgba(deepen(col, 0.5), 0.3); c.lineWidth = S.px * 1.1;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      for (const t of [0.25, 0.75]) {
        const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, w = (a.l + a.r) / 2;
        c.beginPath(); c.moveTo(x - w, y - 0.004); c.lineTo(x + w, y + 0.004); c.stroke();
      }
    }
    // rabiscos de assinatura (cores de caneta), determinísticos pela semente
    if (S.detail > 0) {
      const m = pts[Math.floor(pts.length / 2)], w = (m.l + m.r) / 2 * 0.5;
      c.lineWidth = S.px * 0.9; c.lineCap = 'round';
      c.strokeStyle = rgba(seed % 2 ? '#2d5f8e' : '#8e1d22', 0.7);
      c.beginPath(); c.moveTo(m.x - w, m.y - 0.004); c.quadraticCurveTo(m.x - w * 0.2, m.y - 0.014, m.x, m.y - 0.004); c.quadraticCurveTo(m.x + w * 0.3, m.y + 0.006, m.x + w, m.y - 0.006); c.stroke();
    }
  } });
}

/** W4 (hospital, item 30): gesso no antebraço esquerdo (do cotovelo até perto do pulso; a mão fica de fora). */
export function drawArmCast(S, A, col) {
  if (A.side < 0) return;
  const fu = S.D.upper / (S.D.upper + S.D.fore);
  const pts = tubeFrom(S, armSamples(S, A), fu + (1 - fu) * 0.05, 0.93, 0.0045);
  paintCast(S, pts, col || '#f1efe9', S.r.seed || 0);
}

/** W4 (hospital, item 30): gesso na perna esquerda (do joelho até o tornozelo; o pé e o calçado ficam de fora). Chamado por painter.js/drawLeg. */
export function drawLegCast(S, Lg) {
  const it = S.r.acc?.wrist;
  if (!it || it.id !== 'leg_cast' || Lg.side < 0) return;
  const fk = S.D.thigh / (S.D.thigh + S.D.shin);
  const pts = tubeFrom(S, legSamples(S, Lg), fk * 0.98, fk + (1 - fk) * 0.9, 0.0055);
  paintCast(S, pts, it.color || '#f1efe9', S.r.seed || 0);
}

// ------------------------------------------------------------------ uniforme por papel (saúde)
const L = (top, armor, bottom, shoes, extra = {}) => ({ clothes: { top, armor, bottom, shoes, outer: { id: 'none' } }, ...extra });
const SCRUB = c => L({ id: 'shirt', color: c }, { id: 'none' }, { id: 'pants', color: c }, { id: 'sneakers', color: '#f1efe9' });

/** Uniforme por papel de saúde (NPC criado pelo hospital). Papel sem entrada = roupa comum (sem mídia própria). */
export const HEALTH_LOOK = {
  // médico: jaleco branco sobre a camisa, estetoscópio no pescoço
  doctor: L({ id: 'shirt', color: '#7aa6c2' }, { id: 'lab_coat', color: '#f4f6f8' }, { id: 'pants', color: '#2b2f36' }, { id: 'dress_shoes', color: '#14161c' }, { acc: { neck: { id: 'stethoscope', color: '#2a2e35' } } }),
  // cirurgião e anestesista: pijama cirúrgico (scrub), touca e máscara
  surgeon: { ...SCRUB('#3aa6a0'), acc: { hat: { id: 'surgical_cap', color: '#3aa6a0' }, mask: { id: 'medical', color: '#9ec8e0' } } },
  anesthetist: { ...SCRUB('#2f6fa0'), acc: { hat: { id: 'surgical_cap', color: '#2f6fa0' }, mask: { id: 'medical', color: '#9ec8e0' } } },
  // enfermeira(o): scrub azul-claro, máscara; no posto, estetoscópio
  nurse: { ...SCRUB('#c7e4f0'), acc: { mask: { id: 'medical', color: '#9ec8e0' }, neck: { id: 'stethoscope', color: '#2a2e35' } } },
  // recepção: camisa social com colete vermelho
  receptionist: L({ id: 'shirt', color: '#f4f1ea' }, { id: 'waistcoat', color: '#8e1d22' }, { id: 'pants', color: '#2b2f36' }, { id: 'dress_shoes', color: '#14161c' }),
  // segurança da entrada: mesma farda do supermercado
  security: L({ id: 'shirt', color: '#1d2a4a' }, { id: 'waistcoat', color: '#1d2a4a' }, { id: 'pants', color: '#14161c' }, { id: 'combat_boots', color: '#14161c' }, { acc: { hat: { id: 'cap', color: '#14161c' } } }),
  // faxineiro: camisa azul-clara e calça de trabalho
  janitor: L({ id: 'shirt', color: '#7fb8d6' }, { id: 'none' }, { id: 'pants', color: '#3a4a5a' }, { id: 'combat_boots', color: '#3b3f46' }),
  // paramédico: jaqueta laranja de paramédico
  paramedic: L({ id: 'shirt', color: '#f4f4f1' }, { id: 'paramedic_jacket', color: '#e8702a' }, { id: 'pants', color: '#2b2f36' }, { id: 'combat_boots', color: '#14161c' }),
  // técnico de raio-X: avental de chumbo (apron escuro)
  xray: L({ id: 'shirt', color: '#f4f4f1' }, { id: 'apron', color: '#5a6b7a', color2: '#8a9aa8' }, { id: 'pants', color: '#2b2f36' }, { id: 'sneakers', color: '#f1efe9' }),
  // laboratório: jaleco e óculos de proteção
  lab: L({ id: 'shirt', color: '#f4f4f1' }, { id: 'lab_coat', color: '#f4f6f8' }, { id: 'pants', color: '#2b2f36' }, { id: 'sneakers', color: '#f1efe9' }, { acc: { glasses: { id: 'goggles', color: '#5a3a22' } } }),
  // legista: scrub escuro, avental e máscara
  morgue: { ...SCRUB('#3a4a5a'), acc: { mask: { id: 'medical', color: '#9ec8e0' } } },
  // paciente: avental de hospital (azul) e calça de pijama; às vezes com curativo na cabeça
  patient: L({ id: 'shirt', color: '#9ecbe6' }, { id: 'hospital_gown', color: '#9ecbe6' }, { id: 'pants', color: '#7fb1d1' }, { id: 'sneakers', color: '#f1efe9' }),
};

/** Recipe de boneco para um papel de saúde; `name` vai no registro. Papel sem uniforme → recipe comum. */
export function healthRecipe(role, seed, name = '', opts = {}) {
  const look = HEALTH_LOOK[role];
  const base = opts.base || (seed % 2 ? 'fem' : 'masc');
  let r = randomRecipe(seed >>> 0 || 1, { era: 'moderno', base });
  if (look) r = { ...applyOutfit(r, look), acc: { ...(r.acc || {}), hat: { id: 'none' }, ...(look.acc || {}) } };
  // paciente: uma em cada três com curativo na cabeça
  if (role === 'patient' && seed % 3 === 0) r = { ...r, acc: { ...(r.acc || {}), hat: { id: 'head_bandage', color: '#f1efe9' } } };
  // W4 (hospital, item 30): ~25% dos pacientes de tipoia e ~20% de gesso (braço ou perna), sorteio pela semente; nunca os dois
  if (role === 'patient') {
    const h = Math.imul((seed >>> 0) ^ 0x9e3779b9, 2654435761) >>> 0, roll = (h >>> 8) % 100;
    if (roll < 25) r = { ...r, acc: { ...(r.acc || {}), neck: { id: 'arm_sling', color: '#f1efe9' } } };
    else if (roll < 45) r = { ...r, acc: { ...(r.acc || {}), wrist: { id: h & 1 ? 'arm_cast' : 'leg_cast', color: '#f1efe9' } } };
  }
  return { ...r, name };
}

/** Mídia pronta para o token (boneco com o uniforme do papel). Papel sem uniforme → null (roupa comum). */
export function healthMedia(role, seed, name, opts = {}) {
  if (!HEALTH_LOOK[role] && !opts.force) return null;
  return { type: 'doll', recipe: healthRecipe(role, seed, name, opts) };
}
