// V9 (F3P-1 e F3P-6c) — servidor: empurrar móvel de verdade (`lift.push` / `lift.undoPush`) e CD conferida no levantar (Node puro).
// Uso: node tests/y9_f3p_push_node.mjs [porta=3501]. Falha hoje ("Mensagem desconhecida: lift.push"; a CD não é conferida).
// Os móveis são a primitiva 'box' (caixa unitária): a escala É o tamanho em metros. Cada caso usa a sua raia (x = 6·n) e o seu token.
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const WebSocket = createRequire(path.join(ROOT, 'package.json'))('ws');
const { walkRect } = await import(pathToFileURL(path.join(ROOT, 'public/js/shared/mapEdge.js')).href);
const PORT = +(process.argv[2] || 3501), BASE = `http://localhost:${PORT}`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function connect(roomId, { gm = false, name = 'Mestre QA', log = null } = {}) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const pending = new Map(); let rid = 0, welcome = null;
  ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } log?.push(m); if (m.t === 'welcome') welcome = m; if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p(m); } });
  await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', ...(gm ? { asGM: true, gmPassword: 'gm123' } : {}) }));
  for (let i = 0; !welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
  const req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 10000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
  return { ws, welcome, req, close: () => ws.close() };
}
const r = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F3P push', gmPassword: 'gm123', system: 'dnd5e' }) });
const { id: roomId } = await r.json();
const gmLog = [];
const G = await connect(roomId, { gm: true, log: gmLog });
const PL = await connect(roomId, { name: 'Jogadora' });
const sid = G.welcome.state.activeSceneId, pid = PL.welcome.user.id;
const Q = id => 'qa_' + id; // o servidor só aceita id com 3+ caracteres
const snapScene = async () => { const c = await connect(roomId, { gm: true, name: 'Leitor' }); const sc = c.welcome.state.scenes[sid]; c.close(); return sc; };
const snap = async () => Object.fromEntries(Object.entries((await snapScene()).entities).map(([k, v]) => [k.replace(/^qa_/, ''), v]));
const actor = (await G.req('actor.create', { actor: { name: 'Forte', systemId: 'dnd5e', type: 'personagem', ownerIds: [pid], data: {}, visibility: 'all' } })).data?.id;
await G.req('room.settings', { changes: { 'autoSheets.tokens': false } });

