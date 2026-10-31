// Calendário da campanha (V5, pedido 69) — dados puros, usados no cliente E no servidor.
//
// room.state.calendar = { config, today, events: { [id]: Event } }
//   today = nº absoluto do dia de jogo (inteiro). A hora vem de scene.environment.timeOfDay; quando o relógio passa
//   da meia-noite (avanço automático ou o mestre arrastando a hora), o servidor soma 1 dia.
//   config = { preset: 'gregorian'|'fantasy'|'custom', months: [{ name, days }], weekdays: [nomes], era: '' }
// Event = { id, title, desc, day, hour?, scope: 'public'|'group'|'private', ownerId, users?: [ids], color, kind:
//           'quest'|'rental'|'reminder'|'other', done, ref?, createdAt, updatedAt }
//   public  = do mestre (todos veem; só o mestre cria/edita)
//   group   = do grupo (criado por qualquer um; todos os jogadores veem, ou só os escolhidos em `users`)
//   private = só o dono (e o mestre) vê

const MONTHS_PT = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const WEEK_PT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const PRESETS = {
  gregorian: { label: 'Gregoriano (dias e anos reais)', months: MONTHS_PT.map((name, i) => ({ name, days: [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][i] })), weekdays: WEEK_PT },
  fantasy: {
    label: 'Fantasia (12 meses de 30 dias)',
    months: ['Despertar', 'Florada', 'Semeadura', 'Sol Alto', 'Estio', 'Colheita', 'Brasa', 'Folhas', 'Névoa', 'Geada', 'Longa Noite', 'Renascer'].map(name => ({ name, days: 30 })),
    weekdays: ['Dia da Lua', 'Dia do Fogo', 'Dia da Água', 'Dia da Madeira', 'Dia do Ferro', 'Dia da Terra', 'Dia do Sol'],
  },
};
export const SCOPES = [['public', '📢 Público (mestre)'], ['group', '👥 Do grupo'], ['private', '🔒 Privado']];
export const KINDS = [['quest', '⚔️ Missão'], ['reminder', '📌 Lembrete'], ['rental', '📕 Devolução de livro'], ['other', '🗓️ Outro']];
export const COLORS = ['#e8b04b', '#5aa9ff', '#64d98a', '#ff6b6b', '#c77dff', '#9aa4b0'];

const str = (v, n) => String(v ?? '').slice(0, n);
const int = (v, a, b, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };

/** Configuração limpa (o mestre pode editar meses/dias da semana no modo 'custom'). */
export function normConfig(c = {}) {
  const preset = ['gregorian', 'fantasy', 'custom'].includes(c.preset) ? c.preset : 'gregorian';
  const base = PRESETS[preset] || PRESETS.fantasy;
  let months = preset === 'custom' && Array.isArray(c.months) ? c.months : base.months;
  months = months.slice(0, 24).map((m, i) => ({ name: str(m?.name, 30).trim() || `Mês ${i + 1}`, days: int(m?.days, 1, 99, 30) }));
  if (!months.length) months = PRESETS.fantasy.months;
  let weekdays = preset === 'custom' && Array.isArray(c.weekdays) ? c.weekdays : base.weekdays;
  weekdays = weekdays.slice(0, 14).map((w, i) => str(w, 24).trim() || `Dia ${i + 1}`);
  if (!weekdays.length) weekdays = WEEK_PT;
  return { preset, months, weekdays, era: str(c.era, 16).trim() };
}

const DAY_MS = 86400000;
const yearLen = cfg => cfg.months.reduce((s, m) => s + m.days, 0);

/** Dia absoluto → { y, m (0..), d (1..), wd (0..) }. */
export function toDate(day, cfg) {
  day = Math.floor(Number(day) || 0);
  if (cfg.preset === 'gregorian') {
    const t = new Date(day * DAY_MS);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), wd: t.getUTCDay() };
  }
  const yl = yearLen(cfg);
  const y = Math.floor(day / yl) + 1;
  let r = day - (y - 1) * yl, m = 0;
  while (m < cfg.months.length - 1 && r >= cfg.months[m].days) { r -= cfg.months[m].days; m++; }
  const w = cfg.weekdays.length;
  return { y, m, d: r + 1, wd: ((day % w) + w) % w };
}
/** { y, m, d } → dia absoluto. */
export function fromDate(y, m, d, cfg) {
  if (cfg.preset === 'gregorian') {
    const t = new Date(0);
    t.setUTCFullYear(y, m, d);
    t.setUTCHours(0, 0, 0, 0);
    return Math.floor(t.getTime() / DAY_MS);
  }
  const yl = yearLen(cfg);
  m = Math.max(0, Math.min(cfg.months.length - 1, m));
  let day = (y - 1) * yl;
  for (let i = 0; i < m; i++) day += cfg.months[i].days;
  return day + Math.max(1, Math.min(cfg.months[m].days, d)) - 1;
}
/** Dias de um mês (fevereiro bissexto no gregoriano). */
export function monthLength(y, m, cfg) {
  if (cfg.preset === 'gregorian') return fromDate(m === 11 ? y + 1 : y, (m + 1) % 12, 1, cfg) - fromDate(y, m, 1, cfg);
  return cfg.months[m]?.days || 30;
}
export const weekdayOf = (day, cfg) => toDate(day, cfg).wd;

/** "Terça, 12 de Março de 1492" (opções: weekday, year). */
export function formatDate(day, cfg, { weekday = true, year = true, short = false } = {}) {
  const t = toDate(day, cfg);
  const mon = cfg.months[t.m]?.name || `Mês ${t.m + 1}`;
  const wd = cfg.weekdays[t.wd] || '';
  if (short) return `${t.d}/${t.m + 1}${year ? '/' + t.y : ''}`;
  return `${weekday && wd ? wd + ', ' : ''}${t.d} de ${mon}${year ? ` de ${t.y}${cfg.era ? ' ' + cfg.era : ''}` : ''}`;
}
export const hourText = h => (h == null || !Number.isFinite(Number(h)) ? '' : `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor((h % 1) * 60 + 1e-6)).padStart(2, '0')}`);

/** Dia inicial padrão: gregoriano = 1º de janeiro do ano corrente; fantasia = ano 1. */
export function defaultToday(cfg) {
  if (cfg.preset === 'gregorian') return fromDate(new Date().getFullYear(), 0, 1, cfg);
  return 0;
}

/** Evento limpo (o servidor completa id/dono/datas). */
export function normEvent(raw = {}, prev = null) {
  const pick = (k, d) => (k in raw ? raw[k] : prev && k in prev ? prev[k] : d);
  const scope = ['public', 'group', 'private'].includes(pick('scope', 'private')) ? pick('scope', 'private') : 'private';
  const hour = pick('hour', null);
  const out = {
    title: str(pick('title', ''), 120).trim() || 'Evento',
    desc: str(pick('desc', ''), 2000),
    day: int(pick('day', 0), -10000000, 10000000, 0),
    hour: hour == null || hour === '' ? null : Math.max(0, Math.min(23.99, Number(hour) || 0)),
    scope,
    kind: KINDS.some(k => k[0] === pick('kind', 'other')) ? pick('kind', 'other') : 'other',
    color: /^#[0-9a-f]{6}$/i.test(String(pick('color', '')) || '') ? pick('color') : COLORS[0],
    done: !!pick('done', false),
  };
  const users = pick('users', null);
  if (scope === 'group' && Array.isArray(users) && users.length) out.users = users.filter(u => typeof u === 'string').slice(0, 40);
  return out;
}
