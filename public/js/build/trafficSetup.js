// V9 (3.2e/f): trânsito do mapa gerado. Chamado por build/cityTransit.js; recebe o resultado do gerador ainda com
// `roadSegs`. As partes planSignals e planTrafficFleet são puras (não mexem no que recebem: devolvem o que criar e o que
// remover), para o cliente do mestre repetir os mesmos passos numa cena salva.
//  - grafo de ruas (scene.traffic) em todas as cidades; na fantasma (ou de terror), semáforos piscando e sem carros;
//  - frota: entidades veh:* de verdade com motorista NPC (token), criado já aqui porque a roupa (dressGenerated) só
//    roda no cliente. O carro vem SEMPRE antes do motorista na lista;
//  - 2 postes de semáforo em cada cruzamento com luz.
import { createEntity } from '../shared/entities.js';
import { makeRng, vehicleEntity, pickCar, r3 } from '../engine/generators.js';
import { buildRoadGraph, roadNet, crossHalf, blocksTraffic, dimsOf, boxesOverlap, CROSS_OUT, STOP_GAP } from './cyberGraph.js';

export const FLEET_CAP = { small: 6, medium: 10, large: 14 };
export const FLEET_MAX = 16;
// V9 (3.2f): paleta fechada (6): cada cor nova gera um molde do modelo de longe (vehicles/farRep.js)
export const TRAFFIC_COLORS = ['#7a1c22', '#2a4f8a', '#1f2a33', '#e8e8e4', '#c9ccd1', '#0f5e4a'];
const CAR = /^veh:(sedan|hatch|sports|suv|pickup|van|police|taxi)$/;
const VEHICLE = /^(veh|mount):(?!gas-station|fuel-pump|jerrycan|ramp)/;
const CURB = 3.4;   // carro "de meio-fio": até isto de uma faixa
const SPACING = 9;

/** Id aleatório (nunca da semente; crypto.randomUUID não existe em página http da rede local). */
export const newTrafficId = (prefix = 'tv') => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

const onGround = e => Array.isArray(e.position) && e.position[1] < 0.5 && !(e.level > 0);
const headingOf = e => { const r = e.rotation?.[1] || 0; return [Math.sin(r), Math.cos(r)]; };
const laneDist = (E, x, z) => {
  const lon = Math.max(0, Math.min(E.len, (x - E.x0) * E.ux + (z - E.z0) * E.uz));
  return Math.hypot(E.x0 + E.ux * lon - x, E.z0 + E.uz * lon - z);
};

// cantos do cruzamento (sinal de x, sinal de z, giro do poste); NE e SO primeiro, como na cidade moderna
const CORNERS = [[1, -1, 0], [-1, 1, Math.PI], [-1, -1, Math.PI / 2], [1, 1, -Math.PI / 2]];

/** Postes de semáforo: { create: [street-corner...], light: [índices de nós que já têm poste e precisam obedecer] }. */
export function planSignals(graph, entities) {
  const nodes = graph.nodes, poles = nodes.map(() => []), light = new Set();
  const nodeNear = (x, z) => {
    let best = -1, bd = 14;
    for (let i = 0; i < nodes.length; i++) { const d = Math.hypot(nodes[i][0] - x, nodes[i][1] - z); if (d < bd) { bd = d; best = i; } }
    return best;
  };
  const busy = [];
  for (const e of entities) {
    if (e.kind !== 'prop' || !Array.isArray(e.position) || !onGround(e)) continue;
    if (e.primitive === 'pack:street-corner') {
      for (const s of e.params?.sig || []) {
        const x = e.position[0] + s[0], z = e.position[2] + s[1], i = nodeNear(x, z);
        if (i >= 0) { poles[i].push([x, z]); light.add(i); }
        busy.push([x, z]);
      }
    } else if ((e.collider && e.collider !== 'none') || /lamp|light|pole|hydrant|sign/.test(e.primitive || '')) busy.push([e.position[0], e.position[2]]);
  }
  nodes.forEach((n, i) => { if (n[3]) light.add(i); });
  const create = [];
  for (const i of light) {
    let need = 2 - poles[i].length;
    if (need <= 0) continue;
    const n = nodes[i], dx = (n[5] || 5) + 0.6, dz = (n[6] || 5) + 0.6;
    const free = [], taken = [];
    for (const [sx, sz, ry] of CORNERS) {
      const x = n[0] + sx * dx, z = n[1] + sz * dz;
      if (poles[i].some(p => Math.hypot(p[0] - x, p[1] - z) < 1.5)) continue;
      (busy.some(p => Math.hypot(p[0] - x, p[1] - z) < 0.6) ? taken : free).push([sx * dx, sz * dz, ry]);
    }
    const sig = [];
    for (const [x, z, ry] of free.concat(taken)) { if (!need) break; sig.push([r3(x), r3(z), r3(ry), 0]); need--; }
    create.push(createEntity('prop', { name: 'Semáforo', primitive: 'pack:street-corner', position: [r3(n[0]), 0.06, r3(n[1])], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, params: { sig } }));
  }
  return { create, light: [...light] };
}

