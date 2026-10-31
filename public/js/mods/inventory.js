// Pacote I — Inventário (cliente). Instala app.inventory (CONTRACTS_V4 §3.1) e a interface:
//   - janela com grade de slots (arrastar entre inventários, pilhas, peso, trancado), menus, atalho I;
//   - baú (`ui/chest.js`) e móveis com `inventory` abrem esta janela; o `interact.items` da V3 migra sozinho;
//   - aba "🎒 Inventário" (id 'inventory', player: true) — o pacote H pode substituí-la usando renderPanel.
import { createInventoryApi } from '../inventory/api.js';
import { createInventoryUI } from '../inventory/ui.js';
import { invOf, isContainer } from '../inventory/model.js';

export function install(app) {
  const st = app.store;
  const inv = app.inventory = createInventoryApi(app);
  inv.presets = [];        // { id, cat, item } — itens prontos do mestre (o pacote de itens preenche)
  inv.windowExtras = [];   // fn(ref, { ctl, app, panel }) → elemento (equipamento, embriaguez...)
  inv.gmExtras = [];       // fn(ref, { ctl }) → elemento nas ferramentas do mestre
  app.inventoryUI = createInventoryUI(app);
  const toastErr = err => app.toast(err?.message || String(err), 'error');

  // ---------------------------------------------------------------- aba lateral (H pode substituir)
  app.extraPanels.push({ id: 'inventory', icon: '🎒', label: 'Inventário', player: true, render: el => inv.renderPanel(el) });

  // ---------------------------------------------------------------- atalho
  app.keys.register('inventory.open', { label: 'Abrir o inventário (mochila)', keys: ['KeyI'], group: 'Inventário' });
  app.keys.on('inventory.open', () => {
    const tok = inv.actingToken();
    if (!tok) { app.toast('Você não tem um personagem nesta cena.', 'info'); return true; }
    const wid = 'inv-' + tok.id;
    import('../ui/dom.js').then(m => { if (m.isWindowOpen(wid)) m.closeWindow(wid); else inv.open(tok.id); });
    return true;
  });

  // ---------------------------------------------------------------- abrir ao interagir
  // baú/móvel aberto por MIM → mostra a janela (o núcleo chama openChest para o baú; móveis com
  // `inventory` são tratados aqui — os da V3 com interact.items continuam com a janela do pacote G)
  st.on('interact', m => {
    const e = st.entity(m.entityId, m.sceneId);
    if (m.by !== st.user.id || m.linked || !e || e.kind !== 'prop') return;
    if (m.result === 'locked') return;
    const t = e.interact?.type;
    // móvel: com `inventory` abre aqui; da V3 vazio (a janela antiga do G só abre com itens ou para o mestre) também
    if (t === 'storage' && e.interact.state === 'open' && (e.inventory || !(e.interact.items?.length || st.isGM))) inv.open(e.id, { lid: false });
    if (t === 'chest' && e.interact.state === 'open' && !(e.interact.items?.length || st.isGM)) inv.open(e.id, { lid: false }); // o núcleo só chama openChest com interact.items (V3) ou para o mestre
  });

  // duplo clique / E num objeto com inventário e sem outra interação → abre
  app.defaultActions.push(e => {
    if (e?.kind !== 'prop' || !e.inventory) return null;
    const t = e.interact?.type;
    if (t && t !== 'none' && t !== 'destructible') return null;
    return () => inv.open(e.id);
  });
  app.interactLabelProviders?.push(e => (e?.kind === 'prop' && e.inventory && (!e.interact?.type || e.interact.type === 'none') ? `Abrir ${e.inventory.name || e.name || 'contêiner'}` : null));

  // ---------------------------------------------------------------- menu do botão direito
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e) return null;
    const out = [];
    const gm = st.isGM;
    if (e.kind === 'token') {
      const own = st.ownsEntity(e);
      const n = invOf(e)?.items.length || 0;
      if (own || gm) out.push({ icon: '🎒', label: `Inventário (${n})`, action: () => inv.open(e.id) });
      else {
        const acc = inv.accessInfo(e.id);
        if (acc.ok) out.push({ icon: '🎒', label: acc.loot ? `Revistar ${e.name || ''}`.trim() : `Inventário (${n})`, action: () => inv.open(e.id) });
        const me = inv.actingToken(e.id);
        if (me && n && !acc.ok) out.push({ icon: '🫳', label: 'Tentar furtar um item', action: () => steal(me, e) });
      }
      return out;
    }
    if (isContainer(e)) {
      const data = invOf(e);
      const acc = inv.accessInfo(e.id);
      const what = e.interact?.type === 'vehicle' ? (e.inventory?.name || data?.name || 'Porta-malas') : 'inventário';
      out.push({ icon: e.interact?.type === 'vehicle' ? '🧳' : '🧰', label: `${e.interact?.type === 'vehicle' ? 'Itens: ' + what : 'Abrir inventário'}${data ? ` (${data.items.length}/${data.slots})` : ''}${acc.ok ? '' : acc.locked ? ' 🔒' : ''}`, action: () => inv.open(e.id) });
    } else if (gm && e.kind === 'prop') {
      out.push({ icon: '📦', label: 'Tornar contêiner (guardar itens)…', action: () => inv.create(e.id).then(() => inv.open(e.id, { lid: false })).catch(toastErr) });
    }
    return out;
  });

  async function steal(me, target) {
    let ok;
    if (app.rules?.wants?.('steal') !== false && app.rules?.check) {
      try {
        const r = await app.rules.check(me.id, 'sleight', { dc: 12, label: `Furtar ${target.name || ''}`.trim(), action: 'steal' });
        if (!r.skipped) ok = !!r.ok;
      } catch { }
    }
    inv.steal(me.id, target.id, null, ok).then(r => app.toast(r?.ok ? `🫳 Você pegou: ${r.item}` : '😬 Foi notado(a)!', r?.ok ? 'ok' : 'info')).catch(toastErr);
  }
}
