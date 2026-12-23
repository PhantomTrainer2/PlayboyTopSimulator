// V9 (3.2c) — explosão de veículo no servidor REAL (sem navegador): o dano vale para onde cada um está AGORA; vínculos na
// criação de token; atropelamento pela posição viva; roubo de carro do trânsito. Uso (em tools/qa):
//   node tests/y9_f3b_explosao_srv.mjs [porta=3525]
import { table, checker, sleep, connect } from './y9_f3b_p1_lib.mjs';

const PORT = +(process.argv[2] || 3525);
const { ck, done } = checker();
const T = await table(PORT);
const { G, P, create, ents, car, tok, drag, interact, sid } = T;
const gm = (t, p) => G.req(t, { sceneId: sid, ...p });
const gdrag = drag; // o mestre amostra igual
const sit = (vid, seat) => ({ vehicleId: vid, seat, pose: 'sit' });
const dist = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]);

// ------------------------------------------------------------------ 1) correr para fora do raio × ficar dentro
const P2 = await connect(PORT, T.roomId, { name: 'Caiu' });
const pid2 = P2.welcome.user.id;
await create([
  car('carA', 0, 0),
  tok('run', 0.4, 0, sit('carA', 0)), tok('run2', -0.4, 0, sit('carA', 1)), tok('stay', 0.4, -0.8, sit('carA', 2)),
  tok('dead', -0.4, -0.8, { vehicleId: 'A', seat: 3, pose: 'dead' }),
  tok('close', 1.5, 1), tok('back', 30, 0), tok('roof', 0, 0.5, {}), tok('lost', 1.5, -1, { ownerIds: [pid2] }),
]);
await sleep(300);
await gm('destr.damage', { id: 'carA', amount: 500 });
let E = await ents();
ck('E0 PV 0 → pavio armado', E.carA?.vehicle?.doom, E.carA?.vehicle?.doom);
// sai do carro (motorista e carona) — a saída grava a posição da porta
await interact(P, 'carA', 'exit', { tokenId: 'run', position: [1.8, 0, 0] });
await interact(P, 'carA', 'exit', { tokenId: 'run2', position: [-1.8, 0, 0] });
E = await ents();
ck('E1 sair desvincula na hora (motorista e carona)', !E.run.vehicleId && !E.run2.vehicleId, { run: E.run.vehicleId, run2: E.run2.vehicleId });
const from = G.events.length;
let x = 1.8, bx = 30, step = 0;
const boomed = () => G.events.slice(from).some(m => m.t === 'fx' && m.fx?.type === 'destr.boom');
while (!boomed() && step < 40) {
  step++;
  x = Math.min(38, x + 2.6); bx = Math.max(3, bx - 3);
  drag(P, 'run', [x, 0, 0]); drag(P, 'run2', [-x, 0, 0]); drag(P, 'back', [bx, 0, 0.5]);
  drag(P, 'close', [2.6, 0, 1.5]); drag(P, 'roof', [0, 0, Math.min(25, step * 2.6)]);
  if (step <= 2) P2.send('drag', { sceneId: sid, id: 'lost', position: [14 * step, 0, -1], facing: 0, audit: true, foot: true });
  if (step === 2) { await sleep(60); await P2.close(); } // a conexão cai correndo
  await sleep(400);
}
ck('E2 o carro explodiu', boomed(), { passos: step, x });
await sleep(800);
const h = T.hurtSince(from, 'explosao');
ck('E3 quem correu para fora do raio NÃO toma dano (motorista)', x > 12 && !h.has('run'), { x, hurt: [...h] });
ck('E3b idem o carona', !h.has('run2'), [...h]);
ck('E4 quem fica a 3 m toma dano (controle)', h.has('close'), [...h]);
ck('E5 quem continuou dentro é ejetado e toma dano', h.has('stay') && h.has('dead'), [...h]);
ck('E6 quem volta para perto antes da explosão toma dano', h.has('back'), { bx, hurt: [...h] });
ck('E7 quem desceu do teto/capô e se afastou não toma', !h.has('roof'), [...h]);
ck('E8 quem caiu a conexão correndo não toma (amostra gravada)', !h.has('lost'), [...h]);
E = await ents();
ck('E9 ejetado fica sem vínculo, deitado, ao lado do carro', !E.stay.vehicleId && E.stay.pose === 'lie' && dist(E.stay.position, E.carA.position) < 3, { v: E.stay.vehicleId, pose: E.stay.pose, p: E.stay.position });

// ------------------------------------------------------------------ 2) sair 20 ms antes da detonação: vale a porta (fora)
await create([car('carB', 100, 0), tok('late', 100.4, 0, sit('carB', 0))]);
await sleep(200);
const f2 = G.events.length;
P.send('interact', { sceneId: sid, entityId: 'carB', action: 'exit', value: { tokenId: 'late', position: [101.8, 0, 0] } });
await sleep(20);
await gm('destr.explode', { id: 'carB' });
await sleep(600);
E = await ents();
ck('E10 saiu 20 ms antes: não é ejetado e toma o dano da porta (controle)', !E.late.vehicleId && E.late.pose !== 'lie' && T.hurtSince(f2, 'explosao').has('late'), { pose: E.late.pose, hurt: [...T.hurtSince(f2, 'explosao')] });

