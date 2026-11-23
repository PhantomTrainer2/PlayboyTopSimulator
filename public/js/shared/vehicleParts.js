// V7 (X2): peças do motor e estado de cada veículo. Puro (sem three): usado no cliente (física, painel do motor)
// e no servidor (desgaste por uso, ajustes do mestre).
// Entidade: e.vehicle.parts = [{ id, kind, state (0..100), level? (óleo/arrefecimento, 0..100), brand?, since? }].
// Sem a lista salva, vale o padrão do tipo (defaultParts). e.vehicle.partsCfg = { strength, heat, start, consume }
// (ajustes do mestre; 1 = padrão, 0 = sem efeito, 2 = o dobro).

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Peças: rótulo e grupo (o painel e o menu agrupam por eles). */
export const PART_KINDS = {
  block: { label: 'Bloco do motor', group: 'Motor' },
  heads: { label: 'Cabeçotes', group: 'Motor' },
  plugs: { label: 'Velas', group: 'Motor' },
  belt: { label: 'Correia dentada', group: 'Motor' },
  chain: { label: 'Corrente de transmissão', group: 'Motor' },
  turbo: { label: 'Turbo', group: 'Motor' },
  turbine: { label: 'Turbina', group: 'Motor' },
  pump: { label: 'Bomba d\'água', group: 'Arrefecimento' },
  alt: { label: 'Alternador', group: 'Elétrica' },
  battery: { label: 'Bateria', group: 'Elétrica' },
  inverter: { label: 'Inversor', group: 'Elétrica' },
  motor: { label: 'Motor elétrico', group: 'Motor' },
  radiator: { label: 'Radiador', group: 'Arrefecimento' },
  fan: { label: 'Ventoinha', group: 'Arrefecimento' },
  coolant: { label: 'Líquido de arrefecimento', group: 'Arrefecimento' },
  airfilter: { label: 'Filtro de ar', group: 'Motor' },
  oilfilter: { label: 'Filtro de óleo', group: 'Motor' },
  oil: { label: 'Óleo do motor', group: 'Motor' },
  exhaust: { label: 'Escapamento', group: 'Escape' },
  tank: { label: 'Tanque de combustível', group: 'Combustível' },
  brakes: { label: 'Pastilhas de freio', group: 'Rodas' },
  tire: { label: 'Pneu', group: 'Rodas' },
  shock: { label: 'Amortecedores', group: 'Rodas' },
};

/** Motores: nome e lista de peças (ordem = ordem no painel). Rodas entram à parte (tiresOf). */
export const ENGINES = {
  i4: { label: 'Quatro cilindros em linha', parts: ['block', 'heads', 'plugs', 'belt', 'alt', 'battery', 'radiator', 'fan', 'airfilter', 'oilfilter', 'oil', 'coolant', 'exhaust', 'tank', 'brakes', 'shock'] },
  v6: { label: 'V6', parts: ['block', 'heads', 'plugs', 'belt', 'alt', 'battery', 'radiator', 'fan', 'airfilter', 'oilfilter', 'oil', 'coolant', 'exhaust', 'tank', 'brakes', 'shock'] },
  v8: { label: 'V8', parts: ['block', 'heads', 'plugs', 'belt', 'alt', 'battery', 'radiator', 'fan', 'airfilter', 'oilfilter', 'oil', 'coolant', 'exhaust', 'tank', 'brakes', 'shock'] },
  diesel: { label: 'Diesel de grande porte', parts: ['block', 'heads', 'turbo', 'belt', 'alt', 'battery', 'radiator', 'fan', 'airfilter', 'oilfilter', 'oil', 'coolant', 'exhaust', 'tank', 'brakes', 'shock'] },
  moto: { label: 'Monocilíndrico exposto', parts: ['block', 'plugs', 'chain', 'alt', 'battery', 'airfilter', 'oilfilter', 'oil', 'exhaust', 'tank', 'brakes', 'shock'] },
  ev: { label: 'Elétrico (bateria e inversor)', parts: ['motor', 'inverter', 'battery', 'coolant', 'brakes', 'shock'] },
  piston: { label: 'Motor a pistão (monomotor)', parts: ['block', 'heads', 'plugs', 'alt', 'battery', 'airfilter', 'oil', 'oilfilter', 'tank'] },
  marine: { label: 'Motor de popa', parts: ['block', 'plugs', 'pump', 'alt', 'battery', 'oil', 'oilfilter', 'exhaust', 'tank'] },
  turbine: { label: 'Turbina', parts: ['turbine', 'alt', 'battery', 'oil', 'oilfilter', 'tank'] },
};

