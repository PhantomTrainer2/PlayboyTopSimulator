// Lojas e móveis (pacote G) no cliente:
//   - móveis que abrem (interact.type 'storage'): janela de itens (pegar/guardar → inventário da ficha), sons
//   - lojas (prop interact.type 'shop' ou token com `shop`): janela de compra por categoria, preço na moeda
//     do sistema, pedido ao mestre quando o sistema não tem dinheiro; cabeleireiro e loja de roupas mudam o
//     visual do token (receita do personagem criado: app.characters/doll se existir, senão a folha 2D)
//   - app.shops, app.furniture (para o pacote B: esconder no guarda-roupa, trocar de roupa)
import { h, clear, openWindow, closeWindow, isWindowOpen, modal, prompt } from '../ui/dom.js';
import { inventoryPath } from '../ui/chest.js';
import { FURNITURE, FURNITURE_LABELS } from '../engine/generators.js';
import { SHOPS, MENUS, MONEY, MONEY_KEYS, shopData } from '../build/catalog.js';
import { MEDIA_TYPES } from '../engine/entities/tokenView.js';
import { playG, warmSounds } from '../build/sounds.js';

/** Som de abrir/fechar por tipo de móvel (build/sounds.js). */
const FURN_SOUND = { wardrobe: 'furn-wardrobe', cabinet: 'furn-cabinet', drawer: 'furn-drawer', fridge: 'furn-fridge', freezer: 'furn-freezer', locker: 'furn-locker', coffin: 'furn-coffin', microwave: 'furn-microwave', washer: 'furn-cabinet', oven: 'furn-cabinet', bin: 'furn-bin', safe: 'furn-safe', crate: 'furn-crate' };

const MEDIA_DOLL = () => !!MEDIA_TYPES.doll;

const shopOf = e => (e?.kind === 'token' ? e.shop : e?.interact?.type === 'shop' ? e.interact.shop : null);