const box = (id, pos, size, extra = {}) => ({ kind: 'prop', id: Q(id), name: 'Caixote', primitive: 'box', position: pos, scale: size, collider: 'box', ...extra });
const tok = (id, pos, extra = {}) => ({ kind: 'token', id: Q(id), name: id, position: pos, ownerIds: [pid], ...extra });
const wall = (id, x, extra = {}) => ({ kind: 'wall', id: Q(id), name: 'Parede', a: [x - 2, -2], b: [x + 2, -2], height: 3, thickness: 0.2, ...extra });
const door = (id, x, state) => ({ kind: 'door', id: Q(id), name: 'Porta', a: [x - 0.5, -2], b: [x + 0.5, -2], height: 2.2, thickness: 0.1, state });
const C = 0.6, X = n => n * 6 - 36;
const scene0 = await snapScene();
const walk = walkRect(scene0, Object.values(scene0.entities).filter(e => e.kind === 'terrain'));
const zEdge = walk.z1;
const ents = [
  // A: caminho livre · B: parede · C: vão com porta aberta · D: porta fechada · E: móvel largo no vão · F: armário alto no vão
  box('A', [X(0), 0, -1], [C, C, C]), tok('tA', [X(0), 0, 0]),
  box('B', [X(1), 0, -1], [C, C, C]), tok('tB', [X(1), 0, 0]), wall('wB', X(1)),
  box('Cb', [X(2), 0, -1], [C, C, C]), tok('tC', [X(2), 0, 0]), wall('wC', X(2)), door('dC', X(2), 'open'),
  box('D', [X(3), 0, -1], [C, C, C]), tok('tD', [X(3), 0, 0]), wall('wD', X(3)), door('dD', X(3), 'closed'),
  box('E', [X(4), 0, -1], [1.2, C, C]), tok('tE', [X(4), 0, 0]), wall('wE', X(4)), door('dE', X(4), 'open'),
  box('F', [X(5), 0, -1], [C, 2.6, C], { name: 'Armário' }), tok('tF', [X(5), 0, 0]), wall('wF', X(5)), door('dF', X(5), 'open'),
  // recusas: outro móvel, token, borda do mapa, degrau no chão, longe, morto, preso, sentado, alguém em cima
  box('G', [X(6), 0, -1], [C, C, C]), tok('tG', [X(6), 0, 0]), box('G2', [X(6), 0, -1.65], [C, C, C]),
  box('H', [X(7), 0, -1], [C, C, C]), tok('tH', [X(7), 0, 0]), tok('tH2', [X(7), 0, -1.5]),
  box('I', [X(8), 0, zEdge - 0.65], [C, C, C]), tok('tI', [X(8), 0, zEdge - 1.65]),
  box('J', [X(9), 0, -1], [C, C, C]), tok('tJ', [X(9), 0, 0]),
  box('K', [X(10), 0, -1], [C, C, C]), tok('tK', [X(10), 0, 2]),
  box('L', [X(11), 0, -1], [C, C, C]), tok('tL', [X(11), 0, 0], { pose: 'dead' }),
  box('M', [X(12), 0, -1], [C, C, C], { pushable: false }), tok('tM', [X(12), 0, 0]),
  box('N', [X(0), 0, 9], [C, C, C]), tok('tN', [X(0), 0, 10]), tok('tN2', [X(0), 0, 9], { furniture: { id: Q('N'), type: 'seat' } }),
  box('O', [X(1), 0, 9], [C, C, C]), tok('tO', [X(1), 0, 10]), tok('tO2', [X(1), C, 9]),
  // P: mesa com 2 coisas em cima, um baú com inventário e uma luz companheira
  box('P', [X(2), 0, 9], [1.6, 0.8, 0.9], { name: 'Mesa' }), tok('tP', [X(2), 0, 10.4]),
  box('P1', [X(2) - 0.5, 0.8, 9], [0.2, 0.2, 0.2], { name: 'Copo' }),
  box('P2', [X(2) + 0.5, 0.8, 8.8], [0.2, 0.3, 0.2], { name: 'Vaso' }),
  box('P3', [X(2), 0.8, 9.15], [0.3, 0.25, 0.25], { name: 'Baú pequeno', inventory: { slots: 4, items: [{ id: 'itQa1', name: 'Moeda QA', qty: 7, kind: 'generic' }] } }),
  { kind: 'light', id: Q('Pl'), name: 'Luz', position: [X(2), 1.2, 9], companionOf: Q('P'), companionOffset: [0, 1.2, 0] },
  // R/S: CD conferida e teste não gasto quando o empurrão é recusado; jogadora com ficha
  box('R', [X(3), 0, 9], [C, C, C]), tok('tR', [X(3), 0, 10], { actorId: actor }),
  box('R2', [X(4), 0, 9], [C, C, C]), box('R2b', [X(4), 0, 8.35], [C, C, C]), tok('tR2', [X(4), 0, 10], { actorId: actor }),
  box('S', [X(5), 0, 9], [C, C, C]), tok('tS', [X(5), 0, 10], { actorId: actor }),
  box('U', [X(6), 0, 9], [C, C, C]), tok('tU', [X(6), 0, 10]),
  // V/W: token oculto no caminho (não denuncia para a jogadora; o mestre é avisado) · Y: copa de árvore por cima (só o tronco barra)
  box('V', [X(7), 0, 9], [C, C, C]), tok('tV', [X(7), 0, 10]), tok('tV2', [X(7), 0, 8.4], { hidden: true, ownerIds: [] }),
  box('W', [X(8), 0, 9], [C, C, C]), tok('tW', [X(8), 0, 10]), tok('tW2', [X(8), 0, 8.4], { hidden: true, ownerIds: [] }),
  { kind: 'prop', id: Q('Yt'), name: 'Árvore', primitive: 'tree', position: [X(10), 0, 6.2], collider: 'markers' }, box('Y', [X(10), 0, 9], [C, C, C]), tok('tY', [X(10), 0, 10]),
];
const made = await G.req('entity.create', { sceneId: sid, entities: ents });
await sleep(400);

const push = (tokenId, propId, extra = {}) => PL.req('lift.push', { sceneId: sid, tokenId: Q(tokenId), propId: Q(propId), skipped: true, ...extra });
const res = m => ({ ok: !!m.ok, data: m.data ?? null, error: m.error ?? null });
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
const out = {}, pass = {};

