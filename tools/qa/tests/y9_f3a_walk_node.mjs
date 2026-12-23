// V9 F3A (3.1, A2): o garçom (mods/npcWalkers.js de verdade, com tela de mentira) nunca salta, nunca atravessa e a passada segue os metros. node tests/y9_f3a_walk_node.mjs
import { registerHooks } from 'node:module'; import assert from 'node:assert/strict';
const STUB = { 'tokenView.js': 'export const registerTokenAddon = a => { globalThis.__addon = a; };', 'handProps.js': 'export const SVC_HELD = {};' };
registerHooks({ load(url, ctx, next) { const k = /npcWalkers|\/shared\//.test(url) ? null : Object.keys(STUB).find(f => url.split('?')[0].endsWith('/' + f)); return k ? { format: 'module', shortCircuit: true, source: STUB[k] } : next(url, ctx); } });
const { imp } = await import('./y9_f3a_lib.mjs'), { rectSegments, sweepCircle } = await imp('shared/geometry.js'), { install } = await imp('mods/npcWalkers.js'), { along } = await imp('shared/npcRoute.js');
const box = (id, cx, cz, w, d) => rectSegments(cx, cz, w / 2, d / 2, 0, { id, bottom: 0, top: 1, move: true });
const V = (x = 0, y = 0, z = 0) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; } });
let T = 1e9, clock = 0; const on = {}, DT = 1 / 60;
const world = { segs: [...box('mesa', 6, 0, 1.6, 1), ...box('sofa', 3, 0, 1, 2)] }, ents = { mesa: { id: 'mesa', kind: 'prop', primitive: 'pack:restaurant-table', position: [6, 0, 0] } };
const view = { e: { id: 'g1', kind: 'token', npc: { role: 'waiter' }, collider: { radius: 0.25, height: 1.7 } }, targetPos: V(), root: { position: V(), rotation: V() }, model: {} };
const app = { socket: { serverNow: () => T }, store: { scene: { entities: ents } }, social: { animFor: () => null }, scenes: { on: (k, f) => { on[k] = f; }, tokens: () => [view], isDead: () => false }, physics: { near: (x, z, r, out = []) => { out.length = 0; out.push(...world.segs); return out; } } };
install(app); const cam = { position: V(0, 5, 5) };
let last = [0, 0], maxV = 0, walked = 0, clip0 = 0, dentro = 0, far = 0;
const frame = () => { T += DT * 1000; clock += DT; view.root.position.set(0, 0, 0); const h0 = view._walk?.h; globalThis.__addon.tick(view, DT, clock, cam); const p = [view.root.position.x, view.root.position.z], d = Math.hypot(p[0] - last[0], p[1] - last[1]); maxV = Math.max(maxV, d / DT); walked += d; last = p; far = Math.max(far, Math.hypot(...p)); for (const s of world.segs) { const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], k = Math.min(1, Math.max(0, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dz) / (dx * dx + dz * dz))); if (Math.hypot(s.a[0] + dx * k - p[0], s.a[1] + dz * k - p[1]) < 0.18) dentro++; } return d; };
const run = s => { for (let i = 0; i < s * 60; i++) frame(); }, until = (f, s = 90) => { for (let i = 0; i < s * 60; i++) { frame(); if (f()) return true; } return false; };
const LIM = 1.1 * 1.3 + 0.9, ok = m => { assert(maxV <= LIM, `${m}: andou a ${maxV.toFixed(1)} m/s num quadro`); assert.equal(dentro, 0, m); console.log('ok', m, `máx. ${maxV.toFixed(2)} m/s`); maxV = 0; }; // 0,9 = balanço lateral girando nas viradas (até 1,5 cm por quadro); salto daria dezenas de m/s
const w = () => view._walk, atTable = () => w().r && w().s > w().r.R.len - 0.02, atBar = () => w().r && w().s === 0;
run(60); assert(far > 4, 'não andou'); ok('dois ciclos livres');
// a passada segue os metros: 1,35 m por ciclo do clipe (16 quadros a 13 q/s)
assert(until(() => w().walking && w().s > 1)); { const m0 = w().m, c0 = view._walkOut.t; run(1); assert(Math.abs((view._walkOut.t - c0) / (16 / 13) - (w().m - m0) / 1.35) < 1e-6); assert(w().m > m0 + 0.9); }
// caixa posta no caminho com ele NA MESA: volta só até a caixa e espera; quando ela sai, volta andando
assert(until(atTable)); const half = w().r.R.len / 2, mid = along(w().r.R, half); world.segs.push(...box('caixa', mid.x, mid.z, 0.8, 0.8)); let min = 99; until(() => { min = Math.min(min, w().s); return false; }, 45); assert(min > half + 0.4 && min < half + 1.2, `não parou na caixa: ${min} (meio ${half})`); ok('caixa com ele na mesa');
world.segs = world.segs.filter(s => s.id !== 'caixa'); assert(until(atBar)); ok('caixa retirada');
// caixa com ele no balcão: escolhe outro caminho; com ele na ida: para antes
assert(until(() => w().walking && w().s > 0.8 && !w().back)); const p2 = w().r.R.pts.at(-1); world.segs.push(...box('cx2', p2[0], p2[1], 0.7, 0.7)); run(40); ok('caixa na ida'); world.segs = world.segs.filter(s => s.id !== 'cx2'); until(atBar);
// reação começa na mesa e termina no balcão: recomeça do balcão, andando. (o salto do começo é do mods/npcReact.js, que assume o corpo)
until(atTable); view.e.react = { k: 'flee' }; run(1); maxV = 0; dentro = 0; view.e.react = null; last = [0, 0]; run(30); ok('depois da reação');
// mesa empurrada: não some do lugar, só troca de rota no balcão
until(() => w().s > 2); ents.mesa.position = [6, 0, 2]; world.segs = [...box('mesa', 6, 2, 1.6, 1), ...box('sofa', 3, 0, 1, 2)]; on['entity.changed'](ents.mesa, { position: 1 }); run(60); ok('mesa empurrada'); assert(Math.abs(w().r.R.pts.at(-1)[1] - 2) < 1.2, 'rota nova');
// balcão a 0,1 m das costas: na volta ele chega ao começo e troca de rota quando a mesa muda
world.segs = [...box('mesa', 6, 0, 1.6, 1), ...box('balcao', -0.4, 0, 0.6, 2.4)]; ents.mesa.position = [6, 0, 0]; view._walk = null; last = [0, 0]; run(2); maxV = 0; dentro = 0;
assert(until(atTable)); assert(until(atBar), 'não voltou ao balcão: ' + w().s + ' lo ' + w().lo);
console.log('OK');
