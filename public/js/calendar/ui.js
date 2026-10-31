// Calendário: aba "📅 Calendário", diálogo de evento, configuração do mestre e o app do celular (V5, pedido 69).
// Textos dos eventos vão como textContent (sem HTML).
import { h, clear, modal, confirm } from '../ui/dom.js';
import { SCOPES, KINDS, COLORS, PRESETS, monthLength, hourText, normConfig } from './model.js';

const SCOPE_ICON = { public: '📢', group: '👥', private: '🔒' };
const stop = el => { el.addEventListener('keydown', ev => ev.stopPropagation()); return el; };

/** Linha de um evento (com ações para quem pode editar). */
function eventRow(app, ev, { compact = false } = {}) {
  const cal = app.calendar, st = app.store;
  const late = ev.kind === 'rental' && !ev.done && ev.day < cal.today;
  const owner = ev.ownerId && ev.ownerId !== st.user.id ? ` · ${st.userName(ev.ownerId)}` : '';
  const when = `${compact ? cal.format(ev.day, { weekday: false, year: false }) : ''}${ev.hour != null ? (compact ? ' ' : '') + hourText(ev.hour) : ''}`;
  const row = h('div.cal-ev' + (ev.done ? '.done' : '') + (late ? '.late' : ''), { style: { borderColor: ev.color || '#e8b04b' } },
    h('span', { title: SCOPES.find(s => s[0] === ev.scope)?.[1] || '' }, SCOPE_ICON[ev.scope] || '•'),
    h('div.grow', h('b', ev.title), h('small', [when, (KINDS.find(k => k[0] === ev.kind)?.[1] || ''), late ? '⚠️ atrasado' : '', owner.trim() ? owner.slice(3) : ''].filter(Boolean).join(' · ')), ev.desc && !compact ? h('small', ev.desc) : null));
  if (!compact && cal.canEdit(ev)) {
    row.append(h('button.mini', { title: ev.done ? 'Desmarcar' : 'Marcar como feito', onclick: () => cal.save({ id: ev.id, done: !ev.done }).catch(e => app.toast(e.message, 'error')) }, ev.done ? '↺' : '✔'),
      h('button.mini', { title: 'Editar', onclick: () => eventDialog(app, ev) }, '✏️'),
      h('button.mini.danger', { title: 'Apagar', onclick: async () => { if (await confirm('Apagar o evento?', ev.title)) cal.remove(ev.id).catch(e => app.toast(e.message, 'error')); } }, '🗑'));
  }
  return row;
}

/** Criar/editar evento. */
export async function eventDialog(app, ev = null, { day = null } = {}) {
  const cal = app.calendar, st = app.store;
  const cfg = cal.config;
  const d0 = cal.date(ev?.day ?? day ?? cal.today);
  const title = stop(h('input', { type: 'text', value: ev?.title || '', maxlength: 120, placeholder: 'Ex.: Entregar o amuleto ao barão' }));
  const dd = stop(h('input', { type: 'number', min: 1, max: 99, value: d0.d, style: { width: '56px' } }));
  const mm = h('select', cfg.months.map((m, i) => h('option', { value: i, selected: i === d0.m }, m.name)));
  const yy = stop(h('input', { type: 'number', value: d0.y, style: { width: '80px' } }));
  const hr = stop(h('input', { type: 'time', value: ev?.hour != null ? hourText(ev.hour) : '' }));
  const scopes = SCOPES.filter(s => st.isGM || s[0] !== 'public');
  const scope = h('select', scopes.map(([v, l]) => h('option', { value: v, selected: v === (ev?.scope || (st.isGM ? 'public' : 'private')) }, l)));
  const kinds = KINDS.filter(k => st.isGM || k[0] !== 'rental');
  const kind = h('select', kinds.map(([v, l]) => h('option', { value: v, selected: v === (ev?.kind || 'quest') }, l)));
  let color = ev?.color || COLORS[0];
  const colors = h('span.bk-row', COLORS.map(c => h('button.mini', { title: c, style: { background: c, width: '22px', height: '22px', padding: 0, border: c === color ? '2px solid #fff' : '' }, onclick: e2 => { color = c; for (const b of colors.children) b.style.border = ''; e2.currentTarget.style.border = '2px solid #fff'; } })));
  const desc = stop(h('textarea', { rows: 3, maxlength: 2000, placeholder: 'Detalhes (opcional)' }));
  desc.value = ev?.desc || '';
  const others = Object.values(st.state.users || {}).filter(u => u.role !== 'gm' && !u.stream);
  const boxes = others.map(u => h('label.check-row', h('input', { type: 'checkbox', checked: !ev?.users?.length || ev.users.includes(u.id), dataset: { uid: u.id } }), u.name));
  const groupBox = h('div', h('div.hint', 'Quem do grupo vê (todos marcados = todos os jogadores):'), ...boxes);
  const syncGroup = () => { groupBox.style.display = scope.value === 'group' ? '' : 'none'; };
  scope.addEventListener('change', syncGroup);
  syncGroup();
  const row = (l, ...c) => h('label.form-row', h('span.form-label', l), ...c);
  const ok = await modal({
    title: ev ? '✏️ Evento' : '➕ Novo evento', width: 460,
    content: h('div.form', row('Título', title), row('Dia', dd, mm, yy), row('Hora', hr, h('span.hint', 'opcional')), row('Quem vê', scope), groupBox, row('Tipo', kind), row('Cor', colors), desc),
    buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar', primary: true, value: true }],
  });
  if (!ok) return null;
  const y = Math.round(Number(yy.value) || d0.y), m = Number(mm.value) || 0;
  const dmax = monthLength(y, m, cfg);
  const dayN = cal.dayOf(y, m, Math.max(1, Math.min(dmax, Math.round(Number(dd.value) || 1))));
  const [H, M] = (hr.value || '').split(':').map(Number);
  const users = boxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => i.dataset.uid);
  const data = { title: title.value.trim() || 'Evento', day: dayN, hour: hr.value ? (H || 0) + (M || 0) / 60 : null, scope: scope.value, kind: kind.value, color, desc: desc.value, users: scope.value === 'group' && users.length < others.length ? users : null };
  if (ev?.id) data.id = ev.id;
  try { return await cal.save(data); } catch (e) { app.toast(e.message, 'error'); return null; }
}

