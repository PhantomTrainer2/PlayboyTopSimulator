// V5 (pacote N) — base genérica de NECESSIDADES: barras 0–100 por token que andam com o tempo de JOGO (hora da cena
// ativa + dia do calendário). Usada no servidor (simulação, server/mods/needs.js) e no cliente (HUD, animação).
// Módulo puro (sem DOM): o servidor importa direto daqui.
//
//   token.needs = { hunger: 23.5, thirst: 40, fatigue: 12, stomach: 30, ... }   (só o servidor/mestre escreve)
//   room.state.settings.needs = { on, npcs, speed, longH, shortH, maxJump, warn, needs: { [id]: { on, rate } }, states, custom, rest }
//
// Para registrar uma barra nova (pacotes seguintes: temperatura, bexiga, intestino, nojo, sujeira…), num módulo
// COMPARTILHADO importado pelo mod do cliente E pelo do servidor:
//   import { registerNeed } from '../needs/registry.js';
//   registerNeed({ id: 'bladder', label: 'Bexiga', icon: '🚽', color: '#e8d24a', rate: 8, start: 10,
//     thresholds: [{ at: 70, label: 'Apertado', warn: 'precisa ir ao banheiro', mods: { leg: 'dizzy' } }] });
// Documentação completa: tools/qa/v5/needs_api.md.

/** id → definição (normalizada). */
export const NEEDS = new Map();
let _sorted = null;

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const clampN = (v, a, b, d) => Math.min(b, Math.max(a, num(v, d)));

/** Normaliza um limiar: { at (≥) | below (≤), id, label, icon, warn, mods, speed, expr, cond, fx, hpPerHour, bubble, shots, every, state, block } */
function normThreshold(t, i, def) {
  const o = { ...t };
  o.id = String(t.id || `${def.id}${i + 1}`);
  o.label = String(t.label || def.label);
  o.icon = String(t.icon || def.icon);
  if (t.below != null) o.below = num(t.below, 0); else o.at = num(t.at, 50);
  o.speed = clampN(t.speed, 0.1, 2, 1);
  o.sev = clampN(t.sev, 0, 1, Math.min(1, 0.35 + 0.22 * i));
  return o;
}

/**
 * Registra uma necessidade. Campos (todos opcionais, menos id):
 *   id, label, icon, color, order (posição na HUD), start (valor inicial), rate (pontos por hora de jogo; negativo
 *   desce), sleepMul / restMul (multiplicador da taxa dormindo / descansando acordado), min, max, default (ligada nas
 *   mesas novas), hud ('always' | 'warn' = só a partir do 1º limiar | 'gm' = só o mestre vê), capacity (true = barra de
 *   capacidade: comer/beber recusa acima do máximo — o estômago), thresholds [...], tick (só no servidor:
 *   ({ value, hours, tok, room, scene, cfg, resting }) → valor novo ou undefined = taxa normal), desc.
 */
export function registerNeed(def) {
  if (!def || typeof def.id !== 'string' || !/^[\w-]{1,24}$/.test(def.id)) throw new Error('registerNeed: id inválido');
  const d = {
    label: def.id, icon: '•', color: '#9aa4b0', order: 100, start: 0, rate: 0, sleepMul: 1, restMul: 1, min: 0, max: 100,
    default: true, hud: 'always', capacity: false, desc: '', ...def,
  };
  d.start = clampN(d.start, d.min, d.max, d.min);
  d.thresholds = (Array.isArray(def.thresholds) ? def.thresholds : []).map((t, i) => normThreshold(t, i, d));
  NEEDS.set(d.id, d);
  _sorted = null;
  return d;
}

/** Lista na ordem da HUD. */
export function needList() {
  if (!_sorted) _sorted = [...NEEDS.values()].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  return _sorted;
}
export const needDef = id => NEEDS.get(id) || null;

