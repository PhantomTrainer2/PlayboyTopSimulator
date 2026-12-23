// V9 (3.2b) — fogo de veículo no servidor REAL (sem navegador): só com PV crítico (≤ 15%), nunca espalha, explosão não encadeia,
// incêndio encostado aquece; o cano quebrado do hidrante não queima nem vira destroço. Uso (em tools/qa):
//   node tests/y9_f3b_fogo_srv.mjs [porta=3525]     (o servidor da porta precisa estar de pé)
import { table, checker, sleep } from './y9_f3b_p1_lib.mjs';

const PORT = +(process.argv[2] || 3525);
const { ck, done } = checker();
const T = await table(PORT);
const { G, create, ents, car, tok, drag, P } = T;
const gm = (t, p) => G.req(t, { sceneId: T.sid, ...p });
const hp = e => e?.interact?.hp;

// 8 caixas em volta de um carro (dentro do alcance de propagação)
const crates = (tag, x, z) => Array.from({ length: 8 }, (_, i) => {
  const a = i * Math.PI / 4;
  return { kind: 'prop', id: `${tag}c${i}`, name: 'Caixa de madeira', primitive: 'crate', position: [x + Math.sin(a) * 2, 0, z + Math.cos(a) * 2], rotation: [0, 0, 0] };
});
const burning = (E, tag) => Array.from({ length: 8 }, (_, i) => E[`${tag}c${i}`]).filter(c => c?.burn || c?.wreck).length;

// 4 caixas queimando encostadas no carro 'heated'
const torches = [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].map(([dx, dz], i) => ({ kind: 'prop', id: 'torch' + i, name: 'Caixa de madeira', primitive: 'crate', position: [40 + dx, 0, 80 + dz], rotation: [0, 0, 0] }));
const list = [
  car('a55', 0, 0), ...crates('a55', 0, 0),
  car('a12', 40, 0), ...crates('a12', 40, 0),
  car('gmf', 80, 0), ...crates('gmf', 80, 0),
  car('zero', 0, 40),
  car('boom', 40, 40), car('near', 45, 40),
  { kind: 'prop', id: 'gas', name: 'Botijão de gás', primitive: 'crate', position: [80, 0, 40], rotation: [0, 0, 0] },
  car('healthy', 0, 80),
  car('heated', 40, 80), ...torches,
  { kind: 'prop', id: 'pipe', name: 'Cano quebrado', primitive: 'pack:hydrant-pipe', position: [80, 0, 80], rotation: [0, 0, 0], collider: 'none', noPickup: true, interact: { type: 'none', destructible: false }, hydrant: { is: true, pipe: true } },
  { kind: 'prop', id: 'broke', name: 'Hidrante', primitive: 'pack:fire-hydrant', position: [84, 0, 80], rotation: [0, 0, 0], collider: 'box' },
];
const cr = await create(list);
ck('F0 cenário criado', cr.ok, cr.error);

await gm('destr.damage', { id: 'a55', amount: 45 });
await gm('destr.damage', { id: 'a12', amount: 88 });
await gm('destr.ignite', { id: 'gmf', force: true });
await gm('destr.damage', { id: 'zero', amount: 500 });
await gm('destr.damage', { id: 'gas', amount: 3 });
for (const t of torches) await gm('destr.ignite', { id: t.id, force: true });
const n = await gm('destr.ignite', { id: 'healthy' });
ck('F1 "atear" sem forçar num carro inteiro não acende', n.data?.n === 0, n.data);
await gm('destr.explode', { position: [40, 0.5, 40], radius: 6.5, power: 28 });
await gm('destr.damage', { id: 'broke', amount: 500 });
let E = await ents();
ck('F2 hidrante quebrado no lugar (controle)', E.broke?.wreck?.s === 'broken', E.broke?.wreck);

const before = G.events.length;
await gm('destr.ignite', { id: 'pipe', force: true });
await gm('destr.explode', { id: 'pipe' });
await gm('destr.ignite', { id: 'broke', force: true });
await gm('destr.explode', { id: 'broke' });
await sleep(1200);
E = await ents();
ck('F3 cano quebrado: "Incendiar (forçar)" e "Detonar" não o queimam nem destroçam', E.pipe && !E.pipe.burn && !E.pipe.wreck, { burn: E.pipe?.burn, wreck: E.pipe?.wreck });
ck('F3b hidrante quebrado no lugar: idem (continua só "broken")', E.broke && !E.broke.burn && E.broke.wreck?.s === 'broken' && E.broke.wreck.c === 'box', { burn: !!E.broke?.burn, wreck: E.broke?.wreck });

