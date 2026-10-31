// V5 (pacote N, item 112) — ESTADOS com animação que só o mestre aplica num token (resfriado, com calor, com frio,
// debilitado, sangrando, mancando, braço/perna ferida, tonto, enjoado…). Módulo puro (cliente e servidor).
//
//   token.states = { [id]: { s: 0..1 (intensidade), hot?: n|null, cold?: n|null, t: ms } }   (só o servidor/mestre escreve)
//     hot/cold = sobrescreve, só neste token, quanto um consumível quente/gelado baixa a intensidade (0 = não baixa).
//   room.state.settings.needs.states[id] = ajustes do mestre para a mesa (mesmos campos da definição)
//   room.state.settings.needs.custom[id] = estados criados pelo mestre (definição completa)
//
// Definição: { id, label, say (frase no chat: "está com frio"), icon, mods: { leg, weak, arms, shiver }, expr, speed, shots: ['sneeze'…], every (s),
//   cureHot, cureCold (quanto baixa por consumível quente/gelado), rest (quanto baixa por descanso longo; curto = metade),
//   decay (por hora de jogo), hpPerHour (perde PV por hora de jogo), cond: { sistema: condição }, fx: { efeito de tela do dono },
//   drip (gotas de sangue), desc }
// mods.leg: 'limp' (mancando) | 'limp2' (perna ferida) | 'dizzy' (cambaleando) | 'squirm' (apertado, V5 Q1) · mods.arms: 'arm'
// (segura o braço ferido) | 'belly' (mão na barriga) | 'cold' (abraça o corpo) | 'hot' (abana o rosto) | 'crotch' (segurando,
// apertado) | 'nose' (tapando o nariz) · mods.weak (0..1 curvado, sem força) ·
// mods.shiver (0..1 tremendo). Animações de uma vez (shots): sneeze, cough, yawn, retch, wipe_brow, growl.
import { needList, needValue, needOn, activeThresholds } from './registry.js';