/** Limiares ativos para um valor (do mais leve ao mais forte). */
export function activeThresholds(def, value) {
  const out = [];
  if (!def) return out;
  for (const t of def.thresholds) if (t.below != null ? value <= t.below : value >= t.at) out.push(t);
  return out;
}
/** Nível (0 = nenhum limiar, 1 = o primeiro…) — para avisos de mudança. */
export function levelOf(def, value) { return activeThresholds(def, value).length; }
/** O limiar mais forte ativo (ou null). */
export function topThreshold(def, value) { const a = activeThresholds(def, value); return a.length ? a[a.length - 1] : null; }

// ---------------------------------------------------------------- configuração da mesa
export const CFG_DEFAULT = {
  on: true,        // a mesa usa necessidades
  npcs: false,     // NPCs (tokens sem dono jogador) também têm fome/sede/cansaço
  speed: 1,        // multiplicador geral das taxas
  longH: 8,        // horas de sono para o descanso longo
  shortH: 1,       // horas de descanso para o descanso curto
  maxJump: 24,     // um salto maior de relógio (em horas) conta só até aqui
  warn: true,      // avisa o dono quando passa de um limiar
  conds: true,     // aplica as condições do sistema da mesa nos limiares (fatigado, exausto…)
};

/** Configuração efetiva (padrões + o que o mestre mudou). */
export function needsCfg(settings) {
  const raw = (settings && typeof settings.needs === 'object' && settings.needs) || {};
  const c = { ...CFG_DEFAULT };
  for (const k of Object.keys(CFG_DEFAULT)) if (k in raw) c[k] = typeof CFG_DEFAULT[k] === 'boolean' ? !!raw[k] : num(raw[k], CFG_DEFAULT[k]);
  c.speed = clampN(c.speed, 0, 20, 1);
  c.longH = clampN(c.longH, 0.5, 24, 8);
  c.shortH = clampN(c.shortH, 0.1, 12, 1);
  c.maxJump = clampN(c.maxJump, 1, 240, 24);
  c.needs = {};
  for (const d of needList()) {
    const r = raw.needs?.[d.id] || {};
    c.needs[d.id] = { on: r.on == null ? d.default !== false : !!r.on, rate: clampN(r.rate, -50, 50, 1) /* multiplicador */ };
  }
  c.states = raw.states && typeof raw.states === 'object' ? raw.states : {};
  c.custom = raw.custom && typeof raw.custom === 'object' ? raw.custom : {};
  c.rest = raw.rest && typeof raw.rest === 'object' ? raw.rest : {};
  return c;
}
/** A necessidade está ligada nesta mesa? */
export const needOn = (cfg, id) => !!(cfg?.on && cfg.needs?.[id]?.on);

/** Valor atual de uma necessidade num token (com o valor inicial quando ainda não existe). */
export function needValue(tok, id) {
  const v = tok?.needs?.[id];
  if (Number.isFinite(v)) return v;
  return NEEDS.get(id)?.start ?? 0;
}

/** O token entra na simulação? (mesa ligada; jogador dono ou "NPCs também"; o mestre pode ligar/desligar por token) */
export function tracked(cfg, tok, hasPlayerOwner) {
  if (!cfg?.on || !tok || tok.kind !== 'token') return false;
  if (tok.needsOff === true) return false;
  if (tok.needsOn === true) return true;
  return !!(hasPlayerOwner || cfg.npcs);
}

