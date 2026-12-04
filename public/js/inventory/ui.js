// Interface do inventário (pacote I): janela com grade de slots (arrastar entre inventários, pilhas, peso,
// trancado), painel embutível para a aba do jogador (H) e soltar item no mapa (chão, outro contêiner, outro token).
import { h, clear, openWindow, closeWindow, isWindowOpen, modal, confirm } from '../ui/dom.js';
import { ensureStyle } from './style.js';
import { KINDS, slotMap, totalWeight, itemWeight, durabilityHint, chargeNow, MAX_SLOTS, DEFAULT_SLOTS } from './model.js';

const MIME = 'application/x-vtt-item';
let dragInfo = null; // { ref, itemId, qty } — dragover não lê dataTransfer em todos os navegadores

const fmtW = w => (Math.round(w * 100) / 100).toLocaleString('pt-BR');
const pct = v => Math.round(Math.max(0, Math.min(1, v)) * 100);

export function createInventoryUI(app) {
  ensureStyle();
  const st = app.store;
  const inv = app.inventory;
  const live = new Set(); // { refs:Set, render(), ak() }
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const isActorRef = ref => typeof ref === 'string' && ref.startsWith('actor:');
  const nameOf = ref => {
    if (isActorRef(ref)) return `📄 Ficha de ${st.actor(ref.slice(6))?.name || '?'}`;
    const e = st.entity(ref);
    const i = inv.get(ref);
    return i?.name || e?.name || (e?.kind === 'token' ? 'Personagem' : 'Contêiner');
  };

  // ---------------------------------------------------------------- atualização ao vivo
  let pending = false;
  const schedule = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      for (const l of [...live]) { try { l.render(); } catch (err) { console.warn('[inventário]', err); } }
    });
  };
  const RELEVANT = /^(inventory|gear|interact|held|pose|drunk|alcoholResistance|name|ownerIds|hidden|actorId|itemFx|equipped|invMirror)/;
  st.on('entity.updated', (sid, e, ch) => {
    if (sid !== st.viewSceneId || !live.size) return;
    if (ch && !Object.keys(ch).some(k => RELEVANT.test(k))) return;
    for (const l of live) if (l.refs.has(e.id) || l.any) { schedule(); return; }
  });
  st.on('entity.deleted', () => { if (live.size) schedule(); });
  st.on('entity.created', (sid, e) => { if (live.size && e?.kind === 'token') schedule(); });
  st.on('actor.updated', a => { for (const l of live) if (l.refs.has('actor:' + a?.id)) { schedule(); return; } });
  st.on('view.scene', () => { if (live.size) schedule(); });
  // regra dos 2 m: quando o acesso muda (andou para perto/longe) redesenha
  setInterval(() => {
    for (const l of live) {
      const k = l.ak?.();
      if (k !== l._ak) { l._ak = k; schedule(); }
    }
  }, 700);

  // ---------------------------------------------------------------- controlador (seleção) de uma janela/painel
  function makeCtl(extra = {}) {
    const ctl = {
      sel: null, panes: [], acting: null, ...extra,
      select(ref, itemId) { ctl.sel = itemId ? { ref, itemId } : null; ctl.render?.(); },
      other(ref) { return ctl.panes.map(p => p.ref).find(r => r !== ref) || null; },
    };
    return ctl;
  }

  // ---------------------------------------------------------------- grade de slots
  function barOf(it, ref) {
    const e = !isActorRef(ref) ? st.entity(ref) : null;
    if (it.kind === 'flashlight' || it.kind === 'nvg') {
      const slot = it.kind === 'flashlight' ? 'flashlight' : 'nvg';
      const g = e?.gear?.[slot];
      const eq = g?.itemId === it.id;
      const b = eq ? chargeNow(g, app.socket.serverNow()) : (it.data?.battery ?? 0);
      return { v: b, eq, on: eq && g?.on };
    }
    if (it.kind === 'battery') return { v: it.data?.charge ?? 1 };
    if (it.kind === 'magazine' && it.data?.capacity) return { v: (it.data.rounds ?? 0) / it.data.capacity };
    if (it.kind === 'jerrycan' && it.data?.capacity) return { v: (it.data.fuel ?? 0) / it.data.capacity };
    return null;
  }
  function tipOf(it) {
    const k = inv.labelOf(it.kind);
    const lines = [`${it.name}${it.qty > 1 ? ' ×' + it.qty : ''}`, k];
    if (it.weight) lines.push(`Peso: ${fmtW(it.weight)} kg${it.qty > 1 ? ` (total ${fmtW(itemWeight(it))})` : ''}`);
    if (it.data?.durability != null) lines.push(`Durabilidade: ${it.data.durability}/10 (${durabilityHint(it.data.durability)})`);
    if (it.data?.alcohol != null) lines.push(`Teor alcoólico: ${Math.round(it.data.alcohol * 100)}%`);
    if (it.data?.caliber) lines.push(`Calibre: ${it.data.caliber}`);
    if (it.data?.quality) lines.push(`Qualidade: ${'★'.repeat(Math.round(it.data.quality))}`);
    if (it.desc) lines.push(it.desc);
    for (const fn of inv.tipExtras || []) { try { const x = fn(it); if (x) lines.push(x); } catch { } } // V5: valor/raridade
    return lines.join('\n');
  }

  function pane(ref, ctl, opts = {}) {
    const el = h('div.inv-pane');
    const p = { ref, el, render: null };
    p.render = () => {
      clear(el);
      const data = inv.get(ref);
      const e = isActorRef(ref) ? null : st.entity(ref);
      if (!data) { el.append(h('div.empty', 'Sem inventário.')); return; }
      const acc = inv.accessInfo(ref, ctl.acting);
      const items = data.items;
      const w = totalWeight(items);
      const meta = data.sheet ? `${items.length} itens` : `${items.length}/${data.slots} slots${w || data.maxWeight ? ` · ${fmtW(w)}${data.maxWeight ? '/' + fmtW(data.maxWeight) : ''} kg` : ''}`;
      el.append(h('div.inv-head',
        h('span.inv-title', { title: nameOf(ref) }, (opts.icon || (e?.kind === 'token' ? '🎒' : data.sheet ? '📄' : '🧰')) + ' ' + (opts.title || nameOf(ref))),
        (e ? inv.isLockedEntity(e, data) : data.locked) ? h('span', { title: 'Trancado' }, '🔒') : null,
        (data.linkedUsers || []).includes(st.user.id) ? h('span', { title: 'Vinculado a você pelo mestre' }, '🔗') : null,
        h('span.inv-meta', meta)));
      if (data.sheet) { el.append(sheetList(ref, ctl, data)); return; }
      const grid = h('div.inv-grid' + (opts.compact ? '.compact' : ''));
      const at = slotMap(items, data.slots);
      const total = Math.max(data.slots, at.length);
      for (let i = 0; i < total; i++) {
        const it = at[i];
        const cell = h('div.inv-slot' + (it ? '.filled' : '') + (i >= data.slots ? '.locked-slot' : ''), { dataset: { slot: i } });
        if (it) {
          const bar = barOf(it, ref);
          cell.title = tipOf(it);
          cell.append(h('span.inv-icon', it.icon || inv.iconOf(it.kind)));
          if (it.qty > 1) cell.append(h('span.inv-qty', it.qty > 999 ? '999+' : String(it.qty)));
          if (bar) cell.append(h('span.inv-bar', h('i', { style: { width: pct(bar.v) + '%', background: bar.v < 0.2 ? 'var(--danger)' : bar.v < 0.5 ? 'var(--warn)' : 'var(--ok)' } })));
          if (bar?.eq) cell.append(h('span.inv-tag', { title: bar.on ? 'Equipado e ligado' : 'Equipado' }, bar.on ? '💡' : '✔️'));
          else if (it.kind === 'weapon' && e?.equipped?.weaponId && String(e.equipped.weaponId).replace(/^tpl:/, '') === String(it.data?.weaponId || '').replace(/^tpl:/, '')) cell.append(h('span.inv-tag', { title: e.equipped.drawn === false ? 'Arma no coldre/bainha' : 'Empunhada' }, e.equipped.drawn === false ? '🎒' : '✔️')); // V7 (10): equipamento = estado do item
          for (const fn of inv.slotDecor || []) { try { fn(it, cell, ref); } catch { } } // V5: cor da raridade
          if (ctl.sel?.ref === ref && ctl.sel.itemId === it.id) cell.classList.add('sel');
          cell.addEventListener('click', () => ctl.select(ref, it.id));
          cell.addEventListener('dblclick', () => quick(ref, it, ctl));
          if (acc.ok) {
            cell.draggable = true;
            cell.addEventListener('dragstart', ev => {
              const qty = ev.shiftKey ? 1 : ev.altKey ? Math.max(1, Math.floor(it.qty / 2)) : it.qty;
              dragInfo = { ref, itemId: it.id, qty, icon: it.icon };
              try { ev.dataTransfer.setData(MIME, JSON.stringify(dragInfo)); ev.dataTransfer.setData('text/plain', it.name); } catch { }
              ev.dataTransfer.effectAllowed = 'move';
              cell.classList.add('dragging');
            });
            cell.addEventListener('dragend', () => { cell.classList.remove('dragging'); setTimeout(() => { dragInfo = null; }, 0); });
          }
        }
        if (acc.ok) bindDrop(cell, ref, i, ctl);
        grid.append(cell);
      }
      el.append(grid);
      if (acc.ok) bindDrop(el, ref, null, ctl);
      if (!acc.ok) el.append(h('div.inv-block', acc.reason || 'Sem acesso'));
      // inventário da FICHA do token (convivência com o inventário do sistema) — V7 (10): token com ficha já mostra
      // o inventário da ficha (é o mesmo, server/mods/invlink.js); não há mais um bloco separado
      if (e?.kind === 'token' && opts.sheet !== false && !e.actorId) {
        const a = st.actor(e.actorId);
        if (a && !a.stub && st.ownsActor(a)) el.append(sheetBlock('actor:' + a.id, ref, ctl));
      }
    };
    return p;
  }

  function bindDrop(target, ref, slot, ctl) {
    target.addEventListener('dragover', ev => {
      if (!dragInfo && !ev.dataTransfer.types.includes(MIME)) return;
      ev.preventDefault();
      ev.stopPropagation();
      ev.dataTransfer.dropEffect = 'move';
      if (slot != null) target.classList.add('over');
    });
    target.addEventListener('dragleave', () => target.classList.remove('over'));
    target.addEventListener('drop', ev => {
      target.classList.remove('over');
      let d = dragInfo;
      if (!d) { try { d = JSON.parse(ev.dataTransfer.getData(MIME) || 'null'); } catch { d = null; } }
      if (!d) return;
      ev.preventDefault();
      ev.stopPropagation();
      dragInfo = null;
      moveItem(d.ref, ref, d.itemId, d.qty, { toSlot: slot, as: ctl.acting }).then(() => { if (ctl.sel?.itemId === d.itemId && d.ref !== ref) ctl.sel = null; });
    });
  }

  function moveItem(from, to, itemId, qty, opts = {}) {
    return inv.move(from, to, itemId, qty, opts).then(r => {
      if (from !== to) app.audio?.playOneShot('pickup', { volume: 0.45 });
      if (r?.left) app.toast(`Só coube parte (${r.moved}).`, 'info');
      return r;
    }).catch(toastErr);
  }

  /** Duplo clique: com dois inventários abertos, transfere; senão usa o item. */
  function quick(ref, it, ctl) {
    const other = ctl.other(ref);
    if (other && inv.accessInfo(other, ctl.acting).ok) return moveItem(ref, other, it.id, it.qty, { as: ctl.acting });
    if (inv.kinds.get(it.kind)?.use && inv.accessInfo(ref, ctl.acting).ok) return useItem(ref, it, ctl);
    ctl.select(ref, it.id);
  }

  function useItem(ref, it, ctl, args = {}) {
    return inv.use(ref, it.id, { by: tokenFor(ref, ctl), args }).catch(toastErr);
  }
  const tokenFor = (ref, ctl) => (!isActorRef(ref) && st.entity(ref)?.kind === 'token' && st.ownsEntity(st.entity(ref)) ? ref : ctl.acting || inv.actingToken(ref)?.id || null);

  // ---------------------------------------------------------------- ficha (lista simples)
  function sheetList(ref, ctl, data) {
    const box = h('div');
    if (!data.items.length) box.append(h('div.empty', 'Nada na ficha.'));
    const tok = ctl.acting || ctl.panes.find(p => !isActorRef(p.ref))?.ref;
    for (const it of data.items) {
      box.append(h('div.inv-sheet-row', { draggable: true, ondragstart: ev => { dragInfo = { ref, itemId: it.id, qty: it.qty }; try { ev.dataTransfer.setData(MIME, JSON.stringify(dragInfo)); } catch { } } },
        h('span', it.icon || '📦'), h('span.grow', { title: tipOf(it) }, `${it.name}${it.qty > 1 ? ' ×' + it.qty : ''}`),
        tok ? h('button.mini', { title: 'Passar para a mochila do token', onclick: () => moveItem(ref, tok, it.id, it.qty, { as: tok }) }, '→ 🎒') : null));
    }
    bindDrop(box, ref, null, ctl);
    return box;
  }
  function sheetBlock(sheetRef, tokenRef, ctl) {
    const det = h('details.inv-sheet');
    const data = inv.get(sheetRef);
    det.append(h('summary.hint', `📄 Inventário da ficha (${data?.items.length || 0}) — arraste para cá para guardar na ficha`));
    det.addEventListener('toggle', () => { ctl._sheetOpen = det.open; });
    det.open = !!ctl._sheetOpen;
    const box = h('div');
    for (const it of data?.items || []) {
      box.append(h('div.inv-sheet-row', h('span', it.icon || '📦'), h('span.grow', { title: tipOf(it) }, `${it.name}${it.qty > 1 ? ' ×' + it.qty : ''}`),
        h('button.mini', { title: 'Passar para a mochila (grade acima)', onclick: () => moveItem(sheetRef, tokenRef, it.id, it.qty, { as: tokenRef }) }, '↑ 🎒')));
    }
    const drop = h('div.inv-drop', 'Solte um item aqui para guardar na ficha');
    drop.addEventListener('dragover', ev => { if (!dragInfo) return; ev.preventDefault(); ev.stopPropagation(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', ev => { drop.classList.remove('over'); const d = dragInfo; if (!d) return; ev.preventDefault(); ev.stopPropagation(); dragInfo = null; moveItem(d.ref, sheetRef, d.itemId, d.qty, { as: tokenRef }); });
    det.append(box, drop);
    return det;
  }

  // ---------------------------------------------------------------- detalhes do item selecionado
  function details(ctl) {
    const box = h('div.inv-details');
    const s = ctl.sel;
    const data = s && inv.get(s.ref);
    const it = data?.items.find(x => x.id === s.itemId);
    if (!it) { box.append(h('div.hint', 'Clique num item para ver detalhes. Arraste entre as grades (Shift = 1, Alt = metade) ou solte no mapa: no chão, num baú/carro ou em outro personagem. Duplo clique transfere ou usa.')); return box; }
    const ref = s.ref;
    const e = isActorRef(ref) ? null : st.entity(ref);
    const acc = inv.accessInfo(ref, ctl.acting);
    const own = isActorRef(ref) ? st.ownsActor(st.actor(ref.slice(6))) : (e?.kind === 'token' && st.ownsEntity(e));
    const def = inv.kinds.get(it.kind) || {};
    const by = tokenFor(ref, ctl);
    const kctx = { app, inv, ref, item: it, token: by ? st.entity(by) : null, by, ctl, gm: st.isGM, own, access: acc.ok, rerender: () => ctl.render?.() };
    box.append(h('div.inv-dname', h('span.inv-dicon', it.icon || inv.iconOf(it.kind)), h('div', h('div', `${it.name}${it.qty > 1 ? ' ×' + it.qty : ''}`), h('div.inv-dkind', inv.labelOf(it.kind)))));
    if (it.desc) box.append(h('div.hint', it.desc));
    if (it.weight) box.append(h('div.inv-stat', h('span', 'Peso'), h('span', `${fmtW(it.weight)} kg${it.qty > 1 ? ` (total ${fmtW(itemWeight(it))} kg)` : ''}`)));
    try { const extra = def.details?.(kctx); if (extra) box.append(extra); } catch (err) { console.warn('[inventário] detalhes', err); }
    for (const fn of inv.detailExtras || []) { try { const x = fn(kctx); if (x) box.append(x); } catch (err) { console.warn('[inventário] detalhes', err); } }
    const acts = h('div.inv-actions');
    if (acc.ok && def.use) {
      let label = 'Usar';
      try { if (def.useLabel) label = def.useLabel(it, kctx); } catch { }
      if (label) acts.append(h('button.mini.primary', { onclick: () => useItem(ref, it, ctl) }, label));
    }
    for (const b of def.actions?.(kctx) || []) acts.append(h('button.mini', { title: b.title || '', onclick: () => Promise.resolve(b.run()).catch(toastErr) }, b.label));
    const other = ctl.other(ref);
    if (other && acc.ok && inv.accessInfo(other, ctl.acting).ok) {
      acts.append(h('button.mini', { onclick: () => moveItem(ref, other, it.id, it.qty, { as: ctl.acting }) }, `→ ${nameOf(other)}`));
      if (it.qty > 1) acts.append(h('button.mini', { title: 'Só 1', onclick: () => moveItem(ref, other, it.id, 1, { as: ctl.acting }) }, '→ 1'));
    }
    if (!data.sheet && acc.ok && it.qty > 1) {
      acts.append(h('button.mini', {
        title: 'Divide a pilha ao meio num slot livre', onclick: () => {
          const at = slotMap(data.items, data.slots);
          const free = at.findIndex((x, i) => !x && i < data.slots);
          if (free < 0) return app.toast('Sem slot livre para dividir.', 'info');
          moveItem(ref, ref, it.id, Math.floor(it.qty / 2), { toSlot: free, as: ctl.acting });
        },
      }, '✂️ Dividir'));
    }
    if (!data.sheet && own && e?.kind === 'token' && !e.held) acts.append(h('button.mini', { title: 'Segurar na mão (o personagem mostra o objeto)', onclick: () => inv.hold(ref, it.id).catch(toastErr) }, '✋ Segurar'));
    if (!data.sheet && acc.ok) acts.append(h('button.mini', { title: 'Larga no chão à frente do personagem (fica num saco que qualquer um pode abrir)', onclick: () => dropFront(ref, it, ctl) }, '⬇️ Largar'));
    if (own || st.isGM) acts.append(h('button.mini.danger', { onclick: async () => { if (await confirm('Descartar item', `Destruir ${it.qty > 1 ? it.qty + '× ' : ''}${it.name}?`)) inv.remove(ref, it.id, it.qty).then(() => ctl.select(null)).catch(toastErr); } }, '🗑'));
    if (st.isGM && !data.sheet) acts.append(h('button.mini', { onclick: () => editItem(ref, it) }, '✏️ Editar'));
    box.append(acts);
    return box;
  }

  function dropFront(ref, it, ctl) {
    const e = !isActorRef(ref) ? st.entity(ref) : null;
    const tok = e?.kind === 'token' ? e : st.entity(ctl.acting || inv.actingToken(ref)?.id);
    let pos = null;
    if (tok) {
      const v = app.scenes.view(tok.id);
      const p = v ? [v.displayPos.x, v.displayPos.y, v.displayPos.z] : tok.position;
      const f = tok.facing || 0;
      pos = [p[0] + Math.cos(f) * 0.7, p[1], p[2] + Math.sin(f) * 0.7];
      const y = app.scenes.surfaceHeightAt?.(pos[0], pos[2], p[1] + 0.5);
      if (Number.isFinite(y)) pos[1] = y;
      pos = pos.map(n => Math.round(n * 1000) / 1000);
    }
    inv.drop(ref, it.id, it.qty, pos, { as: tok?.id }).then(() => { ctl.select(null); app.audio?.playOneShot('pickup', { volume: 0.4 }); }).catch(toastErr);
  }

  // ---------------------------------------------------------------- editor de item (mestre)
  async function editItem(ref, it, isNew = false) {
    const def = inv.kinds.get(it.kind) || {};
    const v = { kind: it.kind, name: it.name, icon: it.icon, qty: it.qty, weight: it.weight ?? '', desc: it.desc || '', data: JSON.parse(JSON.stringify(it.data || {})) };
    const body = h('div.inv-edit');
    const row = (label, input, hint) => h('label.form-row', h('span', label), input, hint ? h('span.hint', hint) : null);
    const draw = () => {
      clear(body);
      const d = inv.kinds.get(v.kind) || {};
      const kindSel = h('select', { onchange: ev => { v.kind = ev.target.value; draw(); } }, Object.keys(KINDS).map(k => h('option', { value: k, selected: k === v.kind }, `${inv.iconOf(k)} ${inv.labelOf(k)}`)));
      body.append(
        row('Tipo', kindSel),
        row('Ícone', h('input', { value: v.icon, maxlength: 8, style: { width: '70px', flex: '0 0 auto' }, oninput: ev => { v.icon = ev.target.value; } })),
        row('Nome', h('input', { value: v.name, oninput: ev => { v.name = ev.target.value; } })),
        row('Quantidade', h('input', { type: 'number', min: 1, max: 9999, value: v.qty, oninput: ev => { v.qty = Number(ev.target.value) || 1; } })),
        row('Peso (kg)', h('input', { type: 'number', min: 0, step: 0.1, value: v.weight, placeholder: 'sem peso', oninput: ev => { v.weight = ev.target.value; } })),
        row('Descrição', h('input', { value: v.desc, oninput: ev => { v.desc = ev.target.value; } })),
      );
      for (const f of d.fields || []) {
        const cur = getP(v.data, f.key) ?? f.default;
        let input;
        const set = val => { setP(v.data, f.key, val); if (f.redraw) draw(); };
        if (f.type === 'range') {
          const out = h('span.hint', f.fmt ? f.fmt(cur) : String(cur));
          input = h('span', { style: { display: 'flex', gap: '6px', flex: '1', alignItems: 'center' } }, h('input', { type: 'range', min: f.min, max: f.max, step: f.step || 1, value: cur ?? f.min, style: { flex: '1' }, oninput: ev => { const n = Number(ev.target.value); set(n); out.textContent = f.fmt ? f.fmt(n) : String(n); } }), out);
        } else if (f.type === 'select') input = h('select', { onchange: ev => set(ev.target.value) }, f.options.map(([val, lab]) => h('option', { value: val, selected: String(val) === String(cur) }, lab)));
        else if (f.type === 'checkbox') input = h('input', { type: 'checkbox', checked: !!cur, onchange: ev => set(ev.target.checked) });
        else if (f.type === 'color') input = h('input', { type: 'color', value: cur || '#ffffff', oninput: ev => set(ev.target.value) });
        else if (f.type === 'number') input = h('input', { type: 'number', min: f.min, max: f.max, step: f.step || 1, value: cur ?? '', oninput: ev => set(ev.target.value === '' ? undefined : Number(ev.target.value)) });
        else input = h('input', { value: cur ?? '', placeholder: f.placeholder || '', oninput: ev => set(ev.target.value || undefined) });
        body.append(row(f.label, input, f.hint));
      }
      for (const fn of inv.editorExtras || []) { try { const x = fn(v, { row, isNew, redraw: draw }); if (x) body.append(...[].concat(x)); } catch (err) { console.warn('[inventário] editor', err); } }
      const raw = h('textarea', { rows: 4, oninput: ev => { try { v.data = JSON.parse(ev.target.value || '{}'); raw.style.borderColor = ''; } catch { raw.style.borderColor = 'var(--danger)'; } } });
      raw.value = JSON.stringify(v.data, null, 1);
      body.append(h('details', h('summary.hint', 'Dados avançados (JSON)'), raw));
    };
    draw();
    const ok = await modal({ title: isNew ? 'Novo item' : `Editar ${it.name}`, content: body, width: 460, buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar', primary: true, value: true }] });
    if (!ok) return;
    const changes = { kind: v.kind, name: v.name, icon: v.icon, qty: v.qty, weight: v.weight === '' ? null : Number(v.weight), desc: v.desc, data: v.data };
    if (isNew) return inv.add(ref, { ...changes, weight: changes.weight ?? undefined }).catch(toastErr);
    return inv.edit(ref, it.id, changes).catch(toastErr);
  }
  const getP = (o, p) => String(p).split('.').reduce((a, k) => a?.[k], o);
  const setP = (o, p, val) => { const ks = String(p).split('.'); let c = o; for (const k of ks.slice(0, -1)) c = (c[k] ||= {}); if (val === undefined) delete c[ks[ks.length - 1]]; else c[ks[ks.length - 1]] = val; };

  // ---------------------------------------------------------------- ferramentas do mestre
  function gmTools(ref, ctl) {
    if (!st.isGM || isActorRef(ref)) return null;
    const e = st.entity(ref);
    const data = inv.get(ref);
    if (!e || !data) return null;
    const det = h('details.inv-gm');
    det.open = !!ctl._gmOpen;
    det.addEventListener('toggle', () => { ctl._gmOpen = det.open; });
    det.append(h('summary', `⚙️ Mestre — ${nameOf(ref)}`));
    const slots = h('input', { type: 'number', min: 1, max: MAX_SLOTS, value: data.slots });
    const maxW = h('input', { type: 'number', min: 0, step: 0.5, value: data.maxWeight || '', placeholder: '∞' });
    const reach = h('input', { type: 'number', min: 0, max: 20, step: 0.5, value: data.reach ?? '', placeholder: 'auto' });
    const name = h('input', { value: e.inventory?.name || '', placeholder: e.name || 'Nome do contêiner' });
    det.append(
      h('div.panel-toolbar', h('span.hint', 'Slots'), slots, h('button.mini', { onclick: () => inv.setSlots(ref, Number(slots.value)).catch(toastErr) }, 'Aplicar'),
        h('label.check-row', h('input', { type: 'checkbox', checked: !!data.locked, onchange: ev => inv.config(ref, { locked: ev.target.checked }).catch(toastErr) }), '🔒 Trancado')),
      h('div.panel-toolbar', h('span.hint', 'Peso máx. (kg)'), maxW, h('span.hint', 'Alcance extra (m)'), reach, h('button.mini', { onclick: () => inv.config(ref, { maxWeight: Number(maxW.value) || 0, reach: reach.value === '' ? 0 : Number(reach.value) }).catch(toastErr) }, 'Aplicar')),
      h('div.panel-toolbar', h('span.hint', 'Nome'), name, h('button.mini', { onclick: () => inv.config(ref, { name: name.value.trim() }).catch(toastErr) }, 'Aplicar')),
    );
    // vínculos
    const users = Object.values(st.state.users || {}).filter(u => u.role !== 'gm' && !u.stream);
    if (users.length) {
      const linked = new Set(data.linkedUsers || []);
      det.append(h('div.hint', '🔗 Vinculados (acessam de qualquer lugar, mesmo trancado):'), h('div.inv-users', users.map(u => h('label.check-row', h('input', { type: 'checkbox', checked: linked.has(u.id), onchange: ev => { ev.target.checked ? linked.add(u.id) : linked.delete(u.id); inv.link(ref, [...linked]).catch(toastErr); } }), u.name))));
    }
    // itens prontos
    const presets = inv.presets || [];
    if (presets.length) {
      const cats = [...new Set(presets.map(p => p.cat || 'Outros'))];
      const sel = h('select', { style: { flex: '1', minWidth: '0' } }, cats.map(c => h('optgroup', { label: c }, presets.filter(p => (p.cat || 'Outros') === c).map(p => h('option', { value: p.id }, `${p.item.icon || inv.iconOf(p.item.kind)} ${p.item.name}`)))));
      const qty = h('input', { type: 'number', min: 1, max: 999, value: 1, style: { width: '56px' } });
      det.append(h('div.form-section', '➕ Item pronto'), h('div.panel-toolbar', sel, qty, h('button.mini.primary', { onclick: () => { const p = presets.find(x => x.id === sel.value); if (p) inv.add(ref, { ...p.item, qty: (Number(qty.value) || 1) * (p.item.qty || 1) }).catch(toastErr); } }, 'Adicionar')));
    }
    det.append(h('div.panel-toolbar', h('button.mini', { onclick: () => editItem(ref, { kind: 'generic', name: 'Item', icon: '📦', qty: 1 }, true) }, '➕ Item personalizado…'),
      e.kind !== 'token' ? h('button.mini', { onclick: () => app.openLinks?.(ref) }, '🔗 Vínculos de ação') : null));
    for (const fn of inv.gmExtras || []) { try { const x = fn(ref, { ctl }); if (x) det.append(x); } catch (err) { console.warn('[inventário] gm', err); } }
    return det;
  }

  // ---------------------------------------------------------------- janela
  async function open(ref, opts = {}) {
    if (!ref) return null;
    const actorRef = isActorRef(ref);
    const e = actorRef ? null : st.entity(ref);
    if (!actorRef && !e) return null;
    if (e && !inv.get(ref)) {
      if (st.isGM && opts.create !== false) await inv.create(ref).catch(toastErr);
      else { app.toast('Isso não guarda itens.', 'info'); return null; }
    }
    // baú/móvel com tampa ou porta: abre antes (o servidor checa a tranca)
    if (e && e.kind !== 'token' && ['chest', 'storage'].includes(e.interact?.type) && e.interact.state !== 'open' && opts.lid !== false) {
      const r = await st.interact(e.id, 'open').catch(err => ({ error: err }));
      if (r?.error) { if (!st.isGM) { toastErr(r.error); return null; } }
      else if (r?.result === 'locked' && !inv.accessInfo(ref).ok) { app.toast('🔒 Está trancado.', 'info'); return null; }
    }
    // porta-malas do veículo (pacote C): abre a tampa
    if (e && e.interact?.type === 'vehicle' && !e.vehicle?.trunk && !e.inventory?.noLid && opts.lid !== false) st.interact(e.id, 'trunk').catch(() => { });
    const wid = 'inv-' + ref;
    const acting = opts.as || (e?.kind === 'token' && st.ownsEntity(e) ? null : inv.actingToken(e?.id || null)?.id) || null;
    if (isWindowOpen(wid)) { const w = openWindow(wid, {}); w?._inv?.render(); return w; }
    const ctl = makeCtl({ acting });
    const body = h('div.inv-scroll');
    const container = !actorRef && e.kind !== 'token';
    ctl.panes = [pane(ref, ctl)];
    if (container && acting && acting !== ref) ctl.panes.push(pane(acting, ctl, { title: `Mochila — ${st.entity(acting)?.name || 'eu'}`, icon: '🎒' }));
    else if (e?.kind === 'token' && !st.ownsEntity(e) && acting) ctl.panes.push(pane(acting, ctl, { title: `Mochila — ${st.entity(acting)?.name || 'eu'}`, icon: '🎒' }));
    const entry = { refs: new Set(), render: null, ak: null, _ak: null };
    ctl.render = () => {
      if (!actorRef && !st.entity(ref)) { closeWindow(wid); return; }
      entry.refs = new Set(ctl.panes.map(p => p.ref));
      for (const p of ctl.panes) { const t = !isActorRef(p.ref) && st.entity(p.ref); if (t?.actorId) entry.refs.add('actor:' + t.actorId); }
      const keepScroll = body.scrollTop;
      clear(body);
      const cols = h('div.inv-win', ctl.panes.map(p => { p.render(); return h('div.inv-col', p.el); }));
      body.append(cols, details(ctl));
      for (const p of ctl.panes) {
        if (isActorRef(p.ref)) continue;
        for (const fn of inv.windowExtras || []) { try { const x = fn(p.ref, { ctl, app }); if (x) body.append(x); } catch (err) { console.warn('[inventário] extra', err); } }
      }
      const g = gmTools(ref, ctl);
      if (g) body.append(g);
      body.scrollTop = keepScroll;
    };
    entry.render = ctl.render;
    entry.ak = () => ctl.panes.map(p => inv.accessInfo(p.ref, ctl.acting).ok).join(',');
    entry._ak = entry.ak();
    live.add(entry);
    const title = `${e?.kind === 'token' ? '🎒' : actorRef ? '📄' : '🧰'} ${nameOf(ref)}`;
    const w = openWindow(wid, { title, content: body, width: ctl.panes.length > 1 ? 740 : 420, onClose: () => live.delete(entry) });
    w._inv = ctl;
    ctl.render();
    return w;
  }

  function close(ref) { closeWindow('inv-' + ref); }

  // ---------------------------------------------------------------- painel embutível (aba do jogador, H)
  function renderPanel(el, opts = {}) {
    const host = h('div.inv-panel-host');
    el.append(host);
    const ctl = makeCtl();
    const entry = { refs: new Set(), any: !opts.tokenIds, render: null, ak: null, _ak: null };
    const ids = () => {
      const want = typeof opts.tokenIds === 'function' ? opts.tokenIds() : opts.tokenIds;
      if (want?.length) return want.filter(id => st.entity(id));
      const mine = st.myTokens().map(t => t.id);
      if (mine.length) return mine;
      if (st.isGM) return app.interaction.selectedEntities().filter(x => x.kind === 'token').map(x => x.id);
      return [];
    };
    ctl.render = () => {
      clear(host);
      const list = ids();
      ctl.acting = list[0] || null;
      ctl.panes = list.map(id => pane(id, ctl, { compact: !!opts.compact }));
      entry.refs = new Set(list);
      for (const id of list) { const t = st.entity(id); if (t?.actorId) entry.refs.add('actor:' + t.actorId); }
      if (!list.length) { host.append(h('div.empty', st.isGM ? 'Selecione um token para ver o inventário.' : 'Você ainda não tem um personagem nesta cena.')); return; }
      for (const p of ctl.panes) { p.render(); host.append(p.el); }
      host.append(details(ctl));
      for (const id of list.slice(0, 1)) for (const fn of inv.windowExtras || []) { try { const x = fn(id, { ctl, app, panel: true }); if (x) host.append(x); } catch (err) { console.warn('[inventário] extra', err); } }
    };
    entry.render = ctl.render;
    entry.ak = () => ids().join(',');
    entry._ak = entry.ak();
    live.add(entry);
    const offSel = st.isGM ? (app.interaction.on?.('selection', () => schedule()) || null) : null;
    ctl.render();
    return {
      el: host,
      update: () => ctl.render(),
      destroy: () => { live.delete(entry); host.remove(); if (typeof offSel === 'function') offSel(); },
    };
  }

  // ---------------------------------------------------------------- soltar item no mapa
  const canvas = app.engine?.canvas;
  if (canvas) {
    const HELD_MIME = 'application/x-vtt-held'; // V8 (2.4c): o item da MÃO (mods/stow.js) também pode ser arrastado sobre objetos
    canvas.addEventListener('dragover', ev => { if (dragInfo || ev.dataTransfer?.types?.includes?.(HELD_MIME)) { ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; } });
    canvas.addEventListener('drop', ev => {
      let d = dragInfo;
      let fromHand = false;
      if (!d) {
        const tid = ev.dataTransfer?.getData?.(HELD_MIME);
        const tk = tid && st.entity(tid);
        if (!tk?.held?.item) return;
        d = { ref: tid, itemId: 'held', qty: 1 };
        fromHand = true;
      }
      dragInfo = null;
      ev.preventDefault();
      let hit = null;
      try { hit = app.scenes.pick(app.interaction.ndc(ev)); } catch { }
      const t = hit?.entity;
      // V8 (2.4c): alvos registrados (chave → porta, tábuas → porta/janela, fusível → gerador, controle → ar-condicionado…)
      if (inv.dropTargets?.length) {
        const item = fromHand ? st.entity(d.ref)?.held?.item : (inv.get(d.ref)?.items || []).find(x => x.id === d.itemId);
        const fromEnt = !isActorRef(d.ref) ? st.entity(d.ref) : null;
        const actTok = fromHand ? fromEnt : fromEnt?.kind === 'token' ? fromEnt : inv.actingToken(d.ref);
        let point = null;
        try { point = app._dropPoint?.(ev) || null; } catch { }
        if (item) {
          for (const fn of inv.dropTargets) {
            try { if (fn(item, t || null, { app, ref: d.ref, itemId: d.itemId, qty: d.qty, held: fromHand, token: actTok, hit, point, ev })) return; } catch (err) { console.warn('[inventário] alvo de soltar', err); }
          }
        }
      }
      if (fromHand) return; // o que está na mão só tem os alvos acima (guardar é pela mochila)
      if (t && t.id !== d.ref && (inv.isContainer(t) || t.kind === 'token')) {
        moveItem(d.ref, t.id, d.itemId, d.qty, { as: inv.actingToken(t.id)?.id });
        return;
      }
      let pos = null;
      try { pos = app._dropPoint?.(ev) || null; } catch { }
      const from = !isActorRef(d.ref) ? st.entity(d.ref) : null;
      const tok = from?.kind === 'token' ? from : inv.actingToken(d.ref);
      if (pos && tok && !st.isGM && Math.hypot(pos[0] - tok.position[0], pos[2] - tok.position[2]) > 3) {
        const a = Math.atan2(pos[2] - tok.position[2], pos[0] - tok.position[0]);
        pos = [tok.position[0] + Math.cos(a) * 2.5, pos[1], tok.position[2] + Math.sin(a) * 2.5];
      }
      inv.drop(d.ref, d.itemId, d.qty, pos, { as: tok?.id }).then(() => app.audio?.playOneShot('pickup', { volume: 0.4 })).catch(toastErr);
    }, true);
  }

  return { open, close, renderPanel, editItem, schedule, refresh: schedule };
}