// ------------------------------------------------------------------ 3) vínculos na criação de token
await create([tok('early', 200, 0, sit('carC', 0)), car('carC', 200, 0), tok('dupSeat', 200, 1, sit('carC', 0))]);
await create([tok('later', 200, 2, sit('carC', 1))]);
await create([tok('taken', 200, 3, sit('carC', 1)), tok('ghost', 200, 4, sit('naoExiste', 0)), tok('doomed', 200, 5, sit('carA', 0))]);
E = await ents();
ck('L1 carro + motorista no mesmo lote (motorista antes) mantém o vínculo', E.early?.vehicleId === 'carC' && E.early.seat === 0 && E.early.pose === 'sit', { v: E.early?.vehicleId });
ck('L2 passageiro num lote seguinte mantém o vínculo', E.later?.vehicleId === 'carC' && E.later.seat === 1, { v: E.later?.vehicleId });
ck('L3 banco já ocupado (no lote ou na cena) → nasce solto', !E.dupSeat?.vehicleId && !E.taken?.vehicleId && !E.taken.pose && E.taken.seat == null, { dup: E.dupSeat?.vehicleId, taken: E.taken?.vehicleId, pose: E.taken?.pose });
ck('L4 veículo inexistente → nasce solto', !E.ghost?.vehicleId && !E.ghost.pose, { v: E.ghost?.vehicleId });
ck('L5 veículo destruído → nasce solto', !E.doomed?.vehicleId, { v: E.doomed?.vehicleId });

// ------------------------------------------------------------------ 4) atropelamento pela posição viva
await create([car('carD', 300, 0), tok('drv', 300, 0, sit('carD', 0)), tok('walker', 300, 20, { ownerIds: [] }), tok('gone', 301, 2, { ownerIds: [] })]);
await sleep(200);
gdrag(G, 'walker', [300, 0, 3]);
gdrag(G, 'gone', [320, 0, 2]);
P.send('veh.sync', { sceneId: sid, id: 'carD', p: [300, 0, 0], r: [0, 0, 0], s: 9, ts: 1 });
await sleep(120);
const r1 = (await P.req('veh.runover', { sceneId: sid, vehId: 'carD', tokenId: 'walker', impact: 8 })).data;
const r2 = (await P.req('veh.runover', { sceneId: sid, vehId: 'carD', tokenId: 'gone', impact: 8 })).data;
E = await ents();
ck('R1 atropela quem está na frente AGORA e deita onde está', r1?.ok && dist(E.walker.position, [300, 0, 3]) < 0.1 && E.walker.pose === 'lie', { r1, p: E.walker.position });
ck('R2 não atropela quem já saiu de lá', !r2?.ok && r2?.far, r2);

// ------------------------------------------------------------------ 5) roubar carro do trânsito
const npc = (id, x, z, vid) => tok(id, x, z, { ownerIds: [], npc: { role: 'driver' }, ...sit(vid, 0) });
const traffic = (id, x) => car(id, x, 0, { vehicle: { traffic: true } });
await create([
  traffic('carE', 400), npc('npcE', 400, 0, 'carE'), tok('thief', 397.6, 0),
  traffic('carF', 420), npc('npcF', 420, 0, 'carF'), tok('far', 410, 0),
  car('carH', 440, 0), npc('npcH', 440, 0, 'carH'), tok('tokH', 438, 0),
  traffic('carI', 460), tok('owned', 460, 0, sit('carI', 0)), tok('tokI', 458, 0),
  traffic('carJ', 480), npc('npcJ', 480, 0, 'carJ'), tok('tokJ', 478, 0),
]);
await sleep(200);
const hj = async (vid, tid) => interact(P, vid, 'hijack', { tokenId: tid });
const occ = await interact(P, 'carE', 'enter', { tokenId: 'thief', seat: 0 });
ck('H0 banco do motorista ocupado (controle)', occ.data?.result === 'occupied', occ.data);
const ok1 = await hj('carE', 'thief');
E = await ents();
ck('H1 rouba: o NPC desce do lado oposto e solto', ok1.data?.result === 'hijacked' && !E.npcE.vehicleId && !E.npcE.pose && E.npcE.position[0] > 401 && E.carE.vehicle?.driverCid == null, { r: ok1.data, p: E.npcE.position, v: E.npcE.vehicleId });
const en = await interact(P, 'carE', 'enter', { tokenId: 'thief', seat: 0 });
ck('H2 depois entra pelo caminho normal', en.data?.result === 'entered', en.data);
ck('H3 longe (10 m) não rouba', (await hj('carF', 'far')).data?.result === 'far');
ck('H4 carro que não é do trânsito não', (await hj('carH', 'tokH')).data?.result === 'notraffic');
ck('H5 motorista de jogador não', (await hj('carI', 'tokI')).data?.result === 'notraffic');
G.send('veh.sync', { sceneId: sid, id: 'carJ', p: [480, 0, 0], r: [0, 0, 0], s: 6, ts: 1 });
await sleep(150);
ck('H6 carro andando (> 1,5 m/s) não', (await hj('carJ', 'tokJ')).data?.result === 'moving');
await sleep(1700);
const set = await G.req('room.settings', { changes: { 'traffic.carjack': false } });
const no = await hj('carJ', 'tokJ');
ck('H7 o mestre proíbe roubar (settings.traffic.carjack)', !no.ok && /mestre/.test(no.error || ''), { set: set.ok, no });
done();