/** Mestre: data de hoje e o tipo de calendário. */
async function configDialog(app) {
  const cal = app.calendar;
  const cfg = cal.config;
  const t = cal.date(cal.today);
  const preset = h('select', Object.entries(PRESETS).map(([k, p]) => h('option', { value: k, selected: cfg.preset === k }, p.label)), h('option', { value: 'custom', selected: cfg.preset === 'custom' }, 'Personalizado'));
  const months = stop(h('textarea', { rows: 5, placeholder: 'Um mês por linha: Nome = dias' }));
  months.value = cfg.months.map(m => `${m.name} = ${m.days}`).join('\n');
  const weekdays = stop(h('input', { type: 'text', value: cfg.weekdays.join(', ') }));
  const era = stop(h('input', { type: 'text', value: cfg.era || '', maxlength: 16, placeholder: 'ex.: DR, d.C.' }));
  const dd = stop(h('input', { type: 'number', min: 1, max: 99, value: t.d, style: { width: '56px' } }));
  const mm = stop(h('input', { type: 'number', min: 1, max: 24, value: t.m + 1, style: { width: '56px' } }));
  const yy = stop(h('input', { type: 'number', value: t.y, style: { width: '80px' } }));
  const custom = h('div', h('div.hint', 'Meses (só no personalizado):'), months, h('div.hint', 'Dias da semana (separados por vírgula):'), weekdays);
  const sync = () => { custom.style.display = preset.value === 'custom' ? '' : 'none'; };
  preset.addEventListener('change', sync); sync();
  const ok = await modal({
    title: '📆 Calendário da campanha', width: 460,
    content: h('div.form', h('label.form-row', h('span.form-label', 'Calendário'), preset), custom, h('label.form-row', h('span.form-label', 'Era / sufixo do ano'), era),
      h('div.form-section', 'Data de hoje (dia / mês / ano)'), h('div.bk-row', dd, mm, yy),
      h('p.hint', 'O dia vira sozinho quando a hora da cena ativa passa da meia-noite (avanço automático do relógio ou você pulando a noite).')),
    buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar', primary: true, value: true }],
  });
  if (!ok) return;
  const conf = { preset: preset.value, era: era.value };
  if (preset.value === 'custom') {
    conf.months = months.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [n, d] = l.split('='); return { name: n.trim(), days: Number(d) || 30 }; });
    conf.weekdays = weekdays.value.split(',').map(s => s.trim()).filter(Boolean);
  }
  try {
    await cal.setConfig(conf);
    const nc = normConfig({ ...cal.config, ...conf });
    const m0 = Math.max(0, Math.min(nc.months.length - 1, (Number(mm.value) || 1) - 1));
    const y0 = Math.round(Number(yy.value) || 1);
    const { fromDate } = await import('./model.js');
    await cal.setToday(fromDate(y0, m0, Math.max(1, Math.min(monthLength(y0, m0, nc), Number(dd.value) || 1)), nc));
  } catch (e) { app.toast(e.message, 'error'); }
}

