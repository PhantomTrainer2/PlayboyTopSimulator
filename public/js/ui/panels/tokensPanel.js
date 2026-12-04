// Lista de todos os tokens/personagens da cena (mestre): achar, selecionar e focar qualquer um —
// inclusive os que estão dentro de veículos, escondidos, carregados ou fora da tela. Botão direito numa linha
// abre o MESMO menu do botão direito no token do mapa (V5, pedido 26).
import { h, clear } from '../dom.js';

const DISP = { friendly: '🟢', neutral: '🟡', hostile: '🔴' };

export function renderTokensPanel(app, el) {
  const st = app.store;
  const search = h('input', { type: 'search', placeholder: 'Buscar token…', oninput: () => draw() });
  const filter = h('select', { onchange: () => draw() },
    h('option', { value: 'all' }, 'Todos'),
    h('option', { value: 'players' }, 'Dos jogadores'),
    h('option', { value: 'npc' }, 'NPCs'),
    h('option', { value: 'vehicle' }, 'Em veículos/montarias'),
    h('option', { value: 'hidden' }, 'Ocultos / escondidos'),
    h('option', { value: 'dead' }, 'Mortos'));
  // V8 (1.2d): o mestre alterna entre os tokens da cena que está vendo e TODOS os da campanha (coluna da cena; clique vai até lá)
  const scope = h('select', { title: 'Quais tokens listar', onchange: () => draw() },
    h('option', { value: 'scene' }, 'Só desta cena'),
    h('option', { value: 'campaign' }, 'Todos os Tokens da Campanha'));
  const list = h('div.token-list');
  el.append(h('div.panel-toolbar', search, scope, filter), h('div.hint', 'Clique para selecionar e levar a câmera; duplo clique abre a ficha; botão direito = menu do token. ⭐ = seguir em 3ª pessoa.'), list);

  const isPlayers = e => [...(e.ownerIds || []), ...(st.actor(e.actorId)?.ownerIds || [])].some(id => st.state.users[id] && st.state.users[id].role !== 'gm');
  const where = e => {
    if (e.vehicleId) { const v = st.entity(e.vehicleId); return `🚗 ${v?.name || 'veículo'}${e.seat ? ` (lugar ${e.seat + 1})` : ' (motorista)'}`; }
    if (e.furniture?.id) return `🪑 ${st.entity(e.furniture.id)?.name || 'móvel'}`;
    if (e.concealed) return '🫥 escondido';
    if (e.carry?.id) return `🏋️ carregando ${st.entity(e.carry.id)?.name || ''}`;
    return '';
  };

  function draw() {
    if (!el.isConnected && list.childElementCount) return;
    clear(list);
    const q = search.value.trim().toLowerCase();
    const f = filter.value;
    const all = scope.value === 'campaign';
    const sceneNames = new Map();
    const pool = [];
    if (all) {
      for (const [sid, sc] of Object.entries(st.state?.scenes || {})) {
        sceneNames.set(sid, sc.name || 'Cena');
        for (const e of Object.values(sc.entities || {})) if (e.kind === 'token') pool.push({ e, sid });
      }
    } else for (const e of Object.values(st.scene?.entities || {})) if (e.kind === 'token') pool.push({ e, sid: st.viewSceneId });
    const sceneOf = new Map(pool.map(p => [p.e.id, p.sid]));
    const toks = pool.map(p => p.e)
      .filter(e => !q || (e.name || '').toLowerCase().includes(q) || (st.actor(e.actorId)?.name || '').toLowerCase().includes(q))
      .filter(e => f === 'all' || (f === 'players' && isPlayers(e)) || (f === 'npc' && !isPlayers(e)) || (f === 'vehicle' && (e.vehicleId || e.mountId))
        || (f === 'hidden' && (e.hidden || e.concealed)) || (f === 'dead' && app.scenes.isDead?.(e)))
      .sort((a, b) => (isPlayers(b) - isPlayers(a)) || (a.name || '').localeCompare(b.name || ''));
    if (!toks.length) { list.append(h('div.empty', 'Nenhum token.')); return; }
    const sel = new Set(app.interaction.selected);
    for (const e of toks) {
      const dead = app.scenes.isDead?.(e);
      const row = h('div.token-row' + (sel.has(e.id) ? '.active' : ''),
        {
          title: e.name,
          onclick: ev => {
            // V8 (1.2d): token de outra cena → o mestre vai até a cena e foca nele quando ela carregar
            const sid = sceneOf.get(e.id);
            if (all && sid && sid !== st.viewSceneId) {
              st.viewScene(sid);
              setTimeout(() => { app.interaction.select([e.id]); app.cameras.focusOn(e.position); draw(); }, 600);
              return;
            }
            app.interaction.select([e.id], ev.shiftKey);
            const v = app.scenes.view(e.id);
            app.cameras.focusOn(v ? v.displayPos.toArray() : e.position);
            draw();
          },
          ondblclick: () => { if (e.actorId) app.openSheet(e.actorId); },
          // menu completo do token (o mesmo do mapa, com os itens de todos os módulos)
          oncontextmenu: ev => {
            ev.preventDefault();
            ev.stopPropagation();
            const ent = st.entity(e.id);
            if (!ent) return;
            if (!app.interaction.selected.has(e.id)) app.interaction.select([e.id]);
            const v = app.scenes.view(e.id);
            app._contextMenu({ entity: ent, x: ev.clientX, y: ev.clientY, point: v?.displayPos ? v.displayPos.clone() : null });
          },
        },
        h('span.token-disp', DISP[e.disposition] || '⚪'),
        h('span.token-name', e.name || 'Token', e.hidden ? ' 🙈' : '', dead ? ' 💀' : ''),
        all ? h('span.token-where', { title: 'Cena' }, `🗺️ ${sceneNames.get(sceneOf.get(e.id)) || ''}`) : null,
        h('span.token-where', where(e)),
        h('button.mini', { title: 'Seguir em 3ª pessoa', onclick: ev => { ev.stopPropagation(); const v = app.scenes.view(e.id); if (v) { app.interaction.select([e.id]); app.cameras.setMode('follow', { view: v }); app._refreshCamButtons?.(); } } }, '⭐'),
        h('button.mini', { title: e.hidden ? 'Mostrar aos jogadores' : 'Ocultar', onclick: ev => { ev.stopPropagation(); st.updateEntity(e.id, { hidden: !e.hidden }); } }, e.hidden ? '👁' : '🙈'),
      );
      list.append(row);
    }
  }

  let t = null;
  const soon = () => { clearTimeout(t); t = setTimeout(draw, 120); };
  for (const ev of ['entity.created', 'entity.updated', 'entity.deleted', 'view.scene', 'load']) st.on(ev, soon);
  app.interaction.on('selection', soon);
  draw();
}