// ------------------------------------------------------------ anda / para
let mark = gmLog.length;
out.A = res(await push('tA', 'A'));
await sleep(250); let E = await snap();
out.A.pos = E.A?.position;
pass.a_free1m = out.A.ok && near(E.A.position[2], -2, 0.05) && near(E.A.position[0], X(0), 0.05) && near(out.A.data?.dist, 1, 0.05);
const after = gmLog.slice(mark);
const iFx = after.findIndex(m => m.t === 'fx' && m.fx?.type === 'prop.push'), iUp = after.findIndex(m => m.t === 'entity.updated');
out.A.order = { iFx, iUp, fx: after[iFx]?.fx };
pass.a_fxBeforeUpdate = iFx >= 0 && iUp > iFx && near(after[iFx].fx.to[2], -2, 0.05) && near(after[iFx].fx.from[2], -1) && after[iFx].fx.ids.includes(Q('A'));
out.B = res(await push('tB', 'B'));
await sleep(150); E = await snap();
const front = E.B.position[2] - C / 2; // face do caixote virada para a parede (face da parede em z = -1,9)
out.B.gap = +(front - (-1.9)).toFixed(3);
pass.b_wall = out.B.ok && out.B.gap >= -0.011 && out.B.gap <= 0.06 && out.B.data?.why === 'wall';
for (const [k, t, p] of [['C', 'tC', 'Cb'], ['D', 'tD', 'D'], ['E', 'tE', 'E'], ['F', 'tF', 'F']]) out[k] = res(await push(t, p));
pass.c_openDoor = out.C.ok && near(out.C.data?.dist, 1, 0.05);
pass.d_closedDoor = out.D.ok && out.D.data?.why === 'door' && out.D.data.dist < 0.7;
pass.e_wideStops = out.E.ok && out.E.data?.why === 'wall' && out.E.data.dist < 0.7;
pass.f_lintel = out.F.ok && out.F.data?.why === 'wall' && out.F.data.dist < 0.7;

// ------------------------------------------------------------ recusas com motivo
const refused = (k, re) => { const o = out[k]; return !o.ok && re.test(o.error || ''); };
out.G = res(await push('tG', 'G')); pass.g_prop = refused('G', /outro móvel/);
out.H = res(await push('tH', 'H')); pass.h_token = refused('H', /alguém no caminho/);
out.I = res(await push('tI', 'I')); pass.i_edge = refused('I', /Fim do mapa/);
out.J = res(await push('tJ', 'J', { y: 0.4 })); pass.j_uneven = refused('J', /desnivelado/);
out.K = res(await push('tK', 'K')); pass.k_far = refused('K', /perto/i);
out.L = res(await push('tL', 'L')); pass.l_dead = refused('L', /morto|condições/i);
out.M = res(await push('tM', 'M')); pass.m_pinned = refused('M', /preso/);
out.N = res(await push('tN', 'N')); pass.n_sitting = refused('N', /usando/);
out.O = res(await push('tO', 'O')); pass.o_onTop = refused('O', /em cima/);
await sleep(150); E = await snap();
pass.refusedDidNotMove = ['G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O'].every(k => near(E[k].position[2], k === 'I' ? zEdge - 0.65 : 'NO'.includes(k) ? 9 : -1, 0.001));

// ------------------------------------------------------------ itens em cima, baú e luz; desfazer
const P0 = await snap();
out.P = res(await push('tP', 'P'));
await sleep(250); E = await snap();
const ids = ['P', 'P1', 'P2', 'P3', 'Pl'];
const delta = (A, B, id) => [0, 1, 2].map(i => +(B[id].position[i] - A[id].position[i]).toFixed(3));
out.P.deltas = Object.fromEntries(ids.map(id => [id, delta(P0, E, id)]));
pass.p_together = out.P.ok && out.P.deltas.P[2] < -0.9 && ids.every(id => out.P.deltas[id].every((n, i) => near(n, out.P.deltas.P[i], 0.002)));
pass.p_inventory = JSON.stringify(E.P3.inventory) === JSON.stringify(P0.P3.inventory);
out.undoPlayer = res(await PL.req('lift.undoPush', { sceneId: sid, propId: Q('P') }));
pass.undo_gmOnly = !out.undoPlayer.ok && /mestre/i.test(out.undoPlayer.error || '');
out.undo = res(await G.req('lift.undoPush', { sceneId: sid, propId: Q('P') }));
await sleep(250); E = await snap();
pass.undo_back = out.undo.ok && ids.every(id => delta(P0, E, id).every(n => Math.abs(n) <= 0.01));
out.undo2 = res(await G.req('lift.undoPush', { sceneId: sid, propId: Q('P') }));
pass.undo_onlyOnce = !out.undo2.ok;
await G.req('entity.update', { sceneId: sid, id: Q('A'), changes: { position: [X(0), 0, -3] } });
out.undoMoved = res(await G.req('lift.undoPush', { sceneId: sid, propId: Q('A') }));
pass.undo_movedRefused = !out.undoMoved.ok && /mexido/.test(out.undoMoved.error || '');

