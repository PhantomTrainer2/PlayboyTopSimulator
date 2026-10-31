// Macros (todos) e scripts de eventos (mestre) com editor e exemplos.
import { h, clear, openWindow, closeWindow, confirm } from '../dom.js';
import { MACRO_EXAMPLES, SCRIPT_EVENTS, SCRIPT_EXAMPLES, SCRIPT_GALLERY } from '../../scripting/sandbox.js';

const API_DOC = `API (await vtt.*):
roll(fórmula,{flavor,actor,rollMode}) · chat(texto) · notify(texto)
targets() · selected() · getActor(id) · getToken(id) · getTokens()
damage(id, n, recurso?) · heal(id, n) · spend(recurso, n)
applyCondition(id, condição, rodadas) · removeCondition(id, condição)
playSound(nome|url,{at}) · vfx(tipo,{at,to,color,scale})
setDoor(id, estado) · setLight(id, mudanças) · interact(id, ação)
tokensInArea({at, radius}) · tokensInTemplate(id) · distance(a, b)
moveToken(id,[x,y,z]) · updateToken(id,{...}) · updateActor(id,{...})
playAnimation(id,'attack') · focusCamera(id) · wait(ms) · evaluate(fórmula)
find('nome', tipo?) · findAll('nome', tipo?) → objetos pelo nome (sem precisar de ID)
setWeather('rain'|'snow'|'none', 0-1) · setSky('storm'|'night'|'bloodmoon'…) · setTime(hora) · setFilter('noir'|'oldfilm'|…)
impact(força) · shake(força, s) · floatText(id, texto, cor) · damageFx(id, 'cortante'|'fogo'|'gelo'|'eletrico'…)
lights('nome'|null, true/false) · wall(id, 'open'|'close'|'toggle'|'shake'|'destroy'|'damage', n)
giveItem(id, {name, qtd, icon}) · spawnToken('Nome da ficha', posição) · rollSave(id, 'reflex'|'fort'|'will', CD)
cinematic(tokenId, todos?) · releaseCameras()
Variáveis: actor, token, event, args
Sons: dice door-open door-close lock unlock trap explosion heal lever chest footstep ping notify hit magic whoosh glass thunder stone-hit wood-hit metal-hit wood-break rubble stone-slide pickup bell
VFX: explosion fire heal lightning blood smoke sparkles projectile ring portal poison shield slash frost darkness`;

export function renderMacrosPanel(app, el) {
  const st = app.store;
  const macros = h('div.macro-list');
  const scripts = h('div.macro-list');
  el.append(
    h('div.form-section', '⚡ Macros'),
    h('div.panel-toolbar', !st.isSpectator ? h('button.primary', { onclick: () => openMacroEditor(app, null) }, '➕ Nova macro') : null),
    macros,
    st.isGM ? h('div.form-section', '🧩 Scripts de eventos (automação)') : null,
    st.isGM ? h('div.panel-toolbar', h('button.primary', { onclick: () => openScriptEditor(app, null) }, '➕ Novo script')) : null,
    st.isGM ? scripts : null,
    st.isGM ? h('div.hint', 'Scripts rodam no navegador do mestre, num Web Worker isolado, quando o evento acontece.') : null,
  );
  function draw() {
    clear(macros);
    const list = Object.values(st.state.macros).filter(m => st.isGM || m.ownerId === st.user.id || m.shared);
    for (const m of list) {
      const row = h('div.macro-row',
        h('button.macro-run', { title: 'Executar', onclick: () => app.scripts.runMacro(m).catch(() => { }) }, m.icon || '⚡'),
        h('span.macro-name', m.name),
        h('span.macro-owner', st.userName(m.ownerId)),
        (st.isGM || m.ownerId === st.user.id) ? h('button.mini', { onclick: () => openMacroEditor(app, m) }, '✏️') : null,
        h('button.mini', { title: m.hotbar != null ? 'Remover da barra' : 'Pôr na barra', onclick: () => app.toggleHotbar(m) }, app.settings.hotbar?.includes(m.id) ? '📌' : '📍'),
      );
      macros.append(row);
    }
    if (!list.length) macros.append(h('div.empty', 'Nenhuma macro.'));
    if (st.isGM) {
      clear(scripts);
      for (const s of Object.values(st.state.scripts)) {
        scripts.append(h('div.macro-row' + (s.enabled === false ? '.disabled' : ''),
          h('span.macro-run', '🧩'),
          h('span.macro-name', s.name),
          h('span.macro-owner', SCRIPT_EVENTS.find(e => e.id === s.event)?.label || s.event),
          h('button.mini', { onclick: () => openScriptEditor(app, s) }, '✏️'),
        ));
      }
      if (!Object.keys(st.state.scripts).length) scripts.append(h('div.empty', 'Nenhum script.'));
    }
  }
  draw();
  st.on('macros', draw);
  st.on('scripts', draw);
}

