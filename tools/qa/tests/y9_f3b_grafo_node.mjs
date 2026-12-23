// V9 (3.2e/f) — grafo de ruas e trânsito gerado: 4 cidades × 3 tamanhos × 8 sementes (96 mapas), sem navegador.
//  Para cada mapa: gera sem erro; toda faixa do lado certo (direita; Tóquio à esquerda); grafo fortemente conexo;
//  0 veículo parado dentro de faixa (onde há trânsito); todo carro do trânsito com primitiva veh:*, motorista NPC e
//  antes dele na lista; todo nó com luz com 2 postes; frota no teto do tamanho (6/10/14); paleta de até 6 cores.
// Uso: node tests/y9_f3b_grafo_node.mjs [raiz com public/js/]   (raiz antiga: prova que o lado da faixa falhava)
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../../..');
const rootDir = path.resolve(process.argv[2] || here);
const root = pathToFileURL(path.join(rootDir, 'public/js') + path.sep);
const G = await import(new URL('engine/generators.js', root));
for (const f of ['establishments', 'city', 'themes', 'themeCity', 'ghostCity']) await import(new URL(`build/${f}.js`, root));
const CG = await import(new URL('build/cyberGraph.js', root));

const warns = [];
const warn = console.warn;
console.warn = (...a) => { const t = a.join(' '); if (/trânsito|metrô/.test(t)) warns.push(t); };

const bad = [], count = {};
const fail = (k, what, info) => { count[what] = (count[what] || 0) + 1; if (bad.length < 12) bad.push({ k, what, info }); };
let maps = 0, withGraph = 0, lanes = 0, wrongX = 0, wrongZ = 0, cars = 0, maxColors = 0, minPoles = Infinity;
const fleets = {};
for (const type of ['city', 'japan-modern', 'cyberpunk', 'horror-city']) for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
  const k = `${type} ${size} ${seed}`;
  let m;
  maps++;
  try { m = G.generateMap(type, { size, seed }); } catch (e) { fail(k, 'erro na geração', e.message); continue; }
  const g = m.scene.traffic;
  if (!g) { fail(k, 'sem grafo'); continue; }
  withGraph++;
  const left = type === 'japan-modern', E = m.entities;
  // lado da faixa: deslocamento com sinal à direita do sentido
  for (const e of g.edges) {
    const [f, , x0, z0, ux, uz, , axis] = e, n = g.nodes[f];
    const o = (x0 - n[0]) * -uz + (z0 - n[1]) * ux;
    lanes++;
    if (left ? o >= 0 : o <= 0) { if (axis === 0) wrongX++; else wrongZ++; fail(k, 'faixa do lado errado', { axis, o }); }
  }
  // fortemente conexo: de um nó chega-se a todos, e de todos chega-se a ele
  for (const [a, b] of [[0, 1], [1, 0]]) {
    const out = g.nodes.map(() => []);
    for (const e of g.edges) out[e[a]].push(e[b]);
    const seen = new Set([0]), q = [0];
    while (q.length) for (const t of out[q.pop()]) if (!seen.has(t)) { seen.add(t); q.push(t); }
    if (seen.size !== g.nodes.length) fail(k, 'grafo não conexo', `${seen.size}/${g.nodes.length}`);
  }
  const traffic = E.filter(e => e.vehicle?.traffic), drivers = E.filter(e => e.npc?.role === 'driver');
  const ghost = type === 'horror-city';
  cars += traffic.length;
  (fleets[`${type} ${size}`] ||= new Set()).add(traffic.length);
  const want = ghost ? 0 : { small: 6, medium: 10, large: 14 }[size];
  if (traffic.length !== want) fail(k, 'frota', `${traffic.length} != ${want}`);
  if (drivers.length !== traffic.length) fail(k, 'motoristas', `${drivers.length}/${traffic.length}`);
  for (const car of traffic) {
    const d = drivers.find(t => t.vehicleId === car.id);
    if (!/^veh:/.test(car.primitive) || !car.id || !d || d.seat !== 0 || d.pose !== 'sit' || E.indexOf(d) < E.indexOf(car)) fail(k, 'carro sem motorista/ordem', car.primitive);
    else if (Math.hypot(d.position[0] - car.position[0], d.position[2] - car.position[2]) > 0.01) fail(k, 'motorista fora do carro');
    for (const o of traffic) if (o !== car && Math.hypot(o.position[0] - car.position[0], o.position[2] - car.position[2]) < 9 - 0.01) fail(k, 'carros a menos de 9 m');
  }
  const colors = new Set(traffic.map(c => c.params?.color).filter((c, i) => !/police|taxi/.test(traffic[i].primitive)));
  maxColors = Math.max(maxColors, colors.size);
  if (CG.roadNet && !ghost) {
    const net = CG.roadNet(g);
    for (const v of E.filter(e => /^veh:/.test(e.primitive || '') && !e.vehicle?.traffic && !e.groupId && e.position[1] < 0.5)) {
      const r = v.rotation[1], [L, W] = CG.dimsOf(v.primitive);
      if (CG.blocksTraffic(net, v.position[0], v.position[2], Math.sin(r), Math.cos(r), L, W)) fail(k, 'veículo parado na faixa', v.primitive);
    }
  }
  const poles = E.filter(e => e.primitive === 'pack:street-corner').flatMap(e => (e.params.sig || []).map(s => [e.position[0] + s[0], e.position[2] + s[1]]));
  for (const n of g.nodes) if (n[3]) {
    const c = poles.filter(p => Math.hypot(p[0] - n[0], p[1] - n[1]) < 14).length;
    minPoles = Math.min(minPoles, c);
    if (c < 2) fail(k, 'nó com luz sem 2 postes', c);
  }
  if (ghost && g.lights !== 'flash') fail(k, 'fantasma sem pisca');
  if (type === 'japan-modern' && E.some(e => e.primitive === 'pack:traffic-light')) fail(k, 'semáforo de enfeite em Tóquio');
  if (type === 'cyberpunk' && !(g.walks?.length && g.fly)) fail(k, 'cyberpunk sem walks/fly');
}
console.warn = warn;