/** Motor de cada tipo de veículo (primitiva). Sem entrada = sem motor (montaria, bicicleta, skate, carruagem...). */
const ENGINE_OF = {
  'veh:sedan': 'i4', 'veh:hatch': 'i4', 'veh:taxi': 'i4', 'veh:police': 'v6', 'veh:suv': 'v6', 'veh:van': 'v6',
  'veh:sports': 'v8', 'veh:pickup': 'v8', 'veh:motorcycle': 'moto',
  'veh:truck': 'diesel', 'veh:dump-truck': 'diesel', 'veh:flatbed': 'diesel', 'veh:firetruck': 'diesel',
  'veh:helicopter': 'turbine', 'veh:plane': 'piston', 'veh:speedboat': 'marine',
};
/** Rodas por tipo (sem entrada: 4; 0 = aeronave/barco, que não têm rodas). */
const TIRES_OF = { 'veh:motorcycle': 2, 'veh:truck': 6, 'veh:dump-truck': 6, 'veh:flatbed': 6, 'veh:firetruck': 6, 'veh:helicopter': 0, 'veh:plane': 0, 'veh:speedboat': 0 };
/** Peças que o tipo não tem além do motor (ex.: aeronave não tem freio nem amortecedor). */
const NO_CHASSIS = new Set(['veh:helicopter', 'veh:plane', 'veh:speedboat']);

/** Motor do veículo: `params.engine` (ev/outros) tem prioridade sobre a primitiva. */
export function engineOf(primitive, params) {
  if (params && typeof params.engine === 'string' && ENGINES[params.engine]) return params.engine;
  return ENGINE_OF[primitive] || null;
}

export function engineLabel(key) { return ENGINES[key]?.label || 'Sem motor'; }

/** Rodas: ids fixos (tire-fl, tire-fr, tire-rl, tire-rr; caminhão tem tire-rl2/tire-rr2; moto tire-f/tire-r). */
export function tireIds(primitive, params) {
  const engine = engineOf(primitive, params);
  if (!engine) return [];
  const n = primitive in TIRES_OF ? TIRES_OF[primitive] : (params?.tires ?? 4);
  if (n === 2 && primitive === 'veh:motorcycle') return ['tire-f', 'tire-r'];
  if (n === 6) return ['tire-fl', 'tire-fr', 'tire-rl', 'tire-rr', 'tire-rl2', 'tire-rr2'];
  if (n === 4) return ['tire-fl', 'tire-fr', 'tire-rl', 'tire-rr'];
  return [];
}

/** Padrão de peças de um tipo de veículo (estado de fábrica; freio e pneu um pouco gastos). */
export function defaultParts(primitive, params) {
  const engine = engineOf(primitive, params);
  if (!engine) return null;
  const out = [];
  const chassis = !NO_CHASSIS.has(primitive);
  for (const kind of ENGINES[engine].parts) {
    if (!chassis && (kind === 'brakes' || kind === 'shock')) continue;
    const p = { id: kind, kind, state: kind === 'brakes' ? 90 : 100 };
    if (kind === 'oil' || kind === 'coolant') p.level = 100;
    out.push(p);
  }
  if (chassis) for (const id of tireIds(primitive, params)) out.push({ id, kind: 'tire', state: 88 });
  return out;
}

/** Peças efetivas: a lista salva (e.vehicle.parts) ou o padrão do tipo. */
export function partsOf(e) {
  if (!e) return null;
  if (Array.isArray(e.vehicle?.parts)) return e.vehicle.parts;
  return defaultParts(e.primitive, e.params || {}) || null;
}

/** Configuração do mestre (valores normalizados). */
export function partsCfgOf(e) {
  const c = e?.vehicle?.partsCfg || {};
  const n = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, 2) : d);
  return { strength: n(c.strength, 1), heat: n(c.heat, 1), start: n(c.start, 1), consume: n(c.consume, 1) };
}

