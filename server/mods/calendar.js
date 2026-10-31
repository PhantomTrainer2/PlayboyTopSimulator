// Calendário da campanha (V5, pedido 69): data do jogo + eventos públicos (mestre), do grupo e privados.
// Modelo e datas: public/js/calendar/model.js. O dia avança sozinho quando a hora da cena ativa passa da
// meia-noite (relógio automático ou o mestre arrastando a hora para "o dia seguinte").
//
// Mensagens:
//   cal.get                                → { config, today, events (só os que o cliente vê) }
//   cal.config { config?, today?, shift? } → mestre: calendário, data de hoje, avançar/voltar N dias
//   cal.save { event }                     → cria/edita (público só o mestre; grupo/privado o dono ou o mestre)
//   cal.delete { id }
//   servidor → cal.upsert { event } · cal.removed { id } · cal.today { config, today, reason }
// API para outros módulos: api.calendar = { state, today, add, update, remove, format, onDay[] }.
import { normConfig, normEvent, defaultToday, formatDate } from '../../public/js/calendar/model.js';

const MAX_EVENTS = 3000;

export function register(api) {
  const { handlers, broadcast, isGM, scheduleSave, newId } = api;

  const C = room => {
    let c = room.state.calendar;
    if (!c || typeof c !== 'object') {
      const sys = room.state.settings?.defaultSystem;
      const config = normConfig({ preset: ['dnd5e', 'tormenta20'].includes(sys) ? 'fantasy' : 'gregorian' });
      c = room.state.calendar = { config, today: defaultToday(config), events: {} };
    }
    if (!c.config) c.config = normConfig();
    if (!c.events || typeof c.events !== 'object') c.events = {};
    if (!Number.isFinite(c.today)) c.today = 0;
    return c;
  };

  const canSee = (client, ev) => {
    if (!client?.user) return false;
    if (isGM(client) || ev.scope === 'public' || ev.ownerId === client.user.id) return true;
    if (ev.scope === 'group') return !ev.users?.length || ev.users.includes(client.user.id);
    return false;
  };
  const canEdit = (client, ev) => isGM(client) || (ev.scope !== 'public' && ev.kind !== 'rental' && ev.ownerId === client.user.id);
  const spread = (room, ev) => broadcast(room, null, c => (c.isStream ? null : canSee(c, ev) ? { t: 'cal.upsert', event: ev } : { t: 'cal.removed', id: ev.id }));
  const head = room => { const c = C(room); return { config: c.config, today: c.today }; };
  const onDay = [];
  function setToday(room, day, reason) {
    const c = C(room);
    const prev = c.today;
    c.today = Math.max(-10000000, Math.min(10000000, Math.round(day)));
    scheduleSave(room);
    broadcast(room, { t: 'cal.today', ...head(room), reason });
    for (const fn of onDay) { try { fn(room, c.today, prev, reason); } catch (e) { console.warn('[calendário]', e); } }
  }

  handlers['cal.get'] = (client, room) => {
    const c = C(room);
    const events = {};
    for (const ev of Object.values(c.events)) if (canSee(client, ev)) events[ev.id] = ev;
    return { ...head(room), events };
  };

  handlers['cal.config'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre muda a data e o calendário');
    const c = C(room);
    if (msg.config && typeof msg.config === 'object') {
      c.config = normConfig({ ...c.config, ...msg.config });
      scheduleSave(room);
      if (msg.today == null && !msg.shift) broadcast(room, { t: 'cal.today', ...head(room), reason: 'config' });
    }
    if (msg.today != null && Number.isFinite(Number(msg.today))) setToday(room, Number(msg.today), 'set');
    else if (msg.shift) setToday(room, c.today + Math.max(-3650, Math.min(3650, Math.round(Number(msg.shift) || 0))), 'shift');
    return head(room);
  };

  handlers['cal.save'] = (client, room, msg) => {
    const c = C(room);
    const d = msg.event || {};
    const gm = isGM(client);
    let ev = d.id ? c.events[d.id] : null;
    if (d.id && !ev) throw new Error('Evento não encontrado');
    if (!ev) {
      if (Object.keys(c.events).length >= MAX_EVENTS) throw new Error('O calendário está cheio');
      const n = normEvent(d);
      if (n.scope === 'public' && !gm) throw new Error('Só o mestre cria eventos públicos');
      if (n.kind === 'rental' && !gm) n.kind = 'reminder';
      const owner = gm && typeof d.ownerId === 'string' && room.state.users[d.ownerId] ? d.ownerId : client.user.id;
      ev = { id: newId('ev'), ...n, ownerId: owner, createdAt: Date.now(), updatedAt: Date.now() };
      c.events[ev.id] = ev;
    } else {
      if (!canEdit(client, ev)) throw new Error(ev.scope === 'public' ? 'Só o mestre edita eventos públicos' : ev.kind === 'rental' ? 'A data de devolução é da biblioteca (fale com o mestre)' : 'Só quem criou (ou o mestre) edita este evento');
      const n = normEvent(d, ev);
      if (n.scope === 'public' && !gm) throw new Error('Só o mestre cria eventos públicos');
      Object.assign(ev, n, { updatedAt: Date.now() });
      if (!n.users) delete ev.users;
      // quem perdeu o acesso (virou privado / grupo menor) recebe "removido" pelo spread
    }
    scheduleSave(room);
    spread(room, ev);
    return { id: ev.id };
  };

  handlers['cal.delete'] = (client, room, msg) => {
    const c = C(room);
    const ev = c.events[msg.id];
    if (!ev) return { ok: true };
    if (!canEdit(client, ev)) throw new Error(ev.scope === 'public' ? 'Só o mestre apaga eventos públicos' : 'Só quem criou (ou o mestre) apaga este evento');
    delete c.events[msg.id];
    scheduleSave(room);
    broadcast(room, { t: 'cal.removed', id: msg.id });
    return { ok: true };
  };

  // ---------------------------------------------------------------- o dia vira à meia-noite da cena ativa
  const origSceneUpdate = handlers['scene.update'];
  handlers['scene.update'] = (client, room, msg) => {
    const sc = room.state.scenes[msg?.id];
    const before = Number(sc?.environment?.timeOfDay);
    const r = origSceneUpdate(client, room, msg);
    try {
      const after = Number(sc?.environment?.timeOfDay);
      // 23:58 → 00:03 (relógio) ou 22:00 → 07:00 (mestre pulou a noite) = dia seguinte; 14:00 → 09:00 = voltou a hora
      if (sc && msg.id === room.state.activeSceneId && Number.isFinite(before) && Number.isFinite(after) && before - after > 12) setToday(room, C(room).today + 1, 'midnight');
    } catch (e) { console.warn('[calendário] meia-noite', e); }
    return r;
  };

  // ---------------------------------------------------------------- API (livros alugados etc.)
  api.calendar = {
    onDay,
    state: C,
    today: room => C(room).today,
    format: (room, day, opts) => formatDate(day, C(room).config, opts),
    /** Cria um evento sem checar permissão (servidor). */
    add(room, data, ownerId) {
      const c = C(room);
      const n = normEvent(data);
      const ev = { id: newId('ev'), ...n, ownerId: ownerId || null, ...(data.ref ? { ref: String(data.ref).slice(0, 80) } : {}), createdAt: Date.now(), updatedAt: Date.now() };
      c.events[ev.id] = ev;
      scheduleSave(room);
      spread(room, ev);
      return ev;
    },
    update(room, id, changes) {
      const ev = C(room).events[id];
      if (!ev) return null;
      Object.assign(ev, normEvent(changes, ev), { updatedAt: Date.now() });
      scheduleSave(room);
      spread(room, ev);
      return ev;
    },
    remove(room, id) {
      const c = C(room);
      if (!c.events[id]) return false;
      delete c.events[id];
      scheduleSave(room);
      broadcast(room, { t: 'cal.removed', id });
      return true;
    },
  };
}
