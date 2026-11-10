// V6 (item 26) — NPCs easter egg: ajustes do mestre (⚙️ Ajustes → "🎭 NPCs especiais") e atalho app.easterEggs.
// O sorteio acontece ao gerar (npc/easterEggs.js, chamado pelo gerador de mapas, pela construção avulsa e pelo mapa
// desenhado). Estado na mesa: room.state.settings.easterEggs = { on, solo, group, series: { id: false } } — gravado
// pelo 'room.settings' (só o mestre; o servidor confere e limpa os valores em server/mods/easterEggs.js).
import { h } from '../ui/dom.js';
import { EGG_SERIES, EGG_CHARS, eggCfg } from '../npc/eggCatalog.js';

export function install(app) {
  const st = app.store;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const send = changes => app.socket.request('room.settings', { changes }).catch(toastErr);
  app.easterEggs = {
    series: EGG_SERIES, chars: EGG_CHARS, cfg: () => eggCfg(st.state?.settings),
    /** Sorteio numa lista de entidades antes de criar (mesmo caminho do gerador). */
    apply: async (ents, o = {}) => (await import('../npc/easterEggs.js')).eggsForGenerated(app, ents, o),
    /** Personagens presentes na cena. */
    inScene: (sceneId = st.viewSceneId) => Object.values(st.state?.scenes?.[sceneId]?.entities || {}).filter(e => e.kind === 'token' && e.npc?.egg),
  };

  app.settingsSections.push({
    title: '🎭 NPCs especiais (easter eggs)', gm: true,
    render(el) {
      const c = eggCfg(st.state?.settings);
      const num = (key, val) => h('input', { type: 'number', min: 1, max: 100000, step: 1, value: val, style: 'width:6em', onchange: ev => { const v = Math.max(1, Math.min(100000, Math.round(+ev.target.value) || 100)); ev.target.value = v; send({ ['easterEggs.' + key]: v }); } });
      const here = app.easterEggs.inScene();
      el.append(
        h('label.check-row', h('input', { type: 'checkbox', checked: c.on, onchange: ev => send({ 'easterEggs.on': ev.target.checked }) }), 'Personagens de séries e jogos aparecem (raramente) entre os NPCs gerados'),
        h('div.row', h('span', 'NPC sozinho vira personagem: 1 em '), num('solo', c.solo)),
        h('div.row', h('span', 'Grupo (família, conversa) vira o elenco inteiro de uma série: 1 em '), num('group', c.group)),
        h('div.hint', 'No máximo 1 de cada personagem por mapa. Séries modernas aparecem em mapas modernos e cyberpunk; Assassin\'s Creed em mapas medievais, feudais e de fantasia. Vale para mapas, construções avulsas e mapas desenhados gerados daqui em diante.'),
        ...Object.entries(EGG_SERIES).map(([id, s]) => h('label.check-row', h('input', { type: 'checkbox', checked: c.series[id] !== false, onchange: ev => send({ ['easterEggs.series.' + id]: ev.target.checked }) }),
          `${s.icon} ${s.label} — ${s.cast.map(k => EGG_CHARS[k].name.replace(/^Dra?\. /, '')).join(', ')}`)),
        h('div.hint', here.length ? `Nesta cena: ${here.map(e => e.name).join(', ')}` : 'Nenhum personagem especial nesta cena.'),
      );
    },
  });
}
