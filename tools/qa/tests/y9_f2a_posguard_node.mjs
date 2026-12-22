// V9 (2.1a/2.1f/2.1h) — server/mods/posGuard.js e shared/mapEdge.js em Node (sem navegador, sem servidor): borda do mapa para tokens
// de jogador, token JÁ fora da borda (nunca preso nem teleportado: só volta ou desliza), mestre/veículo/montaria/servidor livres e
// recusa do teleporte de postura através de parede. Uso (em tools/qa): node tests/y9_f2a_posguard_node.mjs
import { register } from '../../../server/mods/posGuard.js';
import { boundsRect, walkRect, inRect, clampToRect } from '../../../public/js/shared/mapEdge.js';

const checks = [];
const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); if (!ok) console.log('FAIL', n, JSON.stringify(d)); };
const near = (p, q, e = 1e-6) => Array.isArray(p) && p.every((v, i) => Math.abs(v - q[i]) < e);

const calls = [];
const handlers = {};
for (const n of ['token.move', 'drag', 'entity.update']) handlers[n] = (client, room, msg) => { calls.push({ n, msg: JSON.parse(JSON.stringify(msg)) }); return { ok: true }; };
const GM = { user: { role: 'gm' } }, PL = { user: { role: 'player' } };
register({ handlers, isGM: c => c.user?.role === 'gm' });

const mk = (extra = {}, ents = {}) => ({ state: { scenes: { s1: { physics: {}, bounds: { minX: -15, minZ: -15, size: 30 }, entities: { t: { id: 't', kind: 'token', position: [0, 0, 0] }, ...ents }, ...extra } } } });
const mv = (client, room, id, pos, via = 'token.move') => { calls.length = 0; const msg = { sceneId: 's1', id, position: pos }; handlers[via](client, room, msg); return calls[0].msg.position; };
const upd = (client, room, id, changes) => { calls.length = 0; handlers['entity.update'](client, room, { sceneId: 's1', id, changes }); return calls[0].msg.changes; };

// ---- retângulo
const sc0 = { bounds: { minX: -15, minZ: -15, size: 30 } };
ck('E0 inRect dentro/fora', inRect(boundsRect(sc0), 0, 0) && !inRect(boundsRect(sc0), 14.9, 0) && inRect(boundsRect(sc0), 14.7, 0), {});
ck('E0b terreno e imagem de fundo ampliam o retângulo', (() => { const r = walkRect({ ...sc0, background: { image: 'x', width: 100, height: 20, offsetX: 60, offsetZ: 0 } }, [{ size: 40, center: [0, 40] }]); return r.x1 >= 110 && r.z1 >= 60 && r.x0 === -20; })(), {});

// ---- jogador dentro da borda
let room = mk();
ck('N1 token.move para fora é limitado à borda', near(mv(PL, room, 't', [40, 0, 3]), [14.75, 0, 3]), mv(PL, room, 't', [40, 0, 3]));
ck('N1b drag para fora é limitado', near(mv(PL, room, 't', [-40, 0, -40], 'drag'), [-14.75, 0, -14.75]), {});
ck('N1c entity.update com position para fora é limitado', near(upd(PL, room, 't', { position: [0, 0, 99] }).position, [0, 0, 14.75]), {});
ck('N1d entity.update em lote (updates[]) também', (() => { calls.length = 0; const m = { sceneId: 's1', updates: [{ id: 't', changes: { position: [99, 0, 0] } }] }; handlers['entity.update'](PL, room, m); return near(calls[0].msg.updates[0].changes.position, [14.75, 0, 0]); })(), {});
ck('N2 dentro da borda: nada muda', near(mv(PL, room, 't', [10, 0, -10]), [10, 0, -10]), {});

// ---- token JÁ fora da borda (cena antiga / colocado pelo mestre)
room = mk({}, { o: { id: 'o', kind: 'token', position: [40, 0, 0] } });
ck('O1 fora: se afastar mais NÃO vale (fica onde estava no eixo), mas não é teleportado para a borda', near(mv(PL, room, 'o', [50, 0, 0]), [40, 0, 0]), mv(PL, room, 'o', [50, 0, 0]));
ck('O2 fora: voltar para dentro vale', near(mv(PL, room, 'o', [30, 0, 0]), [30, 0, 0]), {});
ck('O3 fora: ir até dentro da borda vale', near(mv(PL, room, 'o', [10, 0, 0]), [10, 0, 0]), {});
ck('O4 fora: deslizar ao longo da borda (eixo z) vale', near(mv(PL, room, 'o', [40, 0, 7]), [40, 0, 7]), {});
ck('O5 fora: afastar em x e mover em z → só o z passa', near(mv(PL, room, 'o', [45, 0, 7]), [40, 0, 7]), mv(PL, room, 'o', [45, 0, 7]));
ck('O6 fora: nunca vira posição "presa" (pedido == posição atual passa)', near(mv(PL, room, 'o', [40, 0, 0]), [40, 0, 0]), {});
ck('O7 fora via entity.update e drag igual', near(upd(PL, room, 'o', { position: [60, 0, 0] }).position, [40, 0, 0]) && near(mv(PL, room, 'o', [35, 0, 0], 'drag'), [35, 0, 0]), {});
// cliente: clampToRect puro
{ const r = boundsRect(sc0); ck('O8 clampToRect: fora segue as mesmas regras', near(clampToRect(r, [40, 0, 0], [50, 0, 5]), [40, 0, 5]) && near(clampToRect(r, [40, 0, 0], [20, 0, 0]), [20, 0, 0]), {}); }

