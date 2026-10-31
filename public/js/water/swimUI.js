// V5 (S, pedido 12) — interface da natação: botão direito no token → "🏊 Natação…" (mestre: quão bem nada, fôlego,
// equipamento), "🤿 Mergulhar" / "⬆️ Subir" (dono/mestre, nadando), e ⚙️ Ajustes → regra de afogamento (mestre).
import { h, openWindow, closeWindow } from '../ui/dom.js';
import { swimSkill, swimLabel, breathSeconds, swimSpeedMul, diveGear, drownCfg } from './breath.js';

export function openSwimDialog(app, id) {
  const st = app.store;
  const e0 = st.entity(id);
  if (!e0) return;
  const winId = 'swim-' + id;
  const sw = app.water;
  const info = h('div.hint', { style: { margin: '4px 0' } });
  const val = h('b');
  const fromSheet = () => !(Number.isFinite(Number(st.entity(id)?.swim)) && st.entity(id)?.swim !== null);
  const refresh = () => {
    const e = st.entity(id);
    if (!e) return;
    const k = sw.swimSkillOf ? sw.swimSkillOf(e) : swimSkill(e);
    const g = diveGear(e);
    val.textContent = `${Math.round(k)} — ${swimLabel(k)}${fromSheet() ? ' (da ficha/padrão)' : ''}`;
    const gear = [g.tank && '🤿 cilindro (não perde fôlego)', g.snorkel && '🫧 snorkel (perto da superfície)', g.mask && '🥽 máscara (enxerga melhor, −15% de perda)'].filter(Boolean).join(' · ') || 'nenhum';
    info.textContent = `Fôlego: ~${Math.round(breathSeconds(swimSkill(e)))} s prendendo o ar · velocidade de nado ${swimSpeedMul(k).toFixed(2)}× · equipamento de mergulho: ${gear}. Fôlego agora: ${Math.round(e.needs?.breath ?? 100)}%.`;
  };
  let t = 0;
  const slider = h('input', { type: 'range', min: 0, max: 100, step: 1, value: Math.round(swimSkill(e0)), style: { width: '100%' },
    oninput: ev => { val.textContent = `${ev.target.value} — ${swimLabel(Number(ev.target.value))}`; clearTimeout(t); t = setTimeout(() => app.socket.request('water.swim.set', { sceneId: st.viewSceneId, tokenIds: [id], swim: Number(ev.target.value) }).then(refresh).catch(err => app.toast(err.message, 'error')), 200); } });
  openWindow(winId, {
    title: `🏊 Natação — ${e0.name || 'Token'}`, width: 360,
    content: h('div.inspector',
      h('div', 'Quão bem nada: ', val),
      slider,
      h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: '11px', opacity: 0.75 } }, h('span', 'não sabe nadar'), h('span', 'normal'), h('span', 'excelente')),
      info,
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '6px' } },
        h('button.mini', { title: 'Volta a usar o Atletismo da ficha (ou 50)', onclick: () => app.socket.request('water.swim.set', { sceneId: st.viewSceneId, tokenIds: [id], swim: null }).then(refresh) }, '📋 Usar a ficha'),
        h('button.mini', { onclick: () => app.socket.request('needs.set', { sceneId: st.viewSceneId, tokenIds: [id], values: { breath: 100 }, quiet: true }).then(refresh).catch(err => app.toast(err.message, 'error')) }, '🫁 Encher o fôlego'),
        h('button.mini', { onclick: () => sw.dive?.(id, 1) }, '🤿 Mergulhar 1 m'),
        h('button.mini', { onclick: () => sw.dive?.(id, null) }, '⬆️ Subir'),
      ),
      h('p.hint', 'Quem nada mal afunda devagar (em 3ª pessoa precisa apertar Espaço para subir), perde o fôlego mais rápido e nada mais devagar; quem não sabe nadar fica com a cabeça debaixo d’água no tabuleiro. Máscara, snorkel e cilindro de mergulho no inventário ajudam (itens prontos em "Equipamento").'),
    ),
  });
  refresh();
  const off = st.on('entity.updated', (sid, e) => { if (e?.id === id) refresh(); });
  const off2 = st.on('entity.deleted', (sid, ids) => { if (ids.includes(id)) { closeWindow(winId); off(); off2(); } });
}

export function installSwimUI(app) {
  const st = app.store;
  app.contextMenuProviders.push(({ entity }) => {
    if (entity?.kind !== 'token') return [];
    const gm = st.isGM, mine = gm || app.interaction.canControl(entity);
    const items = [];
    if (gm) items.push({ icon: '🏊', label: `Natação… (${swimLabel(app.water.swimSkillOf ? app.water.swimSkillOf(entity) : swimSkill(entity))})`, action: () => openSwimDialog(app, entity.id) });
    if (mine && app.water.isSwimming?.(entity.id)) {
      items.push({ icon: '🤿', label: 'Mergulhar 1 m (3ª pessoa: Ctrl)', action: () => app.water.dive(entity.id, 1) });
      if (Number(entity.dive) > 0) items.push({ icon: '⬆️', label: 'Subir à superfície (3ª pessoa: Espaço)', action: () => app.water.dive(entity.id, null) });
    }
    return items;
  });

  app.settingsSections.push({
    title: '🫁 Natação, fôlego e afogamento',
    render(el) {
      if (!st.isGM) { el.append(h('p.hint', 'Debaixo d’água a barra 🫁 Fôlego esvazia; na superfície ela enche. Em 3ª pessoa: Ctrl mergulha, Espaço sobe.')); return; }
      const c = drownCfg(st.state?.settings);
      const save = ch => app.socket.request('water.swim.cfg', { changes: ch }).catch(err => app.toast(err.message, 'error'));
      el.append(
        h('label.check-row', h('input', { type: 'checkbox', checked: c.on, onchange: e => save({ on: e.target.checked }) }), 'Simular fôlego debaixo d’água'),
        h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('span', 'Sem fôlego:'),
          h('select', { onchange: e => save({ drown: e.target.value }) },
            [['hp', 'perde PV aos poucos'], ['down', 'cai a 0 PV (inconsciente)'], ['none', 'só avisa (regra do mestre)']].map(([v, l]) => h('option', { value: v, selected: c.drown === v }, l)))),
        h('label', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, h('span', 'Perde'),
          h('input', { type: 'number', min: 1, max: 100, value: c.dmg, style: { width: '52px' }, onchange: e => save({ dmg: Number(e.target.value) }) }), h('span', 'PV a cada'),
          h('input', { type: 'number', min: 1, max: 60, value: c.every, style: { width: '52px' }, onchange: e => save({ every: Number(e.target.value) }) }), h('span', 's')),
        h('p.hint', 'Quão bem cada token nada: botão direito no token → 🏊 Natação….'),
      );
    },
  });
}
