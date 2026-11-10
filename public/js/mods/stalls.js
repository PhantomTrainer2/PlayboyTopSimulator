// V7 (W2c, 16) — pegar mercadoria das feirinhas (cliente). O servidor (server/mods/stalls.js) confere distância,
// estoque e põe o item no inventário, marcado "não pago" (🧾) como nas prateleiras: pagar é pelo caixa/vendedor
// ("🧾 Pagar a cesta", mods/shelves.js) e devolver é pelo mesmo botão "↩️ Devolver".
//   - botão direito na barraca: "🧺 Pegar mercadoria da barraca…" (janela com o que ela vende e o que sobra);
//   - a lista vem de places/stallGoods.js (a mesma que o servidor confere).
import { h, clear, openWindow, closeWindow, isWindowOpen } from '../ui/dom.js';
import { STALL_KINDS, stallGoodsOf } from '../places/stallGoods.js';
import { SHELF_STOCK } from '../places/products.js';
import { unitValue, currencyFor, formatValue } from '../items/values.js';

const PRIM = 'pack:market-stall';

export function install(app) {
  const st = app.store, inv = app.inventory;
  if (!inv) return;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const cur = () => app.economy?.currency?.() || currencyFor(st.state.settings || {});
  const fmt = n => formatValue(n, cur());
  const isStall = e => e?.kind === 'prop' && e.primitive === PRIM && e.interact?.type === 'shop';
  const kindOf = e => (STALL_KINDS[e?.params?.kind] ? e.params.kind : 'fruit');
  const me = targetId => { const t = inv.actingToken(targetId); return t && (st.isGM || st.ownsEntity(t)) ? t : null; };
  const req = (t, m) => app.socket.request(t, { sceneId: st.viewSceneId, ...m });

  // ---------------------------------------------------------------- janela da barraca
  function openStall(id) {
    const wid = 'stall-' + id;
    const body = h('div.shelf-win');
    const draw = () => {
      const e = st.entity(id);
      if (!e) { closeWindow(wid); return; }
      clear(body);
      const tok = me(id);
      const kind = kindOf(e);
      body.append(h('div.hint', tok ? `🧾 O que você pegar fica "não pago" até passar no caixa ou no vendedor. Vai para a mochila de ${tok.name || 'você'}.` : st.isGM ? 'Selecione um token para pegar por ele.' : 'Você não tem um personagem nesta cena.'));
      const grid = h('div.shelf-grid');
      const stock = Number(e.shelf?.stock) > 0 ? Number(e.shelf.stock) : SHELF_STOCK;
      for (const g of stallGoodsOf(kind)) {
        const key = `st-${kind}-${g.id}`;
        const left = Math.max(0, stock - (Number(e.shelf?.taken?.[key]) || 0));
        const take = async n => {
          if (!tok) return;
          try {
            const r = await req('stall.take', { stallId: id, goodId: g.id, qty: n, tokenId: tok.id });
            app.audio?.playOneShot('pickup', { volume: 0.5 });
            app.toast(`🧺 ${r.qty > 1 ? r.qty + '× ' : ''}${g.icon} ${g.name} · não pago (${r.text})`, 'ok');
          } catch (err) { toastErr(err); }
        };
        grid.append(h('div.shelf-row' + (left ? '' : '.out'),
          h('span.shelf-icon', g.icon), h('span.shelf-name', { title: `${g.name} · ${(g.w || 0).toLocaleString('pt-BR')} kg` }, g.name),
          h('span.shelf-price', fmt(unitValue({ kind: g.kind, data: { price: g.price } }, cur()))), h('span.hint', left ? `${left}` : 'acabou'),
          h('button.mini.primary', { disabled: !tok || !left, onclick: () => take(1) }, 'Pegar'),
          h('button.mini', { disabled: !tok || left < 2, title: 'Pegar 3', onclick: () => take(3) }, '×3')));
      }
      body.append(grid);
      if (st.isGM) body.append(h('div.panel-toolbar', h('button.mini', { onclick: () => req('shelf.refill', { shelfId: id }).catch(toastErr) }, '🔄 Repor')));
    };
    if (isWindowOpen(wid)) { draw(); return; }
    const onE = (sid, e) => { if (e?.id === id || e?.kind === 'token') draw(); };
    st.on('entity.updated', onE);
    openWindow(wid, { title: `🧺 ${st.entity(id)?.name || 'Barraca'}`, content: body, width: 430, onClose: () => st.off('entity.updated', onE) });
    draw();
  }

  // ---------------------------------------------------------------- menu de botão direito
  const stallMenu = ({ entity: e }) => (isStall(e) ? [{ icon: '🧺', label: 'Pegar mercadoria da barraca…', group: 'Itens', action: () => openStall(e.id) }] : null);
  stallMenu.menuGroup = 'Itens';
  app.contextMenuProviders.push(stallMenu);
  app.stalls = { open: openStall, isStall };
}
