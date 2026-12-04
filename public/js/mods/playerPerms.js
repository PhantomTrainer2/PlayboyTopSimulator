// V5, pedido 21 — "Não permita que os players tenham acesso às ferramentas do mestre, a menos que o mestre libere".
// Seção ⚙️ Ajustes → "🔐 Ferramentas e abas dos jogadores" (só o mestre): lista do que pode ser liberado
// (régua, áreas de efeito, ping, abas Biblioteca/Combate/Áudio/Macros/Jogadores e abas de módulos), para
// todos e/ou por jogador. Tudo bloqueado por padrão (menos o ping). Quem aplica: app.toolAllowed /
// app.playerCan (barra, atalhos, abas, menus) e o servidor (server/mods/gmtools.js).
import { h, clear } from '../ui/dom.js';
import { PLAYER_TOOLS, PLAYER_TOOL_DEFAULTS, panelPermId, toolPermId } from '../shared/playerTools.js';

export function install(app) {
  injectStyle();
  app.settingsSections.push({ title: '🔐 Ferramentas e abas dos jogadores', gm: true, render: el => renderPerms(app, el) });
}

/** Tudo o que pode ser liberado: lista fixa + abas/ferramentas de módulos que não são só do mestre. */
function features(app) {
  // V8 (1.4): a tecla da ferramenta vem do registro único (engine/keys.js: tool.measure/template/ping)
  const list = PLAYER_TOOLS.map(t => { const k = app.keys?.actions.has('tool.' + t.id) ? app.keys.label('tool.' + t.id) : ''; return { ...t, label: k && k !== '—' ? `${t.label} [${k}]` : t.label }; });
  for (const p of app.extraPanels) if (!p.gm && !p.player) list.push({ id: panelPermId(p), icon: p.icon, label: 'Aba ' + p.label, group: 'Abas de módulos', hint: 'Aba de módulo' });
  for (const t of app.interaction.customTools.values()) if (!t.gm) list.push({ id: toolPermId(t.id), icon: t.icon, label: t.label, group: 'Ferramentas de módulos' });
  return list;
}

function renderPerms(app, el) {
  const st = app.store;
  const set = changes => app.socket.request('room.settings', { changes }).catch(e => app.toast(e.message, 'error'));
  const wrap = h('div.pp-wrap');
  el.append(wrap);
  const draw = () => {
    clear(wrap);
    const s = st.state.settings || {};
    const full = s.playersFullUI === true;
    const players = Object.values(st.state.users || {}).filter(u => u.role === 'player' && !u.stream);
    const feats = features(app);
    const global = id => (typeof s.playerTools?.[id] === 'boolean' ? s.playerTools[id] : PLAYER_TOOL_DEFAULTS[id] === true);
    wrap.append(
      h('label.check-row', h('input', { type: 'checkbox', checked: full, onchange: e => set({ playersFullUI: e.target.checked }) }),
        h('b', 'Liberar TUDO para os jogadores'), h('span.hint', ' (interface completa: ignora a lista abaixo)')),
      h('div.hint', 'Marque o que os jogadores podem usar. "Todos" vale para a mesa inteira; as colunas com nomes liberam só para aquele jogador. O servidor recusa o que não estiver liberado.'),
    );
    const table = h('table.pp-table' + (full ? '.off' : ''));
    table.append(h('tr', h('th', ''), h('th', { title: 'Vale para todos os jogadores' }, 'Todos'), ...players.map(u => h('th', { title: u.name }, h('span.pp-name', { style: { color: u.color || '' } }, u.name)))));
    let group = null;
    for (const f of feats) {
      if (f.group !== group) { group = f.group; table.append(h('tr.pp-group', h('td', { colSpan: 2 + players.length }, group))); }
      const g = global(f.id);
      table.append(h('tr', { title: f.hint || '' },
        h('td.pp-label', h('span.pp-ic', f.icon || ''), f.label),
        h('td', h('input', { type: 'checkbox', checked: full || g, disabled: full, onchange: e => set({ ['playerTools.' + f.id]: e.target.checked }) })),
        ...players.map(u => {
          const own = s.playerToolsUser?.[u.id]?.[f.id] === true;
          return h('td', h('input', { type: 'checkbox', checked: full || g || own, disabled: full || g, title: g ? 'Já liberado para todos' : `Liberar só para ${u.name}`, onchange: e => set({ [`playerToolsUser.${u.id}.${f.id}`]: e.target.checked ? true : null }) }));
        }),
      ));
    }
    wrap.append(h('div.pp-scroll', table),
      h('div.panel-toolbar',
        h('button.mini', { title: 'Desmarca tudo (inclusive o ping e as liberações por jogador)', onclick: () => set({ playersFullUI: false, playerTools: Object.fromEntries(feats.map(f => [f.id, false])), playerToolsUser: null }) }, '🔒 Bloquear tudo'),
        h('button.mini', { title: 'Marca todas as ferramentas e abas da lista para todos', onclick: () => set({ playerTools: Object.fromEntries(feats.map(f => [f.id, true])) }) }, '🔓 Marcar todas'),
        h('button.mini', { title: 'Volta ao padrão: tudo bloqueado, menos o ping', onclick: () => set({ playersFullUI: false, playerTools: null, playerToolsUser: null }) }, '↺ Padrão'),
      ),
      ...(players.length ? [] : [h('div.hint', 'Os jogadores aparecem em colunas quando entram na mesa.')]),
      h('div.hint', '🛡️ Sempre só do mestre (o servidor recusa para jogadores): paredes, portas, luzes, objetos e catálogo, pincel de terreno, geradores de mapa/casa, água e rios, zonas, sons, cenas, iluminação global, diretor, scripts, sistemas e tokens que não são deles.'),
    );
  };
  draw();
  const offs = ['room', 'users'].map(ev => st.on(ev, () => { if (!el.isConnected) { offs.forEach(o => o?.()); return; } draw(); }));
}

function injectStyle() {
  if (document.getElementById('pp-style')) return;
  const s = document.createElement('style');
  s.id = 'pp-style';
  s.textContent = `
.pp-scroll { overflow-x: auto; margin: 6px 0; }
.pp-table { border-collapse: collapse; font-size: 12px; min-width: 100%; }
.pp-table th { font-weight: 600; color: var(--text-dim); padding: 3px 4px; text-align: center; white-space: nowrap; max-width: 70px; overflow: hidden; text-overflow: ellipsis; }
.pp-table td { padding: 2px 4px; text-align: center; border-top: 1px solid rgba(255,255,255,.04); }
.pp-table td.pp-label { text-align: left; white-space: nowrap; }
.pp-table .pp-ic { display: inline-block; width: 20px; }
.pp-table tr.pp-group td { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: var(--text-dim); padding-top: 8px; border: 0; }
.pp-table.off { opacity: .55; }
.pp-name { font-weight: 700; }
`;
  document.head.append(s);
}
