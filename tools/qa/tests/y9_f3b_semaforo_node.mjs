// V9 (3.2e) — relógio dos semáforos (shared/trafficLights.js) e o servidor obedecendo a ele.
//  A) 10 min simulados em vários nós: G → Y → R em cada eixo (12 s, 3 s, 18 s), nunca os dois eixos fora do vermelho,
//     vermelho geral de 1,5 s entre eles; uma troca a cada 12 / 3 / 1,5 s.
//  B) sonda no servidor: um carro parado na linha de um cruzamento com semáforo, 10 min de quadros de 100 ms; a cada
//     quadro ele é devolvido à linha. Só é liberado quando stateOf = 'G'. Conta as trocas em 10 s.
// Uso: node tests/y9_f3b_semaforo_node.mjs [raiz com server/ e public/js/]  (para provar que o arquivo antigo falha:
//      git archive 126c3ed server public/js | tar -x -C <pasta> ; node tests/y9_f3b_semaforo_node.mjs <pasta>)
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../../..');
const base = pathToFileURL(path.resolve(process.argv[2] || here) + path.sep);
const L = await import('./y9_f3b_transito_lib.mjs');
const { TL } = L;
const results = {};

// A) o relógio sozinho
{
  const nodes = [[0, 0], [52.5, -63], [-100.25, 40], [200, 200]];
  let bad = 0, seqBad = 0; const durs = new Set();
  for (const nd of nodes) {
    const prev = [null, null], since = [0, 0], changes = [];
    for (let t = 0; t <= 600000; t += 100) {
      const s = [0, 1].map(a => TL.stateOf(nd, a, 1e12 + t));
      if (s[0] !== 'R' && s[1] !== 'R') bad++;
      for (const a of [0, 1]) {
        if (s[a] === prev[a]) continue;
        if (prev[a] !== null) {
          if (({ G: 'Y', Y: 'R', R: 'G' })[prev[a]] !== s[a]) seqBad++;
          if (changes.length && since[a] > 0) durs.add(`${prev[a]}:${(t - since[a]) / 1000}`);
          since[a] = t; changes.push(t);
        }
        prev[a] = s[a];
      }
    }
  }
  const offs = new Set(nodes.map(TL.nodeOffset));
  results.A_relogio = { bothNotRed: bad, seqBad, durations: [...durs].sort(), offsets: offs.size,
    pass: bad === 0 && seqBad === 0 && [...durs].sort().join(' ') === 'G:12 R:18 Y:3' && offs.size > 1 && TL.nodeOffset(null) === 0 };
}

// B) o servidor
{
  const { register } = await import(new URL('server/mods/cyberTraffic.js', base).href);
  const CG = await import(new URL('public/js/build/cyberGraph.js', base).href);
  const { api, T } = await L.makeServer(register);
  // cruzamento de duas avenidas (mão dupla garantida)
  const graph = CG.buildCyberGraph([{ axis: 'x', c: 0, w: 16, a: -100, b: 100 }, { axis: 'z', c: 0, w: 16, a: -100, b: 100 }]);
  const center = graph.nodes.findIndex(n => n[0] === 0 && n[1] === 0);
  const ei = graph.edges.findIndex(e => e[1] === center && e[4] === 1);
  const [, , x0, z0, , , len, axis] = graph.edges[ei];
  const isNew = typeof T.release === 'function';
  const L_CAR = 4.72, sLine = isNew ? len - (8 + 2.7 + 0.4 + L_CAR / 2) - 0.05 : len - 1.3; // onde cada versão pára
  const ents = {};
  if (isNew) {
    ents.car = { id: 'car', kind: 'prop', primitive: 'veh:sedan', position: [x0 + sLine, 0.04, z0], rotation: [0, Math.PI / 2, 0], vehicle: { traffic: true }, interact: { type: 'vehicle', hp: 120, maxHp: 120 } };
    ents.drv = { id: 'drv', kind: 'token', position: [x0 + sLine, 0.04, z0], npc: { role: 'driver' }, vehicleId: 'car', seat: 0, pose: 'sit' };
  }
  const room = L.makeRoom(ents, graph, { settings: { cyberAtmos: { traffic: true, traffic_int: 0 } } });
  let now = 1e12;
  T.tickRoom(room, now);
  const st = T.sims.get(room);
  if (!isNew) st.cars.push({ id: 'tr1', e: ei, s: sLine, v: 0, x: x0 + sLine, z: z0, yaw: Math.PI / 2, kind: 0, color: 0, next: -1, stunT: 0, idle: 0, yieldT: 0, vMax: 8 });
  const reset = () => {
    const c = st.cars[0];
    c.e = ei; c.s = sLine; c.v = 0; c.x = x0 + sLine; c.z = z0; c.idle = 0; c.yieldT = 0; c.curve = null;
    if (isNew) { c.yaw = Math.PI / 2; ents.car.position = [c.x, 0.04, c.z]; if (st.box) c.next = c.next >= 0 ? c.next : -1; }
  };
  const node = graph.nodes[center];
  let toggles10 = 0, prev = null, wrong = 0, released = 0, ticks = 0;
  for (let k = 0; k < 6000; k++) {
    reset();
    now += 100;
    T.tickRoom(room, now);
    const c = st.cars[0]; if (!c) break;
    const go = c.v > 0.01;
    const want = TL.stateOf(node, axis, now) === 'G';
    if (go !== want) wrong++;
    if (go) released++;
    if (k < 100 && prev !== null && go !== prev) toggles10++;
    prev = go; ticks++;
  }
  results.B_servidor = { versao: isNew ? 'nova' : 'antiga', ticks, released, divergeDeStateOf: wrong, trocasEm10s: toggles10, pass: ticks === 6000 && wrong === 0 && released > 1500 && toggles10 <= 2 };
}

const pass = Object.values(results).every(x => x.pass);
console.log(JSON.stringify({ pass, results }, null, 1));
process.exit(pass ? 0 : 1);
