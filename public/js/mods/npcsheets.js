// V5 — pacote G (cliente): fichas aleatórias (pedidos 34 e 40). O servidor rola os atributos (server/mods/npcsheets.js);
// aqui ficam os controles do mestre: ligar/desligar em Ajustes, "🎲 Rolar de novo" na janela da ficha e no menu do
// token, e "🎲 Criar ficha aleatória" para tokens antigos sem ficha.
import { h, confirm } from '../ui/dom.js';

export const AUTO_FOLDER = '🎲 Automáticas';

export function install(app) {
  const st = app.store;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const reroll = async actorId => {
    const a = st.actor(actorId);
    if (!a || !st.isGM) return;
    if (!(await confirm('Rolar a ficha de novo?', `${a.name}: atributos, PV e demais números serão sorteados outra vez (nome, inventário e notas ficam).`))) return;
    await app.socket.request('sheet.randomize', { actorId }).then(() => app.toast(`🎲 ${a.name}: ficha rolada de novo.`, 'ok')).catch(toastErr);
  };
  const autoFor = ids => app.socket.request('sheet.autoToken', { sceneId: st.viewSceneId, tokenIds: ids }).then(r => { app.toast(`🎲 ${r?.n || 0} ficha(s) criada(s).`, 'ok'); return r; }).catch(toastErr);

  // barra da janela da ficha (mestre)
  app.sheetToolbar.push((actor, { gm }) => (gm ? h('button.mini', { title: 'Sortear os atributos de novo (coerentes com o sistema)', onclick: () => reroll(actor.id) }, '🎲 Rolar de novo') : null));

  // menu do token (mestre)
  app.contextMenuProviders.push(({ entity: e }) => {
    // montaria de animal (prop 'mount:*'): a ficha fica no próprio objeto (pedido 34)
    if (e?.kind === 'prop' && /^mount:/.test(String(e.primitive || ''))) {
      const a = e.actorId && st.actor(e.actorId);
      if (a && (st.isGM || st.ownsActor(a))) return [{ icon: '📄', label: `Ficha de ${a.name}`, action: () => app.openSheet(a.id) }, ...(st.isGM ? [{ icon: '🎲', label: 'Rolar a ficha de novo…', action: () => reroll(a.id) }] : [])];
      return st.isGM && !a ? [{ icon: '🎲', label: 'Criar ficha aleatória da montaria', action: () => autoFor([e.id]) }] : null;
    }
    if (!st.isGM || e?.kind !== 'token') return null;
    const a = e.actorId && st.actor(e.actorId);
    if (!a) {
      const sel = app.interaction.selectedEntities().filter(x => x.kind === 'token' && !(x.actorId && st.actor(x.actorId))).map(x => x.id);
      const ids = sel.includes(e.id) ? sel : [e.id];
      return [{ icon: '🎲', label: `Criar ficha aleatória${ids.length > 1 ? ` (${ids.length} tokens)` : ''}`, action: () => autoFor(ids) }];
    }
    return [{ icon: '🎲', label: `Rolar a ficha de novo (${a.name})…`, action: () => reroll(a.id) }];
  });

  // ajustes do mestre
  app.settingsSections.push({
    title: '🎲 Fichas automáticas (atributos aleatórios)', gm: true,
    render(el) {
      const s = st.state.settings?.autoSheets || {};
      const set = (k, v) => app.socket.request('room.settings', { changes: { ['autoSheets.' + k]: v } }).catch(toastErr);
      el.append(
        h('label.check-row', h('input', { type: 'checkbox', checked: s.actors !== false, onchange: ev => set('actors', ev.target.checked) }), 'Ficha nova (“Nova ficha”) já vem com atributos aleatórios do sistema'),
        h('label.check-row', h('input', { type: 'checkbox', checked: s.tokens !== false, onchange: ev => set('tokens', ev.target.checked) }), 'Token novo sem ficha (inimigos, aliados, NPCs e montarias geradas) ganha uma ficha aleatória própria'),
        h('div.hint', `Fichas que já têm valores não são mudadas. As automáticas ficam no grupo “${AUTO_FOLDER}” da aba Fichas e somem junto com o token se ninguém mexeu nelas. Para sortear de novo: 🎲 na ficha ou no menu do token.`),
        h('div.panel-toolbar', h('button.mini', {
          onclick: () => {
            const ids = Object.values(st.scene?.entities || {}).filter(x => (x.kind === 'token' || (x.kind === 'prop' && /^mount:/.test(String(x.primitive || '')))) && !(x.actorId && st.actor(x.actorId))).map(x => x.id);
            if (!ids.length) return app.toast('Todos os tokens desta cena já têm ficha.', 'info');
            autoFor(ids);
          },
        }, '🎲 Criar fichas para os tokens sem ficha desta cena')),
      );
    },
  });
}