// ---- mestre, veículo, montaria, assento, escalada, cena sem colisão: livres
room = mk({}, { v: { id: 'v', kind: 'token', position: [0, 0, 0], vehicleId: 'car' }, m: { id: 'm', kind: 'token', position: [0, 0, 0], mountId: 'horse' }, c: { id: 'c', kind: 'token', position: [0, 0, 0], climbing: { id: 'w' } }, q: { id: 'q', kind: 'token', position: [0, 0, 0], seat: 1 } });
ck('L1 mestre é livre', near(mv(GM, room, 't', [99, 0, 99]), [99, 0, 99]) && near(mv(GM, room, 't', [99, 0, 99], 'drag'), [99, 0, 99]) && near(upd(GM, room, 't', { position: [99, 0, 99] }).position, [99, 0, 99]), {});
ck('L2 veículo/montaria/escalada/assento do jogador: o controle próprio decide', ['v', 'm', 'c', 'q'].every(id => near(mv(PL, room, id, [99, 0, 99]), [99, 0, 99])), {});
ck('L3 mudança que traz vehicleId/mountId é livre', near(upd(PL, room, 't', { vehicleId: 'car', position: [99, 0, 99] }).position, [99, 0, 99]) && near(upd(PL, room, 't', { mountId: 'h', position: [99, 0, 99] }).position, [99, 0, 99]), {});
room = mk({ physics: { tokenCollision: false } });
ck('L4 cena com "tokens colidem" desligado: sem borda', near(mv(PL, room, 't', [99, 0, 99]), [99, 0, 99]), {});
room = mk({ background: { image: 'x', width: 200, height: 200, offsetX: 0, offsetZ: 0 } });
ck('L5 imagem de fundo grande amplia a área andável', near(mv(PL, room, 't', [90, 0, 0]), [90, 0, 0]) && near(mv(PL, room, 't', [120, 0, 0]), [99.75, 0, 0]), mv(PL, room, 't', [120, 0, 0]));
// movimento do PRÓPRIO servidor: não usa estes handlers — o módulo só embrulha os 3 de cliente e nada mais
ck('S1 o módulo só embrulha token.move/drag/entity.update (applyEntityChanges do servidor — NPC, trânsito, montaria, veículo, mods — fica de fora)', Object.keys(handlers).length === 3, Object.keys(handlers));

// ---- teleporte de postura através de parede
room = mk({}, { w: { id: 'w', kind: 'wall', a: [-5, 1], b: [5, 1], height: 3, thickness: 0.2 }, d: { id: 'd', kind: 'door', a: [8, 1], b: [9, 1], state: 'closed', height: 2.2 } });
room.state.scenes.s1.entities.t.position = [0, 0, 0];
ck('P1 encostar (social) através de parede: fica onde estava', near(upd(PL, room, 't', { social: { k: 'lean' }, position: [0, 0, 2] }).position, [0, 0, 0]), {});
ck('P2 levantar/sentar (furniture) através de parede: fica onde estava', near(upd(PL, room, 't', { furniture: null, position: [0, 0, 2] }).position, [0, 0, 0]), {});
ck('P3 mesmo lado da parede: vale', near(upd(PL, room, 't', { social: { k: 'lean' }, position: [0, 0, 0.6] }).position, [0, 0, 0.6]), {});
ck('P4 porta fechada no meio: bloqueia; aberta: passa', (() => { room.state.scenes.s1.entities.t.position = [8.5, 0, 0]; const a = upd(PL, room, 't', { furniture: null, position: [8.5, 0, 2] }).position; room.state.scenes.s1.entities.d.state = 'open'; const b = upd(PL, room, 't', { furniture: null, position: [8.5, 0, 2] }).position; return near(a, [8.5, 0, 0]) && near(b, [8.5, 0, 2]); })(), {});
ck('P5 andar comum (sem social/furniture) NÃO é conferido contra parede (P2P só manda amostras)', (() => { room.state.scenes.s1.entities.t.position = [0, 0, 0]; return near(mv(PL, room, 't', [0, 0, 2]), [0, 0, 2]); })(), {});
ck('P6 mestre não é conferido', near(upd(GM, room, 't', { social: { k: 'lean' }, position: [0, 0, 2] }).position, [0, 0, 2]), {});

const bad = checks.filter(c => !c.ok);
console.log(JSON.stringify({ total: checks.length, falhas: bad.length }, null, 1));
console.log(bad.length ? 'FAIL' : 'PASS');
process.exit(bad.length ? 1 : 0);
