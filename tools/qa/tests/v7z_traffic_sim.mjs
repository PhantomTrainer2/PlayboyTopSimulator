// V7 (item 26) — C4 sem navegador: roda o simulador do servidor (server/mods/cyberTraffic.js) em node, quadro a quadro,
// com uma rua reta e tokens colocados à mão. Cenários: token parado na pista (carro tem de parar, sem dano); token que
// entra na pista em velocidade (dano + carro para); token cruzando a rua; token jogador (com ficha); NPC (sem ficha).
// Saída: JSON com pass por cenário. Uso: node tests/v7z_traffic_sim.mjs
// V9 (3.2e/f): o carro é uma entidade veh:sedan com motorista NPC (contrato novo) e a faixa do sentido +x é a da direita
// (z = +2,5); os limites de dano e de parada são os de antes.
import { register } from '../../../server/mods/cyberTraffic.js';
import { buildCyberGraph } from '../../../public/js/build/cyberGraph.js';

const sent = [];
const api = {
  handlers: {}, isGM: c => c.user?.role === 'gm',
  broadcast: (room, msg) => { if (msg) sent.push({ kind: 'bc', msg }); },
  send: (c, msg) => sent.push({ kind: 'send', cid: c.cid, msg }),
  applyChanges() {}, sendActorChange() {}, scheduleSave() {},
  applyEntityChanges: (c, room, sid, e, ch) => { for (const k in ch) { const p = k.split('.'); let o = e; for (let i = 0; i < p.length - 1; i++) o = (o[p[i]] ||= {}); o[p[p.length - 1]] = ch[k]; } },
};
register(api);
const T = api.trafficSim;

// avenida reta de 200 m no eixo x (z = 0), 16 m: sempre de mão dupla (faixas em z = ±2,5 e ±6; +x em z > 0)
const graph = buildCyberGraph([{ axis: 'x', c: 0, w: 16, a: -100, b: 100 }]);

function makeRoom(entities = {}, actors = {}) {
  const scene = { id: 's1', entities, traffic: graph, bounds: { minX: -120, minZ: -120, size: 240 } };
  return { state: { activeSceneId: 's1', scenes: { s1: scene }, settings: { cyberAtmos: { traffic: true, traffic_int: 0 } }, actors, systems: {} },
    clients: new Set([{ user: { id: 'gm', role: 'gm' }, cid: 'gm1' }]), hostCid: 'gm1' };
}
const tok = (id, x, z, extra = {}) => ({ id, kind: 'token', name: id, position: [x, 0, z], rotation: [0, 0, 0], ...extra });
/** Um quadro, como o relógio do servidor; marca a sala como suja (uma entidade foi criada, como entity.create faria). */
function tick(r, now) { const st = T.sims.get(r); if (st) st.dirty = true; T.tickRoom(r, now); }
const hurts = id => sent.filter(m => m.msg?.t === 'destr.hurt').flatMap(m => m.msg.list).filter(h => !id || h.id === id);

/** Cria o carro (entidade + motorista) na faixa +x de dentro, na posição x0, com velocidade v0. Devolve { st, car }. */
function setupCar(r, x0, v0, id) {
  const ents = r.state.scenes.s1.entities;
  ents[id] = { id, kind: 'prop', primitive: 'veh:sedan', position: [x0, 0.04, 2.5], rotation: [0, Math.PI / 2, 0], vehicle: { traffic: true }, interact: { type: 'vehicle', hp: 120, maxHp: 120 } };
  ents['drv-' + id] = { ...tok('drv-' + id, x0, 2.5), npc: { role: 'driver' }, vehicleId: id, seat: 0, pose: 'sit' };
  T.tickRoom(r, 1e12);
  const st = T.sims.get(r);
  const car = st.cars.find(c => c.id === id);
  // o 1º quadro já andou um pouco: volta para o ponto de partida do cenário
  car.s = x0 - st.net.edges[car.e].x0; car.v = v0; car.x = x0; ents[id].position = [x0, 0.04, car.z];
  return { st, car };
}
const carNow = (st, id) => st.cars.find(c => c.id === id);

const results = {};

// C4a: token PARADO 16 m à frente (x = x0+16), carro vindo a 8 m/s: deve parar antes, sem dano
{
  sent.length = 0;
  const r = makeRoom({ tk: tok('tk', -44, 2.5) }); // z = faixa do carro (+2,5)
  const { st } = setupCar(r, -60, 8, 'carA');
  let now = 1e12 + 100, minDist = 1e9;
  for (let k = 0; k < 80; k++, now += 100) {
    tick(r, now);
    const c = carNow(st, 'carA'); if (!c) break;
    minDist = Math.min(minDist, Math.abs(c.x - -44));
  }
  const c = carNow(st, 'carA');
  results.C4a_token_parado_na_pista = { carX: c && +c.x.toFixed(2), v: c && +c.v.toFixed(2), minDistToTokenCentre: +minDist.toFixed(2), hurts: hurts('tk').length,
    pass: !!c && c.x < -44 && minDist > 1.0 && hurts('tk').length === 0 };
}