ck('F4 PV 0 → "prestes a explodir" (pavio)', E.zero?.vehicle?.doom && E.zero.burn?.fuse > 0, { doom: E.zero?.vehicle?.doom, burn: E.zero?.burn });
ck('F5 carro intacto a 5 m de explosão: perde PV e NÃO explode', E.near && !E.near.wreck && !E.near.vehicle?.wreck && hp(E.near) < 100 && hp(E.near) > 0, { hp: hp(E.near), wreck: E.near?.wreck });
ck('F6 barril/botijão a 50% continua pegando fogo (controle)', E.gas?.burn || E.gas?.wreck, { burn: !!E.gas?.burn, wreck: E.gas?.wreck?.s });
ck('F7 carro com PV 12 pega fogo, sem pavio', E.a12?.burn && !E.a12.burn.fuse && !E.a12.vehicle?.doom, { hp: hp(E.a12), burn: E.a12?.burn });

// ~30 s de relógio do fogo
await sleep(28000);
E = await ents();
ck('F8 carro a 55% de PV não pega fogo', E.a55 && !E.a55.burn && !E.a55.wreck && hp(E.a55) === 55, { hp: hp(E.a55), burn: !!E.a55?.burn });
ck('F9 carro a 55%: 0 de 8 caixas acesas em 30 s', burning(E, 'a55') === 0, burning(E, 'a55'));
ck('F10 carro a 12% queimando: 0 de 8 caixas em 30 s', burning(E, 'a12') === 0, burning(E, 'a12'));
ck('F11 carro incendiado pelo mestre: 0 de 8 caixas em 30 s', burning(E, 'gmf') === 0, burning(E, 'gmf'));
ck('F12 fogo encostado AQUECE o carro (perde PV) sem acendê-lo antes do estado crítico', hp(E.heated) < 100 && (hp(E.heated) <= 15 || !E.heated.burn), { hp: hp(E.heated), burn: !!E.heated?.burn });
ck('F13 o carro inteiro continua sem fogo', !E.healthy?.burn, E.healthy?.burn);

// ------------------------------------------------------------ grama: veículo queimando não acende; queimadura usa a posição viva
const N = 60, grid = { minX: -30, minZ: 110, cs: 1, n: N };
const fuel = Buffer.alloc(N * N, 255).toString('base64');
const fr = await gm('wildfire.fuel', { grid, fuel });
ck('W0 combustível da grama aceito', fr.ok, fr.error);
await create([car('wcar', -10, 130)]);
await gm('destr.ignite', { id: 'wcar', force: true });
await sleep(9000);
const st1 = (await gm('wildfire.state', { x: -10, z: 130, r: 8 })).data;
ck('W1 carro queimando não acende a grama em volta', st1.burning === 0 && st1.burnt === 0, { burning: st1.burning, burnt: st1.burnt });
await create([{ kind: 'prop', id: 'wbox', name: 'Caixa de madeira', primitive: 'crate', position: [15, 0, 130], rotation: [0, 0, 0] }]);
await gm('destr.ignite', { id: 'wbox', force: true });
await sleep(9000);
const st2 = (await gm('wildfire.state', { x: 15, z: 130, r: 8 })).data;
ck('W2 caixa queimando acende a grama (controle)', st2.burnt > 0, { burnt: st2.burnt });
// quem está no fogo: posição viva. `saiu` está gravado dentro mas andando fora; `entrou` o contrário
await gm('wildfire.ignite', { x: 0, z: 155, r: 4 });
await create([tok('saiu', 0, 155), tok('entrou', 20, 162)]);
await sleep(300);
const send = setInterval(() => { drag(P, 'saiu', [20, 0, 162]); drag(P, 'entrou', [0, 0, 155]); }, 400);
await sleep(600);
const from = G.events.length;
await sleep(5000);
clearInterval(send);
const h = T.hurtSince(from, 'fogo');
ck('W3 incêndio na grama fere quem está nele AGORA (e não quem só está gravado lá)', h.has('entrou') && !h.has('saiu'), [...h]);
done();
