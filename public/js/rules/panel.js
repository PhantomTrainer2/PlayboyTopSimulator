// Pacote K — Regras: aba do mestre (🎲 Regras), seção em ⚙️ Ajustes para os jogadores, botão
// "🙃 Virar a mesa" (só aparece quando o mestre libera) e itens no botão direito.
import { h, clear } from '../ui/dom.js';
import { ACTIONS, KEYS, ROLL_MODES, WHO_ROLLS, rulesConfig, setRule } from './config.js';
import { actingToken } from './hooks.js';

const CSS = `
.rules-panel { display: flex; flex-direction: column; gap: 10px; padding: 8px 10px 16px; font-size: 13px; }
.rules-panel h4 { margin: 4px 0 2px; font-size: 13px; color: var(--accent-2); display: flex; align-items: center; gap: 6px; }
.rules-panel .rules-box { background: var(--panel-2); border: 1px solid var(--border); border-radius: 10px; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
.rules-panel label.rules-check { display: flex; align-items: center; gap: 6px; cursor: pointer; }
.rules-panel .rules-line { display: grid; grid-template-columns: 110px 1fr; align-items: center; gap: 8px; }
.rules-panel .rules-line span { color: var(--text-dim); font-size: 12px; }
.rules-panel select, .rules-panel input[type=number] { background: var(--panel-3); border: 1px solid var(--border); border-radius: 6px; padding: 3px 6px; min-width: 0; }
.rules-actions { display: grid; grid-template-columns: 20px 1fr 50px 104px; gap: 4px 6px; align-items: center; }
.rules-actions .hd { font-size: 11px; color: var(--text-dim); text-transform: uppercase; letter-spacing: .04em; }
.rules-actions .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rules-actions .off { opacity: .45; }
.rules-actions input[type=number] { width: 50px; }
.rules-actions select { width: 104px; font-size: 12px; }
.rules-sheet { display: grid; grid-template-columns: 1fr auto auto; gap: 2px 8px; align-items: center; font-size: 12px; }
.rules-sheet .k { color: var(--text-dim); }
.rules-sheet .m { font-variant-numeric: tabular-nums; text-align: right; }
.rules-sheet button { padding: 1px 6px; font-size: 11px; }
.rules-sheet .lbl { grid-column: 1 / -1; color: var(--text); font-size: 11px; opacity: .8; margin: -2px 0 3px 10px; }
.rules-btns { display: flex; gap: 6px; flex-wrap: wrap; }
.rules-btns button { flex: 1; }
.rules-flip-btn { position: absolute; right: calc(var(--side-w) + 14px); bottom: 74px; z-index: 46; width: 46px; height: 46px; border-radius: 50%; font-size: 22px; padding: 0;
  background: var(--panel); border: 1px solid var(--accent); box-shadow: 0 4px 18px rgba(0,0,0,.45); display: none; }
.rules-flip-btn.on { display: block; animation: rules-wobble 2.4s ease-in-out infinite; }
.rules-flip-btn:hover { background: var(--accent); }
body.side-collapsed .rules-flip-btn { right: 60px; }
body.ui-hidden .rules-flip-btn, body.stream .rules-flip-btn { display: none !important; }
@keyframes rules-wobble { 0%, 86%, 100% { transform: rotate(0); } 90% { transform: rotate(-14deg); } 95% { transform: rotate(10deg); } }
.rules-ask-tray { position: fixed; left: 50%; transform: translateX(calc(-50% - var(--side-w) / 2)); top: 64px; z-index: 300; display: flex; flex-direction: column; gap: 8px; align-items: center; pointer-events: none; }
.rules-ask { pointer-events: auto; background: var(--panel); border: 1px solid var(--accent); border-radius: 12px; padding: 10px 14px; box-shadow: var(--shadow); min-width: 280px; text-align: center; animation: rules-in .2s ease-out; }
.rules-ask.out { opacity: 0; transform: translateY(8px); transition: all .2s; }
.rules-ask-title { font-weight: 600; font-size: 15px; }
.rules-ask-sub { color: var(--text-dim); font-size: 12px; margin: 2px 0 8px; }
.rules-ask-btns { display: flex; gap: 8px; justify-content: center; }
@keyframes rules-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
`;

function injectCss() {
  if (document.getElementById('rules-css')) return;
  const s = document.createElement('style');
  s.id = 'rules-css';
  s.textContent = CSS;
  document.head.append(s);
}

