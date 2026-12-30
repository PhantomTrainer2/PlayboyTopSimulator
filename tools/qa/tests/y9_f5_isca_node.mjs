// V9 (F5-P7) — isca de pesca (Node puro). Uso: node tests/y9_f5_isca_node.mjs [porta]  (porta: servidor com o código novo)
//   A) sem isca, rollFish devolve o MESMO peixe e chama rnd() o mesmo nº de vezes que o do último commit (todas as águas);
//   B) com isca: raridade média sobe e lixo cai, em 5.000 sorteios por tipo de água;
//   C) servidor: 1 isca gasta por mordida (a melhor primeiro), resposta { bait: { name, left } }; sem isca não há `bait`;
//      erro (sem água) não gasta; vale para token com ficha (mochila = ficha).
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const load = rel => import(pathToFileURL(path.join(ROOT, rel)).href);
const PORT = +(process.argv[2] || 0);
const checks = {}, info = {};
const ck = (n, ok, d) => { checks[n] = !!ok; if (!ok && d !== undefined) info[n] = d; };

const F = await load('public/js/water/fishData.js');
const O = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(execFileSync('git', ['show', 'HEAD:public/js/water/fishData.js'], { cwd: ROOT, encoding: 'utf8' })));
const seeded = seed => { let a = seed >>> 0; const f = () => { f.n++; a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.n = 0; return f; };
const WATERS = ['river', 'lake', 'sea', 'pool', 'swamp'];

const diff = [];
for (const kind of WATERS) for (const env of [{ hour: 12, rain: 0, depth: 2 }, { hour: 23, rain: 0.8, depth: 5 }, { hour: 6, rain: 0, depth: 0.8 }]) {
  const a = seeded(99), b = seeded(99), c = seeded(99);
  for (let i = 0; i < 1000; i++) {
    const x = JSON.stringify(O.rollFish(kind, a, env)), y = JSON.stringify(F.rollFish(kind, b, env)), z = JSON.stringify(F.rollFish(kind, c, { ...env, bait: 0 }));
    if (x !== y || x !== z || a.n !== b.n || a.n !== c.n) { diff.push({ kind, env, i, x, y }); break; }
  }
}
ck('semIscaIgual', !diff.length, diff.slice(0, 3));

const RANK = { comum: 1, incomum: 2, raro: 3, epico: 4, lendario: 5 };
info.media = {};
const piora = [];
for (const kind of WATERS) {
  const m = {};
  for (const bait of [0, 1, 2]) {
    const r = seeded(1234);
    let sum = 0, junk = 0;
    for (let i = 0; i < 5000; i++) { const f = F.rollFish(kind, r, { bait }); sum += RANK[f.rarity]; junk += f.junk ? 1 : 0; }
    m[bait] = { raridade: +(sum / 5000).toFixed(3), lixo: +(junk / 50).toFixed(1) };
  }
  info.media[kind] = m;
  const semLixo = kind === 'pool' || (m[1].lixo < m[0].lixo && m[2].lixo < m[0].lixo); // na piscina só há achados (100 %)
  if (!(m[1].raridade > m[0].raridade && m[2].raridade > m[1].raridade && semLixo)) piora.push(kind);
}
ck('iscaMelhora', !piora.length, piora);
ck('melhorIsca', F.bestBait([{ data: { tool: 'bait', bait: 1 }, qty: 3, name: 'a' }, { data: { tool: 'bait', bait: 2 }, qty: 1, name: 'b' }]).name === 'b' && F.bestBait([{ name: 'x' }]) === null);
const L = await load('public/js/items/library.js');
ck('naBiblioteca', ['f:worm', 'f:live'].every(id => L.entries().find(e => e.id === id && e.cat === 'Pesca' && e.item.data.tool === 'bait')));

if (PORT) {
  const WebSocket = createRequire(path.join(ROOT, 'package.json'))('ws');
  const M = await load('public/js/inventory/model.js');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const connect = async (roomId, name = 'Mestre QA') => {
    const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    const pending = new Map(); let rid = 0, welcome = null;
    ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m.t === 'welcome') welcome = m; if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p(m); } });
    await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
    ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', asGM: true, gmPassword: 'gm123' }));
    for (let i = 0; !welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
    const req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 10000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
    return { welcome, req, close: () => ws.close() };
  };
  const r = await fetch(`http://localhost:${PORT}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F5 isca', gmPassword: 'gm123', system: 'dnd5e' }) });
  const { id: roomId } = await r.json();
  const G = await connect(roomId);
  const sid = G.welcome.state.activeSceneId;
  const bag = async () => {
    const c = await connect(roomId, 'Leitor'); const st = c.welcome.state; c.close();
    const tok = st.scenes[sid].entities.f5pesca;
    const items = tok.inventory?.items;
    return items?.length ? items : (st.actors[tok.actorId]?.data?.inventario || []).filter(Boolean).map(x => M.fromSheet(x));
  };
  const qtds = async () => Object.fromEntries((await bag()).filter(x => x.data?.tool === 'bait').map(x => [x.name, x.qty]));
  const item = (b, qty) => { const { id, ...it } = b; return { ...it, qty }; };
  await G.req('entity.create', { sceneId: sid, entities: [
    { kind: 'water', id: 'f5lago', name: 'Lago', position: [0, 0.15, 9], size: [16, 12], waterKind: 'lake', depth: 1.8 },
    { kind: 'token', id: 'f5pesca', name: 'Pescador', position: [0, 0, 0] },
  ] });
  await sleep(500);
  for (const [b, q] of [[F.BAIT_ITEMS[0], 2], [F.BAIT_ITEMS[1], 1]]) await G.req('inv.add', { sceneId: sid, entityId: 'f5pesca', item: item(b, q) });
  await sleep(300);
  const seq = [{ inicio: await qtds() }];
  const erro = await G.req('water.fish.bite', { sceneId: sid, tokenId: 'f5pesca', waterId: 'naoexiste' });
  seq.push({ erro: erro.error, depois: await qtds() });
  for (let k = 0; k < 4; k++) {
    const m = await G.req('water.fish.bite', { sceneId: sid, tokenId: 'f5pesca', waterId: 'f5lago' });
    await sleep(200);
    seq.push({ ok: m.ok, bait: m.data?.bait ?? null, temCampo: 'bait' in (m.data || {}), depois: await qtds(), erro: m.error });
  }
  info.servidor = seq;
  const [ini, e, b1, b2, b3, b4] = seq;
  ck('servidorGasta1', ini.inicio['Isca viva'] === 1 && ini.inicio['Isca de minhoca'] === 2 && !erro.ok && e.depois['Isca viva'] === 1
    && b1.bait?.name === 'Isca viva' && b1.bait.left === 0 && b2.bait?.name === 'Isca de minhoca' && b2.bait.left === 1 && b3.bait?.left === 0
    && b4.ok && !b4.temCampo && !Object.keys(b4.depois).length, seq);
  G.close();
}

const pass = Object.values(checks).every(Boolean);
console.log(JSON.stringify({ pass, checks, info }, null, 1));
process.exit(pass ? 0 : 1);
