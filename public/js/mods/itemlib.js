// V5 — pacote G (cliente): biblioteca de itens do mestre (18), arrastar itens/armas para o mapa ou para um token (39),
// valor e raridade dos itens (114) e venda de itens para NPCs com dinheiro (113).
//   - Aba "🧺 Itens" (só mestre): todos os itens do jogo por categoria, busca, quantidade, valor colorido pela raridade;
//     arrastar para o chão = saquinho com o item (servidor `items.spawn`); para um token/baú = inventário dele (inv.add).
//   - Arsenal: os cartões das armas também arrastam (vira o item "arma" que o jogador empunha).
//   - Inventário: valor na dica, nos detalhes e no editor do item (o mestre muda o valor e a raridade); borda colorida.
//   - "💰 Vender itens…" no NPC (menu, loja): preço = valor × taxa da mesa; o NPC paga com o dinheiro dele.
// API: app.itemLib = { entries, open, dragStart, weaponItem, spawn, give } · app.economy = { currency, format, valueOf,
// rarityOf, openSell, walletText }.
import { h, clear, openWindow, closeWindow, isWindowOpen, modal, prompt, confirm } from '../ui/dom.js';
import { entries as libEntries, CATS, CAT_ICON } from '../items/library.js';
import { currencyFor, unitValue, formatValue, rarityOf, parseValue, RARITIES, CURRENCIES, sellPrice, sellRateOf, isMoney, moneyTotal, COINS } from '../items/values.js';
import { weaponList } from '../engine/weapons.js';
import { weaponIcon } from '../ui/panels/arsenalPanel.js';
import { MONEY, MONEY_KEYS } from '../build/catalog.js';

const MIME = 'application/x-vtt-libitem';
let libDrag = null; // { item, qty } — dragover não lê dataTransfer em todos os navegadores