const keyOptions = (sel, def) => [h('option', { value: '', selected: !sel }, `padrão (${KEYS[def] || def})`), ...Object.entries(KEYS).map(([k, l]) => h('option', { value: k, selected: sel === k }, l))];

export function installPanel(app, flipApi) {
  injectCss();
  const st = app.store;

  // ------------------------------------------------------------ aba do mestre
  let panelEl = null, dirty = false;
  const renderPanel = el => {
    panelEl = el;
    clear(el);
    const c = rulesConfig(app);
    const root = h('div.rules-panel');
    el.append(root);

    // ---- testes automáticos
    const actRows = [h('span.hd', ''), h('span.hd', 'Ação'), h('span.hd', 'CD'), h('span.hd', 'Perícia')];
    for (const [id, def] of Object.entries(ACTIONS)) {
      const a = c.actions[id];
      const cls = a.on && c.on ? '' : '.off';
      actRows.push(
        h('input', { type: 'checkbox', checked: a.on, title: 'Pedir teste nesta ação', onchange: ev => setRule(app, `actions.${id}.on`, ev.target.checked) }),
        h('span.nm' + cls, { title: def.label }, `${def.icon} ${def.label}`),
        h('input', { type: 'number', min: 1, max: 40, step: 1, value: a.dc, title: 'CD padrão (CoC: até 17 normal, 18–22 difícil, 23+ extrema)', onchange: ev => setRule(app, `actions.${id}.dc`, Math.round(+ev.target.value) || def.dc) }),
        h('select', { title: 'Perícia rolada', onchange: ev => setRule(app, `actions.${id}.key`, ev.target.value || null) }, keyOptions(a.key, def.key)),
      );
    }
    root.append(
      h('h4', '🎲 Testes automáticos'),
      h('div.rules-box',
        h('label.rules-check', h('input', { type: 'checkbox', checked: c.on, onchange: ev => setRule(app, 'on', ev.target.checked) }), h('b', 'Rolar testes ao tentar uma ação')),
        h('div.rules-line', h('span', 'Rolagem'), h('select', { onchange: ev => setRule(app, 'mode', ev.target.value) }, ROLL_MODES.map(([v, l]) => h('option', { value: v, selected: c.mode === v }, l)))),
        h('div.rules-line', h('span', 'Quem rola'), h('select', { onchange: ev => setRule(app, 'who', ev.target.value) }, WHO_ROLLS.map(([v, l]) => h('option', { value: v, selected: c.who === v }, l)))),
        h('label.rules-check', h('input', { type: 'checkbox', checked: c.showFloat, onchange: ev => setRule(app, 'showFloat', ev.target.checked) }), '✔/✖ sobre o token depois do teste'),
        h('div.rules-actions', actRows),
        h('div.hint', 'O teste usa a ficha do token (D&D 5e, Tormenta20, Ordem Paranormal, Chamado de Cthulhu, Genérico ou sistema da mesa). Token sem ficha não rola. Disputas (agarrar, soltar-se, furtar) usam o valor passivo do outro lado quando ele tem ficha.'),
      ),
    );

    // ---- conferir uma ficha
    const tokens = Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token' && e.actorId && st.actor(e.actorId) && !st.actor(e.actorId).stub);
    const selId = app.interaction.selectedEntities().find(e => e.kind === 'token' && e.actorId)?.id || tokens[0]?.id || '';
    const sheetBox = h('div.rules-sheet');
    const fillSheet = id => {
      clear(sheetBox);
      if (!id) { sheetBox.append(h('span.k', 'Nenhum token com ficha nesta cena.')); return; }
      const a = st.actor(st.entity(id)?.actorId);
      sheetBox.append(h('span.k', { style: { gridColumn: '1 / -1' } }, `Sistema: ${st.system(a?.systemId)?.name || a?.systemId || '?'}`));
      for (const [k, l] of Object.entries(KEYS)) {
        const s = app.rules.skill(id, k);
        sheetBox.append(
          h('span.k', l),
          h('span.m', { title: s?.formula || '' }, s ? (s.kind === 'percent' ? `${s.value}%` : s.kind === 'dice' ? `${s.dice}d20 ${s.value >= 0 ? '+' : ''}${s.value}` : `${s.mod >= 0 ? '+' : ''}${s.mod}`) : '—'),
          h('button.mini', { title: 'Rolar este teste agora (CD 12)', disabled: !s, onclick: () => app.rules.check(id, k, { dc: 12, label: 'Teste do mestre', auto: true, force: true }) }, '🎲'),
          s ? h('span.lbl', s.label) : null,
        );
      }
    };
    const tokSel = h('select', { onchange: ev => fillSheet(ev.target.value) }, tokens.length ? tokens.map(t => h('option', { value: t.id, selected: t.id === selId }, t.name || t.id)) : [h('option', { value: '' }, '—')]);
    fillSheet(selId);
    root.append(h('h4', '🔍 Conferir uma ficha'), h('div.rules-box', h('div.rules-line', h('span', 'Token'), tokSel), h('div.hint', 'Como cada teste rola com a ficha deste token (bônus equivalente num d20; Ordem Paranormal: dados de atributo + bônus; CoC: % da perícia).'), sheetBox));

    // ---- V8 (2.1c): Modo de Ação Livre (só o mestre liga/desliga; o servidor recusa mudança de jogador em room.settings)
    const freeOn = st.state?.settings?.freeAction !== false;
    root.append(
      h('h4', '⚔️ Modo de Ação Livre'),
      h('div.rules-box',
        h('label.rules-check', h('input', { type: 'checkbox', checked: freeOn, onchange: ev => app.socket.request('room.settings', { changes: { freeAction: ev.target.checked } }).catch(err => app.toast(err.message, 'error')) }), h('b', 'Ação livre ligada (golpes, tiros e arremessos fora de combate)')),
        h('div.hint', freeOn
          ? 'Ligada: cada golpe ou tiro rola um d20 + bônus de ataque contra a CA do alvo (objeto: CA 10; parede/estrutura: acerto automático) e, se acertar, rola o dano. Dentro do combate tático valem as regras de ação do turno.'
          : 'Desligada: fora do combate tático, golpes, tiros e arremessos dos jogadores NÃO causam dano em ninguém nem no cenário ("Modo de Ação Livre desligado pelo mestre"). O mestre continua podendo atacar. Dentro do combate tático valem as regras de ação do turno.'),
      ),
    );

    // ---- mesa para o alto
    const f = c.flip;
    const undoBtn = h('button.danger', { onclick: async () => { await flipApi.unflip(); refreshCount(); } }, '↩ Voltar tudo ao lugar');
    const refreshCount = async () => { const r = await flipApi.info(); undoBtn.textContent = `↩ Voltar tudo ao lugar${r?.count ? ` (${r.count})` : ''}`; undoBtn.disabled = !r?.count; };
    refreshCount();
    const range = (path, label, min, max, step, val, fmt = v => v) => {
      const out = h('span', { style: { width: '38px', textAlign: 'right' } }, String(fmt(val)));
      return h('div.rules-line', h('span', label), h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
        h('input', { type: 'range', min, max, step, value: val, style: { flex: 1 }, oninput: ev => { out.textContent = String(fmt(+ev.target.value)); }, onchange: ev => setRule(app, path, +ev.target.value) }), out));
    };
    root.append(
      h('h4', '🙃 Mesa para o alto'),
      h('div.rules-box',
        h('label.rules-check', h('input', { type: 'checkbox', checked: !!f.allowed, onchange: ev => setRule(app, 'flip.allowed', ev.target.checked) }), h('b', 'Liberar: jogadores podem virar a mesa')),
        range('flip.radius', 'Raio (m)', 3, 25, 1, f.radius),
        range('flip.power', 'Força', 0.4, 2.5, 0.1, f.power, v => (+v).toFixed(1)),
        h('label.rules-check', h('input', { type: 'checkbox', checked: f.tokens !== false, onchange: ev => setRule(app, 'flip.tokens', ev.target.checked) }), 'Tokens também voam'),
        h('label.rules-check', h('input', { type: 'checkbox', checked: f.knock !== false, onchange: ev => setRule(app, 'flip.knock', ev.target.checked) }), 'Tokens caem deitados'),
        h('label.rules-check', h('input', { type: 'checkbox', checked: f.dice !== false, onchange: ev => setRule(app, 'flip.dice', ev.target.checked) }), 'Dados voam junto (enfeite)'),
        h('div.rules-line', h('span', 'Espera (s)'), h('input', { type: 'number', min: 0, max: 600, step: 5, value: f.cooldown, title: 'Tempo mínimo entre duas viradas feitas por jogadores', onchange: ev => setRule(app, 'flip.cooldown', Math.max(0, +ev.target.value || 0)) })),
        h('div.rules-btns',
          h('button.primary', { onclick: () => { const t = actingToken(app); flipApi.flip({ tokenId: t?.id || null }).then(() => setTimeout(refreshCount, 2500)); } }, '🙃 Virar a mesa agora'),
          undoBtn),
        h('div.hint', 'Voa o que está solto num raio em volta de quem virou (móveis pequenos, objetos, tokens e dados); paredes, chão, veículos, árvores e objetos travados ficam. A física roda no computador do mestre e todos veem o mesmo; "Voltar tudo ao lugar" desfaz todas as viradas desta cena.'),
      ),
    );
  };
  app.extraPanels.push({ icon: '🎲', label: 'Regras', gm: true, render: renderPanel });

  const rerender = () => {
    if (!panelEl || !panelEl.isConnected) return;
    if (panelEl.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox') { dirty = true; return; }
    const sc = panelEl.scrollTop;
    renderPanel(panelEl);
    panelEl.scrollTop = sc;
  };
  st.on('room', rerender);
  st.on('view.scene', rerender);
  document.addEventListener('focusout', () => { if (dirty) { dirty = false; setTimeout(rerender, 0); } });

  // ------------------------------------------------------------ ⚙️ Ajustes (todos)
  app.settingsSections.push({
    title: '🎲 Regras da mesa',
    render(box) {
      const c = rulesConfig(app);
      const on = Object.entries(ACTIONS).filter(([id]) => c.on && c.actions[id].on).map(([id, d]) => `${d.icon} ${d.label} (CD ${c.actions[id].dc})`);
      box.append(
        h('div.hint', on.length ? 'Ações que pedem teste: ' + on.join(' · ') : 'O mestre não ligou testes automáticos.'),
        h('div.hint', c.who === 'click' ? 'Você clica em "🎲 Rolar" quando um teste aparecer.' : 'Os testes rolam sozinhos quando você tenta a ação.'),
        ...(st.state?.settings?.freeAction === false ? [h('div.hint', '⚔️ Modo de Ação Livre desligado pelo mestre: fora de combate, golpes e tiros não causam dano.')] : []),
        c.flip.allowed || st.isGM ? h('button', { onclick: () => doFlip() }, '🙃 Virar a mesa!') : h('div.hint', '🙃 Virar a mesa: o mestre ainda não liberou.'),
      );
    },
  });

  // ------------------------------------------------------------ botão flutuante + atalho + botão direito
  const doFlip = (point = null) => {
    const t = actingToken(app, { near: point });
    if (!st.isGM && !t) return app.toast('Selecione o seu token para virar a mesa.', 'info');
    return flipApi.flip({ tokenId: t?.id || null, point: t ? null : point });
  };
  const btn = h('button.rules-flip-btn', { title: 'Virar a mesa! (o mestre liberou)', onclick: () => doFlip() }, '🙃');
  document.body.append(btn);
  const syncBtn = () => {
    const c = rulesConfig(app);
    btn.classList.toggle('on', !!(st.state && !st.isGM && !st.isSpectator && c.flip.allowed));
  };
  st.on('room', syncBtn);
  st.on('load', syncBtn);
  setTimeout(syncBtn, 0);

  try { app.keys.register('rules.flip', { label: 'Virar a mesa (quando o mestre liberar)', keys: [], group: 'Regras' }); app.keys.on('rules.flip', () => { if (!document.activeElement || !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) doFlip(); }); } catch { /* sem atalhos */ }

  app.contextMenuProviders.push(({ entity: e, point }) => {
    if (!st.state || st.isSpectator) return [];
    const c = rulesConfig(app);
    const items = [];
    if (!e && point) {
      if (st.isGM) items.push({ header: '🙃 Mesa' }, { icon: '🙃', label: 'Virar a mesa aqui', action: () => doFlip(point.toArray()) }, { icon: '↩', label: 'Voltar tudo ao lugar', action: () => flipApi.unflip() });
      else if (c.flip.allowed) items.push({ header: '🙃 Mesa' }, { icon: '🙃', label: 'Virar a mesa!', action: () => doFlip(point.toArray()) });
    } else if (e?.kind === 'token' && !st.isGM && c.flip.allowed && app.interaction.canControl(e)) {
      items.push({ icon: '🙃', label: 'Virar a mesa!', action: () => flipApi.flip({ tokenId: e.id }) });
    }
    return items;
  });
}
