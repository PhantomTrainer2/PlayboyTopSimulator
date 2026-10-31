// V5 (56) — pacote F: TODOS os veículos precisam ser utilizáveis. Os carros/motos/bicicleta/carroça "de enfeite"
// do pacote 1 (pack:modern-car, police-car, car-wreck, van, pickup, motorcycle, bicycle, cart — só caixas sem
// interação) saíram dos geradores e do catálogo. Cenas antigas que ainda os têm: o cliente anfitrião do mestre
// troca cada um por um veículo de verdade do sistema de veículos ('veh:*': dirigir, abastecer, porta-malas),
// na mesma posição/rotação e com a mesma cor, uma vez por cena aberta.
import { vehicleEntity } from '../engine/generators.js';
import { getPrimitive } from '../engine/primitives.js';

// pack antigo → [tipo de veículo, opções]
const LEGACY = {
  'pack:modern-car': ['sedan'],
  'pack:police-car': ['police'],
  'pack:car-wreck': ['hatch', { name: 'Carro abandonado', color: '#5b5148', vehicle: { fuel: 0, fuelCap: 45, glass: { 1: 1 } } }],
  'pack:van': ['van'],
  'pack:pickup': ['pickup'],
  'pack:motorcycle': ['motorcycle'],
  'pack:bicycle': ['bicycle'],
  'pack:cart': ['cart'],
};

export const isLegacyVehicle = e => e?.kind === 'prop' && !!LEGACY[e.primitive];

/** Entidade nova (veículo de verdade) para um pack antigo. */
export function convertLegacy(e) {
  const [kind, o = {}] = LEGACY[e.primitive];
  const color = o.color || (e.primitive === 'pack:car-wreck' || e.primitive === 'pack:police-car' || e.primitive === 'pack:cart' ? null : e.params?.color) || undefined;
  const ne = vehicleEntity(kind, e.position || [0, 0, 0], e.rotation?.[1] || 0, { ...o, color, name: o.name || (e.name && !/^(Carro|Viatura policial|Van|Caminhonete|Moto|Bicicleta|Carroça)$/.test(e.name) ? e.name : undefined), level: e.level ?? 0 });
  if (e.hidden) ne.hidden = true;
  return ne;
}

export function install(app) {
  const st = app.store;
  const done = new Set();
  let timer = null;
  async function run() {
    timer = null;
    const sid = st.viewSceneId;
    if (!sid || !st.isAutomationHost || !getPrimitive('veh:sedan')) return;
    const old = Object.values(st.scene?.entities || {}).filter(isLegacyVehicle);
    if (!old.length) { done.add(sid); return; }
    try {
      await st.createEntities(old.map(convertLegacy), sid);
      await st.deleteEntities(old.map(e => e.id), sid);
      done.add(sid);
      app.toast?.(`🚗 ${old.length} veículo(s) de enfeite trocado(s) por veículos de verdade (dirigir, abastecer).`, 'ok', 5000);
    } catch (err) { console.warn('[veículos] conversão', err); }
  }
  const schedule = (force = false) => {
    const sid = st.viewSceneId;
    if (!sid || (!force && done.has(sid))) return;
    clearTimeout(timer);
    timer = setTimeout(run, 2500);
  };
  app.scenes.on('loaded', () => schedule());
  st.on('view.scene', () => schedule());
  // algo colou/importou um veículo antigo depois de aberta a cena
  app.scenes.on('entity.added', e => { if (isLegacyVehicle(e)) schedule(true); });
  app.vehicleFix = { run, isLegacyVehicle, convertLegacy };
}
