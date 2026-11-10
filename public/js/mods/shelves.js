// V7 (27) — pegar produtos das prateleiras dos mercados (cliente). O servidor (server/mods/shelves.js) confere a
// distância, o estoque e põe o item (nome, ícone, peso, preço e o formato 3D do produto) no inventário único.
//   - botão direito / duplo clique / E na gôndola, prateleira, estante de bebidas ou expositor: "🛒 Pegar produtos…";
//   - o que sai sem pagar fica marcado (🧾 no inventário); no caixa ou num vendedor: "🧾 Pagar a cesta";
//   - "↩️ Devolver" põe de volta; o mestre vê no chat, pode cobrar, considerar furto, repor e deixar a prateleira grátis.
import { h, clear, openWindow, closeWindow, isWindowOpen } from '../ui/dom.js';
import { PRODUCTS, SHELF_PRIMS, shelfProductIds, SHELF_STOCK, shelfItem } from '../places/products.js';
import { unitValue, currencyFor, formatValue } from '../items/values.js';

export function install(app) {
  const st = app.store, inv = app.inventory;
  if (!inv) return;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const cur = () => app.economy?.currency?.() || currencyFor(st.state.settings || {});
  const fmt = n => formatValue(n, cur());
  const isShelf = e => e?.kind === 'prop' && SHELF_PRIMS.has(e.primitive) && shelfProductIds(e).length > 0;
  const isShop = e => (e?.kind === 'prop' && e.interact?.type === 'shop') || (e?.kind === 'token' && !!e.shop);
  const unpaid = tok => (inv.get(tok?.id)?.items || []).filter(it => it?.data?.unpaid);
  const dueOf = list => list.reduce((s, it) => s + unitValue({ ...it, data: { ...it.data, unpaid: undefined } }, cur()) * (it.qty || 1), 0);
  const me = targetId => { const t = inv.actingToken(targetId); return t && (st.isGM || st.ownsEntity(t)) ? t : null; };
  const req = (t, m) => app.socket.request(t, { sceneId: st.viewSceneId, ...m });

  // ---------------------------------------------------------------- janela da prateleira
  function openShelf(id) {
    const wid = 'shelf-' + id;
    const body = h('div.shelf-win');
    const draw = () => {
      const e = st.entity(id);
      if (!e) { closeWindow(wid); return; }
      clear(body);
      const tok = me(id);
      const free = !!e.shelf?.free || !!st.state.settings?.shelves?.free;
      const stock = Number(e.shelf?.stock) > 0 ? Number(e.shelf.stock) : SHELF_STOCK;
      body.append(h('div.hint', tok ? `${free ? '🎁 Produtos grátis aqui.' : '🧾 O que você pegar fica "não pago" até passar no caixa.'} Vai para a mochila de ${tok.name || 'você'}.` : st.isGM ? 'Selecione um token para pegar por ele.' : 'Você não tem um personagem nesta cena.'));
      const grid = h('div.shelf-grid');
      for (const pid of shelfProductIds(e)) {
        const p = PRODUCTS[pid];
        const left = Math.max(0, stock - (Number(e.shelf?.taken?.[pid]) || 0));
        const price = unitValue(shelfItem(pid, 1), cur());
        const take = async n => {
          if (!tok) return;
          try {
            const r = await req('shelf.take', { shelfId: id, productId: pid, qty: n, tokenId: tok.id });
            app.audio?.playOneShot('pickup', { volume: 0.5 });
            app.toast(`🛒 ${r.qty > 1 ? r.qty + '× ' : ''}${p.icon} ${p.full}${r.unpaid ? ` · não pago (${r.text})` : ''}`, 'ok');
          } catch (err) { toastErr(err); }
        };
        grid.append(h('div.shelf-row' + (left ? '' : '.out'),
          h('span.shelf-icon', p.icon), h('span.shelf-name', { title: `${p.full} · ${(p.w || 0).toLocaleString('pt-BR')} kg` }, p.full),
          h('span.shelf-price', fmt(price)), h('span.hint', left ? `${left}` : 'acabou'),
          h('button.mini.primary', { disabled: !tok || !left, onclick: () => take(1) }, 'Pegar'),
          h('button.mini', { disabled: !tok || left < 2, title: 'Pegar 3', onclick: () => take(3) }, '×3')));
      }
      body.append(grid);
      if (tok) {
        const due = unpaid(tok);
        if (due.length) body.append(h('div.panel-toolbar', h('span.hint', `🧾 Na cesta, sem pagar: ${due.reduce((s, it) => s + (it.qty || 1), 0)} item(ns) · ${fmt(dueOf(due))}`), h('button.mini', { onclick: () => giveBack(tok) }, '↩️ Devolver')));
      }
      if (st.isGM) body.append(h('div.panel-toolbar', h('button.mini', { onclick: () => req('shelf.refill', { shelfId: id }).catch(toastErr) }, '🔄 Repor'),
        h('label.check-row', h('input', { type: 'checkbox', checked: !!e.shelf?.free, onchange: ev => req('shelf.config', { shelfId: id, free: ev.target.checked }).catch(toastErr) }), '🎁 Grátis (mercado abandonado)')));
    };
    if (isWindowOpen(wid)) { draw(); return; }
    const onE = (sid, e) => { if (e?.id === id || e?.kind === 'token') draw(); };
    st.on('entity.updated', onE);
    openWindow(wid, { title: `🛒 ${st.entity(id)?.name || 'Prateleira'}`, content: body, width: 430, onClose: () => st.off('entity.updated', onE) });
    draw();
  }
  async function pay(tok) {
    try { const r = await req('shelf.pay', { tokenId: tok.id }); app.toast(`🧾 Pago: ${r.text}.`, 'ok'); app.audio?.playOneShot('pickup', { volume: 0.5 }); }
    catch (err) { toastErr(err); }
  }
  async function giveBack(tok) {
    try { const r = await req('shelf.unpaid', { tokenId: tok.id, mode: 'return' }); app.toast(`↩️ ${r.n} produto(s) devolvido(s) à prateleira.`, 'ok'); }
    catch (err) { toastErr(err); }
  }

  // ---------------------------------------------------------------- menus, duplo clique / E
  const shelfMenu = ({ entity: e }) => {
    if (isShelf(e)) {
      const out = [{ icon: '🛒', label: 'Pegar produtos da prateleira…', group: 'Itens', action: () => openShelf(e.id) }];
      if (st.isGM) out.push({ icon: '🔄', label: 'Repor a prateleira', group: 'Mestre', action: () => req('shelf.refill', { shelfId: e.id }).catch(toastErr) },
        { icon: '🎁', label: e.shelf?.free ? 'Prateleira: cobrar no caixa' : 'Prateleira: produtos grátis (abandonada)', group: 'Mestre', action: () => req('shelf.config', { shelfId: e.id, free: !e.shelf?.free }).catch(toastErr) });
      return out;
    }
    if (isShop(e)) {
      const tok = me(e.id);
      const due = tok ? unpaid(tok) : [];
      return due.length ? [{ icon: '🧾', label: `Pagar a cesta (${due.reduce((s, it) => s + (it.qty || 1), 0)} · ${fmt(dueOf(due))})`, group: 'Itens', action: () => pay(tok) }] : null;
    }
    if (e?.kind === 'token') {
      const due = unpaid(e);
      if (!due.length) return null;
      const txt = fmt(dueOf(due));
      if (st.isGM) return [
        { icon: '🧾', label: `Cobrar os produtos não pagos (${txt})`, group: 'Mestre', action: () => pay(e) },
        { icon: '🫳', label: 'Considerar furto (sai sem pagar)', group: 'Mestre', action: () => req('shelf.unpaid', { tokenId: e.id, mode: 'steal' }).then(() => app.toast('🫳 Registrado como furto.', 'info')).catch(toastErr) },
      ];
      if (st.ownsEntity(e)) return [{ icon: '🧾', label: `Pagar os produtos (${txt})`, group: 'Itens', action: () => pay(e) }, { icon: '↩️', label: 'Devolver os produtos não pagos', group: 'Itens', action: () => giveBack(e) }];
    }
    return null;
  };
  shelfMenu.menuGroup = 'Itens';
  app.contextMenuProviders.push(shelfMenu);
  app.defaultActions.push(e => (isShelf(e) && e.interact?.type !== 'storage' ? () => openShelf(e.id) : null)); // o expositor (geladeira) abre a porta
  app.interactLabelProviders?.push(e => (isShelf(e) ? 'Pegar produtos' : null));

  // inventário: produto não pago ganha a etiqueta 🧾
  inv.slotDecor ||= [];
  inv.slotDecor.push((it, cell) => { if (it?.data?.unpaid) cell.append(h('span.inv-tag', { title: 'Não pago — passe no caixa', style: { left: '2px', right: 'auto' } }, '🧾')); });
  inv.tipExtras ||= [];
  inv.tipExtras.push(it => (it?.data?.unpaid ? '🧾 Ainda não pago (pague no caixa ou devolva)' : null));

  if (!document.getElementById('shelves-css')) {
    const s = document.createElement('style');
    s.id = 'shelves-css';
    s.textContent = `.shelf-grid { display: flex; flex-direction: column; gap: 3px; max-height: 420px; overflow: auto; margin-top: 6px; }
.shelf-row { display: grid; grid-template-columns: 26px 1fr auto 34px auto auto; gap: 6px; align-items: center; padding: 2px 4px; border-radius: 6px; }
.shelf-row:hover { background: var(--panel-3); }
.shelf-row.out { opacity: .5; }
.shelf-icon { font-size: 18px; text-align: center; }
.shelf-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.shelf-price { font-variant-numeric: tabular-nums; color: var(--text-dim); font-size: 12px; }`;
    document.head.append(s);
  }
  app.shelves = { open: openShelf, pay, giveBack, isShelf };
}