export const STATE_DEFS = [
  { id: 'resfriado', say: 'está resfriado(a)', label: 'Resfriado', icon: '🤧', mods: { shiver: 0.35 }, expr: 'sick', speed: 0.95, shots: ['sneeze', 'cough'], every: 14, cureHot: 0.25, cureCold: 0, rest: 0.35, decay: 0.01, desc: 'Espirra e tosse; bebida/comida quente ajuda.' },
  { id: 'febre', say: 'está com febre', label: 'Febre', icon: '🤒', mods: { shiver: 1, weak: 0.7 }, expr: 'sick', speed: 0.85, shots: ['cough'], every: 22, cureHot: 0, cureCold: 0.1, rest: 0.4, decay: 0.01, fx: { saturation: 0.9, vignette: 0.45 }, desc: 'Treme e fica sem força.' },
  { id: 'calor', say: 'está com calor', label: 'Com calor', icon: '🥵', mods: { arms: 'hot' }, expr: 'hot', speed: 0.95, shots: ['wipe_brow'], every: 12, cureHot: 0, cureCold: 0.35, rest: 0.2, decay: 0.15, desc: 'Abana o rosto e enxuga o suor; gelados ajudam.' },
  { id: 'frio', say: 'está com frio', label: 'Com frio', icon: '🥶', mods: { arms: 'cold', shiver: 1 }, expr: 'cold', speed: 0.9, cureHot: 0.35, cureCold: 0, rest: 0.2, decay: 0.15, desc: 'Abraça o corpo e treme; quentes ajudam.' },
  { id: 'debilitado', say: 'está debilitado(a)', label: 'Debilitado', icon: '😩', mods: { weak: 1 }, expr: 'tired', speed: 0.8, rest: 0.5, decay: 0, cond: { 'ordem-paranormal': 'debilitado', tormenta20: 'fraco' }, desc: 'Curvado, sem força.' },
  { id: 'sangrando', say: 'está sangrando', label: 'Sangrando', icon: '🩸', mods: { arms: 'belly' }, expr: 'pain', speed: 0.9, hpPerHour: 3, drip: true, rest: 0, decay: 0, cond: { 'ordem-paranormal': 'sangrando', tormenta20: 'sangrando', generic: 'sangrando' }, desc: 'Aperta o ferimento e pinga sangue; perde PV com o tempo.' },
  { id: 'mancando', say: 'está mancando', label: 'Mancando', icon: '🦯', mods: { leg: 'limp' }, expr: '', speed: 0.65, rest: 0.25, decay: 0, desc: 'Anda mancando (compõe com o estilo de andar).' },
  { id: 'perna_ferida', say: 'está com a perna ferida', label: 'Perna ferida', icon: '🦵', mods: { leg: 'limp2' }, expr: 'pain', speed: 0.5, rest: 0.15, decay: 0, cond: { tormenta20: 'lento', 'ordem-paranormal': 'lento' }, desc: 'Arrasta a perna ferida.' },
  { id: 'braco_ferido', say: 'está com o braço ferido', label: 'Braço ferido', icon: '💪', mods: { arms: 'arm' }, expr: 'pain', speed: 1, rest: 0.15, decay: 0, desc: 'Segura o braço ferido junto ao corpo.' },
  { id: 'tonto', say: 'está tonto(a)', label: 'Tonto', icon: '😵‍💫', mods: { leg: 'dizzy' }, expr: 'dizzy', speed: 0.8, rest: 1, decay: 0.5, fx: { drunk: 0.3 }, desc: 'Cambaleia; a tela gira um pouco para o dono.' },
  { id: 'enjoado', say: 'está enjoado(a)', label: 'Enjoado', icon: '🤢', mods: { arms: 'belly', weak: 0.5 }, expr: 'disgusted', speed: 0.9, shots: ['retch'], every: 18, cureHot: 0, cureCold: 0.1, rest: 0.6, decay: 0.2, cond: { tormenta20: 'enjoado' }, desc: 'Mão na barriga, ânsia de vômito.' },
];
export const MOD_OPTIONS = {
  leg: [['', '— nenhuma —'], ['limp', '🦯 Mancando'], ['limp2', '🦵 Arrastando a perna'], ['dizzy', '😵‍💫 Cambaleando'], ['squirm', '😖 Apertado (pernas juntas, pulinhos)']],
  arms: [['', '— nenhuma —'], ['arm', '💪 Segurando o braço'], ['belly', '🤢 Mão na barriga'], ['cold', '🥶 Abraçando o corpo'], ['hot', '🥵 Abanando o rosto'], ['crotch', '😖 Mãos segurando (apertado)'], ['nose', '🤏 Tapando o nariz']],
  shots: [['sneeze', '🤧 Espirrar'], ['cough', '😷 Tossir'], ['yawn', '🥱 Bocejar'], ['retch', '🤮 Ânsia'], ['wipe_brow', '😓 Enxugar a testa'], ['growl', '🍽️ Barriga roncando']],
  expr: [['', '— nenhuma —'], ['pain', '😣 Dor'], ['sick', '🤒 Doente'], ['tired', '😩 Cansado'], ['cold', '🥶 Frio'], ['hot', '🥵 Calor'], ['dizzy', '😵‍💫 Tonto'], ['disgusted', '🤢 Enjoado'], ['sad', '😢 Triste'], ['scared', '😨 Assustado']],
};
const BY_ID = new Map(STATE_DEFS.map(d => [d.id, d]));
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