// medidas dos carros iguais às do desenho (vehicles/cars.js, lido como texto: o módulo precisa do THREE)
let dims = null;
if (CG.CAR_DIMS) {
  const src = readFileSync(path.join(rootDir, 'public/js/vehicles/cars.js'), 'utf8');
  dims = [...src.matchAll(/^\s+(\w+): \{ L: ([\d.]+), W: ([\d.]+)/gm)].map(([, n, L, W]) => ({ n, ok: CG.CAR_DIMS[n]?.[0] === +L && CG.CAR_DIMS[n]?.[1] === +W }));
  if (dims.length < 6 || dims.some(d => !d.ok)) fail('cars.js', 'medidas diferentes', dims.filter(d => !d.ok));
}
// mesma semente, mesmo trânsito (sem os ids aleatórios; o resto do mapa já tem ids de grupo sorteados)
const strip = m => JSON.stringify([m.scene.traffic, m.entities.filter(e => /^veh:|street-corner/.test(e.primitive || '') || e.npc?.role === 'driver').map(({ id, vehicleId, groupId, ...e }) => e)]);
for (const type of ['city', 'cyberpunk']) if (strip(G.generateMap(type, { size: 'medium', seed: 3 })) !== strip(G.generateMap(type, { size: 'medium', seed: 3 }))) fail(type, 'semente não repete');

const pass = !bad.length && !warns.length && maps === 96 && withGraph === 96;
console.log(JSON.stringify({ pass, maps, withGraph, lanes, wrongX, wrongZ, cars, maxColors, minPoles, plannerWarnings: warns.slice(0, 3), dimsChecked: dims?.length ?? 0,
  fleets: Object.fromEntries(Object.entries(fleets).map(([k, v]) => [k, [...v].join('/')])), failures: count, sample: bad.slice(0, 6) }, null, 1));
process.exit(pass ? 0 : 1);
