// V8 A2 — 2.3d (servidor): o limite de velocidade de movimento (server/mods/moveLimit.js) não puxa de volta quem está EM CIMA de um
// veículo andando (levado por ele a 13+ m/s), mas continua limitando o resto. Teste de Node puro (sem navegador):
//   node tests/x5_a2_movelimit.mjs
import { register } from '../../../server/mods/moveLimit.js';
const api = { handlers: {}, isGM: () => false, ownsEntity: () => true, isDeadToken: () => false, applyEntityChanges() { } };
register(api);
const clamp = api.moveLimit.clamp;
const client = {};
const mk = (tokPos, vehPos = [0, 0, 0]) => {
  const tok = { id: 't1', kind: 'token', position: tokPos.slice() };
  const veh = { id: 'v1', kind: 'prop', primitive: 'veh:sedan', position: vehPos.slice() };
  return { tok, veh, room: { state: { settings: {}, scenes: { s1: { entities: { t1: tok, v1: veh } } } } } };
};
// pede `n` passos grandes seguidos (sem tempo passando: o balde esvazia) e devolve a última posição aceita
const spam = (w, step, n = 6) => { let r = null; for (let i = 1; i <= n; i++) r = clamp(client, w.room, w.tok, [w.tok.position[0] + step * i, w.tok.position[1], w.tok.position[2]]); return r; };
const out = {};
// 1) chão: 6 pedidos de 20 m sem tempo passar → limitado (muito menos que 120 m)
{ const w = mk([0, 0, 0]); out.ground = spam(w, 20); }
// 2) em cima do carro: o carro anda 1,3 m por passo (13 m/s a 10 Hz) e o token acompanha; nada é cortado
{
  const w = mk([0.3, 0.9, 0.2]);
  clamp(client, w.room, w.tok, [0.3, 0.9, 0.2]); // abre o balde (já em cima)
  let ok = true, x = 0.3;
  for (let i = 1; i <= 30; i++) {
    w.veh.position = [i * 1.3, 0, 0]; x = i * 1.3 + 0.3;
    const r = clamp(client, w.room, w.tok, [x, 0.9, 0.2]);
    if (Math.abs(r[0] - x) > 1e-6) ok = false;
    w.tok.position = r;
  }
  out.riding = { ok, finalX: +x.toFixed(1) };
}
// 3) em cima do carro mas pedindo ir 40 m para longe do carro: limitado
{
  const w = mk([0.3, 0.9, 0.2]); clamp(client, w.room, w.tok, [0.3, 0.9, 0.2]);
  out.farFromCar = spam(w, 40);
}
// 4) no chão ao lado do carro (abaixo da base + 0,3): balde normal
{ const w = mk([0, 0, 3]); out.groundNearCar = spam(w, 20); }
const pass = out.ground[0] < 100 && out.riding.ok && out.farFromCar[0] < 200 && out.groundNearCar[0] < 100;
console.log(JSON.stringify({ ...out, pass }));
process.exit(pass ? 0 : 1);
