// Sistemas de RPG (mestre): escolher padrão, importar JSON/YAML, duplicar e editar sistemas.
import { h, clear, openWindow, closeWindow, confirm } from '../dom.js';
import * as yaml from 'js-yaml';
import { deepClone } from '../../core/util.js';
import { validateFormula } from '../../shared/formula.js';

export function renderSystemsPanel(app, el) {
  const st = app.store;
  const list = h('div.system-list');
  const file = h('input', { type: 'file', accept: '.json,.yaml,.yml', style: { display: 'none' }, onchange: e => importFile(app, e.target.files[0]) });
  el.append(
    h('div.panel-toolbar',
      h('button.primary', { onclick: () => file.click() }, '📥 Importar JSON/YAML'),
      h('button', { onclick: () => openSystemEditor(app, blankSystem()) }, '➕ Sistema do zero'),
    ),
    file, list,
    h('div.hint', 'Sistemas definem atributos, fórmulas (@caminho + 1d20), layout da ficha, condições e iniciativa. Veja docs/SYSTEMS.md.'),
  );
  function draw() {
    clear(list);
    for (const s of Object.values(st.state.systems)) {
      const def = st.state.settings.defaultSystem === s.id;
      list.append(h('div.system-row' + (def ? '.default' : ''),
        h('div.sys-main', h('div.sys-name', s.name, s.builtin ? h('span.badge', 'embutido') : h('span.badge.custom', 'personalizado')), h('div.sys-sub', `${Object.keys(s.actorTypes || {}).length} tipos de ficha · ${(s.conditions || []).length} condições`)),
        h('div.sys-actions',
          !def ? h('button.mini', { onclick: () => app.socket.request('room.settings', { changes: { defaultSystem: s.id } }) }, '⭐ Padrão') : h('span.badge', 'padrão'),
          h('button.mini', { title: s.builtin ? 'Duplicar para editar' : 'Editar', onclick: () => openSystemEditor(app, s.builtin ? { ...deepClone(s), id: s.id + '-custom', name: s.name + ' (personalizado)', builtin: undefined } : deepClone(s)) }, s.builtin ? '📑' : '✏️'),
          h('button.mini', { title: 'Exportar', onclick: () => download(`${s.id}.json`, JSON.stringify({ ...s, builtin: undefined }, null, 2)) }, '💾'),
          !s.builtin ? h('button.mini.danger', { onclick: async () => { if (await confirm('Excluir sistema?', s.name)) app.socket.request('system.delete', { id: s.id }); } }, '🗑') : null,
        ),
      ));
    }
  }
  draw();
  st.on('systems', draw);
  st.on('room', draw);
}

function blankSystem() {
  return {
    id: 'meu-sistema', name: 'Meu sistema', version: '1.0', theme: 'generic', defaultActorType: 'personagem',
    actorTypes: {
      personagem: {
        label: 'Personagem',
        data: { atributos: { forca: 1, agilidade: 1, mente: 1 }, pv: { value: 10, max: 10 } },
        derived: { 'pv.max': '10 + @atributos.forca * 2' },
        layout: [
          { type: 'header', fields: [] },
          { type: 'attributeBoxes', path: 'atributos', attributes: [{ key: 'forca', label: 'Força' }, { key: 'agilidade', label: 'Agilidade' }, { key: 'mente', label: 'Mente' }], roll: '1d20 + @value' },
          { type: 'resource', path: 'pv', label: 'PV', color: '#c0392b' },
          { type: 'notes', path: 'notas', label: 'Anotações' },
        ],
        hud: [{ type: 'row', children: [{ type: 'portrait', bars: true, layout: 'side', showName: true, size: 'sm' }] }],
      },
    },
    conditions: [{ id: 'atordoado', label: 'Atordoado', icon: '💫', color: '#d4a017' }],
    initiative: '1d20 + @atributos.agilidade',
    tokenBars: [{ path: 'pv', label: 'PV', color: '#c0392b' }],
    damageResource: 'pv',
    resources: [],
    saves: [{ id: 'reflexos', label: 'Reflexos', formula: '1d20 + @atributos.agilidade' }],
  };
}

async function importFile(app, f) {
  if (!f) return;
  const text = await f.text();
  let sys;
  try { sys = /\.ya?ml$/i.test(f.name) ? yaml.load(text) : JSON.parse(text); }
  catch (e) { return app.toast('Arquivo inválido: ' + e.message, 'error'); }
  openSystemEditor(app, sys);
}

/** Verifica fórmulas do sistema e retorna lista de problemas. */
export function lintSystem(sys) {
  const errs = [];
  if (!sys?.id) errs.push('Falta "id".');
  if (!sys?.actorTypes || !Object.keys(sys.actorTypes).length) errs.push('Falta "actorTypes".');
  const check = (where, f) => { if (typeof f === 'string' && f) { const e = validateFormula(f); if (e) errs.push(`${where}: ${e}`); } };
  check('initiative', sys?.initiative);
  for (const s of sys?.saves || []) check(`saves.${s.id}`, s.formula);
  for (const [k, t] of Object.entries(sys?.actorTypes || {})) for (const [p, f] of Object.entries(t.derived || {})) check(`${k}.derived.${p}`, f);
  return errs;
}

export function openSystemEditor(app, sys) {
  const id = 'sys-edit';
  const ta = h('textarea.code', { rows: 26, spellcheck: false });
  ta.value = JSON.stringify(sys, null, 2);
  const fmt = h('select', h('option', { value: 'json' }, 'JSON'), h('option', { value: 'yaml' }, 'YAML'));
  fmt.addEventListener('change', () => {
    try {
      const cur = fmt.value === 'yaml' ? JSON.parse(ta.value) : yaml.load(ta.value);
      ta.value = fmt.value === 'yaml' ? yaml.dump(cur, { lineWidth: 120 }) : JSON.stringify(cur, null, 2);
    } catch (e) { app.toast('Não foi possível converter: ' + e.message, 'error'); fmt.value = fmt.value === 'yaml' ? 'json' : 'yaml'; }
  });
  const status = h('div.hint');
  const parse = () => (fmt.value === 'yaml' ? yaml.load(ta.value) : JSON.parse(ta.value));
  openWindow(id, {
    title: 'Editor de sistema', width: 720,
    content: h('div.editor',
      h('div.editor-row', h('span', 'Formato:'), fmt, status),
      ta,
      h('div.form-actions',
        h('button', { onclick: () => { try { const errs = lintSystem(parse()); status.textContent = errs.length ? '⚠️ ' + errs.join(' | ') : '✔ Nenhum problema encontrado'; } catch (e) { status.textContent = '❌ ' + e.message; } } }, '🔍 Validar'),
        h('button.primary', {
          onclick: async () => {
            let s;
            try { s = parse(); } catch (e) { return app.toast('Erro de sintaxe: ' + e.message, 'error'); }
            const errs = lintSystem(s);
            if (errs.length && !(await confirm('Salvar mesmo assim?', errs.slice(0, 5).join('\n')))) return;
            try { await app.socket.request('system.save', { system: s }); app.toast('Sistema salvo: ' + s.name, 'ok'); closeWindow(id); }
            catch (e) { app.toast(e.message, 'error'); }
          },
        }, '💾 Salvar na mesa'),
      ),
    ),
  });
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export { download };
