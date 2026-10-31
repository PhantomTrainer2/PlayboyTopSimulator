// V5 — pacote I: calendário da campanha (pedido 69). app.calendar (calendar/client.js), aba "📅 Calendário"
// para todos e o app "📅 Calendário" no celular dos jogadores (app.phoneApps, comms/phone.js).
import { CalendarClient } from '../calendar/client.js';
import { renderCalendarPanel, renderPhoneCalendar } from '../calendar/ui.js';
import { ensureBooksStyle } from '../books/style.js';
import { isWindowOpen } from '../ui/dom.js';

export function install(app) {
  ensureBooksStyle();
  const st = app.store;
  const cal = app.calendar = new CalendarClient(app);
  st.on('load', () => cal.load());
  if (st.state) cal.load();
  app.extraPanels.push({ id: 'calendar', icon: '📅', label: 'Calendário', player: true, render: el => renderCalendarPanel(app, el) });
  (app.phoneApps ||= []).push({
    id: 'calendar', icon: '📅', label: 'Calendário',
    badge: () => cal.onDay(cal.today).filter(e => !e.done).length,
    render: el => renderPhoneCalendar(app, el),
  });
  // celular aberto na tela do calendário: atualiza junto
  cal.on('changed', () => { const ph = app.comms?.phone; if (ph && isWindowOpen('comms-phone') && (ph.screen === 'x:calendar' || ph.screen === 'home')) ph.render(); });
}
