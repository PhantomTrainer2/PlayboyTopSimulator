// Cozinha (pacote I): panela com até 5 ingredientes perto de uma fogueira/fogão/forno/panela; o servidor
// escolhe o prato pelo livro de receitas (combinação, categorias e qualidade — "Frango + Maçã = espetinho de
// maçã, Frango + Sapo = gororoba podre"). Livro editável pelo mestre; jogadores veem as receitas que já fizeram.
import { h, clear, openWindow, closeWindow, isWindowOpen, modal, confirm } from '../ui/dom.js';
import { isCookStation, isLit, UNLIT_MSG, stars, inedible } from './recipes.js';
import { tagsOf } from '../inventory/model.js';
import { EFFECT_TYPES } from './catalog.js';

const COOKABLE = new Set(['food', 'fruit', 'ingredient', 'drink', 'potion', 'generic']); // V8 (2.4e): a lista da mochila mostra TUDO (⚠ = não comestível: explode); isto só ordena os comestíveis primeiro

export function installCooking(app) {
  const st = app.store;
  const inv = app.inventory;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  let book = { recipes: [], custom: false, showRecipes: false };
  const loadBook = () => app.socket.request('cook.recipes', {}).then(r => { book = r || book; for (const fn of listeners) fn(); }).catch(() => { });
  const listeners = new Set();
  app.socket.on('cook.changed', () => loadBook());
  st.on('load', () => loadBook());

  function stationNear(tok) {
    if (!tok) return null;
    let best = null, bd = 2.6, cold = null, cd = 2.6; // V9: prefere a estação acesa
    for (const e of Object.values(st.scene?.entities || {})) {
      if (e.hidden && !st.isGM) continue;
      if (!isCookStation(e)) continue;
      const d = Math.hypot(e.position[0] - tok.position[0], e.position[2] - tok.position[2]) + (e.kind === 'emitter' ? 0.4 : 0);
      if (!isLit(e)) { if (d <= cd) { cd = d; cold = e; } }
      else if (d <= bd) { bd = d; best = e; }
    }
    return best || cold;
  }

  // V8 (2.4e): ajustes do mestre para a cozinha explosiva (room.settings.cooking)
  app.settingsSections?.push({
    title: '🍳 Cozinha explosiva',
    render(el) {
      if (!st.isGM) { el.append(h('p.hint', 'Cozinhar algo que não é comida (arma, bateria, telefone, metal…) faz a panela explodir.')); return; }
      const s = st.state.settings?.cooking || {};
      const set = (k, v) => app.socket.request('room.settings', { changes: { ['cooking.' + k]: v } }).catch(toastErr);
      el.append(
        h('label.check-row', h('input', { type: 'checkbox', checked: s.boom !== false, onchange: ev => set('boom', ev.target.checked) }), 'Algo não comestível na panela explode (desligado: vira "Gororoba duvidosa")'),
        h('label.form-row', h('span.form-label', 'Dano da explosão'), h('input', { value: String(s.damage ?? '2d6'), style: { width: '90px' }, onchange: ev => set('damage', String(ev.target.value).trim() || '2d6') }), h('span.hint', 'fórmula (2d6, 1d4+1) — 0 = só cômico, sem dano')),
        h('label.form-row', h('span.form-label', 'Raio'), h('input', { type: 'number', min: 0.5, max: 12, step: 0.5, value: s.radius ?? 2.5, style: { width: '80px' }, onchange: ev => set('radius', Math.min(12, Math.max(0.5, Number(ev.target.value) || 2.5))) }), h('span.hint', 'm')),
        h('label.check-row', h('input', { type: 'checkbox', checked: !!s.quiet, onchange: ev => set('quiet', ev.target.checked) }), 'Sem estrago no cenário (só ferem pessoas; não derruba objetos nem causa fogo em cadeia)'),
      );
    },
  });

  // ---------------------------------------------------------------- janela da panela
  function open({ tokenId, stationId = null, preselect = null } = {}) {
    const tok = st.entity(tokenId) || inv.actingToken(stationId);
    if (!tok) { app.toast('Escolha o seu personagem para cozinhar.', 'info'); return; }
    const wid = 'cook-' + tok.id;
    const pot = new Map(); // itemId → qty
    if (preselect) pot.set(preselect, 1);
    const body = h('div');
    const units = () => [...pot.values()].reduce((s, n) => s + n, 0);
    const render = () => {
      const t = st.entity(tok.id);
      if (!t) { closeWindow(wid); return; }
      clear(body);
      const station = (stationId && st.entity(stationId)) || stationNear(t);
      const near = station && Math.hypot(station.position[0] - t.position[0], station.position[2] - t.position[2]) <= 2.6;
      const off = !!near && !isLit(station);
      body.append(h('div.hint', off ? `💨 ${UNLIT_MSG}${st.isGM ? ' (o mestre pode cozinhar mesmo assim)' : ''}` : near ? `🔥 Cozinhando em: ${station.name || 'fogo'}` : st.isGM ? '🔥 Sem fogo por perto (o mestre pode cozinhar mesmo assim).' : '⚠️ Chegue a até 2 m de uma fogueira, fogão, forno ou panela.'));
      const items = inv.get(t.id)?.items || [];
      for (const id of [...pot.keys()]) { const it = items.find(x => x.id === id); if (!it) pot.delete(id); else if (pot.get(id) > it.qty) pot.set(id, it.qty); }
      // panela
      const potEl = h('div.inv-pot');
      if (!pot.size) potEl.append(h('span.hint', 'Clique nos ingredientes abaixo (até 5).'));
      for (const [id, q] of pot) {
        const it = items.find(x => x.id === id);
        potEl.append(h('div.inv-slot.filled', { title: `${it.name} — clique para tirar 1`, onclick: () => { if (q > 1) pot.set(id, q - 1); else pot.delete(id); render(); } }, h('span.inv-icon', it.icon || '📦'), q > 1 ? h('span.inv-qty', String(q)) : null));
      }
      body.append(h('div.form-section', `🍲 Panela (${units()}/5)`), potEl);
      const btn = h('button.primary', { disabled: !pot.size || ((!near || off) && !st.isGM), title: off ? UNLIT_MSG : '', onclick: () => doCook(t, station) }, '🍳 Cozinhar');
      body.append(h('div.panel-toolbar', btn, h('button.mini', { onclick: () => { pot.clear(); render(); } }, 'Esvaziar'), h('span.grow'), h('button.mini', { onclick: () => openBook() }, '📖 Receitas')));
      // ingredientes da mochila
      const cand = items.slice().sort((a, b) => (COOKABLE.has(b.kind) ? 1 : 0) - (COOKABLE.has(a.kind) ? 1 : 0)); // V8 (2.4e): qualquer item cabe na panela (os não comestíveis explodem)
      body.append(h('div.form-section', '🎒 Da mochila'));
      if (!cand.length) body.append(h('div.empty', 'Nada para cozinhar na mochila.'));
      const grid = h('div.inv-grid.compact');
      for (const it of cand) {
        const used = pot.get(it.id) || 0;
        grid.append(h('div.inv-slot.filled' + (used ? '.sel' : ''), {
          title: `${it.name}${it.qty > 1 ? ' ×' + it.qty : ''}\n${inedible(it) ? '⚠️ Não comestível — vai explodir na panela!\n' : ''}${tagsOf(it).join(', ')}`,
          onclick: () => { if (units() >= 5) return app.toast('No máximo 5 ingredientes.', 'info'); if (used < it.qty) { pot.set(it.id, used + 1); render(); } },
        }, h('span.inv-icon', it.icon || '📦'), h('span.inv-qty', `${it.qty - used}`), inedible(it) ? h('span', { style: { position: 'absolute', top: '1px', left: '2px', fontSize: '11px' } }, '⚠') : null));
      }
      body.append(grid);
      if (st.isGM && pot.size) {
        const prev = h('div.hint', '…');
        body.append(prev);
        app.socket.request('cook.preview', { items: [...pot].map(([id, qty]) => ({ item: items.find(x => x.id === id), qty })) })
          .then(r => { prev.textContent = r ? `👁️ (mestre) Vai sair: ${r.icon} ${r.name} ${stars(r.quality)}${r.recipe ? '' : ' — sem receita'}` : ''; }).catch(() => { });
      }
    };
    async function doCook(t, station) {
      const items = [...pot].map(([id, qty]) => ({ id, qty }));
      try {
        const r = await app.socket.request('cook.make', { sceneId: st.viewSceneId, tokenId: t.id, stationId: station?.id || null, items });
        pot.clear();
        if (r.boom) app.toast(`💥 BUM! Isso não era comida${r.damage ? ` (${r.damage} de dano)` : ''}.`, 'error', 5000);
        else app.toast(`${r.result.icon} ${r.result.name} ${stars(r.quality)}${r.failed ? ' — eca!' : ''}`, r.failed ? 'info' : 'ok', 5000);
        if (r.recipe) loadBook();
      } catch (err) { toastErr(err); }
      render();
    }
    const onE = (sid, e) => { if (e?.id === tok.id || e?.interact?.type === 'fire' || isCookStation(e)) render(); }; // V9: acender/apagar redesenha
    if (isWindowOpen(wid)) { openWindow(wid, {}); return; }
    openWindow(wid, { title: `🍳 Cozinhar — ${tok.name || ''}`, content: body, width: 380, onClose: () => { st.off('entity.updated', onE); listeners.delete(render); } });
    st.on('entity.updated', onE);
    listeners.add(render);
    render();
  }

  // ---------------------------------------------------------------- livro de receitas
  function ingText(q) { return `${q.qty > 1 ? q.qty + '× ' : ''}${q.match ? q.match : '[' + q.tag + ']'}`; }
  function openBook() {
    const wid = 'cook-book';
    const body = h('div.inv-scroll');
    const render = () => {
      clear(body);
      const list = book.recipes || [];
      if (!st.isGM) body.append(h('p.hint', book.showRecipes ? 'Todas as receitas da mesa.' : 'Receitas que você já descobriu cozinhando. Experimente combinações!'));
      else body.append(h('p.hint', 'Ingrediente por nome (parte do nome, ex.: "frango") ou [categoria] (carne, ave, peixe, fruta, vegetal, erva, ovo, grao, laticinio, doce, tempero, cogumelo, magico, nojento, nao_comestivel). Maior prioridade vence; "exata" não aceita ingredientes extras.'));
      if (!list.length) body.append(h('div.empty', 'Nenhuma receita ainda.'));
      for (const r of list.slice().sort((a, b) => (b.priority || 0) - (a.priority || 0) || a.name.localeCompare(b.name))) {
        body.append(h('div.inv-recipe',
          h('div', h('b', `${r.icon || '🍲'} ${r.name}`), r.priority ? h('span.badge', `prioridade ${r.priority}`) : null, r.exact ? h('span.badge', 'exata') : null),
          h('div', (r.ingredients || []).map(ingText).join(' + '), ' → ', `${r.result?.icon || ''} ${r.result?.name || r.name}`),
          r.desc ? h('div.hint', r.desc) : null,
          st.isGM ? h('div.panel-toolbar', h('button.mini', { onclick: () => editRecipe(r) }, '✏️ Editar'), h('button.mini.danger', { onclick: async () => { if (await confirm('Apagar receita', r.name)) app.socket.request('cook.delete', { id: r.id }).catch(toastErr); } }, '🗑')) : null));
      }
      if (st.isGM) body.append(h('div.panel-toolbar', h('button.primary', { onclick: () => editRecipe(null) }, '➕ Nova receita'), h('button.mini', { onclick: async () => { if (await confirm('Restaurar receitas padrão', 'Apaga as receitas editadas.')) app.socket.request('cook.reset', {}).catch(toastErr); } }, '↺ Restaurar padrão')));
    };
    if (isWindowOpen(wid)) { openWindow(wid, {}); return; }
    openWindow(wid, { title: '📖 Livro de receitas', content: body, width: 460, onClose: () => listeners.delete(render) });
    listeners.add(render);
    loadBook().then(render);
    render();
  }

  async function editRecipe(r) {
    const v = JSON.parse(JSON.stringify(r || { name: 'Nova receita', icon: '🍲', priority: 0, exact: false, ingredients: [{ match: '', qty: 1 }], result: { kind: 'food', name: 'Prato', icon: '🍲', data: { heal: '1d6' } } }));
    v.result ||= { kind: 'food' };
    v.result.data ||= {};
    const body = h('div.inv-edit');
    const row = (label, input) => h('label.form-row', h('span', label), input);
    const draw = () => {
      clear(body);
      body.append(
        row('Nome', h('input', { value: v.name, oninput: e => { v.name = e.target.value; } })),
        row('Ícone', h('input', { value: v.icon || '', maxlength: 8, style: { width: '70px', flex: '0 0 auto' }, oninput: e => { v.icon = e.target.value; } })),
        row('Prioridade', h('input', { type: 'number', min: -10, max: 100, value: v.priority || 0, oninput: e => { v.priority = Number(e.target.value) || 0; } })),
        row('Exata', h('input', { type: 'checkbox', checked: !!v.exact, onchange: e => { v.exact = e.target.checked; } })),
        h('div.form-section', 'Ingredientes'),
      );
      v.ingredients.forEach((q, i) => {
        const mode = q.tag != null ? 'tag' : 'match';
        body.append(h('div.panel-toolbar',
          h('select', { onchange: e => { const val = q.match ?? q.tag ?? ''; delete q.match; delete q.tag; q[e.target.value] = val; draw(); } }, h('option', { value: 'match', selected: mode === 'match' }, 'Nome'), h('option', { value: 'tag', selected: mode === 'tag' }, 'Categoria')),
          h('input', { value: q[mode] || '', placeholder: mode === 'tag' ? 'carne, fruta…' : 'frango, maçã…', style: { flex: 1 }, oninput: e => { q[mode] = e.target.value; } }),
          h('input', { type: 'number', min: 1, max: 5, value: q.qty || 1, style: { width: '50px' }, oninput: e => { q.qty = Number(e.target.value) || 1; } }),
          h('button.mini.danger', { onclick: () => { v.ingredients.splice(i, 1); draw(); } }, '✕')));
      });
      body.append(h('div.panel-toolbar', h('button.mini', { onclick: () => { v.ingredients.push({ match: '', qty: 1 }); draw(); } }, '➕ Ingrediente')));
      const R = v.result, D = R.data;
      D.effect ||= {};
      body.append(h('div.form-section', 'Resultado'),
        row('Tipo', h('select', { onchange: e => { R.kind = e.target.value; } }, [['food', '🍽️ Comida'], ['drink', '🥤 Bebida'], ['potion', '🧪 Poção']].map(([k, l]) => h('option', { value: k, selected: R.kind === k }, l)))),
        row('Nome do prato', h('input', { value: R.name || '', placeholder: v.name, oninput: e => { R.name = e.target.value; } })),
        row('Ícone do prato', h('input', { value: R.icon || '', maxlength: 8, style: { width: '70px', flex: '0 0 auto' }, oninput: e => { R.icon = e.target.value; } })),
        row('Cura (PV)', h('input', { value: D.heal ?? '', placeholder: '2d4+2', oninput: e => { D.heal = e.target.value || undefined; } })),
        row('Efeito', h('select', { onchange: e => { D.effect.type = e.target.value || undefined; } }, [['', '— nenhum —'], ...EFFECT_TYPES].map(([k, l]) => h('option', { value: k, selected: (D.effect.type || '') === k }, l)))),
        row('Quantidade', h('input', { value: D.effect.amount ?? '', placeholder: '1d4', oninput: e => { D.effect.amount = e.target.value || undefined; } })),
        row('Duração (s)', h('input', { type: 'number', value: D.effect.duration ?? '', oninput: e => { D.effect.duration = Number(e.target.value) || undefined; } })),
        row('Nome do efeito', h('input', { value: D.effect.label ?? '', oninput: e => { D.effect.label = e.target.value || undefined; } })),
        row('Cor', h('input', { type: 'color', value: D.effect.color || '#7cf2a0', oninput: e => { D.effect.color = e.target.value; } })),
        row('Descrição', h('input', { value: v.desc || '', oninput: e => { v.desc = e.target.value || undefined; } })),
      );
    };
    draw();
    const ok = await modal({ title: r ? `Receita: ${r.name}` : 'Nova receita', content: body, width: 480, buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar', primary: true, value: true }] });
    if (!ok) return;
    if (!v.result.data.effect?.type) delete v.result.data.effect;
    v.result.name ||= v.name; v.result.icon ||= v.icon;
    v.ingredients = v.ingredients.filter(q => (q.match || q.tag || '').trim());
    app.socket.request('cook.save', { recipe: v }).then(() => app.toast('📖 Receita salva.', 'ok')).catch(toastErr);
  }

  return { open, openBook, stationNear, loadBook, get book() { return book; } };
}