const avg = (parts, kind, field = 'state') => {
  let s = 0, n = 0;
  for (const p of parts) if (p.kind === kind) { s += clamp(Number(p[field] ?? p.state ?? 100), 0, 100); n++; }
  return n ? s / n / 100 : null; // null = o veículo não tem essa peça
};
const worst = (parts, kind) => {
  let w = null;
  for (const p of parts) if (p.kind === kind) { const v = clamp(Number(p.state ?? 100), 0, 100) / 100; w = w === null ? v : Math.min(w, v); }
  return w;
};

/**
 * Efeitos das peças (valores simples; cfg escala as penalidades). Não tem efeito no veículo intacto.
 * power: potência (acelera menos); top: velocidade máxima; brake: frenagem; grip: aderência;
 * heat: quanto o motor esquenta (1 = normal); noStart: bateria fraca, não pega; consume: consumo de combustível.
 */
export function partsEffects(parts, cfg = {}) {
  const s = clamp(cfg.strength ?? 1, 0, 2);
  const H = (kind, dflt = 1) => { const v = avg(parts || [], kind); return v === null ? dflt : v; };
  const block = H('block'), heads = H('heads'), plugs = H('plugs'), air = H('airfilter');
  const oilLife = H('oil'), oilLvl = avg(parts || [], 'oil', 'level') ?? 1;
  const cool = avg(parts || [], 'radiator') ?? 1, fan = H('fan'), coolant = avg(parts || [], 'coolant', 'level') ?? H('coolant');
  const eng = 0.45 * block + 0.25 * heads + 0.15 * plugs + 0.15 * air;
  // pouco óleo trava o bloco (abaixo de 25% do nível); óleo velho (vida < 20%) esquenta mais
  const oilPen = clamp((0.25 - oilLvl) / 0.25, 0, 1), oldOil = clamp((0.2 - oilLife) / 0.2, 0, 1);
  const power = clamp(1 - 0.9 * (1 - eng) * s - 0.6 * oilPen * s, 0.1, 1);
  const coolH = 0.5 * cool + 0.25 * fan + 0.25 * coolant;
  const heat = clamp((1 + (1 - coolH) * 2.5 * s + oilPen * 2 * s + oldOil * 0.8 * s) * (cfg.heat ?? 1), 0.5, 8);
  const brakes = H('brakes');
  const tireW = worst(parts || [], 'tire');
  const tireAvg = H('tire');
  const shock = H('shock');
  let grip = 1 - (1 - tireAvg) * 0.6 * s - (1 - shock) * 0.3 * s;
  if (tireW !== null && tireW < 0.15) grip -= 0.25 * s; // pneu furado/careca
  grip = clamp(grip, 0.2, 1);
  const bat = H('battery');
  const start = cfg.start ?? 1;
  return {
    power, accel: power, top: 0.55 + 0.45 * power,
    brake: clamp(1 - (1 - brakes) * s, 0.2, 1),
    grip, heat, oilPen,
    noStart: start > 0 && bat < 0.2 * start,
    consume: clamp((1 + 0.35 * (1 - air) + 0.25 * (1 - plugs) + 0.2 * (1 - oilLife)) * (cfg.consume ?? 1), 0.5, 3),
  };
}

/** Quanto cada peça gasta por metro rodado (% por m). Só desgaste lento: 1 km rodado ~ 2% de óleo, ~6% de pneu. */
const WEAR_PER_M = {
  oil: 0.02, oilfilter: 0.004, airfilter: 0.005, plugs: 0.004, tire: 0.006, brakes: 0.01, shock: 0.003,
  block: 0.001, heads: 0.001, belt: 0.002, radiator: 0.0015, coolant: 0.0015, exhaust: 0.001, battery: 0.0008,
  chain: 0.004, turbo: 0.002, motor: 0.001, inverter: 0.001,
};

/**
 * Desgaste de uma viagem (dist em metros). Muda `parts` no lugar e devolve a lista de peças alteradas.
 * Alternador fraco: a bateria descarrega mais depressa.
 */
export function wearParts(parts, dist) {
  const d = clamp(Number(dist) || 0, 0, 500);
  if (!d || !Array.isArray(parts)) return [];
  const alt = avg(parts, 'alt');
  const changed = [];
  for (const p of parts) {
    let rate = WEAR_PER_M[p.kind];
    if (p.kind === 'battery' && alt !== null && alt < 0.2) rate = 0.02;
    if (!rate) continue;
    const before = p.state ?? 100;
    p.state = Math.round(clamp(before - rate * d, 0, 100) * 100) / 100;
    if (p.kind === 'oil' && typeof p.level === 'number') p.level = Math.round(clamp(p.level - 0.002 * d, 0, 100) * 100) / 100;
    if (p.state !== before) changed.push(p);
  }
  return changed;
}

