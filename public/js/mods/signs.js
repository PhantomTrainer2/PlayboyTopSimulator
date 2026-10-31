// V5, pedido 53 — "Permita que todos os letreiros, incluindo de edifícios, sejam editáveis pelo mestre".
// Letreiros = objetos com texto pintado em canvas (letreiro de loja, neon, neon animado, kanban vertical, chōchin,
// lousa, escrita de sangue, cardápio, estandarte medieval) — inclusive os que os geradores põem nas fachadas.
// O texto/cor/fonte ficam em entity.params (o PropView reconstrói o objeto quando mudam; o servidor só aceita
// alteração de prop vinda do mestre). Onde editar: menu de contexto ("🪧 Editar letreiro…"), botão no inspetor
// e a lista "🪧 Letreiros da cena…" (menu do chão), que edita todos de uma vez.
import { h, clear, openWindow, closeWindow } from '../ui/dom.js';
import { getPrimitive } from '../engine/primitives.js';
import { SIGN_FONTS } from '../engine/signFonts.js';
import { debounce } from '../core/util.js';

const MENU_STYLES = [['modern', 'Moderno'], ['italian', 'Italiano'], ['mexican', 'Mexicano'], ['brazilian', 'Brasileiro'], ['chinese', 'Chinês'], ['japanese', 'Japonês'], ['arab', 'Árabe'], ['medieval', 'Taverna medieval']];

/** Campos editáveis por tipo de letreiro. lines > 1 = várias linhas (Enter). textOptional = vazio usa o padrão. */
const SIGNS = {
  'pack:store-sign': { max: 24, color: 'Cor do texto', bg: 'Fundo' },
  'pack:neon-sign': { max: 16, color: 'Cor do neon' },
  'pack:neon-anim': { max: 18, color: 'Cor do neon', modes: [['flicker', '⚡ Piscando (falha)'], ['scroll', '➡️ Rolando'], ['cycle', '🌈 Trocando de cor']] },
  'pack:jp-sign': { max: 6, color: 'Cor', bg: 'Fundo', hint: 'Até 6 caracteres, um embaixo do outro.' },
  'pack:chochin': { max: 2, hint: '1 ou 2 caracteres.' },
  'pack:chalkboard': { max: 40, lines: 5, color: 'Cor do giz', hint: '1 linha = título + a lição padrão; várias linhas = só o seu texto.' },
  'pack:wall-writing': { max: 16, color: 'Cor' },
  'pack:menu-board': { max: 26, lines: 4, title: 24, color: 'Cor do título', styles: MENU_STYLES, textOptional: true, hint: 'Itens do cardápio, um por linha (vazio = os do estilo).' },
  'pack:banner': { max: 12, lines: 3, color: 'Cor do texto', colorKey: 'textColor', bg: 'Cor do pano', bgKey: 'color', textOptional: true, hint: 'Nome do lugar no estandarte (até 3 linhas; vazio = só o brasão).' },
};

/** Configuração do letreiro (ou null se o objeto não tem texto editável). */
export function signSpec(e) {
  if (!e || e.kind !== 'prop' || !e.primitive) return null;
  const def = getPrimitive(e.primitive);
  if (!def) return null;
  const known = SIGNS[e.primitive];
  if (known) return { ...known, def };
  // genérico: qualquer objeto registrado com texto nos parâmetros padrão
  if (def.defaults && 'text' in def.defaults) return { max: 40, color: 'color' in def.defaults ? 'Cor' : null, bg: 'bg' in def.defaults ? 'Fundo' : null, def };
  return null;
}

const val = (e, spec, key) => (e.params?.[key] ?? spec.def.defaults?.[key] ?? '');

