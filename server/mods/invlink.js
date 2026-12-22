// V7 (9/10) — UM inventário por personagem.
// Antes, o personagem guardava coisas em três lugares: a mochila do token (`token.inventory`, pacote I), a lista de
// itens da ficha (`actor.data.inventario`, componente "items" do sistema) e o dinheiro em campos da ficha (D&D
// `moedas.*`, Tormenta20 `tibares`) OU em notas/moedas na mochila — e cada loja/baú/venda escolhia um deles. Agora:
//   - FONTE DA VERDADE = a ficha: as linhas do inventário da ficha (itens, com vttKind/vttData/slot) e, quando o
//     sistema tem campos de dinheiro, esses campos (moedas do D&D, tibares, campo "dinheiro"…). Sem campo de
//     dinheiro, as moedas/notas são linhas comuns do inventário da ficha.
//   - `token.inventory` de um token COM ficha é um ESPELHO escrito só por aqui (`token.invMirror = actorId`): todos
//     os tokens da mesma ficha, em todas as cenas, mostram os mesmos itens (o dinheiro dos campos aparece como
//     pilhas de moedas 'coin-<moeda>'). Qualquer escrita na mochila do token (pegar, comprar, vender, largar, furtar,
//     "dar dinheiro"…) é devolvida para a ficha (commitItems) e reespelhada; qualquer mudança na ficha (tabela de
//     itens, campos de moedas, construtor de D&D, loja/baú antigos) reespelha os tokens.
//   - Token SEM ficha continua com a mochila própria (como antes).
//   - Mesas antigas: na primeira mensagem da sala, cada token com ficha ainda sem espelho tem a mochila dele somada à
//     ficha (itens pelo id — o mesmo item em dois lugares não duplica; moedas somadas nos campos) e vira espelho.
// API: api.invLink = { invPath, moneyFields, mirrorItems, commitItems, pushMirror, linkToken, actorOf, total, pay,
//   add, shopWallet }.
// Mensagens: money.give { sceneId, tokenId, amount } (mestre: dá ou, negativo, tira — canônico pc ≈ R$ 1)
//            money.pay  { sceneId, fromId, toId, amount } (jogador: passa dinheiro a outro personagem perto)
import { normItem, fromSheet, toSheet, invOf, DEFAULT_SLOTS, MAX_SLOTS } from '../../public/js/inventory/model.js';
import { COINS, CURRENCIES, currencyFor, isMoney, coinItem, coinsFor, moneyTotal, payFromItems, formatValue } from '../../public/js/items/values.js';
import { MONEY, MONEY_KEYS } from '../../public/js/build/catalog.js';
import { BUILTIN_SYSTEMS } from '../rooms.js';

