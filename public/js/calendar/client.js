// app.calendar — data do jogo e eventos (V5, pedido 69). Toda escrita passa pelo servidor (server/mods/calendar.js):
// público só o mestre; grupo/privado o dono (ou o mestre); privado ninguém mais vê.
import { Emitter } from '../core/events.js';
import { normConfig, formatDate, toDate, fromDate, hourText } from './model.js';

export class CalendarClient extends Emitter {
  constructor(app) {
    super();
    this.app = app;
    this.config = normConfig();
    this.today = 0;
    this.events = new Map();
    this.loaded = false;
    const s = app.socket;
    s.on('cal.upsert', m => { this.events.set(m.event.id, m.event); this.emit('changed'); });
    s.on('cal.removed', m => { if (this.events.delete(m.id)) this.emit('changed'); });
    s.on('cal.today', m => {
      const prev = this.today;
      this.config = normConfig(m.config);
      this.today = m.today;
      this.emit('changed');
      if (m.reason === 'midnight' || (m.reason === 'shift' && m.today > prev)) this._announceDay();
    });
    s.on('welcome', () => this.load());
  }
  async load() {
    try {
      const r = await this.app.socket.request('cal.get', {});
      this.config = normConfig(r.config);
      this.today = r.today;
      this.events = new Map(Object.entries(r.events || {}));
      this.loaded = true;
      this.emit('changed');
    } catch (e) { console.warn('[calendário]', e?.message || e); }
  }

  get hour() { return this.app.store.activeScene?.environment?.timeOfDay ?? this.app.store.scene?.environment?.timeOfDay ?? null; }
  format(day, opts) { return formatDate(day, this.config, opts); }
  date(day) { return toDate(day, this.config); }
  dayOf(y, m, d) { return fromDate(y, m, d, this.config); }
  nowText() { const hr = this.hour; return `${this.format(this.today)}${hr != null ? ' · ' + hourText(hr) : ''}`; }
  /** Eventos visíveis entre dois dias (inclusive), ordenados. */
  between(a, b) {
    return [...this.events.values()].filter(e => e.day >= a && e.day <= b).sort((x, y) => x.day - y.day || (x.hour ?? -1) - (y.hour ?? -1) || x.title.localeCompare(y.title));
  }
  onDay(day) { return this.between(day, day); }
  canEdit(ev) { const st = this.app.store; return st.isGM || (ev.scope !== 'public' && ev.kind !== 'rental' && ev.ownerId === st.user.id); }

  save(event) { return this.app.socket.request('cal.save', { event }); }
  remove(id) { return this.app.socket.request('cal.delete', { id }); }
  setToday(day) { return this.app.socket.request('cal.config', { today: day }); }
  shift(n) { return this.app.socket.request('cal.config', { shift: n }); }
  setConfig(config) { return this.app.socket.request('cal.config', { config }); }

  _announceDay() {
    const evs = this.onDay(this.today).filter(e => !e.done);
    this.app.toast(`📅 ${this.format(this.today)}${evs.length ? ` — hoje: ${evs.slice(0, 3).map(e => e.title).join(', ')}${evs.length > 3 ? '…' : ''}` : ''}`, 'info', 6000);
  }
}
