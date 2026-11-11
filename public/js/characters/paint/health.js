// V7 (W2j, 30) — uniformes e peças de saúde pintados no boneco: touca cirúrgica, curativo na cabeça (chapéus, em
// gear.js/drawHat) e estetoscópio (pescoço, em gear.js/drawNeckAcc). Jaleco, avental de paciente e jaqueta de paramédico
// são peças de tronco do catálogo (AR, catalog.js) e usam o desenho de tronco que já existe (clothes.js).
// Este módulo não importa gear.js (evita ciclo): quem chama passa os auxiliares que precisa.
// Também guarda a tabela de uniforme por papel de saúde (HEALTH_LOOK) e a mídia pronta do NPC (healthMedia).
import { rgba } from './util.js';
import { randomRecipe, applyOutfit } from '../catalog.js';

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
  return { ...r, name };
}

/** Mídia pronta para o token (boneco com o uniforme do papel). Papel sem uniforme → null (roupa comum). */
export function healthMedia(role, seed, name, opts = {}) {
  if (!HEALTH_LOOK[role] && !opts.force) return null;
  return { type: 'doll', recipe: healthRecipe(role, seed, name, opts) };
}