/** Cor de estado para o painel e para a malha do motor: nova (verde), gasta (âmbar), quebrada (vermelho). */
export function stateTone(state) {
  return state >= 70 ? 'ok' : state >= 35 ? 'warn' : 'bad';
}

// ---------------------------------------------------------------- V7 (X3): manutenção e diagnóstico (puro: cliente e servidor)
/** Taxa de desgaste de uma peça (% por metro), para prever a quebra. */
export function wearRate(kind) { return WEAR_PER_M[kind] || 0; }

/**
 * Ações de manutenção do jogador. `kinds` = peças em que a ação vale; `item` = peça de reposição/insumo exigido
 * (no inventário do token: data.partKind); `base` = estado mínimo que a ação deixa (o minigame sobe até 100).
 * `dur` = segundos sugeridos para o minigame (5 a 15 s). `game` = tipo de minigame (maintGames.js).
 */
export const MAINT = {
  replace: { label: 'Reparar / trocar peça', icon: '🔧', kinds: null, item: 'spare', base: 70, dur: 12, game: 'bolt' },
  oil: { label: 'Trocar óleo', icon: '🛢️', kinds: ['oil'], item: 'oil', base: 80, dur: 9, game: 'gauge' },
  battery: { label: 'Recarregar bateria', icon: '🔋', kinds: ['battery'], item: null, base: 60, dur: 10, game: 'sequence' },
  brakes: { label: 'Ajustar freio', icon: '🛑', kinds: ['brakes'], item: null, base: 60, dur: 8, game: 'gauge' },
  filter: { label: 'Limpar filtro', icon: '🧽', kinds: ['airfilter', 'oilfilter'], item: null, base: 55, dur: 6, game: 'specks' },
  // V8 (E): serviços de peça específica. item 'spare' = peça de reposição do mesmo tipo (data.partKind); item 'coolant' = galão.
  plugs: { label: 'Trocar velas', icon: '⚡', kinds: ['plugs'], item: 'spare', base: 75, dur: 9, game: 'bolt' },
  belt: { label: 'Trocar correia', icon: '⛓️', kinds: ['belt', 'chain'], item: 'spare', base: 75, dur: 12, game: 'bolt' },
  tire: { label: 'Trocar pneu', icon: '🛞', kinds: ['tire'], item: 'spare', base: 70, dur: 10, game: 'bolt' },
  coolant: { label: 'Completar arrefecimento', icon: '💧', kinds: ['coolant'], item: 'coolant', base: 70, dur: 7, game: 'gauge' },
};
/** Peças de reposição da biblioteca (public/js/items/library.js): partKind → rótulo. */
export const SPARE_PARTS = Object.fromEntries(['oil', 'plugs', 'belt', 'chain', 'tire', 'brakes', 'battery', 'airfilter', 'oilfilter', 'coolant', 'radiator', 'shock', 'alt', 'fan'].map(k => [k, PART_KINDS[k]?.label || k]));
/** Peça de reposição: pode ser trocada ou reparada com essa peça (sem o estado de fábrica). */
export const MAINT_ACTION_IDS = Object.keys(MAINT);

/** Peças em que uma ação vale (o painel e o servidor usam a mesma regra). */
export function maintApplies(action, part) {
  const m = MAINT[action];
  if (!m || !part) return false;
  return m.kinds === null ? true : m.kinds.includes(part.kind);
}

/**
 * Resultado de um minigame (score 0..1) com a dificuldade do mestre (0,5 fácil ... 2 difícil; 1 = padrão).
 * Abaixo do limiar, a ação falha (nada muda, o item não é gasto). Acima, q = 0..1 é a qualidade do serviço.
 */
export function maintOutcome(score, difficulty = 1) {
  const d = clamp(Number(difficulty) || 1, 0.5, 2);
  const s = clamp(Number(score) || 0, 0, 1);
  const need = clamp(0.3 * d, 0.1, 0.9);
  if (s < need) return { ok: false, q: 0 };
  return { ok: true, q: clamp((s - need) / (1 - need), 0, 1) };
}

