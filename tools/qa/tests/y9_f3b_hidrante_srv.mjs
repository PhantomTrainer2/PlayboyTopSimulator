// V9 (3.2d) — hidrante levado NÃO leva a água junto (servidor real, sem navegador; não usa a trava do run.mjs).
// Uso: node tests/y9_f3b_hidrante_srv.mjs [porta=3523] [raiz do código do servidor, para importar o model.js certo]
// Mestre + Jogadora por WebSocket. Carregar, pegar e guardar um hidrante instalado deixa UM cano quebrado no ponto
// original (é ele que vaza); o hidrante levado fica solto e seco; cano/quebrado não se levam; apagar acaba com a água;
// consertar o cano devolve o hidrante.
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ROOT = path.resolve(process.argv[3] || HERE);
const WebSocket = createRequire(path.join(HERE, 'package.json'))('ws');
const M = await import(pathToFileURL(path.join(ROOT, 'public/js/firewater/model.js')).href);
const PORT = +(process.argv[2] || 3523), BASE = `http://localhost:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function connect(roomId, { gm = false, name = 'Mestre QA' } = {}) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const pending = new Map(); let rid = 0, welcome = null;
  ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m.t === 'welcome') welcome = m; if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p(m); } });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', ...(gm ? { asGM: true, gmPassword: 'gm123' } : {}) }));
  for (let i = 0; !welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
  const req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 10000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
  return { ws, welcome, req, close: () => ws.close() };
}

const r = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F3B hidrante', gmPassword: 'gm123', system: 'ordem-paranormal' }) });
const { id: roomId } = await r.json();
const G = await connect(roomId, { gm: true });
const PL = await connect(roomId, { name: 'Jogadora' });
const sid = G.welcome.state.activeSceneId, pid = PL.welcome.user.id;
const snap = async () => { const c = await connect(roomId, { gm: true, name: 'Leitor' }); const ents = c.welcome.state.scenes[sid].entities; c.close(); return ents; };
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const ok = m => !!m?.ok && !(m.data && m.data.ok === false);
const pipesAt = (E, p) => Object.values(E).filter(e => e.primitive === 'pack:hydrant-pipe' && flat(e.position, p) <= 0.01);
const floodOf = (E, id) => Object.values(E).find(e => e.kind === 'filth')?.floods?.[id] || null;

const out = {}, checks = {};
const check = (name, v) => { checks[name] = !!v; };

const hyd = (id, x, z = 0) => ({ kind: 'prop', id, name: 'Hidrante ' + id, primitive: 'pack:fire-hydrant', position: [x, 0, z], rotation: [0, 0.7, 0], collider: 'box' });
const tok = (id, x, z) => ({ kind: 'token', id, name: id, position: [x, 0, z], ownerIds: [pid] });
const P = { H1: [0, 0, 0], H2: [40, 0, 0], H3: [80, 0, 0], H4: [120, 0, 0], H5: [160, 0, 0] };
const cr = await G.req('entity.create', { sceneId: sid, entities: [
  hyd('qaH1', 0), hyd('qaH2', 40), hyd('qaH3', 80), hyd('qaH4', 120), hyd('qaH5', 160),
  { kind: 'prop', id: 'qaTruck', name: 'Caminhão', primitive: 'veh:firetruck', position: [0, 0, 12], rotation: [0, 0, 0] },
  tok('qaP1', 1.2, 0), tok('qaP2', 41.2, 0), tok('qaP3', 81.2, 0), tok('qaHose', 0, 7.6), tok('qaP5', 161.2, 0),
] });
if (!cr.ok) { console.log(JSON.stringify({ setupError: cr.error })); process.exit(2); }
await sleep(300);
const move = (id, p) => G.req('entity.update', { sceneId: sid, id, changes: { position: p } });
const PLr = (t, p) => PL.req(t, { sceneId: sid, ...p });
const GMr = (t, p) => G.req(t, { sceneId: sid, ...p });

// ---------------- A) carregar (jogadora), com mangueira e caminhão ligados
out.a_take = await PLr('fw.hose', { tokenId: 'qaHose', op: 'take', srcId: 'qaTruck' });
await move('qaHose', [1, 0, 1.2]);
out.a_attach = await PLr('fw.hose', { tokenId: 'qaHose', op: 'attach', hydrantId: 'qaH1' });
out.a_link = await PLr('fw.link', { truckId: 'qaTruck', hydrantId: 'qaH1', tokenId: 'qaP1' });
out.a_open = await PLr('fw.hydrant', { id: 'qaH1', op: 'open', tokenId: 'qaP1' });
await sleep(2600);
let E = await snap();
check('a0_setup', ok(out.a_attach) && ok(out.a_open) && E.qaTruck.ftruck?.link === 'qaH1' && E.qaHose.nozzle?.src === 'qaH1' && floodOf(E, 'qaH1'));
out.a_carry = await PLr('actions.carry', { carrierId: 'qaP1', targetId: 'qaH1' });
await sleep(1200);
E = await snap();
const pipe1 = pipesAt(E, P.H1)[0];
check('a1_carry_ok', ok(out.a_carry) && E.qaP1.carry?.id === 'qaH1');
check('a2_one_pipe', pipesAt(E, P.H1).length === 1);
check('a3_pipe_rotation', pipe1 && Math.abs(pipe1.rotation[1] - 0.7) < 1e-3);
check('a4_loose', E.qaH1.hydrant?.loose === true && !E.qaH1.hydrant?.open && !E.qaH1.hydrant?.hose);
check('a5_truck_unlinked', !E.qaTruck.ftruck?.link);
check('a6_hose_left', E.qaHose.nozzle?.src !== 'qaH1');
check('a7_old_flood_gone', !floodOf(E, 'qaH1'));
// larga a 8 m
await move('qaP1', [8, 0, 0]);
out.a_release = await PLr('actions.release', { carrierId: 'qaP1', position: [9, 0, 0] });
await sleep(2800);
E = await snap();
check('a8_released_far', flat(E.qaH1.position, P.H1) > 7);
check('a9_loose_dry', M.hydrantLeak(E.qaH1) === null && !floodOf(E, 'qaH1'));
check('a10_pipe_leaks', pipe1 && M.hydrantLeak(E[pipe1.id]) === 'broken' && floodOf(E, pipe1.id));
check('a11_loose_no_source', M.sourceKind(E.qaH1) === null);
await move('qaP1', [9.8, 0, 0]);
out.a_openLoose = await PLr('fw.hydrant', { id: 'qaH1', op: 'open', tokenId: 'qaP1' });
check('a12_open_loose_refused', !out.a_openLoose.ok && /solto/i.test(out.a_openLoose.error || ''));
// encher / beber do solto: recipiente na mochila
await GMr('inv.add', { entityId: 'qaP1', item: { kind: 'vessel', name: 'Cantil', qty: 1, data: { cap: 1, water: 0 } } });
const bag = (await snap()).qaP1.inventory?.items || [];
out.a_cantil = bag.find(i => i.name === 'Cantil')?.id || null;
out.a_fill = await PLr('fw.fill', { tokenId: 'qaP1', itemId: out.a_cantil, srcId: 'qaH1' });
out.a_sip = await PLr('fw.sip', { tokenId: 'qaP1', id: 'qaH1' });
check('a13_no_water_from_loose', out.a_cantil && !out.a_fill.ok && !out.a_sip.ok);
out.a_linkLoose = await PLr('fw.link', { truckId: 'qaTruck', hydrantId: 'qaH1', tokenId: 'qaP1' });
check('a14_link_loose_refused', !out.a_linkLoose.ok);
// pegar o solto de novo não cria outro cano
out.a_again = await PLr('actions.carry', { carrierId: 'qaP1', targetId: 'qaH1' });
await sleep(400);
E = await snap();
check('a15_no_second_pipe', ok(out.a_again) && pipesAt(E, P.H1).length === 1 && Object.values(E).filter(e => e.primitive === 'pack:hydrant-pipe').length === 1);
await PLr('actions.release', { carrierId: 'qaP1', position: [9, 0, 0] });
// o cano não se leva
if (pipe1) {
  await move('qaP1', [1.2, 0, 0]);
  out.a_carryPipe = await PLr('actions.carry', { carrierId: 'qaP1', targetId: pipe1.id });
  out.a_pickPipe = await PLr('actions.pickUp', { tokenId: 'qaP1', propId: pipe1.id });
  out.a_stowPipe = await PLr('inv.pickStow', { tokenId: 'qaP1', propId: pipe1.id, meta: { name: 'Cano', weight: 1 } });
  out.a_gmCarryPipe = await GMr('actions.carry', { carrierId: 'qaP1', targetId: pipe1.id });
  await sleep(300);
  E = await snap();
  check('a16_pipe_fixed', !out.a_carryPipe.ok && !out.a_pickPipe.ok && !out.a_stowPipe.ok && !out.a_gmCarryPipe.ok && !!E[pipe1.id]);
} else check('a16_pipe_fixed', false);

// ---------------- B) pegar na mão (jogadora)
await PLr('fw.hydrant', { id: 'qaH2', op: 'open', tokenId: 'qaP2' });
await sleep(1800);
out.b_pick = await PLr('actions.pickUp', { tokenId: 'qaP2', propId: 'qaH2', meta: { name: 'Hidrante' } });
await sleep(1200);
E = await snap();
check('b1_pick', ok(out.b_pick) && !E.qaH2 && E.qaP2.held?.entity?.hydrant?.loose === true && !E.qaP2.held.entity.hydrant.open);
check('b2_one_pipe', pipesAt(E, P.H2).length === 1);
check('b3_old_flood_gone', !floodOf(E, 'qaH2'));
await move('qaP2', [48, 0, 0]);
out.b_drop = await PLr('actions.drop', { tokenId: 'qaP2', position: [49, 0, 0] });
await sleep(2600);
E = await snap();
const d2 = E[out.b_drop?.data?.id];
check('b4_dropped_dry', d2 && flat(d2.position, P.H2) > 7 && d2.hydrant?.loose === true && M.hydrantLeak(d2) === null && !floodOf(E, d2.id));
if (d2) { await move('qaP2', [50, 0, 0]); out.b_again = await PLr('actions.pickUp', { tokenId: 'qaP2', propId: d2.id }); await sleep(400); E = await snap(); }
check('b5_no_second_pipe', ok(out.b_again) && pipesAt(E, P.H2).length === 1 && !pipesAt(E, [49, 0, 0]).length);

// ---------------- C) guardar na mochila (jogadora), com a mangueira acoplada em uso
await move('qaTruck', [80, 0, 12]);
await move('qaHose', [80, 0, 7.6]);
await GMr('fw.token', { tokenIds: ['qaHose'], nozzle: null });
await PLr('fw.hose', { tokenId: 'qaHose', op: 'take', srcId: 'qaTruck' });
await move('qaHose', [81, 0, 1.2]);
await PLr('fw.hose', { tokenId: 'qaHose', op: 'attach', hydrantId: 'qaH3' });
await PLr('fw.hydrant', { id: 'qaH3', op: 'open', tokenId: 'qaP3' });
await sleep(1800);
E = await snap();
check('c0_setup', E.qaHose.nozzle?.src === 'qaH3' && E.qaH3.hydrant?.hose && !!floodOf(E, 'qaH3'));
out.c_stow = await PLr('inv.pickStow', { tokenId: 'qaP3', propId: 'qaH3', meta: { name: 'Hidrante', weight: 1 } });
await sleep(1200);
E = await snap();
const it3 = (E.qaP3.inventory?.items || []).find(i => i.data?.prop);
check('c1_stow', ok(out.c_stow) && !E.qaH3 && it3?.data.prop.hydrant?.loose === true && !it3.data.prop.hydrant.open && !it3.data.prop.hydrant.hose);
check('c2_one_pipe', pipesAt(E, P.H3).length === 1);
check('c3_old_flood_gone', !floodOf(E, 'qaH3'));
check('c4_hose_left', E.qaHose.nozzle?.src !== 'qaH3');

// ---------------- D) mestre apaga o hidrante que está jorrando
await GMr('fw.hydrant', { id: 'qaH4', op: 'open' });
await sleep(2600);
E = await snap();
check('d0_flood', !!floodOf(E, 'qaH4'));
await GMr('entity.delete', { ids: ['qaH4'] });
await sleep(3200);
E = await snap();
check('d1_deleted_dry', !E.qaH4 && !floodOf(E, 'qaH4') && !pipesAt(E, P.H4).length);

// ---------------- E) registro geral e conserto do cano
const pipe2 = pipesAt(E, P.H2)[0], pipe3 = pipesAt(E, P.H3)[0];
if (pipe1) {
  out.e_shut = await GMr('fw.hydrant', { id: pipe1.id, op: 'shut' });
  await sleep(300);
  E = await snap();
  await move('qaP1', [1.2, 0, 0]);
  out.e_fillShut = await PLr('fw.fill', { tokenId: 'qaP1', itemId: out.a_cantil, srcId: pipe1.id });
  check('e1_shut', ok(out.e_shut) && M.hydrantLeak(E[pipe1.id]) === null && !out.e_fillShut.ok);
  out.e_plOpen = await PLr('fw.hydrant', { id: pipe1.id, op: 'open', tokenId: 'qaP1' });
  out.e_plRepair = await PLr('fw.hydrant', { id: pipe1.id, op: 'repair', tokenId: 'qaP1' });
  check('e2_player_cannot', !out.e_plOpen.ok && !out.e_plRepair.ok);
  await GMr('fw.hydrant', { id: pipe1.id, op: 'unshut' });
  out.e_fill = await PLr('fw.fill', { tokenId: 'qaP1', itemId: out.a_cantil, srcId: pipe1.id });
  await sleep(1800);
  check('e3_fill_from_pipe', ok(out.e_fill));
  out.e_repair = await GMr('fw.hydrant', { id: pipe1.id, op: 'repair' });
  await sleep(1500);
  E = await snap();
  const fresh = Object.values(E).find(e => e.primitive === 'pack:fire-hydrant' && flat(e.position, P.H1) <= 0.01);
  check('e4_repaired', ok(out.e_repair) && !E[pipe1.id] && !!fresh && Math.abs(fresh.rotation[1] - 0.7) < 1e-3 && M.hydrantLeak(fresh) === null && !floodOf(E, pipe1.id));
  out.e_dryGone = await GMr('fw.hydrant', { id: pipe1.id, op: 'dry' });
  check('e5_dry_after_repair', ok(out.e_dryGone));
} else for (const k of ['e1_shut', 'e2_player_cannot', 'e3_fill_from_pipe', 'e4_repaired', 'e5_dry_after_repair']) check(k, false);
if (pipe2) {
  await GMr('fw.hydrant', { id: pipe2.id, op: 'shut' });
  out.e_leakFix = await GMr('leak.fix', { id: pipe2.id });
  await sleep(400);
  E = await snap();
  check('e6_leak_fix', ok(out.e_leakFix) && !E[pipe2.id] && Object.values(E).some(e => e.primitive === 'pack:fire-hydrant' && flat(e.position, P.H2) <= 0.01));
} else check('e6_leak_fix', false);
if (pipe3) {
  await move('qaP3', [81.2, 0, 0]);
  out.e_attachPipe = await (async () => { await GMr('fw.token', { tokenIds: ['qaHose'], nozzle: null }); await move('qaHose', [80, 0, 7.6]); await PLr('fw.hose', { tokenId: 'qaHose', op: 'take', srcId: 'qaTruck' }); await move('qaHose', [81, 0, 1.2]); return PLr('fw.hose', { tokenId: 'qaHose', op: 'attach', hydrantId: pipe3.id }); })();
  check('e7_attach_pipe_refused', !out.e_attachPipe.ok);
} else check('e7_attach_pipe_refused', false);

// ---------------- F) hidrante quebrado (destruição): vaza no lugar e não se leva
out.f_dmg = await GMr('interact', { entityId: 'qaH5', action: 'damage', value: 200 });
await sleep(1500);
E = await snap();
check('f0_broken', E.qaH5.wreck?.s === 'broken' && M.hydrantLeak(E.qaH5) === 'broken' && !!floodOf(E, 'qaH5'));
out.f_carry = await PLr('actions.carry', { carrierId: 'qaP5', targetId: 'qaH5' });
out.f_pick = await PLr('actions.pickUp', { tokenId: 'qaP5', propId: 'qaH5' });
out.f_stow = await PLr('inv.pickStow', { tokenId: 'qaP5', propId: 'qaH5', meta: { name: 'Hidrante', weight: 1 } });
await sleep(400);
E = await snap();
check('f1_broken_stays', !out.f_carry.ok && !out.f_pick.ok && !out.f_stow.ok && !!E.qaH5 && !E.qaP5.carry && !E.qaP5.held);

// ---------------- G) jogadora conserta o cano: só perto e com ferramenta (mods/leaks.js); volta um hidrante inteiro e seco
const PG = [200, 0, 0];
await G.req('entity.create', { sceneId: sid, entities: [hyd('qaH6', 200), tok('qaP6', 201.2, 0), { ...tok('qaP7', 200, 1.2), held: { item: { name: 'Chave inglesa' } } }] });
await sleep(300);
out.g_carry = await PLr('actions.carry', { carrierId: 'qaP6', targetId: 'qaH6' });
await sleep(1200);
E = await snap();
const pipeG = pipesAt(E, PG)[0];
check('g0_pipe', ok(out.g_carry) && !!pipeG);
if (pipeG) {
  out.g_noTool = await PLr('leak.repair', { id: pipeG.id, tokenId: 'qaP6', skipped: true });
  out.g_far = await PLr('leak.repair', { id: pipeG.id, tokenId: 'qaP5', skipped: true });
  check('g1_refused', !out.g_noTool.ok && /ferramenta/i.test(out.g_noTool.error || '') && !out.g_far.ok && /perto/i.test(out.g_far.error || ''));
  out.g_noRoll = await PLr('leak.repair', { id: pipeG.id, tokenId: 'qaP7' });
  check('g1b_needs_roll', !out.g_noRoll.ok && /teste/i.test(out.g_noRoll.error || ''));
  const roll = await PL.req('chat', { message: { type: 'roll', roll: { id: 'qaRep', total: 20, rules: { action: 'repair', key: 'repair', dc: 12, ok: true, tokenId: 'qaP7' } } } });
  out.g_fix = await PLr('leak.repair', { id: pipeG.id, tokenId: 'qaP7', rollId: roll.data?.id });
  await sleep(1200);
  E = await snap();
  const back = Object.values(E).filter(e => e.primitive === 'pack:fire-hydrant' && e.id !== 'qaH6' && flat(e.position, PG) <= 0.01);
  check('g2_player_fixed', ok(out.g_fix) && !pipesAt(E, PG).length && back.length === 1 && !M.hydrantLeak(back[0]) && !floodOf(E, pipeG.id));
}

G.close(); PL.close();
const failed = Object.keys(checks).filter(k => !checks[k]);
for (const k of Object.keys(out)) if (out[k] && typeof out[k] === 'object') out[k] = out[k].ok ? (out[k].data ?? true) : 'ERRO: ' + out[k].error;
console.log(JSON.stringify({ pass: !failed.length, failed, passed: Object.keys(checks).length - failed.length, total: Object.keys(checks).length, out }, null, 1));
process.exit(failed.length ? 1 : 0);
