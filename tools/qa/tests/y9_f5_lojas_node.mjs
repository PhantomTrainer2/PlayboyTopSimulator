// V9 (F5-P7) — lojas por tema (Node puro, sem navegador; não usa a trava do run.mjs).
// Uso: node tests/y9_f5_lojas_node.mjs [porta]   (sem porta: só os dados; com porta, o servidor dela precisa ter o código novo)
//   A) todo id de places/shopStock.js existe; cada linha leva o item igual ao da biblioteca;
//   B) shopData igual ao do último commit para os tipos antigos (weapons/general medievais: linhas antigas intactas + `item`);
//   C) genShop: os 9 tipos geram nos 2 estilos; para os 5 antigos a planta é igual à do último commit (mesma semente);
//   D) servidor: o mestre compra CADA item de cada loja; a mochila recebe o `kind` e o `data` da biblioteca; isca cobrada por unidade;
//   E) servidor, como JOGADORA: fogueira apagada recusa (sem gastar ingrediente), acesa ao alcance vale no lugar dela, fogão sem
//      `state` cozinha, poção comprada cura. No servidor do último commit o caso da fogueira apagada tem que falhar.
import path from 'node:path';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const load = rel => import(pathToFileURL(path.join(ROOT, rel)).href);
const head = rel => execFileSync('git', ['show', 'HEAD:' + rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
const PORT = +(process.argv[2] || 0);
const checks = {}, info = {};
const ck = (n, ok, d) => { checks[n] = !!ok; if (!ok && d !== undefined) info[n] = d; };

const C = await load('public/js/build/catalog.js');
const S = await load('public/js/places/shopStock.js');
const L = await load('public/js/items/library.js');
const lib = new Map(L.entries().map(e => [e.id, e]));
const noQty = it => { const { qty, ...r } = it; return r; };

// ---------------------------------------------------------------- A) ids
try { S.checkStock(); ck('ids', true); } catch (e) { ck('ids', false, e.message); }
const bad = [];
let rows = 0;
for (const [kind, table] of Object.entries(S.STOCK)) for (const [theme, list] of Object.entries(table)) {
  if (!list) continue;
  const out = S.stockItems(kind, theme);
  if (out.length !== list.length) bad.push(`${kind}/${theme}: sumiu linha`);
  if (new Set(out.map(x => x.id)).size !== out.length) bad.push(`${kind}/${theme}: id repetido`);
  out.forEach((x, i) => { rows++; if (!Array.isArray(list[i])) return; if (!x.item || !same(noQty(x.item), noQty(lib.get(list[i][0]).item))) bad.push(`${kind}/${theme}/${x.id}`); });
}
info.rows = rows;
ck('itemIgualBiblioteca', !bad.length, bad);

// ---------------------------------------------------------------- B) shopData antigo × novo
const O = await import('data:text/javascript;charset=utf-8,' + encodeURIComponent(head('public/js/build/catalog.js')));
const diff = [];
for (const kind of [...Object.keys(O.SHOPS), 'restaurant', 'naoexiste']) for (const style of ['modern', 'medieval']) {
  for (const culture of kind === 'restaurant' ? [null, 'italian', 'japanese', 'medieval'] : [null]) {
    const a = O.shopData(kind, style, { culture }), b = C.shopData(kind, style, { culture });
    const refeito = style === 'medieval' && (kind === 'weapons' || kind === 'general' || kind === 'naoexiste');
    if (!refeito) { if (!same(a, b)) diff.push(`${kind}/${style}`); continue; }
    const strip = x => ({ id: x.id, name: x.name, icon: x.icon, price: x.price, cat: x.cat });
    if (!same(a.items.map(strip), b.items.slice(0, a.items.length).map(strip)) || a.name !== b.name || a.style !== b.style) diff.push(`${kind}/${style}: linhas antigas`);
    const semItem = b.items.filter(x => !x.item).map(x => x.id);
    if (semItem.some(id => id !== 'panela')) diff.push(`${kind}/${style} sem item: ${semItem}`);
  }
}
ck('antigoIgual', !diff.length, diff);
const names = d => d.items.map(x => x.name);
ck('japones', same(names(C.shopData('armor', 'medieval', { theme: 'japanese' })), ['Dō de couro', 'Dō de lamelas', 'Kabuto (elmo samurai)']));
ck('reserva', same(C.shopData('weapons', 'medieval', { theme: 'fantasy' }).items, C.shopData('weapons', 'medieval').items)
  && same(C.shopData('weapons', 'medieval', { theme: 'japanese' }).items, C.shopData('weapons', 'medieval').items)
  && same(C.shopData('weapons', 'modern', { theme: 'cyber' }).items, C.shopData('weapons', 'modern').items)
  && same(C.shopData('armor', 'modern', { theme: 'cyber' }).items, C.shopData('armor', 'modern').items)
  && same(C.shopData('clothes', 'medieval', { theme: 'japanese' }).items, C.shopData('clothes', 'medieval').items)
  && C.shopData('potions', 'modern', { theme: 'japanese' }).theme === 'japanese' && !('theme' in C.shopData('potions', 'modern')));
ck('tiposNovos', ['armor', 'potions', 'traps', 'fishing'].every(k => ['modern', 'medieval'].every(s => C.shopData(k, s).items.length >= 3 && C.shopData(k, s).name)));
// tema novo (Fase 7): basta preencher a chave
S.STOCK.weapons.cyber = [['x:dnd-adaga', 7, { name: 'Lâmina neon' }]];
ck('temaNovo', same(names(C.shopData('weapons', 'modern', { theme: 'cyber' })), ['Lâmina neon']));
S.STOCK.weapons.cyber = null;

// ---------------------------------------------------------------- C) genShop
mkdirSync(path.join(ROOT, 'tools/qa/out'), { recursive: true });
const tmp = mkdtempSync(path.join(ROOT, 'tools/qa/out', 'y9f5-')); // dentro do projeto: o pacote 'three' resolve
try {
  cpSync(path.join(ROOT, 'public/js'), tmp, { recursive: true });
  writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
  for (const f of ['build/establishments.js', 'build/catalog.js']) writeFileSync(path.join(tmp, f), head('public/js/' + f));
  const N = await load('public/js/build/establishments.js');
  const H = await import(pathToFileURL(path.join(tmp, 'build/establishments.js')).href);
  // tira ids aleatórios e o conteúdo da loja (que muda de propósito)
  const plain = ents => JSON.stringify(ents, (k, v) => (['id', 'groupId', 'companionOf', 'circuit', 'shop'].includes(k) ? undefined : v)).replace(/(estab-)[a-z0-9]{8,}/g, '$1#').replace(/"(e|seat|w|p|n|l|g)[_-]?[a-z0-9]{6,}"/gi, '"#"');
  const planta = [];
  for (const style of ['modern', 'medieval']) for (const kind of ['clothes', 'weapons', 'accessories', 'barber', 'general', null]) for (const seed of [3, 11]) {
    const o = { seed, style, ...(kind ? { shopKind: kind } : {}) };
    const a = plain(H.generateEstablishment('shop', o).entities), b = plain(N.generateEstablishment('shop', o).entities);
    if (a !== b) { let i = 0; while (a[i] === b[i]) i++; planta.push({ style, kind, seed, antes: a.slice(i - 60, i + 60), depois: b.slice(i - 60, i + 60) }); }
  }
  // o shopping usa as mesmas frentes (store-weapons / store-general): tem que sair igual
  for (const seed of [3, 11]) {
    const o = { seed, style: 'modern', size: 'small' };
    const a = plain(H.generateEstablishment('mall', o).entities), b = plain(N.generateEstablishment('mall', o).entities);
    if (a !== b) { let i = 0; while (a[i] === b[i]) i++; planta.push({ kind: 'mall', seed, antes: a.slice(i - 60, i + 60), depois: b.slice(i - 60, i + 60) }); }
  }
  ck('genShopAntigoIgual', !planta.length, planta.slice(0, 3));
  info.novos = {};
  const semLoja = [];
  for (const style of ['modern', 'medieval']) for (const kind of ['armor', 'potions', 'traps', 'fishing']) {
    const r = N.generateEstablishment('shop', { seed: 7, style, shopKind: kind });
    const shops = r.entities.map(e => e.shop || e.interact?.shop).filter(Boolean);
    const count = id => r.entities.filter(e => e.primitive === 'pack:' + id).length;
    info.novos[`${kind}/${style}`] = { n: r.entities.length, mannequin: count('mannequin'), armorStand: count('armor-stand'), weaponRack: count('weapon-rack') + count('weapon-display'), lojas: [...new Set(shops.map(s => s.kind + ':' + s.name))] };
    if (!shops.length || shops.some(s => s.kind !== kind)) semLoja.push(`${kind}/${style}`);
    if (kind === 'armor' && (count('mannequin') + count('armor-stand') < 2 || count('weapon-rack') + count('weapon-display') > 0 || count('armor-stand') > 4)) semLoja.push(`armor/${style}: expositores`);
  }
  ck('genShopNovos', !semLoja.length, semLoja);
} finally { rmSync(tmp, { recursive: true, force: true }); }

// ---------------------------------------------------------------- D) compra no servidor
if (PORT) {
  const WebSocket = createRequire(path.join(ROOT, 'package.json'))('ws');
  const M = await load('public/js/inventory/model.js');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const connect = async (roomId, name = 'Mestre QA', gm = true) => {
    const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    const pending = new Map(); let rid = 0, welcome = null;
    ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m.t === 'welcome') welcome = m; if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p(m); } });
    await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
    ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#336699', ...(gm ? { asGM: true, gmPassword: 'gm123' } : {}) }));
    for (let i = 0; !welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
    const req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 10000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
    return { welcome, req, close: () => ws.close() };
  };
  const r = await fetch(`http://localhost:${PORT}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F5 lojas', gmPassword: 'gm123', system: 'dnd5e' }) });
  const { id: roomId } = await r.json();
  const G = await connect(roomId);
  const sid = G.welcome.state.activeSceneId;
  const state = async () => { const c = await connect(roomId, 'Leitor'); const st = c.welcome.state; c.close(); return st; };
  const bag = async tokId => {
    const st = await state(), tok = st.scenes[sid].entities[tokId];
    const items = tok.inventory?.items;
    if (items?.length) return items;
    return (st.actors[tok.actorId]?.data?.inventario || []).filter(Boolean).map(x => M.fromSheet(x));
  };
  const shops = [];
  for (const kind of ['weapons', 'general', 'armor', 'potions', 'traps', 'fishing']) for (const [style, theme] of [['medieval', null], ['modern', null], ['medieval', 'japanese']]) {
    if (theme && kind !== 'armor') continue;
    if (style === 'modern' && (kind === 'weapons' || kind === 'general')) continue;
    shops.push({ kind, style, theme });
  }
  const falhas = [];
  let comprados = 0, esperados = 0, i = 0;
  for (const s of shops) {
    const data = C.shopData(s.kind, s.style, { theme: s.theme });
    const v = `f5v${i}`, t = `f5t${i++}`;
    const cr = await G.req('entity.create', { sceneId: sid, entities: [
      { kind: 'prop', id: v, name: 'Balcão', primitive: 'pack:counter', position: [i * 3, 0, 0], interact: { type: 'shop', state: 'closed', shop: { ...data, free: true } } },
      { kind: 'token', id: t, name: 'Comprador ' + i, position: [i * 3, 0, 1], inventory: { slots: 60, items: [] } },
    ] });
    if (!cr.ok) { falhas.push({ s, cria: cr.error }); continue; }
    await sleep(300);
    esperados += data.items.filter(x => x.item).length;
    for (const it of data.items) {
      const m = await G.req('shop.buy', { sceneId: sid, entityId: v, itemId: it.id, tokenId: t });
      if (!m.ok) { falhas.push({ loja: s, item: it.id, erro: m.error }); continue; }
      await sleep(30);
      const got = (await bag(t)).find(x => x.name === it.name);
      if (!it.item) { if (!got) falhas.push({ loja: s, item: it.id, erro: 'não chegou' }); continue; }
      const { sx, ...d } = got?.data || {};
      if (!got || got.kind !== it.item.kind || !same(d, it.item.data || {})) falhas.push({ loja: s, item: it.id, got: got && { kind: got.kind, data: d }, want: { kind: it.item.kind, data: it.item.data } });
      else comprados++;
    }
  }
  info.comprados = `${comprados}/${esperados}`;
  ck('compraIgualBiblioteca', !falhas.length && comprados === esperados, falhas.slice(0, 5));

  // isca cobrada por unidade (pacote 5 = 1 po → 0,2 po cada)
  const data = C.shopData('fishing', 'medieval');
  await G.req('entity.create', { sceneId: sid, entities: [
    { kind: 'prop', id: 'f5paga', name: 'Balcão pago', primitive: 'pack:counter', position: [0, 0, 8], interact: { type: 'shop', state: 'closed', shop: data } },
    { kind: 'token', id: 'f5rico', name: 'Rico', position: [0, 0, 9], inventory: { slots: 20, items: [] } },
  ] });
  await sleep(400);
  await G.req('money.give', { sceneId: sid, tokenId: 'f5rico', amount: 10 });
  await sleep(400);
  const buy = await G.req('shop.buy', { sceneId: sid, entityId: 'f5paga', itemId: 'worm', tokenId: 'f5rico', qtd: 5 });
  await sleep(300);
  const w = (await bag('f5rico')).find(x => x.data?.tool === 'bait');
  info.isca = { pago: buy.data?.paid, unidade: buy.data?.unit, qtd: w?.qty, erro: buy.error };
  ck('iscaPorUnidade', buy.ok && Math.abs(buy.data?.paid - 1) < 1e-9 && w?.qty === 5, info.isca);
  G.close();
}

// ---------------------------------------------------------------- E) cozinha como jogadora
if (PORT) {
  const WebSocket = createRequire(path.join(ROOT, 'package.json'))('ws');
  const M = await load('public/js/inventory/model.js');
  const { linkFire } = await load('public/js/engine/generators.js');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const connect = async (roomId, name, gm) => {
    const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    const pending = new Map(); let rid = 0, welcome = null;
    ws.on('message', raw => { let m; try { m = JSON.parse(raw); } catch { return; } if (m.t === 'welcome') welcome = m; if (m.t === 'ack' && pending.has(m.rid)) { const p = pending.get(m.rid); pending.delete(m.rid); p(m); } });
    await new Promise((res, rej) => { ws.once('open', res); ws.once('error', rej); });
    ws.send(JSON.stringify({ t: 'hello', roomId, name, color: '#993366', ...(gm ? { asGM: true, gmPassword: 'gm123' } : {}) }));
    for (let i = 0; !welcome; i++) { if (i > 3000) throw new Error('sem welcome'); await sleep(5); }
    const req = (t, p = {}) => new Promise(resolve => { const id = 'q' + (++rid); const tm = setTimeout(() => { pending.delete(id); resolve({ ok: false, error: 'timeout' }); }, 10000); pending.set(id, m => { clearTimeout(tm); resolve(m); }); ws.send(JSON.stringify({ t, rid: id, ...p })); });
    return { welcome, req, close: () => ws.close() };
  };
  const r = await fetch(`http://localhost:${PORT}/api/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'QA F5 cozinha', gmPassword: 'gm123', system: 'dnd5e' }) });
  const { id: roomId } = await r.json();
  const G = await connect(roomId, 'Mestre QA', true), PL = await connect(roomId, 'Jogadora', false);
  const sid = G.welcome.state.activeSceneId, pid = PL.welcome.user.id;
  const state = async () => { const c = await connect(roomId, 'Leitor', true); const st = c.welcome.state; c.close(); return st; };
  const fire = (id, x) => {
    const p = { kind: 'prop', id, name: 'Fogueira', primitive: 'pack:campfire', position: [x, 0, 0] };
    const em = { kind: 'emitter', id: id + 'em', name: 'Fogo', effect: 'fire', position: [x, 0.1, 0] };
    linkFire(p, em);
    return [p, em];
  };
  const actor = (await G.req('actor.create', { actor: { name: 'Cozinheira', systemId: 'dnd5e', type: 'personagem', data: { hp: { value: 4, max: 40 }, pv: { value: 4, max: 40 } }, ownerIds: [pid], visibility: 'owners' } })).data.id;
  await G.req('entity.create', { sceneId: sid, entities: [
    ...fire('f5fa', 0),
    { kind: 'prop', id: 'f5fogao', name: 'Fogão', primitive: 'pack:commercial-stove', position: [20, 0, 0] },
    { kind: 'token', id: 'f5cook', name: 'Cozinheira', actorId: actor, position: [0, 0, 1.4], ownerIds: [pid] },
    { kind: 'prop', id: 'f5bot', name: 'Balcão', primitive: 'pack:counter', position: [30, 0, 0], interact: { type: 'shop', state: 'closed', shop: { ...C.shopData('potions', 'medieval'), free: true } } },
  ] });
  await sleep(500);
  for (let k = 0; k < 4; k++) await G.req('inv.add', { sceneId: sid, entityId: 'f5cook', item: { kind: 'food', name: 'Frango cru', icon: '🍗', qty: 1, weight: 0.3 } });
  await sleep(300);
  const bag = async () => {
    const st = await state(), tok = st.scenes[sid].entities.f5cook;
    const items = (st.actors[tok.actorId]?.data?.inventario || []).filter(Boolean).map(x => M.fromSheet(x));
    return items.length ? items : tok.inventory?.items || [];
  };
  const frangos = async () => (await bag()).filter(i => i.name === 'Frango cru').reduce((n, i) => n + i.qty, 0);
  const cook = async stationId => {
    const it = (await bag()).find(i => i.name === 'Frango cru');
    const m = await PL.req('cook.make', { sceneId: sid, tokenId: 'f5cook', ...(stationId ? { stationId } : {}), items: [{ id: it?.id, qty: 1 }] });
    await sleep(200);
    return { ok: m.ok, erro: m.error };
  };
  const coz = info.cozinha = {};
  await G.req('interact', { sceneId: sid, entityId: 'f5fa', action: 'off' });
  await sleep(300);
  const st1 = await state();
  coz.apagou = { state: st1.scenes[sid].entities.f5fa.interact?.state, emissorOff: st1.scenes[sid].entities.f5faem.off === true };
  const n0 = await frangos();
  coz.semEstacao = await cook(null);
  coz.comEstacao = await cook('f5fa');
  coz.ingredientes = [n0, await frangos()];
  const MSG = 'A fogueira está apagada. Acenda primeiro.';
  ck('apagadaRecusa', coz.apagou.state === 'off' && coz.apagou.emissorOff && coz.semEstacao.erro === MSG && coz.comEstacao.erro === MSG && coz.ingredientes[0] === 4 && coz.ingredientes[1] === 4, coz);
  await G.req('entity.create', { sceneId: sid, entities: fire('f5fb', 1.2) }); // acesa ao lado (a apagada continua mais perto)
  await sleep(300);
  coz.acesaAoLado = await cook(null);
  ck('prefereAcesa', coz.acesaAoLado.ok, coz.acesaAoLado);
  await G.req('entity.update', { sceneId: sid, id: 'f5cook', changes: { position: [20, 0, 1.3] } });
  await sleep(300);
  coz.fogao = await cook(null);
  ck('fogaoSemState', coz.fogao.ok, coz.fogao);
  const pot = C.shopData('potions', 'medieval').items.find(i => i.name === 'Poção de cura');
  const buy = await PL.req('shop.buy', { sceneId: sid, entityId: 'f5bot', itemId: pot.id, tokenId: 'f5cook' });
  await sleep(400);
  const got = (await bag()).find(i => i.name === 'Poção de cura');
  const hp = async () => { const d = (await state()).actors[actor].data; return { hp: d.hp?.value ?? null, pv: d.pv?.value ?? null }; };
  const antes = await hp();
  const uso = got ? await PL.req('inv.use', { sceneId: sid, entityId: 'f5cook', itemId: got.id, by: 'f5cook' }) : null;
  await sleep(400);
  coz.pocao = { compra: buy.ok || buy.error, kind: got?.kind, uso: uso?.ok || uso?.error, antes, depois: await hp() };
  ck('pocaoCura', got?.kind === 'potion' && (coz.pocao.depois.hp > antes.hp || coz.pocao.depois.pv > antes.pv), coz.pocao);
  G.close(); PL.close();
}

const pass = Object.values(checks).every(Boolean);
console.log(JSON.stringify({ pass, checks, info }, null, 1));
process.exit(pass ? 0 : 1);