export function openMacroEditor(app, macro) {
  const st = app.store;
  const id = 'macro-' + (macro?.id || 'new');
  const name = h('input', { type: 'text', value: macro?.name || 'Nova macro' });
  const icon = h('input.icon-input', { type: 'text', value: macro?.icon || '⚡', maxLength: 4 });
  const code = h('textarea.code', { rows: 16, spellcheck: false });
  code.value = macro?.code || MACRO_EXAMPLES[0].code;
  const shared = h('input', { type: 'checkbox', checked: !!macro?.shared });
  const examples = h('select', { onchange: e => { const ex = MACRO_EXAMPLES[Number(e.target.value)]; if (ex) { code.value = ex.code; name.value = ex.name; icon.value = ex.icon; } e.target.value = ''; } },
    h('option', { value: '' }, '📚 Exemplos…'), MACRO_EXAMPLES.map((ex, i) => h('option', { value: i }, ex.name)));
  tabIndent(code);
  const save = async () => {
    const r = await app.socket.request('macro.save', { macro: { id: macro?.id, name: name.value, icon: icon.value, code: code.value, shared: shared.checked } });
    app.toast('Macro salva.', 'ok');
    if (!macro) { closeWindow(id); openMacroEditor(app, st.state.macros[r.id]); }
  };
  openWindow(id, {
    title: 'Macro: ' + (macro?.name || 'nova'), width: 620,
    content: h('div.editor',
      h('div.editor-row', icon, name, examples, h('label.check-row', shared, 'Compartilhar')),
      code,
      h('details', h('summary', 'Referência da API'), h('pre.api-doc', API_DOC)),
      h('div.form-actions',
        h('button.primary', { onclick: save }, '💾 Salvar'),
        h('button', { onclick: () => app.scripts.run(code.value, { ...app.speaker(), event: { type: 'test' } }, { name: name.value }).then(v => app.toast('✔ Executada' + (v != null ? ': ' + JSON.stringify(v) : ''), 'ok')).catch(() => { }) }, '▶ Testar'),
        macro ? h('button.danger', { onclick: async () => { if (await confirm('Excluir macro?', macro.name)) { await app.socket.request('macro.delete', { id: macro.id }); closeWindow(id); } } }, '🗑 Excluir') : null,
      ),
    ),
  });
}

export function openScriptEditor(app, script) {
  const id = 'script-' + (script?.id || 'new');
  const st = app.store;
  const name = h('input', { type: 'text', value: script?.name || 'Novo script' });
  const event = h('select', SCRIPT_EVENTS.map(e => h('option', { value: e.id, selected: e.id === (script?.event || 'onAreaEnter') }, e.label)));
  const entity = h('select', h('option', { value: '' }, '— qualquer objeto —'),
    Object.values(st.scene?.entities || {}).filter(e => ['zone', 'door', 'prop', 'token', 'window'].includes(e.kind)).map(e => h('option', { value: e.id, selected: e.id === script?.entityId }, `${e.name || e.kind} (${e.kind})`)));
  const enabled = h('input', { type: 'checkbox', checked: script?.enabled !== false });
  const code = h('textarea.code', { rows: 14, spellcheck: false });
  code.value = script?.code || SCRIPT_EXAMPLES[event.value] || '';
  event.addEventListener('change', () => { if (!code.value.trim() || Object.values(SCRIPT_EXAMPLES).includes(code.value)) code.value = SCRIPT_EXAMPLES[event.value] || ''; });
  const gallery = h('select', { onchange: e => { const ex = SCRIPT_GALLERY[Number(e.target.value)]; if (ex) { event.value = ex.event; code.value = ex.code; name.value = ex.name; } e.target.value = ''; } },
    h('option', { value: '' }, '📚 Exemplos prontos…'), SCRIPT_GALLERY.map((ex, i) => h('option', { value: i }, ex.name)));
  tabIndent(code);
  openWindow(id, {
    title: 'Script: ' + (script?.name || 'novo'), width: 620,
    content: h('div.editor',
      h('div.editor-row', name, gallery, h('label.check-row', enabled, 'Ativo')),
      h('div.editor-row', h('span', 'Evento:'), event, h('span', 'Filtro:'), entity),
      code,
      h('details', h('summary', 'Referência da API'), h('pre.api-doc', API_DOC)),
      h('div.form-actions',
        h('button.primary', { onclick: async () => { await app.socket.request('script.save', { script: { id: script?.id, name: name.value, event: event.value, entityId: entity.value || null, code: code.value, enabled: enabled.checked } }); app.toast('Script salvo.', 'ok'); closeWindow(id); } }, '💾 Salvar'),
        script ? h('button.danger', { onclick: async () => { if (await confirm('Excluir script?', script.name)) { await app.socket.request('script.delete', { id: script.id }); closeWindow(id); } } }, '🗑 Excluir') : null,
      ),
    ),
  });
}

function tabIndent(ta) {
  ta.addEventListener('keydown', e => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ta.selectionStart;
      ta.setRangeText('  ', s, ta.selectionEnd, 'end');
    }
  });
}