export function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, sendActorChange, scheduleSave, newId, clone, entityChangeHooks, actorChangeHooks, messageGuards, roomOpenHooks, postSystem } = api;
  if (!entityChangeHooks || !actorChangeHooks) { console.warn('[inventário único] núcleo sem ganchos — desligado'); return; }
  const SYS = { user: { id: null, name: 'Sistema', role: 'gm' }, cid: 'server' };
  const busy = new Set(); // fichas sendo sincronizadas agora (evita voltar pelo gancho)
  const getP = (o, p) => String(p).split('.').reduce((x, k) => (x == null ? x : x[k]), o);
  const setP = (o, p, v) => { const ks = String(p).split('.'); let x = o; for (const k of ks.slice(0, -1)) x = (x[k] && typeof x[k] === 'object' ? x[k] : (x[k] = {})); x[ks[ks.length - 1]] = v; };
  const cur = room => currencyFor(room.state.settings || {});
  const mainCoin = room => { const c = cur(room); return c === 'dnd' ? 'po' : (CURRENCIES[c]?.coins?.[0] || 'brl'); };
  const coinId = c => 'coin-' + String(c).replace(/[^\w]/g, 's');

  // ---------------------------------------------------------------- onde fica cada coisa na ficha
  const systemOf = (room, id) => room.state.systems?.[id] || BUILTIN_SYSTEMS[id] || null;
  const pathCache = new WeakMap();
  /** Caminho do inventário da ficha (componente "items" do sistema; padrão "inventario"). */
  function invPath(room, actor) {
    const sys = systemOf(room, actor?.systemId || room.state.settings?.defaultSystem);
    if (sys && pathCache.has(sys)) return pathCache.get(sys);
    let found = null;
    const walk = n => {
      if (found || !n || typeof n !== 'object') return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (n.type === 'items' && typeof n.path === 'string' && /^[\w.]+$/.test(n.path)) { found = n.path; return; }
      for (const v of Object.values(n)) walk(v);
    };
    walk(sys?.actorTypes || sys?.sheet || sys);
    const p = found || 'inventario';
    if (sys) pathCache.set(sys, p);
    return p;
  }
  /** Campos de dinheiro da ficha: [{ path, coin }] (vazio = o dinheiro fica como linhas do inventário). */
  function moneyFields(room, actor) {
    const sys = actor?.systemId || room.state.settings?.defaultSystem;
    const m = MONEY[sys];
    if (m?.coins) return Object.keys(m.coins).filter(k => COINS[k]).map(k => ({ path: `${m.base}.${k}`, coin: k }));
    if (m?.path) return [{ path: m.path, coin: sys === 'tormenta20' ? 't$' : mainCoin(room) }];
    const k = MONEY_KEYS.find(x => typeof actor?.data?.[x] === 'number');
    return k ? [{ path: k, coin: mainCoin(room) }] : [];
  }
  function rowsOf(actor, path) {
    const v = getP(actor?.data, path);
    return Array.isArray(v) ? v : [];
  }
  const actorOf = (room, tok) => (tok?.kind === 'token' && tok.actorId ? room.state.actors[tok.actorId] || null : null);

  // V7 Z (servidor quente): índice dos tokens por personagem. Antes, tokensOf varria TODAS as entidades de TODAS as
  // cenas a cada chamada, e linkAll chama pushMirror (→ tokensOf) uma vez por personagem: 300 personagens × 17 mil
  // entidades = o primeiro token.move de uma sala grande travava o servidor. Agora:
  //   - uma varredura monta o índice (sala → personagem → [cena, entidade, chave], na mesma ordem da varredura);
  //   - cada consulta confere as entradas do personagem (a entidade ainda está na cena, na mesma chave, ainda é token
  //     do mesmo personagem) e as cenas (mesmo objeto `entities`); qualquer diferença reconstrói o índice;
  //   - criação de token e troca de personagem marcam o índice como sujo (markTokens); apagar ou mover um token é
  //     pego pela conferência da entrada.
  // O resultado é idêntico ao da varredura (mesmos tokens, mesma ordem), só não varre a sala inteira.
  const tokIdx = new WeakMap(); // room -> índice (ver acima)
  const entsRoom = new WeakMap(); // objeto `entities` de uma cena -> sala (para tokensIn, sem o room)
  function buildTokIdx(room) {
    const ix = { dirty: false, scenes: new Map(), entsSet: new Set(), byActor: new Map(), byEnts: new Map(), all: [] };
    for (const [sid, sc] of Object.entries(room.state.scenes || {})) {
      const ents = sc?.entities;
      ix.scenes.set(sid, ents);
      if (!ents) continue;
      ix.entsSet.add(ents);
      entsRoom.set(ents, room);
      const here = [];
      for (const key in ents) {
        const e = ents[key];
        if (!(e && e.kind === 'token')) continue;
        const ent = [sid, e, key, e.actorId];
        here.push([e, key]);
        ix.all.push(ent);
        let arr = ix.byActor.get(e.actorId);
        if (!arr) ix.byActor.set(e.actorId, arr = []);
        arr.push(ent);
      }
      if (here.length) ix.byEnts.set(ents, here.map(([e]) => e));
    }
    return ix;
  }
  /** Índice validado: confere cenas (mesmo objeto `entities`) e cada token indexado (ainda na cena, na mesma chave,
   *  ainda token do mesmo personagem). Qualquer diferença reconstrói. Custo: O(tokens), não O(entidades). */
  function tokIdxOf(room) {
    let ix = tokIdx.get(room);
    if (ix && !ix.dirty) {
      const scenes = room.state.scenes || {};
      const sids = Object.keys(scenes);
      let ok = sids.length === ix.scenes.size;
      for (let i = 0; ok && i < sids.length; i++) ok = ix.scenes.has(sids[i]) && scenes[sids[i]]?.entities === ix.scenes.get(sids[i]);
      for (let i = 0; ok && i < ix.all.length; i++) {
        const [sid, e, key, actorId] = ix.all[i];
        ok = room.state.scenes?.[sid]?.entities?.[key] === e && e.kind === 'token' && e.actorId === actorId;
      }
      if (ok) return ix;
    }
    ix = buildTokIdx(room);
    tokIdx.set(room, ix);
    return ix;
  }
  /** Marca o índice de tokens da sala como sujo (criação de token, troca de personagem). */
  const markTokens = room => { const ix = tokIdx.get(room); if (ix) ix.dirty = true; };
  /** Tokens (cena, entidade) do personagem, na ordem da varredura. */
  function tokensOf(room, actorId) {
    return (tokIdxOf(room).byActor.get(actorId) || []).map(([sid, e]) => [sid, e]);
  }
  /** Tokens de uma cena (pelo objeto `entities`), na ordem da varredura; null se o objeto não é de cena da sala. */
  function tokensIn(ents) {
    const room = entsRoom.get(ents);
    if (!room) return null;
    const ix = tokIdxOf(room);
    if (!ix.entsSet.has(ents)) return null;
    return ix.byEnts.get(ents) || [];
  }

  // ---------------------------------------------------------------- ficha → itens (espelho)
  /** Itens do personagem no formato do inventário (linhas da ficha + moedas dos campos). */
  function mirrorItems(room, actor) {
    const items = rowsOf(actor, invPath(room, actor)).filter(mirrorable).map(x => fromSheet(x));
    for (const f of moneyFields(room, actor)) {
      const v = Math.round(Number(getP(actor.data, f.path)) || 0);
      if (v > 0) items.push({ ...normItem(coinItem(f.coin, v)), id: coinId(f.coin) });
    }
    return items;
  }
  // linha sem nome ou com quantidade 0 (anotação da ficha, "Flechas: 0") não vira item — e não é apagada
  const mirrorable = x => x && typeof x === 'object' && x.name && !(x.qtd != null && x.qtd !== '' && Number(x.qtd) <= 0);
  const itemsSig = items => JSON.stringify((items || []).map(x => [x.id, x.kind, x.name, x.icon, x.qty, x.weight ?? null, x.slot ?? null, x.desc || '', x.data || null]));

  /** Reescreve o espelho de todos os tokens da ficha (só os que mudaram). */
  function pushMirror(room, actor, items = null) {
    const list = items || mirrorItems(room, actor);
    const sig = itemsSig(list);
    busy.add(actor.id);
    try {
      for (const [sid, t] of tokensOf(room, actor.id)) {
        if (t.invMirror === actor.id && itemsSig(t.inventory?.items) === sig) continue;
        // nada dos dois lados (NPC novo sem itens): não precisa gravar — se ganhar itens depois, liga na hora
        if (!list.length && !(t.inventory?.items || []).length) continue;
        const base = t.inventory && typeof t.inventory === 'object' ? t.inventory : {};
        const slots = Math.min(MAX_SLOTS, Math.max(Number(base.slots) || DEFAULT_SLOTS, list.length));
        applyEntityChanges(SYS, room, sid, t, { inventory: { ...clone(base), slots, items: clone(list) }, invMirror: actor.id });
      }
    } finally { busy.delete(actor.id); }
  }

  // ---------------------------------------------------------------- itens → ficha (escrita)
  const ROW_KEYS = ['peso', 'desc', 'vttData', 'prop', 'consumable', 'slot'];
  /** Grava a lista inteira de itens do personagem na ficha (linhas + campos de dinheiro) e reespelha. */
  function commitItems(room, actor, items, { quiet = false } = {}) {
    const path = invPath(room, actor);
    const fields = moneyFields(room, actor);
    const coins = new Set(fields.map(f => f.coin));
    const old = rowsOf(actor, path);
    const byId = new Map(old.filter(x => x && x.id).map(x => [x.id, x]));
    const sums = new Map();
    const kept = old.filter(x => x && typeof x === 'object' && !mirrorable(x));
    const rows = [];
    const seen = new Set();
    for (const raw of items || []) {
      if (!raw) continue;
      const it = normItem(raw, () => newId('i'));
      if (isMoney(it) && coins.has(it.data.coin)) { sums.set(it.data.coin, (sums.get(it.data.coin) || 0) + (it.qty || 1)); continue; }
      if (seen.has(it.id)) it.id = newId('i');
      seen.add(it.id);
      const fresh = toSheet(it, it.id);
      const prev = byId.get(it.id);
      const row = prev ? { ...prev, ...fresh } : fresh;
      if (prev) for (const k of ROW_KEYS) if (!(k in fresh)) delete row[k];
      rows.push(row);
    }
    rows.push(...kept);
    actor.data ||= {};
    const before = clone(actor);
    const pristine = autoPristine(actor);
    const changes = {};
    if (JSON.stringify(old) !== JSON.stringify(rows) || !Array.isArray(getP(actor.data, path))) { setP(actor.data, path, rows); changes['data.' + path] = rows; }
    for (const f of fields) {
      const have = Number(getP(actor.data, f.path)) || 0;
      const want = sums.get(f.coin) || 0;
      if (Math.round(have) !== want) { setP(actor.data, f.path, want); changes['data.' + f.path] = want; }
    }
    if (Object.keys(changes).length) {
      if (pristine) autoTouch(actor);
      scheduleSave(room);
      busy.add(actor.id);
      try { sendActorChange(room, before, actor, changes); } finally { busy.delete(actor.id); }
    }
    if (!quiet) pushMirror(room, actor);
  }

  // ficha automática de NPC (server/mods/npcsheets.js) que ninguém mexeu continua "intocada" para a limpeza
  const autoPristine = a => !!(a.auto && api.autoSheets?.pristine?.(a));
  const autoTouch = a => { try { api.autoSheets?.touch?.(a); } catch { } };

  // ---------------------------------------------------------------- ligar um token à ficha
  /**
   * Primeira vez (token antigo ou novo com mochila própria): soma a mochila do token à ficha e vira espelho.
   * `created`: token novo (cópia colada de outro com ficha automática → leva os itens da cópia).
   */
  function linkToken(room, sid, tok, actor, { created = false } = {}) {
    if (!tok || !actor) return;
    const merge = !tok.invMirror || (created && tok.invMirror !== actor.id);
    const own = merge && Array.isArray(tok.inventory?.items) ? tok.inventory.items.filter(Boolean) : [];
    if (!own.length) { pushMirror(room, actor); return; }
    const base = mirrorItems(room, actor);
    const ids = new Set(base.map(x => x.id));
    const merged = [...base];
    for (const it of own) {
      if (it.id && ids.has(it.id)) continue; // o mesmo item já está na ficha: não duplica
      if (it.id) ids.add(it.id);
      merged.push(it);
    }
    commitItems(room, actor, merged);
  }

  // ---------------------------------------------------------------- ganchos
  const INV_KEY = k => k === 'inventory' || k === 'inventory.items' || k.startsWith('inventory.items.');
  entityChangeHooks.push((client, room, sid, e, changes) => {
    if (e?.kind !== 'token') return;
    const keys = Object.keys(changes || {});
    const inv = keys.some(INV_KEY);
    const relink = keys.includes('actorId');
    if (relink) markTokens(room); // o token entra/sai de outro personagem: índice de tokens refeito
    if (!inv && !relink) return;
    const actor = actorOf(room, e);
    if (!actor || busy.has(actor.id)) return;
    if (!relink && e.invMirror === actor.id) { commitItems(room, actor, e.inventory?.items || []); return; }
    linkToken(room, sid, e, actor);
  });
  actorChangeHooks.push((room, before, actor, changes) => {
    if (!actor || busy.has(actor.id)) return;
    const keys = Object.keys(changes || {});
    if (!keys.length) return;
    const path = 'data.' + invPath(room, actor);
    const money = moneyFields(room, actor).map(f => 'data.' + f.path);
    const touches = k => k === 'data' || k === 'systemId' || k === path || k.startsWith(path + '.') || money.some(m => k === m || m.startsWith(k + '.') || k.startsWith(m + '.'));
    if (!keys.some(touches)) return;
    // linhas novas sem id (botão "+ Adicionar item" antigo, importações) ganham id — o espelho precisa dele
    const rows = rowsOf(actor, invPath(room, actor));
    if (rows.some(r => r && typeof r === 'object' && !r.id)) {
      const b = clone(actor);
      for (const r of rows) if (r && typeof r === 'object' && !r.id) r.id = newId('i');
      busy.add(actor.id);
      try { sendActorChange(room, b, actor, { [path]: rows }); } finally { busy.delete(actor.id); }
    }
    pushMirror(room, actor);
  });

  // token novo com ficha: liga já (mochila própria vai para a ficha)
  const origCreate = handlers['entity.create'];
  if (origCreate) handlers['entity.create'] = (client, room, msg) => {
    const r = origCreate(client, room, msg);
    try {
      const sc = room.state.scenes[msg?.sceneId];
      for (const id of r?.ids || []) {
        const t = sc?.entities[id];
        if (t?.kind === 'token') markTokens(room);
        const a = actorOf(room, t);
        if (a) linkToken(room, msg.sceneId, t, a, { created: true });
      }
    } catch (err) { console.warn('[inventário único] token novo', err); }
    return r;
  };

  // mesas antigas: liga tudo na primeira mensagem da sala (uma vez por execução do servidor)
  function linkAll(room) {
    const done = new Set();
    for (const [sid, sc] of Object.entries(room.state.scenes || {})) {
      for (const t of Object.values(sc?.entities || {})) {
        const a = actorOf(room, t);
        if (!a) continue;
        if (t.invMirror !== a.id) linkToken(room, sid, t, a);
        else if (!done.has(a.id)) pushMirror(room, a); // confere se o espelho está em dia
        done.add(a.id);
      }
    }
  }
  // V7 Z: a migração roda ao abrir a sala (antes do welcome da primeira pessoa), não na primeira mensagem de jogo
  const migrate = room => {
    if (!room || room._invLinked) return;
    room._invLinked = true;
    try { linkAll(room); } catch (err) { console.warn('[inventário único] migração', err); }
  };
  roomOpenHooks?.push(migrate);
  messageGuards?.push((client, room) => migrate(room)); // rede de segurança (sala já aberta por outro caminho)

  // ---------------------------------------------------------------- dinheiro (uma carteira só)
  const itemsOfTok = (room, tok) => { const a = actorOf(room, tok); return a ? mirrorItems(room, a) : (invOf(tok)?.items || []); };
  function commitTok(room, sid, tok, items) {
    const a = actorOf(room, tok);
    if (a) return commitItems(room, a, items);
    const clean = items.map(x => normItem(x, () => newId('it')));
    const base = tok.inventory && typeof tok.inventory === 'object' ? tok.inventory : { slots: DEFAULT_SLOTS };
    applyEntityChanges(SYS, room, sid, tok, { inventory: { ...base, slots: Math.min(MAX_SLOTS, Math.max(Number(base.slots) || DEFAULT_SLOTS, clean.length)), items: clean } });
  }
  /** Total (canônico, pc ≈ R$ 1) de uma ficha. */
  const total = (room, actor) => moneyTotal(mirrorItems(room, actor));
  /** Paga `amount` (canônico) com todo o dinheiro da ficha (troco nas moedas da mesa). false se não tiver. */
  function pay(room, actor, amount) {
    const next = payFromItems(mirrorItems(room, actor), amount, cur(room));
    if (!next) return false;
    commitItems(room, actor, next);
    return true;
  }
  function add(room, actor, amount) {
    if (!(amount > 0)) return;
    commitItems(room, actor, [...mirrorItems(room, actor), ...coinsFor(amount, cur(room)).items]);
  }
  /** Carteira para a loja (server/mods/shops.js): preço na unidade da loja × per = canônico. */
  function shopWallet(room, actor, shop) {
    if (!actor) return null;
    const per = MONEY[actor.systemId || room.state.settings?.defaultSystem] || shop?.style === 'medieval' ? 100 : 1;
    return { unit: shop?.currency || (per === 100 ? 'po' : 'R$'), paths: [], per, total: () => total(room, actor) / per, pay: price => pay(room, actor, Math.round(price * per)) };
  }
  api.invLink = { invPath, moneyFields, mirrorItems, commitItems, pushMirror, linkToken, actorOf, total, pay, add, shopWallet, itemsOfTok, commitTok, markTokens, tokensOf, tokensIn };

  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

  handlers['money.give'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre dá dinheiro');
    const sc = sceneOf(room, msg.sceneId);
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Escolha um token');
    const amount = Math.round(Number(msg.amount) || 0);
    if (!amount) throw new Error('Valor inválido');
    const items = itemsOfTok(room, tok);
    let next;
    if (amount > 0) next = [...items, ...coinsFor(amount, cur(room)).items];
    else {
      next = payFromItems(items, -amount, cur(room));
      if (!next) throw new Error(`${tok.name || 'O personagem'} não tem tudo isso (tem ${formatValue(moneyTotal(items), cur(room))}).`);
    }
    commitTok(room, msg.sceneId, tok, next);
    const now = moneyTotal(itemsOfTok(room, tok));
    postSystem(room, `💰 O mestre ${amount > 0 ? 'deu' : 'tirou'} ${formatValue(Math.abs(amount), cur(room))} ${amount > 0 ? 'para' : 'de'} ${tok.name || 'um personagem'}.`, client.user.id);
    return { ok: true, total: now, text: formatValue(now, cur(room)) };
  };

  handlers['money.pay'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const from = sc.entities[msg.fromId], to = sc.entities[msg.toId];
    if (!from || from.kind !== 'token') throw new Error('Escolha o seu personagem');
    if (!to || to.kind !== 'token' || to.id === from.id) throw new Error('Para quem?');
    if (!isGM(client) && !ownsEntity(client, room, from)) throw new Error('Você não controla este token');
    if (!isGM(client) && (to.hidden || (api.isDeadTok || api.isDeadToken)?.(room, from) || (api.isDeadTok || api.isDeadToken)?.(room, to))) throw new Error('Não dá agora');
    if (!isGM(client) && dist(from.position, to.position) > 3.5) throw new Error('Chegue mais perto para passar o dinheiro');
    const amount = Math.round(Number(msg.amount) || 0);
    if (!(amount > 0)) throw new Error('Valor inválido');
    const a1 = actorOf(room, from), a2 = actorOf(room, to);
    if (a1 && a1 === a2) return { ok: true };
    const next = payFromItems(itemsOfTok(room, from), amount, cur(room));
    if (!next) throw new Error(`Dinheiro insuficiente (você tem ${formatValue(moneyTotal(itemsOfTok(room, from)), cur(room))}).`);
    commitTok(room, msg.sceneId, from, next);
    commitTok(room, msg.sceneId, to, [...itemsOfTok(room, to), ...coinsFor(amount, cur(room)).items]);
    postSystem(room, `💸 ${from.name || 'Alguém'} passou ${formatValue(amount, cur(room))} para ${to.name || 'alguém'}.`, client.user.id);
    return { ok: true, text: formatValue(amount, cur(room)) };
  };
}