// ---------------------------------------------------------------- necessidades de fábrica
// Condições do sistema por limiar (cond: { sistema: idDaCondição }) — o servidor aplica como efeito (source 'needs').
registerNeed({
  id: 'hunger', label: 'Fome', icon: '🍖', color: '#e39a3b', order: 10, start: 15, rate: 4, sleepMul: 0.5, restMul: 0.9,
  desc: 'Sobe com o tempo; comer diminui.',
  thresholds: [
    { at: 50, id: 'hungry', label: 'Com fome', icon: '🍽️', warn: 'está com fome', bubble: '🍽️', shots: ['growl'], every: 40 },
    { at: 75, id: 'starving', label: 'Faminto', icon: '😫', warn: 'está faminto(a) — precisa comer', mods: { weak: 1, arms: 'belly' }, speed: 0.9, expr: 'tired', bubble: '🍽️', shots: ['growl'], every: 25,
      cond: { tormenta20: 'fraco', 'ordem-paranormal': 'debilitado' } },
    { at: 100, id: 'starve', label: 'Inanição', icon: '💀', warn: 'está morrendo de fome! (perde PV)', mods: { weak: 1, arms: 'belly' }, speed: 0.75, expr: 'pain', hpPerHour: 1, fx: { saturation: 0.85, vignette: 0.6 },
      cond: { tormenta20: 'fraco', 'ordem-paranormal': 'debilitado', dnd5e: 'exaustao' } },
  ],
});
registerNeed({
  id: 'thirst', label: 'Sede', icon: '💧', color: '#4aa8ff', order: 20, start: 10, rate: 6, sleepMul: 0.5, restMul: 0.9,
  desc: 'Sobe mais rápido que a fome; beber diminui.',
  thresholds: [
    { at: 50, id: 'thirsty', label: 'Com sede', icon: '💧', warn: 'está com sede', bubble: '💧' },
    { at: 75, id: 'dehydrated', label: 'Desidratado', icon: '🥵', warn: 'está desidratado(a) — precisa beber', mods: { weak: 1 }, speed: 0.9, expr: 'tired', bubble: '💧',
      cond: { tormenta20: 'fatigado', 'ordem-paranormal': 'fatigado' } },
    { at: 100, id: 'parched', label: 'Desidratação grave', icon: '💀', warn: 'está morrendo de sede! (perde PV)', mods: { weak: 1, leg: 'dizzy' }, speed: 0.7, expr: 'dizzy', hpPerHour: 2, fx: { vignette: 0.8, saturation: 0.8 },
      cond: { tormenta20: 'exausto', 'ordem-paranormal': 'fatigado', dnd5e: 'exaustao' } },
  ],
});
registerNeed({
  id: 'fatigue', label: 'Cansaço', icon: '😴', color: '#9b7cff', order: 30, start: 10, rate: 4, sleepMul: -3.2, restMul: -0.5,
  desc: 'Sobe acordado; dormir (descanso longo) e descansar (curto) diminuem.',
  thresholds: [
    { at: 50, id: 'tired', label: 'Cansado', icon: '🥱', warn: 'está cansado(a)', shots: ['yawn'], every: 30, expr: 'tired' },
    { at: 70, id: 'weary', label: 'Muito cansado', icon: '😩', warn: 'está muito cansado(a) — precisa descansar', mods: { weak: 1 }, speed: 0.9, expr: 'tired', shots: ['yawn'], every: 18,
      cond: { tormenta20: 'fatigado', 'ordem-paranormal': 'fatigado', dnd5e: 'exaustao' } },
    { at: 90, id: 'exhausted', label: 'Exausto', icon: '🥴', warn: 'está exausto(a) — precisa dormir!', mods: { weak: 1, leg: 'dizzy' }, speed: 0.75, expr: 'tired', shots: ['yawn'], every: 12, fx: { vignette: 0.9, saturation: 0.85 },
      cond: { tormenta20: 'exausto', 'ordem-paranormal': 'fatigado', dnd5e: 'exaustao' } },
  ],
});
registerNeed({
  id: 'stomach', label: 'Estômago', icon: '🫃', color: '#c98a5a', order: 40, start: 25, rate: -20, sleepMul: 1, restMul: 1, capacity: true, hud: 'always',
  desc: 'Quanto está cheio: comida e bebida ocupam; digere com o tempo. Cheio = não come nem bebe mais.',
  thresholds: [
    { at: 85, id: 'stuffed', label: 'Empanturrado', icon: '🤰', warn: 'está empanturrado(a)', mods: { arms: 'belly' }, speed: 0.9, bubble: '😮‍💨' },
    { at: 100, id: 'full', label: 'Cheio', icon: '🛑', block: true },
  ],
});