export function install(app) {
  const st = app.store;
  const signsInScene = () => Object.values(st.scene?.entities || {}).filter(e => signSpec(e));

  app.signs = { spec: signSpec, open: id => openSignEditor(app, id), list: () => openSignList(app), all: signsInScene };

  app.contextMenuProviders.push(({ entity }) => {
    if (!st.isGM) return null;
    if (entity && signSpec(entity)) return [{ icon: '🪧', label: 'Editar letreiro…', action: () => openSignEditor(app, entity.id) }];
    if (!entity) { const n = signsInScene().length; if (n) return [{ icon: '🪧', label: `Letreiros da cena (${n})…`, action: () => openSignList(app) }]; }
    return null;
  });
  (app.inspectorActions ||= []).push(e => (st.isGM && signSpec(e) ? h('button', { onclick: () => openSignEditor(app, e.id) }, '🪧 Texto do letreiro') : null));
}

/** Janela de edição de um letreiro (pré-visualização ao vivo no mapa). */
export function openSignEditor(app, id) {
  const st = app.store;
  const e0 = st.entity(id);
  const spec = signSpec(e0);
  if (!spec || !st.isGM) return;
  const winId = 'sign-' + id;
  const pending = {};
  const send = debounce(() => {
    const ch = { ...pending };
    for (const k of Object.keys(pending)) delete pending[k];
    if (Object.keys(ch).length) st.updateEntity(id, ch).catch(err => app.toast(err.message, 'error'));
  }, 450);
  const set = (key, v) => { pending['params.' + key] = v === '' || v == null ? null : v; send(); };
  const colorKey = spec.colorKey || 'color', bgKey = spec.bgKey || 'bg';
  const hex = v => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : '#ffffff');
  const multi = (spec.lines || 1) > 1;
  const text = multi
    ? h('textarea', { rows: spec.lines, maxLength: spec.max * spec.lines + spec.lines, placeholder: spec.textOptional ? '(padrão)' : '', oninput: ev => set('text', ev.target.value.split('\n').slice(0, spec.lines).map(l => l.slice(0, spec.max)).join('\n')) })
    : h('input', { type: 'text', maxLength: spec.max, oninput: ev => set('text', ev.target.value) });
  text.value = val(e0, spec, 'text');
  const rows = [
    spec.title ? h('label.form-row', h('span.form-label', 'Título'), h('input', { type: 'text', maxLength: spec.title, value: e0.params?.title || '', placeholder: '(do estilo)', oninput: ev => set('title', ev.target.value) })) : null,
    h('label.form-row', h('span.form-label', spec.title ? 'Itens' : 'Texto'), text),
    spec.styles ? h('label.form-row', h('span.form-label', 'Estilo'), h('select', { onchange: ev => set('style', ev.target.value) }, spec.styles.map(([v, l]) => h('option', { value: v, selected: val(e0, spec, 'style') === v }, l)))) : null,
    spec.modes ? h('label.form-row', h('span.form-label', 'Animação'), h('select', { onchange: ev => set('mode', ev.target.value) }, spec.modes.map(([v, l]) => h('option', { value: v, selected: val(e0, spec, 'mode') === v }, l)))) : null,
    spec.color ? h('label.form-row', h('span.form-label', spec.color), h('input', { type: 'color', value: hex(val(e0, spec, colorKey) || '#ffffff'), oninput: ev => set(colorKey, ev.target.value) })) : null,
    spec.bg ? h('label.form-row', h('span.form-label', spec.bg), h('input', { type: 'color', value: hex(val(e0, spec, bgKey)), oninput: ev => set(bgKey, ev.target.value) })) : null,
    h('label.form-row', h('span.form-label', 'Fonte'), h('select', { onchange: ev => set('font', ev.target.value) }, SIGN_FONTS.map(f => h('option', { value: f.id, selected: (e0.params?.font || '') === f.id, style: f.css ? { fontFamily: f.css } : null }, f.label)))),
    spec.hint ? h('div.hint', spec.hint) : null,
  ];
  const orig = String(e0.params?.text ?? ''); // texto ao abrir: "iguais" = mesmo tipo com este texto
  const same = () => Object.values(st.scene?.entities || {}).filter(x => x.id !== id && x.primitive === e0.primitive && String(x.params?.text ?? '') === orig);
  const actions = h('div.form-actions',
    h('button', { title: 'Centralizar a câmera no letreiro', onclick: () => { const e = st.entity(id); if (e) app.cameras.focusOn(e.position); } }, '🎯 Ir até'),
    h('button', { title: 'Volta texto, cores e fonte ao original do objeto', onclick: () => { for (const k of ['text', 'title', 'font', 'mode', 'style', colorKey, bgKey]) pending['params.' + k] = null; send(); closeWindow(winId); app.toast('🪧 Letreiro voltou ao original.', 'ok'); } }, '↺ Original'),
    h('button', { title: 'Copia texto, cores e fonte para os letreiros iguais (mesmo tipo e mesmo texto original) desta cena', onclick: () => {
      send.flush?.();
      setTimeout(() => {
        const src = st.entity(id)?.params || {};
        const list = same();
        if (!list.length) return app.toast('Nenhum outro letreiro igual nesta cena.', 'info');
        st.updateEntities(list.map(x => ({ id: x.id, changes: { params: { ...(x.params || {}), ...src } } }))).then(() => app.toast(`🪧 ${list.length} letreiro(s) atualizado(s).`, 'ok')).catch(err => app.toast(err.message, 'error'));
      }, 500);
    } }, '⧉ Aplicar aos iguais'),
    h('button.primary', { onclick: () => closeWindow(winId) }, 'OK'),
  );
  openWindow(winId, { title: `🪧 ${spec.def.label || 'Letreiro'}`, content: h('div.form.sign-editor', ...rows, actions), width: 380 });
  setTimeout(() => text.focus(), 30);
  const off = st.on('entity.deleted', (sid, ids) => { if (ids?.includes?.(id)) { closeWindow(winId); off(); } });
}