// ------------------------------------------------------------ ficha: teste obrigatório, CD conferida, teste não gasto
out.noRoll = res(await PL.req('lift.push', { sceneId: sid, tokenId: Q('tR'), propId: Q('R') }));
pass.r_needsRoll = !out.noRoll.ok && /Teste|teste/.test(out.noRoll.error || '');
const roll = async (action, dc, tokenId) => (await PL.req('chat', { message: { type: 'roll', roll: { id: 'r' + Math.random(), total: 20, rules: { action, key: 'strength', dc, ok: true, tokenId } } } })).data?.id;
out.pushLowDc = res(await PL.req('lift.push', { sceneId: sid, tokenId: Q('tR'), propId: Q('R'), rollId: await roll('push', 1, Q('tR')) }));
pass.r_lowDcRefused = !out.pushLowDc.ok && /dificuldade/.test(out.pushLowDc.error || '');
const good = await roll('push', 10, Q('tR2')); // caixote 0,6 m: levantar 13 → empurrar 10
out.blockedKeepsRoll = res(await PL.req('lift.push', { sceneId: sid, tokenId: Q('tR2'), propId: Q('R2'), rollId: good }));
await G.req('entity.delete', { sceneId: sid, ids: [Q('R2b')] });
out.thenOk = res(await PL.req('lift.push', { sceneId: sid, tokenId: Q('tR2'), propId: Q('R2'), rollId: good }));
pass.r_rollNotSpent = !out.blockedKeepsRoll.ok && /outro móvel/.test(out.blockedKeepsRoll.error || '') && out.thenOk.ok;
// P6c: levantar com rolagem gravada com CD 1 num caixote de CD 13
out.liftLowDc = res(await PL.req('lift.try', { sceneId: sid, tokenId: Q('tS'), propId: Q('S'), rollId: await roll('lift', 1, Q('tS')) }));
pass.p6c_lowDcRefused = !out.liftLowDc.ok && /dificuldade/.test(out.liftLowDc.error || '');
await sleep(3200);
out.liftGoodDc = res(await PL.req('lift.try', { sceneId: sid, tokenId: Q('tS'), propId: Q('S'), rollId: await roll('lift', 13, Q('tS')) }));
pass.p6c_goodDcAccepted = out.liftGoodDc.ok;
out.u1 = res(await push('tU', 'U'));
await G.req('entity.update', { sceneId: sid, id: Q('tU'), changes: { position: [X(6), 0, 9] } }); // o caixote andou 1 m: chega junto de novo
out.u2 = res(await push('tU', 'U'));
pass.u_interval = out.u1.ok && !out.u2.ok && /Calma/.test(out.u2.error || '');
out.V = res(await push('tV', 'V')); pass.v_hiddenNotLeaked = out.V.ok && near(out.V.data?.dist, 1, 0.05);
out.W = res(await G.req('lift.push', { sceneId: sid, tokenId: Q('tW'), propId: Q('W') })); pass.w_gmStops = out.W.ok && out.W.data?.why === 'token' && out.W.data.dist < 0.3;
out.Y = res(await push('tY', 'Y')); pass.y_treeCanopy = out.Y.ok && near(out.Y.data?.dist, 1, 0.05);

console.log(JSON.stringify({ port: PORT, created: !!made.ok, walk, out, pass, PASS: Object.values(pass).every(Boolean) }, null, 1));
G.close(); PL.close();
setTimeout(() => process.exit(0), 300);