function driverToken(car, rng, era) {
  const [x, y, z] = car.position;
  const t = createEntity('token', {
    name: 'Motorista', position: [x, y, z], facing: car.rotation?.[1] || 0, disposition: 'neutral', level: car.level ?? 0,
    npc: { role: 'driver', seed: Math.floor(rng.next() * 1e9), era }, vehicleId: car.id, seat: 0, pose: 'sit', showName: false,
    vision: { enabled: false, range: 10, mode: 'normal' },
  });
  t.id = newTrafficId('td');
  return t;
}

/** Frota do trânsito. Devolve { create: [carros..., motoristas...], remove: [entidades], count }.
 *  Nunca remove nem troca carro com ocupante, com alguém dirigindo, com itens no porta-malas ou com chave em uso. */
export function planTrafficFleet({ entities, graph, rng, era = 'moderno', night = false, cap = 10 }) {
  const net = roadNet(graph);
  cap = Math.max(0, Math.min(FLEET_MAX, cap));
  const ridden = new Set(), keyed = new Set(), people = [];
  for (const e of entities) {
    if (e.kind !== 'token') continue;
    if (e.vehicleId) ridden.add(e.vehicleId); else if (Array.isArray(e.position) && onGround(e)) people.push(e.position);
    for (const it of e.inventory?.items || []) if (it?.kind === 'key' && it.data?.vehicleId) keyed.add(it.data.vehicleId);
  }
  const create = [], drivers = [], remove = [], placed = [], fixed = [];
  const candidates = [], others = [];
  let count = 0;
  for (const e of entities) {
    if (e.kind !== 'prop' || !VEHICLE.test(e.primitive || '') || !onGround(e)) continue;
    if (e.vehicle?.traffic && !e.vehicle.wreck && !e.wreck) { // já é da frota (conversão repetida): só repõe o motorista
      if (count < cap) {
        count++; placed.push(e.position);
        if (!ridden.has(e.id)) drivers.push(driverToken(e, rng, era));
        continue;
      }
    }
    const used = (e.id && (ridden.has(e.id) || keyed.has(e.id))) || !!e.vehicle?.driverCid || !!e.inventory?.items?.length;
    const car = CAR.test(e.primitive) && !used && !e.groupId && !e.wreck && !e.vehicle?.wreck
      && net.edges.some(E => laneDist(E, e.position[0], e.position[2]) <= CURB);
    if (car) candidates.push(e); else others.push({ e, used });
  }
  const dimsAt = e => dimsOf(e.primitive);
  for (const o of others) {
    const e = o.e, [fx, fz] = headingOf(e), [L, W] = dimsAt(e);
    if (!o.used && !e.groupId && blocksTraffic(net, e.position[0], e.position[2], fx, fz, L, W)) remove.push(e); // sobrou na faixa: sai
    else fixed.push({ x: e.position[0], z: e.position[2], fx, fz, L, W });
  }
  /** Lugar livre numa faixa, o mais perto de `s` (fora do cruzamento e da faixa de pedestres). */
  const spot = (E, s, L) => {
    const lo = crossHalf(net, E.i, true) + CROSS_OUT + STOP_GAP + L / 2, hi = E.len - (crossHalf(net, E.i) + CROSS_OUT + STOP_GAP + L / 2);
    if (lo > hi) return null;
    s = Math.max(lo, Math.min(hi, s));
    const x = E.x0 + E.ux * s, z = E.z0 + E.uz * s;
    if (placed.some(p => Math.hypot(p[0] - x, p[2] - z) < SPACING)) return null;
    if (people.some(p => Math.hypot(p[0] - x, p[2] - z) < 4)) return null;
    if (fixed.some(v => boxesOverlap(x, z, E.ux, E.uz, L / 2 + 0.5, 1.2, v.x, v.z, v.fx, v.fz, v.L / 2, v.W / 2))) return null;
    return { x, z, yaw: Math.atan2(E.ux, E.uz) };
  };
  const addCar = (kind, at, y, color, base) => {
    const car = vehicleEntity(kind, [at.x, y, at.z], at.yaw, {
      ...(color ? { color } : {}), ...(base ? { name: base.name, params: base.params, level: base.level } : {}),
      vehicle: { ...(base?.vehicle || {}), traffic: true, engine: true, lights: !!night },
    });
    if (color) car.params.color = color;
    car.id = newTrafficId();
    create.push(car); drivers.push(driverToken(car, rng, era));
    placed.push(car.position); count++;
  };
  const colorOf = kind => (kind === 'police' || kind === 'taxi' ? null : rng.pick(TRAFFIC_COLORS));
  for (const e of candidates) {
    const [x, , z] = e.position, [L] = dimsAt(e), kind = e.primitive.slice(4);
    let at = null;
    if (count < cap) {
      const near = net.edges.map(E => ({ E, d: laneDist(E, x, z) })).filter(o => o.d <= CURB + 0.5).sort((a, b) => a.d - b.d);
      for (const { E } of near) {
        const s = (x - E.x0) * E.ux + (z - E.z0) * E.uz;
        at = spot(E, s, L) || spot(E, s + SPACING, L) || spot(E, s - SPACING, L);
        if (at) break;
      }
    }
    if (at) { remove.push(e); addCar(kind, at, e.position[1], colorOf(kind), e); continue; }
    const [fx, fz] = headingOf(e), [, W] = dimsAt(e);
    if (blocksTraffic(net, x, z, fx, fz, L, W)) remove.push(e);
    else fixed.push({ x, z, fx, fz, L, W });
  }
  for (let tries = 0; count < cap && tries < 600; tries++) {
    const E = rng.pick(net.edges);
    if (!E) break;
    let v = pickCar(rng);
    if (v.kind === 'motorcycle') v = { kind: 'sedan', color: '#000' };
    const at = spot(E, rng.range(0, E.len), dimsOf('veh:' + v.kind)[0]);
    if (at) addCar(v.kind, at, 0.04, colorOf(v.kind), null);
  }
  return { create: create.concat(drivers), remove, count };
}

