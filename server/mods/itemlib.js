// V5 — pacote G: biblioteca de itens do mestre (18/39), valor dos itens (114) e dinheiro dos NPCs (113).
//   items.spawn  { sceneId, item, qty?, position }        mestre: item da biblioteca no chão (saquinho com o item dentro)
//   npc.funds    { sceneId, entityId }                    quanto o NPC/loja tem (semeia a carteira na 1ª vez)
//   npc.sell     { sceneId, tokenId, targetId, itemId, from?, qty? }   jogador vende um item ao NPC/loja
//   npc.wallet   { sceneId, entityId, amount }            mestre: define o dinheiro (canônico, pc ≈ R$ 1)
//   npc.seedMoney { sceneId, ids? }                       mestre: dá dinheiro aos NPCs da cena que não têm
// Só o mestre cria itens do nada (aqui e em inv.add). O dinheiro do NPC são itens `money` no inventário dele (dá para
// saquear/furtar); loja que é objeto (balcão/caixa) guarda em interact.shop.funds. O vendedor recebe na moeda da ficha
// (D&D: moedas; Tormenta20: tibares; campo de dinheiro) ou, sem campo, em notas/moedas no inventário do token.
// API para outros módulos: api.economy = { currency, funds, credit, charge, tokenWallet, isNpc }.
import { invOf, normItem } from '../../public/js/inventory/model.js';
import { currencyFor, unitValue, formatValue, sellPrice, moneyTotal, coinsFor, payFromItems, isMoney, npcPurse, COINS, CURRENCIES } from '../../public/js/items/values.js';
import { MONEY, MONEY_KEYS } from '../../public/js/build/catalog.js';
import '../../public/js/items/library.js'; // registra os preços dos itens da biblioteca pelo nome

