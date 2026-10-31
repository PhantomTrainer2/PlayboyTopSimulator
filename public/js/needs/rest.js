// V5 (pacote N, item 87) — descanso CURTO e LONGO pelas regras do sistema da mesa (usado pelo servidor).
//   D&D 5e   longo: PV cheios e todos os espaços de magia · curto: gasta 1 dado de vida (dado + mod. CON)
//   Tormenta20 longo (noite de sono): PV e PM += nível (dobro em cama/lugar confortável) · curto: o sistema não tem
//   Ordem Paranormal longo ("Dormir" no interlúdio): PV e PE += limite de PE (dobro confortável) · curto ("Relaxar"): SAN += limite de PE
//   Chamado de Cthulhu longo (um dia de descanso): +1 PV e PM cheios · curto (1 h): PM += horas
//   Genérico / sistemas da mesa: longo enche os recursos (PV, PM…) · curto: PV +25% e os outros +50% do máximo
// Os recursos de CLASSE do token (token.class.resources: espaços, fúria, ki…) também voltam (longo: todos; curto: os
// "de descanso curto") — feito no servidor com classes/catalog.js.
import { evaluate } from '../shared/formula.js';
import { deepClone, deepMerge, getPath, setPath } from '../core/util.js';

/** Dados efetivos da ficha (padrões do tipo + dados + derivados) — igual ao computeDerived da ficha, sem condições. */
export function effectiveData(actor, system) {
  const types = system?.actorTypes || {};
  const key = actor?.type && types[actor.type] ? actor.type : Object.keys(types)[0];
  const typeDef = key ? types[key] : { data: {}, derived: {} };
  const data = deepMerge(deepClone(typeDef.data || {}), deepClone(actor?.data || {}));
  const derived = Object.entries(typeDef.derived || {});
  for (let pass = 0; pass < 6 && derived.length; pass++) {
    let changed = false;
    for (const [path, formula] of derived) {
      let v;
      try { v = evaluate(formula, data); } catch { continue; }
      if (getPath(data, path) !== v) { setPath(data, path, v); changed = true; }
    }
    if (!changed) break;
  }
  return data;
}

const n0 = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const rollDie = s => 1 + Math.floor(Math.random() * Math.max(1, s));

/** Recurso { value, max } da ficha (com o máximo derivado). */
function res(data, eff, path) {
  const raw = getPath(data, path);
  const e = getPath(eff, path);
  if (raw && typeof raw === 'object') return { obj: true, value: n0(raw.value), max: n0(e?.max ?? raw.max) };
  if (typeof raw === 'number') return { obj: false, value: raw, max: n0(getPath(eff, path + 'Max') ?? raw) };
  return null;
}

/**
 * Plano do descanso para uma ficha. kind: 'short' | 'long'. opts: { comfy (cama/lugar bom), mult (multiplicador do mestre) }
 * → { changes: { 'data.pv.value': n, … }, notes: ['+5 PV', …] }
 */
export function restPlan(actor, system, kind, { comfy = false, mult = 1, shortH = 1 } = {}) {
  const changes = {}, notes = [];
  if (!actor) return { changes, notes };
  const data = actor.data || {};
  const eff = effectiveData(actor, system);
  const sid = system?.id || actor.systemId || 'generic';
  const k = Math.max(0.1, Number(mult) || 1);
  const gain = (path, amount, label) => {
    const r = res(data, eff, path);
    if (!r || !(r.max > 0)) return;
    const next = Math.min(r.max, r.value + Math.max(0, Math.round(amount)));
    if (next === r.value) return;
    changes[r.obj ? `data.${path}.value` : `data.${path}`] = next;
    notes.push(`+${next - r.value} ${label}`);
  };
  const fill = (path, label) => {
    const r = res(data, eff, path);
    if (!r || !(r.max > 0) || r.value >= r.max) return;
    changes[r.obj ? `data.${path}.value` : `data.${path}`] = r.max;
    notes.push(`${label} cheios (${r.max})`);
  };
  const long = kind === 'long';
  if (sid === 'dnd5e') {
    if (long) {
      fill('pv', 'PV');
      let slots = 0;
      for (let i = 1; i <= 9; i++) {
        const r = res(data, eff, `espacos.n${i}`);
        if (r && r.max > 0 && r.value < r.max) { changes[`data.espacos.n${i}.value`] = r.max; slots++; }
      }
      if (slots) notes.push('espaços de magia recuperados');
    } else {
      // 1 dado de vida + modificador de Constituição
      const m = String(data.dadosVida || eff.dadosVida || 'd8').match(/d(\d+)/i);
      const die = m ? Number(m[1]) : 8;
      const con = n0(getPath(eff, 'mod.con'));
      const roll = rollDie(die);
      const r = res(data, eff, 'pv');
      if (r && r.value < r.max) {
        const heal = Math.max(1, Math.round((roll + con) * k));
        const next = Math.min(r.max, r.value + heal);
        changes['data.pv.value'] = next;
        notes.push(`dado de vida d${die} (${roll}${con ? (con > 0 ? '+' : '') + con : ''}) → +${next - r.value} PV`);
      }
    }
  } else if (sid === 'tormenta20') {
    const lvl = Math.max(1, n0(eff.nivel) || 1) * (comfy ? 2 : 1) * k;
    if (long) { gain('pv', lvl, 'PV'); gain('pm', lvl, 'PM'); if (comfy) notes.push('(lugar confortável: dobro)'); }
    else notes.push('Tormenta20 não tem descanso curto — só o cansaço baixa');
  } else if (sid === 'ordem-paranormal') {
    const lim = Math.max(1, n0(eff.limitePE) || n0(eff.nivel) || 1) * k;
    if (long) { gain('pv', lim * (comfy ? 2 : 1), 'PV'); gain('pe', lim * (comfy ? 2 : 1), 'PE'); if (comfy) notes.push('(dormiu bem: dobro)'); }
    else gain('san', lim, 'SAN');
  } else if (sid === 'coc7') {
    if (long) { gain('pv', 1 * k, 'PV'); fill('pm', 'PM'); }
    else gain('pm', Math.max(1, Math.round(shortH)) * k, 'PM');
  } else {
    const dmg = system?.damageResource || 'pv';
    const list = (system?.resources || [{ path: 'pv', label: 'PV' }, { path: 'pm', label: 'PM' }]).filter(r => !/^espacos\./.test(r.path));
    for (const r of list) {
      if (long) fill(r.path, r.label || r.path.toUpperCase());
      else { const x = res(data, eff, r.path); if (x?.max > 0) gain(r.path, x.max * (r.path === dmg ? 0.25 : 0.5) * k, r.label || r.path.toUpperCase()); }
    }
  }
  return { changes, notes };
}
