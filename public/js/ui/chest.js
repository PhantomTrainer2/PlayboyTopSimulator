// Baú com itens (V3) — a partir da V4 (pacote I) o baú abre a janela de inventário (`app.inventory`):
// grade de slots, arrastar para a mochila do token ou para a ficha. Na primeira operação o servidor migra
// `interact.items` para `inventory`. A janela antiga (`openChestLegacy`) fica como reserva se o pacote de
// inventário não estiver instalado. `inventoryPath` continua exportado (usado pelos pacotes B e G).
import { h, clear, openWindow, closeWindow, isWindowOpen, getWindow } from './dom.js';

/** Caminho do inventário (componente "items") na ficha do sistema; padrão "inventario". */
export function inventoryPath(app, actor) {
  const sys = app.store.system(actor?.systemId);
  let found = null;
  const walk = n => {
    if (found || !n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (n.type === 'items' && typeof n.path === 'string') { found = n.path; return; }
    for (const v of Object.values(n)) walk(v);
  };
  walk(sys?.sheet || sys);
  return found || 'inventario';
}

function inventoryOf(actor, path) {
  let cur = actor?.data;
  for (const p of path.split('.')) cur = cur?.[p];
  return Array.isArray(cur) ? cur : [];
}

/** Fichas que este usuário pode usar para pegar itens (mestre: todas; jogador: as suas). */
function myActors(app) {
  const st = app.store;
  const all = Object.values(st.state.actors || {}).filter(a => !a.stub);
  if (st.isGM) return all;
  return all.filter(a => (a.ownerIds || []).includes(st.user.id));
}

/** Ficha preferida: a do token selecionado/seguido, senão a primeira do usuário. */
function preferredActor(app) {
  const sel = app.interaction.selectedEntities().find(e => e.kind === 'token' && e.actorId);
  const mine = myActors(app);
  if (sel && mine.some(a => a.id === sel.actorId)) return sel.actorId;
  const followed = app.cameras.followTarget?.e;
  if (followed?.actorId && mine.some(a => a.id === followed.actorId)) return followed.actorId;
  return mine[0]?.id || null;
}

export function openChest(app, entityId) {
  if (app.inventory?.open) { app.inventory.open(entityId, { lid: false }); return null; }
  return openChestLegacy(app, entityId);
}

export function openChestLegacy(app, entityId) {
  const id = 'chest-' + entityId;
  const st = app.store;
  const body = h('div.chest-win');
  let actorId = preferredActor(app);
  const render = () => {
    const e = st.entity(entityId);
    if (!e || e.kind !== 'prop' || e.interact?.type !== 'chest') { closeWindow(id); return; }
    clear(body);
    const items = e.interact.items || [];
    const open = e.interact.state === 'open';
    const actors = myActors(app);
    const actor = st.actor(actorId);
    if (!open && !st.isGM) body.append(h('p.hint', '🔒 O baú está fechado. Abra-o (duplo clique) para ver o que tem dentro.'));
    // destinatário
    const sel = h('select', { onchange: ev => { actorId = ev.target.value; render(); } },
      actors.map(a => h('option', { value: a.id, selected: a.id === actorId }, a.name)));
    body.append(h('label.form-row', h('span.form-label', 'Ficha'), actors.length ? sel : h('span.hint', 'Você não tem ficha — peça ao mestre.')));
    // itens do baú
    body.append(h('div.form-section', `🧰 Dentro do baú (${items.length})`));
    if (!items.length) body.append(h('div.empty', 'Vazio.'));
    for (const it of items) {
      const q = Number(it.qtd ?? it.qty ?? 1) || 1;
      body.append(h('div.chest-item',
        h('span.chest-icon', it.icon || '📦'),
        h('div.chest-info', h('b', it.name || 'Item'), q > 1 ? h('span.hint', ` ×${q}`) : null, it.description ? h('div.hint', it.description) : null),
        (open || st.isGM) && actor ? h('button.mini', { title: 'Pegar e colocar no inventário da ficha', onclick: () => take(it, q > 1 ? null : 1) }, '✋ Pegar') : null,
        (open || st.isGM) && actor && q > 1 ? h('button.mini', { title: 'Pegar só 1', onclick: () => take(it, 1) }, '1') : null,
        st.isGM ? h('button.mini.danger', { title: 'Remover do baú', onclick: () => removeItem(it.id) }, '🗑') : null,
      ));
    }
    // guardar itens da ficha
    if ((open || st.isGM) && actor) {
      const path = inventoryPath(app, actor);
      const inv = inventoryOf(actor, path).filter(x => x && x.name);
      if (inv.length) {
        const pick = h('select', inv.map(x => h('option', { value: x.id }, `${x.name}${(x.qtd ?? 1) > 1 ? ' ×' + x.qtd : ''}`)));
        body.append(h('div.form-section', '🎒 Guardar no baú'),
          h('div.panel-toolbar', pick, h('button', { onclick: () => put(pick.value, path) }, 'Guardar')));
      }
    }
    // mestre: adicionar itens
    if (st.isGM) {
      const name = h('input', { placeholder: 'Nome do item (ex.: Poção de cura)' });
      const qtd = h('input', { type: 'number', min: 1, value: 1, style: { width: '56px' } });
      const icon = h('input', { placeholder: '🧪', maxlength: 4, style: { width: '44px' } });
      const desc = h('input', { placeholder: 'Descrição (opcional)' });
      body.append(h('div.form-section', '➕ Colocar item (mestre)'),
        h('div.panel-toolbar', icon, name, qtd),
        desc,
        h('div.panel-toolbar', h('button.primary', { onclick: () => { if (name.value.trim()) addItem({ name: name.value.trim(), qtd: Number(qtd.value) || 1, icon: icon.value.trim(), description: desc.value.trim() }); } }, 'Adicionar ao baú')),
        h('p.hint', 'Os jogadores veem os itens quando o baú está aberto e podem pegá-los — o item vai para o inventário da ficha deles. Use "Trancado" nas propriedades para exigir que o mestre abra.'));
    }
  };
  const path = () => inventoryPath(app, st.actor(actorId));
  const take = (it, qtd) => app.socket.request('chest.take', { sceneId: st.viewSceneId, entityId, itemId: it.id, actorId, qtd, path: path() })
    .then(() => app.audio?.playOneShot('pickup', { volume: 0.6 })).catch(err => app.toast(err.message, 'error'));
  const put = (itemId, p) => app.socket.request('chest.put', { sceneId: st.viewSceneId, entityId, itemId, actorId, path: p }).catch(err => app.toast(err.message, 'error'));
  const addItem = item => {
    const e = st.entity(entityId);
    const items = [...(e.interact.items || []), { ...item, id: 'ci' + Math.random().toString(36).slice(2, 9) }];
    st.updateEntity(entityId, { 'interact.items': items }).catch(err => app.toast(err.message, 'error'));
  };
  const removeItem = itemId => {
    const e = st.entity(entityId);
    st.updateEntity(entityId, { 'interact.items': (e.interact.items || []).filter(x => x.id !== itemId) }).catch(err => app.toast(err.message, 'error'));
  };
  if (isWindowOpen(id)) { render(); return; }
  const e0 = st.entity(entityId);
  openWindow(id, { title: `🧰 ${e0?.name || 'Baú'}`, content: body, width: 380, onClose: () => { offE(); offA(); } });
  const onE = (sceneId, e) => { if (e?.id === entityId) render(); };
  const onA = a => { if (a?.id === actorId) render(); };
  st.on('entity.updated', onE);
  st.on('actor.updated', onA);
  const offE = () => st.off('entity.updated', onE);
  const offA = () => st.off('actor.updated', onA);
  render();
  return getWindow(id);
}