/** Definição efetiva de um estado na mesa (padrão + ajustes do mestre; ou o estado criado pelo mestre). */
export function stateDef(cfg, id) {
  const base = BY_ID.get(id) || cfg?.custom?.[id] || null;
  if (!base) return null;
  const over = cfg?.states?.[id];
  if (!over) return base;
  return { ...base, ...over, mods: { ...(base.mods || {}), ...(over.mods || {}) }, id };
}
/** Todos os estados (fábrica + criados pelo mestre), já com os ajustes. */
export function allStates(cfg) {
  const out = STATE_DEFS.map(d => stateDef(cfg, d.id));
  for (const id of Object.keys(cfg?.custom || {})) if (!BY_ID.has(id)) out.push(stateDef(cfg, id));
  return out.filter(Boolean);
}

/** Limpa uma definição vinda do mestre (estado novo ou ajuste). */
export function cleanStateDef(raw, { full = false } = {}) {
  const o = {};
  const s = (v, n) => String(v ?? '').slice(0, n);
  if (raw.label != null) o.label = s(raw.label, 40).trim() || 'Estado';
  if (raw.icon != null) o.icon = s(raw.icon, 8).trim() || '❗';
  if (raw.desc != null) o.desc = s(raw.desc, 200);
  if (raw.say != null) o.say = s(raw.say, 60);
  if (raw.expr != null) o.expr = MOD_OPTIONS.expr.some(x => x[0] === raw.expr) ? raw.expr : '';
  for (const [k, a, b] of [['speed', 0.1, 1.5], ['cureHot', 0, 1], ['cureCold', 0, 1], ['rest', 0, 1], ['decay', 0, 5], ['hpPerHour', 0, 100], ['every', 4, 300]]) {
    if (raw[k] != null && raw[k] !== '') o[k] = Math.min(b, Math.max(a, num(raw[k], a)));
  }
  if (raw.drip != null) o.drip = !!raw.drip;
  if (raw.mods && typeof raw.mods === 'object') {
    const m = {};
    if ('leg' in raw.mods) m.leg = MOD_OPTIONS.leg.some(x => x[0] === raw.mods.leg) ? raw.mods.leg : '';
    if ('arms' in raw.mods) m.arms = MOD_OPTIONS.arms.some(x => x[0] === raw.mods.arms) ? raw.mods.arms : '';
    if ('weak' in raw.mods) m.weak = Math.min(1, Math.max(0, num(raw.mods.weak, 0)));
    if ('shiver' in raw.mods) m.shiver = Math.min(1, Math.max(0, num(raw.mods.shiver, 0)));
    o.mods = m;
  }
  if (Array.isArray(raw.shots)) o.shots = raw.shots.filter(x => MOD_OPTIONS.shots.some(y => y[0] === x)).slice(0, 4);
  if (raw.cond && typeof raw.cond === 'object') {
    const c = {};
    for (const [k, v] of Object.entries(raw.cond)) if (/^[\w-]{1,40}$/.test(k) && typeof v === 'string' && /^[\w-]{0,40}$/.test(v)) c[k] = v;
    o.cond = c;
  }
  if (raw.fx && typeof raw.fx === 'object') {
    const f = {};
    for (const k of ['drunk', 'vignette', 'saturation', 'grain']) if (raw.fx[k] != null && raw.fx[k] !== '') f[k] = Math.min(2, Math.max(0, num(raw.fx[k], 0)));
    o.fx = f;
  }
  if (full) {
    o.label ||= 'Estado'; o.icon ||= '❗'; o.mods ||= {}; o.speed ??= 1; o.expr ??= ''; o.shots ||= []; o.every ??= 15;
  }
  return o;
}

// ---------------------------------------------------------------- modificadores do corpo (animação, velocidade, efeitos)
const LEG_RANK = { limp2: 3, limp: 2, squirm: 1.5, dizzy: 1 }; // V5 (Q1): squirm = apertado para ir ao banheiro
const ARM_RANK = { nose: 5, arm: 4, crotch: 3.5, belly: 3, cold: 2, hot: 1 }; // V5 (Q1): crotch = segurando (apertado), nose = tapando o nariz
const EXPR_RANK = { pain: 7, sick: 6, dizzy: 5, disgusted: 4, cold: 3, hot: 2, tired: 1 };

