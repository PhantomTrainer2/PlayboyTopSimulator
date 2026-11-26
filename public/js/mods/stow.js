// V6 (11) — guardar na mochila o que se pega do cenário, de um jeito óbvio:
//   - tecla B ("Guardar na mochila", configurável): com algo na mão guarda; sem nada na mão pega o objeto pequeno à
//     frente (3ª pessoa) ou sob o mouse e põe DIRETO na mochila (servidor: inv.pickStow, tudo ou nada);
//   - o "E — Pegar …" lembra a tecla; botão direito no objeto: "🎒 Guardar direto na mochila";
//   - etiqueta "✋ Na mão" na tela (botões Guardar / Largar) — dá para ARRASTAR para a mochila aberta;
//   - na janela da mochila, o bloco "✋ Na mão" também arrasta/guarda;
//   - aviso antes de tentar quando não cabe (espaço/peso) e confirmação com o espaço que sobrou.
// O servidor confere tudo (server/mods/stow.js + guarda de parede do server/mods/reach.js).
import { h } from '../ui/dom.js';
import { holdable, consumableOf, propWeight } from '../actions/items.js';
import { getPrimitive } from '../engine/primitives.js';
import { invOf, placeItem, totalWeight, normItem } from '../inventory/model.js';
import { isBookItem, looksLikeBook } from '../books/model.js';

const MIME = 'application/x-vtt-held';
const KEY = 'items.stow';