export function setupTraffic(res, o, { style, left = false, traffic = true }) {
  const graph = buildRoadGraph(res.roadSegs, { left });
  if (!graph.edges.length) return;
  const ghost = !traffic || style === 'fantasma' || !!o.horror;
  if (ghost) graph.lights = 'flash';
  if (style === 'cyber') graph.fly = 1; // os carros voadores (server/mods/cyberTraffic.js) são só do cyberpunk
  if (style === 'toquio') res.entities = res.entities.filter(e => e.primitive !== 'pack:traffic-light'); // postes de enfeite
  const signals = planSignals(graph, res.entities);
  for (const i of signals.light) graph.nodes[i][3] = 1;
  res.entities.push(...signals.create);
  if (!ghost) {
    const hour = res.scene.environment?.timeOfDay ?? 12;
    const fleet = planTrafficFleet({
      entities: res.entities, graph, rng: makeRng(o.seed + '-transito'), era: style === 'cyber' ? 'cyberpunk' : 'moderno',
      night: style === 'cyber' || (o.night ?? (hour >= 18.5 || hour < 6)), cap: FLEET_CAP[o.size] ?? FLEET_CAP.medium,
    });
    const gone = new Set(fleet.remove);
    res.entities = res.entities.filter(e => !gone.has(e)).concat(fleet.create);
    graph.target = fleet.count;
  }
  res.scene.traffic = graph;
}
