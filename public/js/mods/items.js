// Pacote I — Itens (cliente): lanterna (luz em cone com sombra, bateria, durabilidade, cor, posições), óculos de
// visão noturna, bebidas e embriaguez, poções, cozinha com receitas, munição, frutas e sementes.
// Depende de app.inventory (mods/inventory.js). API: app.items = { cooking, gear, PRESETS, openCooking, openRecipes }.
import { h, openWindow, closeWindow } from '../ui/dom.js';
import { PRESETS } from '../items/catalog.js';
import { installGear } from '../items/gear.js';
import { installEffects } from '../items/effects.js';
import { installKinds, COLORS } from '../items/kinds.js';
import { installCooking } from '../items/cooking.js';
import { isCookStation, isLit, UNLIT_MSG } from '../items/recipes.js';
import { chargeNow, durabilityHint } from '../inventory/model.js';

const DRUNK_LABEL = d => (d >= 0.95 ? 'caindo de bêbado(a)' : d >= 0.75 ? 'muito bêbado(a)' : d >= 0.5 ? 'bêbado(a)' : d >= 0.25 ? 'alegrinho(a)' : d > 0 ? 'quase sóbrio(a)' : 'sóbrio(a)');

export function install(app) {
  const inv = app.inventory;
  if (!inv) { console.warn('[itens] app.inventory ausente'); return; }
  const st = app.store;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  inv.presets.push(...PRESETS);
  const gear = installGear(app);
  installEffects(app);
  const cooking = installCooking(app);
  const openCooking = (opts = {}) => cooking.open(opts);
  installKinds(app, { openCooking });
  app.items = { gear, cooking, PRESETS, openCooking, openRecipes: () => cooking.openBook(), DRUNK_LABEL };
  const gearSet = (tokenId, slot, changes) => app.socket.request('gear.set', { sceneId: st.viewSceneId, tokenId, slot, changes }).catch(toastErr);
  const pct = v => Math.round(Math.max(0, Math.min(1, v || 0)) * 100);
  // embriaguez: só o mestre muda (servidor: items.drunk); o tombo/levantar é do servidor (V5, 19)
  const drunkSet = (tokenIds, changes) => app.socket.request('items.drunk', { sceneId: st.viewSceneId, tokenIds: [].concat(tokenIds), ...changes }).catch(toastErr);

  /** Janela do mestre: barra de embriaguez (arrastar já aplica) e resistência ao álcool de um ou mais tokens. */
  function drunkDialog(ids) {
    const toks = [].concat(ids).map(id => st.entity(id)).filter(e => e?.kind === 'token');
    if (!toks.length || !st.isGM) return;
    const t0 = toks[0];
    const wid = 'drunk-' + t0.id;
    let cur = t0.drunk || 0, res = t0.alcoholResistance ?? 5, last = 0, timer = null;
    const out = h('span.hint', { style: { minWidth: '150px', textAlign: 'right' } });
    const outR = h('span.hint', { style: { minWidth: '40px', textAlign: 'right' } }, `${res}/10`);
    const paint = () => { out.textContent = `${pct(cur)}% · ${DRUNK_LABEL(cur)}`; };
    // tempo real enquanto arrasta: no máximo ~8 envios por segundo, o último sempre chega
    const send = () => { clearTimeout(timer); timer = null; last = performance.now(); drunkSet(toks.map(e => e.id), { value: cur, quiet: true }); };
    const live = () => { if (performance.now() - last > 120) send(); else if (!timer) timer = setTimeout(send, 130); };
    const slider = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: cur, style: { flex: 1 }, oninput: ev => { cur = +ev.target.value; paint(); live(); } });
    const sres = h('input', { type: 'range', min: 1, max: 10, step: 1, value: res, style: { flex: 1 }, oninput: ev => { res = +ev.target.value; outR.textContent = `${res}/10`; }, onchange: () => drunkSet(toks.map(e => e.id), { resistance: res }) });
    const preset = (v, label) => h('button.mini', { onclick: () => { cur = v; slider.value = v; paint(); send(); } }, label);
    const row = (label, input, o) => h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center', margin: '8px 0' } }, h('span', { style: { flex: '0 0 120px' } }, label), input, o);
    paint();
    openWindow(wid, {
      title: `🍺 Embriaguez — ${toks.length > 1 ? toks.length + ' tokens' : t0.name || 'token'}`, width: 440,
      content: h('div.drunk-dialog',
        h('div.hint', 'Só o mestre controla. A partir de 95% o personagem cai e não anda até baixar (só o mestre move). Comer, beber água e doces baixam; o tempo também.'),
        row('Embriaguez', slider, out),
        h('div', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap', margin: '2px 0 8px 128px' } }, preset(0, '🧊 Sóbrio'), preset(0.3, '🙂 Alegrinho'), preset(0.55, '🥴 Bêbado'), preset(0.8, '😵‍💫 Muito'), preset(1, '🫠 Caído')),
        row('Resistência ao álcool', sres, outR),
        h('div', { style: { display: 'flex', justifyContent: 'flex-end', marginTop: '10px' } }, h('button', { onclick: () => closeWindow(wid) }, 'Fechar'))),
    });
  }
  app.items.drunkDialog = ids => drunkDialog(ids);
  app.items.setDrunk = (ids, value) => drunkSet(ids, { value });

  // ---------------------------------------------------------------- bloco do personagem na janela do inventário
  inv.windowExtras.push((ref, { panel } = {}) => {
    const e = st.entity(ref);
    if (e?.kind !== 'token' || !(st.ownsEntity(e) || st.isGM)) return null;
    const box = h('div.inv-details');
    const g = e.gear?.flashlight, n = e.gear?.nvg;
    const now = app.socket.serverNow();
    let any = false;
    if (g) {
      any = true;
      const c = chargeNow(g, now);
      box.append(h('div.inv-stat', h('span', '🔦 Lanterna'),
        h('button.mini' + (g.on ? '.primary' : ''), { onclick: () => gearSet(e.id, 'flashlight', { on: !g.on }) }, g.on ? 'Desligar' : 'Ligar'),
        h('div.inv-meter', { title: `Bateria ${pct(c)}%` }, h('i', { style: { width: pct(c) + '%', background: c < 0.2 ? 'var(--danger)' : 'var(--ok)' } })),
        h('span.hint', `${pct(c)}% · ${durabilityHint(g.durability)}`)));
      box.append(h('div.inv-stat', h('span', ''), h('select', { onchange: ev => gearSet(e.id, 'flashlight', { mount: ev.target.value }) },
        [['hand_r', '✋ Mão direita'], ['hand_l', '🤚 Mão esquerda'], ['head', '⛑️ Cabeça'], ['chest', '🦺 Peito'], ['weapon', '🔫 Arma']].map(([v, l]) => h('option', { value: v, selected: v === g.mount }, l))),
        h('span', { style: { display: 'flex', gap: '3px' } }, COLORS.slice(0, 6).map(col => h('button.mini', { title: col, style: { background: col, width: '18px', height: '18px', padding: 0, border: col === g.color ? '2px solid var(--accent)' : '' }, onclick: () => gearSet(e.id, 'flashlight', { color: col }) })))));
    }
    if (n) {
      any = true;
      const c = chargeNow(n, now);
      box.append(h('div.inv-stat', h('span', '🥽 Visão noturna'),
        h('button.mini' + (n.on ? '.primary' : ''), { onclick: () => gearSet(e.id, 'nvg', { on: !n.on }) }, n.on ? 'Desligar' : 'Ligar'),
        h('div.inv-meter', h('i', { style: { width: pct(c) + '%', background: c < 0.2 ? 'var(--danger)' : 'var(--ok)' } })), h('span.hint', `${pct(c)}%`)));
    }
    if (e.drunk > 0 || st.isGM) {
      any = true;
      const d = e.drunk || 0;
      box.append(h('div.inv-stat', h('span', '🍺 Embriaguez'), h('div.inv-meter', h('i', { style: { width: pct(d) + '%', background: '#d9a441' } })), h('span.hint', DRUNK_LABEL(d))));
      const res = e.alcoholResistance ?? 5;
      if (st.isGM) {
        const out = h('span.hint', String(res));
        box.append(h('div.inv-stat', h('span', 'Resistência ao álcool'), h('input', { type: 'range', min: 1, max: 10, step: 1, value: res, style: { flex: 1 }, oninput: ev => { out.textContent = ev.target.value; }, onchange: ev => drunkSet(e.id, { resistance: Number(ev.target.value) }) }), out,
          h('button.mini', { title: 'Controlar a embriaguez…', onclick: () => drunkDialog(e.id) }, '🍺'),
          d > 0 ? h('button.mini', { title: 'Deixar sóbrio', onclick: () => drunkSet(e.id, { value: 0 }) }, '🧊') : null));
      } else box.append(h('div.inv-stat', h('span', 'Resistência ao álcool'), h('span.hint', `${res}/10`)));
    }
    const fx = (e.itemFx || []).filter(f => f.until > now);
    if (fx.length) {
      any = true;
      const a = st.actor(e.actorId);
      const list = ((a && !a.stub ? a.effects : e.effects) || []).filter(f => f.source === 'item' && f.expiresAt > now);
      box.append(h('div.inv-stat', h('span', '✨ Efeitos'), h('span', list.map(f => `${f.icon} ${f.label} (${Math.max(1, Math.round((f.expiresAt - now) / 1000))} s)`).join(' · ') || '…')));
    }
    if (st.ownsEntity(e) && !panel) {
      any = true;
      const station = cooking.stationNear(e);
      box.append(h('div.panel-toolbar', h('button.mini', { title: station && !isLit(station) ? UNLIT_MSG : station ? `Cozinhar em ${station.name || 'fogo'}` : 'Abra perto de uma fogueira/fogão', onclick: () => openCooking({ tokenId: e.id, stationId: station?.id }) }, '🍳 Cozinhar'), h('button.mini', { onclick: () => cooking.openBook() }, '📖 Receitas')));
    }
    return any ? box : null;
  });

  // ---------------------------------------------------------------- menus
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!e) return null;
    const out = [];
    if (isCookStation(e)) {
      const me = inv.actingToken(e.id);
      const cold = !isLit(e) && !st.isGM; // V9: apagada aparece desabilitada com o motivo
      if (me || st.isGM) out.push({ icon: '🍳', label: cold ? UNLIT_MSG : 'Cozinhar aqui…', disabled: cold, action: () => openCooking({ tokenId: me?.id, stationId: e.id }) });
    }
    if (e.kind === 'token' && (st.ownsEntity(e) || st.isGM) && !(app.scenes.isDead?.(e) && !st.isGM)) {
      if (e.gear?.flashlight) out.push({ icon: '🔦', label: e.gear.flashlight.on ? 'Desligar lanterna' : 'Ligar lanterna', action: () => gearSet(e.id, 'flashlight', { on: !e.gear.flashlight.on }) });
      if (e.gear?.nvg) out.push({ icon: '🥽', label: e.gear.nvg.on ? 'Desligar visão noturna' : 'Ligar visão noturna', action: () => gearSet(e.id, 'nvg', { on: !e.gear.nvg.on }) });
    }
    // mestre: barra de embriaguez pelo botão direito (V5, 19) — vale para a seleção inteira
    if (e.kind === 'token' && st.isGM) {
      const sel = app.interaction.selectedEntities().filter(x => x.kind === 'token').map(x => x.id);
      const ids = sel.includes(e.id) ? sel : [e.id];
      const d = e.drunk || 0;
      out.push({ icon: '🍺', label: `Embriaguez… (${pct(d)}% · ${DRUNK_LABEL(d)})${ids.length > 1 ? ` · ${ids.length} tokens` : ''}`, action: () => drunkDialog(ids) });
    }
    return out;
  });

  // ---------------------------------------------------------------- atalhos (lanterna L, visão noturna N)
  const G = 'Inventário';
  app.keys.register('items.flashlight', { label: 'Ligar/desligar a lanterna', keys: ['KeyL'], group: G });
  app.keys.register('items.nvg', { label: 'Ligar/desligar a visão noturna', keys: ['KeyN'], group: G });
  const myGearToken = slot => {
    const f = app.cameras?.followTarget?.e;
    if (f?.gear?.[slot] && st.ownsEntity(f)) return f;
    const sel = app.interaction.selectedEntities().find(x => x.kind === 'token' && x.gear?.[slot] && st.ownsEntity(x));
    if (sel) return sel;
    return st.myTokens().find(t => t.gear?.[slot]) || null;
  };
  app.keys.on('items.flashlight', () => {
    const t = myGearToken('flashlight');
    if (!t || t.vehicleId) return false; // dentro do veículo a tecla L é dos faróis
    gearSet(t.id, 'flashlight', { on: !t.gear.flashlight.on });
    return true;
  });
  app.keys.on('items.nvg', () => {
    const t = myGearToken('nvg');
    if (!t) return false;
    gearSet(t.id, 'nvg', { on: !t.gear.nvg.on });
    return true;
  });

  // ---------------------------------------------------------------- ajustes do mestre
  app.settingsSections.push({
    title: '🎒 Itens e inventário',
    render(el) {
      if (!st.isGM) { el.append(h('p.hint', 'Atalhos: I abre a mochila, L liga a lanterna, N a visão noturna. Arraste itens entre as grades ou para o mapa.')); return; }
      const s = st.state.settings?.items || {};
      const set = (k, v) => app.socket.request('room.settings', { changes: { ['items.' + k]: v } }).catch(toastErr);
      const num = (k, label, def, min, max, step = 1, unit = '') => h('label.form-row', h('span.form-label', label), h('input', { type: 'number', min, max, step, value: s[k] ?? def, style: { width: '80px' }, onchange: ev => set(k, Number(ev.target.value) || def) }), unit ? h('span.hint', unit) : null);
      el.append(
        num('flashlightLife', 'Bateria da lanterna', 60, 0.5, 1440, 0.5, 'min (padrão para lanternas novas)'),
        num('nvgLife', 'Bateria da visão noturna', 90, 0.5, 1440, 0.5, 'min'),
        num('range', 'Alcance padrão da lanterna', 14, 2, 60, 1, 'm'),
        num('drunkDecay', 'Velocidade para ficar sóbrio', 1, 0, 20, 0.25, '× (1 = normal)'),
        h('label.check-row', h('input', { type: 'checkbox', checked: !!s.showRecipes, onchange: ev => set('showRecipes', ev.target.checked) }), 'Jogadores veem o livro de receitas inteiro (senão, só as que descobrirem)'),
        h('div.panel-toolbar', h('button', { onclick: () => cooking.openBook() }, '📖 Livro de receitas…')),
      );
    },
  });
}
