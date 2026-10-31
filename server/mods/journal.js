// Diário (pacote H, pedido 58): entradas do mestre com permissão por jogador (nenhuma/ler/editar) e
// entradas criadas pelos jogadores (privadas por padrão; o dono pode compartilhar). Texto rico simples
// (HTML limpo por sanitizeHtml), imagens, links para cenas/tokens/outras entradas. "Mostrar aos
// jogadores" abre a entrada na tela deles (como o Foundry).
//
// room.state.journal = { entries: { [id]: Entry } }
// Entry = { id, title, icon, folder, ownerId, html, perms: { default: 'none'|'read'|'edit', users: { [userId]: nível } },
//           createdAt, updatedAt, rev, updatedBy }
// Mensagens: journal.list → { entries } · journal.save { entry } → { id, rev } · journal.delete { id }
//            journal.show { id, userIds?, grant? } · servidor → journal.upsert { entry, level } | journal.removed { id } | journal.show { id }
import { sanitizeHtml } from '../../public/js/playerui/sanitize.js';

const LEVELS = { none: 0, read: 1, edit: 2, owner: 3 };
const MAX_ENTRIES = 2000;

export function register(api) {
  const { handlers, broadcast, isGM, scheduleSave, newId } = api;

  const J = room => {
    room.state.journal ||= {};
    room.state.journal.entries ||= {};
    return room.state.journal;
  };
  const str = (v, n) => String(v ?? '').slice(0, n);
  const lvlName = v => (LEVELS[v] != null && v !== 'owner' ? v : 'none');

  /** Nível de acesso de um cliente a uma entrada. */
  function levelOf(client, e) {
    if (!client.user) return 0;
    if (isGM(client) || e.ownerId === client.user.id) return LEVELS.owner;
    const u = e.perms?.users?.[client.user.id];
    return LEVELS[u ?? e.perms?.default ?? 'none'] || 0;
  }
  const levelLabel = n => (n >= 3 ? 'owner' : n === 2 ? 'edit' : n === 1 ? 'read' : 'none');

  function view(client, e) {
    const lv = levelOf(client, e);
    if (lv < 1) return null;
    return lv >= 3 ? e : { ...e, perms: { default: e.perms?.default || 'none', users: client.user ? { [client.user.id]: e.perms?.users?.[client.user.id] } : {} } };
  }

  function spread(room, e) {
    broadcast(room, null, c => {
      const v = view(c, e);
      return v ? { t: 'journal.upsert', entry: v, level: levelLabel(levelOf(c, e)) } : { t: 'journal.removed', id: e.id };
    });
  }

  function cleanPerms(room, p) {
    const out = { default: lvlName(p?.default), users: {} };
    for (const [uid, v] of Object.entries(p?.users || {})) if (room.state.users[uid] && LEVELS[v] != null && v !== 'owner') out.users[uid] = v;
    return out;
  }

  handlers['journal.list'] = (client, room) => {
    const out = {};
    for (const e of Object.values(J(room).entries)) {
      const v = view(client, e);
      if (v) out[e.id] = { ...v, level: levelLabel(levelOf(client, e)) };
    }
    return { entries: out };
  };

  handlers['journal.save'] = (client, room, msg) => {
    const jr = J(room);
    const d = msg.entry || {};
    const gm = isGM(client);
    let e = d.id ? jr.entries[d.id] : null;
    if (!e) {
      if (Object.keys(jr.entries).length >= MAX_ENTRIES) throw new Error('O diário está cheio');
      e = {
        id: newId('j'), title: str(d.title, 120).trim() || 'Nova entrada', icon: str(d.icon, 8) || (gm ? '📜' : '📓'),
        folder: str(d.folder, 60).trim(), ownerId: client.user.id, html: sanitizeHtml(d.html || ''),
        perms: gm ? cleanPerms(room, d.perms || { default: 'none' }) : cleanPerms(room, d.perms || { default: 'none' }),
        createdAt: Date.now(), updatedAt: Date.now(), rev: 1, updatedBy: client.user.id, gm,
      };
      jr.entries[e.id] = e;
    } else {
      const lv = levelOf(client, e);
      if (lv < LEVELS.edit) throw new Error('Você não pode editar esta entrada');
      if (d.baseRev && e.rev && d.baseRev < e.rev && !d.force) {
        // alguém salvou antes: devolve o conflito (o cliente oferece recarregar ou sobrescrever)
        const err = new Error('CONFLITO: esta entrada foi alterada por outra pessoa');
        throw err;
      }
      if ('title' in d) e.title = str(d.title, 120).trim() || e.title;
      if ('html' in d) e.html = sanitizeHtml(d.html);
      if ('icon' in d) e.icon = str(d.icon, 8) || e.icon;
      if (lv >= LEVELS.owner) {
        if ('folder' in d) e.folder = str(d.folder, 60).trim();
        if ('perms' in d) e.perms = cleanPerms(room, d.perms);
        if (gm && 'ownerId' in d && room.state.users[d.ownerId]) e.ownerId = d.ownerId;
      }
      e.updatedAt = Date.now();
      e.rev = (e.rev || 1) + 1;
      e.updatedBy = client.user.id;
    }
    scheduleSave(room);
    spread(room, e);
    return { id: e.id, rev: e.rev };
  };

  handlers['journal.delete'] = (client, room, msg) => {
    const jr = J(room);
    const e = jr.entries[msg.id];
    if (!e) return { ok: true };
    if (levelOf(client, e) < LEVELS.owner) throw new Error('Só o autor ou o mestre podem apagar');
    delete jr.entries[msg.id];
    scheduleSave(room);
    broadcast(room, { t: 'journal.removed', id: msg.id });
    return { ok: true };
  };

  // "Mostrar aos jogadores": abre a entrada na tela de quem pode ler (grant = dá leitura antes)
  handlers['journal.show'] = (client, room, msg) => {
    const e = J(room).entries[msg.id];
    if (!e) throw new Error('Entrada não encontrada');
    if (levelOf(client, e) < LEVELS.owner) throw new Error('Só o autor ou o mestre podem mostrar');
    const targets = Array.isArray(msg.userIds) && msg.userIds.length ? msg.userIds.filter(id => room.state.users[id]) : null;
    if (msg.grant) {
      e.perms ||= { default: 'none', users: {} };
      if (!targets) { if ((LEVELS[e.perms.default] || 0) < 1) e.perms.default = 'read'; }
      else for (const id of targets) if ((LEVELS[e.perms.users[id] ?? e.perms.default] || 0) < 1) e.perms.users[id] = 'read';
      e.updatedAt = Date.now();
      scheduleSave(room);
      spread(room, e);
    }
    let n = 0;
    broadcast(room, null, c => {
      if (c === client || c.isStream) return null;
      if (targets && !targets.includes(c.user.id)) return null;
      if (levelOf(c, e) < 1) return null;
      n++;
      return { t: 'journal.show', id: e.id, by: client.user.id };
    });
    return { shown: n };
  };
}