/** Estado novo de uma peça depois da ação (q = qualidade 0..1). */
export function maintState(action, part, q) {
  const m = MAINT[action];
  const base = m?.base ?? 60;
  const target = base + (100 - base) * clamp(q, 0, 1);
  // troca/reparo: a peça nova ou reparada volta com ao menos 70% (q = 1 vira 100%)
  if (action === 'replace') return Math.round((70 + 30 * clamp(q, 0, 1)) * 10) / 10;
  return Math.round(Math.max(part?.state ?? 0, target) * 10) / 10;
}

/** Códigos de falha em linguagem simples (inspirados no OBD-II; P = motor/transmissão, C = chassi, B = carroceria/elétrica). */
const CODES = [
  { id: 'plugs', code: 'P0300', label: 'Falha de ignição: velas gastas', lim: 50 },
  { id: 'airfilter', code: 'P0171', label: 'Mistura pobre: filtro de ar sujo', lim: 45 },
  { id: 'oilfilter', code: 'P0521', label: 'Pressão de óleo irregular: filtro de óleo sujo', lim: 40 },
  { id: 'exhaust', code: 'P0420', label: 'Catalisador cansado: escapamento gasto', lim: 40 },
  { id: 'belt', code: 'P0016', label: 'Correia dentada desgastada: risco de quebra do motor', lim: 40, sev: 'alta' },
  { id: 'battery', code: 'B0562', label: 'Tensão baixa: bateria fraca', lim: 35 },
  { id: 'alt', code: 'B0563', label: 'Alternador fraco: a bateria não recarrega', lim: 40 },
  { id: 'brakes', code: 'C0035', label: 'Freio gasto: frenagem reduzida', lim: 40, sev: 'alta' },
  { id: 'shock', code: 'C0265', label: 'Amortecedor gasto: o carro balança e perde aderência', lim: 35 },
  { id: 'tire', code: 'C0040', label: 'Pneu gasto ou furado: aderência ruim', lim: 30, sev: 'alta' },
  { id: 'radiator', code: 'P0217', label: 'Radiador entupido: o motor esquenta', lim: 45 },
  { id: 'coolant', code: 'P0128', label: 'Líquido de arrefecimento baixo: o motor superaquece', lim: 40, level: true },
  { id: 'oil', code: 'P0520', label: 'Óleo do motor baixo ou velho: troque ou complete', lim: 35, level: true },
];
const BREAK_AT = 35;

/**
 * Diagnóstico: códigos de falha (peças abaixo do limite; nível de óleo/arrefecimento quando há nível) e previsão de
 * quebra (km até a peça chegar a 35%, pelo desgaste atual). `odo` em km. Puro: o painel só mostra o resultado.
 */
export function diagnose(parts, odo = 0) {
  const codes = [], predict = [];
  for (const p of parts || []) {
    const st = clamp(Number(p.state ?? 100), 0, 100);
    const rule = CODES.find(c => c.id === p.kind);
    if (rule) {
      const low = rule.level && typeof p.level === 'number' ? p.level < rule.lim : st < rule.lim;
      if (low) codes.push({ code: rule.code, label: rule.label, part: p.id, sev: rule.sev || (st < 20 ? 'alta' : 'media'), state: Math.round(st) });
    }
    const rate = wearRate(p.kind) * 1000; // % por km
    if (rate > 0 && st > BREAK_AT) predict.push({ id: p.id, kind: p.kind, km: Math.round(((st - BREAK_AT) / rate) * 10) / 10, state: Math.round(st) });
  }
  predict.sort((a, b) => a.km - b.km);
  return { odo: Math.round((Number(odo) || 0) * 10) / 10, codes, predict: predict.slice(0, 5), healthy: codes.length === 0 };
}

/** Preço e duração (segundos simulados) do mecânico NPC por serviço. */
export const MECH_SERVICE = {
  repair: { label: 'Conserto geral (peças e mão de obra)', price: 300, secs: 600 },
  oil: { label: 'Troca de óleo e filtro', price: 80, secs: 120 },
  battery: { label: 'Bateria: recarga ou troca', price: 120, secs: 180 },
  tire: { label: 'Pneus: troca de todos', price: 160, secs: 240 },
  brakes: { label: 'Freios: pastilhas e ajuste', price: 200, secs: 300 },
  filter: { label: 'Filtros e limpeza', price: 60, secs: 90 },
};
