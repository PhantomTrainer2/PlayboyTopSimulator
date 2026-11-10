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
