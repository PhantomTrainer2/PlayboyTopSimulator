// Vínculos: um botão, alavanca ou baú aciona outros objetos da cena (abrir parede secreta,
// destrancar porta, acender luzes, tocar som, armar armadilha...). Executado pelo servidor.
import { h, clear, openWindow, closeWindow, isWindowOpen } from './dom.js';
import { KIND_LABELS } from '../shared/entities.js';

/** Ações disponíveis por tipo de alvo. */
export const LINK_ACTIONS = {
  door: [['toggle', 'Abrir/fechar (alterna)'], ['open', 'Abrir'], ['close', 'Fechar'], ['unlock', 'Destrancar'], ['lock', 'Trancar'], ['destroy', 'Destruir'], ['repair', 'Reparar']],
  wall: [['toggle', 'Abrir/fechar passagem (desce no chão)'], ['open', 'Abrir passagem'], ['close', 'Fechar passagem'], ['shake', 'Tremer'], ['destroy', 'Destruir (desmorona)'], ['repair', 'Reconstruir'], ['reveal', 'Revelar aos jogadores'], ['hide', 'Ocultar dos jogadores']],
  window: [['toggle', 'Abrir/fechar janela'], ['open', 'Abrir'], ['close', 'Fechar'], ['curtains', 'Cortinas (alterna)']],
  light: [['toggle', 'Ligar/desligar'], ['on', 'Ligar'], ['off', 'Desligar']],
  emitter: [['toggle', 'Ligar/desligar'], ['on', 'Ligar'], ['off', 'Desligar']],
  sound: [['toggle', 'Tocar/parar'], ['play', 'Tocar'], ['stop', 'Parar']],
  zone: [['toggle', 'Armar/desarmar'], ['arm', 'Armar armadilha'], ['disarm', 'Desarmar armadilha']],
  prop: [['toggle', 'Alternar (abrir/ligar)'], ['open', 'Abrir (baú)'], ['close', 'Fechar (baú)'], ['on', 'Ligar (alavanca)'], ['off', 'Desligar (alavanca)'], ['show', 'Mostrar'], ['hide', 'Esconder'], ['destroy', 'Destruir']],
  token: [['show', 'Mostrar (aparece)'], ['hide', 'Esconder (some)']],
};
export const LINK_TRIGGERS = {
  button: [['any', 'Ao apertar']],
  lever: [['any', 'Ao mexer (qualquer)'], ['on', 'Ao ligar'], ['off', 'Ao desligar']],
  chest: [['any', 'Ao abrir ou fechar'], ['open', 'Ao abrir'], ['close', 'Ao fechar']],
};
const TARGET_KINDS = Object.keys(LINK_ACTIONS);
const uid = () => 'l' + Math.random().toString(36).slice(2, 9);

function targetLabel(t) {
  const n = t.name || KIND_LABELS[t.kind] || t.kind;
  const pos = t.position ? ` (${t.position[0].toFixed(0)}, ${t.position[2].toFixed(0)})` : t.a ? ` (${t.a[0].toFixed(0)}, ${t.a[1].toFixed(0)})` : '';
  return `${KIND_LABELS[t.kind] || t.kind}: ${n}${pos}`;
}