/** Todos os letreiros da cena numa lista (editar o texto direto, abrir o editor completo ou ir até). */
export function openSignList(app) {
  const st = app.store;
  if (!st.isGM) return;
  const body = h('div.sign-list');
  const draw = () => {
    clear(body);
    const list = Object.values(st.scene?.entities || {}).map(e => [e, signSpec(e)]).filter(([, s]) => s);
    if (!list.length) { body.append(h('div.empty', 'Nenhum letreiro nesta cena.')); return; }
    body.append(h('div.hint', `${list.length} letreiro(s). Edite o texto aqui (Enter aplica) ou abra o editor completo (cores, fonte).`));
    for (const [e, s] of list) {
      const inp = h('input', { type: 'text', value: String(val(e, s, 'text')).replace(/\n/g, ' / '), maxLength: (s.max || 40) * (s.lines || 1) + 6, placeholder: s.textOptional ? '(padrão)' : '', title: s.def.label,
        onchange: ev => { const v = ev.target.value.split(' / ').join('\n'); st.updateEntity(e.id, { 'params.text': v || null }).catch(err => app.toast(err.message, 'error')); } });
      body.append(h('div.sign-row', h('span.sign-ic', { title: s.def.label }, s.def.icon || '🪧'), inp,
        h('button.mini', { title: 'Editor completo', onclick: () => openSignEditor(app, e.id) }, '✏️'),
        h('button.mini', { title: 'Ir até', onclick: () => { app.cameras.focusOn(e.position); app.interaction.select([e.id]); } }, '🎯')));
    }
  };
  draw();
  openWindow('sign-list', { title: '🪧 Letreiros da cena', content: body, width: 420, height: Math.min(560, innerHeight - 120) });
}

// estilo mínimo (injetado uma vez)
if (typeof document !== 'undefined' && !document.getElementById('signs-style')) {
  const s = document.createElement('style');
  s.id = 'signs-style';
  s.textContent = `
.sign-editor textarea { width: 100%; resize: vertical; }
.sign-list { display: flex; flex-direction: column; gap: 4px; }
.sign-row { display: flex; gap: 6px; align-items: center; }
.sign-row input { flex: 1; min-width: 0; }
.sign-ic { width: 22px; text-align: center; }
`;
  document.head.append(s);
}
