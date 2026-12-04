// Lojas, móveis que guardam itens e comida (pacote G).
//   - interact.type 'storage' (guarda-roupa, geladeira, gavetas…): abre/fecha (trancável), itens como no baú
//     storage.take / storage.put { sceneId, entityId, itemId, actorId, qtd, path }
//   - interact.type 'shop' (balcão, caixa, vitrine) ou token com `shop` (NPC vendedor/cabeleireiro):
//     shop.buy { sceneId, entityId, itemId, actorId, qtd, path, at? } → desconta o dinheiro da ficha
//     (D&D: moedas com troco; Tormenta20: tibares; senão um campo de dinheiro; sem dinheiro → o mestre aprova)
//     shop.decide { requestId, approve } (mestre) · os mestres recebem { t:'shop.request', … }
//   - comida: food.consume { sceneId, entityId, amount } (porções) · food.refill (mestre)
import { MONEY, MONEY_KEYS } from '../../public/js/build/catalog.js';
import { isAutoDoor, AUTO_RADIUS } from '../../public/js/build/doorTypes.js';

export function register(api) {
  const { interactHooks, handlers, applyEntityChanges, sendEntityUpdate, sendActorChange, isGM, ownsActor, ownsEntity, canSeeEntity, broadcast, send, newId, clone, scheduleSave, postSystem, createEntity } = api;

  // ---------------------------------------------------------------- móveis com portas/gavetas
  interactHooks.storage = (e, action, value, gm) => {
    const it = e.interact;
    if (action === 'lock' || action === 'unlock') { if (!gm) throw new Error('Apenas o mestre pode fazer isso'); return { changes: { 'interact.locked': action === 'lock' }, result: action }; }
    if (!['toggle', 'open', 'close'].includes(action)) return null;
    if (action === 'close' || (action === 'toggle' && it.state === 'open')) return { changes: { 'interact.state': 'closed' }, result: 'close' };
    if (it.locked && !gm && !value?.fromLink) return { changes: null, result: 'locked' };
    return { changes: { 'interact.state': 'open' }, result: 'open' };
  };

  function inventoryArray(actor, path) {
    const parts = String(path || 'inventario').split('.');
    if (parts.some(p => !/^[\w]+$/.test(p))) throw new Error('Caminho de inventário inválido');
    actor.data ||= {};
    let cur = actor.data;
    for (let i = 0; i < parts.length - 1; i++) cur = (cur[parts[i]] ||= {});
    const last = parts[parts.length - 1];
    if (!Array.isArray(cur[last])) cur[last] = [];
    return { arr: cur[last], dataPath: 'data.' + parts.join('.') };
  }
  /** V8 (1.3e): o inventário da ficha tem UM caminho (o do componente "items" do sistema — api.invLink.invPath); o `path` que o cliente manda só vale sem o inventário único. */
  const pathFor = (room, actor, path) => (api.invLink?.invPath ? api.invLink.invPath(room, actor) : path);
  function addToInventory(room, actor, path, item, qtd) {
    const beforeA = clone(actor);
    const { arr, dataPath } = inventoryArray(actor, pathFor(room, actor, path));
    const same = arr.find(x => x && x.name === item.name && typeof x.qtd === 'number');
    if (same) same.qtd += qtd;
    else { const { id, qty, price, stock, cat, ...rest } = item; arr.push({ ...rest, id: newId('i'), name: item.name, qtd }); }
    scheduleSave(room);
    sendActorChange(room, beforeA, actor, { [dataPath]: arr });
  }
  const storageOf = (room, msg) => {
    const e = room.state.scenes[msg.sceneId]?.entities[msg.entityId];
    if (!e || e.kind !== 'prop' || !(e.interact?.type === 'storage' || e.inventory)) throw new Error('Móvel não encontrado');
    return e;
  };
  /** Itens do móvel: inventory.items (contrato V4) ou interact.items (cenas antigas). */
  const boxItems = e => (e.inventory ? { arr: (e.inventory.items ||= []), path: 'inventory.items' } : { arr: (e.interact.items ||= []), path: 'interact.items' });
  const qtyOf = it => Number(it.qty ?? it.qtd ?? 1) || 1;
  handlers['storage.take'] = (client, room, msg) => {
    const e = storageOf(room, msg);
    if (!isGM(client) && (e.hidden || e.interact.state !== 'open')) throw new Error('Está fechado');
    const actor = room.state.actors[msg.actorId];
    if (!actor) throw new Error('Escolha uma ficha para receber o item');
    if (!isGM(client) && !ownsActor(client, actor)) throw new Error('Essa ficha não é sua');
    const beforeE = clone(e);
    const { arr: items, path: ipath } = boxItems(e);
    const i = items.findIndex(x => x.id === msg.itemId);
    if (i < 0) throw new Error('O item já não está aí');
    const have = qtyOf(items[i]);
    const qtd = Math.max(1, Math.min(have, Number(msg.qtd) || have));
    const item = clone(items[i]);
    if (have > qtd) { items[i].qty = have - qtd; delete items[i].qtd; } else items.splice(i, 1);
    scheduleSave(room);
    sendEntityUpdate(room, msg.sceneId, beforeE, e, { [ipath]: items }, { by: client.user.id });
    addToInventory(room, actor, msg.path, item, qtd);
    postSystem(room, `🧺 ${actor.name} pegou ${qtd > 1 ? qtd + '× ' : ''}${item.icon ? item.icon + ' ' : ''}${item.name} (${e.name || 'móvel'}).`, client.user.id);
    return { ok: true };
  };
  handlers['storage.put'] = (client, room, msg) => {
    const e = storageOf(room, msg);
    if (!isGM(client) && (e.hidden || e.interact.state !== 'open')) throw new Error('Está fechado');
    const actor = room.state.actors[msg.actorId];
    if (!actor || (!isGM(client) && !ownsActor(client, actor))) throw new Error('Essa ficha não é sua');
    const beforeA = clone(actor);
    const { arr, dataPath } = inventoryArray(actor, pathFor(room, actor, msg.path));
    const i = arr.findIndex(x => x && x.id === msg.itemId);
    if (i < 0) throw new Error('Item não encontrado na ficha');
    const it = arr[i];
    const have = Number(it.qtd ?? 1) || 1;
    const qtd = Math.max(1, Math.min(have, Number(msg.qtd) || have));
    if (have > qtd) it.qtd = have - qtd; else arr.splice(i, 1);
    sendActorChange(room, beforeA, actor, { [dataPath]: arr });
    const beforeE = clone(e);
    const created = !e.inventory && !e.interact?.items;
    if (created) e.inventory = { slots: 12, items: [] };
    const { arr: dst, path: ipath } = boxItems(e);
    const { qtd: _q, ...rest } = clone(it);
    dst.push({ kind: rest.kind || 'generic', ...rest, id: newId('si'), qty: qtd });
    scheduleSave(room);
    sendEntityUpdate(room, msg.sceneId, beforeE, e, created ? { inventory: e.inventory } : { [ipath]: dst }, { by: client.user.id });
    return { ok: true };
  };
  // mestre: nº de espaços do móvel (o pacote de inventário tem inv.setSlots; este é o reserva sem ele)
  handlers['storage.slots'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const e = storageOf(room, msg);
    const slots = Math.max(1, Math.min(200, Math.round(Number(msg.slots) || 12)));
    applyEntityChanges(client, room, msg.sceneId, e, e.inventory ? { 'inventory.slots': slots } : { inventory: { slots, items: e.interact?.items || [] } });
    return { slots };
  };

  // ---------------------------------------------------------------- portas-objeto e portas automáticas
  // prop com interact.type 'door' (catálogo "Portas"): abre/fecha trocando também a colisão
  interactHooks.door = (e, action, value, gm) => {
    const it = e.interact;
    if (action === 'lock' || action === 'unlock') {
      if (!gm) throw new Error('Apenas o mestre pode fazer isso');
      return { changes: { 'interact.locked': action === 'lock', ...(action === 'lock' ? { 'interact.state': 'closed', collider: 'box' } : {}) }, result: action };
    }
    if (!['toggle', 'open', 'close'].includes(action)) return null;
    const open = action === 'open' || (action === 'toggle' && it.state !== 'open');
    if (!open) return { changes: { 'interact.state': 'closed', collider: 'box' }, result: 'close' };
    if (it.locked && !gm && !value?.fromLink) return { changes: null, result: 'locked' };
    return { changes: { 'interact.state': 'open', collider: 'none' }, result: 'open' };
  };
  // sensor: o cliente avisa que um token SEU está perto; o servidor abre e fecha quando ninguém fica perto
  const near = new Map(); // chave → { t, room, sceneId, id, client }
  let timer = null;
  const doorCenter = d => (d.kind === 'door' ? [(d.a[0] + d.b[0]) / 2, d.bottom || 0, (d.a[1] + d.b[1]) / 2] : d.position);
  const isOpen = d => (d.kind === 'door' ? d.state === 'open' : d.interact?.state === 'open');
  const setOpen = (client, room, sceneId, d, open) => applyEntityChanges(client, room, sceneId, d, d.kind === 'door' ? { state: open ? 'open' : 'closed' } : { 'interact.state': open ? 'open' : 'closed', collider: open ? 'none' : 'box' });
  function sweep() {
    const now = Date.now();
    for (const [k, n] of near) {
      const d = n.room.state.scenes[n.sceneId]?.entities[n.id];
      if (!d) { near.delete(k); continue; }
      if (now - n.t < 1900) continue;
      near.delete(k);
      if (isOpen(d) && isAutoDoor(d)) setOpen(n.client, n.room, n.sceneId, d, false);
    }
    if (!near.size) { clearInterval(timer); timer = null; }
  }
  handlers['door.auto'] = (client, room, msg) => {
    const scene = room.state.scenes[msg.sceneId];
    const d = scene?.entities[msg.id];
    if (!d || !(d.kind === 'door' || d.interact?.type === 'door') || !isAutoDoor(d)) throw new Error('Porta automática não encontrada');
    if (d.kind === 'door' ? ['locked', 'destroyed'].includes(d.state) : d.interact.locked) return { result: 'locked' };
    const tok = scene.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Esse token não é seu');
    const p = Array.isArray(msg.pos) && msg.pos.length === 3 && msg.pos.every(Number.isFinite) ? msg.pos : tok.position;
    if (!isGM(client) && Math.hypot(p[0] - tok.position[0], p[2] - tok.position[2]) > 14) throw new Error('Posição inválida');
    const c = doorCenter(d);
    const r = (d.kind === 'door' ? d.autoRadius : d.interact.autoRadius) || AUTO_RADIUS;
    if (Math.hypot(p[0] - c[0], p[2] - c[2]) > r + 0.8 || Math.abs((p[1] || 0) - (c[1] || 0)) > 2) return { result: 'far' };
    near.set(`${room.state.id}|${msg.sceneId}|${d.id}`, { t: Date.now(), room, sceneId: msg.sceneId, id: d.id, client });
    if (!isOpen(d)) setOpen(client, room, msg.sceneId, d, true);
    if (!timer) timer = setInterval(sweep, 500);
    return { result: 'open' };
  };

  // ---------------------------------------------------------------- lojas
  interactHooks.shop = (e, action) => (['toggle', 'open'].includes(action) ? { changes: null, result: 'shop' } : null);

  /** Carteira da ficha: { unit, get(), pay(preço) } ou null (sem dinheiro → aprovação do mestre). */
  function walletOf(room, actor, shop) {
    const sys = actor.systemId || room.state.settings?.defaultSystem;
    const data = actor.data ||= {};
    const custom = shop?.moneyPath && /^[\w.]+$/.test(shop.moneyPath) ? shop.moneyPath : null;
    const m = custom ? { path: custom, unit: shop.currency || '$' } : MONEY[sys];
    const getP = p => p.split('.').reduce((o, k) => o?.[k], data);
    const setP = (p, v) => { const ks = p.split('.'); let o = data; for (const k of ks.slice(0, -1)) o = (o[k] ||= {}); o[ks[ks.length - 1]] = v; };
    if (m?.coins) {
      // moedas: em centésimos da unidade (pc); paga e devolve troco nas maiores moedas possíveis
      const base = m.base;
      const coins = Object.entries(m.coins).map(([k, v]) => [k, Math.round(v * 100)]).sort((a, b) => b[1] - a[1]);
      const total = () => coins.reduce((s, [k, v]) => s + (Number(getP(`${base}.${k}`)) || 0) * v, 0);
      return {
        unit: m.unit, total: () => total() / 100, paths: coins.map(([k]) => `${base}.${k}`),
        pay(price) {
          let need = Math.round(price * 100);
          if (total() < need) return false;
          let paid = 0;
          for (const [k, v] of coins) { // paga com as maiores primeiro (troco nas menores)
            let have = Number(getP(`${base}.${k}`)) || 0;
            while (have > 0 && paid < need) { have--; paid += v; }
            setP(`${base}.${k}`, have);
          }
          let change = paid - need;
          for (const [k, v] of coins) { const n = Math.floor(change / v); if (n) { setP(`${base}.${k}`, (Number(getP(`${base}.${k}`)) || 0) + n); change -= n * v; } }
          return true;
        },
      };
    }
    let path = m?.path || null;
    if (!path) path = MONEY_KEYS.find(k => typeof data[k] === 'number') || null;
    if (!path) return null;
    return {
      unit: m?.unit || shop?.currency || '$', paths: [path], total: () => Number(getP(path)) || 0,
      pay(price) { const have = Number(getP(path)) || 0; if (have < price) return false; setP(path, Math.round((have - price) * 100) / 100); return true; },
    };
  }

  /** V5 (113): sem dinheiro na ficha → notas/moedas no inventário do token (api.economy, server/mods/itemlib.js). */
  function itemWallet(room, sceneId, actor, shop, client) {
    const eco = api.economy;
    const sc = room.state.scenes[sceneId];
    if (!eco || !sc) return null;
    const tok = Object.values(sc.entities).find(t => t.kind === 'token' && t.actorId === actor.id && (isGM(client) || ownsEntity(client, room, t)));
    if (!tok) return null;
    const w = eco.tokenWallet(room, sceneId, tok);
    if (!w.pay || !(w.total() > 0)) return null;
    const per = shop?.style === 'medieval' ? 100 : 1; // preço da loja: po (medieval) ou R$ → canônico (pc ≈ R$ 1)
    return { unit: shop?.currency || (per === 100 ? 'po' : 'R$'), paths: [], per, total: () => w.total() / per, pay: price => w.pay(Math.round(price * per)) };
  }
  /** Preço da loja → canônico, para o caixa do vendedor receber (V5, 113). */
  const canonOf = (room, actor, shop, price) => price * (MONEY[actor?.systemId || room.state.settings?.defaultSystem] || shop?.style === 'medieval' ? 100 : 1);
  /**
   * V8 (1.3e): UMA fonte de verdade para o dinheiro de quem compra: a ficha (api.invLink — campos de moeda da ficha +
   * notas/moedas do inventário, o mesmo que a mochila do token espelha). Só a loja com campo de dinheiro próprio
   * (shop.moneyPath) paga nesse campo; sem inventário único (mods desligados) cai nas carteiras antigas.
   * Devolve null só quando a ficha não tem NENHUM dinheiro e nenhum campo (→ o mestre aprova a compra).
   */
  function buyerWallet(room, sceneId, actor, shop, client) {
    if (!actor) return null;
    const field = walletOf(room, actor, shop);
    if (shop?.moneyPath && field) return field;
    const uw = api.invLink?.shopWallet(room, actor, shop);
    if (uw) return field || uw.total() > 0 ? uw : null;
    return field || itemWallet(room, sceneId, actor, shop, client);
  }
  api.shops = { ...(api.shops || {}), walletOf, itemWallet, buyerWallet }; // V5 (68): livros comprados/alugados pagam pela mesma carteira

  const pending = new Map(); // pedidos aguardando o mestre
  const PENDING_TTL = 15 * 60 * 1000;
  /**
   * V8 (1.3d): fila de aprovação do mestre. `req` = { kind:'sell'|…, label, who, price, shopName, userId }; `exec(gmClient, approve)`
   * roda quando o mestre decide (shop.decide). Os mestres recebem { t: 'sell.request' | 'shop.request', request }.
   */
  function queue(room, req, exec) {
    const now = Date.now();
    for (const [k, v] of pending) if (now - (v.at || now) > PENDING_TTL) pending.delete(k);
    if ([...pending.values()].filter(v => v.roomId === room.state.id && v.userId === req.userId).length >= 8) throw new Error('Você já tem pedidos demais aguardando o mestre.');
    const r = { id: newId('rq'), at: now, roomId: room.state.id, ...req };
    pending.set(r.id, { ...r, exec });
    let gms = 0;
    const pub = { ...r };
    broadcast(room, null, c => (isGM(c) ? (gms++, { t: r.kind === 'sell' ? 'sell.request' : 'shop.request', request: pub }) : null));
    if (!gms) { pending.delete(r.id); throw new Error('Nenhum mestre conectado para aprovar'); }
    return r.id;
  }
  api.shops.queue = queue;
  function shopOf(room, msg) {
    const e = room.state.scenes[msg.sceneId]?.entities[msg.entityId];
    const shop = e?.kind === 'token' ? e.shop : e?.interact?.type === 'shop' ? e.interact.shop : null;
    if (!e || !shop) throw new Error('Loja não encontrada');
    return { e, shop };
  }
  /** V5 (pacote P): o cardápio pode trazer nutrição (quente/gelado), etiquetas (sorvete, gelado) e álcool para o prato servido. */
  const foodExtra = item => ({
    ...(item.nutri && typeof item.nutri === 'object' ? { nutri: clone(item.nutri) } : {}),
    ...(Array.isArray(item.tags) ? { tags: item.tags.filter(t => typeof t === 'string').slice(0, 6) } : {}),
    ...(item.alcohol ? { alcohol: true } : {}),
  });
  /** Entrega: item na ficha, comida servida na mesa ou serviço (cabelo/roupa aplicados pelo cliente). */
  function deliver(client, room, msg, e, shop, item, actor, qtd) {
    const scene = room.state.scenes[msg.sceneId];
    const beforeE = clone(e);
    const base = e.kind === 'token' ? 'shop' : 'interact.shop';
    if (typeof item.stock === 'number' && item.stock >= 0) {
      item.stock = Math.max(0, item.stock - qtd);
      sendEntityUpdate(room, msg.sceneId, beforeE, e, { [`${base}.items`]: shop.items }, { by: client.user.id });
    }
    if (item.spawn) {
      // prato servido: aparece na frente de quem comprou (ou no balcão)
      const at = Array.isArray(msg.at) && msg.at.length === 3 && msg.at.every(Number.isFinite) ? msg.at : [e.position[0], (e.position[1] || 0) + 1.0, e.position[2]];
      for (let k = 0; k < Math.min(qtd, 4); k++) {
        const f = createEntity('prop', { name: item.name, primitive: 'pack:' + item.spawn, position: [at[0] + k * 0.3, at[1], at[2]], rotation: [0, Math.random() * 6.28, 0], collider: 'none', noCompanions: true, level: e.level, food: { edible: true, portions: item.portions || 4, max: item.portions || 4, drink: item.drink ?? /coffee|tea|wine|beer|water|milkshake|cocktail/.test(item.spawn), ...foodExtra(item) }, servedTo: actor?.id || null });
        f.id = newId('e');
        scene.entities[f.id] = f;
        broadcast(room, null, c => ((isGM(c) || msg.sceneId === room.state.activeSceneId) && canSeeEntity(c, f) ? { t: 'entity.created', sceneId: msg.sceneId, entity: f, by: client.user.id } : null));
      }
      scheduleSave(room);
    } else if (!item.service && actor) addToInventory(room, actor, msg.path, item.item && typeof item.item === 'object' ? { ...item.item, name: item.name } : { name: item.name, icon: item.icon, description: item.desc || '', ...(item.outfit ? { outfit: item.outfit } : {}) }, qtd); // item.item: usado que um jogador vendeu (V5)
  }

  handlers['shop.buy'] = (client, room, msg) => {
    const { e, shop } = shopOf(room, msg);
    if (!isGM(client) && e.hidden) throw new Error('Loja não encontrada');
    const item = (shop.items || []).find(x => x.id === msg.itemId);
    if (!item) throw new Error('Item indisponível');
    const qtd = Math.max(1, Math.min(99, Math.round(Number(msg.qtd) || 1)));
    if (typeof item.stock === 'number' && item.stock >= 0 && item.stock < qtd) throw new Error('Esgotado');
    const actor = msg.actorId ? room.state.actors[msg.actorId] : null;
    if (!actor && !item.service && !item.spawn) throw new Error('Escolha a ficha que vai receber o item');
    if (actor && !isGM(client) && !ownsActor(client, actor)) throw new Error('Essa ficha não é sua');
    const price = Math.max(0, Number(item.price) || 0) * qtd;
    const label = `${qtd > 1 ? qtd + '× ' : ''}${item.icon ? item.icon + ' ' : ''}${item.name}`;
    const who = actor?.name || client.user.name;
    if (price > 0 && !shop.free) {
      // V7 (9): sem campo de dinheiro na ficha → o dinheiro do inventário único da ficha (não precisa do token na cena)
      const w = buyerWallet(room, msg.sceneId, actor, shop, client); // V8 (1.3e): uma carteira só
      if (!w) {
        // sem campo de dinheiro no sistema: pede ao mestre
        const req = { id: newId('rq'), sceneId: msg.sceneId, entityId: e.id, itemId: item.id, actorId: actor?.id || null, qtd, path: msg.path, at: msg.at, userId: client.user.id, label, who, price, shopName: shop.name || e.name };
        pending.set(req.id, req);
        let gms = 0;
        broadcast(room, null, c => (isGM(c) ? (gms++, { t: 'shop.request', request: req }) : null));
        if (!gms) throw new Error('Nenhum mestre conectado para aprovar a compra');
        return { pending: true, requestId: req.id };
      }
      const before = clone(actor);
      if (!w.pay(price)) throw new Error(`Dinheiro insuficiente (${price} ${w.unit}; você tem ${Math.round(w.total() * 100) / 100} ${w.unit}).`);
      scheduleSave(room);
      const changes = {};
      for (const p of w.paths) changes['data.' + p] = p.split('.').reduce((o, k) => o?.[k], actor.data);
      if (w.paths.length) sendActorChange(room, before, actor, changes);
      try { api.economy?.credit?.(room, msg.sceneId, e, w.per ? price * w.per : canonOf(room, actor, shop, price)); } catch { } // o caixa do vendedor recebe
      deliver(client, room, msg, e, shop, item, actor, qtd);
      postSystem(room, `🛍️ ${who} comprou ${label} por ${price} ${w.unit} em ${shop.name || e.name || 'loja'}.`, client.user.id);
      return { ok: true, service: item.service ? item : null, paid: price, unit: w.unit };
    }
    deliver(client, room, msg, e, shop, item, actor, qtd);
    postSystem(room, `🛍️ ${who} pegou ${label} em ${shop.name || e.name || 'loja'}.`, client.user.id);
    return { ok: true, service: item.service ? item : null };
  };

  handlers['shop.decide'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre pode aprovar');
    const req = pending.get(msg.requestId);
    if (!req) throw new Error('Pedido já resolvido');
    if (req.roomId && req.roomId !== room.state.id) throw new Error('Pedido não encontrado');
    pending.delete(req.id);
    // V8 (1.3d): pedidos com execução própria (venda a NPC) — o mestre aprova ou recusa; expira em 15 min
    if (req.exec) {
      if (Date.now() - (req.at || 0) > PENDING_TTL) throw new Error('O pedido expirou — peça de novo.');
      return req.exec(client, !!msg.approve);
    }
    const buyer = [...room.clients].filter(c => c.user?.id === req.userId);
    if (!msg.approve) {
      for (const c of buyer) send(c, { t: 'shop.result', request: req, approved: false });
      postSystem(room, `🛍️ O mestre recusou a compra de ${req.label} por ${req.who}.`);
      return { ok: true };
    }
    const { e, shop } = shopOf(room, req);
    const item = (shop.items || []).find(x => x.id === req.itemId);
    if (!item) throw new Error('Item indisponível');
    const actor = req.actorId ? room.state.actors[req.actorId] : null;
    deliver(client, room, req, e, shop, item, actor, req.qtd);
    for (const c of buyer) send(c, { t: 'shop.result', request: req, approved: true, service: item.service ? item : null });
    postSystem(room, `🛍️ ${req.who} comprou ${req.label} em ${req.shopName || 'loja'} (aprovado pelo mestre).`);
    return { ok: true };
  };

  // ---------------------------------------------------------------- comida
  handlers['food.consume'] = (client, room, msg) => {
    const e = room.state.scenes[msg.sceneId]?.entities[msg.entityId];
    if (!e?.food) throw new Error('Isso não é comida');
    if (!isGM(client) && e.hidden) throw new Error('Objeto não encontrado');
    const left = Math.max(0, (Number(e.food.portions) || 0) - Math.max(1, Math.round(Number(msg.amount) || 1)));
    if ((Number(e.food.portions) || 0) <= 0) throw new Error('Acabou.');
    applyEntityChanges(client, room, msg.sceneId, e, { 'food.portions': left });
    return { portions: left, max: e.food.max };
  };
  handlers['food.refill'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const e = room.state.scenes[msg.sceneId]?.entities[msg.entityId];
    if (!e?.food) throw new Error('Isso não é comida');
    applyEntityChanges(client, room, msg.sceneId, e, { 'food.portions': e.food.max || 4 });
    return { ok: true };
  };
}