export function openLinksEditor(app, entityId) {
  const id = 'links-' + entityId;
  if (isWindowOpen(id)) { openWindow(id, {}); return; }
  const st = app.store;
  const body = h('div.links-win');
  const save = links => st.updateEntity(entityId, { 'interact.links': links }).catch(err => app.toast(err.message, 'error'));
  const render = () => {
    const e = st.entity(entityId);
    if (!e) { closeWindow(id); return; }
    clear(body);
    const type = e.interact?.type || 'button';
    const links = (e.interact?.links || []).map(l => ({ ...l }));
    const ents = Object.values(st.scene?.entities || {}).filter(x => x.id !== entityId && TARGET_KINDS.includes(x.kind));
    body.append(h('p.hint', type === 'button' ? 'Quando alguém apertar este botão, o que ele faz?' : type === 'lever' ? 'Quando a alavanca for ligada/desligada, o que acontece?' : type === 'chest' ? 'Quando o baú for aberto/fechado, o que acontece?' : 'Objetos acionados por este.'));
    if (!['button', 'lever', 'chest'].includes(type)) body.append(h('p.hint', '⚠️ Vínculos só disparam quando a interação do objeto é Botão, Alavanca ou Baú.'));
    links.forEach((L, i) => {
      const t = st.entity(L.targetId);
      const acts = LINK_ACTIONS[t?.kind] || [['toggle', 'Alternar']];
      const trig = LINK_TRIGGERS[type] || [['any', 'Sempre']];
      const upd = (k, v) => { links[i][k] = v; save(links); };
      body.append(h('div.link-row',
        h('div.link-target', t ? targetLabel(t) : '⚠️ alvo apagado',
          t ? h('button.mini', { title: 'Selecionar no mapa', onclick: () => { app.interaction.select([t.id]); app.cameras.focusOn?.(t.position || [t.a[0], 0, t.a[1]]); } }, '🎯') : null),
        h('div.panel-toolbar',
          h('select', { title: 'Quando', onchange: ev => upd('when', ev.target.value) }, trig.map(([v, l]) => h('option', { value: v, selected: (L.when || 'any') === v }, l))),
          h('select', { title: 'Ação', onchange: ev => upd('action', ev.target.value) }, acts.map(([v, l]) => h('option', { value: v, selected: (L.action || 'toggle') === v }, l))),
          h('button.mini.danger', { title: 'Remover vínculo', onclick: () => { links.splice(i, 1); save(links); } }, '🗑')),
        h('input', { placeholder: 'Mensagem no chat (opcional) — ex.: "Um rangido ecoa..."', value: L.message || '', onchange: ev => upd('message', ev.target.value) }),
      ));
    });
    if (!links.length) body.append(h('div.empty', 'Nenhum vínculo ainda.'));
    // adicionar
    const sel = h('select', h('option', { value: '' }, '— escolha um alvo —'), ents.map(x => h('option', { value: x.id }, targetLabel(x))));
    const add = targetId => {
      const t = st.entity(targetId);
      if (!t) return;
      const def = { door: 'toggle', wall: 'toggle', window: 'toggle', light: 'toggle', emitter: 'toggle', sound: 'toggle', zone: 'toggle', prop: 'toggle', token: 'show' }[t.kind];
      save([...links, { id: uid(), targetId, action: def, when: 'any' }]);
    };
    body.append(h('div.form-section', '➕ Novo vínculo'),
      h('div.panel-toolbar', sel, h('button', { onclick: () => sel.value && add(sel.value) }, 'Vincular')),
      h('div.panel-toolbar', h('button', {
        title: 'Selecione portas/paredes/luzes no mapa (Shift+clique para várias) e clique aqui',
        onclick: () => {
          const picked = app.interaction.selectedEntities().filter(x => x.id !== entityId && TARGET_KINDS.includes(x.kind));
          if (!picked.length) return app.toast('Selecione no mapa os objetos que serão acionados (Shift+clique para vários) e clique de novo.', 'info', 5000);
          const L = [...links];
          for (const t of picked) if (!L.some(x => x.targetId === t.id)) L.push({ id: uid(), targetId: t.id, action: t.kind === 'token' ? 'show' : 'toggle', when: 'any' });
          save(L);
        },
      }, '🖱️ Vincular objetos selecionados no mapa')),
      h('p.hint', 'Dica: para uma passagem secreta, desenhe uma parede, vincule-a a um botão com "Abrir/fechar passagem". Para algo surgir do nada, deixe o objeto oculto (camada do mestre) e use "Revelar"/"Mostrar".'));
  };
  const onE = (sid, e) => { if (e?.id === entityId) render(); };
  st.on('entity.updated', onE);
  openWindow(id, { title: '🔗 Vínculos — ' + (st.entity(entityId)?.name || 'objeto'), content: body, width: 420, onClose: () => st.off('entity.updated', onE) });
  render();
}
