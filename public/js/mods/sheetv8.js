// V8 (pacote S1) — fichas: botões da barra da ficha (🎨 cores, 🔒 travar), seção "Fichas" nos Ajustes e a lista
// "Meus tokens" do jogador.
//   - 🎨 abre o editor de cores (ui/sheetTheme.js) — vale para TODAS as fichas e o HUD, guardado neste navegador;
//   - 🔒 (só o mestre) trava/libera a edição da ficha pelo dono (actor.sheetLocked; o servidor recusa o resto);
//   - aba "🧍 Meus tokens" (só jogadores): os tokens a que o jogador tem acesso, na cena que ele está vendo.
import { h, clear, modal } from '../ui/dom.js';
import { initPalette, openPaletteEditor, getPalette, setPalette, PRESETS } from '../ui/sheetTheme.js';

export function install(app) {
  const st = app.store;
  initPalette(app);
  const toastErr = err => app.toast(err?.message || String(err), 'error');

  // ---------------------------------------------------------------- barra da ficha
  app.sheetToolbar.push(a => h('button.mini', { title: 'Cores da ficha (todas as fichas) — temas prontos e editor', onclick: () => openPaletteEditor(app) }, '🎨 Cores'));
  app.sheetToolbar.push((a, { gm }) => {
    if (!gm || !a?.id) return null;
    const live = () => st.actor(a.id)?.sheetLocked;
    const b = h('button.mini', { title: 'Travar: o dono deixa de poder editar esta ficha (e as condições dela). Libere quando quiser.' });
    const paint = () => { b.textContent = live() ? '🔒 Travada — liberar edição' : '🔓 Travar edição do jogador'; b.classList.toggle('primary', !!live()); };
    b.addEventListener('click', () => st.updateActor(a.id, { sheetLocked: !live() }).then(paint).catch(toastErr));
    paint();
    const off = st.on('actor.updated', x => { if (x.id === a.id) { if (!b.isConnected) off(); else paint(); } });
    return b;
  });

  // ---------------------------------------------------------------- Ajustes › Fichas
  app.settingsSections.push({
    title: '🎨 Cores das fichas',
    render: box => {
      const sel = h('select', { onchange: () => { const p = PRESETS.find(x => x.id === sel.value); if (p) setPalette({ preset: p.id, colors: p.colors }); } },
        ...PRESETS.map(p => h('option', { value: p.id, selected: (getPalette()?.preset || 'default') === p.id }, p.name)),
        getPalette()?.preset === 'custom' ? h('option', { value: 'custom', selected: true }, 'Personalizado') : null);
      box.append(h('div.hint', 'Cores de todas as fichas e do HUD de combate (só neste navegador).'), sel,
        h('div.panel-toolbar', h('button', { onclick: () => openPaletteEditor(app) }, '🎨 Abrir o editor de cores'), h('button', { onclick: () => { setPalette(null); sel.value = 'default'; } }, '↩ Restaurar Padrão')));
    },
  });

  // ---------------------------------------------------------------- V8 (1.3d): venda a NPC só com o aceite do mestre
  app.socket.on('sell.request', m => {
    if (!st.isGM || !m.request) return;
    const r = m.request;
    modal({ title: '💰 Pedido de venda', content: h('p', `${r.who} quer vender ${r.label} para ${r.shopName || 'um NPC'} por ${r.price}. O NPC paga do próprio bolso.`), buttons: [{ label: 'Recusar', value: false }, { label: 'Aceitar a venda', value: true, primary: true }] })
      .then(ok => app.socket.request('shop.decide', { requestId: r.id, approve: !!ok })).catch(err => toastErr(err));
  });
  app.socket.on('sell.result', m => {
    if (m.approved) { app.toast(`✅ O mestre aceitou: ${m.label} vendido para ${m.shopName} por ${m.price}.`, 'ok', 5000); app.audio?.playOneShot('pickup', { volume: 0.6 }); }
    else app.toast(`❌ ${m.note || `A venda de ${m.label} não foi aceita.`}`, 'info', 5000);
  });

  // ---------------------------------------------------------------- Meus tokens (jogador)
  if (!st.isGM) {
    app.extraPanels.push({
      id: 'mytokens', icon: '🧍', label: 'Meus tokens', player: true,
      render: el => {
        const list = h('div.token-list');
        el.append(h('div.hint', 'Os personagens que você controla na cena que está vendo. Clique para focar; duplo clique abre a ficha.'), list);
        const draw = () => {
          if (!el.isConnected && list.childElementCount) return;
          clear(list);
          const mine = st.myTokens();
          if (!mine.length) { list.append(h('div.empty', 'Você não tem nenhum token nesta cena.')); return; }
          const sel = new Set(app.interaction.selected);
          for (const e of mine) {
            list.append(h('div.token-row' + (sel.has(e.id) ? '.active' : ''), {
              title: e.name,
              onclick: () => { app.interaction.select([e.id]); const v = app.scenes.view(e.id); app.cameras.focusOn(v ? v.displayPos.toArray() : e.position); draw(); },
              ondblclick: () => { if (e.actorId) app.openSheet(e.actorId); },
            }, h('span.token-name', e.name || 'Token', app.scenes.isDead?.(e) ? ' 💀' : ''), h('span.token-where', st.actor(e.actorId)?.name || '')));
          }
        };
        let t = null;
        const soon = () => { clearTimeout(t); t = setTimeout(draw, 120); };
        for (const ev of ['entity.created', 'entity.updated', 'entity.deleted', 'view.scene', 'load', 'actors']) st.on(ev, soon);
        app.interaction.on('selection', soon);
        draw();
      },
    });
  }
}