export function install(app) {
  const st = app.store;
  const myActors = () => Object.values(st.state.actors || {}).filter(a => !a.stub && (st.isGM || (a.ownerIds || []).includes(st.user.id)));
  const preferredActor = () => {
    const mine = myActors();
    const sel = app.interaction.selectedEntities().find(e => e.kind === 'token' && e.actorId && mine.some(a => a.id === e.actorId));
    if (sel) return sel.actorId;
    const f = app.cameras.followTarget?.e;
    if (f?.actorId && mine.some(a => a.id === f.actorId)) return f.actorId;
    const tok = st.myTokens().find(t => t.actorId);
    return tok?.actorId || mine[0]?.id || null;
  };
  const tokenOfActor = actorId => {
    const sel = app.interaction.selectedEntities().find(e => e.kind === 'token' && (!actorId || e.actorId === actorId));
    if (sel) return sel;
    const f = app.cameras.followTarget?.e;
    if (f?.kind === 'token' && (!actorId || f.actorId === actorId)) return f;
    return Object.values(st.scene?.entities || {}).find(e => e.kind === 'token' && actorId && e.actorId === actorId && st.ownsEntity(e)) || st.myTokens()[0] || null;
  };
  // V9 (1.5b): quem compra é o PERSONAGEM QUE AGE (token selecionado/seguido), como no furto: fichas minhas, tokens meus
  // (inclusive de ficha que não é minha) e token sem ficha (a mochila do token). Cada opção = { key, actorId, tokenId, label }.
  const actingToken = () => {
    const sel = app.interaction.selectedEntities().find(e => e.kind === 'token' && st.ownsEntity(e));
    if (sel) return sel;
    const f = app.cameras.followTarget?.e;
    return f?.kind === 'token' && st.ownsEntity(f) ? f : null;
  };
  /** Token (meu) da ficha, na cena que estou vendo: o selecionado/seguido primeiro. */
  const ownTokenOfActor = actorId => {
    const a = actingToken();
    if (a && a.actorId === actorId) return a;
    return Object.values(st.scene?.entities || {}).find(e => e.kind === 'token' && e.actorId === actorId && st.ownsEntity(e)) || null;
  };
  function buyerList() {
    const list = [], seen = new Set();
    const add = (actorId, tok, label) => { const key = actorId || 'tok:' + tok.id; if (seen.has(key)) return; seen.add(key); list.push({ key, actorId: actorId || null, tokenId: tok?.id || null, label }); };
    for (const a of myActors()) add(a.id, ownTokenOfActor(a.id), a.name);
    const act = actingToken();
    if (act) add(act.actorId || null, act, act.name + (act.actorId ? '' : ' (sem ficha)'));
    for (const t of st.isGM ? [] : st.myTokens()) add(t.actorId || null, t, t.name + (t.actorId ? '' : ' (sem ficha)'));
    return list;
  }
  const actorOnly = () => ({ actorId: null, tokenId: null });
  /** Padrão: o token selecionado/seguido; senão o meu token mais perto de quem vende (é quem foi até a loja); senão o primeiro. */
  const preferredBuyer = (list, vend = null) => {
    const act = actingToken();
    const hit = act && list.find(b => (act.actorId ? b.actorId === act.actorId : b.tokenId === act.id));
    if (hit) return hit.key;
    if (vend?.position) {
      let best = null;
      for (const b of list) {
        const t = b.tokenId ? st.entity(b.tokenId) : null;
        if (!t) continue;
        const d = Math.hypot(t.position[0] - vend.position[0], t.position[2] - vend.position[2]) + Math.abs((t.position[1] || 0) - (vend.position[1] || 0)) * 2;
        if (!best || d < best.d) best = { d, key: b.key };
      }
      if (best) return best.key;
    }
    const pa = preferredActor();
    return (list.find(b => b.actorId && b.actorId === pa) || list[0])?.key || null;
  };
  const inventoryOf = (actor, path) => { let c = actor?.data; for (const p of path.split('.')) c = c?.[p]; return Array.isArray(c) ? c : []; };

  // ---------------------------------------------------------------- móveis
  const furnitureInfo = e => {
    if (e?.kind !== 'prop') return null;
    const id = String(e.primitive || '').replace(/^pack:/, '');
    const f = FURNITURE[id];
    if (!f && e.interact?.type !== 'storage') return null;
    const kind = e.interact?.furniture || f?.kind || 'cabinet';
    return { kind, label: FURNITURE_LABELS[kind] || 'Móvel', storage: e.interact?.type === 'storage', open: e.interact?.state === 'open', locked: !!e.interact?.locked, hideSpot: !!(e.interact?.hideSpot ?? f?.hide), clothes: !!(e.interact?.clothes ?? f?.clothes), items: (e.inventory?.items || e.interact?.items || []).length, slots: e.inventory?.slots || null };
  };
  app.furniture = {
    info: furnitureInfo,
    open: id => app.store.interact(id, 'open'),
    close: id => app.store.interact(id, 'close'),
    showItems: id => (app.inventory?.open ? app.inventory.open(id, { lid: false }) : openStorage(id)),
  };
  warmSounds(Object.values(FURN_SOUND).flatMap(s => [s + '-open', s + '-close']));

  function openStorage(entityId) {
    const wid = 'storage-' + entityId;
    const body = h('div.chest-win');
    let actorId = preferredActor();
    const render = () => {
      const e = st.entity(entityId);
      if (!e || e.interact?.type !== 'storage') { closeWindow(wid); return; }
      clear(body);
      const info = furnitureInfo(e);
      const items = e.inventory?.items || e.interact.items || [];
      const open = e.interact.state === 'open';
      const actors = myActors();
      const actor = st.actor(actorId);
      if (!open && !st.isGM) body.append(h('p.hint', `🔒 ${info.label} está fechado — abra (duplo clique) para ver o que tem dentro.`));
      body.append(h('label.form-row', h('span.form-label', 'Ficha'), actors.length ? h('select', { onchange: ev => { actorId = ev.target.value; render(); } }, actors.map(a => h('option', { value: a.id, selected: a.id === actorId }, a.name))) : h('span.hint', 'Você não tem ficha — peça ao mestre.')));
      body.append(h('div.form-section', `🧺 Dentro (${items.length})`));
      if (!items.length) body.append(h('div.empty', 'Vazio.'));
      for (const it of items) {
        const q = Number(it.qtd ?? it.qty ?? 1) || 1;
        body.append(h('div.chest-item', h('span.chest-icon', it.icon || '📦'), h('div.chest-info', h('b', it.name || 'Item'), q > 1 ? h('span.hint', ` ×${q}`) : null, it.description ? h('div.hint', it.description) : null),
          (open || st.isGM) && actor ? h('button.mini', { onclick: () => take(it, q > 1 ? null : 1) }, '✋ Pegar') : null,
          (open || st.isGM) && actor && q > 1 ? h('button.mini', { onclick: () => take(it, 1) }, '1') : null,
          st.isGM ? h('button.mini.danger', { onclick: () => st.updateEntity(entityId, e.inventory ? { 'inventory.items': items.filter(x => x.id !== it.id) } : { 'interact.items': items.filter(x => x.id !== it.id) }) }, '🗑') : null));
      }
      if ((open || st.isGM) && actor) {
        const path = inventoryPath(app, actor);
        const inv = inventoryOf(actor, path).filter(x => x && x.name);
        if (inv.length) {
          const pick = h('select', inv.map(x => h('option', { value: x.id }, `${x.name}${(x.qtd ?? 1) > 1 ? ' ×' + x.qtd : ''}`)));
          body.append(h('div.form-section', '🎒 Guardar'), h('div.panel-toolbar', pick, h('button', { onclick: () => app.socket.request('storage.put', { sceneId: st.viewSceneId, entityId, itemId: pick.value, actorId, path }).catch(err => app.toast(err.message, 'error')) }, 'Guardar')));
        }
      }
      if (st.isGM) {
        const name = h('input', { placeholder: 'Item (ex.: Lanterna)' }), icon = h('input', { placeholder: '🔦', maxlength: 4, style: { width: '44px' } }), qtd = h('input', { type: 'number', min: 1, value: 1, style: { width: '56px' } });
        const slots = h('input', { type: 'number', min: 1, max: 200, value: e.inventory?.slots || 12, style: { width: '60px' }, title: 'Espaços do móvel', onchange: ev => app.socket.request('storage.slots', { sceneId: st.viewSceneId, entityId, slots: +ev.target.value }).catch(err => app.toast(err.message, 'error')) });
        body.append(h('div.form-section', '➕ Colocar item (mestre)'), h('div.panel-toolbar', icon, name, qtd, h('button.primary', { onclick: () => { if (!name.value.trim()) return; const it = { id: 'si' + Math.random().toString(36).slice(2, 9), kind: 'generic', name: name.value.trim(), icon: icon.value.trim(), qty: Number(qtd.value) || 1 }; st.updateEntity(entityId, e.inventory ? { 'inventory.items': [...items, it] } : { inventory: { slots: 12, items: [...items, it] } }); } }, 'Adicionar')),
          h('label.form-row', h('span.form-label', 'Espaços'), slots),
          h('div.panel-toolbar', h('button.mini', { onclick: () => app.interaction.interactWith(e, e.interact.locked ? 'unlock' : 'lock') }, e.interact.locked ? '🔓 Destrancar' : '🔒 Trancar'), h('button.mini', { onclick: () => app.openLinks(entityId) }, `🔗 Vínculos (${e.interact.links?.length || 0})`)));
      }
    };
    const take = (it, qtd) => app.socket.request('storage.take', { sceneId: st.viewSceneId, entityId, itemId: it.id, actorId, tokenId: ownTokenOfActor(actorId)?.id || null, qtd, path: inventoryPath(app, st.actor(actorId)) }).then(() => app.audio?.playOneShot('pickup', { volume: 0.6 })).catch(err => app.toast(err.message, 'error'));
    if (isWindowOpen(wid)) { render(); return; }
    const e0 = st.entity(entityId);
    const onE = (sid, e) => { if (e?.id === entityId) render(); };
    const onA = a => { if (a?.id === actorId) render(); };
    openWindow(wid, { title: `🧺 ${e0?.name || 'Móvel'}`, content: body, width: 380, onClose: () => { st.off('entity.updated', onE); st.off('actor.updated', onA); } });
    st.on('entity.updated', onE); st.on('actor.updated', onA);
    render();
  }

  // abrir/fechar: som próprio de cada móvel (geladeira, gaveta, guarda-roupa, cofre…) em 3D para todos;
  // quem abriu vê os itens (janela do pacote de inventário; a antiga só sem ele)
  st.on('entity.updated', (sid, e, ch) => {
    if (!ch || !('interact.state' in ch) || e?.interact?.type !== 'storage' || sid !== st.viewSceneId) return;
    const base = FURN_SOUND[e.interact.furniture] || 'furn-cabinet';
    const p = e.position;
    playG(app, `${base}-${e.interact.state === 'open' ? 'open' : 'close'}`, { position: [p[0], (p[1] || 0) + 0.8, p[2]], volume: 0.8 });
  });
  st.on('interact', m => {
    const e = st.entity(m.entityId, m.sceneId);
    if (m.by !== st.user.id || m.linked || !e) return;
    if (e.interact?.type === 'storage') {
      if (m.result === 'locked') app.toast('🔒 Está trancado.', 'info');
      else if (!app.inventory?.open && e.interact.state === 'open' && ((e.inventory?.items || e.interact.items)?.length || st.isGM)) openStorage(e.id);
    }
    if (e.interact?.type === 'shop' && m.result === 'shop') openShop(e.id);
  });

  // ---------------------------------------------------------------- moeda
  function currencyOf(actor, shop, tok = null) {
    const sys = actor?.systemId || st.state.settings?.defaultSystem;
    if (!actor && tok && app.economy?.walletText?.(null, tok)) return { unit: shop?.currency || (shop?.style === 'medieval' ? 'po' : 'R$'), ok: true }; // V9: token sem ficha com dinheiro na mochila
    if (shop?.moneyPath) return { unit: shop.currency || '$', ok: true };
    if (MONEY[sys]) return { unit: MONEY[sys].unit, ok: true };
    if (actor && MONEY_KEYS.some(k => typeof actor.data?.[k] === 'number')) return { unit: shop?.currency || '$', ok: true };
    if (actor && app.economy?.walletText?.(actor)) return { unit: shop?.currency || (shop?.style === 'medieval' ? 'po' : 'R$'), ok: true }; // V5: dinheiro no inventário
    return { unit: shop?.currency || (shop?.style === 'medieval' ? 'moedas' : 'R$'), ok: false };
  }
  function walletText(actor, tok = null) {
    const sys = actor?.systemId || st.state.settings?.defaultSystem;
    const m = MONEY[sys], d = actor?.data || {};
    if (m?.coins) return Object.keys(m.coins).map(k => `${Number(d[m.base]?.[k]) || 0} ${k}`).join(' · ');
    if (m?.path) return `${Number(d[m.path]) || 0} ${m.unit}`;
    const k = MONEY_KEYS.find(x => typeof d[x] === 'number');
    return k ? `${d[k]} (${k})` : (app.economy?.walletText?.(actor, tok) || 'sem campo de dinheiro — o mestre aprova');
  }

  // ---------------------------------------------------------------- visual (cabelo/roupa)
  async function applyLook(token, look) {
    if (!token) { app.toast('Selecione o seu token para mudar o visual.', 'info'); return false; }
    const media = token.media || {};
    const recipe = media.recipe;
    if (!recipe) { app.toast('💈 O token usa uma imagem comum — o novo visual fica registrado só no chat.', 'info', 6000); return false; }
    const next = structuredClone(recipe);
    if (look.style) next.hair = { ...(next.hair || {}), style: look.style };
    if (look.color) next.hair = { ...(next.hair || {}), color: look.color };
    if (look.facialHair) next.facialHair = look.facialHair;
    if (look.outfit) next.outfit = { ...(next.outfit || {}), ...look.outfit };
    try {
      if (media.type === 'doll') {
        // personagem do pacote A (receita v2: hair.{style,color,facial}, clothes.{slot:{id,color}})
        const C = app.characters?.applyOutfit ? app.characters : await import('../characters/catalog.js').catch(() => ({}));
        const patch = look.style ? { hair: { style: look.style } } : look.color ? { hair: { color: look.color } } : look.facialHair ? { hair: { facial: look.facialHair } } : look.clothes ? { clothes: look.clothes } : look.outfit ? { clothes: look.outfit } : null;
        const rec = C.applyOutfit ? C.applyOutfit(recipe, patch) : { ...recipe, ...(patch?.hair ? { hair: { ...(recipe.hair || {}), ...patch.hair } } : {}), ...(patch?.clothes ? { clothes: { ...(recipe.clothes || {}), ...patch.clothes } } : {}) };
        await st.updateEntity(token.id, { 'media.recipe': rec, ...(look.outfitId ? { outfit: look.outfitId } : {}) });
      } else {
        app.toast('✂️ Redesenhando o personagem…', 'info');
        const { buildCharacterMedia } = await import('../ui/charCreator.js');
        const m = await buildCharacterMedia(app, app.characters?.normalize ? app.characters.normalize(next) : next);
        await st.updateEntity(token.id, { media: m });
      }
      app.vfx?.spawn?.('magic', { position: [token.position[0], token.position[1] + 1.2, token.position[2]], scale: 0.5 });
      return true;
    } catch (err) { app.toast('Não consegui mudar o visual: ' + err.message, 'error'); return false; }
  }
  const lookOf = item => (item.service === 'hair' ? { style: item.style } : item.service === 'dye' ? { color: item.color } : item.service === 'beard' ? { facialHair: item.facialHair } : item.clothes ? { clothes: item.clothes } : item.outfit ? { outfit: item.outfit, outfitId: item.outfitId } : null);

  // ---------------------------------------------------------------- loja
  /** Mesa/balcão mais próximo do comprador (onde o prato aparece). */
  function serveSpot(shopEnt, token) {
    const p = token?.position || shopEnt.position;
    let best = null;
    for (const e of Object.values(st.scene?.entities || {})) {
      if (e.kind !== 'prop' || !/table|mesa|counter|balc|bar|sushi|buffet/i.test(`${e.primitive} ${e.name}`)) continue;
      if (Math.abs((e.position[1] || 0) - (p[1] || 0)) > 1.2) continue;
      const d = Math.hypot(e.position[0] - p[0], e.position[2] - p[2]);
      if (d < 4 && (!best || d < best.d)) best = { e, d };
    }
    const t = best?.e || shopEnt;
    const top = /low-table/.test(t.primitive) ? 0.4 : /table|mesa/i.test(`${t.primitive}`) ? 0.78 : /sushi|bar-counter|tavern-bar/.test(t.primitive) ? 1.04 : 1.0;
    return [+(t.position[0] + (Math.random() - 0.5) * 0.4).toFixed(3), +((t.position[1] || 0) + top).toFixed(3), +(t.position[2] + (Math.random() - 0.5) * 0.3).toFixed(3)];
  }

  /** `who` = { actorId, tokenId } (buyerList) ou só o id da ficha (chamadas antigas). `takeaway`: prato → mochila (true) ou mesa (false). */
  async function buy(entityId, item, who, qtd = 1, { takeaway = null } = {}) {
    const e = st.entity(entityId);
    const b = typeof who === 'object' && who ? who : { actorId: who || null, tokenId: null };
    const actor = st.actor(b.actorId);
    const token = (b.tokenId && st.entity(b.tokenId)) || tokenOfActor(b.actorId);
    try {
      const r = await app.socket.request('shop.buy', { sceneId: st.viewSceneId, entityId, itemId: item.id, actorId: b.actorId, tokenId: b.tokenId || null, qtd, takeaway, path: actor ? inventoryPath(app, actor) : null, at: item.spawn ? serveSpot(e, token) : null });
      if (r?.pending) { app.toast('🧾 Pedido enviado ao mestre (este sistema não tem dinheiro na ficha).', 'info', 6000); return r; }
      app.audio?.playOneShot('pickup', { volume: 0.6 });
      // V9 (1.5b): confirmação que o jogador vê (antes só tocava um som): onde o item foi parar e quanto custou
      const paid = r?.paid ? ` (−${r.paid} ${r.unit})` : '';
      if (r?.delivered === 'bag') app.toast(`🎒 ${r.label || item.name} entrou na mochila${r.to ? ' de ' + r.to : ''}${paid}.`, 'ok', 4000);
      else if (r?.delivered === 'table') app.toast(`🍽️ ${r.label || item.name} foi servido na mesa${paid}. Quer levar na mochila? Use "🎒 Levar".`, 'ok', 5000);
      else if (r?.paid) app.toast(`🛍️ ${r.label || item.name} pago${paid}.`, 'ok', 3000);
      const look = lookOf(item);
      if (look && (item.service || item.outfit || item.clothes)) await applyLook(token, look);
      return r;
    } catch (err) { app.toast(err.message, 'error', 6000); return null; }
  }

  function openShop(entityId) {
    const wid = 'shop-' + entityId;
    const body = h('div.chest-win');
    let buyerKey = null, cat = '', editing = false; // V9 (1.5b): buyerKey = opção de buyerList() (ficha e/ou token que age)
    const render = () => {
      const e = st.entity(entityId);
      const shop = shopOf(e);
      if (!shop) { closeWindow(wid); return; }
      clear(body);
      const buyers = buyerList();
      if (!buyers.some(b => b.key === buyerKey)) buyerKey = preferredBuyer(buyers, e);
      const buyer = buyers.find(b => b.key === buyerKey) || null;
      const actor = st.actor(buyer?.actorId);
      const btok = buyer?.tokenId ? st.entity(buyer.tokenId) : null;
      const cur = currencyOf(actor, shop, btok);
      body.append(h('div.form-row', h('span.form-label', 'Quem compra'), buyers.length ? h('select', { onchange: ev => { buyerKey = ev.target.value; render(); } }, buyers.map(b => h('option', { value: b.key, selected: b.key === buyerKey }, b.label))) : h('span.hint', 'Você não tem personagem — peça ao mestre.')),
        ...(buyer ? [h('div.hint', `💰 ${actor ? walletText(actor, btok) : (app.economy?.walletText?.(null, btok) || 'dinheiro da mochila')}`)] : [])); // append(null) escreveria "null"
      if (app.economy?.openSell) body.append(h('div.panel-toolbar', h('button.mini', { title: 'Vender itens da sua mochila para esta loja (V5)', onclick: () => app.economy.openSell(entityId) }, '💰 Vender itens aqui')));
      if (!cur.ok && !shop.free) body.append(h('p.hint', '🧾 Este sistema não tem campo de dinheiro: a compra vai para o mestre aprovar.'));
      const dine = shop.kind === 'restaurant'; // V9 (1.5b): restaurante serve na mesa; lanchonete/padaria/loja entrega na mochila
      if (shop.kind === 'barber') body.append(h('div.panel-toolbar', h('button.primary', { onclick: () => { const list = (shop.items || []).filter(x => x.service === 'hair' || x.service === 'dye'); const pick = list[Math.floor(Math.random() * list.length)]; if (pick) { app.toast(`💈 ${e.name || 'O cabeleireiro'} escolheu: ${pick.name}!`, 'ok'); buy(entityId, pick, actorId); } } }, '🎲 Deixar o(a) cabeleireiro(a) escolher')));
      const items = shop.items || [];
      const cats = [...new Set(items.map(x => x.cat || 'Itens'))];
      if (cats.length > 1) body.append(h('div.chip-row', ['', ...cats].map(c => h('button.chip' + (c === cat ? '.active' : ''), { onclick: () => { cat = c; render(); } }, c || 'Tudo'))));
      for (const it of items.filter(x => !cat || (x.cat || 'Itens') === cat)) {
        const out = typeof it.stock === 'number' && it.stock >= 0 && it.stock <= 0;
        if (editing && st.isGM) {
          const price = h('input', { type: 'number', min: 0, step: 0.01, value: it.price ?? 0, style: { width: '70px' }, onchange: ev => save({ ...it, price: Number(ev.target.value) || 0 }) });
          const stock = h('input', { type: 'number', min: -1, value: it.stock ?? -1, style: { width: '56px' }, title: 'Estoque (-1 = infinito)', onchange: ev => save({ ...it, stock: Number(ev.target.value) }) });
          body.append(h('div.chest-item', h('span.chest-icon', it.icon || '📦'), h('div.chest-info', h('b', it.name)), price, stock, h('button.mini.danger', { onclick: () => saveAll(items.filter(x => x.id !== it.id)) }, '🗑')));
        } else {
          body.append(h('div.chest-item', h('span.chest-icon', it.icon || '📦'),
            h('div.chest-info', h('b', it.name), h('div.hint', `${it.price ? `${it.price} ${cur.unit}` : 'grátis'}${typeof it.stock === 'number' && it.stock >= 0 ? ` · estoque ${it.stock}` : ''}${it.spawn ? (dine ? ' · servido na mesa' : ' · vai para a mochila') : it.service ? ' · serviço' : ''}`)),
            h('button.mini' + (out ? '' : '.primary'), { disabled: out, onclick: () => buy(entityId, it, buyer || actorOnly(), 1, {}) }, out ? 'Esgotado' : it.service ? (it.service === 'room' ? 'Alugar' : 'Fazer') : it.spawn && dine ? 'Pedir' : 'Comprar'),
            // prato: a outra forma de receber (restaurante → levar na mochila; lanchonete → servir na mesa)
            it.spawn && !out ? h('button.mini', { title: dine ? 'Embrulha para viagem: vai para a mochila' : 'Serve na mesa em vez de ir para a mochila', onclick: () => buy(entityId, it, buyer || actorOnly(), 1, { takeaway: dine }) }, dine ? '🎒 Levar' : '🍽️ Na mesa') : null));
        }
      }
      if (st.isGM) {
        body.append(h('div.form-section', '🛠️ Mestre'), h('div.panel-toolbar',
          h('button.mini' + (editing ? '.active' : ''), { onclick: () => { editing = !editing; render(); } }, editing ? '✔ Concluir edição' : '✏️ Editar preços/estoque'),
          h('button.mini' + (shop.free ? '.active' : ''), { onclick: () => patch({ free: !shop.free }) }, shop.free ? '🎁 Grátis' : '💰 Cobrando'),
          h('button.mini', { onclick: async () => { const n = await prompt('Nome do item novo', ''); if (!n) return; const p = Number(await prompt('Preço', '10')) || 0; saveAll([...items, { id: 'x' + Math.random().toString(36).slice(2, 8), name: n, icon: '📦', price: p, cat: 'Outros' }]); } }, '➕ Item'),
        ));
        const kinds = [...Object.keys(SHOPS), 'restaurant'];
        const kindSel = h('select', kinds.map(k => h('option', { value: k, selected: k === shop.kind }, SHOPS[k]?.label || 'Restaurante')));
        const styleSel = h('select', [['modern', 'Moderno'], ['medieval', 'Medieval']].map(([v, l]) => h('option', { value: v, selected: v === (shop.style || 'modern') }, l)));
        const cultSel = h('select', Object.keys(MENUS).map(c => h('option', { value: c, selected: c === shop.culture }, c)));
        body.append(h('div.panel-toolbar', kindSel, styleSel, cultSel, h('button.mini', { onclick: () => { const d = shopData(kindSel.value, styleSel.value, { culture: cultSel.value, name: shop.name }); patch({ ...d, culture: cultSel.value }); } }, '↺ Trocar catálogo')));
        if (shop.kind === 'barber' || shop.kind === 'clothes') body.append(h('button.mini', { onclick: () => importCharacterStyles(entityId) }, '🎨 Usar os estilos do criador de personagem'));
      }
    };
    const basePath = () => (st.entity(entityId)?.kind === 'token' ? 'shop' : 'interact.shop');
    const patch = ch => st.updateEntity(entityId, Object.fromEntries(Object.entries(ch).map(([k, v]) => [`${basePath()}.${k}`, v]))).catch(err => app.toast(err.message, 'error'));
    const saveAll = items => patch({ items });
    const save = item => { const shop = shopOf(st.entity(entityId)); saveAll((shop.items || []).map(x => (x.id === item.id ? item : x))); };
    if (isWindowOpen(wid)) { render(); return; }
    const e0 = st.entity(entityId);
    const s0 = shopOf(e0);
    const onE = (sid, e) => { if (e?.id === entityId) render(); };
    const onA = a => { const b = buyerList().find(x => x.key === buyerKey); if (a?.id && a.id === b?.actorId) render(); };
    openWindow(wid, { title: `${SHOPS[s0?.kind]?.icon || '🛒'} ${s0?.name || e0?.name || 'Loja'}`, content: body, width: 420, onClose: () => { st.off('entity.updated', onE); st.off('actor.updated', onA); } });
    st.on('entity.updated', onE); st.on('actor.updated', onA);
    render();
  }

  /** Mestre: troca o catálogo de cortes/roupas pelos estilos do criador de personagem (pacote A). */
  async function importCharacterStyles(entityId, { quiet = false } = {}) {
    const e = st.entity(entityId), shop = shopOf(e);
    if (!shop || !MEDIA_DOLL()) { if (!quiet) app.toast('O criador de personagem (bonecos) não está instalado.', 'info'); return; }
    const C = app.characters?.HAIRSTYLES ? app.characters : await import('../characters/catalog.js').catch(() => ({}));
    const med = shop.style === 'medieval';
    const price = med ? 1 : 50;
    const SLOTS = { top: 'Parte de cima', over: 'Casacos', bottom: 'Calças e saias', shoes: 'Calçados', gloves: 'Luvas', shoulders: 'Ombreiras' };
    let items = [];
    if (shop.kind === 'barber') items = [...(C.HAIRSTYLES || []).map(x => ({ id: 'hair-' + x.id, name: x.label, icon: '✂️', price: x.len >= 3 ? price * 2 : price, cat: 'Cortes', service: 'hair', style: x.id })), ...(shop.items || []).filter(x => x.service !== 'hair')];
    else items = (C.OUTFITS || []).filter(x => x.id !== 'none' && x.id !== 'barefoot' && (x.era === 'todos' || x.era === (med ? 'medieval' : 'moderno'))).slice(0, 40)
      .map(x => ({ id: `wear-${x.slot}-${x.id}`, name: x.label, icon: { top: '👕', over: '🧥', bottom: '👖', shoes: '👟', gloves: '🧤', shoulders: '🛡️' }[x.slot] || '👕', price: med ? 2 : 80, cat: SLOTS[x.slot] || 'Roupas', clothes: { [x.slot]: { id: x.id, color: x.color } } }));
    if (!items.length) { if (!quiet) app.toast('O criador de personagem não expôs estilos.', 'info'); return; }
    const base = e.kind === 'token' ? 'shop' : 'interact.shop';
    await st.updateEntity(entityId, { [`${base}.items`]: items, [`${base}.charStyles`]: true });
    if (!quiet) app.toast(`🎨 ${items.length} estilo(s) do criador de personagem na loja.`, 'ok');
  }

  // aprovação do mestre (sistemas sem dinheiro)
  app.socket.on('shop.request', m => {
    if (!st.isGM || !m.request) return;
    const r = m.request;
    modal({ title: '🧾 Pedido de compra', content: h('p', `${r.who} quer comprar ${r.label} por ${r.price} em ${r.shopName || 'uma loja'}.`), buttons: [{ label: 'Recusar', value: false }, { label: 'Aprovar', value: true, primary: true }] })
      .then(ok => app.socket.request('shop.decide', { requestId: r.id, approve: !!ok })).catch(err => app.toast(err.message, 'error'));
  });
  app.socket.on('shop.result', async m => {
    app.toast(m.approved ? `✅ Compra aprovada: ${m.request?.label}${m.delivered === 'bag' ? ' — entrou na mochila' + (m.to ? ' de ' + m.to : '') : m.delivered === 'table' ? ' — servido na mesa' : ''}` : `❌ ${m.note ? 'Compra não concluída' : 'O mestre recusou'}: ${m.request?.label}${m.note ? ' — ' + m.note : ''}`, m.approved ? 'ok' : 'info', m.note ? 7000 : 3500);
    if (m.approved && m.service) { const look = lookOf(m.service); if (look) await applyLook(tokenOfActor(m.request?.actorId), look); }
  });

  // duplo clique: vendedor (token com loja) abre a loja (Shift = ação normal)
  app.defaultActions.push((e, { ev }) => (e?.kind === 'token' && e.shop && !ev?.shiftKey && !app.scenes.isDead?.(e) && (!st.ownsEntity(e) || st.isGM) ? () => openShop(e.id) : null));

  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e) return null;
    const items = [];
    const shop = shopOf(e);
    if (shop) items.push({ icon: '🛒', label: `${shop.kind === 'barber' ? 'Cortar o cabelo' : shop.kind === 'restaurant' ? 'Ver o cardápio' : 'Comprar'} — ${shop.name || e.name}`, action: () => openShop(e.id) });
    if (e.kind === 'prop' && e.interact?.type === 'storage') {
      const info = furnitureInfo(e);
      items.push({ icon: info.open ? '🚪' : '🔓', label: `${info.open ? 'Fechar' : 'Abrir'} ${info.label.toLowerCase()}`, action: () => app.interaction.interactWith(e, info.open ? 'close' : 'open') });
      // sem o pacote de inventário: janela reserva (com ele, o menu "Abrir inventário" vem do pacote I)
      if (!app.inventory?.open && (info.open || st.isGM)) items.push({ icon: '🧺', label: `Ver o que tem dentro (${info.items})`, action: () => openStorage(e.id) });
      if (st.isGM) items.push({ icon: '🔗', label: `Vínculos… (${e.interact.links?.length || 0})`, action: () => app.openLinks(e.id) });
    }
    if (st.isGM && e.kind === 'token' && !e.shop) items.push({ icon: '🛍️', label: 'Tornar vendedor (NPC com loja)…', action: async () => { const k = await prompt(`Tipo de loja: ${[...Object.keys(SHOPS), 'restaurant'].join(', ')}`, 'general'); if (!k) return; st.updateEntity(e.id, { shop: shopData(k.trim(), 'modern') }); } });
    return items.length ? items : null;
  });

  app.shops = { open: openShop, buy, applyLook, importStyles: importCharacterStyles, catalogs: { SHOPS, MENUS }, shopData, isShop: e => !!shopOf(e) };
}