/** Aba "📅 Calendário". */
export function renderCalendarPanel(app, el) {
  const cal = app.calendar, st = app.store;
  let view = null; // { y, m }
  let sel = null;  // dia selecionado
  const body = h('div');
  el.append(body);
  const draw = () => {
    if (!el.isConnected && view) return;
    clear(body);
    const cfg = cal.config;
    const t = cal.date(cal.today);
    view ||= { y: t.y, m: t.m };
    sel ??= cal.today;
    body.append(h('div.cal-today', '📅 Hoje: ', h('b', cal.nowText())));
    if (st.isGM) body.append(h('div.bk-row',
      h('button.mini', { title: 'Voltar um dia', onclick: () => cal.shift(-1).catch(e => app.toast(e.message, 'error')) }, '◀ dia'),
      h('button.mini', { title: 'Avançar um dia', onclick: () => cal.shift(1).catch(e => app.toast(e.message, 'error')) }, 'dia ▶'),
      h('button.mini', { title: 'Avançar uma semana', onclick: () => cal.shift(cfg.weekdays.length).catch(e => app.toast(e.message, 'error')) }, 'semana ⏩'),
      h('button.mini', { onclick: () => configDialog(app) }, '⚙️ Data e calendário…')));
    // mês
    const mlen = monthLength(view.y, view.m, cfg);
    const first = cal.dayOf(view.y, view.m, 1);
    const wd0 = cal.date(first).wd;
    const nW = cfg.weekdays.length;
    const prevM = () => { view.m--; if (view.m < 0) { view.m = cfg.months.length - 1; view.y--; } draw(); };
    const nextM = () => { view.m++; if (view.m >= cfg.months.length) { view.m = 0; view.y++; } draw(); };
    body.append(h('div.cal-head', h('button.mini', { onclick: prevM }, '◀'), h('b', `${cfg.months[view.m]?.name} ${view.y}${cfg.era ? ' ' + cfg.era : ''}`), h('button.mini', { onclick: nextM }, '▶'), h('button.mini', { onclick: () => { view = null; sel = cal.today; draw(); } }, 'Hoje')));
    const grid = h('div.cal-grid', { style: { gridTemplateColumns: `repeat(${nW}, 1fr)` } });
    for (const w of cfg.weekdays) grid.append(h('div.cal-wd', { title: w }, w.slice(0, 3)));
    for (let i = 0; i < wd0; i++) grid.append(h('div.cal-day.empty'));
    const evs = cal.between(first, first + mlen - 1);
    for (let d = 1; d <= mlen; d++) {
      const day = first + d - 1;
      const mine = evs.filter(e => e.day === day);
      grid.append(h('div.cal-day' + (day === cal.today ? '.today' : '') + (day === sel ? '.sel' : ''), { title: mine.map(e => e.title).join('\n'), onclick: () => { sel = day; draw(); }, ondblclick: () => eventDialog(app, null, { day }) },
        h('span', String(d)), ...mine.slice(0, 3).map(e => h('i', { style: { background: e.color || '#e8b04b', opacity: e.done ? 0.35 : 1 } }))));
    }
    body.append(grid);
    // dia selecionado
    const list = cal.onDay(sel);
    body.append(h('div.form-section', `${cal.format(sel)}${sel === cal.today ? ' (hoje)' : ''}`),
      ...(list.length ? list.map(e => eventRow(app, e)) : [h('div.hint', 'Nada marcado neste dia.')]),
      h('div.bk-row', h('button.mini.primary', { onclick: () => eventDialog(app, null, { day: sel }) }, '➕ Evento neste dia')));
    // próximos
    const up = cal.between(cal.today, cal.today + 60).filter(e => !e.done && e.day !== sel).slice(0, 12);
    const late = [...cal.events.values()].filter(e => e.kind === 'rental' && !e.done && e.day < cal.today);
    if (late.length) body.append(h('div.form-section', '⚠️ Atrasados'), ...late.map(e => eventRow(app, e, { compact: true })));
    body.append(h('div.form-section', '🔜 Próximos'), ...(up.length ? up.map(e => eventRow(app, e, { compact: true })) : [h('div.hint', 'Nada nos próximos dias.')]),
      h('p.hint', st.isGM ? '📢 público: todos veem · 👥 do grupo · 🔒 privado (o dono e você). Duplo clique num dia cria um evento.' : '🔒 privado: só você (e o mestre) · 👥 do grupo: os jogadores · 📢 do mestre. Duplo clique num dia cria um evento. Também no 📱 celular.'));
  };
  cal.on('changed', () => { if (el.isConnected) draw(); });
  st.on('scene.updated', () => { if (el.isConnected) { const n = body.querySelector('.cal-today b'); if (n) n.textContent = cal.nowText(); } });
  draw();
}

/** App "📅 Calendário" do celular. */
export function renderPhoneCalendar(app, el) {
  const cal = app.calendar;
  const box = h('div.ph-cal');
  box.append(h('div.cal-today', h('b', cal.nowText())));
  const today = cal.onDay(cal.today);
  box.append(h('div', h('b', 'Hoje')), ...(today.length ? today.map(e => eventRow(app, e, { compact: true })) : [h('div.hint', 'Nada hoje.')]));
  const up = cal.between(cal.today + 1, cal.today + 45).filter(e => !e.done).slice(0, 10);
  const late = [...cal.events.values()].filter(e => e.kind === 'rental' && !e.done && e.day < cal.today);
  if (late.length) box.append(h('div', h('b', '⚠️ Atrasados')), ...late.map(e => eventRow(app, e, { compact: true })));
  box.append(h('div', h('b', 'Próximos')), ...(up.length ? up.map(e => eventRow(app, e, { compact: true })) : [h('div.hint', 'Nada marcado.')]));
  box.append(h('button.mini', { style: { marginTop: '6px' }, onclick: () => eventDialog(app, null, { day: cal.today }) }, '➕ Lembrete'));
  el.append(box);
}