const CSS = `
.il-root { display: flex; flex-direction: column; gap: 6px; }
.il-tools { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
.il-tools input[type=search] { flex: 1; min-width: 120px; }
.il-tools input[type=number] { width: 58px; }
.il-cats { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 6px; }
.il-cat { display: flex; align-items: center; gap: 6px; padding: 7px 8px; border: 1px solid var(--border); border-radius: 9px; background: var(--panel-2); cursor: pointer; font-size: 12px; text-align: left; }
.il-cat:hover { border-color: var(--accent-2); }
.il-cat .ic { font-size: 20px; }
.il-cat .n { margin-left: auto; color: var(--text-dim); font-size: 11px; }
.il-crumb { display: flex; align-items: center; gap: 6px; font-weight: 600; font-size: 13px; }
.il-list { display: flex; flex-direction: column; gap: 3px; }
.il-row { display: flex; align-items: center; gap: 7px; padding: 4px 6px; border: 1px solid transparent; border-left: 3px solid var(--rar, transparent); border-radius: 7px; background: rgba(255,255,255,.025); cursor: grab; user-select: none; }
.il-row:hover { border-color: var(--border); background: rgba(255,255,255,.06); }
.il-row .ic { font-size: 20px; width: 26px; text-align: center; flex: 0 0 26px; }
.il-row .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; }
.il-row .nm small { color: var(--text-dim); margin-left: 4px; }
.il-row .val { font-size: 11px; white-space: nowrap; color: var(--rar, var(--text-dim)); }
.il-row .bt { display: none; gap: 2px; }
.il-row:hover .bt { display: flex; }
.il-row .bt button { padding: 1px 5px; font-size: 12px; }
.il-legend { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 11px; color: var(--text-dim); }
.il-legend i { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 3px; vertical-align: -1px; }
.inv-slot.rar { box-shadow: inset 0 -3px 0 var(--rar); }
.inv-slot .inv-coin { position: absolute; left: 3px; top: 1px; font-size: 9px; font-weight: 700; color: #ffd76a; text-shadow: 0 1px 2px #000; pointer-events: none; }
.sell-win .sell-row { display: flex; align-items: center; gap: 6px; padding: 4px 6px; border-radius: 7px; border-left: 3px solid var(--rar, transparent); background: rgba(255,255,255,.03); margin: 3px 0; font-size: 12.5px; }
.sell-win .sell-row .grow { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sell-win .sell-row .pr { color: var(--rar, #ffd76a); white-space: nowrap; font-size: 12px; }
.sell-win .sell-head { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; justify-content: space-between; padding: 6px 8px; border: 1px solid var(--border); border-radius: 9px; background: var(--panel-2); margin-bottom: 6px; font-size: 12.5px; }
`;
function ensureCss() {
  if (document.getElementById('vtt-itemlib-style')) return;
  const s = document.createElement('style');
  s.id = 'vtt-itemlib-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}

export function install(app) {
  const st = app.store;
  const inv = app.inventory;
  if (!inv) { console.warn('[itens] app.inventory ausente'); return; }
  ensureCss();
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const cur = () => currencyFor(st.state?.settings || {});
  const fmt = v => formatValue(v, cur());
  const valueOf = it => unitValue(it, cur());

  // ---------------------------------------------------------------- dinheiro como item
  inv.registerKind('money', {
    label: 'Dinheiro', icon: '💰', stack: true,
    details: ctx => h('div.inv-stat', h('span', 'Valor'), h('span', `${COINS[ctx.item.data?.coin]?.short || ''} · total ${fmt(valueOf(ctx.item) * (ctx.item.qty || 1))}`)),
    fields: [{ key: 'coin', label: 'Moeda', type: 'select', options: Object.entries(COINS).map(([k, c]) => [k, `${c.name} (${c.short})`]) }],
  });

  // ---------------------------------------------------------------- 114: valor e raridade no inventário
  inv.tipExtras ||= []; inv.slotDecor ||= []; inv.detailExtras ||= []; inv.editorExtras ||= [];
  inv.tipExtras.push(it => {
    const v = valueOf(it);
    const r = rarityOf(it, cur());
    return `💰 ${fmt(v)}${(it.qty || 1) > 1 ? ` (pilha: ${fmt(v * it.qty)})` : ''} · ${r.label}`;
  });
  inv.slotDecor.push((it, cell) => {
    if (isMoney(it)) { cell.append(h('span.inv-coin', COINS[it.data.coin].short)); return; }
    const r = rarityOf(it, cur());
    if (r.id !== 'comum' && r.id !== 'lixo') { cell.classList.add('rar'); cell.style.setProperty('--rar', r.color); }
  });
  inv.detailExtras.push(kctx => {
    const it = kctx.item;
    const r = rarityOf(it, cur());
    const v = valueOf(it);
    const row = h('div.inv-stat', h('span', '💰 Valor'), h('span', { style: { color: r.color } }, `${fmt(v)}${(it.qty || 1) > 1 ? ` cada · ${fmt(v * it.qty)} a pilha` : ''} · ${r.label}${it.data?.price != null ? ' (definido pelo mestre)' : ''}`));
    if (st.isGM && !String(kctx.ref).startsWith('actor:')) {
      row.append(h('button.mini', { title: 'Mudar o valor deste item', onclick: async () => {
        const t = await prompt(`Valor de ${it.name} (ex.: ${cur() === 'dnd' ? '15 po, 2 pp 5 pc' : cur() === 't20' ? 'T$ 15' : cur() === 'usd' ? 'US$ 20' : 'R$ 35,90'}) — vazio volta ao padrão`, it.data?.price != null ? formatValue(it.data.price, cur()) : '');
        if (t == null) return;
        const p = String(t).trim() ? parseValue(t, cur()) : null;
        if (String(t).trim() && p == null) return app.toast('Valor inválido.', 'error');
        const data = { ...(it.data || {}) };
        if (p == null) delete data.price; else data.price = p;
        inv.edit(kctx.ref, it.id, { data }).catch(toastErr);
      } }, '✏️'));
    }
    return row;
  });
  inv.editorExtras.push((v, { row }) => {
    v.data ||= {};
    const val = h('input', { value: v.data.price != null ? formatValue(v.data.price, cur()) : '', placeholder: `padrão: ${fmt(unitValue({ ...v, data: { ...v.data, price: undefined } }, cur()))}`, oninput: ev => { const t = ev.target.value.trim(); const p = t ? parseValue(t, cur()) : null; if (p == null) delete v.data.price; else v.data.price = p; ev.target.style.borderColor = t && p == null ? 'var(--danger)' : ''; } });
    const rar = h('select', { onchange: ev => { if (ev.target.value) v.data.rarity = ev.target.value; else delete v.data.rarity; } },
      h('option', { value: '' }, '— pelo valor —'), RARITIES.map(r => h('option', { value: r.id, selected: v.data.rarity === r.id }, r.label)));
    return [row('💰 Valor', val, CURRENCIES[cur()].label), row('Raridade', rar)];
  });

  // ---------------------------------------------------------------- biblioteca (dados)
  let cache = null;
  const customs = () => Object.values(st.library('presets')).filter(x => x?.kind === 'item');
  function entries() {
    if (cache) return cache;
    let weapons = [];
    try { weapons = weaponList(app); } catch (err) { console.warn('[itens] arsenal', err); }
    cache = libEntries({ weapons, custom: customs(), weaponIcon: d => { try { return weaponIcon(d); } catch { return '🗡️'; } } });
    return cache;
  }
  st.on('library', col => { if (col === 'weapons' || col === 'presets') { cache = null; libRender?.(); } });
  st.on('load', () => { cache = null; });
  st.on('room.updated', () => libRender?.());

  /** Item "arma" (inventário) a partir de uma definição do arsenal. */
  const weaponItem = def => entries().find(e => e.src === 'weapon' && e.item.data?.weaponId === def.id)?.item || { kind: 'weapon', name: def.name, icon: '🗡️', qty: 1, weight: 1, data: { weaponId: def.id } };
  /** Começa a arrastar um item (biblioteca, arsenal). */
  function dragStart(ev, item, qty = 1) {
    libDrag = { item: JSON.parse(JSON.stringify(item)), qty: Math.max(1, qty | 0) };
    try { ev.dataTransfer.setData(MIME, JSON.stringify(libDrag)); ev.dataTransfer.setData('text/plain', item.name || 'Item'); } catch { }
    ev.dataTransfer.effectAllowed = 'copy';
  }
  const withQty = (item, qty) => ({ ...JSON.parse(JSON.stringify(item)), qty: Math.max(1, Math.round((Number(qty) || 1) * (item.qty || 1))) });
  /** Mestre: põe o item no chão (saquinho) em `pos`. */
  async function spawn(item, qty, pos) {
    const r = await app.socket.request('items.spawn', { sceneId: st.viewSceneId, item: withQty(item, qty), position: pos.map(n => Math.round(n * 1000) / 1000) });
    app.audio?.playOneShot('pickup', { volume: 0.4 });
    return r;
  }
  /** Mestre: dá o item a um token/contêiner (inventário dele). */
  async function give(entityId, item, qty) {
    const e = st.entity(entityId);
    const r = await inv.add(entityId, withQty(item, qty));
    app.toast(`🎒 ${withQty(item, qty).qty > 1 ? withQty(item, qty).qty + '× ' : ''}${item.icon || ''} ${item.name} → ${e?.name || 'inventário'}`, 'ok');
    return r;
  }

  // ---------------------------------------------------------------- soltar no mapa (chão ou token)
  const canvas = app.engine?.canvas;
  if (canvas) {
    canvas.addEventListener('dragover', ev => { if (libDrag || ev.dataTransfer?.types?.includes(MIME)) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; } }, true);
    canvas.addEventListener('drop', ev => {
      let d = libDrag;
      if (!d) { try { d = JSON.parse(ev.dataTransfer?.getData(MIME) || 'null'); } catch { d = null; } }
      if (!d?.item) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      libDrag = null;
      if (!st.isGM) return app.toast('Só o mestre cria itens.', 'info');
      dropAt(d.item, d.qty, ev).catch(toastErr);
    }, true);
  }
  async function dropAt(item, qty, ev) {
    let hit = null;
    try { hit = app.scenes.pick(app.interaction.ndc(ev)); } catch { }
    const t = hit?.entity;
    if (t && (t.kind === 'token' || inv.isContainer(t))) return give(t.id, item, qty);
    let p = null;
    try { p = app.scenes.groundPoint(app.interaction.ndc(ev))?.point; } catch { }
    if (!p) throw new Error('Solte no chão do mapa');
    const r = await spawn(item, qty, [p.x, p.y, p.z]);
    app.toast(`⬇️ ${item.icon || ''} ${item.name} no chão — os jogadores podem pegar.`, 'ok');
    return r;
  }

  // ---------------------------------------------------------------- aba 🧺 Itens (mestre)
  let libRender = null;
  function renderLibrary(el) {
    const S = { cat: '', q: '', qty: 1 };
    const root = h('div.il-root');
    const search = h('input', { type: 'search', placeholder: '🔎 Buscar item (nome, tipo, categoria)…', oninput: () => { S.q = search.value.trim(); draw(); } });
    const qty = h('input', { type: 'number', min: 1, max: 999, value: 1, title: 'Quantidade ao arrastar/dar', oninput: () => { S.qty = Math.max(1, Number(qty.value) || 1); } });
    const body = h('div');
    root.append(
      h('div.il-tools', search, h('span.hint', '×'), qty, h('button.mini', { title: 'Criar um item novo (fica em ⭐ Personalizados)', onclick: () => editCustom(null) }, '➕ Novo')),
      h('div.hint', '✋ Arraste para o chão (vira um saquinho que qualquer um pega) ou para cima de um token/baú (vai para o inventário dele). Moeda: ', h('b', CURRENCIES[cur()].label), '.'),
      body,
    );
    el.append(root);
    const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    function row(e) {
      const it = e.item;
      const r = rarityOf(it, cur());
      const v = valueOf(it);
      const sel = () => app.interaction.selectedEntities().filter(x => x.kind === 'token' || inv.isContainer(x));
      const div = h('div.il-row', { draggable: true, title: `${it.name}\n${inv.labelOf(it.kind)} · ${r.label}\n💰 ${fmt(v)}${it.desc ? '\n' + it.desc : ''}${e.note ? `\n(${e.note})` : ''}`, style: { '--rar': r.id === 'comum' ? 'transparent' : r.color } },
        h('span.ic', it.icon || inv.iconOf(it.kind)),
        h('span.nm', it.name, (it.qty || 1) > 1 ? h('small', `×${it.qty}`) : null, e.edited ? h('small', '✏️') : null),
        h('span.val', fmt(v)),
        h('span.bt',
          h('button.mini', { title: 'Dar ao(s) token(s) selecionado(s)', onclick: ev => { ev.stopPropagation(); const s = sel(); if (!s.length) return app.toast('Selecione um token (ou baú) no mapa.', 'info'); for (const t of s) give(t.id, it, S.qty).catch(toastErr); } }, '🎒'),
          h('button.mini', { title: 'Pôr no chão, no centro da câmera', onclick: ev => { ev.stopPropagation(); const c = app.cameras.target; spawn(it, S.qty, [c.x, app.scenes.surfaceHeightAt?.(c.x, c.z, c.y + 1) ?? c.y, c.z]).catch(toastErr); } }, '⬇️'),
          h('button.mini', { title: 'Editar (salva uma versão sua: valor, nome, dados)', onclick: ev => { ev.stopPropagation(); editCustom(e); } }, '✏️'),
          e.customId ? h('button.mini.danger', { title: e.edited ? 'Voltar ao original' : 'Excluir item personalizado', onclick: async ev => { ev.stopPropagation(); if (await confirm(e.edited ? 'Voltar ao original?' : 'Excluir item?', it.name)) app.socket.request('lib.delete', { collection: 'presets', id: e.customId }).catch(toastErr); } }, e.edited ? '↺' : '🗑') : null));
      div.addEventListener('dragstart', ev => dragStart(ev, it, S.qty));
      div.addEventListener('dragend', () => setTimeout(() => { libDrag = null; }, 0));
      return div;
    }
    function draw() {
      clear(body);
      const all = entries();
      if (!S.cat && !S.q) {
        const counts = new Map();
        for (const e of all) counts.set(e.cat, (counts.get(e.cat) || 0) + 1);
        body.append(h('div.il-cats', CATS.filter(([c]) => counts.get(c)).map(([c, ic]) => h('button.il-cat', { onclick: () => { S.cat = c; draw(); } }, h('span.ic', ic), h('span', c), h('span.n', String(counts.get(c)))))));
        body.append(h('div.il-legend', 'Raridade (pelo valor): ', RARITIES.map(r => h('span', h('i', { style: { background: r.color } }), r.label))));
        return;
      }
      const q = norm(S.q);
      const list = all.filter(e => (!S.cat || e.cat === S.cat) && (!q || norm(`${e.item.name} ${inv.labelOf(e.item.kind)} ${e.cat} ${e.note || ''} ${e.item.desc || ''}`).includes(q)));
      body.append(h('div.il-crumb', h('button.mini', { onclick: () => { S.cat = ''; S.q = ''; search.value = ''; draw(); } }, '← Categorias'), S.cat ? h('span', `${CAT_ICON[S.cat] || ''} ${S.cat}`) : null, h('span.hint', `${list.length} ite${list.length === 1 ? 'm' : 'ns'}`)));
      const box = h('div.il-list');
      const MAX = 250;
      for (const e of list.slice(0, MAX)) box.append(row(e));
      if (list.length > MAX) box.append(h('div.hint', `… e mais ${list.length - MAX}. Refine a busca.`));
      if (!list.length) box.append(h('div.empty', 'Nada encontrado.'));
      body.append(box);
    }
    libRender = () => { if (root.isConnected) draw(); };
    draw();
  }
  /** Mestre: edita um item da biblioteca → salva como personalizado (library 'presets'). */
  async function editCustom(e) {
    const it = e ? JSON.parse(JSON.stringify(e.item)) : { kind: 'generic', name: 'Item novo', icon: '📦', qty: 1, data: {} };
    const v = { kind: it.kind, name: it.name, icon: it.icon || '', qty: it.qty || 1, weight: it.weight ?? '', desc: it.desc || '', data: it.data || {}, cat: e?.cat || 'Personalizados' };
    const body = h('div.inv-edit');
    const row = (label, input, hint) => h('label.form-row', h('span', label), input, hint ? h('span.hint', hint) : null);
    const val = h('input', { value: v.data.price != null ? formatValue(v.data.price, cur()) : '', placeholder: `padrão: ${fmt(unitValue({ ...it, data: { ...v.data, price: undefined } }, cur()))}` });
    const rar = h('select', h('option', { value: '' }, '— pelo valor —'), RARITIES.map(r => h('option', { value: r.id, selected: v.data.rarity === r.id }, r.label)));
    body.append(
      row('Tipo', h('select', { onchange: ev => { v.kind = ev.target.value; } }, Object.keys(inv.KINDS).map(k => h('option', { value: k, selected: k === v.kind }, `${inv.iconOf(k)} ${inv.labelOf(k)}`)))),
      row('Ícone', h('input', { value: v.icon, maxlength: 8, style: { width: '70px', flex: '0 0 auto' }, oninput: ev => { v.icon = ev.target.value; } })),
      row('Nome', h('input', { value: v.name, oninput: ev => { v.name = ev.target.value; } })),
      row('Quantidade', h('input', { type: 'number', min: 1, max: 9999, value: v.qty, oninput: ev => { v.qty = Number(ev.target.value) || 1; } })),
      row('Peso (kg)', h('input', { type: 'number', min: 0, step: 0.1, value: v.weight, oninput: ev => { v.weight = ev.target.value; } })),
      row('Descrição', h('input', { value: v.desc, oninput: ev => { v.desc = ev.target.value; } })),
      row('Categoria', h('select', { onchange: ev => { v.cat = ev.target.value; } }, CATS.map(([c, ic]) => h('option', { value: c, selected: c === v.cat }, `${ic} ${c}`)))),
      row('💰 Valor', val, CURRENCIES[cur()].label),
      row('Raridade', rar),
    );
    const raw = h('textarea', { rows: 4 });
    raw.value = JSON.stringify(v.data, null, 1);
    body.append(h('details', h('summary.hint', 'Dados avançados (JSON)'), raw));
    const ok = await modal({ title: e ? `Editar ${it.name}` : 'Novo item', content: body, width: 460, buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar na biblioteca', primary: true, value: true }] });
    if (!ok) return;
    let data = v.data;
    try { data = JSON.parse(raw.value || '{}'); } catch { return app.toast('JSON inválido nos dados avançados.', 'error'); }
    const t = val.value.trim();
    const p = t ? parseValue(t, cur()) : null;
    if (t && p == null) return app.toast('Valor inválido.', 'error');
    if (p == null) delete data.price; else data.price = p;
    if (rar.value) data.rarity = rar.value; else delete data.rarity;
    const item = { kind: v.kind, name: v.name.trim() || 'Item', icon: v.icon || '📦', qty: Math.max(1, v.qty | 0), ...(v.weight !== '' && Number.isFinite(Number(v.weight)) ? { weight: Number(v.weight) } : {}), ...(v.desc ? { desc: v.desc } : {}), ...(Object.keys(data).length ? { data } : {}) };
    const id = e?.customId || (e && e.src !== 'custom' ? 'ov-' + e.id.replace(/[^\w-]/g, '_').slice(0, 50) : undefined);
    await app.socket.request('lib.save', { collection: 'presets', item: { id, kind: 'item', cat: v.cat, item, ...(e && e.src !== 'custom' ? { base: e.id } : {}) } }).catch(toastErr);
    app.toast('⭐ Item salvo na biblioteca.', 'ok');
  }

  app.extraPanels.push({ id: 'itemlib', icon: '🧺', label: 'Itens', gm: true, render: el => renderLibrary(el) });
  app.itemLib = { entries: () => entries(), dragStart, weaponItem, spawn, give, dropAt, MIME, open: () => { const i = app.sideTabs?.buttons.findIndex(b => b.title === 'Itens'); if (i >= 0) app.sideTabs.select(i); } };

  // ---------------------------------------------------------------- saquinho no chão: pegar tudo
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e || e.kind !== 'prop' || !e.inventory?.dropped || !(e.inventory.items || []).length) return null;
    const me = inv.actingToken(e.id);
    if (!me) return null;
    const n = e.inventory.items.length;
    return [{ icon: '🎒', label: `Guardar na mochila${me.name ? ' de ' + me.name : ''}: ${n > 1 ? `tudo (${n})` : e.inventory.items[0].name}`, action: () => pickAll(e.id, me.id) }];
  });
  async function pickAll(sackId, tokenId) {
    const items = [...(st.entity(sackId)?.inventory?.items || [])];
    for (const it of items) {
      try { await inv.move(sackId, tokenId, it.id, it.qty, { as: tokenId }); }
      catch (err) { toastErr(err); break; }
    }
    app.audio?.playOneShot('pickup', { volume: 0.5 });
  }

  // ---------------------------------------------------------------- 113: vender para NPCs
  const playerIds = () => new Set(Object.values(st.state.users || {}).filter(u => u.role === 'player').map(u => u.id));
  const shopOf = e => (e?.kind === 'token' ? e.shop : e?.interact?.type === 'shop' ? e.interact.shop : null);
  function isNpc(e) {
    if (!e || e.kind !== 'token') return false;
    const pl = playerIds();
    if ((e.ownerIds || []).some(u => pl.has(u))) return false;
    return !(st.actor(e.actorId)?.ownerIds || []).some(u => pl.has(u));
  }
  const isTrader = e => isNpc(e) || !!(e?.kind === 'prop' && shopOf(e));
  /** Texto do dinheiro de quem joga (ficha ou inventário do token). */
  function walletText(actor, tok = null) {
    const d = actor?.data || {};
    const sys = actor?.systemId || st.state.settings?.defaultSystem;
    const m = MONEY[sys];
    if (actor && !actor.stub && m?.coins) return Object.keys(m.coins).map(k => `${Number(d[m.base]?.[k]) || 0} ${k}`).join(' · ');
    if (actor && !actor.stub && m?.path) return `${Number(d[m.path]) || 0} ${m.unit}`;
    const k = actor && MONEY_KEYS.find(x => typeof d[x] === 'number');
    if (k) return `${d[k]} (${k})`;
    const t = tok || Object.values(st.scene?.entities || {}).find(e => e.kind === 'token' && actor && e.actorId === actor.id);
    const total = moneyTotal(inv.get(t?.id)?.items || []);
    return total ? `${fmt(total)} na mochila` : null;
  }
  async function openSell(npcId, opts = {}) {
    const npc0 = st.entity(npcId);
    if (!isTrader(npc0)) return app.toast('Ninguém para negociar.', 'info');
    const me = st.entity(opts.tokenId) || inv.actingToken(npcId) || (st.isGM ? app.interaction.selectedEntities().find(x => x.kind === 'token' && x.id !== npcId) : null);
    if (!me) return app.toast(st.isGM ? 'Selecione o token que vai vender.' : 'Você não tem um personagem nesta cena.', 'info');
    const wid = 'sell-' + npcId;
    const body = h('div.sell-win');
    let funds = null;
    const refreshFunds = () => app.socket.request('npc.funds', { sceneId: st.viewSceneId, entityId: npcId }).then(r => { funds = r; draw(); }).catch(err => { funds = { error: err.message }; draw(); });
    async function sell(ref, it, qty) {
      try {
        const r = await app.socket.request('npc.sell', { sceneId: st.viewSceneId, tokenId: me.id, targetId: npcId, from: ref, itemId: it.id, qty });
        // V8 (1.3d): jogador não vende sozinho — o pedido vai para o mestre aceitar (a resposta chega em 'sell.result')
        if (r?.pending) { app.toast(`⏳ Pedido enviado: ${qty > 1 ? qty + '× ' : ''}${it.name} por ${fmt(r.price)} — aguardando o mestre aceitar. O item continua com você até lá.`, 'info', 6000); return; }
        app.audio?.playOneShot('pickup', { volume: 0.6 });
        app.toast(`💰 Vendeu ${qty > 1 ? qty + '× ' : ''}${it.name} por ${r.text}${r.where === 'ficha' ? ' (na ficha)' : ''}.`, 'ok');
        refreshFunds();
      } catch (err) { toastErr(err); }
    }
    function draw() {
      const npc = st.entity(npcId);
      const tok = st.entity(me.id);
      if (!npc || !tok) { closeWindow(wid); return; }
      clear(body);
      const c = cur();
      const rate = sellRateOf(st.state.settings);
      const a = st.actor(tok.actorId);
      const who = npc.kind === 'prop' ? shopOf(npc)?.name || npc.name : npc.name;
      body.append(h('div.sell-head',
        h('span', `🧑‍💼 ${who || 'NPC'} tem `, h('b', funds?.error ? '?' : funds ? funds.text : '…')),
        h('span.hint', `paga ${Math.round(rate * 100)}% do valor`),
        h('span', `👛 ${tok.name}: `, h('b', walletText(a, tok) || '—'))));
      if (funds?.error) body.append(h('div.hint', funds.error));
      const lists = [[tok.id, `🎒 Mochila de ${tok.name}`, inv.get(tok.id)?.items || []]];
      if (a && !a.stub && st.ownsActor(a) && tok.invMirror !== a.id) { const s = inv.get('actor:' + a.id); if (s?.items?.length) lists.push(['actor:' + a.id, '📄 Itens da ficha', s.items]); } // V7: mochila = ficha
      let any = false;
      for (const [ref, title, items] of lists) {
        const sellable = items.filter(it => !isMoney(it));
        if (!sellable.length) continue;
        any = true;
        body.append(h('div.form-section', title));
        for (const it of sellable) {
          const one = sellPrice(it, c, st.state.settings, 1);
          const all = sellPrice(it, c, st.state.settings, it.qty || 1);
          const r = rarityOf(it, c);
          const okOne = one > 0 && (!funds || funds.error || funds.total + 1e-6 >= one);
          body.append(h('div.sell-row', { style: { '--rar': r.id === 'comum' ? 'transparent' : r.color }, title: `${it.name} · ${r.label}\nValor: ${fmt(valueOf(it))} · ${CURRENCIES[c].label}` },
            h('span', it.icon || inv.iconOf(it.kind)), h('span.grow', `${it.name}${(it.qty || 1) > 1 ? ' ×' + it.qty : ''}`),
            h('span.pr', one > 0 ? fmt(one) : 'sem valor'),
            h('button.mini' + (okOne ? '.primary' : ''), { disabled: !okOne, onclick: () => sell(ref, it, 1) }, 'Vender'),
            (it.qty || 1) > 1 ? h('button.mini', { disabled: !(all > 0 && (!funds || funds.error || funds.total + 1e-6 >= all)), title: `Todos por ${fmt(all)}`, onclick: () => sell(ref, it, it.qty) }, `Todos (${fmt(all)})`) : null));
        }
      }
      if (!any) body.append(h('div.empty', 'Nada para vender.'));
      if (st.isGM && npc.kind === 'token') body.append(h('div.panel-toolbar', { style: { marginTop: '8px' } }, h('button.mini', { onclick: () => walletDialog(npcId).then(refreshFunds) }, '💰 Carteira do NPC (mestre)…')));
    }
    if (isWindowOpen(wid)) closeWindow(wid);
    const onE = (sid, e) => { if (e?.id === npcId || e?.id === me.id) draw(); };
    const onA = x => { if (x?.id === st.entity(me.id)?.actorId) draw(); };
    st.on('entity.updated', onE); st.on('actor.updated', onA);
    openWindow(wid, { title: `💰 Vender para ${npc0.kind === 'prop' ? shopOf(npc0)?.name || npc0.name : npc0.name || 'NPC'}`, content: body, width: 440, onClose: () => { st.off('entity.updated', onE); st.off('actor.updated', onA); } });
    draw();
    refreshFunds();
  }
  async function walletDialog(id) {
    const e = st.entity(id);
    const total = e?.kind === 'prop' ? Number(shopOf(e)?.funds) || 0 : moneyTotal(inv.get(id)?.items || []);
    const t = await prompt(`Dinheiro de ${e?.name || 'NPC'} (${CURRENCIES[cur()].label})`, formatValue(total, cur()));
    if (t == null) return;
    const p = parseValue(t, cur());
    if (p == null) return app.toast('Valor inválido.', 'error');
    await app.socket.request('npc.wallet', { sceneId: st.viewSceneId, entityId: id, amount: p }).catch(toastErr);
  }

  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e || !isTrader(e) || st.ownsEntity(e) && !st.isGM) return null;
    const out = [];
    const dead = app.scenes.isDead?.(e);
    const me = inv.actingToken(e.id) || (st.isGM ? app.interaction.selectedEntities().find(x => x.kind === 'token' && x.id !== e.id) : null);
    if (!dead && (st.isGM || e.disposition !== 'hostile') && me) out.push({ icon: '💰', label: `Vender itens a ${e.kind === 'prop' ? shopOf(e)?.name || e.name || 'loja' : e.name || 'NPC'}…`, action: () => openSell(e.id, { tokenId: me.id }) });
    if (st.isGM) out.push({ icon: '👛', label: `Carteira de ${e.name || 'NPC'}…`, action: () => walletDialog(e.id) });
    return out;
  });

  // ---------------------------------------------------------------- ajustes do mestre: economia
  app.settingsSections.push({
    title: '💰 Economia (valor dos itens e dinheiro)', gm: true,
    render(el) {
      const s = st.state.settings?.economy || {};
      const set = (k, v) => app.socket.request('room.settings', { changes: { ['economy.' + k]: v } }).catch(toastErr);
      const autoLabel = CURRENCIES[currencyFor({ defaultSystem: st.state.settings?.defaultSystem })].label;
      const rate = h('span.hint', `${Math.round(sellRateOf(st.state.settings) * 100)}%`);
      el.append(
        h('label.form-row', h('span.form-label', 'Moeda da mesa'), h('select', { onchange: ev => set('currency', ev.target.value) },
          h('option', { value: 'auto', selected: !s.currency || s.currency === 'auto' }, `Automática pelo sistema (${autoLabel})`),
          Object.values(CURRENCIES).map(c => h('option', { value: c.id, selected: s.currency === c.id }, c.label)))),
        h('div.hint', 'Itens medievais usam os preços dos livros de D&D (pc, pp, po, pl); itens modernos, preços reais. 1 po ≈ R$ 100.'),
        h('label.form-row', h('span.form-label', 'NPCs pagam'), h('input', { type: 'range', min: 0.1, max: 1, step: 0.05, value: sellRateOf(st.state.settings), style: { flex: 1 }, oninput: ev => { rate.textContent = Math.round(ev.target.value * 100) + '%'; }, onchange: ev => set('sellRate', Number(ev.target.value)) }), rate),
        h('label.check-row', h('input', { type: 'checkbox', checked: s.npcMoney !== false, onchange: ev => set('npcMoney', ev.target.checked) }), 'NPCs novos (e os sem carteira) recebem dinheiro no inventário'),
        h('div.panel-toolbar', h('button.mini', { onclick: () => app.socket.request('npc.seedMoney', { sceneId: st.viewSceneId }).then(r => app.toast(`💰 ${r?.n || 0} NPC(s) receberam dinheiro.`, 'ok')).catch(toastErr) }, '💰 Dar dinheiro aos NPCs desta cena')),
        h('div.il-legend', RARITIES.map(r => h('span', h('i', { style: { background: r.color } }), r.label))),
      );
    },
  });

  app.economy = { currency: cur, format: fmt, valueOf, rarityOf: it => rarityOf(it, cur()), openSell, walletText, walletDialog, isTrader };
}