/**
 * Tudo o que muda no corpo de um token pelos estados e pelas necessidades (limiares).
 * → null (nada) ou { leg, weak, arms, shiver, expr, speed, shots: [[nome, a cada s]], drip, fx, list: [{icon,label,src}] }
 */
export function bodyMods(cfg, tok) {
  if (!tok) return null;
  let leg = '', legR = 0, arms = '', armR = 0, weak = 0, shiver = 0, expr = '', exprR = 0, speed = 1, drip = false, fx = null;
  const shots = [], list = [];
  const take = (m, sev, src) => {
    if (!m) return;
    const mo = m.mods || {};
    if (mo.leg && (LEG_RANK[mo.leg] || 0) > legR) { leg = mo.leg; legR = LEG_RANK[mo.leg]; }
    if (mo.arms && (ARM_RANK[mo.arms] || 0) > armR) { arms = mo.arms; armR = ARM_RANK[mo.arms]; }
    if (mo.weak) weak = Math.max(weak, Math.min(1, mo.weak * (0.5 + sev * 0.5)));
    if (mo.shiver) shiver = Math.max(shiver, Math.min(1, mo.shiver * (0.4 + sev * 0.6)));
    if (m.expr && (EXPR_RANK[m.expr] || 0.5) > exprR) { expr = m.expr; exprR = EXPR_RANK[m.expr] || 0.5; }
    if (m.speed && m.speed < 1) speed = Math.min(speed, 1 - (1 - m.speed) * (0.4 + sev * 0.6));
    if (m.drip) drip = true;
    for (const s of m.shots || []) if (!shots.some(x => x[0] === s)) shots.push([s, Math.max(4, (m.every || 15) / (0.6 + sev * 0.6))]);
    if (m.fx) { fx ||= {}; for (const [k, v] of Object.entries(m.fx)) fx[k] = Math.max(fx[k] || 0, v * (k === 'saturation' ? 1 : (0.5 + sev * 0.5))); }
    list.push({ icon: m.icon, label: m.label, src });
  };
  const st = tok.states;
  if (st && typeof st === 'object') {
    for (const id in st) {
      const inst = st[id];
      const sev = Math.max(0, Math.min(1, num(inst?.s, 1)));
      if (sev < 0.05) continue;
      take(stateDef(cfg, id), sev, 'state');
    }
  }
  if (cfg?.on && tok.needs && tok.needsOff !== true) {
    for (const d of needList()) {
      if (!needOn(cfg, d.id)) continue;
      const a = activeThresholds(d, needValue(tok, d.id));
      if (a.length) take(a[a.length - 1], a[a.length - 1].sev, 'need');
    }
  }
  if (!list.length) return null;
  return { leg, weak, arms, shiver, expr, speed, shots, drip, fx, list };
}

/** Código de 4 letras dos modificadores de animação (perna, fraqueza, braços, tremor) — '' = nada. */
export function modsCode(m) {
  if (!m) return '';
  const L = m.leg === 'limp' ? 'L' : m.leg === 'limp2' ? 'M' : m.leg === 'dizzy' ? 'D' : m.leg === 'squirm' ? 'X' : '_';
  const W = m.weak >= 0.25 ? 'W' : '_';
  const A = m.arms === 'arm' ? 'A' : m.arms === 'belly' ? 'B' : m.arms === 'cold' ? 'C' : m.arms === 'hot' ? 'H' : m.arms === 'crotch' ? 'P' : m.arms === 'nose' ? 'N' : '_';
  const S = m.shiver >= 0.2 ? 'S' : '_';
  const code = L + W + A + S;
  return code === '____' ? '' : code;
}

/** Temperatura de um consumível pelo nome/dados: 'hot' | 'cold' | null (ver nutrition.js). */
export { tempOf } from './nutrition.js';