export function install(app) {
  const st = app.store, inv = app.inventory;
  if (!inv) return;
  injectStyle();
  app.keys?.register(KEY, { label: 'Guardar na mochila (o que está na mão ou o objeto à frente)', keys: ['KeyB'], group: 'Inventário' });
  const keyLbl = () => app.keys?.label(KEY) || 'B';
  const fmt = n => String(Math.round(n * 10) / 10).replace('.', ',');
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const livePos = t => { const v = app.scenes.view(t.id); return v?.displayPos ? [v.displayPos.x, v.displayPos.y, v.displayPos.z] : t.position; };
  /** Token que age (3ª pessoa, selecionado meu, o meu mais perto do alvo). */
  const acting = (targetId = null) => { const t = inv.actingToken(targetId); return t && (st.isGM || st.ownsEntity(t)) ? t : null; };

  function metaOf(e) {
    const def = getPrimitive(e.primitive);
    const cons = consumableOf(e);
    return { name: e.name || def?.label || 'Objeto', icon: def?.icon || (cons ? (cons.kind === 'drink' ? '🍾' : '🍞') : '📦'), consumable: cons, weight: propWeight(app, e) };
  }
  /** Aviso se não cabe (espaço/peso) — o servidor confere de novo. */
  function fitMsg(tok, raw) {
    const b = invOf(tok) || { slots: inv.DEFAULT_SLOTS, items: [], maxWeight: 0 };
    const it = normItem({ qty: 1, ...raw });
    if (b.maxWeight > 0 && it.weight > 0 && totalWeight(b.items) + it.weight > b.maxWeight + 1e-6) return `🎒 Não cabe: pesado demais (${fmt(totalWeight(b.items))} + ${fmt(it.weight)} kg, limite ${fmt(b.maxWeight)} kg).`;
    if (!placeItem(b.items, it, { slots: b.slots }).placed) return `🎒 Não cabe: a mochila está cheia (${b.items.length}/${b.slots} espaços). Largue ou use algo antes.`;
    return null;
  }
  const doneMsg = (name, bag) => `🎒 Guardado na mochila: ${name}${bag ? ` · ${bag.used}/${bag.slots} espaços${bag.maxWeight ? ` · ${fmt(bag.weight)}/${fmt(bag.maxWeight)} kg` : ''}` : ''}`;
  const pickable = e => e?.kind === 'prop' && (e.inventory?.dropped || holdable(app, e));

  /** Pega o objeto do chão e põe direto na mochila (vai até perto se estiver a poucos metros). */
  async function pickStow(tok, prop) {
    if (!tok || !prop) return false;
    const dead = app.deadGate?.(tok);
    if (dead) { app.toast(dead, 'error'); return false; }
    if (!pickable(prop)) { app.toast('🏋️ Grande demais para a mochila — use "Carregar objeto".', 'info'); return false; }
    const wall = app.reach?.check(prop, tok.id);
    if (wall) { app.toast(wall, 'info'); return false; }
    const meta = prop.inventory?.dropped ? {} : metaOf(prop);
    if (!prop.inventory?.dropped) {
      const pre = fitMsg(tok, { kind: meta.consumable ? (meta.consumable.kind === 'drink' ? 'drink' : 'food') : 'generic', name: meta.name, icon: meta.icon, weight: meta.weight, data: { prop: { primitive: prop.primitive } } });
      if (pre) { app.toast(pre, 'info', 4500); return false; }
    }
    const d = flat(livePos(tok), prop.position);
    if (d > 6) { app.toast('Longe demais — chegue mais perto.', 'info'); return false; }
    if (d > 2.6) {
      // anda até perto (sem atravessar parede), como o "Pegar"
      const k = (d - 1.2) / d, p = livePos(tok);
      let to = [p[0] + (prop.position[0] - p[0]) * k, p[1], p[2] + (prop.position[2] - p[2]) * k];
      to[1] = app.scenes.surfaceHeightAt(to[0], to[2], p[1] + 0.6, tok.id);
      try { to = app.physics.constrain(tok, p, to).pos || to; } catch { /* sem física */ }
      await app.store.moveToken(tok.id, to.map(n => Math.round(n * 1000) / 1000), Math.atan2(prop.position[2] - p[2], prop.position[0] - p[0])).catch(() => { });
      await new Promise(r => setTimeout(r, Math.min(1200, 250 + d * 110)));
    }
    try {
      const r = await app.socket.request('inv.pickStow', { sceneId: st.viewSceneId, tokenId: tok.id, propId: prop.id, meta });
      app.playFx?.({ type: 'sound', name: 'pickup', position: prop.position, volume: 0.7 });
      app.toast(r?.left ? `🎒 Só coube parte (${r.placed}) — o resto ficou no saquinho.` : doneMsg(r?.name || meta.name || prop.name || 'itens', r?.bag), r?.left ? 'info' : 'ok', 3500);
      return true;
    } catch (err) { app.toast(err.message, 'info', 4500); return false; }
  }

  /** Guarda o que está na mão. */
  async function stowHeld(tok) {
    if (!tok?.held) return false;
    const held = tok.held;
    const raw = held.item ? { ...held.item } : { name: held.name, icon: held.icon, weight: held.weight, kind: held.consumable ? (held.consumable.kind === 'drink' ? 'drink' : 'food') : 'generic', data: { prop: held.entity || null } };
    const pre = fitMsg(tok, raw);
    if (pre) { app.toast(pre, 'info', 4500); return false; }
    try {
      const r = await app.socket.request('inv.stow', { sceneId: st.viewSceneId, tokenId: tok.id });
      app.audio?.playOneShot?.('pickup', { volume: 0.45 });
      app.toast(doneMsg(held.name || 'item', r?.bag), 'ok', 3500);
      return true;
    } catch (err) { app.toast(err.message, 'info', 4500); return false; }
  }

  /** Objeto pequeno que a tecla pega: o do "E" à frente (3ª pessoa) ou o que está sob o mouse (até ~3 m). */
  function targetFor(tok) {
    const cams = app.cameras;
    const p = livePos(tok);
    if (cams.mode === 'follow' && cams.followTarget?.e?.id === tok.id) {
      const f = tok.facing || 0, fx = Math.cos(f), fz = Math.sin(f);
      let best = null;
      for (const v of app.scenes.viewsOf('prop')) {
        const e = v.e;
        if (!e?.position || !v.root.visible || Math.abs((e.position[1] || 0) - p[1]) > 1.6) continue;
        const dx = e.position[0] - p[0], dz = e.position[2] - p[2], d = Math.hypot(dx, dz);
        if (d > 2.1) continue;
        const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
        if (dot < -0.1 || !pickable(e)) continue;
        const score = d - dot * 0.8;
        if ((!best || score < best.score) && !app.reach?.blocked(tok, e)) best = { e, score };
      }
      return best?.e || null;
    }
    const hv = app.interaction.hover && st.entity(app.interaction.hover);
    return pickable(hv) && flat(p, hv.position) < 6 ? hv : null;
  }

  app.keys?.on(KEY, () => {
    const tok = acting();
    if (!tok || tok.vehicleId) return false;
    if (tok.held) { stowHeld(tok); return true; }
    const t = targetFor(tok);
    if (!t) return false;
    pickStow(tok, t);
    return true;
  });

  // "E — Pegar — vela · B guarda na mochila" (antes do rótulo do pacote de ações)
  // livro/nota largado no chão: a tecla E lê (rótulo "Ler" do books.js) — este rótulo não pode disputar com ele
  const bookDrop = e => e?.kind === 'prop' && e.inventory?.dropped && e.inventory.items?.length === 1 && (isBookItem(e.inventory.items[0]) || looksLikeBook(e.inventory.items[0]));
  app.interactLabelProviders?.unshift(e => {
    if (e?.kind !== 'prop' || !holdable(app, e) || bookDrop(e)) return null;
    const tok = acting(e.id);
    if (!tok || tok.held || tok.vehicleId || app.scenes.isDead?.(tok)) return null;
    const nm = (e.name || '').toLowerCase();
    return `Pegar${nm ? ' — ' + nm : ''} · ${keyLbl()} guarda na mochila`;
  });

  // botão direito
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e || st.isSpectator) return null;
    if (e.kind === 'prop' && holdable(app, e)) {
      const tok = acting(e.id);
      if (!tok || app.scenes.isDead?.(tok)) return null;
      return [{ icon: '🎒', label: `Guardar direto na mochila (${keyLbl()})`, action: () => pickStow(tok, e) }];
    }
    if (e.kind === 'token' && e.held && (st.isGM || st.ownsEntity(e))) {
      return [{ icon: '🎒', label: `Guardar na mochila: ${e.held.name || 'objeto'} (${keyLbl()})`, action: () => stowHeld(st.entity(e.id)) }];
    }
    return null;
  });

  // ---------------------------------------------------------------- arrastar o que está na mão para a mochila
  let dragTok = null;
  const invWin = el => { const w = el?.closest?.('.window'); return w && w.querySelector('.inv-scroll') ? w : null; };
  const startDrag = (ev, tokId) => {
    dragTok = tokId;
    try { ev.dataTransfer.setData(MIME, tokId); ev.dataTransfer.setData('text/plain', 'na mão'); } catch { }
    ev.dataTransfer.effectAllowed = 'move';
    for (const w of document.querySelectorAll('.window')) if (w.querySelector('.inv-scroll')) w.classList.add('stow-target');
  };
  const endDrag = () => { setTimeout(() => { dragTok = null; }, 0); for (const w of document.querySelectorAll('.stow-target')) w.classList.remove('stow-target'); };
  document.addEventListener('dragover', ev => { if (dragTok && invWin(ev.target)) { ev.preventDefault(); ev.stopPropagation(); ev.dataTransfer.dropEffect = 'move'; } }, true);
  document.addEventListener('drop', ev => {
    if (!dragTok || !invWin(ev.target)) return;
    ev.preventDefault(); ev.stopPropagation();
    const id = dragTok;
    endDrag();
    stowHeld(st.entity(id));
  }, true);

  // etiqueta na tela
  const chip = h('div.stow-chip', { draggable: true, title: 'Arraste para a mochila aberta (ou aperte a tecla) para guardar' });
  chip.style.display = 'none';
  chip.addEventListener('dragstart', ev => { if (chip._tok) startDrag(ev, chip._tok); else ev.preventDefault(); });
  chip.addEventListener('dragend', endDrag);
  (app.viewport || document.body).append(chip);
  let chipKey = '', tt = 0;
  app.frameHooks.push(dt => {
    if ((tt += dt) < 0.25) return;
    tt = 0;
    const tok = acting();
    const held = tok?.held && !(app.scenes.isDead?.(tok) && !st.isGM) ? tok.held : null;
    const key = held ? `${tok.id}|${held.icon}|${held.name}|${keyLbl()}` : '';
    if (key === chipKey) return;
    chipKey = key;
    chip._tok = held ? tok.id : null;
    chip.style.display = held ? '' : 'none';
    if (!held) return;
    chip.replaceChildren(
      h('span.stow-what', `✋ ${held.icon || '📦'} ${held.name || 'Objeto'}`),
      h('button.mini.primary', { title: 'Guardar na mochila', onclick: ev => { ev.stopPropagation(); stowHeld(st.entity(chip._tok)); } }, `🎒 Guardar (${keyLbl()})`),
      h('button.mini', { title: 'Largar no chão à frente', onclick: ev => { ev.stopPropagation(); app.actions?.drop?.(chip._tok); } }, '⬇️ Largar'),
      h('button.mini', { title: 'Abrir a mochila (arraste esta etiqueta para dentro dela)', onclick: ev => { ev.stopPropagation(); inv.open(chip._tok); } }, '🎒…'),
    );
  });

  // bloco "✋ Na mão" dentro da janela da mochila do token
  inv.windowExtras.push((ref, { panel } = {}) => {
    const e = st.entity(ref);
    if (e?.kind !== 'token' || !e.held || !(st.ownsEntity(e) || st.isGM)) return null;
    const card = h('div.stow-card', { draggable: true, title: 'Arraste para a grade da mochila para guardar' },
      h('span.stow-what', `✋ Na mão: ${e.held.icon || '📦'} ${e.held.name || 'objeto'}`),
      h('button.mini.primary', { onclick: () => stowHeld(st.entity(ref)) }, `🎒 Guardar na mochila (${keyLbl()})`),
      panel ? null : h('span.hint', 'ou arraste para a grade'));
    card.addEventListener('dragstart', ev => startDrag(ev, ref));
    card.addEventListener('dragend', endDrag);
    return card;
  });

  app.stow = { pickStow, stowHeld, fitMsg };
}

function injectStyle() {
  if (document.getElementById('stow-style')) return;
  const s = document.createElement('style');
  s.id = 'stow-style';
  s.textContent = `
.stow-chip { position: absolute; left: 50%; bottom: 150px; transform: translateX(-50%); z-index: 6; display: flex; gap: 6px; align-items: center;
  padding: 5px 8px 5px 12px; border-radius: 16px; background: rgba(15,18,26,0.82); border: 1px solid rgba(255,255,255,0.22); color: #e8ecf5;
  font: 12px Inter, sans-serif; cursor: grab; box-shadow: 0 4px 14px rgba(0,0,0,.35); white-space: nowrap; }
.stow-chip .stow-what { font-weight: 600; margin-right: 2px; }
.stow-card { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 8px 0; padding: 6px 8px; border: 1px dashed var(--accent, #6aa0ff);
  border-radius: 10px; cursor: grab; background: rgba(106,160,255,0.08); }
.stow-card .stow-what { font-weight: 600; }
.window.stow-target .inv-grid { outline: 2px dashed var(--accent, #6aa0ff); outline-offset: 3px; }
`;
  document.head.appendChild(s);
}