// C4b: token ENTRA na pista 3,0 m à frente do centro do carro (0,5 m à frente da frente), carro a 8 m/s
{
  sent.length = 0;
  const ents = {};
  const r = makeRoom(ents);
  const { st, car } = setupCar(r, 40, 8, 'carB');
  let now = 1e12 + 100, tokX = car.x + 3.0, hitTick = -1, xAtHit = null, xAfter = null;
  ents.tkB = tok('tkB', tokX, car.z);
  for (let k = 0; k < 40; k++, now += 100) {
    tick(r, now);
    if (hitTick < 0 && hurts('tkB').length) { hitTick = k; xAtHit = carNow(st, 'carB')?.x; }
    if (hitTick >= 0 && k === hitTick + 10) xAfter = carNow(st, 'carB')?.x; // 1 s depois (ainda parado: stun de 2 s)
  }
  const c = carNow(st, 'carB');
  const hs = hurts('tkB');
  results.C4b_token_entra_na_pista_em_velocidade = { carX: c && +c.x.toFixed(2), v: c && +c.v.toFixed(2), tokX: +tokX.toFixed(2), hurts: hs.length, amount: hs[0]?.amount ?? 0, hitTick,
    xAtHit: xAtHit && +xAtHit.toFixed(2), xAfter1s: xAfter && +xAfter.toFixed(2),
    pass: hs.length > 0 && hs[0].amount > 0 && xAtHit != null && xAfter != null && Math.abs(xAfter - xAtHit) < 0.3 && xAtHit > tokX - 3.0 };
}

// C4c: token JOGADOR (ficha): mesma regra. C4d: NPC (sem ficha).
for (const [name, extra, actors] of [['C4c_token_jogador_com_ficha', { actorId: 'a1' }, { a1: { id: 'a1', systemId: 'x', data: { pv: { value: 20, max: 20 } }, ownerIds: ['pj'] } }], ['C4d_npc_sem_ficha', {}, {}]]) {
  sent.length = 0;
  const ents = {};
  const r = makeRoom(ents, actors);
  const { st, car } = setupCar(r, 0, 8, 'carX');
  const tid = name.startsWith('C4c') ? 'pj' : 'npc';
  let now = 1e12 + 100;
  ents[tid] = tok(tid, car.x + 3.0, car.z, extra);
  for (let k = 0; k < 20; k++, now += 100) tick(r, now);
  const hs = hurts(tid);
  results[name] = { hurts: hs.length, amount: hs[0]?.amount ?? 0, pass: hs.length > 0 };
}

// C4e: token CRUZANDO a rua (de z=-6 a z=+18, em 4 s), passando 1 m à frente do carro em velocidade
{
  sent.length = 0;
  const ents = {};
  const r = makeRoom(ents);
  const { st, car } = setupCar(r, 20, 8, 'carC');
  let now = 1e12 + 100, minDist = 1e9;
  for (let k = 0; k < 40; k++, now += 100) {
    const c = carNow(st, 'carC');
    const tz = -6 + k * 0.6;
    if (c) {
      const tx = c.x + 3.0;
      ents.tkC = tok('tkC', tx, tz);
      minDist = Math.min(minDist, Math.hypot(c.x - tx, c.z - tz));
    }
    tick(r, now);
  }
  const hs = hurts('tkC');
  results.C4e_token_cruzando_a_rua = { hurts: hs.length, minDistToTokenCentre: +minDist.toFixed(2), informativo: true, pass: true };
}

// C4f: sem atropelar gente parada sem velocidade: token ao lado da faixa (2,5 m fora) não para nem fere o carro
{
  sent.length = 0;
  const ents = { lado: tok('lado', 60, -3.0) };
  const r = makeRoom(ents);
  const { st } = setupCar(r, 40, 8, 'carF');
  let now = 1e12 + 100;
  for (let k = 0; k < 40; k++, now += 100) tick(r, now);
  const c = carNow(st, 'carF');
  results.C4f_token_ao_lado_da_faixa = { carX: c && +c.x.toFixed(2), hurts: hurts('lado').length, pass: !!c && c.x > 60 && hurts('lado').length === 0 };
}

const pass = Object.values(results).every(x => x.pass);
console.log(JSON.stringify({ pass, results }, null, 1));
