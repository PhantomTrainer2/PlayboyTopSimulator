// Perícias da ficha usadas pelo movimento (pedidos 7/25 e 80): app.rules.skill (pacote K) quando existir;
// senão lê a ficha direto (componente "skills" do sistema, mesma fórmula de total que a ficha mostra).
// Altura do pulo: a maior entre Atletismo e Acrobacia; sem ficha, 1,15 m (V6, item 10: era 0,95).
import { evaluateDetailed } from '../shared/formula.js';

const ALIASES = {
  athletics: ['atletismo', 'athletics', 'escalar', 'saltar', 'climb', 'jump'],
  acrobatics: ['acrobacia', 'acrobatics', 'acrobacias', 'saltar', 'esquivar', 'reflexos'],
  stealth: ['furtividade', 'stealth', 'furtivo'],
};
const DEFAULT_JUMP = 1.15; // V6 (10): +20 cm; com a "borda" de 60 cm do pulo (movement.js) passa cerca e sobe em carro

function findSkillsNodes(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) { for (const n of node) findSkillsNodes(n, out); return out; }
  if (node.type === 'skills' && Array.isArray(node.list)) out.push(node);
  for (const v of Object.values(node)) if (v && typeof v === 'object') findSkillsNodes(v, out);
  return out;
}
const getPath = (o, p) => String(p).split('.').reduce((v, k) => (v == null ? v : v[k]), o);
const toNum = v => (typeof v === 'number' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : Number(v) || 0);

/** Lê a perícia da ficha: { mod, value, label, percentile } ou null. */
export function sheetSkill(app, tokenId, key) {
  const st = app.store;
  const tok = st.entity(tokenId);
  const actor = tok?.actorId ? st.actor(tok.actorId) : null;
  if (!actor || actor.stub) return null;
  const sys = st.system(actor.systemId);
  if (!sys) return null;
  const type = sys.actorTypes?.[actor.type] || sys.actorTypes?.[sys.defaultActorType] || Object.values(sys.actorTypes || {})[0];
  const nodes = findSkillsNodes(type?.layout).filter(n => n.path !== 'salvaguardas');
  const names = ALIASES[key] || [key];
  let data = null;
  try { data = app.scenes.getActorData(actor); } catch { data = actor.data; }
  for (const alias of names) {
    for (const node of nodes) {
      const sk = node.list.find(s => s.key === alias || String(s.label || '').toLowerCase() === alias);
      if (!sk) continue;
      const entry = getPath(data, `${node.path}.${sk.key}`) ?? {};
      const vars = { ...(sk.defaults || {}), ...(typeof entry === 'object' ? entry : { value: entry }) };
      for (const col of node.columns || []) if (vars[col.key] === undefined) vars[col.key] = col.default ?? (col.kind === 'checkbox' ? false : 0);
      vars.attr = sk.attr ? toNum(getPath(data, `${node.attrPath || 'atributos'}.${sk.attr}`)) : 0;
      for (const k of Object.keys(vars)) if (typeof vars[k] === 'boolean') vars[k] = vars[k] ? 1 : 0;
      let total = toNum(vars.value);
      if (node.total) { try { total = evaluateDetailed(node.total, data, vars, { dice: 'average' }).value; } catch { /* fórmula inválida */ } }
      const percentile = node.display === 'percentile' || sys.id === 'coc7';
      return { mod: total, value: total, label: sk.label || sk.key, percentile };
    }
  }
  return null;
}

/** Perícia pelo pacote de regras (K) ou pela ficha. */
export function skillOf(app, tokenId, key) {
  try {
    const r = app.rules?.skill?.(tokenId, key);
    // o pacote K já devolve `mod` como bônus equivalente de d20 (inclusive nos sistemas percentuais)
    if (r) return { mod: Number(r.mod ?? 0) || 0, value: Number(r.value ?? r.mod) || 0, label: r.label || key, percentile: false };
  } catch { /* pacote de regras com erro: cai para a ficha */ }
  return sheetSkill(app, tokenId, key);
}

/** Bônus "estilo d20" (percentual vira bônus: 25% → 0, 50% → +5, 75% → +10). */
export function skillBonus(r) {
  if (!r) return null;
  return r.percentile ? (r.value - 25) / 5 : r.mod;
}

const _cache = new Map();
/** Altura do pulo (m): 1,15 + 6 cm por ponto de bônus da melhor perícia (Atletismo ou Acrobacia), 0,55..2,0 m. */
export function jumpHeight(app, tokenId) {
  const now = performance.now();
  const c = _cache.get(tokenId);
  if (c && now - c.t < 2000) return c;
  const e = app.store.entity(tokenId);
  let height = DEFAULT_JUMP, from = null;
  if (typeof e?.jumpHeight === 'number' && e.jumpHeight > 0) { height = Math.min(4, e.jumpHeight); from = 'mestre'; }
  else {
    const a = skillOf(app, tokenId, 'athletics'), b = skillOf(app, tokenId, 'acrobatics');
    const ba = skillBonus(a), bb = skillBonus(b);
    if (ba != null || bb != null) {
      const best = Math.max(ba ?? -99, bb ?? -99);
      from = (ba ?? -99) >= (bb ?? -99) ? a.label : b.label;
      height = Math.max(0.55, Math.min(2.0, DEFAULT_JUMP + 0.06 * best));
    }
  }
  const r = { t: now, height, from };
  _cache.set(tokenId, r);
  return r;
}
const _sc = new Map();
function statFactor(app, tokenId, key, fn, none) {
  const now = performance.now();
  const c = _sc.get(tokenId + '|' + key);
  if (c && now - c.t < 2000) return c.v;
  const b = skillBonus(skillOf(app, tokenId, key));
  const v = b == null ? none : fn(b);
  _sc.set(tokenId + '|' + key, { t: now, v });
  return v;
}
/** V8 (2.2b): fator de velocidade ao carregar/arrastar pela Força: 0,5 (fraco) a 0,9 (forte); sem ficha 0,72 (o valor antigo). Cache de 2 s. */
export function carryFactor(app, tokenId) { return statFactor(app, tokenId, 'strength', b => Math.max(0.5, Math.min(0.9, 0.72 + 0.04 * b)), 0.72); }
/** V8 (2.1e): resistência (multiplicador do fôlego) por Constituição/Vigor: 0,6 a 1,8; sem ficha 1. Cache de 2 s. */
export function enduranceOf(app, tokenId) { return statFactor(app, tokenId, 'constitution', b => Math.max(0.6, Math.min(1.8, 1.2 + 0.12 * b)), 1); }
export function clearSkillCache() { _cache.clear(); _sc.clear(); }