export function register(api) {
  const { handlers, isGM, ownsEntity, ownsActor, applyEntityChanges, sendActorChange, scheduleSave, newId, clone, broadcast, canSeeEntity, createEntity, postSystem } = api;
  const SYS = { user: { id: null, name: 'Sistema', role: 'gm' }, cid: 'server' };
  const I = () => api.inventory;
  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const cur = room => currencyFor(room.state.settings || {});

  // ---------------------------------------------------------------- 39: item da biblioteca no chão
  handlers['items.spawn'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre pode criar itens');
    const sc = sceneOf(room, msg.sceneId);
    const it = normItem({ ...(msg.item || {}), qty: Math.max(1, Math.min(9999, Math.round(Number(msg.qty ?? msg.item?.qty) || 1))) }, () => newId('it'));
    const p = Array.isArray(msg.position) && msg.position.length === 3 && msg.position.every(n => Number.isFinite(Number(n))) ? msg.position.map(Number) : null;
    if (!p) throw new Error('Onde largar?');
    const { slot, ...rest } = it;
    const e = createEntity('prop', {
      name: `${it.icon || ''} ${it.name}`.trim(), primitive: 'pack:sack', position: p, rotation: [0, Math.random() * 6.28, 0], scale: [0.5, 0.5, 0.5], collider: 'none',
      ...(Number.isFinite(msg.level) ? { level: msg.level } : {}), inventory: { slots: 4, items: [{ ...rest, id: newId('it') }], dropped: true },
    });
    e.id = newId('e');
    sc.entities[e.id] = e;
    scheduleSave(room);
    broadcast(room, null, cl => ((isGM(cl) || msg.sceneId === room.state.activeSceneId) && canSeeEntity(cl, e) ? { t: 'entity.created', sceneId: msg.sceneId, entity: e, by: client.user.id } : null));
    return { ok: true, id: e.id };
  };

  // ---------------------------------------------------------------- carteiras
  const playerIds = room => new Set(Object.values(room.state.users || {}).filter(u => u.role === 'player').map(u => u.id));
  /** Token de NPC (ninguém da mesa é dono além do mestre). */
  function isNpc(room, e) {
    if (!e || e.kind !== 'token') return false;
    const pl = playerIds(room);
    if ((e.ownerIds || []).some(u => pl.has(u))) return false;
    const a = e.actorId && room.state.actors[e.actorId];
    return !(a?.ownerIds || []).some(u => pl.has(u));
  }
  const shopOf = e => (e?.kind === 'token' ? e.shop : e?.interact?.type === 'shop' ? e.interact.shop : null);
  const isTrader = (room, e) => isNpc(room, e) || !!(e?.kind === 'prop' && shopOf(e));

  /** Dinheiro (canônico) de um NPC/loja; semeia a carteira na 1ª consulta (pedido 113). */
  function funds(room, sceneId, e, { seed = true } = {}) {
    if (e.kind === 'prop') {
      const shop = shopOf(e);
      if (!shop) return 0;
      if (shop.funds == null && seed) {
        const amount = npcPurse({ shop: true }, cur(room)) * 3;
        applyEntityChanges(SYS, room, sceneId, e, { 'interact.shop.funds': amount });
      }
      return Number(shopOf(e).funds) || 0;
    }
    const items = invOf(e)?.items || [];
    let total = moneyTotal(items);
    if (!total && seed && !e.walletSeeded && room.state.settings?.economy?.npcMoney !== false) {
      const amount = npcPurse(e, cur(room));
      const ch = { walletSeeded: true };
      if (amount > 0) ch.inventory = { ...(e.inventory || { slots: 12 }), slots: Math.max(Number(e.inventory?.slots) || 12, items.length + 3), items: [...items, ...coinsFor(amount, cur(room)).items.map(x => normItem(x, () => newId('it')))] };
      applyEntityChanges(SYS, room, sceneId, e, ch);
      total = moneyTotal(invOf(e)?.items || []);
    }
    return total;
  }
  /** Tira `amount` do NPC/loja (lança erro se não tiver). */
  function charge(room, sceneId, e, amount) {
    if (e.kind === 'prop') {
      const have = funds(room, sceneId, e);
      if (have + 1e-6 < amount) throw new Error(`${shopOf(e)?.name || e.name || 'A loja'} não tem dinheiro suficiente (tem ${formatValue(have, cur(room))}).`);
      applyEntityChanges(SYS, room, sceneId, e, { 'interact.shop.funds': Math.round((have - amount) * 100) / 100 });
      return;
    }
    const la = api.invLink?.actorOf(room, e); // V7: NPC com ficha → carteira da ficha
    if (la) { if (!api.invLink.pay(room, la, amount)) throw new Error(`${e.name || 'O NPC'} não tem dinheiro suficiente (tem ${formatValue(api.invLink.total(room, la), cur(room))}).`); return; }
    const inv = invOf(e) || { items: [] };
    const next = payFromItems(inv.items, amount, cur(room));
    if (!next) throw new Error(`${e.name || 'O NPC'} não tem dinheiro suficiente (tem ${formatValue(moneyTotal(inv.items), cur(room))}).`);
    I().commit(room, sceneId, e.id, next.map(x => normItem(x, () => newId('it'))));
  }
  /** Dá `amount` ao NPC/loja (compras na loja). */
  function credit(room, sceneId, e, amount) {
    if (!(amount > 0) || !e) return;
    if (e.kind === 'prop') { if (shopOf(e)) applyEntityChanges(SYS, room, sceneId, e, { 'interact.shop.funds': Math.round(((Number(shopOf(e).funds) || 0) + amount) * 100) / 100 }); return; }
    const la = api.invLink?.actorOf(room, e);
    if (la) { api.invLink.add(room, la, amount); return; } // V7: NPC com ficha → carteira da ficha
    for (const c of coinsFor(amount, cur(room)).items) { try { I().add(room, sceneId, e.id, c); } catch { /* sem espaço: o dinheiro se perde */ } }
  }

  /** Carteira de quem joga: moedas da ficha (D&D/T20/campo de dinheiro) ou dinheiro no inventário do token. */
  function tokenWallet(room, sceneId, tok) {
    const actor = tok?.actorId ? room.state.actors[tok.actorId] : null;
    const c = cur(room);
    const sys = actor?.systemId || room.state.settings?.defaultSystem;
    const m = actor ? MONEY[sys] : null;
    const getP = (o, p) => p.split('.').reduce((x, k) => x?.[k], o);
    const setP = (o, p, v) => { const ks = p.split('.'); let x = o; for (const k of ks.slice(0, -1)) x = (x[k] ||= {}); x[ks[ks.length - 1]] = v; };
    // V8 (1.3e): token com ficha → SEMPRE a carteira única (api.invLink: campos de moeda da ficha + notas/moedas do inventário,
    // o mesmo que a mochila do token espelha). Os ramos abaixo só valem sem o inventário único.
    if (actor && api.invLink) {
      const L = api.invLink;
      return { where: L.moneyFields(room, actor).length ? 'ficha' : 'inventário', total: () => L.total(room, actor), add: amount => L.add(room, actor, amount), pay: amount => L.pay(room, actor, amount) };
    }
    if (actor && m?.coins) {
      const base = m.base;
      return {
        where: 'ficha',
        total: () => Object.entries(m.coins).reduce((s, [k, v]) => s + (Number(getP(actor.data, `${base}.${k}`)) || 0) * v * 100, 0),
        add(amount) {
          const before = clone(actor);
          actor.data ||= {};
          for (const it of coinsFor(amount, 'dnd').items) { const k = it.data.coin; setP(actor.data, `${base}.${k}`, (Number(getP(actor.data, `${base}.${k}`)) || 0) + it.qty); }
          scheduleSave(room);
          sendActorChange(room, before, actor, { [`data.${base}`]: getP(actor.data, base) });
        },
      };
    }
    const path = actor ? (m?.path || MONEY_KEYS.find(k => typeof actor.data?.[k] === 'number') || null) : null;
    if (actor && path) {
      const per = m?.path ? 100 : CURRENCIES[c].per; // tibares ≈ po; campo genérico na moeda da mesa
      return {
        where: 'ficha',
        total: () => (Number(getP(actor.data, path)) || 0) * per,
        add(amount) {
          const before = clone(actor);
          setP(actor.data ||= {}, path, Math.round(((Number(getP(actor.data, path)) || 0) + amount / per) * 100) / 100);
          scheduleSave(room);
          sendActorChange(room, before, actor, { [`data.${path}`]: getP(actor.data, path) });
        },
      };
    }
    // V7 (9/10): token com ficha → dinheiro do inventário único (linhas da ficha; não esbarra nos slots da mochila)
    if (actor && api.invLink) return { where: 'inventário', total: () => api.invLink.total(room, actor), add: amount => api.invLink.add(room, actor, amount), pay: amount => api.invLink.pay(room, actor, amount) };
    return {
      where: 'inventário',
      total: () => moneyTotal(invOf(tok)?.items || []),
      add(amount) { for (const it of coinsFor(amount, c).items) I().add(room, sceneId, tok.id, it); },
      pay(amount) { const next = payFromItems(invOf(tok)?.items || [], amount, c); if (!next) return false; I().commit(room, sceneId, tok.id, next.map(x => normItem(x, () => newId('it')))); return true; },
    };
  }

  // ---------------------------------------------------------------- 113: vender ao NPC
  handlers['npc.funds'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const e = sc.entities[msg.entityId];
    if (!e || !isTrader(room, e) || (!isGM(client) && !canSeeEntity(client, e))) throw new Error('Ninguém para negociar');
    const total = funds(room, msg.sceneId, e);
    const c = cur(room);
    return { total, text: formatValue(total, c), currency: c, rate: room.state.settings?.economy?.sellRate ?? 0.5 };
  };

  // V8 (1.3d): NINGUÉM é forçado a vender — a venda do jogador a um NPC/loja só acontece depois que o MESTRE aceita
  // (pedido na fila de shops.js → mestre recebe `sell.request` e responde com shop.decide). Mestre vende direto.
  // `approved` = o mestre já aceitou: refaz a validação (item ainda existe, NPC ainda tem dinheiro) sem exigir
  // proximidade/visão de novo.
  handlers['npc.sell'] = (client, room, msg) => sellImpl(client, room, msg, false);

  function sellImpl(client, room, msg, approved) {
    const sc = sceneOf(room, msg.sceneId);
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Escolha o seu personagem');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este token');
    if (!isGM(client) && api.isDeadToken?.(room, tok)) throw new Error('Personagem morto não negocia');
    const npc = sc.entities[msg.targetId];
    if (!npc || npc.id === tok.id || !isTrader(room, npc) || (!isGM(client) && !approved && !canSeeEntity(client, npc))) throw new Error('Ninguém para negociar');
    if (npc.kind === 'token' && (api.isDeadTok || api.isDeadToken)?.(room, npc)) throw new Error(`${npc.name || 'O NPC'} não pode negociar agora`);
    if (!isGM(client) && !approved && npc.kind === 'token' && npc.disposition === 'hostile') throw new Error(`${npc.name || 'O NPC'} não quer negociar com você`);
    if (!isGM(client) && !approved && dist(tok.position, npc.position) > (npc.kind === 'prop' ? 4.5 : 3.5)) throw new Error('Chegue mais perto para negociar');
    // de onde sai o item: mochila do token (padrão) ou a ficha dele
    const fromRef = msg.from && msg.from !== tok.id ? String(msg.from) : tok.id;
    if (fromRef !== tok.id && !(fromRef.startsWith('actor:') && fromRef.slice(6) === tok.actorId)) throw new Error('Venda itens do seu personagem');
    const from = I().resolve(room, msg.sceneId, fromRef);
    if (from.type === 'actor' && !isGM(client) && !ownsActor(client, from.actor)) throw new Error('Essa ficha não é sua');
    const src = I().read(from).items.find(x => x.id === msg.itemId);
    if (!src) throw new Error('O item já não está aí');
    if (isMoney(src)) throw new Error('Isso já é dinheiro 🙂');
    const qty = Math.max(1, Math.min(src.qty || 1, Math.round(Number(msg.qty) || 1)));
    const c = cur(room);
    const price = sellPrice(src, c, room.state.settings, qty);
    if (!(price > 0)) throw new Error(`Ninguém paga nada por ${src.name}`);
    // o NPC precisa ter o dinheiro (e espaço para o item)
    const have = funds(room, msg.sceneId, npc);
    if (have + 1e-6 < price) throw new Error(`${npc.kind === 'prop' ? shopOf(npc)?.name || npc.name || 'A loja' : npc.name || 'O NPC'} não tem dinheiro para isso (tem ${formatValue(have, c)}; pede ${formatValue(price, c)}).`);
    const npcName = npc.kind === 'prop' ? shopOf(npc)?.name || npc.name || 'a loja' : npc.name || 'um NPC';
    if (!isGM(client) && !approved) {
      // jogador: fila do mestre (nada sai do inventário até ele aceitar)
      const label = `${qty > 1 ? qty + '× ' : ''}${src.icon || ''} ${src.name}`.replace(/\s+/g, ' ').trim();
      const text = formatValue(price, c);
      const buyer = client;
      const reqId = api.shops?.queue?.(room, { kind: 'sell', label, who: tok.name || client.user.name, price: text, shopName: npcName, userId: client.user.id, actorId: tok.actorId || null }, (gmClient, approve) => {
        const tell = (ok, note) => { if ([...room.clients].includes(buyer)) api.send?.(buyer, { t: 'sell.result', approved: ok, label, price: text, shopName: npcName, note: note || null }); };
        if (!approve) { tell(false); postSystem(room, `💰 O mestre recusou a venda de ${label} de ${tok.name || 'alguém'} para ${npcName}.`); return { ok: true }; }
        try {
          if (![...room.clients].includes(buyer)) throw new Error('O jogador saiu da mesa');
          const r = sellImpl(buyer, room, msg, true);
          tell(true);
          return { ok: true, price: r.price };
        } catch (err) { tell(false, err.message); throw err; }
      });
      if (!reqId) throw new Error('Venda indisponível agora');
      return { ok: true, pending: true, text: 'aguardando o mestre aceitar', price, requestId: reqId };
    }
    let moved = I().take(client, room, from, src.id, qty);
    if (from.type === 'entity') moved = I().unequipIfGear(client, room, from, src.id, moved);
    const { slot, ...item } = moved;
    if (npc.kind === 'token') {
      try { I().add(room, msg.sceneId, npc.id, item); }
      catch { const inv = invOf(npc) || { slots: 12, items: [] }; applyEntityChanges(SYS, room, msg.sceneId, npc, { 'inventory.slots': Math.min(60, (inv.slots || 12) + 2) }); try { I().add(room, msg.sceneId, npc.id, item); } catch { /* vendedor sem espaço: o item some no estoque */ } }
    } else if (shopOf(npc)) {
      // loja de balcão: o item vira mercadoria (por um preço de revenda)
      const shop = shopOf(npc);
      const resale = Math.max(1, Math.round(unitValue(item, c) / (CURRENCIES[c].medieval ? 100 : 1) * 100) / 100);
      const list = [...(shop.items || [])];
      const same = list.find(x => x.name === item.name && x.fromPlayers);
      if (same) same.stock = (Number(same.stock) > 0 ? Number(same.stock) : 0) + qty;
      else list.push({ id: newId('si'), name: item.name, icon: item.icon || '📦', price: resale, cat: 'Usados', stock: qty, fromPlayers: true, item: { ...item, qty: 1 } });
      applyEntityChanges(SYS, room, msg.sceneId, npc, { 'interact.shop.items': list });
    }
    charge(room, msg.sceneId, npc, price);
    const w = tokenWallet(room, msg.sceneId, tok);
    w.add(price);
    const label = `${qty > 1 ? qty + '× ' : ''}${src.icon || ''} ${src.name}`.replace(/\s+/g, ' ').trim();
    postSystem(room, `💰 ${tok.name || 'Alguém'} vendeu ${label} para ${npcName} por ${formatValue(price, c)}${approved && !isGM(client) ? ' (aceito pelo mestre)' : ''}.`, client.user.id);
    return { ok: true, price, text: formatValue(price, c), where: w.where, left: funds(room, msg.sceneId, npc, { seed: false }) };
  }

  handlers['npc.wallet'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const e = sc.entities[msg.entityId];
    if (!e) throw new Error('Não encontrado');
    const amount = Math.max(0, Math.round(Number(msg.amount) || 0));
    if (e.kind === 'prop') { if (!shopOf(e)) throw new Error('Isso não é uma loja'); applyEntityChanges(client, room, msg.sceneId, e, { 'interact.shop.funds': amount }); return { ok: true }; }
    if (e.kind !== 'token') throw new Error('Escolha um token');
    const items = (invOf(e)?.items || []).filter(x => !isMoney(x));
    const coins = coinsFor(amount, cur(room)).items.map(x => normItem(x, () => newId('it')));
    applyEntityChanges(client, room, msg.sceneId, e, { walletSeeded: true, inventory: { ...(e.inventory || {}), slots: Math.max(Number(e.inventory?.slots) || 12, items.length + coins.length), items: [...items, ...coins] } });
    return { ok: true };
  };

  handlers['npc.seedMoney'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sc = sceneOf(room, msg.sceneId);
    const ids = Array.isArray(msg.ids) && msg.ids.length ? msg.ids : Object.keys(sc.entities);
    let n = 0;
    for (const id of ids.slice(0, 2000)) {
      const e = sc.entities[id];
      if (!e || !isNpc(room, e) || moneyTotal(invOf(e)?.items || []) > 0) continue;
      const amount = npcPurse(e, cur(room));
      if (!amount) continue;
      const items = invOf(e)?.items || [];
      applyEntityChanges(client, room, msg.sceneId, e, { walletSeeded: true, inventory: { ...(e.inventory || {}), slots: Math.max(Number(e.inventory?.slots) || 12, items.length + 3), items: [...items, ...coinsFor(amount, cur(room)).items.map(x => normItem(x, () => newId('it')))] } });
      n++;
    }
    return { ok: true, n };
  };

  api.economy = { currency: cur, funds, charge, credit, tokenWallet, isNpc, isTrader, COINS };
}
