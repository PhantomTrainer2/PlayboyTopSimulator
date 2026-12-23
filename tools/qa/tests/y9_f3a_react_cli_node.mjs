// V9 F3A (3.1, A1): mods/npcReact.js (cliente) de verdade, com tela de mentira: calcula o caminho pedido, desenha pelo relógio e solta. node tests/y9_f3a_react_cli_node.mjs
import { registerHooks } from 'node:module'; import assert from 'node:assert/strict';
const STUB = { 'ui/dom.js': 'export const h = (...a) => a; export const contextMenu = (x, y, it) => { globalThis.__menu = it; };', 'actions/util.js': 'export const synth = () => { globalThis.__gritos = (globalThis.__gritos || 0) + 1; };', 'core/util.js': 'export const logLimited = (...a) => { throw a.at(-1); };' };
registerHooks({ load(url, ctx, next) { const k = Object.keys(STUB).find(f => url.split('?')[0].endsWith('/' + f)); return k ? { format: 'module', shortCircuit: true, source: STUB[k] } : next(url, ctx); } });
const { imp } = await import('./y9_f3a_lib.mjs'), { rectSegments, sweepCircle } = await imp('shared/geometry.js'), { install } = await imp('mods/npcReact.js');
const V = (x = 0, y = 0, z = 0) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; }, copy(o) { this.set(o.x, o.y, o.z); } }), segs = rectSegments(-3, 0, 0.5, 2, 0, { id: 'mesa', bottom: 0, top: 1, move: true });
const mk = (id, x, z, more) => ({ e: { id, kind: 'token', position: [x, 0, z], collider: { radius: 0.25, height: 1.7 }, ...more }, displayPos: V(x, 0, z), targetPos: V(x, 0, z), root: { position: V(x, 0, z) } });
const views = { n: mk('n', 0, 0, { npc: { role: 'customer' } }), pj: mk('pj', 1, 0, { ownerIds: ['u1'] }), ali: mk('ali', 5, 5, { disposition: 'friendly' }), ini: mk('ini', 6, 5, { disposition: 'hostile' }) };
let T = 1e9; const ev = {}, sk = {}, sent = [];
const app = { store: { viewSceneId: 's', isGM: true, state: { settings: {}, users: { u1: { role: 'player' } } }, entity: id => views[id]?.e, updateEntity: (id, ch) => { sent.push(['update', id, ch]); return Promise.resolve(); } }, scenes: { on: (k, f) => { (ev[k] ||= []).push(f); }, view: id => views[id], surfaceHeightAt: x => (x < -9 ? -2 : 0) }, engine: { elapsed: 0 }, frameHooks: [], contextMenuProviders: [], settingsSections: [], toast() { }, physics: { near: (x, z, r, out = []) => { out.length = 0; out.push(...segs); return out; } }, socket: { serverNow: () => T, on: (k, f) => { sk[k] = f; }, request: (t, m) => { sent.push([t, m]); return Promise.resolve({ ok: true }); } } };
globalThis.addEventListener = () => { }; install(app);
const ask = (mode, threat, by = 'pj') => { sent.length = 0; sk['npc.react.ask']({ sceneId: 's', id: 'n', by, n: 1, k: 'flee', mode, threat, max: 12 }); assert.equal(sent.length, 1); return sent[0][1].pts; };
const clean = pts => pts.slice(1).every((p, i) => !sweepCircle(pts[i][0], pts[i][2], p[0], p[2], 0.23, segs, 0, 1.7).blocked);
// sentado: o tampo da própria cadeira (0,5 m) não é chão; sem isto a rota de fuga era cortada no 1º passo
app.scenes.surfaceHeightAt = (x, z, from) => (x < -9 ? -2 : Math.hypot(x, z) < 0.6 && from >= 0.5 ? 0.5 : 0);
const away = ask('away', [1, 0, 0]); assert(away.length >= 2 && clean(away)); assert(away.every(p => p[0] > -9.6), 'parou antes do buraco'); console.log('fuga', away);
views.pj.displayPos.set(-6, 0, 0); const to = ask('to', [-6, 0, 0]); assert(clean(to) && to.length > 2 && Math.hypot(to.at(-1)[0] + 6, to.at(-1)[2]) < 1.6); console.log('persegue', to);
const home = ask('home', [-5, 0, 3], 'pj'); assert(clean(home) && Math.hypot(home.at(-1)[0] + 5, home.at(-1)[2] - 3) < 0.5);
// parte de onde está desenhado quando isso é longe do lugar ("andar sem rumo", sem _walk); senão, de onde o servidor o pôs
{ const n = views.n; n.root.position.set(0, 0, 3); assert.deepEqual(ask('away', [1, 0, 0])[0], [0, 0, 3]); n.root.position.set(0, 0, 0); n.targetPos.set(0, 0, 1.1); assert.deepEqual(ask('away', [1, 0, 0])[0], [0, 0, 1.1]); n.targetPos.set(0, 0, 0); console.log('partida: desenhado longe e empurrado'); }
// desenho pelo relógio: velocidade certa, fim no último ponto, solta com react null
const e = views.n.e; e.react = { k: 'chase', n: 1, by: 'pj', pts: to, v: 4, t0: T }; for (const f of ev['entity.changed']) f(e, { react: e.react }); assert(app.npcReact.active('n')); let len = 0, max = 0, p = [0, 0]; for (let i = 1; i < to.length; i++) len += Math.hypot(to[i][0] - to[i - 1][0], to[i][2] - to[i - 1][2]);
for (let i = 0; i < (len / 4 + 0.3) * 60; i++) { T += 1000 / 60; for (const f of app.frameHooks) f(1 / 60); const q = views.n.displayPos; max = Math.max(max, Math.hypot(q.x - p[0], q.z - p[1]) * 60); p = [q.x, q.z]; } assert(max < 4.2, `velocidade ${max}`); assert(Math.hypot(p[0] - to.at(-1)[0], p[1] - to.at(-1)[2]) < 0.01); assert(globalThis.__gritos >= 1); assert.deepEqual(e.position.map(Math.round), to.at(-1).map(Math.round));
e.react = null; for (const f of ev['entity.changed']) f(e, { react: null }); assert(!app.npcReact.active('n')); app.frameHooks[0](1 / 60);
// quem provoca pedido, e o menu do mestre
sent.length = 0; await app.npcReact.provoke('n', 'pj', 'slap'); await app.npcReact.provoke('ali', 'pj', 'slap'); await app.npcReact.provoke('ini', 'pj', 'slap'); assert.deepEqual(sent.map(s => s[1].id), ['n', 'ali']);
const menu = app.contextMenuProviders[0]; assert(menu({ entity: views.ini.e })?.length && menu({ entity: views.n.e })?.length && !menu({ entity: views.pj.e })); menu({ entity: views.ini.e })[0].action(); await new Promise(r => setTimeout(r, 5)); assert.equal(globalThis.__menu.length, 6); globalThis.__menu[4].action(); assert.deepEqual(sent.at(-1), ['update', 'ini', { npcReact: 'counter' }]);
app.settingsSections[0].render({ append() { } }); console.log('OK');
