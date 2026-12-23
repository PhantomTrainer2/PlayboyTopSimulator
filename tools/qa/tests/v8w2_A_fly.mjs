// V8 W2-A (cyberpunk, voadores): sem navegador. Roda o simulador do servidor (server/mods/cyberTraffic.js) em Node,
// com torres 'pack:cyber-tower' espalhadas pelo mapa, e confere, quadro a quadro:
//  (1) nenhum voador dentro da caixa de uma torre com altura abaixo do topo dela (não atravessa prédios);
//  (2) nenhum voador acima do teto de voo (FLY_CEIL + folga);
//  (3) dois voadores na mesma altura não ficam mais perto que 2,5 m (carro com ~4,6 m de comprimento; informativo: min);
//  (4) voadores são gerados (pelo menos 4 em simultâneo em algum quadro).
// Uso: node tools/qa/tests/v8w2_A_fly.mjs [semente] [quadros]   (saída: JSON com pass)
const SEED = +(process.argv[2] || 4), FRAMES = +(process.argv[3] || 3000);
let rs = SEED * 9301 + 49297;
const rng = () => { rs = (rs * 9301 + 49297) % 233280; return rs / 233280; };
const { register } = await import(new URL('../../../server/mods/cyberTraffic.js', import.meta.url));
const { buildCyberGraph } = await import(new URL('../../../public/js/build/cyberGraph.js', import.meta.url));
const sent = [];
const api = {
  handlers: {}, isGM: c => c.user?.role === 'gm',
  broadcast: (room, msg) => { if (msg) sent.push({ kind: 'bc', msg }); },
  send: (c, msg) => sent.push({ kind: 'send', cid: c.cid, msg }),
  applyChanges() {}, sendActorChange() {}, applyEntityChanges() {}, scheduleSave() {},
};
register(api);
const T = api.trafficSim;
// duas avenidas em cruz (eixos x e z), 16 m; quadras de 40 m entre elas
const roads = [{ axis: 'x', c: 0, w: 16, a: -120, b: 120 }, { axis: 'z', c: 0, w: 16, a: -120, b: 120 }, { axis: 'x', c: 60, w: 12, a: -120, b: 120 }, { axis: 'z', c: -60, w: 12, a: -120, b: 120 }];
const graph = { ...buildCyberGraph(roads), fly: 1 }; // V9 (3.2f): no grafo v2, voadores só onde a cena pede (cyberpunk)
// torres: grade irregular, alturas 14..150 m (algumas acima do teto), footprint 12..16 m, fora das ruas
const towers = {};
let nT = 0;
for (let gx = -100; gx <= 100; gx += 40) for (let gz = -100; gz <= 100; gz += 40) {
  if (rng() < 0.2) continue;
  const x = gx + (rng() - 0.5) * 12, z = gz + (rng() - 0.5) * 12;
  if (Math.abs(x) < 12 || Math.abs(z) < 12 || Math.abs(x + 60) < 12 || Math.abs(z + 60) < 12) continue; // fora das vias
  const w = 12 + Math.floor(rng() * 5), d = 12 + Math.floor(rng() * 5), h = 14 + rng() * 136;
  towers['t' + nT] = { id: 't' + nT, kind: 'prop', primitive: 'pack:cyber-tower', name: 'Arranha-céu', position: [x, 0.06, z], rotation: [0, 0, 0], params: { w, d, h: Math.round(h) } };
  nT++;
}
const scene = { id: 's1', entities: towers, traffic: graph, bounds: { minX: -120, minZ: -120, size: 240 } };
const room = { state: { activeSceneId: 's1', scenes: { s1: scene }, settings: { cyberAtmos: { traffic: true, traffic_int: 1 } }, actors: {}, systems: {} },
  clients: new Set([{ user: { id: 'gm', role: 'gm' }, cid: 'gm1' }]), hostCid: 'gm1' };
const realRandom = Math.random; Math.random = rng; // determinístico (carros e voadores)
let violTower = 0, violCeil = 0, minPair = Infinity, maxAt = 0, maxFly = 0, spawned = new Set(), samples = 0;
let worstTower = null;
let now = 1e6;
for (let i = 0; i < FRAMES; i++) {
  now += 100;
  const st0 = T.sims.get(room); if (st0) st0.dirty = true;
  T.tickRoom(room, now);
  const st = T.sims.get(room); if (!st) continue;
  maxFly = Math.max(maxFly, st.fly.length);
  for (const f of st.fly) {
    spawned.add(f.id); samples++;
    maxAt = Math.max(maxAt, f.alt);
    if (f.alt > 133) violCeil++;
    for (const t of Object.values(towers)) {
      const p = t.params, hw = p.w / 2, hd = p.d / 2;
      if (f.x > t.position[0] - hw && f.x < t.position[0] + hw && f.z > t.position[2] - hd && f.z < t.position[2] + hd && f.alt <= p.h + 0.5) {
        violTower++; if (!worstTower) worstTower = { id: f.id, alt: +f.alt.toFixed(1), h: p.h, x: +f.x.toFixed(1), z: +f.z.toFixed(1) };
      }
    }
  }
  for (let a = 0; a < st.fly.length; a++) for (let b = a + 1; b < st.fly.length; b++) {
    const f = st.fly[a], g = st.fly[b];
    if (Math.abs(f.alt - g.alt) > 4) continue;
    const d = Math.hypot(f.x - g.x, f.z - g.z);
    if (d < minPair) minPair = d;
  }
}
Math.random = realRandom;
const pass = violTower === 0 && violCeil === 0 && maxFly >= 4 && minPair >= 2.5;
console.log(JSON.stringify({ seed: SEED, frames: FRAMES, towers: nT, flyMax: maxFly, flySpawned: spawned.size, samples, violTower, violCeil, worstTower, maxAlt: +maxAt.toFixed(1), minPairDistSameAlt: +minPair.toFixed(2), pass }, null, 1));
